import { expect, test } from '@playwright/test';

test.describe('SCMS Events & Calendar browser acceptance', () => {
  test('signed-in member can open and navigate the Events calendar', async ({ page }) => {
    await page.goto('/#/auth');

    await expect(page.getByText('Quick 1-Click Demo Accounts')).toBeVisible();
    await page.getByRole('button', { name: /Sarah Johnson/ }).click();
    await expect(page).toHaveURL(/\/portal(?:\/|$)/);

    await page.goto('/#/portal/calendar');

    await expect(page.getByRole('tablist', { name: 'Calendar view mode' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Month Grid' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Previous month' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next month' })).toBeVisible();

    // Exercise the visible calendar navigation rather than only asserting that
    // the route rendered. The month label is expected to change after navigation.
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

    await expect(page.getByRole('tablist', { name: 'Calendar view mode' })).toBeVisible();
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
