import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Inbox,
  Lock,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Trash2,
  UserCheck
} from 'lucide-react';
import { supabase } from './supabaseClient';
import { supabaseDataClient, supabaseMemberIntegrationEnabled } from './supabaseIntegration';
import { getMembers } from './memberService';
import {
  buildContactInquiriesCsv,
  CONTACT_INQUIRIES_UPDATED_EVENT,
  CONTACT_INQUIRY_CATEGORIES,
  CONTACT_INQUIRY_CATEGORY_META,
  CONTACT_INQUIRY_STATUS_META,
  deletePublicContactInquiry,
  isConfidentialPastoralCategory,
  listPublicContactInquiries,
  updatePublicContactInquiry
} from './contactInquiryService';
import type {
  ChurchBranch,
  ContactInquiryCategory,
  ContactInquiryStatus,
  Profile,
  PublicContactInquiry
} from './types';

interface ContactInquiriesAdminTabProps {
  profile: Profile | null;
  canUpdate?: boolean;
  canDelete?: boolean;
  canViewConfidentialPastoral?: boolean;
  refreshTrigger?: number;
  onRefreshingChange?: (refreshing: boolean) => void;
}

const STATUS_DOT_CLASSES: Record<ContactInquiryStatus, string> = {
  new: 'bg-rose-600',
  in_progress: 'bg-amber-500',
  responded: 'bg-emerald-600',
  archived: 'bg-slate-400'
};

function formatInquiryDate(iso: string | null | undefined, withTime = false): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {})
  });
}

