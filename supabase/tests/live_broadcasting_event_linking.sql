-- Phase 1 / Task 3 regression verification for linking broadcasts to Events & Programs:
-- verifies save_church_stream 15-arg RPC hardening, valid same-branch and church-wide
-- event linkage, branch mismatch rejection, cancelled event rejection, occurrence date
-- checks, standalone preservation, unlinking back to standalone, and 11/13-arg compat.

BEGIN;

DO $event_linking_checks$
DECLARE
  v_branch_a uuid := 'd1000000-0000-4000-8000-000000000001';
  v_branch_b uuid := 'd1000000-0000-4000-8000-000000000002';
  v_user_super uuid := 'd2000000-0000-4000-8000-000000000001';
  v_user_admin_a uuid := 'd2000000-0000-4000-8000-000000000002';
  v_prof_super uuid := 'd3000000-0000-4000-8000-000000000001';
  v_prof_admin_a uuid := 'd3000000-0000-4000-8000-000000000002';
  v_event_a uuid := 'd4000000-0000-4000-8000-000000000001';
  v_event_b uuid := 'd4000000-0000-4000-8000-000000000002';
  v_event_cancelled uuid := 'd4000000-0000-4000-8000-000000000003';
  v_event_church uuid := 'd4000000-0000-4000-8000-000000000004';
  v_sig text := 'public.save_church_stream(uuid, uuid, text, text, text, text, text, text, text, text, timestamp with time zone, uuid, date, boolean, boolean)';
  v_old_11_sig text := 'public.save_church_stream(uuid, uuid, text, text, text, text, text, text, text, text, timestamp with time zone)';
  v_old_13_sig text := 'public.save_church_stream(uuid, uuid, text, text, text, text, text, text, text, text, timestamp with time zone, uuid, date)';
  v_stream public.streams;
BEGIN
  -- 1. Verify legacy 11- and 13-arg overloads were replaced cleanly and 15-arg RPC is properly hardened.
  IF to_regprocedure(v_old_11_sig) IS NOT NULL OR to_regprocedure(v_old_13_sig) IS NOT NULL THEN
    RAISE EXCEPTION 'Legacy 11- or 13-argument save_church_stream overload must be dropped to avoid PostgREST ambiguity.';
  END IF;

  IF to_regprocedure(v_sig) IS NULL THEN
    RAISE EXCEPTION 'Updated 15-argument save_church_stream function is missing.';
  END IF;

  IF NOT has_function_privilege('authenticated', v_sig, 'EXECUTE')
     OR has_function_privilege('anon', v_sig, 'EXECUTE')
     OR has_function_privilege('service_role', v_sig, 'EXECUTE') THEN
    RAISE EXCEPTION 'save_church_stream execute grants did not match least-privilege requirements.';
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
    RAISE EXCEPTION 'save_church_stream must be SECURITY DEFINER with empty search_path.';
  END IF;

  -- 2. Seed isolated branch, actor, and event fixtures.
  INSERT INTO public.church_branches (id, name, code, country, is_main_branch) VALUES
    (v_branch_a, 'Event Link Branch A', 'EVL-A', 'Sierra Leone', false),
    (v_branch_b, 'Event Link Branch B', 'EVL-B', 'Sierra Leone', false);

  INSERT INTO auth.users (id, email) VALUES
    (v_user_super, 'eventlink-super@example.invalid'),
    (v_user_admin_a, 'eventlink-admin-a@example.invalid');

  INSERT INTO public.profiles (
    id, auth_user_id, branch_id, first_name, last_name, portal_access_status, record_status, membership_status
  ) VALUES
    (v_prof_super, v_user_super, v_branch_a, 'Super', 'Broadcaster', 'active', 'active', 'active'),
    (v_prof_admin_a, v_user_admin_a, v_branch_a, 'BranchA', 'Admin', 'active', 'active', 'active');

  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  SELECT v_prof_super, r.id, 'church', NULL, true FROM public.roles r WHERE r.name = 'super_admin';
  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  SELECT v_prof_admin_a, r.id, 'branch', v_branch_a, true FROM public.roles r WHERE r.name = 'admin';

  INSERT INTO public.events (id, branch_id, title, start_time, end_time, status, created_by_profile_id) VALUES
    (v_event_a, v_branch_a, 'Branch A Weekly Worship', '2026-12-06 09:00:00+00', '2026-12-06 11:30:00+00', 'upcoming', v_prof_admin_a),
    (v_event_b, v_branch_b, 'Branch B Weekly Worship', '2026-12-06 09:00:00+00', '2026-12-06 11:30:00+00', 'upcoming', v_prof_super),
    (v_event_cancelled, v_branch_a, 'Cancelled Branch A Service', '2026-12-07 09:00:00+00', '2026-12-07 11:30:00+00', 'cancelled', v_prof_admin_a),
    (v_event_church, NULL, 'National Convocation Service', '2026-12-10 09:00:00+00', '2026-12-10 12:00:00+00', 'upcoming', v_prof_super);
