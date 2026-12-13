-- Phase 1 / Task 6 regression verification:
-- Server-Side LiveKit Stage Token Authorization, Speaker Approval & Source Clamping,
-- Host Kick Authorization, Expired/Removed Rejection, Suspended/Out-of-Branch Isolation, and Audit Logs.

BEGIN;

DO $livekit_rpc_hardening$
DECLARE
  v_sig text;
BEGIN
  FOREACH v_sig IN ARRAY ARRAY[
    'public.authorize_livekit_stage_token(uuid,text)',
    'public.authorize_livekit_stage_kick(uuid,uuid)'
  ] LOOP
    IF to_regprocedure(v_sig) IS NULL THEN
      RAISE EXCEPTION 'Missing Task 6 RPC: %', v_sig;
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
      RAISE EXCEPTION 'Task 6 RPC must be SECURITY DEFINER with empty search_path: %', v_sig;
    END IF;
  END LOOP;
END;
$livekit_rpc_hardening$;

-- Seed isolated branch, actor, and stream fixtures.
DO $livekit_seed$
DECLARE
  v_branch_a uuid := 'b1000000-0000-4000-8000-000000000001';
  v_branch_b uuid := 'b1000000-0000-4000-8000-000000000002';
  v_user_admin uuid := 'b2000000-0000-4000-8000-000000000001';
  v_user_pastor uuid := 'b2000000-0000-4000-8000-000000000002';
  v_user_member_a1 uuid := 'b2000000-0000-4000-8000-000000000003';
  v_user_member_a2 uuid := 'b2000000-0000-4000-8000-000000000004';
  v_user_member_b uuid := 'b2000000-0000-4000-8000-000000000005';
  v_user_suspended uuid := 'b2000000-0000-4000-8000-000000000006';
  v_prof_admin uuid := 'b3000000-0000-4000-8000-000000000001';
  v_prof_pastor uuid := 'b3000000-0000-4000-8000-000000000002';
  v_prof_member_a1 uuid := 'b3000000-0000-4000-8000-000000000003';
  v_prof_member_a2 uuid := 'b3000000-0000-4000-8000-000000000004';
  v_prof_member_b uuid := 'b3000000-0000-4000-8000-000000000005';
  v_prof_suspended uuid := 'b3000000-0000-4000-8000-000000000006';
  v_stream_live uuid := 'b4000000-0000-4000-8000-000000000001';
  v_stream_sched uuid := 'b4000000-0000-4000-8000-000000000002';
BEGIN
  INSERT INTO public.church_branches (id, name, code, country, is_main_branch) VALUES
    (v_branch_a, 'LiveKit Branch A', 'LK-A', 'Sierra Leone', false),
    (v_branch_b, 'LiveKit Branch B', 'LK-B', 'Sierra Leone', false);

  INSERT INTO auth.users (id, email) VALUES
    (v_user_admin, 'lk-admin@example.invalid'),
    (v_user_pastor, 'lk-pastor@example.invalid'),
    (v_user_member_a1, 'lk-member-a1@example.invalid'),
    (v_user_member_a2, 'lk-member-a2@example.invalid'),
    (v_user_member_b, 'lk-member-b@example.invalid'),
    (v_user_suspended, 'lk-suspended@example.invalid');

  INSERT INTO public.profiles (
    id, auth_user_id, branch_id, first_name, last_name, portal_access_status, record_status, membership_status
  ) VALUES
    (v_prof_admin, v_user_admin, v_branch_a, 'Media', 'Admin', 'active', 'active', 'active'),
    (v_prof_pastor, v_user_pastor, v_branch_a, 'Grace', 'Pastor', 'active', 'active', 'active'),
    (v_prof_member_a1, v_user_member_a1, v_branch_a, 'Hannah', 'Speaker', 'active', 'active', 'active'),
    (v_prof_member_a2, v_user_member_a2, v_branch_a, 'Samuel', 'Viewer', 'active', 'active', 'active'),
    (v_prof_member_b, v_user_member_b, v_branch_b, 'Miriam', 'OtherBranch', 'active', 'active', 'active'),
    (v_prof_suspended, v_user_suspended, v_branch_a, 'Suspended', 'User', 'suspended', 'active', 'active');

  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  SELECT v_prof_admin, r.id, 'branch', v_branch_a, true FROM public.roles r WHERE r.name = 'admin';
  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  SELECT v_prof_pastor, r.id, 'branch', v_branch_a, true FROM public.roles r WHERE r.name = 'pastor';
  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  SELECT v_prof_member_a1, r.id, 'branch', v_branch_a, true FROM public.roles r WHERE r.name = 'member';
  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  SELECT v_prof_member_a2, r.id, 'branch', v_branch_a, true FROM public.roles r WHERE r.name = 'member';
  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  SELECT v_prof_member_b, r.id, 'branch', v_branch_b, true FROM public.roles r WHERE r.name = 'member';
  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  SELECT v_prof_suspended, r.id, 'branch', v_branch_a, true FROM public.roles r WHERE r.name = 'member';

  INSERT INTO public.streams (
    id, branch_id, title, description, platform, visibility, status, broadcast_mode, stream_url, scheduled_start, started_at, stage_enabled, created_by_profile_id
  ) VALUES
    (
      v_stream_live,
      v_branch_a,
      'LiveKit Stage Sanctuary Service',
      'Testing LiveKit token authorization',
      'youtube',
      'members_only',
      'live',
      'in_app_studio',
      'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0',
      now() - interval '15 minutes',
      now() - interval '10 minutes',
      false,
      v_prof_admin
    ),
    (
      v_stream_sched,
      v_branch_a,
      'Scheduled Non-Live Service',
      'Should reject LiveKit stage tokens',
      'youtube',
      'members_only',
      'scheduled',
      'in_app_studio',
      'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0',
      now() + interval '1 hour',
      NULL,
      true,
      v_prof_admin
    );
