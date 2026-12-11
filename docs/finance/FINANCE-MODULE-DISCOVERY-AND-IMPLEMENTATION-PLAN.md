# Finance Module — Discovery, Completion Plan and Handoff Gate

**Repository:** `bock12/SCMS`  
**Branch:** `main`  
**Discovery checkpoint:** `474c607bfc0c9007a6d1b4531ac13dd4b7c8e293`  
**Discovery date:** 2026-12-11  
**Status:** Complete for first-release scope; FIN-COMP-001 through FIN-COMP-006 and FIN-COMP-008 accepted; FIN-COMP-007 attachment UI explicitly deferred.

> This document supersedes older FIN-INT planning statements wherever they say that canonical receipt/payment creation, mock finance state, transfer support, or source-payment UI integration are still pending. Historical FIN-INT documents remain useful implementation history, but this document is the current completion plan.

## 1. Objective and completion decision

The purpose of this discovery is to determine whether Finance can be closed as a module and the project can move to the next SCMS module without carrying hidden accounting, data-ownership, security or validation gaps.

**Acceptance conclusion:** Finance's P0/P1 completion work packages FIN-COMP-001 through FIN-COMP-006 are implemented and validated: expanded PostgreSQL coverage, legacy local configuration cleanup, member giving/payment-channel verification, budget/requisition parity, transfer/reconciliation sign-off and posted-only reporting/legacy boundaries. The product decision is to defer private invoice/receipt attachment upload/download UI from the first release. The private database/storage foundation and SQL security test remain; no user-facing attachment workflow is claimed. FIN-COMP-008 is complete on the exact application/test checkpoint recorded below.

No live Supabase access, migration replay, seed, write or deployment is authorized by this plan.

## 2. Baseline and validation evidence

### Repository baseline

- Current application/test checkpoint: `474c607bfc0c9007a6d1b4531ac13dd4b7c8e293`.
- Key implementation commits include `1f127fa` (profile portal-status policy correction), `56e6ed8` (browser portal sign-in route), `5cbe7a7` (expanded Finance SQL workflow), `4f029e7` (obsolete local configuration cleanup), `b81ccb1`/`1775ca1` (member-giving SQL lifecycle coverage and fixture-safe scope assertions), `b603524`/`ad7c422`/`8c993b0` (independent membership SQL test harness/fixture corrections), and `474c607` (event-budget overpayment regression test).

### Latest checks on the exact checkpoint

