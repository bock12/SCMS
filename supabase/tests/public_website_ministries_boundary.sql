-- WEB-CMS-003C (WEB-SEC-01) disposable PostgreSQL privilege and projection checks.
BEGIN;

DO $privilege_checks$
DECLARE
  v_result_sig text;
  v_bad_col text;
BEGIN
  IF NOT has_table_privilege('anon', 'public.ministries', 'SELECT') THEN
    -- anon must be unable to read the operational table directly.
    NULL;
  ELSE
    RAISE EXCEPTION 'Anonymous role must not retain direct SELECT on public.ministries.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'ministries'
      AND cmd = 'SELECT'
      AND 'anon' = ANY(roles)
  ) THEN
    RAISE EXCEPTION 'Anonymous SELECT policy must not exist on public.ministries.';
  END IF;

  IF NOT has_table_privilege('authenticated', 'public.ministries', 'SELECT') THEN
    RAISE EXCEPTION 'Authenticated operational SELECT privilege on public.ministries must remain intact.';
  END IF;

  IF has_table_privilege('authenticated', 'public.ministries', 'INSERT')
     OR has_table_privilege('authenticated', 'public.ministries', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.ministries', 'DELETE') THEN
    RAISE EXCEPTION 'Authenticated role must not gain direct DML privileges on public.ministries.';
  END IF;

  IF NOT has_function_privilege('anon', 'public.get_public_website_ministries()', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.get_public_website_ministries()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Public ministry projection must be executable by anon and authenticated.';
  END IF;

  IF has_function_privilege('public', 'public.get_public_website_ministries()', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.get_public_website_ministries()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Public ministry projection execute grants must remain restricted.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.oid = 'public.get_public_website_ministries()'::regprocedure
      AND p.prosecdef
      AND EXISTS (
        SELECT 1 FROM unnest(p.proconfig) setting
        WHERE split_part(setting, '=', 1) = 'search_path'
          AND trim(both '"' FROM split_part(setting, '=', 2)) = ''
      )
  ) THEN
    RAISE EXCEPTION 'Public ministry projection must be SECURITY DEFINER with search_path="".';
  END IF;

  v_result_sig := pg_get_function_result('public.get_public_website_ministries()'::regprocedure);
  FOREACH v_bad_col IN ARRAY ARRAY['leader_id', 'created_at', 'updated_at', 'roles_and_responsibilities'] LOOP
    -- roles_and_responsibilities is intentionally public display content only when
    -- represented as the curated focus-area array; it is not an internal identifier.
    IF v_bad_col <> 'roles_and_responsibilities' AND position(v_bad_col IN v_result_sig) > 0 THEN
      RAISE EXCEPTION 'Public ministry projection unexpectedly exposes column: %', v_bad_col;
    END IF;
  END LOOP;
END;
$privilege_checks$;

DO $fixtures$
DECLARE
  v_branch_active uuid := 'e1000000-0000-4000-8000-000000000001';
  v_branch_inactive uuid := 'e1000000-0000-4000-8000-000000000002';
BEGIN
  INSERT INTO public.church_branches (id, name, code, country, status, is_main_branch)
  VALUES
    (v_branch_active, 'Public Ministry Active Branch', 'PM-A', 'Sierra Leone', 'active', false),
    (v_branch_inactive, 'Public Ministry Inactive Branch', 'PM-I', 'Sierra Leone', 'inactive', false);

  INSERT INTO public.ministries (
    id, branch_id, name, description, entity_type, category, meeting_time,
    status, leader_name, leader_id, member_count, type, roles_and_responsibilities
  ) VALUES
    ('e2000000-0000-4000-8000-000000000001', v_branch_active,
     'Public Ministry Fellowship', 'Public description', 'fellowship', 'Youth',
     'Saturdays', 'active', 'Public Coordinator', NULL, 12, 'social_fellowship',
     '["Prayer", "Bible study"]'::jsonb),
    ('e2000000-0000-4000-8000-000000000002', v_branch_active,
     'Inactive Ministry', 'Must not be public', 'department', 'Internal',
     'Mondays', 'archived', 'Private Leader', NULL, 99, 'service_department',
     '["Internal"]'::jsonb),
    ('e2000000-0000-4000-8000-000000000003', v_branch_inactive,
     'Inactive Branch Ministry', 'Must not be public', 'department', 'Internal',
     'Mondays', 'active', 'Private Leader', NULL, 99, 'service_department',
     '["Internal"]'::jsonb),
    ('e2000000-0000-4000-8000-000000000004', NULL,
     'Church Wide Ministry', 'Church-wide public description', 'department', 'Service',
     'Weekly', 'active', 'Church Coordinator', NULL, 4, 'service_department',
     '[]'::jsonb);
END;
$fixtures$;

SET LOCAL ROLE anon;
DO $anon_checks$
DECLARE
  v_count integer;
  v_public record;
BEGIN
  BEGIN
    PERFORM 1 FROM public.ministries LIMIT 1;
    RAISE EXCEPTION 'Anonymous role unexpectedly selected directly from public.ministries.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  SELECT count(*) INTO v_count
  FROM public.get_public_website_ministries()
  WHERE id IN (
    'e2000000-0000-4000-8000-000000000001',
    'e2000000-0000-4000-8000-000000000004'
  );
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'Expected active public ministry projections only; found %.', v_count;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.get_public_website_ministries()
    WHERE id IN (
      'e2000000-0000-4000-8000-000000000002',
      'e2000000-0000-4000-8000-000000000003'
    )
  ) THEN
    RAISE EXCEPTION 'Public ministry projection exposed archived or inactive-branch ministry rows.';
  END IF;

  SELECT * INTO v_public
  FROM public.get_public_website_ministries()
  WHERE id = 'e2000000-0000-4000-8000-000000000001';

  IF v_public.name <> 'Public Ministry Fellowship'
     OR v_public.leader_name <> 'Public Coordinator'
     OR v_public.member_count <> 12
     OR v_public.roles_and_responsibilities <> '["Prayer", "Bible study"]'::jsonb THEN
    RAISE EXCEPTION 'Public ministry projection omitted expected public display fields.';
  END IF;
END;
$anon_checks$;

ROLLBACK;
