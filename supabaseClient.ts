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

/** The mock adapter is loaded only by automated tests, never by browser runtime. */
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

/** Shared live Supabase client; unconfigured browser sessions fail closed. */
export const supabase: AppSupabaseClient = (
  supabaseDataClient ??
  mockModule?.mockSupabaseClient ??
  createUnconfiguredSupabaseClient(
    supabaseConnectionConfig.issueMessage || DEFAULT_UNCONFIGURED_MESSAGE
  )
) as AppSupabaseClient;

export const isConfigured: boolean = isSupabaseConfigured;

/** Legacy test compatibility; production audit writes use database-backed APIs. */
export function recordMockMemberAuditLog(params: MockMemberAuditParams): void {
  mockModule?.recordMockMemberAuditLog(params);
}

/** Legacy test compatibility; production church data is never stored in the browser. */
export function resetLocalDatabase(): void {
  mockModule?.resetLocalDatabase();
}
