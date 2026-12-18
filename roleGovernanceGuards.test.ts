import { beforeEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import { PERMISSION_LABELS } from './permissionResolutionService';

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

async function signInAs(
  profileId: string,
  roleId: string,
  scopeType: 'church' | 'district' | 'branch' = 'church',
  branchId: string | null = null,
  districtId: string | null = null
) {
  await supabase.from('profile_role_assignments').delete().eq('profile_id', profileId);
  const { error } = await supabase.from('profile_role_assignments').insert({
    id: `actor-${profileId}-${roleId}`,
    profile_id: profileId,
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

describe('role & permission governance hardening', () => {
  test('every database permission key has a human-readable label in PERMISSION_LABELS', () => {
    const sql = fs.readFileSync('supabase/baseline/full_schema_install.sql', 'utf8');
    const keys = new Set<string>();
    for (const match of sql.matchAll(/insert into public\.permissions[\s\S]{0,8000}?;/gi)) {
      for (const keyMatch of match[0].matchAll(/\(\s*'([a-z0-9_]+)'\s*,\s*'[^']+'/g)) {
        keys.add(keyMatch[1]);
      }
    }
    expect(keys.size).toBeGreaterThanOrEqual(34);
    const missing = [...keys].filter(key => !PERMISSION_LABELS[key]);
    expect(missing).toEqual([]);
  });

  test('blocks administrators from assigning, updating, deactivating, or deleting their own role assignments', async () => {
    await signInAs('usr-admin-1', 'mock-role-super-admin', 'church');

    const selfAssign = await supabase.rpc('assign_profile_role', {
      p_profile_id: 'usr-admin-1',
      p_role_id: 'mock-role-leader',
      p_scope_type: 'branch',
      p_branch_id: 'branch-1',
      p_district_id: null
    });
    expect(selfAssign.error?.code).toBe('42501');

    const selfUpdate = await supabase.rpc('update_profile_role_assignment', {
      p_assignment_id: 'actor-usr-admin-1-mock-role-super-admin',
      p_role_id: 'mock-role-admin',
      p_scope_type: 'church',
      p_branch_id: null,
      p_district_id: null
    });
    expect(selfUpdate.error?.code).toBe('42501');

    const selfDeactivate = await supabase.rpc('deactivate_profile_role_assignment', {
      p_assignment_id: 'actor-usr-admin-1-mock-role-super-admin'
    });
    expect(selfDeactivate.error?.code).toBe('42501');

    const selfDelete = await supabase.rpc('delete_profile_role_assignment', {
      p_assignment_id: 'actor-usr-admin-1-mock-role-super-admin'
    });
    expect(selfDelete.error?.code).toBe('42501');
  });

  test('prevents reactivating duplicate active assignments and logs full role assignment lifecycle', async () => {
    await signInAs('usr-admin-1', 'mock-role-super-admin', 'church');

    const created = await supabase.rpc('assign_profile_role', {
      p_profile_id: 'usr-pastor-1',
      p_role_id: 'mock-role-worker',
      p_scope_type: 'branch',
      p_branch_id: 'branch-1',
      p_district_id: null
    });
    expect(created.error).toBeNull();
    const assignmentId = created.data.id;

    // Duplicate inactive row for the same (profile, role, scope, branch).
    await supabase.from('profile_role_assignments').insert({
      id: 'dup-inactive-worker',
      profile_id: 'usr-pastor-1',
      role_id: 'mock-role-worker',
      scope_type: 'branch',
      branch_id: 'branch-1',
      district_id: null,
      assigned_at: '2026-01-01T00:00:00.000Z',
      expires_at: null,
      is_active: false
    });

    const dupReactivate = await supabase.rpc('reactivate_profile_role_assignment', {
      p_assignment_id: 'dup-inactive-worker'
    });
    expect(dupReactivate.error?.code).toBe('23505');

    expect((await supabase.rpc('deactivate_profile_role_assignment', { p_assignment_id: assignmentId })).data).toBe(true);
    expect((await supabase.rpc('reactivate_profile_role_assignment', { p_assignment_id: assignmentId })).error).toBeNull();
    expect((await supabase.rpc('update_profile_role_assignment', {
      p_assignment_id: assignmentId,
      p_role_id: 'mock-role-leader',
      p_scope_type: 'branch',
      p_branch_id: 'branch-1',
      p_district_id: null
    })).error).toBeNull();
    expect((await supabase.rpc('delete_profile_role_assignment', { p_assignment_id: assignmentId })).data).toBe(true);

    const logsRes = await supabase
      .from('audit_logs')
      .select('action,entity_type,entity_id,details')
      .eq('entity_type', 'profile_role_assignment')
      .eq('entity_id', assignmentId);
    expect(logsRes.error).toBeNull();
    const actions = (logsRes.data || []).map((row: any) => row.action);
    expect(actions).toEqual([
      'role_assignment.created',
      'role_assignment.deactivated',
      'role_assignment.reactivated',
      'role_assignment.updated',
      'role_assignment.deleted'
    ]);
  });

  test('writes one summary audit log for role permission changes and skips no-op saves', async () => {
    await signInAs('usr-admin-1', 'mock-role-super-admin', 'church');

    const { data: currentLinks } = await supabase
      .from('role_permissions')
      .select('permission_id')
      .eq('role_id', 'mock-role-member');
    const currentIds = (currentLinks || []).map((link: any) => link.permission_id);
    const { data: viewEventsPerm } = await supabase
      .from('permissions')
      .select('id')
      .eq('key', 'view_events')
      .single();
    const nextIds = currentIds.filter((id: string) => id !== viewEventsPerm.id);

    const first = await supabase.rpc('update_role_permissions', {
      p_role_id: 'mock-role-member',
      p_permission_ids: nextIds
    });
    expect(first.error).toBeNull();

    // Saving the same set again should not add a duplicate no-op audit row.
    const second = await supabase.rpc('update_role_permissions', {
      p_role_id: 'mock-role-member',
      p_permission_ids: nextIds
    });
    expect(second.error).toBeNull();

    const logsRes = await supabase
      .from('audit_logs')
      .select('action,entity_type,entity_id,details')
      .eq('entity_type', 'role')
      .eq('entity_id', 'mock-role-member')
      .eq('action', 'role_permissions.updated');
    expect(logsRes.error).toBeNull();
    expect(logsRes.data?.length).toBe(1);
    expect(logsRes.data?.[0]?.details?.removed_permissions).toContain('view_events');
  });
});
