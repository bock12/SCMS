import { beforeEach, describe, expect, test } from 'bun:test';
import {
  ADMIN_CONSOLE_PERMISSION_KEYS,
  ADMIN_DASHBOARD_PERMISSION_KEYS,
  FINANCE_CONSOLE_PERMISSION_KEYS,
  hasAnyEffectivePermission,
  resolveEffectivePermissions
} from './permissionResolutionService';
import {
  deleteDraftNotification,
  listManageableNotifications,
  saveNotification
} from './notificationsAdminService';

const values = new Map<string, string>();
const memoryStorage = {
  getItem(key: string) { return values.get(key) ?? null; },
  setItem(key: string, value: string) { values.set(key, String(value)); },
  removeItem(key: string) { values.delete(key); },
  clear() { values.clear(); },
  key(index: number) { return [...values.keys()][index] ?? null; },
  get length() { return values.size; }
};

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: memoryStorage
});

const { supabase } = await import('./supabaseClient');

beforeEach(() => {
  memoryStorage.clear();
});

async function signInWithRole(
  roleId: string,
  scopeType: 'church' | 'district' | 'branch',
  branchId: string | null = null,
  districtId: string | null = null
) {
  await supabase.from('profile_role_assignments').delete().eq('profile_id', 'usr-admin-1');
  const { error } = await supabase.from('profile_role_assignments').insert({
    id: `test-role-${roleId}-${scopeType}`,
    profile_id: 'usr-admin-1',
    role_id: roleId,
    scope_type: scopeType,
    branch_id: branchId,
    district_id: districtId,
    assigned_at: '2026-01-01T00:00:00.000Z',
    expires_at: null,
    is_active: true
  });
  expect(error).toBeNull();
  const signIn = await supabase.auth.signInWithPassword({
    email: 'admin@faithconnect.church',
    password: 'password123'
  });
  expect(signIn.error).toBeNull();
}

