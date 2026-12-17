-- WEB-CMS-003D (WEB-SEC-04) disposable PostgreSQL privilege, projection, and RLS checks.
BEGIN;

DO $privilege_checks$
DECLARE
  v_dist_sig text;
  v_branch_sig text;
  v_bad_col text;
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.districts'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.church_branches'::regclass) THEN
    RAISE EXCEPTION 'RLS must remain enabled on public.districts and public.church_branches.';
  END IF;

  IF has_table_privilege('anon', 'public.districts', 'SELECT')
     OR has_table_privilege('anon', 'public.districts', 'INSERT')
     OR has_table_privilege('anon', 'public.districts', 'UPDATE')
     OR has_table_privilege('anon', 'public.districts', 'DELETE') THEN
    RAISE EXCEPTION 'Anonymous role must not hold any direct privilege on public.districts.';
  END IF;

  IF has_table_privilege('anon', 'public.church_branches', 'SELECT')
     OR has_table_privilege('anon', 'public.church_branches', 'INSERT')
     OR has_table_privilege('anon', 'public.church_branches', 'UPDATE')
     OR has_table_privilege('anon', 'public.church_branches', 'DELETE') THEN
    RAISE EXCEPTION 'Anonymous role must not hold any direct privilege on public.church_branches.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('districts', 'church_branches')
      AND 'anon' = ANY(roles)
  ) THEN
    RAISE EXCEPTION 'Anonymous policies must not exist on public.districts or public.church_branches.';
  END IF;

  IF NOT has_table_privilege('authenticated', 'public.districts', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.church_branches', 'SELECT') THEN
    RAISE EXCEPTION 'Authenticated operational SELECT privilege must remain intact on districts and church_branches.';
  END IF;

  IF has_table_privilege('authenticated', 'public.districts', 'INSERT')
     OR has_table_privilege('authenticated', 'public.districts', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.districts', 'DELETE')
     OR has_table_privilege('authenticated', 'public.church_branches', 'INSERT')
     OR has_table_privilege('authenticated', 'public.church_branches', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.church_branches', 'DELETE') THEN
    RAISE EXCEPTION 'Authenticated role must not gain direct DML privileges on districts or church_branches.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'districts' AND policyname = 'districts_authorized_read'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'church_branches' AND policyname = 'branches_authorized_read'
  ) THEN
    RAISE EXCEPTION 'Expected authenticated scoped read policies on districts and church_branches were removed.';
  END IF;

  IF NOT has_function_privilege('anon', 'public.get_public_website_districts()', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.get_public_website_districts()', 'EXECUTE')
     OR NOT has_function_privilege('anon', 'public.get_public_website_branches()', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.get_public_website_branches()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Public location projection RPCs must be executable by anon and authenticated.';
  END IF;

  IF has_function_privilege('public', 'public.get_public_website_districts()', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.get_public_website_districts()', 'EXECUTE')
     OR has_function_privilege('public', 'public.get_public_website_branches()', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.get_public_website_branches()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Public location projection execute grants must remain restricted.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.oid = 'public.get_public_website_districts()'::regprocedure
      AND p.prosecdef
      AND EXISTS (
        SELECT 1 FROM unnest(p.proconfig) setting
        WHERE split_part(setting, '=', 1) = 'search_path'
          AND trim(both '"' FROM split_part(setting, '=', 2)) = ''
      )
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.oid = 'public.get_public_website_branches()'::regprocedure
      AND p.prosecdef
      AND EXISTS (
        SELECT 1 FROM unnest(p.proconfig) setting
        WHERE split_part(setting, '=', 1) = 'search_path'
          AND trim(both '"' FROM split_part(setting, '=', 2)) = ''
      )
  ) THEN
    RAISE EXCEPTION 'Public location projection RPCs must be SECURITY DEFINER with search_path="".';
  END IF;

  v_dist_sig := pg_get_function_result('public.get_public_website_districts()'::regprocedure);
  FOREACH v_bad_col IN ARRAY ARRAY['status', 'created_at', 'updated_at'] LOOP
    IF position(v_bad_col IN v_dist_sig) > 0 THEN
      RAISE EXCEPTION 'Public district projection unexpectedly exposes column: %', v_bad_col;
    END IF;
  END LOOP;

  v_branch_sig := pg_get_function_result('public.get_public_website_branches()'::regprocedure);
  FOREACH v_bad_col IN ARRAY ARRAY['code', 'geofence_radius_meters', 'status', 'created_at', 'updated_at'] LOOP
    IF position(v_bad_col IN v_branch_sig) > 0 THEN
      RAISE EXCEPTION 'Public branch projection unexpectedly exposes column: %', v_bad_col;
    END IF;
  END LOOP;
END;
$privilege_checks$;

DO $fixtures$
DECLARE
  v_dist_active uuid := 'f1000000-0000-4000-8000-000000000001';
  v_dist_inactive uuid := 'f1000000-0000-4000-8000-000000000002';
  v_branch_active uuid := 'f2000000-0000-4000-8000-000000000001';
  v_branch_archived uuid := 'f2000000-0000-4000-8000-000000000002';
  v_branch_inactive_dist uuid := 'f2000000-0000-4000-8000-000000000003';
  v_branch_standalone uuid := 'f2000000-0000-4000-8000-000000000004';
  v_auth_user uuid := 'f3000000-0000-4000-8000-000000000001';
  v_profile uuid := 'f4000000-0000-4000-8000-000000000001';
BEGIN
  INSERT INTO public.districts (id, name, region, country, description, status)
  VALUES
    (v_dist_active, 'Public Location Active District', 'Western Area', 'Sierra Leone', 'Public district summary', 'active'),
    (v_dist_inactive, 'Public Location Inactive District', 'Northern Province', 'Sierra Leone', 'Hidden district', 'inactive');

  -- Allow unsafe URL test via direct SQL fixture on non-constrained gallery text;
  -- cover/pastor image checks match table constraints while gallery_images accepts arbitrary JSON array strings.
  INSERT INTO public.church_branches (
    id, district_id, name, code, address, city, state_or_region, country,
    phone, email, description, image_url, gallery_images,
    pastor_name, pastor_title, pastor_bio, pastor_photo_url, pastor_phone, pastor_email,
    latitude, longitude, geofence_radius_meters, status, is_main_branch
  ) VALUES
    (
      v_branch_active, v_dist_active, 'Public Active Branch', 'PUB-ACT',
      '12 Wilberforce St', 'Freetown', 'Western Area', 'Sierra Leone',
      '+232-76-111111', 'active@faithhealingbiblechurch.org', 'Active public sanctuary',
      'https://cdn.example.org/branches/active.jpg',
      '["https://cdn.example.org/branches/g1.jpg", "javascript:alert(1)", "//evil.example/g2.jpg", "/assets/sanctuary.jpg"]'::jsonb,
      'Rev. Esther Bangura', 'Senior Pastor', 'Serving Freetown.',
      '/assets/esther.jpg', '+232-76-222222', 'esther@faithhealingbiblechurch.org',
      8.484000, -13.229900, 175, 'active', false
    ),
    (
      v_branch_archived, v_dist_active, 'Public Archived Branch', 'PUB-ARC',
      '99 Old Rd', 'Freetown', 'Western Area', 'Sierra Leone',
      NULL, NULL, 'Must not be visible', NULL, '[]'::jsonb,
      NULL, NULL, NULL, NULL, NULL, NULL,
      NULL, NULL, 120, 'archived', false
    ),
    (
      v_branch_inactive_dist, v_dist_inactive, 'Branch In Inactive District', 'PUB-HID',
      '5 Closed Ave', 'Makeni', 'Northern', 'Sierra Leone',
      NULL, NULL, 'Hidden by inactive parent district', NULL, '[]'::jsonb,
      NULL, NULL, NULL, NULL, NULL, NULL,
      NULL, NULL, 120, 'active', false
    ),
    (
      v_branch_standalone, NULL, 'Standalone Active Mission', 'PUB-STD',
      '7 Harbor Rd', 'Bo', 'Southern', 'Sierra Leone',
      '+232-76-333333', 'bo@faithhealingbiblechurch.org', 'Standalone public mission',
      NULL, '[]'::jsonb,
      NULL, NULL, NULL, NULL, NULL, NULL,
      7.964700, -11.738300, 150, 'active', false
    );

  INSERT INTO auth.users (id, email)
  VALUES (v_auth_user, 'branch-member-loc@example.invalid');

  INSERT INTO public.profiles (id, auth_user_id, branch_id, first_name, last_name, portal_access_status)
  VALUES (v_profile, v_auth_user, v_branch_active, 'Branch', 'Member', 'active');

  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  SELECT v_profile, r.id, 'branch', v_branch_active, true
  FROM public.roles r
  WHERE r.name = 'member';
END;
$fixtures$;

SET LOCAL ROLE anon;
DO $anon_checks$
DECLARE
  v_dist_count integer;
  v_branch_count integer;
  v_branch record;
BEGIN
  BEGIN
    PERFORM 1 FROM public.districts LIMIT 1;
    RAISE EXCEPTION 'Anonymous role unexpectedly selected directly from public.districts.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM 1 FROM public.church_branches LIMIT 1;
    RAISE EXCEPTION 'Anonymous role unexpectedly selected directly from public.church_branches.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  SELECT count(*) INTO v_dist_count
  FROM public.get_public_website_districts()
  WHERE id = 'f1000000-0000-4000-8000-000000000001';
  IF v_dist_count <> 1 THEN
    RAISE EXCEPTION 'Expected active public district projection; found %.', v_dist_count;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.get_public_website_districts()
    WHERE id = 'f1000000-0000-4000-8000-000000000002'
  ) THEN
    RAISE EXCEPTION 'Public district projection exposed inactive district.';
  END IF;

  SELECT count(*) INTO v_branch_count
  FROM public.get_public_website_branches()
  WHERE id IN (
    'f2000000-0000-4000-8000-000000000001',
    'f2000000-0000-4000-8000-000000000004'
  );
  IF v_branch_count <> 2 THEN
    RAISE EXCEPTION 'Expected active + standalone public branches; found %.', v_branch_count;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.get_public_website_branches()
    WHERE id IN (
      'f2000000-0000-4000-8000-000000000002',
      'f2000000-0000-4000-8000-000000000003'
    )
  ) THEN
    RAISE EXCEPTION 'Public branch projection exposed archived or inactive-district branch.';
  END IF;

  SELECT * INTO v_branch
  FROM public.get_public_website_branches()
  WHERE id = 'f2000000-0000-4000-8000-000000000001';

  IF v_branch.name <> 'Public Active Branch'
     OR v_branch.pastor_name <> 'Rev. Esther Bangura'
     OR v_branch.pastor_photo_url <> '/assets/esther.jpg'
     OR v_branch.gallery_images <> '["https://cdn.example.org/branches/g1.jpg", "/assets/sanctuary.jpg"]'::jsonb
     OR abs(v_branch.latitude - 8.484) > 0.0001 THEN
    RAISE EXCEPTION 'Public branch projection altered expected display fields or failed URL sanitization.';
  END IF;
END;
$anon_checks$;

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'f3000000-0000-4000-8000-000000000001', true);

DO $authenticated_scope_checks$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.church_branches
    WHERE id = 'f2000000-0000-4000-8000-000000000001'
  ) OR EXISTS (
    SELECT 1 FROM public.church_branches
    WHERE id = 'f2000000-0000-4000-8000-000000000004'
  ) THEN
    RAISE EXCEPTION 'Authenticated branch RLS isolation did not behave as expected.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.districts
    WHERE id = 'f1000000-0000-4000-8000-000000000001'
  ) OR EXISTS (
    SELECT 1 FROM public.districts
    WHERE id = 'f1000000-0000-4000-8000-000000000002'
  ) THEN
    RAISE EXCEPTION 'Authenticated district RLS isolation did not behave as expected.';
  END IF;
END;
$authenticated_scope_checks$;

ROLLBACK;
