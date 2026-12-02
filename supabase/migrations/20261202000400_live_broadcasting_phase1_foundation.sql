-- Phase 1 / Task 2: LiveKit Hybrid Broadcasting Database Foundation
-- Extends existing streams, private.stream_credentials, permissions, and public.audit_logs
-- without duplicating streams, stream_chat_messages, or Events & Programs recurrence.

begin;

-- 1. Extend public.streams with optional Event linkage, LiveKit room identity, and stage toggle.
alter table public.streams
  add column if not exists event_id uuid references public.events(id) on delete set null,
  add column if not exists event_occurrence_date date,
  add column if not exists livekit_room_name text,
  add column if not exists stage_enabled boolean not null default false;

do $stream_phase1_constraints$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.streams'::regclass
      and conname = 'streams_livekit_room_name_nonblank'
  ) then
    alter table public.streams
      add constraint streams_livekit_room_name_nonblank
      check (livekit_room_name is null or length(pg_catalog.btrim(livekit_room_name)) > 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.streams'::regclass
      and conname = 'streams_event_occurrence_requires_event'
  ) then
    alter table public.streams
      add constraint streams_event_occurrence_requires_event
      check (event_occurrence_date is null or event_id is not null);
  end if;
end;
$stream_phase1_constraints$;

create unique index if not exists ux_streams_livekit_room_name
  on public.streams (livekit_room_name)
  where livekit_room_name is not null;

create index if not exists ix_streams_event_id
  on public.streams (event_id)
  where event_id is not null;

-- Enforce event branch parity and occurrence schedule validity without duplicating recurrence logic.
create or replace function private.validate_stream_event_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event public.events%rowtype;
begin
  if new.event_id is null then
    if new.event_occurrence_date is not null then
      raise exception 'An event occurrence date requires a linked event.'
        using errcode = '22023';
    end if;
    return new;
  end if;

  select *
  into v_event
  from public.events
  where id = new.event_id
  for key share;

  if not found then
    raise exception 'Linked church event was not found.'
      using errcode = '23503';
  end if;

  if v_event.branch_id is distinct from new.branch_id then
    raise exception 'Linked event must belong to the same branch scope as the broadcast.'
      using errcode = '22023';
  end if;

  if (tg_op = 'INSERT' or old.event_id is distinct from new.event_id)
     and v_event.status = 'cancelled' then
    raise exception 'Cannot link a broadcast to a cancelled church event.'
      using errcode = '22023';
  end if;

  if new.event_occurrence_date is not null
     and new.event_occurrence_date < ((v_event.start_time at time zone 'UTC')::date - 1) then
    raise exception 'Event occurrence date cannot precede the linked event start schedule.'
      using errcode = '22023';
  end if;

  return new;
end;
$$;

revoke all on function private.validate_stream_event_link() from public, anon, authenticated, service_role;

drop trigger if exists trg_streams_validate_event_link on public.streams;
create trigger trg_streams_validate_event_link
  before insert or update of event_id, event_occurrence_date, branch_id
  on public.streams
  for each row
  execute function private.validate_stream_event_link();

-- 2. Harden private.stream_credentials as reference/metadata-only (never plaintext secrets).
alter table private.stream_credentials
  add column if not exists credential_backend text not null default 'edge_secret',
  add column if not exists masked_hint text,
  add column if not exists rotated_from_credential_id uuid references private.stream_credentials(id) on delete set null;

