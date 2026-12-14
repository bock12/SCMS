import { beforeEach, describe, expect, test } from 'bun:test';

const values = new Map<string, string>();
const memoryStorage = {
  getItem(key: string) {
    return values.get(key) ?? null;
  },
  setItem(key: string, value: string) {
    values.set(key, String(value));
  },
  removeItem(key: string) {
    values.delete(key);
  },
  clear() {
    values.clear();
  },
  key(index: number) {
    return [...values.keys()][index] ?? null;
  },
  get length() {
    return values.size;
  }
};

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: memoryStorage
});

const { supabase } = await import('./supabaseClient');
const {
  isDirectAudioMediaUrl,
  isDirectVideoMediaUrl,
  listPublicMediaBroadcasts,
  listPublicMediaRecordings,
  listPublicStreamChatMessages,
  listPublicStreamSharedPrayers,
  moderateStreamChatMessage,
  parseBroadcastMediaUrl,
  partitionAndRankPublicStreams,
  saveChurchStream,
  saveStreamRecording,
  sendStreamChatMessage,
  setStreamEngagementSettings,
  submitStreamPrayerRequest,
  updateStreamPrayerRequest
} = await import('./liveBroadcastService');
const {
  DEFAULT_PUBLIC_WEBSITE_CMS,
  loadPublicWebsiteCmsState,
  sanitizeCmsMediaUrl,
  savePublicWebsiteCmsContent
} = await import('./websiteCmsService');

beforeEach(() => {
  memoryStorage.clear();
});

async function signInSuperAdmin() {
  const res = await supabase.auth.signInWithPassword({
    email: 'admin@faithconnect.church',
    password: 'password123'
  });
  expect(res.error).toBeNull();
}

