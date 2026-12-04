# MEM-01 — Delta Dependency Inventory, Traceability Matrix, and Baseline Report

- **Work package:** `MEM-01 — Time-boxed delta inventory, traceability and baseline verification`
- **Plan baseline:** [MEMBERSHIP-IMPLEMENTATION-PLAN.md](../project/modules/MEMBERSHIP-IMPLEMENTATION-PLAN.md)
- **Prior baselines reconciled:**
  - [member-directory-phase-1-inventory.md](../architecture/member-directory-phase-1-inventory.md)
  - [MEM-INT-004-implementation-map.md](./MEM-INT-004-implementation-map.md)
  - [member-directory-rls-access-matrix.md](../security/member-directory-rls-access-matrix.md)
- **Execution date:** 2026-12-04
- **Validation rule:** Zero product/application code or SQL behavior was modified during `MEM-01`. Mock, build, static-check, and PostgreSQL 17 CI statuses are reported separately; no live Supabase connection or deployment occurred.

---

## 1. Delta Inventory vs. Prior Phase 1 / MEM-INT-004 Docs

### 1.1 Retired or Completed Since Prior Inventory

| Area | Prior Inventory Assumption (`2026-11-12` / `2026-11-24`) | Verified Current State on `main` | Disposition |
|---|---|---|---|
| `public.members` SQL table | Retained during transition; FKs on `ministry_members`, `member_transfers`, `event_registrations` | **Absent from `supabase/baseline/fresh_install.sql`** (and CI fails if `to_regclass('public.members') IS NOT NULL`). All canonical member FKs point to `public.profiles(id)`. | **Complete in SQL.** Only mock-migration fixture tests (`memberService.integration.test.ts:455–523`) and `supabaseClient.ts` load-time migrator still reference legacy `members` array cleanup. |
| `memberProfileSyncService.ts` | Dual-write sync helper to retire after consumer audit | Already a deprecated no-op (`syncLinkedMemberProfile()` does nothing); zero active callers remain. | Safe to remove in `MEM-02`/`MEM-08` cleanup after confirming no imports. |
| Directory write RPCs | Scoped RPCs pending or newly added | `create_member_profile` & `update_member_profile` implemented in `20261124014219` with JSON field allowlists, normalized advisory-locked email/phone uniqueness, and `guard_profile_direct_updates` trigger. | Preserve and harden in `MEM-02`/`MEM-03` (missing `audit_logs`, generic `membership_status` write, `branch_id IS NULL` lockout). |
| Portal access lifecycle | Pending end-to-end implementation | Implemented in `20261124021521` (`authorize_member_portal_action`, `complete_member_portal_action`, `trg_activate_member_portal_after_email_confirmation`, `profiles.auth_user_id ON DELETE SET NULL`) + Edge Function `supabase/functions/member-portal-access/index.ts`. | Preserve; verify resend/expiry edge cases & real-auth browser flow later (`MEM-04`, deferred real-auth). |
| Transfer & reconciliation | Transfer service & basic reconciliation pending details | Implemented across `20261124030904`, `032240`, `032413`, `032502`, `130000`, `150000`, `170000`: dual-branch `manage_member_transfers`, least-privilege `get_member_transfer_directory`, `cell_members` history (`status = 'transferred'`), `ministry_members` branch deactivation, and `leadership_appointments` auto-termination trigger. | Revalidate & extend in `MEM-05` (self-request policy, reject/cancel rationale persistence, `audit_logs`). |
| District permission scope | Listed as undecided | `private.has_permission` (`20261124021521:48`) & `20261124130000` already evaluate `district` scope (`a.scope_type = 'district' AND a.district_id = b.district_id`). | Confirm UI/reporting district enhancements in `MEM-02`/`MEM-07`. |

---

## 2. Canonical Read/Write Path & Consumer Inventory

### 2.1 UI & Service Paths Touching `public.profiles`

