import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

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
      // Continue to standard environment variable lookup below.
    }
  }
  for (const name of fallbackNames) {
    const value = Deno.env.get(name);
    if (value) return value;
  }
  return null;
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function maskEmail(email: string): string {
  const clean = String(email || "").trim().toLowerCase();
  const atIndex = clean.indexOf("@");
  if (atIndex <= 0) return "";
  const local = clean.slice(0, atIndex);
  const domain = clean.slice(atIndex + 1);
  if (local.length <= 2) return `${local[0] || "*"}***@${domain}`;
  return `${local[0]}***${local[local.length - 1]}@${domain}`;
}

function formatMethodLabel(method: string): string {
  if (method === "mobile_money") return "Mobile Money";
  if (method === "bank_transfer") return "Bank Transfer";
  return "Card Giving Commitment";
}

function formatAmount(amount: number, currencyCode: string): string {
  const code = String(currencyCode || "USD").toUpperCase();
  const formatted = Number(amount || 0).toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return code === "USD" ? `$${formatted}` : `${code} ${formatted}`;
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  let body: { donationId?: string; receiptCode?: string };
  try {
    const raw = await request.text();
    if (raw.length > 4096) return jsonResponse({ error: "Request body is too large." }, 413);
    body = JSON.parse(raw);
  } catch {
    return jsonResponse({ error: "Request body must be valid JSON." }, 400);
  }

  const donationId = String(body.donationId || "").trim();
  const receiptCode = String(body.receiptCode || "").trim().toUpperCase();

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(donationId)) {
    return jsonResponse({ error: "A valid donation ID is required." }, 400);
  }
  if (!/^FHBC-GIV-[A-Z0-9]{6,12}$/i.test(receiptCode)) {
    return jsonResponse({ error: "A valid receipt reference code is required." }, 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = keyFromEnvironment("SUPABASE_SECRET_KEYS", [
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_SECRET_KEY",
  ]);
  if (!supabaseUrl || !serviceKey) {
    return jsonResponse(
      { ok: false, emailStatus: "provider_unconfigured", message: "Server storage is not configured." },
      503,
    );
  }

  const adminClient = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  const { data: donation, error: lookupError } = await adminClient
    .from("public_giving_donations")
    .select(
      "id, receipt_code, donor_name, donor_email, amount, currency_code, fund_name, payment_method, branch_id, created_at, email_receipt_status",
    )
    .eq("id", donationId)
    .eq("receipt_code", receiptCode)
    .maybeSingle();

  if (lookupError || !donation) {
    return jsonResponse({ error: "Matching donation record could not be verified." }, 404);
  }

  const maskedEmail = maskEmail(donation.donor_email);
  if (donation.email_receipt_status === "sent") {
    return jsonResponse({
      ok: true,
      emailStatus: "sent",
      alreadySent: true,
      maskedEmail,
      message: `Confirmation email already sent to ${maskedEmail}.`,
    });
  }

  const resendApiKey = Deno.env.get("RESEND_API_KEY")?.trim() || "";
  const fromEmail =
    Deno.env.get("CHURCH_RECEIPT_FROM_EMAIL")?.trim() ||
    "Faith Healing Bible Church <giving@faithhealingbiblechurch.org>";

  if (!resendApiKey) {
    await adminClient
      .from("public_giving_donations")
      .update({
        email_receipt_status: "provider_unconfigured",
        email_receipt_error: "RESEND_API_KEY is not configured in Supabase Edge Function secrets.",
      })
      .eq("id", donation.id);

    return jsonResponse({
      ok: false,
      emailStatus: "provider_unconfigured",
      maskedEmail,
      message:
        "Email delivery provider secret is not configured yet. Your gift was recorded and you can download a receipt copy below.",
    });
  }

  let branchName = "Central Church Fund";
  if (donation.branch_id) {
    const { data: branch } = await adminClient
      .from("church_branches")
      .select("name")
      .eq("id", donation.branch_id)
      .maybeSingle();
    if (branch?.name) branchName = branch.name;
  }

  const amountText = formatAmount(Number(donation.amount), donation.currency_code);
  const methodText = formatMethodLabel(donation.payment_method);
  const dateText = new Date(donation.created_at).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  });

  const html = `
  <div style="font-family:Inter,Arial,sans-serif;background:#f4f5f7;padding:28px 16px;color:#202b3b;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #dfe6ef;border-radius:10px;overflow:hidden;">
      <div style="background:#102c55;color:#ffffff;padding:24px 28px;">
        <p style="margin:0 0 6px;font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#e9c58e;font-weight:700;">Faith Healing Bible Church</p>
        <h1 style="margin:0;font-size:22px;line-height:1.25;">Thank You for Your Generous Gift</h1>
      </div>
      <div style="padding:24px 28px;">
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">
          Dear ${escapeHtml(donation.donor_name)}, thank you for partnering with us in advancing the Gospel. Here is your giving confirmation summary:
        </p>
        <table style="width:100%;border-collapse:collapse;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
          <tr><td style="padding:10px 14px;font-size:12px;color:#64748b;">Receipt Reference</td><td style="padding:10px 14px;font-size:13px;font-weight:700;color:#102c55;text-align:right;">${escapeHtml(donation.receipt_code)}</td></tr>
          <tr><td style="padding:10px 14px;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;">Gift Amount</td><td style="padding:10px 14px;font-size:14px;font-weight:800;color:#102c55;text-align:right;border-top:1px solid #e2e8f0;">${escapeHtml(amountText)}</td></tr>
          <tr><td style="padding:10px 14px;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;">Fund Designation</td><td style="padding:10px 14px;font-size:13px;font-weight:600;color:#202b3b;text-align:right;border-top:1px solid #e2e8f0;">${escapeHtml(donation.fund_name)}</td></tr>
          <tr><td style="padding:10px 14px;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;">Payment Method</td><td style="padding:10px 14px;font-size:13px;font-weight:600;color:#202b3b;text-align:right;border-top:1px solid #e2e8f0;">${escapeHtml(methodText)}</td></tr>
          <tr><td style="padding:10px 14px;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;">Campus</td><td style="padding:10px 14px;font-size:13px;font-weight:600;color:#202b3b;text-align:right;border-top:1px solid #e2e8f0;">${escapeHtml(branchName)}</td></tr>
          <tr><td style="padding:10px 14px;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;">Recorded At</td><td style="padding:10px 14px;font-size:13px;color:#475569;text-align:right;border-top:1px solid #e2e8f0;">${escapeHtml(dateText)} UTC</td></tr>
        </table>
        <p style="margin:18px 0 0;font-size:12.5px;line-height:1.6;color:#64748b;">
          “God loves a cheerful giver.” — 2 Corinthians 9:7
        </p>
      </div>
    </div>
  </div>`;

  const text = [
    "Faith Healing Bible Church - Giving Confirmation Receipt",
    `Dear ${donation.donor_name},`,
    "",
    `Receipt Reference: ${donation.receipt_code}`,
    `Gift Amount: ${amountText}`,
    `Fund Designation: ${donation.fund_name}`,
    `Payment Method: ${methodText}`,
    `Campus: ${branchName}`,
    `Recorded At: ${dateText} UTC`,
    "",
    "Thank you for your generosity.",
  ].join("\n");

  try {
    const emailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [donation.donor_email],
        subject: `Giving Receipt Confirmation (${donation.receipt_code}) — Faith Healing Bible Church`,
        html,
        text,
      }),
    });

    if (!emailResponse.ok) {
      const providerErr = await emailResponse.text().catch(() => "Email provider error");
      await adminClient
        .from("public_giving_donations")
        .update({
          email_receipt_status: "failed",
          email_receipt_error: providerErr.slice(0, 300),
        })
        .eq("id", donation.id);

      return jsonResponse({
        ok: false,
        emailStatus: "failed",
        maskedEmail,
        message: "Unable to dispatch confirmation email right now. Please download a receipt copy below.",
      });
    }

    await adminClient
      .from("public_giving_donations")
      .update({
        email_receipt_status: "sent",
        email_receipt_sent_at: new Date().toISOString(),
        email_receipt_error: null,
      })
      .eq("id", donation.id);

    return jsonResponse({
      ok: true,
      emailStatus: "sent",
      maskedEmail,
      message: `Confirmation receipt sent to ${maskedEmail}.`,
    });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Email dispatch failed";
    await adminClient
      .from("public_giving_donations")
      .update({
        email_receipt_status: "failed",
        email_receipt_error: errMsg.slice(0, 300),
      })
      .eq("id", donation.id);

    return jsonResponse({
      ok: false,
      emailStatus: "failed",
      maskedEmail,
      message: "Unable to dispatch confirmation email right now. Please download a receipt copy below.",
    });
  }
});
