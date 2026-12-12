-- Phase 1 / Task 5: Private & Shared Prayer Requests + Raise-Hand Stage Request Workflows
-- Builds directly on stream_prayer_requests, stream_join_requests, RBAC permissions
-- (approve_stream_stage, view_private_prayer_requests, manage_streams), and audit_logs from Task 2.

begin;

-- 1. Stream-access validation helper for member interactive participation (stage & prayer).
create or replace function private.can_participate_in_stream(
  p_stream public.streams,
  p_profile_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_stream.id is null or p_profile_id is null then
    return false;
  end if;

  if private.has_permission('manage_streams', p_stream.branch_id)
     or private.has_permission('approve_stream_stage', p_stream.branch_id)
     or private.has_permission('view_private_prayer_requests', p_stream.branch_id) then
    return true;
  end if;

  if p_stream.visibility = 'private' then
    return false;
  end if;

  return (
    p_stream.branch_id is null
    or exists (
      select 1
      from public.profiles as mp
      where mp.id = p_profile_id
        and mp.branch_id = p_stream.branch_id
    )
    or private.can_access_branch(p_stream.branch_id)
    or private.has_permission('view_streams', p_stream.branch_id)
  );
end;
$$;

revoke all on function private.can_participate_in_stream(public.streams, uuid)
  from public, anon, authenticated, service_role;

-- 2. Audit trigger for stream_prayer_requests (never logs raw confidential request_text).
create or replace function private.audit_stream_prayer_request_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.stream_prayer_requests%rowtype;
  v_stream public.streams%rowtype;
  v_action text;
  v_actor_id uuid;
begin
  v_row := coalesce(new, old);

  select * into v_stream
  from public.streams
  where id = v_row.stream_id;

  if tg_op = 'INSERT' then
    v_action := 'stream.prayer.submitted';
    v_actor_id := coalesce(private.current_profile_id(), new.profile_id);
  elsif tg_op = 'DELETE' then
    v_action := 'stream.prayer.deleted';
    v_actor_id := coalesce(private.current_profile_id(), old.reviewed_by_profile_id, old.profile_id);
  elsif old.status is distinct from new.status then
    v_action := 'stream.prayer.status_changed';
    v_actor_id := coalesce(private.current_profile_id(), new.reviewed_by_profile_id, new.profile_id);
  elsif old.assigned_to_profile_id is distinct from new.assigned_to_profile_id then
    v_action := 'stream.prayer.assigned';
    v_actor_id := coalesce(private.current_profile_id(), new.reviewed_by_profile_id, new.profile_id);
  else
    return null;
  end if;

  insert into public.audit_logs (
    actor_profile_id,
    action,
    entity_type,
    entity_id,
    branch_id,
    details
  )
  values (
    v_actor_id,
    v_action,
    'stream_prayer_request',
    v_row.id,
    v_stream.branch_id,
    pg_catalog.jsonb_build_object(
      'stream_id', v_row.stream_id,
      'target_profile_id', v_row.profile_id,
      'privacy_level', v_row.privacy_level,
      'old_status', case when tg_op in ('UPDATE', 'DELETE') then old.status else null end,
      'new_status', case when tg_op in ('INSERT', 'UPDATE') then new.status else null end,
      'assigned_to_profile_id', v_row.assigned_to_profile_id
    )
  );

  return null;
end;
$$;

revoke all on function private.audit_stream_prayer_request_changes()
  from public, anon, authenticated, service_role;

drop trigger if exists trg_audit_stream_prayer_request_changes on public.stream_prayer_requests;
create trigger trg_audit_stream_prayer_request_changes
  after insert or update or delete
  on public.stream_prayer_requests
  for each row
  execute function private.audit_stream_prayer_request_changes();

-- 3. Auto-expire active stage requests when a broadcast closes stage_enabled or leaves live state.
create or replace function private.expire_stage_requests_on_stream_close()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (not coalesce(new.stage_enabled, false) or new.status <> 'live')
     and (
       coalesce(old.stage_enabled, false) is distinct from coalesce(new.stage_enabled, false)
       or old.status is distinct from new.status
     ) then
    update public.stream_join_requests
    set status = 'expired',
        stage_left_at = case
          when status = 'on_stage' then coalesce(stage_left_at, now())
          else stage_left_at
        end
    where stream_id = new.id
      and status in ('pending', 'approved', 'on_stage');
  end if;

  return null;
end;
$$;

revoke all on function private.expire_stage_requests_on_stream_close()
  from public, anon, authenticated, service_role;

drop trigger if exists trg_streams_expire_stage_requests on public.streams;
create trigger trg_streams_expire_stage_requests
  after update of status, stage_enabled
  on public.streams
  for each row
  execute function private.expire_stage_requests_on_stream_close();

-- 4. Toggle Raise-Hand interactive stage availability on a broadcast.
create or replace function public.set_stream_stage_enabled(
  p_stream_id uuid,
  p_stage_enabled boolean
)
returns public.streams
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_stream public.streams%rowtype;
  v_updated public.streams%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  v_profile_id := private.current_profile_id();
  if v_profile_id is null then
    raise exception 'Active member profile is required'
      using errcode = '42501';
  end if;

  select * into v_stream
  from public.streams
  where id = p_stream_id
  for update;

  if not found then
    raise exception 'Broadcast not found'
      using errcode = 'P0002';
  end if;

  if not private.has_permission('approve_stream_stage', v_stream.branch_id)
     and not private.has_permission('manage_streams', v_stream.branch_id) then
    raise exception 'Insufficient permission to configure live stage access in this scope'
      using errcode = '42501';
  end if;

  if coalesce(p_stage_enabled, false) and v_stream.status in ('ended', 'archived', 'cancelled') then
    raise exception 'Cannot enable interactive stage on a broadcast that has ended or been cancelled.'
      using errcode = '22023';
  end if;

  update public.streams
  set stage_enabled = coalesce(p_stage_enabled, false),
      updated_at = now()
  where id = p_stream_id
  returning * into v_updated;

  return v_updated;
end;
$$;

revoke all on function public.set_stream_stage_enabled(uuid, boolean)
  from public, anon, service_role;
grant execute on function public.set_stream_stage_enabled(uuid, boolean)
  to authenticated;

-- 5. Prayer Request RPCs (private isolation + shared congregation prayer queue).
create or replace function public.list_stream_prayer_requests(
  p_stream_id uuid
)
returns table (
  id uuid,
  stream_id uuid,
  profile_id uuid,
  request_text text,
  privacy_level text,
  status text,
  assigned_to_profile_id uuid,
  reviewed_by_profile_id uuid,
  reviewed_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz,
  requester_first_name text,
  requester_last_name text,
  requester_avatar_url text,
  assignee_first_name text,
  assignee_last_name text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_stream public.streams%rowtype;
  v_can_view_private boolean;
  v_can_manage_streams boolean;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  v_profile_id := private.current_profile_id();
  if v_profile_id is null then
    raise exception 'Active member profile is required'
      using errcode = '42501';
  end if;

  select * into v_stream
  from public.streams
  where public.streams.id = p_stream_id;

  if not found then
    raise exception 'Broadcast not found'
      using errcode = 'P0002';
  end if;

  if not private.can_participate_in_stream(v_stream, v_profile_id) then
    raise exception 'Insufficient permission to view prayer requests for this broadcast'
      using errcode = '42501';
  end if;

  v_can_view_private := private.has_permission('view_private_prayer_requests', v_stream.branch_id);
  v_can_manage_streams := private.has_permission('manage_streams', v_stream.branch_id);

  return query
  select
    r.id,
    r.stream_id,
    r.profile_id,
    r.request_text,
    r.privacy_level,
    r.status,
    r.assigned_to_profile_id,
    r.reviewed_by_profile_id,
    r.reviewed_at,
    r.created_at,
    r.updated_at,
    req.first_name as requester_first_name,
    req.last_name as requester_last_name,
    req.avatar_url as requester_avatar_url,
    asg.first_name as assignee_first_name,
    asg.last_name as assignee_last_name
  from public.stream_prayer_requests r
  join public.profiles req on req.id = r.profile_id
  left join public.profiles asg on asg.id = r.assigned_to_profile_id
  where r.stream_id = p_stream_id
    and (
      r.profile_id = v_profile_id
      or (
        r.privacy_level = 'private'
        and (
          r.assigned_to_profile_id = v_profile_id
          or v_can_view_private
        )
      )
      or (
        r.privacy_level = 'shared'
        and (
          r.assigned_to_profile_id = v_profile_id
          or v_can_view_private
          or v_can_manage_streams
          or (
            r.status <> 'archived'
            and v_stream.visibility <> 'private'
            and v_stream.status = any (array['live', 'ended', 'archived'])
          )
        )
      )
    )
  order by r.created_at desc;
end;
$$;

revoke all on function public.list_stream_prayer_requests(uuid)
  from public, anon, service_role;
grant execute on function public.list_stream_prayer_requests(uuid)
  to authenticated;

create or replace function public.submit_stream_prayer_request(
  p_stream_id uuid,
  p_request_text text,
  p_privacy_level text default 'private'
)
returns public.stream_prayer_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_stream public.streams%rowtype;
  v_text text := pg_catalog.btrim(coalesce(p_request_text, ''));
  v_privacy text := lower(pg_catalog.btrim(coalesce(p_privacy_level, 'private')));
  v_created public.stream_prayer_requests%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  v_profile_id := private.current_profile_id();
  if v_profile_id is null then
    raise exception 'Active member profile is required'
      using errcode = '42501';
  end if;

  if v_text = '' then
    raise exception 'Please enter your prayer request before submitting.'
      using errcode = '22023';
  end if;

  if pg_catalog.length(v_text) > 1500 then
    raise exception 'Prayer request cannot exceed 1500 characters.'
      using errcode = '22001';
  end if;

  if v_privacy not in ('private', 'shared') then
    raise exception 'Prayer privacy level must be private or shared.'
      using errcode = '22023';
  end if;

  select * into v_stream
  from public.streams
  where id = p_stream_id
  for key share;

  if not found then
    raise exception 'Broadcast not found'
      using errcode = 'P0002';
  end if;

  if v_stream.status = 'cancelled' then
    raise exception 'Prayer requests cannot be submitted to a cancelled broadcast.'
      using errcode = '42501';
  end if;

  if not private.can_participate_in_stream(v_stream, v_profile_id) then
    raise exception 'Insufficient permission to submit prayer requests on this broadcast.'
      using errcode = '42501';
  end if;

  insert into public.stream_prayer_requests (
    stream_id,
    profile_id,
    request_text,
    privacy_level,
    status
  )
  values (
    p_stream_id,
    v_profile_id,
    v_text,
    v_privacy,
    'pending'
  )
  returning * into v_created;

  return v_created;
end;
$$;

revoke all on function public.submit_stream_prayer_request(uuid, text, text)
  from public, anon, service_role;
grant execute on function public.submit_stream_prayer_request(uuid, text, text)
  to authenticated;

create or replace function public.update_stream_prayer_request(
  p_prayer_id uuid,
  p_status text default null,
  p_assigned_to_profile_id uuid default null,
  p_clear_assignee boolean default false
)
returns public.stream_prayer_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_existing public.stream_prayer_requests%rowtype;
  v_stream public.streams%rowtype;
  v_can_view_private boolean;
  v_can_manage_streams boolean;
  v_next_status text := nullif(lower(pg_catalog.btrim(coalesce(p_status, ''))), '');
  v_next_assignee uuid;
  v_assignee_profile public.profiles%rowtype;
  v_updated public.stream_prayer_requests%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  v_profile_id := private.current_profile_id();
  if v_profile_id is null then
    raise exception 'Active member profile is required'
      using errcode = '42501';
  end if;

  select * into v_existing
  from public.stream_prayer_requests
  where id = p_prayer_id
  for update;

  if not found then
    raise exception 'Prayer request not found'
      using errcode = 'P0002';
  end if;

  select * into v_stream
  from public.streams
  where id = v_existing.stream_id;

  if not found then
    raise exception 'Broadcast not found'
      using errcode = '23503';
  end if;

  v_can_view_private := private.has_permission('view_private_prayer_requests', v_stream.branch_id);
  v_can_manage_streams := private.has_permission('manage_streams', v_stream.branch_id);

  if v_existing.privacy_level = 'private' then
    if not v_can_view_private and v_existing.assigned_to_profile_id is distinct from v_profile_id then
      raise exception 'Insufficient permission to steward private prayer requests.'
        using errcode = '42501';
    end if;
  else
    if not v_can_view_private
       and not v_can_manage_streams
       and v_existing.assigned_to_profile_id is distinct from v_profile_id then
      raise exception 'Insufficient permission to update prayer request status.'
        using errcode = '42501';
    end if;
  end if;

  if v_next_status is not null
     and v_next_status not in ('pending', 'praying', 'answered', 'archived') then
    raise exception 'Unsupported prayer request status: %', v_next_status
      using errcode = '22023';
  end if;

  if coalesce(p_clear_assignee, false) then
    if v_existing.privacy_level = 'private' and not v_can_view_private then
      raise exception 'Only pastoral prayer stewards can reassign private prayer requests.'
        using errcode = '42501';
    end if;
    v_next_assignee := null;
  elsif p_assigned_to_profile_id is not null then
    if v_existing.privacy_level = 'private' and not v_can_view_private then
      raise exception 'Only pastoral prayer stewards can assign private prayer requests.'
        using errcode = '42501';
    end if;

    select * into v_assignee_profile
    from public.profiles
    where id = p_assigned_to_profile_id;

    if not found
       or v_assignee_profile.portal_access_status <> 'active'
       or coalesce(v_assignee_profile.membership_status, 'active') = 'archived' then
      raise exception 'Assigned steward must have an active portal profile.'
        using errcode = '22023';
    end if;

    v_next_assignee := p_assigned_to_profile_id;
  else
    v_next_assignee := v_existing.assigned_to_profile_id;
  end if;

  update public.stream_prayer_requests
  set status = coalesce(v_next_status, v_existing.status),
      assigned_to_profile_id = v_next_assignee,
      reviewed_by_profile_id = v_profile_id,
      reviewed_at = now(),
      updated_at = now()
  where id = p_prayer_id
  returning * into v_updated;

  return v_updated;
end;
$$;

revoke all on function public.update_stream_prayer_request(uuid, text, uuid, boolean)
  from public, anon, service_role;
grant execute on function public.update_stream_prayer_request(uuid, text, uuid, boolean)
  to authenticated;

create or replace function public.delete_stream_prayer_request(
  p_prayer_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_existing public.stream_prayer_requests%rowtype;
  v_stream public.streams%rowtype;
  v_can_view_private boolean;
  v_can_manage_streams boolean;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  v_profile_id := private.current_profile_id();
  if v_profile_id is null then
    raise exception 'Active member profile is required'
      using errcode = '42501';
  end if;

  select * into v_existing
  from public.stream_prayer_requests
  where id = p_prayer_id
  for update;

  if not found then
    raise exception 'Prayer request not found'
      using errcode = 'P0002';
  end if;

  select * into v_stream
  from public.streams
  where id = v_existing.stream_id;

  if not found then
    raise exception 'Broadcast not found'
      using errcode = '23503';
  end if;

  v_can_view_private := private.has_permission('view_private_prayer_requests', v_stream.branch_id);
  v_can_manage_streams := private.has_permission('manage_streams', v_stream.branch_id);

  if v_existing.profile_id <> v_profile_id then
    if v_existing.privacy_level = 'private' and not v_can_view_private then
      raise exception 'Insufficient permission to delete private prayer requests.'
        using errcode = '42501';
    elsif v_existing.privacy_level = 'shared' and not v_can_view_private and not v_can_manage_streams then
      raise exception 'Insufficient permission to delete this prayer request.'
        using errcode = '42501';
    end if;
  end if;

  delete from public.stream_prayer_requests
  where id = p_prayer_id;

  return true;
end;
$$;

revoke all on function public.delete_stream_prayer_request(uuid)
  from public, anon, service_role;
grant execute on function public.delete_stream_prayer_request(uuid)
  to authenticated;

-- 6. Raise-Hand Interactive Stage Participation RPCs.
create or replace function public.list_stream_join_requests(
  p_stream_id uuid
)
returns table (
  id uuid,
  stream_id uuid,
  profile_id uuid,
  request_type text,
  note text,
  status text,
  reviewed_by_profile_id uuid,
  reviewed_at timestamptz,
  expires_at timestamptz,
  stage_joined_at timestamptz,
  stage_left_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz,
  member_first_name text,
  member_last_name text,
  member_avatar_url text,
  reviewer_first_name text,
  reviewer_last_name text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_stream public.streams%rowtype;
  v_is_moderator boolean;
  v_can_participate boolean;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  v_profile_id := private.current_profile_id();
  if v_profile_id is null then
    raise exception 'Active member profile is required'
      using errcode = '42501';
  end if;

  select * into v_stream
  from public.streams
  where public.streams.id = p_stream_id;

  if not found then
    raise exception 'Broadcast not found'
      using errcode = 'P0002';
  end if;

  v_is_moderator := (
    private.has_permission('approve_stream_stage', v_stream.branch_id)
    or private.has_permission('manage_streams', v_stream.branch_id)
  );
  v_can_participate := private.can_participate_in_stream(v_stream, v_profile_id);

  if not v_is_moderator and not v_can_participate then
    raise exception 'Insufficient permission to view stage requests for this broadcast'
      using errcode = '42501';
  end if;

  return query
  select
    j.id,
    j.stream_id,
    j.profile_id,
    j.request_type,
    j.note,
    case
      when j.status = 'approved' and j.expires_at is not null and j.expires_at <= now() then 'expired'
      else j.status
    end as status,
    j.reviewed_by_profile_id,
    j.reviewed_at,
    j.expires_at,
    j.stage_joined_at,
    j.stage_left_at,
    j.created_at,
    j.updated_at,
    m.first_name as member_first_name,
    m.last_name as member_last_name,
    m.avatar_url as member_avatar_url,
    rev.first_name as reviewer_first_name,
    rev.last_name as reviewer_last_name
  from public.stream_join_requests j
  join public.profiles m on m.id = j.profile_id
  left join public.profiles rev on rev.id = j.reviewed_by_profile_id
  where j.stream_id = p_stream_id
    and (
      j.profile_id = v_profile_id
      or v_is_moderator
      or (
        j.status = 'on_stage'
        and v_stream.status = 'live'
        and v_stream.visibility <> 'private'
        and v_can_participate
      )
    )
  order by j.created_at desc;
end;
$$;

revoke all on function public.list_stream_join_requests(uuid)
  from public, anon, service_role;
grant execute on function public.list_stream_join_requests(uuid)
  to authenticated;

create or replace function public.submit_stream_join_request(
  p_stream_id uuid,
  p_request_type text default 'audio',
  p_note text default null
)
returns public.stream_join_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_stream public.streams%rowtype;
  v_req_type text := lower(pg_catalog.btrim(coalesce(p_request_type, 'audio')));
  v_note text := nullif(pg_catalog.btrim(coalesce(p_note, '')), '');
  v_created public.stream_join_requests%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  v_profile_id := private.current_profile_id();
  if v_profile_id is null then
    raise exception 'Active member profile is required'
      using errcode = '42501';
  end if;

  if v_req_type not in ('audio', 'audio_video') then
    raise exception 'Stage request type must be audio or audio_video.'
      using errcode = '22023';
  end if;

  if v_note is not null and pg_catalog.length(v_note) > 500 then
    raise exception 'Raise-Hand note cannot exceed 500 characters.'
      using errcode = '22001';
  end if;

  select * into v_stream
  from public.streams
  where id = p_stream_id
  for key share;

  if not found then
    raise exception 'Broadcast not found'
      using errcode = 'P0002';
  end if;

  if not private.can_participate_in_stream(v_stream, v_profile_id) then
    raise exception 'Insufficient permission to request live stage access for this broadcast.'
      using errcode = '42501';
  end if;

  if v_stream.status <> 'live' or not coalesce(v_stream.stage_enabled, false) then
    raise exception 'Interactive stage requests are only accepted while the broadcast is live with stage enabled.'
      using errcode = '42501';
  end if;

  -- Expire any lapsed approval for this member so a fresh request can be raised cleanly.
  update public.stream_join_requests
  set status = 'expired'
  where stream_id = p_stream_id
    and profile_id = v_profile_id
    and status = 'approved'
    and expires_at is not null
    and expires_at <= now();

  if exists (
    select 1
    from public.stream_join_requests
    where stream_id = p_stream_id
      and profile_id = v_profile_id
      and status in ('pending', 'approved', 'on_stage')
  ) then
    raise exception 'You already have an active stage request for this broadcast.'
      using errcode = '23505';
  end if;

  insert into public.stream_join_requests (
    stream_id,
    profile_id,
    request_type,
    note,
    status
  )
  values (
    p_stream_id,
    v_profile_id,
    v_req_type,
    v_note,
    'pending'
  )
  returning * into v_created;

  return v_created;
end;
$$;

revoke all on function public.submit_stream_join_request(uuid, text, text)
  from public, anon, service_role;
grant execute on function public.submit_stream_join_request(uuid, text, text)
  to authenticated;

create or replace function public.cancel_stream_join_request(
  p_request_id uuid
)
returns public.stream_join_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_existing public.stream_join_requests%rowtype;
  v_updated public.stream_join_requests%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  v_profile_id := private.current_profile_id();
  if v_profile_id is null then
    raise exception 'Active member profile is required'
      using errcode = '42501';
  end if;

  select * into v_existing
  from public.stream_join_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Stage participation request not found'
      using errcode = 'P0002';
  end if;

  if v_existing.profile_id <> v_profile_id then
    raise exception 'You can only withdraw or leave your own stage participation request.'
      using errcode = '42501';
  end if;

  if v_existing.status not in ('pending', 'approved', 'on_stage') then
    raise exception 'This stage request is already closed.'
      using errcode = '22023';
  end if;

  update public.stream_join_requests
  set status = case
        when v_existing.status = 'pending' then 'cancelled'
        else 'expired'
      end,
      stage_left_at = case
        when v_existing.status = 'on_stage' then coalesce(v_existing.stage_left_at, now())
        else v_existing.stage_left_at
      end
  where id = p_request_id
  returning * into v_updated;

  return v_updated;
end;
$$;

revoke all on function public.cancel_stream_join_request(uuid)
  from public, anon, service_role;
grant execute on function public.cancel_stream_join_request(uuid)
  to authenticated;

create or replace function public.review_stream_join_request(
  p_request_id uuid,
  p_decision text,
  p_ttl_minutes integer default 30
)
returns public.stream_join_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_existing public.stream_join_requests%rowtype;
  v_stream public.streams%rowtype;
  v_decision text := lower(pg_catalog.btrim(coalesce(p_decision, '')));
  v_ttl integer := coalesce(p_ttl_minutes, 30);
  v_now timestamptz := now();
  v_updated public.stream_join_requests%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  v_profile_id := private.current_profile_id();
  if v_profile_id is null then
    raise exception 'Active member profile is required'
      using errcode = '42501';
  end if;

  if v_decision not in ('approved', 'rejected', 'removed') then
    raise exception 'Stage moderation decision must be approved, rejected, or removed.'
      using errcode = '22023';
  end if;

  if v_ttl < 1 or v_ttl > 240 then
    raise exception 'Stage approval TTL must be between 1 and 240 minutes.'
      using errcode = '22023';
  end if;

  select * into v_existing
  from public.stream_join_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Stage participation request not found'
      using errcode = 'P0002';
  end if;

  select * into v_stream
  from public.streams
  where id = v_existing.stream_id
  for key share;

  if not found then
    raise exception 'Broadcast not found'
      using errcode = '23503';
  end if;

  if not private.has_permission('approve_stream_stage', v_stream.branch_id) then
    raise exception 'Insufficient permission to approve or remove stage participants in this scope.'
      using errcode = '42501';
  end if;

  if v_existing.profile_id = v_profile_id then
    raise exception 'Self-approval or self-moderation of stage participation requests is prohibited.'
      using errcode = '42501';
  end if;

  if v_decision = 'approved' then
    if v_existing.status <> 'pending' then
      raise exception 'Only pending stage requests can be approved.'
        using errcode = '22023';
    end if;

    update public.stream_join_requests
    set status = 'approved',
        reviewed_by_profile_id = v_profile_id,
        reviewed_at = v_now,
        expires_at = v_now + pg_catalog.make_interval(mins => v_ttl)
    where id = p_request_id
    returning * into v_updated;

  elsif v_decision = 'rejected' then
    if v_existing.status <> 'pending' then
      raise exception 'Only pending stage requests can be rejected.'
        using errcode = '22023';
    end if;

    update public.stream_join_requests
    set status = 'rejected',
        reviewed_by_profile_id = v_profile_id,
        reviewed_at = v_now,
        expires_at = null
    where id = p_request_id
    returning * into v_updated;

  else
    if v_existing.status not in ('pending', 'approved', 'on_stage') then
      raise exception 'Only pending, approved, or active stage participants can be removed.'
        using errcode = '22023';
    end if;

    update public.stream_join_requests
    set status = 'removed',
        reviewed_by_profile_id = v_profile_id,
        reviewed_at = v_now,
        expires_at = null,
        stage_left_at = case
          when v_existing.status = 'on_stage' then coalesce(v_existing.stage_left_at, v_now)
          else v_existing.stage_left_at
        end
    where id = p_request_id
    returning * into v_updated;
  end if;

  return v_updated;
end;
$$;

revoke all on function public.review_stream_join_request(uuid, text, integer)
  from public, anon, service_role;
grant execute on function public.review_stream_join_request(uuid, text, integer)
  to authenticated;

create or replace function public.enter_stream_stage(
  p_request_id uuid
)
returns public.stream_join_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_existing public.stream_join_requests%rowtype;
  v_stream public.streams%rowtype;
  v_updated public.stream_join_requests%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  v_profile_id := private.current_profile_id();
  if v_profile_id is null then
    raise exception 'Active member profile is required'
      using errcode = '42501';
  end if;

  select * into v_existing
  from public.stream_join_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Stage participation request not found'
      using errcode = 'P0002';
  end if;

  if v_existing.profile_id <> v_profile_id then
    raise exception 'Only the approved participant can join the stage with this request.'
      using errcode = '42501';
  end if;

  select * into v_stream
  from public.streams
  where id = v_existing.stream_id
  for key share;

  if not found then
    raise exception 'Broadcast not found'
      using errcode = '23503';
  end if;

  if v_existing.status <> 'approved' then
    raise exception 'A valid approved stage invitation is required before entering the live stage.'
      using errcode = '42501';
  end if;

  if v_stream.status <> 'live' or not coalesce(v_stream.stage_enabled, false) then
    raise exception 'Interactive stage is currently closed for this broadcast.'
      using errcode = '42501';
  end if;

  if v_existing.expires_at is null or v_existing.expires_at <= now() then
    raise exception 'Your stage invitation has expired. Please raise your hand again.'
      using errcode = '42501';
  end if;

  update public.stream_join_requests
  set status = 'on_stage',
      stage_joined_at = coalesce(v_existing.stage_joined_at, now())
  where id = p_request_id
  returning * into v_updated;

  return v_updated;
end;
$$;

revoke all on function public.enter_stream_stage(uuid)
  from public, anon, service_role;
grant execute on function public.enter_stream_stage(uuid)
  to authenticated;

-- Keep private prayer and stage-request changes available to authorized Realtime
-- subscribers. Supabase creates this publication at the platform level; the
-- disposable PostgreSQL baseline creates the same publication as a test prerequisite.
do $stream_prayer_stage_realtime$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'stream_prayer_requests'
    ) then
      alter publication supabase_realtime add table public.stream_prayer_requests;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'stream_join_requests'
    ) then
      alter publication supabase_realtime add table public.stream_join_requests;
    end if;
  end if;
end;
$stream_prayer_stage_realtime$;

commit;
