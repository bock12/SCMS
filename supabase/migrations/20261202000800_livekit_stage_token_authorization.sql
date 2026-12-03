-- Phase 1 / Task 6: LiveKit Room Token Authorization & Stage Moderation Enforcement
-- Separates authorization in PostgreSQL (RLS + SECURITY DEFINER RPCs) from JWT signing
-- in the Supabase Edge Function so LiveKit API secrets never reach the browser.

begin;

create or replace function public.authorize_livekit_stage_token(
  p_stream_id uuid,
  p_requested_role text default 'viewer'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_profile public.profiles%rowtype;
  v_stream public.streams%rowtype;
  v_requested_role text := lower(pg_catalog.btrim(coalesce(p_requested_role, 'viewer')));
  v_is_host boolean := false;
  v_join_req public.stream_join_requests%rowtype;
  v_room_name text;
  v_can_publish boolean := false;
  v_can_publish_data boolean := false;
  v_room_admin boolean := false;
  v_sources jsonb := '[]'::jsonb;
  v_ttl_seconds integer := 900;
  v_participant_name text;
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

  select * into v_profile
  from public.profiles
  where id = v_profile_id;

  if not found
     or v_profile.portal_access_status <> 'active'
     or coalesce(v_profile.membership_status, 'active') = 'archived' then
    raise exception 'Active member portal access is required for stage participation'
      using errcode = '42501';
  end if;

  if v_requested_role not in ('viewer', 'speaker', 'host') then
    raise exception 'Unsupported LiveKit stage role: %', coalesce(p_requested_role, '')
      using errcode = '22023';
  end if;

  select * into v_stream
  from public.streams
  where id = p_stream_id
  for update;

  if not found then
    raise exception 'Broadcast not found'
      using errcode = 'P0002';
  end if;

  if v_stream.status <> 'live' then
    raise exception 'Interactive LiveKit stage access is only available while the broadcast is live.'
      using errcode = '42501';
  end if;

  if not private.can_participate_in_stream(v_stream, v_profile_id) then
    raise exception 'Insufficient permission to access this broadcast stage.'
      using errcode = '42501';
  end if;

  v_is_host := (
    private.has_permission('approve_stream_stage', v_stream.branch_id)
    or private.has_permission('manage_streams', v_stream.branch_id)
  );

  if v_requested_role = 'host' then
    if not v_is_host then
      raise exception 'Only authorized pastors or broadcast moderators can join the LiveKit stage as host.'
        using errcode = '42501';
    end if;

    v_can_publish := true;
    v_can_publish_data := true;
    v_room_admin := private.has_permission('approve_stream_stage', v_stream.branch_id);
    v_sources := '["microphone","camera","screen_share"]'::jsonb;
    v_ttl_seconds := 900;

  elsif v_requested_role = 'speaker' then
    if not coalesce(v_stream.stage_enabled, false) then
      raise exception 'Interactive stage is currently closed for this broadcast.'
        using errcode = '42501';
    end if;

    select * into v_join_req
    from public.stream_join_requests
    where stream_id = p_stream_id
      and profile_id = v_profile_id
      and status in ('approved', 'on_stage')
    order by created_at desc
    limit 1
    for update;

    if not found then
      raise exception 'Moderator approval is required before publishing audio or video on the live stage.'
        using errcode = '42501';
    end if;

    if v_join_req.expires_at is null or v_join_req.expires_at <= now() then
      raise exception 'Your stage invitation has expired. Please raise your hand again.'
        using errcode = '42501';
    end if;

    if v_join_req.status = 'approved' then
      update public.stream_join_requests
      set status = 'on_stage',
          stage_joined_at = coalesce(v_join_req.stage_joined_at, now())
      where id = v_join_req.id
      returning * into v_join_req;
    end if;

    v_can_publish := true;
    v_can_publish_data := false;
    v_room_admin := false;
    v_sources := case
      when v_join_req.request_type = 'audio_video' then '["microphone","camera"]'::jsonb
      else '["microphone"]'::jsonb
    end;
    v_ttl_seconds := greatest(
      30,
      least(900, floor(extract(epoch from (v_join_req.expires_at - now())))::integer)
    );

  else
    -- Read-only viewer subscription to live stage speakers (no publish or data privileges).
    if not coalesce(v_stream.stage_enabled, false) then
      raise exception 'Interactive stage is currently closed for this broadcast.'
        using errcode = '42501';
    end if;

    v_can_publish := false;
    v_can_publish_data := false;
    v_room_admin := false;
    v_sources := '[]'::jsonb;
    v_ttl_seconds := 900;
  end if;

  v_room_name := coalesce(
    nullif(pg_catalog.btrim(v_stream.livekit_room_name), ''),
    'stream-' || pg_catalog.replace(v_stream.id::text, '-', '')
  );

  if v_stream.livekit_room_name is distinct from v_room_name then
    update public.streams
    set livekit_room_name = v_room_name,
        updated_at = now()
    where id = v_stream.id;
  end if;

  v_participant_name := coalesce(
    nullif(
      pg_catalog.btrim(coalesce(v_profile.first_name, '') || ' ' || coalesce(v_profile.last_name, '')),
      ''
    ),
    'Sanctuary Member'
  );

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
    'stream.livekit.token_authorized',
    'stream',
    v_stream.id,
    v_stream.branch_id,
    pg_catalog.jsonb_build_object(
      'room_name', v_room_name,
      'stage_role', v_requested_role,
      'participant_identity', v_profile_id::text,
      'can_publish', v_can_publish,
      'can_publish_sources', v_sources,
      'ttl_seconds', v_ttl_seconds,
      'join_request_id', v_join_req.id
    )
  );

  return pg_catalog.jsonb_build_object(
    'stream_id', v_stream.id,
    'room_name', v_room_name,
    'participant_identity', v_profile_id::text,
    'participant_name', v_participant_name,
    'stage_role', v_requested_role,
    'request_type', v_join_req.request_type,
    'join_request_id', v_join_req.id,
    'can_publish', v_can_publish,
    'can_publish_sources', v_sources,
    'can_subscribe', true,
    'can_publish_data', v_can_publish_data,
    'room_admin', v_room_admin,
    'ttl_seconds', v_ttl_seconds,
    'expires_at', to_char((now() + pg_catalog.make_interval(secs => v_ttl_seconds)) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
  );
end;
$$;

revoke all on function public.authorize_livekit_stage_token(uuid, text)
  from public, anon, service_role;
grant execute on function public.authorize_livekit_stage_token(uuid, text)
  to authenticated;

create or replace function public.authorize_livekit_stage_kick(
  p_stream_id uuid,
  p_target_profile_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_stream public.streams%rowtype;
  v_room_name text;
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
  where id = p_stream_id;

  if not found then
    raise exception 'Broadcast not found'
      using errcode = 'P0002';
  end if;

  if p_target_profile_id is not null then
    if not private.has_permission('approve_stream_stage', v_stream.branch_id) then
      raise exception 'Insufficient permission to remove participants from the live stage.'
        using errcode = '42501';
    end if;

    if p_target_profile_id = v_profile_id then
      raise exception 'Moderators cannot self-moderate their own stage participation.'
        using errcode = '42501';
    end if;
  else
    if not private.has_permission('approve_stream_stage', v_stream.branch_id)
       and not private.has_permission('manage_streams', v_stream.branch_id) then
      raise exception 'Insufficient permission to close the live stage room.'
        using errcode = '42501';
    end if;
  end if;

  v_room_name := coalesce(
    nullif(pg_catalog.btrim(v_stream.livekit_room_name), ''),
    'stream-' || pg_catalog.replace(v_stream.id::text, '-', '')
  );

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
    case
      when p_target_profile_id is not null then 'stream.livekit.participant_removed'
      else 'stream.livekit.room_closed'
    end,
    'stream',
    v_stream.id,
    v_stream.branch_id,
    pg_catalog.jsonb_build_object(
      'room_name', v_room_name,
      'target_identity', case when p_target_profile_id is not null then p_target_profile_id::text else null end
    )
  );

  return pg_catalog.jsonb_build_object(
    'stream_id', v_stream.id,
    'room_name', v_room_name,
    'target_identity', case when p_target_profile_id is not null then p_target_profile_id::text else null end,
    'scope', case when p_target_profile_id is not null then 'participant' else 'room' end
  );
end;
$$;

revoke all on function public.authorize_livekit_stage_kick(uuid, uuid)
  from public, anon, service_role;
grant execute on function public.authorize_livekit_stage_kick(uuid, uuid)
  to authenticated;

commit;
