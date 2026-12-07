import { supabase } from './supabaseClient';
import { resolveMemberDataClient } from './supabaseIntegration';
import type {
  ChurchBranch,
  ChurchEvent,
  ChurchResource,
  District,
  MemberTransfer,
  Ministry,
  Profile,
  Stream
} from './types';

export type GovernanceScopeTier = 'super_admin' | 'district_admin' | 'branch_admin' | 'member';

export interface GovernanceRoleRow {
  id: string;
  name: string;
  is_active?: boolean;
}

export interface GovernancePermissionRow {
  id: string;
  key: string;
}

export interface GovernanceRolePermissionRow {
  role_id: string;
  permission_id: string;
}

export interface GovernanceAssignmentRow {
  id?: string;
  profile_id: string;
  role_id: string;
  scope_type: 'church' | 'district' | 'branch';
  branch_id: string | null;
  district_id: string | null;
  assigned_at?: string | null;
  expires_at?: string | null;
  is_active?: boolean;
}

export type GovernanceBranchLike = { id: string; district_id?: string | null };

export interface ResolveActorGovernanceScopeInput {
  profileId?: string | null;
  profileBranchId?: string | null;
  assignments: GovernanceAssignmentRow[];
  roles: GovernanceRoleRow[];
  permissions: GovernancePermissionRow[];
  rolePermissions: GovernanceRolePermissionRow[];
  branches: GovernanceBranchLike[];
  now?: Date;
}

export interface ActorGovernanceScope {
  profileId: string | null;
  profileBranchId: string | null;
  tier: GovernanceScopeTier;
  isSuperAdmin: boolean;
  hasChurchWideScope: boolean;
  authorizedDistrictIds: string[];
  authorizedBranchIds: string[];
  hasChurchAccess: (permissionKey?: string) => boolean;
  getDistrictIdsForPermission: (permissionKey?: string) => string[];
  getBranchIdsForPermission: (permissionKey?: string) => string[];
  canAccessDistrict: (districtId: string | null | undefined, permissionKey?: string) => boolean;
  canAccessBranch: (
    branchId: string | null | undefined,
    options?: { permissionKey?: string; allowChurchWide?: boolean }
  ) => boolean;
  filterDistricts: (districts: District[], permissionKey?: string) => District[];
  filterBranches: <T extends GovernanceBranchLike>(branches: T[], permissionKey?: string) => T[];
  filterByBranchScope: <T extends { branch_id?: string | null }>(
    items: T[],
    options?: { permissionKey?: string; includeChurchWideForNonSuper?: boolean }
  ) => T[];
  filterTransfers: (transfers: MemberTransfer[], permissionKey?: string) => MemberTransfer[];
  filterResources: (resources: ChurchResource[], permissionKey?: string) => ChurchResource[];
}

function isAssignmentActiveAt(assignment: GovernanceAssignmentRow, nowMs: number): boolean {
  if (assignment.is_active === false) return false;
  if (assignment.assigned_at) {
    const assignedMs = Date.parse(assignment.assigned_at);
    if (!Number.isNaN(assignedMs) && assignedMs > nowMs) return false;
  }
  if (assignment.expires_at) {
    const expiresMs = Date.parse(assignment.expires_at);
    if (!Number.isNaN(expiresMs) && expiresMs <= nowMs) return false;
  }
  return true;
}

function sortUnique(values: Iterable<string>): string[] {
  return Array.from(new Set(values)).sort((a, b) => a.localeCompare(b));
}

