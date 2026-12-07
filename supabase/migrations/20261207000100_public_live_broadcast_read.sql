-- Public website playback access for approved YouTube broadcasts.
-- Exposes a deliberately narrow projection; never grant anon SELECT on public.streams.
begin;

create or replace function public.get_public_church_broadcasts()
returns table (
  stream_id uuid,
  branch_id uuid,
  title text,
  description text,
  platform text,
  status text,
  playback_url text,
  thumbnail_url text,
  scheduled_start timestamptz,
  started_at timestamptz,
  ended_at timestamptz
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
    coalesce(s.description, ''),
    s.platform::text,
    s.status::text,
    s.stream_url,
    s.thumbnail_url,
    s.scheduled_start,
    s.started_at,
    s.ended_at
  from public.streams as s
  where s.visibility = 'public'
    and s.status in ('scheduled', 'live', 'ended')
    and s.platform = 'youtube'
    and s.stream_url is not null
    and s.stream_url ~* '^https://(www\\.)?(youtube\\.com/embed/|youtube-nocookie\\.com/embed/)'
  order by
    case s.status when 'live' then 0 when 'scheduled' then 1 else 2 end,
    case when s.status = 'scheduled' then s.scheduled_start end asc nulls last,
    case when s.status <> 'scheduled' then s.started_at end desc nulls last;
$$;

revoke all on function public.get_public_church_broadcasts()
  from public, anon, authenticated, service_role;
grant execute on function public.get_public_church_broadcasts()
  to anon, authenticated;

comment on function public.get_public_church_broadcasts() is
  'Returns only public YouTube playback metadata for scheduled, live, and ended broadcasts. Does not expose stream credentials or internal LiveKit configuration.';

commit;
