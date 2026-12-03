# Implementation Plan — Authentication, Roles and Permissions

**Repository:** `bock12/SCMS` · **Branch:** `main`  
**Discovery baseline:** `46dc443096046e9b7fedeb6c5f998c89e396cdf8`  
**Plan status:** Product direction agreed; implementation not started by this plan  
**Scope decision:** Retain the established system roles. Administrators may customize permissions assigned to those roles, subject to protected governance rules. Do not introduce administrator-created custom role definitions in the first release.

> This document is the execution plan derived from the module requirements and current-state assessment. It authorizes planning only; no application code, schema, live database or authentication configuration is changed by recording this plan.

## 1. Product outcome

SCMS will identify the signed-in portal user, link that identity to one canonical church-person profile, and resolve the user's effective permissions from active role assignments and role-permission mappings.

Authorization must respect church, district and branch scope. Sensitive operations must be enforced by PostgreSQL RLS, permission-checked database functions/RPCs or trusted server operations. Frontend visibility is not an authorization boundary.

The development experience continues to use mock authentication and the mock Supabase-compatible client. Real Supabase Auth and production session configuration remain deferred to the explicitly approved pre-production phase.

## 2. Agreed product decisions

1. **Fixed system-role catalogue for the first release.** Use the established roles: Super Admin, Admin, District Admin, Pastor, Finance Officer, Leader, Worker and Member.
2. **Permission customization, not custom role creation.** Authorized administrators may customize the permissions attached to existing system roles. They cannot create arbitrary new role definitions in this release.
3. **Protected system governance.** Mandatory permissions and safeguards for Super Admin and authorization administration cannot be removed in a way that locks the church out of managing access.
4. **Separate identity concepts.** A church-person/member record exists independently of a login. A login is an optional identity link. Role assignment is a separate authorization record.
5. **Multiple scoped assignments.** A person may hold more than one role, including different roles in different branches.
6. **Scope is explicit.** Every assignment is church-, district- or branch-scoped; a role name alone never grants access across all scopes.
7. **Fail closed.** Missing, inactive, expired, future-effective or out-of-scope assignments do not grant permissions.
8. **Development boundary remains.** Keep mock authentication for development and do not connect to, migrate, seed or deploy to live Supabase without separate explicit authorization.

## 3. Target functional scope

### 3.1 Authentication and account lifecycle

- Preserve mock sign-in, sign-out, session restoration and demo-user switching.
- Keep invitation, activation, suspension and revocation separate from membership lifecycle.
- Resolve a logged-in identity to its canonical profile without relying on email as the permanent person identifier.
- Ensure revoking portal access does not delete the member record or membership history.
- Clearly mark mock credentials/session storage as development-only.
- Defer production password recovery, MFA, secure cookie/session policy, provider configuration and real-auth cutover to pre-production planning.

### 3.2 System roles and assignments

- Read the seeded system-role catalogue; do not expose custom role creation.
- Assign one or more existing roles to a profile.
- Select church, district or branch scope with the correct scope identifier.
- Support assignment activation, deactivation, reactivation, modification and removal through protected operations.
- Add a complete expiry-date workflow: view, set, update and clear expiry where policy permits.
- Record assigning actor, assignment timestamp, lifecycle changes and reason where required.
- Prevent self-escalation and prevent an actor from assigning or modifying roles outside their own authority/scope.
- Enforce role-to-scope compatibility in the database, not only in form options.

### 3.3 Permission catalogue and customization

- Maintain a centrally seeded permission catalogue grouped by module.
- Display each system role's effective configured permissions.
- Allow authorized administrators to add/remove role-permission links through the protected customization RPC.
- Preserve mandatory system permissions and prevent removal of critical governance access.
- Validate permission keys and role status on the server.
- Audit who changed role permissions, when, and what changed.
- Apply changes consistently to all users assigned that role; make this impact explicit in the UI.

### 3.4 Effective permission resolution

Resolve effective permissions from:
- The authenticated user's canonical profile.
- Active role assignments.
- Active role definitions.
- Role-permission links.
- Assignment effective dates and expiry.
- Church/district/branch scope and target-resource scope.

Resolution must reject inactive roles, inactive assignments, future-effective assignments, expired assignments, missing profile links and mismatched scopes. Do not reconstruct authority from `profiles.primary_role`, localStorage role labels or hard-coded frontend role lists.

### 3.5 Enforcement and audit

- Use permission checks in route and component guards for user experience.
- Enforce all sensitive reads/writes at RLS or protected RPC/server boundaries.
- Review direct table DML, RPCs, Edge Functions, storage policies and grants for every module.
- Keep audit events generated by trusted operations and protect audit history from ordinary modification.
- Ensure mock-client behavior is not represented as equivalent to PostgreSQL authorization.

