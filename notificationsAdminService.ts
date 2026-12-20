import { supabase } from './supabaseClient';
import { resolveDataClient } from './supabaseIntegration';

export type NotificationType = 'announcement' | 'reminder' | 'alert' | 'event';
export type NotificationStatus = 'draft' | 'published' | 'archived';
export type NotificationAudienceScope = 'church' | 'district' | 'branch' | 'ministry' | 'selected';

export interface ChurchNotificationRecord {
  id: string;
  branch_id: string | null;
  district_id?: string | null;
  ministry_id?: string | null;
  audience_scope?: NotificationAudienceScope;
  idempotency_key?: string | null;
  title: string;
  message: string;
  notification_type: NotificationType;
  status: NotificationStatus;
  created_by_profile_id: string | null;
  created_at: string;
  published_at: string | null;
  last_published_at?: string | null;
  delivery_attempts?: number;
  recipient_count?: number;
}

export interface NotificationRecipientRecord {
  id: string;
  notification_id: string;
  profile_id: string;
  delivery_status: 'pending' | 'sent' | 'failed';
  delivered_at: string | null;
  read_at: string | null;
  attempt_count: number;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface SaveNotificationInput {
  id?: string | null;
  branchId?: string | null;
  title: string;
  message: string;
  notificationType: NotificationType;
  status: NotificationStatus;
}

export interface PublishNotificationInput {
  id?: string | null;
  branchId?: string | null;
  districtId?: string | null;
  ministryId?: string | null;
  audienceScope?: NotificationAudienceScope;
  recipientProfileIds?: string[];
  title: string;
  message: string;
  notificationType: NotificationType;
  idempotencyKey?: string;
}

export interface PublishNotificationResult {
  notification: ChurchNotificationRecord;
  notification_id: string;
  status: NotificationStatus;
  recipient_count: number;
  delivered_count: number;
  idempotent_replay: boolean;
  published_at: string;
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

export async function publishNotification(input: PublishNotificationInput): Promise<PublishNotificationResult> {
  const client = resolveDataClient(supabase);
  const idempotencyKey =
    input.idempotencyKey?.trim() ||
    (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `notif-${crypto.randomUUID()}`
      : `notif-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

  const { data, error } = await client.rpc('publish_notification', {
    p_notification_id: input.id ?? null,
    p_branch_id: input.branchId ?? null,
    p_district_id: input.districtId ?? null,
    p_ministry_id: input.ministryId ?? null,
    p_audience_scope: input.audienceScope ?? null,
    p_recipient_profile_ids: input.recipientProfileIds ?? null,
    p_title: input.title,
    p_message: input.message,
    p_notification_type: input.notificationType,
    p_idempotency_key: idempotencyKey
  });

  if (error) {
    throw new Error(error.message || 'Unable to publish announcement.');
  }
  return data as PublishNotificationResult;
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

export async function listMyNotificationReceipts(): Promise<NotificationRecipientRecord[]> {
  const client = resolveDataClient(supabase);
  const { data, error } = await client
    .from('notification_recipients')
    .select('*');

  if (error) {
    throw new Error(error.message || 'Unable to load notification receipts.');
  }
  return (data || []) as NotificationRecipientRecord[];
}

export async function markNotificationRead(notificationId: string): Promise<boolean> {
  const client = resolveDataClient(supabase);
  const { data, error } = await client.rpc('mark_notification_read', {
    p_notification_id: notificationId
  });

  if (error) {
    throw new Error(error.message || 'Unable to mark notification as read.');
  }
  return Boolean(data);
}

export async function markAllNotificationsRead(): Promise<number> {
  const client = resolveDataClient(supabase);
  const { data, error } = await client.rpc('mark_all_notifications_read', {});

  if (error) {
    throw new Error(error.message || 'Unable to mark notifications as read.');
  }
  return Number(data || 0);
}
