import { supabase } from './supabaseClient';
import type { ChurchEvent } from './types';

export type EventAuthoringAction = 'create' | 'update' | 'cancel';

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
