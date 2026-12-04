-- MEM-02: Separate staff directory writes from member self-service edits,
-- support legacy branch_id IS NULL updates by church-wide managers, allow
-- active contact reuse past archived records, and add server-side directory
-- pagination/search filtering.

-- 1. Exclude archived records from blocking recycled email/phone contacts.
-- Preserves generic error messages so cross-branch PII is never disclosed.
CREATE OR REPLACE FUNCTION private.assert_unique_profile_contacts(
  p_email text,
  p_phone text,
  p_exclude_profile_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  v_phone text;
BEGIN
  IF NULLIF(pg_catalog.btrim(COALESCE(p_email, '')), '') IS NOT NULL THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('scms:profile-email:' || pg_catalog.lower(pg_catalog.btrim(p_email)), 0)
    );

    IF EXISTS (
      SELECT 1
      FROM public.profiles AS p
      WHERE p.id IS DISTINCT FROM p_exclude_profile_id
        AND p.record_status = 'active'
        AND p.membership_status <> 'archived'
        AND pg_catalog.lower(pg_catalog.btrim(p.email)) = pg_catalog.lower(pg_catalog.btrim(p_email))
    ) THEN
      RAISE EXCEPTION 'A member with this email address is already registered.'
        USING ERRCODE = '23505';
    END IF;
  END IF;

  v_phone := pg_catalog.regexp_replace(COALESCE(p_phone, ''), '[^0-9+]', '', 'g');
  IF pg_catalog.length(v_phone) > 5 THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('scms:profile-phone:' || v_phone, 0)
    );

    IF EXISTS (
      SELECT 1
      FROM public.profiles AS p
      WHERE p.id IS DISTINCT FROM p_exclude_profile_id
        AND p.record_status = 'active'
        AND p.membership_status <> 'archived'
        AND pg_catalog.length(pg_catalog.regexp_replace(COALESCE(p.phone, ''), '[^0-9+]', '', 'g')) > 5
        AND pg_catalog.regexp_replace(COALESCE(p.phone, ''), '[^0-9+]', '', 'g') = v_phone
    ) THEN
      RAISE EXCEPTION 'A member with this phone number is already registered.'
        USING ERRCODE = '23505';
    END IF;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION private.assert_unique_profile_contacts(text, text, uuid)
  FROM PUBLIC, anon, authenticated;

