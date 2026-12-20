-- CORE-COMM-001 regression tests on PostgreSQL 17:
--   1. publish_notification, mark_notification_read, mark_all_notifications_read are
--      SECURITY DEFINER with empty search_path, executable by authenticated only.
--   2. Direct INSERT/DELETE on notification_recipients remain revoked; only read_at is updatable.
--   3. Branch-scoped publisher can fan out to active members in own branch only (excludes
--      archived members and rejects cross-branch targets).
--   4. Idempotency key prevents duplicate notifications/recipients on retry.
--   5. Recipients can only read and mark read their own notification_recipients rows.

BEGIN;

DO $comm_pub_checks$
DECLARE
  v_branch_a uuid := 'c1000000-0000-4000-8000-000000000001';
  v_branch_b uuid := 'c1000000-0000-4000-8000-000000000002';
  v_pub_auth uuid := 'c2000000-0000-4000-8000-000000000001';
  v_mem_a_auth uuid := 'c2000000-0000-4000-8000-000000000002';
  v_mem_b_auth uuid := 'c2000000-0000-4000-8000-000000000003';
  v_arch_auth uuid := 'c2000000-0000-4000-8000-000000000004';
  v_pub_prof uuid := 'c3000000-0000-4000-8000-000000000001';
  v_mem_a_prof uuid := 'c3000000-0000-4000-8000-000000000002';
  v_mem_b_prof uuid := 'c3000000-0000-4000-8000-000000000003';
  v_arch_prof uuid := 'c3000000-0000-4000-8000-000000000004';
  v_comms_role_id uuid;
  v_member_role_id uuid;
  v_res1 jsonb;
  v_res2 jsonb;
  v_notif_id uuid;
  v_count integer;
  v_sig text;
  v_read_at timestamptz;
