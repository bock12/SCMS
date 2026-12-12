-- CORE-MIN-001: Complete Cells & Home Fellowship Groups protected database APIs,
-- history-preserving ministry self-departure, and module audit logging.

ALTER TABLE public.cells
  ADD COLUMN IF NOT EXISTS meeting_time text;

ALTER TABLE public.cells ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cell_members ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.cells FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.cells TO authenticated;

REVOKE ALL ON TABLE public.cell_members FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.cell_members TO authenticated;

DROP POLICY IF EXISTS cells_scoped_read ON public.cells;
CREATE POLICY cells_scoped_read
ON public.cells
FOR SELECT TO authenticated
USING (
  (
    status = 'active'
    AND (
      private.can_access_branch(branch_id)
      OR private.has_permission('view_members', branch_id)
    )
  )
  OR private.has_permission('manage_ministries', branch_id)
  OR private.has_permission('manage_branches', branch_id)
  OR private.has_permission('manage_members', branch_id)
);

DROP POLICY IF EXISTS cell_members_scoped_read ON public.cell_members;
CREATE POLICY cell_members_scoped_read
ON public.cell_members
FOR SELECT TO authenticated
USING (
  private.can_access_branch(branch_id)
  OR private.has_permission('view_members', branch_id)
  OR private.has_permission('manage_ministries', branch_id)
  OR private.has_permission('manage_branches', branch_id)
  OR private.has_permission('manage_members', branch_id)
  OR member_id = private.current_profile_id()
);

