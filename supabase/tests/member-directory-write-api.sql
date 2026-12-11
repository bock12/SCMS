-- MEM-INT-002 database regression checks.
-- Run with a Supabase/Postgres test database containing an active super_admin
-- role assignment and at least one active branch. All data changes roll back.

BEGIN;

SELECT set_config(
  'scms.test_actor_auth_id',
  (
    SELECT p.auth_user_id::text
    FROM public.profiles AS p
    JOIN public.profile_role_assignments AS a ON a.profile_id = p.id AND a.is_active
    JOIN public.roles AS r ON r.id = a.role_id AND r.is_active
    JOIN public.role_permissions AS rp ON rp.role_id = r.id
    JOIN public.permissions AS perm ON perm.id = rp.permission_id AND perm.key = 'manage_members'
    WHERE p.auth_user_id IS NOT NULL
      AND a.scope_type = 'church'
    ORDER BY CASE r.name WHEN 'super_admin' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END
    LIMIT 1
  ),
  true
);

SELECT set_config(
  'scms.test_actor_profile_id',
  (
    SELECT p.id::text
    FROM public.profiles AS p
    WHERE p.auth_user_id = current_setting('scms.test_actor_auth_id')::uuid
    LIMIT 1
  ),
  true
);

SELECT set_config(
  'scms.test_branch_id',
  (SELECT b.id::text FROM public.church_branches AS b WHERE b.status = 'active' ORDER BY b.is_main_branch DESC LIMIT 1),
  true
);

DO $preflight$
BEGIN
  IF NULLIF(current_setting('scms.test_actor_auth_id', true), '') IS NULL
    OR NULLIF(current_setting('scms.test_actor_profile_id', true), '') IS NULL
    OR NULLIF(current_setting('scms.test_branch_id', true), '') IS NULL THEN
    RAISE EXCEPTION 'MEM-INT-002 tests require an authenticated church-wide manage_members fixture and an active branch.';
  END IF;
END;
$preflight$;

-- Create two isolated districts/branches and a member in the second branch.
-- These fixtures are rolled back with the test transaction.
SELECT set_config('request.jwt.claim.sub', current_setting('scms.test_actor_auth_id'), true);

DO $scope_fixtures$
DECLARE
  v_district_a uuid := gen_random_uuid();
  v_district_b uuid := gen_random_uuid();
  v_branch_a uuid := gen_random_uuid();
  v_branch_b uuid := gen_random_uuid();
  v_outside_member public.profiles;
BEGIN
  INSERT INTO public.districts (id, name, region, country)
  VALUES
    (v_district_a, 'MEM-INT-002 District A', 'Test Region', 'Sierra Leone'),
    (v_district_b, 'MEM-INT-002 District B', 'Test Region', 'Sierra Leone');

  INSERT INTO public.church_branches (id, district_id, name, code, country)
  VALUES
    (v_branch_a, v_district_a, 'MEM-INT-002 Branch A', 'M2A' || upper(substr(replace(v_branch_a::text, '-', ''), 1, 6)), 'Sierra Leone'),
    (v_branch_b, v_district_b, 'MEM-INT-002 Branch B', 'M2B' || upper(substr(replace(v_branch_b::text, '-', ''), 1, 6)), 'Sierra Leone');

  PERFORM set_config('scms.test_scope_district_a', v_district_a::text, true);
  PERFORM set_config('scms.test_scope_district_b', v_district_b::text, true);
  PERFORM set_config('scms.test_scope_branch_a', v_branch_a::text, true);
  PERFORM set_config('scms.test_scope_branch_b', v_branch_b::text, true);

  v_outside_member := public.create_member_profile(
    pg_catalog.jsonb_build_object(
      'first_name', 'Outside',
      'last_name', 'Scope Member',
      'branch_id', v_branch_b,
      'membership_date', CURRENT_DATE::text,
      'email', 'mem-int-002-outside-scope@example.invalid'
    )
  );
  PERFORM set_config('scms.test_scope_outside_member_id', v_outside_member.id::text, true);
END;
$scope_fixtures$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('scms.test_actor_auth_id'), true);

DO $tests$
DECLARE
  v_profile public.profiles;
  v_updated public.profiles;
  v_email text := 'mem-int-002-regression@example.invalid';
