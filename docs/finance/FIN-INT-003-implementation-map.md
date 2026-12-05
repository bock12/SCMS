# FIN-INT-003 — Finance Module End-to-End Verification

> **Current status notice (2026-12-05):** This end-to-end verification map predates the latest public mock-client receipt/payment integration test and latest all-green Finance CI checkpoint `3f1f16c`. Use the [Finance Module Discovery and Completion Plan](./FINANCE-MODULE-DISCOVERY-AND-IMPLEMENTATION-PLAN.md) for the current module completion gate and latest workflow evidence.

**Reviewed:** 2026-11-28  
**Repository:** `bock12/SCMS`  
**Branch:** `main`  
**Code checkpoint:** `1298915e0aa1a0530c50b60c17c6797882c2e251`  
**Documentation checkpoint:** `3cce1b5ae6ab9d1d38f2832ca7e94705e85b0e95`

## Objective

Verify that finance operations remain coherent across the application service boundary, canonical mock adapter, PostgreSQL routines, approval workflow, journal posting and ledger/reporting projections.

This task does not authorize live Supabase migration replay, deployment, production data writes or the use of production credentials.

## Verified implementation map

| Workflow | Application/service | Mock RPC | PostgreSQL coverage | Browser verification |
|---|---|---|---|---|
| Receipt creation | `FinanceTransactionEntryWorkspace.tsx`, `financeTransactionService.ts` | `create_financial_document_transaction` | `finance_transaction_lifecycle.sql` | Passed in core finance browser smoke |
| Payment creation | Same entry workspace/service | Same canonical transaction RPC | `finance_transaction_lifecycle.sql` | Passed in core finance browser smoke |
| Finance approval/rejection | `FinanceDocumentWorkflowWorkspace.tsx`, `financeDocumentWorkflowService.ts` | `decide_financial_document_approval` | `finance_transaction_lifecycle.sql`, `finance_document_listing.sql` | Passed: two distinct approvers, final approval and rejection |
| Journal posting | `FinanceJournalWorkspace.tsx`, `financeJournalService.ts` | `post_finance_journal_entry` | `finance_transaction_lifecycle.sql` | Passed: separately authorized posting |
| Ledger/account balances | `financeJournalService.ts`, `financeReportService.ts` | `get_finance_journals` | Transaction lifecycle SQL | Passed: balances refresh only after posting |
| Receipt details/print | Financial document detail workspace | Canonical document listing | Document listing/lifecycle SQL | Passed: detail view and print action |
| Event budget payment | `eventBudgetFinanceService.ts`, `EventBudgetFinanceWorkspace.tsx` | Event-budget approval/payment RPCs | `event_budget_payment_integration.sql`, `event_budget_submission_permissions.sql` | Passed: budget submission/approval, linked payment, payment approval, posting and posted actuals |
| Department requisition payment | `requisitionService.ts`, `DepartmentRequisitionPaymentWorkspace.tsx` | Requisition and payment RPCs | `department_requisition_approval_lifecycle.sql`, `department_requisition_payment_integration.sql` | Passed: partial payments, idempotent retry, rejection/reservation release, replacement payment, posting and refreshed totals; approved source seeded |

The mock adapter is instantiated in `supabaseClient.ts` and receives the current mock identity and resolved role permissions on each RPC call. Canonical finance state is stored separately from legacy `FinancialRecord` demo data. Unknown RPCs fail closed.

## Slice 1 — service-to-adapter transaction lifecycle

The service integration test composes the typed transaction/approval services with the deterministic mock finance RPC adapter. It creates a payment, verifies the balanced draft journal and approval workflow, performs two ordered approval decisions as distinct approvers, posts the approved journal through the controlled RPC, reads the ledger projection and verifies the document becomes posted only after journal posting.

## Slice 2 — core receipt/payment browser acceptance

A repeatable Playwright workflow now runs in the isolated local mock environment. It seeds deterministic finance configuration and role/identity fixtures in browser localStorage; it does not connect to Supabase.

The browser test verifies:

1. Finance Officer can open the transaction-entry workspace.
2. Receipt and payment forms create separate canonical documents and balanced two-line draft journals.
3. Both transactions enter the approval workflow and remain unposted while approval is pending.
4. Two distinct approvers complete the ordered payment approval.
5. A payment rejection leaves its journal unlinked and non-postable.
6. The Finance Officer sees no posted ledger balance before posting.
7. The separately authorized posting action posts the approved receipt journal and refreshes the SLL ledger balance.
8. The rejected payment remains rejected and unposted.
9. The canonical receipt detail and print action work.

### Validation evidence