END;
$livekit_seed$;

-- 1. When stage_enabled = false or stream is scheduled, viewer/speaker tokens are rejected; host is allowed ONLY on live stream.
SET LOCAL ROLE authenticated;

SELECT set_config('request.jwt.claim.sub', 'b2000000-0000-4000-8000-000000000003', true);
DO $reject_closed_stage_and_non_live$
DECLARE
  v_stream_live uuid := 'b4000000-0000-4000-8000-000000000001';
  v_stream_sched uuid := 'b4000000-0000-4000-8000-000000000002';
BEGIN
  BEGIN
    PERFORM public.authorize_livekit_stage_token(v_stream_live, 'viewer');
    RAISE EXCEPTION 'Viewer token unexpectedly granted while stage_enabled = false.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.authorize_livekit_stage_token(v_stream_live, 'speaker');
    RAISE EXCEPTION 'Unapproved speaker token unexpectedly granted.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.authorize_livekit_stage_token(v_stream_live, 'host');
    RAISE EXCEPTION 'Ordinary member unexpectedly granted host LiveKit token.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.authorize_livekit_stage_token(v_stream_sched, 'viewer');
    RAISE EXCEPTION 'Viewer token unexpectedly granted on non-live scheduled stream.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$reject_closed_stage_and_non_live$;

-- 2. Suspended member and out-of-branch member rejected; Pastor enables stage and gets host grants.
SELECT set_config('request.jwt.claim.sub', 'b2000000-0000-4000-8000-000000000002', true);
DO $pastor_enable_and_host_token$
DECLARE
  v_stream_live uuid := 'b4000000-0000-4000-8000-000000000001';
  v_stream_sched uuid := 'b4000000-0000-4000-8000-000000000002';
  v_host_auth jsonb;
BEGIN
  PERFORM public.set_stream_stage_enabled(v_stream_live, true);

  -- Scheduled stream cannot mint even a host token.
  BEGIN
    PERFORM public.authorize_livekit_stage_token(v_stream_sched, 'host');
    RAISE EXCEPTION 'Host token unexpectedly granted for non-live stream.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  v_host_auth := public.authorize_livekit_stage_token(v_stream_live, 'host');

  IF (v_host_auth->>'stage_role') <> 'host'
     OR (v_host_auth->>'can_publish')::boolean IS NOT TRUE
     OR (v_host_auth->>'room_admin')::boolean IS NOT TRUE
     OR (v_host_auth->>'room_name') <> ('stream-' || replace(v_stream_live::text, '-', ''))
     OR (v_host_auth->>'participant_identity') <> 'b3000000-0000-4000-8000-000000000002'
     OR (v_host_auth->>'ttl_seconds')::integer <> 900 THEN
    RAISE EXCEPTION 'Host LiveKit authorization payload malformed: %', v_host_auth;
  END IF;
