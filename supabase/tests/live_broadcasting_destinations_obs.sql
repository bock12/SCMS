-- Phase 1 / Task 4 regression verification:
-- Independent Broadcast Destinations, OBS Studio RTMP/WHIP Config, Health Isolation,
-- Protected Credential References/Rotation, Zero Secret Exposure, and RBAC Boundaries.

BEGIN;

DO $dest_obs_rpc_hardening$
DECLARE
  v_sig text;
  v_result_type text;
BEGIN
  FOREACH v_sig IN ARRAY ARRAY[
    'public.list_stream_destinations(uuid)',
    'public.save_stream_destination(uuid,uuid,text,text,text,text,text,boolean,text,text,text,text,jsonb)',
    'public.set_stream_destination_status(uuid,text,text)',
    'public.rotate_stream_destination_credential(uuid,text,text,text,jsonb)',
    'public.delete_stream_destination(uuid)'
  ] LOOP
    IF to_regprocedure(v_sig) IS NULL THEN
      RAISE EXCEPTION 'Missing Task 4 RPC: %', v_sig;
    END IF;

    IF NOT has_function_privilege('authenticated', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'Authenticated role must have EXECUTE on %', v_sig;
    END IF;

    IF has_function_privilege('anon', v_sig, 'EXECUTE')
       OR has_function_privilege('service_role', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'Untrusted role unexpectedly has EXECUTE on %', v_sig;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_proc p
      WHERE p.oid = to_regprocedure(v_sig)
        AND p.prosecdef
        AND EXISTS (
          SELECT 1 FROM unnest(p.proconfig) setting
          WHERE split_part(setting, '=', 1) = 'search_path'
            AND trim(both '"' from split_part(setting, '=', 2)) = ''
        )
    ) THEN
      RAISE EXCEPTION 'Task 4 RPC must be SECURITY DEFINER with empty search_path: %', v_sig;
    END IF;
  END LOOP;

  v_result_type := pg_get_function_result('public.list_stream_destinations(uuid)'::regprocedure);
  IF v_result_type ~* 'secret_reference' THEN
    RAISE EXCEPTION 'list_stream_destinations must never expose secret_reference in its return signature.';
  END IF;
END;
$dest_obs_rpc_hardening$;

-- Seed isolated branch, actor, and stream fixtures.
DO $dest_obs_seed$
DECLARE
  v_branch_a uuid := 'f1000000-0000-4000-8000-000000000001';
  v_branch_b uuid := 'f1000000-0000-4000-8000-000000000002';
  v_user_admin uuid := 'f2000000-0000-4000-8000-000000000001';
  v_user_pastor uuid := 'f2000000-0000-4000-8000-000000000002';
  v_user_member uuid := 'f2000000-0000-4000-8000-000000000003';
  v_user_super uuid := 'f2000000-0000-4000-8000-000000000004';
  v_prof_admin uuid := 'f3000000-0000-4000-8000-000000000001';
  v_prof_pastor uuid := 'f3000000-0000-4000-8000-000000000002';
  v_prof_member uuid := 'f3000000-0000-4000-8000-000000000003';
  v_prof_super uuid := 'f3000000-0000-4000-8000-000000000004';
  v_stream_a uuid := 'f4000000-0000-4000-8000-000000000001';
  v_stream_b uuid := 'f4000000-0000-4000-8000-000000000002';
BEGIN
  INSERT INTO public.church_branches (id, name, code, country, is_main_branch) VALUES
    (v_branch_a, 'Dest OBS Branch A', 'DOBS-A', 'Sierra Leone', false),
    (v_branch_b, 'Dest OBS Branch B', 'DOBS-B', 'Sierra Leone', false);

  INSERT INTO auth.users (id, email) VALUES
    (v_user_admin, 'dest-admin@example.invalid'),
    (v_user_pastor, 'dest-pastor@example.invalid'),
    (v_user_member, 'dest-member@example.invalid'),
    (v_user_super, 'dest-super@example.invalid');

  INSERT INTO public.profiles (
    id, auth_user_id, branch_id, first_name, last_name, portal_access_status, record_status, membership_status
  ) VALUES
    (v_prof_admin, v_user_admin, v_branch_a, 'BranchA', 'Admin', 'active', 'active', 'active'),
    (v_prof_pastor, v_user_pastor, v_branch_a, 'BranchA', 'Pastor', 'active', 'active', 'active'),
    (v_prof_member, v_user_member, v_branch_a, 'BranchA', 'Member', 'active', 'active', 'active'),
    (v_prof_super, v_user_super, v_branch_b, 'Church', 'SuperAdmin', 'active', 'active', 'active');

  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  SELECT v_prof_admin, r.id, 'branch', v_branch_a, true FROM public.roles r WHERE r.name = 'admin';
  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  SELECT v_prof_pastor, r.id, 'branch', v_branch_a, true FROM public.roles r WHERE r.name = 'pastor';
  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  SELECT v_prof_member, r.id, 'branch', v_branch_a, true FROM public.roles r WHERE r.name = 'member';
  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  SELECT v_prof_super, r.id, 'church', NULL, true FROM public.roles r WHERE r.name = 'super_admin';

  INSERT INTO public.streams (
    id, branch_id, title, description, platform, visibility, status, broadcast_mode, stream_url, scheduled_start, started_at, created_by_profile_id
  ) VALUES
    (
      v_stream_a,
      v_branch_a,
      'Sunday Sanctuary Multi-Destination Service',
      'Live embed + OBS WHIP/RTMP + YouTube output',
      'youtube',
      'public',
      'live',
      'external_embed',
      'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0',
      now() - interval '15 minutes',
      now() - interval '10 minutes',
      v_prof_admin
    ),
    (
      v_stream_b,
      v_branch_b,
      'Branch B Isolated Stream',
      'Other branch stream',
      'youtube',
      'public',
      'scheduled',
      'external_embed',
      'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0',
      now() + interval '2 hours',
      NULL,
      v_prof_super
    );
END;
$dest_obs_seed$;

-- 1. Branch A Admin workflow: create YouTube + OBS WHIP + OBS RTMP + CMS LiveKit, validate protocols/secrets,
-- isolate destination failures, rotate credential refs, and delete destination.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'f2000000-0000-4000-8000-000000000001', true);

