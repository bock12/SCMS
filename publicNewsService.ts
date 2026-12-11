import { supabase } from './supabaseClient';
import { supabaseDataClient, supabaseMemberIntegrationEnabled } from './supabaseIntegration';
import type { PublicNewsSubscriptionResult } from './types';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function resolveNewsClient() {
  return supabaseMemberIntegrationEnabled && supabaseDataClient ? supabaseDataClient : supabase;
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
  name?: string | null
): Promise<PublicNewsSubscriptionResult> {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanName = name ? String(name).trim() : '';

  if (cleanEmail.length < 5 || cleanEmail.length > 160 || !EMAIL_REGEX.test(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  if (cleanName.length > 120) {
    throw new Error('Name cannot exceed 120 characters.');
  }

  const client = resolveNewsClient();
  const { data, error } = await client.rpc('subscribe_to_church_news', {
    p_email: cleanEmail,
    p_name: cleanName || null
  });

  if (error) {
    throw new Error(error.message || 'Unable to subscribe to church updates right now.');
  }
  if (!data) {
    throw new Error('Subscription confirmation could not be verified.');
  }

  return data as PublicNewsSubscriptionResult;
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

export async function incrementPublicNewsView(newsId: string): Promise<number> {
  const cleanId = String(newsId || '').trim();
  if (!cleanId) return 0;

  const client = resolveNewsClient();
  const { data, error } = await client.rpc('increment_public_news_view', {
    p_news_id: cleanId
  });

  if (error) {
    return 0;
  }

  const next = Number(data);
  return Number.isFinite(next) && next >= 0 ? Math.floor(next) : 0;
}
