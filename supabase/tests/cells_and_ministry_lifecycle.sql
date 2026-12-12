-- CORE-MIN-001 regression coverage:
-- Cells & Home Fellowship Groups protected database APIs, portal-less leadership
-- separation from RBAC, single-active-cell-per-branch enforcement, direct DML
-- denial, audit logging, and history-preserving ministry self-departure.
BEGIN;

SELECT set_config(
  'scms.min001_super_auth_id',
  (
    SELECT p.auth_user_id::text
    FROM public.profiles p
    JOIN public.profile_role_assignments a ON a.profile_id = p.id AND a.is_active
    JOIN public.roles r ON r.id = a.role_id AND r.is_active
    JOIN public.role_permissions rp ON rp.role_id = r.id
    JOIN public.permissions perm ON perm.id = rp.permission_id AND perm.key = 'manage_ministries'
    WHERE p.auth_user_id IS NOT NULL
      AND p.portal_access_status = 'active'
      AND p.record_status = 'active'
      AND a.scope_type = 'church'
    ORDER BY CASE r.name WHEN 'super_admin' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END
    LIMIT 1
  ),
  true
);

SELECT set_config(
  'scms.min001_super_profile_id',
  (SELECT id::text FROM public.profiles WHERE auth_user_id = current_setting('scms.min001_super_auth_id')::uuid LIMIT 1),
  true
);

SELECT set_config(
  'scms.min001_branch1_id',
  (SELECT branch_id::text FROM public.profiles WHERE id = current_setting('scms.min001_super_profile_id')::uuid),
  true
);

DO $preflight$
BEGIN
  IF NULLIF(current_setting('scms.min001_super_auth_id', true), '') IS NULL
    OR NULLIF(current_setting('scms.min001_super_profile_id', true), '') IS NULL
    OR NULLIF(current_setting('scms.min001_branch1_id', true), '') IS NULL THEN
    RAISE EXCEPTION 'CORE-MIN-001 tests require an active church-wide manage_ministries actor with a branch.';
  END IF;
END;
$preflight$;

DO $fixtures$
DECLARE
  v_branch_1 uuid := current_setting('scms.min001_branch1_id')::uuid;
  v_branch_2 uuid := gen_random_uuid();
  v_mgr_auth_id uuid := gen_random_uuid();
  v_mgr_profile_id uuid := gen_random_uuid();
  v_member_auth_id uuid := gen_random_uuid();
  v_member_profile_id uuid := gen_random_uuid();
  v_leader_auth_id uuid := gen_random_uuid();
  v_leader_profile_id uuid := gen_random_uuid();
  v_portalless_1_id uuid := gen_random_uuid();
  v_portalless_2_id uuid := gen_random_uuid();
  v_suspended_id uuid := gen_random_uuid();
  v_branch2_member_id uuid := gen_random_uuid();
  v_ministry_id uuid := gen_random_uuid();
  v_admin_role_id uuid;
  v_member_role_id uuid;
