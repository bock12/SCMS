# SCMS Membership Module — Detailed Implementation Plan

- **Status:** Planning baseline (review-refined); ready for execution starting at MEM-01
- **Repository:** `bock12/SCMS`
- **Target branch:** `main`
- **Product scope:** One church; one initial branch; later support for multiple branches of that same church
- **Requirements:** [MEMBERSHIP-REQUIREMENTS.md](./MEMBERSHIP-REQUIREMENTS.md)
- **Current-state assessment:** [MEMBERSHIP-GAP-ASSESSMENT.md](./MEMBERSHIP-GAP-ASSESSMENT.md)
- **Related decisions & modules:** ADR-0001 Unified Member Directory; ADR-0002 Server-Side Member Directory Authorization; IDENTITY-ROLES-PERMISSIONS.md; [CHURCH-BRANCH-IMPLEMENTATION-PLAN.md](./CHURCH-BRANCH-IMPLEMENTATION-PLAN.md) (`CBM-06`, `CBM-08`)
- **Planning rule:** This plan does not authorize live Supabase connection, migration, deployment or production authentication.

## 1. Product outcome

Deliver one reliable Membership Module that maintains a canonical record for every church person, regardless of portal access; supports membership lifecycle and controlled branch transfers; manages optional family/household groupings; and provides scoped directory, administration and reporting.

The module must build on the existing canonical profile/member and secure API foundations. It must not recreate a second member directory or introduce a generic multi-tenant organization model.

## 2. Fixed decisions and design constraints

1. `profiles.id` is the stable person/member identifier; it is not an authentication user ID.
2. `profiles.auth_user_id` is optional and nullable. Removing portal identity must not delete the person.
3. Membership lifecycle and portal-account lifecycle remain separate.
4. Portal access is optional; no email is required when portal access is disabled.
5. Member registration/editing does not assign roles or permissions.
6. Role/permission authority comes from the authorization module's trusted database-backed model, not profile role labels, browser state or localStorage.
7. A member's home branch changes only through the approved transfer workflow.
8. A household is an optional grouping of individual member records. Each person may belong to one active household at a time. Household members may have different home branches. A member transfer does not automatically move the household.
9. Historical attendance, event, ministry, welfare and finance references must remain associated with the same person ID after transfer, archive or portal revocation.
10. Mock authentication and mock Supabase-compatible data access remain the default development mode. Mock behavior must be clearly distinguished from PostgreSQL enforcement.
11. No live Supabase connection, deployment or data mutation is part of this plan without explicit project-owner authorization.
12. The current one-church/one-branch product setup must not be confused with seeded mock data containing additional branches or districts.

## 3. Current implementation to preserve and improve

The implementation work should first verify delta state against existing inventories (`docs/architecture/member-directory-phase-1-inventory.md`, `docs/membership/MEM-INT-004-implementation-map.md`, `docs/security/member-directory-rls-access-matrix.md`) and `supabase/baseline/fresh_install.sql`, and then preserve and improve:
- Canonical `public.profiles` directory and profile mapper (`public.members` is already absent from the fresh-install baseline and `memberProfileSyncService.ts` is already a deprecated no-op).
- Unified member registration and update service (`memberService.ts`) plus scoped `create_member_profile` / `update_member_profile` RPCs and normalized advisory-locked duplicate contact guards (`20261124014219`).
- Separate membership and portal lifecycle operations (`20261124021521` and `supabase/functions/member-portal-access/index.ts`, with `auth_user_id ON DELETE SET NULL`).
- Transfer request/review/cancel service (`memberTransferService.ts`), `MemberTransfersAdminTab.tsx`, and atomic transfer/reconciliation migrations (`20261124032502`, `20261124130000`, `20261124150000`, `20261124170000`) covering cell history, source-branch ministry deactivation, church-wide ministry preservation, and leadership appointment termination.
- Ministry roster, event registration/attendance, and welfare integrations using canonical `profiles.id`.
- Existing RLS, district/branch permission helpers, and PostgreSQL/Bun regression tests.

Do not remove remaining mock/UI compatibility code or legacy service fields until the targeted dependency audit confirms no mock store, fixture, or UI consumer depends on them and fresh-install replay remains consistent.

## 4. Work packages and sequence

### MEM-01 — Time-boxed delta inventory, traceability and baseline verification

**Objective:** Verify the delta between existing inventory/architecture docs and the current `main` code/migrations without rebuilding settled baseline maps from scratch.

