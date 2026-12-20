import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CreditCard,
  Download,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ShieldCheck,
  RefreshCw,
  ArrowRight
} from 'lucide-react';
import { supabase } from './supabaseClient';
import { getChurchProfile } from './churchProfileService';
import { getGivingConfig } from './givingConfig';
import { resolveMemberMinistryStatus } from './ministryMemberService';
import {
  buildPassbookCsv,
  DEPT_WELFARE_UPDATED_EVENT,
  getPassbooksForMember,
  loadMemberMinistryWelfareData,
  type MemberPassbookDetail
} from './welfareContributionService';
import {
  fetchGeneralWelfareRawRecords,
  GENERAL_WELFARE_UPDATED_EVENT,
  getAllGeneralPassbooksForMember
} from './generalWelfareService';
import { MemberWelfarePassbookModal } from './MemberWelfarePassbookModal';
import type {
  ChurchBranch,
  District,
  GeneralWelfareCampaign,
  GeneralWelfarePassbookEntry,
  MemberContribution,
  Ministry,
  MinistryMember,
  Profile,
  WelfareCampaignDrive
} from './types';

export interface MemberWelfarePassbookPortalPageProps {
  profile: Profile | null;
}

type PassbookScopeFilter = 'all' | 'general' | 'ministry';

interface UnifiedPassbookCardItem {
  key: string;
  group: 'general' | 'ministry';
  scopeLabel: string;
  detail: MemberPassbookDetail;
  openObligationsCount: number;
  pledgeBalance: number;
}

