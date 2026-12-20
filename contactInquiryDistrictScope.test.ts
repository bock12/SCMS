import { beforeEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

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

const { supabase } = await import('./supabaseClient');

describe('contact inquiry district permission checks', () => {
  beforeEach(() => {
    memoryStorage.clear();
  });

  test('migration uses private.has_district_permission for all district-id checks and preserves helper revokes', () => {
    const sql = readFileSync(
      'supabase/migrations/20261220000100_fix_contact_inquiry_district_permission_checks.sql',
      'utf8'
    );
    expect(sql).toContain("private.has_district_permission('view_private_prayer_requests', p_branch_district_id)");
    expect(sql).toContain("private.has_district_permission('manage_branches', p_branch_district_id)");
    expect(sql).toContain("private.has_district_permission('manage_members', p_branch_district_id)");
    expect(sql).toContain("private.has_district_permission('view_members', p_branch_district_id)");
    expect(sql).toContain("private.has_district_permission('view_private_prayer_requests', v_branch.district_id)");
    expect(sql).toContain("private.has_district_permission('manage_branches', v_branch.district_id)");
    expect(sql).toContain("private.has_district_permission('manage_members', v_branch.district_id)");
    expect(sql).not.toMatch(/private\.has_permission\([^)]*district_id/);
    expect(sql).toContain('REVOKE ALL ON FUNCTION private.actor_can_view_contact_inquiry');
  });

  test('mock RPCs match district-scoped inquiry access and confidential pastoral boundaries', async () => {
    await supabase.auth.signInWithPassword({
      email: 'admin@faithconnect.church',
      password: 'password123'
    });

    const dbKey = 'faithconnect_db_v2';
    const authUsersKey = 'faithconnect_auth_users_v2';
    const db = JSON.parse(memoryStorage.getItem(dbKey)!);
    const authUsers = JSON.parse(memoryStorage.getItem(authUsersKey) || '{}');

    const districtAdminRole = db.roles.find((r: any) => r.name === 'district_admin');
    const pastorRole = db.roles.find((r: any) => r.name === 'pastor');
    expect(districtAdminRole).toBeDefined();
    expect(pastorRole).toBeDefined();

    authUsers['inq.distadmin@faithconnect.church'] = {
      id: 'auth-inq-distadmin',
      email: 'inq.distadmin@faithconnect.church',
      password: 'password123'
    };
    authUsers['inq.distpastor@faithconnect.church'] = {
      id: 'auth-inq-distpastor',
      email: 'inq.distpastor@faithconnect.church',
      password: 'password123'
    };
    memoryStorage.setItem(authUsersKey, JSON.stringify(authUsers));

    db.church_branches.push({
      id: 'branch-inq-standalone',
      name: 'Standalone Inquiry Branch',
      code: 'SIB-01',
      district_id: null,
      status: 'active',
      is_main_branch: false
    });

    db.profiles.push(
      {
        id: 'prof-inq-distadmin',
        auth_user_id: 'auth-inq-distadmin',
        branch_id: 'branch-3',
        first_name: 'Dist',
        last_name: 'Admin',
        email: 'inq.distadmin@faithconnect.church',
        portal_access_status: 'active',
        membership_status: 'active',
        record_status: 'active'
      },
      {
        id: 'prof-inq-distpastor',
        auth_user_id: 'auth-inq-distpastor',
        branch_id: 'branch-3',
        first_name: 'Dist',
        last_name: 'Pastor',
        email: 'inq.distpastor@faithconnect.church',
        portal_access_status: 'active',
        membership_status: 'active',
        record_status: 'active'
      }
    );

    db.profile_role_assignments.push(
      {
        id: 'pra-inq-distadmin',
        profile_id: 'prof-inq-distadmin',
        role_id: districtAdminRole.id,
        scope_type: 'district',
        branch_id: null,
        district_id: 'dist-1',
        assigned_at: '2026-01-01T00:00:00.000Z',
        expires_at: null,
        is_active: true
      },
      {
        id: 'pra-inq-distpastor',
        profile_id: 'prof-inq-distpastor',
        role_id: pastorRole.id,
        scope_type: 'district',
        branch_id: null,
        district_id: 'dist-1',
        assigned_at: '2026-01-01T00:00:00.000Z',
        expires_at: null,
        is_active: true
      }
    );

    db.public_contact_inquiries = [
      {
        id: 'inq-d1-std',
        reference_code: 'INQ-D1-STD',
        full_name: 'Visitor D1',
        email: 'vd1@example.invalid',
        category: 'general',
        confidentiality_tier: 'standard',
        branch_id: 'branch-1',
        subject: 'Times',
        message: 'Service times?',
        status: 'new',
        created_at: '2026-12-20T09:00:00.000Z'
      },
      {
        id: 'inq-d1-conf',
        reference_code: 'INQ-D1-CONF',
        full_name: 'Prayer D1',
        email: 'pd1@example.invalid',
        category: 'prayer',
        confidentiality_tier: 'pastoral_confidential',
        branch_id: 'branch-1',
        subject: 'Prayer',
        message: 'Private prayer',
        status: 'new',
        created_at: '2026-12-20T09:00:00.000Z'
      },
      {
        id: 'inq-d2-std',
        reference_code: 'INQ-D2-STD',
        full_name: 'Visitor D2',
        email: 'vd2@example.invalid',
        category: 'general',
        confidentiality_tier: 'standard',
        branch_id: 'branch-3',
        subject: 'Times D2',
        message: 'Service times D2?',
        status: 'new',
        created_at: '2026-12-20T09:00:00.000Z'
      },
      {
        id: 'inq-d2-conf',
        reference_code: 'INQ-D2-CONF',
        full_name: 'Prayer D2',
        email: 'pd2@example.invalid',
        category: 'prayer',
        confidentiality_tier: 'pastoral_confidential',
        branch_id: 'branch-3',
        subject: 'Prayer D2',
        message: 'Private prayer D2',
        status: 'new',
        created_at: '2026-12-20T09:00:00.000Z'
      },
      {
        id: 'inq-standalone',
        reference_code: 'INQ-ST',
        full_name: 'Visitor S',
        email: 'vs@example.invalid',
        category: 'general',
        confidentiality_tier: 'standard',
        branch_id: 'branch-inq-standalone',
        subject: 'Standalone',
        message: 'Standalone?',
        status: 'new',
        created_at: '2026-12-20T09:00:00.000Z'
      },
      {
        id: 'inq-church',
        reference_code: 'INQ-CH',
        full_name: 'Visitor C',
        email: 'vc@example.invalid',
        category: 'general',
        confidentiality_tier: 'standard',
        branch_id: null,
        subject: 'Church',
        message: 'HQ?',
        status: 'new',
        created_at: '2026-12-20T09:00:00.000Z'
      }
    ];
    memoryStorage.setItem(dbKey, JSON.stringify(db));

    // District admin (dist-1, homed in branch-3 of dist-2)
    await supabase.auth.signOut();
    await supabase.auth.signInWithPassword({
      email: 'inq.distadmin@faithconnect.church',
      password: 'password123'
    });

    const adminList = await supabase.rpc('list_public_contact_inquiries', {
      p_status: null,
      p_branch_id: null,
      p_category: null
    });
    expect(adminList.error).toBeNull();
    expect((adminList.data || []).map((r: any) => r.id)).toEqual(['inq-d1-std']);

    const adminUpdateStd = await supabase.rpc('update_public_contact_inquiry', {
      p_inquiry_id: 'inq-d1-std',
      p_status: 'in_progress'
    });
    expect(adminUpdateStd.error).toBeNull();
    expect(adminUpdateStd.data?.status).toBe('in_progress');

    const adminUpdateConf = await supabase.rpc('update_public_contact_inquiry', {
      p_inquiry_id: 'inq-d1-conf',
      p_status: 'in_progress'
    });
    expect(adminUpdateConf.error?.code).toBe('42501');

    const adminUpdateD2 = await supabase.rpc('update_public_contact_inquiry', {
      p_inquiry_id: 'inq-d2-std',
      p_status: 'in_progress'
    });
    expect(adminUpdateD2.error?.code).toBe('42501');

    // District pastor (dist-1, homed in branch-3 of dist-2)
    await supabase.auth.signOut();
    await supabase.auth.signInWithPassword({
      email: 'inq.distpastor@faithconnect.church',
      password: 'password123'
    });

    const pastorList = await supabase.rpc('list_public_contact_inquiries', {
      p_status: null,
      p_branch_id: null,
      p_category: null
    });
    expect(pastorList.error).toBeNull();
    expect((pastorList.data || []).map((r: any) => r.id).sort()).toEqual(['inq-d1-conf', 'inq-d1-std']);

    const pastorUpdateConf = await supabase.rpc('update_public_contact_inquiry', {
      p_inquiry_id: 'inq-d1-conf',
      p_status: 'in_progress'
    });
    expect(pastorUpdateConf.error).toBeNull();
    expect(pastorUpdateConf.data?.status).toBe('in_progress');

    const pastorUpdateD2Conf = await supabase.rpc('update_public_contact_inquiry', {
      p_inquiry_id: 'inq-d2-conf',
      p_status: 'in_progress'
    });
    expect(pastorUpdateD2Conf.error?.code).toBe('42501');
  });
});
