import { supabase } from './supabaseClient';
import { sendInAppNotification } from './inAppNotificationService';
import {
  DEFAULT_MONTHLY_DUES_AMOUNT,
  generatePassbookVerificationCode,
  getCurrentBillingCycle,
  getDefaultWelfareCurrency,
  getWelfareReasonLabel,
  sanitizeCsvCell,
  type AnnualDuesMonthCell,
  type MemberPassbookDetail,
  type MemberReciprocityStanding
} from './welfareContributionService';
import type {
  ChurchBranch,
  ContributionCategory,
  District,
  GeneralWelfareCampaign,
  GeneralWelfareCampaignKind,
  GeneralWelfarePassbookEntry,
  GeneralWelfareTaskTargetScope,
  MemberContribution,
  MemberWelfareCard,
  Profile,
  WelfareBranchQuota,
  WelfareCampaignDrive,
  WelfareReason,
  WelfareScopeType
} from './types';

export const GENERAL_WELFARE_UPDATED_EVENT = 'general_welfare_updated';

export interface WelfareScopeOption {
  scope_type: WelfareScopeType;
  scope_id: string | null;
  scope_name: string;
  district_id: string | null;
  branch_id: string | null;
}

export interface GeneralWelfareWorkspaceData {
  campaignsInScope: GeneralWelfareCampaign[];
  incomingQuotaCampaigns: GeneralWelfareCampaign[];
  allCampaigns: GeneralWelfareCampaign[];
  entriesInScope: GeneralWelfarePassbookEntry[];
  allEntries: GeneralWelfarePassbookEntry[];
  branches: ChurchBranch[];
  districts: District[];
  membersInScope: Profile[];
  allMembers: Profile[];
  sisterBranchesInDistrict: ChurchBranch[];
}

export interface BranchQuotaProgressItem {
  quota: WelfareBranchQuota;
  remittedByBranchAmount: number;
  memberContributedAmount: number;
  totalFulfilledAmount: number;
  remainingAmount: number;
  percentage: number;
  status: 'fulfilled' | 'partial' | 'pending';
}

export interface CampaignProgressSummary {
  totalRaised: number;
  memberContributorsCount: number;
  percentage: number;
  quotaBreakdown: BranchQuotaProgressItem[];
  totalQuotaAssigned: number;
  totalQuotaFulfilled: number;
  entries: GeneralWelfarePassbookEntry[];
}

export interface PledgeCommitmentSummary {
  key: string;
  member_id: string;
  member_name: string;
  purpose: string;
  campaign_id?: string | null;
  pledgedAmount: number;
  totalPaid: number;
  remainingBalance: number;
  percentage: number;
  status: 'fulfilled' | 'partial' | 'pledged';
  lastDate: string;
  currency: string;
}

export interface MemberGeneralPassbookBundle {
  scopeType: WelfareScopeType;
  scopeId: string | null;
  scopeLabel: string;
  detail: MemberPassbookDetail;
  openObligationsCount: number;
  pledgeBalance: number;
}

const MONTH_SHORT_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function getScopeBadgeText(scopeType: WelfareScopeType): string {
  if (scopeType === 'church') return 'Church-wide';
  if (scopeType === 'district') return 'District';
  return 'Branch';
}

export function getCampaignKindLabel(kind: GeneralWelfareCampaignKind): string {
  switch (kind) {
    case 'welfare_drive':
      return 'Welfare Support Drive';
    case 'pledge_drive':
      return 'Pledge & Assessment Drive';
    case 'general_contribution':
      return 'General Contribution';
  }
}

