-- BRANCH-LOC-001: Branch GPS Location Management & Event Location Integration
-- 1. Ensure church_branches and events store optional paired latitude/longitude coordinates.
-- 2. Enforce paired finite coordinates within valid WGS84 bounds (-90..90, -180..180).
-- 3. Extend create_church_branch and update_church_branch RPCs with optional p_latitude / p_longitude
--    while preserving all RBAC/district/HQ checks and unambiguous single signatures.

BEGIN;

ALTER TABLE public.church_branches
  ADD COLUMN IF NOT EXISTS latitude numeric(9,6),
  ADD COLUMN IF NOT EXISTS longitude numeric(9,6);

-- Clean any legacy single-sided coordinates before adding the paired constraint.
UPDATE public.church_branches
SET latitude = NULL,
    longitude = NULL
WHERE (latitude IS NULL) <> (longitude IS NULL);

DO $branch_constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.church_branches'::regclass
      AND conname = 'church_branches_latitude_range'
  ) THEN
    ALTER TABLE public.church_branches
      ADD CONSTRAINT church_branches_latitude_range
      CHECK (latitude IS NULL OR (latitude >= -90 AND latitude <= 90));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.church_branches'::regclass
      AND conname = 'church_branches_longitude_range'
  ) THEN
    ALTER TABLE public.church_branches
      ADD CONSTRAINT church_branches_longitude_range
      CHECK (longitude IS NULL OR (longitude >= -180 AND longitude <= 180));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.church_branches'::regclass
      AND conname = 'church_branches_coordinates_paired'
  ) THEN
    ALTER TABLE public.church_branches
      ADD CONSTRAINT church_branches_coordinates_paired
      CHECK (
        (latitude IS NULL AND longitude IS NULL)
        OR (latitude IS NOT NULL AND longitude IS NOT NULL)
      );
  END IF;
END;
$branch_constraints$;

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS latitude numeric(9,6),
  ADD COLUMN IF NOT EXISTS longitude numeric(9,6);

UPDATE public.events
SET latitude = NULL,
    longitude = NULL
WHERE (latitude IS NULL) <> (longitude IS NULL);

DO $event_constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.events'::regclass
      AND conname = 'events_latitude_range'
  ) THEN
    ALTER TABLE public.events
      ADD CONSTRAINT events_latitude_range
      CHECK (latitude IS NULL OR (latitude >= -90 AND latitude <= 90));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.events'::regclass
      AND conname = 'events_longitude_range'
  ) THEN
    ALTER TABLE public.events
      ADD CONSTRAINT events_longitude_range
      CHECK (longitude IS NULL OR (longitude >= -180 AND longitude <= 180));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.events'::regclass
      AND conname = 'events_coordinates_paired'
  ) THEN
    ALTER TABLE public.events
      ADD CONSTRAINT events_coordinates_paired
      CHECK (
        (latitude IS NULL AND longitude IS NULL)
        OR (latitude IS NOT NULL AND longitude IS NOT NULL)
      );
  END IF;
END;
$event_constraints$;

-- Replace canonical branch RPC signatures cleanly so PostgREST resolves without ambiguity.
DROP FUNCTION IF EXISTS public.create_church_branch(uuid, text, text, text, text, boolean, text, text);
DROP FUNCTION IF EXISTS public.update_church_branch(uuid, uuid, text, text, text, text, boolean);

