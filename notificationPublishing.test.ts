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
  listManageableNotifications,
  publishNotification,
  listMyNotificationReceipts,
  markNotificationRead,
  markAllNotificationsRead
} = await import('./notificationsAdminService');

async function signInAs(email: string) {
  const res = await supabase.auth.signInWithPassword({ email, password: 'password123' });
  expect(res.error).toBeNull();
}

beforeEach(async () => {
  memoryStorage.clear();
  await signInAs('admin@faithconnect.church');
});

describe('CORE-COMM-001 protected notification publishing and recipient read state', () => {
  test('blocks direct INSERT/DELETE and non-read_at updates on notification_recipients', async () => {
    const directInsert = await supabase.from('notification_recipients').insert({
      notification_id: 'n-bypass',
      profile_id: 'usr-member-1',
      delivery_status: 'sent'
    });
    expect(directInsert.error).not.toBeNull();

    const directDelete = await supabase.from('notification_recipients').delete().eq('profile_id', 'usr-member-1');
    expect(directDelete.error).not.toBeNull();

    const nonReadUpdate = await supabase.from('notification_recipients')
      .update({ delivery_status: 'failed' })
      .eq('profile_id', 'usr-member-1');
    expect(nonReadUpdate.error).not.toBeNull();
  });

  test('denies member publishing and performs scoped active-only idempotent fan-out with retry-safe read state', async () => {
    await signInAs('member@faithconnect.church');
    await expect(
      publishNotification({
        title: 'Unauthorized Blast',
        message: 'Should be denied',
        notificationType: 'announcement',
        audienceScope: 'branch',
        branchId: 'branch-1',
        idempotencyKey: 'notif-unauth-1'
      })
    ).rejects.toThrow();

    await signInAs('admin@faithconnect.church');
    const published = await publishNotification({
      title: 'Branch Prayer Night',
      message: 'Join us Friday at 7 PM.',
      notificationType: 'event',
      audienceScope: 'branch',
      branchId: 'branch-1',
      idempotencyKey: 'notif-branch1-001'
    });

    expect(published.status).toBe('published');
    expect(published.idempotent_replay).toBe(false);
    expect(published.recipient_count).toBeGreaterThan(0);

    // Idempotent replay returns exact same notification without duplicating receipts
    const replay = await publishNotification({
      title: 'Branch Prayer Night',
      message: 'Join us Friday at 7 PM.',
      notificationType: 'event',
      audienceScope: 'branch',
      branchId: 'branch-1',
      idempotencyKey: 'notif-branch1-001'
    });
    expect(replay.notification_id).toBe(published.notification_id);
    expect(replay.idempotent_replay).toBe(true);
    expect(replay.recipient_count).toBe(published.recipient_count);

    // Targeted selected-recipient notification stays invisible to non-recipients
    const targeted = await publishNotification({
      title: 'Private Member Notice',
      message: 'Please review your schedule.',
      notificationType: 'reminder',
      audienceScope: 'selected',
      branchId: 'branch-1',
      recipientProfileIds: ['usr-member-1'],
      idempotencyKey: 'notif-selected-001'
    });
    expect(targeted.recipient_count).toBe(1);

    await signInAs('member@faithconnect.church');
    const memberReceipts = await listMyNotificationReceipts();
    expect(memberReceipts.every(r => r.profile_id === 'usr-member-1')).toBe(true);
    expect(memberReceipts.some(r => r.notification_id === targeted.notification_id)).toBe(true);

    // Mark targeted notification read
    expect(await markNotificationRead(targeted.notification_id)).toBe(true);
    const afterRead = await listMyNotificationReceipts();
    const targetedReadAt = afterRead.find(r => r.notification_id === targeted.notification_id)?.read_at;
    expect(targetedReadAt).toBeTruthy();

    // Non-recipient cannot see targeted notification receipts
    await signInAs('finance@faithconnect.church');
    const financeReceipts = await listMyNotificationReceipts();
    expect(financeReceipts.some(r => r.notification_id === targeted.notification_id)).toBe(false);

    // Retry publish preserves existing recipient read_at timestamp
    await signInAs('admin@faithconnect.church');
    await publishNotification({
      id: targeted.notification_id,
      title: 'Private Member Notice',
      message: 'Please review your schedule.',
      notificationType: 'reminder',
      audienceScope: 'selected',
      branchId: 'branch-1',
      recipientProfileIds: ['usr-member-1'],
      idempotencyKey: 'notif-selected-002'
    });

    await signInAs('member@faithconnect.church');
    const afterRetry = await listMyNotificationReceipts();
    expect(afterRetry.find(r => r.notification_id === targeted.notification_id)?.read_at).toBe(targetedReadAt);

    // Mark all remaining read
    const markedCount = await markAllNotificationsRead();
    expect(markedCount).toBeGreaterThanOrEqual(0);
    const allRead = await listMyNotificationReceipts();
    expect(allRead.every(r => Boolean(r.read_at))).toBe(true);

    // Authoring admin sees published notifications and audit trail
    await signInAs('admin@faithconnect.church');
    const manageable = await listManageableNotifications();
    expect(manageable.some(n => n.id === published.notification_id)).toBe(true);

    const { data: logs } = await supabase.from('audit_logs').select('*');
    const actions = (logs || []).map((row: { action: string }) => row.action);
    expect(actions.some(a => a.includes('notification'))).toBe(true);
  });
});
