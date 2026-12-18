-- RETIRED: church bootstrap is now completed by the authenticated SCMS onboarding wizard.
--
-- Do not run this file. It intentionally aborts to prevent a partial church setup
-- that would leave the first administrator unable to enter the onboarding wizard.
-- First create/invite the Auth user in Supabase Dashboard, then use
-- first-admin-bootstrap.template.sql to authorize that confirmed Auth identity.
-- The administrator signs in to SCMS and enters editable church/branch details.

DO $retired_church_bootstrap$
BEGIN
  RAISE EXCEPTION 'This bootstrap template is retired. Complete church setup in the SCMS onboarding wizard.';
END
$retired_church_bootstrap$;