END;
$event_linking_checks$;

-- Switch to Branch A Admin
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'd2000000-0000-4000-8000-000000000002', true);

DO $branch_admin_event_link_tests$
DECLARE
  v_branch_a uuid := 'd1000000-0000-4000-8000-000000000001';
  v_event_a uuid := 'd4000000-0000-4000-8000-000000000001';
  v_event_b uuid := 'd4000000-0000-4000-8000-000000000002';
  v_event_cancelled uuid := 'd4000000-0000-4000-8000-000000000003';
  v_event_church uuid := 'd4000000-0000-4000-8000-000000000004';
  v_standalone public.streams;
  v_compat public.streams;
  v_linked public.streams;
  v_unlinked public.streams;
BEGIN
  -- Standalone 13-arg creation succeeds.
  v_standalone := public.save_church_stream(
    NULL,
    v_branch_a,
    'Standalone Evening Prayer',
    'Special standalone prayer night',
    'youtube',
    'public',
    'scheduled',
    'external_embed',
    'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0',
    NULL,
    '2026-12-08 19:00:00+00',
    NULL,
    NULL
  );
  IF v_standalone.event_id IS NOT NULL OR v_standalone.event_occurrence_date IS NOT NULL THEN
    RAISE EXCEPTION 'Standalone broadcast unexpectedly populated event fields.';
  END IF;

  -- Legacy 11-arg positional compatibility succeeds.
  v_compat := public.save_church_stream(
    NULL,
    v_branch_a,
    '11-Arg Compatible Broadcast',
    'Backward compatibility verification',
    'youtube',
    'members_only',
    'scheduled',
    'external_embed',
    'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0',
    NULL,
    '2026-12-09 19:00:00+00'
  );
  IF v_compat.id IS NULL OR v_compat.event_id IS NOT NULL THEN
    RAISE EXCEPTION '11-argument save_church_stream compatibility failed.';
  END IF;

  -- Same-branch event link with occurrence date succeeds.
  v_linked := public.save_church_stream(
    NULL,
    v_branch_a,
    'Branch A Weekly Worship',
    'Linked to Branch A Sunday event',
    'youtube',
    'public',
    'scheduled',
    'external_embed',
    'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0',
    NULL,
    '2026-12-13 09:00:00+00',
    v_event_a,
    '2026-12-13'
  );
  IF v_linked.event_id <> v_event_a OR v_linked.event_occurrence_date <> DATE '2026-12-13' THEN
    RAISE EXCEPTION 'Valid event link was not persisted on stream row.';
  END IF;

  -- Branch mismatch (Branch A stream -> Branch B event) must fail.
  BEGIN
    PERFORM public.save_church_stream(
      NULL,
      v_branch_a,
      'Mismatched Branch Broadcast',
      '',
      'youtube',
      'public',
      'scheduled',
      'external_embed',
      '',
      NULL,
      '2026-12-06 09:00:00+00',
      v_event_b,
      '2026-12-06'
    );
    RAISE EXCEPTION 'Branch mismatch event link was unexpectedly accepted.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  -- Cancelled event linkage must fail.
  BEGIN
    PERFORM public.save_church_stream(
      NULL,
      v_branch_a,
      'Cancelled Event Broadcast',
      '',
      'youtube',
      'public',
      'scheduled',
      'external_embed',
      '',
      NULL,
      '2026-12-07 09:00:00+00',
      v_event_cancelled,
      '2026-12-07'
    );
    RAISE EXCEPTION 'Cancelled event link was unexpectedly accepted.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  -- Pre-start occurrence date must fail.
  BEGIN
    PERFORM public.save_church_stream(
      NULL,
      v_branch_a,
      'Pre-start Occurrence Broadcast',
      '',
      'youtube',
      'public',
      'scheduled',
      'external_embed',
      '',
      NULL,
      '2026-11-01 09:00:00+00',
      v_event_a,
      '2026-11-01'
    );
    RAISE EXCEPTION 'Pre-start occurrence date was unexpectedly accepted.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  -- Orphan occurrence date without event_id must fail.
  BEGIN
    PERFORM public.save_church_stream(
      NULL,
      v_branch_a,
      'Orphan Occurrence Date',
      '',
      'youtube',
      'public',
      'scheduled',
      'external_embed',
      '',
      NULL,
      '2026-12-06 09:00:00+00',
      NULL,
      '2026-12-06'
    );
    RAISE EXCEPTION 'Occurrence date without event_id was unexpectedly accepted.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  -- Unknown event_id must fail.
  BEGIN
    PERFORM public.save_church_stream(
      NULL,
      v_branch_a,
      'Unknown Event Broadcast',
      '',
      'youtube',
      'public',
      'scheduled',
      'external_embed',
      '',
      NULL,
      '2026-12-06 09:00:00+00',
      'd4000000-0000-4000-8000-999999999999',
      '2026-12-06'
    );
    RAISE EXCEPTION 'Missing event_id was unexpectedly accepted.';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;

  -- Branch admin cannot schedule church-wide broadcast for church-wide event.
  BEGIN
    PERFORM public.save_church_stream(
      NULL,
      NULL,
      'Unauthorized Church-Wide Broadcast',
      '',
      'youtube',
      'public',
      'scheduled',
      'external_embed',
      '',
      NULL,
      '2026-12-10 09:00:00+00',
      v_event_church,
      '2026-12-10'
    );
    RAISE EXCEPTION 'Branch-only admin unexpectedly scheduled a church-wide linked broadcast.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Unlinking a previously linked stream back to standalone succeeds.
  v_unlinked := public.save_church_stream(
    v_linked.id,
    v_branch_a,
    'Converted Back To Standalone',
    v_linked.description,
    'youtube',
    'public',
    'scheduled',
    'external_embed',
    v_linked.stream_url,
    NULL,
    v_linked.scheduled_start,
    NULL,
    NULL
  );
  IF v_unlinked.event_id IS NOT NULL OR v_unlinked.event_occurrence_date IS NOT NULL THEN
    RAISE EXCEPTION 'Clearing event link did not convert broadcast back to standalone.';
  END IF;
