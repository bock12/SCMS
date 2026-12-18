# ADR-0003: Initial System Setup and Church Onboarding Architecture

- **Status:** Accepted — implemented locally; pending PostgreSQL 17 CI replay and live deployment
- **Date:** 2026-12-18
- **Related:** [ADR-0001 — Unified Member Directory](ADR-0001-unified-member-directory.md), [ADR-0002 — Server-Side Member Directory Authorization](ADR-0002-server-side-member-directory-authorization.md), [SETUP.md](../../SETUP.md), [Church & Branch Implementation Plan](../project/modules/CHURCH-BRANCH-IMPLEMENTATION-PLAN.md)

## Context

SCMS uses a single unified, live-Supabase-only browser client (`supabaseIntegration.ts` / `supabaseClient.ts`). Public sign-ups and anonymous sign-ins are disabled (`enable_signup = false`, `enable_anonymous_sign_ins = false` in `supabase/config.toml`), and the legacy demo-account provisioning endpoint (`scms-dev-demo-accounts`) is retired (HTTP 410).

Previously, a fresh installation required manually editing and executing two SQL templates (`supabase/baseline/church-bootstrap.template.sql` followed by `supabase/baseline/first-admin-bootstrap.template.sql`) before the first administrator could sign in, with no guided application onboarding flow, no persistent draft state, and no explicit installation-completion lock. Meanwhile, `churchProfileService.ts` still retained browser-local defaults separate from the canonical `public.church_settings` singleton table.

To support clean, auditable, repeatable fresh deployments for any church without modifying application code, SCMS separates **identity establishment** from **church configuration**.

## Decision

Adopt the following permanent five-stage initial setup architecture for SCMS:

```text
Supabase Auth
  → Trusted First-Admin Bootstrap (pending setup authority only)
  → First Administrator Login (gated to /setup)
  → 6-Step Church Onboarding Wizard (database-backed drafts)
  → Atomic Server-Side Initialization (RPC + permanent lock + audit log)
  → SCMS Dashboard (/portal)
```

The onboarding wizard is a permanent architectural component of SCMS. Church-specific and administrator-specific details are **never** hardcoded into application source code, the baseline schema, or migrations; instead, an installer supplies them during Phase 1 bootstrap as editable initial values so any future church can reuse the exact same codebase and installation workflow.

---

## Lifecycle Phases

### Phase 1: Create & Provision the First Administrator (Trusted Bootstrap)

1. Apply `supabase/baseline/full_schema_install.sql` to a fresh PostgreSQL 17 Supabase project.
2. An authorized project operator creates or invites the first administrator directly in **Supabase Dashboard → Authentication → Users** and copies their Auth User UUID.
3. The operator edits the placeholders in `supabase/baseline/first-admin-bootstrap.template.sql` (supplying the Auth UUID, verified email, full name, and optional editable church default values for the onboarding form) and executes it once via a privileged database session (Supabase SQL Editor or `psql`).

**Important invariants:**
- Creating a Supabase Auth user alone **never** links a profile, grants setup authority, or assigns `super_admin`. The existing `on_auth_user_created` / `public.handle_new_user()` trigger ignores Auth users without `raw_app_meta_data.provisioned_profile_id` and continues to require `branch_id IS NOT NULL` for ordinary member invitations.
- The bootstrap script refuses to run if placeholder values remain, if setup is already `completed`, if any active `super_admin` assignment already exists, if `auth.users` has no row for the supplied UUID, or if the supplied email does not match `auth.users.email` (case-insensitive).
- The bootstrap script creates/links a **pending** `public.profiles` row with `branch_id = NULL`, `portal_access_status = 'invited'`, `record_status = 'active'`, and **no** `profile_role_assignments` row yet. The administrator holds setup-only authority (via `bootstrap_auth_user_id` on the singleton setup record) until Phase 4 commits atomically.
- The script records an audit entry (`system.bootstrap_admin.provisioned`).
- `supabase/baseline/church-bootstrap.template.sql` remains available strictly for non-interactive/scripted recovery workflows, not as a prerequisite for Phase 1.

