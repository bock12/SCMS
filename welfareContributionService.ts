import { supabase } from './supabaseClient';
import { getGivingConfig } from './givingConfig';
import type {
  ContributionCategory,
  MemberContribution,
  MemberWelfareCard,
  WelfareCampaignDrive,
  WelfareReason
} from './types';

export const DEFAULT_MONTHLY_DUES_AMOUNT = 200;
export const DEPT_WELFARE_UPDATED_EVENT = 'dept_welfare_updated';

export const getDefaultWelfareCurrency = (): string => {
  try {
    return getGivingConfig().currency_code || 'SLE';
  } catch {
    return 'SLE';
  }
};

export const getCurrentBillingCycle = (referenceDate: Date = new Date()): string => {
  const year = referenceDate.getFullYear();
  const month = String(referenceDate.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
};

/**
 * Canonical ID matching only — name-based fallback matching is intentionally
 * excluded from operational identity resolution.
 */
export const doesContributionMatchMember = (
  contrib: Pick<MemberContribution, 'member_id'>,
  memberId: string
): boolean => {
  const normalizedTarget = String(memberId || '').trim();
  const normalizedEntry = String(contrib.member_id || '').trim();
  return Boolean(normalizedTarget && normalizedEntry && normalizedEntry === normalizedTarget);
};

export const getWelfareReasonLabel = (reason?: WelfareReason): string => {
  switch (reason) {
    case 'marriage':
      return '💍 Wedding & Marriage Celebration';
    case 'burial_bereavement':
      return '🕊️ Burial & Bereavement Support';
    case 'sickness_medical':
      return '🏥 Sickness & Medical Relief';
    case 'naming_ceremony':
      return '👶 Child Naming Ceremony';
    case 'emergency_hardship':
      return '🚨 Emergency Welfare Relief';
    default:
      return '🤝 General Welfare Contribution';
  }
};

export const getCategoryBadgeColor = (category: ContributionCategory): string => {
  switch (category) {
    case 'welfare':
      return 'bg-purple-100 text-purple-900 border-purple-200';
    case 'monthly_dues':
      return 'bg-emerald-100 text-emerald-900 border-emerald-200';
    case 'special_support':
      return 'bg-blue-100 text-blue-900 border-blue-200';
    case 'pledge':
      return 'bg-amber-100 text-amber-900 border-amber-200';
  }
};

export const generateWelfareCardNumber = (
  deptName: string,
  memberId: string,
  issuedYear: number = new Date().getFullYear()
): string => {
  const acronym =
    deptName
      .split(/\s+/)
      .filter(Boolean)
      .map(w => w[0])
      .join('')
      .toUpperCase()
      .slice(0, 4) || 'DEPT';
  const cleanId = memberId.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase() || '0001';
  return `WEL-${acronym}-${issuedYear}-${cleanId}`;
};

export const generatePassbookVerificationCode = (
  cardNumber: string,
  memberId: string,
  totalPaid: number,
  entryCount: number
): string => {
  const input = `${cardNumber}|${memberId}|${totalPaid.toFixed(2)}|${entryCount}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `FC-PB-${(hash >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
};

function mapCampaignRow(row: any, ministryNameById: Map<string, string>, fallbackName = ''): WelfareCampaignDrive {
  const ministryId = row.ministry_id ?? null;
  const resolvedName = (ministryId && ministryNameById.get(ministryId)) || fallbackName || 'Department';
  const rawStatus = String(row.status || 'active').toLowerCase();
  const status: WelfareCampaignDrive['status'] =
    rawStatus === 'completed'
      ? 'completed'
      : rawStatus === 'cancelled' || rawStatus === 'archived' || rawStatus === 'closed'
      ? 'closed'
      : 'active';

  return {
    id: row.id,
    ministry_id: ministryId,
    department_name: resolvedName,
    beneficiary_member_id: row.beneficiary_member_id || undefined,
    beneficiary_member_name: row.beneficiary || 'Church Member',
    reason: (row.welfare_reason || 'general_welfare') as WelfareReason,
    title: row.campaign_name || 'Welfare Drive',
    description: row.purpose || undefined,
    expected_amount_per_member: Number(row.expected_contribution ?? 0),
    target_total_amount: Number(row.target_amount ?? 0),
    deadline: row.deadline || '',
    status,
    created_at: row.created_at || new Date().toISOString(),
    created_by: row.created_by_name || 'Department Welfare Lead'
  };
}

function mapContributionRow(
  row: any,
  ministryNameById: Map<string, string>,
  fallbackName = ''
): MemberContribution {
  const ministryId = row.ministry_id ?? null;
  const resolvedName = (ministryId && ministryNameById.get(ministryId)) || fallbackName || 'Department';

  return {
    id: row.id,
    ministry_id: ministryId,
    department_name: resolvedName,
    campaign_id: row.campaign_id || undefined,
    member_id: row.member_id || '',
    member_name: row.member_name || '',
    welfare_card_number: row.welfare_card_number || undefined,
    category: (row.category || 'welfare') as ContributionCategory,
    welfare_reason: (row.welfare_reason || undefined) as WelfareReason | undefined,
    special_support_purpose: row.special_support_purpose || undefined,
    period_month_year: row.period_month_year || undefined,
    pledged_amount:
      row.pledged_amount !== null && row.pledged_amount !== undefined
        ? Number(row.pledged_amount)
        : undefined,
    amount: Number(row.amount ?? 0),
    currency: row.currency_code || row.currency || getDefaultWelfareCurrency(),
    date: row.entry_date || row.created_at || new Date().toISOString(),
    payment_method: row.payment_method || 'cash',
    transaction_ref: row.transaction_ref || undefined,
    financial_document_id: row.financial_document_id || null,
    recorded_by: row.recorded_by_name || 'Welfare Officer',
    notes: row.notes || undefined
  };
}

export async function loadDepartmentWelfareData(
  ministryId: string,
  ministryName: string
): Promise<{
  campaigns: WelfareCampaignDrive[];
  contributions: MemberContribution[];
  error: { message: string } | null;
}> {
  if (!ministryId) {
    return { campaigns: [], contributions: [], error: null };
  }

  const [campRes, entryRes] = await Promise.all([
    supabase
      .from('welfare_campaigns')
      .select('*')
      .eq('scope_type', 'ministry')
      .eq('ministry_id', ministryId),
    supabase
      .from('welfare_passbook_entries')
      .select('*')
      .eq('scope_type', 'ministry')
      .eq('ministry_id', ministryId)
  ]);

  const firstError = campRes.error || entryRes.error;
  if (firstError) {
    return {
      campaigns: [],
      contributions: [],
      error: { message: firstError.message || 'Unable to load department welfare records.' }
    };
  }

  const nameMap = new Map<string, string>([[ministryId, ministryName]]);
  const campaigns = ((campRes.data || []) as any[])
    .filter(r => r.status !== 'draft' && r.status !== 'archived' && r.status !== 'cancelled')
    .map(r => mapCampaignRow(r, nameMap, ministryName))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  const contributions = ((entryRes.data || []) as any[])
    .map(r => mapContributionRow(r, nameMap, ministryName))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  return { campaigns, contributions, error: null };
}

export async function loadMemberMinistryWelfareData(
  memberId: string,
  ministries: Array<{ id: string; name: string }>
): Promise<{
  campaigns: WelfareCampaignDrive[];
  contributions: MemberContribution[];
  error: { message: string } | null;
}> {
  if (!memberId || ministries.length === 0) {
    return { campaigns: [], contributions: [], error: null };
  }

  const ministryNameById = new Map<string, string>();
  ministries.forEach(m => {
    if (m.id) ministryNameById.set(m.id, m.name);
  });

  const [campRes, entryRes] = await Promise.all([
    supabase
      .from('welfare_campaigns')
      .select('*')
      .eq('scope_type', 'ministry'),
    supabase
      .from('welfare_passbook_entries')
      .select('*')
      .eq('scope_type', 'ministry')
      .eq('member_id', memberId)
  ]);

  const firstError = campRes.error || entryRes.error;
  if (firstError) {
    return {
      campaigns: [],
      contributions: [],
      error: { message: firstError.message || 'Unable to load ministry welfare passbooks.' }
    };
  }

  const campaigns = ((campRes.data || []) as any[])
    .filter(r => r.ministry_id && ministryNameById.has(r.ministry_id))
    .filter(r => r.status === 'active' || r.status === 'completed')
    .map(r => mapCampaignRow(r, ministryNameById))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  const contributions = ((entryRes.data || []) as any[])
    .filter(r => r.member_id === memberId && r.ministry_id && ministryNameById.has(r.ministry_id))
    .map(r => mapContributionRow(r, ministryNameById))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  return { campaigns, contributions, error: null };
}

export interface CreateDepartmentWelfareCampaignInput {
  ministry_id: string;
  department_name?: string;
  beneficiary_member_id: string;
  reason: WelfareReason;
  title: string;
  description?: string;
  expected_amount_per_member: number;
  target_total_amount: number;
  currency_code?: string;
  deadline?: string | null;
  status?: 'draft' | 'active' | 'completed' | 'cancelled' | 'archived';
}

export async function createDepartmentWelfareCampaign(
  input: CreateDepartmentWelfareCampaignInput
): Promise<{ data: WelfareCampaignDrive | null; error: { message: string } | null }> {
  const { data, error } = await supabase.rpc('manage_department_welfare_campaign', {
    p_action: 'create',
    p_ministry_id: input.ministry_id,
    p_campaign_id: null,
    p_beneficiary_member_id: input.beneficiary_member_id,
    p_welfare_reason: input.reason,
    p_campaign_name: input.title.trim(),
    p_purpose: input.description?.trim() || null,
    p_target_amount: Number(input.target_total_amount),
    p_expected_contribution: Number(input.expected_amount_per_member),
    p_currency_code: input.currency_code || getDefaultWelfareCurrency(),
    p_deadline: input.deadline || null,
    p_status: input.status || 'active'
  });

  if (error) {
    return { data: null, error: { message: error.message || 'Unable to launch welfare drive.' } };
  }

  const mapped = data
    ? mapCampaignRow(
        data,
        new Map([[input.ministry_id, input.department_name || 'Department']]),
        input.department_name
      )
    : null;

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(DEPT_WELFARE_UPDATED_EVENT, {
        detail: { ministry_id: input.ministry_id, department: input.department_name }
      })
    );
  }
  return { data: mapped, error: null };
}

export interface RecordDepartmentWelfareContributionInput {
  ministry_id: string;
  department_name?: string;
  member_id: string;
  campaign_id?: string | null;
  category: ContributionCategory;
  welfare_reason?: WelfareReason | null;
  special_support_purpose?: string | null;
  period_month_year?: string | null;
  pledged_amount?: number | null;
  amount: number;
  currency_code?: string;
  payment_method: 'cash' | 'mobile_money' | 'bank_transfer' | 'card';
  transaction_ref?: string | null;
  financial_document_id?: string | null;
  notes?: string | null;
  entry_date?: string;
  welfare_card_number?: string | null;
}

export async function recordDepartmentWelfareContribution(
  input: RecordDepartmentWelfareContributionInput
): Promise<{ data: MemberContribution | null; error: { message: string } | null }> {
  const { data, error } = await supabase.rpc('record_department_welfare_contribution', {
    p_ministry_id: input.ministry_id,
    p_member_id: input.member_id,
    p_category: input.category,
    p_amount: Number(input.amount),
    p_currency_code: input.currency_code || getDefaultWelfareCurrency(),
    p_payment_method: input.payment_method,
    p_campaign_id: input.campaign_id || null,
    p_welfare_reason: input.welfare_reason || null,
    p_special_support_purpose: input.special_support_purpose?.trim() || null,
    p_period_month_year: input.period_month_year?.trim() || null,
    p_pledged_amount:
      input.pledged_amount !== undefined && input.pledged_amount !== null
        ? Number(input.pledged_amount)
        : null,
    p_transaction_ref: input.transaction_ref?.trim() || null,
    p_financial_document_id: input.financial_document_id?.trim() || null,
    p_notes: input.notes?.trim() || null,
    p_entry_date: input.entry_date || new Date().toISOString(),
    p_welfare_card_number: input.welfare_card_number?.trim() || null
  });

  if (error) {
    return {
      data: null,
      error: { message: error.message || 'Unable to record welfare contribution.' }
    };
  }

  const mapped = data
    ? mapContributionRow(
        data,
        new Map([[input.ministry_id, input.department_name || 'Department']]),
        input.department_name
      )
    : null;

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(DEPT_WELFARE_UPDATED_EVENT, {
        detail: { ministry_id: input.ministry_id, department: input.department_name }
      })
    );
  }
  return { data: mapped, error: null };
}

