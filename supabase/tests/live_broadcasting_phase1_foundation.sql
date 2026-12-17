-- Phase 1 / Task 2 regression verification for LiveKit hybrid broadcasting foundation:
-- verifies schema extensions, event/branch consistency, credential protection,
-- Raise-Hand lifecycle constraints, Prayer Request RLS boundaries, RBAC seeding,
-- and append-only Governance Audit Log integration.

BEGIN;

DO $preflight_and_checks$
DECLARE
  v_branch_a uuid := 'c1000000-0000-4000-8000-000000000001';
  v_branch_b uuid := 'c1000000-0000-4000-8000-000000000002';
  v_user_admin_a uuid := 'c2000000-0000-4000-8000-000000000001';
  v_user_pastor_a uuid := 'c2000000-0000-4000-8000-000000000002';
  v_user_member_a uuid := 'c2000000-0000-4000-8000-000000000003';
  v_user_member_a2 uuid := 'c2000000-0000-4000-8000-000000000004';
  v_user_pastor_b uuid := 'c2000000-0000-4000-8000-000000000005';
  v_prof_admin_a uuid := 'c3000000-0000-4000-8000-000000000001';
  v_prof_pastor_a uuid := 'c3000000-0000-4000-8000-000000000002';
  v_prof_member_a uuid := 'c3000000-0000-4000-8000-000000000003';
  v_prof_member_a2 uuid := 'c3000000-0000-4000-8000-000000000004';
  v_prof_pastor_b uuid := 'c3000000-0000-4000-8000-000000000005';
  v_event_a uuid := 'c4000000-0000-4000-8000-000000000001';
  v_event_b uuid := 'c4000000-0000-4000-8000-000000000002';
  v_event_cancelled uuid := 'c4000000-0000-4000-8000-000000000003';
  v_stream_standalone uuid := 'c5000000-0000-4000-8000-000000000001';
  v_stream_linked uuid := 'c5000000-0000-4000-8000-000000000002';
  v_cred_id uuid := 'c6000000-0000-4000-8000-000000000001';
  v_cred_rotated_id uuid := 'c6000000-0000-4000-8000-000000000002';
  v_dest_id uuid := 'c7000000-0000-4000-8000-000000000001';
  v_join_req_id uuid := 'c8000000-0000-4000-8000-000000000001';
  v_join_req_2_id uuid := 'c8000000-0000-4000-8000-000000000002';
  v_prayer_priv_id uuid := 'c9000000-0000-4000-8000-000000000001';
  v_prayer_shared_id uuid := 'c9000000-0000-4000-8000-000000000002';
  v_table text;
  v_count integer;
