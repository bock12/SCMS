-- PUBLIC-WEB-004: permission-checked branch service schedule management.
BEGIN;

CREATE OR REPLACE FUNCTION public.save_branch_service_schedule(
  p_schedule_id uuid,
  p_branch_id uuid,
  p_title text,
  p_service_type text,
  p_day_of_week smallint,
  p_start_time time,
  p_end_time time DEFAULT NULL,
  p_timezone text DEFAULT 'Africa/Freetown',
  p_description text DEFAULT NULL,
  p_is_public boolean DEFAULT false
)
RETURNS public.branch_service_schedules
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_profile_id uuid;
  v_branch public.church_branches;
  v_schedule public.branch_service_schedules;
BEGIN
  v_actor_profile_id := private.current_profile_id();
  IF v_actor_profile_id IS NULL THEN
    RAISE EXCEPTION 'An authenticated church profile is required.' USING errcode = '42501';
  END IF;

  SELECT b.* INTO v_branch
  FROM public.church_branches b
  WHERE b.id = p_branch_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The selected branch does not exist.' USING errcode = '23503';
  END IF;

  IF v_branch.district_id IS NULL THEN
    IF NOT private.has_permission('manage_branches', NULL) THEN
      RAISE EXCEPTION 'Church-wide manage_branches permission is required for this standalone branch.' USING errcode = '42501';
    END IF;
  ELSIF NOT private.has_permission('manage_branches', p_branch_id)
    AND NOT private.has_district_permission('manage_branches', v_branch.district_id) THEN
    RAISE EXCEPTION 'You do not have permission to manage schedules for this branch.' USING errcode = '42501';
  END IF;

  IF nullif(btrim(coalesce(p_title, '')), '') IS NULL
    OR length(btrim(p_title)) > 120
    OR p_service_type NOT IN ('sunday_service','midweek_service','prayer_meeting','bible_study','other')
    OR p_day_of_week NOT BETWEEN 0 AND 6
    OR nullif(btrim(coalesce(p_timezone, '')), '') IS NULL
    OR length(btrim(p_timezone)) > 80
    OR (p_end_time IS NOT NULL AND p_end_time <= p_start_time) THEN
    RAISE EXCEPTION 'Service schedule details are invalid.' USING errcode = '22023';
  END IF;

  IF p_schedule_id IS NULL THEN
    INSERT INTO public.branch_service_schedules
      (branch_id,title,service_type,day_of_week,start_time,end_time,timezone,description,is_active,is_public)
    VALUES
      (p_branch_id,btrim(p_title),p_service_type,p_day_of_week,p_start_time,p_end_time,btrim(p_timezone),nullif(btrim(p_description),''),true,coalesce(p_is_public,false))
    RETURNING * INTO v_schedule;
  ELSE
    UPDATE public.branch_service_schedules
    SET title=btrim(p_title), service_type=p_service_type, day_of_week=p_day_of_week,
        start_time=p_start_time, end_time=p_end_time, timezone=btrim(p_timezone),
        description=nullif(btrim(p_description),''), is_public=coalesce(p_is_public,false),
        updated_at=now()
    WHERE id=p_schedule_id AND branch_id=p_branch_id
    RETURNING * INTO v_schedule;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The schedule does not belong to the selected branch.' USING errcode = '42501';
    END IF;
  END IF;
  RETURN v_schedule;
END;
$$;

CREATE OR REPLACE FUNCTION public.deactivate_branch_service_schedule(p_schedule_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch public.church_branches;
  v_schedule public.branch_service_schedules;
BEGIN
  SELECT s.* INTO v_schedule
  FROM public.branch_service_schedules s
  WHERE s.id=p_schedule_id;
  IF NOT FOUND THEN RETURN false; END IF;

  SELECT b.* INTO v_branch
  FROM public.church_branches b
  WHERE b.id=v_schedule.branch_id;

  IF v_branch.district_id IS NULL THEN
    IF NOT private.has_permission('manage_branches', NULL) THEN
      RAISE EXCEPTION 'Church-wide manage_branches permission is required.' USING errcode = '42501';
    END IF;
  ELSIF NOT private.has_permission('manage_branches', v_branch.id)
    AND NOT private.has_district_permission('manage_branches', v_branch.district_id) THEN
    RAISE EXCEPTION 'You do not have permission to manage schedules for this branch.' USING errcode = '42501';
  END IF;

  UPDATE public.branch_service_schedules
  SET is_active=false, is_public=false, updated_at=now()
  WHERE id=p_schedule_id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.save_branch_service_schedule(uuid,uuid,text,text,smallint,time,time,text,text,boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.deactivate_branch_service_schedule(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_branch_service_schedule(uuid,uuid,text,text,smallint,time,time,text,text,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.deactivate_branch_service_schedule(uuid) TO authenticated;

COMMIT;
