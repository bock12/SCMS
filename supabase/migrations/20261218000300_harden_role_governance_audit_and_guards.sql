-- Harden role & permission governance:
-- 1. Automatic audit logging for all profile_role_assignments mutations (trigger)
--    and summarized audit logging for public.update_role_permissions changes.
-- 2. Lockout protection preventing removal, deactivation, expiry, or downgrade
--    of the last active church-wide super_admin assignment (with advisory lock).
-- 3. Self-modification separation-of-duties guard on role assignment RPCs so
--    administrators cannot unilaterally grant, alter, reactivate, deactivate,
--    or delete their own role assignments.
-- 4. Uniqueness guard preventing duplicate active role assignments for the same
--    (profile, role, scope, branch/district).

begin;

-- 1. Deduplicate any pre-existing active duplicate assignments (retain most recent,
--    never delete historical rows).
with ranked as (
  select
    id,
    row_number() over (
      partition by
        profile_id,
        role_id,
        scope_type,
        coalesce(branch_id, '00000000-0000-0000-0000-000000000000'::uuid),
        coalesce(district_id, '00000000-0000-0000-0000-000000000000'::uuid)
      order by assigned_at desc, id desc
    ) as rn
  from public.profile_role_assignments
  where is_active
)
update public.profile_role_assignments as pra
set is_active = false
from ranked
where pra.id = ranked.id
  and ranked.rn > 1;

create unique index if not exists uq_profile_role_assignments_active_scope
  on public.profile_role_assignments (
    profile_id,
    role_id,
    scope_type,
    coalesce(branch_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(district_id, '00000000-0000-0000-0000-000000000000'::uuid)
  )
  where is_active;

-- 2. Last active church-wide super_admin lockout guard (serialized with xact lock).
create or replace function private.prevent_last_super_admin_removal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old_is_super_admin boolean;
  v_new_remains_super_admin boolean := false;
begin
  if old.is_active is not true
    or old.scope_type <> 'church'
    or old.branch_id is not null
    or old.district_id is not null
    or (old.expires_at is not null and old.expires_at <= now()) then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  select exists (
    select 1
    from public.roles as r
    where r.id = old.role_id
      and r.is_active
      and r.name = 'super_admin'
  ) into v_old_is_super_admin;

  if not v_old_is_super_admin then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'UPDATE' then
    v_new_remains_super_admin :=
      new.is_active is true
      and new.scope_type = 'church'
      and new.branch_id is null
      and new.district_id is null
      and new.role_id = old.role_id
      and (new.expires_at is null or new.expires_at > now());

    if v_new_remains_super_admin then
      return new;
    end if;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('scms_super_admin_governance', 0)
  );

  if not exists (
    select 1
    from public.profile_role_assignments as pra
    join public.roles as r
      on r.id = pra.role_id
     and r.is_active
     and r.name = 'super_admin'
    join public.profiles as p
      on p.id = pra.profile_id
     and p.record_status = 'active'
    where pra.id <> old.id
      and pra.is_active is true
      and pra.scope_type = 'church'
      and pra.branch_id is null
      and pra.district_id is null
      and pra.assigned_at <= now()
      and (pra.expires_at is null or pra.expires_at > now())
  ) then
    raise exception 'Cannot remove, deactivate, expire, or downgrade the last active church-wide Super Admin assignment.'
      using errcode = '42501';
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function private.prevent_last_super_admin_removal()
  from public, anon, authenticated, service_role;

drop trigger if exists trg_prevent_last_super_admin_removal on public.profile_role_assignments;
create trigger trg_prevent_last_super_admin_removal
  before update or delete
  on public.profile_role_assignments
  for each row
  execute function private.prevent_last_super_admin_removal();

-- 3. Automatic append-only audit logging for all role assignment changes.
create or replace function private.audit_profile_role_assignment_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid;
  v_action text;
  v_entity_id uuid;
  v_branch_id uuid;
  v_new_role_name text;
  v_old_role_name text;
  v_details jsonb;
