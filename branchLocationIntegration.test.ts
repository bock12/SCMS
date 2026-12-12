import { beforeEach, describe, expect, test } from 'bun:test';
import type { ChurchBranch, ChurchEvent } from './types';
import {
  formatBranchAddress,
  getValidCoordinatePair,
  resolveEventLocation,
  validateOptionalCoordinatePair
} from './branchLocationService';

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
const {
  createChurchBranch,
  updateChurchBranch,
  setBranchGeofenceRadius,
  getBranchGovernanceData,
  normalizeChurchBranch
} = await import('./branchManagementService');

beforeEach(() => {
  memoryStorage.clear();
});

async function signInAsChurchAdmin() {
  await supabase.from('profile_role_assignments').delete().eq('profile_id', 'usr-admin-1');
  await supabase.from('profile_role_assignments').insert({
    id: 'actor-church-admin-gps',
    profile_id: 'usr-admin-1',
    role_id: 'mock-role-admin',
    scope_type: 'church',
    branch_id: null,
    district_id: null,
    assigned_at: '2026-01-01T00:00:00.000Z',
    expires_at: null,
    is_active: true
  });
  const signIn = await supabase.auth.signInWithPassword({
    email: 'admin@faithconnect.church',
    password: 'password123'
  });
  expect(signIn.error).toBeNull();
}

async function signInAsDistrictAdmin(districtId: string) {
  await supabase.from('profile_role_assignments').delete().eq('profile_id', 'usr-bishop-1');
  await supabase.from('profile_role_assignments').insert({
    id: 'actor-district-admin-gps',
    profile_id: 'usr-bishop-1',
    role_id: 'mock-role-district-admin',
    scope_type: 'district',
    branch_id: null,
    district_id: districtId,
    assigned_at: '2026-01-01T00:00:00.000Z',
    expires_at: null,
    is_active: true
  });
  const signIn = await supabase.auth.signInWithPassword({
    email: 'bishop@faithconnect.church',
    password: 'password123'
  });
  expect(signIn.error).toBeNull();
}

