import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from './supabaseClient';
import {
  isSupabaseConfigured,
  isSupabaseMockMode
} from './supabaseIntegration';

/**
 * Finance shares the exact same Supabase connection and Auth session as every
 * other SCMS module. When Supabase is unconfigured, the underlying client fails
 * closed instead of serving mock data.
 */
export const isFinanceSupabaseConfigured: boolean = isSupabaseConfigured;
export const isFinanceSupabaseMockMode: boolean = isSupabaseMockMode;
export const financeSupabase: SupabaseClient = supabase as unknown as SupabaseClient;