### Phase 2: First Login & Route Gating

When an authenticated user loads SCMS (or completes login on `/auth`):

- The client queries `public.get_initial_setup_status()` before entering `/portal/*`.
- **Provisioned bootstrap admin while setup is incomplete (`pending_setup` / `in_progress`):** redirected immediately to `/setup`. Direct navigation to `/portal` or any `/portal/*` route redirects back to `/setup`. Because the user holds no `super_admin` role assignment and `portal_access_status` is still `'invited'`, database RLS and existing RPCs also reject operational calls even if invoked directly outside the UI.
- **Any other authenticated user while setup is incomplete:** signed out and shown a generic message stating that initial system setup is pending completion by the installation administrator. No draft payload, administrator identity, or church details are returned.
- **After setup is `completed`:** normal `/portal/*` routing applies, and visiting `/setup` redirects to `/portal`.
- **Unauthenticated visitors:** `/setup` redirects to `/auth`; public website routes remain fail-closed read-only public projections.

### Phase 3: Church Onboarding Wizard (`/setup`)

A permanent 6-step guided flow with editable initial values loaded from the server-side bootstrap draft:

| Step | Section | Fields / Behavior |
|---|---|---|
| 1 | **Church profile** | Church name, optional subtitle, logo (validated URL or uploaded raster image), email, phone, address, city, optional website/mission |
| 2 | **Main branch** | Main branch name, branch code (defaults to `MAIN`), address, city, state/region, phone, email |
| 3 | **Regional structure** | Country, optional districts list (name, optional region/description), optional assignment of the main branch to one of those districts, optional organizational structure notes |
| 4 | **System preferences** | Base currency (ISO 4217 code from `public.currencies`), IANA timezone, date format (`DD/MM/YYYY`, `MM/DD/YYYY`, `YYYY-MM-DD`), initial financial year (see Open Items regarding calendar vs. custom fiscal year) |
| 5 | **Review** | Read-only summary of all entered configuration with jump-back links to edit any step before final confirmation |
| 6 | **Completion** | Calls the atomic initialization RPC, shows confirmation summary (plus reminder of post-setup finance tasks such as chart of accounts, funds, and approval policies), and navigates into `/portal` |

**Draft persistence & resume:**
- Drafts are stored server-side on the singleton setup row via `public.save_initial_setup_draft(p_step, p_draft)` (not in shared/unprotected browser storage), allowing the provisioned administrator to sign out, switch devices, and resume at the saved step.
- Draft reads and writes are restricted strictly to `auth.uid() = bootstrap_auth_user_id` while status is `pending_setup` or `in_progress`.

### Phase 4: Atomic Server-Side Database Initialization

Confirming Step 5 executes a single `SECURITY DEFINER` RPC (`public.complete_initial_church_setup(p_payload, p_idempotency_key)`) with `SET search_path = ''`, executing inside one PostgreSQL transaction:

