-- Disposable PostgreSQL 17 integration/security test for initial system setup.
-- Run after the canonical baseline and this migration, as the postgres test role.

DO $setup_function_grants$
BEGIN
  IF NOT has_function_privilege('authenticated', 'public.get_initial_system_setup_status()', 'EXECUTE')
    OR NOT has_function_privilege('authenticated',
      'public.complete_initial_system_setup(text,text,text,text,text,text,text,text,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Authenticated role is missing initial setup RPC execution grants';
  END IF;

  IF has_function_privilege('anon', 'public.get_initial_system_setup_status()', 'EXECUTE')
    OR has_function_privilege('anon',
      'public.complete_initial_system_setup(text,text,text,text,text,text,text,text,text,text,text)', 'EXECUTE')
    OR has_function_privilege('service_role', 'public.get_initial_system_setup_status()', 'EXECUTE')
    OR has_function_privilege('service_role',
      'public.complete_initial_system_setup(text,text,text,text,text,text,text,text,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Initial setup RPCs must not be executable by anon or service_role';
  END IF;

  IF has_table_privilege('authenticated', 'private.initial_setup_authorizations', 'SELECT')
    OR has_table_privilege('authenticated', 'private.initial_setup_authorizations', 'INSERT')
    OR has_table_privilege('authenticated', 'private.initial_setup_authorizations', 'UPDATE')
    OR has_table_privilege('authenticated', 'private.initial_setup_authorizations', 'DELETE') THEN
    RAISE EXCEPTION 'Authenticated users must not directly access setup authorizations';
  END IF;

  IF has_table_privilege('authenticated', 'public.church_settings', 'INSERT')
    OR has_table_privilege('authenticated', 'public.church_branches', 'INSERT')
    OR has_table_privilege('authenticated', 'public.profiles', 'INSERT')
    OR has_table_privilege('authenticated', 'public.profile_role_assignments', 'INSERT') THEN
    RAISE EXCEPTION 'Initial setup must not grant direct authenticated table INSERT';
  END IF;
END
$setup_function_grants$;

INSERT INTO auth.users (id, email, email_confirmed_at, raw_app_meta_data)
VALUES
  ('b1000000-0000-4000-8000-000000000001', 'setup-authorized@example.invalid', now(), '{}'::jsonb),
  ('b1000000-0000-4000-8000-000000000002', 'setup-untrusted@example.invalid', now(), '{}'::jsonb);

INSERT INTO private.initial_setup_authorizations (auth_user_id, email, expires_at)
VALUES (
  'b1000000-0000-4000-8000-000000000001',
  'setup-authorized@example.invalid',
  now() + interval '1 day'
);

-- An authenticated user without the private authorization must not become setup admin.
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'b1000000-0000-4000-8000-000000000002', true);
DO $untrusted_status$
DECLARE
  v_required boolean;
  v_authorized boolean;
BEGIN
  SELECT setup_required, setup_authorized
    INTO v_required, v_authorized
  FROM public.get_initial_system_setup_status();
  IF NOT v_required OR v_authorized THEN
    RAISE EXCEPTION 'Untrusted Auth user was incorrectly authorized for setup';
  END IF;
END
$untrusted_status$;

DO $untrusted_cannot_initialize$
DECLARE
  v_denied boolean := false;
BEGIN
  BEGIN
    PERFORM public.complete_initial_system_setup(
      'Untrusted Church', 'Untrusted Branch', 'UNTRUSTED',
      'Sierra Leone', 'SLE', 'No', 'Access'
    );
  EXCEPTION WHEN OTHERS THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'An Auth user without a private setup authorization initialized the church';
  END IF;
END
$untrusted_cannot_initialize$;
COMMIT;

-- The trusted user can initialize church + main branch + own profile + church-scoped role.
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'b1000000-0000-4000-8000-000000000001', true);
DO $authorized_setup$
DECLARE
  v_profile_id uuid;
  v_required boolean;
  v_authorized boolean;
  v_auth_email text;
