# SCMS Membership Module — Detailed Implementation Plan

- **Status:** Planning baseline; ready for product-owner review
- **Repository:** `bock12/SCMS`
- **Target branch:** `main`
- **Product scope:** One church; one initial branch; later support for multiple branches of that same church
- **Requirements:** [MEMBERSHIP-REQUIREMENTS.md](./MEMBERSHIP-REQUIREMENTS.md)
- **Current-state assessment:** [MEMBERSHIP-GAP-ASSESSMENT.md](./MEMBERSHIP-GAP-ASSESSMENT.md)
- **Related decisions:** ADR-0001 Unified Member Directory; ADR-0002 Server-Side Member Directory Authorization; IDENTITY-ROLES-PERMISSIONS.md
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

The implementation work should first verify and then reuse:
- Canonical person/member directory and profile mapper.
- Unified member registration and update service.
- Separate membership and portal lifecycle operations.
- Scoped member create/update/read API foundations.
- Portal invitation/revocation server-side foundations.
- Transfer request/review/cancel service and atomic database lifecycle.
- Ministry roster integration using canonical profile IDs.
- Event registration and attendance integration.
- Welfare case/campaign/contribution/assistance API foundations.
- Existing RLS, permission helpers and regression tests.

Do not retire legacy `members` references, compatibility mappers, synchronization helpers or old foreign keys until the full dependency inventory proves they are unused and the canonical data model is consistent in fresh-install replay.

## 4. Work packages and sequence

### MEM-01 — Baseline inventory, requirements traceability and reproducible tests

**Objective:** Establish the exact current state before modifying application behavior.

Tasks:
- Re-fetch current `main` and inventory all member-related UI routes/components, services, types, hooks, mock tables, localStorage keys, SQL tables/functions/triggers/policies/grants and migrations.
- Search all references to `members`, `profiles`, `profile_id`, `auth_user_id`, member IDs, household/family fields and member-related localStorage.
- Build a consumer-to-canonical-ID map for ministry, department, cell, leadership, attendance, events, welfare, finance/giving and reports.
- Compare historical migrations, current fresh-install baseline and forward migrations. Do not silently rewrite already-applied migration history.
- Identify every UI action and determine whether it calls a service, mock CRUD, direct DML or protected RPC.
- Run existing unit tests and app build; capture exact commit, commands and results.
- Add missing tests only where needed to create a stable baseline; do not change product behavior in this inventory package.

**Deliverables:**
- Updated source-backed member dependency inventory.
- Requirements-to-code-to-test traceability matrix.
- Baseline test/build report and list of unverified or contradictory evidence.

**Exit criteria:**
- Every known member write/read path and dependent foreign key has an owner and disposition.
- The team can identify which paths are canonical, compatibility-only, mock-only, database-backed or unverified.

### MEM-02 — Canonical directory and registration/edit consistency

**Objective:** Ensure the directory and all staff workflows operate on one person record.

Tasks:
- Confirm all directory entry points use the canonical directory service/mapper and remove duplicate profile/member list composition where obsolete.
- Confirm the single Add New Member workflow supports portal-off registration without email.
- Confirm portal-on registration validates email but provisions portal access through a separate supported workflow.
- Remove or disable obsolete no-login registration paths only after parity is demonstrated.
- Remove profile/member dual-write synchronization where all consumers have migrated; retain compatibility code only where a verified dependency remains.
- Eliminate synthetic person IDs, hard-coded branch defaults and credential metadata from member registration.
- Audit editable fields and ensure ordinary edit cannot change stable ID, home branch, auth link, portal lifecycle, record status or role assignments.
- Ensure duplicate email/normalized phone validation is consistent in mock and database-backed paths, with a documented override policy if one is approved.
- Review pagination, search, filters, loading/error states and accessible member details.
- Confirm archive/restore behavior and prohibit ordinary hard deletion.

