-- WEB-CMS-004 (WEB-PRIV-01, WEB-PRIV-02, WEB-PRIV-03, WEB-ABUSE-01):
-- 1. Enforce pastoral-confidential separation on prayer and pastoral_care contact enquiries,
--    including pastoral steward permission gating and assignee role eligibility checks.
-- 2. Complete church news consent verification, hashed unsubscribe token generation, and
--    non-enumerating unsubscribe lifecycle.
-- 3. Make public giving recognition opt-in (false by default).
-- 4. Add database-enforced rate limiting, cooldowns, and idempotency keys across public RPCs.

BEGIN;

-- ============================================================================
-- 1. Private rate-limiting & idempotency infrastructure (locked down)
-- ============================================================================

CREATE TABLE IF NOT EXISTS private.public_rate_limit_buckets (
  bucket_key text PRIMARY KEY,
  action_name text NOT NULL,
  request_count integer NOT NULL DEFAULT 1 CHECK (request_count >= 0),
  window_started_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_private_public_rate_limits_updated
  ON private.public_rate_limit_buckets (updated_at);

ALTER TABLE private.public_rate_limit_buckets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.public_rate_limit_buckets FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS private.public_idempotency_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action_name text NOT NULL,
  key_hash text NOT NULL,
  payload_hash text NOT NULL,
  response_json jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  UNIQUE (action_name, key_hash)
);

CREATE INDEX IF NOT EXISTS idx_private_public_idempotency_expires
  ON private.public_idempotency_keys (expires_at);

ALTER TABLE private.public_idempotency_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.public_idempotency_keys FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.public_request_source_key(
  p_client_fingerprint text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_headers_raw text;
  v_headers jsonb := '{}'::jsonb;
  v_forwarded text;
  v_ip text;
  v_uid uuid;
  v_fingerprint text := nullif(pg_catalog.btrim(coalesce(p_client_fingerprint, '')), '');
  v_raw_identity text;
BEGIN
  v_headers_raw := nullif(pg_catalog.current_setting('request.headers', true), '');
  IF v_headers_raw IS NOT NULL THEN
    BEGIN
      v_headers := v_headers_raw::jsonb;
    EXCEPTION WHEN OTHERS THEN
      v_headers := '{}'::jsonb;
    END;
  END IF;

  v_forwarded := nullif(pg_catalog.btrim(coalesce(v_headers->>'x-forwarded-for', '')), '');
  v_ip := coalesce(
    nullif(pg_catalog.btrim(pg_catalog.split_part(coalesce(v_forwarded, ''), ',', 1)), ''),
    nullif(pg_catalog.btrim(coalesce(v_headers->>'cf-connecting-ip', '')), ''),
    nullif(pg_catalog.btrim(coalesce(v_headers->>'x-real-ip', '')), '')
  );

  v_uid := (SELECT auth.uid());

  v_raw_identity := coalesce(
    CASE WHEN v_ip IS NOT NULL THEN 'ip:' || v_ip END,
    CASE WHEN v_uid IS NOT NULL THEN 'uid:' || v_uid::text END,
    CASE WHEN v_fingerprint IS NOT NULL THEN 'fp:' || pg_catalog.left(v_fingerprint, 128) END,
    'anon-direct'
  );

  RETURN pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_raw_identity, 'UTF8')), 'hex');
END;
$$;

REVOKE ALL ON FUNCTION private.public_request_source_key(text) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.enforce_public_rate_limit(
  p_action text,
  p_subject text,
  p_max_count integer,
  p_window interval
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := now();
  v_subject_hash text := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(coalesce(p_action, '') || ':' || coalesce(p_subject, ''), 'UTF8')),
    'hex'
  );
  v_bucket_key text := coalesce(p_action, 'public') || ':' || v_subject_hash;
  v_count integer := 0;
BEGIN
  IF p_max_count IS NULL OR p_max_count <= 0 OR p_window IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO private.public_rate_limit_buckets (
    bucket_key,
    action_name,
    request_count,
    window_started_at,
    updated_at
  ) VALUES (
    v_bucket_key,
    p_action,
    1,
    v_now,
    v_now
  )
  ON CONFLICT (bucket_key) DO UPDATE SET
    request_count = CASE
      WHEN private.public_rate_limit_buckets.window_started_at + p_window <= v_now THEN 1
      ELSE private.public_rate_limit_buckets.request_count + 1
    END,
    window_started_at = CASE
      WHEN private.public_rate_limit_buckets.window_started_at + p_window <= v_now THEN v_now
      ELSE private.public_rate_limit_buckets.window_started_at
    END,
    updated_at = v_now
  RETURNING request_count INTO v_count;

  IF v_count > p_max_count THEN
    RAISE EXCEPTION 'Too many requests. Please wait a few minutes and try again.'
      USING ERRCODE = 'P0001';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION private.enforce_public_rate_limit(text, text, integer, interval) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.try_public_cooldown_gate(
  p_action text,
  p_subject text,
  p_cooldown interval
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := now();
  v_subject_hash text := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(coalesce(p_action, '') || ':' || coalesce(p_subject, ''), 'UTF8')),
    'hex'
  );
  v_bucket_key text := coalesce(p_action, 'cooldown') || ':' || v_subject_hash;
  v_existing private.public_rate_limit_buckets;
BEGIN
  SELECT * INTO v_existing
  FROM private.public_rate_limit_buckets b
  WHERE b.bucket_key = v_bucket_key
  FOR UPDATE;

  IF FOUND AND (v_existing.window_started_at + p_cooldown) > v_now THEN
    RETURN false;
  END IF;

  INSERT INTO private.public_rate_limit_buckets (
    bucket_key,
    action_name,
    request_count,
    window_started_at,
    updated_at
  ) VALUES (
    v_bucket_key,
    p_action,
    1,
    v_now,
    v_now
  )
  ON CONFLICT (bucket_key) DO UPDATE SET
    request_count = private.public_rate_limit_buckets.request_count + 1,
    window_started_at = v_now,
    updated_at = v_now;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION private.try_public_cooldown_gate(text, text, interval) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.lookup_public_idempotency(
  p_action text,
  p_raw_key text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_clean_key text := nullif(pg_catalog.btrim(coalesce(p_raw_key, '')), '');
  v_key_hash text;
  v_payload_hash text;
  v_existing private.public_idempotency_keys;
BEGIN
  IF v_clean_key IS NULL THEN
    RETURN NULL;
  END IF;

  IF pg_catalog.length(v_clean_key) < 8 OR pg_catalog.length(v_clean_key) > 128 THEN
    RAISE EXCEPTION 'Invalid submission reference key.' USING ERRCODE = '22023';
  END IF;

  v_key_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(v_clean_key, 'UTF8')),
    'hex'
  );
  v_payload_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(coalesce(p_payload::text, '{}'), 'UTF8')),
    'hex'
  );

  SELECT * INTO v_existing
  FROM private.public_idempotency_keys k
  WHERE k.action_name = p_action
    AND k.key_hash = v_key_hash
    AND k.expires_at > now()
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF v_existing.payload_hash <> v_payload_hash THEN
    RAISE EXCEPTION 'This submission reference was already used for different details.'
      USING ERRCODE = '22023';
  END IF;

  RETURN v_existing.response_json;