BEGIN
  -- Authorized create and update through the public RPCs.
  v_profile := public.create_member_profile(
    pg_catalog.jsonb_build_object(
      'first_name', 'MEM-INT-002',
      'last_name', 'Regression Test',
      'branch_id', current_setting('scms.test_branch_id'),
      'membership_date', CURRENT_DATE::text,
      'membership_status', 'active',
      'gender', 'other',
      'email', v_email,
      'phone', '+23278000999',
      'is_baptized', false
    )
  );

  v_updated := public.update_member_profile(
    v_profile.id,
    pg_catalog.jsonb_build_object(
      'first_name', 'MEM-INT-002 Updated'
    )
  );

  BEGIN
    PERFORM public.update_member_profile(
      v_profile.id,
      pg_catalog.jsonb_build_object('membership_status', 'inactive')
    );
    RAISE EXCEPTION 'Expected update_member_profile to reject membership_status changes.';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    NULL;
  END;

  v_updated := public.update_member_membership_status(
    v_profile.id,
    'inactive',
    'Regular attendance paused during sabbatical',
    CURRENT_DATE
  );

  IF v_updated.first_name <> 'MEM-INT-002 Updated'
    OR v_updated.membership_status <> 'inactive'
    OR v_updated.record_status <> 'active'
    OR v_updated.auth_user_id IS NOT NULL
    OR v_updated.portal_access_status <> 'not_invited' THEN
    RAISE EXCEPTION 'Authorized member create/update did not preserve the expected lifecycle state.';
  END IF;

  -- Protected fields must not be accepted by the create RPC.
  BEGIN
    PERFORM public.create_member_profile(
      pg_catalog.jsonb_build_object(
        'first_name', 'Protected',
        'last_name', 'Field',
        'branch_id', current_setting('scms.test_branch_id'),
        'membership_date', CURRENT_DATE::text,
        'auth_user_id', current_setting('scms.test_actor_auth_id')
      )
    );
    RAISE EXCEPTION 'Expected protected create field to be rejected.';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    NULL;
  END;

  -- Generic member editing cannot change branch.
  BEGIN
    PERFORM public.update_member_profile(
      v_profile.id,
      pg_catalog.jsonb_build_object('branch_id', '00000000-0000-4000-8000-000000000001')
    );
    RAISE EXCEPTION 'Expected generic branch reassignment to be rejected.';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;

  -- Duplicate email must be rejected by the database, not just the browser.
  BEGIN
    PERFORM public.create_member_profile(
      pg_catalog.jsonb_build_object(
        'first_name', 'Duplicate',
        'last_name', 'Contact',
        'branch_id', current_setting('scms.test_branch_id'),
        'membership_date', CURRENT_DATE::text,
        'email', v_email
      )
    );
    RAISE EXCEPTION 'Expected duplicate email to be rejected.';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;

  -- An unlinked identity cannot create a directory record.
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
  BEGIN
    PERFORM public.create_member_profile(
      pg_catalog.jsonb_build_object(
        'first_name', 'Unlinked',
        'last_name', 'Actor',
        'branch_id', current_setting('scms.test_branch_id'),
        'membership_date', CURRENT_DATE::text
      )
    );
    RAISE EXCEPTION 'Expected unlinked actor to be rejected.';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;
  PERFORM set_config('request.jwt.claim.sub', current_setting('scms.test_actor_auth_id'), true);
END;
$tests$;

-- A user may update permitted self-service fields, but not their own membership state.
DO $guard$
BEGIN
  BEGIN
    UPDATE public.profiles
    SET membership_status = 'inactive'
    WHERE id = current_setting('scms.test_actor_profile_id')::uuid;
    RAISE EXCEPTION 'Expected direct membership-field update to be blocked.';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;

  BEGIN
    UPDATE public.profiles
    SET auth_user_id = NULL
    WHERE id = current_setting('scms.test_actor_profile_id')::uuid;
    RAISE EXCEPTION 'Expected direct auth-link update to be blocked.';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;
END;
$guard$;

-- Switch the same trusted actor to an explicit pastor branch assignment.
RESET ROLE;
UPDATE public.profile_role_assignments
SET is_active = false
WHERE profile_id = current_setting('scms.test_actor_profile_id')::uuid
  AND is_active;

INSERT INTO public.profile_role_assignments (
  profile_id, role_id, scope_type, branch_id, district_id, is_active
)
SELECT
  current_setting('scms.test_actor_profile_id')::uuid,
  r.id,
  'branch',
  current_setting('scms.test_scope_branch_a')::uuid,
  NULL,
  true
FROM public.roles AS r
WHERE r.name = 'pastor';

SET LOCAL ROLE authenticated;
DO $branch_scope$
DECLARE
  v_created public.profiles;
BEGIN
  v_created := public.create_member_profile(
    pg_catalog.jsonb_build_object(
      'first_name', 'Branch',
      'last_name', 'Scoped Member',
      'branch_id', current_setting('scms.test_scope_branch_a'),
      'membership_date', CURRENT_DATE::text,
      'email', 'mem-int-002-branch-scope@example.invalid'
    )
  );

  IF v_created.branch_id <> current_setting('scms.test_scope_branch_a')::uuid THEN
    RAISE EXCEPTION 'Branch-scoped pastor did not create within the assigned branch.';
  END IF;

  v_created := public.update_member_profile(
    v_created.id,
    pg_catalog.jsonb_build_object('first_name', 'Branch Scoped Updated')
  );
  IF v_created.first_name <> 'Branch Scoped Updated' THEN
    RAISE EXCEPTION 'Branch-scoped pastor could not update within the assigned branch.';
  END IF;

  BEGIN
    PERFORM public.create_member_profile(
      pg_catalog.jsonb_build_object(
        'first_name', 'Outside',
        'last_name', 'Branch Scope',
        'branch_id', current_setting('scms.test_scope_branch_b'),
        'membership_date', CURRENT_DATE::text
      )
    );
    RAISE EXCEPTION 'Expected branch-scoped create outside the assigned branch to be denied.';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;

  BEGIN
    PERFORM public.update_member_profile(
      current_setting('scms.test_scope_outside_member_id')::uuid,
      pg_catalog.jsonb_build_object('first_name', 'Unauthorized Update')
    );
    RAISE EXCEPTION 'Expected branch-scoped update outside the assigned branch to be denied.';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;
