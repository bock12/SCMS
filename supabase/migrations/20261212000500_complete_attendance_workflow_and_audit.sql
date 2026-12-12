-- CORE-ATT-001: Complete branch-scoped attendance session lifecycle, event linkage,
-- late/excused/absent/present duplicate-safe recording, audited corrections,
-- session close/reopen controls, and scoped audit history read API.

BEGIN;

ALTER TABLE public.attendance_sessions
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'open',
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS closed_at timestamptz,
  ADD COLUMN IF NOT EXISTS closed_by_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

DO $session_status_check$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.attendance_sessions'::regclass
      AND conname = 'attendance_sessions_status_check'
  ) THEN
    ALTER TABLE public.attendance_sessions
      ADD CONSTRAINT attendance_sessions_status_check
      CHECK (status IN ('open', 'closed'));
  END IF;
END;
$session_status_check$;

ALTER TABLE public.attendance_records
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS correction_reason text;

-- Ensure direct table DML remains closed to browser roles.
REVOKE INSERT, UPDATE, DELETE ON TABLE public.attendance_sessions FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.attendance_records FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.manage_attendance(
  p_action text,
  p_session_id uuid DEFAULT NULL,
  p_branch_id uuid DEFAULT NULL,
  p_title text DEFAULT NULL,
  p_session_date date DEFAULT NULL,
  p_session_type text DEFAULT 'service',
  p_member_id uuid DEFAULT NULL,
  p_attendance_status text DEFAULT 'present',
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_actor public.profiles;
  v_session public.attendance_sessions;
  v_member public.profiles;
  v_existing public.attendance_records;
  v_record public.attendance_records;
  v_title text;
  v_session_type text;
  v_notes text;
  v_previous_status text;
  v_check_in_time timestamptz;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'An authenticated session is required.' USING ERRCODE = '42501';
  END IF;
  v_actor_id := private.current_profile_id();
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'An active linked church profile is required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_actor
  FROM public.profiles
  WHERE id = v_actor_id
    AND record_status = 'active'
    AND portal_access_status = 'active'
  FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'An active church portal profile is required.' USING ERRCODE = '42501';
  END IF;

  v_notes := NULLIF(pg_catalog.btrim(COALESCE(p_notes, '')), '');
  IF v_notes IS NOT NULL AND pg_catalog.length(v_notes) > 500 THEN
    RAISE EXCEPTION 'Notes cannot exceed 500 characters.' USING ERRCODE = '22023';
  END IF;

  IF p_action = 'create_session' THEN
    v_title := NULLIF(pg_catalog.btrim(COALESCE(p_title, '')), '');
    IF p_branch_id IS NULL OR v_title IS NULL THEN
      RAISE EXCEPTION 'A branch and attendance session title are required.' USING ERRCODE = '22023';
    END IF;
    IF pg_catalog.length(v_title) > 160 THEN
      RAISE EXCEPTION 'Attendance session title cannot exceed 160 characters.' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.church_branches b WHERE b.id = p_branch_id) THEN
      RAISE EXCEPTION 'The selected attendance branch does not exist.' USING ERRCODE = '23503';
    END IF;
    IF NOT private.has_permission('manage_attendance', p_branch_id) THEN
      RAISE EXCEPTION 'You do not have permission to create attendance sessions for this branch.' USING ERRCODE = '42501';
    END IF;

    v_session_type := COALESCE(NULLIF(pg_catalog.btrim(COALESCE(p_session_type, '')), ''), 'service');
    IF v_session_type NOT IN ('service', 'event', 'midweek', 'prayer', 'cell', 'ministry', 'outreach', 'conference', 'other') THEN
      RAISE EXCEPTION 'Unsupported attendance session type.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.attendance_sessions (
      branch_id, title, session_date, session_type, status, notes, created_by_profile_id
    ) VALUES (
      p_branch_id, v_title, COALESCE(p_session_date, CURRENT_DATE), v_session_type, 'open', v_notes, v_actor_id
    ) RETURNING * INTO v_session;

    INSERT INTO public.audit_logs (
      actor_profile_id, action, entity_type, entity_id, branch_id, details
    ) VALUES (
      v_actor_id,
      'attendance.session_created',
      'attendance_session',
      v_session.id,
      v_session.branch_id,
      pg_catalog.jsonb_build_object(
        'title', v_session.title,
        'session_date', v_session.session_date,
        'session_type', v_session.session_type,
        'notes', v_session.notes
      )
    );

    RETURN pg_catalog.to_jsonb(v_session);

  ELSIF p_action IN ('close_session', 'reopen_session') THEN
    IF p_session_id IS NULL THEN
      RAISE EXCEPTION 'An attendance session is required.' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO v_session
    FROM public.attendance_sessions
    WHERE id = p_session_id
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The attendance session could not be found.' USING ERRCODE = 'P0002';
    END IF;
    IF NOT private.has_permission('manage_attendance', v_session.branch_id) THEN
      RAISE EXCEPTION 'You do not have permission to manage attendance sessions for this branch.' USING ERRCODE = '42501';
    END IF;

    IF p_action = 'close_session' THEN
      IF v_session.status = 'closed' THEN
        RAISE EXCEPTION 'This attendance session is already closed.' USING ERRCODE = '22023';
      END IF;
      UPDATE public.attendance_sessions
      SET status = 'closed',
          closed_at = now(),
          closed_by_profile_id = v_actor_id
      WHERE id = v_session.id
      RETURNING * INTO v_session;

      INSERT INTO public.audit_logs (
        actor_profile_id, action, entity_type, entity_id, branch_id, details
      ) VALUES (
        v_actor_id,
        'attendance.session_closed',
        'attendance_session',
        v_session.id,
        v_session.branch_id,
        pg_catalog.jsonb_build_object(
          'title', v_session.title,
          'session_date', v_session.session_date,
          'notes', v_notes
        )
      );
    ELSE
      IF v_session.status = 'open' THEN
        RAISE EXCEPTION 'This attendance session is already open.' USING ERRCODE = '22023';
      END IF;
      UPDATE public.attendance_sessions
      SET status = 'open',
          closed_at = NULL,
          closed_by_profile_id = NULL
      WHERE id = v_session.id
      RETURNING * INTO v_session;

      INSERT INTO public.audit_logs (
        actor_profile_id, action, entity_type, entity_id, branch_id, details
      ) VALUES (
        v_actor_id,
        'attendance.session_reopened',
        'attendance_session',
        v_session.id,
        v_session.branch_id,
        pg_catalog.jsonb_build_object(
          'title', v_session.title,
          'session_date', v_session.session_date,
          'notes', v_notes
        )
      );
    END IF;

    RETURN pg_catalog.to_jsonb(v_session);

  ELSIF p_action IN ('record', 'correct') THEN
    IF p_session_id IS NULL OR p_member_id IS NULL THEN
      RAISE EXCEPTION 'An attendance session and church member are required.' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO v_session
    FROM public.attendance_sessions
    WHERE id = p_session_id
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The attendance session could not be found.' USING ERRCODE = 'P0002';
    END IF;
    IF NOT private.has_permission('manage_attendance', v_session.branch_id) THEN
      RAISE EXCEPTION 'You do not have permission to record attendance for this branch.' USING ERRCODE = '42501';
    END IF;

    IF p_action = 'record' AND v_session.status = 'closed' THEN
      RAISE EXCEPTION 'This attendance session is closed. Submit an audited correction or reopen the session.' USING ERRCODE = '22023';
    END IF;
    IF p_action = 'correct' AND v_notes IS NULL THEN
      RAISE EXCEPTION 'Provide a clear reason when correcting an attendance record.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_member
    FROM public.profiles
    WHERE id = p_member_id
      AND record_status = 'active'
      AND membership_status = 'active'
    FOR KEY SHARE;
    IF NOT FOUND OR v_member.branch_id IS DISTINCT FROM v_session.branch_id THEN
      RAISE EXCEPTION 'The selected member is not active in this attendance branch.' USING ERRCODE = '42501';
    END IF;

    IF p_attendance_status IS NULL OR p_attendance_status NOT IN ('present', 'absent', 'late', 'excused') THEN
      RAISE EXCEPTION 'Invalid attendance status.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_existing
    FROM public.attendance_records
    WHERE session_id = p_session_id
      AND member_id = p_member_id
    FOR UPDATE;

    IF p_action = 'record' AND FOUND
      AND v_existing.attendance_status = p_attendance_status
      AND COALESCE(v_existing.notes, '') = COALESCE(v_notes, '') THEN
      RETURN pg_catalog.to_jsonb(v_existing);
    END IF;

    IF p_action = 'correct' AND FOUND
      AND v_existing.attendance_status = p_attendance_status
      AND COALESCE(v_existing.correction_reason, '') = v_notes THEN
      RAISE EXCEPTION 'Select a different status or reason to apply an attendance correction.' USING ERRCODE = '22023';
    END IF;

    v_previous_status := v_existing.attendance_status;
    v_check_in_time := CASE
      WHEN p_attendance_status IN ('present', 'late') THEN COALESCE(v_existing.check_in_time, now())
      ELSE NULL
    END;

    IF NOT FOUND THEN
      INSERT INTO public.attendance_records (
        session_id, member_id, attendance_status, check_in_time,
        recorded_by_profile_id, notes, correction_reason, updated_at
      ) VALUES (
        p_session_id, p_member_id, p_attendance_status, v_check_in_time,
        v_actor_id, v_notes, CASE WHEN p_action = 'correct' THEN v_notes ELSE NULL END, now()
      )
      RETURNING * INTO v_record;
    ELSE
      UPDATE public.attendance_records
      SET attendance_status = p_attendance_status,
          check_in_time = v_check_in_time,
          recorded_by_profile_id = v_actor_id,
          notes = COALESCE(v_notes, notes),
          correction_reason = CASE WHEN p_action = 'correct' THEN v_notes ELSE correction_reason END,
          updated_at = now()
      WHERE id = v_existing.id
      RETURNING * INTO v_record;
    END IF;

    INSERT INTO public.audit_logs (
      actor_profile_id, action, entity_type, entity_id, branch_id, details
    ) VALUES (
      v_actor_id,
      CASE
        WHEN p_action = 'correct' THEN 'attendance.corrected'
        WHEN v_previous_status IS NOT NULL THEN 'attendance.updated'
        ELSE 'attendance.recorded'
      END,
      'attendance_record',
      v_record.id,
      v_session.branch_id,
      pg_catalog.jsonb_build_object(
        'session_id', v_session.id,
        'session_title', v_session.title,
        'session_date', v_session.session_date,
        'session_status', v_session.status,
        'member_id', p_member_id,
        'member_name', pg_catalog.concat_ws(' ', v_member.first_name, v_member.last_name),
        'previous_status', v_previous_status,
        'new_status', p_attendance_status,
        'reason', v_notes
      )
    );

    RETURN pg_catalog.to_jsonb(v_record);

  ELSE
    RAISE EXCEPTION 'Unsupported attendance operation.' USING ERRCODE = '22023';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION private.manage_attendance(text, uuid, uuid, text, date, text, uuid, text, text) FROM PUBLIC, anon, service_role;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.manage_attendance(text, uuid, uuid, text, date, text, uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.manage_attendance(
  p_action text,
  p_session_id uuid DEFAULT NULL,
  p_branch_id uuid DEFAULT NULL,
  p_title text DEFAULT NULL,
  p_session_date date DEFAULT NULL,
  p_session_type text DEFAULT 'service',
  p_member_id uuid DEFAULT NULL,
  p_attendance_status text DEFAULT 'present',
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT private.manage_attendance(
    p_action, p_session_id, p_branch_id, p_title, p_session_date,
    p_session_type, p_member_id, p_attendance_status, p_notes
  );
$$;

REVOKE ALL ON FUNCTION public.manage_attendance(text, uuid, uuid, text, date, text, uuid, text, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.manage_attendance(text, uuid, uuid, text, date, text, uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION private.create_event_attendance_session(
  p_branch_id uuid,
  p_event_id uuid DEFAULT NULL,
  p_title text DEFAULT NULL,
  p_session_date date DEFAULT NULL,
  p_session_type text DEFAULT 'service',
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_actor public.profiles;
  v_event public.events;
  v_branch public.church_branches;
  v_session public.attendance_sessions;
  v_title text;
  v_session_date date;
  v_session_type text;
  v_notes text;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'An authenticated session is required.' USING ERRCODE = '42501';
  END IF;
  v_actor_id := private.current_profile_id();
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'An active linked church profile is required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_actor
  FROM public.profiles
  WHERE id = v_actor_id
    AND record_status = 'active'
    AND portal_access_status = 'active'
  FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'An active church portal profile is required.' USING ERRCODE = '42501';
  END IF;

  IF p_branch_id IS NULL THEN
    RAISE EXCEPTION 'A branch is required to create an attendance session.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_branch FROM public.church_branches WHERE id = p_branch_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The selected attendance branch does not exist.' USING ERRCODE = '23503';
  END IF;

  IF NOT private.has_permission('manage_attendance', p_branch_id) THEN
    RAISE EXCEPTION 'You do not have permission to create attendance sessions for this branch.' USING ERRCODE = '42501';
  END IF;

  v_notes := NULLIF(pg_catalog.btrim(COALESCE(p_notes, '')), '');
  IF v_notes IS NOT NULL AND pg_catalog.length(v_notes) > 500 THEN
    RAISE EXCEPTION 'Notes cannot exceed 500 characters.' USING ERRCODE = '22023';
  END IF;

  IF p_event_id IS NOT NULL THEN
    SELECT * INTO v_event FROM public.events WHERE id = p_event_id FOR KEY SHARE;
    IF NOT FOUND OR v_event.status = 'cancelled' THEN
      RAISE EXCEPTION 'The linked event could not be found or is cancelled.' USING ERRCODE = '23503';
    END IF;
    IF v_event.branch_id IS NOT NULL AND v_event.branch_id IS DISTINCT FROM p_branch_id THEN
      RAISE EXCEPTION 'The selected branch must match the linked branch event.' USING ERRCODE = '42501';
    END IF;
    IF v_event.branch_id IS NULL AND v_event.district_id IS NOT NULL AND v_branch.district_id IS DISTINCT FROM v_event.district_id THEN
      RAISE EXCEPTION 'The selected branch is outside the linked district event.' USING ERRCODE = '42501';
    END IF;
    v_title := COALESCE(NULLIF(pg_catalog.btrim(COALESCE(p_title, '')), ''), v_event.title);
    v_session_date := COALESCE(p_session_date, v_event.start_time::date);
    v_session_type := COALESCE(NULLIF(pg_catalog.btrim(COALESCE(p_session_type, '')), ''), 'event');

    SELECT * INTO v_session
    FROM public.attendance_sessions
    WHERE event_id = p_event_id
      AND session_date = v_session_date
      AND branch_id = p_branch_id;
    IF FOUND THEN
      RETURN pg_catalog.to_jsonb(v_session);
    END IF;
  ELSE
    v_title := NULLIF(pg_catalog.btrim(COALESCE(p_title, '')), '');
    v_session_date := COALESCE(p_session_date, CURRENT_DATE);
    v_session_type := COALESCE(NULLIF(pg_catalog.btrim(COALESCE(p_session_type, '')), ''), 'service');
  END IF;

  IF v_title IS NULL OR pg_catalog.length(v_title) > 160 THEN
    RAISE EXCEPTION 'Attendance session title is required and cannot exceed 160 characters.' USING ERRCODE = '22023';
  END IF;
  IF v_session_type NOT IN ('service', 'event', 'midweek', 'prayer', 'cell', 'ministry', 'outreach', 'conference', 'other') THEN
    RAISE EXCEPTION 'Unsupported attendance session type.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.attendance_sessions (
    branch_id, event_id, title, session_date, session_type, status, notes, created_by_profile_id
  ) VALUES (
    p_branch_id, p_event_id, v_title, v_session_date, v_session_type, 'open', v_notes, v_actor_id
  )
  RETURNING * INTO v_session;

  INSERT INTO public.audit_logs (
    actor_profile_id, action, entity_type, entity_id, branch_id, details
  ) VALUES (
    v_actor_id,
    'attendance.session_created',
    'attendance_session',
    v_session.id,
    v_session.branch_id,
    pg_catalog.jsonb_build_object(
      'title', v_session.title,
      'event_id', v_session.event_id,
      'session_date', v_session.session_date,
      'session_type', v_session.session_type,
      'notes', v_session.notes
    )
  );

  RETURN pg_catalog.to_jsonb(v_session);
END;
$$;

REVOKE ALL ON FUNCTION private.create_event_attendance_session(uuid, uuid, text, date, text, text) FROM PUBLIC, anon, service_role;

CREATE OR REPLACE FUNCTION public.create_event_attendance_session(
  p_branch_id uuid,
  p_event_id uuid DEFAULT NULL,
  p_title text DEFAULT NULL,
  p_session_date date DEFAULT NULL,
  p_session_type text DEFAULT 'service',
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.create_event_attendance_session(
    p_branch_id, p_event_id, p_title, p_session_date, p_session_type, p_notes
  );
$$;

REVOKE ALL ON FUNCTION public.create_event_attendance_session(uuid, uuid, text, date, text, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.create_event_attendance_session(uuid, uuid, text, date, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION private.get_attendance_audit_history(
  p_branch_id uuid DEFAULT NULL,
  p_session_id uuid DEFAULT NULL,
  p_limit integer DEFAULT 50
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_session public.attendance_sessions;
  v_target_branch_id uuid;
  v_limit integer;
  v_logs jsonb;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'An authenticated session is required.' USING ERRCODE = '42501';
  END IF;
  v_actor_id := private.current_profile_id();
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'An active linked church profile is required.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = v_actor_id AND record_status = 'active' AND portal_access_status = 'active'
  ) THEN
    RAISE EXCEPTION 'An active church portal profile is required.' USING ERRCODE = '42501';
  END IF;

  v_target_branch_id := p_branch_id;
  IF p_session_id IS NOT NULL THEN
    SELECT * INTO v_session FROM public.attendance_sessions WHERE id = p_session_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The attendance session could not be found.' USING ERRCODE = 'P0002';
    END IF;
    v_target_branch_id := v_session.branch_id;
  END IF;

  IF v_target_branch_id IS NOT NULL THEN
    IF NOT (
      private.has_permission('manage_attendance', v_target_branch_id)
      OR private.has_permission('view_attendance', v_target_branch_id)
      OR private.has_permission('view_audit_logs', v_target_branch_id)
    ) THEN
      RAISE EXCEPTION 'You do not have permission to view attendance audit history for this scope.' USING ERRCODE = '42501';
    END IF;
  ELSIF NOT EXISTS (
    SELECT 1
    FROM public.profile_role_assignments a
    JOIN public.roles r ON r.id = a.role_id AND r.is_active
    JOIN public.role_permissions rp ON rp.role_id = r.id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE a.profile_id = v_actor_id
      AND a.is_active
      AND a.assigned_at <= now()
      AND (a.expires_at IS NULL OR a.expires_at > now())
      AND p.key IN ('manage_attendance', 'view_attendance', 'view_audit_logs')
  ) THEN
    RAISE EXCEPTION 'You do not have permission to view attendance audit history.' USING ERRCODE = '42501';
  END IF;

  v_limit := LEAST(200, GREATEST(1, COALESCE(p_limit, 50)));

  SELECT COALESCE(jsonb_agg(row_obj ORDER BY created_at DESC), '[]'::jsonb)
  INTO v_logs
  FROM (
    SELECT
      al.created_at,
      jsonb_build_object(
        'id', al.id,
        'actor_profile_id', al.actor_profile_id,
        'actor_name', COALESCE(NULLIF(pg_catalog.concat_ws(' ', p.first_name, p.last_name), ''), 'System'),
        'action', al.action,
        'entity_type', al.entity_type,
        'entity_id', al.entity_id,
        'branch_id', al.branch_id,
        'details', al.details,
        'created_at', al.created_at
      ) AS row_obj
    FROM public.audit_logs al
    LEFT JOIN public.profiles p ON p.id = al.actor_profile_id
    WHERE (
        al.entity_type IN ('attendance_session', 'attendance_record')
        OR al.action = 'event.self_check_in'
      )
      AND (v_target_branch_id IS NULL OR al.branch_id = v_target_branch_id)
      AND (
        p_session_id IS NULL
        OR (al.entity_type = 'attendance_session' AND al.entity_id = p_session_id)
        OR (al.details->>'session_id' = p_session_id::text)
      )
      AND (
        private.has_permission('manage_attendance', al.branch_id)
        OR private.has_permission('view_attendance', al.branch_id)
        OR private.has_permission('view_audit_logs', al.branch_id)
      )
    ORDER BY al.created_at DESC
    LIMIT v_limit
  ) sub;

  RETURN v_logs;
END;
$$;

REVOKE ALL ON FUNCTION private.get_attendance_audit_history(uuid, uuid, integer) FROM PUBLIC, anon, service_role;

CREATE OR REPLACE FUNCTION public.get_attendance_audit_history(
  p_branch_id uuid DEFAULT NULL,
  p_session_id uuid DEFAULT NULL,
  p_limit integer DEFAULT 50
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.get_attendance_audit_history(p_branch_id, p_session_id, p_limit);
$$;

REVOKE ALL ON FUNCTION public.get_attendance_audit_history(uuid, uuid, integer) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.get_attendance_audit_history(uuid, uuid, integer) TO authenticated;

COMMIT;
