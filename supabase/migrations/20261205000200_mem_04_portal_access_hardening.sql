-- MEM-04: Portal access integration with Authentication module hardening.
-- Adds governed 'resend' support for pending portal invitations, allows
-- orphaned 'invited' cleanup via 'revoke' after ON DELETE SET NULL, and keeps
-- handle_new_user strictly limited to active, branch-assigned canonical records.

CREATE OR REPLACE FUNCTION public.authorize_member_portal_action(
  p_profile_id uuid,
  p_action text,
  p_email text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor_profile_id uuid;
  v_target public.profiles%ROWTYPE;
  v_email text;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  v_actor_profile_id := private.current_profile_id();
  IF v_actor_profile_id IS NULL THEN
    RAISE EXCEPTION 'An active authenticated church profile is required.' USING ERRCODE = '42501';
  END IF;

  IF p_profile_id IS NULL OR p_action IS NULL
     OR p_action NOT IN ('invite', 'resend', 'activate', 'suspend', 'revoke') THEN
    RAISE EXCEPTION 'A member and supported portal action are required.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_target
  FROM public.profiles
  WHERE id = p_profile_id
  FOR SHARE;

  IF NOT FOUND OR v_target.record_status <> 'active' OR v_target.branch_id IS NULL THEN
    RAISE EXCEPTION 'The active member directory record was not found.' USING ERRCODE = '23503';
  END IF;

  IF NOT private.has_permission('manage_members', v_target.branch_id) THEN
    RAISE EXCEPTION 'You do not have permission to manage portal access for this member.' USING ERRCODE = '42501';
  END IF;

  IF p_action = 'invite' THEN
    IF v_target.auth_user_id IS NOT NULL THEN
      IF v_target.portal_access_status IN ('invited', 'active', 'suspended') THEN
        RETURN jsonb_build_object(
          'already_done', true,
          'action', p_action,
          'profile_id', v_target.id,
          'auth_user_id', v_target.auth_user_id,
          'portal_access_status', v_target.portal_access_status
        );
      END IF;
      RAISE EXCEPTION 'This member is already linked to a portal account.' USING ERRCODE = '23505';
    END IF;

    IF v_target.portal_access_status <> 'not_invited' THEN
      RAISE EXCEPTION 'The member portal state must be reset before a new invitation.' USING ERRCODE = '22023';
    END IF;

    v_email := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_email, '')));
    IF v_email = '' OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
      RAISE EXCEPTION 'A valid email address is required to invite this member.' USING ERRCODE = '22023';
    END IF;
    PERFORM private.assert_unique_profile_contacts(v_email, NULL, p_profile_id);

  ELSIF p_action = 'resend' THEN
    IF v_target.auth_user_id IS NULL THEN
      RAISE EXCEPTION 'This member has no linked portal invitation to resend.' USING ERRCODE = '23503';
    END IF;
    IF v_target.portal_access_status <> 'invited' THEN
      RAISE EXCEPTION 'Only a pending portal invitation can be resent.' USING ERRCODE = '22023';
    END IF;

    v_email := pg_catalog.lower(pg_catalog.btrim(COALESCE(NULLIF(pg_catalog.btrim(COALESCE(p_email, '')), ''), v_target.email, '')));
    IF v_email = '' OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
      RAISE EXCEPTION 'A valid email address is required to resend this invitation.' USING ERRCODE = '22023';
    END IF;
    IF v_email IS DISTINCT FROM pg_catalog.lower(pg_catalog.btrim(COALESCE(v_target.email, ''))) THEN
      PERFORM private.assert_unique_profile_contacts(v_email, NULL, p_profile_id);
    END IF;

  ELSIF p_action = 'activate' THEN
    IF v_target.auth_user_id IS NULL THEN
      RAISE EXCEPTION 'This member has no linked portal account to activate.' USING ERRCODE = '23503';
    END IF;
    IF v_target.portal_access_status = 'active' THEN
      RETURN jsonb_build_object(
        'already_done', true,
        'action', p_action,
        'profile_id', v_target.id,
        'auth_user_id', v_target.auth_user_id,
        'portal_access_status', v_target.portal_access_status
      );
    END IF;
    IF v_target.portal_access_status <> 'suspended' THEN
      RAISE EXCEPTION 'Only a suspended portal account can be reactivated.' USING ERRCODE = '22023';
    END IF;

  ELSIF p_action = 'suspend' THEN
    IF v_target.auth_user_id IS NULL THEN
      RAISE EXCEPTION 'This member has no linked portal account to suspend.' USING ERRCODE = '23503';
    END IF;
    IF v_target.portal_access_status NOT IN ('invited', 'active', 'suspended') THEN
      RAISE EXCEPTION 'This portal account cannot be suspended from its current state.' USING ERRCODE = '22023';
    END IF;

  ELSIF p_action = 'revoke' THEN
    IF v_target.auth_user_id IS NULL THEN
      IF v_target.portal_access_status = 'not_invited' THEN
        RETURN jsonb_build_object(
          'already_done', true,
          'action', p_action,
          'profile_id', v_target.id,
          'auth_user_id', NULL,
          'portal_access_status', v_target.portal_access_status
        );
      ELSIF v_target.portal_access_status NOT IN ('invited', 'suspended') THEN
        RAISE EXCEPTION 'The member portal link is inconsistent and requires review.' USING ERRCODE = '22023';
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'already_done', false,
    'action', p_action,
    'actor_profile_id', v_actor_profile_id,
    'profile_id', v_target.id,
    'auth_user_id', v_target.auth_user_id,
    'branch_id', v_target.branch_id,
    'email', CASE WHEN p_action IN ('invite', 'resend') THEN v_email ELSE v_target.email END,
    'first_name', v_target.first_name,
    'last_name', v_target.last_name,
    'portal_access_status', v_target.portal_access_status
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.complete_member_portal_action(
  p_actor_profile_id uuid,
  p_profile_id uuid,
  p_action text,
  p_auth_user_id uuid DEFAULT NULL,
  p_email text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_target public.profiles%ROWTYPE;
  v_email text;
BEGIN
  IF COALESCE((SELECT auth.jwt() ->> 'role'), current_setting('request.jwt.claim.role', true), '') <> 'service_role' THEN
    RAISE EXCEPTION 'This operation is restricted to the trusted portal provisioning service.' USING ERRCODE = '42501';
  END IF;

  IF p_actor_profile_id IS NULL OR p_profile_id IS NULL OR p_action IS NULL
     OR p_action NOT IN ('invite', 'resend', 'activate', 'suspend', 'revoke') THEN
    RAISE EXCEPTION 'A valid actor, member and portal action are required.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_target
  FROM public.profiles
  WHERE id = p_profile_id
  FOR UPDATE;

  IF NOT FOUND OR v_target.record_status <> 'active' OR v_target.branch_id IS NULL THEN
    RAISE EXCEPTION 'The active member directory record was not found.' USING ERRCODE = '23503';
  END IF;

  IF NOT private.profile_has_permission(p_actor_profile_id, 'manage_members', v_target.branch_id) THEN
    RAISE EXCEPTION 'The provisioning actor no longer has permission for this member branch.' USING ERRCODE = '42501';
  END IF;

  IF p_action = 'invite' THEN
    v_email := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_email, '')));
    IF p_auth_user_id IS NULL OR v_email = ''
       OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
      RAISE EXCEPTION 'A valid invited Auth identity and email are required.' USING ERRCODE = '22023';
    END IF;
    IF v_target.auth_user_id IS NOT NULL OR v_target.portal_access_status <> 'not_invited' THEN
      RAISE EXCEPTION 'The member already has a portal account or invitation.' USING ERRCODE = '23505';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM auth.users AS u
      WHERE u.id = p_auth_user_id
        AND pg_catalog.lower(pg_catalog.btrim(u.email)) = v_email
    ) THEN
      RAISE EXCEPTION 'The invited Auth identity does not match the requested email.' USING ERRCODE = '23503';
    END IF;
    PERFORM private.assert_unique_profile_contacts(v_email, NULL, p_profile_id);

    UPDATE public.profiles
    SET email = v_email,
        auth_user_id = p_auth_user_id,
        portal_access_status = 'invited',
        updated_at = now()
    WHERE id = p_profile_id;

  ELSIF p_action = 'resend' THEN
    v_email := pg_catalog.lower(pg_catalog.btrim(COALESCE(NULLIF(pg_catalog.btrim(COALESCE(p_email, '')), ''), v_target.email, '')));
    IF p_auth_user_id IS NULL OR v_target.auth_user_id IS NULL
       OR v_target.auth_user_id IS DISTINCT FROM p_auth_user_id
       OR v_target.portal_access_status <> 'invited'
       OR v_email = ''
       OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
      RAISE EXCEPTION 'A pending portal invitation changed before resend completed.' USING ERRCODE = '40001';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM auth.users AS u
      WHERE u.id = p_auth_user_id
        AND pg_catalog.lower(pg_catalog.btrim(u.email)) = v_email
    ) THEN
      RAISE EXCEPTION 'The invited Auth identity does not match the requested email.' USING ERRCODE = '23503';
    END IF;
    IF v_email IS DISTINCT FROM pg_catalog.lower(pg_catalog.btrim(COALESCE(v_target.email, ''))) THEN
      PERFORM private.assert_unique_profile_contacts(v_email, NULL, p_profile_id);
    END IF;

    UPDATE public.profiles
    SET email = v_email,
        updated_at = now()
    WHERE id = p_profile_id;

  ELSIF p_action = 'activate' THEN
    IF v_target.auth_user_id IS NULL OR v_target.auth_user_id IS DISTINCT FROM p_auth_user_id
       OR v_target.portal_access_status <> 'suspended' THEN
      RAISE EXCEPTION 'The suspended portal account changed before activation completed.' USING ERRCODE = '40001';
    END IF;
    UPDATE public.profiles
    SET portal_access_status = 'active', updated_at = now()
    WHERE id = p_profile_id;

  ELSIF p_action = 'suspend' THEN
    IF v_target.auth_user_id IS NULL OR v_target.auth_user_id IS DISTINCT FROM p_auth_user_id
       OR v_target.portal_access_status NOT IN ('active', 'invited', 'suspended') THEN
      RAISE EXCEPTION 'The portal account changed before suspension completed.' USING ERRCODE = '40001';
    END IF;
    UPDATE public.profiles
    SET portal_access_status = 'suspended', updated_at = now()
    WHERE id = p_profile_id;

  ELSIF p_action = 'revoke' THEN
    IF v_target.portal_access_status NOT IN ('suspended', 'invited')
       OR (v_target.auth_user_id IS NOT NULL AND v_target.auth_user_id IS DISTINCT FROM p_auth_user_id)
       OR (v_target.auth_user_id IS NULL AND p_auth_user_id IS NOT NULL) THEN
      RAISE EXCEPTION 'The portal account must be suspended or pending and its Auth deletion must be complete before revocation.' USING ERRCODE = '40001';
    END IF;
    UPDATE public.profiles
    SET auth_user_id = NULL,
        portal_access_status = 'not_invited',
        updated_at = now()
    WHERE id = p_profile_id;
  END IF;

  INSERT INTO public.audit_logs (
    actor_profile_id, action, entity_type, entity_id, branch_id, details
  ) VALUES (
    p_actor_profile_id,
    'member.portal_access.' || p_action,
    'member_profile',
    p_profile_id,
    v_target.branch_id,
    pg_catalog.jsonb_build_object(
      'auth_user_id', CASE WHEN p_action = 'revoke' THEN NULL ELSE p_auth_user_id END,
      'email', CASE WHEN p_action IN ('invite', 'resend') THEN v_email ELSE v_target.email END
    )
  );

  RETURN jsonb_build_object(
    'profile_id', p_profile_id,
    'auth_user_id', CASE WHEN p_action = 'revoke' THEN NULL ELSE COALESCE(p_auth_user_id, v_target.auth_user_id) END,
    'email', CASE WHEN p_action IN ('invite', 'resend') THEN v_email ELSE v_target.email END,
    'portal_access_status', CASE p_action
      WHEN 'invite' THEN 'invited'
      WHEN 'resend' THEN 'invited'
      WHEN 'activate' THEN 'active'
      WHEN 'suspend' THEN 'suspended'
      WHEN 'revoke' THEN 'not_invited'
    END
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.authorize_member_portal_action(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.authorize_member_portal_action(uuid, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.complete_member_portal_action(uuid, uuid, text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_member_portal_action(uuid, uuid, text, uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_profile_id uuid;
BEGIN
  IF COALESCE(NEW.raw_app_meta_data->>'provisioned_profile_id', '') = '' THEN
    RETURN NEW;
  END IF;

  BEGIN
    v_profile_id := (NEW.raw_app_meta_data->>'provisioned_profile_id')::uuid;
  EXCEPTION
    WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'Invalid provisioned profile reference.'
        USING ERRCODE = '22023';
  END;

  UPDATE public.profiles
  SET auth_user_id = NEW.id,
      portal_access_status = 'invited',
      updated_at = now()
  WHERE id = v_profile_id
    AND auth_user_id IS NULL
    AND portal_access_status = 'not_invited'
    AND record_status = 'active'
    AND branch_id IS NOT NULL
    AND lower(btrim(email)) = lower(btrim(COALESCE(NEW.email, '')));

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The requested directory person is unavailable for portal linking.'
      USING ERRCODE = '23505';
  END IF;

  RETURN NEW;
END;
$function$;
