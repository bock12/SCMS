# Module Plan — Attendance

**Assessment baseline:** `main` after `43d3eff` + local CORE-ATT-001 implementation  
**Status:** Implemented — CI PostgreSQL 17 & browser validation pending push

## Purpose
Create branch-scoped attendance sessions and record attendance for canonical members, with event linkage, session close/reopen locking, audited corrections, and scoped audit history.

## Verified implementation
- Schema & protected RPCs (`supabase/migrations/20261212000500_complete_attendance_workflow_and_audit.sql`):
  - Extended `attendance_sessions` with `status ('open'|'closed')`, `notes`, `closed_at`, and `closed_by_profile_id`, and `attendance_records` with `updated_at` and `correction_reason`.
  - Preserved direct DML revocations on `attendance_sessions`, `attendance_records`, and `audit_logs`.
  - Hardened `private.manage_attendance` / `public.manage_attendance` (preserving the 9-arg signature) with active portal profile validation, branch permission checks, `'create_session'`, `'close_session'`, `'reopen_session'`, duplicate-safe `'record'` (supports `present`, `late`, `excused`, `absent` on open sessions and emits `attendance.recorded`/`attendance.updated`), and `'correct'` (works on open or closed sessions with required reason, rejects no-op corrections, and emits `attendance.corrected`).
  - Added `public.create_event_attendance_session` (`SECURITY DEFINER`, `search_path = ''`, least-privilege `authenticated` grant) for idempotent `(event_id, session_date, branch_id)` session creation.
  - Added `public.get_attendance_audit_history` (`SECURITY DEFINER`, `search_path = ''`) permitting `manage_attendance`, `view_attendance`, or `view_audit_logs` callers to view scoped attendance session/record and `event.self_check_in` audit trails without opening raw `audit_logs` table reads.
- Service & Mock parity (`attendanceService.ts`, `supabaseClient.ts`):
  - Typed lifecycle APIs: `getAttendanceSessions`, `getAttendanceRecords`, `getAttendanceAuditHistory`, `createAttendanceSession`, `recordMemberAttendance`, `correctMemberAttendance`, `closeAttendanceSession`, `reopenAttendanceSession`.
  - Mock RPCs mirror SQL validation, idempotency, closed-session guards, scope boundaries, and audit trail emission.
- Admin UI (`AttendanceAdminTab.tsx`, `AdminDashboard.tsx`, `App.tsx`, `permissionResolutionService.ts`):
  - Dedicated `Attendance Tracking` console tab permission-gated by `manage_attendance` (read/write) and `view_attendance` (read-only).
  - Supports branch & session-type filtering, standalone and event-linked session creation, active branch roster search/filtering, 1-click `Present`/`Late`/`Excused`/`Absent` marking, session locking/reopening, audited corrections modal with required reason, and session audit history viewer.
- Tests:
  - Unit & mock-integration suite: `attendanceWorkflow.test.ts` (passing locally under `bun test`).
  - PostgreSQL 17 SQL lifecycle/security suite: `supabase/tests/attendance_workflow_lifecycle.sql` (wired into `.github/workflows/test-supabase-baseline-postgres.yml`; pending CI execution).
  - Playwright E2E browser acceptance test: `browser-tests/attendance-workflow.pw.ts` (wired into `.github/workflows/events-browser.yml`; pending CI execution).

## Remaining verification
- Run `.github/workflows/test-supabase-baseline-postgres.yml` (PostgreSQL 17 `attendance_workflow_lifecycle.sql` and reconciled `event_member_self_check_in.sql` / `branch_gps_locations.sql`) and `.github/workflows/events-browser.yml` (`browser-tests/attendance-workflow.pw.ts` and `browser-tests/events-calendar.pw.ts`) in GitHub Actions CI.
- No live Supabase connection, migration, seed, or deployment has been performed.

## Acceptance criteria
- Attendance records reference canonical people (`profiles.id`) and valid branch sessions (`attendance_sessions.branch_id`).
- Only authorized branch/district/church `manage_attendance` staff can create sessions, lock/reopen rolls, or record/correct attendance.
- Self-service check-in (`event_member_self_check_in`) remains constrained to eligible active branch/district/church sessions with geofence and rotating QR validation.
- Identical duplicate record submissions are idempotent without duplicate audit entries.
- Session creation, status changes, lock/reopen transitions, and corrections with reasons are recorded in `audit_logs` and readable through scoped `get_attendance_audit_history`.
