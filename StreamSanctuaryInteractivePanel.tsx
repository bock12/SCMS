import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Clock,
  Hand,
  Heart,
  Lock,
  Mic,
  MicOff,
  Send,
  ShieldCheck,
  Trash2,
  Users,
  X
} from 'lucide-react';
import { LiveKitStageRoom } from './LiveKitStageRoom';
import {
  cancelStreamJoinRequest,
  deleteStreamPrayerRequest,
  enterStreamStage,
  listStreamJoinRequests,
  listStreamPrayerRequests,
  submitStreamJoinRequest,
  submitStreamPrayerRequest,
  subscribeToStreamJoinRequests,
  subscribeToStreamPrayerRequests
} from './liveBroadcastService';
import type {
  Profile,
  Stream,
  StreamJoinRequest,
  StreamJoinRequestType,
  StreamPrayerPrivacy,
  StreamPrayerRequest
} from './types';

interface StreamSanctuaryInteractivePanelProps {
  stream: Stream;
  currentProfile: Profile | null;
}

const PRAYER_STATUS_STYLES: Record<string, string> = {
  pending: 'bg-slate-100 text-slate-700',
  praying: 'bg-indigo-50 text-indigo-700',
  answered: 'bg-emerald-50 text-emerald-700',
  archived: 'bg-slate-100 text-slate-500'
};

