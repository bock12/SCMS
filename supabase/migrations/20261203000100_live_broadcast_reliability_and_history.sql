-- Phase 1 / Task 7: Broadcast Reliability, LiveKit Webhooks, State Reconciliation,
-- Unexpected Disconnect Recovery, Recording & Broadcast History, and Operational Monitoring.

begin;

-- 1. Extend public.streams with authoritative LiveKit sync, recording, and health fields.
alter table public.streams
  add column if not exists livekit_room_status text not null default 'idle',
  add column if not exists livekit_active_participants integer not null default 0,
  add column if not exists livekit_last_webhook_at timestamptz,
  add column if not exists livekit_last_synced_at timestamptz,
  add column if not exists peak_concurrent_viewers integer not null default 0,
  add column if not exists recording_status text not null default 'none',
  add column if not exists last_error text;

do $streams_reliability_constraints$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'streams_livekit_room_status_check'
      and conrelid = 'public.streams'::regclass
  ) then
    alter table public.streams
      add constraint streams_livekit_room_status_check
      check (livekit_room_status in ('idle', 'active', 'ended', 'reconciled_error'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'streams_livekit_active_participants_check'
      and conrelid = 'public.streams'::regclass
  ) then
    alter table public.streams
      add constraint streams_livekit_active_participants_check
      check (livekit_active_participants >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'streams_peak_concurrent_viewers_check'
      and conrelid = 'public.streams'::regclass
  ) then
    alter table public.streams
      add constraint streams_peak_concurrent_viewers_check
      check (peak_concurrent_viewers >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'streams_recording_status_check'
      and conrelid = 'public.streams'::regclass
  ) then
    alter table public.streams
      add constraint streams_recording_status_check
      check (recording_status in ('none', 'recording', 'processing', 'ready', 'failed'));
  end if;
end;
$streams_reliability_constraints$;

-- Backfill peak_concurrent_viewers from existing view_count where appropriate.
update public.streams
set peak_concurrent_viewers = greatest(coalesce(peak_concurrent_viewers, 0), coalesce(view_count, 0))
where peak_concurrent_viewers < coalesce(view_count, 0);

-- 2. Extend public.stream_join_requests with WebRTC connection and reconnection-grace metadata.
alter table public.stream_join_requests
  add column if not exists connection_state text not null default 'offline',
  add column if not exists disconnected_at timestamptz,
  add column if not exists reconnect_grace_until timestamptz,
  add column if not exists last_connected_at timestamptz;

do $stage_connection_constraints$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'stream_join_requests_connection_state_check'
      and conrelid = 'public.stream_join_requests'::regclass
  ) then
    alter table public.stream_join_requests
      add constraint stream_join_requests_connection_state_check
      check (connection_state in ('offline', 'connected', 'reconnecting', 'grace_disconnected'));
  end if;
end;
$stage_connection_constraints$;

create index if not exists idx_stream_join_requests_grace_reconcile
  on public.stream_join_requests (stream_id, status, reconnect_grace_until);

-- 3. Create public.stream_recordings for LiveKit Egress, DVR, OBS, and curated replay assets.
create table if not exists public.stream_recordings (
  id uuid primary key default gen_random_uuid(),
  stream_id uuid not null references public.streams(id) on delete cascade,
  recording_title text not null,
  provider text not null default 'livekit_egress'
    check (provider in ('livekit_egress', 'youtube_dvr', 'obs_local', 'manual_url')),
  external_egress_id text,
  playback_url text check (playback_url is null or playback_url ~* '^https?://'),
  storage_path text,
  status text not null default 'recording'
    check (status in ('recording', 'processing', 'ready', 'failed', 'archived')),
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  file_size_bytes bigint check (file_size_bytes is null or file_size_bytes >= 0),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  is_published boolean not null default false,
  metadata jsonb not null default '{}'::jsonb,
  created_by_profile_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists ux_stream_recordings_egress_id
  on public.stream_recordings (external_egress_id)
  where external_egress_id is not null;

create index if not exists idx_stream_recordings_stream_published
  on public.stream_recordings (stream_id, is_published, status, started_at desc);

alter table public.stream_recordings enable row level security;

revoke all on table public.stream_recordings from public, anon, authenticated;
grant select on table public.stream_recordings to authenticated;

-- Use a migration-local trigger function so the fresh-install baseline does not
-- depend on an optional helper that may not exist in reconstructed databases.
create or replace function private.set_stream_recording_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

revoke all on function private.set_stream_recording_updated_at()
  from public, anon, authenticated, service_role;

drop trigger if exists trg_stream_recordings_set_updated_at on public.stream_recordings;
create trigger trg_stream_recordings_set_updated_at
  before update on public.stream_recordings
  for each row
  execute function private.set_stream_recording_updated_at();

create or replace function private.audit_stream_recording_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.stream_recordings%rowtype;
  v_stream public.streams%rowtype;
  v_action text;
  v_actor_id uuid;
begin
  v_row := coalesce(new, old);

  select * into v_stream
  from public.streams
  where id = v_row.stream_id;

  if tg_op = 'INSERT' then
    v_action := 'stream.recording.created';
  elsif tg_op = 'DELETE' then
    v_action := 'stream.recording.deleted';
  elsif old.is_published is distinct from new.is_published and new.is_published then
    v_action := 'stream.recording.published';
  else
    v_action := 'stream.recording.updated';
  end if;

  v_actor_id := coalesce(private.current_profile_id(), v_row.created_by_profile_id);

  if v_actor_id is not null then
    insert into public.audit_logs (
      actor_profile_id,
      action,
      entity_type,
      entity_id,
      branch_id,
      details
    )
    values (
      v_actor_id,
      v_action,
      'stream_recording',
      v_row.id,
      v_stream.branch_id,
      pg_catalog.jsonb_build_object(
        'stream_id', v_row.stream_id,
        'provider', v_row.provider,
        'status', v_row.status,
        'is_published', v_row.is_published,
        'duration_seconds', v_row.duration_seconds
      )
    );
  end if;

  return null;
end;
$$;

revoke all on function private.audit_stream_recording_changes()
  from public, anon, authenticated, service_role;

drop trigger if exists trg_audit_stream_recording_changes on public.stream_recordings;
create trigger trg_audit_stream_recording_changes
  after insert or update or delete
  on public.stream_recordings
  for each row
  execute function private.audit_stream_recording_changes();

drop policy if exists "Authorized users can view stream recordings" on public.stream_recordings;
create policy "Authorized users can view stream recordings"
  on public.stream_recordings
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.streams as s
      where s.id = stream_recordings.stream_id
        and (
          private.has_permission('manage_streams', s.branch_id)
          or private.has_permission('approve_stream_stage', s.branch_id)
          or (
            stream_recordings.is_published = true
            and stream_recordings.status in ('ready', 'archived')
            and s.status in ('ended', 'archived', 'live')
            and private.current_profile_id() is not null
            and (
              private.has_permission('view_private_prayer_requests', s.branch_id)
              or (
                s.visibility <> 'private'
                and (
                  s.branch_id is null
                  or exists (
                    select 1
                    from public.profiles as mp
                    where mp.id = private.current_profile_id()
                      and mp.branch_id = s.branch_id
                  )
                  or private.can_access_branch(s.branch_id)
                  or private.has_permission('view_streams', s.branch_id)
                )
              )
            )
          )
        )
    )
  );

