import { expect, test } from '@playwright/test';

const pad = (n: number) => String(n).padStart(2, '0');

const formatLocalDate = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

test.describe('SCMS Events & Calendar browser acceptance', () => {
  test('signed-in member can open, navigate Calendar, reserve/cancel RSVP, and inspect Event Details', async ({ page }) => {
    await page.goto('/#/auth');

    await expect(page.getByText('Quick 1-Click Demo Accounts')).toBeVisible();
    await page.getByRole('button', { name: /Sarah Johnson/ }).click();
    await expect(page).toHaveURL(/\/portal(?:\/|$)/);

    await page.goto('/#/portal/calendar');

    await expect(page.getByRole('tablist', { name: 'Calendar view mode' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Month Grid' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Previous month' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next month' })).toBeVisible();

    const monthLabel = page.locator('[data-testid="calendar-month-label"]');
    if (await monthLabel.count()) {
      const before = await monthLabel.innerText();
      await page.getByRole('button', { name: 'Next month' }).click();
      await expect(monthLabel).not.toHaveText(before);
      await page.getByRole('button', { name: 'Previous month' }).click();
      await expect(monthLabel).toHaveText(before);
    } else {
      await page.getByRole('button', { name: 'Next month' }).click();
      await page.getByRole('button', { name: 'Previous month' }).click();
    }

    // Reserve and cancel an upcoming program RSVP, and confirm Event Details modal opens cleanly.
    const reserveBtn = page.getByRole('button', { name: 'Reserve Seat' }).first();
    await expect(reserveBtn).toBeVisible();
    await reserveBtn.click();

    const reservedBtn = page.getByRole('button', { name: 'Reserved' }).first();
    await expect(reservedBtn).toBeVisible();
    await reservedBtn.click();
    await expect(page.getByRole('button', { name: 'Reserve Seat' }).first()).toBeVisible();

    await page.getByRole('button', { name: 'Details' }).first().click();
    await expect(page.getByRole('button', { name: 'Close event details' })).toBeVisible();
    await page.getByRole('button', { name: 'Close event details' }).click();
  });

  test('authenticated member GPS self-check-in enforces geofence bounds, accuracy, and persists attendance', async ({ page, context }) => {
    await context.grantPermissions(['geolocation']);

    // Load auth route first to establish same-origin storage, then sign in as Sarah Johnson (branch-1: 40.7128, -74.006).
    await page.goto('/#/auth');
    await page.getByRole('button', { name: /Sarah Johnson/ }).click();
    await expect(page).toHaveURL(/\/portal(?:\/|$)/);

    // Seed an active service scheduled today in branch-1 and a valid active venue QR challenge digest.
    const { todayStr, challengeToken } = await page.evaluate(async () => {
      const raw = window.localStorage.getItem('faithconnect_db_v2');
      const db = raw ? JSON.parse(raw) : {};
      const now = new Date();
      const start = new Date(now.getTime() - 15 * 60 * 1000);
      const end = new Date(now.getTime() + 2 * 60 * 60 * 1000);
      const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const token = (crypto.randomUUID() + crypto.randomUUID()).replaceAll('-', '').toLowerCase();
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
      const tokenHash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');

      const events = Array.isArray(db.events) ? db.events : [];
      db.events = [
        {
          id: 'evt-gps-e2e-today',
          event_level: 'branch',
          district_id: 'dist-1',
          branch_id: 'branch-1',
          title: 'Today Sanctuary GPS Check-In Service',
          description: 'End-to-end GPS self check-in verification gathering.',
          category: 'Worship Service',
          start_time: start.toISOString(),
          end_time: end.toISOString(),
          location: 'Grace Cathedral Main Sanctuary',
          latitude: 40.7128,
          longitude: -74.006,
          is_virtual: false,
          organizer_name: 'Pastoral Team',
          target_audience: 'All Congregation',
          registration_required: false,
          max_attendees: 250,
          registered_count: 10,
          status: 'ongoing',
          recurrence: 'one_time',
          excluded_months: [],
          recurrence_config: {}
        },
        ...events.filter((item: any) => item.id !== 'evt-gps-e2e-today')
      ];
      db.event_check_in_challenges = [
        ...(Array.isArray(db.event_check_in_challenges) ? db.event_check_in_challenges : []).filter(
          (c: any) => c.event_id !== 'evt-gps-e2e-today'
        ),
        {
          id: 'chg-gps-e2e-today',
          event_id: 'evt-gps-e2e-today',
          occurrence_date: todayKey,
          branch_id: 'branch-1',
          token_hash: tokenHash,
          expires_at: new Date(Date.now() + 90_000).toISOString(),
          created_by_profile_id: 'usr-admin-1',
          created_at: now.toISOString(),
          revoked_at: null
        }
      ];
      window.localStorage.setItem('faithconnect_db_v2', JSON.stringify(db));
      return { todayStr: todayKey, challengeToken: token };
    });

    await page.goto(`/#/portal/calendar?event=evt-gps-e2e-today&date=${todayStr}&checkin_token=${challengeToken}`);

    // 1. Outside geofence (~1.9 km north of Grace Cathedral) must be blocked cleanly.
    await context.setGeolocation({ latitude: 40.73, longitude: -74.006, accuracy: 8 });
    const gpsButton = page.getByRole('button', { name: 'GPS Check-In', exact: true });
    const gpsHitTest = await gpsButton.evaluate((button) => {
      const rect = button.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const hit = document.elementFromPoint(x, y);
      return {
        buttonRect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        hitTag: hit?.tagName,
        hitId: hit?.id,
        hitClass: typeof hit?.className === 'string' ? hit.className : '',
        hitText: hit?.textContent?.trim().slice(0, 120),
        hitIsButtonOrChild: Boolean(hit && (hit === button || button.contains(hit)))
      };
    });
    console.log('GPS_CHECK_IN_HIT_TEST', JSON.stringify(gpsHitTest));
    await gpsButton.evaluate((button) => {
      const events: string[] = [];
      const record = (event: Event) => {
        const target = event.target as HTMLElement | null;
        events.push(`${event.type}:${target?.tagName || 'unknown'}:${target?.textContent?.trim().slice(0, 40) || ''}`);
        console.log('GPS_POINTER_EVENT', events[events.length - 1]);
      };
      for (const type of ['pointermove', 'mousemove', 'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
        document.addEventListener(type, record, true);
        document.addEventListener(type, record, false);
      }
      (window as any).__gpsPointerEvents = events;
    });
    await gpsButton.scrollIntoViewIfNeeded();
    const gpsClickSurface = await gpsButton.evaluate((button) => {
      const rect = button.getBoundingClientRect();
      const points = [
        [rect.left + 12, rect.top + rect.height / 2],
        [rect.left + rect.width / 2, rect.top + rect.height / 2],
        [rect.right - 12, rect.top + rect.height / 2]
      ];
      return points.map(([x, y]) => {
        const hit = document.elementFromPoint(x, y);
        return {
          x,
          y,
          hitTag: hit?.tagName,
          hitText: hit?.textContent?.trim().slice(0, 40),
          isButtonContent: Boolean(hit && (hit === button || button.contains(hit)))
        };
      });
    });
    console.log('GPS_CLICK_SURFACE', JSON.stringify(gpsClickSurface));
    const gpsBox = await gpsButton.boundingBox();
    const gpsViewport = await page.evaluate(() => ({
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      devicePixelRatio: window.devicePixelRatio,
      visualViewport: window.visualViewport
        ? { width: window.visualViewport.width, height: window.visualViewport.height, scale: window.visualViewport.scale, offsetTop: window.visualViewport.offsetTop }
        : null,
      scrollY: window.scrollY
    }));
    console.log('GPS_VIEWPORT_DIAGNOSTIC', JSON.stringify({ gpsBox, gpsViewport }));
    if (!gpsBox) throw new Error('GPS Check-In button has no browser bounding box.');
    await page.mouse.click(gpsBox.x + gpsBox.width / 2, gpsBox.y + gpsBox.height / 2);
    await expect(page.getByText('Check-In Blocked — Outside Church Premises')).toBeVisible();

    // 2. Poor GPS accuracy (> 100m) must fail closed on retry.
    await context.setGeolocation({ latitude: 40.7128, longitude: -74.006, accuracy: 180 });
    await page.getByRole('button', { name: 'Retry GPS Check' }).click();
    await expect(page.getByText('Device GPS Required for Check-In')).toBeVisible();

    // 3. Inside configured perimeter with high accuracy succeeds and records registration + attendance + audit log.
    await context.setGeolocation({ latitude: 40.7128, longitude: -74.006, accuracy: 6 });
    await page.getByRole('button', { name: 'Retry GPS Check' }).click();
    await expect(page.getByText('Presence Confirmed — Checked In')).toBeVisible();
    await page.getByRole('button', { name: 'Done' }).click();

    await page.getByRole('button', { name: 'Close event details' }).click();
    const eventCard = page.locator('article', { hasText: 'Today Sanctuary GPS Check-In Service' });
    await expect(eventCard.getByRole('button', { name: 'Checked In' })).toBeVisible();

    // Verify persistence across full page reload and verify mock DB attendance & audit entry.
    await page.reload();
    await expect(
      page.locator('article', { hasText: 'Today Sanctuary GPS Check-In Service' }).getByRole('button', { name: 'Checked In' })
    ).toBeVisible();

    const persistenceState = await page.evaluate(() => {
      const db = JSON.parse(window.localStorage.getItem('faithconnect_db_v2') || '{}');
      const todayStr = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}`;
      const reg = (db.event_registrations || []).find((r: any) => r.event_id === 'evt-gps-e2e-today');
      const session = (db.attendance_sessions || []).find((s: any) => s.event_id === 'evt-gps-e2e-today' && s.session_date === todayStr);
      const record = session
        ? (db.attendance_records || []).find((a: any) => a.session_id === session.id && a.attendance_status === 'present')
        : null;
      const audit = (db.audit_logs || []).find((l: any) => l.action === 'event.self_check_in' && l.entity_id === reg?.id);
      return { regStatus: reg?.status, hasRecord: Boolean(record), auditVerification: audit?.details?.location_verification };
    });

    expect(persistenceState.regStatus).toBe('checked_in');
    expect(persistenceState.hasRecord).toBe(true);
    expect(persistenceState.auditVerification).toBe('client_reported_gps');
    void formatLocalDate;
  });

  test('authorized staff QR deep link enables member GPS check-in', async ({ page, context }) => {
    await page.goto('/#/auth');
    await expect(page.getByText('Quick 1-Click Demo Accounts')).toBeVisible();
    await page.getByRole('button', { name: /David Miller/ }).click();
    await expect(page).toHaveURL(/\/portal(?:\/|$)/);

    // Make the seeded branch event active today with deterministic venue coordinates.
    // This keeps the test independent of the wall-clock date and any live service.
    const eventDate = new Date().toISOString().slice(0, 10);
    const startTime = new Date(Date.now() - 10 * 60_000).toISOString();
    const endTime = new Date(Date.now() + 50 * 60_000).toISOString();
    await page.evaluate(({ startTime, endTime }) => {
      const key = 'faithconnect_db_v2';
      const database = JSON.parse(localStorage.getItem(key) || '{}');
      const event = (database.events || []).find((item: any) => item.id === 'evt-1');
      if (!event) throw new Error('The seeded event fixture evt-1 is missing.');
      Object.assign(event, {
        start_time: startTime,
        end_time: endTime,
        status: 'ongoing',
        recurrence: 'one_time',
        recurrence_config: null,
        is_virtual: false,
        latitude: 40.7128,
        longitude: -74.006
      });
      localStorage.setItem(key, JSON.stringify(database));
    }, { startTime, endTime });

    await page.goto(`/#/portal/calendar?event=evt-1&date=${eventDate}`);
    await expect(page.getByRole('heading', { name: 'Venue Check-in QR' })).toBeVisible();
    const venuePanel = page.locator('section').filter({ hasText: 'Venue Check-in QR' }).first();

    // Observe the token at the same browser boundary where the QR is generated,
    // then verify that only its digest is persisted in the mock database.
    await page.evaluate(() => {
      const subtle = crypto.subtle as any;
      const originalDigest = subtle.digest.bind(subtle);
      Object.defineProperty(subtle, 'digest', {
        configurable: true,
        value: async (algorithm: AlgorithmIdentifier, data: BufferSource) => {
          const bytes = data instanceof ArrayBuffer
            ? new Uint8Array(data)
            : ArrayBuffer.isView(data)
              ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
              : null;
          const candidate = bytes ? new TextDecoder().decode(bytes) : '';
          if (/^[a-f0-9]{64}$/.test(candidate)) {
            (window as any).__scmsVenueQrToken = candidate;
          }
          return originalDigest(algorithm, data);
        }
      });
    });

    await page.getByRole('button', { name: 'Generate QR', exact: true }).click();
    await expect(venuePanel.locator('svg').last()).toBeVisible();
    await expect(venuePanel.getByText(/Expires/)).toBeVisible();

    const challengeData = await page.evaluate(() => {
      const database = JSON.parse(localStorage.getItem('faithconnect_db_v2') || '{}');
      const token = (window as any).__scmsVenueQrToken;
      const challenge = (database.event_check_in_challenges || []).find(
        (item: any) => item.event_id === 'evt-1' && item.occurrence_date === new Date().toISOString().slice(0, 10)
      );
      return { token, challenge };
    });
    expect(challengeData.token).toMatch(/^[a-f0-9]{64}$/);
    expect(challengeData.challenge?.token_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(challengeData.challenge?.token).toBeUndefined();
    expect(challengeData.challenge?.revoked_at).toBeNull();

    // Switch to a normal member while preserving the database challenge.
    const memberDeepLink = `/#/portal/calendar?event=evt-1&date=${eventDate}&checkin_token=${challengeData.token}`;
    await page.evaluate(() => localStorage.removeItem('faithconnect_auth_session_v2'));
    await page.goto('/#/auth');
    await page.reload();
    await page.getByRole('button', { name: /Grace Campbell/ }).click();
    await expect(page).toHaveURL(/\/portal(?:\/|$)/);

    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 40.7128, longitude: -74.006, accuracy: 5 });
    await page.goto(memberDeepLink);
    await expect(page.getByRole('button', { name: 'GPS Check-In', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'GPS Check-In', exact: true }).click();
    await expect(page.getByText('Presence Confirmed — Checked In')).toBeVisible({ timeout: 10_000 });
    await expect(page).not.toHaveURL(/checkin_token=/);

    const registrationStatus = await page.evaluate(() => {
      const database = JSON.parse(localStorage.getItem('faithconnect_db_v2') || '{}');
      return (database.event_registrations || []).find(
        (item: any) => item.event_id === 'evt-1' && item.member_id === 'usr-member-1'
      )?.status;
    });
    expect(registrationStatus).toBe('checked_in');
  });

});
