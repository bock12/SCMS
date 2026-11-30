-- Regression coverage for General Church, District, and Branch Welfare Drives, Branch Quotas (cotter), and Member Passbooks.
BEGIN;

SELECT set_config('scms.gw_actor_auth_id', (
  SELECT p.auth_user_id::text FROM public.profiles p
  JOIN public.profile_role_assignments a ON a.profile_id = p.id AND a.is_active
  JOIN public.roles r ON r.id = a.role_id AND r.is_active
  JOIN public.role_permissions rp ON rp.role_id = r.id
  JOIN public.permissions perm ON perm.id = rp.permission_id AND perm.key = 'manage_welfare'
  WHERE p.auth_user_id IS NOT NULL
    AND p.portal_access_status = 'active'
    AND p.record_status = 'active'
    AND a.scope_type = 'church'
  ORDER BY CASE r.name WHEN 'super_admin' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END
  LIMIT 1
), true);

SELECT set_config('scms.gw_actor_profile_id',
  (SELECT id::text FROM public.profiles WHERE auth_user_id = current_setting('scms.gw_actor_auth_id')::uuid LIMIT 1), true);
SELECT set_config('scms.gw_branch_a_id',
  (SELECT id::text FROM public.church_branches WHERE status = 'active' ORDER BY created_at ASC LIMIT 1), true);

DO $preflight$
BEGIN
  IF NULLIF(current_setting('scms.gw_actor_auth_id', true), '') IS NULL
     OR NULLIF(current_setting('scms.gw_branch_a_id', true), '') IS NULL THEN
    RAISE EXCEPTION 'General welfare SQL test requires an active church-wide welfare manager and an active branch.';
  END IF;
END;
$preflight$;

INSERT INTO public.districts (name, region, country, status)
VALUES ('GW Test District', 'Western', 'Sierra Leone', 'active');

SELECT set_config('scms.gw_district_id',
  (SELECT id::text FROM public.districts WHERE name = 'GW Test District' ORDER BY created_at DESC LIMIT 1), true);

INSERT INTO public.church_branches (district_id, name, code, status)
VALUES
  (current_setting('scms.gw_district_id')::uuid, 'GW Host Branch', 'GWHB', 'active'),
  (current_setting('scms.gw_district_id')::uuid, 'GW Sister Branch', 'GWSB', 'active');

SELECT set_config('scms.gw_host_branch_id',
  (SELECT id::text FROM public.church_branches WHERE code = 'GWHB' LIMIT 1), true);
SELECT set_config('scms.gw_sister_branch_id',
  (SELECT id::text FROM public.church_branches WHERE code = 'GWSB' LIMIT 1), true);

INSERT INTO public.profiles (branch_id, first_name, last_name, membership_date, membership_status)
VALUES (current_setting('scms.gw_host_branch_id')::uuid, 'GW', 'Bridegroom', CURRENT_DATE, 'active');

SELECT set_config('scms.gw_member_id',
  (SELECT id::text FROM public.profiles WHERE first_name = 'GW' AND last_name = 'Bridegroom' ORDER BY created_at DESC LIMIT 1), true);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('scms.gw_actor_auth_id'), true);

DO $gw_lifecycle$
DECLARE
  v_campaign jsonb;
  v_campaign_id uuid;
  v_entry public.welfare_passbook_entries;
  v_quota_count integer;
BEGIN
  -- 1. Create a branch wedding drive that tasks host members 200 each and assigns a sister-branch quota of 1500
  v_campaign := public.manage_general_welfare_campaign(
    'create',
    NULL,
    'branch',
    current_setting('scms.gw_host_branch_id')::uuid,
    'welfare_drive',
    'marriage',
    'Brother GW Wedding Welfare Drive',
    current_setting('scms.gw_member_id')::uuid,
    'GW Bridegroom',
    'Branch member wedding support with district sister-branch quota',
    3500,
    200,
    'SLE',
    CURRENT_DATE + 14,
    'active',
    'origin_scope_members',
    jsonb_build_array(
      jsonb_build_object(
        'branch_id', current_setting('scms.gw_sister_branch_id')::uuid,
        'quota_amount', 1500,
        'notes', 'District sister branch wedding quota'
      )
    )
  );

  v_campaign_id := (v_campaign->>'id')::uuid;
  SELECT count(*) INTO v_quota_count
  FROM public.welfare_campaign_branch_quotas
  WHERE campaign_id = v_campaign_id;

  IF v_quota_count <> 1 THEN
    RAISE EXCEPTION 'Expected 1 branch quota row for wedding drive, found %.', v_quota_count;
  END IF;

  -- 2. Record a member contribution on the host branch passbook
  v_entry := public.record_welfare_passbook_entry(
    'branch',
    current_setting('scms.gw_host_branch_id')::uuid,
    v_campaign_id,
    NULL,
    current_setting('scms.gw_member_id')::uuid,
    'GW Bridegroom',
    'member_contribution',
    'welfare',
    'marriage',
    NULL,
    NULL,
    NULL,
    200,
    'SLE',
    'mobile_money',
    'MM-GW-101',
    NULL,
    'Host branch member task payment',
    now(),
    'WEL-BR-2026-GW1'
  );

  IF v_entry.amount <> 200 OR v_entry.scope_type <> 'branch' THEN
    RAISE EXCEPTION 'Member passbook entry did not persist with expected scope and amount.';
  END IF;

  -- 3. Record a sister branch quota remittance
  v_entry := public.record_welfare_passbook_entry(
    'branch',
    current_setting('scms.gw_host_branch_id')::uuid,
    v_campaign_id,
    current_setting('scms.gw_sister_branch_id')::uuid,
    NULL,
    'GW Sister Branch Remittance',
    'branch_quota_remittance',
    'welfare',
    'marriage',
    NULL,
    NULL,
    NULL,
    1500,
    'SLE',
    'bank_transfer',
    'BNK-QUOTA-202',
    NULL,
    'Full sister branch quota remittance',
    now(),
    NULL
  );

  IF v_entry.entry_source <> 'branch_quota_remittance' OR v_entry.quota_branch_id <> current_setting('scms.gw_sister_branch_id')::uuid THEN
    RAISE EXCEPTION 'Sister branch quota remittance was not linked to the target quota branch.';
  END IF;
END;
$gw_lifecycle$;

DO $gw_api_grants$
BEGIN
  IF NOT has_function_privilege('authenticated', 'public.get_my_welfare_scopes()', 'EXECUTE')
     OR has_function_privilege('anon', 'public.get_my_welfare_scopes()', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.manage_general_welfare_campaign(text,uuid,text,uuid,text,text,text,uuid,text,text,numeric,numeric,character,date,text,text,jsonb)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.manage_general_welfare_campaign(text,uuid,text,uuid,text,text,text,uuid,text,text,numeric,numeric,character,date,text,text,jsonb)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.record_welfare_passbook_entry(text,uuid,uuid,uuid,uuid,text,text,text,text,text,text,numeric,numeric,character,text,text,uuid,text,timestamp with time zone,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'General welfare RPC privileges are incomplete.';
  END IF;
END;
$gw_api_grants$;

ROLLBACK;
