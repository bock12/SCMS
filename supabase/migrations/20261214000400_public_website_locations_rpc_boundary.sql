-- WEB-CMS-003D (WEB-SEC-04): Replace anonymous direct districts/church_branches
-- access attempts with narrow, read-only public projection RPCs:
--   - public.get_public_website_districts()
--   - public.get_public_website_branches()
-- Operational tables public.districts and public.church_branches remain authenticated-only
-- with existing scoped read policies (districts_authorized_read, branches_authorized_read)
-- and protected branch/district write RPCs untouched.

BEGIN;

-- Ensure zero public or anonymous direct SELECT policies exist on operational location tables.
DO $drop_anon_location_policies$
DECLARE
  v_policy record;
BEGIN
  FOR v_policy IN
    SELECT tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('districts', 'church_branches')
      AND 'anon' = ANY(roles)
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_policy.policyname, v_policy.tablename);
  END LOOP;
END;
$drop_anon_location_policies$;

REVOKE ALL ON TABLE public.districts, public.church_branches FROM PUBLIC, anon;

CREATE OR REPLACE FUNCTION public.get_public_website_districts()
RETURNS TABLE (
  id uuid,
  name text,
  region text,
  country text,
  description text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    d.id,
    d.name,
    d.region,
    d.country,
    d.description
  FROM public.districts AS d
  WHERE d.status = 'active'
  ORDER BY d.name ASC;
$$;

REVOKE ALL ON FUNCTION public.get_public_website_districts() FROM PUBLIC, service_role;
GRANT EXECUTE ON FUNCTION public.get_public_website_districts() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_public_website_branches()
RETURNS TABLE (
  id uuid,
  district_id uuid,
  name text,
  address text,
  city text,
  state_or_region text,
  country text,
  phone text,
  email text,
  description text,
  image_url text,
  gallery_images jsonb,
  pastor_name text,
  pastor_title text,
  pastor_bio text,
  pastor_photo_url text,
  pastor_phone text,
  pastor_email text,
  latitude double precision,
  longitude double precision,
  is_main_branch boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    b.id,
    b.district_id,
    b.name,
    b.address,
    b.city,
    b.state_or_region,
    b.country,
    b.phone,
    b.email,
    b.description,
    CASE
      WHEN pg_catalog.btrim(coalesce(b.image_url, '')) ~* '^https?://'
        OR (pg_catalog.btrim(coalesce(b.image_url, '')) LIKE '/%' AND pg_catalog.btrim(coalesce(b.image_url, '')) NOT LIKE '//%')
        OR pg_catalog.btrim(coalesce(b.image_url, '')) ~ '^data:image/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$'
      THEN pg_catalog.btrim(b.image_url)
      ELSE NULL
    END AS image_url,
    CASE
      WHEN jsonb_typeof(b.gallery_images) = 'array' THEN
        coalesce((
          SELECT jsonb_agg(pg_catalog.btrim(elem.val) ORDER BY elem.ord)
          FROM (
            SELECT g.val, g.ord
            FROM jsonb_array_elements_text(b.gallery_images) WITH ORDINALITY AS g(val, ord)
            WHERE pg_catalog.btrim(coalesce(g.val, '')) ~* '^https?://'
              OR (pg_catalog.btrim(coalesce(g.val, '')) LIKE '/%' AND pg_catalog.btrim(coalesce(g.val, '')) NOT LIKE '//%')
              OR pg_catalog.btrim(coalesce(g.val, '')) ~ '^data:image/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$'
            ORDER BY g.ord
            LIMIT 12
          ) AS elem
        ), '[]'::jsonb)
      ELSE '[]'::jsonb
    END AS gallery_images,
    b.pastor_name,
    b.pastor_title,
    b.pastor_bio,
    CASE
      WHEN pg_catalog.btrim(coalesce(b.pastor_photo_url, '')) ~* '^https?://'
        OR (pg_catalog.btrim(coalesce(b.pastor_photo_url, '')) LIKE '/%' AND pg_catalog.btrim(coalesce(b.pastor_photo_url, '')) NOT LIKE '//%')
        OR pg_catalog.btrim(coalesce(b.pastor_photo_url, '')) ~ '^data:image/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$'
      THEN pg_catalog.btrim(b.pastor_photo_url)
      ELSE NULL
    END AS pastor_photo_url,
    b.pastor_phone,
    b.pastor_email,
    CASE
      WHEN b.latitude IS NOT NULL AND b.longitude IS NOT NULL THEN b.latitude::double precision
      ELSE NULL
    END AS latitude,
    CASE
      WHEN b.latitude IS NOT NULL AND b.longitude IS NOT NULL THEN b.longitude::double precision
      ELSE NULL
    END AS longitude,
    coalesce(b.is_main_branch, false) AS is_main_branch
  FROM public.church_branches AS b
  LEFT JOIN public.districts AS d
    ON d.id = b.district_id
  WHERE b.status = 'active'
    AND (b.district_id IS NULL OR d.status = 'active')
  ORDER BY b.name ASC;
$$;

REVOKE ALL ON FUNCTION public.get_public_website_branches() FROM PUBLIC, service_role;
GRANT EXECUTE ON FUNCTION public.get_public_website_branches() TO anon, authenticated;

COMMIT;