BEGIN
  -- 1. Verify RLS is enabled and direct DML is denied on protected streaming tables.
  FOREACH v_table IN ARRAY ARRAY[
    'public.streams',
    'public.stream_destinations',
    'public.stream_join_requests',
    'public.stream_prayer_requests',
    'private.stream_credentials'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_class c
      WHERE c.oid = to_regclass(v_table) AND c.relrowsecurity
    ) THEN
      RAISE EXCEPTION 'RLS must be enabled on %', v_table;
    END IF;

    IF has_table_privilege('authenticated', v_table, 'INSERT')
       OR has_table_privilege('authenticated', v_table, 'UPDATE')
       OR has_table_privilege('authenticated', v_table, 'DELETE')
       OR has_table_privilege('anon', v_table, 'INSERT')
       OR has_table_privilege('anon', v_table, 'UPDATE')
       OR has_table_privilege('anon', v_table, 'DELETE') THEN
      RAISE EXCEPTION 'Protected table % must not expose direct client DML privileges.', v_table;
    END IF;
  END LOOP;

  IF has_table_privilege('authenticated', 'private.stream_credentials', 'SELECT')
     OR has_table_privilege('anon', 'private.stream_credentials', 'SELECT')
     OR has_table_privilege('anon', 'public.stream_destinations', 'SELECT')
     OR has_table_privilege('anon', 'public.stream_join_requests', 'SELECT')
     OR has_table_privilege('anon', 'public.stream_prayer_requests', 'SELECT') THEN
    RAISE EXCEPTION 'Sensitive streaming tables must not grant direct SELECT to untrusted roles.';
  END IF;

  -- 2. Verify least-privilege RBAC seeding.
  IF NOT EXISTS (
    SELECT 1 FROM public.roles r
    JOIN public.role_permissions rp ON rp.role_id = r.id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE r.name = 'admin' AND p.key = 'manage_stream_destinations'
  ) OR EXISTS (
    SELECT 1 FROM public.roles r
    JOIN public.role_permissions rp ON rp.role_id = r.id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE r.name = 'pastor' AND p.key = 'manage_stream_destinations'
  ) THEN
    RAISE EXCEPTION 'manage_stream_destinations role seeding did not match least-privilege rules.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.roles r
    JOIN public.role_permissions rp ON rp.role_id = r.id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE r.name = 'pastor' AND p.key = 'view_private_prayer_requests'
  ) OR EXISTS (
    SELECT 1 FROM public.roles r
    JOIN public.role_permissions rp ON rp.role_id = r.id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE r.name = 'admin' AND p.key = 'view_private_prayer_requests'
  ) THEN
    RAISE EXCEPTION 'view_private_prayer_requests should be seeded to pastor/super_admin, not technical admin.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.roles r
    JOIN public.role_permissions rp ON rp.role_id = r.id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE r.name = 'pastor' AND p.key = 'approve_stream_stage'
  ) OR EXISTS (
    SELECT 1 FROM public.roles r
    JOIN public.role_permissions rp ON rp.role_id = r.id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE r.name = 'member' AND p.key = 'approve_stream_stage'
  ) THEN
    RAISE EXCEPTION 'approve_stream_stage seeding did not match expected role matrix.';
  END IF;

  -- 3. Seed isolated branch, user, profile, and event fixtures.
  INSERT INTO public.church_branches (id, name, code, country, is_main_branch) VALUES
    (v_branch_a, 'Stream Test Branch A', 'STR-A', 'Sierra Leone', false),
    (v_branch_b, 'Stream Test Branch B', 'STR-B', 'Sierra Leone', false);

  INSERT INTO auth.users (id, email) VALUES
    (v_user_admin_a, 'stream-admin-a@example.invalid'),
    (v_user_pastor_a, 'stream-pastor-a@example.invalid'),
    (v_user_member_a, 'stream-member-a@example.invalid'),
    (v_user_member_a2, 'stream-member-a2@example.invalid'),
    (v_user_pastor_b, 'stream-pastor-b@example.invalid');

  INSERT INTO public.profiles (
    id, auth_user_id, branch_id, first_name, last_name, portal_access_status, record_status, membership_status
  ) VALUES
    (v_prof_admin_a, v_user_admin_a, v_branch_a, 'Stream', 'AdminA', 'active', 'active', 'active'),
    (v_prof_pastor_a, v_user_pastor_a, v_branch_a, 'Stream', 'PastorA', 'active', 'active', 'active'),
    (v_prof_member_a, v_user_member_a, v_branch_a, 'Stream', 'MemberA', 'active', 'active', 'active'),
    (v_prof_member_a2, v_user_member_a2, v_branch_a, 'Stream', 'MemberA2', 'active', 'active', 'active'),
    (v_prof_pastor_b, v_user_pastor_b, v_branch_b, 'Stream', 'PastorB', 'active', 'active', 'active');

  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  SELECT v_prof_admin_a, r.id, 'branch', v_branch_a, true FROM public.roles r WHERE r.name = 'admin';
  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  SELECT v_prof_pastor_a, r.id, 'branch', v_branch_a, true FROM public.roles r WHERE r.name = 'pastor';
  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  SELECT v_prof_member_a, r.id, 'branch', v_branch_a, true FROM public.roles r WHERE r.name = 'member';
  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  SELECT v_prof_member_a2, r.id, 'branch', v_branch_a, true FROM public.roles r WHERE r.name = 'member';
  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  SELECT v_prof_pastor_b, r.id, 'branch', v_branch_b, true FROM public.roles r WHERE r.name = 'pastor';

  INSERT INTO public.events (id, branch_id, title, start_time, end_time, status, created_by_profile_id) VALUES
    (v_event_a, v_branch_a, 'Branch A Sunday Service', '2026-12-06 09:00:00+00', '2026-12-06 11:30:00+00', 'upcoming', v_prof_admin_a),
    (v_event_b, v_branch_b, 'Branch B Sunday Service', '2026-12-06 09:00:00+00', '2026-12-06 11:30:00+00', 'upcoming', v_prof_pastor_b),
    (v_event_cancelled, v_branch_a, 'Cancelled Event', '2026-12-07 09:00:00+00', '2026-12-07 11:30:00+00', 'cancelled', v_prof_admin_a);

  -- 4. Verify standalone streams remain supported & stage_enabled defaults to false.
  INSERT INTO public.streams (
    id, branch_id, title, platform, visibility, status, broadcast_mode, created_by_profile_id
  ) VALUES (
    v_stream_standalone, v_branch_a, 'Standalone Prayer Night', 'youtube', 'members_only', 'scheduled', 'external_embed', v_prof_admin_a
  );

  IF EXISTS (
    SELECT 1 FROM public.streams WHERE id = v_stream_standalone AND (stage_enabled <> false OR event_id IS NOT NULL)
  ) THEN
    RAISE EXCEPTION 'Standalone stream defaults were violated.';
  END IF;

  -- Cross-branch event link must fail.
  BEGIN
    INSERT INTO public.streams (
      branch_id, title, platform, visibility, status, event_id, event_occurrence_date, created_by_profile_id
    ) VALUES (
      v_branch_a, 'Invalid Cross-Branch Stream', 'youtube', 'members_only', 'scheduled', v_event_b, '2026-12-06', v_prof_admin_a
    );
    RAISE EXCEPTION 'Cross-branch event linkage was unexpectedly permitted.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  -- Cancelled event link must fail.
  BEGIN
    INSERT INTO public.streams (
      branch_id, title, platform, visibility, status, event_id, event_occurrence_date, created_by_profile_id
    ) VALUES (
      v_branch_a, 'Invalid Cancelled Event Stream', 'youtube', 'members_only', 'scheduled', v_event_cancelled, '2026-12-07', v_prof_admin_a
    );
    RAISE EXCEPTION 'Cancelled event linkage was unexpectedly permitted.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  -- Pre-start occurrence date must fail.
  BEGIN
    INSERT INTO public.streams (
      branch_id, title, platform, visibility, status, event_id, event_occurrence_date, created_by_profile_id
    ) VALUES (
      v_branch_a, 'Invalid Past Occurrence Stream', 'youtube', 'members_only', 'scheduled', v_event_a, '2026-11-01', v_prof_admin_a
    );
    RAISE EXCEPTION 'Pre-event occurrence date was unexpectedly permitted.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  -- Valid same-branch event-linked live stream with stage enabled.
  INSERT INTO public.streams (
    id, branch_id, title, platform, visibility, status, broadcast_mode,
    event_id, event_occurrence_date, livekit_room_name, stage_enabled, created_by_profile_id
  ) VALUES (
    v_stream_linked, v_branch_a, 'Branch A Live Worship', 'youtube', 'members_only', 'live', 'in_app_studio',
    v_event_a, '2026-12-06', 'room_branch_a_' || replace(v_stream_linked::text, '-', ''), true, v_prof_admin_a
  );

  -- 5. Verify credential reference storage, rotation, and destinations + audit logging.
  INSERT INTO private.stream_credentials (
    id, stream_id, provider, secret_reference, credential_backend, masked_hint,
    public_metadata, status, created_by_profile_id
  ) VALUES (
    v_cred_id, v_stream_linked, 'youtube', 'edge_secret:YOUTUBE_STREAM_KEY_MAIN', 'edge_secret', '••••9f3a',
    '{"ingest_protocol":"rtmps"}'::jsonb, 'active', v_prof_admin_a
  );

  INSERT INTO public.stream_destinations (
    id, stream_id, provider, destination_name, playback_url, ingest_endpoint,
    credential_id, masked_key_hint, status, is_primary, created_by_profile_id
  ) VALUES (
    v_dest_id, v_stream_linked, 'youtube', 'Primary YouTube Live', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'rtmps://a.rtmps.youtube.com/live2', v_cred_id, '••••9f3a', 'ready', true, v_prof_admin_a
  );

  -- Rotate credential cleanly.
  UPDATE private.stream_credentials
  SET status = 'revoked', revoked_at = now()
  WHERE id = v_cred_id;

  INSERT INTO private.stream_credentials (
    id, stream_id, provider, secret_reference, credential_backend, masked_hint,
    rotated_from_credential_id, status, created_by_profile_id
  ) VALUES (
    v_cred_rotated_id, v_stream_linked, 'youtube', 'edge_secret:YOUTUBE_STREAM_KEY_ROTATED', 'edge_secret', '••••4c12',
    v_cred_id, 'active', v_prof_admin_a
  );

  -- Verify audit log did not leak secret_reference.
  IF EXISTS (
    SELECT 1 FROM public.audit_logs
    WHERE entity_type = 'stream_credential'
      AND (details ? 'secret_reference' OR details::text LIKE '%YOUTUBE_STREAM_KEY%')
  ) THEN
    RAISE EXCEPTION 'Credential audit log must never expose secret_reference.';
  END IF;

  -- 6. Verify Raise-Hand partial unique index & lifecycle rules.
  INSERT INTO public.stream_join_requests (id, stream_id, profile_id, request_type, note)
  VALUES (v_join_req_id, v_stream_linked, v_prof_member_a, 'audio_video', 'Testimony ready');

  -- Duplicate active request for same stream/member must fail.
  BEGIN
    INSERT INTO public.stream_join_requests (stream_id, profile_id, request_type)
    VALUES (v_stream_linked, v_prof_member_a, 'audio');
    RAISE EXCEPTION 'Duplicate active Raise-Hand request was unexpectedly permitted.';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- Approval without expiry must fail DB check constraint.
  BEGIN
    UPDATE public.stream_join_requests
    SET status = 'approved', reviewed_by_profile_id = v_prof_pastor_a, reviewed_at = now(), expires_at = NULL
    WHERE id = v_join_req_id;
    RAISE EXCEPTION 'Stage approval without expiration was unexpectedly permitted.';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  -- Valid approval -> on_stage -> removed, then re-request allowed!
  UPDATE public.stream_join_requests
  SET status = 'approved',
      reviewed_by_profile_id = v_prof_pastor_a,
      reviewed_at = now(),
      expires_at = now() + interval '15 minutes'
  WHERE id = v_join_req_id;

  UPDATE public.stream_join_requests
  SET status = 'on_stage'
  WHERE id = v_join_req_id;

  UPDATE public.stream_join_requests
  SET status = 'removed', stage_left_at = now()
  WHERE id = v_join_req_id;

  -- Cannot resurrect terminal row.
  BEGIN
    UPDATE public.stream_join_requests
    SET status = 'approved'
    WHERE id = v_join_req_id;
    RAISE EXCEPTION 'Terminal stage request was unexpectedly reopened.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  -- Member may submit a new request after removal.
  INSERT INTO public.stream_join_requests (id, stream_id, profile_id, request_type)
  VALUES (v_join_req_2_id, v_stream_linked, v_prof_member_a, 'audio');

  -- 7. Seed Prayer Requests (private vs shared).
  INSERT INTO public.stream_prayer_requests (id, stream_id, profile_id, request_text, privacy_level)
  VALUES
    (v_prayer_priv_id, v_stream_linked, v_prof_member_a, 'Private family healing prayer', 'private'),
    (v_prayer_shared_id, v_stream_linked, v_prof_member_a, 'Shared church thanksgiving prayer', 'shared');

  -- 8. Verify governance audit logs recorded all key operations.
  SELECT count(*) INTO v_count
  FROM public.audit_logs
  WHERE action IN (
    'stream.created',
    'stream.destination.created',
    'stream.credential.created',
    'stream.credential.revoked',
    'stream.credential.rotated',
    'stream.stage.requested',
    'stream.stage.approved',
    'stream.stage.joined',
    'stream.stage.removed'
  );
  IF v_count < 9 THEN
    RAISE EXCEPTION 'Expected at least 9 governance audit events for Task 2 lifecycle, found %', v_count;
  END IF;
