-- FIN-ORG-001: hierarchical financial ownership and district isolation.
-- Runs after 20261122000100_add_district_scoped_finance_ownership.sql.

DO $finance_org_setup$
DECLARE
  v_chart_account_id uuid;
BEGIN
  INSERT INTO public.districts (id, name, country)
  VALUES
    ('97000000-0000-4000-8000-000000000001', 'FIN-ORG-001 District A', 'Sierra Leone'),
    ('97000000-0000-4000-8000-000000000002', 'FIN-ORG-001 District B', 'Sierra Leone');

  INSERT INTO public.church_branches (id, district_id, name, code, country)
  VALUES
    ('97100000-0000-4000-8000-000000000001', '97000000-0000-4000-8000-000000000001', 'FIN-ORG-001 Branch A1', 'FINORG-A1', 'Sierra Leone'),
    ('97100000-0000-4000-8000-000000000002', '97000000-0000-4000-8000-000000000001', 'FIN-ORG-001 Branch A2', 'FINORG-A2', 'Sierra Leone'),
    ('97100000-0000-4000-8000-000000000003', '97000000-0000-4000-8000-000000000002', 'FIN-ORG-001 Branch B1', 'FINORG-B1', 'Sierra Leone');

  SELECT id INTO v_chart_account_id
  FROM public.chart_of_accounts
  WHERE account_type = 'asset' AND is_active
  ORDER BY code
  LIMIT 1;

  IF v_chart_account_id IS NULL THEN
    RAISE EXCEPTION 'FIN-ORG-001 requires an active asset chart account fixture';
  END IF;

  INSERT INTO public.financial_accounts (
    id, chart_account_id, name, account_type, currency_code, district_id
  ) VALUES (
    '97200000-0000-4000-8000-000000000001',
    v_chart_account_id, 'FIN-ORG-001 District A Treasury', 'cash', 'SLE',
    '97000000-0000-4000-8000-000000000001'
  );

  -- A branch account inherits its district from church_branches.
  INSERT INTO public.financial_accounts (
    id, chart_account_id, branch_id, name, account_type, currency_code
  ) VALUES
    ('97200000-0000-4000-8000-000000000002',
     v_chart_account_id, '97100000-0000-4000-8000-000000000001',
     'FIN-ORG-001 Branch A1 Cash', 'cash', 'SLE'),
    ('97200000-0000-4000-8000-000000000003',
     v_chart_account_id, '97100000-0000-4000-8000-000000000002',
     'FIN-ORG-001 Branch A2 Cash', 'cash', 'SLE'),
    ('97200000-0000-4000-8000-000000000004',
     v_chart_account_id, '97100000-0000-4000-8000-000000000003',
     'FIN-ORG-001 Branch B1 Cash', 'cash', 'SLE');

  IF NOT EXISTS (
    SELECT 1 FROM public.financial_accounts
    WHERE id = '97200000-0000-4000-8000-000000000002'
      AND district_id = '97000000-0000-4000-8000-000000000001'
  ) THEN
    RAISE EXCEPTION 'Branch-owned financial account did not inherit its district';
  END IF;

  INSERT INTO public.funds (
    id, name, code, fund_type, is_default, is_active, district_id
  ) VALUES (
    '97500000-0000-4000-8000-000000000001',
    'FIN-ORG-001 District A General', 'FINORGA-GEN', 'general', false, true,
    '97000000-0000-4000-8000-000000000001'
  );

  INSERT INTO public.funds (
    id, name, code, fund_type, is_default, is_active, branch_id
  ) VALUES
    ('97500000-0000-4000-8000-000000000002',
     'FIN-ORG-001 Branch A1 Welfare', 'FINORGA-A1', 'designated', false, true,
     '97100000-0000-4000-8000-000000000001'),
    ('97500000-0000-4000-8000-000000000003',
     'FIN-ORG-001 Branch A2 Welfare', 'FINORGA-A2', 'designated', false, true,
     '97100000-0000-4000-8000-000000000002'),
    ('97500000-0000-4000-8000-000000000004',
     'FIN-ORG-001 Branch B1 Welfare', 'FINORGB-B1', 'designated', false, true,
     '97100000-0000-4000-8000-000000000003');

  IF NOT EXISTS (
    SELECT 1 FROM public.funds
    WHERE id = '97500000-0000-4000-8000-000000000002'
      AND district_id = '97000000-0000-4000-8000-000000000001'
  ) THEN
    RAISE EXCEPTION 'Branch-owned fund did not inherit its district';
  END IF;

  BEGIN
    INSERT INTO public.financial_accounts (
      id, chart_account_id, branch_id, district_id, name, account_type, currency_code
    ) VALUES (
      '97200000-0000-4000-8000-000000000005',
      v_chart_account_id,
      '97100000-0000-4000-8000-000000000001',
      '97000000-0000-4000-8000-000000000002',
      'FIN-ORG-001 Invalid Cross-District Account',
      'cash', 'SLE'
    );
    RAISE EXCEPTION 'FIN_ORG_001_EXPECTED_DISTRICT_MISMATCH_DENIAL';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'FIN_ORG_001_EXPECTED_DISTRICT_MISMATCH_DENIAL' THEN RAISE; END IF;
    IF position('district must match' in lower(SQLERRM)) = 0 THEN RAISE; END IF;
  END;
END
$finance_org_setup$;

-- District-scoped finance roles can see their district-wide account and all
-- accounts in branches belonging to that district, but not another district.
INSERT INTO auth.users (id, email) VALUES
  ('97300000-0000-4000-8000-000000000001', 'fin-org-district@example.invalid'),
  ('97300000-0000-4000-8000-000000000002', 'fin-org-branch@example.invalid');

INSERT INTO public.profiles (id, auth_user_id, first_name, last_name, email) VALUES
  ('97400000-0000-4000-8000-000000000001',
   '97300000-0000-4000-8000-000000000001', 'District', 'Finance', 'fin-org-district@example.invalid'),
  ('97400000-0000-4000-8000-000000000002',
   '97300000-0000-4000-8000-000000000002', 'Branch', 'Finance', 'fin-org-branch@example.invalid');

UPDATE public.profiles
SET portal_access_status = 'active'
WHERE auth_user_id IN (
  '97300000-0000-4000-8000-000000000001',
  '97300000-0000-4000-8000-000000000002'
);

INSERT INTO public.profile_role_assignments (
  profile_id, role_id, scope_type, district_id, assigned_at, is_active
)
SELECT '97400000-0000-4000-8000-000000000001', r.id, 'district',
       '97000000-0000-4000-8000-000000000001', now() - interval '1 day', true
FROM public.roles r
WHERE r.name = 'finance_officer' AND r.is_active;

INSERT INTO public.profile_role_assignments (
  profile_id, role_id, scope_type, branch_id, assigned_at, is_active
)
SELECT '97400000-0000-4000-8000-000000000002', r.id, 'branch',
       '97100000-0000-4000-8000-000000000001', now() - interval '1 day', true
FROM public.roles r
WHERE r.name = 'finance_officer' AND r.is_active;

DO $finance_org_role_fixtures$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profile_role_assignments
    WHERE profile_id = '97400000-0000-4000-8000-000000000001'
      AND scope_type = 'district'
      AND district_id = '97000000-0000-4000-8000-000000000001'
      AND is_active
  ) OR NOT EXISTS (
    SELECT 1 FROM public.profile_role_assignments
    WHERE profile_id = '97400000-0000-4000-8000-000000000002'
      AND scope_type = 'branch'
      AND branch_id = '97100000-0000-4000-8000-000000000001'
      AND is_active
  ) THEN
    RAISE EXCEPTION 'FIN-ORG-001 finance role fixtures could not be created';
  END IF;
END
$finance_org_role_fixtures$;

BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000001', true);
DO $district_visibility$
DECLARE
  v_visible integer;
BEGIN
  SELECT count(*) INTO v_visible
  FROM public.financial_accounts
  WHERE id IN (
    '97200000-0000-4000-8000-000000000001',
    '97200000-0000-4000-8000-000000000002',
    '97200000-0000-4000-8000-000000000003',
    '97200000-0000-4000-8000-000000000004'
  );
  IF v_visible <> 3 THEN
    RAISE EXCEPTION 'District finance officer should see district treasury and both district branches; saw %', v_visible;
  END IF;
  SELECT count(*) INTO v_visible
  FROM public.funds
  WHERE id IN (
    '97500000-0000-4000-8000-000000000001',
    '97500000-0000-4000-8000-000000000002',
    '97500000-0000-4000-8000-000000000003',
    '97500000-0000-4000-8000-000000000004'
  );
  IF v_visible <> 3 THEN
    RAISE EXCEPTION 'District finance officer should see district and district-branch funds; saw %', v_visible;
  END IF;