export const StreamSanctuaryInteractivePanel: React.FC<StreamSanctuaryInteractivePanelProps> = ({
  stream,
  currentProfile
}) => {
  const [prayers, setPrayers] = useState<StreamPrayerRequest[]>([]);
  const [joinRequests, setJoinRequests] = useState<StreamJoinRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [prayerTab, setPrayerTab] = useState<'shared' | 'mine'>('shared');
  const [prayerText, setPrayerText] = useState('');
  const [prayerPrivacy, setPrayerPrivacy] = useState<StreamPrayerPrivacy>('private');
  const [submittingPrayer, setSubmittingPrayer] = useState(false);
  const [deletingPrayerId, setDeletingPrayerId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [stageType, setStageType] = useState<StreamJoinRequestType>('audio');
  const [stageNote, setStageNote] = useState('');
  const [stageBusy, setStageBusy] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadInteractiveData = async () => {
    if (!currentProfile) {
      setPrayers([]);
      setJoinRequests([]);
      setLoading(false);
      return;
    }
    try {
      const [loadedPrayers, loadedStage] = await Promise.all([
        listStreamPrayerRequests(stream.id).catch(() => [] as StreamPrayerRequest[]),
        listStreamJoinRequests(stream.id).catch(() => [] as StreamJoinRequest[])
      ]);
      setPrayers(loadedPrayers);
      setJoinRequests(loadedStage);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    setErrorMsg(null);
    setNotice(null);
    setConfirmDeleteId(null);
    void loadInteractiveData();

    if (!currentProfile) return;

    const unsubPrayers = subscribeToStreamPrayerRequests(stream.id, () => {
      void listStreamPrayerRequests(stream.id)
        .then(setPrayers)
        .catch(() => undefined);
    });
    const unsubStage = subscribeToStreamJoinRequests(stream.id, () => {
      void listStreamJoinRequests(stream.id)
        .then(setJoinRequests)
        .catch(() => undefined);
    });

    return () => {
      unsubPrayers();
      unsubStage();
    };
  }, [stream.id, stream.status, stream.stage_enabled, currentProfile?.id]);

  const isLive = stream.status === 'live';
  const isStageOpen = isLive && Boolean(stream.stage_enabled);
  const canSubmitPrayer = Boolean(currentProfile) && stream.status !== 'cancelled';

  const activeStageSpeakers = joinRequests.filter(j => j.status === 'on_stage');
  const myStageRequests = currentProfile
    ? joinRequests.filter(j => j.profile_id === currentProfile.id)
    : [];
  const myActiveStageRequest = myStageRequests.find(j =>
    ['pending', 'approved', 'on_stage'].includes(j.status)
  ) || null;
  const myLatestClosedStageRequest = !myActiveStageRequest ? myStageRequests[0] || null : null;

  const myPrayers = currentProfile
    ? prayers.filter(p => p.profile_id === currentProfile.id)
    : [];
  const sharedPrayers = prayers.filter(p => p.privacy_level === 'shared' && p.status !== 'archived');

  const handleSubmitPrayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentProfile) return;
    setSubmittingPrayer(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const created = await submitStreamPrayerRequest(stream.id, prayerText, prayerPrivacy);
      setPrayers(prev => [created, ...prev.filter(item => item.id !== created.id)]);
      setPrayerText('');
      setPrayerTab(created.privacy_level === 'private' ? 'mine' : 'shared');
      setNotice(
        created.privacy_level === 'private'
          ? 'Private prayer request sent confidentially to the pastoral care team.'
          : 'Shared prayer request posted for the congregation and broadcast stewards.'
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to submit prayer request.');
    } finally {
      setSubmittingPrayer(false);
    }
  };

  const handleDeletePrayer = async (prayerId: string) => {
    setDeletingPrayerId(prayerId);
    setErrorMsg(null);
    setNotice(null);
    try {
      await deleteStreamPrayerRequest(prayerId, stream.id);
      setPrayers(prev => prev.filter(p => p.id !== prayerId));
      setConfirmDeleteId(null);
      setNotice('Prayer request removed.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to remove prayer request.');
    } finally {
      setDeletingPrayerId(null);
    }
  };

  const handleRaiseHand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentProfile || !isStageOpen) return;
    setStageBusy(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const created = await submitStreamJoinRequest(stream.id, stageType, stageNote);
      setJoinRequests(prev => [created, ...prev.filter(item => item.id !== created.id)]);
      setStageNote('');
      setNotice('Hand raised. A broadcast moderator will review your request.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to raise hand for stage participation.');
    } finally {
      setStageBusy(false);
    }
  };

  const handleCancelStage = async (requestId: string) => {
    setStageBusy(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const updated = await cancelStreamJoinRequest(requestId, stream.id);
      setJoinRequests(prev => prev.map(item => (item.id === updated.id ? updated : item)));
      setNotice(
        updated.status === 'cancelled'
          ? 'Stage participation request withdrawn.'
          : 'You have left the live stage.'
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to update stage request.');
    } finally {
      setStageBusy(false);
    }
  };

  const handleEnterStage = async (requestId: string) => {
    setStageBusy(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const updated = await enterStreamStage(requestId);
      setJoinRequests(prev => prev.map(item => (item.id === updated.id ? updated : item)));
      setNotice('Stage admission confirmed. Your participant slot is marked On Stage for the live session.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to enter stage.');
      void listStreamJoinRequests(stream.id).then(setJoinRequests).catch(() => undefined);
    } finally {
      setStageBusy(false);
    }
  };

  if (!currentProfile) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-5 text-xs text-slate-600">
        Sign in with your church member account to raise your hand for the live stage or submit prayer requests.
      </div>
    );
  }

  return (
    <div className="space-y-4 min-w-0">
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
            aria-label="Dismiss notification"
            className="p-1 opacity-70 hover:opacity-100 cursor-pointer shrink-0"
          >
            <X size={14} />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 min-w-0">
        {/* Raise-Hand Interactive Stage Panel */}
        <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4 min-w-0 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2">
                  <Hand size={16} className={isStageOpen ? 'text-indigo-600' : 'text-slate-400'} />
                  <h4 className="text-sm font-black text-slate-900">Interactive Sanctuary Stage</h4>
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  {isStageOpen
                    ? 'Raise your hand to request moderator approval to speak live with the ministry team.'
                    : isLive
                      ? 'The broadcast team has not opened Raise-Hand stage participation right now.'
                      : 'Interactive stage participation opens only while a service is live.'}
                </p>
              </div>
              <span
                className={`px-2 py-1 rounded-md text-[11px] font-bold uppercase tracking-wide shrink-0 ${
                  isStageOpen
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {isStageOpen ? 'Stage Open' : 'Stage Closed'}
              </span>
            </div>

            {/* Active Speakers on Stage */}
            <div className="bg-slate-50 rounded-xl border border-slate-100 p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <Users size={13} className="text-slate-500" />
                  <span>Active Stage Participants</span>
                </span>
                <span className="tabular-nums text-slate-800">{activeStageSpeakers.length}</span>
              </div>
              {activeStageSpeakers.length === 0 ? (
                <p className="text-[11px] text-slate-500">No guest participants on stage at this moment.</p>
              ) : (
                <ul className="space-y-1.5">
                  {activeStageSpeakers.map(speaker => (
                    <li
                      key={speaker.id}
                      className="flex items-center justify-between gap-2 text-xs bg-white rounded-lg border border-slate-200 px-2.5 py-1.5"
                    >
                      <span className="font-semibold text-slate-800 truncate">
                        {`${speaker.member_first_name || 'Member'} ${speaker.member_last_name || ''}`.trim()}
                        {speaker.profile_id === currentProfile.id ? ' (You)' : ''}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 shrink-0">
                        {speaker.request_type === 'audio_video' ? <Camera size={12} /> : <Mic size={12} />}
                        <span>{speaker.request_type === 'audio_video' ? 'Audio + Cam' : 'Audio'}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Member's Stage Request Lifecycle Controls */}
            {!isStageOpen ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-3.5 text-xs text-slate-500 flex items-center gap-2.5">
                <MicOff size={15} className="text-slate-400 shrink-0" />
                <span>
                  {isLive
                    ? 'Stage requests are paused by the pastor or media host.'
                    : 'Stage requests become available once this broadcast is live and stage access is enabled.'}
                </span>
              </div>
            ) : myActiveStageRequest ? (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-xs font-black text-slate-900">
                      {myActiveStageRequest.status === 'pending'
                        ? 'Hand Raised · Awaiting Approval'
                        : myActiveStageRequest.status === 'approved'
                          ? 'Approved · Ready to Join Stage'
                          : 'On Live Stage'}
                    </div>
                    <p className="text-[11px] text-slate-600">
                      Mode: {myActiveStageRequest.request_type === 'audio_video' ? 'Audio + Camera' : 'Audio Only'}
                      {myActiveStageRequest.status === 'approved' && myActiveStageRequest.expires_at ? (
                        <span className="tabular-nums">
                          {' '}· Expires {new Date(myActiveStageRequest.expires_at).toLocaleTimeString([], { timeStyle: 'short' })}
                        </span>
                      ) : null}
                    </p>
                    {myActiveStageRequest.note && (
                      <p className="text-[11px] text-slate-600 break-words">Note: {myActiveStageRequest.note}</p>
                    )}
                  </div>
                  <span className="px-2 py-0.5 rounded-md bg-white border border-indigo-200 text-[11px] font-bold text-indigo-700 uppercase shrink-0">
                    {myActiveStageRequest.status.replace('_', ' ')}
                  </span>
                </div>

                {myActiveStageRequest.status === 'on_stage' && (
                  <div className="pt-1">
                    <LiveKitStageRoom
                      stream={stream}
                      currentProfile={currentProfile}
                      mode="speaker"
                      joinRequest={myActiveStageRequest}
                      activeJoinRequests={activeStageSpeakers}
                      autoConnect={true}
                      onLeaveStage={() => handleCancelStage(myActiveStageRequest.id)}
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {myActiveStageRequest.status === 'approved' && (
                    <button
                      type="button"
                      disabled={stageBusy}
                      onClick={() => void handleEnterStage(myActiveStageRequest.id)}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 size={14} />
                      <span>Join Live Stage</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={stageBusy}
                    onClick={() => void handleCancelStage(myActiveStageRequest.id)}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <X size={13} />
                    <span>
                      {myActiveStageRequest.status === 'pending'
                        ? 'Withdraw Hand'
                        : myActiveStageRequest.status === 'on_stage'
                          ? 'Leave Stage'
                          : 'Decline Invitation'}
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleRaiseHand} className="space-y-3">
                {myLatestClosedStageRequest && (
                  <div
                    className={`rounded-xl border px-3 py-2 text-[11px] flex items-center justify-between gap-2 ${
                      myLatestClosedStageRequest.status === 'removed'
                        ? 'bg-rose-50 border-rose-200 text-rose-800'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    <span>
                      {myLatestClosedStageRequest.status === 'removed'
                        ? 'Your stage turn was ended by a broadcast moderator.'
                        : 'Previous stage request status:'}{' '}
                      {myLatestClosedStageRequest.status !== 'removed' && (
                        <strong className="uppercase text-slate-800">{myLatestClosedStageRequest.status}</strong>
                      )}
                    </span>
                    <span className="tabular-nums opacity-75">
                      {new Date(myLatestClosedStageRequest.updated_at).toLocaleTimeString([], { timeStyle: 'short' })}
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setStageType('audio')}
                    className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                      stageType === 'audio'
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Mic size={14} />
                    <span>Audio Only</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStageType('audio_video')}
                    className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                      stageType === 'audio_video'
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Camera size={14} />
                    <span>Audio + Camera</span>
                  </button>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-600 block mb-1">
                    Brief Note for Pastor / Moderator (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={500}
                    value={stageNote}
                    onChange={e => setStageNote(e.target.value)}
                    placeholder="e.g. Sharing a testimony or leading a prayer point"
                    className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={stageBusy}
                  className="w-full min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Hand size={14} />
                  <span>{stageBusy ? 'Submitting…' : 'Raise Hand to Join Stage'}</span>
                </button>
              </form>
            )}

            {isStageOpen && myActiveStageRequest?.status !== 'on_stage' && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-slate-800">Interactive Stage Feed</p>
                  <p className="text-[11px] text-slate-500">
                    Connect read-only to hear and see pastors and approved speakers live in the stage room.
                  </p>
                </div>
                <LiveKitStageRoom
                  stream={stream}
                  currentProfile={currentProfile}
                  mode="viewer"
                  activeJoinRequests={activeStageSpeakers}
                />
              </div>
            )}
          </div>
        </section>

        {/* Prayer Requests Panel */}
        <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2">
                <Heart size={16} className="text-rose-600" />
                <h4 className="text-sm font-black text-slate-900">Sanctuary Prayer Requests</h4>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Submit a confidential prayer directly to pastoral care or share an encouragement with the congregation.
              </p>
            </div>
          </div>

          {canSubmitPrayer && (
            <form onSubmit={handleSubmitPrayer} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPrayerPrivacy('private')}
                  className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    prayerPrivacy === 'private'
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Lock size={13} />
                  <span>Private (Pastoral)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPrayerPrivacy('shared')}
                  className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    prayerPrivacy === 'shared'
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Users size={13} />
                  <span>Shared (Church)</span>
                </button>
              </div>

              <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                <ShieldCheck size={13} className="text-slate-400 shrink-0" />
                <span>
                  {prayerPrivacy === 'private'
                    ? 'Private requests are visible only to you and authorized pastors.'
                    : 'Shared requests are visible to congregation viewers and broadcast moderators.'}
                </span>
              </div>

              <textarea
                rows={2}
                maxLength={1500}
                value={prayerText}
                onChange={e => setPrayerText(e.target.value)}
                placeholder="Write your prayer request…"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:border-indigo-500 focus:outline-none resize-none"
              />

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400 tabular-nums">{prayerText.length}/1500</span>
                <button
                  type="submit"
                  disabled={submittingPrayer || !prayerText.trim()}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send size={13} />
                  <span>{submittingPrayer ? 'Sending…' : 'Send Prayer Request'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Prayer Wall Filter */}
          <div className="space-y-2.5 pt-1 border-t border-slate-100">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => setPrayerTab('shared')}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold cursor-pointer tabular-nums ${
                  prayerTab === 'shared' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Shared Prayers ({sharedPrayers.length})
              </button>
              <button
                type="button"
                onClick={() => setPrayerTab('mine')}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold cursor-pointer tabular-nums ${
                  prayerTab === 'mine' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                My Requests ({myPrayers.length})
              </button>
            </div>

            {loading ? (
              <p className="text-xs text-slate-400 py-4 text-center">Loading prayer requests…</p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {(prayerTab === 'shared' ? sharedPrayers : myPrayers).length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">
                    {prayerTab === 'shared'
                      ? 'No shared prayer requests posted for this broadcast yet.'
                      : 'You have not submitted any prayer requests for this broadcast.'}
                  </p>
                ) : (
                  (prayerTab === 'shared' ? sharedPrayers : myPrayers).map(prayer => {
                    const isOwner = prayer.profile_id === currentProfile.id;
                    const authorName =
                      `${prayer.requester_first_name || 'Member'} ${prayer.requester_last_name || ''}`.trim();
                    return (
                      <div
                        key={prayer.id}
                        className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 font-medium">
                            <span className="font-bold text-slate-800">{isOwner ? 'You' : authorName}</span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 font-semibold">
                              {prayer.privacy_level === 'private' ? (
                                <>
                                  <Lock size={11} className="text-slate-500" />
                                  <span>Private</span>
                                </>
                              ) : (
                                <span>Shared</span>
                              )}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums inline-flex items-center gap-1">
                              <Clock size={11} />
                              {new Date(prayer.created_at).toLocaleTimeString([], { timeStyle: 'short' })}
                            </span>
                          </div>

                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide shrink-0 ${
                              PRAYER_STATUS_STYLES[prayer.status] || 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {prayer.status}
                          </span>
                        </div>

                        <p className="text-xs text-slate-800 leading-relaxed break-words">{prayer.request_text}</p>

                        {prayer.assignee_first_name && (
                          <p className="text-[11px] text-indigo-700 font-medium">
                            Stewarded by {prayer.assignee_first_name} {prayer.assignee_last_name || ''}
                          </p>
                        )}

                        {isOwner && (
                          <div className="flex items-center justify-end gap-2 pt-1">
                            {confirmDeleteId === prayer.id ? (
                              <>
                                <button
                                  type="button"
                                  disabled={deletingPrayerId === prayer.id}
                                  onClick={() => void handleDeletePrayer(prayer.id)}
                                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                >
                                  {deletingPrayerId === prayer.id ? 'Removing…' : 'Confirm Delete'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 text-[11px] font-bold cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(prayer.id)}
                                className="min-h-[32px] px-2.5 py-1 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 size={12} />
                                <span>Delete</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
