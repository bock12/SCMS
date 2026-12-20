-- CORE-WEL-001: Migrate department/ministry welfare campaigns and member passbook
-- contributions onto protected, canonical-ID-based, audited database APIs.
--
-- Extends existing canonical tables public.welfare_campaigns and
-- public.welfare_passbook_entries with nullable ministry_id and scope_type = 'ministry'
-- so general church/district/branch welfare stays cleanly isolated while reusing
-- the existing passbook ledger foundation.

BEGIN;

-- 1. Extend canonical welfare tables with optional ministry scope.
ALTER TABLE public.welfare_campaigns
  ADD COLUMN IF NOT EXISTS ministry_id uuid REFERENCES public.ministries(id) ON DELETE RESTRICT;

ALTER TABLE public.welfare_passbook_entries
  ADD COLUMN IF NOT EXISTS ministry_id uuid REFERENCES public.ministries(id) ON DELETE RESTRICT;

-- Replace scope_type CHECK constraints safely (handles auto-named inline constraint on passbook entries).
DO $welfare_scope_constraints$
DECLARE
  v_conname text;
BEGIN
  FOR v_conname IN
    SELECT c.conname
    FROM pg_constraint c
    WHERE c.conrelid = 'public.welfare_campaigns'::regclass
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) LIKE '%scope_type%'
      AND c.conname <> 'welfare_campaigns_ministry_scope_check'
  LOOP
    EXECUTE pg_catalog.format('ALTER TABLE public.welfare_campaigns DROP CONSTRAINT %I', v_conname);
  END LOOP;

  ALTER TABLE public.welfare_campaigns
    ADD CONSTRAINT welfare_campaigns_scope_type_check
    CHECK (scope_type IN ('church', 'district', 'branch', 'ministry'));

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.welfare_campaigns'::regclass
      AND conname = 'welfare_campaigns_ministry_scope_check'
  ) THEN
    ALTER TABLE public.welfare_campaigns
      ADD CONSTRAINT welfare_campaigns_ministry_scope_check
      CHECK (
        (scope_type = 'ministry' AND ministry_id IS NOT NULL)
        OR (scope_type <> 'ministry' AND ministry_id IS NULL)
      );
  END IF;

  FOR v_conname IN
    SELECT c.conname
    FROM pg_constraint c
    WHERE c.conrelid = 'public.welfare_passbook_entries'::regclass
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) LIKE '%scope_type%'
      AND c.conname <> 'welfare_passbook_entries_ministry_scope_check'
  LOOP
    EXECUTE pg_catalog.format('ALTER TABLE public.welfare_passbook_entries DROP CONSTRAINT %I', v_conname);
  END LOOP;

  ALTER TABLE public.welfare_passbook_entries
    ADD CONSTRAINT welfare_passbook_entries_scope_type_check
    CHECK (scope_type IN ('church', 'district', 'branch', 'ministry'));

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.welfare_passbook_entries'::regclass
      AND conname = 'welfare_passbook_entries_ministry_scope_check'
  ) THEN
    ALTER TABLE public.welfare_passbook_entries
      ADD CONSTRAINT welfare_passbook_entries_ministry_scope_check
      CHECK (
        (scope_type = 'ministry' AND ministry_id IS NOT NULL)
        OR (scope_type <> 'ministry' AND ministry_id IS NULL)
      );
  END IF;
END
$welfare_scope_constraints$;

CREATE INDEX IF NOT EXISTS welfare_campaigns_ministry_scope_idx
  ON public.welfare_campaigns (ministry_id, status, created_at DESC)
  WHERE scope_type = 'ministry';

CREATE INDEX IF NOT EXISTS welfare_passbook_entries_ministry_scope_idx
  ON public.welfare_passbook_entries (ministry_id, member_id, entry_date DESC)
  WHERE scope_type = 'ministry';