-- 4. Create public.stream_operational_events for idempotent LiveKit webhook & RTC health logs.
create table if not exists public.stream_operational_events (
  id uuid primary key default gen_random_uuid(),
  stream_id uuid not null references public.streams(id) on delete cascade,
  branch_id uuid references public.church_branches(id) on delete set null,
  source text not null
    check (source in ('livekit_webhook', 'livekit_sync', 'client_rtc', 'lifecycle', 'destination')),
  severity text not null default 'info'
    check (severity in ('info', 'warning', 'error')),
  event_type text not null,
  message text not null,
  external_event_id text,
  actor_profile_id uuid references public.profiles(id) on delete set null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create unique index if not exists ux_stream_op_events_external_id
  on public.stream_operational_events (external_event_id)
  where external_event_id is not null;

create index if not exists idx_stream_op_events_stream_created
  on public.stream_operational_events (stream_id, created_at desc);

create index if not exists idx_stream_op_events_severity_created
  on public.stream_operational_events (severity, created_at desc);

alter table public.stream_operational_events enable row level security;

revoke all on table public.stream_operational_events from public, anon, authenticated;
grant select on table public.stream_operational_events to authenticated;

drop policy if exists "Broadcast operators can view operational events" on public.stream_operational_events;
create policy "Broadcast operators can view operational events"
  on public.stream_operational_events
  for select
  to authenticated
  using (
    private.has_permission('manage_streams', branch_id)
    or private.has_permission('approve_stream_stage', branch_id)
    or private.has_permission('manage_stream_destinations', branch_id)
  );

-- Add new tables to Supabase Realtime publication when present.
do $enable_task7_realtime$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'stream_recordings'
    ) then
      alter publication supabase_realtime add table public.stream_recordings;
    end if;

    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'stream_operational_events'
    ) then
      alter publication supabase_realtime add table public.stream_operational_events;
    end if;
  end if;
end;
$enable_task7_realtime$;

-- 5. Atomic broadcast termination & lifecycle triggers so stopping or archiving
--    never leaves open live stage flags, active speakers, live destinations, or open recordings.
create or replace function private.enforce_stream_lifecycle_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status in ('ended', 'archived', 'cancelled') then
    new.stage_enabled := false;
    new.livekit_active_participants := 0;
    if coalesce(nullif(pg_catalog.btrim(new.livekit_room_name), ''), '') <> ''
       or old.livekit_room_status = 'active' then
      new.livekit_room_status := 'ended';
    end if;
  elsif new.status = 'live' and old.status is distinct from 'live' then
    new.last_error := null;
  end if;

  new.peak_concurrent_viewers := greatest(
    coalesce(new.peak_concurrent_viewers, 0),
    coalesce(new.view_count, 0),
    coalesce(new.livekit_active_participants, 0)
  );

  return new;
end;
$$;

revoke all on function private.enforce_stream_lifecycle_before_update()
  from public, anon, authenticated, service_role;

drop trigger if exists trg_enforce_stream_lifecycle_before_update on public.streams;
create trigger trg_enforce_stream_lifecycle_before_update
  before update of status, view_count, livekit_active_participants, peak_concurrent_viewers
  on public.streams
  for each row
  execute function private.enforce_stream_lifecycle_before_update();

create or replace function private.enforce_stream_stop_cleanup_after_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_stopped_dests integer := 0;
  v_finalized_recs integer := 0;
begin
  if new.status in ('ended', 'archived', 'cancelled')
     and old.status is distinct from new.status
     and old.status in ('live', 'scheduled') then

    update public.stream_destinations
    set status = 'stopped',
        ended_at = coalesce(ended_at, v_now),
        updated_at = v_now
    where stream_id = new.id
      and status = 'live';
    get diagnostics v_stopped_dests = row_count;

    update public.stream_recordings
    set status = 'processing',
        ended_at = coalesce(ended_at, v_now),
        duration_seconds = coalesce(
          duration_seconds,
          greatest(0, floor(extract(epoch from (v_now - started_at)))::integer)
        ),
        updated_at = v_now
    where stream_id = new.id
      and status = 'recording';
    get diagnostics v_finalized_recs = row_count;

    if v_finalized_recs > 0 then
      update public.streams
      set recording_status = case when recording_status = 'recording' then 'processing' else recording_status end
      where id = new.id;
    end if;

    update public.stream_join_requests
    set status = 'expired',
        connection_state = 'offline',
        reconnect_grace_until = null,
        stage_left_at = case
          when status = 'on_stage' then coalesce(stage_left_at, v_now)
          else stage_left_at
        end,
        updated_at = v_now
    where stream_id = new.id
      and status in ('pending', 'approved', 'on_stage');

    insert into public.stream_operational_events (
      stream_id,
      branch_id,
      source,
      severity,
      event_type,
      message,
      actor_profile_id,
      details
    )
    values (
      new.id,
      new.branch_id,
      'lifecycle',
      'info',
      'stream.lifecycle.terminated',
      'Broadcast moved to ' || new.status || '; stage closed and live ingest/recordings finalized.',
      private.current_profile_id(),
      pg_catalog.jsonb_build_object(
        'previous_status', old.status,
        'next_status', new.status,
        'stopped_destinations', v_stopped_dests,
        'finalized_recordings', v_finalized_recs
      )
    );

  elsif new.status = 'live' and old.status is distinct from 'live' then
    insert into public.stream_operational_events (
      stream_id,
      branch_id,
      source,
      severity,
      event_type,
      message,
      actor_profile_id,
      details
    )
    values (
      new.id,
      new.branch_id,
      'lifecycle',
      'info',
      'stream.lifecycle.started',
      'Broadcast started live transmission.',
      private.current_profile_id(),
      pg_catalog.jsonb_build_object(
        'previous_status', old.status,
        'next_status', new.status
      )
    );
  end if;

  return null;
end;
$$;

revoke all on function private.enforce_stream_stop_cleanup_after_update()
  from public, anon, authenticated, service_role;

drop trigger if exists trg_enforce_stream_stop_cleanup_after_update on public.streams;
create trigger trg_enforce_stream_stop_cleanup_after_update
  after update of status
  on public.streams
  for each row
  execute function private.enforce_stream_stop_cleanup_after_update();

-- Keep set_church_stream_status and increment_stream_view_count in sync with Task 7 tracking.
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
    raise exception 'Active authentication required'
      using errcode = '42501';
  end if;

  if v_status not in ('scheduled', 'live', 'ended', 'archived', 'cancelled') then
    raise exception 'Unsupported broadcast status: %', v_status
      using errcode = '22023';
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
    raise exception 'Insufficient permission to update broadcast status'
      using errcode = '42501';
  end if;

  update public.streams
  set status = v_status,
      stage_enabled = case
        when v_status in ('ended', 'archived', 'cancelled') then false
        else stage_enabled
      end,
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

