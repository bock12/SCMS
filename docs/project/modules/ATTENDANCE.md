# Module Plan — Attendance

**Assessment baseline:** `main` at `b4658e56e13ef0621891b9e28d04d188c923f1fb`  
**Status:** Schema and read-service foundation present; complete staff workflow integration not verified.

## Purpose
Create branch-scoped attendance sessions and record attendance for canonical members, with event linkage and auditable staff actions.

## Verified implementation
- Schema includes `attendance_sessions` and `attendance_records`.
- `attendanceService.ts` reads sessions and records.
- Event registration/attendance SQL lifecycle tests and branch-scope migrations exist.

## Gaps / cautions
- The inspected `attendanceService.ts` exposes reads; the security audit records attendance tables as SELECT-only and does not identify a complete general attendance write API.
- Do not treat check-in UI or mock writes as a secure attendance workflow.
- Attendance corrections, duplicate check-ins, late/excused states and audit history need explicit acceptance coverage.

## Dependencies
Membership identity; events/calendar; branch scope; role permissions.

## Next milestones
1. Map every attendance UI action to its service and SQL contract.
2. Define protected session creation, attendance recording and correction operations.
3. Add lifecycle and negative authorization tests.
4. Add browser acceptance for staff and member check-in flows.

## Acceptance criteria
- Attendance records reference canonical people and valid branch sessions.
- Only authorized staff can create sessions or change another person's attendance.
- Self-service check-in, if enabled, is constrained to eligible sessions and identity.
- Duplicate submissions are idempotent or rejected deterministically.
- Changes are auditable.

## Evidence
`attendanceService.ts`, `supabase/schema.sql`, `supabase/migrations/20261124031237_secure_event_registration_and_attendance_api.sql`, `supabase/migrations/20261124031522_scope_event_attendance_sessions_by_branch.sql`, `supabase/tests/event_registration_attendance_lifecycle.sql`, security audit dated 2026-11-17.
