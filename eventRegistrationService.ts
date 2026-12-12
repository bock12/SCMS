import type { EventRegistration } from './types';
import { supabase } from './supabaseClient';
import { supabaseDataClient, supabaseMemberIntegrationEnabled } from './supabaseIntegration';

export interface PublicEventRsvpResult {
  registration_id: string;
  event_id: string;
  status: 'confirmed' | 'waitlist';
  attendee_name: string;
  registered_count: number;
  max_attendees?: number | null;
  registered_at: string;
}

const PUBLIC_RSVP_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function submitPublicEventRsvp(input: {
  eventId: string;
  fullName: string;
  email: string;
  phone?: string | null;
}): Promise<PublicEventRsvpResult> {
  const eventId = String(input.eventId || '').trim();
  const fullName = String(input.fullName || '').trim();
  const email = String(input.email || '').trim().toLowerCase();
  const phone = input.phone ? String(input.phone).trim() : '';

  if (!eventId) {
    throw new Error('Select an event before submitting an RSVP.');
  }
  if (fullName.length < 2 || fullName.length > 120) {
    throw new Error('Please enter your full name (2 to 120 characters).');
  }
  if (email.length < 5 || email.length > 160 || !PUBLIC_RSVP_EMAIL_REGEX.test(email)) {
    throw new Error('Please enter a valid email address.');
  }
  if (phone.length > 40) {
    throw new Error('Phone number cannot exceed 40 characters.');
  }

  const client = supabaseMemberIntegrationEnabled && supabaseDataClient ? supabaseDataClient : supabase;
  const { data, error } = await client.rpc('submit_public_event_rsvp', {
    p_event_id: eventId,
    p_full_name: fullName,
    p_email: email,
    p_phone: phone || null
  });

  if (error) {
    throw new Error(error.message || 'Unable to submit RSVP right now.');
  }
  if (!data) {
    throw new Error('The RSVP response could not be confirmed.');
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('church_events_updated'));
  }

  return data as PublicEventRsvpResult;
}

export async function registerEventMember(input: {
  eventId: string;
  memberId: string;
  email?: string | null;
  phone?: string | null;
}): Promise<EventRegistration> {
  const { data, error } = await supabase.rpc('manage_event_registration', {
    p_action: 'register_member',
    p_event_id: input.eventId,
    p_member_id: input.memberId,
    p_email: input.email || null,
    p_phone: input.phone || null
  });
  if (error) throw error;
  if (!data) throw new Error('The member registration was not saved.');
  return data as EventRegistration;
}

export async function registerEventGuest(input: {
  eventId: string;
  name: string;
  email?: string | null;
  phone?: string | null;
}): Promise<EventRegistration> {
  if (!input.name.trim()) throw new Error('Enter the guest name.');
  const { data, error } = await supabase.rpc('manage_event_registration', {
    p_action: 'register_guest',
    p_event_id: input.eventId,
    p_member_name: input.name.trim(),
    p_email: input.email || null,
    p_phone: input.phone || null
  });
  if (error) throw error;
  if (!data) throw new Error('The guest registration was not saved.');
  return data as EventRegistration;
}

export async function cancelEventRegistration(registrationId: string): Promise<EventRegistration> {
  const { data, error } = await supabase.rpc('manage_event_registration', {
    p_action: 'cancel',
    p_registration_id: registrationId
  });
  if (error) throw error;
  if (!data) throw new Error('The registration cancellation was not saved.');
  return data as EventRegistration;
}

export async function updateEventRegistrationAttendance(
  registrationId: string,
  status: 'check_in' | 'mark_absent'
): Promise<EventRegistration> {
  const { data, error } = await supabase.rpc('manage_event_registration', {
    p_action: status,
    p_registration_id: registrationId
  });
  if (error) throw error;
  if (!data) throw new Error('The event attendance update was not saved.');
  return data as EventRegistration;
}

/**
 * Checks in the authenticated member's own profile. The event ID is the only
 * identity input; the database resolves the member from the authenticated session.
 */
export async function selfCheckInEvent(input: {
  eventId: string;
  occurrenceDate?: string | null;
  latitude: number;
  longitude: number;
  accuracyMeters: number;
}): Promise<EventRegistration> {
  const coordinates = [input.latitude, input.longitude, input.accuracyMeters];
  if (!coordinates.every(Number.isFinite) ||
      input.latitude < -90 || input.latitude > 90 ||
      input.longitude < -180 || input.longitude > 180 ||
      input.accuracyMeters <= 0 || input.accuracyMeters > 100) {
    throw new Error('A valid device GPS location with accuracy of 100 metres or better is required.');
  }
  const { data, error } = await supabase.rpc('self_check_in_event', {
    p_event_id: input.eventId,
    p_occurrence_date: input.occurrenceDate || null,
    p_latitude: input.latitude,
    p_longitude: input.longitude,
    p_accuracy_meters: input.accuracyMeters
  });
  if (error) throw error;
  if (!data) throw new Error('Your event check-in could not be confirmed.');
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('church_events_updated'));
  }
  return data as EventRegistration;
}
