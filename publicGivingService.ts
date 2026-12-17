import { supabase } from './supabaseClient';
import { isSupabaseMockMode, supabaseDataClient, supabaseMemberIntegrationEnabled } from './supabaseIntegration';

export const PUBLIC_GIVING_UPDATED_EVENT = 'church_public_giving_updated';

export type PublicDonationPaymentMethod = 'card' | 'mobile_money' | 'bank_transfer';

export type GivingEmailReceiptStatus =
  | 'pending'
  | 'sending'
  | 'sent'
  | 'failed'
  | 'provider_unconfigured'
  | 'demo_mode';

export interface PublicRecentDonor {
  id: string;
  display_name: string;
  initials: string;
  amount: number;
  currency_code: string;
  fund_name: string;
  created_at: string;
}

export interface SubmitPublicDonationInput {
  donorName: string;
  donorEmail: string;
  donorPhone?: string | null;
  amount: number;
  currencyCode?: string;
  fundName?: string;
  paymentMethod: PublicDonationPaymentMethod;
  paymentReference?: string | null;
  branchId?: string | null;
  isPublicRecognition?: boolean;
  note?: string | null;
  idempotencyKey?: string | null;
}

export interface PublicDonationReceipt {
  donation_id: string;
  receipt_code: string;
  donor_name: string;
  donor_email_masked?: string;
  email_receipt_status?: GivingEmailReceiptStatus;
  is_public_recognition?: boolean;
  initials: string;
  amount: number;
  currency_code: string;
  fund_name: string;
  payment_method: PublicDonationPaymentMethod;
  branch_id?: string | null;
  branch_name?: string | null;
  status: string;
  submitted_at: string;
}

export interface GivingEmailDispatchResult {
  ok: boolean;
  emailStatus: GivingEmailReceiptStatus;
  maskedEmail: string;
  alreadySent?: boolean;
  message: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function resolveGivingClient() {
  return supabaseMemberIntegrationEnabled && supabaseDataClient ? supabaseDataClient : supabase;
}

export function computeDonorInitials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
  }
  return (parts[0]?.[0] || 'G').toUpperCase();
}

export function maskEmailAddress(email: string): string {
  const clean = String(email || '').trim().toLowerCase();
  const atIndex = clean.indexOf('@');
  if (atIndex <= 0) return '';
  const local = clean.slice(0, atIndex);
  const domain = clean.slice(atIndex + 1);
  if (!domain) return '';
  if (local.length <= 2) {
    return `${local[0] || '*'}***@${domain}`;
  }
  return `${local[0]}***${local[local.length - 1]}@${domain}`;
}

export function formatGivingCurrency(amount: number, currencyCode = 'USD'): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const code = String(currencyCode || 'USD').trim().toUpperCase();
  if (code === 'USD') {
    return `$${safeAmount.toLocaleString('en-US', {
      minimumFractionDigits: Number.isInteger(safeAmount) ? 0 : 2,
      maximumFractionDigits: 2
    })}`;
  }
  return `${code} ${safeAmount.toLocaleString('en-US', {
    minimumFractionDigits: Number.isInteger(safeAmount) ? 0 : 2,
    maximumFractionDigits: 2
  })}`;
}

export function buildPublicReceiptText(receipt: PublicDonationReceipt): string {
  const methodLabel =
    receipt.payment_method === 'mobile_money'
      ? 'Mobile Money'
      : receipt.payment_method === 'bank_transfer'
        ? 'Bank Transfer'
        : 'Card Giving Commitment';
  const submittedLabel = receipt.submitted_at
    ? new Date(receipt.submitted_at).toLocaleString('en-US', {
        dateStyle: 'medium',
        timeStyle: 'short'
      })
    : '';

  return [
    'FAITH HEALING BIBLE CHURCH — OFFICIAL GIVING RECEIPT',
    '====================================================',
    `Receipt Reference : ${receipt.receipt_code}`,
    `Supporter Name    : ${receipt.donor_name}`,
    ...(receipt.donor_email_masked ? [`Email on Record   : ${receipt.donor_email_masked}`] : []),
    `Gift Amount       : ${formatGivingCurrency(receipt.amount, receipt.currency_code)}`,
    `Fund Designation  : ${receipt.fund_name}`,
    `Payment Method    : ${methodLabel}`,
    `Campus            : ${receipt.branch_name || 'Central Church Fund'}`,
    `Status            : ${receipt.status === 'recorded' ? 'Confirmed' : receipt.status}`,
    ...(submittedLabel ? [`Submitted At      : ${submittedLabel}`] : []),
    '',
    '"God loves a cheerful giver." — 2 Corinthians 9:7'
  ].join('\n');
}

