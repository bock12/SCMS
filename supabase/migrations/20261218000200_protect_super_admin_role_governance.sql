-- Protect super_admin role assignments and global role-permission customization:
-- 1. Only an active church-wide super_admin may assign, reactivate, update, or
--    deactivate super_admin role assignments. Church-scoped admins retain
--    management of admin and district_admin roles (plus branch/district roles
--    within their assigned scope).
-- 2. Only an active church-wide super_admin may modify global role permission
--    sets via public.update_role_permissions.
-- 3. Clarify the admin role description to reflect that its reach depends on
--    the assigned scope (branch, district, or church).

begin;

create or replace function private.can_manage_target_role(
  p_role_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role_name text;
begin
  select r.name
    into v_role_name
  from public.roles as r
  where r.id = p_role_id;

  if v_role_name is null then
    return false;
  end if;

  if v_role_name = 'super_admin' then
    return private.is_super_admin();
  end if;

  if v_role_name in ('admin', 'district_admin') then
    return private.has_permission('manage_roles', null);
  end if;

  return true;
end;
$$;

revoke all on function private.can_manage_target_role(uuid)
  from public, anon, authenticated, service_role;

create or replace function public.update_role_permissions(
  p_role_id uuid,
  p_permission_ids uuid[]
)
returns setof public.role_permissions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_profile_id uuid;
  v_role public.roles;
  v_permission_ids uuid[];
  v_manage_roles_id uuid;
  v_missing_count integer;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication is required.'
      using errcode = '42501';
  end if;

  v_actor_profile_id := private.current_profile_id();
  if v_actor_profile_id is null then
    raise exception 'An authenticated church profile is required.'
      using errcode = '42501';
  end if;

  if not private.is_super_admin() then
    raise exception 'Only a church-wide Super Admin may customize global role permissions.'
      using errcode = '42501';
  end if;

  select r.*
    into v_role
  from public.roles as r
  where r.id = p_role_id
    and r.is_active;

  if not found then
    raise exception 'The selected role is unavailable.'
      using errcode = '23503';
  end if;

  select coalesce(pg_catalog.array_agg(distinct pid), '{}'::uuid[])
    into v_permission_ids
  from pg_catalog.unnest(coalesce(p_permission_ids, '{}'::uuid[])) as pid
  where pid is not null;

  select count(*)
    into v_missing_count
  from pg_catalog.unnest(v_permission_ids) as pid
  where not exists (
    select 1 from public.permissions as p where p.id = pid
  );

  if v_missing_count > 0 then
    raise exception 'One or more selected permissions do not exist.'
      using errcode = '23503';
  end if;

  if v_role.name = 'super_admin' then
    select p.id into v_manage_roles_id
    from public.permissions as p
    where p.key = 'manage_roles'
    limit 1;

    if v_manage_roles_id is not null and not (v_manage_roles_id = any(v_permission_ids)) then
      raise exception 'Super Admin must retain manage_roles so system governance remains accessible.'
        using errcode = '42501';
    end if;
  end if;

  delete from public.role_permissions
  where role_id = p_role_id
    and not (permission_id = any(v_permission_ids));

  insert into public.role_permissions (role_id, permission_id)
  select p_role_id, pid
  from pg_catalog.unnest(v_permission_ids) as pid
  on conflict (role_id, permission_id) do nothing;

  return query
  select rp.*
  from public.role_permissions as rp
  where rp.role_id = p_role_id
  order by rp.permission_id;
end;
$$;

revoke all on function public.update_role_permissions(uuid, uuid[])
  from public, anon, service_role;
grant execute on function public.update_role_permissions(uuid, uuid[])
  to authenticated;

create or replace function public.deactivate_profile_role_assignment(
  p_assignment_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_profile_id uuid;
  v_assignment public.profile_role_assignments;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication is required.'
      using errcode = '42501';
  end if;

  v_actor_profile_id := private.current_profile_id();
  if v_actor_profile_id is null then
    raise exception 'An active linked church profile is required.'
      using errcode = '42501';
  end if;

  select a.*
  into v_assignment
  from public.profile_role_assignments as a
  where a.id = p_assignment_id
    and a.is_active;

  if not found then
    return false;
  end if;

  if v_assignment.scope_type = 'church'
    and not private.has_permission('manage_roles', null) then
    raise exception 'You do not have permission to manage church-wide roles.'
      using errcode = '42501';
  elsif v_assignment.scope_type = 'branch'
    and not private.has_permission('manage_roles', v_assignment.branch_id) then
    raise exception 'You do not have permission to manage roles for this branch.'
      using errcode = '42501';
  elsif v_assignment.scope_type = 'district'
    and not private.has_district_permission('manage_roles', v_assignment.district_id) then
    raise exception 'You do not have permission to manage roles for this district.'
      using errcode = '42501';
  end if;

  if not private.can_manage_target_role(v_assignment.role_id) then
    raise exception 'You do not have permission to deactivate this role assignment.'
      using errcode = '42501';
  end if;

  update public.profile_role_assignments
  set is_active = false
  where id = p_assignment_id;

  return true;
end;
$$;

revoke all on function public.deactivate_profile_role_assignment(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.deactivate_profile_role_assignment(uuid)
  to authenticated;

update public.roles
set description = 'Operations administrator (scoped to assigned branch, district, or church)'
where name = 'admin';

commit;
