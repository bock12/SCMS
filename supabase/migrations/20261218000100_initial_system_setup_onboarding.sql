-- ADR-0003: Initial system setup and permanent church onboarding architecture.
--
-- Separates identity establishment (Supabase Auth + trusted Phase 1 bootstrap)
-- from church configuration (6-step onboarding wizard + atomic RPC):
--   1. Adds singleton `public.system_installation_setup` (direct access revoked).
--   2. Adds `timezone`, `date_format`, `financial_year_start_month`, and
--      `regional_structure_notes` columns to `public.church_settings`.
--   3. Seeds common ISO 4217 currencies into `public.currencies` (keeping SLE).
--   4. Adds `scms-public-branding` storage bucket (raster PNG/JPG/WebP, 2 MiB)
--      writable only by the pending bootstrap admin or an active super_admin.
--   5. Adds `SECURITY DEFINER` RPCs (`set search_path = ''`, authenticated only):
--        - `public.get_initial_setup_status()`
--        - `public.save_initial_setup_draft(smallint, jsonb)`
--        - `public.complete_initial_church_setup(jsonb, uuid)`
--   6. Marks already-initialized installations (church_settings + active main
--      branch + active church-scoped super_admin) as `completed` automatically.

begin;

-- -----------------------------------------------------------------------------
-- 1. Extend public.church_settings and seed common ISO 4217 currencies
-- -----------------------------------------------------------------------------
alter table public.church_settings
  add column if not exists timezone text not null default 'UTC',
  add column if not exists date_format text not null default 'DD/MM/YYYY',
  add column if not exists financial_year_start_month smallint not null default 1,
  add column if not exists regional_structure_notes text;

do $church_settings_constraints$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'church_settings_date_format_check'
      and conrelid = 'public.church_settings'::regclass
  ) then
    alter table public.church_settings
      add constraint church_settings_date_format_check
      check (date_format in ('DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'));
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'church_settings_fy_start_month_check'
      and conrelid = 'public.church_settings'::regclass
  ) then
    alter table public.church_settings
      add constraint church_settings_fy_start_month_check
      check (financial_year_start_month between 1 and 12);
  end if;
end
$church_settings_constraints$;

insert into public.currencies (code, name, symbol, minor_units, is_active)
values
  ('SLE', 'Sierra Leonean Leone', 'Le', 2, true),
  ('USD', 'US Dollar', '$', 2, true),
  ('GBP', 'British Pound Sterling', '£', 2, true),
  ('EUR', 'Euro', '€', 2, true),
  ('GHS', 'Ghanaian Cedi', 'GH₵', 2, true),
  ('NGN', 'Nigerian Naira', '₦', 2, true),
  ('LRD', 'Liberian Dollar', 'L$', 2, true),
  ('GMD', 'Gambian Dalasi', 'D', 2, true),
  ('XOF', 'West African CFA Franc', 'CFA', 0, true),
  ('KES', 'Kenyan Shilling', 'KSh', 2, true),
  ('ZAR', 'South African Rand', 'R', 2, true),
  ('CAD', 'Canadian Dollar', 'CA$', 2, true),
  ('AUD', 'Australian Dollar', 'A$', 2, true)
on conflict (code) do nothing;

-- -----------------------------------------------------------------------------
-- 2. Singleton installation setup state table (no direct client access)
-- -----------------------------------------------------------------------------
create table if not exists public.system_installation_setup (
  id smallint primary key default 1 check (id = 1),
  status text not null default 'pending_admin'
    check (status in ('pending_admin', 'pending_setup', 'in_progress', 'completed')),
  bootstrap_auth_user_id uuid unique,
  bootstrap_profile_id uuid unique references public.profiles(id) on delete set null,
  current_step smallint not null default 1 check (current_step between 1 and 6),
  draft_payload jsonb not null default '{}'::jsonb
    check (jsonb_typeof(draft_payload) = 'object'),
  last_idempotency_key uuid,
  provisioned_at timestamptz,
  completed_at timestamptz,
  completed_by_profile_id uuid references public.profiles(id) on delete set null,
  completed_by_auth_user_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint system_installation_setup_completed_timestamp
    check (
      (status = 'completed' and completed_at is not null)
      or (status <> 'completed' and completed_at is null)
    )
);

alter table public.system_installation_setup enable row level security;
revoke all on table public.system_installation_setup from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Private helpers for bootstrap check, key allowlists, and URL safety
-- -----------------------------------------------------------------------------
create or replace function private.is_bootstrap_setup_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $fn$
  select (select auth.uid()) is not null
    and exists (
      select 1
      from public.system_installation_setup s
      join public.profiles p on p.id = s.bootstrap_profile_id
      where s.id = 1
        and s.status in ('pending_setup', 'in_progress')
        and s.completed_at is null
        and s.bootstrap_auth_user_id = (select auth.uid())
        and p.auth_user_id = (select auth.uid())
        and p.record_status = 'active'
        and p.portal_access_status in ('invited', 'active')
    );
$fn$;

revoke all on function private.is_bootstrap_setup_admin() from public, anon, authenticated;
grant execute on function private.is_bootstrap_setup_admin() to authenticated;