export async function submitPublicDonation(
  input: SubmitPublicDonationInput
): Promise<PublicDonationReceipt> {
  const donorName = String(input.donorName || '').trim();
  const donorEmail = String(input.donorEmail || '').trim().toLowerCase();
  const donorPhone = input.donorPhone ? String(input.donorPhone).trim() : '';
  const amount = Number(input.amount);
  const currencyCode = String(input.currencyCode || 'USD').trim().toUpperCase();
  const fundName = String(input.fundName || 'General Offering').trim() || 'General Offering';
  const paymentMethod = input.paymentMethod;
  const paymentReference = input.paymentReference ? String(input.paymentReference).trim() : '';
  const branchId = input.branchId ? String(input.branchId).trim() : null;
  const isPublicRecognition = input.isPublicRecognition === true;
  const note = input.note ? String(input.note).trim() : '';
  const idempotencyKey = input.idempotencyKey ? String(input.idempotencyKey).trim() : '';

  if (donorName.length < 2 || donorName.length > 120) {
    throw new Error('Please enter your full name (2 to 120 characters).');
  }
  if (donorEmail.length < 5 || donorEmail.length > 160 || !EMAIL_REGEX.test(donorEmail)) {
    throw new Error('Please enter a valid email address for your giving receipt.');
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
    throw new Error('Please enter a valid giving amount greater than zero.');
  }
  if (!['card', 'mobile_money', 'bank_transfer'].includes(paymentMethod)) {
    throw new Error('Please select a supported giving method.');
  }
  if (paymentReference.length > 100) {
    throw new Error('Payment reference cannot exceed 100 characters.');
  }
  if (donorPhone.length > 40) {
    throw new Error('Phone number cannot exceed 40 characters.');
  }
  if (note.length > 500) {
    throw new Error('Note cannot exceed 500 characters.');
  }
  if (idempotencyKey && (idempotencyKey.length < 8 || idempotencyKey.length > 128)) {
    throw new Error('Invalid submission reference key.');
  }

  const client = resolveGivingClient();
  const { data, error } = await client.rpc('submit_public_giving_donation', {
    p_donor_name: donorName,
    p_donor_email: donorEmail,
    p_amount: Math.round(amount * 100) / 100,
    p_currency_code: currencyCode,
    p_fund_name: fundName,
    p_payment_method: paymentMethod,
    p_payment_reference: paymentReference || null,
    p_branch_id: branchId || null,
    p_donor_phone: donorPhone || null,
    p_is_public_recognition: isPublicRecognition,
    p_note: note || null,
    p_idempotency_key: idempotencyKey || null
  });

  if (error) {
    throw new Error(error.message || 'Unable to process your giving submission right now.');
  }
  if (!data) {
    throw new Error('Your giving confirmation could not be verified.');
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(PUBLIC_GIVING_UPDATED_EVENT));
  }

  const receipt = data as PublicDonationReceipt;
  return {
    ...receipt,
    donor_email_masked: receipt.donor_email_masked || maskEmailAddress(donorEmail)
  };
}

export async function triggerGivingReceiptEmail(
  donationId: string,
  receiptCode: string,
  donorEmail?: string
): Promise<GivingEmailDispatchResult> {
  const maskedEmail = maskEmailAddress(donorEmail || '');
  const cleanId = String(donationId || '').trim();
  const cleanCode = String(receiptCode || '').trim().toUpperCase();

  if (!cleanId || !cleanCode) {
    return {
      ok: false,
      emailStatus: 'failed',
      maskedEmail,
      message: 'Donation receipt reference is missing for email confirmation.'
    };
  }

  if (isSupabaseMockMode) {
    return {
      ok: false,
      emailStatus: 'demo_mode',
      maskedEmail,
      message: maskedEmail
        ? `Preview mode: your gift receipt for ${maskedEmail} is saved locally and ready to download. Configure Supabase with an email provider key to dispatch live emails.`
        : 'Preview mode: your gift receipt is saved locally and ready to download.'
    };
  }

  if (!(supabaseMemberIntegrationEnabled && supabaseDataClient)) {
    return {
      ok: false,
      emailStatus: 'failed',
      maskedEmail,
      message: 'Supabase is not configured. Configure the database connection before sending giving receipt emails.'
    };
  }

  try {
    const { data, error } = await supabaseDataClient.functions.invoke('send-giving-receipt-email', {
      body: { donationId: cleanId, receiptCode: cleanCode }
    });

    if (error) {
      return {
        ok: false,
        emailStatus: 'failed',
        maskedEmail,
        message:
          'Your gift was recorded, but the automatic email service is unavailable right now. Please download your receipt copy below.'
      };
    }

    const payload = (data || {}) as Partial<GivingEmailDispatchResult>;
    const emailStatus = payload.emailStatus || (payload.ok ? 'sent' : 'failed');
    return {
      ok: Boolean(payload.ok),
      emailStatus,
      maskedEmail: payload.maskedEmail || maskedEmail,
      alreadySent: payload.alreadySent,
      message:
        payload.message ||
        (payload.ok
          ? `A confirmation email was sent to ${payload.maskedEmail || maskedEmail}.`
          : 'Your gift was recorded. Please download a receipt copy below.')
    };
  } catch {
    return {
      ok: false,
      emailStatus: 'failed',
      maskedEmail,
      message:
        'Your gift was recorded, but we could not reach the email confirmation service right now. You can download your receipt copy below.'
    };
  }
}

export async function listPublicRecentDonors(limit = 20): Promise<PublicRecentDonor[]> {
  const client = resolveGivingClient();
  const { data, error } = await client.rpc('get_public_recent_donors', {
    p_limit: limit
  });

  if (error) {
    throw new Error(error.message || 'Unable to load recent supporters.');
  }

  return Array.isArray(data) ? (data as PublicRecentDonor[]) : [];
}
