-- CORE-COMM-001: Protected notification publishing, scoped recipient fan-out,
-- idempotent retries, and recipient-only read state RPCs.
-- Preserves existing save_notification(uuid,uuid,text,text,text,text) and
-- delete_draft_notification(uuid) contracts.

begin;

-- ---------------------------------------------------------------------------
-- 1. Extend public.notifications & public.notification_recipients
-- ---------------------------------------------------------------------------
alter table public.notifications
  add column if not exists audience_scope text not null default 'branch',
  add column if not exists district_id uuid references public.districts(id) on delete restrict,
  add column if not exists ministry_id uuid references public.ministries(id) on delete restrict,
  add column if not exists idempotency_key text,
  add column if not exists recipient_count integer not null default 0,
  add column if not exists delivery_attempts integer not null default 0,
  add column if not exists last_published_at timestamptz;

do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_constraint c
    join pg_catalog.pg_class t on t.oid = c.conrelid
    join pg_catalog.pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'notifications'
      and c.conname = 'notifications_audience_scope_check'
  ) then
    alter table public.notifications
      add constraint notifications_audience_scope_check
      check (audience_scope in ('church', 'district', 'branch', 'ministry', 'selected'));
  end if;
end;
$$;

update public.notifications
set audience_scope = 'church'
where branch_id is null
  and district_id is null
  and ministry_id is null
  and audience_scope = 'branch';

create unique index if not exists uq_notifications_actor_idempotency
  on public.notifications (created_by_profile_id, idempotency_key)
  where idempotency_key is not null;

alter table public.notification_recipients
  add column if not exists delivered_at timestamptz,
  add column if not exists attempt_count integer not null default 0,
  add column if not exists last_error text,
  add column if not exists updated_at timestamptz not null default now();

-- Reaffirm least-privilege grants
revoke insert, update, delete, truncate on public.notifications
  from public, anon, authenticated;
revoke insert, delete, truncate on public.notification_recipients
  from public, anon, authenticated;
revoke update on public.notification_recipients
  from public, anon, authenticated;
grant update (read_at) on public.notification_recipients to authenticated;

-- Allow targeted recipients to read published notifications delivered specifically to them
drop policy if exists notifications_recipient_read on public.notifications;
create policy notifications_recipient_read
on public.notifications for select to authenticated
using (
  status = 'published'
  and exists (
    select 1
    from public.notification_recipients nr
    where nr.notification_id = notifications.id
      and nr.profile_id = private.current_profile_id()
  )
);

-- Keep notification_recipients strictly self-read / self read_at update
drop policy if exists notification_recipients_self_read on public.notification_recipients;
create policy notification_recipients_self_read
on public.notification_recipients for select to authenticated
using (profile_id = private.current_profile_id());

drop policy if exists notification_recipients_self_mark_read on public.notification_recipients;
create policy notification_recipients_self_mark_read
on public.notification_recipients for update to authenticated
using (profile_id = private.current_profile_id())
with check (profile_id = private.current_profile_id());

