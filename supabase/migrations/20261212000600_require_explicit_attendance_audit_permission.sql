-- CORE-ATT-001 security correction: attendance visibility does not imply audit-history access.
-- Audit history requires manage_attendance or the explicit view_audit_logs permission.
BEGIN;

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
      OR false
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
      AND p.key IN ('manage_attendance', 'view_audit_logs')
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
        OR false
        OR private.has_permission('view_audit_logs', al.branch_id)
      )
    ORDER BY al.created_at DESC
    LIMIT v_limit
  ) sub;

  RETURN v_logs;
END;
$$;

REVOKE ALL ON FUNCTION private.get_attendance_audit_history(uuid, uuid, integer) FROM PUBLIC, anon, service_role;

COMMIT;
