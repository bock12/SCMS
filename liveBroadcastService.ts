import { supabase } from './supabaseClient';
import {
  resolveDataClient,
  supabaseAuthEnabled,
  supabaseDataClient,
  supabaseIntegrationEnabled
} from './supabaseIntegration';
import type {
  ChatMention,
  ChatMessage,
  ChurchEvent,
  EventOccurrence,
  LiveKitPublishSource,
  LiveKitRoomSyncResult,
  LiveKitStageRole,
  LiveKitStageTokenResponse,
  Profile,
  Stream,
  StreamAnalyticsSummary,
  StreamCredentialBackend,
  StreamDestination,
  StreamDestinationProvider,
  StreamDestinationStatus,
  StreamJoinRequest,
  StreamJoinRequestStatus,
  StreamJoinRequestType,
  StreamOperationalEvent,
  StreamOperationalSeverity,
  StreamOperationalSource,
  StreamParticipantConnectionState,
  StreamPrayerPrivacy,
  StreamPrayerRequest,
  StreamPrayerStatus,
  StreamRecording,
  StreamRecordingProvider,
  StreamRecordingStatus
} from './types';
import { formatLocalDateKey } from './eventAccountService';

export const STREAMS_UPDATED_EVENT = 'church_streams_updated';
export const STREAM_PRAYERS_UPDATED_EVENT = 'church_stream_prayers_updated';
export const STREAM_STAGE_UPDATED_EVENT = 'church_stream_stage_updated';
export const STREAM_RECORDINGS_UPDATED_EVENT = 'church_stream_recordings_updated';
export const STREAM_OPERATIONAL_EVENTS_UPDATED_EVENT = 'church_stream_operational_events_updated';

export const LIVE_CHAT_EMOJIS = ['🙏', '🙌', '❤️', '🔥', '👏', '✨', '😊', '💯'] as const;

export interface ChatMentionCandidate {
  id: string;
  first_name: string;
  last_name: string;
  avatar_url?: string;
  primary_role?: string;
}

export type BroadcastMode = 'external_embed' | 'in_app_studio';

export interface ParsedBroadcastMedia {
  valid: boolean;
  error: string | null;
  detectedPlatform: Stream['platform'];
  embedUrl: string;
  watchUrl: string;
  suggestedThumbnailUrl: string | null;
}

export interface SaveStreamInput {
  id?: string | null;
  branch_id: string | null;
  title: string;
  description: string;
  platform: Stream['platform'];
  privacy: Stream['privacy'];
  status: Stream['status'];
  broadcast_mode?: BroadcastMode;
  embed_url: string;
  thumbnail_url?: string | null;
  scheduled_start: string;
  event_id?: string | null;
  event_occurrence_date?: string | null;
  chat_enabled?: boolean;
  prayer_requests_enabled?: boolean;
}

export interface StreamEventPrefill {
  event_id: string;
  event_occurrence_date: string;
  title: string;
  description: string;
  branch_id: string;
  scheduled_start_input: string;
}

export function isValidCalendarDateKey(dateKey: string | null | undefined): boolean {
  const trimmed = (dateKey || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const [y, m, d] = trimmed.split('-').map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  return (
    parsed.getUTCFullYear() === y &&
    parsed.getUTCMonth() === m - 1 &&
    parsed.getUTCDate() === d
  );
}

export function toLocalDateTimeInputValue(isoOrLocal?: string | null): string {
  const date = isoOrLocal ? new Date(isoOrLocal) : new Date(Date.now() + 3600000);
  if (Number.isNaN(date.getTime())) return '';
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60000);
  return local.toISOString().slice(0, 16);
}

export function buildStreamPrefillFromEvent(
  event: ChurchEvent,
  occurrence?: EventOccurrence | null
): StreamEventPrefill {
  const targetStart = occurrence?.start_time || event.start_time;
  const parsedStart = new Date(targetStart);
  const derivedOccurrenceDate =
    occurrence?.occurrence_date ||
    (!Number.isNaN(parsedStart.getTime()) ? formatLocalDateKey(parsedStart) : '');

  return {
    event_id: event.id,
    event_occurrence_date: derivedOccurrenceDate,
    title: event.title || '',
    description: event.description || '',
    branch_id: event.branch_id || '',
    scheduled_start_input: toLocalDateTimeInputValue(targetStart)
  };
}

function getStreamReadClient(): any {
  return resolveDataClient(supabase);
}

function getStreamWriteClient(): any {
  if (!supabaseIntegrationEnabled) return supabase;
  if (!supabaseAuthEnabled) {
    throw new Error('Broadcast changes require a real Supabase Auth session.');
  }
  if (!supabaseDataClient) {
    throw new Error('Supabase is enabled but its URL or publishable key is missing.');
  }
  return supabaseDataClient;
}

export function emitStreamsUpdated(detail?: Record<string, any>) {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(STREAMS_UPDATED_EVENT, { detail }));
  }
}

export function isSafeHttpUrl(rawUrl: string | null | undefined): boolean {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Validates and converts YouTube, Facebook, Vimeo, and custom HTTPS links into
 * safe iframe-embeddable player URLs plus a direct external watch fallback URL.
 */
export function parseBroadcastMediaUrl(
  rawUrl: string | null | undefined,
  platformHint?: Stream['platform'],
  options?: { privacyEnhanced?: boolean }
): ParsedBroadcastMedia {
  const trimmed = (rawUrl || '').trim();
  const fallbackPlatform: Stream['platform'] = platformHint || 'youtube';
  const youtubeEmbedOrigin = options?.privacyEnhanced
    ? 'https://www.youtube-nocookie.com'
    : 'https://www.youtube.com';

  if (!trimmed) {
    return {
      valid: true,
      error: null,
      detectedPlatform: fallbackPlatform,
      embedUrl: '',
      watchUrl: '',
      suggestedThumbnailUrl: null
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: 'Enter a valid full URL starting with https://',
      detectedPlatform: fallbackPlatform,
      embedUrl: '',
      watchUrl: '',
      suggestedThumbnailUrl: null
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      valid: false,
      error: 'Only https:// or http:// stream URLs are permitted.',
      detectedPlatform: fallbackPlatform,
      embedUrl: '',
      watchUrl: '',
      suggestedThumbnailUrl: null
    };
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const pathSegments = parsed.pathname.split('/').filter(Boolean);

  // YouTube (watch, youtu.be, /live/, /shorts/, /embed/, live_stream?channel=...)
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com' || host === 'youtu.be') {
    let videoId: string | null = null;
    if (host === 'youtu.be' && pathSegments[0]) {
      videoId = pathSegments[0];
    } else if (parsed.pathname === '/watch') {
      videoId = parsed.searchParams.get('v');
    } else if (pathSegments[0] === 'embed' && pathSegments[1] && pathSegments[1] !== 'live_stream') {
      videoId = pathSegments[1];
    } else if ((pathSegments[0] === 'live' || pathSegments[0] === 'shorts') && pathSegments[1]) {
      videoId = pathSegments[1];
    }

    if (videoId && /^[a-zA-Z0-9_-]{6,32}$/.test(videoId)) {
      return {
        valid: true,
        error: null,
        detectedPlatform: 'youtube',
        embedUrl: `${youtubeEmbedOrigin}/embed/${videoId}?rel=0`,
        watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
        suggestedThumbnailUrl: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`
      };
    }

    const channelParam = parsed.searchParams.get('channel');
    if (pathSegments[0] === 'embed' && pathSegments[1] === 'live_stream' && channelParam) {
      return {
        valid: true,
        error: null,
        detectedPlatform: 'youtube',
        embedUrl: `${youtubeEmbedOrigin}/embed/live_stream?channel=${encodeURIComponent(channelParam)}`,
        watchUrl: `https://www.youtube.com/channel/${encodeURIComponent(channelParam)}/live`,
        suggestedThumbnailUrl: null
      };
    }

    if (pathSegments[0] === 'channel' && pathSegments[1]) {
      const channelId = pathSegments[1];
      return {
        valid: true,
        error: null,
        detectedPlatform: 'youtube',
        embedUrl: `${youtubeEmbedOrigin}/embed/live_stream?channel=${encodeURIComponent(channelId)}`,
        watchUrl: `https://www.youtube.com/channel/${encodeURIComponent(channelId)}/live`,
        suggestedThumbnailUrl: null
      };
    }

    return {
      valid: false,
      error: 'Use a YouTube video/live link (e.g. youtube.com/watch?v=..., youtu.be/..., or youtube.com/live/...).',
      detectedPlatform: 'youtube',
      embedUrl: '',
      watchUrl: parsed.toString(),
      suggestedThumbnailUrl: null
    };
  }

  // Vimeo (vimeo.com/12345 or player.vimeo.com/video/12345)
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const vimeoId = host === 'player.vimeo.com' && pathSegments[0] === 'video'
      ? pathSegments[1]
      : pathSegments[0];

    if (vimeoId && /^\d+$/.test(vimeoId)) {
      return {
        valid: true,
        error: null,
        detectedPlatform: 'vimeo',
        embedUrl: `https://player.vimeo.com/video/${vimeoId}`,
        watchUrl: `https://vimeo.com/${vimeoId}`,
        suggestedThumbnailUrl: null
      };
    }

    return {
      valid: false,
      error: 'Use a valid Vimeo video URL (e.g. https://vimeo.com/123456789).',
      detectedPlatform: 'vimeo',
      embedUrl: '',
      watchUrl: parsed.toString(),
      suggestedThumbnailUrl: null
    };
  }

  // Facebook Video / Live (facebook.com/.../videos/..., facebook.com/watch, fb.watch/..., plugins/video.php)
  if (host === 'facebook.com' || host === 'm.facebook.com' || host === 'web.facebook.com' || host === 'fb.watch') {
    if (parsed.pathname.includes('/plugins/video.php')) {
      const href = parsed.searchParams.get('href') || parsed.toString();
      return {
        valid: true,
        error: null,
        detectedPlatform: 'facebook',
        embedUrl: parsed.toString(),
        watchUrl: isSafeHttpUrl(href) ? href : parsed.toString(),
        suggestedThumbnailUrl: null
      };
    }

    const encodedHref = encodeURIComponent(parsed.toString());
    return {
      valid: true,
      error: null,
      detectedPlatform: 'facebook',
      embedUrl: `https://www.facebook.com/plugins/video.php?href=${encodedHref}&show_text=false&width=560`,
      watchUrl: parsed.toString(),
      suggestedThumbnailUrl: null
    };
  }

  // Custom HTTPS embed URL
  return {
    valid: true,
    error: null,
    detectedPlatform: platformHint === 'supabase' ? 'custom' : (platformHint || 'custom'),
    embedUrl: parsed.toString(),
    watchUrl: parsed.toString(),
    suggestedThumbnailUrl: null
  };
}