do $stream_credentials_constraints$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'private.stream_credentials'::regclass
      and conname = 'stream_credentials_backend_check'
  ) then
    alter table private.stream_credentials
      add constraint stream_credentials_backend_check
      check (credential_backend in ('edge_secret', 'vault', 'livekit_ingress'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'private.stream_credentials'::regclass
      and conname = 'stream_credentials_provider_nonblank'
  ) then
    alter table private.stream_credentials
      add constraint stream_credentials_provider_nonblank
      check (length(pg_catalog.btrim(provider)) > 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'private.stream_credentials'::regclass
      and conname = 'stream_credentials_secret_reference_nonblank'
  ) then
    alter table private.stream_credentials
      add constraint stream_credentials_secret_reference_nonblank
      check (length(pg_catalog.btrim(secret_reference)) > 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'private.stream_credentials'::regclass
      and conname = 'stream_credentials_masked_hint_length'
  ) then
    alter table private.stream_credentials
      add constraint stream_credentials_masked_hint_length
      check (masked_hint is null or length(masked_hint) <= 32);
  end if;
end;
$stream_credentials_constraints$;

create unique index if not exists ux_private_stream_credentials_active_provider
  on private.stream_credentials (stream_id, provider)
  where status = 'active';

comment on table private.stream_credentials is
  'Server-only credential references (Edge Function secret key, Vault secret ID, or LiveKit Ingress ID) and masked hints. Never store or return plaintext stream keys.';

revoke all on table private.stream_credentials from public, anon, authenticated;

-- 3. Protected Broadcast Destinations metadata table (independent per channel).
create table if not exists public.stream_destinations (
  id uuid primary key default gen_random_uuid(),
  stream_id uuid not null references public.streams(id) on delete cascade,
  provider text not null check (provider in ('cms_livekit', 'youtube', 'obs_rtmp', 'obs_whip', 'custom_rtmp')),
  destination_name text not null check (length(pg_catalog.btrim(destination_name)) > 0),
  playback_url text check (playback_url is null or playback_url ~* '^https?://'),
  ingest_endpoint text check (ingest_endpoint is null or ingest_endpoint ~* '^(https?|rtmps?)://'),
  external_stream_id text,
  credential_id uuid references private.stream_credentials(id) on delete set null,
  masked_key_hint text check (masked_key_hint is null or length(masked_key_hint) <= 32),
  status text not null default 'idle' check (status in ('idle', 'ready', 'live', 'error', 'stopped')),
  is_primary boolean not null default false,
  last_error text,
  started_at timestamptz,
  ended_at timestamptz,
  created_by_profile_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint stream_destinations_time_order check (
    ended_at is null or started_at is null or ended_at >= started_at
  )
);

create index if not exists ix_stream_destinations_stream_status
  on public.stream_destinations (stream_id, status);

create unique index if not exists ux_stream_destinations_stream_provider_name
  on public.stream_destinations (stream_id, provider, lower(pg_catalog.btrim(destination_name)));

create unique index if not exists ux_stream_destinations_one_primary
  on public.stream_destinations (stream_id)
  where is_primary;

revoke all on table public.stream_destinations from public, anon, authenticated;
grant select on table public.stream_destinations to authenticated;

alter table public.stream_destinations enable row level security;

drop policy if exists stream_destinations_manager_read on public.stream_destinations;
create policy stream_destinations_manager_read
  on public.stream_destinations
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.streams as s
      where s.id = stream_destinations.stream_id
        and (
          private.has_permission('manage_stream_destinations', s.branch_id)
          or private.has_permission('manage_streams', s.branch_id)
        )
    )
  );