export interface PassbookResolutionOptions {
  currency?: string;
  currentCycle?: string;
  expectedMonthlyDues?: number;
  issuedDate?: string;
}

export interface AnnualDuesMonthCell {
  monthKey: string;
  label: string;
  paidAmount: number;
  expectedAmount: number;
  status: 'paid' | 'partial' | 'pending' | 'upcoming';
}

export interface MemberPassbookDetail {
  card: MemberWelfareCard;
  entries: MemberContribution[];
  reciprocity: MemberReciprocityStanding;
  duesMatrix: AnnualDuesMonthCell[];
  campaigns: WelfareCampaignDrive[];
}

export interface MemberReciprocityStanding {
  member_id: string;
  member_name: string;
  total_drives_count: number;
  drives_participated_count: number;
  participation_rate: number;
  standing_label: string;
  badge_color: string;
  welfare_eligibility_note: string;
  outstanding_drives: WelfareCampaignDrive[];
}

export const getMemberReciprocityRating = (
  memberId: string,
  memberName: string,
  contributions: MemberContribution[],
  campaigns: WelfareCampaignDrive[]
): MemberReciprocityStanding => {
  const applicableDrives = campaigns.filter(
    c => c.status !== 'closed' && (!c.beneficiary_member_id || c.beneficiary_member_id !== memberId)
  );

  let drivesParticipated = 0;
  const outstandingDrives: WelfareCampaignDrive[] = [];

  applicableDrives.forEach(camp => {
    const memberPaid = contributions
      .filter(c => c.campaign_id === camp.id && doesContributionMatchMember(c, memberId))
      .reduce((s, c) => s + Number(c.amount), 0);

    if (memberPaid >= camp.expected_amount_per_member) {
      drivesParticipated++;
    } else {
      outstandingDrives.push(camp);
    }
  });

  const totalDrives = applicableDrives.length;
  const rate = totalDrives > 0 ? Math.round((drivesParticipated / totalDrives) * 100) : 100;

  let standingLabel = 'Exemplary Contributor (100%)';
  let badgeColor = 'bg-emerald-100 text-emerald-900 border-emerald-300';
  let eligibilityNote = 'Full 100% Welfare Drive Allowance Authorized';

  if (rate >= 80 && rate < 100) {
    standingLabel = `Good Standing (${rate}%)`;
    badgeColor = 'bg-teal-100 text-teal-900 border-teal-300';
    eligibilityNote = 'Standard 100% Welfare Support Authorized';
  } else if (rate >= 50 && rate < 80) {
    standingLabel = `Partial Standing (${rate}%)`;
    badgeColor = 'bg-amber-100 text-amber-900 border-amber-300';
    eligibilityNote = 'Pro-Rated Support (Past participation advisory notice)';
  } else if (rate < 50 && totalDrives > 0) {
    standingLabel = `Restricted Standing (${rate}%)`;
    badgeColor = 'bg-rose-100 text-rose-900 border-rose-300';
    eligibilityNote = 'Requires Board Review: Member participated in few past drives';
  }

  return {
    member_id: memberId,
    member_name: memberName,
    total_drives_count: totalDrives,
    drives_participated_count: drivesParticipated,
    participation_rate: rate,
    standing_label: standingLabel,
    badge_color: badgeColor,
    welfare_eligibility_note: eligibilityNote,
    outstanding_drives: outstandingDrives
  };
};