END
$district_visibility$;
ROLLBACK;

BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000002', true);
DO $branch_visibility$
DECLARE
  v_visible integer;
BEGIN
  SELECT count(*) INTO v_visible
  FROM public.financial_accounts
  WHERE id IN (
    '97200000-0000-4000-8000-000000000001',
    '97200000-0000-4000-8000-000000000002',
    '97200000-0000-4000-8000-000000000003',
    '97200000-0000-4000-8000-000000000004'
  );
  IF v_visible <> 1 THEN
    RAISE EXCEPTION 'Branch finance officer should see only its branch account; saw %', v_visible;
  END IF;
  SELECT count(*) INTO v_visible
  FROM public.funds
  WHERE id IN (
    '97500000-0000-4000-8000-000000000001',
    '97500000-0000-4000-8000-000000000002',
    '97500000-0000-4000-8000-000000000003',
    '97500000-0000-4000-8000-000000000004'
  );
  IF v_visible <> 1 THEN
    RAISE EXCEPTION 'Branch finance officer should see only its branch fund; saw %', v_visible;
  END IF;
END
$branch_visibility$;
ROLLBACK;

BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000001', true);
DO $district_configuration$
DECLARE
  v_config jsonb;
BEGIN
  v_config := public.get_finance_scope_configuration(
    'district', '97000000-0000-4000-8000-000000000001'
  );
  IF jsonb_array_length(v_config->'financialAccounts') <> 1
     OR jsonb_array_length(v_config->'funds') <> 1
     OR v_config->'scope'->>'type' <> 'district' THEN
    RAISE EXCEPTION 'District configuration must return only district-owned accounts and funds';
  END IF;

  BEGIN
    PERFORM public.get_finance_scope_configuration('church', null);
    RAISE EXCEPTION 'FIN_ORG_001_EXPECTED_CHURCH_SCOPE_DENIAL';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'FIN_ORG_001_EXPECTED_CHURCH_SCOPE_DENIAL' THEN RAISE; END IF;
    IF position('Insufficient permission' in SQLERRM) = 0 THEN RAISE; END IF;
  END;
END
$district_configuration$;
ROLLBACK;

BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000002', true);
DO $branch_configuration$
DECLARE
  v_config jsonb;
BEGIN
  v_config := public.get_finance_scope_configuration(
    'branch', '97100000-0000-4000-8000-000000000001'
  );
  IF jsonb_array_length(v_config->'financialAccounts') <> 1
     OR jsonb_array_length(v_config->'funds') <> 1
     OR v_config->'scope'->>'type' <> 'branch' THEN
    RAISE EXCEPTION 'Branch configuration must return only branch-owned accounts and funds';
  END IF;

  BEGIN
    PERFORM public.get_finance_scope_configuration(
      'district', '97000000-0000-4000-8000-000000000001'
    );
    RAISE EXCEPTION 'FIN_ORG_001_EXPECTED_DISTRICT_SCOPE_DENIAL';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'FIN_ORG_001_EXPECTED_DISTRICT_SCOPE_DENIAL' THEN RAISE; END IF;
    IF position('Insufficient permission' in SQLERRM) = 0 THEN RAISE; END IF;
  END;
END
$branch_configuration$;
ROLLBACK;


