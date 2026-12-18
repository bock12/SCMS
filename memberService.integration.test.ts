import { beforeEach, describe, expect, test } from 'bun:test';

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

const {
  getMembers,
  getMembersPage,
  hasPortalAccess,
  registerUnifiedMember,
  updateUnifiedMember,
  updateSelfProfile,
  updateMembershipStatus,
  updatePortalAccountStatus,
  enablePortalAccess,
  resendPortalInvitation,
  disablePortalAccess
} = await import('./memberService');
const { supabase } = await import('./supabaseClient');

beforeEach(() => {
  memoryStorage.clear();
});

describe('Unified canonical Member Directory (profiles)', () => {
  test('registers a directory-only member without email or portal auth user', async () => {
    const before = await getMembers();
    const result = await registerUnifiedMember({
      first_name: 'Kadiatu',
      last_name: 'Sesay',
      branch_id: 'branch-1',
      membership_date: '2026-11-12',
      gender: 'female',
      phone: '+23276000001',
      is_baptized: true,
      baptism_date: '2022-04-10',
      enable_portal_access: false
    });

    expect(result.portalInvite).toBeUndefined();
    expect(result.profile.auth_user_id ?? null).toBeNull();
    expect(hasPortalAccess(result.profile)).toBe(false);
    expect(result.profile.membership_status).toBe('active');
    expect(result.profile.membership_date).toBe('2026-11-12');
    expect(result.profile.is_baptized).toBe(true);
    expect((await getMembers()).length).toBe(before.length + 1);

    const rawUsers = JSON.parse(memoryStorage.getItem('faithconnect_auth_users_v2') || '{}');
    expect(Object.values(rawUsers).some((u: any) => u.id === result.profile.id)).toBe(false);
  });

  test('provisions optional portal access via setup token without storing passwords on profiles', async () => {
    await expect(registerUnifiedMember({
      first_name: 'Samuel',
      last_name: 'Bangura',
      branch_id: 'branch-1',
      membership_date: '2026-11-12',
      enable_portal_access: true
    })).rejects.toThrow('A valid email address is required when Portal Access is enabled.');

    const result = await registerUnifiedMember({
      first_name: 'Samuel',
      last_name: 'Bangura',
      branch_id: 'branch-1',
      membership_date: '2026-11-12',
      email: '  SAMUEL.BANGURA@Example.ORG  ',
      primary_role: 'leader',
      enable_portal_access: true
    });

    expect(result.portalInvite).toBeDefined();
    expect(result.profile.auth_user_id).toBe(result.portalInvite?.authUserId);
    expect(result.profile.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(result.profile.portal_access_status).toBe('invited');
    expect(result.profile.email).toBe('samuel.bangura@example.org');
    expect(result.profile.primary_role).toBe('member'); // Roles are assigned separately, not stored on profiles.
    expect(hasPortalAccess(result.profile)).toBe(true);

    const rawDb = JSON.parse(memoryStorage.getItem('faithconnect_db_v2') || '{}');
    const savedRow = rawDb.profiles.find((p: any) => p.id === result.profile.id);
    expect(savedRow.temporary_password).toBeUndefined();
    expect(savedRow.login_email).toBeUndefined();
    expect(savedRow.has_login_credentials).toBeUndefined();

    // Cannot sign in until the activation setup link is completed
    const preActivationSignIn = await supabase.auth.signInWithPassword({
      email: 'samuel.bangura@example.org',
      password: 'AnyPassword123!'
    });
    expect(preActivationSignIn.error?.message).toContain('Portal invitation pending activation');

    // Complete password setup and sign in cleanly
    const activation = await supabase.auth.completePasswordSetup({
      email: result.portalInvite!.email,
      setupToken: result.portalInvite!.setupToken,
      newPassword: 'MyNewPassword123!'
    });
    expect(activation.error).toBeNull();
    expect(activation.data.user?.id).toBe(result.profile.auth_user_id);

    await supabase.auth.signOut();
    const postActivationSignIn = await supabase.auth.signInWithPassword({
      email: 'samuel.bangura@example.org',
      password: 'MyNewPassword123!'
    });
    expect(postActivationSignIn.error).toBeNull();
    expect(postActivationSignIn.data.user?.id).toBe(result.profile.auth_user_id);
  });


  test('retains the saved member record when optional portal provisioning fails', async () => {
    const originalProvision = supabase.auth.provisionPortalAccess;
    supabase.auth.provisionPortalAccess = async () => ({
      data: null,
      error: { message: 'Mock invitation provider unavailable.' }
    }) as any;

    let savedId = '';
    try {
      await expect(registerUnifiedMember({
        first_name: 'Finda',
        last_name: 'Turay',
        branch_id: 'branch-1',
        membership_date: '2026-11-16',
        email: 'finda.turay@example.org',
        enable_portal_access: true
      })).rejects.toThrow('Member record was saved, but portal access could not be enabled');

      const saved = (await getMembers()).find(person => person.email === 'finda.turay@example.org');
      expect(saved).toBeDefined();
      expect(saved?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
      expect(saved?.auth_user_id ?? null).toBeNull();
      expect(saved?.membership_status).toBe('active');
      expect(saved?.portal_access_status).toBe('not_invited');
      savedId = saved!.id;
    } finally {
      supabase.auth.provisionPortalAccess = originalProvision;
    }

    // The failed optional step must not remove the directory person.
    expect((await getMembers()).some(person => person.id === savedId)).toBe(true);
  });

  test('rejects unknown-email sign-in without creating an auth user or person', async () => {
    const beforeMembers = await getMembers();

    const result = await supabase.auth.signInWithPassword({
      email: 'unknown.person@example.org',
      password: 'AnyPassword123!'
    });

    expect(result.error?.message).toContain('Invalid login credentials');
    expect(result.data.user).toBeNull();
    expect((await getMembers()).length).toBe(beforeMembers.length);
    const storedUsers = JSON.parse(memoryStorage.getItem('faithconnect_auth_users_v2') || '{}');
    expect(storedUsers['unknown.person@example.org']).toBeUndefined();
  });

  test('does not allow sign-up to claim an existing unlinked directory person by email', async () => {
    const person = await registerUnifiedMember({
      first_name: 'Hawa',
      last_name: 'Kamara',
      branch_id: 'branch-1',
      membership_date: '2026-11-13',
      email: 'hawa.kamara@example.org',
      enable_portal_access: false
    });

    const result = await supabase.auth.signUp({
      email: 'hawa.kamara@example.org',
      password: 'NewPassword123!',
      options: { data: { first_name: 'Impostor', last_name: 'Account' } }
    });

    expect(result.error?.message).toContain('Public self-registration is disabled');
    expect(result.data.user).toBeNull();
    const after = (await getMembers()).find(p => p.id === person.profile.id);
    expect(after?.auth_user_id ?? null).toBeNull();
    expect(after?.first_name).toBe('Hawa');
  });

  test('sign-up with an already registered auth email does not authenticate as that user', async () => {
    const created = await registerUnifiedMember({
      first_name: 'Musa',
      last_name: 'Conteh',
      branch_id: 'branch-1',
      membership_date: '2026-11-13',
      email: 'musa.conteh@example.org',
      enable_portal_access: true
    });
    await supabase.auth.completePasswordSetup({
      email: created.portalInvite!.email,
      setupToken: created.portalInvite!.setupToken,
      newPassword: 'OriginalPassword123!'
    });
    await supabase.auth.signOut();

    const result = await supabase.auth.signUp({
      email: 'musa.conteh@example.org',
      password: 'AttackerPassword123!'
    });

    expect(result.error?.message).toContain('Public self-registration is disabled');
    expect(result.data.user).toBeNull();
    expect((await supabase.auth.getSession()).data.session).toBeNull();
  });

  test('enforces unique non-null auth_user_id across profiles', async () => {
    const first = await registerUnifiedMember({
      first_name: 'Joseph',
      last_name: 'Turay',
      branch_id: 'branch-1',
      membership_date: '2026-11-12',
      email: 'joseph.turay@example.org',
      enable_portal_access: true
    });

    const duplicateInsert = await supabase.from('profiles').insert({
      id: 'per-duplicate-auth',
      auth_user_id: first.profile.auth_user_id,
      branch_id: 'branch-1',
      first_name: 'Other',
      last_name: 'Person',
      email: 'other.person@example.org',
      phone: '',
      primary_role: 'member',
      status: 'active',
      membership_status: 'active',
      created_at: new Date().toISOString()
    });
    expect(duplicateInsert.error?.code).toBe('23505');
  });

  test('enabling and revoking portal access clears auth_user_id without deleting church membership', async () => {
    const created = await registerUnifiedMember({
      first_name: 'Mariama',
      last_name: 'Koroma',
      branch_id: 'branch-1',
      membership_date: '2026-11-12',
      email: 'mariama.koroma@example.org',
      enable_portal_access: false
    });
    expect(hasPortalAccess(created.profile)).toBe(false);

    const enabled = await enablePortalAccess(created.profile.id);
    expect(hasPortalAccess(enabled.profile)).toBe(true);
    expect(enabled.portalInvite?.authUserId).toBeTruthy();

    const afterDisable = await disablePortalAccess(created.profile.id);
    expect(afterDisable.id).toBe(created.profile.id);
    expect(afterDisable.auth_user_id ?? null).toBeNull();
    expect(afterDisable.membership_status).toBe('active');

    // Re-enable then delete auth user directly via supabase.auth.deleteUser
    const reEnabled = await enablePortalAccess(created.profile.id);
    const authId = reEnabled.profile.auth_user_id!;
    await supabase.auth.deleteUser({ id: authId });

    const { data: persisted } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', created.profile.id)
      .single();
    expect(persisted).toBeTruthy();
    expect(persisted.auth_user_id ?? null).toBeNull();
    expect(persisted.membership_status).toBe('active');
  });


  test('updates canonical member fields without changing role or portal lifecycle', async () => {
    const created = await registerUnifiedMember({
      first_name: 'Abdul',
      last_name: 'Kamara',
      branch_id: 'branch-1',
      membership_date: '2026-11-16',
      enable_portal_access: false
    });

    const updated = await updateUnifiedMember(created.profile.id, {
      first_name: 'Abdul Rahman',
      last_name: 'Kamara',
      membership_status: 'inactive',
      is_baptized: true,
      baptism_date: '2020-06-14',
      baptized_by: 'Pastor Example'
    });

    expect(updated.profile.id).toBe(created.profile.id);
    expect(updated.profile.first_name).toBe('Abdul Rahman');
    expect(updated.profile.membership_status).toBe('inactive');
    expect(updated.profile.portal_access_status).toBe('not_invited');
    expect(updated.profile.auth_user_id).toBeNull();
    expect(updated.profile.primary_role).toBe('member');

    const rawDb = JSON.parse(memoryStorage.getItem('faithconnect_db_v2') || '{}');
    const row = rawDb.profiles.find((profile: any) => profile.id === created.profile.id);
    expect(row.baptized_by_name_snapshot).toBe('Pastor Example');
    expect(row.primary_role).toBeUndefined();
    expect(row.department_name).toBeUndefined();
    expect(row.status).toBeUndefined();
  });


  test('requires approved transfer workflow for branch changes and protects linked login email', async () => {
    const member = await registerUnifiedMember({
      first_name: 'Alusine',
      last_name: 'Jalloh',
      branch_id: 'branch-1',
      membership_date: '2026-11-16',
      email: 'alusine.jalloh@example.org',
      enable_portal_access: false
    });

    await expect(updateUnifiedMember(member.profile.id, {
      first_name: 'Alusine',
      last_name: 'Jalloh',
      branch_id: 'branch-2'
    })).rejects.toThrow('approved member transfer workflow');

    const linked = await enablePortalAccess(member.profile.id);
    await expect(updateUnifiedMember(member.profile.id, {
      first_name: 'Alusine',
      last_name: 'Jalloh',
      email: 'new.alusine@example.org'
    })).rejects.toThrow('Update the login email through the portal account workflow');
    expect((await getMembers()).find(profile => profile.id === linked.profile.id)?.email)
      .toBe('alusine.jalloh@example.org');
  });

  test('does not allow portal activation or suspension without a linked auth account', async () => {
    const created = await registerUnifiedMember({
      first_name: 'Sia',
      last_name: 'Conteh',
      branch_id: 'branch-1',
      membership_date: '2026-11-16',
      enable_portal_access: false
    });

    await expect(updatePortalAccountStatus(created.profile.id, 'active'))
      .rejects.toThrow('Portal access must be enabled');
    await expect(updatePortalAccountStatus(created.profile.id, 'suspended'))
      .rejects.toThrow('no linked portal account');
    expect((await getMembers()).some(profile => profile.id === created.profile.id)).toBe(true);
  });

  test('keeps membership lifecycle and portal-account lifecycle independent', async () => {
    const created = await registerUnifiedMember({
      first_name: 'Aminata',
      last_name: 'Bangura',
      branch_id: 'branch-1',
      membership_date: '2025-03-01',
      email: 'aminata.bangura@example.org',
      enable_portal_access: true
    });

    await supabase.auth.completePasswordSetup({
      email: created.portalInvite!.email,
      setupToken: created.portalInvite!.setupToken,
      newPassword: 'Password123!'
    });
    await supabase.auth.signOut();

    // Suspend portal account: sign-in is blocked, membership stays active
    const suspendedPortal = await updatePortalAccountStatus(created.profile.id, 'suspended');
    expect(suspendedPortal.status).toBe('suspended');
    expect(suspendedPortal.membership_status).toBe('active');
    expect(suspendedPortal.auth_user_id).toBe(created.profile.auth_user_id);

    const blockedSignIn = await supabase.auth.signInWithPassword({
      email: 'aminata.bangura@example.org',
      password: 'Password123!'
    });
    expect(blockedSignIn.error?.message).toContain('suspended or archived');

    // Restore portal account, then mark church membership inactive: portal link stays intact
    await updatePortalAccountStatus(created.profile.id, 'active');
    const inactiveMember = await updateMembershipStatus(created.profile.id, 'inactive');
    expect(inactiveMember.membership_status).toBe('inactive');
    expect(inactiveMember.status).toBe('active');
    expect(inactiveMember.auth_user_id).toBe(created.profile.auth_user_id);
  });

  test('validates names, branch, dates, enums, duplicate contacts, and email normalization', async () => {
    await expect(registerUnifiedMember({
      first_name: ' ',
      last_name: 'Sesay',
      branch_id: 'branch-1',
      membership_date: '2026-11-12'
    })).rejects.toThrow('First name and last name are required.');

    await expect(registerUnifiedMember({
      first_name: 'Kadiatu',
      last_name: 'Sesay',
      branch_id: 'missing-branch',
      membership_date: '2026-11-12'
    })).rejects.toThrow('The selected branch does not exist.');

    await expect(registerUnifiedMember({
      first_name: 'Kadiatu',
      last_name: 'Sesay',
      branch_id: 'branch-1',
      membership_date: '2026-02-30'
    })).rejects.toThrow('A valid membership date is required (YYYY-MM-DD).');

    const base = {
      first_name: 'Ibrahim',
      last_name: 'Kamara',
      branch_id: 'branch-1',
      membership_date: '2026-11-12'
    };
    await expect(registerUnifiedMember({ ...base, date_of_birth: '2026-02-30' }))
      .rejects.toThrow('Date of birth must be a valid date in YYYY-MM-DD format.');
    await expect(registerUnifiedMember({ ...base, date_of_birth: '2999-01-01' }))
      .rejects.toThrow('Date of birth cannot be in the future.');
    await expect(registerUnifiedMember({ ...base, baptism_date: 'not-a-date' }))
      .rejects.toThrow('Baptism date must be a valid date in YYYY-MM-DD format.');
    await expect(registerUnifiedMember({ ...base, is_baptized: false, baptism_date: '2020-01-01' }))
      .rejects.toThrow('A baptism date cannot be set when the member is not baptized.');
    await expect(registerUnifiedMember({ ...base, gender: 'unknown' as any }))
      .rejects.toThrow('Invalid gender value.');
    await expect(registerUnifiedMember({ ...base, marital_status: 'Complicated' as any }))
      .rejects.toThrow('Invalid marital status.');
    await expect(registerUnifiedMember({ ...base, email: 'not-an-email' }))
      .rejects.toThrow('Enter a valid email address.');

    const saved = await registerUnifiedMember({
      ...base,
      email: '  Ibrahim.Kamara@Example.ORG  ',
      phone: '+23277000123'
    });
    expect(saved.profile.email).toBe('ibrahim.kamara@example.org');

    await expect(registerUnifiedMember({
      ...base,
      first_name: 'Duplicate',
      email: 'ibrahim.kamara@example.org'
    })).rejects.toThrow('already registered');

    await expect(updateUnifiedMember(saved.profile.id, {
      first_name: 'Ibrahim',
      last_name: 'Kamara',
      membership_date: '2026-02-30'
    })).rejects.toThrow('A valid membership date is required (YYYY-MM-DD).');
  });

  test('migrates legacy members table and strips temporary_password cleanly on load', async () => {
    memoryStorage.setItem('faithconnect_db_v2', JSON.stringify({
      church_branches: [{ id: 'branch-1', name: 'Grace Cathedral' }],
      profiles: [{
        id: 'usr-member-1',
        branch_id: 'branch-1',
        first_name: 'Grace',
        last_name: 'Campbell',
        email: 'member@faithconnect.church',
        phone: '+1 (555) 456-7890',
        primary_role: 'member',
        temporary_password: 'legacy-plaintext-password',
        login_email: 'member@faithconnect.church',
        has_login_credentials: true,
        created_at: '2026-01-01T00:00:00.000Z'
      }],
      members: [
        {
          id: 'mem-5',
          profile_id: 'usr-member-1',
          branch_id: 'branch-1',
          first_name: 'Grace',
          last_name: 'Campbell',
          gender: 'female',
          status: 'active',
          membership_date: '2024-02-15',
          is_baptized: true,
          baptism_date: '2022-10-17'
        },
        {
          id: 'mem-standalone-legacy',
          profile_id: null,
          branch_id: 'branch-1',
          first_name: 'Legacy',
          last_name: 'Standalone',
          gender: 'male',
          status: 'inactive',
          membership_date: '2025-05-01',
          email: '',
          phone: '+23279000999'
        }
      ],
      member_transfers: [{ id: 'tr-legacy', member_id: 'mem-5', from_branch_id: 'branch-1', to_branch_id: 'branch-2', status: 'pending' }],
      event_registrations: [{ id: 'reg-legacy', event_id: 'evt-1', member_id: 'mem-5', member_name: 'Grace Campbell', email: 'member@faithconnect.church', status: 'confirmed' }]
    }));

    const members = await getMembers();
    const linked = members.find(p => p.id === 'usr-member-1');
    const standalone = members.find(p => p.id === 'mem-standalone-legacy');

    expect(linked).toBeDefined();
    expect(linked?.auth_user_id).toBe('usr-member-1');
    expect(linked?.membership_date).toBe('2024-02-15');
    expect((linked as any).temporary_password).toBeUndefined();
    expect((linked as any).login_email).toBeUndefined();

    expect(standalone).toBeDefined();
    expect(standalone?.auth_user_id ?? null).toBeNull();
    expect(standalone?.membership_status).toBe('inactive');

    const { data: transfers } = await supabase.from('member_transfers').select('*').eq('id', 'tr-legacy');
    expect(transfers?.[0]?.member_id).toBe('usr-member-1');

    const { data: regs } = await supabase.from('event_registrations').select('*').eq('id', 'reg-legacy');
    expect(regs?.[0]?.member_id).toBe('usr-member-1');

    const migratedDb = JSON.parse(memoryStorage.getItem('faithconnect_db_v2') || '{}');
    expect(migratedDb.members).toBeUndefined();
  });

  test('updateSelfProfile separates self-service edits from protected staff fields and enforces ownership', async () => {
    await expect(updateSelfProfile('usr-member-1', { first_name: 'Anon' }))
      .rejects.toThrow('Authentication is required to update your profile.');

    const signIn = await supabase.auth.signInWithPassword({
      email: 'member@faithconnect.church',
      password: 'password123'
    });
    expect(signIn.error).toBeNull();

    const updated = await updateSelfProfile('usr-member-1', {
      first_name: 'Grace-Updated',
      last_name: 'Campbell-Osei',
      phone: '+1 (555) 999-8888',
      gender: 'female',
      date_of_birth: '1995-07-19',
      marital_status: 'Married',
      marriage_date: '2021-06-12'
    });

    expect(updated.first_name).toBe('Grace-Updated');
    expect(updated.last_name).toBe('Campbell-Osei');
    expect(updated.phone).toBe('+1 (555) 999-8888');
    expect(updated.date_of_birth).toBe('1995-07-19');
    expect(updated.marital_status).toBe('Married');
    expect(updated.marriage_date).toBe('2021-06-12');

    // Cross-user self-edit is rejected
    await expect(updateSelfProfile('usr-admin-1', { first_name: 'Hijack' }))
      .rejects.toThrow('only modify your own church profile');

    // Protected staff/auth keys are rejected
    for (const protectedPayload of [
      { membership_date: '2020-01-01' },
      { baptism_date: '2018-01-01' },
      { branch_id: 'branch-2' },
      { membership_status: 'suspended' },
      { email: 'changed@example.org' }
    ]) {
      await expect(updateSelfProfile('usr-member-1', protectedPayload as any))
        .rejects.toThrow('cannot modify membership, milestone, branch, role, or portal authentication fields');
    }

    // Plain member cannot invoke staff update_member_profile via updateUnifiedMember
    await expect(updateUnifiedMember('usr-member-1', {
      first_name: 'Escalated',
      last_name: 'Member',
      membership_status: 'inactive'
    })).rejects.toThrow('permission to update this member');
  });

  test('archived records do not block reusing email or phone and duplicate errors avoid PII leakage', async () => {
    const archivedMember = await registerUnifiedMember({
      first_name: 'Old',
      last_name: 'Record',
      branch_id: 'branch-1',
      membership_date: '2024-01-10',
      email: 'reuse.contact@example.org',
      phone: '+23277000777'
    });

    await updateMembershipStatus(archivedMember.profile.id, 'archived', {
      reason: 'Merged duplicate directory entry'
    });

    // Reusing email and phone succeeds once the prior record is archived
    const newActive = await registerUnifiedMember({
      first_name: 'New',
      last_name: 'Member',
      branch_id: 'branch-2',
      membership_date: '2026-12-01',
      email: 'REUSE.CONTACT@example.org',
      phone: '+232 77 000 777'
    });
    expect(newActive.profile.email).toBe('reuse.contact@example.org');
    expect(newActive.profile.membership_status).toBe('active');

    // Active duplicate must fail with generic non-PII message
    await expect(registerUnifiedMember({
      first_name: 'Dup',
      last_name: 'Email',
      branch_id: 'branch-1',
      membership_date: '2026-12-02',
      email: 'reuse.contact@example.org'
    })).rejects.toThrow('A member with this email address is already registered.');

    try {
      await registerUnifiedMember({
        first_name: 'Dup',
        last_name: 'Phone',
        branch_id: 'branch-1',
        membership_date: '2026-12-02',
        phone: '+23277000777'
      });
      throw new Error('Expected duplicate phone error');
    } catch (err: any) {
      expect(err.message).toBe('A member with this phone number is already registered.');
      expect(err.message).not.toContain('+23277000777');
      expect(err.message).not.toContain('New Member');
    }
  });

  test('enforces signed-in mock RBAC, legacy branch_id NULL handling, initial active branch assignment, and pastor permission', async () => {
    // Seed an inactive branch and a legacy branchless profile
    const db = JSON.parse(memoryStorage.getItem('faithconnect_db_v2') || '{}');
    await getMembers();
    const seededDb = JSON.parse(memoryStorage.getItem('faithconnect_db_v2') || '{}');
    seededDb.church_branches.push({
      id: 'branch-inactive',
      district_id: 'dist-1',
      name: 'Closed Outstation',
      status: 'inactive',
      is_main_branch: false
    });
    seededDb.profiles.push({
      id: 'mem-branchless-legacy',
      auth_user_id: null,
      branch_id: null,
      first_name: 'Branchless',
      last_name: 'Legacy',
      email: 'branchless@example.org',
      phone: '',
      portal_access_status: 'not_invited',
      membership_status: 'active',
      membership_date: '2023-05-01',
      record_status: 'active',
      created_at: '2023-05-01T00:00:00.000Z'
    });
    // Create a branch-1-only manager account (usr-branch-mgr)
    seededDb.profiles.push({
      id: 'usr-branch-mgr',
      auth_user_id: 'usr-branch-mgr',
      branch_id: 'branch-1',
      first_name: 'Branch',
      last_name: 'Manager',
      email: 'branchmgr@faithconnect.church',
      phone: '',
      portal_access_status: 'active',
      membership_status: 'active',
      membership_date: '2024-01-01',
      record_status: 'active',
      created_at: '2024-01-01T00:00:00.000Z'
    });
    const adminRole = seededDb.roles.find((r: any) => r.name === 'admin');
    seededDb.profile_role_assignments.push({
      id: 'pra-branch-mgr',
      profile_id: 'usr-branch-mgr',
      role_id: adminRole.id,
      scope_type: 'branch',
      branch_id: 'branch-1',
      is_active: true,
      assigned_at: '2024-01-01T00:00:00.000Z'
    });
    memoryStorage.setItem('faithconnect_db_v2', JSON.stringify(seededDb));

    const authUsers = JSON.parse(memoryStorage.getItem('faithconnect_auth_users_v2') || '{}');
    authUsers['branchmgr@faithconnect.church'] = {
      id: 'usr-branch-mgr',
      email: 'branchmgr@faithconnect.church',
      password: 'password123',
      user_metadata: { first_name: 'Branch', last_name: 'Manager' }
    };
    memoryStorage.setItem('faithconnect_auth_users_v2', JSON.stringify(authUsers));
    expect(db).toBeDefined();

    // Branch manager cannot edit branchless legacy record or branch-3 member
    await supabase.auth.signInWithPassword({ email: 'branchmgr@faithconnect.church', password: 'password123' });
    await expect(updateUnifiedMember('mem-branchless-legacy', {
      first_name: 'Blocked',
      last_name: 'Edit'
    })).rejects.toThrow('permission to update this member');
    await expect(updateUnifiedMember('mem-7', {
      first_name: 'Rebecca',
      last_name: 'Blocked'
    })).rejects.toThrow('permission to update this member');

    // Church-wide admin can edit branchless legacy record, rejects inactive branch, and can assign initial active branch
    await supabase.auth.signOut();
    await supabase.auth.signInWithPassword({ email: 'admin@faithconnect.church', password: 'password123' });
    await expect(updateUnifiedMember('mem-branchless-legacy', {
      first_name: 'Branchless',
      last_name: 'Legacy',
      branch_id: 'branch-inactive'
    })).rejects.toThrow('inactive and cannot accept new members');

    const assigned = await updateUnifiedMember('mem-branchless-legacy', {
      first_name: 'Branchless',
      last_name: 'Assigned',
      branch_id: 'branch-2'
    });
    expect(assigned.profile.branch_id).toBe('branch-2');
    expect(assigned.profile.last_name).toBe('Assigned');

    // Once assigned, subsequent direct branch changes remain blocked
    await expect(updateUnifiedMember('mem-branchless-legacy', {
      first_name: 'Branchless',
      last_name: 'Assigned',
      branch_id: 'branch-1'
    })).rejects.toThrow('approved member transfer workflow');

    // Pastor holds manage_members in updated role matrix
    await supabase.auth.signOut();
    await supabase.auth.signInWithPassword({ email: 'pastor@faithconnect.church', password: 'password123' });
    const pastorEdit = await updateUnifiedMember('usr-member-1', {
      first_name: 'Grace',
      last_name: 'PastoralCheck'
    });
    expect(pastorEdit.profile.last_name).toBe('PastoralCheck');
  });

  test('getMembersPage supports server-style search, filtering, archived view, and pagination', async () => {
    await supabase.auth.signInWithPassword({ email: 'admin@faithconnect.church', password: 'password123' });

    const page1 = await getMembersPage({ limit: 3, offset: 0 });
    const page2 = await getMembersPage({ limit: 3, offset: 3 });

    expect(page1.items.length).toBe(3);
    expect(page1.totalCount).toBe(page1.visibleTotal);
    expect(page1.visibleTotal).toBeGreaterThan(3);
    const page1Ids = new Set(page1.items.map(p => p.id));
    for (const item of page2.items) {
      expect(page1Ids.has(item.id)).toBe(false);
    }

    const searchResult = await getMembersPage({ search: 'campbell' });
    expect(searchResult.items.some(p => p.id === 'usr-member-1')).toBe(true);
    expect(searchResult.totalCount).toBeGreaterThanOrEqual(1);

    const baptizedOnly = await getMembersPage({ baptism_filter: 'baptized' });
    expect(baptizedOnly.items.every(p => p.is_baptized)).toBe(true);

    const dist2Only = await getMembersPage({ district_id: 'dist-2' });
    expect(dist2Only.items.every(p => p.branch_id === 'branch-3')).toBe(true);

    // Archive one member and confirm default page hides it while show_archived returns it
    await updateMembershipStatus('mem-9', 'archived', {
      reason: 'Relocated overseas'
    });
    const activeAfterArchive = await getMembersPage({ search: 'rmartinez@gmail.com' });
    expect(activeAfterArchive.totalCount).toBe(0);

    const archivedResult = await getMembersPage({ show_archived: true, search: 'rmartinez@gmail.com' });
    expect(archivedResult.totalCount).toBe(1);
    expect(archivedResult.items[0].id).toBe('mem-9');
  });

  test('enforces MEM-03 membership lifecycle transitions, archive/restore invariants, hard-delete protection, and audit logs', async () => {
    await supabase.auth.signInWithPassword({ email: 'admin@faithconnect.church', password: 'password123' });

    // Generic update_member_profile RPC rejects membership_status and record_status
    const rejectedGenericStatus = await supabase.rpc('update_member_profile', {
      p_profile_id: 'mem-9',
      p_member: { first_name: 'Elena', membership_status: 'archived' }
    });
    expect(rejectedGenericStatus.error).toBeTruthy();

    const rejectedGenericRecord = await supabase.rpc('update_member_profile', {
      p_profile_id: 'mem-9',
      p_member: { first_name: 'Elena', record_status: 'archived' }
    });
    expect(rejectedGenericRecord.error).toBeTruthy();

    // Register member with portal invite, ministry record, transfer record, and role assignment
    const created = await registerUnifiedMember({
      first_name: 'Miriam',
      last_name: 'Conteh',
      branch_id: 'branch-1',
      membership_date: '2025-02-14',
      email: 'miriam.conteh@example.org',
      phone: '+23277000999',
      enable_portal_access: true
    });
    expect((created.profile as any).record_status).toBe('active');

    const dbBeforeLifecycle = JSON.parse(memoryStorage.getItem('faithconnect_db_v2') || '{}');
    dbBeforeLifecycle.ministry_members = [
      ...(dbBeforeLifecycle.ministry_members || []),
      {
        id: 'mm-miriam-1',
        ministry_id: 'min-1',
        profile_id: created.profile.id,
        branch_id: 'branch-1',
        status: 'active',
        role_title: 'Member',
        is_leader: false
      }
    ];
    dbBeforeLifecycle.member_transfers = [
      ...(dbBeforeLifecycle.member_transfers || []),
      {
        id: 'tr-miriam-1',
        member_id: created.profile.id,
        from_branch_id: 'branch-2',
        to_branch_id: 'branch-1',
        status: 'approved',
        requested_at: '2025-02-14T10:00:00.000Z'
      }
    ];
    const memberRole = dbBeforeLifecycle.roles.find((r: any) => r.name === 'member');
    dbBeforeLifecycle.profile_role_assignments = [
      ...(dbBeforeLifecycle.profile_role_assignments || []),
      {
        id: 'pra-miriam-1',
        profile_id: created.profile.id,
        role_id: memberRole.id,
        scope_type: 'church',
        branch_id: null,
        is_active: true,
        assigned_at: '2025-02-14T10:00:00.000Z'
      }
    ];
    memoryStorage.setItem('faithconnect_db_v2', JSON.stringify(dbBeforeLifecycle));

    // Reject invalid lifecycle transitions & inputs
    await expect(updateMembershipStatus(created.profile.id, 'transferred', { reason: 'Move' }))
      .rejects.toThrow('approved member transfer workflow');
    await expect(updateMembershipStatus(created.profile.id, 'active'))
      .rejects.toThrow('already in the active');
    await expect(updateMembershipStatus(created.profile.id, 'suspended'))
      .rejects.toThrow('reason is required');
    await expect(updateMembershipStatus(created.profile.id, 'archived'))
      .rejects.toThrow('reason is required');
    await expect(updateMembershipStatus(created.profile.id, 'inactive', { effectiveDate: '2099-01-01' }))
      .rejects.toThrow('cannot be in the future');

    // Archive requires reason, sets record_status='archived', preserves portal & dependent history
    const archived = await updateMembershipStatus(created.profile.id, 'archived', {
      reason: 'Duplicate profile cleanup',
      effectiveDate: '2026-12-01'
    });
    expect(archived.membership_status).toBe('archived');
    expect((archived as any).record_status).toBe('archived');
    expect(archived.auth_user_id).toBe(created.profile.auth_user_id);
    expect(archived.portal_access_status).toBe('invited');

    const dbAfterArchive = JSON.parse(memoryStorage.getItem('faithconnect_db_v2') || '{}');
    expect(dbAfterArchive.ministry_members.some((m: any) => m.id === 'mm-miriam-1')).toBe(true);
    expect(dbAfterArchive.member_transfers.some((t: any) => t.id === 'tr-miriam-1')).toBe(true);
    expect(dbAfterArchive.profile_role_assignments.some((r: any) => r.id === 'pra-miriam-1')).toBe(true);

    // Direct archived -> suspended is blocked; restoring without reason is blocked
    await expect(updateMembershipStatus(created.profile.id, 'suspended', { reason: 'Skip restore' }))
      .rejects.toThrow('restored to active or inactive');
    await expect(updateMembershipStatus(created.profile.id, 'active'))
      .rejects.toThrow('reason is required');

    // Reusing the archived member's email succeeds, then restoring the archived profile is blocked by collision
    const replacement = await registerUnifiedMember({
      first_name: 'Replacement',
      last_name: 'Contact',
      branch_id: 'branch-1',
      membership_date: '2026-12-02',
      email: 'miriam.conteh@example.org'
    });
    await expect(updateMembershipStatus(created.profile.id, 'active', {
      reason: 'Attempt conflicting restore'
    })).rejects.toThrow('already registered');

    // Once replacement is archived, original archived record restores cleanly
    await updateMembershipStatus(replacement.profile.id, 'archived', {
      reason: 'Reverting temporary duplicate'
    });
    const restored = await updateMembershipStatus(created.profile.id, 'active', {
      reason: 'Confirmed primary directory record',
      effectiveDate: '2026-12-04'
    });
    expect(restored.membership_status).toBe('active');
    expect((restored as any).record_status).toBe('active');

    // Update profile fields + status together via updateUnifiedMember routes through both RPCs cleanly
    const dualEdited = await updateUnifiedMember(created.profile.id, {
      first_name: 'Miriam',
      last_name: 'Conteh-Sesay',
      membership_status: 'inactive',
      membership_status_reason: 'Sabbatical leave',
      membership_status_effective_date: '2026-12-05'
    });
    expect(dualEdited.profile.last_name).toBe('Conteh-Sesay');
    expect(dualEdited.profile.membership_status).toBe('inactive');

    // Suspending portal access leaves membership status untouched
    await updatePortalAccountStatus(created.profile.id, 'suspended');
    const afterPortalSuspend = (await getMembersPage({ search: 'Miriam' })).items
      .find(p => p.id === created.profile.id);
    expect(afterPortalSuspend?.portal_access_status).toBe('suspended');
    expect(afterPortalSuspend?.membership_status).toBe('inactive');

    // Hard delete on profiles is blocked, and audit_logs writes/deletes are blocked from client queries
    const hardDeleteAttempt = await supabase.from('profiles').delete().eq('id', created.profile.id);
    expect(hardDeleteAttempt.error).toBeTruthy();
    expect(hardDeleteAttempt.error?.message).toContain('cannot be deleted');

    const auditTamperUpdate = await supabase.from('audit_logs').update({ action: 'tampered' }).eq('entity_id', created.profile.id);
    expect(auditTamperUpdate.error).toBeTruthy();
    const auditTamperDelete = await supabase.from('audit_logs').delete().eq('entity_id', created.profile.id);
    expect(auditTamperDelete.error).toBeTruthy();

    // Immutable audit trail captured all lifecycle and profile mutations
    const auditDb = JSON.parse(memoryStorage.getItem('faithconnect_db_v2') || '{}');
    const miriamAudits = (auditDb.audit_logs || []).filter((a: any) => a.entity_id === created.profile.id);
    const actions = miriamAudits.map((a: any) => a.action);
    expect(actions).toContain('member.profile.created');
    expect(actions).toContain('member.profile.updated');
    expect(actions).toContain('member.membership_status.archived');
    expect(actions).toContain('member.membership_status.restored');
    expect(actions).toContain('member.membership_status.updated');
    const archiveAudit = miriamAudits.find((a: any) => a.action === 'member.membership_status.archived');
    expect(archiveAudit.details.previous_status).toBe('active');
    expect(archiveAudit.details.new_status).toBe('archived');
    expect(archiveAudit.details.new_record_status).toBe('archived');
    expect(archiveAudit.details.reason).toBe('Duplicate profile cleanup');

    // Plain member cannot perform membership lifecycle transitions
    await supabase.auth.signOut();
    await supabase.auth.signInWithPassword({ email: 'member@faithconnect.church', password: 'password123' });
    await expect(updateMembershipStatus(created.profile.id, 'active', { reason: 'Self reinstate' }))
      .rejects.toThrow('permission to manage membership lifecycle');
  });

  test('enforces MEM-04 portal invite resend, token expiry, activation guard, archive guard, RBAC, unlinking, and signUp non-escalation', async () => {
    await supabase.auth.signInWithPassword({ email: 'admin@faithconnect.church', password: 'password123' });

    // 1. Register member with pending portal invite
    const created = await registerUnifiedMember({
      first_name: 'Abigail',
      last_name: 'Kargbo',
      branch_id: 'branch-1',
      membership_date: '2026-04-01',
      email: 'abigail.typo@example.org',
      enable_portal_access: true
    });
    expect(created.profile.portal_access_status).toBe('invited');
    const firstToken = created.portalInvite?.setupToken || '';
    expect(firstToken.length).toBeGreaterThan(8);

    // Profiles table must never persist tokens or passwords
    const dbAfterInvite = JSON.parse(memoryStorage.getItem('faithconnect_db_v2') || '{}');
    const abigailRow = dbAfterInvite.profiles.find((p: any) => p.id === created.profile.id);
    expect(abigailRow.setup_token).toBeUndefined();
    expect(abigailRow.setup_token_expires_at).toBeUndefined();
    expect(abigailRow.temporary_password).toBeUndefined();
    expect(abigailRow.password).toBeUndefined();

    // Admin cannot directly mark an 'invited' account as 'active' before member password setup
    await expect(updatePortalAccountStatus(created.profile.id, 'active'))
      .rejects.toThrow('Only a suspended portal account can be reactivated.');

    // Expired activation token is rejected
    const rawAuthBeforeExpiry = JSON.parse(memoryStorage.getItem('faithconnect_auth_users_v2') || '{}');
    rawAuthBeforeExpiry['abigail.typo@example.org'].setup_token_expires_at = '2020-01-01T00:00:00.000Z';
    memoryStorage.setItem('faithconnect_auth_users_v2', JSON.stringify(rawAuthBeforeExpiry));

    const expiredAttempt = await supabase.auth.completePasswordSetup({
      email: 'abigail.typo@example.org',
      setupToken: firstToken,
      newPassword: 'SecurePassword!123'
    });
    expect(expiredAttempt.error).toBeTruthy();
    expect(expiredAttempt.error?.message).toContain('expired');

    // 2. Resend invitation with corrected email rotates token and invalidates prior token
    const resent = await resendPortalInvitation(created.profile.id, {
      email: 'abigail.kargbo@example.org'
    });
    expect(resent.profile.email).toBe('abigail.kargbo@example.org');
    expect(resent.profile.portal_access_status).toBe('invited');
    const rotatedToken = resent.portalInvite?.setupToken || '';
    expect(rotatedToken).not.toBe(firstToken);

    const staleTokenAttempt = await supabase.auth.completePasswordSetup({
      email: 'abigail.kargbo@example.org',
      setupToken: firstToken,
      newPassword: 'SecurePassword!123'
    });
    expect(staleTokenAttempt.error).toBeTruthy();

    // Activate with rotated token
    const activated = await supabase.auth.completePasswordSetup({
      email: 'abigail.kargbo@example.org',
      setupToken: rotatedToken,
      newPassword: 'SecurePassword!123'
    });
    expect(activated.error).toBeNull();
    expect(activated.data?.session?.user?.id).toBe(created.profile.auth_user_id);
    const dbAfterActivate = JSON.parse(memoryStorage.getItem('faithconnect_db_v2') || '{}');
    const activatedRow = dbAfterActivate.profiles.find((p: any) => p.id === created.profile.id);
    expect(activatedRow?.portal_access_status).toBe('active');

    // Member can now sign in with their chosen password
    await supabase.auth.signOut();
    const memberLogin = await supabase.auth.signInWithPassword({
      email: 'abigail.kargbo@example.org',
      password: 'SecurePassword!123'
    });
    expect(memberLogin.error).toBeNull();

    // Sign back in as admin: resend on an already-active portal account must fail
    await supabase.auth.signOut();
    await supabase.auth.signInWithPassword({ email: 'admin@faithconnect.church', password: 'password123' });
    await expect(resendPortalInvitation(created.profile.id))
      .rejects.toThrow('Only a pending portal invitation can be resent.');

    // Attach role assignment so we can verify preservation across revoke and external Auth deleteUser
    const dbWithRole = JSON.parse(memoryStorage.getItem('faithconnect_db_v2') || '{}');
    const memberRole = dbWithRole.roles.find((r: any) => r.name === 'member');
    dbWithRole.profile_role_assignments = [
      ...(dbWithRole.profile_role_assignments || []),
      {
        id: 'pra-abigail-1',
        profile_id: created.profile.id,
        role_id: memberRole.id,
        scope_type: 'church',
        branch_id: null,
        is_active: true,
        assigned_at: '2026-04-01T10:00:00.000Z'
      }
    ];
    memoryStorage.setItem('faithconnect_db_v2', JSON.stringify(dbWithRole));

    // 3. Revoke portal access preserves profile, membership_status, and role assignments
    await disablePortalAccess(created.profile.id);
    const afterRevoke = (await getMembersPage({ search: 'abigail.kargbo@example.org' })).items
      .find(p => p.id === created.profile.id);
    expect(afterRevoke).toBeDefined();
    expect(afterRevoke?.auth_user_id ?? null).toBeNull();
    expect(afterRevoke?.portal_access_status).toBe('not_invited');
    expect(afterRevoke?.membership_status).toBe('active');

    const dbAfterRevoke = JSON.parse(memoryStorage.getItem('faithconnect_db_v2') || '{}');
    expect(dbAfterRevoke.profile_role_assignments.some((r: any) => r.id === 'pra-abigail-1' && r.is_active)).toBe(true);

    // 4. Re-invite then simulate Auth user deletion (ON DELETE SET NULL parity)
    const reinvited = await enablePortalAccess(created.profile.id);
    const reinvitedAuthId = reinvited.portalInvite?.authUserId || '';
    expect(reinvitedAuthId).toBeTruthy();

    const deleteAuthRes = await supabase.auth.deleteUser(reinvitedAuthId);
    expect(deleteAuthRes.error).toBeNull();
    const afterAuthDelete = (await getMembersPage({ search: 'abigail.kargbo@example.org' })).items
      .find(p => p.id === created.profile.id);
    expect(afterAuthDelete).toBeDefined();
    expect(afterAuthDelete?.auth_user_id ?? null).toBeNull();
    expect(afterAuthDelete?.portal_access_status).toBe('not_invited');

    // 5. Archived members are blocked from portal provisioning, resend, status toggles, and sign-in
    const reinvitedBeforeArchive = await enablePortalAccess(created.profile.id);
    await updateMembershipStatus(created.profile.id, 'archived', { reason: 'Moved away' });
    await expect(resendPortalInvitation(created.profile.id)).rejects.toThrow();
    await expect(updatePortalAccountStatus(created.profile.id, 'suspended')).rejects.toThrow();
    await expect(disablePortalAccess(created.profile.id)).rejects.toThrow();
    const archivedSetup = await supabase.auth.completePasswordSetup({
      email: 'abigail.kargbo@example.org',
      setupToken: reinvitedBeforeArchive.portalInvite?.setupToken || '',
      newPassword: 'AnotherPassword!123'
    });
    expect(archivedSetup.error).toBeTruthy();

    // 6. Signed-in mock RBAC blocks non-privileged members from portal authorization & mutations
    await supabase.auth.signOut();
    await supabase.auth.signInWithPassword({ email: 'member@faithconnect.church', password: 'password123' });
    await expect(enablePortalAccess('mem-9')).rejects.toThrow();
    const unauthorizedAuthz = await supabase.rpc('authorize_member_portal_action', {
      p_profile_id: 'mem-9',
      p_action: 'invite',
      p_email: 'unauth.test@example.org'
    });
    expect(unauthorizedAuthz.error).toBeTruthy();

    // 7. Public signUp is disabled and creates no auth user, profile, or session
    await supabase.auth.signOut();
    const hijackSignUp = await supabase.auth.signUp({
      email: 'abigail.kargbo@example.org',
      password: 'Password123!'
    });
    expect(hijackSignUp.error?.message).toContain('Public self-registration is disabled');

    const selfSignUp = await supabase.auth.signUp({
      email: 'self.signup@example.org',
      password: 'Password123!',
      options: {
        data: {
          first_name: 'Self',
          last_name: 'Registrant',
          primary_role: 'super_admin'
        }
      }
    });
    expect(selfSignUp.error?.message).toContain('Public self-registration is disabled');
    expect(selfSignUp.data.user).toBeNull();
    expect(selfSignUp.data.session).toBeNull();
    const dbAfterSignUp = JSON.parse(memoryStorage.getItem('faithconnect_db_v2') || '{}');
    const signUpRow = dbAfterSignUp.profiles.find((p: any) => p.email === 'self.signup@example.org');
    expect(signUpRow).toBeUndefined();
    expect((dbAfterSignUp.audit_logs || []).some((a: any) => a.action === 'member.portal_access.resend')).toBe(true);
    expect((dbAfterSignUp.audit_logs || []).some((a: any) => a.action === 'member.portal_access.invitation_accepted')).toBe(true);
    expect((dbAfterSignUp.audit_logs || []).some((a: any) => a.action === 'member.portal_access.revoke')).toBe(true);
  });

  test('MEM-05 enforces branch-only member & branch-admin visibility while restricting church-wide district/branch filters to super_admin', async () => {
    // 1. Public self-registration is rejected cleanly without creating user or profile
    await supabase.auth.signOut();
    const publicSignUp = await supabase.auth.signUp({
      email: 'new.visitor@example.org',
      password: 'Password123!',
      options: { data: { first_name: 'New', last_name: 'Visitor' } }
    });
    expect(publicSignUp.error?.message).toContain('Public self-registration is disabled');
    expect(publicSignUp.data.user).toBeNull();
    const storedUsersAfter = JSON.parse(memoryStorage.getItem('faithconnect_auth_users_v2') || '{}');
    expect(storedUsersAfter['new.visitor@example.org']).toBeUndefined();

    // 2. Super admin can view all branches across all districts and filter by district & branch
    const superSignIn = await supabase.auth.signInWithPassword({
      email: 'admin@faithconnect.church',
      password: 'password123'
    });
    expect(superSignIn.error).toBeNull();

    const superAll = await getMembersPage({ limit: 100, offset: 0 });
    expect(superAll.items.some(m => m.branch_id === 'branch-1')).toBe(true);
    expect(superAll.items.some(m => m.branch_id === 'branch-2')).toBe(true);
    expect(superAll.items.some(m => m.branch_id === 'branch-3')).toBe(true);
    expect(superAll.items.some(m => m.branch_id === 'branch-4')).toBe(true);

    const superDist2 = await getMembersPage({ district_id: 'dist-2', limit: 100, offset: 0 });
    expect(superDist2.items.length).toBeGreaterThan(0);
    expect(superDist2.items.every(m => m.branch_id === 'branch-3')).toBe(true);

    const superDist1 = await getMembersPage({ district_id: 'dist-1', limit: 100, offset: 0 });
    expect(superDist1.items.some(m => m.branch_id === 'branch-1')).toBe(true);
    expect(superDist1.items.some(m => m.branch_id === 'branch-2')).toBe(true);
    expect(superDist1.items.every(m => m.branch_id === 'branch-1' || m.branch_id === 'branch-2')).toBe(true);

    const superBranch2 = await getMembersPage({ branch_id: 'branch-2', limit: 100, offset: 0 });
    expect(superBranch2.items.length).toBeGreaterThan(0);
    expect(superBranch2.items.every(m => m.branch_id === 'branch-2')).toBe(true);

    // 3. Church-wide admin (churchadmin seeded with scope_type='church') sees across districts & branches,
    //    while branch-scoped admin and branch-scoped pastor (branch-1) see ONLY own branch members.
    await supabase.auth.signOut();
    const churchAdminSignIn = await supabase.auth.signInWithPassword({
      email: 'churchadmin@faithconnect.church',
      password: 'password123'
    });
    expect(churchAdminSignIn.error).toBeNull();

    const churchAdminPage = await getMembersPage({ limit: 100, offset: 0 });
    expect(churchAdminPage.items.some(m => m.branch_id === 'branch-1')).toBe(true);
    expect(churchAdminPage.items.some(m => m.branch_id === 'branch-2')).toBe(true);
    expect(churchAdminPage.items.some(m => m.branch_id === 'branch-3')).toBe(true);
    expect((await getMembersPage({ district_id: 'dist-2', limit: 100, offset: 0 })).items.every(m => m.branch_id === 'branch-3')).toBe(true);

    // Narrow churchadmin to branch-1 only and verify strict branch isolation for branch-scoped admin.
    const dbKey = 'faithconnect_db_v2';
    const rawDb = memoryStorage.getItem(dbKey);
    expect(rawDb).not.toBeNull();
    const dbSnapshot = JSON.parse(rawDb!);
    const adminAssignment = dbSnapshot.profile_role_assignments.find((a: any) => a.profile_id === 'usr-role-admin-1');
    expect(adminAssignment).toBeDefined();
    adminAssignment.scope_type = 'branch';
    adminAssignment.branch_id = 'branch-1';
    adminAssignment.district_id = null;
    memoryStorage.setItem(dbKey, JSON.stringify(dbSnapshot));

    const branchAdminPage = await getMembersPage({ limit: 100, offset: 0 });
    expect(branchAdminPage.items.length).toBeGreaterThan(0);
    expect(branchAdminPage.items.every(m => m.branch_id === 'branch-1')).toBe(true);
    expect(branchAdminPage.items.some(m => m.branch_id === 'branch-2' || m.branch_id === 'branch-3' || m.branch_id === 'branch-4')).toBe(false);
    expect((await getMembersPage({ branch_id: 'branch-2', limit: 100, offset: 0 })).totalCount).toBe(0);
    expect((await getMembersPage({ district_id: 'dist-2', limit: 100, offset: 0 })).totalCount).toBe(0);
    expect((await getMembers()).every(m => m.branch_id === 'branch-1')).toBe(true);

    // Narrow pastor to branch-1 (mock seeds default to church scope) to verify branch-scoped pastor isolation.
    const pastorDbRaw = memoryStorage.getItem(dbKey);
    expect(pastorDbRaw).not.toBeNull();
    const pastorDb = JSON.parse(pastorDbRaw!);
    const pastorAssignment = pastorDb.profile_role_assignments.find((a: any) => a.profile_id === 'usr-pastor-1');
    expect(pastorAssignment).toBeDefined();
    pastorAssignment.scope_type = 'branch';
    pastorAssignment.branch_id = 'branch-1';
    pastorAssignment.district_id = null;
    memoryStorage.setItem(dbKey, JSON.stringify(pastorDb));

    await supabase.auth.signOut();
    const pastorSignIn = await supabase.auth.signInWithPassword({
      email: 'pastor@faithconnect.church',
      password: 'password123'
    });
    expect(pastorSignIn.error).toBeNull();
    const pastorPage = await getMembersPage({ limit: 100, offset: 0 });
    expect(pastorPage.items.length).toBeGreaterThan(0);
    expect(pastorPage.items.every(m => m.branch_id === 'branch-1')).toBe(true);
    expect((await getMembersPage({ branch_id: 'branch-3', limit: 100, offset: 0 })).totalCount).toBe(0);

    // 4. Ordinary member in branch-1 sees ONLY active members in branch-1, no cross-branch leaks, no archived
    await supabase.auth.signOut();
    const memberSignIn = await supabase.auth.signInWithPassword({
      email: 'member@faithconnect.church',
      password: 'password123'
    });
    expect(memberSignIn.error).toBeNull();

    const memberPage = await getMembersPage({ limit: 100, offset: 0 });
    expect(memberPage.items.length).toBeGreaterThan(0);
    expect(memberPage.items.every(m => m.branch_id === 'branch-1' && (m.membership_status || 'active') !== 'archived')).toBe(true);
    expect(memberPage.items.some(m => m.branch_id === 'branch-2' || m.branch_id === 'branch-3' || m.branch_id === 'branch-4')).toBe(false);
    expect((await getMembersPage({ branch_id: 'branch-2', limit: 100, offset: 0 })).totalCount).toBe(0);
    expect((await getMembersPage({ district_id: 'dist-2', limit: 100, offset: 0 })).totalCount).toBe(0);
    expect((await getMembersPage({ show_archived: true, limit: 100, offset: 0 })).totalCount).toBe(0);
    expect((await getMembers()).every(m => m.branch_id === 'branch-1')).toBe(true);
  });
});

