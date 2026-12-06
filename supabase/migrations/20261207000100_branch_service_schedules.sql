-- PUBLIC-WEB-004: branch-specific visitor service schedules.
-- Public access is limited to active schedules explicitly marked public.
-- Browser write access remains revoked until permission-checked management RPCs exist.
BEGIN;
CREATE TABLE IF NOT EXISTS public.branch_service_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid NOT NULL REFERENCES public.church_branches(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 120),
  service_type text NOT NULL CHECK (service_type IN ('sunday_service','midweek_service','prayer_meeting','bible_study','other')),
  day_of_week smallint NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  start_time time without time zone NOT NULL,
  end_time time without time zone,
  timezone text NOT NULL DEFAULT 'Africa/Freetown' CHECK (length(btrim(timezone)) BETWEEN 1 AND 80),
  description text,
  is_active boolean NOT NULL DEFAULT true,
  is_public boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT branch_service_schedules_time_order CHECK (end_time IS NULL OR end_time > start_time)
);
CREATE INDEX IF NOT EXISTS branch_service_schedules_public_branch_day_idx
  ON public.branch_service_schedules (branch_id, day_of_week, start_time)
  WHERE is_active AND is_public;
ALTER TABLE public.branch_service_schedules ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS branch_service_schedules_public_read ON public.branch_service_schedules;
CREATE POLICY branch_service_schedules_public_read ON public.branch_service_schedules
  FOR SELECT TO anon, authenticated USING (is_active AND is_public);
REVOKE ALL ON TABLE public.branch_service_schedules FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.branch_service_schedules TO anon, authenticated;
COMMIT;