END;
$preflight_and_checks$;

-- 9. Verify Prayer Request & Destination RLS under real authenticated roles.
SET LOCAL ROLE authenticated;

-- Another member in same branch sees shared prayer request, NEVER private.
SELECT set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000004', true);
DO $rls_peer_member$
DECLARE
  v_priv_visible integer;
  v_shared_visible integer;
  v_dest_visible integer;
BEGIN
  SELECT count(*) INTO v_priv_visible
  FROM public.stream_prayer_requests
  WHERE id = 'c9000000-0000-4000-8000-000000000001';

  SELECT count(*) INTO v_shared_visible
  FROM public.stream_prayer_requests
  WHERE id = 'c9000000-0000-4000-8000-000000000002';

  SELECT count(*) INTO v_dest_visible
  FROM public.stream_destinations
  WHERE id = 'c7000000-0000-4000-8000-000000000001';

  IF v_priv_visible <> 0 THEN
    RAISE EXCEPTION 'Peer member unexpectedly read a private prayer request.';
  END IF;
  IF v_shared_visible <> 1 THEN
    RAISE EXCEPTION 'Peer member in stream branch should read shared prayer request.';
  END IF;
  IF v_dest_visible <> 0 THEN
    RAISE EXCEPTION 'Regular member unexpectedly read stream destination configuration.';
  END IF;
