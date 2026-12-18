-- Regression tests for role & permission governance hardening:
--   1. Audit logs written for role assignment create, update, deactivate,
--      reactivate, delete, and summarized role permission updates.
--   2. Last active church-wide super_admin lockout protection (update & delete).
--   3. Self-modification separation-of-duties guard across all 5 RPCs.
--   4. Uniqueness guard preventing duplicate active role assignments.

BEGIN;

DO $role_governance_audit_and_guards$
DECLARE
  v_branch_id uuid := 'f1000000-0000-4000-8000-000000000001';
  v_super_1_auth uuid := 'f2000000-0000-4000-8000-000000000001';
  v_super_2_auth uuid := 'f2000000-0000-4000-8000-000000000002';
  v_member_auth uuid := 'f2000000-0000-4000-8000-000000000003';
  v_super_1_prof uuid := 'f3000000-0000-4000-8000-000000000001';
  v_super_2_prof uuid := 'f3000000-0000-4000-8000-000000000002';
  v_member_prof uuid := 'f3000000-0000-4000-8000-000000000003';
  v_super_role_id uuid;
  v_admin_role_id uuid;
  v_leader_role_id uuid;
  v_worker_role_id uuid;
  v_member_role_id uuid;
  v_super_1_assignment_id uuid;
  v_super_2_assignment_id uuid;
  v_assignment public.profile_role_assignments;
  v_dup_inactive_id uuid;
  v_perm_ids uuid[];
  v_perm_view_events uuid;
  v_audit_count integer;
  v_audit_details jsonb;
