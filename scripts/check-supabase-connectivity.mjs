#!/usr/bin/env node
/**
 * Static contract verification between the SCMS frontend and the complete
 * Supabase fresh-install schema (`supabase/baseline/full_schema_install.sql`).
 *
 * Does NOT connect to any external database.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FULL_SQL = path.join(ROOT, "supabase", "baseline", "full_schema_install.sql");
const MANIFEST_FILE = path.join(ROOT, "supabase", "baseline", "migration-manifest.json");
const FUNCTIONS_DIR = path.join(ROOT, "supabase", "functions");

// Mock-only legacy table names that are explicitly guarded off when isSupabaseConfigured is true.
const MOCK_ONLY_TABLES = new Set(["financial_records"]);

// Files excluded from live-Supabase call scanning.
const EXCLUDED_FILES = new Set(["supabaseMockClient.ts", "mockFinanceRpc.ts"]);

export function inspectSupabaseContract() {
  if (!existsSync(FULL_SQL) || !existsSync(MANIFEST_FILE)) {
    throw new Error(
      "Missing generated artifacts. Run: bun scripts/build-supabase-fresh-install.mjs"
    );
  }

  const sql = readFileSync(FULL_SQL, "utf8");
  const manifest = JSON.parse(readFileSync(MANIFEST_FILE, "utf8"));

  const definedPublicFns = new Set(
    [...sql.matchAll(/create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?([a-z0-9_]+)\s*\(/gi)]
      .map((m) => m[1].toLowerCase())
  );
  const definedPublicRelations = new Set([
    ...[...sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?"?([a-z0-9_]+)"?/gi)]
      .map((m) => m[1].toLowerCase()),
    ...[...sql.matchAll(/create\s+(?:or\s+replace\s+)?view\s+(?:public\.)?"?([a-z0-9_]+)"?/gi)]
      .map((m) => m[1].toLowerCase())
  ]);
  const definedBuckets = new Set(
    [...sql.matchAll(/insert\s+into\s+storage\.buckets[\s\S]*?values\s*\(\s*'([a-z0-9_-]+)'/gi)]
      .map((m) => m[1])
  );
  const definedEdgeFns = new Set(
    readdirSync(FUNCTIONS_DIR, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && existsSync(path.join(FUNCTIONS_DIR, entry.name, "index.ts")))
      .map((entry) => entry.name)
  );

  const sourceFiles = readdirSync(ROOT).filter(
    (name) => /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name) && !EXCLUDED_FILES.has(name)
  );

  const usedRpcs = new Map();
  const usedTables = new Map();
  const usedEdgeFns = new Map();
  const add = (map, key, file) => {
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(file);
  };

  for (const file of sourceFiles) {
    const text = readFileSync(path.join(ROOT, file), "utf8");
    for (const m of text.matchAll(/\.rpc\s*(?:<[^>]*>)?\s*\(\s*['"]([a-z0-9_]+)['"]/gi)) {
      add(usedRpcs, m[1].toLowerCase(), file);
    }
    for (const m of text.matchAll(/\.from\s*\(\s*['"]([a-z0-9_]+)['"]/gi)) {
      const prefix = text.slice(Math.max(0, m.index - 24), m.index);
      if (prefix.includes("storage")) continue;
      add(usedTables, m[1].toLowerCase(), file);
    }
    for (const m of text.matchAll(/\.functions\s*\.invoke\s*\(\s*['"]([a-z0-9_-]+)['"]/gi)) {
      add(usedEdgeFns, m[1], file);
    }
  }

  const missingRpcs = [...usedRpcs.entries()]
    .filter(([name]) => !definedPublicFns.has(name))
    .map(([name, files]) => ({ name, files: [...files].sort() }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const missingTables = [...usedTables.entries()]
    .filter(([name]) => !MOCK_ONLY_TABLES.has(name) && !definedPublicRelations.has(name))
    .map(([name, files]) => ({ name, files: [...files].sort() }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const missingEdgeFunctions = [...usedEdgeFns.entries()]
    .filter(([name]) => !definedEdgeFns.has(name))
    .map(([name, files]) => ({ name, files: [...files].sort() }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const missingBuckets = (manifest.storageBuckets || [])
    .map((b) => b.id)
    .filter((id) => !definedBuckets.has(id));

  const hasAuthTrigger = /create\s+trigger\s+on_auth_user_created/i.test(sql);

  return {
    rpcCount: usedRpcs.size,
    tableCount: usedTables.size,
    edgeFunctionCount: usedEdgeFns.size,
    bucketCount: definedBuckets.size,
    hasAuthTrigger,
    missingRpcs,
    missingTables,
    missingBuckets,
    missingEdgeFunctions
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = inspectSupabaseContract();
  const hasFailures =
    report.missingRpcs.length > 0 ||
    report.missingTables.length > 0 ||
    report.missingBuckets.length > 0 ||
    report.missingEdgeFunctions.length > 0 ||
    !report.hasAuthTrigger;

  if (hasFailures) {
    console.error("Supabase connectivity contract check FAILED:");
    if (!report.hasAuthTrigger) console.error("  - Missing on_auth_user_created trigger");
    for (const item of report.missingRpcs) console.error(`  - Missing RPC: ${item.name} (${item.files.join(", ")})`);
    for (const item of report.missingTables) console.error(`  - Missing table/view: ${item.name} (${item.files.join(", ")})`);
    for (const id of report.missingBuckets) console.error(`  - Missing bucket: ${id}`);
    for (const item of report.missingEdgeFunctions) console.error(`  - Missing Edge Function: ${item.name} (${item.files.join(", ")})`);
    process.exit(1);
  }

  console.log(
    `Supabase connectivity contract OK: ${report.rpcCount} RPCs, ${report.tableCount} tables/views, ` +
    `${report.bucketCount} storage buckets, ${report.edgeFunctionCount} Edge Functions verified.`
  );
}