- [SCMS Finance Browser Validation — run 44900769934](https://github.com/bock12/SCMS/actions/runs/44900769934) — **passed** for code commit `7c3ba289`. This is browser acceptance for the core receipt/payment workflow only.
- [SCMS Build Validation — run 44900769982](https://github.com/bock12/SCMS/actions/runs/44900769982) — **passed** for code commit `7c3ba289`; Bun automated tests and Vite production build passed.
- [PostgreSQL 17 fresh-install/security workflow — run 44633745214](https://github.com/bock12/SCMS/actions/runs/44633745214) — **passed**. It applies the finance, event-budget and requisition migrations and exercises transaction, listing, approval, source-payment and security integration SQL tests.

The browser and build runs above validate code commit `7c3ba289`. The subsequent documentation-only commit does not change application code. These checks establish automated test/build, disposable PostgreSQL and the stated browser flow; they do not establish live Supabase behavior.

## Slice 3 — source-linked budget and requisition browser acceptance

Added `browser-tests/finance-source-payments.pw.ts` and extended the mock event-budget read projection.

The event-budget browser scenario uses an isolated local mock event with an explicit finance UUID bridge. It submits a canonical event budget through the Finance Officer workspace, switches to a distinct authorized approver, approves the budget, creates its source-linked canonical payment, completes the separate two-approver financial-document workflow, posts the journal and verifies that the event budget's actual posted amount and payment status update only after posting.

The requisition browser scenario starts from a persisted approved requisition fixture. It records a partial canonical payment through the Finance Officer workspace, replays the same request key through the typed requisition service and verifies the existing document is returned without a duplicate, completes payment approval and journal posting, and verifies paid/remaining totals. It then rejects a second payment, verifies the reservation is released, creates a replacement payment with a new request key, approves and posts it, and verifies full settlement. All source links and document/journal statuses are asserted against the canonical mock finance store.

The browser scenario deliberately seeds the requisition as already approved. It therefore validates the disbursement lifecycle, not a user-facing requisition submission form. Requisition submission and approval remain covered by the existing service/mock and PostgreSQL lifecycle tests; the UI does not yet expose the full submission flow.

The browser tests exposed a mock projection defect: `get_event_budgets` returned approval steps without `actor_can_decide`. The Finance Officer workspace therefore could not display the approval action even though the decision RPC itself enforced the approval rules. The projection now calculates action eligibility using permission scope, submitter prohibition, earlier-step completion and distinct-approver checks. A unit regression test covers both the assigned approver and the submitter views.

### Validation evidence

All three checks passed for the same code commit `d29499f890a72110644a484b55cf06bf283b9f99`:

- [SCMS Finance Browser Validation — run 46200395520](https://github.com/bock12/SCMS/actions/runs/46200395520) — **passed**, 3 Playwright tests.
- [SCMS Build Validation — run 46200395553](https://github.com/bock12/SCMS/actions/runs/46200395553) — **passed**, including the full Bun test suite and Vite production build.
- [SCMS Finance PostgreSQL Validation — run 46200395479](https://github.com/bock12/SCMS/actions/runs/46200395479) — **passed**, including PostgreSQL 17 fresh-install/security and finance lifecycle validation.

These checks use local mock state and disposable PostgreSQL. They do not establish live Supabase behavior and no live migration replay, production write or deployment was performed.

## Slice 4 — department requisition submission UI integration

The Department Leader Console already contained an older proposal modal and a call to the typed requisition submission service, but the UI did not consistently represent the canonical submission boundary. This slice hardened and browser-verified that existing interface rather than creating a duplicate form.

Changes:
- The requisition entry points and submit handler now require the explicit `submit_requisitions` permission. `submit_requisitions` is also included in the Leader Console access permission group, so a submitter does not need finance ledger access merely to open the submission workspace.
- The target ministry is read-only and derived from the active ministry context. Before submission, the UI re-fetches branch/ministry submission options and verifies the returned branch, ministry ID and ministry name match the active context.
- The applicant name is displayed from the authenticated profile and is no longer editable. The canonical submission RPC remains responsible for the submitting profile identity, approval snapshot and requisition number.
- Item lines are validated before submission. The form remains open with entered data intact if submission fails, and the submit action displays a pending state to prevent duplicate clicks.
- Local drafts remain explicitly local drafts; they are not represented as submitted database requisitions. Finance still selects payment channel and beneficiary only after requisition approval.
- The existing Finance requisition workspace and shared approval engine handle approval decisions. The submitter is prevented from approving their own requisition, and an independently authorized branch approver completes the workflow.

The source-payment browser scenario no longer seeds an already-approved requisition. It now submits a new request through the Leader Console, verifies the persisted pending requisition, approval request and item lines, verifies the submitter has no approve action, switches to a different authorized approver and approves the request, then continues through the existing partial payment, idempotent retry, rejection/reservation release, replacement payment, journal posting and paid-total assertions.

Added a service-level regression test for the exact `submit_department_requisition` RPC name and payload, plus a permission regression test for submitter access to the Leader Console.

### Validation evidence

All three workflows passed for commit `1298915e0aa1a0530c50b60c17c6797882c2e251`:

- [SCMS Finance Browser Validation — run 46203470807](https://github.com/bock12/SCMS/actions/runs/46203470807) — **passed**, including requisition submission, approval and linked payment lifecycle.
- [SCMS Build Validation — run 46203470827](https://github.com/bock12/SCMS/actions/runs/46203470827) — **passed**, including the full Bun test suite and Vite production build.
- [SCMS Finance PostgreSQL Validation — run 46203470774](https://github.com/bock12/SCMS/actions/runs/46203470774) — **passed**, including disposable PostgreSQL fresh-install/security and finance lifecycle validation.

The browser flow uses the local mock adapter and isolated browser state. PostgreSQL validation uses disposable CI databases. No live Supabase migration replay, production data write or deployment was performed.

## Remaining verification gaps

- Confirm browser role/scope boundaries: event submitter cannot access finance-only configuration or approve payments; requisition approver-only access does not expose the finance ledger; wrong-branch and unauthorized actors cannot create or decide payments.
- Finance configuration database parity remains a separate implementation gap where the UI still relies on mock configuration.
- The Finance Officer's broad event-budget listing path remains a known DB-parity gap; do not imply all event-budget UI reads are database-backed.
- No live Supabase migration replay, live database write or production deployment was performed.
- Legacy localStorage event-budget/requisition demo records and `FinancialRecord` data must not be treated as canonical records or posted expenditure.

## Next implementation slice

Complete the remaining browser role/scope cases, then review finance configuration database parity and the Finance Officer event-budget listing path. Keep the role/scope tests isolated from live Supabase and production data. After the browser suite is repeatable, perform a separate user-authorized review of the live Supabase migration path; do not apply migrations or write live data without explicit authorization.
