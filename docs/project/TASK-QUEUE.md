# SCMS Task Queue

**Canonical roadmap:** [SCMS-MASTER-PLAN.md](./SCMS-MASTER-PLAN.md)  
**Repository:** [bock12/SCMS](https://github.com/bock12/SCMS) · **Branch:** `main`  
**Application checkpoint:** `684958b6b4f6f79f27258ae61906e7e162ee6759`  
**Discovery document:** [Finance Module Discovery and Completion Plan](../finance/FINANCE-MODULE-DISCOVERY-AND-IMPLEMENTATION-PLAN.md)  
**Last updated:** 2026-12-12

> This queue controls execution order. Do not mark a module Complete without exact commit and validation evidence. Keep application-code validation separate from documentation-only commits and live Supabase state.

## Current checkpoint

Finance completion work packages FIN-COMP-001 through FIN-COMP-006 and FIN-COMP-008 are complete on application/test checkpoint `474c607bfc0c9007a6d1b4531ac13dd4b7c8e293`. FIN-COMP-007 is explicitly deferred: private attachment upload/download UI is outside the first release; the private database/storage foundation and SQL security test are retained.

- [SCMS Build Validation — run 48888672244](https://github.com/bock12/SCMS/actions/runs/48888672244): passed.
- [SCMS Finance Browser Validation — run 48888672247](https://github.com/bock12/SCMS/actions/runs/48888672247): passed.
- [SCMS Finance PostgreSQL Validation — run 48888672232](https://github.com/bock12/SCMS/actions/runs/48888672232): passed. The disposable PostgreSQL 17 job now executes the full applicable finance SQL lifecycle/security suite, including member giving and event-budget overpayment denial.

The previous FIN-MOCK-001 through FIN-VERIFY-001 sequence is superseded: canonical mock state, adapter, RPC routing, transaction UI and receipt/payment workflow are implemented. Finance first-release scope is closed with private invoice/receipt attachment UI explicitly deferred; do not imply that users can upload or download attachments until a later scoped implementation.

A separate whole-repository “Test SCMS Baseline on PostgreSQL 17” run [48888672255](https://github.com/bock12/SCMS/actions/runs/48888672255) still fails in `supabase/tests/branch_district_membership_alignment.sql`: its privilege assertion references the missing `public.create_church_branch(uuid,text,text,text,text,boolean,text,text,double precision,double precision)` signature. This is a branch/district membership test/API issue, not a Finance workflow failure. Earlier stale ministry fixture and PL/pgSQL test-harness errors were corrected; this remaining global failure stays separately tracked as SCMS-OPS-BASELINE-001.

CORE-EVT-001 has advanced with a database-owned branch geofence radius (250m default, constrained to 50–500m), a scoped radius-management RPC and branch-settings control, and server-side Haversine distance validation in the member self-check-in RPC. The RPC requires client-reported latitude/longitude and GPS accuracy (maximum 100m), checks that distance plus reported accuracy fits within the branch radius, and removes the legacy two-argument entry point/private bypass. Calendar sends the GPS evidence and displays the branch's database radius; mock behavior mirrors the SQL contract. Browser coordinates remain spoofable, so this is server-side distance validation, not trusted location attestation.

- [SCMS Build Validation — run 48911736052](https://github.com/bock12/SCMS/actions/runs/48911736052): passed at 684958b.
- [SCMS Events Browser Validation — run 48911454460](https://github.com/bock12/SCMS/actions/runs/48911454460): passed at 11e83e0 (Calendar navigation smoke test).
- [Test SCMS Baseline on PostgreSQL 17 — run 48911731738](https://github.com/bock12/SCMS/actions/runs/48911731738): geofence migration and self-check-in lifecycle/security test steps passed; the overall workflow remains blocked by the separately tracked branch_district_membership_alignment.sql failure (missing create_church_branch(uuid,text,text,text,text,boolean,text,text,double precision,double precision) signature).
- [SCMS Finance PostgreSQL Validation — run 48911600006](https://github.com/bock12/SCMS/actions/runs/48911600006): event geofence lifecycle step passed; the overall run then failed in the unrelated member-giving fixture due a duplicate test user. The event fixture has since been isolated with separate IDs; rerun [48911736018](https://github.com/bock12/SCMS/actions/runs/48911736018) is queued.
- [SCMS Events Browser Validation — run 48911736067](https://github.com/bock12/SCMS/actions/runs/48911736067) and [SCMS Finance PostgreSQL Validation — run 48911736018](https://github.com/bock12/SCMS/actions/runs/48911736018) are pending for the final isolated-fixture checkpoint.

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
| SCMS-OPS-BASELINE-001 | P1 | Resolve global PostgreSQL 17 baseline membership/branch test failures | In progress — separate from Finance | Membership/branch API and SQL test alignment | Ministry fixture `entity_type`, ministry-member columns and portal lifecycle PL/pgSQL `PERFORM` issues corrected; remaining failure is the missing `create_church_branch(...)` signature referenced by `branch_district_membership_alignment.sql` |
| CORE-EVT-001 | P2 | Complete Events & Calendar authoring and recurrence mutation contract | In progress — protected event authoring, member RSVP/cancellation and authenticated self-check-in APIs integrated; Calendar no longer writes registration rows directly; database-backed branch geofence and server-side distance checks implemented; PostgreSQL geofence lifecycle/security step passed; Calendar browser smoke test passed | Membership, role permissions, branch scope | Create/edit/cancel RPC with exact church/district/branch scope; recurrence schema and validation; mock RPC parity; remaining work: end-to-end browser GPS self-check-in coverage, stronger anti-spoofing location attestation (browser GPS remains client-reported), and broader recurrence edge cases |
| CORE-ATT-001 | P2 | Complete Attendance session and record workflows | Planned | CORE-EVT-001; membership; permissions | Protected session creation, check-in, correction, duplicate handling, audit history and browser/SQL lifecycle tests |
| CORE-MIN-001 | P2 | Complete Ministries, Departments and Cells integration | Planned | Membership; permissions; branch scope | Retire legacy roster paths; verify leadership separation; define/build cell UI and service if in product scope |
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

## Module sequencing decision

**Next module after Finance acceptance: Events & Calendar.** Attendance depends on reliable event/session identity and branch scope, so event authoring and recurrence mutations should be completed or explicitly constrained before the full attendance write workflow is implemented. Ministries/Cells and Resources follow according to the dependency graph and the master plan.

Finance acceptance is complete. CORE-EVT-001 is now in progress: protected event authoring, RSVP/cancellation and authenticated member self-check-in APIs are integrated; the self-check-in SQL lifecycle/security step passed in run 48906864866. The full baseline run still stops later at the separate branch/district membership test. Events-specific browser acceptance and trusted location verification hardening remain. SCMS-OPS-BASELINE-001 remains a separate repository-level issue and can proceed independently; it is not a Finance blocker.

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