-- 2. Enforce strict least-privilege table grants (no direct client DML).
REVOKE ALL ON TABLE public.welfare_campaigns FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.welfare_campaigns TO authenticated;

REVOKE ALL ON TABLE public.welfare_campaign_branch_quotas FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.welfare_campaign_branch_quotas TO authenticated;

REVOKE ALL ON TABLE public.welfare_passbook_entries FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.welfare_passbook_entries TO authenticated;

-- 3. Authorization helper for ministry/department welfare scopes.
CREATE OR REPLACE FUNCTION private.has_ministry_welfare_permission(
  p_ministry_id uuid,
  p_require_write boolean DEFAULT true
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor_id uuid;
  v_ministry public.ministries;
  v_allowed boolean := false;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR p_ministry_id IS NULL THEN
    RETURN false;
  END IF;

  v_actor_id := private.current_profile_id();
  IF v_actor_id IS NULL THEN
    RETURN false;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = v_actor_id
      AND p.record_status = 'active'
      AND p.portal_access_status = 'active'
  ) THEN
    RETURN false;
  END IF;

  SELECT *
  INTO v_ministry
  FROM public.ministries m
  WHERE m.id = p_ministry_id
    AND m.status = 'active';

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF private.is_super_admin() THEN
    RETURN true;
  END IF;

  v_allowed := (
    v_ministry.leader_id = v_actor_id
    OR private.has_permission('manage_welfare', v_ministry.branch_id)
    OR private.has_permission('manage_ministries', v_ministry.branch_id)
    OR private.has_permission('manage_finances', v_ministry.branch_id)
  );

  IF NOT p_require_write THEN
    v_allowed := v_allowed OR private.has_permission('view_finances', v_ministry.branch_id);
  END IF;

  RETURN v_allowed;
END;
$function$;

