import { supabase } from './supabaseClient';
import { supabaseDataClient, supabaseMemberIntegrationEnabled } from './supabaseIntegration';
import type { PublicNewsSubscriptionResult, PublicNewsUnsubscribeResult } from './types';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VIEW_FINGERPRINT_STORAGE_KEY = 'fhbc_public_viewer_fp_v1';

function resolveNewsClient() {
  return supabaseMemberIntegrationEnabled && supabaseDataClient ? supabaseDataClient : supabase;
}

function resolvePublicViewerFingerprint(explicitFingerprint?: string | null): string | null {
  const clean = explicitFingerprint ? String(explicitFingerprint).trim() : '';
  if (clean) return clean.slice(0, 128);
  try {
    if (typeof localStorage !== 'undefined') {
      const existing = localStorage.getItem(VIEW_FINGERPRINT_STORAGE_KEY);
      if (existing && existing.length >= 8) {
        return existing.slice(0, 128);
      }
      const generated =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `fp-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
      localStorage.setItem(VIEW_FINGERPRINT_STORAGE_KEY, generated);
      return generated;
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

export function formatNewsViewCount(count: number): string {
  const safe = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  if (safe >= 1000) {
    const k = safe / 1000;
    const formatted = k >= 10 ? k.toFixed(0) : k.toFixed(1).replace(/\.0$/, '');
    return `${formatted}K views`;
  }
  return `${safe.toLocaleString('en-US')} ${safe === 1 ? 'view' : 'views'}`;
}

export async function subscribeToChurchNews(
  email: string,
  nameOrOptions?:
    | string
    | null
    | {
        name?: string | null;
        consentConfirmed?: boolean;
        idempotencyKey?: string | null;
      },
  consentConfirmedArg?: boolean
): Promise<PublicNewsSubscriptionResult> {
  const options: {
    name?: string | null;
    consentConfirmed?: boolean;
    idempotencyKey?: string | null;
  } =
    nameOrOptions && typeof nameOrOptions === 'object'
      ? nameOrOptions
      : {
          name: typeof nameOrOptions === 'string' ? nameOrOptions : null,
          consentConfirmed: consentConfirmedArg
        };

  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanName = options.name ? String(options.name).trim() : '';
  const consentConfirmed = options.consentConfirmed === true;
  const idempotencyKey = options.idempotencyKey ? String(options.idempotencyKey).trim() : '';

  if (cleanEmail.length < 5 || cleanEmail.length > 160 || !EMAIL_REGEX.test(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  if (cleanName.length > 120) {
    throw new Error('Name cannot exceed 120 characters.');
  }
  if (!consentConfirmed) {
    throw new Error('Please confirm consent to receive church news and updates by email.');
  }
  if (idempotencyKey && (idempotencyKey.length < 8 || idempotencyKey.length > 128)) {
    throw new Error('Invalid submission reference key.');
  }

  const client = resolveNewsClient();
  const { data, error } = await client.rpc('subscribe_to_church_news', {
    p_email: cleanEmail,
    p_name: cleanName || null,
    p_consent_confirmed: true,
    p_idempotency_key: idempotencyKey || null
  });

  if (error) {
    throw new Error(error.message || 'Unable to subscribe to church updates right now.');
  }
  if (!data) {
    throw new Error('Subscription confirmation could not be verified.');
  }

  return data as PublicNewsSubscriptionResult;
}

export async function unsubscribeFromChurchNews(input: {
  email?: string | null;
  unsubscribeToken?: string | null;
}): Promise<PublicNewsUnsubscribeResult> {
  const cleanEmail = input.email ? String(input.email).trim().toLowerCase() : '';
  const cleanToken = input.unsubscribeToken ? String(input.unsubscribeToken).trim() : '';

  if (!cleanEmail && !cleanToken) {
    throw new Error('Enter your subscribed email address or use an unsubscribe link.');
  }
  if (cleanEmail && (cleanEmail.length < 5 || cleanEmail.length > 160 || !EMAIL_REGEX.test(cleanEmail))) {
    throw new Error('Please enter a valid email address.');
  }
  if (cleanToken && (cleanToken.length < 16 || cleanToken.length > 128)) {
    throw new Error('This unsubscribe link is invalid or has already been used.');
  }

  const client = resolveNewsClient();
  const { data, error } = await client.rpc('unsubscribe_from_church_news', {
    p_email: cleanEmail || null,
    p_unsubscribe_token: cleanToken || null
  });

  if (error) {
    throw new Error(error.message || 'Unable to update your subscription preference right now.');
  }
  if (!data) {
    throw new Error('Unsubscribe confirmation could not be verified.');
  }

  return data as PublicNewsUnsubscribeResult;
}

export async function getPublicNewsViewCounts(): Promise<Record<string, number>> {
  const client = resolveNewsClient();
  const { data, error } = await client.rpc('get_public_news_view_counts');
  if (error || !data || typeof data !== 'object') {
    return {};
  }
  const result: Record<string, number> = {};
  for (const [key, val] of Object.entries(data as Record<string, unknown>)) {
    const parsed = Number(val);
    if (key && Number.isFinite(parsed) && parsed >= 0) {
      result[key] = Math.floor(parsed);
    }
  }
  return result;
}

export async function incrementPublicNewsView(
  newsId: string,
  clientFingerprint?: string | null
): Promise<number> {
  const cleanId = String(newsId || '').trim();
  if (!cleanId) return 0;

  const client = resolveNewsClient();
  const { data, error } = await client.rpc('increment_public_news_view', {
    p_news_id: cleanId,
    p_client_fingerprint: resolvePublicViewerFingerprint(clientFingerprint)
  });

  if (error) {
    return 0;
  }

  const next = Number(data);
  return Number.isFinite(next) && next >= 0 ? Math.floor(next) : 0;
}
