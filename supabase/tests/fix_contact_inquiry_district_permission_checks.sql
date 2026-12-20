-- Regression test for 20261220000100_fix_contact_inquiry_district_permission_checks.sql
-- Verifies:
-- 1. private.actor_can_view_contact_inquiry and public.update_public_contact_inquiry
--    check district scope via private.has_district_permission (never private.has_permission
--    with a district_id) and keep private helper EXECUTE grants revoked.
-- 2. District-scoped district_admin can view and update standard enquiries inside their
--    assigned district, cannot access confidential prayer enquiries, and cannot access
--    other districts, standalone branches, or church-wide enquiries.
-- 3. District-scoped pastor (holding view_private_prayer_requests) can view and update
--    confidential prayer enquiries inside their assigned district, and never outside it.

BEGIN;

DO $contract_and_grants$
DECLARE
  v_view_src text;
  v_update_src text;
  v_role text;
BEGIN
  SELECT prosrc INTO v_view_src
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'private' AND p.proname = 'actor_can_view_contact_inquiry';

  IF v_view_src IS NULL
     OR v_view_src NOT LIKE '%has_district_permission%'
     OR v_view_src ~ 'has_permission\([^)]*p_branch_district_id' THEN
    RAISE EXCEPTION 'actor_can_view_contact_inquiry must use has_district_permission for p_branch_district_id.';
  END IF;

  SELECT prosrc INTO v_update_src
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'update_public_contact_inquiry';

  IF v_update_src IS NULL
     OR v_update_src NOT LIKE '%has_district_permission%'
     OR v_update_src ~ 'has_permission\([^)]*district_id' THEN
    RAISE EXCEPTION 'update_public_contact_inquiry must use has_district_permission for district_id.';
  END IF;

  FOREACH v_role IN ARRAY ARRAY['public', 'anon', 'authenticated', 'service_role'] LOOP
    IF has_function_privilege(
      v_role,
      'private.actor_can_view_contact_inquiry(public.public_contact_inquiries,uuid)'::regprocedure,
      'EXECUTE'
    ) THEN
      RAISE EXCEPTION 'Role % unexpectedly holds EXECUTE on private.actor_can_view_contact_inquiry.', v_role;
    END IF;
  END LOOP;
END;
$contract_and_grants$;

DO $setup$
DECLARE
  v_dist_a uuid := gen_random_uuid();
  v_dist_b uuid := gen_random_uuid();
  v_branch_a1 uuid := gen_random_uuid();
  v_branch_b1 uuid := gen_random_uuid();
  v_branch_standalone uuid := gen_random_uuid();

  v_dist_admin_auth uuid := gen_random_uuid();
  v_dist_admin_profile uuid := gen_random_uuid();
  v_dist_pastor_auth uuid := gen_random_uuid();
  v_dist_pastor_profile uuid := gen_random_uuid();

  v_inq_a_std uuid := gen_random_uuid();
  v_inq_a_conf uuid := gen_random_uuid();
  v_inq_b_std uuid := gen_random_uuid();
  v_inq_b_conf uuid := gen_random_uuid();
  v_inq_standalone uuid := gen_random_uuid();
  v_inq_church uuid := gen_random_uuid();

  v_district_admin_role_id uuid;
  v_pastor_role_id uuid;
