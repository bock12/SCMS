import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  CheckCircle2,
  Hand,
  Heart,
  Lock,
  Mic,
  Radio,
  ShieldAlert,
  Trash2,
  UserMinus,
  Users,
  X
} from 'lucide-react';
import { LiveKitStageRoom } from './LiveKitStageRoom';
import {
  deleteStreamPrayerRequest,
  listStreamJoinRequests,
  listStreamPrayerRequests,
  reviewStreamJoinRequest,
  setStreamStageEnabled,
  subscribeToStreamJoinRequests,
  subscribeToStreamPrayerRequests,
  updateStreamPrayerRequest
} from './liveBroadcastService';
import type {
  Profile,
  Stream,
  StreamJoinRequest,
  StreamPrayerRequest,
  StreamPrayerStatus
} from './types';

interface StreamStageAndPrayerModerationPanelProps {
  stream: Stream;
  currentProfile: Profile | null;
  canApproveStage: boolean;
  canViewPrivatePrayers: boolean;
  canManageStreams: boolean;
  onStreamUpdated: (updated: Stream) => void;
}

const PRAYER_STATUS_OPTIONS: Array<{ value: StreamPrayerStatus; label: string }> = [
  { value: 'pending', label: 'Pending' },
  { value: 'praying', label: 'Praying' },
  { value: 'answered', label: 'Answered' },
  { value: 'archived', label: 'Archived' }
];

