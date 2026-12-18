-- Secure, one-time initial SCMS system setup.
-- The first Auth identity is provisioned out-of-band by a trusted project operator.
-- A matching private authorization allows that signed-in user to initialize the
-- church and receive the first church-scoped Super Admin assignment.

begin;

create table if not exists private.initial_setup_authorizations (
  auth_user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  expires_at timestamptz not null default (now() + interval '7 days'),
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint initial_setup_authorizations_email_normalized
    check (email = lower(btrim(email)) and length(email) between 3 and 320)
);

revoke all on table private.initial_setup_authorizations from public, anon, authenticated, service_role;

create or replace function public.get_initial_system_setup_status()
returns table (
  setup_required boolean,
  setup_authorized boolean,
  auth_email text
)
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_auth_user_id uuid := (select auth.uid());
  v_auth_email text;
  v_setup_required boolean;
  v_authorized boolean;
begin
  if v_auth_user_id is null then
    raise exception 'Authentication required';
  end if;

  select lower(btrim(u.email))
    into v_auth_email
  from auth.users u
  where u.id = v_auth_user_id
    and u.email_confirmed_at is not null;

  select not exists (
    select 1 from public.church_settings cs where cs.id = 1
  ) into v_setup_required;

  select exists (
    select 1
    from private.initial_setup_authorizations a
    where a.auth_user_id = v_auth_user_id
      and a.email = v_auth_email
      and a.consumed_at is null
      and a.expires_at > now()
  ) into v_authorized;

  return query
  select
    v_setup_required,
    (v_setup_required and v_authorized),
    case when v_authorized then v_auth_email else null end;
end;
$fn$;

revoke all on function public.get_initial_system_setup_status() from public, anon, authenticated, service_role;
grant execute on function public.get_initial_system_setup_status() to authenticated;

