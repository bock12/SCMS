# MEM-03 Completion Notes — Membership Lifecycle, Archive Semantics & Audit Integrity

## Overview

MEM-03 unifies `profiles.membership_status` (`active | inactive | suspended | transferred | archived`) and `profiles.record_status` (`active | archived`), locks down hard deletions and direct status bypasses, isolates membership lifecycle actions from portal login controls, records immutable audit trail events for every member profile and lifecycle mutation, and brings both the Directory UI and Admin Congregation UI into compliance.

---

## 1. Authoritative State-Transition Matrix & Invariants

### Database Invariant
- `profiles` enforces `profiles_membership_record_status_sync_chk`:
  `(membership_status = 'archived') = (record_status = 'archived')`
- A `BEFORE DELETE` trigger (`trg_profiles_prevent_hard_delete`) rejects row deletions on `public.profiles` for `anon` and `authenticated` roles (`42501`).

### Allowed Transitions (`public.update_member_membership_status`)
| Current `membership_status` | Allowed Targets | Requirements |
|---|---|---|
| `active` | `inactive`, `suspended`, `archived` | `suspended` / `archived` require non-empty `reason` (`<= 500` chars) |
| `inactive` | `active`, `suspended`, `archived` | `suspended` / `archived` require non-empty `reason` |
| `suspended` | `active`, `inactive`, `archived` | `archived` requires non-empty `reason` |
| `transferred` | `active`, `inactive`, `archived` | Must be restored to `active` or `inactive` before `suspended`; `archived` requires `reason` |
| `archived` | `active`, `inactive` | Requires non-empty `reason`; validates active contact uniqueness (`email` / `phone`) before restoring; direct `archived -> suspended` is blocked |

### Universal Rules
- **No-op rejection:** Transitioning to the current `membership_status` raises an error (`22023`).
- **Transfer workflow exclusivity:** Direct transition to `'transferred'` is always rejected (`42501`); transfers must use the approved member transfer workflow.
- **Effective date:** `p_effective_date` defaults to `CURRENT_DATE` and cannot be in the future (`> CURRENT_DATE`).
- **Generic profile edit lockdown:** `public.update_member_profile` no longer accepts `membership_status` or `record_status`.
- **RBAC:** Caller must hold `manage_members` on the member's branch (or church scope when `branch_id IS NULL`).
- **Dependent preservation:** Archiving or restoring never deletes `auth_user_id`, `portal_access_status`, `profile_role_assignments`, `ministry_members`, or `member_transfers`.

---

## 2. Immutable Audit Trail Events (`public.audit_logs`)

All three member write RPCs record append-only events (`entity_type = 'member_profile'`):
- `member.profile.created` (from `create_member_profile`)
- `member.profile.updated` (from `update_member_profile`, including `changed_fields` and old/new `changes` diff)
- `member.membership_status.archived` (from `update_member_membership_status` when moving to `archived`)
- `member.membership_status.restored` (from `update_member_membership_status` when restoring from `archived`)
- `member.membership_status.updated` (from `update_member_membership_status` for all other valid transitions)

---

## 3. Portal vs. Membership Decoupling & UI Alignment

- **`AdminDashboard.tsx` (`UsersTab`):**
  - Replaced legacy `handleSoftDelete` (which previously mutated `portal_access_status` via `updatePortalAccountStatus`) with a dedicated Archive / Restore Membership confirmation modal wired to `updateMembershipStatus` with required reason and non-future effective date.
  - Separated labels cleanly (`Suspend Login` / `Restore Login` for portal access vs. `Archive Membership Record` / `Restore Membership Record` for church membership), and disabled invalid Edit-modal transitions (`archived -> suspended` without prior restore; direct `transferred`).
  - Added conditional Status Change Reason and Effective Date inputs when changing `membership_status` in the Edit modal.
- **`App.tsx` (`DirectoryPage`):**
  - Wired Archive / Restore card actions to a dedicated confirmation modal collecting reason and non-future effective date.
  - Added Status Change Reason and Effective Date inputs in Section 2 when `membership_status` changes during member editing, and disabled `suspended` when editing an `archived` record.

---

## 4. Verification Summary

- **Local verified checks:**
  - `bun test` (unit + integration tests covering mapper exclusions, MEM-03 state transitions, archive/restore contact collisions, dependent history & portal preservation, hard-delete protection, RBAC, and audit log emission).
  - `bun scripts/build-supabase-baseline.mjs --check`
  - `compile_applet` & `lint_applet`
- **CI PostgreSQL 17 SQL verification (not executed against a live local Postgres instance here):**
  - `/.github/workflows/test-supabase-baseline-postgres.yml` applies `/supabase/migrations/20261205000100_mem_03_membership_lifecycle_and_audit.sql` and runs `/supabase/tests/member-directory-write-api.sql` (`$tests$`, `$mem03_hardening$`, `$mem03_unauthorized$`, `$mem03_lifecycle$`, and `$mem03_dependent_and_audit_immutability$`).
