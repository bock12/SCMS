-- CORE-EVT-001: short-lived rotating venue QR challenges for member check-in.
-- The QR token is returned once to the authorized event operator; only its SHA-256
-- digest is persisted. Browser GPS remains client-reported and is not hardware attestation.
BEGIN;

CREATE TABLE IF NOT EXISTS private.event_check_in_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  occurrence_date date NOT NULL,
  branch_id uuid REFERENCES public.church_branches(id) ON DELETE CASCADE,
  token_hash bytea NOT NULL,
  expires_at timestamptz NOT NULL,
  created_by_profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);

CREATE INDEX IF NOT EXISTS event_check_in_challenges_lookup_idx
  ON private.event_check_in_challenges (event_id, occurrence_date, expires_at DESC)
  WHERE revoked_at IS NULL;

REVOKE ALL ON TABLE private.event_check_in_challenges FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_event_check_in_challenge(
  p_event_id uuid,
  p_occurrence_date date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_actor public.profiles;
  v_event public.events;
  v_occurrence_date date;
  v_branch_id uuid;
  v_token text;
  v_expires_at timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'An authenticated session is required.' USING ERRCODE = '42501';
  END IF;

  v_actor_id := private.current_profile_id();
  SELECT * INTO v_actor FROM public.profiles
  WHERE id = v_actor_id AND record_status = 'active'
  FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'An active church profile is required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_event FROM public.events
  WHERE id = p_event_id AND status IN ('upcoming', 'ongoing')
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The event is not available for check-in.' USING ERRCODE = '23503';
  END IF;

  IF NOT private.can_manage_event_scope(v_event.event_level, v_event.branch_id, v_event.district_id) THEN
    RAISE EXCEPTION 'You do not have permission to create a check-in QR for this event.' USING ERRCODE = '42501';
  END IF;

  v_occurrence_date := COALESCE(p_occurrence_date, v_event.start_time::date);
  IF v_occurrence_date < v_event.start_time::date
    OR (v_event.recurrence_end_date IS NOT NULL AND v_occurrence_date > v_event.recurrence_end_date) THEN
    RAISE EXCEPTION 'The requested occurrence date is outside the event schedule.' USING ERRCODE = '22023';
  END IF;

  v_branch_id := v_event.branch_id;
  UPDATE private.event_check_in_challenges
  SET revoked_at = now()
  WHERE event_id = p_event_id
    AND occurrence_date = v_occurrence_date
    AND revoked_at IS NULL;

  -- Two UUIDs provide a 256-bit random bearer token without requiring pgcrypto.
  v_token := lower(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''));
  v_expires_at := now() + interval '90 seconds';

  INSERT INTO private.event_check_in_challenges (
    event_id, occurrence_date, branch_id, token_hash, expires_at, created_by_profile_id
  ) VALUES (
    p_event_id, v_occurrence_date, v_branch_id,
    sha256(convert_to(v_token, 'UTF8')), v_expires_at, v_actor_id
  );

  RETURN jsonb_build_object(
    'event_id', p_event_id,
    'occurrence_date', v_occurrence_date,
    'token', v_token,
    'expires_at', v_expires_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_event_check_in_challenge(uuid, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_event_check_in_challenge(uuid, date) TO authenticated;

-- Replace the five-argument API with a six-argument API. The old private
-- geofence-only routine is no longer directly executable by browser roles.
REVOKE ALL ON FUNCTION private.self_check_in_event_with_geofence(
  uuid, date, double precision, double precision, double precision
) FROM PUBLIC, anon, authenticated;
DROP FUNCTION IF EXISTS public.self_check_in_event(
  uuid, date, double precision, double precision, double precision
);

CREATE OR REPLACE FUNCTION private.self_check_in_event_with_challenge(
  p_event_id uuid,
  p_occurrence_date date,
  p_latitude double precision,
  p_longitude double precision,
  p_accuracy_meters double precision,
  p_challenge_token text
)
RETURNS public.event_registrations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_event public.events;
  v_actor public.profiles;
  v_occurrence_date date;
  v_branch_id uuid;
  v_challenge_id uuid;
BEGIN
  IF auth.uid() IS NULL OR private.current_profile_id() IS NULL THEN
    RAISE EXCEPTION 'An authenticated active church profile is required.' USING ERRCODE = '42501';
  END IF;

  IF p_challenge_token IS NULL
    OR p_challenge_token !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'Scan the current venue QR challenge before checking in.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_event FROM public.events
  WHERE id = p_event_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The event does not exist.' USING ERRCODE = '23503';
  END IF;

  SELECT * INTO v_actor FROM public.profiles
  WHERE id = private.current_profile_id();
  v_occurrence_date := COALESCE(p_occurrence_date, v_event.start_time::date);
  v_branch_id := v_event.branch_id;

  SELECT id INTO v_challenge_id
  FROM private.event_check_in_challenges
  WHERE event_id = p_event_id
    AND occurrence_date = v_occurrence_date
    AND branch_id IS NOT DISTINCT FROM v_branch_id
    AND token_hash = sha256(convert_to(p_challenge_token, 'UTF8'))
    AND expires_at > now()
    AND revoked_at IS NULL
  FOR UPDATE;

  IF v_challenge_id IS NULL THEN
    RAISE EXCEPTION 'This venue QR has expired or been replaced. Scan the latest QR and try again.' USING ERRCODE = '22023';
  END IF;

  RETURN private.self_check_in_event_with_geofence(
    p_event_id, p_occurrence_date, p_latitude, p_longitude, p_accuracy_meters
  );
END;
$$;

REVOKE ALL ON FUNCTION private.self_check_in_event_with_challenge(
  uuid, date, double precision, double precision, double precision, text
) FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.self_check_in_event_with_challenge(
  uuid, date, double precision, double precision, double precision, text
) TO authenticated;

CREATE OR REPLACE FUNCTION public.self_check_in_event(
  p_event_id uuid,
  p_occurrence_date date,
  p_latitude double precision,
  p_longitude double precision,
  p_accuracy_meters double precision,
  p_challenge_token text
)
RETURNS public.event_registrations
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT private.self_check_in_event_with_challenge(
    p_event_id, p_occurrence_date, p_latitude, p_longitude, p_accuracy_meters, p_challenge_token
  );
$$;

REVOKE ALL ON FUNCTION public.self_check_in_event(
  uuid, date, double precision, double precision, double precision, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.self_check_in_event(
  uuid, date, double precision, double precision, double precision, text
) TO authenticated;

COMMIT;
