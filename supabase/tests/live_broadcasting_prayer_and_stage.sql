-- Phase 1 / Task 5 regression verification:
-- Private & Shared Prayer Requests + Raise-Hand Interactive Stage Participation Workflows,
-- Least-Privilege RBAC Boundaries, Self-Approval Prevention, Audit Log Privacy, and Realtime.

BEGIN;

DO $prayer_stage_rpc_hardening$
DECLARE
  v_sig text;
BEGIN
  FOREACH v_sig IN ARRAY ARRAY[
    'public.set_stream_stage_enabled(uuid,boolean)',
    'public.list_stream_prayer_requests(uuid)',
    'public.submit_stream_prayer_request(uuid,text,text)',
    'public.update_stream_prayer_request(uuid,text,uuid,boolean)',
    'public.delete_stream_prayer_request(uuid)',
    'public.list_stream_join_requests(uuid)',
    'public.submit_stream_join_request(uuid,text,text)',
    'public.cancel_stream_join_request(uuid)',
    'public.review_stream_join_request(uuid,text,integer)',
    'public.enter_stream_stage(uuid)'
  ] LOOP
    IF to_regprocedure(v_sig) IS NULL THEN
      RAISE EXCEPTION 'Missing Task 5 RPC: %', v_sig;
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
      RAISE EXCEPTION 'Task 5 RPC must be SECURITY DEFINER with empty search_path: %', v_sig;
    END IF;
  END LOOP;

  IF has_table_privilege('authenticated', 'public.stream_prayer_requests', 'INSERT')
     OR has_table_privilege('authenticated', 'public.stream_prayer_requests', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.stream_prayer_requests', 'DELETE')
     OR has_table_privilege('authenticated', 'public.stream_join_requests', 'INSERT')
     OR has_table_privilege('authenticated', 'public.stream_join_requests', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.stream_join_requests', 'DELETE') THEN
    RAISE EXCEPTION 'Authenticated role must not hold direct DML privileges on prayer or stage request tables.';
  END IF;

  IF has_table_privilege('anon', 'public.stream_prayer_requests', 'SELECT')
     OR has_table_privilege('anon', 'public.stream_join_requests', 'SELECT') THEN
    RAISE EXCEPTION 'Anon role must never be able to read stream_prayer_requests or stream_join_requests.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'stream_prayer_requests'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'stream_join_requests'
  ) THEN
    RAISE EXCEPTION 'stream_prayer_requests and stream_join_requests must be published in supabase_realtime.';
  END IF;
END;
$prayer_stage_rpc_hardening$;

-- Seed isolated branch, actor, and stream fixtures.
DO $prayer_stage_seed$
DECLARE
  v_branch_a uuid := 'a1000000-0000-4000-8000-000000000001';
  v_branch_b uuid := 'a1000000-0000-4000-8000-000000000002';
  v_user_admin uuid := 'a2000000-0000-4000-8000-000000000001';
  v_user_pastor uuid := 'a2000000-0000-4000-8000-000000000002';
  v_user_member_a1 uuid := 'a2000000-0000-4000-8000-000000000003';
  v_user_member_a2 uuid := 'a2000000-0000-4000-8000-000000000004';
  v_user_member_b uuid := 'a2000000-0000-4000-8000-000000000005';
  v_prof_admin uuid := 'a3000000-0000-4000-8000-000000000001';
  v_prof_pastor uuid := 'a3000000-0000-4000-8000-000000000002';
  v_prof_member_a1 uuid := 'a3000000-0000-4000-8000-000000000003';
  v_prof_member_a2 uuid := 'a3000000-0000-4000-8000-000000000004';
  v_prof_member_b uuid := 'a3000000-0000-4000-8000-000000000005';
  v_stream_live uuid := 'a4000000-0000-4000-8000-000000000001';
  v_stream_sched uuid := 'a4000000-0000-4000-8000-000000000002';
BEGIN
  INSERT INTO public.church_branches (id, name, code, country, is_main_branch) VALUES
    (v_branch_a, 'Sanctuary Branch A', 'SANC-A', 'Sierra Leone', false),
    (v_branch_b, 'Sanctuary Branch B', 'SANC-B', 'Sierra Leone', false);

  INSERT INTO auth.users (id, email) VALUES
    (v_user_admin, 'stage-admin@example.invalid'),
    (v_user_pastor, 'stage-pastor@example.invalid'),
    (v_user_member_a1, 'stage-member-a1@example.invalid'),
    (v_user_member_a2, 'stage-member-a2@example.invalid'),
    (v_user_member_b, 'stage-member-b@example.invalid');

  INSERT INTO public.profiles (
    id, auth_user_id, branch_id, first_name, last_name, portal_access_status, record_status, membership_status
  ) VALUES
    (v_prof_admin, v_user_admin, v_branch_a, 'Tech', 'Admin', 'active', 'active', 'active'),
    (v_prof_pastor, v_user_pastor, v_branch_a, 'Grace', 'Pastor', 'active', 'active', 'active'),
    (v_prof_member_a1, v_user_member_a1, v_branch_a, 'Hannah', 'Member', 'active', 'active', 'active'),
    (v_prof_member_a2, v_user_member_a2, v_branch_a, 'Samuel', 'Viewer', 'active', 'active', 'active'),
    (v_prof_member_b, v_user_member_b, v_branch_b, 'Miriam', 'OtherBranch', 'active', 'active', 'active');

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

  INSERT INTO public.streams (
    id, branch_id, title, description, platform, visibility, status, broadcast_mode, stream_url, scheduled_start, started_at, stage_enabled, created_by_profile_id
  ) VALUES
    (
      v_stream_live,
      v_branch_a,
      'Sunday Interactive Sanctuary',
      'Live service with prayer & stage workflows',
      'youtube',
      'public',
      'live',
      'external_embed',
      'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0',
      now() - interval '15 minutes',
      now() - interval '10 minutes',
      false,
      v_prof_admin
    ),
    (
      v_stream_sched,
      v_branch_a,
      'Midweek Scheduled Broadcast',
      'Not yet live',
      'youtube',
      'public',
      'scheduled',
      'external_embed',
      'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0',
      now() + interval '2 hours',
      NULL,
      false,
      v_prof_admin
    );
END;
$prayer_stage_seed$;

-- 1. Member A1 submits confidential PRIVATE prayer + SHARED prayer; stage disabled rejects Raise-Hand.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000003', true);

DO $member_a1_initial$
DECLARE
  v_stream_live uuid := 'a4000000-0000-4000-8000-000000000001';
  v_stream_sched uuid := 'a4000000-0000-4000-8000-000000000002';
  v_priv public.stream_prayer_requests;
  v_shared public.stream_prayer_requests;
BEGIN
  v_priv := public.submit_stream_prayer_request(v_stream_live, 'CONFIDENTIAL_PRIVATE_BODY_991', 'private');
  v_shared := public.submit_stream_prayer_request(v_stream_live, 'SHARED_OUTREACH_PRAISE_102', 'shared');

  IF v_priv.privacy_level <> 'private' OR v_shared.privacy_level <> 'shared' THEN
    RAISE EXCEPTION 'Prayer request privacy levels were not preserved.';
  END IF;

  -- Direct table write must be rejected.
  BEGIN
    INSERT INTO public.stream_prayer_requests (stream_id, profile_id, request_text, privacy_level)
    VALUES (v_stream_live, 'a3000000-0000-4000-8000-000000000003', 'Direct bypass', 'shared');
    RAISE EXCEPTION 'Direct INSERT into stream_prayer_requests unexpectedly succeeded.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    INSERT INTO public.stream_join_requests (stream_id, profile_id, request_type)
    VALUES (v_stream_live, 'a3000000-0000-4000-8000-000000000003', 'audio');
    RAISE EXCEPTION 'Direct INSERT into stream_join_requests unexpectedly succeeded.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Stage disabled & scheduled stream reject Raise-Hand requests.
  BEGIN
    PERFORM public.submit_stream_join_request(v_stream_live, 'audio_video', 'Please unmute me');
    RAISE EXCEPTION 'Raise-Hand unexpectedly succeeded while stage_enabled = false.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.submit_stream_join_request(v_stream_sched, 'audio', NULL);
    RAISE EXCEPTION 'Raise-Hand unexpectedly succeeded on scheduled non-live broadcast.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Ordinary member cannot enable stage.
  BEGIN
    PERFORM public.set_stream_stage_enabled(v_stream_live, true);
    RAISE EXCEPTION 'Member unexpectedly enabled interactive live stage.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$member_a1_initial$;

-- 2. Verify Member A2 (same branch) and Member B (other branch) isolation on prayer & stage.
SELECT set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000004', true);

DO $member_a2_isolation$
DECLARE
  v_stream_live uuid := 'a4000000-0000-4000-8000-000000000001';
  v_priv_id uuid;
  v_shared_id uuid;
  v_rls_priv_count integer;
  v_rpc_priv_count integer;
  v_rpc_shared_count integer;
BEGIN
  SELECT count(*) INTO v_rpc_priv_count
  FROM public.list_stream_prayer_requests(v_stream_live) r
  WHERE r.privacy_level = 'private';

  SELECT count(*) INTO v_rpc_shared_count
  FROM public.list_stream_prayer_requests(v_stream_live) r
  WHERE r.privacy_level = 'shared';

  SELECT count(*) INTO v_rls_priv_count
  FROM public.stream_prayer_requests r
  WHERE r.stream_id = v_stream_live AND r.privacy_level = 'private';

  IF v_rpc_priv_count <> 0 OR v_rls_priv_count <> 0 THEN
    RAISE EXCEPTION 'Another member unexpectedly read a private prayer request.';
  END IF;
  IF v_rpc_shared_count <> 1 THEN
    RAISE EXCEPTION 'Member A2 should see 1 shared prayer request on live branch stream, saw %.', v_rpc_shared_count;
  END IF;

  SELECT id INTO v_shared_id
  FROM public.list_stream_prayer_requests(v_stream_live) r
  WHERE r.privacy_level = 'shared'
  LIMIT 1;

  -- Member A2 cannot delete Member A1 shared prayer request.
  BEGIN
    PERFORM public.delete_stream_prayer_request(v_shared_id);
    RAISE EXCEPTION 'Member A2 unexpectedly deleted Member A1 shared prayer request.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Member A2 cannot mark shared prayer status.
  BEGIN
    PERFORM public.update_stream_prayer_request(v_shared_id, 'praying', NULL, false);
    RAISE EXCEPTION 'Member A2 unexpectedly updated shared prayer status.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$member_a2_isolation$;

-- Cross-branch Member B isolation
SELECT set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000005', true);

DO $member_b_isolation$
DECLARE
  v_stream_live uuid := 'a4000000-0000-4000-8000-000000000001';
BEGIN
  BEGIN
    PERFORM public.list_stream_prayer_requests(v_stream_live);
    RAISE EXCEPTION 'Out-of-branch member unexpectedly listed Branch A prayers.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.submit_stream_prayer_request(v_stream_live, 'Cross-branch prayer', 'shared');
    RAISE EXCEPTION 'Out-of-branch member unexpectedly submitted Branch A prayer.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.list_stream_join_requests(v_stream_live);
    RAISE EXCEPTION 'Out-of-branch member unexpectedly listed Branch A stage queue.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$member_b_isolation$;

-- 3. Technical Admin (NO view_private_prayer_requests) cannot view, update, or delete private prayers; CAN steward shared prayers and toggle stage.
SELECT set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000001', true);

DO $admin_boundary_and_stage_open$
DECLARE
  v_stream_live uuid := 'a4000000-0000-4000-8000-000000000001';
  v_priv_count integer;
  v_rls_priv_count integer;
  v_shared_id uuid;
  v_updated_stream public.streams;
  v_updated_prayer public.stream_prayer_requests;
BEGIN
  SELECT count(*) INTO v_priv_count
  FROM public.list_stream_prayer_requests(v_stream_live) r
  WHERE r.privacy_level = 'private';

  SELECT count(*) INTO v_rls_priv_count
  FROM public.stream_prayer_requests r
  WHERE r.stream_id = v_stream_live AND r.privacy_level = 'private';

  IF v_priv_count <> 0 OR v_rls_priv_count <> 0 THEN
    RAISE EXCEPTION 'Technical admin without view_private_prayer_requests unexpectedly accessed private prayers.';
  END IF;

  SELECT id INTO v_shared_id
  FROM public.list_stream_prayer_requests(v_stream_live) r
  WHERE r.privacy_level = 'shared'
  LIMIT 1;

  v_updated_prayer := public.update_stream_prayer_request(v_shared_id, 'praying', NULL, false);
  IF v_updated_prayer.status <> 'praying' THEN
    RAISE EXCEPTION 'Admin failed to update shared prayer status.';
  END IF;

  v_updated_stream := public.set_stream_stage_enabled(v_stream_live, true);
  IF NOT v_updated_stream.stage_enabled THEN
    RAISE EXCEPTION 'Admin failed to enable interactive live stage.';
  END IF;
END;
$admin_boundary_and_stage_open$;

-- Verify Admin cannot directly target private prayer UUID even if guessed.
RESET ROLE;
DO $admin_targeted_private_prayer_denied$
DECLARE
  v_priv_id uuid;
BEGIN
  SELECT id INTO v_priv_id
  FROM public.stream_prayer_requests
  WHERE request_text = 'CONFIDENTIAL_PRIVATE_BODY_991'
  LIMIT 1;

  IF v_priv_id IS NULL THEN
    RAISE EXCEPTION 'Seeded private prayer missing.';
  END IF;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000001', true);

  BEGIN
    PERFORM public.update_stream_prayer_request(v_priv_id, 'praying', NULL, false);
    RAISE EXCEPTION 'Admin unexpectedly updated private prayer by ID.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.delete_stream_prayer_request(v_priv_id);
    RAISE EXCEPTION 'Admin unexpectedly deleted private prayer by ID.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  RESET ROLE;
END;
$admin_targeted_private_prayer_denied$;

-- 4. Pastor (HAS view_private_prayer_requests + approve_stream_stage) stewards private prayer + verifies audit log privacy.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000002', true);

DO $pastor_private_prayer_stewardship$
DECLARE
  v_stream_live uuid := 'a4000000-0000-4000-8000-000000000001';
  v_priv_id uuid;
  v_updated public.stream_prayer_requests;
BEGIN
  SELECT id INTO v_priv_id
  FROM public.list_stream_prayer_requests(v_stream_live) r
  WHERE r.privacy_level = 'private'
  LIMIT 1;

  IF v_priv_id IS NULL THEN
    RAISE EXCEPTION 'Pastor could not read private prayer request.';
  END IF;

  v_updated := public.update_stream_prayer_request(
    v_priv_id,
    'answered',
    'a3000000-0000-4000-8000-000000000002',
    false
  );
  IF v_updated.status <> 'answered' OR v_updated.assigned_to_profile_id <> 'a3000000-0000-4000-8000-000000000002' THEN
    RAISE EXCEPTION 'Pastor failed to steward private prayer request.';
  END IF;
END;
$pastor_private_prayer_stewardship$;

RESET ROLE;
DO $verify_prayer_audit_privacy$
DECLARE
  v_leak_count integer;
  v_audit_count integer;
BEGIN
  SELECT count(*) INTO v_audit_count
  FROM public.audit_logs
  WHERE entity_type = 'stream_prayer_request'
    AND action IN ('stream.prayer.submitted', 'stream.prayer.status_changed');

  IF v_audit_count < 3 THEN
    RAISE EXCEPTION 'Expected at least 3 prayer request audit log entries, found %.', v_audit_count;
  END IF;

  SELECT count(*) INTO v_leak_count
  FROM public.audit_logs
  WHERE entity_type = 'stream_prayer_request'
    AND (
      details::text LIKE '%CONFIDENTIAL_PRIVATE_BODY_991%'
      OR details::text LIKE '%SHARED_OUTREACH_PRAISE_102%'
    );

  IF v_leak_count <> 0 THEN
    RAISE EXCEPTION 'Audit logs unexpectedly captured confidential prayer request_text.';
  END IF;
END;
$verify_prayer_audit_privacy$;

-- Member A1 deletes own shared prayer; Pastor deletes private prayer.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000003', true);
DO $member_deletes_own_shared_prayer$
DECLARE
  v_stream_live uuid := 'a4000000-0000-4000-8000-000000000001';
  v_shared_id uuid;
BEGIN
  SELECT id INTO v_shared_id
  FROM public.list_stream_prayer_requests(v_stream_live) r
  WHERE r.privacy_level = 'shared'
  LIMIT 1;

  IF NOT public.delete_stream_prayer_request(v_shared_id) THEN
    RAISE EXCEPTION 'Requester failed to delete own shared prayer request.';
  END IF;
END;
$member_deletes_own_shared_prayer$;

SELECT set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000002', true);
DO $pastor_deletes_private_prayer$
DECLARE
  v_stream_live uuid := 'a4000000-0000-4000-8000-000000000001';
  v_priv_id uuid;
BEGIN
  SELECT id INTO v_priv_id
  FROM public.list_stream_prayer_requests(v_stream_live) r
  WHERE r.privacy_level = 'private'
  LIMIT 1;

  IF NOT public.delete_stream_prayer_request(v_priv_id) THEN
    RAISE EXCEPTION 'Pastor failed to delete private prayer request.';
  END IF;
END;
$pastor_deletes_private_prayer$;

-- 5. Raise-Hand workflow: duplicate block, self-approval block, approve -> enter stage -> viewer visibility -> remove -> expiry.
SELECT set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000003', true);
DO $member_raises_hand$
DECLARE
  v_stream_live uuid := 'a4000000-0000-4000-8000-000000000001';
  v_req public.stream_join_requests;
BEGIN
  v_req := public.submit_stream_join_request(v_stream_live, 'audio_video', 'Testimony to share');
  IF v_req.status <> 'pending' OR v_req.request_type <> 'audio_video' THEN
    RAISE EXCEPTION 'Raise-Hand request failed to initialize as pending audio_video.';
  END IF;

  -- Duplicate active request blocked with 23505.
  BEGIN
    PERFORM public.submit_stream_join_request(v_stream_live, 'audio', 'Duplicate');
    RAISE EXCEPTION 'Duplicate active Raise-Hand request unexpectedly succeeded.';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- Pending request cannot enter stage yet.
  BEGIN
    PERFORM public.enter_stream_stage(v_req.id);
    RAISE EXCEPTION 'Member entered stage before moderator approval.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$member_raises_hand$;

-- Member A2 cannot see Member A1's pending request and cannot moderate it.
SELECT set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000004', true);
DO $member_a2_cannot_see_pending_or_moderate$
DECLARE
  v_stream_live uuid := 'a4000000-0000-4000-8000-000000000001';
  v_visible_count integer;
BEGIN
  SELECT count(*) INTO v_visible_count
  FROM public.list_stream_join_requests(v_stream_live);

  IF v_visible_count <> 0 THEN
    RAISE EXCEPTION 'Other member unexpectedly saw pending stage requests.';
  END IF;
END;
$member_a2_cannot_see_pending_or_moderate$;

-- Self-approval test: Pastor raises hand themselves -> Pastor cannot approve/reject/remove own request!
SELECT set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000002', true);
DO $self_approval_blocked$
DECLARE
  v_stream_live uuid := 'a4000000-0000-4000-8000-000000000001';
  v_self_req public.stream_join_requests;
  v_member_req_id uuid;
  v_approved public.stream_join_requests;
BEGIN
  v_self_req := public.submit_stream_join_request(v_stream_live, 'audio', 'Pastor stage check');

  BEGIN
    PERFORM public.review_stream_join_request(v_self_req.id, 'approved', 20);
    RAISE EXCEPTION 'Moderator self-approved own stage request.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.review_stream_join_request(v_self_req.id, 'removed', 20);
    RAISE EXCEPTION 'Moderator self-removed own stage request.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Cancel own pending request cleanly.
  PERFORM public.cancel_stream_join_request(v_self_req.id);

  -- Now approve Member A1's pending request.
  SELECT id INTO v_member_req_id
  FROM public.list_stream_join_requests(v_stream_live) j
  WHERE j.profile_id = 'a3000000-0000-4000-8000-000000000003'
    AND j.status = 'pending'
  LIMIT 1;

  v_approved := public.review_stream_join_request(v_member_req_id, 'approved', 20);
  IF v_approved.status <> 'approved' OR v_approved.expires_at <= now() THEN
    RAISE EXCEPTION 'Moderator failed to approve Member A1 stage request with future TTL.';
  END IF;
END;
$self_approval_blocked$;

-- Member A2 cannot steal Member A1's approval to enter stage.
RESET ROLE;
DO $member_a2_steal_denied_and_a1_enters_stage$
DECLARE
  v_req_id uuid;
  v_stream_live uuid := 'a4000000-0000-4000-8000-000000000001';
  v_entered public.stream_join_requests;
  v_on_stage_visible integer;
BEGIN
  SELECT id INTO v_req_id
  FROM public.stream_join_requests
  WHERE stream_id = v_stream_live
    AND profile_id = 'a3000000-0000-4000-8000-000000000003'
    AND status = 'approved'
  LIMIT 1;

  -- Member A2 cannot review or enter Member A1 request.
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000004', true);
  BEGIN
    PERFORM public.review_stream_join_request(v_req_id, 'removed', 15);
    RAISE EXCEPTION 'Ordinary member unexpectedly moderated stage request.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.enter_stream_stage(v_req_id);
    RAISE EXCEPTION 'Another member unexpectedly entered stage on someone else approval.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Member A1 enters stage cleanly.
  PERFORM set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000003', true);
  v_entered := public.enter_stream_stage(v_req_id);
  IF v_entered.status <> 'on_stage' OR v_entered.stage_joined_at IS NULL THEN
    RAISE EXCEPTION 'Approved member failed to enter live stage.';
  END IF;

  -- Live branch viewers can now see active on_stage speaker.
  PERFORM set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000004', true);
  SELECT count(*) INTO v_on_stage_visible
  FROM public.list_stream_join_requests(v_stream_live) j
  WHERE j.status = 'on_stage';

  IF v_on_stage_visible <> 1 THEN
    RAISE EXCEPTION 'Expected 1 on_stage speaker visible to branch viewers, got %.', v_on_stage_visible;
  END IF;

  RESET ROLE;
END;
$member_a2_steal_denied_and_a1_enters_stage$;

-- Pastor removes Member A1 from stage; Member A1 submits another, gets lapsed approval removed cleanly, and stage-close auto-expires active requests.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000002', true);
DO $remove_and_lapsed_expiry_checks$
DECLARE
  v_stream_live uuid := 'a4000000-0000-4000-8000-000000000001';
  v_on_stage_id uuid;
  v_removed public.stream_join_requests;
BEGIN
  SELECT id INTO v_on_stage_id
  FROM public.list_stream_join_requests(v_stream_live) j
  WHERE j.status = 'on_stage'
  LIMIT 1;

  v_removed := public.review_stream_join_request(v_on_stage_id, 'removed', 15);
  IF v_removed.status <> 'removed' OR v_removed.expires_at IS NOT NULL OR v_removed.stage_left_at IS NULL THEN
    RAISE EXCEPTION 'Removing on_stage participant did not set removed status, clear expires_at, or stamp stage_left_at.';
  END IF;
END;
$remove_and_lapsed_expiry_checks$;

-- Member A1 raises hand again, Pastor approves, TTL lapses, enter_stream_stage fails, remove succeeds without check constraint failure.
SELECT set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000003', true);
DO $resubmit_after_removal$
DECLARE
  v_stream_live uuid := 'a4000000-0000-4000-8000-000000000001';
  v_req public.stream_join_requests;
BEGIN
  v_req := public.submit_stream_join_request(v_stream_live, 'audio', 'Follow up comment');
  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'Member failed to raise hand again after removal.';
  END IF;
END;
$resubmit_after_removal$;

SELECT set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000002', true);
DO $approve_second_request$
DECLARE
  v_stream_live uuid := 'a4000000-0000-4000-8000-000000000001';
  v_pending_id uuid;
BEGIN
  SELECT id INTO v_pending_id
  FROM public.list_stream_join_requests(v_stream_live) j
  WHERE j.profile_id = 'a3000000-0000-4000-8000-000000000003'
    AND j.status = 'pending'
  LIMIT 1;
  PERFORM public.review_stream_join_request(v_pending_id, 'approved', 10);
END;
$approve_second_request$;

RESET ROLE;
DO $test_expired_approval_lifecycle$
DECLARE
  v_stream_live uuid := 'a4000000-0000-4000-8000-000000000001';
  v_req_id uuid;
  v_projected_status text;
  v_fresh public.stream_join_requests;
  v_removed public.stream_join_requests;
BEGIN
  UPDATE public.stream_join_requests
  SET reviewed_at = now() - interval '15 minutes',
      expires_at = now() - interval '5 minutes'
  WHERE stream_id = v_stream_live
    AND profile_id = 'a3000000-0000-4000-8000-000000000003'
    AND status = 'approved'
  RETURNING id INTO v_req_id;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000003', true);

  SELECT status INTO v_projected_status
  FROM public.list_stream_join_requests(v_stream_live) j
  WHERE j.id = v_req_id;

  IF v_projected_status <> 'expired' THEN
    RAISE EXCEPTION 'Lapsed approval was not projected as expired, saw %.', v_projected_status;
  END IF;

  BEGIN
    PERFORM public.enter_stream_stage(v_req_id);
    RAISE EXCEPTION 'Member unexpectedly entered stage using expired approval.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Pastor removes the lapsed approval cleanly (ensures expires_at is nulled so check constraint never trips).
  PERFORM set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000002', true);
  v_removed := public.review_stream_join_request(v_req_id, 'removed', 15);
  IF v_removed.status <> 'removed' OR v_removed.expires_at IS NOT NULL THEN
    RAISE EXCEPTION 'Removing lapsed approval failed.';
  END IF;

  -- Member A2 raises hand, then Admin closes interactive stage -> auto-expires pending request.
  PERFORM set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000004', true);
  v_fresh := public.submit_stream_join_request(v_stream_live, 'audio', 'Closing question');

  PERFORM set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000001', true);
  PERFORM public.set_stream_stage_enabled(v_stream_live, false);

  RESET ROLE;
  IF NOT EXISTS (
    SELECT 1 FROM public.stream_join_requests
    WHERE id = v_fresh.id AND status = 'expired'
  ) THEN
    RAISE EXCEPTION 'Closing stage_enabled did not auto-expire active stage requests.';
  END IF;

  -- Re-open stage, submit another request, then end broadcast -> auto-expires active stage requests.
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000001', true);
  PERFORM public.set_stream_stage_enabled(v_stream_live, true);

  PERFORM set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000004', true);
  v_fresh := public.submit_stream_join_request(v_stream_live, 'audio_video', 'Last word');

  PERFORM set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000001', true);
  PERFORM public.set_church_stream_status(v_stream_live, 'ended');

  RESET ROLE;
  IF NOT EXISTS (
    SELECT 1 FROM public.stream_join_requests
    WHERE id = v_fresh.id AND status = 'expired'
  ) THEN
    RAISE EXCEPTION 'Ending broadcast did not auto-expire active stage requests.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.audit_logs
    WHERE entity_type = 'stream_join_request'
      AND action IN ('stream.stage.requested', 'stream.stage.approved', 'stream.stage.joined', 'stream.stage.removed', 'stream.stage.expired')
  ) THEN
    RAISE EXCEPTION 'Expected stage governance audit logs were not written.';
  END IF;
END;
$test_expired_approval_lifecycle$;

ROLLBACK;
