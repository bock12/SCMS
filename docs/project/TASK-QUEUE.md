# SCMS Task Queue

**Canonical roadmap:** [SCMS-MASTER-PLAN.md](./SCMS-MASTER-PLAN.md)  
**Repository:** [bock12/SCMS](https://github.com/bock12/SCMS) · **Branch:** `main`  
**Assessment baseline:** `b4658e56e13ef0621891b9e28d04d188c923f1fb`  
**Application checkpoint:** `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588`  
**Last updated:** 2026-12-03

> This queue is the execution source of truth. Update it and the master/module plans at every task completion. Do not mark a task Complete without exact commit and validation evidence.

## Current checkpoint

The latest application commit before the plan-document commits is `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588`. The current `main` assessment baseline is `b4658e56e13ef0621891b9e28d04d188c923f1fb`, which includes the plan-document checkpoint.

CI evidence on application SHA `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588`:
- Build Validation — **success**, run [47121182988](https://github.com/bock12/SCMS/actions/runs/47121182988).
- Finance Browser Validation — **success**, run [47121183072](https://github.com/bock12/SCMS/actions/runs/47121183072).
- Finance PostgreSQL Validation — **failure**, run [47121182856](https://github.com/bock12/SCMS/actions/runs/47121182856). The same failure was reproduced on roadmap commit `4ded2bf3da81cc7aa8742dffeb5a7b982bb26761`, run [47179168388](https://github.com/bock12/SCMS/actions/runs/47179168388). Logs identify `supabase/migrations/20261203000100_live_broadcast_reliability_and_history.sql:134`: `syntax error at or near "$"` while creating `private.set_stream_recording_updated_at()`. The function body opens with `as # SCMS Task Queue

**Canonical roadmap:** [SCMS-MASTER-PLAN.md](./SCMS-MASTER-PLAN.md)  
**Repository:** [bock12/SCMS](https://github.com/bock12/SCMS) · **Branch:** `main`  
**Assessment baseline:** `b4658e56e13ef0621891b9e28d04d188c923f1fb`  
**Application checkpoint:** `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588`  
**Last updated:** 2026-12-03

> This queue is the execution source of truth. Update it and the master/module plans at every task completion. Do not mark a task Complete without exact commit and validation evidence.

## Current checkpoint

The latest application commit before the plan-document commits is `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588`. The current `main` assessment baseline is `b4658e56e13ef0621891b9e28d04d188c923f1fb`, which includes the plan-document checkpoint.

CI evidence on application SHA `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588`:
- Build Validation — **success**, run [47121182988](https://github.com/bock12/SCMS/actions/runs/47121182988).
- Finance Browser Validation — **success**, run [47121183072](https://github.com/bock12/SCMS/actions/runs/47121183072).
 rather than a valid dollar-quote delimiter (`$` or `$tag# SCMS Task Queue

**Canonical roadmap:** [SCMS-MASTER-PLAN.md](./SCMS-MASTER-PLAN.md)  
**Repository:** [bock12/SCMS](https://github.com/bock12/SCMS) · **Branch:** `main`  
**Assessment baseline:** `b4658e56e13ef0621891b9e28d04d188c923f1fb`  
**Application checkpoint:** `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588`  
**Last updated:** 2026-12-03

> This queue is the execution source of truth. Update it and the master/module plans at every task completion. Do not mark a task Complete without exact commit and validation evidence.

## Current checkpoint

The latest application commit before the plan-document commits is `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588`. The current `main` assessment baseline is `b4658e56e13ef0621891b9e28d04d188c923f1fb`, which includes the plan-document checkpoint.

CI evidence on application SHA `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588`:
- Build Validation — **success**, run [47121182988](https://github.com/bock12/SCMS/actions/runs/47121182988).
- Finance Browser Validation — **success**, run [47121183072](https://github.com/bock12/SCMS/actions/runs/47121183072).
). Baseline generation, canonical baseline replay and the explicit auth-linking migration all passed before this failure. Finance lifecycle/transfer/isolation assertions were skipped; the separate operational-balance RPC job passed on run 47179168388.
- On roadmap commit `4ded2bf3da81cc7aa8742dffeb5a7b982bb26761`, Build Validation passed in run [47179167849](https://github.com/bock12/SCMS/actions/runs/47179167849); Finance Browser Validation run [47179167863](https://github.com/bock12/SCMS/actions/runs/47179167863) was still running at the time of this update.
- Full PostgreSQL 17 fresh-install/baseline workflow — no push-event run for this SHA was present in the inspected workflow list; determine whether path filters or manual dispatch explain this.

The user-provided “Implement transaction creation” checkpoint states that the mock finance database still contains legacy finance demo records and lacks canonical finance transaction state. Preserve this order: isolated canonical mock state → deterministic adapter → lifecycle tests → RPC wiring → receipt/payment UI integration. Never bridge legacy records into canonical transaction state.

## Priority queue

| ID | Priority | Task | Status | Dependencies | Acceptance / evidence |
|---|---:|---|---|---|---|
| SCMS-OPS-001 | P0 | Resolve Finance PostgreSQL migration CI failure | In Progress | None | Inspect run 47121182856 logs; identify and fix the exact forward-migration failure; verify Finance PostgreSQL and full PostgreSQL 17 baseline on the exact fixed application SHA. |
| FIN-MOCK-001 | P1 | Add isolated canonical mock finance state | Pending | SCMS-OPS-001 | Persist canonical documents, accounts, periods, journals, lines and approvals separately from legacy demo records; deterministic initialization/reset. |
| FIN-MOCK-002 | P1 | Implement deterministic finance transaction adapter | Pending | FIN-MOCK-001 | Match SQL semantics for scope, permissions, accounts, currencies, periods, approvals, balanced journals, idempotency and posting guards; fail closed on missing configuration. |
| FIN-MOCK-003 | P1 | Add mock finance lifecycle/security tests | Pending | FIN-MOCK-002 | Cover receipt/payment success, invalid configuration, unauthorized actors, branch mismatch, approval/rejection, balanced entries, retries, persistence and posting protection. |
| FIN-MOCK-004 | P1 | Wire canonical adapter into mock RPC routing | Pending | FIN-MOCK-003 | Supported RPCs delegate to canonical adapter; unsupported RPCs fail closed; no legacy record translation. |
| FIN-UI-001 | P1 | Integrate receipt/payment UI with canonical workflow | Pending | FIN-MOCK-004 | UI reflects backend document/approval/posting state; no false success state. |
| FIN-VERIFY-001 | P1 | Validate finance transaction workflow end to end | Pending | FIN-UI-001 | Tests, build, browser smoke and disposable PostgreSQL 17 lifecycle/security tests pass; document parity gaps. |
| CORE-ATT-001 | P2 | Define protected attendance session and record mutations | Pending | Identity/permissions; event scope | Map UI to service; add scoped write RPCs and positive/negative lifecycle tests. |
| CORE-EVT-001 | P2 | Complete event authoring and recurrence mutation contract | Pending | Identity/permissions; branch scope | Replace unprotected/mock-only writes with protected operations; validate recurrence and cancellation. |
| CORE-RES-001 | P2 | Complete protected resource authoring/reservation workflow | Pending | Identity/permissions; branch scope | Add scoped write contract; settle members-only visibility and reservation integrity. |
| CORE-SUR-001 | P2 | Align survey client with atomic database submission | Pending | Identity; events | Use one atomic contract; remove direct response/answer DML fallback; test eligibility and validation. |
| CORE-WEL-001 | P2 | Migrate remaining welfare local-storage workflows | Pending | Finance; membership; privacy rules | Replace local contributions/dues/campaign writes with protected APIs and audit behavior. |
| CORE-COMM-001 | P2 | Implement protected notification publishing | Pending | Identity/permissions; audience rules | Trusted publisher, scoped recipients, retry/idempotency and recipient-only read state. |
| CORE-CELL-001 | P2 | Define and implement cell management | Pending | Membership; ministries; branch scope | Confirm product workflow; add UI/service and lifecycle tests if retained in product scope. |
| STREAM-REV-001 | P2 | Complete live broadcast server/provider review | Pending | SCMS-OPS-001 | Verify privileged stream-admin operations, token/webhook security, secrets, recording lifecycle and runtime boundaries. No deployment claims. |
| CORE-REPORT-001 | P2 | Establish dashboard/report source-of-truth inventory | Pending | Canonical module integrations | Document metric sources, scope, currency/date rules and reconciliation; remove local/demo-derived totals. |
| BRANCH-API-001 | P3 | Define protected branch and church-settings writes | Pending | Identity/permissions | Add scoped mutation contract and one-church/main-branch invariants; keep extra-branch activation deferred. |
| BIBLE-001 | P3 | Define Bible School product requirements and MVP | Pending | Product-owner requirements | Agree roles, learner journeys, course/class scope, attendance, content, assessment and reporting before implementation. |
| BRANCH-001 | P3 | Activate multi-branch capability within one church | Deferred | Core modules; BRANCH-API-001; CORE-REPORT-001 | Branch isolation, scoped administration, inter-branch workflows and consolidated reporting pass. |
| PROD-001 | P4 | Pre-production authentication and security readiness | Deferred | Prior phases; explicit authorization | Real auth, secrets, secure DB access, backup/recovery, observability and security review. No live connection/deployment without approval. |

## Active task detail — SCMS-OPS-001

**Objective:** Resolve the Finance PostgreSQL workflow failure and establish a reliable migration validation gate before mock finance transaction work continues.

**Application SHA under failure:** `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588`.

Required checks:
- [x] Confirm application commit and current documentation/main checkpoint.
- [x] Build Validation passes on application SHA — run 47121182988.
- [x] Finance Browser Validation passes on application SHA — run 47121183072.
- [x] Inspect logs for Finance PostgreSQL runs 47121182856 and 47179168388. Exact failure: invalid dollar-quote opener `as # SCMS Task Queue

**Canonical roadmap:** [SCMS-MASTER-PLAN.md](./SCMS-MASTER-PLAN.md)  
**Repository:** [bock12/SCMS](https://github.com/bock12/SCMS) · **Branch:** `main`  
**Assessment baseline:** `b4658e56e13ef0621891b9e28d04d188c923f1fb`  
**Application checkpoint:** `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588`  
**Last updated:** 2026-12-03

> This queue is the execution source of truth. Update it and the master/module plans at every task completion. Do not mark a task Complete without exact commit and validation evidence.

## Current checkpoint

The latest application commit before the plan-document commits is `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588`. The current `main` assessment baseline is `b4658e56e13ef0621891b9e28d04d188c923f1fb`, which includes the plan-document checkpoint.

CI evidence on application SHA `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588`:
- Build Validation — **success**, run [47121182988](https://github.com/bock12/SCMS/actions/runs/47121182988).
- Finance Browser Validation — **success**, run [47121183072](https://github.com/bock12/SCMS/actions/runs/47121183072).
- Finance PostgreSQL Validation — **failure**, run [47121182856](https://github.com/bock12/SCMS/actions/runs/47121182856). The same failure was reproduced on roadmap commit `4ded2bf3da81cc7aa8742dffeb5a7b982bb26761`, run [47179168388](https://github.com/bock12/SCMS/actions/runs/47179168388). Logs identify `supabase/migrations/20261203000100_live_broadcast_reliability_and_history.sql:134`: `syntax error at or near "$"` while creating `private.set_stream_recording_updated_at()`. The function body opens with `as # SCMS Task Queue

**Canonical roadmap:** [SCMS-MASTER-PLAN.md](./SCMS-MASTER-PLAN.md)  
**Repository:** [bock12/SCMS](https://github.com/bock12/SCMS) · **Branch:** `main`  
**Assessment baseline:** `b4658e56e13ef0621891b9e28d04d188c923f1fb`  
**Application checkpoint:** `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588`  
**Last updated:** 2026-12-03

> This queue is the execution source of truth. Update it and the master/module plans at every task completion. Do not mark a task Complete without exact commit and validation evidence.

## Current checkpoint

The latest application commit before the plan-document commits is `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588`. The current `main` assessment baseline is `b4658e56e13ef0621891b9e28d04d188c923f1fb`, which includes the plan-document checkpoint.

CI evidence on application SHA `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588`:
- Build Validation — **success**, run [47121182988](https://github.com/bock12/SCMS/actions/runs/47121182988).
- Finance Browser Validation — **success**, run [47121183072](https://github.com/bock12/SCMS/actions/runs/47121183072).
 rather than a valid dollar-quote delimiter (`$` or `$tag# SCMS Task Queue

**Canonical roadmap:** [SCMS-MASTER-PLAN.md](./SCMS-MASTER-PLAN.md)  
**Repository:** [bock12/SCMS](https://github.com/bock12/SCMS) · **Branch:** `main`  
**Assessment baseline:** `b4658e56e13ef0621891b9e28d04d188c923f1fb`  
**Application checkpoint:** `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588`  
**Last updated:** 2026-12-03

> This queue is the execution source of truth. Update it and the master/module plans at every task completion. Do not mark a task Complete without exact commit and validation evidence.

## Current checkpoint

The latest application commit before the plan-document commits is `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588`. The current `main` assessment baseline is `b4658e56e13ef0621891b9e28d04d188c923f1fb`, which includes the plan-document checkpoint.

CI evidence on application SHA `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588`:
- Build Validation — **success**, run [47121182988](https://github.com/bock12/SCMS/actions/runs/47121182988).
- Finance Browser Validation — **success**, run [47121183072](https://github.com/bock12/SCMS/actions/runs/47121183072).
). Baseline generation, canonical baseline replay and the explicit auth-linking migration all passed before this failure. Finance lifecycle/transfer/isolation assertions were skipped; the separate operational-balance RPC job passed on run 47179168388.
- On roadmap commit `4ded2bf3da81cc7aa8742dffeb5a7b982bb26761`, Build Validation passed in run [47179167849](https://github.com/bock12/SCMS/actions/runs/47179167849); Finance Browser Validation run [47179167863](https://github.com/bock12/SCMS/actions/runs/47179167863) was still running at the time of this update.
- Full PostgreSQL 17 fresh-install/baseline workflow — no push-event run for this SHA was present in the inspected workflow list; determine whether path filters or manual dispatch explain this.

The user-provided “Implement transaction creation” checkpoint states that the mock finance database still contains legacy finance demo records and lacks canonical finance transaction state. Preserve this order: isolated canonical mock state → deterministic adapter → lifecycle tests → RPC wiring → receipt/payment UI integration. Never bridge legacy records into canonical transaction state.

## Priority queue

| ID | Priority | Task | Status | Dependencies | Acceptance / evidence |
|---|---:|---|---|---|---|
| SCMS-OPS-001 | P0 | Resolve Finance PostgreSQL migration CI failure | In Progress | None | Inspect run 47121182856 logs; identify and fix the exact forward-migration failure; verify Finance PostgreSQL and full PostgreSQL 17 baseline on the exact fixed application SHA. |
| FIN-MOCK-001 | P1 | Add isolated canonical mock finance state | Pending | SCMS-OPS-001 | Persist canonical documents, accounts, periods, journals, lines and approvals separately from legacy demo records; deterministic initialization/reset. |
| FIN-MOCK-002 | P1 | Implement deterministic finance transaction adapter | Pending | FIN-MOCK-001 | Match SQL semantics for scope, permissions, accounts, currencies, periods, approvals, balanced journals, idempotency and posting guards; fail closed on missing configuration. |
| FIN-MOCK-003 | P1 | Add mock finance lifecycle/security tests | Pending | FIN-MOCK-002 | Cover receipt/payment success, invalid configuration, unauthorized actors, branch mismatch, approval/rejection, balanced entries, retries, persistence and posting protection. |
| FIN-MOCK-004 | P1 | Wire canonical adapter into mock RPC routing | Pending | FIN-MOCK-003 | Supported RPCs delegate to canonical adapter; unsupported RPCs fail closed; no legacy record translation. |
| FIN-UI-001 | P1 | Integrate receipt/payment UI with canonical workflow | Pending | FIN-MOCK-004 | UI reflects backend document/approval/posting state; no false success state. |
| FIN-VERIFY-001 | P1 | Validate finance transaction workflow end to end | Pending | FIN-UI-001 | Tests, build, browser smoke and disposable PostgreSQL 17 lifecycle/security tests pass; document parity gaps. |
| CORE-ATT-001 | P2 | Define protected attendance session and record mutations | Pending | Identity/permissions; event scope | Map UI to service; add scoped write RPCs and positive/negative lifecycle tests. |
| CORE-EVT-001 | P2 | Complete event authoring and recurrence mutation contract | Pending | Identity/permissions; branch scope | Replace unprotected/mock-only writes with protected operations; validate recurrence and cancellation. |
| CORE-RES-001 | P2 | Complete protected resource authoring/reservation workflow | Pending | Identity/permissions; branch scope | Add scoped write contract; settle members-only visibility and reservation integrity. |
| CORE-SUR-001 | P2 | Align survey client with atomic database submission | Pending | Identity; events | Use one atomic contract; remove direct response/answer DML fallback; test eligibility and validation. |
| CORE-WEL-001 | P2 | Migrate remaining welfare local-storage workflows | Pending | Finance; membership; privacy rules | Replace local contributions/dues/campaign writes with protected APIs and audit behavior. |
| CORE-COMM-001 | P2 | Implement protected notification publishing | Pending | Identity/permissions; audience rules | Trusted publisher, scoped recipients, retry/idempotency and recipient-only read state. |
| CORE-CELL-001 | P2 | Define and implement cell management | Pending | Membership; ministries; branch scope | Confirm product workflow; add UI/service and lifecycle tests if retained in product scope. |
| STREAM-REV-001 | P2 | Complete live broadcast server/provider review | Pending | SCMS-OPS-001 | Verify privileged stream-admin operations, token/webhook security, secrets, recording lifecycle and runtime boundaries. No deployment claims. |
| CORE-REPORT-001 | P2 | Establish dashboard/report source-of-truth inventory | Pending | Canonical module integrations | Document metric sources, scope, currency/date rules and reconciliation; remove local/demo-derived totals. |
| BRANCH-API-001 | P3 | Define protected branch and church-settings writes | Pending | Identity/permissions | Add scoped mutation contract and one-church/main-branch invariants; keep extra-branch activation deferred. |
| BIBLE-001 | P3 | Define Bible School product requirements and MVP | Pending | Product-owner requirements | Agree roles, learner journeys, course/class scope, attendance, content, assessment and reporting before implementation. |
| BRANCH-001 | P3 | Activate multi-branch capability within one church | Deferred | Core modules; BRANCH-API-001; CORE-REPORT-001 | Branch isolation, scoped administration, inter-branch workflows and consolidated reporting pass. |
| PROD-001 | P4 | Pre-production authentication and security readiness | Deferred | Prior phases; explicit authorization | Real auth, secrets, secure DB access, backup/recovery, observability and security review. No live connection/deployment without approval. |

## Active task detail — SCMS-OPS-001

**Objective:** Resolve the Finance PostgreSQL workflow failure and establish a reliable migration validation gate before mock finance transaction work continues.

**Application SHA under failure:** `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588`.

Required checks:
- [x] Confirm application commit and current documentation/main checkpoint.
- [x] Build Validation passes on application SHA — run 47121182988.
- [x] Finance Browser Validation passes on application SHA — run 47121183072.
 in `20261203000100_live_broadcast_reliability_and_history.sql` at line 134 while defining `private.set_stream_recording_updated_at()`.
- [ ] Fix root cause on `main` in a small coherent commit.
- [ ] Finance PostgreSQL Validation succeeds on the fixed application SHA.
- [ ] Full PostgreSQL 17 fresh-install/baseline validation succeeds on the fixed SHA, or document and invoke the supported workflow trigger.
- [ ] Re-run build/browser checks on the fixed SHA if affected.
- [ ] Update this queue and master plan with exact commit and run evidence.

**Gate:** FIN-MOCK-001 must not begin until SCMS-OPS-001 is resolved.

## Module audit status

The first source-backed module inventory and per-module acceptance plans are now recorded in `docs/project/modules/`. This is a codebase/documentation assessment, not browser validation or a live database audit. The highest-priority gaps are reflected as child tasks above.

## Completion log

| Date (UTC) | Task ID | Result | Commit | Validation |
|---|---|---|---|---|
| 2026-12-03 | PLAN-001 | Initial master plan and task queue established | `a1c1fe288bb5d6e780c812b0a7b9e3b94c776141`; `ba038f843ede9cac6b5e76397760e0c1fa49da0f` | Documentation-only; no application tests implied. |
| 2026-12-03 | SCMS-OPS-001 | CI inspection found Build and Finance Browser pass; Finance PostgreSQL fails during forward migration replay | Application SHA `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588` | Runs 47121182988 success, 47121183072 success, 47121182856 failure. Root-cause investigation remains open. |
| 2026-12-03 | PLAN-002 | Reviewed whole SCMS codebase inventory and established 16 module plans; expanded product roadmap, dependencies and release gates | `4ded2bf3da81cc7aa8742dffeb5a7b982bb26761` | Documentation/code inventory only. Build Validation passed on run 47179167849; Finance PostgreSQL reproduced the known dollar-quote failure on run 47179168388; Finance Browser run 47179167863 was still running at update time. No application code, live Supabase or deployment changes. |

## Update protocol

After each task:
1. Update task status, dependencies and completion evidence here.
2. Update the relevant module plan.
3. Update the master plan's status, phase or change log.
4. Record exact commit SHA, changed files, workflow IDs and validation outcomes.
5. Record residual risks and the next eligible task.
6. Commit plan updates before beginning the next task.

Always fetch the latest documents from `main` before editing. Never overwrite a newer queue with a stale chat copy.
