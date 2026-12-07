-- +goose Up
ALTER TABLE sites
 DROP CONSTRAINT sites_navigation_tags_check,
 ADD CHECK (navigation_distinct_codes(navigation_tags)
  AND navigation_tags <@ ARRAY['forum','portfolio','fursuit','tutorial','wiki','directory','podcast','webcomic','roleplay','modding','convention']),
 ADD COLUMN supported_languages text[] NOT NULL DEFAULT '{}' CHECK (navigation_distinct_codes(supported_languages)
  AND array_to_string(supported_languages, ',') ~ '^([A-Za-z]{1,8}(-[A-Za-z0-9]{1,8})*(,[A-Za-z]{1,8}(-[A-Za-z0-9]{1,8})*)*)?$'),
 ADD COLUMN access_content text NOT NULL DEFAULT 'unknown' CHECK (access_content IN ('unknown','public','account','restricted')),
 ADD COLUMN access_registration text NOT NULL DEFAULT 'unknown' CHECK (access_registration IN ('unknown','open','invite','closed','not_applicable')),
 ADD COLUMN access_paid boolean NOT NULL DEFAULT false,
 ADD COLUMN official_links jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(official_links)='array');

ALTER TABLE site_localizations ADD COLUMN access_note text NOT NULL DEFAULT '' CHECK (char_length(access_note)<=400);
CREATE INDEX sites_navigation_languages ON sites USING gin(supported_languages)
 WHERE status='published' AND content_rating='sfw';

CREATE TABLE site_operating_history (
 id uuid PRIMARY KEY DEFAULT uuidv7(),
 site_id uuid NOT NULL REFERENCES sites(id),
 previous_status text NOT NULL CHECK (previous_status IN ('active','suspended','read_only','closed')),
 operating_status text NOT NULL CHECK (operating_status IN ('active','suspended','read_only','closed') AND operating_status<>previous_status),
 effective_on date,
 confirmed_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
 actor text NOT NULL CHECK (actor<>''),
 notes jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(notes)='object')
);
CREATE INDEX site_operating_history_site ON site_operating_history(site_id,confirmed_at DESC,id DESC);