export const getMemberWelfareCard = (
  memberId: string,
  memberName: string,
  deptName: string,
  contributions: MemberContribution[],
  campaigns: WelfareCampaignDrive[],
  options: PassbookResolutionOptions = {}
): MemberWelfareCard => {
  const memberContribs = contributions
    .filter(c => doesContributionMatchMember(c, memberId))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const totalWelfare = memberContribs
    .filter(c => c.category === 'welfare')
    .reduce((s, c) => s + Number(c.amount), 0);
  const totalDues = memberContribs
    .filter(c => c.category === 'monthly_dues')
    .reduce((s, c) => s + Number(c.amount), 0);
  const totalSupport = memberContribs
    .filter(c => c.category === 'special_support')
    .reduce((s, c) => s + Number(c.amount), 0);
  const totalPledge = memberContribs
    .filter(c => c.category === 'pledge')
    .reduce((s, c) => s + Number(c.amount), 0);

  const currentCycle = options.currentCycle || getCurrentBillingCycle();
  const expectedMonthlyDues = options.expectedMonthlyDues ?? DEFAULT_MONTHLY_DUES_AMOUNT;
  const currency = options.currency || memberContribs[0]?.currency || getDefaultWelfareCurrency();

  const currentCycleDuesPaid = memberContribs
    .filter(
      c =>
        c.category === 'monthly_dues' &&
        (c.period_month_year || c.date.slice(0, 7)) === currentCycle
    )
    .reduce((s, c) => s + Number(c.amount), 0);

  const duesMonthsPaid = Array.from(
    new Set(
      memberContribs
        .filter(c => c.category === 'monthly_dues')
        .map(c => c.period_month_year || c.date.slice(0, 7))
        .filter(Boolean)
    )
  ).sort() as string[];

  const reciprocity = getMemberReciprocityRating(memberId, memberName, contributions, campaigns);
  const lastContrib = memberContribs[0];
  const cardNumber = lastContrib?.welfare_card_number || generateWelfareCardNumber(deptName, memberId);
  const totalAll = totalWelfare + totalDues + totalSupport + totalPledge;
  const issuedDate = options.issuedDate || `${currentCycle.slice(0, 4)}-01-10`;

  let status: MemberWelfareCard['status'] = 'Dues Pending';
  if (reciprocity.total_drives_count > 0 && reciprocity.participation_rate < 50) {
    status = 'Restricted Standing';
  } else if (currentCycleDuesPaid >= expectedMonthlyDues) {
    status = 'Good Standing';
  }

  return {
    card_number: cardNumber,
    member_id: memberId,
    member_name: memberName,
    department_name: deptName,
    issued_date: issuedDate,
    status,
    total_welfare_paid: totalWelfare,
    total_dues_paid: totalDues,
    total_support_paid: totalSupport,
    total_pledge_paid: totalPledge,
    last_contribution_date: lastContrib?.date,
    currency,
    current_cycle: currentCycle,
    current_cycle_dues_paid: currentCycleDuesPaid,
    expected_monthly_dues: expectedMonthlyDues,
    dues_months_paid: duesMonthsPaid,
    reciprocity_rate: reciprocity.participation_rate,
    reciprocity_label: reciprocity.standing_label,
    verification_code: generatePassbookVerificationCode(cardNumber, memberId, totalAll, memberContribs.length),
    entry_count: memberContribs.length
  };
};

