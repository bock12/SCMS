# Module Plan — Communications, Prayer and Notifications

**Assessment baseline:** `main` at `b4658e56e13ef0621891b9e28d04d188c923f1fb`  
**Status:** In-app notification, prayer and live-chat foundations present; publishing and delivery integration incomplete.

## Purpose
Support member-facing notices, notifications, prayer requests and communication around church activities.

## Verified implementation
- Notification services and header controls exist.
- Database contains `notifications` and `notification_recipients`; recipient read-state update is narrowly scoped.
- Prayer wall and stream chat/prayer workflows are represented in the app and broadcast service.
- Unit tests cover system notification behavior and stream prayer/chat foundations.

## Gaps / cautions
- The security audit found no protected notification-publisher routine; publishing is not complete merely because recipient read state is stored.
- `inAppNotificationService.ts` and some notification state remain local/mock paths.
- No external SMS/email delivery integration was established by this inventory.
- Prayer privacy, moderation, retention and pastoral access need explicit policy.

## Dependencies
Member identity; roles/permissions; branch scope; event and live-broadcast workflows.

## Next milestones
1. Define notification publisher permissions, audience scope and delivery lifecycle.
2. Move publishing and recipient fan-out to a trusted server operation.
3. Define prayer request privacy, moderation and retention.
4. Decide whether email/SMS/push delivery is in product scope and select providers separately.

## Acceptance criteria
- Only authorized publishers can send to an allowed audience.
- Recipients can update only their own read state.
- Private prayer requests are visible only to the requester and explicitly authorized pastoral roles.
- Delivery failures and retries are observable and idempotent.

## Evidence
`systemNotificationService.ts`, `inAppNotificationService.ts`, `HeaderControls.tsx`, `PrayerPage` in `App.tsx`, `liveBroadcastService.ts`, `supabase/schema.sql`, `systemNotificationService.test.ts`, `streamPrayerAndStage.test.ts`.
