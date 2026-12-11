-- CORE-EVT-001: permission-checked event authoring API.
-- Event rows remain read-only to browser roles; all authoring uses this scoped RPC.
BEGIN;

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS event_level text NOT NULL DEFAULT 'branch',
  ADD COLUMN IF NOT EXISTS district_id uuid REFERENCES public.districts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS recurrence text NOT NULL DEFAULT 'one_time',
  ADD COLUMN IF NOT EXISTS recurrence_pattern text,
  ADD COLUMN IF NOT EXISTS recurrence_end_date date,
  ADD COLUMN IF NOT EXISTS next_occurrence timestamptz,
  ADD COLUMN IF NOT EXISTS recurrence_nth smallint,
  ADD COLUMN IF NOT EXISTS recurrence_weekday smallint,
  ADD COLUMN IF NOT EXISTS excluded_months jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS recurrence_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS latitude double precision,
  ADD COLUMN IF NOT EXISTS longitude double precision,
  ADD COLUMN IF NOT EXISTS is_combined_service boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS preempts_regular_service boolean NOT NULL DEFAULT false;

ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_event_level_check;
ALTER TABLE public.events ADD CONSTRAINT events_event_level_check
  CHECK (event_level IN ('branch', 'district', 'church'));
ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_recurrence_check;
ALTER TABLE public.events ADD CONSTRAINT events_recurrence_check
  CHECK (recurrence IN ('one_time','daily','weekly','biweekly','monthly','nth_weekday_monthly','quarterly','yearly'));
ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_recurrence_nth_check;
ALTER TABLE public.events ADD CONSTRAINT events_recurrence_nth_check
  CHECK (recurrence_nth IS NULL OR recurrence_nth IN (-1,1,2,3,4));
ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_recurrence_weekday_check;
ALTER TABLE public.events ADD CONSTRAINT events_recurrence_weekday_check
  CHECK (recurrence_weekday IS NULL OR recurrence_weekday BETWEEN 0 AND 6);
ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_excluded_months_check;
ALTER TABLE public.events ADD CONSTRAINT events_excluded_months_check
  CHECK (
    jsonb_typeof(excluded_months) = 'array'
    AND jsonb_array_length(excluded_months) <= 12
  );
ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_recurrence_config_check;
ALTER TABLE public.events ADD CONSTRAINT events_recurrence_config_check
  CHECK (jsonb_typeof(recurrence_config) = 'object');

UPDATE public.events e
SET district_id = cb.district_id
FROM public.church_branches cb
WHERE e.branch_id = cb.id AND e.district_id IS NULL;
UPDATE public.events SET event_level = 'church' WHERE branch_id IS NULL;