END;
$$;

REVOKE ALL ON FUNCTION private.lookup_public_idempotency(text, text, jsonb) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.store_public_idempotency(
  p_action text,
  p_raw_key text,
  p_payload jsonb,
  p_response jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_clean_key text := nullif(pg_catalog.btrim(coalesce(p_raw_key, '')), '');
  v_key_hash text;
  v_payload_hash text;
BEGIN
  IF v_clean_key IS NULL OR p_response IS NULL THEN
    RETURN;
  END IF;

  v_key_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(v_clean_key, 'UTF8')),
    'hex'
  );
  v_payload_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(coalesce(p_payload::text, '{}'), 'UTF8')),
    'hex'
  );

  DELETE FROM private.public_idempotency_keys
  WHERE action_name = p_action
    AND key_hash = v_key_hash;

  INSERT INTO private.public_idempotency_keys (
    action_name,
    key_hash,
    payload_hash,
    response_json
  ) VALUES (
    p_action,
    v_key_hash,
    v_payload_hash,
    p_response
  );
END;
$$;

REVOKE ALL ON FUNCTION private.store_public_idempotency(text, text, jsonb, jsonb) FROM PUBLIC, anon, authenticated, service_role;

-- ============================================================================
-- 2. WEB-PRIV-01: Confidential pastoral inquiry classification & RBAC gating
-- ============================================================================

ALTER TABLE public.public_contact_inquiries
  ADD COLUMN IF NOT EXISTS confidentiality_tier text NOT NULL DEFAULT 'standard';

UPDATE public.public_contact_inquiries
SET confidentiality_tier = CASE
  WHEN category IN ('prayer', 'pastoral_care') THEN 'pastoral_confidential'
  ELSE 'standard'
END;

ALTER TABLE public.public_contact_inquiries
  DROP CONSTRAINT IF EXISTS public_contact_inquiries_confidentiality_tier_check;
ALTER TABLE public.public_contact_inquiries
  ADD CONSTRAINT public_contact_inquiries_confidentiality_tier_check
  CHECK (
    (category IN ('prayer', 'pastoral_care') AND confidentiality_tier = 'pastoral_confidential')
    OR
    (category NOT IN ('prayer', 'pastoral_care') AND confidentiality_tier = 'standard')
  );

CREATE INDEX IF NOT EXISTS idx_public_contact_inquiries_tier_status_created
  ON public.public_contact_inquiries (confidentiality_tier, status, created_at DESC);

CREATE OR REPLACE FUNCTION private.profile_has_scoped_permission_target(
  p_profile_id uuid,
  p_permission_keys text[],
  p_branch_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_district_id uuid;
BEGIN
  IF p_profile_id IS NULL THEN
    RETURN false;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = p_profile_id
      AND p.portal_access_status = 'active'
      AND coalesce(p.record_status, 'active') <> 'archived'
      AND coalesce(p.membership_status, 'active') <> 'archived'
  ) THEN
    RETURN false;
  END IF;

  IF p_branch_id IS NOT NULL THEN
    SELECT b.district_id INTO v_district_id
    FROM public.church_branches b
    WHERE b.id = p_branch_id;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.profile_role_assignments pra
    JOIN public.roles r ON r.id = pra.role_id AND r.is_active
    WHERE pra.profile_id = p_profile_id
      AND pra.is_active
      AND coalesce(pra.assigned_at, now()) <= now()
      AND (pra.expires_at IS NULL OR pra.expires_at > now())
      AND r.name = 'super_admin'
      AND pra.scope_type = 'church'
  ) THEN
    RETURN true;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.profile_role_assignments pra
    JOIN public.roles r ON r.id = pra.role_id AND r.is_active
    JOIN public.role_permissions rp ON rp.role_id = r.id
    JOIN public.permissions perm ON perm.id = rp.permission_id
    WHERE pra.profile_id = p_profile_id
      AND pra.is_active
      AND coalesce(pra.assigned_at, now()) <= now()
      AND (pra.expires_at IS NULL OR pra.expires_at > now())
      AND perm.key = ANY (p_permission_keys)
      AND (
        pra.scope_type = 'church'
        OR (p_branch_id IS NOT NULL AND pra.scope_type = 'branch' AND pra.branch_id = p_branch_id)
        OR (v_district_id IS NOT NULL AND pra.scope_type = 'district' AND pra.district_id = v_district_id)
      )
  );
END;
$$;

REVOKE ALL ON FUNCTION private.profile_has_scoped_permission_target(uuid, text[], uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.actor_can_view_contact_inquiry(
  p_inquiry public.public_contact_inquiries,
  p_branch_district_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := private.current_profile_id();
BEGIN
  IF v_actor_id IS NULL THEN
    RETURN false;
  END IF;

  IF private.is_super_admin() THEN
    RETURN true;
  END IF;

  IF p_inquiry.confidentiality_tier = 'pastoral_confidential'
     OR p_inquiry.category IN ('prayer', 'pastoral_care') THEN
    RETURN (
      p_inquiry.assigned_to_profile_id = v_actor_id
      OR private.has_permission('view_private_prayer_requests', NULL)
      OR (
        p_inquiry.branch_id IS NOT NULL AND (
          private.has_permission('view_private_prayer_requests', p_inquiry.branch_id)
          OR (
            p_branch_district_id IS NOT NULL
            AND private.has_permission('view_private_prayer_requests', p_branch_district_id)
          )
        )
      )
    );
  END IF;

  RETURN (
    p_inquiry.assigned_to_profile_id = v_actor_id
    OR private.has_permission('manage_branches', NULL)
    OR private.has_permission('manage_members', NULL)
    OR private.has_permission('view_members', NULL)
    OR private.has_permission('view_private_prayer_requests', NULL)
    OR (
      p_inquiry.branch_id IS NOT NULL AND (
        private.has_permission('manage_branches', p_inquiry.branch_id)
        OR private.has_permission('manage_members', p_inquiry.branch_id)
        OR private.has_permission('view_members', p_inquiry.branch_id)
        OR private.has_permission('view_private_prayer_requests', p_inquiry.branch_id)
        OR (
          p_branch_district_id IS NOT NULL AND (
            private.has_permission('manage_branches', p_branch_district_id)
            OR private.has_permission('manage_members', p_branch_district_id)
            OR private.has_permission('view_members', p_branch_district_id)
            OR private.has_permission('view_private_prayer_requests', p_branch_district_id)
          )
        )
      )
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION private.actor_can_view_contact_inquiry(public.public_contact_inquiries, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Replace submit_public_contact_inquiry cleanly (no overload ambiguity)
DROP FUNCTION IF EXISTS public.submit_public_contact_inquiry(text, text, text, text, uuid, text, text);

CREATE OR REPLACE FUNCTION public.submit_public_contact_inquiry(
  p_full_name text,
  p_email text,
  p_phone text DEFAULT NULL,
  p_category text DEFAULT 'general',
  p_branch_id uuid DEFAULT NULL,
  p_subject text DEFAULT NULL,
  p_message text DEFAULT '',
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_full_name text := pg_catalog.btrim(coalesce(p_full_name, ''));
  v_email text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_email, '')));
  v_phone text := nullif(pg_catalog.btrim(coalesce(p_phone, '')), '');
  v_category text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_category, 'general')));
  v_subject text := nullif(pg_catalog.btrim(coalesce(p_subject, '')), '');
  v_message text := pg_catalog.btrim(coalesce(p_message, ''));
  v_tier text := CASE
    WHEN v_category IN ('prayer', 'pastoral_care') THEN 'pastoral_confidential'
    ELSE 'standard'
  END;
  v_branch_name text := NULL;
  v_ref_code text := '';
  v_created public.public_contact_inquiries;
  v_payload_fingerprint jsonb;
  v_cached jsonb;
  v_result jsonb;
  v_source_key text;