BEGIN
  SELECT id INTO v_admin_role_id FROM public.roles WHERE name = 'admin' AND is_active LIMIT 1;
  SELECT id INTO v_member_role_id FROM public.roles WHERE name = 'member' AND is_active LIMIT 1;

  INSERT INTO public.church_branches (id, name, code, country, status)
  VALUES (
    v_branch_2,
    'MIN-001 Second Branch',
    'MN2' || upper(substr(replace(v_branch_2::text, '-', ''), 1, 5)),
    'Sierra Leone',
    'active'
  );

  -- Branch-1 scoped manager
  INSERT INTO auth.users (id, email, email_confirmed_at, raw_app_meta_data)
  VALUES (v_mgr_auth_id, 'min001-mgr@example.invalid', now(), '{}'::jsonb);

  INSERT INTO public.profiles (
    id, auth_user_id, branch_id, first_name, last_name, email,
    membership_date, membership_status, portal_access_status, record_status
  ) VALUES (
    v_mgr_profile_id, v_mgr_auth_id, v_branch_1, 'MIN001', 'Branch Manager',
    'min001-mgr@example.invalid', CURRENT_DATE, 'active', 'active', 'active'
  );

  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  VALUES (v_mgr_profile_id, v_admin_role_id, 'branch', v_branch_1, true);

  -- Regular portal member (unauthorized for admin cell/ministry management)
  INSERT INTO auth.users (id, email, email_confirmed_at, raw_app_meta_data)
  VALUES (v_member_auth_id, 'min001-member@example.invalid', now(), '{}'::jsonb);

  INSERT INTO public.profiles (
    id, auth_user_id, branch_id, first_name, last_name, email,
    membership_date, membership_status, portal_access_status, record_status
  ) VALUES (
    v_member_profile_id, v_member_auth_id, v_branch_1, 'MIN001', 'Portal Member',
    'min001-member@example.invalid', CURRENT_DATE, 'active', 'active', 'active'
  );

  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  VALUES (v_member_profile_id, v_member_role_id, 'branch', v_branch_1, true);

  -- Portal user assigned as ministry leader
  INSERT INTO auth.users (id, email, email_confirmed_at, raw_app_meta_data)
  VALUES (v_leader_auth_id, 'min001-leader@example.invalid', now(), '{}'::jsonb);

  INSERT INTO public.profiles (
    id, auth_user_id, branch_id, first_name, last_name, email,
    membership_date, membership_status, portal_access_status, record_status
  ) VALUES (
    v_leader_profile_id, v_leader_auth_id, v_branch_1, 'MIN001', 'Ministry Leader',
    'min001-leader@example.invalid', CURRENT_DATE, 'active', 'active', 'active'
  );

  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  VALUES (v_leader_profile_id, v_member_role_id, 'branch', v_branch_1, true);

  -- Portal-less active congregation members in Branch 1
  INSERT INTO public.profiles (
    id, auth_user_id, branch_id, first_name, last_name,
    membership_date, membership_status, portal_access_status, record_status
  ) VALUES
    (v_portalless_1_id, NULL, v_branch_1, 'MIN001', 'Cell Leader NoPortal', CURRENT_DATE, 'active', 'not_invited', 'active'),
    (v_portalless_2_id, NULL, v_branch_1, 'MIN001', 'Cell Member Two', CURRENT_DATE, 'active', 'not_invited', 'active'),
    (v_suspended_id, NULL, v_branch_1, 'MIN001', 'Suspended Member', CURRENT_DATE, 'suspended', 'not_invited', 'active'),
    (v_branch2_member_id, NULL, v_branch_2, 'MIN001', 'Branch2 Member', CURRENT_DATE, 'active', 'not_invited', 'active');

  -- Active Branch-1 ministry for self-departure tests
  INSERT INTO public.ministries (id, branch_id, name, entity_type, status, leader_id, member_count)
  VALUES (v_ministry_id, v_branch_1, 'MIN001 Outreach Team ' || gen_random_uuid()::text, 'department', 'active', v_leader_profile_id, 2);

  INSERT INTO public.ministry_members (ministry_id, member_id, role_title, duty, status, created_by_profile_id)
  VALUES
    (v_ministry_id, v_leader_profile_id, 'Department Leader', 'Oversight', 'active', v_mgr_profile_id),
    (v_ministry_id, v_member_profile_id, 'Outreach Volunteer', 'Community visits', 'active', v_mgr_profile_id);

  PERFORM set_config('scms.min001_branch2_id', v_branch_2::text, true);
  PERFORM set_config('scms.min001_mgr_auth_id', v_mgr_auth_id::text, true);
  PERFORM set_config('scms.min001_mgr_profile_id', v_mgr_profile_id::text, true);
  PERFORM set_config('scms.min001_member_auth_id', v_member_auth_id::text, true);
  PERFORM set_config('scms.min001_member_profile_id', v_member_profile_id::text, true);
  PERFORM set_config('scms.min001_leader_auth_id', v_leader_auth_id::text, true);
  PERFORM set_config('scms.min001_leader_profile_id', v_leader_profile_id::text, true);
  PERFORM set_config('scms.min001_portalless_1_id', v_portalless_1_id::text, true);
  PERFORM set_config('scms.min001_portalless_2_id', v_portalless_2_id::text, true);
  PERFORM set_config('scms.min001_suspended_id', v_suspended_id::text, true);
  PERFORM set_config('scms.min001_branch2_member_id', v_branch2_member_id::text, true);
  PERFORM set_config('scms.min001_ministry_id', v_ministry_id::text, true);