DO $admin_dest_workflow$
DECLARE
  v_stream_a uuid := 'f4000000-0000-4000-8000-000000000001';
  v_stream_b uuid := 'f4000000-0000-4000-8000-000000000002';
  v_yt public.stream_destinations;
  v_whip public.stream_destinations;
  v_rtmp public.stream_destinations;
  v_cms public.stream_destinations;
  v_rotated public.stream_destinations;
  v_yt_status public.stream_destinations;
  v_whip_status public.stream_destinations;
  v_list_count integer;
  v_stream_status text;
BEGIN
  v_yt := public.save_stream_destination(
    NULL,
    v_stream_a,
    'youtube',
    'YouTube Main Sanctuary',
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'rtmps://a.rtmp.youtube.com/live2',
    'yt-main-01',
    true,
    'ready',
    'edge_secret',
    'edge_secret:YOUTUBE_STREAM_KEY_MAIN',
    '••••9f3a',
    '{"region":"us-east"}'::jsonb
  );

  v_whip := public.save_stream_destination(
    NULL,
    v_stream_a,
    'obs_whip',
    'OBS Sanctuary WHIP',
    NULL,
    'https://livekit.church.example/whip/sanctuary-main',
    'lk_whip_01',
    false,
    'ready',
    'livekit_ingress',
    'livekit_ingress:lk_ing_main_whip',
    '••••whip',
    '{"codec":"opus+h264"}'::jsonb
  );

  v_rtmp := public.save_stream_destination(
    NULL,
    v_stream_a,
    'obs_rtmp',
    'OBS Backup RTMP',
    NULL,
    'rtmps://ingress.livekit.church.example/x',
    'lk_rtmp_01',
    false,
    'ready',
    'vault',
    'vault:obs_rtmp_main_v1',
    '••••rtmp',
    '{}'::jsonb
  );

  -- Setting another primary clears previous primary cleanly without hitting ux_stream_destinations_one_primary.
  v_cms := public.save_stream_destination(
    NULL,
    v_stream_a,
    'cms_livekit',
    'CMS LiveKit Room',
    NULL,
    'https://livekit.church.example',
    NULL,
    true,
    'live',
    'edge_secret',
    'edge_secret:LIVEKIT_API_SECRET',
    '••••lk01',
    '{}'::jsonb
  );

  IF NOT v_cms.is_primary THEN
    RAISE EXCEPTION 'New primary destination was not marked is_primary.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.stream_destinations WHERE id = v_yt.id AND is_primary) THEN
    RAISE EXCEPTION 'Previous primary destination was not cleared.';
  END IF;

  -- Protocol rejections
  BEGIN
    PERFORM public.save_stream_destination(
      NULL, v_stream_a, 'obs_whip', 'Invalid WHIP Protocol', NULL,
      'rtmp://bad.example/live', NULL, false, NULL, 'livekit_ingress', NULL, NULL, '{}'::jsonb
    );
    RAISE EXCEPTION 'obs_whip unexpectedly accepted rtmp:// endpoint.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  BEGIN
    PERFORM public.save_stream_destination(
      NULL, v_stream_a, 'obs_rtmp', 'Invalid RTMP Protocol', NULL,
      'https://bad.example/whip', NULL, false, NULL, 'livekit_ingress', NULL, NULL, '{}'::jsonb
    );
    RAISE EXCEPTION 'obs_rtmp unexpectedly accepted https:// endpoint.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  -- Raw secret key / URL rejections
  BEGIN
    PERFORM public.save_stream_destination(
      NULL, v_stream_a, 'youtube', 'Raw Secret Attempt', NULL,
      NULL, NULL, false, NULL, 'edge_secret', 'sk_live_do_not_store_raw_secret', '••••1234', '{}'::jsonb
    );
    RAISE EXCEPTION 'Raw secret key prefix was unexpectedly accepted.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  BEGIN
    PERFORM public.rotate_stream_destination_credential(
      v_yt.id, 'edge_secret', 'https://example.com/raw-secret-url', '••••bad', '{}'::jsonb
    );
    RAISE EXCEPTION 'Raw URL secret reference was unexpectedly accepted during rotation.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  -- Independent destination health: activate YouTube & OBS WHIP, then fail YouTube only.
  PERFORM public.set_stream_destination_status(v_yt.id, 'live', NULL);
  PERFORM public.set_stream_destination_status(v_whip.id, 'live', NULL);

  v_yt_status := public.set_stream_destination_status(v_yt.id, 'error', 'YouTube RTMP handshake timeout');
  IF v_yt_status.status <> 'error' OR v_yt_status.last_error <> 'YouTube RTMP handshake timeout' THEN
    RAISE EXCEPTION 'YouTube failure state was not recorded cleanly.';
  END IF;

  SELECT status INTO v_stream_status FROM public.streams WHERE id = v_stream_a;
  IF v_stream_status <> 'live' THEN
    RAISE EXCEPTION 'Parent stream status unexpectedly changed when YouTube destination errored.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.stream_destinations
    WHERE id = v_whip.id AND status = 'live' AND last_error IS NULL
  ) OR NOT EXISTS (
    SELECT 1 FROM public.stream_destinations
    WHERE id = v_cms.id AND status = 'live' AND last_error IS NULL
  ) THEN
    RAISE EXCEPTION 'Sibling OBS WHIP and CMS LiveKit destinations did not stay live independently.';
  END IF;

  -- Recover YouTube to ready & stop OBS WHIP
  v_yt_status := public.set_stream_destination_status(v_yt.id, 'ready', NULL);
  IF v_yt_status.status <> 'ready' OR v_yt_status.last_error IS NOT NULL OR v_yt_status.ended_at IS NOT NULL THEN
    RAISE EXCEPTION 'Recovering YouTube destination did not clear error/ended_at cleanly.';
  END IF;

  v_whip_status := public.set_stream_destination_status(v_whip.id, 'stopped', NULL);
  IF v_whip_status.status <> 'stopped' OR v_whip_status.ended_at IS NULL THEN
    RAISE EXCEPTION 'Stopping OBS WHIP destination did not set ended_at timestamp.';
  END IF;

  -- Rotate YouTube credential reference
  v_rotated := public.rotate_stream_destination_credential(
    v_yt.id,
    'edge_secret',
    'edge_secret:YOUTUBE_STREAM_KEY_V2',
    '••••v200',
    '{"rotated_reason":"scheduled_rotation"}'::jsonb
  );
  IF v_rotated.credential_id = v_yt.credential_id OR v_rotated.masked_key_hint <> '••••v200' THEN
    RAISE EXCEPTION 'Credential rotation did not update credential_id or masked_key_hint.';
  END IF;

  -- Verify list_stream_destinations output
  SELECT count(*) INTO v_list_count FROM public.list_stream_destinations(v_stream_a);
  IF v_list_count <> 4 THEN
    RAISE EXCEPTION 'Expected 4 destinations from list_stream_destinations, found %', v_list_count;
  END IF;

  -- Cross-branch denial for Branch A admin on Branch B stream
  BEGIN
    PERFORM public.list_stream_destinations(v_stream_b);
    RAISE EXCEPTION 'Branch A admin unexpectedly listed Branch B stream destinations.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Delete OBS RTMP destination
  IF NOT public.delete_stream_destination(v_rtmp.id) THEN
    RAISE EXCEPTION 'delete_stream_destination failed to return true.';
  END IF;
