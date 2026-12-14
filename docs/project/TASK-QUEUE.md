# SCMS Task Queue

**Canonical roadmap:** [SCMS-MASTER-PLAN.md](./SCMS-MASTER-PLAN.md)  
**Repository:** [bock12/SCMS](https://github.com/bock12/SCMS) · **Branch:** `main`  
**Application checkpoint:** `43d3eff3eaebbd00a50fda740da724ee14c8f5d9`  
**Discovery document:** [Finance Module Discovery and Completion Plan](../finance/FINANCE-MODULE-DISCOVERY-AND-IMPLEMENTATION-PLAN.md)  
**Last updated:** 2026-12-14

> This queue controls execution order. Do not mark a module Complete without exact commit and validation evidence. Keep application-code validation separate from documentation-only commits and live Supabase state.

## Current checkpoint

Finance completion work packages FIN-COMP-001 through FIN-COMP-006 and FIN-COMP-008 are complete on application/test checkpoint `474c607bfc0c9007a6d1b4531ac13dd4b7c8e293`. FIN-COMP-007 is explicitly deferred: private attachment upload/download UI is outside the first release; the private database/storage foundation and SQL security test are retained.

- [SCMS Build Validation — run 48888672244](https://github.com/bock12/SCMS/actions/runs/48888672244): passed.
- [SCMS Finance Browser Validation — run 48888672247](https://github.com/bock12/SCMS/actions/runs/48888672247): passed.
- [SCMS Finance PostgreSQL Validation — run 48888672232](https://github.com/bock12/SCMS/actions/runs/48888672232): passed. The disposable PostgreSQL 17 job now executes the full applicable finance SQL lifecycle/security suite, including member giving and event-budget overpayment denial.

The previous FIN-MOCK-001 through FIN-VERIFY-001 sequence is superseded: canonical mock state, adapter, RPC routing, transaction UI and receipt/payment workflow are implemented. Finance first-release scope is closed with private invoice/receipt attachment UI explicitly deferred; do not imply that users can upload or download attachments until a later scoped implementation.

A separate whole-repository “Test SCMS Baseline on PostgreSQL 17” run [48888672255](https://github.com/bock12/SCMS/actions/runs/48888672255) still fails in `supabase/tests/branch_district_membership_alignment.sql`: its privilege assertion references the missing `public.create_church_branch(uuid,text,text,text,text,boolean,text,text,double precision,double precision)` signature. This is a branch/district membership test/API issue, not a Finance workflow failure. Earlier stale ministry fixture and PL/pgSQL test-harness errors were corrected; this remaining global failure stays separately tracked as SCMS-OPS-BASELINE-001.

CORE-EVT-001 now includes a short-lived rotating venue QR challenge in addition to the database-backed branch geofence. Authorized event managers can generate a QR from Calendar event details; it rotates automatically every 60 seconds and each token expires after 90 seconds. The database stores only a SHA-256 digest, binds each challenge to an event occurrence and branch, and revokes the prior challenge when a new one is issued. Member check-in requires the current QR token plus GPS coordinates and accuracy; the private geofence-only implementation is no longer directly executable by browser roles. Mock RPC behavior and regression tests cover token rotation, stale-token rejection, geofence enforcement and idempotent attendance writes. QR challenges add a short-lived venue-presence factor but do not prevent sharing a live screenshot or spoofing browser GPS; trusted location attestation remains a later hardening item.

- [SCMS Build Validation — run 48917039006](https://github.com/bock12/SCMS/actions/runs/48917039006): passed at `43d3eff`.
- [SCMS Events Browser Validation — run 48917039007](https://github.com/bock12/SCMS/actions/runs/48917039007): passed at `43d3eff`; this is the Calendar navigation smoke test, not yet a dedicated QR-scanning browser scenario.
- [SCMS Finance PostgreSQL Validation — run 48917039014](https://github.com/bock12/SCMS/actions/runs/48917039014): passed at `43d3eff`; the disposable PostgreSQL 17 event geofence + rotating QR lifecycle/security test passed.
- [SCMS Finance Browser Validation — run 48917039086](https://github.com/bock12/SCMS/actions/runs/48917039086): passed at `43d3eff`.
- [Test SCMS Baseline on PostgreSQL 17 — run 48916880663](https://github.com/bock12/SCMS/actions/runs/48916880663): event geofence migration, rotating QR migration, and event self-check-in lifecycle/security steps passed; the full workflow remains blocked later by the separately tracked `branch_district_membership_alignment.sql` failure.

CORE-EVT-001 reconciliation (`20261212000400_harden_event_self_check_in_and_recurrence.sql`, rotating QR test alignment) and **CORE-ATT-001 Attendance session/record/correction/audit workflows** (`20261212000500_complete_attendance_workflow_and_audit.sql`, `attendanceService.ts`, `AttendanceAdminTab.tsx`, `attendanceWorkflow.test.ts`, `supabase/tests/attendance_workflow_lifecycle.sql`, `browser-tests/attendance-workflow.pw.ts`) are implemented locally with unit tests and frontend compilation passing. CI execution of `.github/workflows/test-supabase-baseline-postgres.yml` (including `branch_gps_locations.sql`, `event_authoring_lifecycle.sql`, `event_member_self_check_in.sql`, and `attendance_workflow_lifecycle.sql`) and `.github/workflows/events-browser.yml` (including `events-calendar.pw.ts` and `attendance-workflow.pw.ts`) is pending repository push/workflow dispatch.

**CORE-MIN-001 Ministries, Departments and Cells integration** (`20261213000100_complete_cells_and_ministry_integration.sql`, `cellService.ts`, `CellsManagementSection.tsx`, member portal cell visibility in `App.tsx`, legacy ministry bypass cleanup, `ministryJoinRequestService.leaveMinistryTeam` via `leave_ministry_membership`, `supabaseClient.ts` mock parity, `cellWorkflow.test.ts`, `supabase/tests/cells_and_ministry_lifecycle.sql`, `browser-tests/ministries-cells.pw.ts`) is implemented locally with full `bun test` (`380/380`) passing. Disposable PostgreSQL 17 CI replay and Chromium Playwright execution remain queued on push/dispatch.

No live Supabase connection, migration, seed, production write or deployment has been performed.

## Priority queue

| ID | Priority | Task | Status | Dependencies | Acceptance / evidence |
|---|---:|---|---|---|---|
| FIN-COMP-001 | P0 | Complete Finance PostgreSQL lifecycle/security test invocation | Complete | Current finance schema and fixtures | Expanded disposable PostgreSQL 17 workflow executes all applicable finance SQL lifecycle/security tests; passed on `474c607` |
| FIN-COMP-002 | P1 | Remove duplicate/obsolete Finance local configuration paths | Complete | FIN-COMP-001 | Removed unreachable local gateway/bank/fund configuration and legacy disbursement handlers; canonical finance configuration and payment-channel APIs remain authoritative; passed on `4f029e7` and `474c607` |
| FIN-COMP-003 | P1 | Close giving and payment-channel validation parity | Complete | FIN-COMP-001 | Member submission, own-history privacy, idempotency, finance review, canonical receipt/draft journal and separate posting; scoped payment-channel SQL security test runs in CI |
| FIN-COMP-004 | P1 | Close event-budget and requisition validation parity | Complete | FIN-COMP-001 | Event-budget source linkage, approved-budget overpayment denial and posted-only actuals; requisition partial reservations, retry, rejection release, overpayment denial and posted settlement pass |
| FIN-COMP-005 | P1 | Sign off internal transfers and reconciliation | Complete | FIN-COMP-001 | Same-branch and cross-branch accounting, both approvals, atomic posting, clearing reconciliation, rejection and out-of-scope counterpart visibility pass |
| FIN-COMP-006 | P1 | Sign off finance reports and legacy-data boundary | Complete | FIN-COMP-001 | Posted-only reports, base-currency separation, trial balance, consolidation/elimination, scoped exports and legacy archive exclusion are covered by service/UI tests |
| FIN-COMP-007 | P2 | Decide Finance attachment UI scope | Deferred — excluded from first release | Product scope decision recorded 2026-12-11 | Private invoice/receipt upload and download UI deferred; retain private database/storage foundation and SQL security coverage; no user-facing attachment capability is claimed |
| FIN-COMP-008 | P1 | Final Finance module acceptance and handoff | Complete | FIN-COMP-001–006 complete; FIN-COMP-007 explicitly deferred | Acceptance matrix passed on application/test checkpoint `474c607`; Build, Finance Browser and Finance PostgreSQL workflows passed; attachment UI and live services remain explicit deferrals |
| WEB-CMS-002 | P1 | Audit public website reads, RPCs, RLS/grants and privacy boundaries | Static repository audit complete — fixes queued | WEB-CMS-001 | `docs/project/WEBSITE-PUBLIC-DATA-ACCESS-SECURITY-AUDIT.md` at `fa9327d`; identified anonymous full-row reads for events/streams, ministry directory access mismatch, and pastoral/news/abuse-control follow-ups; no live DB verification |
| WEB-CMS-001 | P2 | Establish Full Church Digital Platform public website architecture and delivery backlog | Architecture baseline documented — implementation not started | CMS foundation; canonical branch, ministry, event, broadcast, giving and communications workflows | `docs/project/WEBSITE-CMS-ARCHITECTURE-AND-IMPLEMENTATION-PLAN.md` at `6d650dd`; next: map public reads/RPCs to RLS, grants, publication predicates and abuse controls; no live Supabase changes |
| SCMS-OPS-BASELINE-001 | P1 | Resolve global PostgreSQL 17 baseline membership/branch test failures | In progress — workflow ordering updated (`20261206000100` & `branch_gps_locations.sql` wired chronologically); pending CI verification | Membership/branch API and SQL test alignment | Chronological migration & SQL test steps updated in `.github/workflows/test-supabase-baseline-postgres.yml`; verify remaining `branch_district_membership_alignment.sql` assertion in CI |
| CORE-EVT-001 | P2 | Complete Events & Calendar authoring and recurrence mutation contract | Implemented — reconciled hardening migration `20261212000400` and rotating QR browser/unit/SQL parity; CI replay pending for reconciled suite | Membership, role permissions, branch scope | Protected authoring, RSVP/cancellation, geofence, rotating QR challenge (`20261212000300`), and `20261212000400` hardening; local `bun test` passes (`17/17` in `branchEventMinistryEnhancements.test.ts`); pending CI browser/PostgreSQL replay and stronger anti-sharing/location attestation |
| CORE-ATT-001 | P2 | Complete Attendance session and record workflows | Implemented — validation pending CI | CORE-EVT-001; membership; permissions | `20261212000500_complete_attendance_workflow_and_audit.sql`, `attendanceService.ts`, mock RPC parity, `AttendanceAdminTab.tsx`, `attendanceWorkflow.test.ts` (passing locally), `supabase/tests/attendance_workflow_lifecycle.sql` & `browser-tests/attendance-workflow.pw.ts` (wired into CI workflows; awaiting CI replay) |
| CORE-MIN-001 | P2 | Complete Ministries, Departments and Cells integration | Implemented — validation pending CI | Membership; permissions; branch scope | `20261213000100_complete_cells_and_ministry_integration.sql`, `cellService.ts`, `CellsManagementSection.tsx`, `App.tsx` member portal cell view, `leave_ministry_membership`, legacy bypass cleanup, `cellWorkflow.test.ts` (passing locally), `cells_and_ministry_lifecycle.sql` & `ministries-cells.pw.ts` (wired into CI; awaiting CI replay) |
| CORE-RES-001 | P2 | Complete protected resource authoring/reservation workflow | Planned | Identity/permissions; branch scope | Protected resource writes, reservation integrity, visibility semantics and browser/SQL tests |
| CORE-SUR-001 | P2 | Align survey client with atomic database submission | Planned | Identity; events | One atomic submission contract; remove direct response/answer DML fallback; test eligibility and validation |
| CORE-WEL-001 | P2 | Migrate remaining welfare local-storage workflows | Planned | Finance; membership; privacy rules | Protected contribution/dues/campaign APIs, scoped access and audit behavior |
| CORE-COMM-001 | P2 | Implement protected notification publishing | Planned | Identity/permissions; audience rules | Trusted publisher, scoped recipients, retry/idempotency and recipient-only read state |
| STREAM-REV-001 | P2 | Complete live broadcast server/provider review | Planned | Platform security; explicit provider scope | Review privileged operations, tokens/webhooks, secrets, recordings and runtime boundaries; no deployment claims |
| CORE-REPORT-001 | P2 | Establish whole-product dashboard/report source-of-truth inventory | Planned | Canonical module integrations | Metric source, scope, currency/date rules and reconciliation documented; remove local/demo-derived totals |
| BRANCH-API-001 | P3 | Define protected branch and church-settings writes | Planned | Identity/permissions | Preserve one-church/main-branch invariants; secure branch-scoped mutations |
| BIBLE-001 | P3 | Define Bible School product requirements and MVP | Planned | Product-owner requirements | Agree roles, learner journeys, course/class scope, attendance, content, assessment and reporting before implementation |
| BRANCH-001 | P3 | Activate multi-branch capability within one church | Deferred | Core modules; BRANCH-API-001; CORE-REPORT-001 | Branch isolation, scoped administration, inter-branch workflows and consolidated reporting pass |
| PROD-001 | P4 | Pre-production authentication and security readiness | Deferred | Prior phases; explicit authorization | Real auth, secrets, secure DB access, backup/recovery, observability and security review; no live connection/deployment without approval |

## Website and CMS workstream

**WEB-CMS-001** architecture baseline is documented for Option B (Full Church Digital Platform). **WEB-CMS-002** static public-data/security audit is complete at `fa9327d`; it identified narrow-projection fixes for anonymous Events and Streams reads, a missing anonymous Ministries directory contract, and additional branch/district, pastoral privacy, newsletter consent and abuse-control verification. Next implementation: WEB-CMS-003A, revoke anonymous direct Streams table reads and rely on the existing safe broadcast RPC, with disposable PostgreSQL privilege tests. The audit is static repository evidence only; hosted database state has not been queried.

## Module sequencing decision

**Next module after Finance acceptance: Events & Calendar.** Attendance depends on reliable event/session identity and branch scope, so event authoring and recurrence mutations should be completed or explicitly constrained before the full attendance write workflow is implemented. Ministries/Cells and Resources follow according to the dependency graph and the master plan.

Finance acceptance remains complete. CORE-EVT-001 is in progress: protected event authoring, RSVP/cancellation, authenticated member self-check-in, database-backed geofence enforcement and rotating venue QR challenges are integrated. Build, Events Browser, Finance Browser and Finance PostgreSQL validations passed on `43d3eff`; the PostgreSQL lifecycle test covers challenge rotation/revocation and geofence enforcement. The full PostgreSQL baseline still stops later at the separate branch/district membership test. A dedicated QR UI/browser acceptance scenario and stronger anti-sharing/location attestation remain. SCMS-OPS-BASELINE-001 remains a separate repository-level issue and can proceed independently.

## Completion and update protocol

For each work package:
1. Fetch the latest plan and task queue from `main`.
2. Inspect the current source, service, mock RPC, SQL, RLS/grants, UI and tests before changing code.
3. Make one small coherent commit directly on `main`.
4. Run the relevant unit tests and build; run browser tests for UI changes and disposable PostgreSQL tests for SQL changes.
5. Verify workflow conclusions against the exact application commit.
6. Update the relevant module plan, this queue and the master plan with commit SHA, changed files, workflow IDs/results, residual gaps and next task.
7. Never infer live Supabase state from CI or repository code.

## Historical status note

The old FIN-MOCK-001 through FIN-VERIFY-001 tasks described the early receipt/payment implementation sequence. They are superseded by the current implementation and must not be reopened unless a reproducible regression is found. Historical FIN-INT-001 through FIN-INT-004 documents remain useful design and implementation records; the current Finance completion plan is the authoritative closeout checklist.