END;
$fixtures$;

-- 1. Verify function hardening, least-privilege grants, and revoked direct DML
DO $security_contract$
DECLARE
  v_sig text;
BEGIN
  FOREACH v_sig IN ARRAY ARRAY[
    'public.manage_cell(text,uuid,uuid,text,text,text,text,text,uuid,text)',
    'public.manage_cell_member(text,uuid,uuid,text,text)',
    'public.leave_ministry_membership(uuid,text)'
  ] LOOP
    IF NOT has_function_privilege('authenticated', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'Authenticated role missing EXECUTE privilege on %', v_sig;
    END IF;
    IF has_function_privilege('anon', v_sig, 'EXECUTE')
      OR has_function_privilege('service_role', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'Untrusted role must not execute %', v_sig;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_proc p
      WHERE p.oid = to_regprocedure(v_sig)
        AND p.prosecdef
        AND EXISTS (
          SELECT 1 FROM unnest(p.proconfig) setting
          WHERE setting = 'search_path=""'
        )
    ) THEN
      RAISE EXCEPTION 'Function % must be SECURITY DEFINER with empty search_path.', v_sig;
    END IF;
  END LOOP;

  IF has_table_privilege('authenticated', 'public.cells', 'INSERT')
    OR has_table_privilege('authenticated', 'public.cells', 'UPDATE')
    OR has_table_privilege('authenticated', 'public.cells', 'DELETE')
    OR has_table_privilege('authenticated', 'public.cell_members', 'INSERT')
    OR has_table_privilege('authenticated', 'public.cell_members', 'UPDATE')
    OR has_table_privilege('authenticated', 'public.cell_members', 'DELETE')
    OR has_table_privilege('anon', 'public.cells', 'SELECT')
    OR has_table_privilege('anon', 'public.cell_members', 'SELECT') THEN
    RAISE EXCEPTION 'Direct table DML or anonymous reads on cells/cell_members must remain revoked.';
  END IF;
END;
$security_contract$;

-- 2. Unauthorized portal member cannot create cells or bypass via direct SQL DML
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('scms.min001_member_auth_id'), true);

DO $unauth_denied$
BEGIN
  BEGIN
    PERFORM public.manage_cell(
      'create',
      NULL,
      current_setting('scms.min001_branch1_id')::uuid,
      'Unauthorized Cell'
    );
    RAISE EXCEPTION 'Unauthorized member unexpectedly created a cell.' USING ERRCODE = 'P0001';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.cells (branch_id, name, status)
    VALUES (current_setting('scms.min001_branch1_id')::uuid, 'Direct Insert Cell', 'active');
    RAISE EXCEPTION 'Direct INSERT into public.cells succeeded.' USING ERRCODE = 'P0001';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END;
$unauth_denied$;

-- 3. Branch-1 manager full Cell & Roster lifecycle + negative checks + RBAC separation
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('scms.min001_mgr_auth_id'), true);

DO $cell_lifecycle$
DECLARE
  v_branch_1 uuid := current_setting('scms.min001_branch1_id')::uuid;
  v_branch_2 uuid := current_setting('scms.min001_branch2_id')::uuid;
  v_portalless_1 uuid := current_setting('scms.min001_portalless_1_id')::uuid;
  v_portalless_2 uuid := current_setting('scms.min001_portalless_2_id')::uuid;
  v_suspended uuid := current_setting('scms.min001_suspended_id')::uuid;
  v_branch2_member uuid := current_setting('scms.min001_branch2_member_id')::uuid;
  v_cell_a public.cells;
  v_cell_b public.cells;
  v_entry public.cell_members;
  v_rbac_count bigint;
  v_role text;
  v_status text;
