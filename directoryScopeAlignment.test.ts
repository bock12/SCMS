import { beforeEach, describe, expect, test } from 'bun:test';
import type {
  AuthorizationPermission,
  AuthorizationRole,
  AuthorizationRoleAssignment,
  AuthorizationRolePermission
} from './permissionResolutionService';

const memoryStore = new Map<string, string>();
const memoryStorage = {
  getItem: (key: string) => memoryStore.get(key) ?? null,
  setItem: (key: string, value: string) => {
    memoryStore.set(key, String(value));
  },
  removeItem: (key: string) => {
    memoryStore.delete(key);
  },
  clear: () => {
    memoryStore.clear();
  }
};
Object.defineProperty(globalThis, 'localStorage', {
  value: memoryStorage,
  configurable: true
});

const { resolvePermissionDirectoryScope } = await import('./permissionResolutionService');

describe('resolvePermissionDirectoryScope', () => {
  const now = new Date('2026-12-18T12:00:00.000Z');
  const roles: AuthorizationRole[] = [
    { id: 'role-super', name: 'super_admin', is_active: true },
    { id: 'role-admin', name: 'admin', is_active: true },
    { id: 'role-district', name: 'district_admin', is_active: true },
    { id: 'role-pastor', name: 'pastor', is_active: true },
    { id: 'role-inactive', name: 'inactive_role', is_active: false }
  ];
  const permissions: AuthorizationPermission[] = [
    { id: 'perm-manage', key: 'manage_members' },
    { id: 'perm-view', key: 'view_members' }
  ];
  const rolePermissions: AuthorizationRolePermission[] = [
    { role_id: 'role-admin', permission_id: 'perm-manage' },
    { role_id: 'role-district', permission_id: 'perm-manage' },
    { role_id: 'role-pastor', permission_id: 'perm-manage' },
    { role_id: 'role-inactive', permission_id: 'perm-manage' }
  ];

  test('grants church-wide scope to church-scoped admin without super_admin', () => {
    const assignments: AuthorizationRoleAssignment[] = [
      {
        id: 'a-1',
        profile_id: 'p-1',
        role_id: 'role-admin',
        scope_type: 'church',
        branch_id: null,
        district_id: null,
        assigned_at: '2026-01-01T00:00:00.000Z',
        expires_at: null,
        is_active: true
      }
    ];
    expect(
      resolvePermissionDirectoryScope({
        profileId: 'p-1',
        permissionKeys: ['manage_members'],
        now,
        assignments,
        roles,
        permissions,
        rolePermissions
      })
    ).toEqual({
      hasChurchScope: true,
      districtIds: [],
      branchIds: []
    });
  });

  test('collects active district and branch scopes while ignoring expired, future, inactive, and malformed rows', () => {
    const assignments: AuthorizationRoleAssignment[] = [
      {
        id: 'a-dist-ok',
        profile_id: 'p-2',
        role_id: 'role-district',
        scope_type: 'district',
        branch_id: null,
        district_id: 'dist-1',
        assigned_at: '2026-01-01T00:00:00.000Z',
        expires_at: null,
        is_active: true
      },
      {
        id: 'a-branch-ok',
        profile_id: 'p-2',
        role_id: 'role-pastor',
        scope_type: 'branch',
        branch_id: 'branch-standalone',
        district_id: null,
        assigned_at: '2026-01-01T00:00:00.000Z',
        expires_at: '2027-01-01T00:00:00.000Z',
        is_active: true
      },
      {
        id: 'a-expired',
        profile_id: 'p-2',
        role_id: 'role-district',
        scope_type: 'district',
        branch_id: null,
        district_id: 'dist-expired',
        assigned_at: '2025-01-01T00:00:00.000Z',
        expires_at: '2026-12-01T00:00:00.000Z',
        is_active: true
      },
      {
        id: 'a-future',
        profile_id: 'p-2',
        role_id: 'role-district',
        scope_type: 'district',
        branch_id: null,
        district_id: 'dist-future',
        assigned_at: '2027-01-01T00:00:00.000Z',
        expires_at: null,
        is_active: true
      },
      {
        id: 'a-inactive-role',
        profile_id: 'p-2',
        role_id: 'role-inactive',
        scope_type: 'church',
        branch_id: null,
        district_id: null,
        assigned_at: '2026-01-01T00:00:00.000Z',
        expires_at: null,
        is_active: true
      },
      {
        id: 'a-malformed-church',
        profile_id: 'p-2',
        role_id: 'role-admin',
        scope_type: 'church',
        branch_id: 'branch-1',
        district_id: null,
        assigned_at: '2026-01-01T00:00:00.000Z',
        expires_at: null,
        is_active: true
      }
    ];
    expect(
      resolvePermissionDirectoryScope({
        profileId: 'p-2',
        permissionKeys: ['manage_members'],
        now,
        assignments,
        roles,
        permissions,
        rolePermissions
      })
    ).toEqual({
      hasChurchScope: false,
      districtIds: ['dist-1'],
      branchIds: ['branch-standalone']
    });
  });

  test('grants church-wide scope to church-scoped super_admin even without explicit link', () => {
    const assignments: AuthorizationRoleAssignment[] = [
      {
        id: 'a-super',
        profile_id: 'p-3',
        role_id: 'role-super',
        scope_type: 'church',
        branch_id: null,
        district_id: null,
        assigned_at: '2026-01-01T00:00:00.000Z',
        expires_at: null,
        is_active: true
      }
    ];
    expect(
      resolvePermissionDirectoryScope({
        profileId: 'p-3',
        permissionKeys: ['manage_members'],
        now,
        assignments,
        roles,
        permissions,
        rolePermissions: []
      })
    ).toEqual({
      hasChurchScope: true,
      districtIds: [],
      branchIds: []
    });
  });
});

