-- CORE-EVT-001: authenticated members may only check themselves in to an event.
-- GPS proximity is still verified by the client; this RPC secures identity, scope,
-- capacity, registration and attendance writes, but is not a hardware location attestation.

CREATE OR REPLACE FUNCTION private.self_check_in_event(
  p_event_id uuid,
  p_occurrence_date date DEFAULT NULL
)
RETURNS public.event_registrations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_member public.profiles;
  v_event public.events;
  v_registration public.event_registrations;
  v_result public.event_registrations;
  v_count integer;
  v_session_id uuid;
  v_session_branch_id uuid;
  v_session_date date;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'An authenticated session is required.' USING ERRCODE = '42501';
  END IF;

  v_actor_id := private.current_profile_id();
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'An active linked church profile is required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_member
  FROM public.profiles
  WHERE id = v_actor_id
    AND record_status = 'active'
    AND membership_status = 'active'
  FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'An active church membership is required to check in.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_event
  FROM public.events
  WHERE id = p_event_id
    AND status IN ('upcoming', 'ongoing')
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The event is not available for check-in.' USING ERRCODE = '23503';
  END IF;

  IF NOT private.has_permission('register_for_events', COALESCE(v_event.branch_id, v_member.branch_id)) THEN
    RAISE EXCEPTION 'You do not have permission to check in for this event.' USING ERRCODE = '42501';
  END IF;

  IF v_event.branch_id IS NOT NULL
    AND v_member.branch_id IS DISTINCT FROM v_event.branch_id THEN
    RAISE EXCEPTION 'You are not assigned to the event branch.' USING ERRCODE = '42501';
  END IF;

  v_session_date := COALESCE(p_occurrence_date, v_event.start_time::date);
  IF v_session_date < v_event.start_time::date THEN
    RAISE EXCEPTION 'The check-in session date cannot precede the event.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_registration
  FROM public.event_registrations
  WHERE event_id = p_event_id
    AND member_id = v_actor_id
    AND status <> 'cancelled'
  FOR UPDATE;

  IF FOUND AND v_registration.status IN ('checked_in', 'attended') THEN
    RETURN v_registration;
  END IF;

  SELECT count(*)::integer INTO v_count
  FROM public.event_registrations r
  WHERE r.event_id = p_event_id
    AND r.status IN ('confirmed', 'checked_in', 'attended')
    AND (v_registration.id IS NULL OR r.id <> v_registration.id);

  IF v_event.max_attendees IS NOT NULL AND v_count >= v_event.max_attendees THEN
    RAISE EXCEPTION 'The event is at capacity; check-in is unavailable.' USING ERRCODE = '22023';
  END IF;

  IF v_registration.id IS NULL THEN
    INSERT INTO public.event_registrations (
      event_id, member_id, member_name, email, phone,
      registered_by_profile_id, registered_at, checked_in_at, status
    ) VALUES (
      p_event_id, v_actor_id,
      pg_catalog.concat_ws(' ', v_member.first_name, v_member.last_name),
      v_member.email, v_member.phone,
      v_actor_id, now(), now(), 'checked_in'
    ) RETURNING * INTO v_result;
  ELSE
    UPDATE public.event_registrations
    SET status = 'checked_in', checked_in_at = now()
    WHERE id = v_registration.id
    RETURNING * INTO v_result;
  END IF;

  v_session_branch_id := COALESCE(v_event.branch_id, v_member.branch_id);
  IF v_session_branch_id IS NULL THEN
    RAISE EXCEPTION 'An attendance branch is required for this event.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.attendance_sessions (
    branch_id, event_id, title, session_date, session_type, created_by_profile_id
  ) VALUES (
    v_session_branch_id, v_event.id, v_event.title, v_session_date, 'event', v_actor_id
  )
  ON CONFLICT (event_id, session_date, branch_id) WHERE event_id IS NOT NULL DO NOTHING;

  SELECT id INTO v_session_id
  FROM public.attendance_sessions
  WHERE event_id = v_event.id AND session_date = v_session_date AND branch_id = v_session_branch_id;

  INSERT INTO public.attendance_records (
    session_id, member_id, attendance_status, check_in_time, recorded_by_profile_id
  ) VALUES (
    v_session_id, v_actor_id, 'present', now(), v_actor_id
  )
  ON CONFLICT (session_id, member_id) DO UPDATE
  SET attendance_status = 'present',
      check_in_time = EXCLUDED.check_in_time,
      recorded_by_profile_id = EXCLUDED.recorded_by_profile_id;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION private.self_check_in_event(uuid, date) FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.self_check_in_event(uuid, date) TO authenticated;

CREATE OR REPLACE FUNCTION public.self_check_in_event(
  p_event_id uuid,
  p_occurrence_date date DEFAULT NULL
)
RETURNS public.event_registrations
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT private.self_check_in_event(p_event_id, p_occurrence_date);
$$;

REVOKE ALL ON FUNCTION public.self_check_in_event(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.self_check_in_event(uuid, date) TO authenticated;
