import { supabase } from './supabaseClient';
import { resolveMemberDataClient } from './supabaseIntegration';
import type { ChurchBranch, District, Profile } from './types';
import {
  getLeadershipAppointments,
  type LeadershipAppointment
} from './leadershipAppointmentService';
import type { ProfileRoleAssignment } from './profileRoleAssignmentService';
import {
  getValidCoordinatePair,
  validateOptionalCoordinatePair
} from './branchLocationService';

export interface BranchGovernanceScope {
  canCreateDistrict: boolean;
  hasChurchBranchAccess: boolean;
  hasChurchRoleAccess: boolean;
  manageableDistrictIds: string[];
  manageableBranchIds: string[];
  assignableBranchIds: string[];
}

export interface DistrictBranchMemberSummary {
  branch: ChurchBranch;
  memberCount: number;
  activeMemberCount: number;
  leaderCount: number;
  hasPastor: boolean;
}

export interface DistrictPortalSummary {
  district: District;
  totalBranches: number;
  hqBranch: ChurchBranch | null;
  totalMembers: number;
  activeMembers: number;
  totalBranchLeaders: number;
  branchesWithPastor: number;
  overseerNames: string[];
  branchSummaries: DistrictBranchMemberSummary[];
}

export interface BranchMemberCountSnapshot {
  total: number;
  active: number;
}

const MAX_BRANCH_IMAGE_DATA_URL_LENGTH = 1_350_000;

export function sanitizeBranchImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 2048 && (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/'))) {
    return trimmed;
  }
  if (
    trimmed.length <= 1_400_000 &&
    /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(trimmed)
  ) {
    return trimmed;
  }
  return null;
}

export function sanitizeBranchGalleryImages(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of raw) {
    const valid = sanitizeBranchImageUrl(item);
    if (valid && !seen.has(valid)) {
      seen.add(valid);
      cleaned.push(valid);
      if (cleaned.length >= 12) break;
    }
  }
  return cleaned;
}

export async function optimizeBranchImageFile(
  file: File,
  maxDimension = 1400
): Promise<{ dataUrl: string; byteLength: number }> {
  if (!file || typeof file !== 'object') {
    throw new Error('Choose a valid image file.');
  }
  const allowedMime = /^image\/(jpeg|png|webp|gif)$/i.test(file.type || '');
  if (!allowedMime) {
    throw new Error('Choose a JPG, PNG, WebP, or GIF image.');
  }

  if (typeof document !== 'undefined' && typeof Image !== 'undefined' && file.type !== 'image/gif') {
    const objectUrl =
      typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
        ? URL.createObjectURL(file)
        : '';
    try {
      if (objectUrl) {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Unable to read image dimensions.'));
          el.src = objectUrl;
        });

        const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
        const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, width, height);

          const webp = canvas.toDataURL('image/webp', 0.84);
          if (webp.startsWith('data:image/webp') && webp.length <= MAX_BRANCH_IMAGE_DATA_URL_LENGTH) {
            return { dataUrl: webp, byteLength: webp.length };
          }
          const jpeg = canvas.toDataURL('image/jpeg', 0.82);
          if (jpeg.startsWith('data:image/jpeg') && jpeg.length <= MAX_BRANCH_IMAGE_DATA_URL_LENGTH) {
            return { dataUrl: jpeg, byteLength: jpeg.length };
          }
        }
      }
    } finally {
      if (objectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(objectUrl);
      }
    }
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('Unable to read image file.'));
    reader.onerror = () => reject(new Error('Unable to read image file.'));
    reader.readAsDataURL(file);
  });

  const sanitized = sanitizeBranchImageUrl(rawDataUrl);
  if (!sanitized || sanitized.length > MAX_BRANCH_IMAGE_DATA_URL_LENGTH) {
    throw new Error('The selected image is too large. Try a smaller JPG, PNG, or WebP file.');
  }
  return { dataUrl: sanitized, byteLength: sanitized.length };
}

