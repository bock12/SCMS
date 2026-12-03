# Module Plan — Church Welfare

**Assessment baseline:** `main` at `b4658e56e13ef0621891b9e28d04d188c923f1fb`  
**Status:** Database-backed case/campaign foundation and portal passbook present; legacy local welfare paths remain.

## Purpose
Manage welfare cases, assistance, campaigns, contributions, quotas and member passbooks with strict privacy and controlled financial linkage.

## Verified implementation
- Welfare management and general welfare services exist.
- Member and staff passbook workspaces exist.
- Database includes welfare cases, assistance, campaigns and contributions.
- SQL lifecycle tests cover welfare scope/quotas and case/campaign operations.
- Financial linkage validation requires posted finance documents for relevant welfare records.

## Gaps / cautions
- `welfareContributionService.ts` still uses browser localStorage and name-based fallback matching.
- The security audit identifies sensitive welfare local-storage paths and warns that mock/local data is not protected by RLS or centralized audit.
- Migrate remaining contributions/dues/campaign paths only through explicit protected APIs; do not grant broad DML.

## Dependencies
Membership identity; finance document/ledger lifecycle; role permissions; branch scope; notifications.

## Next milestones
1. Inventory every local welfare contribution, dues and campaign write.
2. Align passbook/contribution records to canonical person IDs and database APIs.
3. Validate confidentiality, role scope, quotas and posted-finance linkage.
4. Add browser tests for member and staff welfare lifecycle.

## Acceptance criteria
- Case details are visible only to authorized actors and relevant members.
- Assistance/campaign changes are audited and scope checked.
- Financial contributions link to canonical posted documents.
- Local name-based matching is removed from operational identity resolution.

## Evidence
`welfareManagementService.ts`, `generalWelfareService.ts`, `welfareContributionService.ts`, `MemberWelfarePassbookPortalPage.tsx`, `supabase/migrations/20261130120000_general_church_welfare_and_passbooks.sql`, `supabase/tests/general_welfare_scope_and_quotas.sql`, `supabase/tests/welfare_case_campaign_lifecycle.sql`.
