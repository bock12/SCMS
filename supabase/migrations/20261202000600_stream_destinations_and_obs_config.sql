-- Phase 1 / Task 4: Independent Broadcast Destinations, OBS RTMP/WHIP Config & Protected Credential References
-- Reuses private.stream_credentials, public.stream_destinations, manage_stream_destinations permission,
-- and public.audit_logs triggers introduced in Task 2 (20261202000400).

begin;

-- 1. Helper: validate & normalize server-side credential references (never accept plaintext stream keys).
create or replace function private.sanitize_stream_secret_reference(
  p_backend text,
  p_secret_reference text
)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_backend text := lower(pg_catalog.btrim(coalesce(p_backend, '')));
  v_ref text := pg_catalog.btrim(coalesce(p_secret_reference, ''));
  v_body text;
begin
  if v_backend not in ('edge_secret', 'vault', 'livekit_ingress') then
    raise exception 'Unsupported credential backend: %', coalesce(p_backend, '')
      using errcode = '22023';
  end if;

  if v_ref = '' or pg_catalog.length(v_ref) > 160 then
    raise exception 'Secret reference is required and must not exceed 160 characters.'
      using errcode = '22023';
  end if;

  if v_ref ~ '\s' then
    raise exception 'Secret reference must not contain whitespace.'
      using errcode = '22023';
  end if;

  -- Reject plaintext URLs or common secret key prefixes so raw credentials cannot be stored.
  if v_ref ~* '^(rtmps?://|https?://|sk_|sk-|aiza|ghp_|eyj)' then
    raise exception 'Store a server-side secret reference (such as edge_secret:YOUTUBE_STREAM_KEY_MAIN), not a raw stream key or URL.'
      using errcode = '22023';
  end if;

  if v_backend = 'edge_secret' then
    if v_ref !~ '^(edge_secret:)?[A-Za-z][A-Za-z0-9_]{2,79}$' then
      raise exception 'Edge Function secret references must match edge_secret:SECRET_NAME (uppercase letters, numbers, underscores).'
        using errcode = '22023';
    end if;
    v_body := upper(pg_catalog.regexp_replace(v_ref, '^edge_secret:', '', 'i'));
    return 'edge_secret:' || v_body;
  elsif v_backend = 'vault' then
    if v_ref !~ '^(vault:)?[A-Za-z0-9_.:-]{3,120}$' then
      raise exception 'Vault secret references must match vault:<secret-id-or-name>.'
        using errcode = '22023';
    end if;
    v_body := pg_catalog.regexp_replace(v_ref, '^vault:', '', 'i');
    return 'vault:' || v_body;
  else
    if v_ref !~ '^(livekit_ingress:)?[A-Za-z0-9_-]{3,120}$' then
      raise exception 'LiveKit ingress references must match livekit_ingress:<ingress-id>.'
        using errcode = '22023';
    end if;
    v_body := pg_catalog.regexp_replace(v_ref, '^livekit_ingress:', '', 'i');
    return 'livekit_ingress:' || v_body;
  end if;
end;
$$;

revoke all on function private.sanitize_stream_secret_reference(text, text) from public, anon, authenticated, service_role;

-- 2. Helper: sanitize masked key hints (non-sensitive display preview only).
create or replace function private.sanitize_masked_key_hint(
  p_masked_hint text
)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_hint text := nullif(pg_catalog.btrim(coalesce(p_masked_hint, '')), '');
begin
  if v_hint is null then
    return null;
  end if;

  if pg_catalog.length(v_hint) > 32 then
    raise exception 'Masked credential hint cannot exceed 32 characters.'
      using errcode = '22023';
  end if;

  if v_hint ~* '^(rtmps?://|https?://|sk_|sk-|aiza|ghp_|eyj)' then
    raise exception 'Masked hint must only be a short masked preview (e.g. ••••9f3a), never a raw secret or URL.'
      using errcode = '22023';
  end if;

  return v_hint;
end;
$$;

revoke all on function private.sanitize_masked_key_hint(text) from public, anon, authenticated, service_role;