END;
$pastor_enable_and_host_token$;

-- Suspended & out-of-branch check after stage_enabled = true
SELECT set_config('request.jwt.claim.sub', 'b2000000-0000-4000-8000-000000000006', true);
DO $reject_suspended_member$
DECLARE
  v_stream_live uuid := 'b4000000-0000-4000-8000-000000000001';
BEGIN
  BEGIN
    PERFORM public.authorize_livekit_stage_token(v_stream_live, 'viewer');
    RAISE EXCEPTION 'Suspended member unexpectedly authorized for LiveKit token.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$reject_suspended_member$;

SELECT set_config('request.jwt.claim.sub', 'b2000000-0000-4000-8000-000000000005', true);
DO $reject_out_of_branch_member$
DECLARE
  v_stream_live uuid := 'b4000000-0000-4000-8000-000000000001';
BEGIN
  BEGIN
    PERFORM public.authorize_livekit_stage_token(v_stream_live, 'viewer');
    RAISE EXCEPTION 'Out-of-branch member unexpectedly authorized for branch LiveKit stage.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$reject_out_of_branch_member$;

-- 3. Same-branch viewer gets read-only viewer token; member with pending Raise-Hand still denied speaker token.
SELECT set_config('request.jwt.claim.sub', 'b2000000-0000-4000-8000-000000000004', true);
DO $viewer_token_read_only$
DECLARE
  v_stream_live uuid := 'b4000000-0000-4000-8000-000000000001';
  v_viewer_auth jsonb;
BEGIN
  v_viewer_auth := public.authorize_livekit_stage_token(v_stream_live, 'viewer');

  IF (v_viewer_auth->>'stage_role') <> 'viewer'
     OR (v_viewer_auth->>'can_publish')::boolean IS NOT FALSE
     OR (v_viewer_auth->>'can_subscribe')::boolean IS NOT TRUE
     OR (v_viewer_auth->>'can_publish_data')::boolean IS NOT FALSE
     OR (v_viewer_auth->>'room_admin')::boolean IS NOT FALSE
     OR (v_viewer_auth->'can_publish_sources') <> '[]'::jsonb THEN
    RAISE EXCEPTION 'Viewer LiveKit grant leaked publish/admin capability: %', v_viewer_auth;
  END IF;
END;
$viewer_token_read_only$;

-- Member A1 raises hand for AUDIO ONLY -> pending status still cannot get speaker token.
SELECT set_config('request.jwt.claim.sub', 'b2000000-0000-4000-8000-000000000003', true);
DO $pending_denied_and_approved_speaker_workflow$
DECLARE
  v_stream_live uuid := 'b4000000-0000-4000-8000-000000000001';
  v_req public.stream_join_requests;
  v_speaker_auth jsonb;
BEGIN
  v_req := public.submit_stream_join_request(v_stream_live, 'audio', 'Prayer point request');

  BEGIN
    PERFORM public.authorize_livekit_stage_token(v_stream_live, 'speaker');
    RAISE EXCEPTION 'Pending stage request unexpectedly authorized speaker token.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Pastor approves audio-only request for 5 minutes (300s).
  PERFORM set_config('request.jwt.claim.sub', 'b2000000-0000-4000-8000-000000000002', true);
  v_req := public.review_stream_join_request(v_req.id, 'approved', 5);

  -- Member A1 requests speaker token -> promoted atomically to on_stage, sources strictly ['microphone'], TTL clamped <= 300s.
  PERFORM set_config('request.jwt.claim.sub', 'b2000000-0000-4000-8000-000000000003', true);
  v_speaker_auth := public.authorize_livekit_stage_token(v_stream_live, 'speaker');

  IF (v_speaker_auth->>'stage_role') <> 'speaker'
     OR (v_speaker_auth->>'can_publish')::boolean IS NOT TRUE
     OR (v_speaker_auth->'can_publish_sources') <> '["microphone"]'::jsonb
     OR (v_speaker_auth->>'ttl_seconds')::integer > 300
     OR (v_speaker_auth->>'ttl_seconds')::integer < 30
     OR (v_speaker_auth->>'room_admin')::boolean IS NOT FALSE THEN
    RAISE EXCEPTION 'Audio-only speaker authorization incorrect: %', v_speaker_auth;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.stream_join_requests
    WHERE id = v_req.id AND status = 'on_stage'
  ) THEN
    RAISE EXCEPTION 'Authorizing speaker LiveKit token did not promote approved request to on_stage.';
  END IF;

  -- Ordinary member cannot execute authorize_livekit_stage_kick.
  BEGIN
    PERFORM public.authorize_livekit_stage_kick(v_stream_live, 'b3000000-0000-4000-8000-000000000004');
    RAISE EXCEPTION 'Member unexpectedly authorized LiveKit participant kick.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Pastor cannot self-kick.
  PERFORM set_config('request.jwt.claim.sub', 'b2000000-0000-4000-8000-000000000002', true);
  BEGIN
    PERFORM public.authorize_livekit_stage_kick(v_stream_live, 'b3000000-0000-4000-8000-000000000002');
    RAISE EXCEPTION 'Pastor unexpectedly passed self-kick guard.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Pastor removes Member A1 from stage and authorizes LiveKit kick.
  PERFORM public.review_stream_join_request(v_req.id, 'removed', 5);
  PERFORM public.authorize_livekit_stage_kick(v_stream_live, 'b3000000-0000-4000-8000-000000000003');

  -- Removed speaker immediately rejected on next speaker token request.
  PERFORM set_config('request.jwt.claim.sub', 'b2000000-0000-4000-8000-000000000003', true);
  BEGIN
    PERFORM public.authorize_livekit_stage_token(v_stream_live, 'speaker');
    RAISE EXCEPTION 'Removed speaker unexpectedly authorized new LiveKit speaker token.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$pending_denied_and_approved_speaker_workflow$;

