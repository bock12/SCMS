-- CORE-ATT-001: Branch-scoped attendance workflow, event linkage, duplicate safety,
-- session close/reopen lifecycle, audited corrections, and least-privilege checks.
BEGIN;

-- Isolated district/branches, users, and role fixtures inside rolled-back transaction
INSERT INTO public.districts (id, name, region, country) VALUES
  ('c1000000-0000-4000-8000-000000000001', 'ATT District A', 'West', 'Sierra Leone'),
  ('c1000000-0000-4000-8000-000000000002', 'ATT District B', 'North', 'Sierra Leone');

INSERT INTO public.church_branches (id, district_id, name, code, country) VALUES
  ('c2000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000001', 'ATT Branch A', 'ATT-A', 'Sierra Leone'),
  ('c2000000-0000-4000-8000-000000000002', 'c1000000-0000-4000-8000-000000000002', 'ATT Branch B', 'ATT-B', 'Sierra Leone');

INSERT INTO auth.users (id, email, raw_app_meta_data) VALUES
  ('c3000000-0000-4000-8000-000000000001', 'att-coord-a@example.invalid', '{}'::jsonb),
  ('c3000000-0000-4000-8000-000000000002', 'att-viewer-a@example.invalid', '{}'::jsonb),
  ('c3000000-0000-4000-8000-000000000003', 'att-member-a@example.invalid', '{}'::jsonb);

INSERT INTO public.profiles (
  id, auth_user_id, branch_id, first_name, last_name,
  record_status, portal_access_status, membership_status
) VALUES
  ('c4000000-0000-4000-8000-000000000001', 'c3000000-0000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000001', 'ATT', 'Coordinator', 'active', 'active', 'active'),
  ('c4000000-0000-4000-8000-000000000002', 'c3000000-0000-4000-8000-000000000002', 'c2000000-0000-4000-8000-000000000001', 'ATT', 'Viewer', 'active', 'active', 'active'),
  ('c4000000-0000-4000-8000-000000000003', 'c3000000-0000-4000-8000-000000000003', 'c2000000-0000-4000-8000-000000000001', 'ATT', 'MemberA', 'active', 'active', 'active'),
  ('c4000000-0000-4000-8000-000000000004', NULL, 'c2000000-0000-4000-8000-000000000001', 'ATT', 'InactiveA', 'active', 'not_invited', 'inactive'),
  ('c4000000-0000-4000-8000-000000000005', NULL, 'c2000000-0000-4000-8000-000000000002', 'ATT', 'MemberB', 'active', 'not_invited', 'active');

-- Create custom attendance viewer role so viewer lacks manage_attendance
INSERT INTO public.roles (id, name, description, is_system, is_active) VALUES
  ('c5000000-0000-4000-8000-000000000001', 'att_viewer_test', 'Attendance read-only test role', false, true);

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT 'c5000000-0000-4000-8000-000000000001', p.id
FROM public.permissions p
WHERE p.key IN ('view_attendance', 'view_audit_logs');

INSERT INTO public.profile_role_assignments (
  profile_id, role_id, scope_type, branch_id, district_id, assigned_at, is_active
)
SELECT 'c4000000-0000-4000-8000-000000000001', r.id, 'branch', 'c2000000-0000-4000-8000-000000000001', NULL, now(), true
FROM public.roles r WHERE r.name = 'pastor';

INSERT INTO public.profile_role_assignments (
  profile_id, role_id, scope_type, branch_id, district_id, assigned_at, is_active
) VALUES
  ('c4000000-0000-4000-8000-000000000002', 'c5000000-0000-4000-8000-000000000001', 'branch', 'c2000000-0000-4000-8000-000000000001', NULL, now(), true);

INSERT INTO public.profile_role_assignments (
  profile_id, role_id, scope_type, branch_id, district_id, assigned_at, is_active
)
SELECT 'c4000000-0000-4000-8000-000000000003', r.id, 'branch', 'c2000000-0000-4000-8000-000000000001', NULL, now(), true
FROM public.roles r WHERE r.name = 'member';

INSERT INTO public.events (
  id, branch_id, district_id, title, start_time, end_time, status, created_by_profile_id
) VALUES (
  'c6000000-0000-4000-8000-000000000001',
  'c2000000-0000-4000-8000-000000000001',
  'c1000000-0000-4000-8000-000000000001',
  'CORE-ATT-001 Branch Revival',
  now() + interval '1 day',
  now() + interval '1 day 2 hours',
  'upcoming',
  'c4000000-0000-4000-8000-000000000001'
);

SET LOCAL ROLE authenticated;

-- 1. Branch Coordinator full lifecycle
SELECT set_config('request.jwt.claim.sub', 'c3000000-0000-4000-8000-000000000001', true);

DO $coordinator_lifecycle$
DECLARE
  v_session jsonb;
  v_session_id uuid;
  v_evt_session_1 jsonb;
  v_evt_session_2 jsonb;
  v_rec jsonb;
  v_audit jsonb;
  v_audit_count integer;
