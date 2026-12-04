# Church and Branch Management — Detailed Implementation Plan

**Status:** Proposed plan based on approved requirements and assessment  
**Planning baseline:** `main` after approval-record commits `6d4a58fc28a5103ee365582153aeac8da39ede44` and `f0272b3b47055f0b0dfa4e697ac3ff8993087fd8`  
**Product boundary:** One church, one required active church-wide main branch at setup completion, optional districts, and additional branches activated only after scope/security validation.  
**Execution status:** Planning only. No application code or database migrations are changed by this document.

## 1. Delivery objective

Deliver one coherent, secure source of truth for church identity/settings, branch and district structure, lifecycle and governance. Preserve the existing mock-auth/mock-Supabase development workflow. Keep the product single-church; do not introduce tenant abstractions.

The module is not considered complete merely because the UI can create branches. Completion requires consistent database invariants, protected mutation contracts, mock parity, deterministic bootstrap, cross-module scope behavior, audit history and reproducible security/integration tests.

## 2. Governing approved decisions

1. Districts are optional. Branches may be standalone.
2. Exactly one active church-wide main branch exists. Each district may have one separate district HQ. District HQ does not count as a second church main branch.
3. Existing branches are deactivated/archived, not hard-deleted. Reactivation is authorized, validated and audited.
4. Branch-specific contacts, service times and locations are supported. Church identity and branding remain church-wide.
5. Senior pastor text in church branding is descriptive; formal leadership appointments are separate.
6. Setup is incomplete until one active church-wide main branch exists. Bootstrap is idempotent and validates required fields.
7. Church country and base currency are church-level. Branch country inherits by default but may be overridden. Branches cannot override accounting base currency.
8. Church administrators can view all governance audit history; district administrators can view only their assigned district history. Branch users do not gain broad audit access by default.

## 3. Work packages and sequencing

### CBM-01 — Baseline inventory, test baseline and traceability

**Purpose:** Convert the current code-level review into a reproducible implementation baseline before changing behavior.

Tasks:
- Fetch latest `main`; record exact commit and worktree state.
- Inventory all church profile/settings UI, localStorage keys, service calls, hooks, types and consumers.
- Inventory branch/district UI, services, RPC signatures, triggers, constraints, indexes, RLS policies, grants and audit tables.
- Search all references to `church_settings`, `church_branches`, `districts`, `branch_id`, `district_id`, `is_main_branch`, service times, currency and church profile keys.
- Trace downstream ownership and mutation paths across Membership, Roles/Permissions, Ministries/Departments/Cells, Attendance, Events, Finance, Welfare and Reports.
- Identify every branch/district hard-delete path and direct table DML path.
- Run existing relevant unit tests and app build; capture exact commands, commit and outcomes.
- Establish a disposable PostgreSQL 17 replay path for the canonical fresh-install baseline and relevant migration tests. Do not use live Supabase.

Deliverables:
- Inventory and requirements-to-code traceability matrix.
- Test/build baseline report with explicit pass/fail/skipped reasons.
- List of current schema and mock/Postgres behavioral differences.

Exit criteria:
- Every requirement has an identified owner (UI/service/database/test) or a recorded gap.
- No schema or UI change begins before the baseline is recorded.

### CBM-02 — Canonical church settings and profile persistence

**Purpose:** Eliminate competing church profile sources of truth.

Tasks:
- Confirm `church_settings` as the authoritative singleton persistence model.
- Map current `ChurchProfile` fields to canonical database columns; explicitly classify church-wide fields vs branch-only fields.
- Define a typed settings DTO and validation/normalization rules.
- Add narrowly scoped read/update service contracts backed by protected database functions or equivalent least-privilege policy design.
- Enforce singleton identity and prevent a second church settings record.
- Remove hard-coded FaithConnect/US-style production-looking defaults from the active profile path; provide clearly identified development seed/demo defaults where needed.
- Migrate or safely ignore existing localStorage values without silently overwriting authoritative database settings.
- Keep mock behavior deterministic and compatible with the same service interface.
- Update header, branding, settings and dependent consumers to read the canonical service.
- Keep descriptive senior pastor branding separate from leadership appointments.
- Add audit events for settings updates.

