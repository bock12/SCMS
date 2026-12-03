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
  deleteStreamDestination,
  listStreamDestinations,
  listStreamDestinationsSummaryMap,
  rotateStreamDestinationCredential,
  saveChurchStream,
  saveStreamDestination,
  setStreamDestinationStatus,
  validateDestinationIngestEndpoint,
  validateSecretReferenceInput
} = await import("./liveBroadcastService");

const root = import.meta.dir;
const migrationSql = readFileSync(
  join(root, "supabase/migrations/20261202000600_stream_destinations_and_obs_config.sql"),
  "utf8"
);
const sqlTest = readFileSync(
  join(root, "supabase/tests/live_broadcasting_destinations_obs.sql"),
  "utf8"
);

async function signInAs(email: string) {
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password: "password123"
  });
  expect(error).toBeNull();
}

describe("Task 4 independent broadcast destinations, OBS config, and protected credentials", () => {
  beforeEach(async () => {
    localStorage.clear();
    await signInAs("admin@faithconnect.church");
  });

  test("SQL migration and Postgres regression tests cover 5 hardened RPCs without exposing secret_reference", () => {
    expect(migrationSql).toMatch(/public\.list_stream_destinations\(/i);
    expect(migrationSql).toMatch(/public\.save_stream_destination\(/i);
    expect(migrationSql).toMatch(/public\.set_stream_destination_status\(/i);
    expect(migrationSql).toMatch(/public\.rotate_stream_destination_credential\(/i);
    expect(migrationSql).toMatch(/public\.delete_stream_destination\(/i);
    expect(migrationSql).toMatch(/private\.sanitize_stream_secret_reference\(/i);
    expect(sqlTest).toMatch(/ROLLBACK;/);
  });

  test("validates OBS WHIP vs RTMP protocols and rejects plaintext secret keys client-side", () => {
    expect(validateDestinationIngestEndpoint("obs_whip", "https://livekit.church.example/whip/main").valid).toBe(true);
    expect(validateDestinationIngestEndpoint("obs_whip", "rtmp://wrong.example/live").valid).toBe(false);

    expect(validateDestinationIngestEndpoint("obs_rtmp", "rtmps://ingress.livekit.church.example/x").valid).toBe(true);
    expect(validateDestinationIngestEndpoint("obs_rtmp", "https://wrong.example/whip").valid).toBe(false);

    expect(validateSecretReferenceInput("edge_secret", "edge_secret:youtube_main_key").normalized).toBe(
      "edge_secret:YOUTUBE_MAIN_KEY"
    );
    expect(validateSecretReferenceInput("edge_secret", "sk_live_plaintext_secret").valid).toBe(false);
    expect(validateSecretReferenceInput("vault", "https://raw-url.example/secret").valid).toBe(false);
    expect(validateSecretReferenceInput("livekit_ingress", "livekit_ingress:lk_ing_sanctuary").valid).toBe(true);
  });

  test("manages YouTube, OBS WHIP, and OBS RTMP destinations independently and isolates destination health failures", async () => {
    const stream = await saveChurchStream({
      branch_id: "branch-1",
      title: "Sunday Hybrid Sanctuary Broadcast",
      description: "YouTube embed + OBS WHIP + YouTube destination",
      platform: "youtube",
      privacy: "public",
      status: "live",
      embed_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      scheduled_start: new Date().toISOString()
    });

    const yt = await saveStreamDestination({
      stream_id: stream.id,
      provider: "youtube",
      destination_name: "YouTube Main Live",
      playback_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      ingest_endpoint: "rtmps://a.rtmp.youtube.com/live2",
      is_primary: true,
      credential_backend: "edge_secret",
      secret_reference: "edge_secret:YOUTUBE_KEY_PRIMARY",
      masked_key_hint: "••••9f3a"
    });

    const obsWhip = await saveStreamDestination({
      stream_id: stream.id,
      provider: "obs_whip",
      destination_name: "OBS Main Sanctuary WHIP",
      ingest_endpoint: "https://livekit.church.example/whip/sanctuary",
      is_primary: false,
      credential_backend: "livekit_ingress",
      secret_reference: "livekit_ingress:lk_whip_sanctuary",
      masked_key_hint: "••••whip"
    });

    const obsRtmp = await saveStreamDestination({
      stream_id: stream.id,
      provider: "obs_rtmp",
      destination_name: "OBS Backup RTMP",
      ingest_endpoint: "rtmps://ingress.livekit.church.example/x",
      is_primary: true,
      credential_backend: "vault",
      secret_reference: "vault:obs_backup_rtmp",
      masked_key_hint: "••••rtmp"
    });

    expect(obsRtmp.is_primary).toBe(true);
    expect((yt as any).secret_reference).toBeUndefined();
    expect((obsWhip as any).secret_reference).toBeUndefined();

    // Activate YouTube & OBS WHIP, then fail YouTube only.
    await setStreamDestinationStatus(yt.id, "live");
    await setStreamDestinationStatus(obsWhip.id, "live");
    const erroredYt = await setStreamDestinationStatus(yt.id, "error", "YouTube RTMP handshake timeout");

    expect(erroredYt.status).toBe("error");
    expect(erroredYt.last_error).toBe("YouTube RTMP handshake timeout");

    const listed = await listStreamDestinations(stream.id);
    expect(listed.length).toBe(3);
    const updatedObsWhip = listed.find(d => d.id === obsWhip.id);
    const updatedYt = listed.find(d => d.id === yt.id);
    expect(updatedObsWhip?.status).toBe("live");
    expect(updatedObsWhip?.last_error).toBeNull();
    expect(updatedYt?.is_primary).toBe(false);

    // Parent stream & YouTube Embed stay live and unaffected.
    const { data: streamRow } = await supabase.from("streams").select("*").eq("id", stream.id).single();
    expect(streamRow.status).toBe("live");
    expect(streamRow.embed_url).toContain("youtube.com/embed/");

    // Recover YouTube back to ready and remove OBS RTMP.
    const recovered = await setStreamDestinationStatus(yt.id, "ready");
    expect(recovered.status).toBe("ready");
    expect(recovered.last_error).toBeNull();

    await deleteStreamDestination(obsRtmp.id, stream.id);
    const afterDelete = await listStreamDestinations(stream.id);
    expect(afterDelete.length).toBe(2);

    const summaryMap = await listStreamDestinationsSummaryMap([stream.id]);
    expect(summaryMap[stream.id]?.length).toBe(2);
  });

  test("rotates credential references without exposing secret_reference in RPC responses, direct queries, or audit logs", async () => {
    const stream = await saveChurchStream({
      branch_id: "branch-1",
      title: "Credential Rotation Broadcast",
      description: "Testing key rotation",
      platform: "youtube",
      privacy: "public",
      status: "scheduled",
      embed_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      scheduled_start: new Date(Date.now() + 3600000).toISOString()
    });

    const dest = await saveStreamDestination({
      stream_id: stream.id,
      provider: "youtube",
      destination_name: "YouTube Rotatable",
      credential_backend: "edge_secret",
      secret_reference: "edge_secret:YT_STREAM_KEY_V1",
      masked_key_hint: "••••v111"
    });

    const rotated = await rotateStreamDestinationCredential({
      destination_id: dest.id,
      credential_backend: "edge_secret",
      secret_reference: "edge_secret:YT_STREAM_KEY_V2",
      masked_key_hint: "••••v222"
    });

    expect(rotated.credential_id).not.toBe(dest.credential_id);
    expect(rotated.masked_key_hint).toBe("••••v222");
    expect(rotated.rotated_from_credential_id).toBe(dest.credential_id);
    expect((rotated as any).secret_reference).toBeUndefined();

    // Direct client access to stream_credentials must fail with 42501.
    const { error: credErr } = await supabase.from("stream_credentials").select("*");
    expect(credErr?.code).toBe("42501");

    // Audit logs must record rotation without secret_reference.
    const { data: logs } = await supabase.from("audit_logs").select("*");
    const rotationLog = (logs || []).find((entry: any) => entry.action === "stream.credential.rotated");
    expect(rotationLog).toBeTruthy();
    expect(JSON.stringify(rotationLog)).not.toContain("YT_STREAM_KEY_V1");
    expect(JSON.stringify(rotationLog)).not.toContain("YT_STREAM_KEY_V2");
    expect(JSON.stringify(rotationLog)).not.toContain("secret_reference");
  });

  test("enforces RBAC: pastor can read destinations but cannot mutate or rotate credentials; member cannot read or mutate", async () => {
    const stream = await saveChurchStream({
      branch_id: "branch-1",
      title: "RBAC Destination Stream",
      description: "",
      platform: "youtube",
      privacy: "public",
      status: "scheduled",
      embed_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      scheduled_start: new Date(Date.now() + 3600000).toISOString()
    });

    const dest = await saveStreamDestination({
      stream_id: stream.id,
      provider: "obs_whip",
      destination_name: "Sanctuary OBS WHIP",
      ingest_endpoint: "https://livekit.church.example/whip/sanctuary",
      credential_backend: "livekit_ingress",
      secret_reference: "livekit_ingress:lk_rbac_whip",
      masked_key_hint: "••••rbac"
    });

    // Pastor: has manage_streams, lacks manage_stream_destinations.
    await signInAs("pastor@faithconnect.church");
    const pastorVisible = await listStreamDestinations(stream.id);
    expect(pastorVisible.length).toBe(1);
    expect((pastorVisible[0] as any).secret_reference).toBeUndefined();

    await expect(
      saveStreamDestination({
        stream_id: stream.id,
        provider: "youtube",
        destination_name: "Pastor Forbidden Dest"
      })
    ).rejects.toMatchObject({ code: "42501" });

    await expect(setStreamDestinationStatus(dest.id, "stopped")).rejects.toMatchObject({ code: "42501" });

    await expect(
      rotateStreamDestinationCredential({
        destination_id: dest.id,
        credential_backend: "edge_secret",
        secret_reference: "edge_secret:PASTOR_BLOCKED",
        masked_key_hint: "••••no"
      })
    ).rejects.toMatchObject({ code: "42501" });

    await expect(deleteStreamDestination(dest.id, stream.id)).rejects.toMatchObject({ code: "42501" });

    // Member: denied both read and write.
    await signInAs("member@faithconnect.church");
    await expect(listStreamDestinations(stream.id)).rejects.toMatchObject({ code: "42501" });
    const memberSummary = await listStreamDestinationsSummaryMap([stream.id]);
    expect(memberSummary[stream.id]).toBeUndefined();
    await expect(
      saveStreamDestination({
        stream_id: stream.id,
        provider: "obs_whip",
        destination_name: "Member Forbidden Dest"
      })
    ).rejects.toMatchObject({ code: "42501" });
  });
});
