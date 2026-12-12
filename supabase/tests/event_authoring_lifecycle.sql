-- CORE-EVT-001: protected event creation, editing, cancellation, and scope enforcement.
BEGIN;

INSERT INTO auth.users (id, email, raw_app_meta_data)
VALUES ('e1000000-0000-4000-8000-000000000001', 'evt001-author@example.invalid', '{}'::jsonb);

INSERT INTO public.profiles (
  id, auth_user_id, branch_id, first_name, last_name,
  record_status, portal_access_status, membership_status
) VALUES (
  'e2000000-0000-4000-8000-000000000001',
  'e1000000-0000-4000-8000-000000000001',
  '91000000-0000-4000-8000-000000000001',
  'Event', 'Author', 'active', 'active', 'active'
);

INSERT INTO public.profile_role_assignments (
  profile_id, role_id, scope_type, branch_id, district_id, assigned_at, is_active
)
SELECT
  'e2000000-0000-4000-8000-000000000001',
  r.id, 'branch', '91000000-0000-4000-8000-000000000001', NULL, now(), true
FROM public.roles r WHERE r.name = 'admin';

SELECT set_config('scms.evt001_actor_auth_id', 'e1000000-0000-4000-8000-000000000001', true);
SELECT set_config('scms.evt001_actor_profile_id', 'e2000000-0000-4000-8000-000000000001', true);
SELECT set_config('scms.evt001_branch_a', '91000000-0000-4000-8000-000000000001', true);
SELECT set_config('scms.evt001_branch_b', '91000000-0000-4000-8000-000000000002', true);

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profile_role_assignments a
    JOIN public.roles r ON r.id=a.role_id AND r.name='admin' AND r.is_active
    JOIN public.role_permissions rp ON rp.role_id=r.id
    JOIN public.permissions p ON p.id=rp.permission_id AND p.key='manage_events'
    WHERE a.profile_id=current_setting('scms.evt001_actor_profile_id')::uuid
      AND a.scope_type='branch'
      AND a.branch_id=current_setting('scms.evt001_branch_a')::uuid
      AND a.is_active
  ) THEN
    RAISE EXCEPTION 'CORE-EVT-001 requires the branch-scoped admin fixture created by the PostgreSQL workflow.';
  END IF;
END;
$preflight$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('scms.evt001_actor_auth_id'), true);

DO $event_lifecycle$
DECLARE
  v_event public.events;
  v_updated public.events;
  v_cancelled public.events;
  v_registration public.event_registrations;
BEGIN
  v_event := public.manage_event('create', NULL, jsonb_build_object(
    'event_level','branch',
    'branch_id',current_setting('scms.evt001_branch_a'),
    'title','CORE-EVT-001 Branch Event',
    'description','Protected event authoring test.',
    'category','Worship Service',
    'start_time',(now()+interval '5 days')::text,
    'end_time',(now()+interval '5 days 2 hours')::text,
    'location','Main sanctuary',
    'recurrence','monthly',
    'recurrence_pattern','First Sunday',
    'recurrence_nth',1,
    'recurrence_weekday',0,
    'excluded_months','[0,7]'::jsonb,
    'recurrence_config','{"interval":1}'::jsonb
  ));
  IF v_event.created_by_profile_id <> current_setting('scms.evt001_actor_profile_id')::uuid
    OR v_event.branch_id <> current_setting('scms.evt001_branch_a')::uuid
    OR v_event.district_id <> '90000000-0000-4000-8000-000000000001'::uuid
    OR v_event.recurrence <> 'monthly'
    OR v_event.excluded_months <> '[0,7]'::jsonb THEN
    RAISE EXCEPTION 'Created event did not preserve its actor, branch/district scope, or recurrence fields.';
  END IF;

  v_registration := public.manage_event_registration(
    'register_guest', v_event.id, NULL, NULL, 'CORE-EVT-001 Guest', NULL, NULL
  );
  IF (SELECT registered_count FROM public.events WHERE id = v_event.id) <> 1 THEN
    RAISE EXCEPTION 'Event registered_count was not synchronized after guest registration.';
  END IF;
  PERFORM public.manage_event_registration('cancel', NULL, v_registration.id, NULL, NULL, NULL, NULL);
  IF (SELECT registered_count FROM public.events WHERE id = v_event.id) <> 0 THEN
    RAISE EXCEPTION 'Event registered_count was not synchronized after registration cancellation.';
  END IF;

  v_updated := public.manage_event('update', v_event.id, jsonb_build_object(
    'title','CORE-EVT-001 Updated Event',
    'description','Updated through the protected API.',
    'recurrence','weekly',
    'recurrence_pattern','Every Sunday',
    'status','ongoing'
  ));
  IF v_updated.title <> 'CORE-EVT-001 Updated Event'
    OR v_updated.description <> 'Updated through the protected API.'
    OR v_updated.recurrence <> 'weekly'
    OR v_updated.recurrence_pattern <> 'Every Sunday'
    OR v_updated.status <> 'ongoing' THEN
    RAISE EXCEPTION 'Event update did not persist supplied changes.';
  END IF;

  v_cancelled := public.manage_event('cancel', v_event.id, '{}'::jsonb);
  IF v_cancelled.status <> 'cancelled' THEN
    RAISE EXCEPTION 'Event cancellation did not preserve the event with cancelled status.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.events WHERE id=v_event.id) THEN
    RAISE EXCEPTION 'Cancellation unexpectedly deleted the event record.';
  END IF;
