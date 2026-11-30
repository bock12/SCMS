-- General Church, District & Branch Welfare Drives, Pledges, Branch Quotas ("Cotter") and Member Passbooks.
BEGIN;

ALTER TABLE public.welfare_campaigns
  ADD COLUMN IF NOT EXISTS scope_type text NOT NULL DEFAULT 'branch',
  ADD COLUMN IF NOT EXISTS district_id uuid REFERENCES public.districts(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS campaign_kind text NOT NULL DEFAULT 'welfare_drive',
  ADD COLUMN IF NOT EXISTS welfare_reason text,
  ADD COLUMN IF NOT EXISTS beneficiary_member_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS task_target_scope text NOT NULL DEFAULT 'origin_scope_members';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.welfare_campaigns'::regclass
      AND conname = 'welfare_campaigns_scope_type_check'
  ) THEN
    ALTER TABLE public.welfare_campaigns
      ADD CONSTRAINT welfare_campaigns_scope_type_check
      CHECK (scope_type IN ('church', 'district', 'branch'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.welfare_campaigns'::regclass
      AND conname = 'welfare_campaigns_campaign_kind_check'
  ) THEN
    ALTER TABLE public.welfare_campaigns
      ADD CONSTRAINT welfare_campaigns_campaign_kind_check
      CHECK (campaign_kind IN ('welfare_drive', 'pledge_drive', 'general_contribution'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.welfare_campaigns'::regclass
      AND conname = 'welfare_campaigns_task_target_scope_check'
  ) THEN
    ALTER TABLE public.welfare_campaigns
      ADD CONSTRAINT welfare_campaigns_task_target_scope_check
      CHECK (task_target_scope IN ('origin_scope_members', 'all_assigned_branches', 'pledge_optional'));
  END IF;
END
$$;

-- Backfill scope_type / district_id for pre-existing rows safely.
UPDATE public.welfare_campaigns wc
SET scope_type = CASE
      WHEN wc.branch_id IS NOT NULL THEN 'branch'
      WHEN wc.district_id IS NOT NULL THEN 'district'
      ELSE 'church'
    END,
    district_id = COALESCE(
      wc.district_id,
      (SELECT b.district_id FROM public.church_branches b WHERE b.id = wc.branch_id)
    )
WHERE wc.scope_type IS NULL
   OR (wc.branch_id IS NULL AND wc.district_id IS NULL AND wc.scope_type <> 'church')
   OR (wc.branch_id IS NOT NULL AND wc.district_id IS NULL);

CREATE INDEX IF NOT EXISTS welfare_campaigns_org_scope_idx
  ON public.welfare_campaigns (scope_type, district_id, branch_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.welfare_campaign_branch_quotas (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  campaign_id uuid NOT NULL REFERENCES public.welfare_campaigns(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.church_branches(id) ON DELETE RESTRICT,
  district_id uuid REFERENCES public.districts(id) ON DELETE SET NULL,
  quota_amount numeric(20,4) NOT NULL CHECK (quota_amount >= 0),
  notes text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT welfare_campaign_branch_quotas_unique UNIQUE (campaign_id, branch_id)
);

CREATE INDEX IF NOT EXISTS welfare_campaign_branch_quotas_branch_idx
  ON public.welfare_campaign_branch_quotas (branch_id, campaign_id);

CREATE TABLE IF NOT EXISTS public.welfare_passbook_entries (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  scope_type text NOT NULL CHECK (scope_type IN ('church', 'district', 'branch')),
  branch_id uuid REFERENCES public.church_branches(id) ON DELETE RESTRICT,
  district_id uuid REFERENCES public.districts(id) ON DELETE RESTRICT,
  campaign_id uuid REFERENCES public.welfare_campaigns(id) ON DELETE SET NULL,
  quota_branch_id uuid REFERENCES public.church_branches(id) ON DELETE RESTRICT,
  member_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  member_name text NOT NULL CHECK (length(btrim(member_name)) > 0),
  member_branch_id uuid REFERENCES public.church_branches(id) ON DELETE SET NULL,
  welfare_card_number text,
  entry_source text NOT NULL DEFAULT 'member_contribution' CHECK (entry_source IN ('member_contribution', 'branch_quota_remittance')),
  category text NOT NULL CHECK (category IN ('welfare', 'monthly_dues', 'special_support', 'pledge')),
  welfare_reason text,
  special_support_purpose text,
  period_month_year text,
  pledged_amount numeric(20,4) CHECK (pledged_amount IS NULL OR pledged_amount >= 0),
  amount numeric(20,4) NOT NULL CHECK (amount >= 0),
  currency_code character(3) NOT NULL REFERENCES public.currencies(code),
  payment_method text NOT NULL DEFAULT 'cash' CHECK (payment_method IN ('cash', 'mobile_money', 'bank_transfer', 'card')),
  transaction_ref text,
  financial_document_id uuid REFERENCES public.financial_documents(id) ON DELETE SET NULL,
  recorded_by_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  recorded_by_name text NOT NULL CHECK (length(btrim(recorded_by_name)) > 0),
  notes text,
  entry_date timestamp with time zone DEFAULT now() NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS welfare_passbook_entries_scope_idx
  ON public.welfare_passbook_entries (scope_type, district_id, branch_id, entry_date DESC);

CREATE INDEX IF NOT EXISTS welfare_passbook_entries_member_idx
  ON public.welfare_passbook_entries (member_id, entry_date DESC);

CREATE INDEX IF NOT EXISTS welfare_passbook_entries_campaign_idx
  ON public.welfare_passbook_entries (campaign_id, quota_branch_id);

-- Scope permission helper supporting church, district and branch welfare/finance permissions.
CREATE OR REPLACE FUNCTION private.has_welfare_scope_permission(
  p_scope_type text,
  p_scope_id uuid,
  p_require_write boolean DEFAULT true
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_allowed boolean := false;
BEGIN
  IF p_scope_type = 'church' THEN
    IF p_scope_id IS NOT NULL THEN RETURN false; END IF;
    v_allowed := private.has_permission('manage_welfare', NULL)
      OR private.has_permission('manage_finances', NULL);
    IF NOT p_require_write THEN
      v_allowed := v_allowed OR private.has_permission('view_finances', NULL);
    END IF;
    RETURN v_allowed;
  END IF;

  IF p_scope_type = 'district' THEN
    IF p_scope_id IS NULL THEN RETURN false; END IF;
    v_allowed := private.has_permission_for_district('manage_welfare', p_scope_id)
      OR private.has_permission_for_district('manage_finances', p_scope_id);
    IF NOT p_require_write THEN
      v_allowed := v_allowed OR private.has_permission_for_district('view_finances', p_scope_id);
    END IF;
    RETURN v_allowed;
  END IF;

  IF p_scope_type = 'branch' THEN
    IF p_scope_id IS NULL THEN RETURN false; END IF;
    v_allowed := private.has_permission('manage_welfare', p_scope_id)
      OR private.has_permission('manage_finances', p_scope_id);
    IF NOT p_require_write THEN
      v_allowed := v_allowed OR private.has_permission('view_finances', p_scope_id);
    END IF;
    RETURN v_allowed;
  END IF;

  RETURN false;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_my_welfare_scopes()
RETURNS TABLE (
  scope_type text,
  scope_id uuid,
  scope_name text,
  district_id uuid,
  branch_id uuid
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_profile_id uuid;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  v_profile_id := private.current_profile_id();
  IF v_profile_id IS NULL THEN
    RAISE EXCEPTION 'An active linked church profile is required.' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT 'church'::text, NULL::uuid, 'General Church (Church-wide)'::text, NULL::uuid, NULL::uuid
  WHERE private.has_welfare_scope_permission('church', NULL, false)

  UNION ALL

  SELECT 'district'::text, d.id, d.name, d.id, NULL::uuid
  FROM public.districts d
  WHERE d.status = 'active'
    AND private.has_welfare_scope_permission('district', d.id, false)

  UNION ALL

  SELECT 'branch'::text, b.id, b.name, b.district_id, b.id
  FROM public.church_branches b
  WHERE b.status = 'active'
    AND private.has_welfare_scope_permission('branch', b.id, false)

  ORDER BY 1, 3;
END;
$function$;

CREATE OR REPLACE FUNCTION private.manage_general_welfare_campaign(
  p_action text,
  p_campaign_id uuid DEFAULT NULL,
  p_scope_type text DEFAULT 'branch',
  p_scope_id uuid DEFAULT NULL,
  p_campaign_kind text DEFAULT 'welfare_drive',
  p_welfare_reason text DEFAULT NULL,
  p_campaign_name text DEFAULT NULL,
  p_beneficiary_member_id uuid DEFAULT NULL,
  p_beneficiary text DEFAULT NULL,
  p_purpose text DEFAULT NULL,
  p_target_amount numeric DEFAULT 0,
  p_expected_contribution numeric DEFAULT 0,
  p_currency_code character(3) DEFAULT 'SLE',
  p_deadline date DEFAULT NULL,
  p_status text DEFAULT 'active',
  p_task_target_scope text DEFAULT 'origin_scope_members',
  p_branch_quotas jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor_id uuid;
  v_campaign public.welfare_campaigns;
  v_branch_id uuid := NULL;
  v_district_id uuid := NULL;
  v_quota_elem jsonb;
  v_q_branch_id uuid;
  v_q_district_id uuid;
  v_q_amount numeric;
  v_q_notes text;
  v_quotas_json jsonb;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  v_actor_id := private.current_profile_id();
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'An active linked church profile is required.' USING ERRCODE = '42501';
  END IF;

  IF p_action NOT IN ('create', 'update') THEN
    RAISE EXCEPTION 'Unsupported general welfare campaign operation.' USING ERRCODE = '22023';
  END IF;

  IF p_action = 'create' THEN
    IF p_scope_type NOT IN ('church', 'district', 'branch') THEN
      RAISE EXCEPTION 'Invalid welfare organizational scope.' USING ERRCODE = '22023';
    END IF;
    IF p_scope_type = 'branch' THEN
      SELECT b.id, b.district_id INTO v_branch_id, v_district_id
      FROM public.church_branches b
      WHERE b.id = p_scope_id AND b.status = 'active';
      IF NOT FOUND THEN
        RAISE EXCEPTION 'The selected branch is unavailable.' USING ERRCODE = '23503';
      END IF;
    ELSIF p_scope_type = 'district' THEN
      SELECT d.id INTO v_district_id
      FROM public.districts d
      WHERE d.id = p_scope_id AND d.status = 'active';
      IF NOT FOUND THEN
        RAISE EXCEPTION 'The selected district is unavailable.' USING ERRCODE = '23503';
      END IF;
    END IF;

    IF NOT private.has_welfare_scope_permission(p_scope_type, p_scope_id, true) THEN
      RAISE EXCEPTION 'You do not have permission to manage welfare campaigns in this scope.' USING ERRCODE = '42501';
    END IF;

    IF NULLIF(pg_catalog.btrim(p_campaign_name), '') IS NULL
       OR COALESCE(p_target_amount, 0) < 0
       OR COALESCE(p_expected_contribution, 0) < 0 THEN
      RAISE EXCEPTION 'Campaign title and non-negative target amounts are required.' USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.currencies c WHERE c.code = p_currency_code) THEN
      RAISE EXCEPTION 'Select a supported campaign currency.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.welfare_campaigns (
      scope_type, branch_id, district_id, campaign_kind, welfare_reason,
      campaign_name, beneficiary_member_id, beneficiary, purpose,
      target_amount, expected_contribution, currency_code, deadline,
      status, task_target_scope, created_by_profile_id
    ) VALUES (
      p_scope_type, v_branch_id, v_district_id,
      COALESCE(NULLIF(p_campaign_kind, ''), 'welfare_drive'),
      NULLIF(pg_catalog.btrim(p_welfare_reason), ''),
      pg_catalog.btrim(p_campaign_name),
      p_beneficiary_member_id,
      NULLIF(pg_catalog.btrim(p_beneficiary), ''),
      NULLIF(pg_catalog.btrim(p_purpose), ''),
      COALESCE(p_target_amount, 0),
      COALESCE(p_expected_contribution, 0),
      p_currency_code,
      p_deadline,
      COALESCE(NULLIF(p_status, ''), 'active'),
      COALESCE(NULLIF(p_task_target_scope, ''), 'origin_scope_members'),
      v_actor_id
    ) RETURNING * INTO v_campaign;
  ELSE
    IF p_campaign_id IS NULL THEN
      RAISE EXCEPTION 'A welfare campaign ID is required.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_campaign FROM public.welfare_campaigns WHERE id = p_campaign_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The welfare campaign could not be found.' USING ERRCODE = 'P0002';
    END IF;

    IF NOT private.has_welfare_scope_permission(
      v_campaign.scope_type,
      CASE v_campaign.scope_type
        WHEN 'branch' THEN v_campaign.branch_id
        WHEN 'district' THEN v_campaign.district_id
        ELSE NULL
      END,
      true
    ) THEN
      RAISE EXCEPTION 'You do not have permission to update this welfare campaign.' USING ERRCODE = '42501';
    END IF;

    UPDATE public.welfare_campaigns
    SET campaign_name = COALESCE(NULLIF(pg_catalog.btrim(p_campaign_name), ''), campaign_name),
        campaign_kind = COALESCE(NULLIF(p_campaign_kind, ''), campaign_kind),
        welfare_reason = COALESCE(NULLIF(pg_catalog.btrim(p_welfare_reason), ''), welfare_reason),
        beneficiary_member_id = COALESCE(p_beneficiary_member_id, beneficiary_member_id),
        beneficiary = CASE WHEN p_beneficiary IS NULL THEN beneficiary ELSE NULLIF(pg_catalog.btrim(p_beneficiary), '') END,
        purpose = CASE WHEN p_purpose IS NULL THEN purpose ELSE NULLIF(pg_catalog.btrim(p_purpose), '') END,
        target_amount = COALESCE(p_target_amount, target_amount),
        expected_contribution = COALESCE(p_expected_contribution, expected_contribution),
        deadline = COALESCE(p_deadline, deadline),
        status = COALESCE(NULLIF(p_status, ''), status),
        task_target_scope = COALESCE(NULLIF(p_task_target_scope, ''), task_target_scope),
        updated_at = now()
    WHERE id = v_campaign.id
    RETURNING * INTO v_campaign;
  END IF;

  -- Upsert / replace branch quotas ("cotter") if provided
  IF p_branch_quotas IS NOT NULL AND jsonb_typeof(p_branch_quotas) = 'array' THEN
    DELETE FROM public.welfare_campaign_branch_quotas WHERE campaign_id = v_campaign.id;

    FOR v_quota_elem IN SELECT * FROM jsonb_array_elements(p_branch_quotas) LOOP
      v_q_branch_id := (v_quota_elem->>'branch_id')::uuid;
      v_q_amount := COALESCE((v_quota_elem->>'quota_amount')::numeric, 0);
      v_q_notes := NULLIF(pg_catalog.btrim(v_quota_elem->>'notes'), '');

      IF v_q_amount < 0 THEN
        RAISE EXCEPTION 'Branch quota amount cannot be negative.' USING ERRCODE = '22023';
      END IF;

      SELECT b.district_id INTO v_q_district_id
      FROM public.church_branches b
      WHERE b.id = v_q_branch_id AND b.status = 'active';
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Assigned quota branch is unavailable.' USING ERRCODE = '23503';
      END IF;

      IF v_campaign.scope_type = 'district' AND v_q_district_id IS DISTINCT FROM v_campaign.district_id THEN
        RAISE EXCEPTION 'District welfare quotas can only target branches inside the campaign district.' USING ERRCODE = '23514';
      END IF;

      INSERT INTO public.welfare_campaign_branch_quotas (
        campaign_id, branch_id, district_id, quota_amount, notes
      ) VALUES (
        v_campaign.id, v_q_branch_id, v_q_district_id, v_q_amount, v_q_notes
      )
      ON CONFLICT (campaign_id, branch_id) DO UPDATE
      SET quota_amount = EXCLUDED.quota_amount,
          notes = EXCLUDED.notes,
          updated_at = now();
    END LOOP;
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', q.id,
      'campaign_id', q.campaign_id,
      'branch_id', q.branch_id,
      'branch_name', b.name,
      'district_id', q.district_id,
      'quota_amount', q.quota_amount,
      'notes', q.notes,
      'created_at', q.created_at,
      'updated_at', q.updated_at
    ) ORDER BY b.name
  ), '[]'::jsonb)
  INTO v_quotas_json
  FROM public.welfare_campaign_branch_quotas q
  JOIN public.church_branches b ON b.id = q.branch_id
  WHERE q.campaign_id = v_campaign.id;

  RETURN to_jsonb(v_campaign) || jsonb_build_object('branch_quotas', v_quotas_json);
END;
$function$;

CREATE OR REPLACE FUNCTION private.record_welfare_passbook_entry(
  p_scope_type text,
  p_scope_id uuid DEFAULT NULL,
  p_campaign_id uuid DEFAULT NULL,
  p_quota_branch_id uuid DEFAULT NULL,
  p_member_id uuid DEFAULT NULL,
  p_member_name text DEFAULT NULL,
  p_entry_source text DEFAULT 'member_contribution',
  p_category text DEFAULT 'welfare',
  p_welfare_reason text DEFAULT NULL,
  p_special_support_purpose text DEFAULT NULL,
  p_period_month_year text DEFAULT NULL,
  p_pledged_amount numeric DEFAULT NULL,
  p_amount numeric DEFAULT 0,
  p_currency_code character(3) DEFAULT 'SLE',
  p_payment_method text DEFAULT 'cash',
  p_transaction_ref text DEFAULT NULL,
  p_financial_document_id uuid DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_entry_date timestamp with time zone DEFAULT now(),
  p_welfare_card_number text DEFAULT NULL
)
RETURNS public.welfare_passbook_entries
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor_id uuid;
  v_actor public.profiles;
  v_branch_id uuid := NULL;
  v_district_id uuid := NULL;
  v_member public.profiles;
  v_campaign public.welfare_campaigns;
  v_has_permission boolean := false;
  v_resolved_member_name text;
  v_resolved_member_branch_id uuid := NULL;
  v_result public.welfare_passbook_entries;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  v_actor_id := private.current_profile_id();
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'An active linked church profile is required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_actor FROM public.profiles WHERE id = v_actor_id;

  IF p_scope_type NOT IN ('church', 'district', 'branch') THEN
    RAISE EXCEPTION 'Invalid passbook entry scope.' USING ERRCODE = '22023';
  END IF;
  IF p_entry_source NOT IN ('member_contribution', 'branch_quota_remittance') THEN
    RAISE EXCEPTION 'Invalid entry source.' USING ERRCODE = '22023';
  END IF;
  IF p_category NOT IN ('welfare', 'monthly_dues', 'special_support', 'pledge') THEN
    RAISE EXCEPTION 'Invalid contribution category.' USING ERRCODE = '22023';
  END IF;
  IF COALESCE(p_amount, 0) < 0 OR (p_amount = 0 AND COALESCE(p_pledged_amount, 0) <= 0) THEN
    RAISE EXCEPTION 'Entry amount or pledge commitment must be positive.' USING ERRCODE = '22023';
  END IF;

  IF p_scope_type = 'branch' THEN
    SELECT b.id, b.district_id INTO v_branch_id, v_district_id
    FROM public.church_branches b
    WHERE b.id = p_scope_id AND b.status = 'active';
    IF NOT FOUND THEN RAISE EXCEPTION 'Branch not found.' USING ERRCODE = '23503'; END IF;
  ELSIF p_scope_type = 'district' THEN
    SELECT d.id INTO v_district_id
    FROM public.districts d
    WHERE d.id = p_scope_id AND d.status = 'active';
    IF NOT FOUND THEN RAISE EXCEPTION 'District not found.' USING ERRCODE = '23503'; END IF;
  END IF;

  v_has_permission := private.has_welfare_scope_permission(p_scope_type, p_scope_id, true);

  -- Also allow a tasked sibling branch's welfare/finance manager to record their own branch's quota remittance or member contributions for that quota!
  IF NOT v_has_permission AND p_campaign_id IS NOT NULL AND p_quota_branch_id IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.welfare_campaign_branch_quotas q
      WHERE q.campaign_id = p_campaign_id AND q.branch_id = p_quota_branch_id
    ) AND private.has_welfare_scope_permission('branch', p_quota_branch_id, true) THEN
      v_has_permission := true;
    END IF;
  END IF;

  IF NOT v_has_permission THEN
    RAISE EXCEPTION 'You do not have permission to record welfare passbook entries in this scope.' USING ERRCODE = '42501';
  END IF;

  IF p_campaign_id IS NOT NULL THEN
    SELECT * INTO v_campaign FROM public.welfare_campaigns WHERE id = p_campaign_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Linked welfare campaign was not found.' USING ERRCODE = '23503'; END IF;
  END IF;

  IF p_member_id IS NOT NULL THEN
    SELECT * INTO v_member FROM public.profiles WHERE id = p_member_id AND record_status = 'active';
    IF NOT FOUND THEN RAISE EXCEPTION 'Selected member is unavailable.' USING ERRCODE = '23503'; END IF;
    v_resolved_member_name := COALESCE(NULLIF(pg_catalog.btrim(p_member_name), ''), pg_catalog.btrim(v_member.first_name || ' ' || v_member.last_name));
    v_resolved_member_branch_id := v_member.branch_id;
  ELSE
    v_resolved_member_name := pg_catalog.btrim(p_member_name);
    v_resolved_member_branch_id := p_quota_branch_id;
  END IF;

  IF NULLIF(v_resolved_member_name, '') IS NULL THEN
    RAISE EXCEPTION 'Member or remitting branch name is required.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.welfare_passbook_entries (
    scope_type, branch_id, district_id, campaign_id, quota_branch_id,
    member_id, member_name, member_branch_id, welfare_card_number,
    entry_source, category, welfare_reason, special_support_purpose,
    period_month_year, pledged_amount, amount, currency_code,
    payment_method, transaction_ref, financial_document_id,
    recorded_by_profile_id, recorded_by_name, notes, entry_date
  ) VALUES (
    p_scope_type, v_branch_id, v_district_id, p_campaign_id, p_quota_branch_id,
    p_member_id, v_resolved_member_name, v_resolved_member_branch_id, NULLIF(pg_catalog.btrim(p_welfare_card_number), ''),
    p_entry_source, p_category, NULLIF(pg_catalog.btrim(p_welfare_reason), ''), NULLIF(pg_catalog.btrim(p_special_support_purpose), ''),
    NULLIF(pg_catalog.btrim(p_period_month_year), ''), p_pledged_amount, p_amount, p_currency_code,
    p_payment_method, NULLIF(pg_catalog.btrim(p_transaction_ref), ''), p_financial_document_id,
    v_actor_id, pg_catalog.btrim(COALESCE(v_actor.first_name || ' ' || v_actor.last_name, 'Welfare Officer')),
    NULLIF(pg_catalog.btrim(p_notes), ''), COALESCE(p_entry_date, now())
  ) RETURNING * INTO v_result;

  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.manage_general_welfare_campaign(
  p_action text,
  p_campaign_id uuid DEFAULT NULL,
  p_scope_type text DEFAULT 'branch',
  p_scope_id uuid DEFAULT NULL,
  p_campaign_kind text DEFAULT 'welfare_drive',
  p_welfare_reason text DEFAULT NULL,
  p_campaign_name text DEFAULT NULL,
  p_beneficiary_member_id uuid DEFAULT NULL,
  p_beneficiary text DEFAULT NULL,
  p_purpose text DEFAULT NULL,
  p_target_amount numeric DEFAULT 0,
  p_expected_contribution numeric DEFAULT 0,
  p_currency_code character(3) DEFAULT 'SLE',
  p_deadline date DEFAULT NULL,
  p_status text DEFAULT 'active',
  p_task_target_scope text DEFAULT 'origin_scope_members',
  p_branch_quotas jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE sql
SET search_path TO ''
AS $function$
  SELECT private.manage_general_welfare_campaign(
    p_action, p_campaign_id, p_scope_type, p_scope_id, p_campaign_kind,
    p_welfare_reason, p_campaign_name, p_beneficiary_member_id, p_beneficiary,
    p_purpose, p_target_amount, p_expected_contribution, p_currency_code,
    p_deadline, p_status, p_task_target_scope, p_branch_quotas
  );
$function$;

CREATE OR REPLACE FUNCTION public.record_welfare_passbook_entry(
  p_scope_type text,
  p_scope_id uuid DEFAULT NULL,
  p_campaign_id uuid DEFAULT NULL,
  p_quota_branch_id uuid DEFAULT NULL,
  p_member_id uuid DEFAULT NULL,
  p_member_name text DEFAULT NULL,
  p_entry_source text DEFAULT 'member_contribution',
  p_category text DEFAULT 'welfare',
  p_welfare_reason text DEFAULT NULL,
  p_special_support_purpose text DEFAULT NULL,
  p_period_month_year text DEFAULT NULL,
  p_pledged_amount numeric DEFAULT NULL,
  p_amount numeric DEFAULT 0,
  p_currency_code character(3) DEFAULT 'SLE',
  p_payment_method text DEFAULT 'cash',
  p_transaction_ref text DEFAULT NULL,
  p_financial_document_id uuid DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_entry_date timestamp with time zone DEFAULT now(),
  p_welfare_card_number text DEFAULT NULL
)
RETURNS public.welfare_passbook_entries
LANGUAGE sql
SET search_path TO ''
AS $function$
  SELECT private.record_welfare_passbook_entry(
    p_scope_type, p_scope_id, p_campaign_id, p_quota_branch_id, p_member_id,
    p_member_name, p_entry_source, p_category, p_welfare_reason, p_special_support_purpose,
    p_period_month_year, p_pledged_amount, p_amount, p_currency_code, p_payment_method,
    p_transaction_ref, p_financial_document_id, p_notes, p_entry_date, p_welfare_card_number
  );
$function$;

-- RLS Policies
ALTER TABLE public.welfare_campaign_branch_quotas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.welfare_passbook_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS welfare_campaigns_authenticated_read ON public.welfare_campaigns;
CREATE POLICY welfare_campaigns_authenticated_read
ON public.welfare_campaigns
FOR SELECT
TO authenticated
USING (
  private.has_welfare_scope_permission(
    scope_type,
    CASE scope_type
      WHEN 'branch' THEN branch_id
      WHEN 'district' THEN district_id
      ELSE NULL
    END,
    false
  )
  OR (
    status IN ('active', 'completed')
    AND (
      (scope_type = 'church' AND private.current_profile_id() IS NOT NULL)
      OR (
        scope_type = 'district'
        AND EXISTS (
          SELECT 1
          FROM public.profiles mp
          JOIN public.church_branches mb ON mb.id = mp.branch_id
          WHERE mp.id = private.current_profile_id()
            AND mb.district_id = welfare_campaigns.district_id
        )
      )
      OR (
        scope_type = 'branch'
        AND (
          EXISTS (
            SELECT 1 FROM public.profiles mp
            WHERE mp.id = private.current_profile_id()
              AND mp.branch_id = welfare_campaigns.branch_id
          )
          OR private.can_access_branch(branch_id)
        )
      )
      OR EXISTS (
        SELECT 1
        FROM public.welfare_campaign_branch_quotas q
        WHERE q.campaign_id = welfare_campaigns.id
          AND (
            private.has_welfare_scope_permission('branch', q.branch_id, false)
            OR EXISTS (
              SELECT 1 FROM public.profiles mp
              WHERE mp.id = private.current_profile_id()
                AND mp.branch_id = q.branch_id
            )
          )
      )
    )
  )
);

DROP POLICY IF EXISTS welfare_campaign_branch_quotas_read ON public.welfare_campaign_branch_quotas;
CREATE POLICY welfare_campaign_branch_quotas_read
ON public.welfare_campaign_branch_quotas
FOR SELECT
TO authenticated
USING (
  private.has_welfare_scope_permission('branch', branch_id, false)
  OR EXISTS (
    SELECT 1 FROM public.profiles mp
    WHERE mp.id = private.current_profile_id()
      AND mp.branch_id = welfare_campaign_branch_quotas.branch_id
  )
  OR EXISTS (
    SELECT 1 FROM public.welfare_campaigns wc
    WHERE wc.id = welfare_campaign_branch_quotas.campaign_id
      AND private.has_welfare_scope_permission(
        wc.scope_type,
        CASE wc.scope_type
          WHEN 'branch' THEN wc.branch_id
          WHEN 'district' THEN wc.district_id
          ELSE NULL
        END,
        false
      )
  )
);

DROP POLICY IF EXISTS welfare_passbook_entries_read ON public.welfare_passbook_entries;
CREATE POLICY welfare_passbook_entries_read
ON public.welfare_passbook_entries
FOR SELECT
TO authenticated
USING (
  member_id = private.current_profile_id()
  OR private.has_welfare_scope_permission(
    scope_type,
    CASE scope_type
      WHEN 'branch' THEN branch_id
      WHEN 'district' THEN district_id
      ELSE NULL
    END,
    false
  )
  OR (
    quota_branch_id IS NOT NULL
    AND private.has_welfare_scope_permission('branch', quota_branch_id, false)
  )
);

-- Function privilege hardening
REVOKE ALL ON FUNCTION private.has_welfare_scope_permission(text, uuid, boolean) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION private.has_welfare_scope_permission(text, uuid, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.get_my_welfare_scopes() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_welfare_scopes() TO authenticated;

REVOKE ALL ON FUNCTION private.manage_general_welfare_campaign(text, uuid, text, uuid, text, text, text, uuid, text, text, numeric, numeric, character, date, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.manage_general_welfare_campaign(text, uuid, text, uuid, text, text, text, uuid, text, text, numeric, numeric, character, date, text, text, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.manage_general_welfare_campaign(text, uuid, text, uuid, text, text, text, uuid, text, text, numeric, numeric, character, date, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manage_general_welfare_campaign(text, uuid, text, uuid, text, text, text, uuid, text, text, numeric, numeric, character, date, text, text, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION private.record_welfare_passbook_entry(text, uuid, uuid, uuid, uuid, text, text, text, text, text, text, numeric, numeric, character, text, text, uuid, text, timestamp with time zone, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.record_welfare_passbook_entry(text, uuid, uuid, uuid, uuid, text, text, text, text, text, text, numeric, numeric, character, text, text, uuid, text, timestamp with time zone, text) TO authenticated;

REVOKE ALL ON FUNCTION public.record_welfare_passbook_entry(text, uuid, uuid, uuid, uuid, text, text, text, text, text, text, numeric, numeric, character, text, text, uuid, text, timestamp with time zone, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_welfare_passbook_entry(text, uuid, uuid, uuid, uuid, text, text, text, text, text, text, numeric, numeric, character, text, text, uuid, text, timestamp with time zone, text) TO authenticated;

COMMIT;