| Entry Point / File | Operation | Underlying Path (Live vs. Mock) | Enforcement / Drift Notes |
|---|---|---|---|
| `App.tsx` — `DirectoryPage` (`1995–2254`) | List & filter directory | Calls `getMembers()` (`memberService.ts`) | Loads full visible `profiles` + second `profile_role_assignments` query (no server pagination). Role filter (`2291`) uses single synthesized `p.primary_role` (defaults to `'member'` even for portal-less members). |
| `App.tsx` — `DirectoryPage` Add/Edit (`2054–2184`) | Staff create/update | Calls `registerUnifiedMember` / `updateUnifiedMember` | Still sets `'branch-1'` and `'Rev. Sarah Johnson'` form defaults (`2067, 2072, 2093, 2098`) and passes `primary_role: formRole` (`2130, 2161`). |
| `App.tsx` — `DirectoryPage` lifecycle (`2186–2253`) | Portal suspend / archive / enable / revoke | Calls `updatePortalAccountStatus`, `updateMembershipStatus`, `enablePortalAccess`, `disablePortalAccess` | Properly decoupled in `DirectoryPage`, unlike `AdminDashboard.tsx`. |
| `AdminDashboard.tsx` — Users Tab (`845–1056, 1510–2178`) | Staff list, create, edit, suspend, archive, portal enable | **Bypasses `getMembers()`** (`848`: raw `supabase.from('profiles').select('*')`); writes use `registerUnifiedMember`, `updateUnifiedMember`, `updatePortalAccountStatus`, `enablePortalAccess` | **Critical drift:** reads unmapped rows on mock `supabase`; filters/renders on legacy `user.status` (`803, 1044, 1051, 1107, 1651`); `handleSoftDelete` (`1050–1055`) calls `updatePortalAccountStatus(user.id, 'archived')`, **revoking portal login instead of archiving membership**; passes `portal_status: formStatus` on create (`978`); hardcodes `'branch-1'` & `'Rev. Sarah Johnson'` (`895, 902, 942, 949, 964, 1914`). |
| `App.tsx` — Member Profile `handleUpdate` (`12383–12426`) | Member self-service edit | Calls `updateUnifiedMember(profile.id, ...)` | **Broken:** overwrites edited `first_name`/`last_name` with `profile.first_name`/`profile.last_name` (`12410–12411`); live mode hits `update_member_profile` (requires `manage_members`!) and supplies milestone fields blocked by `guard_profile_direct_updates`. |
| `App.tsx` — Member Milestones `handleSaveMilestones` (`12428–12474`) | Member self-edit baptism/membership dates | Calls `updateUnifiedMember(profile.id, ...)` | **Broken in PostgreSQL:** ordinary member lacks `manage_members`, and `baptism_date`/`membership_date` are trigger-protected; hardcodes `'Rev. Sarah Johnson'` (`12436`). |
| `App.tsx` — Printable Member ID Card & Baptism Certificate (`12200–12381`) | Client print HTML | Reads `profile` in-memory | Member ID card falls back to `'member@faithconnect.church'` when `profile.email` is empty (`12362`). |
| `App.tsx` — Root `fetchProfile` (`13404–13465`) | Resolve signed-in user | Live: queries `supabaseDataClient.from('profiles')` by `auth_user_id`; Mock: queries `supabase.from('profiles')` | Live path enforces `portal_access_status === 'active' && record_status === 'active'` and reads `profile_role_assignments`; mock path checks legacy `data.status`. |
| `App.tsx:5301`, `RolesAndPermissionsTab.tsx:4`, `FinanceOfficerWorkspace.tsx`, `DepartmentRequisitionWorkspace.tsx`, `FinanceDocumentWorkflowWorkspace.tsx` | Picker/roster hydration | `getMembers()` (`memberService.ts`) | Uses canonical `profiles.id`. |
| `memberDirectoryService.ts` | Read-only directory mapper | `getDirectoryMembers()` | Minimal consumer footprint; wraps `mapCanonicalProfileToProfile`. |
| `memberTransferService.ts` + `MemberTransfersAdminTab.tsx` | Transfer directory, request, approve, reject, cancel | Calls `get_member_transfer_directory` & `manage_member_transfer` RPCs; reads `member_transfers` | Manager-driven UI only; `manage_member_transfer` also allows member self-request (`v_member.id = v_actor_profile_id`) with no member UI, no reject/cancel rationale persistence, and no `audit_logs`. |