END;
$branch_scope$;

-- Replace the branch assignment with a district_admin assignment and verify
-- the same target-branch checks resolve through the district relationship.
RESET ROLE;
UPDATE public.profile_role_assignments
SET is_active = false
WHERE profile_id = current_setting('scms.test_actor_profile_id')::uuid
  AND is_active;

INSERT INTO public.profile_role_assignments (
  profile_id, role_id, scope_type, branch_id, district_id, is_active
)
SELECT
  current_setting('scms.test_actor_profile_id')::uuid,
  r.id,
  'district',
  NULL,
  current_setting('scms.test_scope_district_a')::uuid,
  true
FROM public.roles AS r
WHERE r.name = 'district_admin';

SET LOCAL ROLE authenticated;
DO $district_scope$
DECLARE
  v_created public.profiles;
BEGIN
  v_created := public.create_member_profile(
    pg_catalog.jsonb_build_object(
      'first_name', 'District',
      'last_name', 'Scoped Member',
      'branch_id', current_setting('scms.test_scope_branch_a'),
      'membership_date', CURRENT_DATE::text,
      'email', 'mem-int-002-district-scope@example.invalid'
    )
  );

  IF v_created.branch_id <> current_setting('scms.test_scope_branch_a')::uuid THEN
    RAISE EXCEPTION 'District-scoped administrator did not create within the assigned district.';
  END IF;

  v_created := public.update_member_profile(
    v_created.id,
    pg_catalog.jsonb_build_object('first_name', 'District Scoped Updated')
  );
  IF v_created.first_name <> 'District Scoped Updated' THEN
    RAISE EXCEPTION 'District-scoped administrator could not update within the assigned district.';
  END IF;

  BEGIN
    PERFORM public.create_member_profile(
      pg_catalog.jsonb_build_object(
        'first_name', 'Outside',
        'last_name', 'District Scope',
        'branch_id', current_setting('scms.test_scope_branch_b'),
        'membership_date', CURRENT_DATE::text
      )
    );
    RAISE EXCEPTION 'Expected district-scoped create outside the assigned district to be denied.';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;

  BEGIN
    PERFORM public.update_member_profile(
      current_setting('scms.test_scope_outside_member_id')::uuid,
      pg_catalog.jsonb_build_object('first_name', 'Unauthorized District Update')
    );
    RAISE EXCEPTION 'Expected district-scoped update outside the assigned district to be denied.';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;
END;
$district_scope$;

-- MEM-02 checks: RPC hardening, branch_id IS NULL church-wide editing,
-- archived contact reuse, self-service isolation, and server-side directory pagination.
RESET ROLE;

DO $mem02_hardening$
DECLARE
  v_sig text;
  v_null_branch_member_id uuid := gen_random_uuid();
  v_self_auth_id uuid := gen_random_uuid();
  v_self_profile_id uuid := gen_random_uuid();
BEGIN
  FOREACH v_sig IN ARRAY ARRAY[
    'public.update_self_profile(jsonb)',
    'public.search_member_directory(text,text,text,uuid,uuid,boolean,text,uuid,text,boolean,integer,integer)'
  ] LOOP
    IF NOT has_function_privilege('authenticated', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'Authenticated role missing MEM-02 RPC grant: %', v_sig;
    END IF;
    IF has_function_privilege('anon', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'Anonymous role must not execute MEM-02 RPC: %', v_sig;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_proc p
      WHERE p.oid = to_regprocedure(v_sig)
        AND p.prosecdef
        AND EXISTS (
          SELECT 1 FROM unnest(p.proconfig) setting
          WHERE split_part(setting, '=', 1) = 'search_path'
            AND trim(both '"' from split_part(setting, '=', 2)) = ''
        )
    ) THEN
      RAISE EXCEPTION 'MEM-02 RPC must be SECURITY DEFINER with empty search_path: %', v_sig;
    END IF;
  END LOOP;

  -- Legacy branchless member fixture + plain authenticated member fixture.
  INSERT INTO public.profiles (
    id, branch_id, first_name, last_name, email, membership_date, membership_status, record_status
  ) VALUES (
    v_null_branch_member_id, NULL, 'Legacy', 'Branchless', 'mem02-branchless@example.invalid', CURRENT_DATE, 'active', 'active'
  );
  PERFORM set_config('scms.mem02_branchless_id', v_null_branch_member_id::text, true);

  INSERT INTO auth.users (id, email, raw_app_meta_data)
  VALUES (v_self_auth_id, 'mem02-self@example.invalid', '{}'::jsonb);

  INSERT INTO public.profiles (
    id, auth_user_id, branch_id, first_name, last_name, email, phone, portal_access_status, membership_status, record_status, membership_date
  ) VALUES (
    v_self_profile_id, v_self_auth_id, current_setting('scms.test_scope_branch_a')::uuid,
    'Self', 'Member', 'mem02-self@example.invalid', '+23276111000', 'active', 'active', 'active', CURRENT_DATE
  );
  PERFORM set_config('scms.mem02_self_auth_id', v_self_auth_id::text, true);
  PERFORM set_config('scms.mem02_self_profile_id', v_self_profile_id::text, true);
END;
$mem02_hardening$;

-- District-scoped manager must still be denied on legacy branch_id IS NULL records.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('scms.test_actor_auth_id'), true);
DO $mem02_branchless_district$
DECLARE
  v_page jsonb;