create or replace function private.setup_has_only_allowed_keys(
  p_obj jsonb,
  p_allowed text[]
)
returns boolean
language sql
immutable
set search_path = ''
as $fn$
  select p_obj is not null
    and jsonb_typeof(p_obj) = 'object'
    and not exists (
      select 1
      from jsonb_object_keys(p_obj) as k
      where not (k = any(p_allowed))
    );
$fn$;

revoke all on function private.setup_has_only_allowed_keys(jsonb, text[]) from public, anon, authenticated;

create or replace function private.is_safe_setup_url(
  p_url text,
  p_allow_local_branding boolean default false
)
returns boolean
language plpgsql
immutable
set search_path = ''
as $fn$
declare
  v_trimmed text;
  v_authority text;
begin
  v_trimmed := btrim(coalesce(p_url, ''));
  if v_trimmed = '' or char_length(v_trimmed) > 500 then
    return false;
  end if;
  if v_trimmed ~ '[\s[:cntrl:]<>"''\\]' then
    return false;
  end if;
  if v_trimmed ~* '^https://' then
    v_authority := split_part(substr(v_trimmed, 9), '/', 1);
    if v_authority = '' or position('@' in v_authority) > 0 then
      return false;
    end if;
    return v_authority ~* '^[a-z0-9-]+(\.[a-z0-9-]+)+(:[0-9]{1,5})?$';
  end if;
  if p_allow_local_branding then
    return v_trimmed ~* '^http://(127\.0\.0\.1|localhost)(:[0-9]{1,5})?/storage/v1/object/public/scms-public-branding/logo/[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$';
  end if;
  return false;
end;
$fn$;

revoke all on function private.is_safe_setup_url(text, boolean) from public, anon, authenticated;

create or replace function private.is_valid_setup_email(p_email text)
returns boolean
language sql
immutable
set search_path = ''
as $fn$
  select btrim(coalesce(p_email, '')) <> ''
    and char_length(btrim(p_email)) <= 160
    and btrim(p_email) ~* '^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]{2,}$';
$fn$;

revoke all on function private.is_valid_setup_email(text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. Public branding storage bucket (raster logos only, max 2 MiB)
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'scms-public-branding',
  'scms-public-branding',
  true,
  2097152,
  array['image/png', 'image/jpeg', 'image/webp']::text[]
)
on conflict (id) do update
set name = excluded.name,
    public = true,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists scms_public_branding_read on storage.objects;
create policy scms_public_branding_read
on storage.objects for select
to anon, authenticated
using (bucket_id = 'scms-public-branding');

drop policy if exists scms_public_branding_insert on storage.objects;
create policy scms_public_branding_insert
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'scms-public-branding'
  and name ~ '^logo/[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$'
  and (private.is_super_admin() or private.is_bootstrap_setup_admin())
);

drop policy if exists scms_public_branding_delete on storage.objects;
create policy scms_public_branding_delete
on storage.objects for delete
to authenticated
using (
  bucket_id = 'scms-public-branding'
  and (private.is_super_admin() or private.is_bootstrap_setup_admin())
);

-- -----------------------------------------------------------------------------
-- 5. Backfill singleton state for fresh vs. already-initialized databases
-- -----------------------------------------------------------------------------
do $setup_backfill$
declare
  v_existing_admin_profile_id uuid;
  v_existing_admin_auth_id uuid;
  v_has_church boolean;
  v_has_main_branch boolean;
begin
  if exists (select 1 from public.system_installation_setup where id = 1) then
    return;
  end if;

  select exists (
    select 1
    from public.church_settings
    where id = 1
      and length(btrim(church_name)) > 0
      and church_name not ilike '%REPLACE%'
  ) into v_has_church;

  select exists (
    select 1
    from public.church_branches
    where is_main_branch = true
      and status = 'active'
  ) into v_has_main_branch;

  select p.id, p.auth_user_id
    into v_existing_admin_profile_id, v_existing_admin_auth_id
  from public.profile_role_assignments pra
  join public.roles r on r.id = pra.role_id
  join public.profiles p on p.id = pra.profile_id
  where r.name = 'super_admin'
    and r.is_active = true
    and pra.scope_type = 'church'
    and pra.is_active = true
    and (pra.expires_at is null or pra.expires_at > now())
    and p.record_status = 'active'
    and p.portal_access_status = 'active'
    and p.auth_user_id is not null
  order by pra.assigned_at asc
  limit 1;

  if v_has_church and v_has_main_branch and v_existing_admin_profile_id is not null then
    insert into public.system_installation_setup (
      id,
      status,
      bootstrap_auth_user_id,
      bootstrap_profile_id,
      current_step,
      draft_payload,
      provisioned_at,
      completed_at,
      completed_by_profile_id,
      completed_by_auth_user_id
    )
    values (
      1,
      'completed',
      v_existing_admin_auth_id,
      v_existing_admin_profile_id,
      6,
      '{}'::jsonb,
      now(),
      now(),
      v_existing_admin_profile_id,
      v_existing_admin_auth_id
    );
  else
    insert into public.system_installation_setup (id, status, current_step, draft_payload)
    values (1, 'pending_admin', 1, '{}'::jsonb);
  end if;
