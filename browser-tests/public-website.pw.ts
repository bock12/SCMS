import { expect, test, type Page } from '@playwright/test';

const DB_STORAGE_KEY = 'faithconnect_db_v2';
const SESSION_STORAGE_KEY = 'faithconnect_auth_session_v2';

async function abortExternalThirdPartyRequests(page: Page) {
  await page.route('**/*', route => {
    const url = route.request().url();
    if (
      url.startsWith('http://127.0.0.1') ||
      url.startsWith('http://localhost') ||
      url.startsWith('data:') ||
      url.startsWith('blob:') ||
      url.startsWith('about:')
    ) {
      return route.continue();
    }
    return route.abort();
  });
}

async function assertAnonymousSession(page: Page) {
  const session = await page.evaluate(key => window.localStorage.getItem(key), SESSION_STORAGE_KEY);
  expect(session).toBeNull();
}

async function readMockDb<T = Record<string, any>>(page: Page): Promise<T> {
  return page.evaluate(key => {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : {};
  }, DB_STORAGE_KEY);
}

async function seedMockDbAndReload(
  page: Page,
  targetHashRoute: string,
  mutator: (db: Record<string, any>) => void
) {
  await page.goto(targetHashRoute, { waitUntil: 'domcontentloaded' });
  await expect
    .poll(() => page.evaluate(key => Boolean(window.localStorage.getItem(key)), DB_STORAGE_KEY), {
      timeout: 15000
    })
    .toBe(true);

  await page.evaluate(
    ({ key, fnSource }) => {
      const raw = window.localStorage.getItem(key);
      const db = raw ? JSON.parse(raw) : {};
      const apply = new Function('db', `return (${fnSource})(db);`);
      apply(db);
      window.localStorage.setItem(key, JSON.stringify(db));
    },
    { key: DB_STORAGE_KEY, fnSource: mutator.toString() }
  );

  await page.reload({ waitUntil: 'domcontentloaded' });
}

