import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Film,
  Plus,
  RefreshCw,
  Trash2
} from 'lucide-react';
import {
  deleteStreamRecording,
  formatStreamDuration,
  listStreamOperationalEvents,
  listStreamOperationalSummaries,
  listStreamRecordings,
  parseBroadcastMediaUrl,
  saveStreamRecording,
  subscribeToStreamOperationalEvents,
  subscribeToStreamRecordings,
  syncLiveKitStageRoom
} from './liveBroadcastService';
import type {
  Stream,
  StreamAnalyticsSummary,
  StreamOperationalEvent,
  StreamRecording,
  StreamRecordingProvider,
  StreamRecordingStatus
} from './types';

interface StreamReliabilityAndHistoryPanelProps {
  stream: Stream;
  canManageStreams: boolean;
  canApproveStage: boolean;
  onStreamUpdated?: (stream: Stream) => void;
  onPublishBroadcastReplay?: () => Promise<void> | void;
}

const PROVIDER_LABELS: Record<StreamRecordingProvider, string> = {
  livekit_egress: 'LiveKit Egress',
  youtube_dvr: 'YouTube Replay',
  obs_local: 'OBS Recording',
  manual_url: 'External Replay'
};

function formatFileSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes) || bytes <= 0) return '—';
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  return `${Math.max(1, Math.round(bytes / (1024 * 1024)))} MB`;
}

