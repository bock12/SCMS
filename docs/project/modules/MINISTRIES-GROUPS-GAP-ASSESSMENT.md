# SCMS Ministries, Departments and Groups — Current Implementation and Gap Assessment

- **Status:** Initial code/schema assessment; review required
- **Repository:** `bock12/SCMS` · branch `main`
- **Assessment baseline:** `61b2ff8fc1c1a922b5d1dbf67ea23d2f00a4b9f8`
- **Requirements:** `docs/project/modules/MINISTRIES-GROUPS-REQUIREMENTS.md`
- **Assessment method:** Targeted inspection of current AdminDashboard implementation, ministry services, TypeScript domain types, PostgreSQL schema/fresh-install baseline, related migrations, RLS policies and SQL lifecycle tests.
- **Execution status:** Assessment only. No application code, database schema or live Supabase state was changed.

## 1. Executive summary

SCMS has a meaningful ministry/department foundation. The application already supports ministry definitions, branch association, canonical member rosters, leader selection, member interest requests, approval and archive operations. The database contains protected RPCs and a PostgreSQL lifecycle test that exercises authorization, branch scoping, portal-less member participation, duplicate prevention, archival and join-request approval.

However, the current implementation is not yet the full Ministries, Departments and Groups module approved in the requirements:

1. The application-facing administration experience inspected is a **Ministries & Teams** tab centered on ministry/department/fellowship records. The inspected UI does not expose cell management.
2. Cells and cell memberships exist in the fresh-install SQL baseline, with read policies and branch/transfer constraints, but the inspected ministry roster lifecycle test contains no cell test cases. The targeted inspection did not locate a corresponding cell service or protected cell-management workflow.
3. The current ministry data model has no parent-structure relationship, so the approved flexible Church → Ministry → Department → Team/Group hierarchy is not represented by the inspected schema.
4. Ministry roster removal currently calls a protected RPC action that physically deletes a `ministry_members` row. This conflicts with the approved requirement to preserve participation history.
5. The ministry roster model stores a role title and duty, but does not provide complete independent leadership appointment history with start/end dates, appointment status, reason and replacement history.
6. The current ministry definition has a single `leader_id` field. The roster supports one row per person/structure; multiple leadership appointments across structures are feasible conceptually but a formal appointment domain is not yet modeled.
7. Existing database security work is stronger for ministry definitions, rosters and join requests than for cells. Read policies are present for cell tables, but no cell mutation contract was identified in the inspected baseline/migrations.
8. There are remaining mock/UI consistency concerns, including client-side member-count synchronization and browser-local custom categories.

This is an initial, targeted assessment, not a claim that every repository path or live database has been exhaustively verified. The next plan should begin with a complete inventory and reproducible baseline tests before implementation.

## 2. Current implementation inventory

### 2.1 Application UI

**File:** `AdminDashboard.tsx`

The Admin Dashboard exposes a tab labelled **Ministries & Teams**, protected in the inspected navigation by the `manage_ministries` permission.

The `MinistriesAdminTab` component currently:
- Loads ministry definitions and canonical church members.
- Filters by category and type (`social_fellowship` or `service_department`).
- Creates and edits ministry definitions.
- Opens a detail modal with Members, Leadership and Settings tabs.
- Adds, edits and removes roster members.
- Selects a leader from eligible church members.
- Displays and reviews join-request pending/history states.
- Uses a browser-local `fc_custom_categories` value for custom categories.
- Synchronizes `member_count` locally; when Supabase integration is disabled, it also updates the mock `ministries` record directly.

The inspected component does not expose cell creation, cell details, cell leader/assistant appointment, cell roster management or cell archival.

### 2.2 Application services

**`ministryDefinitionService.ts`**
- Creates definitions through `create_ministry`.
- Updates definitions through `update_ministry`.
- Archives definitions through `archive_ministry`.
- Uses the mock Supabase client while member integration is disabled; the enabled integration path requires a real Supabase Auth session and configured data client.

**`ministryMemberService.ts`**
- Reads active ministry definitions and normalizes entity/type fields.
- Reads `ministry_members` and canonical `profiles` to assemble rosters.
- Resolves member affiliations for Member Directory display.
- Adds and updates roster assignments through `manage_ministry_member`.
- Removes roster assignments through the same RPC using action `remove`.
- Provides `ensureMinistryLeaderInRoster`, which persists a leader as a roster member.
- Explicitly documents that a ministry appointment does not grant system portal permissions.

**`ministryJoinRequestService.ts`**
- Submits member interest requests through `submit_ministry_join_request`.
- Supports withdrawal, approval, decline and reopening through protected RPCs.
- Approval expects the RPC to return both the updated request and the roster assignment.
- Sends supplementary in-app notifications.

### 2.3 Current TypeScript domain model

**File:** `types.ts`

