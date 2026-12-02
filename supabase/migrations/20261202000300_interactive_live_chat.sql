-- Interactive Live Broadcast Chat:
-- Adds reply threading, member @mentions, emoji reactions, and author-only edit/delete RPCs.

begin;

alter table public.stream_chat_messages
  add column if not exists reply_to_message_id uuid references public.stream_chat_messages(id) on delete set null,
  add column if not exists reply_preview jsonb,
  add column if not exists mentions jsonb not null default '[]'::jsonb,
  add column if not exists reactions jsonb not null default '{}'::jsonb,
  add column if not exists edited_at timestamptz,
  add column if not exists deleted_at timestamptz;

create index if not exists ix_stream_chat_messages_reply_to
  on public.stream_chat_messages (reply_to_message_id)
  where reply_to_message_id is not null;

-- Least-privilege mention candidate directory for live stream chat participants.
create or replace function public.list_stream_mention_candidates(
  p_stream_id uuid,
  p_search text default ''
)
returns table (
  id uuid,
  first_name text,
  last_name text,
  avatar_url text,
  primary_role text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_stream public.streams%rowtype;
  v_query text := lower(trim(coalesce(p_search, '')));
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;

  v_profile_id := private.current_profile_id();
  if v_profile_id is null then
    raise exception 'Active member profile is required';
  end if;

  select * into v_stream
  from public.streams
  where public.streams.id = p_stream_id;

  if not found then
    raise exception 'Broadcast not found';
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
    or private.has_permission('view_streams', v_stream.branch_id)
    or private.has_permission('manage_streams', v_stream.branch_id)
  ) then
    raise exception 'Insufficient permission to access this broadcast';
  end if;

  return query
  select
    p.id,
    p.first_name,
    p.last_name,
    p.avatar_url,
    'member'::text as primary_role
  from public.profiles as p
  where coalesce(p.record_status, 'active') <> 'archived'
    and coalesce(p.membership_status, 'active') <> 'archived'
    and coalesce(p.portal_access_status, 'active') <> 'suspended'
    and (
      v_stream.branch_id is null
      or p.branch_id = v_stream.branch_id
      or exists (
        select 1
        from public.stream_chat_messages as scm
        where scm.stream_id = p_stream_id
          and scm.sender_profile_id = p.id
      )
    )
    and (
      v_query = ''
      or lower(trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, ''))) like ('%' || v_query || '%')
    )
  order by
    case when p.id = v_profile_id then 1 else 0 end,
    p.first_name asc,
    p.last_name asc
  limit 25;
end;
$$;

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

create or replace function public.edit_stream_chat_message(
  p_message_id uuid,
  p_message text,
  p_mentions jsonb default null
)
returns public.stream_chat_messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_msg public.stream_chat_messages%rowtype;
  v_stream public.streams%rowtype;
  v_clean_message text := trim(coalesce(p_message, ''));
  v_sanitized_mentions jsonb;
  v_updated public.stream_chat_messages%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;

  v_profile_id := private.current_profile_id();
  if v_profile_id is null then
    raise exception 'Active member profile is required';
  end if;

  if v_clean_message = '' then
    raise exception 'Edited message cannot be empty';
  end if;

  if length(v_clean_message) > 2000 then
    raise exception 'Chat messages cannot exceed 2000 characters';
  end if;

  select * into v_msg
  from public.stream_chat_messages
  where id = p_message_id
  for update;

  if not found or v_msg.status <> 'visible' then
    raise exception 'Chat message is no longer available';
  end if;

  if v_msg.sender_profile_id <> v_profile_id then
    raise exception 'You can only edit your own chat messages';
  end if;

  select * into v_stream
  from public.streams
  where id = v_msg.stream_id;

  if not found or v_stream.status <> 'live' then
    raise exception 'Messages can only be edited while the broadcast is live';
  end if;

  if p_mentions is not null and jsonb_typeof(p_mentions) = 'array' then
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
  else
    v_sanitized_mentions := coalesce(v_msg.mentions, '[]'::jsonb);
  end if;

  update public.stream_chat_messages
  set message = v_clean_message,
      mentions = v_sanitized_mentions,
      edited_at = now()
  where id = p_message_id
  returning * into v_updated;

  return v_updated;
end;
$$;

