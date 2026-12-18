-- Enable communications_officer and welfare_officer roles end-to-end:
-- 1. Grant view_members to welfare_officer so welfare case managers can look up
--    members when creating and reviewing welfare cases (without manage_members).
-- 2. Add notifications_manager_read RLS policy so manage_notifications holders
--    can view draft, published, and archived notifications within their scope.
-- 3. Add hardened SECURITY DEFINER RPCs public.save_notification and
--    public.delete_draft_notification (keeping direct INSERT/UPDATE/DELETE
--    revoked and notification_recipients strictly read_at-only self-update).

begin;

-- 1. Grant view_members to welfare_officer.
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles as r
join public.permissions as p
  on p.key = 'view_members'
where r.name = 'welfare_officer'
on conflict (role_id, permission_id) do nothing;

-- 2. Allow notification managers to read drafts and archived announcements within their scope.
drop policy if exists notifications_manager_read on public.notifications;
create policy notifications_manager_read
  on public.notifications
  for select
  to authenticated
  using (
    (branch_id is null and private.has_permission('manage_notifications', null))
    or (branch_id is not null and private.has_permission('manage_notifications', branch_id))
  );

-- 3. Create / update / publish / archive notification RPC (scoped & audited).
create or replace function public.save_notification(
  p_notification_id uuid default null,
  p_branch_id uuid default null,
  p_title text default '',
  p_message text default '',
  p_notification_type text default 'announcement',
  p_status text default 'draft'
)
returns public.notifications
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
  v_status text;
  v_published_at timestamptz;
  v_action text;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  v_actor_profile_id := private.current_profile_id();
  if v_actor_profile_id is null then
    raise exception 'An active linked church profile is required.' using errcode = '42501';
  end if;

  v_title := pg_catalog.btrim(coalesce(p_title, ''));
  v_message := pg_catalog.btrim(coalesce(p_message, ''));
  v_type := pg_catalog.lower(pg_catalog.btrim(coalesce(p_notification_type, 'announcement')));
  v_status := pg_catalog.lower(pg_catalog.btrim(coalesce(p_status, 'draft')));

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

  if v_status not in ('draft', 'published', 'archived') then
    raise exception 'Unsupported notification status.' using errcode = '22023';
  end if;

  if p_branch_id is not null and not exists (
    select 1 from public.church_branches as b
    where b.id = p_branch_id and b.status = 'active'
  ) then
    raise exception 'The selected branch does not exist or is inactive.'
      using errcode = '23503';
  end if;

  if not private.has_permission('manage_notifications', p_branch_id) then
    raise exception 'You do not have permission to manage notifications for this scope.'
      using errcode = '42501';
  end if;

  if p_notification_id is null then
    v_published_at := case when v_status = 'published' then now() else null end;

    insert into public.notifications (
      branch_id,
      title,
      message,
      notification_type,
      status,
      created_by_profile_id,
      published_at
    ) values (
      p_branch_id,
      v_title,
      v_message,
      v_type,
      v_status,
      v_actor_profile_id,
      v_published_at
    )
    returning * into v_saved;

    v_action := case when v_status = 'published' then 'notification.published' else 'notification.created' end;
  else
    select n.*
      into v_existing
    from public.notifications as n
    where n.id = p_notification_id
    for update;

    if not found then
      raise exception 'The selected notification does not exist.' using errcode = 'P0002';
    end if;

    if not private.has_permission('manage_notifications', v_existing.branch_id) then
      raise exception 'You do not have permission to edit this notification.'
        using errcode = '42501';
    end if;

    if v_existing.status = 'published' and v_status = 'draft' then
      raise exception 'Published notifications cannot be reverted to draft. Archive it instead.'
        using errcode = '22023';
    end if;

    v_published_at := case
      when v_status = 'published' then coalesce(v_existing.published_at, now())
      when v_status = 'archived' then v_existing.published_at
      else null
    end;

    update public.notifications
    set
      branch_id = p_branch_id,
      title = v_title,
      message = v_message,
      notification_type = v_type,
      status = v_status,
      published_at = v_published_at
    where id = p_notification_id
    returning * into v_saved;

    if v_existing.status <> 'published' and v_status = 'published' then
      v_action := 'notification.published';
    elsif v_existing.status <> 'archived' and v_status = 'archived' then
      v_action := 'notification.archived';
    else
      v_action := 'notification.updated';
    end if;
  end if;

  insert into public.audit_logs (
    actor_profile_id,
    action,
    entity_type,
    entity_id,
    branch_id,
    details
  ) values (
    v_actor_profile_id,
    v_action,
    'notification',
    v_saved.id,
    v_saved.branch_id,
    pg_catalog.jsonb_build_object(
      'title', v_saved.title,
      'notification_type', v_saved.notification_type,
      'status', v_saved.status,
      'branch_id', v_saved.branch_id
    )
  );

  return v_saved;
end;
$$;

-- 4. Delete draft-only notification RPC (published/archived records stay for history).
create or replace function public.delete_draft_notification(
  p_notification_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_profile_id uuid;
  v_existing public.notifications;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  v_actor_profile_id := private.current_profile_id();
  if v_actor_profile_id is null then
    raise exception 'An active linked church profile is required.' using errcode = '42501';
  end if;

  select n.*
    into v_existing
  from public.notifications as n
  where n.id = p_notification_id
  for update;

  if not found then
    return false;
  end if;

  if not private.has_permission('manage_notifications', v_existing.branch_id) then
    raise exception 'You do not have permission to delete this notification.'
      using errcode = '42501';
  end if;

  if v_existing.status <> 'draft' then
    raise exception 'Only draft notifications can be deleted. Archive published notices instead.'
      using errcode = '22023';
  end if;

  delete from public.notifications
  where id = p_notification_id;

  insert into public.audit_logs (
    actor_profile_id,
    action,
    entity_type,
    entity_id,
    branch_id,
    details
  ) values (
    v_actor_profile_id,
    'notification.deleted',
    'notification',
    v_existing.id,
    v_existing.branch_id,
    pg_catalog.jsonb_build_object(
      'title', v_existing.title,
      'notification_type', v_existing.notification_type,
      'status', v_existing.status
    )
  );

  return true;
end;
$$;

revoke all on function public.save_notification(uuid, uuid, text, text, text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.delete_draft_notification(uuid)
  from public, anon, authenticated, service_role;

grant execute on function public.save_notification(uuid, uuid, text, text, text, text)
  to authenticated;
grant execute on function public.delete_draft_notification(uuid)
  to authenticated;

commit;