REVOKE ALL ON FUNCTION private.has_ministry_welfare_permission(uuid, boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.has_ministry_welfare_permission(uuid, boolean)
  TO authenticated;

-- SECURITY DEFINER lookup breaks mutual RLS recursion between welfare_campaigns
-- and welfare_campaign_branch_quotas policies.
CREATE OR REPLACE FUNCTION private.has_welfare_campaign_scope_permission(
  p_campaign_id uuid,
  p_require_write boolean DEFAULT false
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_campaign public.welfare_campaigns;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR p_campaign_id IS NULL THEN
    RETURN false;
  END IF;

  IF private.current_profile_id() IS NULL THEN
    RETURN false;
  END IF;

  SELECT *
  INTO v_campaign
  FROM public.welfare_campaigns wc
  WHERE wc.id = p_campaign_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_campaign.scope_type = 'ministry' THEN
    RETURN private.has_ministry_welfare_permission(v_campaign.ministry_id, p_require_write);
  END IF;

  RETURN private.has_welfare_scope_permission(
    v_campaign.scope_type,
    CASE v_campaign.scope_type
      WHEN 'branch' THEN v_campaign.branch_id
      WHEN 'district' THEN v_campaign.district_id
      ELSE NULL
    END,
    p_require_write
  );
END;
$function$;

REVOKE ALL ON FUNCTION private.has_welfare_campaign_scope_permission(uuid, boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.has_welfare_campaign_scope_permission(uuid, boolean)
  TO authenticated;

-- 4. Update RLS policies to cover ministry welfare campaigns and member-private passbook entries.
DROP POLICY IF EXISTS welfare_campaigns_authenticated_read ON public.welfare_campaigns;
CREATE POLICY welfare_campaigns_authenticated_read
ON public.welfare_campaigns
FOR SELECT
TO authenticated
USING (
  CASE
    WHEN scope_type = 'ministry' THEN (
      private.has_ministry_welfare_permission(ministry_id, false)
      OR (
        status IN ('active', 'completed')
        AND ministry_id IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM public.ministry_members mm
          JOIN public.profiles mp ON mp.id = mm.member_id
          WHERE mm.ministry_id = welfare_campaigns.ministry_id
            AND mm.member_id = private.current_profile_id()
            AND mm.status <> 'inactive'
            AND mp.record_status = 'active'
            AND mp.portal_access_status = 'active'
        )
      )
    )
    ELSE (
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
    )
  END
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
  OR private.has_welfare_campaign_scope_permission(welfare_campaign_branch_quotas.campaign_id, false)
);

DROP POLICY IF EXISTS welfare_passbook_entries_read ON public.welfare_passbook_entries;
CREATE POLICY welfare_passbook_entries_read
ON public.welfare_passbook_entries
FOR SELECT
TO authenticated
USING (
  member_id = private.current_profile_id()
  OR (
    scope_type = 'ministry'
    AND private.has_ministry_welfare_permission(ministry_id, false)
  )
  OR (
    scope_type <> 'ministry'
    AND (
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
        quota_branch_id IS NOT NULL
        AND private.has_welfare_scope_permission('branch', quota_branch_id, false)
      )
    )
  )
);

-- 5. Protected RPC: Create or update a ministry/department welfare campaign drive.
CREATE OR REPLACE FUNCTION public.manage_department_welfare_campaign(
  p_action text,
  p_ministry_id uuid,
  p_campaign_id uuid DEFAULT NULL,
  p_beneficiary_member_id uuid DEFAULT NULL,
  p_welfare_reason text DEFAULT 'general_welfare',
  p_campaign_name text DEFAULT NULL,
  p_purpose text DEFAULT NULL,
  p_target_amount numeric DEFAULT 0,
  p_expected_contribution numeric DEFAULT 0,
  p_currency_code character(3) DEFAULT 'SLE',
  p_deadline date DEFAULT NULL,
  p_status text DEFAULT 'active'
)
RETURNS public.welfare_campaigns
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor_id uuid;
  v_ministry public.ministries;
  v_district_id uuid := NULL;
  v_beneficiary public.profiles;
  v_beneficiary_name text;
  v_existing public.welfare_campaigns;
  v_saved public.welfare_campaigns;
  v_action text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_action, '')));
  v_reason text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_welfare_reason, 'general_welfare')));
  v_status text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_status, 'active')));
  v_title text;
  v_purpose text;
  v_currency character(3);
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.' USING ERRCODE = '42501';
  END IF;

  v_actor_id := private.current_profile_id();
  IF v_actor_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = v_actor_id
      AND p.record_status = 'active'
      AND p.portal_access_status = 'active'
  ) THEN
    RAISE EXCEPTION 'An active linked church profile is required.' USING ERRCODE = '42501';
  END IF;

  IF v_action NOT IN ('create', 'update') THEN
    RAISE EXCEPTION 'Unsupported department welfare campaign operation.' USING ERRCODE = '22023';
  END IF;

  IF v_reason NOT IN (
    'marriage',
    'burial_bereavement',
    'sickness_medical',
    'naming_ceremony',
    'emergency_hardship',
    'general_welfare'
  ) THEN
    RAISE EXCEPTION 'Invalid welfare drive reason.' USING ERRCODE = '22023';
  END IF;

  IF v_action = 'create' THEN
    IF v_status NOT IN ('draft', 'active', 'completed', 'cancelled', 'archived') THEN
      RAISE EXCEPTION 'Invalid welfare campaign status.' USING ERRCODE = '22023';
    END IF;
    v_currency := pg_catalog.upper(pg_catalog.btrim(COALESCE(p_currency_code::text, 'SLE')))::character(3);
    IF NOT EXISTS (SELECT 1 FROM public.currencies c WHERE c.code = v_currency) THEN
      RAISE EXCEPTION 'Select a supported campaign currency.' USING ERRCODE = '22023';
    END IF;
    IF p_ministry_id IS NULL THEN
      RAISE EXCEPTION 'A ministry or department ID is required.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_ministry
    FROM public.ministries m
    WHERE m.id = p_ministry_id
      AND m.status = 'active';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The selected ministry or department is unavailable.' USING ERRCODE = '23503';
    END IF;

    IF NOT private.has_ministry_welfare_permission(v_ministry.id, true) THEN
      RAISE EXCEPTION 'You do not have permission to manage welfare drives for this department.'
        USING ERRCODE = '42501';
    END IF;

    IF p_beneficiary_member_id IS NULL THEN
      RAISE EXCEPTION 'A canonical beneficiary member profile is required.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_beneficiary
    FROM public.profiles p
    WHERE p.id = p_beneficiary_member_id
      AND p.record_status = 'active';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The selected beneficiary member profile is unavailable.' USING ERRCODE = '23503';
    END IF;

    IF v_ministry.branch_id IS NOT NULL
       AND v_beneficiary.branch_id IS DISTINCT FROM v_ministry.branch_id
       AND NOT EXISTS (
         SELECT 1 FROM public.ministry_members mm
         WHERE mm.ministry_id = v_ministry.id
           AND mm.member_id = v_beneficiary.id
           AND mm.status <> 'inactive'
       ) THEN
      RAISE EXCEPTION 'The beneficiary must belong to the department branch or active roster.'
        USING ERRCODE = '23514';
    END IF;

    v_title := NULLIF(pg_catalog.btrim(COALESCE(p_campaign_name, '')), '');
    IF v_title IS NULL OR pg_catalog.char_length(v_title) > 160 THEN
      RAISE EXCEPTION 'Campaign title must be between 1 and 160 characters.' USING ERRCODE = '22023';
    END IF;

    v_purpose := NULLIF(pg_catalog.btrim(COALESCE(p_purpose, '')), '');
    IF v_purpose IS NOT NULL AND pg_catalog.char_length(v_purpose) > 2000 THEN
      RAISE EXCEPTION 'Campaign description cannot exceed 2000 characters.' USING ERRCODE = '22023';
    END IF;

    IF COALESCE(p_target_amount, 0) <= 0 OR COALESCE(p_expected_contribution, 0) < 0 THEN
      RAISE EXCEPTION 'Campaign target must be positive and expected per-member amount cannot be negative.'
        USING ERRCODE = '22023';
    END IF;

    IF v_ministry.branch_id IS NOT NULL THEN
      SELECT b.district_id INTO v_district_id
      FROM public.church_branches b
      WHERE b.id = v_ministry.branch_id;
    END IF;

    v_beneficiary_name := pg_catalog.btrim(
      COALESCE(v_beneficiary.first_name, '') || ' ' || COALESCE(v_beneficiary.last_name, '')
    );

    INSERT INTO public.welfare_campaigns (
      scope_type,
      ministry_id,
      branch_id,
      district_id,
      campaign_kind,
      welfare_reason,
      campaign_name,
      beneficiary_member_id,
      beneficiary,
      purpose,
      target_amount,
      expected_contribution,
      currency_code,
      deadline,
      status,
      task_target_scope,
      created_by_profile_id
    ) VALUES (
      'ministry',
      v_ministry.id,
      v_ministry.branch_id,
      v_district_id,
      'welfare_drive',
      v_reason,
      v_title,
      v_beneficiary.id,
      v_beneficiary_name,
      v_purpose,
      p_target_amount,
      COALESCE(p_expected_contribution, 0),
      v_currency,
      p_deadline,
      v_status,
      'origin_scope_members',
      v_actor_id
    )
    RETURNING * INTO v_saved;

    INSERT INTO public.audit_logs (
      actor_profile_id,
      action,
      entity_type,
      entity_id,
      branch_id,
      details
    ) VALUES (
      v_actor_id,
      'department_welfare_campaign.created',
      'welfare_campaign',
      v_saved.id,
      v_saved.branch_id,
      pg_catalog.jsonb_build_object(
        'ministry_id', v_saved.ministry_id,
        'beneficiary_member_id', v_saved.beneficiary_member_id,
        'welfare_reason', v_saved.welfare_reason,
        'target_amount', v_saved.target_amount,
        'expected_contribution', v_saved.expected_contribution,
        'currency_code', v_saved.currency_code,
        'status', v_saved.status
      )
    );

    RETURN v_saved;
  END IF;

  -- Update existing ministry welfare campaign
  IF p_campaign_id IS NULL THEN
    RAISE EXCEPTION 'A welfare campaign ID is required.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_existing
  FROM public.welfare_campaigns wc
  WHERE wc.id = p_campaign_id
    AND wc.scope_type = 'ministry'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The department welfare campaign could not be found.' USING ERRCODE = 'P0002';
  END IF;

  IF NOT private.has_ministry_welfare_permission(v_existing.ministry_id, true) THEN
    RAISE EXCEPTION 'You do not have permission to update this department welfare drive.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_ministry
  FROM public.ministries m
  WHERE m.id = v_existing.ministry_id;

  IF p_target_amount IS NOT NULL AND p_target_amount < 0 THEN
    RAISE EXCEPTION 'Campaign target amount cannot be negative.' USING ERRCODE = '22023';
  END IF;
  IF p_expected_contribution IS NOT NULL AND p_expected_contribution < 0 THEN
    RAISE EXCEPTION 'Expected per-member contribution cannot be negative.' USING ERRCODE = '22023';
  END IF;

  v_title := COALESCE(NULLIF(pg_catalog.btrim(COALESCE(p_campaign_name, '')), ''), v_existing.campaign_name);
  IF pg_catalog.char_length(v_title) > 160 THEN
    RAISE EXCEPTION 'Campaign title cannot exceed 160 characters.' USING ERRCODE = '22023';
  END IF;

  IF p_purpose IS NOT NULL THEN
    v_purpose := NULLIF(pg_catalog.btrim(p_purpose), '');
    IF v_purpose IS NOT NULL AND pg_catalog.char_length(v_purpose) > 2000 THEN
      RAISE EXCEPTION 'Campaign description cannot exceed 2000 characters.' USING ERRCODE = '22023';
    END IF;
  ELSE
    v_purpose := v_existing.purpose;
  END IF;

  IF p_beneficiary_member_id IS NOT NULL THEN
    SELECT * INTO v_beneficiary
    FROM public.profiles p
    WHERE p.id = p_beneficiary_member_id
      AND p.record_status = 'active';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The selected beneficiary member profile is unavailable.' USING ERRCODE = '23503';
    END IF;
    v_beneficiary_name := pg_catalog.btrim(
      COALESCE(v_beneficiary.first_name, '') || ' ' || COALESCE(v_beneficiary.last_name, '')
    );
  ELSE
    v_beneficiary.id := v_existing.beneficiary_member_id;
    v_beneficiary_name := v_existing.beneficiary;
  END IF;

  IF p_status IS NOT NULL THEN
    IF v_status NOT IN ('draft', 'active', 'completed', 'cancelled', 'archived') THEN
      RAISE EXCEPTION 'Invalid welfare campaign status.' USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.welfare_campaigns
  SET campaign_name = v_title,
      welfare_reason = COALESCE(NULLIF(v_reason, ''), welfare_reason),
      beneficiary_member_id = v_beneficiary.id,
      beneficiary = v_beneficiary_name,
      purpose = v_purpose,
      target_amount = COALESCE(p_target_amount, target_amount),
      expected_contribution = COALESCE(p_expected_contribution, expected_contribution),
      deadline = COALESCE(p_deadline, deadline),
      status = CASE WHEN p_status IS NULL THEN status ELSE v_status END,
      updated_at = now()
  WHERE id = v_existing.id
  RETURNING * INTO v_saved;

  INSERT INTO public.audit_logs (
    actor_profile_id,
    action,
    entity_type,
    entity_id,
    branch_id,
    details
  ) VALUES (
    v_actor_id,
    'department_welfare_campaign.updated',
    'welfare_campaign',
    v_saved.id,
    v_saved.branch_id,
    pg_catalog.jsonb_build_object(
      'ministry_id', v_saved.ministry_id,
      'previous_status', v_existing.status,
      'status', v_saved.status,
      'target_amount', v_saved.target_amount,
      'expected_contribution', v_saved.expected_contribution
    )
  );

  RETURN v_saved;
