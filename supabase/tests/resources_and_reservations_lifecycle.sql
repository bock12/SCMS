-- CORE-RES-001 regression coverage: protected resource authoring and facility reservations.
-- Runs inside a transaction and rolls back all fixtures.
BEGIN;

DO $resource_contract$
DECLARE
  v_sig text;
  v_tbl text;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY[
    'public.church_resources',
    'public.facility_resources',
    'public.resource_reservations'
  ] LOOP
    IF has_table_privilege('anon', v_tbl, 'INSERT')
       OR has_table_privilege('anon', v_tbl, 'UPDATE')
       OR has_table_privilege('anon', v_tbl, 'DELETE')
       OR has_table_privilege('authenticated', v_tbl, 'INSERT')
       OR has_table_privilege('authenticated', v_tbl, 'UPDATE')
       OR has_table_privilege('authenticated', v_tbl, 'DELETE') THEN
      RAISE EXCEPTION 'Direct mutation privileges must remain revoked on %.', v_tbl;
    END IF;
  END LOOP;

  FOREACH v_sig IN ARRAY ARRAY[
    'public.save_church_resource(uuid,uuid,text,text,text,text,text,text,text)',
    'public.delete_church_resource(uuid)',
    'public.save_facility_resource(uuid,uuid,text,text,integer,numeric,text,text)',
    'public.reserve_event_resource(uuid,uuid,integer,text,text)',
    'public.update_resource_reservation_status(uuid,text,text)'
  ] LOOP
    IF has_function_privilege('public', v_sig, 'EXECUTE')
       OR has_function_privilege('anon', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'Protected RPC % must not be executable by PUBLIC or anon.', v_sig;
    END IF;
    IF NOT has_function_privilege('authenticated', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'Authenticated must be able to execute protected RPC %.', v_sig;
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
END;
$resource_contract$;

DO $resource_lifecycle$
DECLARE
  v_branch uuid := 'e1000000-0000-4000-8000-000000000001';
  v_auth uuid := 'e2000000-0000-4000-8000-000000000001';
  v_profile uuid := 'e3000000-0000-4000-8000-000000000001';
  v_member_auth uuid := 'e2000000-0000-4000-8000-000000000002';
  v_member_profile uuid := 'e3000000-0000-4000-8000-000000000002';
  v_event uuid := 'e4000000-0000-4000-8000-000000000001';
  v_admin_role uuid;
  v_member_role uuid;
  v_resource public.church_resources;
  v_facility public.facility_resources;
  v_reservation public.resource_reservations;
  v_repeat public.resource_reservations;
  v_count integer;
BEGIN
  SELECT id INTO v_admin_role FROM public.roles WHERE name = 'admin' AND is_active LIMIT 1;
  SELECT id INTO v_member_role FROM public.roles WHERE name = 'member' AND is_active LIMIT 1;
  IF v_admin_role IS NULL OR v_member_role IS NULL THEN
    RAISE EXCEPTION 'Required admin/member roles are missing.';
  END IF;

  INSERT INTO public.church_branches (id, name, code, country, status, is_main_branch)
  VALUES (v_branch, 'Resource Test Branch', 'RES-TST', 'Sierra Leone', 'active', false);

  INSERT INTO auth.users (id, email, raw_app_meta_data) VALUES
    (v_auth, 'res-manager@example.invalid', '{}'::jsonb),
    (v_member_auth, 'res-member@example.invalid', '{}'::jsonb);

  INSERT INTO public.profiles (
    id, auth_user_id, branch_id, first_name, last_name, email,
    portal_access_status, record_status, membership_status
  ) VALUES
    (v_profile, v_auth, v_branch, 'Resource', 'Manager', 'res-manager@example.invalid', 'active', 'active', 'active'),
    (v_member_profile, v_member_auth, v_branch, 'Resource', 'Member', 'res-member@example.invalid', 'active', 'active', 'active');

  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  VALUES
    (v_profile, v_admin_role, 'branch', v_branch, true),
    (v_member_profile, v_member_role, 'branch', v_branch, true);

  INSERT INTO public.events (id, branch_id, title, start_time, end_time, status)
  VALUES (v_event, v_branch, 'Resource Reservation Test Event', now() + interval '1 day',
          now() + interval '1 day 2 hours', 'published');

  -- Member cannot create a resource, despite authenticated EXECUTE on the RPC.
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_member_auth::text, true);
  BEGIN
    PERFORM public.save_church_resource(
      NULL, v_branch, 'Unauthorized resource', '', 'General', 'link',
      'https://example.invalid/resource', 'members_only', 'draft'
    );
    RAISE EXCEPTION 'Member unexpectedly created a protected church resource.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Branch-scoped administrator creates a resource and invalid URLs are rejected.
  PERFORM set_config('request.jwt.claim.sub', v_auth::text, true);
  v_resource := public.save_church_resource(
    NULL, v_branch, 'Resource Test Document', 'Protected resource test',
    'Documents', 'link', 'https://example.invalid/resource',
    'members_only', 'published'
  );
  IF v_resource.id IS NULL OR v_resource.status <> 'published' THEN
    RAISE EXCEPTION 'Church resource creation did not return the published resource.';
  END IF;

  BEGIN
    PERFORM public.save_church_resource(
      NULL, v_branch, 'Unsafe URL', '', 'General', 'link',
      'javascript:alert(1)', 'public', 'draft'
    );
    RAISE EXCEPTION 'Unsafe resource URL was unexpectedly accepted.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  -- Facility inventory is writable only through its scoped RPC.
  v_facility := public.save_facility_resource(
    NULL, v_branch, 'Portable Projector', 'Audio Visual', 2, 25, 'Main Hall', 'available'
  );
  IF v_facility.id IS NULL OR v_facility.total_quantity <> 2 THEN
    RAISE EXCEPTION 'Facility resource creation failed.';
  END IF;

  -- Reservation RPC enforces event/resource scope, capacity and idempotency.
  v_reservation := public.reserve_event_resource(
    v_event, v_facility.id, 2, 'Full capacity reservation', 'res-test-idem-001'
  );
  v_repeat := public.reserve_event_resource(
    v_event, v_facility.id, 2, 'Retry of same request', 'res-test-idem-001'
  );
  IF v_reservation.id <> v_repeat.id THEN
    RAISE EXCEPTION 'Idempotent retry created a duplicate reservation.';
  END IF;

  BEGIN
    PERFORM public.reserve_event_resource(
      v_event, v_facility.id, 1, 'Must exceed capacity', 'res-test-idem-002'
    );
    RAISE EXCEPTION 'Reservation unexpectedly exceeded available inventory.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  -- Inventory cannot be reduced below the quantity currently reserved.
  BEGIN
    PERFORM public.save_facility_resource(
      v_facility.id, v_branch, 'Portable Projector', 'Audio Visual', 1, 25, 'Main Hall', 'available'
    );
    RAISE EXCEPTION 'Inventory was reduced below active reservations.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  v_reservation := public.update_resource_reservation_status(
    v_reservation.id, 'returned', 'Returned after event'
  );
  IF v_reservation.status <> 'returned' OR v_reservation.returned_at IS NULL THEN
    RAISE EXCEPTION 'Reservation return transition was not recorded.';
  END IF;

  BEGIN
    PERFORM public.update_resource_reservation_status(
      v_reservation.id, 'confirmed', 'Reopen should be blocked'
    );
    RAISE EXCEPTION 'Closed reservation unexpectedly reopened.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  RESET ROLE;
  SELECT count(*) INTO v_count
  FROM public.audit_logs
  WHERE entity_id IN (v_resource.id, v_facility.id, v_reservation.id);
  IF v_count < 3 THEN
    RAISE EXCEPTION 'Expected resource and reservation audit entries, found %.', v_count;
  END IF;
END;
$resource_lifecycle$;

ROLLBACK;
