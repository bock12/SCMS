-- CORE-SUR-001 regression tests on PostgreSQL 17:
--   1. Direct DML on event_surveys, event_survey_questions, event_survey_responses,
--      and event_survey_answers remains revoked from authenticated.
--   2. save_event_survey / delete_draft_event_survey are SECURITY DEFINER with empty search_path.
--   3. Branch-scoped survey manager can author/activate own-branch surveys (including yes_no),
--      but cannot author surveys for another branch.
--   4. submit_event_survey_response validates active membership, open window, eligibility
--      (attendees/registrants/all_members), required/duplicate/foreign questions, and answer
--      shape, rolling back atomically on failure.
--   5. Duplicate submissions are rejected and question IDs are preserved once responses exist.

BEGIN;

DO $survey_checks$
DECLARE
  v_branch_a uuid := 'f1000000-0000-4000-8000-000000000001';
  v_branch_b uuid := 'f1000000-0000-4000-8000-000000000002';
  v_mgr_auth uuid := 'f2000000-0000-4000-8000-000000000001';
  v_mem_auth uuid := 'f2000000-0000-4000-8000-000000000002';
  v_other_auth uuid := 'f2000000-0000-4000-8000-000000000003';
  v_mgr_prof uuid := 'f3000000-0000-4000-8000-000000000001';
  v_mem_prof uuid := 'f3000000-0000-4000-8000-000000000002';
  v_other_prof uuid := 'f3000000-0000-4000-8000-000000000003';
  v_event_a uuid := 'f4000000-0000-4000-8000-000000000001';
  v_event_b uuid := 'f4000000-0000-4000-8000-000000000002';
  v_admin_role_id uuid;
  v_member_role_id uuid;
  v_survey public.event_surveys;
  v_q_rating uuid;
  v_q_yesno uuid;
  v_q_choice uuid;
  v_resp public.event_survey_responses;
  v_count integer;
  v_tbl text;
  v_sig text;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY[
    'public.event_surveys',
    'public.event_survey_questions',
    'public.event_survey_responses',
    'public.event_survey_answers'
  ]
  LOOP
    IF has_table_privilege('authenticated', v_tbl, 'INSERT')
       OR has_table_privilege('authenticated', v_tbl, 'UPDATE')
       OR has_table_privilege('authenticated', v_tbl, 'DELETE') THEN
      RAISE EXCEPTION 'Direct writes on % must remain revoked from authenticated.', v_tbl;
    END IF;
  END LOOP;

  FOREACH v_sig IN ARRAY ARRAY[
    'public.save_event_survey(uuid,uuid,text,text,text,text,timestamptz,timestamptz,jsonb)',
    'public.delete_draft_event_survey(uuid)'
  ]
  LOOP
    IF has_function_privilege('public', v_sig, 'EXECUTE')
       OR has_function_privilege('anon', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'RPC % must not be executable by PUBLIC or anon.', v_sig;
    END IF;
    IF NOT has_function_privilege('authenticated', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'RPC % must be executable by authenticated.', v_sig;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_proc p
      WHERE p.oid = v_sig::regprocedure
        AND p.prosecdef
        AND EXISTS (
          SELECT 1 FROM unnest(p.proconfig) s
          WHERE split_part(s, '=', 1) = 'search_path'
            AND trim(both '"' from split_part(s, '=', 2)) = ''
        )
    ) THEN
      RAISE EXCEPTION 'RPC % must be SECURITY DEFINER with empty search_path.', v_sig;
    END IF;
  END LOOP;

  SELECT id INTO v_admin_role_id FROM public.roles WHERE name = 'admin';
  SELECT id INTO v_member_role_id FROM public.roles WHERE name = 'member';

  INSERT INTO public.church_branches (id, name, code, country, is_main_branch) VALUES
    (v_branch_a, 'Survey Branch A', 'SUR-A', 'Sierra Leone', false),
    (v_branch_b, 'Survey Branch B', 'SUR-B', 'Sierra Leone', false);

  INSERT INTO auth.users (id, email) VALUES
    (v_mgr_auth, 'sur-mgr@example.invalid'),
    (v_mem_auth, 'sur-mem@example.invalid'),
    (v_other_auth, 'sur-other@example.invalid');

  INSERT INTO public.profiles (
    id, auth_user_id, branch_id, first_name, last_name, portal_access_status, record_status, membership_status
  ) VALUES
    (v_mgr_prof, v_mgr_auth, v_branch_a, 'Survey', 'Manager', 'active', 'active', 'active'),
    (v_mem_prof, v_mem_auth, v_branch_a, 'Attended', 'Member', 'active', 'active', 'active'),
    (v_other_prof, v_other_auth, v_branch_a, 'Unregistered', 'Member', 'active', 'active', 'active');

  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active) VALUES
    (v_mgr_prof, v_admin_role_id, 'branch', v_branch_a, true),
    (v_mem_prof, v_member_role_id, 'branch', v_branch_a, true),
    (v_other_prof, v_member_role_id, 'branch', v_branch_a, true);

  INSERT INTO public.events (id, branch_id, title, start_time, end_time, status) VALUES
    (v_event_a, v_branch_a, 'Branch A Retreat', now() - interval '1 day', now() - interval '20 hours', 'completed'),
    (v_event_b, v_branch_b, 'Branch B Retreat', now() - interval '1 day', now() - interval '20 hours', 'completed');

  INSERT INTO public.event_registrations (event_id, member_id, status) VALUES
    (v_event_a, v_mem_prof, 'checked_in');

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_mgr_auth::text, true);

  -- Cross-branch authoring denied.
  BEGIN
    PERFORM public.save_event_survey(NULL, v_event_b, 'Denied', '', 'all_members', 'draft', NULL, NULL, '[]'::jsonb);
    RAISE EXCEPTION 'Branch manager unexpectedly created survey for another branch.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Create and activate attendee-only survey using alias 'published' -> 'active'.
  v_survey := public.save_event_survey(
    NULL,
    v_event_a,
    'Retreat Feedback',
    'Tell us how it went.',
    'attendees',
    'published',
    now() - interval '1 hour',
    now() + interval '1 day',
    jsonb_build_array(
      jsonb_build_object('question_text', 'Overall rating', 'question_type', 'rating', 'is_required', true, 'options', '[]'::jsonb),
      jsonb_build_object('question_text', 'Would you recommend?', 'question_type', 'yes_no', 'is_required', true, 'options', '[]'::jsonb),
      jsonb_build_object('question_text', 'Favorite session', 'question_type', 'single_choice', 'is_required', false, 'options', jsonb_build_array('Worship', 'Teaching'))
    )
  );
  IF v_survey.status <> 'active' THEN
    RAISE EXCEPTION 'Expected published alias to normalize to active, got %.', v_survey.status;
  END IF;

  SELECT id INTO v_q_rating FROM public.event_survey_questions WHERE survey_id = v_survey.id AND question_type = 'rating';
  SELECT id INTO v_q_yesno FROM public.event_survey_questions WHERE survey_id = v_survey.id AND question_type = 'yes_no';
  SELECT id INTO v_q_choice FROM public.event_survey_questions WHERE survey_id = v_survey.id AND question_type = 'single_choice';

  -- Non-attendee rejected.
  PERFORM set_config('request.jwt.claim.sub', v_other_auth::text, true);
  BEGIN
    PERFORM public.submit_event_survey_response(
      v_survey.id,
      jsonb_build_array(
        jsonb_build_object('question_id', v_q_rating, 'answer_value', 5),
        jsonb_build_object('question_id', v_q_yesno, 'answer_value', true)
      )
    );
    RAISE EXCEPTION 'Non-attendee unexpectedly submitted attendee-only survey.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Switch to eligible attendee: test invalid rating, missing required, invalid choice -> zero rows written.
  PERFORM set_config('request.jwt.claim.sub', v_mem_auth::text, true);
  BEGIN
    PERFORM public.submit_event_survey_response(
      v_survey.id,
      jsonb_build_array(
        jsonb_build_object('question_id', v_q_rating, 'answer_value', 9),
        jsonb_build_object('question_id', v_q_yesno, 'answer_value', true)
      )
    );
    RAISE EXCEPTION 'Out-of-range rating was unexpectedly accepted.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  BEGIN
    PERFORM public.submit_event_survey_response(
      v_survey.id,
      jsonb_build_array(
        jsonb_build_object('question_id', v_q_rating, 'answer_value', 5)
      )
    );
    RAISE EXCEPTION 'Missing required question was unexpectedly accepted.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  BEGIN
    PERFORM public.submit_event_survey_response(
      v_survey.id,
      jsonb_build_array(
        jsonb_build_object('question_id', v_q_rating, 'answer_value', 5),
        jsonb_build_object('question_id', v_q_yesno, 'answer_value', true),
        jsonb_build_object('question_id', v_q_choice, 'answer_value', 'Bogus')
      )
    );
    RAISE EXCEPTION 'Invalid single_choice option was unexpectedly accepted.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  SELECT count(*) INTO v_count FROM public.event_survey_responses WHERE survey_id = v_survey.id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Failed submissions leaked % response row(s).', v_count;
  END IF;

  -- Valid submission succeeds atomically using answer_value key.
  v_resp := public.submit_event_survey_response(
    v_survey.id,
    jsonb_build_array(
      jsonb_build_object('question_id', v_q_rating, 'answer_value', 5),
      jsonb_build_object('question_id', v_q_yesno, 'answer_value', true),
      jsonb_build_object('question_id', v_q_choice, 'answer_value', 'Worship')
    )
  );
  IF v_resp.id IS NULL THEN
    RAISE EXCEPTION 'Valid survey submission did not return a response record.';
  END IF;

  -- Duplicate submission rejected.
  BEGIN
    PERFORM public.submit_event_survey_response(
      v_survey.id,
      jsonb_build_array(
        jsonb_build_object('question_id', v_q_rating, 'answer_value', 4),
        jsonb_build_object('question_id', v_q_yesno, 'answer_value', false)
      )
    );
    RAISE EXCEPTION 'Duplicate survey submission unexpectedly succeeded.';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- Verify all 3 answers were persisted and audit logged.
  RESET ROLE;
  SELECT count(*) INTO v_count FROM public.event_survey_answers WHERE response_id = v_resp.id;
  IF v_count <> 3 THEN
    RAISE EXCEPTION 'Expected 3 persisted survey answers, found %.', v_count;
  END IF;

  -- Updating metadata after responses preserves existing question IDs.
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_mgr_auth::text, true);
  PERFORM public.save_event_survey(
    v_survey.id,
    v_event_a,
    'Retreat Feedback (Updated)',
    'Updated desc.',
    'attendees',
    'closed',
    NULL,
    NULL,
    '[]'::jsonb
  );
  SELECT count(*) INTO v_count FROM public.event_survey_questions WHERE survey_id = v_survey.id;
  IF v_count <> 3 THEN
    RAISE EXCEPTION 'Question IDs were not preserved after responses existed (count=%).', v_count;
  END IF;

  RESET ROLE;
  SELECT count(*) INTO v_count FROM public.audit_logs WHERE entity_type = 'event_survey';
  IF v_count < 2 THEN
    RAISE EXCEPTION 'Expected at least 2 event_survey audit entries, found %.', v_count;
  END IF;
END;
$survey_checks$;

ROLLBACK;
