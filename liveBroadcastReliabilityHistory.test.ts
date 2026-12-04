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
  deleteStreamRecording,
  enterStreamStage,
  formatStreamDuration,
  listStreamJoinRequests,
  listStreamOperationalEvents,
  listStreamOperationalSummaries,
  listStreamRecordings,
  reportStreamParticipantConnection,
  reviewStreamJoinRequest,
  saveChurchStream,
  saveStreamRecording,
  setChurchStreamStatus,
  setStreamStageEnabled,
  submitStreamJoinRequest,
  syncLiveKitStageRoom
} = await import("./liveBroadcastService");
const { evaluateLiveKitDisconnectRecovery } = await import("./LiveKitStageRoom");
const { DisconnectReason } = await import("livekit-client");

const root = import.meta.dir;
const migrationSql = readFileSync(
  join(root, "supabase/migrations/20261203000100_live_broadcast_reliability_and_history.sql"),
  "utf8"
);
const sqlTest = readFileSync(
  join(root, "supabase/tests/live_broadcasting_reliability_history.sql"),
  "utf8"
);
const webhookFn = readFileSync(
  join(root, "supabase/functions/livekit-webhook/index.ts"),
  "utf8"
);
const stageTokenFn = readFileSync(
  join(root, "supabase/functions/livekit-stage-token/index.ts"),
  "utf8"
);
const envExample = readFileSync(join(root, ".env.example"), "utf8");

async function signInAs(email: string) {
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password: "password123"
  });
  expect(error).toBeNull();
}

