# Church and Branch Management — Current Implementation and Gap Assessment

**Status:** Draft for product-owner review  
**Assessment baseline:** `main` at `8e0db0231e9b86c4dd7affcf55bfed5205355735`  
**Application checkpoint represented by current main:** `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588` plus subsequent documentation-only commits.  
**Assessment rule:** Source files and tests establish code-level foundations, not live database deployment or production operation.

## 1. Executive assessment

SCMS already has a substantial branch/district governance foundation:
- Branch and district administration UI.
- Service functions that call protected database RPCs for branch/district creation and updates.
- Scoped `manage_branches` / `manage_roles` resolution and database-side authorization helpers.
- Branch/district HQ uniqueness rules, optional district assignment and standalone branches.
- Leadership appointment integration and PII-minimized governance summaries.
- PostgreSQL integration coverage for district/branch scope, main-branch constraints, member transfers and related membership reconciliation.

However, the module is not complete as a coherent Church and Branch Management capability. Church profile settings are currently localStorage-backed with fictional FaithConnect defaults, while a separate `church_settings` database table exists. The current UI/service contract is incomplete for branch metadata and lifecycle. The database model has several main-branch concepts that require product clarification. A bootstrap template exists but is placeholder-only. The available tests demonstrate intended behavior in source; this review has not executed them or established live database state.

## 2. Implemented foundations

### 2.1 Church settings data model

**Evidence:** `supabase/schema.sql`

The schema contains a singleton-style `public.church_settings` table:
- `id` constrained to 1.
- Church name, subtitle, senior pastor name.
- Email, phone, address, city, country.
- Logo URL, website URL, mission.
- Primary/secondary colors and service times.
- Base currency code and timestamps.

This provides a database model for church-level configuration. The schema alone does not prove the UI reads/writes it, nor that the schema dump reflects the currently deployed database.

### 2.2 Branch and district data model

**Evidence:** `supabase/schema.sql`, `types.ts`

- `church_branches` includes nullable `district_id`, name, code, address, city, state/region, country, phone, email, latitude/longitude, `is_main_branch`, status and timestamps.
- Branch status supports active, inactive and archived.
- `districts` includes name, region, country, description, status and timestamps.
- District status supports active, inactive and archived.
- TypeScript `ChurchBranch` and `District` types expose much of this structure, although some DB fields are optional or not represented consistently.

The current model allows standalone branches and branches grouped into a district. It does not represent multiple churches or tenants, consistent with the one-church product boundary.

### 2.3 Branch and district administration UI

**Evidence:** `BranchesAndDistrictsTab.tsx`

The UI provides:
- Branch/district governance workspace with portal and hierarchy views.
- Search and district filters.
- Branch and district summary cards.
- District create/edit workflows.
- Branch create/edit workflows.
- Branch/district leadership appointment and appointment-ending flows.
- Scope-aware visibility and refresh events.

The form contracts currently focus on district name, region, country, description and optional HQ selection; branch name, address, city, state, district and main-branch flag. The UI does not expose the full database metadata set (for example branch code, country, phone, email, coordinates or status). The district country form currently defaults to `United States`, while the church bootstrap template defaults the church and main branch to Sierra Leone. This is a configuration inconsistency requiring resolution.

The reviewed UI has a district delete action. The branch form/service shown has create and update operations, but no corresponding branch status/archive workflow was established in this review.

### 2.4 Service and protected mutation contracts

**Evidence:** `branchManagementService.ts`, `20261124130000_align_branch_district_membership_architecture.sql`

The service loads districts, branches, profiles, branch membership summaries and leadership appointments. It calls RPCs:
- `create_district`
- `update_district`
- `delete_district`
- `create_church_branch`
- `update_church_branch`

The service does not directly insert/update branch or district rows for these mutations. The migration defines SECURITY DEFINER functions with an empty search path and checks authenticated identity, linked profile and effective branch-management permissions. District-scoped administrators are constrained to their assigned districts; church-wide permissions are required for district creation/deletion and selected church-wide designation operations.

The current TypeScript service does not pass every database-supported branch field. The UI/service contract therefore underuses the schema. The exact effective EXECUTE grants, RLS policies and privilege posture still need a complete replay-based audit against the canonical fresh-install baseline.

