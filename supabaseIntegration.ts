import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  DEFAULT_UNCONFIGURED_MESSAGE,
  createUnconfiguredSupabaseClient,
  resolveSupabaseConnectionConfig,
  type DatabaseConnectionMode,
  type SupabaseConfigIssue,
  type SupabaseConnectionConfig,
  type SupabaseEnvLike
} from './supabaseConfig';

export {
  DEFAULT_UNCONFIGURED_MESSAGE,
  createUnconfiguredSupabaseClient,
  resolveSupabaseConnectionConfig,
  type DatabaseConnectionMode,
  type SupabaseConfigIssue,
  type SupabaseConnectionConfig,
  type SupabaseEnvLike
};

/**
 * Single authoritative browser-side Supabase connection for SCMS.
 *
 * All modules (authentication, member directory, governance, events,
 * attendance, ministries, cells, welfare, broadcasting, public website CMS,
 * storage, and finance) share this exact client and Supabase Auth session.
 *
 * Only the public publishable (or legacy anon) key is accepted in the browser.
 * Authorization is enforced by Supabase Auth and PostgreSQL Row Level Security.
 */
function readRuntimeEnv(): SupabaseEnvLike {
  const metaEnv = (import.meta as { env?: SupabaseEnvLike }).env;
  if (metaEnv && typeof metaEnv === 'object') {
    return metaEnv;
  }
  const procEnv = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
  return {
    VITE_SUPABASE_URL: procEnv?.VITE_SUPABASE_URL,
    VITE_SUPABASE_PUBLISHABLE_KEY: procEnv?.VITE_SUPABASE_PUBLISHABLE_KEY,
    VITE_SUPABASE_ANON_KEY: procEnv?.VITE_SUPABASE_ANON_KEY,
    VITE_SUPABASE_INTEGRATION: procEnv?.VITE_SUPABASE_INTEGRATION,
    VITE_SUPABASE_MEMBER_INTEGRATION: procEnv?.VITE_SUPABASE_MEMBER_INTEGRATION,
    VITE_SUPABASE_AUTH: procEnv?.VITE_SUPABASE_AUTH,
    MODE: procEnv?.NODE_ENV
  };
}

export const supabaseConnectionConfig: SupabaseConnectionConfig = resolveSupabaseConnectionConfig(readRuntimeEnv());

export const databaseConnectionMode: DatabaseConnectionMode = supabaseConnectionConfig.mode;
export const isSupabaseConfigured: boolean = supabaseConnectionConfig.isConfigured;
export const isSupabaseMockMode: boolean = supabaseConnectionConfig.isMockMode;
export const isSupabaseUnconfigured: boolean = supabaseConnectionConfig.isUnconfigured;

/**
 * Unified feature flags retained for backward compatibility across existing
 * services. All modules switch onto Supabase together — never split across
 * competing `finance` / `member` / `auth` flags.
 */
export const supabaseIntegrationEnabled: boolean = isSupabaseConfigured;
export const supabaseAuthEnabled: boolean = isSupabaseConfigured;
export const supabaseMemberIntegrationEnabled: boolean = isSupabaseConfigured;

if (supabaseConnectionConfig.issue === 'forbidden_secret_key') {
  console.error(supabaseConnectionConfig.issueMessage);
}

/** One shared real Supabase client when valid credentials are configured. */
export const supabaseDataClient: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseConnectionConfig.url, supabaseConnectionConfig.publishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
        storageKey: 'scms_supabase_auth_v1'
      }
    })
  : null;

export function requireSupabaseDataClient(): SupabaseClient {
  if (!supabaseDataClient) {
    throw new Error(supabaseConnectionConfig.issueMessage || DEFAULT_UNCONFIGURED_MESSAGE);
  }
  return supabaseDataClient;
}

export function resolveDataClient<T>(fallbackClient: T): T {
  return (supabaseDataClient ?? fallbackClient) as T;
}

export function resolveMemberDataClient<T>(fallbackClient: T): T {
  return (supabaseDataClient ?? fallbackClient) as T;
}
