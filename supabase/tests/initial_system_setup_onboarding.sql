-- ADR-0003 disposable PostgreSQL 17 security & lifecycle test for initial
-- system setup and church onboarding.
--
-- Verifies:
--   1. RLS enabled and direct table privileges revoked from PUBLIC, anon, authenticated.
--   2. RPCs are SECURITY DEFINER with search_path='' and executable only by authenticated.
--   3. scms-public-branding bucket exists (PNG/JPG/WebP, 2 MiB, public read).
--   4. Unprovisioned / anon / non-bootstrap callers cannot view drafts, save drafts,
--      or complete setup, and never receive admin identity details.
--   5. Provisioned bootstrap admin holds NO super_admin role prior to completion,
--      can save/resume drafts, and rolls back cleanly on invalid payloads.
--   6. Atomic completion creates church_settings, districts, MAIN branch, links
--      and activates the admin profile, assigns church-scoped super_admin,
--      creates the financial year + 12 monthly periods, locks setup, and writes
--      an audit log.
--   7. Idempotent replay with the same key succeeds for the completing user, while
--      subsequent calls, draft edits, and other users are permanently rejected.

BEGIN;

DO $priv_and_bucket_checks$
DECLARE
  v_sig text;
  v_mimes text[];
  v_limit bigint;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_class
    WHERE oid = 'public.system_installation_setup'::regclass
      AND relrowsecurity
  ) THEN
    RAISE EXCEPTION 'RLS must be enabled on public.system_installation_setup.';
  END IF;

  IF has_table_privilege('public', 'public.system_installation_setup', 'SELECT')
     OR has_table_privilege('anon', 'public.system_installation_setup', 'SELECT')
     OR has_table_privilege('authenticated', 'public.system_installation_setup', 'SELECT')
     OR has_table_privilege('authenticated', 'public.system_installation_setup', 'INSERT')
     OR has_table_privilege('authenticated', 'public.system_installation_setup', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.system_installation_setup', 'DELETE') THEN
    RAISE EXCEPTION 'Direct privileges on public.system_installation_setup must be revoked from PUBLIC, anon, and authenticated.';
  END IF;

  FOREACH v_sig IN ARRAY ARRAY[
    'public.get_initial_setup_status()',
    'public.save_initial_setup_draft(smallint,jsonb)',
    'public.complete_initial_church_setup(jsonb,uuid)'
  ]
  LOOP
    IF has_function_privilege('public', v_sig, 'EXECUTE')
       OR has_function_privilege('anon', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'RPC % must not be executable by PUBLIC or anon.', v_sig;
    END IF;
    IF NOT has_function_privilege('authenticated', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'RPC % must be executable by authenticated.', v_sig;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_proc p
      WHERE p.oid = v_sig::regprocedure
        AND p.prosecdef
        AND EXISTS (
          SELECT 1 FROM unnest(p.proconfig) s
          WHERE split_part(s, '=', 1) = 'search_path'
            AND trim(both '"' from split_part(s, '=', 2)) = ''
        )
    ) THEN
      RAISE EXCEPTION 'RPC % must be SECURITY DEFINER with empty search_path.', v_sig;
    END IF;
  END LOOP;

  SELECT file_size_limit, allowed_mime_types
    INTO v_limit, v_mimes
  FROM storage.buckets
  WHERE id = 'scms-public-branding';

  IF v_limit IS DISTINCT FROM 2097152
     OR NOT (v_mimes @> ARRAY['image/png','image/jpeg','image/webp'])
     OR 'image/svg+xml' = ANY(v_mimes) THEN
    RAISE EXCEPTION 'scms-public-branding bucket must restrict uploads to 2 MiB raster images (no SVG).';
  END IF;
END
$priv_and_bucket_checks$;

DO $lifecycle_checks$
DECLARE
  v_admin_uid uuid := '11111111-1111-4111-8111-111111111111';
  v_other_uid uuid := '22222222-2222-4222-8222-222222222222';
  v_admin_profile_id uuid;
  v_idem_key uuid := '33333333-3333-4333-8333-333333333333';
  v_other_key uuid := '44444444-4444-4444-8444-444444444444';
  v_res jsonb;
  v_failed boolean;
  v_payload jsonb;
  v_branch_id uuid;
BEGIN
  -- Clear any pre-seeded CI fixture rows cleanly inside this rolled-back tx.
  -- Pause the last-super-admin guard only to simulate a fresh install with zero super_admins.
  ALTER TABLE public.profile_role_assignments
    DISABLE TRIGGER trg_prevent_last_super_admin_removal;
  UPDATE public.profile_role_assignments
  SET is_active = false
  WHERE role_id IN (SELECT id FROM public.roles WHERE name = 'super_admin')
    AND is_active = true;
  ALTER TABLE public.profile_role_assignments
    ENABLE TRIGGER trg_prevent_last_super_admin_removal;
  DELETE FROM public.system_installation_setup;
  INSERT INTO public.system_installation_setup (id, status, current_step, draft_payload)
  VALUES (1, 'pending_admin', 1, '{}'::jsonb);

  INSERT INTO auth.users (id, email, email_confirmed_at, raw_app_meta_data)
  VALUES
    (v_admin_uid, 'setup-admin@test.local', now(), '{}'::jsonb),
    (v_other_uid, 'other-user@test.local', now(), '{}'::jsonb);

  -- Auth user alone gets zero setup authority and no super_admin role.
  PERFORM set_config('request.jwt.claim.sub', v_admin_uid::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_res := public.get_initial_setup_status();
  IF (v_res->>'is_bootstrap_admin')::boolean OR (v_res->>'is_completed')::boolean THEN
    RAISE EXCEPTION 'Unprovisioned auth user must not receive bootstrap authority.';
  END IF;

  IF private.is_super_admin() OR private.is_bootstrap_setup_admin() THEN
    RAISE EXCEPTION 'Unprovisioned auth user must not pass admin or bootstrap checks.';
  END IF;

  v_failed := false;
  BEGIN
    PERFORM public.save_initial_setup_draft(1::smallint, '{}'::jsonb);
  EXCEPTION WHEN insufficient_privilege THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Unprovisioned auth user must be blocked from saving setup drafts.';
  END IF;

  RESET ROLE;

  -- Provision first admin in pending setup-only state (Phase 1).
  INSERT INTO public.profiles (
    auth_user_id, branch_id, first_name, last_name, email,
    membership_status, record_status, portal_access_status
  )
  VALUES (
    v_admin_uid, NULL, 'First', 'Admin', 'setup-admin@test.local',
    'active', 'active', 'invited'
  )
  RETURNING id INTO v_admin_profile_id;

  UPDATE public.system_installation_setup
  SET status = 'pending_setup',
      bootstrap_auth_user_id = v_admin_uid,
      bootstrap_profile_id = v_admin_profile_id,
      provisioned_at = now()
  WHERE id = 1;

  -- Non-bootstrap authenticated user sees zero draft or admin details.
  PERFORM set_config('request.jwt.claim.sub', v_other_uid::text, true);
  SET LOCAL ROLE authenticated;

  v_res := public.get_initial_setup_status();
  IF (v_res->>'is_bootstrap_admin')::boolean
     OR v_res ? 'draft_payload'
     OR v_res ? 'admin_profile' THEN
    RAISE EXCEPTION 'Non-bootstrap user must not see draft_payload or admin_profile.';
  END IF;

  v_failed := false;
  BEGIN
    PERFORM public.save_initial_setup_draft(2::smallint, '{}'::jsonb);
  EXCEPTION WHEN insufficient_privilege THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Non-bootstrap user must be blocked from saving drafts.';
  END IF;

  RESET ROLE;

  -- Provisioned bootstrap admin holds setup authority, NOT super_admin yet.
  PERFORM set_config('request.jwt.claim.sub', v_admin_uid::text, true);
  SET LOCAL ROLE authenticated;

  IF private.is_super_admin() THEN
    RAISE EXCEPTION 'Pending bootstrap admin must not hold super_admin before completing setup.';
  END IF;
  IF NOT private.is_bootstrap_setup_admin() THEN
    RAISE EXCEPTION 'Pending bootstrap admin must pass is_bootstrap_setup_admin().';
  END IF;

  v_res := public.save_initial_setup_draft(
    2::smallint,
    jsonb_build_object('church_profile', jsonb_build_object('church_name', 'Grace Assembly'))
  );
  IF v_res->>'status' <> 'in_progress' OR (v_res->>'current_step')::int <> 2 THEN
    RAISE EXCEPTION 'Draft save did not transition state to in_progress step 2.';
  END IF;

  -- Reject unsafe logo URL.
  v_payload := jsonb_build_object(
    'church_profile', jsonb_build_object(
      'church_name', 'Grace Assembly',
      'email', 'office@grace.example',
      'logo_url', 'javascript:alert(1)'
    ),
    'main_branch', jsonb_build_object('name', 'Central Cathedral', 'code', 'MAIN'),
    'regional_structure', jsonb_build_object(
      'country', 'Sierra Leone',
      'districts', jsonb_build_array(jsonb_build_object('name', 'Western Area'))
    ),
    'system_preferences', jsonb_build_object(
      'base_currency_code', 'SLE',
      'timezone', 'Africa/Freetown',
      'date_format', 'DD/MM/YYYY',
      'financial_year', 2026
    )
  );
  v_failed := false;
  BEGIN
    PERFORM public.complete_initial_church_setup(v_payload, v_idem_key);
  EXCEPTION WHEN invalid_parameter_value THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Unsafe javascript: logo_url must be rejected.';
  END IF;

  -- Reject forbidden admin_profile email change attempt.
  v_failed := false;
  BEGIN
    PERFORM public.complete_initial_church_setup(
      jsonb_set(
        jsonb_set(v_payload, '{church_profile,logo_url}', '"https://cdn.grace.example/logo.png"'::jsonb),
        '{admin_profile}',
        '{"email":"attacker@evil.example"}'::jsonb
      ),
      v_idem_key
    );
  EXCEPTION WHEN invalid_parameter_value THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'admin_profile.email must be rejected.';
  END IF;

  -- Valid completion.
  v_payload := jsonb_build_object(
    'church_profile', jsonb_build_object(
      'church_name', 'Grace Assembly',
      'subtitle', 'Freetown Headquarters',
      'email', 'office@grace.example',
      'phone', '+232 76 000 000',
      'address', '10 Main Street',
      'city', 'Freetown',
      'logo_url', 'https://cdn.grace.example/logo.png',
      'website_url', 'https://grace.example'
    ),
    'main_branch', jsonb_build_object(
      'name', 'Central Cathedral',
      'code', 'MAIN',
      'city', 'Freetown'
    ),
    'regional_structure', jsonb_build_object(
      'country', 'Sierra Leone',
      'districts', jsonb_build_array(
        jsonb_build_object('name', 'Western Area', 'region', 'West'),
        jsonb_build_object('name', 'Southern Region', 'region', 'South')
      ),
      'main_branch_district_name', 'Western Area',
      'structure_notes', 'Two founding districts.'
    ),
    'system_preferences', jsonb_build_object(
      'base_currency_code', 'SLE',
      'timezone', 'Africa/Freetown',
      'date_format', 'DD/MM/YYYY',
      'financial_year', 2026
    ),
    'admin_profile', jsonb_build_object(
      'first_name', 'Jordan',
      'last_name', 'Taylor'
    )
  );

  v_res := public.complete_initial_church_setup(v_payload, v_idem_key);
  IF v_res->>'status' <> 'completed'
     OR (v_res->>'already_completed')::boolean
     OR (v_res->>'financial_period_count')::int <> 12
     OR (v_res->>'district_count')::int < 2 THEN
    RAISE EXCEPTION 'Unexpected completion response: %', v_res;
  END IF;

  v_branch_id := (v_res->>'main_branch_id')::uuid;

  IF NOT private.is_super_admin() THEN
    RAISE EXCEPTION 'Completing administrator must hold super_admin after completion.';
  END IF;
  IF private.is_bootstrap_setup_admin() THEN
    RAISE EXCEPTION 'is_bootstrap_setup_admin() must return false after completion.';
  END IF;

  -- Idempotent replay with same key succeeds cleanly.
  v_res := public.complete_initial_church_setup(v_payload, v_idem_key);
  IF NOT (v_res->>'already_completed')::boolean THEN
    RAISE EXCEPTION 'Idempotent replay must return already_completed = true.';
  END IF;

  -- Re-submitting with a new key or saving a draft after completion is blocked.
  v_failed := false;
  BEGIN
    PERFORM public.complete_initial_church_setup(v_payload, v_other_key);
  EXCEPTION WHEN insufficient_privilege THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Re-running complete_initial_church_setup with a new key must be rejected.';
  END IF;

  v_failed := false;
  BEGIN
    PERFORM public.save_initial_setup_draft(1::smallint, '{}'::jsonb);
  EXCEPTION WHEN insufficient_privilege THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Saving a draft after completion must be rejected.';
  END IF;

  -- Other user cannot replay even with the same key.
  PERFORM set_config('request.jwt.claim.sub', v_other_uid::text, true);
  v_failed := false;
  BEGIN
    PERFORM public.complete_initial_church_setup(v_payload, v_idem_key);
  EXCEPTION WHEN insufficient_privilege THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Another user must not be allowed to replay a completed idempotency key.';
  END IF;

  RESET ROLE;

  -- Verify persisted rows and audit log.
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = v_admin_profile_id
      AND branch_id = v_branch_id
      AND portal_access_status = 'active'
      AND first_name = 'Jordan'
      AND last_name = 'Taylor'
  ) THEN
    RAISE EXCEPTION 'Admin profile was not linked and activated on completion.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.church_settings
    WHERE id = 1
      AND church_name = 'Grace Assembly'
      AND btrim(base_currency_code) = 'SLE'
      AND timezone = 'Africa/Freetown'
      AND date_format = 'DD/MM/YYYY'
  ) THEN
    RAISE EXCEPTION 'church_settings was not persisted as expected.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.audit_logs
    WHERE action = 'system.initial_setup.completed'
      AND actor_profile_id = v_admin_profile_id
      AND branch_id = v_branch_id
  ) THEN
    RAISE EXCEPTION 'Expected audit_logs entry for system.initial_setup.completed was missing.';
  END IF;
END
$lifecycle_checks$;

ROLLBACK;
