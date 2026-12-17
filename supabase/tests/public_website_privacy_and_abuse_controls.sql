-- WEB-CMS-004 (WEB-PRIV-01, WEB-PRIV-02, WEB-PRIV-03, WEB-ABUSE-01) disposable PostgreSQL 17 tests.
BEGIN;

DO $privilege_and_schema_checks$
DECLARE
  v_role text;
  v_table text;
  v_priv text;
  v_fn regprocedure;
  v_bad_overload_count integer;
BEGIN
  -- 1. Ensure private abuse tables & public submission tables enforce RLS with zero direct client grants
  FOR v_table IN
    SELECT unnest(ARRAY[
      'private.public_rate_limit_buckets',
      'private.public_idempotency_keys',
      'public.public_contact_inquiries',
      'public.public_news_subscribers',
      'public.public_news_views',
      'public.public_giving_donations'
    ])
  LOOP
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = v_table::regclass) THEN
      RAISE EXCEPTION 'RLS must be enabled on table %.', v_table;
    END IF;

    FOREACH v_role IN ARRAY ARRAY['public', 'anon', 'authenticated'] LOOP
      FOREACH v_priv IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
        IF has_table_privilege(v_role, v_table, v_priv) THEN
          RAISE EXCEPTION 'Role % unexpectedly holds direct % privilege on %.', v_role, v_priv, v_table;
        END IF;
      END LOOP;
    END LOOP;
  END LOOP;

  -- 2. Private rate-limit/idempotency/auth helpers must deny PUBLIC, anon, authenticated, and service_role
  FOR v_fn IN
    SELECT unnest(ARRAY[
      'private.public_request_source_key(text)',
      'private.enforce_public_rate_limit(text,text,integer,interval)',
      'private.try_public_cooldown_gate(text,text,interval)',
      'private.lookup_public_idempotency(text,text,jsonb)',
      'private.store_public_idempotency(text,text,jsonb,jsonb)',
      'private.profile_has_scoped_permission_target(uuid,text[],uuid)',
      'private.actor_can_view_contact_inquiry(public.public_contact_inquiries,uuid)'
    ]::regprocedure[])
  LOOP
    FOREACH v_role IN ARRAY ARRAY['public', 'anon', 'authenticated', 'service_role'] LOOP
      IF has_function_privilege(v_role, v_fn, 'EXECUTE') THEN
        RAISE EXCEPTION 'Role % unexpectedly holds EXECUTE on private helper %.', v_role, v_fn::text;
      END IF;
    END LOOP;
  END LOOP;

  -- 3. Public RPCs must not keep legacy overloaded signatures
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'submit_public_contact_inquiry',
        'list_public_contact_inquiries',
        'update_public_contact_inquiry',
        'delete_public_contact_inquiry',
        'subscribe_to_church_news',
        'unsubscribe_from_church_news',
        'increment_public_news_view',
        'submit_public_giving_donation',
        'submit_public_event_rsvp'
      )
    GROUP BY p.proname
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Overloaded public RPC signatures detected after WEB-CMS-004 migration.';
  END IF;

  -- 4. Public write RPCs must execute ONLY as anon & authenticated, SECURITY DEFINER, search_path=""
  FOR v_fn IN
    SELECT unnest(ARRAY[
      'public.submit_public_contact_inquiry(text,text,text,text,uuid,text,text,text)',
      'public.subscribe_to_church_news(text,text,boolean,text)',
      'public.unsubscribe_from_church_news(text,text)',
      'public.increment_public_news_view(text,text)',
      'public.submit_public_giving_donation(text,text,numeric,text,text,text,text,uuid,text,boolean,text,text)',
      'public.submit_public_event_rsvp(uuid,text,text,text,text)'
    ]::regprocedure[])
  LOOP
    IF NOT has_function_privilege('anon', v_fn, 'EXECUTE')
       OR NOT has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'Public RPC % must be executable by anon and authenticated.', v_fn::text;
    END IF;
    IF has_function_privilege('public', v_fn, 'EXECUTE')
       OR has_function_privilege('service_role', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'Public RPC % must not grant EXECUTE to PUBLIC or service_role.', v_fn::text;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_proc p
      WHERE p.oid = v_fn
        AND p.prosecdef
        AND EXISTS (
          SELECT 1 FROM unnest(p.proconfig) s
          WHERE split_part(s, '=', 1) = 'search_path'
            AND trim(both '"' FROM split_part(s, '=', 2)) = ''
        )
    ) THEN
      RAISE EXCEPTION 'Public RPC % must be SECURITY DEFINER with search_path="".', v_fn::text;
    END IF;
  END LOOP;

  -- 5. Staff contact inquiry RPCs must restrict EXECUTE to authenticated only
  FOR v_fn IN
    SELECT unnest(ARRAY[
      'public.list_public_contact_inquiries(text,uuid,text)',
      'public.update_public_contact_inquiry(uuid,text,uuid,boolean,text,text)',
      'public.delete_public_contact_inquiry(uuid)'
    ]::regprocedure[])
  LOOP
    IF has_function_privilege('anon', v_fn, 'EXECUTE')
       OR has_function_privilege('public', v_fn, 'EXECUTE')
       OR has_function_privilege('service_role', v_fn, 'EXECUTE')
       OR NOT has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'Staff inquiry RPC % has invalid execute privileges.', v_fn::text;
    END IF;
  END LOOP;
