-- Per-stream Live Chat and Prayer Requests engagement toggles
-- Adds chat_enabled and prayer_requests_enabled columns to public.streams,
-- exposes them via public.get_public_media_broadcasts(), allows operators to
-- update them via save_church_stream / set_stream_engagement_settings, and
-- enforces them in public read and member write chat/prayer RPCs.

begin;

alter table public.streams
  add column if not exists chat_enabled boolean not null default true,
  add column if not exists prayer_requests_enabled boolean not null default true;

-- Extend public.save_church_stream with optional chat_enabled / prayer_requests_enabled params.
-- Defaults to NULL so omitted arguments keep true on insert and preserve existing values on update.
drop function if exists public.save_church_stream(
  uuid,
  uuid,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  timestamptz,
  uuid,
  date
);

create or replace function public.save_church_stream(
  p_stream_id uuid default null,
  p_branch_id uuid default null,
  p_title text default '',
  p_description text default '',
  p_platform text default 'youtube',
  p_visibility text default 'public',
  p_status text default 'scheduled',
  p_broadcast_mode text default 'external_embed',
  p_stream_url text default '',
  p_thumbnail_url text default null,
  p_scheduled_start timestamptz default now(),
  p_event_id uuid default null,
  p_event_occurrence_date date default null,
  p_chat_enabled boolean default null,
  p_prayer_requests_enabled boolean default null
)
returns public.streams
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_existing public.streams%rowtype;
  v_event public.events%rowtype;
  v_branch_id uuid := p_branch_id;
  v_title text := trim(coalesce(p_title, ''));
  v_description text := trim(coalesce(p_description, ''));
  v_platform text := lower(trim(coalesce(p_platform, 'youtube')));
  v_visibility text := lower(trim(coalesce(p_visibility, 'public')));
  v_status text := lower(trim(coalesce(p_status, 'scheduled')));
  v_mode text := lower(trim(coalesce(p_broadcast_mode, 'external_embed')));
  v_stream_url text := nullif(trim(coalesce(p_stream_url, '')), '');
  v_thumb_url text := nullif(trim(coalesce(p_thumbnail_url, '')), '');
  v_saved public.streams%rowtype;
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

  if v_title = '' then
    raise exception 'Broadcast title is required'
      using errcode = '22023';
  end if;

  if v_platform not in ('youtube', 'facebook', 'vimeo', 'custom', 'supabase') then
    raise exception 'Unsupported broadcast platform: %', v_platform
      using errcode = '22023';
  end if;

  if v_visibility not in ('public', 'members_only', 'private') then
    raise exception 'Unsupported broadcast visibility: %', v_visibility
      using errcode = '22023';
  end if;

  if v_status not in ('scheduled', 'live', 'ended', 'archived', 'cancelled') then
    raise exception 'Unsupported broadcast status: %', v_status
      using errcode = '22023';
  end if;

  if v_mode not in ('external_embed', 'in_app_studio') then
    raise exception 'Unsupported broadcast mode: %', v_mode
      using errcode = '22023';
  end if;

  if v_stream_url is not null and v_stream_url !~* '^https?://' then
    raise exception 'Stream URL must begin with https:// or http://'
      using errcode = '22023';
  end if;

  if v_thumb_url is not null and v_thumb_url !~* '^https?://' then
    raise exception 'Thumbnail URL must begin with https:// or http://'
      using errcode = '22023';
  end if;

  if p_event_occurrence_date is not null and p_event_id is null then
    raise exception 'An event occurrence date requires a linked event.'
      using errcode = '22023';
  end if;

  if p_stream_id is not null then
    select * into v_existing
    from public.streams
    where id = p_stream_id
    for update;

    if not found then
      raise exception 'Broadcast not found'
        using errcode = 'P0002';
    end if;

    if not private.has_permission('manage_streams', v_existing.branch_id)
       or not private.has_permission('manage_streams', v_branch_id) then
      raise exception 'Insufficient permission to manage broadcasts in this scope'
        using errcode = '42501';
    end if;
  else
    if not private.has_permission('manage_streams', v_branch_id) then
      raise exception 'Insufficient permission to schedule broadcasts in this scope'
        using errcode = '42501';
    end if;
  end if;

  if p_event_id is not null then
    select * into v_event
    from public.events
    where id = p_event_id
    for key share;

    if not found then
      raise exception 'Linked church event was not found.'
        using errcode = '23503';
    end if;

    if v_event.branch_id is distinct from v_branch_id then
      raise exception 'Linked event must belong to the same branch scope as the broadcast.'
        using errcode = '22023';
    end if;

    if (p_stream_id is null or v_existing.event_id is distinct from p_event_id)
       and v_event.status = 'cancelled' then
      raise exception 'Cannot link a broadcast to a cancelled church event.'
        using errcode = '22023';
    end if;

    if p_event_occurrence_date is not null
       and p_event_occurrence_date < ((v_event.start_time at time zone 'UTC')::date - 1) then
      raise exception 'Event occurrence date cannot precede the linked event start schedule.'
        using errcode = '22023';
    end if;
  end if;

  if p_stream_id is not null then
    update public.streams
    set branch_id = v_branch_id,
        title = v_title,
        description = v_description,
        platform = v_platform,
        visibility = v_visibility,
        status = v_status,
        broadcast_mode = v_mode,
        stream_url = v_stream_url,
        thumbnail_url = v_thumb_url,
        scheduled_start = coalesce(p_scheduled_start, v_existing.scheduled_start, now()),
        event_id = p_event_id,
        event_occurrence_date = case
          when p_event_id is null then null
          else p_event_occurrence_date
        end,
        chat_enabled = coalesce(p_chat_enabled, v_existing.chat_enabled, true),
        prayer_requests_enabled = coalesce(p_prayer_requests_enabled, v_existing.prayer_requests_enabled, true),
        started_at = case
          when v_status = 'live' and v_existing.started_at is null then now()
          else v_existing.started_at
        end,
        ended_at = case
          when v_status in ('ended', 'archived', 'cancelled') and v_existing.ended_at is null then now()
          when v_status in ('live', 'scheduled') then null
          else v_existing.ended_at
        end,
        updated_at = now()
    where id = p_stream_id
    returning * into v_saved;
  else
    insert into public.streams (
      branch_id,
      title,
      description,
      platform,
      visibility,
      status,
      broadcast_mode,
      stream_url,
      thumbnail_url,
      scheduled_start,
      event_id,
      event_occurrence_date,
      chat_enabled,
      prayer_requests_enabled,
      started_at,
      ended_at,
      created_by_profile_id
    )
    values (
      v_branch_id,
      v_title,
      v_description,
      v_platform,
      v_visibility,
      v_status,
      v_mode,
      v_stream_url,
      v_thumb_url,
      coalesce(p_scheduled_start, now()),
      p_event_id,
      case when p_event_id is null then null else p_event_occurrence_date end,
      coalesce(p_chat_enabled, true),
      coalesce(p_prayer_requests_enabled, true),
      case when v_status = 'live' then now() else null end,
      case when v_status in ('ended', 'archived', 'cancelled') then now() else null end,
      v_profile_id
    )
    returning * into v_saved;
  end if;

  return v_saved;
