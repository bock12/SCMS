-- Defense in depth for the private event check-in challenge store.
-- Access remains through owner-executed, SECURITY DEFINER check-in routines only.
BEGIN;

ALTER TABLE private.event_check_in_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.event_check_in_challenges FROM PUBLIC, anon, authenticated;

COMMIT;
