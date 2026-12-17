import type { SupabaseClient } from '@supabase/supabase-js';
import {
  DEFAULT_UNCONFIGURED_MESSAGE,
  createUnconfiguredSupabaseClient,
  isSupabaseConfigured,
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

/** Shared live Supabase client. Missing credentials fail closed. */
export const supabase: AppSupabaseClient = (
  supabaseDataClient ??
  createUnconfiguredSupabaseClient(
    supabaseConnectionConfig.issueMessage || DEFAULT_UNCONFIGURED_MESSAGE
  )
) as AppSupabaseClient;

export const isConfigured: boolean = isSupabaseConfigured;

/** Legacy call-site compatibility: mock-only audit writes are no longer supported. */
export function recordMockMemberAuditLog(_params: MockMemberAuditParams): void {
  // Intentionally empty. All audit writes must use the database-backed audit API.
}

/** Legacy call-site compatibility: browser-local database resets are not supported. */
export function resetLocalDatabase(): void {
  // Intentionally empty. SCMS data is stored only in Supabase.
}