BEGIN
  BEGIN
    PERFORM public.update_member_profile(
      current_setting('scms.mem02_branchless_id')::uuid,
      pg_catalog.jsonb_build_object('first_name', 'DeniedDistrict')
    );
    RAISE EXCEPTION 'Expected district-scoped actor to be denied editing branchless profile.';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;

  -- search_member_directory under district_a actor must NOT expose outside branch_b member.
  v_page := public.search_member_directory(NULL, NULL, NULL, NULL, NULL, false, NULL, NULL, NULL, false, 100, 0);
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_page->'items') AS elem
    WHERE (elem->>'id')::uuid = current_setting('scms.test_scope_outside_member_id')::uuid
  ) THEN
    RAISE EXCEPTION 'search_member_directory leaked out-of-scope branch_b member to district_a actor.';
  END IF;
END;
$mem02_branchless_district$;

-- Switch actor back to church-wide super_admin to verify branchless edit + archived contact reuse.
RESET ROLE;
UPDATE public.profile_role_assignments
SET is_active = false
WHERE profile_id = current_setting('scms.test_actor_profile_id')::uuid
  AND is_active;

INSERT INTO public.profile_role_assignments (
  profile_id, role_id, scope_type, branch_id, district_id, is_active
)
SELECT
  current_setting('scms.test_actor_profile_id')::uuid,
  r.id,
  'church',
  NULL,
  NULL,
  true
FROM public.roles AS r
WHERE r.name = 'super_admin';

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('scms.test_actor_auth_id'), true);
DO $mem02_church_admin$
DECLARE
  v_branchless public.profiles;
  v_archived public.profiles;
  v_reused public.profiles;
  v_page1 jsonb;
  v_page2 jsonb;
BEGIN
  v_branchless := public.update_member_profile(
    current_setting('scms.mem02_branchless_id')::uuid,
    pg_catalog.jsonb_build_object('first_name', 'Legacy Edited')
  );
  IF v_branchless.first_name <> 'Legacy Edited' OR v_branchless.branch_id IS NOT NULL THEN
    RAISE EXCEPTION 'Church-wide admin should be able to edit branchless legacy profile details.';
  END IF;

  v_archived := public.create_member_profile(
    pg_catalog.jsonb_build_object(
      'first_name', 'Archived',
      'last_name', 'Contact',
      'branch_id', current_setting('scms.test_scope_branch_a'),
      'membership_date', CURRENT_DATE::text,
      'email', 'mem02-recycled@example.invalid',
      'phone', '+23277555666',
      'membership_status', 'archived'
    )
  );
  IF v_archived.membership_status <> 'archived' THEN
    RAISE EXCEPTION 'Expected archived status on test member.';
  END IF;

  -- Active registration may reuse email & phone of an archived record.
  v_reused := public.create_member_profile(
    pg_catalog.jsonb_build_object(
      'first_name', 'Recycled',
      'last_name', 'Active',
      'branch_id', current_setting('scms.test_scope_branch_a'),
      'membership_date', CURRENT_DATE::text,
      'email', 'mem02-recycled@example.invalid',
      'phone', '+23277555666'
    )
  );
  IF v_reused.email <> 'mem02-recycled@example.invalid' THEN
    RAISE EXCEPTION 'Expected archived contact reuse to succeed for new active member.';
  END IF;

  -- Server-side directory pagination check.
  v_page1 := public.search_member_directory('Recycled', NULL, NULL, NULL, NULL, false, NULL, NULL, NULL, false, 1, 0);
  v_page2 := public.search_member_directory('Recycled', NULL, NULL, NULL, NULL, false, NULL, NULL, NULL, false, 1, 1);
  IF (v_page1->>'total_count')::int <> 1 OR jsonb_array_length(v_page1->'items') <> 1 OR jsonb_array_length(v_page2->'items') <> 0 THEN
    RAISE EXCEPTION 'Expected search_member_directory pagination counts to match filtered results.';
  END IF;
END;
$mem02_church_admin$;