-- ---------------------------------------------------------------------------
-- 2. Protected publishing & scoped fan-out RPC (idempotent & retry-safe)
-- ---------------------------------------------------------------------------
create or replace function public.publish_notification(
  p_notification_id uuid default null,
  p_branch_id uuid default null,
  p_district_id uuid default null,
  p_ministry_id uuid default null,
  p_audience_scope text default null,
  p_recipient_profile_ids uuid[] default null,
  p_title text default '',
  p_message text default '',
  p_notification_type text default 'announcement',
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_profile_id uuid;
  v_existing public.notifications;
  v_saved public.notifications;
  v_title text;
  v_message text;
  v_type text;
  v_scope text;
  v_idem_key text;
  v_branch_id uuid := p_branch_id;
  v_district_id uuid := p_district_id;
  v_ministry_id uuid := p_ministry_id;
  v_ministry_branch_id uuid;
  v_recipient_ids uuid[] := '{}'::uuid[];
  v_total_recipients integer := 0;
  v_action text;
  v_is_replay boolean := false;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  v_actor_profile_id := private.current_profile_id();
  if v_actor_profile_id is null then
    raise exception 'An active linked church profile is required.' using errcode = '42501';
  end if;

  v_idem_key := nullif(pg_catalog.btrim(coalesce(p_idempotency_key, '')), '');

  -- Idempotent replay check before mutating anything.
  if v_idem_key is not null then
    select n.*
      into v_existing
    from public.notifications n
    where n.created_by_profile_id = v_actor_profile_id
      and n.idempotency_key = v_idem_key;

    if found then
      return pg_catalog.jsonb_build_object(
        'notification', to_jsonb(v_existing),
        'notification_id', v_existing.id,
        'status', v_existing.status,
        'recipient_count', v_existing.recipient_count,
        'delivered_count', (
          select count(*)::integer
          from public.notification_recipients nr
          where nr.notification_id = v_existing.id
            and nr.delivery_status = 'sent'
        ),
        'idempotent_replay', true,
        'published_at', v_existing.published_at
      );
    end if;
  end if;

  v_title := pg_catalog.btrim(coalesce(p_title, ''));
  v_message := pg_catalog.btrim(coalesce(p_message, ''));
  v_type := pg_catalog.lower(pg_catalog.btrim(coalesce(p_notification_type, 'announcement')));
  v_scope := pg_catalog.lower(pg_catalog.btrim(coalesce(p_audience_scope, '')));

  if v_scope = '' then
    if v_ministry_id is not null then
      v_scope := 'ministry';
    elsif v_district_id is not null then
      v_scope := 'district';
    elsif v_branch_id is not null then
      v_scope := 'branch';
    else
      v_scope := 'church';
    end if;
  end if;

  if char_length(v_title) < 1 or char_length(v_title) > 160 then
    raise exception 'Notification title must be between 1 and 160 characters.'
      using errcode = '22023';
  end if;

  if char_length(v_message) < 1 or char_length(v_message) > 4000 then
    raise exception 'Notification message must be between 1 and 4000 characters.'
      using errcode = '22023';
  end if;

  if v_type not in ('announcement', 'reminder', 'alert', 'event') then
    raise exception 'Unsupported notification type.' using errcode = '22023';
  end if;

  if v_scope not in ('church', 'district', 'branch', 'ministry', 'selected') then
    raise exception 'Unsupported audience scope.' using errcode = '22023';
  end if;

  -- Scope authorization & target resolution
  if v_scope = 'church' then
    v_branch_id := null;
    v_district_id := null;
    v_ministry_id := null;
    if not private.has_permission('manage_notifications', null) then
      raise exception 'You do not have permission to publish church-wide notifications.'
        using errcode = '42501';
    end if;
    select coalesce(array_agg(p.id), '{}'::uuid[])
      into v_recipient_ids
    from public.profiles p
    where p.record_status = 'active'
      and p.membership_status = 'active';

  elsif v_scope = 'district' then
    if v_district_id is null then
      raise exception 'District scope requires a district_id.' using errcode = '22023';
    end if;
    if not exists (select 1 from public.districts d where d.id = v_district_id) then
      raise exception 'The selected district does not exist.' using errcode = '23503';
    end if;
    if not private.has_permission_for_district('manage_notifications', v_district_id) then
      raise exception 'You do not have permission to publish notifications for this district.'
        using errcode = '42501';
    end if;
    v_branch_id := null;
    v_ministry_id := null;
    select coalesce(array_agg(p.id), '{}'::uuid[])
      into v_recipient_ids
    from public.profiles p
    join public.church_branches b on b.id = p.branch_id
    where b.district_id = v_district_id
      and p.record_status = 'active'
      and p.membership_status = 'active';

  elsif v_scope = 'branch' then
    if v_branch_id is null then
      raise exception 'Branch scope requires a branch_id.' using errcode = '22023';
    end if;
    if not exists (
      select 1 from public.church_branches b
      where b.id = v_branch_id and b.status = 'active'
    ) then
      raise exception 'The selected branch does not exist or is inactive.' using errcode = '23503';
    end if;
    if not private.has_permission('manage_notifications', v_branch_id) then
      raise exception 'You do not have permission to publish notifications for this branch.'
        using errcode = '42501';
    end if;
    v_district_id := null;
    v_ministry_id := null;
    select coalesce(array_agg(p.id), '{}'::uuid[])
      into v_recipient_ids
    from public.profiles p
    where p.branch_id = v_branch_id
      and p.record_status = 'active'
      and p.membership_status = 'active';

  elsif v_scope = 'ministry' then
    if v_ministry_id is null then
      raise exception 'Ministry scope requires a ministry_id.' using errcode = '22023';
    end if;
    select m.branch_id into v_ministry_branch_id
    from public.ministries m
    where m.id = v_ministry_id;
    if not found then
      raise exception 'The selected ministry does not exist.' using errcode = '23503';
    end if;
    v_branch_id := coalesce(v_ministry_branch_id, v_branch_id);
    if not private.has_permission('manage_notifications', v_branch_id) then
      raise exception 'You do not have permission to publish notifications for this ministry.'
        using errcode = '42501';
    end if;
    v_district_id := null;
    select coalesce(array_agg(distinct p.id), '{}'::uuid[])
      into v_recipient_ids
    from public.ministry_members mm
    join public.profiles p on p.id = mm.member_id
    where mm.ministry_id = v_ministry_id
      and mm.status = 'active'
      and p.record_status = 'active'
      and p.membership_status = 'active';

  elsif v_scope = 'selected' then
    if p_recipient_profile_ids is null or array_length(p_recipient_profile_ids, 1) is null then
      raise exception 'Selected audience requires at least one recipient profile ID.'
        using errcode = '22023';
    end if;
    if v_branch_id is not null and not private.has_permission('manage_notifications', v_branch_id) then
      raise exception 'You do not have permission to publish notifications for this branch.'
        using errcode = '42501';
    end if;
    if v_branch_id is null and not private.has_permission('manage_notifications', null) then
      raise exception 'Branch scope is required unless you hold church-wide notification permissions.'
        using errcode = '42501';
    end if;
    -- Ensure all requested active recipients stay within publisher scope.
    if exists (
      select 1
      from unnest(p_recipient_profile_ids) as req(pid)
      left join public.profiles p on p.id = req.pid
      where p.id is not null
        and not private.has_permission('manage_notifications', p.branch_id)
    ) then
      raise exception 'One or more selected recipients are outside your permitted scope.'
        using errcode = '42501';
    end if;
    select coalesce(array_agg(distinct p.id), '{}'::uuid[])
      into v_recipient_ids
    from public.profiles p
    where p.id = any(p_recipient_profile_ids)
      and p.record_status = 'active'
      and p.membership_status = 'active';
  end if;

  if p_notification_id is null then
    insert into public.notifications (
      branch_id,
      district_id,
      ministry_id,
      audience_scope,
      idempotency_key,
      title,
      message,
      notification_type,
      status,
      created_by_profile_id,
      published_at,
      last_published_at,
      delivery_attempts
    ) values (
      v_branch_id,
      v_district_id,
      v_ministry_id,
      v_scope,
      v_idem_key,
      v_title,
      v_message,
      v_type,
      'published',
      v_actor_profile_id,
      now(),
      now(),
      1
    )
    returning * into v_saved;
    v_action := 'notification.published';
  else
    select n.* into v_existing
    from public.notifications n
    where n.id = p_notification_id
    for update;

    if not found then
      raise exception 'The selected notification does not exist.' using errcode = 'P0002';
    end if;

    if not private.has_permission('manage_notifications', v_existing.branch_id) then
      raise exception 'You do not have permission to publish this notification.'
        using errcode = '42501';
    end if;

    if v_existing.status = 'archived' then
      raise exception 'Archived notifications cannot be republished.' using errcode = '22023';
    end if;

    v_is_replay := v_existing.status = 'published';
    v_action := case when v_is_replay then 'notification.retried' else 'notification.published' end;

    update public.notifications
    set
      branch_id = v_branch_id,
      district_id = v_district_id,
      ministry_id = v_ministry_id,
      audience_scope = v_scope,
      idempotency_key = coalesce(v_idem_key, idempotency_key),
      title = v_title,
      message = v_message,
      notification_type = v_type,
      status = 'published',
      published_at = coalesce(published_at, now()),
      last_published_at = now(),
      delivery_attempts = delivery_attempts + 1
    where id = p_notification_id
    returning * into v_saved;
  end if;

  -- Retry-safe fan-out: never duplicates recipients and never resets read_at.
  if array_length(v_recipient_ids, 1) is not null then
    insert into public.notification_recipients (
      notification_id,
      profile_id,
      delivery_status,
      delivered_at,
      attempt_count,
      last_error,
      updated_at
    )
    select
      v_saved.id,
      rid,
      'sent',
      now(),
      1,
      null,
      now()
    from unnest(v_recipient_ids) as rid
    on conflict (notification_id, profile_id) do update
    set
      delivery_status = 'sent',
      delivered_at = coalesce(public.notification_recipients.delivered_at, excluded.delivered_at),
      attempt_count = public.notification_recipients.attempt_count + 1,
      last_error = null,
      updated_at = now();
  end if;

  select count(*)::integer
    into v_total_recipients
  from public.notification_recipients nr
  where nr.notification_id = v_saved.id;

  update public.notifications
  set recipient_count = v_total_recipients
  where id = v_saved.id
  returning * into v_saved;

  insert into public.audit_logs (
    actor_profile_id, action, entity_type, entity_id, branch_id, details
  ) values (
    v_actor_profile_id,
    v_action,
    'notification',
    v_saved.id,
    v_saved.branch_id,
    pg_catalog.jsonb_build_object(
      'title', v_saved.title,
      'audience_scope', v_saved.audience_scope,
      'recipient_count', v_total_recipients,
      'delivery_attempts', v_saved.delivery_attempts,
      'idempotency_key', v_saved.idempotency_key
    )
  );

  return pg_catalog.jsonb_build_object(
    'notification', to_jsonb(v_saved),
    'notification_id', v_saved.id,
    'status', v_saved.status,
    'recipient_count', v_total_recipients,
    'delivered_count', (
      select count(*)::integer
      from public.notification_recipients nr
      where nr.notification_id = v_saved.id
        and nr.delivery_status = 'sent'
    ),
    'idempotent_replay', false,
    'published_at', v_saved.published_at
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Recipient-only read state RPCs
-- ---------------------------------------------------------------------------
create or replace function public.mark_notification_read(
  p_notification_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_updated integer;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  v_profile_id := private.current_profile_id();
  if v_profile_id is null then
    raise exception 'An active linked church profile is required.' using errcode = '42501';
  end if;

  update public.notification_recipients
  set
    read_at = coalesce(read_at, now()),
    updated_at = now()
  where notification_id = p_notification_id
    and profile_id = v_profile_id;

  get diagnostics v_updated = row_count;
  return v_updated > 0;
end;
$$;

create or replace function public.mark_all_notifications_read()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_updated integer;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  v_profile_id := private.current_profile_id();
  if v_profile_id is null then
    raise exception 'An active linked church profile is required.' using errcode = '42501';
  end if;

  update public.notification_recipients
  set
    read_at = now(),
    updated_at = now()
  where profile_id = v_profile_id
    and read_at is null;

  get diagnostics v_updated = row_count;
  return v_updated;
end;
$$;

revoke all on function public.publish_notification(uuid, uuid, uuid, uuid, text, uuid[], text, text, text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.mark_notification_read(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.mark_all_notifications_read()
  from public, anon, authenticated, service_role;

grant execute on function public.publish_notification(uuid, uuid, uuid, uuid, text, uuid[], text, text, text, text)
  to authenticated;
grant execute on function public.mark_notification_read(uuid)
  to authenticated;
grant execute on function public.mark_all_notifications_read()
  to authenticated;

commit;
