import type { AppRole, MembershipStatus, PortalAccessLifecycle, PortalAccountStatus, Profile } from './types';
import {
  SELF_SERVICE_PROFILE_FIELDS,
  SelfProfileUpdateInput,
  mapCanonicalProfileToProfile,
  mapProfileInputToCanonicalInsert,
  mapProfileInputToCanonicalUpdate,
  mapSelfProfileInputToCanonicalUpdate
} from './memberProfileMapper';
import { supabase, recordMockMemberAuditLog } from './supabaseClient';
import { supabaseDataClient, supabaseMemberIntegrationEnabled, supabaseAuthEnabled } from './supabaseIntegration';

function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // RFC 4122 v4 fallback for browsers without crypto.randomUUID.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, character => {
    const random = Math.floor(Math.random() * 16);
    return (character === 'x' ? random : (random & 0x3) | 0x8).toString(16);
  });
}

function requireLiveMemberWriteClient() {
  if (!supabaseAuthEnabled) {
    throw new Error('Secure member writes require a real Supabase Auth session. Mock development login cannot authorize live database writes.');
  }
  if (!supabaseDataClient) {
    throw new Error('Supabase is enabled but its URL or publishable key is missing.');
  }
  return supabaseDataClient;
}

type LivePortalAction = 'invite' | 'resend' | 'activate' | 'suspend' | 'revoke';

async function invokeLivePortalAction(
  profileId: string,
  action: LivePortalAction,
  email?: string
): Promise<any> {
  const client = requireLiveMemberWriteClient();
  const { data, error } = await client.functions.invoke('member-portal-access', {
    body: { profileId, action, ...(email ? { email } : {}) }
  });
  if (error) throw error;
  if (!data) throw new Error('The portal access service returned no result.');
  if (data.error) throw new Error(data.error);
  return data;
}