Tasks:
- Reconcile `member-directory-phase-1-inventory.md`, `MEM-INT-004-implementation-map.md`, and `member-directory-rls-access-matrix.md` against current `main` UI routes/components, services, mock tables, `localStorage` keys, and `supabase/baseline/fresh_install.sql` / forward migrations. Do not silently rewrite already-applied migration history.
- Focus targeted source inspection on known drift/regression areas:
  - Member self-service profile editing and printable ID card/certificate handlers in `App.tsx`.
  - Staff member form defaults, status filters, and archive/suspend button wiring in `AdminDashboard.tsx`.
  - Mock vs. live RPC/Edge Function parity gaps and `primary_role` pass-throughs in `memberService.ts`.
  - Any remaining `members`, synthetic-ID, hardcoded branch, or `localStorage` fallbacks across services.
- Run existing unit/integration tests and Vite production build; capture exact commit/workspace state, commands, and results.
- Add missing tests only where needed to lock down the baseline; do not change product behavior in this package.

**Deliverables:**
- Delta dependency & drift addendum linked to existing inventory docs.
- Requirements-to-code-to-test traceability matrix covering mock vs. PostgreSQL enforcement.
- Baseline test/build report and prioritized defect list for `MEM-02`–`MEM-08`.

**Exit criteria:**
- Every member read/write path (staff and self-service), UI action, mock path, and dependent FK/contract has a verified owner and disposition.
- Known contradictions between UI, `memberService.ts`, and PostgreSQL RPCs/triggers are documented as explicit implementation targets.

### MEM-02 — Canonical directory, staff writes, and self-service edit separation

**Objective:** Ensure directory reads, staff administration, and member self-service edits operate cleanly on one person record with mock/PostgreSQL parity.

Tasks:
- Confirm all directory entry points use the canonical directory service/mapper (`memberDirectoryService.ts` / `memberService.ts`) and retire remaining obsolete compatibility wrappers or unused `primary_role` input pass-throughs.
- Fix and separate **staff directory editing** (`update_member_profile` requiring `manage_members` scope) from **member self-service profile editing**:
  - Introduce a dedicated self-service update path/RPC restricted strictly to permitted self-service fields (`profiles_self_update` / trigger-safe contract) rather than routing member self-edits through `update_member_profile`.
  - Fix the `App.tsx` self-service `handleUpdate` bug that overwrites edited `first_name`/`last_name` and passes protected milestone fields (`membership_date`, `is_baptized`, `baptism_date`, `baptized_by`) rejected by `guard_profile_direct_updates`.
- Confirm the single Add New Member workflow supports portal-off registration without email, validates email when portal-on, and triggers portal provisioning strictly through the separate portal workflow.
- Remove hardcoded form defaults (`'branch-1'`, `'Rev. Sarah Johnson'`) and credential metadata remnants from registration/edit UI and services.
- Audit `create_member_profile` / `update_member_profile` allowlists and `branch_id IS NULL` handling so legacy branchless records (if permitted) are either safely editable by authorized admins or explicitly migrated.
- Align duplicate email/normalized phone checks (`private.assert_unique_profile_contacts`) between mock and PostgreSQL, explicitly settling whether archived records block new registrations or allow an authorized override without leaking cross-branch contact existence.
- Bring mock mode `memberService.ts` writes closer to PostgreSQL semantics (branch active checks, scope/permission enforcement in mock adapter tests).
- Review server-side pagination, search, filters (beyond full-table `getMembers()` fetches), loading/error states, and accessible member details.

**Deliverables:**
- Separated, tested staff directory write and member self-service edit paths.
- Updated types/mappers/services, mock parity checks, and regression tests.
- Legacy compatibility retirement list with evidence.

**Exit criteria:**
- A person without email/portal can be created, viewed, and edited without creating an auth identity.
- An authenticated member can successfully edit permitted self-service fields (including name fixes if permitted) without tripping `manage_members` or `guard_profile_direct_updates`, while protected fields remain rejected.
- No member create/edit operation silently writes a role, changes branch, or relies on hardcoded branch/minister defaults.

### MEM-03 — Membership lifecycle, archive semantics and audit integrity

**Objective:** Make membership status transitions and archival explicit, decoupled from portal actions, validated, and audited.