const MONTH_SHORT_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const getMemberPassbookDetails = (
  memberId: string,
  memberName: string,
  deptName: string,
  contributions: MemberContribution[],
  campaigns: WelfareCampaignDrive[],
  options: PassbookResolutionOptions & { year?: number } = {}
): MemberPassbookDetail => {
  const currentCycle = options.currentCycle || getCurrentBillingCycle();
  const targetYear = options.year ?? Number(currentCycle.slice(0, 4));
  const expectedAmount = options.expectedMonthlyDues ?? DEFAULT_MONTHLY_DUES_AMOUNT;

  const card = getMemberWelfareCard(memberId, memberName, deptName, contributions, campaigns, {
    ...options,
    currentCycle,
    expectedMonthlyDues: expectedAmount
  });

  const entries = contributions
    .filter(c => doesContributionMatchMember(c, memberId))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const reciprocity = getMemberReciprocityRating(memberId, memberName, contributions, campaigns);

  const duesMatrix: AnnualDuesMonthCell[] = MONTH_SHORT_LABELS.map((label, idx) => {
    const monthKey = `${targetYear}-${String(idx + 1).padStart(2, '0')}`;
    const paidAmount = entries
      .filter(e => e.category === 'monthly_dues' && (e.period_month_year || e.date.slice(0, 7)) === monthKey)
      .reduce((sum, e) => sum + Number(e.amount), 0);

    let cellStatus: AnnualDuesMonthCell['status'] = 'pending';
    if (paidAmount >= expectedAmount) {
      cellStatus = 'paid';
    } else if (paidAmount > 0) {
      cellStatus = 'partial';
    } else if (monthKey > currentCycle) {
      cellStatus = 'upcoming';
    }

    return {
      monthKey,
      label,
      paidAmount,
      expectedAmount,
      status: cellStatus
    };
  });

  return {
    card,
    entries,
    reciprocity,
    duesMatrix,
    campaigns
  };
};

