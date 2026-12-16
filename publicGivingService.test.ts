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
  submitPublicDonation,
  listPublicRecentDonors,
  formatGivingCurrency,
  computeDonorInitials,
  maskEmailAddress,
  buildPublicReceiptText,
  triggerGivingReceiptEmail
} = await import('./publicGivingService');

beforeEach(async () => {
  memoryStorage.clear();
  await supabase.auth.signOut();
});

describe('Public Giving & Donations Service', () => {
  test('public visitors can submit gifts without login and receive a confirmation receipt', async () => {
    const receipt = await submitPublicDonation({
      donorName: 'Miriam Sesay',
      donorEmail: 'miriam.sesay@example.org',
      donorPhone: '+232 76 444 555',
      amount: 75,
      currencyCode: 'USD',
      fundName: 'Building & Sanctuary Expansion',
      paymentMethod: 'mobile_money',
      paymentReference: 'MOMO-882910',
      branchId: 'branch-1',
      isPublicRecognition: true,
      note: 'For sanctuary audio upgrades'
    });

    expect(receipt.receipt_code).toMatch(/^FHBC-GIV-[A-Z0-9]{6,8}$/);
    expect(receipt.amount).toBe(75);
    expect(receipt.currency_code).toBe('USD');
    expect(receipt.fund_name).toBe('Building & Sanctuary Expansion');
    expect(receipt.payment_method).toBe('mobile_money');
    expect(receipt.branch_id).toBe('branch-1');
    expect(receipt.branch_name).toBe('Grace Cathedral (Main Campus)');
    expect(receipt.donor_email_masked).toBe('m***y@example.org');
    expect(receipt.email_receipt_status).toBe('pending');
    expect(receipt.initials).toBe('MS');
    expect(receipt.status).toBe('recorded');
  });

  test('validates donation amounts, email addresses, donor names, and payment methods', async () => {
    await expect(
      submitPublicDonation({
        donorName: 'A',
        donorEmail: 'valid@example.org',
        amount: 25,
        paymentMethod: 'card'
      })
    ).rejects.toThrow(/full name/i);

    await expect(
      submitPublicDonation({
        donorName: 'John Doe',
        donorEmail: 'not-an-email',
        amount: 25,
        paymentMethod: 'card'
      })
    ).rejects.toThrow(/valid email/i);

    await expect(
      submitPublicDonation({
        donorName: 'John Doe',
        donorEmail: 'john@example.org',
        amount: 0,
        paymentMethod: 'card'
      })
    ).rejects.toThrow(/greater than zero/i);

    await expect(
      submitPublicDonation({
        donorName: 'John Doe',
        donorEmail: 'john@example.org',
        amount: 50,
        paymentMethod: 'crypto' as any
      })
    ).rejects.toThrow(/supported giving method/i);
  });

  test('blocks direct table access to donor PII and omits PII from recent supporters feed', async () => {
    const directRead = await supabase.from('public_giving_donations').select('*');
    expect(directRead.error).not.toBeNull();
    expect(directRead.error?.code).toBe('42501');

    const directInsert = await supabase.from('public_giving_donations').insert({
      donor_name: 'Bypass',
      donor_email: 'bypass@example.org',
      amount: 10,
      payment_method: 'card'
    });
    expect(directInsert.error).not.toBeNull();
    expect(directInsert.error?.code).toBe('42501');

    const defaultPrivateReceipt = await submitPublicDonation({
      donorName: 'Private By Default Donor',
      donorEmail: 'private-default@example.org',
      amount: 120,
      paymentMethod: 'card'
    });
    expect(defaultPrivateReceipt.is_public_recognition).toBe(false);

    await submitPublicDonation({
      donorName: 'Private Supporter',
      donorEmail: 'private@example.org',
      amount: 150,
      paymentMethod: 'card',
      isPublicRecognition: false
    });

    await submitPublicDonation({
      donorName: 'Grace Conteh',
      donorEmail: 'grace.conteh@example.org',
      donorPhone: '+232 76 999 888',
      amount: 50,
      paymentMethod: 'card',
      isPublicRecognition: true
    });

    const recent = await listPublicRecentDonors(20);
    expect(recent.length).toBeGreaterThanOrEqual(5);
    expect(recent.some(d => d.display_name === 'Grace Conteh')).toBe(true);
    expect(recent.some(d => d.display_name === 'Private Supporter')).toBe(false);
    expect(recent.some(d => d.display_name === 'Private By Default Donor')).toBe(false);

    for (const donor of recent) {
      expect((donor as any).donor_email).toBeUndefined();
      expect((donor as any).donor_phone).toBeUndefined();
      expect((donor as any).payment_reference).toBeUndefined();
      expect(donor.initials.length).toBeGreaterThanOrEqual(1);
    }
  });

  test('formats currencies, computes donor initials, masks emails, and builds downloadable receipts', async () => {
    expect(formatGivingCurrency(25, 'USD')).toBe('$25');
    expect(formatGivingCurrency(1250.5, 'USD')).toBe('$1,250.50');
    expect(formatGivingCurrency(500, 'SLE')).toBe('SLE 500');
    expect(computeDonorInitials('John Doe')).toBe('JD');
    expect(computeDonorInitials('Thomas S.')).toBe('TS');
    expect(computeDonorInitials('Miriam')).toBe('M');
    expect(maskEmailAddress('ab@example.com')).toBe('a***@example.com');
    expect(maskEmailAddress('miriam@example.com')).toBe('m***m@example.com');

    const text = buildPublicReceiptText({
      donation_id: 'don-1',
      receipt_code: 'FHBC-GIV-ABC123',
      donor_name: 'Miriam Sesay',
      donor_email_masked: 'm***y@example.com',
      initials: 'MS',
      amount: 75,
      currency_code: 'USD',
      fund_name: 'Sunday Offering',
      payment_method: 'card',
      branch_name: 'Grace Cathedral',
      status: 'recorded',
      submitted_at: '2026-12-10T10:30:00Z'
    });
    expect(text).toContain('FHBC-GIV-ABC123');
    expect(text).toContain('$75');
    expect(text).toContain('Grace Cathedral');

    const dispatch = await triggerGivingReceiptEmail('don-1', 'FHBC-GIV-ABC123', 'miriam@example.com');
    expect(dispatch.emailStatus).toBe('demo_mode');
    expect(dispatch.maskedEmail).toBe('m***m@example.com');
  });
});
