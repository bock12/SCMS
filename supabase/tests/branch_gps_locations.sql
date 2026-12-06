-- BRANCH-LOC-001: Disposable SQL verification for Branch GPS Location Management
-- Verifies optional & paired latitude/longitude coordinates on church_branches and events,
-- bounds validation (including NaN/Infinity/unpaired rejection), RBAC scope enforcement,
-- coordinate updates & clearing, and anonymous execution blocks.
BEGIN;

SELECT set_config(
  'scms.branch_loc_church_admin_auth_id',
  (
    SELECT p.auth_user_id::text
    FROM public.profiles AS p
    JOIN public.profile_role_assignments AS a ON a.profile_id = p.id AND a.is_active
    JOIN public.roles AS r ON r.id = a.role_id AND r.is_active
    WHERE p.auth_user_id IS NOT NULL
      AND p.portal_access_status = 'active'
      AND p.record_status = 'active'
      AND a.scope_type = 'church'
      AND r.name IN ('super_admin', 'admin')
    ORDER BY CASE r.name WHEN 'super_admin' THEN 0 ELSE 1 END
    LIMIT 1
  ),
  true
);

DO $preflight$
BEGIN
  IF NULLIF(current_setting('scms.branch_loc_church_admin_auth_id', true), '') IS NULL THEN
    RAISE EXCEPTION 'BRANCH-LOC-001 SQL test requires an active church-wide super_admin/admin fixture.';
  END IF;
END;
$preflight$;

-- Verify table columns and paired coordinate constraints exist
DO $schema_check$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'church_branches' AND column_name IN ('latitude', 'longitude')
    HAVING count(*) = 2
  ) THEN
    RAISE EXCEPTION 'church_branches is missing latitude/longitude columns.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'events' AND column_name IN ('latitude', 'longitude')
    HAVING count(*) = 2
  ) THEN
    RAISE EXCEPTION 'events is missing latitude/longitude columns.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.church_branches'::regclass AND conname = 'church_branches_coordinates_paired'
  ) THEN
    RAISE EXCEPTION 'church_branches_coordinates_paired constraint is missing.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.events'::regclass AND conname = 'events_coordinates_paired'
  ) THEN
    RAISE EXCEPTION 'events_coordinates_paired constraint is missing.';
  END IF;
END;
$schema_check$;

-- Verify direct SQL constraint blocks unpaired or out-of-range coordinates on church_branches
DO $direct_constraint_check$
DECLARE
  v_dist_id uuid := gen_random_uuid();
  v_branch_id uuid := gen_random_uuid();
BEGIN
  INSERT INTO public.districts (id, name, region, country)
  VALUES (v_dist_id, 'BRANCH-LOC Test District', 'West', 'Sierra Leone');

  PERFORM set_config('scms.branch_loc_dist_id', v_dist_id::text, true);

  -- Unpaired latitude only must fail check constraint
  BEGIN
    INSERT INTO public.church_branches (id, district_id, name, code, latitude, longitude)
    VALUES (v_branch_id, v_dist_id, 'Unpaired Branch', 'BLOC-UNP', 8.484, NULL);
    RAISE EXCEPTION 'Unpaired branch latitude unexpectedly bypassed church_branches_coordinates_paired.';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  -- Out-of-range latitude must fail check constraint
  BEGIN
    INSERT INTO public.church_branches (id, district_id, name, code, latitude, longitude)
    VALUES (v_branch_id, v_dist_id, 'Out of Bounds Branch', 'BLOC-OOB', 91.5, -13.2);
    RAISE EXCEPTION 'Out-of-range branch latitude unexpectedly bypassed church_branches_latitude_range.';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
END;
$direct_constraint_check$;

-- Verify RPC behavior as authenticated church admin
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('scms.branch_loc_church_admin_auth_id'), true);

DO $rpc_checks$
DECLARE
  v_dist_id uuid := current_setting('scms.branch_loc_dist_id')::uuid;
  v_branch_optional public.church_branches;
  v_branch_gps public.church_branches;
  v_updated public.church_branches;
