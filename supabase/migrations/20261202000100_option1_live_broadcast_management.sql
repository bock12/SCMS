-- Option 1: External Embed Live Broadcast Management RPCs, schema alignment, and chat moderation.
-- Keeps the schema extensible for future Option 3 (in_app_studio) broadcasts.

begin;

alter table public.streams
  add column if not exists broadcast_mode text not null default 'external_embed',
  add column if not exists view_count integer not null default 0;

do $stream_constraints$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.streams'::regclass
      and conname = 'streams_broadcast_mode_check'
  ) then
    alter table public.streams
      add constraint streams_broadcast_mode_check
      check (broadcast_mode in ('external_embed', 'in_app_studio'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.streams'::regclass
      and conname = 'streams_view_count_nonnegative'
  ) then
    alter table public.streams
      add constraint streams_view_count_nonnegative
      check (view_count >= 0);
  end if;

  alter table public.streams drop constraint if exists streams_status_check;
  alter table public.streams
    add constraint streams_status_check
    check (status in ('scheduled', 'live', 'ended', 'archived', 'cancelled'));

  alter table public.streams drop constraint if exists streams_visibility_check;
  alter table public.streams
    add constraint streams_visibility_check
    check (visibility in ('public', 'members_only', 'private'));
end;
$stream_constraints$;

-- Ensure manage_streams administrators can view scheduled, live, ended, archived,
-- cancelled, and private broadcasts within their authorized branch scope while
-- suspended portal users continue to have private.current_profile_id() = null.
drop policy if exists streams_authenticated_read on public.streams;
create policy streams_authenticated_read
on public.streams
for select
to authenticated
using (
  (
    status = any (array['scheduled', 'live', 'ended', 'archived'])
    and visibility <> 'private'
    and (visibility = 'public' or private.current_profile_id() is not null)
    and (
      branch_id is null
      or exists (
        select 1
        from public.profiles as member_profile
        where member_profile.id = private.current_profile_id()
          and member_profile.branch_id = streams.branch_id
      )
      or private.can_access_branch(branch_id)
      or private.has_permission('view_streams', branch_id)
    )
  )
  or private.has_permission('manage_streams', branch_id)
);

-- Allow stream managers to read hidden/removed chat messages for moderation.
drop policy if exists stream_chat_moderator_read on public.stream_chat_messages;
create policy stream_chat_moderator_read
on public.stream_chat_messages
for select
to authenticated
using (
  exists (
    select 1
    from public.streams as stream
    where stream.id = stream_chat_messages.stream_id
      and private.has_permission('manage_streams', stream.branch_id)
  )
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
  p_scheduled_start timestamptz default now()
)
returns public.streams
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_existing public.streams%rowtype;
  v_branch_id uuid;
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
    raise exception 'Authentication required';
  end if;

  v_profile_id := private.current_profile_id();
  if v_profile_id is null then
    raise exception 'Active member profile is required';
  end if;

  if v_title = '' then
    raise exception 'Broadcast title is required';
  end if;

  if v_platform not in ('youtube', 'facebook', 'vimeo', 'custom', 'supabase') then
    raise exception 'Unsupported broadcast platform: %', v_platform;
  end if;

  if v_visibility not in ('public', 'members_only', 'private') then
    raise exception 'Unsupported broadcast visibility: %', v_visibility;
  end if;

  if v_status not in ('scheduled', 'live', 'ended', 'archived', 'cancelled') then
    raise exception 'Unsupported broadcast status: %', v_status;
  end if;

  if v_mode not in ('external_embed', 'in_app_studio') then
    raise exception 'Unsupported broadcast mode: %', v_mode;
  end if;

  if v_stream_url is not null and v_stream_url !~* '^https?://' then
    raise exception 'Stream URL must begin with https:// or http://';
  end if;

  if v_thumb_url is not null and v_thumb_url !~* '^https?://' then
    raise exception 'Thumbnail URL must begin with https:// or http://';
  end if;

  if p_stream_id is not null then
    select * into v_existing
    from public.streams
    where id = p_stream_id
    for update;

    if not found then
      raise exception 'Broadcast not found';
    end if;

    v_branch_id := coalesce(p_branch_id, v_existing.branch_id);

    if not private.has_permission('manage_streams', v_existing.branch_id)
       or not private.has_permission('manage_streams', v_branch_id) then
      raise exception 'Insufficient permission to manage broadcasts in this scope';
    end if;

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
    v_branch_id := coalesce(
      p_branch_id,
      (select branch_id from public.profiles where id = v_profile_id)
    );

    if not private.has_permission('manage_streams', v_branch_id) then
      raise exception 'Insufficient permission to schedule broadcasts in this scope';
    end if;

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
      case when v_status = 'live' then now() else null end,
      case when v_status in ('ended', 'archived', 'cancelled') then now() else null end,
      v_profile_id
    )
    returning * into v_saved;
  end if;

  return v_saved;