BEGIN
  SELECT id INTO v_district_admin_role_id FROM public.roles WHERE name = 'district_admin' AND is_active LIMIT 1;
  SELECT id INTO v_pastor_role_id FROM public.roles WHERE name = 'pastor' AND is_active LIMIT 1;

  IF v_district_admin_role_id IS NULL OR v_pastor_role_id IS NULL THEN
    RAISE EXCEPTION 'Required roles district_admin / pastor not found.';
  END IF;

  INSERT INTO public.districts (id, name, region, country, status) VALUES
    (v_dist_a, 'Inquiry Test District A', 'West', 'Sierra Leone', 'active'),
    (v_dist_b, 'Inquiry Test District B', 'North', 'Sierra Leone', 'active');

  INSERT INTO public.church_branches (id, name, code, district_id, status, is_main_branch) VALUES
    (v_branch_a1, 'Inquiry Branch A1', 'IBA1-' || substr(v_branch_a1::text, 1, 6), v_dist_a, 'active', false),
    (v_branch_b1, 'Inquiry Branch B1', 'IBB1-' || substr(v_branch_b1::text, 1, 6), v_dist_b, 'active', false),
    (v_branch_standalone, 'Inquiry Branch Standalone', 'IBS-' || substr(v_branch_standalone::text, 1, 6), NULL, 'active', false);

  INSERT INTO auth.users (id, email, raw_app_meta_data) VALUES
    (v_dist_admin_auth, 'inq-district-admin@example.invalid', '{}'::jsonb),
    (v_dist_pastor_auth, 'inq-district-pastor@example.invalid', '{}'::jsonb);

  INSERT INTO public.profiles (
    id, auth_user_id, branch_id, first_name, last_name, email,
    portal_access_status, membership_status, record_status, membership_date
  ) VALUES
    (v_dist_admin_profile, v_dist_admin_auth, v_branch_b1, 'Inquiry', 'DistrictAdmin', 'inq-district-admin@example.invalid', 'active', 'active', 'active', CURRENT_DATE),
    (v_dist_pastor_profile, v_dist_pastor_auth, v_branch_b1, 'Inquiry', 'DistrictPastor', 'inq-district-pastor@example.invalid', 'active', 'active', 'active', CURRENT_DATE);

  -- Both actors are deliberately homed in Branch B1 (District B) while assigned to District A
  -- so access to Branch A1 can only succeed via district-scoped permission checks.
  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, district_id, is_active) VALUES
    (v_dist_admin_profile, v_district_admin_role_id, 'district', NULL, v_dist_a, true),
    (v_dist_pastor_profile, v_pastor_role_id, 'district', NULL, v_dist_a, true);

  INSERT INTO public.public_contact_inquiries (
    id, reference_code, full_name, email, category, confidentiality_tier, branch_id, subject, message, status
  ) VALUES
    (v_inq_a_std, 'INQ-DA-STD-' || substr(v_inq_a_std::text, 1, 6), 'Visitor A', 'va@example.invalid', 'general', 'standard', v_branch_a1, 'Service times', 'When is service?', 'new'),
    (v_inq_a_conf, 'INQ-DA-CNF-' || substr(v_inq_a_conf::text, 1, 6), 'Prayer A', 'pa@example.invalid', 'prayer', 'pastoral_confidential', v_branch_a1, 'Private prayer', 'Please pray privately.', 'new'),
    (v_inq_b_std, 'INQ-DB-STD-' || substr(v_inq_b_std::text, 1, 6), 'Visitor B', 'vb@example.invalid', 'general', 'standard', v_branch_b1, 'Location', 'Where is B1?', 'new'),
    (v_inq_b_conf, 'INQ-DB-CNF-' || substr(v_inq_b_conf::text, 1, 6), 'Prayer B', 'pb@example.invalid', 'prayer', 'pastoral_confidential', v_branch_b1, 'Private prayer B', 'Please pray privately B.', 'new'),
    (v_inq_standalone, 'INQ-ST-STD-' || substr(v_inq_standalone::text, 1, 6), 'Visitor S', 'vs@example.invalid', 'general', 'standard', v_branch_standalone, 'Standalone', 'Standalone enquiry.', 'new'),
    (v_inq_church, 'INQ-CH-STD-' || substr(v_inq_church::text, 1, 6), 'Visitor C', 'vc@example.invalid', 'general', 'standard', NULL, 'Church-wide', 'General HQ enquiry.', 'new');

  PERFORM set_config('scms.iq_dist_admin_auth', v_dist_admin_auth::text, true);
  PERFORM set_config('scms.iq_dist_pastor_auth', v_dist_pastor_auth::text, true);
  PERFORM set_config('scms.iq_a_std', v_inq_a_std::text, true);
  PERFORM set_config('scms.iq_a_conf', v_inq_a_conf::text, true);
  PERFORM set_config('scms.iq_b_std', v_inq_b_std::text, true);
  PERFORM set_config('scms.iq_b_conf', v_inq_b_conf::text, true);
  PERFORM set_config('scms.iq_standalone', v_inq_standalone::text, true);
  PERFORM set_config('scms.iq_church', v_inq_church::text, true);
END;
$setup$;

SET LOCAL ROLE authenticated;