| Workflow | Run | Result |
|---|---:|---|
| SCMS Build Validation | [48888672244](https://github.com/bock12/SCMS/actions/runs/48888672244) | Passed |
| SCMS Finance Browser Validation | [48888672247](https://github.com/bock12/SCMS/actions/runs/48888672247) | Passed |
| SCMS Finance PostgreSQL Validation | [48888672232](https://github.com/bock12/SCMS/actions/runs/48888672232) | Passed |

The Finance PostgreSQL workflow applies the generated fresh-install baseline and forward migrations to disposable PostgreSQL 17 and executes the full applicable finance SQL suite: transaction lifecycle, member giving submission/review/receipt/posting, document listing, event-budget approval/payment/overpayment/posted actuals, event-budget least-privilege submission, requisition approval/partial-payment/reservation/retry/rejection-release/overpayment, private attachment security, payment-channel scope/security, transfer lifecycle/reconciliation and branch/district finance isolation. The operational-balance RPC job uses a separate disposable PostgreSQL 16 fixture.

**Separate repository-level blocker:** the independent “Test SCMS Baseline on PostgreSQL 17” workflow [48888672255](https://github.com/bock12/SCMS/actions/runs/48888672255) currently fails in `supabase/tests/branch_district_membership_alignment.sql` because its privilege assertion references the missing function signature `public.create_church_branch(uuid,text,text,text,text,boolean,text,text,double precision,double precision)`. Earlier membership fixture issues (required ministry `entity_type`, obsolete `ministry_members.branch_id`, and bare PL/pgSQL `SELECT set_config` statements) have been corrected in commits `8c993b0`, `ad7c422` and `b603524`. The remaining signature mismatch is a separate branch/district membership API/test alignment task, not a Finance workflow failure.

All validation above is repository/CI evidence using mock browser state and disposable databases. It does not establish the state of the user's live Supabase project.

## 3. Discovered implementation map

| Capability | Current implementation | Discovery status |
|---|---|---|
| Finance scope and configuration | `financeConfigurationService.ts`, `FinanceConfigurationWorkspace.tsx`, scoped configuration and resource RPCs | Implemented; obsolete Finance Officer local gateway/bank/fund configuration and unused event-budget disbursement handlers removed; canonical APIs remain authoritative |
| Chart of accounts, funds, periods and accounts | Canonical configuration APIs, migrations and mock adapter | Implemented; fail-closed validation exists |
| Receipt/payment creation | `financeTransactionService.ts`, `FinanceTransactionEntryWorkspace.tsx`, `mockFinanceRpc.ts`, secure transaction RPCs | Implemented; public-client test and browser path pass |
| Approval and rejection | `financeDocumentWorkflowService.ts`, `FinanceDocumentWorkflowWorkspace.tsx`, approval RPCs | Implemented; ordered approval, separation-of-duties and rejection behavior covered |
| Journals and posting | `financeJournalService.ts`, `FinanceJournalWorkspace.tsx`, posting/reversal routines | Implemented; posted-only balances and posting guards covered |
| Ledger and reports | `financeLedgerService.ts`, `financeReportService.ts`, `FinanceJournalWorkspace.tsx` | Verified; posted-only reports, base-currency separation, period filters, trial balance, consolidated position/eliminations, scoped branch/district reporting and CSV/print outputs are covered by unit/UI workflows |
| Event budgets | `eventBudgetFinanceService.ts`, `EventBudgetFinanceWorkspace.tsx`, budget approval/payment RPCs | Verified; source-linked payment, approval, overpayment denial, duplicate-payment guard and posted-only actuals covered in PostgreSQL CI. Current contract permits one linked payment per budget |
| Department requisitions | `requisitionService.ts`, requisition approval and source-payment RPCs, payment workspace | Verified; partial payment reservations, idempotent retry, rejection release, overpayment denial and posted settlement covered in PostgreSQL CI |
| Internal transfers | `financeTransferService.ts`, `FinanceTransferWorkspace.tsx`, transfer migrations | Implemented; same-branch and cross-branch lifecycle paths exist |
| Transfer reconciliation | `financeTransferReconciliationService.ts`, `FinanceTransferReconciliationWorkspace.tsx` | Verified; both-branch approval, atomic posting, rejection, reciprocal clearing, matched elimination and out-of-scope counterpart visibility covered in PostgreSQL and reporting tests |
| Member giving | `memberGivingService.ts`, `MemberGivingReviewWorkspace.tsx`, secure giving submission/review RPCs | Verified; member-only history, idempotency, authorization, rejection without receipt, verification to canonical receipt/draft journal and separate posting covered in browser and PostgreSQL CI |
| Payment channels | `paymentChannelService.ts`, Payment Channels workspace, scoped settings API | Verified; scoped configuration and least-privilege/secret isolation SQL lifecycle test is part of Finance PostgreSQL CI |
| Private document attachments | Private attachment migration and SQL test exist | Database foundation present; no dedicated attachment UI component was found in the repository inventory. Decide whether upload/download UI is required for the first release or defer it explicitly |
| Operational balances | `financeOperationalBalanceService.ts`, reporting RPC and disposable fixture | Implemented; isolated integration workflow exists |
| Legacy finance records | `financial_records` remains an informational archive in the Finance Officer workspace | Correctly excluded from official ledger/reports and canonical transaction writes; retain as read-only historical reference until product owner approves archival/removal |

### Existing browser coverage

The Finance Browser workflow runs Playwright tests from `browser-tests/`, including:
- Core receipt/payment entry, approval/rejection, posting, reports, receipt detail and print.
- Event budget submission, approval, payment and posted actuals.
- Department requisition submission, approval, partial payments, retries, rejection/replacement and posted totals.
- Requisition-only and event-budget submitter permission boundaries.
- Cross-branch transfer approvals and atomic posting.
- Member giving submission, finance verification, canonical receipt/journal creation, posting and rejection without receipt creation.

This is meaningful end-to-end mock-browser coverage. It remains separate from database authorization proof.

## 4. Important discovered gaps

### G1 — Finance PostgreSQL workflow does not run every finance SQL lifecycle test

The current `.github/workflows/finance-postgres-validation.yml` runs:
- `finance_transaction_lifecycle.sql`
- `finance_transfer_lifecycle.sql`
- `finance_organizational_scope.sql`
- The separate operational-balance fixture/RPC test.

The repository also contains SQL tests for event-budget payment and permissions, requisition approval and payment, finance document listing and attachments, and payment-channel settings. These tests are not all invoked by the current finance PostgreSQL workflow. A green workflow therefore does not yet mean every finance SQL integration fixture has been executed on the latest commit.

**Required action:** add all applicable finance SQL lifecycle/security tests to the dedicated PostgreSQL 17 workflow, respecting fixture dependencies and test ordering. Keep unrelated membership baseline failures separate.

### G2 — Obsolete local configuration code remains in the Finance Officer workspace

The current `FinanceOfficerWorkspace.tsx` still imports and loads `getGivingConfig` / `saveGivingConfig`, maintains local `GivingConfig` state and contains localStorage handlers for gateway, bank-detail and fund records. The workspace also imports the older `getEventBudgetApprovals` service while the active event-budget panel is mounted through the canonical finance scope service.

The canonical finance configuration and payment-channel services already exist. This residue creates a risk of duplicate or misleading configuration paths and makes it harder to tell which configuration is authoritative.

**Required action:** trace rendered controls and all consumers, decide which legacy controls are still reachable, then remove or clearly archive unused local-only handlers/state. Do not delete historical demo data or change member-facing display behavior without an explicit migration/compatibility decision. Canonical funds/accounts/periods/policies must remain owned by finance configuration APIs; payment-channel settings must remain in their dedicated scoped API.

### G3 — Complete CI parity for source workflows, giving and channel configuration

The browser coverage is broader than the SQL test invocation. Event budget, requisition, member giving, payment-channel settings and private attachment SQL tests must be included or explicitly classified as separately validated/deferred. In particular, member giving verification must continue to create a canonical receipt and draft journal atomically, and posting must remain a separate action.

### G4 — Final finance reporting and source-actuals sign-off

Official reports must use posted journal lines only, respect scope and base-currency rules, and never combine unlike currencies. Event-budget and requisition actuals must derive from linked posted payment journals—not approved amounts, reservations or legacy records. Confirm the report catalogue needed for the first church release (at minimum posted trial balance and income/expense/net operating summaries) and document deferred reports rather than assuming an unimplemented report exists.

### G5 — Scope/negative-case matrix needs one consolidated review

Review that each sensitive workflow has explicit positive and negative tests for:
- missing/inactive/expired permission;
- wrong branch/district/church scope;
- submitter self-approval and repeated approver identity;
- missing approval policy or uncovered amount band;
- inactive/wrong-currency account, closed period/year and invalid fund;
- duplicate/idempotent retry and concurrent source-payment reservation;
- pending/rejected/unlinked journal posting attempts;
- direct table DML denial and RPC EXECUTE grants;
- cross-branch transfer where the actor can access only one side.

Add tests only where the existing SQL/mock/browser coverage does not already prove the behavior.

### G6 — Private attachment UI explicitly deferred

**First-release decision (2026-12-11):** defer user-facing upload/download of invoices, receipts and supporting evidence. The private attachment schema/storage foundation and SQL security test remain in place, but no dedicated Finance attachment UI or user-facing upload/download capability is included in this release. A later implementation must add scoped authorization, private storage, metadata authorization, file-size/type validation and browser tests before the feature is exposed.

## 5. Finance completion implementation plan

Execute in small, independent commits on `main`.

| ID | Priority | Work package | Main deliverables | Exit evidence |
|---|---:|---|---|---|
| FIN-COMP-001 | P0 | Finance SQL validation completeness | Extend Finance PostgreSQL 17 workflow to run event-budget, requisition, listing, attachment, payment-channel and other applicable finance SQL tests; correct fixture ordering | All included SQL tests pass on exact commit |
| FIN-COMP-002 | P1 | Configuration source-of-truth cleanup | Audit rendered Finance Officer settings; remove unused localStorage finance configuration handlers/state or explicitly isolate legacy archive; preserve canonical configuration and payment-channel APIs | No active duplicate write path; tests and browser smoke pass |
| FIN-COMP-003 | P1 | Giving and payment-channel verification | Verify submission → review → canonical receipt/journal → posting; execute giving and channel SQL tests in CI; test scope, idempotency and secret isolation | Browser and PostgreSQL lifecycle/security tests pass |
| FIN-COMP-004 | P1 | Source-linked budgets and requisitions parity | Run event-budget and requisition SQL tests in CI; review partial payment reservations, retries, rejection release, overpayment and posted-only actuals; close uncovered role/scope cases | Browser and PostgreSQL tests pass on exact commit |
| FIN-COMP-005 | P1 | Transfers and reconciliation sign-off | Review same-branch/cross-branch approval, atomic posting, clearing-account reconciliation, out-of-scope counterpart visibility, retries and rejection | Browser and PostgreSQL lifecycle/security tests pass |
| FIN-COMP-006 | P1 | Reports, exports and legacy boundary | Confirm required report catalogue, posted-only calculations, base-currency aggregation, scope filters, export behavior and legacy archive separation | Report tests reconcile to posted journals; no legacy values in official totals |
| FIN-COMP-007 | P2 | Attachment UI decision and implementation | Record MVP decision; if required, build secure upload/download UI; otherwise record explicit deferral | First-release UI explicitly deferred 2026-12-11; database/storage foundation retained |
| FIN-COMP-008 | P1 | Consolidated Finance acceptance | Execute the full acceptance matrix, verify docs and task queue, record evidence and residual deferred items | Complete on application/test checkpoint `474c607`; all mandatory first-release criteria passed and explicit deferrals recorded |

### Execution record — 2026-12-11

| Work package | Status | Evidence |
|---|---|---|
| FIN-COMP-001 | Complete | Expanded Finance PostgreSQL 17 workflow executes all applicable existing finance SQL lifecycle/security tests; run [48888672232](https://github.com/bock12/SCMS/actions/runs/48888672232) passed |
| FIN-COMP-002 | Complete | Commit [4f029e7](https://github.com/bock12/SCMS/commit/4f029e70b3f34ebc58f87ff2142c090df36a2d12) removed unreachable local Finance configuration/disbursement code; exact checkpoint build/browser/PostgreSQL passed |
| FIN-COMP-003 | Complete | Member giving lifecycle SQL test and scoped payment-channel SQL test execute in CI; browser and PostgreSQL workflows passed |
| FIN-COMP-004 | Complete | Event-budget overpayment denial and posted-only actuals plus requisition partial-payment, reservation, retry, rejection-release and overpayment tests passed |
| FIN-COMP-005 | Complete | Same-branch/cross-branch transfer, dual approvals, atomic posting, rejection and clearing reconciliation tests passed |
| FIN-COMP-006 | Complete | Posted-only reporting, currency/scope, trial balance, consolidation/elimination, CSV serialization and legacy archive exclusion verified |
| FIN-COMP-007 | Deferred — excluded from first release | Product decision recorded 2026-12-11: no attachment UI in first release; secure schema/storage foundation and SQL test retained; no user-facing upload/download is claimed |
| FIN-COMP-008 | Complete | First-release acceptance matrix passed on `474c607`; dedicated Build, Finance Browser and Finance PostgreSQL workflows passed; deferred attachment UI and live-service items recorded |

Exact application/test checkpoint: `474c607bfc0c9007a6d1b4531ac13dd4b7c8e293`. Dedicated build, Finance browser and Finance PostgreSQL workflows all passed: [Build run 48888672244](https://github.com/bock12/SCMS/actions/runs/48888672244), [Finance Browser run 48888672247](https://github.com/bock12/SCMS/actions/runs/48888672247), and [Finance PostgreSQL run 48888672232](https://github.com/bock12/SCMS/actions/runs/48888672232). FIN-COMP-007 is deferred by product decision; FIN-COMP-008 is complete. The independent global PostgreSQL baseline failure is tracked separately as SCMS-OPS-BASELINE-001. Documentation-only closeout does not change the application checkpoint or represent live Supabase validation.

### Recommended execution order

1. FIN-COMP-001 first: make the database validation workflow prove the SQL tests that already exist.
2. FIN-COMP-002: remove duplicate/obsolete local configuration paths without changing canonical data ownership.
3. FIN-COMP-003 and FIN-COMP-004: close giving, payment-channel, event-budget and requisition parity.
4. FIN-COMP-005 and FIN-COMP-006: close transfer/reconciliation and reporting acceptance.
5. FIN-COMP-007: explicitly defer attachment UI from the first release while retaining private schema/storage security foundation.
6. FIN-COMP-008: complete the first-release acceptance matrix and hand off to Events & Calendar.

Do not reopen receipt/payment creation or redesign the accounting schema unless discovery during these tasks reveals a specific reproducible defect.

## 6. Finance module definition of done

Finance is Complete only when all mandatory conditions below are evidenced on a known commit:

### Accounting integrity
- Receipts/payments create canonical documents and balanced draft journals atomically.
- Approval policy/band gaps fail closed; submitter separation and distinct approvers are enforced.
- Rejected/pending journals cannot be posted; only eligible approved journals can be posted.
- Posted journals are immutable; corrections use controlled reversal.
- Idempotent retries do not create duplicate documents, approval requests, journals or source payments.

### Source workflows
- Event budgets and requisitions persist through canonical approval/payment relationships.
- Partial payments reserve approved amounts safely; rejected/cancelled payments release reservations.
- Actual expenditure is counted only from linked posted journals.
- Member giving submission, review, receipt creation and posting remain distinct, attributable and idempotent.
- Payment channel settings are scope-protected; provider secrets never enter browser storage or public responses.

### Transfers and reconciliation
- Same-branch transfer accounting is a balance-sheet movement, not income/expense.
- Cross-branch transfer requires both branch approvals and posts both journals atomically.
- Clearing balances reconcile correctly; out-of-scope counterpart information is not leaked.
- Unsupported cross-currency behavior fails closed or remains explicitly out of scope.

### Data ownership and security
- Canonical finance records are separate from legacy `financial_records` and localStorage demo data.
- Official ledger balances and reports derive from posted canonical journal lines.
- Sensitive writes use protected RPCs/private routines; no broad direct table DML is introduced.
- Scope, permissions, RLS, function grants and SECURITY DEFINER/search_path protections are covered by tests.
- Configuration has one clearly documented authoritative write path.

### Validation and handoff
- Full Bun test suite and Vite build pass.
- Finance browser suite passes on the exact commit.
- Finance PostgreSQL 17 migration/lifecycle/security suite passes on the exact commit, including all applicable finance SQL test files.
- Any global baseline workflow failure is separately classified and assigned; it must not be misreported as a Finance failure.
- Finance module plan, master plan and task queue agree on status and evidence.
- Deferred items (such as live payment-provider operation, attachment UI if deferred, live Supabase rollout and production authentication) are explicit.

## 7. Explicit non-goals and deferred work

- No live Supabase migration, seed, production data write or deployment.
- No production authentication cutover or real secrets.
- No claim of a live payment-provider settlement/webhook integration.
- No cross-currency internal transfer or FX gain/loss behavior unless separately designed.
- No activation of additional church branches as part of this module closeout.
- No conversion of legacy financial records into canonical posted accounting entries.

## 8. Handoff to the next SCMS module

FIN-COMP-008 has passed. Finance is closed for the current single-church/initial-branch first-release development scope, with private attachment UI, live payment-provider operation, live Supabase rollout and production authentication explicitly deferred. The next module is CORE-EVT-001 — Events & Calendar, as ordered in the SCMS task queue. Finance interfaces remain stable through typed services and narrow RPCs; other modules should integrate to those contracts rather than writing finance tables directly.

The next module discovery must use the same process:
1. Inspect current UI routes and rendered workflows.
2. Map services, mock adapters, database tables/migrations/RPCs, RLS/grants and permission scopes.
3. Identify legacy/localStorage or duplicate sources of truth.
4. Map unit, browser and disposable PostgreSQL coverage.
5. Create an implementation plan with small work packages and a module definition of done.
6. Preserve the mock development environment and never infer live Supabase state.

## 9. Discovery limitations

This review is based on repository source, committed documentation, migration/test files and GitHub Actions results. It is not a live database audit, a production data reconciliation, a manual interactive browser session, or a provider settlement test. Where the code inventory shows a backend API/test but no user-facing component, the plan records that distinction rather than assuming UI completion.