async function getLiveMemberProfile(profileId: string): Promise<Profile> {
  const client = requireLiveMemberWriteClient();
  const { data, error } = await client
    .from('profiles')
    .select('id,auth_user_id,branch_id,first_name,last_name,email,phone,gender,avatar_url,portal_access_status,membership_status,membership_date,created_at,is_baptized,baptism_date,baptized_by_profile_id,baptized_by_name_snapshot,date_of_birth,marital_status,marriage_date,record_status')
    .eq('id', profileId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Member directory record not found after the portal access operation.');

  const roleReadTime = new Date().toISOString();
  const { data: roleRows, error: roleError } = await client
    .from('profile_role_assignments')
    .select('profile_id,roles(name)')
    .eq('profile_id', profileId)
    .eq('is_active', true)
    .lte('assigned_at', roleReadTime)
    .or(`expires_at.is.null,expires_at.gt.${roleReadTime}`)
    .order('assigned_at', { ascending: false });
  if (roleError) throw roleError;

  const firstRole = roleRows?.[0] as any;
  const roleName = Array.isArray(firstRole?.roles)
    ? firstRole.roles[0]?.name
    : firstRole?.roles?.name;

  return {
    ...toDirectoryProfile(data),
    primary_role: (roleName || 'member') as AppRole
  };
}

function mergePortalActionResult(
  profile: Profile,
  action: LivePortalAction,
  result: any
): Profile {
  const fallbackStatus = {
    invite: 'invited',
    resend: 'invited',
    activate: 'active',
    suspend: 'suspended',
    revoke: 'not_invited'
  } as const;
  const portalStatus = result?.profile?.portal_access_status || fallbackStatus[action];
  const returnedAuthUserId = result?.profile?.auth_user_id;
  const authUserId = returnedAuthUserId !== undefined
    ? returnedAuthUserId
    : action === 'revoke' ? null : profile.auth_user_id;
  const returnedEmail = result?.profile?.email;

  return {
    ...profile,
    auth_user_id: authUserId,
    ...(returnedEmail ? { email: returnedEmail } : {}),
    portal_access_status: portalStatus,
    status: portalStatus === 'active' || portalStatus === 'suspended'
      ? portalStatus
      : undefined
  };
}

function unwrapRpcProfile(data: any): Profile {
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error('The member directory operation returned no saved profile.');
  return toDirectoryProfile(row);
}

function toDirectoryProfile(row: any): Profile {
  // New mock records use the canonical shape; this fallback keeps seeded legacy
  // demo records readable until the mock-data migration is completed.
  if (row && 'portal_access_status' in row) {
    return mapCanonicalProfileToProfile(row);
  }
  return {
    ...row,
    id: row.id,
    primary_role: row.primary_role || 'member',
    branch_id: row.branch_id ?? null,
    email: row.email ?? '',
    phone: row.phone ?? '',
    portal_access_status: row.portal_access_status ??
      (row.auth_user_id ? (row.status === 'suspended' ? 'suspended' : 'active') : 'not_invited')
  } as Profile;
}

/** Accepts only real calendar dates in the canonical YYYY-MM-DD format. */
function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00.000Z');
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function validateOptionalDate(value: string | undefined, fieldLabel: string): void {
  if (value && !isValidIsoDate(value)) {
    throw new Error(fieldLabel + ' must be a valid date in YYYY-MM-DD format.');
  }
}

export function normalizeMemberEmail(value: string | undefined): string {
  const normalized = value?.trim().toLowerCase() || '';
  if (normalized && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    throw new Error('Enter a valid email address.');
  }
  return normalized;
}

function validateMemberAttributes(input: {
  gender?: Profile['gender'];
  is_baptized?: boolean;
  baptism_date?: string;
  date_of_birth?: string;
  marital_status?: Profile['marital_status'];
  marriage_date?: string;
  membership_status?: MembershipStatus;
  portal_status?: PortalAccountStatus;
}): void {
  if (input.gender && !['male', 'female', 'other'].includes(input.gender)) {
    throw new Error('Invalid gender value.');
  }
  if (input.marital_status && !['Single', 'Married', 'Widowed', 'Divorced'].includes(input.marital_status)) {
    throw new Error('Invalid marital status.');
  }
  if (
    input.membership_status &&
    !['active', 'inactive', 'suspended', 'transferred', 'archived'].includes(input.membership_status)
  ) {
    throw new Error('Invalid membership status.');
  }
  if (input.portal_status && !['active', 'suspended', 'archived'].includes(input.portal_status)) {
    throw new Error('Invalid portal account status.');
  }
  validateOptionalDate(input.baptism_date, 'Baptism date');
  validateOptionalDate(input.date_of_birth, 'Date of birth');
  validateOptionalDate(input.marriage_date, 'Marriage date');
  if (input.date_of_birth && input.date_of_birth > new Date().toISOString().slice(0, 10)) {
    throw new Error('Date of birth cannot be in the future.');
  }
  if (input.is_baptized === false && input.baptism_date) {
    throw new Error('A baptism date cannot be set when the member is not baptized.');
  }
}

export function hasPortalAccess(person: Pick<Profile, 'auth_user_id'> | null | undefined): boolean {
  return Boolean(person?.auth_user_id);
}

/**
 * Returns the canonical congregation member directory from `profiles`.
 * Includes all church members whether or not they have portal login access.
 */
export async function getMembers(): Promise<Profile[]> {
  if (supabaseMemberIntegrationEnabled && supabaseAuthEnabled) {
    if (!supabaseDataClient) throw new Error('Supabase is enabled but its URL or publishable key is missing.');
    // Keep the live directory projection to the fields required by the
    // directory view model. RLS remains the authority for which rows are visible.
    const { data, error } = await supabaseDataClient
      .from('profiles')
      .select('id,auth_user_id,branch_id,first_name,last_name,email,phone,gender,avatar_url,portal_access_status,membership_status,membership_date,created_at,is_baptized,baptism_date,baptized_by_profile_id,baptized_by_name_snapshot,date_of_birth,marital_status,marriage_date,record_status')
      .order('first_name', { ascending: true });
    if (error) throw error;

    const profiles = (data || []).map(row => toDirectoryProfile(row));
    if (profiles.length === 0) return [];
    const roleReadTime = new Date().toISOString();
    const { data: roleRows, error: roleError } = await supabaseDataClient
      .from('profile_role_assignments')
      .select('profile_id,roles(name)')
      .in('profile_id', profiles.map(person => person.id))
      .eq('is_active', true)
      .lte('assigned_at', roleReadTime)
      .or(`expires_at.is.null,expires_at.gt.${roleReadTime}`)
      .order('assigned_at', { ascending: false });
    if (roleError) throw roleError;

    const roleByProfile = new Map<string, AppRole>();
    for (const item of roleRows || []) {
      const role = Array.isArray((item as any).roles)
        ? (item as any).roles[0]?.name
        : (item as any).roles?.name;
      if (role && !roleByProfile.has(item.profile_id)) {
        roleByProfile.set(item.profile_id, role as AppRole);
      }
    }
    return profiles.map(person => ({
      ...person,
      primary_role: roleByProfile.get(person.id) || 'member'
    }));
  }

  const { data: sessionData } = await supabase.auth.getSession();
  if (sessionData?.session?.user?.id) {
    const items: Profile[] = [];
    let offset = 0;
    const limit = 100;
    while (true) {
      const page = await getMembersPage({ limit, offset });
      items.push(...page.items);
      if (items.length >= page.totalCount || page.items.length < limit) {
        break;
      }
      offset += limit;
    }
    return items;
  }

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .order('first_name', { ascending: true });

  if (error) throw error;
  return (data || []).map(toDirectoryProfile);
}

export interface MemberDirectoryPageQuery {
  search?: string;
  membership_status?: MembershipStatus | 'all';
  portal_access?: 'all' | 'enabled' | 'disabled' | PortalAccessLifecycle;
  branch_id?: string | null;
  district_id?: string | null;
  standalone_only?: boolean;
  baptism_filter?: 'all' | 'baptized' | 'unbaptized';
  role_id?: string | null;
  role_name?: AppRole | 'all';
  show_archived?: boolean;
  limit?: number;
  offset?: number;
}

export interface MemberDirectoryPageResult {
  items: Profile[];
  totalCount: number;
  visibleTotal: number;
  portalEnabledTotal: number;
  baptizedTotal: number;
  limit: number;
  offset: number;
}

function normalizeDirectoryPageResult(payload: any, fallbackLimit: number, fallbackOffset: number): MemberDirectoryPageResult {
  const rawItems = Array.isArray(payload?.items) ? payload.items : [];
  const items = rawItems.map((row: any) => ({
    ...toDirectoryProfile(row),
    primary_role: (row?.primary_role || 'member') as AppRole
  }));
  return {
    items,
    totalCount: Number(payload?.total_count ?? items.length),
    visibleTotal: Number(payload?.visible_total ?? items.length),
    portalEnabledTotal: Number(payload?.portal_enabled_total ?? 0),
    baptizedTotal: Number(payload?.baptized_total ?? 0),
    limit: Number(payload?.limit ?? fallbackLimit),
    offset: Number(payload?.offset ?? fallbackOffset)
  };
}

/**
 * Paginated, filtered congregation directory lookup.
 * Uses `search_member_directory` RPC in live mode and when signed in to mock mode.
 */
export async function getMembersPage(
  query: MemberDirectoryPageQuery = {}
): Promise<MemberDirectoryPageResult> {
  const limit = Math.min(Math.max(Number(query.limit ?? 25), 1), 100);
  const offset = Math.max(Number(query.offset ?? 0), 0);
  const rpcArgs = {
    p_search: query.search?.trim() || null,
    p_membership_status: query.membership_status && query.membership_status !== 'all' ? query.membership_status : null,
    p_portal_access: query.portal_access && query.portal_access !== 'all' ? query.portal_access : null,
    p_branch_id: query.branch_id || null,
    p_district_id: query.district_id || null,
    p_standalone_only: Boolean(query.standalone_only),
    p_baptism_filter: query.baptism_filter && query.baptism_filter !== 'all' ? query.baptism_filter : null,
    p_role_id: query.role_id || null,
    p_role_name: query.role_name && query.role_name !== 'all' ? query.role_name : null,
    p_show_archived: Boolean(query.show_archived),
    p_limit: limit,
    p_offset: offset
  };

  if (supabaseMemberIntegrationEnabled && supabaseAuthEnabled) {
    if (!supabaseDataClient) throw new Error('Supabase is enabled but its URL or publishable key is missing.');
    const { data, error } = await (supabaseDataClient as any).rpc('search_member_directory', rpcArgs);
    if (error) throw error;
    return normalizeDirectoryPageResult(data, limit, offset);
  }

  const { data: sessionData } = await supabase.auth.getSession();
  if (sessionData?.session?.user?.id) {
    const { data, error } = await supabase.rpc('search_member_directory', rpcArgs);
    if (error) throw error;
    return normalizeDirectoryPageResult(data, limit, offset);
  }

  // Unauthenticated unit-test fallback over local mock tables
  const [{ data: profilesData, error: profilesErr }, { data: branchesData }, { data: assignmentsData }, { data: rolesData }] = await Promise.all([
    supabase.from('profiles').select('*'),
    supabase.from('church_branches').select('id,district_id'),
    supabase.from('profile_role_assignments').select('*'),
    supabase.from('roles').select('id,name,is_active')
  ]);
  if (profilesErr) throw profilesErr;

  const branchesById = new Map<string, any>((branchesData || []).map((b: any) => [b.id, b]));
  const rolesById = new Map<string, any>((rolesData || []).map((r: any) => [r.id, r]));
  const nowTs = Date.now();
  const activeAssignments = (assignmentsData || []).filter((a: any) =>
    a.is_active &&
    (!a.assigned_at || new Date(a.assigned_at).getTime() <= nowTs) &&
    (!a.expires_at || new Date(a.expires_at).getTime() > nowTs) &&
    rolesById.get(a.role_id)?.is_active
  );

  const enriched = ((profilesData || []) as any[]).map(raw => {
    const mapped = toDirectoryProfile(raw);
    const matching = activeAssignments
      .filter((a: any) => a.profile_id === mapped.id)
      .sort((a: any, b: any) => String(b.assigned_at || '').localeCompare(String(a.assigned_at || '')));
    const resolvedRole = matching.length > 0
      ? (rolesById.get(matching[0].role_id)?.name as AppRole | undefined) || 'member'
      : 'member';
    return {
      profile: { ...mapped, primary_role: resolvedRole },
      recordStatus: raw.record_status || 'active',
      districtId: mapped.branch_id ? (branchesById.get(mapped.branch_id)?.district_id ?? null) : null
    };
  });

  const activeAll = enriched.filter(
    item => item.recordStatus === 'active' && (item.profile.membership_status || 'active') !== 'archived'
  );
  const visibleTotal = activeAll.length;
  const portalEnabledTotal = activeAll.filter(item => Boolean(item.profile.auth_user_id)).length;
  const baptizedTotal = activeAll.filter(item => Boolean(item.profile.is_baptized)).length;

  const searchLower = rpcArgs.p_search ? rpcArgs.p_search.toLowerCase() : '';
  const filtered = enriched
    .filter(item => {
      const p = item.profile;
      const isArchived = item.recordStatus === 'archived' || p.membership_status === 'archived';
      if (rpcArgs.p_show_archived || rpcArgs.p_membership_status === 'archived') {
        if (!isArchived) return false;
      } else if (isArchived) {
        return false;
      }
      if (rpcArgs.p_membership_status && rpcArgs.p_membership_status !== 'archived' && p.membership_status !== rpcArgs.p_membership_status) {
        return false;
      }
      if (rpcArgs.p_portal_access) {
        if (rpcArgs.p_portal_access === 'enabled' && !p.auth_user_id) return false;
        if (rpcArgs.p_portal_access === 'disabled' && p.auth_user_id) return false;
        if (
          ['not_invited', 'invited', 'active', 'suspended'].includes(rpcArgs.p_portal_access) &&
          p.portal_access_status !== rpcArgs.p_portal_access
        ) {
          return false;
        }
      }
      if (rpcArgs.p_branch_id && p.branch_id !== rpcArgs.p_branch_id) return false;
      if (rpcArgs.p_district_id && item.districtId !== rpcArgs.p_district_id) return false;
      if (rpcArgs.p_standalone_only && !(p.branch_id && !item.districtId)) return false;
      if (rpcArgs.p_baptism_filter === 'baptized' && !p.is_baptized) return false;
      if (rpcArgs.p_baptism_filter === 'unbaptized' && p.is_baptized) return false;
      if (rpcArgs.p_role_id && !activeAssignments.some((a: any) => a.profile_id === p.id && a.role_id === rpcArgs.p_role_id)) {
        return false;
      }
      if (rpcArgs.p_role_name && p.primary_role !== rpcArgs.p_role_name &&
          !activeAssignments.some((a: any) => a.profile_id === p.id && rolesById.get(a.role_id)?.name === rpcArgs.p_role_name)) {
        return false;
      }
      if (searchLower) {
        const fullName = `${p.first_name} ${p.last_name}`.toLowerCase();
        if (
          !fullName.includes(searchLower) &&
          !(p.email || '').toLowerCase().includes(searchLower) &&
          !(p.phone || '').toLowerCase().includes(searchLower)
        ) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => {
      const fn = a.profile.first_name.toLowerCase().localeCompare(b.profile.first_name.toLowerCase());
      if (fn !== 0) return fn;
      const ln = a.profile.last_name.toLowerCase().localeCompare(b.profile.last_name.toLowerCase());
      if (ln !== 0) return ln;
      return a.profile.id.localeCompare(b.profile.id);
    });

  return {
    items: filtered.slice(offset, offset + limit).map(entry => entry.profile),
    totalCount: filtered.length,
    visibleTotal,
    portalEnabledTotal,
    baptizedTotal,
    limit,
    offset
  };
}

export interface PortalInvitationInfo {
  authUserId: string;
  email: string;
  setupToken: string;
  setupUrl: string;
  alreadyActivated: boolean;
  delivery_method?: 'email' | 'mock';
}

export interface UnifiedMemberRegistrationInput {
  first_name: string;
  last_name: string;
  branch_id: string;
  membership_date: string;
  membership_status?: MembershipStatus;
  gender?: Profile['gender'];
  email?: string;
  phone?: string;
  avatar_url?: string;
  is_baptized?: boolean;
  baptism_date?: string;
  baptized_by?: string;
  date_of_birth?: string;
  marital_status?: Profile['marital_status'];
  marriage_date?: string;
  enable_portal_access?: boolean;
  /** @deprecated Ignored at runtime; roles live exclusively in profile_role_assignments. */
  primary_role?: AppRole;
  portal_status?: PortalAccountStatus;
}

export interface UnifiedMemberSaveResult {
  profile: Profile;
  portalInvite?: PortalInvitationInfo;
}

async function assertUniqueContactDetails(
  email: string,
  phone: string,
  excludePersonId?: string
): Promise<void> {
  const { data: existingProfiles, error } = await supabase.from('profiles').select('*');
  if (error) throw error;

  const activeList = ((existingProfiles || []) as Profile[]).filter(
    p => (p as any).record_status !== 'archived' && (p.membership_status || 'active') !== 'archived'
  );
  if (email) {
    const duplicateEmail = activeList.find(
      p => p.id !== excludePersonId && (p.email || '').trim().toLowerCase() === email
    );
    if (duplicateEmail) {
      throw new Error('A member with this email address is already registered.');
    }
  }

  const normalizedPhone = phone.replace(/[^0-9+]/g, '');
  if (normalizedPhone.length > 5) {
    const duplicatePhone = activeList.find(p => {
      if (p.id === excludePersonId || !p.phone) return false;
      const other = p.phone.replace(/[^0-9+]/g, '');
      return other.length > 5 && other === normalizedPhone;
    });
    if (duplicatePhone) {
      throw new Error('A member with this phone number is already registered.');
    }
  }
}

/**
 * Registers a person once in the canonical `profiles` directory.
 * Portal access is optional (`auth_user_id` remains null when disabled).
 * Never stores plaintext passwords on `profiles`.
 */
export async function registerUnifiedMember(
  input: UnifiedMemberRegistrationInput
): Promise<UnifiedMemberSaveResult> {
  const firstName = input.first_name?.trim() || '';
  const lastName = input.last_name?.trim() || '';
  const branchId = input.branch_id?.trim() || '';
  const membershipDate = input.membership_date?.trim() || '';
  const phone = input.phone?.trim() || '';
  const enablePortal = Boolean(input.enable_portal_access);

  if (!firstName || !lastName) throw new Error('First name and last name are required.');
  if (!branchId) throw new Error('A branch is required.');
  if (!isValidIsoDate(membershipDate)) {
    throw new Error('A valid membership date is required (YYYY-MM-DD).');
  }

  validateMemberAttributes({
    gender: input.gender,
    is_baptized: input.is_baptized,
    baptism_date: input.baptism_date,
    date_of_birth: input.date_of_birth,
    marital_status: input.marital_status,
    marriage_date: input.marriage_date,
    membership_status: input.membership_status,
    portal_status: input.portal_status
  });

  const email = normalizeMemberEmail(input.email);
  if (enablePortal && !email) {
    throw new Error('A valid email address is required when Portal Access is enabled.');
  }

  if (supabaseMemberIntegrationEnabled && supabaseAuthEnabled) {
    const client = requireLiveMemberWriteClient();
    const canonical = mapProfileInputToCanonicalInsert({
      first_name: firstName,
      last_name: lastName,
      branch_id: branchId,
      membership_date: membershipDate,
      membership_status: input.membership_status || 'active',
      email,
      phone,
      gender: input.gender || 'other',
      avatar_url: input.avatar_url || null,
      is_baptized: Boolean(input.is_baptized),
      baptism_date: input.is_baptized ? (input.baptism_date || null) : null,
      baptized_by_name_snapshot: input.is_baptized ? (input.baptized_by?.trim() || null) : null,
      date_of_birth: input.date_of_birth || null,
      marital_status: input.marital_status || null,
      marriage_date: input.marital_status === 'Married' ? (input.marriage_date || null) : null
    });
    const memberPayload = {
      first_name: canonical.first_name,
      last_name: canonical.last_name,
      branch_id: canonical.branch_id,
      email: canonical.email,
      phone: canonical.phone,
      gender: canonical.gender,
      avatar_url: canonical.avatar_url,
      membership_date: canonical.membership_date,
      membership_status: canonical.membership_status,
      is_baptized: canonical.is_baptized,
      baptism_date: canonical.baptism_date,
      baptized_by_profile_id: canonical.baptized_by_profile_id,
      baptized_by_name_snapshot: canonical.baptized_by_name_snapshot,
      date_of_birth: canonical.date_of_birth,
      marital_status: canonical.marital_status,
      marriage_date: canonical.marriage_date
    };
    const { data, error } = await (client as any).rpc('create_member_profile', {
      p_member: memberPayload
    });
    if (error) throw error;
    const createdProfile = unwrapRpcProfile(data);
    if (!enablePortal) return { profile: createdProfile };

    try {
      const invitation = await invokeLivePortalAction(createdProfile.id, 'invite', email);
      const profile = mergePortalActionResult(createdProfile, 'invite', invitation);
      return {
        profile,
        ...(invitation.invitationSent ? {
          portalInvite: {
            authUserId: invitation.profile?.auth_user_id || '',
            email,
            setupToken: '',
            setupUrl: '',
            alreadyActivated: false,
            delivery_method: 'email' as const
          }
        } : {})
      };
    } catch (inviteError) {
      throw new Error(
        `Member record was saved, but portal invitation failed: ${inviteError instanceof Error ? inviteError.message : 'Unknown invitation error'} You can retry Portal Access from the member record.`
      );
    }
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const mockCanonical = mapProfileInputToCanonicalInsert({
    first_name: firstName,
    last_name: lastName,
    branch_id: branchId,
    membership_date: membershipDate,
    membership_status: input.membership_status || 'active',
    email,
    phone,
    gender: input.gender || 'other',
    avatar_url: input.avatar_url || null,
    is_baptized: Boolean(input.is_baptized),
    baptism_date: input.is_baptized ? (input.baptism_date || null) : null,
    baptized_by_name_snapshot: input.is_baptized ? (input.baptized_by?.trim() || null) : null,
    date_of_birth: input.date_of_birth || null,
    marital_status: input.marital_status || null,
    marriage_date: input.marital_status === 'Married' ? (input.marriage_date || null) : null
  });

  let savedRow: any;
  if (sessionData?.session?.user?.id) {
    const { data, error } = await supabase.rpc('create_member_profile', {
      p_member: {
        first_name: mockCanonical.first_name,
        last_name: mockCanonical.last_name,
        branch_id: mockCanonical.branch_id,
        email: mockCanonical.email,
        phone: mockCanonical.phone,
        gender: mockCanonical.gender,
        avatar_url: mockCanonical.avatar_url || `https://picsum.photos/seed/${createUuid()}/200`,
        membership_date: mockCanonical.membership_date,
        membership_status: mockCanonical.membership_status,
        is_baptized: mockCanonical.is_baptized,
        baptism_date: mockCanonical.baptism_date,
        baptized_by_profile_id: mockCanonical.baptized_by_profile_id,
        baptized_by_name_snapshot: mockCanonical.baptized_by_name_snapshot,
        date_of_birth: mockCanonical.date_of_birth,
        marital_status: mockCanonical.marital_status,
        marriage_date: mockCanonical.marriage_date
      }
    });
    if (error) throw error;
    savedRow = data;
  } else {
    const { data: branch, error: branchError } = await supabase
      .from('church_branches')
      .select('id,status')
      .eq('id', branchId)
      .maybeSingle();
    if (branchError) throw branchError;
    if (!branch) throw new Error('The selected branch does not exist.');
    if ((branch as any).status && (branch as any).status !== 'active') {
      throw new Error('The selected branch is inactive and cannot accept new members.');
    }

    await assertUniqueContactDetails(email, phone);

    const personId = createUuid();
    const newProfilePayload = {
      id: personId,
      ...mockCanonical,
      avatar_url: mockCanonical.avatar_url || `https://picsum.photos/seed/${personId}/200`
    };

    const { data: inserted, error: insertError } = await supabase
      .from('profiles')
      .insert(newProfilePayload)
      .select('*')
      .single();

    if (insertError) throw insertError;
    savedRow = Array.isArray(inserted) ? inserted[0] : inserted;
    recordMockMemberAuditLog({
      action: 'member.profile.created',
      entityId: savedRow.id,
      branchId: savedRow.branch_id ?? null,
      details: {
        membership_status: savedRow.membership_status,
        record_status: savedRow.record_status,
        membership_date: savedRow.membership_date,
        portal_access_status: savedRow.portal_access_status
      }
    });
  }

  const savedProfile = toDirectoryProfile(savedRow);
  if (!savedProfile) throw new Error('The member directory record was not created.');

  if (!enablePortal) {
    return { profile: savedProfile };
  }

  if (!supabase.auth.provisionPortalAccess) {
    throw new Error('Portal access provisioning requires an active Supabase connection or mock mode.');
  }
  const { data: inviteData, error: inviteError } = await supabase.auth.provisionPortalAccess({
    profileId: savedProfile.id,
    email,
    firstName,
    lastName
  });

  if (inviteError || !inviteData) {
    // The church member is already saved. Never delete a person record because
    // the optional portal invitation failed; an administrator can retry later.
    throw new Error(
      `Member record was saved, but portal access could not be enabled: ${inviteError?.message || 'Unknown invitation error'} You can enable Portal Access later from the member record.`
    );
  }

  const { data: refreshed } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', savedProfile.id)
    .maybeSingle();

  return {
    profile: toDirectoryProfile(refreshed || { ...savedRow, auth_user_id: inviteData.authUserId, portal_access_status: 'invited' }),
    portalInvite: inviteData
  };
}

export interface MembershipStatusChangeOptions {
  reason?: string;
  effectiveDate?: string;
}

function validateMembershipTransitionRequest(
  currentStatus: MembershipStatus,
  nextStatus: MembershipStatus,
  options?: MembershipStatusChangeOptions
): { reason: string | null; effectiveDate: string } {
  validateMemberAttributes({ membership_status: nextStatus });
  if (nextStatus === 'transferred') {
    throw new Error('Member transfers must use the approved member transfer workflow.');
  }
  const reason = options?.reason?.trim() || null;
  if (reason && reason.length > 500) {
    throw new Error('Membership status reason must not exceed 500 characters.');
  }
  const todayIso = new Date().toISOString().slice(0, 10);
  const effectiveDate = options?.effectiveDate?.trim() || todayIso;
  if (!isValidIsoDate(effectiveDate) || effectiveDate > todayIso) {
    throw new Error('Effective date cannot be in the future.');
  }
  if (currentStatus === nextStatus) {
    throw new Error(`Member is already in the ${nextStatus} membership status.`);
  }
  if (currentStatus === 'archived') {
    if (nextStatus !== 'active' && nextStatus !== 'inactive') {
      throw new Error('Archived membership records must be restored to active or inactive before other transitions.');
    }
    if (!reason) {
      throw new Error('A reason is required when restoring an archived membership record.');
    }
  } else if (currentStatus === 'transferred') {
    if (nextStatus !== 'active' && nextStatus !== 'inactive' && nextStatus !== 'archived') {
      throw new Error('Transferred members must be restored to active or inactive before suspension.');
    }
  }
  if ((nextStatus === 'suspended' || nextStatus === 'archived') && !reason) {
    throw new Error('A reason is required when suspending or archiving a membership record.');
  }
  return { reason, effectiveDate };
}

export interface UnifiedMemberUpdateInput {
  first_name: string;
  last_name: string;
  branch_id?: string;
  gender?: Profile['gender'];
  email?: string;
  phone?: string;
  avatar_url?: string;
  membership_status?: MembershipStatus;
  membership_status_reason?: string;
  membership_status_effective_date?: string;
  membership_date?: string;
  is_baptized?: boolean;
  baptism_date?: string;
  baptized_by?: string;
  date_of_birth?: string;
  marital_status?: Profile['marital_status'];
  marriage_date?: string;
  /** @deprecated Ignored at runtime; roles live exclusively in profile_role_assignments. */
  primary_role?: AppRole;
  portal_status?: PortalAccountStatus;
  enable_portal_access?: boolean;
}

/**
 * Single unified update for a person in `profiles`.
 * Routes profile field edits through `update_member_profile` and routes any
 * explicit membership lifecycle transition through `update_member_membership_status`.
 * Keeps membership lifecycle and portal-account lifecycle independent.
 */
export async function updateUnifiedMember(
  personId: string,
  input: UnifiedMemberUpdateInput
): Promise<UnifiedMemberSaveResult> {
  if (!personId.trim()) throw new Error('A member ID is required.');
  const firstName = input.first_name?.trim() || '';
  const lastName = input.last_name?.trim() || '';
  if (!firstName || !lastName) throw new Error('First name and last name are required.');

  if (input.membership_date !== undefined && !isValidIsoDate(input.membership_date)) {
    throw new Error('A valid membership date is required (YYYY-MM-DD).');
  }

  validateMemberAttributes({
    gender: input.gender,
    is_baptized: input.is_baptized,
    baptism_date: input.baptism_date,
    date_of_birth: input.date_of_birth,
    marital_status: input.marital_status,
    marriage_date: input.marriage_date,
    membership_status: input.membership_status,
    portal_status: input.portal_status
  });

  const liveMemberDirectoryEnabled = supabaseMemberIntegrationEnabled && supabaseAuthEnabled;
  const readClient = liveMemberDirectoryEnabled
    ? requireLiveMemberWriteClient()
    : supabase;
  const { data: existing, error: lookupError } = await readClient
    .from('profiles')
    .select(liveMemberDirectoryEnabled
      ? 'id,auth_user_id,branch_id,first_name,last_name,email,phone,gender,avatar_url,portal_access_status,membership_status,membership_date,created_at,is_baptized,baptism_date,baptized_by_profile_id,baptized_by_name_snapshot,date_of_birth,marital_status,marriage_date,record_status'
      : '*')
    .eq('id', personId)
    .maybeSingle();
  if (lookupError) throw lookupError;
  if (!existing) throw new Error('Member directory record not found.');

  const current = liveMemberDirectoryEnabled
    ? await getLiveMemberProfile(personId)
    : toDirectoryProfile(existing);
  const email = input.email !== undefined ? normalizeMemberEmail(input.email) : (current.email || '');
  const phone = input.phone !== undefined ? input.phone.trim() : (current.phone || '');

  if (input.branch_id !== undefined && input.branch_id !== current.branch_id && current.branch_id !== null) {
    throw new Error('A member’s branch can only be changed through the approved member transfer workflow.');
  }
  if (current.auth_user_id && input.email !== undefined && email !== (current.email || '')) {
    throw new Error('This member has portal access. Update the login email through the portal account workflow to keep both records synchronized.');
  }
  if (input.enable_portal_access && !email) {
    throw new Error('A valid email address is required when Portal Access is enabled.');
  }

  const shouldTransitionMembership =
    input.membership_status !== undefined &&
    input.membership_status !== (current.membership_status || 'active');
  if (shouldTransitionMembership) {
    validateMembershipTransitionRequest(
      current.membership_status || 'active',
      input.membership_status!,
      {
        reason: input.membership_status_reason,
        effectiveDate: input.membership_status_effective_date
      }
    );
  }

  if (!(supabaseMemberIntegrationEnabled && supabaseAuthEnabled) && input.branch_id) {
    const { data: branch, error: branchError } = await supabase
      .from('church_branches')
      .select('id,status')
      .eq('id', input.branch_id)
      .maybeSingle();
    if (branchError) throw branchError;
    if (!branch) throw new Error('The selected branch does not exist.');
    if (input.branch_id !== current.branch_id && (branch as any).status && (branch as any).status !== 'active') {
      throw new Error('The selected branch is inactive and cannot accept new members.');
    }
  }

  const { data: mockSessionData } = !liveMemberDirectoryEnabled
    ? await supabase.auth.getSession()
    : { data: { session: null } };

  if (!liveMemberDirectoryEnabled && !mockSessionData?.session?.user?.id) {
    await assertUniqueContactDetails(email, phone, personId);
  }

  const updates = mapProfileInputToCanonicalUpdate({
    first_name: firstName,
    last_name: lastName,
    email,
    phone,
    ...(input.branch_id !== undefined ? { branch_id: input.branch_id } : {}),
    ...(input.gender !== undefined ? { gender: input.gender } : {}),
    ...(input.avatar_url !== undefined ? { avatar_url: input.avatar_url } : {}),
    ...(input.membership_date !== undefined ? { membership_date: input.membership_date } : {}),
    ...(input.is_baptized !== undefined ? { is_baptized: input.is_baptized } : {}),
    ...(input.is_baptized !== undefined ? {
      baptism_date: input.is_baptized ? (input.baptism_date || null) : null,
      baptized_by_name_snapshot: input.is_baptized ? (input.baptized_by?.trim() || null) : null
    } : {}),
    ...(input.date_of_birth !== undefined ? { date_of_birth: input.date_of_birth || null } : {}),
    ...(input.marital_status !== undefined ? { marital_status: input.marital_status } : {}),
    ...(input.marital_status !== undefined ? {
      marriage_date: input.marital_status === 'Married' ? (input.marriage_date || null) : null
    } : {})
  });

  if (supabaseMemberIntegrationEnabled && supabaseAuthEnabled) {
    const client = requireLiveMemberWriteClient();
    const allowInitialBranchAssign = current.branch_id === null && input.branch_id !== undefined;
    const memberPatch = Object.fromEntries(
      Object.entries(updates).filter(([key]) => key !== 'branch_id' || allowInitialBranchAssign)
    );
    const { data, error } = await (client as any).rpc('update_member_profile', {
      p_profile_id: personId,
      p_member: memberPatch
    });
    if (error) throw error;

    let savedProfile: Profile = {
      ...unwrapRpcProfile(data),
      primary_role: current.primary_role || 'member'
    };

    if (shouldTransitionMembership) {
      const transitioned = await updateMembershipStatus(personId, input.membership_status!, {
        reason: input.membership_status_reason,
        effectiveDate: input.membership_status_effective_date
      });
      savedProfile = { ...transitioned, primary_role: current.primary_role || 'member' };
    }

    let portalAction: LivePortalAction | undefined;
    const portalCurrentlyEnabled = Boolean(current.auth_user_id);
    if (input.enable_portal_access === true && !portalCurrentlyEnabled) {
      portalAction = 'invite';
    } else if (input.enable_portal_access === false && portalCurrentlyEnabled) {
      portalAction = 'revoke';
    } else if (input.portal_status === 'archived' && portalCurrentlyEnabled) {
      portalAction = 'revoke';
    } else if (input.portal_status === 'suspended' && portalCurrentlyEnabled && current.portal_access_status !== 'suspended') {
      portalAction = 'suspend';
    } else if (input.portal_status === 'active' && portalCurrentlyEnabled && current.portal_access_status === 'suspended') {
      portalAction = 'activate';
    } else if (input.portal_status === 'active' && !portalCurrentlyEnabled && input.enable_portal_access !== false) {
      throw new Error('Portal access must be enabled before the account can be marked active.');
    } else if (input.portal_status === 'suspended' && !portalCurrentlyEnabled && input.enable_portal_access !== false) {
      throw new Error('This member has no linked portal account to suspend.');
    }

    try {
      if (!portalAction) return { profile: savedProfile };
      const portalResult = await invokeLivePortalAction(
        personId,
        portalAction,
        portalAction === 'invite' ? email : undefined
      );
      const profile = mergePortalActionResult(savedProfile, portalAction, portalResult);
      if (portalAction === 'invite' && portalResult.invitationSent) {
        return {
          profile,
          portalInvite: {
            authUserId: portalResult.profile?.auth_user_id || '',
            email: portalResult.profile?.email || email,
            setupToken: '',
            setupUrl: '',
            alreadyActivated: false,
            delivery_method: 'email'
          }
        };
      }
      return { profile };
    } catch (portalError) {
      throw new Error(
        `Member details were saved, but portal access could not be updated: ${portalError instanceof Error ? portalError.message : 'Unknown portal access error'}`
      );
    }
  }

  if (mockSessionData?.session?.user?.id) {
    const allowInitialBranchAssign = current.branch_id === null && input.branch_id !== undefined;
    const memberPatch = Object.fromEntries(
      Object.entries(updates).filter(([key]) => key !== 'branch_id' || allowInitialBranchAssign)
    );
    const { error: rpcUpdateError } = await supabase.rpc('update_member_profile', {
      p_profile_id: personId,
      p_member: memberPatch
    });
    if (rpcUpdateError) throw rpcUpdateError;
  } else {
    const { error: updateError } = await supabase
      .from('profiles')
      .update(updates)
      .eq('id', personId);
    if (updateError) throw updateError;
    const changedFields = Object.keys(updates).filter(
      key => ((existing as any)[key] ?? null) !== ((updates as any)[key] ?? null)
    );
    recordMockMemberAuditLog({
      action: 'member.profile.updated',
      entityId: personId,
      branchId: updates.branch_id ?? current.branch_id ?? null,
      details: { changed_fields: changedFields }
    });
  }

  if (shouldTransitionMembership) {
    await updateMembershipStatus(personId, input.membership_status!, {
      reason: input.membership_status_reason,
      effectiveDate: input.membership_status_effective_date
    });
  }

  let portalInvite: PortalInvitationInfo | undefined;
  if (input.portal_status === 'archived') {
    // "Archived portal account" means revoke its login link; it does not archive
    // or delete the church member record.
    await updatePortalAccountStatus(personId, 'archived');
  } else if (input.portal_status === 'active' && !current.auth_user_id && !input.enable_portal_access) {
    throw new Error('Portal access must be enabled before the account can be marked active.');
  } else if (input.portal_status === 'suspended' && !current.auth_user_id) {
    throw new Error('This member has no linked portal account to suspend.');
  } else if (input.portal_status === 'suspended' && current.auth_user_id && current.portal_access_status !== 'suspended') {
    await updatePortalAccountStatus(personId, 'suspended');
  } else if (input.portal_status === 'active' && current.auth_user_id && current.portal_access_status === 'suspended') {
    await updatePortalAccountStatus(personId, 'active');
  }

  if (input.enable_portal_access === true && !current.auth_user_id) {
    const enabled = await enablePortalAccess(personId, { email }).catch((inviteErr) => {
      throw new Error(
        `Member changes were saved, but portal access could not be enabled: ${inviteErr instanceof Error ? inviteErr.message : 'Unknown invitation error'} You can retry Portal Access later.`
      );
    });
    portalInvite = enabled.portalInvite;
  } else if (input.enable_portal_access === false && current.auth_user_id) {
    await disablePortalAccess(personId);
  }

  const { data: updatedRow, error: reloadError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', personId)
    .single();
  if (reloadError) throw reloadError;

  return {
    profile: toDirectoryProfile(updatedRow),
    portalInvite
  };
}

/**
 * Transitions church membership status (`active | inactive | suspended | archived`)
 * via the dedicated `update_member_membership_status` RPC, synchronizing `record_status`,
 * enforcing allowed transitions/reasons, writing immutable audit logs, and leaving portal
 * login state and role assignments untouched.
 */
export async function updateMembershipStatus(
  personId: string,
  membershipStatus: MembershipStatus,
  options?: MembershipStatusChangeOptions
): Promise<Profile> {
  if (!personId.trim()) throw new Error('A member ID is required.');
  validateMemberAttributes({ membership_status: membershipStatus });
  if (membershipStatus === 'transferred') {
    throw new Error('Member transfers must use the approved member transfer workflow.');
  }
  const reasonTrimmed = options?.reason?.trim() || null;
  const effectiveDateTrimmed = options?.effectiveDate?.trim() || null;
  if (effectiveDateTrimmed) {
    const todayIso = new Date().toISOString().slice(0, 10);
    if (!isValidIsoDate(effectiveDateTrimmed) || effectiveDateTrimmed > todayIso) {
      throw new Error('Effective date cannot be in the future.');
    }
  }

  const rpcArgs = {
    p_profile_id: personId,
    p_membership_status: membershipStatus,
    p_reason: reasonTrimmed,
    p_effective_date: effectiveDateTrimmed
  };

  if (supabaseMemberIntegrationEnabled && supabaseAuthEnabled) {
    const client = requireLiveMemberWriteClient();
    const { data, error } = await (client as any).rpc('update_member_membership_status', rpcArgs);
    if (error) throw error;
    return unwrapRpcProfile(data);
  }
  const { data: sessionData } = await supabase.auth.getSession();
  if (sessionData?.session?.user?.id) {
    const { data, error } = await supabase.rpc('update_member_membership_status', rpcArgs);
    if (error) throw error;
    return unwrapRpcProfile(data);
  }

  // Unauthenticated unit-test fallback with full parity against SQL rules
  const { data: existing, error: lookupError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', personId)
    .maybeSingle();
  if (lookupError) throw lookupError;
  if (!existing) throw new Error('Member directory record not found.');

  const currentStatus = (existing.membership_status || 'active') as MembershipStatus;
  const previousRecordStatus = (existing.record_status || (currentStatus === 'archived' ? 'archived' : 'active')) as 'active' | 'archived';
  const { reason, effectiveDate } = validateMembershipTransitionRequest(currentStatus, membershipStatus, options);
  if (currentStatus === 'archived') {
    await assertUniqueContactDetails(existing.email || '', existing.phone || '', personId);
  }
  const nextRecordStatus = membershipStatus === 'archived' ? 'archived' : 'active';
  const nowIso = new Date().toISOString();

  const { data, error } = await supabase
    .from('profiles')
    .update({
      membership_status: membershipStatus,
      record_status: nextRecordStatus,
      updated_at: nowIso
    })
    .eq('id', personId)
    .select('*')
    .single();
  if (error) throw error;

  const auditAction =
    membershipStatus === 'archived'
      ? 'member.membership_status.archived'
      : currentStatus === 'archived'
      ? 'member.membership_status.restored'
      : 'member.membership_status.updated';
  recordMockMemberAuditLog({
    action: auditAction,
    entityId: personId,
    branchId: existing.branch_id ?? null,
    details: {
      previous_status: currentStatus,
      new_status: membershipStatus,
      previous_record_status: previousRecordStatus,
      new_record_status: nextRecordStatus,
      reason,
      effective_date: effectiveDate,
      portal_access_status_preserved: existing.portal_access_status || 'not_invited'
    }
  });

  return toDirectoryProfile(data);
}

/** Updates portal account status (`active` / `suspended` / `archived`) independently of church membership. */
export async function updatePortalAccountStatus(
  personId: string,
  portalStatus: PortalAccountStatus
): Promise<Profile> {
  validateMemberAttributes({ portal_status: portalStatus });
  if (supabaseMemberIntegrationEnabled && supabaseAuthEnabled) {
    const current = await getLiveMemberProfile(personId);
    const action: LivePortalAction =
      portalStatus === 'active' ? 'activate' :
      portalStatus === 'suspended' ? 'suspend' : 'revoke';
    const result = await invokeLivePortalAction(personId, action);
    return mergePortalActionResult(current, action, result);
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const action: LivePortalAction =
    portalStatus === 'active' ? 'activate' :
    portalStatus === 'suspended' ? 'suspend' : 'revoke';
  if (sessionData?.session?.user?.id) {
    const { data: authzDecision, error: authzError } = await supabase.rpc('authorize_member_portal_action', {
      p_profile_id: personId,
      p_action: action
    });
    if (authzError) throw authzError;
    if (authzDecision?.already_done) {
      const { data: unchanged, error: reloadErr } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', personId)
        .single();
      if (reloadErr) throw reloadErr;
      return toDirectoryProfile(unchanged);
    }
  }

  const { data: existing, error: lookupError } = await supabase
    .from('profiles').select('*').eq('id', personId).maybeSingle();
  if (lookupError) throw lookupError;
  if (
    !existing ||
    existing.record_status === 'archived' ||
    existing.membership_status === 'archived'
  ) {
    throw new Error('The active member directory record was not found.');
  }

  if (portalStatus === 'active') {
    if (!existing.auth_user_id) {
      throw new Error('Portal access must be enabled before the account can be marked active.');
    }
    if (existing.portal_access_status && existing.portal_access_status !== 'suspended' && existing.portal_access_status !== 'active') {
      throw new Error('Only a suspended portal account can be reactivated.');
    }
  }
  if (portalStatus === 'suspended' && !existing.auth_user_id) {
    throw new Error('This member has no linked portal account to suspend.');
  }
  if (portalStatus === 'archived') {
    if (!supabase.auth.revokePortalAccess) {
      throw new Error('Portal access revocation requires an active Supabase connection or mock mode.');
    }
    await supabase.auth.revokePortalAccess(personId);
    const { data, error } = await supabase.from('profiles').select('*').eq('id', personId).single();
    if (error) throw error;
    return toDirectoryProfile(data);
  }

  const { data, error } = await supabase
    .from('profiles')
    .update({ portal_access_status: portalStatus, updated_at: new Date().toISOString() })
    .eq('id', personId)
    .select('*')
    .single();
  if (error) throw error;

  if (existing.portal_access_status !== portalStatus) {
    const { data: actorRows } = sessionData?.session?.user?.id
      ? await supabase.from('profiles').select('id').eq('auth_user_id', sessionData.session.user.id).limit(1)
      : { data: [] };
    recordMockMemberAuditLog({
      actorProfileId: actorRows?.[0]?.id ?? null,
      action: portalStatus === 'active' ? 'member.portal_access.activate' : 'member.portal_access.suspend',
      entityId: personId,
      branchId: existing.branch_id ?? null,
      details: {
        auth_user_id: existing.auth_user_id,
        email: existing.email || null
      }
    });
  }

  return toDirectoryProfile(data);
}

/** Enables portal access for an existing member record via password-setup invitation. */
export async function enablePortalAccess(
  personId: string,
  options?: { email?: string; primary_role?: AppRole }
): Promise<UnifiedMemberSaveResult> {
  if (supabaseMemberIntegrationEnabled && supabaseAuthEnabled) {
    const current = await getLiveMemberProfile(personId);
    const email = normalizeMemberEmail(options?.email ?? current.email);
    if (!email) throw new Error('A valid email address is required to enable portal access.');
    const invitation = await invokeLivePortalAction(personId, 'invite', email);
    const profile = mergePortalActionResult(current, 'invite', invitation);
    return {
      profile,
      ...(invitation.invitationSent ? {
        portalInvite: {
          authUserId: invitation.profile?.auth_user_id || profile.auth_user_id || '',
          email,
          setupToken: '',
          setupUrl: '',
          alreadyActivated: false,
          delivery_method: 'email' as const
        }
      } : {})
    };
  }
  const { data: existing, error: lookupError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', personId)
    .maybeSingle();
  if (lookupError) throw lookupError;
  if (!existing || existing.record_status === 'archived' || existing.membership_status === 'archived') {
    throw new Error('The active member directory record was not found.');
  }

  const current = toDirectoryProfile(existing);
  const email = normalizeMemberEmail(options?.email ?? current.email);
  if (!email) {
    throw new Error('A valid email address is required to enable portal access.');
  }

  const { data: sessionData } = await supabase.auth.getSession();
  if (sessionData?.session?.user?.id) {
    const { data: authzDecision, error: authzError } = await supabase.rpc('authorize_member_portal_action', {
      p_profile_id: personId,
      p_action: 'invite',
      p_email: email
    });
    if (authzError) throw authzError;
    if (authzDecision?.already_done) {
      return { profile: current };
    }
  } else {
    await assertUniqueContactDetails(email, '', personId);
  }

  if (!supabase.auth.provisionPortalAccess) {
    throw new Error('Portal access provisioning requires an active Supabase connection or mock mode.');
  }
  const { data: inviteData, error: inviteError } = await supabase.auth.provisionPortalAccess({
    profileId: personId,
    email,
    firstName: current.first_name,
    lastName: current.last_name
  });
  if (inviteError || !inviteData) {
    throw new Error(inviteError?.message || 'Unable to enable portal access.');
  }

  const { data: updated, error: reloadError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', personId)
    .single();
  if (reloadError) throw reloadError;

  return { profile: toDirectoryProfile(updated), portalInvite: inviteData };
}

/**
 * Re-sends a pending portal activation invitation (rotates mock setup token or
 * triggers Supabase Auth re-invite) and updates pending email if specified.
 */
export async function resendPortalInvitation(
  personId: string,
  options?: { email?: string }
): Promise<UnifiedMemberSaveResult> {
  if (!personId.trim()) throw new Error('A member ID is required.');
  const suppliedEmail = options?.email !== undefined ? normalizeMemberEmail(options.email) : '';

  if (supabaseMemberIntegrationEnabled && supabaseAuthEnabled) {
    const current = await getLiveMemberProfile(personId);
    const targetEmail = suppliedEmail || normalizeMemberEmail(current.email);
    if (!targetEmail) {
      throw new Error('A valid email address is required to resend this portal invitation.');
    }
    const invitation = await invokeLivePortalAction(personId, 'resend', targetEmail);
    const profile = mergePortalActionResult(current, 'resend', invitation);
    return {
      profile,
      ...(invitation.invitationSent ? {
        portalInvite: {
          authUserId: invitation.profile?.auth_user_id || profile.auth_user_id || '',
          email: invitation.profile?.email || targetEmail,
          setupToken: '',
          setupUrl: '',
          alreadyActivated: false,
          delivery_method: 'email' as const
        }
      } : {})
    };
  }

  const { data: sessionData } = await supabase.auth.getSession();
  if (sessionData?.session?.user?.id) {
    const { error: authzError } = await supabase.rpc('authorize_member_portal_action', {
      p_profile_id: personId,
      p_action: 'resend',
      p_email: suppliedEmail || null
    });
    if (authzError) throw authzError;
  }

  const { data: existing, error: lookupError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', personId)
    .maybeSingle();
  if (lookupError) throw lookupError;
  if (!existing || existing.record_status === 'archived' || existing.membership_status === 'archived') {
    throw new Error('The active member directory record was not found.');
  }

  const current = toDirectoryProfile(existing);
  if (!current.auth_user_id) {
    throw new Error('This member has no linked portal invitation to resend.');
  }
  if (current.portal_access_status !== 'invited') {
    throw new Error('Only a pending portal invitation can be resent.');
  }

  const targetEmail = suppliedEmail || normalizeMemberEmail(current.email);
  if (!targetEmail) {
    throw new Error('A valid email address is required to resend this portal invitation.');
  }
  if (!sessionData?.session?.user?.id) {
    await assertUniqueContactDetails(targetEmail, '', personId);
  }

  if (!supabase.auth.provisionPortalAccess) {
    throw new Error('Portal access provisioning requires an active Supabase connection or mock mode.');
  }
  const { data: inviteData, error: inviteError } = await supabase.auth.provisionPortalAccess({
    profileId: personId,
    email: targetEmail,
    firstName: current.first_name,
    lastName: current.last_name,
    allowResend: true
  });
  if (inviteError || !inviteData) {
    throw new Error(inviteError?.message || 'Unable to resend portal invitation.');
  }

  const { data: updated, error: reloadError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', personId)
    .single();
  if (reloadError) throw reloadError;

  return { profile: toDirectoryProfile(updated), portalInvite: inviteData };
}

/**
 * Self-service member profile update (`update_self_profile` RPC).
 * Strictly restricted to personal and contact fields; protected membership,
 * milestone, branch, role, and portal fields are rejected.
 */
export async function updateSelfProfile(
  personId: string,
  input: SelfProfileUpdateInput
): Promise<Profile> {
  if (!personId.trim()) throw new Error('A member ID is required.');
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Profile updates must be provided as an object.');
  }

  const allowedKeys = new Set<string>(SELF_SERVICE_PROFILE_FIELDS);
  const suppliedKeys = Object.keys(input as Record<string, unknown>);
  if (suppliedKeys.some(k => !allowedKeys.has(k))) {
    throw new Error('Self-service profile updates cannot modify membership, milestone, branch, role, or portal authentication fields.');
  }

  if (input.first_name !== undefined && !input.first_name.trim()) {
    throw new Error('First name and last name are required.');
  }
  if (input.last_name !== undefined && !input.last_name.trim()) {
    throw new Error('First name and last name are required.');
  }
  if (
    (input.first_name !== undefined && input.first_name.trim().length > 120) ||
    (input.last_name !== undefined && input.last_name.trim().length > 120)
  ) {
    throw new Error('First name and last name must not exceed 120 characters.');
  }

  validateMemberAttributes({
    gender: input.gender ?? undefined,
    date_of_birth: input.date_of_birth ?? undefined,
    marital_status: input.marital_status ?? undefined,
    marriage_date: input.marriage_date ?? undefined
  });

  const payload = mapSelfProfileInputToCanonicalUpdate(input);

  if (supabaseMemberIntegrationEnabled && supabaseAuthEnabled) {
    const client = requireLiveMemberWriteClient();
    const { data, error } = await (client as any).rpc('update_self_profile', { p_member: payload });
    if (error) throw error;
    const saved = unwrapRpcProfile(data);
    if (saved.id !== personId) {
      throw new Error('Self-service updates can only modify your own church profile.');
    }
    return getLiveMemberProfile(saved.id);
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const authUserId = sessionData?.session?.user?.id;
  if (!authUserId) {
    throw new Error('Authentication is required to update your profile.');
  }

  const { data: ownRow, error: ownError } = await supabase
    .from('profiles')
    .select('id,auth_user_id')
    .eq('auth_user_id', authUserId)
    .maybeSingle();
  if (ownError) throw ownError;
  if (!ownRow || ownRow.id !== personId) {
    throw new Error('Self-service updates can only modify your own church profile.');
  }

  const { data, error } = await supabase.rpc('update_self_profile', { p_member: payload });
  if (error) throw error;
  return unwrapRpcProfile(data);
}

/** Revokes portal login access (`auth_user_id = null`) while keeping the person's church membership record intact. */
export async function disablePortalAccess(personId: string): Promise<Profile> {
  if (supabaseMemberIntegrationEnabled && supabaseAuthEnabled) {
    const current = await getLiveMemberProfile(personId);
    const result = await invokeLivePortalAction(personId, 'revoke');
    return mergePortalActionResult(current, 'revoke', result);
  }
  const { data: sessionData } = await supabase.auth.getSession();
  if (sessionData?.session?.user?.id) {
    const { data: authzDecision, error: authzError } = await supabase.rpc('authorize_member_portal_action', {
      p_profile_id: personId,
      p_action: 'revoke'
    });
    if (authzError) throw authzError;
    if (authzDecision?.already_done) {
      const { data: unchanged, error: reloadErr } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', personId)
        .single();
      if (reloadErr) throw reloadErr;
      return toDirectoryProfile(unchanged);
    }
  }
  const { data: existing, error: lookupError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', personId)
    .maybeSingle();
  if (lookupError) throw lookupError;
  if (!existing || existing.record_status === 'archived' || existing.membership_status === 'archived') {
    throw new Error('The active member directory record was not found.');
  }
  if (!supabase.auth.revokePortalAccess) {
    throw new Error('Portal access revocation requires an active Supabase connection or mock mode.');
  }
  await supabase.auth.revokePortalAccess(personId);
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', personId)
    .single();
  if (error) throw error;
  return toDirectoryProfile(data);
}

