-- Regression suite for the secure Member Directory portal lifecycle.
-- Kept in the PostgreSQL 17 fresh-install workflow as well as the live dev DB.
BEGIN;

SELECT set_config(
  'scms.mem_int_003_actor_auth_id',
  (
    SELECT p.auth_user_id::text
    FROM public.profiles AS p
    JOIN public.profile_role_assignments AS a ON a.profile_id = p.id AND a.is_active
    JOIN public.roles AS r ON r.id = a.role_id AND r.is_active
    JOIN public.role_permissions AS rp ON rp.role_id = r.id
    JOIN public.permissions AS perm ON perm.id = rp.permission_id AND perm.key = 'manage_members'
    WHERE p.auth_user_id IS NOT NULL
      AND p.portal_access_status = 'active'
      AND p.record_status = 'active'
      AND a.scope_type = 'church'
    ORDER BY CASE r.name WHEN 'super_admin' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END
    LIMIT 1
  ),
  true
);

SELECT set_config(
  'scms.mem_int_003_actor_profile_id',
  (
    SELECT p.id::text
    FROM public.profiles AS p
    WHERE p.auth_user_id = current_setting('scms.mem_int_003_actor_auth_id')::uuid
    LIMIT 1
  ),
  true
);

SELECT set_config(
  'scms.mem_int_003_actor_email',
  (
    SELECT u.email
    FROM auth.users AS u
    WHERE u.id = current_setting('scms.mem_int_003_actor_auth_id')::uuid
  ),
  true
);

SELECT set_config(
  'scms.mem_int_003_branch_id',
  (
    SELECT b.id::text
    FROM public.church_branches AS b
    WHERE b.status = 'active'
    ORDER BY b.is_main_branch DESC
    LIMIT 1
  ),
  true
);

DO $preflight$
BEGIN
  IF NULLIF(current_setting('scms.mem_int_003_actor_auth_id', true), '') IS NULL
    OR NULLIF(current_setting('scms.mem_int_003_actor_profile_id', true), '') IS NULL
    OR NULLIF(current_setting('scms.mem_int_003_actor_email', true), '') IS NULL
    OR NULLIF(current_setting('scms.mem_int_003_branch_id', true), '') IS NULL THEN
    RAISE EXCEPTION 'MEM-INT-003 requires an active church-wide manage_members actor with an email and an active branch.';
  END IF;
END;
$preflight$;

-- Convert the fixture actor to a pastor with an explicit branch assignment.
-- This verifies Member Directory reads do not depend on church-wide access.
RESET ROLE;
UPDATE public.profiles
SET branch_id = current_setting('scms.mem_int_003_branch_id')::uuid
WHERE id = current_setting('scms.mem_int_003_actor_profile_id')::uuid;

UPDATE public.profile_role_assignments
SET is_active = false
WHERE profile_id = current_setting('scms.mem_int_003_actor_profile_id')::uuid
  AND is_active;

INSERT INTO public.profile_role_assignments (
  profile_id, role_id, scope_type, branch_id, district_id, assigned_by_profile_id
)
SELECT
  current_setting('scms.mem_int_003_actor_profile_id')::uuid,
  r.id,
  'branch',
  current_setting('scms.mem_int_003_branch_id')::uuid,
  NULL,
  current_setting('scms.mem_int_003_actor_profile_id')::uuid
FROM public.roles AS r
WHERE r.name = 'pastor';

-- A second branch and member prove that profile and role reads remain branch scoped.
DO $other_branch$
DECLARE
  v_branch_id uuid := gen_random_uuid();
  v_profile_id uuid;
BEGIN
  INSERT INTO public.church_branches (id, name, code, country, status)
  VALUES (
    v_branch_id,
    'MEM-INT-003 Other Branch',
    'M3' || upper(substr(replace(v_branch_id::text, '-', ''), 1, 6)),
    'Sierra Leone',
    'active'
  );

  INSERT INTO public.profiles (
    branch_id, first_name, last_name, email, membership_date, membership_status
  ) VALUES (
    v_branch_id, 'MEM-INT-003', 'Out of Scope',
    'mem-int-003-out-of-scope@example.invalid',
    CURRENT_DATE, 'active'
  )
  RETURNING id INTO v_profile_id;

  INSERT INTO public.profile_role_assignments (
    profile_id, role_id, scope_type, branch_id, assigned_by_profile_id
  )
  SELECT v_profile_id, r.id, 'branch', v_branch_id,
         current_setting('scms.mem_int_003_actor_profile_id')::uuid
  FROM public.roles AS r
  WHERE r.name = 'member';

  PERFORM set_config('scms.mem_int_003_other_branch_member_id', v_profile_id::text, true);
