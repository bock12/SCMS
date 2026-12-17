# SCMS / FaithConnect — Supabase Setup Guide

FaithConnect connects to **Supabase** by default through one unified browser client (`supabaseIntegration.ts` / `supabaseClient.ts` / `financeSupabaseClient.ts`). Every module — authentication, member directory, governance, events, attendance, ministries, cells, welfare, prayer wall, live broadcasting, public website CMS, storage, and finance — shares the same Supabase connection and authenticated session.

Mock sample data is **never** loaded silently in the browser. When Supabase credentials are missing or invalid, the app displays a setup screen and fails closed on all database calls.

---

## 1. Configure Environment Variables

1. Create or open your Supabase project (PostgreSQL 17).
2. In **Supabase Dashboard → Project Settings → API**, copy:
   - **Project URL**
   - **Publishable key** (or legacy **anon** public key)
3. Copy `.env.example` to `.env.local` (or set the same variables in your hosting provider):

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
```

> **Security rule:** Only browser-safe public keys belong in `VITE_*` variables. **Never** put a `service_role` key, `sb_secret_*` key, or database password in frontend code or `.env.local`. The app automatically blocks secret keys detected in browser configuration.

Legacy split flags (`VITE_SUPABASE_INTEGRATION=finance`, `VITE_SUPABASE_MEMBER_INTEGRATION`, `VITE_SUPABASE_AUTH`) are no longer needed — setting `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` activates the entire platform together.

---

## 2. Provision the Database Schema (Fresh Supabase Project)

The repository already contains a hardened PostgreSQL 17 schema with Row Level Security across all tables, double-entry finance ledger RPCs, scoped branch/district/church RBAC, geofenced rotating-QR attendance, explicit profile-auth linking, and public-website RPC boundaries.

### Option A: Single-file install (recommended for a brand-new project)

1. Verify (or regenerate) the complete ordered install script:

```sh
bun scripts/build-supabase-fresh-install.mjs --check
```

2. Run `supabase/baseline/full_schema_install.sql` against your **fresh** Supabase database via the **Supabase SQL Editor** or `psql`:

```sh
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/baseline/full_schema_install.sql
```

*(A built-in preflight guard aborts automatically if the database already contains SCMS tables.)*

3. Edit the placeholders and run **`supabase/baseline/church-bootstrap.template.sql`** to create `church_settings`, the `MAIN` branch, and the current financial year/periods.

4. Create your first administrator in **Supabase Dashboard → Authentication → Users** (or invite them by email), copy their **User UID**, edit all placeholders in **`supabase/baseline/first-admin-bootstrap.template.sql`**, and execute it once in the SQL Editor.

### Option B: Updating an existing SCMS Supabase project

Do **not** run `full_schema_install.sql` on an existing database. Apply only the unapplied migrations from `supabase/baseline/migration-manifest.json` (in particular, `supabase/migrations/20261216000100_supabase_connectivity_alignment.sql` adds the RLS-protected `prayer_requests` RPCs and the public `submit_event_survey_response` wrapper). Always back up before applying schema changes.

---

## 3. Configure Supabase Authentication

In **Supabase Dashboard → Authentication → Providers / URL Configuration**:

1. Keep **Email** sign-in enabled.
2. **Disable public sign-ups** (`enable_signup = false` in `supabase/config.toml`). SCMS requires every portal account to be explicitly provisioned and linked to an active `public.profiles` row by an administrator; matching email addresses alone do not grant access.
3. Set **Site URL** to your deployed app URL (for example `http://localhost:3000` locally or `https://your-domain.com` in production).
4. Add your app URLs to **Redirect URLs** so passwordless email sign-in links (PKCE) return cleanly.

---

## 4. Storage Buckets & Edge Functions

### Storage buckets

Created automatically by the schema migrations with RLS policies:
- `scms-finance-private` (private) — finance document attachments.
- `scms-public-audio` (public read, `super_admin`-only write/delete) — published sermon audio files.

### Edge Functions

Deploy functions from `supabase/functions/` with the Supabase CLI when using those features, and store any third-party secrets strictly as **Supabase Edge Function secrets** (`supabase secrets set ...`):

| Function | Purpose |
| --- | --- |
| `member-portal-access` | Provision, invite, resend, suspend, activate, or revoke member portal Auth accounts. |
| `send-giving-receipt-email` | Send donation receipt confirmations for public giving. |
| `livekit-stage-token` | Issue LiveKit WebRTC tokens for live broadcast stage rooms (`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`). |
| `livekit-webhook` | Receive LiveKit room lifecycle webhooks. |
| `scms-dev-demo-accounts` | Optional dev-only helper for creating temporary demo users in a dedicated development project. |

---

## 5. Run & Verify Locally

```sh
bun install
bun run dev
```

Static checks (no live database required):

```sh
bun scripts/build-supabase-fresh-install.mjs --check
bun scripts/check-supabase-connectivity.mjs
bun test
bun run build
```

---

## 6. Optional Offline Mock Mode (UI Testing Only)

To launch the browser with isolated, in-browser `localStorage` sample data and 1-click demo accounts (used by automated Playwright tests):

1. Set `VITE_SUPABASE_INTEGRATION=mock` in `.env.local`.
2. Restart the dev server (or rebuild for preview).

Remove or comment out `VITE_SUPABASE_INTEGRATION=mock` to return to live Supabase connectivity. The 560 KB mock adapter (`supabaseMockClient.ts`) is dynamically imported only when mock mode is explicitly active.

---

## 7. Notes on Remaining Local-Only Preferences & Legacy Modules

- **Browser UI preferences** (sidebar collapsed state, public news view fingerprint, and notification read/dismiss markers) stay in `localStorage` per browser.
- **Core live Supabase modules**: authentication & RBAC, member directory & transfers, branches/districts/leadership, ministries & cells, events & attendance (including geofence & rotating QR), public website CMS/news/locations/giving/contact inquiries, general & case welfare, live broadcasting, prayer wall, and canonical finance (ledger, documents, journals, transfers, operational balances, payment channels, member giving, and event budgets).
- **Legacy browser-local helpers** still scheduled for later cutover/removal: legacy `churchProfileService` fallback settings, legacy `inAppNotificationService` announcements, and legacy `EventWorkspaceModal` scratchpad sections (guest ministers, child safety, and local event expense drafts).
