# Module Plan — Communications, Prayer and Notifications

**Assessment baseline:** `main` at `2026-12-20` (`CORE-COMM-001`)  
**Status:** Implemented — validation pending CI (`bun test` and build pass locally; PostgreSQL 17 CI replay awaiting push).

## Purpose
Support member-facing notices, scoped notifications, prayer requests and communication around church activities.

## Verified implementation
- `20261218000400_enable_communications_and_welfare_roles.sql` and `20261220000100_fix_contact_inquiry_district_permission_checks.sql` hardened `save_notification`, `delete_draft_notification`, `notifications_manager_read`, and district-scoped pastoral contact inquiry access (verified on PostgreSQL 17 CI).
- `20261220000500_protected_notification_publishing.sql` extends `notifications` and `notification_recipients` with `audience_scope`, `district_id`, `ministry_id`, `idempotency_key`, `recipient_count`, `delivery_attempts`, and retry tracking, adds `notifications_recipient_read`, and introduces audited `SECURITY DEFINER` RPCs: `publish_notification` (scoped active-member fan-out across `church`, `district`, `branch`, `ministry`, and `selected`, idempotent replay, retry-safe upsert preserving `read_at`), `mark_notification_read`, and `mark_all_notifications_read`.
- `notificationsAdminService.ts`, `NotificationsAdminTab.tsx`, `supabaseMockClient.ts`, `notificationPublishing.test.ts`, and `supabase/tests/notification_publishing_lifecycle.sql` verify direct DML/non-`read_at` denial, idempotency, active-only fan-out, and recipient-only visibility.

## Gaps / cautions
- PostgreSQL 17 CI replay of `supabase/tests/notification_publishing_lifecycle.sql` awaits repository push/dispatch.
- External SMS/email/push dispatch providers remain outside this local release scope; `inAppNotificationService.ts` client UI bell state can be unified separately if external push delivery is added.
- Prayer retention policies remain separate from notification publishing.

## Dependencies
Member identity; roles/permissions (`manage_notifications`, `view_private_prayer_requests`); branch/district/ministry scope; event and live-broadcast workflows.

## Next milestones
1. Verify `notification_publishing_lifecycle.sql` in PostgreSQL 17 CI on push.
2. Decide whether external email/SMS/push delivery is in product scope and select providers separately.

## Acceptance criteria
- Only authorized publishers can send to an allowed audience.
- Recipients can update only their own read state.
- Private prayer requests are visible only to the requester and explicitly authorized pastoral roles.
- Delivery failures and retries are observable and idempotent.

## Evidence
`notificationsAdminService.ts`, `NotificationsAdminTab.tsx`, `systemNotificationService.ts`, `HeaderControls.tsx`, `liveBroadcastService.ts`, `supabase/migrations/20261218000400_enable_communications_and_welfare_roles.sql`, `supabase/migrations/20261220000100_fix_contact_inquiry_district_permission_checks.sql`, `supabase/migrations/20261220000500_protected_notification_publishing.sql`, `supabase/tests/notification_publishing_lifecycle.sql`, `notificationPublishing.test.ts`, `systemNotificationService.test.ts`, `streamPrayerAndStage.test.ts`.