export function resolveActorGovernanceScope(input: ResolveActorGovernanceScopeInput): ActorGovernanceScope {
  const {
    profileId = null,
    profileBranchId = null,
    assignments,
    roles,
    permissions,
    rolePermissions,
    branches,
    now = new Date()
  } = input;

  const nowMs = now.getTime();
  const activeRolesById = new Map<string, GovernanceRoleRow>();
  for (const role of roles || []) {
    if (role && role.is_active !== false) {
      activeRolesById.set(role.id, role);
    }
  }

  const permissionKeyById = new Map<string, string>();
  for (const perm of permissions || []) {
    if (perm?.id && perm?.key) {
      permissionKeyById.set(perm.id, perm.key);
    }
  }

  const permissionsByRoleId = new Map<string, Set<string>>();
  for (const link of rolePermissions || []) {
    const key = permissionKeyById.get(link.permission_id);
    if (!key) continue;
    const set = permissionsByRoleId.get(link.role_id) || new Set<string>();
    set.add(key);
    permissionsByRoleId.set(link.role_id, set);
  }

  const activeAssignments = profileId
    ? (assignments || []).filter(
        a => a.profile_id === profileId && isAssignmentActiveAt(a, nowMs) && activeRolesById.has(a.role_id)
      )
    : [];

  const isSuperAdmin = activeAssignments.some(a => {
    const role = activeRolesById.get(a.role_id);
    return (
      a.scope_type === 'church' &&
      a.branch_id === null &&
      a.district_id === null &&
      role?.name === 'super_admin'
    );
  });

  const assignmentsForPermission = (permissionKey?: string): GovernanceAssignmentRow[] => {
    if (!permissionKey) return activeAssignments;
    return activeAssignments.filter(a => permissionsByRoleId.get(a.role_id)?.has(permissionKey));
  };

  const hasChurchAccess = (permissionKey?: string): boolean => {
    if (isSuperAdmin) return true;
    return assignmentsForPermission(permissionKey).some(a => a.scope_type === 'church');
  };

  const getDistrictIdsForPermission = (permissionKey?: string): string[] => {
    if (hasChurchAccess(permissionKey)) {
      return sortUnique(
        branches
          .map(b => b.district_id)
          .filter((id): id is string => Boolean(id))
      );
    }
    const matching = assignmentsForPermission(permissionKey);
    return sortUnique(
      matching
        .filter(a => a.scope_type === 'district' && Boolean(a.district_id))
        .map(a => a.district_id as string)
    );
  };

  const getBranchIdsForPermission = (permissionKey?: string): string[] => {
    if (hasChurchAccess(permissionKey)) {
      return sortUnique(branches.map(b => b.id));
    }
    const matching = assignmentsForPermission(permissionKey);
    const branchSet = new Set<string>();
    const districtSet = new Set<string>();

    for (const a of matching) {
      if (a.scope_type === 'branch' && a.branch_id) {
        branchSet.add(a.branch_id);
      } else if (a.scope_type === 'district' && a.district_id) {
        districtSet.add(a.district_id);
      }
    }

    for (const branch of branches) {
      if (branch.district_id && districtSet.has(branch.district_id)) {
        branchSet.add(branch.id);
      }
    }

    // When inspecting overall profile governance without a specific permission gate,
    // or when an actor holds an assignment on a profile without explicit branch ID,
    // include profileBranchId only if actor has NO district-only exclusions or matches profileBranchId
    if (!permissionKey && branchSet.size === 0 && profileBranchId) {
      branchSet.add(profileBranchId);
    }

    return sortUnique(branchSet);
  };

  const hasChurchWideScope = hasChurchAccess();
  const authorizedDistrictIds = getDistrictIdsForPermission();
  const authorizedBranchIds = getBranchIdsForPermission();

  let tier: GovernanceScopeTier = 'member';
  if (isSuperAdmin || hasChurchWideScope) {
    tier = 'super_admin';
  } else if (authorizedDistrictIds.length > 0) {
    tier = 'district_admin';
  } else if (activeAssignments.some(a => activeRolesById.get(a.role_id)?.name !== 'member') || authorizedBranchIds.length > 0) {
    tier = 'branch_admin';
  }

  const canAccessDistrict = (districtId: string | null | undefined, permissionKey?: string): boolean => {
    if (hasChurchAccess(permissionKey)) return true;
    if (!districtId) return false;
    return getDistrictIdsForPermission(permissionKey).includes(districtId);
  };

  const canAccessBranch = (
    branchId: string | null | undefined,
    options: { permissionKey?: string; allowChurchWide?: boolean } = {}
  ): boolean => {
    const { permissionKey, allowChurchWide = false } = options;
    if (hasChurchAccess(permissionKey)) return true;
    if (!branchId) return allowChurchWide;
    const allowed = new Set(getBranchIdsForPermission(permissionKey));
    if (allowed.size === 0 && profileBranchId && !permissionKey) {
      return branchId === profileBranchId;
    }
    return allowed.has(branchId);
  };

  const filterDistricts = (districts: District[], permissionKey?: string): District[] => {
    if (hasChurchAccess(permissionKey)) return districts;
    const allowed = new Set(getDistrictIdsForPermission(permissionKey));
    if (allowed.size === 0) return [];
    return districts.filter(d => allowed.has(d.id));
  };

  const filterBranches = <T extends GovernanceBranchLike>(list: T[], permissionKey?: string): T[] => {
    if (hasChurchAccess(permissionKey)) return list;
    const allowed = new Set(getBranchIdsForPermission(permissionKey));
    if (allowed.size === 0 && profileBranchId && !permissionKey) {
      return list.filter(b => b.id === profileBranchId);
    }
    if (allowed.size === 0) return [];
    return list.filter(b => allowed.has(b.id));
  };

  const filterByBranchScope = <T extends { branch_id?: string | null }>(
    items: T[],
    options: { permissionKey?: string; includeChurchWideForNonSuper?: boolean } = {}
  ): T[] => {
    const { permissionKey, includeChurchWideForNonSuper = false } = options;
    if (hasChurchAccess(permissionKey)) return items;
    return items.filter(item =>
      canAccessBranch(item.branch_id ?? null, {
        permissionKey,
        allowChurchWide: includeChurchWideForNonSuper
      })
    );
  };

  const filterTransfers = (transfers: MemberTransfer[], permissionKey = 'manage_member_transfers'): MemberTransfer[] => {
    if (hasChurchAccess(permissionKey)) return transfers;
    const allowedBranches = new Set(getBranchIdsForPermission(permissionKey));
    if (allowedBranches.size === 0) return [];
    return transfers.filter(t =>
      Boolean((t.from_branch_id && allowedBranches.has(t.from_branch_id)) || (t.to_branch_id && allowedBranches.has(t.to_branch_id)))
    );
  };

  const filterResources = (resources: ChurchResource[], permissionKey = 'manage_resources'): ChurchResource[] => {
    if (hasChurchAccess(permissionKey)) return resources;
    const allowedBranches = new Set(getBranchIdsForPermission(permissionKey));
    if (allowedBranches.size === 0) return [];
    return resources.filter(r => Boolean(r.branch_id && allowedBranches.has(r.branch_id)));
  };

  return {
    profileId,
    profileBranchId,
    tier,
    isSuperAdmin,
    hasChurchWideScope,
    authorizedDistrictIds,
    authorizedBranchIds,
    hasChurchAccess,
    getDistrictIdsForPermission,
    getBranchIdsForPermission,
    canAccessDistrict,
    canAccessBranch,
    filterDistricts,
    filterBranches,
    filterByBranchScope,
    filterTransfers,
    filterResources
  };
}