end;
$$;

create or replace function public.set_church_stream_status(
  p_stream_id uuid,
  p_status text
)
returns public.streams
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.streams%rowtype;
  v_status text := lower(trim(coalesce(p_status, '')));
  v_updated public.streams%rowtype;
begin
  if (select auth.uid()) is null or private.current_profile_id() is null then
    raise exception 'Active authentication required';
  end if;

  if v_status not in ('scheduled', 'live', 'ended', 'archived', 'cancelled') then
    raise exception 'Unsupported broadcast status: %', v_status;
  end if;

  select * into v_existing
  from public.streams
  where id = p_stream_id
  for update;

  if not found then
    raise exception 'Broadcast not found';
  end if;

  if not private.has_permission('manage_streams', v_existing.branch_id) then
    raise exception 'Insufficient permission to update broadcast status';
  end if;

  update public.streams
  set status = v_status,
      started_at = case
        when v_status = 'live' and started_at is null then now()
        else started_at
      end,
      ended_at = case
        when v_status in ('ended', 'archived', 'cancelled') and ended_at is null then now()
        when v_status in ('live', 'scheduled') then null
        else ended_at
      end,
      updated_at = now()
  where id = p_stream_id
  returning * into v_updated;

  return v_updated;
end;
$$;

create or replace function public.delete_church_stream(
  p_stream_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.streams%rowtype;
begin
  if (select auth.uid()) is null or private.current_profile_id() is null then
    raise exception 'Active authentication required';
  end if;

  select * into v_existing
  from public.streams
  where id = p_stream_id
  for update;

  if not found then
    raise exception 'Broadcast not found';
  end if;

  if not private.has_permission('manage_streams', v_existing.branch_id) then
    raise exception 'Insufficient permission to delete this broadcast';
  end if;

  delete from public.stream_chat_messages where stream_id = p_stream_id;
  delete from private.stream_credentials where stream_id = p_stream_id;
  delete from public.streams where id = p_stream_id;

  return true;
end;
$$;

create or replace function public.moderate_stream_chat_message(
  p_message_id uuid,
  p_status text
)
returns public.stream_chat_messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_msg public.stream_chat_messages%rowtype;
  v_stream public.streams%rowtype;
  v_status text := lower(trim(coalesce(p_status, '')));
  v_updated public.stream_chat_messages%rowtype;
begin
  if (select auth.uid()) is null or private.current_profile_id() is null then
    raise exception 'Active authentication required';
  end if;

  if v_status not in ('visible', 'hidden', 'removed') then
    raise exception 'Unsupported chat message moderation status: %', v_status;
  end if;

  select * into v_msg
  from public.stream_chat_messages
  where id = p_message_id
  for update;

  if not found then
    raise exception 'Chat message not found';
  end if;

  select * into v_stream
  from public.streams
  where id = v_msg.stream_id;

  if not found or not private.has_permission('manage_streams', v_stream.branch_id) then
    raise exception 'Insufficient permission to moderate this stream chat';
  end if;

  update public.stream_chat_messages
  set status = v_status
  where id = p_message_id
  returning * into v_updated;

  return v_updated;
end;
$$;

create or replace function public.increment_stream_view_count(
  p_stream_id uuid
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stream public.streams%rowtype;
  v_new_count integer;
begin
  select * into v_stream
  from public.streams
  where id = p_stream_id
  for update;

  if not found then
    return 0;
  end if;

  if v_stream.visibility = 'private'
     and not private.has_permission('manage_streams', v_stream.branch_id) then
    raise exception 'Insufficient permission to view this broadcast';
  end if;

  if v_stream.visibility = 'members_only' and private.current_profile_id() is null then
    raise exception 'Active member sign-in required';
  end if;

  update public.streams
  set view_count = coalesce(view_count, 0) + 1
  where id = p_stream_id
  returning view_count into v_new_count;

  return coalesce(v_new_count, 0);
end;
$$;

revoke all on function public.save_church_stream(uuid, uuid, text, text, text, text, text, text, text, text, timestamptz) from public;
grant execute on function public.save_church_stream(uuid, uuid, text, text, text, text, text, text, text, text, timestamptz) to authenticated;

revoke all on function public.set_church_stream_status(uuid, text) from public;
grant execute on function public.set_church_stream_status(uuid, text) to authenticated;

revoke all on function public.delete_church_stream(uuid) from public;
grant execute on function public.delete_church_stream(uuid) to authenticated;

revoke all on function public.moderate_stream_chat_message(uuid, text) from public;
grant execute on function public.moderate_stream_chat_message(uuid, text) to authenticated;

revoke all on function public.increment_stream_view_count(uuid) from public;
grant execute on function public.increment_stream_view_count(uuid) to anon, authenticated;

commit;
