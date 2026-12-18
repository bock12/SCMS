-- SCMS Phase 1: Trusted first-administrator bootstrap template (ADR-0003).
--
-- Workflow:
--   1. Apply `supabase/baseline/full_schema_install.sql` on a fresh Supabase DB.
--   2. In Supabase Dashboard -> Authentication -> Users, create or invite the
--      first administrator account, then copy its User UID (UUID) and email.
--   3. Replace ALL required placeholder values below (and optionally fill in
--      editable initial church defaults for the 6-step onboarding wizard).
--   4. Execute this script once via the Supabase SQL Editor or `psql`.
--   5. Have the administrator sign in to SCMS; they will be redirected to the
--      onboarding wizard (`/setup`) to finish church configuration and unlock
--      the dashboard.
--
-- Security guarantees:
--   - Refuses to run if required placeholders remain.
--   - Refuses to run if initial setup is already completed or another active
--     super_admin already exists.
--   - Refuses to run if the supplied Auth UUID does not exist or its email does
--     not match `auth.users.email`.
--   - Does NOT assign the `super_admin` role yet; leaves the profile in a
--     pending setup-only state (`branch_id = NULL`, `portal_access_status =
--     'invited'`) until `complete_initial_church_setup()` commits atomically.
--   - Keeps personal and church details out of shared application code so SCMS
--     remains reusable for any installation.

begin;

do $bootstrap_first_admin$
declare
  -- REQUIRED: Replace all four values below before executing.
  v_auth_user_id_text text := 'REPLACE-WITH-AUTH-USER-UUID';
  v_email text := 'replace-with-admin@example.com';
  v_first_name text := 'REPLACE_FIRST_NAME';
  v_last_name text := 'REPLACE_LAST_NAME';
  v_phone text := '';

  -- OPTIONAL: Editable default values pre-filled inside the onboarding wizard.
  -- Leave blank to start with empty fields in the wizard.
  v_initial_draft jsonb := jsonb_build_object(
    'church_profile', jsonb_build_object(
      'church_name', '',
      'subtitle', '',
      'senior_pastor_name', '',
      'email', '',
      'phone', '',
      'address', '',
      'city', '',
      'website_url', '',
      'mission', ''
    ),
    'main_branch', jsonb_build_object(
      'name', '',
      'code', 'MAIN',
      'address', '',
      'city', '',
      'state_or_region', '',
      'phone', '',
      'email', ''
    ),
    'regional_structure', jsonb_build_object(
      'country', '',
      'districts', '[]'::jsonb,
      'main_branch_district_name', '',
      'structure_notes', ''
    ),
    'system_preferences', jsonb_build_object(
      'base_currency_code', 'SLE',
      'timezone', 'Africa/Freetown',
      'date_format', 'DD/MM/YYYY',
      'financial_year', extract(year from current_date)::integer
    )
  );

  v_auth_user_id uuid;
  v_auth_email text;
  v_normalized_email text;
  v_profile_id uuid;
  v_setup public.system_installation_setup%rowtype;
begin
  if v_auth_user_id_text ilike '%REPLACE%'
     or v_email ilike '%replace%'
     or lower(btrim(v_email)) like '%@example.com'
     or v_first_name ilike 'REPLACE%'
     or v_last_name ilike 'REPLACE%'
     or btrim(v_first_name) = ''
     or btrim(v_last_name) = '' then
    raise exception 'Edit all required placeholder values in first-admin-bootstrap.template.sql before running.';
  end if;

  v_auth_user_id := v_auth_user_id_text::uuid;
  v_normalized_email := lower(btrim(v_email));

  select lower(btrim(coalesce(email, '')))
    into v_auth_email
  from auth.users
  where id = v_auth_user_id;

  if not found then
    raise exception 'No auth.users row exists for UUID %. Create the user in Supabase Auth first.', v_auth_user_id;
  end if;

  if v_auth_email <> v_normalized_email then
    raise exception 'Supplied email (%) does not match auth.users.email for UUID %.', v_normalized_email, v_auth_user_id;
  end if;

  -- Ensure singleton row exists and lock it.
  insert into public.system_installation_setup (id, status, current_step, draft_payload)
  values (1, 'pending_admin', 1, '{}'::jsonb)
  on conflict (id) do nothing;

  select *
    into v_setup
  from public.system_installation_setup
  where id = 1
  for update;

  if v_setup.status = 'completed' or v_setup.completed_at is not null then
    raise exception 'Initial church setup is already completed. This bootstrap script can only run once on an uninitialized installation.';
  end if;

  if v_setup.bootstrap_auth_user_id is not null
     and v_setup.bootstrap_auth_user_id <> v_auth_user_id then
    raise exception 'A different installation administrator (%) is already provisioned. Clear or complete that setup explicitly before changing it.', v_setup.bootstrap_auth_user_id;
  end if;

  if exists (
    select 1
    from public.profile_role_assignments pra
    join public.roles r on r.id = pra.role_id
    where r.name = 'super_admin'
      and pra.is_active = true
      and (pra.expires_at is null or pra.expires_at > now())
  ) then
    raise exception 'An active super_admin role assignment already exists. This bootstrap script is for initial setup only.';
  end if;

  -- Create or update the pending first-administrator profile (no branch or role yet).
  select id
    into v_profile_id
  from public.profiles
  where auth_user_id = v_auth_user_id
  limit 1;

  if v_profile_id is null then
    insert into public.profiles (
      auth_user_id,
      branch_id,
      first_name,
      last_name,
      email,
      phone,
      membership_status,
      record_status,
      portal_access_status
    )
    values (
      v_auth_user_id,
      null,
      btrim(v_first_name),
      btrim(v_last_name),
      v_normalized_email,
      nullif(btrim(v_phone), ''),
      'active',
      'active',
      'invited'
    )
    returning id into v_profile_id;
  else
    update public.profiles
    set first_name = btrim(v_first_name),
        last_name = btrim(v_last_name),
        email = v_normalized_email,
        phone = coalesce(nullif(btrim(v_phone), ''), phone),
        record_status = 'active',
        portal_access_status = 'invited',
        updated_at = now()
    where id = v_profile_id;
  end if;

  update public.system_installation_setup
  set status = case when status = 'in_progress' then 'in_progress' else 'pending_setup' end,
      bootstrap_auth_user_id = v_auth_user_id,
      bootstrap_profile_id = v_profile_id,
      draft_payload = case
        when v_setup.status = 'in_progress' and v_setup.draft_payload <> '{}'::jsonb then v_setup.draft_payload
        else v_initial_draft
      end,
      provisioned_at = coalesce(v_setup.provisioned_at, now()),
      updated_at = now()
  where id = 1;

  insert into public.audit_logs (
    actor_profile_id,
    action,
    entity_type,
    entity_id,
    branch_id,
    details
  )
  values (
    v_profile_id,
    'system.bootstrap_admin.provisioned',
    'profile',
    v_profile_id,
    null,
    jsonb_build_object(
      'auth_user_id', v_auth_user_id,
      'email', v_normalized_email,
      'note', 'Pending setup-only authority granted; super_admin is assigned upon onboarding completion.'
    )
  );

  raise notice 'Provisioned pending installation administrator profile % for Auth user %. Have them sign in to complete /setup.', v_profile_id, v_auth_user_id;
end
$bootstrap_first_admin$;

commit;