revoke all on function public.set_church_stream_status(uuid, text)
  from public, anon, service_role;
grant execute on function public.set_church_stream_status(uuid, text)
  to authenticated;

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
    raise exception 'Insufficient permission to view this broadcast'
      using errcode = '42501';
  end if;

  if v_stream.visibility = 'members_only' and private.current_profile_id() is null then
    raise exception 'Active member sign-in required'
      using errcode = '42501';
  end if;

  update public.streams
  set view_count = coalesce(view_count, 0) + 1,
      peak_concurrent_viewers = greatest(
        coalesce(peak_concurrent_viewers, 0),
        coalesce(view_count, 0) + 1
      )
  where id = p_stream_id
  returning view_count into v_new_count;

  return coalesce(v_new_count, 0);
end;
$$;

revoke all on function public.increment_stream_view_count(uuid)
  from public, service_role;
grant execute on function public.increment_stream_view_count(uuid)
  to anon, authenticated;

-- 6. Extend authorize_livekit_stage_token so reconnecting approved/on_stage speakers clear grace state.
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
  v_now timestamptz := now();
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

    if v_join_req.expires_at is null or v_join_req.expires_at <= v_now then
      update public.stream_join_requests
      set status = 'expired',
          connection_state = 'offline',
          reconnect_grace_until = null,
          stage_left_at = coalesce(stage_left_at, v_now),
          updated_at = v_now
      where id = v_join_req.id;

      raise exception 'Your stage invitation has expired. Please raise your hand again.'
        using errcode = '42501';
    end if;

    update public.stream_join_requests
    set status = 'on_stage',
        connection_state = 'connected',
        disconnected_at = null,
        reconnect_grace_until = null,
        last_connected_at = v_now,
        stage_joined_at = coalesce(v_join_req.stage_joined_at, v_now),
        updated_at = v_now
    where id = v_join_req.id
    returning * into v_join_req;

    v_can_publish := true;
    v_can_publish_data := false;
    v_room_admin := false;
    v_sources := case
      when v_join_req.request_type = 'audio_video' then '["microphone","camera"]'::jsonb
      else '["microphone"]'::jsonb
    end;
    v_ttl_seconds := greatest(
      30,
      least(900, floor(extract(epoch from (v_join_req.expires_at - v_now)))::integer)
    );

  else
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

  update public.streams
  set livekit_room_name = v_room_name,
      livekit_room_status = case
        when livekit_room_status in ('idle', 'ended') then 'active'
        else livekit_room_status
      end,
      updated_at = v_now
  where id = v_stream.id;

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
    'expires_at', to_char((v_now + pg_catalog.make_interval(secs => v_ttl_seconds)) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
  );
end;
$$;

revoke all on function public.authorize_livekit_stage_token(uuid, text)
  from public, anon, service_role;
grant execute on function public.authorize_livekit_stage_token(uuid, text)
  to authenticated;