create or replace function public.complete_initial_system_setup(
  p_church_name text,
  p_main_branch_name text,
  p_main_branch_code text,
  p_country text,
  p_base_currency_code text,
  p_admin_first_name text,
  p_admin_last_name text,
  p_church_email text default null,
  p_church_phone text default null,
  p_church_address text default null,
  p_church_city text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_auth_user_id uuid := (select auth.uid());
  v_auth_email text;
  v_profile_id uuid;
  v_branch_id uuid;
  v_role_id uuid;
  v_currency_code char(3);
  v_church_name text := btrim(coalesce(p_church_name, ''));
  v_branch_name text := btrim(coalesce(p_main_branch_name, ''));
  v_branch_code text := upper(btrim(coalesce(p_main_branch_code, '')));
  v_country text := btrim(coalesce(p_country, ''));
  v_first_name text := btrim(coalesce(p_admin_first_name, ''));
  v_last_name text := btrim(coalesce(p_admin_last_name, ''));
begin
  if v_auth_user_id is null then
    raise exception 'Authentication required';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('scms_initial_system_setup'));

  select lower(btrim(u.email))
    into v_auth_email
  from auth.users u
  where u.id = v_auth_user_id
    and u.email_confirmed_at is not null;

  if v_auth_email is null then
    raise exception 'A confirmed Supabase Auth account is required';
  end if;

  -- Safe retry after a successful transaction whose response was lost.
  if exists (select 1 from public.church_settings cs where cs.id = 1) then
    select p.id
      into v_profile_id
    from public.profiles p
    join public.profile_role_assignments pra on pra.profile_id = p.id
    join public.roles r on r.id = pra.role_id
    where p.auth_user_id = v_auth_user_id
      and pra.scope_type = 'church'
      and pra.is_active
      and (pra.expires_at is null or pra.expires_at > now())
      and r.name = 'super_admin'
      and r.is_active
    limit 1;

    if v_profile_id is not null then
      return v_profile_id;
    end if;

    raise exception 'Initial church setup has already been completed';
  end if;

  if not exists (
    select 1
    from private.initial_setup_authorizations a
    where a.auth_user_id = v_auth_user_id
      and a.email = v_auth_email
      and a.consumed_at is null
      and a.expires_at > now()
  ) then
    raise exception 'This Auth account is not authorized for initial system setup';
  end if;

  if exists (select 1 from public.profiles p where p.auth_user_id = v_auth_user_id) then
    raise exception 'This Auth account is already linked to a church profile';
  end if;

  if length(v_church_name) not between 2 and 160
     or length(v_branch_name) not between 2 and 120
     or v_branch_code !~ '^[A-Z0-9][A-Z0-9_-]{1,19}$'
     or length(v_country) not between 2 and 100
     or length(v_first_name) not between 1 and 100
     or length(v_last_name) not between 1 and 100 then
    raise exception 'Complete all required church, branch, and administrator fields with valid values';
  end if;

  if btrim(coalesce(p_base_currency_code, '')) !~ '^[A-Za-z]{3}
    select 1 from public.currencies c
    where c.code = v_currency_code and c.is_active
  ) then
    raise exception 'Select an active three-letter base currency';
  end if;

  select id into v_role_id
  from public.roles
  where name = 'super_admin' and is_active
  limit 1;

  if v_role_id is null then
    raise exception 'The active Super Admin role is unavailable';
  end if;

  insert into public.church_settings (
    id, church_name, email, phone, address, city, country, base_currency_code
  )
  values (
    1,
    v_church_name,
    nullif(lower(btrim(coalesce(p_church_email, ''))), ''),
    nullif(btrim(coalesce(p_church_phone, '')), ''),
    nullif(btrim(coalesce(p_church_address, '')), ''),
    nullif(btrim(coalesce(p_church_city, '')), ''),
    v_country,
    v_currency_code
  );

  insert into public.church_branches (
    name, code, country, is_main_branch, status,
    address, city, phone, email
  )
  values (
    v_branch_name,
    v_branch_code,
    v_country,
    true,
    'active',
    nullif(btrim(coalesce(p_church_address, '')), ''),
    nullif(btrim(coalesce(p_church_city, '')), ''),
    nullif(btrim(coalesce(p_church_phone, '')), ''),
    nullif(lower(btrim(coalesce(p_church_email, ''))), '')
  )
  returning id into v_branch_id;

  insert into public.profiles (
    auth_user_id, branch_id, first_name, last_name, email,
    membership_status, record_status, portal_access_status
  )
  values (
    v_auth_user_id, v_branch_id, v_first_name, v_last_name, v_auth_email,
    'active', 'active', 'active'
  )
  returning id into v_profile_id;

  insert into public.profile_role_assignments (
    profile_id, role_id, scope_type, branch_id, district_id,
    assigned_at, expires_at, is_active
  )
  values (
    v_profile_id, v_role_id, 'church', null, null,
    now(), null, true
  );

  update private.initial_setup_authorizations
  set consumed_at = now()
  where auth_user_id = v_auth_user_id
    and consumed_at is null;

  return v_profile_id;
end;
$fn$;

revoke all on function public.complete_initial_system_setup(
  text, text, text, text, text, text, text, text, text, text, text
) from public, anon, authenticated, service_role;
grant execute on function public.complete_initial_system_setup(
  text, text, text, text, text, text, text, text, text, text, text
) to authenticated;

