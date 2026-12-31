\set ON_ERROR_STOP on
BEGIN;
DO $$
BEGIN
    IF current_user <> 'gofurry_migrator' OR NOT (
        (current_database() = 'gofurry' AND to_regnamespace('gofurry_recovery') IS NULL)
        OR (current_database() ~ '^gofurry_restore_[a-z0-9_]+$'
            AND to_regclass('gofurry_recovery.hold') IS NOT NULL
            AND NOT has_database_privilege('gofurry_runtime', current_database(), 'CONNECT'))
    ) THEN
        RAISE EXCEPTION 'Connect to gofurry as gofurry_migrator';
    END IF;
END
$$;
-- Exercise the same table grants under quarantine without opening the database.
SELECT current_database() = 'gofurry' AS operational \gset
\if :operational
REVOKE ALL ON DATABASE gofurry FROM PUBLIC;
GRANT CONNECT ON DATABASE gofurry TO gofurry_runtime;
\endif
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO gofurry_runtime;
REVOKE EXECUTE ON ALL ROUTINES IN SCHEMA public FROM PUBLIC;
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON ROUTINES FROM PUBLIC;
GRANT EXECUTE ON ALL ROUTINES IN SCHEMA public TO gofurry_runtime;

SELECT format('GRANT SELECT ON public.%I TO gofurry_runtime', relname),
       CASE
         WHEN relkind NOT IN ('r', 'p') THEN NULL
         WHEN relname IN ('allocated_uids', 'management_operations', 'catalog_publication_decisions', 'publication_actions',
                          'wallpaper_audit_logs', 'site_navigation_reviews', 'review_actions', 'report_access', 'share_reports', 'storage_repairs',
                          'gallery_sweeps','gallery_proof_progress')
           THEN format('GRANT INSERT ON public.%I TO gofurry_runtime', relname)
         ELSE format('GRANT INSERT, UPDATE, DELETE ON public.%I TO gofurry_runtime', relname)
       END
FROM pg_class
WHERE relnamespace = 'public'::regnamespace
  AND relkind IN ('r', 'p', 'v', 'm') AND relname <> 'goose_db_version'
ORDER BY relname
\gexec

REVOKE INSERT, DELETE ON public.gallery_sweeps, public.gallery_proof_progress FROM gofurry_runtime;
GRANT UPDATE ON public.gallery_sweeps, public.gallery_proof_progress TO gofurry_runtime;
REVOKE UPDATE ON public.share_stat_batches FROM gofurry_runtime;
REVOKE DELETE, UPDATE ON public.share_decisions FROM gofurry_runtime;
GRANT UPDATE (ended_at, notified_at, expiry_notified_at) ON public.share_decisions TO gofurry_runtime;

-- Interaction queries take FOR SHARE on these views. One column suffices.
GRANT UPDATE (id)
ON public.site_public_navigation,
   public.game_channel_public
TO gofurry_runtime;
COMMIT;
