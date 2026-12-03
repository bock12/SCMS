import { beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ChurchEvent, EventOccurrence } from "./types";

const values = new Map<string, string>();
const memoryStorage = {
  getItem(key: string) {
    return values.get(key) ?? null;
  },
  setItem(key: string, value: string) {
    values.set(key, String(value));
  },
  removeItem(key: string) {
    values.delete(key);
  },
  clear() {
    values.clear();
  },
  key(index: number) {
    return [...values.keys()][index] ?? null;
  },
  get length() {
    return values.size;
  }
};

if (typeof globalThis.localStorage === "undefined") {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: memoryStorage
  });
}

const { supabase } = await import("./supabaseClient");
const {
  buildStreamPrefillFromEvent,
  saveChurchStream,
  setChurchStreamStatus
} = await import("./liveBroadcastService");

const root = import.meta.dir;
const migrationSql = readFileSync(
  join(root, "supabase/migrations/20261202000500_link_streams_to_events.sql"),
  "utf8"
);
const sqlTest = readFileSync(
  join(root, "supabase/tests/live_broadcasting_event_linking.sql"),
  "utf8"
);

describe("Task 3 broadcast event linking (SQL contract, prefill helpers, and mock RPC)", () => {
  beforeEach(async () => {
    localStorage.clear();
    const { error } = await supabase.auth.signInWithPassword({
      email: "admin@faithconnect.church",
      password: "password123"
    });
    expect(error).toBeNull();
  });

  test("SQL migration and Postgres regression test define 13-arg save_church_stream and rollback harness", () => {
    expect(migrationSql).toMatch(/drop function if exists public\.save_church_stream/i);
    expect(migrationSql).toMatch(/p_event_id uuid default null/i);
    expect(migrationSql).toMatch(/p_event_occurrence_date date default null/i);
    expect(migrationSql).toMatch(/v_event\.branch_id is distinct from v_branch_id/i);
    expect(migrationSql).toMatch(/v_event\.status = 'cancelled'/i);
    expect(sqlTest).toMatch(/ROLLBACK;/);
  });

  test("buildStreamPrefillFromEvent populates title, branch, occurrence date, and scheduled start", () => {
    const sampleEvent: ChurchEvent = {
      id: "evt-1",
      branch_id: "branch-1",
      title: "Sunday Glorious Worship",
      description: "Weekly sanctuary worship.",
      category: "Worship Service",
      start_time: "2026-12-06T09:00:00",
      end_time: "2026-12-06T11:30:00",
      location: "Main Sanctuary",
      status: "upcoming",
      recurrence: "weekly"
    };

    const sampleOccurrence: EventOccurrence = {
      id: "evt-1_2026-12-13",
      event_id: "evt-1",
      event_title: "Sunday Glorious Worship",
      occurrence_date: "2026-12-13",
      start_time: "2026-12-13T09:00:00",
      end_time: "2026-12-13T11:30:00",
      status: "upcoming",
      is_modified: false,
      attendance_count: 0,
      category: "Worship Service",
      location: "Main Sanctuary"
    };

    const prefill = buildStreamPrefillFromEvent(sampleEvent, sampleOccurrence);
    expect(prefill.event_id).toBe("evt-1");
    expect(prefill.event_occurrence_date).toBe("2026-12-13");
    expect(prefill.title).toBe("Sunday Glorious Worship");
    expect(prefill.branch_id).toBe("branch-1");
    expect(prefill.scheduled_start_input).toContain("2026-12-13T");
  });

  test("preserves standalone broadcasts and existing live status workflow", async () => {
    const standalone = await saveChurchStream({
      branch_id: "branch-1",
      title: "Special Revival Night",
      description: "Standalone broadcast without event link",
      platform: "youtube",
      privacy: "public",
      status: "scheduled",
      broadcast_mode: "external_embed",
      embed_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      scheduled_start: new Date(Date.now() + 86400000).toISOString(),
      event_id: null,
      event_occurrence_date: null
    });

    expect(standalone.event_id).toBeNull();
    expect(standalone.event_occurrence_date).toBeNull();
    expect(standalone.stage_enabled).toBe(false);

    const live = await setChurchStreamStatus(standalone.id, "live");
    expect(live.status).toBe("live");
    expect(live.started_at).toBeTruthy();
  });

  test("links broadcast to same-branch event with occurrence date and supports clearing link back to standalone", async () => {
    const { data: evtList } = await supabase.from("events").select("*");
    const branchOneEvent = (evtList || []).find(
      (e: any) => e.branch_id === "branch-1" && e.status !== "cancelled"
    );
    expect(branchOneEvent).toBeTruthy();

    const occDate = String(branchOneEvent.start_time).slice(0, 10);
    const linked = await saveChurchStream({
      branch_id: "branch-1",
      title: branchOneEvent.title,
      description: branchOneEvent.description || "",
      platform: "youtube",
      privacy: "members_only",
      status: "scheduled",
      embed_url: "https://youtu.be/dQw4w9WgXcQ",
      scheduled_start: new Date(branchOneEvent.start_time).toISOString(),
      event_id: branchOneEvent.id,
      event_occurrence_date: occDate
    });

    expect(linked.event_id).toBe(branchOneEvent.id);
    expect(linked.event_occurrence_date).toBe(occDate);

    const unlinked = await saveChurchStream({
      id: linked.id,
      branch_id: "branch-1",
      title: "Unlinked Standalone Stream",
      description: linked.description,
      platform: linked.platform,
      privacy: linked.privacy,
      status: linked.status,
      embed_url: linked.stream_url || "",
      scheduled_start: linked.scheduled_start,
      event_id: null,
      event_occurrence_date: null
    });

    expect(unlinked.event_id).toBeNull();
    expect(unlinked.event_occurrence_date).toBeNull();
  });

  test("rejects branch mismatch, cancelled events, church-wide scope mismatch, and invalid or orphan occurrence dates", async () => {
    await supabase.from("events").insert([
      {
        id: "evt-branch-2-test",
        branch_id: "branch-2",
        title: "Living Waters Revival",
        category: "Worship Service",
        start_time: "2026-12-20T09:00:00.000Z",
        end_time: "2026-12-20T11:30:00.000Z",
        location: "Branch 2 Sanctuary",
        status: "upcoming"
      },
      {
        id: "evt-cancelled-test",
        branch_id: "branch-1",
        title: "Cancelled Vigil",
        category: "Prayer & Fasting",
        start_time: "2026-12-22T19:00:00.000Z",
        end_time: "2026-12-22T21:00:00.000Z",
        location: "Main Sanctuary",
        status: "cancelled"
      },
      {
        id: "evt-church-wide-test",
        branch_id: null,
        title: "National Church Convocation",
        category: "Conference",
        start_time: "2026-12-25T09:00:00.000Z",
        end_time: "2026-12-25T13:00:00.000Z",
        location: "National Convention Center",
        status: "upcoming"
      }
    ]);

    // 1. Branch mismatch (branch-1 broadcast linked to branch-2 event)
    await expect(
      saveChurchStream({
        branch_id: "branch-1",
        title: "Mismatched Broadcast",
        description: "",
        platform: "youtube",
        privacy: "public",
        status: "scheduled",
        embed_url: "",
        scheduled_start: "2026-12-20T09:00:00.000Z",
        event_id: "evt-branch-2-test",
        event_occurrence_date: "2026-12-20"
      })
    ).rejects.toMatchObject({ message: expect.stringMatching(/same branch scope/i) });

    // 2. Cancelled event link
    await expect(
      saveChurchStream({
        branch_id: "branch-1",
        title: "Cancelled Event Broadcast",
        description: "",
        platform: "youtube",
        privacy: "public",
        status: "scheduled",
        embed_url: "",
        scheduled_start: "2026-12-22T19:00:00.000Z",
        event_id: "evt-cancelled-test",
        event_occurrence_date: "2026-12-22"
      })
    ).rejects.toMatchObject({ message: expect.stringMatching(/cancelled/i) });

    // 3. Invalid pre-start occurrence date
    await expect(
      saveChurchStream({
        branch_id: "branch-2",
        title: "Pre-start Occurrence Broadcast",
        description: "",
        platform: "youtube",
        privacy: "public",
        status: "scheduled",
        embed_url: "",
        scheduled_start: "2026-11-01T09:00:00.000Z",
        event_id: "evt-branch-2-test",
        event_occurrence_date: "2026-11-01"
      })
    ).rejects.toMatchObject({ message: expect.stringMatching(/precede/i) });

    // 4. Invalid calendar date
    await expect(
      saveChurchStream({
        branch_id: "branch-2",
        title: "Bad Calendar Date Broadcast",
        description: "",
        platform: "youtube",
        privacy: "public",
        status: "scheduled",
        embed_url: "",
        scheduled_start: "2026-12-20T09:00:00.000Z",
        event_id: "evt-branch-2-test",
        event_occurrence_date: "2026-02-31"
      })
    ).rejects.toThrow(/valid YYYY-MM-DD/i);

    // 5. Orphan occurrence date without event_id
    await expect(
      saveChurchStream({
        branch_id: "branch-1",
        title: "Orphan Occurrence Broadcast",
        description: "",
        platform: "youtube",
        privacy: "public",
        status: "scheduled",
        embed_url: "",
        scheduled_start: "2026-12-20T09:00:00.000Z",
        event_id: null,
        event_occurrence_date: "2026-12-20"
      })
    ).rejects.toThrow(/requires a linked church event/i);

    // 6. Church-wide event linked cleanly when branch_id is null
    const churchWide = await saveChurchStream({
      branch_id: null,
      title: "National Church Convocation",
      description: "All campuses live",
      platform: "youtube",
      privacy: "public",
      status: "scheduled",
      embed_url: "",
      scheduled_start: "2026-12-25T09:00:00.000Z",
      event_id: "evt-church-wide-test",
      event_occurrence_date: "2026-12-25"
    });
    expect(churchWide.branch_id).toBeNull();
    expect(churchWide.event_id).toBe("evt-church-wide-test");
    expect(churchWide.event_occurrence_date).toBe("2026-12-25");
  });
});