-- =========================================================================
-- 1. Protected Cell / Home Group Definition Management RPC
-- =========================================================================
CREATE OR REPLACE FUNCTION private.manage_cell(
  p_action text,
  p_cell_id uuid DEFAULT NULL,
  p_branch_id uuid DEFAULT NULL,
  p_name text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_location text DEFAULT NULL,
  p_meeting_day text DEFAULT NULL,
  p_meeting_time text DEFAULT NULL,
  p_leader_id uuid DEFAULT NULL,
  p_status text DEFAULT NULL
)
RETURNS public.cells
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_profile_id uuid;
  v_cell public.cells;
  v_old_leader_id uuid;
  v_leader public.profiles;
  v_branch_id uuid;
  v_name text;
  v_description text;
  v_location text;
  v_meeting_day text;
  v_meeting_time text;
  v_next_status text;
  v_action text := lower(pg_catalog.btrim(coalesce(p_action, '')));
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.' USING ERRCODE = '42501';
  END IF;

  v_actor_profile_id := private.current_profile_id();
  IF v_actor_profile_id IS NULL THEN
    RAISE EXCEPTION 'An active linked church profile is required.' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles actor
    WHERE actor.id = v_actor_profile_id
      AND actor.record_status = 'active'
      AND actor.portal_access_status = 'active'
  ) THEN
    RAISE EXCEPTION 'An active church portal profile is required.' USING ERRCODE = '42501';
  END IF;

  IF v_action NOT IN ('create', 'update', 'archive', 'reactivate') THEN
    RAISE EXCEPTION 'Unsupported cell operation.' USING ERRCODE = '22023';
  END IF;

  IF v_action = 'create' THEN
    IF p_branch_id IS NULL THEN
      RAISE EXCEPTION 'A branch is required for every cell group.' USING ERRCODE = '22023';
    END IF;
    v_branch_id := p_branch_id;

    IF NOT (
      private.has_permission('manage_ministries', v_branch_id)
      OR private.has_permission('manage_branches', v_branch_id)
    ) THEN
      RAISE EXCEPTION 'You do not have permission to create cell groups in this branch.' USING ERRCODE = '42501';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.church_branches branch
      WHERE branch.id = v_branch_id AND branch.status = 'active'
    ) THEN
      RAISE EXCEPTION 'The selected branch is unavailable or inactive.' USING ERRCODE = '23503';
    END IF;

    v_name := pg_catalog.btrim(coalesce(p_name, ''));
    IF pg_catalog.length(v_name) NOT BETWEEN 2 AND 120 THEN
      RAISE EXCEPTION 'Cell name must contain between 2 and 120 characters.' USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.cells existing
      WHERE existing.branch_id = v_branch_id
        AND lower(pg_catalog.btrim(existing.name)) = lower(v_name)
    ) THEN
      RAISE EXCEPTION 'A cell with this name already exists in the selected branch.' USING ERRCODE = '23505';
    END IF;

    v_next_status := coalesce(nullif(lower(pg_catalog.btrim(p_status)), ''), 'active');
    IF v_next_status NOT IN ('active', 'inactive') THEN
      RAISE EXCEPTION 'Invalid initial cell status.' USING ERRCODE = '22023';
    END IF;

    IF p_leader_id IS NOT NULL THEN
      SELECT * INTO v_leader
      FROM public.profiles member
      WHERE member.id = p_leader_id
        AND member.record_status = 'active'
        AND member.membership_status = 'active';
      IF NOT FOUND THEN
        RAISE EXCEPTION 'The selected cell leader must be an active congregation member.' USING ERRCODE = '23503';
      END IF;
      IF v_leader.branch_id IS DISTINCT FROM v_branch_id THEN
        RAISE EXCEPTION 'The selected cell leader must belong to the cell branch.' USING ERRCODE = '23514';
      END IF;
      IF EXISTS (
        SELECT 1
        FROM public.cell_members cm
        WHERE cm.member_id = p_leader_id
          AND cm.branch_id = v_branch_id
          AND cm.status = 'active'
      ) THEN
        RAISE EXCEPTION 'This member already belongs to another active cell in this branch.' USING ERRCODE = '23505';
      END IF;
    END IF;

    v_description := nullif(pg_catalog.btrim(coalesce(p_description, '')), '');
    v_location := nullif(pg_catalog.btrim(coalesce(p_location, '')), '');
    v_meeting_day := nullif(pg_catalog.btrim(coalesce(p_meeting_day, '')), '');
    v_meeting_time := nullif(pg_catalog.btrim(coalesce(p_meeting_time, '')), '');

    INSERT INTO public.cells (
      branch_id, name, description, location, meeting_day, meeting_time, leader_id, status
    )
    VALUES (
      v_branch_id,
      v_name,
      v_description,
      v_location,
      v_meeting_day,
      v_meeting_time,
      p_leader_id,
      v_next_status
    )
    RETURNING * INTO v_cell;

    IF p_leader_id IS NOT NULL THEN
      INSERT INTO public.cell_members (
        cell_id, member_id, branch_id, role, joined_at, status
      )
      VALUES (
        v_cell.id, p_leader_id, v_branch_id, 'leader', CURRENT_DATE, 'active'
      );
    END IF;

    INSERT INTO public.audit_logs (
      actor_profile_id, action, entity_type, entity_id, branch_id, details
    )
    VALUES (
      v_actor_profile_id,
      'cell.created',
      'cell',
      v_cell.id,
      v_cell.branch_id,
      pg_catalog.jsonb_build_object(
        'name', v_cell.name,
        'location', v_cell.location,
        'meeting_day', v_cell.meeting_day,
        'meeting_time', v_cell.meeting_time,
        'leader_id', v_cell.leader_id,
        'status', v_cell.status
      )
    );

    RETURN v_cell;
  END IF;

  IF p_cell_id IS NULL THEN
    RAISE EXCEPTION 'A cell identifier is required.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_cell
  FROM public.cells
  WHERE id = p_cell_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The selected cell group could not be found.' USING ERRCODE = '23503';
  END IF;

  v_branch_id := v_cell.branch_id;
  IF NOT (
    private.has_permission('manage_ministries', v_branch_id)
    OR private.has_permission('manage_branches', v_branch_id)
  ) THEN
    RAISE EXCEPTION 'You do not have permission to manage this cell group.' USING ERRCODE = '42501';
  END IF;

  IF v_action = 'archive' THEN
    IF v_cell.status = 'archived' THEN
      RETURN v_cell;
    END IF;

    UPDATE public.cells
    SET status = 'archived',
        updated_at = now()
    WHERE id = v_cell.id
    RETURNING * INTO v_cell;

    INSERT INTO public.audit_logs (
      actor_profile_id, action, entity_type, entity_id, branch_id, details
    )
    VALUES (
      v_actor_profile_id,
      'cell.archived',
      'cell',
      v_cell.id,
      v_cell.branch_id,
      pg_catalog.jsonb_build_object('name', v_cell.name)
    );

    RETURN v_cell;
  END IF;

  IF v_action = 'reactivate' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.church_branches branch
      WHERE branch.id = v_branch_id AND branch.status = 'active'
    ) THEN
      RAISE EXCEPTION 'Cannot reactivate a cell under an inactive or archived branch.' USING ERRCODE = '23503';
    END IF;

    IF v_cell.leader_id IS NOT NULL AND NOT EXISTS (
      SELECT 1
      FROM public.profiles member
      WHERE member.id = v_cell.leader_id
        AND member.record_status = 'active'
        AND member.membership_status = 'active'
        AND member.branch_id = v_branch_id
    ) THEN
      UPDATE public.cells
      SET leader_id = NULL,
          status = 'active',
          updated_at = now()
      WHERE id = v_cell.id
      RETURNING * INTO v_cell;
    ELSE
      UPDATE public.cells
      SET status = 'active',
          updated_at = now()
      WHERE id = v_cell.id
      RETURNING * INTO v_cell;
    END IF;

    INSERT INTO public.audit_logs (
      actor_profile_id, action, entity_type, entity_id, branch_id, details
    )
    VALUES (
      v_actor_profile_id,
      'cell.reactivated',
      'cell',
      v_cell.id,
      v_cell.branch_id,
      pg_catalog.jsonb_build_object('name', v_cell.name)
    );

    RETURN v_cell;
  END IF;

  -- Action = 'update'
  IF v_cell.status = 'archived' THEN
    RAISE EXCEPTION 'Archived cell groups cannot be edited directly. Reactivate the cell first.' USING ERRCODE = '23503';
  END IF;

  v_name := coalesce(nullif(pg_catalog.btrim(p_name), ''), v_cell.name);
  IF pg_catalog.length(v_name) NOT BETWEEN 2 AND 120 THEN
    RAISE EXCEPTION 'Cell name must contain between 2 and 120 characters.' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.cells existing
    WHERE existing.branch_id = v_branch_id
      AND existing.id <> v_cell.id
      AND lower(pg_catalog.btrim(existing.name)) = lower(v_name)
  ) THEN
    RAISE EXCEPTION 'A cell with this name already exists in the selected branch.' USING ERRCODE = '23505';
  END IF;

  v_next_status := coalesce(nullif(lower(pg_catalog.btrim(p_status)), ''), v_cell.status);
  IF v_next_status NOT IN ('active', 'inactive') THEN
    RAISE EXCEPTION 'Invalid cell status update.' USING ERRCODE = '22023';
  END IF;

  IF p_leader_id IS NOT NULL THEN
    SELECT * INTO v_leader
    FROM public.profiles member
    WHERE member.id = p_leader_id
      AND member.record_status = 'active'
      AND member.membership_status = 'active';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The selected cell leader must be an active congregation member.' USING ERRCODE = '23503';
    END IF;
    IF v_leader.branch_id IS DISTINCT FROM v_branch_id THEN
      RAISE EXCEPTION 'The selected cell leader must belong to the cell branch.' USING ERRCODE = '23514';
    END IF;
    IF EXISTS (
      SELECT 1
      FROM public.cell_members cm
      WHERE cm.member_id = p_leader_id
        AND cm.branch_id = v_branch_id
        AND cm.status = 'active'
        AND cm.cell_id <> v_cell.id
    ) THEN
      RAISE EXCEPTION 'This member already belongs to another active cell in this branch.' USING ERRCODE = '23505';
    END IF;
  END IF;

  v_old_leader_id := v_cell.leader_id;
  v_description := CASE WHEN p_description IS NULL THEN v_cell.description ELSE nullif(pg_catalog.btrim(p_description), '') END;
  v_location := CASE WHEN p_location IS NULL THEN v_cell.location ELSE nullif(pg_catalog.btrim(p_location), '') END;
  v_meeting_day := CASE WHEN p_meeting_day IS NULL THEN v_cell.meeting_day ELSE nullif(pg_catalog.btrim(p_meeting_day), '') END;
  v_meeting_time := CASE WHEN p_meeting_time IS NULL THEN v_cell.meeting_time ELSE nullif(pg_catalog.btrim(p_meeting_time), '') END;

  UPDATE public.cells
  SET name = v_name,
      description = v_description,
      location = v_location,
      meeting_day = v_meeting_day,
      meeting_time = v_meeting_time,
      leader_id = p_leader_id,
      status = v_next_status,
      updated_at = now()
  WHERE id = v_cell.id
  RETURNING * INTO v_cell;

  IF v_old_leader_id IS DISTINCT FROM p_leader_id AND v_old_leader_id IS NOT NULL THEN
    UPDATE public.cell_members
    SET role = 'member'
    WHERE cell_id = v_cell.id
      AND member_id = v_old_leader_id
      AND role = 'leader'
      AND status = 'active';
  END IF;

  IF p_leader_id IS NOT NULL THEN
    INSERT INTO public.cell_members (
      cell_id, member_id, branch_id, role, joined_at, status
    )
    VALUES (
      v_cell.id, p_leader_id, v_branch_id, 'leader', CURRENT_DATE, 'active'
    )
    ON CONFLICT (cell_id, member_id)
    DO UPDATE SET
      role = 'leader',
      status = 'active',
      joined_at = CASE WHEN public.cell_members.status = 'active' THEN public.cell_members.joined_at ELSE CURRENT_DATE END;
  END IF;

  INSERT INTO public.audit_logs (
    actor_profile_id, action, entity_type, entity_id, branch_id, details
  )
  VALUES (
    v_actor_profile_id,
    'cell.updated',
    'cell',
    v_cell.id,
    v_cell.branch_id,
    pg_catalog.jsonb_build_object(
      'name', v_cell.name,
      'previous_leader_id', v_old_leader_id,
      'leader_id', v_cell.leader_id,
      'status', v_cell.status
    )
  );

  RETURN v_cell;