export function normalizeChurchBranch(row: any): ChurchBranch {
  const resolvedState = row.state ?? row.state_or_region ?? '';
  const coords = getValidCoordinatePair(row.latitude, row.longitude);
  return {
    ...row,
    district_id: row.district_id ?? null,
    state: resolvedState,
    state_or_region: row.state_or_region ?? resolvedState,
    description: typeof row.description === 'string' ? row.description : null,
    phone: typeof row.phone === 'string' ? row.phone : null,
    email: typeof row.email === 'string' ? row.email : null,
    image_url: sanitizeBranchImageUrl(row.image_url),
    gallery_images: sanitizeBranchGalleryImages(row.gallery_images),
    pastor_name: typeof row.pastor_name === 'string' ? row.pastor_name : null,
    pastor_title: typeof row.pastor_title === 'string' ? row.pastor_title : null,
    pastor_bio: typeof row.pastor_bio === 'string' ? row.pastor_bio : null,
    pastor_photo_url: sanitizeBranchImageUrl(row.pastor_photo_url),
    pastor_phone: typeof row.pastor_phone === 'string' ? row.pastor_phone : null,
    pastor_email: typeof row.pastor_email === 'string' ? row.pastor_email : null,
    is_main_branch: Boolean(row.is_main_branch),
    latitude: coords ? coords.lat : null,
    longitude: coords ? coords.lng : null
  } as ChurchBranch;
}

export async function getBranchGovernanceData(): Promise<{
  districts: District[];
  branches: ChurchBranch[];
  profiles: Profile[];
  branchMemberCounts: Record<string, BranchMemberCountSnapshot>;
  leadershipAppointments: LeadershipAppointment[];
}> {
  const client = resolveMemberDataClient(supabase);
  const [districtsResult, branchesResult, profilesResult, summaryResult, leadershipAppointments] = await Promise.all([
    client.from('districts').select('*').order('name', { ascending: true }),
    client.from('church_branches').select('*').order('name', { ascending: true }),
    client.from('profiles').select('*').order('first_name', { ascending: true }),
    client.rpc('get_branch_governance_summaries'),
    getLeadershipAppointments()
  ]);

  if (districtsResult.error) throw new Error(districtsResult.error.message || 'Unable to load districts.');
  if (branchesResult.error) throw new Error(branchesResult.error.message || 'Unable to load church branches.');
  if (profilesResult.error) throw new Error(profilesResult.error.message || 'Unable to load member directory.');

  const branchMemberCounts: Record<string, BranchMemberCountSnapshot> = {};
  if (!summaryResult.error && Array.isArray(summaryResult.data)) {
    for (const row of summaryResult.data as any[]) {
      if (row?.branch_id) {
        branchMemberCounts[row.branch_id] = {
          total: Number(row.total_members ?? 0),
          active: Number(row.active_members ?? 0)
        };
      }
    }
  }

  return {
    districts: (districtsResult.data || []) as District[],
    branches: ((branchesResult.data || []) as any[]).map(normalizeChurchBranch),
    profiles: (profilesResult.data || []) as Profile[],
    branchMemberCounts,
    leadershipAppointments
  };
}

export async function createDistrict(input: {
  name: string;
  region: string;
  country: string;
  description?: string;
}): Promise<District> {
  const client = resolveMemberDataClient(supabase);
  const result = await client.rpc('create_district', {
    p_name: input.name,
    p_region: input.region,
    p_country: input.country,
    p_description: input.description ?? null
  });

  if (result.error || !result.data) {
    throw new Error(result.error?.message || 'Unable to create district.');
  }

  return result.data as District;
}

export async function updateDistrict(input: {
  id: string;
  name: string;
  region: string;
  country: string;
  description?: string;
  hq_branch_id?: string | null;
  update_hq?: boolean;
}): Promise<District> {
  const client = resolveMemberDataClient(supabase);
  const result = await client.rpc('update_district', {
    p_district_id: input.id,
    p_name: input.name,
    p_region: input.region,
    p_country: input.country,
    p_description: input.description ?? null,
    p_hq_branch_id: input.hq_branch_id ?? null,
    p_update_hq: Boolean(input.update_hq)
  });

  if (result.error || !result.data) {
    throw new Error(result.error?.message || 'Unable to customize district.');
  }

  return result.data as District;
}

export async function deleteDistrict(districtId: string): Promise<boolean> {
  const client = resolveMemberDataClient(supabase);
  const result = await client.rpc('delete_district', {
    p_district_id: districtId
  });

  if (result.error) {
    throw new Error(result.error.message || 'Unable to delete district.');
  }

  return Boolean(result.data);
}