**Deliverables:**
- One canonical directory and registration/edit path.
- Updated types/mappers/services and regression tests.
- Legacy path retirement list with evidence.

**Exit criteria:**
- A person without email/portal can be created, viewed and edited without creating an auth identity.
- A person retains the same ID through ordinary edits.
- No member operation silently writes a role or bypasses the transfer workflow.

### MEM-03 — Membership lifecycle and audit integrity

**Objective:** Make membership status transitions explicit, validated and auditable.

Tasks:
- Confirm final semantics for Active, Inactive, Suspended, Transferred and Archived with the project owner.
- Define allowed transitions, transition authority, effective date, reason requirements and restoration behavior.
- Keep membership status independent from portal status and authorization role assignments.
- Route sensitive transitions through narrow permission-checked database APIs.
- Ensure generic member update cannot set Transferred or change branch.
- Record actor, timestamp, reason and relevant prior/new state in an audit trail that cannot be rewritten by ordinary users.
- Ensure archival preserves dependent records and member history.
- Add parity tests for mock behavior and PostgreSQL behavior.

**Deliverables:**
- Documented membership state-transition table.
- Secure lifecycle API and audit events.
- Unit, integration and SQL regression tests.

**Exit criteria:**
- Valid transitions succeed only for authorized actors.
- Invalid transitions and direct protected-field updates are rejected.
- Portal status remains unchanged when membership status changes, and vice versa.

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

**Objective:** Complete branch transfer from request through review, completion and historical traceability.

Tasks:
- Revalidate existing transfer service/RPC, status model, unique pending-request guard, row locking and source/destination permission checks.
- Define who may request a transfer, who may review it and whether approval requires authority in both source and destination branches.
- Validate destination branch is active and belongs to the same church.
- Record source/destination, requester, reviewer, reason, timestamps and rejection/cancellation rationale.
- Ensure approval updates home branch and transfer state atomically.
- Ensure rejection/cancellation leaves branch and membership lifecycle consistent.
- Confirm repeated transfers preserve the full history and stable member ID.
- Define and implement transfer reconciliation for ministry, department, cell and leadership assignments. Do not silently delete historical memberships or appointments.
- Define household behavior explicitly: a member's transfer does not move the household; household membership remains linked unless an authorized user separately changes it.
- Preserve attendance, event, welfare and finance history.
- Add concurrency, unauthorized actor, wrong-scope, inactive-destination and repeated-transfer tests.

**Deliverables:**
- Approved transfer policy.
- Complete transfer service/UI/history.
- Database transaction and security regression coverage.

**Exit criteria:**
- Only approved transfer completion changes the member's branch.
- Unauthorized or out-of-scope request/review is denied.
- A transfer cannot duplicate or orphan dependent history.

### MEM-06 — Family and Household Management

**Objective:** Implement the approved optional household grouping model without turning households into shared member or login accounts.

**Approved model:**
- One active household membership per person at a time.
- Household members can have different home branches.
- Household identity is independent of any member's home branch.
- A member transfer does not automatically transfer the household.
- Household association is optional.
- Changes preserve history.

Tasks:
- Complete the detailed household field, relationship, child/dependant and split/merge/dissolution policy decisions before schema design.
- Inspect existing family-related columns and household references. Determine whether they are legacy descriptive fields or a genuine relational model; do not infer a complete household system from a family text field.
- Design a household entity with stable household ID, lifecycle, timestamps and minimal shared contact/address fields.
- Design a household-membership relationship with person ID, relationship type, start/end dates, active state and audit attribution. Enforce at most one active household membership per person at the database level.
- Do not enforce same-branch membership; household members may belong to different branches.
- Define household head/primary contact as a relationship/role within the household, not as a replacement for that person's member identity. Enforce the agreed cardinality.
- Provide household create/edit/view/archive and member add/remove/change relationship workflows.
- Show household relationships on member profiles only to authorized users.
- Preserve membership history when people leave, join, split or merge households.
- Define whether non-member dependants can be represented; do not create a second hidden person directory.
- Apply field minimization and role/scope restrictions to addresses, guardian/dependant details and other sensitive family data.
- Ensure branch transfers do not mutate household membership or household identity automatically.
- Provide equivalent mock behavior and database-backed constraints/RPCs.