END;
$other_branch$;

INSERT INTO public.notifications (
  branch_id, title, message, status, created_by_profile_id, published_at
) VALUES (
  current_setting('scms.mem_int_003_branch_id')::uuid,
  'MEM-INT-003 Scoped Notification',
  'Branch-scoped portal access regression fixture',
  'published',
  current_setting('scms.mem_int_003_actor_profile_id')::uuid,
  now()
);

-- Exercise the caller-authorized invitation preflight before changing the
-- existing actor's temporary profile email (the entire test is transactional).
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('scms.mem_int_003_actor_auth_id'), true);

-- Temporarily clear the actor's directory email so the test Auth email can be
-- attached to the new test member later. The Auth identity remains signed in.
RESET ROLE;
UPDATE public.profiles
SET email = NULL
WHERE id = current_setting('scms.mem_int_003_actor_profile_id')::uuid;

SET LOCAL ROLE authenticated;
DO $create_member$
DECLARE
  v_profile public.profiles;
  v_decision jsonb;
BEGIN
  v_profile := public.create_member_profile(
    pg_catalog.jsonb_build_object(
      'first_name', 'MEM-INT-003',
      'last_name', 'Portal Lifecycle Test',
      'branch_id', current_setting('scms.mem_int_003_branch_id'),
      'membership_date', CURRENT_DATE::text,
      'membership_status', 'active'
    )
  );

  PERFORM set_config('scms.mem_int_003_member_id', v_profile.id::text, true);

  v_decision := public.authorize_member_portal_action(
    v_profile.id,
    'invite',
    current_setting('scms.mem_int_003_actor_email')
  );

  IF COALESCE((v_decision->>'already_done')::boolean, true)
    OR v_decision->>'actor_profile_id' <> current_setting('scms.mem_int_003_actor_profile_id')
    OR v_decision->>'profile_id' <> v_profile.id::text THEN
    RAISE EXCEPTION 'Authorized portal invitation preflight returned an unexpected decision.';
  END IF;
END;
$create_member$;

-- Branch-scoped Member Directory reads include the authorized branch and its
-- role labels, but exclude profiles and assignments from another branch.
RESET ROLE;
INSERT INTO public.profile_role_assignments (
  profile_id, role_id, scope_type, branch_id, assigned_by_profile_id
)
SELECT
  current_setting('scms.mem_int_003_member_id')::uuid,
  r.id,
  'branch',
  current_setting('scms.mem_int_003_branch_id')::uuid,
  current_setting('scms.mem_int_003_actor_profile_id')::uuid
FROM public.roles AS r
WHERE r.name = 'member';

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('scms.mem_int_003_actor_auth_id'), true);
DO $directory_read_scope$
DECLARE
  v_in_scope_profiles integer;
  v_out_of_scope_profiles integer;
  v_in_scope_roles integer;
  v_out_of_scope_roles integer;
  v_branch_notifications integer;
BEGIN
  SELECT count(*) INTO v_in_scope_profiles
  FROM public.profiles
  WHERE id = current_setting('scms.mem_int_003_member_id')::uuid;
  SELECT count(*) INTO v_out_of_scope_profiles
  FROM public.profiles
  WHERE id = current_setting('scms.mem_int_003_other_branch_member_id')::uuid;
  SELECT count(*) INTO v_in_scope_roles
  FROM public.profile_role_assignments
  WHERE profile_id = current_setting('scms.mem_int_003_member_id')::uuid;
  SELECT count(*) INTO v_out_of_scope_roles
  FROM public.profile_role_assignments
  WHERE profile_id = current_setting('scms.mem_int_003_other_branch_member_id')::uuid;
  SELECT count(*) INTO v_branch_notifications
  FROM public.notifications
  WHERE title = 'MEM-INT-003 Scoped Notification';

  IF v_in_scope_profiles <> 1 OR v_in_scope_roles <> 1 OR v_branch_notifications <> 1 THEN
    RAISE EXCEPTION 'A branch-scoped member manager could not read an in-scope member and role assignment.';
  END IF;
  IF v_out_of_scope_profiles <> 0 OR v_out_of_scope_roles <> 0 THEN
    RAISE EXCEPTION 'A branch-scoped member manager read an out-of-scope member or role assignment.';
  END IF;