-- Scoped resource writes enforce exact ownership and derive branch district IDs.
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000001', true);
DO $district_resource_write$
DECLARE v_chart_account_id uuid; v_result jsonb;
BEGIN
  SELECT id INTO v_chart_account_id FROM public.chart_of_accounts
  WHERE account_type = 'asset' AND is_active AND NOT is_control_account ORDER BY code LIMIT 1;
  v_result := public.save_finance_scope_resources(
    'district', '97000000-0000-4000-8000-000000000001',
    jsonb_build_array(jsonb_build_object(
      'id','97600000-0000-4000-8000-000000000001','chart_account_id',v_chart_account_id,
      'branch_id',null,'district_id','97000000-0000-4000-8000-000000000001',
      'name','FIN-ORG-001 District Bank','account_type','bank','currency_code','SLE','is_active',true
    )),
    jsonb_build_array(jsonb_build_object(
      'id','97700000-0000-4000-8000-000000000001','branch_id',null,
      'district_id','97000000-0000-4000-8000-000000000001',
      'name','FIN-ORG-001 District Mission','code','FINORGD-MISS',
      'fund_type','designated','is_default',false,'is_active',true
    ))
  );
  IF v_result->>'saved' <> 'true'
     OR (v_result->>'financial_accounts_created')::integer <> 1
     OR (v_result->>'funds_created')::integer <> 1 THEN
    RAISE EXCEPTION 'District finance resource creation returned unexpected result: %', v_result;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.financial_accounts WHERE id = '97600000-0000-4000-8000-000000000001' AND branch_id IS NULL AND district_id = '97000000-0000-4000-8000-000000000001')
     OR NOT EXISTS (SELECT 1 FROM public.funds WHERE id = '97700000-0000-4000-8000-000000000001' AND branch_id IS NULL AND district_id = '97000000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'District resources were not persisted at their exact ownership scope';
  END IF;
END
$district_resource_write$;
ROLLBACK;

BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000002', true);
DO $branch_resource_write$
DECLARE v_chart_account_id uuid; v_result jsonb;
BEGIN
  SELECT id INTO v_chart_account_id FROM public.chart_of_accounts
  WHERE account_type = 'asset' AND is_active AND NOT is_control_account ORDER BY code LIMIT 1;
  v_result := public.save_finance_scope_resources(
    'branch', '97100000-0000-4000-8000-000000000001',
    jsonb_build_array(jsonb_build_object(
      'id','97600000-0000-4000-8000-000000000002','chart_account_id',v_chart_account_id,
      'branch_id','97100000-0000-4000-8000-000000000001',
      'name','FIN-ORG-001 Branch Mobile Money','account_type','mobile_money','currency_code','SLE','is_active',true
    )),
    jsonb_build_array(jsonb_build_object(
      'id','97700000-0000-4000-8000-000000000002',
      'branch_id','97100000-0000-4000-8000-000000000001',
      'name','FIN-ORG-001 Branch Welfare','code','FINORGBR-WELF',
      'fund_type','designated','is_default',false,'is_active',true
    ))
  );
  IF (v_result->>'financial_accounts_created')::integer <> 1 OR (v_result->>'funds_created')::integer <> 1 THEN
    RAISE EXCEPTION 'Branch finance resource creation returned unexpected result: %', v_result;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.financial_accounts WHERE id = '97600000-0000-4000-8000-000000000002' AND branch_id = '97100000-0000-4000-8000-000000000001' AND district_id = '97000000-0000-4000-8000-000000000001')
     OR NOT EXISTS (SELECT 1 FROM public.funds WHERE id = '97700000-0000-4000-8000-000000000002' AND branch_id = '97100000-0000-4000-8000-000000000001' AND district_id = '97000000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'Branch resources did not inherit their branch district';
  END IF;
  BEGIN
    PERFORM public.save_finance_scope_resources('district','97000000-0000-4000-8000-000000000001','[]'::jsonb,'[]'::jsonb);
    RAISE EXCEPTION 'FIN_ORG_001_EXPECTED_DISTRICT_WRITE_DENIAL';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'FIN_ORG_001_EXPECTED_DISTRICT_WRITE_DENIAL' THEN RAISE; END IF;
    IF position('Insufficient permission' in SQLERRM) = 0 THEN RAISE; END IF;
  END;
END
$branch_resource_write$;
ROLLBACK;

-- Scope discovery mirrors the exact scopes granted by the finance permission catalog.
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000001', true);
DO $district_scope_discovery$
DECLARE v_scopes jsonb;
BEGIN
  SELECT coalesce(jsonb_agg(jsonb_build_object('type', scope_type, 'id', scope_id)), '[]'::jsonb)
  INTO v_scopes FROM public.get_my_finance_scopes();
  IF jsonb_array_length(v_scopes) <> 3
     OR NOT (v_scopes @> '[{"type":"district","id":"97000000-0000-4000-8000-000000000001"}]'::jsonb)
     OR NOT (v_scopes @> '[{"type":"branch","id":"97100000-0000-4000-8000-000000000001"}]'::jsonb)
     OR NOT (v_scopes @> '[{"type":"branch","id":"97100000-0000-4000-8000-000000000002"}]'::jsonb) THEN
    RAISE EXCEPTION 'District finance user received incorrect authorized scope list: %', v_scopes;
  END IF;
END
$district_scope_discovery$;
ROLLBACK;

BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000002', true);
DO $branch_scope_discovery$
DECLARE v_scopes jsonb;
BEGIN
  SELECT coalesce(jsonb_agg(jsonb_build_object('type', scope_type, 'id', scope_id)), '[]'::jsonb)
  INTO v_scopes FROM public.get_my_finance_scopes();
  IF jsonb_array_length(v_scopes) <> 1
     OR NOT (v_scopes @> '[{"type":"branch","id":"97100000-0000-4000-8000-000000000001"}]'::jsonb) THEN
    RAISE EXCEPTION 'Branch finance user received scopes outside its branch: %', v_scopes;
  END IF;
END
$branch_scope_discovery$;
ROLLBACK;

-- Event-budget listing uses the same exact church, district and branch scope boundaries.
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000001', true);
DO $district_event_budget_listing$
DECLARE v_result jsonb;
BEGIN
  v_result := public.get_finance_scope_event_budgets(
    'district', '97000000-0000-4000-8000-000000000001'
  );
  IF jsonb_typeof(v_result->'budgets') <> 'array' THEN
    RAISE EXCEPTION 'District event-budget listing did not return a budgets array';
  END IF;
  BEGIN
    PERFORM public.get_finance_scope_event_budgets('church', null);
    RAISE EXCEPTION 'FIN_ORG_EXPECTED_CHURCH_EVENT_BUDGET_DENIAL';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'FIN_ORG_EXPECTED_CHURCH_EVENT_BUDGET_DENIAL' THEN RAISE; END IF;
    IF position('Insufficient permission' in SQLERRM) = 0 THEN RAISE; END IF;
  END;
END
$district_event_budget_listing$;
ROLLBACK;

BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000002', true);
DO $branch_event_budget_listing$
DECLARE v_result jsonb;
BEGIN
  v_result := public.get_finance_scope_event_budgets(
    'branch', '97100000-0000-4000-8000-000000000001'
  );
  IF jsonb_typeof(v_result->'budgets') <> 'array' THEN
    RAISE EXCEPTION 'Branch event-budget listing did not return a budgets array';
  END IF;
  BEGIN
    PERFORM public.get_finance_scope_event_budgets(
      'district', '97000000-0000-4000-8000-000000000001'
    );
    RAISE EXCEPTION 'FIN_ORG_EXPECTED_DISTRICT_EVENT_BUDGET_DENIAL';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'FIN_ORG_EXPECTED_DISTRICT_EVENT_BUDGET_DENIAL' THEN RAISE; END IF;
    IF position('Insufficient permission' in SQLERRM) = 0 THEN RAISE; END IF;
  END;
END
$branch_event_budget_listing$;
ROLLBACK;

-- District and branch approval policy writes must stay at their exact ownership scope.
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000001', true);
DO $district_policy_write$
DECLARE v_result jsonb;
BEGIN
  v_result := public.save_finance_scope_approval_policies(
    'district','97000000-0000-4000-8000-000000000001',
    jsonb_build_array(jsonb_build_object(
      'id','97800000-0000-4000-8000-000000000001',
      'name','FIN-ORG-001 District Receipt Approval',
      'transaction_type','financial_document','branch_id',null,
      'district_id','97000000-0000-4000-8000-000000000001',
      'effective_from','2026-01-01','is_active',true
    )),
    jsonb_build_array(jsonb_build_object(
      'id','97900000-0000-4000-8000-000000000001',
      'policy_id','97800000-0000-4000-8000-000000000001',
      'min_amount_base',0,'max_amount_base',null
    )),
    jsonb_build_array(jsonb_build_object(
      'id','97900000-0000-4000-8000-000000000002',
      'band_id','97900000-0000-4000-8000-000000000001',
      'step_number',1,'required_permission_key','approve_finances',
      'required_approvals',2,'prohibit_submitter_approval',true
    ))
  );
  IF v_result->>'saved' <> 'true'
     OR (v_result->>'policies_created')::integer <> 1
     OR NOT EXISTS (
       SELECT 1 FROM public.approval_policies
       WHERE id='97800000-0000-4000-8000-000000000001'
         AND branch_id IS NULL AND district_id='97000000-0000-4000-8000-000000000001'
     ) THEN
    RAISE EXCEPTION 'District approval policy was not saved at its exact scope: %',v_result;
  END IF;
  BEGIN
    PERFORM public.save_finance_scope_approval_policies(
      'district','97000000-0000-4000-8000-000000000001',
      jsonb_build_array(jsonb_build_object(
        'id','97800000-0000-4000-8000-000000000002','name','Invalid cross-scope policy',
        'transaction_type','financial_document','branch_id','97100000-0000-4000-8000-000000000003',
        'district_id','97000000-0000-4000-8000-000000000001',
        'effective_from','2026-01-01','is_active',true
      )), '[]'::jsonb, '[]'::jsonb
    );
    RAISE EXCEPTION 'FIN_ORG_002_EXPECTED_SCOPE_MISMATCH_DENIAL';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'FIN_ORG_002_EXPECTED_SCOPE_MISMATCH_DENIAL' THEN RAISE; END IF;
    IF position('ownership must match' in lower(SQLERRM)) = 0 THEN RAISE; END IF;
  END;
END
$district_policy_write$;
ROLLBACK;

BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000002', true);
DO $branch_policy_write$
BEGIN
  BEGIN
    PERFORM public.save_finance_scope_approval_policies(
      'district','97000000-0000-4000-8000-000000000001','[]'::jsonb,'[]'::jsonb,'[]'::jsonb
    );
    RAISE EXCEPTION 'FIN_ORG_002_EXPECTED_DISTRICT_POLICY_DENIAL';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'FIN_ORG_002_EXPECTED_DISTRICT_POLICY_DENIAL' THEN RAISE; END IF;
    IF position('Insufficient permission' in SQLERRM) = 0 THEN RAISE; END IF;
  END;
END
$branch_policy_write$;
ROLLBACK;

-- Two districts may each have their own version-one policy.
-- The baseline already seeds a church-wide version-one policy.
BEGIN;
DO $approval_policy_scope_version_uniqueness$
DECLARE v_count integer;
BEGIN
  INSERT INTO public.approval_policies (
    id,name,transaction_type,branch_id,district_id,version,effective_from,is_active
  ) VALUES
    ('97800000-0000-4000-8000-000000000011',
     'FIN-ORG-001 District A Version Key Test','financial_document',
     NULL,'97000000-0000-4000-8000-000000000001',1,'2026-01-01',true),
    ('97800000-0000-4000-8000-000000000012',
     'FIN-ORG-001 District B Version Key Test','financial_document',
     NULL,'97000000-0000-4000-8000-000000000002',1,'2026-01-01',true);
  SELECT count(*) INTO v_count FROM public.approval_policies
  WHERE id IN (
    '97800000-0000-4000-8000-000000000011',
    '97800000-0000-4000-8000-000000000012'
  );
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'Different districts must be able to use the same approval policy version';
  END IF;
END
$approval_policy_scope_version_uniqueness$;
ROLLBACK;

DO $finance_org_security$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public' AND indexname = 'uq_approval_policy_version_scope'
      AND position('district_id' in indexdef) > 0
  ) THEN
    RAISE EXCEPTION 'Approval policy version uniqueness must include district ownership';
  END IF;
  IF has_function_privilege('anon', 'private.has_permission_for_district(text,uuid)', 'EXECUTE')
     OR has_function_privilege('service_role', 'private.has_permission_for_district(text,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'District permission helper must not be executable by anon or service_role';
  END IF;
  IF NOT has_function_privilege('authenticated', 'private.has_permission_for_district(text,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Authenticated role is missing district permission helper execution';
  END IF;
  IF has_function_privilege('anon', 'public.get_finance_scope_event_budgets(text,uuid)', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.get_finance_scope_event_budgets(text,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Scoped event-budget listing must not be executable by anon or service_role';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.get_finance_scope_event_budgets(text,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Authenticated role is missing scoped event-budget listing execution';
  END IF;
  IF has_function_privilege('anon', 'public.save_finance_scope_approval_policies(text,uuid,jsonb,jsonb,jsonb)', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.save_finance_scope_approval_policies(text,uuid,jsonb,jsonb,jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Scoped approval policy writer must not be executable by anon or service_role';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.save_finance_scope_approval_policies(text,uuid,jsonb,jsonb,jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Authenticated role is missing scoped approval policy writer execution';
  END IF;
  IF has_function_privilege('anon', 'public.get_my_finance_scopes()', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.get_my_finance_scopes()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Finance scope discovery must not be executable by anon or service_role';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.get_my_finance_scopes()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Authenticated role is missing finance scope discovery execution';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.oid = 'public.create_finance_scope_document_transaction(text,uuid,text,date,uuid,text,numeric,character,text,uuid,uuid,uuid,text,text,numeric,uuid)'::regprocedure
      AND p.prosecdef
      AND EXISTS (SELECT 1 FROM unnest(p.proconfig) s WHERE split_part(s, '=', 1) = 'search_path' AND trim(both '"' from split_part(s, '=', 2)) = '')
  ) THEN
    RAISE EXCEPTION 'Scoped transaction RPC must be SECURITY DEFINER with empty search_path';
  END IF;
  IF has_function_privilege('authenticated', 'private.has_permission_for_finance_scope(text,uuid,uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'private.has_permission_for_finance_scope(text,uuid,uuid)', 'EXECUTE')
     OR has_function_privilege('service_role', 'private.has_permission_for_finance_scope(text,uuid,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Scoped permission helper must remain private';
  END IF;
END
$finance_org_security$;

-- FIN-ORG-004: Full end-to-end district and church-wide transaction, multi-band/multi-step approval,
-- journal posting, and cross-scope isolation verification.
BEGIN;
INSERT INTO auth.users (id, email) VALUES
  ('97300000-0000-4000-8000-000000000003', 'fin-org-district-approver-one@example.invalid'),
  ('97300000-0000-4000-8000-000000000004', 'fin-org-church-admin@example.invalid'),
  ('97300000-0000-4000-8000-000000000005', 'fin-org-church-approver@example.invalid'),
  ('97300000-0000-4000-8000-000000000006', 'fin-org-district-approver-two@example.invalid');

INSERT INTO public.profiles (id, auth_user_id, first_name, last_name, email) VALUES
  ('97400000-0000-4000-8000-000000000003',
   '97300000-0000-4000-8000-000000000003', 'District', 'Approver One', 'fin-org-district-approver-one@example.invalid'),
  ('97400000-0000-4000-8000-000000000004',
   '97300000-0000-4000-8000-000000000004', 'Church', 'Creator', 'fin-org-church-admin@example.invalid'),
  ('97400000-0000-4000-8000-000000000005',
   '97300000-0000-4000-8000-000000000005', 'Church', 'Approver', 'fin-org-church-approver@example.invalid'),
  ('97400000-0000-4000-8000-000000000006',
   '97300000-0000-4000-8000-000000000006', 'District', 'Approver Two', 'fin-org-district-approver-two@example.invalid');

UPDATE public.profiles
SET portal_access_status = 'active'
WHERE auth_user_id IN (
  '97300000-0000-4000-8000-000000000003',
  '97300000-0000-4000-8000-000000000004',
  '97300000-0000-4000-8000-000000000005',
  '97300000-0000-4000-8000-000000000006'
);

INSERT INTO public.profile_role_assignments (
  profile_id, role_id, scope_type, district_id, assigned_at, is_active
)
SELECT p.id, r.id, 'district',
       '97000000-0000-4000-8000-000000000001', now() - interval '1 day', true
FROM (VALUES
  ('97400000-0000-4000-8000-000000000003'::uuid),
  ('97400000-0000-4000-8000-000000000006'::uuid)
) AS p(id)
CROSS JOIN public.roles r
WHERE r.name IN ('finance_officer', 'admin') AND r.is_active;

INSERT INTO public.profile_role_assignments (
  profile_id, role_id, scope_type, branch_id, district_id, assigned_at, is_active
)
SELECT p.id, r.id, 'church', NULL, NULL, now() - interval '1 day', true
FROM (VALUES
  ('97400000-0000-4000-8000-000000000004'::uuid),
  ('97400000-0000-4000-8000-000000000005'::uuid)
) AS p(id)
CROSS JOIN public.roles r
WHERE r.name IN ('finance_officer', 'admin') AND r.is_active;

-- Save a multi-band, multi-step approval policy in District A, create district receipt + payment,
-- verify options isolation, approve sequentially, post journal, and verify ledger isolation.
DO $fin_org_004_district_lifecycle$
DECLARE
  v_income_id uuid;
  v_expense_id uuid;
  v_church_cash_id uuid;
  v_policy_res jsonb;
  v_options jsonb;
  v_receipt jsonb;
  v_receipt_replay jsonb;
  v_payment jsonb;
  v_docs jsonb;
  v_branch_docs jsonb;
  v_step1_id uuid;
  v_step2_id uuid;
  v_approval_res jsonb;
  v_post_res jsonb;
  v_journals jsonb;
  v_branch_journals jsonb;
  v_tx_date date;
  v_idem_receipt uuid := '97910000-0000-4000-8000-000000000001';
  v_idem_payment uuid := '97910000-0000-4000-8000-000000000002';
  v_church_tx jsonb;
  v_church_docs jsonb;
  v_church_journals jsonb;
  v_church_event_budgets jsonb;
  v_church_step_id uuid;
  v_idem_church uuid := '97910000-0000-4000-8000-000000000003';
BEGIN
  SELECT fp.start_date INTO v_tx_date
  FROM public.financial_periods fp
  JOIN public.financial_years fy ON fy.id = fp.financial_year_id
  WHERE fp.status = 'open' AND fy.status = 'open'
  ORDER BY fp.start_date DESC LIMIT 1;

  IF v_tx_date IS NULL THEN
    RAISE EXCEPTION 'FIN-ORG-004 requires at least one open financial period fixture';
  END IF;

  SELECT id INTO v_income_id FROM public.chart_of_accounts
  WHERE account_type = 'income' AND is_active AND NOT is_control_account ORDER BY code LIMIT 1;
  SELECT id INTO v_expense_id FROM public.chart_of_accounts
  WHERE account_type = 'expense' AND is_active AND NOT is_control_account ORDER BY code LIMIT 1;
  SELECT id INTO v_church_cash_id FROM public.financial_accounts
  WHERE branch_id IS NULL AND district_id IS NULL AND is_active AND currency_code = 'SLE' ORDER BY name LIMIT 1;

  -- Switch to District A Finance Officer
  PERFORM set_config('role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000001', true);

  v_policy_res := public.save_finance_scope_approval_policies(
    'district', '97000000-0000-4000-8000-000000000001',
    jsonb_build_array(jsonb_build_object(
      'id', '97810000-0000-4000-8000-000000000001',
      'name', 'District A Tiered Policy',
      'transaction_type', 'financial_document',
      'branch_id', null,
      'district_id', '97000000-0000-4000-8000-000000000001',
      'effective_from', '2020-01-01',
      'is_active', true
    )),
    jsonb_build_array(
      jsonb_build_object(
        'id', '97820000-0000-4000-8000-000000000001',
        'policy_id', '97810000-0000-4000-8000-000000000001',
        'min_amount_base', 0, 'max_amount_base', 1000
      ),
      jsonb_build_object(
        'id', '97820000-0000-4000-8000-000000000002',
        'policy_id', '97810000-0000-4000-8000-000000000001',
        'min_amount_base', 1000, 'max_amount_base', null
      )
    ),
    jsonb_build_array(
      jsonb_build_object(
        'id', '97830000-0000-4000-8000-000000000001',
        'band_id', '97820000-0000-4000-8000-000000000001',
        'step_number', 1, 'required_permission_key', 'approve_finances',
        'required_approvals', 1, 'prohibit_submitter_approval', true
      ),
      jsonb_build_object(
        'id', '97830000-0000-4000-8000-000000000002',
        'band_id', '97820000-0000-4000-8000-000000000002',
        'step_number', 1, 'required_permission_key', 'approve_finances',
        'required_approvals', 1, 'prohibit_submitter_approval', true
      ),
      jsonb_build_object(
        'id', '97830000-0000-4000-8000-000000000003',
        'band_id', '97820000-0000-4000-8000-000000000002',
        'step_number', 2, 'required_permission_key', 'approve_finances',
        'required_approvals', 1, 'prohibit_submitter_approval', true
      )
    )
  );
  IF (v_policy_res->>'bands_created')::integer <> 2
     OR (v_policy_res->>'steps_created')::integer <> 3 THEN
    RAISE EXCEPTION 'Multi-band/multi-step district policy did not persist expected bands/steps: %', v_policy_res;
  END IF;

  -- Check transaction options hierarchy isolation (must include District A treasury, must exclude Branch B1)
  v_options := public.get_finance_scope_transaction_options('district', '97000000-0000-4000-8000-000000000001');
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_options->'financialAccounts') fa
    WHERE fa->>'id' = '97200000-0000-4000-8000-000000000001'
  ) OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_options->'financialAccounts') fa
    WHERE fa->>'id' IN ('97200000-0000-4000-8000-000000000002', '97200000-0000-4000-8000-000000000004')
  ) THEN
    RAISE EXCEPTION 'District transaction options leaked branch accounts: %', v_options->'financialAccounts';
  END IF;

  -- Create District A Receipt (400 SLE -> Band 1) and test idempotency
  v_receipt := public.create_finance_scope_document_transaction(
    'district', '97000000-0000-4000-8000-000000000001',
    'receipt', v_tx_date, NULL, 'District A Fellowship', 400, 'SLE',
    'cash', '97200000-0000-4000-8000-000000000001', v_income_id,
    '97500000-0000-4000-8000-000000000001', 'DIST-RCPT-1', 'District convention offering', 1, v_idem_receipt
  );
  v_receipt_replay := public.create_finance_scope_document_transaction(
    'district', '97000000-0000-4000-8000-000000000001',
    'receipt', v_tx_date, NULL, 'District A Fellowship', 400, 'SLE',
    'cash', '97200000-0000-4000-8000-000000000001', v_income_id,
    '97500000-0000-4000-8000-000000000001', 'DIST-RCPT-1', 'District convention offering', 1, v_idem_receipt
  );
  IF v_receipt->>'document_id' <> v_receipt_replay->>'document_id'
     OR (v_receipt_replay->>'idempotent_replay')::boolean IS NOT TRUE
     OR v_receipt->>'scope_type' <> 'district' THEN
    RAISE EXCEPTION 'District receipt idempotency or scope check failed: % vs %', v_receipt, v_receipt_replay;
  END IF;

  -- Create District A Payment (1500 SLE -> Band 2 with 2 ordered steps)
  v_payment := public.create_finance_scope_document_transaction(
    'district', '97000000-0000-4000-8000-000000000001',
    'payment', v_tx_date, NULL, 'District Hall Vendor', 1500, 'SLE',
    'bank_transfer', '97200000-0000-4000-8000-000000000001', v_expense_id,
    '97500000-0000-4000-8000-000000000001', 'DIST-PAY-1', 'District outreach venue', 1, v_idem_payment
  );

  -- Branch B1 account must be rejected for District A
  BEGIN
    PERFORM public.create_finance_scope_document_transaction(
      'district', '97000000-0000-4000-8000-000000000001',
      'receipt', v_tx_date, NULL, 'Cross-Scope', 100, 'SLE',
      'cash', '97200000-0000-4000-8000-000000000004', v_income_id,
      NULL, 'X-SCOPE', 'Should fail', 1, '97910000-0000-4000-8000-000000000099'
    );
    RAISE EXCEPTION 'FIN_ORG_004_EXPECTED_ACCOUNT_SCOPE_DENIAL';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'FIN_ORG_004_EXPECTED_ACCOUNT_SCOPE_DENIAL' THEN RAISE; END IF;
  END;

  -- District officer cannot create Church-wide transactions
  BEGIN
    PERFORM public.create_finance_scope_document_transaction(
      'church', NULL,
      'receipt', v_tx_date, NULL, 'Church', 100, 'SLE',
      'cash', v_church_cash_id, v_income_id,
      NULL, 'CHURCH-DENY', 'Should fail', 1, '97910000-0000-4000-8000-000000000098'
    );
    RAISE EXCEPTION 'FIN_ORG_004_EXPECTED_CHURCH_TX_DENIAL';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'FIN_ORG_004_EXPECTED_CHURCH_TX_DENIAL' THEN RAISE; END IF;
    IF position('Insufficient permission' in SQLERRM) = 0 THEN RAISE; END IF;
  END;

  -- Submitter cannot approve their own district document
  v_docs := public.get_finance_scope_documents('district', '97000000-0000-4000-8000-000000000001');
  SELECT (doc->>'actor_approval_step_id')::uuid INTO v_step1_id
  FROM jsonb_array_elements(v_docs->'documents') doc
  WHERE doc->>'id' = v_payment->>'document_id';
  IF v_step1_id IS NOT NULL THEN
    RAISE EXCEPTION 'Submitter unexpectedly received an actionable approval step for their own district payment';
  END IF;

  -- Branch A1 document listing must not include District A documents
  v_branch_docs := public.get_finance_scope_documents('branch', '97100000-0000-4000-8000-000000000001');
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_branch_docs->'documents') doc
    WHERE doc->>'id' IN (v_receipt->>'document_id', v_payment->>'document_id')
  ) THEN
    RAISE EXCEPTION 'Branch document list leaked district-owned documents';
  END IF;

  -- Branch A1 officer cannot approve District A payment step
  PERFORM set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000002', true);
  SELECT (s->>'id')::uuid INTO v_step1_id
  FROM jsonb_array_elements(v_docs->'documents') doc,
       jsonb_array_elements(doc->'approval_steps') s
  WHERE doc->>'id' = v_payment->>'document_id' AND (s->>'step_order')::integer = 1;
  BEGIN
    PERFORM public.decide_financial_document_approval(v_step1_id, 'approved', 'Unauthorized branch try');
    RAISE EXCEPTION 'FIN_ORG_004_EXPECTED_BRANCH_APPROVER_DENIAL';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'FIN_ORG_004_EXPECTED_BRANCH_APPROVER_DENIAL' THEN RAISE; END IF;
    IF position('required permission' in lower(SQLERRM)) = 0 THEN RAISE; END IF;
  END;

  -- District approver one completes Step 1; a separate district approver completes Step 2.
  PERFORM set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000003', true);
  v_docs := public.get_finance_scope_documents('district', '97000000-0000-4000-8000-000000000001');
  SELECT (doc->>'actor_approval_step_id')::uuid INTO v_step1_id
  FROM jsonb_array_elements(v_docs->'documents') doc
  WHERE doc->>'id' = v_payment->>'document_id';
  IF v_step1_id IS NULL THEN
    RAISE EXCEPTION 'District approver did not receive step 1 of district payment';
  END IF;

  v_approval_res := public.decide_financial_document_approval(v_step1_id, 'approved', 'Step 1 OK');
  IF v_approval_res->>'approval_status' <> 'pending' THEN
    RAISE EXCEPTION '2-step district payment completed prematurely after step 1: %', v_approval_res;
  END IF;

  PERFORM set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000006', true);
  v_docs := public.get_finance_scope_documents('district', '97000000-0000-4000-8000-000000000001');
  SELECT (doc->>'actor_approval_step_id')::uuid INTO v_step2_id
  FROM jsonb_array_elements(v_docs->'documents') doc
  WHERE doc->>'id' = v_payment->>'document_id';
  IF v_step2_id IS NULL OR v_step2_id = v_step1_id THEN
    RAISE EXCEPTION 'District approver did not advance to step 2';
  END IF;

  v_approval_res := public.decide_financial_document_approval(v_step2_id, 'approved', 'Step 2 OK');
  IF v_approval_res->>'approval_status' <> 'approved' OR v_approval_res->>'journal_entry_id' IS NULL THEN
    RAISE EXCEPTION 'Step 2 did not approve and attach district payment journal: %', v_approval_res;
  END IF;

  -- District poster posts the approved journal entry
  v_post_res := public.post_finance_journal_entry((v_payment->>'journal_entry_id')::uuid);
  IF v_post_res->>'status' <> 'posted' THEN
    RAISE EXCEPTION 'District journal posting failed: %', v_post_res;
  END IF;

  v_journals := public.get_finance_scope_journals('district', '97000000-0000-4000-8000-000000000001');
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_journals->'journals') j
    WHERE j->>'id' = v_payment->>'journal_entry_id'
      AND j->>'status' = 'posted'
      AND j->>'district_id' = '97000000-0000-4000-8000-000000000001'
  ) OR jsonb_array_length(v_journals->'account_balances') = 0 THEN
    RAISE EXCEPTION 'District posted journal did not populate scoped ledger balances: %', v_journals;
  END IF;

  v_branch_journals := public.get_finance_scope_journals('branch', '97100000-0000-4000-8000-000000000001');
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_branch_journals->'journals') j
    WHERE j->>'id' = v_payment->>'journal_entry_id'
  ) THEN
    RAISE EXCEPTION 'Branch journal list leaked district journal entry';
  END IF;

  -- Church-wide receipt lifecycle
  IF v_church_cash_id IS NOT NULL THEN
    PERFORM set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000004', true);
    v_church_event_budgets := public.get_finance_scope_event_budgets('church', NULL);
    IF jsonb_typeof(v_church_event_budgets->'budgets') <> 'array' THEN
      RAISE EXCEPTION 'Church-wide event-budget listing did not return a budgets array';
    END IF;
    v_church_tx := public.create_finance_scope_document_transaction(
      'church', NULL, 'receipt', v_tx_date, NULL, 'National Synod Offering', 250, 'SLE',
      'bank_transfer', v_church_cash_id, v_income_id, NULL, 'HQ-RCPT-1', 'Church-wide income', 1, v_idem_church
    );

    PERFORM set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000005', true);
    v_church_docs := public.get_finance_scope_documents('church', NULL);
    SELECT (doc->>'actor_approval_step_id')::uuid INTO v_church_step_id
    FROM jsonb_array_elements(v_church_docs->'documents') doc
    WHERE doc->>'id' = v_church_tx->>'document_id';
    IF v_church_step_id IS NULL THEN
      RAISE EXCEPTION 'Church-wide approver did not see pending church-wide document';
    END IF;
    PERFORM public.decide_financial_document_approval(v_church_step_id, 'approved', 'Church approved');
    PERFORM public.post_finance_journal_entry((v_church_tx->>'journal_entry_id')::uuid);

    v_church_journals := public.get_finance_scope_journals('church', NULL);
    IF NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_church_journals->'journals') j
      WHERE j->>'id' = v_church_tx->>'journal_entry_id' AND j->>'status' = 'posted'
    ) THEN
      RAISE EXCEPTION 'Church-wide posted journal was not returned by get_finance_scope_journals';
    END IF;
  END IF;
