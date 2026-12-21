# Live Supabase Setup & Initial Onboarding Runbook

This guide provides the complete step-by-step process for deploying **SCMS / FaithConnect** onto a live **Supabase (PostgreSQL 17)** project using the unified live-Supabase-only client and the permanent 6-step onboarding architecture (see [ADR-0003](../architecture/ADR-0003-initial-system-setup-and-onboarding.md) and [SETUP.md](../../SETUP.md)).

> **Security reminder:** Never commit personal administrator details, Auth UUIDs, `service_role` keys, `sb_secret_*` keys, or database passwords into the repository.

---

## Phase 1: Prepare Your Supabase Project

- [ ] Create or open your **Supabase project** running **PostgreSQL 17**.
  - Note: `.env.example` and `supabase/config.toml` currently reference project ID `fpzcwetpcwswhxmyeqzh`. If deploying to a different project, replace that project ID or pass `--project-ref` when using the Supabase CLI.
- [ ] In **Supabase Dashboard → Project Settings → API**, copy:
  - **Project URL** (`https://<project-ref>.supabase.co`)
  - **Publishable key** (or legacy **anon** public key)
- [ ] Keep **secret keys** strictly server-side:
  - Only browser-safe public values belong in `VITE_*` variables.
  - **Never** place a `service_role` key, `sb_secret_*` key, or database password in frontend code, `.env.local`, or hosting `VITE_*` environment variables. SCMS automatically blocks secret keys detected in browser configuration.

---

## Phase 2: Install the Database Schema

Choose **Option A** for a brand-new database or **Option B** for an existing SCMS database.

### Option A: Brand-new Supabase database (recommended)

- [ ] *(Optional sanity check)* Verify the single-file install script is current:
  ```sh
  bun scripts/build-supabase-fresh-install.mjs --check
  ```
- [ ] Run **`supabase/baseline/full_schema_install.sql`** once against your **fresh** database using either the **Supabase Dashboard → SQL Editor** or `psql`:
  ```sh
  psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/baseline/full_schema_install.sql
  ```

This single file installs all 122 ordered migrations, including tables, Row Level Security (RLS) policies, RPC functions, ISO 4217 currencies, the initial-setup singleton (`public.system_installation_setup`), and three Storage buckets:

| Storage Bucket | Access Model | Purpose |
| --- | --- | --- |
| `scms-finance-private` | Private | Finance document attachments |
| `scms-public-audio` | Public read, `super_admin`-only write/delete | Published sermon audio files |
| `scms-public-branding` | Public read, write/delete restricted to pending bootstrap admin (during setup) or active `super_admin` | Church branding logos (PNG/JPG/WebP up to 2 MiB, no SVG) under `logo/<uuid>.<ext>` |

A built-in preflight guard automatically aborts `full_schema_install.sql` if SCMS tables already exist in the target database.

### Option B: Updating an existing SCMS Supabase database

- [ ] **Do not** run `full_schema_install.sql` on an existing database.
- [ ] Back up the database first.
- [ ] Apply only the unapplied migrations listed in `supabase/baseline/migration-manifest.json`, including:
  - `supabase/migrations/20261216000100_supabase_connectivity_alignment.sql`
  - `supabase/migrations/20261218000100_initial_system_setup_onboarding.sql`
- On existing deployments that already have `church_settings`, an active main branch, and an active church-wide `super_admin`, the onboarding migration automatically marks setup as `completed` so existing users are not locked behind `/setup`.

---

## Phase 3: Configure Supabase Authentication

In **Supabase Dashboard → Authentication → Providers & URL Configuration**:

- [ ] Keep **Email** sign-in enabled.
- [ ] **Disable public sign-ups** (`enable_signup = false` in `supabase/config.toml`).
- [ ] **Disable anonymous sign-ins** (`enable_anonymous_sign_ins = false` in `supabase/config.toml`).
  - SCMS requires every portal account to be explicitly provisioned and linked to a `public.profiles` row by an administrator. Matching email addresses alone never grant access.
- [ ] Set **Site URL** to your deployed app URL (for example, `http://localhost:3000` locally or `https://your-domain.com` in production).
- [ ] Add all valid app URLs (local, preview, and production) to **Redirect URLs** so email sign-in links return cleanly.

---

## Phase 4: Create the First Administrator Account

- [ ] Go to **Supabase Dashboard → Authentication → Users**.
- [ ] Create or invite the first administrator account.
- [ ] Copy both of the following values for Phase 5:
  - **User UID** (UUID)
  - **Email address**

> **Important:** Creating an Auth user alone does **not** link a profile, grant setup authority, or assign the `super_admin` role. SCMS ignores unprovisioned Auth users until the trusted bootstrap script links them.

---

## Phase 5: Run the First-Admin Bootstrap Script

- [ ] Open **`supabase/baseline/first-admin-bootstrap.template.sql`** (make a local copy or edit in the SQL Editor—do **not** commit personal values back to Git).
- [ ] Replace all **required placeholders**:
  - `v_auth_user_id_text` → User UID copied from Phase 4
  - `v_email` → exact email address copied from Phase 4
  - `v_first_name` → administrator's first name
  - `v_last_name` → administrator's last name
  - *(Optional)* `v_phone` → administrator's phone number
- [ ] *(Optional)* Fill in **`v_initial_draft`** with editable starting defaults for:
  - `church_profile` (name, subtitle, senior pastor, email, phone, address, city, website URL, mission)
  - `main_branch` (name, code defaulting to `MAIN`, address, city, state/region, phone, email)
  - `regional_structure` (country, districts list, main branch district name, structure notes)
  - `system_preferences` (base currency code, IANA timezone, date format, financial year)