END;
$directory_read_scope$;

-- Exercise the legacy trusted Auth-linking trigger where it is installed.
-- Some live projects rely exclusively on the Edge Function, so this is optional.
RESET ROLE;
DO $trusted_link_lifecycle$
DECLARE
  v_has_trigger boolean;
  v_profile_id uuid := gen_random_uuid();
  v_auth_user_id uuid := gen_random_uuid();
  v_email text := 'mem-int-003-trusted-' || replace(gen_random_uuid()::text, '-', '') || '@example.invalid';
  v_profile public.profiles;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger AS t
    WHERE t.tgrelid = 'auth.users'::regclass
      AND NOT t.tgisinternal
      AND t.tgfoid = 'public.handle_new_user()'::regprocedure
  ) INTO v_has_trigger;

  IF NOT v_has_trigger THEN
    RAISE NOTICE 'Trusted Auth-linking trigger is not installed; Edge Function provisioning is the active path.';
    RETURN;
  END IF;

  INSERT INTO public.profiles (
    id, branch_id, first_name, last_name, email, membership_date,
    membership_status, portal_access_status, record_status
  ) VALUES (
    v_profile_id,
    current_setting('scms.mem_int_003_branch_id')::uuid,
    'MEM-INT-003',
    'Trusted Link Test',
    v_email,
    CURRENT_DATE,
    'active',
    'not_invited',
    'active'
  );

  INSERT INTO auth.users (id, email, raw_app_meta_data)
  VALUES (
    v_auth_user_id,
    v_email,
    pg_catalog.jsonb_build_object('provisioned_profile_id', v_profile_id::text)
  );

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_profile_id;
  IF v_profile.auth_user_id IS DISTINCT FROM v_auth_user_id
    OR v_profile.portal_access_status <> 'invited' THEN
    RAISE EXCEPTION 'Trusted Auth linking did not create an invited portal state.';
  END IF;

  UPDATE auth.users SET email_confirmed_at = now() WHERE id = v_auth_user_id;
  SELECT * INTO v_profile FROM public.profiles WHERE id = v_profile_id;
  IF v_profile.portal_access_status <> 'active' THEN
    RAISE EXCEPTION 'Trusted Auth email confirmation did not activate the linked profile.';
  END IF;

  DELETE FROM auth.users WHERE id = v_auth_user_id;
  -- Keep the profile until the enclosing test transaction rolls back; audit logs are append-only.
END;
$trusted_link_lifecycle$;
SET LOCAL ROLE authenticated;

-- Unlinked identities must not be able to authorize portal lifecycle actions.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
DO $unlinked_actor$
BEGIN
  BEGIN
    PERFORM public.authorize_member_portal_action(
      current_setting('scms.mem_int_003_member_id')::uuid,
      'invite',
      'unlinked-member@example.invalid'
    );
    RAISE EXCEPTION 'Expected unlinked actor to be denied portal provisioning.';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;
END;
$unlinked_actor$;

-- Restore the real actor claim and temporarily move its existing Auth identity
-- to the new test member. This exercises the complete service-only lifecycle
-- without creating an Auth user or sending a real invitation email.
RESET ROLE;
UPDATE public.profiles
SET auth_user_id = NULL,
    portal_access_status = 'not_invited'
WHERE id = current_setting('scms.mem_int_003_actor_profile_id')::uuid;

UPDATE auth.users
SET email_confirmed_at = NULL
WHERE id = current_setting('scms.mem_int_003_actor_auth_id')::uuid;

SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claim.role', 'service_role', true);

SELECT public.complete_member_portal_action(
  current_setting('scms.mem_int_003_actor_profile_id')::uuid,
  current_setting('scms.mem_int_003_member_id')::uuid,
  'invite',
  current_setting('scms.mem_int_003_actor_auth_id')::uuid,
  current_setting('scms.mem_int_003_actor_email')
);

