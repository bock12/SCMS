import type { ConsoleKey } from './HeaderControls';
import { supabase } from './supabaseClient';
import { resolveMemberDataClient } from './supabaseIntegration';

export interface HeaderSubtleOptions {
  churchSubtleTitle?: string | null;
  branchName?: string | null;
  activeConsole?: ConsoleKey;
  inPortal?: boolean;
  isAuthenticated?: boolean;
  isSuperAdmin?: boolean | null;
  fallback?: string;
}

/**
 * Resolves the subtitle ("subtle") displayed under the main brand title in portal headers.
 * - Member Portal always displays the signed-in user's assigned branch name when available.
 * - Branch admins and all non-super-admin users always display their assigned branch name.
 * - Church-wide Super Admins retain the configured church-wide subtle title in Admin/Finance/Leader consoles and public pages.
 */
export function resolveHeaderSubtle({
  churchSubtleTitle,
  branchName,
  activeConsole = 'member',
  inPortal = true,
  isAuthenticated = false,
  isSuperAdmin = null,
  fallback = 'Grace Cathedral'
}: HeaderSubtleOptions): string {
  const churchFallback = churchSubtleTitle?.trim() || fallback;
  const resolvedBranchName = branchName?.trim() || '';

  if (!isAuthenticated || !resolvedBranchName) {
    return churchFallback;
  }

  if (inPortal && activeConsole === 'member') {
    return resolvedBranchName;
  }

  if (isSuperAdmin === false) {
    return resolvedBranchName;
  }

  return churchFallback;
}

export async function loadBranchNameById(branchId?: string | null): Promise<string | null> {
  const normalizedId = typeof branchId === 'string' ? branchId.trim() : '';
  if (!normalizedId) return null;

  const client = resolveMemberDataClient(supabase);
  const { data, error } = await client
    .from('church_branches')
    .select('id, name')
    .eq('id', normalizedId)
    .maybeSingle();

  if (error || !data?.name) return null;
  return String(data.name).trim() || null;
}