### 2.2 `profiles`-Related `localStorage` & Mock Store Inventory

- **Mock DB & Auth stores (`supabaseClient.ts`):** `faithconnect_db_v2` (canonical `profiles`, `member_transfers`, roles, branches, etc.) and `faithconnect_auth_users_v2`. `sanitizeProfileRecord` (`831–849`) strips `temporary_password`, `login_email`, `has_login_credentials` on read/write; however `supabase.auth.createUser` (`2240–2256`) still constructs `primary_role`, `department_name`, `assigned_department` in its unlinked fallback branch.
- **Unrelated/adjacent `localStorage` keys audited (none are canonical member directory truth):** `fc_custom_categories` (`AdminDashboard.tsx`), `event_workspace_*` (`EventWorkspaceModal.tsx`), `faithconnect_dept_ledger_*` (`departmentLedgerService.ts`), `welfareContributionService.ts` passbook keys, `systemNotificationService.ts` per-profile UI read state, `churchProfileService.ts` settings cache, `fc_sidebar_collapsed` (`App.tsx`).

### 2.3 Canonical Person ID (`public.profiles.id`) Dependent Foreign Keys

Verified across `supabase/baseline/fresh_install.sql` and forward migrations (`20261124*`, `2026120*`):
- **Core & Governance:** `member_transfers.member_id`, `member_transfers.{requested_by_profile_id,approved_by_profile_id}`, `profile_role_assignments.profile_id`, `leadership_appointments.profile_id` (`20261124160000`), `audit_logs.actor_profile_id`, `profiles.baptized_by_profile_id`.
- **Ministries & Cells:** `ministry_members.member_id`, `ministries.leader_id` (`20261124180000`), `ministry_join_requests.{member_id,reviewed_by_id}` (`20261124200000`), `cell_members.member_id` (`20261124150000` `ON DELETE RESTRICT`), `cells.leader_id`.
- **Events & Attendance:** `event_registrations.member_id` (nullable for guests), `attendance_records.member_id`, `event_survey_responses.member_id`.
- **Welfare & Finance:** `welfare_cases.member_id`, `welfare_contributions.contributing_member_id`, `giving_records.member_id` / `journal_lines.profile_id`.
- **Live Broadcasting:** `streams.created_by_profile_id`, `stream_chat_messages.profile_id`, `stream_prayer_requests.profile_id`, `stream_stage_requests.profile_id`, `stream_stage_participants.profile_id`.
- **Not yet in schema (planned):** Households / household memberships (`MEM-06`).

---

## 3. Requirements-to-Code-to-Test Traceability Matrix

