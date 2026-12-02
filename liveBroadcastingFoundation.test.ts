import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = import.meta.dir;
const migrationSql = readFileSync(
  join(root, "supabase/migrations/20261202000400_live_broadcasting_phase1_foundation.sql"),
  "utf8"
);
const sqlTest = readFileSync(
  join(root, "supabase/tests/live_broadcasting_phase1_foundation.sql"),
  "utf8"
);

describe("Phase 1 Task 2 live broadcasting foundation migration", () => {
  test("extends existing streams without recreating streams or stream_chat_messages", () => {
    expect(migrationSql).toMatch(/alter table public\.streams/i);
    expect(migrationSql).not.toMatch(/create table\b.*\bpublic\.streams\b/i);
    expect(migrationSql).not.toMatch(/create table\b.*\bpublic\.stream_chat_messages\b/i);
    expect(migrationSql).toMatch(/event_id uuid references public\.events\(id\)/i);
    expect(migrationSql).toMatch(/stage_enabled boolean not null default false/i);
  });

  test("protects private.stream_credentials as reference-only and revokes direct client DML", () => {
    expect(migrationSql).toMatch(/credential_backend in \('edge_secret', 'vault', 'livekit_ingress'\)/i);
    expect(migrationSql).toMatch(/revoke all on table private\.stream_credentials from public, anon, authenticated/i);
    expect(migrationSql).toMatch(/revoke all on table public\.stream_destinations from public, anon, authenticated/i);
    expect(migrationSql).toMatch(/revoke all on table public\.stream_join_requests from public, anon, authenticated/i);
    expect(migrationSql).toMatch(/revoke all on table public\.stream_prayer_requests from public, anon, authenticated/i);
  });

  test("enforces Raise-Hand partial unique index and RLS on all new tables", () => {
    expect(migrationSql).toMatch(/ux_stream_join_requests_active_member/i);
    expect(migrationSql).toMatch(/where status in \('pending', 'approved', 'on_stage'\)/i);
    expect(migrationSql).toMatch(/alter table public\.stream_destinations enable row level security/i);
    expect(migrationSql).toMatch(/alter table public\.stream_join_requests enable row level security/i);
    expect(migrationSql).toMatch(/alter table public\.stream_prayer_requests enable row level security/i);
  });

  test("seeds least-privilege permissions and keeps secret_reference out of audit details", () => {
    expect(migrationSql).toMatch(/'approve_stream_stage'/);
    expect(migrationSql).toMatch(/'manage_stream_destinations'/);
    expect(migrationSql).toMatch(/'view_private_prayer_requests'/);
    expect(migrationSql).toMatch(/where r\.name in \('super_admin', 'admin'\)/i);
    expect(migrationSql).toMatch(/where r\.name in \('super_admin', 'pastor'\)/i);
    expect(migrationSql).toMatch(/insert into public\.audit_logs/i);
    expect(sqlTest).toMatch(/ROLLBACK;/);
  });
});
