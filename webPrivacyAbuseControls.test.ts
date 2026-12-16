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
const { submitPublicContactInquiry } = await import('./contactInquiryService');
const { subscribeToChurchNews, unsubscribeFromChurchNews, incrementPublicNewsView } = await import('./publicNewsService');
const { submitPublicDonation } = await import('./publicGivingService');
const { submitPublicEventRsvp } = await import('./eventRegistrationService');

beforeEach(async () => {
  memoryStorage.clear();
  await supabase.auth.signOut();
});

describe('WEB-CMS-004 Public Privacy, Idempotency & Abuse Controls', () => {
  test('enforces idempotency replay and rejects mismatched payloads across contact, news, giving, and RSVP RPCs', async () => {
    const contactKey = 'contact-idem-key-0001';
    const firstInquiry = await submitPublicContactInquiry({
      fullName: 'Idempotent Visitor',
      email: 'idem.visitor@example.org',
      category: 'general',
      message: 'Checking service times for this Sunday.',
      idempotencyKey: contactKey
    });
    const replayInquiry = await submitPublicContactInquiry({
      fullName: 'Idempotent Visitor',
      email: 'idem.visitor@example.org',
      category: 'general',
      message: 'Checking service times for this Sunday.',
      idempotencyKey: contactKey
    });
    expect(replayInquiry.inquiry_id).toBe(firstInquiry.inquiry_id);
    expect(replayInquiry.reference_code).toBe(firstInquiry.reference_code);

    await expect(
      submitPublicContactInquiry({
        fullName: 'Idempotent Visitor',
        email: 'idem.visitor@example.org',
        category: 'general',
        message: 'Altered inquiry body with reused key.',
        idempotencyKey: contactKey
      })
    ).rejects.toThrow(/different details/i);

    const newsKey = 'news-idem-key-0001';
    const firstNews = await subscribeToChurchNews('news.idem@example.org', {
      name: 'News Idem',
      consentConfirmed: true,
      idempotencyKey: newsKey
    });
    const replayNews = await subscribeToChurchNews('news.idem@example.org', {
      name: 'News Idem',
      consentConfirmed: true,
      idempotencyKey: newsKey
    });
    expect(replayNews.subscribed_at).toBe(firstNews.subscribed_at);
    expect(replayNews.unsubscribe_token).toBe(firstNews.unsubscribe_token);

    await expect(
      subscribeToChurchNews('other.news@example.org', {
        name: 'News Idem',
        consentConfirmed: true,
        idempotencyKey: newsKey
      })
    ).rejects.toThrow(/different details/i);

    const givingKey = 'giving-idem-key-0001';
    const firstGift = await submitPublicDonation({
      donorName: 'Idempotent Donor',
      donorEmail: 'idem.donor@example.org',
      amount: 45,
      paymentMethod: 'card',
      idempotencyKey: givingKey
    });
    const replayGift = await submitPublicDonation({
      donorName: 'Idempotent Donor',
      donorEmail: 'idem.donor@example.org',
      amount: 45,
      paymentMethod: 'card',
      idempotencyKey: givingKey
    });
    expect(replayGift.donation_id).toBe(firstGift.donation_id);
    expect(replayGift.receipt_code).toBe(firstGift.receipt_code);
    expect(firstGift.is_public_recognition).toBe(false);

    await expect(
      submitPublicDonation({
        donorName: 'Idempotent Donor',
        donorEmail: 'idem.donor@example.org',
        amount: 95,
        paymentMethod: 'card',
        idempotencyKey: givingKey
      })
    ).rejects.toThrow(/different details/i);

    const rsvpKey = 'rsvp-idem-key-0001';
    const firstRsvp = await submitPublicEventRsvp({
      eventId: 'evt-1',
      fullName: 'RSVP Guest',
      email: 'rsvp.idem@example.org',
      idempotencyKey: rsvpKey
    });
    const replayRsvp = await submitPublicEventRsvp({
      eventId: 'evt-1',
      fullName: 'RSVP Guest',
      email: 'rsvp.idem@example.org',
      idempotencyKey: rsvpKey
    });
    expect(replayRsvp.registration_id).toBe(firstRsvp.registration_id);

    await expect(
      submitPublicEventRsvp({
        eventId: 'evt-1',
        fullName: 'Different Guest',
        email: 'rsvp.idem@example.org',
        idempotencyKey: rsvpKey
      })
    ).rejects.toThrow(/different details/i);
  });

  test('enforces per-subject rate limits on contact, news subscribe/unsubscribe, giving, RSVP, and view burst caps', async () => {
    for (let i = 0; i < 5; i += 1) {
      await submitPublicContactInquiry({
        fullName: `Rate Visitor ${i}`,
        email: 'ratelimit.contact@example.org',
        category: 'general',
        message: `Rate limit check message number ${i}.`
      });
    }
    await expect(
      submitPublicContactInquiry({
        fullName: 'Rate Visitor 6',
        email: 'ratelimit.contact@example.org',
        category: 'general',
        message: 'Sixth submission within 15 minutes must be blocked.'
      })
    ).rejects.toThrow(/Too many requests/i);

    for (let i = 0; i < 5; i += 1) {
      await subscribeToChurchNews('ratelimit.news@example.org', {
        consentConfirmed: true
      });
    }
    await expect(
      subscribeToChurchNews('ratelimit.news@example.org', {
        consentConfirmed: true
      })
    ).rejects.toThrow(/Too many requests/i);

    for (let i = 0; i < 5; i += 1) {
      await unsubscribeFromChurchNews({ email: 'ratelimit.unsub@example.org' });
    }
    await expect(
      unsubscribeFromChurchNews({ email: 'ratelimit.unsub@example.org' })
    ).rejects.toThrow(/Too many requests/i);

    for (let i = 0; i < 8; i += 1) {
      await submitPublicDonation({
        donorName: 'Rate Donor',
        donorEmail: 'ratelimit.donor@example.org',
        amount: 10 + i,
        paymentMethod: 'card'
      });
    }
    await expect(
      submitPublicDonation({
        donorName: 'Rate Donor',
        donorEmail: 'ratelimit.donor@example.org',
        amount: 99,
        paymentMethod: 'card'
      })
    ).rejects.toThrow(/Too many requests/i);

    // Public news view source burst cap (60 per 15 minutes for one client fingerprint)
    const fp = 'burst-fp-0001';
    for (let i = 0; i < 60; i += 1) {
      const count = await incrementPublicNewsView(`burst-article-${i}`, fp);
      expect(count).toBeGreaterThanOrEqual(1);
    }
    const cappedRes = await supabase.rpc('increment_public_news_view', {
      p_news_id: 'burst-article-61',
      p_client_fingerprint: fp
    });
    expect(cappedRes.error).not.toBeNull();
    expect(cappedRes.error?.message).toMatch(/Too many requests/i);
  });
});