END
$fin_org_004_district_lifecycle$;
ROLLBACK;

-- FIN-COMP-002: Complete event-budget role and scope acceptance across church, district and branch scopes.
BEGIN;
INSERT INTO auth.users (id, email) VALUES
  ('97300000-0000-4000-8000-000000000011', 'fin-comp-002-branch-a1-sub@example.invalid'),
  ('97300000-0000-4000-8000-000000000012', 'fin-comp-002-branch-b1-sub@example.invalid'),
  ('97300000-0000-4000-8000-000000000013', 'fin-comp-002-district-a-app@example.invalid'),
  ('97300000-0000-4000-8000-000000000014', 'fin-comp-002-church-app@example.invalid'),
  ('97300000-0000-4000-8000-000000000015', 'fin-comp-002-branch-a1-view@example.invalid');

INSERT INTO public.profiles (id, auth_user_id, branch_id, first_name, last_name, email, portal_access_status) VALUES
  ('97400000-0000-4000-8000-000000000011', '97300000-0000-4000-8000-000000000011',
   '97100000-0000-4000-8000-000000000001', 'BranchA1', 'Submitter', 'fin-comp-002-branch-a1-sub@example.invalid', 'active'),
  ('97400000-0000-4000-8000-000000000012', '97300000-0000-4000-8000-000000000012',
   '97100000-0000-4000-8000-000000000003', 'BranchB1', 'Submitter', 'fin-comp-002-branch-b1-sub@example.invalid', 'active'),
  ('97400000-0000-4000-8000-000000000013', '97300000-0000-4000-8000-000000000013',
   NULL, 'DistrictA', 'Approver', 'fin-comp-002-district-a-app@example.invalid', 'active'),
  ('97400000-0000-4000-8000-000000000014', '97300000-0000-4000-8000-000000000014',
   NULL, 'Church', 'Approver', 'fin-comp-002-church-app@example.invalid', 'active'),
  ('97400000-0000-4000-8000-000000000015', '97300000-0000-4000-8000-000000000015',
   '97100000-0000-4000-8000-000000000001', 'BranchA1', 'Viewer', 'fin-comp-002-branch-a1-view@example.invalid', 'active');

