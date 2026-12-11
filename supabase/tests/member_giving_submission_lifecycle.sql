-- FIN-COMP-003 member giving submission, review and canonical receipt lifecycle.
-- Runs immediately after finance_transaction_lifecycle.sql so it can reuse the
-- isolated branch, finance officer, open period, cash account and income chart.

DO $member_giving_lifecycle$
DECLARE
  v_branch_id uuid := '10000000-0000-4000-8000-000000000001';
  v_member_auth uuid := 'a9000000-0000-4000-8000-000000000001';
  v_member_profile uuid := 'a9000000-0000-4000-8000-000000000002';
  v_other_member_auth uuid := 'a9000000-0000-4000-8000-000000000003';
  v_other_member_profile uuid := 'a9000000-0000-4000-8000-000000000004';
  v_finance_auth uuid := '96000000-0000-4000-8000-000000000002';
  v_cash_account_id uuid := '96000000-0000-4000-8000-000000000007';
  v_income_account_id uuid := '96000000-0000-4000-8000-000000000005';
  v_submission jsonb;
  v_replay jsonb;
  v_other_submission jsonb;
  v_mine jsonb;
  v_finance_queue jsonb;
  v_rejected jsonb;
  v_verified jsonb;
  v_posted jsonb;
  v_submission_id uuid;
  v_other_submission_id uuid;
  v_document_id uuid;
  v_journal_id uuid;
  v_error text;
  v_signature text;