describe('Public Media Centre streaming, recordings, and CMS integration', () => {
  test('parseBroadcastMediaUrl preserves youtube.com by default and uses youtube-nocookie.com when privacyEnhanced is true', () => {
    const standard = parseBroadcastMediaUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'youtube');
    expect(standard.valid).toBe(true);
    expect(standard.embedUrl).toBe('https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0');

    const privacy = parseBroadcastMediaUrl('https://youtu.be/dQw4w9WgXcQ', 'youtube', {
      privacyEnhanced: true
    });
    expect(privacy.valid).toBe(true);
    expect(privacy.embedUrl).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0');
    expect(privacy.watchUrl).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(privacy.suggestedThumbnailUrl).toBe('https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg');

    const unsafe = parseBroadcastMediaUrl('javascript:alert(1)', 'youtube', { privacyEnhanced: true });
    expect(unsafe.valid).toBe(false);

    expect(isDirectVideoMediaUrl('https://cdn.example.org/sermons/sunday-service.mp4?v=1')).toBe(true);
    expect(isDirectVideoMediaUrl('javascript:alert(1)')).toBe(false);
    expect(isDirectAudioMediaUrl('https://cdn.example.org/audio/message.mp3')).toBe(true);
    expect(isDirectAudioMediaUrl('https://youtube.com/watch?v=dQw4w9WgXcQ')).toBe(false);
  });

  test('anonymous public RPCs expose only sanitized public broadcasts and published ready recordings', async () => {
    await signInSuperAdmin();

    const mainLive = await saveChurchStream({
      branch_id: 'branch-1',
      title: 'Main Sanctuary Sunday Worship',
      description: 'Live worship from Headquarters',
      platform: 'youtube',
      privacy: 'public',
      status: 'live',
      embed_url: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
      scheduled_start: '2026-12-08T09:00:00.000Z'
    });

    const membersOnlyLive = await saveChurchStream({
      branch_id: 'branch-1',
      title: 'Members-Only Workers Meeting',
      description: 'Private internal session',
      platform: 'youtube',
      privacy: 'members_only',
      status: 'live',
      embed_url: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
      scheduled_start: '2026-12-08T08:00:00.000Z'
    });

    const cancelledPublic = await saveChurchStream({
      branch_id: 'branch-1',
      title: 'Cancelled Outreach Broadcast',
      description: 'Should stay hidden',
      platform: 'youtube',
      privacy: 'public',
      status: 'cancelled',
      embed_url: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
      scheduled_start: '2026-12-07T09:00:00.000Z'
    });

    const endedReplay = await saveChurchStream({
      branch_id: 'branch-2',
      title: 'Midweek Faith Clinic Replay',
      description: 'Archived Wednesday service',
      platform: 'youtube',
      privacy: 'public',
      status: 'ended',
      embed_url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      scheduled_start: '2026-12-04T18:00:00.000Z'
    });

    await saveStreamRecording({
      stream_id: endedReplay.id,
      recording_title: 'Part 1 - Full Service',
      provider: 'manual_url',
      playback_url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      status: 'ready',
      duration_seconds: 3420,
      is_published: true
    });

    await saveStreamRecording({
      stream_id: endedReplay.id,
      recording_title: 'Unpublished Draft Cut',
      provider: 'manual_url',
      playback_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      status: 'ready',
      duration_seconds: 1200,
      is_published: false
    });

    await supabase.auth.signOut();

    const rawBroadcastsRes = await supabase.rpc('get_public_media_broadcasts');
    expect(rawBroadcastsRes.error).toBeNull();
    const rawRows = (rawBroadcastsRes.data || []) as any[];
    expect(rawRows.some(r => r.id === mainLive.id)).toBe(true);
    expect(rawRows.some(r => r.id === endedReplay.id)).toBe(true);
    expect(rawRows.some(r => r.id === membersOnlyLive.id)).toBe(false);
    expect(rawRows.some(r => r.id === cancelledPublic.id)).toBe(false);
    rawRows.forEach(r => {
      expect(r.last_error).toBeUndefined();
      expect(r.livekit_room_name).toBeUndefined();
      expect(r.livekit_last_webhook_at).toBeUndefined();
    });

    const rawRecsRes = await supabase.rpc('get_public_media_recordings');
    expect(rawRecsRes.error).toBeNull();
    const rawRecs = (rawRecsRes.data || []) as any[];
    expect(rawRecs.some(r => r.stream_id === endedReplay.id && r.recording_title === 'Part 1 - Full Service')).toBe(true);
    expect(rawRecs.some(r => r.recording_title === 'Unpublished Draft Cut')).toBe(false);
    rawRecs.forEach(r => {
      expect(r.storage_path).toBeUndefined();
      expect(r.created_by_profile_id).toBeUndefined();
      expect(r.metadata).toBeUndefined();
    });

    const directAnonStreamsRes = await supabase.from('streams').select('*');
    expect(directAnonStreamsRes.error?.code).toBe('42501');
    expect(directAnonStreamsRes.data).toBeNull();

    const broadcasts = await listPublicMediaBroadcasts();
    const recordings = await listPublicMediaRecordings();
    expect(broadcasts.some(b => b.id === mainLive.id)).toBe(true);
    expect(recordings.some(r => r.stream_id === endedReplay.id)).toBe(true);
  });

  test('listPublicMediaBroadcasts fails closed to [] when RPC fails and never falls back to direct streams table queries', async () => {
    let directTableReadAttempted = false;
    const failingRpcClient = {
      rpc: async () => ({
        data: null,
        error: { code: '42501', message: 'permission denied for function get_public_media_broadcasts' }
      }),
      from: () => {
        directTableReadAttempted = true;
        throw new Error('listPublicMediaBroadcasts must not query streams directly');
      }
    };

    const onRpcError = await listPublicMediaBroadcasts(failingRpcClient);
    expect(onRpcError).toEqual([]);
    expect(directTableReadAttempted).toBe(false);

    const throwingRpcClient = {
      rpc: async () => {
        throw new Error('Network failure');
      },
      from: () => {
        directTableReadAttempted = true;
        throw new Error('listPublicMediaBroadcasts must not query streams directly');
      }
    };

    const onRpcThrow = await listPublicMediaBroadcasts(throwingRpcClient);
    expect(onRpcThrow).toEqual([]);
    expect(directTableReadAttempted).toBe(false);
  });

  test('partitionAndRankPublicStreams enforces all_branches main-first ranking vs main_branch_only filter', () => {
    const branches = [
      { id: 'b-main', is_main_branch: true },
      { id: 'b-east', is_main_branch: false }
    ];
    const base = {
      description: '',
      platform: 'youtube' as const,
      privacy: 'public' as const,
      visibility: 'public' as const,
      embed_url: 'https://www.youtube.com/embed/M7lc1UVf-VE',
      stream_url: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
      view_count: 0
    };

    const streams = [
      {
        ...base,
        id: 'live-east',
        branch_id: 'b-east',
        title: 'East Branch Live',
        status: 'live' as const,
        scheduled_start: '2026-12-08T08:00:00Z',
        started_at: '2026-12-08T08:05:00Z'
      },
      {
        ...base,
        id: 'live-main',
        branch_id: 'b-main',
        title: 'Main Branch Live',
        status: 'live' as const,
        scheduled_start: '2026-12-08T07:30:00Z',
        started_at: '2026-12-08T07:35:00Z'
      },
      {
        ...base,
        id: 'upcoming-later',
        branch_id: 'b-main',
        title: 'Later Service',
        status: 'scheduled' as const,
        scheduled_start: '2026-12-12T10:00:00Z'
      },
      {
        ...base,
        id: 'upcoming-sooner',
        branch_id: null,
        title: 'Sooner Combined Service',
        status: 'scheduled' as const,
        scheduled_start: '2026-12-09T18:00:00Z'
      },
      {
        ...base,
        id: 'ended-no-media',
        branch_id: 'b-main',
        title: 'Ended Without Replay',
        status: 'ended' as const,
        embed_url: '',
        stream_url: '',
        scheduled_start: '2026-12-01T10:00:00Z'
      },
      {
        ...base,
        id: 'ended-with-url',
        branch_id: 'b-east',
        title: 'Ended With Replay',
        status: 'ended' as const,
        scheduled_start: '2026-12-02T10:00:00Z',
        ended_at: '2026-12-02T12:00:00Z'
      }
    ];

    const allBranches = partitionAndRankPublicStreams(streams, {
      liveScope: 'all_branches',
      branches
    });
    expect(allBranches.liveStreams.map(s => s.id)).toEqual(['live-main', 'live-east']);
    expect(allBranches.upcomingStreams.map(s => s.id)).toEqual(['upcoming-sooner', 'upcoming-later']);
    expect(allBranches.archivedStreams.map(s => s.id)).toEqual(['ended-with-url']);

    const mainOnly = partitionAndRankPublicStreams(streams, {
      liveScope: 'main_branch_only',
      branches
    });
    expect(mainOnly.liveStreams.map(s => s.id)).toEqual(['live-main']);
    expect(mainOnly.upcomingStreams.map(s => s.id)).toEqual(['upcoming-sooner', 'upcoming-later']);
    expect(mainOnly.archivedStreams).toHaveLength(0);
  });

  test('persists mediaSection CMS configuration and broadcast display toggles', async () => {
    await signInSuperAdmin();

    const nextCms = structuredClone(DEFAULT_PUBLIC_WEBSITE_CMS);
    nextCms.mediaSection = {
      eyebrow: 'SANCTUARY MEDIA',
      title: 'Live Broadcasts & Sermon Archive',
      lead: 'Join Main Sanctuary or branch livestreams online.',
      liveScope: 'main_branch_only',
      showLiveSection: true,
      showUpcomingBroadcasts: false,
      showRecentSermons: true,
      showAudioResources: true,
      enableShareButton: false,
      offlineStandbyNote: 'Broadcasts go live every Sunday at 8:30 AM.',
      ctaTitle: 'Join Interactive Fellowship',
      ctaBody: 'Sign in to pray live and participate.',
      ctaButtonLabel: 'Enter Portal'
    };

    const saved = await savePublicWebsiteCmsContent(nextCms);
    expect(saved.mediaSection.liveScope).toBe('main_branch_only');
    expect(saved.mediaSection.showUpcomingBroadcasts).toBe(false);
    expect(saved.mediaSection.enableShareButton).toBe(false);
    expect(saved.mediaSection.ctaButtonLabel).toBe('Enter Portal');

    await supabase.auth.signOut();
    const publicState = await loadPublicWebsiteCmsState({ includeUnpublished: false });
    expect(publicState.content.mediaSection.title).toBe('Live Broadcasts & Sermon Archive');
    expect(publicState.content.mediaSection.liveScope).toBe('main_branch_only');
    expect(publicState.content.mediaSection.showUpcomingBroadcasts).toBe(false);
  });

  test('public chat and shared prayer RPCs expose only visible/shared items on public streams without PII', async () => {
    await signInSuperAdmin();

    const { data: adminProfileRow, error: profileErr } = await supabase
      .from('profiles')
      .select('*')
      .eq('email', 'admin@faithconnect.church')
      .single();
    expect(profileErr).toBeNull();
    const adminProfile = adminProfileRow as any;

    const publicLive = await saveChurchStream({
      branch_id: 'branch-1',
      title: 'Sunday Morning Worship Live',
      description: 'Public worship service',
      platform: 'youtube',
      privacy: 'public',
      status: 'live',
      embed_url: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
      scheduled_start: '2026-12-08T09:00:00.000Z'
    });

    const membersOnlyLive = await saveChurchStream({
      branch_id: 'branch-1',
      title: 'Private Leaders Broadcast',
      description: 'Internal broadcast',
      platform: 'youtube',
      privacy: 'members_only',
      status: 'live',
      embed_url: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
      scheduled_start: '2026-12-08T11:00:00.000Z'
    });

    const visibleMsg = await sendStreamChatMessage(publicLive.id, adminProfile, 'Glory to God in the sanctuary!');
    const hiddenMsg = await sendStreamChatMessage(publicLive.id, adminProfile, 'Moderated spam message');
    await moderateStreamChatMessage(hiddenMsg.id, 'hidden');

    await sendStreamChatMessage(membersOnlyLive.id, adminProfile, 'Confidential leader chat');

    const sharedPrayer = await submitStreamPrayerRequest(
      publicLive.id,
      'Please pray for safe travels for our mission team.',
      'shared'
    );
    await submitStreamPrayerRequest(
      publicLive.id,
      'Confidential personal medical matter.',
      'private'
    );
    const archivedSharedPrayer = await submitStreamPrayerRequest(
      publicLive.id,
      'Archived shared prayer note.',
      'shared'
    );
    await updateStreamPrayerRequest(archivedSharedPrayer.id, { status: 'archived' });
    await submitStreamPrayerRequest(
      membersOnlyLive.id,
      'Internal leader stream prayer request.',
      'shared'
    );

    await supabase.auth.signOut();

    const rawChatRes = await supabase.rpc('get_public_stream_chat_messages', {
      p_stream_id: publicLive.id
    });
    expect(rawChatRes.error).toBeNull();
    const rawChats = (rawChatRes.data || []) as any[];
    expect(rawChats.map(c => c.id)).toEqual([visibleMsg.id]);
    expect(rawChats[0].message).toBe('Glory to God in the sanctuary!');
    expect(rawChats[0].sender_profile_id).toBeUndefined();
    expect(rawChats[0].email).toBeUndefined();

    const chatItems = await listPublicStreamChatMessages(publicLive.id);
    expect(chatItems.map(c => c.id)).toEqual([visibleMsg.id]);
    expect(chatItems[0].sender_name.length).toBeGreaterThan(0);
    expect(chatItems[0].sender_initials.length).toBeGreaterThan(0);

    const privateStreamChats = await listPublicStreamChatMessages(membersOnlyLive.id);
    expect(privateStreamChats).toHaveLength(0);

    const rawPrayerRes = await supabase.rpc('get_public_stream_shared_prayers', {
      p_stream_id: publicLive.id
    });
    expect(rawPrayerRes.error).toBeNull();
    const rawPrayers = (rawPrayerRes.data || []) as any[];
    expect(rawPrayers.map(p => p.id)).toEqual([sharedPrayer.id]);
    expect(rawPrayers[0].request_text).toBe('Please pray for safe travels for our mission team.');
    expect(rawPrayers[0].profile_id).toBeUndefined();
    expect(rawPrayers[0].privacy_level).toBeUndefined();

    const sharedPrayers = await listPublicStreamSharedPrayers(publicLive.id);
    expect(sharedPrayers.map(p => p.id)).toEqual([sharedPrayer.id]);

    const privateStreamPrayers = await listPublicStreamSharedPrayers(membersOnlyLive.id);
    expect(privateStreamPrayers).toHaveLength(0);
  });

  test('publishes audio messages with duration and sanitizes uploaded or linked audio URLs', async () => {
    const validDataAudio = 'data:audio/mpeg;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4Ljc2LjEwMAAAAAAAAAAAAAAA';
    expect(isDirectAudioMediaUrl(validDataAudio)).toBe(true);
    expect(sanitizeCmsMediaUrl(validDataAudio)).toBe(validDataAudio);
    expect(sanitizeCmsMediaUrl('https://cdn.example.org/sermons/faith.mp3?v=2')).toBe(
      'https://cdn.example.org/sermons/faith.mp3?v=2'
    );
    expect(sanitizeCmsMediaUrl('javascript:alert(1)')).toBe('');
    expect(sanitizeCmsMediaUrl('data:text/html;base64,PHNjcmlwdD4=')).toBe('');

    await signInSuperAdmin();

    const nextCms = structuredClone(DEFAULT_PUBLIC_WEBSITE_CMS);
    nextCms.mediaItems = [
      {
        id: 'audio-pub-1',
        title: 'Faith in Action',
        speaker: 'Pastor Sarah Johnson',
        series: 'Walking in Grace',
        published_date: '2026-12-08',
        media_type: 'audio',
        media_url: validDataAudio,
        thumbnail_url: '',
        summary: 'Sunday evening audio exhortation.',
        duration: '28:15',
        file_size_bytes: 204800,
        is_published: true
      },
      {
        id: 'audio-draft-2',
        title: 'Unpublished Rehearsal Audio',
        speaker: 'Choir Director',
        series: 'Internal',
        published_date: '2026-12-08',
        media_type: 'audio',
        media_url: 'https://cdn.example.org/internal.mp3',
        thumbnail_url: '',
        summary: '',
        duration: '12:00',
        is_published: false
      },
      {
        id: 'audio-unsafe-3',
        title: 'Blocked Script Audio',
        speaker: 'Unknown',
        series: '',
        published_date: '2026-12-08',
        media_type: 'audio',
        media_url: 'javascript:alert(99)',
        thumbnail_url: '',
        summary: '',
        is_published: true
      }
    ];

    const saved = await savePublicWebsiteCmsContent(nextCms);
    expect(saved.mediaItems.find(m => m.id === 'audio-pub-1')?.duration).toBe('28:15');
    expect(saved.mediaItems.find(m => m.id === 'audio-pub-1')?.media_url).toBe(validDataAudio);
    expect(saved.mediaItems.find(m => m.id === 'audio-unsafe-3')?.media_url).toBe('');

    await supabase.auth.signOut();
    const publicState = await loadPublicWebsiteCmsState({ includeUnpublished: false });
    const publicAudio = publicState.content.mediaItems.filter(
      m => m.media_type === 'audio' && m.is_published !== false
    );
    expect(publicAudio.some(a => a.id === 'audio-pub-1' && a.duration === '28:15')).toBe(true);
    expect(publicAudio.some(a => a.id === 'audio-draft-2')).toBe(false);
  });

  test('persists and enforces per-stream chat_enabled and prayer_requests_enabled toggles alongside concurrent multi-branch live streams', async () => {
    await signInSuperAdmin();

    const { data: adminProfileRow, error: profileErr } = await supabase
      .from('profiles')
      .select('*')
      .eq('email', 'admin@faithconnect.church')
      .single();
    expect(profileErr).toBeNull();
    const adminProfile = adminProfileRow as any;

    const mainBranchLive = await saveChurchStream({
      branch_id: 'branch-1',
      title: 'Main Sanctuary Sunday Worship',
      description: 'Headquarters livestream',
      platform: 'youtube',
      privacy: 'public',
      status: 'live',
      embed_url: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
      scheduled_start: '2026-12-09T09:00:00.000Z',
      chat_enabled: true,
      prayer_requests_enabled: true
    });

    const eastBranchLive = await saveChurchStream({
      branch_id: 'branch-2',
      title: 'East Branch Revival Service',
      description: 'Concurrent regional broadcast',
      platform: 'youtube',
      privacy: 'public',
      status: 'live',
      embed_url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      scheduled_start: '2026-12-09T09:15:00.000Z',
      chat_enabled: false,
      prayer_requests_enabled: false
    });

    expect(mainBranchLive.chat_enabled).toBe(true);
    expect(mainBranchLive.prayer_requests_enabled).toBe(true);
    expect(eastBranchLive.chat_enabled).toBe(false);
    expect(eastBranchLive.prayer_requests_enabled).toBe(false);

    // Seed visible message and shared prayer on Main, then verify disabled branch blocks writes
    await sendStreamChatMessage(mainBranchLive.id, adminProfile, 'Main Sanctuary Praise!');
    await submitStreamPrayerRequest(mainBranchLive.id, 'Praying for peace and healing.', 'shared');

    await expect(
      sendStreamChatMessage(eastBranchLive.id, adminProfile, 'Blocked while chat is disabled')
    ).rejects.toThrow(/disabled/i);
    await expect(
      submitStreamPrayerRequest(eastBranchLive.id, 'Blocked while prayer requests are disabled', 'shared')
    ).rejects.toThrow(/disabled/i);

    // Turning off Main Sanctuary chat hides public chat feed while preserving prayer feed
    const updatedMain = await setStreamEngagementSettings(mainBranchLive.id, {
      chat_enabled: false,
      prayer_requests_enabled: true
    });
    expect(updatedMain.chat_enabled).toBe(false);
    expect(updatedMain.prayer_requests_enabled).toBe(true);

    await supabase.auth.signOut();

    const broadcasts = await listPublicMediaBroadcasts();
    const { liveStreams } = partitionAndRankPublicStreams(broadcasts, {
      liveScope: 'all_branches',
      branches: [
        { id: 'branch-1', is_main_branch: true },
        { id: 'branch-2', is_main_branch: false }
      ]
    });
    const liveIds = liveStreams.map(s => s.id);
    expect(liveIds).toContain(mainBranchLive.id);
    expect(liveIds).toContain(eastBranchLive.id);
    expect(liveIds.indexOf(mainBranchLive.id)).toBeLessThan(liveIds.indexOf(eastBranchLive.id));
    expect(liveStreams.find(s => s.id === mainBranchLive.id)?.chat_enabled).toBe(false);
    expect(liveStreams.find(s => s.id === mainBranchLive.id)?.prayer_requests_enabled).toBe(true);
    expect(liveStreams.find(s => s.id === eastBranchLive.id)?.chat_enabled).toBe(false);
    expect(liveStreams.find(s => s.id === eastBranchLive.id)?.prayer_requests_enabled).toBe(false);

    const hiddenChatFeed = await listPublicStreamChatMessages(mainBranchLive.id);
    expect(hiddenChatFeed).toHaveLength(0);

    const activePrayerFeed = await listPublicStreamSharedPrayers(mainBranchLive.id);
    expect(activePrayerFeed).toHaveLength(1);
    expect(activePrayerFeed[0].request_text).toBe('Praying for peace and healing.');
  });
});


