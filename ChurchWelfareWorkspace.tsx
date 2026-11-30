import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Download,
  Edit3,
  HeartHandshake,
  Landmark,
  Plus,
  RefreshCw,
  Search,
  Users,
  X
} from 'lucide-react';
import { getChurchProfile } from './churchProfileService';
import {
  DEFAULT_MONTHLY_DUES_AMOUNT,
  getCurrentBillingCycle,
  getDefaultWelfareCurrency,
  getWelfareReasonLabel,
  matchesWelfareCardSearch,
  type MemberPassbookDetail
} from './welfareContributionService';
import {
  buildGeneralWelfareLedgerCsv,
  computeBranchQuotaProgress,
  computeCampaignProgressSummary,
  computePledgeCommitments,
  GENERAL_WELFARE_UPDATED_EVENT,
  getCampaignKindLabel,
  getGeneralMemberPassbookDetails,
  getMyWelfareScopes,
  getScopeBadgeText,
  loadGeneralWelfareWorkspaceData,
  recordGeneralWelfareEntry,
  saveGeneralWelfareCampaign,
  sendGeneralDuesReminder,
  sendGeneralWelfareMemberReminder,
  sendGeneralWelfareQuotaReminder,
  type BranchQuotaProgressItem,
  type GeneralWelfareWorkspaceData,
  type WelfareScopeOption
} from './generalWelfareService';
import { MemberWelfarePassbookModal } from './MemberWelfarePassbookModal';
import { hasEffectivePermission } from './permissionResolutionService';
import { usePermissionResolution } from './usePermissionResolution';
import type {
  ContributionCategory,
  GeneralWelfareCampaign,
  GeneralWelfareCampaignKind,
  GeneralWelfareTaskTargetScope,
  Profile,
  WelfareReason,
  WelfareScopeType
} from './types';

export interface ChurchWelfareWorkspaceProps {
  profile: Profile | null;
  initialScope?: { type: WelfareScopeType; id: string | null } | null;
  canManageWelfareOverride?: boolean;
}

type WorkspaceSubTab = 'drives' | 'dues' | 'pledges' | 'passbooks' | 'ledger';

interface QuotaDraftRow {
  branch_id: string;
  quota_amount: string;
  notes: string;
}

const WELFARE_REASON_OPTIONS: Array<{ value: WelfareReason; label: string }> = [
  { value: 'marriage', label: 'Wedding & Marriage Celebration' },
  { value: 'burial_bereavement', label: 'Burial & Bereavement Support' },
  { value: 'sickness_medical', label: 'Sickness & Medical Relief' },
  { value: 'naming_ceremony', label: 'Child Naming Ceremony' },
  { value: 'emergency_hardship', label: 'Emergency Hardship Relief' },
  { value: 'general_welfare', label: 'General Church Welfare' }
];