end
$setup_backfill$;

-- -----------------------------------------------------------------------------
-- 6. Public RPC: get_initial_setup_status()
-- -----------------------------------------------------------------------------
create or replace function public.get_initial_setup_status()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_auth_uid uuid;
  v_setup public.system_installation_setup%rowtype;
  v_profile public.profiles%rowtype;
  v_is_bootstrap_admin boolean := false;
  v_currencies jsonb;
begin
  v_auth_uid := (select auth.uid());
  if v_auth_uid is null then
    raise exception 'Authentication required.'
      using errcode = '42501';
  end if;

  select *
    into v_setup
  from public.system_installation_setup
  where id = 1;

  if not found then
    return jsonb_build_object(
      'status', 'pending',
      'is_completed', false,
      'is_bootstrap_admin', false,
      'requires_setup', true
    );
  end if;

  if v_setup.status = 'completed' and v_setup.completed_at is not null then
    return jsonb_build_object(
      'status', 'completed',
      'is_completed', true,
      'is_bootstrap_admin', false,
      'requires_setup', false,
      'completed_at', v_setup.completed_at
    );
  end if;

  if v_setup.status in ('pending_setup', 'in_progress')
     and v_setup.bootstrap_auth_user_id = v_auth_uid
     and v_setup.bootstrap_profile_id is not null then
    select *
      into v_profile
    from public.profiles
    where id = v_setup.bootstrap_profile_id
      and auth_user_id = v_auth_uid
      and record_status = 'active'
      and portal_access_status in ('invited', 'active')
    limit 1;

    if v_profile.id is not null then
      v_is_bootstrap_admin := true;
    end if;
  end if;

  if not v_is_bootstrap_admin then
    -- Do not reveal whether a bootstrap admin exists, their identity, or draft data.
    return jsonb_build_object(
      'status', 'pending',
      'is_completed', false,
      'is_bootstrap_admin', false,
      'requires_setup', true
    );
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'code', btrim(c.code),
        'name', c.name,
        'symbol', coalesce(c.symbol, btrim(c.code)),
        'minor_units', c.minor_units
      )
      order by case when btrim(c.code) = 'SLE' then 0 else 1 end, btrim(c.code) asc
    ),
    '[]'::jsonb
  )
    into v_currencies
  from public.currencies c
  where c.is_active = true;

  return jsonb_build_object(
    'status', v_setup.status,
    'is_completed', false,
    'is_bootstrap_admin', true,
    'requires_setup', true,
    'current_step', least(greatest(v_setup.current_step, 1), 5),
    'draft_payload', coalesce(v_setup.draft_payload, '{}'::jsonb),
    'updated_at', v_setup.updated_at,
    'admin_profile', jsonb_build_object(
      'profile_id', v_profile.id,
      'first_name', v_profile.first_name,
      'last_name', v_profile.last_name,
      'email', coalesce(v_profile.email, ''),
      'phone', coalesce(v_profile.phone, '')
    ),
    'available_currencies', v_currencies
  );
end;
$fn$;

revoke all on function public.get_initial_setup_status() from public, anon, authenticated;
grant execute on function public.get_initial_setup_status() to authenticated;