export const StreamStageAndPrayerModerationPanel: React.FC<StreamStageAndPrayerModerationPanelProps> = ({
  stream,
  currentProfile,
  canApproveStage,
  canViewPrivatePrayers,
  canManageStreams,
  onStreamUpdated
}) => {
  const [joinRequests, setJoinRequests] = useState<StreamJoinRequest[]>([]);
  const [prayers, setPrayers] = useState<StreamPrayerRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [stageToggling, setStageToggling] = useState(false);
  const [approvalTtlMinutes, setApprovalTtlMinutes] = useState<number>(30);
  const [busyRequestId, setBusyRequestId] = useState<string | null>(null);
  const [busyPrayerId, setBusyPrayerId] = useState<string | null>(null);
  const [confirmDeletePrayerId, setConfirmDeletePrayerId] = useState<string | null>(null);
  const [prayerFilter, setPrayerFilter] = useState<'all' | 'private' | 'shared'>('all');
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadModerationQueues = async () => {
    try {
      const [loadedStage, loadedPrayers] = await Promise.all([
        listStreamJoinRequests(stream.id).catch(() => [] as StreamJoinRequest[]),
        listStreamPrayerRequests(stream.id).catch(() => [] as StreamPrayerRequest[])
      ]);
      setJoinRequests(loadedStage);
      setPrayers(loadedPrayers);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    setConfirmDeletePrayerId(null);
    void loadModerationQueues();

    const unsubStage = subscribeToStreamJoinRequests(stream.id, () => {
      void listStreamJoinRequests(stream.id).then(setJoinRequests).catch(() => undefined);
    });
    const unsubPrayers = subscribeToStreamPrayerRequests(stream.id, () => {
      void listStreamPrayerRequests(stream.id).then(setPrayers).catch(() => undefined);
    });

    return () => {
      unsubStage();
      unsubPrayers();
    };
  }, [stream.id, stream.status, stream.stage_enabled]);

  useEffect(() => {
    if (!canViewPrivatePrayers && prayerFilter === 'private') {
      setPrayerFilter('all');
    }
  }, [canViewPrivatePrayers, prayerFilter]);

  const handleToggleStage = async () => {
    if (!canApproveStage && !canManageStreams) return;
    setStageToggling(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const updated = await setStreamStageEnabled(stream.id, !stream.stage_enabled);
      onStreamUpdated(updated);
      const refreshed = await listStreamJoinRequests(stream.id).catch(() => joinRequests);
      setJoinRequests(refreshed);
      setNotice(
        updated.stage_enabled
          ? 'Interactive stage enabled for live member Raise-Hand requests.'
          : 'Interactive stage closed and active stage invites expired.'
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to update interactive stage setting.');
    } finally {
      setStageToggling(false);
    }
  };

  const handleReviewStage = async (
    requestId: string,
    decision: 'approved' | 'rejected' | 'removed'
  ) => {
    setBusyRequestId(requestId);
    setErrorMsg(null);
    setNotice(null);
    try {
      const updated = await reviewStreamJoinRequest(requestId, decision, approvalTtlMinutes);
      setJoinRequests(prev => prev.map(item => (item.id === updated.id ? updated : item)));
      setNotice(
        decision === 'approved'
          ? `Stage access approved (${approvalTtlMinutes}m window).`
          : decision === 'rejected'
            ? 'Stage request rejected.'
            : 'Participant removed from interactive stage.'
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to process stage moderation action.');
    } finally {
      setBusyRequestId(null);
    }
  };

  const handlePrayerStatusChange = async (prayerId: string, status: StreamPrayerStatus) => {
    setBusyPrayerId(prayerId);
    setErrorMsg(null);
    setNotice(null);
    try {
      const updated = await updateStreamPrayerRequest(prayerId, { status });
      setPrayers(prev => prev.map(p => (p.id === updated.id ? updated : p)));
      setNotice(`Prayer request marked as ${status}.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to update prayer request status.');
    } finally {
      setBusyPrayerId(null);
    }
  };

  const handleDeletePrayer = async (prayerId: string) => {
    setBusyPrayerId(prayerId);
    setErrorMsg(null);
    setNotice(null);
    try {
      await deleteStreamPrayerRequest(prayerId, stream.id);
      setPrayers(prev => prev.filter(p => p.id !== prayerId));
      setConfirmDeletePrayerId(null);
      setNotice('Prayer request deleted.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to delete prayer request.');
    } finally {
      setBusyPrayerId(null);
    }
  };

  const activeStageRequests = joinRequests.filter(j =>
    ['pending', 'approved', 'on_stage'].includes(j.status)
  );
  const recentStageHistory = joinRequests
    .filter(j => ['rejected', 'removed', 'expired', 'cancelled'].includes(j.status))
    .slice(0, 4);

  const privatePrayersCount = prayers.filter(p => p.privacy_level === 'private').length;
  const sharedPrayersCount = prayers.filter(p => p.privacy_level === 'shared').length;
  const visiblePrayers = prayers.filter(p => {
    if (prayerFilter === 'private') return p.privacy_level === 'private';
    if (prayerFilter === 'shared') return p.privacy_level === 'shared';
    return true;
  });

  const canEnableStageForStatus = !['ended', 'archived', 'cancelled'].includes(stream.status);

  return (
    <div className="space-y-4 sm:space-y-6 min-w-0">
      {(notice || errorMsg) && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            errorMsg
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {errorMsg ? (
              <AlertCircle size={15} className="text-rose-600 shrink-0" />
            ) : (
              <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
            )}
            <span className="break-words">{errorMsg || notice}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setNotice(null);
            }}
            aria-label="Dismiss moderation notice"
            className="p-1 opacity-70 hover:opacity-100 cursor-pointer shrink-0"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Raise-Hand Stage Moderation Card */}
      <section className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 p-4 sm:p-6 space-y-4 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Hand size={17} className="text-indigo-600" />
              <h3 className="text-sm sm:text-base font-black text-slate-900">Raise-Hand Stage Queue</h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Control live interactive participation, approve waiting speakers, or revoke active stage slots.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              value={approvalTtlMinutes}
              onChange={e => setApprovalTtlMinutes(Number(e.target.value))}
              aria-label="Stage approval duration"
              className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700"
            >
              <option value={15}>15m Invite</option>
              <option value={30}>30m Invite</option>
              <option value={60}>60m Invite</option>
            </select>

            <button
              type="button"
              disabled={stageToggling || (!canApproveStage && !canManageStreams) || (!stream.stage_enabled && !canEnableStageForStatus)}
              onClick={() => void handleToggleStage()}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 transition-colors ${
                stream.stage_enabled
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-slate-900 hover:bg-slate-800 text-white'
              }`}
            >
              {stageToggling
                ? 'Updating…'
                : stream.stage_enabled
                  ? 'Stage Enabled (Close)'
                  : 'Enable Live Stage'}
            </button>
          </div>
        </div>

        {!canEnableStageForStatus && (
          <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
            Stage access is automatically locked because this broadcast is {stream.status}.
          </p>
        )}

        {loading ? (
          <p className="text-xs text-slate-400 py-3">Loading Raise-Hand queue…</p>
        ) : activeStageRequests.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
            No pending, approved, or on-stage Raise-Hand requests right now.
          </div>
        ) : (
          <div className="space-y-2.5">
            {activeStageRequests.map(req => {
              const memberName = `${req.member_first_name || 'Member'} ${req.member_last_name || ''}`.trim();
              const isSelf = currentProfile?.id === req.profile_id;
              const isBusy = busyRequestId === req.id;

              return (
                <div
                  key={req.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-black text-slate-900 truncate">{memberName}</span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide ${
                          req.status === 'on_stage'
                            ? 'bg-emerald-100 text-emerald-800'
                            : req.status === 'approved'
                              ? 'bg-indigo-100 text-indigo-800'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {req.status.replace('_', ' ')}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-600 font-medium">
                        {req.request_type === 'audio_video' ? <Camera size={12} /> : <Mic size={12} />}
                        <span>{req.request_type === 'audio_video' ? 'Audio + Cam' : 'Audio'}</span>
                      </span>
                    </div>
                    {req.note && (
                      <p className="text-xs text-slate-600 break-words">{req.note}</p>
                    )}
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      Requested {new Date(req.created_at).toLocaleTimeString([], { timeStyle: 'short' })}
                      {req.expires_at && req.status === 'approved'
                        ? ` · Expires ${new Date(req.expires_at).toLocaleTimeString([], { timeStyle: 'short' })}`
                        : ''}
                    </p>
                    {(req.connection_state === 'grace_disconnected' || req.connection_state === 'reconnecting') && (
                      <p className="text-[11px] font-semibold text-amber-700 tabular-nums">
                        {req.connection_state === 'reconnecting'
                          ? 'Speaker reconnecting to LiveKit stage…'
                          : req.reconnect_grace_until
                            ? `Temporary drop · Grace hold until ${new Date(req.reconnect_grace_until).toLocaleTimeString([], { timeStyle: 'short' })}`
                            : 'Temporary drop · Holding stage slot briefly'}
                      </p>
                    )}
                  </div>

                  {canApproveStage ? (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {isSelf ? (
                        <span className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-bold">
                          Self-approval blocked
                        </span>
                      ) : req.status === 'pending' ? (
                        <>
                          <button
                            type="button"
                            disabled={isBusy || stream.status !== 'live' || !stream.stage_enabled}
                            onClick={() => void handleReviewStage(req.id, 'approved')}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <Check size={13} />
                            <span>Approve</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleReviewStage(req.id, 'rejected')}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-rose-50 hover:text-rose-700 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <X size={13} />
                            <span>Reject</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleReviewStage(req.id, 'removed')}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <UserMinus size={13} />
                          <span>Remove from Stage</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <span className="text-[11px] font-semibold text-slate-500">View-only</span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {recentStageHistory.length > 0 && (
          <div className="pt-2 border-t border-slate-100 space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Recent Stage Activity</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {recentStageHistory.map(item => (
                <div
                  key={item.id}
                  className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-100 flex items-center justify-between gap-2 text-[11px]"
                >
                  <span className="font-semibold text-slate-700 truncate">
                    {`${item.member_first_name || 'Member'} ${item.member_last_name || ''}`.trim()}
                  </span>
                  <span className="uppercase font-bold text-slate-500 shrink-0">{item.status}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Host LiveKit Stage Studio */}
        {currentProfile && stream.status === 'live' && (canApproveStage || canManageStreams) && (
          <div className="pt-3 border-t border-slate-100 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-2">
                  <Radio size={15} className="text-emerald-600 shrink-0" />
                  <h4 className="text-xs sm:text-sm font-black text-slate-900">LiveKit Host Stage Studio</h4>
                </div>
                <p className="text-[11px] text-slate-500">
                  Join with host audio/video controls, monitor room connections, and remove active speakers in real time.
                </p>
              </div>
              {stream.livekit_room_name && (
                <span className="text-[11px] font-mono text-slate-500 truncate max-w-full">
                  Room: {stream.livekit_room_name}
                </span>
              )}
            </div>

            <LiveKitStageRoom
              stream={stream}
              currentProfile={currentProfile}
              mode="host"
              activeJoinRequests={activeStageRequests}
              canModerateStage={canApproveStage}
              onRemoveParticipant={requestId => handleReviewStage(requestId, 'removed')}
            />
          </div>
        )}
      </section>

      {/* Prayer Request Stewardship Queue */}
      <section className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 p-4 sm:p-6 space-y-4 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Heart size={17} className="text-rose-600" />
              <h3 className="text-sm sm:text-base font-black text-slate-900">Prayer Request Stewardship</h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Respond to congregation prayer needs while preserving pastoral confidentiality boundaries.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200 shrink-0">
            <button
              type="button"
              onClick={() => setPrayerFilter('all')}
              className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer tabular-nums ${
                prayerFilter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              All ({prayers.length})
            </button>
            {canViewPrivatePrayers && (
              <button
                type="button"
                onClick={() => setPrayerFilter('private')}
                className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer tabular-nums inline-flex items-center gap-1 ${
                  prayerFilter === 'private' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                <Lock size={11} />
                <span>Private ({privatePrayersCount})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setPrayerFilter('shared')}
              className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer tabular-nums inline-flex items-center gap-1 ${
                prayerFilter === 'shared' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <Users size={11} />
              <span>Shared ({sharedPrayersCount})</span>
            </button>
          </div>
        </div>

        {!canViewPrivatePrayers && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2.5">
            <ShieldAlert size={16} className="text-amber-600 shrink-0 mt-0.5" />
            <span>
              Private pastoral prayer requests are confidential and hidden because your role holds broadcast operations without private pastoral prayer permission.
            </span>
          </div>
        )}

        {loading ? (
          <p className="text-xs text-slate-400 py-3">Loading prayer requests…</p>
        ) : visiblePrayers.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
            No prayer requests match the current filter.
          </div>
        ) : (
          <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
            {visiblePrayers.map(prayer => {
              const requesterName = `${prayer.requester_first_name || 'Member'} ${prayer.requester_last_name || ''}`.trim();
              const isBusy = busyPrayerId === prayer.id;
              const canStewardRow =
                prayer.privacy_level === 'shared'
                  ? canManageStreams || canViewPrivatePrayers || prayer.assigned_to_profile_id === currentProfile?.id
                  : canViewPrivatePrayers || prayer.assigned_to_profile_id === currentProfile?.id;
              const canDeleteRow =
                prayer.profile_id === currentProfile?.id ||
                (prayer.privacy_level === 'private' ? canViewPrivatePrayers : canViewPrivatePrayers || canManageStreams);

              return (
                <div
                  key={prayer.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-black text-slate-900">{requesterName}</span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide inline-flex items-center gap-1 ${
                          prayer.privacy_level === 'private'
                            ? 'bg-slate-900 text-white'
                            : 'bg-indigo-50 text-indigo-700'
                        }`}
                      >
                        {prayer.privacy_level === 'private' && <Lock size={10} />}
                        <span>{prayer.privacy_level}</span>
                      </span>
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        {new Date(prayer.created_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {canStewardRow ? (
                        <select
                          aria-label={`Prayer status for ${requesterName}`}
                          value={prayer.status}
                          disabled={isBusy}
                          onChange={e => void handlePrayerStatusChange(prayer.id, e.target.value as StreamPrayerStatus)}
                          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-800"
                        >
                          {PRAYER_STATUS_OPTIONS.map(opt => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] font-bold uppercase text-slate-700">
                          {prayer.status}
                        </span>
                      )}

                      {canDeleteRow && (
                        confirmDeletePrayerId === prayer.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDeletePrayer(prayer.id)}
                              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePrayerId(null)}
                              className="min-h-[34px] px-2 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 text-[11px] font-bold cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePrayerId(prayer.id)}
                            aria-label="Delete prayer request"
                            className="min-h-[34px] min-w-[34px] p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-white cursor-pointer flex items-center justify-center"
                          >
                            <Trash2 size={14} />
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-slate-800 leading-relaxed break-words">{prayer.request_text}</p>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
