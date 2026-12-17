-- SCMS one-time first Super Admin bootstrap template.
--
-- Prerequisites:
-- 1. Apply `supabase/baseline/full_schema_install.sql` on a fresh Supabase database.
-- 2. Edit and run `supabase/baseline/church-bootstrap.template.sql` so church_settings
--    and the MAIN branch exist.
-- 3. In Supabase Dashboard -> Authentication -> Users, create or invite your first
--    administrator account, then copy its User UID (UUID) and email address below.
--
-- Replace ALL placeholder values before executing in the Supabase SQL Editor.
-- This script deliberately refuses to run if placeholder values remain.

begin;

do $bootstrap_super_admin$
declare
  v_auth_user_id_text text := 'REPLACE-WITH-AUTH-USER-UUID';
  v_email text := 'replace-with-admin@example.com';
  v_first_name text := 'REPLACE_FIRST_NAME';
  v_last_name text := 'REPLACE_LAST_NAME';
  v_branch_code text := 'MAIN';

  v_auth_user_id uuid;
  v_branch_id uuid;
  v_profile_id uuid;
  v_super_admin_role_id uuid;
begin
  if v_auth_user_id_text ilike '%REPLACE%'
     or v_email ilike '%replace%'
     or v_email ilike '%@example.com'
     or v_first_name ilike 'REPLACE%'
     or v_last_name ilike 'REPLACE%' then
    raise exception 'Edit all placeholder values in first-admin-bootstrap.template.sql before running.';
  end if;

  v_auth_user_id := v_auth_user_id_text::uuid;

  if not exists (select 1 from auth.users where id = v_auth_user_id) then
    raise exception 'No auth.users row exists for UUID %. Create the user in Supabase Auth first.', v_auth_user_id;
  end if;

  select id into v_branch_id
  from public.church_branches
  where upper(code) = upper(v_branch_code)
  limit 1;

  if v_branch_id is null then
    raise exception 'No branch found with code %. Run church-bootstrap.template.sql first.', v_branch_code;
  end if;

  select id into v_super_admin_role_id
  from public.roles
  where name = 'super_admin'
    and is_active = true
  limit 1;

  if v_super_admin_role_id is null then
    raise exception 'Active super_admin role not found in public.roles.';
  end if;

  select id into v_profile_id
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
      membership_status,
      record_status,
      portal_access_status
    )
    values (
      v_auth_user_id,
      v_branch_id,
      btrim(v_first_name),
      btrim(v_last_name),
      lower(btrim(v_email)),
      'active',
      'active',
      'active'
    )
    returning id into v_profile_id;
  else
    update public.profiles
    set branch_id = coalesce(branch_id, v_branch_id),
        first_name = btrim(v_first_name),
        last_name = btrim(v_last_name),
        email = lower(btrim(v_email)),
        membership_status = 'active',
        record_status = 'active',
        portal_access_status = 'active'
    where id = v_profile_id;
  end if;

  if not exists (
    select 1
    from public.profile_role_assignments
    where profile_id = v_profile_id
      and role_id = v_super_admin_role_id
      and scope_type = 'church'
      and is_active = true
  ) then
    insert into public.profile_role_assignments (
      profile_id,
      role_id,
      scope_type,
      branch_id,
      district_id,
      assigned_at,
      expires_at,
      is_active
    )
    values (
      v_profile_id,
      v_super_admin_role_id,
      'church',
      null,
      null,
      now(),
      null,
      true
    );
  end if;

  raise notice 'Linked auth user % to profile % with church-scoped super_admin role.', v_auth_user_id, v_profile_id;
end
$bootstrap_super_admin$;

commit;
