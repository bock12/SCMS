-- CORE-RES-001: Protected church resource authoring and event resource reservations.
-- 1. Hardens public.church_resources read visibility (active members only for members_only;
--    managers can view draft/archived/staff_only items within their scope).
-- 2. Keeps direct INSERT/UPDATE/DELETE revoked on public.church_resources and introduces
--    audited SECURITY DEFINER RPCs: save_church_resource, delete_church_resource.
-- 3. Adds public.facility_resources and public.resource_reservations with branch-scoped RLS,
--    idempotency keys, oversubscription prevention (FOR UPDATE row locking), and audited RPCs:
--    save_facility_resource, reserve_event_resource, update_resource_reservation_status.

begin;

-- ---------------------------------------------------------------------------
-- 1. Harden church_resources visibility policies (SELECT-only for clients)
-- ---------------------------------------------------------------------------
revoke insert, update, delete, truncate on public.church_resources
  from public, anon, authenticated;

drop policy if exists resources_authenticated_read on public.church_resources;
create policy resources_authenticated_read
on public.church_resources for select to authenticated
using (
  status = 'published'
  and (
    visibility = 'public'
    or (
      visibility = 'members_only'
      and exists (
        select 1
        from public.profiles p
        where p.id = private.current_profile_id()
          and p.record_status = 'active'
          and p.membership_status = 'active'
      )
    )
    or (
      visibility = 'staff_only'
      and private.has_permission('manage_resources', branch_id)
    )
  )
  and (
    branch_id is null
    or exists (
      select 1
      from public.profiles p
      where p.id = private.current_profile_id()
        and p.branch_id = church_resources.branch_id
    )
    or private.can_access_branch(branch_id)
    or private.has_permission('view_resources', branch_id)
    or private.has_permission('manage_resources', branch_id)
  )
);

drop policy if exists resources_manager_read on public.church_resources;
create policy resources_manager_read
on public.church_resources for select to authenticated
using (
  (branch_id is null and private.has_permission('manage_resources', null))
  or (branch_id is not null and private.has_permission('manage_resources', branch_id))
);