-- 2. Allow church-wide manage_members managers to edit legacy branch_id IS NULL
-- records (and optionally assign their initial active home branch), while
-- still blocking branch/district-scoped managers and preserving transfer rules
-- whenever an existing branch_id is already set.
CREATE OR REPLACE FUNCTION public.update_member_profile(
  p_profile_id uuid,
  p_member jsonb
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor_profile_id uuid;
  v_existing public.profiles;
  v_candidate public.profiles;
  v_payload jsonb;
  v_profile public.profiles;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication is required to update a member.'
      USING ERRCODE = '42501';
  END IF;

  v_actor_profile_id := private.current_profile_id();
  IF v_actor_profile_id IS NULL THEN
    RAISE EXCEPTION 'The authenticated user is not linked to a church profile.'
      USING ERRCODE = '42501';
  END IF;

  IF p_profile_id IS NULL OR p_member IS NULL OR pg_catalog.jsonb_typeof(p_member) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'A member ID and JSON object of member changes are required.'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_object_keys(p_member) AS supplied(key_name)
    WHERE supplied.key_name <> ALL (ARRAY[
      'first_name','last_name','branch_id','email','phone','gender','avatar_url',
      'membership_date','membership_status','is_baptized','baptism_date',
      'baptized_by_profile_id','baptized_by_name_snapshot','date_of_birth',
      'marital_status','marriage_date'
    ]::text[])
  ) THEN
    RAISE EXCEPTION 'Member changes contain unsupported or protected fields.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_existing
  FROM public.profiles AS p
  WHERE p.id = p_profile_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member directory record not found.'
      USING ERRCODE = '23503';
  END IF;

  IF NOT private.has_permission('manage_members', v_existing.branch_id) THEN
    RAISE EXCEPTION 'You do not have permission to update this member in the assigned branch.'
      USING ERRCODE = '42501';
  END IF;

  v_payload := pg_catalog.to_jsonb(v_existing) || p_member;
  SELECT * INTO v_candidate
  FROM pg_catalog.jsonb_populate_record(v_existing, v_payload);

  IF v_candidate.branch_id IS DISTINCT FROM v_existing.branch_id THEN
    IF v_existing.branch_id IS NOT NULL THEN
      RAISE EXCEPTION 'A member branch can only be changed through the approved member transfer workflow.'
        USING ERRCODE = '42501';
    END IF;

    IF v_candidate.branch_id IS NOT NULL THEN
      IF NOT EXISTS (
        SELECT 1
        FROM public.church_branches AS b
        WHERE b.id = v_candidate.branch_id
          AND b.status = 'active'
      ) THEN
        RAISE EXCEPTION 'The selected branch does not exist or is inactive.'
          USING ERRCODE = '23503';
      END IF;

      IF NOT private.has_permission('manage_members', v_candidate.branch_id) THEN
        RAISE EXCEPTION 'You do not have permission to assign members to this branch.'
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  v_candidate.first_name := pg_catalog.btrim(COALESCE(v_candidate.first_name, ''));
  v_candidate.last_name := pg_catalog.btrim(COALESCE(v_candidate.last_name, ''));
  v_candidate.email := NULLIF(pg_catalog.lower(pg_catalog.btrim(COALESCE(v_candidate.email, ''))), '');
  v_candidate.phone := NULLIF(pg_catalog.btrim(COALESCE(v_candidate.phone, '')), '');

  IF v_candidate.first_name = '' OR v_candidate.last_name = ''
    OR pg_catalog.length(v_candidate.first_name) > 120
    OR pg_catalog.length(v_candidate.last_name) > 120 THEN
    RAISE EXCEPTION 'First name and last name are required and must not exceed 120 characters.'
      USING ERRCODE = '22023';
  END IF;

  IF v_candidate.email IS NOT NULL AND v_candidate.email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'Enter a valid email address.'
      USING ERRCODE = '22023';
  END IF;

  IF v_existing.auth_user_id IS NOT NULL AND v_candidate.email IS DISTINCT FROM v_existing.email THEN
    RAISE EXCEPTION 'A linked portal email must be changed through the portal account workflow.'
      USING ERRCODE = '42501';
  END IF;

  IF v_candidate.gender IS NOT NULL AND v_candidate.gender NOT IN ('male', 'female', 'other') THEN
    RAISE EXCEPTION 'Invalid gender value.'
      USING ERRCODE = '22023';
  END IF;

  IF v_candidate.membership_status NOT IN ('active', 'inactive', 'suspended', 'transferred', 'archived') THEN
    RAISE EXCEPTION 'Invalid membership status.'
      USING ERRCODE = '22023';
  END IF;

  IF v_candidate.membership_status = 'transferred'
    AND v_existing.membership_status IS DISTINCT FROM 'transferred' THEN
    RAISE EXCEPTION 'Member transfers must use the approved member transfer workflow.'
      USING ERRCODE = '42501';
  END IF;

  IF v_candidate.marital_status IS NOT NULL
    AND v_candidate.marital_status NOT IN ('Single', 'Married', 'Widowed', 'Divorced') THEN
    RAISE EXCEPTION 'Invalid marital status.'
      USING ERRCODE = '22023';
  END IF;

  IF v_candidate.date_of_birth IS NOT NULL AND v_candidate.date_of_birth > CURRENT_DATE THEN
    RAISE EXCEPTION 'Date of birth cannot be in the future.'
      USING ERRCODE = '22023';
  END IF;

  IF NOT v_candidate.is_baptized AND v_candidate.baptism_date IS NOT NULL THEN
    RAISE EXCEPTION 'A baptism date cannot be set when the member is not baptized.'
      USING ERRCODE = '22023';
  END IF;

  IF NOT v_candidate.is_baptized THEN
    v_candidate.baptized_by_profile_id := NULL;
    v_candidate.baptized_by_name_snapshot := NULL;
  END IF;

  IF v_candidate.marital_status IS DISTINCT FROM 'Married' THEN
    v_candidate.marriage_date := NULL;
  END IF;

  PERFORM private.assert_unique_profile_contacts(v_candidate.email, v_candidate.phone, p_profile_id);

  UPDATE public.profiles
  SET
    branch_id = v_candidate.branch_id,
    first_name = v_candidate.first_name,
    last_name = v_candidate.last_name,
    email = v_candidate.email,
    phone = v_candidate.phone,
    gender = v_candidate.gender,
    avatar_url = v_candidate.avatar_url,
    membership_date = v_candidate.membership_date,
    membership_status = v_candidate.membership_status,
    is_baptized = v_candidate.is_baptized,
    baptism_date = v_candidate.baptism_date,
    baptized_by_profile_id = v_candidate.baptized_by_profile_id,
    baptized_by_name_snapshot = v_candidate.baptized_by_name_snapshot,
    date_of_birth = v_candidate.date_of_birth,
    marital_status = v_candidate.marital_status,
    marriage_date = v_candidate.marriage_date,
    updated_at = now()
  WHERE id = p_profile_id
  RETURNING * INTO v_profile;

  RETURN v_profile;
