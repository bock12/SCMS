# Module Plan — Events and Calendar

**Assessment baseline:** `main` at `b4658e56e13ef0621891b9e28d04d188c923f1fb`  
**Status:** Protected event authoring, RSVP/cancellation, member self-check-in, database-backed geofence and rotating venue QR challenge are implemented; dedicated QR browser acceptance and stronger location attestation remain.

## Purpose
Manage church events, recurring schedules, registrations, event-linked attendance, budgets and member-facing calendar discovery.

## Verified implementation
- Member calendar route and `CalendarPage.tsx`.
- Event recurrence/account helpers in `eventAccountService.ts`.
- Member/guest registration service with `manage_event_registration` RPC.
- Event budget services, workspaces and database-backed approval/payment routines.
- Event registration, attendance and budget SQL integration tests.
- Branch-owned geofence radius (250m default; 50–500m range) with server-side Haversine distance and reported GPS accuracy validation.
- Permission-checked `create_event_check_in_challenge` RPC; 256-bit random bearer token returned once, SHA-256 digest stored in a private table, event/occurrence binding, 90-second expiry, and prior-token revocation on rotation.
- Calendar staff QR panel with automatic 60-second rotation; scanned deep links carry the short-lived token into the member check-in flow.
- `self_check_in_event` requires the active challenge token and GPS evidence; the geofence-only private implementation is no longer directly executable by browser roles.
- Mock RPC parity and PostgreSQL lifecycle/security coverage for token rotation, stale-token denial, geofence rejection, capacity, identity binding and idempotency.

## Gaps / cautions
- Browser-reported GPS coordinates and a QR token can still be shared or spoofed; this is a short-lived venue challenge, not cryptographic proof of physical presence.
- A dedicated Playwright scenario still needs to exercise staff QR generation and a member scanning the QR/deep-linking into check-in; current Events browser workflow verifies Calendar navigation.
- Confirm recurring-event generation, occurrence preemption, cancellation and event edits are not relying on unprotected mock DML; broader recurrence edge cases remain.
- Event resource reservations and child/guest details require secure storage and retention design.

## Dependencies
Branch scope; membership; attendance; resources; finance/budget approvals; surveys.

## Next milestones
1. Add a dedicated browser acceptance test for staff QR generation, QR rotation and member deep-link check-in.
2. Assess stronger anti-sharing/location attestation without treating browser GPS as trusted.
3. Complete remaining recurrence edge cases and authoring acceptance.
4. Browser-test registration, cancellation, recurrence and end-to-end attendance.

## Acceptance criteria
- Event reads and writes honor branch scope and permissions.
- Registration validates event state and person/guest identity.
- Recurrence operations are deterministic and idempotent.
- Event financial actions use finance workflows rather than local event totals.
- Sensitive guest/child details are protected and retained only as required.

## Evidence
`CalendarPage.tsx`, `eventAccountService.ts`, `eventRegistrationService.ts`, `supabase/migrations/20261212000200_enforce_database_event_geofence.sql`, `supabase/migrations/20261212000300_add_rotating_event_check_in_qr.sql`, `supabase/tests/event_member_self_check_in.sql`, `supabase/tests/event_registration_attendance_lifecycle.sql`, `supabase/tests/event_budget_payment_integration.sql`.