Security:
- Only authorized church-wide administrators may update church identity, branding, base country or base currency.
- District/branch scoped administrators cannot mutate church-wide settings.
- No broad direct UPDATE grant to authenticated clients.

Exit criteria:
- One authoritative settings record.
- Reload and consumer consistency verified.
- Unauthorized settings mutations rejected in PostgreSQL tests and mock tests.
- No accidental live Supabase usage.

### CBM-03 — Branch/district schema invariants and domain contracts

**Purpose:** Align schema and TypeScript contracts with approved structure.

Tasks:
- Design the distinction between `is_church_main_branch` and `is_district_hq` (or an equally unambiguous normalized representation).
- Enforce exactly one active church-wide main branch when setup is complete; account for safe bootstrap sequencing before setup completion.
- Enforce at most one active district HQ per district.
- Ensure a district HQ can also be the church main branch only if the approved domain rule explicitly permits it; otherwise enforce mutual exclusivity. Default implementation assumption: the church main branch may be in a district and may serve as that district's HQ only if both designations are intentionally and explicitly set. Confirm this edge case during schema design review before migration.
- Keep `district_id` nullable and ensure branch-to-district referential integrity.
- Enforce unique normalized branch codes within the church (single-church scope).
- Add explicit branch service-time and contact fields or structured configuration with clear validation.
- Define branch country inheritance: store effective country consistently and preserve whether it is inherited or explicitly overridden, so church country changes do not unexpectedly overwrite a deliberate branch override.
- Keep base currency only at church settings level.
- Align `types.ts`, generated database types, DTOs and mock records.
- Provide safe forward migration and fresh-install baseline parity; avoid editing historical migrations in a way that invalidates deployed migration history.

Exit criteria:
- Constraints and types express approved rules.
- Fresh-install baseline and forward migrations agree.
- Tests cover uniqueness, nullable district, country inheritance/override and invalid relationships.

### CBM-04 — Secure branch and district mutation APIs

**Purpose:** Make database authorization authoritative and mutation behavior atomic.

Tasks:
- Review and standardize create/update/assign-district operations.
- Add protected lifecycle transition APIs for activate, deactivate, archive and reactivate.
- Replace district hard-delete UI/API path with archive/status workflow; retain a narrowly controlled cleanup path only for disposable fixtures or demonstrably unused setup artifacts, never ordinary administration.
- Add explicit main-branch designation and district-HQ designation operations, enforcing invariants transactionally.
- Validate actor profile, effective role assignment, permission, expiry and scope on every mutation.
- Church-scoped `manage_branches` may manage all church branches/districts and church-main designation.
- District-scoped `manage_branches` may manage only its district's branches and district HQ; it cannot create/delete/archive a district or change church main designation.
- Branch-scoped users cannot mutate another branch or move a branch between districts without appropriate authority.
- Fix search_path on SECURITY DEFINER functions, schema-qualify references, revoke PUBLIC/anon execution, and grant EXECUTE only to intended roles.
- Prevent direct DML bypasses through RLS/grants.
- Add concurrency-safe constraints/locking for main branch and HQ changes.
- Return structured errors suitable for UI handling.

Exit criteria:
- Mutations are atomic and fail closed.
- Tests demonstrate allowed and denied actions for church, district and branch scopes.
- No broad table DML grants are introduced.

### CBM-05 — Branch and district lifecycle UI/service completion

**Purpose:** Expose complete and safe workflows to administrators.

Tasks:
- Extend branch forms to include stable code, country override, contact information, service times, address/location and status indicators.
- Provide explicit inherited-country indication and override controls.
- Add branch activation/deactivation/archive/reactivation actions with confirmation and reason capture.
- Add district status/archive workflow; remove routine hard-delete action.
- Show main church branch and district HQ as distinct badges and labels.
- Show branch and district summaries using PII-minimized server-side aggregate data.
- Improve filtering/search by district, status, city/region and code.
- Ensure scope-aware UI affordances match authoritative permission resolution, but never rely on UI checks for enforcement.
- Add loading, empty, stale-data and RPC error states.
- Keep responsive behavior and accessibility.

Exit criteria:
- All approved metadata and lifecycle actions are available to authorized users.
- Unauthorized controls are hidden where appropriate and server-side calls still reject unauthorized attempts.
- UI accurately distinguishes church main branch and district HQ.

### CBM-06 — Branch/district leadership governance and audit history

