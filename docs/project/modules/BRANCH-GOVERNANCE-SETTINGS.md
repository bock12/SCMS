# Module Plan — Branch Governance and Church Settings

**Assessment baseline:** `main` at `b4658e56e13ef0621891b9e28d04d188c923f1fb`  
**Status:** Branch/district model and scoped governance foundation present; activation and settings write workflows incomplete.

## Purpose
Support one church with an initial main branch and the ability to add further branches later, with scoped administration and consolidated church-wide views.

## Verified implementation
- Schema includes `church_branches`, `districts` and church settings.
- Branch/district administration UI and `branchManagementService.ts` exist.
- Branch/district governance and scope tests/migrations exist.
- Finance and member operations include branch/district ownership concepts.

## Gaps / cautions
- The product decision remains one church, initially one branch; do not introduce generic multi-tenancy.
- Multi-branch model support is not the same as a fully activated multi-branch product.
- The security audit records branch/settings tables as read-only in the baseline and no general branch-configuration mutation API.
- Church profile settings may still be local/mock; do not claim database persistence without verified write contracts.

## Dependencies
Identity/permissions; canonical membership; finance scope; attendance/events; consolidated reporting.

## Next milestones
1. Define church settings and branch configuration write contracts.
2. Complete one-church/one-branch bootstrap and main-branch invariants.
3. Validate branch-scoped roles and cross-branch workflows before activating additional branches.
4. Add consolidated reporting only after branch-level isolation is proven.

## Acceptance criteria
- One church remains the top-level ownership boundary.
- Branch creation/edit/archive requires manage_branches at the correct scope.
- Branch-scoped data cannot leak across branches.
- Cross-branch operations explicitly validate both sides.
- Consolidated reporting reconciles to branch-level records.

## Evidence
`BranchesAndDistrictsTab.tsx`, `branchManagementService.ts`, `churchProfileService.ts`, `supabase/schema.sql`, `supabase/migrations/20261121000500_branch_and_leadership_governance.sql`, `supabase/tests/branch_district_membership_alignment.sql`, `branchGovernance.test.ts`.
