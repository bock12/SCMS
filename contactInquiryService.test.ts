import { beforeEach, describe, expect, test } from 'bun:test';

const values = new Map<string, string>();
const memoryStorage = {
  getItem(key: string) {
    return values.get(key) ?? null;
  },
  setItem(key: string, value: string) {
    values.set(key, String(value));
  },
  removeItem(key: string) {
    values.delete(key);
  },
  clear() {
    values.clear();
  },
  key(index: number) {
    return [...values.keys()][index] ?? null;
  },
  get length() {
    return values.size;
  }
};

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: memoryStorage
});

if (typeof (globalThis as any).window === 'undefined') {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      dispatchEvent: () => true,
      addEventListener: () => {},
      removeEventListener: () => {},
      location: { reload: () => {} }
    }
  });
}

const { supabase } = await import('./supabaseClient');
const {
  submitPublicContactInquiry,
  listPublicContactInquiries,
  updatePublicContactInquiry,
  deletePublicContactInquiry,
  escapeCsvCell,
  buildContactInquiriesCsv
} = await import('./contactInquiryService');

beforeEach(async () => {
  memoryStorage.clear();
  await supabase.auth.signOut();
});

async function signInAsChurchAdmin() {
  await supabase.from('profile_role_assignments').delete().eq('profile_id', 'usr-admin-1');
  await supabase.from('profile_role_assignments').insert({
    id: 'actor-church-admin-contact',
    profile_id: 'usr-admin-1',
    role_id: 'mock-role-admin',
    scope_type: 'church',
    branch_id: null,
    district_id: null,
    assigned_at: '2026-01-01T00:00:00.000Z',
    expires_at: null,
    is_active: true
  });
  const signIn = await supabase.auth.signInWithPassword({
    email: 'admin@faithconnect.church',
    password: 'password123'
  });
  expect(signIn.error).toBeNull();
}

async function signInAsDistrictAdmin(districtId: string) {
  await supabase.from('profile_role_assignments').delete().eq('profile_id', 'usr-bishop-1');
  await supabase.from('profile_role_assignments').insert({
    id: 'actor-district-admin-contact',
    profile_id: 'usr-bishop-1',
    role_id: 'mock-role-district-admin',
    scope_type: 'district',
    branch_id: null,
    district_id: districtId,
    assigned_at: '2026-01-01T00:00:00.000Z',
    expires_at: null,
    is_active: true
  });
  const signIn = await supabase.auth.signInWithPassword({
    email: 'bishop@faithconnect.church',
    password: 'password123'
  });
  expect(signIn.error).toBeNull();
}

async function signInAsRegularMember() {
  const signIn = await supabase.auth.signInWithPassword({
    email: 'member@faithconnect.church',
    password: 'password123'
  });
  expect(signIn.error).toBeNull();
}