### 2.5 Main branch and district HQ constraints

**Evidence:** `20261124130000_align_branch_district_membership_architecture.sql`, `branch_district_membership_alignment.sql`

The migration replaces a global one-main-branch index with:
- One active HQ branch per district.
- One active standalone main branch where `district_id IS NULL`.

This supports multiple district HQ branches plus a separate standalone church main branch. It is not the same as a single global main branch across all branches. The current UI and naming do not make the difference sufficiently explicit. Product-owner confirmation is required before changing this model.

### 2.6 Leadership governance

**Evidence:** `BranchesAndDistrictsTab.tsx`, `branchManagementService.ts`, `branchGovernance.test.ts`

Branch and district leadership appointments are loaded and shown in the governance workspace. The UI supports appointing a member to a branch/district leadership position and ending an appointment. The test suite includes a scenario asserting that a leadership appointment does not change the person's portal role assignments and that ended appointments remain in history.

This is a valuable separation of operational leadership from application authorization. Full appointment validation, auditing and database security still require replay/test verification.

### 2.7 Bootstrap foundation

**Evidence:** `supabase/baseline/church-bootstrap.template.sql`

A church-specific bootstrap template inserts a singleton church settings record and an initial main branch if the corresponding record does not already exist, then creates the current financial year and periods. It is explicitly a placeholder template for a fresh database and warns not to run it against the development project. It does not create an Auth user or grant super_admin.

This is not an automated, validated setup wizard. Placeholder replacement, uniqueness, rerun behavior, and first-admin provisioning need a controlled documented process and disposable-database tests.

## 3. Gaps and verification requirements

| Area | Current finding | Assessment |
|---|---|---|
| Church profile persistence | `churchProfileService.ts` reads/writes localStorage key `faithconnect_church_profile_v1`; defaults contain fictional FaithConnect/US-style data. Database `church_settings` exists separately. | **Gap — competing sources of truth** |
| Church settings UI/write API | No canonical church-settings service/RPC or UI-to-table write path was established in reviewed files. | **Gap — not established** |
| Branch metadata | Schema supports code, country, phone, email and coordinates; current form/service contract omits several fields. | **Partial** |
| Branch lifecycle | DB status supports active/inactive/archived; current reviewed branch UI/service does not establish safe status transitions. | **Gap — not established** |
| District lifecycle | DB status supports active/inactive/archived; UI exposes delete, and RPC rejects deletion while branches remain. Full inactive/archive flow not established. | **Partial / gap** |
| District optionality | Nullable `district_id`; standalone branch support and assignment/detachment are covered by migration/tests. | **Implemented foundation** |
| Main branch semantics | Separate per-district HQ and standalone main uniqueness; no single global uniqueness rule across all branches. | **Decision required** |
| Branch/district scope security | Protected RPC and RLS helper foundations exist; complete grants, policies and replay evidence need audit. | **Implemented foundation; verification pending** |
| Scope resolution in UI | Client derives manageable district/branch IDs from assignments and role-permission rows; this is useful UX but cannot enforce security. | **Implemented foundation; verify parity with authoritative resolver** |
| Leadership appointments | Branch/district appointment UI/service and history-oriented tests exist; appointment must remain separate from portal role. | **Implemented foundation; verification pending** |
| Governance summaries | RPC returns branch member counts; service tolerates summary RPC errors and can fall back to profile-derived counts. | **Partial; verify privacy, accuracy and failure behavior** |
| Branch bootstrap | Placeholder SQL template exists; no completed setup wizard or fully validated idempotent first-run process established. | **Partial** |
| Cross-module branch ownership | Membership, finance, events/attendance and ministries contain branch/district scope concepts and integration migrations/tests. | **Implemented in parts; end-to-end scope audit pending** |
| Audit history | Timestamps and leadership appointment history exist; comprehensive audit trail for church/branch/district setting changes not established. | **Gap — not established** |
| Country/currency consistency | UI district default and bootstrap country differ; church settings includes base currency, branch model has country but no branch currency. | **Decision and consistency gap** |
| Runtime and database verification | Source contains tests, but this discovery pass did not execute them or run a fresh PostgreSQL 17 replay. | **Verification pending** |