The inspected `Ministry` type includes:
- `id`, optional `branch_id`, name, description and category.
- `leader_name` and optional `leader_id`.
- `meeting_time`, `member_count`, entity type and ministry type.
- Active/inactive/archived status and roles/responsibilities.

The inspected `MinistryMember` type includes:
- Ministry ID and canonical member/profile ID.
- Role title, duty, status and joined date.
- Optional creator identifiers.

The inspected `MinistryJoinRequest` type models pending, approved, declined and withdrawn requests.

No parent structure ID, explicit group/team entity, or full appointment history fields are present in these inspected types. No Cell/CellMember types were found in the inspected type range.

### 2.4 PostgreSQL schema and fresh-install baseline

**Files:** `supabase/schema.sql`, `supabase/baseline/fresh_install.sql`

The schema includes:
- `ministries`: nullable `branch_id`, name, description, entity type (`ministry`, `department`, `fellowship`), category, meeting time, responsibilities JSON, lifecycle status and timestamps.
- `ministry_members`: ministry ID, member/profile ID, role title, duty, status, joined date, creator profile and creation timestamp.
- `cells`: required branch ID, name, description, location, meeting day, optional leader ID, status and timestamps.
- `cell_members`: cell ID, member/profile ID, branch ID, role (`member`, `leader`, `assistant_leader`), joined date, status (`active`, `inactive`, `transferred`) and creation timestamp.

The fresh-install baseline includes cell tables, RLS enablement, scoped read policies, branch-aware constraints/indexes, and a unique index limiting a person to one active cell membership per branch. A follow-up migration preserves cell-membership history during branch transfers by allowing historical rows to retain their original branch while validating active membership against the person's current branch.

The inspected ministry schema does not contain a parent structure key. The inspected cell schema is separate from ministry definitions and does not expose an explicit parent ministry/department relationship.

### 2.5 Protected database operations and migrations

The current migration sequence includes:
- `20261124030633_secure_ministry_roster_mutations.sql`
- `20261124120000_harden_ministry_roster_integration.sql`
- `20261124150000_preserve_cell_membership_transfer_history.sql`
- `20261124180000_secure_ministry_definition_management.sql`
- `20261124200000_secure_ministry_join_request_lifecycle.sql`

Verified design characteristics from the inspected migration/test sources:
- Ministry roster mutations use a `SECURITY DEFINER` function with empty `search_path`, explicit permission checks and explicit EXECUTE grants.
- Direct authenticated INSERT/UPDATE/DELETE on `ministry_members` is tested as unavailable.
- Roster add validates active ministry, active member record/membership status and branch compatibility.
- Roster changes check `manage_ministries` against the ministry branch.
- Ministry definitions use protected create/update/archive routines, and direct authenticated DML is tested as unavailable.
- Join-request reads are restricted by RLS to the applicant or an authorized ministry manager; direct writes are revoked and workflow functions perform submit/withdraw/review.
- Join approval is tested to atomically create the canonical roster assignment.
- The inspected cell-transfer migration has a trigger enforcing active cell-member branch consistency and updates historical membership on transfer. It is not a general cell administration/roster API.

The inspected migration sources use safe empty `search_path` settings for the key SECURITY DEFINER routines and revoke broad function execution before granting intended roles. A complete privilege and function audit remains required in the implementation baseline.

## 3. Security and test evidence

### 3.1 Ministry lifecycle test

**File:** `supabase/tests/ministry_roster_lifecycle.sql`

The inspected SQL test covers:
- Anon and authenticated users without `manage_ministries` are denied roster mutation.
- A branch-scoped manager can add a portal-less member.
- Ministry leadership appointment does not create `profile_role_assignments`.
- Duplicate ministry roster assignment is rejected.
- Roster status and duty updates are persisted.
- Cross-branch ministry mutation and cross-branch member assignment are rejected.
- Suspended/archived members and inactive ministries are rejected for new assignments.
- Direct authenticated roster UPDATE/DELETE are denied.
- Ministry leader changes reconcile the roster and member count.
- Archiving a ministry preserves roster rows and blocks further definition edits.
- Direct authenticated ministry INSERT is denied.
- Church-wide ministry creation is available to a church-scoped manager.
- Join-request submission, duplicate-pending prevention, withdrawal, decline, reopen and approval are tested.
- Approval creates the roster assignment in the same protected workflow.

**Important gap:** the inspected test file contains no cell/cell_members lifecycle or authorization tests.

### 3.2 What this evidence does not prove

- It does not prove the tests currently pass on the latest commit; the test suite was inspected, not executed in this review.
- It does not prove browser/runtime behavior.
- It does not prove all module grants, triggers, RLS policies or RPC signatures have been exhaustively audited.
- It does not prove the live Supabase database matches repository schema/migrations.
- It does not establish production readiness or real-auth deployment.

## 4. Gap matrix

