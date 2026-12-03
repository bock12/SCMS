# Module Plan — Identity, Roles and Permissions

**Assessment baseline:** `main` at `b4658e56e13ef0621891b9e28d04d188c923f1fb`  
**Status:** Database-backed authorization foundation implemented; production authentication deferred.

## Purpose
Resolve effective permissions from active role assignments with church, district or branch scope and expiry. Keep person identity separate from login identity and role assignment.

## Verified implementation
- Role/permission catalogue tables: `roles`, `permissions`, `role_permissions`, `profile_role_assignments`.
- Services: `roleService.ts`, `profileRoleAssignmentService.ts`, `permissionResolutionService.ts`; hook: `usePermissionResolution.ts`.
- SQL routines and migrations implement scoped role assignment lifecycle and permission resolution.
- Tests cover permission resolution, scope, customization and branch governance.

## Gaps / cautions
- `profiles.primary_role` remains in the TypeScript compatibility/display model; audit all remaining reads/writes before retiring it.
- Frontend route/tab visibility is not a security boundary. Sensitive writes must remain enforced by RPC/RLS or trusted server code.
- Mock generic CRUD is intentionally not equivalent to PostgreSQL authorization.
- Real Supabase Auth and production session/security configuration are deferred.

## Dependencies
Canonical membership identity; branch/district model; all protected modules.

## Next milestones
1. Complete a repository-wide scan for legacy role checks and `primary_role` writes.
2. Verify every sensitive mutation has a matching database or trusted-server authorization contract.
3. Expand negative tests for inactive, expired, future-dated and out-of-scope assignments.
4. Defer real authentication cutover to the explicitly approved pre-production phase.

## Acceptance criteria
- Active assignments alone determine effective permissions.
- Scope and expiry are enforced server-side.
- Role assignment mutations require exact actor scope and are audited.
- Clearing assignments cannot reconstruct access from legacy role labels.
- No browser-only check is represented as backend enforcement.

## Evidence
`permissionResolutionService.ts`, `profileRoleAssignmentService.ts`, `roleService.ts`, `supabase/schema.sql`, `supabase/migrations/20261116000100*`, `supabase/tests/`, `docs/security/SCMS-DATA-MUTATION-AUTHORIZATION-AUDIT-2026-11-17.md`.
