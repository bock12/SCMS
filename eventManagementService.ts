import { supabase } from './supabaseClient';
import { supabaseDataClient, supabaseMemberIntegrationEnabled } from './supabaseIntegration';
import type { ChurchEvent, EventLevel, EventRecurrence, EventRecurrenceRuleConfig, EventTargetAudience } from './types';

export type EventAuthoringAction = 'create' | 'update' | 'cancel';

function getPublicEventsReadClient(): any {
  if (supabaseMemberIntegrationEnabled && supabaseDataClient) {
    return supabaseDataClient;
  }
  return supabase;
}

function sanitizePublicEventLink(raw: unknown): string | undefined {
  const value = String(raw || '').trim();
  if (!value) return undefined;
  if (/^https?:\/\//i.test(value) || (value.startsWith('/') && !value.startsWith('//'))) {
    return value;
  }
  return undefined;
}

function sanitizePublicEventImage(raw: unknown): string | undefined {
  const value = String(raw || '').trim();
  if (!value) return undefined;
  if (/^https?:\/\//i.test(value) || (value.startsWith('/') && !value.startsWith('//'))) {
    return value;
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/i.test(value)) {
    return value;
  }
  return undefined;
}

function normalizePublicWebsiteEventRow(row: any): ChurchEvent {
  const branchId = row?.branch_id ? String(row.branch_id) : undefined;
  const rawLevel = String(row?.event_level || '').trim();
  const eventLevel: EventLevel =
    rawLevel === 'branch' || rawLevel === 'district' || rawLevel === 'church'
      ? rawLevel
      : branchId
        ? 'branch'
        : 'church';

  return {
    id: String(row?.id || ''),
    branch_id: branchId,
    district_id: row?.district_id ?? null,
    event_level: eventLevel,
    title: String(row?.title || ''),
    description: String(row?.description || ''),
    category: row?.category || 'Worship Service',
    start_time: String(row?.start_time || ''),
    end_time: String(row?.end_time || ''),
    location: String(row?.location || ''),
    latitude: row?.latitude === null || row?.latitude === undefined ? null : Number(row.latitude),
    longitude: row?.longitude === null || row?.longitude === undefined ? null : Number(row.longitude),
    is_virtual: Boolean(row?.is_virtual),
    virtual_link: sanitizePublicEventLink(row?.virtual_link),
    featured_image: sanitizePublicEventImage(row?.featured_image),
    organizer_name: row?.organizer_name ? String(row.organizer_name) : undefined,
    target_audience: (row?.target_audience || undefined) as EventTargetAudience | undefined,
    registration_required: Boolean(row?.registration_required),
    max_attendees:
      row?.max_attendees === null || row?.max_attendees === undefined
        ? undefined
        : Number(row.max_attendees),
    registered_count:
      row?.registered_count === null || row?.registered_count === undefined
        ? 0
        : Number(row.registered_count),
    status: row?.status === 'ongoing' ? 'ongoing' : 'upcoming',
    recurrence: (row?.recurrence || 'one_time') as EventRecurrence,
    recurrence_pattern: row?.recurrence_pattern ? String(row.recurrence_pattern) : undefined,
    recurrence_end_date: row?.recurrence_end_date ? String(row.recurrence_end_date) : undefined,
    next_occurrence: row?.next_occurrence ? String(row.next_occurrence) : undefined,
    recurrence_nth:
      row?.recurrence_nth === null || row?.recurrence_nth === undefined
        ? undefined
        : Number(row.recurrence_nth),
    recurrence_weekday:
      row?.recurrence_weekday === null || row?.recurrence_weekday === undefined
        ? undefined
        : Number(row.recurrence_weekday),
    excluded_months: Array.isArray(row?.excluded_months) ? row.excluded_months.map(Number) : [],
    recurrence_config:
      row?.recurrence_config && typeof row.recurrence_config === 'object'
        ? (row.recurrence_config as EventRecurrenceRuleConfig)
        : undefined,
    is_combined_service: Boolean(row?.is_combined_service),
    preempts_regular_service: Boolean(row?.preempts_regular_service)
  };
}

export const listPublicWebsiteEvents = async (clientOverride?: any): Promise<ChurchEvent[]> => {
  try {
    const client = clientOverride || getPublicEventsReadClient();
    const { data, error } = await client.rpc('get_public_website_events');
    if (!error && Array.isArray(data)) {
      return data
        .filter((row: any) => ['upcoming', 'ongoing'].includes(String(row?.status || 'upcoming')))
        .map(normalizePublicWebsiteEventRow)
        .filter(row => Boolean(row.id));
    }
    return [];
  } catch {
    return [];
  }
};

export const manageChurchEvent = async (
  action: EventAuthoringAction,
  eventId: string | null,
  payload: Record<string, unknown> = {}
): Promise<ChurchEvent> => {
  const { data, error } = await supabase.rpc('manage_event', {
    p_action: action,
    p_event_id: eventId,
    p_payload: payload
  });
  if (error) throw error;
  if (!data) throw new Error('The event operation did not return a saved event.');
  return data as ChurchEvent;
};

export const createChurchEvent = (payload: Record<string, unknown>) =>
  manageChurchEvent('create', null, payload);

export const updateChurchEvent = (eventId: string, payload: Record<string, unknown>) =>
  manageChurchEvent('update', eventId, payload);

export const cancelChurchEvent = (eventId: string) =>
  manageChurchEvent('cancel', eventId);
