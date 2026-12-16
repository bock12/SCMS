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

if (typeof (globalThis as any).window === 'undefined') {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      dispatchEvent: () => true,
      addEventListener: () => {},
      removeEventListener: () => {},
      location: { reload: () => {} }
    }
  });
}

const { supabase } = await import('./supabaseClient');
const {
  subscribeToChurchNews,
  unsubscribeFromChurchNews,
  getPublicNewsViewCounts,
  incrementPublicNewsView,
  formatNewsViewCount
} = await import('./publicNewsService');

beforeEach(async () => {
  memoryStorage.clear();
  await supabase.auth.signOut();
});

describe('Public Church News & Announcements Service', () => {
  test('requires explicit marketing consent, handles duplicates, and completes token/non-enumerating email unsubscribe', async () => {
    await expect(
      subscribeToChurchNews('invalid-email', { consentConfirmed: true })
    ).rejects.toThrow(/valid email/i);

    await expect(
      subscribeToChurchNews('Miriam.Sesay@Example.org', 'Miriam Sesay')
    ).rejects.toThrow(/consent/i);

    const first = await subscribeToChurchNews('Miriam.Sesay@Example.org', {
      name: 'Miriam Sesay',
      consentConfirmed: true
    });
    expect(first.subscribed).toBe(true);
    expect(first.already_subscribed).toBe(false);
    expect(first.consent_confirmed).toBe(true);
    expect(first.masked_email).toBe('m***y@example.org');
    expect(typeof first.unsubscribe_token).toBe('string');
    expect((first.unsubscribe_token || '').length).toBeGreaterThanOrEqual(32);

    const second = await subscribeToChurchNews('miriam.sesay@example.org', {
      consentConfirmed: true
    });
    expect(second.subscribed).toBe(true);
    expect(second.already_subscribed).toBe(true);

    const unsubByToken = await unsubscribeFromChurchNews({
      unsubscribeToken: first.unsubscribe_token
    });
    expect(unsubByToken.unsubscribed).toBe(true);
    expect(unsubByToken.masked_email).toBe('m***y@example.org');

    // Single-use unsubscribe token cannot be replayed
    await expect(
      unsubscribeFromChurchNews({ unsubscribeToken: first.unsubscribe_token })
    ).rejects.toThrow(/invalid or has already been used/i);

    // Re-subscribing succeeds cleanly and issues a fresh unsubscribe token
    const resubscribed = await subscribeToChurchNews('miriam.sesay@example.org', {
      consentConfirmed: true
    });
    expect(resubscribed.subscribed).toBe(true);
    expect(resubscribed.already_subscribed).toBe(false);
    expect(resubscribed.unsubscribe_token).toBeTruthy();

    // Email-based unsubscribe never discloses whether an address was present
    const unsubUnknown = await unsubscribeFromChurchNews({
      email: 'never-subscribed@example.org'
    });
    expect(unsubUnknown.unsubscribed).toBe(true);
    expect(unsubUnknown.masked_email).toBeNull();
    expect(unsubUnknown.message).toMatch(/If that email address was subscribed/i);
  });

  test('blocks direct table access to subscriber PII and view tables while updating deduplicated counts via RPC', async () => {
    const directSubscribers = await supabase.from('public_news_subscribers').select('*');
    expect(directSubscribers.error).not.toBeNull();
    expect(directSubscribers.error?.code).toBe('42501');

    const directViews = await supabase.from('public_news_views').select('*');
    expect(directViews.error).not.toBeNull();
    expect(directViews.error?.code).toBe('42501');

    const initialCounts = await getPublicNewsViewCounts();
    const initialStarter1 = initialCounts['starter-news-1'] || 0;
    const incremented = await incrementPublicNewsView('starter-news-1', 'viewer-alpha-01');
    expect(incremented).toBe(initialStarter1 + 1);

    // Same viewer within cooldown window does not inflate count
    const repeatedSameViewer = await incrementPublicNewsView('starter-news-1', 'viewer-alpha-01');
    expect(repeatedSameViewer).toBe(initialStarter1 + 1);

    // Different viewer increments normally
    const distinctViewer = await incrementPublicNewsView('starter-news-1', 'viewer-beta-02');
    expect(distinctViewer).toBe(initialStarter1 + 2);

    const brandNew = await incrementPublicNewsView('cms-notice-custom-42', 'viewer-alpha-01');
    expect(brandNew).toBe(1);

    const afterCounts = await getPublicNewsViewCounts();
    expect(afterCounts['starter-news-1']).toBe(initialStarter1 + 2);
    expect(afterCounts['cms-notice-custom-42']).toBe(1);
  });

  test('formats article view counts cleanly', () => {
    expect(formatNewsViewCount(1)).toBe('1 view');
    expect(formatNewsViewCount(856)).toBe('856 views');
    expect(formatNewsViewCount(1240)).toBe('1.2K views');
  });
});
