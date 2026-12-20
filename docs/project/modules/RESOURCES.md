# Module Plan — Church Resources

**Assessment baseline:** `main` at `2026-12-20` (`CORE-RES-001`)  
**Status:** Implemented — validation pending CI (`bun test` and build pass locally; PostgreSQL 17 CI replay awaiting push).

## Purpose
Maintain church resources and facility equipment reservations with branch/church scope, URL safety checks, and active-member/staff visibility controls.

## Verified implementation
- `20261220000300_protected_resources_and_reservations.sql` reaffirms SELECT-only direct access on `public.church_resources`, tightens `resources_authenticated_read` (`members_only` requires active `record_status` and `membership_status`), adds `resources_manager_read`, and adds audited `SECURITY DEFINER` RPCs `save_church_resource` (strict `http`/`https` URL validation, no `javascript:`/`data:`) and `delete_church_resource`.
- Adds `public.facility_resources` and `public.resource_reservations` (RLS enabled, direct DML revoked) with `save_facility_resource` (blocks reducing total quantity below active reservations), `reserve_event_resource` (`FOR UPDATE` row lock, oversubscription guard, idempotency key), and `update_resource_reservation_status`.
- `churchResourceService.ts`, `resourceService.ts`, `ResourcesAdminTab.tsx`, `MemberResourcesPage.tsx`, and `supabaseMockClient.ts` route mutations exclusively through the protected RPCs and sanitize links before rendering.
- `resourceWorkflow.test.ts`, updated `resourcesSurveysMockIntegration.test.ts`, and `supabase/tests/resources_and_reservations_lifecycle.sql` (wired into CI) cover direct DML denial, URL validation, visibility, capacity/idempotency, and audit logging.

## Gaps / cautions
- PostgreSQL 17 CI replay of `supabase/tests/resources_and_reservations_lifecycle.sql` awaits repository push/dispatch.
- Legacy local-storage helpers remain only for compatibility inside `EventWorkspaceModal.tsx` alongside the authoritative `listFacilityResources` / `reserveEventResource` RPC service.

## Dependencies
Branch model; roles/permissions (`manage_resources`, `manage_events`); events for reservation linkage.

## Next milestones
1. Verify `resources_and_reservations_lifecycle.sql` in PostgreSQL 17 CI on push.
2. Migrate `EventWorkspaceModal.tsx` legacy display props onto `facility_resources` / `resource_reservations` if a dedicated modal refresh is scheduled.

## Acceptance criteria
- Resource writes require `manage_resources` at the owning scope.
- Published visibility (`members_only` active check, `staff_only`, `branch`) is evaluated server-side.
- Reservations cannot oversubscribe resources, block closed-status transitions, and are idempotent.
- Private documents use approved storage policies if file uploads are introduced.

## Evidence
`ResourcesAdminTab.tsx`, `MemberResourcesPage.tsx`, `churchResourceService.ts`, `resourceService.ts`, `supabase/migrations/20261220000300_protected_resources_and_reservations.sql`, `supabase/tests/resources_and_reservations_lifecycle.sql`, `resourceWorkflow.test.ts`, `resourcesSurveysMockIntegration.test.ts`.