export function normalizeStreamRow(row: any): Stream {
  const rawUrl = (row?.embed_url ?? row?.stream_url ?? '') as string;
  const parsed = parseBroadcastMediaUrl(rawUrl, row?.platform);
  const visibility = (row?.privacy ?? row?.visibility ?? 'public') as Stream['privacy'];

  return {
    id: row.id,
    branch_id: row.branch_id ?? null,
    title: row.title || 'Untitled Broadcast',
    description: row.description || '',
    platform: (row.platform || parsed.detectedPlatform || 'youtube') as Stream['platform'],
    privacy: visibility,
    visibility,
    status: (row.status || 'scheduled') as Stream['status'],
    broadcast_mode: (row.broadcast_mode || 'external_embed') as BroadcastMode,
    embed_url: parsed.valid && parsed.embedUrl ? parsed.embedUrl : '',
    stream_url: rawUrl,
    thumbnail_url: row.thumbnail_url || undefined,
    scheduled_start: row.scheduled_start || new Date().toISOString(),
    started_at: row.started_at ?? null,
    ended_at: row.ended_at ?? null,
    view_count: typeof row.view_count === 'number' ? row.view_count : Number(row.view_count || 0),
    event_id: row.event_id ?? null,
    event_occurrence_date: row.event_occurrence_date ?? null,
    livekit_room_name: row.livekit_room_name ?? null,
    stage_enabled: Boolean(row.stage_enabled ?? false),
    chat_enabled: row.chat_enabled !== false,
    prayer_requests_enabled: row.prayer_requests_enabled !== false,
    livekit_room_status: (row.livekit_room_status || 'idle') as Stream['livekit_room_status'],
    livekit_active_participants: Number(row.livekit_active_participants ?? 0),
    livekit_last_webhook_at: row.livekit_last_webhook_at ?? null,
    livekit_last_synced_at: row.livekit_last_synced_at ?? null,
    peak_concurrent_viewers: Number(row.peak_concurrent_viewers ?? row.view_count ?? 0),
    recording_status: (row.recording_status || 'none') as Stream['recording_status'],
    last_error: row.last_error ?? null
  };
}

export function normalizeChatMessageRow(row: any, profilesById?: Map<string, any>): ChatMessage {
  const senderId = row.sender_profile_id || row.user_id || '';
  const profileSource = row.profile || row.sender || profilesById?.get(senderId);

  const normalizedReactions: Record<string, string[]> = {};
  if (row.reactions && typeof row.reactions === 'object' && !Array.isArray(row.reactions)) {
    Object.entries(row.reactions).forEach(([emoji, users]) => {
      if (Array.isArray(users) && users.length > 0) {
        normalizedReactions[emoji] = users.map(String);
      }
    });
  }

  return {
    id: row.id,
    stream_id: row.stream_id,
    user_id: senderId,
    sender_profile_id: senderId,
    message: row.message || '',
    status: (row.status || 'visible') as ChatMessage['status'],
    reply_to_message_id: row.reply_to_message_id ?? null,
    reply_preview: row.reply_preview && typeof row.reply_preview === 'object' ? row.reply_preview : null,
    mentions: Array.isArray(row.mentions) ? row.mentions : [],
    reactions: normalizedReactions,
    edited_at: row.edited_at ?? null,
    deleted_at: row.deleted_at ?? null,
    created_at: row.created_at || new Date().toISOString(),
    profile: profileSource
      ? {
          first_name: profileSource.first_name || 'Member',
          last_name: profileSource.last_name || '',
          avatar_url: profileSource.avatar_url || undefined,
          primary_role: profileSource.primary_role || 'member'
        }
      : undefined
  };
}

export async function listStreams(): Promise<Stream[]> {
  const client = getStreamReadClient();
  const { data, error } = await client
    .from('streams')
    .select('*')
    .order('scheduled_start', { ascending: false });

  if (error) throw error;
  return ((data || []) as any[]).map(normalizeStreamRow);
}

export async function getStreamById(streamId: string): Promise<Stream | null> {
  const client = getStreamReadClient();
  const { data, error } = await client
    .from('streams')
    .select('*')
    .eq('id', streamId)
    .maybeSingle();

  if (error) throw error;
  return data ? normalizeStreamRow(data) : null;
}

export function isDirectVideoMediaUrl(rawUrl: string | null | undefined): boolean {
  const trimmed = (rawUrl || '').trim();
  if (!isSafeHttpUrl(trimmed)) return false;
  return /\.(mp4|webm|mov|m4v|ogv)(\?.*)?$/i.test(trimmed);
}

export function isDirectAudioMediaUrl(rawUrl: string | null | undefined): boolean {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return false;
  if (/^data:audio\/(mpeg|mp3|mp4|x-m4a|aac|wav|x-wav|ogg|opus|webm|flac);base64,[A-Za-z0-9+/]+={0,2}$/i.test(trimmed)) {
    return true;
  }
  if (!isSafeHttpUrl(trimmed)) return false;
  return /\.(mp3|wav|ogg|m4a|aac|flac|opus|webm)(\?.*)?$/i.test(trimmed);
}

export interface PublicMediaBroadcastFeedOptions {
  liveScope?: 'all_branches' | 'main_branch_only';
  branches?: Array<{ id: string; is_main_branch?: boolean }>;
  recordingsByStream?: Record<string, StreamRecording[]>;
}

export interface PartitionedPublicMediaStreams {
  liveStreams: Stream[];
  upcomingStreams: Stream[];
  archivedStreams: Stream[];
}

export function partitionAndRankPublicStreams(
  streams: Stream[],
  options?: PublicMediaBroadcastFeedOptions
): PartitionedPublicMediaStreams {
  const branches = options?.branches || [];
  const mainBranchIds = new Set(branches.filter(b => Boolean(b.is_main_branch)).map(b => b.id));
  const scope = options?.liveScope === 'main_branch_only' ? 'main_branch_only' : 'all_branches';

  const matchesScope = (stream: Stream) => {
    const visibility = stream.visibility || stream.privacy || 'public';
    if (visibility !== 'public') return false;
    if (scope === 'main_branch_only') {
      return !stream.branch_id || mainBranchIds.has(stream.branch_id);
    }
    return true;
  };

  const priorityScore = (stream: Stream) => {
    if (stream.branch_id && mainBranchIds.has(stream.branch_id)) return 0;
    if (!stream.branch_id) return 1;
    return 2;
  };

  const scoped = streams.filter(matchesScope);

  const liveStreams = scoped
    .filter(s => s.status === 'live')
    .sort((a, b) => {
      const pDiff = priorityScore(a) - priorityScore(b);
      if (pDiff !== 0) return pDiff;
      return (
        Date.parse(b.started_at || b.scheduled_start || '') -
        Date.parse(a.started_at || a.scheduled_start || '')
      );
    });

  const upcomingStreams = scoped
    .filter(s => s.status === 'scheduled')
    .sort((a, b) => Date.parse(a.scheduled_start || '') - Date.parse(b.scheduled_start || ''));

  const recordingsMap = options?.recordingsByStream || {};
  const archivedStreams = scoped
    .filter(s => {
      if (s.status === 'archived') return true;
      if (s.status === 'ended') {
        const hasRec = (recordingsMap[s.id] || []).some(r => Boolean(r.playback_url));
        const hasUrl = isSafeHttpUrl(s.stream_url || s.embed_url);
        return hasRec || hasUrl;
      }
      return false;
    })
    .sort((a, b) => {
      const aMs = Date.parse(a.ended_at || a.started_at || a.scheduled_start || '') || 0;
      const bMs = Date.parse(b.ended_at || b.started_at || b.scheduled_start || '') || 0;
      return bMs - aMs;
    });

  return { liveStreams, upcomingStreams, archivedStreams };
}

export async function listPublicMediaBroadcasts(clientOverride?: any): Promise<Stream[]> {
  const client = clientOverride || getStreamReadClient();
  const rpcRes = await client.rpc('get_public_media_broadcasts');
  if (!rpcRes.error && Array.isArray(rpcRes.data)) {
    return rpcRes.data
      .map(normalizeStreamRow)
      .filter((s: Stream) => (s.visibility || s.privacy) === 'public' && s.status !== 'cancelled');
  }

  // Fallback to safe non-sensitive public columns if RPC is unavailable in an unmigrated env.
  const extendedRes = await client
    .from('streams')
    .select(
      'id, branch_id, title, description, platform, visibility, status, broadcast_mode, stream_url, thumbnail_url, scheduled_start, started_at, ended_at, view_count, event_id, event_occurrence_date, chat_enabled, prayer_requests_enabled, recording_status'
    )
    .eq('visibility', 'public')
    .in('status', ['live', 'scheduled', 'ended', 'archived'])
    .order('scheduled_start', { ascending: true });

  if (!extendedRes.error && Array.isArray(extendedRes.data)) {
    return extendedRes.data.map(normalizeStreamRow);
  }

  // Minimal baseline schema fallback (in case extended stream columns aren't migrated yet)
  const baselineRes = await client
    .from('streams')
    .select('id, branch_id, title, description, platform, visibility, status, stream_url, thumbnail_url, scheduled_start, started_at, ended_at')
    .eq('visibility', 'public')
    .in('status', ['live', 'scheduled', 'ended'])
    .order('scheduled_start', { ascending: true });

  if (baselineRes.error || !Array.isArray(baselineRes.data)) return [];
  return baselineRes.data.map(normalizeStreamRow);
}

export async function listPublicMediaRecordings(clientOverride?: any): Promise<StreamRecording[]> {
  const client = clientOverride || getStreamReadClient();
  const rpcRes = await client.rpc('get_public_media_recordings');
  if (!rpcRes.error && Array.isArray(rpcRes.data)) {
    return rpcRes.data
      .filter((row: any) => isSafeHttpUrl(row?.playback_url))
      .map(normalizeStreamRecordingRow);
  }
  return [];
}