## 4. Security and data-integrity risks to carry into planning

1. **Client-side scope is not enforcement.** `resolveActorBranchGovernanceScope` reads assignments and role-permission links to calculate UI affordances. Every protected mutation must remain guarded in database RPCs/RLS.
2. **Main designation ambiguity.** Current indexes allow one active district HQ per district plus one active standalone main branch. If the product requires exactly one global main branch, the current rule is insufficient.
3. **Hard deletion semantics.** District deletion currently requires all branches to be detached/reassigned and then deletes the district. Product requirements should prefer archive/status changes when historical references or auditability matter.
4. **Branch lifecycle absence.** Inactive/archived status exists in schema, but the reviewed service/UI does not provide a complete lifecycle workflow.
5. **Church profile split-brain.** localStorage-backed church profile and DB-backed church_settings are separate models. The canonical owner and migration/compatibility strategy must be decided.
6. **Field mismatch.** The service sends a limited branch payload while the database supports more metadata; defaults also disagree on country.
7. **Cross-module side effects.** Branch deactivation, archival, reassignment or district changes can affect member assignment, role scope, finance, attendance, events, ministries, welfare and reporting. Operations must be blocked or coordinated transactionally where required.
8. **Schema artifact vs live state.** `supabase/schema.sql`, migrations and bootstrap scripts are repository artifacts. They do not prove the same schema is deployed to any Supabase project.

## 5. Evidence inspected

- `BranchesAndDistrictsTab.tsx`
- `branchManagementService.ts`
- `churchProfileService.ts`
- `types.ts`
- `supabase/schema.sql`
- `supabase/migrations/20261124130000_align_branch_district_membership_architecture.sql`
- `supabase/tests/branch_district_membership_alignment.sql`
- `branchGovernance.test.ts`
- `supabase/baseline/church-bootstrap.template.sql`
- `docs/project/modules/BRANCH-GOVERNANCE-SETTINGS.md`

## 8. Product-owner decisions now confirmed

On 2026-12-04, the product owner approved the following rules. The implementation plan must treat them as requirements, not open questions:

- Districts remain optional; standalone branches are supported.
- Exactly one active church-wide main branch is required. Each district may have one distinct district HQ; district HQ is not another church-wide main branch.
- Branches use deactivation and archival rather than hard deletion after creation. Reactivation is controlled, authorized and audited.
- Branch-specific contacts, service times and locations are supported. Church identity and branding remain church-wide.
- Senior pastor text in church branding is descriptive only; formal leadership appointments remain separate.
- Setup is incomplete until one active church-wide main branch exists; bootstrap must be idempotent and validate minimum required fields.
- Church country and base currency are church-level settings. Branch country inherits by default and may be overridden; branch currency does not override church accounting base currency.
- Church administrators can view all governance audit history. District administrators can view only history for their assigned districts. Branch users do not gain broader audit access by default.

## 9. Assessment implications

These decisions resolve the product ambiguities, but they do not remove the technical gaps identified above. In particular:
- The current partial unique indexes do not establish exactly one active church-wide main branch when the main branch is assigned to a district. The schema and RPC contracts need a deliberate distinction between church main branch and district HQ.
- Branch-level service times and contact details need explicit persisted fields and UI/service contracts.
- Country inheritance/override needs deterministic validation; currency remains church-level.
- Deactivation/archive/reactivation must be implemented as guarded lifecycle transitions, not destructive delete operations.
- Church settings localStorage persistence must be reconciled with the database-backed singleton settings model.
- Bootstrap must validate required fields and main-branch uniqueness on a clean disposable database and on rerun.
- Audit events and read access must respect church/district scope.

## 10. Not performed in this assessment

- No application code or SQL migrations changed.
- No tests or build were run in this discovery pass.
- No disposable PostgreSQL database was provisioned or replayed.
- No live Supabase project was connected to, inspected or modified.
- No production deployment or runtime verification was performed.

## 11. Recommended next step

The detailed implementation plan is now the next discovery deliverable. It should sequence source-of-truth consolidation, schema/invariant changes, secure RPCs, branch lifecycle, UI/service completion, bootstrap, cross-module validation and security hardening before activating additional branches.