test.describe('WEB-CMS-005 Public Church Website anonymous visitor acceptance', () => {
  test.beforeEach(async ({ page }) => {
    await abortExternalThirdPartyRequests(page);
  });

  test('navigates all public routes across desktop and mobile menus and blocks anonymous portal access', async ({
    page
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', error => pageErrors.push(error.message));

    await page.goto('/#/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { level: 1, name: /Welcome to/i })).toBeVisible({ timeout: 15000 });
    await expect(page).not.toHaveURL(/\/#\/auth/);

    const mainNav = page.getByRole('navigation', { name: 'Main navigation' });
    await mainNav.getByRole('link', { name: 'About' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'About Faith Healing Bible Church' })).toBeVisible();

    await mainNav.getByRole('link', { name: 'Ministries' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Social Groups' })).toBeVisible();

    await mainNav.getByRole('link', { name: 'Media' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Sermon Library' })).toBeVisible({ timeout: 15000 });

    await mainNav.getByRole('link', { name: 'Events' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Church Events' })).toBeVisible();

    await mainNav.getByRole('link', { name: 'Giving' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Give with a Cheerful Heart' })).toBeVisible();

    const moreRoutes: Array<{ label: string; heading: string }> = [
      { label: 'Leadership', heading: 'Church Leadership' },
      { label: 'Our Locations', heading: 'Our Districts & Branches' },
      { label: 'News & Announcements', heading: 'Church News & Announcements' },
      { label: 'Contact', heading: 'Contact Us' }
    ];

    for (const item of moreRoutes) {
      await mainNav.getByRole('button', { name: 'More' }).click();
      await page.getByRole('menu', { name: 'More pages' }).getByRole('menuitem', { name: item.label }).click();
      await expect(page.getByRole('heading', { level: 1, name: item.heading })).toBeVisible();
    }

    // Mobile drawer navigation
    await page.setViewportSize({ width: 390, height: 844 });
    const openMenuButton = page.getByRole('button', { name: 'Open menu' });
    await expect(openMenuButton).toBeVisible();
    await openMenuButton.click();

    const mobileNav = page.getByRole('navigation', { name: 'Mobile navigation' });
    await expect(mobileNav).toBeVisible();
    await mobileNav.getByRole('link', { name: 'Our Locations' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Our Districts & Branches' })).toBeVisible();
    await expect(mobileNav).toBeHidden();

    // Protected portal routes redirect anonymous visitors to /auth
    await page.goto('/#/portal', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/#\/auth/);
    await expect(page.getByText('Quick 1-Click Demo Accounts')).toBeVisible();

    await page.goto('/#/portal/admin', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/#\/auth/);

    await assertAnonymousSession(page);
    expect(pageErrors).toEqual([]);
  });

  test('locations and ministries pages display only active public records and branch details', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', error => pageErrors.push(error.message));

    await seedMockDbAndReload(page, '/#/locations', db => {
      db.districts = [
        ...(db.districts || []),
        {
          id: 'dist-inactive-e2e',
          name: 'Hidden Inactive District',
          region: 'North',
          country: 'United States',
          status: 'inactive'
        }
      ];
      db.church_branches = [
        ...(db.church_branches || []),
        {
          id: 'branch-archived-e2e',
          district_id: 'dist-1',
          name: 'Archived Closed Chapel',
          city: 'Oldtown',
          status: 'archived',
          code: 'INTERNAL-BRANCH-CODE-999',
          geofence_radius_meters: 250
        },
        {
          id: 'branch-under-inactive-dist-e2e',
          district_id: 'dist-inactive-e2e',
          name: 'Branch Under Inactive District',
          city: 'Northville',
          status: 'active'
        }
      ];
      db.ministries = [
        ...(db.ministries || []),
        {
          id: 'min-inactive-e2e',
          branch_id: 'branch-1',
          name: 'Hidden Inactive Fellowship',
          category: 'Community',
          type: 'social_fellowship',
          entity_type: 'fellowship',
          status: 'inactive',
          description: 'Should never appear publicly.'
        },
        {
          id: 'min-archived-branch-e2e',
          branch_id: 'branch-archived-e2e',
          name: 'Archived Branch Fellowship',
          category: 'Community',
          type: 'social_fellowship',
          entity_type: 'fellowship',
          status: 'active',
          description: 'Should be excluded because parent branch is archived.'
        }
      ];
    });

    await expect(page.getByRole('heading', { level: 1, name: 'Our Districts & Branches' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Grace Cathedral (Main Campus)', exact: true })).toBeVisible({
      timeout: 15000
    });
    await expect(page.getByRole('link', { name: 'Living Waters Sanctuary', exact: true })).toBeVisible();

    await expect(page.getByText('Archived Closed Chapel')).toHaveCount(0);
    await expect(page.getByText('Branch Under Inactive District')).toHaveCount(0);
    await expect(page.getByText('Hidden Inactive District')).toHaveCount(0);
    await expect(page.getByText('INTERNAL-BRANCH-CODE-999')).toHaveCount(0);

    // Search branches
    const branchSearch = page.getByLabel('Search church branches by name, street, or city');
    await branchSearch.fill('Living Waters');
    await expect(page.getByRole('link', { name: 'Living Waters Sanctuary', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Grace Cathedral (Main Campus)', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Clear location search' }).click();

    // Open active branch detail page
    await page.getByRole('link', { name: 'Grace Cathedral (Main Campus)', exact: true }).click();
    await expect(page).toHaveURL(/\/#\/locations\/branch-1/);
    await expect(page.getByRole('heading', { level: 1, name: 'Grace Cathedral (Main Campus)' })).toBeVisible();

    // Archived branch route resolves safely to Not Found
    await page.goto('/#/locations/branch-archived-e2e', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { level: 1, name: 'Branch Not Found' })).toBeVisible();

    // Public ministries (social groups) boundary & filtering
    await page.goto('/#/ministries', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { level: 1, name: 'Social Groups' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: 'Men of Honor Fellowship' })).toBeVisible({
      timeout: 15000
    });
    await expect(page.getByRole('heading', { level: 3, name: 'Women of Grace Guild' })).toBeVisible();

    await expect(page.getByText('Hidden Inactive Fellowship')).toHaveCount(0);
    await expect(page.getByText('Archived Branch Fellowship')).toHaveCount(0);
    await expect(page.getByText('Voices of Grace Choir')).toHaveCount(0);

    const groupSearch = page.getByLabel('Search social groups');
    await groupSearch.fill('Women');
    await expect(page.getByRole('heading', { level: 3, name: 'Women of Grace Guild' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: 'Men of Honor Fellowship' })).toHaveCount(0);

    // Group detail dialog directs join requests to authenticated portal without exposing member roster writes
    await page.getByRole('button', { name: 'View details for Women of Grace Guild' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Women of Grace Guild' })).toBeVisible();
    await expect(dialog.getByRole('link', { name: /Request to Join in Portal/i })).toHaveAttribute('href', '#/auth');
    await expect(dialog.getByRole('button', { name: /Submit Interest|Assign Member/i })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Close group details' }).click();

    await assertAnonymousSession(page);
    expect(pageErrors).toEqual([]);
  });

  test('events page hides non-public statuses and completes anonymous RSVP with duplicate protection', async ({
    page
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', error => pageErrors.push(error.message));

    await seedMockDbAndReload(page, '/#/events', db => {
      const futureStart = new Date(Date.now() + 10 * 86400000).toISOString();
      const futureEnd = new Date(Date.now() + 10 * 86400000 + 2 * 3600000).toISOString();
      const pastStart = new Date(Date.now() - 10 * 86400000).toISOString();
      const pastEnd = new Date(Date.now() - 10 * 86400000 + 2 * 3600000).toISOString();
      db.events = [
        ...(db.events || []),
        {
          id: 'evt-public-e2e',
          branch_id: 'branch-1',
          district_id: 'dist-1',
          event_level: 'branch',
          title: 'Autumn Community Prayer Night',
          description: 'An open evening of worship and intercession for every household.',
          category: 'Prayer',
          start_time: futureStart,
          end_time: futureEnd,
          location: 'Main Sanctuary',
          is_virtual: false,
          registration_required: true,
          max_attendees: 50,
          registered_count: 2,
          status: 'upcoming',
          recurrence: 'one_time'
        },
        {
          id: 'evt-cancelled-e2e',
          branch_id: 'branch-1',
          title: 'Cancelled Internal Retreat',
          start_time: futureStart,
          end_time: futureEnd,
          status: 'cancelled',
          recurrence: 'one_time'
        },
        {
          id: 'evt-completed-e2e',
          branch_id: 'branch-1',
          title: 'Past Completed Seminar',
          start_time: pastStart,
          end_time: pastEnd,
          status: 'completed',
          recurrence: 'one_time'
        }
      ];
    });

    await expect(page.getByRole('heading', { level: 1, name: 'Church Events' })).toBeVisible();
    await expect(page.getByRole('tablist', { name: 'Filter events by level' })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Cancelled Internal Retreat')).toHaveCount(0);
    await expect(page.getByText('Past Completed Seminar')).toHaveCount(0);

    await page.getByLabel('Search upcoming church events').fill('Autumn Community Prayer Night');
    await page.getByRole('button', { name: 'View full details for Autumn Community Prayer Night' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Autumn Community Prayer Night' })).toBeVisible();
    await dialog.getByRole('button', { name: 'RSVP Now' }).click();

    await dialog.getByLabel('Full Name *').fill('Hannah Koroma');
    await dialog.getByLabel('Email Address *').fill('hannah.koroma@example.com');
    await dialog.getByLabel('Phone Number (Optional)').fill('+1 555 014 2201');
    await dialog.getByRole('button', { name: 'Confirm RSVP' }).click();

    const statusBox = dialog.getByRole('status');
    await expect(statusBox).toContainText('RSVP confirmed for Hannah Koroma');
    await expect(statusBox).toContainText('3 of 50 seats currently reserved.');

    // Duplicate RSVP with same email (different casing) is blocked
    await dialog.getByRole('button', { name: 'Register another guest' }).click();
    await dialog.getByLabel('Full Name *').fill('Hannah Koroma');
    await dialog.getByLabel('Email Address *').fill('HANNAH.KOROMA@example.com');
    await dialog.getByRole('button', { name: 'Confirm RSVP' }).click();

    await expect(dialog.getByRole('alert')).toContainText('This email already has an active RSVP for this event.');

    const db = await readMockDb(page);
    const matches = (db.event_registrations || []).filter(
      (row: any) => row.event_id === 'evt-public-e2e' && row.email === 'hannah.koroma@example.com'
    );
    expect(matches).toHaveLength(1);
    expect(matches[0].member_id).toBeNull();
    expect(matches[0].status).toBe('confirmed');

    await assertAnonymousSession(page);
    expect(pageErrors).toEqual([]);
  });

  test('media page displays public broadcasts and recordings without leaking private or unpublished items', async ({
    page
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', error => pageErrors.push(error.message));

    await seedMockDbAndReload(page, '/#/media', db => {
      db.streams = (db.streams || []).map((stream: any) =>
        stream.id === 'stream-live-1'
          ? {
              ...stream,
              stream_key: 'sk_public_should_never_leak_42',
              rtmp_url: 'rtmps://public-secret.ingest.invalid/live'
            }
          : stream
      );
      db.streams.push({
        id: 'stream-private-e2e',
        branch_id: 'branch-1',
        title: 'Private Staff Briefing',
        description: 'Internal broadcast not visible to visitors.',
        platform: 'youtube',
        privacy: 'members_only',
        visibility: 'members_only',
        status: 'live',
        embed_url: 'https://www.youtube.com/embed/private999',
        stream_key: 'sk_live_secret_987654',
        scheduled_start: new Date().toISOString(),
        view_count: 14
      });
      db.stream_recordings = [
        ...(db.stream_recordings || []),
        {
          id: 'rec-published-e2e',
          stream_id: 'stream-arch-1',
          recording_title: 'Published Conference Replay Part 1',
          provider: 'manual_url',
          playback_url: 'https://www.youtube.com/watch?v=pub12345678',
          status: 'ready',
          duration_seconds: 2400,
          is_published: true,
          started_at: new Date(Date.now() - 6 * 86400000).toISOString()
        },
        {
          id: 'rec-draft-e2e',
          stream_id: 'stream-arch-1',
          recording_title: 'Unpublished Draft Recording',
          provider: 'manual_url',
          playback_url: 'https://www.youtube.com/watch?v=draft123456',
          status: 'ready',
          duration_seconds: 1800,
          is_published: false,
          started_at: new Date(Date.now() - 5 * 86400000).toISOString()
        }
      ];
    });

    await expect(
      page.getByRole('heading', { level: 1, name: 'Sunday Morning Worship & Prophetic Word' })
    ).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('heading', { level: 2, name: 'Sermon Library' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: 'Faith Over Fear: Walking in Divine Authority' })).toBeVisible();

    const html = await page.content();
    expect(html).not.toContain('Kingdom Youth Fellowship Live');
    expect(html).not.toContain('Private Staff Briefing');
    expect(html).not.toContain('Unpublished Draft Recording');
    expect(html).not.toContain('sk_live_secret_987654');
    expect(html).not.toContain('sk_public_should_never_leak_42');
    expect(html).not.toContain('public-secret.ingest.invalid');

    // Search and open sermon replay modal
    await page.getByLabel('Search sermons').fill('Faith Over Fear');
    await page.getByRole('button', { name: 'Play Faith Over Fear: Walking in Divine Authority' }).click();

    const playerDialog = page.getByRole('dialog');
    await expect(playerDialog.getByRole('heading', { name: 'Published Conference Replay Part 1' })).toBeVisible();
    await expect(playerDialog.getByText('Unpublished Draft Recording')).toHaveCount(0);
    await playerDialog.getByRole('button', { name: 'Close video player' }).click();

    await assertAnonymousSession(page);
    expect(pageErrors).toEqual([]);
  });

  test('contact page enforces validation, switches privacy notice for pastoral topics, and stores confidentiality tiers', async ({
    page
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', error => pageErrors.push(error.message));

    await page.goto('/#/contact', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { level: 1, name: 'Contact Us' })).toBeVisible();

    // Default general privacy notice
    await expect(
      page.getByText('No portal login required. Your enquiry goes directly to the selected church campus or office team.')
    ).toBeVisible();

    // Inline validation blocks empty submission
    await page.getByRole('button', { name: 'Send Message' }).click();
    await expect(page.getByRole('alert')).toContainText('Please enter your full name');

    // Submit standard general / first-visit enquiry
    await page.getByLabel('Full Name *').fill('Miriam Sesay');
    await page.getByLabel('Email Address *').fill('miriam.sesay@example.com');
    await page.getByLabel('Topic *').selectOption('first_visit');
    await page.getByLabel(/Message \*/i).fill('My family plans to visit the 10:30 AM Sunday service this week.');
    await page.getByRole('button', { name: 'Send Message' }).click();

    const status = page.getByRole('status');
    await expect(status).toContainText('Thank you — your message has been received');
    await expect(status).toContainText(/FHBC-[A-F0-9]{8}/);
    await expect(status).toContainText('Plan a First Visit');

    // Reset and submit confidential pastoral prayer request
    await page.getByRole('button', { name: 'Send another message' }).click();
    await page.getByLabel('Topic *').selectOption('prayer');
    await expect(
      page.getByText(
        'No portal login required. Prayer and pastoral care requests are routed only to authorized pastoral stewards.'
      )
    ).toBeVisible();

    await page.getByLabel('Full Name *').fill('Samuel Conteh');
    await page.getByLabel('Email Address *').fill('samuel.conteh@example.com');
    await page.getByLabel(/Message \*/i).fill('Please pray with our household for wisdom and healing.');
    await page.getByRole('button', { name: 'Send Message' }).click();

    await expect(page.getByRole('status')).toContainText('Thank you — your message has been received');
    await expect(page.getByRole('status')).toContainText('Prayer Request');

    const db = await readMockDb(page);
    const standardRow = (db.public_contact_inquiries || []).find(
      (row: any) => row.email === 'miriam.sesay@example.com'
    );
    const pastoralRow = (db.public_contact_inquiries || []).find(
      (row: any) => row.email === 'samuel.conteh@example.com'
    );
    expect(standardRow?.confidentiality_tier).toBe('standard');
    expect(pastoralRow?.confidentiality_tier).toBe('pastoral_confidential');

    await assertAnonymousSession(page);
    expect(pageErrors).toEqual([]);
  });

  test('news page handles filtering, view cooldown, explicit consent subscription, and token plus email unsubscribe', async ({
    page
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', error => pageErrors.push(error.message));

    await page.goto('/#/news', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { level: 1, name: 'Church News & Announcements' })).toBeVisible();

    // Filter news by category tab
    await page.getByRole('tablist', { name: 'News categories' }).getByRole('tab', { name: 'Events' }).click();
    await expect(page.getByRole('button', { name: 'Read Church Fellowship Lunch' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Read Church Office Hours' })).toHaveCount(0);

    // Open article twice immediately; persisted view count increments once (856 -> 857) under cooldown
    await page.getByRole('button', { name: 'Read Church Fellowship Lunch' }).click();
    const articleDialog = page.getByRole('dialog');
    await expect(articleDialog.getByRole('heading', { name: 'Church Fellowship Lunch' })).toBeVisible();
    await expect
      .poll(async () => {
        const db = await readMockDb(page);
        return (db.public_news_views || []).find((row: any) => row.news_id === 'starter-news-2')?.views_count;
      })
      .toBe(857);
    await articleDialog.getByRole('button', { name: 'Close announcement' }).click();

    await page.getByRole('button', { name: 'Read Church Fellowship Lunch' }).click();
    await expect(articleDialog.getByRole('heading', { name: 'Church Fellowship Lunch' })).toBeVisible();
    await articleDialog.getByRole('button', { name: 'Close announcement' }).click();

    const dbAfterReopen = await readMockDb(page);
    const persistedViews = (dbAfterReopen.public_news_views || []).find(
      (row: any) => row.news_id === 'starter-news-2'
    )?.views_count;
    expect(persistedViews).toBe(857);

    // Reload confirms persisted non-inflated count is rendered
    await page.reload({ waitUntil: 'domcontentloaded' });
    const lunchCard = page.locator('article.fhbc-news-card').filter({ hasText: 'Church Fellowship Lunch' });
    await expect(lunchCard).toContainText('857 views');

    // Explicit consent is required before subscribing
    const subscribeForm = page.locator('form.fhbc-news-subscribe-form');
    await subscribeForm.getByLabel('Your email address').fill('reader.one@example.com');
    await subscribeForm.getByRole('button', { name: 'Subscribe' }).click();
    await expect(subscribeForm.getByRole('alert')).toContainText(
      'Please confirm consent to receive church news and updates by email.'
    );

    // Subscribe with consent checked
    await subscribeForm.getByRole('checkbox').check();
    await subscribeForm.getByRole('button', { name: 'Subscribe' }).click();
    await expect(subscribeForm.getByRole('status')).toContainText('Subscribed! Church updates will be sent to r***e@example.com.');

    const dbAfterSub = await readMockDb(page);
    const subRow = (dbAfterSub.public_news_subscribers || []).find(
      (row: any) => row.email === 'reader.one@example.com'
    );
    expect(subRow?.consent_confirmed).toBe(true);
    expect(typeof subRow?.unsubscribe_token_hash).toBe('string');
    expect(subRow?.unsubscribe_token_hash.length).toBeGreaterThan(10);
    expect(subRow?.unsubscribe_token).toBeUndefined();

    // Non-enumerating inline email unsubscribe for an unknown address
    await page.getByRole('button', { name: 'Already subscribed? Unsubscribe' }).click();
    const unsubForm = page.locator('form.fhbc-news-unsub-panel');
    await unsubForm.getByLabel('Email address to unsubscribe').fill('never.subscribed@example.com');
    await unsubForm.getByRole('button', { name: 'Unsubscribe' }).click();
    await expect(unsubForm.getByRole('status')).toContainText(
      'If that email address was subscribed, it has been unsubscribed from church updates.'
    );

    // Unsubscribe via single-use ?unsubscribe=<token> query parameter
    const tokenSubscription = await page.evaluate(async () => {
      const mod = await import('/publicNewsService.ts');
      return mod.subscribeToChurchNews('token.reader@example.com', { consentConfirmed: true });
    });
    expect(tokenSubscription.unsubscribe_token).toBeTruthy();

    await page.goto(`/#/news?unsubscribe=${encodeURIComponent(tokenSubscription.unsubscribe_token!)}`, {
      waitUntil: 'domcontentloaded'
    });
    await expect(page.locator('form.fhbc-news-unsub-panel').getByRole('status')).toContainText(
      'You have been unsubscribed from church updates.'
    );

    const dbAfterTokenUnsub = await readMockDb(page);
    const tokenSubRow = (dbAfterTokenUnsub.public_news_subscribers || []).find(
      (row: any) => row.email === 'token.reader@example.com'
    );
    expect(tokenSubRow?.status).toBe('unsubscribed');
    expect(tokenSubRow?.unsubscribe_token_hash).toBeNull();

    // Replaying the same single-use token is rejected
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('form.fhbc-news-unsub-panel').getByRole('alert')).toContainText(
      'This unsubscribe link is invalid or has already been used.'
    );

    await assertAnonymousSession(page);
    expect(pageErrors).toEqual([]);
  });

  test('giving page keeps donor recognition private by default, supports opt-in display, and switches tabs', async ({
    page
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', error => pageErrors.push(error.message));

    await page.goto('/#/give', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { level: 1, name: 'Give with a Cheerful Heart' })).toBeVisible();

    const giveForm = page.locator('form.fhbc-give-form');
    const recognitionCheckbox = giveForm.getByRole('checkbox', { name: /Opt in to display my name/i });
    await expect(recognitionCheckbox).not.toBeChecked();

    // Submit a private $50 gift (checkbox left unchecked)
    await giveForm.getByRole('group', { name: 'Preset gift amounts' }).getByRole('button', { name: /\$50/ }).click();
    await giveForm.getByLabel('Full Name *').fill('Private Supporter One');
    await giveForm.getByLabel('Email Address *').fill('private.donor@example.com');
    await giveForm.getByRole('button', { name: /Donate Now \(\$50\)/i }).click();

    const receipt = page.locator('.fhbc-give-receipt');
    await expect(receipt).toContainText('Thank you for your generous gift');
    await expect(receipt).toContainText(/FHBC-GIV-[A-F0-9]{6}/);

    const recentDonors = page.getByRole('region', { name: 'Recent donors' });
    await expect(recentDonors).not.toContainText('Private Supporter One');

    // Reset and confirm checkbox defaults back to unchecked
    await receipt.getByRole('button', { name: 'Make Another Gift' }).click();
    await expect(recognitionCheckbox).not.toBeChecked();

    // Submit an opted-in $75 bank transfer gift and verify PII/reference stay out of Recent Donors
    await giveForm.getByLabel('Custom Amount (USD)').fill('75');
    await giveForm.getByRole('button', { name: /Bank Transfer/i }).click();
    await giveForm.getByLabel(/Bank Transfer \/ Deposit Reference/i).fill('REF-PRIVATE-88412');
    await giveForm.getByLabel('Full Name *').fill('Abigail Mensah');
    await giveForm.getByLabel('Email Address *').fill('abigail.mensah@example.com');
    await giveForm.getByLabel('Phone Number (Optional)').fill('+232 76 555 129');
    await recognitionCheckbox.check();
    await giveForm.getByRole('button', { name: /Donate Now \(\$75\)/i }).click();

    await expect(receipt).toContainText('Thank you for your generous gift');
    await expect(recentDonors).toContainText('Abigail Mensah');
    await expect(recentDonors).toContainText('$75');
    await expect(recentDonors).not.toContainText('abigail.mensah@example.com');
    await expect(recentDonors).not.toContainText('+232 76 555 129');
    await expect(recentDonors).not.toContainText('REF-PRIVATE-88412');

    // Verify View All modal also excludes private donor and displays opted-in donor
    await recentDonors.getByRole('button', { name: 'View All' }).click();
    const donorsDialog = page.getByRole('dialog');
    await expect(donorsDialog.getByText('Abigail Mensah')).toBeVisible();
    await expect(donorsDialog.getByText('Private Supporter One')).toHaveCount(0);
    await donorsDialog.getByRole('button', { name: 'Close recent donors dialog' }).click();

    // Switch giving method tabs and expand FAQ accordion
    const methodsNav = page.getByRole('navigation', { name: 'Giving methods' });
    await methodsNav.getByRole('button', { name: 'Bank Transfer' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Direct Bank Transfer' })).toBeVisible();

    await methodsNav.getByRole('button', { name: 'Mobile Money' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Mobile Money Giving' })).toBeVisible();

    await methodsNav.getByRole('button', { name: 'Giving FAQs' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Giving Frequently Asked Questions' })).toBeVisible();
    const faqButton = page.getByRole('button', { name: 'Will I receive confirmation for my donation?' });
    await faqButton.click();
    await expect(faqButton).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText(/generates an immediate confirmation reference number/i)).toBeVisible();

    await assertAnonymousSession(page);
    expect(pageErrors).toEqual([]);
  });
});
