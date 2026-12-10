-- PUBLIC-CONTACT-001: Public visitor contact inquiry submission and pastoral/admin follow-up workflow

BEGIN;

CREATE TABLE IF NOT EXISTS public.public_contact_inquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code text NOT NULL UNIQUE,
  full_name text NOT NULL,
  email text NOT NULL,
  phone text,
  category text NOT NULL DEFAULT 'general'
    CHECK (category IN ('general', 'prayer', 'first_visit', 'pastoral_care', 'membership', 'media_events')),
  branch_id uuid REFERENCES public.church_branches(id) ON DELETE SET NULL,
  subject text,
  message text NOT NULL,
  status text NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'in_progress', 'responded', 'archived')),
  assigned_to_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  staff_notes text,
  response_summary text,
  responded_at timestamptz,
  responded_by_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_public_contact_inquiries_status_created
  ON public.public_contact_inquiries (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_public_contact_inquiries_branch_created
  ON public.public_contact_inquiries (branch_id, created_at DESC);

-- Strict privacy boundary: anonymous/public callers may only submit via RPC and never query visitor PII
ALTER TABLE public.public_contact_inquiries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.public_contact_inquiries FROM PUBLIC, anon, authenticated;

-- 1. Public visitor submission RPC (no portal login required)
CREATE OR REPLACE FUNCTION public.submit_public_contact_inquiry(
  p_full_name text,
  p_email text,
  p_phone text DEFAULT NULL,
  p_category text DEFAULT 'general',
  p_branch_id uuid DEFAULT NULL,
  p_subject text DEFAULT NULL,
  p_message text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_full_name text := pg_catalog.btrim(coalesce(p_full_name, ''));
  v_email text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_email, '')));
  v_phone text := nullif(pg_catalog.btrim(coalesce(p_phone, '')), '');
  v_category text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_category, 'general')));
  v_subject text := nullif(pg_catalog.btrim(coalesce(p_subject, '')), '');
  v_message text := pg_catalog.btrim(coalesce(p_message, ''));
  v_branch_name text := NULL;
  v_ref_code text := '';
  v_created public.public_contact_inquiries;
