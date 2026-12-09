-- Public Media Centre Read-Only Chat & Shared Prayer RPCs
-- Exposes visible chat messages and ONLY 'shared' prayer requests for public streams
-- without exposing member profile IDs, emails, private prayer requests, or moderated items.

begin;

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
  order by m.created_at asc
  limit 100;
$$;

revoke all on function public.get_public_stream_chat_messages(uuid) from public, service_role;
grant execute on function public.get_public_stream_chat_messages(uuid) to anon, authenticated;

comment on function public.get_public_stream_chat_messages(uuid) is
  'Returns visible chat messages with display name and initials only for public broadcasts without exposing member IDs or moderated entries.';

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
  order by r.created_at desc
  limit 60;
$$;

revoke all on function public.get_public_stream_shared_prayers(uuid) from public, service_role;
grant execute on function public.get_public_stream_shared_prayers(uuid) to anon, authenticated;

comment on function public.get_public_stream_shared_prayers(uuid) is
  'Returns strictly shared congregation prayer requests for public broadcasts without exposing private requests or member PII.';

commit;