export function generateGeneralWelfareCardNumber(
  scopeType: WelfareScopeType,
  scopeName: string,
  memberId: string,
  issuedYear: number = new Date().getFullYear()
): string {
  const prefix = scopeType === 'church' ? 'CH' : scopeType === 'district' ? 'DIST' : 'BR';
  const acronym =
    scopeType === 'church'
      ? ''
      : `${scopeName
          .replace(/[^a-zA-Z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter(Boolean)
          .map(w => w[0])
          .join('')
          .toUpperCase()
          .slice(0, 4) || 'GEN'}-`;
  let hash = 2166136261;
  const source = memberId || '0001';
  for (let i = 0; i < source.length; i++) {
    hash ^= source.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const uniqueCode = (hash >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(0, 6);
  return `WEL-${prefix}-${acronym}${issuedYear}-${uniqueCode}`;
}

export async function getMyWelfareScopes(): Promise<{
  data: WelfareScopeOption[];
  error: { message: string } | null;
}> {
  const { data, error } = await supabase.rpc('get_my_welfare_scopes', {});
  if (error) {
    return { data: [], error: { message: error.message || 'Unable to load authorized welfare scopes.' } };
  }
  return { data: (Array.isArray(data) ? data : []) as WelfareScopeOption[], error: null };
}

function resolveScopeName(
  scopeType: WelfareScopeType,
  branchId: string | null | undefined,
  districtId: string | null | undefined,
  branches: ChurchBranch[],
  districts: District[]
): string {
  if (scopeType === 'branch' && branchId) {
    return branches.find(b => b.id === branchId)?.name || 'Branch Congregation';
  }
  if (scopeType === 'district' && districtId) {
    return districts.find(d => d.id === districtId)?.name || 'District Fellowship';
  }
  return 'General Church (Church-wide)';
}

function mapRawQuota(raw: any, branches: ChurchBranch[]): WelfareBranchQuota {
  const branch = branches.find(b => b.id === raw.branch_id);
  return {
    id: raw.id,
    campaign_id: raw.campaign_id,
    branch_id: raw.branch_id,
    branch_name: raw.branch_name || branch?.name || 'Branch',
    district_id: raw.district_id ?? branch?.district_id ?? null,
    quota_amount: Number(raw.quota_amount ?? 0),
    notes: raw.notes ?? null,
    created_at: raw.created_at,
    updated_at: raw.updated_at
  };
}

function mapRawCampaign(
  raw: any,
  quotasByCampaign: Map<string, WelfareBranchQuota[]>,
  branches: ChurchBranch[],
  districts: District[]
): GeneralWelfareCampaign {
  const scopeType: WelfareScopeType =
    raw.scope_type === 'church' || raw.scope_type === 'district' || raw.scope_type === 'branch'
      ? raw.scope_type
      : raw.branch_id
      ? 'branch'
      : raw.district_id
      ? 'district'
      : 'church';

  return {
    id: raw.id,
    scope_type: scopeType,
    branch_id: raw.branch_id ?? null,
    district_id: raw.district_id ?? null,
    scope_name: resolveScopeName(scopeType, raw.branch_id, raw.district_id, branches, districts),
    campaign_kind: (raw.campaign_kind || 'welfare_drive') as GeneralWelfareCampaignKind,
    reason: (raw.welfare_reason || null) as WelfareReason | null,
    beneficiary_member_id: raw.beneficiary_member_id ?? null,
    beneficiary_member_name: raw.beneficiary ?? null,
    title: raw.campaign_name || 'Welfare Drive',
    description: raw.purpose ?? null,
    expected_amount_per_member: Number(raw.expected_contribution ?? 0),
    target_total_amount: Number(raw.target_amount ?? 0),
    currency_code: raw.currency_code || 'SLE',
    deadline: raw.deadline ?? null,
    status: raw.status || 'active',
    task_target_scope: (raw.task_target_scope || 'origin_scope_members') as GeneralWelfareTaskTargetScope,
    branch_quotas: (quotasByCampaign.get(raw.id) || []).sort((a, b) =>
      a.branch_name.localeCompare(b.branch_name)
    ),
    created_by_profile_id: raw.created_by_profile_id ?? null,
    created_by_name: raw.created_by_name ?? null,
    created_at: raw.created_at || new Date().toISOString(),
    updated_at: raw.updated_at
  };
}

function mapRawEntry(
  raw: any,
  branches: ChurchBranch[],
  districts: District[]
): GeneralWelfarePassbookEntry {
  const scopeType: WelfareScopeType =
    raw.scope_type === 'church' || raw.scope_type === 'district' || raw.scope_type === 'branch'
      ? raw.scope_type
      : raw.branch_id
      ? 'branch'
      : raw.district_id
      ? 'district'
      : 'church';

  const quotaBranchName = raw.quota_branch_id
    ? branches.find(b => b.id === raw.quota_branch_id)?.name || undefined
    : undefined;

  return {
    id: raw.id,
    scope_type: scopeType,
    branch_id: raw.branch_id ?? null,
    district_id: raw.district_id ?? null,
    scope_name: resolveScopeName(scopeType, raw.branch_id, raw.district_id, branches, districts),
    campaign_id: raw.campaign_id ?? null,
    quota_branch_id: raw.quota_branch_id ?? null,
    quota_branch_name: quotaBranchName,
    member_id: raw.member_id ?? null,
    member_name: raw.member_name || '',
    member_branch_id: raw.member_branch_id ?? null,
    welfare_card_number: raw.welfare_card_number ?? null,
    entry_source: raw.entry_source || 'member_contribution',
    category: (raw.category || 'welfare') as ContributionCategory,
    welfare_reason: (raw.welfare_reason || null) as WelfareReason | null,
    special_support_purpose: raw.special_support_purpose ?? null,
    period_month_year: raw.period_month_year ?? null,
    pledged_amount:
      raw.pledged_amount !== null && raw.pledged_amount !== undefined
        ? Number(raw.pledged_amount)
        : null,
    amount: Number(raw.amount ?? 0),
    currency: raw.currency_code || raw.currency || 'SLE',
    date: raw.entry_date || raw.created_at || new Date().toISOString(),
    payment_method: raw.payment_method || 'cash',
    transaction_ref: raw.transaction_ref ?? null,
    financial_document_id: raw.financial_document_id ?? null,
    recorded_by: raw.recorded_by_name || raw.recorded_by || 'Welfare Officer',
    recorded_by_profile_id: raw.recorded_by_profile_id ?? null,
    notes: raw.notes ?? null,
    created_at: raw.created_at
  };
}

export async function fetchGeneralWelfareRawRecords(): Promise<{
  campaigns: GeneralWelfareCampaign[];
  entries: GeneralWelfarePassbookEntry[];
  branches: ChurchBranch[];
  districts: District[];
  profiles: Profile[];
  error: { message: string } | null;
}> {
  const [campaignsRes, quotasRes, entriesRes, branchesRes, districtsRes, profilesRes] =
    await Promise.all([
      supabase.from('welfare_campaigns').select('*'),
      supabase.from('welfare_campaign_branch_quotas').select('*'),
      supabase.from('welfare_passbook_entries').select('*'),
      supabase.from('church_branches').select('*'),
      supabase.from('districts').select('*'),
      supabase.from('profiles').select('*')
    ]);

  const firstError =
    campaignsRes.error ||
    quotasRes.error ||
    entriesRes.error ||
    branchesRes.error ||
    districtsRes.error ||
    profilesRes.error;

  if (firstError) {
    return {
      campaigns: [],
      entries: [],
      branches: [],
      districts: [],
      profiles: [],
      error: { message: firstError.message || 'Unable to load church welfare records.' }
    };
  }

  const branches = ((branchesRes.data || []) as ChurchBranch[]).filter(
    b => !b.status || b.status === 'active'
  );
  const districts = ((districtsRes.data || []) as District[]).filter(
    d => !d.status || d.status === 'active'
  );
  const profiles = ((profilesRes.data || []) as Profile[]).filter(
    p => p.status !== 'suspended' && p.record_status !== 'archived'
  );

  const quotasByCampaign = new Map<string, WelfareBranchQuota[]>();
  (quotasRes.data || []).forEach((row: any) => {
    const quota = mapRawQuota(row, branches);
    const list = quotasByCampaign.get(quota.campaign_id) || [];
    list.push(quota);
    quotasByCampaign.set(quota.campaign_id, list);
  });

  const campaigns = (campaignsRes.data || [])
    .map((row: any) => mapRawCampaign(row, quotasByCampaign, branches, districts))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  const entries = (entriesRes.data || [])
    .map((row: any) => mapRawEntry(row, branches, districts))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  return { campaigns, entries, branches, districts, profiles, error: null };
}

export function doesEntryBelongToScope(
  entry: GeneralWelfarePassbookEntry,
  scope: Pick<WelfareScopeOption, 'scope_type' | 'scope_id'>
): boolean {
  if (scope.scope_type === 'church') return entry.scope_type === 'church';
  if (scope.scope_type === 'district') {
    return entry.scope_type === 'district' && entry.district_id === scope.scope_id;
  }
  return entry.scope_type === 'branch' && entry.branch_id === scope.scope_id;
}

export function doesCampaignBelongToScope(
  campaign: GeneralWelfareCampaign,
  scope: Pick<WelfareScopeOption, 'scope_type' | 'scope_id'>
): boolean {
  if (scope.scope_type === 'church') return campaign.scope_type === 'church';
  if (scope.scope_type === 'district') {
    return campaign.scope_type === 'district' && campaign.district_id === scope.scope_id;
  }
  return campaign.scope_type === 'branch' && campaign.branch_id === scope.scope_id;
}

export async function loadGeneralWelfareWorkspaceData(
  scope: WelfareScopeOption
): Promise<{ data: GeneralWelfareWorkspaceData | null; error: { message: string } | null }> {
  const raw = await fetchGeneralWelfareRawRecords();
  if (raw.error) return { data: null, error: raw.error };

  const campaignsInScope = raw.campaigns.filter(c => doesCampaignBelongToScope(c, scope));
  const ownedCampaignIds = new Set(campaignsInScope.map(c => c.id));

  const incomingQuotaCampaigns = raw.campaigns.filter(c => {
    if (ownedCampaignIds.has(c.id)) return false;
    if (c.status === 'cancelled' || c.status === 'archived') return false;
    if (scope.scope_type === 'branch' && scope.scope_id) {
      return c.branch_quotas.some(q => q.branch_id === scope.scope_id);
    }
    if (scope.scope_type === 'district' && scope.scope_id) {
      return c.branch_quotas.some(q => q.district_id === scope.scope_id);
    }
    return false;
  });

  const relevantCampaignIds = new Set([
    ...campaignsInScope.map(c => c.id),
    ...incomingQuotaCampaigns.map(c => c.id)
  ]);

  const entriesInScope = raw.entries.filter(
    e =>
      doesEntryBelongToScope(e, scope) ||
      (Boolean(e.campaign_id) && ownedCampaignIds.has(e.campaign_id!)) ||
      (scope.scope_type === 'branch' &&
        Boolean(scope.scope_id) &&
        Boolean(e.campaign_id) &&
        relevantCampaignIds.has(e.campaign_id!) &&
        (e.quota_branch_id === scope.scope_id || e.member_branch_id === scope.scope_id))
  );

  const districtBranchIds = new Set(
    raw.branches
      .filter(b => b.district_id && b.district_id === scope.district_id)
      .map(b => b.id)
  );

  const membersInScope = raw.profiles.filter(member => {
    if (scope.scope_type === 'church') return true;
    if (scope.scope_type === 'branch') return member.branch_id === scope.scope_id;
    return Boolean(member.branch_id && districtBranchIds.has(member.branch_id));
  });

  const sisterBranchesInDistrict =
    scope.scope_type === 'church'
      ? raw.branches
      : scope.scope_type === 'district'
      ? raw.branches.filter(b => b.district_id === scope.scope_id)
      : scope.district_id
      ? raw.branches.filter(b => b.district_id === scope.district_id && b.id !== scope.scope_id)
      : raw.branches.filter(b => b.id !== scope.scope_id);

  return {
    data: {
      campaignsInScope,
      incomingQuotaCampaigns,
      allCampaigns: raw.campaigns,
      entriesInScope,
      allEntries: raw.entries,
      branches: raw.branches,
      districts: raw.districts,
      membersInScope,
      allMembers: raw.profiles,
      sisterBranchesInDistrict
    },
    error: null
  };
}

export interface SaveGeneralWelfareCampaignInput {
  action?: 'create' | 'update';
  campaign_id?: string | null;
  scope_type: WelfareScopeType;
  scope_id: string | null;
  campaign_kind: GeneralWelfareCampaignKind;
  welfare_reason?: WelfareReason | null;
  campaign_name: string;
  beneficiary_member_id?: string | null;
  beneficiary?: string | null;
  purpose?: string | null;
  target_amount: number;
  expected_contribution: number;
  currency_code?: string;
  deadline?: string | null;
  status?: 'draft' | 'active' | 'completed' | 'cancelled' | 'archived' | 'closed';
  task_target_scope?: GeneralWelfareTaskTargetScope;
  branch_quotas?: Array<{ branch_id: string; quota_amount: number; notes?: string | null }>;
}

export async function saveGeneralWelfareCampaign(
  input: SaveGeneralWelfareCampaignInput
): Promise<{ data: any; error: { message: string } | null }> {
  const { data, error } = await supabase.rpc('manage_general_welfare_campaign', {
    p_action: input.action || (input.campaign_id ? 'update' : 'create'),
    p_campaign_id: input.campaign_id || null,
    p_scope_type: input.scope_type,
    p_scope_id: input.scope_id || null,
    p_campaign_kind: input.campaign_kind,
    p_welfare_reason: input.welfare_reason || null,
    p_campaign_name: input.campaign_name.trim(),
    p_beneficiary_member_id: input.beneficiary_member_id || null,
    p_beneficiary: input.beneficiary?.trim() || null,
    p_purpose: input.purpose?.trim() || null,
    p_target_amount: Number(input.target_amount || 0),
    p_expected_contribution: Number(input.expected_contribution || 0),
    p_currency_code: input.currency_code || getDefaultWelfareCurrency(),
    p_deadline: input.deadline || null,
    p_status: input.status || 'active',
    p_task_target_scope: input.task_target_scope || 'origin_scope_members',
    p_branch_quotas: input.branch_quotas || []
  });

  if (error) {
    return { data: null, error: { message: error.message || 'Unable to save welfare drive.' } };
  }

  window.dispatchEvent(new CustomEvent(GENERAL_WELFARE_UPDATED_EVENT));
  return { data, error: null };
}

export interface RecordGeneralWelfareEntryInput {
  scope_type: WelfareScopeType;
  scope_id: string | null;
  campaign_id?: string | null;
  quota_branch_id?: string | null;
  member_id?: string | null;
  member_name: string;
  entry_source: 'member_contribution' | 'branch_quota_remittance';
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

export async function recordGeneralWelfareEntry(
  input: RecordGeneralWelfareEntryInput
): Promise<{ data: any; error: { message: string } | null }> {
  const { data, error } = await supabase.rpc('record_welfare_passbook_entry', {
    p_scope_type: input.scope_type,
    p_scope_id: input.scope_id || null,
    p_campaign_id: input.campaign_id || null,
    p_quota_branch_id: input.quota_branch_id || null,
    p_member_id: input.member_id || null,
    p_member_name: input.member_name.trim(),
    p_entry_source: input.entry_source,
    p_category: input.category,
    p_welfare_reason: input.welfare_reason || null,
    p_special_support_purpose: input.special_support_purpose?.trim() || null,
    p_period_month_year: input.period_month_year || null,
    p_pledged_amount:
      input.pledged_amount !== undefined && input.pledged_amount !== null
        ? Number(input.pledged_amount)
        : null,
    p_amount: Number(input.amount || 0),
    p_currency_code: input.currency_code || getDefaultWelfareCurrency(),
    p_payment_method: input.payment_method,
    p_transaction_ref: input.transaction_ref?.trim() || null,
    p_financial_document_id: input.financial_document_id?.trim() || null,
    p_notes: input.notes?.trim() || null,
    p_entry_date: input.entry_date || new Date().toISOString(),
    p_welfare_card_number: input.welfare_card_number || null
  });

  if (error) {
    return { data: null, error: { message: error.message || 'Unable to record contribution.' } };
  }

  window.dispatchEvent(new CustomEvent(GENERAL_WELFARE_UPDATED_EVENT));
  return { data, error: null };
}

export function computeBranchQuotaProgress(
  campaign: GeneralWelfareCampaign,
  entries: GeneralWelfarePassbookEntry[],
  members: Profile[] = []
): BranchQuotaProgressItem[] {
  const memberBranchLookup = new Map<string, string>();
  members.forEach(m => {
    if (m.id && m.branch_id) memberBranchLookup.set(m.id, m.branch_id);
  });

  const campaignEntries = entries.filter(e => e.campaign_id === campaign.id);

  return campaign.branch_quotas.map(quota => {
    const remittedByBranchAmount = campaignEntries
      .filter(
        e => e.entry_source === 'branch_quota_remittance' && e.quota_branch_id === quota.branch_id
      )
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);

    const memberContributedAmount = campaignEntries
      .filter(e => {
        if (e.entry_source !== 'member_contribution') return false;
        const resolvedBranchId =
          e.quota_branch_id ||
          e.member_branch_id ||
          (e.member_id ? memberBranchLookup.get(e.member_id) : undefined);
        return resolvedBranchId === quota.branch_id;
      })
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);

    const totalFulfilledAmount = remittedByBranchAmount + memberContributedAmount;
    const remainingAmount = Math.max(0, Number(quota.quota_amount || 0) - totalFulfilledAmount);
    const percentage =
      quota.quota_amount > 0
        ? Math.min(100, Math.round((totalFulfilledAmount / quota.quota_amount) * 100))
        : 100;

    const status: BranchQuotaProgressItem['status'] =
      quota.quota_amount > 0 && totalFulfilledAmount >= quota.quota_amount
        ? 'fulfilled'
        : totalFulfilledAmount > 0
        ? 'partial'
        : 'pending';

    return {
      quota,
      remittedByBranchAmount,
      memberContributedAmount,
      totalFulfilledAmount,
      remainingAmount,
      percentage,
      status
    };
  });
}

export function computeCampaignProgressSummary(
  campaign: GeneralWelfareCampaign,
  entries: GeneralWelfarePassbookEntry[],
  members: Profile[] = []
): CampaignProgressSummary {
  const campaignEntries = entries.filter(e => e.campaign_id === campaign.id);
  const totalRaised = campaignEntries.reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const memberContributorsCount = new Set(
    campaignEntries
      .filter(e => e.entry_source === 'member_contribution')
      .map(e => e.member_id || e.member_name.toLowerCase())
      .filter(Boolean)
  ).size;

  const quotaBreakdown = computeBranchQuotaProgress(campaign, entries, members);
  const totalQuotaAssigned = quotaBreakdown.reduce(
    (sum, item) => sum + Number(item.quota.quota_amount || 0),
    0
  );
  const totalQuotaFulfilled = quotaBreakdown.reduce(
    (sum, item) => sum + item.totalFulfilledAmount,
    0
  );

  const effectiveTarget =
    campaign.target_total_amount > 0 ? campaign.target_total_amount : totalQuotaAssigned;
  const percentage =
    effectiveTarget > 0 ? Math.min(100, Math.round((totalRaised / effectiveTarget) * 100)) : 100;

  return {
    totalRaised,
    memberContributorsCount,
    percentage,
    quotaBreakdown,
    totalQuotaAssigned,
    totalQuotaFulfilled,
    entries: campaignEntries
  };
}

export function computePledgeCommitments(
  entries: GeneralWelfarePassbookEntry[],
  defaultCurrency: string = getDefaultWelfareCurrency()
): PledgeCommitmentSummary[] {
  const groups = new Map<string, GeneralWelfarePassbookEntry[]>();

  entries
    .filter(e => e.category === 'pledge' && e.entry_source === 'member_contribution')
    .forEach(entry => {
      const memberKey = entry.member_id || entry.member_name.trim().toLowerCase();
      const purposeKey = (
        entry.campaign_id ||
        entry.special_support_purpose ||
        'General Church Pledge'
      )
        .trim()
        .toLowerCase();
      const mapKey = `${memberKey}::${purposeKey}`;
      const list = groups.get(mapKey) || [];
      list.push(entry);
      groups.set(mapKey, list);
    });

  const summaries: PledgeCommitmentSummary[] = [];

  groups.forEach((group, key) => {
    const sorted = [...group].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
    const totalPaid = sorted.reduce((sum, e) => sum + Number(e.amount || 0), 0);
    const maxPledged = sorted.reduce(
      (max, e) => Math.max(max, Number(e.pledged_amount ?? 0)),
      0
    );
    const pledgedAmount = maxPledged > 0 ? maxPledged : totalPaid;
    const remainingBalance = Math.max(0, pledgedAmount - totalPaid);
    const percentage =
      pledgedAmount > 0 ? Math.min(100, Math.round((totalPaid / pledgedAmount) * 100)) : 100;

    summaries.push({
      key,
      member_id: sorted[0].member_id || '',
      member_name: sorted[0].member_name,
      purpose: sorted[0].special_support_purpose || 'General Church Pledge',
      campaign_id: sorted[0].campaign_id,
      pledgedAmount,
      totalPaid,
      remainingBalance,
      percentage,
      status:
        remainingBalance <= 0 && pledgedAmount > 0
          ? 'fulfilled'
          : totalPaid > 0
          ? 'partial'
          : 'pledged',
      lastDate: sorted[0].date,
      currency: sorted[0].currency || defaultCurrency
    });
  });

  return summaries.sort((a, b) => new Date(b.lastDate).getTime() - new Date(a.lastDate).getTime());
}

function doesGeneralEntryMatchMember(
  entry: GeneralWelfarePassbookEntry,
  memberId: string,
  memberName: string
): boolean {
  if (entry.entry_source !== 'member_contribution') return false;
  if (memberId && entry.member_id && entry.member_id === memberId) return true;
  const normalized = memberName.trim().toLowerCase();
  return Boolean(normalized && entry.member_name.trim().toLowerCase() === normalized);
}

function toLegacyContribution(
  entry: GeneralWelfarePassbookEntry,
  scopeLabel: string,
  cardNumber: string
): MemberContribution {
  return {
    id: entry.id,
    department_name: scopeLabel,
    campaign_id: entry.campaign_id || undefined,
    member_id: entry.member_id || '',
    member_name: entry.member_name,
    welfare_card_number: entry.welfare_card_number || cardNumber,
    category: entry.category,
    welfare_reason: entry.welfare_reason || undefined,
    special_support_purpose: entry.special_support_purpose || undefined,
    period_month_year: entry.period_month_year || undefined,
    pledged_amount:
      entry.pledged_amount !== null && entry.pledged_amount !== undefined
        ? Number(entry.pledged_amount)
        : undefined,
    amount: Number(entry.amount || 0),
    currency: entry.currency || 'SLE',
    date: entry.date,
    payment_method: entry.payment_method,
    transaction_ref: entry.transaction_ref || undefined,
    recorded_by: entry.recorded_by,
    notes: entry.notes || undefined
  };
}

function toLegacyDrive(campaign: GeneralWelfareCampaign): WelfareCampaignDrive {
  return {
    id: campaign.id,
    department_name: campaign.scope_name,
    beneficiary_member_id: campaign.beneficiary_member_id || undefined,
    beneficiary_member_name: campaign.beneficiary_member_name || campaign.scope_name,
    reason: campaign.reason || 'general_welfare',
    title: campaign.title,
    description: campaign.description || undefined,
    expected_amount_per_member: campaign.expected_amount_per_member,
    target_total_amount: campaign.target_total_amount,
    deadline: campaign.deadline || '',
    status:
      campaign.status === 'completed'
        ? 'completed'
        : campaign.status === 'closed' || campaign.status === 'cancelled' || campaign.status === 'archived'
        ? 'closed'
        : 'active',
    created_at: campaign.created_at,
    created_by: campaign.created_by_name || 'Church Welfare Office'
  };
}

export function getApplicableDrivesForMemberScope(
  member: Pick<Profile, 'id' | 'first_name' | 'last_name' | 'branch_id'>,
  scope: Pick<WelfareScopeOption, 'scope_type' | 'scope_id'>,
  campaigns: GeneralWelfareCampaign[]
): GeneralWelfareCampaign[] {
  const fullName = `${member.first_name || ''} ${member.last_name || ''}`.trim().toLowerCase();

  return campaigns.filter(c => {
    if (c.status === 'draft' || c.status === 'cancelled' || c.status === 'archived') return false;
    if (c.expected_amount_per_member <= 0) return false;
    if (
      c.beneficiary_member_id === member.id ||
      (fullName && (c.beneficiary_member_name || '').trim().toLowerCase() === fullName)
    ) {
      return false;
    }

    if (doesCampaignBelongToScope(c, scope)) {
      return true;
    }

    // If looking at member's branch passbook, include cross-branch/district drives
    // where this branch was assigned a quota and members in tasked branches were tasked too.
    if (
      scope.scope_type === 'branch' &&
      scope.scope_id &&
      c.task_target_scope === 'all_assigned_branches' &&
      c.branch_quotas.some(q => q.branch_id === scope.scope_id)
    ) {
      return true;
    }

    return false;
  });
}

export function getGeneralMemberPassbookDetails(
  member: Pick<Profile, 'id' | 'first_name' | 'last_name' | 'branch_id'>,
  scope: Pick<WelfareScopeOption, 'scope_type' | 'scope_id' | 'scope_name'>,
  campaigns: GeneralWelfareCampaign[],
  entries: GeneralWelfarePassbookEntry[],
  options: {
    currency?: string;
    currentCycle?: string;
    expectedMonthlyDues?: number;
    issuedDate?: string;
    year?: number;
  } = {}
): MemberPassbookDetail {
  const memberName = `${member.first_name || ''} ${member.last_name || ''}`.trim() || 'Church Member';
  const currentCycle = options.currentCycle || getCurrentBillingCycle();
  const targetYear = options.year ?? Number(currentCycle.slice(0, 4));
  const expectedMonthlyDues = options.expectedMonthlyDues ?? DEFAULT_MONTHLY_DUES_AMOUNT;

  const scopeLabel =
    scope.scope_type === 'church'
      ? scope.scope_name || 'General Church (Church-wide)'
      : scope.scope_type === 'district'
      ? `${scope.scope_name} (District)`
      : `${scope.scope_name} (Branch)`;

  const applicableDrives = getApplicableDrivesForMemberScope(member, scope, campaigns);
  const applicableCampaignIds = new Set(applicableDrives.map(d => d.id));

  const memberScopeEntries = entries
    .filter(e => {
      if (!doesGeneralEntryMatchMember(e, member.id, memberName)) return false;
      if (doesEntryBelongToScope(e, scope)) return true;
      if (
        scope.scope_type === 'branch' &&
        e.campaign_id &&
        applicableCampaignIds.has(e.campaign_id) &&
        (e.member_branch_id === scope.scope_id || e.quota_branch_id === scope.scope_id)
      ) {
        return true;
      }
      return false;
    })
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const allMemberEntries = entries.filter(e =>
    doesGeneralEntryMatchMember(e, member.id, memberName)
  );

  const cardNumber =
    memberScopeEntries[0]?.welfare_card_number ||
    generateGeneralWelfareCardNumber(
      scope.scope_type,
      scope.scope_name || 'Church',
      member.id,
      targetYear
    );

  const totalWelfare = memberScopeEntries
    .filter(e => e.category === 'welfare')
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const totalDues = memberScopeEntries
    .filter(e => e.category === 'monthly_dues')
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const totalSupport = memberScopeEntries
    .filter(e => e.category === 'special_support')
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const totalPledge = memberScopeEntries
    .filter(e => e.category === 'pledge')
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);

  const currency =
    options.currency || memberScopeEntries[0]?.currency || getDefaultWelfareCurrency();

  const currentCycleDuesPaid = memberScopeEntries
    .filter(
      e =>
        e.category === 'monthly_dues' &&
        (e.period_month_year || e.date.slice(0, 7)) === currentCycle
    )
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);

  const duesMonthsPaid = Array.from(
    new Set(
      memberScopeEntries
        .filter(e => e.category === 'monthly_dues')
        .map(e => e.period_month_year || e.date.slice(0, 7))
        .filter(Boolean)
    )
  ).sort() as string[];

  let drivesParticipated = 0;
  const outstandingCampaigns: GeneralWelfareCampaign[] = [];

  applicableDrives.forEach(camp => {
    const paidForDrive = allMemberEntries
      .filter(e => e.campaign_id === camp.id)
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);
    if (paidForDrive >= camp.expected_amount_per_member) {
      drivesParticipated += 1;
    } else {
      outstandingCampaigns.push(camp);
    }
  });

  const totalDrives = applicableDrives.length;
  const participationRate =
    totalDrives > 0 ? Math.round((drivesParticipated / totalDrives) * 100) : 100;

  let standingLabel = 'Exemplary Contributor (100%)';
  let badgeColor = 'bg-emerald-100 text-emerald-900 border-emerald-300';
  let eligibilityNote = 'Full 100% Church Welfare Allowance Authorized';

  if (participationRate >= 80 && participationRate < 100) {
    standingLabel = `Good Standing (${participationRate}%)`;
    badgeColor = 'bg-teal-100 text-teal-900 border-teal-300';
    eligibilityNote = 'Standard 100% Church Welfare Support Authorized';
  } else if (participationRate >= 50 && participationRate < 80) {
    standingLabel = `Partial Standing (${participationRate}%)`;
    badgeColor = 'bg-amber-100 text-amber-900 border-amber-300';
    eligibilityNote = 'Pro-Rated Support (Past participation advisory notice)';
  } else if (participationRate < 50 && totalDrives > 0) {
    standingLabel = `Restricted Standing (${participationRate}%)`;
    badgeColor = 'bg-rose-100 text-rose-900 border-rose-300';
    eligibilityNote = 'Requires Pastoral Review: Few past drives settled';
  }

  let cardStatus: MemberWelfareCard['status'] = 'Dues Pending';
  if (totalDrives > 0 && participationRate < 50) {
    cardStatus = 'Restricted Standing';
  } else if (
    currentCycleDuesPaid >= expectedMonthlyDues ||
    (totalDrives > 0 && outstandingCampaigns.length === 0 && currentCycleDuesPaid === 0 && totalDues > 0)
  ) {
    cardStatus = currentCycleDuesPaid >= expectedMonthlyDues ? 'Good Standing' : 'Dues Pending';
  }

  const totalAll = totalWelfare + totalDues + totalSupport + totalPledge;
  const issuedDate = options.issuedDate || `${currentCycle.slice(0, 4)}-01-10`;

  const card: MemberWelfareCard = {
    card_number: cardNumber,
    member_id: member.id,
    member_name: memberName,
    department_name: scopeLabel,
    scope_type: scope.scope_type,
    scope_id: scope.scope_id,
    issued_date: issuedDate,
    status: cardStatus,
    total_welfare_paid: totalWelfare,
    total_dues_paid: totalDues,
    total_support_paid: totalSupport,
    total_pledge_paid: totalPledge,
    last_contribution_date: memberScopeEntries[0]?.date,
    currency,
    current_cycle: currentCycle,
    current_cycle_dues_paid: currentCycleDuesPaid,
    expected_monthly_dues: expectedMonthlyDues,
    dues_months_paid: duesMonthsPaid,
    reciprocity_rate: participationRate,
    reciprocity_label: standingLabel,
    verification_code: generatePassbookVerificationCode(
      cardNumber,
      member.id,
      totalAll,
      memberScopeEntries.length
    ),
    entry_count: memberScopeEntries.length
  };

  const legacyEntries = memberScopeEntries.map(e =>
    toLegacyContribution(e, scopeLabel, cardNumber)
  );

  const reciprocity: MemberReciprocityStanding = {
    member_id: member.id,
    member_name: memberName,
    total_drives_count: totalDrives,
    drives_participated_count: drivesParticipated,
    participation_rate: participationRate,
    standing_label: standingLabel,
    badge_color: badgeColor,
    welfare_eligibility_note: eligibilityNote,
    outstanding_drives: outstandingCampaigns.map(toLegacyDrive)
  };

  const duesMatrix: AnnualDuesMonthCell[] = MONTH_SHORT_LABELS.map((label, idx) => {
    const monthKey = `${targetYear}-${String(idx + 1).padStart(2, '0')}`;
    const paidAmount = memberScopeEntries
      .filter(
        e =>
          e.category === 'monthly_dues' &&
          (e.period_month_year || e.date.slice(0, 7)) === monthKey
      )
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);

    let cellStatus: AnnualDuesMonthCell['status'] = 'pending';
    if (paidAmount >= expectedMonthlyDues) {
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
      expectedAmount: expectedMonthlyDues,
      status: cellStatus
    };
  });

  return {
    card,
    entries: legacyEntries,
    reciprocity,
    duesMatrix,
    campaigns: applicableDrives.map(toLegacyDrive)
  };
}

