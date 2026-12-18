import { supabase } from './supabaseClient';
import { resolveDataClient } from './supabaseIntegration';

export const PERMISSION_LABELS: Record<string, string> = {
  view_members: 'View members',
  manage_members: 'Manage members',
  manage_member_transfers: 'Manage member transfers',
  manage_roles: 'Manage roles',
  manage_branches: 'Manage branches',
  manage_ministries: 'Manage ministries',
  view_leader_console: 'Access ministry leader workspace',
  view_finances: 'View finances',
  manage_finances: 'Manage finances',
  approve_finances: 'Approve finances',
  manage_chart_of_accounts: 'Manage chart of accounts',
  manage_financial_periods: 'Open and close financial periods',
  submit_requisitions: 'Submit funding requisitions',
  approve_requisitions: 'Approve funding requisitions',
  post_journals: 'Post journals',
  manage_events: 'Manage events',
  submit_event_budgets: 'Submit event budgets and view own submissions',
  manage_attendance: 'Manage attendance',
  manage_welfare: 'Manage welfare',
  manage_notifications: 'Create and publish notifications',
  view_audit_logs: 'View audit logs',
  manage_resources: 'Manage resources',
  manage_surveys: 'Manage surveys',
  view_surveys: 'View eligible event surveys',
  manage_streams: 'Manage live streams',
  manage_stream_destinations: 'Manage broadcast destinations & credentials',
  approve_stream_stage: 'Approve interactive stage speakers',
  view_private_prayer_requests: 'View private pastoral prayer requests',
  view_events: 'View events',
  view_attendance: 'View attendance',
  view_resources: 'View resources',
  view_streams: 'View live streams',
  register_for_events: 'Register for events',
  send_stream_chat: 'Send stream chat messages'
};

export const ADMIN_CONSOLE_PERMISSION_KEYS = [
  'manage_roles',
  'manage_members',
  'manage_events',
  'manage_attendance',
  'manage_ministries',
  'manage_resources',
  'manage_surveys',
  'manage_streams',
  'manage_branches',
  'manage_notifications',
  'view_audit_logs'
] as const;

export const ADMIN_DASHBOARD_PERMISSION_KEYS = [
  ...ADMIN_CONSOLE_PERMISSION_KEYS,
  'manage_finances',
  'manage_welfare',
  'manage_member_transfers'
] as const;

export const HIGH_PRIVILEGE_GOVERNANCE_ROLES = [
  'super_admin',
  'admin',
  'district_admin'
] as const;

export const BRANCH_LEADERSHIP_ROLE_NAMES = [
  'pastor',
  'finance_officer',
  'leader',
  'worker'
] as const;

export function canManageTargetRoleByScope(
  actorHasChurchManageRoles: boolean,
  targetRoleName: string,
  actorIsSuperAdmin = false
): boolean {
  if (targetRoleName === 'super_admin') {
    return actorIsSuperAdmin;
  }
  if ((HIGH_PRIVILEGE_GOVERNANCE_ROLES as readonly string[]).includes(targetRoleName)) {
    return actorHasChurchManageRoles;
  }
  return true;
}

export const LEADER_CONSOLE_PERMISSION_KEYS = [
  'view_leader_console',
  'manage_ministries',
  'manage_events',
  'submit_requisitions'
] as const;

export const FINANCE_CONSOLE_PERMISSION_KEYS = [
  'view_finances',
  'manage_finances',
  'approve_finances',
  'approve_requisitions',
  'manage_welfare'
] as const;

export const MEMBER_ADMIN_PERMISSION_KEYS = [
  'manage_members',
  'manage_roles'
] as const;

export const DEPARTMENT_OVERSIGHT_PERMISSION_KEYS = [
  'manage_roles',
  'manage_members',
  'manage_ministries'
] as const;

export const FINANCE_APPROVAL_PERMISSION_KEYS = [
  'manage_finances',
  'approve_finances'
] as const;