| Req Area (`MEMBERSHIP-REQUIREMENTS.md`) | Code & SQL Implementation | Mock / Unit / Integration Tests | PostgreSQL 17 SQL Tests | Current Gap / Disposition |
|---|---|---|---|---|
| **4.1 Canonical Directory & No-Email Registration** | `fresh_install.sql:127–164`; `memberService.ts`; `memberProfileMapper.ts`; `20261124014219` (`create_member_profile`, `update_member_profile`); `App.tsx` & `AdminDashboard.tsx` | `memberProfileMapper.test.ts`; `memberService.integration.test.ts` (passes) | `supabase/tests/member-directory-write-api.sql`; CI `profiles_scoped_read` & column grants | **Partial/Buggy:** `AdminDashboard` bypasses `getMembers()`; member self-service edit in `App.tsx` broken; `assert_unique_profile_contacts` blocks archived-member recycled contacts; no server pagination (`MEM-02`). |
| **4.1 Duplicate Contact Detection** | `private.assert_unique_profile_contacts` (`20261124014219:6–52`); mock `assertUniqueContactDetails` (`memberService.ts:272–297`) | `memberService.integration.test.ts:435–446` | `member-directory-write-api.sql:157–171` | Archived-profile collision & cross-branch existence disclosure need policy resolution (`MEM-02`). |
| **4.2 Membership Lifecycle & Audit** | `profiles.membership_status` + `record_status`; `memberService.updateMembershipStatus`; `App.tsx:2203`; `AdminDashboard.tsx:1050` | `memberService.integration.test.ts:355–390` | `member-directory-write-api.sql:115–128, 193–213` | **Gap:** `update_member_profile` mutates `membership_status` without audit logs/reason/transition matrix; `AdminDashboard.handleSoftDelete` wrongly revokes portal access; `branch_id IS NULL` blocked from updates (`MEM-03`). |
| **4.3 Optional Portal Access** | `20261124021521` (`authorize_member_portal_action`, `complete_member_portal_action`, confirmation trigger); `supabase/functions/member-portal-access/index.ts`; `supabaseClient.ts:2016–2280` | `memberService.integration.test.ts:61–276, 339–390` | `supabase/tests/member-portal-lifecycle.sql` | Core implemented; Edge Function + real Supabase Auth browser flow deferred; `createUser` mock fallback still writes unused fields (`MEM-04`). |
| **4.4 Member Transfers & Reconciliation** | `memberTransferService.ts`; `MemberTransfersAdminTab.tsx`; `20261124032502`, `130000`, `150000`, `170000` | `memInt004aArchitectureAlignment.test.ts` | `supabase/tests/member_transfer_lifecycle.sql`; `branch_district_membership_alignment.sql` | Self-request policy vs. missing member UI, rejection/cancel reason persistence, and `audit_logs` missing (`MEM-05`). |
| **4.5 Family & Households** | Descriptive `marital_status`/`marriage_date` fields only | None | None | **Not implemented.** Must resolve cross-branch visibility/edit PII rule before DDL (`MEM-06`). |
| **4.6 Reporting, Export & Print** | `App.tsx` printable ID card & baptism cert (`12200–12381`); `AdminDashboard.tsx` counts & event CSV (`7406`) | None for membership reports/print | `get_branch_governance_summaries` (`20261124130000`) | Hardcoded `'member@faithconnect.church'` fallback on ID card; member report catalogue & scoped CSV import/export pending scope sign-off (`MEM-07`). |
| **5 Cross-Module & Branch Scope** | `private.has_permission` (`20261124021521`, `130000`); `branchManagementService.ts`; `ministryMemberService.ts`; `eventRegistrationService.ts`; `generalWelfareService.ts` | `branchGovernance.test.ts`, `ministryRosterIntegration.test.ts`, `roleAssignmentScope.test.ts`, `permissionResolutionService.test.ts`, `memberGivingService.test.ts` | `ministry_roster_lifecycle.sql`, `event_registration_attendance_lifecycle.sql`, `welfare_case_campaign_lifecycle.sql` | Missing `CBM-08` branch-archival active-member guard contract (`MEM-08`). |

---

## 4. Baseline Test, Static Check, and Build Report