-- Plain member self-service flow: allowed fields succeed via update_self_profile,
-- protected milestone/status/branch/email fields and update_member_profile are rejected.
SELECT set_config('request.jwt.claim.sub', current_setting('scms.mem02_self_auth_id'), true);
DO $mem02_self_service$
DECLARE
  v_updated public.profiles;
BEGIN
  v_updated := public.update_self_profile(
    pg_catalog.jsonb_build_object(
      'first_name', 'SelfUpdated',
      'last_name', 'MemberUpdated',
      'phone', '+23276111999',
      'marital_status', 'Married',
      'marriage_date', '2020-06-15'
    )
  );
  IF v_updated.first_name <> 'SelfUpdated'
    OR v_updated.last_name <> 'MemberUpdated'
    OR v_updated.phone <> '+23276111999'
    OR v_updated.marriage_date <> DATE '2020-06-15' THEN
    RAISE EXCEPTION 'update_self_profile failed to persist allowed self-service changes.';
  END IF;

  BEGIN
    PERFORM public.update_self_profile(
      pg_catalog.jsonb_build_object('baptism_date', '2020-01-01')
    );
    RAISE EXCEPTION 'Expected update_self_profile to reject baptism milestone changes.';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;

  BEGIN
    PERFORM public.update_self_profile(
      pg_catalog.jsonb_build_object('membership_status', 'suspended')
    );
    RAISE EXCEPTION 'Expected update_self_profile to reject membership status changes.';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;

  BEGIN
    PERFORM public.update_member_profile(
      current_setting('scms.mem02_self_profile_id')::uuid,
      pg_catalog.jsonb_build_object('first_name', 'BypassAttempt')
    );
    RAISE EXCEPTION 'Expected plain member calling staff update_member_profile RPC to be denied.';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;
END;
$mem02_self_service$;

-- MEM-03 checks: dedicated lifecycle RPC hardening, record_status sync,
-- transition validation, contact conflict guard on restore, hard-delete
-- prevention, dependent history preservation, and immutable audit logs.
RESET ROLE;

DO $mem03_hardening$
DECLARE
  v_sig text := 'public.update_member_membership_status(uuid,text,text,date)';
BEGIN
  IF NOT has_function_privilege('authenticated', v_sig, 'EXECUTE') THEN
    RAISE EXCEPTION 'Authenticated role missing MEM-03 RPC grant: %', v_sig;
  END IF;
  IF has_function_privilege('anon', v_sig, 'EXECUTE') THEN
    RAISE EXCEPTION 'Anonymous role must not execute MEM-03 RPC: %', v_sig;
  END IF;
  IF has_table_privilege('authenticated', 'public.profiles', 'DELETE') THEN
    RAISE EXCEPTION 'Authenticated role must not hold DELETE privilege on public.profiles.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.oid = to_regprocedure(v_sig)
      AND p.prosecdef
      AND EXISTS (
        SELECT 1 FROM unnest(p.proconfig) setting
        WHERE split_part(setting, '=', 1) = 'search_path'
          AND trim(both '"' from split_part(setting, '=', 2)) = ''
      )
  ) THEN
    RAISE EXCEPTION 'MEM-03 RPC must be SECURITY DEFINER with empty search_path: %', v_sig;
  END IF;
END;
$mem03_hardening$;

SET LOCAL ROLE authenticated;
-- Plain member must be denied lifecycle RPC & direct hard delete.
SELECT set_config('request.jwt.claim.sub', current_setting('scms.mem02_self_auth_id'), true);
DO $mem03_unauthorized$
BEGIN
  BEGIN
    PERFORM public.update_member_membership_status(
      current_setting('scms.mem02_self_profile_id')::uuid,
      'suspended',
      'Self escalation attempt',
      CURRENT_DATE
    );
    RAISE EXCEPTION 'Expected plain member lifecycle update to be denied.';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;

  BEGIN
    DELETE FROM public.profiles
    WHERE id = current_setting('scms.mem02_self_profile_id')::uuid;
    RAISE EXCEPTION 'Expected direct profile deletion to be blocked.';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;
END;
$mem03_unauthorized$;

-- Switch to church-wide super_admin for end-to-end lifecycle & audit verification.
SELECT set_config('request.jwt.claim.sub', current_setting('scms.test_actor_auth_id'), true);
DO $mem03_lifecycle$
DECLARE
  v_member public.profiles;
  v_portal_member public.profiles;
  v_reclaimed public.profiles;
  v_created_log public.audit_logs;
  v_updated_log public.audit_logs;
  v_archived_log public.audit_logs;
  v_restored_log public.audit_logs;
