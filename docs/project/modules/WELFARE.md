# Module Plan — Church Welfare

**Assessment baseline:** `main` at `b4658e56e13ef0621891b9e28d04d188c923f1fb`  
**Status:** CORE-WEL-001 implemented locally — database/CI PostgreSQL 17 and browser validation pending push/dispatch.

## Purpose
Manage welfare cases, assistance, campaigns, contributions, quotas and member passbooks with strict privacy and controlled financial linkage.

## Verified implementation
- Welfare management and general welfare services exist.
- Member and staff passbook workspaces exist.
- Database includes welfare cases, assistance, campaigns and contributions (`welfare_campaigns`, `welfare_campaign_branch_quotas`, `welfare_passbook_entries`), extended for `scope_type = 'ministry'` with nullable `ministry_id` (`20261220000200_migrate_department_welfare_to_protected_apis.sql`).
- Direct client DML is revoked on `welfare_campaigns`, `welfare_campaign_branch_quotas`, and `welfare_passbook_entries`; department welfare mutations execute solely through audited `SECURITY DEFINER` RPCs (`manage_department_welfare_campaign`, `record_department_welfare_contribution`) checked by `private.has_ministry_welfare_permission`.
- `welfareContributionService.ts` no longer persists to browser `localStorage` or auto-syncs into `departmentLedgerService`; operational matching uses canonical `member_id` and `campaign_id` exclusively (no name-based fallback matching in service, `App.tsx`, or `MemberWelfarePassbookPortalPage.tsx`).
- Financial linkage validation requires posted `receipt` or `adjustment` finance documents matching currency, branch, and contributing member when `financial_document_id` is supplied.
- SQL lifecycle/security tests cover welfare scope/quotas, case/campaign operations, and department welfare protected APIs (`supabase/tests/department_welfare_protected_apis.sql`).

## Gaps / cautions
- PostgreSQL 17 CI execution of `20261220000200_migrate_department_welfare_to_protected_apis.sql` and `supabase/tests/department_welfare_protected_apis.sql` awaits push/dispatch.
- Dedicated Playwright browser tests for member and staff department welfare lifecycles remain to be added.
- Leader Console department expense/proposal records in `departmentLedgerService.ts` are outside CORE-WEL-001 and remain separate.
- Keep `manage_welfare` out of `ADMIN_CONSOLE_PERMISSION_KEYS` to preserve `finance_officer` console separation.

## Dependencies
Membership identity; finance document/ledger lifecycle; role permissions; branch scope; notifications.

## Next milestones
1. Push and run PostgreSQL 17 CI replay for `20261220000200_migrate_department_welfare_to_protected_apis.sql` and `supabase/tests/department_welfare_protected_apis.sql`.
2. Add Playwright browser tests covering member passbook privacy and staff drive/contribution workflows.
3. Audit `departmentLedgerService.ts` separately if/when migrating non-welfare leader ledger items.

## Acceptance criteria
- Case details and member passbook entries are visible only to authorized actors and the owning member.
- Assistance/campaign/contribution changes are audited, scope checked, and routed through protected RPCs (no broad DML).
- Optional financial contributions link only to canonical posted documents matching currency, branch, and member.
- Local `localStorage` persistence and name-based fallback matching are removed from operational welfare identity resolution.

## Evidence
`welfareManagementService.ts`, `generalWelfareService.ts`, `welfareContributionService.ts`, `App.tsx`, `MemberWelfarePassbookPortalPage.tsx`, `welfarePassbook.test.ts`, `supabase/migrations/20261130120000_general_church_welfare_and_passbooks.sql`, `supabase/migrations/20261220000200_migrate_department_welfare_to_protected_apis.sql`, `supabase/tests/general_welfare_scope_and_quotas.sql`, `supabase/tests/welfare_case_campaign_lifecycle.sql`, `supabase/tests/department_welfare_protected_apis.sql`.
