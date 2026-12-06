import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardList, Search, ShieldCheck, X } from 'lucide-react';
import { supabase } from './supabaseClient';
import type { ChurchBranch, District, Profile } from './types';
import { getProfileRoleData, type ProfileRoleAssignment, type SystemRole } from './profileRoleAssignmentService';

import { loadActorGovernanceScope, type ActorGovernanceScope } from './governanceScopeService';

export interface AuditLogsAdminTabProps {
  profile?: Profile | null;
  refreshTrigger?: number;
  onRefreshingChange?: (refreshing: boolean) => void;
}

const formatRoleName = (name: string): string =>
  name
    .split('_')
    .filter(Boolean)
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

export const AuditLogsAdminTab: React.FC<AuditLogsAdminTabProps> = ({
  profile = null,
  refreshTrigger = 0,
  onRefreshingChange
}) => {
  const [assignments, setAssignments] = useState<ProfileRoleAssignment[]>([]);
  const [roles, setRoles] = useState<SystemRole[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [branches, setBranches] = useState<ChurchBranch[]>([]);
  const [districts, setDistricts] = useState<District[]>([]);
  const [actorScope, setActorScope] = useState<ActorGovernanceScope | null>(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'church' | 'district' | 'branch'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const onRefreshingChangeRef = useRef(onRefreshingChange);
  onRefreshingChangeRef.current = onRefreshingChange;

  const loadAuditTrail = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      onRefreshingChangeRef.current?.(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const [roleData, profilesRes, branchesRes, districtsRes] = await Promise.all([
        getProfileRoleData(),
        supabase.from('profiles').select('*'),
        supabase.from('church_branches').select('*'),
        supabase.from('districts').select('*')
      ]);
      if (profilesRes.error) throw new Error(profilesRes.error.message);
      if (branchesRes.error) throw new Error(branchesRes.error.message);
      if (districtsRes.error) throw new Error(districtsRes.error.message);
      const loadedBranches = (branchesRes.data || []) as ChurchBranch[];
      const resolvedScope = profile?.id
        ? await loadActorGovernanceScope(profile, loadedBranches)
        : null;
      setRoles(roleData.roles);
      setAssignments(roleData.assignments);
      setProfiles((profilesRes.data || []) as Profile[]);
      setBranches(loadedBranches);
      setDistricts((districtsRes.data || []) as District[]);
      setActorScope(resolvedScope);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load governance audit records.');
    } finally {
      if (isRefresh) {
        onRefreshingChangeRef.current?.(false);
      } else {
        setLoading(false);
      }
    }
  }, [profile]);

  useEffect(() => {
    void loadAuditTrail(false);
  }, [loadAuditTrail]);

  useEffect(() => {
    if (refreshTrigger > 0) {
      void loadAuditTrail(true);
    }
  }, [refreshTrigger, loadAuditTrail]);

  const profileNameMap = useMemo(() => {
    const map = new Map<string, string>();
    profiles.forEach(p => map.set(p.id, `${p.first_name} ${p.last_name}`.trim()));
    return map;
  }, [profiles]);

  const roleMap = useMemo(() => new Map(roles.map(r => [r.id, r])), [roles]);
  const branchMap = useMemo(() => new Map(branches.map(b => [b.id, b.name])), [branches]);
  const districtMap = useMemo(() => new Map(districts.map(d => [d.id, d.name])), [districts]);

  const hasChurchAuditAccess = actorScope ? actorScope.hasChurchAccess('view_audit_logs') : true;
  const authorizedAuditDistricts = useMemo(
    () => (actorScope ? actorScope.getDistrictIdsForPermission('view_audit_logs') : []),
    [actorScope]
  );

  const scopedAssignments = useMemo(() => {
    if (!actorScope || actorScope.hasChurchAccess('view_audit_logs')) {
      return assignments;
    }
    return assignments.filter(entry => {
      if (entry.scope_type === 'district') {
        return actorScope.canAccessDistrict(entry.district_id, 'view_audit_logs');
      }
      if (entry.scope_type === 'branch') {
        return actorScope.canAccessBranch(entry.branch_id, { permissionKey: 'view_audit_logs' });
      }
      return false;
    });
  }, [actorScope, assignments]);

  const counts = useMemo(() => {
    let active = 0;
    let inactive = 0;
    scopedAssignments.forEach(item => {
      if (item.is_active) active += 1;
      else inactive += 1;
    });
    return { total: scopedAssignments.length, active, inactive };
  }, [scopedAssignments]);

  const filteredEntries = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return [...scopedAssignments]
      .sort((a, b) => Date.parse(b.assigned_at || '') - Date.parse(a.assigned_at || ''))
      .filter(entry => {
        if (statusFilter === 'active' && !entry.is_active) return false;
        if (statusFilter === 'inactive' && entry.is_active) return false;
        if (scopeFilter !== 'all' && entry.scope_type !== scopeFilter) return false;
        if (!normalized) return true;
        const memberName = (profileNameMap.get(entry.profile_id) || entry.profile_id).toLowerCase();
        const actorName = (entry.assigned_by_profile_id
          ? profileNameMap.get(entry.assigned_by_profile_id) || entry.assigned_by_profile_id
          : 'system seed'
        ).toLowerCase();
        const roleName = formatRoleName(roleMap.get(entry.role_id)?.name || 'Unknown role').toLowerCase();
        const scopeLabel = (
          entry.scope_type === 'branch'
            ? `branch ${branchMap.get(entry.branch_id || '') || ''}`
            : entry.scope_type === 'district'
            ? `district ${districtMap.get(entry.district_id || '') || ''}`
            : 'church-wide'
        ).toLowerCase();
        return (
          memberName.includes(normalized) ||
          actorName.includes(normalized) ||
          roleName.includes(normalized) ||
          scopeLabel.includes(normalized)
        );
      });
  }, [scopedAssignments, branchMap, districtMap, profileNameMap, query, roleMap, scopeFilter, statusFilter]);

  const hasActiveFilters = query.trim().length > 0 || statusFilter !== 'all' || scopeFilter !== 'all';

  if (loading) {
    return <div className="p-8 text-center text-slate-500">Loading governance &amp; role audit logs…</div>;
  }

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0 w-full">
      {/* Scope Summary Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4 min-w-0">
        <p className="text-xs sm:text-sm text-slate-500 leading-relaxed min-w-0">
          Review scoped role appointments, deactivations, and administrative oversight trails across church, district, and branch levels.
        </p>
        <span className="self-start sm:self-auto px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold tabular-nums whitespace-nowrap shrink-0">
          Showing {filteredEntries.length} of {counts.total}
        </span>
      </div>

      {/* KPI Metrics Strip */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs font-bold text-slate-500 truncate">Total Events</div>
          <div className="text-lg sm:text-2xl font-black text-slate-900 mt-1 tabular-nums">{counts.total}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs font-bold text-slate-500 truncate">Active</div>
          <div className="text-lg sm:text-2xl font-black text-emerald-700 mt-1 tabular-nums">{counts.active}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 min-w-0">
          <div className="text-[11px] sm:text-xs font-bold text-slate-500 truncate">Deactivated</div>
          <div className="text-lg sm:text-2xl font-black text-amber-700 mt-1 tabular-nums">{counts.inactive}</div>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-sm">
          {error}
        </div>
      )}

      {/* Search, Filters & Audit Trail List */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden min-w-0">
        <div className="p-3.5 sm:p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 min-w-0">
            <label className="relative block w-full sm:flex-1 sm:max-w-xs min-w-0">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Search member, actor, role, scope…"
                className="w-full min-w-0 min-h-[44px] pl-9 pr-9 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <X size={14} />
                </button>
              )}
            </label>

            <select
              aria-label="Filter by governance scope"
              value={scopeFilter}
              onChange={e => setScopeFilter(e.target.value as 'all' | 'church' | 'district' | 'branch')}
              className="w-full sm:w-44 min-w-0 min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer truncate"
            >
              <option value="all">All Scopes</option>
              {hasChurchAuditAccess && <option value="church">Church-Wide</option>}
              {(hasChurchAuditAccess || authorizedAuditDistricts.length > 0) && (
                <option value="district">District</option>
              )}
              <option value="branch">Branch</option>
            </select>
          </div>

          <div
            role="tablist"
            aria-label="Filter audit logs by status"
            className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl w-full lg:w-auto shrink-0"
          >
            {(['all', 'active', 'inactive'] as const).map(opt => {
              const label = opt === 'all' ? 'All' : opt === 'active' ? 'Active' : 'Inactive';
              const count = opt === 'all' ? counts.total : opt === 'active' ? counts.active : counts.inactive;
              return (
                <button
                  key={opt}
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === opt}
                  onClick={() => setStatusFilter(opt)}
                  className={`min-h-[40px] sm:min-h-[38px] px-2 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold cursor-pointer truncate tabular-nums transition-colors ${
                    statusFilter === opt
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label} ({count})
                </button>
              );
            })}
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <ClipboardList size={28} className="mx-auto text-slate-300" />
            <p className="text-sm font-semibold text-slate-600">
              {hasActiveFilters
                ? 'No audit entries match the current search or filter.'
                : 'No governance audit entries recorded yet.'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setStatusFilter('all');
                  setScopeFilter('all');
                }}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredEntries.map(entry => {
              const memberName = profileNameMap.get(entry.profile_id) || entry.profile_id;
              const actorName = entry.assigned_by_profile_id
                ? profileNameMap.get(entry.assigned_by_profile_id) || entry.assigned_by_profile_id
                : 'System Seed';
              const roleName = formatRoleName(roleMap.get(entry.role_id)?.name || 'Unknown role');
              const scopeName =
                entry.scope_type === 'branch'
                  ? `Branch · ${branchMap.get(entry.branch_id || '') || entry.branch_id}`
                  : entry.scope_type === 'district'
                  ? `District · ${districtMap.get(entry.district_id || '') || entry.district_id}`
                  : 'Church-wide';

              return (
                <div
                  key={entry.id}
                  className="p-3.5 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4 hover:bg-slate-50/70 transition-colors min-w-0"
                >
                  <div className="min-w-0 flex-1 space-y-1.5 sm:space-y-1">
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="font-bold text-slate-900 flex items-start sm:items-center gap-2 flex-wrap min-w-0">
                        <ShieldCheck size={15} className="text-indigo-600 shrink-0 mt-0.5 sm:mt-0" />
                        <span className="text-sm font-extrabold text-slate-900 break-words">{memberName}</span>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-100 text-[11px] font-bold text-indigo-700 max-w-full truncate">
                          {roleName}
                        </span>
                      </div>
                      <span
                        className={`sm:hidden px-2 py-0.5 rounded-full text-[10px] font-black uppercase border shrink-0 ${
                          entry.is_active
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {entry.is_active ? 'Active' : 'Deactivated'}
                      </span>
                    </div>

                    <div className="text-xs text-slate-500 pl-6 sm:pl-6 flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-y-0.5 sm:gap-x-2 min-w-0">
                      <span className="truncate">
                        Scope: <strong className="text-slate-700">{scopeName}</strong>
                      </span>
                      <span className="hidden sm:inline" aria-hidden="true">·</span>
                      <span className="truncate">
                        Assigned by: <strong className="text-slate-700">{actorName}</strong>
                      </span>
                      <span className="hidden sm:inline" aria-hidden="true">·</span>
                      <span className="tabular-nums text-[11px] sm:text-xs text-slate-400 sm:text-slate-500">
                        {new Date(entry.assigned_at).toLocaleString()}
                      </span>
                    </div>
                  </div>

                  <span
                    className={`hidden sm:inline-flex px-2.5 py-1 rounded-full text-xs font-bold border shrink-0 ${
                      entry.is_active
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {entry.is_active ? 'Active' : 'Deactivated'}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
