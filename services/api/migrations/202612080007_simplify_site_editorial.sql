-- +goose Up
UPDATE sites AS site
SET official_links = (
 SELECT jsonb_agg(link.value - 'keep_when_closed' ORDER BY link.position)
 FROM jsonb_array_elements(site.official_links) WITH ORDINALITY AS link(value, position)
)
WHERE EXISTS (
 SELECT 1 FROM jsonb_array_elements(site.official_links) AS link(value)
 WHERE link.value ? 'keep_when_closed'
);

ALTER TABLE sites DROP COLUMN access_paid;
ALTER TABLE site_localizations DROP COLUMN access_note, DROP COLUMN operating_note;
ALTER TABLE site_operating_history DROP COLUMN notes;

-- +goose Down
ALTER TABLE site_operating_history ADD COLUMN notes jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(notes) = 'object');
ALTER TABLE site_localizations
 ADD COLUMN access_note text NOT NULL DEFAULT '' CHECK (char_length(access_note) <= 400),
 ADD COLUMN operating_note text NOT NULL DEFAULT '' CHECK (char_length(operating_note) <= 400);
ALTER TABLE sites ADD COLUMN access_paid boolean NOT NULL DEFAULT false;