export async function setChurchBranchDetails(input: {
  branchId: string;
  description?: string | null;
  phone?: string | null;
  email?: string | null;
  image_url?: string | null;
  gallery_images?: string[];
  pastor_name?: string | null;
  pastor_title?: string | null;
  pastor_bio?: string | null;
  pastor_photo_url?: string | null;
  pastor_phone?: string | null;
  pastor_email?: string | null;
}): Promise<ChurchBranch> {
  const client = resolveMemberDataClient(supabase);
  const cleanImageUrl = input.image_url ? sanitizeBranchImageUrl(input.image_url) : null;
  if (input.image_url && String(input.image_url).trim() && !cleanImageUrl) {
    throw new Error('Branch cover photo must be a valid HTTPS URL or uploaded JPG, PNG, WebP, or GIF image.');
  }
  const cleanPastorPhotoUrl = input.pastor_photo_url ? sanitizeBranchImageUrl(input.pastor_photo_url) : null;
  if (input.pastor_photo_url && String(input.pastor_photo_url).trim() && !cleanPastorPhotoUrl) {
    throw new Error('Branch pastor photo must be a valid HTTPS URL or uploaded JPG, PNG, WebP, or GIF image.');
  }
  const cleanGallery = sanitizeBranchGalleryImages(input.gallery_images || []);

  const result = await client.rpc('set_church_branch_details', {
    p_branch_id: input.branchId,
    p_description: input.description ? String(input.description).trim() : null,
    p_phone: input.phone ? String(input.phone).trim() : null,
    p_email: input.email ? String(input.email).trim() : null,
    p_image_url: cleanImageUrl,
    p_gallery_images: cleanGallery,
    p_pastor_name: input.pastor_name ? String(input.pastor_name).trim() : null,
    p_pastor_title: input.pastor_title ? String(input.pastor_title).trim() : null,
    p_pastor_bio: input.pastor_bio ? String(input.pastor_bio).trim() : null,
    p_pastor_photo_url: cleanPastorPhotoUrl,
    p_pastor_phone: input.pastor_phone ? String(input.pastor_phone).trim() : null,
    p_pastor_email: input.pastor_email ? String(input.pastor_email).trim() : null
  });

  if (result.error || !result.data) {
    throw new Error(result.error?.message || 'Unable to save branch profile details and photos.');
  }

  return normalizeChurchBranch(result.data);
}

export async function createChurchBranch(input: {
  district_id: string | null;
  name: string;
  address: string;
  city: string;
  state: string;
  is_main_branch?: boolean;
  latitude?: number | string | null;
  longitude?: number | string | null;
  description?: string | null;
  phone?: string | null;
  email?: string | null;
  image_url?: string | null;
  gallery_images?: string[];
  pastor_name?: string | null;
  pastor_title?: string | null;
  pastor_bio?: string | null;
  pastor_photo_url?: string | null;
  pastor_phone?: string | null;
  pastor_email?: string | null;
}): Promise<ChurchBranch> {
  const coordCheck = validateOptionalCoordinatePair(input.latitude, input.longitude);
  if (!coordCheck.valid) {
    throw new Error(coordCheck.error);
  }
  const client = resolveMemberDataClient(supabase);
  const result = await client.rpc('create_church_branch', {
    p_district_id: input.district_id || null,
    p_name: input.name,
    p_address: input.address,
    p_city: input.city,
    p_state: input.state,
    p_is_main_branch: Boolean(input.is_main_branch),
    p_latitude: coordCheck.latitude,
    p_longitude: coordCheck.longitude
  });

  if (result.error || !result.data) {
    throw new Error(result.error?.message || 'Unable to create church branch.');
  }

  const created = normalizeChurchBranch(result.data);
  const hasDetailsPayload =
    input.description !== undefined ||
    input.phone !== undefined ||
    input.email !== undefined ||
    input.image_url !== undefined ||
    input.gallery_images !== undefined ||
    input.pastor_name !== undefined ||
    input.pastor_title !== undefined ||
    input.pastor_bio !== undefined ||
    input.pastor_photo_url !== undefined ||
    input.pastor_phone !== undefined ||
    input.pastor_email !== undefined;

  if (hasDetailsPayload) {
    return setChurchBranchDetails({
      branchId: created.id,
      description: input.description ?? null,
      phone: input.phone ?? null,
      email: input.email ?? null,
      image_url: input.image_url ?? null,
      gallery_images: input.gallery_images ?? [],
      pastor_name: input.pastor_name ?? null,
      pastor_title: input.pastor_title ?? null,
      pastor_bio: input.pastor_bio ?? null,
      pastor_photo_url: input.pastor_photo_url ?? null,
      pastor_phone: input.pastor_phone ?? null,
      pastor_email: input.pastor_email ?? null
    });
  }

  return created;
}