Tasks:
- Confirm final semantics for `Active`, `Inactive`, `Suspended`, `Transferred`, and `Archived`, and reconcile the split between `profiles.membership_status` and `profiles.record_status` (`active` vs. `archived`).
- Define allowed transitions, transition authority, effective date, reason requirements, and restoration behavior.
- Fix `AdminDashboard.tsx` member archive/suspend action wiring (`handleSoftDelete` currently calls `updatePortalAccountStatus(..., 'archived')`, which revokes portal login instead of archiving the membership/record); keep membership lifecycle strictly separate from portal suspension/revocation and role assignments.
- Remove `membership_status` from generic `update_member_profile` and route `updateMembershipStatus()` through a dedicated, narrow, permission-checked database RPC (e.g., `update_member_membership_status`) with transition validation, reason/effective-date support, and audit attribution.
- Add immutable `public.audit_logs` entries (actor, timestamp, action, reason, prior/new state) to member creation (`create_member_profile`), member edits (`update_member_profile`), and membership lifecycle transitions.
- Ensure archival preserves dependent records and member history, and prohibits ordinary hard deletion.
- Add parity tests for mock behavior and PostgreSQL behavior.

**Deliverables:**
- Documented membership state-transition table and `membership_status` vs. `record_status` contract.
- Narrow lifecycle RPC and audit events for create, edit, status change, and archive/restore.
- Corrected `AdminDashboard.tsx` lifecycle UI actions.
- Unit, integration, and SQL regression tests.

**Exit criteria:**
- Valid transitions succeed only for authorized actors and produce immutable `audit_logs` records.
- Generic `update_member_profile` cannot change `membership_status`, `record_status`, or `branch_id`.
- Archiving a member archives the membership/record cleanly without revoking/mutating portal credentials, and portal changes do not mutate membership status.

### MEM-04 — Portal access integration with Authentication module

**Objective:** Complete optional portal access without coupling person identity to credentials.

Tasks:
- Agree API contract with Authentication module for invite/provision, activation, suspend, reactivate and revoke.
- Verify that invitation links an auth identity to an existing person record rather than creating a duplicate person.
- Require valid email for portal access; handle duplicate email, existing auth identity, invitation expiry, resend, failure and retry cases.
- Ensure suspension/revocation removes access while preserving the canonical person and membership state.
- Ensure auth-user deletion clears the optional link and does not cascade-delete the profile/person.
- Keep role assignment separate and prevent member registration from granting privileges.
- Remove all temporary/plaintext password storage from profile data and browser localStorage.
- Keep mock invitation/lifecycle behavior usable in development, with explicit indication that it is not real authentication.
- Defer real Supabase Auth browser acceptance until separately authorized.

**Deliverables:**
- Stable membership/authentication service contract.
- Portal lifecycle UI/service integration and audit.
- Mock parity and server-side authorization tests.

**Exit criteria:**
- Portal access can be independently enabled/disabled/suspended/reactivated/revoked.
- Person and membership records survive portal revocation and auth unlinking.
- No credential material is stored by the Membership Module.

### MEM-05 — Member transfer workflow and history

**Objective:** Validate, complete, and audit branch transfers on top of the existing atomic transfer and reconciliation foundations.

Tasks:
- Revalidate existing `manage_member_transfer` / `get_member_transfer_directory` (`20261124032502`, `20261124130000`, `20261124150000`, `20261124170000`), status model, unique pending-request guard, row locking, and dual-branch (`from_branch_id` + `to_branch_id`) `manage_member_transfers` checks.
- Explicitly settle member self-request policy: `manage_member_transfer` currently permits an active member (`v_member.id = v_actor_profile_id`) to self-request a transfer to any active branch without manager permission, while `MemberTransfersAdminTab.tsx` only exposes manager requests—confirm whether self-request should be exposed in the member portal, restricted, or removed.
- Validate destination branch is active and belongs to the same church.
- Extend `member_transfers` and `manage_member_transfer` to record reviewer rejection/cancellation rationale (`p_notes` / decision reason is currently only saved on `request`) and emit `public.audit_logs` events on request, approval, rejection, and cancellation.
- Confirm repeated transfers preserve full transfer history and stable member ID, and verify existing atomic reconciliation (preserving `cell_members` history as `'transferred'`, clearing source `cells.leader_id`, deactivating branch-bound `ministry_members` while keeping church-wide teams, and auto-ending out-of-scope `leadership_appointments`).
- Define household behavior explicitly: a member's transfer does not move the household; household membership remains linked unless an authorized user separately changes it.
- Preserve attendance, event, welfare, and finance history.
- Add concurrency, unauthorized actor, wrong-scope, self-request policy, inactive-destination, and repeated-transfer tests across mock and PostgreSQL.

