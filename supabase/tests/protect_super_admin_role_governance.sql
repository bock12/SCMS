-- Regression test verifying that only an active church-wide super_admin may:
--   1. Assign, update, reactivate, or deactivate super_admin role assignments.
--   2. Customize global role permissions via public.update_role_permissions.
-- Also verifies church-scoped admin can still manage non-super_admin roles
-- (such as district_admin or admin), and that the admin role description is
-- clarified to reflect scope-based access.

BEGIN;

DO $role_governance_checks$
DECLARE
  v_branch_id uuid := 'e1000000-0000-4000-8000-000000000001';
  v_super_auth uuid := 'e2000000-0000-4000-8000-000000000001';
  v_admin_auth uuid := 'e2000000-0000-4000-8000-000000000002';
  v_member_auth uuid := 'e2000000-0000-4000-8000-000000000003';
  v_super_prof uuid := 'e3000000-0000-4000-8000-000000000001';
  v_admin_prof uuid := 'e3000000-0000-4000-8000-000000000002';
  v_member_prof uuid := 'e3000000-0000-4000-8000-000000000003';
  v_super_role_id uuid;
  v_admin_role_id uuid;
  v_district_admin_role_id uuid;
  v_member_role_id uuid;
  v_super_assignment_id uuid;
  v_member_assignment_id uuid;
  v_perm_view_events uuid;
  v_perm_manage_roles uuid;
  v_admin_desc text;
  v_updated_assignment public.profile_role_assignments;
  v_perm_count integer;
BEGIN
  SELECT id INTO v_super_role_id FROM public.roles WHERE name = 'super_admin';
  SELECT id, description INTO v_admin_role_id, v_admin_desc FROM public.roles WHERE name = 'admin';
  SELECT id INTO v_district_admin_role_id FROM public.roles WHERE name = 'district_admin';
  SELECT id INTO v_member_role_id FROM public.roles WHERE name = 'member';
  SELECT id INTO v_perm_view_events FROM public.permissions WHERE key = 'view_events';
  SELECT id INTO v_perm_manage_roles FROM public.permissions WHERE key = 'manage_roles';

  IF v_admin_desc NOT ILIKE '%scoped%' THEN
    RAISE EXCEPTION 'Expected admin role description to clarify scoped access, got: %', v_admin_desc;
  END IF;

  INSERT INTO public.church_branches (id, name, code, country, is_main_branch)
  VALUES (v_branch_id, 'Governance Test Branch', 'GOV-1', 'Sierra Leone', false);

  INSERT INTO auth.users (id, email) VALUES
    (v_super_auth, 'gov-super@example.invalid'),
    (v_admin_auth, 'gov-admin@example.invalid'),
    (v_member_auth, 'gov-member@example.invalid');

  INSERT INTO public.profiles (
    id, auth_user_id, branch_id, first_name, last_name, portal_access_status, record_status, membership_status
  ) VALUES
    (v_super_prof, v_super_auth, v_branch_id, 'Super', 'Owner', 'active', 'active', 'active'),
    (v_admin_prof, v_admin_auth, v_branch_id, 'Ops', 'Admin', 'active', 'active', 'active'),
    (v_member_prof, v_member_auth, v_branch_id, 'Regular', 'Member', 'active', 'active', 'active');

  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  VALUES (v_super_prof, v_super_role_id, 'church', NULL, true)
  RETURNING id INTO v_super_assignment_id;

  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  VALUES (v_admin_prof, v_admin_role_id, 'church', NULL, true);

  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  VALUES (v_member_prof, v_member_role_id, 'branch', v_branch_id, true)
  RETURNING id INTO v_member_assignment_id;

  -- Act as church-scoped admin (NOT super_admin).
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_admin_auth::text, true);

  -- 1. Church-scoped admin CANNOT assign super_admin (self or other).
  BEGIN
    PERFORM public.assign_profile_role(v_admin_prof, v_super_role_id, 'church', NULL, NULL);
    RAISE EXCEPTION 'Church-scoped admin unexpectedly assigned super_admin to self.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.assign_profile_role(v_member_prof, v_super_role_id, 'church', NULL, NULL);
    RAISE EXCEPTION 'Church-scoped admin unexpectedly assigned super_admin to another member.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- 2. Church-scoped admin CANNOT promote a member assignment to super_admin.
  BEGIN
    PERFORM public.update_profile_role_assignment(v_member_assignment_id, v_super_role_id, 'church', NULL, NULL);
    RAISE EXCEPTION 'Church-scoped admin unexpectedly promoted an assignment to super_admin.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- 3. Church-scoped admin CANNOT deactivate or delete an existing super_admin assignment.
  BEGIN
    PERFORM public.deactivate_profile_role_assignment(v_super_assignment_id);
    RAISE EXCEPTION 'Church-scoped admin unexpectedly deactivated a super_admin assignment.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.delete_profile_role_assignment(v_super_assignment_id);
    RAISE EXCEPTION 'Church-scoped admin unexpectedly deleted a super_admin assignment.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- 4. Church-scoped admin CANNOT customize global role permissions.
  BEGIN
    PERFORM public.update_role_permissions(v_member_role_id, ARRAY[v_perm_view_events]);
    RAISE EXCEPTION 'Church-scoped admin unexpectedly customized global role permissions.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- 5. Church-scoped admin CAN still manage non-super_admin roles (e.g. admin).
  v_updated_assignment := public.assign_profile_role(v_member_prof, v_admin_role_id, 'branch', v_branch_id, NULL);
  IF v_updated_assignment.role_id <> v_admin_role_id THEN
    RAISE EXCEPTION 'Church-scoped admin failed to assign branch-scoped admin role.';
  END IF;

  -- Act as church-wide super_admin.
  PERFORM set_config('request.jwt.claim.sub', v_super_auth::text, true);

  -- 6. Super Admin CAN customize global role permissions and must retain manage_roles.
  SELECT count(*) INTO v_perm_count
  FROM public.update_role_permissions(v_member_role_id, ARRAY[v_perm_view_events]);
  IF v_perm_count <> 1 THEN
    RAISE EXCEPTION 'Super Admin failed to customize member role permissions (count=%).', v_perm_count;
  END IF;

  BEGIN
    PERFORM public.update_role_permissions(v_super_role_id, ARRAY[v_perm_view_events]);
    RAISE EXCEPTION 'Super Admin unexpectedly removed manage_roles from super_admin.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- 7. Super Admin CAN assign and deactivate super_admin assignments.
  v_updated_assignment := public.assign_profile_role(v_member_prof, v_super_role_id, 'church', NULL, NULL);
  IF NOT public.deactivate_profile_role_assignment(v_updated_assignment.id) THEN
    RAISE EXCEPTION 'Super Admin failed to deactivate a super_admin assignment.';
  END IF;

  -- 8. Super Admin cannot lose manage_roles check sanity.
  IF v_perm_manage_roles IS NULL THEN
    RAISE EXCEPTION 'Missing manage_roles permission fixture.';
  END IF;

  -- 9. Deactivated super_admin cannot be reactivated by church-scoped admin.
  PERFORM set_config('request.jwt.claim.sub', v_admin_auth::text, true);
  BEGIN
    PERFORM public.reactivate_profile_role_assignment(v_updated_assignment.id);
    RAISE EXCEPTION 'Church-scoped admin unexpectedly reactivated a super_admin assignment.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$role_governance_checks$;

ROLLBACK;