| Requirement | Current evidence | Gap / assessment |
|---|---|---|
| Ministry/department/fellowship definitions | UI, services, tables and protected RPCs exist | Foundation present; field validation, scope and UX need full inventory |
| Flexible parent-child hierarchy | Separate ministry types and branch ID exist | No parent structure relation in inspected model |
| Teams/groups as first-class or nested entities | UI calls them teams; no distinct team entity in inspected types/schema | Data model and lifecycle unresolved |
| Cells included in module | Separate cell tables and transfer constraints exist | No cell administration UI/service or tested protected mutation workflow identified |
| Branch-scoped structures | Branch IDs and permission checks exist | Cross-module scope and church-wide semantics need complete review |
| Canonical member roster | Ministry roster uses canonical profiles | Strong foundation; removal currently deletes assignment |
| Multiple concurrent leadership appointments | One leader ID per ministry plus roster row | No independent appointment history model; multiple concurrent assignments across structures not formally modeled |
| Leadership start/end dates and history | Roster joined date and current leader reference | Missing full appointment lifecycle/history |
| Appointment does not grant portal role | Explicit service contract and SQL regression test | Present for tested ministry leader flow; cell leadership unverified |
| Join requests | Protected workflow and atomic approval test | Primarily ministry-specific; no cell/group request workflow established |
| Participation history | Archive preserves roster rows | Explicit roster removal physically deletes row; no leave/end reason/history workflow |
| Structure lifecycle | Ministry archive RPC | Dependent record preconditions and reactivation/inactivation behavior require review |
| Audit history | Creator and timestamps on roster; request review metadata | No complete immutable audit event trail for all structural/appointment/roster changes identified |
| Reports | Member affiliations service and member_count | Limited; count is also synchronized in UI/mock path |
| Mock/Postgres parity | Mock client and integration switching exist | Need targeted tests and explicit differences for all new cell/appointment workflows |
| Authorization | Protected ministry RPCs and RLS read policies | Cell mutation security and complete grants/RLS audit remain open |

## 5. Main design and implementation risks

1. **Separate cell model without a coherent application workflow.** The cell tables have some database constraints, but the inspected application workflow centers on ministries. Adding cell screens without first defining secure transactional APIs would create a security and consistency gap.
2. **Loss of roster history.** The `remove` action deletes `ministry_members` rows. This conflicts with the agreed preservation requirement and makes former participation/appointment reporting incomplete.
3. **Leader field and appointment history divergence.** `ministries.leader_id` represents one current leader, while the roster stores participation. Without a formal appointment record, start/end dates, multiple roles, concurrent appointments and historical replacements are difficult to represent reliably.
4. **No parent hierarchy.** Branch ownership alone cannot represent ministry → department → team relationships or validate parent/child lifecycle.
5. **Cell uniqueness policy needs confirmation.** The fresh-install baseline's unique index permits at most one active cell membership per person per branch. This is narrower than an unrestricted multiple-cell model; it should be made an explicit product rule before changing schema.
6. **Scope inheritance and movement.** Parent/child structures need explicit rules for branch inheritance and what happens when a parent is archived or moved. Member and appointment history must not move implicitly.
7. **Mock/client writes.** UI-managed member counts and browser-local categories can drift from authoritative database state.
8. **Notifications and transaction boundaries.** Notifications should be treated as post-commit side effects, not part of the authoritative request/roster state.

## 6. Recommended implementation direction

The implementation plan should be incremental and start with an inventory/test baseline. Subject to product review, the likely sequence is:

1. Complete a full code/schema/security inventory and run current unit/build/PostgreSQL baseline.
2. Approve the entity taxonomy and hierarchy model, including cell participation cardinality.
3. Define canonical structure and appointment domain contracts before adding new UI.
4. Replace destructive roster removal with history-preserving end/leave operations.
5. Build protected cell management and membership APIs with branch scope and database tests.
6. Integrate UI, rosters, leadership, join requests and directory/reporting through canonical services.
7. Add immutable audit history and cross-module integrations.
8. Run security-negative, migration replay, mock parity, browser and acceptance tests.

No implementation work should begin until the user reviews this assessment and approves the detailed implementation plan.

## 7. Review decisions still needed

The requirements document listed open questions. Current code makes some of these consequential:

1. **Teams/groups:** Should teams be child records under a ministry/department, or simply named roster groups within a parent structure?
2. **Department placement:** May a department be nested under a ministry, or may it also exist directly under the church/branch? The approved hierarchy allows both arrangements.
3. **Cell participation:** The current fresh-install baseline allows one active cell membership per person per branch. Confirm whether this is the intended rule.
4. **Multiple roles in one structure:** May a person hold more than one active role/appointment within the same ministry, department or cell simultaneously?
5. **Leaving/removal:** Confirm that roster removal should become a history-preserving end/leave operation rather than a hard delete. This is recommended to meet the approved history requirement.
6. **Join requests:** Should member-initiated join requests apply to cells and fellowships as well as ministries/departments, or remain limited to service ministries?

These decisions will be presented for approval before the detailed implementation plan is finalized.
