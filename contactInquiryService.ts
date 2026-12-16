import { supabase } from './supabaseClient';
import { supabaseDataClient, supabaseMemberIntegrationEnabled } from './supabaseIntegration';
import type {
  ContactInquiryCategory,
  ContactInquiryStatus,
  PublicContactInquiry,
  PublicContactInquiryReceipt,
  SubmitPublicContactInquiryInput
} from './types';

export const CONTACT_INQUIRIES_UPDATED_EVENT = 'church_contact_inquiries_updated';

const CONTACT_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const CONTACT_INQUIRY_CATEGORY_META: Record<
  ContactInquiryCategory,
  { label: string; description: string }
> = {
  general: {
    label: 'General Enquiry',
    description: 'Church schedule, directions, or office questions'
  },
  first_visit: {
    label: 'Plan a First Visit',
    description: 'Sunday welcome, family hospitality, or campus visit'
  },
  prayer: {
    label: 'Prayer Request',
    description: 'Confidential prayer support with pastoral leaders'
  },
  pastoral_care: {
    label: 'Pastoral Care',
    description: 'Confidential counsel, hospital visitation, dedication, or bereavement'
  },
  membership: {
    label: 'Membership & Fellowship',
    description: 'New believers, water baptism, or ministry fellowship'
  },
  media_events: {
    label: 'Events & Media',
    description: 'Programmes, choir, livestreaming, or venue questions'
  }
};

export function isConfidentialPastoralCategory(
  category: ContactInquiryCategory | string | null | undefined
): boolean {
  return category === 'prayer' || category === 'pastoral_care';
}

export const CONTACT_INQUIRY_STATUS_META: Record<
  ContactInquiryStatus,
  { label: string; tone: string }
> = {
  new: {
    label: 'New',
    tone: 'text-rose-700'
  },
  in_progress: {
    label: 'In Progress',
    tone: 'text-amber-700'
  },
  responded: {
    label: 'Responded',
    tone: 'text-emerald-700'
  },
  archived: {
    label: 'Archived',
    tone: 'text-slate-500'
  }
};

export const CONTACT_INQUIRY_CATEGORIES = Object.keys(
  CONTACT_INQUIRY_CATEGORY_META
) as ContactInquiryCategory[];

export const CONTACT_INQUIRY_STATUSES = Object.keys(
  CONTACT_INQUIRY_STATUS_META
) as ContactInquiryStatus[];

function resolveInquiryClient() {
  return supabaseMemberIntegrationEnabled && supabaseDataClient ? supabaseDataClient : supabase;
}

function notifyInquiriesUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(CONTACT_INQUIRIES_UPDATED_EVENT));
  }
}

export async function submitPublicContactInquiry(
  input: SubmitPublicContactInquiryInput
): Promise<PublicContactInquiryReceipt> {
  const fullName = String(input.fullName || '').trim();
  const email = String(input.email || '').trim().toLowerCase();
  const phone = input.phone ? String(input.phone).trim() : '';
  const category = (input.category || 'general') as ContactInquiryCategory;
  const branchId = input.branchId ? String(input.branchId).trim() : null;
  const subject = input.subject ? String(input.subject).trim() : '';
  const message = String(input.message || '').trim();
  const idempotencyKey = input.idempotencyKey ? String(input.idempotencyKey).trim() : '';

  if (fullName.length < 2 || fullName.length > 120) {
    throw new Error('Please enter your full name (2 to 120 characters).');
  }
  if (email.length < 5 || email.length > 160 || !CONTACT_EMAIL_REGEX.test(email)) {
    throw new Error('Please enter a valid email address.');
  }
  if (phone.length > 40) {
    throw new Error('Phone number cannot exceed 40 characters.');
  }
  if (!CONTACT_INQUIRY_CATEGORIES.includes(category)) {
    throw new Error('Please select a valid enquiry topic.');
  }
  if (subject.length > 140) {
    throw new Error('Subject cannot exceed 140 characters.');
  }
  if (message.length < 5 || message.length > 3000) {
    throw new Error('Please enter a message between 5 and 3000 characters.');
  }
  if (idempotencyKey && (idempotencyKey.length < 8 || idempotencyKey.length > 128)) {
    throw new Error('Invalid submission reference key.');
  }

  const client = resolveInquiryClient();
  const { data, error } = await client.rpc('submit_public_contact_inquiry', {
    p_full_name: fullName,
    p_email: email,
    p_phone: phone || null,
    p_category: category,
    p_branch_id: branchId || null,
    p_subject: subject || null,
    p_message: message,
    p_idempotency_key: idempotencyKey || null
  });

  if (error) {
    throw new Error(error.message || 'Unable to send your message right now.');
  }
  if (!data) {
    throw new Error('Your message could not be confirmed.');
  }

  notifyInquiriesUpdated();
  return data as PublicContactInquiryReceipt;
}