BEGIN
  IF pg_catalog.length(v_full_name) < 2 OR pg_catalog.length(v_full_name) > 120 THEN
    RAISE EXCEPTION 'Please enter your full name (2 to 120 characters).' USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.length(v_email) < 5 OR pg_catalog.length(v_email) > 160 OR v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Please enter a valid email address.' USING ERRCODE = '22023';
  END IF;

  IF v_phone IS NOT NULL AND pg_catalog.length(v_phone) > 40 THEN
    RAISE EXCEPTION 'Phone number cannot exceed 40 characters.' USING ERRCODE = '22023';
  END IF;

  IF v_category NOT IN ('general', 'prayer', 'first_visit', 'pastoral_care', 'membership', 'media_events') THEN
    RAISE EXCEPTION 'Choose a valid enquiry topic.' USING ERRCODE = '22023';
  END IF;

  IF v_subject IS NOT NULL AND pg_catalog.length(v_subject) > 140 THEN
    RAISE EXCEPTION 'Subject cannot exceed 140 characters.' USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.length(v_message) < 5 OR pg_catalog.length(v_message) > 3000 THEN
    RAISE EXCEPTION 'Please enter a message between 5 and 3000 characters.' USING ERRCODE = '22023';
  END IF;

  v_payload_fingerprint := jsonb_build_object(
    'full_name', v_full_name,
    'email', v_email,
    'phone', v_phone,
    'category', v_category,
    'branch_id', p_branch_id,
    'subject', v_subject,
    'message', v_message
  );

  v_cached := private.lookup_public_idempotency('contact_inquiry', p_idempotency_key, v_payload_fingerprint);
  IF v_cached IS NOT NULL THEN
    RETURN v_cached;
  END IF;

  v_source_key := private.public_request_source_key(NULL);
  PERFORM private.enforce_public_rate_limit('contact_inquiry_email', v_email, 5, interval '15 minutes');
  PERFORM private.enforce_public_rate_limit('contact_inquiry_source', v_source_key, 12, interval '15 minutes');

  IF p_branch_id IS NOT NULL THEN
    SELECT b.name INTO v_branch_name
    FROM public.church_branches b
    WHERE b.id = p_branch_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'The selected branch could not be found.' USING ERRCODE = '23503';
    END IF;
  END IF;

  v_ref_code := 'FHBC-' || pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 8));

  INSERT INTO public.public_contact_inquiries (
    reference_code,
    full_name,
    email,
    phone,
    category,
    confidentiality_tier,
    branch_id,
    subject,
    message,
    status
  ) VALUES (
    v_ref_code,
    v_full_name,
    v_email,
    v_phone,
    v_category,
    v_tier,
    p_branch_id,
    v_subject,
    v_message,
    'new'
  )
  RETURNING * INTO v_created;

  v_result := jsonb_build_object(
    'inquiry_id', v_created.id,
    'reference_code', v_created.reference_code,
    'status', v_created.status,
    'category', v_created.category,
    'confidentiality_tier', v_created.confidentiality_tier,
    'branch_id', v_created.branch_id,
    'branch_name', v_branch_name,
    'submitted_at', v_created.created_at
  );

  PERFORM private.store_public_idempotency('contact_inquiry', p_idempotency_key, v_payload_fingerprint, v_result);
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_public_contact_inquiry(text, text, text, text, uuid, text, text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.submit_public_contact_inquiry(text, text, text, text, uuid, text, text, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.list_public_contact_inquiries(
  p_status text DEFAULT NULL,
  p_branch_id uuid DEFAULT NULL,
  p_category text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_status text := nullif(pg_catalog.lower(pg_catalog.btrim(coalesce(p_status, ''))), '');
  v_category text := nullif(pg_catalog.lower(pg_catalog.btrim(coalesce(p_category, ''))), '');
  v_rows jsonb := '[]'::jsonb;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.' USING ERRCODE = '42501';
  END IF;

  IF private.current_profile_id() IS NULL THEN
    RAISE EXCEPTION 'An active linked church profile is required.' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    private.is_super_admin() OR
    EXISTS (
      SELECT 1
      FROM public.profile_role_assignments pra
      JOIN public.roles r ON r.id = pra.role_id AND r.is_active
      JOIN public.role_permissions rp ON rp.role_id = r.id
      JOIN public.permissions p ON p.id = rp.permission_id
      WHERE pra.profile_id = private.current_profile_id()
        AND pra.is_active
        AND coalesce(pra.assigned_at, now()) <= now()
        AND (pra.expires_at IS NULL OR pra.expires_at > now())
        AND p.key IN ('manage_members', 'manage_branches', 'view_members', 'view_private_prayer_requests')
    )
  ) THEN
    RAISE EXCEPTION 'You do not have permission to view church contact enquiries.' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(jsonb_agg(item_row), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT jsonb_build_object(
      'id', i.id,
      'reference_code', i.reference_code,
      'full_name', i.full_name,
      'email', i.email,
      'phone', i.phone,
      'category', i.category,
      'confidentiality_tier', i.confidentiality_tier,
      'branch_id', i.branch_id,
      'branch_name', b.name,
      'subject', i.subject,
      'message', i.message,
      'status', i.status,
      'assigned_to_profile_id', i.assigned_to_profile_id,
      'assigned_to_name', nullif(pg_catalog.btrim(coalesce(ap.first_name, '') || ' ' || coalesce(ap.last_name, '')), ''),
      'staff_notes', i.staff_notes,
      'response_summary', i.response_summary,
      'responded_at', i.responded_at,
      'responded_by_profile_id', i.responded_by_profile_id,
      'responded_by_name', nullif(pg_catalog.btrim(coalesce(rp.first_name, '') || ' ' || coalesce(rp.last_name, '')), ''),
      'created_at', i.created_at,
      'updated_at', i.updated_at
    ) AS item_row
    FROM public.public_contact_inquiries i
    LEFT JOIN public.church_branches b ON b.id = i.branch_id
    LEFT JOIN public.profiles ap ON ap.id = i.assigned_to_profile_id
    LEFT JOIN public.profiles rp ON rp.id = i.responded_by_profile_id
    WHERE (v_status IS NULL OR i.status = v_status)
      AND (p_branch_id IS NULL OR i.branch_id = p_branch_id)
      AND (v_category IS NULL OR i.category = v_category)
      AND private.actor_can_view_contact_inquiry(i, b.district_id)
    ORDER BY
      CASE i.status
        WHEN 'new' THEN 0
        WHEN 'in_progress' THEN 1
        WHEN 'responded' THEN 2
        ELSE 3
      END,
      i.created_at DESC
  ) ordered_rows;

  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.list_public_contact_inquiries(text, uuid, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.list_public_contact_inquiries(text, uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_public_contact_inquiry(
  p_inquiry_id uuid,
  p_status text DEFAULT NULL,
  p_assigned_to_profile_id uuid DEFAULT NULL,
  p_clear_assignee boolean DEFAULT false,
  p_staff_notes text DEFAULT NULL,
  p_response_summary text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_inquiry public.public_contact_inquiries;
  v_branch public.church_branches;
  v_actor_id uuid := private.current_profile_id();
  v_is_confidential boolean;
  v_can_manage_pastoral boolean;
  v_can_manage_standard boolean;
  v_status text := nullif(pg_catalog.lower(pg_catalog.btrim(coalesce(p_status, ''))), '');
  v_notes text;
  v_summary text;
  v_assignee_id uuid;
  v_assignee_name text;
  v_responder_name text;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.' USING ERRCODE = '42501';
  END IF;

  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'An active linked church profile is required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_inquiry
  FROM public.public_contact_inquiries
  WHERE id = p_inquiry_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This contact enquiry could not be found.' USING ERRCODE = '23503';
  END IF;

  IF v_inquiry.branch_id IS NOT NULL THEN
    SELECT * INTO v_branch
    FROM public.church_branches
    WHERE id = v_inquiry.branch_id;
  END IF;

  v_is_confidential := (
    v_inquiry.confidentiality_tier = 'pastoral_confidential'
    OR v_inquiry.category IN ('prayer', 'pastoral_care')
  );

  v_can_manage_pastoral := (
    private.is_super_admin()
    OR private.has_permission('view_private_prayer_requests', NULL)
    OR (
      v_inquiry.branch_id IS NOT NULL AND (
        private.has_permission('view_private_prayer_requests', v_inquiry.branch_id)
        OR (v_branch.district_id IS NOT NULL AND private.has_permission('view_private_prayer_requests', v_branch.district_id))
      )
    )
  );

  v_can_manage_standard := (
    v_can_manage_pastoral
    OR private.has_permission('manage_branches', NULL)
    OR private.has_permission('manage_members', NULL)
    OR (
      v_inquiry.branch_id IS NOT NULL AND (
        private.has_permission('manage_branches', v_inquiry.branch_id)
        OR private.has_permission('manage_members', v_inquiry.branch_id)
        OR (
          v_branch.district_id IS NOT NULL AND (
            private.has_permission('manage_branches', v_branch.district_id)
            OR private.has_permission('manage_members', v_branch.district_id)
          )
        )
      )
    )
  );

  IF v_is_confidential THEN
    IF NOT v_can_manage_pastoral AND v_inquiry.assigned_to_profile_id IS DISTINCT FROM v_actor_id THEN
      RAISE EXCEPTION 'Confidential pastoral and prayer enquiries can only be stewarded by authorized pastoral leaders.'
        USING ERRCODE = '42501';
    END IF;
  ELSIF NOT v_can_manage_standard AND v_inquiry.assigned_to_profile_id IS DISTINCT FROM v_actor_id THEN
    RAISE EXCEPTION 'You do not have permission to update this contact enquiry.' USING ERRCODE = '42501';
  END IF;

  IF v_status IS NOT NULL AND v_status NOT IN ('new', 'in_progress', 'responded', 'archived') THEN
    RAISE EXCEPTION 'Invalid enquiry workflow status.' USING ERRCODE = '22023';
  END IF;

  IF p_staff_notes IS NOT NULL THEN
    v_notes := nullif(pg_catalog.btrim(p_staff_notes), '');
    IF v_notes IS NOT NULL AND pg_catalog.length(v_notes) > 2000 THEN
      RAISE EXCEPTION 'Internal staff notes cannot exceed 2000 characters.' USING ERRCODE = '22023';
    END IF;
  ELSE
    v_notes := v_inquiry.staff_notes;
  END IF;

  IF p_response_summary IS NOT NULL THEN
    v_summary := nullif(pg_catalog.btrim(p_response_summary), '');
    IF v_summary IS NOT NULL AND pg_catalog.length(v_summary) > 2000 THEN
      RAISE EXCEPTION 'Response summary cannot exceed 2000 characters.' USING ERRCODE = '22023';
    END IF;
  ELSE
    v_summary := v_inquiry.response_summary;
  END IF;

  IF coalesce(p_clear_assignee, false) THEN
    IF v_is_confidential AND NOT v_can_manage_pastoral THEN
      RAISE EXCEPTION 'Only authorized pastoral leaders can reassign confidential pastoral enquiries.'
        USING ERRCODE = '42501';
    END IF;
    IF NOT v_is_confidential AND NOT v_can_manage_standard THEN
      RAISE EXCEPTION 'You do not have permission to reassign this contact enquiry.'
        USING ERRCODE = '42501';
    END IF;
    v_assignee_id := NULL;
  ELSIF p_assigned_to_profile_id IS NOT NULL THEN
    IF v_is_confidential AND NOT v_can_manage_pastoral THEN
      RAISE EXCEPTION 'Only authorized pastoral leaders can assign confidential pastoral enquiries.'
        USING ERRCODE = '42501';
    END IF;
    IF NOT v_is_confidential AND NOT v_can_manage_standard THEN
      RAISE EXCEPTION 'You do not have permission to assign this contact enquiry.'
        USING ERRCODE = '42501';
    END IF;

    IF v_is_confidential THEN
      IF NOT private.profile_has_scoped_permission_target(
        p_assigned_to_profile_id,
        ARRAY['view_private_prayer_requests'],
        v_inquiry.branch_id
      ) THEN
        RAISE EXCEPTION 'Confidential pastoral enquiries can only be assigned to an active pastor or Super Admin within scope.'
          USING ERRCODE = '22023';
      END IF;
    ELSE
      IF NOT private.profile_has_scoped_permission_target(
        p_assigned_to_profile_id,
        ARRAY['manage_branches', 'manage_members', 'view_members', 'view_private_prayer_requests'],
        v_inquiry.branch_id
      ) THEN
        RAISE EXCEPTION 'Selected assignee must have an active authorized church staff or pastoral role for this campus.'
          USING ERRCODE = '22023';
      END IF;
    END IF;

    v_assignee_id := p_assigned_to_profile_id;
  ELSE
    v_assignee_id := v_inquiry.assigned_to_profile_id;
  END IF;

  UPDATE public.public_contact_inquiries
  SET status = coalesce(v_status, status),
      assigned_to_profile_id = v_assignee_id,
      staff_notes = v_notes,
      response_summary = v_summary,
      responded_at = CASE
        WHEN coalesce(v_status, status) = 'responded' AND v_inquiry.responded_at IS NULL THEN now()
        ELSE v_inquiry.responded_at
      END,
      responded_by_profile_id = CASE
        WHEN coalesce(v_status, status) = 'responded' AND v_inquiry.responded_by_profile_id IS NULL THEN v_actor_id
        ELSE v_inquiry.responded_by_profile_id
      END,
      updated_at = now()
  WHERE id = p_inquiry_id
  RETURNING * INTO v_inquiry;

  SELECT nullif(pg_catalog.btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), '')
  INTO v_assignee_name
  FROM public.profiles p
  WHERE p.id = v_inquiry.assigned_to_profile_id;

  SELECT nullif(pg_catalog.btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), '')
  INTO v_responder_name
  FROM public.profiles p
  WHERE p.id = v_inquiry.responded_by_profile_id;

  RETURN jsonb_build_object(
    'id', v_inquiry.id,
    'reference_code', v_inquiry.reference_code,
    'full_name', v_inquiry.full_name,
    'email', v_inquiry.email,
    'phone', v_inquiry.phone,
    'category', v_inquiry.category,
    'confidentiality_tier', v_inquiry.confidentiality_tier,
    'branch_id', v_inquiry.branch_id,
    'branch_name', v_branch.name,
    'subject', v_inquiry.subject,
    'message', v_inquiry.message,
    'status', v_inquiry.status,
    'assigned_to_profile_id', v_inquiry.assigned_to_profile_id,
    'assigned_to_name', v_assignee_name,
    'staff_notes', v_inquiry.staff_notes,
    'response_summary', v_inquiry.response_summary,
    'responded_at', v_inquiry.responded_at,
    'responded_by_profile_id', v_inquiry.responded_by_profile_id,
    'responded_by_name', v_responder_name,
    'created_at', v_inquiry.created_at,
    'updated_at', v_inquiry.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_public_contact_inquiry(uuid, text, uuid, boolean, text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_public_contact_inquiry(uuid, text, uuid, boolean, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_public_contact_inquiry(p_inquiry_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_inquiry public.public_contact_inquiries;
  v_can_pastoral_delete boolean;
  v_can_standard_delete boolean;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.' USING ERRCODE = '42501';
  END IF;

  IF private.current_profile_id() IS NULL THEN
    RAISE EXCEPTION 'An active linked church profile is required.' USING ERRCODE = '42501';
  END IF;

  v_can_pastoral_delete := (
    private.is_super_admin()
    OR private.has_permission('view_private_prayer_requests', NULL)
  );
  v_can_standard_delete := (
    v_can_pastoral_delete
    OR private.has_permission('manage_branches', NULL)
    OR private.has_permission('manage_members', NULL)
  );

  IF NOT v_can_standard_delete THEN
    RAISE EXCEPTION 'Church-wide administrative permission is required to delete contact enquiries.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_inquiry
  FROM public.public_contact_inquiries
  WHERE id = p_inquiry_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF (v_inquiry.confidentiality_tier = 'pastoral_confidential' OR v_inquiry.category IN ('prayer', 'pastoral_care'))
     AND NOT v_can_pastoral_delete THEN
    RAISE EXCEPTION 'Pastoral or Super Admin authorization is required to delete confidential pastoral enquiries.'
      USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.public_contact_inquiries WHERE id = p_inquiry_id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_public_contact_inquiry(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.delete_public_contact_inquiry(uuid) TO authenticated;

-- ============================================================================
-- 3. WEB-PRIV-02 & WEB-ABUSE-01: News consent, hashed unsubscribe & view throttle
-- ============================================================================

ALTER TABLE public.public_news_subscribers
  ADD COLUMN IF NOT EXISTS consent_confirmed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS consent_text_version text,
  ADD COLUMN IF NOT EXISTS consented_at timestamptz,
  ADD COLUMN IF NOT EXISTS unsubscribed_at timestamptz,
  ADD COLUMN IF NOT EXISTS unsubscribe_token_hash text;

CREATE INDEX IF NOT EXISTS idx_public_news_subscribers_unsub_token_hash
  ON public.public_news_subscribers (unsubscribe_token_hash)
  WHERE unsubscribe_token_hash IS NOT NULL;

DROP FUNCTION IF EXISTS public.subscribe_to_church_news(text, text);

CREATE OR REPLACE FUNCTION public.subscribe_to_church_news(
  p_email text,
  p_name text DEFAULT NULL,
  p_consent_confirmed boolean DEFAULT false,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_email, '')));
  v_name text := nullif(pg_catalog.btrim(coalesce(p_name, '')), '');
  v_existing public.public_news_subscribers;
  v_local_part text := pg_catalog.split_part(v_email, '@', 1);
  v_domain_part text := pg_catalog.split_part(v_email, '@', 2);
  v_masked text := '';
  v_already_subscribed boolean := false;
  v_unsubscribe_token text := NULL;
  v_token_hash text := NULL;
  v_payload_fingerprint jsonb;
  v_cached jsonb;
  v_result jsonb;
  v_source_key text;
BEGIN
  IF coalesce(p_consent_confirmed, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'Please confirm consent to receive church news and updates by email.' USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.length(v_email) < 5 OR pg_catalog.length(v_email) > 160 OR v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Please enter a valid email address.' USING ERRCODE = '22023';
  END IF;

  IF v_name IS NOT NULL AND pg_catalog.length(v_name) > 120 THEN
    RAISE EXCEPTION 'Subscriber name cannot exceed 120 characters.' USING ERRCODE = '22023';
  END IF;

  v_payload_fingerprint := jsonb_build_object(
    'email', v_email,
    'name', v_name,
    'consent_confirmed', true
  );

  v_cached := private.lookup_public_idempotency('news_subscribe', p_idempotency_key, v_payload_fingerprint);
  IF v_cached IS NOT NULL THEN
    RETURN v_cached;
  END IF;

  v_source_key := private.public_request_source_key(NULL);
  PERFORM private.enforce_public_rate_limit('news_subscribe_email', v_email, 5, interval '15 minutes');
  PERFORM private.enforce_public_rate_limit('news_subscribe_source', v_source_key, 12, interval '15 minutes');

  SELECT * INTO v_existing
  FROM public.public_news_subscribers s
  WHERE s.email = v_email
  FOR UPDATE;

  IF FOUND THEN
    v_already_subscribed := (v_existing.status = 'subscribed');
    IF v_already_subscribed THEN
      UPDATE public.public_news_subscribers
      SET subscriber_name = coalesce(v_name, subscriber_name),
          consent_confirmed = true,
          consent_text_version = coalesce(consent_text_version, 'web-news-v1'),
          consented_at = coalesce(consented_at, now()),
          updated_at = now()
      WHERE id = v_existing.id
      RETURNING * INTO v_existing;
    ELSE
      v_unsubscribe_token := pg_catalog.lower(pg_catalog.replace(pg_catalog.gen_random_uuid()::text || pg_catalog.gen_random_uuid()::text, '-', ''));
      v_token_hash := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_unsubscribe_token, 'UTF8')), 'hex');

      UPDATE public.public_news_subscribers
      SET status = 'subscribed',
          subscriber_name = coalesce(v_name, subscriber_name),
          consent_confirmed = true,
          consent_text_version = 'web-news-v1',
          consented_at = now(),
          unsubscribed_at = NULL,
          unsubscribe_token_hash = v_token_hash,
          updated_at = now()
      WHERE id = v_existing.id
      RETURNING * INTO v_existing;
    END IF;
  ELSE
    v_unsubscribe_token := pg_catalog.lower(pg_catalog.replace(pg_catalog.gen_random_uuid()::text || pg_catalog.gen_random_uuid()::text, '-', ''));
    v_token_hash := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_unsubscribe_token, 'UTF8')), 'hex');

    INSERT INTO public.public_news_subscribers (
      email,
      subscriber_name,
      status,
      consent_confirmed,
      consent_text_version,
      consented_at,
      unsubscribed_at,
      unsubscribe_token_hash
    ) VALUES (
      v_email,
      v_name,
      'subscribed',
      true,
      'web-news-v1',
      now(),
      NULL,
      v_token_hash
    )
    RETURNING * INTO v_existing;
  END IF;

  IF pg_catalog.length(v_local_part) <= 2 THEN
    v_masked := pg_catalog.left(v_local_part, 1) || '***@' || v_domain_part;
  ELSE
    v_masked := pg_catalog.left(v_local_part, 1) || '***' || pg_catalog.right(v_local_part, 1) || '@' || v_domain_part;
  END IF;

  v_result := jsonb_build_object(
    'subscribed', true,
    'already_subscribed', v_already_subscribed,
    'masked_email', v_masked,
    'subscribed_at', v_existing.subscribed_at,
    'consent_confirmed', v_existing.consent_confirmed,
    'consented_at', v_existing.consented_at,
    'unsubscribe_token', v_unsubscribe_token
  );

  PERFORM private.store_public_idempotency('news_subscribe', p_idempotency_key, v_payload_fingerprint, v_result);
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.subscribe_to_church_news(text, text, boolean, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.subscribe_to_church_news(text, text, boolean, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.unsubscribe_from_church_news(
  p_email text DEFAULT NULL,
  p_unsubscribe_token text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text := nullif(pg_catalog.lower(pg_catalog.btrim(coalesce(p_email, ''))), '');
  v_token text := nullif(pg_catalog.btrim(coalesce(p_unsubscribe_token, '')), '');
  v_token_hash text := NULL;
  v_existing public.public_news_subscribers;
  v_local_part text;
  v_domain_part text;
  v_masked text := NULL;
  v_now timestamptz := now();
  v_source_key text;
BEGIN
  IF v_email IS NULL AND v_token IS NULL THEN
    RAISE EXCEPTION 'Provide an email address or unsubscribe token.' USING ERRCODE = '22023';
  END IF;

  IF v_email IS NOT NULL AND (pg_catalog.length(v_email) < 5 OR pg_catalog.length(v_email) > 160 OR v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$') THEN
    RAISE EXCEPTION 'Please enter a valid email address.' USING ERRCODE = '22023';
  END IF;

  v_source_key := private.public_request_source_key(NULL);
  PERFORM private.enforce_public_rate_limit('news_unsubscribe_source', v_source_key, 12, interval '15 minutes');

  IF v_token IS NOT NULL THEN
    IF pg_catalog.length(v_token) < 16 OR pg_catalog.length(v_token) > 128 THEN
      RAISE EXCEPTION 'This unsubscribe link is invalid or has already been used.' USING ERRCODE = '22023';
    END IF;

    v_token_hash := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_token, 'UTF8')), 'hex');
    PERFORM private.enforce_public_rate_limit('news_unsubscribe_token', v_token_hash, 5, interval '15 minutes');

    SELECT * INTO v_existing
    FROM public.public_news_subscribers s
    WHERE s.unsubscribe_token_hash = v_token_hash
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'This unsubscribe link is invalid or has already been used.' USING ERRCODE = '22023';
    END IF;

    UPDATE public.public_news_subscribers
    SET status = 'unsubscribed',
        unsubscribed_at = coalesce(unsubscribed_at, v_now),
        unsubscribe_token_hash = NULL,
        updated_at = v_now
    WHERE id = v_existing.id
    RETURNING * INTO v_existing;

    v_local_part := pg_catalog.split_part(v_existing.email, '@', 1);
    v_domain_part := pg_catalog.split_part(v_existing.email, '@', 2);
    IF pg_catalog.length(v_local_part) <= 2 THEN
      v_masked := pg_catalog.left(v_local_part, 1) || '***@' || v_domain_part;
    ELSE
      v_masked := pg_catalog.left(v_local_part, 1) || '***' || pg_catalog.right(v_local_part, 1) || '@' || v_domain_part;
    END IF;

    RETURN jsonb_build_object(
      'unsubscribed', true,
      'masked_email', v_masked,
      'unsubscribed_at', v_existing.unsubscribed_at,
      'message', 'You have been unsubscribed from church updates.'
    );
  END IF;

  -- Email-based unsubscribe: enforce rate limit and avoid disclosing whether an address was previously subscribed
  PERFORM private.enforce_public_rate_limit('news_unsubscribe_email', v_email, 5, interval '15 minutes');

  UPDATE public.public_news_subscribers
  SET status = 'unsubscribed',
      unsubscribed_at = coalesce(unsubscribed_at, v_now),
      unsubscribe_token_hash = NULL,
      updated_at = v_now
  WHERE email = v_email
    AND status = 'subscribed';

  RETURN jsonb_build_object(
    'unsubscribed', true,
    'masked_email', NULL,
    'unsubscribed_at', v_now,
    'message', 'If that email address was subscribed, it has been unsubscribed from church updates.'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.unsubscribe_from_church_news(text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.unsubscribe_from_church_news(text, text) TO anon, authenticated;

DROP FUNCTION IF EXISTS public.increment_public_news_view(text);

CREATE OR REPLACE FUNCTION public.increment_public_news_view(
  p_news_id text,
  p_client_fingerprint text DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_news_id text := pg_catalog.btrim(coalesce(p_news_id, ''));
  v_source_key text;
  v_count integer := 0;
BEGIN
  IF pg_catalog.length(v_news_id) < 1 OR pg_catalog.length(v_news_id) > 120 THEN
    RAISE EXCEPTION 'Invalid news item identifier.' USING ERRCODE = '22023';
  END IF;

  v_source_key := private.public_request_source_key(p_client_fingerprint);
  PERFORM private.enforce_public_rate_limit('news_view_source', v_source_key, 60, interval '15 minutes');

  -- Deduplicate repeat reads from the same source within a 10-minute cooldown
  IF NOT private.try_public_cooldown_gate('news_view_article', v_news_id || ':' || v_source_key, interval '10 minutes') THEN
    SELECT v.views_count INTO v_count
    FROM public.public_news_views v
    WHERE v.news_id = v_news_id;
    RETURN coalesce(v_count, 0);
  END IF;

  INSERT INTO public.public_news_views (news_id, views_count, updated_at)
  VALUES (v_news_id, 1, now())
  ON CONFLICT (news_id)
  DO UPDATE SET
    views_count = public.public_news_views.views_count + 1,
    updated_at = now()
  RETURNING views_count INTO v_count;

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.increment_public_news_view(text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.increment_public_news_view(text, text) TO anon, authenticated;

-- ============================================================================
-- 4. WEB-PRIV-03 & WEB-ABUSE-01: Opt-in giving recognition + RSVP/giving throttle
-- ============================================================================

ALTER TABLE public.public_giving_donations
  ALTER COLUMN is_public_recognition SET DEFAULT false;

DROP FUNCTION IF EXISTS public.submit_public_giving_donation(text, text, numeric, text, text, text, text, uuid, text, boolean, text);

CREATE OR REPLACE FUNCTION public.submit_public_giving_donation(
  p_donor_name text,
  p_donor_email text,
  p_amount numeric,
  p_currency_code text DEFAULT 'USD',
  p_fund_name text DEFAULT 'General Offering',
  p_payment_method text DEFAULT 'card',
  p_payment_reference text DEFAULT NULL,
  p_branch_id uuid DEFAULT NULL,
  p_donor_phone text DEFAULT NULL,
  p_is_public_recognition boolean DEFAULT false,
  p_note text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_name text := pg_catalog.btrim(coalesce(p_donor_name, ''));
  v_email text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_donor_email, '')));
  v_phone text := nullif(pg_catalog.btrim(coalesce(p_donor_phone, '')), '');
  v_currency text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_currency_code, 'USD')));
  v_fund text := pg_catalog.btrim(coalesce(p_fund_name, 'General Offering'));
  v_method text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_payment_method, 'card')));
  v_reference text := nullif(pg_catalog.btrim(coalesce(p_payment_reference, '')), '');
  v_note text := nullif(pg_catalog.btrim(coalesce(p_note, '')), '');
  v_public_recognition boolean := (coalesce(p_is_public_recognition, false) IS TRUE);
  v_branch_name text := NULL;
  v_receipt_code text := '';
  v_initials text := '';
  v_parts text[];
  v_local_part text := pg_catalog.split_part(v_email, '@', 1);
  v_domain_part text := pg_catalog.split_part(v_email, '@', 2);
  v_masked_email text := '';
  v_created public.public_giving_donations;
  v_payload_fingerprint jsonb;
  v_cached jsonb;
  v_result jsonb;
  v_source_key text;