describe('communications_officer and welfare_officer enablement', () => {
  test('manage_notifications unlocks Admin Console while manage_welfare unlocks Finance Console and Admin Dashboard route', () => {
    expect(ADMIN_CONSOLE_PERMISSION_KEYS).toContain('manage_notifications');
    expect(ADMIN_CONSOLE_PERMISSION_KEYS).not.toContain('manage_welfare');
    expect(ADMIN_DASHBOARD_PERMISSION_KEYS).toContain('manage_welfare');
    expect(FINANCE_CONSOLE_PERMISSION_KEYS).toContain('manage_welfare');
    expect(hasAnyEffectivePermission({ permissions: ['manage_welfare'], assignmentIds: ['a1'] }, ADMIN_DASHBOARD_PERMISSION_KEYS)).toBe(true);
    expect(hasAnyEffectivePermission({ permissions: ['manage_notifications'], assignmentIds: ['a2'] }, ADMIN_CONSOLE_PERMISSION_KEYS)).toBe(true);
  });

  test('welfare_officer receives manage_welfare and view_members without manage_members', async () => {
    await signInWithRole('mock-role-welfare-officer', 'branch', 'branch-1');
    const [assignments, roles, permissions, rolePermissions, branches] = await Promise.all([
      supabase.from('profile_role_assignments').select('*').eq('profile_id', 'usr-admin-1'),
      supabase.from('roles').select('id,name,is_active'),
      supabase.from('permissions').select('id,key'),
      supabase.from('role_permissions').select('role_id,permission_id'),
      supabase.from('church_branches').select('id,district_id')
    ]);
    const resolution = resolveEffectivePermissions({
      profileId: 'usr-admin-1',
      branchId: 'branch-1',
      assignments: assignments.data || [],
      roles: roles.data || [],
      permissions: permissions.data || [],
      rolePermissions: rolePermissions.data || [],
      branches: branches.data || []
    });
    expect(resolution.permissions).toContain('manage_welfare');
    expect(resolution.permissions).toContain('view_members');
    expect(resolution.permissions).not.toContain('manage_members');
  });

  test('branch-scoped communications_officer manages own-branch announcements and logs audits', async () => {
    await signInWithRole('mock-role-communications-officer', 'branch', 'branch-1');

    // Direct writes are blocked.
    const directInsert = await supabase.from('notifications').insert({
      title: 'Bypass',
      message: 'Blocked',
      branch_id: 'branch-1',
      status: 'draft'
    });
    expect(directInsert.error?.code).toBe('42501');

    // Cannot create church-wide or other-branch notices.
    await expect(saveNotification({
      branchId: null,
      title: 'Church-wide',
      message: 'Denied',
      notificationType: 'announcement',
      status: 'draft'
    })).rejects.toThrow(/permission/i);

    await expect(saveNotification({
      branchId: 'branch-2',
      title: 'Branch 2',
      message: 'Denied',
      notificationType: 'announcement',
      status: 'draft'
    })).rejects.toThrow(/permission/i);

    // Draft -> Publish -> Archive lifecycle on own branch.
    const draft = await saveNotification({
      branchId: 'branch-1',
      title: 'Midweek Prayer Reminder',
      message: 'Starts at 6:30 PM.',
      notificationType: 'reminder',
      status: 'draft'
    });
    expect(draft.status).toBe('draft');
    expect(draft.published_at).toBeNull();

    const list = await listManageableNotifications();
    expect(list.some(item => item.id === draft.id)).toBe(true);

    const published = await saveNotification({
      id: draft.id,
      branchId: 'branch-1',
      title: 'Midweek Prayer Reminder',
      message: 'Starts at 6:30 PM.',
      notificationType: 'reminder',
      status: 'published'
    });
    expect(published.status).toBe('published');
    expect(Boolean(published.published_at)).toBe(true);

    // Published cannot revert to draft or be deleted.
    await expect(saveNotification({
      id: published.id,
      branchId: 'branch-1',
      title: published.title,
      message: published.message,
      notificationType: published.notification_type,
      status: 'draft'
    })).rejects.toThrow(/reverted/i);

    await expect(deleteDraftNotification(published.id)).rejects.toThrow(/only draft/i);

    const archived = await saveNotification({
      id: published.id,
      branchId: 'branch-1',
      title: published.title,
      message: published.message,
      notificationType: published.notification_type,
      status: 'archived'
    });
    expect(archived.status).toBe('archived');

    // Draft delete works.
    const tempDraft = await saveNotification({
      branchId: 'branch-1',
      title: 'Temp',
      message: 'Delete me',
      notificationType: 'announcement',
      status: 'draft'
    });
    expect(await deleteDraftNotification(tempDraft.id)).toBe(true);

    const auditLogs = await supabase
      .from('audit_logs')
      .select('action')
      .eq('entity_type', 'notification');
    const actions = (auditLogs.data || []).map((row: any) => row.action);
    expect(actions).toContain('notification.created');
    expect(actions).toContain('notification.published');
    expect(actions).toContain('notification.archived');
    expect(actions).toContain('notification.deleted');
  });

  test('members cannot view unpublished drafts or create announcements', async () => {
    await signInWithRole('mock-role-communications-officer', 'church');
    const draft = await saveNotification({
      branchId: 'branch-1',
      title: 'Internal Draft',
      message: 'Not ready yet',
      notificationType: 'announcement',
      status: 'draft'
    });
    const pub = await saveNotification({
      branchId: 'branch-1',
      title: 'Public Branch Notice',
      message: 'Everyone in branch 1 can see this.',
      notificationType: 'announcement',
      status: 'published'
    });

    await signInWithRole('mock-role-member', 'branch', 'branch-1');
    const visible = await listManageableNotifications();
    expect(visible.some(item => item.id === draft.id)).toBe(false);
    expect(visible.some(item => item.id === pub.id)).toBe(true);

    await expect(saveNotification({
      branchId: 'branch-1',
      title: 'Unauthorized',
      message: 'Nope',
      notificationType: 'announcement',
      status: 'published'
    })).rejects.toThrow(/permission/i);
  });
});