-- ---------------------------------------------------------------------------
-- 2. Protected RPCs for public.church_resources
-- ---------------------------------------------------------------------------
create or replace function public.save_church_resource(
  p_resource_id uuid default null,
  p_branch_id uuid default null,
  p_title text default '',
  p_description text default '',
  p_category text default 'General',
  p_resource_type text default 'document',
  p_resource_url text default '',
  p_visibility text default 'members_only',
  p_status text default 'draft'
)
returns public.church_resources
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_profile_id uuid;
  v_existing public.church_resources;
  v_saved public.church_resources;
  v_title text;
  v_description text;
  v_category text;
  v_type text;
  v_url text;
  v_visibility text;
  v_status text;
  v_action text;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  v_actor_profile_id := private.current_profile_id();
  if v_actor_profile_id is null then
    raise exception 'An active linked church profile is required.' using errcode = '42501';
  end if;

  v_title := pg_catalog.btrim(coalesce(p_title, ''));
  v_description := pg_catalog.btrim(coalesce(p_description, ''));
  v_category := coalesce(nullif(pg_catalog.btrim(coalesce(p_category, '')), ''), 'General');
  v_type := pg_catalog.lower(pg_catalog.btrim(coalesce(p_resource_type, 'document')));
  v_url := pg_catalog.btrim(coalesce(p_resource_url, ''));
  v_visibility := pg_catalog.lower(pg_catalog.btrim(coalesce(p_visibility, 'members_only')));
  v_status := pg_catalog.lower(pg_catalog.btrim(coalesce(p_status, 'draft')));

  if char_length(v_title) < 1 or char_length(v_title) > 160 then
    raise exception 'Resource title must be between 1 and 160 characters.'
      using errcode = '22023';
  end if;

  if char_length(v_description) > 2000 then
    raise exception 'Resource description must not exceed 2000 characters.'
      using errcode = '22023';
  end if;

  if char_length(v_category) > 80 then
    raise exception 'Resource category must not exceed 80 characters.'
      using errcode = '22023';
  end if;

  if v_type not in ('document', 'video', 'audio', 'image', 'link') then
    raise exception 'Unsupported resource type.' using errcode = '22023';
  end if;

  if v_visibility not in ('public', 'members_only', 'staff_only') then
    raise exception 'Unsupported resource visibility.' using errcode = '22023';
  end if;

  if v_status not in ('draft', 'published', 'archived') then
    raise exception 'Unsupported resource status.' using errcode = '22023';
  end if;

  if char_length(v_url) < 8
     or char_length(v_url) > 2048
     or v_url !~* '^https?://[^[:space:]]+$' then
    raise exception 'Resource URL must be a valid http:// or https:// address.'
      using errcode = '22023';
  end if;

  if p_branch_id is not null and not exists (
    select 1
    from public.church_branches as b
    where b.id = p_branch_id
      and b.status = 'active'
  ) then
    raise exception 'The selected branch does not exist or is inactive.'
      using errcode = '23503';
  end if;

  if not private.has_permission('manage_resources', p_branch_id) then
    raise exception 'You do not have permission to manage resources for this scope.'
      using errcode = '42501';
  end if;

  if p_resource_id is null then
    insert into public.church_resources (
      branch_id,
      title,
      description,
      category,
      resource_type,
      resource_url,
      visibility,
      status,
      created_by_profile_id
    ) values (
      p_branch_id,
      v_title,
      nullif(v_description, ''),
      v_category,
      v_type,
      v_url,
      v_visibility,
      v_status,
      v_actor_profile_id
    )
    returning * into v_saved;

    v_action := case
      when v_status = 'published' then 'resource.published'
      when v_status = 'archived' then 'resource.archived'
      else 'resource.created'
    end;
  else
    select r.*
      into v_existing
    from public.church_resources as r
    where r.id = p_resource_id
    for update;

    if not found then
      raise exception 'The selected resource does not exist.' using errcode = 'P0002';
    end if;

    if not private.has_permission('manage_resources', v_existing.branch_id) then
      raise exception 'You do not have permission to edit this resource.'
        using errcode = '42501';
    end if;

    update public.church_resources
    set
      branch_id = p_branch_id,
      title = v_title,
      description = nullif(v_description, ''),
      category = v_category,
      resource_type = v_type,
      resource_url = v_url,
      visibility = v_visibility,
      status = v_status,
      updated_at = now()
    where id = p_resource_id
    returning * into v_saved;

    if v_existing.status <> 'published' and v_status = 'published' then
      v_action := 'resource.published';
    elsif v_existing.status <> 'archived' and v_status = 'archived' then
      v_action := 'resource.archived';
    else
      v_action := 'resource.updated';
    end if;
  end if;

  insert into public.audit_logs (
    actor_profile_id,
    action,
    entity_type,
    entity_id,
    branch_id,
    details
  ) values (
    v_actor_profile_id,
    v_action,
    'church_resource',
    v_saved.id,
    v_saved.branch_id,
    pg_catalog.jsonb_build_object(
      'title', v_saved.title,
      'category', v_saved.category,
      'resource_type', v_saved.resource_type,
      'visibility', v_saved.visibility,
      'status', v_saved.status
    )
  );

  return v_saved;
end;
$$;