export const StreamReliabilityAndHistoryPanel: React.FC<StreamReliabilityAndHistoryPanelProps> = ({
  stream,
  canManageStreams,
  canApproveStage,
  onStreamUpdated,
  onPublishBroadcastReplay
}) => {
  const [recordings, setRecordings] = useState<StreamRecording[]>([]);
  const [events, setEvents] = useState<StreamOperationalEvent[]>([]);
  const [summary, setSummary] = useState<StreamAnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncingRoom, setSyncingRoom] = useState(false);
  const [severityFilter, setSeverityFilter] = useState<'all' | 'alerts'>('all');

  const [showAddForm, setShowAddForm] = useState(false);
  const [recTitle, setRecTitle] = useState('');
  const [recProvider, setRecProvider] = useState<StreamRecordingProvider>('manual_url');
  const [recUrl, setRecUrl] = useState('');
  const [recDurationMin, setRecDurationMin] = useState('');
  const [recPublishNow, setRecPublishNow] = useState(true);
  const [savingRec, setSavingRec] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canOperateSync = canManageStreams || canApproveStage;

  const loadData = async () => {
    try {
      const [recs, opEvents, summaries] = await Promise.all([
        listStreamRecordings(stream.id).catch(() => [] as StreamRecording[]),
        listStreamOperationalEvents(stream.id, 40).catch(() => [] as StreamOperationalEvent[]),
        listStreamOperationalSummaries(stream.id).catch(() => [] as StreamAnalyticsSummary[])
      ]);
      setRecordings(recs);
      setEvents(opEvents);
      setSummary(summaries[0] || null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    setConfirmDeleteId(null);
    void loadData();

    const unsubRecs = subscribeToStreamRecordings(stream.id, () => {
      void listStreamRecordings(stream.id).then(setRecordings).catch(() => undefined);
      void listStreamOperationalSummaries(stream.id)
        .then(rows => setSummary(rows[0] || null))
        .catch(() => undefined);
    });
    const unsubEvents = subscribeToStreamOperationalEvents(stream.id, () => {
      void listStreamOperationalEvents(stream.id, 40).then(setEvents).catch(() => undefined);
      void listStreamOperationalSummaries(stream.id)
        .then(rows => setSummary(rows[0] || null))
        .catch(() => undefined);
    });

    return () => {
      unsubRecs();
      unsubEvents();
    };
  }, [stream.id, stream.status, stream.stage_enabled]);

  const handleReconcileRoom = async () => {
    if (!canOperateSync) return;
    setSyncingRoom(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const result = await syncLiveKitStageRoom(stream.id);
      const r = result.reconciliation;
      onStreamUpdated?.({
        ...stream,
        livekit_room_status: r.room_status,
        livekit_active_participants: r.active_participants,
        livekit_last_synced_at: r.synced_at
      });
      await loadData();
      setNotice(
        `Room reconciled (${r.room_status}) · ${r.active_participants} active · ${r.grace_disconnected} in grace · ${r.expired_requests} expired.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to synchronize LiveKit room state.');
    } finally {
      setSyncingRoom(false);
    }
  };

  const handleCreateRecording = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageStreams) return;
    setSavingRec(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const parsedDurationSecs =
        recDurationMin.trim() && Number.isFinite(Number(recDurationMin))
          ? Math.max(0, Math.round(Number(recDurationMin) * 60))
          : null;

      await saveStreamRecording({
        stream_id: stream.id,
        recording_title: recTitle.trim(),
        provider: recProvider,
        playback_url: recUrl.trim() || null,
        status: recUrl.trim() ? 'ready' : ('processing' as StreamRecordingStatus),
        duration_seconds: parsedDurationSecs,
        is_published: recPublishNow && Boolean(recUrl.trim())
      });

      setRecTitle('');
      setRecUrl('');
      setRecDurationMin('');
      setShowAddForm(false);
      setNotice('Recording archive entry saved.');
      await loadData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to save broadcast recording.');
    } finally {
      setSavingRec(false);
    }
  };

  const handleToggleRecordingPublished = async (rec: StreamRecording) => {
    if (!canManageStreams) return;
    setErrorMsg(null);
    setNotice(null);
    try {
      await saveStreamRecording({
        id: rec.id,
        stream_id: rec.stream_id,
        recording_title: rec.recording_title,
        provider: rec.provider,
        playback_url: rec.playback_url || null,
        status: rec.status === 'processing' && rec.playback_url ? 'ready' : rec.status,
        duration_seconds: rec.duration_seconds ?? null,
        file_size_bytes: rec.file_size_bytes ?? null,
        is_published: !rec.is_published,
        external_egress_id: rec.external_egress_id || null,
        metadata: rec.metadata
      });
      setNotice(
        !rec.is_published
          ? 'Recording published to member Past Videos.'
          : 'Recording unpublished from Past Videos.'
      );
      await loadData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to update recording publish state.');
    }
  };

  const handleDeleteRecording = async (recordingId: string) => {
    if (!canManageStreams) return;
    setErrorMsg(null);
    setNotice(null);
    try {
      await deleteStreamRecording(recordingId, stream.id);
      setConfirmDeleteId(null);
      setNotice('Recording entry deleted.');
      await loadData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to delete recording.');
    }
  };

  const visibleEvents =
    severityFilter === 'alerts'
      ? events.filter(ev => ev.severity === 'warning' || ev.severity === 'error')
      : events;

  const roomStatus = summary?.livekit_room_status || stream.livekit_room_status || 'idle';
  const lastSync = summary?.livekit_last_synced_at || stream.livekit_last_synced_at;
  const lastWebhook = summary?.livekit_last_webhook_at || stream.livekit_last_webhook_at;

  return (
    <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 shadow-sm p-4 sm:p-6 space-y-5 min-w-0">
      {/* Header + Room Reconciliation Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
            <Activity size={15} className="text-indigo-600 shrink-0" />
            <span>Reliability, Analytics &amp; Recordings Archive</span>
          </div>
          <p className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
            <span>
              LiveKit Room:{' '}
              <strong className={roomStatus === 'reconciled_error' ? 'text-amber-700' : 'text-slate-800'}>
                {roomStatus}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>{summary?.livekit_active_participants ?? stream.livekit_active_participants ?? 0} in room</span>
            {lastWebhook && (
              <>
                <span aria-hidden="true">·</span>
                <span>Webhook {new Date(lastWebhook).toLocaleTimeString([], { timeStyle: 'short' })}</span>
              </>
            )}
            {lastSync && (
              <>
                <span aria-hidden="true">·</span>
                <span>Synced {new Date(lastSync).toLocaleTimeString([], { timeStyle: 'short' })}</span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canOperateSync && (
            <button
              type="button"
              disabled={syncingRoom}
              onClick={() => void handleReconcileRoom()}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw size={13} className={syncingRoom ? 'animate-spin text-indigo-600' : ''} />
              <span>{syncingRoom ? 'Reconciling…' : 'Reconcile LiveKit State'}</span>
            </button>
          )}
        </div>
      </div>

      {(summary?.last_error || stream.last_error) && (
        <div className="p-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs font-medium flex items-start gap-2">
          <AlertCircle size={15} className="text-amber-600 shrink-0 mt-0.5" />
          <span className="break-words">{summary?.last_error || stream.last_error}</span>
        </div>
      )}

      {notice && (
        <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-900 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-900 text-xs font-bold flex items-center gap-2">
          <AlertCircle size={15} className="text-rose-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Real Authoritative Broadcast Analytics Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 min-w-0">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">Views</span>
          <span className="text-lg font-black text-slate-900 tabular-nums mt-0.5 block">
            {(summary?.view_count ?? stream.view_count ?? 0).toLocaleString()}
          </span>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 min-w-0">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">Peak Reach</span>
          <span className="text-lg font-black text-slate-900 tabular-nums mt-0.5 block">
            {(summary?.peak_concurrent_viewers ?? stream.peak_concurrent_viewers ?? stream.view_count ?? 0).toLocaleString()}
          </span>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 min-w-0">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">Duration</span>
          <span className="text-lg font-black text-slate-900 tabular-nums mt-0.5 block">
            {formatStreamDuration(summary?.duration_seconds)}
          </span>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 min-w-0">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">Chat</span>
          <span className="text-lg font-black text-slate-900 tabular-nums mt-0.5 block">
            {(summary?.chat_messages_count ?? 0).toLocaleString()}
          </span>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 min-w-0">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">Prayers</span>
          <span className="text-lg font-black text-slate-900 tabular-nums mt-0.5 block">
            {(summary?.prayer_requests_count ?? 0).toLocaleString()}
          </span>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 min-w-0">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">Stage Turns</span>
          <span className="text-lg font-black text-slate-900 tabular-nums mt-0.5 block">
            {(summary?.stage_participants_count ?? 0).toLocaleString()}
          </span>
        </div>
      </div>

      {/* Recordings & Broadcast Replay Archive */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <Film size={15} className="text-indigo-600" />
            <span>Recordings &amp; Replay Archive ({recordings.length})</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canManageStreams && stream.status === 'ended' && onPublishBroadcastReplay && (
              <button
                type="button"
                onClick={() => void onPublishBroadcastReplay()}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                Publish Service to Past Videos
              </button>
            )}
            {canManageStreams && (
              <button
                type="button"
                onClick={() => setShowAddForm(v => !v)}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus size={13} />
                <span>{showAddForm ? 'Close Form' : 'Add Recording'}</span>
              </button>
            )}
          </div>
        </div>

        {showAddForm && canManageStreams && (
          <form onSubmit={handleCreateRecording} className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase text-slate-500 block">Recording Title</label>
                <input
                  type="text"
                  required
                  value={recTitle}
                  onChange={e => setRecTitle(e.target.value)}
                  placeholder={`${stream.title} — Full Replay`}
                  className="w-full min-h-[38px] px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase text-slate-500 block">Source Provider</label>
                <select
                  value={recProvider}
                  onChange={e => setRecProvider(e.target.value as StreamRecordingProvider)}
                  className="w-full min-h-[38px] px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:border-indigo-500 focus:outline-none"
                >
                  <option value="manual_url">External / Replay Link</option>
                  <option value="youtube_dvr">YouTube DVR Replay</option>
                  <option value="obs_local">OBS Master Upload</option>
                  <option value="livekit_egress">LiveKit Egress Archive</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase text-slate-500 block">Playback URL (https://)</label>
                <input
                  type="url"
                  value={recUrl}
                  onChange={e => setRecUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full min-h-[38px] px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase text-slate-500 block">Duration (Minutes)</label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={recDurationMin}
                  onChange={e => setRecDurationMin(e.target.value)}
                  placeholder="e.g. 75"
                  className="w-full min-h-[38px] px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs tabular-nums focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={recPublishNow}
                  onChange={e => setRecPublishNow(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Publish immediately to member Past Videos library</span>
              </label>

              <button
                type="submit"
                disabled={savingRec}
                className="min-h-[38px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {savingRec ? 'Saving…' : 'Save Recording'}
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <p className="text-xs text-slate-400">Loading recording archive…</p>
        ) : recordings.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500">
            No recording assets linked yet. LiveKit Egress webhooks or manual replay uploads for this service will appear here.
          </div>
        ) : (
          <div className="space-y-2">
            {recordings.map(rec => {
              const mediaPreview = rec.playback_url
                ? parseBroadcastMediaUrl(rec.playback_url, 'custom')
                : null;
              return (
                <div
                  key={rec.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="text-xs font-bold text-slate-900 truncate">{rec.recording_title}</div>
                    <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                      <span className="font-semibold text-slate-700">{PROVIDER_LABELS[rec.provider]}</span>
                      <span aria-hidden="true">·</span>
                      <span className={rec.status === 'failed' ? 'text-rose-700 font-semibold uppercase' : 'uppercase'}>
                        {rec.status}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Duration {formatStreamDuration(rec.duration_seconds)}</span>
                      {rec.file_size_bytes ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{formatFileSize(rec.file_size_bytes)}</span>
                        </>
                      ) : null}
                      <span aria-hidden="true">·</span>
                      <span className={rec.is_published ? 'text-emerald-700 font-semibold' : 'text-slate-500'}>
                        {rec.is_published ? 'Published in Past Videos' : 'Unpublished Draft'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {mediaPreview?.valid && mediaPreview.watchUrl && (
                      <a
                        href={mediaPreview.watchUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <span>Open</span>
                        <ExternalLink size={12} />
                      </a>
                    )}
                    {canManageStreams && (
                      <button
                        type="button"
                        onClick={() => void handleToggleRecordingPublished(rec)}
                        className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap ${
                          rec.is_published
                            ? 'border border-slate-200 bg-white hover:bg-slate-100 text-slate-700'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        }`}
                      >
                        {rec.is_published ? 'Unpublish' : 'Publish to Past Videos'}
                      </button>
                    )}
                    {canManageStreams && (
                      confirmDeleteId === rec.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDeleteRecording(rec.id)}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 text-slate-600 text-xs font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(rec.id)}
                          aria-label={`Delete recording ${rec.recording_title}`}
                          className="min-w-[34px] min-h-[34px] p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-200 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      )
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Operational Health & Webhook Log */}
      <div className="space-y-2.5 pt-2 border-t border-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-slate-800">
            Operational Event &amp; Webhook Monitor ({visibleEvents.length})
          </div>
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setSeverityFilter('all')}
              className={`px-2.5 py-1 rounded-md cursor-pointer ${
                severityFilter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setSeverityFilter('alerts')}
              className={`px-2.5 py-1 rounded-md cursor-pointer tabular-nums ${
                severityFilter === 'alerts' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Warnings &amp; Errors ({(summary?.warning_events_count ?? 0) + (summary?.error_events_count ?? 0)})
            </button>
          </div>
        </div>

        {visibleEvents.length === 0 ? (
          <p className="text-xs text-slate-400 py-2">
            No operational events recorded for this filter yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden max-h-64 overflow-y-auto">
            {visibleEvents.map(ev => (
              <div key={ev.id} className="px-3.5 py-2.5 text-xs flex items-start justify-between gap-3 bg-white">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                    <span
                      className={`uppercase font-black ${
                        ev.severity === 'error'
                          ? 'text-rose-700'
                          : ev.severity === 'warning'
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                      }`}
                    >
                      {ev.severity}
                    </span>
                    <span className="text-slate-400" aria-hidden="true">·</span>
                    <span className="text-slate-600 font-mono">{ev.event_type}</span>
                    <span className="text-slate-400" aria-hidden="true">·</span>
                    <span className="text-slate-500">{ev.source}</span>
                  </div>
                  <p className="text-slate-800 break-words">{ev.message}</p>
                </div>
                <span className="text-[11px] text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                  {new Date(ev.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
