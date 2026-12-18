-- Regression test for 20261218000500_align_directory_scope_and_district_helper.sql
-- Verifies:
-- 1. private.has_permission_for_district delegates cleanly to private.has_district_permission
--    and strictly returns false when p_district_id IS NULL.
-- 2. Church-wide admin (manage_members at church scope) can view and filter members across
--    districts and standalone branches via profiles_scoped_read and search_member_directory.
-- 3. District-scoped district_admin sees ONLY members in assigned district branches (including
--    archived within their district) and NEVER members in another district, standalone branches,
--    or archived/personal fields of a home branch outside their assigned district.
-- 4. Branch-scoped admin remains strictly isolated to their own branch.

BEGIN;

DO $setup$
DECLARE
  v_dist_a uuid := gen_random_uuid();
  v_dist_b uuid := gen_random_uuid();
  v_branch_a1 uuid := gen_random_uuid();
  v_branch_a2 uuid := gen_random_uuid();
  v_branch_b1 uuid := gen_random_uuid();
  v_branch_standalone uuid := gen_random_uuid();

  v_church_admin_auth uuid := gen_random_uuid();
  v_church_admin_profile uuid := gen_random_uuid();
  v_district_admin_auth uuid := gen_random_uuid();
  v_district_admin_profile uuid := gen_random_uuid();
  v_branch_admin_auth uuid := gen_random_uuid();
  v_branch_admin_profile uuid := gen_random_uuid();

  v_member_a1 uuid := gen_random_uuid();
  v_member_a2 uuid := gen_random_uuid();
  v_member_a2_arch uuid := gen_random_uuid();
  v_member_b1 uuid := gen_random_uuid();
  v_member_b1_arch uuid := gen_random_uuid();
  v_member_standalone uuid := gen_random_uuid();

  v_admin_role_id uuid;
  v_district_admin_role_id uuid;
BEGIN
  SELECT id INTO v_admin_role_id FROM public.roles WHERE name = 'admin' AND is_active LIMIT 1;
  SELECT id INTO v_district_admin_role_id FROM public.roles WHERE name = 'district_admin' AND is_active LIMIT 1;

  IF v_admin_role_id IS NULL OR v_district_admin_role_id IS NULL THEN
    RAISE EXCEPTION 'Required roles admin / district_admin not found.';
  END IF;

  INSERT INTO public.districts (id, name, region, country, status) VALUES
    (v_dist_a, 'Scope Test District A', 'West', 'Sierra Leone', 'active'),
    (v_dist_b, 'Scope Test District B', 'North', 'Sierra Leone', 'active');

  INSERT INTO public.church_branches (id, name, code, district_id, status, is_main_branch) VALUES
    (v_branch_a1, 'Scope Branch A1', 'SBA1-' || substr(v_branch_a1::text, 1, 6), v_dist_a, 'active', false),
    (v_branch_a2, 'Scope Branch A2', 'SBA2-' || substr(v_branch_a2::text, 1, 6), v_dist_a, 'active', false),
    (v_branch_b1, 'Scope Branch B1', 'SBB1-' || substr(v_branch_b1::text, 1, 6), v_dist_b, 'active', false),
    (v_branch_standalone, 'Scope Branch Standalone', 'SBS-' || substr(v_branch_standalone::text, 1, 6), NULL, 'active', false);

  INSERT INTO auth.users (id, email, raw_app_meta_data) VALUES
    (v_church_admin_auth, 'scope-church-admin@example.invalid', '{}'::jsonb),
    (v_district_admin_auth, 'scope-district-admin@example.invalid', '{}'::jsonb),
    (v_branch_admin_auth, 'scope-branch-admin@example.invalid', '{}'::jsonb);

  INSERT INTO public.profiles (
    id, auth_user_id, branch_id, first_name, last_name, email,
    portal_access_status, membership_status, record_status, membership_date, date_of_birth
  ) VALUES
    (v_church_admin_profile, v_church_admin_auth, v_branch_a1, 'Scope', 'ChurchAdmin', 'scope-church-admin@example.invalid', 'active', 'active', 'active', CURRENT_DATE, DATE '1985-01-01'),
    -- District admin assigned to District A, deliberately homed in Branch B1 (District B)
    -- to verify they cannot read archived records or personal fields of District B peers.
    (v_district_admin_profile, v_district_admin_auth, v_branch_b1, 'Scope', 'DistrictAdmin', 'scope-district-admin@example.invalid', 'active', 'active', 'active', CURRENT_DATE, DATE '1986-02-02'),
    (v_branch_admin_profile, v_branch_admin_auth, v_branch_a1, 'Scope', 'BranchAdmin', 'scope-branch-admin@example.invalid', 'active', 'active', 'active', CURRENT_DATE, DATE '1987-03-03'),
    (v_member_a1, NULL, v_branch_a1, 'Member', 'A1', 'scope-m-a1@example.invalid', 'not_invited', 'active', 'active', CURRENT_DATE, DATE '1990-01-01'),
    (v_member_a2, NULL, v_branch_a2, 'Member', 'A2', 'scope-m-a2@example.invalid', 'not_invited', 'active', 'active', CURRENT_DATE, DATE '1991-02-02'),
    (v_member_a2_arch, NULL, v_branch_a2, 'Member', 'A2Archived', 'scope-m-a2-arch@example.invalid', 'not_invited', 'archived', 'archived', CURRENT_DATE, DATE '1992-03-03'),
    (v_member_b1, NULL, v_branch_b1, 'Member', 'B1', 'scope-m-b1@example.invalid', 'not_invited', 'active', 'active', CURRENT_DATE, DATE '1993-04-04'),
    (v_member_b1_arch, NULL, v_branch_b1, 'Member', 'B1Archived', 'scope-m-b1-arch@example.invalid', 'not_invited', 'archived', 'archived', CURRENT_DATE, DATE '1994-05-05'),
    (v_member_standalone, NULL, v_branch_standalone, 'Member', 'Standalone', 'scope-m-standalone@example.invalid', 'not_invited', 'active', 'active', CURRENT_DATE, DATE '1995-06-06');

  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, district_id, is_active) VALUES
    (v_church_admin_profile, v_admin_role_id, 'church', NULL, NULL, true),
    (v_district_admin_profile, v_district_admin_role_id, 'district', NULL, v_dist_a, true),
    (v_branch_admin_profile, v_admin_role_id, 'branch', v_branch_a1, NULL, true);

  PERFORM set_config('scms.s_dist_a', v_dist_a::text, true);
  PERFORM set_config('scms.s_dist_b', v_dist_b::text, true);
  PERFORM set_config('scms.s_branch_a1', v_branch_a1::text, true);
  PERFORM set_config('scms.s_branch_a2', v_branch_a2::text, true);
  PERFORM set_config('scms.s_branch_b1', v_branch_b1::text, true);
  PERFORM set_config('scms.s_branch_standalone', v_branch_standalone::text, true);
  PERFORM set_config('scms.s_church_admin_auth', v_church_admin_auth::text, true);
  PERFORM set_config('scms.s_district_admin_auth', v_district_admin_auth::text, true);
  PERFORM set_config('scms.s_branch_admin_auth', v_branch_admin_auth::text, true);
  PERFORM set_config('scms.s_member_a1', v_member_a1::text, true);
  PERFORM set_config('scms.s_member_a2', v_member_a2::text, true);
  PERFORM set_config('scms.s_member_a2_arch', v_member_a2_arch::text, true);
  PERFORM set_config('scms.s_member_b1', v_member_b1::text, true);
  PERFORM set_config('scms.s_member_b1_arch', v_member_b1_arch::text, true);
  PERFORM set_config('scms.s_member_standalone', v_member_standalone::text, true);