END;
$branch_admin_event_link_tests$;

-- Switch to Super Admin (church-wide scope tests)
SELECT set_config('request.jwt.claim.sub', 'd2000000-0000-4000-8000-000000000001', true);
DO $super_admin_event_link_tests$
DECLARE
  v_event_a uuid := 'd4000000-0000-4000-8000-000000000001';
  v_event_church uuid := 'd4000000-0000-4000-8000-000000000004';
  v_church_stream public.streams;
BEGIN
  -- Church-wide broadcast (NULL branch) links cleanly to church-wide event (NULL branch).
  v_church_stream := public.save_church_stream(
    NULL,
    NULL,
    'National Convocation Service',
    'Church-wide service',
    'youtube',
    'public',
    'scheduled',
    'external_embed',
    'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0',
    NULL,
    '2026-12-10 09:00:00+00',
    v_event_church,
    '2026-12-10'
  );
  IF v_church_stream.branch_id IS NOT NULL OR v_church_stream.event_id <> v_event_church THEN
    RAISE EXCEPTION 'Church-wide event linkage failed when branch_id is NULL.';
  END IF;

  -- Church-wide broadcast (NULL branch) cannot link a branch-specific event.
  BEGIN
    PERFORM public.save_church_stream(
      NULL,
      NULL,
      'Mismatched Church-Wide to Branch Event',
      '',
      'youtube',
      'public',
      'scheduled',
      'external_embed',
      '',
      NULL,
      '2026-12-06 09:00:00+00',
      v_event_a,
      '2026-12-06'
    );
    RAISE EXCEPTION 'Church-wide broadcast unexpectedly linked to a branch-scoped event.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
END;
$super_admin_event_link_tests$;

ROLLBACK;
