import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

type StageRole = "viewer" | "speaker" | "host";
type TokenAction = "issue_token" | "revoke_participant" | "close_room" | "sync_room";

interface AuthorizationDecision {
  stream_id: string;
  room_name: string;
  participant_identity: string;
  participant_name: string;
  stage_role: StageRole;
  request_type?: "audio" | "audio_video" | null;
  join_request_id?: string | null;
  can_publish: boolean;
  can_publish_sources: string[];
  can_subscribe: boolean;
  can_publish_data: boolean;
  room_admin: boolean;
  ttl_seconds: number;
  expires_at: string;
}

interface KickDecision {
  stream_id: string;
  room_name: string;
  target_identity: string | null;
  scope: "participant" | "room";
}

interface SyncDecision {
  stream_id: string;
  room_name: string;
  status: string;
  stage_enabled: boolean;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function keyFromEnvironment(jsonName: string, fallbackNames: string[]) {
  const encoded = Deno.env.get(jsonName);
  if (encoded) {
    try {
      const names = JSON.parse(encoded) as Record<string, string>;
      const defaultName = names.default;
      if (defaultName) {
        const value = Deno.env.get(defaultName);
        if (value) return value;
      }
    } catch {
      // Continue to fallback environment names below.
    }
  }
  for (const name of fallbackNames) {
    const value = Deno.env.get(name);
    if (value) return value;
  }
  return null;
}

function base64UrlEncodeBytes(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlEncodeJson(payload: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  return base64UrlEncodeBytes(bytes);
}

async function signLiveKitJwt(
  apiKey: string,
  apiSecret: string,
  claims: Record<string, unknown>
): Promise<string> {
  const headerSegment = base64UrlEncodeJson({ alg: "HS256", typ: "JWT" });
  const payloadSegment = base64UrlEncodeJson({ iss: apiKey, ...claims });
  const signingInput = `${headerSegment}.${payloadSegment}`;

  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(apiSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    new TextEncoder().encode(signingInput)
  );
  const signatureSegment = base64UrlEncodeBytes(new Uint8Array(signature));
  return `${signingInput}.${signatureSegment}`;
}

function normalizeLiveKitUrls(rawUrl: string): { wsUrl: string; httpUrl: string } | null {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "wss:" || parsed.protocol === "https:") {
      const base = `${parsed.host}${parsed.pathname}`.replace(/\/+$/, "");
      return { wsUrl: `wss://${base}`, httpUrl: `https://${base}` };
    }
    if (parsed.protocol === "ws:" || parsed.protocol === "http:") {
      const base = `${parsed.host}${parsed.pathname}`.replace(/\/+$/, "");
      return { wsUrl: `ws://${base}`, httpUrl: `http://${base}` };
    }
    return null;
  } catch {
    return null;
  }
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  const authorization = request.headers.get("Authorization") || "";
  const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);
  if (!tokenMatch) {
    return jsonResponse({ error: "A valid signed-in Supabase session is required." }, 401);
  }

  let body: {
    action?: TokenAction;
    streamId?: string;
    requestedRole?: StageRole;
    targetProfileId?: string;
  };
  try {
    const raw = await request.text();
    if (raw.length > 8192) return jsonResponse({ error: "Request is too large." }, 413);
    body = JSON.parse(raw);
  } catch {
    return jsonResponse({ error: "Request body must be valid JSON." }, 400);
  }

  const action: TokenAction = body.action || "issue_token";
  const streamId = body.streamId?.trim() || "";
  const requestedRole: StageRole = (body.requestedRole || "viewer") as StageRole;
  const targetProfileId = body.targetProfileId?.trim() || "";

  if (!UUID_PATTERN.test(streamId)) {
    return jsonResponse({ error: "A valid broadcast streamId is required." }, 400);
  }
  if (!["issue_token", "revoke_participant", "close_room", "sync_room"].includes(action)) {
    return jsonResponse({ error: "Unsupported LiveKit stage action." }, 400);
  }
  if (action === "issue_token" && !["viewer", "speaker", "host"].includes(requestedRole)) {
    return jsonResponse({ error: "Requested LiveKit role must be viewer, speaker, or host." }, 400);
  }
  if (action === "revoke_participant" && !UUID_PATTERN.test(targetProfileId)) {
    return jsonResponse({ error: "A valid targetProfileId is required to remove a stage participant." }, 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = keyFromEnvironment("SUPABASE_PUBLISHABLE_KEYS", [
    "SUPABASE_ANON_KEY",
    "SUPABASE_PUBLISHABLE_KEY",
  ]);
  if (!supabaseUrl || !publishableKey) {
    console.error("LiveKit Edge Function missing SUPABASE_URL or publishable key.");
    return jsonResponse({ error: "Server authentication configuration is incomplete." }, 503);
  }

  const userClient = createClient(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  try {
    const { data: authData, error: authError } = await userClient.auth.getUser(tokenMatch[1]);
    if (authError || !authData.user) {
      return jsonResponse({ error: "The signed-in session is invalid or expired." }, 401);
    }

    const livekitRawUrl = Deno.env.get("LIVEKIT_URL") || "";
    const livekitApiKey = Deno.env.get("LIVEKIT_API_KEY") || "";
    const livekitApiSecret = Deno.env.get("LIVEKIT_API_SECRET") || "";
    const normalizedUrls = normalizeLiveKitUrls(livekitRawUrl);

    if (action === "sync_room") {
      const { data: syncAuthData, error: syncAuthError } = await userClient.rpc(
        "authorize_livekit_room_sync",
        { p_stream_id: streamId }
      );
      if (syncAuthError || !syncAuthData) {
        return jsonResponse(
          { error: syncAuthError?.message || "Insufficient permission to reconcile LiveKit room state." },
          403
        );
      }

      const syncMeta = syncAuthData as SyncDecision;
      let roomExists = false;
      let activeIdentities: string[] = [];
      let recordingActive = false;
      let syncNote = "Synchronized stage grace windows in Supabase (LiveKit Cloud credentials not configured).";
      let enforcedOnLiveKit = false;

      if (normalizedUrls && livekitApiKey && livekitApiSecret) {
        enforcedOnLiveKit = true;
        const nowSeconds = Math.floor(Date.now() / 1000);
        const adminToken = await signLiveKitJwt(livekitApiKey, livekitApiSecret, {
          sub: "scms-room-reconciler",
          nbf: nowSeconds - 5,
          exp: nowSeconds + 60,
          jti: crypto.randomUUID(),
          video: {
            room: syncMeta.room_name,
            roomAdmin: true,
            roomList: true,
          },
        });

        let roomsRes: Response;
        try {
          roomsRes = await fetch(
            `${normalizedUrls.httpUrl}/twirp/livekit.RoomService/ListRooms`,
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${adminToken}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ names: [syncMeta.room_name] }),
            }
          );
        } catch (err) {
          console.error("Failed to query LiveKit ListRooms:", err);
          return jsonResponse(
            { error: "Unable to contact LiveKit RoomService to reconcile room state." },
            502
          );
        }

        if (!roomsRes.ok) {
          console.error("LiveKit ListRooms returned non-OK status:", roomsRes.status);
          return jsonResponse(
            { error: "LiveKit RoomService rejected room state inspection." },
            502
          );
        }

        const roomsJson = (await roomsRes.json()) as { rooms?: Array<{ name?: string }> };
        roomExists = Boolean(roomsJson.rooms && roomsJson.rooms.length > 0);

        if (roomExists) {
          const partsRes = await fetch(
            `${normalizedUrls.httpUrl}/twirp/livekit.RoomService/ListParticipants`,
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${adminToken}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ room: syncMeta.room_name }),
            }
          );
          if (partsRes.ok) {
            const partsJson = (await partsRes.json()) as {
              participants?: Array<{ identity?: string }>;
            };
            activeIdentities = (partsJson.participants || [])
              .map((p) => p.identity || "")
              .filter(Boolean);
          }

          try {
            const egressRes = await fetch(
              `${normalizedUrls.httpUrl}/twirp/livekit.Egress/ListEgress`,
              {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${adminToken}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({ roomName: syncMeta.room_name, active: true }),
              }
            );
            if (egressRes.ok) {
              const egressJson = (await egressRes.json()) as { items?: unknown[] };
              recordingActive = Boolean(egressJson.items && egressJson.items.length > 0);
            }
          } catch {
            // Optional egress inspection failure should not block room participant reconciliation
          }
        }

        syncNote = roomExists
          ? `Verified ${activeIdentities.length} active LiveKit participant(s) in ${syncMeta.room_name}.`
          : `Confirmed LiveKit room ${syncMeta.room_name} is inactive; reconciled Supabase stage state.`;
      }

      const { data: reconciled, error: reconcileError } = await userClient.rpc(
        "reconcile_livekit_room_state",
        {
          p_stream_id: streamId,
          p_room_exists: roomExists,
          p_active_identities: activeIdentities,
          p_recording_active: recordingActive,
          p_note: syncNote,
        }
      );

      if (reconcileError) {
        return jsonResponse(
          { error: reconcileError.message || "Failed to persist LiveKit reconciliation." },
          500
        );
      }

      return jsonResponse({
        ok: true,
        enforcedOnLiveKit,
        roomName: syncMeta.room_name,
        reconciliation: reconciled,
      });
    }

    if (action === "revoke_participant" || action === "close_room") {
      const { data: kickData, error: kickError } = await userClient.rpc(
        "authorize_livekit_stage_kick",
        {
          p_stream_id: streamId,
          p_target_profile_id: action === "revoke_participant" ? targetProfileId : null,
        }
      );

      if (kickError || !kickData) {
        return jsonResponse(
          { error: kickError?.message || "Insufficient permission to moderate the LiveKit stage." },
          403
        );
      }

      const decision = kickData as KickDecision;
      if (!normalizedUrls || !livekitApiKey || !livekitApiSecret) {
        return jsonResponse({
          ok: true,
          enforcedOnLiveKit: false,
          scope: decision.scope,
          roomName: decision.room_name,
        });
      }

      const nowSeconds = Math.floor(Date.now() / 1000);
      const adminToken = await signLiveKitJwt(livekitApiKey, livekitApiSecret, {
        sub: "scms-stage-moderator",
        nbf: nowSeconds - 5,
        exp: nowSeconds + 60,
        jti: crypto.randomUUID(),
        video: {
          room: decision.room_name,
          roomAdmin: true,
        },
      });

      const endpoint =
        action === "revoke_participant"
          ? `${normalizedUrls.httpUrl}/twirp/livekit.RoomService/RemoveParticipant`
          : `${normalizedUrls.httpUrl}/twirp/livekit.RoomService/DeleteRoom`;
      const payload =
        action === "revoke_participant"
          ? { room: decision.room_name, identity: decision.target_identity }
          : { room: decision.room_name };

      const lkResponse = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      // Treat 404 (room/participant already closed) as clean idempotent enforcement.
      if (!lkResponse.ok && lkResponse.status !== 404) {
        const text = await lkResponse.text();
        console.error("LiveKit RoomService enforcement returned non-OK:", lkResponse.status, text);
        return jsonResponse(
          { error: "Supabase moderation saved, but LiveKit room disconnect could not be confirmed." },
          502
        );
      }

      return jsonResponse({
        ok: true,
        enforcedOnLiveKit: true,
        scope: decision.scope,
        roomName: decision.room_name,
      });
    }

    // Authorize participant & compute server-enforced grants in PostgreSQL.
    const { data: decisionData, error: decisionError } = await userClient.rpc(
      "authorize_livekit_stage_token",
      {
        p_stream_id: streamId,
        p_requested_role: requestedRole,
      }
    );

    if (decisionError || !decisionData) {
      return jsonResponse(
        { error: decisionError?.message || "You are not authorized to join this LiveKit stage." },
        403
      );
    }

    const decision = decisionData as AuthorizationDecision;

    if (!normalizedUrls || !livekitApiKey || !livekitApiSecret) {
      return jsonResponse(
        {
          error:
            "LiveKit Cloud server credentials (LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET) are not configured in Supabase Edge Function secrets yet.",
          configured: false,
          authorization: {
            streamId: decision.stream_id,
            roomName: decision.room_name,
            stageRole: decision.stage_role,
            canPublish: decision.can_publish,
            canPublishSources: decision.can_publish_sources,
            ttlSeconds: decision.ttl_seconds,
          },
        },
        503
      );
    }

    const nowSeconds = Math.floor(Date.now() / 1000);
    const token = await signLiveKitJwt(livekitApiKey, livekitApiSecret, {
      sub: decision.participant_identity,
      nbf: nowSeconds - 5,
      exp: nowSeconds + decision.ttl_seconds,
      jti: crypto.randomUUID(),
      name: decision.participant_name,
      metadata: JSON.stringify({
        stage_role: decision.stage_role,
        stream_id: decision.stream_id,
        join_request_id: decision.join_request_id ?? null,
      }),
      video: {
        room: decision.room_name,
        roomJoin: true,
        canPublish: Boolean(decision.can_publish),
        canPublishSources: Array.isArray(decision.can_publish_sources)
          ? decision.can_publish_sources
          : [],
        canSubscribe: Boolean(decision.can_subscribe),
        canPublishData: Boolean(decision.can_publish_data),
        roomAdmin: Boolean(decision.room_admin),
      },
    });

    return jsonResponse({
      token,
      serverUrl: normalizedUrls.wsUrl,
      roomName: decision.room_name,
      participantIdentity: decision.participant_identity,
      participantName: decision.participant_name,
      stageRole: decision.stage_role,
      requestType: decision.request_type ?? null,
      joinRequestId: decision.join_request_id ?? null,
      canPublish: Boolean(decision.can_publish),
      canPublishSources: Array.isArray(decision.can_publish_sources)
        ? decision.can_publish_sources
        : [],
      canSubscribe: Boolean(decision.can_subscribe),
      canPublishData: Boolean(decision.can_publish_data),
      roomAdmin: Boolean(decision.room_admin),
      ttlSeconds: decision.ttl_seconds,
      expiresAt: decision.expires_at,
    });
  } catch (error) {
    console.error(
      "LiveKit stage token issuance failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return jsonResponse({ error: "LiveKit stage token request could not be completed." }, 500);
  }
});