export const MemberWelfarePassbookPortalPage: React.FC<MemberWelfarePassbookPortalPageProps> = ({
  profile
}) => {
  const [ministries, setMinistries] = useState<Ministry[]>([]);
  const [memberships, setMemberships] = useState<MinistryMember[]>([]);
  const [ministryCampaigns, setMinistryCampaigns] = useState<WelfareCampaignDrive[]>([]);
  const [ministryContributions, setMinistryContributions] = useState<MemberContribution[]>([]);
  const [branches, setBranches] = useState<ChurchBranch[]>([]);
  const [districts, setDistricts] = useState<District[]>([]);
  const [generalCampaigns, setGeneralCampaigns] = useState<GeneralWelfareCampaign[]>([]);
  const [generalEntries, setGeneralEntries] = useState<GeneralWelfarePassbookEntry[]>([]);
  const [scopeFilter, setScopeFilter] = useState<PassbookScopeFilter>('all');
  const [loading, setLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);
  const [activeDetail, setActiveDetail] = useState<MemberPassbookDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const churchProfile = getChurchProfile();
  const givingConfig = getGivingConfig();
  const currency = givingConfig.currency_code || 'SLE';

  const loadPassbookSources = useCallback(async () => {
    if (!profile) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [minRes, memRes, generalRaw] = await Promise.all([
        supabase.from('ministries').select('*'),
        supabase.from('ministry_members').select('*'),
        fetchGeneralWelfareRawRecords()
      ]);
      if (minRes.error) throw minRes.error;
      if (memRes.error) throw memRes.error;
      if (generalRaw.error) throw new Error(generalRaw.error.message);

      const loadedMinistries = (minRes.data || []) as Ministry[];
      const activeMemberships = ((memRes.data || []) as MinistryMember[]).filter(m => m.status !== 'inactive');
      const canonicalMinistries: Array<{ id: string; name: string }> = [];
      loadedMinistries.forEach(ministry => {
        const status = resolveMemberMinistryStatus({
          ministry,
          profile,
          activeMemberships
        });
        if (status && ministry.id) {
          canonicalMinistries.push({ id: ministry.id, name: ministry.name });
        }
      });

      const minWelfareRes = await loadMemberMinistryWelfareData(profile.id, canonicalMinistries);
      if (minWelfareRes.error) throw new Error(minWelfareRes.error.message);

      setMinistries(loadedMinistries);
      setMemberships(activeMemberships);
      setMinistryCampaigns(minWelfareRes.campaigns);
      setMinistryContributions(minWelfareRes.contributions);
      setBranches(generalRaw.branches);
      setDistricts(generalRaw.districts);
      setGeneralCampaigns(generalRaw.campaigns);
      setGeneralEntries(generalRaw.entries);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load welfare passbooks.');
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    void loadPassbookSources();
  }, [loadPassbookSources]);

  useEffect(() => {
    const handleRefresh = () => {
      void loadPassbookSources();
      setRefreshTick(prev => prev + 1);
    };
    window.addEventListener(DEPT_WELFARE_UPDATED_EVENT, handleRefresh);
    window.addEventListener(GENERAL_WELFARE_UPDATED_EVENT, handleRefresh);
    return () => {
      window.removeEventListener(DEPT_WELFARE_UPDATED_EVENT, handleRefresh);
      window.removeEventListener(GENERAL_WELFARE_UPDATED_EVENT, handleRefresh);
    };
  }, [loadPassbookSources]);

  const memberMinistries = useMemo(() => {
    if (!profile) return [] as Array<{ id: string; name: string }>;
    const seen = new Set<string>();
    const list: Array<{ id: string; name: string }> = [];

    ministries.forEach(ministry => {
      const status = resolveMemberMinistryStatus({
        ministry,
        profile,
        activeMemberships: memberships
      });
      if (status && ministry.id && !seen.has(ministry.id)) {
        seen.add(ministry.id);
        list.push({ id: ministry.id, name: ministry.name });
      }
    });

    return list;
  }, [memberships, ministries, profile]);

  const generalPassbooks = useMemo<UnifiedPassbookCardItem[]>(() => {
    if (!profile) return [];
    const bundles = getAllGeneralPassbooksForMember(
      profile,
      branches,
      districts,
      generalCampaigns,
      generalEntries,
      {
        churchName: churchProfile.name || 'General Church',
        currency
      }
    );

    return bundles.map(bundle => ({
      key: `general:${bundle.scopeType}:${bundle.scopeId || 'church'}`,
      group: 'general',
      scopeLabel: bundle.scopeLabel,
      detail: bundle.detail,
      openObligationsCount: bundle.openObligationsCount,
      pledgeBalance: bundle.pledgeBalance
    }));
  }, [branches, churchProfile.name, currency, districts, generalCampaigns, generalEntries, profile]);

  const ministryPassbooks = useMemo<UnifiedPassbookCardItem[]>(() => {
    if (!profile) return [];
    const fullName = `${profile.first_name} ${profile.last_name}`.trim() || profile.email;
    return getPassbooksForMember(
      {
        id: profile.id,
        name: fullName,
        ministries: memberMinistries
      },
      ministryContributions,
      ministryCampaigns,
      { currency }
    ).map(detail => ({
      key: `ministry:${detail.card.scope_id || detail.card.department_name}`,
      group: 'ministry',
      scopeLabel: 'Ministry / Department',
      detail,
      openObligationsCount: detail.reciprocity.outstanding_drives.length,
      pledgeBalance: 0
    }));
  }, [currency, memberMinistries, ministryCampaigns, ministryContributions, profile, refreshTick]);

  const allPassbooks = useMemo(
    () => [...generalPassbooks, ...ministryPassbooks],
    [generalPassbooks, ministryPassbooks]
  );

  const visiblePassbooks = useMemo(() => {
    if (scopeFilter === 'general') return generalPassbooks;
    if (scopeFilter === 'ministry') return ministryPassbooks;
    return allPassbooks;
  }, [allPassbooks, generalPassbooks, ministryPassbooks, scopeFilter]);

  const summary = useMemo(() => {
    const totalContributed = visiblePassbooks.reduce(
      (sum, item) =>
        sum +
        item.detail.card.total_welfare_paid +
        item.detail.card.total_dues_paid +
        item.detail.card.total_support_paid +
        (item.detail.card.total_pledge_paid || 0),
      0
    );
    const totalDues = visiblePassbooks.reduce(
      (sum, item) => sum + item.detail.card.total_dues_paid,
      0
    );
    const goodStandingCount = visiblePassbooks.filter(
      item => item.detail.card.status === 'Good Standing'
    ).length;
    const openTasksCount = visiblePassbooks.reduce(
      (sum, item) => sum + item.openObligationsCount,
      0
    );
    const totalPledgeBalance = visiblePassbooks.reduce(
      (sum, item) => sum + item.pledgeBalance,
      0
    );

    return {
      count: visiblePassbooks.length,
      totalContributed,
      totalDues,
      goodStandingCount,
      openTasksCount,
      totalPledgeBalance
    };
  }, [visiblePassbooks]);

  const handleDownloadCsv = (detail: MemberPassbookDetail) => {
    const csv = buildPassbookCsv(detail);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `welfare-passbook-${detail.card.card_number.toLowerCase()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-sm text-slate-500">
        Loading your digital welfare passbooks…
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-lg sm:text-xl font-black text-slate-900 flex items-center gap-2 text-balance">
            <CreditCard size={20} className="text-indigo-600 shrink-0" />
            <span>My Digital Welfare Passbooks</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1 leading-relaxed">
            Stamped welfare drives, monthly dues, pledges, and reciprocity standing across your church, district, branch, and ministries.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => {
              void loadPassbookSources();
              setRefreshTick(prev => prev + 1);
            }}
            aria-label="Refresh welfare passbooks"
            title="Refresh welfare passbooks"
            className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <RefreshCw size={15} />
          </button>
          <Link
            to="/portal/giving"
            className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <span>Give Online</span>
            <ArrowRight size={14} />
          </Link>
        </div>
      </div>

      {/* Scope Segmented Filter */}
      <div className="w-full overflow-x-auto no-scrollbar">
        <div
          role="tablist"
          aria-label="Passbook scope filter"
          className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200 min-w-full sm:min-w-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={scopeFilter === 'all'}
            onClick={() => setScopeFilter('all')}
            className={`min-h-[40px] sm:min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              scopeFilter === 'all'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All Passbooks ({allPassbooks.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scopeFilter === 'general'}
            onClick={() => setScopeFilter('general')}
            className={`min-h-[40px] sm:min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              scopeFilter === 'general'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Church, District &amp; Branch ({generalPassbooks.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scopeFilter === 'ministry'}
            onClick={() => setScopeFilter('ministry')}
            className={`min-h-[40px] sm:min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              scopeFilter === 'ministry'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Ministries &amp; Teams ({ministryPassbooks.length})
          </button>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs font-semibold text-slate-500">Active Passbooks</div>
          <div className="text-base sm:text-xl lg:text-2xl font-black text-slate-900 mt-1 tabular-nums">
            {summary.count}
          </div>
          <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 tabular-nums">
            {summary.goodStandingCount} in good standing
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs font-semibold text-slate-500">Total Contributed</div>
          <div className="text-base sm:text-xl lg:text-2xl font-black text-slate-900 mt-1 font-mono tabular-nums truncate">
            {currency} {summary.totalContributed.toLocaleString()}
          </div>
          <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5">Welfare, dues, support &amp; pledges</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs font-semibold text-slate-500">Monthly Dues Recorded</div>
          <div className="text-base sm:text-xl lg:text-2xl font-black text-emerald-700 mt-1 font-mono tabular-nums truncate">
            {currency} {summary.totalDues.toLocaleString()}
          </div>
          <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5">Cumulative dues ledger</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs font-semibold text-slate-500">Open Drives &amp; Pledges</div>
          <div className="text-base sm:text-xl lg:text-2xl font-black text-indigo-700 mt-1 tabular-nums">
            {summary.openTasksCount}
          </div>
          <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 tabular-nums truncate">
            {summary.totalPledgeBalance > 0
              ? `${currency} ${summary.totalPledgeBalance.toLocaleString()} pledge balance`
              : 'No unpaid pledge balance'}
          </div>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-sm">
          {error}
        </div>
      )}

      {visiblePassbooks.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
          <h3 className="text-base font-extrabold text-slate-900">
            {scopeFilter === 'ministry'
              ? 'No Ministry Passbooks Active Yet'
              : 'No Welfare Passbooks Active Yet'}
          </h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            {scopeFilter === 'ministry'
              ? 'Your ministry passbook activates once you join a church ministry or department team.'
              : 'Your digital welfare passbooks track general church, district, branch, and ministry contributions.'}
          </p>
          {scopeFilter === 'ministry' && (
            <Link
              to="/portal/ministries"
              className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs inline-flex items-center gap-1.5"
            >
              <span>Browse Ministries &amp; Teams</span>
              <ArrowRight size={14} />
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {visiblePassbooks.map(item => {
            const { detail, scopeLabel, group, openObligationsCount, pledgeBalance } = item;
            const { card, entries, reciprocity, duesMatrix } = detail;
            const paidMonths = duesMatrix.filter(c => c.status === 'paid').length;
            const showPledgeBucket = card.total_pledge_paid !== undefined;

            return (
              <article
                key={item.key}
                className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4 min-w-0"
              >
                <div className="space-y-4">
                  {/* Top Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-indigo-700">
                        {scopeLabel}
                      </div>
                      <h3 className="text-base font-extrabold text-slate-900 truncate mt-0.5">
                        {card.department_name}
                      </h3>
                      <div className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                        {card.card_number} · {card.verification_code}
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 text-xs font-bold shrink-0 whitespace-nowrap ${
                        card.status === 'Good Standing'
                          ? 'text-emerald-700'
                          : card.status === 'Restricted Standing'
                          ? 'text-rose-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {card.status === 'Good Standing' ? (
                        <CheckCircle2 size={14} />
                      ) : card.status === 'Restricted Standing' ? (
                        <AlertTriangle size={14} />
                      ) : (
                        <Clock size={14} />
                      )}
                      <span>{card.status}</span>
                    </span>
                  </div>

                  {/* Contribution Ledger Buckets */}
                  <div
                    className={`grid ${
                      showPledgeBucket ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'
                    } gap-3 py-3 border-t border-b border-slate-100`}
                  >
                    <div>
                      <div className="text-xs text-slate-500">Welfare</div>
                      <div className="font-mono text-sm font-black text-slate-900 mt-0.5 tabular-nums">
                        {currency} {card.total_welfare_paid.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Monthly Dues</div>
                      <div className="font-mono text-sm font-black text-emerald-700 mt-0.5 tabular-nums">
                        {currency} {card.total_dues_paid.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Support</div>
                      <div className="font-mono text-sm font-black text-indigo-700 mt-0.5 tabular-nums">
                        {currency} {card.total_support_paid.toLocaleString()}
                      </div>
                    </div>
                    {showPledgeBucket && (
                      <div>
                        <div className="text-xs text-slate-500">Pledges</div>
                        <div className="font-mono text-sm font-black text-amber-700 mt-0.5 tabular-nums">
                          {currency} {(card.total_pledge_paid || 0).toLocaleString()}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Compact 12-Month Dues Strip */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-700">
                        Monthly Dues ({duesMatrix[0]?.monthKey.slice(0, 4)})
                      </span>
                      <span className="text-slate-500 tabular-nums">{paidMonths} / 12 paid</span>
                    </div>
                    <div className="grid grid-cols-12 gap-1">
                      {duesMatrix.map(cell => (
                        <div
                          key={cell.monthKey}
                          title={`${cell.label}: ${cell.status} (${currency} ${cell.paidAmount})`}
                          className={`py-1 rounded text-[10px] font-bold text-center tabular-nums ${
                            cell.status === 'paid'
                              ? 'bg-emerald-100 text-emerald-800'
                              : cell.status === 'partial'
                              ? 'bg-amber-100 text-amber-800'
                              : cell.status === 'pending'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-slate-100 text-slate-400'
                          }`}
                        >
                          {cell.label[0]}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Reciprocity & Open Tasks Note */}
                  <div className="text-xs text-slate-600 flex items-start gap-2">
                    <ShieldCheck size={14} className="text-indigo-600 shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-slate-800">{reciprocity.standing_label}</strong> ·{' '}
                      {entries.length} stamped {entries.length === 1 ? 'entry' : 'entries'}
                      {openObligationsCount > 0 && ` · ${openObligationsCount} open drive(s)`}
                      {group === 'general' && pledgeBalance > 0 &&
                        ` · ${currency} ${pledgeBalance.toLocaleString()} pledge balance`}
                    </span>
                  </div>
                </div>

                {/* Card Footer Actions */}
                <div className="pt-3 border-t border-slate-100 grid grid-cols-2 sm:flex sm:items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => handleDownloadCsv(detail)}
                    className="min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Download size={14} /> CSV Statement
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveDetail(detail)}
                    className="sm:ml-auto min-h-[44px] sm:min-h-[40px] px-3.5 sm:px-4 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <ExternalLink size={14} /> Open Passbook
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {activeDetail && (
        <MemberWelfarePassbookModal
          detail={activeDetail}
          churchName={`FaithConnect · ${churchProfile.name}`}
          onClose={() => setActiveDetail(null)}
        />
      )}
    </div>
  );
};