end;
$$;

revoke all on function public.save_church_stream(
  uuid, uuid, text, text, text, text, text, text, text, text, timestamptz, uuid, date, boolean, boolean
) from public, anon, service_role;

grant execute on function public.save_church_stream(
  uuid, uuid, text, text, text, text, text, text, text, text, timestamptz, uuid, date, boolean, boolean
) to authenticated;

comment on function public.save_church_stream(
  uuid, uuid, text, text, text, text, text, text, text, text, timestamptz, uuid, date, boolean, boolean
) is 'Creates or updates a church broadcast including event linkage and live chat/prayer request toggles.';

-- Dedicated toggle RPC for live studio operators
create or replace function public.set_stream_engagement_settings(
  p_stream_id uuid,
  p_chat_enabled boolean default null,
  p_prayer_requests_enabled boolean default null
)
returns public.streams
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.streams%rowtype;
  v_saved public.streams%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  select * into v_existing
  from public.streams
  where id = p_stream_id
  for update;

  if not found then
    raise exception 'Broadcast not found'
      using errcode = 'P0002';
  end if;

  if not private.has_permission('manage_streams', v_existing.branch_id) then
    raise exception 'Insufficient permission to update broadcast engagement settings'
      using errcode = '42501';
  end if;

  update public.streams
  set chat_enabled = coalesce(p_chat_enabled, v_existing.chat_enabled, true),
      prayer_requests_enabled = coalesce(p_prayer_requests_enabled, v_existing.prayer_requests_enabled, true),
      updated_at = now()
  where id = p_stream_id
  returning * into v_saved;

  return v_saved;
end;
$$;

revoke all on function public.set_stream_engagement_settings(uuid, boolean, boolean) from public, anon, service_role;
grant execute on function public.set_stream_engagement_settings(uuid, boolean, boolean) to authenticated;

-- Update public media broadcast read RPC to expose chat_enabled and prayer_requests_enabled
drop function if exists public.get_public_media_broadcasts();

