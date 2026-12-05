# MEM-04 Completion Notes — Portal Access Integration with Authentication Module

## Overview

MEM-04 hardens the link between canonical `public.profiles` member directory records and Authentication (`auth.users` / `supabase.auth`), unifying invite/provision, resend (including optional pending-email updates), setup-token expiration handling, activation, suspension, reactivation, revocation, and external Auth user deletion unlinking (`ON DELETE SET NULL`), while preserving zero credential storage and zero role escalation during registration or portal provisioning.

---

## 1. Portal Lifecycle Contract & Security Boundaries

### Database & Edge Function Contract
- **Migration:** `/supabase/migrations/20261205000200_mem_04_portal_access_hardening.sql`
- **Edge Function:** `/supabase/functions/member-portal-access/index.ts`
- **CI Workflow:** `/.github/workflows/test-supabase-baseline-postgres.yml` (replays MEM-04 migration and `/supabase/tests/member-portal-lifecycle.sql`)

| Action | Allowed Current `portal_access_status` | Rules & Guarantees | Audit Event |
|---|---|---|---|
| `invite` | `not_invited` | Active, branch-assigned canonical profile required; valid unique email required; Auth identity linked via `auth_user_id`; transitions to `invited` | `member.portal_access.invite` |
| `resend` | `invited` | Requires `auth_user_id IS NOT NULL`; validates optional pending email change & uniqueness; re-sends email via `inviteUserByEmail` (or rotates setup token with 7-day expiry in mock mode) | `member.portal_access.resend` |
| `activate` | `suspended` | Only reactivates a `suspended` portal account; direct `'invited' -> 'active'` bypass by admins is rejected (`22023`) until user confirms email/password | `member.portal_access.activate` |
| `suspend` | `invited`, `active`, `suspended` | Transitions to `suspended`; preserves `auth_user_id`, `membership_status`, and `profile_role_assignments` | `member.portal_access.suspend` |
| `revoke` | `invited`, `active`, `suspended`, `not_invited` | Unlinks `auth_user_id` (deletes Auth user when present) and resets `portal_access_status = 'not_invited'` (including orphaned `'invited'`/`'suspended'` states after `ON DELETE SET NULL`), preserving canonical profile, membership status, and role assignments | `member.portal_access.revoke` |
| `invitation_accepted` | `invited` | Triggered via `email_confirmed_at` / `completePasswordSetup`; checks token expiry and `record_status = 'active'`; sets `portal_access_status = 'active'` | `member.portal_access.invitation_accepted` |

### Strict Invariants
1. **Single Canonical Person:** Portal provisioning links an Auth identity (`auth_user_id`) to an existing active, branch-assigned `profiles` row without creating duplicate directory records. Members without portal access require no email or Auth account.
2. **Zero Credential & Token Leakage on `profiles`:** Setup tokens, expiry timestamps, plaintext passwords, and temporary passwords are never persisted on `profiles` or returned from Edge Function responses.
3. **Zero Privilege Grants on Registration/Provisioning:** Self-signup and portal provisioning never assign application roles (`profile_role_assignments` / `primary_role` ignored/stripped); roles remain governed exclusively by RBAC assignment workflows.
4. **Archived & Suspended Blocking:** Archived (`record_status = 'archived'` / `membership_status = 'archived'`) and non-active portal records are rejected across provisioning, resend, status toggles, password setup, sign-in, and session profile loading.

---

## 2. Client Service, Mock Auth Parity & UI Workflows

- **`/supabaseClient.ts`:**
  - Extended `sanitizeProfileRecord` to strip `setup_token`, `setup_token_expires_at`, and `password` from `profiles` storage.
  - Added 7-day `setup_token_expires_at` enforcement in `completePasswordSetup`, `allowResend` + pending-email update support in `provisionPortalAccess`, `signUp` non-escalation and duplicate-email checks, `member.portal_access.revoke` audit logging in `revokePortalAccess`, and PostgreSQL-parity `authorize_member_portal_action` mock RPC RBAC checks.
- **`/memberService.ts`:**
  - Added exported `resendPortalInvitation(personId, options?: { email?: string })` wired to Edge Function `'resend'` in live mode and RBAC + token-rotation parity in mock mode.
  - Hardened `enablePortalAccess`, `updatePortalAccountStatus`, `disablePortalAccess`, and `updateUnifiedMember` against archived profiles and invalid `'invited' -> 'active'` activation bypasses.
- **`/App.tsx` & `/AdminDashboard.tsx`:**
  - Removed the self-registration `Member Role` escalation selector from `AuthCard` and added a clear non-production local mock-auth banner when `!supabaseAuthEnabled`.
  - Added `AuthRoutePage` & `AppShell` HashRouter query handling for `/auth?setup=...&email=...` activation links and normalized copied invite links.
  - Aligned mock `fetchProfile` status blocking (`record_status`, `membership_status`, and `portal_access_status !== 'active'`) with live Supabase Auth behavior.
  - Updated `DirectoryPage` (`App.tsx`) and `UsersTab` (`AdminDashboard.tsx`) to distinguish `Invitation Pending`, `Portal Active`, and `Portal Suspended`, prevent accidental `'invited' -> 'active'` status mutations on unrelated edits, and expose **Resend Invite** workflows across cards, desktop table rows, view modals, and edit modals (including pending email correction).

---

## 3. Verification Summary

- **Local verified checks:**
  - `bun test` (`memberService.integration.test.ts` + existing suites)
  - `bun scripts/build-supabase-baseline.mjs --check`
  - `npx tsc --noEmit` (filtered for membership/app modules)
  - `compile_applet` & `lint_applet`
- **Deferred Live Verification:**
  - Live remote Supabase Auth email delivery, Edge Function deployment, and live browser E2E against a hosted Supabase instance were not executed locally and remain queued for authorized environment verification (`/.github/workflows/test-supabase-baseline-postgres.yml` exercises the SQL contract in CI).