describe("Task 7 Broadcast Reliability, Lifecycle Management & Production Readiness", () => {
  beforeEach(async () => {
    localStorage.clear();
    await signInAs("admin@faithconnect.church");
  });

  test("security & migration invariants: dollar-quoting valid, webhook strictly service_role + HMAC/SHA-256 + exp verified, no leaked secrets", () => {
    // Regression guard against invalid single-$ delimiter in PostgreSQL PL/pgSQL functions
    expect(migrationSql).not.toMatch(/\nas \$\r?\n/);
    expect(migrationSql).toMatch(/public\.process_livekit_webhook_event\(/i);
    expect(migrationSql).toMatch(/grant execute on function public\.process_livekit_webhook_event[\s\S]*to service_role/i);
    expect(migrationSql).toMatch(/revoke all on function public\.process_livekit_webhook_event[\s\S]*from public, anon, authenticated/i);
    expect(migrationSql).toMatch(/public\.reconcile_livekit_room_state\(/i);
    expect(migrationSql).toMatch(/public\.list_stream_join_requests\(/i);
    expect(sqlTest).toMatch(/ROLLBACK;/);

    // Webhook edge function cryptographic checks
    expect(webhookFn).toMatch(/crypto\.subtle\.verify\("HMAC"/);
    expect(webhookFn).toMatch(/crypto\.subtle\.digest\(\s*"SHA-256"/);
    expect(webhookFn).toMatch(/constantTimeEqual/);
    expect(webhookFn).toMatch(/typeof claims\.exp !== "number"/);
    expect(webhookFn).toMatch(/Deno\.env\.get\("LIVEKIT_API_SECRET"\)/);

    // sync_room propagates 502 on RoomService failure instead of faking empty room state
    expect(stageTokenFn).toMatch(/action === "sync_room"/);
    expect(stageTokenFn).toMatch(/reconcile_livekit_room_state/);
    expect(stageTokenFn).toMatch(/if \(!roomsRes\.ok\)[\s\S]*502/);

    // Browser .env.example never exposes LiveKit server secrets
    expect(envExample).not.toMatch(/LIVEKIT_API_SECRET|LIVEKIT_API_KEY|SUPABASE_SERVICE_ROLE_KEY/);
  });

  test("evaluates recoverable vs terminal LiveKit disconnects accurately", () => {
    const activeStream = { status: "live" as const, stage_enabled: true };
    const endedStream = { status: "ended" as const, stage_enabled: true };
    const activeJoin = {
      id: "jr-1",
      status: "on_stage" as const,
      expires_at: new Date(Date.now() + 120000).toISOString()
    };

    // Moderator removal (enum or string) is terminal -> offline, not recoverable
    const removed = evaluateLiveKitDisconnectRecovery({
      reason: DisconnectReason.PARTICIPANT_REMOVED,
      stream: activeStream,
      mode: "speaker",
      joinRequest: activeJoin
    });
    expect(removed.recoverable).toBe(false);
    expect(removed.telemetryState).toBe("offline");

    const selfLeft = evaluateLiveKitDisconnectRecovery({
      reason: DisconnectReason.CLIENT_INITIATED,
      stream: activeStream,
      mode: "speaker",
      joinRequest: activeJoin
    });
    expect(selfLeft.recoverable).toBe(false);
    expect(selfLeft.telemetryState).toBe("offline");

    // Unexpected network drop while approved & live -> 90s grace recovery ('dropped')
    const dropped = evaluateLiveKitDisconnectRecovery({
      reason: "UNKNOWN_REASON",
      stream: activeStream,
      mode: "speaker",
      joinRequest: activeJoin
    });
    expect(dropped.recoverable).toBe(true);
    expect(dropped.telemetryState).toBe("dropped");
    expect(dropped.severity).toBe("warning");

    // Ended broadcast is non-recoverable
    const streamEnded = evaluateLiveKitDisconnectRecovery({
      reason: "UNKNOWN_REASON",
      stream: endedStream,
      mode: "speaker",
      joinRequest: activeJoin
    });
    expect(streamEnded.recoverable).toBe(false);
    expect(streamEnded.telemetryState).toBe("offline");
  });

  test("handles unexpected drop telemetry, grace recovery, room sync, recordings RBAC, and atomic broadcast termination", async () => {
    const stream = await saveChurchStream({
      branch_id: "branch-1",
      title: "Sunday Service Reliability & History",
      description: "Live service testing Task 7 lifecycle",
      platform: "youtube",
      privacy: "branch",
      status: "live",
      broadcast_mode: "hybrid",
      embed_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      scheduled_start: new Date().toISOString()
    });
    await setStreamStageEnabled(stream.id, true);

    // Member raises hand -> Pastor approves -> Member enters stage
    await signInAs("member@faithconnect.church");
    const joinReq = await submitStreamJoinRequest(stream.id, "audio_video", "Sharing prayer");

    await signInAs("pastor@faithconnect.church");
    await reviewStreamJoinRequest(joinReq.id, "approved", 15);

    await signInAs("member@faithconnect.church");
    const entered = await enterStreamStage(joinReq.id);
    expect(entered.status).toBe("on_stage");
    expect(entered.connection_state).toBe("connected");

    // Member encounters unexpected disconnect -> grace_disconnected window with 90s grace deadline
    await reportStreamParticipantConnection(stream.id, "dropped", "Network interruption", "warning");
    let stageList = await listStreamJoinRequests(stream.id);
    const droppedRow = stageList.find(j => j.id === joinReq.id);
    expect(droppedRow?.connection_state).toBe("grace_disconnected");
    expect(droppedRow?.reconnect_grace_until).toBeTruthy();

    // Member reconnects -> connection_state restored to 'connected', grace cleared
    await reportStreamParticipantConnection(stream.id, "connected", "Reconnected", "info");
    stageList = await listStreamJoinRequests(stream.id);
    const reconnectedRow = stageList.find(j => j.id === joinReq.id);
    expect(reconnectedRow?.connection_state).toBe("connected");
    expect(reconnectedRow?.reconnect_grace_until).toBeNull();

    // Ordinary member cannot synchronize LiveKit room or view operator operational events
    await expect(syncLiveKitStageRoom(stream.id)).rejects.toThrow(/permission/i);
    const memberOps = await listStreamOperationalEvents(stream.id);
    expect(memberOps).toEqual([]);

    // Admin creates unpublished recording -> hidden from ordinary member until published
    await signInAs("admin@faithconnect.church");
    const draftRec = await saveStreamRecording({
      stream_id: stream.id,
      recording_title: "Sunday Full Service Replay",
      provider: "manual_url",
      playback_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      status: "ready",
      duration_seconds: 3900,
      is_published: false
    });
    expect(draftRec.is_published).toBe(false);
    expect(formatStreamDuration(draftRec.duration_seconds)).toBe("1h 05m");

    await signInAs("member@faithconnect.church");
    expect(await listStreamRecordings(stream.id)).toEqual([]);

    // Admin rejects unsafe javascript: URL, then publishes valid replay
    await signInAs("admin@faithconnect.church");
    await expect(
      saveStreamRecording({
        stream_id: stream.id,
        recording_title: "Unsafe Replay",
        provider: "manual_url",
        playback_url: "javascript:alert(1)",
        status: "ready",
        is_published: true
      })
    ).rejects.toThrow(/https:\/\//i);

    const publishedRec = await saveStreamRecording({
      id: draftRec.id,
      stream_id: stream.id,
      recording_title: "Sunday Full Service Replay",
      provider: "manual_url",
      playback_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      status: "ready",
      duration_seconds: 3900,
      is_published: true
    });
    expect(publishedRec.is_published).toBe(true);

    await signInAs("member@faithconnect.church");
    const visibleToMember = await listStreamRecordings(stream.id);
    expect(visibleToMember.length).toBe(1);
    expect(visibleToMember[0].id).toBe(publishedRec.id);

    // Operator reconciles LiveKit room state & reads analytics summary + operational events
    await signInAs("admin@faithconnect.church");
    const syncRes = await syncLiveKitStageRoom(stream.id);
    expect(syncRes.ok).toBe(true);

    const summaries = await listStreamOperationalSummaries(stream.id);
    expect(summaries.length).toBe(1);
    expect(summaries[0].recordings_count).toBe(1);
    expect(summaries[0].published_recordings_count).toBe(1);
    expect(summaries[0].stage_participants_count).toBe(1);
    expect(summaries[0].warning_events_count).toBeGreaterThanOrEqual(1);

    // Ending the broadcast closes stage_enabled, expires active speaker & resets connection_state, and logs termination
    const endedStream = await setChurchStreamStatus(stream.id, "ended");
    expect(endedStream.status).toBe("ended");
    expect(endedStream.stage_enabled).toBe(false);

    const afterStopList = await listStreamJoinRequests(stream.id);
    const closedReq = afterStopList.find(j => j.id === joinReq.id);
    expect(closedReq?.status).toBe("expired");
    expect(closedReq?.connection_state).toBe("offline");
    expect(closedReq?.reconnect_grace_until).toBeNull();

    const opEvents = await listStreamOperationalEvents(stream.id);
    expect(opEvents.some(ev => ev.event_type === "stream.lifecycle.terminated")).toBe(true);

    // Admin can delete a recording; member cannot
    await signInAs("member@faithconnect.church");
    await expect(deleteStreamRecording(publishedRec.id, stream.id)).rejects.toThrow(/permission/i);

    await signInAs("admin@faithconnect.church");
    await deleteStreamRecording(publishedRec.id, stream.id);
    expect(await listStreamRecordings(stream.id)).toEqual([]);
  });
});
