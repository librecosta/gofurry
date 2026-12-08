-- +goose Up
CREATE TABLE site_yearbook_current (
 site_id uuid NOT NULL,
 year integer NOT NULL,
 digest text NOT NULL CHECK (digest ~ '^[a-f0-9]{64}$'),
 document jsonb NOT NULL CHECK (jsonb_typeof(document)='object' AND octet_length(document::text)<=65536),
 generated_at timestamptz NOT NULL,
 recorded_through date NOT NULL CHECK (extract(year FROM recorded_through)=year),
 PRIMARY KEY (site_id,year),
 FOREIGN KEY (site_id,year) REFERENCES site_yearbooks(site_id,year) ON DELETE CASCADE
);

CREATE TABLE site_yearbook_schedule (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 last_publication_year integer NOT NULL DEFAULT 0,
 next_current_at timestamptz,
 next_history_at timestamptz
);
INSERT INTO site_yearbook_schedule DEFAULT VALUES;

CREATE VIEW site_yearbook_editions AS
SELECT y.site_id,y.public_id,y.year,'published'::text AS edition,
 r.revision,r.document,r.digest,y.published_at,
 NULL::timestamptz AS updated_at,NULL::date AS recorded_through
FROM site_yearbooks y JOIN site_yearbook_revisions r
 ON (r.site_id,r.year,r.revision,r.digest)=(y.site_id,y.year,y.published_revision,y.published_digest)
WHERE y.status='published'
UNION ALL
SELECT y.site_id,y.public_id,y.year,'current'::text,
 NULL::integer,c.document,c.digest,NULL::timestamptz,c.generated_at,c.recorded_through
FROM site_yearbooks y JOIN site_yearbook_current c USING (site_id,year)
WHERE y.status='draft' AND y.published_revision IS NULL;

-- +goose Down
DROP VIEW site_yearbook_editions;
DROP TABLE site_yearbook_schedule;
DROP TABLE site_yearbook_current;