export const getPassbooksForMember = (
  member: { id: string; name: string; ministries: Array<{ id: string; name: string }> },
  contributions: MemberContribution[],
  campaigns: WelfareCampaignDrive[],
  options: PassbookResolutionOptions & { year?: number } = {}
): MemberPassbookDetail[] => {
  const seen = new Set<string>();
  const uniqueMinistries: Array<{ id: string; name: string }> = [];

  member.ministries.forEach(ministry => {
    const trimmedId = ministry.id.trim();
    if (trimmedId && !seen.has(trimmedId)) {
      seen.add(trimmedId);
      uniqueMinistries.push({ id: trimmedId, name: ministry.name.trim() || 'Ministry' });
    }
  });

  return uniqueMinistries.map(ministry => {
    const minContribs = contributions.filter(c => c.ministry_id === ministry.id);
    const minCampaigns = campaigns.filter(c => c.ministry_id === ministry.id);
    const detail = getMemberPassbookDetails(
      member.id,
      member.name,
      ministry.name,
      minContribs,
      minCampaigns,
      options
    );
    return {
      ...detail,
      card: {
        ...detail.card,
        scope_type: 'ministry',
        scope_id: ministry.id
      }
    };
  });
};

export const matchesWelfareCardSearch = (
  memberName: string,
  card: Pick<MemberWelfareCard, 'card_number' | 'verification_code'>,
  rawQuery: string
): boolean => {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return true;
  return (
    memberName.toLowerCase().includes(query) ||
    card.card_number.toLowerCase().includes(query) ||
    (card.verification_code || '').toLowerCase().includes(query)
  );
};

