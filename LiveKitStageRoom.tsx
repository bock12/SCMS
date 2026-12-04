import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import '@livekit/components-styles';
import {
  ConnectionState,
  DisconnectButton,
  LiveKitRoom,
  MediaDeviceSelect,
  ParticipantTile,
  RoomAudioRenderer,
  StartAudio,
  TrackToggle,
  useConnectionState,
  useLocalParticipant,
  useParticipants,
  useRoomContext,
  useTracks
} from '@livekit/components-react';
import {
  ConnectionState as LiveKitConnectionState,
  DisconnectReason,
  MediaDeviceFailure,
  Track
} from 'livekit-client';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  RefreshCw,
  Settings2,
  ShieldCheck,
  UserMinus,
  Users,
  Volume2,
  WifiOff
} from 'lucide-react';
import {
  reportStreamParticipantConnection,
  requestLiveKitStageToken
} from './liveBroadcastService';
import type {
  LiveKitStageRole,
  LiveKitStageTokenResponse,
  Profile,
  Stream,
  StreamJoinRequest
} from './types';

export interface LiveKitStageRoomProps {
  stream: Stream;
  currentProfile: Profile;
  mode: LiveKitStageRole;
  joinRequest?: StreamJoinRequest | null;
  activeJoinRequests?: StreamJoinRequest[];
  canModerateStage?: boolean;
  onRemoveParticipant?: (requestId: string) => Promise<void> | void;
  onLeaveStage?: () => Promise<void> | void;
  autoConnect?: boolean;
}

export function evaluateLiveKitStageTermination(params: {
  stream: Pick<Stream, 'status' | 'stage_enabled'>;
  mode: LiveKitStageRole;
  joinRequest?: Pick<StreamJoinRequest, 'id' | 'status' | 'expires_at'> | null;
}): { shouldDisconnect: boolean; reason: string | null } {
  const { stream, mode, joinRequest } = params;

  if (stream.status !== 'live') {
    return {
      shouldDisconnect: true,
      reason: 'Broadcast has ended — live stage disconnected.'
    };
  }

  if (!stream.stage_enabled && mode !== 'host') {
    return {
      shouldDisconnect: true,
      reason: 'Interactive stage was closed by the broadcast host.'
    };
  }

  if (mode === 'speaker') {
    if (!joinRequest) {
      return {
        shouldDisconnect: true,
        reason: 'Your stage participation slot is no longer active.'
      };
    }
    if (joinRequest.status === 'removed') {
      return {
        shouldDisconnect: true,
        reason: 'You were removed from the stage by a moderator.'
      };
    }
    if (joinRequest.status === 'rejected') {
      return {
        shouldDisconnect: true,
        reason: 'Your stage participation request was declined.'
      };
    }
    if (joinRequest.status === 'expired') {
      return {
        shouldDisconnect: true,
        reason: 'Your approved stage turn expired.'
      };
    }
    if (joinRequest.status === 'cancelled') {
      return {
        shouldDisconnect: true,
        reason: 'You left the interactive stage.'
      };
    }
    if (joinRequest.status !== 'approved' && joinRequest.status !== 'on_stage') {
      return {
        shouldDisconnect: true,
        reason: 'Stage permission is no longer active.'
      };
    }
  }

  return { shouldDisconnect: false, reason: null };
}

