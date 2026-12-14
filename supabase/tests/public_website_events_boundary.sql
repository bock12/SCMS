-- WEB-CMS-003B (WEB-SEC-02) disposable PostgreSQL privilege & boundary verification:
-- 1. Verifies anon cannot SELECT or perform DML on public.events (no anon table grant or anon SELECT policy).
-- 2. Verifies public.get_public_website_events() is SECURITY DEFINER with search_path=''
--    and executable only by anon and authenticated.
-- 3. Verifies public.get_public_website_events() excludes internal columns (created_by_profile_id, created_at, updated_at),
--    filters out cancelled, completed, and expired one-time events while keeping active recurring series,
--    and sanitizes unsafe virtual_link / featured_image URLs.
-- 4. Verifies authenticated operational reads (events_authenticated_read) remain intact.

BEGIN;

DO $privilege_checks$
DECLARE
  v_result_sig text;
  v_bad_col text;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_class c
    WHERE c.oid = 'public.events'::regclass
      AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'RLS must remain enabled on public.events.';
  END IF;

  IF has_table_privilege('anon', 'public.events', 'SELECT')
     OR has_table_privilege('anon', 'public.events', 'INSERT')
     OR has_table_privilege('anon', 'public.events', 'UPDATE')
     OR has_table_privilege('anon', 'public.events', 'DELETE') THEN
    RAISE EXCEPTION 'Anonymous role must not retain direct table privileges on public.events.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'events'
      AND cmd = 'SELECT'
      AND 'anon' = ANY(roles)
  ) THEN
    RAISE EXCEPTION 'Anonymous SELECT policy must not exist on public.events.';
  END IF;

  IF NOT has_table_privilege('authenticated', 'public.events', 'SELECT') THEN
    RAISE EXCEPTION 'Authenticated operational SELECT privilege on public.events must remain intact.';
  END IF;

  IF has_table_privilege('authenticated', 'public.events', 'INSERT')
     OR has_table_privilege('authenticated', 'public.events', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.events', 'DELETE') THEN
    RAISE EXCEPTION 'Authenticated role must not gain direct DML privileges on public.events.';
  END IF;

  IF NOT has_function_privilege('anon', 'public.get_public_website_events()', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.get_public_website_events()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Public website events RPC must remain executable by anon and authenticated.';
  END IF;

  IF has_function_privilege('public', 'public.get_public_website_events()', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.get_public_website_events()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Public website events RPC execute grants must remain restricted to anon and authenticated.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_proc p
    WHERE p.oid = 'public.get_public_website_events()'::regprocedure
      AND p.prosecdef
      AND EXISTS (
        SELECT 1
        FROM unnest(p.proconfig) setting
        WHERE split_part(setting, '=', 1) = 'search_path'
          AND trim(both '"' FROM split_part(setting, '=', 2)) = ''
      )
  ) THEN
    RAISE EXCEPTION 'public.get_public_website_events() must be SECURITY DEFINER with search_path="".';
  END IF;

  v_result_sig := pg_get_function_result('public.get_public_website_events()'::regprocedure);
  FOREACH v_bad_col IN ARRAY ARRAY[
    'created_by_profile_id',
    'created_at',
    'updated_at'
  ] LOOP
    IF position(v_bad_col IN v_result_sig) > 0 THEN
      RAISE EXCEPTION 'public.get_public_website_events() unexpectedly exposes column: %', v_bad_col;
    END IF;
  END LOOP;
END;
$privilege_checks$;

DO $seed_fixtures$
DECLARE
  v_dist_1 uuid := 'f0000000-0000-4000-8000-000000000001';
  v_dist_2 uuid := 'f0000000-0000-4000-8000-000000000002';
  v_branch_1 uuid := 'f1000000-0000-4000-8000-000000000001';
  v_branch_2 uuid := 'f1000000-0000-4000-8000-000000000002';
  v_admin_auth uuid := 'f2000000-0000-4000-8000-000000000001';
  v_member_auth uuid := 'f2000000-0000-4000-8000-000000000002';
  v_admin_prof uuid := 'f3000000-0000-4000-8000-000000000001';
  v_member_prof uuid := 'f3000000-0000-4000-8000-000000000002';
BEGIN
  INSERT INTO public.districts (id, name, region, country, status) VALUES
    (v_dist_1, 'Events Boundary District 1', 'Western', 'Sierra Leone', 'active'),
    (v_dist_2, 'Events Boundary District 2', 'Northern', 'Sierra Leone', 'active');

  INSERT INTO public.church_branches (id, district_id, name, code, country, is_main_branch) VALUES
    (v_branch_1, v_dist_1, 'Events Boundary Branch 1', 'EVB-1', 'Sierra Leone', false),
    (v_branch_2, v_dist_2, 'Events Boundary Branch 2', 'EVB-2', 'Sierra Leone', false);

  INSERT INTO auth.users (id, email) VALUES
    (v_admin_auth, 'evt-boundary-admin@example.invalid'),
    (v_member_auth, 'evt-boundary-member@example.invalid');

  INSERT INTO public.profiles (
    id, auth_user_id, branch_id, first_name, last_name, portal_access_status, record_status, membership_status
  ) VALUES
    (v_admin_prof, v_admin_auth, v_branch_1, 'Events', 'Admin', 'active', 'active', 'active'),
    (v_member_prof, v_member_auth, v_branch_1, 'Events', 'Member', 'active', 'active', 'active');

  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  SELECT v_admin_prof, r.id, 'church', NULL, true FROM public.roles r WHERE r.name = 'super_admin';
  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  SELECT v_member_prof, r.id, 'branch', v_branch_1, true FROM public.roles r WHERE r.name = 'member';

  INSERT INTO public.events (
    id, branch_id, district_id, event_level, title, description, category,
    start_time, end_time, location, is_virtual, virtual_link, featured_image,
    organizer_name, target_audience, registration_required, max_attendees, registered_count,
    status, recurrence, recurrence_pattern, created_by_profile_id
  ) VALUES
    (
      'f5000000-0000-4000-8000-000000000001', v_branch_1, v_dist_1, 'branch',
      'Boundary Upcoming Worship', 'Public upcoming service', 'Worship Service',
      now() + interval '2 days', now() + interval '2 days 2 hours', 'Main Sanctuary',
      true, 'https://live.example.org/sunday', 'https://cdn.example.org/events/worship.jpg',
      'Worship Team', 'All Congregation', true, 300, 12,
      'upcoming', 'one_time', NULL, v_admin_prof
    ),
    (
      'f5000000-0000-4000-8000-000000000002', NULL, NULL, 'church',
      'Boundary Ongoing Convocation', 'General church ongoing gathering', 'Conference',
      now() - interval '1 hour', now() + interval '3 hours', 'Convention Hall',
      false, NULL, NULL,
      'General Council', 'All Congregation', false, NULL, 0,
      'ongoing', 'one_time', NULL, v_admin_prof
    ),
    (
      'f5000000-0000-4000-8000-000000000003', v_branch_2, v_dist_2, 'branch',
      'Boundary Active Past Recurring', 'Past base timestamp weekly event must project forward', 'Worship Service',
      now() - interval '14 days', now() - interval '14 days' + interval '2 hours', 'Branch 2 Hall',
      false, 'javascript:alert(1)', '//evil.example/payload.png',
      'Branch 2 Team', 'All Congregation', false, NULL, 0,
      'upcoming', 'weekly', 'Every Sunday', v_admin_prof
    ),
    (
      'f5000000-0000-4000-8000-000000000004', v_branch_1, v_dist_1, 'branch',
      'Boundary Expired One-Time', 'Past one-time event must stay hidden', 'Fellowship & Social',
      now() - interval '3 days', now() - interval '3 days' + interval '2 hours', 'Hall A',
      false, NULL, NULL,
      'Hospitality', 'All Congregation', false, NULL, 0,
      'upcoming', 'one_time', NULL, v_admin_prof
    ),
    (
      'f5000000-0000-4000-8000-000000000005', v_branch_1, v_dist_1, 'branch',
      'Boundary Cancelled Vigil', 'Cancelled event must stay hidden', 'Prayer & Fasting',
      now() + interval '5 days', now() + interval '5 days 2 hours', 'Main Sanctuary',
      false, NULL, NULL,
      'Prayer Band', 'All Congregation', false, NULL, 0,
      'cancelled', 'one_time', NULL, v_admin_prof
    ),
    (
      'f5000000-0000-4000-8000-000000000006', v_branch_1, v_dist_1, 'branch',
      'Boundary Completed Seminar', 'Completed event must stay hidden', 'Leadership',
      now() + interval '1 day', now() + interval '1 day 2 hours', 'Conference Room',
      false, NULL, NULL,
      'Leadership', 'Leaders', false, NULL, 0,
      'completed', 'one_time', NULL, v_admin_prof
    );
END;
$seed_fixtures$;

-- Anonymous caller checks
SET LOCAL ROLE anon;

DO $anon_boundary_checks$
DECLARE
  v_pub_count integer;
  v_sanitized record;
BEGIN
  BEGIN
    PERFORM 1 FROM public.events LIMIT 1;
    RAISE EXCEPTION 'Anonymous role unexpectedly selected directly from public.events.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  SELECT count(*) INTO v_pub_count
  FROM public.get_public_website_events()
  WHERE id IN (
    'f5000000-0000-4000-8000-000000000001',
    'f5000000-0000-4000-8000-000000000002',
    'f5000000-0000-4000-8000-000000000003'
  );
  IF v_pub_count <> 3 THEN
    RAISE EXCEPTION 'Expected 3 qualifying events from get_public_website_events(), found %', v_pub_count;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.get_public_website_events()
    WHERE id IN (
      'f5000000-0000-4000-8000-000000000004',
      'f5000000-0000-4000-8000-000000000005',
      'f5000000-0000-4000-8000-000000000006'
    )
  ) THEN
    RAISE EXCEPTION 'get_public_website_events() leaked expired one-time, cancelled, or completed events.';
  END IF;

  SELECT virtual_link, featured_image INTO v_sanitized
  FROM public.get_public_website_events()
  WHERE id = 'f5000000-0000-4000-8000-000000000003';

  IF v_sanitized.virtual_link IS NOT NULL OR v_sanitized.featured_image IS NOT NULL THEN
    RAISE EXCEPTION 'get_public_website_events() failed to sanitize unsafe virtual_link or featured_image.';
  END IF;
END;
$anon_boundary_checks$;

-- Authenticated operational reads must remain unaffected
RESET ROLE;
SET LOCAL ROLE authenticated;

SELECT set_config('request.jwt.claim.sub', 'f2000000-0000-4000-8000-000000000002', true);
DO $authenticated_member_read_check$
DECLARE
  v_visible integer;
  v_other_branch integer;
BEGIN
  SELECT count(*) INTO v_visible
  FROM public.events
  WHERE id IN (
    'f5000000-0000-4000-8000-000000000001',
    'f5000000-0000-4000-8000-000000000002'
  );
  IF v_visible <> 2 THEN
    RAISE EXCEPTION 'Authenticated member lost operational read access on branch/church events (found %).', v_visible;
  END IF;

  SELECT count(*) INTO v_other_branch
  FROM public.events
  WHERE id = 'f5000000-0000-4000-8000-000000000003';
  IF v_other_branch <> 0 THEN
    RAISE EXCEPTION 'Branch member unexpectedly read another district branch-level event directly from public.events.';
  END IF;
END;
$authenticated_member_read_check$;

SELECT set_config('request.jwt.claim.sub', 'f2000000-0000-4000-8000-000000000001', true);
DO $authenticated_admin_read_check$
DECLARE
  v_admin_visible integer;
BEGIN
  SELECT count(*) INTO v_admin_visible
  FROM public.events
  WHERE id IN (
    'f5000000-0000-4000-8000-000000000001',
    'f5000000-0000-4000-8000-000000000005',
    'f5000000-0000-4000-8000-000000000006'
  );
  IF v_admin_visible <> 3 THEN
    RAISE EXCEPTION 'Authenticated super_admin lost operational read access on managed events (found %).', v_admin_visible;
  END IF;
END;
$authenticated_admin_read_check$;

ROLLBACK;