END;
$rls_peer_member$;

-- Branch Admin (manage_stream_destinations, NO view_private_prayer_requests) sees destination, NOT private prayer.
SELECT set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000001', true);
DO $rls_admin_a$
DECLARE
  v_priv_visible integer;
  v_dest_visible integer;
BEGIN
  SELECT count(*) INTO v_priv_visible
  FROM public.stream_prayer_requests
  WHERE id = 'c9000000-0000-4000-8000-000000000001';

  SELECT count(*) INTO v_dest_visible
  FROM public.stream_destinations
  WHERE id = 'c7000000-0000-4000-8000-000000000001';

  IF v_priv_visible <> 0 THEN
    RAISE EXCEPTION 'Technical admin without view_private_prayer_requests unexpectedly read private prayer request.';
  END IF;
  IF v_dest_visible <> 1 THEN
    RAISE EXCEPTION 'Branch admin should read stream destination metadata.';
  END IF;
END;
$rls_admin_a$;

-- Branch A Pastor (view_private_prayer_requests) sees Branch A private prayer.
SELECT set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000002', true);
DO $rls_pastor_a$
DECLARE
  v_priv_visible integer;
BEGIN
  SELECT count(*) INTO v_priv_visible
  FROM public.stream_prayer_requests
  WHERE id = 'c9000000-0000-4000-8000-000000000001';
  IF v_priv_visible <> 1 THEN
    RAISE EXCEPTION 'Authorized branch pastor could not read private prayer request.';
  END IF;
