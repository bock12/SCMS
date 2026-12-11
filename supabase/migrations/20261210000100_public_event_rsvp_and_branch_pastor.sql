-- PUBLIC-RSVP-001 & BRANCH-PASTOR-001:
-- 1. Enable public visitor RSVPs on upcoming/ongoing events via a privacy-safe SECURITY DEFINER RPC.
-- 2. Extend church_branches with public Branch Pastor profile and contact details.

BEGIN;

-- 1. Prevent duplicate non-cancelled email RSVPs for the same event
CREATE UNIQUE INDEX IF NOT EXISTS event_registrations_one_active_email_per_event
  ON public.event_registrations (event_id, lower(pg_catalog.btrim(email)))
  WHERE email IS NOT NULL AND pg_catalog.length(pg_catalog.btrim(email)) > 0 AND status <> 'cancelled';

-- Keep direct table access locked down for anon visitors (RPC-only RSVP insert, zero PII leakage)
REVOKE ALL ON public.event_registrations FROM anon;

CREATE OR REPLACE FUNCTION public.submit_public_event_rsvp(
  p_event_id uuid,
  p_full_name text,
  p_email text,
  p_phone text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_event public.events;
  v_full_name text := pg_catalog.btrim(coalesce(p_full_name, ''));
  v_email text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_email, '')));
  v_phone text := nullif(pg_catalog.btrim(coalesce(p_phone, '')), '');
  v_active_count integer := 0;
  v_effective_count integer := 0;
  v_status text := 'confirmed';
  v_new_registered_count integer := 0;
  v_reg public.event_registrations;