export interface PublicStreamChatItem {
  id: string;
  stream_id: string;
  sender_name: string;
  sender_initials: string;
  message: string;
  created_at: string;
}

export interface PublicStreamPrayerItem {
  id: string;
  stream_id: string;
  requester_name: string;
  requester_initials: string;
  request_text: string;
  status: string;
  created_at: string;
}

function buildPublicDisplayInitials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'CM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export async function listPublicStreamChatMessages(
  streamId: string,
  clientOverride?: any
): Promise<PublicStreamChatItem[]> {
  if (!streamId) return [];
  try {
    const client = clientOverride || getStreamReadClient();
    const { data, error } = await client.rpc('get_public_stream_chat_messages', {
      p_stream_id: streamId
    });
    if (error || !Array.isArray(data)) return [];
    return data.map((row: any) => {
      const senderName = String(row.sender_name || 'Congregation Member').trim();
      return {
        id: String(row.id),
        stream_id: String(row.stream_id || streamId),
        sender_name: senderName,
        sender_initials: String(row.sender_initials || buildPublicDisplayInitials(senderName)),
        message: String(row.message || ''),
        created_at: String(row.created_at || new Date().toISOString())
      };
    });
  } catch {
    return [];
  }
}

export async function listPublicStreamSharedPrayers(
  streamId: string,
  clientOverride?: any
): Promise<PublicStreamPrayerItem[]> {
  if (!streamId) return [];
  try {
    const client = clientOverride || getStreamReadClient();
    const { data, error } = await client.rpc('get_public_stream_shared_prayers', {
      p_stream_id: streamId
    });
    if (error || !Array.isArray(data)) return [];
    return data.map((row: any) => {
      const requesterName = String(row.requester_name || 'Congregation Member').trim();
      return {
        id: String(row.id),
        stream_id: String(row.stream_id || streamId),
        requester_name: requesterName,
        requester_initials: String(row.requester_initials || buildPublicDisplayInitials(requesterName)),
        request_text: String(row.request_text || ''),
        status: String(row.status || 'pending'),
        created_at: String(row.created_at || new Date().toISOString())
      };
    });
  } catch {
    return [];
  }
}

export async function listLinkableEvents(): Promise<ChurchEvent[]> {
  const client = getStreamReadClient();
  const { data, error } = await client
    .from('events')
    .select('*')
    .order('start_time', { ascending: true });

  if (error) throw error;
  return (data || []) as ChurchEvent[];
}

export async function saveChurchStream(input: SaveStreamInput): Promise<Stream> {
  const parsedMedia = parseBroadcastMediaUrl(input.embed_url, input.platform);
  if (!parsedMedia.valid) {
    throw new Error(parsedMedia.error || 'Invalid broadcast stream URL.');
  }
  if (input.thumbnail_url && input.thumbnail_url.trim() && !isSafeHttpUrl(input.thumbnail_url)) {
    throw new Error('Thumbnail URL must begin with https:// or http://');
  }

  const eventId = input.event_id?.trim() || null;
  const occurrenceDate = input.event_occurrence_date?.trim() || null;
  if (occurrenceDate && !eventId) {
    throw new Error('An event occurrence date requires a linked church event.');
  }
  if (occurrenceDate && !isValidCalendarDateKey(occurrenceDate)) {
    throw new Error('Event occurrence date must be a valid YYYY-MM-DD calendar date.');
  }

  const client = getStreamWriteClient();
  const normalizedUrl = parsedMedia.embedUrl || '';
  const resolvedThumbnail =
    input.thumbnail_url?.trim() ||
    parsedMedia.suggestedThumbnailUrl ||
    null;

  const { data, error } = await client.rpc('save_church_stream', {
    p_stream_id: input.id || null,
    p_branch_id: input.branch_id || null,
    p_title: input.title.trim(),
    p_description: input.description.trim(),
    p_platform: input.platform,
    p_visibility: input.privacy,
    p_status: input.status,
    p_broadcast_mode: input.broadcast_mode || 'external_embed',
    p_stream_url: normalizedUrl,
    p_thumbnail_url: resolvedThumbnail,
    p_scheduled_start: input.scheduled_start,
    p_event_id: eventId,
    p_event_occurrence_date: eventId ? occurrenceDate : null,
    p_chat_enabled: typeof input.chat_enabled === 'boolean' ? input.chat_enabled : null,
    p_prayer_requests_enabled:
      typeof input.prayer_requests_enabled === 'boolean' ? input.prayer_requests_enabled : null
  });

  if (error) throw error;
  if (!data) throw new Error('Broadcast was not saved.');

  const saved = normalizeStreamRow(data);
  emitStreamsUpdated({ action: input.id ? 'updated' : 'created', streamId: saved.id });
  return saved;
}

export async function setChurchStreamStatus(
  streamId: string,
  status: Stream['status']
): Promise<Stream> {
  const client = getStreamWriteClient();
  const { data, error } = await client.rpc('set_church_stream_status', {
    p_stream_id: streamId,
    p_status: status
  });

  if (error) throw error;
  if (!data) throw new Error('Broadcast status could not be updated.');

  const updated = normalizeStreamRow(data);
  if (['ended', 'archived', 'cancelled'].includes(updated.status)) {
    void closeLiveKitStageRoom(updated.id).catch(err => {
      void reportStreamParticipantConnection(
        updated.id,
        'offline',
        err?.message || 'LiveKit room shutdown requires manual reconciliation.',
        'warning'
      ).catch(() => undefined);
    });
  }
  emitStreamsUpdated({ action: 'status', streamId: updated.id, status: updated.status });
  return updated;
}

export async function deleteChurchStream(streamId: string): Promise<void> {
  const client = getStreamWriteClient();
  const { error } = await client.rpc('delete_church_stream', {
    p_stream_id: streamId
  });
  if (error) throw error;
  emitStreamsUpdated({ action: 'deleted', streamId });
}

export async function incrementStreamViewCount(streamId: string): Promise<number | null> {
  try {
    const client = getStreamReadClient();
    const { data, error } = await client.rpc('increment_stream_view_count', {
      p_stream_id: streamId
    });
    if (error) return null;
    return typeof data === 'number' ? data : Number(data ?? 0);
  } catch {
    return null;
  }
}

export async function listStreamChatMessages(
  streamId: string,
  options?: { includeModerated?: boolean }
): Promise<ChatMessage[]> {
  const client = getStreamReadClient();
  let query = client
    .from('stream_chat_messages')
    .select('*')
    .eq('stream_id', streamId)
    .order('created_at', { ascending: true });

  if (!options?.includeModerated) {
    query = query.eq('status', 'visible');
  }

  const { data, error } = await query;
  if (error) throw error;

  const rows = (data || []) as any[];
  const senderIds = Array.from(
    new Set(rows.map(r => r.sender_profile_id || r.user_id).filter(Boolean))
  );

  const profilesById = new Map<string, any>();
  if (senderIds.length > 0) {
    const { data: profileRows } = await client
      .from('profiles')
      .select('id, first_name, last_name, avatar_url')
      .in('id', senderIds);

    (profileRows || []).forEach((p: any) => {
      profilesById.set(p.id, p);
    });
  }

  return rows
    .filter(r => options?.includeModerated || !r.status || r.status === 'visible')
    .map(row => normalizeChatMessageRow(row, profilesById));
}

export async function listStreamMentionCandidates(
  streamId: string,
  search = ''
): Promise<ChatMentionCandidate[]> {
  try {
    const client = getStreamReadClient();
    const { data, error } = await client.rpc('list_stream_mention_candidates', {
      p_stream_id: streamId,
      p_search: search.trim()
    });
    if (error || !Array.isArray(data)) return [];
    return data.map((row: any) => ({
      id: row.id,
      first_name: row.first_name || 'Member',
      last_name: row.last_name || '',
      avatar_url: row.avatar_url || undefined,
      primary_role: row.primary_role || 'member'
    }));
  } catch {
    return [];
  }
}

export async function sendStreamChatMessage(
  streamId: string,
  profile: Profile,
  rawMessage: string,
  options?: {
    replyToMessageId?: string | null;
    mentions?: ChatMention[];
  }
): Promise<ChatMessage> {
  const message = rawMessage.trim();
  if (!message) {
    throw new Error('Please enter a message before sending.');
  }
  if (message.length > 2000) {
    throw new Error('Chat messages cannot exceed 2000 characters.');
  }

  const client = getStreamWriteClient();
  const { data, error } = await client.rpc('send_stream_chat_message', {
    p_stream_id: streamId,
    p_message: message,
    p_reply_to_message_id: options?.replyToMessageId || null,
    p_mentions: options?.mentions || []
  });

  if (error) throw error;

  const insertedRow = Array.isArray(data) ? data[0] : data;
  const senderProfileMap = new Map<string, any>([
    [
      profile.id,
      {
        first_name: profile.first_name,
        last_name: profile.last_name,
        avatar_url: profile.avatar_url,
        primary_role: profile.primary_role
      }
    ]
  ]);

  return normalizeChatMessageRow(
    insertedRow || {
      id: `chat_${Date.now()}`,
      stream_id: streamId,
      sender_profile_id: profile.id,
      user_id: profile.id,
      status: 'visible',
      message,
      reply_to_message_id: options?.replyToMessageId || null,
      mentions: options?.mentions || [],
      reactions: {},
      created_at: new Date().toISOString()
    },
    senderProfileMap
  );
}