BEGIN
  FOREACH v_sig IN ARRAY ARRAY[
    'public.publish_notification(uuid,uuid,uuid,uuid,text,uuid[],text,text,text,text)',
    'public.mark_notification_read(uuid)',
    'public.mark_all_notifications_read()'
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

  IF has_table_privilege('authenticated', 'public.notification_recipients', 'INSERT')
     OR has_table_privilege('authenticated', 'public.notification_recipients', 'DELETE') THEN
    RAISE EXCEPTION 'Direct INSERT/DELETE on notification_recipients must remain revoked.';
  END IF;

  IF has_column_privilege('authenticated', 'public.notification_recipients', 'delivery_status', 'UPDATE') THEN
    RAISE EXCEPTION 'Authenticated users must not update delivery_status directly.';
  END IF;

  SELECT id INTO v_comms_role_id FROM public.roles WHERE name = 'communications_officer';
  SELECT id INTO v_member_role_id FROM public.roles WHERE name = 'member';

  INSERT INTO public.church_branches (id, name, code, country, is_main_branch) VALUES
    (v_branch_a, 'Notify Branch A', 'NTF-A', 'Sierra Leone', false),
    (v_branch_b, 'Notify Branch B', 'NTF-B', 'Sierra Leone', false);

  INSERT INTO auth.users (id, email) VALUES
    (v_pub_auth, 'ntf-pub@example.invalid'),
    (v_mem_a_auth, 'ntf-mema@example.invalid'),
    (v_mem_b_auth, 'ntf-memb@example.invalid'),
    (v_arch_auth, 'ntf-arch@example.invalid');

  INSERT INTO public.profiles (
    id, auth_user_id, branch_id, first_name, last_name, portal_access_status, record_status, membership_status
  ) VALUES
    (v_pub_prof, v_pub_auth, v_branch_a, 'Comms', 'Lead', 'active', 'active', 'active'),
    (v_mem_a_prof, v_mem_a_auth, v_branch_a, 'BranchA', 'Member', 'active', 'active', 'active'),
    (v_mem_b_prof, v_mem_b_auth, v_branch_b, 'BranchB', 'Member', 'active', 'active', 'active'),
    (v_arch_prof, v_arch_auth, v_branch_a, 'Archived', 'Member', 'not_invited', 'archived', 'archived');

  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active) VALUES
    (v_pub_prof, v_comms_role_id, 'branch', v_branch_a, true),
    (v_mem_a_prof, v_member_role_id, 'branch', v_branch_a, true),
    (v_mem_b_prof, v_member_role_id, 'branch', v_branch_b, true);

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_pub_auth::text, true);

  -- Cross-branch selected target denied.
  BEGIN
    PERFORM public.publish_notification(
      NULL, v_branch_a, NULL, NULL, 'selected', ARRAY[v_mem_b_prof],
      'Blocked', 'Cross-branch target', 'announcement', 'idem-cross'
    );
    RAISE EXCEPTION 'Cross-branch recipient targeting unexpectedly succeeded.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Branch publish fans out only to active branch-A members (v_pub_prof, v_mem_a_prof).
  v_res1 := public.publish_notification(
    NULL, v_branch_a, NULL, NULL, 'branch', NULL,
    'Sunday Notice', 'Service starts at 9:00 AM.', 'announcement', 'idem-branch-a-1'
  );
  v_notif_id := (v_res1->>'notification_id')::uuid;
  IF (v_res1->>'recipient_count')::integer <> 2 OR (v_res1->>'idempotent_replay')::boolean THEN
    RAISE EXCEPTION 'Unexpected initial publish result: %.', v_res1;
  END IF;

  -- Idempotent replay returns same notification without duplicating recipients.
  v_res2 := public.publish_notification(
    NULL, v_branch_a, NULL, NULL, 'branch', NULL,
    'Sunday Notice', 'Service starts at 9:00 AM.', 'announcement', 'idem-branch-a-1'
  );
  IF (v_res2->>'notification_id')::uuid <> v_notif_id
     OR NOT (v_res2->>'idempotent_replay')::boolean THEN
    RAISE EXCEPTION 'Idempotent replay failed: %.', v_res2;
  END IF;

  -- Member A sees only own receipt and can mark it read.
  PERFORM set_config('request.jwt.claim.sub', v_mem_a_auth::text, true);
  SELECT count(*) INTO v_count FROM public.notification_recipients WHERE notification_id = v_notif_id;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Member A should see exactly 1 recipient row, saw %.', v_count;
  END IF;

  IF NOT public.mark_notification_read(v_notif_id) THEN
    RAISE EXCEPTION 'Member A could not mark own notification as read.';
  END IF;

  SELECT read_at INTO v_read_at FROM public.notification_recipients WHERE notification_id = v_notif_id;
  IF v_read_at IS NULL THEN
    RAISE EXCEPTION 'read_at was not populated after mark_notification_read.';
  END IF;

  -- Member B sees 0 receipts and cannot mark Member A notice read.
  PERFORM set_config('request.jwt.claim.sub', v_mem_b_auth::text, true);
  SELECT count(*) INTO v_count FROM public.notification_recipients WHERE notification_id = v_notif_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Member B unexpectedly saw Member A recipient row.';
  END IF;
  IF public.mark_notification_read(v_notif_id) THEN
    RAISE EXCEPTION 'Member B unexpectedly marked another branch notice as read.';
  END IF;

  -- Retry preserves Member A read_at.
  PERFORM set_config('request.jwt.claim.sub', v_pub_auth::text, true);
  PERFORM public.publish_notification(
    v_notif_id, v_branch_a, NULL, NULL, 'branch', NULL,
    'Sunday Notice', 'Service starts at 9:00 AM.', 'announcement', NULL
  );

  RESET ROLE;
  SELECT read_at INTO v_read_at
  FROM public.notification_recipients
  WHERE notification_id = v_notif_id AND profile_id = v_mem_a_prof;
  IF v_read_at IS NULL THEN
    RAISE EXCEPTION 'Retry unexpectedly cleared recipient read_at timestamp.';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.audit_logs
  WHERE entity_type = 'notification'
    AND action IN ('notification.published', 'notification.retried');
  IF v_count < 2 THEN
    RAISE EXCEPTION 'Expected published + retried audit logs, found %.', v_count;
  END IF;
END;
$comm_pub_checks$;

ROLLBACK;