CREATE OR REPLACE FUNCTION private.can_manage_event_scope(
  p_event_level text,
  p_branch_id uuid,
  p_district_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $evt_scope$
  SELECT EXISTS (
    SELECT 1
    FROM public.profile_role_assignments a
    JOIN public.roles r ON r.id = a.role_id AND r.is_active
    JOIN public.role_permissions rp ON rp.role_id = r.id
    JOIN public.permissions p ON p.id = rp.permission_id AND p.key = 'manage_events'
    WHERE a.profile_id = private.current_profile_id()
      AND a.is_active
      AND (a.expires_at IS NULL OR a.expires_at > now())
      AND (
        (p_event_level = 'church' AND a.scope_type = 'church')
        OR (
          p_event_level = 'district'
          AND (
            a.scope_type = 'church'
            OR (a.scope_type = 'district' AND a.district_id = p_district_id)
          )
        )
        OR (
          p_event_level = 'branch'
          AND (
            a.scope_type = 'church'
            OR (a.scope_type = 'branch' AND a.branch_id = p_branch_id)
            OR (
              a.scope_type = 'district'
              AND EXISTS (
                SELECT 1 FROM public.church_branches cb
                WHERE cb.id = p_branch_id AND cb.district_id = a.district_id
              )
            )
          )
        )
      )
  )
$evt_scope$;

REVOKE ALL ON FUNCTION private.can_manage_event_scope(text, uuid, uuid) FROM PUBLIC, anon, authenticated;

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
  v_status text;
  v_recurrence text;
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
    v_status := 'upcoming';
    v_recurrence := COALESCE(NULLIF(p_payload->>'recurrence',''), 'one_time');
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
    v_status := CASE WHEN p_payload ? 'status' THEN p_payload->>'status' ELSE v_event.status END;
    v_recurrence := CASE WHEN p_payload ? 'recurrence' THEN p_payload->>'recurrence' ELSE v_event.recurrence END;
    v_excluded_months := CASE WHEN p_payload ? 'excluded_months' THEN p_payload->'excluded_months' ELSE v_event.excluded_months END;
    v_recurrence_config := CASE WHEN p_payload ? 'recurrence_config' THEN p_payload->'recurrence_config' ELSE v_event.recurrence_config END;
  END IF;

  IF v_level NOT IN ('branch','district','church') THEN
    RAISE EXCEPTION 'Event level must be branch, district, or church.' USING ERRCODE = '22023';
  END IF;
  IF v_title IS NULL OR pg_catalog.length(v_title) > 180 THEN
    RAISE EXCEPTION 'Event title is required and cannot exceed 180 characters.' USING ERRCODE = '22023';
  END IF;
  IF v_start_time IS NULL OR v_end_time IS NULL OR v_end_time <= v_start_time THEN
    RAISE EXCEPTION 'Event end time must be later than its start time.' USING ERRCODE = '22023';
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

  IF v_status NOT IN ('upcoming','ongoing','completed') THEN
    RAISE EXCEPTION 'Event status must be upcoming, ongoing, or completed; use cancellation to cancel an event.' USING ERRCODE = '22023';
  END IF;
  IF v_recurrence NOT IN ('one_time','daily','weekly','biweekly','monthly','nth_weekday_monthly','quarterly','yearly') THEN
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
      NULLIF(p_payload->>'latitude','')::double precision,
      NULLIF(p_payload->>'longitude','')::double precision,
      COALESCE((p_payload->>'is_virtual')::boolean,false),
      NULLIF(p_payload->>'virtual_link',''), NULLIF(p_payload->>'featured_image',''),
      NULLIF(p_payload->>'organizer_name',''), NULLIF(p_payload->>'target_audience',''),
      COALESCE((p_payload->>'registration_required')::boolean,false),
      NULLIF(p_payload->>'max_attendees','')::integer, 'upcoming', v_actor_id,
      v_recurrence, NULLIF(p_payload->>'recurrence_pattern',''),
      NULLIF(p_payload->>'recurrence_end_date','')::date,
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
    latitude = CASE WHEN p_payload ? 'latitude' THEN NULLIF(p_payload->>'latitude','')::double precision ELSE latitude END,
    longitude = CASE WHEN p_payload ? 'longitude' THEN NULLIF(p_payload->>'longitude','')::double precision ELSE longitude END,
    is_virtual = CASE WHEN p_payload ? 'is_virtual' THEN (p_payload->>'is_virtual')::boolean ELSE is_virtual END,
    virtual_link = CASE WHEN p_payload ? 'virtual_link' THEN NULLIF(p_payload->>'virtual_link','') ELSE virtual_link END,
    featured_image = CASE WHEN p_payload ? 'featured_image' THEN NULLIF(p_payload->>'featured_image','') ELSE featured_image END,
    organizer_name = CASE WHEN p_payload ? 'organizer_name' THEN NULLIF(p_payload->>'organizer_name','') ELSE organizer_name END,
    target_audience = CASE WHEN p_payload ? 'target_audience' THEN NULLIF(p_payload->>'target_audience','') ELSE target_audience END,
    registration_required = CASE WHEN p_payload ? 'registration_required' THEN (p_payload->>'registration_required')::boolean ELSE registration_required END,
    max_attendees = CASE WHEN p_payload ? 'max_attendees' THEN NULLIF(p_payload->>'max_attendees','')::integer ELSE max_attendees END,
    recurrence = v_recurrence,
    recurrence_pattern = CASE WHEN p_payload ? 'recurrence_pattern' THEN NULLIF(p_payload->>'recurrence_pattern','') ELSE recurrence_pattern END,
    recurrence_end_date = CASE WHEN p_payload ? 'recurrence_end_date' THEN NULLIF(p_payload->>'recurrence_end_date','')::date ELSE recurrence_end_date END,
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

CREATE OR REPLACE FUNCTION public.manage_event(
  p_action text,
  p_event_id uuid DEFAULT NULL,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS public.events
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT private.manage_event(p_action, p_event_id, p_payload);
$$;

REVOKE ALL ON FUNCTION private.manage_event(text, uuid, jsonb) FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.manage_event(text, uuid, jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.manage_event(text, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.manage_event(text, uuid, jsonb) TO authenticated;

-- Keep direct table DML unavailable even if earlier grants drifted.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
ON public.events FROM anon, authenticated;

COMMIT;
 THEN
      RAISE EXCEPTION 'Excluded recurrence months must use integer values from 0 through 11.' USING ERRCODE = '22023';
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
      NULLIF(p_payload->>'latitude','')::double precision,
      NULLIF(p_payload->>'longitude','')::double precision,
      COALESCE((p_payload->>'is_virtual')::boolean,false),
      NULLIF(p_payload->>'virtual_link',''), NULLIF(p_payload->>'featured_image',''),
      NULLIF(p_payload->>'organizer_name',''), NULLIF(p_payload->>'target_audience',''),
      COALESCE((p_payload->>'registration_required')::boolean,false),
      NULLIF(p_payload->>'max_attendees','')::integer, 'upcoming', v_actor_id,
      v_recurrence, NULLIF(p_payload->>'recurrence_pattern',''),
      NULLIF(p_payload->>'recurrence_end_date','')::date,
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
    description = CASE WHEN p_payload ? 'description' THEN NULLIF(p_payload->>'description','') ELSE description END,
    category = CASE WHEN p_payload ? 'category' THEN NULLIF(p_payload->>'category','') ELSE category END,
    start_time = v_start_time,
    end_time = v_end_time,
    location = CASE WHEN p_payload ? 'location' THEN NULLIF(p_payload->>'location','') ELSE location END,
    latitude = CASE WHEN p_payload ? 'latitude' THEN NULLIF(p_payload->>'latitude','')::double precision ELSE latitude END,
    longitude = CASE WHEN p_payload ? 'longitude' THEN NULLIF(p_payload->>'longitude','')::double precision ELSE longitude END,
    is_virtual = CASE WHEN p_payload ? 'is_virtual' THEN (p_payload->>'is_virtual')::boolean ELSE is_virtual END,
    virtual_link = CASE WHEN p_payload ? 'virtual_link' THEN NULLIF(p_payload->>'virtual_link','') ELSE virtual_link END,
    featured_image = CASE WHEN p_payload ? 'featured_image' THEN NULLIF(p_payload->>'featured_image','') ELSE featured_image END,
    organizer_name = CASE WHEN p_payload ? 'organizer_name' THEN NULLIF(p_payload->>'organizer_name','') ELSE organizer_name END,
    target_audience = CASE WHEN p_payload ? 'target_audience' THEN NULLIF(p_payload->>'target_audience','') ELSE target_audience END,
    registration_required = CASE WHEN p_payload ? 'registration_required' THEN (p_payload->>'registration_required')::boolean ELSE registration_required END,
    max_attendees = CASE WHEN p_payload ? 'max_attendees' THEN NULLIF(p_payload->>'max_attendees','')::integer ELSE max_attendees END,
    recurrence = v_recurrence,
    recurrence_pattern = CASE WHEN p_payload ? 'recurrence_pattern' THEN NULLIF(p_payload->>'recurrence_pattern','') ELSE recurrence_pattern END,
    recurrence_end_date = CASE WHEN p_payload ? 'recurrence_end_date' THEN NULLIF(p_payload->>'recurrence_end_date','')::date ELSE recurrence_end_date END,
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

CREATE OR REPLACE FUNCTION public.manage_event(
  p_action text,
  p_event_id uuid DEFAULT NULL,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS public.events
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT private.manage_event(p_action, p_event_id, p_payload);
$$;

REVOKE ALL ON FUNCTION private.manage_event(text, uuid, jsonb) FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.manage_event(text, uuid, jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.manage_event(text, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.manage_event(text, uuid, jsonb) TO authenticated;

-- Keep direct table DML unavailable even if earlier grants drifted.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
ON public.events FROM anon, authenticated;

COMMIT;