commit;
 then
    raise exception 'Select an active three-letter base currency';
  end if;
  v_currency_code := upper(btrim(p_base_currency_code))::char(3);

  if nullif(btrim(coalesce(p_church_email, '')), '') is not null
     and btrim(p_church_email) !~* '^[A-Z0-9.!#$%&''*+/=?^_`{|}~-]+@[A-Z0-9.-]+\\.[A-Z]{2,}
    select 1 from public.currencies c
    where c.code = v_currency_code and c.is_active
  ) then
    raise exception 'Select an active three-letter base currency';
  end if;

  select id into v_role_id
  from public.roles
  where name = 'super_admin' and is_active
  limit 1;

  if v_role_id is null then
    raise exception 'The active Super Admin role is unavailable';
  end if;

  insert into public.church_settings (
    id, church_name, email, phone, address, city, country, base_currency_code
  )
  values (
    1,
    v_church_name,
    nullif(lower(btrim(coalesce(p_church_email, ''))), ''),
    nullif(btrim(coalesce(p_church_phone, '')), ''),
    nullif(btrim(coalesce(p_church_address, '')), ''),
    nullif(btrim(coalesce(p_church_city, '')), ''),
    v_country,
    v_currency_code
  );

  insert into public.church_branches (
    name, code, country, is_main_branch, status,
    address, city, phone, email
  )
  values (
    v_branch_name,
    v_branch_code,
    v_country,
    true,
    'active',
    nullif(btrim(coalesce(p_church_address, '')), ''),
    nullif(btrim(coalesce(p_church_city, '')), ''),
    nullif(btrim(coalesce(p_church_phone, '')), ''),
    nullif(lower(btrim(coalesce(p_church_email, ''))), '')
  )
  returning id into v_branch_id;

  insert into public.profiles (
    auth_user_id, branch_id, first_name, last_name, email,
    membership_status, record_status, portal_access_status
  )
  values (
    v_auth_user_id, v_branch_id, v_first_name, v_last_name, v_auth_email,
    'active', 'active', 'active'
  )
  returning id into v_profile_id;

  insert into public.profile_role_assignments (
    profile_id, role_id, scope_type, branch_id, district_id,
    assigned_at, expires_at, is_active
  )
  values (
    v_profile_id, v_role_id, 'church', null, null,
    now(), null, true
  );

  update private.initial_setup_authorizations
  set consumed_at = now()
  where auth_user_id = v_auth_user_id
    and consumed_at is null;

  return v_profile_id;
end;
$fn$;

revoke all on function public.complete_initial_system_setup(
  text, text, text, text, text, text, text, text, text, text, text
) from public, anon, authenticated, service_role;
grant execute on function public.complete_initial_system_setup(
  text, text, text, text, text, text, text, text, text, text, text
) to authenticated;

commit;
 then
    raise exception 'Enter a valid church contact email address';
  end if;

  if not exists (
    select 1 from public.currencies c
    where c.code = v_currency_code and c.is_active
  ) then
    raise exception 'Select an active three-letter base currency';
  end if;

  select id into v_role_id
  from public.roles
  where name = 'super_admin' and is_active
  limit 1;

  if v_role_id is null then
    raise exception 'The active Super Admin role is unavailable';
  end if;

  insert into public.church_settings (
    id, church_name, email, phone, address, city, country, base_currency_code
  )
  values (
    1,
    v_church_name,
    nullif(lower(btrim(coalesce(p_church_email, ''))), ''),
    nullif(btrim(coalesce(p_church_phone, '')), ''),
    nullif(btrim(coalesce(p_church_address, '')), ''),
    nullif(btrim(coalesce(p_church_city, '')), ''),
    v_country,
    v_currency_code
  );

  insert into public.church_branches (
    name, code, country, is_main_branch, status,
    address, city, phone, email
  )
  values (
    v_branch_name,
    v_branch_code,
    v_country,
    true,
    'active',
    nullif(btrim(coalesce(p_church_address, '')), ''),
    nullif(btrim(coalesce(p_church_city, '')), ''),
    nullif(btrim(coalesce(p_church_phone, '')), ''),
    nullif(lower(btrim(coalesce(p_church_email, ''))), '')
  )
  returning id into v_branch_id;

  insert into public.profiles (
    auth_user_id, branch_id, first_name, last_name, email,
    membership_status, record_status, portal_access_status
  )
  values (
    v_auth_user_id, v_branch_id, v_first_name, v_last_name, v_auth_email,
    'active', 'active', 'active'
  )
  returning id into v_profile_id;

  insert into public.profile_role_assignments (
    profile_id, role_id, scope_type, branch_id, district_id,
    assigned_at, expires_at, is_active
  )
  values (
    v_profile_id, v_role_id, 'church', null, null,
    now(), null, true
  );

  update private.initial_setup_authorizations
  set consumed_at = now()
  where auth_user_id = v_auth_user_id
    and consumed_at is null;

  return v_profile_id;
end;
$fn$;

revoke all on function public.complete_initial_system_setup(
  text, text, text, text, text, text, text, text, text, text, text
) from public, anon, authenticated, service_role;
grant execute on function public.complete_initial_system_setup(
  text, text, text, text, text, text, text, text, text, text, text
) to authenticated;

commit;