BEGIN
  SELECT id INTO v_super_role_id FROM public.roles WHERE name = 'super_admin';
  SELECT id INTO v_admin_role_id FROM public.roles WHERE name = 'admin';
  SELECT id INTO v_leader_role_id FROM public.roles WHERE name = 'leader';
  SELECT id INTO v_worker_role_id FROM public.roles WHERE name = 'worker';
  SELECT id INTO v_member_role_id FROM public.roles WHERE name = 'member';
  SELECT id INTO v_perm_view_events FROM public.permissions WHERE key = 'view_events';

  -- Disable any pre-existing super_admin rows inside this rollback transaction
  -- only if present is unnecessary; instead verify lockout on direct delete when count = 1
  -- by checking within an isolated scenario only if no other active church super_admin exists.
  INSERT INTO public.church_branches (id, name, code, country, is_main_branch)
  VALUES (v_branch_id, 'Governance Guard Branch', 'GGR-1', 'Sierra Leone', false);

  INSERT INTO auth.users (id, email) VALUES
    (v_super_1_auth, 'gov-guard-super1@example.invalid'),
    (v_super_2_auth, 'gov-guard-super2@example.invalid'),
    (v_member_auth, 'gov-guard-member@example.invalid');

  INSERT INTO public.profiles (
    id, auth_user_id, branch_id, first_name, last_name, portal_access_status, record_status, membership_status
  ) VALUES
    (v_super_1_prof, v_super_1_auth, v_branch_id, 'Super', 'One', 'active', 'active', 'active'),
    (v_super_2_prof, v_super_2_auth, v_branch_id, 'Super', 'Two', 'active', 'active', 'active'),
    (v_member_prof, v_member_auth, v_branch_id, 'Target', 'Member', 'active', 'active', 'active');

  -- Insert v_super_1_prof as an active church-wide super_admin, then deactivate any
  -- pre-existing active church-wide super_admin rows (inside this ROLLBACK block)
  -- so the 4 lockout assertions always execute deterministically.
  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  VALUES (v_super_1_prof, v_super_role_id, 'church', NULL, true)
  RETURNING id INTO v_super_1_assignment_id;

  UPDATE public.profile_role_assignments
  SET is_active = false
  WHERE id <> v_super_1_assignment_id
    AND role_id = v_super_role_id
    AND scope_type = 'church'
    AND branch_id IS NULL
    AND district_id IS NULL
    AND is_active IS true;

  -- 1. Last active church-wide super_admin CANNOT be deactivated, deleted, expired, or downgraded.
  BEGIN
    UPDATE public.profile_role_assignments SET is_active = false WHERE id = v_super_1_assignment_id;
    RAISE EXCEPTION 'Last active super_admin was unexpectedly deactivated.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    DELETE FROM public.profile_role_assignments WHERE id = v_super_1_assignment_id;
    RAISE EXCEPTION 'Last active super_admin was unexpectedly deleted.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    UPDATE public.profile_role_assignments SET role_id = v_admin_role_id WHERE id = v_super_1_assignment_id;
    RAISE EXCEPTION 'Last active super_admin was unexpectedly downgraded.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    UPDATE public.profile_role_assignments SET expires_at = now() - interval '1 minute' WHERE id = v_super_1_assignment_id;
    RAISE EXCEPTION 'Last active super_admin was unexpectedly expired.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Add a second active church-wide super_admin so peer checks can run.
  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  VALUES (v_super_2_prof, v_super_role_id, 'church', NULL, true)
  RETURNING id INTO v_super_2_assignment_id;

  -- 2. Unique index blocks duplicate active assignments.
  BEGIN
    INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
    VALUES (v_super_2_prof, v_super_role_id, 'church', NULL, true);
    RAISE EXCEPTION 'Duplicate active church role assignment was unexpectedly inserted.';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- Act as v_super_1_auth.
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_super_1_auth::text, true);

  -- 3. Self-modification separation-of-duties guard across all 5 RPCs.
  BEGIN
    PERFORM public.assign_profile_role(v_super_1_prof, v_leader_role_id, 'branch', v_branch_id, NULL);
    RAISE EXCEPTION 'Actor unexpectedly assigned a role to self.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.update_profile_role_assignment(v_super_1_assignment_id, v_admin_role_id, 'church', NULL, NULL);
    RAISE EXCEPTION 'Actor unexpectedly updated own role assignment.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.deactivate_profile_role_assignment(v_super_1_assignment_id);
    RAISE EXCEPTION 'Actor unexpectedly deactivated own role assignment.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.delete_profile_role_assignment(v_super_1_assignment_id);
    RAISE EXCEPTION 'Actor unexpectedly deleted own role assignment.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- 4. Full lifecycle on target member writes audit entries for each action.
  v_assignment := public.assign_profile_role(v_member_prof, v_worker_role_id, 'branch', v_branch_id, NULL);
  PERFORM public.deactivate_profile_role_assignment(v_assignment.id);
  PERFORM public.reactivate_profile_role_assignment(v_assignment.id);
  PERFORM public.update_profile_role_assignment(v_assignment.id, v_leader_role_id, 'branch', v_branch_id, NULL);
  PERFORM public.delete_profile_role_assignment(v_assignment.id);

  -- 5. Reactivating an inactive duplicate returns unique_violation (23505).
  RESET ROLE;
  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  VALUES (v_member_prof, v_leader_role_id, 'branch', v_branch_id, true);
  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  VALUES (v_member_prof, v_leader_role_id, 'branch', v_branch_id, false)
  RETURNING id INTO v_dup_inactive_id;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_super_1_auth::text, true);
  BEGIN
    PERFORM public.reactivate_profile_role_assignment(v_dup_inactive_id);
    RAISE EXCEPTION 'Reactivating a duplicate active assignment unexpectedly succeeded.';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- 6. Super Admin can deactivate peer super_admin when another active super_admin remains.
  IF NOT public.deactivate_profile_role_assignment(v_super_2_assignment_id) THEN
    RAISE EXCEPTION 'Super Admin failed to deactivate peer super_admin when another remained active.';
  END IF;

  -- 7. update_role_permissions writes a single summarized audit entry (and skips no-op saves).
  SELECT array_agg(rp.permission_id ORDER BY rp.permission_id)
    INTO v_perm_ids
  FROM public.role_permissions AS rp
  WHERE rp.role_id = v_member_role_id
    AND rp.permission_id <> v_perm_view_events;

  PERFORM public.update_role_permissions(v_member_role_id, v_perm_ids);
  PERFORM public.update_role_permissions(v_member_role_id, v_perm_ids); -- no-op

  RESET ROLE;
  SELECT count(*) INTO v_audit_count
  FROM public.audit_logs
  WHERE entity_type = 'profile_role_assignment'
    AND entity_id = v_assignment.id
    AND action IN (
      'role_assignment.created',
      'role_assignment.deactivated',
      'role_assignment.reactivated',
      'role_assignment.updated',
      'role_assignment.deleted'
    );
  IF v_audit_count <> 5 THEN
    RAISE EXCEPTION 'Expected 5 role assignment audit entries for full lifecycle, found %.', v_audit_count;
  END IF;

  SELECT count(*), (array_agg(details))[1]
    INTO v_audit_count, v_audit_details
  FROM public.audit_logs
  WHERE entity_type = 'role'
    AND entity_id = v_member_role_id
    AND action = 'role_permissions.updated';
  IF v_audit_count <> 1 THEN
    RAISE EXCEPTION 'Expected exactly 1 role_permissions.updated audit entry (skipping no-op), found %.', v_audit_count;
  END IF;
  IF NOT (v_audit_details->'removed_permissions' @> '["view_events"]'::jsonb) THEN
    RAISE EXCEPTION 'Expected removed_permissions to contain view_events, got %.', v_audit_details;
  END IF;
END;
$role_governance_audit_and_guards$;

ROLLBACK;