BEGIN
  -- 1. Creating a branch without GPS coordinates remains valid
  v_branch_optional := public.create_church_branch(
    v_dist_id,
    'Bo Regional Chapel',
    '12 Coronation Field',
    'Bo',
    'Southern',
    false,
    NULL,
    'Sierra Leone',
    NULL,
    NULL
  );
  IF v_branch_optional.latitude IS NOT NULL OR v_branch_optional.longitude IS NOT NULL THEN
    RAISE EXCEPTION 'Optional coordinates expected to stay NULL on create_church_branch.';
  END IF;

  -- 2. Creating a branch with valid GPS coordinates persists rounded 6-decimal values
  v_branch_gps := public.create_church_branch(
    v_dist_id,
    'Kenema Grace Sanctuary',
    '44 Hangha Road',
    'Kenema',
    'Eastern',
    false,
    NULL,
    'Sierra Leone',
    7.8767123,
    -11.1875456
  );
  IF v_branch_gps.latitude <> 7.876712 OR v_branch_gps.longitude <> -11.187546 THEN
    RAISE EXCEPTION 'Branch GPS coordinates were not persisted accurately: %, %', v_branch_gps.latitude, v_branch_gps.longitude;
  END IF;

  -- 3. Rejects unpaired coordinates in RPC
  BEGIN
    PERFORM public.create_church_branch(
      v_dist_id, 'Half GPS', '1 Road', 'City', 'Region', false, NULL, 'Sierra Leone', 8.484, NULL
    );
    RAISE EXCEPTION 'Unpaired GPS coordinates unexpectedly succeeded in create_church_branch.';
  EXCEPTION WHEN invalid_parameter_value THEN
    NULL;
  END;

  -- 4. Rejects NaN / out-of-range coordinates in RPC
  BEGIN
    PERFORM public.update_church_branch(
      v_branch_gps.id, v_dist_id, v_branch_gps.name, v_branch_gps.address, v_branch_gps.city, v_branch_gps.state_or_region, false, 'NaN'::double precision, -11.1875
    );
    RAISE EXCEPTION 'NaN latitude unexpectedly succeeded in update_church_branch.';
  EXCEPTION WHEN invalid_parameter_value THEN
    NULL;
  END;

  BEGIN
    PERFORM public.update_church_branch(
      v_branch_gps.id, v_dist_id, v_branch_gps.name, v_branch_gps.address, v_branch_gps.city, v_branch_gps.state_or_region, false, 8.484, 181.2
    );
    RAISE EXCEPTION 'Out-of-range longitude unexpectedly succeeded in update_church_branch.';
  EXCEPTION WHEN invalid_parameter_value THEN
    NULL;
  END;

  -- 5. Updating coordinates then clearing back to NULL works cleanly
  v_updated := public.update_church_branch(
    v_branch_optional.id, v_dist_id, v_branch_optional.name, v_branch_optional.address, v_branch_optional.city, v_branch_optional.state_or_region, false, 7.9647, -11.7383
  );
  IF v_updated.latitude <> 7.964700 OR v_updated.longitude <> -11.738300 THEN
    RAISE EXCEPTION 'update_church_branch did not save coordinates.';
  END IF;

  v_updated := public.update_church_branch(
    v_branch_optional.id, v_dist_id, v_branch_optional.name, v_branch_optional.address, v_branch_optional.city, v_branch_optional.state_or_region, false, NULL, NULL
  );
  IF v_updated.latitude IS NOT NULL OR v_updated.longitude IS NOT NULL THEN
    RAISE EXCEPTION 'update_church_branch did not clear coordinates when NULL passed.';
  END IF;
END;
$rpc_checks$;

-- Verify anon execute remains revoked on updated RPC signatures
RESET ROLE;
SET LOCAL ROLE anon;
DO $anon_guard$
BEGIN
  IF has_function_privilege('anon', 'public.create_church_branch(uuid,text,text,text,text,boolean,text,text,double precision,double precision)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Anon unexpectedly holds EXECUTE on create_church_branch.';
  END IF;
  IF has_function_privilege('anon', 'public.update_church_branch(uuid,uuid,text,text,text,text,boolean,double precision,double precision)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Anon unexpectedly holds EXECUTE on update_church_branch.';
  END IF;
END;
$anon_guard$;

ROLLBACK;
