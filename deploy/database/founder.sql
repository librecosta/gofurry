-- Run with psql -v account_id=<verified managed product UUID> as the owner.
-- The old ordinary UID remains in allocated_uids. No privileges change.
\set ON_ERROR_STOP on
BEGIN;
SELECT u.id AS target FROM account_lifecycle a JOIN users u USING (id)
WHERE a.id = :'account_id'::uuid AND a.state = 'active' AND a.close_at IS NULL
  AND u.uid BETWEEN 10000000 AND 99999999
FOR UPDATE OF a, u
\gset
INSERT INTO allocated_uids (uid) VALUES (1);
UPDATE users SET uid = 1, updated_at = clock_timestamp() WHERE id = :'target'::uuid;
COMMIT;
