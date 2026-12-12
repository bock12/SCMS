import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  Clock,
  Filter,
  Home,
  MapPin,
  Plus,
  RotateCcw,
  Search,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X
} from 'lucide-react';
import type { CellMemberRole, ChurchBranch, Profile } from './types';
import { supabase } from './supabaseClient';
import { resolveMemberDataClient } from './supabaseIntegration';
import { getMembers } from './memberService';
import {
  archiveCellGroup,
  assignCellMember,
  CELLS_UPDATED_EVENT,
  CellGroupWithStats,
  CellRosterEntry,
  createCellGroup,
  deactivateCellMember,
  getCellRoster,
  getCellsList,
  isMemberCompatibleWithCellBranch,
  isMemberEligibleForRoster,
  reactivateCellGroup,
  updateCellGroup,
  updateCellMember
} from './cellService';

interface CellsManagementSectionProps {
  profile?: Profile | null;
}

const CELL_ROLE_LABELS: Record<CellMemberRole, string> = {
  leader: 'Cell Leader',
  assistant_leader: 'Assistant Leader',
  member: 'Cell Member'
};

export const CellsManagementSection: React.FC<CellsManagementSectionProps> = ({ profile }) => {
  const [cells, setCells] = useState<CellGroupWithStats[]>([]);
  const [branches, setBranches] = useState<ChurchBranch[]>([]);
  const [eligibleMembers, setEligibleMembers] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedBranchId, setSelectedBranchId] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'inactive' | 'archived' | 'all'>('active');
  const [searchQuery, setSearchQuery] = useState('');

  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Create / Edit modal state
  const [cellModalMode, setCellModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingCell, setEditingCell] = useState<CellGroupWithStats | null>(null);
  const [formBranchId, setFormBranchId] = useState<string>(profile?.branch_id || '');
  const [formName, setFormName] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formLocation, setFormLocation] = useState('');
  const [formMeetingDay, setFormMeetingDay] = useState('');
  const [formMeetingTime, setFormMeetingTime] = useState('');
  const [formLeaderId, setFormLeaderId] = useState('');
  const [formStatus, setFormStatus] = useState<'active' | 'inactive'>('active');
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Roster modal state
  const [rosterCell, setRosterCell] = useState<CellGroupWithStats | null>(null);
  const [rosterEntries, setRosterEntries] = useState<CellRosterEntry[]>([]);
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [showRosterHistory, setShowRosterHistory] = useState(false);
  const [assignMemberId, setAssignMemberId] = useState('');
  const [assignRole, setAssignRole] = useState<CellMemberRole>('member');
  const [rosterBusy, setRosterBusy] = useState(false);
  const [rosterError, setRosterError] = useState<string | null>(null);
  const [rosterSuccess, setRosterSuccess] = useState<string | null>(null);

  const loadDirectoryData = async () => {
    setLoading(true);
    try {
      const client: any = resolveMemberDataClient(supabase);
      const [cellList, memberList, branchRes] = await Promise.all([
        getCellsList({ includeInactive: true }),
        getMembers(),
        client.from('church_branches').select('*').order('name', { ascending: true })
      ]);
      setCells(cellList);
      setEligibleMembers(memberList.filter(isMemberEligibleForRoster));
      if (Array.isArray(branchRes?.data)) {
        const activeBranches = (branchRes.data as ChurchBranch[]).filter(b => (b.status || 'active') === 'active');
        setBranches(activeBranches);
        if (!formBranchId && activeBranches.length > 0) {
          setFormBranchId(profile?.branch_id || activeBranches[0].id);
        }
      }
    } catch (error: any) {
      setBanner({ type: 'error', text: error?.message || 'Unable to load cell groups and directory.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDirectoryData();
    const handleSync = () => {
      loadDirectoryData();
    };
    window.addEventListener(CELLS_UPDATED_EVENT, handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener(CELLS_UPDATED_EVENT, handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);

  const branchNameById = useMemo(() => {
    return new Map(branches.map(b => [b.id, b.name]));
  }, [branches]);

  const filteredCells = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cells.filter(cell => {
      if (selectedBranchId !== 'all' && cell.branch_id !== selectedBranchId) return false;
      if (statusFilter !== 'all' && cell.status !== statusFilter) return false;
      if (!q) return true;
      const branchName = (branchNameById.get(cell.branch_id) || '').toLowerCase();
      return (
        cell.name.toLowerCase().includes(q) ||
        (cell.location || '').toLowerCase().includes(q) ||
        (cell.leader_name || '').toLowerCase().includes(q) ||
        (cell.meeting_day || '').toLowerCase().includes(q) ||
        branchName.includes(q)
      );
    });
  }, [cells, selectedBranchId, statusFilter, searchQuery, branchNameById]);

  const stats = useMemo(() => {
    const activeCells = cells.filter(c => c.status === 'active');
    const totalMembers = activeCells.reduce((acc, c) => acc + Number(c.member_count || 0), 0);
    const withLeader = activeCells.filter(c => Boolean(c.leader_id)).length;
    return {
      activeCount: activeCells.length,
      totalMembers,
      withLeader
    };
  }, [cells]);

  const openCreateModal = () => {
    setCellModalMode('create');
    setEditingCell(null);
    const fallbackBranch =
      (selectedBranchId !== 'all' ? selectedBranchId : '') ||
      profile?.branch_id ||
      branches[0]?.id ||
      '';
    setFormBranchId(fallbackBranch);
    setFormName('');
    setFormDescription('');
    setFormLocation('');
    setFormMeetingDay('Wednesdays');
    setFormMeetingTime('6:30 PM');
    setFormLeaderId('');
    setFormStatus('active');
    setFormError(null);
  };

  const openEditModal = (cell: CellGroupWithStats) => {
    setCellModalMode('edit');
    setEditingCell(cell);
    setFormBranchId(cell.branch_id);
    setFormName(cell.name);
    setFormDescription(cell.description || '');
    setFormLocation(cell.location || '');
    setFormMeetingDay(cell.meeting_day || '');
    setFormMeetingTime(cell.meeting_time || '');
    setFormLeaderId(cell.leader_id || '');
    setFormStatus(cell.status === 'inactive' ? 'inactive' : 'active');
    setFormError(null);
  };

  const closeCellModal = () => {
    if (formBusy) return;
    setCellModalMode(null);
    setEditingCell(null);
    setFormError(null);
  };

  useEffect(() => {
    if (!cellModalMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeCellModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cellModalMode, formBusy]);

  const sameBranchCandidates = useMemo(() => {
    if (!formBranchId) return [];
    return eligibleMembers.filter(m => m.branch_id === formBranchId);
  }, [eligibleMembers, formBranchId]);

  const handleSaveCell = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!formName.trim() || formName.trim().length < 2) {
      setFormError('Cell name must contain at least 2 characters.');
      return;
    }
    if (!formBranchId) {
      setFormError('Select a branch for this cell group.');
      return;
    }

    setFormBusy(true);
    try {
      if (cellModalMode === 'create') {
        const created = await createCellGroup({
          branch_id: formBranchId,
          name: formName.trim(),
          description: formDescription.trim() || null,
          location: formLocation.trim() || null,
          meeting_day: formMeetingDay.trim() || null,
          meeting_time: formMeetingTime.trim() || null,
          leader_id: formLeaderId || null,
          status: formStatus
        });
        setBanner({ type: 'success', text: `Created cell group "${created.name}".` });
      } else if (cellModalMode === 'edit' && editingCell) {
        const updated = await updateCellGroup(editingCell.id, {
          name: formName.trim(),
          description: formDescription.trim() || null,
          location: formLocation.trim() || null,
          meeting_day: formMeetingDay.trim() || null,
          meeting_time: formMeetingTime.trim() || null,
          leader_id: formLeaderId || null,
          status: formStatus
        });
        setBanner({ type: 'success', text: `Updated cell group "${updated.name}".` });
      }
      setCellModalMode(null);
      setEditingCell(null);
      await loadDirectoryData();
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save cell group details.');
    } finally {
      setFormBusy(false);
    }
  };

  const handleArchiveToggle = async (cell: CellGroupWithStats) => {
    setBanner(null);
    try {
      if (cell.status === 'archived') {
        await reactivateCellGroup(cell.id);
        setBanner({ type: 'success', text: `Reactivated cell group "${cell.name}".` });
      } else {
        await archiveCellGroup(cell.id);
        setBanner({ type: 'success', text: `Archived cell group "${cell.name}".` });
      }
      await loadDirectoryData();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Unable to update cell group status.' });
    }
  };

  const loadRosterModalData = async (cell: CellGroupWithStats, includeHistory: boolean) => {
    setLoadingRoster(true);
    try {
      const entries = await getCellRoster(cell.id, { includeHistory });
      setRosterEntries(entries);
    } catch (err: any) {
      setRosterError(err?.message || 'Unable to load cell roster.');
    } finally {
      setLoadingRoster(false);
    }
  };

  const openRosterModal = async (cell: CellGroupWithStats) => {
    setRosterCell(cell);
    setRosterError(null);
    setRosterSuccess(null);
    setAssignMemberId('');
    setAssignRole('member');
    await loadRosterModalData(cell, showRosterHistory);
  };

  const closeRosterModal = () => {
    if (rosterBusy) return;
    setRosterCell(null);
    setRosterEntries([]);
    setRosterError(null);
    setRosterSuccess(null);
  };

  useEffect(() => {
    if (!rosterCell) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRosterModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [rosterCell, rosterBusy]);

  useEffect(() => {
    if (!rosterCell) return;
    loadRosterModalData(rosterCell, showRosterHistory);
  }, [showRosterHistory]);

  const assignableBranchMembers = useMemo(() => {
    if (!rosterCell) return [];
    const activeIds = new Set(rosterEntries.filter(r => r.status === 'active').map(r => r.member_id));
    return eligibleMembers.filter(
      m => isMemberCompatibleWithCellBranch(m, rosterCell) && !activeIds.has(m.id)
    );
  }, [eligibleMembers, rosterCell, rosterEntries]);

  const handleAssignMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rosterCell || !assignMemberId) return;
    setRosterError(null);
    setRosterSuccess(null);
    setRosterBusy(true);
    try {
      await assignCellMember({
        cell_id: rosterCell.id,
        member_id: assignMemberId,
        role: assignRole
      });
      const assignedProfile = eligibleMembers.find(m => m.id === assignMemberId);
      setAssignMemberId('');
      setAssignRole('member');
      setRosterSuccess(
        `Added ${assignedProfile ? `${assignedProfile.first_name} ${assignedProfile.last_name}` : 'member'} to ${rosterCell.name}.`
      );
      await Promise.all([loadRosterModalData(rosterCell, showRosterHistory), loadDirectoryData()]);
      const refreshedList = await getCellsList({ includeInactive: true });
      const refreshed = refreshedList.find(c => c.id === rosterCell.id);
      if (refreshed) setRosterCell(refreshed);
    } catch (err: any) {
      setRosterError(err?.message || 'Unable to assign member to cell.');
    } finally {
      setRosterBusy(false);
    }
  };

  const handleUpdateRosterRole = async (entry: CellRosterEntry, nextRole: CellMemberRole) => {
    if (!rosterCell || nextRole === entry.role) return;
    setRosterError(null);
    setRosterSuccess(null);
    setRosterBusy(true);
    try {
      await updateCellMember({
        cell_id: rosterCell.id,
        member_id: entry.member_id,
        role: nextRole,
        status: 'active'
      });
      setRosterSuccess(
        `Updated ${entry.member.first_name} ${entry.member.last_name} to ${CELL_ROLE_LABELS[nextRole]}.`
      );
      await Promise.all([loadRosterModalData(rosterCell, showRosterHistory), loadDirectoryData()]);
      const refreshedList = await getCellsList({ includeInactive: true });
      const refreshed = refreshedList.find(c => c.id === rosterCell.id);
      if (refreshed) setRosterCell(refreshed);
    } catch (err: any) {
      setRosterError(err?.message || 'Unable to update cell role.');
    } finally {
      setRosterBusy(false);
    }
  };

  const handleDeactivateMember = async (entry: CellRosterEntry) => {
    if (!rosterCell) return;
    setRosterError(null);
    setRosterSuccess(null);
    setRosterBusy(true);
    try {
      await deactivateCellMember({
        cell_id: rosterCell.id,
        member_id: entry.member_id
      });
      setRosterSuccess(
        `Deactivated ${entry.member.first_name} ${entry.member.last_name} from ${rosterCell.name} (history retained).`
      );
      await Promise.all([loadRosterModalData(rosterCell, showRosterHistory), loadDirectoryData()]);
      const refreshedList = await getCellsList({ includeInactive: true });
      const refreshed = refreshedList.find(c => c.id === rosterCell.id);
      if (refreshed) setRosterCell(refreshed);
    } catch (err: any) {
      setRosterError(err?.message || 'Unable to deactivate member from cell.');
    } finally {
      setRosterBusy(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6 min-w-0">
      {/* Header & Main Action */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500 font-semibold">
            <span className="text-indigo-700 font-bold">Branch Cell &amp; Home Fellowship Care</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{stats.activeCount} Active Cells</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{stats.totalMembers} Active Members</span>
          </div>
          <h3 className="text-lg font-bold text-slate-900 tracking-tight">Cells &amp; Home Fellowship Groups</h3>
          <p className="text-xs text-slate-500 leading-relaxed max-w-2xl">
            Organize neighborhood home fellowships by branch, appoint cell leaders from active congregation members without granting portal RBAC permissions, and enforce one active cell per member per branch.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="px-4 sm:px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-sm transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 min-h-[42px]"
        >
          <Plus size={15} />
          <span>Add Cell Group</span>
        </button>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          role={banner.type === 'error' ? 'alert' : 'status'}
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between gap-2 ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="p-1 cursor-pointer hover:opacity-75"
            aria-label="Dismiss message"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Filter & Summary Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200">
        <div className="relative flex-1 min-w-0">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search cell name, meeting day, location, or leader..."
            className="w-full pl-9 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 min-w-[190px]">
            <Building2 size={14} className="text-slate-400 shrink-0" />
            <select
              aria-label="Filter cells by branch"
              value={selectedBranchId}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              className="bg-transparent text-xs font-bold text-slate-800 outline-none cursor-pointer w-full"
            >
              <option value="all">All Branches ({cells.length})</option>
              {branches.map(branch => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/80">
            {([
              { id: 'active', label: 'Active' },
              { id: 'inactive', label: 'Inactive' },
              { id: 'archived', label: 'Archived' },
              { id: 'all', label: 'All' }
            ] as const).map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Cells Directory Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map(idx => (
            <div key={idx} className="h-52 bg-white rounded-2xl border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : filteredCells.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-3">
          <Home size={28} className="mx-auto text-slate-300" />
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-slate-900">No cell groups match this filter</h4>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Create a branch home fellowship cell or switch your branch/status filter to view existing rosters.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold cursor-pointer"
          >
            <Plus size={14} /> Create Cell Group
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredCells.map(cell => {
            const branchName = branchNameById.get(cell.branch_id) || 'Branch Campus';
            const scheduleLabel = [cell.meeting_day, cell.meeting_time].filter(Boolean).join(' · ') || 'Schedule TBD';
            const statusText =
              cell.status === 'active'
                ? 'Active'
                : cell.status === 'archived'
                ? 'Archived'
                : 'Inactive';

            return (
              <div
                key={cell.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-500">
                        <span className="truncate">{branchName}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            cell.status === 'active'
                              ? 'text-emerald-700 font-bold'
                              : cell.status === 'archived'
                              ? 'text-slate-500 font-bold'
                              : 'text-amber-700 font-bold'
                          }
                        >
                          {statusText}
                        </span>
                      </div>
                      <h4 className="text-base font-extrabold text-slate-900 truncate">{cell.name}</h4>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-lg font-black text-slate-900 tabular-nums block leading-none">
                        {cell.member_count}
                      </span>
                      <span className="text-[11px] text-slate-500 font-medium">
                        {cell.member_count === 1 ? 'Member' : 'Members'}
                      </span>
                    </div>
                  </div>

                  {cell.description && (
                    <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">{cell.description}</p>
                  )}

                  <div className="space-y-1.5 pt-1 text-xs text-slate-600 border-t border-slate-100">
                    <div className="flex items-center gap-2">
                      <UserCheck size={13} className="text-slate-400 shrink-0" />
                      <span className="truncate">
                        Leader:{' '}
                        <strong className="text-slate-900 font-bold">
                          {cell.leader_name || 'Unassigned'}
                        </strong>
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Calendar size={13} className="text-slate-400 shrink-0" />
                      <span className="truncate">{scheduleLabel}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <MapPin size={13} className="text-slate-400 shrink-0" />
                      <span className="truncate">{cell.location || 'Host location not set'}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => openRosterModal(cell)}
                    className="flex-1 px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <Users size={13} />
                    <span>Manage Roster</span>
                  </button>

                  {cell.status !== 'archived' && (
                    <button
                      type="button"
                      onClick={() => openEditModal(cell)}
                      className="px-3 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Edit
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleArchiveToggle(cell)}
                    title={cell.status === 'archived' ? 'Reactivate Cell' : 'Archive Cell'}
                    className={`px-3 py-2 border rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      cell.status === 'archived'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200'
                    }`}
                  >
                    {cell.status === 'archived' ? (
                      <span className="inline-flex items-center gap-1">
                        <RotateCcw size={12} /> Restore
                      </span>
                    ) : (
                      'Archive'
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Cell Modal */}
      {cellModalMode && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cell-modal-title"
        >
          <div className="bg-white w-full max-w-lg rounded-3xl border border-slate-200 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h4 id="cell-modal-title" className="text-base font-black text-slate-900">
                  {cellModalMode === 'create' ? 'Create Cell / Home Group' : `Edit ${editingCell?.name}`}
                </h4>
                <p className="text-xs text-slate-500">
                  Cells are strictly branch-scoped fellowship units with independent roster stewardship.
                </p>
              </div>
              <button
                type="button"
                onClick={closeCellModal}
                disabled={formBusy}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                aria-label="Close cell form"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveCell} className="p-6 space-y-4 overflow-y-auto">
              {formError && (
                <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5 sm:col-span-2">
                  <label htmlFor="cell-form-name" className="block text-xs font-bold text-slate-700">
                    Cell Group Name *
                  </label>
                  <input
                    id="cell-form-name"
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g., Harlem Olive Fellowship Cell"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="cell-form-branch" className="block text-xs font-bold text-slate-700">
                    Branch *
                  </label>
                  <select
                    id="cell-form-branch"
                    disabled={cellModalMode === 'edit'}
                    value={formBranchId}
                    onChange={(e) => {
                      setFormBranchId(e.target.value);
                      setFormLeaderId('');
                    }}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 disabled:opacity-60"
                  >
                    <option value="">Select branch</option>
                    {branches.map(b => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="cell-form-status" className="block text-xs font-bold text-slate-700">
                    Status
                  </label>
                  <select
                    id="cell-form-status"
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as 'active' | 'inactive')}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="cell-form-day" className="block text-xs font-bold text-slate-700">
                    Meeting Day
                  </label>
                  <input
                    id="cell-form-day"
                    type="text"
                    value={formMeetingDay}
                    onChange={(e) => setFormMeetingDay(e.target.value)}
                    placeholder="e.g., Wednesdays"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="cell-form-time" className="block text-xs font-bold text-slate-700">
                    Meeting Time
                  </label>
                  <input
                    id="cell-form-time"
                    type="text"
                    value={formMeetingTime}
                    onChange={(e) => setFormMeetingTime(e.target.value)}
                    placeholder="e.g., 6:30 PM"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <label htmlFor="cell-form-location" className="block text-xs font-bold text-slate-700">
                    Host Home / Meeting Location
                  </label>
                  <input
                    id="cell-form-location"
                    type="text"
                    value={formLocation}
                    onChange={(e) => setFormLocation(e.target.value)}
                    placeholder="e.g., Upper East Fellowship Hall"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <label htmlFor="cell-form-leader" className="block text-xs font-bold text-slate-700">
                    Cell Leader (Same-Branch Member)
                  </label>
                  <select
                    id="cell-form-leader"
                    value={formLeaderId}
                    onChange={(e) => setFormLeaderId(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900"
                  >
                    <option value="">Unassigned (TBD)</option>
                    {sameBranchCandidates.map(member => (
                      <option key={member.id} value={member.id}>
                        {member.first_name} {member.last_name} ({member.email || 'No email'})
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-500">
                    Appointing a cell leader updates the cell roster only and does not grant portal RBAC access.
                  </p>
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <label htmlFor="cell-form-desc" className="block text-xs font-bold text-slate-700">
                    Fellowship Focus &amp; Notes
                  </label>
                  <textarea
                    id="cell-form-desc"
                    rows={3}
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    placeholder="Describe neighborhood care focus, prayer rhythm, or study format..."
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={closeCellModal}
                  disabled={formBusy}
                  className="px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formBusy}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer"
                >
                  {formBusy ? 'Saving...' : cellModalMode === 'create' ? 'Create Cell Group' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage Cell Roster Modal */}
      {rosterCell && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cell-roster-title"
        >
          <div className="bg-white w-full max-w-2xl rounded-3xl border border-slate-200 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-slate-500 font-semibold">
                  <span>{branchNameById.get(rosterCell.branch_id) || 'Branch'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{rosterCell.member_count} Active Members</span>
                </div>
                <h4 id="cell-roster-title" className="text-base font-black text-slate-900 truncate">
                  {rosterCell.name} — Roster &amp; Leadership
                </h4>
                <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-2">
                  <Clock size={12} className="inline shrink-0" />
                  <span>
                    {[rosterCell.meeting_day, rosterCell.meeting_time, rosterCell.location]
                      .filter(Boolean)
                      .join(' · ') || 'Details not specified'}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={closeRosterModal}
                disabled={rosterBusy}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                aria-label="Close cell roster"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto">
              {rosterError && (
                <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800">
                  {rosterError}
                </div>
              )}
              {rosterSuccess && (
                <div role="status" className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900">
                  {rosterSuccess}
                </div>
              )}

              {/* Assign Member Form */}
              {rosterCell.status === 'active' && (
                <form
                  onSubmit={handleAssignMember}
                  className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <UserPlus size={14} className="text-indigo-600" /> Assign Same-Branch Member
                    </span>
                    <span className="text-[11px] text-slate-500">
                      One active cell per branch rule enforced
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <select
                      aria-label="Select member to assign to cell"
                      value={assignMemberId}
                      onChange={(e) => setAssignMemberId(e.target.value)}
                      className="sm:col-span-6 px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900"
                    >
                      <option value="">Choose branch member...</option>
                      {assignableBranchMembers.map(member => (
                        <option key={member.id} value={member.id}>
                          {member.first_name} {member.last_name} ({member.email || 'Member'})
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Select cell member role"
                      value={assignRole}
                      onChange={(e) => setAssignRole(e.target.value as CellMemberRole)}
                      className="sm:col-span-3 px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900"
                    >
                      <option value="member">Cell Member</option>
                      <option value="assistant_leader">Assistant Leader</option>
                      <option value="leader">Cell Leader</option>
                    </select>
                    <button
                      type="submit"
                      disabled={rosterBusy || !assignMemberId}
                      className="sm:col-span-3 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap"
                    >
                      Assign Member
                    </button>
                  </div>
                </form>
              )}

              {/* Roster Table */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h5 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                    Assigned Members ({rosterEntries.filter(r => r.status === 'active').length} Active)
                  </h5>
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showRosterHistory}
                      onChange={(e) => setShowRosterHistory(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    Show inactive &amp; transferred history
                  </label>
                </div>

                {loadingRoster ? (
                  <div className="py-8 text-center text-xs text-slate-500">Loading cell roster...</div>
                ) : rosterEntries.length === 0 ? (
                  <div className="p-6 rounded-2xl border border-dashed border-slate-200 text-center text-xs text-slate-500">
                    No members are currently listed on this cell roster.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                    {rosterEntries.map(entry => {
                      const isActiveRow = entry.status === 'active';
                      return (
                        <div
                          key={entry.id}
                          className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                            isActiveRow ? 'bg-white' : 'bg-slate-50/70 opacity-80'
                          }`}
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-2 text-xs">
                              <span className="font-bold text-slate-900 truncate">
                                {entry.member.first_name} {entry.member.last_name}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="text-slate-500">{CELL_ROLE_LABELS[entry.role]}</span>
                              {!isActiveRow && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="capitalize font-bold text-amber-700">{entry.status}</span>
                                </>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 truncate">
                              {entry.member.email || 'No email on profile'} · Joined {entry.joined_at}
                            </p>
                          </div>

                          {isActiveRow && rosterCell.status === 'active' && (
                            <div className="flex items-center gap-2 shrink-0">
                              <select
                                aria-label={`Change role for ${entry.member.first_name} ${entry.member.last_name}`}
                                value={entry.role}
                                disabled={rosterBusy}
                                onChange={(e) => handleUpdateRosterRole(entry, e.target.value as CellMemberRole)}
                                className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800"
                              >
                                <option value="member">Cell Member</option>
                                <option value="assistant_leader">Assistant Leader</option>
                                <option value="leader">Cell Leader</option>
                              </select>
                              <button
                                type="button"
                                disabled={rosterBusy}
                                onClick={() => handleDeactivateMember(entry)}
                                className="px-2.5 py-1.5 bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-200 text-slate-600 hover:text-rose-700 rounded-lg text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                              >
                                <UserMinus size={12} /> Deactivate
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