INSERT INTO public.profile_role_assignments (
  profile_id, role_id, scope_type, branch_id, district_id, assigned_at, is_active
)
SELECT '97400000-0000-4000-8000-000000000011', r.id, 'branch', '97100000-0000-4000-8000-000000000001', NULL, now() - interval '1 day', true
FROM public.roles r WHERE r.name IN ('finance_officer', 'pastor') AND r.is_active;

INSERT INTO public.profile_role_assignments (
  profile_id, role_id, scope_type, branch_id, district_id, assigned_at, is_active
)
SELECT '97400000-0000-4000-8000-000000000012', r.id, 'branch', '97100000-0000-4000-8000-000000000003', NULL, now() - interval '1 day', true
FROM public.roles r WHERE r.name IN ('finance_officer', 'pastor') AND r.is_active;

INSERT INTO public.profile_role_assignments (
  profile_id, role_id, scope_type, branch_id, district_id, assigned_at, is_active
)
SELECT '97400000-0000-4000-8000-000000000013', r.id, 'district', NULL, '97000000-0000-4000-8000-000000000001', now() - interval '1 day', true
FROM public.roles r WHERE r.name IN ('finance_officer', 'admin') AND r.is_active;

INSERT INTO public.profile_role_assignments (
  profile_id, role_id, scope_type, branch_id, district_id, assigned_at, is_active
)
SELECT '97400000-0000-4000-8000-000000000014', r.id, 'church', NULL, NULL, now() - interval '1 day', true
FROM public.roles r WHERE r.name IN ('finance_officer', 'admin') AND r.is_active;