export const ContactInquiriesAdminTab: React.FC<ContactInquiriesAdminTabProps> = ({
  profile,
  canUpdate = true,
  canDelete = false,
  canViewConfidentialPastoral = false,
  refreshTrigger = 0,
  onRefreshingChange
}) => {
  const [inquiries, setInquiries] = useState<PublicContactInquiry[]>([]);
  const [branches, setBranches] = useState<ChurchBranch[]>([]);
  const [staffProfiles, setStaffProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ContactInquiryStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ContactInquiryCategory>('all');
  const [branchFilter, setBranchFilter] = useState<string>('all');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);

  const [draftAssigneeId, setDraftAssigneeId] = useState<string>('');
  const [draftNotes, setDraftNotes] = useState<string>('');
  const [draftResponseSummary, setDraftResponseSummary] = useState<string>('');
  const [savingFollowUp, setSavingFollowUp] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedEmail, setCopiedEmail] = useState(false);

  const loadWorkspaceData = async (silent = false) => {
    if (silent) {
      setRefreshing(true);
      onRefreshingChange?.(true);
    } else {
      setLoading(true);
    }
    setErrorMessage(null);

    try {
      const readClient = supabaseMemberIntegrationEnabled && supabaseDataClient ? supabaseDataClient : supabase;
      const [rows, branchesRes, membersRes] = await Promise.all([
        listPublicContactInquiries(),
        readClient.from('church_branches').select('id, name, city, district_id').order('name', { ascending: true }),
        getMembers().catch(() => [] as Profile[])
      ]);

      setInquiries(rows);
      if (Array.isArray(branchesRes.data)) {
        setBranches(branchesRes.data as ChurchBranch[]);
      }
      setStaffProfiles(
        (membersRes || []).filter(m => m.record_status !== 'archived' && m.membership_status !== 'archived')
      );

      setSelectedId(prev => {
        if (prev && rows.some(item => item.id === prev)) return prev;
        return rows[0]?.id || null;
      });
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to load contact enquiries.');
    } finally {
      setLoading(false);
      setRefreshing(false);
      onRefreshingChange?.(false);
    }
  };

  useEffect(() => {
    void loadWorkspaceData(false);
  }, []);

  useEffect(() => {
    if (refreshTrigger > 0) {
      void loadWorkspaceData(true);
    }
  }, [refreshTrigger]);

  useEffect(() => {
    const handleSync = () => {
      void loadWorkspaceData(true);
    };
    window.addEventListener(CONTACT_INQUIRIES_UPDATED_EVENT, handleSync);
    return () => window.removeEventListener(CONTACT_INQUIRIES_UPDATED_EVENT, handleSync);
  }, []);

  const counts = useMemo(() => {
    let newCount = 0;
    let inProgressCount = 0;
    let respondedCount = 0;
    let archivedCount = 0;
    for (const row of inquiries) {
      if (row.status === 'new') newCount += 1;
      else if (row.status === 'in_progress') inProgressCount += 1;
      else if (row.status === 'responded') respondedCount += 1;
      else if (row.status === 'archived') archivedCount += 1;
    }
    return {
      all: inquiries.length,
      new: newCount,
      in_progress: inProgressCount,
      responded: respondedCount,
      archived: archivedCount
    };
  }, [inquiries]);

  const filteredInquiries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return inquiries.filter(item => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (branchFilter === 'central' && item.branch_id) return false;
      if (branchFilter !== 'all' && branchFilter !== 'central' && item.branch_id !== branchFilter) return false;
      if (!q) return true;
      const hay = [
        item.reference_code,
        item.full_name,
        item.email,
        item.phone || '',
        item.subject || '',
        item.message,
        item.branch_name || 'Central Church Office'
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [inquiries, searchQuery, statusFilter, categoryFilter, branchFilter]);

  const activeInquiry = useMemo(() => {
    if (!filteredInquiries.length) return null;
    return filteredInquiries.find(item => item.id === selectedId) || filteredInquiries[0];
  }, [filteredInquiries, selectedId]);

  useEffect(() => {
    if (!activeInquiry) {
      setDraftAssigneeId('');
      setDraftNotes('');
      setDraftResponseSummary('');
      return;
    }
    setDraftAssigneeId(activeInquiry.assigned_to_profile_id || '');
    setDraftNotes(activeInquiry.staff_notes || '');
    setDraftResponseSummary(activeInquiry.response_summary || '');
    setConfirmDeleteId(null);
    setCopiedEmail(false);
  }, [activeInquiry?.id, activeInquiry?.updated_at]);

  const showToast = (msg: string) => {
    setFeedbackBanner(msg);
    window.setTimeout(() => {
      setFeedbackBanner(current => (current === msg ? null : current));
    }, 3500);
  };

  const applyInquiryUpdate = async (
    inquiryId: string,
    payload: {
      status?: ContactInquiryStatus;
      assignedToProfileId?: string | null;
      clearAssignee?: boolean;
      staffNotes?: string | null;
      responseSummary?: string | null;
    },
    successLabel: string
  ) => {
    if (!canUpdate || savingFollowUp) return;
    setSavingFollowUp(true);
    setErrorMessage(null);
    try {
      const updated = await updatePublicContactInquiry({
        inquiryId,
        ...payload
      });
      setInquiries(prev => prev.map(row => (row.id === updated.id ? updated : row)));
      showToast(successLabel);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not save changes to this enquiry.');
    } finally {
      setSavingFollowUp(false);
    }
  };

  const handleSaveFollowUp = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!activeInquiry) return;
    await applyInquiryUpdate(
      activeInquiry.id,
      {
        assignedToProfileId: draftAssigneeId || null,
        clearAssignee: !draftAssigneeId,
        staffNotes: draftNotes,
        responseSummary: draftResponseSummary
      },
      'Follow-up details saved.'
    );
  };

  const handleDelete = async (inquiryId: string) => {
    if (!canDelete || deletingId) return;
    setDeletingId(inquiryId);
    setErrorMessage(null);
    try {
      const removed = await deletePublicContactInquiry(inquiryId);
      if (removed) {
        const nextList = inquiries.filter(row => row.id !== inquiryId);
        setInquiries(nextList);
        setSelectedId(nextList[0]?.id || null);
        setMobileDetailOpen(false);
        setConfirmDeleteId(null);
        showToast('Contact enquiry removed.');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not delete contact enquiry.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportCsv = () => {
    const csv = buildContactInquiriesCsv(filteredInquiries);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `church-contact-enquiries-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(`Exported ${filteredInquiries.length} contact ${filteredInquiries.length === 1 ? 'enquiry' : 'enquiries'} to CSV.`);
  };

  const handleCopyEmail = async (email: string) => {
    try {
      await navigator.clipboard.writeText(email);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 2000);
    } catch {
      showToast(`Email: ${email}`);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Summary Strip */}
      <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 p-4 sm:p-6 shadow-xs space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">
              Public Contact &amp; Pastoral Enquiries
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Review messages submitted from the public Contact page, assign follow-up, and log office responses.
            </p>
            {!canViewConfidentialPastoral && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200/80 rounded-lg px-2.5 py-1.5 mt-2 inline-flex items-center gap-1.5">
                <Lock size={13} className="shrink-0" />
                <span>Confidential Prayer Request and Pastoral Care enquiries are hidden and visible only to authorized pastoral stewards.</span>
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredInquiries.length === 0}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Download size={15} />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => void loadWorkspaceData(true)}
              disabled={refreshing}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={15} className={refreshing ? 'animate-spin text-indigo-600' : ''} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Clean compact metrics strip (zero static pills) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100">
          <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">New</div>
            <div className="text-xl sm:text-2xl font-black text-rose-700 tabular-nums mt-0.5">{counts.new}</div>
          </div>
          <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">In Progress</div>
            <div className="text-xl sm:text-2xl font-black text-amber-700 tabular-nums mt-0.5">{counts.in_progress}</div>
          </div>
          <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Responded</div>
            <div className="text-xl sm:text-2xl font-black text-emerald-700 tabular-nums mt-0.5">{counts.responded}</div>
          </div>
          <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Total Enquiries</div>
            <div className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums mt-0.5">{counts.all}</div>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter enquiries by status">
            {(
              [
                { key: 'all', label: 'All', count: counts.all },
                { key: 'new', label: 'New', count: counts.new },
                { key: 'in_progress', label: 'In Progress', count: counts.in_progress },
                { key: 'responded', label: 'Responded', count: counts.responded },
                { key: 'archived', label: 'Archived', count: counts.archived }
              ] as const
            ).map(tab => {
              const active = statusFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(tab.key)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className={`tabular-nums text-[11px] ${active ? 'text-indigo-100' : 'text-slate-500'}`}>
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 xl:min-w-[560px]">
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search name, email, ref..."
                aria-label="Search contact enquiries"
                className="w-full min-h-[40px] pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:bg-white focus:border-indigo-500"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={e => setCategoryFilter(e.target.value as 'all' | ContactInquiryCategory)}
              aria-label="Filter by topic"
              className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:bg-white focus:border-indigo-500"
            >
              <option value="all">All Topics</option>
              {CONTACT_INQUIRY_CATEGORIES.map(key => (
                <option key={key} value={key}>
                  {CONTACT_INQUIRY_CATEGORY_META[key].label}
                </option>
              ))}
            </select>

            <select
              value={branchFilter}
              onChange={e => setBranchFilter(e.target.value)}
              aria-label="Filter by campus or office"
              className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:bg-white focus:border-indigo-500"
            >
              <option value="all">All Campuses &amp; Office</option>
              <option value="central">Central Church Office</option>
              {branches.map(branch => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {errorMessage && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold" role="alert">
            {errorMessage}
          </div>
        )}
        {feedbackBanner && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2" role="status">
            <CheckCircle2 size={15} className="shrink-0" />
            <span>{feedbackBanner}</span>
          </div>
        )}
      </div>

      {/* Master-Detail Inbox Workspace */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
          Loading contact enquiries...
        </div>
      ) : filteredInquiries.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
          <Inbox size={28} className="mx-auto text-slate-400" />
          <h3 className="text-base font-black text-slate-900">No matching contact enquiries</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {inquiries.length === 0
              ? 'Public visitors can message the church anytime from the Contact Us page without signing in.'
              : 'Adjust your search query or clear the status, topic, or campus filters.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Queue */}
          <div
            className={`lg:col-span-5 bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs ${
              mobileDetailOpen ? 'hidden lg:block' : 'block'
            }`}
          >
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between text-xs font-bold text-slate-500">
              <span>Enquiry Inbox</span>
              <span className="tabular-nums">{filteredInquiries.length} shown</span>
            </div>
            <div className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
              {filteredInquiries.map(item => {
                const isSelected = activeInquiry?.id === item.id;
                const statusMeta = CONTACT_INQUIRY_STATUS_META[item.status];
                const catMeta = CONTACT_INQUIRY_CATEGORY_META[item.category];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(item.id);
                      setMobileDetailOpen(true);
                    }}
                    className={`w-full text-left p-4 transition-colors cursor-pointer block ${
                      isSelected ? 'bg-indigo-50/75' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-black text-slate-900 truncate">{item.full_name}</div>
                        <div className="text-[11px] font-semibold text-slate-500 truncate mt-0.5">
                          <span className="tabular-nums">{item.reference_code}</span>
                          <span className="mx-1.5">·</span>
                          <span>{catMeta?.label || item.category}</span>
                        </div>
                      </div>
                      <span className={`inline-flex items-center gap-1.5 text-[11px] font-bold shrink-0 ${statusMeta.tone}`}>
                        <span className={`w-2 h-2 rounded-xs ${STATUS_DOT_CLASSES[item.status]}`} aria-hidden="true" />
                        <span>{statusMeta.label}</span>
                      </span>
                    </div>

                    {item.subject && (
                      <div className="text-xs font-bold text-slate-800 truncate mt-2">
                        {item.subject}
                      </div>
                    )}
                    <p className="text-xs text-slate-600 line-clamp-2 mt-1 leading-relaxed">
                      {item.message}
                    </p>

                    <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-slate-500 font-medium">
                      <span className="truncate flex items-center gap-1.5">
                        <span className="truncate">{item.branch_name || 'Central Church Office'}</span>
                        {(item.confidentiality_tier === 'pastoral_confidential' || isConfidentialPastoralCategory(item.category)) && (
                          <span className="inline-flex items-center gap-1 text-amber-800 font-bold shrink-0">
                            <Lock size={11} aria-hidden="true" />
                            <span>Pastoral Confidential</span>
                          </span>
                        )}
                      </span>
                      <time className="tabular-nums shrink-0">{formatInquiryDate(item.created_at)}</time>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Detail & Interaction Panel */}
          {activeInquiry && (
            <div
              className={`lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-xs space-y-5 ${
                mobileDetailOpen ? 'block' : 'hidden lg:block'
              }`}
            >
              <button
                type="button"
                onClick={() => setMobileDetailOpen(false)}
                className="lg:hidden min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft size={14} />
                <span>Back to Enquiries</span>
              </button>

              {/* Detail Header */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-100">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-500">
                    <span className="tabular-nums text-indigo-700">{activeInquiry.reference_code}</span>
                    <span aria-hidden="true">·</span>
                    <span>{CONTACT_INQUIRY_CATEGORY_META[activeInquiry.category]?.label || activeInquiry.category}</span>
                    {(activeInquiry.confidentiality_tier === 'pastoral_confidential' ||
                      isConfidentialPastoralCategory(activeInquiry.category)) && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-amber-800">
                          <Lock size={12} aria-hidden="true" />
                          <span>Pastoral Confidential</span>
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className={CONTACT_INQUIRY_STATUS_META[activeInquiry.status].tone}>
                      {CONTACT_INQUIRY_STATUS_META[activeInquiry.status].label}
                    </span>
                  </div>
                  <h3 className="text-lg sm:text-xl font-black text-slate-900 break-words">
                    {activeInquiry.subject || CONTACT_INQUIRY_CATEGORY_META[activeInquiry.category]?.label || 'Visitor Enquiry'}
                  </h3>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 pt-1">
                    <span className="font-bold text-slate-800">{activeInquiry.full_name}</span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin size={13} className="text-slate-400 shrink-0" />
                      <span>{activeInquiry.branch_name || 'Central Church Office'}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Clock size={13} className="text-slate-400 shrink-0" />
                      <span>{formatInquiryDate(activeInquiry.created_at, true)}</span>
                    </span>
                  </div>
                </div>

                {/* Direct Visitor Reply Links */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <a
                    href={`mailto:${activeInquiry.email}?subject=${encodeURIComponent(
                      `Re: [${activeInquiry.reference_code}] ${activeInquiry.subject || 'Your enquiry to Faith Healing Bible Church'}`
                    )}`}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Mail size={14} />
                    <span>Reply by Email</span>
                  </a>
                  {activeInquiry.phone && (
                    <a
                      href={`tel:${activeInquiry.phone.replace(/\s+/g, '')}`}
                      className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <Phone size={14} />
                      <span>Call</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleCopyEmail(activeInquiry.email)}
                    className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedEmail ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                    <span>{copiedEmail ? 'Copied' : 'Copy Email'}</span>
                  </button>
                </div>
              </div>

              {/* Visitor Contact Line */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200/80 rounded-xl p-3.5">
                <div className="min-w-0">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">Email</span>
                  <span className="font-semibold text-slate-900 break-all">{activeInquiry.email}</span>
                </div>
                <div className="min-w-0">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">Phone</span>
                  <span className="font-semibold text-slate-900 tabular-nums">{activeInquiry.phone || 'Not provided'}</span>
                </div>
              </div>

              {/* Visitor Message */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  <MessageSquare size={14} />
                  <span>Message</span>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800 leading-relaxed whitespace-pre-wrap break-words">
                  {activeInquiry.message}
                </div>
              </div>

              {/* Status Workflow Buttons */}
              {canUpdate && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {activeInquiry.status !== 'in_progress' && (
                      <button
                        type="button"
                        disabled={savingFollowUp}
                        onClick={() =>
                          void applyInquiryUpdate(
                            activeInquiry.id,
                            {
                              status: 'in_progress',
                              assignedToProfileId: draftAssigneeId || profile?.id || null
                            },
                            'Marked as In Progress.'
                          )
                        }
                        className="min-h-[38px] px-3 py-1.5 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        <Clock size={14} />
                        <span>Mark In Progress</span>
                      </button>
                    )}
                    {activeInquiry.status !== 'responded' && (
                      <button
                        type="button"
                        disabled={savingFollowUp}
                        onClick={() =>
                          void applyInquiryUpdate(
                            activeInquiry.id,
                            {
                              status: 'responded',
                              responseSummary: draftResponseSummary || 'Followed up directly with visitor.'
                            },
                            'Marked as Responded.'
                          )
                        }
                        className="min-h-[38px] px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 size={14} />
                        <span>Mark Responded</span>
                      </button>
                    )}
                    {activeInquiry.status !== 'archived' ? (
                      <button
                        type="button"
                        disabled={savingFollowUp}
                        onClick={() =>
                          void applyInquiryUpdate(
                            activeInquiry.id,
                            { status: 'archived' },
                            'Enquiry archived.'
                          )
                        }
                        className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        <Archive size={14} />
                        <span>Archive</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={savingFollowUp}
                        onClick={() =>
                          void applyInquiryUpdate(
                            activeInquiry.id,
                            { status: 'new' },
                            'Enquiry reopened as New.'
                          )
                        }
                        className="min-h-[38px] px-3 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw size={14} />
                        <span>Reopen</span>
                      </button>
                    )}
                  </div>

                  {canDelete && (
                    <div className="flex items-center gap-2 shrink-0">
                      {confirmDeleteId === activeInquiry.id ? (
                        <>
                          <button
                            type="button"
                            disabled={deletingId === activeInquiry.id}
                            onClick={() => void handleDelete(activeInquiry.id)}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            {deletingId === activeInquiry.id ? 'Deleting...' : 'Confirm Delete'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-600 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(activeInquiry.id)}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Trash2 size={14} />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Assignment & Internal Follow-up Notes Form */}
              <form onSubmit={handleSaveFollowUp} className="space-y-4 pt-4 border-t border-slate-100">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      <span className="inline-flex items-center gap-1.5">
                        <UserCheck size={14} className="text-slate-400" />
                        <span>Assigned Pastor / Staff</span>
                      </span>
                    </label>
                    <select
                      value={draftAssigneeId}
                      disabled={!canUpdate}
                      onChange={e => setDraftAssigneeId(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:bg-white focus:border-indigo-500 disabled:opacity-60"
                    >
                      <option value="">Unassigned</option>
                      {staffProfiles.map(member => (
                        <option key={member.id} value={member.id}>
                          {`${member.first_name || ''} ${member.last_name || ''}`.trim() || member.email}
                        </option>
                      ))}
                    </select>
                    {(activeInquiry.confidentiality_tier === 'pastoral_confidential' ||
                      isConfidentialPastoralCategory(activeInquiry.category)) && (
                      <p className="text-[11px] text-amber-800 mt-1">
                        Only active pastoral stewards authorized for confidential prayer requests can be assigned.
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Response Record
                    </label>
                    <div className="min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600 flex items-center">
                      {activeInquiry.responded_at ? (
                        <span>
                          Responded {formatInquiryDate(activeInquiry.responded_at, true)}
                          {activeInquiry.responded_by_name ? ` by ${activeInquiry.responded_by_name}` : ''}
                        </span>
                      ) : (
                        <span>Awaiting recorded response</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Internal Pastoral / Office Notes
                    </label>
                    <textarea
                      rows={3}
                      maxLength={2000}
                      disabled={!canUpdate}
                      value={draftNotes}
                      onChange={e => setDraftNotes(e.target.value)}
                      placeholder="Private team notes, prayer team handoff, or call log..."
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:bg-white focus:border-indigo-500 disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Summary of Reply Sent
                    </label>
                    <textarea
                      rows={3}
                      maxLength={2000}
                      disabled={!canUpdate}
                      value={draftResponseSummary}
                      onChange={e => setDraftResponseSummary(e.target.value)}
                      placeholder="Record what was communicated to the visitor..."
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:bg-white focus:border-indigo-500 disabled:opacity-60"
                    />
                  </div>
                </div>

                {canUpdate && (
                  <div className="flex items-center justify-end">
                    <button
                      type="submit"
                      disabled={savingFollowUp}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <Save size={14} />
                      <span>{savingFollowUp ? 'Saving...' : 'Save Follow-up'}</span>
                    </button>
                  </div>
                )}
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