END;
$rls_pastor_a$;

-- Branch B Pastor (different branch) must NOT see Branch A private prayer.
SELECT set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000005', true);
DO $rls_pastor_b$
DECLARE
  v_priv_visible integer;
BEGIN
  SELECT count(*) INTO v_priv_visible
  FROM public.stream_prayer_requests
  WHERE id = 'c9000000-0000-4000-8000-000000000001';
  IF v_priv_visible <> 0 THEN
    RAISE EXCEPTION 'Cross-branch pastor unexpectedly read Branch A private prayer request.';
  END IF;
END;
$rls_pastor_b$;

-- Verify authenticated member cannot self-approve stage requests or query private.stream_credentials.
SELECT set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000003', true);
DO $member_negative_checks$
DECLARE
  v_msg public.stream_chat_messages;
  v_reacted public.stream_chat_messages;
  v_edited public.stream_chat_messages;
BEGIN
  BEGIN
    PERFORM 1 FROM private.stream_credentials LIMIT 1;
    RAISE EXCEPTION 'Authenticated member unexpectedly queried private.stream_credentials.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    UPDATE public.stream_join_requests
    SET status = 'approved'
    WHERE id = 'c8000000-0000-4000-8000-000000000002';
    RAISE EXCEPTION 'Authenticated member unexpectedly updated Raise-Hand status directly.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Verify existing interactive live chat continues functioning cleanly.
  v_msg := public.send_stream_chat_message(
    'c5000000-0000-4000-8000-000000000002',
    'Amen! Existing chat regression check.',
    NULL,
    '[]'::jsonb
  );
  IF v_msg.id IS NULL OR v_msg.status <> 'visible' THEN
    RAISE EXCEPTION 'Existing send_stream_chat_message regression failed.';
  END IF;

  v_reacted := public.toggle_stream_chat_reaction(v_msg.id, '🙏');
  IF NOT (v_reacted.reactions ? '🙏') THEN
    RAISE EXCEPTION 'Existing toggle_stream_chat_reaction regression failed.';
  END IF;

  v_edited := public.edit_stream_chat_message(v_msg.id, 'Amen! Updated chat message.', NULL);
  IF v_edited.edited_at IS NULL THEN
    RAISE EXCEPTION 'Existing edit_stream_chat_message regression failed.';
  END IF;