**Deliverables:**
- Confirmed transfer policy (including self-request and rejection/cancellation reason rules).
- Updated transfer RPC/audit/UI and history views.
- Database transaction and security regression coverage.

**Exit criteria:**
- Only approved transfer completion changes the member's branch.
- Unauthorized or out-of-scope request/review is denied.
- Rejection/cancellation rationale and immutable audit events are captured.
- A transfer cannot duplicate or orphan dependent history.

### MEM-06 — Family and Household Management

**Objective:** Implement the approved optional household grouping model without turning households into shared member or login accounts, and without leaking cross-branch PII.

**Approved model:**
- One active household membership per person at a time.
- Household members can have different home branches.
- Household identity is independent of any member's home branch.
- A member transfer does not automatically transfer the household.
- Household association is optional.
- Changes preserve history.

Tasks:
- Complete the detailed household field, relationship, child/dependant, split/merge/dissolution, and **cross-branch authorization/visibility** policy decisions before schema design:
  - Explicitly resolve the cross-branch visibility rule: when a branch-scoped staff user (authorized only for Branch A) views a Branch A member belonging to a household that also contains Branch B members, define which household fields and minimal Branch B co-member attributes (e.g., relationship role and display name/branch label only, excluding Branch B contact/DOB PII) are visible and who may edit/unlink cross-branch household links.
- Inspect existing family-related UI/fields (`App.tsx` family milestones copy, `marital_status`, `marriage_date`); do not infer a relational household model from descriptive fields.
- Design a household entity with stable household ID, lifecycle, timestamps, and minimal shared contact/address fields.
- Design a household-membership relationship with person ID, relationship type, start/end dates, active state, and audit attribution. Enforce at most one active household membership per person at the database level.
- Do not enforce same-branch membership; household members may belong to different branches.
- Define household head/primary contact as a relationship/role within the household, not as a replacement for that person's member identity. Enforce the agreed cardinality.
- Provide household create/edit/view/archive and member add/remove/change relationship workflows.
- Show household relationships on member profiles only according to the resolved branch/field authorization policy.
- Preserve membership history when people leave, join, split, or merge households.
- Define whether non-member dependants can be represented; do not create a second hidden person directory.
- Apply field minimization and role/scope restrictions to addresses, guardian/dependant details, and other sensitive family data.
- Ensure branch transfers do not mutate household membership or household identity automatically.
- Provide equivalent mock behavior and database-backed constraints/RPCs.

**Deliverables:**
- Approved cross-branch household visibility & field policy.
- Household data model and migration(s).
- Household service and UI.
- Household history/audit behavior.
- Database uniqueness/authorization/cross-branch isolation tests and browser acceptance.

**Exit criteria:**
- One person cannot be linked to two active households at once.
- Household members can have different home branches.
- Transferring one member does not move the household or other household members.
- Household membership changes preserve history and individual member IDs.
- Cross-branch household views/writes cannot leak unauthorized branch PII or allow out-of-scope mutations.

### MEM-07 — Membership reporting, export and printable records

**Objective:** Deliver agreed membership reporting and reconcile existing printable member records without bypassing directory authorization.

Tasks:
- Audit existing dashboard counts, report screens, and already-present print/export utilities (including the inline printable Member ID card and Baptism certificate in `App.tsx`, and existing event roster CSV export patterns in `AdminDashboard.tsx`); replace mock/demo array calculations and hardcoded fallbacks (such as `'member@faithconnect.church'` on ID cards when email is omitted).
- Agree first-release report set: total members, membership status, new registrations over time, growth, baptism, portal access, transfers, and household summaries.
- Ensure counts use canonical person IDs (`profiles.id`) and exclude duplicates/archived records according to agreed definitions (`record_status` / `membership_status` aligned with `MEM-03`).
- Provide branch filters (and district filters where adopted) that work for one branch now and multiple branches later.
- Enforce the same scope and field-level access in report queries as in directory reads.
- Decide whether member directory CSV/Excel export, bulk import, and enhanced printable profiles/cards are first-release scope before implementing new capabilities.
- If import is approved, require preview, validation, duplicate detection, row-level errors, and explicit confirmation; never silently overwrite existing identities.
- If export/print is approved, define minimum fields, watermark/format, safe HTML escaping, and access audit where appropriate.
- Test totals against known fixtures and ensure cross-branch data is not leaked.