END;
$function$;

REVOKE ALL ON FUNCTION public.update_member_profile(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_member_profile(uuid, jsonb) TO authenticated;

-- 3. Dedicated member self-service update RPC.
-- Strictly limited to personal and contact fields; membership milestones,
-- branch, role, portal, and auth fields are always rejected.
CREATE OR REPLACE FUNCTION public.update_self_profile(p_member jsonb)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor_profile_id uuid;
  v_existing public.profiles;
  v_candidate public.profiles;
  v_payload jsonb;
  v_profile public.profiles;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication is required to update your profile.'
      USING ERRCODE = '42501';
  END IF;

  v_actor_profile_id := private.current_profile_id();
  IF v_actor_profile_id IS NULL THEN
    RAISE EXCEPTION 'An active linked church profile is required.'
      USING ERRCODE = '42501';
  END IF;

  IF p_member IS NULL OR pg_catalog.jsonb_typeof(p_member) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Profile updates must be provided as a JSON object.'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_object_keys(p_member) AS supplied(key_name)
    WHERE supplied.key_name <> ALL (ARRAY[
      'first_name','last_name','phone','gender','avatar_url',
      'date_of_birth','marital_status','marriage_date'
    ]::text[])
  ) THEN
    RAISE EXCEPTION 'Self-service profile updates cannot modify membership, milestone, branch, role, or portal authentication fields.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_existing
  FROM public.profiles AS p
  WHERE p.id = v_actor_profile_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Church profile not found.'
      USING ERRCODE = '23503';
  END IF;

  v_payload := pg_catalog.to_jsonb(v_existing) || p_member;
  SELECT * INTO v_candidate
  FROM pg_catalog.jsonb_populate_record(v_existing, v_payload);

  v_candidate.first_name := pg_catalog.btrim(COALESCE(v_candidate.first_name, ''));
  v_candidate.last_name := pg_catalog.btrim(COALESCE(v_candidate.last_name, ''));
  v_candidate.phone := NULLIF(pg_catalog.btrim(COALESCE(v_candidate.phone, '')), '');

  IF v_candidate.first_name = '' OR v_candidate.last_name = ''
    OR pg_catalog.length(v_candidate.first_name) > 120
    OR pg_catalog.length(v_candidate.last_name) > 120 THEN
    RAISE EXCEPTION 'First name and last name are required and must not exceed 120 characters.'
      USING ERRCODE = '22023';
  END IF;

  IF v_candidate.gender IS NOT NULL AND v_candidate.gender NOT IN ('male', 'female', 'other') THEN
    RAISE EXCEPTION 'Invalid gender value.'
      USING ERRCODE = '22023';
  END IF;

  IF v_candidate.marital_status IS NOT NULL
    AND v_candidate.marital_status NOT IN ('Single', 'Married', 'Widowed', 'Divorced') THEN
    RAISE EXCEPTION 'Invalid marital status.'
      USING ERRCODE = '22023';
  END IF;

  IF v_candidate.date_of_birth IS NOT NULL AND v_candidate.date_of_birth > CURRENT_DATE THEN
    RAISE EXCEPTION 'Date of birth cannot be in the future.'
      USING ERRCODE = '22023';
  END IF;

  IF v_candidate.marital_status IS DISTINCT FROM 'Married' THEN
    v_candidate.marriage_date := NULL;
  END IF;

  PERFORM private.assert_unique_profile_contacts(NULL, v_candidate.phone, v_actor_profile_id);

  UPDATE public.profiles
  SET
    first_name = v_candidate.first_name,
    last_name = v_candidate.last_name,
    phone = v_candidate.phone,
    gender = v_candidate.gender,
    avatar_url = NULLIF(pg_catalog.btrim(COALESCE(v_candidate.avatar_url, '')), ''),
    date_of_birth = v_candidate.date_of_birth,
    marital_status = v_candidate.marital_status,
    marriage_date = v_candidate.marriage_date,
    updated_at = now()
  WHERE id = v_actor_profile_id
  RETURNING * INTO v_profile;

  RETURN v_profile;
