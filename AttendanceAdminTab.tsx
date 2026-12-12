import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileEdit,
  History,
  Lock,
  Plus,
  Search,
  Unlock,
  UserCheck,
  Users,
  X
} from 'lucide-react';
import { supabase } from './supabaseClient';
import { resolveMemberDataClient } from './supabaseIntegration';
import { getMembersPage } from './memberService';
import { loadActorGovernanceScope, type ActorGovernanceScope } from './governanceScopeService';
import {
  closeAttendanceSession,
  correctMemberAttendance,
  createAttendanceSession,
  getAttendanceAuditHistory,
  getAttendanceRecords,
  getAttendanceSessions,
  recordMemberAttendance,
  reopenAttendanceSession,
  type AttendanceAuditEntry,
  type AttendanceRecord,
  type AttendanceSession,
  type AttendanceSessionType,
  type AttendanceStatus
} from './attendanceService';
import type { ChurchBranch, ChurchEvent, Profile } from './types';

export interface AttendanceAdminTabProps {
  profile: Profile;
  refreshTrigger?: number;
  onRefreshingChange?: (refreshing: boolean) => void;
}

const SESSION_TYPE_LABELS: Record<string, string> = {
  service: 'Worship Service',
  event: 'Church Event',
  midweek: 'Midweek Service',
  prayer: 'Prayer Meeting',
  cell: 'Cell Group',
  ministry: 'Ministry Rehearsal / Team',
  outreach: 'Community Outreach',
  conference: 'Conference / Retreat',
  other: 'Other Gathering'
};

const SESSION_TYPE_OPTIONS: Array<{ value: AttendanceSessionType; label: string }> = [
  { value: 'service', label: 'Worship Service' },
  { value: 'event', label: 'Church Event' },
  { value: 'midweek', label: 'Midweek Service' },
  { value: 'prayer', label: 'Prayer Meeting' },
  { value: 'cell', label: 'Cell Group' },
  { value: 'ministry', label: 'Ministry Rehearsal / Team' },
  { value: 'outreach', label: 'Community Outreach' },
  { value: 'conference', label: 'Conference / Retreat' },
  { value: 'other', label: 'Other Gathering' }
];

const STATUS_META: Record<
  AttendanceStatus,
  { label: string; badgeClass: string; activeBtnClass: string }
> = {
  present: {
    label: 'Present',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    activeBtnClass: 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
  },
  late: {
    label: 'Late',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    activeBtnClass: 'bg-amber-500 text-white border-amber-500 shadow-xs'
  },
  excused: {
    label: 'Excused',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    activeBtnClass: 'bg-sky-600 text-white border-sky-600 shadow-xs'
  },
  absent: {
    label: 'Absent',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    activeBtnClass: 'bg-rose-600 text-white border-rose-600 shadow-xs'
  }
};

const AUDIT_ACTION_META: Record<string, { label: string; className: string }> = {
  'attendance.session_created': {
    label: 'Session Opened',
    className: 'bg-indigo-50 text-indigo-700 border-indigo-200'
  },
  'attendance.session_closed': {
    label: 'Session Closed',
    className: 'bg-slate-100 text-slate-700 border-slate-300'
  },
  'attendance.session_reopened': {
    label: 'Session Reopened',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200'
  },
  'attendance.recorded': {
    label: 'Recorded',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200'
  },
  'attendance.updated': {
    label: 'Updated',
    className: 'bg-sky-50 text-sky-700 border-sky-200'
  },
  'attendance.corrected': {
    label: 'Audited Correction',
    className: 'bg-amber-50 text-amber-800 border-amber-200'
  },
  'event.self_check_in': {
    label: 'Self Check-In',
    className: 'bg-violet-50 text-violet-700 border-violet-200'
  }
};

function todayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const AttendanceAdminTab: React.FC<AttendanceAdminTabProps> = ({
  profile,
  refreshTrigger = 0,
  onRefreshingChange
}) => {
  const [branches, setBranches] = useState<ChurchBranch[]>([]);
  const [events, setEvents] = useState<ChurchEvent[]>([]);
  const [actorScope, setActorScope] = useState<ActorGovernanceScope | null>(null);
  const [sessions, setSessions] = useState<AttendanceSession[]>([]);
  const [selectedBranchFilter, setSelectedBranchFilter] = useState<string>('all');
  const [sessionTypeFilter, setSessionTypeFilter] = useState<string>('all');
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);

  const [branchMembers, setBranchMembers] = useState<Profile[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [auditEntries, setAuditEntries] = useState<AttendanceAuditEntry[]>([]);
  const [showAuditHistory, setShowAuditHistory] = useState(true);

  const [memberSearch, setMemberSearch] = useState('');
  const [memberStatusFilter, setMemberStatusFilter] = useState<'all' | 'unmarked' | AttendanceStatus>('all');

  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [mutatingMemberId, setMutatingMemberId] = useState<string | null>(null);
  const [sessionLifecycleBusy, setSessionLifecycleBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createBranchId, setCreateBranchId] = useState('');
  const [createEventId, setCreateEventId] = useState('');
  const [createTitle, setCreateTitle] = useState('');
  const [createDate, setCreateDate] = useState(todayIsoDate);
  const [createType, setCreateType] = useState<AttendanceSessionType>('service');
  const [createNotes, setCreateNotes] = useState('');
  const [creatingSession, setCreatingSession] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [correctionTarget, setCorrectionTarget] = useState<{
    member: Profile;
    currentStatus: AttendanceStatus | null;
  } | null>(null);
  const [correctionStatus, setCorrectionStatus] = useState<AttendanceStatus>('present');
  const [correctionReason, setCorrectionReason] = useState('');
  const [correcting, setCorrecting] = useState(false);
  const [correctionError, setCorrectionError] = useState<string | null>(null);

  const onRefreshingChangeRef = useRef(onRefreshingChange);
  onRefreshingChangeRef.current = onRefreshingChange;

  const canManageBranch = useCallback(
    (branchId: string | null | undefined): boolean => {
      if (!branchId) return false;
      if (!actorScope) return false;
      return actorScope.canAccessBranch(branchId, { permissionKey: 'manage_attendance' });
    },
    [actorScope]
  );

  const canViewBranch = useCallback(
    (branchId: string | null | undefined): boolean => {
      if (!branchId) return false;
      if (!actorScope) return false;
      return (
        actorScope.canAccessBranch(branchId, { permissionKey: 'manage_attendance' }) ||
        actorScope.canAccessBranch(branchId, { permissionKey: 'view_attendance' }) ||
        actorScope.canAccessBranch(branchId, { permissionKey: 'view_audit_logs' })
      );
    },
    [actorScope]
  );

  const manageableBranches = useMemo(
    () => branches.filter(branch => canManageBranch(branch.id)),
    [branches, canManageBranch]
  );

  const viewableBranches = useMemo(
    () => branches.filter(branch => canViewBranch(branch.id)),
    [branches, canViewBranch]
  );

  const branchNameById = useMemo(
    () => new Map(branches.map(branch => [branch.id, branch.name])),
    [branches]
  );

  const eventById = useMemo(
    () => new Map(events.map(event => [event.id, event])),
    [events]
  );

  const loadWorkspaceData = useCallback(
    async (isRefresh = false, preferredSessionId?: string | null) => {
      if (isRefresh) {
        onRefreshingChangeRef.current?.(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const client: any = resolveMemberDataClient(supabase);
        const [branchesRes, eventsRes, allSessions] = await Promise.all([
          client.from('church_branches').select('*').order('name', { ascending: true }),
          client.from('events').select('*').order('start_time', { ascending: false }),
          getAttendanceSessions()
        ]);
        if (branchesRes.error) throw new Error(branchesRes.error.message);
        if (eventsRes.error) throw new Error(eventsRes.error.message);

        const loadedBranches = (branchesRes.data || []) as ChurchBranch[];
        const resolvedScope = await loadActorGovernanceScope(profile, loadedBranches);
        const loadedEvents = ((eventsRes.data || []) as ChurchEvent[]).filter(
          item => item.status !== 'cancelled'
        );

        const scopedSessions = allSessions.filter(session =>
          resolvedScope.canAccessBranch(session.branch_id, { permissionKey: 'manage_attendance' }) ||
          resolvedScope.canAccessBranch(session.branch_id, { permissionKey: 'view_attendance' }) ||
          resolvedScope.canAccessBranch(session.branch_id, { permissionKey: 'view_audit_logs' })
        );

        setBranches(loadedBranches);
        setActorScope(resolvedScope);
        setEvents(loadedEvents);
        setSessions(scopedSessions);

        setSelectedSessionId(prev => {
          const targetId = preferredSessionId ?? prev;
          if (targetId && scopedSessions.some(item => item.id === targetId)) {
            return targetId;
          }
          return scopedSessions[0]?.id ?? null;
        });

        setCreateBranchId(prev => {
          if (prev && resolvedScope.canAccessBranch(prev, { permissionKey: 'manage_attendance' })) {
            return prev;
          }
          const firstManageable = loadedBranches.find(branch =>
            resolvedScope.canAccessBranch(branch.id, { permissionKey: 'manage_attendance' })
          );
          return firstManageable?.id || '';
        });
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Unable to load attendance sessions.');
      } finally {
        if (isRefresh) {
          onRefreshingChangeRef.current?.(false);
        } else {
          setLoading(false);
        }
      }
    },
    [profile]
  );

  useEffect(() => {
    void loadWorkspaceData(false);
  }, [loadWorkspaceData]);

  useEffect(() => {
    if (refreshTrigger > 0) {
      void loadWorkspaceData(true);
    }
  }, [refreshTrigger, loadWorkspaceData]);

  const filteredSessions = useMemo(() => {
    return sessions.filter(session => {
      if (selectedBranchFilter !== 'all' && session.branch_id !== selectedBranchFilter) {
        return false;
      }
      if (sessionTypeFilter !== 'all' && session.session_type !== sessionTypeFilter) {
        return false;
      }
      return true;
    });
  }, [sessions, selectedBranchFilter, sessionTypeFilter]);

  useEffect(() => {
    if (!filteredSessions.length) {
      if (selectedSessionId !== null) setSelectedSessionId(null);
      return;
    }
    if (!selectedSessionId || !filteredSessions.some(session => session.id === selectedSessionId)) {
      setSelectedSessionId(filteredSessions[0].id);
    }
  }, [filteredSessions, selectedSessionId]);

  const selectedSession = useMemo(
    () => filteredSessions.find(session => session.id === selectedSessionId) || null,
    [filteredSessions, selectedSessionId]
  );

  const loadSessionDetails = useCallback(async (session: AttendanceSession | null) => {
    if (!session) {
      setBranchMembers([]);
      setRecords([]);
      setAuditEntries([]);
      return;
    }
    setDetailLoading(true);
    setError(null);
    try {
      const fetchAllBranchMembers = async () => {
        const items: Profile[] = [];
        let offset = 0;
        const limit = 100;
        while (true) {
          const page = await getMembersPage({
            branch_id: session.branch_id,
            membership_status: 'active',
            show_archived: false,
            limit,
            offset
          });
          items.push(...page.items);
          if (items.length >= page.totalCount || page.items.length < limit || offset >= 400) {
            break;
          }
          offset += limit;
        }
        return items;
      };

      const [membersList, sessionRecords, sessionAudit] = await Promise.all([
        fetchAllBranchMembers(),
        getAttendanceRecords(session.id),
        getAttendanceAuditHistory({ sessionId: session.id, limit: 50 }).catch(() => [])
      ]);

      setBranchMembers(membersList);
      setRecords(sessionRecords);
      setAuditEntries(sessionAudit);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load attendance roster and records.');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSessionDetails(selectedSession);
  }, [selectedSession, loadSessionDetails]);

  const recordByMemberId = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    records.forEach(record => map.set(record.member_id, record));
    return map;
  }, [records]);

  const statusCounts = useMemo(() => {
    const counts: Record<AttendanceStatus, number> = {
      present: 0,
      late: 0,
      excused: 0,
      absent: 0
    };
    records.forEach(record => {
      if (record.attendance_status in counts) {
        counts[record.attendance_status] += 1;
      }
    });
    return counts;
  }, [records]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return branchMembers.filter(member => {
      const existing = recordByMemberId.get(member.id);
      const status = existing?.attendance_status ?? null;
      if (memberStatusFilter === 'unmarked' && status !== null) return false;
      if (memberStatusFilter !== 'all' && memberStatusFilter !== 'unmarked' && status !== memberStatusFilter) {
        return false;
      }
      if (!q) return true;
      const fullName = `${member.first_name || ''} ${member.last_name || ''}`.toLowerCase();
      return fullName.includes(q) || (member.email || '').toLowerCase().includes(q);
    });
  }, [branchMembers, memberSearch, memberStatusFilter, recordByMemberId]);

  const linkableEventsForCreateBranch = useMemo(() => {
    if (!createBranchId) return [];
    const targetBranch = branches.find(b => b.id === createBranchId);
    return events.filter(event => {
      if (event.branch_id) return event.branch_id === createBranchId;
      if (event.district_id) return Boolean(targetBranch?.district_id && event.district_id === targetBranch.district_id);
      return true;
    });
  }, [branches, createBranchId, events]);

  const openCreateSessionModal = () => {
    const defaultBranchId =
      selectedBranchFilter !== 'all' && canManageBranch(selectedBranchFilter)
        ? selectedBranchFilter
        : manageableBranches[0]?.id || '';
    setCreateBranchId(defaultBranchId);
    setCreateEventId('');
    setCreateTitle('');
    setCreateDate(todayIsoDate());
    setCreateType('service');
    setCreateNotes('');
    setCreateError(null);
    setShowCreateModal(true);
  };

  const handleCreateEventChange = (eventId: string) => {
    setCreateEventId(eventId);
    if (!eventId) return;
    const chosen = events.find(item => item.id === eventId);
    if (chosen) {
      setCreateTitle(chosen.title);
      if (chosen.start_time) {
        setCreateDate(String(chosen.start_time).slice(0, 10));
      }
      setCreateType('event');
    }
  };

  const handleCreateSessionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setCreatingSession(true);
    try {
      const created = await createAttendanceSession({
        branchId: createBranchId,
        eventId: createEventId || null,
        title: createTitle,
        sessionDate: createDate,
        sessionType: createType,
        notes: createNotes || null
      });
      setShowCreateModal(false);
      setNotice(`Session "${created.title}" ready for attendance tracking.`);
      if (selectedBranchFilter !== 'all' && selectedBranchFilter !== created.branch_id) {
        setSelectedBranchFilter(created.branch_id);
      }
      if (sessionTypeFilter !== 'all' && sessionTypeFilter !== created.session_type) {
        setSessionTypeFilter('all');
      }
      await loadWorkspaceData(true, created.id);
    } catch (cause) {
      setCreateError(cause instanceof Error ? cause.message : 'Unable to create attendance session.');
    } finally {
      setCreatingSession(false);
    }
  };

  const handleQuickRecord = async (member: Profile, status: AttendanceStatus) => {
    if (!selectedSession) return;
    setError(null);
    setNotice(null);
    setMutatingMemberId(member.id);
    try {
      const saved = await recordMemberAttendance({
        sessionId: selectedSession.id,
        memberId: member.id,
        status
      });
      setRecords(prev => {
        const exists = prev.some(item => item.id === saved.id || item.member_id === member.id);
        return exists
          ? prev.map(item => (item.member_id === member.id || item.id === saved.id ? saved : item))
          : [...prev, saved];
      });
      const updatedAudit = await getAttendanceAuditHistory({ sessionId: selectedSession.id, limit: 50 }).catch(() => null);
      if (updatedAudit) setAuditEntries(updatedAudit);
      setNotice(`Marked ${member.first_name} ${member.last_name} as ${STATUS_META[status].label}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to record attendance.');
    } finally {
      setMutatingMemberId(null);
    }
  };

  const openCorrectionModal = (member: Profile) => {
    const existing = recordByMemberId.get(member.id);
    const currentStatus = existing?.attendance_status ?? null;
    const defaultStatus: AttendanceStatus =
      currentStatus === 'present' ? 'late' : 'present';
    setCorrectionTarget({ member, currentStatus });
    setCorrectionStatus(defaultStatus);
    setCorrectionReason('');
    setCorrectionError(null);
  };

  const handleCorrectionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSession || !correctionTarget) return;
    setCorrectionError(null);
    setCorrecting(true);
    try {
      const saved = await correctMemberAttendance({
        sessionId: selectedSession.id,
        memberId: correctionTarget.member.id,
        status: correctionStatus,
        reason: correctionReason
      });
      setRecords(prev => {
        const exists = prev.some(
          item => item.id === saved.id || item.member_id === correctionTarget.member.id
        );
        return exists
          ? prev.map(item =>
              item.member_id === correctionTarget.member.id || item.id === saved.id ? saved : item
            )
          : [...prev, saved];
      });
      const updatedAudit = await getAttendanceAuditHistory({ sessionId: selectedSession.id, limit: 50 }).catch(() => null);
      if (updatedAudit) setAuditEntries(updatedAudit);
      setNotice(
        `Applied audited correction for ${correctionTarget.member.first_name} ${correctionTarget.member.last_name} (${STATUS_META[correctionStatus].label}).`
      );
      setCorrectionTarget(null);
    } catch (cause) {
      setCorrectionError(cause instanceof Error ? cause.message : 'Unable to save attendance correction.');
    } finally {
      setCorrecting(false);
    }
  };

  const handleToggleSessionStatus = async () => {
    if (!selectedSession) return;
    setError(null);
    setNotice(null);
    setSessionLifecycleBusy(true);
    try {
      const isClosed = (selectedSession.status || 'open') === 'closed';
      const updated = isClosed
        ? await reopenAttendanceSession(selectedSession.id)
        : await closeAttendanceSession(selectedSession.id);
      setSessions(prev => prev.map(item => (item.id === updated.id ? updated : item)));
      const updatedAudit = await getAttendanceAuditHistory({ sessionId: updated.id, limit: 50 }).catch(() => null);
      if (updatedAudit) setAuditEntries(updatedAudit);
      setNotice(
        isClosed
          ? `Session "${updated.title}" has been reopened for roll taking.`
          : `Session "${updated.title}" has been closed. Changes now require audited corrections.`
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to update session status.');
    } finally {
      setSessionLifecycleBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-slate-500 font-medium">
        Loading branch attendance sessions and roll workspaces…
      </div>
    );
  }

  const canManageSelected = selectedSession ? canManageBranch(selectedSession.branch_id) : false;
  const selectedSessionStatus = selectedSession?.status || 'open';
  const linkedEvent = selectedSession?.event_id ? eventById.get(selectedSession.event_id) : null;

  return (
    <div className="space-y-4 sm:space-y-6 min-w-0 w-full">
      {/* Top Action & Scope Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-xs">
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2">
            <UserCheck size={20} className="text-indigo-600 shrink-0" />
            <span>Congregation &amp; Event Attendance</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Create branch-scoped service or event sessions, track attendance status, lock completed rolls, and review audited corrections.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 shrink-0">
          <select
            aria-label="Filter sessions by branch"
            value={selectedBranchFilter}
            onChange={e => setSelectedBranchFilter(e.target.value)}
            className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
          >
            <option value="all">All Permitted Branches ({viewableBranches.length})</option>
            {viewableBranches.map(branch => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter sessions by type"
            value={sessionTypeFilter}
            onChange={e => setSessionTypeFilter(e.target.value)}
            className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
          >
            <option value="all">All Session Types</option>
            {SESSION_TYPE_OPTIONS.map(option => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>

          {manageableBranches.length > 0 && (
            <button
              type="button"
              onClick={openCreateSessionModal}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-sm cursor-pointer transition-colors whitespace-nowrap"
            >
              <Plus size={16} />
              <span>New Session</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm font-semibold flex items-start gap-2.5">
          <AlertCircle size={18} className="text-rose-600 shrink-0 mt-0.5" />
          <span className="flex-1">{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss error" className="text-rose-500 hover:text-rose-700 cursor-pointer">
            <X size={16} />
          </button>
        </div>
      )}

      {notice && (
        <div role="status" className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm font-semibold flex items-start gap-2.5">
          <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" />
          <span className="flex-1">{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notice" className="text-emerald-600 hover:text-emerald-800 cursor-pointer">
            <X size={16} />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
        {/* Session Directory Panel */}
        <section aria-label="Attendance sessions" className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="p-3.5 sm:p-4 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
            <div className="flex items-center gap-2 min-w-0">
              <ClipboardCheck size={16} className="text-indigo-600 shrink-0" />
              <h3 className="text-sm font-extrabold text-slate-900 truncate">Attendance Sessions</h3>
            </div>
            <span className="px-2 py-0.5 rounded-md bg-slate-200/80 text-slate-700 text-[11px] font-bold tabular-nums shrink-0">
              {filteredSessions.length}
            </span>
          </div>

          {filteredSessions.length === 0 ? (
            <div className="p-6 text-center space-y-3">
              <CalendarIcon size={28} className="mx-auto text-slate-300" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-700">No attendance sessions found</p>
                <p className="text-xs text-slate-500">
                  {manageableBranches.length > 0
                    ? 'Create an attendance session for a Sunday service or linked calendar event.'
                    : 'No attendance sessions are visible in your current scope.'}
                </p>
              </div>
              {manageableBranches.length > 0 && (
                <button
                  type="button"
                  onClick={openCreateSessionModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Create First Session</span>
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
              {filteredSessions.map(session => {
                const isSelected = session.id === selectedSession?.id;
                const isClosed = (session.status || 'open') === 'closed';
                const bName = branchNameById.get(session.branch_id) || 'Branch';
                return (
                  <button
                    key={session.id}
                    type="button"
                    onClick={() => {
                      setSelectedSessionId(session.id);
                      setNotice(null);
                    }}
                    className={`w-full text-left p-3.5 sm:p-4 transition-colors cursor-pointer block ${
                      isSelected ? 'bg-indigo-50/80 border-l-4 border-l-indigo-600' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-extrabold text-sm text-slate-900 line-clamp-2">
                        {session.title}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border shrink-0 ${
                          isClosed
                            ? 'bg-slate-100 text-slate-700 border-slate-300'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {isClosed ? 'Closed' : 'Open'}
                      </span>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 font-medium">
                      <span className="tabular-nums font-semibold text-slate-700">{session.session_date}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{bName}</span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold">
                        {SESSION_TYPE_LABELS[session.session_type] || session.session_type}
                      </span>
                      {session.event_id && (
                        <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
                          Linked Event
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Active Session Roll & Audit Workspace */}
        <section aria-label="Selected attendance session workspace" className="lg:col-span-8 space-y-4 min-w-0">
          {!selectedSession ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-12 text-center space-y-3">
              <Users size={36} className="mx-auto text-slate-300" />
              <h3 className="text-base font-extrabold text-slate-800">Select an attendance session</h3>
              <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
                Choose a session from the list or create a new gathering roll to record member presence, late arrivals, excused absences, and audited corrections.
              </p>
            </div>
          ) : (
            <>
              {/* Session Header Card */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg sm:text-xl font-black text-slate-900 break-words">
                        {selectedSession.title}
                      </h3>
                      <span
                        className={`px-2.5 py-0.5 rounded-md text-xs font-bold border ${
                          selectedSessionStatus === 'closed'
                            ? 'bg-slate-100 text-slate-700 border-slate-300'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {selectedSessionStatus === 'closed' ? 'Closed Session' : 'Open Session'}
                      </span>
                    </div>

                    <div className="text-xs sm:text-sm text-slate-500 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="font-semibold text-slate-700 tabular-nums">{selectedSession.session_date}</span>
                      <span aria-hidden="true">·</span>
                      <span>{branchNameById.get(selectedSession.branch_id) || 'Branch'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{SESSION_TYPE_LABELS[selectedSession.session_type] || selectedSession.session_type}</span>
                      {linkedEvent && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-indigo-700">Event: {linkedEvent.title}</span>
                        </>
                      )}
                    </div>

                    {selectedSession.notes && (
                      <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 mt-2">
                        {selectedSession.notes}
                      </p>
                    )}
                  </div>

                  {canManageSelected && (
                    <button
                      type="button"
                      onClick={handleToggleSessionStatus}
                      disabled={sessionLifecycleBusy}
                      className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-2 border shrink-0 cursor-pointer disabled:opacity-50 transition-colors ${
                        selectedSessionStatus === 'closed'
                          ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300'
                      }`}
                    >
                      {selectedSessionStatus === 'closed' ? (
                        <>
                          <Unlock size={15} />
                          <span>Reopen Session</span>
                        </>
                      ) : (
                        <>
                          <Lock size={15} />
                          <span>Close Session</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {!canManageSelected && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                    Read-only view: your active role assignment grants attendance viewing for this branch without edit rights.
                  </div>
                )}

                {canManageSelected && selectedSessionStatus === 'closed' && (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-2">
                    <Lock size={15} className="text-slate-500 shrink-0" />
                    <span>
                      This session is locked. Quick recording is disabled; use <strong>Correct</strong> on any member row to record an audited change with a reason.
                    </span>
                  </div>
                )}

                {/* Summary KPI Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
                  <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
                    <span className="text-[11px] font-bold text-emerald-700 uppercase block">Present</span>
                    <span className="text-xl font-black text-emerald-900 tabular-nums">{statusCounts.present}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80">
                    <span className="text-[11px] font-bold text-amber-700 uppercase block">Late</span>
                    <span className="text-xl font-black text-amber-900 tabular-nums">{statusCounts.late}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-200/80">
                    <span className="text-[11px] font-bold text-sky-700 uppercase block">Excused</span>
                    <span className="text-xl font-black text-sky-900 tabular-nums">{statusCounts.excused}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200/80">
                    <span className="text-[11px] font-bold text-rose-700 uppercase block">Absent</span>
                    <span className="text-xl font-black text-rose-900 tabular-nums">{statusCounts.absent}</span>
                  </div>
                </div>
              </div>

              {/* Member Roster Roll Taking */}
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
                <div className="p-3.5 sm:p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <label className="relative block flex-1 min-w-0">
                    <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="search"
                      value={memberSearch}
                      onChange={e => setMemberSearch(e.target.value)}
                      placeholder="Search branch members by name or email…"
                      className="w-full min-h-[40px] pl-9 pr-8 py-1.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    {memberSearch && (
                      <button
                        type="button"
                        onClick={() => setMemberSearch('')}
                        aria-label="Clear member search"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </label>

                  <select
                    aria-label="Filter roster by attendance status"
                    value={memberStatusFilter}
                    onChange={e => setMemberStatusFilter(e.target.value as 'all' | 'unmarked' | AttendanceStatus)}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    <option value="all">All Branch Members ({branchMembers.length})</option>
                    <option value="unmarked">Unmarked Only</option>
                    <option value="present">Present ({statusCounts.present})</option>
                    <option value="late">Late ({statusCounts.late})</option>
                    <option value="excused">Excused ({statusCounts.excused})</option>
                    <option value="absent">Absent ({statusCounts.absent})</option>
                  </select>
                </div>

                {detailLoading ? (
                  <div className="p-8 text-center text-sm text-slate-500">Loading branch roster and records…</div>
                ) : filteredMembers.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    No active branch members match the current search or filter.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {filteredMembers.map(member => {
                      const existing = recordByMemberId.get(member.id);
                      const currentStatus = existing?.attendance_status ?? null;
                      const isBusy = mutatingMemberId === member.id;
                      const fullName = `${member.first_name || ''} ${member.last_name || ''}`.trim() || 'Member';
                      const initials = `${(member.first_name || '?').charAt(0)}${(member.last_name || '').charAt(0)}`.toUpperCase();

                      return (
                        <div
                          key={member.id}
                          data-testid={`attendance-member-row-${member.id}`}
                          className="p-3.5 sm:px-5 sm:py-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-700 font-black text-xs flex items-center justify-center shrink-0">
                              {initials}
                            </div>
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-sm text-slate-900 truncate">{fullName}</span>
                                {currentStatus ? (
                                  <span
                                    className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${STATUS_META[currentStatus].badgeClass}`}
                                  >
                                    {STATUS_META[currentStatus].label}
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-500 border border-slate-200">
                                    Unmarked
                                  </span>
                                )}
                              </div>
                              {member.email && (
                                <p className="text-xs text-slate-500 truncate">{member.email}</p>
                              )}
                              {existing?.correction_reason && (
                                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 mt-1">
                                  Correction note: {existing.correction_reason}
                                </p>
                              )}
                            </div>
                          </div>

                          {canManageSelected && (
                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              {selectedSessionStatus === 'open' &&
                                (['present', 'late', 'excused', 'absent'] as AttendanceStatus[]).map(status => {
                                  const isActive = currentStatus === status;
                                  return (
                                    <button
                                      key={status}
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => void handleQuickRecord(member, status)}
                                      aria-pressed={isActive}
                                      className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50 ${
                                        isActive
                                          ? STATUS_META[status].activeBtnClass
                                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                      }`}
                                    >
                                      {STATUS_META[status].label}
                                    </button>
                                  );
                                })}

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => openCorrectionModal(member)}
                                className="min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-bold border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 flex items-center gap-1 cursor-pointer disabled:opacity-50 transition-colors"
                              >
                                <FileEdit size={13} />
                                <span>Correct</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Scoped Attendance Audit History */}
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
                <button
                  type="button"
                  onClick={() => setShowAuditHistory(prev => !prev)}
                  className="w-full p-3.5 sm:p-4 flex items-center justify-between gap-2 bg-slate-50/70 hover:bg-slate-100/70 transition-colors cursor-pointer text-left"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <History size={16} className="text-indigo-600 shrink-0" />
                    <h4 className="text-sm font-extrabold text-slate-900">
                      Session Audit History ({auditEntries.length})
                    </h4>
                  </div>
                  <span className="text-xs font-bold text-indigo-600">
                    {showAuditHistory ? 'Hide' : 'Show'}
                  </span>
                </button>

                {showAuditHistory && (
                  <div className="divide-y divide-slate-100">
                    {auditEntries.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        No audit entries recorded for this session yet.
                      </div>
                    ) : (
                      auditEntries.map(entry => {
                        const meta = AUDIT_ACTION_META[entry.action] || {
                          label: entry.action,
                          className: 'bg-slate-100 text-slate-700 border-slate-200'
                        };
                        const d = entry.details || {};
                        const memberLabel = d.member_name ? String(d.member_name) : null;
                        const transitionLabel =
                          d.new_status
                            ? d.previous_status
                              ? `${d.previous_status} → ${d.new_status}`
                              : String(d.new_status)
                            : null;
                        return (
                          <div key={entry.id} className="p-3.5 sm:px-5 sm:py-3.5 space-y-1 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className={`px-2 py-0.5 rounded-md font-bold border text-[10px] uppercase ${meta.className}`}>
                                  {meta.label}
                                </span>
                                {memberLabel && <span className="font-bold text-slate-900">{memberLabel}</span>}
                                {transitionLabel && (
                                  <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold">
                                    {transitionLabel}
                                  </span>
                                )}
                              </div>
                              <span className="text-[11px] text-slate-400 tabular-nums">
                                {new Date(entry.created_at).toLocaleString()}
                              </span>
                            </div>
                            <div className="text-slate-500 flex flex-wrap items-center gap-x-2">
                              <span>
                                Actor: <strong className="text-slate-700">{entry.actor_name}</strong>
                              </span>
                              {d.reason && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-slate-700">Reason: {String(d.reason)}</span>
                                </>
                              )}
                              {d.notes && !d.reason && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-slate-700">Notes: {String(d.notes)}</span>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>

      {/* Create Session Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={e => {
            if (e.target === e.currentTarget && !creatingSession) setShowCreateModal(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-attendance-session-title"
            className="bg-white rounded-2xl border border-slate-200 w-full max-w-lg p-5 sm:p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <ClipboardCheck size={18} />
                </div>
                <div>
                  <h3 id="create-attendance-session-title" className="text-base font-black text-slate-900">
                    New Attendance Session
                  </h3>
                  <p className="text-xs text-slate-500">Create a standalone roll or link to a church event</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close new attendance session modal"
                onClick={() => !creatingSession && setShowCreateModal(false)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {createError && (
              <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateSessionSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1" htmlFor="attendance-branch-select">
                  Branch
                </label>
                <select
                  id="attendance-branch-select"
                  value={createBranchId}
                  onChange={e => {
                    setCreateBranchId(e.target.value);
                    setCreateEventId('');
                  }}
                  required
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="" disabled>
                    Select branch…
                  </option>
                  {manageableBranches.map(branch => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1" htmlFor="attendance-event-select">
                  Link Calendar Event (Optional)
                </label>
                <select
                  id="attendance-event-select"
                  value={createEventId}
                  onChange={e => handleCreateEventChange(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">Standalone Service / Session (No linked event)</option>
                  {linkableEventsForCreateBranch.map(event => (
                    <option key={event.id} value={event.id}>
                      {event.title} ({String(event.start_time || '').slice(0, 10)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1" htmlFor="attendance-title-input">
                  Session Title
                </label>
                <input
                  id="attendance-title-input"
                  type="text"
                  value={createTitle}
                  onChange={e => setCreateTitle(e.target.value)}
                  maxLength={160}
                  required={!createEventId}
                  placeholder="e.g., Sunday Morning Worship Roll"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1" htmlFor="attendance-date-input">
                    Session Date
                  </label>
                  <input
                    id="attendance-date-input"
                    type="date"
                    value={createDate}
                    onChange={e => setCreateDate(e.target.value)}
                    required
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1" htmlFor="attendance-type-select">
                    Session Type
                  </label>
                  <select
                    id="attendance-type-select"
                    value={createType}
                    onChange={e => setCreateType(e.target.value as AttendanceSessionType)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {SESSION_TYPE_OPTIONS.map(option => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1" htmlFor="attendance-notes-input">
                  Session Notes (Optional)
                </label>
                <textarea
                  id="attendance-notes-input"
                  rows={2}
                  maxLength={500}
                  value={createNotes}
                  onChange={e => setCreateNotes(e.target.value)}
                  placeholder="Service focus, usher lead, or gathering notes…"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={creatingSession}
                  onClick={() => setShowCreateModal(false)}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingSession}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Check size={15} />
                  <span>{creatingSession ? 'Saving…' : 'Create Session'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Audited Correction Modal */}
      {correctionTarget && (
        <div
          className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={e => {
            if (e.target === e.currentTarget && !correcting) setCorrectionTarget(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="correct-attendance-record-title"
            className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-5 sm:p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                  <Clock size={18} />
                </div>
                <div>
                  <h3 id="correct-attendance-record-title" className="text-base font-black text-slate-900">
                    Audited Attendance Correction
                  </h3>
                  <p className="text-xs text-slate-500">
                    {correctionTarget.member.first_name} {correctionTarget.member.last_name}
                    {correctionTarget.currentStatus ? ` · Current: ${STATUS_META[correctionTarget.currentStatus].label}` : ' · Unmarked'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close correction modal"
                onClick={() => !correcting && setCorrectionTarget(null)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {correctionError && (
              <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                {correctionError}
              </div>
            )}

            <form onSubmit={handleCorrectionSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1" htmlFor="correction-status-select">
                  Corrected Status
                </label>
                <select
                  id="correction-status-select"
                  value={correctionStatus}
                  onChange={e => setCorrectionStatus(e.target.value as AttendanceStatus)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="present">Present</option>
                  <option value="late">Late</option>
                  <option value="excused">Excused</option>
                  <option value="absent">Absent</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1" htmlFor="correction-reason-input">
                  Reason for Correction (Required for Audit Trail)
                </label>
                <textarea
                  id="correction-reason-input"
                  rows={3}
                  maxLength={500}
                  required
                  value={correctionReason}
                  onChange={e => setCorrectionReason(e.target.value)}
                  placeholder="e.g., Verified usher sheet check-in after sanctuary overflow entry."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={correcting}
                  onClick={() => setCorrectionTarget(null)}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={correcting}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Check size={15} />
                  <span>{correcting ? 'Saving…' : 'Apply Correction'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