create or replace function public.delete_church_resource(
  p_resource_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_profile_id uuid;
  v_existing public.church_resources;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  v_actor_profile_id := private.current_profile_id();
  if v_actor_profile_id is null then
    raise exception 'An active linked church profile is required.' using errcode = '42501';
  end if;

  select r.*
    into v_existing
  from public.church_resources as r
  where r.id = p_resource_id
  for update;

  if not found then
    return false;
  end if;

  if not private.has_permission('manage_resources', v_existing.branch_id) then
    raise exception 'You do not have permission to delete this resource.'
      using errcode = '42501';
  end if;

  delete from public.church_resources
  where id = p_resource_id;

  insert into public.audit_logs (
    actor_profile_id,
    action,
    entity_type,
    entity_id,
    branch_id,
    details
  ) values (
    v_actor_profile_id,
    'resource.deleted',
    'church_resource',
    v_existing.id,
    v_existing.branch_id,
    pg_catalog.jsonb_build_object(
      'title', v_existing.title,
      'visibility', v_existing.visibility,
      'status', v_existing.status
    )
  );

  return true;
end;
$$;

revoke all on function public.save_church_resource(uuid, uuid, text, text, text, text, text, text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.delete_church_resource(uuid)
  from public, anon, authenticated, service_role;

grant execute on function public.save_church_resource(uuid, uuid, text, text, text, text, text, text, text)
  to authenticated;
grant execute on function public.delete_church_resource(uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Facility / equipment resource inventory and event reservations
-- ---------------------------------------------------------------------------
create table if not exists public.facility_resources (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.church_branches(id) on delete restrict,
  name text not null,
  category text not null default 'Venue & Rooms',
  total_quantity integer not null check (total_quantity >= 1),
  unit_rental_cost_sle numeric(12,2) not null default 0 check (unit_rental_cost_sle >= 0),
  location text not null default '',
  status text not null default 'available'
    check (status in ('available', 'maintenance', 'retired')),
  created_by_profile_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint facility_resource_name_nonblank check (length(btrim(name)) > 0)
);

create index if not exists ix_facility_resources_branch_status
  on public.facility_resources (branch_id, status);

create table if not exists public.resource_reservations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete restrict,
  resource_id uuid not null references public.facility_resources(id) on delete restrict,
  branch_id uuid references public.church_branches(id) on delete restrict,
  quantity_reserved integer not null check (quantity_reserved >= 1),
  unit_cost_snapshot_sle numeric(12,2) not null default 0 check (unit_cost_snapshot_sle >= 0),
  rental_cost_sle numeric(12,2) not null default 0 check (rental_cost_sle >= 0),
  status text not null default 'confirmed'
    check (status in ('pending', 'confirmed', 'returned', 'cancelled')),
  idempotency_key text,
  notes text,
  reserved_by_profile_id uuid references public.profiles(id) on delete set null,
  reserved_at timestamptz not null default now(),
  returned_at timestamptz,
  cancelled_at timestamptz,
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_resource_reservations_idempotency
  on public.resource_reservations (idempotency_key)
  where idempotency_key is not null;
create index if not exists ix_resource_reservations_resource_status
  on public.resource_reservations (resource_id, status);
create index if not exists ix_resource_reservations_event
  on public.resource_reservations (event_id, reserved_at desc);

alter table public.facility_resources enable row level security;
alter table public.resource_reservations enable row level security;

revoke all on public.facility_resources, public.resource_reservations
  from public, anon, authenticated;
grant select on public.facility_resources, public.resource_reservations
  to authenticated;

drop policy if exists facility_resources_read on public.facility_resources;
create policy facility_resources_read
on public.facility_resources for select to authenticated
using (
  branch_id is null
  or private.can_access_branch(branch_id)
  or private.has_permission('view_resources', branch_id)
  or private.has_permission('manage_resources', branch_id)
  or private.has_permission('manage_events', branch_id)
);

drop policy if exists resource_reservations_read on public.resource_reservations;
create policy resource_reservations_read
on public.resource_reservations for select to authenticated
using (
  reserved_by_profile_id = private.current_profile_id()
  or private.has_permission('manage_resources', branch_id)
  or private.has_permission('manage_events', branch_id)
  or private.has_permission('view_events', branch_id)
);

create or replace function public.save_facility_resource(
  p_resource_id uuid default null,
  p_branch_id uuid default null,
  p_name text default '',
  p_category text default 'Venue & Rooms',
  p_total_quantity integer default 1,
  p_unit_rental_cost_sle numeric default 0,
  p_location text default '',
  p_status text default 'available'
)
returns public.facility_resources
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_profile_id uuid;
  v_existing public.facility_resources;
  v_saved public.facility_resources;
  v_name text;
  v_category text;
  v_location text;
  v_status text;
  v_active_reserved integer;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  v_actor_profile_id := private.current_profile_id();
  if v_actor_profile_id is null then
    raise exception 'An active linked church profile is required.' using errcode = '42501';
  end if;

  v_name := pg_catalog.btrim(coalesce(p_name, ''));
  v_category := coalesce(nullif(pg_catalog.btrim(coalesce(p_category, '')), ''), 'Venue & Rooms');
  v_location := pg_catalog.btrim(coalesce(p_location, ''));
  v_status := pg_catalog.lower(pg_catalog.btrim(coalesce(p_status, 'available')));

  if char_length(v_name) < 1 or char_length(v_name) > 160 then
    raise exception 'Resource name must be between 1 and 160 characters.'
      using errcode = '22023';
  end if;

  if p_total_quantity is null or p_total_quantity < 1 then
    raise exception 'Total quantity must be at least 1.' using errcode = '22023';
  end if;

  if p_unit_rental_cost_sle is null or p_unit_rental_cost_sle < 0 then
    raise exception 'Unit rental cost cannot be negative.' using errcode = '22023';
  end if;

  if v_status not in ('available', 'maintenance', 'retired') then
    raise exception 'Unsupported facility resource status.' using errcode = '22023';
  end if;

  if p_branch_id is not null and not exists (
    select 1 from public.church_branches b
    where b.id = p_branch_id and b.status = 'active'
  ) then
    raise exception 'The selected branch does not exist or is inactive.'
      using errcode = '23503';
  end if;

  if not private.has_permission('manage_resources', p_branch_id) then
    raise exception 'You do not have permission to manage facility resources for this scope.'
      using errcode = '42501';
  end if;

  if p_resource_id is null then
    insert into public.facility_resources (
      branch_id,
      name,
      category,
      total_quantity,
      unit_rental_cost_sle,
      location,
      status,
      created_by_profile_id
    ) values (
      p_branch_id,
      v_name,
      v_category,
      p_total_quantity,
      p_unit_rental_cost_sle,
      v_location,
      v_status,
      v_actor_profile_id
    )
    returning * into v_saved;
  else
    select fr.*
      into v_existing
    from public.facility_resources as fr
    where fr.id = p_resource_id
    for update;

    if not found then
      raise exception 'Facility resource not found.' using errcode = 'P0002';
    end if;

    if not private.has_permission('manage_resources', v_existing.branch_id) then
      raise exception 'You do not have permission to edit this facility resource.'
        using errcode = '42501';
    end if;

    select coalesce(sum(rr.quantity_reserved), 0)::integer
      into v_active_reserved
    from public.resource_reservations as rr
    where rr.resource_id = p_resource_id
      and rr.status in ('pending', 'confirmed');

    if p_total_quantity < v_active_reserved then
      raise exception 'Total quantity (%) cannot be less than currently reserved quantity (%).',
        p_total_quantity, v_active_reserved
        using errcode = '22023';
    end if;

    update public.facility_resources
    set
      branch_id = p_branch_id,
      name = v_name,
      category = v_category,
      total_quantity = p_total_quantity,
      unit_rental_cost_sle = p_unit_rental_cost_sle,
      location = v_location,
      status = v_status,
      updated_at = now()
    where id = p_resource_id
    returning * into v_saved;
  end if;

  insert into public.audit_logs (
    actor_profile_id, action, entity_type, entity_id, branch_id, details
  ) values (
    v_actor_profile_id,
    case when p_resource_id is null then 'facility_resource.created' else 'facility_resource.updated' end,
    'facility_resource',
    v_saved.id,
    v_saved.branch_id,
    pg_catalog.jsonb_build_object(
      'name', v_saved.name,
      'category', v_saved.category,
      'total_quantity', v_saved.total_quantity,
      'unit_rental_cost_sle', v_saved.unit_rental_cost_sle,
      'status', v_saved.status
    )
  );

  return v_saved;
end;
$$;

create or replace function public.reserve_event_resource(
  p_event_id uuid,
  p_resource_id uuid,
  p_quantity integer default 1,
  p_notes text default null,
  p_idempotency_key text default null
)
returns public.resource_reservations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_profile_id uuid;
  v_event public.events;
  v_resource public.facility_resources;
  v_existing public.resource_reservations;
  v_reserved_qty integer;
  v_saved public.resource_reservations;
  v_idem_key text;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  v_actor_profile_id := private.current_profile_id();
  if v_actor_profile_id is null then
    raise exception 'An active linked church profile is required.' using errcode = '42501';
  end if;

  if p_quantity is null or p_quantity < 1 then
    raise exception 'Reservation quantity must be at least 1.' using errcode = '22023';
  end if;

  v_idem_key := nullif(pg_catalog.btrim(coalesce(p_idempotency_key, '')), '');

  if v_idem_key is not null then
    select rr.*
      into v_existing
    from public.resource_reservations as rr
    where rr.idempotency_key = v_idem_key;

    if found then
      if v_existing.event_id = p_event_id
         and v_existing.resource_id = p_resource_id
         and (
           private.has_permission('manage_resources', v_existing.branch_id)
           or private.has_permission('manage_events', v_existing.branch_id)
         ) then
        return v_existing;
      end if;
      raise exception 'Idempotency key has already been used for a different reservation.'
        using errcode = '23505';
    end if;
  end if;

  select e.*
    into v_event
  from public.events as e
  where e.id = p_event_id;

  if not found then
    raise exception 'The selected event does not exist.' using errcode = 'P0002';
  end if;

  if not (
    private.has_permission('manage_resources', v_event.branch_id)
    or private.has_permission('manage_events', v_event.branch_id)
  ) then
    raise exception 'You do not have permission to reserve resources for this event.'
      using errcode = '42501';
  end if;

  select fr.*
    into v_resource
  from public.facility_resources as fr
  where fr.id = p_resource_id
  for update;

  if not found then
    raise exception 'The selected resource does not exist.' using errcode = 'P0002';
  end if;

  if v_resource.branch_id is not null
     and v_event.branch_id is not null
     and v_resource.branch_id <> v_event.branch_id then
    raise exception 'This resource belongs to a different branch than the event.'
      using errcode = '42501';
  end if;

  if v_resource.status <> 'available' then
    raise exception 'This resource is currently unavailable for reservation (%).', v_resource.status
      using errcode = '22023';
  end if;

  select coalesce(sum(rr.quantity_reserved), 0)::integer
    into v_reserved_qty
  from public.resource_reservations as rr
  where rr.resource_id = p_resource_id
    and rr.status in ('pending', 'confirmed');

  if v_reserved_qty + p_quantity > v_resource.total_quantity then
    raise exception 'Insufficient quantity available. Requested %, available %.',
      p_quantity, greatest(v_resource.total_quantity - v_reserved_qty, 0)
      using errcode = '22023';
  end if;

  insert into public.resource_reservations (
    event_id,
    resource_id,
    branch_id,
    quantity_reserved,
    unit_cost_snapshot_sle,
    rental_cost_sle,
    status,
    idempotency_key,
    notes,
    reserved_by_profile_id
  ) values (
    p_event_id,
    p_resource_id,
    coalesce(v_event.branch_id, v_resource.branch_id),
    p_quantity,
    v_resource.unit_rental_cost_sle,
    v_resource.unit_rental_cost_sle * p_quantity,
    'confirmed',
    v_idem_key,
    nullif(pg_catalog.btrim(coalesce(p_notes, '')), ''),
    v_actor_profile_id
  )
  returning * into v_saved;

  insert into public.audit_logs (
    actor_profile_id, action, entity_type, entity_id, branch_id, details
  ) values (
    v_actor_profile_id,
    'resource_reservation.created',
    'resource_reservation',
    v_saved.id,
    v_saved.branch_id,
    pg_catalog.jsonb_build_object(
      'event_id', v_saved.event_id,
      'resource_id', v_saved.resource_id,
      'quantity_reserved', v_saved.quantity_reserved,
      'rental_cost_sle', v_saved.rental_cost_sle
    )
  );

  return v_saved;
end;
$$;

create or replace function public.update_resource_reservation_status(
  p_reservation_id uuid,
  p_status text,
  p_notes text default null
)
returns public.resource_reservations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_profile_id uuid;
  v_existing public.resource_reservations;
  v_saved public.resource_reservations;
  v_status text;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  v_actor_profile_id := private.current_profile_id();
  if v_actor_profile_id is null then
    raise exception 'An active linked church profile is required.' using errcode = '42501';
  end if;

  v_status := pg_catalog.lower(pg_catalog.btrim(coalesce(p_status, '')));
  if v_status not in ('confirmed', 'returned', 'cancelled') then
    raise exception 'Unsupported reservation status.' using errcode = '22023';
  end if;

  select rr.*
    into v_existing
  from public.resource_reservations as rr
  where rr.id = p_reservation_id
  for update;

  if not found then
    raise exception 'Reservation not found.' using errcode = 'P0002';
  end if;

  if not (
    private.has_permission('manage_resources', v_existing.branch_id)
    or private.has_permission('manage_events', v_existing.branch_id)
  ) then
    raise exception 'You do not have permission to update this reservation.'
      using errcode = '42501';
  end if;

  if v_existing.status in ('returned', 'cancelled') and v_existing.status <> v_status then
    raise exception 'Closed reservations (%) cannot transition to %.', v_existing.status, v_status
      using errcode = '22023';
  end if;

  update public.resource_reservations
  set
    status = v_status,
    notes = coalesce(nullif(pg_catalog.btrim(coalesce(p_notes, '')), ''), notes),
    returned_at = case when v_status = 'returned' then coalesce(returned_at, now()) else returned_at end,
    cancelled_at = case when v_status = 'cancelled' then coalesce(cancelled_at, now()) else cancelled_at end,
    updated_at = now()
  where id = p_reservation_id
  returning * into v_saved;

  insert into public.audit_logs (
    actor_profile_id, action, entity_type, entity_id, branch_id, details
  ) values (
    v_actor_profile_id,
    'resource_reservation.' || v_status,
    'resource_reservation',
    v_saved.id,
    v_saved.branch_id,
    pg_catalog.jsonb_build_object(
      'event_id', v_saved.event_id,
      'resource_id', v_saved.resource_id,
      'previous_status', v_existing.status,
      'status', v_saved.status
    )
  );

  return v_saved;
end;
$$;

revoke all on function public.save_facility_resource(uuid, uuid, text, text, integer, numeric, text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.reserve_event_resource(uuid, uuid, integer, text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.update_resource_reservation_status(uuid, text, text)
  from public, anon, authenticated, service_role;

grant execute on function public.save_facility_resource(uuid, uuid, text, text, integer, numeric, text, text)
  to authenticated;
grant execute on function public.reserve_event_resource(uuid, uuid, integer, text, text)
  to authenticated;
grant execute on function public.update_resource_reservation_status(uuid, text, text)
  to authenticated;

commit;