export async function editStreamChatMessage(
  messageId: string,
  rawMessage: string,
  mentions?: ChatMention[]
): Promise<ChatMessage> {
  const message = rawMessage.trim();
  if (!message) {
    throw new Error('Edited message cannot be empty.');
  }
  if (message.length > 2000) {
    throw new Error('Chat messages cannot exceed 2000 characters.');
  }

  const client = getStreamWriteClient();
  const { data, error } = await client.rpc('edit_stream_chat_message', {
    p_message_id: messageId,
    p_message: message,
    p_mentions: mentions ?? null
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error('Unable to update chat message.');
  return normalizeChatMessageRow(row);
}

export async function deleteOwnStreamChatMessage(messageId: string): Promise<ChatMessage> {
  const client = getStreamWriteClient();
  const { data, error } = await client.rpc('delete_own_stream_chat_message', {
    p_message_id: messageId
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error('Unable to delete chat message.');
  return normalizeChatMessageRow(row);
}

export async function toggleStreamChatReaction(
  messageId: string,
  emoji: string
): Promise<ChatMessage> {
  const client = getStreamWriteClient();
  const { data, error } = await client.rpc('toggle_stream_chat_reaction', {
    p_message_id: messageId,
    p_emoji: emoji
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error('Unable to update reaction.');
  return normalizeChatMessageRow(row);
}

export async function moderateStreamChatMessage(
  messageId: string,
  status: 'visible' | 'hidden' | 'removed'
): Promise<ChatMessage> {
  const client = getStreamWriteClient();
  const { data, error } = await client.rpc('moderate_stream_chat_message', {
    p_message_id: messageId,
    p_status: status
  });
  if (error) throw error;
  if (!data) throw new Error('Chat message moderation failed.');
  return normalizeChatMessageRow(data);
}

export function subscribeToStreamChannel(
  streamId: string,
  viewerProfile: Profile | null,
  callbacks: {
    onMessageInserted?: (msg: ChatMessage) => void;
    onMessageUpdated?: (msg: ChatMessage) => void;
    onPresenceCountChange?: (count: number) => void;
  }
): () => void {
  const client = getStreamReadClient();
  const presenceKey = viewerProfile?.id || `guest-${Math.random().toString(36).slice(2, 8)}`;
  const channel = client.channel(`stream_chat:${streamId}`, {
    config: { presence: { key: presenceKey } }
  });
  const profileCache = new Map<string, any>();

  if (viewerProfile?.id) {
    profileCache.set(viewerProfile.id, {
      id: viewerProfile.id,
      first_name: viewerProfile.first_name,
      last_name: viewerProfile.last_name,
      avatar_url: viewerProfile.avatar_url,
      primary_role: viewerProfile.primary_role
    });
  }

  const resolveMessageWithProfile = async (rawRow: any): Promise<ChatMessage> => {
    const senderId = rawRow?.sender_profile_id || rawRow?.user_id || '';
    if (!rawRow?.profile && !rawRow?.sender && senderId && !profileCache.has(senderId)) {
      try {
        const { data: prof } = await client
          .from('profiles')
          .select('id, first_name, last_name, avatar_url')
          .eq('id', senderId)
          .maybeSingle();
        if (prof) {
          profileCache.set(senderId, prof);
        }
      } catch {
        // Fallback to normalized default label
      }
    }
    return normalizeChatMessageRow(rawRow, profileCache);
  };

  const syncPresenceCount = () => {
    if (typeof channel.presenceState !== 'function') return;
    const state = channel.presenceState() || {};
    const total = Object.keys(state).length;
    callbacks.onPresenceCountChange?.(Math.max(1, total));
  };

  channel
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'stream_chat_messages',
        filter: `stream_id=eq.${streamId}`
      },
      (payload: any) => {
        const eventType = payload?.eventType || 'INSERT';
        if (eventType === 'INSERT' && payload?.new) {
          void resolveMessageWithProfile(payload.new).then(msg => {
            callbacks.onMessageInserted?.(msg);
          });
        } else if (eventType === 'UPDATE' && payload?.new) {
          void resolveMessageWithProfile(payload.new).then(msg => {
            callbacks.onMessageUpdated?.(msg);
          });
        }
      }
    )
    .on('presence', { event: 'sync' }, syncPresenceCount)
    .on('presence', { event: 'join' }, syncPresenceCount)
    .on('presence', { event: 'leave' }, syncPresenceCount)
    .subscribe(async (status: string) => {
      if (status === 'SUBSCRIBED') {
        if (typeof channel.track === 'function') {
          try {
            await channel.track({
              profile_id: viewerProfile?.id || null,
              online_at: new Date().toISOString()
            });
          } catch {
            // Presence tracking is best-effort
          }
        }
        syncPresenceCount();
      }
    });

  return () => {
    try {
      if (typeof channel.untrack === 'function') {
        void channel.untrack();
      }
      client.removeChannel(channel);
    } catch {
      // Ignore cleanup errors
    }
  };
}

export function subscribeToStreamsFeed(
  callbacks: {
    onStreamChanged?: (
      eventType: 'INSERT' | 'UPDATE' | 'DELETE',
      stream?: Stream,
      oldId?: string
    ) => void;
  }
): () => void {
  const client = getStreamReadClient();
  const channel = client.channel(`streams_feed:${Math.random().toString(36).slice(2, 8)}`);

  channel
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'streams'
      },
      (payload: any) => {
        const eventType = (payload?.eventType || 'UPDATE') as 'INSERT' | 'UPDATE' | 'DELETE';
        if (eventType === 'DELETE') {
          callbacks.onStreamChanged?.('DELETE', undefined, payload?.old?.id);
          return;
        }
        if (payload?.new) {
          callbacks.onStreamChanged?.(eventType, normalizeStreamRow(payload.new), payload?.old?.id);
        }
      }
    )
    .subscribe();

  return () => {
    try {
      client.removeChannel(channel);
    } catch {
      // Ignore cleanup errors
    }
  };
}

export interface DestinationProviderMeta {
  provider: StreamDestinationProvider;
  label: string;
  endpointLabel: string;
  endpointPlaceholder: string;
  playbackPlaceholder: string;
  defaultBackend: StreamCredentialBackend;
  secretExample: string;
  guidance: string;
}

export const DESTINATION_PROVIDER_META: Record<StreamDestinationProvider, DestinationProviderMeta> = {
  youtube: {
    provider: 'youtube',
    label: 'YouTube Live',
    endpointLabel: 'YouTube RTMP Ingest URL (Optional)',
    endpointPlaceholder: 'rtmps://a.rtmp.youtube.com/live2',
    playbackPlaceholder: 'https://www.youtube.com/watch?v=...',
    defaultBackend: 'edge_secret',
    secretExample: 'edge_secret:YOUTUBE_STREAM_KEY_MAIN',
    guidance:
      'Store the YouTube stream key in Supabase Edge Function secrets and link its reference here. Passive viewers continue watching via the independent YouTube embed URL.'
  },
  obs_whip: {
    provider: 'obs_whip',
    label: 'OBS Studio (WHIP / WebRTC)',
    endpointLabel: 'OBS WHIP Server URL',
    endpointPlaceholder: 'https://livekit.church.example/whip/sanctuary',
    playbackPlaceholder: 'https://church.example/sanctuary/live',
    defaultBackend: 'livekit_ingress',
    secretExample: 'livekit_ingress:lk_ing_main_whip',
    guidance:
      'In OBS Studio -> Settings -> Stream, choose WHIP, paste the HTTPS WHIP Server URL, and authenticate with the Bearer Token provisioned server-side by LiveKit Ingress.'
  },
  obs_rtmp: {
    provider: 'obs_rtmp',
    label: 'OBS Studio (RTMP / RTMPS)',
    endpointLabel: 'OBS RTMP / RTMPS Server URL',
    endpointPlaceholder: 'rtmps://ingress.livekit.church.example/x',
    playbackPlaceholder: 'https://church.example/sanctuary/live',
    defaultBackend: 'livekit_ingress',
    secretExample: 'livekit_ingress:lk_ing_main_rtmp',
    guidance:
      'In OBS Studio -> Settings -> Stream, choose Custom, paste the rtmps:// or rtmp:// server URL, and supply the stream key managed via your server-side LiveKit RTMP Ingress.'
  },
  cms_livekit: {
    provider: 'cms_livekit',
    label: 'CMS LiveKit Stage',
    endpointLabel: 'LiveKit Room Host URL (Optional)',
    endpointPlaceholder: 'https://livekit.church.example',
    playbackPlaceholder: 'https://church.example/portal/streaming',
    defaultBackend: 'livekit_ingress',
    secretExample: 'edge_secret:LIVEKIT_API_SECRET',
    guidance:
      'Used for in-app interactive LiveKit stage participation. Room tokens are minted exclusively inside authenticated Edge Functions using server-side secrets.'
  },
  custom_rtmp: {
    provider: 'custom_rtmp',
    label: 'Custom RTMP / CDN',
    endpointLabel: 'Custom RTMP / RTMPS Server URL',
    endpointPlaceholder: 'rtmps://stream.example.org/live',
    playbackPlaceholder: 'https://cdn.example.org/live/stream.m3u8',
    defaultBackend: 'edge_secret',
    secretExample: 'edge_secret:CUSTOM_RTMP_STREAM_KEY',
    guidance:
      'Use custom RTMP/RTMPS endpoints for partner CDNs or backup encoders. Credentials stay in server-side secret references only.'
  }
};

export interface SaveStreamDestinationInput {
  id?: string | null;
  stream_id: string;
  provider: StreamDestinationProvider;
  destination_name: string;
  playback_url?: string | null;
  ingest_endpoint?: string | null;
  external_stream_id?: string | null;
  is_primary?: boolean;
  status?: StreamDestinationStatus | null;
  credential_backend?: StreamCredentialBackend;
  secret_reference?: string | null;
  masked_key_hint?: string | null;
  public_metadata?: Record<string, any>;
}

export interface RotateDestinationCredentialInput {
  destination_id: string;
  credential_backend: StreamCredentialBackend;
  secret_reference: string;
  masked_key_hint?: string | null;
  public_metadata?: Record<string, any>;
}

const RAW_SECRET_PREFIX_REGEX = /^(rtmps?:\/\/|https?:\/\/|sk_|sk-|aiza|ghp_|eyj)/i;

export function validateDestinationIngestEndpoint(
  provider: StreamDestinationProvider,
  rawUrl: string | null | undefined
): { valid: boolean; normalized: string | null; error: string | null } {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return { valid: true, normalized: null, error: null };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, normalized: null, error: 'Enter a valid ingest endpoint URL.' };
  }

  const protocol = parsed.protocol.toLowerCase();
  if (provider === 'obs_rtmp' || provider === 'custom_rtmp') {
    if (protocol !== 'rtmp:' && protocol !== 'rtmps:') {
      return {
        valid: false,
        normalized: null,
        error: 'RTMP ingest endpoints must begin with rtmp:// or rtmps://'
      };
    }
    return { valid: true, normalized: trimmed, error: null };
  }

  if (provider === 'obs_whip') {
    if (protocol !== 'https:' && protocol !== 'http:') {
      return {
        valid: false,
        normalized: null,
        error: 'OBS WHIP endpoints must begin with https:// or http://'
      };
    }
    return { valid: true, normalized: trimmed, error: null };
  }

  if (protocol !== 'https:' && protocol !== 'http:' && protocol !== 'rtmps:' && protocol !== 'rtmp:') {
    return {
      valid: false,
      normalized: null,
      error: 'Ingest endpoint must use https://, http://, rtmps://, or rtmp://'
    };
  }
  return { valid: true, normalized: trimmed, error: null };
}

