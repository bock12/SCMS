import { beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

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
  cancelStreamJoinRequest,
  deleteStreamPrayerRequest,
  enterStreamStage,
  listStreamJoinRequests,
  listStreamPrayerRequests,
  reviewStreamJoinRequest,
  saveChurchStream,
  setChurchStreamStatus,
  setStreamStageEnabled,
  submitStreamJoinRequest,
  submitStreamPrayerRequest,
  subscribeToStreamJoinRequests,
  subscribeToStreamPrayerRequests,
  updateStreamPrayerRequest
} = await import("./liveBroadcastService");

const root = import.meta.dir;
const migrationSql = readFileSync(
  join(root, "supabase/migrations/20261202000700_stream_prayer_and_stage_workflows.sql"),
  "utf8"
);
const sqlTest = readFileSync(
  join(root, "supabase/tests/live_broadcasting_prayer_and_stage.sql"),
  "utf8"
);

async function signInAs(email: string) {
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password: "password123"
  });
  expect(error).toBeNull();
}

describe("Task 5 Private & Shared Prayer Requests + Raise-Hand Stage Workflows", () => {
  beforeEach(async () => {
    localStorage.clear();
    await signInAs("admin@faithconnect.church");
  });

  test("migration and PostgreSQL tests enforce hardened RPC grants, privacy isolation, and self-approval guards", () => {
    expect(migrationSql).toMatch(/public\.set_stream_stage_enabled\(/i);
    expect(migrationSql).toMatch(/public\.list_stream_prayer_requests\(/i);
    expect(migrationSql).toMatch(/public\.submit_stream_prayer_request\(/i);
    expect(migrationSql).toMatch(/public\.update_stream_prayer_request\(/i);
    expect(migrationSql).toMatch(/public\.delete_stream_prayer_request\(/i);
    expect(migrationSql).toMatch(/public\.list_stream_join_requests\(/i);
    expect(migrationSql).toMatch(/public\.submit_stream_join_request\(/i);
    expect(migrationSql).toMatch(/public\.cancel_stream_join_request\(/i);
    expect(migrationSql).toMatch(/public\.review_stream_join_request\(/i);
    expect(migrationSql).toMatch(/public\.enter_stream_stage\(/i);
    expect(migrationSql).toMatch(/private\.audit_stream_prayer_request_changes\(/i);
    expect(migrationSql).toMatch(/private\.expire_stage_requests_on_stream_close\(/i);
    expect(sqlTest).toMatch(/ROLLBACK;/);
  });

  test("enforces private vs shared prayer request isolation, pastoral stewardship, requester delete, and audit privacy", async () => {
    const stream = await saveChurchStream({
      branch_id: "br-hq",
      title: "Sunday Evening Prayer Broadcast",
      description: "Worship and intercession",
      platform: "youtube",
      privacy: "public",
      status: "live",
      broadcast_mode: "external_embed",
      embed_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      scheduled_start: new Date().toISOString()
    });

    await signInAs("member@faithconnect.church");
    const privateReq = await submitStreamPrayerRequest(
      stream.id,
      "PRIVATE_FAMILY_MATTER_TOKEN_771",
      "private"
    );
    const sharedReq = await submitStreamPrayerRequest(
      stream.id,
      "SHARED_THANKSGIVING_TOKEN_228",
      "shared"
    );

    expect(privateReq.privacy_level).toBe("private");
    expect(sharedReq.privacy_level).toBe("shared");

    // Same member sees both their private and shared requests.
    const ownList = await listStreamPrayerRequests(stream.id);
    expect(ownList.some(item => item.id === privateReq.id)).toBe(true);
    expect(ownList.some(item => item.id === sharedReq.id)).toBe(true);

    // Technical church admin (NO view_private_prayer_requests) cannot see, update, or delete private prayers.
    await signInAs("churchadmin@faithconnect.church");
    const adminVisible = await listStreamPrayerRequests(stream.id);
    expect(adminVisible.some(item => item.id === privateReq.id)).toBe(false);
    expect(adminVisible.some(item => item.id === sharedReq.id)).toBe(true);

    await expect(
      updateStreamPrayerRequest(privateReq.id, { status: "praying" })
    ).rejects.toThrow(/private prayer/i);
    await expect(deleteStreamPrayerRequest(privateReq.id)).rejects.toThrow(/private prayer/i);

    // Technical admin CAN update shared prayer status.
    const updatedShared = await updateStreamPrayerRequest(sharedReq.id, { status: "praying" });
    expect(updatedShared.status).toBe("praying");

    // Pastor (HAS view_private_prayer_requests) CAN view and steward private prayer.
    await signInAs("pastor@faithconnect.church");
    const pastorVisible = await listStreamPrayerRequests(stream.id);
    expect(pastorVisible.some(item => item.id === privateReq.id)).toBe(true);

    const updatedPrivate = await updateStreamPrayerRequest(privateReq.id, { status: "answered" });
    expect(updatedPrivate.status).toBe("answered");

    // Verify audit logs recorded events without leaking raw confidential text.
    await signInAs("admin@faithconnect.church");
    const { data: logs } = await supabase
      .from("audit_logs")
      .select("*")
      .eq("entity_type", "stream_prayer_request");
    expect((logs || []).length).toBeGreaterThanOrEqual(3);
    for (const row of logs || []) {
      const serialized = JSON.stringify(row.details || {});
      expect(serialized).not.toContain("PRIVATE_FAMILY_MATTER_TOKEN_771");
      expect(serialized).not.toContain("SHARED_THANKSGIVING_TOKEN_228");
    }

    // Requester deletes own private and shared prayer requests.
    await signInAs("member@faithconnect.church");
    expect(await deleteStreamPrayerRequest(privateReq.id)).toBe(true);
    expect(await deleteStreamPrayerRequest(sharedReq.id)).toBe(true);
    const afterDelete = await listStreamPrayerRequests(stream.id);
    expect(afterDelete.some(item => item.id === privateReq.id || item.id === sharedReq.id)).toBe(false);
  });

  test("enforces Raise-Hand stage lifecycle, duplicate guard, self-approval block, enter/remove, and auto-expiry", async () => {
    const stream = await saveChurchStream({
      branch_id: "br-hq",
      title: "Interactive Youth Testimony Night",
      description: "Live service with Raise-Hand stage",
      platform: "youtube",
      privacy: "public",
      status: "live",
      broadcast_mode: "external_embed",
      embed_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      scheduled_start: new Date().toISOString()
    });
    expect(stream.stage_enabled).toBe(false);

    // Stage closed -> member Raise-Hand rejected.
    await signInAs("member@faithconnect.church");
    await expect(
      submitStreamJoinRequest(stream.id, "audio_video", "Ready to share testimony")
    ).rejects.toThrow(/stage/i);

    // Member cannot open stage.
    await expect(setStreamStageEnabled(stream.id, true)).rejects.toThrow(/permission/i);

    // Admin enables interactive stage.
    await signInAs("churchadmin@faithconnect.church");
    const openedStream = await setStreamStageEnabled(stream.id, true);
    expect(openedStream.stage_enabled).toBe(true);

    // Subscribe to realtime stage callbacks cleanly.
    let realtimeHits = 0;
    const unsubscribeStage = subscribeToStreamJoinRequests(stream.id, () => {
      realtimeHits += 1;
    });
    const unsubscribePrayers = subscribeToStreamPrayerRequests(stream.id, () => {});

    // Member submits Raise-Hand request; duplicate rejected; cannot enter before approval.
    await signInAs("member@faithconnect.church");
    const joinReq = await submitStreamJoinRequest(stream.id, "audio_video", "Please bring me on stage");
    expect(joinReq.status).toBe("pending");
    await expect(submitStreamJoinRequest(stream.id, "audio", "Dup")).rejects.toThrow(/active stage/i);
    await expect(enterStreamStage(joinReq.id)).rejects.toThrow(/approved/i);

    // Self-approval block: Pastor raises hand and tries to approve/remove self.
    await signInAs("pastor@faithconnect.church");
    const pastorSelfReq = await submitStreamJoinRequest(stream.id, "audio", "Sound check");
    await expect(reviewStreamJoinRequest(pastorSelfReq.id, "approved", 20)).rejects.toThrow(/self-approval/i);
    await expect(reviewStreamJoinRequest(pastorSelfReq.id, "removed", 20)).rejects.toThrow(/self-approval/i);
    const withdrawn = await cancelStreamJoinRequest(pastorSelfReq.id);
    expect(withdrawn.status).toBe("cancelled");

    // Pastor approves member request.
    const approved = await reviewStreamJoinRequest(joinReq.id, "approved", 15);
    expect(approved.status).toBe("approved");
    expect(Date.parse(approved.expires_at || "")).toBeGreaterThan(Date.now());

    // Member cannot review stage requests.
    await signInAs("member@faithconnect.church");
    await expect(reviewStreamJoinRequest(joinReq.id, "removed", 15)).rejects.toThrow(/permission/i);

    // Approved member enters live stage.
    const onStage = await enterStreamStage(joinReq.id);
    expect(onStage.status).toBe("on_stage");
    expect(Boolean(onStage.stage_joined_at)).toBe(true);

    // Pastor removes participant from stage.
    await signInAs("pastor@faithconnect.church");
    const removed = await reviewStreamJoinRequest(joinReq.id, "removed", 15);
    expect(removed.status).toBe("removed");
    expect(removed.expires_at).toBeNull();
    expect(Boolean(removed.stage_left_at)).toBe(true);

    // Member submits a new request, then stage closure auto-expires it.
    await signInAs("member@faithconnect.church");
    const secondReq = await submitStreamJoinRequest(stream.id, "audio", "Second turn");
    expect(secondReq.status).toBe("pending");

    await signInAs("churchadmin@faithconnect.church");
    const closedStream = await setStreamStageEnabled(stream.id, false);
    expect(closedStream.stage_enabled).toBe(false);

    await signInAs("member@faithconnect.church");
    const listAfterClose = await listStreamJoinRequests(stream.id);
    const expiredSecond = listAfterClose.find(item => item.id === secondReq.id);
    expect(expiredSecond?.status).toBe("expired");

    // Re-open stage, raise hand, and end stream -> also auto-expires active request.
    await signInAs("churchadmin@faithconnect.church");
    await setStreamStageEnabled(stream.id, true);
    await signInAs("member@faithconnect.church");
    const thirdReq = await submitStreamJoinRequest(stream.id, "audio", "Final benediction");
    expect(thirdReq.status).toBe("pending");

    await signInAs("churchadmin@faithconnect.church");
    await setChurchStreamStatus(stream.id, "ended");

    await signInAs("member@faithconnect.church");
    const listAfterEnd = await listStreamJoinRequests(stream.id);
    expect(listAfterEnd.find(item => item.id === thirdReq.id)?.status).toBe("expired");

    expect(realtimeHits).toBeGreaterThanOrEqual(4);
    unsubscribeStage();
    unsubscribePrayers();
  });
});
