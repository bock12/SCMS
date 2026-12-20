import { supabase } from './supabaseClient';
import { resolveDataClient } from './supabaseIntegration';

export interface ChurchResource {
  id: string;
  branch_id?: string | null;
  name: string;
  category: 'Venue & Rooms' | 'Audio/Visual & Sound' | 'Seating & Furniture' | 'Power & Utilities' | 'Vestments & Hospitality';
  total_quantity: number;
  available_quantity: number;
  unit_rental_cost_sle: number; // Cost in SLE if rented/allocated
  location: string;
  status: 'available' | 'maintenance' | 'reserved' | 'retired';
}

export interface EventResourceReservation {
  id: string;
  event_id: string;
  event_title: string;
  resource_id: string;
  resource_name: string;
  category: string;
  quantity_reserved: number;
  rental_cost_sle: number; // Quantity * Unit Cost
  status: 'confirmed' | 'pending' | 'returned' | 'cancelled';
  reserved_at: string;
  notes?: string;
}

export interface FacilityResourceRecord {
  id: string;
  branch_id: string | null;
  name: string;
  category: string;
  total_quantity: number;
  unit_rental_cost_sle: number;
  location: string;
  status: 'available' | 'maintenance' | 'retired';
  created_by_profile_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ResourceReservationRecord {
  id: string;
  event_id: string;
  resource_id: string;
  branch_id: string | null;
  quantity_reserved: number;
  unit_cost_snapshot_sle: number;
  rental_cost_sle: number;
  status: 'pending' | 'confirmed' | 'returned' | 'cancelled';
  idempotency_key: string | null;
  notes: string | null;
  reserved_by_profile_id: string | null;
  reserved_at: string;
  returned_at: string | null;
  cancelled_at: string | null;
  updated_at: string;
}

export async function listFacilityResources(): Promise<FacilityResourceRecord[]> {
  const client = resolveDataClient(supabase);
  const { data, error } = await client
    .from('facility_resources')
    .select('*')
    .order('name', { ascending: true });
  if (error) throw new Error(error.message || 'Unable to load facility resources.');
  return (data || []) as FacilityResourceRecord[];
}

export async function saveFacilityResource(input: {
  id?: string | null;
  branchId?: string | null;
  name: string;
  category: string;
  totalQuantity: number;
  unitRentalCostSle: number;
  location?: string;
  status?: 'available' | 'maintenance' | 'retired';
}): Promise<FacilityResourceRecord> {
  const client = resolveDataClient(supabase);
  const { data, error } = await client.rpc('save_facility_resource', {
    p_resource_id: input.id ?? null,
    p_branch_id: input.branchId ?? null,
    p_name: input.name.trim(),
    p_category: input.category.trim() || 'Venue & Rooms',
    p_total_quantity: input.totalQuantity,
    p_unit_rental_cost_sle: input.unitRentalCostSle,
    p_location: (input.location || '').trim(),
    p_status: input.status || 'available'
  });
  if (error) throw new Error(error.message || 'Unable to save facility resource.');
  return data as FacilityResourceRecord;
}

export async function listEventResourceReservations(eventId?: string): Promise<ResourceReservationRecord[]> {
  const client = resolveDataClient(supabase);
  let query = client
    .from('resource_reservations')
    .select('*')
    .order('reserved_at', { ascending: false });
  if (eventId) query = query.eq('event_id', eventId);
  const { data, error } = await query;
  if (error) throw new Error(error.message || 'Unable to load resource reservations.');
  return (data || []) as ResourceReservationRecord[];
}

export async function reserveEventResource(input: {
  eventId: string;
  resourceId: string;
  quantity: number;
  notes?: string;
  idempotencyKey?: string;
}): Promise<ResourceReservationRecord> {
  const client = resolveDataClient(supabase);
  const idempotencyKey =
    input.idempotencyKey?.trim() ||
    (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `resv-${crypto.randomUUID()}`
      : `resv-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
  const { data, error } = await client.rpc('reserve_event_resource', {
    p_event_id: input.eventId,
    p_resource_id: input.resourceId,
    p_quantity: input.quantity,
    p_notes: input.notes?.trim() || null,
    p_idempotency_key: idempotencyKey
  });
  if (error) throw new Error(error.message || 'Unable to reserve resource.');
  return data as ResourceReservationRecord;
}

export async function updateResourceReservationStatus(
  reservationId: string,
  status: 'confirmed' | 'returned' | 'cancelled',
  notes?: string
): Promise<ResourceReservationRecord> {
  const client = resolveDataClient(supabase);
  const { data, error } = await client.rpc('update_resource_reservation_status', {
    p_reservation_id: reservationId,
    p_status: status,
    p_notes: notes?.trim() || null
  });
  if (error) throw new Error(error.message || 'Unable to update reservation status.');
  return data as ResourceReservationRecord;
}

// Legacy local helpers preserved solely for EventWorkspaceModal UI compatibility.
// Authoritative persistence uses the protected database RPCs above.
const RESOURCES_STORAGE_KEY = 'faithconnect_church_resources_v1';
const RESERVATIONS_STORAGE_KEY = 'faithconnect_event_resource_reservations_v1';

export const INITIAL_RESOURCES: ChurchResource[] = [
  { id: 'res-1', name: 'Main Sanctuary Auditorium', category: 'Venue & Rooms', total_quantity: 1, available_quantity: 1, unit_rental_cost_sle: 500, location: 'Central Complex Floor 1', status: 'available' },
  { id: 'res-2', name: 'Fellowship & Dining Hall', category: 'Venue & Rooms', total_quantity: 1, available_quantity: 1, unit_rental_cost_sle: 300, location: 'Annex Building', status: 'available' },
  { id: 'res-3', name: 'Padded Banquet Chairs (Set of 50)', category: 'Seating & Furniture', total_quantity: 10, available_quantity: 8, unit_rental_cost_sle: 150, location: 'Logistics Warehouse', status: 'available' },
  { id: 'res-4', name: 'Shure Wireless Vocal Mic Console (4x Units)', category: 'Audio/Visual & Sound', total_quantity: 3, available_quantity: 2, unit_rental_cost_sle: 250, location: 'Media Studio', status: 'available' },
  { id: 'res-5', name: 'Optoma 4K HD Laser Projector & Screen', category: 'Audio/Visual & Sound', total_quantity: 2, available_quantity: 2, unit_rental_cost_sle: 200, location: 'Media Control Booth', status: 'available' },
  { id: 'res-6', name: '50kVA Heavy-Duty Standby Generator & Fuel Logistics', category: 'Power & Utilities', total_quantity: 1, available_quantity: 1, unit_rental_cost_sle: 400, location: 'Power Plant Enclosure', status: 'available' }
];

export const getChurchResources = (): ChurchResource[] => {
  try {
    const raw = localStorage.getItem(RESOURCES_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.error("Error loading church resources:", e);
  }
  return INITIAL_RESOURCES;
};

export const saveChurchResources = (resources: ChurchResource[]): void => {
  try {
    localStorage.setItem(RESOURCES_STORAGE_KEY, JSON.stringify(resources));
    window.dispatchEvent(new Event('church_resources_updated'));
  } catch (e) {
    console.error("Error saving church resources:", e);
  }
};

export const getEventResourceReservations = (eventId?: string): EventResourceReservation[] => {
  try {
    const raw = localStorage.getItem(RESERVATIONS_STORAGE_KEY);
    if (raw) {
      const all: EventResourceReservation[] = JSON.parse(raw);
      if (eventId) return all.filter(r => r.event_id === eventId);
      return all;
    }
  } catch (e) {
    console.error("Error loading resource reservations:", e);
  }
  return [];
};

export const saveEventResourceReservations = (reservations: EventResourceReservation[]): void => {
  try {
    localStorage.setItem(RESERVATIONS_STORAGE_KEY, JSON.stringify(reservations));
    window.dispatchEvent(new Event('resource_reservations_updated'));
  } catch (e) {
    console.error("Error saving resource reservations:", e);
  }
};
