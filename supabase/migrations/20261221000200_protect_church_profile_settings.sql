-- CHURCH-PROFILE-001: persist church profile settings through a permission-checked RPC.
-- Church-wide profile values live in church_settings; campus contact/location/geofence
-- values are synchronized to the active main branch in the same transaction.
BEGIN;

CREATE OR REPLACE FUNCTION public.update_church_profile_settings(p_profile jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_actor_profile_id uuid;
  v_settings public.church_settings%ROWTYPE;
  v_branch public.church_branches%ROWTYPE;
  v_name text;
  v_subtitle text;
  v_pastor text;
  v_email text;
  v_phone text;
  v_address text;
  v_city text;
  v_country text;
  v_logo text;
  v_website text;
  v_mission text;
  v_primary_color text;
  v_secondary_color text;
  v_currency text;
  v_timezone text;
  v_date_format text;
  v_notes text;
  v_service_times jsonb;
  v_latitude double precision;
  v_longitude double precision;
  v_radius integer;
  v_main_branch_count integer;
  v_invalid_service_time boolean;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.' USING ERRCODE = '42501';
  END IF;

  v_actor_profile_id := private.current_profile_id();
  IF v_actor_profile_id IS NULL
     OR NOT private.has_permission('manage_branches', NULL) THEN
    RAISE EXCEPTION 'Church-wide manage_branches permission is required to update church profile settings.'
      USING ERRCODE = '42501';
  END IF;

  IF p_profile IS NULL OR jsonb_typeof(p_profile) <> 'object' THEN
    RAISE EXCEPTION 'Church profile payload must be a JSON object.' USING ERRCODE = '22023';
  END IF;

  SELECT s.* INTO v_settings
  FROM public.church_settings AS s
  WHERE s.id = 1
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Initial church setup must be completed before editing the church profile.'
      USING ERRCODE = '55000';
  END IF;

  SELECT count(*)::integer INTO v_main_branch_count
  FROM public.church_branches AS b
  WHERE b.is_main_branch = true AND b.status = 'active';
  IF v_main_branch_count <> 1 THEN
    RAISE EXCEPTION 'Exactly one active main branch is required before editing the church profile.'
      USING ERRCODE = '55000';
  END IF;

  SELECT b.* INTO v_branch
  FROM public.church_branches AS b
  WHERE b.is_main_branch = true AND b.status = 'active'
  FOR UPDATE;

  v_name := CASE WHEN p_profile ? 'name'
    THEN NULLIF(pg_catalog.btrim(p_profile->>'name'), '')
    ELSE v_settings.church_name END;
  v_subtitle := CASE WHEN p_profile ? 'subtle_title'
    THEN NULLIF(pg_catalog.btrim(p_profile->>'subtle_title'), '')
    ELSE v_settings.subtitle END;
  v_pastor := CASE WHEN p_profile ? 'senior_pastor'
    THEN NULLIF(pg_catalog.btrim(p_profile->>'senior_pastor'), '')
    ELSE v_settings.senior_pastor_name END;
  v_email := CASE WHEN p_profile ? 'email'
    THEN NULLIF(pg_catalog.lower(pg_catalog.btrim(p_profile->>'email')), '')
    ELSE v_settings.email END;
  v_phone := CASE WHEN p_profile ? 'phone'
    THEN NULLIF(pg_catalog.btrim(p_profile->>'phone'), '')
    ELSE v_settings.phone END;
  v_address := CASE WHEN p_profile ? 'address'
    THEN NULLIF(pg_catalog.btrim(p_profile->>'address'), '')
    ELSE v_settings.address END;
  v_city := CASE WHEN p_profile ? 'city'
    THEN NULLIF(pg_catalog.btrim(p_profile->>'city'), '')
    ELSE v_settings.city END;
  v_country := CASE WHEN p_profile ? 'state_country'
    THEN COALESCE(NULLIF(pg_catalog.btrim(p_profile->>'state_country'), ''), 'Sierra Leone')
    ELSE v_settings.country END;
  v_logo := CASE WHEN p_profile ? 'logo_url'
    THEN NULLIF(pg_catalog.btrim(p_profile->>'logo_url'), '')
    ELSE v_settings.logo_url END;
  v_website := CASE WHEN p_profile ? 'website'
    THEN NULLIF(pg_catalog.btrim(p_profile->>'website'), '')
    ELSE v_settings.website_url END;
  v_mission := CASE WHEN p_profile ? 'mission_statement'
    THEN NULLIF(pg_catalog.btrim(p_profile->>'mission_statement'), '')
    ELSE v_settings.mission END;
  v_primary_color := CASE WHEN p_profile ? 'primary_color'
    THEN NULLIF(pg_catalog.btrim(p_profile->>'primary_color'), '')
    ELSE v_settings.primary_color END;
  v_secondary_color := CASE WHEN p_profile ? 'secondary_color'
    THEN NULLIF(pg_catalog.btrim(p_profile->>'secondary_color'), '')
    ELSE v_settings.secondary_color END;
  v_currency := CASE WHEN p_profile ? 'base_currency_code'
    THEN pg_catalog.upper(pg_catalog.btrim(p_profile->>'base_currency_code'))
    ELSE pg_catalog.upper(v_settings.base_currency_code::text) END;
  v_timezone := CASE WHEN p_profile ? 'timezone'
    THEN pg_catalog.btrim(p_profile->>'timezone')
    ELSE v_settings.timezone END;
  v_date_format := CASE WHEN p_profile ? 'date_format'
    THEN pg_catalog.btrim(p_profile->>'date_format')
    ELSE v_settings.date_format END;
  v_notes := CASE WHEN p_profile ? 'regional_structure_notes'
    THEN NULLIF(pg_catalog.btrim(p_profile->>'regional_structure_notes'), '')
    ELSE v_settings.regional_structure_notes END;
  v_service_times := CASE WHEN p_profile ? 'service_times'
    THEN p_profile->'service_times'
    ELSE v_settings.service_times END;

  IF v_name IS NULL OR pg_catalog.length(v_name) NOT BETWEEN 2 AND 160
     OR pg_catalog.length(COALESCE(v_subtitle, '')) > 160
     OR pg_catalog.length(COALESCE(v_pastor, '')) > 120
     OR pg_catalog.length(COALESCE(v_email, '')) > 160
     OR (v_email IS NOT NULL AND v_email !~ '^[^@[:space:]<>]+@[^@[:space:]<>]+\.[^@[:space:]<>]{2,}$')
     OR pg_catalog.length(COALESCE(v_phone, '')) > 40
     OR pg_catalog.length(COALESCE(v_address, '')) > 300
     OR pg_catalog.length(COALESCE(v_city, '')) > 120
     OR pg_catalog.length(v_country) > 120
     OR pg_catalog.length(COALESCE(v_mission, '')) > 1000
     OR pg_catalog.length(COALESCE(v_notes, '')) > 1000 THEN
    RAISE EXCEPTION 'Church profile text fields are invalid or exceed their allowed lengths.'
      USING ERRCODE = '22023';
  END IF;

  IF v_logo IS NOT NULL
     AND v_logo !~* '^https://[a-z0-9.-]+(:[0-9]{1,5})?(/[^[:space:]<>"]*)?$'
     AND v_logo !~ '^/storage/v1/object/public/scms-public-branding/[A-Za-z0-9_./-]+$' THEN
    RAISE EXCEPTION 'Church logo must be a trusted HTTPS URL or a public branding bucket path.'
      USING ERRCODE = '22023';
  END IF;

  IF v_website IS NOT NULL
     AND v_website !~* '^https://[a-z0-9.-]+(:[0-9]{1,5})?(/[^[:space:]<>"]*)?$' THEN
    RAISE EXCEPTION 'Church website must be a valid HTTPS URL.'
      USING ERRCODE = '22023';
  END IF;

  IF (v_primary_color IS NOT NULL AND v_primary_color !~ '^#[0-9A-Fa-f]{6}$')
     OR (v_secondary_color IS NOT NULL AND v_secondary_color !~ '^#[0-9A-Fa-f]{6}$') THEN
    RAISE EXCEPTION 'Church theme colors must be six-digit hexadecimal colors.'
      USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(v_service_times) <> 'array'
     OR jsonb_array_length(v_service_times) > 20 THEN
    RAISE EXCEPTION 'Service times must be an array containing at most 20 entries.'
      USING ERRCODE = '22023';
  END IF;
  SELECT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_service_times) AS item(value)
    WHERE jsonb_typeof(item.value) <> 'string'
       OR pg_catalog.length(pg_catalog.btrim(item.value #>> '{}')) > 200
  ) INTO v_invalid_service_time;
  IF v_invalid_service_time THEN
    RAISE EXCEPTION 'Each service time must be text no longer than 200 characters.'
      USING ERRCODE = '22023';
  END IF;

  IF v_currency !~ '^[A-Z]{3}$'
     OR NOT EXISTS (
       SELECT 1 FROM public.currencies AS c
       WHERE c.code = v_currency AND c.is_active = true
     ) THEN
    RAISE EXCEPTION 'Select an active supported ISO currency.'
      USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.length(v_timezone) > 80
     OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names AS tz WHERE tz.name = v_timezone) THEN
    RAISE EXCEPTION 'Select a valid IANA timezone.'
      USING ERRCODE = '22023';
  END IF;
  IF v_date_format NOT IN ('DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD') THEN
    RAISE EXCEPTION 'Date format is not supported.' USING ERRCODE = '22023';
  END IF;

  v_latitude := CASE WHEN p_profile ? 'latitude'
    THEN NULLIF(p_profile->>'latitude', '')::double precision
    ELSE v_branch.latitude::double precision END;
  v_longitude := CASE WHEN p_profile ? 'longitude'
    THEN NULLIF(p_profile->>'longitude', '')::double precision
    ELSE v_branch.longitude::double precision END;
  v_radius := CASE WHEN p_profile ? 'geofence_radius_meters'
    THEN (p_profile->>'geofence_radius_meters')::integer
    ELSE v_branch.geofence_radius_meters END;

  IF (v_latitude IS NULL) <> (v_longitude IS NULL)
     OR (v_latitude IS NOT NULL AND (
       v_latitude IN ('NaN'::double precision, 'Infinity'::double precision, '-Infinity'::double precision)
       OR v_longitude IN ('NaN'::double precision, 'Infinity'::double precision, '-Infinity'::double precision)
       OR v_latitude < -90 OR v_latitude > 90
       OR v_longitude < -180 OR v_longitude > 180
     )) THEN
    RAISE EXCEPTION 'Latitude and longitude must be a valid coordinate pair.'
      USING ERRCODE = '22023';
  END IF;
  IF v_radius NOT BETWEEN 50 AND 500 THEN
    RAISE EXCEPTION 'Geofence radius must be between 50 and 500 metres.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.church_settings
  SET church_name = v_name,
      subtitle = v_subtitle,
      senior_pastor_name = v_pastor,
      email = v_email,
      phone = v_phone,
      address = v_address,
      city = v_city,
      country = v_country,
      logo_url = v_logo,
      website_url = v_website,
      mission = v_mission,
      primary_color = v_primary_color,
      secondary_color = v_secondary_color,
      service_times = v_service_times,
      base_currency_code = v_currency,
      timezone = v_timezone,
      date_format = v_date_format,
      regional_structure_notes = v_notes,
      updated_at = now()
  WHERE id = 1
  RETURNING * INTO v_settings;

  UPDATE public.church_branches
  SET address = v_address,
      city = v_city,
      country = v_country,
      phone = v_phone,
      email = v_email,
      latitude = v_latitude,
      longitude = v_longitude,
      geofence_radius_meters = v_radius,
      pastor_name = v_pastor,
      updated_at = now()
  WHERE id = v_branch.id
  RETURNING * INTO v_branch;

  INSERT INTO public.audit_logs (
    actor_profile_id, action, entity_type, entity_id, branch_id, details
  ) VALUES (
    v_actor_profile_id,
    'update',
    'church_profile',
    v_branch.id,
    v_branch.id,
    jsonb_build_object(
      'changed_fields',
      COALESCE(
        (SELECT jsonb_agg(k ORDER BY k) FROM jsonb_object_keys(p_profile) AS k),
        '[]'::jsonb
      )
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'church_settings', to_jsonb(v_settings),
    'main_branch', to_jsonb(v_branch)
  );
END;
$fn$;

REVOKE ALL ON FUNCTION public.update_church_profile_settings(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_church_profile_settings(jsonb) TO authenticated;

COMMIT;