- [ ] Execute the edited script **once** in the **Supabase SQL Editor** or via `psql`.

### What the bootstrap script enforces
- Refuses to run if required placeholders remain.
- Refuses to run if initial setup is already `completed`.
- Refuses to run if any active `super_admin` role assignment already exists.
- Refuses to run if the supplied Auth UUID does not exist in `auth.users` or if the email does not match `auth.users.email` (case-insensitive).
- Creates/links a **pending** profile (`branch_id = NULL`, `portal_access_status = 'invited'`, `record_status = 'active'`) with **setup-only authority** and **no** `super_admin` role yet.
- Writes an audit log entry (`system.bootstrap_admin.provisioned`).

*(Note: `supabase/baseline/church-bootstrap.template.sql` remains available strictly for non-interactive or scripted recovery workflows, not as a prerequisite for interactive setup.)*

---

## Phase 6: Connect the Frontend Application

- [ ] Copy `.env.example` to `.env.local` (or configure the same variables in your hosting provider):
  ```env
  VITE_SUPABASE_URL=https://your-project-ref.supabase.co
  VITE_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
  ```
- [ ] Run locally or build for production:
  ```sh
  bun install
  bun run dev    # local development
  bun run build  # production build
  ```

SCMS runs in **live-Supabase-only** mode. Legacy split flags and browser mock modes are not used; when credentials are missing or invalid, the app displays a setup screen and fails closed.

---

## Phase 7: Deploy Edge Functions & Secrets (When Needed)

Deploy functions from `supabase/functions/` via the Supabase CLI, and configure third-party secrets strictly with `supabase secrets set`:

| Function | Purpose | Additional Secrets Required |
| --- | --- | --- |
| `member-portal-access` | Provision, invite, resend, suspend, activate, or revoke member portal accounts | Built-in Supabase config |
| `send-giving-receipt-email` | Send donation receipt confirmations (`verify_jwt = false`) | `RESEND_API_KEY`, `CHURCH_RECEIPT_FROM_EMAIL` |
| `livekit-stage-token` | Issue LiveKit WebRTC tokens for live stage rooms | `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` |
| `livekit-webhook` | Receive LiveKit room and recording webhooks (`verify_jwt = false`) | `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `SUPABASE_SERVICE_ROLE_KEY` |

*(Note: `scms-dev-demo-accounts` is retired—it returns HTTP 410 and cannot create accounts.)*

---

## Phase 8: First Login & 6-Step Church Onboarding Wizard (`/setup`)

- [ ] Sign in to SCMS with the administrator account created in Phase 4.
- [ ] SCMS automatically redirects you to **`/setup`** and blocks access to `/portal/*` until setup is complete.
  - Any other authenticated user who signs in while setup is incomplete is signed out with a generic pending-setup message and receives no draft, church, or administrator details.
- [ ] Complete the 6 steps (drafts save server-side so you can pause and resume on another device):

| Step | Section | Details Captured |
| --- | --- | --- |
| 1 | **Church profile** | Church name, optional subtitle, logo URL or uploaded image (PNG/JPG/WebP ≤ 2 MiB), contact email, phone, address, city, optional website and mission |
| 2 | **Main branch** | Branch name, code (defaults to `MAIN`), address, city, state/region, phone, email |
| 3 | **Regional structure** | Country, optional districts list, optional assignment of the main branch to a district, structure notes |
| 4 | **System preferences** | Base currency (ISO 4217 from `public.currencies`), IANA timezone, date format (`DD/MM/YYYY`, `MM/DD/YYYY`, or `YYYY-MM-DD`), initial financial year (Jan 1–Dec 31 calendar year with 12 open monthly periods) |
| 5 | **Review** | Read-only summary with jump-back links to edit any step before saving |
| 6 | **Completion** | Triggers atomic database initialization and unlocks `/portal` |

### What happens atomically when you confirm Step 6
Inside a single PostgreSQL transaction:
1. Locks the singleton `public.system_installation_setup` row (`id = 1`).
2. Verifies the caller matches `bootstrap_auth_user_id` and setup is not already completed (with idempotent replay support if a network timeout happens after commit).
3. Validates all inputs strictly (allowed keys, formats, URL safety, active currency code, timezone, financial year).
4. Saves `public.church_settings` (`id = 1`), optional `public.districts`, and the single active main `public.church_branches` row.
5. Activates and links the administrator's `public.profiles` row to the main branch while keeping `auth_user_id` and login `email` locked.
6. Assigns the church-wide `super_admin` role in `public.profile_role_assignments`.
7. Creates the selected `public.financial_years` record and 12 open monthly `public.financial_periods`.
8. Marks setup `completed`, clears the saved draft, writes `system.initial_setup.completed` to `public.audit_logs`, and **permanently locks initial setup**.

If anything fails partway through, PostgreSQL rolls back the entire transaction so the saved draft remains intact and safe to retry without duplicate records.

---

## Phase 9: Post-Setup Checklist

Once inside **`/portal`**:
- [ ] Configure the finance **chart of accounts**, **funds**, **payment channels**, and **approval policies**.
- [ ] Invite staff and members using the **Member Portal Access** workflow (`member-portal-access`) rather than enabling public sign-ups.
- [ ] Set **LiveKit** or **Resend** secrets when enabling live stage broadcasting or email donation receipts.
- [ ] Verify configuration anytime (no live database required) with:
  ```sh
  bun scripts/build-supabase-fresh-install.mjs --check
  bun scripts/check-supabase-connectivity.mjs
  bun test
  bun run build
  ```