describe('Public Contact Form & Pastoral Enquiries Module', () => {
  test('public visitors can submit contact enquiries without login and receive a reference code', async () => {
    const centralReceipt = await submitPublicContactInquiry({
      fullName: 'Abigail Conteh',
      email: 'abigail.conteh@example.org',
      phone: '+232 76 111 222',
      category: 'first_visit',
      branchId: null,
      subject: 'Visiting this Sunday',
      message: 'We are relocating to the area and would love to visit this Sunday morning.'
    });

    expect(centralReceipt.reference_code).toMatch(/^FHBC-[A-Z0-9]{8}$/);
    expect(centralReceipt.status).toBe('new');
    expect(centralReceipt.branch_id).toBeNull();

    const branchReceipt = await submitPublicContactInquiry({
      fullName: 'Samuel Turay',
      email: 'samuel.turay@example.org',
      category: 'prayer',
      branchId: 'branch-3',
      message: 'Please keep our family in prayer during this season.'
    });

    expect(branchReceipt.branch_id).toBe('branch-3');
    expect(branchReceipt.branch_name).toBe('New Hope Community Chapel');
  });

  test('validates enquiry inputs and rejects malformed emails or short messages', async () => {
    await expect(
      submitPublicContactInquiry({
        fullName: 'A',
        email: 'valid@example.org',
        category: 'general',
        message: 'Hello church team'
      })
    ).rejects.toThrow(/full name/i);

    await expect(
      submitPublicContactInquiry({
        fullName: 'Grace visitor',
        email: 'not-an-email',
        category: 'general',
        message: 'Hello church team'
      })
    ).rejects.toThrow(/valid email/i);

    await expect(
      submitPublicContactInquiry({
        fullName: 'Grace visitor',
        email: 'grace@example.org',
        category: 'general',
        message: 'Hi'
      })
    ).rejects.toThrow(/5 and 3000/i);

    await expect(
      submitPublicContactInquiry({
        fullName: 'Grace visitor',
        email: 'grace@example.org',
        category: 'general',
        branchId: 'non-existent-branch',
        message: 'Please let me know your service schedule.'
      })
    ).rejects.toThrow(/selected branch/i);
  });

  test('blocks anonymous and regular member callers from reading or mutating visitor PII', async () => {
    // Direct table queries must be blocked cleanly
    const directRes = await supabase.from('public_contact_inquiries').select('*');
    expect(directRes.error).not.toBeNull();
    expect(directRes.error?.code).toBe('42501');

    // Anonymous RPC read rejected
    await expect(listPublicContactInquiries()).rejects.toThrow();

    // Signed-in regular member cannot list or update
    await signInAsRegularMember();
    await expect(listPublicContactInquiries()).rejects.toThrow(/permission/i);
    await expect(
      updatePublicContactInquiry({ inquiryId: 'inq-1', status: 'responded' })
    ).rejects.toThrow(/permission/i);
  });

  test('district admin only sees branch enquiries within their assigned district', async () => {
    // Seed a branch-3 (dist-2) enquiry as a public visitor
    const dist2Receipt = await submitPublicContactInquiry({
      fullName: 'Los Angeles Visitor',
      email: 'la.visitor@example.org',
      category: 'general',
      branchId: 'branch-3',
      message: 'Checking New Hope Community Chapel service times.'
    });

    await signInAsDistrictAdmin('dist-1');
    const visible = await listPublicContactInquiries();

    // dist-1 owns branch-1 & branch-2, not null (central) or branch-3 (dist-2)
    expect(visible.some(item => item.branch_id === 'branch-1')).toBe(true);
    expect(visible.some(item => item.branch_id === 'branch-2')).toBe(true);
    expect(visible.some(item => item.id === dist2Receipt.inquiry_id)).toBe(false);
    expect(visible.some(item => item.branch_id === null)).toBe(false);

    // Updating a branch-3 enquiry must fail for dist-1 admin
    await expect(
      updatePublicContactInquiry({ inquiryId: dist2Receipt.inquiry_id, status: 'in_progress' })
    ).rejects.toThrow(/permission/i);
  });

  test('church admin can view, assign, log follow-up notes, mark responded, and delete enquiries', async () => {
    const submitted = await submitPublicContactInquiry({
      fullName: 'Hannah Bangura',
      email: 'hannah.bangura@example.org',
      phone: '+1 (212) 555-0148',
      category: 'pastoral_care',
      branchId: 'branch-1',
      subject: 'Home dedication request',
      message: 'We moved into our new apartment near Grace Cathedral and would be honored by a pastoral blessing.'
    });

    await signInAsChurchAdmin();
    const list = await listPublicContactInquiries();
    const createdRow = list.find(item => item.id === submitted.inquiry_id);
    expect(createdRow).toBeDefined();
    expect(createdRow?.status).toBe('new');

    const inProgress = await updatePublicContactInquiry({
      inquiryId: submitted.inquiry_id,
      status: 'in_progress',
      assignedToProfileId: 'usr-pastor-1',
      staffNotes: 'Coordinating Thursday evening pastoral visit.'
    });
    expect(inProgress.status).toBe('in_progress');
    expect(inProgress.assigned_to_profile_id).toBe('usr-pastor-1');
    expect(inProgress.staff_notes).toBe('Coordinating Thursday evening pastoral visit.');

    const responded = await updatePublicContactInquiry({
      inquiryId: submitted.inquiry_id,
      status: 'responded',
      responseSummary: 'Confirmed Thursday 6:00 PM visit with Pastor Sarah Johnson.'
    });
    expect(responded.status).toBe('responded');
    expect(responded.responded_at).not.toBeNull();
    expect(responded.responded_by_name).toBe('David Miller');

    const deleted = await deletePublicContactInquiry(submitted.inquiry_id);
    expect(deleted).toBe(true);

    const listAfterDelete = await listPublicContactInquiries();
    expect(listAfterDelete.some(item => item.id === submitted.inquiry_id)).toBe(false);
  });

  test('neutralizes spreadsheet formula prefixes in exported CSV cells', () => {
    expect(escapeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(escapeCsvCell('+1-555-0100')).toBe('"\'+1-555-0100"');
    expect(escapeCsvCell('-100')).toBe('"\'-100"');
    expect(escapeCsvCell('@evil')).toBe('"\'@evil"');

    const csv = buildContactInquiriesCsv([
      {
        id: 'inq-csv',
        reference_code: 'FHBC-CSV01',
        full_name: '=HYPERLINK("https://evil.test","Click")',
        email: 'visitor@example.org',
        phone: '+232 76 000 000',
        category: 'general',
        branch_id: null,
        branch_name: null,
        subject: 'Question',
        message: 'Line 1\nLine 2',
        status: 'new',
        created_at: '2026-12-10T10:00:00.000Z',
        updated_at: '2026-12-10T10:00:00.000Z'
      }
    ]);

    expect(csv).toContain('"Reference","Submitted At","Status","Topic"');
    expect(csv).toContain('"\'=HYPERLINK(""https://evil.test"",""Click"")"');
    expect(csv).toContain('"Line 1 Line 2"');
  });
});
