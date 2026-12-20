import { beforeEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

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
      dispatchEvent: () => true
    }
  });
}

const { supabase } = await import('./supabaseClient');
const {
  doesContributionMatchMember,
  getMemberWelfareCard,
  getMemberPassbookDetails,
  getPassbooksForMember,
  getCampaignProgress,
  getDeptWelfareSummary,
  getMemberActionableTasks,
  getMemberReciprocityRating,
  matchesWelfareCardSearch,
  buildPassbookCsv,
  sanitizeCsvCell,
  generatePassbookVerificationCode
} = await import('./welfareContributionService');
import type { MemberContribution, WelfareCampaignDrive } from './types';

const DEPT = 'Test Choir Ministry';
const MIN_ID = 'min-choir-1';

const DB_KEY = 'faithconnect_db_v2';
const AUTH_USERS_KEY = 'faithconnect_auth_users_v2';

beforeEach(() => {
  memoryStorage.clear();
});

describe('Member Digital Welfare Passbook pure helpers (canonical IDs)', () => {
  test('never cross-matches contributions sharing the same member name with different member_ids', () => {
    const aliceOne: MemberContribution = {
      id: 'c-a1',
      ministry_id: MIN_ID,
      department_name: DEPT,
      member_id: 'mem-alice-1',
      member_name: 'Alice Kamara',
      category: 'monthly_dues',
      period_month_year: '2026-11',
      amount: 200,
      currency: 'USD',
      date: '2026-11-05T10:00:00.000Z',
      payment_method: 'cash',
      recorded_by: 'Leader'
    };

    expect(doesContributionMatchMember(aliceOne, 'mem-alice-1')).toBe(true);
    expect(doesContributionMatchMember(aliceOne, 'mem-alice-2')).toBe(false);

    const cardForSameNameOtherId = getMemberWelfareCard(
      'mem-alice-2',
      'Alice Kamara',
      DEPT,
      [aliceOne],
      [],
      { currentCycle: '2026-11', expectedMonthlyDues: 200, currency: 'USD' }
    );
    expect(cardForSameNameOtherId.total_dues_paid).toBe(0);
    expect(cardForSameNameOtherId.status).toBe('Dues Pending');
  });

  test('marks member Good Standing only when current cycle dues meet threshold and reciprocity >= 50%', () => {
    const welfareOnly: MemberContribution = {
      id: 'c-welfare-only',
      ministry_id: MIN_ID,
      department_name: DEPT,
      member_id: 'mem-1',
      member_name: 'Alice Kamara',
      welfare_card_number: 'WEL-TCM-2026-EM1',
      category: 'welfare',
      welfare_reason: 'marriage',
      amount: 500,
      currency: 'USD',
      date: '2026-11-05T10:00:00.000Z',
      payment_method: 'mobile_money',
      recorded_by: 'Dept Secretary'
    };

    const pendingCard = getMemberWelfareCard('mem-1', 'Alice Kamara', DEPT, [welfareOnly], [], {
      currentCycle: '2026-11',
      expectedMonthlyDues: 200,
      currency: 'USD'
    });
    expect(pendingCard.status).toBe('Dues Pending');
    expect(pendingCard.total_welfare_paid).toBe(500);
    expect(pendingCard.total_dues_paid).toBe(0);
    expect(pendingCard.current_cycle_dues_paid).toBe(0);
    expect(pendingCard.currency).toBe('USD');

    const novDues: MemberContribution = {
      id: 'c-dues-nov',
      ministry_id: MIN_ID,
      department_name: DEPT,
      member_id: 'mem-1',
      member_name: 'Alice Kamara',
      welfare_card_number: 'WEL-TCM-2026-EM1',
      category: 'monthly_dues',
      period_month_year: '2026-11',
      amount: 200,
      currency: 'USD',
      date: '2026-11-10T10:00:00.000Z',
      payment_method: 'cash',
      recorded_by: 'Dept Treasurer'
    };

    const goodCard = getMemberWelfareCard('mem-1', 'Alice Kamara', DEPT, [welfareOnly, novDues], [], {
      currentCycle: '2026-11',
      expectedMonthlyDues: 200,
      currency: 'USD'
    });
    expect(goodCard.status).toBe('Good Standing');
    expect(goodCard.current_cycle_dues_paid).toBe(200);
    expect(goodCard.dues_months_paid).toContain('2026-11');
    expect(goodCard.entry_count).toBe(2);
    expect(goodCard.verification_code).toMatch(/^FC-PB-[0-9A-F]{8}$/);
  });

  test('does not credit one campaign using payments made to another drive with the same welfare_reason', () => {
    const driveA: WelfareCampaignDrive = {
      id: 'drive-a',
      ministry_id: MIN_ID,
      department_name: DEPT,
      beneficiary_member_id: 'other-1',
      beneficiary_member_name: 'John Conteh',
      reason: 'burial_bereavement',
      title: 'Drive A',
      expected_amount_per_member: 200,
      target_total_amount: 2000,
      deadline: '2026-11-25',
      status: 'active',
      created_at: '2026-11-01T00:00:00.000Z',
      created_by: 'Leader'
    };
    const driveB: WelfareCampaignDrive = {
      ...driveA,
      id: 'drive-b',
      beneficiary_member_id: 'other-2',
      beneficiary_member_name: 'Mary Bangura',
      title: 'Drive B'
    };
    const paidOnlyDriveA: MemberContribution = {
      id: 'c-a',
      ministry_id: MIN_ID,
      department_name: DEPT,
      campaign_id: 'drive-a',
      member_id: 'mem-2',
      member_name: 'Peter Mansaray',
      category: 'welfare',
      welfare_reason: 'burial_bereavement',
      amount: 200,
      currency: 'SLE',
      date: '2026-11-12T10:00:00.000Z',
      payment_method: 'cash',
      recorded_by: 'Treasurer'
    };

    expect(getCampaignProgress(driveA, [paidOnlyDriveA]).totalRaised).toBe(200);
    expect(getCampaignProgress(driveB, [paidOnlyDriveA]).totalRaised).toBe(0);

    const standing = getMemberReciprocityRating('mem-2', 'Peter Mansaray', [paidOnlyDriveA], [driveA, driveB]);
    expect(standing.drives_participated_count).toBe(1);
    expect(standing.total_drives_count).toBe(2);
    expect(standing.participation_rate).toBe(50);

    const tasks = getMemberActionableTasks(
      [{ id: 'mem-2', name: 'Peter Mansaray', email: 'p@example.com', phone: '123' }],
      [paidOnlyDriveA],
      [driveA, driveB],
      [],
      { currentCycle: '2026-11', expectedMonthlyDues: 200, currency: 'SLE' }
    );
    expect(tasks.some(t => t.campaign_id === 'drive-b')).toBe(true);
    expect(tasks.some(t => t.campaign_id === 'drive-a')).toBe(false);
  });

  test('marks member Restricted Standing when drive reciprocity falls below 50% even if dues are paid', () => {
    const drive: WelfareCampaignDrive = {
      id: 'drive-extra-1',
      ministry_id: MIN_ID,
      department_name: DEPT,
      beneficiary_member_id: 'other-1',
      beneficiary_member_name: 'John Conteh',
      reason: 'burial_bereavement',
      title: 'Bereavement Support Drive',
      expected_amount_per_member: 200,
      target_total_amount: 2000,
      deadline: '2026-11-25',
      status: 'active',
      created_at: '2026-11-01T00:00:00.000Z',
      created_by: 'Leader'
    };
    const duesOnly: MemberContribution = {
      id: 'c-dues-only',
      ministry_id: MIN_ID,
      department_name: DEPT,
      member_id: 'mem-2',
      member_name: 'Peter Mansaray',
      welfare_card_number: 'WEL-TCM-2026-EM2',
      category: 'monthly_dues',
      period_month_year: '2026-11',
      amount: 200,
      currency: 'SLE',
      date: '2026-11-12T10:00:00.000Z',
      payment_method: 'cash',
      recorded_by: 'Dept Treasurer'
    };

    const restrictedCard = getMemberWelfareCard('mem-2', 'Peter Mansaray', DEPT, [duesOnly], [drive], {
      currentCycle: '2026-11',
      expectedMonthlyDues: 200
    });
    expect(restrictedCard.status).toBe('Restricted Standing');
    expect(restrictedCard.reciprocity_rate).toBe(0);
  });

  test('builds chronological statement, 12-month annual dues matrix, and deterministic seal', () => {
    const entries: MemberContribution[] = [
      {
        id: 'c-jan',
        ministry_id: MIN_ID,
        department_name: DEPT,
        member_id: 'mem-3',
        member_name: 'Grace Sesay',
        welfare_card_number: 'WEL-TCM-2026-EM3',
        category: 'monthly_dues',
        period_month_year: '2026-01',
        amount: 200,
        currency: 'SLE',
        date: '2026-01-15T10:00:00.000Z',
        payment_method: 'mobile_money',
        transaction_ref: 'MM-101',
        recorded_by: 'Secretary'
      },
      {
        id: 'c-feb-partial',
        ministry_id: MIN_ID,
        department_name: DEPT,
        member_id: 'mem-3',
        member_name: 'Grace Sesay',
        welfare_card_number: 'WEL-TCM-2026-EM3',
        category: 'monthly_dues',
        period_month_year: '2026-02',
        amount: 100,
        currency: 'SLE',
        date: '2026-02-15T10:00:00.000Z',
        payment_method: 'cash',
        recorded_by: 'Secretary'
      },
      {
        id: 'c-nov-dues',
        ministry_id: MIN_ID,
        department_name: DEPT,
        member_id: 'mem-3',
        member_name: 'Grace Sesay',
        welfare_card_number: 'WEL-TCM-2026-EM3',
        category: 'monthly_dues',
        period_month_year: '2026-11',
        amount: 200,
        currency: 'SLE',
        date: '2026-11-18T10:00:00.000Z',
        payment_method: 'bank_transfer',
        transaction_ref: 'BNK-99',
        recorded_by: 'Treasurer'
      }
    ];

    const detail = getMemberPassbookDetails('mem-3', 'Grace Sesay', DEPT, entries, [], {
      currentCycle: '2026-11',
      expectedMonthlyDues: 200,
      year: 2026
    });

    expect(detail.duesMatrix).toHaveLength(12);
    expect(detail.duesMatrix[0].status).toBe('paid');
    expect(detail.duesMatrix[1].status).toBe('partial');
    expect(detail.duesMatrix[2].status).toBe('pending');
    expect(detail.duesMatrix[10].status).toBe('paid');
    expect(detail.duesMatrix[11].status).toBe('upcoming');
    expect(detail.entries[0].id).toBe('c-nov-dues');
    expect(detail.entries[detail.entries.length - 1].id).toBe('c-jan');

    const expectedSeal = generatePassbookVerificationCode(
      detail.card.card_number,
      'mem-3',
      detail.card.total_welfare_paid + detail.card.total_dues_paid + detail.card.total_support_paid,
      detail.entries.length
    );
    expect(detail.card.verification_code).toBe(expectedSeal);
    expect(getDeptWelfareSummary(entries, []).totalMonthlyDues).toBe(500);
  });

  test('supports searching passbooks by member name, card number, or verification seal', () => {
    const card = getMemberWelfareCard('r-1', 'David Koroma', DEPT, [], [], {
      currentCycle: '2026-11'
    });

    expect(matchesWelfareCardSearch('David Koroma', card, 'koroma')).toBe(true);
    expect(matchesWelfareCardSearch('David Koroma', card, card.card_number.toLowerCase())).toBe(true);
    expect(matchesWelfareCardSearch('David Koroma', card, card.verification_code || '')).toBe(true);
    expect(matchesWelfareCardSearch('David Koroma', card, 'WEL-NONEXISTENT-999')).toBe(false);
  });

  test('aggregates unique ministry passbooks by canonical ID and neutralizes CSV formula injection', () => {
    const entries: MemberContribution[] = [
      {
        id: 'c-formula',
        ministry_id: MIN_ID,
        department_name: DEPT,
        member_id: 'mem-csv',
        member_name: '=CMD("calc")',
        welfare_card_number: 'WEL-TCM-2026-CSV',
        category: 'special_support',
        special_support_purpose: '+SUM(A1:A2)',
        amount: 150,
        currency: 'SLE',
        date: '2026-11-19T12:00:00.000Z',
        payment_method: 'cash',
        transaction_ref: '@evil',
        recorded_by: '-admin',
        notes: '=HYPERLINK("http://bad")'
      }
    ];

    const passbooks = getPassbooksForMember(
      {
        id: 'mem-csv',
        name: '=CMD("calc")',
        ministries: [
          { id: MIN_ID, name: DEPT },
          { id: MIN_ID, name: DEPT },
          { id: 'min-usher-2', name: 'Ushering Team' }
        ]
      },
      entries,
      []
    );

    expect(passbooks).toHaveLength(2);
    const csv = buildPassbookCsv(passbooks[0]);
    expect(csv).toContain(`"'=CMD(""calc"")"`);
    expect(csv).toContain(`"'+SUM(A1:A2)"`);
    expect(csv).toContain(`"'@evil"`);
    expect(csv).toContain(`"'-admin"`);
    expect(sanitizeCsvCell('=1+1')).toBe(`"'=1+1"`);
    expect(sanitizeCsvCell('Normal Note')).toBe(`"Normal Note"`);
  });

  test('service source contains zero browser localStorage persistence calls', () => {
    const serviceSrc = readFileSync('welfareContributionService.ts', 'utf8');
    expect(serviceSrc).not.toContain('localStorage');
    expect(serviceSrc).not.toContain('departmentLedgerService');
  });
});