BEGIN
  IF p_event_id IS NULL THEN
    RAISE EXCEPTION 'Select an event before submitting an RSVP.' USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.length(v_full_name) < 2 OR pg_catalog.length(v_full_name) > 120 THEN
    RAISE EXCEPTION 'Please enter your full name (2 to 120 characters).' USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.length(v_email) < 5 OR pg_catalog.length(v_email) > 160 OR v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Please enter a valid email address.' USING ERRCODE = '22023';
  END IF;

  IF v_phone IS NOT NULL AND pg_catalog.length(v_phone) > 40 THEN
    RAISE EXCEPTION 'Phone number cannot exceed 40 characters.' USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_event
  FROM public.events
  WHERE id = p_event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This event could not be found.' USING ERRCODE = '23503';
  END IF;

  IF coalesce(v_event.status, 'upcoming') NOT IN ('upcoming', 'ongoing') THEN
    RAISE EXCEPTION 'RSVP is closed for this event.' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.event_registrations er
    WHERE er.event_id = p_event_id
      AND er.status <> 'cancelled'
      AND er.email IS NOT NULL
      AND pg_catalog.lower(pg_catalog.btrim(er.email)) = v_email
  ) THEN
    RAISE EXCEPTION 'This email already has an active RSVP for this event.' USING ERRCODE = '23505';
  END IF;

  SELECT COUNT(*)
  INTO v_active_count
  FROM public.event_registrations er
  WHERE er.event_id = p_event_id
    AND er.status <> 'cancelled';

  v_effective_count := GREATEST(coalesce(v_event.registered_count, 0), v_active_count);

  IF v_event.max_attendees IS NOT NULL AND v_effective_count >= v_event.max_attendees THEN
    v_status := 'waitlist';
  END IF;

  INSERT INTO public.event_registrations (
    event_id,
    member_id,
    member_name,
    email,
    phone,
    status,
    registered_by_profile_id
  ) VALUES (
    p_event_id,
    NULL,
    v_full_name,
    v_email,
    v_phone,
    v_status,
    NULL
  )
  RETURNING * INTO v_reg;

  -- Recalculate from registrations rather than incrementing a value that
  -- the registration-count trigger may already have synchronized.
  SELECT count(*)::integer INTO v_new_registered_count
  FROM public.event_registrations
  WHERE event_id = p_event_id AND status <> 'cancelled';

  UPDATE public.events
  SET registered_count = v_new_registered_count, updated_at = now()
  WHERE id = p_event_id;

  RETURN jsonb_build_object(
    'registration_id', v_reg.id,
    'event_id', p_event_id,
    'status', v_status,
    'attendee_name', v_reg.member_name,
    'registered_count', v_new_registered_count,
    'max_attendees', v_event.max_attendees,
    'registered_at', v_reg.registered_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_public_event_rsvp(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_public_event_rsvp(uuid, text, text, text) TO anon, authenticated;

-- 2. Branch Pastor Profile & Contact Details on public.church_branches
ALTER TABLE public.church_branches
  ADD COLUMN IF NOT EXISTS pastor_name text,
  ADD COLUMN IF NOT EXISTS pastor_title text,
  ADD COLUMN IF NOT EXISTS pastor_bio text,
  ADD COLUMN IF NOT EXISTS pastor_photo_url text,
  ADD COLUMN IF NOT EXISTS pastor_phone text,
  ADD COLUMN IF NOT EXISTS pastor_email text;

ALTER TABLE public.church_branches DROP CONSTRAINT IF EXISTS church_branches_image_url_check;
ALTER TABLE public.church_branches
  ADD CONSTRAINT church_branches_image_url_check
  CHECK (
    image_url IS NULL OR
    (length(image_url) <= 2048 AND (image_url ~* '^https?://' OR image_url LIKE '/%')) OR
    (length(image_url) <= 1400000 AND image_url ~ '^data:image/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$')
  );

ALTER TABLE public.church_branches DROP CONSTRAINT IF EXISTS church_branches_pastor_photo_url_check;
ALTER TABLE public.church_branches
  ADD CONSTRAINT church_branches_pastor_photo_url_check
  CHECK (
    pastor_photo_url IS NULL OR
    (length(pastor_photo_url) <= 2048 AND (pastor_photo_url ~* '^https?://' OR pastor_photo_url LIKE '/%')) OR
    (length(pastor_photo_url) <= 1400000 AND pastor_photo_url ~ '^data:image/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$')
  );

DROP FUNCTION IF EXISTS public.set_church_branch_details(uuid, text, text, text, text, jsonb);

CREATE OR REPLACE FUNCTION public.set_church_branch_details(
  p_branch_id uuid,
  p_description text DEFAULT NULL,
  p_phone text DEFAULT NULL,
  p_email text DEFAULT NULL,
  p_image_url text DEFAULT NULL,
  p_gallery_images jsonb DEFAULT '[]'::jsonb,
  p_pastor_name text DEFAULT NULL,
  p_pastor_title text DEFAULT NULL,
  p_pastor_bio text DEFAULT NULL,
  p_pastor_photo_url text DEFAULT NULL,
  p_pastor_phone text DEFAULT NULL,
  p_pastor_email text DEFAULT NULL
)
RETURNS public.church_branches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch public.church_branches;
  v_description text := nullif(pg_catalog.btrim(coalesce(p_description, '')), '');
  v_phone text := nullif(pg_catalog.btrim(coalesce(p_phone, '')), '');
  v_email text := nullif(pg_catalog.btrim(coalesce(p_email, '')), '');
  v_image_url text := nullif(pg_catalog.btrim(coalesce(p_image_url, '')), '');
  v_pastor_name text := nullif(pg_catalog.btrim(coalesce(p_pastor_name, '')), '');
  v_pastor_title text := nullif(pg_catalog.btrim(coalesce(p_pastor_title, '')), '');
  v_pastor_bio text := nullif(pg_catalog.btrim(coalesce(p_pastor_bio, '')), '');
  v_pastor_photo_url text := nullif(pg_catalog.btrim(coalesce(p_pastor_photo_url, '')), '');
  v_pastor_phone text := nullif(pg_catalog.btrim(coalesce(p_pastor_phone, '')), '');
  v_pastor_email text := nullif(pg_catalog.btrim(coalesce(p_pastor_email, '')), '');
  v_gallery jsonb := coalesce(p_gallery_images, '[]'::jsonb);
  v_item text;
  v_clean_gallery jsonb := '[]'::jsonb;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.' USING ERRCODE = '42501';
  END IF;

  IF private.current_profile_id() IS NULL THEN
    RAISE EXCEPTION 'An active linked church profile is required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_branch
  FROM public.church_branches
  WHERE id = p_branch_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The selected branch does not exist.' USING ERRCODE = '23503';
  END IF;

  IF NOT (
    private.has_permission('manage_branches', NULL) OR
    (v_branch.district_id IS NOT NULL AND private.has_permission('manage_branches', v_branch.district_id)) OR
    private.has_permission('manage_branches', v_branch.id)
  ) THEN
    RAISE EXCEPTION 'You do not have permission to update this branch details and media.' USING ERRCODE = '42501';
  END IF;

  IF v_description IS NOT NULL AND pg_catalog.length(v_description) > 4000 THEN
    RAISE EXCEPTION 'Branch overview description cannot exceed 4000 characters.' USING ERRCODE = '22023';
  END IF;

  IF v_phone IS NOT NULL AND pg_catalog.length(v_phone) > 60 THEN
    RAISE EXCEPTION 'Branch phone cannot exceed 60 characters.' USING ERRCODE = '22023';
  END IF;

  IF v_email IS NOT NULL AND pg_catalog.length(v_email) > 160 THEN
    RAISE EXCEPTION 'Branch email cannot exceed 160 characters.' USING ERRCODE = '22023';
  END IF;

  IF v_image_url IS NOT NULL AND NOT (
    (pg_catalog.length(v_image_url) <= 2048 AND (v_image_url ~* '^https?://' OR v_image_url LIKE '/%')) OR
    (pg_catalog.length(v_image_url) <= 1400000 AND v_image_url ~ '^data:image/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$')
  ) THEN
    RAISE EXCEPTION 'Branch cover photo must be a valid HTTPS URL or uploaded JPG, PNG, WebP, or GIF image.' USING ERRCODE = '22023';
  END IF;

  IF v_pastor_name IS NOT NULL AND pg_catalog.length(v_pastor_name) > 120 THEN
    RAISE EXCEPTION 'Branch pastor name cannot exceed 120 characters.' USING ERRCODE = '22023';
  END IF;

  IF v_pastor_title IS NOT NULL AND pg_catalog.length(v_pastor_title) > 120 THEN
    RAISE EXCEPTION 'Branch pastor title cannot exceed 120 characters.' USING ERRCODE = '22023';
  END IF;

  IF v_pastor_bio IS NOT NULL AND pg_catalog.length(v_pastor_bio) > 2000 THEN
    RAISE EXCEPTION 'Branch pastor bio cannot exceed 2000 characters.' USING ERRCODE = '22023';
  END IF;

  IF v_pastor_phone IS NOT NULL AND pg_catalog.length(v_pastor_phone) > 60 THEN
    RAISE EXCEPTION 'Branch pastor phone cannot exceed 60 characters.' USING ERRCODE = '22023';
  END IF;

  IF v_pastor_email IS NOT NULL AND (pg_catalog.length(v_pastor_email) > 160 OR v_pastor_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$') THEN
    RAISE EXCEPTION 'Branch pastor email must be a valid email address.' USING ERRCODE = '22023';
  END IF;

  IF v_pastor_photo_url IS NOT NULL AND NOT (
    (pg_catalog.length(v_pastor_photo_url) <= 2048 AND (v_pastor_photo_url ~* '^https?://' OR v_pastor_photo_url LIKE '/%')) OR
    (pg_catalog.length(v_pastor_photo_url) <= 1400000 AND v_pastor_photo_url ~ '^data:image/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$')
  ) THEN
    RAISE EXCEPTION 'Branch pastor photo must be a valid HTTPS URL or uploaded JPG, PNG, WebP, or GIF image.' USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(v_gallery) <> 'array' THEN
    RAISE EXCEPTION 'Branch gallery images must be provided as an array.' USING ERRCODE = '22023';
  END IF;

  IF jsonb_array_length(v_gallery) > 12 THEN
    RAISE EXCEPTION 'A branch gallery can contain at most 12 photos.' USING ERRCODE = '22023';
  END IF;

  FOR v_item IN SELECT jsonb_array_elements_text(v_gallery)
  LOOP
    v_item := nullif(pg_catalog.btrim(coalesce(v_item, '')), '');
    IF v_item IS NOT NULL THEN
      IF NOT (
        (pg_catalog.length(v_item) <= 2048 AND (v_item ~* '^https?://' OR v_item LIKE '/%')) OR
        (pg_catalog.length(v_item) <= 1400000 AND v_item ~ '^data:image/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$')
      ) THEN
        RAISE EXCEPTION 'Every gallery photo must be a valid HTTPS URL or uploaded JPG, PNG, WebP, or GIF image.' USING ERRCODE = '22023';
      END IF;
      v_clean_gallery := v_clean_gallery || jsonb_build_array(v_item);
    END IF;
  END LOOP;

  UPDATE public.church_branches
  SET description = v_description,
      phone = v_phone,
      email = v_email,
      image_url = v_image_url,
      gallery_images = v_clean_gallery,
      pastor_name = v_pastor_name,
      pastor_title = v_pastor_title,
      pastor_bio = v_pastor_bio,
      pastor_photo_url = v_pastor_photo_url,
      pastor_phone = v_pastor_phone,
      pastor_email = v_pastor_email,
      updated_at = now()
  WHERE id = p_branch_id
  RETURNING * INTO v_branch;

  RETURN v_branch;
END;
$$;

REVOKE ALL ON FUNCTION public.set_church_branch_details(uuid, text, text, text, text, jsonb, text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_church_branch_details(uuid, text, text, text, text, jsonb, text, text, text, text, text, text) TO authenticated;

COMMIT;