END;
$privilege_and_schema_checks$;

DO $seed_fixtures$
DECLARE
  v_dist uuid := 'e4000000-0000-4000-8000-000000000001';
  v_branch uuid := 'e4000000-0000-4000-8000-000000000002';
  v_event uuid := 'e4000000-0000-4000-8000-000000000003';
  v_admin_auth uuid := 'e4000000-0000-4000-8000-000000000011';
  v_admin_prof uuid := 'e4000000-0000-4000-8000-000000000012';
  v_pastor_auth uuid := 'e4000000-0000-4000-8000-000000000021';
  v_pastor_prof uuid := 'e4000000-0000-4000-8000-000000000022';
  v_super_auth uuid := 'e4000000-0000-4000-8000-000000000031';
  v_super_prof uuid := 'e4000000-0000-4000-8000-000000000032';
  v_role_admin uuid;
  v_role_pastor uuid;
  v_role_super uuid;
BEGIN
  INSERT INTO public.districts (id, name, region, country, status)
  VALUES (v_dist, 'Privacy Test District', 'West', 'Sierra Leone', 'active');

  INSERT INTO public.church_branches (id, district_id, name, code, status, is_main_branch)
  VALUES (v_branch, v_dist, 'Privacy Test Branch', 'PRV-01', 'active', false);

  INSERT INTO public.events (id, title, branch_id, start_time, end_time, status, registered_count, max_attendees)
  VALUES (v_event, 'Privacy Test Gathering', v_branch, now() + interval '5 days', now() + interval '5 days 2 hours', 'upcoming', 0, 50);

  INSERT INTO auth.users (id, email)
  VALUES
    (v_admin_auth, 'tech-admin-priv@example.invalid'),
    (v_pastor_auth, 'pastor-priv@example.invalid'),
    (v_super_auth, 'super-priv@example.invalid');

  INSERT INTO public.profiles (id, auth_user_id, branch_id, first_name, last_name, portal_access_status)
  VALUES
    (v_admin_prof, v_admin_auth, v_branch, 'Tech', 'Admin', 'active'),
    (v_pastor_prof, v_pastor_auth, v_branch, 'Sarah', 'Pastor', 'active'),
    (v_super_prof, v_super_auth, v_branch, 'Root', 'Steward', 'active');

  SELECT id INTO v_role_admin FROM public.roles WHERE name = 'admin' LIMIT 1;
  SELECT id INTO v_role_pastor FROM public.roles WHERE name = 'pastor' LIMIT 1;
  SELECT id INTO v_role_super FROM public.roles WHERE name = 'super_admin' LIMIT 1;

  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  VALUES
    (v_admin_prof, v_role_admin, 'church', NULL, true),
    (v_pastor_prof, v_role_pastor, 'branch', v_branch, true),
    (v_super_prof, v_role_super, 'church', NULL, true);
END;
$seed_fixtures$;

-- Anonymous behavior tests (pastoral contact submission, news consent/unsubscribe, opt-in giving, idempotency & rate limits)
SET LOCAL ROLE anon;
SELECT set_config('request.headers', '{"x-forwarded-for":"198.51.100.10"}', true);

DO $anon_workflow_checks$
DECLARE
  v_std_res jsonb;
  v_prayer_res jsonb;
  v_prayer_replay jsonb;
  v_sub_res jsonb;
  v_unsub_token text;
  v_unsub_hash text;
  v_unsub_res jsonb;
  v_email_unsub jsonb;
  v_gift_res jsonb;
  v_gift_replay jsonb;
  v_rsvp_res jsonb;
  v_rsvp_replay jsonb;
  v_view_1 integer;
  v_view_2 integer;
  v_view_3 integer;
  i integer;