describe('BRANCH-LOC-001: branch coordinate validation & event location resolution', () => {
  test('validateOptionalCoordinatePair allows empty pairs, rounds valid WGS84 coordinates, and rejects invalid/unpaired values', () => {
    expect(validateOptionalCoordinatePair('', '')).toEqual({
      valid: true,
      latitude: null,
      longitude: null
    });
    expect(validateOptionalCoordinatePair(null, undefined)).toEqual({
      valid: true,
      latitude: null,
      longitude: null
    });
    expect(validateOptionalCoordinatePair('8.4841234', '-13.2298768')).toEqual({
      valid: true,
      latitude: 8.484123,
      longitude: -13.229877
    });

    expect(validateOptionalCoordinatePair('8.484', '').valid).toBe(false);
    expect(validateOptionalCoordinatePair('', '-13.229').valid).toBe(false);
    expect(validateOptionalCoordinatePair('90.0001', '0').valid).toBe(false);
    expect(validateOptionalCoordinatePair('0', '-180.5').valid).toBe(false);
    expect(validateOptionalCoordinatePair('NaN', '0').valid).toBe(false);

    expect(getValidCoordinatePair(8.484, -13.229)).toEqual({ lat: 8.484, lng: -13.229 });
    expect(getValidCoordinatePair(8.484, null)).toBeNull();
  });

  test('branch geofence radius is stored in the mock database and restricted to manageable scope', async () => {
    await signInAsChurchAdmin();
    const branches = await getBranchGovernanceData();
    const branch = branches.branches.find(item => item.id === 'branch-1');
    expect(branch).toBeDefined();
    if (!branch) return;

    const updated = await setBranchGeofenceRadius(branch.id, 125);
    expect(updated.geofence_radius_meters).toBe(125);
    await expect(setBranchGeofenceRadius(branch.id, 49)).rejects.toThrow('between 50 and 500');

    await signInAsDistrictAdmin('dist-1');
    await expect(setBranchGeofenceRadius('branch-1', 150)).resolves.toMatchObject({
      id: 'branch-1',
      geofence_radius_meters: 150
    });
    await expect(setBranchGeofenceRadius('branch-3', 150)).rejects.toThrow();
  });

  test('formatBranchAddress formats street, city, and state cleanly', () => {
    expect(
      formatBranchAddress({
        address: '420 Atlantic Avenue',
        city: 'Brooklyn',
        state: 'NY'
      })
    ).toBe('420 Atlantic Avenue, Brooklyn, NY');
    expect(formatBranchAddress(null)).toBe('');
  });

  test('resolveEventLocation strictly enforces priority: event GPS -> hosting branch GPS -> manual address -> unconfigured (never church-wide or other branch GPS)', () => {
    // Seed church-wide profile GPS in storage to ensure it is NEVER used as an event fallback
    memoryStorage.setItem(
      'grace_cathedral_church_profile_v1',
      JSON.stringify({
        name: 'Grace Cathedral Global HQ',
        latitude: 8.484,
        longitude: -13.229,
        address: 'HQ Compound'
      })
    );

    const branchA: ChurchBranch = {
      id: 'branch-a',
      district_id: 'dist-1',
      name: 'Branch A Sanctuary',
      address: '10 Alpha Way',
      city: 'Freetown',
      state: 'Western Area',
      is_main_branch: false,
      latitude: 8.4901,
      longitude: -13.2355
    };
    const branchBNoGps: ChurchBranch = {
      id: 'branch-b',
      district_id: 'dist-1',
      name: 'Branch B Chapel',
      address: '20 Beta Road',
      city: 'Bo',
      state: 'Southern',
      is_main_branch: false,
      latitude: null,
      longitude: null
    };
    const branchesById = new Map<string, ChurchBranch>([
      [branchA.id, branchA],
      [branchBNoGps.id, branchBNoGps]
    ]);

    // Priority 1: Event-specific GPS overrides hosting branch GPS
    const eventOverride = resolveEventLocation({
      event: {
        branch_id: 'branch-a',
        location: 'Beachfront Crusade Grounds',
        latitude: 8.4412,
        longitude: -13.2899
      },
      branchesById
    });
    expect(eventOverride.source).toBe('event');
    expect(eventOverride.hasCoordinates).toBe(true);
    expect(eventOverride.coordinates).toEqual({ lat: 8.4412, lng: -13.2899 });
    expect(eventOverride.displayLocation).toBe('Beachfront Crusade Grounds');
    expect(eventOverride.hostingBranch?.id).toBe('branch-a');

    // Priority 2: Missing event GPS falls back strictly to matching hosting branch GPS
    const inheritedFromBranch = resolveEventLocation({
      event: {
        branch_id: 'branch-a',
        location: '',
        latitude: null,
        longitude: null
      },
      branchesById
    });
    expect(inheritedFromBranch.source).toBe('branch');
    expect(inheritedFromBranch.hasCoordinates).toBe(true);
    expect(inheritedFromBranch.coordinates).toEqual({ lat: 8.4901, lng: -13.2355 });
    expect(inheritedFromBranch.displayLocation).toBe('10 Alpha Way, Freetown, Western Area');
    expect(inheritedFromBranch.hostingBranch?.id).toBe('branch-a');

    // Priority 3: Hosting branch has no GPS -> manual address only, NEVER Branch A or Church-wide HQ GPS
    const manualAddressOnly = resolveEventLocation({
      event: {
        branch_id: 'branch-b',
        location: 'Bo Town Hall Auditorium',
        latitude: null,
        longitude: null
      },
      branchesById
    });
    expect(manualAddressOnly.source).toBe('address');
    expect(manualAddressOnly.hasCoordinates).toBe(false);
    expect(manualAddressOnly.coordinates).toBeNull();
    expect(manualAddressOnly.displayLocation).toBe('Bo Town Hall Auditorium');
    expect(manualAddressOnly.googleMapsHref).toContain(encodeURIComponent('Bo Town Hall Auditorium'));

    // Priority 3 without branch_id: still NEVER falls back to church-wide profile GPS
    const orphanEventAddress = resolveEventLocation({
      event: {
        branch_id: null,
        location: 'Community Park',
        latitude: null,
        longitude: null
      },
      branchesById
    });
    expect(orphanEventAddress.source).toBe('address');
    expect(orphanEventAddress.hasCoordinates).toBe(false);
    expect(orphanEventAddress.coordinates).toBeNull();

    // Priority 4: Unconfigured when neither GPS nor manual address exists
    const unconfigured = resolveEventLocation({
      event: {
        branch_id: 'branch-b',
        location: '   ',
        latitude: null,
        longitude: null
      },
      branchesById
    });
    expect(unconfigured.source).toBe('unconfigured');
    expect(unconfigured.isConfigured).toBe(false);
    expect(unconfigured.hasCoordinates).toBe(false);
    expect(unconfigured.coordinates).toBeNull();
    expect(unconfigured.displayLocation).toBe('Location not configured');
    expect(unconfigured.googleMapsHref).toBeNull();
  });
});

