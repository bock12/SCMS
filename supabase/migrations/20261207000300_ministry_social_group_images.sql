-- Store an optional public-facing photograph for a ministry/social fellowship.
ALTER TABLE public.ministries
  ADD COLUMN IF NOT EXISTS image_url text;

ALTER TABLE public.ministries
  ADD CONSTRAINT ministries_image_url_check
  CHECK (image_url IS NULL OR (
    length(image_url) <= 2048
    AND image_url ~* '^https://'
  ));

CREATE OR REPLACE FUNCTION public.set_ministry_image_url(
  p_ministry_id uuid,
  p_image_url text
)
RETURNS public.ministries
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_ministry public.ministries;
  v_url text := nullif(pg_catalog.btrim(p_image_url), '');
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.' USING ERRCODE = '42501';
  END IF;
  IF private.current_profile_id() IS NULL THEN
    RAISE EXCEPTION 'An active linked church profile is required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_ministry
  FROM public.ministries
  WHERE id = p_ministry_id AND status = 'active'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The selected ministry is unavailable or inactive.' USING ERRCODE = '23503';
  END IF;
  IF NOT private.has_permission('manage_ministries', v_ministry.branch_id) THEN
    RAISE EXCEPTION 'You do not have permission to update this ministry.' USING ERRCODE = '42501';
  END IF;
  IF v_url IS NOT NULL AND (length(v_url) > 2048 OR v_url !~* '^https://') THEN
    RAISE EXCEPTION 'Image URL must be a valid HTTPS URL no longer than 2048 characters.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.ministries
  SET image_url = v_url, updated_at = now()
  WHERE id = p_ministry_id
  RETURNING * INTO v_ministry;
  RETURN v_ministry;
END;
$$;

REVOKE ALL ON FUNCTION public.set_ministry_image_url(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_ministry_image_url(uuid, text) TO authenticated;