**Purpose:** Preserve operational appointment history and make structural changes auditable.

Tasks:
- Audit existing appointment schema/service and verify member selection uses canonical Membership profiles.
- Verify appointment title, scope, effective dates, end date, status and end reason are persisted.
- Ensure appointment creation/end never mutates portal role assignments.
- Add or standardize audit events for church settings, branch/district creation/update, district assignment, main/HQ designation and lifecycle transitions.
- Capture actor, timestamp, action, target, scope, reason and safe before/after data; exclude unnecessary member PII and secrets.
- Implement audit read service/RPC with church-wide and district-scoped visibility.
- Prevent branch-scoped users from obtaining broader governance audit history.
- Ensure audit records cannot be altered/deleted through ordinary client privileges.

Exit criteria:
- Governance changes produce immutable or appropriately protected audit history.
- Scope filtering is verified for church and district administrators.
- Leadership appointment and portal authorization remain separate.

### CBM-07 — Deterministic church bootstrap and setup readiness

**Purpose:** Make initial setup safe, repeatable and testable.

Tasks:
- Define minimum required church fields and main-branch fields, including church name, country, base currency, branch name/code, address/locality and required contact/service-time fields as finalized in CBM-01 design review.
- Define a setup-completion state or equivalent validation that requires exactly one active church main branch.
- Convert placeholder bootstrap template into a documented, parameterized development/fresh-install process; never run it against live Supabase without separate explicit authorization.
- Ensure bootstrap creates exactly one singleton church settings row and one active church main branch, safely handles reruns, and does not create privileged auth users or silently grant super_admin.
- Resolve country and currency defaults from explicit setup configuration; remove inconsistent hard-coded country defaults.
- Verify migration replay, bootstrap replay and failure rollback on disposable PostgreSQL 17.
- Provide a mock bootstrap path with equivalent invariants.

Exit criteria:
- Clean setup and repeated setup produce deterministic results.
- Incomplete setup is clearly detected.
- No duplicate settings/main branch is created.
- No implicit first-admin provisioning or live deployment occurs.

### CBM-08 — Cross-module branch ownership and lifecycle impact

**Purpose:** Ensure structural changes do not corrupt records in dependent modules.

Tasks:
- Produce a branch ownership matrix: church-wide, district-scoped, branch-scoped, or intentionally unscoped for every dependent entity.
- Validate Membership home branch and transfer workflow; branch lifecycle must not directly rewrite member history.
- Validate role assignment scope references and prevent new assignments to inactive/archived branches.
- Validate ministry, department, cell and leadership references.
- Validate attendance and event creation against active branches while retaining historical records.
- Validate finance document/journal/budget/requisition ownership and preserve posted accounting history.
- Validate welfare and other branch-owned records.
- Define deactivation/archive preconditions: block or require explicit resolution of active dependencies (e.g., active membership home assignments, active scoped role assignments, scheduled events, open finance periods/transactions, active ministry/cell leadership). Historical records remain attached to original branch.
- Do not automatically transfer or reassign dependent records. Require the owning module's explicit workflow.
- Verify consolidated reporting totals reconcile to branch-level source data and scope restrictions remain intact.

Exit criteria:
- Each dependent module has an explicit branch lifecycle contract.
- Cross-branch and inactive-branch scenarios have integration tests.
- No historical record is silently moved or deleted.

### CBM-09 — Security, regression and acceptance hardening

**Purpose:** Demonstrate the module works consistently across mock and PostgreSQL environments.

Test coverage:
- Singleton church settings and concurrent updates.
- Exactly one active church main branch, including when assigned to a district.
- One active district HQ per district.
- Optional district / standalone branch.
- Branch code uniqueness and normalized input.
- Country inheritance and branch override.
- Church-wide vs district vs branch permission boundaries.
- Expired/inactive role assignments and inactive roles.
- Unauthorized direct DML and RPC execution.
- Branch/district deactivate, archive and reactivate preconditions.
- No destructive deletion of referenced branches/districts.
- Leadership appointment does not grant portal role.
- Audit visibility for church/district/branch actors.
- Bootstrap idempotency and incomplete setup.
- Membership transfer, attendance/event history, finance history, ministry/cell and reporting integration.
- Mock/PostgreSQL parity for constraints, errors and transaction rollback.

