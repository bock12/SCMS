import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

interface LiveKitWebhookJwtClaims {
  iss?: string;
  sub?: string;
  sha256?: string;
  nbf?: number;
  exp?: number;
}

interface LiveKitWebhookEventPayload {
  id?: string;
  event?: string;
  createdAt?: number | string;
  room?: {
    name?: string;
    sid?: string;
    numParticipants?: number;
  };
  participant?: {
    identity?: string;
    sid?: string;
    name?: string;
  };
  ingressInfo?: {
    ingressId?: string;
    roomName?: string;
    state?: {
      status?: string;
      error?: string;
    };
  };
  egressInfo?: {
    egressId?: string;
    roomName?: string;
    status?: string;
    file?: {
      location?: string;
      size?: number | string;
      duration?: number | string;
    };
    streamResults?: Array<{ url?: string; status?: string }>;
  };
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function decodeBase64Url(segment: string): Uint8Array | null {
  try {
    const normalized = segment.replace(/-/g, "+").replace(/_/g, "/");
    const padLength = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + "=".repeat(padLength);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function decodeHashClaimToBytes(rawDigest: string): Uint8Array | null {
  const trimmed = rawDigest.trim();
  if (!trimmed) return null;
  if (/^[0-9a-f]{64}$/i.test(trimmed)) {
    const out = new Uint8Array(32);
    for (let i = 0; i < 32; i += 1) {
      out[i] = parseInt(trimmed.slice(i * 2, i * 2 + 2), 16);
    }
    return out;
  }
  return decodeBase64Url(trimmed);
}

async function verifyLiveKitWebhookRequest(
  rawBody: string,
  authHeader: string,
  apiKey: string,
  apiSecret: string
): Promise<{ valid: boolean; reason?: string }> {
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return { valid: false, reason: "Missing Authorization webhook signature header." };
  }

  const segments = token.split(".");
  if (segments.length !== 3) {
    return { valid: false, reason: "Malformed webhook JWT." };
  }

  const [headerSeg, payloadSeg, sigSeg] = segments;
  const headerBytes = decodeBase64Url(headerSeg);
  const payloadBytes = decodeBase64Url(payloadSeg);
  const sigBytes = decodeBase64Url(sigSeg);

  if (!headerBytes || !payloadBytes || !sigBytes) {
    return { valid: false, reason: "Invalid webhook JWT encoding." };
  }

  let header: { alg?: string };
  let claims: LiveKitWebhookJwtClaims;
  try {
    header = JSON.parse(new TextDecoder().decode(headerBytes));
    claims = JSON.parse(new TextDecoder().decode(payloadBytes));
  } catch {
    return { valid: false, reason: "Unreadable webhook JWT claims." };
  }

  if (header.alg !== "HS256") {
    return { valid: false, reason: "Unsupported webhook JWT signing algorithm." };
  }

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(apiSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const signingInput = new TextEncoder().encode(`${headerSeg}.${payloadSeg}`);
  const signatureOk = await crypto.subtle.verify("HMAC", key, sigBytes, signingInput);
  if (!signatureOk) {
    return { valid: false, reason: "Invalid webhook JWT signature." };
  }

  if (!claims.iss || claims.iss !== apiKey) {
    return { valid: false, reason: "Webhook issuer mismatch." };
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (typeof claims.nbf === "number" && claims.nbf > nowSeconds + 30) {
    return { valid: false, reason: "Webhook JWT is not yet valid." };
  }
  if (typeof claims.exp !== "number") {
    return { valid: false, reason: "Webhook JWT is missing expiration." };
  }
  if (claims.exp < nowSeconds - 30) {
    return { valid: false, reason: "Webhook JWT has expired." };
  }

  if (!claims.sha256) {
    return { valid: false, reason: "Webhook JWT is missing sha256 payload digest." };
  }

  const expectedDigestBytes = decodeHashClaimToBytes(claims.sha256);
  if (!expectedDigestBytes || expectedDigestBytes.length !== 32) {
    return { valid: false, reason: "Malformed sha256 digest in webhook JWT." };
  }

  const actualDigestBuffer = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(rawBody)
  );
  const actualDigestBytes = new Uint8Array(actualDigestBuffer);
  if (!constantTimeEqual(actualDigestBytes, expectedDigestBytes)) {
    return { valid: false, reason: "Webhook body SHA-256 digest verification failed." };
  }

  return { valid: true };
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  const livekitApiKey = Deno.env.get("LIVEKIT_API_KEY") || "";
  const livekitApiSecret = Deno.env.get("LIVEKIT_API_SECRET") || "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

  if (!livekitApiKey || !livekitApiSecret || !supabaseUrl || !serviceRoleKey) {
    console.error("LiveKit webhook missing required server secrets.");
    return jsonResponse({ error: "LiveKit webhook endpoint is not configured." }, 503);
  }

  let rawBody = "";
  try {
    rawBody = await request.text();
  } catch {
    return jsonResponse({ error: "Unable to read webhook body." }, 400);
  }

  if (rawBody.length > 262144) {
    return jsonResponse({ error: "Webhook payload exceeds 256 KB limit." }, 413);
  }

  const authHeader = request.headers.get("Authorization") || "";
  const verified = await verifyLiveKitWebhookRequest(
    rawBody,
    authHeader,
    livekitApiKey,
    livekitApiSecret
  );
  if (!verified.valid) {
    return jsonResponse({ error: verified.reason || "Unauthorized LiveKit webhook." }, 401);
  }

  let payload: LiveKitWebhookEventPayload;
  try {
    payload = JSON.parse(rawBody) as LiveKitWebhookEventPayload;
  } catch {
    return jsonResponse({ error: "Webhook body must be valid JSON." }, 400);
  }

  const eventType = String(payload.event || "").trim().toLowerCase();
  if (!eventType) {
    return jsonResponse({ error: "Webhook event field is required." }, 400);
  }

  const roomName =
    payload.room?.name ||
    payload.ingressInfo?.roomName ||
    payload.egressInfo?.roomName ||
    null;

  const participantIdentity = payload.participant?.identity || null;
  const externalEventId =
    payload.id ||
    `${eventType}:${roomName || "unknown"}:${participantIdentity || payload.egressInfo?.egressId || payload.ingressInfo?.ingressId || "none"}:${payload.createdAt || Date.now()}`;

  const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  const { data, error } = await serviceClient.rpc("process_livekit_webhook_event", {
    p_event_id: String(externalEventId),
    p_event_type: eventType,
    p_room_name: roomName,
    p_participant_identity: participantIdentity,
    p_payload: payload,
  });

  if (error) {
    console.error("Failed to persist LiveKit webhook event:", error.message);
    return jsonResponse({ error: "Failed to reconcile LiveKit webhook event." }, 500);
  }

  return jsonResponse({ ok: true, result: data });
});