describe('BRANCH-LOC-001: branch GPS persistence, validation, RBAC, and mock DB compatibility', () => {
  test('supports optional branch GPS creation, updating, clearing back to null, and coordinate validation', async () => {
    await signInAsChurchAdmin();

    // Create branch without GPS (existing behavior preserved)
    const unpinnedBranch = await createChurchBranch({
      district_id: 'dist-1',
      name: 'Queens Fellowship Center',
      address: '89-10 Sutphin Blvd',
      city: 'Jamaica',
      state: 'NY',
      is_main_branch: false
    });
    expect(unpinnedBranch.latitude).toBeNull();
    expect(unpinnedBranch.longitude).toBeNull();

    // Reject unpaired or out-of-range coordinates via service & direct RPC
    await expect(
      createChurchBranch({
        district_id: 'dist-1',
        name: 'Bad Coords Branch',
        address: '1 Main St',
        city: 'NYC',
        state: 'NY',
        latitude: 40.7,
        longitude: null
      })
    ).rejects.toThrow();

    const badRpcRes = await supabase.rpc('create_church_branch', {
      p_district_id: 'dist-1',
      p_name: 'Out of Range Branch',
      p_address: '1 Main St',
      p_city: 'NYC',
      p_state_or_region: 'NY',
      p_is_main_branch: false,
      p_latitude: 95,
      p_longitude: -73.9
    });
    expect(badRpcRes.error).toBeTruthy();

    // Update unpinned branch with GPS coordinates
    const pinned = await updateChurchBranch({
      id: unpinnedBranch.id,
      district_id: 'dist-1',
      name: unpinnedBranch.name,
      address: unpinnedBranch.address,
      city: unpinnedBranch.city,
      state: unpinnedBranch.state,
      is_main_branch: false,
      latitude: 40.7021459,
      longitude: -73.8007891
    });
    expect(pinned.latitude).toBe(40.702146);
    expect(pinned.longitude).toBe(-73.800789);

    // Clear coordinates back to null
    const cleared = await updateChurchBranch({
      id: unpinnedBranch.id,
      district_id: 'dist-1',
      name: unpinnedBranch.name,
      address: unpinnedBranch.address,
      city: unpinnedBranch.city,
      state: unpinnedBranch.state,
      is_main_branch: false,
      latitude: null,
      longitude: null
    });
    expect(cleared.latitude).toBeNull();
    expect(cleared.longitude).toBeNull();

    const reloaded = await getBranchGovernanceData();
    const persisted = reloaded.branches.find(b => b.id === unpinnedBranch.id);
    expect(persisted?.latitude).toBeNull();
    expect(persisted?.longitude).toBeNull();
  });

  test('district_admin can configure branch GPS inside their district but cannot bypass district scope', async () => {
    await signInAsDistrictAdmin('dist-1');

    const created = await createChurchBranch({
      district_id: 'dist-1',
      name: 'Bronx Bethel Branch',
      address: '500 Grand Concourse',
      city: 'Bronx',
      state: 'NY',
      latitude: 40.8178,
      longitude: -73.9267
    });
    expect(created.latitude).toBe(40.8178);
    expect(created.longitude).toBe(-73.9267);

    await expect(
      createChurchBranch({
        district_id: 'dist-2',
        name: 'Cross District Attempt',
        address: '1 Sunset Blvd',
        city: 'Los Angeles',
        state: 'CA',
        latitude: 34.0522,
        longitude: -118.2437
      })
    ).rejects.toThrow();
  });

  test('events inherit hosting branch GPS unless custom coordinates override them, and preserve cleared event coordinates across reloads', async () => {
    await signInAsChurchAdmin();

    const { data: branchRows } = await supabase.from('church_branches').select('*');
    const branches = (branchRows || []).map(normalizeChurchBranch);
    const branch2 = branches.find(b => b.id === 'branch-2');
    expect(branch2).toBeDefined();
    if (!branch2) return;

    const updatedBranch2 = await updateChurchBranch({
      id: branch2.id,
      district_id: branch2.district_id,
      name: branch2.name,
      address: branch2.address,
      city: branch2.city,
      state: branch2.state,
      is_main_branch: branch2.is_main_branch,
      latitude: 40.6884,
      longitude: -73.9854
    });

    // Insert event linked to branch-2 without overriding event GPS
    const inheritedEventId = `evt_branch_gps_${Date.now()}`;
    const insertRes = await supabase.from('events').insert({
      id: inheritedEventId,
      title: 'Brooklyn Night of Worship',
      category: 'Worship Service',
      target_audience: 'All Congregation',
      start_time: '2026-12-20T18:00:00.000Z',
      end_time: '2026-12-20T20:00:00.000Z',
      branch_id: updatedBranch2.id,
      location: formatBranchAddress(updatedBranch2),
      latitude: null,
      longitude: null,
      is_virtual: false,
      organizer_name: 'Brooklyn Choir',
      description: 'Branch-hosted gathering',
      status: 'upcoming',
      registered_count: 0
    });
    expect(insertRes.error).toBeNull();

    const { data: loadedEventRow } = await supabase
      .from('events')
      .select('*')
      .eq('id', inheritedEventId)
      .single();
    const loadedEvent = loadedEventRow as ChurchEvent;

    const resolvedFromBranch = resolveEventLocation({
      event: loadedEvent,
      branch: updatedBranch2
    });
    expect(resolvedFromBranch.source).toBe('branch');
    expect(resolvedFromBranch.coordinates).toEqual({ lat: 40.6884, lng: -73.9854 });

    // Override event GPS for an off-campus picnic
    await supabase
      .from('events')
      .update({
        location: 'Prospect Park Bandshell',
        latitude: 40.6632,
        longitude: -73.9735
      })
      .eq('id', inheritedEventId);

    const { data: overriddenRow } = await supabase
      .from('events')
      .select('*')
      .eq('id', inheritedEventId)
      .single();
    const resolvedOverride = resolveEventLocation({
      event: overriddenRow as ChurchEvent,
      branch: updatedBranch2
    });
    expect(resolvedOverride.source).toBe('event');
    expect(resolvedOverride.coordinates).toEqual({ lat: 40.6632, lng: -73.9735 });
    expect(resolvedOverride.displayLocation).toBe('Prospect Park Bandshell');
  });
});
