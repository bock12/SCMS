-- Regression tests for communications_officer and welfare_officer enablement:
--   1. welfare_officer holds both manage_welfare and view_members (without manage_members).
--   2. Direct INSERT/UPDATE/DELETE on public.notifications remain denied to authenticated/anon.
--   3. save_notification & delete_draft_notification are SECURITY DEFINER with empty search_path,
--      executable only by authenticated, scoped by manage_notifications, and audited.
--   4. Branch-scoped communications_officer can draft, read, publish, archive, and delete drafts
--      for their own branch only; cannot manage church-wide or other-branch announcements.
--   5. Regular members cannot read drafts and cannot mutate announcements.
--   6. Published notifications cannot revert to draft and cannot be deleted.

BEGIN;

DO $comms_and_welfare_checks$
DECLARE
  v_branch_a uuid := 'd1000000-0000-4000-8000-000000000001';
  v_branch_b uuid := 'd1000000-0000-4000-8000-000000000002';
  v_comms_auth uuid := 'd2000000-0000-4000-8000-000000000001';
  v_member_auth uuid := 'd2000000-0000-4000-8000-000000000002';
  v_comms_prof uuid := 'd3000000-0000-4000-8000-000000000001';
  v_member_prof uuid := 'd3000000-0000-4000-8000-000000000002';
  v_comms_role_id uuid;
  v_member_role_id uuid;
  v_draft public.notifications;
  v_pub public.notifications;
  v_visible_count integer;
  v_audit_count integer;
  v_sig text;