begin
  v_actor_id := private.current_profile_id();

  if tg_op = 'INSERT' then
    select r.name into v_new_role_name from public.roles as r where r.id = new.role_id;
    v_action := 'role_assignment.created';
    v_entity_id := new.id;
    v_branch_id := new.branch_id;
    v_details := pg_catalog.jsonb_build_object(
      'profile_id', new.profile_id,
      'role_id', new.role_id,
      'role_name', v_new_role_name,
      'scope_type', new.scope_type,
      'branch_id', new.branch_id,
      'district_id', new.district_id,
      'is_active', new.is_active,
      'expires_at', new.expires_at
    );
  elsif tg_op = 'DELETE' then
    select r.name into v_old_role_name from public.roles as r where r.id = old.role_id;
    v_action := 'role_assignment.deleted';
    v_entity_id := old.id;
    v_branch_id := old.branch_id;
    v_details := pg_catalog.jsonb_build_object(
      'profile_id', old.profile_id,
      'role_id', old.role_id,
      'role_name', v_old_role_name,
      'scope_type', old.scope_type,
      'branch_id', old.branch_id,
      'district_id', old.district_id,
      'is_active', old.is_active,
      'expires_at', old.expires_at
    );
  else
    select r.name into v_new_role_name from public.roles as r where r.id = new.role_id;
    select r.name into v_old_role_name from public.roles as r where r.id = old.role_id;
    v_entity_id := new.id;
    v_branch_id := coalesce(new.branch_id, old.branch_id);

    if old.is_active is true and new.is_active is false then
      v_action := 'role_assignment.deactivated';
    elsif old.is_active is false and new.is_active is true then
      v_action := 'role_assignment.reactivated';
    else
      v_action := 'role_assignment.updated';
    end if;

    v_details := pg_catalog.jsonb_build_object(
      'profile_id', new.profile_id,
      'role_id', new.role_id,
      'role_name', v_new_role_name,
      'scope_type', new.scope_type,
      'branch_id', new.branch_id,
      'district_id', new.district_id,
      'is_active', new.is_active,
      'expires_at', new.expires_at,
      'previous', pg_catalog.jsonb_build_object(
        'role_id', old.role_id,
        'role_name', v_old_role_name,
        'scope_type', old.scope_type,
        'branch_id', old.branch_id,
        'district_id', old.district_id,
        'is_active', old.is_active,
        'expires_at', old.expires_at
      )
    );
  end if;

  insert into public.audit_logs (
    actor_profile_id,
    action,
    entity_type,
    entity_id,
    branch_id,
    details
  ) values (
    v_actor_id,
    v_action,
    'profile_role_assignment',
    v_entity_id,
    v_branch_id,
    v_details
  );

  return null;
end;
$$;

revoke all on function private.audit_profile_role_assignment_changes()
  from public, anon, authenticated, service_role;

drop trigger if exists trg_audit_profile_role_assignment_changes on public.profile_role_assignments;
create trigger trg_audit_profile_role_assignment_changes
  after insert or update or delete
  on public.profile_role_assignments
  for each row
  execute function private.audit_profile_role_assignment_changes();

