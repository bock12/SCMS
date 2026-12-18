# Canonical fresh-install baseline

**Complete fresh-install bundle:** Run `bun scripts/build-supabase-fresh-install.mjs` to generate `supabase/baseline/full_schema_install.sql` and `supabase/baseline/migration-manifest.json` (which combine the 22-migration baseline below with all ordered post-baseline migrations and the `on_auth_user_created` trigger). See `SETUP.md` and `first-admin-bootstrap.template.sql` for step-by-step Supabase setup.

This directory holds SCMS fresh-install SQL artifacts. Generated SQL is intentionally kept outside `supabase/migrations` so it cannot be applied automatically by the Supabase CLI.

## Generate

From the repository root, with Bun installed:

```sh
bun scripts/build-supabase-baseline.mjs
```

This reads the 22 exact recovered migration files from `supabase/recovered-live-migrations/` and writes:

`supabase/baseline/fresh_install.sql`

Verify that the output is reproducible:

```sh
bun scripts/build-supabase-baseline.mjs --check
bun test scripts/build-supabase-baseline.test.mjs
```

The generator validates the 001–022 sequence and each source file's recorded transaction wrapper. It consolidates the migration bodies into one transaction, installs `pgcrypto` and `btree_gist` in the final `extensions` schema, removes the intermediate extension relocation, and conditionally revokes Data API execution of the Supabase-managed `public.rls_auto_enable()` function if present.

## Supabase platform requirements

The output expects a fresh Supabase database. It requires the Supabase-managed `auth` schema and `auth.users` table, `auth.uid()`, and `anon`, `authenticated`, and `service_role` database roles. The baseline preflight checks these prerequisites before creating SCMS tables. It does not create or copy Supabase event triggers, Auth internals, extension internals, API roles, Vault, or other platform plumbing.

The script includes a preflight guard against running over existing SCMS core tables. It is not a database reset tool.

## Seed-data boundaries

The schema baseline retains reusable schema-coupled reference seeds from the recovered migrations:
- Common ISO 4217 currencies (`SLE` in the baseline, plus additional currencies seeded in `20261218000100_initial_system_setup_onboarding.sql`).
- System roles and permissions.
- Role-to-permission mappings, including later module permissions.

Church-specific setup is separate. After running `full_schema_install.sql`, create the first administrator in Supabase Auth, edit and run `first-admin-bootstrap.template.sql` once to grant pending setup-only authority, and sign in to complete the 6-step `/setup` onboarding wizard (ADR-0003). `church-bootstrap.template.sql` remains available strictly for optional non-interactive/scripted recovery workflows.

The 45-account starter chart currently in SCMS-Development is a church-specific seed and should be reviewed by the church's finance/accounting reviewer before it is packaged for another installation. It is not copied automatically. Funds and approval thresholds are also deliberately not preconfigured.

## Required validation before activation

1. Generate the SQL and inspect the full diff against the 22-file archive.
2. Run it on a disposable, fresh Supabase project/database using PostgreSQL 17.
3. Verify expected tables, constraints, indexes, functions, triggers, grants, RLS policies and extension placement.
4. Run positive and negative authorization tests, including cross-branch access attempts.
5. Test survey submission, financial approval, journal posting/reversal, document linkage and audit immutability.
6. Compare the disposable catalog with SCMS-Development, excluding account-specific Auth rows and church bootstrap data.
7. Review the finance starter chart and approval threshold policies separately.
8. Only after successful review, decide whether to adopt a versioned baseline migration strategy.

**Never run this draft against SCMS-Development.** The current development database remains the reference environment. The recovered archive remains immutable evidence, and the existing eight legacy migrations remain untouched.


## Automated PostgreSQL 17 test result

The baseline was successfully executed on a fresh PostgreSQL 17.12 database in GitHub Actions using minimal test-only stubs for Supabase Auth (`auth.users`, `auth.uid()`, and the Supabase database roles). The test confirmed the expected 50 public tables, 2 private tables, RLS on all 52 tables, 56 public policies, 2 private policies, 18 private routines, and the required extension placement. It also passed a profile self-read isolation check, anonymous profile-read denial, and protected membership-field update denial.

Run: [Test SCMS Baseline on PostgreSQL 17](https://github.com/bock12/SCMS/actions/runs/43783222414) — success.

This validates PostgreSQL 17 compatibility and selected authorization behavior, not the full Supabase platform. A disposable Supabase project replay and end-to-end module tests are still required. Keep the baseline inactive until those checks and a separate review are complete.
