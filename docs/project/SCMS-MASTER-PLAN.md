# SCMS Master Plan

**Repository:** [bock12/SCMS](https://github.com/bock12/SCMS)  
**Governing branch:** `main`  
**Plan status:** Active — verified product roadmap  
**Assessment baseline:** `474c607bfc0c9007a6d1b4531ac13dd4b7c8e293`  
**Application checkpoint:** `474c607bfc0c9007a6d1b4531ac13dd4b7c8e293`  
**Review date:** 2026-12-20

> This plan covers the entire SCMS product, including implemented, partially implemented and not-yet-started modules. The [task queue](./TASK-QUEUE.md) controls execution order. Module plans define the scope and acceptance criteria for each area.

## 1. Product purpose and scope

SCMS is a church management system for **one church**, initially operating one branch, with a design that can support additional branches belonging to that same church. It is not a generic multi-tenant SaaS platform.

The product scope is organized into these domains:

- Church people and membership directory, optional portal access, member lifecycle and transfers.
- Authentication identity, role assignments, permissions, church/district/branch scope and audit governance.
- Ministries, departments, ministry rosters, leadership appointments and cells.
- Attendance and event/calendar operations.
- Finance and accounting: chart of accounts, accounts, funds, periods, receipts, payments, journals, approvals, budgets, requisitions, transfers, reconciliation and reporting.
- Giving and payment channels.
- Church welfare, cases, assistance, campaigns, contributions, quotas and passbooks.
- Church resources and reservations.
- Event surveys and feedback.
- Communications, notifications and prayer workflows.
- Live broadcasting, chat, stage participation, recordings and operational reliability.
- Branch/district governance and church settings.
- Dashboards and reports.
- Bible School (planned; requirements and implementation are not yet present in the inspected codebase).
- Development platform, integrations and pre-production operations.

A screen, TypeScript service, database table, migration or passing build is not by itself proof that a complete user workflow exists. Module status below distinguishes implementation presence from integration, security and runtime validation.

## 2. Governing product and development decisions

1. One church is the ownership boundary. Do not add a generic organization/tenant hierarchy.
2. Start with one main branch; keep the model branch-ready. Activating additional branches is a later release gate.
3. Keep mock authentication and the mock Supabase-compatible client as the default development experience, including convenient demo login/user switching.
4. A separately configured Supabase integration client may exist for controlled development/testing, but **do not connect to, migrate, seed or deploy to live Supabase without explicit authorization**.
5. Real authentication, production secrets, final production database access and deployment remain pre-production gates.
6. Work directly on `main`; no feature branches or pull requests unless requested.
7. Make small coherent changes and validate the exact commit. Distinguish unit tests, build, browser/runtime, disposable PostgreSQL and live-service verification.
8. Sensitive mutations require trusted database/RPC/server enforcement. Frontend visibility and mock CRUD are not security boundaries.
9. Keep legacy demo/local data isolated from canonical records. Never translate legacy records into canonical posted finance/member state without explicit reconciliation rules.

## 3. Architecture and data ownership principles

### 3.1 Canonical identity
- One canonical church-person record exists regardless of portal access.
- Authentication identity is an optional link to that person.
- Membership lifecycle and portal-account lifecycle remain separate.
- Ministry, attendance, event, welfare and giving references use canonical person IDs.
- Role assignment is separate from ministry leadership appointment.

### 3.2 Authorization
- Effective permissions derive from active role assignments and role-permission mappings.
- Assignments carry church, district or branch scope and lifecycle/expiry.
- Sensitive writes use permission-checked RPCs or trusted server operations and narrowly scoped RLS.
- Do not grant broad table DML to make screens work.
- Audit records must be emitted by trusted operations, not merely displayed in the UI.

### 3.3 Finance integrity
- Canonical financial documents, approvals, journals, journal lines and ledger balances share one lifecycle.
- Posted journals are balanced and immutable; corrections use approved reversals.
- Approval policy/band gaps fail closed.
- Idempotency, account/currency/period validity, branch ownership and separation of duties are mandatory.
- Legacy `financial_records` and browser demo data are not canonical accounting entries.

### 3.4 Development/runtime boundary
- Mock database and mock auth are development/demo tools only.
- Online Supabase client remains opt-in and separate from mock sessions.
- The fresh-install SQL baseline is documented as inactive/not approved for deployment.
- Never claim production readiness from build or disposable PostgreSQL evidence alone.

## 4. Verified module inventory at the assessment baseline

| Module | Current assessment | Main known gap / next gate |
|---|---|---|
| Membership directory | Implemented canonical-person foundation; church/district/branch scoping aligned with role assignments (`20261218000500`, PG 17 test passed) | Complete browser acceptance and remaining consumer/legacy-path audit |
| Member transfers | Database lifecycle and scope tests exist | Verify all UI flows and both-side authorization on current application |
| Identity and roles | Role governance hardening (`20261218000300` at `2b69ee3`, all 6 workflows green), `communications_officer` & `welfare_officer` enablement (`20261218000400`), and consolidated district permission helper (`20261218000500`) verified on PG 17 CI | Finish remaining legacy role-read/write audit; keep production auth deferred |
| Ministries and departments | Implemented — validation pending (CI PostgreSQL & Playwright replay queued) | Legacy roster bypasses retired; history-preserving `leave_ministry_membership` RPC wired; awaiting CI Playwright & PostgreSQL replay |
| Cells | Implemented — validation pending (CI PostgreSQL & Playwright replay queued) | `20261213000100`, `cellService.ts`, `CellsManagementSection.tsx`, member portal cell card, unit/SQL/browser tests built; awaiting CI replay |
| Attendance | Implemented — validation pending (CI PostgreSQL & Playwright replay queued) | `20261212000500`, `attendanceService.ts`, mock parity, `AttendanceAdminTab.tsx`, unit/SQL/browser tests built; awaiting CI PostgreSQL 17 & Chromium replay |
| Events and calendar | Calendar, recurrence helpers, registration and budget integration exist | General event authoring mutation contract and complete browser flow need review |
| Finance and accounting | Complete for the first-release single-church/initial-branch scope: canonical setup, receipts/payments, approvals, journals/posting, reports, event budgets, requisitions, transfers/reconciliation, giving and scoped payment channels; FIN-COMP-001–008 closed | Private invoice/receipt attachment UI deferred; private database/storage foundation and SQL security test retained. No live Supabase validation or deployment is claimed |
| Giving and payment channels | Member submission, finance review and scoped channel configuration exist | Verify full submission-to-posted-ledger lifecycle; no live provider operation claimed |
| Welfare | CORE-WEL-001 passed on PostgreSQL 17 CI (`20261220000200`); `browser-tests/welfare-passbook.pw.ts` added & wired into `events-browser.yml` (awaiting Chromium CI replay) | Keep `manage_welfare` out of `ADMIN_CONSOLE_PERMISSION_KEYS`; audit leader department non-welfare ledgers separately if migrated |
| Resources | Implemented — validation pending CI; `20261220000300` adds `save_church_resource`, `delete_church_resource`, `facility_resources`, and row-locked `resource_reservations`; unit/mock tests pass locally | Await PostgreSQL 17 CI replay (`resources_and_reservations_lifecycle.sql`) and add optional Playwright resource reservation scenario |
| Surveys | Implemented — validation pending CI; `20261220000400` adds `save_event_survey`, `delete_draft_event_survey`, removes direct DML fallback, aligns `submit_event_survey_response`; unit/mock tests pass locally | Await PostgreSQL 17 CI replay (`event_surveys_atomic_submission.sql`) |
| Communications/prayer | Implemented — validation pending CI; `20261220000500` adds idempotent scoped `publish_notification`, `mark_notification_read`, `mark_all_notifications_read`, and `notifications_recipient_read` on top of `20261218000400` and `20261220000100`; unit/mock tests pass locally | Await PostgreSQL 17 CI replay (`notification_publishing_lifecycle.sql`); prayer retention & external SMS/email providers remain separate decisions |
| Live broadcasting | Broad UI, SQL, Edge Function and test foundation exists | Provider deployment/runtime and privileged stream-admin operations need verification |
| Branch governance/settings | Branch/district model, UI and scope tests exist | Secure branch/settings mutation contract and additional-branch activation deferred |
| Dashboards/reporting | Overview and finance metrics/report services exist | Full report catalogue and canonical data-source audit not complete |
| Bible School | Planned; no route/service/schema/test found in inspected tree | Product requirements and MVP scope must be defined |
| Platform/operations | Mock development platform and CI workflows exist; PostgreSQL 17 baseline green on `2b69ee3` and follow-up governance/scoping checks passed | Production readiness remains deferred; no live Supabase connection or deployment |

This is a source-backed repository inventory, not a declaration that every workflow was exercised in a browser or that the live database matches repository migrations.

## 5. Module implementation plans

Each major area has its own plan under [docs/project/modules](./modules/):

- [Membership Directory and Transfers](./modules/MEMBERSHIP-DIRECTORY.md)
- [Identity, Roles and Permissions](./modules/IDENTITY-ROLES-PERMISSIONS.md)
- [Ministries, Departments and Cells](./modules/MINISTRIES-DEPARTMENTS-CELLS.md)
- [Attendance](./modules/ATTENDANCE.md)
- [Events and Calendar](./modules/EVENTS-CALENDAR.md)
- [Finance and Accounting](./modules/FINANCE-ACCOUNTING.md)
- [Giving and Payment Channels](./modules/GIVING-PAYMENTS.md)
- [Church Welfare](./modules/WELFARE.md)
- [Church Resources](./modules/RESOURCES.md)
- [Surveys and Feedback](./modules/SURVEYS-FEEDBACK.md)
- [Communications, Prayer and Notifications](./modules/COMMUNICATIONS-PRAYER-NOTIFICATIONS.md)
- [Live Broadcasting](./modules/LIVE-BROADCAST.md)
- [Branch Governance and Church Settings](./modules/BRANCH-GOVERNANCE-SETTINGS.md)
- [Dashboards and Reporting](./modules/DASHBOARD-REPORTING.md)
- [Bible School](./modules/BIBLE-SCHOOL.md)
- [Platform, Authentication and Operations](./modules/PLATFORM-AND-OPERATIONS.md)

Module plans are living documents. Update the relevant plan when a module's scope, implementation status, dependency or acceptance criteria changes.

## 6. Roadmap phases and dependencies

### Phase 0 — Governance and development foundation
- Maintain the master plan, module plans and task queue.
- Preserve the single-church, branch-ready model and mock development environment.
- Keep builds, tests, migration replay and fixtures reproducible.
- **Gate:** exact-main commit and CI state are known; no accidental live-service dependency.

### Phase 1 — Core identity and church operations
- Complete canonical membership and transfer workflows.
- Complete role/permission resolution and protected mutations.
- Integrate ministries, departments, leadership and cells.
- Complete event/calendar and attendance workflows.
- Complete resources and surveys.
- Reconcile notification, prayer and member-portal flows.
- **Gate:** core workflows use canonical identities and secure service contracts; negative scope/authorization tests pass.

### Phase 2 — Finance and stewardship
- Resolve migration replay CI.
- Complete canonical mock receipt/payment transaction creation and adapter.
- Integrate approvals, posting, journal/ledger, transfers and reconciliation.
- Align giving, budgets, requisitions, event payments and welfare financial linkage.
- Complete finance reports and browser/PostgreSQL parity.
- **Gate:** canonical lifecycle is end-to-end; no legacy write path claims canonical success; PostgreSQL 17 lifecycle/security tests pass.

### Phase 3 — Welfare, resources and communications completion
- Move remaining sensitive localStorage workflows to protected services.
- Complete welfare contribution/passbook integration, resource authoring, survey contract alignment and notification publishing.
- **Gate:** privacy, retention, scope and audit behavior are enforced and tested.

### Phase 4 — Live broadcast and operational integrations
- Complete privileged stream operations and provider boundaries.
- Verify stage authorization, chat/prayer, recordings, reliability and failure recovery.
- Perform explicit staging/runtime checks if and when provider deployment is authorized.
- **Gate:** actual provider operation is verified separately from source/configuration tests.

### Phase 5 — Reporting and multi-branch readiness
- Complete canonical dashboards and report catalogue.
- Validate branch isolation and cross-branch workflows.
- Activate additional branches within the same church only after branch-level authorization and consolidated reporting are tested.
- **Gate:** no cross-branch leakage; consolidated reports reconcile to branch records.

### Phase 6 — Bible School product discovery and implementation
- Define roles, learner journeys, class/course scope, enrolment, attendance, learning materials and reporting.
- Approve MVP and acceptance criteria before implementation.
- **Gate:** requirements and data ownership are agreed; avoid assuming a full LMS.

### Phase 7 — Pre-production readiness
- Obtain explicit authorization for real authentication and live-service work.
- Review secrets, database access, RLS, Edge Functions, storage, backups, observability, incident response and recovery.
- Run security/privacy review and deployment rehearsal.
- **Gate:** explicit production approval. Completing earlier phases does not imply permission to deploy.

### Critical dependency graph
- Membership identity → roles/permissions, ministries, attendance, events, giving, welfare and surveys.
- Roles/permissions + branch scope → every protected staff mutation.
- Events → attendance, registrations, event budgets, resources and surveys.
- Finance core → giving verification, requisition payments, event payments, welfare financial links and financial reports.
- Branch governance → branch-scoped membership, finance, attendance, events and consolidated reporting.
- Provider/server secrets → operational live broadcast and payment integrations.

## 7. Release milestones

| Milestone | Exit condition |
|---|---|
| M0 — Reliable development baseline | Build/test workflows stable; PostgreSQL migration replay gate resolved; mock environment preserved |
| M1 — Core church operations | Membership, governance, ministries, attendance, events, resources and surveys integrated with secure mutation contracts |
| M2 — Financial operations | Receipts/payments, approvals, journals, transfers, reconciliation, giving and finance reports validated end to end |
| M3 — Integrated church system | Welfare, notifications, prayer, member portal and dashboards consume canonical module data |
| M4 — Broadcast verified | Provider/staging operation and failure recovery verified, if provider deployment is approved |
| M5 — Multi-branch ready | Branch isolation, scoped workflows and consolidated reporting pass |
| M6 — Bible School MVP | Product scope approved and agreed MVP accepted |
| M7 — Production ready | Real auth, secrets, security, backups, observability and explicit deployment approval completed |

## 8. Definition of done

A task is Complete only when:
- Scope, dependencies and acceptance criteria are explicit.
- The agreed product architecture and data ownership are preserved.
- Sensitive actions are enforced at a trusted boundary.
- Success, failure, duplicate, unauthorized and out-of-scope cases are tested.
- Relevant unit/integration tests and build pass.
- Browser/runtime checks are performed where UI behavior is affected.
- Disposable PostgreSQL 17 replay and security tests pass where database behavior is affected.
- Live Supabase state is not inferred from repository tests.
- Exact commit, changed files, workflow IDs/results and residual risks are recorded.
- The relevant module plan, master plan and task queue are updated.

## 9. Status vocabulary

- **Not started:** No implementation located.
- **Planned / discovery required:** Product scope is not yet baselined.
- **Partial:** Some UI, service or schema exists, but a complete workflow is not verified.
- **Implemented — integration pending:** Core implementation exists, but required integration remains.
- **Implemented — validation pending:** Code exists/committed but required validation has not passed.
- **Blocked:** A prerequisite or decision prevents safe progress.
- **Complete:** Acceptance criteria and required validation pass with evidence.
- **Deferred:** Intentionally scheduled for a later phase.

## 10. How to resume from any chat

When the user says “Continue SCMS from the master plan”, “Show the SCMS task queue” or “Proceed”:
1. Fetch this plan, the task queue and relevant module plans from `main`.
2. Verify current `main` SHA and recent commits.
3. Verify CI for the exact application commit; identify documentation-only commits separately.
4. Resume the highest-priority unblocked task.
5. Make a small coherent change, validate it and update all affected plans before continuing.

The repository documents are the source of truth; do not rely on a stale chat summary.

## 11. Change log

| Date (UTC) | Update |
|---|---|
| 2026-12-03 | Replaced the initial phase-only outline with a source-backed whole-product inventory, dependency roadmap, release milestones and linked module plans. Assessment baseline: `b4658e56e13ef0621891b9e28d04d188c923f1fb`; roadmap commit: `4ded2bf3da81cc7aa8742dffeb5a7b982bb26761`. |
| 2026-12-05 | Finance discovery and handoff plan established from current `main` source, workflows, services, migrations and tests; corrected stale Finance module status and refreshed task queue. Finance first-release workflows are implemented and accepted; private attachment UI is explicitly deferred. Latest application checkpoint `3f1f16cad95c214e82af1090751e5ee233e8f911` passed Build run 47540052078, Finance Browser run 47540052107 and Finance PostgreSQL run 47540052227. Separate global PostgreSQL baseline failure on run 47539398152 is a membership test-fixture defect (`member-directory-write-api.sql:867`, missing ministry `entity_type`). No live Supabase operation. |
| 2026-12-11 | Finance first-release acceptance closed on application/test checkpoint `474c607bfc0c9007a6d1b4531ac13dd4b7c8e293`. FIN-COMP-007 attachment upload/download UI explicitly deferred; FIN-COMP-008 accepted. Dedicated Build run 48888672244, Finance Browser run 48888672247 and Finance PostgreSQL run 48888672232 passed. Next module: CORE-EVT-001 Events & Calendar. Documentation closeout only; no live Supabase operation or deployment. |
| 2026-12-12 | CORE-EVT-001: added database-owned branch geofence enforcement and a rotating venue QR challenge. Authorized event managers generate 90-second QR tokens (automatically rotated every 60 seconds); only SHA-256 digests are stored, previous tokens are revoked, and member self-check-in requires the current token plus server-validated GPS evidence. Mock parity and PostgreSQL lifecycle/security tests pass. Build run 48917039006, Events Browser run 48917039007, Finance Browser run 48917039086 and Finance PostgreSQL run 48917039014 passed on `43d3eff3eaebbd00a50fda740da724ee14c8f5d9`. The full PostgreSQL baseline still fails later in the separate branch/district membership test; event migration and lifecycle/security steps passed. Dedicated QR UI browser acceptance and stronger anti-sharing/location attestation remain. No live Supabase connection or deployment. |
| 2026-12-12 | CORE-EVT-001 reconciliation (`20261212000400_harden_event_self_check_in_and_recurrence.sql`) & CORE-ATT-001 Attendance workflow (`20261212000500_complete_attendance_workflow_and_audit.sql`, `attendanceService.ts`, mock RPC parity, `AttendanceAdminTab.tsx`, `attendanceWorkflow.test.ts`, `supabase/tests/attendance_workflow_lifecycle.sql`, `browser-tests/attendance-workflow.pw.ts`) implemented. Chronological migration ordering (including `20261206000100_branch_gps_locations.sql`) updated in `.github/workflows/test-supabase-baseline-postgres.yml` and `.github/workflows/events-browser.yml`. Local `bun test` and app build pass; PostgreSQL 17 and Chromium Playwright CI validations await push/dispatch. No live Supabase connection or deployment. |
| 2026-12-12 | CORE-MIN-001 Ministries, Departments & Cells (`20261213000100_complete_cells_and_ministry_integration.sql`, `cellService.ts`, `CellsManagementSection.tsx`, member portal cell card in `App.tsx`, legacy bypass removal, `leave_ministry_membership`, `supabaseClient.ts` mock parity, `cellWorkflow.test.ts`, `supabase/tests/cells_and_ministry_lifecycle.sql`, `browser-tests/ministries-cells.pw.ts`) implemented and wired into `.github/workflows/test-supabase-baseline-postgres.yml` and `.github/workflows/events-browser.yml`. Local `bun test` (`380/380`) and frontend build pass; CI PostgreSQL 17 and Chromium Playwright validations await push/dispatch. No live Supabase connection or deployment. |
| 2026-12-14 | WEB-CMS-003A Anonymous public Streams boundary hardening (`20261214000100_revoke_anon_direct_streams_read.sql`, `liveBroadcastService.ts` fail-closed RPC-only `listPublicMediaBroadcasts`, `supabaseClient.ts` mock anon denial, `publicMediaCentre.test.ts`, `supabase/tests/public_media_anon_boundary.sql`, `.github/workflows/test-supabase-baseline-postgres.yml` with duplicate `CORE-MIN-001` steps cleaned). Local `bun test` (`381/381`) and frontend build pass; CI PostgreSQL 17 replay awaits push/dispatch. Next: `WEB-CMS-003B` (narrow public event projection RPC). No live Supabase connection or deployment. |
| 2026-12-14 | WEB-CMS-003B Anonymous public Events boundary hardening (`20261214000200_public_website_events_rpc_boundary.sql`, `listPublicWebsiteEvents` fail-closed RPC helper in `eventManagementService.ts`, `PublicChurchWebsite.tsx` RPC consumption, `supabaseClient.ts` mock parity/anon denial, `publicEventsBoundary.test.ts`, `supabase/tests/public_website_events_boundary.sql`, `.github/workflows/test-supabase-baseline-postgres.yml`). Local `bun test` (`385/385`) and frontend build pass; CI PostgreSQL 17 replay awaits push/dispatch. Next: `WEB-CMS-003C` (narrow public ministry directory RPC). No live Supabase connection or deployment. |
| 2026-12-15 | WEB-CMS-003D Anonymous public Districts & Branches boundary hardening (`20261214000400_public_website_locations_rpc_boundary.sql`, `publicLocationsService.ts` fail-closed `listPublicWebsiteDistricts` / `listPublicWebsiteBranches`, `PublicChurchWebsite.tsx` RPC consumption, `supabaseClient.ts` mock parity, `publicLocationsBoundary.test.ts`, `supabase/tests/public_website_locations_boundary.sql`, `.github/workflows/test-supabase-baseline-postgres.yml`) following `WEB-CMS-003C` (`public_website_ministries_boundary`). Confirmed `public.districts` and `public.church_branches` remain `authenticated`-only (`districts_authorized_read`, `branches_authorized_read`); new `SECURITY DEFINER` RPCs omit internal fields (`code`, `geofence_radius_meters`, `status`, timestamps) and sanitize media URLs. Local `bun test` (`393/393`) and frontend build pass; CI PostgreSQL 17 replay awaits push/dispatch. Next: `WEB-CMS-004` (pastoral inquiry privacy, news consent/unsubscribe lifecycle, abuse controls). No live Supabase connection or deployment. |
| 2026-12-15 | WEB-CMS-004 Public website privacy, consent & abuse controls (`20261215000100_public_privacy_and_abuse_controls.sql`, `types.ts`, `contactInquiryService.ts`, `publicNewsService.ts`, `publicGivingService.ts`, `eventRegistrationService.ts`, `AdminDashboard.tsx`, `ContactInquiriesAdminTab.tsx`, `PublicChurchWebsite.tsx`, `index.css`, `supabaseClient.ts`, unit tests including `webPrivacyAbuseControls.test.ts`, `supabase/tests/public_website_privacy_and_abuse_controls.sql`, `.github/workflows/test-supabase-baseline-postgres.yml`). Enforces pastoral-confidential isolation for `prayer` / `pastoral_care` enquiries, explicit news consent + SHA-256 hashed single-use unsubscribe + non-enumerating email unsubscribe, opt-in (`false` default) public giving recognition, and DB-backed rate limits, view cooldowns, and payload-checked idempotency. CI PostgreSQL 17 replay awaits push/dispatch. Next: `WEB-CMS-005` (anonymous visitor browser Playwright suite). No live Supabase connection or deployment. |
| 2026-12-17 | WEB-CMS-005 Public website anonymous visitor browser acceptance (`browser-tests/public-website.pw.ts`, `.github/workflows/public-website-browser.yml`, plus removal of the deleted `browser-tests/playwright-input-smoke.pw.ts` reference in `.github/workflows/events-browser.yml`). Adds 7 isolated Playwright scenarios covering desktop/mobile public route navigation, `/portal` redirect boundary, active-only locations/branch detail/ministries directories, events RSVP and duplicate protection, public media isolation and replay modal, contact validation/privacy notice/confidentiality tiers, news filtering/view cooldown/explicit consent/non-enumerating email and single-use token unsubscribe, and giving opt-in recognition/tabs/FAQs. Local headless Chromium Playwright run passed (`7/7`) against mock-mode Vite dev server alongside `bun test` (`396/396`) and frontend build; CI workflow replay awaits push/dispatch. No live Supabase connection or deployment. |
| 2026-12-17 | SCMS-OPS-BASELINE-001 Global PostgreSQL 17 baseline workflow and SQL test fixes (`.github/workflows/test-supabase-baseline-postgres.yml`, `supabase/tests/member-portal-lifecycle.sql`, `supabase/tests/public_website_locations_boundary.sql`, `supabase/tests/public_website_privacy_and_abuse_controls.sql`, `supabase/tests/live_broadcasting_phase1_foundation.sql`, `supabase/tests/live_broadcasting_event_linking.sql`). Confirmed `20261206000100_branch_gps_locations.sql` already satisfies the original `branch_district_membership_alignment.sql` signature check, wired missing `20261205000300_mem_05_directory_branch_isolation.sql` (providing `private.is_super_admin()` and MEM-05 branch isolation) plus 8 missing applied migration paths in `on.push.paths`, aligned the converted branch pastor fixture's `branch_id` in `member-portal-lifecycle.sql`, seeded an active branch `member` role assignment in `public_website_locations_boundary.sql`, fixed invalid positional `DEFAULT`, `v_rows_check:` block-label syntax, and the overly broad `raise_exception` rate-limit catch in `public_website_privacy_and_abuse_controls.sql`, added `RESET ROLE;` before `SET LOCAL ROLE anon;` in `live_broadcasting_phase1_foundation.sql`, and aligned `live_broadcasting_event_linking.sql` to the 15-argument `save_church_stream` signature from `20261209000300_stream_chat_prayer_toggles.sql` while asserting both legacy 11- and 13-argument overloads are dropped. Local static SQL/YAML verification, `bun test`, and frontend build pass; real PostgreSQL 17 CI replay awaits push/dispatch (`psql` is unavailable locally). No live Supabase connection or deployment. |
| 2026-12-20 | Refreshed plan/queue with PostgreSQL 17 CI-verified work from 2026-12-18 to 2026-12-20: role governance hardening (`20261218000300` at `2b69ee3`, all 6 GH Actions workflows passed), `communications_officer` & `welfare_officer` enablement (`20261218000400`, notification manager read RLS + hardened `save_notification` / `delete_draft_notification` RPCs + `welfare_officer` `view_members`), member directory scope alignment & consolidated district helper (`20261218000500`, `districts` test fixture corrected and PG 17 test passed), and contact-inquiry district-scope fix (`20261220000100`, switched `actor_can_view_contact_inquiry` & `update_public_contact_inquiry` to `private.has_district_permission`; PG 17 test passed). External run IDs for the later manual pushes are not recorded here; live Supabase remains untouched. |
| 2026-12-20 | CORE-WEL-001 Passed on PostgreSQL 17 CI (dedicated Playwright browser tests remaining): migrated department/ministry welfare campaigns and passbook contributions from browser `localStorage` and name-based fallback matching onto protected, audited `SECURITY DEFINER` RPCs (`manage_department_welfare_campaign`, `record_department_welfare_contribution`) extending `public.welfare_campaigns` and `public.welfare_passbook_entries` with `scope_type = 'ministry'` and nullable `ministry_id` (`20261220000200_migrate_department_welfare_to_protected_apis.sql`). Wired prerequisite `20261130120000_general_church_welfare_and_passbooks.sql` into `.github/workflows/test-supabase-baseline-postgres.yml`, fixed archived profile fixture constraints in `supabase/tests/department_welfare_protected_apis.sql`, aligned `welfarePassbook.test.ts` mock fixture, and broke mutual RLS recursion between `welfare_campaigns` and `welfare_campaign_branch_quotas` via `private.has_welfare_campaign_scope_permission`. Fresh-install baseline artifacts rebuilt and PostgreSQL 17 CI replay confirmed passed (external run ID not recorded here). No live Supabase connection or deployment. |
| 2026-12-20 | Implemented CORE-RES-001 (`20261220000300_protected_resources_and_reservations.sql`, `churchResourceService.ts`, `resourceService.ts`, `ResourcesAdminTab.tsx`, `MemberResourcesPage.tsx`, `resourceWorkflow.test.ts`, `supabase/tests/resources_and_reservations_lifecycle.sql`), CORE-SUR-001 (`20261220000400_harden_atomic_event_survey_submission.sql`, `eventSurveyService.ts`, `memberEventSurveyService.ts`, `eventSurveyEligibility.ts`, `EventSurveysAdminTab.tsx`, `AdminDashboard.tsx`, `eventSurveyAtomic.test.ts`, updated `resourcesSurveysMockIntegration.test.ts`, `supabase/tests/event_surveys_atomic_submission.sql`), CORE-COMM-001 (`20261220000500_protected_notification_publishing.sql`, `notificationsAdminService.ts`, `NotificationsAdminTab.tsx`, `notificationPublishing.test.ts`, `supabase/tests/notification_publishing_lifecycle.sql`), and CORE-WEL-001 browser acceptance (`browser-tests/welfare-passbook.pw.ts` wired into `.github/workflows/events-browser.yml`). Rebuilt fresh-install baseline (`121` migrations, `175` RPCs), verified Supabase connectivity contract, and passed `bun test` (`443/443`) + Vite build locally; PostgreSQL 17 and Chromium Playwright CI workflows await push/dispatch. No live Supabase connection or deployment. |