-- 4. Update all 5 role-assignment RPCs with self-modification guards and
--    clean duplicate-assignment handling.
create or replace function public.assign_profile_role(
  p_profile_id uuid,
  p_role_id uuid,
  p_scope_type text default 'church',
  p_branch_id uuid default null,
  p_district_id uuid default null
)
returns public.profile_role_assignments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_profile_id uuid;
  v_assignment public.profile_role_assignments;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  v_actor_profile_id := private.current_profile_id();
  if v_actor_profile_id is null then
    raise exception 'An active linked church profile is required.' using errcode = '42501';
  end if;

  if p_scope_type not in ('church', 'district', 'branch') then
    raise exception 'Unsupported role assignment scope.' using errcode = '22023';
  end if;

  if (p_scope_type = 'church' and (p_branch_id is not null or p_district_id is not null))
    or (p_scope_type = 'district' and (p_district_id is null or p_branch_id is not null))
    or (p_scope_type = 'branch' and (p_branch_id is null or p_district_id is not null)) then
    raise exception 'Role assignment scope identifiers do not match the selected scope.'
      using errcode = '22023';
  end if;

  if p_scope_type = 'church' and not private.has_permission('manage_roles', null) then
    raise exception 'You do not have permission to manage church-wide roles.' using errcode = '42501';
  elsif p_scope_type = 'branch' and not private.has_permission('manage_roles', p_branch_id) then
    raise exception 'You do not have permission to manage roles for this branch.' using errcode = '42501';
  elsif p_scope_type = 'district'
    and not private.has_district_permission('manage_roles', p_district_id) then
    raise exception 'You do not have permission to manage roles for this district.' using errcode = '42501';
  end if;

  if p_profile_id = v_actor_profile_id then
    raise exception 'You cannot assign roles to your own account. Ask another authorized administrator.'
      using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.profiles as p
    where p.id = p_profile_id and p.record_status = 'active'
  ) then
    raise exception 'The selected active church member does not exist.' using errcode = '23503';
  end if;

  if not exists (select 1 from public.roles as r where r.id = p_role_id and r.is_active) then
    raise exception 'The selected role is unavailable.' using errcode = '23503';
  end if;

  if p_scope_type = 'branch' and not exists (
    select 1 from public.church_branches as b where b.id = p_branch_id and b.status = 'active'
  ) then
    raise exception 'The selected branch does not exist or is inactive.' using errcode = '23503';
  end if;

  if p_scope_type = 'district' and not exists (
    select 1 from public.districts as d where d.id = p_district_id and d.status = 'active'
  ) then
    raise exception 'The selected district does not exist or is inactive.' using errcode = '23503';
  end if;

  if not private.can_manage_target_role(p_role_id) then
    raise exception 'Only authorized administrators may assign this role.'
      using errcode = '42501';
  end if;

  select a.*
  into v_assignment
  from public.profile_role_assignments as a
  where a.profile_id = p_profile_id
    and a.role_id = p_role_id
    and a.scope_type = p_scope_type
    and a.branch_id is not distinct from p_branch_id
    and a.district_id is not distinct from p_district_id
    and a.is_active
  order by a.assigned_at desc
  limit 1;

  if found then
    if v_assignment.assigned_at <= now()
      and (v_assignment.expires_at is null or v_assignment.expires_at > now()) then
      return v_assignment;
    end if;
    raise exception 'An active role assignment with the same role and scope already exists for this member.'
      using errcode = '23505';
  end if;

  insert into public.profile_role_assignments (
    profile_id, role_id, scope_type, branch_id, district_id, assigned_by_profile_id
  ) values (
    p_profile_id, p_role_id, p_scope_type, p_branch_id, p_district_id, v_actor_profile_id
  )
  returning * into v_assignment;

  return v_assignment;
end;
$$;