-- -----------------------------------------------------------------------------
-- 7. Public RPC: save_initial_setup_draft(p_step, p_draft)
-- -----------------------------------------------------------------------------
create or replace function public.save_initial_setup_draft(
  p_step smallint,
  p_draft jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_auth_uid uuid;
  v_setup public.system_installation_setup%rowtype;
  v_step smallint;
  v_updated_at timestamptz;
begin
  v_auth_uid := (select auth.uid());
  if v_auth_uid is null then
    raise exception 'Authentication required.'
      using errcode = '42501';
  end if;

  select *
    into v_setup
  from public.system_installation_setup
  where id = 1
  for update;

  if not found then
    raise exception 'Installation setup state is not initialized.'
      using errcode = '42501';
  end if;

  if v_setup.status = 'completed' or v_setup.completed_at is not null then
    raise exception 'Initial church setup has already been completed and is locked.'
      using errcode = '42501';
  end if;

  if v_setup.status not in ('pending_setup', 'in_progress')
     or v_setup.bootstrap_auth_user_id is distinct from v_auth_uid
     or not private.is_bootstrap_setup_admin() then
    raise exception 'Only the provisioned installation administrator can save setup drafts.'
      using errcode = '42501';
  end if;

  if p_draft is null or jsonb_typeof(p_draft) <> 'object' then
    raise exception 'Setup draft must be a JSON object.'
      using errcode = '22023';
  end if;

  if octet_length(p_draft::text) > 32768 then
    raise exception 'Setup draft exceeds the maximum allowed size.'
      using errcode = '22023';
  end if;

  if not private.setup_has_only_allowed_keys(
    p_draft,
    array['church_profile', 'main_branch', 'regional_structure', 'system_preferences', 'admin_profile']
  ) then
    raise exception 'Setup draft contains unsupported section keys.'
      using errcode = '22023';
  end if;

  v_step := least(greatest(coalesce(p_step, 1), 1), 5);
  v_updated_at := now();

  update public.system_installation_setup
  set status = 'in_progress',
      current_step = v_step,
      draft_payload = p_draft,
      updated_at = v_updated_at
  where id = 1;

  return jsonb_build_object(
    'status', 'in_progress',
    'current_step', v_step,
    'updated_at', v_updated_at
  );
end;
$fn$;

revoke all on function public.save_initial_setup_draft(smallint, jsonb) from public, anon, authenticated;
grant execute on function public.save_initial_setup_draft(smallint, jsonb) to authenticated;

-- -----------------------------------------------------------------------------
-- 8. Public RPC: complete_initial_church_setup(p_payload, p_idempotency_key)
-- -----------------------------------------------------------------------------
create or replace function public.complete_initial_church_setup(
  p_payload jsonb,
  p_idempotency_key uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_auth_uid uuid;
  v_setup public.system_installation_setup%rowtype;
  v_profile public.profiles%rowtype;
  v_super_admin_role_id uuid;

  v_church jsonb;
  v_branch jsonb;
  v_regional jsonb;
  v_prefs jsonb;
  v_admin jsonb;

  v_church_name text;
  v_subtitle text;
  v_senior_pastor text;
  v_church_email text;
  v_church_phone text;
  v_church_address text;
  v_church_city text;
  v_logo_url text;
  v_website_url text;
  v_mission text;

  v_branch_name text;
  v_branch_code text;
  v_branch_address text;
  v_branch_city text;
  v_branch_region text;
  v_branch_phone text;
  v_branch_email text;

  v_country text;
  v_structure_notes text;
  v_districts jsonb;
  v_district_item jsonb;
  v_district_name text;
  v_district_region text;
  v_district_desc text;
  v_district_id uuid;
  v_main_branch_district_name text;
  v_main_branch_district_id uuid;
  v_district_count integer := 0;

  v_currency_code text;
  v_timezone text;
  v_date_format text;
  v_financial_year_text text;
  v_financial_year integer;
  v_financial_year_id uuid;

  v_admin_first_name text;
  v_admin_last_name text;
  v_admin_phone text;

  v_main_branch_id uuid;
  v_completed_at timestamptz;
  v_period_count integer := 0;
  v_existing_church public.church_settings%rowtype;
  v_existing_branch public.church_branches%rowtype;
begin
  v_auth_uid := (select auth.uid());
  if v_auth_uid is null then
    raise exception 'Authentication required.'
      using errcode = '42501';
  end if;

  select *
    into v_setup
  from public.system_installation_setup
  where id = 1
  for update;

  if not found then
    raise exception 'Installation setup state is not initialized.'
      using errcode = '42501';
  end if;

  -- Safe replay if the completing admin's network timed out after commit.
  if v_setup.status = 'completed' and v_setup.completed_at is not null then
    if p_idempotency_key is not null
       and v_setup.last_idempotency_key = p_idempotency_key
       and v_setup.completed_by_auth_user_id = v_auth_uid then
      select * into v_existing_church from public.church_settings where id = 1;
      select * into v_existing_branch
        from public.church_branches
        where is_main_branch = true and status = 'active'
        limit 1;
      select count(*)::integer into v_district_count
        from public.districts where status = 'active';
      select count(*)::integer into v_period_count
        from public.financial_periods;
      return jsonb_build_object(
        'status', 'completed',
        'already_completed', true,
        'completed_at', v_setup.completed_at,
        'church_name', coalesce(v_existing_church.church_name, ''),
        'main_branch_id', v_existing_branch.id,
        'main_branch_name', coalesce(v_existing_branch.name, ''),
        'main_branch_code', coalesce(v_existing_branch.code, 'MAIN'),
        'district_count', v_district_count,
        'base_currency_code', btrim(coalesce(v_existing_church.base_currency_code, 'SLE')),
        'timezone', coalesce(v_existing_church.timezone, 'UTC'),
        'date_format', coalesce(v_existing_church.date_format, 'DD/MM/YYYY'),
        'financial_year', (select max(year_number) from public.financial_years),
        'financial_period_count', v_period_count,
        'assigned_role', 'super_admin'
      );
    end if;

    raise exception 'Initial church setup has already been completed and is permanently locked.'
      using errcode = '42501';
  end if;

  if v_setup.status not in ('pending_setup', 'in_progress')
     or v_setup.bootstrap_auth_user_id is distinct from v_auth_uid
     or v_setup.bootstrap_profile_id is null then
    raise exception 'Only the provisioned installation administrator can complete initial setup.'
      using errcode = '42501';
  end if;

  select *
    into v_profile
  from public.profiles
  where id = v_setup.bootstrap_profile_id
    and auth_user_id = v_auth_uid
    and record_status = 'active'
    and portal_access_status in ('invited', 'active')
  for update;

  if v_profile.id is null then
    raise exception 'Provisioned administrator profile is missing or inactive.'
      using errcode = '42501';
  end if;

  if exists (
    select 1
    from public.profile_role_assignments pra
    join public.roles r on r.id = pra.role_id
    where r.name = 'super_admin'
      and pra.is_active = true
      and pra.profile_id <> v_profile.id
      and (pra.expires_at is null or pra.expires_at > now())
  ) then
    raise exception 'Another active Super Admin already exists; initial setup cannot proceed.'
      using errcode = '42501';
  end if;

  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Setup payload must be a JSON object.'
      using errcode = '22023';
  end if;

  if octet_length(p_payload::text) > 32768 then
    raise exception 'Setup payload exceeds the maximum allowed size.'
      using errcode = '22023';
  end if;

  if not private.setup_has_only_allowed_keys(
    p_payload,
    array['church_profile', 'main_branch', 'regional_structure', 'system_preferences', 'admin_profile']
  ) then
    raise exception 'Setup payload contains unsupported section keys.'
      using errcode = '22023';
  end if;

  v_church := coalesce(p_payload->'church_profile', '{}'::jsonb);
  v_branch := coalesce(p_payload->'main_branch', '{}'::jsonb);
  v_regional := coalesce(p_payload->'regional_structure', '{}'::jsonb);
  v_prefs := coalesce(p_payload->'system_preferences', '{}'::jsonb);
  v_admin := coalesce(p_payload->'admin_profile', '{}'::jsonb);

  if not private.setup_has_only_allowed_keys(
    v_church,
    array['church_name', 'subtitle', 'senior_pastor_name', 'email', 'phone', 'address', 'city', 'logo_url', 'website_url', 'mission']
  ) then
    raise exception 'church_profile contains unsupported fields.'
      using errcode = '22023';
  end if;

  if not private.setup_has_only_allowed_keys(
    v_branch,
    array['name', 'code', 'address', 'city', 'state_or_region', 'phone', 'email']
  ) then
    raise exception 'main_branch contains unsupported fields.'
      using errcode = '22023';
  end if;

  if not private.setup_has_only_allowed_keys(
    v_regional,
    array['country', 'districts', 'main_branch_district_name', 'structure_notes']
  ) then
    raise exception 'regional_structure contains unsupported fields.'
      using errcode = '22023';
  end if;

  if not private.setup_has_only_allowed_keys(
    v_prefs,
    array['base_currency_code', 'timezone', 'date_format', 'financial_year']
  ) then
    raise exception 'system_preferences contains unsupported fields.'
      using errcode = '22023';
  end if;

  if not private.setup_has_only_allowed_keys(
    v_admin,
    array['first_name', 'last_name', 'phone']
  ) then
    raise exception 'admin_profile may only include first_name, last_name, and phone.'
      using errcode = '22023';
  end if;

  -- Validate church profile
  v_church_name := btrim(coalesce(v_church->>'church_name', ''));
  if char_length(v_church_name) < 2 or char_length(v_church_name) > 160 then
    raise exception 'Church name must be between 2 and 160 characters.'
      using errcode = '22023';
  end if;

  v_subtitle := nullif(btrim(coalesce(v_church->>'subtitle', '')), '');
  v_senior_pastor := nullif(btrim(coalesce(v_church->>'senior_pastor_name', '')), '');
  v_church_email := nullif(lower(btrim(coalesce(v_church->>'email', ''))), '');
  v_church_phone := nullif(btrim(coalesce(v_church->>'phone', '')), '');
  v_church_address := nullif(btrim(coalesce(v_church->>'address', '')), '');
  v_church_city := nullif(btrim(coalesce(v_church->>'city', '')), '');
  v_logo_url := nullif(btrim(coalesce(v_church->>'logo_url', '')), '');
  v_website_url := nullif(btrim(coalesce(v_church->>'website_url', '')), '');
  v_mission := nullif(btrim(coalesce(v_church->>'mission', '')), '');

  if v_subtitle is not null and char_length(v_subtitle) > 160 then
    raise exception 'Church subtitle must not exceed 160 characters.' using errcode = '22023';
  end if;
  if v_senior_pastor is not null and char_length(v_senior_pastor) > 120 then
    raise exception 'Senior pastor name must not exceed 120 characters.' using errcode = '22023';
  end if;
  if v_church_email is null or not private.is_valid_setup_email(v_church_email) then
    raise exception 'A valid official church email address is required.' using errcode = '22023';
  end if;
  if v_church_phone is not null and char_length(v_church_phone) > 40 then
    raise exception 'Church phone number must not exceed 40 characters.' using errcode = '22023';
  end if;
  if v_church_address is not null and char_length(v_church_address) > 300 then
    raise exception 'Church address must not exceed 300 characters.' using errcode = '22023';
  end if;
  if v_church_city is not null and char_length(v_church_city) > 120 then
    raise exception 'Church city must not exceed 120 characters.' using errcode = '22023';
  end if;
  if v_logo_url is not null and not private.is_safe_setup_url(v_logo_url, true) then
    raise exception 'Church logo URL must be a valid HTTPS image URL (or uploaded to branding storage).' using errcode = '22023';
  end if;
  if v_website_url is not null and not private.is_safe_setup_url(v_website_url, false) then
    raise exception 'Church website URL must be a valid HTTPS URL.' using errcode = '22023';
  end if;
  if v_mission is not null and char_length(v_mission) > 1000 then
    raise exception 'Church mission statement must not exceed 1000 characters.' using errcode = '22023';
  end if;

  -- Validate main branch
  v_branch_name := btrim(coalesce(v_branch->>'name', ''));
  if char_length(v_branch_name) < 2 or char_length(v_branch_name) > 160 then
    raise exception 'Main branch name must be between 2 and 160 characters.'
      using errcode = '22023';
  end if;

  v_branch_code := upper(coalesce(nullif(btrim(coalesce(v_branch->>'code', '')), ''), 'MAIN'));
  if v_branch_code !~ '^[A-Z0-9][A-Z0-9_-]{1,19}$' then
    raise exception 'Main branch code must be 2 to 20 uppercase letters, digits, hyphens, or underscores.'
      using errcode = '22023';
  end if;

  v_branch_address := nullif(btrim(coalesce(v_branch->>'address', '')), '');
  v_branch_city := nullif(btrim(coalesce(v_branch->>'city', '')), '');
  v_branch_region := nullif(btrim(coalesce(v_branch->>'state_or_region', '')), '');
  v_branch_phone := nullif(btrim(coalesce(v_branch->>'phone', '')), '');
  v_branch_email := nullif(lower(btrim(coalesce(v_branch->>'email', ''))), '');

  if v_branch_address is not null and char_length(v_branch_address) > 300 then
    raise exception 'Main branch address must not exceed 300 characters.' using errcode = '22023';
  end if;
  if v_branch_city is not null and char_length(v_branch_city) > 120 then
    raise exception 'Main branch city must not exceed 120 characters.' using errcode = '22023';
  end if;
  if v_branch_region is not null and char_length(v_branch_region) > 120 then
    raise exception 'Main branch state or region must not exceed 120 characters.' using errcode = '22023';
  end if;
  if v_branch_phone is not null and char_length(v_branch_phone) > 40 then
    raise exception 'Main branch phone must not exceed 40 characters.' using errcode = '22023';
  end if;
  if v_branch_email is not null and not private.is_valid_setup_email(v_branch_email) then
    raise exception 'Main branch email must be a valid email address.' using errcode = '22023';
  end if;

  -- Validate regional structure
  v_country := btrim(coalesce(v_regional->>'country', ''));
  if char_length(v_country) < 2 or char_length(v_country) > 120 then
    raise exception 'Country must be between 2 and 120 characters.'
      using errcode = '22023';
  end if;

  v_structure_notes := nullif(btrim(coalesce(v_regional->>'structure_notes', '')), '');
  if v_structure_notes is not null and char_length(v_structure_notes) > 1000 then
    raise exception 'Regional structure notes must not exceed 1000 characters.' using errcode = '22023';
  end if;

  v_districts := coalesce(v_regional->'districts', '[]'::jsonb);
  if jsonb_typeof(v_districts) <> 'array' then
    raise exception 'Districts must be provided as a list.' using errcode = '22023';
  end if;
  if jsonb_array_length(v_districts) > 50 then
    raise exception 'At most 50 districts can be added during initial setup.' using errcode = '22023';
  end if;

  v_main_branch_district_name := nullif(btrim(coalesce(v_regional->>'main_branch_district_name', '')), '');

  -- Validate system preferences
  v_currency_code := upper(btrim(coalesce(v_prefs->>'base_currency_code', '')));
  if v_currency_code !~ '^[A-Z]{3}$'
     or not exists (
       select 1
       from public.currencies
       where btrim(code) = v_currency_code
         and is_active = true
     ) then
    raise exception 'Select a valid active 3-letter ISO currency code.'
      using errcode = '22023';
  end if;

  v_timezone := btrim(coalesce(v_prefs->>'timezone', 'UTC'));
  if v_timezone = ''
     or char_length(v_timezone) > 80
     or not exists (
       select 1
       from pg_catalog.pg_timezone_names
       where name = v_timezone
     ) then
    raise exception 'Select a valid IANA timezone (for example Africa/Freetown or UTC).'
      using errcode = '22023';
  end if;

  v_date_format := coalesce(nullif(btrim(coalesce(v_prefs->>'date_format', '')), ''), 'DD/MM/YYYY');
  if v_date_format not in ('DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD') then
    raise exception 'Date format must be DD/MM/YYYY, MM/DD/YYYY, or YYYY-MM-DD.'
      using errcode = '22023';
  end if;

  v_financial_year_text := btrim(coalesce(v_prefs->>'financial_year', ''));
  if v_financial_year_text !~ '^[0-9]{4}$' then
    raise exception 'Financial year must be a 4-digit calendar year.'
      using errcode = '22023';
  end if;
  v_financial_year := v_financial_year_text::integer;
  if v_financial_year < 2000 or v_financial_year > 2100 then
    raise exception 'Financial year must be between 2000 and 2100.'
      using errcode = '22023';
  end if;

  -- Validate optional editable administrator profile fields
  v_admin_first_name := coalesce(nullif(btrim(coalesce(v_admin->>'first_name', '')), ''), v_profile.first_name);
  v_admin_last_name := coalesce(nullif(btrim(coalesce(v_admin->>'last_name', '')), ''), v_profile.last_name);
  v_admin_phone := case
    when v_admin ? 'phone' then nullif(btrim(coalesce(v_admin->>'phone', '')), '')
    else v_profile.phone
  end;

  if char_length(v_admin_first_name) < 1 or char_length(v_admin_first_name) > 120
     or char_length(v_admin_last_name) < 1 or char_length(v_admin_last_name) > 120 then
    raise exception 'Administrator first and last name must be between 1 and 120 characters.'
      using errcode = '22023';
  end if;
  if v_admin_phone is not null and char_length(v_admin_phone) > 40 then
    raise exception 'Administrator phone must not exceed 40 characters.' using errcode = '22023';
  end if;

  -- Resolve super_admin role
  select id
    into v_super_admin_role_id
  from public.roles
  where name = 'super_admin'
    and is_active = true
  limit 1;

  if v_super_admin_role_id is null then
    raise exception 'Active super_admin role not found in public.roles.'
      using errcode = 'P0002';
  end if;

  -- 1. Upsert singleton church configuration
  insert into public.church_settings (
    id,
    church_name,
    subtitle,
    senior_pastor_name,
    email,
    phone,
    address,
    city,
    country,
    logo_url,
    website_url,
    mission,
    base_currency_code,
    timezone,
    date_format,
    financial_year_start_month,
    regional_structure_notes,
    updated_at
  )
  values (
    1,
    v_church_name,
    v_subtitle,
    v_senior_pastor,
    v_church_email,
    v_church_phone,
    v_church_address,
    v_church_city,
    v_country,
    v_logo_url,
    v_website_url,
    v_mission,
    v_currency_code,
    v_timezone,
    v_date_format,
    1,
    v_structure_notes,
    now()
  )
  on conflict (id) do update
  set church_name = excluded.church_name,
      subtitle = excluded.subtitle,
      senior_pastor_name = excluded.senior_pastor_name,
      email = excluded.email,
      phone = excluded.phone,
      address = excluded.address,
      city = excluded.city,
      country = excluded.country,
      logo_url = excluded.logo_url,
      website_url = excluded.website_url,
      mission = excluded.mission,
      base_currency_code = excluded.base_currency_code,
      timezone = excluded.timezone,
      date_format = excluded.date_format,
      financial_year_start_month = 1,
      regional_structure_notes = excluded.regional_structure_notes,
      updated_at = now();

  -- 2. Idempotently create/update optional districts
  for v_district_item in
    select value from jsonb_array_elements(v_districts)
  loop
    if not private.setup_has_only_allowed_keys(v_district_item, array['name', 'region', 'description']) then
      raise exception 'Each district entry may only include name, region, and description.'
        using errcode = '22023';
    end if;

    v_district_name := btrim(coalesce(v_district_item->>'name', ''));
    if char_length(v_district_name) < 2 or char_length(v_district_name) > 120 then
      raise exception 'Each district name must be between 2 and 120 characters.'
        using errcode = '22023';
    end if;

    v_district_region := nullif(btrim(coalesce(v_district_item->>'region', '')), '');
    v_district_desc := nullif(btrim(coalesce(v_district_item->>'description', '')), '');
    if v_district_region is not null and char_length(v_district_region) > 120 then
      raise exception 'District region must not exceed 120 characters.' using errcode = '22023';
    end if;
    if v_district_desc is not null and char_length(v_district_desc) > 500 then
      raise exception 'District description must not exceed 500 characters.' using errcode = '22023';
    end if;

    select id
      into v_district_id
    from public.districts
    where lower(name) = lower(v_district_name)
      and status = 'active'
    limit 1;

    if v_district_id is null then
      insert into public.districts (name, region, country, description, status)
      values (v_district_name, v_district_region, v_country, v_district_desc, 'active')
      returning id into v_district_id;
    else
      update public.districts
      set region = coalesce(v_district_region, region),
          country = v_country,
          description = coalesce(v_district_desc, description),
          updated_at = now()
      where id = v_district_id;
    end if;

    v_district_count := v_district_count + 1;
    if v_main_branch_district_name is not null
       and lower(v_district_name) = lower(v_main_branch_district_name) then
      v_main_branch_district_id := v_district_id;
    end if;
  end loop;

  if v_main_branch_district_name is not null and v_main_branch_district_id is null then
    raise exception 'Selected main branch district was not found in the submitted districts list.'
      using errcode = '22023';
  end if;

  -- 3. Idempotently create/update the single active main branch
  select id
    into v_main_branch_id
  from public.church_branches
  where is_main_branch = true
    and status = 'active'
  limit 1;

  if v_main_branch_id is null then
    select id
      into v_main_branch_id
    from public.church_branches
    where upper(code) = v_branch_code
    limit 1;
  end if;

  if v_main_branch_id is null then
    insert into public.church_branches (
      district_id,
      name,
      code,
      address,
      city,
      state_or_region,
      country,
      phone,
      email,
      is_main_branch,
      status
    )
    values (
      v_main_branch_district_id,
      v_branch_name,
      v_branch_code,
      v_branch_address,
      v_branch_city,
      v_branch_region,
      v_country,
      v_branch_phone,
      v_branch_email,
      true,
      'active'
    )
    returning id into v_main_branch_id;
  else
    update public.church_branches
    set district_id = v_main_branch_district_id,
        name = v_branch_name,
        code = v_branch_code,
        address = v_branch_address,
        city = v_branch_city,
        state_or_region = v_branch_region,
        country = v_country,
        phone = v_branch_phone,
        email = v_branch_email,
        is_main_branch = true,
        status = 'active',
        updated_at = now()
    where id = v_main_branch_id;
  end if;

  -- 4. Link and activate the provisioned administrator profile
  update public.profiles
  set branch_id = v_main_branch_id,
      first_name = v_admin_first_name,
      last_name = v_admin_last_name,
      phone = v_admin_phone,
      membership_status = 'active',
      record_status = 'active',
      portal_access_status = 'active',
      updated_at = now()
  where id = v_profile.id;

  -- 5. Assign the church-wide super_admin role idempotently
  if not exists (
    select 1
    from public.profile_role_assignments
    where profile_id = v_profile.id
      and role_id = v_super_admin_role_id
      and scope_type = 'church'
      and is_active = true
      and (expires_at is null or expires_at > now())
  ) then
    insert into public.profile_role_assignments (
      profile_id,
      role_id,
      scope_type,
      branch_id,
      district_id,
      assigned_by_profile_id,
      assigned_at,
      expires_at,
      is_active
    )
    values (
      v_profile.id,
      v_super_admin_role_id,
      'church',
      null,
      null,
      v_profile.id,
      now(),
      null,
      true
    );
  end if;

  -- 6. Initialize calendar financial year and 12 monthly periods idempotently
  insert into public.financial_years (year_number, start_date, end_date, status)
  values (
    v_financial_year,
    make_date(v_financial_year, 1, 1),
    make_date(v_financial_year, 12, 31),
    'open'
  )
  on conflict (year_number) do nothing;

  select id
    into v_financial_year_id
  from public.financial_years
  where year_number = v_financial_year;

  with months as (
    select
      make_date(v_financial_year, g.month_number, 1) as month_start,
      (make_date(v_financial_year, g.month_number, 1) + interval '1 month - 1 day')::date as month_end
    from generate_series(1, 12) as g(month_number)
  )
  insert into public.financial_periods (
    financial_year_id,
    name,
    start_date,
    end_date,
    status
  )
  select
    v_financial_year_id,
    to_char(m.month_start, 'FMMonth YYYY'),
    m.month_start,
    m.month_end,
    'open'
  from months m
  where not exists (
    select 1
    from public.financial_periods p
    where p.financial_year_id = v_financial_year_id
      and p.start_date = m.month_start
      and p.end_date = m.month_end
  );

  select count(*)::integer
    into v_period_count
  from public.financial_periods
  where financial_year_id = v_financial_year_id;

  -- 7. Permanently lock initial setup
  v_completed_at := now();
  update public.system_installation_setup
  set status = 'completed',
      current_step = 6,
      draft_payload = '{}'::jsonb,
      last_idempotency_key = p_idempotency_key,
      completed_at = v_completed_at,
      completed_by_profile_id = v_profile.id,
      completed_by_auth_user_id = v_auth_uid,
      updated_at = v_completed_at
  where id = 1;

  -- 8. Record audit log
  insert into public.audit_logs (
    actor_profile_id,
    action,
    entity_type,
    entity_id,
    branch_id,
    details
  )
  values (
    v_profile.id,
    'system.initial_setup.completed',
    'church_settings',
    null,
    v_main_branch_id,
    jsonb_build_object(
      'church_name', v_church_name,
      'country', v_country,
      'main_branch_id', v_main_branch_id,
      'main_branch_code', v_branch_code,
      'district_count', (select count(*)::integer from public.districts where status = 'active'),
      'base_currency_code', v_currency_code,
      'timezone', v_timezone,
      'date_format', v_date_format,
      'financial_year', v_financial_year,
      'financial_period_count', v_period_count,
      'assigned_role', 'super_admin'
    )
  );

  return jsonb_build_object(
    'status', 'completed',
    'already_completed', false,
    'completed_at', v_completed_at,
    'church_name', v_church_name,
    'main_branch_id', v_main_branch_id,
    'main_branch_name', v_branch_name,
    'main_branch_code', v_branch_code,
    'district_count', (select count(*)::integer from public.districts where status = 'active'),
    'base_currency_code', v_currency_code,
    'timezone', v_timezone,
    'date_format', v_date_format,
    'financial_year', v_financial_year,
    'financial_period_count', v_period_count,
    'assigned_role', 'super_admin'
  );
end;
$fn$;

revoke all on function public.complete_initial_church_setup(jsonb, uuid) from public, anon, authenticated;
grant execute on function public.complete_initial_church_setup(jsonb, uuid) to authenticated;

commit;
