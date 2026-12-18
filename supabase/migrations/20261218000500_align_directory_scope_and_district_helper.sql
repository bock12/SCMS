-- Batch #3: Align member directory scoping with real role scopes and consolidate
-- duplicate district permission helper functions.
-- 1. Consolidate private.has_permission_for_district(text, uuid) onto
--    private.has_district_permission(text, uuid) while preserving its exact NULL
--    semantics (returns false when p_district_id IS NULL) and grants.
-- 2. Align profiles_scoped_read and public.search_member_directory so church-wide
--    admins (holding view_members/manage_members at church scope) and district
--    admins (holding view_members/manage_members at district scope) can read and
--    filter across their actual authorized scope — matching create_member_profile
--    and update_member_profile.
-- 3. Branch-scoped managers and plain members remain strictly isolated to their
--    own authorized branch(es); intentional super_admin-only boundaries (role
--    governance, role permissions, Website CMS, public audio/branding) remain
--    unchanged.

CREATE OR REPLACE FUNCTION private.has_permission_for_district(
  p_permission_key text,
  p_district_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p_district_id IS NOT NULL
    AND private.has_district_permission(p_permission_key, p_district_id);
$$;

REVOKE ALL ON FUNCTION private.has_permission_for_district(text, uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION private.has_permission_for_district(text, uuid)
  TO authenticated;

DROP POLICY IF EXISTS profiles_scoped_read ON public.profiles;
CREATE POLICY profiles_scoped_read
ON public.profiles
FOR SELECT
TO authenticated
USING (
  id = private.current_profile_id()
  OR private.is_super_admin()
  OR private.has_permission('view_members', NULL)
  OR private.has_permission('manage_members', NULL)
  OR (
    branch_id IS NOT NULL
    AND (
      private.has_permission('view_members', branch_id)
      OR private.has_permission('manage_members', branch_id)
    )
  )
);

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
  v_actor_branch_id uuid;
  v_is_super_admin boolean := false;
  v_has_church_member_scope boolean := false;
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

  v_actor_branch_id := private.current_profile_branch_id();
  v_is_super_admin := private.is_super_admin();
  v_has_church_member_scope := v_is_super_admin
    OR private.has_permission('view_members', NULL)
    OR private.has_permission('manage_members', NULL);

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
  WHERE (
    v_has_church_member_scope
    OR p.id = v_actor_profile_id
    OR (
      p.branch_id IS NOT NULL
      AND (
        private.has_permission('view_members', p.branch_id)
        OR private.has_permission('manage_members', p.branch_id)
      )
    )
    OR (
      v_actor_branch_id IS NOT NULL
      AND p.branch_id = v_actor_branch_id
      AND p.record_status = 'active'
      AND p.membership_status <> 'archived'
    )
  );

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
      (
        v_has_church_member_scope
        OR (
          p.branch_id IS NOT NULL
          AND (
            private.has_permission('view_members', p.branch_id)
            OR private.has_permission('manage_members', p.branch_id)
          )
        )
      ) AS can_manage_row,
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
      v_has_church_member_scope
      OR p.id = v_actor_profile_id
      OR (
        p.branch_id IS NOT NULL
        AND (
          private.has_permission('view_members', p.branch_id)
          OR private.has_permission('manage_members', p.branch_id)
        )
      )
      OR (
        v_actor_branch_id IS NOT NULL
        AND p.branch_id = v_actor_branch_id
        AND p.record_status = 'active'
        AND p.membership_status <> 'archived'
      )
    )
  ),
  filtered AS (
    SELECT *
    FROM visible AS v
    WHERE (
      CASE
        WHEN COALESCE(p_show_archived, false) OR v_membership_filter = 'archived' THEN
          (v.can_manage_row AND (v.membership_status = 'archived' OR v.record_status = 'archived'))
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
          'date_of_birth', CASE WHEN paged.can_manage_row OR paged.id = v_actor_profile_id THEN paged.date_of_birth ELSE NULL END,
          'marital_status', CASE WHEN paged.can_manage_row OR paged.id = v_actor_profile_id THEN paged.marital_status ELSE NULL END,
          'marriage_date', CASE WHEN paged.can_manage_row OR paged.id = v_actor_profile_id THEN paged.marriage_date ELSE NULL END,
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