create or replace function public.reactivate_profile_role_assignment(
  p_assignment_id uuid
)
returns public.profile_role_assignments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_profile_id uuid;
  v_assignment public.profile_role_assignments;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  v_actor_profile_id := private.current_profile_id();
  if v_actor_profile_id is null then
    raise exception 'An active linked church profile is required.' using errcode = '42501';
  end if;

  select a.*
  into v_assignment
  from public.profile_role_assignments as a
  where a.id = p_assignment_id;

  if not found then
    raise exception 'The selected role assignment does not exist.' using errcode = '23503';
  end if;

  if v_assignment.scope_type = 'church'
    and not private.has_permission('manage_roles', null) then
    raise exception 'You do not have permission to manage church-wide roles.' using errcode = '42501';
  elsif v_assignment.scope_type = 'branch'
    and not private.has_permission('manage_roles', v_assignment.branch_id) then
    raise exception 'You do not have permission to manage roles for this branch.' using errcode = '42501';
  elsif v_assignment.scope_type = 'district'
    and not private.has_district_permission('manage_roles', v_assignment.district_id) then
    raise exception 'You do not have permission to manage roles for this district.' using errcode = '42501';
  end if;

  if v_assignment.profile_id = v_actor_profile_id then
    raise exception 'You cannot reactivate your own role assignment. Ask another authorized administrator.'
      using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.profiles as p
    where p.id = v_assignment.profile_id
      and p.record_status = 'active'
  ) then
    raise exception 'The assigned member profile is no longer active.' using errcode = '23503';
  end if;

  if not exists (
    select 1
    from public.roles as r
    where r.id = v_assignment.role_id
      and r.is_active
  ) then
    raise exception 'The assigned role is no longer active.' using errcode = '23503';
  end if;

  if v_assignment.scope_type = 'branch'
    and not exists (
      select 1
      from public.church_branches as b
      where b.id = v_assignment.branch_id
        and b.status = 'active'
    ) then
    raise exception 'The assigned branch is no longer active. Create a new assignment after the branch is restored.' using errcode = '23503';
  end if;

  if v_assignment.scope_type = 'district'
    and not exists (
      select 1
      from public.districts as d
      where d.id = v_assignment.district_id
        and d.status = 'active'
    ) then
    raise exception 'The assigned district is no longer active. Create a new assignment after the district is restored.' using errcode = '23503';
  end if;

  if v_assignment.expires_at is not null and v_assignment.expires_at <= now() then
    raise exception 'This role assignment has expired. Create a new assignment with an explicit expiry date.' using errcode = '22023';
  end if;

  if not private.can_manage_target_role(v_assignment.role_id) then
    raise exception 'Only authorized administrators may reactivate this role.'
      using errcode = '42501';
  end if;

  if exists (
    select 1
    from public.profile_role_assignments as a
    where a.id <> p_assignment_id
      and a.profile_id = v_assignment.profile_id
      and a.role_id = v_assignment.role_id
      and a.scope_type = v_assignment.scope_type
      and a.branch_id is not distinct from v_assignment.branch_id
      and a.district_id is not distinct from v_assignment.district_id
      and a.is_active
  ) then
    raise exception 'An active role assignment with the same role and scope already exists for this member.'
      using errcode = '23505';
  end if;

  update public.profile_role_assignments
  set
    is_active = true,
    assigned_at = least(assigned_at, now()),
    assigned_by_profile_id = v_actor_profile_id
  where id = p_assignment_id
  returning * into v_assignment;

  return v_assignment;
end;
$$;