BEGIN
  -- The member-giving table is intentionally RPC-only and protected by RLS.
  IF NOT (SELECT relrowsecurity
          FROM pg_class
          WHERE oid = 'public.member_giving_submissions'::regclass) THEN
    RAISE EXCEPTION 'Member giving submissions must have RLS enabled';
  END IF;

  IF has_table_privilege('authenticated', 'public.member_giving_submissions', 'SELECT')
     OR has_table_privilege('authenticated', 'public.member_giving_submissions', 'INSERT')
     OR has_table_privilege('authenticated', 'public.member_giving_submissions', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.member_giving_submissions', 'DELETE')
     OR has_table_privilege('anon', 'public.member_giving_submissions', 'SELECT')
     OR has_table_privilege('anon', 'public.member_giving_submissions', 'INSERT') THEN
    RAISE EXCEPTION 'Member giving clients must not have direct table access';
  END IF;

  FOR v_signature IN
    SELECT p.oid::regprocedure::text
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = ANY (ARRAY[
        'submit_member_giving',
        'get_my_giving_submissions',
        'get_finance_giving_submissions',
        'review_member_giving_submission'
      ]::text[])
  LOOP
    IF NOT has_function_privilege('authenticated', v_signature, 'EXECUTE') THEN
      RAISE EXCEPTION 'Authenticated role is missing member giving RPC execute grant: %', v_signature;
    END IF;
    IF has_function_privilege('anon', v_signature, 'EXECUTE')
       OR has_function_privilege('service_role', v_signature, 'EXECUTE') THEN
      RAISE EXCEPTION 'Member giving RPC is executable by an untrusted role: %', v_signature;
    END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM pg_proc p
      WHERE p.oid = to_regprocedure(v_signature)
        AND p.prosecdef
        AND EXISTS (
          SELECT 1
          FROM unnest(coalesce(p.proconfig, ARRAY[]::text[])) setting
          WHERE setting = 'search_path=""'
        )
    ) THEN
      RAISE EXCEPTION 'Member giving RPC must be SECURITY DEFINER with an empty search_path: %', v_signature;
    END IF;
  END LOOP;

  INSERT INTO auth.users (id, email) VALUES
    (v_member_auth, 'fin-comp-003-member@example.invalid'),
    (v_other_member_auth, 'fin-comp-003-other-member@example.invalid');

  INSERT INTO public.profiles (
    id, auth_user_id, branch_id, first_name, last_name, email
  ) VALUES
    (v_member_profile, v_member_auth, v_branch_id, 'Giving', 'Member', 'fin-comp-003-member@example.invalid'),
    (v_other_member_profile, v_other_member_auth, v_branch_id, 'Other', 'Member', 'fin-comp-003-other-member@example.invalid');

  UPDATE public.profiles
  SET portal_access_status = 'active'
  WHERE auth_user_id IN (v_member_auth, v_other_member_auth);

  -- Member submission is pending only; it must not create a receipt or journal.
  PERFORM set_config('request.jwt.claim.sub', v_member_auth::text, true);
  v_submission := public.submit_member_giving(
    'offering', 40, 'SLE', 'cash', NULL, NULL,
    'Sunday worship offering', 'a9000000-0000-4000-8000-000000000101'
  );
  v_submission_id := (v_submission->>'submission_id')::uuid;

  IF v_submission_id IS NULL
     OR v_submission->>'status' <> 'pending_verification'
     OR (v_submission->>'idempotent_replay')::boolean IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Member giving submission did not enter pending verification';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.financial_documents
    WHERE id = (v_submission->>'financial_document_id')::uuid
  ) OR EXISTS (
    SELECT 1 FROM public.giving_records gr
    WHERE gr.giver_profile_id = v_member_profile
      AND gr.created_at >= now() - interval '2 minutes'
  ) THEN
    RAISE EXCEPTION 'Submitting member giving must not create an accounting receipt or giving record';
  END IF;

  -- Same member/key/details returns the original submission; changed details fail.
  v_replay := public.submit_member_giving(
    'offering', 40, 'SLE', 'cash', NULL, NULL,
    'Sunday worship offering', 'a9000000-0000-4000-8000-000000000101'
  );
  IF (v_replay->>'submission_id')::uuid <> v_submission_id
     OR (v_replay->>'idempotent_replay')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Member giving retry did not return the original submission';
  END IF;

  BEGIN
    PERFORM public.submit_member_giving(
      'offering', 41, 'SLE', 'cash', NULL, NULL,
      'Changed amount must fail', 'a9000000-0000-4000-8000-000000000101'
    );
    RAISE EXCEPTION 'MEMBER_GIVING_EXPECTED_IDEMPOTENCY_CONFLICT';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'MEMBER_GIVING_EXPECTED_IDEMPOTENCY_CONFLICT' THEN RAISE; END IF;
    IF position('already used with different giving details' in lower(SQLERRM)) = 0 THEN RAISE; END IF;
  END;

  -- A second member's submission must not appear in the first member's history.
  PERFORM set_config('request.jwt.claim.sub', v_other_member_auth::text, true);
  v_other_submission := public.submit_member_giving(
    'tithe', 15, 'SLE', 'cash', NULL, NULL,
    'Other member tithe', 'a9000000-0000-4000-8000-000000000102'
  );
  v_other_submission_id := (v_other_submission->>'submission_id')::uuid;

  PERFORM set_config('request.jwt.claim.sub', v_member_auth::text, true);
  v_mine := public.get_my_giving_submissions();
  IF jsonb_array_length(v_mine->'submissions') <> 1
     OR (v_mine->'submissions'->0->>'id')::uuid <> v_submission_id THEN
    RAISE EXCEPTION 'Member giving history exposed another member submission or omitted the caller submission';
  END IF;

  -- Members cannot read the finance queue or make finance review decisions.
  BEGIN
    PERFORM public.get_finance_giving_submissions('branch', v_branch_id);
    RAISE EXCEPTION 'MEMBER_GIVING_EXPECTED_FINANCE_READ_DENIAL';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'MEMBER_GIVING_EXPECTED_FINANCE_READ_DENIAL' THEN RAISE; END IF;
    IF position('insufficient permission' in lower(SQLERRM)) = 0 THEN RAISE; END IF;
  END;

  BEGIN
    PERFORM public.review_member_giving_submission(
      v_submission_id, 'rejected', 'Member cannot review their own giving'
    );
    RAISE EXCEPTION 'MEMBER_GIVING_EXPECTED_REVIEW_DENIAL';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'MEMBER_GIVING_EXPECTED_REVIEW_DENIAL' THEN RAISE; END IF;
    IF position('insufficient permission' in lower(SQLERRM)) = 0 THEN RAISE; END IF;
  END;

  -- Finance Officer sees only the authorized branch queue.
  PERFORM set_config('request.jwt.claim.sub', v_finance_auth::text, true);
  v_finance_queue := public.get_finance_giving_submissions('branch', v_branch_id);
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_finance_queue->'submissions') AS item(value)
    WHERE item.value->>'id' = v_submission_id::text
      AND item.value->>'status' = 'pending_verification'
  ) OR NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_finance_queue->'submissions') AS item(value)
    WHERE item.value->>'id' = v_other_submission_id::text
      AND item.value->>'status' = 'pending_verification'
  ) THEN
    RAISE EXCEPTION 'Branch Finance Officer did not receive both newly submitted giving records (queue %, actor %, manage permission %)',
      v_finance_queue,
      private.current_profile_id(),
      private.has_permission('manage_finances', v_branch_id);
  END IF;

  -- Rejection records the decision but creates no financial document or giving record.
  v_rejected := public.review_member_giving_submission(
    v_other_submission_id, 'rejected', 'Payment reference could not be confirmed'
  );
  IF v_rejected->>'status' <> 'rejected'
     OR NOT EXISTS (
       SELECT 1 FROM public.member_giving_submissions
       WHERE id = v_other_submission_id
         AND status = 'rejected'
         AND reviewed_by_profile_id = '96000000-0000-4000-8000-000000000003'
         AND financial_document_id IS NULL
     )
     OR EXISTS (
       SELECT 1 FROM public.giving_records
       WHERE giver_profile_id = v_other_member_profile
     ) THEN
    RAISE EXCEPTION 'Rejected member giving submission created accounting records or lost its review audit';
  END IF;

  -- Verification atomically creates the canonical receipt/draft journal and links it.
  v_verified := public.review_member_giving_submission(
    p_submission_id => v_submission_id,
    p_decision => 'verified',
    p_review_note => 'Cash count confirmed',
    p_financial_account_id => v_cash_account_id,
    p_income_account_id => v_income_account_id,
    p_exchange_rate_to_base => 1,
    p_idempotency_key => 'a9000000-0000-4000-8000-000000000103'
  );
  v_document_id := (v_verified->>'financial_document_id')::uuid;

  IF v_verified->>'status' <> 'verified' OR v_document_id IS NULL THEN
    RAISE EXCEPTION 'Verified giving submission did not return its canonical receipt';
  END IF;

  SELECT d.journal_entry_id
  INTO v_journal_id
  FROM public.financial_documents d
  WHERE d.id = v_document_id
    AND d.document_type = 'receipt'
    AND d.status = 'approved';

  IF v_journal_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.journal_entries j
    WHERE j.id = v_journal_id
      AND j.status = 'draft'
      AND j.source_type = 'financial_document'
      AND j.source_id = v_document_id
  ) THEN
    RAISE EXCEPTION 'Giving verification did not create an approved receipt with a linked draft journal';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.member_giving_submissions
    WHERE id = v_submission_id
      AND status = 'verified'
      AND financial_document_id = v_document_id
      AND reviewed_by_profile_id = '96000000-0000-4000-8000-000000000003'
  ) OR NOT EXISTS (
    SELECT 1 FROM public.giving_records
    WHERE financial_document_id = v_document_id
      AND giver_profile_id = v_member_profile
      AND giving_type = 'offering'
  ) THEN
    RAISE EXCEPTION 'Verified giving submission is not linked to its canonical receipt and giving record';
  END IF;

  -- Approval/verification is not posting. Posting remains a separate permission-checked action.
  IF EXISTS (
    SELECT 1 FROM public.journal_entries
    WHERE id = v_journal_id AND status = 'posted'
  ) THEN
    RAISE EXCEPTION 'Member giving verification posted the journal without the separate posting action';
  END IF;

  v_posted := public.post_finance_journal_entry(v_journal_id);
  IF v_posted->>'status' <> 'posted'
     OR NOT EXISTS (
       SELECT 1 FROM public.journal_entries
       WHERE id = v_journal_id AND status = 'posted' AND posted_at IS NOT NULL
     ) THEN
    RAISE EXCEPTION 'Separate finance posting action did not post the verified giving journal';
  END IF;

  RAISE NOTICE 'Member giving submission, privacy, idempotency, review, canonical receipt and separate posting checks passed';
END
$member_giving_lifecycle$;