-- 4. Verify audio_video speaker grants camera + microphone, and expired approval is rejected.
DO $audio_video_and_expiry$
DECLARE
  v_stream_live uuid := 'b4000000-0000-4000-8000-000000000001';
  v_req public.stream_join_requests;
  v_av_auth jsonb;
  v_kick_room jsonb;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', 'b2000000-0000-4000-8000-000000000004', true);
  v_req := public.submit_stream_join_request(v_stream_live, 'audio_video', 'Testimony cam');

  PERFORM set_config('request.jwt.claim.sub', 'b2000000-0000-4000-8000-000000000002', true);
  v_req := public.review_stream_join_request(v_req.id, 'approved', 10);

  PERFORM set_config('request.jwt.claim.sub', 'b2000000-0000-4000-8000-000000000004', true);
  v_av_auth := public.authorize_livekit_stage_token(v_stream_live, 'speaker');
  IF (v_av_auth->'can_publish_sources') <> '["microphone","camera"]'::jsonb THEN
    RAISE EXCEPTION 'Audio+Video speaker did not receive microphone+camera sources: %', v_av_auth;
  END IF;

  -- Simulate approval expiration in DB -> subsequent token renewal must fail.
  RESET ROLE;
  UPDATE public.stream_join_requests
  SET reviewed_at = now() - interval '20 seconds',
      expires_at = now() - interval '10 seconds'
  WHERE id = v_req.id;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', 'b2000000-0000-4000-8000-000000000004', true);
  BEGIN
    PERFORM public.authorize_livekit_stage_token(v_stream_live, 'speaker');
    RAISE EXCEPTION 'Expired stage speaker unexpectedly renewed LiveKit token.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Pastor authorizes full room close and audit logs record token + kick + room close events.
  PERFORM set_config('request.jwt.claim.sub', 'b2000000-0000-4000-8000-000000000002', true);
  v_kick_room := public.authorize_livekit_stage_kick(v_stream_live, NULL);
  IF (v_kick_room->>'scope') <> 'room' THEN
    RAISE EXCEPTION 'Expected room close scope payload, got %', v_kick_room;
  END IF;

  RESET ROLE;
  IF NOT EXISTS (
    SELECT 1 FROM public.audit_logs
    WHERE entity_id = v_stream_live AND action = 'stream.livekit.token_authorized'
  ) OR NOT EXISTS (
    SELECT 1 FROM public.audit_logs
    WHERE entity_id = v_stream_live AND action = 'stream.livekit.participant_removed'
  ) OR NOT EXISTS (
    SELECT 1 FROM public.audit_logs
    WHERE entity_id = v_stream_live AND action = 'stream.livekit.room_closed'
  ) THEN
    RAISE EXCEPTION 'Expected LiveKit authorization and moderation audit logs were not created.';
  END IF;
END;
$audio_video_and_expiry$;

ROLLBACK;