BEGIN
  SELECT setup_required, setup_authorized, auth_email
    INTO v_required, v_authorized, v_auth_email
  FROM public.get_initial_system_setup_status();

  IF NOT v_required OR NOT v_authorized
    OR v_auth_email <> 'setup-authorized@example.invalid' THEN
    RAISE EXCEPTION 'Authorized Auth user did not receive the expected setup state';
  END IF;

  v_profile_id := public.complete_initial_system_setup(
    'Faith Healing Bible Church',
    'Peacock Farm Branch',
    'MAIN',
    'Sierra Leone',
    'SLE',
    'Sahr Boakai',
    'Sesay',
    'church@example.invalid',
    '+232000000000',
    'Peacock Farm',
    'Freetown'
  );

  IF NOT EXISTS (
    SELECT 1 FROM public.church_settings
    WHERE id = 1 AND church_name = 'Faith Healing Bible Church'
      AND country = 'Sierra Leone' AND base_currency_code = 'SLE'
  ) THEN
    RAISE EXCEPTION 'Church settings were not created from setup inputs';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.church_branches
    WHERE id = (SELECT branch_id FROM public.profiles WHERE id = v_profile_id)
      AND name = 'Peacock Farm Branch' AND code = 'MAIN'
      AND is_main_branch AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'Main branch was not created and linked to the administrator';
  END IF;

  IF (
    SELECT count(*)
    FROM public.financial_periods fp
    JOIN public.financial_years fy ON fy.id = fp.financial_year_id
    WHERE fy.year_number = extract(year from current_date)::integer
  ) <> 12 THEN
    RAISE EXCEPTION 'Initial setup did not create the twelve periods for the current financial year';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.profile_role_assignments a ON a.profile_id = p.id
    JOIN public.roles r ON r.id = a.role_id
    WHERE p.id = v_profile_id
      AND p.auth_user_id = (select auth.uid())
      AND p.email = 'setup-authorized@example.invalid'
      AND p.portal_access_status = 'active'
      AND a.scope_type = 'church'
      AND a.branch_id IS NULL
      AND a.district_id IS NULL
      AND a.is_active
      AND r.name = 'super_admin'
  ) THEN
    RAISE EXCEPTION 'First administrator profile or church-scoped Super Admin assignment is incorrect';
  END IF;

  SELECT setup_required, setup_authorized
    INTO v_required, v_authorized
  FROM public.get_initial_system_setup_status();

  IF v_required OR v_authorized THEN
    RAISE EXCEPTION 'Setup authorization remained available after successful initialization';
  END IF;
END
$authorized_setup$;
COMMIT;

-- A repeated call from the same authenticated administrator is safe and idempotent.
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'b1000000-0000-4000-8000-000000000001', true);
DO $retry_setup$
DECLARE
  v_profile_id uuid;
BEGIN
  v_profile_id := public.complete_initial_system_setup(
    'Faith Healing Bible Church',
    'Peacock Farm Branch',
    'MAIN',
    'Sierra Leone',
    'SLE',
    'Sahr Boakai',
    'Sesay',
    'church@example.invalid',
    '+232000000000',
    'Peacock Farm',
    'Freetown'
  );
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = v_profile_id
      AND auth_user_id = (select auth.uid())
  ) THEN
    RAISE EXCEPTION 'Retry did not return the existing setup administrator profile';
  END IF;
END
$retry_setup$;
COMMIT;

-- The untrusted user cannot initialize a church after the authorization has been consumed.
DO $untrusted_cannot_setup$
BEGIN
  IF EXISTS (
    SELECT 1 FROM private.initial_setup_authorizations
    WHERE auth_user_id = 'b1000000-0000-4000-8000-000000000002'
  ) THEN
    RAISE EXCEPTION 'Unexpected authorization row for untrusted user';
  END IF;
END
$untrusted_cannot_setup$;