BEGIN
  -- Reject cross-branch manager cell creation
  BEGIN
    PERFORM public.manage_cell('create', NULL, v_branch_2, 'Cross Branch Cell');
    RAISE EXCEPTION 'Branch-1 manager unexpectedly created a cell in Branch-2.' USING ERRCODE = 'P0001';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- Reject cross-branch leader assignment
  BEGIN
    PERFORM public.manage_cell(
      'create', NULL, v_branch_1, 'Bad Leader Branch Cell',
      NULL, NULL, 'Wednesdays', '6:30 PM', v_branch2_member, 'active'
    );
    RAISE EXCEPTION 'Cross-branch leader was unexpectedly accepted.' USING ERRCODE = 'P0001';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  -- Create Cell A with portal-less leader
  v_cell_a := public.manage_cell(
    'create',
    NULL,
    v_branch_1,
    'Eastside Fellowship Cell ' || gen_random_uuid()::text,
    'Neighborhood discipleship and midweek prayer care.',
    '742 Cedar Ave Fellowship Home',
    'Wednesdays',
    '6:30 PM',
    v_portalless_1,
    'active'
  );

  IF v_cell_a.leader_id <> v_portalless_1 OR v_cell_a.meeting_time <> '6:30 PM' THEN
    RAISE EXCEPTION 'Cell creation did not persist meeting_time or leader_id.';
  END IF;

  -- Verify leader was added to cell_members as 'leader' and ZERO RBAC role assignments were created
  SELECT count(*) INTO v_rbac_count
  FROM public.profile_role_assignments
  WHERE profile_id = v_portalless_1;
  IF v_rbac_count <> 0 THEN
    RAISE EXCEPTION 'Appointing a cell leader unexpectedly created RBAC role assignments.';
  END IF;

  SELECT role, status INTO v_role, v_status
  FROM public.cell_members
  WHERE cell_id = v_cell_a.id AND member_id = v_portalless_1;
  IF v_role <> 'leader' OR v_status <> 'active' THEN
    RAISE EXCEPTION 'Cell leader was not automatically persisted as an active leader on cell_members.';
  END IF;

  -- Duplicate case-insensitive cell name in same branch rejected
  BEGIN
    PERFORM public.manage_cell('create', NULL, v_branch_1, lower(v_cell_a.name));
    RAISE EXCEPTION 'Duplicate cell name in same branch was accepted.' USING ERRCODE = 'P0001';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;

  -- Create Cell B
  v_cell_b := public.manage_cell(
    'create', NULL, v_branch_1, 'Westside Grace Cell ' || gen_random_uuid()::text,
    NULL, '118 Maple Court', 'Thursdays', '7:00 PM', NULL, 'active'
  );

  -- Enforce one active cell per branch: cannot assign v_portalless_1 to Cell B while active in Cell A
  BEGIN
    PERFORM public.manage_cell_member('assign', v_cell_b.id, v_portalless_1, 'member', 'active');
    RAISE EXCEPTION 'Member was assigned to a second active cell in the same branch.' USING ERRCODE = 'P0001';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;

  -- Suspended and cross-branch member assignment rejected
  BEGIN
    PERFORM public.manage_cell_member('assign', v_cell_b.id, v_suspended, 'member', 'active');
    RAISE EXCEPTION 'Suspended member was assigned to an active cell.' USING ERRCODE = 'P0001';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;

  BEGIN
    PERFORM public.manage_cell_member('assign', v_cell_b.id, v_branch2_member, 'member', 'active');
    RAISE EXCEPTION 'Cross-branch member was assigned to Branch-1 cell.' USING ERRCODE = 'P0001';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  -- Assign second portal-less member to Cell A and promote to leader via manage_cell_member('update')
  v_entry := public.manage_cell_member('assign', v_cell_a.id, v_portalless_2, 'assistant_leader', 'active');
  IF v_entry.role <> 'assistant_leader' THEN
    RAISE EXCEPTION 'Assistant leader role did not persist.';
  END IF;

  v_entry := public.manage_cell_member('update', v_cell_a.id, v_portalless_2, 'leader', 'active');
  IF (SELECT leader_id FROM public.cells WHERE id = v_cell_a.id) <> v_portalless_2 THEN
    RAISE EXCEPTION 'Promoting a cell member to leader did not sync cells.leader_id.';
  END IF;
  IF (SELECT role FROM public.cell_members WHERE cell_id = v_cell_a.id AND member_id = v_portalless_1) <> 'member' THEN
    RAISE EXCEPTION 'Previous cell leader was not cleanly transitioned to member role.';
  END IF;

  -- Deactivate v_portalless_1 from Cell A -> preserves 'inactive' history and frees them for Cell B
  v_entry := public.manage_cell_member('deactivate', v_cell_a.id, v_portalless_1);
  IF v_entry.status <> 'inactive' THEN
    RAISE EXCEPTION 'Cell deactivation did not retain inactive membership history.';
  END IF;

  v_entry := public.manage_cell_member('assign', v_cell_b.id, v_portalless_1, 'leader', 'active');
  IF v_entry.status <> 'active' OR (SELECT leader_id FROM public.cells WHERE id = v_cell_b.id) <> v_portalless_1 THEN
    RAISE EXCEPTION 'Deactivated member could not join and lead Cell B.';
  END IF;

  -- Deactivate current leader of Cell A -> clears cells.leader_id cleanly
  PERFORM public.manage_cell_member('deactivate', v_cell_a.id, v_portalless_2);
  IF (SELECT leader_id FROM public.cells WHERE id = v_cell_a.id) IS NOT NULL THEN
    RAISE EXCEPTION 'Deactivating cell leader did not clear cells.leader_id.';
  END IF;

  -- Archive & reactivate Cell B
  v_cell_b := public.manage_cell('archive', v_cell_b.id);
  IF v_cell_b.status <> 'archived' THEN
    RAISE EXCEPTION 'Cell archive failed.';
  END IF;
  v_cell_b := public.manage_cell('reactivate', v_cell_b.id);
  IF v_cell_b.status <> 'active' THEN
    RAISE EXCEPTION 'Cell reactivation failed.';
  END IF;

  -- Verify audit logs exist for cell lifecycle
  IF NOT EXISTS (
    SELECT 1 FROM public.audit_logs
    WHERE entity_id = v_cell_a.id AND action = 'cell.created'
  ) OR NOT EXISTS (
    SELECT 1 FROM public.audit_logs
    WHERE entity_id = v_cell_b.id AND action = 'cell.reactivated'
  ) THEN
    RAISE EXCEPTION 'Expected cell lifecycle audit log entries were missing.';
  END IF;