export function evaluateLiveKitDisconnectRecovery(params: {
  reason?: DisconnectReason | string;
  stream: Pick<Stream, 'status' | 'stage_enabled'>;
  mode: LiveKitStageRole;
  joinRequest?: Pick<StreamJoinRequest, 'id' | 'status' | 'expires_at'> | null;
}): {
  recoverable: boolean;
  telemetryState: 'dropped' | 'offline';
  severity: 'info' | 'warning' | 'error';
  message: string;
} {
  const { reason, stream, mode, joinRequest } = params;

  if (reason === DisconnectReason.PARTICIPANT_REMOVED || reason === 'PARTICIPANT_REMOVED') {
    return {
      recoverable: false,
      telemetryState: 'offline',
      severity: 'info',
      message: 'You were disconnected because a moderator removed you from the live stage.'
    };
  }

  if (reason === DisconnectReason.CLIENT_INITIATED || reason === 'CLIENT_INITIATED') {
    return {
      recoverable: false,
      telemetryState: 'offline',
      severity: 'info',
      message: 'You disconnected from the live stage.'
    };
  }

  const eligibility = evaluateLiveKitStageTermination({ stream, mode, joinRequest });
  if (eligibility.shouldDisconnect) {
    return {
      recoverable: false,
      telemetryState: 'offline',
      severity: reason === DisconnectReason.ROOM_DELETED || reason === 'ROOM_DELETED' ? 'warning' : 'info',
      message: eligibility.reason || 'The live stage session ended.'
    };
  }

  if (reason === DisconnectReason.ROOM_DELETED || reason === 'ROOM_DELETED') {
    return {
      recoverable: true,
      telemetryState: 'dropped',
      severity: 'warning',
      message: 'Live stage room interrupted while broadcast is active. Click Reconnect to rejoin.'
    };
  }

  return {
    recoverable: true,
    telemetryState: 'dropped',
    severity: 'warning',
    message:
      mode === 'speaker'
        ? 'Network connection dropped unexpectedly. Your approved speaker slot is preserved for a 90-second reconnection grace window.'
        : 'Stage connection dropped unexpectedly. Click Reconnect to rejoin the live room.'
  };
}

