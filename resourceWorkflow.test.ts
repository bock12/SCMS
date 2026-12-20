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

const { supabase } = await import('./supabaseClient');
const {
  isValidResourceUrl,
  getChurchResources,
  saveChurchResource,
  deleteChurchResource
} = await import('./churchResourceService');
const {
  listFacilityResources,
  saveFacilityResource,
  listEventResourceReservations,
  reserveEventResource,
  updateResourceReservationStatus
} = await import('./resourceService');

async function signInAs(email: string) {
  const res = await supabase.auth.signInWithPassword({ email, password: 'password123' });
  expect(res.error).toBeNull();
}

beforeEach(async () => {
  memoryStorage.clear();
  await signInAs('admin@faithconnect.church');
});

describe('CORE-RES-001 protected resources and facility reservations', () => {
  test('validates resource URLs strictly to http and https schemes', () => {
    expect(isValidResourceUrl('https://example.org/guide.pdf')).toBe(true);
    expect(isValidResourceUrl('http://example.org/video')).toBe(true);
    expect(isValidResourceUrl('javascript:alert(1)')).toBe(false);
    expect(isValidResourceUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isValidResourceUrl('ftp://example.org/file.pdf')).toBe(false);
    expect(isValidResourceUrl('https://example.org/with space')).toBe(false);
  });

  test('blocks direct DML on church_resources, facility_resources, and resource_reservations', async () => {
    const directInsertResource = await supabase.from('church_resources').insert({
      title: 'Bypass Attempt',
      category: 'General',
      resource_type: 'document',
      resource_url: 'https://example.org/bypass.pdf',
      visibility: 'members_only',
      status: 'published'
    });
    expect(directInsertResource.error).not.toBeNull();

    const directInsertFacility = await supabase.from('facility_resources').insert({
      name: 'Direct Hall',
      category: 'Venue & Rooms',
      total_quantity: 1,
      unit_rental_cost_sle: 100
    });
    expect(directInsertFacility.error).not.toBeNull();

    const directInsertReservation = await supabase.from('resource_reservations').insert({
      event_id: 'evt-1',
      resource_id: 'fr-1',
      quantity_reserved: 1
    });
    expect(directInsertReservation.error).not.toBeNull();
  });

  test('denies member authoring and invalid URLs while enforcing staff_only visibility', async () => {
    await expect(
      saveChurchResource({
        title: 'Unsafe Link',
        description: '',
        category: 'General',
        resource_type: 'link',
        resource_url: 'javascript:alert(1)',
        visibility: 'members_only',
        status: 'published'
      })
    ).rejects.toThrow();

    const staffDoc = await saveChurchResource({
      title: 'Internal Operations Manual',
      description: 'Staff only playbook',
      category: 'Operations',
      resource_type: 'document',
      resource_url: 'https://example.org/internal-ops.pdf',
      visibility: 'staff_only',
      status: 'published',
      branch_id: 'branch-1'
    });

    const memberDoc = await saveChurchResource({
      title: 'Welcome Packet',
      description: 'For all active members',
      category: 'New Members',
      resource_type: 'document',
      resource_url: 'https://example.org/welcome.pdf',
      visibility: 'members_only',
      status: 'published',
      branch_id: 'branch-1'
    });

    await signInAs('member@faithconnect.church');
    await expect(
      saveChurchResource({
        title: 'Unauthorized Resource',
        description: '',
        category: 'General',
        resource_type: 'document',
        resource_url: 'https://example.org/unauth.pdf',
        visibility: 'members_only',
        status: 'published'
      })
    ).rejects.toThrow();

    const memberVisible = await getChurchResources(false);
    expect(memberVisible.some(r => r.id === memberDoc.id)).toBe(true);
    expect(memberVisible.some(r => r.id === staffDoc.id)).toBe(false);

    await signInAs('admin@faithconnect.church');
    await deleteChurchResource(staffDoc.id);
    const { data: logs } = await supabase.from('audit_logs').select('*');
    const actions = (logs || []).map((row: { action: string }) => row.action);
    expect(actions).toContain('resource.published');
    expect(actions).toContain('resource.deleted');
  });

  test('enforces idempotency, oversubscription guard, quantity shrink guard, and closed-status transitions on facility reservations', async () => {
    const projector = await saveFacilityResource({
      branchId: 'branch-1',
      name: 'Main Sanctuary Projector',
      category: 'Audio/Visual & Sound',
      totalQuantity: 2,
      unitRentalCostSle: 250,
      location: 'Media Booth',
      status: 'available'
    });
    expect((await listFacilityResources()).some(r => r.id === projector.id)).toBe(true);

    const first = await reserveEventResource({
      eventId: 'evt-1',
      resourceId: projector.id,
      quantity: 2,
      notes: 'Sunday service',
      idempotencyKey: 'resv-idem-001'
    });
    expect(first.rental_cost_sle).toBe(500);

    // Idempotent replay returns same reservation without double-booking
    const replay = await reserveEventResource({
      eventId: 'evt-1',
      resourceId: projector.id,
      quantity: 2,
      notes: 'Sunday service retry',
      idempotencyKey: 'resv-idem-001'
    });
    expect(replay.id).toBe(first.id);

    // Oversubscription denied
    await expect(
      reserveEventResource({
        eventId: 'evt-1',
        resourceId: projector.id,
        quantity: 1,
        idempotencyKey: 'resv-idem-002'
      })
    ).rejects.toThrow();

    // Shrinking total quantity below active reservations denied
    await expect(
      saveFacilityResource({
        id: projector.id,
        branchId: 'branch-1',
        name: 'Main Sanctuary Projector',
        category: 'Audio/Visual & Sound',
        totalQuantity: 1,
        unitRentalCostSle: 250,
        location: 'Media Booth',
        status: 'available'
      })
    ).rejects.toThrow();

    const returned = await updateResourceReservationStatus(first.id, 'returned', 'Returned intact');
    expect(returned.status).toBe('returned');

    // Cannot transition out of a closed status
    await expect(
      updateResourceReservationStatus(first.id, 'cancelled', 'Too late')
    ).rejects.toThrow();

    // After return, capacity is freed and another reservation succeeds
    const nextResv = await reserveEventResource({
      eventId: 'evt-1',
      resourceId: projector.id,
      quantity: 1,
      idempotencyKey: 'resv-idem-003'
    });
    expect(nextResv.id).not.toBe(first.id);
    expect((await listEventResourceReservations('evt-1')).length).toBe(2);

    const { data: logs } = await supabase.from('audit_logs').select('*');
    const actions = (logs || []).map((row: { action: string }) => row.action);
    expect(actions).toContain('facility_resource.created');
    expect(actions).toContain('resource_reservation.created');
    expect(actions).toContain('resource_reservation.returned');
  });
});