export function validateSecretReferenceInput(
  backend: StreamCredentialBackend,
  rawRef: string | null | undefined,
  options?: { required?: boolean }
): { valid: boolean; normalized: string | null; error: string | null } {
  const trimmed = (rawRef || '').trim();
  if (!trimmed) {
    if (options?.required) {
      return {
        valid: false,
        normalized: null,
        error: 'A server-side secret reference is required (never enter a raw stream key).'
      };
    }
    return { valid: true, normalized: null, error: null };
  }

  if (trimmed.length > 160) {
    return { valid: false, normalized: null, error: 'Secret reference cannot exceed 160 characters.' };
  }
  if (/\s/.test(trimmed)) {
    return { valid: false, normalized: null, error: 'Secret reference must not contain whitespace.' };
  }
  if (RAW_SECRET_PREFIX_REGEX.test(trimmed)) {
    return {
      valid: false,
      normalized: null,
      error: 'Store a server-side secret reference (e.g. edge_secret:YOUTUBE_STREAM_KEY_MAIN), not a raw stream key or URL.'
    };
  }

  if (backend === 'edge_secret') {
    if (!/^(edge_secret:)?[A-Za-z][A-Za-z0-9_]{2,79}$/.test(trimmed)) {
      return {
        valid: false,
        normalized: null,
        error: 'Edge Function secret references must match edge_secret:SECRET_NAME.'
      };
    }
    const body = trimmed.replace(/^edge_secret:/i, '').toUpperCase();
    return { valid: true, normalized: `edge_secret:${body}`, error: null };
  }

  if (backend === 'vault') {
    if (!/^(vault:)?[A-Za-z0-9_.:-]{3,120}$/.test(trimmed)) {
      return {
        valid: false,
        normalized: null,
        error: 'Vault secret references must match vault:<secret-id-or-name>.'
      };
    }
    const body = trimmed.replace(/^vault:/i, '');
    return { valid: true, normalized: `vault:${body}`, error: null };
  }

  if (backend === 'livekit_ingress') {
    if (!/^(livekit_ingress:)?[A-Za-z0-9_-]{3,120}$/.test(trimmed)) {
      return {
        valid: false,
        normalized: null,
        error: 'LiveKit ingress references must match livekit_ingress:<ingress-id>.'
      };
    }
    const body = trimmed.replace(/^livekit_ingress:/i, '');
    return { valid: true, normalized: `livekit_ingress:${body}`, error: null };
  }

  return { valid: false, normalized: null, error: 'Unsupported credential backend.' };
}

export function validateMaskedHintInput(
  rawHint: string | null | undefined
): { valid: boolean; normalized: string | null; error: string | null } {
  const trimmed = (rawHint || '').trim();
  if (!trimmed) {
    return { valid: true, normalized: null, error: null };
  }
  if (trimmed.length > 32) {
    return { valid: false, normalized: null, error: 'Masked key hint cannot exceed 32 characters.' };
  }
  if (RAW_SECRET_PREFIX_REGEX.test(trimmed)) {
    return {
      valid: false,
      normalized: null,
      error: 'Masked hint must only be a short masked preview (e.g. ••••9f3a), never a raw secret or URL.'
    };
  }
  return { valid: true, normalized: trimmed, error: null };
}

export function normalizeStreamDestinationRow(row: any): StreamDestination {
  return {
    id: row.id,
    stream_id: row.stream_id,
    provider: row.provider as StreamDestinationProvider,
    destination_name: row.destination_name || 'Untitled Destination',
    playback_url: row.playback_url ?? null,
    ingest_endpoint: row.ingest_endpoint ?? null,
    external_stream_id: row.external_stream_id ?? null,
    credential_id: row.credential_id ?? null,
    masked_key_hint: row.masked_key_hint ?? null,
    status: (row.status || 'idle') as StreamDestinationStatus,
    is_primary: Boolean(row.is_primary),
    last_error: row.last_error ?? null,
    started_at: row.started_at ?? null,
    ended_at: row.ended_at ?? null,
    created_by_profile_id: row.created_by_profile_id ?? null,
    created_at: row.created_at || new Date().toISOString(),
    updated_at: row.updated_at || new Date().toISOString(),
    credential_backend: (row.credential_backend ?? null) as StreamCredentialBackend | null,
    credential_status: (row.credential_status ?? null) as 'active' | 'revoked' | null,
    rotated_from_credential_id: row.rotated_from_credential_id ?? null
  };
}

export async function listStreamDestinations(streamId: string): Promise<StreamDestination[]> {
  const client = getStreamReadClient();
  const { data, error } = await client.rpc('list_stream_destinations', {
    p_stream_id: streamId
  });
  if (error) throw error;
  return Array.isArray(data) ? data.map(normalizeStreamDestinationRow) : [];
}

export async function listStreamDestinationsSummaryMap(
  streamIds: string[]
): Promise<Record<string, StreamDestination[]>> {
  const uniqueIds = Array.from(new Set(streamIds.filter(Boolean)));
  if (uniqueIds.length === 0) return {};

  try {
    const client = getStreamReadClient();
    const { data, error } = await client
      .from('stream_destinations')
      .select(
        'id, stream_id, provider, destination_name, playback_url, ingest_endpoint, external_stream_id, credential_id, masked_key_hint, status, is_primary, last_error, started_at, ended_at, created_by_profile_id, created_at, updated_at'
      )
      .in('stream_id', uniqueIds)
      .order('created_at', { ascending: true });

    if (error || !Array.isArray(data)) return {};
    const grouped: Record<string, StreamDestination[]> = {};
    data.forEach((row: any) => {
      const normalized = normalizeStreamDestinationRow(row);
      if (!grouped[normalized.stream_id]) grouped[normalized.stream_id] = [];
      grouped[normalized.stream_id].push(normalized);
    });
    Object.values(grouped).forEach(list => {
      list.sort((a, b) => Number(b.is_primary) - Number(a.is_primary));
    });
    return grouped;
  } catch {
    return {};
  }
}

export async function saveStreamDestination(
  input: SaveStreamDestinationInput
): Promise<StreamDestination> {
  const name = (input.destination_name || '').trim();
  if (!name) {
    throw new Error('Destination name is required.');
  }

  const playbackTrimmed = (input.playback_url || '').trim();
  if (playbackTrimmed && !isSafeHttpUrl(playbackTrimmed)) {
    throw new Error('Playback URL must begin with https:// or http://');
  }

  const ingestCheck = validateDestinationIngestEndpoint(input.provider, input.ingest_endpoint);
  if (!ingestCheck.valid) {
    throw new Error(ingestCheck.error || 'Invalid ingest endpoint URL.');
  }

  const backend = input.credential_backend || DESTINATION_PROVIDER_META[input.provider].defaultBackend;
  const secretCheck = validateSecretReferenceInput(backend, input.secret_reference);
  if (!secretCheck.valid) {
    throw new Error(secretCheck.error || 'Invalid credential secret reference.');
  }

  const hintCheck = validateMaskedHintInput(input.masked_key_hint);
  if (!hintCheck.valid) {
    throw new Error(hintCheck.error || 'Invalid masked key hint.');
  }

  const client = getStreamWriteClient();
  const { data, error } = await client.rpc('save_stream_destination', {
    p_destination_id: input.id || null,
    p_stream_id: input.stream_id,
    p_provider: input.provider,
    p_destination_name: name,
    p_playback_url: playbackTrimmed || null,
    p_ingest_endpoint: ingestCheck.normalized,
    p_external_stream_id: (input.external_stream_id || '').trim() || null,
    p_is_primary: Boolean(input.is_primary),
    p_status: input.status || null,
    p_credential_backend: backend,
    p_secret_reference: secretCheck.normalized,
    p_masked_key_hint: hintCheck.normalized,
    p_public_metadata: input.public_metadata || {}
  });

  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error('Broadcast destination was not saved.');

  const saved = normalizeStreamDestinationRow(row);
  emitStreamsUpdated({
    action: input.id ? 'destination_updated' : 'destination_created',
    streamId: saved.stream_id,
    destinationId: saved.id
  });
  return saved;
}

export async function setStreamDestinationStatus(
  destinationId: string,
  status: StreamDestinationStatus,
  lastError?: string | null
): Promise<StreamDestination> {
  const client = getStreamWriteClient();
  const { data, error } = await client.rpc('set_stream_destination_status', {
    p_destination_id: destinationId,
    p_status: status,
    p_last_error: lastError?.trim() || null
  });

  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error('Unable to update destination status.');

  const updated = normalizeStreamDestinationRow(row);
  emitStreamsUpdated({
    action: 'destination_status',
    streamId: updated.stream_id,
    destinationId: updated.id,
    status: updated.status
  });
  return updated;
}

export async function rotateStreamDestinationCredential(
  input: RotateDestinationCredentialInput
): Promise<StreamDestination> {
  const secretCheck = validateSecretReferenceInput(input.credential_backend, input.secret_reference, {
    required: true
  });
  if (!secretCheck.valid || !secretCheck.normalized) {
    throw new Error(secretCheck.error || 'A valid server-side secret reference is required.');
  }

  const hintCheck = validateMaskedHintInput(input.masked_key_hint);
  if (!hintCheck.valid) {
    throw new Error(hintCheck.error || 'Invalid masked key hint.');
  }

  const client = getStreamWriteClient();
  const { data, error } = await client.rpc('rotate_stream_destination_credential', {
    p_destination_id: input.destination_id,
    p_credential_backend: input.credential_backend,
    p_secret_reference: secretCheck.normalized,
    p_masked_key_hint: hintCheck.normalized,
    p_public_metadata: input.public_metadata || {}
  });

  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error('Unable to rotate destination credential reference.');

  const updated = normalizeStreamDestinationRow(row);
  emitStreamsUpdated({
    action: 'destination_credential_rotated',
    streamId: updated.stream_id,
    destinationId: updated.id
  });
  return updated;
}