END;
$admin_dest_workflow$;

-- 2. Inspect credential rotation state and audit logs as superuser (zero secret_reference exposure).
RESET ROLE;

DO $audit_and_secret_checks$
DECLARE
  v_stream_a uuid := 'f4000000-0000-4000-8000-000000000001';
  v_active_creds integer;
  v_revoked_creds integer;
BEGIN
  SELECT count(*) INTO v_active_creds
  FROM private.stream_credentials
  WHERE stream_id = v_stream_a AND provider = 'youtube' AND status = 'active';

  SELECT count(*) INTO v_revoked_creds
  FROM private.stream_credentials
  WHERE stream_id = v_stream_a AND provider = 'youtube' AND status = 'revoked';

  IF v_active_creds <> 1 OR v_revoked_creds <> 1 THEN
    RAISE EXCEPTION 'Expected 1 active and 1 revoked YouTube credential after rotation; got active=%, revoked=%', v_active_creds, v_revoked_creds;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.audit_logs
    WHERE action = 'stream.credential.rotated'
      AND (details->>'stream_id')::uuid = v_stream_a
  ) OR NOT EXISTS (
    SELECT 1 FROM public.audit_logs
    WHERE action = 'stream.destination.status_changed'
      AND (details->>'stream_id')::uuid = v_stream_a
  ) THEN
    RAISE EXCEPTION 'Expected credential rotation and destination status audit logs are missing.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.audit_logs
    WHERE (details::text ~* 'YOUTUBE_STREAM_KEY|lk_ing_main|obs_rtmp_main|secret_reference')
  ) THEN
    RAISE EXCEPTION 'Audit logs unexpectedly leaked secret_reference material.';
  END IF;