1. **Serialize & lock:** Acquire a row lock (`SELECT ... FOR UPDATE`) on the singleton `system_installation_setup` row (`id = 1`).
2. **Idempotent replay check:** If `status = 'completed'`, `completed_by_auth_user_id = auth.uid()`, and `p_idempotency_key` matches the recorded key, return the completed summary cleanly (handles network timeouts after commit). Otherwise, if `status = 'completed'`, raise an authorization error (`42501`).
3. **Verify caller:** Require `auth.uid() IS NOT NULL`, `auth.uid() = bootstrap_auth_user_id`, `status IN ('pending_setup', 'in_progress')`, and a matching `public.profiles` row (`id = bootstrap_profile_id`, `record_status = 'active'`, `portal_access_status IN ('invited', 'active')`).
4. **Validate input strictly:** Enforce allowlisted JSON keys, required non-blank fields, length limits, email/phone format, URL scheme safety (no `javascript:`, `vbscript:`, or untrusted markup), active currency code in `public.currencies`, valid timezone string, allowed date format enum, and valid financial year bounds.
5. **Upsert church configuration:** Insert or update `public.church_settings` (`id = 1`) including `timezone`, `date_format`, and `financial_year_start_month`.
6. **Upsert optional districts:** Deduplicate case-insensitively against `uq_districts_active_name` (`lower(name) where status = 'active'`).
7. **Upsert main branch:** Create or reuse the single active main branch (`is_main_branch = true`, code `MAIN`, guarded by `uq_church_branches_one_active_main` and `uq_church_branches_code`), linking `district_id` if chosen.
8. **Activate & link administrator:** Update `bootstrap_profile_id` in `public.profiles` to set `branch_id = main_branch_id`, `portal_access_status = 'active'`, `membership_status = 'active'`, `record_status = 'active'`, and optional edited first/last name or phone. Keep `auth_user_id` and login `email` locked to the verified Auth account. *(Permitted through `private.guard_profile_direct_updates()` because the RPC runs as its trusted `SECURITY DEFINER` owner.)*
9. **Assign church-wide Super Admin:** Idempotently insert one active `public.profile_role_assignments` row linking `bootstrap_profile_id` to active `public.roles(name = 'super_admin')` with `scope_type = 'church'`, `branch_id = NULL`, `district_id = NULL`.
10. **Initialize financial year & periods:** Idempotently insert the selected `public.financial_years` row and its 12 monthly `public.financial_periods` rows (`status = 'open'`).
11. **Mark setup completed:** Update `system_installation_setup` to `status = 'completed'`, `completed_at = now()`, `completed_by_profile_id`, `completed_by_auth_user_id`, `last_idempotency_key`, and clear `draft_payload` (`'{}'::jsonb`).
12. **Write audit log:** Insert `system.initial_setup.completed` into `public.audit_logs` with `actor_profile_id`, `branch_id = main_branch_id`, `entity_type = 'church_settings'`, and non-sensitive summary details (church name, main branch code, district count, currency, timezone, financial year).

Because PostgreSQL runs the entire function atomically, any validation or constraint failure rolls back all partial changes, leaving the saved draft intact for retry without duplicate records.

---

## Schema Additions & Existing-Database Compatibility

When implemented, the migration will introduce:

- **`public.system_installation_setup` (singleton, `id smallint primary key default 1 check (id = 1)`):**
  - Columns: `status` (`'pending_admin' | 'pending_setup' | 'in_progress' | 'completed'`), `bootstrap_auth_user_id uuid unique`, `bootstrap_profile_id uuid unique references public.profiles(id) on delete set null`, `current_step smallint not null default 1 check (current_step between 1 and 6)`, `draft_payload jsonb not null default '{}'::jsonb`, `last_idempotency_key uuid`, `provisioned_at timestamptz`, `completed_at timestamptz`, `completed_by_profile_id uuid references public.profiles(id) on delete set null`, `completed_by_auth_user_id uuid`, `created_at`, `updated_at`.
  - RLS enabled; **all** direct privileges revoked from `PUBLIC`, `anon`, and `authenticated`.
- **`public.church_settings` additions:** `timezone text not null default 'UTC'`, `date_format text not null default 'DD/MM/YYYY' check (date_format in ('DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'))`, `financial_year_start_month smallint not null default 1 check (financial_year_start_month between 1 and 12)`, `regional_structure_notes text`.
- **`public.currencies` baseline expansion:** Seed common ISO 4217 currencies (retaining `SLE` as the baseline default) so non-Sierra Leone installations can select their base currency during Step 4 without failing the foreign key.
- **RPCs (`SECURITY DEFINER`, `SET search_path = ''`, execute granted to `authenticated` only):**
  - `public.get_initial_setup_status()`
  - `public.save_initial_setup_draft(p_step smallint, p_draft jsonb)`
  - `public.complete_initial_church_setup(p_payload jsonb, p_idempotency_key uuid)`