create or replace function public.update_profile_role_assignment(
  p_assignment_id uuid,
  p_role_id uuid,
  p_scope_type text default 'church',
  p_branch_id uuid default null,
  p_district_id uuid default null
)
returns public.profile_role_assignments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_profile_id uuid;
  v_existing public.profile_role_assignments;
  v_updated public.profile_role_assignments;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  v_actor_profile_id := private.current_profile_id();
  if v_actor_profile_id is null then
    raise exception 'An active linked church profile is required.' using errcode = '42501';
  end if;

  if p_scope_type not in ('church', 'district', 'branch') then
    raise exception 'Unsupported role assignment scope.' using errcode = '22023';
  end if;

  if (p_scope_type = 'church' and (p_branch_id is not null or p_district_id is not null))
    or (p_scope_type = 'district' and (p_district_id is null or p_branch_id is not null))
    or (p_scope_type = 'branch' and (p_branch_id is null or p_district_id is not null)) then
    raise exception 'Role assignment scope identifiers do not match the selected scope.'
      using errcode = '22023';
  end if;

  select a.*
  into v_existing
  from public.profile_role_assignments as a
  where a.id = p_assignment_id;

  if not found then
    raise exception 'The selected role assignment does not exist.' using errcode = '23503';
  end if;

  if v_existing.scope_type = 'church'
    and not private.has_permission('manage_roles', null) then
    raise exception 'You do not have permission to manage church-wide roles.' using errcode = '42501';
  elsif v_existing.scope_type = 'branch'
    and not private.has_permission('manage_roles', v_existing.branch_id) then
    raise exception 'You do not have permission to manage roles for this branch.' using errcode = '42501';
  elsif v_existing.scope_type = 'district'
    and not private.has_district_permission('manage_roles', v_existing.district_id) then
    raise exception 'You do not have permission to manage roles for this district.' using errcode = '42501';
  end if;

  if p_scope_type = 'church'
    and not private.has_permission('manage_roles', null) then
    raise exception 'You do not have permission to assign church-wide roles.' using errcode = '42501';
  elsif p_scope_type = 'branch'
    and not private.has_permission('manage_roles', p_branch_id) then
    raise exception 'You do not have permission to assign roles for this branch.' using errcode = '42501';
  elsif p_scope_type = 'district'
    and not private.has_district_permission('manage_roles', p_district_id) then
    raise exception 'You do not have permission to assign roles for this district.' using errcode = '42501';
  end if;

  if v_existing.profile_id = v_actor_profile_id then
    raise exception 'You cannot modify your own role assignment. Ask another authorized administrator.'
      using errcode = '42501';
  end if;

  if not exists (select 1 from public.roles as r where r.id = p_role_id and r.is_active) then
    raise exception 'The selected role is unavailable.' using errcode = '23503';
  end if;

  if not private.can_manage_target_role(v_existing.role_id)
    or not private.can_manage_target_role(p_role_id) then
    raise exception 'Only authorized administrators may modify this role assignment.'
      using errcode = '42501';
  end if;

  if p_scope_type = 'branch'
    and not exists (select 1 from public.church_branches as b where b.id = p_branch_id and b.status = 'active') then
    raise exception 'The selected branch does not exist or is inactive.' using errcode = '23503';
  end if;

  if p_scope_type = 'district'
    and not exists (select 1 from public.districts as d where d.id = p_district_id and d.status = 'active') then
    raise exception 'The selected district does not exist or is inactive.' using errcode = '23503';
  end if;

  if v_existing.is_active and exists (
    select 1
    from public.profile_role_assignments as a
    where a.id <> p_assignment_id
      and a.profile_id = v_existing.profile_id
      and a.role_id = p_role_id
      and a.scope_type = p_scope_type
      and a.branch_id is not distinct from p_branch_id
      and a.district_id is not distinct from p_district_id
      and a.is_active
  ) then
    raise exception 'An active role assignment with the same role and scope already exists for this member.'
      using errcode = '23505';
  end if;

  update public.profile_role_assignments
  set
    role_id = p_role_id,
    scope_type = p_scope_type,
    branch_id = p_branch_id,
    district_id = p_district_id,
    assigned_by_profile_id = v_actor_profile_id
  where id = p_assignment_id
  returning * into v_updated;

  return v_updated;
end;
$$;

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

  if v_assignment.profile_id = v_actor_profile_id then
    raise exception 'You cannot deactivate your own role assignment. Ask another authorized administrator.'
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