describe('search_member_directory scope alignment (mock)', () => {
  beforeEach(() => {
    memoryStorage.clear();
  });

  test('allows church-wide admin and district_admin to filter across their real scope while keeping branch isolation and field masking intact', async () => {
    const { supabase } = await import('./supabaseClient');
    const { getMembersPage } = await import('./memberService');

    // Seed mock DB through an initial sign-in as super admin.
    await supabase.auth.signInWithPassword({
      email: 'admin@faithconnect.church',
      password: 'password123'
    });
    const dbKey = 'faithconnect_db_v2';
    const rawDb = memoryStorage.getItem(dbKey);
    expect(rawDb).not.toBeNull();
    const db = JSON.parse(rawDb!);

    const adminRole = db.roles.find((r: any) => r.name === 'admin');
    const districtAdminRole = db.roles.find((r: any) => r.name === 'district_admin');
    expect(adminRole).toBeDefined();
    expect(districtAdminRole).toBeDefined();

    // Add church-wide admin assignment to usr-church-admin-1? No, keep churchadmin branch-scoped
    // for MEM-05; create dedicated church-wide admin and district_admin profiles.
    const authUsersKey = 'faithconnect_auth_users_v2';
    const authUsers = JSON.parse(memoryStorage.getItem(authUsersKey) || '{}');
    authUsers['churchwide.admin@faithconnect.church'] = {
      id: 'auth-churchwide-admin',
      email: 'churchwide.admin@faithconnect.church',
      password: 'password123'
    };
    authUsers['district.admin@faithconnect.church'] = {
      id: 'auth-district-admin',
      email: 'district.admin@faithconnect.church',
      password: 'password123'
    };
    memoryStorage.setItem(authUsersKey, JSON.stringify(authUsers));

    db.church_branches.push({
      id: 'branch-standalone',
      name: 'Standalone Fellowship',
      code: 'STD-01',
      district_id: null,
      status: 'active',
      is_main_branch: false
    });

    db.profiles.push(
      {
        id: 'usr-standalone-member',
        auth_user_id: null,
        branch_id: 'branch-standalone',
        first_name: 'Solo',
        last_name: 'Standalone',
        email: 'solo.standalone@example.invalid',
        portal_access_status: 'not_invited',
        membership_status: 'active',
        record_status: 'active'
      },
      {
        id: 'usr-churchwide-admin',
        auth_user_id: 'auth-churchwide-admin',
        branch_id: 'branch-1',
        first_name: 'Wide',
        last_name: 'Admin',
        email: 'churchwide.admin@faithconnect.church',
        portal_access_status: 'active',
        membership_status: 'active',
        record_status: 'active'
      },
      {
        id: 'usr-district-admin-1',
        auth_user_id: 'auth-district-admin',
        // Homed in branch-3 (dist-2) while managing dist-1 to verify cross-district masking.
        branch_id: 'branch-3',
        first_name: 'District',
        last_name: 'Admin',
        email: 'district.admin@faithconnect.church',
        portal_access_status: 'active',
        membership_status: 'active',
        record_status: 'active'
      },
      {
        id: 'usr-dist1-b2-arch',
        auth_user_id: null,
        branch_id: 'branch-2',
        first_name: 'Archived',
        last_name: 'BranchTwo',
        email: 'archived.b2@example.invalid',
        portal_access_status: 'not_invited',
        membership_status: 'archived',
        record_status: 'archived',
        date_of_birth: '1990-05-05'
      },
      {
        id: 'usr-dist2-b3-peer',
        auth_user_id: null,
        branch_id: 'branch-3',
        first_name: 'Peer',
        last_name: 'DistTwo',
        email: 'peer.d2@example.invalid',
        portal_access_status: 'not_invited',
        membership_status: 'active',
        record_status: 'active',
        date_of_birth: '1991-06-06'
      },
      {
        id: 'usr-dist2-b3-arch',
        auth_user_id: null,
        branch_id: 'branch-3',
        first_name: 'Archived',
        last_name: 'DistTwo',
        email: 'archived.d2@example.invalid',
        portal_access_status: 'not_invited',
        membership_status: 'archived',
        record_status: 'archived',
        date_of_birth: '1992-07-07'
      }
    );

    db.profile_role_assignments.push(
      {
        id: 'pra-churchwide-admin',
        profile_id: 'usr-churchwide-admin',
        role_id: adminRole.id,
        scope_type: 'church',
        branch_id: null,
        district_id: null,
        assigned_at: '2026-01-01T00:00:00.000Z',
        expires_at: null,
        is_active: true
      },
      {
        id: 'pra-district-admin-1',
        profile_id: 'usr-district-admin-1',
        role_id: districtAdminRole.id,
        scope_type: 'district',
        branch_id: null,
        district_id: 'dist-1',
        assigned_at: '2026-01-01T00:00:00.000Z',
        expires_at: null,
        is_active: true
      }
    );
    memoryStorage.setItem(dbKey, JSON.stringify(db));

    // 1. Church-wide admin sees across districts, standalone, and archived records.
    await supabase.auth.signOut();
    const wideSignIn = await supabase.auth.signInWithPassword({
      email: 'churchwide.admin@faithconnect.church',
      password: 'password123'
    });
    expect(wideSignIn.error).toBeNull();

    const wideDist2 = await getMembersPage({ district_id: 'dist-2', limit: 100, offset: 0 });
    expect(wideDist2.items.some(m => m.branch_id === 'branch-3')).toBe(true);
    const wideStandalone = await getMembersPage({ standalone_only: true, limit: 100, offset: 0 });
    expect(wideStandalone.items.some(m => m.branch_id === 'branch-standalone')).toBe(true);
    const wideArch = await getMembersPage({ district_id: 'dist-2', show_archived: true, limit: 100, offset: 0 });
    expect(wideArch.items.some(m => m.id === 'usr-dist2-b3-arch')).toBe(true);

    // 2. District admin (dist-1, homed in branch-3 of dist-2) sees all dist-1 branches + dist-1 archived,
    //    never standalone or dist-2 archived, and dist-2 peer personal fields remain masked.
    await supabase.auth.signOut();
    const distSignIn = await supabase.auth.signInWithPassword({
      email: 'district.admin@faithconnect.church',
      password: 'password123'
    });
    expect(distSignIn.error).toBeNull();

    const dist1 = await getMembersPage({ district_id: 'dist-1', limit: 100, offset: 0 });
    expect(dist1.items.some(m => m.branch_id === 'branch-1')).toBe(true);
    expect(dist1.items.some(m => m.branch_id === 'branch-2')).toBe(true);

    const distArch = await getMembersPage({ show_archived: true, limit: 100, offset: 0 });
    expect(distArch.items.some(m => m.id === 'usr-dist1-b2-arch')).toBe(true);
    expect(distArch.items.some(m => m.id === 'usr-dist2-b3-arch')).toBe(false);

    const distStandalone = await getMembersPage({ standalone_only: true, limit: 100, offset: 0 });
    expect(distStandalone.totalCount).toBe(0);

    const dist2PeerPage = await getMembersPage({ search: 'DistTwo', district_id: 'dist-2', limit: 100, offset: 0 });
    const dist2Peer = dist2PeerPage.items.find(m => m.id === 'usr-dist2-b3-peer');
    expect(dist2Peer).toBeDefined();
    expect(dist2Peer?.date_of_birth ?? null).toBeNull();
  });
});