- **Existing-installation backfill:** If `public.church_settings (id = 1)`, an active main `public.church_branches` row, and an active church-scoped `super_admin` assignment already exist when the migration runs (such as `SCMS-Development`), seed the singleton row directly as `status = 'completed'` so existing deployments are never locked behind the wizard. Otherwise seed `status = 'pending_admin'`.
- **Church profile source of truth:** Align client startup loading so `public.church_settings` takes precedence over legacy browser-local defaults in `churchProfileService.ts` once setup is complete.

---

## Security Rules & Enforcement Matrix

| Rule | Enforcement mechanism |
|---|---|
| 1. Only the provisioned first admin can complete setup | `bootstrap_auth_user_id = auth.uid()` checked inside locked `SECURITY DEFINER` RPCs; direct table access revoked; non-bootstrap users receive no draft or setup details. |
| 2. Only one initial setup can be completed per installation | Singleton table (`id = 1` check), `FOR UPDATE` serialization lock, and permanent rejection once `status = 'completed'` (except exact idempotent replay by the completing user). |
| 3. Setup cannot create another Super Admin via public registration | `enable_signup = false`; `handle_new_user()` ignores unprovisioned sign-ups; bootstrap SQL rejects when `completed` or any active `super_admin` exists; completion RPC only assigns `super_admin` to `bootstrap_profile_id` once. |
| 4. Church & admin identity cannot be altered via setup after completion | Draft and completion RPCs permanently reject once `status = 'completed'`; post-setup changes require standard authorized admin workflows (per ADR-0002 and `BRANCH-API-001`). Login email and `auth_user_id` remain immutable in the completion RPC. |
| 5. Halfway failure is safe to resume without duplicates | Single-transaction rollback on failure, idempotent unique-key checks (`id = 1`, `MAIN`, `lower(name)`, `year_number`, role-assignment existence), server-side draft retention, and `p_idempotency_key` replay handling. |
| 6. No personal data or credentials hardcoded in reusable code | First-installation admin and church details are injected strictly via the edited bootstrap SQL at deployment time (or environment), never hardcoded in app components or baseline migrations. |

---

## Resolved Implementation Decisions

1. **Financial year model (Step 4):** Initializes a **calendar year** (`Jan 1` – `Dec 31` with 12 open monthly periods), preserving the existing `financial_years.financial_year_calendar_dates` constraint (`financial_year_start_month = 1`).
2. **Logo storage (Step 1):** Uses the dedicated `scms-public-branding` Supabase Storage bucket (public read; insert/delete restricted to `private.is_bootstrap_setup_admin()` or `private.is_super_admin()`; raster-only `image/png`, `image/jpeg`, `image/webp` up to 2 MiB stored under `logo/<uuid>.<ext>`, no SVG) or a validated `https://` URL.
3. **Initial installation defaults & reusability:** `supabase/baseline/first-admin-bootstrap.template.sql` contains only generic placeholders plus an optional `v_initial_draft` JSONB block for editable pre-filled wizard defaults. No personal names, emails, or Auth UUIDs are committed in application code, templates, or migrations.

## Planned Verification (When Implemented)

- Disposable PostgreSQL 17 SQL security & lifecycle test covering: `pending_admin` → bootstrap → `pending_setup` → draft save/resume → non-bootstrap denial → `anon` denial → direct table DML denial → rollback/no-duplicate retry → atomic completion → idempotent replay → post-completion lock → existing-database backfill → re-running bootstrap after completion rejected.
- Updated `scripts/build-supabase-fresh-install.mjs`, `supabase/baseline/full_schema_install.sql`, `supabase/baseline/migration-manifest.json`, and `scripts/check-supabase-connectivity.mjs`.
- Automated unit tests and build verification (`bun test`, `tsc --noEmit`, `bun run build`).