function formatCountdown(seconds: number | null): string {
  if (seconds === null || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function describeMediaFailure(failure?: MediaDeviceFailure, kind?: MediaDeviceKind): string {
  const deviceLabel = kind === 'videoinput' ? 'camera' : kind === 'audioinput' ? 'microphone' : 'microphone or camera';
  if (failure === MediaDeviceFailure.PermissionDenied) {
    return `Browser permission denied for ${deviceLabel}. Allow device access in your browser site settings and reconnect.`;
  }
  if (failure === MediaDeviceFailure.DeviceInUse) {
    return `Your ${deviceLabel} is currently in use by another application. Close the other app or pick another device.`;
  }
  if (failure === MediaDeviceFailure.NotFound) {
    return `No ${deviceLabel} was detected on this device. Connect a device or switch audio/video source.`;
  }
  return `Unable to access ${deviceLabel}. Check browser media permissions and try again.`;
}

interface StageRoomInnerProps {
  session: LiveKitStageTokenResponse;
  streamId: string;
  currentProfile: Profile;
  activeJoinRequests: StreamJoinRequest[];
  canModerateStage: boolean;
  secondsRemaining: number | null;
  forceDisconnectSignal: boolean;
  onRemoveParticipant?: (requestId: string) => Promise<void> | void;
  onLeaveStage?: () => Promise<void> | void;
  onDeviceWarning: (message: string) => void;
}

const StageRoomInner: React.FC<StageRoomInnerProps> = ({
  session,
  streamId,
  currentProfile,
  activeJoinRequests,
  canModerateStage,
  secondsRemaining,
  forceDisconnectSignal,
  onRemoveParticipant,
  onLeaveStage,
  onDeviceWarning
}) => {
  const room = useRoomContext();
  const connectionState = useConnectionState();
  const participants = useParticipants();
  const { localParticipant } = useLocalParticipant();
  const [showDeviceMenu, setShowDeviceMenu] = useState(false);
  const [removingRequestId, setRemovingRequestId] = useState<string | null>(null);
  const prevConnStateRef = useRef<LiveKitConnectionState | null>(null);

  const trackRefs = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false }
    ],
    { onlySubscribed: false }
  );

  // Sync WebRTC Reconnecting / Connected transitions to PostgreSQL telemetry
  useEffect(() => {
    const prev = prevConnStateRef.current;
    prevConnStateRef.current = connectionState;
    if (prev === null) {
      if (connectionState === LiveKitConnectionState.Connected && session.stageRole !== 'viewer') {
        void reportStreamParticipantConnection(
          streamId,
          'connected',
          `${session.stageRole} connected to LiveKit stage.`,
          'info'
        ).catch(() => undefined);
      }
      return;
    }
    if (connectionState === LiveKitConnectionState.Reconnecting && prev !== LiveKitConnectionState.Reconnecting) {
      void reportStreamParticipantConnection(
        streamId,
        'reconnecting',
        'WebRTC signal temporarily lost; automatic LiveKit reconnection in progress.',
        'warning'
      ).catch(() => undefined);
    } else if (
      connectionState === LiveKitConnectionState.Connected &&
      prev === LiveKitConnectionState.Reconnecting
    ) {
      void reportStreamParticipantConnection(
        streamId,
        'connected',
        'Stage participant recovered WebRTC connection.',
        'info'
      ).catch(() => undefined);
    }
  }, [connectionState, streamId, session.stageRole]);

  // Immediately stop local tracks and disconnect if parent termination signal activates
  useEffect(() => {
    if (!forceDisconnectSignal) return;
    try {
      void room.localParticipant.setMicrophoneEnabled(false).catch(() => undefined);
      void room.localParticipant.setCameraEnabled(false).catch(() => undefined);
      void room.disconnect(true);
    } catch {
      // Ignore disconnect errors during teardown
    }
  }, [forceDisconnectSignal, room]);

  // Also ensure local capture tracks stop cleanly on unmount
  useEffect(() => {
    return () => {
      try {
        void room.localParticipant.setMicrophoneEnabled(false).catch(() => undefined);
        void room.localParticipant.setCameraEnabled(false).catch(() => undefined);
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [room]);

  const canUseMic =
    session.stageRole !== 'viewer' &&
    session.canPublish &&
    session.canPublishSources.includes('microphone');
  const canUseCamera =
    session.stageRole !== 'viewer' &&
    session.canPublish &&
    session.canPublishSources.includes('camera');

  const requestByProfileId = useMemo(() => {
    const map = new Map<string, StreamJoinRequest>();
    activeJoinRequests.forEach(req => {
      if (['on_stage', 'approved'].includes(req.status)) {
        map.set(req.profile_id, req);
      }
    });
    return map;
  }, [activeJoinRequests]);

  const handleModeratorRemove = async (reqId: string) => {
    if (!onRemoveParticipant) return;
    setRemovingRequestId(reqId);
    try {
      await onRemoveParticipant(reqId);
    } finally {
      setRemovingRequestId(null);
    }
  };

  const handleManualLeave = () => {
    try {
      void room.localParticipant.setMicrophoneEnabled(false).catch(() => undefined);
      void room.localParticipant.setCameraEnabled(false).catch(() => undefined);
      void room.disconnect(true);
    } catch {
      // Ignore cleanup errors
    }
    void reportStreamParticipantConnection(
      streamId,
      'offline',
      `${session.stageRole} manually left stage.`,
      'info'
    ).catch(() => undefined);
    void onLeaveStage?.();
  };

  return (
    <div className="bg-slate-950 text-white rounded-2xl border border-slate-800 overflow-hidden">
      <RoomAudioRenderer />

      {/* Top Room Header Bar */}
      <div className="px-4 py-3 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs min-w-0">
          <span
            className={`inline-flex items-center gap-1.5 font-bold ${
              connectionState === LiveKitConnectionState.Connected
                ? 'text-emerald-400'
                : connectionState === LiveKitConnectionState.Reconnecting
                  ? 'text-amber-400'
                  : 'text-slate-300'
            }`}
          >
            <Radio size={13} />
            <ConnectionState />
          </span>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span className="font-semibold text-slate-200">
            {session.stageRole === 'host'
              ? 'Host Studio'
              : session.stageRole === 'speaker'
                ? 'On Stage Speaker'
                : 'Stage Audience'}
          </span>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span className="inline-flex items-center gap-1 text-slate-300 tabular-nums">
            <Users size={13} />
            <span>{participants.length} in room</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {secondsRemaining !== null && (
            <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
              Token {formatCountdown(secondsRemaining)}
            </span>
          )}
          <StartAudio
            label="Enable Audio"
            className="min-h-[34px] px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
          />
        </div>
      </div>

      {connectionState === LiveKitConnectionState.Reconnecting && (
        <div className="px-4 py-2.5 bg-amber-950/80 border-b border-amber-800/60 text-amber-200 text-xs font-semibold flex items-center gap-2">
          <RefreshCw size={14} className="animate-spin shrink-0 text-amber-400" />
          <span>Network instability detected — reconnecting your live stage session automatically…</span>
        </div>
      )}

      {/* Video & Placeholder Stage Tiles */}
      <div className="p-3 sm:p-4 space-y-3">
        {trackRefs.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-center text-xs text-slate-400">
            Connected to LiveKit room. Waiting for stage speakers to share audio or video.
          </div>
        ) : (
          <div
            className={`grid gap-3 ${
              trackRefs.length === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
            }`}
          >
            {trackRefs.map(trackRef => (
              <div
                key={`${trackRef.participant.identity}-${trackRef.source}`}
                className="relative rounded-xl overflow-hidden border border-slate-800 bg-slate-900 aspect-video min-h-[160px]"
              >
                <ParticipantTile trackRef={trackRef} className="w-full h-full" />
              </div>
            ))}
          </div>
        )}

        {/* Participant Roster with Speaking State & Moderator Removal */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 uppercase tracking-wider">
            <span>Connected Room Roster</span>
            <span className="tabular-nums">{participants.length}</span>
          </div>
          <ul className="space-y-1.5">
            {participants.map(participant => {
              const isLocal = participant.identity === localParticipant.identity;
              const matchedRequest = requestByProfileId.get(participant.identity);
              const isSpeakerActive = participant.isSpeaking;
              const isMicEnabled = participant.isMicrophoneEnabled;
              const isCamEnabled = participant.isCameraEnabled;
              const displayName =
                participant.name ||
                (matchedRequest
                  ? `${matchedRequest.member_first_name || 'Member'} ${matchedRequest.member_last_name || ''}`.trim()
                  : isLocal
                    ? `${currentProfile.first_name} ${currentProfile.last_name}`.trim()
                    : 'Participant');

              return (
                <li
                  key={participant.identity}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-950/80 border border-slate-800 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isSpeakerActive ? 'bg-emerald-400' : 'bg-slate-600'
                      }`}
                    />
                    <span className="font-semibold text-slate-100 truncate">
                      {displayName}
                      {isLocal ? ' (You)' : ''}
                    </span>
                    {matchedRequest && (
                      <span className="text-[11px] font-semibold text-indigo-300">
                        {matchedRequest.request_type === 'audio_video' ? 'Stage Video' : 'Stage Audio'}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-300">
                      {isMicEnabled ? (
                        <Mic size={12} className="text-emerald-400" />
                      ) : (
                        <MicOff size={12} className="text-slate-500" />
                      )}
                      {isCamEnabled && <Camera size={12} className="text-indigo-400" />}
                    </span>

                    {canModerateStage &&
                      session.stageRole === 'host' &&
                      !isLocal &&
                      participant.identity !== currentProfile.id &&
                      matchedRequest &&
                      onRemoveParticipant && (
                        <button
                          type="button"
                          disabled={removingRequestId === matchedRequest.id}
                          onClick={() => void handleModeratorRemove(matchedRequest.id)}
                          className="min-h-[32px] px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <UserMinus size={12} />
                          <span>{removingRequestId === matchedRequest.id ? 'Removing…' : 'Remove'}</span>
                        </button>
                      )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Media Controls & Disconnect */}
        <div className="pt-1 flex flex-wrap items-center justify-between gap-2.5">
          {canUseMic || canUseCamera ? (
            <div className="flex flex-wrap items-center gap-2">
              {canUseMic && (
                <TrackToggle
                  source={Track.Source.Microphone}
                  onDeviceError={err =>
                    onDeviceWarning(err?.message || 'Unable to toggle microphone device.')
                  }
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold inline-flex items-center gap-1.5 border border-slate-700 cursor-pointer"
                />
              )}
              {canUseCamera && (
                <TrackToggle
                  source={Track.Source.Camera}
                  onDeviceError={err =>
                    onDeviceWarning(err?.message || 'Unable to toggle camera device.')
                  }
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold inline-flex items-center gap-1.5 border border-slate-700 cursor-pointer"
                />
              )}
              <button
                type="button"
                onClick={() => setShowDeviceMenu(v => !v)}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Settings2 size={13} />
                <span>Devices</span>
              </button>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 text-xs text-slate-300">
              <Volume2 size={14} className="text-emerald-400 shrink-0" />
              <span>Listening &amp; watching live stage (view-only subscriber)</span>
            </div>
          )}

          <DisconnectButton
            onClick={handleManualLeave}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <PhoneOff size={13} />
            <span>{session.stageRole === 'speaker' ? 'Leave Live Stage' : 'Disconnect'}</span>
          </DisconnectButton>
        </div>

        {/* Device Selector Popover */}
        {showDeviceMenu && (canUseMic || canUseCamera) && (
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {canUseMic && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">Microphone Input</p>
                <MediaDeviceSelect
                  kind="audioinput"
                  onDeviceSelectError={err =>
                    onDeviceWarning(err?.message || 'Unable to switch microphone device.')
                  }
                  className="space-y-1 text-xs text-slate-200"
                />
              </div>
            )}
            {canUseCamera && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">Camera Input</p>
                <MediaDeviceSelect
                  kind="videoinput"
                  onDeviceSelectError={err =>
                    onDeviceWarning(err?.message || 'Unable to switch camera device.')
                  }
                  className="space-y-1 text-xs text-slate-200"
                />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export const LiveKitStageRoom: React.FC<LiveKitStageRoomProps> = ({
  stream,
  currentProfile,
  mode,
  joinRequest = null,
  activeJoinRequests = [],
  canModerateStage = false,
  onRemoveParticipant,
  onLeaveStage,
  autoConnect = false
}) => {
  const [session, setSession] = useState<LiveKitStageTokenResponse | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState<number | null>(null);
  const [forceDisconnectSignal, setForceDisconnectSignal] = useState(false);
  const [removingRequestId, setRemovingRequestId] = useState<string | null>(null);
  const [recoverableDrop, setRecoverableDrop] = useState(false);
  const [networkOffline, setNetworkOffline] = useState(
    typeof navigator !== 'undefined' && navigator.onLine === false
  );

  const autoConnectKeyRef = useRef<string | null>(null);
  const refreshAttemptedForExpiryRef = useRef<string | null>(null);
  const manualDisconnectRef = useRef(false);

  const termination = useMemo(
    () => evaluateLiveKitStageTermination({ stream, mode, joinRequest }),
    [stream.status, stream.stage_enabled, mode, joinRequest?.id, joinRequest?.status, joinRequest?.expires_at]
  );

  const connectToStage = useCallback(async () => {
    const check = evaluateLiveKitStageTermination({ stream, mode, joinRequest });
    if (check.shouldDisconnect) {
      setErrorMsg(check.reason || 'Stage connection is not available right now.');
      setRecoverableDrop(false);
      return;
    }

    setConnecting(true);
    setErrorMsg(null);
    setStatusNotice(null);
    setRecoverableDrop(false);
    setForceDisconnectSignal(false);
    manualDisconnectRef.current = false;
    try {
      const issued = await requestLiveKitStageToken(stream.id, mode);
      setSession(issued);
      refreshAttemptedForExpiryRef.current = null;
      const msLeft = Math.max(0, new Date(issued.expiresAt).getTime() - Date.now());
      setSecondsRemaining(Math.floor(msLeft / 1000));
    } catch (err: any) {
      setSession(null);
      setErrorMsg(err?.message || 'Unable to authorize LiveKit stage session.');
    } finally {
      setConnecting(false);
    }
  }, [stream, mode, joinRequest]);

  // Monitor browser offline/online state cleanly during active stage sessions
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOffline = () => {
      setNetworkOffline(true);
      if (session) {
        void reportStreamParticipantConnection(
          stream.id,
          'reconnecting',
          'Device network connection lost while in live stage.',
          'warning'
        ).catch(() => undefined);
      }
    };
    const handleOnline = () => {
      setNetworkOffline(false);
      if (recoverableDrop && !termination.shouldDisconnect && !manualDisconnectRef.current) {
        setStatusNotice('Network connection restored. Ready to rejoin the live stage.');
      }
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [session, recoverableDrop, termination.shouldDisconnect, stream.id]);

  // Auto-connect once for the active turn/session when requested
  useEffect(() => {
    if (!autoConnect || session || connecting || termination.shouldDisconnect || recoverableDrop) return;
    const key = `${stream.id}:${mode}:${joinRequest?.id || 'none'}:${joinRequest?.status || 'none'}`;
    if (autoConnectKeyRef.current === key) return;
    autoConnectKeyRef.current = key;
    void connectToStage();
  }, [
    autoConnect,
    session,
    connecting,
    termination.shouldDisconnect,
    recoverableDrop,
    stream.id,
    mode,
    joinRequest?.id,
    joinRequest?.status,
    connectToStage
  ]);

  // Reset auto-connect guard cleanly if stream or mode changes
  useEffect(() => {
    setSession(null);
    setForceDisconnectSignal(false);
    setSecondsRemaining(null);
    setRecoverableDrop(false);
    autoConnectKeyRef.current = null;
    manualDisconnectRef.current = false;
  }, [stream.id, mode]);

  // Immediately terminate active stage session when stream ends, stage closes, or speaker is removed
  useEffect(() => {
    if (!termination.shouldDisconnect) return;

    setRecoverableDrop(false);
    if (!session) return;

    setForceDisconnectSignal(true);
    setSession(null);
    setSecondsRemaining(null);
    if (joinRequest?.status === 'cancelled') {
      setStatusNotice(termination.reason);
      setErrorMsg(null);
    } else {
      setErrorMsg(termination.reason || 'Stage session disconnected.');
    }
  }, [session, termination.shouldDisconnect, termination.reason, joinRequest?.status]);

  // Token expiry countdown & silent refresh before short-lived token lapses
  useEffect(() => {
    if (!session) {
      setSecondsRemaining(null);
      return;
    }

    const tick = () => {
      const msLeft = new Date(session.expiresAt).getTime() - Date.now();
      const secs = Math.max(0, Math.floor(msLeft / 1000));
      setSecondsRemaining(secs);

      if (secs <= 45 && session.configured && refreshAttemptedForExpiryRef.current !== session.expiresAt) {
        refreshAttemptedForExpiryRef.current = session.expiresAt;
        const stillEligible = !evaluateLiveKitStageTermination({ stream, mode, joinRequest }).shouldDisconnect;
        if (stillEligible) {
          void requestLiveKitStageToken(stream.id, mode)
            .then(renewed => {
              setSession(renewed);
            })
            .catch(() => {
              setForceDisconnectSignal(true);
              setSession(null);
              setRecoverableDrop(false);
              setErrorMsg('Stage authorization window expired.');
            });
        }
      }

      if (msLeft <= 0) {
        setForceDisconnectSignal(true);
        setSession(null);
        setRecoverableDrop(false);
        setErrorMsg('Stage token expired. Reconnect if your turn is still active.');
      }
    };

    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [session, stream, mode, joinRequest]);

  const handleRoomDisconnected = (reason?: DisconnectReason) => {
    setSession(null);
    setSecondsRemaining(null);
    if (manualDisconnectRef.current) {
      setRecoverableDrop(false);
      return;
    }

    const recovery = evaluateLiveKitDisconnectRecovery({
      reason,
      stream,
      mode,
      joinRequest
    });

    setRecoverableDrop(recovery.recoverable);
    if (recovery.recoverable) {
      setStatusNotice(recovery.message);
      setErrorMsg(null);
    } else {
      setErrorMsg(recovery.message);
    }

    void reportStreamParticipantConnection(
      stream.id,
      recovery.telemetryState,
      recovery.message,
      recovery.severity
    ).catch(() => undefined);
  };

  const handleDisconnectLocalOnly = () => {
    manualDisconnectRef.current = true;
    setRecoverableDrop(false);
    setForceDisconnectSignal(true);
    setSession(null);
    setSecondsRemaining(null);
    void reportStreamParticipantConnection(
      stream.id,
      'offline',
      `${mode} disconnected locally.`,
      'info'
    ).catch(() => undefined);
    void onLeaveStage?.();
  };

  const handleConfiguredFallbackRemove = async (reqId: string) => {
    if (!onRemoveParticipant) return;
    setRemovingRequestId(reqId);
    try {
      await onRemoveParticipant(reqId);
    } finally {
      setRemovingRequestId(null);
    }
  };

  if (session && session.configured && session.token && session.serverUrl) {
    return (
      <div className="space-y-2.5 min-w-0">
        {networkOffline && (
          <div className="p-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs font-medium flex items-start gap-2">
            <WifiOff size={15} className="text-amber-600 shrink-0 mt-0.5" />
            <span>You appear offline. We will hold your stage approval briefly while connectivity recovers.</span>
          </div>
        )}
        {errorMsg && (
          <div className="p-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs font-medium flex items-start gap-2">
            <AlertCircle size={15} className="text-amber-600 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
        <LiveKitRoom
          serverUrl={session.serverUrl}
          token={session.token}
          connect={!forceDisconnectSignal}
          audio={mode === 'host' || (mode === 'speaker' && session.canPublishSources.includes('microphone'))}
          video={mode === 'host' || (mode === 'speaker' && session.canPublishSources.includes('camera'))}
          options={{ adaptiveStream: true, dynacast: true }}
          onDisconnected={handleRoomDisconnected}
          onError={err => {
            const msg = err?.message || 'LiveKit connection error.';
            setErrorMsg(msg);
            void reportStreamParticipantConnection(stream.id, 'reconnecting', msg, 'error').catch(() => undefined);
          }}
          onMediaDeviceFailure={(failure, kind) => {
            const msg = describeMediaFailure(failure, kind);
            setErrorMsg(msg);
            void reportStreamParticipantConnection(stream.id, 'connected', msg, 'warning').catch(() => undefined);
          }}
        >
          <StageRoomInner
            session={session}
            streamId={stream.id}
            currentProfile={currentProfile}
            activeJoinRequests={activeJoinRequests}
            canModerateStage={canModerateStage}
            secondsRemaining={secondsRemaining}
            forceDisconnectSignal={forceDisconnectSignal}
            onRemoveParticipant={onRemoveParticipant}
            onLeaveStage={() => {
              manualDisconnectRef.current = true;
              setSession(null);
              void onLeaveStage?.();
            }}
            onDeviceWarning={msg => setErrorMsg(msg)}
          />
        </LiveKitRoom>
      </div>
    );
  }

  if (session && !session.configured) {
    const activeOnStage = activeJoinRequests.filter(r => r.status === 'on_stage');
    return (
      <div className="rounded-2xl border border-indigo-200 bg-slate-900 text-white p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-xs font-black text-emerald-400">
              <ShieldCheck size={15} />
              <span>Server Stage Authorization Verified</span>
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              {session.error ||
                'LiveKit Edge Function credentials are pending configuration. Server-side stage governance and role grants are enforced.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleDisconnectLocalOnly}
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <PhoneOff size={13} />
            <span>{mode === 'speaker' ? 'Leave Live Stage' : 'Disconnect'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
          <div className="rounded-xl bg-slate-950/80 border border-slate-800 px-3 py-2">
            <span className="text-slate-400 block">Room</span>
            <span className="font-mono text-slate-100 break-all">{session.roomName}</span>
          </div>
          <div className="rounded-xl bg-slate-950/80 border border-slate-800 px-3 py-2">
            <span className="text-slate-400 block">Granted Role &amp; Media</span>
            <span className="font-semibold text-slate-100">
              {session.stageRole} ·{' '}
              {session.canPublishSources.length > 0
                ? session.canPublishSources.join(', ')
                : 'subscribe-only'}
            </span>
          </div>
          <div className="rounded-xl bg-slate-950/80 border border-slate-800 px-3 py-2">
            <span className="text-slate-400 block">Token Window</span>
            <span className="font-semibold text-slate-100 tabular-nums">
              {formatCountdown(secondsRemaining)} remaining
            </span>
          </div>
        </div>

        {activeOnStage.length > 0 && (
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Admitted On Stage ({activeOnStage.length})
            </p>
            <div className="space-y-1.5">
              {activeOnStage.map(req => {
                const memberName = `${req.member_first_name || 'Member'} ${req.member_last_name || ''}`.trim();
                const isSelf = req.profile_id === currentProfile.id;
                return (
                  <div
                    key={req.id}
                    className="flex items-center justify-between gap-2 text-xs bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5"
                  >
                    <span className="font-semibold text-slate-100 truncate">
                      {memberName}
                      {isSelf ? ' (You)' : ''} ·{' '}
                      {req.request_type === 'audio_video' ? 'Audio + Cam' : 'Audio'}
                    </span>
                    {canModerateStage && mode === 'host' && !isSelf && onRemoveParticipant && (
                      <button
                        type="button"
                        disabled={removingRequestId === req.id}
                        onClick={() => void handleConfiguredFallbackRemove(req.id)}
                        className="min-h-[30px] px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <UserMinus size={12} />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2.5 min-w-0">
      {(errorMsg || statusNotice) && (
        <div
          className={`p-3 rounded-xl border text-xs font-medium flex items-start gap-2 ${
            errorMsg
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-slate-50 border-slate-200 text-slate-700'
          }`}
        >
          {errorMsg ? (
            <AlertCircle size={15} className="text-rose-600 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 size={15} className="text-emerald-600 shrink-0 mt-0.5" />
          )}
          <span>{errorMsg || statusNotice}</span>
        </div>
      )}

      {!termination.shouldDisconnect && (
        <button
          type="button"
          disabled={connecting}
          onClick={() => void connectToStage()}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
        >
          <Radio size={14} className={connecting ? 'animate-pulse text-amber-400' : 'text-emerald-400'} />
          <span>
            {connecting
              ? 'Authorizing Stage Session…'
              : recoverableDrop
                ? 'Reconnect to Stage'
                : mode === 'host'
                  ? 'Connect Host Stage Studio'
                  : mode === 'speaker'
                    ? 'Connect LiveKit Mic & Stage'
                    : 'Listen & Watch Live Stage'}
          </span>
        </button>
      )}
    </div>
  );
};