BEGIN
  -- WEB-PRIV-01: prayer / pastoral_care receive pastoral_confidential; standard stays standard
  v_std_res := public.submit_public_contact_inquiry(
    'Visitor Standard',
    'std.visitor@example.invalid',
    NULL,
    'general',
    'e4000000-0000-4000-8000-000000000002'::uuid,
    'Directions',
    'Where is visitor parking?',
    'pg-contact-std-01'
  );
  IF v_std_res->>'confidentiality_tier' <> 'standard' THEN
    RAISE EXCEPTION 'Expected standard tier, got %.', v_std_res->>'confidentiality_tier';
  END IF;

  v_prayer_res := public.submit_public_contact_inquiry(
    'Prayer Seeker',
    'prayer.seeker@example.invalid',
    NULL,
    'prayer',
    'e4000000-0000-4000-8000-000000000002'::uuid,
    'Confidential Prayer',
    'Please pray for family healing.',
    'pg-contact-prayer-01'
  );
  IF v_prayer_res->>'confidentiality_tier' <> 'pastoral_confidential' THEN
    RAISE EXCEPTION 'Expected pastoral_confidential tier for prayer inquiry.';
  END IF;

  -- Idempotency replay returns identical receipt without inserting duplicate
  v_prayer_replay := public.submit_public_contact_inquiry(
    'Prayer Seeker',
    'prayer.seeker@example.invalid',
    NULL,
    'prayer',
    'e4000000-0000-4000-8000-000000000002'::uuid,
    'Confidential Prayer',
    'Please pray for family healing.',
    'pg-contact-prayer-01'
  );
  IF v_prayer_replay->>'inquiry_id' <> v_prayer_res->>'inquiry_id' THEN
    RAISE EXCEPTION 'Idempotent contact replay produced duplicate ID.';
  END IF;

  -- Mismatched payload with same idempotency key fails
  BEGIN
    PERFORM public.submit_public_contact_inquiry(
      'Prayer Seeker',
      'prayer.seeker@example.invalid',
      NULL,
      'prayer',
      'e4000000-0000-4000-8000-000000000002'::uuid,
      'Tampered Subject',
      'Changed message.',
      'pg-contact-prayer-01'
    );
    RAISE EXCEPTION 'Reused idempotency key with modified payload should fail.';
  EXCEPTION WHEN data_exception THEN NULL;
  END;

  -- WEB-PRIV-02: News subscription requires consent_confirmed = true
  BEGIN
    PERFORM public.subscribe_to_church_news('noconsent@example.invalid', 'Visitor', false, NULL);
    RAISE EXCEPTION 'News subscription without explicit consent must fail.';
  EXCEPTION WHEN data_exception THEN NULL;
  END;

  v_sub_res := public.subscribe_to_church_news('news.pg@example.invalid', 'Miriam', true, 'pg-news-sub-01');
  v_unsub_token := v_sub_res->>'unsubscribe_token';
  IF coalesce(length(v_unsub_token), 0) < 32 OR (v_sub_res->>'consent_confirmed')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'News subscription did not return consent metadata and unsubscribe token.';
  END IF;

  v_unsub_res := public.unsubscribe_from_church_news(NULL, v_unsub_token);
  IF (v_unsub_res->>'unsubscribed')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'Token unsubscribe failed.';
  END IF;

  -- Token replay must fail once consumed
  BEGIN
    PERFORM public.unsubscribe_from_church_news(NULL, v_unsub_token);
    RAISE EXCEPTION 'Consumed unsubscribe token was unexpectedly reused.';
  EXCEPTION WHEN data_exception THEN NULL;
  END;

  -- Email unsubscribe must remain non-enumerating
  v_email_unsub := public.unsubscribe_from_church_news('absent.address@example.invalid', NULL);
  IF (v_email_unsub->>'unsubscribed')::boolean IS NOT TRUE OR (v_email_unsub->>'masked_email') IS NOT NULL THEN
    RAISE EXCEPTION 'Email unsubscribe disclosed presence/absence of subscriber.';
  END IF;

  -- WEB-PRIV-03: Public giving recognition defaults to false (excluded from recent donors)
  v_gift_res := public.submit_public_giving_donation(
    p_donor_name => 'Quiet Steward',
    p_donor_email => 'quiet.steward@example.invalid',
    p_amount => 65,
    p_currency_code => 'USD',
    p_fund_name => 'Sunday Offering',
    p_payment_method => 'card',
    p_payment_reference => NULL,
    p_branch_id => 'e4000000-0000-4000-8000-000000000002'::uuid,
    p_donor_phone => NULL,
    p_note => NULL,
    p_idempotency_key => 'pg-gift-01'
  );
  IF (v_gift_res->>'is_public_recognition')::boolean IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Giving default recognition must be false.';
  END IF;

  v_gift_replay := public.submit_public_giving_donation(
    'Quiet Steward',
    'quiet.steward@example.invalid',
    65,
    'USD',
    'Sunday Offering',
    'card',
    NULL,
    'e4000000-0000-4000-8000-000000000002'::uuid,
    NULL,
    false,
    NULL,
    'pg-gift-01'
  );
  IF v_gift_replay->>'donation_id' <> v_gift_res->>'donation_id' THEN
    RAISE EXCEPTION 'Idempotent giving replay created duplicate record.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(public.get_public_recent_donors(50)) elem
    WHERE elem->>'display_name' = 'Quiet Steward'
  ) THEN
    RAISE EXCEPTION 'Default non-opted-in donation leaked into get_public_recent_donors.';
  END IF;

  -- Public RSVP idempotency
  v_rsvp_res := public.submit_public_event_rsvp(
    'e4000000-0000-4000-8000-000000000003'::uuid,
    'Event Guest',
    'guest.rsvp@example.invalid',
    NULL,
    'pg-rsvp-01'
  );
  v_rsvp_replay := public.submit_public_event_rsvp(
    'e4000000-0000-4000-8000-000000000003'::uuid,
    'Event Guest',
    'guest.rsvp@example.invalid',
    NULL,
    'pg-rsvp-01'
  );
  IF v_rsvp_replay->>'registration_id' <> v_rsvp_res->>'registration_id' THEN
    RAISE EXCEPTION 'Idempotent event RSVP replay created duplicate registration.';
  END IF;

  -- WEB-ABUSE-01: News view cooldown deduplication across source IPs
  v_view_1 := public.increment_public_news_view('pg-news-cooldown-1', 'fp-1');
  v_view_2 := public.increment_public_news_view('pg-news-cooldown-1', 'fp-1');
  IF v_view_1 <> 1 OR v_view_2 <> 1 THEN
    RAISE EXCEPTION 'Expected view cooldown to hold count at 1 for repeated source, got %, %.', v_view_1, v_view_2;
  END IF;

  PERFORM set_config('request.headers', '{"x-forwarded-for":"198.51.100.25"}', true);
  v_view_3 := public.increment_public_news_view('pg-news-cooldown-1', 'fp-2');
  IF v_view_3 <> 2 THEN
    RAISE EXCEPTION 'Expected distinct IP source to increment view count to 2, got %.', v_view_3;
  END IF;

  -- WEB-ABUSE-01: Per-email rate limiting on contact inquiry (max 5 in 15m)
  FOR i IN 1..5 LOOP
    PERFORM public.submit_public_contact_inquiry(
      'Burst Visitor',
      'burst.limit@example.invalid',
      NULL,
      'general',
      'e4000000-0000-4000-8000-000000000002'::uuid,
      'Burst Test',
      'Checking rate limit.',
      NULL
    );
  END LOOP;

  BEGIN
    PERFORM public.submit_public_contact_inquiry(
      'Burst Visitor',
      'burst.limit@example.invalid',
      NULL,
      'general',
      'e4000000-0000-4000-8000-000000000002'::uuid,
      'Burst Test',
      'Sixth attempt should fail.',
      NULL
    );
    RAISE EXCEPTION '6th contact submission within 15 minutes was not rate-limited.';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Too many requests%' THEN
      RAISE;
    END IF;
  END;

  -- Store token hash verification in privileged check after role reset
  v_unsub_hash := v_unsub_token;