export async function deleteStreamDestination(
  destinationId: string,
  streamId?: string
): Promise<void> {
  const client = getStreamWriteClient();
  const { error } = await client.rpc('delete_stream_destination', {
    p_destination_id: destinationId
  });
  if (error) throw error;
  emitStreamsUpdated({
    action: 'destination_deleted',
    streamId,
    destinationId
  });
}

// --- Task 5: Private & Shared Prayer Requests + Raise-Hand Stage Participation ---

export function emitStreamPrayersUpdated(detail?: Record<string, any>) {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(STREAM_PRAYERS_UPDATED_EVENT, { detail }));
  }
}

export function emitStreamStageUpdated(detail?: Record<string, any>) {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(STREAM_STAGE_UPDATED_EVENT, { detail }));
  }
}

export function normalizeStreamPrayerRequestRow(row: any): StreamPrayerRequest {
  const reqProfile = row?.requester || row?.profile;
  const asgProfile = row?.assignee;
  return {
    id: row.id,
    stream_id: row.stream_id,
    profile_id: row.profile_id,
    request_text: row.request_text || '',
    privacy_level: (row.privacy_level === 'shared' ? 'shared' : 'private') as StreamPrayerPrivacy,
    status: (row.status || 'pending') as StreamPrayerStatus,
    assigned_to_profile_id: row.assigned_to_profile_id ?? null,
    reviewed_by_profile_id: row.reviewed_by_profile_id ?? null,
    reviewed_at: row.reviewed_at ?? null,
    created_at: row.created_at || new Date().toISOString(),
    updated_at: row.updated_at || row.created_at || new Date().toISOString(),
    requester_first_name: row.requester_first_name ?? reqProfile?.first_name ?? undefined,
    requester_last_name: row.requester_last_name ?? reqProfile?.last_name ?? undefined,
    requester_avatar_url: row.requester_avatar_url ?? reqProfile?.avatar_url ?? null,
    assignee_first_name: row.assignee_first_name ?? asgProfile?.first_name ?? null,
    assignee_last_name: row.assignee_last_name ?? asgProfile?.last_name ?? null
  };
}

export function normalizeStreamJoinRequestRow(row: any): StreamJoinRequest {
  const memberProfile = row?.member || row?.profile;
  const reviewerProfile = row?.reviewer;
  return {
    id: row.id,
    stream_id: row.stream_id,
    profile_id: row.profile_id,
    request_type: (row.request_type === 'audio_video' ? 'audio_video' : 'audio') as StreamJoinRequestType,
    note: row.note ?? null,
    status: (row.status || 'pending') as StreamJoinRequestStatus,
    reviewed_by_profile_id: row.reviewed_by_profile_id ?? null,
    reviewed_at: row.reviewed_at ?? null,
    expires_at: row.expires_at ?? null,
    stage_joined_at: row.stage_joined_at ?? null,
    stage_left_at: row.stage_left_at ?? null,
    connection_state: (row.connection_state || 'offline') as StreamParticipantConnectionState,
    disconnected_at: row.disconnected_at ?? null,
    reconnect_grace_until: row.reconnect_grace_until ?? null,
    last_connected_at: row.last_connected_at ?? null,
    created_at: row.created_at || new Date().toISOString(),
    updated_at: row.updated_at || row.created_at || new Date().toISOString(),
    member_first_name: row.member_first_name ?? memberProfile?.first_name ?? undefined,
    member_last_name: row.member_last_name ?? memberProfile?.last_name ?? undefined,
    member_avatar_url: row.member_avatar_url ?? memberProfile?.avatar_url ?? null,
    reviewer_first_name: row.reviewer_first_name ?? reviewerProfile?.first_name ?? null,
    reviewer_last_name: row.reviewer_last_name ?? reviewerProfile?.last_name ?? null
  };
}

export async function setStreamStageEnabled(
  streamId: string,
  stageEnabled: boolean
): Promise<Stream> {
  const client = getStreamWriteClient();
  const { data, error } = await client.rpc('set_stream_stage_enabled', {
    p_stream_id: streamId,
    p_stage_enabled: stageEnabled
  });
  if (error) throw error;
  if (!data) throw new Error('Unable to update broadcast stage availability.');
  const updated = normalizeStreamRow(data);
  if (!updated.stage_enabled) {
    void closeLiveKitStageRoom(updated.id).catch(() => undefined);
  }
  emitStreamsUpdated({ action: 'stage_toggled', streamId: updated.id, stageEnabled: updated.stage_enabled });
  emitStreamStageUpdated({ action: 'stage_toggled', streamId: updated.id, stageEnabled: updated.stage_enabled });
  return updated;
}

export async function setStreamEngagementSettings(
  streamId: string,
  settings: { chat_enabled?: boolean; prayer_requests_enabled?: boolean }
): Promise<Stream> {
  const client = getStreamWriteClient();
  const { data, error } = await client.rpc('set_stream_engagement_settings', {
    p_stream_id: streamId,
    p_chat_enabled: typeof settings.chat_enabled === 'boolean' ? settings.chat_enabled : null,
    p_prayer_requests_enabled:
      typeof settings.prayer_requests_enabled === 'boolean' ? settings.prayer_requests_enabled : null
  });
  if (error) throw error;
  if (!data) throw new Error('Unable to update broadcast engagement settings.');
  const updated = normalizeStreamRow(data);
  emitStreamsUpdated({
    action: 'engagement_toggled',
    streamId: updated.id,
    chatEnabled: updated.chat_enabled,
    prayerRequestsEnabled: updated.prayer_requests_enabled
  });
  return updated;
}

export async function listStreamPrayerRequests(streamId: string): Promise<StreamPrayerRequest[]> {
  const client = getStreamReadClient();
  const { data, error } = await client.rpc('list_stream_prayer_requests', {
    p_stream_id: streamId
  });
  if (error) throw error;
  return Array.isArray(data) ? data.map(normalizeStreamPrayerRequestRow) : [];
}

