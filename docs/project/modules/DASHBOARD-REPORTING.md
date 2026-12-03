# Module Plan — Dashboards and Reporting

**Assessment baseline:** `main` at `b4658e56e13ef0621891b9e28d04d188c923f1fb`  
**Status:** Dashboard and finance reporting components present; comprehensive cross-module reporting not baselined.

## Purpose
Provide role-appropriate operational summaries and trustworthy reports sourced from canonical module data.

## Verified implementation
- Member and administrative overview screens exist.
- Finance dashboard metrics, ledger reports and operational balance services exist.
- Finance reports and operational balance tests are present.

## Gaps / cautions
- No separate comprehensive reporting/analytics module was identified in the current route/service inventory.
- Dashboard cards must not aggregate stale localStorage/demo values as authoritative records.
- Consolidated multi-branch reporting is deferred until branch isolation and data ownership are validated.
- Report export, auditability, date/currency semantics and permission filters need explicit acceptance criteria.

## Dependencies
Canonical data contracts for membership, attendance, events, finance, giving, welfare and branches.

## Next milestones
1. Inventory all dashboard metrics and their source-of-truth services.
2. Replace local/demo-derived totals with canonical service queries.
3. Define report catalogue, access permissions, filters, export formats and reconciliation checks.
4. Add branch-consolidated reports after multi-branch readiness.

## Acceptance criteria
- Every metric has a documented source, scope, currency/date semantics and refresh behavior.
- Sensitive reports enforce permissions server-side.
- Finance summaries reconcile with posted journals.
- No cross-branch aggregation occurs without explicit authorization.

## Evidence
`OverviewTab` in `AdminDashboard.tsx`, `financeDashboardMetricsService.ts`, `financeReportService.ts`, `financeOperationalBalanceService.ts`, related tests.
