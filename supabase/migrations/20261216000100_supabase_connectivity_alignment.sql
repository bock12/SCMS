-- SCMS Supabase connectivity alignment migration.
-- 1. Adds the RLS-protected Church Prayer Wall (`public.prayer_requests` and
--    `public.prayer_request_reactions`) with server-derived actor identity,
--    true anonymity masking, and idempotent per-member prayer counts.
-- 2. Exposes `public.submit_event_survey_response(uuid, jsonb)` delegating to
--    the canonical `private.submit_event_survey(uuid, jsonb)` helper so member
--    portal survey submissions work over PostgREST without direct table INSERT.

begin;

create table if not exists public.prayer_requests (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  branch_id uuid references public.church_branches(id) on delete set null,
  request text not null check (char_length(btrim(request)) between 3 and 2000),
  is_anonymous boolean not null default false,
  prayed_count integer not null default 1 check (prayed_count >= 1),
  status text not null default 'active' check (status in ('active', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_prayer_requests_created_at
  on public.prayer_requests (created_at desc);

create index if not exists idx_prayer_requests_profile_id
  on public.prayer_requests (profile_id);

create index if not exists idx_prayer_requests_branch_id
  on public.prayer_requests (branch_id);

create table if not exists public.prayer_request_reactions (
  prayer_request_id uuid not null references public.prayer_requests(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (prayer_request_id, profile_id)
);

create index if not exists idx_prayer_request_reactions_profile_id
  on public.prayer_request_reactions (profile_id);

alter table public.prayer_requests enable row level security;
alter table public.prayer_request_reactions enable row level security;

revoke all on table public.prayer_requests from public, anon, authenticated;
revoke all on table public.prayer_request_reactions from public, anon, authenticated;

drop policy if exists prayer_requests_owner_read on public.prayer_requests;
create policy prayer_requests_owner_read
  on public.prayer_requests
  for select
  to authenticated
  using (profile_id = private.current_profile_id());

drop policy if exists prayer_request_reactions_owner_read on public.prayer_request_reactions;
create policy prayer_request_reactions_owner_read
  on public.prayer_request_reactions
  for select
  to authenticated
  using (profile_id = private.current_profile_id());

create or replace function public.list_prayer_requests(p_limit integer default 100)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor public.profiles%rowtype;
  v_safe_limit integer;
  v_rows jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;

  select *
    into v_actor
  from public.profiles
  where auth_user_id = (select auth.uid())
    and portal_access_status = 'active'
    and record_status = 'active'
  limit 1;

  if v_actor.id is null then
    raise exception 'An active linked church profile is required to view prayer requests';
  end if;

  v_safe_limit := greatest(1, least(coalesce(p_limit, 100), 200));

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', item.id,
        'member_name', item.member_name,
        'request', item.request,
        'date', item.created_at,
        'is_anonymous', item.is_anonymous,
        'prayed_count', item.prayed_count
      )
      order by item.created_at desc
    ),
    '[]'::jsonb
  )
    into v_rows
  from (
    select
      pr.id,
      case
        when pr.is_anonymous then 'Anonymous Member'
        else coalesce(
          nullif(btrim(concat_ws(' ', p.first_name, p.last_name)), ''),
          'Church Member'
        )
      end as member_name,
      pr.request,
      pr.is_anonymous,
      pr.prayed_count,
      pr.created_at
    from public.prayer_requests pr
    join public.profiles p on p.id = pr.profile_id
    where pr.status = 'active'
    order by pr.created_at desc
    limit v_safe_limit
  ) as item;

  return v_rows;
end;
$fn$;

revoke all on function public.list_prayer_requests(integer) from public, anon, authenticated;
grant execute on function public.list_prayer_requests(integer) to authenticated;

create or replace function public.submit_prayer_request(
  p_request text,
  p_is_anonymous boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor public.profiles%rowtype;
  v_trimmed text;
  v_anonymous boolean;
  v_created public.prayer_requests%rowtype;
  v_display_name text;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;

  select *
    into v_actor
  from public.profiles
  where auth_user_id = (select auth.uid())
    and portal_access_status = 'active'
    and record_status = 'active'
  limit 1;

  if v_actor.id is null then
    raise exception 'An active linked church profile is required to submit a prayer request';
  end if;

  v_trimmed := btrim(coalesce(p_request, ''));
  if char_length(v_trimmed) < 3 or char_length(v_trimmed) > 2000 then
    raise exception 'Prayer request must be between 3 and 2000 characters';
  end if;

  v_anonymous := coalesce(p_is_anonymous, false);

  insert into public.prayer_requests (
    profile_id,
    branch_id,
    request,
    is_anonymous,
    prayed_count,
    status
  )
  values (
    v_actor.id,
    v_actor.branch_id,
    v_trimmed,
    v_anonymous,
    1,
    'active'
  )
  returning * into v_created;

  insert into public.prayer_request_reactions (prayer_request_id, profile_id)
  values (v_created.id, v_actor.id)
  on conflict (prayer_request_id, profile_id) do nothing;

  v_display_name := case
    when v_created.is_anonymous then 'Anonymous Member'
    else coalesce(
      nullif(btrim(concat_ws(' ', v_actor.first_name, v_actor.last_name)), ''),
      'Church Member'
    )
  end;

  return jsonb_build_object(
    'id', v_created.id,
    'member_name', v_display_name,
    'request', v_created.request,
    'date', v_created.created_at,
    'is_anonymous', v_created.is_anonymous,
    'prayed_count', v_created.prayed_count
  );
end;
$fn$;

revoke all on function public.submit_prayer_request(text, boolean) from public, anon, authenticated;
grant execute on function public.submit_prayer_request(text, boolean) to authenticated;

create or replace function public.increment_prayer_request_count(
  p_prayer_request_id uuid
)
returns integer
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor_id uuid;
  v_inserted_id uuid;
  v_count integer;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;

  select id
    into v_actor_id
  from public.profiles
  where auth_user_id = (select auth.uid())
    and portal_access_status = 'active'
    and record_status = 'active'
  limit 1;

  if v_actor_id is null then
    raise exception 'An active linked church profile is required';
  end if;

  if p_prayer_request_id is null then
    raise exception 'Prayer request ID is required';
  end if;

  if not exists (
    select 1
    from public.prayer_requests
    where id = p_prayer_request_id
      and status = 'active'
  ) then
    raise exception 'Prayer request not found';
  end if;

  insert into public.prayer_request_reactions (prayer_request_id, profile_id)
  values (p_prayer_request_id, v_actor_id)
  on conflict (prayer_request_id, profile_id) do nothing
  returning prayer_request_id into v_inserted_id;

  if v_inserted_id is not null then
    update public.prayer_requests
    set prayed_count = prayed_count + 1,
        updated_at = now()
    where id = p_prayer_request_id
    returning prayed_count into v_count;
  else
    select prayed_count
      into v_count
    from public.prayer_requests
    where id = p_prayer_request_id;
  end if;

  return coalesce(v_count, 1);
end;
$fn$;

revoke all on function public.increment_prayer_request_count(uuid) from public, anon, authenticated;
grant execute on function public.increment_prayer_request_count(uuid) to authenticated;

drop function if exists public.submit_event_survey_response(uuid, jsonb);

create function public.submit_event_survey_response(
  p_survey_id uuid,
  p_answers jsonb
)
returns public.event_survey_responses
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  v_response_id uuid;
  v_response public.event_survey_responses%rowtype;
begin
  v_response_id := private.submit_event_survey(p_survey_id, p_answers);

  select *
    into v_response
  from public.event_survey_responses
  where id = v_response_id;

  return v_response;
end;
$fn$;

revoke all on function public.submit_event_survey_response(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.submit_event_survey_response(uuid, jsonb) to authenticated;

commit;