BEGIN
  -- Create standalone session
  v_session := public.manage_attendance(
    'create_session', NULL, 'c2000000-0000-4000-8000-000000000001',
    'Sunday Morning Sanctuary Roll', CURRENT_DATE, 'service', NULL, 'present', 'First service headcount'
  );
  v_session_id := (v_session->>'id')::uuid;
  IF (v_session->>'status') <> 'open' OR (v_session->>'notes') <> 'First service headcount' THEN
    RAISE EXCEPTION 'Created attendance session did not initialize open status and notes.';
  END IF;
  PERFORM set_config('scms.att_session_id', v_session_id::text, true);

  -- Create event-linked session and verify idempotency on repeat
  v_evt_session_1 := public.create_event_attendance_session(
    'c2000000-0000-4000-8000-000000000001',
    'c6000000-0000-4000-8000-000000000001',
    NULL, NULL, 'event', 'Revival check-in sheet'
  );
  v_evt_session_2 := public.create_event_attendance_session(
    'c2000000-0000-4000-8000-000000000001',
    'c6000000-0000-4000-8000-000000000001',
    NULL, NULL, 'event', 'Duplicate retry'
  );
  IF (v_evt_session_1->>'id') <> (v_evt_session_2->>'id') OR (v_evt_session_1->>'event_id') <> 'c6000000-0000-4000-8000-000000000001' THEN
    RAISE EXCEPTION 'Event-linked session creation did not deduplicate idempotently.';
  END IF;

  -- Record attendance + duplicate idempotency
  v_rec := public.manage_attendance(
    'record', v_session_id, NULL, NULL, NULL, NULL,
    'c4000000-0000-4000-8000-000000000003', 'present', 'Arrived on time'
  );
  IF (v_rec->>'attendance_status') <> 'present' OR (v_rec->>'check_in_time') IS NULL THEN
    RAISE EXCEPTION 'Recording present member failed to set status and check_in_time.';
  END IF;

  PERFORM public.manage_attendance(
    'record', v_session_id, NULL, NULL, NULL, NULL,
    'c4000000-0000-4000-8000-000000000003', 'present', 'Arrived on time'
  );
  v_audit := public.get_attendance_audit_history(NULL, v_session_id, 50);
  SELECT count(*) INTO v_audit_count
  FROM jsonb_array_elements(v_audit) el
  WHERE el->>'action' IN ('attendance.recorded', 'attendance.updated');
  IF v_audit_count <> 1 THEN
    RAISE EXCEPTION 'Identical duplicate record emitted extra audit logs (count=%).', v_audit_count;
  END IF;

  -- Update to excused clears check_in_time and emits attendance.updated
  v_rec := public.manage_attendance(
    'record', v_session_id, NULL, NULL, NULL, NULL,
    'c4000000-0000-4000-8000-000000000003', 'excused', 'Family travel'
  );
  IF (v_rec->>'attendance_status') <> 'excused' OR (v_rec->>'check_in_time') IS NOT NULL THEN
    RAISE EXCEPTION 'Updating status to excused did not clear check_in_time.';
  END IF;

  -- Reject cross-branch member and inactive member
  BEGIN
    PERFORM public.manage_attendance('record', v_session_id, NULL, NULL, NULL, NULL,
      'c4000000-0000-4000-8000-000000000005', 'present', NULL);
    RAISE EXCEPTION 'Cross-branch member was unexpectedly recorded in Branch A session.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.manage_attendance('record', v_session_id, NULL, NULL, NULL, NULL,
      'c4000000-0000-4000-8000-000000000004', 'present', NULL);
    RAISE EXCEPTION 'Inactive member was unexpectedly recorded.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Reject cross-branch session creation
  BEGIN
    PERFORM public.manage_attendance('create_session', NULL, 'c2000000-0000-4000-8000-000000000002',
      'Unauthorized Branch B Session', CURRENT_DATE, 'service', NULL, 'present', NULL);
    RAISE EXCEPTION 'Branch A coordinator unexpectedly created a session in Branch B.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Close session and confirm record is blocked while audited correction works
  v_session := public.manage_attendance('close_session', v_session_id, NULL, NULL, NULL, NULL, NULL, 'present', 'Roll finalized');
  IF (v_session->>'status') <> 'closed' THEN
    RAISE EXCEPTION 'close_session did not transition status to closed.';
  END IF;

  BEGIN
    PERFORM public.manage_attendance('record', v_session_id, NULL, NULL, NULL, NULL,
      'c4000000-0000-4000-8000-000000000003', 'present', NULL);
    RAISE EXCEPTION 'record unexpectedly succeeded on a closed session.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  BEGIN
    PERFORM public.manage_attendance('correct', v_session_id, NULL, NULL, NULL, NULL,
      'c4000000-0000-4000-8000-000000000003', 'present', '   ');
    RAISE EXCEPTION 'correct unexpectedly succeeded without a non-empty reason.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  v_rec := public.manage_attendance('correct', v_session_id, NULL, NULL, NULL, NULL,
    'c4000000-0000-4000-8000-000000000003', 'late', 'Verified usher entry sheet');
  IF (v_rec->>'attendance_status') <> 'late' OR (v_rec->>'correction_reason') <> 'Verified usher entry sheet' THEN
    RAISE EXCEPTION 'Audited correction did not persist status and correction_reason.';
  END IF;

  -- No-op correction with identical status & reason must be rejected
  BEGIN
    PERFORM public.manage_attendance('correct', v_session_id, NULL, NULL, NULL, NULL,
      'c4000000-0000-4000-8000-000000000003', 'late', 'Verified usher entry sheet');
    RAISE EXCEPTION 'No-op correction was unexpectedly accepted.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  -- Reopen session
  v_session := public.manage_attendance('reopen_session', v_session_id, NULL, NULL, NULL, NULL, NULL, 'present', 'Reopened for late arrivals');
  IF (v_session->>'status') <> 'open' THEN
    RAISE EXCEPTION 'reopen_session did not restore open status.';
  END IF;
