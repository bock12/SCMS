# Module Plan — Events and Calendar

**Assessment baseline:** `main` at `b4658e56e13ef0621891b9e28d04d188c923f1fb`  
**Status:** User-facing event/calendar foundation implemented; authoring and attendance write-path parity requires review.

## Purpose
Manage church events, recurring schedules, registrations, event-linked attendance, budgets and member-facing calendar discovery.

## Verified implementation
- Member calendar route and `CalendarPage.tsx`.
- Event recurrence/account helpers in `eventAccountService.ts`.
- Member/guest registration service with `manage_event_registration` RPC.
- Event budget services, workspaces and database-backed approval/payment routines.
- Event registration, attendance and budget SQL integration tests.

## Gaps / cautions
- The security audit records general event authoring as SELECT-only in the baseline and no general event mutation routine in the reviewed implementation.
- Confirm recurring-event generation, occurrence preemption, cancellation and event edits are not relying on unprotected mock DML.
- Event resource reservations and child/guest details require secure storage and retention design.

## Dependencies
Branch scope; membership; attendance; resources; finance/budget approvals; surveys.

## Next milestones
1. Map event create/edit/cancel and recurrence actions to protected server contracts.
2. Complete event registration/attendance lifecycle and duplicate handling.
3. Integrate event budgets and requisition/payment linkage.
4. Browser-test calendar, registration, cancellation and recurrence behavior.

## Acceptance criteria
- Event reads and writes honor branch scope and permissions.
- Registration validates event state and person/guest identity.
- Recurrence operations are deterministic and idempotent.
- Event financial actions use finance workflows rather than local event totals.
- Sensitive guest/child details are protected and retained only as required.

## Evidence
`CalendarPage.tsx`, `eventAccountService.ts`, `eventRegistrationService.ts`, `EventWorkspaceModal.tsx`, `eventBudgetFinanceService.ts`, `supabase/tests/event_registration_attendance_lifecycle.sql`, `supabase/tests/event_budget_payment_integration.sql`.