CREATE OR REPLACE FUNCTION public.create_church_branch(
  p_district_id uuid DEFAULT NULL,
  p_name text DEFAULT NULL,
  p_address text DEFAULT NULL,
  p_city text DEFAULT NULL,
  p_state text DEFAULT NULL,
  p_is_main_branch boolean DEFAULT false,
  p_code text DEFAULT NULL,
  p_country text DEFAULT 'Sierra Leone',
  p_latitude double precision DEFAULT NULL,
  p_longitude double precision DEFAULT NULL
)
RETURNS public.church_branches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_profile_id uuid;
  v_branch public.church_branches;
  v_has_church_scope boolean;
  v_code text;
  v_prefix text;
  v_district_country text;
  v_lat numeric(9,6);
  v_lng numeric(9,6);
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.' USING ERRCODE = '42501';
  END IF;

  v_actor_profile_id := private.current_profile_id();
  IF v_actor_profile_id IS NULL THEN
    RAISE EXCEPTION 'An active linked church profile is required.' USING ERRCODE = '42501';
  END IF;

  v_has_church_scope := private.has_permission('manage_branches', NULL);

  IF p_district_id IS NULL THEN
    IF NOT v_has_church_scope THEN
      RAISE EXCEPTION 'Church-wide manage_branches permission is required to create standalone branches without a district.'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    SELECT d.country
    INTO v_district_country
    FROM public.districts AS d
    WHERE d.id = p_district_id AND d.status = 'active';

    IF NOT FOUND THEN
      RAISE EXCEPTION 'The selected district does not exist or is inactive.' USING ERRCODE = '23503';
    END IF;

    IF NOT v_has_church_scope AND NOT private.has_district_permission('manage_branches', p_district_id) THEN
      RAISE EXCEPTION 'You do not have permission to create branches in this district.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF COALESCE(p_is_main_branch, false) AND NOT v_has_church_scope THEN
    RAISE EXCEPTION 'Only church-wide administrators may designate a primary headquarters or main branch.'
      USING ERRCODE = '42501';
  END IF;

  IF NULLIF(pg_catalog.btrim(COALESCE(p_name, '')), '') IS NULL
    OR NULLIF(pg_catalog.btrim(COALESCE(p_address, '')), '') IS NULL
    OR NULLIF(pg_catalog.btrim(COALESCE(p_city, '')), '') IS NULL
    OR NULLIF(pg_catalog.btrim(COALESCE(p_state, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Branch name, address, city, and state/region are required.'
      USING ERRCODE = '22023';
  END IF;

  IF (p_latitude IS NULL) <> (p_longitude IS NULL) THEN
    RAISE EXCEPTION 'Both latitude and longitude must be provided together, or both left empty.'
      USING ERRCODE = '22023';
  END IF;

  IF p_latitude IS NOT NULL THEN
    IF p_latitude = 'NaN'::double precision
      OR p_latitude = 'Infinity'::double precision
      OR p_latitude = '-Infinity'::double precision
      OR p_latitude < -90
      OR p_latitude > 90 THEN
      RAISE EXCEPTION 'Latitude must be a finite number between -90 and 90.'
        USING ERRCODE = '22023';
    END IF;
    IF p_longitude = 'NaN'::double precision
      OR p_longitude = 'Infinity'::double precision
      OR p_longitude = '-Infinity'::double precision
      OR p_longitude < -180
      OR p_longitude > 180 THEN
      RAISE EXCEPTION 'Longitude must be a finite number between -180 and 180.'
        USING ERRCODE = '22023';
    END IF;
    v_lat := pg_catalog.round(p_latitude::numeric, 6);
    v_lng := pg_catalog.round(p_longitude::numeric, 6);
  ELSE
    v_lat := NULL;
    v_lng := NULL;
  END IF;

  v_code := NULLIF(pg_catalog.upper(pg_catalog.btrim(COALESCE(p_code, ''))), '');
  IF v_code IS NULL THEN
    v_prefix := COALESCE(
      NULLIF(pg_catalog.upper(pg_catalog.left(pg_catalog.regexp_replace(p_name, '[^A-Za-z0-9]+', '', 'g'), 4)), ''),
      'BR'
    );
    v_code := v_prefix || '-' || pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(gen_random_uuid()::text, '-', ''), 1, 6));
  END IF;

  -- Enforce strictly one active main/HQ branch within the target scope.
  IF COALESCE(p_is_main_branch, false) THEN
    IF p_district_id IS NOT NULL THEN
      UPDATE public.church_branches
      SET is_main_branch = false, updated_at = now()
      WHERE district_id = p_district_id
        AND is_main_branch = true;
    ELSE
      UPDATE public.church_branches
      SET is_main_branch = false, updated_at = now()
      WHERE district_id IS NULL
        AND is_main_branch = true;
    END IF;
  END IF;

  INSERT INTO public.church_branches (
    district_id, name, code, address, city, state_or_region, country, is_main_branch, latitude, longitude
  )
  VALUES (
    p_district_id,
    pg_catalog.btrim(p_name),
    v_code,
    pg_catalog.btrim(p_address),
    pg_catalog.btrim(p_city),
    pg_catalog.btrim(p_state),
    COALESCE(NULLIF(pg_catalog.btrim(COALESCE(p_country, '')), ''), v_district_country, 'Sierra Leone'),
    COALESCE(p_is_main_branch, false),
    v_lat,
    v_lng
  )
  RETURNING * INTO v_branch;

  RETURN v_branch;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_church_branch(
  p_branch_id uuid,
  p_district_id uuid DEFAULT NULL,
  p_name text DEFAULT NULL,
  p_address text DEFAULT NULL,
  p_city text DEFAULT NULL,
  p_state text DEFAULT NULL,
  p_is_main_branch boolean DEFAULT false,
  p_latitude double precision DEFAULT NULL,
  p_longitude double precision DEFAULT NULL
)
RETURNS public.church_branches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_profile_id uuid;
  v_existing public.church_branches;
  v_updated public.church_branches;
  v_has_church_scope boolean;
  v_next_is_main boolean;
  v_lat numeric(9,6);
  v_lng numeric(9,6);
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.' USING ERRCODE = '42501';
  END IF;

  v_actor_profile_id := private.current_profile_id();
  IF v_actor_profile_id IS NULL THEN
    RAISE EXCEPTION 'An active linked church profile is required.' USING ERRCODE = '42501';
  END IF;

  SELECT b.*
  INTO v_existing
  FROM public.church_branches AS b
  WHERE b.id = p_branch_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The selected branch does not exist.' USING ERRCODE = '23503';
  END IF;

  IF p_district_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.districts AS d WHERE d.id = p_district_id AND d.status = 'active'
  ) THEN
    RAISE EXCEPTION 'The selected district does not exist or is inactive.' USING ERRCODE = '23503';
  END IF;

  v_has_church_scope := private.has_permission('manage_branches', NULL);
  IF NOT v_has_church_scope THEN
    IF v_existing.district_id IS NULL OR p_district_id IS NULL THEN
      RAISE EXCEPTION 'Only church-wide administrators may manage standalone branches or attach/detach districts.'
        USING ERRCODE = '42501';
    END IF;
    IF NOT private.has_district_permission('manage_branches', v_existing.district_id)
      OR NOT private.has_district_permission('manage_branches', p_district_id) THEN
      RAISE EXCEPTION 'You do not have permission to update this branch or move it across districts.'
        USING ERRCODE = '42501';
    END IF;
    IF COALESCE(p_is_main_branch, false) IS DISTINCT FROM v_existing.is_main_branch THEN
      RAISE EXCEPTION 'Only church-wide administrators may change district HQ or main branch designation.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NULLIF(pg_catalog.btrim(COALESCE(p_name, '')), '') IS NULL
    OR NULLIF(pg_catalog.btrim(COALESCE(p_address, '')), '') IS NULL
    OR NULLIF(pg_catalog.btrim(COALESCE(p_city, '')), '') IS NULL
    OR NULLIF(pg_catalog.btrim(COALESCE(p_state, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Branch name, address, city, and state/region are required.'
      USING ERRCODE = '22023';
  END IF;

  IF (p_latitude IS NULL) <> (p_longitude IS NULL) THEN
    RAISE EXCEPTION 'Both latitude and longitude must be provided together, or both left empty.'
      USING ERRCODE = '22023';
  END IF;

  IF p_latitude IS NOT NULL THEN
    IF p_latitude = 'NaN'::double precision
      OR p_latitude = 'Infinity'::double precision
      OR p_latitude = '-Infinity'::double precision
      OR p_latitude < -90
      OR p_latitude > 90 THEN
      RAISE EXCEPTION 'Latitude must be a finite number between -90 and 90.'
        USING ERRCODE = '22023';
    END IF;
    IF p_longitude = 'NaN'::double precision
      OR p_longitude = 'Infinity'::double precision
      OR p_longitude = '-Infinity'::double precision
      OR p_longitude < -180
      OR p_longitude > 180 THEN
      RAISE EXCEPTION 'Longitude must be a finite number between -180 and 180.'
        USING ERRCODE = '22023';
    END IF;
    v_lat := pg_catalog.round(p_latitude::numeric, 6);
    v_lng := pg_catalog.round(p_longitude::numeric, 6);
  ELSE
    v_lat := NULL;
    v_lng := NULL;
  END IF;

  v_next_is_main := COALESCE(p_is_main_branch, false);

  -- Enforce strictly one active main/HQ branch in the target scope.
  IF v_next_is_main THEN
    IF p_district_id IS NOT NULL THEN
      UPDATE public.church_branches
      SET is_main_branch = false, updated_at = now()
      WHERE district_id = p_district_id
        AND id <> p_branch_id
        AND is_main_branch = true;
    ELSE
      UPDATE public.church_branches
      SET is_main_branch = false, updated_at = now()
      WHERE district_id IS NULL
        AND id <> p_branch_id
        AND is_main_branch = true;
    END IF;
  END IF;

  UPDATE public.church_branches
  SET
    district_id = p_district_id,
    name = pg_catalog.btrim(p_name),
    address = pg_catalog.btrim(p_address),
    city = pg_catalog.btrim(p_city),
    state_or_region = pg_catalog.btrim(p_state),
    is_main_branch = v_next_is_main,
    latitude = v_lat,
    longitude = v_lng,
    updated_at = now()
  WHERE id = p_branch_id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.create_church_branch(uuid, text, text, text, text, boolean, text, text, double precision, double precision) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_church_branch(uuid, uuid, text, text, text, text, boolean, double precision, double precision) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_church_branch(uuid, text, text, text, text, boolean, text, text, double precision, double precision) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_church_branch(uuid, uuid, text, text, text, text, boolean, double precision, double precision) TO authenticated;

COMMIT;