END;
$setup$;

-- Verify helper consolidation definition references private.has_district_permission.
DO $helper_def$
DECLARE
  v_src text;
BEGIN
  SELECT prosrc INTO v_src
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'private' AND p.proname = 'has_permission_for_district';

  IF v_src IS NULL OR v_src NOT LIKE '%has_district_permission%' THEN
    RAISE EXCEPTION 'has_permission_for_district must delegate to has_district_permission.';
  END IF;
END;
$helper_def$;

SET LOCAL ROLE authenticated;

-- 1. Church-wide admin: NULL district returns false on has_permission_for_district,
--    true on has_district_permission, and can filter across all districts + standalone.
SELECT set_config('request.jwt.claim.sub', current_setting('scms.s_church_admin_auth'), true);
DO $church_admin_checks$
DECLARE
  v_page jsonb;
  v_standalone jsonb;
  v_arch jsonb;
BEGIN
  IF private.has_permission_for_district('manage_members', NULL) THEN
    RAISE EXCEPTION 'has_permission_for_district must return false when district_id IS NULL.';
  END IF;
  IF NOT private.has_permission_for_district('manage_members', current_setting('scms.s_dist_b')::uuid) THEN
    RAISE EXCEPTION 'Church-wide admin should pass has_permission_for_district for any district.';
  END IF;

  v_page := public.search_member_directory(NULL, NULL, NULL, NULL, current_setting('scms.s_dist_b')::uuid, false, NULL, NULL, NULL, false, 100, 0);
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_page->'items') AS e
    WHERE (e->>'id')::uuid = current_setting('scms.s_member_b1')::uuid
  ) THEN
    RAISE EXCEPTION 'Church-wide admin failed to view District B member in search_member_directory.';
  END IF;

  v_standalone := public.search_member_directory(NULL, NULL, NULL, NULL, NULL, true, NULL, NULL, NULL, false, 100, 0);
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_standalone->'items') AS e
    WHERE (e->>'id')::uuid = current_setting('scms.s_member_standalone')::uuid
  ) THEN
    RAISE EXCEPTION 'Church-wide admin failed to filter standalone branch members.';
  END IF;

  v_arch := public.search_member_directory(NULL, 'archived', NULL, NULL, current_setting('scms.s_dist_b')::uuid, false, NULL, NULL, NULL, true, 100, 0);
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_arch->'items') AS e
    WHERE (e->>'id')::uuid = current_setting('scms.s_member_b1_arch')::uuid
  ) THEN
    RAISE EXCEPTION 'Church-wide admin failed to view archived member in District B.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = current_setting('scms.s_member_b1')::uuid) THEN
    RAISE EXCEPTION 'profiles_scoped_read blocked church-wide admin from District B member.';
  END IF;