END;
$$;

REVOKE ALL ON FUNCTION private.manage_cell(text, uuid, uuid, text, text, text, text, text, uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.manage_cell(
  p_action text,
  p_cell_id uuid DEFAULT NULL,
  p_branch_id uuid DEFAULT NULL,
  p_name text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_location text DEFAULT NULL,
  p_meeting_day text DEFAULT NULL,
  p_meeting_time text DEFAULT NULL,
  p_leader_id uuid DEFAULT NULL,
  p_status text DEFAULT NULL
)
RETURNS public.cells
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.manage_cell(
    p_action, p_cell_id, p_branch_id, p_name, p_description,
    p_location, p_meeting_day, p_meeting_time, p_leader_id, p_status
  );
$$;

REVOKE ALL ON FUNCTION public.manage_cell(text, uuid, uuid, text, text, text, text, text, uuid, text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.manage_cell(text, uuid, uuid, text, text, text, text, text, uuid, text)
  TO authenticated;

-- =========================================================================
-- 2. Protected Cell Roster Membership RPC
-- =========================================================================
CREATE OR REPLACE FUNCTION private.manage_cell_member(
  p_action text,
  p_cell_id uuid,
  p_member_id uuid,
  p_role text DEFAULT 'member',
  p_status text DEFAULT 'active'
)
RETURNS public.cell_members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_profile_id uuid;
  v_cell public.cells;
  v_member public.profiles;
  v_existing public.cell_members;
  v_entry public.cell_members;
  v_action text := lower(pg_catalog.btrim(coalesce(p_action, '')));
  v_role text := coalesce(nullif(lower(pg_catalog.btrim(p_role)), ''), 'member');
  v_status text := coalesce(nullif(lower(pg_catalog.btrim(p_status)), ''), 'active');
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.' USING ERRCODE = '42501';
  END IF;

  v_actor_profile_id := private.current_profile_id();
  IF v_actor_profile_id IS NULL THEN
    RAISE EXCEPTION 'An active linked church profile is required.' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles actor
    WHERE actor.id = v_actor_profile_id
      AND actor.record_status = 'active'
      AND actor.portal_access_status = 'active'
  ) THEN
    RAISE EXCEPTION 'An active church portal profile is required.' USING ERRCODE = '42501';
  END IF;

  IF v_action NOT IN ('assign', 'update', 'deactivate') THEN
    RAISE EXCEPTION 'Unsupported cell roster operation.' USING ERRCODE = '22023';
  END IF;

  IF p_cell_id IS NULL OR p_member_id IS NULL THEN
    RAISE EXCEPTION 'A cell group and congregation member are required.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_cell
  FROM public.cells
  WHERE id = p_cell_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The selected cell group could not be found.' USING ERRCODE = '23503';
  END IF;

  IF NOT (
    private.has_permission('manage_ministries', v_cell.branch_id)
    OR private.has_permission('manage_members', v_cell.branch_id)
    OR private.has_permission('manage_branches', v_cell.branch_id)
  ) THEN
    RAISE EXCEPTION 'You do not have permission to manage this cell roster.' USING ERRCODE = '42501';
  END IF;

  IF v_role NOT IN ('member', 'assistant_leader', 'leader') THEN
    RAISE EXCEPTION 'Invalid cell role.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_existing
  FROM public.cell_members
  WHERE cell_id = p_cell_id
    AND member_id = p_member_id
  FOR UPDATE;

  IF v_action = 'assign' THEN
    IF v_cell.status <> 'active' THEN
      RAISE EXCEPTION 'Members can only be assigned to active cell groups.' USING ERRCODE = '23503';
    END IF;

    SELECT * INTO v_member
    FROM public.profiles
    WHERE id = p_member_id
      AND record_status = 'active'
      AND membership_status = 'active';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Only active congregation members can be assigned to a cell.' USING ERRCODE = '23503';
    END IF;

    IF v_member.branch_id IS DISTINCT FROM v_cell.branch_id THEN
      RAISE EXCEPTION 'Members can only belong to cells within their assigned branch.' USING ERRCODE = '23514';
    END IF;

    IF v_existing.id IS NOT NULL AND v_existing.status = 'active' THEN
      RAISE EXCEPTION 'This member is already active in this cell group.' USING ERRCODE = '23505';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.cell_members cm
      WHERE cm.member_id = p_member_id
        AND cm.branch_id = v_cell.branch_id
        AND cm.status = 'active'
        AND cm.cell_id <> p_cell_id
    ) THEN
      RAISE EXCEPTION 'This member is already active in another cell within this branch.' USING ERRCODE = '23505';
    END IF;

    IF v_role = 'leader' AND v_cell.leader_id IS DISTINCT FROM p_member_id THEN
      IF v_cell.leader_id IS NOT NULL THEN
        UPDATE public.cell_members
        SET role = 'member'
        WHERE cell_id = p_cell_id
          AND member_id = v_cell.leader_id
          AND role = 'leader'
          AND status = 'active';
      END IF;
      UPDATE public.cells
      SET leader_id = p_member_id,
          updated_at = now()
      WHERE id = p_cell_id;
    END IF;

    INSERT INTO public.cell_members (
      cell_id, member_id, branch_id, role, joined_at, status
    )
    VALUES (
      p_cell_id, p_member_id, v_cell.branch_id, v_role, CURRENT_DATE, 'active'
    )
    ON CONFLICT (cell_id, member_id)
    DO UPDATE SET
      role = v_role,
      status = 'active',
      joined_at = CURRENT_DATE
    RETURNING * INTO v_entry;

    INSERT INTO public.audit_logs (
      actor_profile_id, action, entity_type, entity_id, branch_id, details
    )
    VALUES (
      v_actor_profile_id,
      'cell.member_assigned',
      'cell_member',
      v_entry.id,
      v_cell.branch_id,
      pg_catalog.jsonb_build_object(
        'cell_id', p_cell_id,
        'member_id', p_member_id,
        'role', v_entry.role,
        'status', v_entry.status
      )
    );

    RETURN v_entry;
  ELSIF v_action = 'update' THEN
    IF v_existing.id IS NULL THEN
      RAISE EXCEPTION 'The cell membership record could not be found.' USING ERRCODE = '23503';
    END IF;
    IF v_cell.status <> 'active' THEN
      RAISE EXCEPTION 'Cannot update cell membership for an inactive or archived cell.' USING ERRCODE = '23503';
    END IF;
    IF v_status NOT IN ('active', 'inactive') THEN
      RAISE EXCEPTION 'Invalid cell membership status.' USING ERRCODE = '22023';
    END IF;

    IF v_status = 'active' THEN
      SELECT * INTO v_member
      FROM public.profiles
      WHERE id = p_member_id
        AND record_status = 'active'
        AND membership_status = 'active';
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Suspended or archived congregation members cannot remain active on a cell roster.' USING ERRCODE = '23503';
      END IF;
      IF v_member.branch_id IS DISTINCT FROM v_cell.branch_id THEN
        RAISE EXCEPTION 'Active cell members must belong to the cell branch.' USING ERRCODE = '23514';
      END IF;
      IF EXISTS (
        SELECT 1
        FROM public.cell_members cm
        WHERE cm.member_id = p_member_id
          AND cm.branch_id = v_cell.branch_id
          AND cm.status = 'active'
          AND cm.cell_id <> p_cell_id
      ) THEN
        RAISE EXCEPTION 'This member is already active in another cell within this branch.' USING ERRCODE = '23505';
      END IF;
    END IF;

    IF v_status = 'active' AND v_role = 'leader' THEN
      IF v_cell.leader_id IS NOT NULL AND v_cell.leader_id IS DISTINCT FROM p_member_id THEN
        UPDATE public.cell_members
        SET role = 'member'
        WHERE cell_id = p_cell_id
          AND member_id = v_cell.leader_id
          AND role = 'leader'
          AND status = 'active';
      END IF;
      UPDATE public.cells
      SET leader_id = p_member_id,
          updated_at = now()
      WHERE id = p_cell_id;
    ELSIF v_cell.leader_id = p_member_id AND (v_status <> 'active' OR v_role <> 'leader') THEN
      UPDATE public.cells
      SET leader_id = NULL,
          updated_at = now()
      WHERE id = p_cell_id;
    END IF;

    UPDATE public.cell_members
    SET role = v_role,
        status = v_status
    WHERE id = v_existing.id
    RETURNING * INTO v_entry;

    INSERT INTO public.audit_logs (
      actor_profile_id, action, entity_type, entity_id, branch_id, details
    )
    VALUES (
      v_actor_profile_id,
      'cell.member_updated',
      'cell_member',
      v_entry.id,
      v_cell.branch_id,
      pg_catalog.jsonb_build_object(
        'cell_id', p_cell_id,
        'member_id', p_member_id,
        'role', v_entry.role,
        'status', v_entry.status
      )
    );

    RETURN v_entry;
  ELSE
    -- Action = 'deactivate'
    IF v_existing.id IS NULL THEN
      RAISE EXCEPTION 'The cell membership record could not be found.' USING ERRCODE = '23503';
    END IF;
    IF v_cell.status = 'archived' THEN
      RAISE EXCEPTION 'Cannot modify membership of an archived cell.' USING ERRCODE = '23503';
    END IF;

    IF v_cell.leader_id = p_member_id THEN
      UPDATE public.cells
      SET leader_id = NULL,
          updated_at = now()
      WHERE id = p_cell_id;
    END IF;

    UPDATE public.cell_members
    SET status = 'inactive',
        role = CASE WHEN role = 'leader' THEN 'member' ELSE role END
    WHERE id = v_existing.id
    RETURNING * INTO v_entry;

    INSERT INTO public.audit_logs (
      actor_profile_id, action, entity_type, entity_id, branch_id, details
    )
    VALUES (
      v_actor_profile_id,
      'cell.member_deactivated',
      'cell_member',
      v_entry.id,
      v_cell.branch_id,
      pg_catalog.jsonb_build_object(
        'cell_id', p_cell_id,
        'member_id', p_member_id
      )
    );

    RETURN v_entry;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION private.manage_cell_member(text, uuid, uuid, text, text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.manage_cell_member(
  p_action text,
  p_cell_id uuid,
  p_member_id uuid,
  p_role text DEFAULT 'member',
  p_status text DEFAULT 'active'
)
RETURNS public.cell_members
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.manage_cell_member(p_action, p_cell_id, p_member_id, p_role, p_status);
$$;

REVOKE ALL ON FUNCTION public.manage_cell_member(text, uuid, uuid, text, text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.manage_cell_member(text, uuid, uuid, text, text)
  TO authenticated;

-- =========================================================================
-- 3. History-Preserving Member Self-Departure from Ministry Roster
-- =========================================================================
CREATE OR REPLACE FUNCTION private.leave_ministry_membership(
  p_ministry_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS public.ministry_members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_member_id uuid;
  v_member public.profiles;
  v_ministry public.ministries;
  v_assignment public.ministry_members;
  v_reason text := nullif(pg_catalog.btrim(coalesce(p_reason, '')), '');
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.' USING ERRCODE = '42501';
  END IF;

  v_member_id := private.current_profile_id();
  IF v_member_id IS NULL THEN
    RAISE EXCEPTION 'An active linked church member profile is required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_member
  FROM public.profiles
  WHERE id = v_member_id
    AND auth_user_id = (SELECT auth.uid())
    AND record_status = 'active'
    AND portal_access_status = 'active';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'An active portal member profile is required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_ministry
  FROM public.ministries
  WHERE id = p_ministry_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The selected ministry does not exist.' USING ERRCODE = '23503';
  END IF;

  IF v_ministry.status = 'archived' THEN
    RAISE EXCEPTION 'Cannot leave an archived ministry.' USING ERRCODE = '23503';
  END IF;

  IF v_ministry.leader_id = v_member_id THEN
    RAISE EXCEPTION 'Please arrange a replacement ministry leader before stepping down.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.ministry_members
  SET status = 'inactive'
  WHERE ministry_id = p_ministry_id
    AND member_id = v_member_id
    AND status IN ('active', 'on_leave', 'in_training')
  RETURNING * INTO v_assignment;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'You do not have an active assignment on this ministry roster.' USING ERRCODE = '23503';
  END IF;

  INSERT INTO public.audit_logs (
    actor_profile_id, action, entity_type, entity_id, branch_id, details
  )
  VALUES (
    v_member_id,
    'ministry.member_left',
    'ministry_member',
    v_assignment.id,
    v_ministry.branch_id,
    pg_catalog.jsonb_build_object(
      'ministry_id', p_ministry_id,
      'ministry_name', v_ministry.name,
      'reason', v_reason
    )
  );

  RETURN v_assignment;
END;
$$;

REVOKE ALL ON FUNCTION private.leave_ministry_membership(uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.leave_ministry_membership(
  p_ministry_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS public.ministry_members
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.leave_ministry_membership(p_ministry_id, p_reason);
$$;

REVOKE ALL ON FUNCTION public.leave_ministry_membership(uuid, text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.leave_ministry_membership(uuid, text)
  TO authenticated;