END;
$function$;

REVOKE ALL ON FUNCTION public.update_self_profile(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_self_profile(jsonb) TO authenticated;

-- 4. Server-side paginated, scope-enforced directory search and filter API.
CREATE OR REPLACE FUNCTION public.search_member_directory(
  p_search text DEFAULT NULL,
  p_membership_status text DEFAULT NULL,
  p_portal_access text DEFAULT NULL,
  p_branch_id uuid DEFAULT NULL,
  p_district_id uuid DEFAULT NULL,
  p_standalone_only boolean DEFAULT false,
  p_baptism_filter text DEFAULT NULL,
  p_role_id uuid DEFAULT NULL,
  p_role_name text DEFAULT NULL,
  p_show_archived boolean DEFAULT false,
  p_limit integer DEFAULT 25,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor_profile_id uuid;
  v_search_like text;
  v_limit integer;
  v_offset integer;
  v_membership_filter text;
  v_portal_filter text;
  v_baptism_filter text;
  v_role_name_filter text;
  v_total_count bigint := 0;
  v_visible_total bigint := 0;
  v_portal_enabled_total bigint := 0;
  v_baptized_total bigint := 0;
  v_items jsonb := '[]'::jsonb;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication is required to view the member directory.'
      USING ERRCODE = '42501';
  END IF;

  v_actor_profile_id := private.current_profile_id();
  IF v_actor_profile_id IS NULL THEN
    RAISE EXCEPTION 'An active linked church profile is required.'
      USING ERRCODE = '42501';
  END IF;

  v_limit := LEAST(GREATEST(COALESCE(p_limit, 25), 1), 100);
  v_offset := GREATEST(COALESCE(p_offset, 0), 0);
  v_membership_filter := NULLIF(pg_catalog.btrim(COALESCE(p_membership_status, '')), '');
  IF v_membership_filter = 'all' THEN v_membership_filter := NULL; END IF;
  v_portal_filter := NULLIF(pg_catalog.btrim(COALESCE(p_portal_access, '')), '');
  IF v_portal_filter = 'all' THEN v_portal_filter := NULL; END IF;
  v_baptism_filter := NULLIF(pg_catalog.btrim(COALESCE(p_baptism_filter, '')), '');
  IF v_baptism_filter = 'all' THEN v_baptism_filter := NULL; END IF;
  v_role_name_filter := NULLIF(pg_catalog.btrim(COALESCE(p_role_name, '')), '');
  IF v_role_name_filter = 'all' THEN v_role_name_filter := NULL; END IF;

  IF NULLIF(pg_catalog.btrim(COALESCE(p_search, '')), '') IS NOT NULL THEN
    v_search_like := '%' || pg_catalog.regexp_replace(
      pg_catalog.lower(pg_catalog.btrim(p_search)),
      '([%_\\])',
      '\\\1',
      'g'
    ) || '%';
  ELSE
    v_search_like := NULL;
  END IF;

  SELECT
    COUNT(*) FILTER (WHERE p.record_status = 'active' AND p.membership_status <> 'archived'),
    COUNT(*) FILTER (WHERE p.record_status = 'active' AND p.membership_status <> 'archived' AND p.auth_user_id IS NOT NULL),
    COUNT(*) FILTER (WHERE p.record_status = 'active' AND p.membership_status <> 'archived' AND p.is_baptized)
  INTO v_visible_total, v_portal_enabled_total, v_baptized_total
  FROM public.profiles AS p
  WHERE p.id = v_actor_profile_id
     OR private.has_permission('view_members', p.branch_id)
     OR private.has_permission('manage_members', p.branch_id);

  WITH visible AS (
    SELECT
      p.id,
      p.auth_user_id,
      p.branch_id,
      p.first_name,
      p.last_name,
      p.email,
      p.phone,
      p.gender,
      p.avatar_url,
      p.portal_access_status,
      p.membership_status,
      p.membership_date,
      p.created_at,
      p.is_baptized,
      p.baptism_date,
      p.baptized_by_profile_id,
      p.baptized_by_name_snapshot,
      p.date_of_birth,
      p.marital_status,
      p.marriage_date,
      p.record_status,
      p.updated_at,
      b.district_id,
      COALESCE(
        (
          SELECT r.name
          FROM public.profile_role_assignments AS pra
          JOIN public.roles AS r ON r.id = pra.role_id AND r.is_active
          WHERE pra.profile_id = p.id
            AND pra.is_active
            AND pra.assigned_at <= now()
            AND (pra.expires_at IS NULL OR pra.expires_at > now())
          ORDER BY pra.assigned_at DESC
          LIMIT 1
        ),
        'member'
      ) AS resolved_primary_role
    FROM public.profiles AS p
    LEFT JOIN public.church_branches AS b ON b.id = p.branch_id
    WHERE (
      p.id = v_actor_profile_id
      OR private.has_permission('view_members', p.branch_id)
      OR private.has_permission('manage_members', p.branch_id)
    )
  ),
  filtered AS (
    SELECT *
    FROM visible AS v
    WHERE (
      CASE
        WHEN COALESCE(p_show_archived, false) THEN
          (v.membership_status = 'archived' OR v.record_status = 'archived')
        WHEN v_membership_filter = 'archived' THEN
          (v.membership_status = 'archived' OR v.record_status = 'archived')
        ELSE
          (v.record_status = 'active' AND v.membership_status <> 'archived')
      END
    )
    AND (v_membership_filter IS NULL OR v_membership_filter = 'archived' OR v.membership_status = v_membership_filter)
    AND (
      v_portal_filter IS NULL
      OR (v_portal_filter = 'enabled' AND v.auth_user_id IS NOT NULL)
      OR (v_portal_filter = 'disabled' AND v.auth_user_id IS NULL)
      OR (v_portal_filter IN ('not_invited', 'invited', 'active', 'suspended') AND v.portal_access_status = v_portal_filter)
    )
    AND (p_branch_id IS NULL OR v.branch_id = p_branch_id)
    AND (p_district_id IS NULL OR v.district_id = p_district_id)
    AND (NOT COALESCE(p_standalone_only, false) OR (v.branch_id IS NOT NULL AND v.district_id IS NULL))
    AND (
      v_baptism_filter IS NULL
      OR (v_baptism_filter = 'baptized' AND v.is_baptized)
      OR (v_baptism_filter = 'unbaptized' AND NOT v.is_baptized)
    )
    AND (
      p_role_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.profile_role_assignments AS pra
        JOIN public.roles AS r ON r.id = pra.role_id AND r.is_active
        WHERE pra.profile_id = v.id
          AND pra.role_id = p_role_id
          AND pra.is_active
          AND pra.assigned_at <= now()
          AND (pra.expires_at IS NULL OR pra.expires_at > now())
      )
    )
    AND (
      v_role_name_filter IS NULL
      OR v.resolved_primary_role = v_role_name_filter
      OR EXISTS (
        SELECT 1
        FROM public.profile_role_assignments AS pra
        JOIN public.roles AS r ON r.id = pra.role_id AND r.is_active
        WHERE pra.profile_id = v.id
          AND r.name = v_role_name_filter
          AND pra.is_active
          AND pra.assigned_at <= now()
          AND (pra.expires_at IS NULL OR pra.expires_at > now())
      )
    )
    AND (
      v_search_like IS NULL
      OR pg_catalog.lower(COALESCE(v.first_name, '') || ' ' || COALESCE(v.last_name, '')) LIKE v_search_like ESCAPE '\'
      OR pg_catalog.lower(COALESCE(v.email, '')) LIKE v_search_like ESCAPE '\'
      OR pg_catalog.lower(COALESCE(v.phone, '')) LIKE v_search_like ESCAPE '\'
    )
  ),
  counted AS (
    SELECT COUNT(*) AS cnt FROM filtered
  ),
  paged AS (
    SELECT *
    FROM filtered
    ORDER BY pg_catalog.lower(COALESCE(first_name, '')) ASC,
             pg_catalog.lower(COALESCE(last_name, '')) ASC,
             id ASC
    LIMIT v_limit
    OFFSET v_offset
  )
  SELECT
    (SELECT cnt FROM counted),
    COALESCE(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', paged.id,
          'auth_user_id', paged.auth_user_id,
          'branch_id', paged.branch_id,
          'first_name', paged.first_name,
          'last_name', paged.last_name,
          'email', paged.email,
          'phone', paged.phone,
          'gender', paged.gender,
          'avatar_url', paged.avatar_url,
          'portal_access_status', paged.portal_access_status,
          'membership_status', paged.membership_status,
          'membership_date', paged.membership_date,
          'created_at', paged.created_at,
          'is_baptized', paged.is_baptized,
          'baptism_date', paged.baptism_date,
          'baptized_by_profile_id', paged.baptized_by_profile_id,
          'baptized_by_name_snapshot', paged.baptized_by_name_snapshot,
          'date_of_birth', paged.date_of_birth,
          'marital_status', paged.marital_status,
          'marriage_date', paged.marriage_date,
          'record_status', paged.record_status,
          'updated_at', paged.updated_at,
          'primary_role', paged.resolved_primary_role
        )
        ORDER BY pg_catalog.lower(COALESCE(paged.first_name, '')) ASC,
                 pg_catalog.lower(COALESCE(paged.last_name, '')) ASC,
                 paged.id ASC
      ),
      '[]'::jsonb
    )
  INTO v_total_count, v_items
  FROM paged;

  RETURN pg_catalog.jsonb_build_object(
    'items', v_items,
    'total_count', v_total_count,
    'visible_total', v_visible_total,
    'portal_enabled_total', v_portal_enabled_total,
    'baptized_total', v_baptized_total,
    'limit', v_limit,
    'offset', v_offset
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.search_member_directory(text, text, text, uuid, uuid, boolean, text, uuid, text, boolean, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_member_directory(text, text, text, uuid, uuid, boolean, text, uuid, text, boolean, integer, integer)
  TO authenticated;
