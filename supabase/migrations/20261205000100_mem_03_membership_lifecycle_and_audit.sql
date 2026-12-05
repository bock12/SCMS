-- MEM-03: Membership lifecycle, archive semantics, hard-delete prevention,
-- and immutable audit logging across member directory writes.

-- 1. Synchronize profiles.record_status with profiles.membership_status.
-- Archived membership records always have record_status = 'archived';
-- all non-archived membership states (active, inactive, suspended, transferred)
-- retain record_status = 'active'.
UPDATE public.profiles
SET record_status = CASE
  WHEN membership_status = 'archived' THEN 'archived'
  ELSE 'active'
END
WHERE record_status IS DISTINCT FROM CASE
  WHEN membership_status = 'archived' THEN 'archived'
  ELSE 'active'
END;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_membership_record_status_sync;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_membership_record_status_sync
  CHECK ((membership_status = 'archived') = (record_status = 'archived'));

-- 2. Prohibit hard deletion of member directory records by application roles.
CREATE OR REPLACE FUNCTION private.prevent_profile_hard_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION 'Church member records cannot be deleted. Archive the membership record instead.'
      USING ERRCODE = '42501';
  END IF;

  RETURN OLD;
END;
$function$;

REVOKE ALL ON FUNCTION private.prevent_profile_hard_delete()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS prevent_profile_hard_delete ON public.profiles;
CREATE TRIGGER prevent_profile_hard_delete
  BEFORE DELETE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION private.prevent_profile_hard_delete();

