# SCMS Membership Module — Current Implementation and Gap Assessment

- **Status:** Assessment reviewed; household model decision approved
- **Repository:** `bock12/SCMS`
- **Current branch:** `main`
- **Latest branch head checked:** `4ef083c15961d5ff0cc54bc5e79284f6147203e4`
- **Application/schema assessment baseline:** `46dc443096046e9b7fedeb6c5f998c89e396cdf8` (the subsequent commit added the authorization implementation-plan document; no application/schema change is recorded in that commit)
- **Assessment type:** Source/document inspection and prior recorded implementation checkpoints; not a fresh browser run or live database verification

## 1. Executive assessment

The Membership Module has a substantial implementation foundation. It is not an empty module and should not be rebuilt from scratch.

Implemented foundations include a unified member-directory direction, optional portal access, membership status handling, scoped member write APIs, transfer lifecycle services/RPCs, and integration with ministries, events, attendance and welfare. However, the module is not yet proven complete against the requirements in the companion specification.

The most significant product/engineering gaps are:
- Household/family management has been approved as part of the module scope, but a complete household workflow has not been established in the reviewed implementation evidence.
- Membership reporting, export/import and printable member records/cards need a feature-by-feature audit.
- Portal invitation and portal lifecycle administration have implementation foundations but still require full end-to-end verification and browser acceptance.
- Transfer, ministry/cell/leadership reconciliation and downstream integrations require end-to-end validation.
- The mock client does not automatically reproduce PostgreSQL RLS and all trusted authorization behavior.
- Existing documentation contains historical deployment/test statements. They must not be interpreted as proof of current live database state or current browser behavior.

## 2. Evidence and confidence rules

This assessment distinguishes:
- **Implemented foundation:** relevant UI, service, RPC, migration or test code is present.
- **Implemented; verification pending:** code path exists, but complete acceptance evidence is not available here.
- **Partially implemented:** only some required behavior exists or the implementation has known limitations.
- **Not established / gap:** reviewed evidence does not demonstrate the feature. This is not proof that no code exists anywhere; a targeted source audit is required before implementation.
- **Blocked/deferred:** intentionally not enabled under current project decisions.

A migration file is not proof that it has been applied to the current database. A SQL test file is not proof that it passed in the current CI run. A service method is not proof that the browser UI uses it. UI permission checks are not proof of database authorization.

## 3. Feature-by-feature status