-- 7. Service-role-only LiveKit webhook processor (idempotent & authoritative).
create or replace function public.process_livekit_webhook_event(
  p_event_id text,
  p_event_type text,
  p_room_name text default null,
  p_participant_identity text default null,
  p_payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_id text := nullif(pg_catalog.btrim(coalesce(p_event_id, '')), '');
  v_event_type text := lower(pg_catalog.btrim(coalesce(p_event_type, '')));
  v_room_name text := nullif(pg_catalog.btrim(coalesce(p_room_name, '')), '');
  v_participant_identity text := nullif(pg_catalog.btrim(coalesce(p_participant_identity, '')), '');
  v_participant_uuid uuid := null;
  v_stream public.streams%rowtype;
  v_now timestamptz := now();
  v_num_participants integer;
  v_severity text := 'info';
  v_message text;
  v_egress_id text;
  v_egress_status text;
  v_playback_url text;
  v_duration_secs integer;
  v_file_bytes bigint;
  v_ingress_id text;
  v_ingress_error text;
  v_inserted_event_id uuid;
begin
  if v_event_type = '' then
    raise exception 'Webhook event type is required'
      using errcode = '22023';
  end if;

  if v_event_id is not null and exists (
    select 1
    from public.stream_operational_events
    where external_event_id = v_event_id
  ) then
    return pg_catalog.jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'event_id', v_event_id,
      'event_type', v_event_type
    );
  end if;

  if v_room_name is not null then
    select * into v_stream
    from public.streams
    where livekit_room_name = v_room_name
       or ('stream-' || pg_catalog.replace(id::text, '-', '')) = v_room_name
    limit 1
    for update;
  end if;

  if v_stream.id is null and v_event_type like 'egress_%' then
    v_egress_id := nullif(pg_catalog.btrim(coalesce(p_payload #>> '{egressInfo,egressId}', p_payload ->> 'egress_id', '')), '');
    if v_egress_id is not null then
      select s.* into v_stream
      from public.stream_recordings as r
      join public.streams as s on s.id = r.stream_id
      where r.external_egress_id = v_egress_id
      limit 1
      for update of s;
    end if;
  end if;

  if v_stream.id is null and v_event_type like 'ingress_%' then
    v_ingress_id := nullif(pg_catalog.btrim(coalesce(p_payload #>> '{ingressInfo,ingressId}', p_payload ->> 'ingress_id', '')), '');
    if v_ingress_id is not null then
      select s.* into v_stream
      from public.stream_destinations as d
      join public.streams as s on s.id = d.stream_id
      where d.external_stream_id = v_ingress_id
      limit 1
      for update of s;
    end if;
  end if;

  if v_stream.id is null then
    return pg_catalog.jsonb_build_object(
      'ok', true,
      'ignored', true,
      'reason', 'stream_not_found',
      'room_name', v_room_name,
      'event_type', v_event_type
    );
  end if;

  if v_participant_identity ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    v_participant_uuid := v_participant_identity::uuid;
  end if;

  v_num_participants := case
    when (p_payload #>> '{room,numParticipants}') ~ '^[0-9]+$'
      then greatest(0, (p_payload #>> '{room,numParticipants}')::integer)
    else null
  end;

  if v_event_type = 'room_started' then
    update public.streams
    set livekit_room_name = coalesce(v_stream.livekit_room_name, v_room_name),
        livekit_room_status = 'active',
        livekit_active_participants = coalesce(v_num_participants, greatest(livekit_active_participants, 0)),
        livekit_last_webhook_at = v_now,
        updated_at = v_now
    where id = v_stream.id;
    v_message := 'LiveKit room started and synchronized.';

  elsif v_event_type = 'room_finished' then
    if v_stream.status = 'live' then
      v_severity := 'warning';
      v_message := 'LiveKit room finished while broadcast remained live; stage reset to grace/ended.';
    else
      v_message := 'LiveKit room closed cleanly.';
    end if;

    update public.streams
    set livekit_room_status = 'ended',
        livekit_active_participants = 0,
        livekit_last_webhook_at = v_now,
        last_error = case
          when v_stream.status = 'live' then 'LiveKit room closed unexpectedly while broadcast was marked live.'
          else last_error
        end,
        updated_at = v_now
    where id = v_stream.id;

    update public.stream_join_requests
    set connection_state = case
          when status = 'on_stage' and v_stream.status = 'live' and expires_at > v_now then 'grace_disconnected'
          else 'offline'
        end,
        disconnected_at = case
          when status = 'on_stage' then coalesce(disconnected_at, v_now)
          else disconnected_at
        end,
        reconnect_grace_until = case
          when status = 'on_stage' and v_stream.status = 'live' and expires_at > v_now then coalesce(reconnect_grace_until, v_now + interval '90 seconds')
          else null
        end,
        updated_at = v_now
    where stream_id = v_stream.id
      and status in ('approved', 'on_stage');

  elsif v_event_type = 'participant_joined' then
    update public.streams
    set livekit_room_status = 'active',
        livekit_active_participants = coalesce(v_num_participants, livekit_active_participants + 1),
        peak_concurrent_viewers = greatest(
          peak_concurrent_viewers,
          coalesce(v_num_participants, livekit_active_participants + 1),
          view_count
        ),
        livekit_last_webhook_at = v_now,
        updated_at = v_now
    where id = v_stream.id;

    if v_participant_uuid is not null then
      update public.stream_join_requests
      set connection_state = 'connected',
          disconnected_at = null,
          reconnect_grace_until = null,
          last_connected_at = v_now,
          stage_joined_at = coalesce(stage_joined_at, v_now),
          updated_at = v_now
      where stream_id = v_stream.id
        and profile_id = v_participant_uuid
        and status in ('approved', 'on_stage');
    end if;
    v_message := 'Stage participant connected to LiveKit room.';

  elsif v_event_type = 'participant_left' then
    update public.streams
    set livekit_active_participants = coalesce(v_num_participants, greatest(livekit_active_participants - 1, 0)),
        livekit_last_webhook_at = v_now,
        updated_at = v_now
    where id = v_stream.id;

    if v_participant_uuid is not null then
      -- Only place unexpected drops in reconnect grace; intentional removals/cancellations stay closed.
      update public.stream_join_requests
      set connection_state = case
            when status in ('approved', 'on_stage') and v_stream.status = 'live' and coalesce(v_stream.stage_enabled, false) and expires_at > v_now
              then 'grace_disconnected'
            else 'offline'
          end,
          disconnected_at = v_now,
          reconnect_grace_until = case
            when status in ('approved', 'on_stage') and v_stream.status = 'live' and coalesce(v_stream.stage_enabled, false) and expires_at > v_now
              then v_now + interval '90 seconds'
            else null
          end,
          updated_at = v_now
      where stream_id = v_stream.id
        and profile_id = v_participant_uuid
        and status in ('approved', 'on_stage');

      if found then
        v_severity := 'warning';
        v_message := 'Active stage speaker disconnected; 90-second reconnection grace window opened.';
      else
        v_message := 'LiveKit participant left room cleanly.';
      end if;
    else
      v_message := 'LiveKit participant left room cleanly.';
    end if;

  elsif v_event_type in ('ingress_started', 'ingress_ended') then
    v_ingress_id := nullif(pg_catalog.btrim(coalesce(p_payload #>> '{ingressInfo,ingressId}', p_payload ->> 'ingress_id', '')), '');
    v_ingress_error := nullif(pg_catalog.btrim(coalesce(p_payload #>> '{ingressInfo,state,error}', p_payload ->> 'error', '')), '');

    if v_ingress_id is not null then
      update public.stream_destinations
      set status = case
            when v_event_type = 'ingress_started' then 'live'
            when v_ingress_error is not null then 'error'
            else 'stopped'
          end,
          last_error = case
            when v_event_type = 'ingress_started' then null
            else v_ingress_error
          end,
          started_at = case
            when v_event_type = 'ingress_started' then coalesce(started_at, v_now)
            else started_at
          end,
          ended_at = case
            when v_event_type = 'ingress_ended' then v_now
            else ended_at
          end,
          updated_at = v_now
      where stream_id = v_stream.id
        and external_stream_id = v_ingress_id;
    end if;

    update public.streams
    set livekit_last_webhook_at = v_now,
        last_error = coalesce(v_ingress_error, last_error),
        updated_at = v_now
    where id = v_stream.id;

    if v_ingress_error is not null then
      v_severity := 'error';
      v_message := 'OBS/RTMP ingress ended with error: ' || pg_catalog.left(v_ingress_error, 200);
    else
      v_message := case when v_event_type = 'ingress_started' then 'OBS/RTMP ingress is live.' else 'OBS/RTMP ingress stopped.' end;
    end if;

  elsif v_event_type in ('egress_started', 'egress_updated', 'egress_ended') then
    v_egress_id := nullif(pg_catalog.btrim(coalesce(p_payload #>> '{egressInfo,egressId}', p_payload ->> 'egress_id', '')), '');
    v_egress_status := lower(pg_catalog.btrim(coalesce(p_payload #>> '{egressInfo,status}', p_payload ->> 'status', '')));
    v_playback_url := nullif(pg_catalog.btrim(coalesce(
      p_payload #>> '{egressInfo,file,location}',
      p_payload #>> '{egressInfo,streamResults,0,url}',
      p_payload ->> 'playback_url',
      ''
    )), '');
    if v_playback_url is not null and v_playback_url !~* '^https?://' then
      v_playback_url := null;
    end if;
    v_duration_secs := case
      when (p_payload ->> 'duration_seconds') ~ '^[0-9]+$'
        then greatest(0, (p_payload ->> 'duration_seconds')::integer)
      else null
    end;
    v_file_bytes := case
      when (p_payload #>> '{egressInfo,file,size}') ~ '^[0-9]+$'
        then greatest(0, (p_payload #>> '{egressInfo,file,size}')::bigint)
      else null
    end;

    if v_egress_id is not null then
      insert into public.stream_recordings (
        stream_id,
        recording_title,
        provider,
        external_egress_id,
        playback_url,
        status,
        duration_seconds,
        file_size_bytes,
        started_at,
        ended_at,
        is_published,
        metadata
      )
      values (
        v_stream.id,
        v_stream.title || ' — Recording',
        'livekit_egress',
        v_egress_id,
        v_playback_url,
        case
          when v_event_type = 'egress_ended' and v_egress_status in ('egress_failed', 'egress_aborted', 'failed') then 'failed'
          when v_event_type = 'egress_ended' and v_playback_url is not null then 'ready'
          when v_event_type = 'egress_ended' then 'processing'
          else 'recording'
        end,
        v_duration_secs,
        v_file_bytes,
        v_now,
        case when v_event_type = 'egress_ended' then v_now else null end,
        false,
        pg_catalog.jsonb_build_object('egress_status', v_egress_status)
      )
      on conflict (external_egress_id) where external_egress_id is not null
      do update set
        playback_url = coalesce(excluded.playback_url, public.stream_recordings.playback_url),
        status = case
          when v_event_type = 'egress_ended' and v_egress_status in ('egress_failed', 'egress_aborted', 'failed') then 'failed'
          when v_event_type = 'egress_ended' and coalesce(excluded.playback_url, public.stream_recordings.playback_url) is not null then 'ready'
          when v_event_type = 'egress_ended' then 'processing'
          else public.stream_recordings.status
        end,
        duration_seconds = coalesce(
          excluded.duration_seconds,
          public.stream_recordings.duration_seconds,
          case
            when v_event_type = 'egress_ended' then greatest(0, floor(extract(epoch from (v_now - public.stream_recordings.started_at)))::integer)
            else null
          end
        ),
        file_size_bytes = coalesce(excluded.file_size_bytes, public.stream_recordings.file_size_bytes),
        ended_at = case when v_event_type = 'egress_ended' then coalesce(public.stream_recordings.ended_at, v_now) else public.stream_recordings.ended_at end,
        updated_at = v_now;
    end if;

    update public.streams
    set recording_status = case
          when v_event_type = 'egress_ended' and v_egress_status in ('egress_failed', 'egress_aborted', 'failed') then 'failed'
          when v_event_type = 'egress_ended' and v_playback_url is not null then 'ready'
          when v_event_type = 'egress_ended' then 'processing'
          else 'recording'
        end,
        livekit_last_webhook_at = v_now,
        updated_at = v_now
    where id = v_stream.id;

    if v_egress_status in ('egress_failed', 'egress_aborted', 'failed') then
      v_severity := 'error';
      v_message := 'Broadcast recording egress failed.';
    else
      v_message := case
        when v_event_type = 'egress_started' then 'Broadcast recording egress started.'
        when v_event_type = 'egress_ended' then 'Broadcast recording egress completed.'
        else 'Broadcast recording egress updated.'
      end;
    end if;

  else
    update public.streams
    set livekit_last_webhook_at = v_now,
        updated_at = v_now
    where id = v_stream.id;
    v_message := 'Received LiveKit webhook event: ' || v_event_type;
  end if;

  insert into public.stream_operational_events (
    stream_id,
    branch_id,
    source,
    severity,
    event_type,
    message,
    external_event_id,
    details
  )
  values (
    v_stream.id,
    v_stream.branch_id,
    'livekit_webhook',
    v_severity,
    'livekit.' || v_event_type,
    v_message,
    v_event_id,
    pg_catalog.jsonb_build_object(
      'room_name', v_room_name,
      'participant_identity', v_participant_identity,
      'num_participants', v_num_participants
    )
  )
  returning id into v_inserted_event_id;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'stream_id', v_stream.id,
    'operational_event_id', v_inserted_event_id,
    'event_type', v_event_type,
    'severity', v_severity
  );
end;
$$;

revoke all on function public.process_livekit_webhook_event(text, text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.process_livekit_webhook_event(text, text, text, text, jsonb)
  to service_role;

-- 8. Operator-triggered LiveKit room-state & grace-window reconciliation RPC.
create or replace function public.reconcile_livekit_room_state(
  p_stream_id uuid,
  p_room_exists boolean default false,
  p_active_identities text[] default '{}',
  p_recording_active boolean default false,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_stream public.streams%rowtype;
  v_now timestamptz := now();
  v_active_ids text[] := coalesce(p_active_identities, '{}');
  v_expired_count integer := 0;
  v_grace_count integer := 0;
  v_connected_count integer := 0;
  v_next_room_status text;
  v_participant_count integer := coalesce(array_length(v_active_ids, 1), 0);
  v_severity text := 'info';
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
  where id = p_stream_id
  for update;

  if not found then
    raise exception 'Broadcast not found'
      using errcode = 'P0002';
  end if;

  if not private.has_permission('manage_streams', v_stream.branch_id)
     and not private.has_permission('approve_stream_stage', v_stream.branch_id) then
    raise exception 'Insufficient permission to reconcile LiveKit room state for this broadcast.'
      using errcode = '42501';
  end if;

  -- Expire any stage invitations past expires_at or past reconnect grace window.
  update public.stream_join_requests
  set status = 'expired',
      connection_state = 'offline',
      reconnect_grace_until = null,
      stage_left_at = case when status = 'on_stage' then coalesce(stage_left_at, v_now) else stage_left_at end,
      updated_at = v_now
  where stream_id = p_stream_id
    and status in ('approved', 'on_stage')
    and (
      v_stream.status <> 'live'
      or not coalesce(v_stream.stage_enabled, false)
      or expires_at is null
      or expires_at <= v_now
      or (
        connection_state = 'grace_disconnected'
        and reconnect_grace_until is not null
        and reconnect_grace_until <= v_now
      )
      or (
        not p_room_exists
        and status = 'on_stage'
        and coalesce(reconnect_grace_until, v_now - interval '1 second') <= v_now
        and last_connected_at is not null
        and last_connected_at < v_now - interval '90 seconds'
      )
    );
  get diagnostics v_expired_count = row_count;

  -- Mark active LiveKit participants as connected.
  if p_room_exists and v_participant_count > 0 then
    update public.stream_join_requests
    set connection_state = 'connected',
        disconnected_at = null,
        reconnect_grace_until = null,
        last_connected_at = v_now,
        updated_at = v_now
    where stream_id = p_stream_id
      and status in ('approved', 'on_stage')
      and profile_id::text = any(v_active_ids);
    get diagnostics v_connected_count = row_count;
  end if;

  -- Any remaining on_stage speakers missing from active identities enter a 90s grace window.
  if v_stream.status = 'live' and coalesce(v_stream.stage_enabled, false) then
    update public.stream_join_requests
    set connection_state = 'grace_disconnected',
        disconnected_at = coalesce(disconnected_at, v_now),
        reconnect_grace_until = coalesce(reconnect_grace_until, v_now + interval '90 seconds'),
        updated_at = v_now
    where stream_id = p_stream_id
      and status = 'on_stage'
      and connection_state = 'connected'
      and not (profile_id::text = any(v_active_ids));
    get diagnostics v_grace_count = row_count;
  end if;

  if v_stream.status <> 'live' then
    v_next_room_status := case
      when coalesce(nullif(pg_catalog.btrim(v_stream.livekit_room_name), ''), '') <> '' then 'ended'
      else 'idle'
    end;
    v_participant_count := 0;
  elsif p_room_exists then
    v_next_room_status := 'active';
  elsif v_stream.livekit_room_status = 'active' then
    v_next_room_status := 'reconciled_error';
    v_severity := 'warning';
  else
    v_next_room_status := v_stream.livekit_room_status;
  end if;

  update public.streams
  set livekit_room_status = v_next_room_status,
      livekit_active_participants = v_participant_count,
      livekit_last_synced_at = v_now,
      peak_concurrent_viewers = greatest(peak_concurrent_viewers, view_count, v_participant_count),
      recording_status = case
        when p_recording_active then 'recording'
        when recording_status = 'recording' and not p_recording_active then 'processing'
        else recording_status
      end,
      updated_at = v_now
  where id = p_stream_id;

  insert into public.stream_operational_events (
    stream_id,
    branch_id,
    source,
    severity,
    event_type,
    message,
    actor_profile_id,
    details
  )
  values (
    p_stream_id,
    v_stream.branch_id,
    'livekit_sync',
    v_severity,
    'livekit.room.reconciled',
    coalesce(
      nullif(pg_catalog.btrim(p_note), ''),
      'Synchronized Supabase stage state with LiveKit room (' || v_next_room_status || ').'
    ),
    v_profile_id,
    pg_catalog.jsonb_build_object(
      'room_exists', p_room_exists,
      'active_participants', v_participant_count,
      'connected_requests', v_connected_count,
      'grace_disconnected', v_grace_count,
      'expired_requests', v_expired_count,
      'room_status', v_next_room_status
    )
  );

  return pg_catalog.jsonb_build_object(
    'stream_id', p_stream_id,
    'room_status', v_next_room_status,
    'active_participants', v_participant_count,
    'connected_requests', v_connected_count,
    'grace_disconnected', v_grace_count,
    'expired_requests', v_expired_count,
    'synced_at', v_now
  );
end;
$$;

revoke all on function public.reconcile_livekit_room_state(uuid, boolean, text[], boolean, text)
  from public, anon, service_role;
grant execute on function public.reconcile_livekit_room_state(uuid, boolean, text[], boolean, text)
  to authenticated;

-- 9. Self-reported client WebRTC connection & disconnect telemetry (bounded, safe).
create or replace function public.report_stream_participant_connection(
  p_stream_id uuid,
  p_state text,
  p_reason text default null,
  p_severity text default 'info'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_stream public.streams%rowtype;
  v_state text := lower(pg_catalog.btrim(coalesce(p_state, 'connected')));
  v_severity text := lower(pg_catalog.btrim(coalesce(p_severity, 'info')));
  v_reason text := nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_reason, '')), 280), '');
  v_now timestamptz := now();
  v_next_conn_state text;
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

  if v_state not in ('connected', 'reconnecting', 'dropped', 'offline') then
    raise exception 'Unsupported connection telemetry state: %', v_state
      using errcode = '22023';
  end if;

  if v_severity not in ('info', 'warning', 'error') then
    v_severity := 'info';
  end if;

  select * into v_stream
  from public.streams
  where id = p_stream_id;

  if not found then
    raise exception 'Broadcast not found'
      using errcode = 'P0002';
  end if;

  if not private.can_participate_in_stream(v_stream, v_profile_id) then
    raise exception 'Insufficient permission to report stage connection state.'
      using errcode = '42501';
  end if;

  v_next_conn_state := case
    when v_state = 'dropped' then 'grace_disconnected'
    else v_state
  end;

  update public.stream_join_requests
  set connection_state = v_next_conn_state,
      disconnected_at = case
        when v_state in ('dropped', 'offline') then coalesce(disconnected_at, v_now)
        when v_state = 'connected' then null
        else disconnected_at
      end,
      reconnect_grace_until = case
        when v_state = 'dropped' and v_stream.status = 'live' and expires_at > v_now
          then coalesce(reconnect_grace_until, v_now + interval '90 seconds')
        when v_state = 'connected' then null
        else reconnect_grace_until
      end,
      last_connected_at = case
        when v_state = 'connected' then v_now
        else last_connected_at
      end,
      updated_at = v_now
  where stream_id = p_stream_id
    and profile_id = v_profile_id
    and status in ('approved', 'on_stage');

  insert into public.stream_operational_events (
    stream_id,
    branch_id,
    source,
    severity,
    event_type,
    message,
    actor_profile_id,
    details
  )
  values (
    p_stream_id,
    v_stream.branch_id,
    'client_rtc',
    case when v_state in ('reconnecting', 'dropped') and v_severity = 'info' then 'warning' else v_severity end,
    'client.rtc.' || v_state,
    coalesce(v_reason, 'Stage participant connection state updated to ' || v_state || '.'),
    v_profile_id,
    pg_catalog.jsonb_build_object('connection_state', v_next_conn_state)
  );

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'stream_id', p_stream_id,
    'connection_state', v_next_conn_state,
    'reported_at', v_now
  );
end;
$$;

revoke all on function public.report_stream_participant_connection(uuid, text, text, text)
  from public, anon, service_role;
grant execute on function public.report_stream_participant_connection(uuid, text, text, text)
  to authenticated;

-- 10. Recording & Broadcast History management RPCs.
create or replace function public.list_stream_recordings(
  p_stream_id uuid default null
)
returns setof public.stream_recordings
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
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

  return query
  select r.*
  from public.stream_recordings as r
  join public.streams as s on s.id = r.stream_id
  where (p_stream_id is null or r.stream_id = p_stream_id)
    and (
      private.has_permission('manage_streams', s.branch_id)
      or private.has_permission('approve_stream_stage', s.branch_id)
      or (
        r.is_published = true
        and r.status in ('ready', 'archived')
        and s.status in ('ended', 'archived', 'live')
        and private.can_participate_in_stream(s, v_profile_id)
      )
    )
  order by r.started_at desc, r.created_at desc;
end;
$$;

revoke all on function public.list_stream_recordings(uuid)
  from public, anon, service_role;
grant execute on function public.list_stream_recordings(uuid)
  to authenticated;

create or replace function public.save_stream_recording(
  p_recording_id uuid default null,
  p_stream_id uuid default null,
  p_recording_title text default '',
  p_provider text default 'manual_url',
  p_playback_url text default null,
  p_status text default 'ready',
  p_duration_seconds integer default null,
  p_file_size_bytes bigint default null,
  p_is_published boolean default false,
  p_external_egress_id text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns public.stream_recordings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_existing public.stream_recordings%rowtype;
  v_stream public.streams%rowtype;
  v_title text := pg_catalog.btrim(coalesce(p_recording_title, ''));
  v_provider text := lower(pg_catalog.btrim(coalesce(p_provider, 'manual_url')));
  v_status text := lower(pg_catalog.btrim(coalesce(p_status, 'ready')));
  v_url text := nullif(pg_catalog.btrim(coalesce(p_playback_url, '')), '');
  v_egress_id text := nullif(pg_catalog.btrim(coalesce(p_external_egress_id, '')), '');
  v_saved public.stream_recordings%rowtype;
  v_now timestamptz := now();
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
    raise exception 'Recording title is required'
      using errcode = '22023';
  end if;

  if v_provider not in ('livekit_egress', 'youtube_dvr', 'obs_local', 'manual_url') then
    raise exception 'Unsupported recording provider: %', v_provider
      using errcode = '22023';
  end if;

  if v_status not in ('recording', 'processing', 'ready', 'failed', 'archived') then
    raise exception 'Unsupported recording status: %', v_status
      using errcode = '22023';
  end if;

  if v_url is not null and v_url !~* '^https?://' then
    raise exception 'Recording playback URL must begin with https:// or http://'
      using errcode = '22023';
  end if;

  if p_duration_seconds is not null and p_duration_seconds < 0 then
    raise exception 'Recording duration cannot be negative'
      using errcode = '22023';
  end if;

  if p_file_size_bytes is not null and p_file_size_bytes < 0 then
    raise exception 'Recording file size cannot be negative'
      using errcode = '22023';
  end if;

  if p_recording_id is not null then
    select * into v_existing
    from public.stream_recordings
    where id = p_recording_id
    for update;

    if not found then
      raise exception 'Broadcast recording not found'
        using errcode = 'P0002';
    end if;

    select * into v_stream
    from public.streams
    where id = coalesce(p_stream_id, v_existing.stream_id)
    for update;
  else
    if p_stream_id is null then
      raise exception 'A broadcast stream_id is required to create a recording'
        using errcode = '22023';
    end if;

    select * into v_stream
    from public.streams
    where id = p_stream_id
    for update;
  end if;

  if not found then
    raise exception 'Broadcast not found'
      using errcode = '23503';
  end if;

  if not private.has_permission('manage_streams', v_stream.branch_id) then
    raise exception 'Insufficient permission to manage recordings for this broadcast.'
      using errcode = '42501';
  end if;

  if p_recording_id is not null then
    update public.stream_recordings
    set recording_title = v_title,
        provider = v_provider,
        playback_url = v_url,
        status = v_status,
        duration_seconds = coalesce(p_duration_seconds, duration_seconds),
        file_size_bytes = coalesce(p_file_size_bytes, file_size_bytes),
        ended_at = case
          when v_status in ('ready', 'failed', 'archived') and ended_at is null then v_now
          else ended_at
        end,
        is_published = coalesce(p_is_published, false),
        external_egress_id = coalesce(v_egress_id, external_egress_id),
        metadata = coalesce(p_metadata, metadata, '{}'::jsonb),
        updated_at = v_now
    where id = p_recording_id
    returning * into v_saved;
  else
    insert into public.stream_recordings (
      stream_id,
      recording_title,
      provider,
      external_egress_id,
      playback_url,
      status,
      duration_seconds,
      file_size_bytes,
      started_at,
      ended_at,
      is_published,
      metadata,
      created_by_profile_id
    )
    values (
      v_stream.id,
      v_title,
      v_provider,
      v_egress_id,
      v_url,
      v_status,
      p_duration_seconds,
      p_file_size_bytes,
      coalesce(v_stream.started_at, v_now),
      case when v_status in ('ready', 'failed', 'archived') then v_now else null end,
      coalesce(p_is_published, false),
      coalesce(p_metadata, '{}'::jsonb),
      v_profile_id
    )
    returning * into v_saved;
  end if;

  update public.streams
  set recording_status = case
        when v_status in ('ready', 'archived') then 'ready'
        when v_status = 'recording' then 'recording'
        when v_status = 'processing' then 'processing'
        else 'failed'
      end,
      updated_at = v_now
  where id = v_stream.id;

  return v_saved;
end;
$$;

revoke all on function public.save_stream_recording(uuid, uuid, text, text, text, text, integer, bigint, boolean, text, jsonb)
  from public, anon, service_role;
grant execute on function public.save_stream_recording(uuid, uuid, text, text, text, text, integer, bigint, boolean, text, jsonb)
  to authenticated;

create or replace function public.delete_stream_recording(
  p_recording_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.stream_recordings%rowtype;
  v_stream public.streams%rowtype;
begin
  if (select auth.uid()) is null or private.current_profile_id() is null then
    raise exception 'Active authentication required'
      using errcode = '42501';
  end if;

  select * into v_existing
  from public.stream_recordings
  where id = p_recording_id
  for update;

  if not found then
    raise exception 'Broadcast recording not found'
      using errcode = 'P0002';
  end if;

  select * into v_stream
  from public.streams
  where id = v_existing.stream_id;

  if not private.has_permission('manage_streams', v_stream.branch_id) then
    raise exception 'Insufficient permission to delete broadcast recordings.'
      using errcode = '42501';
  end if;

  delete from public.stream_recordings where id = p_recording_id;
  return true;
end;
$$;

revoke all on function public.delete_stream_recording(uuid)
  from public, anon, service_role;
grant execute on function public.delete_stream_recording(uuid)
  to authenticated;

-- 11. Operator operational logs and analytics summary RPCs.
create or replace function public.list_stream_operational_events(
  p_stream_id uuid default null,
  p_limit integer default 50
)
returns setof public.stream_operational_events
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_limit integer := greatest(1, least(200, coalesce(p_limit, 50)));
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

  return query
  select e.*
  from public.stream_operational_events as e
  where (p_stream_id is null or e.stream_id = p_stream_id)
    and (
      private.has_permission('manage_streams', e.branch_id)
      or private.has_permission('approve_stream_stage', e.branch_id)
      or private.has_permission('manage_stream_destinations', e.branch_id)
    )
  order by e.created_at desc
  limit v_limit;
end;
$$;

revoke all on function public.list_stream_operational_events(uuid, integer)
  from public, anon, service_role;
grant execute on function public.list_stream_operational_events(uuid, integer)
  to authenticated;

create or replace function public.get_stream_operational_summary(
  p_stream_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_rows jsonb;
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

  select coalesce(pg_catalog.jsonb_agg(summary_row order by scheduled_start desc), '[]'::jsonb)
  into v_rows
  from (
    select
      s.scheduled_start,
      pg_catalog.jsonb_build_object(
        'stream_id', s.id,
        'title', s.title,
        'status', s.status,
        'view_count', coalesce(s.view_count, 0),
        'peak_concurrent_viewers', greatest(coalesce(s.peak_concurrent_viewers, 0), coalesce(s.view_count, 0)),
        'chat_messages_count', (
          select count(*)::integer
          from public.stream_chat_messages as m
          where m.stream_id = s.id and coalesce(m.status, 'visible') = 'visible'
        ),
        'prayer_requests_count', (
          select count(*)::integer
          from public.stream_prayer_requests as pr
          where pr.stream_id = s.id
        ),
        'stage_participants_count', (
          select count(*)::integer
          from public.stream_join_requests as jr
          where jr.stream_id = s.id and jr.stage_joined_at is not null
        ),
        'active_stage_speakers_count', (
          select count(*)::integer
          from public.stream_join_requests as jr
          where jr.stream_id = s.id and jr.status = 'on_stage'
        ),
        'recordings_count', (
          select count(*)::integer
          from public.stream_recordings as rec
          where rec.stream_id = s.id
        ),
        'published_recordings_count', (
          select count(*)::integer
          from public.stream_recordings as rec
          where rec.stream_id = s.id and rec.is_published = true
        ),
        'warning_events_count', (
          select count(*)::integer
          from public.stream_operational_events as ev
          where ev.stream_id = s.id and ev.severity = 'warning'
        ),
        'error_events_count', (
          select count(*)::integer
          from public.stream_operational_events as ev
          where ev.stream_id = s.id and ev.severity = 'error'
        ),
        'duration_seconds', case
          when s.started_at is not null and s.ended_at is not null
            then greatest(0, floor(extract(epoch from (s.ended_at - s.started_at)))::integer)
          when s.started_at is not null and s.status = 'live'
            then greatest(0, floor(extract(epoch from (now() - s.started_at)))::integer)
          else null
        end,
        'livekit_room_status', s.livekit_room_status,
        'livekit_active_participants', coalesce(s.livekit_active_participants, 0),
        'recording_status', s.recording_status,
        'last_error', s.last_error,
        'livekit_last_webhook_at', s.livekit_last_webhook_at,
        'livekit_last_synced_at', s.livekit_last_synced_at
      ) as summary_row
    from public.streams as s
    where (p_stream_id is null or s.id = p_stream_id)
      and (
        private.has_permission('manage_streams', s.branch_id)
        or private.has_permission('approve_stream_stage', s.branch_id)
        or private.has_permission('manage_stream_destinations', s.branch_id)
      )
  ) as sub;

  return v_rows;
end;
$$;

revoke all on function public.get_stream_operational_summary(uuid)
  from public, anon, service_role;
grant execute on function public.get_stream_operational_summary(uuid)
  to authenticated;

create or replace function public.authorize_livekit_room_sync(
  p_stream_id uuid
)
returns jsonb
language plpgsql
stable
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

  if not private.has_permission('manage_streams', v_stream.branch_id)
     and not private.has_permission('approve_stream_stage', v_stream.branch_id) then
    raise exception 'Insufficient permission to synchronize LiveKit room state.'
      using errcode = '42501';
  end if;

  v_room_name := coalesce(
    nullif(pg_catalog.btrim(v_stream.livekit_room_name), ''),
    'stream-' || pg_catalog.replace(v_stream.id::text, '-', '')
  );

  return pg_catalog.jsonb_build_object(
    'stream_id', v_stream.id,
    'room_name', v_room_name,
    'status', v_stream.status,
    'stage_enabled', coalesce(v_stream.stage_enabled, false)
  );
end;
$$;

revoke all on function public.authorize_livekit_room_sync(uuid)
  from public, anon, service_role;
grant execute on function public.authorize_livekit_room_sync(uuid)
  to authenticated;

-- 12. Normalize stream_join_requests connection telemetry on terminal/enter transitions
--     and expose connection columns in list_stream_join_requests(uuid).
create or replace function private.normalize_stream_join_request_connection_state()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status in ('rejected', 'removed', 'expired', 'cancelled') then
    new.connection_state := 'offline';
    new.reconnect_grace_until := null;
    if old.status = 'on_stage' and new.stage_left_at is null then
      new.stage_left_at := pg_catalog.now();
    end if;
  elsif new.status = 'on_stage'
        and old.status = 'approved'
        and coalesce(new.connection_state, 'offline') = 'offline' then
    new.connection_state := 'connected';
    new.disconnected_at := null;
    new.reconnect_grace_until := null;
    new.last_connected_at := coalesce(new.last_connected_at, pg_catalog.now());
  end if;

  return new;
end;
$$;

revoke all on function private.normalize_stream_join_request_connection_state()
  from public, anon, authenticated, service_role;

drop trigger if exists trg_stream_join_requests_normalize_connection on public.stream_join_requests;
create trigger trg_stream_join_requests_normalize_connection
  before update on public.stream_join_requests
  for each row
  execute function private.normalize_stream_join_request_connection_state();

drop function if exists public.list_stream_join_requests(uuid);

create or replace function public.list_stream_join_requests(
  p_stream_id uuid
)
returns table (
  id uuid,
  stream_id uuid,
  profile_id uuid,
  request_type text,
  note text,
  status text,
  reviewed_by_profile_id uuid,
  reviewed_at timestamptz,
  expires_at timestamptz,
  stage_joined_at timestamptz,
  stage_left_at timestamptz,
  connection_state text,
  disconnected_at timestamptz,
  reconnect_grace_until timestamptz,
  last_connected_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz,
  member_first_name text,
  member_last_name text,
  member_avatar_url text,
  reviewer_first_name text,
  reviewer_last_name text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_stream public.streams%rowtype;
  v_is_moderator boolean;
  v_can_participate boolean;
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
  where public.streams.id = p_stream_id;

  if not found then
    raise exception 'Broadcast not found'
      using errcode = 'P0002';
  end if;

  v_is_moderator := (
    private.has_permission('approve_stream_stage', v_stream.branch_id)
    or private.has_permission('manage_streams', v_stream.branch_id)
  );
  v_can_participate := private.can_participate_in_stream(v_stream, v_profile_id);

  if not v_is_moderator and not v_can_participate then
    raise exception 'Insufficient permission to view stage requests for this broadcast'
      using errcode = '42501';
  end if;

  return query
  select
    j.id,
    j.stream_id,
    j.profile_id,
    j.request_type,
    j.note,
    case
      when j.status = 'approved' and j.expires_at is not null and j.expires_at <= now() then 'expired'
      else j.status
    end as status,
    j.reviewed_by_profile_id,
    j.reviewed_at,
    j.expires_at,
    j.stage_joined_at,
    j.stage_left_at,
    case
      when j.status in ('rejected', 'removed', 'expired', 'cancelled') then 'offline'
      when j.status = 'approved' and j.expires_at is not null and j.expires_at <= now() then 'offline'
      else j.connection_state
    end as connection_state,
    j.disconnected_at,
    case
      when j.status in ('rejected', 'removed', 'expired', 'cancelled') then null
      when j.status = 'approved' and j.expires_at is not null and j.expires_at <= now() then null
      else j.reconnect_grace_until
    end as reconnect_grace_until,
    j.last_connected_at,
    j.created_at,
    j.updated_at,
    m.first_name as member_first_name,
    m.last_name as member_last_name,
    m.avatar_url as member_avatar_url,
    rev.first_name as reviewer_first_name,
    rev.last_name as reviewer_last_name
  from public.stream_join_requests j
  join public.profiles m on m.id = j.profile_id
  left join public.profiles rev on rev.id = j.reviewed_by_profile_id
  where j.stream_id = p_stream_id
    and (
      j.profile_id = v_profile_id
      or v_is_moderator
      or (
        j.status = 'on_stage'
        and v_stream.status = 'live'
        and v_stream.visibility <> 'private'
        and v_can_participate
      )
    )
  order by j.created_at desc;
end;
$$;

revoke all on function public.list_stream_join_requests(uuid)
  from public, anon, service_role;
grant execute on function public.list_stream_join_requests(uuid)
  to authenticated;

commit;