export const FINANCE_ACTION_PERMISSION_KEYS = [
  'manage_finances',
  'approve_finances',
  'post_journals'
] as const;

export type AuthorizationScopeType = 'church' | 'district' | 'branch';

export interface AuthorizationRole {
  id: string;
  name?: string;
  is_active: boolean;
}

export interface AuthorizationPermission {
  id: string;
  key: string;
}

export interface AuthorizationRolePermission {
  role_id: string;
  permission_id: string;
}

export interface AuthorizationRoleAssignment {
  id: string;
  profile_id: string;
  role_id: string;
  scope_type: AuthorizationScopeType;
  branch_id: string | null;
  district_id: string | null;
  assigned_at: string;
  expires_at: string | null;
  is_active: boolean;
}

export interface AuthorizationBranch {
  id: string;
  district_id: string | null;
}

export interface PermissionResolutionInput {
  profileId: string;
  branchId?: string | null;
  now?: Date;
  assignments: AuthorizationRoleAssignment[];
  roles: AuthorizationRole[];
  permissions: AuthorizationPermission[];
  rolePermissions: AuthorizationRolePermission[];
  branches: AuthorizationBranch[];
}

export interface PermissionResolution {
  permissions: string[];
  assignmentIds: string[];
  isSuperAdmin?: boolean;
}

/**
 * Resolve permissions only from active database role assignments.
 * Legacy profiles.primary_role and browser-stored role definitions are deliberately
 * not consulted. A branch context is required for branch/district scoped grants.
 */
export function resolveEffectivePermissions(input: PermissionResolutionInput): PermissionResolution {
  const now = input.now ?? new Date();
  const nowMs = now.getTime();
  const activeRoleIds = new Set(
    input.roles.filter(role => role.is_active).map(role => role.id)
  );
  const activeAssignments = input.assignments.filter(assignment => {
    if (!assignment.is_active || assignment.profile_id !== input.profileId) return false;
    if (!activeRoleIds.has(assignment.role_id)) return false;

    const assignedAt = Date.parse(assignment.assigned_at);
    if (!Number.isFinite(assignedAt) || assignedAt > nowMs) return false;

    if (assignment.expires_at) {
      const expiresAt = Date.parse(assignment.expires_at);
      if (!Number.isFinite(expiresAt) || expiresAt <= nowMs) return false;
    }

    if (assignment.scope_type === 'church') {
      return assignment.branch_id === null && assignment.district_id === null;
    }

    if (!input.branchId) return false;
    const branch = input.branches.find(item => item.id === input.branchId);
    if (!branch) return false;

    if (assignment.scope_type === 'branch') {
      return assignment.branch_id === input.branchId && assignment.district_id === null;
    }

    return assignment.scope_type === 'district'
      && assignment.district_id !== null
      && assignment.district_id === branch.district_id
      && assignment.branch_id === null;
  });

  const permittedRoleIds = new Set(activeAssignments.map(item => item.role_id));
  const permittedPermissionIds = new Set(
    input.rolePermissions
      .filter(link => permittedRoleIds.has(link.role_id))
      .map(link => link.permission_id)
  );
  const permissionKeys = [...new Set(
    input.permissions
      .filter(permission => permittedPermissionIds.has(permission.id))
      .map(permission => permission.key)
  )].sort();

  const isSuperAdmin = activeAssignments.some(assignment => {
    if (
      assignment.scope_type !== 'church' ||
      assignment.branch_id !== null ||
      assignment.district_id !== null
    ) {
      return false;
    }
    const role = input.roles.find(item => item.id === assignment.role_id && item.is_active);
    return role?.name === 'super_admin';
  });

  return {
    permissions: permissionKeys,
    assignmentIds: activeAssignments.map(item => item.id),
    isSuperAdmin
  };
}

/**
 * Load the authoritative authorization rows for one signed-in church profile.
 * This is a UI convenience only: PostgreSQL RLS and permission-checked functions
 * remain the security boundary for all protected reads and mutations.
 */