**Deliverables:**
- Household data model and migration(s).
- Household service and UI.
- Household history/audit behavior.
- Database uniqueness/authorization tests and browser acceptance.

**Exit criteria:**
- One person cannot be linked to two active households at once.
- Household members can have different home branches.
- Transferring one member does not move the household or other household members.
- Household membership changes preserve history and individual member IDs.
- Household data cannot be read/changed outside authorized scope.

### MEM-07 — Membership reporting, export and printable records

**Objective:** Deliver agreed membership reporting without bypassing directory authorization.

Tasks:
- Audit existing dashboard counts and report screens; identify calculations based on mock/demo arrays or incomplete subsets.
- Agree first-release report set: total members, membership status, new registrations over time, growth, baptism, portal access, transfers and household summaries.
- Ensure counts use canonical person IDs and exclude duplicates/archived records according to agreed definitions.
- Provide branch filters that work for one branch now and multiple branches later.
- Enforce the same scope and field-level access in report queries as in directory reads.
- Decide whether CSV/Excel export, bulk import and member cards/printable profiles are first-release scope before implementing them.
- If import is approved, require preview, validation, duplicate detection, row-level errors and explicit confirmation; never silently overwrite existing identities.
- If export/print is approved, define minimum fields, watermark/format and access audit where appropriate.
- Test totals against known fixtures and ensure cross-branch data is not leaked.

**Deliverables:**
- Agreed report catalogue and metric definitions.
- Scoped report services/UI.
- Approved export/print workflows if included in first release.

**Exit criteria:**
- Report totals reconcile to canonical directory data.
- All reports/exports respect actor scope and field-level privacy.
- Import cannot silently duplicate or overwrite member records.

### MEM-08 — Cross-module integration and legacy retirement

**Objective:** Confirm every dependent module uses the canonical person identity and does not maintain a competing member source of truth.

Tasks:
- Audit ministry/department/cell/leadership, attendance, events, welfare and finance/giving references.
- Confirm all persisted member references point to the canonical person ID.
- Remove name-based or localStorage fallbacks from authoritative membership decisions where safe.
- Resolve remaining legacy `members` foreign keys and compatibility service consumers through explicit forward-only migration(s).
- Do not drop legacy tables/columns until data backfill, dependent references, rollback/recovery plan and fresh-install replay are validated.
- Ensure guest event registrations remain intentionally unlinked, while member registrations link to canonical IDs.
- Ensure welfare/finance attribution uses existing finance records and does not create a second money ledger.
- Test member archive, transfer and portal revocation against every dependent module.

**Deliverables:**
- Updated dependency map.
- Forward-only migrations and service changes where needed.
- Cross-module regression tests and legacy retirement evidence.

**Exit criteria:**
- No active persisted workflow depends on obsolete member identity.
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
- Final semantics and permitted transitions for membership statuses.
- Required/optional/sensitive person fields and duplicate-contact override policy.
- Portal invitation edge cases and Authentication service contract.
- Transfer reviewer rules and ministry/department/cell/leadership reconciliation details.
- Household field set, relationship catalogue, dependant representation and split/merge/dissolution policy.
- District role in membership administration.
- First-release inclusion of import/export, member cards and printable profiles.
- Report metric definitions and archival inclusion/exclusion rules.

## 10. Immediate next action

Start with **MEM-01 — Baseline inventory, requirements traceability and reproducible tests**. Do not jump directly into household schema or UI implementation. First confirm the current source, migrations, dependencies and test state on the current `main` commit, then select the first safe implementation increment from evidence.
