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
  closeLiveKitStageRoom,
  requestLiveKitStageToken,
  reviewStreamJoinRequest,
  revokeLiveKitStageParticipant,
  saveChurchStream,
  setChurchStreamStatus,
  setStreamStageEnabled,
  submitStreamJoinRequest
} = await import("./liveBroadcastService");
const { evaluateLiveKitStageTermination } = await import("./LiveKitStageRoom");

const root = import.meta.dir;
const migrationSql = readFileSync(
  join(root, "supabase/migrations/20261202000800_livekit_stage_token_authorization.sql"),
  "utf8"
);
const sqlTest = readFileSync(
  join(root, "supabase/tests/live_broadcasting_livekit_tokens.sql"),
  "utf8"
);
const edgeFnCode = readFileSync(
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

describe("Task 6 LiveKit Stage Token Authorization & Interactive Media", () => {
  beforeEach(async () => {
    localStorage.clear();
    await signInAs("admin@faithconnect.church");
  });

  test("server-side token security invariants: secrets stay in Edge Function only and SQL migration hardens RPCs", () => {
    expect(migrationSql).toMatch(/public\.authorize_livekit_stage_token\(/i);
    expect(migrationSql).toMatch(/public\.authorize_livekit_stage_kick\(/i);
    expect(migrationSql).toMatch(/security definer/i);
    expect(migrationSql).toMatch(/revoke all on function public\.authorize_livekit_stage_token/i);
    expect(sqlTest).toMatch(/ROLLBACK;/);

    expect(edgeFnCode).toMatch(/Deno\.env\.get\(['"]LIVEKIT_API_SECRET['"]\)/);
    expect(edgeFnCode).toMatch(/authorize_livekit_stage_token/);
    expect(edgeFnCode).toMatch(/authorize_livekit_stage_kick/);
    expect(edgeFnCode).toMatch(/crypto\.subtle\.sign/);
    expect(envExample).not.toMatch(/LIVEKIT_API_SECRET/);
  });

  test("enforces viewer vs speaker vs host LiveKit stage token authorization and prevents self-granting", async () => {
    const stream = await saveChurchStream({
      branch_id: "branch-1",
      title: "Sunday Interactive LiveKit Stage",
      description: "Live worship and testimonies",
      platform: "youtube",
      privacy: "public",
      status: "live",
      broadcast_mode: "hybrid",
      embed_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      scheduled_start: new Date().toISOString()
    });

    // While stage_enabled is false, members cannot authorize viewer or speaker tokens.
    await signInAs("member@faithconnect.church");
    await expect(requestLiveKitStageToken(stream.id, "viewer")).rejects.toThrow(/closed/i);
    await expect(requestLiveKitStageToken(stream.id, "speaker")).rejects.toThrow(/closed/i);
    await expect(requestLiveKitStageToken(stream.id, "host")).rejects.toThrow(/pastor|moderator/i);

    // Admin enables interactive stage and obtains host authorization.
    await signInAs("admin@faithconnect.church");
    await setStreamStageEnabled(stream.id, true);

    const hostAuth = await requestLiveKitStageToken(stream.id, "host");
    expect(hostAuth.stageRole).toBe("host");
    expect(hostAuth.canPublish).toBe(true);
    expect(hostAuth.canPublishSources).toEqual(["microphone", "camera", "screen_share"]);
    expect(hostAuth.roomName).toBe(`stream-${stream.id.replace(/-/g, "")}`);

    // Member can subscribe as viewer with zero publish sources, but cannot request speaker before approval.
    await signInAs("member@faithconnect.church");
    const viewerAuth = await requestLiveKitStageToken(stream.id, "viewer");
    expect(viewerAuth.stageRole).toBe("viewer");
    expect(viewerAuth.canPublish).toBe(false);
    expect(viewerAuth.canSubscribe).toBe(true);
    expect(viewerAuth.canPublishSources).toEqual([]);
    expect(viewerAuth.roomAdmin).toBe(false);

    await expect(requestLiveKitStageToken(stream.id, "speaker")).rejects.toThrow(/approval/i);

    // Member raises hand for audio_video; still rejected until moderator approves.
    const joinReq = await submitStreamJoinRequest(stream.id, "audio_video", "Ready to share testimony");
    await expect(requestLiveKitStageToken(stream.id, "speaker")).rejects.toThrow(/approval/i);

    // Pastor approves with 5-minute TTL -> member obtains speaker token with clamped TTL & camera+mic sources.
    await signInAs("pastor@faithconnect.church");
    await reviewStreamJoinRequest(joinReq.id, "approved", 5);

    await signInAs("member@faithconnect.church");
    const speakerAuth = await requestLiveKitStageToken(stream.id, "speaker");
    expect(speakerAuth.stageRole).toBe("speaker");
    expect(speakerAuth.canPublish).toBe(true);
    expect(speakerAuth.canPublishSources).toEqual(["microphone", "camera"]);
    expect(speakerAuth.ttlSeconds).toBeLessThanOrEqual(300);
    expect(speakerAuth.ttlSeconds).toBeGreaterThanOrEqual(30);
    expect(speakerAuth.roomAdmin).toBe(false);

    // Audio-only approval restricts publish sources strictly to microphone.
    await signInAs("worker@faithconnect.church");
    const audioReq = await submitStreamJoinRequest(stream.id, "audio", "Prayer voice only");
    await signInAs("pastor@faithconnect.church");
    await reviewStreamJoinRequest(audioReq.id, "approved", 10);
    await signInAs("worker@faithconnect.church");
    const audioSpeakerAuth = await requestLiveKitStageToken(stream.id, "speaker");
    expect(audioSpeakerAuth.canPublishSources).toEqual(["microphone"]);

    // Pastor removes speaker -> speaker token authorization immediately denied + kick endpoint enforces non-self check.
    await signInAs("pastor@faithconnect.church");
    await expect(revokeLiveKitStageParticipant(stream.id, "usr-pastor-1")).rejects.toThrow(/self-moderate/i);
    await reviewStreamJoinRequest(joinReq.id, "removed", 5);
    const kickRes = await revokeLiveKitStageParticipant(stream.id, "usr-member-1");
    expect(kickRes.ok).toBe(true);

    await signInAs("member@faithconnect.church");
    await expect(requestLiveKitStageToken(stream.id, "speaker")).rejects.toThrow(/approval/i);

    // Ending the broadcast rejects host, speaker, and viewer tokens and logs room closure.
    await signInAs("admin@faithconnect.church");
    const endedStream = await setChurchStreamStatus(stream.id, "ended");
    expect(endedStream.status).toBe("ended");
    await expect(requestLiveKitStageToken(stream.id, "host")).rejects.toThrow(/live/i);
    await expect(requestLiveKitStageToken(stream.id, "viewer")).rejects.toThrow(/live/i);
    const closeRes = await closeLiveKitStageRoom(stream.id);
    expect(closeRes.ok).toBe(true);
    await signInAs("worker@faithconnect.church");
    await expect(requestLiveKitStageToken(stream.id, "speaker")).rejects.toThrow(/live/i);
  });

  test("client termination evaluator disconnects immediately on stream end, stage closure, or moderator removal", () => {
    const activeStream = { status: "live" as const, stage_enabled: true };
    const endedStream = { status: "ended" as const, stage_enabled: true };
    const closedStageStream = { status: "live" as const, stage_enabled: false };

    expect(
      evaluateLiveKitStageTermination({
        stream: activeStream,
        mode: "speaker",
        joinRequest: { id: "jr-1", status: "on_stage", expires_at: new Date(Date.now() + 60000).toISOString() }
      }).shouldDisconnect
    ).toBe(false);

    expect(
      evaluateLiveKitStageTermination({
        stream: endedStream,
        mode: "host"
      }).shouldDisconnect
    ).toBe(true);

    expect(
      evaluateLiveKitStageTermination({
        stream: closedStageStream,
        mode: "viewer"
      }).shouldDisconnect
    ).toBe(true);

    // Host stays connected when closing audience stage_enabled as long as broadcast itself is still live.
    expect(
      evaluateLiveKitStageTermination({
        stream: closedStageStream,
        mode: "host"
      }).shouldDisconnect
    ).toBe(false);

    expect(
      evaluateLiveKitStageTermination({
        stream: activeStream,
        mode: "speaker",
        joinRequest: { id: "jr-1", status: "removed", expires_at: null }
      })
    ).toEqual({
      shouldDisconnect: true,
      reason: "You were removed from the stage by a moderator."
    });
  });
});