export async function submitStreamPrayerRequest(
  streamId: string,
  rawRequestText: string,
  privacyLevel: StreamPrayerPrivacy = 'private'
): Promise<StreamPrayerRequest> {
  const text = rawRequestText.trim();
  if (!text) {
    throw new Error('Please enter your prayer request before submitting.');
  }
  if (text.length > 1500) {
    throw new Error('Prayer request cannot exceed 1500 characters.');
  }
  const client = getStreamWriteClient();
  const { data, error } = await client.rpc('submit_stream_prayer_request', {
    p_stream_id: streamId,
    p_request_text: text,
    p_privacy_level: privacyLevel
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error('Prayer request could not be submitted.');
  const normalized = normalizeStreamPrayerRequestRow(row);
  emitStreamPrayersUpdated({ action: 'submitted', streamId, prayerId: normalized.id });
  return normalized;
}

export async function updateStreamPrayerRequest(
  prayerId: string,
  options: {
    status?: StreamPrayerStatus;
    assignedToProfileId?: string | null;
    clearAssignee?: boolean;
  }
): Promise<StreamPrayerRequest> {
  const client = getStreamWriteClient();
  const { data, error } = await client.rpc('update_stream_prayer_request', {
    p_prayer_id: prayerId,
    p_status: options.status ?? null,
    p_assigned_to_profile_id: options.assignedToProfileId ?? null,
    p_clear_assignee: Boolean(options.clearAssignee)
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error('Prayer request could not be updated.');
  const normalized = normalizeStreamPrayerRequestRow(row);
  emitStreamPrayersUpdated({ action: 'updated', streamId: normalized.stream_id, prayerId: normalized.id });
  return normalized;
}

export async function deleteStreamPrayerRequest(
  prayerId: string,
  streamId?: string
): Promise<boolean> {
  const client = getStreamWriteClient();
  const { data, error } = await client.rpc('delete_stream_prayer_request', {
    p_prayer_id: prayerId
  });
  if (error) throw error;
  emitStreamPrayersUpdated({ action: 'deleted', streamId, prayerId });
  return Boolean(data ?? true);
}

export async function listStreamJoinRequests(streamId: string): Promise<StreamJoinRequest[]> {
  const client = getStreamReadClient();
  const { data, error } = await client.rpc('list_stream_join_requests', {
    p_stream_id: streamId
  });
  if (error) throw error;
  return Array.isArray(data) ? data.map(normalizeStreamJoinRequestRow) : [];
}

export async function submitStreamJoinRequest(
  streamId: string,
  requestType: StreamJoinRequestType = 'audio',
  note?: string | null
): Promise<StreamJoinRequest> {
  const trimmedNote = note ? note.trim() : null;
  if (trimmedNote && trimmedNote.length > 500) {
    throw new Error('Raise-Hand note cannot exceed 500 characters.');
  }
  const client = getStreamWriteClient();
  const { data, error } = await client.rpc('submit_stream_join_request', {
    p_stream_id: streamId,
    p_request_type: requestType,
    p_note: trimmedNote
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error('Unable to submit stage request.');
  const normalized = normalizeStreamJoinRequestRow(row);
  emitStreamStageUpdated({ action: 'submitted', streamId, requestId: normalized.id });
  return normalized;
}

export async function cancelStreamJoinRequest(
  requestId: string,
  streamId?: string
): Promise<StreamJoinRequest> {
  const client = getStreamWriteClient();
  const { data, error } = await client.rpc('cancel_stream_join_request', {
    p_request_id: requestId
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error('Unable to withdraw stage request.');
  const normalized = normalizeStreamJoinRequestRow(row);
  emitStreamStageUpdated({ action: 'cancelled', streamId: streamId || normalized.stream_id, requestId: normalized.id });
  return normalized;
}

export async function reviewStreamJoinRequest(
  requestId: string,
  decision: 'approved' | 'rejected' | 'removed',
  ttlMinutes = 30
): Promise<StreamJoinRequest> {
  const client = getStreamWriteClient();
  const { data, error } = await client.rpc('review_stream_join_request', {
    p_request_id: requestId,
    p_decision: decision,
    p_ttl_minutes: ttlMinutes
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error('Unable to moderate stage request.');
  const normalized = normalizeStreamJoinRequestRow(row);
  if (decision === 'removed') {
    void revokeLiveKitStageParticipant(normalized.stream_id, normalized.profile_id).catch(() => undefined);
  }
  emitStreamStageUpdated({ action: `reviewed_${decision}`, streamId: normalized.stream_id, requestId: normalized.id });
  return normalized;
}

export async function enterStreamStage(requestId: string): Promise<StreamJoinRequest> {
  const client = getStreamWriteClient();
  const { data, error } = await client.rpc('enter_stream_stage', {
    p_request_id: requestId
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error('Unable to enter live stage.');
  const normalized = normalizeStreamJoinRequestRow(row);
  emitStreamStageUpdated({ action: 'entered_stage', streamId: normalized.stream_id, requestId: normalized.id });
  return normalized;
}

export function subscribeToStreamPrayerRequests(
  streamId: string,
  onChanged: (payload?: { eventType?: string; id?: string }) => void
): () => void {
  const client = getStreamReadClient();
  const channel = client.channel(`stream_prayers:${streamId}`);

  channel
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'stream_prayer_requests',
        filter: `stream_id=eq.${streamId}`
      },
      (payload: any) => {
        onChanged({
          eventType: payload?.eventType,
          id: payload?.new?.id || payload?.old?.id
        });
      }
    )
    .subscribe();

  const handleWindowSync = (e: Event) => {
    const detail = (e as CustomEvent)?.detail;
    if (!detail?.streamId || detail.streamId === streamId) {
      onChanged({ eventType: detail?.action, id: detail?.prayerId });
    }
  };
  const handleStorageSync = (e: StorageEvent) => {
    if (e.key === 'faithconnect_db_v2') {
      onChanged({ eventType: 'storage' });
    }
  };

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener(STREAM_PRAYERS_UPDATED_EVENT, handleWindowSync);
    window.addEventListener('storage', handleStorageSync);
  }

  return () => {
    try {
      client.removeChannel(channel);
    } catch {
      // Ignore cleanup errors
    }
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener(STREAM_PRAYERS_UPDATED_EVENT, handleWindowSync);
      window.removeEventListener('storage', handleStorageSync);
    }
  };
}

export function subscribeToStreamJoinRequests(
  streamId: string,
  onChanged: (payload?: { eventType?: string; id?: string }) => void
): () => void {
  const client = getStreamReadClient();
  const channel = client.channel(`stream_stage:${streamId}`);

  channel
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'stream_join_requests',
        filter: `stream_id=eq.${streamId}`
      },
      (payload: any) => {
        onChanged({
          eventType: payload?.eventType,
          id: payload?.new?.id || payload?.old?.id
        });
      }
    )
    .subscribe();

  const handleWindowSync = (e: Event) => {
    const detail = (e as CustomEvent)?.detail;
    if (!detail?.streamId || detail.streamId === streamId) {
      onChanged({ eventType: detail?.action, id: detail?.requestId });
    }
  };
  const handleStorageSync = (e: StorageEvent) => {
    if (e.key === 'faithconnect_db_v2') {
      onChanged({ eventType: 'storage' });
    }
  };

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener(STREAM_STAGE_UPDATED_EVENT, handleWindowSync);
    window.addEventListener('storage', handleStorageSync);
  }

  return () => {
    try {
      client.removeChannel(channel);
    } catch {
      // Ignore cleanup errors
    }
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener(STREAM_STAGE_UPDATED_EVENT, handleWindowSync);
      window.removeEventListener('storage', handleStorageSync);
    }
  };
}

// --- Task 6: Server-Side LiveKit Stage Token Issuance & Participant Revocation ---

async function parseEdgeFunctionErrorBody(error: any): Promise<Record<string, any> | null> {
  try {
    if (error && typeof error === 'object' && 'context' in error && error.context instanceof Response) {
      const cloned = error.context.clone();
      return (await cloned.json()) as Record<string, any>;
    }
  } catch {
    // Ignore non-JSON error payloads
  }
  return null;
}

export async function requestLiveKitStageToken(
  streamId: string,
  requestedRole: LiveKitStageRole = 'viewer'
): Promise<LiveKitStageTokenResponse> {
  const client = getStreamWriteClient();
  const { data, error } = await client.functions.invoke('livekit-stage-token', {
    body: {
      action: 'issue_token',
      streamId,
      requestedRole
    }
  });

  if (error) {
    const parsed = await parseEdgeFunctionErrorBody(error);
    if (parsed?.configured === false && parsed?.authorization) {
      const auth = parsed.authorization;
      return {
        configured: false,
        roomName: String(auth.roomName || ''),
        participantIdentity: String(auth.participantIdentity || ''),
        participantName: String(auth.participantName || ''),
        stageRole: (auth.stageRole || requestedRole) as LiveKitStageRole,
        requestType: auth.requestType ?? null,
        joinRequestId: auth.joinRequestId ?? null,
        canPublish: Boolean(auth.canPublish),
        canPublishSources: Array.isArray(auth.canPublishSources)
          ? (auth.canPublishSources as LiveKitPublishSource[])
          : [],
        canSubscribe: Boolean(auth.canSubscribe ?? true),
        canPublishData: Boolean(auth.canPublishData),
        roomAdmin: Boolean(auth.roomAdmin),
        ttlSeconds: Number(auth.ttlSeconds || 900),
        expiresAt: String(auth.expiresAt || new Date(Date.now() + 900000).toISOString()),
        error: String(parsed.error || 'LiveKit Cloud server credentials are not configured yet.')
      };
    }
    throw new Error(parsed?.error || error.message || 'Unable to authorize LiveKit stage access.');
  }

  if (!data) {
    throw new Error('LiveKit token service returned an empty response.');
  }

  if (data.configured === false) {
    return {
      configured: false,
      roomName: String(data.roomName || ''),
      participantIdentity: String(data.participantIdentity || ''),
      participantName: String(data.participantName || ''),
      stageRole: (data.stageRole || requestedRole) as LiveKitStageRole,
      requestType: data.requestType ?? null,
      joinRequestId: data.joinRequestId ?? null,
      canPublish: Boolean(data.canPublish),
      canPublishSources: Array.isArray(data.canPublishSources)
        ? (data.canPublishSources as LiveKitPublishSource[])
        : [],
      canSubscribe: Boolean(data.canSubscribe ?? true),
      canPublishData: Boolean(data.canPublishData),
      roomAdmin: Boolean(data.roomAdmin),
      ttlSeconds: Number(data.ttlSeconds || 900),
      expiresAt: String(data.expiresAt || new Date(Date.now() + 900000).toISOString()),
      error: data.error ? String(data.error) : undefined
    };
  }

  if (!data.token || !data.serverUrl) {
    throw new Error(data.error || 'LiveKit token response did not include connection credentials.');
  }

  return {
    configured: true,
    token: String(data.token),
    serverUrl: String(data.serverUrl),
    roomName: String(data.roomName || ''),
    participantIdentity: String(data.participantIdentity || ''),
    participantName: String(data.participantName || ''),
    stageRole: (data.stageRole || requestedRole) as LiveKitStageRole,
    requestType: data.requestType ?? null,
    joinRequestId: data.joinRequestId ?? null,
    canPublish: Boolean(data.canPublish),
    canPublishSources: Array.isArray(data.canPublishSources)
      ? (data.canPublishSources as LiveKitPublishSource[])
      : [],
    canSubscribe: Boolean(data.canSubscribe ?? true),
    canPublishData: Boolean(data.canPublishData),
    roomAdmin: Boolean(data.roomAdmin),
    ttlSeconds: Number(data.ttlSeconds || 900),
    expiresAt: String(data.expiresAt || new Date(Date.now() + 900000).toISOString())
  };
}

export async function revokeLiveKitStageParticipant(
  streamId: string,
  targetProfileId: string
): Promise<{ ok: boolean; enforcedOnLiveKit: boolean }> {
  const client = getStreamWriteClient();
  const { data, error } = await client.functions.invoke('livekit-stage-token', {
    body: {
      action: 'revoke_participant',
      streamId,
      targetProfileId
    }
  });
  if (error) {
    const parsed = await parseEdgeFunctionErrorBody(error);
    throw new Error(parsed?.error || error.message || 'Unable to remove participant from LiveKit stage.');
  }
  return {
    ok: Boolean(data?.ok ?? true),
    enforcedOnLiveKit: Boolean(data?.enforcedOnLiveKit ?? false)
  };
}

export async function closeLiveKitStageRoom(
  streamId: string
): Promise<{ ok: boolean; enforcedOnLiveKit: boolean }> {
  const client = getStreamWriteClient();
  const { data, error } = await client.functions.invoke('livekit-stage-token', {
    body: {
      action: 'close_room',
      streamId
    }
  });
  if (error) {
    const parsed = await parseEdgeFunctionErrorBody(error);
    throw new Error(parsed?.error || error.message || 'Unable to close LiveKit stage room.');
  }
  return {
    ok: Boolean(data?.ok ?? true),
    enforcedOnLiveKit: Boolean(data?.enforcedOnLiveKit ?? false)
  };
}

// --- Task 7: Reliability Reconciliation, Connection Telemetry, Recordings & Operational Monitoring ---

export function emitStreamRecordingsUpdated(detail?: Record<string, any>) {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(STREAM_RECORDINGS_UPDATED_EVENT, { detail }));
  }
}

export function emitStreamOperationalEventsUpdated(detail?: Record<string, any>) {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(STREAM_OPERATIONAL_EVENTS_UPDATED_EVENT, { detail }));
  }
}

