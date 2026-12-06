-- PUBLIC-WEB-004: management RPCs are authenticated-only and browser roles cannot mutate table directly.
BEGIN;
DO $checks$
BEGIN
  IF to_regprocedure('public.save_branch_service_schedule(uuid,uuid,text,text,smallint,time without time zone,time without time zone,text,text,boolean)') IS NULL THEN
    RAISE EXCEPTION 'save_branch_service_schedule RPC is missing';
  END IF;
  IF to_regprocedure('public.deactivate_branch_service_schedule(uuid)') IS NULL THEN
    RAISE EXCEPTION 'deactivate_branch_service_schedule RPC is missing';
  END IF;
  IF has_function_privilege('anon','public.save_branch_service_schedule(uuid,uuid,text,text,smallint,time without time zone,time without time zone,text,text,boolean)','EXECUTE') THEN
    RAISE EXCEPTION 'anon can execute schedule save RPC';
  END IF;
  IF NOT has_function_privilege('authenticated','public.save_branch_service_schedule(uuid,uuid,text,text,smallint,time without time zone,time without time zone,text,text,boolean)','EXECUTE') THEN
    RAISE EXCEPTION 'authenticated is missing schedule save RPC execution';
  END IF;
  IF has_function_privilege('anon','public.deactivate_branch_service_schedule(uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'anon can execute schedule deactivation RPC';
  END IF;
END;
$checks$;
ROLLBACK;