export const ChurchWelfareWorkspace: React.FC<ChurchWelfareWorkspaceProps> = ({
  profile,
  initialScope = null,
  canManageWelfareOverride
}) => {
  const [scopes, setScopes] = useState<WelfareScopeOption[]>([]);
  const [selectedScope, setSelectedScope] = useState<WelfareScopeOption | null>(null);
  const [scopesLoading, setScopesLoading] = useState(true);
  const [scopesError, setScopesError] = useState<string | null>(null);

  const [workspaceData, setWorkspaceData] = useState<GeneralWelfareWorkspaceData | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<WorkspaceSubTab>('drives');
  const [expandedCampaignIds, setExpandedCampaignIds] = useState<Record<string, boolean>>({});
  const [duesCycle, setDuesCycle] = useState<string>(() => getCurrentBillingCycle());
  const [duesRate, setDuesRate] = useState<number>(DEFAULT_MONTHLY_DUES_AMOUNT);
  const [passbookSearch, setPassbookSearch] = useState('');
  const [ledgerFilter, setLedgerFilter] = useState<string>('all');
  const [feedbackBanner, setFeedbackBanner] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const [activePassbookDetail, setActivePassbookDetail] =
    useState<MemberPassbookDetail | null>(null);

  // Campaign Modal State
  const [showCampaignModal, setShowCampaignModal] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<GeneralWelfareCampaign | null>(null);
  const [campTitle, setCampTitle] = useState('');
  const [campKind, setCampKind] = useState<GeneralWelfareCampaignKind>('welfare_drive');
  const [campReason, setCampReason] = useState<WelfareReason>('marriage');
  const [campBeneficiaryId, setCampBeneficiaryId] = useState('');
  const [campBeneficiaryName, setCampBeneficiaryName] = useState('');
  const [campDescription, setCampDescription] = useState('');
  const [campExpectedPerMember, setCampExpectedPerMember] = useState('200');
  const [campTargetTotal, setCampTargetTotal] = useState('5000');
  const [campDeadline, setCampDeadline] = useState('');
  const [campTaskScope, setCampTaskScope] =
    useState<GeneralWelfareTaskTargetScope>('origin_scope_members');
  const [campQuotas, setCampQuotas] = useState<QuotaDraftRow[]>([]);
  const [equalQuotaDraft, setEqualQuotaDraft] = useState('1000');
  const [savingCampaign, setSavingCampaign] = useState(false);

  // Entry Modal State
  const [showEntryModal, setShowEntryModal] = useState(false);
  const [entrySource, setEntrySource] = useState<
    'member_contribution' | 'branch_quota_remittance'
  >('member_contribution');
  const [entryTargetScope, setEntryTargetScope] = useState<WelfareScopeOption | null>(null);
  const [entryCampaignId, setEntryCampaignId] = useState('');
  const [entryQuotaBranchId, setEntryQuotaBranchId] = useState('');
  const [entryMemberId, setEntryMemberId] = useState('');
  const [entryCategory, setEntryCategory] = useState<ContributionCategory>('welfare');
  const [entryReason, setEntryReason] = useState<WelfareReason>('marriage');
  const [entryPurpose, setEntryPurpose] = useState('');
  const [entryDuesPeriod, setEntryDuesPeriod] = useState<string>(() => getCurrentBillingCycle());
  const [entryPledgedAmount, setEntryPledgedAmount] = useState('');
  const [entryAmount, setEntryAmount] = useState('200');
  const [entryMethod, setEntryMethod] = useState<
    'cash' | 'mobile_money' | 'bank_transfer' | 'card'
  >('cash');
  const [entryRef, setEntryRef] = useState('');
  const [entryNotes, setEntryNotes] = useState('');
  const [savingEntry, setSavingEntry] = useState(false);

  const churchProfile = getChurchProfile();
  const defaultCurrency = getDefaultWelfareCurrency();

  const permissionBranchContext = useMemo(() => {
    if (!selectedScope) return profile?.branch_id ?? null;
    if (selectedScope.scope_type === 'branch') return selectedScope.scope_id;
    if (selectedScope.scope_type === 'district') {
      return (
        scopes.find(
          s => s.scope_type === 'branch' && s.district_id === selectedScope.scope_id
        )?.scope_id ??
        profile?.branch_id ??
        null
      );
    }
    return profile?.branch_id ?? null;
  }, [profile?.branch_id, scopes, selectedScope]);

  const { resolution } = usePermissionResolution(profile?.id, permissionBranchContext);
  const canManageWelfare =
    Boolean(canManageWelfareOverride) ||
    hasEffectivePermission(resolution, 'manage_welfare') ||
    hasEffectivePermission(resolution, 'manage_finances');

  const actorName = useMemo(() => {
    if (!profile) return 'Welfare Officer';
    return `${profile.first_name || ''} ${profile.last_name || ''}`.trim() || 'Welfare Officer';
  }, [profile]);

  const loadScopes = useCallback(async () => {
    setScopesLoading(true);
    setScopesError(null);
    const result = await getMyWelfareScopes();
    if (result.error) {
      setScopes([]);
      setSelectedScope(null);
      setScopesError(result.error.message);
      setScopesLoading(false);
      return;
    }
    const list = result.data;
    setScopes(list);

    const matchInitial = initialScope
      ? list.find(
          s => s.scope_type === initialScope.type && (s.scope_id ?? null) === (initialScope.id ?? null)
        )
      : undefined;
    const matchProfileBranch = profile?.branch_id
      ? list.find(s => s.scope_type === 'branch' && s.scope_id === profile.branch_id)
      : undefined;

    setSelectedScope(prev => {
      if (matchInitial) return matchInitial;
      if (prev) {
        const stillExists = list.find(
          s => s.scope_type === prev.scope_type && (s.scope_id ?? null) === (prev.scope_id ?? null)
        );
        if (stillExists) return stillExists;
      }
      return matchProfileBranch || list[0] || null;
    });
    setScopesLoading(false);
  }, [initialScope?.id, initialScope?.type, profile?.branch_id]);

  const loadWorkspace = useCallback(async (scope: WelfareScopeOption | null) => {
    if (!scope) {
      setWorkspaceData(null);
      return;
    }
    setDataLoading(true);
    setDataError(null);
    const res = await loadGeneralWelfareWorkspaceData(scope);
    if (res.error) {
      setDataError(res.error.message);
      setWorkspaceData(null);
    } else {
      setWorkspaceData(res.data);
    }
    setDataLoading(false);
  }, []);

  useEffect(() => {
    void loadScopes();
  }, [loadScopes]);

  useEffect(() => {
    void loadWorkspace(selectedScope);
  }, [loadWorkspace, selectedScope]);

  useEffect(() => {
    const handleRefresh = () => {
      void loadWorkspace(selectedScope);
    };
    window.addEventListener(GENERAL_WELFARE_UPDATED_EVENT, handleRefresh);
    return () => window.removeEventListener(GENERAL_WELFARE_UPDATED_EVENT, handleRefresh);
  }, [loadWorkspace, selectedScope]);

  // Derived Metrics & Summaries
  const summaryStats = useMemo(() => {
    if (!workspaceData) {
      return {
        totalRaised: 0,
        activeDrivesCount: 0,
        incomingQuotasCount: 0,
        duesPaidCount: 0,
        totalMembersCount: 0,
        totalDuesCollected: 0,
        quotaFulfilled: 0,
        quotaAssigned: 0
      };
    }

    const totalRaised = workspaceData.entriesInScope.reduce(
      (sum, e) => sum + Number(e.amount || 0),
      0
    );
    const activeDrives = workspaceData.campaignsInScope.filter(c => c.status === 'active');

    let duesPaidCount = 0;
    workspaceData.membersInScope.forEach(m => {
      const memberPaid = workspaceData.entriesInScope
        .filter(
          e =>
            e.entry_source === 'member_contribution' &&
            e.category === 'monthly_dues' &&
            (e.period_month_year || e.date.slice(0, 7)) === duesCycle &&
            (e.member_id === m.id ||
              e.member_name.trim().toLowerCase() === `${m.first_name} ${m.last_name}`.trim().toLowerCase())
        )
        .reduce((sum, e) => sum + Number(e.amount || 0), 0);
      if (memberPaid >= duesRate) duesPaidCount += 1;
    });

    const totalDuesCollected = workspaceData.entriesInScope
      .filter(
        e =>
          e.entry_source === 'member_contribution' &&
          e.category === 'monthly_dues' &&
          (e.period_month_year || e.date.slice(0, 7)) === duesCycle
      )
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);

    let quotaAssigned = 0;
    let quotaFulfilled = 0;
    workspaceData.campaignsInScope.forEach(c => {
      const progress = computeCampaignProgressSummary(
        c,
        workspaceData.allEntries,
        workspaceData.allMembers
      );
      quotaAssigned += progress.totalQuotaAssigned;
      quotaFulfilled += progress.totalQuotaFulfilled;
    });

    return {
      totalRaised,
      activeDrivesCount: activeDrives.length,
      incomingQuotasCount: workspaceData.incomingQuotaCampaigns.length,
      duesPaidCount,
      totalMembersCount: workspaceData.membersInScope.length,
      totalDuesCollected,
      quotaFulfilled,
      quotaAssigned
    };
  }, [duesCycle, duesRate, workspaceData]);

  const pledgeCommitments = useMemo(() => {
    if (!workspaceData) return [];
    return computePledgeCommitments(workspaceData.entriesInScope, defaultCurrency);
  }, [defaultCurrency, workspaceData]);

  const memberPassbooks = useMemo(() => {
    if (!workspaceData || !selectedScope) return [];
    return workspaceData.membersInScope
      .map(member =>
        getGeneralMemberPassbookDetails(
          member,
          selectedScope,
          workspaceData.allCampaigns,
          workspaceData.allEntries,
          {
            currency: defaultCurrency,
            currentCycle: duesCycle,
            expectedMonthlyDues: duesRate
          }
        )
      )
      .filter(detail =>
        matchesWelfareCardSearch(detail.card.member_name, detail.card, passbookSearch)
      );
  }, [defaultCurrency, duesCycle, duesRate, passbookSearch, selectedScope, workspaceData]);

  const filteredLedgerEntries = useMemo(() => {
    if (!workspaceData) return [];
    return workspaceData.entriesInScope.filter(entry => {
      if (ledgerFilter === 'all') return true;
      if (ledgerFilter === 'branch_quota_remittance') {
        return entry.entry_source === 'branch_quota_remittance';
      }
      return entry.category === ledgerFilter && entry.entry_source === 'member_contribution';
    });
  }, [ledgerFilter, workspaceData]);

  // Modal Openers
  const openCreateCampaignModal = () => {
    setEditingCampaign(null);
    setCampTitle('');
    setCampKind('welfare_drive');
    setCampReason('marriage');
    setCampBeneficiaryId('');
    setCampBeneficiaryName('');
    setCampDescription('');
    setCampExpectedPerMember('200');
    setCampTargetTotal('5000');
    setCampDeadline(new Date(Date.now() + 86400000 * 14).toISOString().slice(0, 10));
    setCampTaskScope('origin_scope_members');
    setCampQuotas([]);
    setFeedbackBanner(null);
    setShowCampaignModal(true);
  };

  const openEditCampaignModal = (campaign: GeneralWelfareCampaign) => {
    setEditingCampaign(campaign);
    setCampTitle(campaign.title);
    setCampKind(campaign.campaign_kind);
    setCampReason(campaign.reason || 'general_welfare');
    setCampBeneficiaryId(campaign.beneficiary_member_id || '');
    setCampBeneficiaryName(campaign.beneficiary_member_name || '');
    setCampDescription(campaign.description || '');
    setCampExpectedPerMember(String(campaign.expected_amount_per_member || 0));
    setCampTargetTotal(String(campaign.target_total_amount || 0));
    setCampDeadline(campaign.deadline ? campaign.deadline.slice(0, 10) : '');
    setCampTaskScope(campaign.task_target_scope || 'origin_scope_members');
    setCampQuotas(
      campaign.branch_quotas.map(q => ({
        branch_id: q.branch_id,
        quota_amount: String(q.quota_amount),
        notes: q.notes || ''
      }))
    );
    setFeedbackBanner(null);
    setShowCampaignModal(true);
  };

  const openEntryModal = (opts: {
    source?: 'member_contribution' | 'branch_quota_remittance';
    targetScope?: WelfareScopeOption;
    campaignId?: string;
    quotaBranchId?: string;
    memberId?: string;
    category?: ContributionCategory;
    reason?: WelfareReason;
    purpose?: string;
    pledgedAmount?: number;
    amount?: number;
  }) => {
    const scopeToUse = opts.targetScope || selectedScope;
    setEntryTargetScope(scopeToUse);
    setEntrySource(opts.source || 'member_contribution');
    setEntryCampaignId(opts.campaignId || '');
    setEntryQuotaBranchId(opts.quotaBranchId || '');
    setEntryMemberId(
      opts.memberId || workspaceData?.membersInScope[0]?.id || ''
    );
    setEntryCategory(opts.category || 'welfare');
    setEntryReason(opts.reason || 'general_welfare');
    setEntryPurpose(opts.purpose || '');
    setEntryDuesPeriod(duesCycle);
    setEntryPledgedAmount(
      opts.pledgedAmount !== undefined ? String(opts.pledgedAmount) : ''
    );
    setEntryAmount(
      opts.amount !== undefined ? String(opts.amount) : String(duesRate)
    );
    setEntryMethod('cash');
    setEntryRef('');
    setEntryNotes('');
    setFeedbackBanner(null);
    setShowEntryModal(true);
  };

  // Quota Draft Helpers
  const addQuotaBranches = (branchIds: string[]) => {
    setCampQuotas(prev => {
      const existingIds = new Set(prev.map(q => q.branch_id));
      const additions: QuotaDraftRow[] = [];
      branchIds.forEach(id => {
        if (!existingIds.has(id)) {
          additions.push({
            branch_id: id,
            quota_amount: equalQuotaDraft || '1000',
            notes: ''
          });
        }
      });
      return [...prev, ...additions];
    });
  };

  const applyEqualQuotaToAll = () => {
    const amt = Number(equalQuotaDraft || 0);
    if (amt < 0) return;
    setCampQuotas(prev => prev.map(row => ({ ...row, quota_amount: String(amt) })));
  };

  const handleSaveCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedScope) return;
    setSavingCampaign(true);
    setFeedbackBanner(null);

    const quotaRows = campQuotas
      .filter(q => q.branch_id && Number(q.quota_amount || 0) > 0)
      .map(q => ({
        branch_id: q.branch_id,
        quota_amount: Number(q.quota_amount),
        notes: q.notes.trim() || null
      }));

    const selectedBeneficiary = workspaceData?.allMembers.find(
      m => m.id === campBeneficiaryId
    );
    const beneficiaryDisplay =
      campBeneficiaryName.trim() ||
      (selectedBeneficiary
        ? `${selectedBeneficiary.first_name} ${selectedBeneficiary.last_name}`.trim()
        : '');

    const res = await saveGeneralWelfareCampaign({
      action: editingCampaign ? 'update' : 'create',
      campaign_id: editingCampaign?.id || null,
      scope_type: editingCampaign ? editingCampaign.scope_type : selectedScope.scope_type,
      scope_id: editingCampaign
        ? editingCampaign.scope_type === 'branch'
          ? editingCampaign.branch_id
          : editingCampaign.scope_type === 'district'
          ? editingCampaign.district_id
          : null
        : selectedScope.scope_id,
      campaign_kind: campKind,
      welfare_reason: campKind === 'welfare_drive' ? campReason : null,
      campaign_name: campTitle,
      beneficiary_member_id: campBeneficiaryId || null,
      beneficiary: beneficiaryDisplay || null,
      purpose: campDescription || null,
      expected_contribution: Number(campExpectedPerMember || 0),
      target_amount: Number(campTargetTotal || 0),
      currency_code: defaultCurrency,
      deadline: campDeadline || null,
      status: editingCampaign?.status || 'active',
      task_target_scope: campTaskScope,
      branch_quotas: quotaRows
    });

    setSavingCampaign(false);
    if (res.error) {
      setFeedbackBanner({ tone: 'error', text: res.error.message });
      return;
    }

    setShowCampaignModal(false);
    setFeedbackBanner({
      tone: 'success',
      text: editingCampaign
        ? `Updated "${campTitle}" and branch quota allocations.`
        : `Launched "${campTitle}"${quotaRows.length > 0 ? ` with ${quotaRows.length} branch quota(s)` : ''}.`
    });
    await loadWorkspace(selectedScope);
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const scopeToSubmit = entryTargetScope || selectedScope;
    if (!scopeToSubmit || !workspaceData) return;

    const amountNum = Number(entryAmount || 0);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setFeedbackBanner({ tone: 'error', text: 'Please enter a contribution amount greater than zero.' });
      return;
    }

    setSavingEntry(true);
    setFeedbackBanner(null);

    if (entrySource === 'branch_quota_remittance') {
      const targetCampaign = workspaceData.allCampaigns.find(c => c.id === entryCampaignId);
      const quotaBranch = workspaceData.branches.find(b => b.id === entryQuotaBranchId);
      if (!targetCampaign || !quotaBranch) {
        setSavingEntry(false);
        setFeedbackBanner({ tone: 'error', text: 'Select both the welfare drive and tasked branch.' });
        return;
      }

      const campaignScopeType = targetCampaign.scope_type;
      const campaignScopeId =
        campaignScopeType === 'branch'
          ? targetCampaign.branch_id
          : campaignScopeType === 'district'
          ? targetCampaign.district_id
          : null;

      const res = await recordGeneralWelfareEntry({
        scope_type: campaignScopeType,
        scope_id: campaignScopeId,
        campaign_id: targetCampaign.id,
        quota_branch_id: quotaBranch.id,
        member_id: null,
        member_name: `${quotaBranch.name} Quota Remittance`,
        entry_source: 'branch_quota_remittance',
        category: targetCampaign.campaign_kind === 'pledge_drive' ? 'pledge' : 'welfare',
        welfare_reason: targetCampaign.reason || null,
        special_support_purpose: targetCampaign.title,
        amount: amountNum,
        currency_code: targetCampaign.currency_code || defaultCurrency,
        payment_method: entryMethod,
        transaction_ref: entryRef || null,
        notes: entryNotes || `Branch quota remittance from ${quotaBranch.name}`
      });

      setSavingEntry(false);
      if (res.error) {
        setFeedbackBanner({ tone: 'error', text: res.error.message });
        return;
      }

      setShowEntryModal(false);
      setFeedbackBanner({
        tone: 'success',
        text: `Recorded ${defaultCurrency} ${amountNum.toLocaleString()} quota remittance for ${quotaBranch.name}.`
      });
      await loadWorkspace(selectedScope);
      return;
    }

    const member = workspaceData.allMembers.find(m => m.id === entryMemberId);
    if (!member) {
      setSavingEntry(false);
      setFeedbackBanner({ tone: 'error', text: 'Please select a congregation member.' });
      return;
    }

    const memberFullName = `${member.first_name} ${member.last_name}`.trim();
    const linkedCampaign = entryCampaignId
      ? workspaceData.allCampaigns.find(c => c.id === entryCampaignId)
      : undefined;

    const effectiveScopeType = linkedCampaign ? linkedCampaign.scope_type : scopeToSubmit.scope_type;
    const effectiveScopeId = linkedCampaign
      ? linkedCampaign.scope_type === 'branch'
        ? linkedCampaign.branch_id
        : linkedCampaign.scope_type === 'district'
        ? linkedCampaign.district_id
        : null
      : scopeToSubmit.scope_id;

    const res = await recordGeneralWelfareEntry({
      scope_type: effectiveScopeType,
      scope_id: effectiveScopeId,
      campaign_id: entryCampaignId || null,
      quota_branch_id:
        linkedCampaign && member.branch_id && linkedCampaign.branch_quotas.some(q => q.branch_id === member.branch_id)
          ? member.branch_id
          : null,
      member_id: member.id,
      member_name: memberFullName,
      entry_source: 'member_contribution',
      category: entryCategory,
      welfare_reason: entryCategory === 'welfare' ? linkedCampaign?.reason || entryReason : null,
      special_support_purpose:
        entryCategory === 'pledge' || entryCategory === 'special_support'
          ? entryPurpose.trim() || linkedCampaign?.title || 'Church Support Pledge'
          : null,
      period_month_year: entryCategory === 'monthly_dues' ? entryDuesPeriod : null,
      pledged_amount:
        entryCategory === 'pledge' && entryPledgedAmount
          ? Number(entryPledgedAmount)
          : null,
      amount: amountNum,
      currency_code: defaultCurrency,
      payment_method: entryMethod,
      transaction_ref: entryRef || null,
      notes: entryNotes || null
    });

    setSavingEntry(false);
    if (res.error) {
      setFeedbackBanner({ tone: 'error', text: res.error.message });
      return;
    }

    setShowEntryModal(false);
    setFeedbackBanner({
      tone: 'success',
      text: `Stamped ${defaultCurrency} ${amountNum.toLocaleString()} for ${memberFullName}.`
    });
    await loadWorkspace(selectedScope);
  };

  const handleExportLedgerCsv = () => {
    if (!workspaceData || !selectedScope) return;
    const csv = buildGeneralWelfareLedgerCsv(filteredLedgerEntries, workspaceData.allCampaigns);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `church-welfare-${selectedScope.scope_type}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const availableQuotaTargetBranches = useMemo(() => {
    if (!workspaceData || !selectedScope) return [];
    const activeCampaignScopeType = editingCampaign?.scope_type || selectedScope.scope_type;
    const activeDistrictId = editingCampaign
      ? editingCampaign.district_id
      : selectedScope.district_id;
    const activeBranchId = editingCampaign ? editingCampaign.branch_id : selectedScope.branch_id;

    if (activeCampaignScopeType === 'district' && activeDistrictId) {
      return workspaceData.branches.filter(b => b.district_id === activeDistrictId);
    }
    if (activeCampaignScopeType === 'branch') {
      return workspaceData.branches.filter(b => b.id !== activeBranchId);
    }
    return workspaceData.branches;
  }, [editingCampaign, selectedScope, workspaceData]);

  const campaignsWithQuotas = useMemo(() => {
    if (!workspaceData) return [];
    return workspaceData.allCampaigns.filter(c => c.branch_quotas.length > 0 && c.status !== 'cancelled');
  }, [workspaceData]);

  if (scopesLoading) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
        Loading church welfare scopes…
      </div>
    );
  }

  if (scopesError || scopes.length === 0 || !selectedScope) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2">
        <h3 className="text-base font-extrabold text-slate-900">Welfare Scope Unavailable</h3>
        <p className="text-sm text-slate-500">
          {scopesError || 'Your active profile does not currently hold church, district, or branch welfare permissions.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Top Header & Scope Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 lg:p-6 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="text-xs font-semibold text-indigo-700 flex flex-wrap items-center gap-1.5">
              <span>{getScopeBadgeText(selectedScope.scope_type)} Welfare &amp; Passbooks</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="text-slate-600">{selectedScope.scope_name}</span>
            </div>
            <h2 className="text-lg sm:text-xl lg:text-2xl font-black text-slate-900 tracking-tight flex items-start sm:items-center gap-2 text-balance">
              <HeartHandshake size={20} className="text-indigo-600 shrink-0 mt-0.5 sm:mt-0" />
              <span>Church Welfare, Pledges &amp; Branch Quotas</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 max-w-2xl leading-relaxed">
              Manage church-wide, district, and branch welfare drives, member levies, pledges, monthly dues, and sister-branch quotas ("cotter").
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap xl:flex-nowrap items-stretch sm:items-center gap-2.5 shrink-0">
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <label htmlFor="welfare-scope-select" className="text-xs font-semibold text-slate-600 whitespace-nowrap shrink-0">
                Scope
              </label>
              <select
                id="welfare-scope-select"
                value={`${selectedScope.scope_type}:${selectedScope.scope_id || 'church'}`}
                onChange={e => {
                  const [type, idRaw] = e.target.value.split(':');
                  const next = scopes.find(
                    s => s.scope_type === type && (s.scope_id || 'church') === idRaw
                  );
                  if (next) setSelectedScope(next);
                }}
                className="flex-1 min-w-0 sm:flex-initial sm:min-w-[210px] min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm sm:text-xs font-bold text-slate-800 outline-none focus:border-slate-900 cursor-pointer"
              >
                {scopes.map(s => (
                  <option
                    key={`${s.scope_type}:${s.scope_id || 'church'}`}
                    value={`${s.scope_type}:${s.scope_id || 'church'}`}
                  >
                    {getScopeBadgeText(s.scope_type)} — {s.scope_name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void loadWorkspace(selectedScope)}
                aria-label="Refresh welfare workspace"
                title="Refresh welfare workspace"
                className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <RefreshCw size={15} className={dataLoading ? 'animate-spin' : ''} />
              </button>
            </div>

            {canManageWelfare && (
              <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => openEntryModal({ source: 'member_contribution' })}
                  className="min-h-[44px] sm:min-h-[40px] px-3 sm:px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Plus size={14} className="shrink-0" />
                  <span className="truncate">Log Payment</span>
                </button>
                <button
                  type="button"
                  onClick={openCreateCampaignModal}
                  className="min-h-[44px] sm:min-h-[40px] px-3 sm:px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Plus size={14} className="shrink-0" />
                  <span className="truncate">Launch Drive</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Sub-tab Strip */}
        <div
          role="tablist"
          aria-label="Church welfare sections"
          className="flex items-center gap-1.5 overflow-x-auto md:flex-wrap no-scrollbar pt-3 border-t border-slate-100 snap-x"
        >
          {(
            [
              { id: 'drives', label: 'Drives & Branch Quotas' },
              { id: 'dues', label: 'Monthly Welfare Dues' },
              { id: 'pledges', label: 'Pledges & Special Support' },
              { id: 'passbooks', label: 'Member Passbooks' },
              { id: 'ledger', label: 'Contribution Ledger' }
            ] as Array<{ id: WorkspaceSubTab; label: string }>
          ).map(tab => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] sm:min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 snap-start cursor-pointer transition-colors ${
                activeTab === tab.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200/70 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Feedback Banner */}
      {feedbackBanner && (
        <div
          role={feedbackBanner.tone === 'error' ? 'alert' : 'status'}
          className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            feedbackBanner.tone === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span>{feedbackBanner.text}</span>
          <button
            type="button"
            aria-label="Dismiss notice"
            onClick={() => setFeedbackBanner(null)}
            className="min-h-[32px] min-w-[32px] flex items-center justify-center text-current opacity-70 hover:opacity-100 shrink-0 cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {dataError && (
        <div role="alert" className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
          {dataError}
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs font-semibold text-slate-500 leading-snug">
            Total Raised in Scope
          </div>
          <div className="text-base sm:text-xl lg:text-2xl font-black text-slate-900 mt-1 font-mono tabular-nums truncate">
            {defaultCurrency} {summaryStats.totalRaised.toLocaleString()}
          </div>
          <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 tabular-nums">
            {workspaceData?.entriesInScope.length || 0} recorded entries
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs font-semibold text-slate-500 leading-snug">
            Active Drives &amp; Pledges
          </div>
          <div className="text-base sm:text-xl lg:text-2xl font-black text-slate-900 mt-1 tabular-nums">
            {summaryStats.activeDrivesCount}
          </div>
          <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 tabular-nums">
            {summaryStats.incomingQuotasCount > 0
              ? `${summaryStats.incomingQuotasCount} incoming branch quota(s)`
              : `${workspaceData?.campaignsInScope.length || 0} total drives`}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs font-semibold text-slate-500 leading-snug">
            Monthly Dues ({duesCycle})
          </div>
          <div className="text-base sm:text-xl lg:text-2xl font-black text-emerald-700 mt-1 font-mono tabular-nums truncate">
            {defaultCurrency} {summaryStats.totalDuesCollected.toLocaleString()}
          </div>
          <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 tabular-nums">
            {summaryStats.duesPaidCount} / {summaryStats.totalMembersCount} settled
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs font-semibold text-slate-500 leading-snug">
            Branch Quotas ("Cotter")
          </div>
          <div className="text-base sm:text-xl lg:text-2xl font-black text-indigo-700 mt-1 font-mono tabular-nums truncate">
            {defaultCurrency} {summaryStats.quotaFulfilled.toLocaleString()}
          </div>
          <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 tabular-nums truncate">
            of {defaultCurrency} {summaryStats.quotaAssigned.toLocaleString()} assigned
          </div>
        </div>
      </div>

      {/* TAB 1: DRIVES & BRANCH QUOTAS */}
      {activeTab === 'drives' && workspaceData && (
        <div className="space-y-4 sm:space-y-5">
          {/* Incoming Quotas Assigned to This Branch / District */}
          {workspaceData.incomingQuotaCampaigns.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3.5">
              <div>
                <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                  <Building2 size={16} className="text-indigo-600 shrink-0" />
                  <span>Assigned District &amp; Sister-Branch Quotas ("Cotter")</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Contribution quotas requested from {selectedScope.scope_name} by sister branches or district leadership.
                </p>
              </div>

              {/* Mobile & Tablet Card List */}
              <div className="lg:hidden space-y-3">
                {workspaceData.incomingQuotaCampaigns.map(camp => {
                  const quotaItems = computeBranchQuotaProgress(
                    camp,
                    workspaceData.allEntries,
                    workspaceData.allMembers
                  ).filter(item =>
                    selectedScope.scope_type === 'branch'
                      ? item.quota.branch_id === selectedScope.scope_id
                      : item.quota.district_id === selectedScope.scope_id
                  );

                  return quotaItems.map(item => (
                    <div
                      key={`mob-${camp.id}:${item.quota.branch_id}`}
                      className="border border-slate-200 rounded-xl p-3.5 space-y-3 bg-slate-50/40"
                    >
                      <div className="space-y-1">
                        <div className="text-[11px] font-semibold text-indigo-700">
                          {getScopeBadgeText(camp.scope_type)} · {camp.scope_name}
                        </div>
                        <div className="text-sm font-extrabold text-slate-900">{camp.title}</div>
                        <div className="text-xs text-slate-500">
                          {camp.beneficiary_member_name
                            ? `For ${camp.beneficiary_member_name}`
                            : getCampaignKindLabel(camp.campaign_kind)}
                          {camp.deadline ? ` · Due ${camp.deadline.slice(0, 10)}` : ''}
                          {` · ${item.quota.branch_name}`}
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200/80 text-xs tabular-nums">
                        <div>
                          <div className="text-[11px] text-slate-500">Assigned</div>
                          <div className="font-mono font-bold text-slate-900 mt-0.5">
                            {camp.currency_code} {item.quota.quota_amount.toLocaleString()}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Fulfilled</div>
                          <div className="font-mono font-bold text-emerald-700 mt-0.5">
                            {camp.currency_code} {item.totalFulfilledAmount.toLocaleString()}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Remaining</div>
                          <div className="font-mono font-bold text-amber-700 mt-0.5">
                            {camp.currency_code} {item.remainingAmount.toLocaleString()}
                          </div>
                        </div>
                      </div>

                      <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-indigo-600 rounded-full transition-all"
                          style={{ width: `${item.percentage}%` }}
                        />
                      </div>

                      {canManageWelfare && (
                        <button
                          type="button"
                          onClick={() =>
                            openEntryModal({
                              source: 'branch_quota_remittance',
                              campaignId: camp.id,
                              quotaBranchId: item.quota.branch_id,
                              amount:
                                item.remainingAmount > 0
                                  ? item.remainingAmount
                                  : item.quota.quota_amount
                            })
                          }
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs cursor-pointer"
                        >
                          Record Quota Remittance
                        </button>
                      )}
                    </div>
                  ));
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden lg:block overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                    <tr>
                      <th className="py-2.5 px-3">Drive / Beneficiary</th>
                      <th className="py-2.5 px-3">Origin Scope</th>
                      <th className="py-2.5 px-3">Branch Quota</th>
                      <th className="py-2.5 px-3 text-right">Assigned</th>
                      <th className="py-2.5 px-3 text-right">Fulfilled</th>
                      <th className="py-2.5 px-3 text-right">Remaining</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {workspaceData.incomingQuotaCampaigns.map(camp => {
                      const quotaItems = computeBranchQuotaProgress(
                        camp,
                        workspaceData.allEntries,
                        workspaceData.allMembers
                      ).filter(item =>
                        selectedScope.scope_type === 'branch'
                          ? item.quota.branch_id === selectedScope.scope_id
                          : item.quota.district_id === selectedScope.scope_id
                      );

                      return quotaItems.map(item => (
                        <tr key={`${camp.id}:${item.quota.branch_id}`} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-slate-900">{camp.title}</div>
                            <div className="text-[11px] text-slate-500">
                              {camp.beneficiary_member_name
                                ? `For ${camp.beneficiary_member_name}`
                                : getCampaignKindLabel(camp.campaign_kind)}
                              {camp.deadline ? ` · Due ${camp.deadline.slice(0, 10)}` : ''}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                            {getScopeBadgeText(camp.scope_type)} · {camp.scope_name}
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-slate-800 whitespace-nowrap">
                            {item.quota.branch_name}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                            {camp.currency_code} {item.quota.quota_amount.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                            {camp.currency_code} {item.totalFulfilledAmount.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-amber-700 tabular-nums whitespace-nowrap">
                            {camp.currency_code} {item.remainingAmount.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            {canManageWelfare && (
                              <button
                                type="button"
                                onClick={() =>
                                  openEntryModal({
                                    source: 'branch_quota_remittance',
                                    campaignId: camp.id,
                                    quotaBranchId: item.quota.branch_id,
                                    amount:
                                      item.remainingAmount > 0
                                        ? item.remainingAmount
                                        : item.quota.quota_amount
                                  })
                                }
                                className="min-h-[34px] px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] cursor-pointer whitespace-nowrap"
                              >
                                Record Quota Remittance
                              </button>
                            )}
                          </td>
                        </tr>
                      ));
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Scope Campaigns List */}
          {workspaceData.campaignsInScope.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 text-center space-y-3">
              <h3 className="text-base font-extrabold text-slate-900">
                No Welfare Drives or Pledges in {selectedScope.scope_name}
              </h3>
              <p className="text-sm text-slate-500 max-w-lg mx-auto">
                Launch a welfare support drive (for example, a member's wedding or bereavement support with sister-branch quotas) or a church pledge campaign.
              </p>
              {canManageWelfare && (
                <button
                  type="button"
                  onClick={openCreateCampaignModal}
                  className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus size={14} /> Launch First Drive / Pledge
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {workspaceData.campaignsInScope.map(campaign => {
                const progress = computeCampaignProgressSummary(
                  campaign,
                  workspaceData.allEntries,
                  workspaceData.allMembers
                );
                const isExpanded = Boolean(expandedCampaignIds[campaign.id]);
                const pendingMembers = workspaceData.membersInScope.filter(m => {
                  const fullName = `${m.first_name} ${m.last_name}`.trim();
                  if (
                    campaign.beneficiary_member_id === m.id ||
                    (campaign.beneficiary_member_name || '').trim().toLowerCase() ===
                      fullName.toLowerCase()
                  ) {
                    return false;
                  }
                  const paid = progress.entries
                    .filter(
                      e =>
                        e.entry_source === 'member_contribution' &&
                        (e.member_id === m.id ||
                          e.member_name.trim().toLowerCase() === fullName.toLowerCase())
                    )
                    .reduce((sum, e) => sum + Number(e.amount || 0), 0);
                  return campaign.expected_amount_per_member > 0 && paid < campaign.expected_amount_per_member;
                });

                return (
                  <article
                    key={campaign.id}
                    className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3.5 sm:gap-4">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold text-indigo-700">
                          <span>{getCampaignKindLabel(campaign.campaign_kind)}</span>
                          {campaign.reason && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span className="text-slate-600">{getWelfareReasonLabel(campaign.reason)}</span>
                            </>
                          )}
                          {campaign.branch_quotas.length > 0 && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span className="text-slate-700 tabular-nums">
                                {campaign.branch_quotas.length} Branch Quota(s)
                              </span>
                            </>
                          )}
                        </div>
                        <h3 className="text-base sm:text-lg font-black text-slate-900 leading-snug text-balance">
                          {campaign.title}
                        </h3>
                        {campaign.description && (
                          <p className="text-xs sm:text-sm text-slate-500 max-w-2xl leading-relaxed">
                            {campaign.description}
                          </p>
                        )}
                        <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 tabular-nums">
                          {campaign.beneficiary_member_name && (
                            <span>
                              Beneficiary: <strong className="text-slate-900">{campaign.beneficiary_member_name}</strong>
                            </span>
                          )}
                          {campaign.expected_amount_per_member > 0 && (
                            <span>
                              Member Task: <strong className="text-slate-900">{campaign.currency_code} {campaign.expected_amount_per_member.toLocaleString()}</strong>
                            </span>
                          )}
                          {campaign.deadline && <span>Deadline: {campaign.deadline.slice(0, 10)}</span>}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0 w-full lg:w-auto">
                        {canManageWelfare && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditCampaignModal(campaign)}
                              className="min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                            >
                              <Edit3 size={13} className="shrink-0" />
                              <span>Edit &amp; Quotas</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                openEntryModal({
                                  source: 'member_contribution',
                                  campaignId: campaign.id,
                                  category:
                                    campaign.campaign_kind === 'pledge_drive' ? 'pledge' : 'welfare',
                                  reason: campaign.reason || 'general_welfare',
                                  purpose: campaign.title,
                                  amount: campaign.expected_amount_per_member || 200
                                })
                              }
                              className="min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                            >
                              <Plus size={13} className="shrink-0" />
                              <span>Log Payment</span>
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedCampaignIds(prev => ({
                              ...prev,
                              [campaign.id]: !prev[campaign.id]
                            }))
                          }
                          aria-expanded={isExpanded}
                          className="col-span-2 sm:col-span-1 min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                          <span>
                            {isExpanded ? 'Hide Breakdown' : 'Quotas & Member Tasks'}
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Progress Strip */}
                    <div className="space-y-1.5 pt-2.5 border-t border-slate-100">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                        <span className="font-bold text-slate-800">
                          Raised: {campaign.currency_code} {progress.totalRaised.toLocaleString()}
                          {campaign.target_total_amount > 0 &&
                            ` / ${campaign.currency_code} ${campaign.target_total_amount.toLocaleString()}`}
                        </span>
                        <span className="text-slate-500">
                          {progress.memberContributorsCount} contributor(s) · {progress.percentage}%
                        </span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-indigo-600 rounded-full transition-all"
                          style={{ width: `${progress.percentage}%` }}
                        />
                      </div>
                    </div>

                    {/* Expanded Member Task Assessment + Sister Branch Quotas */}
                    {isExpanded && (
                      <div className="pt-3.5 border-t border-slate-200 space-y-5">
                        {/* Branch Quotas ("Cotter") Section */}
                        {progress.quotaBreakdown.length > 0 && (
                          <div className="space-y-3">
                            <div>
                              <h4 className="text-xs font-extrabold text-slate-800">
                                Inter-Branch Quotas ("Cotter") Breakdown
                              </h4>
                              <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
                                Fulfilled sums both branch quota remittances and direct member contributions from that branch.
                              </p>
                            </div>

                            {/* Mobile & Tablet Cards */}
                            <div className="lg:hidden space-y-2.5">
                              {progress.quotaBreakdown.map((item: BranchQuotaProgressItem) => (
                                <div
                                  key={`mob-${item.quota.id}`}
                                  className="border border-slate-200 rounded-xl p-3.5 space-y-3 bg-slate-50/40"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-sm font-bold text-slate-900 truncate">
                                      {item.quota.branch_name}
                                    </span>
                                    <span className="text-xs font-mono font-bold text-indigo-700 tabular-nums shrink-0">
                                      {item.percentage}%
                                    </span>
                                  </div>

                                  <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                    <div
                                      className="h-full bg-indigo-600 rounded-full transition-all"
                                      style={{ width: `${item.percentage}%` }}
                                    />
                                  </div>

                                  <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums pt-1">
                                    <div>
                                      <div className="text-[11px] text-slate-500">Assigned Quota</div>
                                      <div className="font-mono font-bold text-slate-900">
                                        {campaign.currency_code} {item.quota.quota_amount.toLocaleString()}
                                      </div>
                                    </div>
                                    <div>
                                      <div className="text-[11px] text-slate-500">Remaining</div>
                                      <div className="font-mono font-bold text-amber-700">
                                        {campaign.currency_code} {item.remainingAmount.toLocaleString()}
                                      </div>
                                    </div>
                                    <div>
                                      <div className="text-[11px] text-slate-500">Member Paid</div>
                                      <div className="font-mono font-semibold text-slate-700">
                                        {campaign.currency_code} {item.memberContributedAmount.toLocaleString()}
                                      </div>
                                    </div>
                                    <div>
                                      <div className="text-[11px] text-slate-500">Branch Remitted</div>
                                      <div className="font-mono font-bold text-emerald-700">
                                        {campaign.currency_code} {item.remittedByBranchAmount.toLocaleString()}
                                      </div>
                                    </div>
                                  </div>

                                  {canManageWelfare && (
                                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/80">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          openEntryModal({
                                            source: 'branch_quota_remittance',
                                            campaignId: campaign.id,
                                            quotaBranchId: item.quota.branch_id,
                                            amount:
                                              item.remainingAmount > 0
                                                ? item.remainingAmount
                                                : item.quota.quota_amount
                                          })
                                        }
                                        className="min-h-[42px] px-2.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer"
                                      >
                                        Record Remittance
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          sendGeneralWelfareQuotaReminder({
                                            originScopeName: selectedScope.scope_name,
                                            campaign,
                                            quota: item,
                                            senderName: actorName
                                          });
                                          setFeedbackBanner({
                                            tone: 'success',
                                            text: `Sent quota reminder to ${item.quota.branch_name}.`
                                          });
                                        }}
                                        className="min-h-[42px] px-2.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                                      >
                                        <Bell size={13} /> Remind Branch
                                      </button>
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>

                            {/* Desktop Table */}
                            <div className="hidden lg:block overflow-x-auto border border-slate-200 rounded-xl">
                              <table className="w-full text-left text-xs">
                                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                                  <tr>
                                    <th className="py-2 px-3">Branch</th>
                                    <th className="py-2 px-3 text-right">Assigned Quota</th>
                                    <th className="py-2 px-3 text-right">Member Paid</th>
                                    <th className="py-2 px-3 text-right">Branch Remitted</th>
                                    <th className="py-2 px-3 text-right">Remaining</th>
                                    <th className="py-2 px-3 text-right">Progress</th>
                                    <th className="py-2 px-3 text-right">Actions</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {progress.quotaBreakdown.map((item: BranchQuotaProgressItem) => (
                                    <tr key={item.quota.id} className="hover:bg-slate-50/70">
                                      <td className="py-2 px-3 font-bold text-slate-900 whitespace-nowrap">
                                        {item.quota.branch_name}
                                      </td>
                                      <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                        {campaign.currency_code} {item.quota.quota_amount.toLocaleString()}
                                      </td>
                                      <td className="py-2 px-3 text-right font-mono text-slate-600 tabular-nums whitespace-nowrap">
                                        {campaign.currency_code} {item.memberContributedAmount.toLocaleString()}
                                      </td>
                                      <td className="py-2 px-3 text-right font-mono text-emerald-700 font-bold tabular-nums whitespace-nowrap">
                                        {campaign.currency_code} {item.remittedByBranchAmount.toLocaleString()}
                                      </td>
                                      <td className="py-2 px-3 text-right font-mono text-amber-700 font-bold tabular-nums whitespace-nowrap">
                                        {campaign.currency_code} {item.remainingAmount.toLocaleString()}
                                      </td>
                                      <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                        {item.percentage}%
                                      </td>
                                      <td className="py-2 px-3 text-right whitespace-nowrap">
                                        {canManageWelfare && (
                                          <div className="inline-flex items-center gap-1.5">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                openEntryModal({
                                                  source: 'branch_quota_remittance',
                                                  campaignId: campaign.id,
                                                  quotaBranchId: item.quota.branch_id,
                                                  amount:
                                                    item.remainingAmount > 0
                                                      ? item.remainingAmount
                                                      : item.quota.quota_amount
                                                })
                                              }
                                              className="min-h-[32px] px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-[11px] cursor-pointer"
                                            >
                                              Record Remittance
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                sendGeneralWelfareQuotaReminder({
                                                  originScopeName: selectedScope.scope_name,
                                                  campaign,
                                                  quota: item,
                                                  senderName: actorName
                                                });
                                                setFeedbackBanner({
                                                  tone: 'success',
                                                  text: `Sent quota reminder to ${item.quota.branch_name}.`
                                                });
                                              }}
                                              className="min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                                            >
                                              <Bell size={12} /> Remind Branch
                                            </button>
                                          </div>
                                        )}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}

                        {/* Member Task Assessment Ledger */}
                        <div className="space-y-3">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <div>
                              <h4 className="text-xs font-extrabold text-slate-800">
                                Scope Member Task Ledger ({workspaceData.membersInScope.length} members)
                              </h4>
                              <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 tabular-nums">
                                Expected levy per member: {campaign.currency_code} {campaign.expected_amount_per_member.toLocaleString()}
                              </p>
                            </div>
                            {canManageWelfare && pendingMembers.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const count = sendGeneralWelfareMemberReminder({
                                    scope: selectedScope,
                                    campaign,
                                    pendingMembers: pendingMembers.map(m => ({
                                      id: m.id,
                                      name: `${m.first_name} ${m.last_name}`.trim()
                                    })),
                                    senderName: actorName
                                  });
                                  setFeedbackBanner({
                                    tone: 'success',
                                    text: `Dispatched contribution reminders to ${count} pending member(s).`
                                  });
                                }}
                                className="w-full sm:w-auto min-h-[42px] sm:min-h-[34px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <Bell size={13} /> Remind {pendingMembers.length} Pending
                              </button>
                            )}
                          </div>

                          {workspaceData.membersInScope.length === 0 ? (
                            <div className="p-4 border border-slate-200 rounded-xl text-xs text-slate-500">
                              No congregation member profiles are currently linked to this scope.
                            </div>
                          ) : (
                            <>
                              {/* Mobile Row List */}
                              <div className="md:hidden border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
                                {workspaceData.membersInScope.map(member => {
                                  const fullName = `${member.first_name} ${member.last_name}`.trim();
                                  const isBeneficiary =
                                    campaign.beneficiary_member_id === member.id ||
                                    (campaign.beneficiary_member_name || '').trim().toLowerCase() ===
                                      fullName.toLowerCase();
                                  const paid = progress.entries
                                    .filter(
                                      e =>
                                        e.entry_source === 'member_contribution' &&
                                        (e.member_id === member.id ||
                                          e.member_name.trim().toLowerCase() ===
                                            fullName.toLowerCase())
                                    )
                                    .reduce((sum, e) => sum + Number(e.amount || 0), 0);
                                  const expected = isBeneficiary
                                    ? 0
                                    : campaign.expected_amount_per_member;
                                  const isSettled = isBeneficiary || (expected > 0 ? paid >= expected : paid > 0);
                                  const statusText = isBeneficiary
                                    ? 'Beneficiary'
                                    : isSettled
                                    ? 'Settled'
                                    : paid > 0
                                    ? 'Partial'
                                    : 'Pending';

                                  return (
                                    <div key={`mob-${member.id}`} className="p-3 flex items-center justify-between gap-2.5">
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-2 text-xs">
                                          <span className="font-bold text-slate-900 truncate">{fullName}</span>
                                          <span aria-hidden="true" className="text-slate-300">·</span>
                                          <span
                                            className={`font-bold shrink-0 ${
                                              isSettled
                                                ? 'text-emerald-700'
                                                : paid > 0
                                                ? 'text-amber-700'
                                                : 'text-rose-700'
                                            }`}
                                          >
                                            {statusText}
                                          </span>
                                        </div>
                                        <div className="text-[11px] font-mono text-slate-600 mt-0.5 tabular-nums">
                                          Paid {campaign.currency_code} {paid.toLocaleString()} / {expected.toLocaleString()}
                                        </div>
                                      </div>

                                      {canManageWelfare && !isBeneficiary && (
                                        <div className="flex items-center gap-1.5 shrink-0">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              openEntryModal({
                                                source: 'member_contribution',
                                                campaignId: campaign.id,
                                                memberId: member.id,
                                                category:
                                                  campaign.campaign_kind === 'pledge_drive'
                                                    ? 'pledge'
                                                    : 'welfare',
                                                reason: campaign.reason || 'general_welfare',
                                                purpose: campaign.title,
                                                amount: Math.max(expected - paid, 0) || expected || 200
                                              })
                                            }
                                            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs cursor-pointer"
                                          >
                                            + Log
                                          </button>
                                          {!isSettled && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                sendGeneralWelfareMemberReminder({
                                                  scope: selectedScope,
                                                  campaign,
                                                  pendingMembers: [{ id: member.id, name: fullName }],
                                                  senderName: actorName
                                                });
                                                setFeedbackBanner({
                                                  tone: 'success',
                                                  text: `Reminder sent to ${fullName}.`
                                                });
                                              }}
                                              className="min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs cursor-pointer"
                                            >
                                              Remind
                                            </button>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>

                              {/* Tablet & Desktop Table */}
                              <div className="hidden md:block overflow-x-auto border border-slate-200 rounded-xl">
                                <table className="w-full text-left text-xs">
                                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                                    <tr>
                                      <th className="py-2 px-3">Member</th>
                                      <th className="py-2 px-3 text-right">Paid</th>
                                      <th className="py-2 px-3 text-right">Expected</th>
                                      <th className="py-2 px-3">Status</th>
                                      <th className="py-2 px-3 text-right">Action</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {workspaceData.membersInScope.map(member => {
                                      const fullName = `${member.first_name} ${member.last_name}`.trim();
                                      const isBeneficiary =
                                        campaign.beneficiary_member_id === member.id ||
                                        (campaign.beneficiary_member_name || '').trim().toLowerCase() ===
                                          fullName.toLowerCase();
                                      const paid = progress.entries
                                        .filter(
                                          e =>
                                            e.entry_source === 'member_contribution' &&
                                            (e.member_id === member.id ||
                                              e.member_name.trim().toLowerCase() ===
                                                fullName.toLowerCase())
                                        )
                                        .reduce((sum, e) => sum + Number(e.amount || 0), 0);
                                      const expected = isBeneficiary
                                        ? 0
                                        : campaign.expected_amount_per_member;
                                      const isSettled = isBeneficiary || (expected > 0 ? paid >= expected : paid > 0);
                                      const statusText = isBeneficiary
                                        ? 'Beneficiary'
                                        : isSettled
                                        ? 'Settled'
                                        : paid > 0
                                        ? 'Partial'
                                        : 'Pending';

                                      return (
                                        <tr key={member.id} className="hover:bg-slate-50/70">
                                          <td className="py-2 px-3 font-bold text-slate-900 whitespace-nowrap">
                                            {fullName}
                                          </td>
                                          <td className="py-2 px-3 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                                            {campaign.currency_code} {paid.toLocaleString()}
                                          </td>
                                          <td className="py-2 px-3 text-right font-mono text-slate-500 tabular-nums whitespace-nowrap">
                                            {campaign.currency_code} {expected.toLocaleString()}
                                          </td>
                                          <td className="py-2 px-3 whitespace-nowrap">
                                            <span
                                              className={`font-bold ${
                                                isSettled
                                                  ? 'text-emerald-700'
                                                  : paid > 0
                                                  ? 'text-amber-700'
                                                  : 'text-rose-700'
                                              }`}
                                            >
                                              {statusText}
                                            </span>
                                          </td>
                                          <td className="py-2 px-3 text-right whitespace-nowrap">
                                            {canManageWelfare && !isBeneficiary && (
                                              <div className="inline-flex items-center gap-1.5">
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    openEntryModal({
                                                      source: 'member_contribution',
                                                      campaignId: campaign.id,
                                                      memberId: member.id,
                                                      category:
                                                        campaign.campaign_kind === 'pledge_drive'
                                                          ? 'pledge'
                                                          : 'welfare',
                                                      reason: campaign.reason || 'general_welfare',
                                                      purpose: campaign.title,
                                                      amount: Math.max(expected - paid, 0) || expected || 200
                                                    })
                                                  }
                                                  className="min-h-[30px] px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-[11px] cursor-pointer"
                                                >
                                                  + Log
                                                </button>
                                                {!isSettled && (
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      sendGeneralWelfareMemberReminder({
                                                        scope: selectedScope,
                                                        campaign,
                                                        pendingMembers: [{ id: member.id, name: fullName }],
                                                        senderName: actorName
                                                      });
                                                      setFeedbackBanner({
                                                        tone: 'success',
                                                        text: `Reminder sent to ${fullName}.`
                                                      });
                                                    }}
                                                    className="min-h-[30px] px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-[11px] cursor-pointer"
                                                  >
                                                    Remind
                                                  </button>
                                                )}
                                              </div>
                                            )}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MONTHLY WELFARE DUES */}
      {activeTab === 'dues' && workspaceData && (
        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3.5">
            <div>
              <h3 className="text-base font-black text-slate-900">
                Monthly Welfare Dues — {selectedScope.scope_name}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Track monthly welfare dues for members in this organizational scope.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-end gap-2.5">
              <div>
                <label htmlFor="welfare-dues-cycle" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Cycle
                </label>
                <input
                  id="welfare-dues-cycle"
                  type="month"
                  value={duesCycle}
                  onChange={e => setDuesCycle(e.target.value)}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 text-sm sm:text-xs font-bold text-slate-800"
                />
              </div>

              <div>
                <label htmlFor="welfare-dues-rate" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Rate ({defaultCurrency})
                </label>
                <input
                  id="welfare-dues-rate"
                  type="number"
                  min={0}
                  value={duesRate}
                  onChange={e => setDuesRate(Math.max(0, Number(e.target.value || 0)))}
                  className="w-full sm:w-28 min-h-[44px] sm:min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 text-sm sm:text-xs font-mono font-bold text-slate-800 tabular-nums"
                />
              </div>

              {canManageWelfare && (
                <button
                  type="button"
                  onClick={() => {
                    const pending = workspaceData.membersInScope
                      .filter(m => {
                        const fullName = `${m.first_name} ${m.last_name}`.trim();
                        const paid = workspaceData.entriesInScope
                          .filter(
                            e =>
                              e.entry_source === 'member_contribution' &&
                              e.category === 'monthly_dues' &&
                              (e.period_month_year || e.date.slice(0, 7)) === duesCycle &&
                              (e.member_id === m.id ||
                                e.member_name.trim().toLowerCase() === fullName.toLowerCase())
                          )
                          .reduce((sum, e) => sum + Number(e.amount || 0), 0);
                        return paid < duesRate;
                      })
                      .map(m => ({ id: m.id, name: `${m.first_name} ${m.last_name}`.trim() }));

                    if (pending.length === 0) {
                      setFeedbackBanner({ tone: 'success', text: 'All members have settled dues for this cycle.' });
                      return;
                    }

                    const count = sendGeneralDuesReminder({
                      scope: selectedScope,
                      pendingMembers: pending,
                      periodMonthYear: duesCycle,
                      duesAmount: duesRate,
                      senderName: actorName,
                      currency: defaultCurrency
                    });
                    setFeedbackBanner({
                      tone: 'success',
                      text: `Sent monthly dues reminder to ${count} pending member(s) for ${duesCycle}.`
                    });
                  }}
                  className="col-span-2 sm:col-span-1 min-h-[44px] sm:min-h-[38px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Bell size={14} /> Remind Pending
                </button>
              )}
            </div>
          </div>

          {/* Mobile Member Dues List */}
          <div className="md:hidden border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
            {workspaceData.membersInScope.map(member => {
              const fullName = `${member.first_name} ${member.last_name}`.trim();
              const paid = workspaceData.entriesInScope
                .filter(
                  e =>
                    e.entry_source === 'member_contribution' &&
                    e.category === 'monthly_dues' &&
                    (e.period_month_year || e.date.slice(0, 7)) === duesCycle &&
                    (e.member_id === member.id ||
                      e.member_name.trim().toLowerCase() === fullName.toLowerCase())
                )
                .reduce((sum, e) => sum + Number(e.amount || 0), 0);
              const balance = Math.max(0, duesRate - paid);
              const settled = paid >= duesRate;

              return (
                <div key={`mob-dues-${member.id}`} className="p-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-bold text-slate-900 truncate">{fullName}</span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span
                        className={`font-bold shrink-0 ${
                          settled ? 'text-emerald-700' : paid > 0 ? 'text-amber-700' : 'text-rose-700'
                        }`}
                      >
                        {settled ? 'Settled' : paid > 0 ? 'Partial' : 'Pending'}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-600 mt-0.5 tabular-nums">
                      Paid {defaultCurrency} {paid.toLocaleString()} · Bal {defaultCurrency} {balance.toLocaleString()}
                    </div>
                  </div>
                  {canManageWelfare && (
                    <button
                      type="button"
                      onClick={() =>
                        openEntryModal({
                          source: 'member_contribution',
                          memberId: member.id,
                          category: 'monthly_dues',
                          amount: balance > 0 ? balance : duesRate
                        })
                      }
                      className="min-h-[42px] px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs shrink-0 cursor-pointer"
                    >
                      + Log Dues
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Tablet & Desktop Table */}
          <div className="hidden md:block overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                <tr>
                  <th className="py-2.5 px-3">Member</th>
                  <th className="py-2.5 px-3 text-right">Paid ({duesCycle})</th>
                  <th className="py-2.5 px-3 text-right">Balance</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {workspaceData.membersInScope.map(member => {
                  const fullName = `${member.first_name} ${member.last_name}`.trim();
                  const paid = workspaceData.entriesInScope
                    .filter(
                      e =>
                        e.entry_source === 'member_contribution' &&
                        e.category === 'monthly_dues' &&
                        (e.period_month_year || e.date.slice(0, 7)) === duesCycle &&
                        (e.member_id === member.id ||
                          e.member_name.trim().toLowerCase() === fullName.toLowerCase())
                    )
                    .reduce((sum, e) => sum + Number(e.amount || 0), 0);
                  const balance = Math.max(0, duesRate - paid);
                  const settled = paid >= duesRate;

                  return (
                    <tr key={member.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 font-bold text-slate-900 whitespace-nowrap">
                        {fullName}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                        {defaultCurrency} {paid.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-600 tabular-nums whitespace-nowrap">
                        {defaultCurrency} {balance.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`font-bold ${
                            settled ? 'text-emerald-700' : paid > 0 ? 'text-amber-700' : 'text-rose-700'
                          }`}
                        >
                          {settled ? 'Settled' : paid > 0 ? 'Partial' : 'Pending'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {canManageWelfare && (
                          <button
                            type="button"
                            onClick={() =>
                              openEntryModal({
                                source: 'member_contribution',
                                memberId: member.id,
                                category: 'monthly_dues',
                                amount: balance > 0 ? balance : duesRate
                              })
                            }
                            className="min-h-[30px] px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-[11px] cursor-pointer"
                          >
                            + Log Dues
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: PLEDGES & SPECIAL SUPPORT */}
      {activeTab === 'pledges' && workspaceData && (
        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-black text-slate-900">
                Pledge Commitments &amp; Special Support
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Track pledged amounts, partial payments, and remaining balances across church/district/branch initiatives.
              </p>
            </div>
            {canManageWelfare && (
              <button
                type="button"
                onClick={() =>
                  openEntryModal({
                    source: 'member_contribution',
                    category: 'pledge',
                    pledgedAmount: 1000,
                    amount: 500
                  })
                }
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Plus size={14} /> Record Pledge / Installment
              </button>
            )}
          </div>

          {pledgeCommitments.length === 0 ? (
            <div className="p-6 sm:p-8 border border-dashed border-slate-300 rounded-xl text-center text-xs text-slate-500">
              No pledges recorded in {selectedScope.scope_name} yet.
            </div>
          ) : (
            <>
              {/* Mobile & Tablet Cards */}
              <div className="lg:hidden space-y-3">
                {pledgeCommitments.map(item => (
                  <div
                    key={`mob-${item.key}`}
                    className="border border-slate-200 rounded-xl p-3.5 space-y-3 bg-slate-50/40"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold text-slate-900 truncate">
                          {item.member_name}
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5">{item.purpose}</div>
                      </div>
                      <span
                        className={`text-xs font-bold capitalize shrink-0 tabular-nums ${
                          item.status === 'fulfilled'
                            ? 'text-emerald-700'
                            : item.status === 'partial'
                            ? 'text-amber-700'
                            : 'text-slate-700'
                        }`}
                      >
                        {item.status} ({item.percentage}%)
                      </span>
                    </div>

                    <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-indigo-600 rounded-full transition-all"
                        style={{ width: `${item.percentage}%` }}
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs tabular-nums pt-1">
                      <div>
                        <div className="text-[11px] text-slate-500">Pledged</div>
                        <div className="font-mono font-bold text-slate-900">
                          {item.currency} {item.pledgedAmount.toLocaleString()}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">Paid</div>
                        <div className="font-mono font-bold text-emerald-700">
                          {item.currency} {item.totalPaid.toLocaleString()}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">Remaining</div>
                        <div className="font-mono font-bold text-amber-700">
                          {item.currency} {item.remainingBalance.toLocaleString()}
                        </div>
                      </div>
                    </div>

                    {canManageWelfare && item.remainingBalance > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          openEntryModal({
                            source: 'member_contribution',
                            memberId: item.member_id,
                            campaignId: item.campaign_id || '',
                            category: 'pledge',
                            purpose: item.purpose,
                            pledgedAmount: item.pledgedAmount,
                            amount: item.remainingBalance
                          })
                        }
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs cursor-pointer"
                      >
                        + Record Installment
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden lg:block overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                    <tr>
                      <th className="py-2.5 px-3">Member</th>
                      <th className="py-2.5 px-3">Purpose / Drive</th>
                      <th className="py-2.5 px-3 text-right">Pledged Target</th>
                      <th className="py-2.5 px-3 text-right">Paid to Date</th>
                      <th className="py-2.5 px-3 text-right">Remaining</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pledgeCommitments.map(item => (
                      <tr key={item.key} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-bold text-slate-900 whitespace-nowrap">
                          {item.member_name}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">{item.purpose}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                          {item.currency} {item.pledgedAmount.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                          {item.currency} {item.totalPaid.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-amber-700 tabular-nums whitespace-nowrap">
                          {item.currency} {item.remainingBalance.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`font-bold capitalize ${
                              item.status === 'fulfilled'
                                ? 'text-emerald-700'
                                : item.status === 'partial'
                                ? 'text-amber-700'
                                : 'text-slate-700'
                            }`}
                          >
                            {item.status} ({item.percentage}%)
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {canManageWelfare && item.remainingBalance > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                openEntryModal({
                                  source: 'member_contribution',
                                  memberId: item.member_id,
                                  campaignId: item.campaign_id || '',
                                  category: 'pledge',
                                  purpose: item.purpose,
                                  pledgedAmount: item.pledgedAmount,
                                  amount: item.remainingBalance
                                })
                              }
                              className="min-h-[30px] px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-[11px] cursor-pointer"
                            >
                              + Installment
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {/* TAB 4: MEMBER PASSBOOKS */}
      {activeTab === 'passbooks' && workspaceData && (
        <section className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                <CreditCard size={16} className="text-indigo-600 shrink-0" />
                <span>Scope Digital Welfare Passbooks ({memberPassbooks.length})</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Inspect stamped statements, 12-month dues grids, and reciprocity eligibility for members in {selectedScope.scope_name}.
              </p>
            </div>
            <div className="relative w-full md:w-80 shrink-0">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                aria-label="Search member passbooks"
                value={passbookSearch}
                onChange={e => setPassbookSearch(e.target.value)}
                placeholder="Search member name, card ID, or seal..."
                className="w-full min-h-[44px] sm:min-h-[38px] pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm sm:text-xs outline-none focus:border-slate-900"
              />
            </div>
          </div>

          {memberPassbooks.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 text-center text-xs text-slate-500">
              No member passbooks matched your filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
              {memberPassbooks.map(detail => {
                const { card } = detail;
                return (
                  <article
                    key={`${card.member_id}-${card.card_number}`}
                    className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="text-sm font-extrabold text-slate-900 truncate">
                            {card.member_name}
                          </h4>
                          <div className="text-[11px] font-mono text-slate-500 tabular-nums truncate">
                            {card.card_number} · {card.verification_code}
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-bold shrink-0 ${
                            card.status === 'Good Standing'
                              ? 'text-emerald-700'
                              : card.status === 'Restricted Standing'
                              ? 'text-rose-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {card.status}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 pt-2.5 border-t border-slate-100 text-xs tabular-nums">
                        <div>
                          <div className="text-[11px] text-slate-500">Welfare</div>
                          <div className="font-mono font-bold text-slate-900">
                            {defaultCurrency} {card.total_welfare_paid.toLocaleString()}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Dues</div>
                          <div className="font-mono font-bold text-emerald-700">
                            {defaultCurrency} {card.total_dues_paid.toLocaleString()}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Pledges</div>
                          <div className="font-mono font-bold text-amber-700">
                            {defaultCurrency} {(card.total_pledge_paid || 0).toLocaleString()}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Reciprocity</div>
                          <div className="font-mono font-bold text-indigo-700">
                            {card.reciprocity_rate ?? 100}%
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-100 flex items-center gap-2">
                      {canManageWelfare && (
                        <button
                          type="button"
                          onClick={() =>
                            openEntryModal({
                              source: 'member_contribution',
                              memberId: card.member_id
                            })
                          }
                          className="min-h-[42px] sm:min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs cursor-pointer"
                        >
                          + Log
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setActivePassbookDetail(detail)}
                        className="flex-1 sm:flex-initial sm:ml-auto min-h-[42px] sm:min-h-[36px] px-3.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs cursor-pointer"
                      >
                        Open Passbook
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 5: CONTRIBUTION LEDGER */}
      {activeTab === 'ledger' && workspaceData && (
        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-black text-slate-900">
                Welfare &amp; Quota Contribution Ledger
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Complete audit trail of member contributions, pledges, monthly dues, and branch quota remittances.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
              <select
                aria-label="Filter welfare ledger entries"
                value={ledgerFilter}
                onChange={e => setLedgerFilter(e.target.value)}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-sm sm:text-xs font-bold text-slate-800 cursor-pointer"
              >
                <option value="all">All Entries ({workspaceData.entriesInScope.length})</option>
                <option value="welfare">Welfare Drives</option>
                <option value="monthly_dues">Monthly Dues</option>
                <option value="pledge">Pledges</option>
                <option value="special_support">Special Support</option>
                <option value="branch_quota_remittance">Branch Quota Remittances</option>
              </select>

              <button
                type="button"
                onClick={handleExportLedgerCsv}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download size={14} /> Export CSV
              </button>
            </div>
          </div>

          {filteredLedgerEntries.length === 0 ? (
            <div className="p-6 sm:p-8 border border-dashed border-slate-300 rounded-xl text-center text-xs text-slate-500">
              No contribution ledger records match this filter.
            </div>
          ) : (
            <>
              {/* Mobile & Tablet Compact Ledger Rows */}
              <div className="lg:hidden border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
                {filteredLedgerEntries.map(entry => {
                  const campaignTitle = entry.campaign_id
                    ? workspaceData.allCampaigns.find(c => c.id === entry.campaign_id)?.title
                    : undefined;
                  const detailSummary =
                    campaignTitle ||
                    entry.special_support_purpose ||
                    (entry.period_month_year ? `Cycle ${entry.period_month_year}` : '') ||
                    (entry.welfare_reason ? getWelfareReasonLabel(entry.welfare_reason) : 'General');

                  return (
                    <div key={`mob-${entry.id}`} className="p-3.5 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-bold text-sm text-slate-900 min-w-0 truncate">
                          {entry.entry_source === 'branch_quota_remittance' && entry.quota_branch_name
                            ? entry.quota_branch_name
                            : entry.member_name}
                        </div>
                        <div className="font-mono font-extrabold text-sm text-slate-900 tabular-nums shrink-0">
                          {entry.currency} {Number(entry.amount).toLocaleString()}
                        </div>
                      </div>
                      <div className="text-xs text-slate-700 capitalize">
                        {entry.category.replace('_', ' ')} · {detailSummary}
                      </div>
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
                        <span className="font-mono">{entry.date.slice(0, 10)}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {entry.entry_source === 'branch_quota_remittance' ? 'Branch Quota' : 'Member'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{entry.payment_method.replace('_', ' ')}</span>
                        {entry.transaction_ref && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{entry.transaction_ref}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>By {entry.recorded_by}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden lg:block overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                    <tr>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Source</th>
                      <th className="py-2.5 px-3">Member / Branch</th>
                      <th className="py-2.5 px-3">Category &amp; Details</th>
                      <th className="py-2.5 px-3">Method / Ref</th>
                      <th className="py-2.5 px-3">Recorded By</th>
                      <th className="py-2.5 px-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredLedgerEntries.map(entry => {
                      const campaignTitle = entry.campaign_id
                        ? workspaceData.allCampaigns.find(c => c.id === entry.campaign_id)?.title
                        : undefined;

                      return (
                        <tr key={entry.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                            {entry.date.slice(0, 10)}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span className="font-bold text-slate-700">
                              {entry.entry_source === 'branch_quota_remittance'
                                ? 'Branch Quota'
                                : 'Member'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-bold text-slate-900 whitespace-nowrap">
                            {entry.entry_source === 'branch_quota_remittance' && entry.quota_branch_name
                              ? entry.quota_branch_name
                              : entry.member_name}
                          </td>
                          <td className="py-2.5 px-3 min-w-[180px]">
                            <div className="font-semibold text-slate-900 capitalize">
                              {entry.category.replace('_', ' ')}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {campaignTitle ||
                                entry.special_support_purpose ||
                                (entry.period_month_year ? `Cycle ${entry.period_month_year}` : '') ||
                                (entry.welfare_reason ? getWelfareReasonLabel(entry.welfare_reason) : 'General')}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <div className="text-slate-700 capitalize">
                              {entry.payment_method.replace('_', ' ')}
                            </div>
                            {entry.transaction_ref && (
                              <div className="font-mono text-[11px] text-slate-400">
                                {entry.transaction_ref}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                            {entry.recorded_by}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-extrabold text-slate-900 tabular-nums whitespace-nowrap">
                            {entry.currency} {Number(entry.amount).toLocaleString()}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {/* MODAL 1: LAUNCH / EDIT WELFARE DRIVE & BRANCH QUOTAS */}
      {showCampaignModal && workspaceData && (
        <div
          className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-slate-900/65 backdrop-blur-[1px] p-0 sm:p-4"
          onClick={() => setShowCampaignModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="welfare-campaign-modal-title"
            onClick={e => e.stopPropagation()}
            className="bg-white w-full sm:max-w-2xl rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col"
          >
            <div className="sm:hidden pt-2.5 pb-0.5 flex justify-center shrink-0" aria-hidden="true">
              <div className="w-10 h-1 bg-slate-300 rounded-full" />
            </div>
            <div className="px-4 py-3.5 sm:px-6 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 id="welfare-campaign-modal-title" className="text-base font-black text-slate-900 truncate">
                  {editingCampaign ? 'Update Welfare Drive & Quotas' : 'Launch Welfare Drive / Pledge'}
                </h3>
                <p className="text-xs text-slate-500 truncate">
                  Scope: {getScopeBadgeText(editingCampaign?.scope_type || selectedScope.scope_type)} · {editingCampaign?.scope_name || selectedScope.scope_name}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close drive modal"
                onClick={() => setShowCampaignModal(false)}
                className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 shrink-0 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveCampaign} className="flex flex-col flex-1 min-h-0">
              <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="sm:col-span-2">
                    <label htmlFor="camp-title" className="block text-xs font-bold text-slate-700 mb-1">
                      Drive / Pledge Title *
                    </label>
                    <input
                      id="camp-title"
                      required
                      type="text"
                      value={campTitle}
                      onChange={e => setCampTitle(e.target.value)}
                      placeholder="e.g., Bro. Samuel & Sis. Mariama Wedding Welfare Drive"
                      className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm sm:text-xs outline-none focus:border-slate-900"
                    />
                  </div>

                  <div>
                    <label htmlFor="camp-kind" className="block text-xs font-bold text-slate-700 mb-1">
                      Drive Category
                    </label>
                    <select
                      id="camp-kind"
                      value={campKind}
                      onChange={e => setCampKind(e.target.value as GeneralWelfareCampaignKind)}
                      className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm sm:text-xs font-bold text-slate-800 bg-white"
                    >
                      <option value="welfare_drive">Welfare Support Drive</option>
                      <option value="pledge_drive">Pledge &amp; Assessment Drive</option>
                      <option value="general_contribution">General Contribution</option>
                    </select>
                  </div>

                  {campKind === 'welfare_drive' && (
                    <div>
                      <label htmlFor="camp-reason" className="block text-xs font-bold text-slate-700 mb-1">
                        Welfare Occasion
                      </label>
                      <select
                        id="camp-reason"
                        value={campReason}
                        onChange={e => setCampReason(e.target.value as WelfareReason)}
                        className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm sm:text-xs font-bold text-slate-800 bg-white"
                      >
                        {WELFARE_REASON_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label htmlFor="camp-beneficiary-select" className="block text-xs font-bold text-slate-700 mb-1">
                      Beneficiary Member (Optional)
                    </label>
                    <select
                      id="camp-beneficiary-select"
                      value={campBeneficiaryId}
                      onChange={e => {
                        const id = e.target.value;
                        setCampBeneficiaryId(id);
                        const m = workspaceData.allMembers.find(item => item.id === id);
                        if (m) {
                          setCampBeneficiaryName(`${m.first_name} ${m.last_name}`.trim());
                        }
                      }}
                      className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm sm:text-xs text-slate-800 bg-white"
                    >
                      <option value="">-- Optional / Custom Name --</option>
                      {workspaceData.allMembers.map(m => (
                        <option key={m.id} value={m.id}>
                          {m.first_name} {m.last_name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="camp-beneficiary-name" className="block text-xs font-bold text-slate-700 mb-1">
                      Beneficiary / Project Label
                    </label>
                    <input
                      id="camp-beneficiary-name"
                      type="text"
                      value={campBeneficiaryName}
                      onChange={e => setCampBeneficiaryName(e.target.value)}
                      placeholder="e.g., Bro. Samuel Sesay"
                      className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm sm:text-xs outline-none focus:border-slate-900"
                    />
                  </div>

                  <div>
                    <label htmlFor="camp-expected-member" className="block text-xs font-bold text-slate-700 mb-1">
                      Member Levy / Task Amount ({defaultCurrency})
                    </label>
                    <input
                      id="camp-expected-member"
                      type="number"
                      min={0}
                      value={campExpectedPerMember}
                      onChange={e => setCampExpectedPerMember(e.target.value)}
                      className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm sm:text-xs font-mono tabular-nums"
                    />
                  </div>

                  <div>
                    <label htmlFor="camp-target-total" className="block text-xs font-bold text-slate-700 mb-1">
                      Overall Target Amount ({defaultCurrency})
                    </label>
                    <input
                      id="camp-target-total"
                      type="number"
                      min={0}
                      value={campTargetTotal}
                      onChange={e => setCampTargetTotal(e.target.value)}
                      className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm sm:text-xs font-mono tabular-nums"
                    />
                  </div>

                  <div>
                    <label htmlFor="camp-deadline" className="block text-xs font-bold text-slate-700 mb-1">
                      Deadline
                    </label>
                    <input
                      id="camp-deadline"
                      type="date"
                      value={campDeadline}
                      onChange={e => setCampDeadline(e.target.value)}
                      className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm sm:text-xs"
                    />
                  </div>

                  <div>
                    <label htmlFor="camp-task-scope" className="block text-xs font-bold text-slate-700 mb-1">
                      Member Task Applicability
                    </label>
                    <select
                      id="camp-task-scope"
                      value={campTaskScope}
                      onChange={e => setCampTaskScope(e.target.value as GeneralWelfareTaskTargetScope)}
                      className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm sm:text-xs font-bold text-slate-800 bg-white"
                    >
                      <option value="origin_scope_members">Members in origin scope only</option>
                      <option value="all_assigned_branches">Origin + tasked branch members</option>
                      <option value="pledge_optional">Optional / voluntary pledges</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="camp-description" className="block text-xs font-bold text-slate-700 mb-1">
                      Purpose &amp; Notes
                    </label>
                    <textarea
                      id="camp-description"
                      rows={2}
                      value={campDescription}
                      onChange={e => setCampDescription(e.target.value)}
                      placeholder="Details for members and sister branches..."
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm sm:text-xs outline-none focus:border-slate-900"
                    />
                  </div>
                </div>

                {/* Inter-Branch Quotas ("Cotter") Builder */}
                <div className="border-t border-slate-200 pt-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-extrabold text-slate-800">
                        Assign Sister-Branch Quotas ("Cotter")
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Assign contribution quotas to branches within the district or church.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {workspaceData.sisterBranchesInDistrict.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            addQuotaBranches(
                              workspaceData.sisterBranchesInDistrict.map(b => b.id)
                            )
                          }
                          className="min-h-[38px] sm:min-h-[32px] px-2.5 py-1 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-[11px] cursor-pointer"
                        >
                          + All District Sister Branches
                        </button>
                      )}
                      {availableQuotaTargetBranches.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            addQuotaBranches(availableQuotaTargetBranches.map(b => b.id))
                          }
                          className="min-h-[38px] sm:min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-[11px] cursor-pointer"
                        >
                          + Add Available Branches
                        </button>
                      )}
                    </div>
                  </div>

                  {campQuotas.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                      <label htmlFor="equal-quota-input" className="text-[11px] font-bold text-slate-600">
                        Equal Quota ({defaultCurrency}):
                      </label>
                      <input
                        id="equal-quota-input"
                        type="number"
                        min={0}
                        value={equalQuotaDraft}
                        onChange={e => setEqualQuotaDraft(e.target.value)}
                        className="w-24 min-h-[38px] sm:min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-mono bg-white tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={applyEqualQuotaToAll}
                        className="min-h-[38px] sm:min-h-[32px] px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-bold cursor-pointer"
                      >
                        Apply to Listed Branches
                      </button>
                    </div>
                  )}

                  <div className="space-y-2.5">
                    {campQuotas.map((row, idx) => (
                      <div
                        key={`${row.branch_id}-${idx}`}
                        className="flex flex-col sm:grid sm:grid-cols-12 gap-2 sm:items-center border border-slate-200 rounded-xl p-2.5"
                      >
                        <div className="flex items-center gap-2 sm:contents">
                          <div className="flex-1 min-w-0 sm:col-span-5">
                            <select
                              aria-label={`Quota branch ${idx + 1}`}
                              value={row.branch_id}
                              onChange={e =>
                                setCampQuotas(prev =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, branch_id: e.target.value } : item
                                  )
                                )
                              }
                              className="w-full min-h-[42px] sm:min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-300 text-xs bg-white"
                            >
                              <option value="">Select branch…</option>
                              {availableQuotaTargetBranches.map(b => (
                                <option key={b.id} value={b.id}>
                                  {b.name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <button
                            type="button"
                            aria-label={`Remove quota row ${idx + 1}`}
                            onClick={() =>
                              setCampQuotas(prev => prev.filter((_, i) => i !== idx))
                            }
                            className="sm:hidden min-h-[42px] min-w-[42px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 shrink-0 cursor-pointer"
                          >
                            <X size={15} />
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2 sm:contents">
                          <div className="sm:col-span-3">
                            <input
                              type="number"
                              aria-label={`Quota amount ${idx + 1}`}
                              min={0}
                              value={row.quota_amount}
                              onChange={e =>
                                setCampQuotas(prev =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, quota_amount: e.target.value } : item
                                  )
                                )
                              }
                              placeholder={defaultCurrency}
                              className="w-full min-h-[42px] sm:min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-mono tabular-nums"
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <input
                              type="text"
                              aria-label={`Quota note ${idx + 1}`}
                              value={row.notes}
                              onChange={e =>
                                setCampQuotas(prev =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, notes: e.target.value } : item
                                  )
                                )
                              }
                              placeholder="Optional note"
                              className="w-full min-h-[42px] sm:min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-300 text-xs"
                            />
                          </div>
                        </div>

                        <div className="hidden sm:block sm:col-span-1 text-right">
                          <button
                            type="button"
                            aria-label={`Remove quota row ${idx + 1}`}
                            onClick={() =>
                              setCampQuotas(prev => prev.filter((_, i) => i !== idx))
                            }
                            className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      </div>
                    ))}

                    <button
                      type="button"
                      onClick={() => {
                        const firstAvailable = availableQuotaTargetBranches.find(
                          b => !campQuotas.some(q => q.branch_id === b.id)
                        );
                        setCampQuotas(prev => [
                          ...prev,
                          {
                            branch_id: firstAvailable?.id || '',
                            quota_amount: equalQuotaDraft || '1000',
                            notes: ''
                          }
                        ]);
                      }}
                      className="w-full sm:w-auto min-h-[42px] sm:min-h-[34px] px-3 py-1.5 rounded-xl border border-dashed border-slate-300 text-xs font-bold text-slate-600 hover:text-slate-900 hover:border-slate-400 cursor-pointer"
                    >
                      + Add Branch Quota Row
                    </button>
                  </div>
                </div>
              </div>

              <div className="px-4 py-3 sm:px-6 sm:py-4 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-slate-200 bg-slate-50 grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowCampaignModal(false)}
                  className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCampaign}
                  className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                >
                  {savingCampaign
                    ? 'Saving…'
                    : editingCampaign
                    ? 'Save Drive Changes'
                    : 'Launch Drive & Assign Quotas'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: LOG CONTRIBUTION / BRANCH QUOTA REMITTANCE */}
      {showEntryModal && workspaceData && (
        <div
          className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-slate-900/65 backdrop-blur-[1px] p-0 sm:p-4"
          onClick={() => setShowEntryModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="welfare-entry-modal-title"
            onClick={e => e.stopPropagation()}
            className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col"
          >
            <div className="sm:hidden pt-2.5 pb-0.5 flex justify-center shrink-0" aria-hidden="true">
              <div className="w-10 h-1 bg-slate-300 rounded-full" />
            </div>
            <div className="px-4 py-3.5 sm:px-6 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 id="welfare-entry-modal-title" className="text-base font-black text-slate-900 truncate">
                  Record Welfare Contribution or Quota
                </h3>
                <p className="text-xs text-slate-500">
                  Stamps member digital passbook or settles an assigned branch quota ("cotter").
                </p>
              </div>
              <button
                type="button"
                aria-label="Close entry modal"
                onClick={() => setShowEntryModal(false)}
                className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 shrink-0 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveEntry} className="flex flex-col flex-1 min-h-0">
              <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
                {/* Entry Source Switcher */}
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setEntrySource('member_contribution')}
                    className={`min-h-[42px] sm:min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                      entrySource === 'member_contribution'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Member Contribution
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEntrySource('branch_quota_remittance');
                      if (!entryCampaignId && campaignsWithQuotas[0]) {
                        setEntryCampaignId(campaignsWithQuotas[0].id);
                        setEntryQuotaBranchId(campaignsWithQuotas[0].branch_quotas[0]?.branch_id || '');
                      }
                    }}
                    className={`min-h-[42px] sm:min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                      entrySource === 'branch_quota_remittance'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Branch Quota Remittance
                  </button>
                </div>

                {entrySource === 'branch_quota_remittance' ? (
                  <div className="space-y-3">
                    <div>
                      <label htmlFor="quota-campaign-select" className="block text-xs font-bold text-slate-700 mb-1">
                        Target Welfare Drive *
                      </label>
                      <select
                        id="quota-campaign-select"
                        required
                        value={entryCampaignId}
                        onChange={e => {
                          const id = e.target.value;
                          setEntryCampaignId(id);
                          const camp = workspaceData.allCampaigns.find(c => c.id === id);
                          if (camp && camp.branch_quotas[0]) {
                            setEntryQuotaBranchId(camp.branch_quotas[0].branch_id);
                          }
                        }}
                        className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm sm:text-xs font-bold bg-white"
                      >
                        <option value="">Select drive with branch quotas…</option>
                        {campaignsWithQuotas.map(c => (
                          <option key={c.id} value={c.id}>
                            {c.title} ({c.scope_name})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="quota-branch-select" className="block text-xs font-bold text-slate-700 mb-1">
                        Remitting Branch *
                      </label>
                      <select
                        id="quota-branch-select"
                        required
                        value={entryQuotaBranchId}
                        onChange={e => setEntryQuotaBranchId(e.target.value)}
                        className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm sm:text-xs font-bold bg-white"
                      >
                        <option value="">Select tasked branch…</option>
                        {(
                          workspaceData.allCampaigns.find(c => c.id === entryCampaignId)
                            ?.branch_quotas || []
                        ).map(q => (
                          <option key={q.branch_id} value={q.branch_id}>
                            {q.branch_name} (Quota {defaultCurrency} {q.quota_amount.toLocaleString()})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <label htmlFor="entry-member-select" className="block text-xs font-bold text-slate-700 mb-1">
                        Member *
                      </label>
                      <select
                        id="entry-member-select"
                        required
                        value={entryMemberId}
                        onChange={e => setEntryMemberId(e.target.value)}
                        className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm sm:text-xs font-bold bg-white"
                      >
                        <option value="">Select member…</option>
                        {workspaceData.allMembers.map(m => (
                          <option key={m.id} value={m.id}>
                            {m.first_name} {m.last_name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="entry-category-select" className="block text-xs font-bold text-slate-700 mb-1">
                          Category
                        </label>
                        <select
                          id="entry-category-select"
                          value={entryCategory}
                          onChange={e => setEntryCategory(e.target.value as ContributionCategory)}
                          className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm sm:text-xs font-bold bg-white"
                        >
                          <option value="welfare">Welfare Drive</option>
                          <option value="monthly_dues">Monthly Dues</option>
                          <option value="pledge">Pledge Commitment</option>
                          <option value="special_support">Special Support</option>
                        </select>
                      </div>

                      {entryCategory === 'monthly_dues' ? (
                        <div>
                          <label htmlFor="entry-dues-period" className="block text-xs font-bold text-slate-700 mb-1">
                            Dues Cycle
                          </label>
                          <input
                            id="entry-dues-period"
                            type="month"
                            value={entryDuesPeriod}
                            onChange={e => setEntryDuesPeriod(e.target.value)}
                            className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm sm:text-xs"
                          />
                        </div>
                      ) : (
                        <div>
                          <label htmlFor="entry-campaign-select" className="block text-xs font-bold text-slate-700 mb-1">
                            Linked Drive (Optional)
                          </label>
                          <select
                            id="entry-campaign-select"
                            value={entryCampaignId}
                            onChange={e => setEntryCampaignId(e.target.value)}
                            className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm sm:text-xs bg-white"
                          >
                            <option value="">-- Direct / Unlinked --</option>
                            {[...workspaceData.campaignsInScope, ...workspaceData.incomingQuotaCampaigns].map(
                              c => (
                                <option key={c.id} value={c.id}>
                                  {c.title}
                                </option>
                              )
                            )}
                          </select>
                        </div>
                      )}
                    </div>

                    {entryCategory === 'welfare' && (
                      <div>
                        <label htmlFor="entry-welfare-reason" className="block text-xs font-bold text-slate-700 mb-1">
                          Welfare Reason
                        </label>
                        <select
                          id="entry-welfare-reason"
                          value={entryReason}
                          onChange={e => setEntryReason(e.target.value as WelfareReason)}
                          className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm sm:text-xs bg-white"
                        >
                          {WELFARE_REASON_OPTIONS.map(opt => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {(entryCategory === 'pledge' || entryCategory === 'special_support') && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className={entryCategory === 'pledge' ? '' : 'sm:col-span-2'}>
                          <label htmlFor="entry-purpose" className="block text-xs font-bold text-slate-700 mb-1">
                            {entryCategory === 'pledge' ? 'Pledge Purpose *' : 'Support Purpose'}
                          </label>
                          <input
                            id="entry-purpose"
                            type="text"
                            value={entryPurpose}
                            onChange={e => setEntryPurpose(e.target.value)}
                            placeholder="e.g., District Harvest Pledge"
                            className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm sm:text-xs"
                          />
                        </div>

                        {entryCategory === 'pledge' && (
                          <div>
                            <label htmlFor="entry-pledged-target" className="block text-xs font-bold text-slate-700 mb-1">
                              Total Pledged Target ({defaultCurrency})
                            </label>
                            <input
                              id="entry-pledged-target"
                              type="number"
                              min={0}
                              value={entryPledgedAmount}
                              onChange={e => setEntryPledgedAmount(e.target.value)}
                              placeholder="Optional total pledge"
                              className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm sm:text-xs font-mono tabular-nums"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="entry-amount" className="block text-xs font-bold text-slate-700 mb-1">
                      Amount Paid ({defaultCurrency}) *
                    </label>
                    <input
                      id="entry-amount"
                      required
                      type="number"
                      min={1}
                      step="0.01"
                      value={entryAmount}
                      onChange={e => setEntryAmount(e.target.value)}
                      className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm sm:text-xs font-mono font-bold tabular-nums"
                    />
                  </div>

                  <div>
                    <label htmlFor="entry-method" className="block text-xs font-bold text-slate-700 mb-1">
                      Payment Channel
                    </label>
                    <select
                      id="entry-method"
                      value={entryMethod}
                      onChange={e =>
                        setEntryMethod(
                          e.target.value as 'cash' | 'mobile_money' | 'bank_transfer' | 'card'
                        )
                      }
                      className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm sm:text-xs font-bold bg-white"
                    >
                      <option value="cash">Cash</option>
                      <option value="mobile_money">Mobile Money</option>
                      <option value="bank_transfer">Bank Transfer</option>
                      <option value="card">Card</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="entry-ref" className="block text-xs font-bold text-slate-700 mb-1">
                    Transaction / Receipt / Transfer Ref (Optional)
                  </label>
                  <input
                    id="entry-ref"
                    type="text"
                    value={entryRef}
                    onChange={e => setEntryRef(e.target.value)}
                    placeholder="e.g., MM-2026-0091 or TRF-104"
                    className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm sm:text-xs font-mono"
                  />
                </div>

                <div>
                  <label htmlFor="entry-notes" className="block text-xs font-bold text-slate-700 mb-1">
                    Notes (Optional)
                  </label>
                  <input
                    id="entry-notes"
                    type="text"
                    value={entryNotes}
                    onChange={e => setEntryNotes(e.target.value)}
                    placeholder="Additional verification notes..."
                    className="w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm sm:text-xs"
                  />
                </div>
              </div>

              <div className="px-4 py-3 sm:px-6 sm:py-4 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-slate-200 bg-slate-50 grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowEntryModal(false)}
                  className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEntry}
                  className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                >
                  {savingEntry ? 'Recording…' : 'Stamp & Record Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: FULL MEMBER PASSBOOK INSPECTOR */}
      {activePassbookDetail && (
        <MemberWelfarePassbookModal
          detail={activePassbookDetail}
          churchName={`FaithConnect · ${churchProfile.name}`}
          onClose={() => setActivePassbookDetail(null)}
          onRecordContribution={
            canManageWelfare
              ? member =>
                  openEntryModal({
                    source: 'member_contribution',
                    memberId: member.id
                  })
              : undefined
          }
        />
      )}
    </div>
  );
};