export function formatStreamDuration(durationSeconds: number | null | undefined): string {
  if (durationSeconds === null || durationSeconds === undefined || Number.isNaN(durationSeconds) || durationSeconds < 0) {
    return '—';
  }
  const total = Math.floor(durationSeconds);
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) {
    return `${hours}h ${mins.toString().padStart(2, '0')}m`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function normalizeStreamRecordingRow(row: any): StreamRecording {
  return {
    id: row.id,
    stream_id: row.stream_id,
    recording_title: row.recording_title || 'Broadcast Recording',
    provider: (row.provider || 'manual_url') as StreamRecordingProvider,
    external_egress_id: row.external_egress_id ?? null,
    playback_url: row.playback_url ?? null,
    storage_path: row.storage_path ?? null,
    status: (row.status || 'ready') as StreamRecordingStatus,
    duration_seconds:
      row.duration_seconds !== null && row.duration_seconds !== undefined
        ? Number(row.duration_seconds)
        : null,
    file_size_bytes:
      row.file_size_bytes !== null && row.file_size_bytes !== undefined
        ? Number(row.file_size_bytes)
        : null,
    started_at: row.started_at || row.created_at || new Date().toISOString(),
    ended_at: row.ended_at ?? null,
    is_published: Boolean(row.is_published),
    metadata: row.metadata && typeof row.metadata === 'object' ? row.metadata : {},
    created_by_profile_id: row.created_by_profile_id ?? null,
    created_at: row.created_at || new Date().toISOString(),
    updated_at: row.updated_at || row.created_at || new Date().toISOString()
  };
}

export function normalizeStreamOperationalEventRow(row: any): StreamOperationalEvent {
  return {
    id: row.id,
    stream_id: row.stream_id,
    branch_id: row.branch_id ?? null,
    source: (row.source || 'lifecycle') as StreamOperationalSource,
    severity: (row.severity || 'info') as StreamOperationalSeverity,
    event_type: row.event_type || 'stream.event',
    message: row.message || '',
    external_event_id: row.external_event_id ?? null,
    actor_profile_id: row.actor_profile_id ?? null,
    details: row.details && typeof row.details === 'object' ? row.details : {},
    created_at: row.created_at || new Date().toISOString()
  };
}

export async function syncLiveKitStageRoom(streamId: string): Promise<LiveKitRoomSyncResult> {
  const client = getStreamWriteClient();
  const { data, error } = await client.functions.invoke('livekit-stage-token', {
    body: {
      action: 'sync_room',
      streamId
    }
  });
  if (error) {
    const parsed = await parseEdgeFunctionErrorBody(error);
    throw new Error(parsed?.error || error.message || 'Unable to synchronize LiveKit room state.');
  }
  emitStreamsUpdated({ action: 'livekit_synced', streamId });
  emitStreamStageUpdated({ action: 'livekit_synced', streamId });
  emitStreamOperationalEventsUpdated({ action: 'synced', streamId });
  return {
    ok: Boolean(data?.ok ?? true),
    enforcedOnLiveKit: Boolean(data?.enforcedOnLiveKit ?? false),
    roomName: String(data?.roomName || ''),
    reconciliation: data?.reconciliation || {
      stream_id: streamId,
      room_status: 'idle',
      active_participants: 0,
      connected_requests: 0,
      grace_disconnected: 0,
      expired_requests: 0,
      synced_at: new Date().toISOString()
    }
  };
}

export async function reportStreamParticipantConnection(
  streamId: string,
  state: 'connected' | 'reconnecting' | 'dropped' | 'offline',
  reason?: string | null,
  severity: StreamOperationalSeverity = 'info'
): Promise<void> {
  const client = getStreamWriteClient();
  const { error } = await client.rpc('report_stream_participant_connection', {
    p_stream_id: streamId,
    p_state: state,
    p_reason: reason?.trim() || null,
    p_severity: severity
  });
  if (error) throw error;
  emitStreamStageUpdated({ action: 'connection_telemetry', streamId, state });
  emitStreamOperationalEventsUpdated({ action: 'client_rtc', streamId });
}

export async function listStreamRecordings(streamId?: string | null): Promise<StreamRecording[]> {
  const client = getStreamReadClient();
  const { data, error } = await client.rpc('list_stream_recordings', {
    p_stream_id: streamId || null
  });
  if (error) throw error;
  return Array.isArray(data) ? data.map(normalizeStreamRecordingRow) : [];
}

export interface SaveStreamRecordingInput {
  id?: string | null;
  stream_id: string;
  recording_title: string;
  provider?: StreamRecordingProvider;
  playback_url?: string | null;
  status?: StreamRecordingStatus;
  duration_seconds?: number | null;
  file_size_bytes?: number | null;
  is_published?: boolean;
  external_egress_id?: string | null;
  metadata?: Record<string, any>;
}

export async function saveStreamRecording(input: SaveStreamRecordingInput): Promise<StreamRecording> {
  const title = (input.recording_title || '').trim();
  if (!title) {
    throw new Error('Recording title is required.');
  }
  const cleanUrl = (input.playback_url || '').trim();
  if (cleanUrl && !isSafeHttpUrl(cleanUrl)) {
    throw new Error('Recording playback URL must begin with https:// or http://');
  }

  const client = getStreamWriteClient();
  const { data, error } = await client.rpc('save_stream_recording', {
    p_recording_id: input.id || null,
    p_stream_id: input.stream_id,
    p_recording_title: title,
    p_provider: input.provider || 'manual_url',
    p_playback_url: cleanUrl || null,
    p_status: input.status || 'ready',
    p_duration_seconds:
      input.duration_seconds !== undefined && input.duration_seconds !== null
        ? Math.max(0, Math.round(input.duration_seconds))
        : null,
    p_file_size_bytes:
      input.file_size_bytes !== undefined && input.file_size_bytes !== null
        ? Math.max(0, Math.round(input.file_size_bytes))
        : null,
    p_is_published: Boolean(input.is_published),
    p_external_egress_id: input.external_egress_id?.trim() || null,
    p_metadata: input.metadata || {}
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error('Recording could not be saved.');
  const saved = normalizeStreamRecordingRow(row);
  emitStreamRecordingsUpdated({ action: input.id ? 'updated' : 'created', streamId: saved.stream_id, recordingId: saved.id });
  emitStreamsUpdated({ action: 'recording_saved', streamId: saved.stream_id });
  return saved;
}

export async function deleteStreamRecording(recordingId: string, streamId?: string): Promise<void> {
  const client = getStreamWriteClient();
  const { error } = await client.rpc('delete_stream_recording', {
    p_recording_id: recordingId
  });
  if (error) throw error;
  emitStreamRecordingsUpdated({ action: 'deleted', streamId, recordingId });
}

export async function listStreamOperationalEvents(
  streamId?: string | null,
  limit = 50
): Promise<StreamOperationalEvent[]> {
  const client = getStreamReadClient();
  const { data, error } = await client.rpc('list_stream_operational_events', {
    p_stream_id: streamId || null,
    p_limit: limit
  });
  if (error) throw error;
  return Array.isArray(data) ? data.map(normalizeStreamOperationalEventRow) : [];
}

export async function listStreamOperationalSummaries(
  streamId?: string | null
): Promise<StreamAnalyticsSummary[]> {
  const client = getStreamReadClient();
  const { data, error } = await client.rpc('get_stream_operational_summary', {
    p_stream_id: streamId || null
  });
  if (error) throw error;
  if (!Array.isArray(data)) return [];
  return data.map((row: any) => ({
    stream_id: row.stream_id,
    title: row.title || 'Broadcast',
    status: row.status || 'scheduled',
    view_count: Number(row.view_count ?? 0),
    peak_concurrent_viewers: Number(row.peak_concurrent_viewers ?? row.view_count ?? 0),
    chat_messages_count: Number(row.chat_messages_count ?? 0),
    prayer_requests_count: Number(row.prayer_requests_count ?? 0),
    stage_participants_count: Number(row.stage_participants_count ?? 0),
    active_stage_speakers_count: Number(row.active_stage_speakers_count ?? 0),
    recordings_count: Number(row.recordings_count ?? 0),
    published_recordings_count: Number(row.published_recordings_count ?? 0),
    warning_events_count: Number(row.warning_events_count ?? 0),
    error_events_count: Number(row.error_events_count ?? 0),
    duration_seconds:
      row.duration_seconds !== null && row.duration_seconds !== undefined
        ? Number(row.duration_seconds)
        : null,
    livekit_room_status: (row.livekit_room_status || 'idle') as StreamAnalyticsSummary['livekit_room_status'],
    livekit_active_participants: Number(row.livekit_active_participants ?? 0),
    recording_status: (row.recording_status || 'none') as StreamAnalyticsSummary['recording_status'],
    last_error: row.last_error ?? null,
    livekit_last_webhook_at: row.livekit_last_webhook_at ?? null,
    livekit_last_synced_at: row.livekit_last_synced_at ?? null
  }));
}

export function subscribeToStreamRecordings(
  streamId: string | null | undefined,
  onChanged: () => void
): () => void {
  const client = getStreamReadClient();
  const channel = client.channel(`stream_recordings:${streamId || 'all'}`);
  channel
    .on(
      'postgres_changes',
      streamId
        ? {
            event: '*',
            schema: 'public',
            table: 'stream_recordings',
            filter: `stream_id=eq.${streamId}`
          }
        : {
            event: '*',
            schema: 'public',
            table: 'stream_recordings'
          },
      () => onChanged()
    )
    .subscribe();

  const handleWindowSync = (e: Event) => {
    const detail = (e as CustomEvent)?.detail;
    if (!streamId || !detail?.streamId || detail.streamId === streamId) onChanged();
  };
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener(STREAM_RECORDINGS_UPDATED_EVENT, handleWindowSync);
  }
  return () => {
    try {
      client.removeChannel(channel);
    } catch {
      // Ignore cleanup errors
    }
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener(STREAM_RECORDINGS_UPDATED_EVENT, handleWindowSync);
    }
  };
}

export function subscribeToStreamOperationalEvents(
  streamId: string,
  onChanged: () => void
): () => void {
  const client = getStreamReadClient();
  const channel = client.channel(`stream_operational_events:${streamId}`);
  channel
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'stream_operational_events',
        filter: `stream_id=eq.${streamId}`
      },
      () => onChanged()
    )
    .subscribe();

  const handleWindowSync = (e: Event) => {
    const detail = (e as CustomEvent)?.detail;
    if (!detail?.streamId || detail.streamId === streamId) onChanged();
  };
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener(STREAM_OPERATIONAL_EVENTS_UPDATED_EVENT, handleWindowSync);
  }
  return () => {
    try {
      client.removeChannel(channel);
    } catch {
      // Ignore cleanup errors
    }
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener(STREAM_OPERATIONAL_EVENTS_UPDATED_EVENT, handleWindowSync);
    }
  };
}



