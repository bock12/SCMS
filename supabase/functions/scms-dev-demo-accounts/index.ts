Deno.serve(() => new Response(
  JSON.stringify({ error: "Demo-account provisioning has been retired. SCMS uses real Supabase Auth accounts only." }),
  { status: 410, headers: { "content-type": "application/json" } }
));