-- 3. Update create_member_profile to keep record_status synchronized and emit
-- an immutable audit_logs entry on registration.
CREATE OR REPLACE FUNCTION public.create_member_profile(p_member jsonb)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor_profile_id uuid;
  v_branch_id uuid;
  v_first_name text;
  v_last_name text;
  v_email text;
  v_phone text;
  v_gender text;
  v_membership_date date;
  v_membership_status text;
  v_record_status text;
  v_is_baptized boolean;
  v_baptism_date date;
  v_baptized_by_profile_id uuid;
  v_baptized_by_name_snapshot text;
  v_date_of_birth date;
  v_marital_status text;
  v_marriage_date date;
  v_profile public.profiles;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication is required to create a member.'
      USING ERRCODE = '42501';
  END IF;

  v_actor_profile_id := private.current_profile_id();
  IF v_actor_profile_id IS NULL THEN
    RAISE EXCEPTION 'The authenticated user is not linked to a church profile.'
      USING ERRCODE = '42501';
  END IF;

  IF p_member IS NULL OR pg_catalog.jsonb_typeof(p_member) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Member details must be provided as a JSON object.'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_object_keys(p_member) AS supplied(key_name)
    WHERE supplied.key_name <> ALL (ARRAY[
      'first_name','last_name','branch_id','email','phone','gender','avatar_url',
      'membership_date','membership_status','is_baptized','baptism_date',
      'baptized_by_profile_id','baptized_by_name_snapshot','date_of_birth',
      'marital_status','marriage_date'
    ]::text[])
  ) THEN
    RAISE EXCEPTION 'Member details contain unsupported or protected fields.'
      USING ERRCODE = '22023';
  END IF;

  v_first_name := pg_catalog.btrim(COALESCE(p_member->>'first_name', ''));
  v_last_name := pg_catalog.btrim(COALESCE(p_member->>'last_name', ''));
  v_branch_id := NULLIF(p_member->>'branch_id', '')::uuid;
  v_membership_date := NULLIF(p_member->>'membership_date', '')::date;
  v_email := NULLIF(pg_catalog.lower(pg_catalog.btrim(COALESCE(p_member->>'email', ''))), '');
  v_phone := NULLIF(pg_catalog.btrim(COALESCE(p_member->>'phone', '')), '');
  v_gender := COALESCE(NULLIF(p_member->>'gender', ''), 'other');
  v_membership_status := COALESCE(NULLIF(p_member->>'membership_status', ''), 'active');
  v_is_baptized := COALESCE(NULLIF(p_member->>'is_baptized', '')::boolean, false);
  v_baptism_date := NULLIF(p_member->>'baptism_date', '')::date;
  v_baptized_by_profile_id := NULLIF(p_member->>'baptized_by_profile_id', '')::uuid;
  v_baptized_by_name_snapshot := NULLIF(pg_catalog.btrim(COALESCE(p_member->>'baptized_by_name_snapshot', '')), '');
  v_date_of_birth := NULLIF(p_member->>'date_of_birth', '')::date;
  v_marital_status := NULLIF(p_member->>'marital_status', '');
  v_marriage_date := NULLIF(p_member->>'marriage_date', '')::date;

  IF v_first_name = '' OR v_last_name = '' OR pg_catalog.length(v_first_name) > 120 OR pg_catalog.length(v_last_name) > 120 THEN
    RAISE EXCEPTION 'First name and last name are required and must not exceed 120 characters.'
      USING ERRCODE = '22023';
  END IF;

  IF v_branch_id IS NULL OR v_membership_date IS NULL THEN
    RAISE EXCEPTION 'A branch and valid membership date are required.'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.church_branches AS b
    WHERE b.id = v_branch_id AND b.status = 'active'
  ) THEN
    RAISE EXCEPTION 'The selected branch does not exist or is inactive.'
      USING ERRCODE = '23503';
  END IF;

  IF NOT private.has_permission('manage_members', v_branch_id) THEN
    RAISE EXCEPTION 'You do not have permission to create members in this branch.'
      USING ERRCODE = '42501';
  END IF;

  IF v_email IS NOT NULL AND v_email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'Enter a valid email address.'
      USING ERRCODE = '22023';
  END IF;

  IF v_gender NOT IN ('male', 'female', 'other') THEN
    RAISE EXCEPTION 'Invalid gender value.'
      USING ERRCODE = '22023';
  END IF;

  IF v_membership_status NOT IN ('active', 'inactive', 'suspended', 'archived') THEN
    RAISE EXCEPTION 'Invalid membership status. Transfers must use the member transfer workflow.'
      USING ERRCODE = '22023';
  END IF;

  IF v_marital_status IS NOT NULL AND v_marital_status NOT IN ('Single', 'Married', 'Widowed', 'Divorced') THEN
    RAISE EXCEPTION 'Invalid marital status.'
      USING ERRCODE = '22023';
  END IF;

  IF v_date_of_birth IS NOT NULL AND v_date_of_birth > CURRENT_DATE THEN
    RAISE EXCEPTION 'Date of birth cannot be in the future.'
      USING ERRCODE = '22023';
  END IF;

  IF NOT v_is_baptized AND v_baptism_date IS NOT NULL THEN
    RAISE EXCEPTION 'A baptism date cannot be set when the member is not baptized.'
      USING ERRCODE = '22023';
  END IF;

  IF v_marital_status IS DISTINCT FROM 'Married' THEN
    v_marriage_date := NULL;
  END IF;

  v_record_status := CASE
    WHEN v_membership_status = 'archived' THEN 'archived'
    ELSE 'active'
  END;

  PERFORM private.assert_unique_profile_contacts(v_email, v_phone, NULL);

  INSERT INTO public.profiles (
    branch_id, first_name, last_name, email, phone, gender, avatar_url,
    membership_date, membership_status, record_status, is_baptized, baptism_date,
    baptized_by_profile_id, baptized_by_name_snapshot, date_of_birth,
    marital_status, marriage_date
  ) VALUES (
    v_branch_id, v_first_name, v_last_name, v_email, v_phone, v_gender,
    NULLIF(p_member->>'avatar_url', ''), v_membership_date, v_membership_status,
    v_record_status, v_is_baptized, v_baptism_date, v_baptized_by_profile_id,
    v_baptized_by_name_snapshot, v_date_of_birth, v_marital_status, v_marriage_date
  )
  RETURNING * INTO v_profile;

  INSERT INTO public.audit_logs (
    actor_profile_id,
    action,
    entity_type,
    entity_id,
    branch_id,
    details
  ) VALUES (
    v_actor_profile_id,
    'member.profile.created',
    'member_profile',
    v_profile.id,
    v_profile.branch_id,
    pg_catalog.jsonb_build_object(
      'membership_status', v_profile.membership_status,
      'record_status', v_profile.record_status,
      'membership_date', v_profile.membership_date,
      'portal_access_status', v_profile.portal_access_status
    )
  );

  RETURN v_profile;
END;
$function$;

