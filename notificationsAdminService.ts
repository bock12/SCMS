import { supabase } from './supabaseClient';
import { resolveDataClient } from './supabaseIntegration';

export type NotificationType = 'announcement' | 'reminder' | 'alert' | 'event';
export type NotificationStatus = 'draft' | 'published' | 'archived';

export interface ChurchNotificationRecord {
  id: string;
  branch_id: string | null;
  title: string;
  message: string;
  notification_type: NotificationType;
  status: NotificationStatus;
  created_by_profile_id: string | null;
  created_at: string;
  published_at: string | null;
}

export interface SaveNotificationInput {
  id?: string | null;
  branchId?: string | null;
  title: string;
  message: string;
  notificationType: NotificationType;
  status: NotificationStatus;
}

export async function listManageableNotifications(): Promise<ChurchNotificationRecord[]> {
  const client = resolveDataClient(supabase);
  const { data, error } = await client
    .from('notifications')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message || 'Unable to load announcements.');
  }
  return (data || []) as ChurchNotificationRecord[];
}

export async function saveNotification(input: SaveNotificationInput): Promise<ChurchNotificationRecord> {
  const client = resolveDataClient(supabase);
  const { data, error } = await client.rpc('save_notification', {
    p_notification_id: input.id ?? null,
    p_branch_id: input.branchId ?? null,
    p_title: input.title,
    p_message: input.message,
    p_notification_type: input.notificationType,
    p_status: input.status
  });

  if (error) {
    throw new Error(error.message || 'Unable to save announcement.');
  }
  return data as ChurchNotificationRecord;
}

export async function deleteDraftNotification(notificationId: string): Promise<boolean> {
  const client = resolveDataClient(supabase);
  const { data, error } = await client.rpc('delete_draft_notification', {
    p_notification_id: notificationId
  });

  if (error) {
    throw new Error(error.message || 'Unable to delete draft announcement.');
  }
  return Boolean(data);
}
