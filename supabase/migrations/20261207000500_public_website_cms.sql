-- WEB-CMS-001: Super Admin Public Website CMS tables, RLS, and permission-checked RPCs.
BEGIN;

CREATE TABLE IF NOT EXISTS public.public_website_cms (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  content jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.public_website_leaders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL CHECK (length(btrim(full_name)) BETWEEN 1 AND 120),
  role_title text NOT NULL CHECK (length(btrim(role_title)) BETWEEN 1 AND 120),
  ministry_focus text NOT NULL DEFAULT '' CHECK (length(ministry_focus) <= 180),
  bio text NOT NULL DEFAULT '' CHECK (length(bio) <= 8000),
  portrait_url text CHECK (
    portrait_url IS NULL OR
    (length(portrait_url) <= 2048 AND (portrait_url ~* '^https?://' OR portrait_url ~ '^/')) OR
    (length(portrait_url) <= 1400000 AND portrait_url ~ '^data:image/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$')
  ),
  crest_kind text CHECK (crest_kind IS NULL OR crest_kind IN ('presbytery', 'council')),
  action_label text NOT NULL DEFAULT 'Connect with Ministry' CHECK (length(btrim(action_label)) BETWEEN 1 AND 80),
  action_to text NOT NULL DEFAULT '/contact' CHECK (
    length(btrim(action_to)) BETWEEN 1 AND 300 AND
    (action_to ~ '^/' OR action_to ~* '^https?://' OR action_to ~* '^mailto:')
  ),
  sort_order integer NOT NULL DEFAULT 0,
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS public_website_leaders_order_idx
  ON public.public_website_leaders (is_published, sort_order, created_at);

ALTER TABLE public.public_website_cms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_website_leaders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS public_website_cms_public_read ON public.public_website_cms;
CREATE POLICY public_website_cms_public_read
  ON public.public_website_cms
  FOR SELECT
  TO anon, authenticated
  USING (id = 1);

DROP POLICY IF EXISTS public_website_leaders_public_read ON public.public_website_leaders;
CREATE POLICY public_website_leaders_public_read
  ON public.public_website_leaders
  FOR SELECT
  TO anon
  USING (is_published = true);

DROP POLICY IF EXISTS public_website_leaders_authenticated_read ON public.public_website_leaders;
CREATE POLICY public_website_leaders_authenticated_read
  ON public.public_website_leaders
  FOR SELECT
  TO authenticated
  USING (is_published = true OR private.is_super_admin());

REVOKE ALL ON TABLE public.public_website_cms FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.public_website_leaders FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.public_website_cms TO anon, authenticated;
GRANT SELECT ON TABLE public.public_website_leaders TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.save_public_website_cms(p_content jsonb)
RETURNS public.public_website_cms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_profile_id uuid;
  v_row public.public_website_cms;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.' USING ERRCODE = '42501';
  END IF;

  v_actor_profile_id := private.current_profile_id();
  IF v_actor_profile_id IS NULL THEN
    RAISE EXCEPTION 'An active linked church profile is required.' USING ERRCODE = '42501';
  END IF;

  IF NOT private.is_super_admin() THEN
    RAISE EXCEPTION 'Only church-wide Super Admins can update public website content.' USING ERRCODE = '42501';
  END IF;

  IF p_content IS NULL OR jsonb_typeof(p_content) <> 'object' THEN
    RAISE EXCEPTION 'Website CMS payload must be a JSON object.' USING ERRCODE = '22023';
  END IF;

  IF length(p_content::text) > 3500000 THEN
    RAISE EXCEPTION 'Website CMS content exceeds maximum allowed size.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.public_website_cms (id, content, updated_by_profile_id, updated_at)
  VALUES (1, p_content, v_actor_profile_id, now())
  ON CONFLICT (id) DO UPDATE
  SET content = EXCLUDED.content,
      updated_by_profile_id = EXCLUDED.updated_by_profile_id,
      updated_at = now()
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_public_website_leader(
  p_leader_id uuid DEFAULT NULL,
  p_full_name text DEFAULT NULL,
  p_role_title text DEFAULT NULL,
  p_ministry_focus text DEFAULT '',
  p_bio text DEFAULT '',
  p_portrait_url text DEFAULT NULL,
  p_crest_kind text DEFAULT NULL,
  p_action_label text DEFAULT 'Connect with Ministry',
  p_action_to text DEFAULT '/contact',
  p_sort_order integer DEFAULT 0,
  p_is_published boolean DEFAULT true
)
RETURNS public.public_website_leaders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_profile_id uuid;
  v_full_name text := nullif(pg_catalog.btrim(coalesce(p_full_name, '')), '');
  v_role_title text := nullif(pg_catalog.btrim(coalesce(p_role_title, '')), '');
  v_ministry_focus text := pg_catalog.btrim(coalesce(p_ministry_focus, ''));
  v_bio text := pg_catalog.btrim(coalesce(p_bio, ''));
  v_portrait_url text := nullif(pg_catalog.btrim(coalesce(p_portrait_url, '')), '');
  v_crest_kind text := nullif(pg_catalog.btrim(coalesce(p_crest_kind, '')), '');
  v_action_label text := coalesce(nullif(pg_catalog.btrim(coalesce(p_action_label, '')), ''), 'Connect with Ministry');
  v_action_to text := coalesce(nullif(pg_catalog.btrim(coalesce(p_action_to, '')), ''), '/contact');
  v_row public.public_website_leaders;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.' USING ERRCODE = '42501';
  END IF;

  v_actor_profile_id := private.current_profile_id();
  IF v_actor_profile_id IS NULL THEN
    RAISE EXCEPTION 'An active linked church profile is required.' USING ERRCODE = '42501';
  END IF;

  IF NOT private.is_super_admin() THEN
    RAISE EXCEPTION 'Only church-wide Super Admins can manage public leadership profiles.' USING ERRCODE = '42501';
  END IF;

  IF v_full_name IS NULL OR length(v_full_name) > 120 OR v_role_title IS NULL OR length(v_role_title) > 120 THEN
    RAISE EXCEPTION 'Leader full name and role title are required (up to 120 characters).' USING ERRCODE = '22023';
  END IF;

  IF length(v_ministry_focus) > 180 OR length(v_bio) > 8000 OR length(v_action_label) > 80 THEN
    RAISE EXCEPTION 'Leader profile field exceeds maximum length.' USING ERRCODE = '22023';
  END IF;

  IF v_crest_kind IS NOT NULL AND v_crest_kind NOT IN ('presbytery', 'council') THEN
    RAISE EXCEPTION 'Invalid leader crest kind.' USING ERRCODE = '22023';
  END IF;

  IF NOT (v_action_to ~ '^/' OR v_action_to ~* '^https?://' OR v_action_to ~* '^mailto:') OR length(v_action_to) > 300 THEN
    RAISE EXCEPTION 'Action link must be an internal path (/...), https:// URL, or mailto: address.' USING ERRCODE = '22023';
  END IF;

  IF v_portrait_url IS NOT NULL AND NOT (
    (length(v_portrait_url) <= 2048 AND (v_portrait_url ~* '^https?://' OR v_portrait_url ~ '^/')) OR
    (length(v_portrait_url) <= 1400000 AND v_portrait_url ~ '^data:image/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$')
  ) THEN
    RAISE EXCEPTION 'Portrait image must be a valid URL or uploaded JPG, PNG, WEBP, or GIF image.' USING ERRCODE = '22023';
  END IF;

  IF p_leader_id IS NULL THEN
    INSERT INTO public.public_website_leaders (
      full_name, role_title, ministry_focus, bio, portrait_url, crest_kind,
      action_label, action_to, sort_order, is_published
    )
    VALUES (
      v_full_name, v_role_title, v_ministry_focus, v_bio, v_portrait_url, v_crest_kind,
      v_action_label, v_action_to, coalesce(p_sort_order, 0), coalesce(p_is_published, true)
    )
    RETURNING * INTO v_row;
  ELSE
    UPDATE public.public_website_leaders
    SET full_name = v_full_name,
        role_title = v_role_title,
        ministry_focus = v_ministry_focus,
        bio = v_bio,
        portrait_url = v_portrait_url,
        crest_kind = v_crest_kind,
        action_label = v_action_label,
        action_to = v_action_to,
        sort_order = coalesce(p_sort_order, sort_order),
        is_published = coalesce(p_is_published, true),
        updated_at = now()
    WHERE id = p_leader_id
    RETURNING * INTO v_row;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'The selected leader profile could not be found.' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_public_website_leader(p_leader_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.' USING ERRCODE = '42501';
  END IF;

  IF private.current_profile_id() IS NULL OR NOT private.is_super_admin() THEN
    RAISE EXCEPTION 'Only church-wide Super Admins can delete public leadership profiles.' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.public_website_leaders WHERE id = p_leader_id;
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.save_public_website_cms(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.save_public_website_leader(uuid,text,text,text,text,text,text,text,text,integer,boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delete_public_website_leader(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_public_website_cms(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_public_website_leader(uuid,text,text,text,text,text,text,text,text,integer,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_public_website_leader(uuid) TO authenticated;

COMMIT;