**Deliverables:**
- Agreed report catalogue and metric definitions.
- Scoped report services/UI and cleaned-up existing printable member records.
- Approved export/import workflows if included in first release.

**Exit criteria:**
- Report totals reconcile to canonical directory data.
- Existing printable records no longer emit synthetic email/church placeholders.
- All reports/exports respect actor scope and field-level privacy.
- Import cannot silently duplicate or overwrite member records.

### MEM-08 — Cross-module integration, branch lifecycle contracts and legacy retirement

**Objective:** Confirm every dependent module uses canonical person identity, honor Church/Branch lifecycle dependencies (`CBM-08`), and retire remaining mock/compatibility remnants safely.

Tasks:
- Audit ministry/department/cell/leadership, attendance, events, welfare, and finance/giving references plus remaining mock/fixture/`localStorage` fallbacks.
- Implement and verify Membership's dependency contract for Church & Branch Management (`CBM-08`): block branch deactivation/archival while active assigned members remain (requiring transfers/reassignments first) while preserving historical branch references on archived/transferred records.
- Confirm all persisted member references point to canonical `profiles.id` and remove remaining `members` compatibility mocks/wrappers where safe.
- Do not remove compatibility structures until dependent consumers, backfill/fixture parity, and fresh-install replay are validated.
- Ensure guest event registrations remain intentionally unlinked, while member registrations link to canonical IDs.
- Ensure welfare/finance attribution uses existing finance records and does not create a second money ledger.
- Test member archive, transfer, branch deactivation preconditions, and portal revocation against every dependent module.

**Deliverables:**
- Updated delta dependency map and `CBM-08` membership-ownership precondition contract.
- Forward-only migrations and service changes where needed.
- Cross-module regression tests and legacy retirement evidence.

**Exit criteria:**
- No active persisted workflow depends on obsolete member identity.
- Branch archival safely checks active member ownership without breaking historical records.
- All historical dependent records remain attributable.
- Fresh-install replay produces the same intended schema as the forward migration path.

### MEM-09 — Security, mock parity and acceptance hardening

**Objective:** Verify the complete module at service, UI and database boundaries.

Tasks:
- Audit every SELECT/INSERT/UPDATE/DELETE/UPSERT, RPC, Edge Function, storage interaction and localStorage mutation used by Membership.
- Review RLS enabled state, policies, grants, function execute privileges, SECURITY DEFINER search_path, actor checks, scope checks, field allowlists and audit behavior.
- Verify direct table DML cannot bypass protected workflows.
- Verify branch/district/church scope using disposable PostgreSQL 17 tests.
- Compare mock and PostgreSQL behavior for critical validations and state transitions; document intentional differences.
- Add unit tests, service integration tests, SQL security tests and browser acceptance scenarios.
- Run full application test/build and relevant CI workflows on the exact commit.
- Browser-verify registration, portal-off, portal-on mock path, edit, lifecycle, transfer, household, search/filter and report workflows.
- Clearly label real-auth/live database verification as deferred until separately authorized.

**Deliverables:**
- Membership security audit and test report.
- Mock-vs-PostgreSQL parity matrix.
- Browser acceptance report.
- Final acceptance checklist and remaining production-readiness gaps.

**Exit criteria:**
- All agreed acceptance criteria pass.
- No unresolved critical authorization or identity-integrity defect.
- Test evidence is tied to exact commit SHA and execution environment.
- No live Supabase connection/deployment has been performed without explicit approval.

## 5. Suggested execution order and dependencies

| Order | Work package | Dependencies |
|---:|---|---|
| 1 | MEM-01 Baseline inventory | Approved requirements and gap assessment |
| 2 | MEM-02 Canonical directory and registration/edit | MEM-01; existing ADR-0001 |
| 3 | MEM-03 Membership lifecycle | MEM-01, MEM-02 |
| 4 | MEM-04 Portal access integration | Authentication module contract; MEM-02 |
| 5 | MEM-05 Transfers and history | Branch Management scope model; MEM-01 to MEM-03 |
| 6 | MEM-06 Household management | Approved household model; MEM-01; transfer policy coordination |
| 7 | MEM-07 Reporting/export/print | Metric and first-release scope decisions; canonical directory |
| 8 | MEM-08 Cross-module integration/legacy retirement | MEM-02 to MEM-06; dependent module readiness |
| 9 | MEM-09 Security and acceptance hardening | All functional work packages |