export async function loadActorGovernanceScope(
  profile?: Pick<Profile, 'id' | 'branch_id'> | null,
  preloadedBranches?: GovernanceBranchLike[]
): Promise<ActorGovernanceScope> {
  const client: any = resolveMemberDataClient(supabase);
  const profileId = profile?.id ?? null;

  const [assignmentsRes, rolesRes, permsRes, rolePermsRes, branchesRes] = await Promise.all([
    profileId
      ? client.from('profile_role_assignments').select('*').eq('profile_id', profileId)
      : Promise.resolve({ data: [] }),
    client.from('roles').select('id,name,is_active'),
    client.from('permissions').select('id,key'),
    client.from('role_permissions').select('role_id,permission_id'),
    preloadedBranches
      ? Promise.resolve({ data: preloadedBranches })
      : client.from('church_branches').select('*').order('name', { ascending: true })
  ]);

  return resolveActorGovernanceScope({
    profileId,
    profileBranchId: profile?.branch_id ?? null,
    assignments: (assignmentsRes.data || []) as GovernanceAssignmentRow[],
    roles: (rolesRes.data || []) as GovernanceRoleRow[],
    permissions: (permsRes.data || []) as GovernancePermissionRow[],
    rolePermissions: (rolePermsRes.data || []) as GovernanceRolePermissionRow[],
    branches: (branchesRes.data || []) as ChurchBranch[]
  });
}

export function filterEventsForActorScope(events: ChurchEvent[], scope: ActorGovernanceScope | null): ChurchEvent[] {
  if (!scope) return events;
  return scope.filterByBranchScope(events, { permissionKey: 'manage_events' });
}

export function filterMinistriesForActorScope(ministries: Ministry[], scope: ActorGovernanceScope | null): Ministry[] {
  if (!scope) return ministries;
  return scope.filterByBranchScope(ministries, { permissionKey: 'manage_ministries' });
}

export function filterStreamsForActorScope(streams: Stream[], scope: ActorGovernanceScope | null): Stream[] {
  if (!scope) return streams;
  return scope.filterByBranchScope(streams, { permissionKey: 'manage_streams' });
}