create or replace function public.delete_profile_role_assignment(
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
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  v_actor_profile_id := private.current_profile_id();
  if v_actor_profile_id is null then
    raise exception 'An active linked church profile is required.' using errcode = '42501';
  end if;

  select a.*
  into v_assignment
  from public.profile_role_assignments as a
  where a.id = p_assignment_id;

  if not found then
    return false;
  end if;

  if v_assignment.scope_type = 'church'
    and not private.has_permission('manage_roles', null) then
    raise exception 'You do not have permission to manage church-wide roles.' using errcode = '42501';
  elsif v_assignment.scope_type = 'branch'
    and not private.has_permission('manage_roles', v_assignment.branch_id) then
    raise exception 'You do not have permission to manage roles for this branch.' using errcode = '42501';
  elsif v_assignment.scope_type = 'district'
    and not private.has_district_permission('manage_roles', v_assignment.district_id) then
    raise exception 'You do not have permission to manage roles for this district.' using errcode = '42501';
  end if;

  if v_assignment.profile_id = v_actor_profile_id then
    raise exception 'You cannot delete your own role assignment. Ask another authorized administrator.'
      using errcode = '42501';
  end if;

  if not private.can_manage_target_role(v_assignment.role_id) then
    raise exception 'Only authorized administrators may remove this role assignment.'
      using errcode = '42501';
  end if;

  delete from public.profile_role_assignments
  where id = p_assignment_id;

  return true;
end;
$$;

-- 5. Write a clear summary audit log entry when global role permissions change.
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
  v_previous_keys text[];
  v_new_keys text[];
  v_added_keys text[];
  v_removed_keys text[];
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

  select coalesce(pg_catalog.array_agg(p.key order by p.key), '{}'::text[])
    into v_previous_keys
  from public.role_permissions as rp
  join public.permissions as p on p.id = rp.permission_id
  where rp.role_id = p_role_id;

  select coalesce(pg_catalog.array_agg(p.key order by p.key), '{}'::text[])
    into v_new_keys
  from public.permissions as p
  where p.id = any(v_permission_ids);

  select coalesce(pg_catalog.array_agg(k order by k), '{}'::text[])
    into v_added_keys
  from pg_catalog.unnest(v_new_keys) as k
  where not (k = any(v_previous_keys));

  select coalesce(pg_catalog.array_agg(k order by k), '{}'::text[])
    into v_removed_keys
  from pg_catalog.unnest(v_previous_keys) as k
  where not (k = any(v_new_keys));

  delete from public.role_permissions
  where role_id = p_role_id
    and not (permission_id = any(v_permission_ids));

  insert into public.role_permissions (role_id, permission_id)
  select p_role_id, pid
  from pg_catalog.unnest(v_permission_ids) as pid
  on conflict (role_id, permission_id) do nothing;

  if pg_catalog.array_length(v_added_keys, 1) is not null
    or pg_catalog.array_length(v_removed_keys, 1) is not null then
    insert into public.audit_logs (
      actor_profile_id,
      action,
      entity_type,
      entity_id,
      branch_id,
      details
    ) values (
      v_actor_profile_id,
      'role_permissions.updated',
      'role',
      p_role_id,
      null,
      pg_catalog.jsonb_build_object(
        'role_name', v_role.name,
        'added_permissions', v_added_keys,
        'removed_permissions', v_removed_keys,
        'resulting_permissions', v_new_keys
      )
    );
  end if;

  return query
  select rp.*
  from public.role_permissions as rp
  where rp.role_id = p_role_id
  order by rp.permission_id;
end;
$$;

revoke all on function public.assign_profile_role(uuid, uuid, text, uuid, uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.reactivate_profile_role_assignment(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.update_profile_role_assignment(uuid, uuid, text, uuid, uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.deactivate_profile_role_assignment(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.delete_profile_role_assignment(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.update_role_permissions(uuid, uuid[])
  from public, anon, authenticated, service_role;

grant execute on function public.assign_profile_role(uuid, uuid, text, uuid, uuid) to authenticated;
grant execute on function public.reactivate_profile_role_assignment(uuid) to authenticated;
grant execute on function public.update_profile_role_assignment(uuid, uuid, text, uuid, uuid) to authenticated;
grant execute on function public.deactivate_profile_role_assignment(uuid) to authenticated;
grant execute on function public.delete_profile_role_assignment(uuid) to authenticated;
grant execute on function public.update_role_permissions(uuid, uuid[]) to authenticated;

commit;