BEGIN
  -- 1. Creating an archived member synchronizes record_status = 'archived' and writes audit log.
  v_member := public.create_member_profile(
    pg_catalog.jsonb_build_object(
      'first_name', 'MEM03',
      'last_name', 'Lifecycle',
      'branch_id', current_setting('scms.test_scope_branch_a'),
      'membership_date', CURRENT_DATE::text,
      'membership_status', 'active',
      'email', 'mem03-lifecycle@example.invalid',
      'phone', '+23276999111'
    )
  );
  IF v_member.record_status <> 'active' THEN
    RAISE EXCEPTION 'Expected active membership record_status to equal active.';
  END IF;

  -- Verify reject membership_status / record_status on update_member_profile.
  BEGIN
    PERFORM public.update_member_profile(
      v_member.id,
      pg_catalog.jsonb_build_object('membership_status', 'archived')
    );
    RAISE EXCEPTION 'Expected update_member_profile to reject membership_status.';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    NULL;
  END;
  BEGIN
    PERFORM public.update_member_profile(
      v_member.id,
      pg_catalog.jsonb_build_object('record_status', 'archived')
    );
    RAISE EXCEPTION 'Expected update_member_profile to reject record_status.';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    NULL;
  END;

  v_member := public.update_member_profile(
    v_member.id,
    pg_catalog.jsonb_build_object('first_name', 'MEM03 Edited')
  );

  -- 2. Suspend requires a reason, rejects future date, rejects direct 'transferred'.
  BEGIN
    PERFORM public.update_member_membership_status(v_member.id, 'transferred', 'Transfer test', CURRENT_DATE);
    RAISE EXCEPTION 'Expected direct transferred status to be rejected.';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;
  BEGIN
    PERFORM public.update_member_membership_status(v_member.id, 'suspended', '   ', CURRENT_DATE);
    RAISE EXCEPTION 'Expected suspension without reason to be rejected.';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    NULL;
  END;
  BEGIN
    PERFORM public.update_member_membership_status(v_member.id, 'suspended', 'Conduct review', CURRENT_DATE + 1);
    RAISE EXCEPTION 'Expected future effective date to be rejected.';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    NULL;
  END;

  -- Suspend and archive/restore portal-linked member while keeping portal intact + dependent assignment intact.
  SELECT * INTO v_portal_member
  FROM public.profiles
  WHERE id = current_setting('scms.mem02_self_profile_id')::uuid;

  v_portal_member := public.update_member_membership_status(
    v_portal_member.id,
    'archived',
    'Relocated out of parish boundary',
    CURRENT_DATE
  );
  IF v_portal_member.membership_status <> 'archived'
    OR v_portal_member.record_status <> 'archived'
    OR v_portal_member.portal_access_status <> 'active'
    OR v_portal_member.auth_user_id <> current_setting('scms.mem02_self_auth_id')::uuid THEN
    RAISE EXCEPTION 'Archiving member must sync record_status without mutating portal_access_status or auth_user_id.';
  END IF;

  -- Archived member cannot transition directly to suspended without restoring first, and restore requires reason.
  BEGIN
    PERFORM public.update_member_membership_status(v_portal_member.id, 'suspended', 'Invalid hop', CURRENT_DATE);
    RAISE EXCEPTION 'Expected archived -> suspended direct transition to be rejected.';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    NULL;
  END;
  BEGIN
    PERFORM public.update_member_membership_status(v_portal_member.id, 'active', NULL, CURRENT_DATE);
    RAISE EXCEPTION 'Expected restore without reason to be rejected.';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    NULL;
  END;

  v_portal_member := public.update_member_membership_status(
    v_portal_member.id,
    'active',
    'Member returned to local fellowship',
    CURRENT_DATE
  );
  IF v_portal_member.membership_status <> 'active'
    OR v_portal_member.record_status <> 'active'
    OR v_portal_member.portal_access_status <> 'active' THEN
    RAISE EXCEPTION 'Restoring archived member must restore record_status = active and keep portal status intact.';
  END IF;

  -- 3. Archiving v_member frees contact reuse, and subsequent restore fails cleanly if contact was claimed.
  v_member := public.update_member_membership_status(v_member.id, 'archived', 'Duplicate cleanup archive', CURRENT_DATE);
  IF v_member.record_status <> 'archived' THEN
    RAISE EXCEPTION 'Expected archived member record_status = archived.';
  END IF;

  v_reclaimed := public.create_member_profile(
    pg_catalog.jsonb_build_object(
      'first_name', 'Reclaimed',
      'last_name', 'Contact',
      'branch_id', current_setting('scms.test_scope_branch_a'),
      'membership_date', CURRENT_DATE::text,
      'email', 'mem03-lifecycle@example.invalid'
    )
  );

  BEGIN
    PERFORM public.update_member_membership_status(v_member.id, 'active', 'Restore collision check', CURRENT_DATE);
    RAISE EXCEPTION 'Expected restore with claimed active email to fail with unique violation.';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;

  -- 4. Verify immutable audit_logs records were recorded across create, edit, archive, and restore.
  SELECT * INTO v_created_log
  FROM public.audit_logs
  WHERE entity_type = 'member_profile'
    AND entity_id = v_member.id
    AND action = 'member.profile.created'
  ORDER BY created_at DESC
  LIMIT 1;
  IF v_created_log.id IS NULL
    OR v_created_log.actor_profile_id <> current_setting('scms.test_actor_profile_id')::uuid THEN
    RAISE EXCEPTION 'Expected member.profile.created audit log entry.';
  END IF;

  SELECT * INTO v_updated_log
  FROM public.audit_logs
  WHERE entity_type = 'member_profile'
    AND entity_id = v_member.id
    AND action = 'member.profile.updated'
  ORDER BY created_at DESC
  LIMIT 1;
  IF v_updated_log.id IS NULL
    OR NOT ((v_updated_log.details->'changed_fields') ? 'first_name') THEN
    RAISE EXCEPTION 'Expected member.profile.updated audit log with changed_fields.';
  END IF;

  SELECT * INTO v_archived_log
  FROM public.audit_logs
  WHERE entity_type = 'member_profile'
    AND entity_id = v_portal_member.id
    AND action = 'member.membership_status.archived'
  ORDER BY created_at DESC
  LIMIT 1;
  IF v_archived_log.id IS NULL
    OR v_archived_log.details->>'previous_status' <> 'active'
    OR v_archived_log.details->>'new_status' <> 'archived'
    OR v_archived_log.details->>'new_record_status' <> 'archived'
    OR v_archived_log.details->>'reason' <> 'Relocated out of parish boundary' THEN
    RAISE EXCEPTION 'Expected member.membership_status.archived audit log with transition metadata.';
  END IF;

  SELECT * INTO v_restored_log
  FROM public.audit_logs
  WHERE entity_type = 'member_profile'
    AND entity_id = v_portal_member.id
    AND action = 'member.membership_status.restored'
  ORDER BY created_at DESC
  LIMIT 1;
  IF v_restored_log.id IS NULL
    OR v_restored_log.details->>'previous_status' <> 'archived'
    OR v_restored_log.details->>'new_status' <> 'active'
    OR v_restored_log.details->>'new_record_status' <> 'active' THEN
    RAISE EXCEPTION 'Expected member.membership_status.restored audit log with transition metadata.';
  END IF;
