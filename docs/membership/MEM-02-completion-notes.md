# MEM-02 Completion Notes — Canonical Directory, Staff Writes, and Self-Service Edit Separation

**Date:** 2026-12-04  
**Track:** Membership Module (`MEM-02`) per `docs/project/modules/MEMBERSHIP-IMPLEMENTATION-PLAN.md`

---

## 1. Summary of Changes

### Database & SQL Regression Suite
- **Migration (`supabase/migrations/20261204000100_mem_02_directory_self_service_and_pagination.sql`):**
  - Updated `private.assert_unique_profile_contacts` to ignore archived records (`record_status = 'archived'` or `membership_status = 'archived'`) and return generic, non-PII duplicate contact error messages.
  - Updated `public.update_member_profile`:
    - Legacy `branch_id IS NULL` profiles can now be edited by church-wide `manage_members` actors (`p_branch_id IS NULL`), while remaining blocked for branch- and district-scoped actors.
    - Allows one-time initial active branch assignment when `existing.branch_id IS NULL` (verifying `church_branches.status = 'active'` and actor `manage_members` scope on the target branch), while keeping non-null branch moves locked to `manage_member_transfer`.
    - Keeps staff `update_member_profile` strictly scoped to `manage_members`.
  - Added `public.update_self_profile(p_member jsonb)`:
    - Strictly permits an authenticated user (`auth_user_id = auth.uid()`) to update only their own 8 allowed self-service fields (`first_name`, `last_name`, `phone`, `gender`, `avatar_url`, `date_of_birth`, `marital_status`, `marriage_date`).
    - Rejects protected staff, milestone, branch, role, or email fields with `42501`, clears `marriage_date` unless `marital_status = 'Married'`, and enforces active contact uniqueness for phone edits.
  - Added `public.search_member_directory(...)`:
    - Server-side paginated directory search and filtering (`search`, `membership_status`, `portal_access`, `branch_id`, `district_id`, `standalone_only`, `baptism_filter`, `role_id`, `role_name`, `show_archived`, `limit`, `offset`) returning deterministic page slices plus summary totals (`total_count`, `visible_total`, `portal_enabled_total`, `baptized_total`).
- **CI & SQL Regression Tests:**
  - Updated `.github/workflows/test-supabase-baseline-postgres.yml` to apply migration `20261204000100`.
  - Expanded `supabase/tests/member-directory-write-api.sql` with `$mem02_*$` test blocks covering self-service field enforcement, church-wide vs. scoped `branch_id IS NULL` editing, initial active vs. inactive branch assignment, archived contact reuse, and `search_member_directory` pagination/filtering.

### Services, Mapper, and Mock Parity
- **`memberProfileMapper.ts`:** Added `SELF_SERVICE_PROFILE_FIELDS`, `SelfProfileUpdateInput`, and `mapSelfProfileInputToCanonicalUpdate`.
- **`memberService.ts`:**
  - Added `getMembersPage` (backed by `search_member_directory` in live mode and signed-in mock mode, with unauthenticated unit-test fallback).
  - Added `updateSelfProfile` (backed by `update_self_profile` in both live and mock modes, enforcing authenticated ownership and rejecting protected keys).
  - Aligned `assertUniqueContactDetails` to exclude archived records and emit non-PII messages.
  - Aligned signed-in mock `registerUnifiedMember`, `updateUnifiedMember`, and `updateMembershipStatus` with PostgreSQL RPC authorization, inactive-branch rejection, and initial `branch_id: null` assignment semantics, and removed runtime `primaryRole` forwarding to `provisionPortalAccess`.
- **`supabaseClient.ts`:**
  - Granted `manage_members` to `pastor` in `initialRolePermissions` (matching live database baseline).
  - Implemented `.range(from, to)` on `LocalQueryBuilder` and mock RPC parity handlers for `create_member_profile`, `update_member_profile`, `update_self_profile`, and `search_member_directory`.

### UI Updates (`App.tsx` & `AdminDashboard.tsx`)
- **`App.tsx` (`DirectoryPage` & `ProfilePage` & root `fetchProfile`):**
  - Migrated `DirectoryPage` to paginated `getMembersPage` (`pageSize = 24`), debounced search, `loadError` retry banner, and pagination controls; removed `'branch-1'` and `'Rev. Sarah Johnson'` defaults; removed misleading `Portal Role` selector/`primary_role` writes; locked branch select when `editingPerson.branch_id !== null` (allowing initial branch assignment when `branch_id === null`).
  - Updated `ProfilePage` to save personal/marital edits via `updateSelfProfile`, removed `Edit Milestones` self-service mutation controls, removed fabricated default dates (`1996-10-30`, `2021-10-25`, `2022-10-17`, `2022-05-01`) and placeholder strings, loaded ministry affiliations canonically, and updated `handlePrintCertificate` / Baptism button availability.
- **`AdminDashboard.tsx` (`UsersTab`):**
  - Migrated `UsersTab` from bare `supabase.from('profiles').select('*')` and legacy `user.status` checks to paginated `getMembersPage` (`pageSize = 25`), canonical `membership_status` + `portal_access_status` + branch filters, error/retry UI, and pagination controls.
  - Removed `'branch-1'` and `'Rev. Sarah Johnson'` form defaults, omitted `portal_status` on portal-disabled registration, and disabled direct branch edits on members who already have a `branch_id`.

---

## 2. Legacy Compatibility Retirement List & Evidence

| Retired / Consolidated Artifact | Action Taken | Verification Evidence |
| --- | --- | --- |
| `memberProfileSyncService.ts` | **Deleted** (obsolete wrapper calling legacy direct sync) | `grep -rn "memberProfileSyncService" .` returns 0 matches. |
| `memberDirectoryService.ts` duplicate `select('*')` query | **Consolidated** to delegate directly to canonical `getMembers()` | `memberDirectoryService.ts` imports `getMembers` from `./memberService` with no direct table reads. |
| Directory form `primary_role` selector & pass-through | **Removed** from `App.tsx` `DirectoryPage` and `provisionPortalAccess` calls in `memberService.ts` | Role management remains exclusively on `profile_role_assignments`. |
| Hardcoded member defaults (`'branch-1'`, `'Rev. Sarah Johnson'`, `'member@faithconnect.church'`, fallback milestone dates) | **Removed** from `DirectoryPage`, `ProfilePage`, and `AdminDashboard.tsx` `UsersTab` | Grep over `DirectoryPage`, `ProfilePage`, `UsersTab`, and `memberService.ts` returns 0 matches for hardcoded fallback dates or default pastor strings. |
| `ProfilePage` `Edit Milestones` modal (`handleSaveMilestones`) | **Removed**; milestones are strictly read-only on `ProfilePage` | Replaced with staff-managed notice and `updateSelfProfile` for personal profile fields only. |

---

## 3. Verification Scope
- **Local Verification (Bun Mock Runtime + Vite + TypeScript):**
  - Covers `memberProfileMapper.test.ts`, `memberService.integration.test.ts`, full `bun test` suite, `vite build`, and TypeScript diagnostics across edited modules.
- **PostgreSQL 17 CI Verification (`.github/workflows/test-supabase-baseline-postgres.yml`):**
  - Local container has no PostgreSQL/Docker runtime; migration `20261204000100_mem_02_directory_self_service_and_pagination.sql` and `supabase/tests/member-directory-write-api.sql` (`$mem02_*$`) are verified in the GitHub Actions PostgreSQL 17 baseline workflow.