describe('CORE-WEL-001 protected department welfare APIs & RLS (mock parity)', () => {
  async function seedWelfareFixture() {
    await supabase.auth.signInWithPassword({
      email: 'admin@faithconnect.church',
      password: 'password123'
    });

    const db = JSON.parse(memoryStorage.getItem(DB_KEY)!);
    const authUsers = JSON.parse(memoryStorage.getItem(AUTH_USERS_KEY) || '{}');
    const welfareRole = db.roles.find((r: any) => r.name === 'welfare_officer');
    const memberRole = db.roles.find((r: any) => r.name === 'member');
    expect(welfareRole).toBeDefined();
    expect(memberRole).toBeDefined();

    const users = [
      { key: 'wel.leader@faithconnect.church', authId: 'auth-wel-leader', profId: 'prof-wel-leader', branchId: 'branch-1', first: 'Choir', last: 'Leader' },
      { key: 'wel.otherleader@faithconnect.church', authId: 'auth-wel-otherleader', profId: 'prof-wel-otherleader', branchId: 'branch-2', first: 'Other', last: 'Leader' },
      { key: 'wel.officer@faithconnect.church', authId: 'auth-wel-officer', profId: 'prof-wel-officer', branchId: 'branch-1', first: 'Branch', last: 'Welfare' },
      { key: 'wel.member1@faithconnect.church', authId: 'auth-wel-m1', profId: 'prof-wel-m1', branchId: 'branch-1', first: 'Grace', last: 'Member' },
      { key: 'wel.member2@faithconnect.church', authId: 'auth-wel-m2', profId: 'prof-wel-m2', branchId: 'branch-1', first: 'David', last: 'Sibling' },
      { key: 'wel.outsider@faithconnect.church', authId: 'auth-wel-outsider', profId: 'prof-wel-outsider', branchId: 'branch-2', first: 'Out', last: 'Sider' }
    ];

    users.forEach(u => {
      authUsers[u.key] = { id: u.authId, email: u.key, password: 'password123' };
      db.profiles.push({
        id: u.profId,
        auth_user_id: u.authId,
        branch_id: u.branchId,
        first_name: u.first,
        last_name: u.last,
        email: u.key,
        portal_access_status: 'active',
        membership_status: 'active',
        record_status: 'active',
        membership_date: '2026-01-01'
      });
    });

    db.profiles.push({
      id: 'prof-wel-archived',
      auth_user_id: null,
      branch_id: 'branch-1',
      first_name: 'Archived',
      last_name: 'Member',
      email: 'archived@faithconnect.church',
      portal_access_status: 'not_invited',
      membership_status: 'archived',
      record_status: 'archived',
      membership_date: '2026-01-01'
    });

    db.ministries.push(
      {
        id: 'min-wel-a',
        branch_id: 'branch-1',
        name: 'Branch 1 Choir Welfare Test',
        entity_type: 'ministry',
        type: 'service_department',
        leader_id: 'prof-wel-leader',
        leader_name: 'Choir Leader',
        status: 'active',
        member_count: 3
      },
      {
        id: 'min-wel-b',
        branch_id: 'branch-2',
        name: 'Branch 2 Ushers Welfare Test',
        entity_type: 'ministry',
        type: 'service_department',
        leader_id: 'prof-wel-otherleader',
        leader_name: 'Other Leader',
        status: 'active',
        member_count: 1
      }
    );

    db.ministry_members.push(
      { id: 'mm-wel-1', ministry_id: 'min-wel-a', member_id: 'prof-wel-leader', role_title: 'Leader', status: 'active' },
      { id: 'mm-wel-2', ministry_id: 'min-wel-a', member_id: 'prof-wel-m1', role_title: 'Member', status: 'active' },
      { id: 'mm-wel-3', ministry_id: 'min-wel-a', member_id: 'prof-wel-m2', role_title: 'Member', status: 'active' },
      { id: 'mm-wel-4', ministry_id: 'min-wel-b', member_id: 'prof-wel-otherleader', role_title: 'Leader', status: 'active' }
    );

    db.profile_role_assignments.push(
      { id: 'pra-wel-off', profile_id: 'prof-wel-officer', role_id: welfareRole.id, scope_type: 'branch', branch_id: 'branch-1', district_id: null, is_active: true },
      { id: 'pra-wel-m1', profile_id: 'prof-wel-m1', role_id: memberRole.id, scope_type: 'branch', branch_id: 'branch-1', district_id: null, is_active: true },
      { id: 'pra-wel-m2', profile_id: 'prof-wel-m2', role_id: memberRole.id, scope_type: 'branch', branch_id: 'branch-1', district_id: null, is_active: true },
      { id: 'pra-wel-out', profile_id: 'prof-wel-outsider', role_id: memberRole.id, scope_type: 'branch', branch_id: 'branch-2', district_id: null, is_active: true }
    );

    db.financial_documents = [
      ...(db.financial_documents || []),
      {
        id: 'doc-draft-1',
        document_type: 'receipt',
        status: 'draft',
        currency_code: 'SLE',
        branch_id: 'branch-1',
        profile_id: 'prof-wel-m1',
        amount: 200
      },
      {
        id: 'doc-posted-other-member',
        document_type: 'receipt',
        status: 'posted',
        currency_code: 'SLE',
        branch_id: 'branch-1',
        profile_id: 'prof-wel-m2',
        amount: 200
      },
      {
        id: 'doc-posted-m1',
        document_type: 'receipt',
        status: 'posted',
        currency_code: 'SLE',
        branch_id: 'branch-1',
        profile_id: 'prof-wel-m1',
        amount: 200
      }
    ];

    memoryStorage.setItem(AUTH_USERS_KEY, JSON.stringify(authUsers));
    memoryStorage.setItem(DB_KEY, JSON.stringify(db));
  }

  test('blocks direct DML, enforces scope/canonical-ID/document validation, isolates member passbooks, and writes audit logs', async () => {
    await seedWelfareFixture();

    // 1. Direct DML blocked even for authenticated users
    await supabase.auth.signInWithPassword({ email: 'wel.leader@faithconnect.church', password: 'password123' });
    const directCampInsert = await supabase.from('welfare_campaigns').insert({ campaign_name: 'Bypass' });
    expect(directCampInsert.error?.code).toBe('42501');
    const directQuotaInsert = await supabase.from('welfare_campaign_branch_quotas').insert({ quota_amount: 10 });
    expect(directQuotaInsert.error?.code).toBe('42501');
    const directEntryInsert = await supabase.from('welfare_passbook_entries').insert({ amount: 50 });
    expect(directEntryInsert.error?.code).toBe('42501');

    // 2. Unauthorized member and cross-ministry/branch leader denied on both RPCs
    await supabase.auth.signInWithPassword({ email: 'wel.member1@faithconnect.church', password: 'password123' });
    const memberCreateCamp = await supabase.rpc('manage_department_welfare_campaign', {
      p_action: 'create',
      p_ministry_id: 'min-wel-a',
      p_beneficiary_member_id: 'prof-wel-m1',
      p_welfare_reason: 'marriage',
      p_campaign_name: 'Unauthorized Drive',
      p_target_amount: 1000,
      p_expected_contribution: 100,
      p_currency_code: 'SLE'
    });
    expect(memberCreateCamp.error?.code).toBe('42501');

    await supabase.auth.signInWithPassword({ email: 'wel.otherleader@faithconnect.church', password: 'password123' });
    const crossMinistryContrib = await supabase.rpc('record_department_welfare_contribution', {
      p_ministry_id: 'min-wel-a',
      p_member_id: 'prof-wel-m1',
      p_category: 'monthly_dues',
      p_amount: 200,
      p_currency_code: 'SLE',
      p_payment_method: 'cash',
      p_period_month_year: '2026-11'
    });
    expect(crossMinistryContrib.error?.code).toBe('42501');

    // 3. Ministry leader creates campaign and records entries with strict validation
    await supabase.auth.signInWithPassword({ email: 'wel.leader@faithconnect.church', password: 'password123' });

    const missingBeneficiary = await supabase.rpc('manage_department_welfare_campaign', {
      p_action: 'create',
      p_ministry_id: 'min-wel-a',
      p_beneficiary_member_id: null,
      p_welfare_reason: 'marriage',
      p_campaign_name: 'Missing Beneficiary Drive',
      p_target_amount: 1000,
      p_expected_contribution: 100,
      p_currency_code: 'SLE'
    });
    expect(missingBeneficiary.error?.code).toBe('22023');

    const archivedBeneficiary = await supabase.rpc('manage_department_welfare_campaign', {
      p_action: 'create',
      p_ministry_id: 'min-wel-a',
      p_beneficiary_member_id: 'prof-wel-archived',
      p_welfare_reason: 'marriage',
      p_campaign_name: 'Archived Beneficiary Drive',
      p_target_amount: 1000,
      p_expected_contribution: 100,
      p_currency_code: 'SLE'
    });
    expect(archivedBeneficiary.error?.code).toBe('23503');

    const campA = await supabase.rpc('manage_department_welfare_campaign', {
      p_action: 'create',
      p_ministry_id: 'min-wel-a',
      p_beneficiary_member_id: 'prof-wel-m1',
      p_welfare_reason: 'marriage',
      p_campaign_name: 'Grace Wedding Support',
      p_target_amount: 1000,
      p_expected_contribution: 200,
      p_currency_code: 'SLE',
      p_deadline: '2026-12-31',
      p_status: 'active'
    });
    expect(campA.error).toBeNull();
    expect(campA.data?.scope_type).toBe('ministry');
    expect(campA.data?.ministry_id).toBe('min-wel-a');
    expect(campA.data?.beneficiary).toBe('Grace Member');

    // Create a drive in ministry B (as ministry B leader) to test cross-ministry campaign rejection
    await supabase.auth.signInWithPassword({ email: 'wel.otherleader@faithconnect.church', password: 'password123' });
    const campB = await supabase.rpc('manage_department_welfare_campaign', {
      p_action: 'create',
      p_ministry_id: 'min-wel-b',
      p_beneficiary_member_id: 'prof-wel-outsider',
      p_welfare_reason: 'sickness_medical',
      p_campaign_name: 'Branch 2 Drive',
      p_target_amount: 500,
      p_expected_contribution: 100,
      p_currency_code: 'SLE',
      p_status: 'active'
    });
    expect(campB.error).toBeNull();

    // Back to welfare_officer in branch 1
    await supabase.auth.signInWithPassword({ email: 'wel.officer@faithconnect.church', password: 'password123' });

    const wrongMinistryCamp = await supabase.rpc('record_department_welfare_contribution', {
      p_ministry_id: 'min-wel-a',
      p_member_id: 'prof-wel-m1',
      p_category: 'welfare',
      p_campaign_id: campB.data.id,
      p_amount: 200,
      p_currency_code: 'SLE',
      p_payment_method: 'cash'
    });
    expect(wrongMinistryCamp.error?.code).toBe('23503');

    const unpostedDoc = await supabase.rpc('record_department_welfare_contribution', {
      p_ministry_id: 'min-wel-a',
      p_member_id: 'prof-wel-m1',
      p_category: 'welfare',
      p_campaign_id: campA.data.id,
      p_amount: 200,
      p_currency_code: 'SLE',
      p_payment_method: 'cash',
      p_financial_document_id: 'doc-draft-1'
    });
    expect(unpostedDoc.error?.code).toBe('23514');

    const mismatchedMemberDoc = await supabase.rpc('record_department_welfare_contribution', {
      p_ministry_id: 'min-wel-a',
      p_member_id: 'prof-wel-m1',
      p_category: 'welfare',
      p_campaign_id: campA.data.id,
      p_amount: 200,
      p_currency_code: 'SLE',
      p_payment_method: 'cash',
      p_financial_document_id: 'doc-posted-other-member'
    });
    expect(mismatchedMemberDoc.error?.code).toBe('23514');

    const m1Entry = await supabase.rpc('record_department_welfare_contribution', {
      p_ministry_id: 'min-wel-a',
      p_member_id: 'prof-wel-m1',
      p_category: 'welfare',
      p_campaign_id: campA.data.id,
      p_amount: 200,
      p_currency_code: 'SLE',
      p_payment_method: 'mobile_money',
      p_financial_document_id: 'doc-posted-m1'
    });
    expect(m1Entry.error).toBeNull();

    const m2Entry = await supabase.rpc('record_department_welfare_contribution', {
      p_ministry_id: 'min-wel-a',
      p_member_id: 'prof-wel-m2',
      p_category: 'monthly_dues',
      p_amount: 200,
      p_currency_code: 'SLE',
      p_payment_method: 'cash',
      p_period_month_year: '2026-11'
    });
    expect(m2Entry.error).toBeNull();

    // 4. Verify member passbook confidentiality and non-member campaign isolation
    await supabase.auth.signInWithPassword({ email: 'wel.member1@faithconnect.church', password: 'password123' });
    const m1Entries = await supabase.from('welfare_passbook_entries').select('*').eq('scope_type', 'ministry');
    expect(m1Entries.error).toBeNull();
    expect((m1Entries.data || []).length).toBe(1);
    expect(m1Entries.data![0].member_id).toBe('prof-wel-m1');

    const m1Camps = await supabase.from('welfare_campaigns').select('*').eq('scope_type', 'ministry');
    expect((m1Camps.data || []).map((c: any) => c.id)).toEqual([campA.data.id]);

    await supabase.auth.signInWithPassword({ email: 'wel.outsider@faithconnect.church', password: 'password123' });
    const outsiderCamps = await supabase.from('welfare_campaigns').select('*').eq('scope_type', 'ministry');
    expect((outsiderCamps.data || []).length).toBe(0);
    const outsiderEntries = await supabase.from('welfare_passbook_entries').select('*').eq('scope_type', 'ministry');
    expect((outsiderEntries.data || []).length).toBe(0);

    // 5. Verify audit log entries were written
    const dbAfter = JSON.parse(memoryStorage.getItem(DB_KEY)!);
    const actions = (dbAfter.audit_logs || []).map((a: any) => a.action);
    expect(actions).toContain('department_welfare_campaign.created');
    expect(actions).toContain('department_welfare_contribution.recorded');
  });
});
