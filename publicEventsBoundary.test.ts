import { beforeEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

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
const { createChurchEvent, listPublicWebsiteEvents } = await import('./eventManagementService');
const { projectEventToNextUpcomingCycle } = await import('./eventAccountService');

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

describe('WEB-CMS-003B public website events projection boundary', () => {
  test('PublicChurchWebsite uses listPublicWebsiteEvents RPC helper instead of direct events table reads', () => {
    const publicSiteSrc = readFileSync(join(import.meta.dir, 'PublicChurchWebsite.tsx'), 'utf8');
    expect(publicSiteSrc).toContain('listPublicWebsiteEvents(');
    expect(publicSiteSrc).not.toMatch(/\.from\(\s*['"]events['"]\s*\)/);
  });

  test('anonymous callers are denied direct events table reads/writes and receive only narrow sanitized public projections', async () => {
    await signInSuperAdmin();

    const upcomingRes = await supabase.from('events').insert({
      id: 'evt-public-boundary-upcoming',
      event_level: 'branch',
      district_id: 'dist-1',
      branch_id: 'branch-1',
      title: 'Public Boundary Worship Service',
      description: 'Upcoming gathering with internal metadata stripped',
      category: 'Worship Service',
      start_time: new Date(Date.now() + 3 * 86400000).toISOString(),
      end_time: new Date(Date.now() + 3 * 86400000 + 7200000).toISOString(),
      location: 'Main Sanctuary',
      latitude: 8.484,
      longitude: -13.234,
      is_virtual: true,
      virtual_link: 'javascript:alert(1)',
      featured_image: '//evil.example/banner.jpg',
      organizer_name: 'Worship Ministry',
      target_audience: 'All Congregation',
      registration_required: true,
      max_attendees: 150,
      registered_count: 10,
      status: 'upcoming',
      recurrence: 'one_time',
      created_by_profile_id: 'usr-admin-1',
      account_number: 'EVT-ACC-SECRET',
      account_balance: 99999,
      recurring_funding_allowance: 5000
    });
    expect(upcomingRes.error).toBeNull();

    const recurringPastRes = await supabase.from('events').insert({
      id: 'evt-public-boundary-recurring',
      event_level: 'church',
      district_id: null,
      branch_id: 'branch-1',
      title: 'Weekly Midweek Prayer Hour',
      description: 'Recurring past base timestamp event projected forward',
      category: 'Prayer & Fasting',
      start_time: new Date(Date.now() - 14 * 86400000).toISOString(),
      end_time: new Date(Date.now() - 14 * 86400000 + 5400000).toISOString(),
      location: 'Prayer Chapel',
      is_virtual: false,
      virtual_link: 'https://live.example.org/prayer',
      featured_image: 'https://cdn.example.org/events/prayer.jpg',
      status: 'upcoming',
      recurrence: 'weekly',
      recurrence_pattern: 'Every Wednesday'
    });
    expect(recurringPastRes.error).toBeNull();

    const expiredOneTimeRes = await supabase.from('events').insert({
      id: 'evt-public-boundary-expired',
      event_level: 'branch',
      district_id: 'dist-1',
      branch_id: 'branch-1',
      title: 'Expired One-Time Seminar',
      description: 'Should be hidden by SQL/RPC time-window filter',
      category: 'Leadership',
      start_time: new Date(Date.now() - 4 * 86400000).toISOString(),
      end_time: new Date(Date.now() - 4 * 86400000 + 3600000).toISOString(),
      location: 'Room 2',
      status: 'upcoming',
      recurrence: 'one_time'
    });
    expect(expiredOneTimeRes.error).toBeNull();

    const cancelledEvent = await createChurchEvent({
      event_level: 'branch',
      branch_id: 'branch-1',
      title: 'Cancelled Outreach Rally',
      start_time: new Date(Date.now() + 5 * 86400000).toISOString(),
      end_time: new Date(Date.now() + 5 * 86400000 + 3600000).toISOString()
    });
    await supabase.rpc('manage_event', {
      p_action: 'cancel',
      p_event_id: cancelledEvent.id,
      p_payload: {}
    });

    await supabase.from('events').insert({
      id: 'evt-public-boundary-completed',
      event_level: 'branch',
      district_id: 'dist-1',
      branch_id: 'branch-1',
      title: 'Completed Past Conference',
      description: 'Completed event must not appear publicly',
      category: 'Conference',
      start_time: new Date(Date.now() + 6 * 86400000).toISOString(),
      end_time: new Date(Date.now() + 6 * 86400000 + 3600000).toISOString(),
      location: 'Hall B',
      status: 'completed',
      recurrence: 'one_time'
    });

    await supabase.auth.signOut();

    const directSelectRes = await supabase.from('events').select('*');
    expect(directSelectRes.error?.code).toBe('42501');
    expect(directSelectRes.data).toBeNull();

    const directUpdateRes = await supabase
      .from('events')
      .update({ title: 'Tampered' })
      .eq('id', 'evt-public-boundary-upcoming');
    expect(directUpdateRes.error?.code).toBe('42501');

    const rpcRes = await supabase.rpc('get_public_website_events');
    expect(rpcRes.error).toBeNull();
    const rpcRows = (rpcRes.data || []) as any[];

    const upcomingRow = rpcRows.find(row => row.id === 'evt-public-boundary-upcoming');
    expect(upcomingRow).toBeDefined();
    expect(upcomingRow.virtual_link).toBeNull();
    expect(upcomingRow.featured_image).toBeNull();
    expect(upcomingRow.latitude).toBe(8.484);
    expect(upcomingRow.longitude).toBe(-13.234);
    expect(upcomingRow.created_by_profile_id).toBeUndefined();
    expect(upcomingRow.created_at).toBeUndefined();
    expect(upcomingRow.updated_at).toBeUndefined();
    expect(upcomingRow.finance_event_id).toBeUndefined();
    expect(upcomingRow.account_number).toBeUndefined();
    expect(upcomingRow.account_balance).toBeUndefined();
    expect(upcomingRow.recurring_funding_allowance).toBeUndefined();

    const recurringRow = rpcRows.find(row => row.id === 'evt-public-boundary-recurring');
    expect(recurringRow).toBeDefined();
    expect(recurringRow.virtual_link).toBe('https://live.example.org/prayer');
    expect(recurringRow.featured_image).toBe('https://cdn.example.org/events/prayer.jpg');

    expect(rpcRows.some(row => row.id === 'evt-public-boundary-expired')).toBe(false);
    expect(rpcRows.some(row => row.id === cancelledEvent.id)).toBe(false);
    expect(rpcRows.some(row => row.id === 'evt-public-boundary-completed')).toBe(false);

    const publicEvents = await listPublicWebsiteEvents();
    const projectedRecurring = publicEvents
      .map(evt => projectEventToNextUpcomingCycle(evt, Date.now()))
      .find(evt => evt?.id === 'evt-public-boundary-recurring');
    expect(projectedRecurring).toBeDefined();
    expect(new Date(projectedRecurring!.start_time).getTime()).toBeGreaterThan(Date.now());
  });

  test('listPublicWebsiteEvents fails closed to [] on RPC failure and never queries events table directly', async () => {
    let directTableReadAttempted = false;
    const failingClient = {
      rpc: async () => ({
        data: null,
        error: { code: '42501', message: 'permission denied for function get_public_website_events' }
      }),
      from: () => {
        directTableReadAttempted = true;
        throw new Error('listPublicWebsiteEvents must not query events directly');
      }
    };

    expect(await listPublicWebsiteEvents(failingClient)).toEqual([]);
    expect(directTableReadAttempted).toBe(false);

    const throwingClient = {
      rpc: async () => {
        throw new Error('Network offline');
      },
      from: () => {
        directTableReadAttempted = true;
        throw new Error('listPublicWebsiteEvents must not query events directly');
      }
    };

    expect(await listPublicWebsiteEvents(throwingClient)).toEqual([]);
    expect(directTableReadAttempted).toBe(false);
  });

  test('authenticated portal members retain operational SELECT access on events', async () => {
    const memberLogin = await supabase.auth.signInWithPassword({
      email: 'member@faithconnect.church',
      password: 'password123'
    });
    expect(memberLogin.error).toBeNull();

    const { data, error } = await supabase.from('events').select('*').order('start_time', { ascending: true });
    expect(error).toBeNull();
    expect(Array.isArray(data)).toBe(true);
    expect((data || []).length).toBeGreaterThan(0);
  });
});
