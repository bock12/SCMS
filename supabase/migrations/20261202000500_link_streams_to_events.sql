-- Phase 1 / Task 3: Link broadcasts to existing Events & Programs
-- Extends public.save_church_stream to accept and validate optional event linkage
-- (event_id, event_occurrence_date) while preserving standalone broadcasts.

begin;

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
  timestamptz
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
  p_event_occurrence_date date default null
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
  uuid, uuid, text, text, text, text, text, text, text, text, timestamptz, uuid, date
) from public, anon, service_role;

grant execute on function public.save_church_stream(
  uuid, uuid, text, text, text, text, text, text, text, text, timestamptz, uuid, date
) to authenticated;

comment on function public.save_church_stream(
  uuid, uuid, text, text, text, text, text, text, text, text, timestamptz, uuid, date
) is 'Creates or updates a church broadcast with optional Events & Programs linkage (event_id, event_occurrence_date) while preserving standalone broadcasts.';

commit;