| Requirement area | Status | Evidence / assessment | Remaining gap or verification |
|---|---|---|---|
| Canonical person/member directory | Implemented foundation | Accepted ADR-0001 defines stable person ID, canonical `profiles`, optional `auth_user_id`; directory and mapping services exist. | Audit all remaining legacy `members` references and confirm every directory route uses the canonical service. |
| Unified staff registration | Implemented foundation | Unified registration flow/service exists; prior assessment reports portal-off registration does not require email. | Verify all UI entry points, validation, atomicity and absence of legacy duplicate registration path. |
| Registration without portal/email | Implemented foundation | ADR-0001 and registration service support person-first record without email/login. | Full browser acceptance and current mock/live adapter parity tests remain necessary. |
| Optional portal invitation | Partially implemented | Portal invitation/provisioning workflow and server-side API foundations are recorded; separate from member creation. | Verify invitation delivery, linking to the existing person, duplicate/invitation states, failure recovery and real-auth browser flow. |
| Membership status lifecycle | Implemented foundation | Membership status is separate from portal status; service and secure write API exist. | Confirm full allowed transition matrix, reason/effective date audit, restore/reactivation behavior and all UI flows. |
| Portal suspend/reactivate/revoke | Implemented foundation; verification pending | Portal lifecycle service and secure server-side workflow are recorded in current project history. | Complete end-to-end real-auth tests and confirm revocation preserves the person record and does not alter membership status. |
| Directory search and filters | Implemented foundation | Directory UI has search and filters for membership, portal and branch. | Verify combined behavior, pagination/performance, accessible fields and scope-limited results. |
| Member detail/edit | Implemented foundation | Unified member service and protected create/update RPCs are recorded. | Audit editable field allowlist, legacy compatibility fields, UI branch-edit affordances and all consumers. |
| Duplicate detection | Implemented foundation | Database duplicate email/normalized phone checks and advisory-lock protection are documented in ADR-0002. | Verify mock parity, edge cases and any authorized override policy. |
| Role assignment separation | Implemented foundation | Authorization tables/service are separate; ADR-0002 says member create/update do not assign roles. | Remove/resolve legacy role state in member form and verify no role is silently written by any member workflow. |
| Member transfers | Implemented foundation; verification pending | Transfer service, admin tab and secure transfer RPC/migration/test are recorded; approval updates branch and transfer record atomically. | Run fresh PostgreSQL 17 tests and full browser request/review/reject/cancel/history acceptance; validate source and destination scope. |
| Transfer history | Partially implemented | Transfer records and status/timestamp model exist. | Verify historical queries, immutable/auditable actor/reason data, repeated transfers and archived-member behavior. |
| Ministry relationship integration | Implemented foundation | Ministry roster uses canonical profile IDs and secure management API is recorded. | Verify transfer-time reconciliation and join-request workflow; check no legacy local roster is treated as authoritative. |
| Cell and leadership reconciliation | Implemented foundation; verification pending | Prior migration/workflow notes identify transfer-related dependent assignment handling. | Inspect exact current migration/service behavior and test preservation, deactivation/reassignment rules. |
| Attendance integration | Implemented foundation; verification pending | Attendance service and event-to-attendance workflow are recorded; event check-in creates/updates attendance records. | Dedicated attendance management UI and browser acceptance remain outstanding in prior integration notes. |
| Event registration integration | Implemented foundation; verification pending | Registration service/RPC links members through canonical `member_id`; guest registrations remain unlinked; capacity/waitlist behavior has tests. | Verify current CI and browser workflows, including check-in, cancellation and multi-branch event behavior. |
| Welfare integration | Implemented foundation; verification pending | Welfare case/campaign/contribution/assistance secure APIs are recorded. | Existing passbook/contribution UI still has legacy localStorage model and requires deliberate data mapping; end-to-end finance-linked flows remain unverified. |
| Household/family management | Not established; product scope approved | No complete household service, UI workflow, schema or acceptance evidence was established in the reviewed membership assessment. | Perform targeted repository search for household/family schema, services, screens and tests; define policy decisions before designing implementation. |
| Membership dashboard/reporting | Partially implemented | Directory counts and basic status/branch information exist. | Define and verify growth trends, registration cohorts, baptism, transfer and household reports with scoped filters. |
| Member import/export | Not established | No verified end-to-end feature evidence in the assessment. | Targeted audit required; determine whether first release needs CSV/Excel import/export and safe preview/validation. |
| Printable member profile/card | Not established | No verified feature evidence in the assessment. | Targeted audit required; agree whether a printable profile or member card is required and what fields it may expose. |
| Audit history | Partially implemented | Transfer and portal lifecycle data include status/timestamps; role/actor metadata exists in some operations. | Confirm immutable audit events for member edits, status changes, portal actions, household changes and exports. |
| Branch scoping | Implemented foundation; verification pending | Scoped member read/write authorization and transfer APIs are recorded; branch filters exist. | Re-run current disposable PostgreSQL 17 isolation tests and verify every dependent workflow uses trusted branch scope. |
| UI authorization | Implemented foundation | Permission-resolution hooks and membership UI guards exist. | Repository-wide route/component audit; UI hiding remains non-authoritative. |
| Database authorization | Implemented foundation; verification pending | RLS, scoped helper functions and permission-checked member/transfer RPCs are documented. | Inspect current grants/policies/functions against fresh baseline; execute disposable PostgreSQL security tests on the current commit. |
| Mock development support | Implemented foundation | Mock Supabase-compatible client and mock auth remain the agreed development mode. | Ensure mock operations match critical business rules and tests clearly identify where mock behavior differs from PostgreSQL. |
| Real-auth browser acceptance | Deferred / incomplete | Current app defaults to mock authentication; real auth is intentionally deferred. | Complete before production readiness; do not connect live Supabase without explicit authorization. |

## 4. Important implementation evidence

The following repository artifacts were identified in the prior source review and should be used as the starting point for the detailed implementation plan:

### Core services and UI
- `memberService.ts`
- `memberDirectoryService.ts`
- `memberProfileMapper.ts`
- `memberTransferService.ts`
- `MemberTransfersAdminTab.tsx`
- `memberProfileSyncService.ts` (legacy compatibility path; consumers should be audited)
- Member Directory / Add New Member UI in `App.tsx`