export const sanitizeCsvCell = (value: unknown): string => {
  const raw = String(value ?? '');
  const trimmedStart = raw.replace(/^[\u0000-\u001F\s]+/, '');
  const safe = /^[=+\-@\t\r]/.test(trimmedStart) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
};

export const buildPassbookCsv = (detail: MemberPassbookDetail): string => {
  const header = [
    'Date',
    'Card Number',
    'Member Name',
    'Department',
    'Category',
    'Period / Purpose',
    'Payment Method',
    'Transaction Ref',
    'Recorded By',
    'Currency',
    'Amount',
    'Notes'
  ]
    .map(sanitizeCsvCell)
    .join(',');

  const rows = detail.entries.map(entry => {
    const periodOrPurpose =
      entry.category === 'monthly_dues'
        ? entry.period_month_year || entry.date.slice(0, 7)
        : entry.category === 'pledge'
        ? `${entry.special_support_purpose || 'Pledge Commitment'}${
            entry.pledged_amount
              ? ` (Target ${entry.currency || detail.card.currency || 'SLE'} ${Number(entry.pledged_amount).toLocaleString()})`
              : ''
          }`
        : entry.category === 'special_support'
        ? entry.special_support_purpose || 'Special Support'
        : getWelfareReasonLabel(entry.welfare_reason);

    return [
      entry.date.slice(0, 10),
      entry.welfare_card_number || detail.card.card_number,
      entry.member_name,
      entry.department_name,
      entry.category,
      periodOrPurpose,
      entry.payment_method,
      entry.transaction_ref || '',
      entry.recorded_by,
      entry.currency || detail.card.currency || 'SLE',
      Number(entry.amount).toFixed(2),
      entry.notes || ''
    ]
      .map(sanitizeCsvCell)
      .join(',');
  });

  return [header, ...rows].join('\n');
};

