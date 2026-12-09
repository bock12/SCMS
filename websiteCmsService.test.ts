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
const { getChurchProfile, saveChurchProfile } = await import('./churchProfileService');
const {
  DEFAULT_PUBLIC_WEBSITE_CMS,
  DEFAULT_PUBLIC_WEBSITE_LEADERS,
  DEFAULT_SITE_LOGO_URL,
  deletePublicWebsiteLeaderProfile,
  ensurePublicWebsiteLeadersInDatabase,
  loadPublicWebsiteCmsState,
  sanitizeCmsImageUrl,
  sanitizeCmsLinkUrl,
  sanitizeCmsLogoUrl,
  savePublicWebsiteCmsContent,
  savePublicWebsiteLeaderProfile,
  syncChurchSettingsLogoToWebsiteCms
} = await import('./websiteCmsService');
const {
  deactivateBranchServiceSchedule,
  getBranchServiceSchedules,
  saveBranchServiceSchedule
} = await import('./branchServiceScheduleService');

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

async function signInChurchAdminNonSuper() {
  await supabase.from('profile_role_assignments').delete().eq('profile_id', 'usr-admin-1');
  await supabase.from('profile_role_assignments').insert({
    id: 'actor-admin-not-super',
    profile_id: 'usr-admin-1',
    role_id: 'mock-role-admin',
    scope_type: 'church',
    branch_id: null,
    district_id: null,
    assigned_at: '2026-01-01T00:00:00.000Z',
    expires_at: null,
    is_active: true
  });
  const res = await supabase.auth.signInWithPassword({
    email: 'admin@faithconnect.church',
    password: 'password123'
  });
  expect(res.error).toBeNull();
}

async function signInDistrictAdmin() {
  const res = await supabase.auth.signInWithPassword({
    email: 'bishop@faithconnect.church',
    password: 'password123'
  });
  expect(res.error).toBeNull();
}

async function signInPastor() {
  const res = await supabase.auth.signInWithPassword({
    email: 'pastor@faithconnect.church',
    password: 'password123'
  });
  expect(res.error).toBeNull();
}