BEGIN
  -- 1. welfare_officer permissions check.
  IF NOT EXISTS (
    SELECT 1
    FROM public.roles r
    JOIN public.role_permissions rp ON rp.role_id = r.id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE r.name = 'welfare_officer' AND p.key = 'manage_welfare'
  ) THEN
    RAISE EXCEPTION 'welfare_officer must retain manage_welfare.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.roles r
    JOIN public.role_permissions rp ON rp.role_id = r.id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE r.name = 'welfare_officer' AND p.key = 'view_members'
  ) THEN
    RAISE EXCEPTION 'welfare_officer must hold view_members to look up members for welfare cases.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.roles r
    JOIN public.role_permissions rp ON rp.role_id = r.id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE r.name = 'welfare_officer' AND p.key = 'manage_members'
  ) THEN
    RAISE EXCEPTION 'welfare_officer must not hold manage_members.';
  END IF;

  -- 2. RPC security attributes & privileges.
  FOREACH v_sig IN ARRAY ARRAY[
    'public.save_notification(uuid,uuid,text,text,text,text)',
    'public.delete_draft_notification(uuid)'
  ]
  LOOP
    IF has_function_privilege('public', v_sig, 'EXECUTE')
       OR has_function_privilege('anon', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'RPC % must not be executable by PUBLIC or anon.', v_sig;
    END IF;
    IF NOT has_function_privilege('authenticated', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'RPC % must be executable by authenticated.', v_sig;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_proc p
      WHERE p.oid = v_sig::regprocedure
        AND p.prosecdef
        AND EXISTS (
          SELECT 1 FROM unnest(p.proconfig) s
          WHERE split_part(s, '=', 1) = 'search_path'
            AND trim(both '"' from split_part(s, '=', 2)) = ''
        )
    ) THEN
      RAISE EXCEPTION 'RPC % must be SECURITY DEFINER with empty search_path.', v_sig;
    END IF;
  END LOOP;

  IF has_table_privilege('authenticated', 'public.notifications', 'INSERT')
     OR has_table_privilege('authenticated', 'public.notifications', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.notifications', 'DELETE') THEN
    RAISE EXCEPTION 'Direct writes on public.notifications must remain revoked from authenticated.';
  END IF;

  -- Fixture setup.
  SELECT id INTO v_comms_role_id FROM public.roles WHERE name = 'communications_officer';
  SELECT id INTO v_member_role_id FROM public.roles WHERE name = 'member';

  INSERT INTO public.church_branches (id, name, code, country, is_main_branch) VALUES
    (v_branch_a, 'Comms Branch A', 'COM-A', 'Sierra Leone', false),
    (v_branch_b, 'Comms Branch B', 'COM-B', 'Sierra Leone', false);

  INSERT INTO auth.users (id, email) VALUES
    (v_comms_auth, 'comms-a@example.invalid'),
    (v_member_auth, 'member-a@example.invalid');

  INSERT INTO public.profiles (
    id, auth_user_id, branch_id, first_name, last_name, portal_access_status, record_status, membership_status
  ) VALUES
    (v_comms_prof, v_comms_auth, v_branch_a, 'Comms', 'Officer', 'active', 'active', 'active'),
    (v_member_prof, v_member_auth, v_branch_a, 'Regular', 'Member', 'active', 'active', 'active');

  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active) VALUES
    (v_comms_prof, v_comms_role_id, 'branch', v_branch_a, true),
    (v_member_prof, v_member_role_id, 'branch', v_branch_a, true);

  -- Act as branch-A communications_officer.
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_comms_auth::text, true);

  -- Cannot create church-wide or branch-B announcements.
  BEGIN
    PERFORM public.save_notification(NULL, NULL, 'Church Notice', 'Hello all', 'announcement', 'draft');
    RAISE EXCEPTION 'Branch communications_officer unexpectedly created church-wide notice.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.save_notification(NULL, v_branch_b, 'Other Branch', 'Hello B', 'announcement', 'draft');
    RAISE EXCEPTION 'Branch communications_officer unexpectedly created branch-B notice.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Can create draft for branch A and see it.
  v_draft := public.save_notification(NULL, v_branch_a, 'Draft Service Reminder', 'Sunday 9am', 'reminder', 'draft');
  SELECT count(*) INTO v_visible_count FROM public.notifications WHERE id = v_draft.id;
  IF v_visible_count <> 1 THEN
    RAISE EXCEPTION 'communications_officer could not read own branch draft.';
  END IF;

  -- Regular member cannot see draft or save/delete notifications.
  PERFORM set_config('request.jwt.claim.sub', v_member_auth::text, true);
  SELECT count(*) INTO v_visible_count FROM public.notifications WHERE id = v_draft.id;
  IF v_visible_count <> 0 THEN
    RAISE EXCEPTION 'Member unexpectedly read an unpublished draft notification.';
  END IF;

  BEGIN
    PERFORM public.save_notification(NULL, v_branch_a, 'Rogue Notice', 'Blocked', 'announcement', 'published');
    RAISE EXCEPTION 'Member unexpectedly created a notification.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Back to communications_officer: publish, verify member sees published, reject revert/delete, archive.
  PERFORM set_config('request.jwt.claim.sub', v_comms_auth::text, true);
  v_pub := public.save_notification(v_draft.id, v_branch_a, 'Service Reminder', 'Sunday 9am', 'reminder', 'published');
  IF v_pub.published_at IS NULL THEN
    RAISE EXCEPTION 'Published notification must have published_at populated.';
  END IF;

  BEGIN
    PERFORM public.save_notification(v_pub.id, v_branch_a, 'Service Reminder', 'Sunday 9am', 'reminder', 'draft');
    RAISE EXCEPTION 'Published notification unexpectedly reverted to draft.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  BEGIN
    PERFORM public.delete_draft_notification(v_pub.id);
    RAISE EXCEPTION 'Published notification was unexpectedly deleted.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  PERFORM set_config('request.jwt.claim.sub', v_member_auth::text, true);
  SELECT count(*) INTO v_visible_count FROM public.notifications WHERE id = v_pub.id;
  IF v_visible_count <> 1 THEN
    RAISE EXCEPTION 'Member could not read published notification in their own branch.';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', v_comms_auth::text, true);
  PERFORM public.save_notification(v_pub.id, v_branch_a, 'Service Reminder', 'Sunday 9am', 'reminder', 'archived');

  -- Can create & delete a draft.
  v_draft := public.save_notification(NULL, v_branch_a, 'Temp Draft', 'Delete me', 'announcement', 'draft');
  IF NOT public.delete_draft_notification(v_draft.id) THEN
    RAISE EXCEPTION 'communications_officer failed to delete own branch draft.';
  END IF;

  -- Audit trail recorded.
  RESET ROLE;
  SELECT count(*) INTO v_audit_count
  FROM public.audit_logs
  WHERE entity_type = 'notification'
    AND action IN ('notification.created', 'notification.published', 'notification.archived', 'notification.deleted');
  IF v_audit_count < 4 THEN
    RAISE EXCEPTION 'Expected at least 4 notification audit entries, found %.', v_audit_count;
  END IF;
END;
$comms_and_welfare_checks$;

ROLLBACK;
