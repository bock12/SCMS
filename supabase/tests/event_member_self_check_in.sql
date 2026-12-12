-- CORE-EVT-001 member self-check-in API security and lifecycle regression.
BEGIN;
SELECT set_config('scms.evt_self_auth_id', 'a9010000-0000-4000-8000-000000000001', true);
SELECT set_config('scms.evt_self_profile_id', 'a9010000-0000-4000-8000-000000000002', true);
SELECT set_config('scms.evt_self_branch_id', (
  SELECT branch_id::text FROM public.profiles
  WHERE id='a9010000-0000-4000-8000-000000000002'
), true);

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id=current_setting('scms.evt_self_profile_id')::uuid
      AND auth_user_id=current_setting('scms.evt_self_auth_id')::uuid
      AND portal_access_status='active'
      AND record_status='active'
      AND membership_status='active'
  ) OR NULLIF(current_setting('scms.evt_self_branch_id', true), '') IS NULL THEN
    RAISE EXCEPTION 'Self-check-in fixture must be an active linked member in a branch.';
  END IF;
END;
$preflight$;

DO $challenge_storage_security$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='private'
      AND table_name='event_check_in_challenges'
      AND column_name='token_hash'
      AND data_type='bytea'
      AND is_nullable='NO'
  ) OR EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='private'
      AND table_name='event_check_in_challenges'
      AND column_name='token'
  ) THEN
    RAISE EXCEPTION 'Venue challenge storage must retain only a non-null digest, never the raw token.';
  END IF;
  IF has_table_privilege('authenticated', 'private.event_check_in_challenges', 'SELECT')
    OR has_table_privilege('anon', 'private.event_check_in_challenges', 'SELECT') THEN
    RAISE EXCEPTION 'Browser roles must not read stored QR challenge digests.';
  END IF;
END;
$challenge_storage_security$;

-- Give the fixture branch a known venue and a deliberately small database radius.
UPDATE public.church_branches
SET latitude = 8.484000, longitude = -13.234000, geofence_radius_meters = 100
WHERE id = current_setting('scms.evt_self_branch_id')::uuid;

INSERT INTO public.events (
  branch_id, title, start_time, end_time, status, max_attendees, created_by_profile_id
) VALUES (
  current_setting('scms.evt_self_branch_id')::uuid,
  'CORE-EVT-001 Self Check-In ' || gen_random_uuid()::text,
  now() + interval '1 day', now() + interval '1 day 2 hours',
  'upcoming', 1, current_setting('scms.evt_self_profile_id')::uuid
);
SELECT set_config('scms.evt_self_event_id', (
  SELECT id::text FROM public.events
  WHERE title LIKE 'CORE-EVT-001 Self Check-In %'
  ORDER BY created_at DESC LIMIT 1
), true);

INSERT INTO public.events (
  branch_id, title, start_time, end_time, status, max_attendees, created_by_profile_id
) VALUES (
  current_setting('scms.evt_self_branch_id')::uuid,
  'CORE-EVT-001 Capacity Check ' || gen_random_uuid()::text,
  now() + interval '1 day', now() + interval '1 day 2 hours',
  'upcoming', 1, current_setting('scms.evt_self_profile_id')::uuid
);
SELECT set_config('scms.evt_self_full_event_id', (
  SELECT id::text FROM public.events
  WHERE title LIKE 'CORE-EVT-001 Capacity Check %'
  ORDER BY created_at DESC LIMIT 1
), true);

INSERT INTO public.event_registrations (
  event_id, member_name, email, registered_by_profile_id, status
) VALUES (
  current_setting('scms.evt_self_full_event_id')::uuid,
  'Existing Capacity Holder', 'capacity-holder@example.invalid',
  current_setting('scms.evt_self_profile_id')::uuid, 'confirmed'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('scms.evt_self_auth_id'), true);

DO $self_check_in$
DECLARE
  v_registration public.event_registrations;
  v_again public.event_registrations;
  v_session_id uuid;
  v_attendance_count integer;
  v_registered_count integer;
  v_challenge jsonb;
  v_rotated_challenge jsonb;
  v_challenge_token text;
