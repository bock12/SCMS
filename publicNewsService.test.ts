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
  getPublicNewsViewCounts,
  incrementPublicNewsView,
  formatNewsViewCount
} = await import('./publicNewsService');

beforeEach(async () => {
  memoryStorage.clear();
  await supabase.auth.signOut();
});

describe('Public Church News & Announcements Service', () => {
  test('validates email addresses and handles duplicate news subscriptions cleanly', async () => {
    await expect(subscribeToChurchNews('invalid-email')).rejects.toThrow(/valid email/i);

    const first = await subscribeToChurchNews('Miriam.Sesay@Example.org', 'Miriam Sesay');
    expect(first.subscribed).toBe(true);
    expect(first.already_subscribed).toBe(false);
    expect(first.masked_email).toBe('m***y@example.org');

    const second = await subscribeToChurchNews('miriam.sesay@example.org');
    expect(second.subscribed).toBe(true);
    expect(second.already_subscribed).toBe(true);
  });

  test('blocks direct table access to subscriber PII and view tables while updating counts via RPC', async () => {
    const directSubscribers = await supabase.from('public_news_subscribers').select('*');
    expect(directSubscribers.error).not.toBeNull();
    expect(directSubscribers.error?.code).toBe('42501');

    const directViews = await supabase.from('public_news_views').select('*');
    expect(directViews.error).not.toBeNull();
    expect(directViews.error?.code).toBe('42501');

    const initialCounts = await getPublicNewsViewCounts();
    const initialStarter1 = initialCounts['starter-news-1'] || 0;
    const incremented = await incrementPublicNewsView('starter-news-1');
    expect(incremented).toBe(initialStarter1 + 1);

    const brandNew = await incrementPublicNewsView('cms-notice-custom-42');
    expect(brandNew).toBe(1);

    const afterCounts = await getPublicNewsViewCounts();
    expect(afterCounts['starter-news-1']).toBe(initialStarter1 + 1);
    expect(afterCounts['cms-notice-custom-42']).toBe(1);
  });

  test('formats article view counts cleanly', () => {
    expect(formatNewsViewCount(1)).toBe('1 view');
    expect(formatNewsViewCount(856)).toBe('856 views');
    expect(formatNewsViewCount(1240)).toBe('1.2K views');
  });
});
