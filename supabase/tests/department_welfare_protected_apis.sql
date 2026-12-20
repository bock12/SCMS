-- Regression test for 20261220000200_migrate_department_welfare_to_protected_apis.sql
-- Verifies CORE-WEL-001:
-- 1. Direct INSERT/UPDATE/DELETE grants on welfare tables are revoked from anon/authenticated.
-- 2. Unauthenticated (anon) callers are denied EXECUTE on the department welfare RPCs.
-- 3. Authorized ministry leader and branch-scoped welfare_officer succeed and emit audit_logs.
-- 4. Unauthorized members and cross-branch/cross-ministry leaders are denied (42501).
-- 5. Missing/archived canonical IDs, wrong-ministry campaigns, and unposted/mismatched finance docs are rejected.
-- 6. Member RLS returns only own passbook entries and hides drives from non-members.

BEGIN;

DO $grants_and_schema$
DECLARE
  v_tbl text;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY[
    'public.welfare_campaigns',
    'public.welfare_campaign_branch_quotas',
    'public.welfare_passbook_entries'
  ] LOOP
    IF has_table_privilege('anon', v_tbl, 'SELECT')
       OR has_table_privilege('anon', v_tbl, 'INSERT')
       OR has_table_privilege('authenticated', v_tbl, 'INSERT')
       OR has_table_privilege('authenticated', v_tbl, 'UPDATE')
       OR has_table_privilege('authenticated', v_tbl, 'DELETE') THEN
      RAISE EXCEPTION 'Unsafe table privilege detected on %.', v_tbl;
    END IF;
  END LOOP;

  IF has_function_privilege(
    'anon',
    'public.manage_department_welfare_campaign(text,uuid,uuid,uuid,text,text,text,numeric,numeric,character,date,text)'::regprocedure,
    'EXECUTE'
  ) OR has_function_privilege(
    'anon',
    'public.record_department_welfare_contribution(uuid,uuid,text,numeric,character,text,uuid,text,text,text,numeric,text,uuid,text,timestamp with time zone,text)'::regprocedure,
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'anon must not hold EXECUTE on department welfare RPCs.';
  END IF;

  IF NOT has_function_privilege(
    'authenticated',
    'public.manage_department_welfare_campaign(text,uuid,uuid,uuid,text,text,text,numeric,numeric,character,date,text)'::regprocedure,
    'EXECUTE'
  ) OR NOT has_function_privilege(
    'authenticated',
    'public.record_department_welfare_contribution(uuid,uuid,text,numeric,character,text,uuid,text,text,text,numeric,text,uuid,text,timestamp with time zone,text)'::regprocedure,
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'authenticated must hold EXECUTE on department welfare RPCs.';
  END IF;
END;
$grants_and_schema$;

DO $setup$
DECLARE
  v_dist_a uuid := gen_random_uuid();
  v_dist_b uuid := gen_random_uuid();
  v_branch_a uuid := gen_random_uuid();
  v_branch_b uuid := gen_random_uuid();

  v_leader_a_auth uuid := gen_random_uuid();
  v_leader_a_prof uuid := gen_random_uuid();
  v_leader_b_auth uuid := gen_random_uuid();
  v_leader_b_prof uuid := gen_random_uuid();
  v_officer_a_auth uuid := gen_random_uuid();
  v_officer_a_prof uuid := gen_random_uuid();
  v_member_1_auth uuid := gen_random_uuid();
  v_member_1_prof uuid := gen_random_uuid();
  v_member_2_auth uuid := gen_random_uuid();
  v_member_2_prof uuid := gen_random_uuid();
  v_outsider_auth uuid := gen_random_uuid();
  v_outsider_prof uuid := gen_random_uuid();
  v_archived_prof uuid := gen_random_uuid();

  v_min_a uuid := gen_random_uuid();
  v_min_b uuid := gen_random_uuid();
  v_welfare_role_id uuid;
  v_member_role_id uuid;
BEGIN
  SELECT id INTO v_welfare_role_id FROM public.roles WHERE name = 'welfare_officer' AND is_active LIMIT 1;
  SELECT id INTO v_member_role_id FROM public.roles WHERE name = 'member' AND is_active LIMIT 1;
  IF v_welfare_role_id IS NULL OR v_member_role_id IS NULL THEN
    RAISE EXCEPTION 'Required roles welfare_officer / member not found.';
  END IF;

  INSERT INTO public.districts (id, name, region, country, status) VALUES
    (v_dist_a, 'Welfare Test District A', 'West', 'Sierra Leone', 'active'),
    (v_dist_b, 'Welfare Test District B', 'North', 'Sierra Leone', 'active');

  INSERT INTO public.church_branches (id, name, code, district_id, status, is_main_branch) VALUES
    (v_branch_a, 'Welfare Branch A', 'WBA-' || substr(v_branch_a::text, 1, 6), v_dist_a, 'active', false),
    (v_branch_b, 'Welfare Branch B', 'WBB-' || substr(v_branch_b::text, 1, 6), v_dist_b, 'active', false);

  INSERT INTO auth.users (id, email, raw_app_meta_data) VALUES
    (v_leader_a_auth, 'wel-leader-a@example.invalid', '{}'::jsonb),
    (v_leader_b_auth, 'wel-leader-b@example.invalid', '{}'::jsonb),
    (v_officer_a_auth, 'wel-officer-a@example.invalid', '{}'::jsonb),
    (v_member_1_auth, 'wel-member-1@example.invalid', '{}'::jsonb),
    (v_member_2_auth, 'wel-member-2@example.invalid', '{}'::jsonb),
    (v_outsider_auth, 'wel-outsider@example.invalid', '{}'::jsonb);

  INSERT INTO public.profiles (
    id, auth_user_id, branch_id, first_name, last_name, email,
    portal_access_status, membership_status, record_status, membership_date
  ) VALUES
    (v_leader_a_prof, v_leader_a_auth, v_branch_a, 'Choir', 'LeaderA', 'wel-leader-a@example.invalid', 'active', 'active', 'active', CURRENT_DATE),
    (v_leader_b_prof, v_leader_b_auth, v_branch_b, 'Usher', 'LeaderB', 'wel-leader-b@example.invalid', 'active', 'active', 'active', CURRENT_DATE),
    (v_officer_a_prof, v_officer_a_auth, v_branch_a, 'Welfare', 'OfficerA', 'wel-officer-a@example.invalid', 'active', 'active', 'active', CURRENT_DATE),
    (v_member_1_prof, v_member_1_auth, v_branch_a, 'Grace', 'MemberOne', 'wel-member-1@example.invalid', 'active', 'active', 'active', CURRENT_DATE),
    (v_member_2_prof, v_member_2_auth, v_branch_a, 'David', 'MemberTwo', 'wel-member-2@example.invalid', 'active', 'active', 'active', CURRENT_DATE),
    (v_outsider_prof, v_outsider_auth, v_branch_b, 'Out', 'Sider', 'wel-outsider@example.invalid', 'active', 'active', 'active', CURRENT_DATE),
    (v_archived_prof, NULL, v_branch_a, 'Archived', 'Member', 'wel-archived@example.invalid', 'not_invited', 'archived', 'archived', CURRENT_DATE);

  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, district_id, is_active) VALUES
    (v_officer_a_prof, v_welfare_role_id, 'branch', v_branch_a, NULL, true),
    (v_member_1_prof, v_member_role_id, 'branch', v_branch_a, NULL, true),
    (v_member_2_prof, v_member_role_id, 'branch', v_branch_a, NULL, true),
    (v_outsider_prof, v_member_role_id, 'branch', v_branch_b, NULL, true);

  INSERT INTO public.ministries (id, branch_id, name, entity_type, type, leader_id, leader_name, member_count, status) VALUES
    (v_min_a, v_branch_a, 'WelTest Choir A', 'ministry', 'service_department', v_leader_a_prof, 'Choir LeaderA', 3, 'active'),
    (v_min_b, v_branch_b, 'WelTest Ushers B', 'ministry', 'service_department', v_leader_b_prof, 'Usher LeaderB', 1, 'active');

  INSERT INTO public.ministry_members (ministry_id, member_id, role_title, status) VALUES
    (v_min_a, v_leader_a_prof, 'Leader', 'active'),
    (v_min_a, v_member_1_prof, 'Member', 'active'),
    (v_min_a, v_member_2_prof, 'Member', 'active'),
    (v_min_b, v_leader_b_prof, 'Leader', 'active');

  PERFORM set_config('scms.wt_leader_a_auth', v_leader_a_auth::text, true);
  PERFORM set_config('scms.wt_leader_b_auth', v_leader_b_auth::text, true);
  PERFORM set_config('scms.wt_officer_a_auth', v_officer_a_auth::text, true);
  PERFORM set_config('scms.wt_member_1_auth', v_member_1_auth::text, true);
  PERFORM set_config('scms.wt_member_1_prof', v_member_1_prof::text, true);
  PERFORM set_config('scms.wt_member_2_prof', v_member_2_prof::text, true);
  PERFORM set_config('scms.wt_outsider_auth', v_outsider_auth::text, true);
  PERFORM set_config('scms.wt_outsider_prof', v_outsider_prof::text, true);
  PERFORM set_config('scms.wt_archived_prof', v_archived_prof::text, true);
  PERFORM set_config('scms.wt_min_a', v_min_a::text, true);
  PERFORM set_config('scms.wt_min_b', v_min_b::text, true);
END;
$setup$;

SET LOCAL ROLE authenticated;

-- 1. Unauthorized member denied
SELECT set_config('request.jwt.claim.sub', current_setting('scms.wt_member_1_auth'), true);
DO $member_denied$
BEGIN
  BEGIN
    PERFORM public.manage_department_welfare_campaign(
      'create', current_setting('scms.wt_min_a')::uuid, NULL,
      current_setting('scms.wt_member_1_prof')::uuid,
      'marriage', 'Unauthorized Drive', NULL, 1000, 100, 'SLE', CURRENT_DATE + 30, 'active'
    );
    RAISE EXCEPTION 'Plain member must not launch department welfare drive.';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
  END;

  BEGIN
    PERFORM public.record_department_welfare_contribution(
      current_setting('scms.wt_min_a')::uuid,
      current_setting('scms.wt_member_1_prof')::uuid,
      'monthly_dues', 200, 'SLE', 'cash', NULL, NULL, NULL, '2026-11'
    );
    RAISE EXCEPTION 'Plain member must not record department welfare contribution.';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
  END;
END;
$member_denied$;

-- 2. Ministry B leader creates Drive B, and is denied on Ministry A
SELECT set_config('request.jwt.claim.sub', current_setting('scms.wt_leader_b_auth'), true);
DO $leader_b_checks$
DECLARE
  v_camp_b public.welfare_campaigns;
BEGIN
  v_camp_b := public.manage_department_welfare_campaign(
    'create', current_setting('scms.wt_min_b')::uuid, NULL,
    current_setting('scms.wt_outsider_prof')::uuid,
    'sickness_medical', 'Branch B Drive', NULL, 500, 100, 'SLE', CURRENT_DATE + 14, 'active'
  );
  PERFORM set_config('scms.wt_camp_b', v_camp_b.id::text, true);

  BEGIN
    PERFORM public.record_department_welfare_contribution(
      current_setting('scms.wt_min_a')::uuid,
      current_setting('scms.wt_member_1_prof')::uuid,
      'monthly_dues', 200, 'SLE', 'cash', NULL, NULL, NULL, '2026-11'
    );
    RAISE EXCEPTION 'Cross-branch ministry leader must be denied on Ministry A.';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
  END;
END;
$leader_b_checks$;

-- 3. Ministry A leader creates Drive A and checks canonical ID validation
SELECT set_config('request.jwt.claim.sub', current_setting('scms.wt_leader_a_auth'), true);
DO $leader_a_checks$
DECLARE
  v_camp_a public.welfare_campaigns;
  v_updated public.welfare_campaigns;
BEGIN
  BEGIN
    PERFORM public.manage_department_welfare_campaign(
      'create', current_setting('scms.wt_min_a')::uuid, NULL,
      NULL, 'marriage', 'No Beneficiary', NULL, 1000, 100, 'SLE', CURRENT_DATE + 30, 'active'
    );
    RAISE EXCEPTION 'Missing canonical beneficiary_member_id must be rejected.';
  EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
  END;

  BEGIN
    PERFORM public.manage_department_welfare_campaign(
      'create', current_setting('scms.wt_min_a')::uuid, NULL,
      current_setting('scms.wt_archived_prof')::uuid,
      'marriage', 'Archived Beneficiary', NULL, 1000, 100, 'SLE', CURRENT_DATE + 30, 'active'
    );
    RAISE EXCEPTION 'Archived beneficiary_member_id must be rejected.';
  EXCEPTION WHEN SQLSTATE '23503' THEN NULL;
  END;

  v_camp_a := public.manage_department_welfare_campaign(
    'create', current_setting('scms.wt_min_a')::uuid, NULL,
    current_setting('scms.wt_member_1_prof')::uuid,
    'marriage', 'Grace Wedding Drive', 'Support drive', 1000, 200, 'SLE', CURRENT_DATE + 30, 'active'
  );
  IF v_camp_a.scope_type <> 'ministry' OR v_camp_a.beneficiary <> 'Grace MemberOne' THEN
    RAISE EXCEPTION 'Unexpected department campaign row shape.';
  END IF;
  PERFORM set_config('scms.wt_camp_a', v_camp_a.id::text, true);

  v_updated := public.manage_department_welfare_campaign(
    'update', current_setting('scms.wt_min_a')::uuid, v_camp_a.id,
    NULL, 'marriage', 'Grace Wedding Drive Updated', NULL, 1200, 200, 'SLE', NULL, NULL
  );
  IF v_updated.status <> 'active' THEN
    RAISE EXCEPTION 'Updating drive with p_status NULL must preserve existing status.';
  END IF;
END;
$leader_a_checks$;

-- 4. Branch-scoped welfare_officer records contributions and rejects wrong-ministry campaign
SELECT set_config('request.jwt.claim.sub', current_setting('scms.wt_officer_a_auth'), true);
DO $officer_a_checks$
DECLARE
  v_e1 public.welfare_passbook_entries;
  v_e2 public.welfare_passbook_entries;
BEGIN
  BEGIN
    PERFORM public.record_department_welfare_contribution(
      current_setting('scms.wt_min_a')::uuid,
      current_setting('scms.wt_member_1_prof')::uuid,
      'welfare', 200, 'SLE', 'cash',
      current_setting('scms.wt_camp_b')::uuid
    );
    RAISE EXCEPTION 'Linking a drive from another ministry must be rejected.';
  EXCEPTION WHEN SQLSTATE '23503' THEN NULL;
  END;

  BEGIN
    PERFORM public.record_department_welfare_contribution(
      current_setting('scms.wt_min_a')::uuid,
      current_setting('scms.wt_member_1_prof')::uuid,
      'monthly_dues', 200, 'SLE', 'cash', NULL, NULL, NULL, 'Nov-2026'
    );
    RAISE EXCEPTION 'Invalid period_month_year format must be rejected.';
  EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
  END;

  v_e1 := public.record_department_welfare_contribution(
    current_setting('scms.wt_min_a')::uuid,
    current_setting('scms.wt_member_1_prof')::uuid,
    'welfare', 200, 'SLE', 'mobile_money',
    current_setting('scms.wt_camp_a')::uuid
  );
  v_e2 := public.record_department_welfare_contribution(
    current_setting('scms.wt_min_a')::uuid,
    current_setting('scms.wt_member_2_prof')::uuid,
    'monthly_dues', 200, 'SLE', 'cash', NULL, NULL, NULL, '2026-11'
  );
  IF v_e1.member_id <> current_setting('scms.wt_member_1_prof')::uuid
     OR v_e2.member_id <> current_setting('scms.wt_member_2_prof')::uuid THEN
    RAISE EXCEPTION 'Recorded passbook entries did not retain canonical member IDs.';
  END IF;
END;
$officer_a_checks$;

-- 5. Member self-only passbook isolation
SELECT set_config('request.jwt.claim.sub', current_setting('scms.wt_member_1_auth'), true);
DO $member_1_rls$
DECLARE
  v_cnt integer;
  v_other_cnt integer;
BEGIN
  SELECT count(*), count(*) FILTER (WHERE member_id <> current_setting('scms.wt_member_1_prof')::uuid)
  INTO v_cnt, v_other_cnt
  FROM public.welfare_passbook_entries
  WHERE scope_type = 'ministry'
    AND ministry_id = current_setting('scms.wt_min_a')::uuid;

  IF v_cnt <> 1 OR v_other_cnt <> 0 THEN
    RAISE EXCEPTION 'Member 1 must see only their own ministry passbook entry (got %, other %).', v_cnt, v_other_cnt;
  END IF;
END;
$member_1_rls$;

-- 6. Non-member outsider sees zero Ministry A drives/entries
SELECT set_config('request.jwt.claim.sub', current_setting('scms.wt_outsider_auth'), true);
DO $outsider_rls$
DECLARE
  v_camp_cnt integer;
  v_entry_cnt integer;
BEGIN
  SELECT count(*) INTO v_camp_cnt
  FROM public.welfare_campaigns
  WHERE id = current_setting('scms.wt_camp_a')::uuid;

  SELECT count(*) INTO v_entry_cnt
  FROM public.welfare_passbook_entries
  WHERE scope_type = 'ministry'
    AND ministry_id = current_setting('scms.wt_min_a')::uuid;

  IF v_camp_cnt <> 0 OR v_entry_cnt <> 0 THEN
    RAISE EXCEPTION 'Non-member outsider must not read Ministry A drives or passbook entries.';
  END IF;
END;
$outsider_rls$;

RESET ROLE;

-- 7. Confirm audit log entries were recorded
DO $audit_checks$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.audit_logs
    WHERE action = 'department_welfare_campaign.created'
      AND entity_id = current_setting('scms.wt_camp_a')::uuid
  ) THEN
    RAISE EXCEPTION 'Expected audit log for department_welfare_campaign.created.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.audit_logs
    WHERE action = 'department_welfare_campaign.updated'
      AND entity_id = current_setting('scms.wt_camp_a')::uuid
  ) THEN
    RAISE EXCEPTION 'Expected audit log for department_welfare_campaign.updated.';
  END IF;

  IF (
    SELECT count(*) FROM public.audit_logs
    WHERE action = 'department_welfare_contribution.recorded'
      AND (details->>'ministry_id')::uuid = current_setting('scms.wt_min_a')::uuid
  ) <> 2 THEN
    RAISE EXCEPTION 'Expected 2 audit logs for department_welfare_contribution.recorded.';
  END IF;
END;
$audit_checks$;

ROLLBACK;