export function getAllGeneralPassbooksForMember(
  profile: Profile,
  branches: ChurchBranch[],
  districts: District[],
  campaigns: GeneralWelfareCampaign[],
  entries: GeneralWelfarePassbookEntry[],
  options: {
    churchName?: string;
    currency?: string;
    currentCycle?: string;
    expectedMonthlyDues?: number;
    year?: number;
  } = {}
): MemberGeneralPassbookBundle[] {
  const scopes: Array<{
    scopeType: WelfareScopeType;
    scopeId: string | null;
    scopeName: string;
    scopeLabel: string;
  }> = [
    {
      scopeType: 'church',
      scopeId: null,
      scopeName: options.churchName || 'General Church',
      scopeLabel: 'Church-wide'
    }
  ];

  const branch = profile.branch_id
    ? branches.find(b => b.id === profile.branch_id)
    : undefined;
  const district = branch?.district_id
    ? districts.find(d => d.id === branch.district_id)
    : undefined;

  if (district) {
    scopes.push({
      scopeType: 'district',
      scopeId: district.id,
      scopeName: district.name,
      scopeLabel: 'District'
    });
  }

  if (branch) {
    scopes.push({
      scopeType: 'branch',
      scopeId: branch.id,
      scopeName: branch.name,
      scopeLabel: 'Branch'
    });
  }

  const allPledges = computePledgeCommitments(entries, options.currency);
  const fullName = `${profile.first_name} ${profile.last_name}`.trim().toLowerCase();

  return scopes.map(s => {
    const detail = getGeneralMemberPassbookDetails(
      profile,
      {
        scope_type: s.scopeType,
        scope_id: s.scopeId,
        scope_name: s.scopeName
      },
      campaigns,
      entries,
      options
    );

    const scopeEntries = entries.filter(e =>
      doesEntryBelongToScope(e, { scope_type: s.scopeType, scope_id: s.scopeId })
    );
    const scopePledgeSummaries = computePledgeCommitments(scopeEntries, options.currency).filter(
      p => p.member_id === profile.id || p.member_name.toLowerCase() === fullName
    );
    const pledgeBalance = scopePledgeSummaries.reduce((sum, p) => sum + p.remainingBalance, 0);

    // Fallback to global pledge summary when viewing church-wide passbook
    const resolvedPledgeBalance =
      pledgeBalance > 0
        ? pledgeBalance
        : s.scopeType === 'church'
        ? allPledges
            .filter(p => p.member_id === profile.id || p.member_name.toLowerCase() === fullName)
            .reduce((sum, p) => sum + p.remainingBalance, 0)
        : 0;

    return {
      scopeType: s.scopeType,
      scopeId: s.scopeId,
      scopeLabel: s.scopeLabel,
      detail,
      openObligationsCount: detail.reciprocity.outstanding_drives.length,
      pledgeBalance: resolvedPledgeBalance
    };
  });
}

