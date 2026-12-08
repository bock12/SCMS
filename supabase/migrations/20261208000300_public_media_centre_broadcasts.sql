-- Public Media Centre Read Access & Safe Broadcast/Recording RPCs
-- Exposes strictly non-sensitive public playback metadata for public broadcasts
-- and published recordings while keeping stream_destinations, secret references,
-- LiveKit internal telemetry, and private/members-only broadcasts protected.

begin;

-- Ensure anonymous visitors can read archived public broadcasts alongside live/scheduled/ended
-- when querying safe columns directly, while keeping private/members_only hidden.
grant select on table public.streams to anon;

drop policy if exists streams_anon_public_read on public.streams;
create policy streams_anon_public_read
  on public.streams
  for select
  to anon
  using (
    visibility = 'public'
    and status in ('scheduled', 'live', 'ended', 'archived')
  );

-- Hardened public RPC returning strictly safe broadcast display & playback fields.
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
  'Returns non-sensitive public broadcast metadata for the /media centre without exposing stream destinations, secret credentials, or LiveKit operational telemetry.';

-- Hardened public RPC returning published ready/archived recordings for public broadcasts.
create or replace function public.get_public_media_recordings()
returns table (
  id uuid,
  stream_id uuid,
  recording_title text,
  provider text,
  playback_url text,
  status text,
  duration_seconds integer,
  started_at timestamptz,
  ended_at timestamptz,
  is_published boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    r.id,
    r.stream_id,
    r.recording_title,
    r.provider,
    r.playback_url,
    r.status,
    r.duration_seconds,
    r.started_at,
    r.ended_at,
    r.is_published
  from public.stream_recordings as r
  join public.streams as s on s.id = r.stream_id
  where r.is_published = true
    and r.status in ('ready', 'archived')
    and r.playback_url is not null
    and r.playback_url ~* '^https?://'
    and s.visibility = 'public'
    and s.status in ('live', 'ended', 'archived')
  order by coalesce(r.ended_at, r.started_at, r.created_at) desc;
$$;

revoke all on function public.get_public_media_recordings() from public, service_role;
grant execute on function public.get_public_media_recordings() to anon, authenticated;

comment on function public.get_public_media_recordings() is
  'Returns published on-demand recordings for public church broadcasts without exposing storage paths or egress metadata.';

commit;