END;
$audit_and_secret_checks$;

-- 3. Pastor (manage_streams without manage_stream_destinations): can READ destinations, CANNOT mutate.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'f2000000-0000-4000-8000-000000000002', true);

DO $pastor_rbac_checks$
DECLARE
  v_stream_a uuid := 'f4000000-0000-4000-8000-000000000001';
  v_dest_id uuid;
  v_read_count integer;
BEGIN
  SELECT count(*) INTO v_read_count
  FROM public.list_stream_destinations(v_stream_a);

  SELECT id INTO v_dest_id
  FROM public.list_stream_destinations(v_stream_a)
  ORDER BY id
  LIMIT 1;

  IF v_read_count <> 3 OR v_dest_id IS NULL THEN
    RAISE EXCEPTION 'Pastor with manage_streams could not read stream destinations cleanly.';
  END IF;

  BEGIN
    PERFORM public.save_stream_destination(
      NULL, v_stream_a, 'youtube', 'Pastor Unauthorized Dest', NULL,
      NULL, NULL, false, NULL, 'edge_secret', NULL, NULL, '{}'::jsonb
    );
    RAISE EXCEPTION 'Pastor without manage_stream_destinations unexpectedly created a destination.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.set_stream_destination_status(v_dest_id, 'stopped', NULL);
    RAISE EXCEPTION 'Pastor without manage_stream_destinations unexpectedly changed destination status.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.rotate_stream_destination_credential(
      v_dest_id, 'edge_secret', 'edge_secret:PASTOR_FORBIDDEN', '••••no', '{}'::jsonb
    );
    RAISE EXCEPTION 'Pastor without manage_stream_destinations unexpectedly rotated credentials.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.delete_stream_destination(v_dest_id);
    RAISE EXCEPTION 'Pastor without manage_stream_destinations unexpectedly deleted a destination.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$pastor_rbac_checks$;

-- 4. Member: cannot read or mutate destinations or touch private.stream_credentials.
SELECT set_config('request.jwt.claim.sub', 'f2000000-0000-4000-8000-000000000003', true);

DO $member_rbac_checks$
DECLARE
  v_stream_a uuid := 'f4000000-0000-4000-8000-000000000001';
  v_visible integer;
BEGIN
  SELECT count(*) INTO v_visible FROM public.stream_destinations;
  IF v_visible <> 0 THEN
    RAISE EXCEPTION 'Member unexpectedly saw % stream_destinations rows via direct SELECT.', v_visible;
  END IF;

  BEGIN
    PERFORM public.list_stream_destinations(v_stream_a);
    RAISE EXCEPTION 'Member unexpectedly called list_stream_destinations.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.save_stream_destination(
      NULL, v_stream_a, 'obs_whip', 'Member Unauthorized', NULL,
      'https://bad.example/whip', NULL, false, NULL, 'livekit_ingress', NULL, NULL, '{}'::jsonb
    );
    RAISE EXCEPTION 'Member unexpectedly called save_stream_destination.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$member_rbac_checks$;

-- 5. Verify delete_church_stream works on a stream that has rotated credentials.
SELECT set_config('request.jwt.claim.sub', 'f2000000-0000-4000-8000-000000000001', true);

DO $stream_delete_with_rotated_creds$
DECLARE
  v_stream_a uuid := 'f4000000-0000-4000-8000-000000000001';
BEGIN
  PERFORM public.delete_church_stream(v_stream_a);
  IF EXISTS (SELECT 1 FROM public.streams WHERE id = v_stream_a) THEN
    RAISE EXCEPTION 'delete_church_stream did not delete stream with rotated credentials.';
  END IF;
END;
$stream_delete_with_rotated_creds$;

RESET ROLE;

ROLLBACK;