-- 1. District-scoped district_admin (District A)
SELECT set_config('request.jwt.claim.sub', current_setting('scms.iq_dist_admin_auth'), true);
DO $district_admin_inquiry_checks$
DECLARE
  v_list jsonb;
  v_updated jsonb;
BEGIN
  v_list := public.list_public_contact_inquiries(NULL, NULL, NULL);

  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_list) AS e
    WHERE (e->>'id')::uuid = current_setting('scms.iq_a_std')::uuid
  ) THEN
    RAISE EXCEPTION 'District admin failed to view standard enquiry in assigned District A.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_list) AS e
    WHERE (e->>'id')::uuid IN (
      current_setting('scms.iq_a_conf')::uuid,
      current_setting('scms.iq_b_std')::uuid,
      current_setting('scms.iq_b_conf')::uuid,
      current_setting('scms.iq_standalone')::uuid,
      current_setting('scms.iq_church')::uuid
    )
  ) THEN
    RAISE EXCEPTION 'District admin saw out-of-scope or confidential enquiry.';
  END IF;

  v_updated := public.update_public_contact_inquiry(
    current_setting('scms.iq_a_std')::uuid, 'in_progress', NULL, false, 'District admin triaged', NULL
  );
  IF v_updated->>'status' <> 'in_progress' THEN
    RAISE EXCEPTION 'District admin failed to update standard enquiry in assigned District A.';
  END IF;

  BEGIN
    PERFORM public.update_public_contact_inquiry(
      current_setting('scms.iq_a_conf')::uuid, 'in_progress', NULL, false, 'Should fail', NULL
    );
    RAISE EXCEPTION 'District admin must not update confidential prayer enquiry without pastoral permission.';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;

  BEGIN
    PERFORM public.update_public_contact_inquiry(
      current_setting('scms.iq_b_std')::uuid, 'in_progress', NULL, false, 'Should fail', NULL
    );
    RAISE EXCEPTION 'District admin must not update standard enquiry in unassigned District B.';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;

  BEGIN
    PERFORM public.update_public_contact_inquiry(
      current_setting('scms.iq_standalone')::uuid, 'in_progress', NULL, false, 'Should fail', NULL
    );
    RAISE EXCEPTION 'District admin must not update standalone branch enquiry.';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;

  BEGIN
    PERFORM public.update_public_contact_inquiry(
      current_setting('scms.iq_church')::uuid, 'in_progress', NULL, false, 'Should fail', NULL
    );
    RAISE EXCEPTION 'District admin must not update church-wide enquiry.';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;
END;
$district_admin_inquiry_checks$;

-- 2. District-scoped pastor (District A)
SELECT set_config('request.jwt.claim.sub', current_setting('scms.iq_dist_pastor_auth'), true);
DO $district_pastor_inquiry_checks$
DECLARE
  v_list jsonb;
  v_updated jsonb;
BEGIN
  v_list := public.list_public_contact_inquiries(NULL, NULL, NULL);

  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_list) AS e
    WHERE (e->>'id')::uuid = current_setting('scms.iq_a_conf')::uuid
  ) THEN
    RAISE EXCEPTION 'District pastor failed to view confidential prayer enquiry in assigned District A.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_list) AS e
    WHERE (e->>'id')::uuid IN (
      current_setting('scms.iq_b_std')::uuid,
      current_setting('scms.iq_b_conf')::uuid,
      current_setting('scms.iq_standalone')::uuid,
      current_setting('scms.iq_church')::uuid
    )
  ) THEN
    RAISE EXCEPTION 'District pastor saw out-of-scope enquiry outside District A.';
  END IF;

  v_updated := public.update_public_contact_inquiry(
    current_setting('scms.iq_a_conf')::uuid, 'in_progress', NULL, false, 'Praying with pastoral team', NULL
  );
  IF v_updated->>'status' <> 'in_progress' THEN
    RAISE EXCEPTION 'District pastor failed to update confidential prayer enquiry in assigned District A.';
  END IF;

  BEGIN
    PERFORM public.update_public_contact_inquiry(
      current_setting('scms.iq_b_conf')::uuid, 'in_progress', NULL, false, 'Should fail', NULL
    );
    RAISE EXCEPTION 'District pastor must not update confidential prayer enquiry in unassigned District B.';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;
END;
$district_pastor_inquiry_checks$;

ROLLBACK;
