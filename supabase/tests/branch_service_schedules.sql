-- PUBLIC-WEB-004: branch service schedule schema and public-read boundary.
BEGIN;
DO $checks$
DECLARE v_table regclass := to_regclass('public.branch_service_schedules');
BEGIN
  IF v_table IS NULL THEN RAISE EXCEPTION 'branch_service_schedules table is missing'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid=v_table AND conname='branch_service_schedules_time_order') THEN
    RAISE EXCEPTION 'service schedule time-order constraint is missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid=v_table AND polname='branch_service_schedules_public_read') THEN
    RAISE EXCEPTION 'public-read policy is missing';
  END IF;
  IF has_table_privilege('anon',v_table,'INSERT') OR has_table_privilege('anon',v_table,'UPDATE') OR has_table_privilege('anon',v_table,'DELETE')
    OR has_table_privilege('authenticated',v_table,'INSERT') OR has_table_privilege('authenticated',v_table,'UPDATE') OR has_table_privilege('authenticated',v_table,'DELETE') THEN
    RAISE EXCEPTION 'browser roles unexpectedly have schedule write privileges';
  END IF;
  IF NOT has_table_privilege('anon',v_table,'SELECT') THEN RAISE EXCEPTION 'anon is missing public SELECT'; END IF;
END;
$checks$;
ROLLBACK;