| Check | Exact Command Run (`Cwd: /app/applet`) | Environment | Result | Notes |
|---|---|---|---|---|
| **Application unit & integration suite** | `bun test` | Local workspace (mock Supabase + in-memory `localStorage`) | **PASS — 296 pass, 0 fail** (1,997 `expect()` calls across 37 files, including `memberProfileMapper.test.ts`, `memberService.integration.test.ts`, `memInt004aArchitectureAlignment.test.ts`, `permissionResolutionService.test.ts`, `roleAssignmentScope.test.ts`, `branchGovernance.test.ts`) | Exercises mock JS/TS logic only; does not execute live PostgreSQL RLS/triggers. |
| **Production bundle build** | `npm run build` (`vite build`) | Local workspace (Vite v6.4.5) | **PASS** (3,058 modules transformed, built in 36.22s -> `dist/assets/index-CkjkTfg0.js`) | Non-blocking chunk-size and `supabaseClient.ts` mixed import warnings only. |
| **TypeScript check** | `npx tsc --noEmit` | Local workspace (`tsconfig.json`, TypeScript ~5.8.2) | **FAIL (exit 2) — pre-existing external/finance errors only** | **0 errors in Membership files.** Failures come from unexcluded `browser-tests/*.pw.ts` & `playwright.config.ts` (no `@playwright/test`), `supabase/functions/*/index.ts` (Deno `Deno`/`npm:` globals), plus 2 pre-existing finance errors (`financeDashboardMetricsService.ts:34`, `mockFinanceRpc.ts:1139`). |
| **Disposable PostgreSQL 17 SQL suite** | Configured in `.github/workflows/test-supabase-baseline-postgres.yml` | GitHub Actions `postgres:17` | **Not run locally** (no Postgres/Docker daemon in applet container) | Verified SQL test coverage exists in `supabase/tests/member-directory-write-api.sql`, `member-portal-lifecycle.sql`, `member_transfer_lifecycle.sql`, `branch_district_membership_alignment.sql`, and baseline workflow assertions; must re-run in CI on future SQL edits. |
| **Real Supabase Auth / Live DB** | Out of scope per Section 6 | Deferred | **Not run (prohibited without authorization)** | Explicitly deferred. |

---

## 5. Prioritized Defect & Follow-Up List for `MEM-02`–`MEM-08`

1. **[P0 — `MEM-03`] `AdminDashboard.handleSoftDelete` revokes portal login on archive:** `AdminDashboard.tsx:1050–1055` calls `updatePortalAccountStatus(user.id, 'archived')` instead of `updateMembershipStatus` / archive lifecycle, deleting the auth link while leaving membership active.
2. **[P0 — `MEM-02`] Member self-service profile & milestone edits broken (`App.tsx:12383–12464`):** `handleUpdate` overwrites `first_name`/`last_name` with the old `profile` values, and both `handleUpdate` and `handleSaveMilestones` route through `updateUnifiedMember()` -> `update_member_profile` (requires `manage_members`) and send trigger-protected milestone fields.
3. **[P0 — `MEM-02`] `AdminDashboard.tsx:848` bypasses `getMembers()` & uses legacy `user.status`:** Raw `supabase.from('profiles').select('*')` skips `mapCanonicalProfileToProfile` and filters/renders on `user.status` (`803, 1044, 1051, 1107, 1651`), which does not exist on canonical `public.profiles`.
4. **[P1 — `MEM-03`] Missing `audit_logs` & unguarded `membership_status` on member writes:** `create_member_profile` and `update_member_profile` (`20261124014219`) write zero `audit_logs` rows, `update_member_profile` allows changing `membership_status` directly without reason/effective date/transition validation, `record_status` vs. `membership_status = 'archived'` semantics are split, and `branch_id IS NULL` records are locked out of updates (`20261124014219:305`).
5. **[P1 — `MEM-02`/`MEM-09`] Mock vs. Postgres authorization parity & legacy form/card defaults:** Mock `memberService.ts` writes skip branch/scope permission checks; `App.tsx` / `AdminDashboard.tsx` still contain `'branch-1'`, `'Rev. Sarah Johnson'`, `primary_role` pass-throughs, and `'member@faithconnect.church'` print fallback (`App.tsx:12362`).
6. **[P1 — `MEM-05`] Transfer rationale & audit gaps:** `manage_member_transfer` does not persist reject/cancel rationale or write `audit_logs`, and member self-request capability (`v_member.id = v_actor_profile_id`) has no settled UI/policy decision.
7. **[P1 — `MEM-02`] Duplicate contact vs. archived profiles & pagination:** `assert_unique_profile_contacts` blocks recycled email/phone even on archived profiles; `getMembers()` loads all visible rows unpaginated.
8. **[P2 — `MEM-06` / `MEM-08`] Policy gates before implementation:** Cross-branch household visibility/edit PII projection rules (`MEM-06`) and `CBM-08` branch deactivation/archival member-ownership check (`MEM-08`) need design sign-off in their respective packages.