INSERT INTO public.profile_role_assignments (
  profile_id, role_id, scope_type, branch_id, district_id, assigned_at, is_active
)
SELECT '97400000-0000-4000-8000-000000000015', r.id, 'branch', '97100000-0000-4000-8000-000000000001', NULL, now() - interval '1 day', true
FROM public.roles r WHERE r.name = 'pastor' AND r.is_active;

DO $fin_comp_002_event_budget_scope_matrix$
DECLARE
  v_period_id uuid;
  v_tx_date date;
  v_expense_id uuid;
  v_event_a1 uuid := '97950000-0000-4000-8000-000000000001';
  v_event_b1 uuid := '97950000-0000-4000-8000-000000000002';
  v_sub_a1 jsonb;
  v_sub_a1_rej jsonb;
  v_sub_b1 jsonb;
  v_budget_a1 uuid;
  v_budget_a1_rej uuid;
  v_budget_b1 uuid;
  v_step_a1 uuid;
  v_step_a1_rej uuid;
  v_step_b1 uuid;
  v_list jsonb;
  v_item jsonb;
  v_pay jsonb;
  v_doc_id uuid;
  v_journal_id uuid;
  v_doc_step_id uuid;
BEGIN
  SELECT fp.id, fp.start_date INTO v_period_id, v_tx_date
  FROM public.financial_periods fp
  JOIN public.financial_years fy ON fy.id = fp.financial_year_id
  WHERE fp.status = 'open' AND fy.status = 'open'
  ORDER BY fp.start_date DESC LIMIT 1;

  SELECT id INTO v_expense_id
  FROM public.chart_of_accounts
  WHERE account_type = 'expense' AND is_active AND NOT is_control_account
  ORDER BY code LIMIT 1;

  INSERT INTO public.events (id, branch_id, title, start_time, end_time, status, created_by_profile_id) VALUES
    (v_event_a1, '97100000-0000-4000-8000-000000000001', 'FIN-COMP-002 Branch A1 Event', '2026-11-29 10:00:00+00', '2026-11-29 12:00:00+00', 'upcoming', '97400000-0000-4000-8000-000000000011'),
    (v_event_b1, '97100000-0000-4000-8000-000000000003', 'FIN-COMP-002 Branch B1 Event', '2026-11-29 10:00:00+00', '2026-11-29 12:00:00+00', 'upcoming', '97400000-0000-4000-8000-000000000012');

  -- District B budget policy (version 99) must NOT leak into District A event budgets.
  INSERT INTO public.approval_policies (
    id, name, transaction_type, branch_id, district_id, version, effective_from, is_active
  ) VALUES
    ('97960000-0000-4000-8000-000000000001', 'FIN-COMP-002 District B Budget Policy', 'budget', NULL, '97000000-0000-4000-8000-000000000002', 99, '2020-01-01', true),
    ('97960000-0000-4000-8000-000000000002', 'FIN-COMP-002 District A Budget Policy', 'budget', NULL, '97000000-0000-4000-8000-000000000001', 10, '2020-01-01', true),
    ('97960000-0000-4000-8000-000000000003', 'FIN-COMP-002 Branch A1 Payment Policy', 'financial_document', '97100000-0000-4000-8000-000000000001', '97000000-0000-4000-8000-000000000001', 99, '2020-01-01', true);

  INSERT INTO public.approval_policy_bands (id, policy_id, min_amount_base, max_amount_base) VALUES
    ('97970000-0000-4000-8000-000000000001', '97960000-0000-4000-8000-000000000001', 0, NULL),
    ('97970000-0000-4000-8000-000000000002', '97960000-0000-4000-8000-000000000002', 0, NULL),
    ('97970000-0000-4000-8000-000000000003', '97960000-0000-4000-8000-000000000003', 0, NULL);

  INSERT INTO public.approval_policy_steps (band_id, step_number, required_permission_key, required_approvals, prohibit_submitter_approval) VALUES
    ('97970000-0000-4000-8000-000000000001', 1, 'approve_finances', 1, true),
    ('97970000-0000-4000-8000-000000000002', 1, 'approve_finances', 1, true),
    ('97970000-0000-4000-8000-000000000003', 1, 'approve_finances', 1, true);

  PERFORM set_config('role', 'authenticated', true);

  -- Branch A1 submitter creates two Branch A1 budgets (one to approve, one to reject).
  PERFORM set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000011', true);
  v_sub_a1 := public.submit_event_budget_for_approval(
    v_event_a1, v_period_id, 'FIN-COMP-002 A1 Approved Budget', 'SLE', 1,
    jsonb_build_array(jsonb_build_object('account_id', v_expense_id, 'fund_id', null, 'description', 'Sound hire', 'allocated_amount', 300))
  );
  v_budget_a1 := (v_sub_a1->>'budget_id')::uuid;
  v_sub_a1_rej := public.submit_event_budget_for_approval(
    v_event_a1, v_period_id, 'FIN-COMP-002 A1 Rejected Budget', 'SLE', 1,
    jsonb_build_array(jsonb_build_object('account_id', v_expense_id, 'fund_id', null, 'description', 'Unapproved lights', 'allocated_amount', 120))
  );
  v_budget_a1_rej := (v_sub_a1_rej->>'budget_id')::uuid;

  IF NOT EXISTS (
    SELECT 1 FROM public.approval_requests
    WHERE target_id = v_budget_a1 AND policy_id = '97960000-0000-4000-8000-000000000002'
  ) THEN
    RAISE EXCEPTION 'Branch A1 budget did not resolve District A budget policy';
  END IF;

  -- Branch B1 submitter creates a Branch B1 budget (resolved against District B policy).
  PERFORM set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000012', true);
  v_sub_b1 := public.submit_event_budget_for_approval(
    v_event_b1, v_period_id, 'FIN-COMP-002 B1 Church Budget', 'SLE', 1,
    jsonb_build_array(jsonb_build_object('account_id', v_expense_id, 'fund_id', null, 'description', 'Stage hire', 'allocated_amount', 450))
  );
  v_budget_b1 := (v_sub_b1->>'budget_id')::uuid;

  IF NOT EXISTS (
    SELECT 1 FROM public.approval_requests
    WHERE target_id = v_budget_b1 AND policy_id = '97960000-0000-4000-8000-000000000001'
  ) THEN
    RAISE EXCEPTION 'Branch B1 budget did not resolve District B budget policy';
  END IF;

  -- Branch B1 officer cannot view Branch A1 or District A event budgets.
  BEGIN
    PERFORM public.get_finance_scope_event_budgets('branch', '97100000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'FIN_COMP_002_EXPECTED_BRANCH_ISOLATION';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'FIN_COMP_002_EXPECTED_BRANCH_ISOLATION' THEN RAISE; END IF;
    IF position('Insufficient permission' in SQLERRM) = 0 THEN RAISE; END IF;
  END;

  -- Submitter A1 sees actor_can_decide = false and is blocked if invoking decide_event_budget_approval directly.
  PERFORM set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000011', true);
  v_list := public.get_finance_scope_event_budgets('branch', '97100000-0000-4000-8000-000000000001');
  SELECT item INTO v_item FROM jsonb_array_elements(v_list->'budgets') item WHERE item->>'id' = v_budget_a1::text;
  IF (v_item->'approval_steps'->0->>'actor_can_decide')::boolean IS NOT FALSE THEN
    RAISE EXCEPTION 'Submitter unexpectedly received actor_can_decide = true';
  END IF;
  v_step_a1 := (v_item->'approval_steps'->0->>'id')::uuid;
  BEGIN
    PERFORM public.decide_event_budget_approval(v_step_a1, 'approved', 'Self approve');
    RAISE EXCEPTION 'FIN_COMP_002_EXPECTED_SELF_APPROVAL_DENIAL';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'FIN_COMP_002_EXPECTED_SELF_APPROVAL_DENIAL' THEN RAISE; END IF;
    IF position('submitter cannot approve' in lower(SQLERRM)) = 0 THEN RAISE; END IF;
  END;

  -- Read-only viewer in Branch A1 sees actor_can_decide = false and cannot approve or pay.
  PERFORM set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000015', true);
  v_list := public.get_finance_scope_event_budgets('branch', '97100000-0000-4000-8000-000000000001');
  SELECT item INTO v_item FROM jsonb_array_elements(v_list->'budgets') item WHERE item->>'id' = v_budget_a1::text;
  IF (v_item->'approval_steps'->0->>'actor_can_decide')::boolean IS NOT FALSE THEN
    RAISE EXCEPTION 'View-only user unexpectedly received actor_can_decide = true';
  END IF;
  BEGIN
    PERFORM public.decide_event_budget_approval(v_step_a1, 'approved', 'Unauthorized viewer');
    RAISE EXCEPTION 'FIN_COMP_002_EXPECTED_VIEWER_APPROVAL_DENIAL';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'FIN_COMP_002_EXPECTED_VIEWER_APPROVAL_DENIAL' THEN RAISE; END IF;
  END;

  -- District A approver sees District A budgets (not Branch B1) and can approve/reject.
  PERFORM set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000013', true);
  v_list := public.get_finance_scope_event_budgets('district', '97000000-0000-4000-8000-000000000001');
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_list->'budgets') item WHERE item->>'id' = v_budget_b1::text) THEN
    RAISE EXCEPTION 'District A event-budget listing leaked District B budget';
  END IF;
  SELECT item INTO v_item FROM jsonb_array_elements(v_list->'budgets') item WHERE item->>'id' = v_budget_a1::text;
  IF (v_item->'approval_steps'->0->>'actor_can_decide')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'District A approver did not receive actor_can_decide = true on Branch A1 budget';
  END IF;

  -- District A approver cannot view District B event budgets.
  BEGIN
    PERFORM public.get_finance_scope_event_budgets('district', '97000000-0000-4000-8000-000000000002');
    RAISE EXCEPTION 'FIN_COMP_002_EXPECTED_CROSS_DISTRICT_DENIAL';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'FIN_COMP_002_EXPECTED_CROSS_DISTRICT_DENIAL' THEN RAISE; END IF;
    IF position('Insufficient permission' in SQLERRM) = 0 THEN RAISE; END IF;
  END;

  -- Rejection without reason is blocked at the RPC boundary.
  SELECT (item->'approval_steps'->0->>'id')::uuid INTO v_step_a1_rej
  FROM jsonb_array_elements(v_list->'budgets') item WHERE item->>'id' = v_budget_a1_rej::text;
  BEGIN
    PERFORM public.decide_event_budget_approval(v_step_a1_rej, 'rejected', '   ');
    RAISE EXCEPTION 'FIN_COMP_002_EXPECTED_REJECTION_REASON_DENIAL';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'FIN_COMP_002_EXPECTED_REJECTION_REASON_DENIAL' THEN RAISE; END IF;
    IF position('rejection reason' in lower(SQLERRM)) = 0 THEN RAISE; END IF;
  END;

  -- Reject with reason, then confirm completed request rejects further decisions.
  PERFORM public.decide_event_budget_approval(v_step_a1_rej, 'rejected', 'Over quarterly limit');
  BEGIN
    PERFORM public.decide_event_budget_approval(v_step_a1_rej, 'approved', 'Late override');
    RAISE EXCEPTION 'FIN_COMP_002_EXPECTED_COMPLETED_DECISION_DENIAL';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'FIN_COMP_002_EXPECTED_COMPLETED_DECISION_DENIAL' THEN RAISE; END IF;
    IF position('not pending' in lower(SQLERRM)) = 0 THEN RAISE; END IF;
  END;

  -- Approve Branch A1 budget at District A scope, then confirm church approver cannot re-decide completed budget.
  PERFORM public.decide_event_budget_approval(v_step_a1, 'approved', 'District A approved');

  -- Church-wide approver sees both Branch A1 and Branch B1 budgets and approves Branch B1.
  PERFORM set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000014', true);
  v_list := public.get_finance_scope_event_budgets('church', NULL);
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_list->'budgets') item WHERE item->>'id' = v_budget_a1::text)
     OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_list->'budgets') item WHERE item->>'id' = v_budget_b1::text) THEN
    RAISE EXCEPTION 'Church-wide listing did not include budgets across districts';
  END IF;
  BEGIN
    PERFORM public.decide_event_budget_approval(v_step_a1, 'approved', 'Second decision on completed request');
    RAISE EXCEPTION 'FIN_COMP_002_EXPECTED_COMPLETED_APPROVAL_DENIAL';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'FIN_COMP_002_EXPECTED_COMPLETED_APPROVAL_DENIAL' THEN RAISE; END IF;
    IF position('not pending' in lower(SQLERRM)) = 0 THEN RAISE; END IF;
  END;
  SELECT (item->'approval_steps'->0->>'id')::uuid INTO v_step_b1
  FROM jsonb_array_elements(v_list->'budgets') item WHERE item->>'id' = v_budget_b1::text;
  PERFORM public.decide_event_budget_approval(v_step_b1, 'approved', 'Church-wide approved');

  -- Payment integration: viewer without manage_finances is rejected, foreign-branch account is rejected,
  -- valid branch account succeeds, and actuals stay 0 until payment journal is posted.
  PERFORM set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000015', true);
  BEGIN
    PERFORM public.create_event_budget_payment(
      v_budget_a1, v_tx_date, NULL, 'Viewer Pay Try', 300, 'cash',
      '97200000-0000-4000-8000-000000000002', v_expense_id, NULL, 'FINCOMP-VIEW', 'Should fail', 1
    );
    RAISE EXCEPTION 'FIN_COMP_002_EXPECTED_VIEWER_PAYMENT_DENIAL';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'FIN_COMP_002_EXPECTED_VIEWER_PAYMENT_DENIAL' THEN RAISE; END IF;
    IF position('Insufficient permission' in SQLERRM) = 0 THEN RAISE; END IF;
  END;

  PERFORM set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000011', true);
  BEGIN
    PERFORM public.create_event_budget_payment(
      v_budget_a1, v_tx_date, NULL, 'Wrong Branch Account', 300, 'cash',
      '97200000-0000-4000-8000-000000000004', v_expense_id, NULL, 'FINCOMP-B1', 'Foreign branch account', 1
    );
    RAISE EXCEPTION 'FIN_COMP_002_EXPECTED_FOREIGN_ACCOUNT_DENIAL';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'FIN_COMP_002_EXPECTED_FOREIGN_ACCOUNT_DENIAL' THEN RAISE; END IF;
  END;

  v_pay := public.create_event_budget_payment(
    v_budget_a1, v_tx_date, NULL, 'Branch A1 Sound Vendor', 300, 'cash',
    '97200000-0000-4000-8000-000000000002', v_expense_id, NULL, 'FINCOMP-A1', 'Approved event payment', 1
  );
  v_doc_id := (v_pay->>'document_id')::uuid;
  v_journal_id := (v_pay->>'journal_entry_id')::uuid;

  -- Pending payment does not update actuals (verified at both branch and district scopes).
  v_list := public.get_finance_scope_event_budgets('branch', '97100000-0000-4000-8000-000000000001');
  SELECT item INTO v_item FROM jsonb_array_elements(v_list->'budgets') item WHERE item->>'id' = v_budget_a1::text;
  IF (v_item->>'total_actual')::numeric <> 0 THEN
    RAISE EXCEPTION 'Pending event budget payment unexpectedly updated branch total_actual: %', v_item;
  END IF;

  PERFORM set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000013', true);
  v_list := public.get_finance_scope_event_budgets('district', '97000000-0000-4000-8000-000000000001');
  SELECT item INTO v_item FROM jsonb_array_elements(v_list->'budgets') item WHERE item->>'id' = v_budget_a1::text;
  IF (v_item->>'total_actual')::numeric <> 0 THEN
    RAISE EXCEPTION 'Pending event budget payment unexpectedly updated district total_actual: %', v_item;
  END IF;

  -- Approve and post payment journal, then verify posted actuals across branch, district and church scopes.
  SELECT ars.id INTO v_doc_step_id
  FROM public.approval_request_steps ars
  JOIN public.financial_documents d ON d.approval_request_id = ars.approval_request_id
  WHERE d.id = v_doc_id AND ars.step_number = 1;
  PERFORM public.decide_financial_document_approval(v_doc_step_id, 'approved', 'Approve event payment');
  PERFORM public.post_finance_journal_entry(v_journal_id);

  v_list := public.get_finance_scope_event_budgets('district', '97000000-0000-4000-8000-000000000001');
  SELECT item INTO v_item FROM jsonb_array_elements(v_list->'budgets') item WHERE item->>'id' = v_budget_a1::text;
  IF (v_item->>'total_actual')::numeric <> 300 OR v_item->'payment_document'->>'status' <> 'posted' THEN
    RAISE EXCEPTION 'Posted event budget payment did not update scoped total_actual: %', v_item;
  END IF;
