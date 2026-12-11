-- BRANCH-PAGES-001 & EVENT-LEVELS-001:
-- 1. Extend church_branches with overview description, public contact info, cover image, and gallery images.
-- 2. Provide permission-checked RPC public.set_church_branch_details while preserving existing branch RPC signatures.
-- 3. Add explicit three-tier organizational event_level ('branch' | 'district' | 'church') and district_id on public.events.

BEGIN;

ALTER TABLE public.church_branches
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS image_url text,
  ADD COLUMN IF NOT EXISTS gallery_images jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.church_branches DROP CONSTRAINT IF EXISTS church_branches_image_url_check;
ALTER TABLE public.church_branches
  ADD CONSTRAINT church_branches_image_url_check
  CHECK (
    image_url IS NULL OR
    (length(image_url) <= 2048 AND image_url ~* '^https?://') OR
    (length(image_url) <= 1400000 AND image_url ~ '^data:image/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$')
  );

ALTER TABLE public.church_branches DROP CONSTRAINT IF EXISTS church_branches_gallery_images_array_check;
ALTER TABLE public.church_branches
  ADD CONSTRAINT church_branches_gallery_images_array_check
  CHECK (
    jsonb_typeof(gallery_images) = 'array' AND
    jsonb_array_length(gallery_images) <= 12
  );

CREATE OR REPLACE FUNCTION public.set_church_branch_details(
  p_branch_id uuid,
  p_description text DEFAULT NULL,
  p_phone text DEFAULT NULL,
  p_email text DEFAULT NULL,
  p_image_url text DEFAULT NULL,
  p_gallery_images jsonb DEFAULT '[]'::jsonb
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
    (pg_catalog.length(v_image_url) <= 2048 AND v_image_url ~* '^https?://') OR
    (pg_catalog.length(v_image_url) <= 1400000 AND v_image_url ~ '^data:image/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$')
  ) THEN
    RAISE EXCEPTION 'Branch cover photo must be a valid HTTPS URL or uploaded JPG, PNG, WebP, or GIF image.' USING ERRCODE = '22023';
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
        (pg_catalog.length(v_item) <= 2048 AND v_item ~* '^https?://') OR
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
      updated_at = now()
  WHERE id = p_branch_id
  RETURNING * INTO v_branch;

  RETURN v_branch;
END;
$$;

REVOKE ALL ON FUNCTION public.set_church_branch_details(uuid, text, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_church_branch_details(uuid, text, text, text, text, jsonb) TO authenticated;

-- 2. Explicit three-tier organizational levels on public.events
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS event_level text NOT NULL DEFAULT 'branch',
  ADD COLUMN IF NOT EXISTS district_id uuid REFERENCES public.districts(id) ON DELETE SET NULL;

ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_event_level_check;
ALTER TABLE public.events
  ADD CONSTRAINT events_event_level_check
  CHECK (event_level IN ('branch', 'district', 'church'));

UPDATE public.events e
SET district_id = cb.district_id
FROM public.church_branches cb
WHERE e.branch_id = cb.id
  AND e.district_id IS NULL
  AND e.event_level <> 'church';

UPDATE public.events
SET event_level = 'church'
WHERE branch_id IS NULL
  AND event_level = 'branch';

CREATE INDEX IF NOT EXISTS events_level_scope_idx
  ON public.events (event_level, district_id, branch_id, start_time);

DROP POLICY IF EXISTS events_authenticated_read ON public.events;
CREATE POLICY events_authenticated_read
  ON public.events
  FOR SELECT
  TO authenticated
  USING (
    event_level = 'church'
    OR branch_id IS NULL
    OR (
      event_level = 'district'
      AND district_id IS NOT NULL
      AND (
        EXISTS (
          SELECT 1
          FROM public.profiles p
          JOIN public.church_branches cb ON cb.id = p.branch_id
          WHERE p.auth_user_id = (SELECT auth.uid())
            AND p.portal_access_status = 'active'
            AND cb.district_id = events.district_id
        )
        OR private.has_permission('view_events', district_id)
        OR private.has_permission('manage_events', district_id)
      )
    )
    OR EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.auth_user_id = (SELECT auth.uid())
        AND p.portal_access_status = 'active'
        AND p.branch_id = events.branch_id
    )
    OR private.can_access_branch(branch_id)
    OR private.has_permission('view_events', branch_id)
  );

COMMIT;