BEGIN
  IF pg_catalog.length(v_full_name) < 2 OR pg_catalog.length(v_full_name) > 120 THEN
    RAISE EXCEPTION 'Please enter your full name (2 to 120 characters).' USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.length(v_email) < 5 OR pg_catalog.length(v_email) > 160 OR v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Please enter a valid email address.' USING ERRCODE = '22023';
  END IF;

  IF v_phone IS NOT NULL AND pg_catalog.length(v_phone) > 40 THEN
    RAISE EXCEPTION 'Phone number cannot exceed 40 characters.' USING ERRCODE = '22023';
  END IF;

  IF v_category NOT IN ('general', 'prayer', 'first_visit', 'pastoral_care', 'membership', 'media_events') THEN
    RAISE EXCEPTION 'Choose a valid enquiry topic.' USING ERRCODE = '22023';
  END IF;

  IF v_subject IS NOT NULL AND pg_catalog.length(v_subject) > 140 THEN
    RAISE EXCEPTION 'Subject cannot exceed 140 characters.' USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.length(v_message) < 5 OR pg_catalog.length(v_message) > 3000 THEN
    RAISE EXCEPTION 'Please enter a message between 5 and 3000 characters.' USING ERRCODE = '22023';
  END IF;

  IF p_branch_id IS NOT NULL THEN
    SELECT b.name INTO v_branch_name
    FROM public.church_branches b
    WHERE b.id = p_branch_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'The selected branch could not be found.' USING ERRCODE = '23503';
    END IF;
  END IF;

  v_ref_code := 'FHBC-' || pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(gen_random_uuid()::text, '-', ''), 1, 8));

  INSERT INTO public.public_contact_inquiries (
    reference_code,
    full_name,
    email,
    phone,
    category,
    branch_id,
    subject,
    message,
    status
  ) VALUES (
    v_ref_code,
    v_full_name,
    v_email,
    v_phone,
    v_category,
    p_branch_id,
    v_subject,
    v_message,
    'new'
  )
  RETURNING * INTO v_created;

  RETURN jsonb_build_object(
    'inquiry_id', v_created.id,
    'reference_code', v_created.reference_code,
    'status', v_created.status,
    'category', v_created.category,
    'branch_id', v_created.branch_id,
    'branch_name', v_branch_name,
    'submitted_at', v_created.created_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_public_contact_inquiry(text, text, text, text, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_public_contact_inquiry(text, text, text, text, uuid, text, text) TO anon, authenticated;

-- 2. Scoped Admin / Pastoral Inbox Read RPC
CREATE OR REPLACE FUNCTION public.list_public_contact_inquiries(
  p_status text DEFAULT NULL,
  p_branch_id uuid DEFAULT NULL,
  p_category text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_status text := nullif(pg_catalog.lower(pg_catalog.btrim(coalesce(p_status, ''))), '');
  v_category text := nullif(pg_catalog.lower(pg_catalog.btrim(coalesce(p_category, ''))), '');
  v_rows jsonb := '[]'::jsonb;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.' USING ERRCODE = '42501';
  END IF;

  IF private.current_profile_id() IS NULL THEN
    RAISE EXCEPTION 'An active linked church profile is required.' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    private.is_super_admin() OR
    EXISTS (
      SELECT 1
      FROM public.profile_role_assignments pra
      JOIN public.roles r ON r.id = pra.role_id AND r.is_active
      JOIN public.role_permissions rp ON rp.role_id = r.id
      JOIN public.permissions p ON p.id = rp.permission_id
      WHERE pra.profile_id = private.current_profile_id()
        AND pra.is_active
        AND coalesce(pra.assigned_at, now()) <= now()
        AND (pra.expires_at IS NULL OR pra.expires_at > now())
        AND p.key IN ('manage_members', 'manage_branches', 'view_members')
    )
  ) THEN
    RAISE EXCEPTION 'You do not have permission to view church contact enquiries.' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(jsonb_agg(item_row), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT jsonb_build_object(
      'id', i.id,
      'reference_code', i.reference_code,
      'full_name', i.full_name,
      'email', i.email,
      'phone', i.phone,
      'category', i.category,
      'branch_id', i.branch_id,
      'branch_name', b.name,
      'subject', i.subject,
      'message', i.message,
      'status', i.status,
      'assigned_to_profile_id', i.assigned_to_profile_id,
      'assigned_to_name', nullif(pg_catalog.btrim(coalesce(ap.first_name, '') || ' ' || coalesce(ap.last_name, '')), ''),
      'staff_notes', i.staff_notes,
      'response_summary', i.response_summary,
      'responded_at', i.responded_at,
      'responded_by_profile_id', i.responded_by_profile_id,
      'responded_by_name', nullif(pg_catalog.btrim(coalesce(rp.first_name, '') || ' ' || coalesce(rp.last_name, '')), ''),
      'created_at', i.created_at,
      'updated_at', i.updated_at
    ) AS item_row
    FROM public.public_contact_inquiries i
    LEFT JOIN public.church_branches b ON b.id = i.branch_id
    LEFT JOIN public.profiles ap ON ap.id = i.assigned_to_profile_id
    LEFT JOIN public.profiles rp ON rp.id = i.responded_by_profile_id
    WHERE (v_status IS NULL OR i.status = v_status)
      AND (p_branch_id IS NULL OR i.branch_id = p_branch_id)
      AND (v_category IS NULL OR i.category = v_category)
      AND (
        private.is_super_admin() OR
        private.has_permission('manage_branches', NULL) OR
        private.has_permission('manage_members', NULL) OR
        private.has_permission('view_members', NULL) OR
        (
          i.branch_id IS NOT NULL AND (
            private.has_permission('manage_branches', i.branch_id) OR
            private.has_permission('manage_members', i.branch_id) OR
            private.has_permission('view_members', i.branch_id) OR
            (
              b.district_id IS NOT NULL AND (
                private.has_permission('manage_branches', b.district_id) OR
                private.has_permission('manage_members', b.district_id) OR
                private.has_permission('view_members', b.district_id)
              )
            )
          )
        )
      )
    ORDER BY
      CASE i.status
        WHEN 'new' THEN 0
        WHEN 'in_progress' THEN 1
        WHEN 'responded' THEN 2
        ELSE 3
      END,
      i.created_at DESC
  ) ordered_rows;

  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.list_public_contact_inquiries(text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_public_contact_inquiries(text, uuid, text) TO authenticated;

-- 3. Scoped Admin / Pastoral Follow-up Update RPC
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

  IF NOT (
    private.is_super_admin() OR
    private.has_permission('manage_branches', NULL) OR
    private.has_permission('manage_members', NULL) OR
    (
      v_inquiry.branch_id IS NOT NULL AND (
        private.has_permission('manage_branches', v_inquiry.branch_id) OR
        private.has_permission('manage_members', v_inquiry.branch_id) OR
        (
          v_branch.district_id IS NOT NULL AND (
            private.has_permission('manage_branches', v_branch.district_id) OR
            private.has_permission('manage_members', v_branch.district_id)
          )
        )
      )
    )
  ) THEN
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

  IF p_clear_assignee THEN
    v_assignee_id := NULL;
  ELSIF p_assigned_to_profile_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_assigned_to_profile_id AND coalesce(p.record_status, 'active') <> 'archived') THEN
      RAISE EXCEPTION 'Selected assignee profile does not exist.' USING ERRCODE = '23503';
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

REVOKE ALL ON FUNCTION public.update_public_contact_inquiry(uuid, text, uuid, boolean, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_public_contact_inquiry(uuid, text, uuid, boolean, text, text) TO authenticated;

-- 4. Church-wide Admin Delete RPC
CREATE OR REPLACE FUNCTION public.delete_public_contact_inquiry(p_inquiry_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_deleted integer := 0;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.' USING ERRCODE = '42501';
  END IF;

  IF private.current_profile_id() IS NULL THEN
    RAISE EXCEPTION 'An active linked church profile is required.' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    private.is_super_admin() OR
    private.has_permission('manage_branches', NULL) OR
    private.has_permission('manage_members', NULL)
  ) THEN
    RAISE EXCEPTION 'Church-wide administrative permission is required to delete contact enquiries.' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.public_contact_inquiries WHERE id = p_inquiry_id;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  RETURN v_deleted > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_public_contact_inquiry(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_public_contact_inquiry(uuid) TO authenticated;

COMMIT;