## 4. Incremental implementation work packages

Each package is a separately reviewable change on `main`. Do not begin the next package until its tests and review are complete. The exact file list may change after the fresh implementation-time scan.

### AUTHZ-01 — Legacy authorization inventory and baseline tests

**Goal:** Establish a complete, current inventory before changing authorization consumers.

- Search all application code for `profiles.primary_role`, legacy role helpers, hard-coded role arrays, localStorage role state and direct permission checks.
- Inventory route guards, navigation visibility, component guards and service-level checks.
- Inventory sensitive writes and reads: direct INSERT/UPDATE/DELETE/UPSERT, RPCs, Edge Functions, storage and database grants/policies.
- Map each operation to its required permission and church/district/branch scope.
- Add/refresh tests that capture current intended role-resolution behavior before refactoring.

**Exit criteria:** Reviewed authorization inventory and mutation-to-permission matrix; no unexplained privileged path remains in the inventory.

### AUTHZ-02 — Canonical permission resolution

**Goal:** Make the database-backed permission resolver the sole authorization source.

- Verify and, where necessary, correct the resolver's handling of active status, future-effective dates, expiry, role status and scope.
- Confirm the mock adapter mirrors the resolver's business semantics without pretending to enforce database security.
- Remove fallback access derived from `profiles.primary_role` or legacy role labels.
- Ensure missing identity/profile/assignment data fails closed.
- Add positive and negative tests for combined assignments, conflicting scopes, inactive/expired/future assignments and missing links.

**Exit criteria:** Resolver tests prove the agreed semantics; no authorization fallback to legacy role fields remains.

### AUTHZ-03 — Role assignment lifecycle and expiry

**Goal:** Complete the administrative workflow for scoped assignments.

- Review the existing assignment RPCs and their grants, actor checks, scope checks and audit behavior.
- Add expiry date support to assignment creation and editing, including validation and clearing rules.
- Enforce role-to-scope compatibility and actor authority in protected database routines.
- Ensure deactivate/reactivate/update/delete operations cannot cross actor scope or reactivate invalid assignments.
- Update the role-management UI to display and manage expiry and lifecycle state.
- Add database tests for unauthorized actors, self-escalation, cross-branch/district operations, invalid scope combinations, expiry boundaries and audit records.

**Exit criteria:** Assignment lifecycle is complete through UI and protected database operations; negative PostgreSQL tests pass.

### AUTHZ-04 — System-role permission customization governance

**Goal:** Safely customize permissions without creating custom role definitions.

- Review the permission catalogue and role-permission seed coverage against approved SCMS modules.
- Confirm customization RPC accepts only existing system roles and valid permission IDs.
- Preserve mandatory governance permissions and enforce who can customize which roles.
- Add an audit record containing actor, role, prior state and resulting permission state.
- Confirm permission changes take effect through the canonical resolver.
- Test attempts to remove mandatory permissions, edit inactive/unknown roles, add unknown permissions and customize roles outside actor authority.

**Exit criteria:** Existing system roles can be customized safely; custom role creation remains unavailable; audit and database tests pass.

### AUTHZ-05 — Application-wide authorization integration

**Goal:** Make application navigation and operations consume the canonical permission model.

- Replace legacy role-name conditionals in routes, navigation and components with permission checks where appropriate.
- Keep UI checks as usability controls only.
- Align service calls and RPC names/arguments with the database contracts.
- Remove obsolete role state and duplicate permission calculations.
- Test direct invocation of sensitive operations, not just hidden buttons.
- Verify each protected module's branch/district resource scope.

**Exit criteria:** The application uses one permission-resolution path; protected actions fail at the trusted boundary when unauthorized.

### AUTHZ-06 — Authorization security and regression audit

**Goal:** Verify coverage and prevent regressions.

- Re-run the full direct-DML/RPC/Edge Function/storage/grant inventory.
- Review RLS policies, helper functions, `SECURITY DEFINER` routines, fixed `search_path`, EXECUTE grants and privilege escalation paths.
- Add disposable PostgreSQL 17 tests for cross-branch and cross-district isolation, inactive/expired/future assignments, direct table access, RPC calls and audit integrity.
- Run unit/integration tests and application build.
- Run browser acceptance for sign-in, role assignment, permission customization, scope changes, expiry, denied actions and session transitions.
- Document mock-vs-PostgreSQL differences and any remaining deferred production controls.

**Exit criteria:** No known sensitive operation bypasses the approved permission boundary; automated and browser checks pass on the exact commit; residual limitations are recorded.

### AUTHZ-07 — Production authentication readiness (deferred)