END;
$anon_workflow_checks$;

RESET ROLE;

-- Verify hashed unsubscribe storage & idempotency table contents as postgres
DO $storage_checks$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.public_news_subscribers
    WHERE email = 'news.pg@example.invalid'
      AND (status <> 'unsubscribed' OR unsubscribe_token_hash IS NOT NULL)
  ) THEN
    RAISE EXCEPTION 'Unsubscribed subscriber row retained active token hash or wrong status.';
  END IF;

  IF (
    SELECT count(*) FROM public.public_contact_inquiries WHERE email = 'prayer.seeker@example.invalid'
  ) <> 1 THEN
    RAISE EXCEPTION 'Expected exactly 1 contact inquiry row after idempotent replay.';
  END IF;

  IF (
    SELECT count(*) FROM public.public_giving_donations WHERE donor_email = 'quiet.steward@example.invalid'
  ) <> 1 THEN
    RAISE EXCEPTION 'Expected exactly 1 donation row after idempotent replay.';
  END IF;
END;
$storage_checks$;

-- Authenticated Technical Admin (has manage_members/manage_branches/view_members, NO view_private_prayer_requests)
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'e4000000-0000-4000-8000-000000000011', true);

DO $tech_admin_isolation$
DECLARE
  v_rows jsonb;
  v_std_id uuid;
  v_prayer_id uuid;