export async function listPublicContactInquiries(filters?: {
  status?: ContactInquiryStatus | null;
  branchId?: string | null;
  category?: ContactInquiryCategory | null;
}): Promise<PublicContactInquiry[]> {
  const client = resolveInquiryClient();
  const { data, error } = await client.rpc('list_public_contact_inquiries', {
    p_status: filters?.status || null,
    p_branch_id: filters?.branchId || null,
    p_category: filters?.category || null
  });

  if (error) {
    throw new Error(error.message || 'Unable to load contact enquiries.');
  }

  return Array.isArray(data) ? (data as PublicContactInquiry[]) : [];
}

export async function updatePublicContactInquiry(input: {
  inquiryId: string;
  status?: ContactInquiryStatus | null;
  assignedToProfileId?: string | null;
  clearAssignee?: boolean;
  staffNotes?: string | null;
  responseSummary?: string | null;
}): Promise<PublicContactInquiry> {
  const inquiryId = String(input.inquiryId || '').trim();
  if (!inquiryId) {
    throw new Error('Select a valid contact enquiry to update.');
  }

  const client = resolveInquiryClient();
  const { data, error } = await client.rpc('update_public_contact_inquiry', {
    p_inquiry_id: inquiryId,
    p_status: input.status ?? null,
    p_assigned_to_profile_id: input.assignedToProfileId ?? null,
    p_clear_assignee: Boolean(input.clearAssignee),
    p_staff_notes: input.staffNotes !== undefined ? input.staffNotes : null,
    p_response_summary: input.responseSummary !== undefined ? input.responseSummary : null
  });

  if (error) {
    throw new Error(error.message || 'Unable to update this contact enquiry.');
  }
  if (!data) {
    throw new Error('Contact enquiry update was not saved.');
  }

  notifyInquiriesUpdated();
  return data as PublicContactInquiry;
}

export async function deletePublicContactInquiry(inquiryId: string): Promise<boolean> {
  const targetId = String(inquiryId || '').trim();
  if (!targetId) {
    throw new Error('Select an enquiry to delete.');
  }

  const client = resolveInquiryClient();
  const { data, error } = await client.rpc('delete_public_contact_inquiry', {
    p_inquiry_id: targetId
  });

  if (error) {
    throw new Error(error.message || 'Unable to delete this contact enquiry.');
  }

  notifyInquiriesUpdated();
  return Boolean(data);
}

/**
 * Neutralizes spreadsheet formula prefixes (=, +, -, @, tab, CR) and quotes CSV cells safely.
 */
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const cleaned = raw.replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(cleaned) ? `'${cleaned}` : cleaned;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function buildContactInquiriesCsv(inquiries: PublicContactInquiry[]): string {
  const headers = [
    'Reference',
    'Submitted At',
    'Status',
    'Topic',
    'Campus / Office',
    'Full Name',
    'Email',
    'Phone',
    'Subject',
    'Message',
    'Assigned To',
    'Staff Notes',
    'Response Summary',
    'Responded At'
  ];

  const rows = inquiries.map(item => [
    item.reference_code,
    item.created_at,
    CONTACT_INQUIRY_STATUS_META[item.status]?.label || item.status,
    CONTACT_INQUIRY_CATEGORY_META[item.category]?.label || item.category,
    item.branch_name || 'Central Church Office',
    item.full_name,
    item.email,
    item.phone || '',
    item.subject || '',
    item.message,
    item.assigned_to_name || '',
    item.staff_notes || '',
    item.response_summary || '',
    item.responded_at || ''
  ]);

  return [headers, ...rows]
    .map(cols => cols.map(escapeCsvCell).join(','))
    .join('\r\n');
}
