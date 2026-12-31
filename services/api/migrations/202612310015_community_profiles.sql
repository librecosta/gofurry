-- +goose Up
CREATE TABLE community_preferences (
 owner uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
 profile boolean NOT NULL DEFAULT true,
 history boolean NOT NULL DEFAULT false,
 credit boolean NOT NULL DEFAULT false,
 likes boolean NOT NULL DEFAULT true
);

CREATE VIEW community_authors AS
 SELECT u.id,u.uid,coalesce(u.display_name,'UID '||u.uid) AS name,u.avatar_prefix,u.membership_tier,
        coalesce(p.profile,true) AS profile,coalesce(p.history,false) AS history
 FROM users u JOIN account_lifecycle a ON a.id=u.id
 LEFT JOIN community_preferences p ON p.owner=u.id
 WHERE a.state='active' AND a.close_at IS NULL;

-- Resolve labels only after authorizing the target. Never use draft text in public projections.
CREATE VIEW community_targets AS
 SELECT 'site'::text AS kind,id,public_id,slug FROM site_public_navigation WHERE discoverable
 UNION ALL
 SELECT 'game',id,public_id,slug FROM game_channel_public;

-- +goose StatementBegin
CREATE FUNCTION community_label(item community_targets, lang text, picture boolean DEFAULT false)
 RETURNS jsonb LANGUAGE sql STABLE AS $function$
 SELECT jsonb_build_object('kind',item.kind,'id',item.public_id,'slug',item.slug,'name',(
   SELECT l.name FROM (
    SELECT locale,name FROM site_localizations WHERE item.kind='site' AND site_id=item.id
    UNION ALL SELECT locale,name FROM game_published_localizations WHERE item.kind='game' AND game_id=item.id
   ) l ORDER BY (locale=lang) DESC,locale LIMIT 1),
   'image',CASE WHEN picture THEN CASE WHEN item.kind='game' THEN game_public_cover(item.id,lang)->>'thumbnail_url'
       ELSE (SELECT logo_asset_key FROM sites WHERE id=item.id) END END)
$function$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION community_identity(a community_authors, avatar_base text)
 RETURNS jsonb LANGUAGE sql IMMUTABLE AS $function$
 SELECT jsonb_build_object('uid',a.uid,'name',a.name,'profile',a.profile,
   'avatar',nullif(avatar_base,'')||a.avatar_prefix||'64.webp','tier',a.membership_tier)
$function$;
-- +goose StatementEnd

ALTER TABLE inbox_events DROP CONSTRAINT inbox_events_check2, DROP CONSTRAINT inbox_events_topic_check,
 ADD COLUMN community_ref text,
 ADD COLUMN community_key text UNIQUE,
 ADD CONSTRAINT community_topic CHECK (topic IN ('announcement','update','storage','ticket','governance','community')),
 ADD CONSTRAINT community_entry CHECK ((entry IS NULL)=(topic IN ('storage','ticket','governance','community'))),
 ADD CONSTRAINT community_owner CHECK (topic<>'community' OR owner IS NOT NULL);
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.inbox_visible(account_id uuid)
 RETURNS SETOF inbox_events
 LANGUAGE sql
 STABLE
AS $function$
    SELECT e.* FROM inbox_events e LEFT JOIN inbox_preferences p ON p.owner=account_id
    WHERE e.withdrawn_at IS NULL AND (e.texts<>'{}' OR e.topic='storage') AND (e.expires_at IS NULL OR e.expires_at>statement_timestamp())
      AND (e.owner IS NULL OR e.owner=account_id)
      AND (e.tier IS NULL OR EXISTS (SELECT FROM inbox_membership m WHERE m.owner=account_id
          AND m.tier=e.tier AND e.number>=m.first_number AND (m.last_number IS NULL OR e.number<=m.last_number)))
      AND (p.owner IS NULL OR e.topic IN ('storage','ticket','governance','community') OR
          e.number>CASE WHEN e.topic='update' THEN p.updates ELSE p.announcements END)
      AND NOT EXISTS (SELECT FROM inbox_state s WHERE s.owner=account_id AND s.event=e.id AND s.deleted_at IS NOT NULL)
$function$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION community_notice(recipient uuid, ref text, notify_key text, zh text, en text)
 RETURNS void LANGUAGE plpgsql AS $function$
DECLARE n bigint;
BEGIN
 IF recipient IS NULL THEN RETURN; END IF;
 UPDATE inbox_clock SET last_number=last_number+1 RETURNING last_number INTO n;
 INSERT INTO inbox_events(number,topic,priority,owner,community_ref,community_key,texts,expires_at)
 VALUES(n,'community','normal',recipient,ref,notify_key,
  jsonb_build_object('zh',jsonb_build_object('title',zh,'summary','社区 · 我的评价'),
                     'en',jsonb_build_object('title',en,'summary','Community · My reviews')),now()+interval '180 days')
 ON CONFLICT(community_key) DO NOTHING;
END
$function$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION community_notice;
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.inbox_visible(account_id uuid)
 RETURNS SETOF inbox_events
 LANGUAGE sql
 STABLE
AS $function$
    SELECT e.* FROM inbox_events e LEFT JOIN inbox_preferences p ON p.owner=account_id
    WHERE e.withdrawn_at IS NULL AND (e.texts<>'{}' OR e.topic='storage') AND (e.expires_at IS NULL OR e.expires_at>statement_timestamp())
      AND (e.owner IS NULL OR e.owner=account_id)
      AND (e.tier IS NULL OR EXISTS (SELECT FROM inbox_membership m WHERE m.owner=account_id
          AND m.tier=e.tier AND e.number>=m.first_number AND (m.last_number IS NULL OR e.number<=m.last_number)))
      AND (p.owner IS NULL OR e.topic IN ('storage','ticket','governance') OR
          e.number>CASE WHEN e.topic='update' THEN p.updates ELSE p.announcements END)
      AND NOT EXISTS (SELECT FROM inbox_state s WHERE s.owner=account_id AND s.event=e.id AND s.deleted_at IS NOT NULL)
$function$;
-- +goose StatementEnd

ALTER TABLE inbox_events DROP CONSTRAINT community_entry,DROP CONSTRAINT community_topic,DROP CONSTRAINT community_owner,DROP COLUMN community_ref,DROP COLUMN community_key,
 ADD CONSTRAINT inbox_events_topic_check CHECK(topic IN ('announcement','update','storage','ticket','governance')),
 ADD CONSTRAINT inbox_events_check2 CHECK((entry IS NULL)=(topic IN ('storage','ticket','governance')));
DROP FUNCTION community_identity, community_label;
DROP VIEW community_authors,community_targets;
DROP TABLE community_preferences;