-- 4. Remove membership_status from generic update_member_profile and record
-- immutable edit audit logs. record_status and branch reassignment remain locked.
CREATE OR REPLACE FUNCTION public.update_member_profile(
  p_profile_id uuid,
  p_member jsonb
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor_profile_id uuid;
  v_existing public.profiles;
  v_candidate public.profiles;
  v_payload jsonb;
  v_profile public.profiles;
  v_changed_fields text[] := ARRAY[]::text[];
  v_changes jsonb := '{}'::jsonb;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication is required to update a member.'
      USING ERRCODE = '42501';
  END IF;

  v_actor_profile_id := private.current_profile_id();
  IF v_actor_profile_id IS NULL THEN
    RAISE EXCEPTION 'The authenticated user is not linked to a church profile.'
      USING ERRCODE = '42501';
  END IF;

  IF p_profile_id IS NULL OR p_member IS NULL OR pg_catalog.jsonb_typeof(p_member) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'A member ID and JSON object of member changes are required.'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_object_keys(p_member) AS supplied(key_name)
    WHERE supplied.key_name <> ALL (ARRAY[
      'first_name','last_name','branch_id','email','phone','gender','avatar_url',
      'membership_date','is_baptized','baptism_date',
      'baptized_by_profile_id','baptized_by_name_snapshot','date_of_birth',
      'marital_status','marriage_date'
    ]::text[])
  ) THEN
    RAISE EXCEPTION 'Member changes contain unsupported or protected fields.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_existing
  FROM public.profiles AS p
  WHERE p.id = p_profile_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member directory record not found.'
      USING ERRCODE = '23503';
  END IF;

  IF NOT private.has_permission('manage_members', v_existing.branch_id) THEN
    RAISE EXCEPTION 'You do not have permission to update this member in the assigned branch.'
      USING ERRCODE = '42501';
  END IF;

  v_payload := pg_catalog.to_jsonb(v_existing) || p_member;
  SELECT * INTO v_candidate
  FROM pg_catalog.jsonb_populate_record(v_existing, v_payload);

  IF v_candidate.branch_id IS DISTINCT FROM v_existing.branch_id THEN
    IF v_existing.branch_id IS NOT NULL THEN
      RAISE EXCEPTION 'A member branch can only be changed through the approved member transfer workflow.'
        USING ERRCODE = '42501';
    END IF;

    IF v_candidate.branch_id IS NOT NULL THEN
      IF NOT EXISTS (
        SELECT 1
        FROM public.church_branches AS b
        WHERE b.id = v_candidate.branch_id
          AND b.status = 'active'
      ) THEN
        RAISE EXCEPTION 'The selected branch does not exist or is inactive.'
          USING ERRCODE = '23503';
      END IF;

      IF NOT private.has_permission('manage_members', v_candidate.branch_id) THEN
        RAISE EXCEPTION 'You do not have permission to assign members to this branch.'
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  v_candidate.first_name := pg_catalog.btrim(COALESCE(v_candidate.first_name, ''));
  v_candidate.last_name := pg_catalog.btrim(COALESCE(v_candidate.last_name, ''));
  v_candidate.email := NULLIF(pg_catalog.lower(pg_catalog.btrim(COALESCE(v_candidate.email, ''))), '');
  v_candidate.phone := NULLIF(pg_catalog.btrim(COALESCE(v_candidate.phone, '')), '');

  IF v_candidate.first_name = '' OR v_candidate.last_name = ''
    OR pg_catalog.length(v_candidate.first_name) > 120
    OR pg_catalog.length(v_candidate.last_name) > 120 THEN
    RAISE EXCEPTION 'First name and last name are required and must not exceed 120 characters.'
      USING ERRCODE = '22023';
  END IF;

  IF v_candidate.email IS NOT NULL AND v_candidate.email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'Enter a valid email address.'
      USING ERRCODE = '22023';
  END IF;

  IF v_existing.auth_user_id IS NOT NULL AND v_candidate.email IS DISTINCT FROM v_existing.email THEN
    RAISE EXCEPTION 'A linked portal email must be changed through the portal account workflow.'
      USING ERRCODE = '42501';
  END IF;

  IF v_candidate.gender IS NOT NULL AND v_candidate.gender NOT IN ('male', 'female', 'other') THEN
    RAISE EXCEPTION 'Invalid gender value.'
      USING ERRCODE = '22023';
  END IF;

  IF v_candidate.marital_status IS NOT NULL
    AND v_candidate.marital_status NOT IN ('Single', 'Married', 'Widowed', 'Divorced') THEN
    RAISE EXCEPTION 'Invalid marital status.'
      USING ERRCODE = '22023';
  END IF;

  IF v_candidate.date_of_birth IS NOT NULL AND v_candidate.date_of_birth > CURRENT_DATE THEN
    RAISE EXCEPTION 'Date of birth cannot be in the future.'
      USING ERRCODE = '22023';
  END IF;

  IF NOT v_candidate.is_baptized AND v_candidate.baptism_date IS NOT NULL THEN
    RAISE EXCEPTION 'A baptism date cannot be set when the member is not baptized.'
      USING ERRCODE = '22023';
  END IF;

  IF NOT v_candidate.is_baptized THEN
    v_candidate.baptized_by_profile_id := NULL;
    v_candidate.baptized_by_name_snapshot := NULL;
  END IF;

  IF v_candidate.marital_status IS DISTINCT FROM 'Married' THEN
    v_candidate.marriage_date := NULL;
  END IF;

  PERFORM private.assert_unique_profile_contacts(v_candidate.email, v_candidate.phone, p_profile_id);

  UPDATE public.profiles
  SET
    branch_id = v_candidate.branch_id,
    first_name = v_candidate.first_name,
    last_name = v_candidate.last_name,
    email = v_candidate.email,
    phone = v_candidate.phone,
    gender = v_candidate.gender,
    avatar_url = v_candidate.avatar_url,
    membership_date = v_candidate.membership_date,
    is_baptized = v_candidate.is_baptized,
    baptism_date = v_candidate.baptism_date,
    baptized_by_profile_id = v_candidate.baptized_by_profile_id,
    baptized_by_name_snapshot = v_candidate.baptized_by_name_snapshot,
    date_of_birth = v_candidate.date_of_birth,
    marital_status = v_candidate.marital_status,
    marriage_date = v_candidate.marriage_date,
    updated_at = now()
  WHERE id = p_profile_id
  RETURNING * INTO v_profile;

  IF v_profile.branch_id IS DISTINCT FROM v_existing.branch_id THEN
    v_changed_fields := pg_catalog.array_append(v_changed_fields, 'branch_id');
    v_changes := v_changes || pg_catalog.jsonb_build_object(
      'branch_id', pg_catalog.jsonb_build_object('before', v_existing.branch_id, 'after', v_profile.branch_id)
    );
  END IF;
  IF v_profile.first_name IS DISTINCT FROM v_existing.first_name THEN
    v_changed_fields := pg_catalog.array_append(v_changed_fields, 'first_name');
    v_changes := v_changes || pg_catalog.jsonb_build_object(
      'first_name', pg_catalog.jsonb_build_object('before', v_existing.first_name, 'after', v_profile.first_name)
    );
  END IF;
  IF v_profile.last_name IS DISTINCT FROM v_existing.last_name THEN
    v_changed_fields := pg_catalog.array_append(v_changed_fields, 'last_name');
    v_changes := v_changes || pg_catalog.jsonb_build_object(
      'last_name', pg_catalog.jsonb_build_object('before', v_existing.last_name, 'after', v_profile.last_name)
    );
  END IF;
  IF v_profile.email IS DISTINCT FROM v_existing.email THEN
    v_changed_fields := pg_catalog.array_append(v_changed_fields, 'email');
    v_changes := v_changes || pg_catalog.jsonb_build_object(
      'email', pg_catalog.jsonb_build_object('before', v_existing.email, 'after', v_profile.email)
    );
  END IF;
  IF v_profile.phone IS DISTINCT FROM v_existing.phone THEN
    v_changed_fields := pg_catalog.array_append(v_changed_fields, 'phone');
    v_changes := v_changes || pg_catalog.jsonb_build_object(
      'phone', pg_catalog.jsonb_build_object('before', v_existing.phone, 'after', v_profile.phone)
    );
  END IF;
  IF v_profile.gender IS DISTINCT FROM v_existing.gender THEN
    v_changed_fields := pg_catalog.array_append(v_changed_fields, 'gender');
    v_changes := v_changes || pg_catalog.jsonb_build_object(
      'gender', pg_catalog.jsonb_build_object('before', v_existing.gender, 'after', v_profile.gender)
    );
  END IF;
  IF v_profile.avatar_url IS DISTINCT FROM v_existing.avatar_url THEN
    v_changed_fields := pg_catalog.array_append(v_changed_fields, 'avatar_url');
    v_changes := v_changes || pg_catalog.jsonb_build_object(
      'avatar_url', pg_catalog.jsonb_build_object('changed', true)
    );
  END IF;
  IF v_profile.membership_date IS DISTINCT FROM v_existing.membership_date THEN
    v_changed_fields := pg_catalog.array_append(v_changed_fields, 'membership_date');
    v_changes := v_changes || pg_catalog.jsonb_build_object(
      'membership_date', pg_catalog.jsonb_build_object('before', v_existing.membership_date, 'after', v_profile.membership_date)
    );
  END IF;
  IF v_profile.is_baptized IS DISTINCT FROM v_existing.is_baptized THEN
    v_changed_fields := pg_catalog.array_append(v_changed_fields, 'is_baptized');
    v_changes := v_changes || pg_catalog.jsonb_build_object(
      'is_baptized', pg_catalog.jsonb_build_object('before', v_existing.is_baptized, 'after', v_profile.is_baptized)
    );
  END IF;
  IF v_profile.baptism_date IS DISTINCT FROM v_existing.baptism_date THEN
    v_changed_fields := pg_catalog.array_append(v_changed_fields, 'baptism_date');
    v_changes := v_changes || pg_catalog.jsonb_build_object(
      'baptism_date', pg_catalog.jsonb_build_object('before', v_existing.baptism_date, 'after', v_profile.baptism_date)
    );
  END IF;
  IF v_profile.baptized_by_name_snapshot IS DISTINCT FROM v_existing.baptized_by_name_snapshot THEN
    v_changed_fields := pg_catalog.array_append(v_changed_fields, 'baptized_by_name_snapshot');
    v_changes := v_changes || pg_catalog.jsonb_build_object(
      'baptized_by_name_snapshot', pg_catalog.jsonb_build_object('before', v_existing.baptized_by_name_snapshot, 'after', v_profile.baptized_by_name_snapshot)
    );
  END IF;
  IF v_profile.date_of_birth IS DISTINCT FROM v_existing.date_of_birth THEN
    v_changed_fields := pg_catalog.array_append(v_changed_fields, 'date_of_birth');
    v_changes := v_changes || pg_catalog.jsonb_build_object(
      'date_of_birth', pg_catalog.jsonb_build_object('before', v_existing.date_of_birth, 'after', v_profile.date_of_birth)
    );
  END IF;
  IF v_profile.marital_status IS DISTINCT FROM v_existing.marital_status THEN
    v_changed_fields := pg_catalog.array_append(v_changed_fields, 'marital_status');
    v_changes := v_changes || pg_catalog.jsonb_build_object(
      'marital_status', pg_catalog.jsonb_build_object('before', v_existing.marital_status, 'after', v_profile.marital_status)
    );
  END IF;
  IF v_profile.marriage_date IS DISTINCT FROM v_existing.marriage_date THEN
    v_changed_fields := pg_catalog.array_append(v_changed_fields, 'marriage_date');
    v_changes := v_changes || pg_catalog.jsonb_build_object(
      'marriage_date', pg_catalog.jsonb_build_object('before', v_existing.marriage_date, 'after', v_profile.marriage_date)
    );
  END IF;

  INSERT INTO public.audit_logs (
    actor_profile_id,
    action,
    entity_type,
    entity_id,
    branch_id,
    details
  ) VALUES (
    v_actor_profile_id,
    'member.profile.updated',
    'member_profile',
    v_profile.id,
    v_profile.branch_id,
    pg_catalog.jsonb_build_object(
      'changed_fields', pg_catalog.to_jsonb(v_changed_fields),
      'changes', v_changes
    )
  );

  RETURN v_profile;