END;
$function$;

-- 6. Protected RPC: Record a canonical-member department welfare contribution / dues / pledge entry.
CREATE OR REPLACE FUNCTION public.record_department_welfare_contribution(
  p_ministry_id uuid,
  p_member_id uuid,
  p_category text DEFAULT 'welfare',
  p_amount numeric DEFAULT 0,
  p_currency_code character(3) DEFAULT 'SLE',
  p_payment_method text DEFAULT 'cash',
  p_campaign_id uuid DEFAULT NULL,
  p_welfare_reason text DEFAULT NULL,
  p_special_support_purpose text DEFAULT NULL,
  p_period_month_year text DEFAULT NULL,
  p_pledged_amount numeric DEFAULT NULL,
  p_transaction_ref text DEFAULT NULL,
  p_financial_document_id uuid DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_entry_date timestamp with time zone DEFAULT now(),
  p_welfare_card_number text DEFAULT NULL
)
RETURNS public.welfare_passbook_entries
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor_id uuid;
  v_actor public.profiles;
  v_ministry public.ministries;
  v_district_id uuid := NULL;
  v_member public.profiles;
  v_campaign public.welfare_campaigns;
  v_document public.financial_documents;
  v_result public.welfare_passbook_entries;
  v_category text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_category, 'welfare')));
  v_method text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_payment_method, 'cash')));
  v_reason text := NULLIF(pg_catalog.lower(pg_catalog.btrim(COALESCE(p_welfare_reason, ''))), '');
  v_period text := NULLIF(pg_catalog.btrim(COALESCE(p_period_month_year, '')), '');
  v_purpose text := NULLIF(pg_catalog.btrim(COALESCE(p_special_support_purpose, '')), '');
  v_notes text := NULLIF(pg_catalog.btrim(COALESCE(p_notes, '')), '');
  v_ref text := NULLIF(pg_catalog.btrim(COALESCE(p_transaction_ref, '')), '');
  v_card_no text := NULLIF(pg_catalog.btrim(COALESCE(p_welfare_card_number, '')), '');
  v_currency character(3);
  v_member_name text;
  v_actor_name text;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.' USING ERRCODE = '42501';
  END IF;

  v_actor_id := private.current_profile_id();
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'An active linked church profile is required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_actor
  FROM public.profiles p
  WHERE p.id = v_actor_id
    AND p.record_status = 'active'
    AND p.portal_access_status = 'active';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'An active linked church profile is required.' USING ERRCODE = '42501';
  END IF;

  IF p_ministry_id IS NULL THEN
    RAISE EXCEPTION 'A ministry or department ID is required.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_ministry
  FROM public.ministries m
  WHERE m.id = p_ministry_id
    AND m.status = 'active';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The selected ministry or department is unavailable.' USING ERRCODE = '23503';
  END IF;

  IF NOT private.has_ministry_welfare_permission(v_ministry.id, true) THEN
    RAISE EXCEPTION 'You do not have permission to record welfare contributions for this department.'
      USING ERRCODE = '42501';
  END IF;

  IF p_member_id IS NULL THEN
    RAISE EXCEPTION 'A canonical member profile ID is required.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_member
  FROM public.profiles p
  WHERE p.id = p_member_id
    AND p.record_status = 'active';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The selected member profile is unavailable.' USING ERRCODE = '23503';
  END IF;

  IF v_ministry.branch_id IS NOT NULL
     AND v_member.branch_id IS DISTINCT FROM v_ministry.branch_id
     AND NOT EXISTS (
       SELECT 1 FROM public.ministry_members mm
       WHERE mm.ministry_id = v_ministry.id
         AND mm.member_id = v_member.id
         AND mm.status <> 'inactive'
     ) THEN
    RAISE EXCEPTION 'The contributing member must belong to the department branch or active roster.'
      USING ERRCODE = '23514';
  END IF;

  IF v_category NOT IN ('welfare', 'monthly_dues', 'special_support', 'pledge') THEN
    RAISE EXCEPTION 'Invalid contribution category.' USING ERRCODE = '22023';
  END IF;

  IF v_method NOT IN ('cash', 'mobile_money', 'bank_transfer', 'card') THEN
    RAISE EXCEPTION 'Invalid payment method.' USING ERRCODE = '22023';
  END IF;

  IF v_reason IS NOT NULL AND v_reason NOT IN (
    'marriage',
    'burial_bereavement',
    'sickness_medical',
    'naming_ceremony',
    'emergency_hardship',
    'general_welfare'
  ) THEN
    RAISE EXCEPTION 'Invalid welfare reason.' USING ERRCODE = '22023';
  END IF;

  IF v_period IS NOT NULL AND v_period !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN
    RAISE EXCEPTION 'Billing period must use YYYY-MM format.' USING ERRCODE = '22023';
  END IF;

  IF COALESCE(p_amount, 0) < 0 OR (COALESCE(p_amount, 0) = 0 AND NOT (v_category = 'pledge' AND COALESCE(p_pledged_amount, 0) > 0)) THEN
    RAISE EXCEPTION 'Contribution amount must be positive.' USING ERRCODE = '22023';
  END IF;

  IF p_pledged_amount IS NOT NULL AND p_pledged_amount < 0 THEN
    RAISE EXCEPTION 'Pledged amount cannot be negative.' USING ERRCODE = '22023';
  END IF;

  IF v_notes IS NOT NULL AND pg_catalog.char_length(v_notes) > 2000 THEN
    RAISE EXCEPTION 'Notes cannot exceed 2000 characters.' USING ERRCODE = '22023';
  END IF;

  IF v_purpose IS NOT NULL AND pg_catalog.char_length(v_purpose) > 240 THEN
    RAISE EXCEPTION 'Special support purpose cannot exceed 240 characters.' USING ERRCODE = '22023';
  END IF;

  v_currency := pg_catalog.upper(pg_catalog.btrim(COALESCE(p_currency_code::text, 'SLE')))::character(3);
  IF NOT EXISTS (SELECT 1 FROM public.currencies c WHERE c.code = v_currency) THEN
    RAISE EXCEPTION 'Select a supported contribution currency.' USING ERRCODE = '22023';
  END IF;

  IF p_campaign_id IS NOT NULL THEN
    SELECT * INTO v_campaign
    FROM public.welfare_campaigns wc
    WHERE wc.id = p_campaign_id
      AND wc.scope_type = 'ministry'
      AND wc.ministry_id = v_ministry.id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Linked welfare drive was not found in this department.' USING ERRCODE = '23503';
    END IF;
    IF v_campaign.status NOT IN ('active', 'completed') THEN
      RAISE EXCEPTION 'Contributions can only be recorded against active or completed drives.'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF p_financial_document_id IS NOT NULL THEN
    SELECT * INTO v_document
    FROM public.financial_documents fd
    WHERE fd.id = p_financial_document_id
    FOR KEY SHARE;
    IF NOT FOUND OR v_document.status <> 'posted' OR v_document.document_type NOT IN ('receipt', 'adjustment') THEN
      RAISE EXCEPTION 'A posted receipt or adjustment document is required when linking finance records.'
        USING ERRCODE = '23514';
    END IF;
    IF v_document.currency_code <> v_currency THEN
      RAISE EXCEPTION 'Contribution currency must match the linked financial document currency.'
        USING ERRCODE = '23514';
    END IF;
    IF v_ministry.branch_id IS NOT NULL AND v_document.branch_id IS DISTINCT FROM v_ministry.branch_id THEN
      RAISE EXCEPTION 'Linked financial document branch must match the department branch.'
        USING ERRCODE = '23514';
    END IF;
    IF v_document.profile_id IS NOT NULL AND v_document.profile_id IS DISTINCT FROM v_member.id THEN
      RAISE EXCEPTION 'Linked financial document must belong to the same contributing member.'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF v_ministry.branch_id IS NOT NULL THEN
    SELECT b.district_id INTO v_district_id
    FROM public.church_branches b
    WHERE b.id = v_ministry.branch_id;
  END IF;

  v_member_name := pg_catalog.btrim(
    COALESCE(v_member.first_name, '') || ' ' || COALESCE(v_member.last_name, '')
  );
  v_actor_name := NULLIF(
    pg_catalog.btrim(COALESCE(v_actor.first_name, '') || ' ' || COALESCE(v_actor.last_name, '')),
    ''
  );

  INSERT INTO public.welfare_passbook_entries (
    scope_type,
    ministry_id,
    branch_id,
    district_id,
    campaign_id,
    member_id,
    member_name,
    member_branch_id,
    welfare_card_number,
    entry_source,
    category,
    welfare_reason,
    special_support_purpose,
    period_month_year,
    pledged_amount,
    amount,
    currency_code,
    payment_method,
    transaction_ref,
    financial_document_id,
    recorded_by_profile_id,
    recorded_by_name,
    notes,
    entry_date
  ) VALUES (
    'ministry',
    v_ministry.id,
    v_ministry.branch_id,
    v_district_id,
    p_campaign_id,
    v_member.id,
    v_member_name,
    v_member.branch_id,
    v_card_no,
    'member_contribution',
    v_category,
    COALESCE(v_reason, CASE WHEN p_campaign_id IS NOT NULL THEN v_campaign.welfare_reason ELSE NULL END),
    v_purpose,
    v_period,
    p_pledged_amount,
    p_amount,
    v_currency,
    v_method,
    v_ref,
    p_financial_document_id,
    v_actor_id,
    COALESCE(v_actor_name, 'Welfare Officer'),
    v_notes,
    COALESCE(p_entry_date, now())
  )
  RETURNING * INTO v_result;

  INSERT INTO public.audit_logs (
    actor_profile_id,
    action,
    entity_type,
    entity_id,
    branch_id,
    details
  ) VALUES (
    v_actor_id,
    'department_welfare_contribution.recorded',
    'welfare_passbook_entry',
    v_result.id,
    v_result.branch_id,
    pg_catalog.jsonb_build_object(
      'ministry_id', v_result.ministry_id,
      'member_id', v_result.member_id,
      'campaign_id', v_result.campaign_id,
      'category', v_result.category,
      'amount', v_result.amount,
      'currency_code', v_result.currency_code,
      'payment_method', v_result.payment_method,
      'financial_document_id', v_result.financial_document_id
    )
  );

  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.manage_department_welfare_campaign(text, uuid, uuid, uuid, text, text, text, numeric, numeric, character, date, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.manage_department_welfare_campaign(text, uuid, uuid, uuid, text, text, text, numeric, numeric, character, date, text)
  TO authenticated;

REVOKE ALL ON FUNCTION public.record_department_welfare_contribution(uuid, uuid, text, numeric, character, text, uuid, text, text, text, numeric, text, uuid, text, timestamp with time zone, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_department_welfare_contribution(uuid, uuid, text, numeric, character, text, uuid, text, text, text, numeric, text, uuid, text, timestamp with time zone, text)
  TO authenticated;

COMMIT;
