-- Phase 1 / Task 7 regression verification:
-- LiveKit Webhooks & Idempotency, Authoritative Room Reconciliation,
-- Unexpected Disconnect 90s Grace vs. Manual Removal, Broadcast Termination Cleanup,
-- Recording CRUD & Publish Visibility Isolation, Operational Logs & Analytics Summary.

BEGIN;

DO $task7_hardening_checks$
DECLARE
  v_sig text;
  v_auth_sig text;
BEGIN
  -- 1. Webhook RPC must ONLY be executable by service_role (never public, anon, or authenticated).
  v_sig := 'public.process_livekit_webhook_event(text,text,text,text,jsonb)';
  IF to_regprocedure(v_sig) IS NULL THEN
    RAISE EXCEPTION 'Missing Task 7 webhook RPC: %', v_sig;
  END IF;

  IF NOT has_function_privilege('service_role', v_sig, 'EXECUTE') THEN
    RAISE EXCEPTION 'service_role must hold EXECUTE on %', v_sig;
  END IF;

  IF has_function_privilege('anon', v_sig, 'EXECUTE')
     OR has_function_privilege('authenticated', v_sig, 'EXECUTE') THEN
    RAISE EXCEPTION 'Client roles must NEVER hold EXECUTE on %', v_sig;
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
    RAISE EXCEPTION 'Webhook RPC must be SECURITY DEFINER with empty search_path: %', v_sig;
  END IF;

  -- 2. Authenticated Task 7 RPCs must grant EXECUTE strictly to authenticated.
  FOREACH v_auth_sig IN ARRAY ARRAY[
    'public.reconcile_livekit_room_state(uuid,boolean,text[],boolean,text)',
    'public.report_stream_participant_connection(uuid,text,text,text)',
    'public.list_stream_recordings(uuid)',
    'public.save_stream_recording(uuid,uuid,text,text,text,text,integer,bigint,boolean,text,jsonb)',
    'public.delete_stream_recording(uuid)',
    'public.list_stream_operational_events(uuid,integer)',
    'public.get_stream_operational_summary(uuid)',
    'public.authorize_livekit_room_sync(uuid)',
    'public.list_stream_join_requests(uuid)'
  ] LOOP
    IF to_regprocedure(v_auth_sig) IS NULL THEN
      RAISE EXCEPTION 'Missing Task 7 RPC: %', v_auth_sig;
    END IF;

    IF NOT has_function_privilege('authenticated', v_auth_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'Authenticated role must have EXECUTE on %', v_auth_sig;
    END IF;

    IF has_function_privilege('anon', v_auth_sig, 'EXECUTE')
       OR has_function_privilege('service_role', v_auth_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'Untrusted role unexpectedly has EXECUTE on %', v_auth_sig;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_proc p
      WHERE p.oid = to_regprocedure(v_auth_sig)
        AND p.prosecdef
        AND EXISTS (
          SELECT 1 FROM unnest(p.proconfig) setting
          WHERE split_part(setting, '=', 1) = 'search_path'
            AND trim(both '"' from split_part(setting, '=', 2)) = ''
        )
    ) THEN
      RAISE EXCEPTION 'Task 7 RPC must be SECURITY DEFINER with empty search_path: %', v_auth_sig;
    END IF;
  END LOOP;

  -- 3. No direct DML on recordings or operational events, no anon SELECT, and Realtime enabled.
  IF has_table_privilege('authenticated', 'public.stream_recordings', 'INSERT')
     OR has_table_privilege('authenticated', 'public.stream_recordings', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.stream_recordings', 'DELETE')
     OR has_table_privilege('authenticated', 'public.stream_operational_events', 'INSERT')
     OR has_table_privilege('authenticated', 'public.stream_operational_events', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.stream_operational_events', 'DELETE') THEN
    RAISE EXCEPTION 'Authenticated role must not hold direct DML privileges on stream_recordings or stream_operational_events.';
  END IF;

  IF has_table_privilege('anon', 'public.stream_recordings', 'SELECT')
     OR has_table_privilege('anon', 'public.stream_operational_events', 'SELECT') THEN
    RAISE EXCEPTION 'Anon role must never read stream_recordings or stream_operational_events.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'stream_recordings'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'stream_operational_events'
  ) THEN
    RAISE EXCEPTION 'stream_recordings and stream_operational_events must belong to supabase_realtime.';
  END IF;
END;
$task7_hardening_checks$;

-- Seed branch, profile, stream, destination, chat, and prayer fixtures.
DO $task7_seed$
DECLARE
  v_branch_a uuid := 'c1000000-0000-4000-8000-000000000001';
  v_branch_b uuid := 'c1000000-0000-4000-8000-000000000002';
  v_user_admin uuid := 'c2000000-0000-4000-8000-000000000001';
  v_user_pastor uuid := 'c2000000-0000-4000-8000-000000000002';
  v_user_member_a uuid := 'c2000000-0000-4000-8000-000000000003';
  v_user_member_b uuid := 'c2000000-0000-4000-8000-000000000004';
  v_prof_admin uuid := 'c3000000-0000-4000-8000-000000000001';
  v_prof_pastor uuid := 'c3000000-0000-4000-8000-000000000002';
  v_prof_member_a uuid := 'c3000000-0000-4000-8000-000000000003';
  v_prof_member_b uuid := 'c3000000-0000-4000-8000-000000000004';
  v_stream_a uuid := 'c4000000-0000-4000-8000-000000000001';
  v_stream_b uuid := 'c4000000-0000-4000-8000-000000000002';
  v_dest_obs uuid := 'c5000000-0000-4000-8000-000000000001';
BEGIN
  INSERT INTO public.church_branches (id, name, code, country, is_main_branch) VALUES
    (v_branch_a, 'Reliability Branch A', 'REL-A', 'Sierra Leone', false),
    (v_branch_b, 'Reliability Branch B', 'REL-B', 'Sierra Leone', false);

  INSERT INTO auth.users (id, email) VALUES
    (v_user_admin, 'rel-admin@example.invalid'),
    (v_user_pastor, 'rel-pastor@example.invalid'),
    (v_user_member_a, 'rel-member-a@example.invalid'),
    (v_user_member_b, 'rel-member-b@example.invalid');

  INSERT INTO public.profiles (
    id, auth_user_id, branch_id, first_name, last_name, portal_access_status, record_status, membership_status
  ) VALUES
    (v_prof_admin, v_user_admin, v_branch_a, 'Media', 'Admin', 'active', 'active', 'active'),
    (v_prof_pastor, v_user_pastor, v_branch_a, 'Grace', 'Pastor', 'active', 'active', 'active'),
    (v_prof_member_a, v_user_member_a, v_branch_a, 'Hannah', 'Speaker', 'active', 'active', 'active'),
    (v_prof_member_b, v_user_member_b, v_branch_b, 'Miriam', 'OtherBranch', 'active', 'active', 'active');

  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  SELECT v_prof_admin, r.id, 'branch', v_branch_a, true FROM public.roles r WHERE r.name = 'admin';
  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  SELECT v_prof_pastor, r.id, 'branch', v_branch_a, true FROM public.roles r WHERE r.name = 'pastor';
  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  SELECT v_prof_member_a, r.id, 'branch', v_branch_a, true FROM public.roles r WHERE r.name = 'member';
  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  SELECT v_prof_member_b, r.id, 'branch', v_branch_b, true FROM public.roles r WHERE r.name = 'member';

  INSERT INTO public.streams (
    id, branch_id, title, description, platform, visibility, status, broadcast_mode, stream_url,
    scheduled_start, started_at, stage_enabled, livekit_room_name, view_count, created_by_profile_id
  ) VALUES
    (
      v_stream_a,
      v_branch_a,
      'Branch A Sunday Reliability Service',
      'Testing webhooks, reconnect grace, recordings, and cleanup',
      'youtube',
      'members_only',
      'live',
      'in_app_studio',
      'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0',
      now() - interval '30 minutes',
      now() - interval '25 minutes',
      true,
      'stream-c4000000000040008000000000000001',
      42,
      v_prof_admin
    ),
    (
      v_stream_b,
      v_branch_b,
      'Branch B Isolated Service',
      'Out-of-branch isolation target',
      'youtube',
      'members_only',
      'ended',
      'external_embed',
      'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0',
      now() - interval '2 hours',
      now() - interval '90 minutes',
      false,
      'stream-c4000000000040008000000000000002',
      15,
      v_prof_admin
    );

  INSERT INTO public.stream_destinations (
    id, stream_id, destination_name, provider, status, external_stream_id, created_by_profile_id
  ) VALUES (
    v_dest_obs,
    v_stream_a,
    'Sanctuary OBS Ingress',
    'obs_rtmp',
    'live',
    'ing_sanctuary_01',
    v_prof_admin
  );
END;
$task7_seed$;

-- 1. Member raises hand, Pastor approves, Member enters stage -> webhook participant_joined/left -> 90s grace & reconnect.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000003', true);

DO $stage_setup$
DECLARE
  v_stream_a uuid := 'c4000000-0000-4000-8000-000000000001';
  v_req public.stream_join_requests;
BEGIN
  v_req := public.submit_stream_join_request(v_stream_a, 'audio_video', 'Testimony ready');

  PERFORM set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000002', true);
  v_req := public.review_stream_join_request(v_req.id, 'approved', 15);

  PERFORM set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000003', true);
  PERFORM public.enter_stream_stage(v_req.id);
END;
$stage_setup$;

-- Authenticated client must NEVER be able to call process_livekit_webhook_event.
DO $block_client_webhook_rpc$
BEGIN
  BEGIN
    PERFORM public.process_livekit_webhook_event(
      'evt_forged_client',
      'room_finished',
      'stream-c4000000000040008000000000000001',
      NULL,
      '{}'::jsonb
    );
    RAISE EXCEPTION 'Authenticated user unexpectedly invoked process_livekit_webhook_event.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$block_client_webhook_rpc$;

-- 2. Service-role LiveKit webhook processing: idempotency, participant drop grace window, reconnect recovery, ingress error, egress recording.
RESET ROLE;
SET LOCAL ROLE service_role;

DO $service_role_webhooks$
DECLARE
  v_stream_a uuid := 'c4000000-0000-4000-8000-000000000001';
  v_room text := 'stream-c4000000000040008000000000000001';
  v_prof_member_a text := 'c3000000-0000-4000-8000-000000000003';
  v_res jsonb;
  v_conn text;
  v_grace timestamptz;
  v_rec public.stream_recordings;
  v_dest public.stream_destinations;
BEGIN
  -- room_started sets active room status
  v_res := public.process_livekit_webhook_event(
    'evt_room_start_1',
    'room_started',
    v_room,
    NULL,
    '{"room":{"numParticipants":55}}'::jsonb
  );
  IF (v_res->>'duplicate')::boolean IS NOT FALSE THEN
    RAISE EXCEPTION 'First webhook event incorrectly flagged duplicate: %', v_res;
  END IF;

  -- Duplicate external event ID must be ignored idempotently
  v_res := public.process_livekit_webhook_event(
    'evt_room_start_1',
    'room_started',
    v_room,
    NULL,
    '{"room":{"numParticipants":99}}'::jsonb
  );
  IF (v_res->>'duplicate')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'Duplicate webhook event was not deduplicated: %', v_res;
  END IF;

  -- participant_joined sets speaker connection_state = 'connected' and updates peak viewers
  PERFORM public.process_livekit_webhook_event(
    'evt_part_join_1',
    'participant_joined',
    v_room,
    v_prof_member_a,
    '{"room":{"numParticipants":64}}'::jsonb
  );

  -- Inspect fixture state as the database owner, not the service_role API role.
  RESET ROLE;
  SELECT connection_state INTO v_conn
  FROM public.stream_join_requests
  WHERE stream_id = v_stream_a AND profile_id = v_prof_member_a::uuid;
  SET LOCAL ROLE service_role;

  IF v_conn <> 'connected' THEN
    RAISE EXCEPTION 'participant_joined did not set connection_state=connected, got %', v_conn;
  END IF;

  -- Unexpected participant_left opens 90s grace_disconnected window (does NOT kick immediately)
  PERFORM public.process_livekit_webhook_event(
    'evt_part_left_1',
    'participant_left',
    v_room,
    v_prof_member_a,
    '{"room":{"numParticipants":63}}'::jsonb
  );

  RESET ROLE;
  SELECT connection_state, reconnect_grace_until
  INTO v_conn, v_grace
  FROM public.stream_join_requests
  WHERE stream_id = v_stream_a AND profile_id = v_prof_member_a::uuid;
  SET LOCAL ROLE service_role;

  IF v_conn <> 'grace_disconnected' OR v_grace IS NULL OR v_grace <= now() THEN
    RAISE EXCEPTION 'Unexpected disconnect did not open 90s reconnect grace window (% / %)', v_conn, v_grace;
  END IF;

  -- Egress webhook: malicious javascript: URL stripped; valid https:// recording upserted as unpublished ready
  PERFORM public.process_livekit_webhook_event(
    'evt_egress_bad_1',
    'egress_ended',
    v_room,
    NULL,
    '{"egressInfo":{"egressId":"eg_001","roomName":"stream-c4000000000040008000000000000001","status":"EGRESS_COMPLETE","file":{"location":"javascript:alert(1)","size":"1024"}},"duration_seconds":120}'::jsonb
  );

  RESET ROLE;
  SELECT * INTO v_rec
  FROM public.stream_recordings
  WHERE external_egress_id = 'eg_001';
  SET LOCAL ROLE service_role;

  IF v_rec.playback_url IS NOT NULL OR v_rec.status <> 'processing' OR v_rec.is_published THEN
    RAISE EXCEPTION 'Unsafe egress playback URL was not stripped cleanly: %', to_jsonb(v_rec);
  END IF;

  PERFORM public.process_livekit_webhook_event(
    'evt_egress_ok_2',
    'egress_ended',
    v_room,
    NULL,
    '{"egressInfo":{"egressId":"eg_001","roomName":"stream-c4000000000040008000000000000001","status":"EGRESS_COMPLETE","file":{"location":"https://cdn.example.invalid/replays/sunday.mp4","size":"2048000"}},"duration_seconds":1850}'::jsonb
  );

  RESET ROLE;
  SELECT * INTO v_rec
  FROM public.stream_recordings
  WHERE external_egress_id = 'eg_001';
  SET LOCAL ROLE service_role;

  IF v_rec.playback_url <> 'https://cdn.example.invalid/replays/sunday.mp4'
     OR v_rec.status <> 'ready'
     OR v_rec.duration_seconds <> 1850
     OR v_rec.file_size_bytes <> 2048000 THEN
    RAISE EXCEPTION 'Egress completion did not update stream_recordings properly: %', to_jsonb(v_rec);
  END IF;

  -- Ingress error updates matching stream_destination and stream last_error
  PERFORM public.process_livekit_webhook_event(
    'evt_ingress_err_1',
    'ingress_ended',
    v_room,
    NULL,
    '{"ingressInfo":{"ingressId":"ing_sanctuary_01","state":{"error":"RTMP upstream timeout"}}}'::jsonb
  );

  RESET ROLE;
  SELECT * INTO v_dest FROM public.stream_destinations WHERE id = 'c5000000-0000-4000-8000-000000000001';
  SET LOCAL ROLE service_role;

  IF v_dest.status <> 'error' OR v_dest.last_error <> 'RTMP upstream timeout' THEN
    RAISE EXCEPTION 'ingress_ended error did not propagate to stream_destinations: %', to_jsonb(v_dest);
  END IF;
END;
$service_role_webhooks$;

-- 3. Speaker reconnects cleanly before grace expires; verify list_stream_join_requests includes connection_state columns,
--    and verify operator reconcile_livekit_room_state expires overdue grace windows.
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000003', true);

DO $member_reconnect_and_list$
DECLARE
  v_stream_a uuid := 'c4000000-0000-4000-8000-000000000001';
  v_auth jsonb;
  v_conn text;
BEGIN
  v_auth := public.authorize_livekit_stage_token(v_stream_a, 'speaker');
  IF (v_auth->>'can_publish')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'Speaker reconnecting inside 90s grace window should regain publish token: %', v_auth;
  END IF;

  SELECT r.connection_state INTO v_conn
  FROM public.list_stream_join_requests(v_stream_a) r
  WHERE r.profile_id = 'c3000000-0000-4000-8000-000000000003';

  IF v_conn <> 'connected' THEN
    RAISE EXCEPTION 'list_stream_join_requests did not return updated connection_state=connected, got %', v_conn;
  END IF;

  -- Member cannot call reconcile_livekit_room_state or authorize_livekit_room_sync
  BEGIN
    PERFORM public.reconcile_livekit_room_state(v_stream_a, false, '{}', false, 'Unauthorized');
    RAISE EXCEPTION 'Ordinary member unexpectedly called reconcile_livekit_room_state.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.authorize_livekit_room_sync(v_stream_a);
    RAISE EXCEPTION 'Ordinary member unexpectedly called authorize_livekit_room_sync.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Unpublished draft recording from egress must be hidden from ordinary member
  IF EXISTS (SELECT 1 FROM public.list_stream_recordings(v_stream_a)) THEN
    RAISE EXCEPTION 'Ordinary member unexpectedly viewed unpublished stream recording.';
  END IF;
END;
$member_reconnect_and_list$;

-- 4. Recording CRUD RBAC, publish visibility isolation, operational summary, and reconcile grace expiration.
SELECT set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000001', true);

DO $admin_reconcile_recordings_and_summary$
DECLARE
  v_stream_a uuid := 'c4000000-0000-4000-8000-000000000001';
  v_stream_b uuid := 'c4000000-0000-4000-8000-000000000002';
  v_rec public.stream_recordings;
  v_sync jsonb;
  v_summary jsonb;
  v_member_a_count integer;
  v_member_b_count integer;
  v_expired_status text;
BEGIN
  -- Branch A admin cannot save recording on Branch B stream
  BEGIN
    PERFORM public.save_stream_recording(
      NULL, v_stream_b, 'Cross Branch Attempt', 'manual_url',
      'https://cdn.example.invalid/replays/cross.mp4', 'ready', 60, NULL, true, NULL, '{}'::jsonb
    );
    RAISE EXCEPTION 'Branch A admin unexpectedly saved recording for Branch B stream.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Admin publishes the egress recording for Branch A
  SELECT * INTO v_rec FROM public.list_stream_recordings(v_stream_a) LIMIT 1;
  v_rec := public.save_stream_recording(
    v_rec.id, v_stream_a, 'Sunday Sanctuary Replay', 'livekit_egress',
    v_rec.playback_url, 'ready', v_rec.duration_seconds, v_rec.file_size_bytes, true, v_rec.external_egress_id, v_rec.metadata
  );

  -- Member A can now view published recording; out-of-branch Member B remains isolated
  PERFORM set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000003', true);
  SELECT count(*) INTO v_member_a_count FROM public.list_stream_recordings(v_stream_a);
  IF v_member_a_count <> 1 THEN
    RAISE EXCEPTION 'Same-branch member could not see published recording.';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000004', true);
  SELECT count(*) INTO v_member_b_count FROM public.list_stream_recordings(v_stream_a);
  IF v_member_b_count <> 0 THEN
    RAISE EXCEPTION 'Out-of-branch member leaked access to Branch A published recording.';
  END IF;

  -- Re-check grace expiration via reconcile_livekit_room_state
  RESET ROLE;
  UPDATE public.stream_join_requests
  SET connection_state = 'grace_disconnected',
      reconnect_grace_until = now() - interval '5 seconds'
  WHERE stream_id = v_stream_a
    AND profile_id = 'c3000000-0000-4000-8000-000000000003';

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000001', true);
  v_sync := public.reconcile_livekit_room_state(v_stream_a, false, '{}', false, 'Grace expiry check');
  IF (v_sync->>'expired_requests')::integer <> 1
     OR (v_sync->>'room_status') <> 'reconciled_error' THEN
    RAISE EXCEPTION 'Reconcile did not expire overdue grace window or flag missing room: %', v_sync;
  END IF;

  SELECT status INTO v_expired_status
  FROM public.stream_join_requests
  WHERE stream_id = v_stream_a
    AND profile_id = 'c3000000-0000-4000-8000-000000000003';
  IF v_expired_status <> 'expired' THEN
    RAISE EXCEPTION 'Expected expired join request after grace elapsed, got %', v_expired_status;
  END IF;

  -- Analytics summary returns real database metrics
  v_summary := public.get_stream_operational_summary(v_stream_a);
  IF jsonb_array_length(v_summary) <> 1
     OR (v_summary->0->>'recordings_count')::integer <> 1
     OR (v_summary->0->>'published_recordings_count')::integer <> 1
     OR (v_summary->0->>'peak_concurrent_viewers')::integer < 64 THEN
    RAISE EXCEPTION 'Operational analytics summary returned unexpected metrics: %', v_summary;
  END IF;
END;
$admin_reconcile_recordings_and_summary$;

-- 5. Atomic broadcast termination cleanup: ending a live stream disables stage, stops live destinations,
--    moves active recording to processing, expires remaining active join requests, and logs lifecycle termination.
DO $atomic_stop_cleanup$
DECLARE
  v_stream_a uuid := 'c4000000-0000-4000-8000-000000000001';
  v_req public.stream_join_requests;
  v_ended public.streams;
  v_live_rec public.stream_recordings;
  v_dest_status text;
  v_join_status text;
  v_join_conn text;
BEGIN
  -- Seed a fresh active speaker and live recording + live destination before ending
  RESET ROLE;
  UPDATE public.stream_destinations
  SET status = 'live'
  WHERE id = 'c5000000-0000-4000-8000-000000000001';

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000001', true);
  v_live_rec := public.save_stream_recording(
    NULL, v_stream_a, 'Active Egress Segment', 'livekit_egress',
    NULL, 'recording', NULL, NULL, false, 'eg_active_stop_test', '{}'::jsonb
  );

  PERFORM set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000003', true);
  v_req := public.submit_stream_join_request(v_stream_a, 'audio', 'Closing testimony');

  PERFORM set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000002', true);
  v_req := public.review_stream_join_request(v_req.id, 'approved', 10);

  PERFORM set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000003', true);
  PERFORM public.enter_stream_stage(v_req.id);

  -- Admin ends the broadcast
  PERFORM set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000001', true);
  v_ended := public.set_church_stream_status(v_stream_a, 'ended');

  IF v_ended.status <> 'ended'
     OR v_ended.stage_enabled IS NOT FALSE
     OR v_ended.livekit_room_status <> 'ended'
     OR v_ended.livekit_active_participants <> 0 THEN
    RAISE EXCEPTION 'Stream stop did not enforce atomic lifecycle reset: %', to_jsonb(v_ended);
  END IF;

  SELECT status INTO v_dest_status FROM public.stream_destinations WHERE id = 'c5000000-0000-4000-8000-000000000001';
  IF v_dest_status <> 'stopped' THEN
    RAISE EXCEPTION 'Ending stream did not stop live destination, status=%', v_dest_status;
  END IF;

  SELECT * INTO v_live_rec FROM public.stream_recordings WHERE id = v_live_rec.id;
  IF v_live_rec.status <> 'processing' OR v_live_rec.ended_at IS NULL THEN
    RAISE EXCEPTION 'Ending stream did not move open recording to processing: %', to_jsonb(v_live_rec);
  END IF;

  SELECT status, connection_state INTO v_join_status, v_join_conn
  FROM public.stream_join_requests
  WHERE id = v_req.id;
  IF v_join_status <> 'expired' OR v_join_conn <> 'offline' THEN
    RAISE EXCEPTION 'Ending stream did not expire & mark speaker offline (% / %)', v_join_status, v_join_conn;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.list_stream_operational_events(v_stream_a, 20)
    WHERE event_type = 'stream.lifecycle.terminated'
  ) THEN
    RAISE EXCEPTION 'Ending stream did not log stream.lifecycle.terminated operational event.';
  END IF;
END;
$atomic_stop_cleanup$;

ROLLBACK;
