# SCMS Task Queue

**Canonical roadmap:** [SCMS-MASTER-PLAN.md](./SCMS-MASTER-PLAN.md)  
**Repository:** [bock12/SCMS](https://github.com/bock12/SCMS) · **Branch:** `main`  
**Application checkpoint:** `3f1f16cad95c214e82af1090751e5ee233e8f911`  
**Discovery document:** [Finance Module Discovery and Completion Plan](../finance/FINANCE-MODULE-DISCOVERY-AND-IMPLEMENTATION-PLAN.md)  
**Last updated:** 2026-12-05

> This queue controls execution order. Do not mark a module Complete without exact commit and validation evidence. Keep application-code validation separate from documentation-only commits and live Supabase state.

## Current checkpoint

Finance core implementation is present and the exact application checkpoint `3f1f16c` has all three dedicated workflows green:

- [SCMS Build Validation — run 47540052078](https://github.com/bock12/SCMS/actions/runs/47540052078): passed.
- [SCMS Finance Browser Validation — run 47540052107](https://github.com/bock12/SCMS/actions/runs/47540052107): passed.
- [SCMS Finance PostgreSQL Validation — run 47540052227](https://github.com/bock12/SCMS/actions/runs/47540052227): passed.

Finance is **not yet Complete**. The detailed remaining work is FIN-COMP-001 through FIN-COMP-008 in the Finance discovery plan. The previous FIN-MOCK-001 through FIN-VERIFY-001 sequence is superseded: canonical mock state, adapter, RPC routing, transaction UI and baseline receipt/payment workflow are now implemented.

A separate whole-repository “Test SCMS Baseline on PostgreSQL 17” run [47539398152](https://github.com/bock12/SCMS/actions/runs/47539398152) failed in `supabase/tests/member-directory-write-api.sql:867`: a membership fixture inserts a ministry without its required `entity_type`. This is not a Finance PostgreSQL workflow failure. Track and fix it independently.

No live Supabase connection, migration, seed, production write or deployment has been performed.

## Priority queue

| ID | Priority | Task | Status | Dependencies | Acceptance / evidence |
|---|---:|---|---|---|---|
| FIN-COMP-001 | P0 | Complete Finance PostgreSQL lifecycle/security test invocation | Ready | Current finance schema and fixtures | Run all applicable event-budget, requisition, document-listing, attachment and payment-channel SQL tests on disposable PostgreSQL 17; exact commit green |
| FIN-COMP-002 | P1 | Remove duplicate/obsolete Finance local configuration paths | Planned | FIN-COMP-001 | Audit rendered controls/consumers; canonical finance configuration and payment-channel APIs remain authoritative; no misleading local-only write path |
| FIN-COMP-003 | P1 | Close giving and payment-channel validation parity | Planned | FIN-COMP-001 | Member submission → verification → canonical receipt/journal → posting; scoped channel configuration and secret isolation tested |
| FIN-COMP-004 | P1 | Close event-budget and requisition validation parity | Planned | FIN-COMP-001 | Approval, source-linked payment, partial reservations, idempotency, rejection release, overpayment denial and posted-only actuals tested |
| FIN-COMP-005 | P1 | Sign off internal transfers and reconciliation | Planned | FIN-COMP-001 | Same-branch/cross-branch scope, both approvals, atomic posting, clearing balances and rejection paths pass |
| FIN-COMP-006 | P1 | Sign off finance reports and legacy-data boundary | Planned | FIN-COMP-001 | Posted-only reports, currency/scope rules, exports and legacy exclusion are verified |
| FIN-COMP-007 | P2 | Decide Finance attachment UI scope | Planned | Product scope decision | Implement secure UI if required; otherwise document explicit deferral |
| FIN-COMP-008 | P1 | Final Finance module acceptance and handoff | Blocked by FIN-COMP-001–007 | All mandatory Finance work packages | Full Bun/build/browser/PostgreSQL matrix passes on one exact application commit; module docs and residual deferrals reconciled |
| SCMS-OPS-BASELINE-001 | P1 | Fix membership fixture failure in global PostgreSQL 17 baseline workflow | Ready | None | Supply required ministry `entity_type` in `member-directory-write-api.sql` fixture; rerun exact baseline workflow successfully |
| CORE-EVT-001 | P2 | Complete Events & Calendar authoring and recurrence mutation contract | Planned — next module after Finance | Membership, role permissions, branch scope | Protected create/edit/cancel/recurrence contract; deterministic registration/attendance linkage; negative authorization tests and browser acceptance |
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

Do not start the next module's implementation while FIN-COMP-001 through FIN-COMP-008 are still being treated as Finance blockers. The independent membership baseline fixture issue can proceed in parallel because it is not a Finance code change.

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
