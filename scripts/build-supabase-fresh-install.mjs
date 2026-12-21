#!/usr/bin/env node
/**
 * Builds the complete, ordered SCMS fresh-install Supabase schema script
 * (`supabase/baseline/full_schema_install.sql`) and machine-readable manifest
 * (`supabase/baseline/migration-manifest.json`).
 *
 * This script NEVER connects to or modifies Supabase. Outputs remain outside
 * `supabase/migrations/` so the Supabase CLI will not double-apply them.
 *
 * Usage:
 *   bun scripts/build-supabase-fresh-install.mjs           # Generate files
 *   bun scripts/build-supabase-fresh-install.mjs --check   # Verify files are up to date
 *   bun scripts/build-supabase-fresh-install.mjs --list    # Print ordered migration paths
 */
import { readdir, readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WORKFLOW_FILE = path.join(ROOT, ".github", "workflows", "test-supabase-baseline-postgres.yml");
const BASELINE_FILE = path.join(ROOT, "supabase", "baseline", "fresh_install.sql");
const MIGRATIONS_DIR = path.join(ROOT, "supabase", "migrations");
const FUNCTIONS_DIR = path.join(ROOT, "supabase", "functions");
const OUTPUT_SQL = path.join(ROOT, "supabase", "baseline", "full_schema_install.sql");
const OUTPUT_MANIFEST = path.join(ROOT, "supabase", "baseline", "migration-manifest.json");

/**
 * Post-baseline feature migrations present in `supabase/migrations/` that are
 * not yet wired into `test-supabase-baseline-postgres.yml`, anchored directly
 * after their prerequisite migration so dependencies stay valid on a fresh DB.
 */
const EXTRA_MIGRATION_INSERTIONS = [
  {
    after: "20261116000200_complete_authorization_permission_catalog.sql",
    files: ["20261121000300_customize_role_permissions_rpc.sql"]
  },
  {
    after: "20261118000200_finance_journal_posting_and_ledger_api.sql",
    files: ["20261121220631_harden_private_finance_routines_and_journal_line_immutability.sql"]
  },
  {
    after: "20261122000400_get_authorized_finance_scopes.sql",
    files: ["20261125000100_add_payment_channel_settings_api.sql"]
  },
  {
    after: "20261125210000_finance_transfer_reconciliation_and_consolidation.sql",
    files: [
      "20261125220000_add_finance_operational_balance_reporting.sql",
      "20261126090000_warn_ambiguous_operational_account_mappings.sql",
      "20261128080000_add_financial_account_edit_delete_rpcs.sql"
    ]
  },
  {
    after: "20261124031837_secure_welfare_case_campaign_finance_apis.sql",
    files: ["20261130120000_general_church_welfare_and_passbooks.sql"]
  },
  {
    after: "20261206000100_branch_gps_locations.sql",
    files: [
      "20261207000100_branch_service_schedules.sql",
      "20261207000200_branch_service_schedule_management.sql",
      "20261207000300_ministry_social_group_images.sql",
      "20261207000400_allow_uploaded_social_group_images.sql",
      "20261207000500_public_website_cms.sql"
    ]
  },
  {
    after: "20261209000100_public_media_chat_prayer.sql",
    files: ["20261209000200_public_audio_storage.sql"]
  }
];

const TRAILING_MIGRATIONS = [
  "20261216000100_supabase_connectivity_alignment.sql",
  "20261218000100_initial_system_setup_onboarding.sql",
  "20261221000100_enable_private_event_checkin_challenge_rls.sql"
];

/**
 * Every migration intentionally omitted from a fresh install MUST be listed here
 * with an explicit rationale so no new migration can silently be skipped.
 */
const SKIPPED_MIGRATIONS = {
  "20261110000100_expand_member_records.sql": "Pre-baseline legacy migration predating 2026-11-14 fresh_install.sql.",
  "20261111000100_align_event_registration_attendance.sql": "Pre-baseline legacy migration predating 2026-11-14 fresh_install.sql.",
  "20261111000200_create_ministry_membership.sql": "Pre-baseline legacy migration predating 2026-11-14 fresh_install.sql.",
  "20261111000300_create_resources_and_event_surveys.sql": "Pre-baseline legacy migration predating 2026-11-14 fresh_install.sql.",
  "20261112000100_add_atomic_event_survey_submission.sql": "Pre-baseline legacy migration; replaced by private.submit_event_survey and 20261216000100_supabase_connectivity_alignment.sql.",
  "20261112000200_enforce_unique_member_profile_link.sql": "Pre-baseline legacy migration predating 2026-11-14 fresh_install.sql.",
  "20261112000300_unify_profiles_member_directory.sql": "Pre-baseline legacy migration; profile unification is built into fresh_install.sql.",
  "20261121000400_manage_profile_role_assignment_lifecycle_rpcs.sql": "Superseded by 20261124130000_align_branch_district_membership_architecture.sql (all lifecycle RPCs redefined).",
  "20261121000500_branch_and_leadership_governance.sql": "Superseded by 20261124130000_align_branch_district_membership_architecture.sql; contained sample branch/district seed rows.",
  "20261121000600_district_customization_and_hq_per_district.sql": "Superseded by 20261124130000_align_branch_district_membership_architecture.sql; contained sample branch/district seed rows.",
  "20261129080000_skip_approval_for_receipt_documents.sql": "Superseded by 20261201000200_align_receipt_approval_policy_behavior.sql."
};

const AUTH_TRIGGER_ANCHOR = "20261113000100_secure_explicit_profile_auth_linking.sql";
const AUTH_TRIGGER_SQL = `-- -----------------------------------------------------------------------------
-- Attach explicit Supabase Auth profile-linking trigger on auth.users
-- (safe to re-run; only links accounts carrying trusted provisioned_profile_id)
-- -----------------------------------------------------------------------------
do $scms_auth_trigger$
begin
  if not exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'auth'
      and c.relname = 'users'
      and t.tgname = 'on_auth_user_created'
      and not t.tgisinternal
  ) then
    create trigger on_auth_user_created
      after insert on auth.users
      for each row execute function public.handle_new_user();
  end if;
end
$scms_auth_trigger$;`;

export async function buildFreshInstallArtifacts() {
  const workflowText = await readFile(WORKFLOW_FILE, "utf8");
  const workflowMigrations = [];
  const seenWorkflow = new Set();
  for (const match of workflowText.matchAll(/-f\s+supabase\/migrations\/([0-9]+_[a-zA-Z0-9_]+\.sql)/g)) {
    const file = match[1];
    if (!seenWorkflow.has(file)) {
      seenWorkflow.add(file);
      workflowMigrations.push(file);
    }
  }

  const insertionMap = new Map(EXTRA_MIGRATION_INSERTIONS.map((entry) => [entry.after, entry.files]));
  const orderedMigrations = [];
  const includedSet = new Set();

  const appendUnique = (file) => {
    if (includedSet.has(file)) {
      throw new Error(`Duplicate migration in fresh-install sequence: ${file}`);
    }
    includedSet.add(file);
    orderedMigrations.push(file);
  };

  for (const file of workflowMigrations) {
    appendUnique(file);
    const extras = insertionMap.get(file);
    if (extras) {
      for (const extra of extras) {
        if (!seenWorkflow.has(extra)) {
          appendUnique(extra);
        }
      }
      insertionMap.delete(file);
    }
  }

  if (insertionMap.size > 0) {
    throw new Error(`Unmatched migration anchor(s): ${[...insertionMap.keys()].join(", ")}`);
  }

  for (const trailing of TRAILING_MIGRATIONS) {
    if (!includedSet.has(trailing)) {
      appendUnique(trailing);
    }
  }

  const allMigrationFiles = (await readdir(MIGRATIONS_DIR))
    .filter((name) => name.endsWith(".sql"))
    .sort((a, b) => a.localeCompare(b));

  for (const file of allMigrationFiles) {
    const isIncluded = includedSet.has(file);
    const isSkipped = Object.prototype.hasOwnProperty.call(SKIPPED_MIGRATIONS, file);
    if (!isIncluded && !isSkipped) {
      throw new Error(
        `Unclassified migration found: supabase/migrations/${file}. ` +
        `Wire it into scripts/build-supabase-fresh-install.mjs or list it in SKIPPED_MIGRATIONS.`
      );
    }
    if (isIncluded && isSkipped) {
      throw new Error(`Migration ${file} is both included and listed in SKIPPED_MIGRATIONS.`);
    }
  }

  const allSet = new Set(allMigrationFiles);
  for (const file of orderedMigrations) {
    if (!allSet.has(file)) {
      throw new Error(`Referenced migration does not exist: supabase/migrations/${file}`);
    }
  }
  for (const file of Object.keys(SKIPPED_MIGRATIONS)) {
    if (!allSet.has(file)) {
      throw new Error(`Skipped migration entry does not exist: supabase/migrations/${file}`);
    }
  }

  const baselineSql = (await readFile(BASELINE_FILE, "utf8")).trim();
  const sections = [
    `-- GENERATED FILE: DO NOT EDIT BY HAND.
-- Generated by: bun scripts/build-supabase-fresh-install.mjs
-- Contents:
--   1. supabase/baseline/fresh_install.sql (22 recovered SCMS baseline migrations)
--   2. ${orderedMigrations.length} ordered post-baseline migrations (${workflowMigrations.length} CI-ordered + ${orderedMigrations.length - workflowMigrations.length} feature/alignment migrations)
--   3. on_auth_user_created explicit profile-linking trigger on auth.users
--
-- Target: a FRESH Supabase project (PostgreSQL 17) ONLY.
-- NEVER run against an existing populated SCMS database; a preflight guard will abort.
-- After running this file:
--   1. Create or invite the first admin in Supabase Dashboard -> Authentication -> Users.
--   2. Edit and run supabase/baseline/first-admin-bootstrap.template.sql once (pending setup authority only).
--   3. Have that admin sign in to SCMS to complete the 6-step /setup onboarding wizard.
--   (Optional: supabase/baseline/church-bootstrap.template.sql remains for non-interactive recovery.)

do $scms_full_install_preflight$
begin
  if to_regnamespace('auth') is null
     or to_regclass('auth.users') is null
     or to_regprocedure('auth.uid()') is null then
    raise exception 'SCMS requires a Supabase database with auth.users and auth.uid().';
  end if;

  if not exists (select 1 from pg_roles where rolname = 'anon')
     or not exists (select 1 from pg_roles where rolname = 'authenticated')
     or not exists (select 1 from pg_roles where rolname = 'service_role') then
    raise exception 'SCMS requires Supabase anon, authenticated, and service_role database roles.';
  end if;

  if to_regclass('storage.buckets') is null
     or to_regclass('storage.objects') is null then
    raise exception 'SCMS requires the Supabase Storage schema (storage.buckets, storage.objects).';
  end if;

  if to_regclass('public.profiles') is not null
     or to_regclass('public.church_settings') is not null then
    raise exception 'Target database already contains SCMS tables. full_schema_install.sql is for fresh databases only.';
  end if;
end
$scms_full_install_preflight$;`,
    `-- =============================================================================\n-- BASELINE: supabase/baseline/fresh_install.sql\n-- =============================================================================\n${baselineSql}`
  ];

  for (let i = 0; i < orderedMigrations.length; i += 1) {
    const file = orderedMigrations[i];
    const body = (await readFile(path.join(MIGRATIONS_DIR, file), "utf8")).trim();
    sections.push(
      `-- =============================================================================\n-- [${i + 1}/${orderedMigrations.length}] supabase/migrations/${file}\n-- =============================================================================\n${body}`
    );
    if (file === AUTH_TRIGGER_ANCHOR) {
      sections.push(AUTH_TRIGGER_SQL);
    }
  }

  const edgeFunctions = (await readdir(FUNCTIONS_DIR, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("_"))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  const sql = sections.join("\n\n") + "\n";
  const manifest = {
    schemaVersion: 1,
    postgresVersion: 17,
    baseline: "supabase/baseline/fresh_install.sql",
    authTriggerAnchor: `supabase/migrations/${AUTH_TRIGGER_ANCHOR}`,
    includedCount: orderedMigrations.length,
    workflowOrderedCount: workflowMigrations.length,
    extraIncludedCount: orderedMigrations.length - workflowMigrations.length,
    skippedCount: Object.keys(SKIPPED_MIGRATIONS).length,
    migrations: orderedMigrations.map((file) => `supabase/migrations/${file}`),
    skippedMigrations: Object.fromEntries(
      Object.entries(SKIPPED_MIGRATIONS)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([file, reason]) => [`supabase/migrations/${file}`, reason])
    ),
    storageBuckets: [
      { id: "scms-finance-private", public: false },
      { id: "scms-public-audio", public: true },
      { id: "scms-public-branding", public: true }
    ],
    edgeFunctions,
    bootstrapTemplates: [
      "supabase/baseline/church-bootstrap.template.sql",
      "supabase/baseline/first-admin-bootstrap.template.sql"
    ]
  };

  return { sql, manifest };
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const { sql, manifest } = await buildFreshInstallArtifacts();
  const manifestJson = JSON.stringify(manifest, null, 2) + "\n";

  if (args.has("--list")) {
    console.log(manifest.baseline);
    for (const file of manifest.migrations) console.log(file);
    return;
  }

  await mkdir(path.dirname(OUTPUT_SQL), { recursive: true });

  if (args.has("--check")) {
    const [currentSql, currentManifest] = await Promise.all([
      readFile(OUTPUT_SQL, "utf8").catch(() => null),
      readFile(OUTPUT_MANIFEST, "utf8").catch(() => null)
    ]);
    if (currentSql !== sql || currentManifest !== manifestJson) {
      console.error(
        "Supabase fresh-install artifacts are missing or stale. Run: bun scripts/build-supabase-fresh-install.mjs"
      );
      process.exitCode = 1;
      return;
    }
    console.log(
      `Fresh-install artifacts are current (${manifest.includedCount} migrations, ${sql.length.toLocaleString()} chars).`
    );
    return;
  }

  await Promise.all([
    writeFile(OUTPUT_SQL, sql, "utf8"),
    writeFile(OUTPUT_MANIFEST, manifestJson, "utf8")
  ]);
  console.log(
    `Wrote ${path.relative(ROOT, OUTPUT_SQL)} (${sql.length.toLocaleString()} chars) and ` +
    `${path.relative(ROOT, OUTPUT_MANIFEST)} (${manifest.includedCount} migrations included, ${manifest.skippedCount} skipped).`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