Some work can be developed in parallel after MEM-01, but dependent schema/API contracts must be agreed before implementation. Household and transfer work must share the same member identity and history rules.

## 6. Validation strategy

Every increment must use the validation layers appropriate to its changes:

1. **Static/type checks and unit tests:** mapping, validation, state transitions, household membership constraints and permission resolution.
2. **Service integration tests:** service calls, mock persistence, errors, retries and multi-step workflows.
3. **Disposable PostgreSQL 17:** fresh-install migration replay, constraints, RLS, RPC authorization, atomicity, concurrent duplicate/pending operations and rollback.
4. **Application build and CI:** exact branch/commit build and relevant workflows.
5. **Browser acceptance:** complete human-visible workflows in mock development mode.
6. **Real-auth/live-service verification:** deferred; requires explicit project-owner authorization and must be reported separately from mock/disposable DB results.

Do not claim a SQL migration is deployed because a file exists. Do not claim a test passed because a test file exists. Do not claim browser verification from a successful build.

## 7. Risks and controls

| Risk | Control |
|---|---|
| Legacy `members` and canonical `profiles` drift | Complete reference/FK inventory; migrate forward only after backfill and tests |
| Portal deletion cascades to person | Stable person ID and nullable auth link; test unlink/revoke behavior |
| Mock CRUD bypasses database security semantics | Explicit parity tests and disposable PostgreSQL authorization tests |
| Transfer loses ministry/cell/leadership context | Explicit reconciliation policy and transaction tests |
| Household branch coupling | Household independent of home branch; cross-branch household tests |
| Duplicate household membership | Database-enforced one active household per person |
| Sensitive family data exposure | Minimal projections, scope checks, field-level authorization and audit |
| Reports leak out-of-scope records | Scoped database queries and cross-branch report tests |
| Premature legacy table removal | Dependency proof, forward migration, backfill verification and recovery plan |
| Live Supabase changed unintentionally | Keep live connection/deployment explicitly out of scope until authorized |

## 8. Definition of done

The Membership Module is complete for the agreed release when:
- One canonical directory and registration/edit path is used.
- People can exist without email, portal access or application role.
- Membership and portal lifecycles are independent and audited.
- Transfers are secure, atomic and preserve identity/history.
- The approved household model is implemented with historical relationship tracking.
- Required reports are accurate and scoped; import/export/print features are included only if approved.
- All dependent modules use canonical person IDs.
- Legacy storage is retired only after safe migration and dependency proof.
- Database enforcement, mock parity and browser workflows have been tested.
- Exact commits and validation evidence are recorded.
- Production authentication/live Supabase readiness remains a separately authorized milestone.

## 9. Decisions still open during implementation

These decisions do not block committing this plan, but must be resolved before the affected work package is implemented:
- Final semantics, allowed transitions, and `record_status` vs. `membership_status = 'archived'` alignment (`MEM-03`).
- Member self-service editable field set vs. staff-only fields (`MEM-02`), duplicate-contact rules for archived profiles, and any override policy.
- Portal invitation resend/expiry edge cases and Authentication module contract details (`MEM-04`).
- Member transfer self-request eligibility, rejection/cancellation reason requirements, and any remaining ministry/department/cell/leadership reconciliation edge cases (`MEM-05`).
- Household field set, relationship catalogue, dependant representation, split/merge/dissolution policy, and **cross-branch household visibility/edit projection rules** (`MEM-06`).
- District-scoped UI/reporting enhancements beyond the district permission checks already implemented in `20261124130000` (`MEM-02`, `MEM-07`).
- First-release inclusion of member directory CSV/Excel import/export and expanded printable profiles beyond existing ID cards/certificates (`MEM-07`).
- Report metric definitions and archival inclusion/exclusion rules (`MEM-07`).

## 10. Immediate next action

Start with **MEM-01 — Time-boxed delta inventory, traceability and baseline verification**. Verify the concrete UI/service/RPC drift targets identified on `main` (`App.tsx` self-service editing and ID card fallbacks, `AdminDashboard.tsx` archive/portal wiring and form defaults, `memberService.ts` mock parity, and `update_member_profile` audit/lifecycle gaps) and capture the current test/build baseline before starting `MEM-02`.
