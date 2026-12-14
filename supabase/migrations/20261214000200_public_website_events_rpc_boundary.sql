-- WEB-CMS-003B (WEB-SEC-02): Replace anonymous direct public.events SELECT access
-- with a narrow, read-only public projection RPC public.get_public_website_events().
-- Retains authenticated operational reads (events_authenticated_read) and protected
-- event authoring / check-in / RSVP RPCs unchanged.

begin;

drop policy if exists events_anon_public_read on public.events;

do $drop_anon_events_policies$
declare
  v_policy record;
begin
  for v_policy in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'events'
      and cmd = 'SELECT'
      and roles = array['anon']::name[]
  loop
    execute format('drop policy if exists %I on public.events', v_policy.policyname);
  end loop;
end;
$drop_anon_events_policies$;

revoke all on table public.events from public, anon;

create or replace function public.get_public_website_events()
returns table (
  id uuid,
  branch_id uuid,
  district_id uuid,
  event_level text,
  title text,
  description text,
  category text,
  start_time timestamptz,
  end_time timestamptz,
  location text,
  latitude double precision,
  longitude double precision,
  is_virtual boolean,
  virtual_link text,
  featured_image text,
  organizer_name text,
  target_audience text,
  registration_required boolean,
  max_attendees integer,
  registered_count integer,
  status text,
  recurrence text,
  recurrence_pattern text,
  recurrence_end_date date,
  next_occurrence timestamptz,
  recurrence_nth smallint,
  recurrence_weekday smallint,
  excluded_months jsonb,
  recurrence_config jsonb,
  is_combined_service boolean,
  preempts_regular_service boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    e.id,
    e.branch_id,
    e.district_id,
    coalesce(nullif(pg_catalog.btrim(e.event_level), ''), case when e.branch_id is null then 'church' else 'branch' end) as event_level,
    e.title,
    e.description,
    e.category,
    e.start_time,
    e.end_time,
    e.location,
    e.latitude,
    e.longitude,
    coalesce(e.is_virtual, false) as is_virtual,
    case
      when pg_catalog.btrim(coalesce(e.virtual_link, '')) ~* '^https?://'
        or (pg_catalog.btrim(coalesce(e.virtual_link, '')) like '/%' and pg_catalog.btrim(coalesce(e.virtual_link, '')) not like '//%')
      then pg_catalog.btrim(e.virtual_link)
      else null
    end as virtual_link,
    case
      when pg_catalog.btrim(coalesce(e.featured_image, '')) ~* '^https?://'
        or (pg_catalog.btrim(coalesce(e.featured_image, '')) like '/%' and pg_catalog.btrim(coalesce(e.featured_image, '')) not like '//%')
        or pg_catalog.btrim(coalesce(e.featured_image, '')) ~ '^data:image/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$'
      then pg_catalog.btrim(e.featured_image)
      else null
    end as featured_image,
    e.organizer_name,
    e.target_audience,
    coalesce(e.registration_required, false) as registration_required,
    e.max_attendees,
    coalesce(e.registered_count, 0) as registered_count,
    e.status,
    coalesce(nullif(pg_catalog.btrim(e.recurrence), ''), 'one_time') as recurrence,
    e.recurrence_pattern,
    e.recurrence_end_date,
    e.next_occurrence,
    e.recurrence_nth,
    e.recurrence_weekday,
    coalesce(e.excluded_months, '[]'::jsonb) as excluded_months,
    coalesce(e.recurrence_config, '{}'::jsonb) as recurrence_config,
    coalesce(e.is_combined_service, false) as is_combined_service,
    coalesce(e.preempts_regular_service, false) as preempts_regular_service
  from public.events e
  where coalesce(e.status, 'upcoming') in ('upcoming', 'ongoing')
    and (
      coalesce(e.end_time, e.start_time) >= now()
      or (
        coalesce(nullif(pg_catalog.btrim(e.recurrence), ''), 'one_time') <> 'one_time'
        and (
          e.recurrence_end_date is null
          or e.recurrence_end_date >= ((now() - interval '1 day') at time zone 'UTC')::date
        )
      )
    )
  order by e.start_time asc;
$$;

revoke all on function public.get_public_website_events() from public, service_role;
grant execute on function public.get_public_website_events() to anon, authenticated;

commit;