END;
$cell_lifecycle$;

-- 4. History-preserving ministry self-departure + leader guard
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('scms.min001_member_auth_id'), true);

DO $member_self_leave$
DECLARE
  v_ministry_id uuid := current_setting('scms.min001_ministry_id')::uuid;
  v_member_id uuid := current_setting('scms.min001_member_profile_id')::uuid;
  v_left public.ministry_members;
  v_count int;
BEGIN
  v_left := public.leave_ministry_membership(v_ministry_id, 'Stepping back for family care');
  IF v_left.status <> 'inactive' THEN
    RAISE EXCEPTION 'Self-departure did not mark ministry_members row inactive.';
  END IF;

  SELECT member_count INTO v_count FROM public.ministries WHERE id = v_ministry_id;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Expected ministry member_count to decrement to 1 after self-departure; got %.', v_count;
  END IF;

END;
$member_self_leave$;

-- Audit logs are intentionally not readable by ordinary members. Verify the
-- immutable audit row as the privileged test role after the member RPC commits.
RESET ROLE;
DO $member_self_leave_audit$
DECLARE
  v_ministry_id uuid := current_setting('scms.min001_ministry_id')::uuid;
  v_member_id uuid := current_setting('scms.min001_member_profile_id')::uuid;
  v_assignment_id uuid;
BEGIN
  SELECT id INTO v_assignment_id
  FROM public.ministry_members
  WHERE ministry_id = v_ministry_id AND member_id = v_member_id;

  IF NOT EXISTS (
    SELECT 1 FROM public.audit_logs
    WHERE action = 'ministry.member_left'
      AND entity_id = v_assignment_id
      AND actor_profile_id = v_member_id
  ) THEN
    RAISE EXCEPTION 'Ministry self-departure did not record audit log.';
  END IF;
END;
$member_self_leave_audit$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('scms.min001_leader_auth_id'), true);

DO $leader_self_leave_guard$
DECLARE
  v_ministry_id uuid := current_setting('scms.min001_ministry_id')::uuid;
BEGIN
  BEGIN
    PERFORM public.leave_ministry_membership(v_ministry_id, 'Attempting leader departure');
    RAISE EXCEPTION 'Active ministry leader unexpectedly stepped down directly.' USING ERRCODE = 'P0001';
  EXCEPTION WHEN invalid_parameter_value THEN
    NULL;
  END;
END;
$leader_self_leave_guard$;

ROLLBACK;