END;
$function$;

-- 5. Dedicated membership lifecycle transition RPC.
-- Strictly decouples church membership lifecycle (membership_status + record_status)
-- from portal login access (auth_user_id + portal_access_status), branch transfers,
-- and system role assignments.
CREATE OR REPLACE FUNCTION public.update_member_membership_status(
  p_profile_id uuid,
  p_membership_status text,
  p_reason text DEFAULT NULL,
  p_effective_date date DEFAULT NULL
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor_profile_id uuid;
  v_existing public.profiles;
  v_profile public.profiles;
  v_next_status text;
  v_next_record_status text;
  v_reason text;
  v_effective_date date;
  v_audit_action text;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication is required to update membership status.'
      USING ERRCODE = '42501';
  END IF;

  v_actor_profile_id := private.current_profile_id();
  IF v_actor_profile_id IS NULL THEN
    RAISE EXCEPTION 'The authenticated user is not linked to a church profile.'
      USING ERRCODE = '42501';
  END IF;

  IF p_profile_id IS NULL THEN
    RAISE EXCEPTION 'A member ID is required.'
      USING ERRCODE = '22023';
  END IF;

  v_next_status := NULLIF(pg_catalog.lower(pg_catalog.btrim(COALESCE(p_membership_status, ''))), '');
  IF v_next_status IS NULL OR v_next_status NOT IN ('active', 'inactive', 'suspended', 'transferred', 'archived') THEN
    RAISE EXCEPTION 'Invalid membership status.'
      USING ERRCODE = '22023';
  END IF;

  IF v_next_status = 'transferred' THEN
    RAISE EXCEPTION 'Member transfers must use the approved member transfer workflow.'
      USING ERRCODE = '42501';
  END IF;

  v_reason := NULLIF(pg_catalog.btrim(COALESCE(p_reason, '')), '');
  IF v_reason IS NOT NULL AND pg_catalog.length(v_reason) > 500 THEN
    RAISE EXCEPTION 'Membership status reason must not exceed 500 characters.'
      USING ERRCODE = '22023';
  END IF;

  v_effective_date := COALESCE(p_effective_date, CURRENT_DATE);
  IF v_effective_date > CURRENT_DATE THEN
    RAISE EXCEPTION 'Effective date cannot be in the future.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_existing
  FROM public.profiles AS p
  WHERE p.id = p_profile_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member directory record not found.'
      USING ERRCODE = '23503';
  END IF;

  IF NOT private.has_permission('manage_members', v_existing.branch_id) THEN
    RAISE EXCEPTION 'You do not have permission to manage membership lifecycle in this branch.'
      USING ERRCODE = '42501';
  END IF;

  IF v_existing.membership_status = v_next_status THEN
    RAISE EXCEPTION 'Member is already in the % membership status.', v_next_status
      USING ERRCODE = '22023';
  END IF;

  IF v_existing.membership_status = 'archived' THEN
    IF v_next_status NOT IN ('active', 'inactive') THEN
      RAISE EXCEPTION 'Archived membership records must be restored to active or inactive before other transitions.'
        USING ERRCODE = '22023';
    END IF;
    IF v_reason IS NULL THEN
      RAISE EXCEPTION 'A reason is required when restoring an archived membership record.'
        USING ERRCODE = '22023';
    END IF;
    -- Ensure restoring the archived profile cannot reintroduce duplicate active contacts.
    PERFORM private.assert_unique_profile_contacts(v_existing.email, v_existing.phone, p_profile_id);
  ELSIF v_existing.membership_status = 'transferred' THEN
    IF v_next_status NOT IN ('active', 'inactive', 'archived') THEN
      RAISE EXCEPTION 'Transferred members must be restored to active or inactive before suspension.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF v_next_status IN ('suspended', 'archived') AND v_reason IS NULL THEN
    RAISE EXCEPTION 'A reason is required when suspending or archiving a membership record.'
      USING ERRCODE = '22023';
  END IF;

  v_next_record_status := CASE
    WHEN v_next_status = 'archived' THEN 'archived'
    ELSE 'active'
  END;

  UPDATE public.profiles
  SET
    membership_status = v_next_status,
    record_status = v_next_record_status,
    updated_at = now()
  WHERE id = p_profile_id
  RETURNING * INTO v_profile;

  v_audit_action := CASE
    WHEN v_next_status = 'archived' THEN 'member.membership_status.archived'
    WHEN v_existing.membership_status = 'archived' THEN 'member.membership_status.restored'
    ELSE 'member.membership_status.updated'
  END;

  INSERT INTO public.audit_logs (
    actor_profile_id,
    action,
    entity_type,
    entity_id,
    branch_id,
    details
  ) VALUES (
    v_actor_profile_id,
    v_audit_action,
    'member_profile',
    v_profile.id,
    v_profile.branch_id,
    pg_catalog.jsonb_build_object(
      'previous_status', v_existing.membership_status,
      'new_status', v_profile.membership_status,
      'previous_record_status', v_existing.record_status,
      'new_record_status', v_profile.record_status,
      'reason', v_reason,
      'effective_date', v_effective_date,
      'portal_access_status_preserved', v_profile.portal_access_status
    )
  );

  RETURN v_profile;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_member_profile(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_member_profile(uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_member_membership_status(uuid, text, text, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_member_profile(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_member_profile(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_member_membership_status(uuid, text, text, date) TO authenticated;
