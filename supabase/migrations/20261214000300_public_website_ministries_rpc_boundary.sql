-- WEB-CMS-003C (WEB-SEC-01): expose an explicit public ministry directory projection.
-- Operational ministries SELECT remains authenticated and scope-aware; anon receives
-- only active display fields through this read-only RPC.

BEGIN;

REVOKE ALL ON TABLE public.ministries FROM PUBLIC, anon;

CREATE OR REPLACE FUNCTION public.get_public_website_ministries()
RETURNS TABLE (
  id uuid,
  branch_id uuid,
  name text,
  description text,
  category text,
  meeting_time text,
  leader_name text,
  member_count integer,
  entity_type text,
  type text,
  roles_and_responsibilities jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    ministry.id,
    ministry.branch_id,
    ministry.name,
    coalesce(ministry.description, '') AS description,
    coalesce(ministry.category, '') AS category,
    coalesce(ministry.meeting_time, '') AS meeting_time,
    coalesce(ministry.leader_name, 'TBD') AS leader_name,
    greatest(coalesce(ministry.member_count, 0), 0) AS member_count,
    ministry.entity_type,
    ministry.type,
    CASE
      WHEN jsonb_typeof(ministry.roles_and_responsibilities) = 'array'
        THEN ministry.roles_and_responsibilities
      ELSE '[]'::jsonb
    END AS roles_and_responsibilities
  FROM public.ministries ministry
  LEFT JOIN public.church_branches branch
    ON branch.id = ministry.branch_id
  WHERE ministry.status = 'active'
    AND (ministry.branch_id IS NULL OR branch.status = 'active')
  ORDER BY ministry.name ASC;
$$;

REVOKE ALL ON FUNCTION public.get_public_website_ministries() FROM PUBLIC, service_role;
GRANT EXECUTE ON FUNCTION public.get_public_website_ministries() TO anon, authenticated;

COMMIT;
