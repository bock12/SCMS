-- CORE-EVT-001 member self-check-in API security and lifecycle regression.
BEGIN;
SELECT set_config('scms.evt_self_auth_id', (
  SELECT p.auth_user_id::text
  FROM public.profiles p
  JOIN public.profile_role_assignments a ON a.profile_id=p.id AND a.is_active
  JOIN public.roles r ON r.id=a.role_id AND r.is_active
  JOIN public.role_permissions rp ON rp.role_id=r.id
  JOIN public.permissions perm ON perm.id=rp.permission_id AND perm.key='register_for_events'
  WHERE p.auth_user_id IS NOT NULL AND p.portal_access_status='active'
    AND p.record_status='active' AND p.membership_status='active'
    AND a.scope_type='church'
  ORDER BY CASE r.name WHEN 'super_admin' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END
  LIMIT 1
), true);
SELECT set_config('scms.evt_self_profile_id', (
  SELECT id::text FROM public.profiles
  WHERE auth_user_id=current_setting('scms.evt_self_auth_id')::uuid
  LIMIT 1
), true);
SELECT set_config('scms.evt_self_branch_id', (
  SELECT branch_id::text FROM public.profiles
  WHERE id=current_setting('scms.evt_self_profile_id')::uuid
), true);

DO $preflight$
BEGIN
  IF NULLIF(current_setting('scms.evt_self_auth_id', true), '') IS NULL
    OR NULLIF(current_setting('scms.evt_self_profile_id', true), '') IS NULL
    OR NULLIF(current_setting('scms.evt_self_branch_id', true), '') IS NULL THEN
    RAISE EXCEPTION 'Member self-check-in test requires an active church-scoped member with register_for_events.';
  END IF;
END;
$preflight$;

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
BEGIN
  v_registration := public.self_check_in_event(
    current_setting('scms.evt_self_event_id')::uuid,
    (now() + interval '1 day')::date
  );
  IF v_registration.member_id <> current_setting('scms.evt_self_profile_id')::uuid
    OR v_registration.status <> 'checked_in' THEN
    RAISE EXCEPTION 'Self check-in did not bind registration to the authenticated member.';
  END IF;

  v_again := public.self_check_in_event(
    current_setting('scms.evt_self_event_id')::uuid,
    (now() + interval '1 day')::date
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

  BEGIN
    PERFORM public.self_check_in_event(
      current_setting('scms.evt_self_full_event_id')::uuid,
      (now() + interval '1 day')::date
    );
    RAISE EXCEPTION 'Self check-in was accepted after event capacity was reached.';
  EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
  END;
END;
$self_check_in$;

DO $api_security$
BEGIN
  IF NOT has_function_privilege('authenticated', 'public.self_check_in_event(uuid,date)', 'EXECUTE')
    OR has_function_privilege('anon', 'public.self_check_in_event(uuid,date)', 'EXECUTE')
    OR has_function_privilege('service_role', 'public.self_check_in_event(uuid,date)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Self check-in RPC grants are not least-privilege.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.oid='private.self_check_in_event(uuid,date)'::regprocedure
      AND p.prosecdef
      AND EXISTS (SELECT 1 FROM unnest(p.proconfig) s WHERE s='search_path=""')
  ) THEN
    RAISE EXCEPTION 'Private self-check-in function must be SECURITY DEFINER with an empty search_path.';
  END IF;
END;
$api_security$;
ROLLBACK;