export async function loadPermissionResolution(
  profileId: string,
  branchId?: string | null,
  now: Date = new Date()
): Promise<PermissionResolution> {
  if (!profileId) return { permissions: [], assignmentIds: [] };

  const client = resolveDataClient(supabase);
  const [assignmentsResult, rolesResult, permissionsResult, linksResult, branchesResult] = await Promise.all([
    client.from('profile_role_assignments').select('*').eq('profile_id', profileId).eq('is_active', true),
    client.from('roles').select('id,name,is_active').eq('is_active', true),
    client.from('permissions').select('id,key'),
    client.from('role_permissions').select('role_id,permission_id'),
    branchId
      ? client.from('church_branches').select('id,district_id').eq('id', branchId)
      : Promise.resolve({ data: [], error: null })
  ]);

  const errors = [
    assignmentsResult.error,
    rolesResult.error,
    permissionsResult.error,
    linksResult.error,
    branchesResult.error
  ].filter(Boolean);
  if (errors.length) {
    throw new Error(errors.map(error => error?.message || 'Authorization data could not be loaded.').join('; '));
  }

  return resolveEffectivePermissions({
    profileId,
    branchId,
    now,
    assignments: (assignmentsResult.data || []) as AuthorizationRoleAssignment[],
    roles: (rolesResult.data || []) as AuthorizationRole[],
    permissions: (permissionsResult.data || []) as AuthorizationPermission[],
    rolePermissions: (linksResult.data || []) as AuthorizationRolePermission[],
    branches: (branchesResult.data || []) as AuthorizationBranch[]
  });
}

export function hasEffectivePermission(
  resolution: PermissionResolution | null | undefined,
  permissionKey: string
): boolean {
  return Boolean(resolution?.permissions.includes(permissionKey));
}

export function hasAnyEffectivePermission(
  resolution: PermissionResolution | null | undefined,
  permissionKeys: readonly string[]
): boolean {
  return permissionKeys.some(permissionKey => hasEffectivePermission(resolution, permissionKey));
}

export interface PermissionDirectoryScope {
  hasChurchScope: boolean;
  districtIds: string[];
  branchIds: string[];
}

export function resolvePermissionDirectoryScope(input: {
  profileId: string;
  permissionKeys: readonly string[];
  isSuperAdmin?: boolean;
  now?: Date;
  assignments: AuthorizationRoleAssignment[];
  roles: AuthorizationRole[];
  permissions: AuthorizationPermission[];
  rolePermissions: AuthorizationRolePermission[];
}): PermissionDirectoryScope {
  const isSuperAdmin = Boolean(input.isSuperAdmin);
  if (!input.profileId) {
    return { hasChurchScope: isSuperAdmin, districtIds: [], branchIds: [] };
  }

  const nowMs = (input.now ?? new Date()).getTime();
  const targetPermissionIds = new Set(
    input.permissions
      .filter(permission => input.permissionKeys.includes(permission.key))
      .map(permission => permission.id)
  );
  const matchingRoleIds = new Set(
    input.rolePermissions
      .filter(link => targetPermissionIds.has(link.permission_id))
      .map(link => link.role_id)
  );
  const activeRolesById = new Map(
    input.roles.filter(role => role.is_active).map(role => [role.id, role])
  );

  let hasChurchScope = isSuperAdmin;
  const districtIds = new Set<string>();
  const branchIds = new Set<string>();

  for (const assignment of input.assignments) {
    if (!assignment.is_active || assignment.profile_id !== input.profileId) continue;
    const role = activeRolesById.get(assignment.role_id);
    if (!role) continue;

    const assignedAt = Date.parse(assignment.assigned_at);
    if (!Number.isFinite(assignedAt) || assignedAt > nowMs) continue;
    if (assignment.expires_at) {
      const expiresAt = Date.parse(assignment.expires_at);
      if (!Number.isFinite(expiresAt) || expiresAt <= nowMs) continue;
    }

    const grantsSuperAdmin =
      role.name === 'super_admin' &&
      assignment.scope_type === 'church' &&
      assignment.branch_id === null &&
      assignment.district_id === null;
    if (grantsSuperAdmin) {
      hasChurchScope = true;
      continue;
    }

    if (!matchingRoleIds.has(assignment.role_id)) continue;

    if (
      assignment.scope_type === 'church' &&
      assignment.branch_id === null &&
      assignment.district_id === null
    ) {
      hasChurchScope = true;
    } else if (
      assignment.scope_type === 'district' &&
      assignment.district_id !== null &&
      assignment.branch_id === null
    ) {
      districtIds.add(assignment.district_id);
    } else if (
      assignment.scope_type === 'branch' &&
      assignment.branch_id !== null &&
      assignment.district_id === null
    ) {
      branchIds.add(assignment.branch_id);
    }
  }

  return {
    hasChurchScope,
    districtIds: [...districtIds].sort(),
    branchIds: [...branchIds].sort()
  };
}

