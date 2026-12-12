# Module Plan — Ministries, Departments and Cells

**Assessment baseline:** `main` at `43d3eff3eaebbd00a50fda740da724ee14c8f5d9` + local `CORE-MIN-001` implementation  
**Status:** Implemented — validation pending (local `bun test` and app build pass; CI PostgreSQL 17 & Chromium Playwright replay queued on push/dispatch).

## Purpose
Manage ministry/department definitions, member rosters, join requests, leadership appointments, and branch-scoped cell / home fellowship memberships using canonical church-person IDs.

## Verified implementation
- Canonical services implemented for ministry definitions (`ministryDefinitionService.ts`), rosters (`ministryMemberService.ts`), join requests (`ministryJoinRequestService.ts`), leadership appointments (`leadershipAppointmentService.ts`), and Cells & Home Fellowship Groups (`cellService.ts`).
- Retired remaining legacy roster artifacts (`local_roster` / `department_assignment` dead variants in `ministryMemberService.ts`, direct `ministries` member count update shortcut in `AdminDashboard.tsx`, and member self-departure routed via admin-only `removeMinistryMember`).
- Migration `20261213000100_complete_cells_and_ministry_integration.sql` delivers protected `manage_cell` (create/update/archive/reactivate), `manage_cell_member` (assign/update/deactivate), and history-preserving `leave_ministry_membership` RPCs with immutable `audit_logs`, `SECURITY DEFINER`, `search_path = ''`, least-privilege `EXECUTE` grants, and `cell_members` leadership sync without granting RBAC roles.
- Admin/Pastoral `CellsManagementSection.tsx` (integrated into `AdminDashboard.tsx` Ministries workspace) and Member Portal Cell & Home Fellowship section (`App.tsx`) provide end-to-end cell management, roster assignment/deactivation, and member visibility with mock RPC parity in `supabaseClient.ts`.
- Regression coverage added across `cellWorkflow.test.ts`, `supabase/tests/cells_and_ministry_lifecycle.sql`, and `browser-tests/ministries-cells.pw.ts` (wired into CI workflows).

## Pending / cautions
- Disposable PostgreSQL 17 CI replay (`cells_and_ministry_lifecycle.sql`) and Playwright Chromium run (`ministries-cells.pw.ts`) await repository push/dispatch.
- No live Supabase connection, migration, seed, or deployment has been performed.

## Dependencies
Membership directory; role/permission model; branch scope; transfers.

## Milestones
1. Legacy roster path audit and cleanup — done locally.
2. Protected Cell & Home Fellowship SQL RPCs, service, mock parity, Admin UI, and Member Portal view — done locally.
3. Transfer reconciliation for ministry and cell memberships (`cell_members.status = 'transferred'`, clearing `cells.leader_id`) — verified in local tests.
4. Execute CI PostgreSQL 17 & Playwright Chromium acceptance suites after push/dispatch — pending CI.

## Acceptance criteria
- Rosters and cells reference canonical person IDs (`profiles.id`), including people without portal access.
- Cell & ministry leadership appointments and portal RBAC role assignments (`profile_role_assignments`) remain strictly separate.
- Branch scope, active membership eligibility, and one-active-cell-per-branch uniqueness are enforced by trusted database operations.
- Member self-departure (`leave_ministry_membership`) and cell deactivation/transfer preserve historical rows and audit logs.

## Evidence
`cellService.ts`, `CellsManagementSection.tsx`, `ministryDefinitionService.ts`, `ministryMemberService.ts`, `ministryJoinRequestService.ts`, `leadershipAppointmentService.ts`, `supabase/migrations/20261213000100_complete_cells_and_ministry_integration.sql`, `supabase/tests/cells_and_ministry_lifecycle.sql`, `ministryRosterIntegration.test.ts`, `cellWorkflow.test.ts`, `browser-tests/ministries-cells.pw.ts`.
