-- SCMS one-time first Super Admin setup authorization.
--
-- Run this AFTER creating/inviting the first Auth user in Supabase Dashboard
-- and confirming that the user can sign in. This script does NOT create the
-- church, branch, profile, or role assignment. The authenticated user completes
-- those steps in the SCMS onboarding wizard.
--
-- Replace the two placeholders. Do not run this on a populated church system.

begin;

do $authorize_first_setup_admin$
declare
  v_auth_user_id_text text := 'REPLACE-WITH-AUTH-USER-UUID';
  v_email text := 'replace-with-admin@example.com';
  v_auth_user_id uuid;
  v_auth_email text;
begin
  if v_auth_user_id_text ilike '%REPLACE%'
     or v_email ilike '%replace%'
     or v_email ilike '%@example.com' then
    raise exception 'Edit the Auth user UUID and exact Auth email before running this template.';
  end if;

  v_auth_user_id := v_auth_user_id_text::uuid;
  v_email := lower(btrim(v_email));

  if exists (select 1 from public.church_settings where id = 1) then
    raise exception 'Church setup is already complete; first-admin authorization is closed.';
  end if;

  select lower(btrim(u.email))
    into v_auth_email
  from auth.users u
  where u.id = v_auth_user_id
    and u.email_confirmed_at is not null;

  if v_auth_email is null then
    raise exception 'No confirmed Supabase Auth user exists for the supplied UUID.';
  end if;

  if v_auth_email <> v_email then
    raise exception 'The supplied email does not match the confirmed Auth user email.';
  end if;

  if exists (
    select 1 from private.initial_setup_authorizations
    where auth_user_id = v_auth_user_id
  ) then
    raise exception 'This Auth user already has an initial setup authorization.';
  end if;

  insert into private.initial_setup_authorizations (
    auth_user_id, email, expires_at
  )
  values (
    v_auth_user_id, v_auth_email, now() + interval '7 days'
  );

  raise notice 'One-time initial setup authorized for Auth user %. Sign in to SCMS to complete onboarding.', v_auth_user_id;
end
$authorize_first_setup_admin$;

commit;