END;
$coordinator_lifecycle$;

-- 2. Read-only view_attendance user cannot write but can inspect Branch A audit logs
SELECT set_config('request.jwt.claim.sub', 'c3000000-0000-4000-8000-000000000002', true);

DO $viewer_checks$
DECLARE
  v_session_id uuid := current_setting('scms.att_session_id')::uuid;
  v_audit jsonb;
BEGIN
  BEGIN
    PERFORM public.manage_attendance('create_session', NULL, 'c2000000-0000-4000-8000-000000000001',
      'Viewer Unauthorized Session', CURRENT_DATE, 'service', NULL, 'present', NULL);
    RAISE EXCEPTION 'Read-only viewer unexpectedly created an attendance session.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  v_audit := public.get_attendance_audit_history('c2000000-0000-4000-8000-000000000001', v_session_id, 50);
  IF jsonb_array_length(v_audit) < 5 THEN
    RAISE EXCEPTION 'Attendance audit history returned fewer entries than expected.';
  END IF;

  BEGIN
    PERFORM public.get_attendance_audit_history('c2000000-0000-4000-8000-000000000002', NULL, 20);
    RAISE EXCEPTION 'Branch A viewer unexpectedly accessed Branch B attendance audit logs.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$viewer_checks$;

-- 3. Regular member without attendance permissions cannot query attendance audit RPC
SELECT set_config('request.jwt.claim.sub', 'c3000000-0000-4000-8000-000000000003', true);

DO $member_denial$
BEGIN
  BEGIN
    PERFORM public.get_attendance_audit_history('c2000000-0000-4000-8000-000000000001', NULL, 20);
    RAISE EXCEPTION 'Regular member unexpectedly accessed attendance audit history.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$member_denial$;

-- 4. Security hardening, grants, and least-privilege checks
DO $hardening_checks$
DECLARE
  v_sig text;
BEGIN
  FOREACH v_sig IN ARRAY ARRAY[
    'private.manage_attendance(text,uuid,uuid,text,date,text,uuid,text,text)',
    'private.create_event_attendance_session(uuid,uuid,text,date,text,text)',
    'public.create_event_attendance_session(uuid,uuid,text,date,text,text)',
    'private.get_attendance_audit_history(uuid,uuid,integer)',
    'public.get_attendance_audit_history(uuid,uuid,integer)'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_proc p
      WHERE p.oid = to_regprocedure(v_sig)
        AND p.prosecdef
        AND EXISTS (SELECT 1 FROM unnest(p.proconfig) s WHERE s = 'search_path=""')
    ) THEN
      RAISE EXCEPTION 'Routine % must be SECURITY DEFINER with search_path=""', v_sig;
    END IF;
    IF has_function_privilege('anon', v_sig, 'EXECUTE')
      OR has_function_privilege('service_role', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'Untrusted role must not execute % directly.', v_sig;
    END IF;
  END LOOP;

  IF NOT has_function_privilege('authenticated', 'public.create_event_attendance_session(uuid,uuid,text,date,text,text)', 'EXECUTE')
    OR NOT has_function_privilege('authenticated', 'public.get_attendance_audit_history(uuid,uuid,integer)', 'EXECUTE')
    OR NOT has_function_privilege('authenticated', 'public.manage_attendance(text,uuid,uuid,text,date,text,uuid,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Authenticated role is missing expected attendance RPC EXECUTE grant.';
  END IF;

  IF has_table_privilege('authenticated', 'public.attendance_sessions', 'INSERT')
    OR has_table_privilege('authenticated', 'public.attendance_sessions', 'UPDATE')
    OR has_table_privilege('authenticated', 'public.attendance_sessions', 'DELETE')
    OR has_table_privilege('authenticated', 'public.attendance_records', 'INSERT')
    OR has_table_privilege('authenticated', 'public.attendance_records', 'UPDATE')
    OR has_table_privilege('authenticated', 'public.attendance_records', 'DELETE')
    OR has_table_privilege('authenticated', 'public.audit_logs', 'INSERT')
    OR has_table_privilege('authenticated', 'public.audit_logs', 'UPDATE')
    OR has_table_privilege('authenticated', 'public.audit_logs', 'DELETE') THEN
    RAISE EXCEPTION 'Direct table DML must remain revoked on attendance and audit tables.';
  END IF;
END;
$hardening_checks$;

ROLLBACK;