export async function updateChurchBranch(input: {
  id: string;
  district_id: string | null;
  name: string;
  address: string;
  city: string;
  state: string;
  is_main_branch?: boolean;
  latitude?: number | string | null;
  longitude?: number | string | null;
  description?: string | null;
  phone?: string | null;
  email?: string | null;
  image_url?: string | null;
  gallery_images?: string[];
  pastor_name?: string | null;
  pastor_title?: string | null;
  pastor_bio?: string | null;
  pastor_photo_url?: string | null;
  pastor_phone?: string | null;
  pastor_email?: string | null;
}): Promise<ChurchBranch> {
  const coordCheck = validateOptionalCoordinatePair(input.latitude, input.longitude);
  if (!coordCheck.valid) {
    throw new Error(coordCheck.error);
  }
  const client = resolveMemberDataClient(supabase);
  const result = await client.rpc('update_church_branch', {
    p_branch_id: input.id,
    p_district_id: input.district_id || null,
    p_name: input.name,
    p_address: input.address,
    p_city: input.city,
    p_state: input.state,
    p_is_main_branch: Boolean(input.is_main_branch),
    p_latitude: coordCheck.latitude,
    p_longitude: coordCheck.longitude
  });

  if (result.error || !result.data) {
    throw new Error(result.error?.message || 'Unable to update church branch.');
  }

  const updated = normalizeChurchBranch(result.data);
  const hasDetailsPayload =
    input.description !== undefined ||
    input.phone !== undefined ||
    input.email !== undefined ||
    input.image_url !== undefined ||
    input.gallery_images !== undefined ||
    input.pastor_name !== undefined ||
    input.pastor_title !== undefined ||
    input.pastor_bio !== undefined ||
    input.pastor_photo_url !== undefined ||
    input.pastor_phone !== undefined ||
    input.pastor_email !== undefined;

  if (hasDetailsPayload) {
    return setChurchBranchDetails({
      branchId: updated.id,
      description: input.description ?? null,
      phone: input.phone ?? null,
      email: input.email ?? null,
      image_url: input.image_url ?? null,
      gallery_images: input.gallery_images ?? [],
      pastor_name: input.pastor_name ?? null,
      pastor_title: input.pastor_title ?? null,
      pastor_bio: input.pastor_bio ?? null,
      pastor_photo_url: input.pastor_photo_url ?? null,
      pastor_phone: input.pastor_phone ?? null,
      pastor_email: input.pastor_email ?? null
    });
  }

  return updated;
}

