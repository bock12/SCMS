-- CORE-EVT-001: database-owned geofence radius and server-side distance enforcement.
-- Browser coordinates remain client-reported and can be spoofed; this is not hardware attestation.
BEGIN;

-- The geofence API only needs the branch coordinate columns. Keep this migration
-- independently replayable in the fresh-install test harness without replacing
-- the separate branch-management RPC signatures from BRANCH-LOC-001.
ALTER TABLE public.church_branches
  ADD COLUMN IF NOT EXISTS latitude numeric(9,6),
  ADD COLUMN IF NOT EXISTS longitude numeric(9,6);

DO $branch_gps_constraints$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.church_branches'::regclass AND conname = 'church_branches_latitude_range') THEN
    ALTER TABLE public.church_branches ADD CONSTRAINT church_branches_latitude_range
      CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.church_branches'::regclass AND conname = 'church_branches_longitude_range') THEN
    ALTER TABLE public.church_branches ADD CONSTRAINT church_branches_longitude_range
      CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.church_branches'::regclass AND conname = 'church_branches_coordinates_paired') THEN
    ALTER TABLE public.church_branches ADD CONSTRAINT church_branches_coordinates_paired
      CHECK ((latitude IS NULL AND longitude IS NULL) OR (latitude IS NOT NULL AND longitude IS NOT NULL));
  END IF;
END;
$branch_gps_constraints$;

ALTER TABLE public.church_branches
  ADD COLUMN IF NOT EXISTS geofence_radius_meters integer NOT NULL DEFAULT 250;

ALTER TABLE public.church_branches
  DROP CONSTRAINT IF EXISTS church_branches_geofence_radius_range;
ALTER TABLE public.church_branches
  ADD CONSTRAINT church_branches_geofence_radius_range
  CHECK (geofence_radius_meters BETWEEN 50 AND 500);

CREATE OR REPLACE FUNCTION public.set_branch_geofence_radius(
  p_branch_id uuid,
  p_radius_meters integer
)
RETURNS public.church_branches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch public.church_branches;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR private.current_profile_id() IS NULL THEN
    RAISE EXCEPTION 'An authenticated active church profile is required.' USING ERRCODE = '42501';
  END IF;
  IF p_radius_meters IS NULL OR p_radius_meters NOT BETWEEN 50 AND 500 THEN
    RAISE EXCEPTION 'Geofence radius must be between 50 and 500 metres.' USING ERRCODE = '22023';
  END IF;

  SELECT b.* INTO v_branch
  FROM public.church_branches b
  WHERE b.id = p_branch_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The selected branch does not exist.' USING ERRCODE = '23503';
  END IF;
  IF NOT private.has_permission('manage_branches', p_branch_id) THEN
    RAISE EXCEPTION 'You do not have permission to manage this branch geofence.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.church_branches
  SET geofence_radius_meters = p_radius_meters, updated_at = now()
  WHERE id = p_branch_id
  RETURNING * INTO v_branch;
  RETURN v_branch;
END;
$$;

REVOKE ALL ON FUNCTION public.set_branch_geofence_radius(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_branch_geofence_radius(uuid, integer) TO authenticated;

-- Remove the old two-argument public entry point and prevent callers from bypassing
-- the new location validation by invoking the private two-argument implementation.
DROP FUNCTION IF EXISTS public.self_check_in_event(uuid, date);
REVOKE ALL ON FUNCTION private.self_check_in_event(uuid, date) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.self_check_in_event_with_geofence(
  p_event_id uuid,
  p_occurrence_date date,
  p_latitude double precision,
  p_longitude double precision,
  p_accuracy_meters double precision
)
RETURNS public.event_registrations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_event public.events;
  v_branch public.church_branches;
  v_venue_lat double precision;
  v_venue_lng double precision;
  v_radius integer;
  v_distance double precision;
  v_lat_delta double precision;
  v_lng_delta double precision;
  v_a double precision;
BEGIN
  IF p_latitude IS NULL OR p_longitude IS NULL OR p_accuracy_meters IS NULL
    OR p_latitude IN ('NaN'::double precision, 'Infinity'::double precision, '-Infinity'::double precision)
    OR p_longitude IN ('NaN'::double precision, 'Infinity'::double precision, '-Infinity'::double precision)
    OR p_accuracy_meters IN ('NaN'::double precision, 'Infinity'::double precision, '-Infinity'::double precision)
    OR p_latitude NOT BETWEEN -90 AND 90
    OR p_longitude NOT BETWEEN -180 AND 180
    OR p_accuracy_meters <= 0 OR p_accuracy_meters > 100 THEN
    RAISE EXCEPTION 'A valid device location with accuracy of 100 metres or better is required.' USING ERRCODE = '22023';
  END IF;

  SELECT e.* INTO v_event
  FROM public.events e
  WHERE e.id = p_event_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The event does not exist.' USING ERRCODE = '23503';
  END IF;

  v_venue_lat := v_event.latitude;
  v_venue_lng := v_event.longitude;
  v_radius := 250;

  IF v_event.branch_id IS NOT NULL THEN
    SELECT b.* INTO v_branch
    FROM public.church_branches b
    WHERE b.id = v_event.branch_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The event hosting branch could not be found.' USING ERRCODE = '23503';
    END IF;
    v_radius := v_branch.geofence_radius_meters;
    IF v_venue_lat IS NULL OR v_venue_lng IS NULL THEN
      v_venue_lat := v_branch.latitude;
      v_venue_lng := v_branch.longitude;
    END IF;
  END IF;

  IF v_venue_lat IS NULL OR v_venue_lng IS NULL THEN
    RAISE EXCEPTION 'GPS check-in is unavailable because no event or branch venue coordinates are configured.' USING ERRCODE = '22023';
  END IF;

  -- Haversine distance in metres; clamp the intermediate value for floating-point safety.
  v_lat_delta := radians(p_latitude - v_venue_lat);
  v_lng_delta := radians(p_longitude - v_venue_lng);
  v_a := power(sin(v_lat_delta / 2), 2)
    + cos(radians(v_venue_lat)) * cos(radians(p_latitude))
    * power(sin(v_lng_delta / 2), 2);
  v_a := greatest(0, least(1, v_a));
  v_distance := 6371008.8 * 2 * asin(sqrt(v_a));

  -- Require the reported uncertainty circle to fit inside the configured radius.
  IF v_distance + p_accuracy_meters > v_radius THEN
    RAISE EXCEPTION 'Your reported location is outside the configured % metre check-in radius (distance %.1f m, accuracy ±%.1f m).',
      v_radius, v_distance, p_accuracy_meters USING ERRCODE = '22023';
  END IF;

  RETURN private.self_check_in_event(p_event_id, p_occurrence_date);
END;
$$;

REVOKE ALL ON FUNCTION private.self_check_in_event_with_geofence(uuid, date, double precision, double precision, double precision)
  FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.self_check_in_event_with_geofence(uuid, date, double precision, double precision, double precision)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.self_check_in_event(
  p_event_id uuid,
  p_occurrence_date date,
  p_latitude double precision,
  p_longitude double precision,
  p_accuracy_meters double precision
)
RETURNS public.event_registrations
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT private.self_check_in_event_with_geofence(
    p_event_id, p_occurrence_date, p_latitude, p_longitude, p_accuracy_meters
  );
$$;

REVOKE ALL ON FUNCTION public.self_check_in_event(uuid, date, double precision, double precision, double precision)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.self_check_in_event(uuid, date, double precision, double precision, double precision)
  TO authenticated;

COMMIT;