BEGIN
  IF pg_catalog.length(v_name) < 2 OR pg_catalog.length(v_name) > 120 THEN
    RAISE EXCEPTION 'Please enter your name (2 to 120 characters).' USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.length(v_email) < 5 OR pg_catalog.length(v_email) > 160 OR v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Please enter a valid email address for your giving receipt.' USING ERRCODE = '22023';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 10000000 THEN
    RAISE EXCEPTION 'Please enter a valid giving amount greater than zero.' USING ERRCODE = '22023';
  END IF;

  IF v_currency !~ '^[A-Z]{3,6}$' THEN
    RAISE EXCEPTION 'Currency code must be 3 to 6 uppercase letters.' USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.length(v_fund) < 2 OR pg_catalog.length(v_fund) > 100 THEN
    v_fund := 'General Offering';
  END IF;

  IF v_method NOT IN ('card', 'mobile_money', 'bank_transfer') THEN
    RAISE EXCEPTION 'Choose a supported payment method (card, mobile money, or bank transfer).' USING ERRCODE = '22023';
  END IF;

  IF v_reference IS NOT NULL AND pg_catalog.length(v_reference) > 100 THEN
    RAISE EXCEPTION 'Payment reference cannot exceed 100 characters.' USING ERRCODE = '22023';
  END IF;

  IF v_phone IS NOT NULL AND pg_catalog.length(v_phone) > 40 THEN
    RAISE EXCEPTION 'Phone number cannot exceed 40 characters.' USING ERRCODE = '22023';
  END IF;

  IF v_note IS NOT NULL AND pg_catalog.length(v_note) > 500 THEN
    RAISE EXCEPTION 'Note cannot exceed 500 characters.' USING ERRCODE = '22023';
  END IF;

  v_payload_fingerprint := jsonb_build_object(
    'donor_name', v_name,
    'donor_email', v_email,
    'amount', round(p_amount, 2),
    'currency_code', v_currency,
    'fund_name', v_fund,
    'payment_method', v_method,
    'payment_reference', v_reference,
    'branch_id', p_branch_id,
    'donor_phone', v_phone,
    'is_public_recognition', v_public_recognition,
    'note', v_note
  );

  v_cached := private.lookup_public_idempotency('public_giving', p_idempotency_key, v_payload_fingerprint);
  IF v_cached IS NOT NULL THEN
    RETURN v_cached;
  END IF;

  v_source_key := private.public_request_source_key(NULL);
  PERFORM private.enforce_public_rate_limit('giving_email', v_email, 8, interval '15 minutes');
  PERFORM private.enforce_public_rate_limit('giving_source', v_source_key, 15, interval '15 minutes');

  IF p_branch_id IS NOT NULL THEN
    SELECT b.name INTO v_branch_name
    FROM public.church_branches b
    WHERE b.id = p_branch_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Selected church campus could not be found.' USING ERRCODE = '23503';
    END IF;
  END IF;

  v_receipt_code := 'FHBC-GIV-' || pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO public.public_giving_donations (
    receipt_code,
    donor_name,
    donor_email,
    donor_phone,
    amount,
    currency_code,
    fund_name,
    payment_method,
    payment_reference,
    branch_id,
    is_public_recognition,
    note,
    status,
    email_receipt_status
  ) VALUES (
    v_receipt_code,
    v_name,
    v_email,
    v_phone,
    round(p_amount, 2),
    v_currency,
    v_fund,
    v_method,
    v_reference,
    p_branch_id,
    v_public_recognition,
    v_note,
    'recorded',
    'pending'
  )
  RETURNING * INTO v_created;

  v_parts := pg_catalog.regexp_split_to_array(v_name, '\s+');
  IF array_length(v_parts, 1) >= 2 THEN
    v_initials := pg_catalog.upper(pg_catalog.left(v_parts[1], 1) || pg_catalog.left(v_parts[array_length(v_parts, 1)], 1));
  ELSE
    v_initials := pg_catalog.upper(pg_catalog.left(v_name, 1));
  END IF;

  IF pg_catalog.length(v_local_part) <= 2 THEN
    v_masked_email := pg_catalog.left(v_local_part, 1) || '***@' || v_domain_part;
  ELSE
    v_masked_email := pg_catalog.left(v_local_part, 1) || '***' || pg_catalog.right(v_local_part, 1) || '@' || v_domain_part;
  END IF;

  v_result := jsonb_build_object(
    'donation_id', v_created.id,
    'receipt_code', v_created.receipt_code,
    'donor_name', v_created.donor_name,
    'donor_email_masked', v_masked_email,
    'email_receipt_status', v_created.email_receipt_status,
    'is_public_recognition', v_created.is_public_recognition,
    'initials', v_initials,
    'amount', v_created.amount,
    'currency_code', v_created.currency_code,
    'fund_name', v_created.fund_name,
    'payment_method', v_created.payment_method,
    'branch_id', v_created.branch_id,
    'branch_name', v_branch_name,
    'status', v_created.status,
    'submitted_at', v_created.created_at
  );

  PERFORM private.store_public_idempotency('public_giving', p_idempotency_key, v_payload_fingerprint, v_result);
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_public_giving_donation(text, text, numeric, text, text, text, text, uuid, text, boolean, text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.submit_public_giving_donation(text, text, numeric, text, text, text, text, uuid, text, boolean, text, text) TO anon, authenticated;

DROP FUNCTION IF EXISTS public.submit_public_event_rsvp(uuid, text, text, text);

CREATE OR REPLACE FUNCTION public.submit_public_event_rsvp(
  p_event_id uuid,
  p_full_name text,
  p_email text,
  p_phone text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_event public.events;
  v_full_name text := pg_catalog.btrim(coalesce(p_full_name, ''));
  v_email text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_email, '')));
  v_phone text := nullif(pg_catalog.btrim(coalesce(p_phone, '')), '');
  v_active_count integer := 0;
  v_effective_count integer := 0;
  v_status text := 'confirmed';
  v_new_registered_count integer := 0;
  v_reg public.event_registrations;
  v_payload_fingerprint jsonb;
  v_cached jsonb;
  v_result jsonb;
  v_source_key text;