export async function loadPermissionDirectoryScope(
  profileId: string,
  permissionKeys: readonly string[],
  isSuperAdmin = false,
  now: Date = new Date()
): Promise<PermissionDirectoryScope> {
  if (!profileId) {
    return { hasChurchScope: isSuperAdmin, districtIds: [], branchIds: [] };
  }

  const client = resolveDataClient(supabase);
  const [assignmentsResult, rolesResult, permissionsResult, linksResult] = await Promise.all([
    client.from('profile_role_assignments').select('*').eq('profile_id', profileId).eq('is_active', true),
    client.from('roles').select('id,name,is_active').eq('is_active', true),
    client.from('permissions').select('id,key'),
    client.from('role_permissions').select('role_id,permission_id')
  ]);

  const errors = [
    assignmentsResult.error,
    rolesResult.error,
    permissionsResult.error,
    linksResult.error
  ].filter(Boolean);
  if (errors.length) {
    throw new Error(errors.map(error => error?.message || 'Directory scope could not be loaded.').join('; '));
  }

  return resolvePermissionDirectoryScope({
    profileId,
    permissionKeys,
    isSuperAdmin,
    now,
    assignments: (assignmentsResult.data || []) as AuthorizationRoleAssignment[],
    roles: (rolesResult.data || []) as AuthorizationRole[],
    permissions: (permissionsResult.data || []) as AuthorizationPermission[],
    rolePermissions: (linksResult.data || []) as AuthorizationRolePermission[]
  });
}

export interface ScopedDirectoryProfile {
  id: string;
  first_name?: string | null;
  last_name?: string | null;
  status?: string | null;
}

export interface ApproverProfileSummary {
  id: string;
  name: string;
}

export interface ScopedApproverDirectory {
  available: boolean;
  approve_finances: ApproverProfileSummary[];
  approve_requisitions: ApproverProfileSummary[];
}