export async function resolveActorBranchGovernanceScope(
  actorProfileId: string | undefined,
  districts: District[],
  branches: ChurchBranch[]
): Promise<BranchGovernanceScope> {
  if (!actorProfileId) {
    return {
      canCreateDistrict: false,
      hasChurchBranchAccess: false,
      hasChurchRoleAccess: false,
      manageableDistrictIds: [],
      manageableBranchIds: [],
      assignableBranchIds: []
    };
  }

  const client = resolveMemberDataClient(supabase);
  const [assignmentsRes, rolesRes, permissionsRes, rolePermRes] = await Promise.all([
    client.from('profile_role_assignments').select('*').eq('profile_id', actorProfileId).eq('is_active', true),
    client.from('roles').select('id,is_active').eq('is_active', true),
    client.from('permissions').select('id,key'),
    client.from('role_permissions').select('role_id,permission_id')
  ]);

  const nowMs = Date.now();
  const activeRoleIds = new Set(
    ((rolesRes.data || []) as Array<{ id: string; is_active: boolean }>)
      .filter(r => r.is_active)
      .map(r => r.id)
  );
  const permIdByKey = new Map(
    ((permissionsRes.data || []) as Array<{ id: string; key: string }>).map(p => [p.key, p.id])
  );
  const manageBranchesPermId = permIdByKey.get('manage_branches');
  const manageRolesPermId = permIdByKey.get('manage_roles');
  const rolePermLinks = (rolePermRes.data || []) as Array<{ role_id: string; permission_id: string }>;

  const roleHasPerm = (roleId: string, permId: string | undefined) =>
    Boolean(permId && rolePermLinks.some(link => link.role_id === roleId && link.permission_id === permId));

  const activeAssignments = ((assignmentsRes.data || []) as ProfileRoleAssignment[]).filter(a => {
    if (!a.is_active || !activeRoleIds.has(a.role_id)) return false;
    const assignedAt = Date.parse(a.assigned_at);
    if (!Number.isFinite(assignedAt) || assignedAt > nowMs) return false;
    if (a.expires_at) {
      const expiresAt = Date.parse(a.expires_at);
      if (!Number.isFinite(expiresAt) || expiresAt <= nowMs) return false;
    }
    return true;
  });

  const branchAssignments = activeAssignments.filter(a => roleHasPerm(a.role_id, manageBranchesPermId));
  const roleAssignments = activeAssignments.filter(a => roleHasPerm(a.role_id, manageRolesPermId));

  const hasChurchBranchAccess = branchAssignments.some(a => a.scope_type === 'church');
  const hasChurchRoleAccess = roleAssignments.some(a => a.scope_type === 'church');

  const manageableDistrictIds = hasChurchBranchAccess
    ? districts.map(d => d.id)
    : Array.from(
        new Set(
          branchAssignments
            .filter(a => a.scope_type === 'district' && a.district_id)
            .map(a => a.district_id as string)
        )
      );

  const manageableBranchIds = hasChurchBranchAccess
    ? branches.map(b => b.id)
    : Array.from(
        new Set(
          branches
            .filter(b =>
              branchAssignments.some(
                a =>
                  (a.scope_type === 'district' && Boolean(b.district_id) && a.district_id === b.district_id) ||
                  (a.scope_type === 'branch' && a.branch_id === b.id)
              )
            )
            .map(b => b.id)
        )
      );

  const assignableBranchIds = hasChurchRoleAccess
    ? branches.map(b => b.id)
    : Array.from(
        new Set(
          branches
            .filter(b =>
              roleAssignments.some(
                a =>
                  (a.scope_type === 'district' && Boolean(b.district_id) && a.district_id === b.district_id) ||
                  (a.scope_type === 'branch' && a.branch_id === b.id)
              )
            )
            .map(b => b.id)
        )
      );

  return {
    canCreateDistrict: hasChurchBranchAccess,
    hasChurchBranchAccess,
    hasChurchRoleAccess,
    manageableDistrictIds,
    manageableBranchIds,
    assignableBranchIds
  };
}

const isCurrentLeadershipAppointment = (appointment: LeadershipAppointment, today: string) =>
  appointment.status === 'active' &&
  appointment.effective_from <= today &&
  (!appointment.effective_to || appointment.effective_to >= today);

export function buildDistrictPortalSummaries(params: {
  districts: District[];
  branches: ChurchBranch[];
  profiles: Profile[];
  leadershipAppointments: LeadershipAppointment[];
  branchMemberCounts?: Record<string, BranchMemberCountSnapshot>;
  today?: string;
}): DistrictPortalSummary[] {
  const {
    districts,
    branches,
    profiles,
    leadershipAppointments,
    branchMemberCounts,
    today = new Date().toISOString().slice(0, 10)
  } = params;

  const profileById = new Map<string, Profile>(profiles.map(profile => [profile.id, profile]));
  const activeAppointments = leadershipAppointments.filter(appointment =>
    isCurrentLeadershipAppointment(appointment, today)
  );

  const memberCountByBranch = new Map<string, { total: number; active: number }>();
  if (branchMemberCounts && Object.keys(branchMemberCounts).length > 0) {
    Object.entries(branchMemberCounts).forEach(([branchId, counts]) => {
      memberCountByBranch.set(branchId, { total: counts.total, active: counts.active });
    });
  } else {
    profiles.forEach(member => {
      if (!member.branch_id || member.membership_status === 'archived') return;
      const current = memberCountByBranch.get(member.branch_id) || { total: 0, active: 0 };
      current.total += 1;
      if (!member.membership_status || member.membership_status === 'active') current.active += 1;
      memberCountByBranch.set(member.branch_id, current);
    });
  }

  const branchAppointments = new Map<string, LeadershipAppointment[]>();
  const districtAppointments = new Map<string, LeadershipAppointment[]>();
  activeAppointments.forEach(appointment => {
    if (appointment.scope_type === 'branch' && appointment.branch_id) {
      const list = branchAppointments.get(appointment.branch_id) || [];
      list.push(appointment);
      branchAppointments.set(appointment.branch_id, list);
    } else if (appointment.scope_type === 'district' && appointment.district_id) {
      const list = districtAppointments.get(appointment.district_id) || [];
      list.push(appointment);
      districtAppointments.set(appointment.district_id, list);
    }
  });

  return districts.map(district => {
    const districtBranches = branches
      .filter(branch => branch.district_id === district.id)
      .sort((a, b) => {
        const hqDiff = Number(Boolean(b.is_main_branch)) - Number(Boolean(a.is_main_branch));
        return hqDiff || a.name.localeCompare(b.name);
      });
    const hqBranch = districtBranches.find(branch => branch.is_main_branch) || null;
    let totalMembers = 0;
    let activeMembers = 0;
    let totalBranchLeaders = 0;
    let branchesWithPastor = 0;

    const branchSummaries: DistrictBranchMemberSummary[] = districtBranches.map(branch => {
      const counts = memberCountByBranch.get(branch.id) || { total: 0, active: 0 };
      const leaders = branchAppointments.get(branch.id) || [];
      const hasPastor = leaders.some(leader => leader.title.toLowerCase().includes('pastor'));
      totalMembers += counts.total;
      activeMembers += counts.active;
      totalBranchLeaders += leaders.length;
      if (hasPastor) branchesWithPastor += 1;
      return {
        branch,
        memberCount: counts.total,
        activeMemberCount: counts.active,
        leaderCount: leaders.length,
        hasPastor
      };
    });

    const overseerNames = (districtAppointments.get(district.id) || []).map(appointment => {
      const member = profileById.get(appointment.profile_id);
      return member ? `${member.first_name} ${member.last_name} (${appointment.title})` : appointment.title;
    });

    return {
      district,
      totalBranches: districtBranches.length,
      hqBranch,
      totalMembers,
      activeMembers,
      totalBranchLeaders,
      branchesWithPastor,
      overseerNames,
      branchSummaries
    };
  });
}