export function buildGeneralWelfareLedgerCsv(
  entries: GeneralWelfarePassbookEntry[],
  campaigns: GeneralWelfareCampaign[]
): string {
  const campaignMap = new Map<string, string>();
  campaigns.forEach(c => campaignMap.set(c.id, c.title));

  const header = [
    'Date',
    'Scope',
    'Entry Source',
    'Member / Quota Branch',
    'Category',
    'Drive / Purpose',
    'Pledged Target',
    'Amount',
    'Currency',
    'Method',
    'Reference',
    'Recorded By',
    'Notes'
  ]
    .map(sanitizeCsvCell)
    .join(',');

  const rows = entries.map(entry => {
    const purpose =
      entry.campaign_id && campaignMap.get(entry.campaign_id)
        ? campaignMap.get(entry.campaign_id)!
        : entry.category === 'monthly_dues'
        ? `Dues ${entry.period_month_year || entry.date.slice(0, 7)}`
        : entry.special_support_purpose ||
          (entry.welfare_reason ? getWelfareReasonLabel(entry.welfare_reason) : 'General');

    return [
      entry.date.slice(0, 10),
      `${getScopeBadgeText(entry.scope_type)}${entry.scope_name ? ` - ${entry.scope_name}` : ''}`,
      entry.entry_source === 'branch_quota_remittance'
        ? 'Branch Quota Remittance'
        : 'Member Contribution',
      entry.entry_source === 'branch_quota_remittance' && entry.quota_branch_name
        ? entry.quota_branch_name
        : entry.member_name,
      entry.category,
      purpose,
      entry.pledged_amount !== null && entry.pledged_amount !== undefined
        ? Number(entry.pledged_amount).toFixed(2)
        : '',
      Number(entry.amount).toFixed(2),
      entry.currency || 'SLE',
      entry.payment_method,
      entry.transaction_ref || '',
      entry.recorded_by,
      entry.notes || ''
    ]
      .map(sanitizeCsvCell)
      .join(',');
  });

  return [header, ...rows].join('\n');
}