export const getDeptWelfareSummary = (
  contributions: MemberContribution[],
  campaigns: WelfareCampaignDrive[]
) => {
  const totalWelfare = contributions
    .filter(c => c.category === 'welfare')
    .reduce((s, c) => s + Number(c.amount), 0);
  const totalMonthlyDues = contributions
    .filter(c => c.category === 'monthly_dues')
    .reduce((s, c) => s + Number(c.amount), 0);
  const totalSpecialSupport = contributions
    .filter(c => c.category === 'special_support')
    .reduce((s, c) => s + Number(c.amount), 0);

  return {
    totalContributions: totalWelfare + totalMonthlyDues + totalSpecialSupport,
    totalWelfare,
    totalMonthlyDues,
    totalSpecialSupport,
    recordCount: contributions.length,
    activeCampaignsCount: campaigns.filter(c => c.status === 'active').length
  };
};

export const getCampaignProgress = (
  campaign: WelfareCampaignDrive,
  contributions: MemberContribution[]
) => {
  const contribs = contributions.filter(c => c.campaign_id === campaign.id);
  const totalRaised = contribs.reduce((s, c) => s + Number(c.amount), 0);
  const contributorsCount = new Set(contribs.map(c => c.member_id).filter(Boolean)).size;
  const percentage =
    campaign.target_total_amount > 0
      ? Math.min(100, Math.round((totalRaised / campaign.target_total_amount) * 100))
      : 100;

  return {
    totalRaised,
    contributorsCount,
    percentage,
    contribs
  };
};

export interface MemberWidgetTask {
  id: string;
  member_id: string;
  member_name: string;
  task_type: 'pending_contribution' | 'duty_reminder' | 'profile_completion' | 'volunteer_assignment';
  title: string;
  description: string;
  due_date?: string;
  amount?: number;
  campaign_id?: string;
  priority: 'urgent' | 'high' | 'normal';
  badge_color: string;
}

