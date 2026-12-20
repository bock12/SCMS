-- Fix district-scope authorization checks for public contact inquiries.
-- private.actor_can_view_contact_inquiry and public.update_public_contact_inquiry
-- previously passed a branch's district_id to private.has_permission(key, branch_id),
-- which only matches branch IDs and therefore denied legitimate district-scoped roles.
-- Switch those district checks to private.has_district_permission(key, district_id)
-- while keeping confidential pastoral boundaries, unassigned-district isolation,
-- standalone/church-wide guards, and function grants unchanged.

CREATE OR REPLACE FUNCTION private.actor_can_view_contact_inquiry(
  p_inquiry public.public_contact_inquiries,
  p_branch_district_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := private.current_profile_id();
BEGIN
  IF v_actor_id IS NULL THEN
    RETURN false;
  END IF;

  IF private.is_super_admin() THEN
    RETURN true;
  END IF;

  IF p_inquiry.confidentiality_tier = 'pastoral_confidential'
     OR p_inquiry.category IN ('prayer', 'pastoral_care') THEN
    RETURN (
      p_inquiry.assigned_to_profile_id = v_actor_id
      OR private.has_permission('view_private_prayer_requests', NULL)
      OR (
        p_inquiry.branch_id IS NOT NULL AND (
          private.has_permission('view_private_prayer_requests', p_inquiry.branch_id)
          OR (
            p_branch_district_id IS NOT NULL
            AND private.has_district_permission('view_private_prayer_requests', p_branch_district_id)
          )
        )
      )
    );
  END IF;

  RETURN (
    p_inquiry.assigned_to_profile_id = v_actor_id
    OR private.has_permission('manage_branches', NULL)
    OR private.has_permission('manage_members', NULL)
    OR private.has_permission('view_members', NULL)
    OR private.has_permission('view_private_prayer_requests', NULL)
    OR (
      p_inquiry.branch_id IS NOT NULL AND (
        private.has_permission('manage_branches', p_inquiry.branch_id)
        OR private.has_permission('manage_members', p_inquiry.branch_id)
        OR private.has_permission('view_members', p_inquiry.branch_id)
        OR private.has_permission('view_private_prayer_requests', p_inquiry.branch_id)
        OR (
          p_branch_district_id IS NOT NULL AND (
            private.has_district_permission('manage_branches', p_branch_district_id)
            OR private.has_district_permission('manage_members', p_branch_district_id)
            OR private.has_district_permission('view_members', p_branch_district_id)
            OR private.has_district_permission('view_private_prayer_requests', p_branch_district_id)
          )
        )
      )
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION private.actor_can_view_contact_inquiry(public.public_contact_inquiries, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.update_public_contact_inquiry(
  p_inquiry_id uuid,
  p_status text DEFAULT NULL,
  p_assigned_to_profile_id uuid DEFAULT NULL,
  p_clear_assignee boolean DEFAULT false,
  p_staff_notes text DEFAULT NULL,
  p_response_summary text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_inquiry public.public_contact_inquiries;
  v_branch public.church_branches;
  v_actor_id uuid := private.current_profile_id();
  v_is_confidential boolean;
  v_can_manage_pastoral boolean;
  v_can_manage_standard boolean;
  v_status text := nullif(pg_catalog.lower(pg_catalog.btrim(coalesce(p_status, ''))), '');
  v_notes text;
  v_summary text;
  v_assignee_id uuid;
  v_assignee_name text;
  v_responder_name text;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.' USING ERRCODE = '42501';
  END IF;

  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'An active linked church profile is required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_inquiry
  FROM public.public_contact_inquiries
  WHERE id = p_inquiry_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This contact enquiry could not be found.' USING ERRCODE = '23503';
  END IF;

  IF v_inquiry.branch_id IS NOT NULL THEN
    SELECT * INTO v_branch
    FROM public.church_branches
    WHERE id = v_inquiry.branch_id;
  END IF;

  v_is_confidential := (
    v_inquiry.confidentiality_tier = 'pastoral_confidential'
    OR v_inquiry.category IN ('prayer', 'pastoral_care')
  );

  v_can_manage_pastoral := (
    private.is_super_admin()
    OR private.has_permission('view_private_prayer_requests', NULL)
    OR (
      v_inquiry.branch_id IS NOT NULL AND (
        private.has_permission('view_private_prayer_requests', v_inquiry.branch_id)
        OR (
          v_branch.district_id IS NOT NULL
          AND private.has_district_permission('view_private_prayer_requests', v_branch.district_id)
        )
      )
    )
  );

  v_can_manage_standard := (
    v_can_manage_pastoral
    OR private.has_permission('manage_branches', NULL)
    OR private.has_permission('manage_members', NULL)
    OR (
      v_inquiry.branch_id IS NOT NULL AND (
        private.has_permission('manage_branches', v_inquiry.branch_id)
        OR private.has_permission('manage_members', v_inquiry.branch_id)
        OR (
          v_branch.district_id IS NOT NULL AND (
            private.has_district_permission('manage_branches', v_branch.district_id)
            OR private.has_district_permission('manage_members', v_branch.district_id)
          )
        )
      )
    )
  );

  IF v_is_confidential THEN
    IF NOT v_can_manage_pastoral AND v_inquiry.assigned_to_profile_id IS DISTINCT FROM v_actor_id THEN
      RAISE EXCEPTION 'Confidential pastoral and prayer enquiries can only be stewarded by authorized pastoral leaders.'
        USING ERRCODE = '42501';
    END IF;
  ELSIF NOT v_can_manage_standard AND v_inquiry.assigned_to_profile_id IS DISTINCT FROM v_actor_id THEN
    RAISE EXCEPTION 'You do not have permission to update this contact enquiry.' USING ERRCODE = '42501';
  END IF;

  IF v_status IS NOT NULL AND v_status NOT IN ('new', 'in_progress', 'responded', 'archived') THEN
    RAISE EXCEPTION 'Invalid enquiry workflow status.' USING ERRCODE = '22023';
  END IF;

  IF p_staff_notes IS NOT NULL THEN
    v_notes := nullif(pg_catalog.btrim(p_staff_notes), '');
    IF v_notes IS NOT NULL AND pg_catalog.length(v_notes) > 2000 THEN
      RAISE EXCEPTION 'Internal staff notes cannot exceed 2000 characters.' USING ERRCODE = '22023';
    END IF;
  ELSE
    v_notes := v_inquiry.staff_notes;
  END IF;

  IF p_response_summary IS NOT NULL THEN
    v_summary := nullif(pg_catalog.btrim(p_response_summary), '');
    IF v_summary IS NOT NULL AND pg_catalog.length(v_summary) > 2000 THEN
      RAISE EXCEPTION 'Response summary cannot exceed 2000 characters.' USING ERRCODE = '22023';
    END IF;
  ELSE
    v_summary := v_inquiry.response_summary;
  END IF;

  IF coalesce(p_clear_assignee, false) THEN
    IF v_is_confidential AND NOT v_can_manage_pastoral THEN
      RAISE EXCEPTION 'Only authorized pastoral leaders can reassign confidential pastoral enquiries.'
        USING ERRCODE = '42501';
    END IF;
    IF NOT v_is_confidential AND NOT v_can_manage_standard THEN
      RAISE EXCEPTION 'You do not have permission to reassign this contact enquiry.'
        USING ERRCODE = '42501';
    END IF;
    v_assignee_id := NULL;
  ELSIF p_assigned_to_profile_id IS NOT NULL THEN
    IF v_is_confidential AND NOT v_can_manage_pastoral THEN
      RAISE EXCEPTION 'Only authorized pastoral leaders can assign confidential pastoral enquiries.'
        USING ERRCODE = '42501';
    END IF;
    IF NOT v_is_confidential AND NOT v_can_manage_standard THEN
      RAISE EXCEPTION 'You do not have permission to assign this contact enquiry.'
        USING ERRCODE = '42501';
    END IF;

    IF v_is_confidential THEN
      IF NOT private.profile_has_scoped_permission_target(
        p_assigned_to_profile_id,
        ARRAY['view_private_prayer_requests'],
        v_inquiry.branch_id
      ) THEN
        RAISE EXCEPTION 'Confidential pastoral enquiries can only be assigned to an active pastor or Super Admin within scope.'
          USING ERRCODE = '22023';
      END IF;
    ELSE
      IF NOT private.profile_has_scoped_permission_target(
        p_assigned_to_profile_id,
        ARRAY['manage_branches', 'manage_members', 'view_members', 'view_private_prayer_requests'],
        v_inquiry.branch_id
      ) THEN
        RAISE EXCEPTION 'Selected assignee must have an active authorized church staff or pastoral role for this campus.'
          USING ERRCODE = '22023';
      END IF;
    END IF;

    v_assignee_id := p_assigned_to_profile_id;
  ELSE
    v_assignee_id := v_inquiry.assigned_to_profile_id;
  END IF;

  UPDATE public.public_contact_inquiries
  SET status = coalesce(v_status, status),
      assigned_to_profile_id = v_assignee_id,
      staff_notes = v_notes,
      response_summary = v_summary,
      responded_at = CASE
        WHEN coalesce(v_status, status) = 'responded' AND v_inquiry.responded_at IS NULL THEN now()
        ELSE v_inquiry.responded_at
      END,
      responded_by_profile_id = CASE
        WHEN coalesce(v_status, status) = 'responded' AND v_inquiry.responded_by_profile_id IS NULL THEN v_actor_id
        ELSE v_inquiry.responded_by_profile_id
      END,
      updated_at = now()
  WHERE id = p_inquiry_id
  RETURNING * INTO v_inquiry;

  SELECT nullif(pg_catalog.btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), '')
  INTO v_assignee_name
  FROM public.profiles p
  WHERE p.id = v_inquiry.assigned_to_profile_id;

  SELECT nullif(pg_catalog.btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), '')
  INTO v_responder_name
  FROM public.profiles p
  WHERE p.id = v_inquiry.responded_by_profile_id;

  RETURN jsonb_build_object(
    'id', v_inquiry.id,
    'reference_code', v_inquiry.reference_code,
    'full_name', v_inquiry.full_name,
    'email', v_inquiry.email,
    'phone', v_inquiry.phone,
    'category', v_inquiry.category,
    'confidentiality_tier', v_inquiry.confidentiality_tier,
    'branch_id', v_inquiry.branch_id,
    'branch_name', v_branch.name,
    'subject', v_inquiry.subject,
    'message', v_inquiry.message,
    'status', v_inquiry.status,
    'assigned_to_profile_id', v_inquiry.assigned_to_profile_id,
    'assigned_to_name', v_assignee_name,
    'staff_notes', v_inquiry.staff_notes,
    'response_summary', v_inquiry.response_summary,
    'responded_at', v_inquiry.responded_at,
    'responded_by_profile_id', v_inquiry.responded_by_profile_id,
    'responded_by_name', v_responder_name,
    'created_at', v_inquiry.created_at,
    'updated_at', v_inquiry.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_public_contact_inquiry(uuid, text, uuid, boolean, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_public_contact_inquiry(uuid, text, uuid, boolean, text, text)
  TO authenticated;