-- 3. Read RPC: list independent destinations + safe credential metadata (NEVER returns secret_reference).
create or replace function public.list_stream_destinations(
  p_stream_id uuid
)
returns table (
  id uuid,
  stream_id uuid,
  provider text,
  destination_name text,
  playback_url text,
  ingest_endpoint text,
  external_stream_id text,
  credential_id uuid,
  masked_key_hint text,
  status text,
  is_primary boolean,
  last_error text,
  started_at timestamptz,
  ended_at timestamptz,
  created_by_profile_id uuid,
  created_at timestamptz,
  updated_at timestamptz,
  credential_backend text,
  credential_status text,
  rotated_from_credential_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_stream public.streams%rowtype;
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

  if not private.has_permission('manage_stream_destinations', v_stream.branch_id)
     and not private.has_permission('manage_streams', v_stream.branch_id) then
    raise exception 'Insufficient permission to view broadcast destinations in this scope'
      using errcode = '42501';
  end if;

  return query
  select
    d.id,
    d.stream_id,
    d.provider,
    d.destination_name,
    d.playback_url,
    d.ingest_endpoint,
    d.external_stream_id,
    d.credential_id,
    coalesce(d.masked_key_hint, c.masked_hint) as masked_key_hint,
    d.status,
    d.is_primary,
    d.last_error,
    d.started_at,
    d.ended_at,
    d.created_by_profile_id,
    d.created_at,
    d.updated_at,
    c.credential_backend,
    c.status as credential_status,
    c.rotated_from_credential_id
  from public.stream_destinations d
  left join private.stream_credentials c
    on c.id = d.credential_id
  where d.stream_id = p_stream_id
  order by d.is_primary desc, d.created_at asc;
end;
$$;

revoke all on function public.list_stream_destinations(uuid) from public, anon, service_role;
grant execute on function public.list_stream_destinations(uuid) to authenticated;

-- 4. Write RPC: create or edit an independent broadcast destination (including optional OBS RTMP/WHIP config & credential ref).
create or replace function public.save_stream_destination(
  p_destination_id uuid default null,
  p_stream_id uuid default null,
  p_provider text default 'youtube',
  p_destination_name text default '',
  p_playback_url text default null,
  p_ingest_endpoint text default null,
  p_external_stream_id text default null,
  p_is_primary boolean default false,
  p_status text default null,
  p_credential_backend text default 'edge_secret',
  p_secret_reference text default null,
  p_masked_key_hint text default null,
  p_public_metadata jsonb default '{}'::jsonb
)
returns public.stream_destinations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_existing public.stream_destinations%rowtype;
  v_stream public.streams%rowtype;
  v_target_stream_id uuid;
  v_provider text := lower(pg_catalog.btrim(coalesce(p_provider, '')));
  v_name text := pg_catalog.btrim(coalesce(p_destination_name, ''));
  v_playback_url text := nullif(pg_catalog.btrim(coalesce(p_playback_url, '')), '');
  v_ingest_endpoint text := nullif(pg_catalog.btrim(coalesce(p_ingest_endpoint, '')), '');
  v_external_stream_id text := nullif(pg_catalog.btrim(coalesce(p_external_stream_id, '')), '');
  v_is_primary boolean := coalesce(p_is_primary, false);
  v_status text := nullif(lower(pg_catalog.btrim(coalesce(p_status, ''))), '');
  v_secret_ref_raw text := nullif(pg_catalog.btrim(coalesce(p_secret_reference, '')), '');
  v_secret_ref text;
  v_backend text := lower(pg_catalog.btrim(coalesce(p_credential_backend, 'edge_secret')));
  v_masked_hint text := private.sanitize_masked_key_hint(p_masked_key_hint);
  v_prev_cred_id uuid;
  v_cred_id uuid;
  v_saved public.stream_destinations%rowtype;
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

  if p_destination_id is not null then
    select * into v_existing
    from public.stream_destinations
    where id = p_destination_id
    for update;

    if not found then
      raise exception 'Broadcast destination not found'
        using errcode = 'P0002';
    end if;

    if p_stream_id is not null and p_stream_id is distinct from v_existing.stream_id then
      raise exception 'Cannot move a broadcast destination to a different broadcast.'
        using errcode = '22023';
    end if;

    v_target_stream_id := v_existing.stream_id;
  else
    if p_stream_id is null then
      raise exception 'Broadcast stream ID is required.'
        using errcode = '22023';
    end if;
    v_target_stream_id := p_stream_id;
  end if;

  select * into v_stream
  from public.streams
  where id = v_target_stream_id
  for key share;

  if not found then
    raise exception 'Broadcast not found'
      using errcode = '23503';
  end if;

  if not private.has_permission('manage_stream_destinations', v_stream.branch_id) then
    raise exception 'Insufficient permission to manage broadcast destinations in this scope.'
      using errcode = '42501';
  end if;

  if v_provider not in ('cms_livekit', 'youtube', 'obs_rtmp', 'obs_whip', 'custom_rtmp') then
    raise exception 'Unsupported destination provider: %', v_provider
      using errcode = '22023';
  end if;

  if v_name = '' then
    raise exception 'Destination name is required.'
      using errcode = '22023';
  end if;

  if v_playback_url is not null and v_playback_url !~* '^https?://' then
    raise exception 'Playback URL must begin with https:// or http://'
      using errcode = '22023';
  end if;

  if v_ingest_endpoint is not null then
    if v_provider in ('obs_rtmp', 'custom_rtmp') and v_ingest_endpoint !~* '^rtmps?://' then
      raise exception 'RTMP ingest endpoints must begin with rtmp:// or rtmps://'
        using errcode = '22023';
    elsif v_provider = 'obs_whip' and v_ingest_endpoint !~* '^https?://' then
      raise exception 'OBS WHIP endpoints must begin with https:// or http://'
        using errcode = '22023';
    elsif v_ingest_endpoint !~* '^(https?|rtmps?)://' then
      raise exception 'Ingest endpoint must use https://, http://, rtmps://, or rtmp://'
        using errcode = '22023';
    end if;
  end if;

  if v_status is null then
    if p_destination_id is not null then
      v_status := v_existing.status;
    elsif v_playback_url is not null or v_ingest_endpoint is not null or v_secret_ref_raw is not null then
      v_status := 'ready';
    else
      v_status := 'idle';
    end if;
  elsif v_status not in ('idle', 'ready', 'live', 'error', 'stopped') then
    raise exception 'Unsupported destination status: %', v_status
      using errcode = '22023';
  end if;

  if v_secret_ref_raw is not null then
    v_secret_ref := private.sanitize_stream_secret_reference(v_backend, v_secret_ref_raw);
    if v_masked_hint is null then
      v_masked_hint := '••••ref';
    end if;

    select id into v_prev_cred_id
    from private.stream_credentials
    where stream_id = v_target_stream_id
      and provider = v_provider
      and status = 'active'
    for update
    limit 1;

    if v_prev_cred_id is not null then
      update private.stream_credentials
      set status = 'revoked',
          revoked_at = now()
      where id = v_prev_cred_id;
    end if;

    insert into private.stream_credentials (
      stream_id,
      provider,
      secret_reference,
      credential_backend,
      masked_hint,
      public_metadata,
      rotated_from_credential_id,
      status,
      created_by_profile_id
    )
    values (
      v_target_stream_id,
      v_provider,
      v_secret_ref,
      v_backend,
      v_masked_hint,
      coalesce(p_public_metadata, '{}'::jsonb),
      v_prev_cred_id,
      'active',
      v_profile_id
    )
    returning id into v_cred_id;
  elsif p_destination_id is not null then
    v_cred_id := v_existing.credential_id;
    if v_masked_hint is null then
      v_masked_hint := v_existing.masked_key_hint;
    end if;
  else
    v_cred_id := null;
  end if;

  if v_is_primary then
    update public.stream_destinations
    set is_primary = false,
        updated_at = now()
    where stream_id = v_target_stream_id
      and is_primary = true
      and (p_destination_id is null or id <> p_destination_id);
  end if;

  if p_destination_id is not null then
    update public.stream_destinations
    set provider = v_provider,
        destination_name = v_name,
        playback_url = v_playback_url,
        ingest_endpoint = v_ingest_endpoint,
        external_stream_id = v_external_stream_id,
        credential_id = v_cred_id,
        masked_key_hint = v_masked_hint,
        status = v_status,
        is_primary = v_is_primary,
        started_at = case
          when v_status = 'live' and started_at is null then now()
          else started_at
        end,
        ended_at = case
          when v_status in ('stopped', 'error') and started_at is not null and ended_at is null then now()
          when v_status in ('live', 'ready', 'idle') then null
          else ended_at
        end,
        last_error = case
          when v_status in ('live', 'ready', 'idle') then null
          else last_error
        end,
        updated_at = now()
    where id = p_destination_id
    returning * into v_saved;
  else
    insert into public.stream_destinations (
      stream_id,
      provider,
      destination_name,
      playback_url,
      ingest_endpoint,
      external_stream_id,
      credential_id,
      masked_key_hint,
      status,
      is_primary,
      started_at,
      created_by_profile_id
    )
    values (
      v_target_stream_id,
      v_provider,
      v_name,
      v_playback_url,
      v_ingest_endpoint,
      v_external_stream_id,
      v_cred_id,
      v_masked_hint,
      v_status,
      v_is_primary,
      case when v_status = 'live' then now() else null end,
      v_profile_id
    )
    returning * into v_saved;
  end if;

  return v_saved;
end;
$$;

revoke all on function public.save_stream_destination(
  uuid, uuid, text, text, text, text, text, boolean, text, text, text, text, jsonb
) from public, anon, service_role;
grant execute on function public.save_stream_destination(
  uuid, uuid, text, text, text, text, text, boolean, text, text, text, text, jsonb
) to authenticated;

-- 5. Write RPC: independently activate, stop, recover, or record health errors per destination.
create or replace function public.set_stream_destination_status(
  p_destination_id uuid,
  p_status text,
  p_last_error text default null
)
returns public.stream_destinations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_existing public.stream_destinations%rowtype;
  v_stream public.streams%rowtype;
  v_status text := lower(pg_catalog.btrim(coalesce(p_status, '')));
  v_err text := nullif(pg_catalog.btrim(coalesce(p_last_error, '')), '');
  v_updated public.stream_destinations%rowtype;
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

  if v_status not in ('idle', 'ready', 'live', 'error', 'stopped') then
    raise exception 'Unsupported destination status: %', v_status
      using errcode = '22023';
  end if;

  select * into v_existing
  from public.stream_destinations
  where id = p_destination_id
  for update;

  if not found then
    raise exception 'Broadcast destination not found'
      using errcode = 'P0002';
  end if;

  select * into v_stream
  from public.streams
  where id = v_existing.stream_id;

  if not found then
    raise exception 'Broadcast not found'
      using errcode = '23503';
  end if;

  if not private.has_permission('manage_stream_destinations', v_stream.branch_id) then
    raise exception 'Insufficient permission to update broadcast destination status.'
      using errcode = '42501';
  end if;

  if v_err is not null and pg_catalog.length(v_err) > 500 then
    v_err := pg_catalog.left(v_err, 500);
  end if;

  update public.stream_destinations
  set status = v_status,
      last_error = case
        when v_status = 'error' then coalesce(v_err, 'Destination health check reported an error.')
        when v_status in ('idle', 'ready', 'live') then null
        else coalesce(v_err, v_existing.last_error)
      end,
      started_at = case
        when v_status = 'live' then coalesce(v_existing.started_at, now())
        else v_existing.started_at
      end,
      ended_at = case
        when v_status in ('stopped', 'error') and v_existing.started_at is not null then now()
        when v_status in ('idle', 'ready', 'live') then null
        else v_existing.ended_at
      end,
      updated_at = now()
  where id = p_destination_id
  returning * into v_updated;

  return v_updated;
end;
$$;

revoke all on function public.set_stream_destination_status(uuid, text, text) from public, anon, service_role;
grant execute on function public.set_stream_destination_status(uuid, text, text) to authenticated;

-- 6. Write RPC: rotate a destination's protected server-side credential reference & masked hint.
create or replace function public.rotate_stream_destination_credential(
  p_destination_id uuid,
  p_credential_backend text default 'edge_secret',
  p_secret_reference text default '',
  p_masked_key_hint text default null,
  p_public_metadata jsonb default '{}'::jsonb
)
returns public.stream_destinations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_existing public.stream_destinations%rowtype;
  v_stream public.streams%rowtype;
  v_backend text := lower(pg_catalog.btrim(coalesce(p_credential_backend, 'edge_secret')));
  v_secret_ref text := private.sanitize_stream_secret_reference(v_backend, p_secret_reference);
  v_masked_hint text := coalesce(private.sanitize_masked_key_hint(p_masked_key_hint), '••••rot');
  v_prev_cred_id uuid;
  v_new_cred_id uuid;
  v_updated public.stream_destinations%rowtype;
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

  select * into v_existing
  from public.stream_destinations
  where id = p_destination_id
  for update;

  if not found then
    raise exception 'Broadcast destination not found'
      using errcode = 'P0002';
  end if;

  select * into v_stream
  from public.streams
  where id = v_existing.stream_id;

  if not found then
    raise exception 'Broadcast not found'
      using errcode = '23503';
  end if;

  if not private.has_permission('manage_stream_destinations', v_stream.branch_id) then
    raise exception 'Insufficient permission to rotate broadcast credentials.'
      using errcode = '42501';
  end if;

  select id into v_prev_cred_id
  from private.stream_credentials
  where stream_id = v_existing.stream_id
    and provider = v_existing.provider
    and status = 'active'
  for update
  limit 1;

  if v_prev_cred_id is null then
    v_prev_cred_id := v_existing.credential_id;
  end if;

  if v_prev_cred_id is not null then
    update private.stream_credentials
    set status = 'revoked',
        revoked_at = now()
    where id = v_prev_cred_id
      and status = 'active';
  end if;

  insert into private.stream_credentials (
    stream_id,
    provider,
    secret_reference,
    credential_backend,
    masked_hint,
    public_metadata,
    rotated_from_credential_id,
    status,
    created_by_profile_id
  )
  values (
    v_existing.stream_id,
    v_existing.provider,
    v_secret_ref,
    v_backend,
    v_masked_hint,
    coalesce(p_public_metadata, '{}'::jsonb),
    v_prev_cred_id,
    'active',
    v_profile_id
  )
  returning id into v_new_cred_id;

  update public.stream_destinations
  set credential_id = v_new_cred_id,
      masked_key_hint = v_masked_hint,
      updated_at = now()
  where id = p_destination_id
  returning * into v_updated;

  return v_updated;
end;
$$;

revoke all on function public.rotate_stream_destination_credential(uuid, text, text, text, jsonb) from public, anon, service_role;
grant execute on function public.rotate_stream_destination_credential(uuid, text, text, text, jsonb) to authenticated;

-- 7. Write RPC: remove a broadcast destination and revoke any unreferenced active credential.
create or replace function public.delete_stream_destination(
  p_destination_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_existing public.stream_destinations%rowtype;
  v_stream public.streams%rowtype;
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

  select * into v_existing
  from public.stream_destinations
  where id = p_destination_id
  for update;

  if not found then
    raise exception 'Broadcast destination not found'
      using errcode = 'P0002';
  end if;

  select * into v_stream
  from public.streams
  where id = v_existing.stream_id;

  if not found then
    raise exception 'Broadcast not found'
      using errcode = '23503';
  end if;

  if not private.has_permission('manage_stream_destinations', v_stream.branch_id) then
    raise exception 'Insufficient permission to delete broadcast destinations.'
      using errcode = '42501';
  end if;

  delete from public.stream_destinations
  where id = p_destination_id;

  if v_existing.credential_id is not null then
    update private.stream_credentials
    set status = 'revoked',
        revoked_at = now()
    where id = v_existing.credential_id
      and status = 'active'
      and not exists (
        select 1
        from public.stream_destinations other_dest
        where other_dest.credential_id = v_existing.credential_id
      );
  end if;

  return true;
end;
$$;

revoke all on function public.delete_stream_destination(uuid) from public, anon, service_role;
grant execute on function public.delete_stream_destination(uuid) to authenticated;

commit;
