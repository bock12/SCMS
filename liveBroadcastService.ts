import { supabase } from './supabaseClient';
import {
  resolveDataClient,
  supabaseAuthEnabled,
  supabaseDataClient,
  supabaseIntegrationEnabled
} from './supabaseIntegration';
import type { ChatMention, ChatMessage, ChurchEvent, EventOccurrence, Profile, Stream } from './types';
import { formatLocalDateKey } from './eventAccountService';

export const STREAMS_UPDATED_EVENT = 'church_streams_updated';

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
  if (typeof window !== 'undefined') {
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
  platformHint?: Stream['platform']
): ParsedBroadcastMedia {
  const trimmed = (rawUrl || '').trim();
  const fallbackPlatform: Stream['platform'] = platformHint || 'youtube';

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
        embedUrl: `https://www.youtube.com/embed/${videoId}?rel=0`,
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
        embedUrl: `https://www.youtube.com/embed/live_stream?channel=${encodeURIComponent(channelParam)}`,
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
        embedUrl: `https://www.youtube.com/embed/live_stream?channel=${encodeURIComponent(channelId)}`,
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
    stage_enabled: Boolean(row.stage_enabled ?? false)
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
    p_event_occurrence_date: eventId ? occurrenceDate : null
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