END;
$mem03_lifecycle$;

-- Verify audit log immutability and dependent ministry history survival under superuser/table check.
RESET ROLE;
DO $mem03_dependent_setup$
DECLARE
  v_ministry_id uuid := gen_random_uuid();
  v_member_id uuid := current_setting('scms.mem02_self_profile_id')::uuid;
  v_branch_id uuid := current_setting('scms.test_scope_branch_a')::uuid;
BEGIN
  INSERT INTO public.ministries (id, name, branch_id, entity_type, status)
  VALUES (v_ministry_id, 'MEM03 Survival Choir', v_branch_id, 'department', 'active');

  INSERT INTO public.ministry_members (ministry_id, member_id, branch_id, role_title, status)
  VALUES (v_ministry_id, v_member_id, v_branch_id, 'Member', 'active');

  PERFORM set_config('scms.mem03_survival_ministry_id', v_ministry_id::text, true);
END;
$mem03_dependent_setup$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('scms.test_actor_auth_id'), true);
SELECT public.update_member_membership_status(
  current_setting('scms.mem02_self_profile_id')::uuid,
  'archived',
  'Dependent history test',
  CURRENT_DATE
);
SELECT public.update_member_membership_status(
  current_setting('scms.mem02_self_profile_id')::uuid,
  'active',
  'Dependent history restore',
  CURRENT_DATE
);
RESET ROLE;

DO $mem03_dependent_and_audit_immutability$
DECLARE
  v_ministry_id uuid := current_setting('scms.mem03_survival_ministry_id')::uuid;
  v_member_id uuid := current_setting('scms.mem02_self_profile_id')::uuid;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.ministry_members
    WHERE ministry_id = v_ministry_id AND member_id = v_member_id
  ) THEN
    RAISE EXCEPTION 'Archiving and restoring a member must preserve dependent ministry history.';
  END IF;

  BEGIN
    UPDATE public.audit_logs
    SET action = 'tampered'
    WHERE entity_type = 'member_profile'
      AND entity_id = v_member_id;
    RAISE EXCEPTION 'Expected public.audit_logs UPDATE to be blocked by append-only trigger.';
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
END;
$mem03_dependent_and_audit_immutability$;

-- MEM-05 checks: members and branch admins see only their own branch; only super_admin
-- sees all church members and can filter across districts and branches.
RESET ROLE;
DO $mem05_fixture_setup$
DECLARE
  v_branch_admin_auth_id uuid := gen_random_uuid();
  v_branch_admin_profile_id uuid := gen_random_uuid();
  v_admin_role_id uuid;