### Database and security
- `supabase/migrations/20261124014219_add_secure_member_directory_write_api.sql`
- `supabase/migrations/20261124021521_complete_secure_member_portal_lifecycle.sql`
- `supabase/migrations/20261124030904_secure_member_transfer_lifecycle.sql`
- `supabase/tests/member_transfer_lifecycle.sql`
- `docs/security/member-directory-rls-access-matrix.md`
- `docs/security/member-portal-access-lifecycle.md`

### Architecture and test records
- `docs/architecture/ADR-0001-unified-member-directory.md`
- `docs/architecture/ADR-0002-server-side-member-directory-authorization.md`
- `docs/architecture/member-directory-phase-1-inventory.md`
- `docs/membership/MEM-INT-004-implementation-map.md`
- `docs/testing/membership-workflow-acceptance.md`
- `memberService.integration.test.ts`
- `permissionResolutionService.test.ts` and transfer/authorization tests as applicable

The file list is a starting inventory, not a claim that every file was freshly re-opened and validated at the latest commit.

## 5. Known architectural and product risks

1. **Historical identity model drift:** older migrations/docs describe `profiles.id` tied to `auth.users` and a separate `members` table, while later ADRs define a person-first canonical profile. Fresh-install baseline and forward migration consistency must be tested.
2. **Legacy compatibility:** `members`, `profile_id`, synchronization services and older UI paths may remain. Do not retire them until every consumer and foreign key is accounted for.
3. **Mock/PostgreSQL mismatch:** mock CRUD may not enforce all RLS, constraints, trigger and RPC behavior. Critical business rules need equivalent mock tests and real PostgreSQL tests.
4. **Transfer dependent records:** ministry, cell, leadership and household relationships need explicit transfer policy; preserving the member ID alone does not settle branch-specific assignments.
5. **Sensitive family data:** household links, dependants and relationship details require data minimization and scoped access.
6. **Portal identity:** portal account removal must never cascade-delete the person record. Credentials must never be stored in profile metadata or local storage.
7. **Reporting leakage:** exports and reports must apply the same branch/field authorization as interactive directory reads.
8. **Unverified deployment claims:** older docs contain development-database deployment statements. They are historical evidence only; no current live database state is asserted in this assessment.

## 6. Validation required before declaring the module complete

- Unit tests for canonical member mapping, validation, lifecycle transitions, duplicates and household relationship rules.
- Service integration tests for create/edit, portal lifecycle, transfer, ministry/cell reconciliation and reporting.
- Disposable PostgreSQL 17 fresh-install replay of the canonical baseline and forward migrations.
- SQL security tests for RLS, RPC execute grants, direct-DML denial, branch/district scope, transfer authorization and atomic state transitions.
- Mock adapter parity tests for all critical workflows.
- Browser acceptance for staff registration, portal-off/portal-on, editing, status changes, portal revocation, transfer request/review, directory search/filter and household workflows.
- Regression tests for attendance, events, ministries, welfare and finance references.
- Explicit evidence that no live Supabase connection/deployment occurred as part of development validation.

## 7. Proposed implementation planning workstreams (not yet an implementation plan)

These are planning categories only; sequencing and scope should be finalized after the product owner approves the requirements and this assessment.

1. Close source inventory and canonical identity/legacy compatibility gaps.
2. Complete member directory and lifecycle behavior.
3. Complete portal-access integration with the Authentication module.
4. Complete transfer lifecycle, history and dependent-relationship policy.
5. Design and implement household/family management after product decisions.
6. Complete membership reporting, import/export and print scope as approved.
7. Complete database authorization, mock parity and integration/browser acceptance.

## 8. Decisions and confirmations required

The product owner has approved the following household model for planning:
- One active household per person at a time.
- Household members may have different home branches.
- Household identity is independent of any member's home branch; transferring a member does not automatically transfer the household.
- Household membership is optional.
- Household changes and archival must preserve history.

Remaining decisions to settle during the relevant work packages:
- Exact household fields, relationship catalogue, child/dependant representation and split/merge/dissolution policy.
- Whether import/export, member cards and printable profiles are first-release scope.
- Required/optional/sensitive member fields and duplicate-contact override policy.
- Transfer reviewer rules and the treatment of ministry, cell and leadership appointments after transfer.
- Whether districts are relevant to Membership access now or only when the church expands its branch structure.
- Final semantics and approval requirements for membership status transitions.

## 9. Recommendation

Do not rebuild the existing directory, member lifecycle or transfer foundation. First close the targeted source audit and verification gaps, resolve the open product decisions, then plan the remaining increments around existing services and database APIs. Household management should be treated as a real approved feature, not assumed to exist because family-related fields may be present on older member records.