-- The invitation is pending until Supabase Auth confirms the email. The
-- auth.users trigger then activates the linked portal account automatically.
RESET ROLE;
UPDATE auth.users
SET email_confirmed_at = now()
WHERE id = current_setting('scms.mem_int_003_actor_auth_id')::uuid;
SET LOCAL ROLE service_role;

-- Inspect fixture state as the database owner, not the service_role API role.
RESET ROLE;
DO $confirmed$
DECLARE
  v_profile public.profiles;
BEGIN
  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = current_setting('scms.mem_int_003_member_id')::uuid;

  IF v_profile.auth_user_id IS DISTINCT FROM current_setting('scms.mem_int_003_actor_auth_id')::uuid
    OR v_profile.portal_access_status <> 'active'
    OR v_profile.membership_status <> 'active' THEN
    RAISE EXCEPTION 'Email confirmation did not activate portal access independently of membership status.';
  END IF;
END;
$confirmed$;

-- Active accounts resolve to the member profile; suspended accounts do not.
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('scms.mem_int_003_actor_auth_id'), true);

DO $active_identity$
BEGIN
  IF private.current_profile_id() IS DISTINCT FROM current_setting('scms.mem_int_003_member_id')::uuid THEN
    RAISE EXCEPTION 'An active portal account did not resolve to its linked member profile.';
  END IF;
END;
$active_identity$;

RESET ROLE;
SET LOCAL ROLE service_role;
SELECT public.complete_member_portal_action(
  current_setting('scms.mem_int_003_actor_profile_id')::uuid,
  current_setting('scms.mem_int_003_member_id')::uuid,
  'suspend',
  current_setting('scms.mem_int_003_actor_auth_id')::uuid
);

RESET ROLE;
SET LOCAL ROLE authenticated;
DO $suspended_identity$
DECLARE
  v_branch_notifications integer;
  v_self_profile_reads integer;
  v_self_update_rows integer;
BEGIN
  IF private.current_profile_id() IS NOT NULL THEN
    RAISE EXCEPTION 'A suspended portal identity still resolves to a church profile.';
  END IF;

  SELECT count(*) INTO v_branch_notifications
  FROM public.notifications
  WHERE title = 'MEM-INT-003 Scoped Notification';
  IF v_branch_notifications <> 0 THEN
    RAISE EXCEPTION 'A suspended portal identity can still read branch-scoped notifications.';
  END IF;

  SELECT count(*) INTO v_self_profile_reads
  FROM public.profiles
  WHERE auth_user_id = current_setting('scms.mem_int_003_actor_auth_id')::uuid;
  IF v_self_profile_reads <> 0 THEN
    RAISE EXCEPTION 'A suspended portal identity can still read its own profile.';
  END IF;

  UPDATE public.profiles
  SET first_name = 'Suspended Self Update Must Fail'
  WHERE auth_user_id = current_setting('scms.mem_int_003_actor_auth_id')::uuid;
  GET DIAGNOSTICS v_self_update_rows = ROW_COUNT;
  IF v_self_update_rows <> 0 THEN
    RAISE EXCEPTION 'A suspended portal identity can still update its own profile.';
  END IF;
END;
$suspended_identity$;

RESET ROLE;
SET LOCAL ROLE service_role;
SELECT public.complete_member_portal_action(
  current_setting('scms.mem_int_003_actor_profile_id')::uuid,
  current_setting('scms.mem_int_003_member_id')::uuid,
  'activate',
  current_setting('scms.mem_int_003_actor_auth_id')::uuid
);

RESET ROLE;
SET LOCAL ROLE authenticated;
DO $reactivated_identity$
BEGIN
  IF private.current_profile_id() IS DISTINCT FROM current_setting('scms.mem_int_003_member_id')::uuid THEN
    RAISE EXCEPTION 'A reactivated portal account did not resolve to its linked member profile.';
  END IF;
END;
$reactivated_identity$;

RESET ROLE;
SET LOCAL ROLE service_role;
SELECT public.complete_member_portal_action(
  current_setting('scms.mem_int_003_actor_profile_id')::uuid,
  current_setting('scms.mem_int_003_member_id')::uuid,
  'suspend',
  current_setting('scms.mem_int_003_actor_auth_id')::uuid
);

-- Deleting the Auth user applies ON DELETE SET NULL to the member link. The
-- portal record must remain suspended until the service finalizes revocation.
RESET ROLE;
DELETE FROM auth.users
WHERE id = current_setting('scms.mem_int_003_actor_auth_id')::uuid;