export function resolveScopedApproverDirectory(input: {
  scopeType: AuthorizationScopeType;
  scopeId: string | null;
  now?: Date;
  profiles: ScopedDirectoryProfile[];
  assignments: AuthorizationRoleAssignment[];
  roles: AuthorizationRole[];
  permissions: AuthorizationPermission[];
  rolePermissions: AuthorizationRolePermission[];
  branches: AuthorizationBranch[];
}): ScopedApproverDirectory {
  const now = input.now ?? new Date();
  const activeProfiles = input.profiles.filter(
    profile => profile.status !== 'suspended' && profile.status !== 'archived'
  );
  const approveFinances: ApproverProfileSummary[] = [];
  const approveRequisitions: ApproverProfileSummary[] = [];

  for (const profile of activeProfiles) {
    let permissionKeys: string[] = [];
    if (input.scopeType === 'branch') {
      permissionKeys = resolveEffectivePermissions({
        profileId: profile.id,
        branchId: input.scopeId,
        now,
        assignments: input.assignments,
        roles: input.roles,
        permissions: input.permissions,
        rolePermissions: input.rolePermissions,
        branches: input.branches
      }).permissions;
    } else if (input.scopeType === 'church') {
      permissionKeys = resolveEffectivePermissions({
        profileId: profile.id,
        branchId: null,
        now,
        assignments: input.assignments,
        roles: input.roles,
        permissions: input.permissions,
        rolePermissions: input.rolePermissions,
        branches: input.branches
      }).permissions;
    } else {
      const nowMs = now.getTime();
      const activeRoleIds = new Set(input.roles.filter(role => role.is_active).map(role => role.id));
      const matchingAssignments = input.assignments.filter(assignment => {
        if (!assignment.is_active || assignment.profile_id !== profile.id) return false;
        if (!activeRoleIds.has(assignment.role_id)) return false;
        const assignedAt = Date.parse(assignment.assigned_at);
        if (!Number.isFinite(assignedAt) || assignedAt > nowMs) return false;
        if (assignment.expires_at) {
          const expiresAt = Date.parse(assignment.expires_at);
          if (!Number.isFinite(expiresAt) || expiresAt <= nowMs) return false;
        }
        if (assignment.scope_type === 'church') {
          return assignment.branch_id === null && assignment.district_id === null;
        }
        return (
          assignment.scope_type === 'district' &&
          assignment.district_id === input.scopeId &&
          assignment.branch_id === null
        );
      });
      const permittedRoleIds = new Set(matchingAssignments.map(item => item.role_id));
      const permittedPermissionIds = new Set(
        input.rolePermissions
          .filter(link => permittedRoleIds.has(link.role_id))
          .map(link => link.permission_id)
      );
      permissionKeys = input.permissions
        .filter(permission => permittedPermissionIds.has(permission.id))
        .map(permission => permission.key);
    }

    const displayName =
      `${profile.first_name || ''} ${profile.last_name || ''}`.trim() || `Profile ${profile.id.slice(0, 6)}`;
    if (permissionKeys.includes('approve_finances')) {
      approveFinances.push({ id: profile.id, name: displayName });
    }
    if (permissionKeys.includes('approve_requisitions')) {
      approveRequisitions.push({ id: profile.id, name: displayName });
    }
  }

  return {
    available: true,
    approve_finances: approveFinances,
    approve_requisitions: approveRequisitions
  };
}

export async function loadScopedApproverDirectory(
  scopeType: AuthorizationScopeType,
  scopeId: string | null
): Promise<ScopedApproverDirectory> {
  try {
    const client = resolveDataClient(supabase);
    const [profilesRes, assignmentsRes, rolesRes, permissionsRes, linksRes, branchesRes] =
      await Promise.all([
        client.from('profiles').select('id,first_name,last_name,status'),
        client.from('profile_role_assignments').select('*').eq('is_active', true),
        client.from('roles').select('id,is_active').eq('is_active', true),
        client.from('permissions').select('id,key'),
        client.from('role_permissions').select('role_id,permission_id'),
        client.from('church_branches').select('id,district_id')
      ]);

    if (
      profilesRes.error ||
      assignmentsRes.error ||
      rolesRes.error ||
      permissionsRes.error ||
      linksRes.error ||
      branchesRes.error
    ) {
      return { available: false, approve_finances: [], approve_requisitions: [] };
    }

    return resolveScopedApproverDirectory({
      scopeType,
      scopeId,
      profiles: (profilesRes.data || []) as ScopedDirectoryProfile[],
      assignments: (assignmentsRes.data || []) as AuthorizationRoleAssignment[],
      roles: (rolesRes.data || []) as AuthorizationRole[],
      permissions: (permissionsRes.data || []) as AuthorizationPermission[],
      rolePermissions: (linksRes.data || []) as AuthorizationRolePermission[],
      branches: (branchesRes.data || []) as AuthorizationBranch[]
    });
  } catch {
    return { available: false, approve_finances: [], approve_requisitions: [] };
  }
}

