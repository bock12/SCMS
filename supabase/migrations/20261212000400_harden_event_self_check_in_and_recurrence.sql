-- CORE-EVT-001: Harden event recurrence end-date validation, occurrence window checks,
-- district/church vs branch self-check-in scope parity, and immutable check-in audit logging
-- while preserving the rotating 6-arg QR challenge security boundary from 20261212000300.
-- Note: Client-supplied GPS coordinates remain unverified by device hardware; audit logs record
-- location_verification = 'client_reported_gps' alongside measured distance and accuracy.

BEGIN;

CREATE OR REPLACE FUNCTION private.manage_event(
  p_action text,
  p_event_id uuid DEFAULT NULL,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS public.events
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_actor public.profiles;
  v_event public.events;
  v_result public.events;
  v_level text;
  v_branch_id uuid;
  v_district_id uuid;
  v_branch_district_id uuid;
  v_title text;
  v_start_time timestamptz;
  v_end_time timestamptz;
  v_latitude double precision;
  v_longitude double precision;
  v_status text;
  v_recurrence text;
  v_recurrence_end_date date;
  v_excluded_months jsonb;
  v_recurrence_config jsonb;
  v_scope_id uuid;
  v_month jsonb;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'An authenticated session is required.' USING ERRCODE = '42501';
  END IF;
  v_actor_id := private.current_profile_id();
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'An active linked church profile is required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_actor FROM public.profiles
  WHERE id = v_actor_id AND record_status = 'active' AND portal_access_status = 'active';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'An active church portal profile is required.' USING ERRCODE = '42501';
  END IF;

  IF p_action IS NULL OR p_action NOT IN ('create','update','cancel') THEN
    RAISE EXCEPTION 'Unsupported event operation.' USING ERRCODE = '22023';
  END IF;
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    RAISE EXCEPTION 'Event details must be provided as an object.' USING ERRCODE = '22023';
  END IF;

  IF p_action = 'create' THEN
    IF p_event_id IS NOT NULL THEN
      RAISE EXCEPTION 'A new event cannot include an existing event ID.' USING ERRCODE = '22023';
    END IF;
    v_level := COALESCE(NULLIF(p_payload->>'event_level',''), 'branch');
    v_branch_id := NULLIF(p_payload->>'branch_id','')::uuid;
    v_district_id := NULLIF(p_payload->>'district_id','')::uuid;
    v_title := NULLIF(pg_catalog.btrim(p_payload->>'title'),'');
    v_start_time := NULLIF(p_payload->>'start_time','')::timestamptz;
    v_end_time := NULLIF(p_payload->>'end_time','')::timestamptz;
    v_latitude := NULLIF(p_payload->>'latitude','')::double precision;
    v_longitude := NULLIF(p_payload->>'longitude','')::double precision;
    v_status := 'upcoming';
    v_recurrence := COALESCE(NULLIF(p_payload->>'recurrence',''), 'one_time');
    v_recurrence_end_date := NULLIF(p_payload->>'recurrence_end_date','')::date;
    v_excluded_months := COALESCE(p_payload->'excluded_months','[]'::jsonb);
    v_recurrence_config := COALESCE(p_payload->'recurrence_config','{}'::jsonb);
  ELSE
    IF p_event_id IS NULL THEN
      RAISE EXCEPTION 'An event ID is required.' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO v_event FROM public.events WHERE id = p_event_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The event could not be found.' USING ERRCODE = 'P0002';
    END IF;
    IF v_event.status = 'cancelled' THEN
      RAISE EXCEPTION 'Cancelled events cannot be edited.' USING ERRCODE = '22023';
    END IF;
    IF p_action = 'cancel' THEN
      v_level := v_event.event_level;
      v_branch_id := v_event.branch_id;
      v_district_id := v_event.district_id;
    ELSE
      v_level := COALESCE(NULLIF(p_payload->>'event_level',''), v_event.event_level);
      v_branch_id := CASE WHEN p_payload ? 'branch_id' THEN NULLIF(p_payload->>'branch_id','')::uuid ELSE v_event.branch_id END;
      v_district_id := CASE WHEN p_payload ? 'district_id' THEN NULLIF(p_payload->>'district_id','')::uuid ELSE v_event.district_id END;
    END IF;
    v_title := COALESCE(NULLIF(pg_catalog.btrim(p_payload->>'title'),''), v_event.title);
    v_start_time := CASE WHEN p_payload ? 'start_time' THEN (p_payload->>'start_time')::timestamptz ELSE v_event.start_time END;
    v_end_time := CASE WHEN p_payload ? 'end_time' THEN (p_payload->>'end_time')::timestamptz ELSE v_event.end_time END;
    v_latitude := CASE WHEN p_payload ? 'latitude' THEN NULLIF(p_payload->>'latitude','')::double precision ELSE v_event.latitude END;
    v_longitude := CASE WHEN p_payload ? 'longitude' THEN NULLIF(p_payload->>'longitude','')::double precision ELSE v_event.longitude END;
    v_status := CASE WHEN p_payload ? 'status' THEN p_payload->>'status' ELSE v_event.status END;
    v_recurrence := CASE WHEN p_payload ? 'recurrence' THEN p_payload->>'recurrence' ELSE v_event.recurrence END;
    v_recurrence_end_date := CASE WHEN p_payload ? 'recurrence_end_date' THEN NULLIF(p_payload->>'recurrence_end_date','')::date ELSE v_event.recurrence_end_date END;
    v_excluded_months := CASE WHEN p_payload ? 'excluded_months' THEN p_payload->'excluded_months' ELSE v_event.excluded_months END;
    v_recurrence_config := CASE WHEN p_payload ? 'recurrence_config' THEN p_payload->'recurrence_config' ELSE v_event.recurrence_config END;
  END IF;

  IF v_level IS NULL OR v_level NOT IN ('branch','district','church') THEN
    RAISE EXCEPTION 'Event level must be branch, district, or church.' USING ERRCODE = '22023';
  END IF;
  IF v_title IS NULL OR pg_catalog.length(v_title) > 180 THEN
    RAISE EXCEPTION 'Event title is required and cannot exceed 180 characters.' USING ERRCODE = '22023';
  END IF;
  IF v_start_time IS NULL OR v_end_time IS NULL OR v_end_time <= v_start_time THEN
    RAISE EXCEPTION 'Event end time must be later than its start time.' USING ERRCODE = '22023';
  END IF;
  IF v_recurrence_end_date IS NOT NULL AND v_recurrence_end_date < v_start_time::date THEN
    RAISE EXCEPTION 'Recurrence end date cannot precede the event start date.' USING ERRCODE = '22023';
  END IF;
  IF (v_latitude IS NULL) <> (v_longitude IS NULL)
    OR (v_latitude IS NOT NULL AND (v_latitude < -90 OR v_latitude > 90))
    OR (v_longitude IS NOT NULL AND (v_longitude < -180 OR v_longitude > 180)) THEN
    RAISE EXCEPTION 'Event coordinates must be a valid latitude/longitude pair.' USING ERRCODE = '22023';
  END IF;

  IF v_level = 'branch' THEN
    IF v_branch_id IS NULL THEN
      RAISE EXCEPTION 'A branch event must belong to a branch.' USING ERRCODE = '22023';
    END IF;
    SELECT district_id INTO v_branch_district_id FROM public.church_branches WHERE id = v_branch_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The selected event branch does not exist.' USING ERRCODE = '23503';
    END IF;
    IF v_district_id IS NOT NULL AND v_district_id IS DISTINCT FROM v_branch_district_id THEN
      RAISE EXCEPTION 'The event district must match the selected branch district.' USING ERRCODE = '22023';
    END IF;
    v_district_id := v_branch_district_id;
    v_scope_id := v_branch_id;
  ELSIF v_level = 'district' THEN
    IF v_district_id IS NULL OR v_branch_id IS NOT NULL
      OR NOT EXISTS (SELECT 1 FROM public.districts WHERE id = v_district_id) THEN
      RAISE EXCEPTION 'A district event must belong to one existing district and no branch.' USING ERRCODE = '22023';
    END IF;
    v_scope_id := v_district_id;
  ELSE
    IF v_branch_id IS NOT NULL OR v_district_id IS NOT NULL THEN
      RAISE EXCEPTION 'A church-wide event cannot be assigned to a branch or district.' USING ERRCODE = '22023';
    END IF;
    v_scope_id := NULL;
  END IF;

  IF NOT private.can_manage_event_scope(v_level, v_branch_id, v_district_id) THEN
    RAISE EXCEPTION 'You do not have permission to manage events in the selected scope.' USING ERRCODE = '42501';
  END IF;
  IF p_action = 'update' AND (
    v_event.event_level IS DISTINCT FROM v_level
    OR v_event.branch_id IS DISTINCT FROM v_branch_id
    OR v_event.district_id IS DISTINCT FROM v_district_id
  ) THEN
    IF NOT private.can_manage_event_scope(v_event.event_level, v_event.branch_id, v_event.district_id) THEN
      RAISE EXCEPTION 'You must have permission in both the current and new event scopes to move an event.' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF p_action = 'cancel' THEN
    UPDATE public.events SET status = 'cancelled', updated_at = now()
    WHERE id = p_event_id RETURNING * INTO v_result;
    RETURN v_result;
  END IF;

  IF v_status IS NULL OR v_status NOT IN ('upcoming','ongoing','completed') THEN
    RAISE EXCEPTION 'Event status must be upcoming, ongoing, or completed; use cancellation to cancel an event.' USING ERRCODE = '22023';
  END IF;
  IF v_recurrence IS NULL OR v_recurrence NOT IN ('one_time','daily','weekly','biweekly','monthly','nth_weekday_monthly','quarterly','yearly') THEN
    RAISE EXCEPTION 'Unsupported event recurrence.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(v_excluded_months) <> 'array' OR jsonb_array_length(v_excluded_months) > 12 THEN
    RAISE EXCEPTION 'Excluded recurrence months must be an array of at most 12 month numbers.' USING ERRCODE = '22023';
  END IF;
  FOR v_month IN SELECT value FROM jsonb_array_elements(v_excluded_months)
  LOOP
    IF jsonb_typeof(v_month) <> 'number'
      OR (v_month #>> '{}')::numeric < 0
      OR (v_month #>> '{}')::numeric > 11
      OR trunc((v_month #>> '{}')::numeric) <> (v_month #>> '{}')::numeric THEN
      RAISE EXCEPTION 'Excluded recurrence months must be integer values from 0 through 11.' USING ERRCODE = '22023';
    END IF;
  END LOOP;
  IF jsonb_typeof(v_recurrence_config) <> 'object' THEN
    RAISE EXCEPTION 'Recurrence configuration must be an object.' USING ERRCODE = '22023';
  END IF;

  IF p_action = 'create' THEN
    INSERT INTO public.events (
      branch_id, district_id, event_level, title, description, category,
      start_time, end_time, location, latitude, longitude, is_virtual, virtual_link,
      featured_image, organizer_name, target_audience, registration_required,
      max_attendees, status, created_by_profile_id, recurrence, recurrence_pattern,
      recurrence_end_date, next_occurrence, recurrence_nth, recurrence_weekday,
      excluded_months, recurrence_config, is_combined_service, preempts_regular_service
    ) VALUES (
      v_branch_id, v_district_id, v_level, v_title,
      NULLIF(p_payload->>'description',''), NULLIF(p_payload->>'category',''),
      v_start_time, v_end_time, NULLIF(p_payload->>'location',''),
      v_latitude,
      v_longitude,
      COALESCE((p_payload->>'is_virtual')::boolean,false),
      NULLIF(p_payload->>'virtual_link',''), NULLIF(p_payload->>'featured_image',''),
      NULLIF(p_payload->>'organizer_name',''), NULLIF(p_payload->>'target_audience',''),
      COALESCE((p_payload->>'registration_required')::boolean,false),
      NULLIF(p_payload->>'max_attendees','')::integer, 'upcoming', v_actor_id,
      v_recurrence, NULLIF(p_payload->>'recurrence_pattern',''),
      v_recurrence_end_date,
      NULLIF(p_payload->>'next_occurrence','')::timestamptz,
      NULLIF(p_payload->>'recurrence_nth','')::smallint,
      NULLIF(p_payload->>'recurrence_weekday','')::smallint,
      v_excluded_months, v_recurrence_config,
      COALESCE((p_payload->>'is_combined_service')::boolean,false),
      COALESCE((p_payload->>'preempts_regular_service')::boolean,false)
    ) RETURNING * INTO v_result;
    RETURN v_result;
  END IF;

  UPDATE public.events SET
    branch_id = v_branch_id,
    district_id = v_district_id,
    event_level = v_level,
    title = v_title,
    status = v_status,
    description = CASE WHEN p_payload ? 'description' THEN NULLIF(p_payload->>'description','') ELSE description END,
    category = CASE WHEN p_payload ? 'category' THEN NULLIF(p_payload->>'category','') ELSE category END,
    start_time = v_start_time,
    end_time = v_end_time,
    location = CASE WHEN p_payload ? 'location' THEN NULLIF(p_payload->>'location','') ELSE location END,
    latitude = v_latitude,
    longitude = v_longitude,
    is_virtual = CASE WHEN p_payload ? 'is_virtual' THEN (p_payload->>'is_virtual')::boolean ELSE is_virtual END,
    virtual_link = CASE WHEN p_payload ? 'virtual_link' THEN NULLIF(p_payload->>'virtual_link','') ELSE virtual_link END,
    featured_image = CASE WHEN p_payload ? 'featured_image' THEN NULLIF(p_payload->>'featured_image','') ELSE featured_image END,
    organizer_name = CASE WHEN p_payload ? 'organizer_name' THEN NULLIF(p_payload->>'organizer_name','') ELSE organizer_name END,
    target_audience = CASE WHEN p_payload ? 'target_audience' THEN NULLIF(p_payload->>'target_audience','') ELSE target_audience END,
    registration_required = CASE WHEN p_payload ? 'registration_required' THEN (p_payload->>'registration_required')::boolean ELSE registration_required END,
    max_attendees = CASE WHEN p_payload ? 'max_attendees' THEN NULLIF(p_payload->>'max_attendees','')::integer ELSE max_attendees END,
    recurrence = v_recurrence,
    recurrence_pattern = CASE WHEN p_payload ? 'recurrence_pattern' THEN NULLIF(p_payload->>'recurrence_pattern','') ELSE recurrence_pattern END,
    recurrence_end_date = v_recurrence_end_date,
    next_occurrence = CASE WHEN p_payload ? 'next_occurrence' THEN NULLIF(p_payload->>'next_occurrence','')::timestamptz ELSE next_occurrence END,
    recurrence_nth = CASE WHEN p_payload ? 'recurrence_nth' THEN NULLIF(p_payload->>'recurrence_nth','')::smallint ELSE recurrence_nth END,
    recurrence_weekday = CASE WHEN p_payload ? 'recurrence_weekday' THEN NULLIF(p_payload->>'recurrence_weekday','')::smallint ELSE recurrence_weekday END,
    excluded_months = v_excluded_months,
    recurrence_config = v_recurrence_config,
    is_combined_service = CASE WHEN p_payload ? 'is_combined_service' THEN (p_payload->>'is_combined_service')::boolean ELSE is_combined_service END,
    preempts_regular_service = CASE WHEN p_payload ? 'preempts_regular_service' THEN (p_payload->>'preempts_regular_service')::boolean ELSE preempts_regular_service END,
    updated_at = now()
  WHERE id = p_event_id
  RETURNING * INTO v_result;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION private.manage_event(text, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.manage_event(text, uuid, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION private.self_check_in_event_with_geofence(
  p_event_id uuid,
  p_occurrence_date date,
  p_latitude double precision,
  p_longitude double precision,
  p_accuracy_meters double precision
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
  v_branch public.church_branches;
  v_registration public.event_registrations;
  v_result public.event_registrations;
  v_event_level text;
  v_event_district_id uuid;
  v_member_district_id uuid;
  v_recurrence text;
  v_session_date date;
  v_session_month_zero integer;
  v_venue_lat double precision;
  v_venue_lng double precision;
  v_radius integer;
  v_distance double precision;
  v_lat_delta double precision;
  v_lng_delta double precision;
  v_a double precision;
  v_count integer;
  v_session_id uuid;
  v_session_branch_id uuid;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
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
    AND COALESCE(portal_access_status, 'active') NOT IN ('suspended', 'archived')
  FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'An active church membership is required to check in.' USING ERRCODE = '42501';
  END IF;

  IF p_latitude IS NULL OR p_longitude IS NULL OR p_accuracy_meters IS NULL
    OR p_latitude IN ('NaN'::double precision, 'Infinity'::double precision, '-Infinity'::double precision)
    OR p_longitude IN ('NaN'::double precision, 'Infinity'::double precision, '-Infinity'::double precision)
    OR p_accuracy_meters IN ('NaN'::double precision, 'Infinity'::double precision, '-Infinity'::double precision)
    OR p_latitude NOT BETWEEN -90 AND 90
    OR p_longitude NOT BETWEEN -180 AND 180
    OR p_accuracy_meters <= 0 OR p_accuracy_meters > 100 THEN
    RAISE EXCEPTION 'A valid device location with accuracy of 100 metres or better is required.' USING ERRCODE = '22023';
  END IF;

  SELECT e.* INTO v_event
  FROM public.events e
  WHERE e.id = p_event_id
    AND e.status IN ('upcoming', 'ongoing')
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The event is not available for check-in.' USING ERRCODE = '23503';
  END IF;

  v_event_level := COALESCE(
    v_event.event_level,
    CASE
      WHEN v_event.branch_id IS NOT NULL THEN 'branch'
      WHEN v_event.district_id IS NOT NULL THEN 'district'
      ELSE 'church'
    END
  );

  IF NOT (
    private.has_permission('register_for_events', COALESCE(v_member.branch_id, v_event.branch_id))
    OR (v_event.branch_id IS NOT NULL AND private.has_permission('register_for_events', v_event.branch_id))
  ) THEN
    RAISE EXCEPTION 'You do not have permission to check in for this event.' USING ERRCODE = '42501';
  END IF;

  IF v_event_level = 'branch' THEN
    IF v_event.branch_id IS NULL OR v_member.branch_id IS DISTINCT FROM v_event.branch_id THEN
      RAISE EXCEPTION 'You are not assigned to the event branch.' USING ERRCODE = '42501';
    END IF;
  ELSIF v_event_level = 'district' THEN
    v_event_district_id := v_event.district_id;
    IF v_event_district_id IS NULL AND v_event.branch_id IS NOT NULL THEN
      SELECT b.district_id INTO v_event_district_id
      FROM public.church_branches b
      WHERE b.id = v_event.branch_id;
    END IF;
    IF v_member.branch_id IS NOT NULL THEN
      SELECT b.district_id INTO v_member_district_id
      FROM public.church_branches b
      WHERE b.id = v_member.branch_id;
    END IF;
    IF v_event_district_id IS NULL OR v_member_district_id IS DISTINCT FROM v_event_district_id THEN
      RAISE EXCEPTION 'You are not assigned to the event district.' USING ERRCODE = '42501';
    END IF;
  END IF;

  v_session_date := COALESCE(p_occurrence_date, v_event.start_time::date);
  IF v_session_date < v_event.start_time::date THEN
    RAISE EXCEPTION 'The check-in session date cannot precede the event.' USING ERRCODE = '22023';
  END IF;

  v_recurrence := COALESCE(v_event.recurrence, 'one_time');
  IF v_recurrence = 'one_time' THEN
    IF v_event.end_time < now() - interval '2 hours' THEN
      RAISE EXCEPTION 'Check-in is closed because this event has already ended.' USING ERRCODE = '22023';
    END IF;
    IF p_occurrence_date IS NOT NULL
      AND p_occurrence_date > GREATEST(v_event.end_time::date, v_event.start_time::date) THEN
      RAISE EXCEPTION 'The check-in session date is outside the scheduled event dates.' USING ERRCODE = '22023';
    END IF;
  ELSE
    IF v_event.recurrence_end_date IS NOT NULL AND v_session_date > v_event.recurrence_end_date THEN
      RAISE EXCEPTION 'Check-in is unavailable because this recurring series has ended.' USING ERRCODE = '22023';
    END IF;
    v_session_month_zero := (extract(month FROM v_session_date)::integer) - 1;
    IF COALESCE(v_event.excluded_months, '[]'::jsonb) @> to_jsonb(v_session_month_zero) THEN
      RAISE EXCEPTION 'Check-in is unavailable during an excluded recurrence month.' USING ERRCODE = '22023';
    END IF;
  END IF;

  v_venue_lat := v_event.latitude;
  v_venue_lng := v_event.longitude;
  v_radius := 250;

  IF v_event.branch_id IS NOT NULL THEN
    SELECT b.* INTO v_branch
    FROM public.church_branches b
    WHERE b.id = v_event.branch_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The event hosting branch could not be found.' USING ERRCODE = '23503';
    END IF;
    v_radius := v_branch.geofence_radius_meters;
    IF v_venue_lat IS NULL OR v_venue_lng IS NULL THEN
      v_venue_lat := v_branch.latitude;
      v_venue_lng := v_branch.longitude;
    END IF;
  END IF;

  IF v_venue_lat IS NULL OR v_venue_lng IS NULL THEN
    RAISE EXCEPTION 'GPS check-in is unavailable because no event or branch venue coordinates are configured.' USING ERRCODE = '22023';
  END IF;

  v_lat_delta := radians(p_latitude - v_venue_lat);
  v_lng_delta := radians(p_longitude - v_venue_lng);
  v_a := power(sin(v_lat_delta / 2), 2)
    + cos(radians(v_venue_lat)) * cos(radians(p_latitude))
    * power(sin(v_lng_delta / 2), 2);
  v_a := greatest(0, least(1, v_a));
  v_distance := 6371008.8 * 2 * asin(sqrt(v_a));

  IF v_distance + p_accuracy_meters > v_radius THEN
    RAISE EXCEPTION 'Your reported location is outside the configured % metre check-in radius (distance %.1f m, accuracy ±%.1f m).',
      v_radius, v_distance, p_accuracy_meters USING ERRCODE = '22023';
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

  INSERT INTO public.audit_logs (
    actor_profile_id,
    action,
    entity_type,
    entity_id,
    branch_id,
    details
  ) VALUES (
    v_actor_id,
    'event.self_check_in',
    'event_registration',
    v_result.id,
    v_session_branch_id,
    pg_catalog.jsonb_build_object(
      'event_id', v_event.id,
      'event_title', v_event.title,
      'event_level', v_event_level,
      'session_id', v_session_id,
      'session_date', v_session_date,
      'reported_latitude', pg_catalog.round(p_latitude::numeric, 6),
      'reported_longitude', pg_catalog.round(p_longitude::numeric, 6),
      'distance_meters', pg_catalog.round(v_distance::numeric, 1),
      'accuracy_meters', pg_catalog.round(p_accuracy_meters::numeric, 1),
      'geofence_radius_meters', v_radius,
      'location_verification', 'client_reported_gps'
    )
  );

  RETURN v_result;
END;
$$;

-- Preserve 20261212000300 security boundary: private helpers stay revoked from browser roles;
-- only the 6-arg rotating QR challenge entrypoint (public.self_check_in_event) is executable.
REVOKE ALL ON FUNCTION private.self_check_in_event(uuid, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.self_check_in_event_with_geofence(uuid, date, double precision, double precision, double precision)
  FROM PUBLIC, anon, authenticated;

COMMIT;