END;
$event_lifecycle$;

DO $scope_denial$
BEGIN
  BEGIN
    PERFORM public.manage_event('create', NULL, jsonb_build_object(
      'event_level','branch',
      'branch_id',current_setting('scms.evt001_branch_b'),
      'title','CORE-EVT-001 Out of Scope',
      'start_time',(now()+interval '6 days')::text,
      'end_time',(now()+interval '6 days 1 hour')::text
    ));
    RAISE EXCEPTION 'Branch-scoped administrator unexpectedly created an event in another branch.';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END;
$scope_denial$;

DO $invalid_payload$
BEGIN
  BEGIN
    PERFORM public.manage_event('create', NULL, jsonb_build_object(
      'event_level','branch',
      'branch_id',current_setting('scms.evt001_branch_a'),
      'district_id','90000000-0000-4000-8000-000000000002',
      'title','CORE-EVT-001 Mismatched District',
      'start_time',(now()+interval '6 days')::text,
      'end_time',(now()+interval '6 days 1 hour')::text
    ));
    RAISE EXCEPTION 'Mismatched branch/district event scope was unexpectedly accepted.';
  EXCEPTION WHEN invalid_parameter_value THEN
    NULL;
  END;

  BEGIN
    PERFORM public.manage_event('create', NULL, jsonb_build_object(
      'event_level','branch',
      'branch_id',current_setting('scms.evt001_branch_a'),
      'title','CORE-EVT-001 Invalid Recurrence End Date',
      'start_time',(now()+interval '6 days')::text,
      'end_time',(now()+interval '6 days 1 hour')::text,
      'recurrence','weekly',
      'recurrence_end_date',(now()+interval '2 days')::date::text
    ));
    RAISE EXCEPTION 'Recurrence end date before event start date was unexpectedly accepted.';
  EXCEPTION WHEN invalid_parameter_value THEN
    NULL;
  END;
END;
$invalid_payload$;

DO $least_privilege$
BEGIN
  IF has_table_privilege('authenticated','public.events','INSERT')
    OR has_table_privilege('authenticated','public.events','UPDATE')
    OR has_table_privilege('authenticated','public.events','DELETE')
    OR has_table_privilege('anon','public.events','INSERT')
    OR has_function_privilege('anon','public.manage_event(text,uuid,jsonb)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.manage_event(text,uuid,jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'Event authoring grants are not least-privilege.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.oid='private.manage_event(text,uuid,jsonb)'::regprocedure
      AND p.prosecdef
      AND EXISTS (SELECT 1 FROM unnest(p.proconfig) setting WHERE setting='search_path=""')
  ) THEN
    RAISE EXCEPTION 'Private event authoring function must be SECURITY DEFINER with an empty search_path.';
  END IF;
END;
$least_privilege$;

ROLLBACK;