END;
$member_negative_checks$;

-- Verify existing stream lifecycle RPCs work for Branch A Admin and write audit entries.
SELECT set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000001', true);
DO $admin_stream_regression$
DECLARE
  v_saved public.streams;
  v_live public.streams;
BEGIN
  v_saved := public.save_church_stream(
    NULL,
    'c1000000-0000-4000-8000-000000000001',
    'Option 1 Regression Broadcast',
    'Preserving existing broadcast flow',
    'youtube',
    'members_only',
    'scheduled',
    'external_embed',
    'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0',
    NULL,
    now() + interval '1 hour'
  );
  IF v_saved.id IS NULL OR v_saved.stage_enabled <> false THEN
    RAISE EXCEPTION 'Existing save_church_stream regression failed.';
  END IF;

  v_live := public.set_church_stream_status(v_saved.id, 'live');
  IF v_live.status <> 'live' THEN
    RAISE EXCEPTION 'Existing set_church_stream_status regression failed.';
  END IF;
END;
$admin_stream_regression$;

-- Verify anon cannot read private.stream_credentials or prayer/stage/destination tables.
RESET ROLE;
SET LOCAL ROLE anon;
DO $anon_negative_checks$
BEGIN
  BEGIN
    PERFORM 1 FROM private.stream_credentials LIMIT 1;
    RAISE EXCEPTION 'Anon unexpectedly accessed private.stream_credentials.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM 1 FROM public.stream_prayer_requests LIMIT 1;
    RAISE EXCEPTION 'Anon unexpectedly accessed public.stream_prayer_requests.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM 1 FROM public.stream_join_requests LIMIT 1;
    RAISE EXCEPTION 'Anon unexpectedly accessed public.stream_join_requests.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM 1 FROM public.stream_destinations LIMIT 1;
    RAISE EXCEPTION 'Anon unexpectedly accessed public.stream_destinations.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$anon_negative_checks$;

ROLLBACK;