describe('public website CMS service & super-admin authorization', () => {
  test('sanitizes image sources and action links against unsafe URLs', () => {
    expect(sanitizeCmsImageUrl('javascript:alert(1)')).toBe('');
    expect(sanitizeCmsImageUrl('data:text/html;base64,PHNjcmlwdD4=')).toBe('');
    expect(sanitizeCmsImageUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe('');
    expect(sanitizeCmsImageUrl('https://cdn.example.org/sanctuary.jpg')).toBe(
      'https://cdn.example.org/sanctuary.jpg'
    );
    expect(sanitizeCmsImageUrl('/faith-healing-bible-church-logo.svg')).toBe(
      '/faith-healing-bible-church-logo.svg'
    );
    expect(sanitizeCmsImageUrl('data:image/webp;base64,UklGRh4AAABXRUJQ')).toBe(
      'data:image/webp;base64,UklGRh4AAABXRUJQ'
    );

    expect(sanitizeCmsLinkUrl('javascript:alert(1)', '/contact')).toBe('/contact');
    expect(sanitizeCmsLinkUrl('//evil.example/phish', '/contact')).toBe('/contact');
    expect(sanitizeCmsLinkUrl('/locations', '/contact')).toBe('/locations');
    expect(sanitizeCmsLinkUrl('mailto:office@faithhealingbiblechurch.org', '/contact')).toBe(
      'mailto:office@faithhealingbiblechurch.org'
    );
  });

  test('blocks direct table writes and non-super-admin CMS mutations', async () => {
    // Unauthenticated call
    const anonRpc = await supabase.rpc('save_public_website_cms', {
      p_content: DEFAULT_PUBLIC_WEBSITE_CMS
    });
    expect(anonRpc.error?.code).toBe('42501');

    // Direct write attempt blocked even when signed in as super admin
    await signInSuperAdmin();
    const directInsert = await supabase
      .from('public_website_cms')
      .insert({ id: 1, content: DEFAULT_PUBLIC_WEBSITE_CMS });
    expect(directInsert.error?.code).toBe('42501');

    const directLeaderDelete = await supabase
      .from('public_website_leaders')
      .delete()
      .eq('id', '11111111-1111-4111-8111-111111111101');
    expect(directLeaderDelete.error?.code).toBe('42501');

    // District Admin rejected
    await signInDistrictAdmin();
    await expect(savePublicWebsiteCmsContent(DEFAULT_PUBLIC_WEBSITE_CMS)).rejects.toThrow(
      /Super Admin/i
    );
    await expect(
      savePublicWebsiteLeaderProfile({
        full_name: 'Unauthorized Edit',
        role_title: 'Test',
        ministry_focus: '',
        bio: '',
        portrait_url: null,
        crest_kind: 'council',
        action_label: 'Contact',
        action_to: '/contact',
        sort_order: 1,
        is_published: true
      })
    ).rejects.toThrow(/Super Admin/i);

    // Branch Pastor rejected
    await signInPastor();
    const pastorDelete = await supabase.rpc('delete_public_website_leader', {
      p_leader_id: '11111111-1111-4111-8111-111111111101'
    });
    expect(pastorDelete.error?.code).toBe('42501');

    // Regular Admin (without super_admin role) rejected
    await signInChurchAdminNonSuper();
    await expect(savePublicWebsiteCmsContent(DEFAULT_PUBLIC_WEBSITE_CMS)).rejects.toThrow(
      /Super Admin/i
    );
  });

  test('super admin can publish website copy, manage leadership profiles, and control public visibility', async () => {
    await signInSuperAdmin();

    // Save custom CMS sections
    const nextCms = structuredClone(DEFAULT_PUBLIC_WEBSITE_CMS);
    nextCms.homeHero.titleHighlight = 'Grace & Truth';
    nextCms.about.vision = 'Building prayerful congregations across every district.';
    nextCms.about.imageUrl = 'https://cdn.example.org/sanctuary-fellowship.jpg';
    nextCms.about.imageCaption = 'Gathered together in prayer and Scripture';
    nextCms.contact.email = 'pastoral@faithhealingbiblechurch.org';
    nextCms.mediaItems = [
      {
        id: 'media-1',
        title: 'Living by Faith',
        speaker: 'Bishop Samuel Mensah',
        series: 'Hebrews Study',
        published_date: '2026-12-01',
        media_type: 'video',
        media_url: 'https://example.org/sermon-1',
        thumbnail_url: 'https://example.org/thumb-1.jpg',
        summary: 'Sunday morning exposition.',
        is_published: true
      }
    ];
    nextCms.newsItems = [
      {
        id: 'news-1',
        title: 'Annual Convocation Schedule',
        category: 'Convocation',
        published_date: '2026-12-05',
        summary: 'Three-day gathering for all branches.',
        body: 'Join believers from every district for worship and prayer.',
        is_published: true
      }
    ];
    nextCms.giving.channels = [
      {
        id: 'give-1',
        title: 'Central Tithe Account',
        account_label: 'Faith Healing Bible Church',
        details: 'ACCT-908812',
        instructions: 'Include your branch name as reference.',
        is_published: true
      }
    ];

    const savedCms = await savePublicWebsiteCmsContent(nextCms);
    expect(savedCms.homeHero.titleHighlight).toBe('Grace & Truth');
    expect(savedCms.about.imageUrl).toBe('https://cdn.example.org/sanctuary-fellowship.jpg');
    expect(savedCms.mediaItems).toHaveLength(1);

    // Seed starter leaders, then add an unpublished draft leader and update an existing one
    const seeded = await ensurePublicWebsiteLeadersInDatabase(DEFAULT_PUBLIC_WEBSITE_LEADERS);
    expect(seeded.leaders).toHaveLength(DEFAULT_PUBLIC_WEBSITE_LEADERS.length);

    const draftLeader = await savePublicWebsiteLeaderProfile({
      full_name: 'Pastor Draft Hidden',
      role_title: 'Visiting Evangelist',
      ministry_focus: 'Revival & Evangelism',
      bio: 'Draft profile pending approval.',
      portrait_url: null,
      crest_kind: 'council',
      action_label: 'Contact Office',
      action_to: '/contact',
      sort_order: 99,
      is_published: false
    });
    expect(draftLeader.is_published).toBe(false);

    // Super admin sees unpublished leaders when includeUnpublished: true
    const adminView = await loadPublicWebsiteCmsState({ includeUnpublished: true });
    expect(adminView.leadersSource).toBe('database');
    expect(adminView.leaders.some(l => l.id === draftLeader.id)).toBe(true);
    expect(adminView.content.about.vision).toBe('Building prayerful congregations across every district.');
    expect(adminView.content.about.imageCaption).toBe('Gathered together in prayer and Scripture');

    // Sign out (public visitor): unpublished leader is excluded by RLS filter
    await supabase.auth.signOut();
    const publicView = await loadPublicWebsiteCmsState({ includeUnpublished: false });
    expect(publicView.content.homeHero.titleHighlight).toBe('Grace & Truth');
    expect(publicView.content.about.imageUrl).toBe('https://cdn.example.org/sanctuary-fellowship.jpg');
    expect(publicView.content.contact.email).toBe('pastoral@faithhealingbiblechurch.org');
    expect(publicView.leaders.some(l => l.id === draftLeader.id)).toBe(false);
    expect(publicView.leaders).toHaveLength(DEFAULT_PUBLIC_WEBSITE_LEADERS.length);

    // Re-authenticate as Super Admin and delete the draft leader
    await signInSuperAdmin();
    const removed = await deletePublicWebsiteLeaderProfile(draftLeader.id);
    expect(removed).toBe(true);
  });

  test('sanitizes website logo URLs and synchronizes logos with Church Settings', async () => {
    expect(sanitizeCmsLogoUrl('javascript:alert(1)')).toBe('');
    expect(sanitizeCmsLogoUrl('//evil.example/logo.png')).toBe('');
    expect(sanitizeCmsLogoUrl('data:text/html;base64,PHNjcmlwdD4=')).toBe('');
    expect(sanitizeCmsLogoUrl(DEFAULT_SITE_LOGO_URL)).toBe(DEFAULT_SITE_LOGO_URL);
    expect(sanitizeCmsLogoUrl('https://cdn.example.org/church-logo.png')).toBe(
      'https://cdn.example.org/church-logo.png'
    );
    expect(sanitizeCmsLogoUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')).toBe(
      'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='
    );

    // Non-super-admin Church Settings save fails safely during CMS sync without throwing
    await signInDistrictAdmin();
    const nonSuperSync = await syncChurchSettingsLogoToWebsiteCms(
      'https://cdn.example.org/district-attempt.png'
    );
    expect(nonSuperSync).toBe(false);

    // Super admin saving a custom logo in Website CMS syncs to Church Settings when enabled
    await signInSuperAdmin();
    const customCmsLogo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const cmsWithBranding = structuredClone(DEFAULT_PUBLIC_WEBSITE_CMS);
    cmsWithBranding.siteBranding = {
      logoUrl: customCmsLogo,
      brandTitle: 'FAITH HEALING',
      brandSubtitle: 'GLOBAL FELLOWSHIP',
      syncWithChurchSettings: true
    };
    const saved = await savePublicWebsiteCmsContent(cmsWithBranding);
    expect(saved.siteBranding.logoUrl).toBe(customCmsLogo);
    expect(saved.siteBranding.brandSubtitle).toBe('GLOBAL FELLOWSHIP');
    expect(getChurchProfile().logo_url).toBe(customCmsLogo);

    // Super admin uploading a new logo in Church Settings syncs forward to Website CMS
    const updatedSettingsLogo = 'https://cdn.example.org/fhbc-crest-2026.png';
    saveChurchProfile({ ...getChurchProfile(), logo_url: updatedSettingsLogo });
    const syncedForward = await syncChurchSettingsLogoToWebsiteCms(updatedSettingsLogo);
    expect(syncedForward).toBe(true);

    const reloaded = await loadPublicWebsiteCmsState({ includeUnpublished: false });
    expect(reloaded.content.siteBranding.logoUrl).toBe(updatedSettingsLogo);
    expect(reloaded.content.siteBranding.brandSubtitle).toBe('GLOBAL FELLOWSHIP');

    // Disabling syncWithChurchSettings prevents Church Settings from overwriting Website CMS logo
    const detachedCms = structuredClone(reloaded.content);
    detachedCms.siteBranding.syncWithChurchSettings = false;
    detachedCms.siteBranding.logoUrl = 'https://cdn.example.org/cms-only-logo.png';
    await savePublicWebsiteCmsContent(detachedCms);

    const suppressed = await syncChurchSettingsLogoToWebsiteCms(
      'https://cdn.example.org/settings-only-logo.png'
    );
    expect(suppressed).toBe(false);
    const afterDetached = await loadPublicWebsiteCmsState({ includeUnpublished: false });
    expect(afterDetached.content.siteBranding.logoUrl).toBe(
      'https://cdn.example.org/cms-only-logo.png'
    );
  });

  test('persists socialGroupsSection and locationsSection CMS framing and display toggles', async () => {
    await signInSuperAdmin();

    const nextCms = structuredClone(DEFAULT_PUBLIC_WEBSITE_CMS);
    nextCms.socialGroupsSection = {
      eyebrow: 'DISCIPLESHIP & FELLOWSHIP',
      title: 'Fellowship Ministries Across Branches',
      lead: 'Connect with a ministry circle matched to your campus and season of life.',
      ctaTitle: 'Looking to serve?',
      ctaText: 'Join a fellowship group or speak with your branch coordinator.',
      ctaButtonLabel: 'Open Member Portal',
      ctaButtonTo: '/auth',
      showCategoryFilter: true,
      showBranchInfo: false,
      showMeetingSchedule: true
    };
    nextCms.locationsSection = {
      eyebrow: 'DISTRICTS & CAMPUSES',
      title: 'Our Congregations',
      lead: 'Explore district churches, weekly service times, and directions.',
      standaloneHeading: 'Central Assemblies',
      standaloneSubtext: 'Independent congregations directly under central oversight.',
      ctaTitle: 'Visiting soon?',
      ctaText: 'Message our hospitality desk before Sunday service.',
      ctaButtonLabel: 'Plan a Visit',
      ctaButtonTo: '/contact',
      showSearchFilter: true,
      showServiceTimes: true,
      showDirectoryMetrics: false
    };
    nextCms.eventsSection = {
      eyebrow: 'ANNUAL & WEEKLY GATHERINGS',
      title: 'Upcoming Church Calendar',
      lead: 'Explore general conferences, district combined services, and branch fellowship programmes.',
      showDirectoryMetrics: true,
      showFilters: true,
      showRecurrenceInfo: false,
      showRegistrationInfo: true,
      ctaTitle: 'Sync your branch calendar',
      ctaBody: 'Open the member portal for RSVP confirmation and reminders.',
      ctaButtonLabel: 'Go to Portal Calendar'
    };

    const saved = await savePublicWebsiteCmsContent(nextCms);
    expect(saved.socialGroupsSection.title).toBe('Fellowship Ministries Across Branches');
    expect(saved.socialGroupsSection.showBranchInfo).toBe(false);
    expect(saved.locationsSection.standaloneHeading).toBe('Central Assemblies');
    expect(saved.locationsSection.showDirectoryMetrics).toBe(false);
    expect(saved.eventsSection.title).toBe('Upcoming Church Calendar');
    expect(saved.eventsSection.showRecurrenceInfo).toBe(false);
    expect(saved.eventsSection.ctaButtonLabel).toBe('Go to Portal Calendar');

    await supabase.auth.signOut();
    const publicState = await loadPublicWebsiteCmsState({ includeUnpublished: false });
    expect(publicState.content.socialGroupsSection.eyebrow).toBe('DISCIPLESHIP & FELLOWSHIP');
    expect(publicState.content.socialGroupsSection.showBranchInfo).toBe(false);
    expect(publicState.content.locationsSection.title).toBe('Our Congregations');
    expect(publicState.content.locationsSection.showDirectoryMetrics).toBe(false);
    expect(publicState.content.eventsSection.eyebrow).toBe('ANNUAL & WEEKLY GATHERINGS');
    expect(publicState.content.eventsSection.showRecurrenceInfo).toBe(false);
    expect(publicState.content.eventsSection.showRegistrationInfo).toBe(true);
  });

  test('blocks direct writes to branch_service_schedules and enforces manage_branches scope in RPCs', async () => {
    await signInSuperAdmin();

    const directScheduleInsert = await supabase.from('branch_service_schedules').insert({
      branch_id: 'branch-1',
      title: 'Bypass Attempt',
      service_type: 'sunday_service',
      day_of_week: 0,
      start_time: '08:00'
    });
    expect(directScheduleInsert.error?.code).toBe('42501');

    // District Admin (dist-1) can manage schedules on branch-1 (dist-1), but is rejected on branch-3 (dist-2)
    await signInDistrictAdmin();
    const createdInOwnDistrict = await saveBranchServiceSchedule({
      branch_id: 'branch-1',
      title: 'Evening Revival Hour',
      service_type: 'prayer_meeting',
      day_of_week: 5,
      start_time: '18:30',
      end_time: '20:00',
      timezone: 'America/New_York',
      description: 'Weekly district prayer gathering.',
      is_public: true
    });
    expect(createdInOwnDistrict.branch_id).toBe('branch-1');
    expect(createdInOwnDistrict.title).toBe('Evening Revival Hour');

    await expect(
      saveBranchServiceSchedule({
        branch_id: 'branch-3',
        title: 'Cross-District Attempt',
        service_type: 'sunday_service',
        day_of_week: 0,
        start_time: '10:00'
      })
    ).rejects.toThrow(/permission to manage schedules/i);

    // Super Admin can edit and deactivate schedules across any branch
    await signInSuperAdmin();
    const updatedSchedule = await saveBranchServiceSchedule({
      id: createdInOwnDistrict.id,
      branch_id: 'branch-1',
      title: 'Friday Prayer & Deliverance',
      service_type: 'prayer_meeting',
      day_of_week: 5,
      start_time: '19:00',
      end_time: '20:30',
      timezone: 'America/New_York',
      description: 'Updated evening schedule.',
      is_public: true
    });
    expect(updatedSchedule.title).toBe('Friday Prayer & Deliverance');

    const deactivated = await deactivateBranchServiceSchedule(updatedSchedule.id);
    expect(deactivated).toBe(true);

    const remaining = await getBranchServiceSchedules('branch-1');
    const deactivatedRow = remaining.find(s => s.id === updatedSchedule.id);
    expect(deactivatedRow?.is_active).toBe(false);
    expect(deactivatedRow?.is_public).toBe(false);
  });
});