-- 4. Raise-Hand stage access request table and lifecycle guards.
create table if not exists public.stream_join_requests (
  id uuid primary key default gen_random_uuid(),
  stream_id uuid not null references public.streams(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  request_type text not null default 'audio' check (request_type in ('audio', 'audio_video')),
  note text check (note is null or length(note) <= 500),
  status text not null default 'pending' check (
    status in ('pending', 'approved', 'rejected', 'cancelled', 'on_stage', 'removed', 'expired')
  ),
  reviewed_by_profile_id uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  expires_at timestamptz,
  stage_joined_at timestamptz,
  stage_left_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint stream_join_requests_approval_metadata check (
    status not in ('approved', 'on_stage')
    or (
      reviewed_by_profile_id is not null
      and reviewed_at is not null
      and expires_at is not null
    )
  ),
  constraint stream_join_requests_review_metadata check (
    status not in ('rejected', 'removed')
    or (
      reviewed_by_profile_id is not null
      and reviewed_at is not null
    )
  ),
  constraint stream_join_requests_expiry_order check (
    expires_at is null or reviewed_at is null or expires_at > reviewed_at
  )
);

-- Only one active request ('pending', 'approved', 'on_stage') per member per stream.
create unique index if not exists ux_stream_join_requests_active_member
  on public.stream_join_requests (stream_id, profile_id)
  where status in ('pending', 'approved', 'on_stage');

create index if not exists ix_stream_join_requests_stream_status
  on public.stream_join_requests (stream_id, status, created_at desc);

create index if not exists ix_stream_join_requests_profile
  on public.stream_join_requests (profile_id, created_at desc);

create or replace function private.validate_stream_join_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stream public.streams%rowtype;
begin
  select *
  into v_stream
  from public.streams
  where id = new.stream_id
  for key share;

  if not found then
    raise exception 'Broadcast not found for stage request.'
      using errcode = '23503';
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'pending' then
      raise exception 'New stage participation requests must start in pending status.'
        using errcode = '22023';
    end if;
    if v_stream.status <> 'live' or not coalesce(v_stream.stage_enabled, false) then
      raise exception 'Interactive stage requests are only accepted while the broadcast is live with stage enabled.'
        using errcode = '42501';
    end if;
    return new;
  end if;

  -- Prevent reusing terminal request rows; members submit a fresh request row instead.
  if old.status in ('rejected', 'cancelled', 'removed', 'expired')
     and new.status is distinct from old.status then
    raise exception 'Terminal stage request cannot transition to %.', new.status
      using errcode = '22023';
  end if;

  if new.status = 'approved' and old.status is distinct from 'approved' then
    if old.status <> 'pending' then
      raise exception 'Only pending stage requests can be approved.'
        using errcode = '22023';
    end if;
    if v_stream.status <> 'live' or not coalesce(v_stream.stage_enabled, false) then
      raise exception 'Stage requests can only be approved while the broadcast is live with stage enabled.'
        using errcode = '42501';
    end if;
    if new.expires_at is not null and new.expires_at <= now() then
      raise exception 'Stage approval expiration must be in the future.'
        using errcode = '22023';
    end if;
  end if;

  if new.status = 'on_stage' and old.status is distinct from 'on_stage' then
    if old.status <> 'approved' then
      raise exception 'A participant must be approved before joining the stage.'
        using errcode = '42501';
    end if;
    if v_stream.status <> 'live' or not coalesce(v_stream.stage_enabled, false) then
      raise exception 'Participants can only join the stage while the broadcast is live.'
        using errcode = '42501';
    end if;
    if new.expires_at is null or new.expires_at <= now() then
      raise exception 'Stage approval has expired.'
        using errcode = '42501';
    end if;
    if new.stage_joined_at is null then
      new.stage_joined_at := now();
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.validate_stream_join_request() from public, anon, authenticated, service_role;

drop trigger if exists trg_stream_join_requests_lifecycle on public.stream_join_requests;
create trigger trg_stream_join_requests_lifecycle
  before insert or update
  on public.stream_join_requests
  for each row
  execute function private.validate_stream_join_request();

revoke all on table public.stream_join_requests from public, anon, authenticated;
grant select on table public.stream_join_requests to authenticated;

alter table public.stream_join_requests enable row level security;

drop policy if exists stream_join_requests_scoped_read on public.stream_join_requests;
create policy stream_join_requests_scoped_read
  on public.stream_join_requests
  for select
  to authenticated
  using (
    private.current_profile_id() is not null
    and (
      profile_id = private.current_profile_id()
      or exists (
        select 1
        from public.streams as s
        where s.id = stream_join_requests.stream_id
          and (
            private.has_permission('approve_stream_stage', s.branch_id)
            or private.has_permission('manage_streams', s.branch_id)
          )
      )
      or (
        status = 'on_stage'
        and exists (
          select 1
          from public.streams as s
          where s.id = stream_join_requests.stream_id
            and s.status = 'live'
            and s.visibility <> 'private'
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
  );

-- 5. Privacy-aware Prayer Requests table & explicit RLS boundaries.
create table if not exists public.stream_prayer_requests (
  id uuid primary key default gen_random_uuid(),
  stream_id uuid not null references public.streams(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  request_text text not null check (
    length(pg_catalog.btrim(request_text)) > 0 and length(request_text) <= 1500
  ),
  privacy_level text not null default 'private' check (privacy_level in ('private', 'shared')),
  status text not null default 'pending' check (status in ('pending', 'praying', 'answered', 'archived')),
  assigned_to_profile_id uuid references public.profiles(id) on delete set null,
  reviewed_by_profile_id uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ix_stream_prayer_requests_stream_created
  on public.stream_prayer_requests (stream_id, created_at desc);

create index if not exists ix_stream_prayer_requests_profile
  on public.stream_prayer_requests (profile_id, created_at desc);

revoke all on table public.stream_prayer_requests from public, anon, authenticated;
grant select on table public.stream_prayer_requests to authenticated;

alter table public.stream_prayer_requests enable row level security;

drop policy if exists stream_prayer_requests_scoped_read on public.stream_prayer_requests;
create policy stream_prayer_requests_scoped_read
  on public.stream_prayer_requests
  for select
  to authenticated
  using (
    private.current_profile_id() is not null
    and exists (
      select 1
      from public.streams as s
      where s.id = stream_prayer_requests.stream_id
        and (
          profile_id = private.current_profile_id()
          or (
            privacy_level = 'private'
            and (
              assigned_to_profile_id = private.current_profile_id()
              or private.has_permission('view_private_prayer_requests', s.branch_id)
            )
          )
          or (
            privacy_level = 'shared'
            and (
              assigned_to_profile_id = private.current_profile_id()
              or private.has_permission('view_private_prayer_requests', s.branch_id)
              or private.has_permission('manage_streams', s.branch_id)
              or (
                stream_prayer_requests.status <> 'archived'
                and s.visibility <> 'private'
                and s.status = any (array['live', 'ended', 'archived'])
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

-- 6. Granular RBAC permissions (least-privilege role assignments matching SCMS conventions).
insert into public.permissions (key, module, description) values
  ('approve_stream_stage', 'streaming', 'Approve, mute, or remove Raise-Hand speakers on the live broadcast stage'),
  ('manage_stream_destinations', 'streaming', 'Configure broadcast destinations and rotate protected stream credential references'),
  ('view_private_prayer_requests', 'streaming', 'View and steward private member prayer requests submitted during broadcasts')
on conflict (key) do nothing;

-- Infrastructure/destination credential management: super_admin and admin only by default.
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.key = 'manage_stream_destinations'
where r.name in ('super_admin', 'admin')
on conflict do nothing;

-- Live stage speaker moderation: super_admin, admin, and pastor.
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.key = 'approve_stream_stage'
where r.name in ('super_admin', 'admin', 'pastor')
on conflict do nothing;

-- Confidential pastoral prayer care: super_admin and pastor only (not technical admins by default).
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.key = 'view_private_prayer_requests'
where r.name in ('super_admin', 'pastor')
on conflict do nothing;

-- 7. Governance Audit Log integration (uses append-only public.audit_logs).
create or replace function private.audit_stream_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid;
  v_action text;
  v_entity_id uuid;
  v_branch_id uuid;
  v_details jsonb;
begin
  if tg_op = 'INSERT' then
    v_actor_id := coalesce(private.current_profile_id(), new.created_by_profile_id);
    v_action := 'stream.created';
    v_entity_id := new.id;
    v_branch_id := new.branch_id;
    v_details := pg_catalog.jsonb_build_object(
      'title', new.title,
      'status', new.status,
      'visibility', new.visibility,
      'broadcast_mode', new.broadcast_mode,
      'event_id', new.event_id,
      'stage_enabled', new.stage_enabled
    );
  elsif tg_op = 'UPDATE' then
    if old.status is distinct from new.status then
      v_action := 'stream.status_changed';
    elsif old.title is distinct from new.title
       or old.visibility is distinct from new.visibility
       or old.broadcast_mode is distinct from new.broadcast_mode
       or old.event_id is distinct from new.event_id
       or old.event_occurrence_date is distinct from new.event_occurrence_date
       or old.stage_enabled is distinct from new.stage_enabled
       or old.stream_url is distinct from new.stream_url
       or old.livekit_room_name is distinct from new.livekit_room_name then
      v_action := 'stream.updated';
    else
      -- Skip high-frequency view_count-only increments from cluttering governance logs.
      return null;
    end if;

    v_actor_id := coalesce(private.current_profile_id(), new.created_by_profile_id);
    v_entity_id := new.id;
    v_branch_id := new.branch_id;
    v_details := pg_catalog.jsonb_build_object(
      'title', new.title,
      'old_status', old.status,
      'new_status', new.status,
      'visibility', new.visibility,
      'broadcast_mode', new.broadcast_mode,
      'event_id', new.event_id,
      'stage_enabled', new.stage_enabled
    );
  else
    v_actor_id := coalesce(private.current_profile_id(), old.created_by_profile_id);
    v_action := 'stream.deleted';
    v_entity_id := old.id;
    v_branch_id := old.branch_id;
    v_details := pg_catalog.jsonb_build_object(
      'title', old.title,
      'status', old.status,
      'broadcast_mode', old.broadcast_mode
    );
  end if;

  insert into public.audit_logs (
    actor_profile_id, action, entity_type, entity_id, branch_id, details
  ) values (
    v_actor_id, v_action, 'stream', v_entity_id, v_branch_id, v_details
  );

  return null;
end;
$$;

revoke all on function private.audit_stream_changes() from public, anon, authenticated, service_role;

drop trigger if exists trg_audit_stream_changes on public.streams;
create trigger trg_audit_stream_changes
  after insert or update or delete
  on public.streams
  for each row
  execute function private.audit_stream_changes();

create or replace function private.audit_stream_destination_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stream public.streams%rowtype;
  v_stream_id uuid := coalesce(new.stream_id, old.stream_id);
  v_action text;
  v_actor_id uuid;
  v_details jsonb;
begin
  select * into v_stream from public.streams where id = v_stream_id;

  if tg_op = 'INSERT' then
    v_action := 'stream.destination.created';
    v_actor_id := coalesce(private.current_profile_id(), new.created_by_profile_id);
    v_details := pg_catalog.jsonb_build_object(
      'stream_id', new.stream_id,
      'provider', new.provider,
      'destination_name', new.destination_name,
      'status', new.status,
      'masked_key_hint', new.masked_key_hint
    );
  elsif tg_op = 'UPDATE' then
    v_action := case
      when old.status is distinct from new.status then 'stream.destination.status_changed'
      else 'stream.destination.updated'
    end;
    v_actor_id := coalesce(private.current_profile_id(), new.created_by_profile_id);
    v_details := pg_catalog.jsonb_build_object(
      'stream_id', new.stream_id,
      'provider', new.provider,
      'destination_name', new.destination_name,
      'old_status', old.status,
      'new_status', new.status,
      'masked_key_hint', new.masked_key_hint
    );
  else
    v_action := 'stream.destination.deleted';
    v_actor_id := coalesce(private.current_profile_id(), old.created_by_profile_id);
    v_details := pg_catalog.jsonb_build_object(
      'stream_id', old.stream_id,
      'provider', old.provider,
      'destination_name', old.destination_name
    );
  end if;

  insert into public.audit_logs (
    actor_profile_id, action, entity_type, entity_id, branch_id, details
  ) values (
    v_actor_id,
    v_action,
    'stream_destination',
    coalesce(new.id, old.id),
    v_stream.branch_id,
    v_details
  );

  return null;
end;
$$;

revoke all on function private.audit_stream_destination_changes() from public, anon, authenticated, service_role;

drop trigger if exists trg_audit_stream_destination_changes on public.stream_destinations;
create trigger trg_audit_stream_destination_changes
  after insert or update or delete
  on public.stream_destinations
  for each row
  execute function private.audit_stream_destination_changes();

create or replace function private.audit_stream_credential_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stream public.streams%rowtype;
  v_action text;
  v_actor_id uuid;
begin
  select * into v_stream from public.streams where id = new.stream_id;

  if tg_op = 'INSERT' then
    v_action := case
      when new.rotated_from_credential_id is not null then 'stream.credential.rotated'
      else 'stream.credential.created'
    end;
  elsif old.status is distinct from new.status and new.status = 'revoked' then
    v_action := 'stream.credential.revoked';
  else
    return null;
  end if;

  v_actor_id := coalesce(private.current_profile_id(), new.created_by_profile_id);

  -- Deliberately exclude secret_reference from details so audit logs only track metadata.
  insert into public.audit_logs (
    actor_profile_id, action, entity_type, entity_id, branch_id, details
  ) values (
    v_actor_id,
    v_action,
    'stream_credential',
    new.id,
    v_stream.branch_id,
    pg_catalog.jsonb_build_object(
      'stream_id', new.stream_id,
      'provider', new.provider,
      'credential_backend', new.credential_backend,
      'masked_hint', new.masked_hint,
      'status', new.status,
      'rotated_from_credential_id', new.rotated_from_credential_id
    )
  );

  return null;
end;
$$;

revoke all on function private.audit_stream_credential_changes() from public, anon, authenticated, service_role;

drop trigger if exists trg_audit_stream_credential_changes on private.stream_credentials;
create trigger trg_audit_stream_credential_changes
  after insert or update
  on private.stream_credentials
  for each row
  execute function private.audit_stream_credential_changes();

create or replace function private.audit_stream_join_request_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stream public.streams%rowtype;
  v_action text;
  v_actor_id uuid;
begin
  if tg_op = 'UPDATE' and old.status is not distinct from new.status then
    return null;
  end if;

  select * into v_stream from public.streams where id = new.stream_id;

  v_action := case
    when tg_op = 'INSERT' then 'stream.stage.requested'
    when new.status = 'approved' then 'stream.stage.approved'
    when new.status = 'rejected' then 'stream.stage.rejected'
    when new.status = 'on_stage' then 'stream.stage.joined'
    when new.status = 'removed' then 'stream.stage.removed'
    when new.status = 'cancelled' then 'stream.stage.cancelled'
    when new.status = 'expired' then 'stream.stage.expired'
    else 'stream.stage.updated'
  end;

  v_actor_id := coalesce(
    private.current_profile_id(),
    new.reviewed_by_profile_id,
    new.profile_id
  );

  insert into public.audit_logs (
    actor_profile_id, action, entity_type, entity_id, branch_id, details
  ) values (
    v_actor_id,
    v_action,
    'stream_join_request',
    new.id,
    v_stream.branch_id,
    pg_catalog.jsonb_build_object(
      'stream_id', new.stream_id,
      'target_profile_id', new.profile_id,
      'request_type', new.request_type,
      'old_status', case when tg_op = 'UPDATE' then old.status else null end,
      'new_status', new.status,
      'expires_at', new.expires_at
    )
  );

  return null;
end;
$$;

revoke all on function private.audit_stream_join_request_changes() from public, anon, authenticated, service_role;

drop trigger if exists trg_audit_stream_join_request_changes on public.stream_join_requests;
create trigger trg_audit_stream_join_request_changes
  after insert or update
  on public.stream_join_requests
  for each row
  execute function private.audit_stream_join_request_changes();

-- 8. Enable Supabase Realtime on the new interactive tables.
do $enable_phase1_streams_realtime$
declare
  v_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array array[
      'stream_destinations',
      'stream_join_requests',
      'stream_prayer_requests'
    ] loop
      if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = v_table
      ) then
        execute format('alter publication supabase_realtime add table public.%I', v_table);
      end if;
    end loop;
  end if;
end;
$enable_phase1_streams_realtime$;

commit;