**Goal:** Prepare a separately approved production-authentication change.

This is not part of the current development implementation sequence. When separately authorized:
- Define real Supabase Auth provider and account lifecycle configuration.
- Review secure session handling, recovery, MFA requirements, rate limiting and account protection.
- Validate profile linking and invitation activation against real auth identities.
- Review secrets, environment separation, RLS and operational monitoring.
- Conduct a controlled staging rehearsal before any production rollout.

**Exit criteria:** Separate pre-production approval and security review. No live connection or deployment is implied by this plan.

## 5. Validation strategy

| Layer | Required validation |
|---|---|
| Unit | Permission resolution, role/permission mapping, assignment date logic, scope compatibility and fail-closed behavior |
| Service integration | Role assignment and customization RPC argument/response contracts; error handling |
| Database | Disposable PostgreSQL 17 migration replay, RLS, grants, RPC authorization, scope isolation and audit behavior |
| Application build | TypeScript/build and relevant lint checks |
| Browser | Login/session behavior, role assignment, expiry, permission customization, allowed and denied actions |
| Regression | Membership portal lifecycle remains separate from role assignment; ministry leadership appointments do not silently grant portal roles |
| Live services | Not in scope; no live Supabase state or production auth claims |

A successful build does not prove RLS. Unit tests do not prove PostgreSQL grants. Disposable PostgreSQL tests do not prove the live Supabase project matches the repository.

## 6. Dependencies and sequencing

- Canonical membership/profile identity must remain stable.
- Church/district/branch records and relationships must be authoritative before scope enforcement can be considered complete.
- Every protected module must supply its permission requirements and resource-scope semantics.
- AUTHZ-01 through AUTHZ-06 are sequential, with small implementation commits and validation at each exit gate.
- AUTHZ-07 remains deferred until explicit pre-production authorization.

## 7. Risks and controls

| Risk | Control |
|---|---|
| Legacy `primary_role` fallback grants unintended access | Inventory and remove all authorization reads/writes; test fail-closed behavior |
| UI-only checks are bypassed | Enforce sensitive operations in RLS/RPC/trusted server code |
| Branch/district scope escalation | Validate actor and target scope inside protected database routines |
| Permission customization locks out administrators | Preserve mandatory governance permissions and test recovery paths |
| Expiry appears in UI but is not enforced | Use database timestamps and resolver-side checks; test boundary conditions |
| Mock client masks production behavior | Maintain explicit mock/SQL parity tests and label mock-only behavior |
| Role assignment confused with ministry appointment | Keep authorization assignment separate from ministry leadership relationships |
| Premature production auth integration | Keep real auth and live Supabase explicitly deferred |

## 8. Definition of done

This module is Complete only when:
1. The established system-role catalogue is used; no custom role-definition workflow is introduced.
2. Permission customization is protected and audited.
3. Effective permissions derive only from valid active assignments and role-permission links.
4. Church/district/branch scope and expiry are enforced by trusted database operations.
5. Legacy role labels cannot restore access.
6. All sensitive operations are mapped to and enforced by the correct permission boundary.
7. Unauthorized, out-of-scope, expired, future-effective and inactive cases fail closed.
8. Unit, service, PostgreSQL 17, build and browser validations pass on the exact implementation commit.
9. Mock authentication remains the development default.
10. Real authentication/live Supabase work remains deferred unless separately approved.

## 9. Current status and next action

**Current status:** Discovery completed; this implementation plan is approved as the working sequence. No implementation package has been started by this document update.

**Next action when implementation is authorized:** Start AUTHZ-01 with a fresh scan of current `main`, produce the authorization consumer/mutation matrix, and establish baseline tests before modifying behavior.

## 10. Evidence reviewed

- `permissionResolutionService.ts`
- `profileRoleAssignmentService.ts`
- `roleService.ts`
- `usePermissionResolution.ts`
- `RolesAndPermissionsTab.tsx`
- `supabaseClient.ts` (mock auth implementation)
- `supabase/migrations/20261116000100_secure_profile_role_assignment_operations.sql`
- `supabase/migrations/20261121000300_customize_role_permissions_rpc.sql`
- `supabase/migrations/20261121000400_manage_profile_role_assignment_lifecycle_rpcs.sql`
- `supabase/migrations/20261124143000_harden_role_assignment_reactivation.sql`
- `permissionResolutionService.test.ts`
- `roleAssignmentScope.test.ts`
- `rolePermissionCustomization.test.ts`
- `docs/security/SCMS-DATA-MUTATION-AUTHORIZATION-AUDIT-2026-11-17.md`

This plan records repository evidence and agreed product direction. It does not claim that the listed workflows have been fully validated or that live database state has been inspected.
