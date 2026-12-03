# SCMS Task Queue

**Canonical roadmap:** [SCMS-MASTER-PLAN.md](./SCMS-MASTER-PLAN.md)  
**Repository:** [bock12/SCMS](https://github.com/bock12/SCMS) · **Branch:** `main`  
**Last updated:** 2026-12-03  
**Application checkpoint:** `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588`  
**Plan commits:** master plan `a1c1fe288bb5d6e780c812b0a7b9e3b94c776141`; initial queue `ba038f843ede9cac6b5e76397760e0c1fa49da0f`

> Keep this queue current after every completed task. Never mark a task Complete without recording the exact commit and required validation evidence.

## Current checkpoint

The latest application commit before the plan-document commits is `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588` (`fix(db): define recording updated-at trigger helper`, 2026-12-03 13:57 UTC). CI was checked for this exact SHA:

- Build Validation — **success**, run [47121182988](https://github.com/bock12/SCMS/actions/runs/47121182988).
- Finance Browser Validation — **success**, run [47121183072](https://github.com/bock12/SCMS/actions/runs/47121183072).
- Finance PostgreSQL Validation — **failure**, run [47121182856](https://github.com/bock12/SCMS/actions/runs/47121182856). The failing job reached “Apply forward migrations after the recovered baseline” and failed there; finance lifecycle/transfer/isolation assertions were skipped. The exact SQL error still needs log inspection.
- Full PostgreSQL 17 fresh-install/baseline workflow — no run for this SHA was present in the inspected push-event workflow list; verify whether it was skipped by path filters or needs a manual dispatch.

The user-provided continuation checkpoint, “Implement transaction creation”, states that the mock finance database still contains legacy finance demo records and lacks canonical finance transaction state. Preserve the safe implementation sequence: isolated canonical mock state → deterministic adapter → lifecycle tests → RPC wiring → receipt/payment UI integration. Do not bridge canonical workflows to legacy records.

## Priority queue

| ID | Priority | Task | Status | Dependencies | Acceptance / evidence |
|---|---:|---|---|---|---|
| SCMS-OPS-001 | P0 | Resolve and verify database migration CI after recording-trigger fix | In Progress | None | Inspect failure logs for run 47121182856; fix root cause; verify Finance PostgreSQL and full PostgreSQL 17 fresh-install baseline on exact current main. Existing Build and Finance Browser runs passed on app SHA a6cc2da. |
| FIN-MOCK-001 | P1 | Add isolated canonical mock finance state | Pending | SCMS-OPS-001 | Mock persistence for financial documents, accounts, periods, journals, journal lines and approval workflows; keep legacy demo records separate; deterministic initialization/reset; no false success. |
| FIN-MOCK-002 | P1 | Implement deterministic finance transaction adapter | Pending | FIN-MOCK-001 | Validate active church profile, branch scope, `manage_finances` permission, account/currency/period configuration and approval requirements; enforce balanced journal entries, idempotency, approval/rejection and posting protection. Fail closed on missing configuration. |
| FIN-MOCK-003 | P1 | Add mock finance lifecycle and security tests | Pending | FIN-MOCK-002 | Cover successful receipt/payment, invalid/missing configuration, unauthorized user, branch mismatch, approval/rejection, balanced entries, duplicate retries, posting guards and persistence. |
| FIN-MOCK-004 | P1 | Wire canonical adapter into mock `supabase.rpc` | Pending | FIN-MOCK-003 | Supported finance RPCs delegate to canonical adapter; unknown/unsupported RPCs continue to fail closed; no legacy record translation. |
| FIN-UI-001 | P1 | Integrate receipt/payment interface with canonical mock workflow | Pending | FIN-MOCK-004 | UI reflects submitted/approved/rejected/posted states from canonical data; no success toast or receipt/payment record unless backend operation succeeds. |
| FIN-VERIFY-001 | P1 | Validate finance transaction workflow end to end | Pending | FIN-UI-001 | Relevant unit/integration tests, build, browser smoke and disposable PostgreSQL 17 lifecycle/security tests pass; document mock/database parity gaps. |
| STREAM-REV-001 | P2 | Review live broadcast implementation and provider boundaries | Pending | SCMS-OPS-001 | Review management, stage authorization, prayer requests, reliability/recordings, secrets/configuration, failure paths and test coverage. No deployment claims. |
| CORE-INT-001 | P2 | Reconcile remaining core module integration and authorization coverage | Pending | Finance verification; module audit | Audit membership, roles/permissions, ministries, attendance, events, resources, surveys and dashboard against canonical services and database enforcement; create small child tasks for gaps. |
| BRANCH-001 | P3 | Plan and implement multiple branches within one church | Deferred | Core module integration complete | Branch data model, scoped roles, transfers and consolidated reporting with isolation tests. |
| PROD-001 | P4 | Pre-production authentication and security readiness | Deferred | User authorization and prior phases | Real authentication, secrets, production DB access, backup/recovery, observability and security review. No live connection/deployment without explicit approval. |

## Current task detail: SCMS-OPS-001

**Objective:** Resolve the Finance PostgreSQL workflow failure and establish a clean migration baseline before proceeding with mock transaction implementation.

**Known application commit:** `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588`.

**Required checks:**
- [x] Confirm latest application commit at the time of inspection.
- [x] Build Validation succeeds on that SHA — run 47121182988.
- [x] Finance Browser Validation succeeds on that SHA — run 47121183072.
- [ ] Inspect logs for Finance PostgreSQL run 47121182856 and identify the exact forward-migration failure.
- [ ] Fix the root cause on `main`.
- [ ] Finance PostgreSQL Validation succeeds on the exact fixed SHA.
- [ ] Full PostgreSQL 17 fresh-install/baseline validation succeeds on the exact fixed SHA (or document why its workflow is not triggered and run it through the supported path).
- [ ] Re-check build and browser workflows for the fixed SHA if the fix can affect application behavior.

**Completion record:** In Progress. Do not start FIN-MOCK-001 until the migration validation gate is resolved.

## Completion log

| Date (UTC) | Task ID | Result | Commit | Validation |
|---|---|---|---|---|
| 2026-12-03 | PLAN-001 | Canonical master plan and task queue established | `a1c1fe288bb5d6e780c812b0a7b9e3b94c776141` (master plan); `ba038f843ede9cac6b5e76397760e0c1fa49da0f` (initial queue) | Documentation/governance change only; no application tests implied. |
| 2026-12-03 | SCMS-OPS-001 | Baseline CI inspection performed; two workflows pass and Finance PostgreSQL fails during forward migration replay | Application SHA inspected: `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588` | Build run 47121182988 success; Finance Browser run 47121183072 success; Finance PostgreSQL run 47121182856 failure; full baseline run not found in inspected push-event runs. Root-cause investigation remains open. |

## Update protocol

After every task:
1. Update its status and completion record in this queue.
2. Update the master plan change log and phase/task status if ordering or scope changed.
3. Record commit SHA, changed files and exact CI/test evidence (include run IDs and links).
4. Note unresolved risks and the next unblocked task.
5. Commit both plan updates to `main` before starting the next task.

Do not overwrite a newer queue state from an older chat. Always fetch the latest files from `main` before editing.