END;
$church_admin_checks$;

-- 2. District-scoped admin (District A, homed in Branch B1 of District B)
SELECT set_config('request.jwt.claim.sub', current_setting('scms.s_district_admin_auth'), true);
DO $district_admin_checks$
DECLARE
  v_dist_a jsonb;
  v_dist_b jsonb;
  v_standalone jsonb;
  v_arch jsonb;
  v_b1_dob text;
BEGIN
  IF private.has_permission_for_district('manage_members', NULL) THEN
    RAISE EXCEPTION 'District admin must get false for NULL district_id.';
  END IF;
  IF NOT private.has_permission_for_district('manage_members', current_setting('scms.s_dist_a')::uuid) THEN
    RAISE EXCEPTION 'District admin should pass has_permission_for_district for assigned district A.';
  END IF;
  IF private.has_permission_for_district('manage_members', current_setting('scms.s_dist_b')::uuid) THEN
    RAISE EXCEPTION 'District admin must fail has_permission_for_district for unassigned district B.';
  END IF;

  v_dist_a := public.search_member_directory(NULL, NULL, NULL, NULL, current_setting('scms.s_dist_a')::uuid, false, NULL, NULL, NULL, false, 100, 0);
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_dist_a->'items') AS e
    WHERE (e->>'id')::uuid = current_setting('scms.s_member_a1')::uuid
  ) OR NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_dist_a->'items') AS e
    WHERE (e->>'id')::uuid = current_setting('scms.s_member_a2')::uuid
  ) THEN
    RAISE EXCEPTION 'District admin failed to see all branches inside assigned District A.';
  END IF;

  -- Can see archived members in District A, never in District B.
  v_arch := public.search_member_directory(NULL, 'archived', NULL, NULL, NULL, false, NULL, NULL, NULL, true, 100, 0);
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_arch->'items') AS e
    WHERE (e->>'id')::uuid = current_setting('scms.s_member_a2_arch')::uuid
  ) THEN
    RAISE EXCEPTION 'District admin failed to view archived member in assigned District A.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_arch->'items') AS e
    WHERE (e->>'id')::uuid = current_setting('scms.s_member_b1_arch')::uuid
  ) THEN
    RAISE EXCEPTION 'District admin leaked archived member from home branch outside assigned district.';
  END IF;

  -- Home branch peer in District B is visible as active peer, with personal fields masked.
  v_dist_b := public.search_member_directory('B1', NULL, NULL, current_setting('scms.s_branch_b1')::uuid, current_setting('scms.s_dist_b')::uuid, false, NULL, NULL, NULL, false, 100, 0);
  SELECT e->>'date_of_birth' INTO v_b1_dob
  FROM jsonb_array_elements(v_dist_b->'items') AS e
  WHERE (e->>'id')::uuid = current_setting('scms.s_member_b1')::uuid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'District admin did not see active peer in home branch B1.';
  END IF;
  IF v_b1_dob IS NOT NULL THEN
    RAISE EXCEPTION 'District admin saw date_of_birth for peer in home branch outside managed district.';
  END IF;

  -- Cannot see standalone branch members.
  v_standalone := public.search_member_directory(NULL, NULL, NULL, NULL, NULL, true, NULL, NULL, NULL, false, 100, 0);
  IF (v_standalone->>'total_count')::int <> 0 THEN
    RAISE EXCEPTION 'District admin leaked standalone branch members.';
  END IF;

  -- Direct profiles SELECT matches scope (A2 visible, standalone not visible).
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = current_setting('scms.s_member_a2')::uuid) THEN
    RAISE EXCEPTION 'profiles_scoped_read blocked district admin from assigned District A branch A2.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = current_setting('scms.s_member_standalone')::uuid) THEN
    RAISE EXCEPTION 'profiles_scoped_read leaked standalone member to district admin.';
  END IF;
END;
$district_admin_checks$;

-- 3. Branch-scoped admin remains isolated to Branch A1 only.
SELECT set_config('request.jwt.claim.sub', current_setting('scms.s_branch_admin_auth'), true);
DO $branch_admin_checks$
DECLARE
  v_page jsonb;
BEGIN
  v_page := public.search_member_directory(NULL, NULL, NULL, NULL, current_setting('scms.s_dist_a')::uuid, false, NULL, NULL, NULL, false, 100, 0);
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_page->'items') AS e
    WHERE (e->>'id')::uuid = current_setting('scms.s_member_a2')::uuid
  ) THEN
    RAISE EXCEPTION 'Branch admin leaked member from sibling branch A2 in same district.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = current_setting('scms.s_member_a2')::uuid) THEN
    RAISE EXCEPTION 'profiles_scoped_read leaked sibling branch A2 member to branch A1 admin.';
  END IF;
END;
$branch_admin_checks$;

ROLLBACK;