BEGIN
  PERFORM public.set_branch_geofence_radius(
    current_setting('scms.evt_self_branch_id')::uuid, 100
  );
  IF NOT EXISTS (
    SELECT 1 FROM public.church_branches
    WHERE id = current_setting('scms.evt_self_branch_id')::uuid
      AND geofence_radius_meters = 100
  ) THEN
    RAISE EXCEPTION 'Database-backed branch geofence radius was not persisted.';
  END IF;

  v_challenge := public.create_event_check_in_challenge(
    current_setting('scms.evt_self_event_id')::uuid,
    (now() + interval '1 day')::date
  );
  v_challenge_token := v_challenge->>'token';
  IF v_challenge_token IS NULL OR length(v_challenge_token) <> 64
    OR (v_challenge->>'expires_at')::timestamptz <= now()
  THEN
    RAISE EXCEPTION 'The staff QR challenge did not return a valid short-lived token.';
  END IF;

  v_rotated_challenge := public.create_event_check_in_challenge(
    current_setting('scms.evt_self_event_id')::uuid,
    (now() + interval '1 day')::date
  );
  IF v_rotated_challenge->>'token' = v_challenge_token THEN
    RAISE EXCEPTION 'Rotating QR challenge did not produce a fresh token.';
  END IF;

  BEGIN
    PERFORM public.self_check_in_event(
      current_setting('scms.evt_self_event_id')::uuid,
      (now() + interval '1 day')::date, 8.484, -13.234, 5, v_challenge_token
    );
    RAISE EXCEPTION 'A replaced QR challenge unexpectedly authorized check-in.';
  EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
  END;
  v_challenge_token := v_rotated_challenge->>'token';

  BEGIN
    PERFORM public.set_branch_geofence_radius(
      current_setting('scms.evt_self_branch_id')::uuid, 49
    );
    RAISE EXCEPTION 'Out-of-range geofence radius unexpectedly succeeded.';
  EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
  END;

  BEGIN
    PERFORM public.self_check_in_event(
      current_setting('scms.evt_self_event_id')::uuid,
      (now() + interval '1 day')::date, NULL, NULL, NULL, v_challenge_token
    );
    RAISE EXCEPTION 'Self check-in unexpectedly accepted missing coordinates.';
  EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
  END;

  BEGIN
    PERFORM public.self_check_in_event(
      current_setting('scms.evt_self_event_id')::uuid,
      (now() + interval '1 day')::date, 8.494, -13.234, 5, v_challenge_token
    );
    RAISE EXCEPTION 'Self check-in unexpectedly accepted a location outside the geofence.';
  EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
  END;

  BEGIN
    PERFORM public.self_check_in_event(
      current_setting('scms.evt_self_event_id')::uuid,
      (now() + interval '1 day')::date, 8.484, -13.234, 101, v_challenge_token
    );
    RAISE EXCEPTION 'Self check-in unexpectedly accepted poor GPS accuracy.';
  EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
  END;

  v_registration := public.self_check_in_event(
    current_setting('scms.evt_self_event_id')::uuid,
    (now() + interval '1 day')::date, 8.484, -13.234, 5, v_challenge_token
  );
  IF v_registration.member_id <> current_setting('scms.evt_self_profile_id')::uuid
    OR v_registration.status <> 'checked_in' THEN
    RAISE EXCEPTION 'Self check-in did not bind registration to the authenticated member.';
  END IF;

  v_again := public.self_check_in_event(
    current_setting('scms.evt_self_event_id')::uuid,
    (now() + interval '1 day')::date, 8.484, -13.234, 5, v_challenge_token
  );
  IF v_again.id <> v_registration.id THEN
    RAISE EXCEPTION 'Repeated self check-in must be idempotent.';
  END IF;

  SELECT id INTO v_session_id FROM public.attendance_sessions
  WHERE event_id=current_setting('scms.evt_self_event_id')::uuid;
  SELECT count(*)::integer INTO v_attendance_count
  FROM public.attendance_records
  WHERE session_id=v_session_id
    AND member_id=current_setting('scms.evt_self_profile_id')::uuid
    AND attendance_status='present';
  IF v_session_id IS NULL OR v_attendance_count <> 1 THEN
    RAISE EXCEPTION 'Self check-in did not create exactly one present attendance record.';
  END IF;

  SELECT registered_count INTO v_registered_count FROM public.events
  WHERE id=current_setting('scms.evt_self_event_id')::uuid;
  IF v_registered_count <> 1 THEN
    RAISE EXCEPTION 'Registration-count trigger did not count the self check-in.';
  END IF;

  v_rotated_challenge := public.create_event_check_in_challenge(
    current_setting('scms.evt_self_full_event_id')::uuid,
    (now() + interval '1 day')::date
  );
  v_challenge_token := v_rotated_challenge->>'token';

  BEGIN
    PERFORM public.self_check_in_event(
      current_setting('scms.evt_self_full_event_id')::uuid,
      (now() + interval '1 day')::date, 8.484, -13.234, 5, v_challenge_token
    );
    RAISE EXCEPTION 'Self check-in was accepted after event capacity was reached.';
  EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
  END;
END;
$self_check_in$;

DO $api_security$
BEGIN
  IF NOT has_function_privilege('authenticated', 'public.set_branch_geofence_radius(uuid,integer)', 'EXECUTE')
    OR has_function_privilege('anon', 'public.set_branch_geofence_radius(uuid,integer)', 'EXECUTE')
    OR has_function_privilege('service_role', 'public.set_branch_geofence_radius(uuid,integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Branch geofence configuration RPC grants are not least-privilege.';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.create_event_check_in_challenge(uuid,date)', 'EXECUTE')
    OR has_function_privilege('anon', 'public.create_event_check_in_challenge(uuid,date)', 'EXECUTE')
    OR has_function_privilege('service_role', 'public.create_event_check_in_challenge(uuid,date)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Event QR challenge creation grants are not least-privilege.';
  END IF;
  IF has_function_privilege('authenticated', 'private.self_check_in_event_with_geofence(uuid,date,double precision,double precision,double precision)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'private.self_check_in_event(uuid,date)', 'EXECUTE') THEN
    RAISE EXCEPTION 'A private check-in implementation remains directly callable by browser roles.';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.self_check_in_event(uuid,date,double precision,double precision,double precision,text)', 'EXECUTE')
    OR has_function_privilege('anon', 'public.self_check_in_event(uuid,date,double precision,double precision,double precision,text)', 'EXECUTE')
    OR has_function_privilege('service_role', 'public.self_check_in_event(uuid,date,double precision,double precision,double precision,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Self check-in RPC grants are not least-privilege.';
  END IF;
  IF to_regprocedure('public.self_check_in_event(uuid,date)') IS NOT NULL
    OR has_function_privilege('authenticated', 'private.self_check_in_event(uuid,date)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Legacy two-argument check-in entry point remains callable and bypasses geofence validation.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.oid='private.self_check_in_event_with_challenge(uuid,date,double precision,double precision,double precision,text)'::regprocedure
      AND p.prosecdef
      AND EXISTS (SELECT 1 FROM unnest(p.proconfig) s WHERE s='search_path=""')
  ) THEN
    RAISE EXCEPTION 'Private self-check-in function must be SECURITY DEFINER with an empty search_path.';
  END IF;
END;
$api_security$;
ROLLBACK;