export function sendGeneralWelfareMemberReminder(params: {
  scope: WelfareScopeOption;
  campaign: GeneralWelfareCampaign;
  pendingMembers: Array<{ id: string; name: string }>;
  senderName: string;
}): number {
  let count = 0;
  const currency = params.campaign.currency_code || getDefaultWelfareCurrency();
  params.pendingMembers.forEach(m => {
    sendInAppNotification({
      department_name: params.scope.scope_name,
      scope_type: params.scope.scope_type,
      scope_id: params.scope.scope_id,
      branch_id: params.scope.branch_id,
      district_id: params.scope.district_id,
      recipient_member_id: m.id,
      recipient_member_name: m.name,
      type: 'welfare_reminder',
      title: `Contribution Reminder: ${params.campaign.title}`,
      message: `Friendly reminder for ${m.name}: Contribution of ${currency} ${params.campaign.expected_amount_per_member.toLocaleString()} is expected for ${params.campaign.title}.${params.campaign.deadline ? ` Deadline: ${params.campaign.deadline}.` : ''}`,
      campaign_id: params.campaign.id,
      expected_amount: params.campaign.expected_amount_per_member,
      deadline: params.campaign.deadline || undefined,
      sent_by: params.senderName
    });
    count += 1;
  });
  return count;
}

