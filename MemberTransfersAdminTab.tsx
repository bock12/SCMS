import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowRightLeft, Check, Clock, X } from 'lucide-react';
import {
  getMemberTransferDirectory,
  getMemberTransfers,
  requestMemberTransfer,
  reviewMemberTransfer,
  cancelMemberTransfer
} from './memberTransferService';
import { loadActorGovernanceScope } from './governanceScopeService';
import type { ChurchBranch, MemberTransfer, Profile } from './types';

interface MemberTransfersAdminTabProps {
  profile: Profile;
  refreshTrigger?: number;
  onRefreshingChange?: (refreshing: boolean) => void;
}

interface TransferMemberOption {
  id: string;
  first_name: string;
  last_name: string;
  branch_id: string | null;
  membership_status: string;
}

export const MemberTransfersAdminTab: React.FC<MemberTransfersAdminTabProps> = ({
  profile,
  refreshTrigger = 0,
  onRefreshingChange
}) => {
  const [transfers, setTransfers] = useState<MemberTransfer[]>([]);
  const [members, setMembers] = useState<TransferMemberOption[]>([]);
  const [branches, setBranches] = useState<ChurchBranch[]>([]);
  const [memberId, setMemberId] = useState('');
  const [toBranchId, setToBranchId] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const onRefreshingChangeRef = useRef(onRefreshingChange);
  onRefreshingChangeRef.current = onRefreshingChange;

  const refresh = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      onRefreshingChangeRef.current?.(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const [transferRows, directory] = await Promise.all([
        getMemberTransfers(),
        getMemberTransferDirectory()
      ]);
      const loadedBranches = directory.branches || [];
      const resolvedScope = await loadActorGovernanceScope(profile, loadedBranches);
      setTransfers(resolvedScope.filterTransfers(transferRows, 'manage_member_transfers'));
      setMembers(directory.members || []);
      setBranches(loadedBranches);
      if (isManualRefresh) {
        setMessage('Member transfer records refreshed.');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load member transfer data.');
    } finally {
      if (isManualRefresh) {
        onRefreshingChangeRef.current?.(false);
      } else {
        setLoading(false);
      }
    }
  }, [profile]);

  useEffect(() => { void refresh(false); }, [refresh]);

  useEffect(() => {
    if (refreshTrigger > 0) {
      void refresh(true);
    }
  }, [refreshTrigger, refresh]);

  const memberMap = useMemo(() => new Map(members.map(member => [
    member.id,
    `${member.first_name} ${member.last_name}`.trim()
  ])), [members]);

  const branchById = useMemo(
    () => new Map(branches.map(branch => [branch.id, branch])),
    [branches]
  );

  const formatBranchLabel = useCallback((branchIdValue: string | null | undefined, fallback: string) => {
    if (!branchIdValue) return fallback;
    const branch = branchById.get(branchIdValue);
    if (!branch) return fallback;
    const districtLabel = branch.district_id
      ? branch.district_name || 'Assigned District'
      : 'Standalone (Church-Wide)';
    return `${branch.name} (${districtLabel})`;
  }, [branchById]);

  const runAction = async (action: () => Promise<unknown>, successMessage: string) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await action();
      setMessage(successMessage);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The transfer operation could not be completed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRequest = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!memberId || !toBranchId) return;
    await runAction(
      () => requestMemberTransfer({ memberId, toBranchId, notes }),
      'Transfer request created.'
    );
    setMemberId('');
    setToBranchId('');
    setNotes('');
  };

  const activeBranches = useMemo(
    () => branches.filter(branch => (branch.status || 'active') === 'active'),
    [branches]
  );

  const pendingCount = useMemo(
    () => transfers.filter(transfer => transfer.status === 'pending').length,
    [transfers]
  );

  return (
    <div className="space-y-4 sm:space-y-6 min-w-0">
      <div className="min-w-0">
        <h2 className="text-lg sm:text-xl font-black text-slate-900 flex items-center gap-2">
          <ArrowRightLeft size={20} className="text-indigo-600 shrink-0" />
          <span className="truncate">Member Transfers</span>
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 mt-1 leading-relaxed">
          Review branch relocation requests. Approval atomically updates the member&apos;s branch (and derived district), deactivates source-branch ministry rosters while preserving history and church-wide teams.
        </p>
        <p className="text-[11px] text-slate-400 mt-1 truncate">Signed in as {profile.first_name} {profile.last_name}</p>
      </div>

      {error && <div role="alert" className="p-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs sm:text-sm flex items-start gap-2 min-w-0 break-words"><AlertCircle size={16} className="shrink-0 mt-0.5" /><span className="min-w-0">{error}</span></div>}
      {message && <div role="status" className="p-3 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs sm:text-sm break-words">{message}</div>}

      <form onSubmit={handleRequest} className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-5 space-y-3.5 sm:space-y-3 min-w-0">
        <div className="min-w-0">
          <h3 className="font-extrabold text-slate-900 text-sm sm:text-base">Create a transfer request</h3>
          <p className="text-xs text-slate-500 mt-0.5 sm:mt-1">
            {activeBranches.length > 1
              ? 'Only members and active destination branches visible within your authorized scope are listed.'
              : 'Branch-level transfers require at least two active branches in your administrative scope. You can still review incoming or outgoing transfer requests affecting your branch below.'}
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 min-w-0">
          <label className="block min-w-0 text-xs font-bold text-slate-600 space-y-1.5">
            <span className="block">Church member</span>
            <select value={memberId} onChange={event => setMemberId(event.target.value)} required disabled={activeBranches.length <= 1}
              className="w-full min-w-0 max-w-full truncate min-h-[44px] sm:min-h-[42px] rounded-xl border border-slate-200 px-3 bg-white disabled:bg-slate-100 text-xs sm:text-sm font-medium text-slate-800 outline-none focus:border-indigo-500 cursor-pointer disabled:cursor-not-allowed">
              <option value="">Select member</option>
              {members.filter(member => member.membership_status === 'active' && member.branch_id).map(member => (
                <option key={member.id} value={member.id}>
                  {member.first_name} {member.last_name} — {formatBranchLabel(member.branch_id, 'Assigned branch')}
                </option>
              ))}
            </select>
          </label>
          <label className="block min-w-0 text-xs font-bold text-slate-600 space-y-1.5">
            <span className="block">Destination branch</span>
            <select value={toBranchId} onChange={event => setToBranchId(event.target.value)} required disabled={activeBranches.length <= 1}
              className="w-full min-w-0 max-w-full truncate min-h-[44px] sm:min-h-[42px] rounded-xl border border-slate-200 px-3 bg-white disabled:bg-slate-100 text-xs sm:text-sm font-medium text-slate-800 outline-none focus:border-indigo-500 cursor-pointer disabled:cursor-not-allowed">
              <option value="">Select destination</option>
              {activeBranches.filter(branch => branch.id !== members.find(member => member.id === memberId)?.branch_id).map(branch => (
                <option key={branch.id} value={branch.id}>
                  {formatBranchLabel(branch.id, branch.name)}
                </option>
              ))}
            </select>
          </label>
          <label className="block min-w-0 text-xs font-bold text-slate-600 space-y-1.5">
            <span className="block">Notes (optional)</span>
            <input value={notes} onChange={event => setNotes(event.target.value)} maxLength={500} disabled={activeBranches.length <= 1}
              placeholder="Reason or supporting notes"
              className="w-full min-w-0 max-w-full min-h-[44px] sm:min-h-[42px] rounded-xl border border-slate-200 px-3 bg-white disabled:bg-slate-100 text-xs sm:text-sm font-medium text-slate-800 outline-none focus:border-indigo-500" />
          </label>
        </div>
        <div className="flex justify-end pt-0.5">
          <button type="submit" disabled={busy || activeBranches.length <= 1 || !memberId || !toBranchId}
            className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center justify-center disabled:opacity-50 cursor-pointer transition-colors">
            Create request
          </button>
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden min-w-0">
        <div className="p-3.5 sm:p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-extrabold text-slate-900 text-sm sm:text-base">Transfer history</h3>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{transfers.length} visible request(s)</p>
          </div>
          {pendingCount > 0 && (
            <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold uppercase shrink-0 tabular-nums">
              {pendingCount} Pending
            </span>
          )}
        </div>
        {loading ? <div className="p-8 text-center text-sm text-slate-500">Loading transfer requests…</div> :
          transfers.length === 0 ? <div className="p-8 text-center text-xs sm:text-sm text-slate-500">No transfer requests are visible in your authorized branch scope.</div> :
          <div className="divide-y divide-slate-100">
            {transfers.map(transfer => {
              const statusBadgeClass =
                transfer.status === 'approved'
                  ? 'bg-emerald-100 text-emerald-800'
                  : transfer.status === 'rejected' || transfer.status === 'cancelled'
                    ? 'bg-slate-100 text-slate-600'
                    : 'bg-amber-100 text-amber-800';

              return (
                <div key={transfer.id} className="p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="font-bold text-sm text-slate-900 min-w-0 break-words">
                        {memberMap.get(transfer.member_id) || 'Church member'}
                      </div>
                      <span className={`lg:hidden px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase shrink-0 ${statusBadgeClass}`}>
                        {transfer.status}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                      <span className="bg-slate-100/90 px-2 py-0.5 rounded-lg font-medium text-slate-700 break-words">
                        {formatBranchLabel(transfer.from_branch_id, 'Unassigned branch')}
                      </span>
                      <span className="text-indigo-500 font-bold shrink-0" aria-hidden="true">→</span>
                      <span className="bg-indigo-50/80 px-2 py-0.5 rounded-lg font-semibold text-indigo-800 break-words">
                        {formatBranchLabel(transfer.to_branch_id, 'Destination branch')}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 break-words leading-snug">
                      Requested {new Date(transfer.requested_at).toLocaleString()} {transfer.notes ? `· ${transfer.notes}` : ''}
                    </div>
                  </div>
                  <div className={`${transfer.status === 'pending' ? 'flex' : 'hidden lg:flex'} flex-wrap sm:flex-nowrap items-center gap-2 w-full lg:w-auto lg:shrink-0`}>
                    <span className={`hidden lg:inline-flex px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase ${statusBadgeClass}`}>
                      {transfer.status}
                    </span>
                    {transfer.status === 'pending' && (
                      <>
                        <button type="button" disabled={busy} onClick={() => void runAction(() => reviewMemberTransfer(transfer.id, 'approve'), 'Transfer approved and member branch updated.')}
                          className="flex-1 sm:flex-initial min-h-[40px] sm:min-h-[36px] px-3 rounded-xl sm:rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer transition-colors">
                          <Check size={13} /> Approve
                        </button>
                        <button type="button" disabled={busy} onClick={() => void runAction(() => reviewMemberTransfer(transfer.id, 'reject'), 'Transfer request rejected.')}
                          className="flex-1 sm:flex-initial min-h-[40px] sm:min-h-[36px] px-3 rounded-xl sm:rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer transition-colors">
                          <X size={13} /> Reject
                        </button>
                        <button type="button" disabled={busy} onClick={() => void runAction(() => cancelMemberTransfer(transfer.id), 'Transfer request cancelled.')}
                          title="Cancel request" aria-label="Cancel request"
                          className="min-h-[40px] min-w-[40px] sm:min-h-[36px] sm:w-9 rounded-xl sm:rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-500 inline-flex items-center justify-center shrink-0 disabled:opacity-50 cursor-pointer transition-colors">
                          <Clock size={14} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        }
      </div>
    </div>
  );
};