Validation sequence:
1. Relevant unit tests.
2. Full application test suite.
3. TypeScript/build validation.
4. Disposable PostgreSQL 17 canonical fresh-install replay.
5. Forward migration replay from the supported prior baseline.
6. Branch governance SQL tests and security-negative tests.
7. Browser/runtime smoke tests using mock auth.
8. Manual acceptance checklist with role/scope test identities.

For each run, report exact commit SHA, command, environment and result. Separate test/build success from browser verification and live-service state.

Exit criteria:
- Acceptance criteria in the requirements document pass.
- No unresolved high/critical authorization or data-integrity gaps.
- No live Supabase connection or deployment is performed as part of these work packages.

## 4. Recommended delivery order and dependencies

| Order | Work package | Main dependency |
|---|---|---|
| 1 | CBM-01 Baseline and traceability | Approved requirements |
| 2 | CBM-02 Church settings source of truth | CBM-01 |
| 3 | CBM-03 Schema invariants and contracts | CBM-01; product edge-case review |
| 4 | CBM-04 Secure mutation APIs | CBM-03; Roles/Permissions |
| 5 | CBM-05 UI/service completion | CBM-02, CBM-04 |
| 6 | CBM-06 Governance and audit | CBM-04; Membership |
| 7 | CBM-07 Bootstrap/readiness | CBM-02, CBM-03, CBM-04 |
| 8 | CBM-08 Cross-module lifecycle integration | CBM-04 through CBM-07 and dependent modules |
| 9 | CBM-09 Security and acceptance hardening | All prior packages |

Work should be delivered in small, reviewable commits on `main`, with tests and a concise report after each coherent change. If a package exposes an unresolved product rule or dependency contract, stop and request a decision rather than inventing behavior.

## 5. Risks and explicit design gates

1. **Main branch / district HQ overlap:** Before CBM-03 migration, decide whether the church main branch may simultaneously serve as its district HQ. The approved rule establishes distinct designations but did not explicitly settle overlap. Default recommendation: permit the same branch to hold both designations when explicitly selected, while maintaining exactly one church main and at most one HQ per district.
2. **Existing branch references:** Lifecycle transitions may be blocked by active dependencies; each dependent module must supply a reliable count/query or validation contract.
3. **Settings migration:** localStorage may contain user-edited values. Migration must avoid silently discarding or promoting stale client values over the canonical database record.
4. **Country inheritance:** Persisting only an effective country can make inheritance ambiguous. Store explicit override intent or a robust equivalent.
5. **Existing main-branch data:** Current indexes and records may need data reconciliation in the migration. Migration must fail safely and report ambiguous legacy rows rather than selecting a main branch arbitrarily.
6. **Security function grants:** SECURITY DEFINER functions and RLS policies must be reviewed as a complete privilege graph, not in isolation.
7. **Mock parity:** Mock client behavior must not make unauthorized or invalid operations appear successful when PostgreSQL would reject them.

## 6. Explicit non-goals

- No multi-tenant architecture or multiple independent churches.
- No activation of real authentication or production Supabase.
- No live database migrations, seeding or deployment.
- No member lifecycle/transfer implementation beyond integration contracts owned by Membership.
- No portal role creation or general permission-governance redesign.
- No full Finance, Attendance, Events, Ministry or Welfare module implementation.
- No public website/CMS.

## 7. Completion definition

Church and Branch Management is ready for acceptance when:
- Requirements are fully traceable to UI, service, database, audit and tests.
- Church profile persistence has one authoritative source.
- Bootstrap establishes one church and exactly one active church main branch.
- Districts are optional and district HQ is distinct from church main designation.
- Branch/district lifecycle preserves historical data and blocks unsafe new operations.
- Church/district authorization is enforced by PostgreSQL and reflected in mock tests.
- Governance appointments remain separate from portal roles.
- Audit history is protected and correctly scoped.
- Dependent modules honor branch ownership and lifecycle rules.
- Unit, build, disposable PostgreSQL and browser/runtime results are reported separately.
- No live Supabase action is implied or performed.

## 8. Immediate next task

Start **CBM-01 — Baseline inventory, test baseline and traceability**. Do not begin schema or UI implementation until the baseline is recorded and the main-branch/district-HQ overlap gate is resolved.