export function sendGeneralDuesReminder(params: {
  scope: WelfareScopeOption;
  pendingMembers: Array<{ id: string; name: string }>;
  periodMonthYear: string;
  duesAmount: number;
  senderName: string;
  currency?: string;
}): number {
  let count = 0;
  const currency = params.currency || getDefaultWelfareCurrency();
  params.pendingMembers.forEach(m => {
    sendInAppNotification({
      department_name: params.scope.scope_name,
      scope_type: params.scope.scope_type,
      scope_id: params.scope.scope_id,
      branch_id: params.scope.branch_id,
      district_id: params.scope.district_id,
      recipient_member_id: m.id,
      recipient_member_name: m.name,
      type: 'dues_reminder',
      title: `Monthly Dues Reminder (${params.periodMonthYear})`,
      message: `Friendly reminder for ${m.name}: ${params.scope.scope_name} monthly welfare dues of ${currency} ${params.duesAmount.toLocaleString()} for ${params.periodMonthYear} are due.`,
      expected_amount: params.duesAmount,
      sent_by: params.senderName
    });
    count += 1;
  });
  return count;
}

export function sendGeneralWelfareQuotaReminder(params: {
  originScopeName: string;
  campaign: GeneralWelfareCampaign;
  quota: BranchQuotaProgressItem;
  senderName: string;
}): void {
  const currency = params.campaign.currency_code || getDefaultWelfareCurrency();
  sendInAppNotification({
    department_name: `${params.originScopeName} · Branch Quota`,
    scope_type: params.campaign.scope_type,
    scope_id: params.campaign.branch_id || params.campaign.district_id || null,
    branch_id: params.quota.quota.branch_id,
    district_id: params.quota.quota.district_id || null,
    quota_branch_id: params.quota.quota.branch_id,
    type: 'welfare_reminder',
    title: `Branch Quota Request: ${params.campaign.title}`,
    message: `${params.quota.quota.branch_name} was assigned a quota ("cotter") of ${currency} ${params.quota.quota.quota_amount.toLocaleString()} for ${params.campaign.title}. Remaining balance: ${currency} ${params.quota.remainingAmount.toLocaleString()}.${params.campaign.deadline ? ` Deadline: ${params.campaign.deadline}.` : ''}`,
    campaign_id: params.campaign.id,
    expected_amount: params.quota.remainingAmount,
    deadline: params.campaign.deadline || undefined,
    sent_by: params.senderName
  });
}