END
$fin_comp_002_event_budget_scope_matrix$;
ROLLBACK;

DO $finance_org_complete$ BEGIN
  RAISE NOTICE 'FIN-ORG-001 through FIN-ORG-004 and FIN-COMP-002 hierarchical financial ownership, event-budget acceptance, and district isolation checks passed';
END $finance_org_complete$;

-- FIN-COMP-006: branch transfer approval policies must round-trip through the
-- scoped accounting configuration API (the transfer workflow already uses
-- financial_transfer approval policies; configuration must expose them too).
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '97300000-0000-4000-8000-000000000002', true);
DO $fin_comp_006_transfer_policy_configuration$
DECLARE
  v_saved jsonb;
  v_config jsonb;
BEGIN
  v_saved := public.save_finance_scope_approval_policies(
    'branch', '97100000-0000-4000-8000-000000000001',
    jsonb_build_array(jsonb_build_object(
      'id','97800000-0000-4000-8000-000000000003',
      'name','FIN-COMP-006 Branch Transfer Approval',
      'transaction_type','financial_transfer',
      'branch_id','97100000-0000-4000-8000-000000000001',
      'district_id','97000000-0000-4000-8000-000000000001',
      'effective_from','2026-01-01','is_active',true
    )),
    jsonb_build_array(jsonb_build_object(
      'id','97900000-0000-4000-8000-000000000003',
      'policy_id','97800000-0000-4000-8000-000000000003',
      'min_amount_base',0,'max_amount_base',null
    )),
    jsonb_build_array(jsonb_build_object(
      'id','97900000-0000-4000-8000-000000000004',
      'band_id','97900000-0000-4000-8000-000000000003',
      'step_number',1,'required_permission_key','approve_finances',
      'required_approvals',1,'prohibit_submitter_approval',true
    ))
  );

  IF v_saved->>'saved' <> 'true'
     OR (v_saved->>'policies_created')::integer <> 1 THEN
    RAISE EXCEPTION 'Branch transfer approval policy was not saved: %', v_saved;
  END IF;

  v_config := public.get_finance_scope_configuration(
    'branch', '97100000-0000-4000-8000-000000000001'
  );

  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_config->'approvalPolicies') policy
    WHERE policy->>'id' = '97800000-0000-4000-8000-000000000003'
      AND policy->>'transaction_type' = 'financial_transfer'
  ) OR NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_config->'approvalPolicyBands') band
    WHERE band->>'id' = '97900000-0000-4000-8000-000000000003'
  ) OR NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_config->'approvalPolicySteps') step
    WHERE step->>'id' = '97900000-0000-4000-8000-000000000004'
  ) THEN
    RAISE EXCEPTION 'Branch transfer approval policy, band or steps were not returned by scoped configuration: %', v_config;
  END IF;
END
$fin_comp_006_transfer_policy_configuration$;
ROLLBACK;
