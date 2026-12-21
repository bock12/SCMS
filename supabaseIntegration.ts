import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  DEFAULT_UNCONFIGURED_MESSAGE,
  createUnconfiguredSupabaseClient,
  detectAutomatedTestRuntime,
  resolveSupabaseConnectionConfig,
  shouldUseSupabaseMockMode,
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
 * SCMS uses live Supabase by default. An isolated mock adapter is available
 * to automated tests and to an explicitly opted-in Vite development session;
 * production browser builds never load the mock database.
 */
function readRuntimeEnv(): SupabaseEnvLike {
  const metaEnv = (import.meta as { env?: SupabaseEnvLike }).env;
  const procEnv = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
  return {
    VITE_SUPABASE_URL: metaEnv?.VITE_SUPABASE_URL ?? procEnv?.VITE_SUPABASE_URL,
    VITE_SUPABASE_PUBLISHABLE_KEY: metaEnv?.VITE_SUPABASE_PUBLISHABLE_KEY ?? procEnv?.VITE_SUPABASE_PUBLISHABLE_KEY,
    VITE_SUPABASE_ANON_KEY: metaEnv?.VITE_SUPABASE_ANON_KEY ?? procEnv?.VITE_SUPABASE_ANON_KEY,
    MODE: metaEnv?.MODE,
    DEV: metaEnv?.DEV
  };
}

const runtimeEnv = readRuntimeEnv();
const isAutomatedTestRuntime = detectAutomatedTestRuntime(runtimeEnv);
export const supabaseConnectionConfig: SupabaseConnectionConfig = resolveSupabaseConnectionConfig(
  runtimeEnv,
  { allowTestRuntimeMock: true, isTestRuntime: isAutomatedTestRuntime }
);

export const isSupabaseMockMode: boolean = shouldUseSupabaseMockMode(
  supabaseConnectionConfig,
  runtimeEnv,
  isAutomatedTestRuntime
);
export const databaseConnectionMode: DatabaseConnectionMode = isSupabaseMockMode
  ? 'mock'
  : supabaseConnectionConfig.isMockMode
    ? 'unconfigured'
    : supabaseConnectionConfig.mode;
export const isSupabaseConfigured: boolean = supabaseConnectionConfig.isConfigured;
export const isSupabaseUnconfigured: boolean =
  supabaseConnectionConfig.isUnconfigured || (supabaseConnectionConfig.isMockMode && !isSupabaseMockMode);

/** All modules share one live Supabase Auth session and database client in the browser. */
export const supabaseIntegrationEnabled: boolean = isSupabaseConfigured;
export const supabaseAuthEnabled: boolean = isSupabaseConfigured;
export const supabaseMemberIntegrationEnabled: boolean = isSupabaseConfigured;

if (supabaseConnectionConfig.issue === 'forbidden_secret_key') {
  console.error(supabaseConnectionConfig.issueMessage);
}

/** One shared real Supabase client for the entire application. */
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

const unavailableClient = createUnconfiguredSupabaseClient(
  supabaseConnectionConfig.issueMessage || DEFAULT_UNCONFIGURED_MESSAGE
);

export function requireSupabaseDataClient(): SupabaseClient {
  if (!supabaseDataClient) {
    throw new Error(supabaseConnectionConfig.issueMessage || DEFAULT_UNCONFIGURED_MESSAGE);
  }
  return supabaseDataClient;
}

/** Browser code never falls back to local/demo data; tests may inject isolated doubles. */
export function resolveDataClient<T>(fallbackClient: T): T {
  return (supabaseDataClient ?? (isSupabaseMockMode ? fallbackClient : unavailableClient)) as T;
}

export function resolveMemberDataClient<T>(fallbackClient: T): T {
  return (supabaseDataClient ?? (isSupabaseMockMode ? fallbackClient : unavailableClient)) as T;
}
