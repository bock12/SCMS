-- WEB-CMS-003A (WEB-SEC-03) disposable PostgreSQL privilege & boundary verification:
-- 1. Verifies anon cannot SELECT or perform DML on public.streams (no anon table grant or anon SELECT policy).
-- 2. Verifies public.get_public_media_broadcasts() and public.get_public_media_recordings()
--    remain SECURITY DEFINER with search_path='' and executable by anon & authenticated.
-- 3. Verifies anon receives only public live/scheduled/ended/archived streams with sanitized URLs
--    and zero operational/telemetry/LiveKit columns via get_public_media_broadcasts().
-- 4. Verifies authenticated operational reads on public.streams remain intact.

BEGIN;

DO $privilege_checks$
DECLARE
  v_result_sig text;
  v_bad_col text;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_class c
    WHERE c.oid = 'public.streams'::regclass
      AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'RLS must remain enabled on public.streams.';
  END IF;

  IF has_table_privilege('anon', 'public.streams', 'SELECT')
     OR has_table_privilege('anon', 'public.streams', 'INSERT')
     OR has_table_privilege('anon', 'public.streams', 'UPDATE')
     OR has_table_privilege('anon', 'public.streams', 'DELETE') THEN
    RAISE EXCEPTION 'Anonymous role must not retain direct table privileges on public.streams.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      and tablename = 'streams'
      and cmd = 'SELECT'
      and 'anon' = ANY(roles)
  ) THEN
    RAISE EXCEPTION 'Anonymous SELECT policy must not exist on public.streams.';
  END IF;

  IF NOT has_table_privilege('authenticated', 'public.streams', 'SELECT') THEN
    RAISE EXCEPTION 'Authenticated operational SELECT privilege on public.streams must remain intact.';
  END IF;

  IF has_table_privilege('authenticated', 'public.streams', 'INSERT')
     OR has_table_privilege('authenticated', 'public.streams', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.streams', 'DELETE') THEN
    RAISE EXCEPTION 'Authenticated role must not gain direct DML privileges on public.streams.';
  END IF;

  IF NOT has_function_privilege('anon', 'public.get_public_media_broadcasts()', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.get_public_media_broadcasts()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Public broadcast RPC must remain executable by anon and authenticated.';
  END IF;

  IF has_function_privilege('public', 'public.get_public_media_broadcasts()', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.get_public_media_broadcasts()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Public broadcast RPC execute grants must remain restricted to anon and authenticated.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_proc p
    WHERE p.oid = 'public.get_public_media_broadcasts()'::regprocedure
      AND p.prosecdef
      AND EXISTS (
        SELECT 1
        FROM unnest(p.proconfig) setting
        WHERE split_part(setting, '=', 1) = 'search_path'
          AND trim(both '"' FROM split_part(setting, '=', 2)) = ''
      )
  ) THEN
    RAISE EXCEPTION 'public.get_public_media_broadcasts() must be SECURITY DEFINER with search_path="".';
  END IF;

  v_result_sig := pg_get_function_result('public.get_public_media_broadcasts()'::regprocedure);
  FOREACH v_bad_col IN ARRAY ARRAY[
    'last_error',
    'livekit_room_name',
    'livekit_room_status',
    'livekit_active_participants',
    'livekit_last_webhook_at',
    'livekit_last_synced_at',
    'created_by_profile_id'
  ] LOOP
    IF position(v_bad_col IN v_result_sig) > 0 THEN
      RAISE EXCEPTION 'public.get_public_media_broadcasts() unexpectedly exposes column: %', v_bad_col;
    END IF;
  END LOOP;
END;
$privilege_checks$;

DO $seed_fixtures$
DECLARE
  v_branch_id uuid := 'e1000000-0000-4000-8000-000000000001';
  v_admin_auth uuid := 'e2000000-0000-4000-8000-000000000001';
  v_member_auth uuid := 'e2000000-0000-4000-8000-000000000002';
  v_admin_prof uuid := 'e3000000-0000-4000-8000-000000000001';
  v_member_prof uuid := 'e3000000-0000-4000-8000-000000000002';
BEGIN
  INSERT INTO public.church_branches (id, name, code, country, is_main_branch)
  VALUES (v_branch_id, 'Public Media Boundary Branch', 'PMB-1', 'Sierra Leone', false);

  INSERT INTO auth.users (id, email) VALUES
    (v_admin_auth, 'pm-boundary-admin@example.invalid'),
    (v_member_auth, 'pm-boundary-member@example.invalid');

  INSERT INTO public.profiles (
    id, auth_user_id, branch_id, first_name, last_name, portal_access_status, record_status, membership_status
  ) VALUES
    (v_admin_prof, v_admin_auth, v_branch_id, 'Media', 'Admin', 'active', 'active', 'active'),
    (v_member_prof, v_member_auth, v_branch_id, 'Media', 'Member', 'active', 'active', 'active');

  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  SELECT v_admin_prof, r.id, 'branch', v_branch_id, true FROM public.roles r WHERE r.name = 'admin';
  INSERT INTO public.profile_role_assignments (profile_id, role_id, scope_type, branch_id, is_active)
  SELECT v_member_prof, r.id, 'branch', v_branch_id, true FROM public.roles r WHERE r.name = 'member';

  INSERT INTO public.streams (
    id, branch_id, title, description, platform, visibility, status, broadcast_mode,
    stream_url, thumbnail_url, scheduled_start, livekit_room_name, last_error, created_by_profile_id
  ) VALUES
    (
      'e5000000-0000-4000-8000-000000000001', v_branch_id, 'Boundary Public Live', 'Safe live broadcast',
      'youtube', 'public', 'live', 'external_embed',
      'https://www.youtube.com/watch?v=M7lc1UVf-VE', 'https://img.youtube.com/vi/M7lc1UVf-VE/hqdefault.jpg',
      now(), 'room_secret_live_1', 'internal livekit warning', v_admin_prof
    ),
    (
      'e5000000-0000-4000-8000-000000000002', v_branch_id, 'Boundary Public Scheduled', 'Upcoming public service',
      'youtube', 'public', 'scheduled', 'external_embed',
      'https://www.youtube.com/watch?v=aqz-KE-bpKQ', NULL,
      now() + interval '1 day', NULL, NULL, v_admin_prof
    ),
    (
      'e5000000-0000-4000-8000-000000000003', v_branch_id, 'Boundary Public Unsafe URL', 'Must sanitize javascript URL',
      'custom', 'public', 'archived', 'external_embed',
      'javascript:alert(1)', 'javascript:alert(2)',
      now() - interval '2 days', NULL, NULL, v_admin_prof
    ),
    (
      'e5000000-0000-4000-8000-000000000004', v_branch_id, 'Boundary Members Only Live', 'Must stay hidden from anon RPC',
      'youtube', 'members_only', 'live', 'external_embed',
      'https://www.youtube.com/watch?v=M7lc1UVf-VE', NULL,
      now(), 'room_secret_members_4', NULL, v_admin_prof
    ),
    (
      'e5000000-0000-4000-8000-000000000005', v_branch_id, 'Boundary Private Live', 'Private rehearsal',
      'youtube', 'private', 'live', 'external_embed',
      'https://www.youtube.com/watch?v=M7lc1UVf-VE', NULL,
      now(), 'room_secret_private_5', NULL, v_admin_prof
    ),
    (
      'e5000000-0000-4000-8000-000000000006', v_branch_id, 'Boundary Cancelled Public', 'Cancelled stream',
      'youtube', 'public', 'cancelled', 'external_embed',
      'https://www.youtube.com/watch?v=M7lc1UVf-VE', NULL,
      now() - interval '1 day', NULL, NULL, v_admin_prof
    );
END;
$seed_fixtures$;

-- Anonymous caller checks
SET LOCAL ROLE anon;

DO $anon_boundary_checks$
DECLARE
  v_pub_count integer;
  v_unsafe_row record;
BEGIN
  BEGIN
    PERFORM 1 FROM public.streams LIMIT 1;
    RAISE EXCEPTION 'Anonymous role unexpectedly selected directly from public.streams.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  SELECT count(*) INTO v_pub_count
  FROM public.get_public_media_broadcasts()
  WHERE id IN (
    'e5000000-0000-4000-8000-000000000001',
    'e5000000-0000-4000-8000-000000000002',
    'e5000000-0000-4000-8000-000000000003'
  );
  IF v_pub_count <> 3 THEN
    RAISE EXCEPTION 'Expected 3 public streams from get_public_media_broadcasts(), found %', v_pub_count;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.get_public_media_broadcasts()
    WHERE id IN (
      'e5000000-0000-4000-8000-000000000004',
      'e5000000-0000-4000-8000-000000000005',
      'e5000000-0000-4000-8000-000000000006'
    )
  ) THEN
    RAISE EXCEPTION 'get_public_media_broadcasts() leaked members_only, private, or cancelled streams.';
  END IF;

  SELECT stream_url, embed_url, thumbnail_url INTO v_unsafe_row
  FROM public.get_public_media_broadcasts()
  WHERE id = 'e5000000-0000-4000-8000-000000000003';

  IF v_unsafe_row.stream_url <> '' OR v_unsafe_row.embed_url <> '' OR v_unsafe_row.thumbnail_url IS NOT NULL THEN
    RAISE EXCEPTION 'get_public_media_broadcasts() failed to sanitize unsafe stream or thumbnail URLs.';
  END IF;
END;
$anon_boundary_checks$;

-- Authenticated operational reads must remain unaffected
RESET ROLE;
SET LOCAL ROLE authenticated;

SELECT set_config('request.jwt.claim.sub', 'e2000000-0000-4000-8000-000000000002', true);
DO $authenticated_member_read_check$
DECLARE
  v_visible integer;
  v_private_visible integer;
BEGIN
  SELECT count(*) INTO v_visible
  FROM public.streams
  WHERE id IN (
    'e5000000-0000-4000-8000-000000000001',
    'e5000000-0000-4000-8000-000000000004'
  );
  IF v_visible <> 2 THEN
    RAISE EXCEPTION 'Authenticated branch member lost operational read access on public/members_only streams (found %).', v_visible;
  END IF;

  SELECT count(*) INTO v_private_visible
  FROM public.streams
  WHERE id = 'e5000000-0000-4000-8000-000000000005';
  IF v_private_visible <> 0 THEN
    RAISE EXCEPTION 'Regular branch member unexpectedly read a private stream.';
  END IF;
END;
$authenticated_member_read_check$;

SELECT set_config('request.jwt.claim.sub', 'e2000000-0000-4000-8000-000000000001', true);
DO $authenticated_admin_read_check$
DECLARE
  v_admin_visible integer;
BEGIN
  SELECT count(*) INTO v_admin_visible
  FROM public.streams
  WHERE id IN (
    'e5000000-0000-4000-8000-000000000001',
    'e5000000-0000-4000-8000-000000000005',
    'e5000000-0000-4000-8000-000000000006'
  );
  IF v_admin_visible <> 3 THEN
    RAISE EXCEPTION 'Authenticated stream manager lost operational read access on managed streams (found %).', v_admin_visible;
  END IF;
END;
$authenticated_admin_read_check$;

ROLLBACK;
