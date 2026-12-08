-- +goose Up
ALTER TABLE game_localizations ADD COLUMN description text NOT NULL DEFAULT '' CHECK (length(description)<=131072);
ALTER TABLE game_published_localizations ADD COLUMN description text NOT NULL DEFAULT '' CHECK (length(description)<=131072);

CREATE TABLE game_description_history (
 game_id uuid NOT NULL REFERENCES games(id),
 locale text NOT NULL,
 edition text NOT NULL CHECK (edition IN ('draft','published')),
 details jsonb NOT NULL,
 PRIMARY KEY (game_id,locale,edition)
);
INSERT INTO game_description_history
SELECT game_id,locale,'draft',details FROM game_draft_rich_details
UNION ALL
SELECT game_id,locale,'published',rich_details FROM game_published_localizations WHERE rich_details IS NOT NULL;

-- +goose StatementBegin
CREATE FUNCTION migrated_game_description(details jsonb) RETURNS text LANGUAGE sql IMMUTABLE AS $$
 WITH text_value AS (
  SELECT regexp_replace(regexp_replace(coalesce(nullif(details->>'about_the_game',''),details->>'detailed_description',''),
   '<br[[:space:]]*/?>|</(p|div|h[1-6]|li|blockquote)>',E'\n','gi'),'<[^>]*>','','g') AS body
 )
 SELECT left(btrim(replace(replace(replace(replace(replace(replace(replace(body,
  '&lt;','<'),'&gt;','>'),'&#34;','"'),'&quot;','"'),'&#39;',chr(39)),'&nbsp;',' '),'&amp;','&'),E' \t\r\n'),131072)
 FROM text_value
$$;
-- +goose StatementEnd

UPDATE game_localizations l SET description=migrated_game_description(h.details)
FROM game_description_history h JOIN games g ON g.id=h.game_id
WHERE l.game_id=h.game_id AND l.locale=h.locale AND h.edition='draft'
 AND CASE WHEN g.draft_distribution IS NOT NULL THEN jsonb_array_length(g.draft_distribution)=0
 ELSE NOT EXISTS (SELECT 1 FROM game_sources s WHERE s.game_id=g.id AND s.active) END;

UPDATE game_published_localizations l SET description=migrated_game_description(h.details)
FROM game_description_history h
WHERE l.game_id=h.game_id AND l.locale=h.locale AND h.edition='published'
 AND NOT EXISTS (SELECT 1 FROM game_sources s WHERE s.game_id=h.game_id AND s.active);

DROP FUNCTION migrated_game_description(jsonb);
DROP TABLE game_draft_rich_details;
ALTER TABLE game_published_localizations DROP COLUMN rich_details;

-- +goose Down
-- +goose StatementBegin
DO $$ BEGIN RAISE EXCEPTION 'Restore a verified backup to reverse game description authority'; END $$;
-- +goose StatementEnd
