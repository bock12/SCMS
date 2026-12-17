import type { SupabaseClient } from '@supabase/supabase-js';
import {
  DEFAULT_UNCONFIGURED_MESSAGE,
  createUnconfiguredSupabaseClient,
  isSupabaseConfigured,
  isSupabaseMockMode,
  supabaseConnectionConfig,
  supabaseDataClient
} from './supabaseIntegration';

type MockMemberAuditParams = {
  actorProfileId?: string | null;
  action: string;
  entityId: string;
  branchId?: string | null;
  details: Record<string, any>;
};

type MockSupabaseModule = {
  mockSupabaseClient: any;
  recordMockMemberAuditLog: (params: MockMemberAuditParams) => void;
  resetLocalDatabase: () => void;
};

/**
 * The 11k-line in-browser mock adapter is loaded ONLY when mock mode is
 * explicitly requested (`VITE_SUPABASE_INTEGRATION=mock`) or inside automated
 * unit tests. Live Supabase sessions never import or execute mock data.
 */
const mockModule: MockSupabaseModule | null = isSupabaseMockMode
  ? ((await import('./supabaseMockClient')) as MockSupabaseModule)
  : null;

export type AppSupabaseClient = SupabaseClient & {
  auth: SupabaseClient['auth'] & {
    provisionPortalAccess?: (params: {
      profileId: string;
      email: string;
      firstName?: string;
      lastName?: string;
      primaryRole?: string;
      allowResend?: boolean;
      setupTokenExpiresAt?: string;
    }) => Promise<{ data: any; error: any }>;
    completePasswordSetup?: (params: {
      email: string;
      setupToken: string;
      newPassword: string;
    }) => Promise<{ data?: any; error: any }>;
    revokePortalAccess?: (profileId: string) => Promise<{ data?: any; error?: any } | void>;
  };
};

/**
 * Single shared database & auth client used across the entire application.
 * - `supabase` mode: real `@supabase/supabase-js` client from `supabaseIntegration.ts`.
 * - `mock` mode: isolated in-browser mock adapter (`supabaseMockClient.ts`).
 * - `unconfigured` mode: fail-closed stub returning `SUPABASE_NOT_CONFIGURED` errors.
 */
export const supabase: AppSupabaseClient = (
  isSupabaseConfigured && supabaseDataClient
    ? supabaseDataClient
    : mockModule
      ? mockModule.mockSupabaseClient
      : createUnconfiguredSupabaseClient(
          supabaseConnectionConfig.issueMessage || DEFAULT_UNCONFIGURED_MESSAGE
        )
) as AppSupabaseClient;

export const isConfigured: boolean = isSupabaseConfigured;

/** Writes a mock-only audit entry; strictly a no-op outside mock mode. */
export function recordMockMemberAuditLog(params: MockMemberAuditParams): void {
  if (!mockModule) return;
  mockModule.recordMockMemberAuditLog(params);
}

/** Resets browser-local mock data; strictly a no-op outside mock mode. */
export function resetLocalDatabase(): void {
  if (!mockModule) return;
  mockModule.resetLocalDatabase();
}
