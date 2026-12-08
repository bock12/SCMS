BEGIN;

-- Allow anonymous public church website visitors to read upcoming and ongoing events
-- (matches public read policies on districts, church_branches, branch_service_schedules, and streams).
GRANT SELECT ON TABLE public.events TO anon;

DROP POLICY IF EXISTS events_anon_public_read ON public.events;
CREATE POLICY events_anon_public_read
  ON public.events
  FOR SELECT
  TO anon
  USING (status IN ('upcoming', 'ongoing'));

COMMIT;