export const getMemberActionableTasks = (
  deptRoster: { id: string; name: string; role?: string; email?: string; phone?: string; duty?: string }[],
  contributions: MemberContribution[],
  campaigns: WelfareCampaignDrive[],
  volunteers: { id: string; name: string; note?: string }[] = [],
  options: { currentCycle?: string; expectedMonthlyDues?: number; currency?: string } = {}
): MemberWidgetTask[] => {
  const tasks: MemberWidgetTask[] = [];
  const currentCycle = options.currentCycle || getCurrentBillingCycle();
  const expectedDues = options.expectedMonthlyDues ?? DEFAULT_MONTHLY_DUES_AMOUNT;
  const currency = options.currency || getDefaultWelfareCurrency();
  const todayStr = new Date().toISOString().slice(0, 10);

  deptRoster.forEach(member => {
    campaigns
      .filter(camp => camp.status === 'active')
      .forEach(camp => {
        if (camp.beneficiary_member_id && camp.beneficiary_member_id === member.id) return;

        const paidSum = contributions
          .filter(c => c.campaign_id === camp.id && doesContributionMatchMember(c, member.id))
          .reduce((s, c) => s + Number(c.amount), 0);

        if (paidSum < camp.expected_amount_per_member) {
          const isPastDeadline = Boolean(camp.deadline && camp.deadline < todayStr);
          const remaining = camp.expected_amount_per_member - paidSum;

          tasks.push({
            id: `task-contrib-${member.id}-${camp.id}`,
            member_id: member.id,
            member_name: member.name,
            task_type: 'pending_contribution',
            title: isPastDeadline
              ? `🚨 Past Deadline Contribution: ${camp.title}`
              : `💰 Drive Contribution Due: ${camp.title}`,
            description: `Outstanding balance of ${currency} ${remaining.toLocaleString()} for ${camp.beneficiary_member_name}'s welfare drive.`,
            due_date: camp.deadline,
            amount: remaining,
            campaign_id: camp.id,
            priority: isPastDeadline ? 'urgent' : 'high',
            badge_color: isPastDeadline ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'
          });
        }
      });

    const duesPaid = contributions
      .filter(
        c =>
          c.category === 'monthly_dues' &&
          doesContributionMatchMember(c, member.id) &&
          (c.period_month_year || c.date.slice(0, 7)) === currentCycle
      )
      .reduce((s, c) => s + Number(c.amount), 0);

    if (duesPaid < expectedDues) {
      tasks.push({
        id: `task-dues-${member.id}-${currentCycle}`,
        member_id: member.id,
        member_name: member.name,
        task_type: 'pending_contribution',
        title: `📅 ${currentCycle} Monthly Dues Pending`,
        description: `Regular monthly membership dues of ${currency} ${expectedDues.toLocaleString()} pending for ${member.name}.`,
        due_date: `${currentCycle}-28`,
        amount: expectedDues - duesPaid,
        priority: 'normal',
        badge_color: 'bg-emerald-100 text-emerald-800'
      });
    }

    if (member.duty && member.duty !== 'Department Member') {
      tasks.push({
        id: `task-duty-${member.id}`,
        member_id: member.id,
        member_name: member.name,
        task_type: 'duty_reminder',
        title: `🎙️ Upcoming Duty: ${member.duty}`,
        description: 'Scheduled roster duty assignment for upcoming Sunday Sanctuary Service.',
        priority: 'normal',
        badge_color: 'bg-indigo-100 text-indigo-800'
      });
    }

    if (!member.email || !member.phone) {
      tasks.push({
        id: `task-profile-${member.id}`,
        member_id: member.id,
        member_name: member.name,
        task_type: 'profile_completion',
        title: '📋 Missing Contact Information',
        description: `Member roster profile is missing ${!member.email ? 'email address' : 'phone number'}.`,
        priority: 'normal',
        badge_color: 'bg-slate-100 text-slate-700'
      });
    }
  });

  volunteers.forEach(vol => {
    tasks.push({
      id: `task-vol-${vol.id}`,
      member_id: vol.id,
      member_name: vol.name,
      task_type: 'volunteer_assignment',
      title: '🤝 Volunteer Application Awaiting Appointment',
      description: vol.note ? `"${vol.note}"` : 'Applied to join ministry roster.',
      priority: 'high',
      badge_color: 'bg-purple-100 text-purple-800'
    });
  });

  return tasks;
};