create or replace function public.get_public_media_broadcasts()
returns table (
  id uuid,
  branch_id uuid,
  title text,
  description text,
  platform text,
  privacy text,
  visibility text,
  status text,
  broadcast_mode text,
  embed_url text,
  stream_url text,
  thumbnail_url text,
  scheduled_start timestamptz,
  started_at timestamptz,
  ended_at timestamptz,
  view_count integer,
  event_id uuid,
  event_occurrence_date date,
  stage_enabled boolean,
  chat_enabled boolean,
  prayer_requests_enabled boolean,
  recording_status text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    s.id,
    s.branch_id,
    s.title,
    coalesce(s.description, '') as description,
    s.platform,
    s.visibility as privacy,
    s.visibility,
    s.status,
    s.broadcast_mode,
    case
      when s.stream_url is not null and s.stream_url ~* '^https?://' then s.stream_url
      else ''
    end as embed_url,
    case
      when s.stream_url is not null and s.stream_url ~* '^https?://' then s.stream_url
      else ''
    end as stream_url,
    case
      when s.thumbnail_url is not null and s.thumbnail_url ~* '^https?://' then s.thumbnail_url
      else null
    end as thumbnail_url,
    s.scheduled_start,
    s.started_at,
    s.ended_at,
    coalesce(s.view_count, 0) as view_count,
    s.event_id,
    s.event_occurrence_date,
    coalesce(s.stage_enabled, false) as stage_enabled,
    coalesce(s.chat_enabled, true) as chat_enabled,
    coalesce(s.prayer_requests_enabled, true) as prayer_requests_enabled,
    coalesce(s.recording_status, 'none') as recording_status
  from public.streams as s
  where s.visibility = 'public'
    and s.status in ('live', 'scheduled', 'ended', 'archived')
  order by
    case s.status
      when 'live' then 0
      when 'scheduled' then 1
      when 'ended' then 2
      else 3
    end asc,
    case when s.status = 'scheduled' then s.scheduled_start end asc nulls last,
    coalesce(s.ended_at, s.started_at, s.scheduled_start) desc nulls last;
$$;

revoke all on function public.get_public_media_broadcasts() from public, service_role;
grant execute on function public.get_public_media_broadcasts() to anon, authenticated;

comment on function public.get_public_media_broadcasts() is
  'Returns non-sensitive public broadcast metadata for the /media centre including engagement toggles.';

-- Respect chat_enabled / prayer_requests_enabled in public feed RPCs
create or replace function public.get_public_stream_chat_messages(
  p_stream_id uuid
)
returns table (
  id uuid,
  stream_id uuid,
  sender_name text,
  sender_initials text,
  message text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    m.id,
    m.stream_id,
    coalesce(
      nullif(pg_catalog.btrim(concat_ws(' ', p.first_name, p.last_name)), ''),
      'Congregation Member'
    ) as sender_name,
    coalesce(
      nullif(
        upper(
          left(coalesce(nullif(pg_catalog.btrim(p.first_name), ''), 'M'), 1) ||
          left(coalesce(nullif(pg_catalog.btrim(p.last_name), ''), ''), 1)
        ),
        ''
      ),
      'CM'
    ) as sender_initials,
    m.message,
    m.created_at
  from public.stream_chat_messages as m
  join public.streams as s on s.id = m.stream_id
  left join public.profiles as p on p.id = m.sender_profile_id
  where m.stream_id = p_stream_id
    and m.status = 'visible'
    and m.deleted_at is null
    and s.visibility = 'public'
    and s.status in ('live', 'ended', 'archived')
    and coalesce(s.chat_enabled, true) = true
  order by m.created_at asc
  limit 100;
$$;

revoke all on function public.get_public_stream_chat_messages(uuid) from public, service_role;
grant execute on function public.get_public_stream_chat_messages(uuid) to anon, authenticated;

create or replace function public.get_public_stream_shared_prayers(
  p_stream_id uuid
)
returns table (
  id uuid,
  stream_id uuid,
  requester_name text,
  requester_initials text,
  request_text text,
  status text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    r.id,
    r.stream_id,
    coalesce(
      nullif(pg_catalog.btrim(concat_ws(' ', p.first_name, p.last_name)), ''),
      'Congregation Member'
    ) as requester_name,
    coalesce(
      nullif(
        upper(
          left(coalesce(nullif(pg_catalog.btrim(p.first_name), ''), 'M'), 1) ||
          left(coalesce(nullif(pg_catalog.btrim(p.last_name), ''), ''), 1)
        ),
        ''
      ),
      'CM'
    ) as requester_initials,
    r.request_text,
    r.status,
    r.created_at
  from public.stream_prayer_requests as r
  join public.streams as s on s.id = r.stream_id
  left join public.profiles as p on p.id = r.profile_id
  where r.stream_id = p_stream_id
    and r.privacy_level = 'shared'
    and r.status <> 'archived'
    and s.visibility = 'public'
    and s.status in ('live', 'ended', 'archived')
    and coalesce(s.prayer_requests_enabled, true) = true
  order by r.created_at desc
  limit 60;
$$;

revoke all on function public.get_public_stream_shared_prayers(uuid) from public, service_role;
grant execute on function public.get_public_stream_shared_prayers(uuid) to anon, authenticated;

-- Enforce disabled toggles on write RPCs as well
create or replace function public.send_stream_chat_message(
  p_stream_id uuid,
  p_message text,
  p_reply_to_message_id uuid default null,
  p_mentions jsonb default '[]'::jsonb
)
returns public.stream_chat_messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_stream public.streams%rowtype;
  v_clean_message text := trim(coalesce(p_message, ''));
  v_parent public.stream_chat_messages%rowtype;
  v_parent_sender text;
  v_reply_preview jsonb := null;
  v_sanitized_mentions jsonb := '[]'::jsonb;
  v_inserted public.stream_chat_messages%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;

  v_profile_id := private.current_profile_id();
  if v_profile_id is null then
    raise exception 'Active member profile is required';
  end if;

  if v_clean_message = '' then
    raise exception 'Message cannot be empty';
  end if;

  if length(v_clean_message) > 2000 then
    raise exception 'Chat messages cannot exceed 2000 characters';
  end if;

  select * into v_stream
  from public.streams
  where id = p_stream_id;

  if not found then
    raise exception 'Broadcast not found';
  end if;

  if v_stream.status <> 'live' then
    raise exception 'Live chat is open only while the broadcast is live';
  end if;

  if not coalesce(v_stream.chat_enabled, true) then
    raise exception 'Live chat is disabled for this broadcast';
  end if;

  if not (
    v_stream.branch_id is null
    or exists (
      select 1
      from public.profiles as me
      where me.id = v_profile_id
        and me.branch_id = v_stream.branch_id
    )
    or private.can_access_branch(v_stream.branch_id)
    or private.has_permission('send_stream_chat', v_stream.branch_id)
    or private.has_permission('manage_streams', v_stream.branch_id)
  ) then
    raise exception 'Insufficient permission to chat in this broadcast';
  end if;

  if p_reply_to_message_id is not null then
    select * into v_parent
    from public.stream_chat_messages
    where id = p_reply_to_message_id
      and stream_id = p_stream_id
      and status = 'visible';

    if found then
      select trim(coalesce(p.first_name, 'Member') || ' ' || coalesce(p.last_name, ''))
      into v_parent_sender
      from public.profiles as p
      where p.id = v_parent.sender_profile_id;

      v_reply_preview := jsonb_build_object(
        'id', v_parent.id,
        'sender_name', coalesce(nullif(v_parent_sender, ''), 'Member'),
        'snippet', left(v_parent.message, 120)
      );
    end if;
  end if;

  if jsonb_typeof(coalesce(p_mentions, '[]'::jsonb)) = 'array' then
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'profile_id', prof.id,
          'display_name', trim(coalesce(prof.first_name, 'Member') || ' ' || coalesce(prof.last_name, ''))
        )
      ),
      '[]'::jsonb
    )
    into v_sanitized_mentions
    from (
      select distinct (elem->>'profile_id')::uuid as pid
      from jsonb_array_elements(p_mentions) as elem
      where elem ? 'profile_id'
        and (elem->>'profile_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      limit 15
    ) as req
    join public.profiles as prof on prof.id = req.pid
    where coalesce(prof.portal_access_status, 'active') <> 'suspended';
  end if;

  insert into public.stream_chat_messages (
    stream_id,
    sender_profile_id,
    message,
    status,
    reply_to_message_id,
    reply_preview,
    mentions
  )
  values (
    p_stream_id,
    v_profile_id,
    v_clean_message,
    'visible',
    case when v_reply_preview is not null then p_reply_to_message_id else null end,
    v_reply_preview,
    v_sanitized_mentions
  )
  returning * into v_inserted;

  return v_inserted;
end;
$$;

revoke all on function public.send_stream_chat_message(uuid, text, uuid, jsonb) from public;
grant execute on function public.send_stream_chat_message(uuid, text, uuid, jsonb) to authenticated;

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

  if not coalesce(v_stream.prayer_requests_enabled, true) then
    raise exception 'Prayer requests are disabled for this broadcast.'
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

revoke all on function public.submit_stream_prayer_request(uuid, text, text) from public, anon, service_role;
grant execute on function public.submit_stream_prayer_request(uuid, text, text) to authenticated;

commit;
