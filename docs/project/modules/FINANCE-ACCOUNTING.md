# Module Plan — Finance and Accounting

**Assessment baseline:** `main` at `b4658e56e13ef0621891b9e28d04d188c923f1fb`  
**Status:** Extensive database-backed foundation; current transaction-creation integration gate remains open.

## Purpose
Provide auditable double-entry accounting for receipts, payments, journals, approvals, budgets, requisitions, financial accounts, funds, internal transfers, reconciliation and reporting.

## Verified implementation
- Schema includes chart of accounts, financial accounts, funds, years/periods, documents, giving, journals/lines, approvals and payment transactions.
- Services cover configuration, documents, journals, ledger, reports, operational balances, transactions, transfers and reconciliation.
- SQL migrations implement scoped document transactions, approval policies, journal posting/reversal, idempotency, internal transfers and reporting.
- Finance unit tests, PostgreSQL lifecycle tests and browser tests exist.

## Current blocking state
- Task queue SCMS-OPS-001 remains P0: Finance PostgreSQL workflow failed during forward migration replay on application SHA `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588`.
- Build Validation and Finance Browser Validation passed on that SHA; Finance PostgreSQL Validation failed before lifecycle/transfer/isolation assertions ran.
- The continuation checkpoint states canonical mock finance transaction state is not yet integrated; legacy finance demo records must remain separate.
- Do not claim receipt/payment creation is end-to-end complete until the canonical mock state, adapter, RPC routing and UI are validated.

## Gaps / cautions
- Missing approval policies/amount bands must fail closed.
- Direct table DML grants are not an acceptable substitute for protected RPCs.
- Receipts and payments must create balanced journal effects and preserve idempotency and approval semantics.
- Legacy `financial_records` must not be translated into fake canonical posted documents.

## Next milestones
1. Resolve PostgreSQL migration CI failure and verify fresh baseline.
2. Isolated canonical mock finance state.
3. Deterministic adapter aligned to SQL semantics.
4. Lifecycle/security tests and mock RPC routing.
5. Receipt/payment UI integration.
6. Full browser and PostgreSQL 17 parity validation.

## Acceptance criteria
- Documents, approvals, journals and ledger balances share one canonical lifecycle.
- Posted journals are balanced and immutable; corrections use approved reversals.
- Scope, permissions, approval thresholds and idempotency are enforced.
- Mock and SQL adapters have documented equivalent contracts and negative tests.
- Reports reconcile to posted ledger data, not local summary totals.

## Evidence
`financeTransactionService.ts`, `mockFinanceRpc.ts`, `FinanceTransactionEntryWorkspace.tsx`, `supabase/migrations/`, `supabase/tests/finance_transaction_lifecycle.sql`, `supabase/tests/finance_transfer_lifecycle.sql`, `docs/finance/FIN-INT-001-implementation-map.md` through `FIN-INT-004-internal-transfer-implementation-map.md`, `docs/project/TASK-QUEUE.md`.
