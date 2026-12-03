# Module Plan — Church Resources

**Assessment baseline:** `main` at `b4658e56e13ef0621891b9e28d04d188c923f1fb`  
**Status:** Admin/member UI and service foundation present; protected write integration remains open.

## Purpose
Maintain church resources and publish appropriate resource information to members with branch and visibility controls.

## Verified implementation
- Admin resource tab and member resource page exist.
- `resourceService.ts` and `churchResourceService.ts` are present.
- Database includes `church_resources` and scoped read policies.
- Resource/survey mock integration tests exist.

## Gaps / cautions
- The 2026-11-17 security audit records resource tables as SELECT-only in the baseline and no protected resource CRUD routine.
- Local-storage resource/reservation behavior must not be treated as secure server persistence.
- Members-only, church-wide and branch visibility semantics need a clear policy for inactive/unlinked people.

## Dependencies
Branch model; roles/permissions; events if resource reservations are linked.

## Next milestones
1. Map admin resource create/update/archive and reservation operations to the service layer.
2. Define scoped database mutation routines and audit behavior.
3. Decide and test members-only visibility rules.
4. Verify member download/access and staff authoring in browser tests.

## Acceptance criteria
- Resource writes require manage_resources at the owning scope.
- Published visibility is evaluated server-side.
- Reservations cannot oversubscribe resources and are idempotent.
- Private documents use approved storage policies if file uploads are introduced.

## Evidence
`ResourcesAdminTab.tsx`, `MemberResourcesPage.tsx`, `resourceService.ts`, `churchResourceService.ts`, `supabase/schema.sql`, `docs/security/SCMS-DATA-MUTATION-AUTHORIZATION-AUDIT-2026-11-17.md`, `docs/testing/resources-surveys-mock-e2e.md`.
