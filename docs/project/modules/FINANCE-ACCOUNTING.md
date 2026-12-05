# Module Plan — Finance and Accounting

**Assessment baseline:** `3f1f16cad95c214e82af1090751e5ee233e8f911`  
**Status:** Core workflows implemented; final completion and handoff gate open.  
**Current detailed plan:** [Finance Module Discovery, Completion Plan and Handoff Gate](../../finance/FINANCE-MODULE-DISCOVERY-AND-IMPLEMENTATION-PLAN.md)

## Purpose

Provide auditable double-entry accounting for receipts, payments, journals, approvals, budgets, requisitions, financial accounts, funds, internal transfers, reconciliation and reporting.

## Current discovery conclusion

Finance is substantially integrated. Canonical receipt/payment creation, mock RPC integration, approvals, journal posting, source-linked event-budget/requisition payments, transfers, reconciliation and giving browser workflows are implemented. The current work is not a restart of transaction creation. It is a focused completion exercise covering validation parity, configuration source-of-truth cleanup, remaining security/scope cases, reporting acceptance and documentation.

## Implemented capabilities

- Canonical finance configuration APIs for currencies/base currency, chart accounts, financial accounts, funds, years/periods and approval policies.
- Scoped finance scope discovery and configuration/resource APIs.
- Canonical receipt/payment document creation with balanced draft journals, idempotency and approval policy evaluation.
- Approval decisions, rejection, distinct approvers and submitter separation.
- Controlled journal posting, posting guards, immutable posted journals and reversal routines.
- Canonical ledger, posted account balances, trial-balance/report projections and export/print paths.
- Event-budget submission/approval and source-linked canonical payments.
- Department requisition submission/approval and source-linked partial payments with reservations, rejection release and posted-only paid totals.
- Same-branch and cross-branch internal transfers with approval and atomic posting.
- Transfer reconciliation and operational balance reporting.
- Member giving submission, finance review and verification into a canonical receipt/draft journal followed by separate posting.
- Isolated canonical mock finance state and mock RPC adapter, separate from legacy FinancialRecord demo state.
- Finance browser acceptance, Bun tests and a dedicated disposable PostgreSQL finance workflow.

## Current validation checkpoint

Application commit: `3f1f16cad95c214e82af1090751e5ee233e8f911`.

| Workflow | Run | Result |
|---|---:|---|
| Build Validation | [47540052078](https://github.com/bock12/SCMS/actions/runs/47540052078) | Passed |
| Finance Browser Validation | [47540052107](https://github.com/bock12/SCMS/actions/runs/47540052107) | Passed |
| Finance PostgreSQL Validation | [47540052227](https://github.com/bock12/SCMS/actions/runs/47540052227) | Passed |

These are CI checks against mock browser state and disposable databases. They do not establish live Supabase state.

## Remaining work packages

1. **FIN-COMP-001 — SQL validation completeness (P0):** extend `.github/workflows/finance-postgres-validation.yml` to execute the existing event-budget, requisition, document-listing, attachment and payment-channel SQL lifecycle/security tests that it currently omits. Respect test fixture dependencies and order.
2. **FIN-COMP-002 — Configuration source of truth (P1):** audit the remaining `GivingConfig` localStorage state and gateway/bank/fund handlers in `FinanceOfficerWorkspace.tsx`; confirm rendered reachability and consumers; remove dead/obsolete paths or clearly isolate them as legacy. Keep finance configuration and payment-channel APIs authoritative.
3. **FIN-COMP-003 — Giving and payment channels (P1):** retain the browser-verified member submission → finance verification → canonical receipt/draft journal → separate posting lifecycle; run the corresponding SQL lifecycle tests in CI; confirm scope, idempotency and provider-secret isolation.
4. **FIN-COMP-004 — Budgets and requisitions (P1):** run event-budget/requisition SQL tests in CI and close any missing role/scope cases for partial payment reservation, idempotency, rejection release, overpayment prevention and posted-only actuals.
5. **FIN-COMP-005 — Transfers and reconciliation (P1):** complete negative/scope coverage review for both branches, atomic posting, clearing balances, rejection and out-of-scope counterpart visibility.
6. **FIN-COMP-006 — Reports and legacy boundary (P1):** confirm the first-release report catalogue, posted-only calculations, currency/scope behavior, exports and exclusion of legacy financial records.
7. **FIN-COMP-007 — Attachments scope decision (P2):** the private attachment database migration/test exist, but no dedicated Finance attachment UI component was found. Decide whether user-facing upload/download is required now or explicitly defer it.
8. **FIN-COMP-008 — Final acceptance (P1):** run all mandatory tests on one exact commit, reconcile documentation, record residual deferrals and authorize the next module handoff.

The detailed task descriptions and acceptance criteria are maintained in the linked Finance completion plan.

## Mandatory acceptance criteria

- Receipts/payments create canonical documents and balanced draft journals atomically.
- Approval policy/band gaps fail closed; submitter separation and distinct approvers are enforced.
- Pending/rejected/unlinked journals cannot be posted; posted journals are immutable and corrections use controlled reversals.
- Idempotent retries do not duplicate documents, approval requests, journals or source payments.
- Event budgets and requisitions use durable source links; partial-payment reservations and rejection release are correct.
- Giving submission, review, receipt creation and posting remain distinct and attributable.
- Same-branch transfers are balance-sheet movements; cross-branch transfers require both approvals and atomic journal posting.
- Reconciliation and reports use canonical posted journals only, preserve branch scope and do not aggregate unlike currencies.
- Payment-channel settings are scoped; provider secrets never reach browser storage or public responses.
- No broad direct table DML grants are introduced; protected RPCs, RLS, function grants and SECURITY DEFINER/search_path protections are tested.
- Legacy `financial_records` and localStorage demo state are not canonical accounting data or official report inputs.
- Bun tests, build, Finance browser acceptance and the complete Finance PostgreSQL 17 test suite pass on the exact commit.

## Separate repository-level issue

The independent “Test SCMS Baseline on PostgreSQL 17” workflow failed on commit `782edb2` at `supabase/tests/member-directory-write-api.sql:867` because a membership test fixture inserts a ministry without the required `entity_type`. This is not a Finance workflow failure and must be tracked under the membership/platform task queue.

## Boundaries and deferred work

- No live Supabase migration, deployment, seed or production write.
- Real authentication and production secret management remain deferred.
- No live payment-provider settlement/webhook operation is claimed.
- Cross-currency internal transfers and FX gain/loss behavior remain out of scope.
- Additional church branch activation remains a later release gate.
- Legacy financial records remain informational only; do not convert them into canonical posted transactions.

## Evidence

Core source: `financeConfigurationService.ts`, `financeTransactionService.ts`, `financeDocumentWorkflowService.ts`, `financeJournalService.ts`, `financeLedgerService.ts`, `financeReportService.ts`, `financeTransferService.ts`, `financeTransferReconciliationService.ts`, `eventBudgetFinanceService.ts`, `requisitionService.ts`, `memberGivingService.ts`, `mockFinanceRpc.ts`, `FinanceOfficerWorkspace.tsx`, `supabase/migrations/`, `supabase/tests/` and `browser-tests/`.