BEGIN
  IF p_event_id IS NULL THEN
    RAISE EXCEPTION 'Select an event before submitting an RSVP.' USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.length(v_full_name) < 2 OR pg_catalog.length(v_full_name) > 120 THEN
    RAISE EXCEPTION 'Please enter your full name (2 to 120 characters).' USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.length(v_email) < 5 OR pg_catalog.length(v_email) > 160 OR v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Please enter a valid email address.' USING ERRCODE = '22023';
  END IF;

  IF v_phone IS NOT NULL AND pg_catalog.length(v_phone) > 40 THEN
    RAISE EXCEPTION 'Phone number cannot exceed 40 characters.' USING ERRCODE = '22023';
  END IF;

  v_payload_fingerprint := jsonb_build_object(
    'event_id', p_event_id,
    'full_name', v_full_name,
    'email', v_email,
    'phone', v_phone
  );

  v_cached := private.lookup_public_idempotency('event_rsvp', p_idempotency_key, v_payload_fingerprint);
  IF v_cached IS NOT NULL THEN
    RETURN v_cached;
  END IF;

  v_source_key := private.public_request_source_key(NULL);
  PERFORM private.enforce_public_rate_limit('event_rsvp_target', p_event_id::text || ':' || v_email, 5, interval '15 minutes');
  PERFORM private.enforce_public_rate_limit('event_rsvp_source', v_source_key, 15, interval '15 minutes');

  SELECT *
  INTO v_event
  FROM public.events
  WHERE id = p_event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This event could not be found.' USING ERRCODE = '23503';
  END IF;

  IF coalesce(v_event.status, 'upcoming') NOT IN ('upcoming', 'ongoing') THEN
    RAISE EXCEPTION 'RSVP is closed for this event.' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.event_registrations er
    WHERE er.event_id = p_event_id
      AND er.status <> 'cancelled'
      AND er.email IS NOT NULL
      AND pg_catalog.lower(pg_catalog.btrim(er.email)) = v_email
  ) THEN
    RAISE EXCEPTION 'This email already has an active RSVP for this event.' USING ERRCODE = '23505';
  END IF;

  SELECT COUNT(*)
  INTO v_active_count
  FROM public.event_registrations er
  WHERE er.event_id = p_event_id
    AND er.status <> 'cancelled';

  v_effective_count := GREATEST(coalesce(v_event.registered_count, 0), v_active_count);

  IF v_event.max_attendees IS NOT NULL AND v_effective_count >= v_event.max_attendees THEN
    v_status := 'waitlist';
  END IF;

  INSERT INTO public.event_registrations (
    event_id,
    member_id,
    member_name,
    email,
    phone,
    status,
    registered_by_profile_id
  ) VALUES (
    p_event_id,
    NULL,
    v_full_name,
    v_email,
    v_phone,
    v_status,
    NULL
  )
  RETURNING * INTO v_reg;

  SELECT count(*)::integer INTO v_new_registered_count
  FROM public.event_registrations
  WHERE event_id = p_event_id AND status <> 'cancelled';

  UPDATE public.events
  SET registered_count = v_new_registered_count, updated_at = now()
  WHERE id = p_event_id;

  v_result := jsonb_build_object(
    'registration_id', v_reg.id,
    'event_id', p_event_id,
    'status', v_status,
    'attendee_name', v_reg.member_name,
    'registered_count', v_new_registered_count,
    'max_attendees', v_event.max_attendees,
    'registered_at', v_reg.registered_at
  );

  PERFORM private.store_public_idempotency('event_rsvp', p_idempotency_key, v_payload_fingerprint, v_result);
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_public_event_rsvp(uuid, text, text, text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.submit_public_event_rsvp(uuid, text, text, text, text) TO anon, authenticated;

COMMIT;