-- The Auth FK has cleared the suspended member link. A different active
-- branch manager can authorize the retry and finalize not_invited state.
DO $retry_admin_fixture$
DECLARE
  v_admin_auth_id uuid := gen_random_uuid();
  v_admin_email text := 'mem-int-003-retry-admin-' || replace(gen_random_uuid()::text, '-', '') || '@example.invalid';
BEGIN
  INSERT INTO auth.users (id, email, email_confirmed_at, raw_app_meta_data)
  VALUES (v_admin_auth_id, v_admin_email, now(), '{}'::jsonb);

  UPDATE public.profiles
  SET auth_user_id = v_admin_auth_id,
      email = v_admin_email,
      portal_access_status = 'active'
  WHERE id = current_setting('scms.mem_int_003_actor_profile_id')::uuid;

  PERFORM set_config('scms.mem_int_003_retry_admin_auth_id', v_admin_auth_id::text, true);
END;
$retry_admin_fixture$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('scms.mem_int_003_retry_admin_auth_id'), true);
DO $retry_revoke_authorization$
DECLARE
  v_decision jsonb;
BEGIN
  v_decision := public.authorize_member_portal_action(
    current_setting('scms.mem_int_003_member_id')::uuid,
    'revoke',
    NULL
  );
  IF COALESCE((v_decision->>'already_done')::boolean, true)
    OR v_decision->>'actor_profile_id' <> current_setting('scms.mem_int_003_actor_profile_id')
    OR v_decision->>'auth_user_id' IS NOT NULL THEN
    RAISE EXCEPTION 'A manager could not authorize retry for a suspended profile whose Auth link was already deleted.';
  END IF;
END;
$retry_revoke_authorization$;

RESET ROLE;
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claim.role', 'service_role', true);
SELECT public.complete_member_portal_action(
  current_setting('scms.mem_int_003_actor_profile_id')::uuid,
  current_setting('scms.mem_int_003_member_id')::uuid,
  'revoke',
  NULL
);

RESET ROLE;
DO $revoked$
DECLARE
  v_profile public.profiles;
BEGIN
  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = current_setting('scms.mem_int_003_member_id')::uuid;

  IF v_profile.auth_user_id IS NOT NULL
    OR v_profile.portal_access_status <> 'not_invited'
    OR v_profile.membership_status <> 'active'
    OR NOT EXISTS (
      SELECT 1 FROM public.profile_role_assignments
      WHERE profile_id = v_profile.id AND is_active
    ) THEN
    RAISE EXCEPTION 'Portal revocation changed membership status or removed role assignments.';
  END IF;
END;
$revoked$;

-- The service-only completion RPC must not be callable by an ordinary user.
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('scms.mem_int_003_retry_admin_auth_id'), true);
DO $service_only$
BEGIN
  BEGIN
    PERFORM public.complete_member_portal_action(
      current_setting('scms.mem_int_003_actor_profile_id')::uuid,
      current_setting('scms.mem_int_003_member_id')::uuid,
      'suspend',
      current_setting('scms.mem_int_003_actor_auth_id')::uuid
    );
    RAISE EXCEPTION 'Expected direct authenticated execution of the service-only RPC to be denied.';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;
END;
$service_only$;

-- MEM-04 additions: resend authorization/completion, archived member portal guard,
-- and orphaned invited cleanup after auth.users deletion (ON DELETE SET NULL).
RESET ROLE;
DO $mem_04_portal_lifecycle$
DECLARE
  v_resend_auth_id uuid := gen_random_uuid();
  v_resend_email text := 'mem-04-resend-' || replace(gen_random_uuid()::text, '-', '') || '@example.invalid';
  v_updated_email text := 'mem-04-resend-updated-' || replace(gen_random_uuid()::text, '-', '') || '@example.invalid';
  v_decision jsonb;
  v_completed jsonb;
  v_profile public.profiles;