export function buildStandaloneBranchSummaries(params: {
  branches: ChurchBranch[];
  profiles: Profile[];
  leadershipAppointments: LeadershipAppointment[];
  branchMemberCounts?: Record<string, BranchMemberCountSnapshot>;
  today?: string;
}): DistrictBranchMemberSummary[] {
  const {
    branches,
    profiles,
    leadershipAppointments,
    branchMemberCounts,
    today = new Date().toISOString().slice(0, 10)
  } = params;

  const activeAppointments = leadershipAppointments.filter(appointment =>
    appointment.scope_type === 'branch' &&
    appointment.branch_id &&
    isCurrentLeadershipAppointment(appointment, today)
  );

  const countByBranch = new Map<string, { total: number; active: number }>();
  if (branchMemberCounts && Object.keys(branchMemberCounts).length > 0) {
    Object.entries(branchMemberCounts).forEach(([branchId, counts]) => {
      countByBranch.set(branchId, { total: counts.total, active: counts.active });
    });
  } else {
    profiles.forEach(member => {
      if (!member.branch_id || member.membership_status === 'archived') return;
      const current = countByBranch.get(member.branch_id) || { total: 0, active: 0 };
      current.total += 1;
      if (!member.membership_status || member.membership_status === 'active') current.active += 1;
      countByBranch.set(member.branch_id, current);
    });
  }

  return branches
    .filter(branch => !branch.district_id)
    .sort((a, b) => {
      const mainDiff = Number(Boolean(b.is_main_branch)) - Number(Boolean(a.is_main_branch));
      return mainDiff || a.name.localeCompare(b.name);
    })
    .map(branch => {
      const counts = countByBranch.get(branch.id) || { total: 0, active: 0 };
      const leaders = activeAppointments.filter(appointment => appointment.branch_id === branch.id);
      return {
        branch,
        memberCount: counts.total,
        activeMemberCount: counts.active,
        leaderCount: leaders.length,
        hasPastor: leaders.some(leader => leader.title.toLowerCase().includes('pastor'))
      };
    });
}


/** Save the database-authoritative GPS check-in radius for a branch. */
export async function setBranchGeofenceRadius(branchId: string, radiusMeters: number): Promise<ChurchBranch> {
  if (!Number.isInteger(radiusMeters) || radiusMeters < 50 || radiusMeters > 500) throw new Error('Geofence radius must be a whole number between 50 and 500 metres.');
  const { data, error } = await supabase.rpc('set_branch_geofence_radius', { p_branch_id: branchId, p_radius_meters: radiusMeters });
  if (error) throw error;
  if (!data) throw new Error('The branch geofence setting could not be confirmed.');
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('church_branches_updated'));
  return normalizeChurchBranch(data);
}
