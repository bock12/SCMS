# Module Plan — Ministries, Departments and Cells

**Assessment baseline:** `main` at `b4658e56e13ef0621891b9e28d04d188c923f1fb`  
**Status:** Ministry roster and leadership foundation implemented; cell operations require further integration review.

## Purpose
Manage ministry/department definitions, member rosters, join requests, leadership appointments and cell membership using canonical church-person IDs.

## Verified implementation
- Definition, roster, join-request and leadership services exist.
- Roster membership links to canonical profiles, including people without portal access.
- SQL migrations provide scoped ministry mutation, join-request lifecycle and leadership appointment handling.
- Ministry roster and branch/transfer lifecycle tests exist.
- Schema contains `ministries`, `ministry_members`, `cells` and `cell_members`.

## Gaps / cautions
- No dedicated cell service or cell-management route was identified in the tracked top-level source inventory; schema presence alone is not a complete cell module.
- Verify that all ministry/department screens use canonical services and do not fall back to legacy local roster storage.
- Appointment to a ministry leadership position must not silently grant a portal role or account permission.

## Dependencies
Membership directory; role/permission model; branch scope; transfers.

## Next milestones
1. Audit all roster consumers and retire legacy local roster data paths.
2. Define and implement cell management UI/service workflows if cells are in the approved product scope.
3. Verify transfer reconciliation for ministry and cell memberships.
4. Complete browser acceptance for join, leave, approve, decline and leadership assignment.

## Acceptance criteria
- Rosters reference canonical person IDs.
- Leadership appointments and portal role assignments remain separate.
- Branch scope and membership eligibility are enforced by trusted operations.
- Transfers preserve or reconcile affiliations according to explicit rules.

## Evidence
`ministryDefinitionService.ts`, `ministryMemberService.ts`, `ministryJoinRequestService.ts`, `leadershipAppointmentService.ts`, `supabase/migrations/20261124030633*`, `supabase/migrations/20261124160000*`, `supabase/tests/ministry_roster_lifecycle.sql`, `ministryRosterIntegration.test.ts`.