create or replace function public.delete_own_stream_chat_message(
  p_message_id uuid
)
returns public.stream_chat_messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_msg public.stream_chat_messages%rowtype;
  v_updated public.stream_chat_messages%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;

  v_profile_id := private.current_profile_id();
  if v_profile_id is null then
    raise exception 'Active member profile is required';
  end if;

  select * into v_msg
  from public.stream_chat_messages
  where id = p_message_id
  for update;

  if not found then
    raise exception 'Chat message not found';
  end if;

  if v_msg.sender_profile_id <> v_profile_id then
    raise exception 'You can only delete your own chat messages';
  end if;

  update public.stream_chat_messages
  set status = 'removed',
      deleted_at = now()
  where id = p_message_id
  returning * into v_updated;

  return v_updated;
end;
$$;

create or replace function public.toggle_stream_chat_reaction(
  p_message_id uuid,
  p_emoji text
)
returns public.stream_chat_messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_msg public.stream_chat_messages%rowtype;
  v_stream public.streams%rowtype;
  v_emoji text := trim(coalesce(p_emoji, ''));
  v_allowed_emojis text[] := array['🙏', '🙌', '❤️', '🔥', '👏', '✨', '😊', '💯', '🕊️', '🎶'];
  v_reactions jsonb;
  v_existing_list jsonb;
  v_new_list jsonb;
  v_profile_str text;
  v_already_reacted boolean := false;
  v_updated public.stream_chat_messages%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;

  v_profile_id := private.current_profile_id();
  if v_profile_id is null then
    raise exception 'Active member profile is required';
  end if;

  if not (v_emoji = any (v_allowed_emojis)) then
    raise exception 'Unsupported reaction emoji';
  end if;

  select * into v_msg
  from public.stream_chat_messages
  where id = p_message_id
  for update;

  if not found or v_msg.status <> 'visible' then
    raise exception 'Chat message is unavailable for reactions';
  end if;

  select * into v_stream
  from public.streams
  where id = v_msg.stream_id;

  if not found or v_stream.status <> 'live' then
    raise exception 'Reactions are available while the broadcast is live';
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
    or private.has_permission('view_streams', v_stream.branch_id)
    or private.has_permission('manage_streams', v_stream.branch_id)
  ) then
    raise exception 'Insufficient permission to react in this broadcast';
  end if;

  v_profile_str := v_profile_id::text;
  v_reactions := coalesce(v_msg.reactions, '{}'::jsonb);
  v_existing_list := coalesce(v_reactions->v_emoji, '[]'::jsonb);
  if jsonb_typeof(v_existing_list) <> 'array' then
    v_existing_list := '[]'::jsonb;
  end if;

  select exists (
    select 1
    from jsonb_array_elements_text(v_existing_list) as reactor
    where reactor = v_profile_str
  ) into v_already_reacted;

  if v_already_reacted then
    select coalesce(jsonb_agg(to_jsonb(reactor)), '[]'::jsonb)
    into v_new_list
    from jsonb_array_elements_text(v_existing_list) as reactor
    where reactor <> v_profile_str;
  else
    v_new_list := v_existing_list || jsonb_build_array(v_profile_str);
  end if;

  if jsonb_array_length(v_new_list) = 0 then
    v_reactions := v_reactions - v_emoji;
  else
    v_reactions := jsonb_set(v_reactions, array[v_emoji], v_new_list, true);
  end if;

  update public.stream_chat_messages
  set reactions = v_reactions
  where id = p_message_id
  returning * into v_updated;

  return v_updated;
end;
$$;

revoke all on function public.list_stream_mention_candidates(uuid, text) from public;
grant execute on function public.list_stream_mention_candidates(uuid, text) to authenticated;

revoke all on function public.send_stream_chat_message(uuid, text, uuid, jsonb) from public;
grant execute on function public.send_stream_chat_message(uuid, text, uuid, jsonb) to authenticated;

revoke all on function public.edit_stream_chat_message(uuid, text, jsonb) from public;
grant execute on function public.edit_stream_chat_message(uuid, text, jsonb) to authenticated;

revoke all on function public.delete_own_stream_chat_message(uuid) from public;
grant execute on function public.delete_own_stream_chat_message(uuid) to authenticated;

revoke all on function public.toggle_stream_chat_reaction(uuid, text) from public;
grant execute on function public.toggle_stream_chat_reaction(uuid, text) to authenticated;

commit;