BEGIN
  v_rows := public.list_public_contact_inquiries(NULL, NULL, NULL);

  SELECT (elem->>'id')::uuid INTO v_std_id
  FROM jsonb_array_elements(v_rows) elem
  WHERE elem->>'category' = 'general' AND elem->>'subject' = 'Directions'
  LIMIT 1;

  IF v_std_id IS NULL THEN
    RAISE EXCEPTION 'Technical admin did not see standard branch contact inquiry.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_rows) elem
    WHERE elem->>'category' IN ('prayer', 'pastoral_care')
  ) THEN
    RAISE EXCEPTION 'Technical admin unexpectedly saw pastoral_confidential inquiry.';
  END IF;
END;
$tech_admin_isolation$;

RESET ROLE;

-- Grab exact inquiry UUIDs as owner to verify direct RPC denial against tech admin
DO $rpc_confidential_isolation$
DECLARE
  v_prayer_id uuid;
  v_std_id uuid;
  v_res jsonb;
BEGIN
  SELECT id INTO v_prayer_id
  FROM public.public_contact_inquiries
  WHERE email = 'prayer.seeker@example.invalid'
  LIMIT 1;

  SELECT id INTO v_std_id
  FROM public.public_contact_inquiries
  WHERE email = 'std.visitor@example.invalid'
  LIMIT 1;

  -- Tech admin cannot update or delete pastoral_confidential inquiry
  PERFORM set_config('role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', 'e4000000-0000-4000-8000-000000000011', true);

  BEGIN
    PERFORM public.update_public_contact_inquiry(v_prayer_id, 'in_progress', NULL, false, 'Nope', NULL);
    RAISE EXCEPTION 'Technical admin unexpectedly updated confidential pastoral inquiry.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.delete_public_contact_inquiry(v_prayer_id);
    RAISE EXCEPTION 'Technical admin unexpectedly deleted confidential pastoral inquiry.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Authorized branch pastor CAN list, assign self/steward, and update pastoral_confidential inquiry
  PERFORM set_config('request.jwt.claim.sub', 'e4000000-0000-4000-8000-000000000021', true);
  <<v_rows_check>>
  BEGIN
    IF NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(public.list_public_contact_inquiries(NULL, NULL, NULL)) elem
      WHERE (elem->>'id')::uuid = v_prayer_id
    ) THEN
      RAISE EXCEPTION 'Authorized branch pastor could not view branch confidential pastoral inquiry.';
    END IF;
  END v_rows_check;

  -- Assigning confidential pastoral inquiry to non-pastoral technical admin must fail
  BEGIN
    PERFORM public.update_public_contact_inquiry(
      v_prayer_id,
      'in_progress',
      'e4000000-0000-4000-8000-000000000012'::uuid,
      false,
      NULL,
      NULL
    );
    RAISE EXCEPTION 'Confidential pastoral inquiry was unexpectedly assigned to non-pastoral admin.';
  EXCEPTION WHEN data_exception THEN NULL;
  END;

  -- Assigning confidential inquiry to active branch pastor succeeds
  v_res := public.update_public_contact_inquiry(
    v_prayer_id,
    'responded',
    'e4000000-0000-4000-8000-000000000022'::uuid,
    false,
    'Prayed with family.',
    'Followed up via phone.'
  );
  IF v_res->>'status' <> 'responded' OR (v_res->>'assigned_to_profile_id')::uuid <> 'e4000000-0000-4000-8000-000000000022'::uuid THEN
    RAISE EXCEPTION 'Authorized pastor follow-up update did not persist cleanly.';
  END IF;

  -- Super admin can delete confidential pastoral inquiry
  PERFORM set_config('request.jwt.claim.sub', 'e4000000-0000-4000-8000-000000000031', true);
  IF NOT public.delete_public_contact_inquiry(v_prayer_id) THEN
    RAISE EXCEPTION 'Super admin failed to delete confidential pastoral inquiry.';
  END IF;
  IF NOT public.delete_public_contact_inquiry(v_std_id) THEN
    RAISE EXCEPTION 'Super admin failed to delete standard inquiry.';
  END IF;
END;
$rpc_confidential_isolation$;

ROLLBACK;