BEGIN
  -- Provision a fresh invited auth identity for member
  INSERT INTO auth.users (id, email, raw_app_meta_data)
  VALUES (v_resend_auth_id, v_resend_email, '{}'::jsonb);

  SET LOCAL ROLE service_role;
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM public.complete_member_portal_action(
    current_setting('scms.mem_int_003_actor_profile_id')::uuid,
    current_setting('scms.mem_int_003_member_id')::uuid,
    'invite',
    v_resend_auth_id,
    v_resend_email
  );

  -- Branch admin authorizes 'resend' with updated email while still invited
  RESET ROLE;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', current_setting('scms.mem_int_003_retry_admin_auth_id'), true);
  v_decision := public.authorize_member_portal_action(
    current_setting('scms.mem_int_003_member_id')::uuid,
    'resend',
    v_updated_email
  );
  IF COALESCE((v_decision->>'already_done')::boolean, true)
    OR v_decision->>'email' <> v_updated_email THEN
    RAISE EXCEPTION 'Pending invitation resend authorization failed or ignored updated email.';
  END IF;

  -- Direct activation before confirmation must still be denied
  BEGIN
    PERFORM public.authorize_member_portal_action(
      current_setting('scms.mem_int_003_member_id')::uuid,
      'activate',
      NULL
    );
    RAISE EXCEPTION 'Expected direct activate on invited portal account to fail.';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    NULL;
  END;

  -- Sync Auth email and complete 'resend' via service_role
  RESET ROLE;
  UPDATE auth.users SET email = v_updated_email WHERE id = v_resend_auth_id;
  SET LOCAL ROLE service_role;
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  v_completed := public.complete_member_portal_action(
    current_setting('scms.mem_int_003_actor_profile_id')::uuid,
    current_setting('scms.mem_int_003_member_id')::uuid,
    'resend',
    v_resend_auth_id,
    v_updated_email
  );
  IF v_completed->>'portal_access_status' <> 'invited'
    OR v_completed->>'email' <> v_updated_email THEN
    RAISE EXCEPTION 'Resend completion did not preserve invited status and synced email.';
  END IF;

  -- Delete the pending auth user -> ON DELETE SET NULL leaves invited profile orphaned;
  -- 'revoke' must authorize and finalize back to not_invited without deleting the profile.
  RESET ROLE;
  DELETE FROM auth.users WHERE id = v_resend_auth_id;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', current_setting('scms.mem_int_003_retry_admin_auth_id'), true);
  v_decision := public.authorize_member_portal_action(
    current_setting('scms.mem_int_003_member_id')::uuid,
    'revoke',
    NULL
  );
  IF COALESCE((v_decision->>'already_done')::boolean, true)
    OR v_decision->>'auth_user_id' IS NOT NULL THEN
    RAISE EXCEPTION 'Orphaned invited profile was not authorized for revoke cleanup.';
  END IF;

  RESET ROLE;
  SET LOCAL ROLE service_role;
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM public.complete_member_portal_action(
    current_setting('scms.mem_int_003_actor_profile_id')::uuid,
    current_setting('scms.mem_int_003_member_id')::uuid,
    'revoke',
    NULL
  );

  RESET ROLE;
  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = current_setting('scms.mem_int_003_member_id')::uuid;
  IF v_profile.auth_user_id IS NOT NULL OR v_profile.portal_access_status <> 'not_invited' THEN
    RAISE EXCEPTION 'Orphaned invited revoke cleanup did not reset portal state to not_invited.';
  END IF;

  -- Archived directory records must reject portal invite authorization.
  UPDATE public.profiles
  SET membership_status = 'archived', record_status = 'archived'
  WHERE id = current_setting('scms.mem_int_003_member_id')::uuid;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', current_setting('scms.mem_int_003_retry_admin_auth_id'), true);
  BEGIN
    PERFORM public.authorize_member_portal_action(
      current_setting('scms.mem_int_003_member_id')::uuid,
      'invite',
      'archived-member@example.invalid'
    );
    RAISE EXCEPTION 'Expected portal invite authorization to be rejected for archived member.';
  EXCEPTION WHEN SQLSTATE '23503' THEN
    NULL;
  END;

  RESET ROLE;
  IF NOT EXISTS (
    SELECT 1 FROM public.audit_logs
    WHERE entity_id = current_setting('scms.mem_int_003_member_id')::uuid
      AND action = 'member.portal_access.resend'
  ) THEN
    RAISE EXCEPTION 'Expected member.portal_access.resend audit log entry.';
  END IF;
END;
$mem_04_portal_lifecycle$;

ROLLBACK;