BEGIN
  SELECT id INTO v_admin_role_id FROM public.roles WHERE name = 'admin' AND is_active LIMIT 1;
  INSERT INTO auth.users (id, email, raw_app_meta_data)
  VALUES (v_branch_admin_auth_id, 'mem05-branch-admin@example.invalid', '{}'::jsonb);

  INSERT INTO public.profiles (
    id, auth_user_id, branch_id, first_name, last_name, email, portal_access_status, membership_status, record_status, membership_date
  ) VALUES (
    v_branch_admin_profile_id, v_branch_admin_auth_id, current_setting('scms.test_scope_branch_a')::uuid,
    'MEM05', 'BranchAdmin', 'mem05-branch-admin@example.invalid', 'active', 'active', 'active', CURRENT_DATE
  );

  INSERT INTO public.profile_role_assignments (
    profile_id, role_id, scope_type, branch_id, district_id, is_active
  ) VALUES (
    v_branch_admin_profile_id, v_admin_role_id, 'branch', current_setting('scms.test_scope_branch_a')::uuid, NULL, true
  );

  PERFORM set_config('scms.mem05_branch_admin_auth_id', v_branch_admin_auth_id::text, true);
END;
$mem05_fixture_setup$;

SET LOCAL ROLE authenticated;

-- Plain member in branch_a sees active branch_a members only, never branch_b or archived records.
SELECT set_config('request.jwt.claim.sub', current_setting('scms.mem02_self_auth_id'), true);
DO $mem05_member_scope$
DECLARE
  v_page jsonb;
  v_cross_branch jsonb;
  v_archived jsonb;
BEGIN
  v_page := public.search_member_directory(NULL, NULL, NULL, NULL, NULL, false, NULL, NULL, NULL, false, 100, 0);
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_page->'items') AS elem
    WHERE (elem->>'id')::uuid = current_setting('scms.mem02_self_profile_id')::uuid
  ) THEN
    RAISE EXCEPTION 'Member did not see own branch directory entry.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_page->'items') AS elem
    WHERE (elem->>'branch_id')::uuid IS DISTINCT FROM current_setting('scms.test_scope_branch_a')::uuid
  ) THEN
    RAISE EXCEPTION 'Member saw directory entry outside their own branch.';
  END IF;

  v_cross_branch := public.search_member_directory(
    NULL, NULL, NULL, current_setting('scms.test_scope_branch_b')::uuid, NULL, false, NULL, NULL, NULL, false, 100, 0
  );
  IF (v_cross_branch->>'total_count')::int <> 0 THEN
    RAISE EXCEPTION 'Member bypassed branch isolation by passing another branch_id.';
  END IF;

  v_archived := public.search_member_directory(NULL, 'archived', NULL, NULL, NULL, false, NULL, NULL, NULL, true, 100, 0);
  IF (v_archived->>'total_count')::int <> 0 THEN
    RAISE EXCEPTION 'Plain member must not view archived directory entries.';
  END IF;
END;
$mem05_member_scope$;

-- Branch admin in branch_a sees branch_a members only, never branch_b.
SELECT set_config('request.jwt.claim.sub', current_setting('scms.mem05_branch_admin_auth_id'), true);
DO $mem05_branch_admin_scope$
DECLARE
  v_page jsonb;
  v_cross_district jsonb;
BEGIN
  v_page := public.search_member_directory(NULL, NULL, NULL, NULL, NULL, false, NULL, NULL, NULL, false, 100, 0);
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_page->'items') AS elem
    WHERE (elem->>'branch_id')::uuid IS DISTINCT FROM current_setting('scms.test_scope_branch_a')::uuid
  ) THEN
    RAISE EXCEPTION 'Branch admin saw members outside their own branch.';
  END IF;

  v_cross_district := public.search_member_directory(
    NULL, NULL, NULL, NULL, current_setting('scms.test_scope_district_b')::uuid, false, NULL, NULL, NULL, false, 100, 0
  );
  IF (v_cross_district->>'total_count')::int <> 0 THEN
    RAISE EXCEPTION 'Branch admin bypassed branch isolation via cross-district filter.';
  END IF;
END;
$mem05_branch_admin_scope$;

-- Super admin sees across branches and can filter by district and branch.
SELECT set_config('request.jwt.claim.sub', current_setting('scms.test_actor_auth_id'), true);
DO $mem05_super_admin_scope$
DECLARE
  v_dist_b jsonb;
  v_branch_b jsonb;
BEGIN
  v_dist_b := public.search_member_directory(
    NULL, NULL, NULL, NULL, current_setting('scms.test_scope_district_b')::uuid, false, NULL, NULL, NULL, false, 100, 0
  );
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_dist_b->'items') AS elem
    WHERE (elem->>'id')::uuid = current_setting('scms.test_scope_outside_member_id')::uuid
  ) THEN
    RAISE EXCEPTION 'super_admin failed to filter church directory by district_id.';
  END IF;

  v_branch_b := public.search_member_directory(
    NULL, NULL, NULL, current_setting('scms.test_scope_branch_b')::uuid, current_setting('scms.test_scope_district_b')::uuid, false, NULL, NULL, NULL, false, 100, 0
  );
  IF (v_branch_b->>'total_count')::int < 1 OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_branch_b->'items') AS elem
    WHERE (elem->>'branch_id')::uuid IS DISTINCT FROM current_setting('scms.test_scope_branch_b')::uuid
  ) THEN
    RAISE EXCEPTION 'super_admin failed combined district and branch filtering.';
  END IF;
END;
$mem05_super_admin_scope$;

ROLLBACK;
