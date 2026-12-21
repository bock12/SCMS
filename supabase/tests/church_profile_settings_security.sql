-- CHURCH-PROFILE-001 security and lifecycle contract.
-- This test runs after the protected RPC migration in the PostgreSQL 17 fresh-install workflow.
BEGIN;

DO $checks$
DECLARE
  v_sig regprocedure := 'public.update_church_profile_settings(jsonb)'::regprocedure;
  v_failed boolean := false;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_class
    WHERE oid = 'public.church_settings'::regclass AND relrowsecurity
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_class
    WHERE oid = 'public.church_branches'::regclass AND relrowsecurity
  ) THEN
    RAISE EXCEPTION 'Church settings and branch tables must retain RLS.';
  END IF;

  IF has_table_privilege('authenticated', 'public.church_settings', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.church_branches', 'UPDATE') THEN
    RAISE EXCEPTION 'Authenticated clients must not receive direct UPDATE grants.';
  END IF;

  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = v_sig)
     OR NOT EXISTS (
       SELECT 1 FROM pg_proc p
       CROSS JOIN LATERAL unnest(p.proconfig) AS cfg
       WHERE p.oid = v_sig
         AND split_part(cfg, '=', 1) = 'search_path'
         AND trim(both '"' from split_part(cfg, '=', 2)) = ''
     ) THEN
    RAISE EXCEPTION 'Church profile RPC must be SECURITY DEFINER with an empty search_path.';
  END IF;

  IF has_function_privilege('public', v_sig, 'EXECUTE')
     OR has_function_privilege('anon', v_sig, 'EXECUTE')
     OR NOT has_function_privilege('authenticated', v_sig, 'EXECUTE') THEN
    RAISE EXCEPTION 'Church profile RPC execute grants are not least-privilege.';
  END IF;

  BEGIN
    PERFORM public.update_church_profile_settings('{}'::jsonb);
  EXCEPTION WHEN insufficient_privilege THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Unauthenticated invocation must be rejected.';
  END IF;
END
$checks$;

ROLLBACK;
