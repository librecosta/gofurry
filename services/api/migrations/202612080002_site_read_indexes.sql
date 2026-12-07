-- +goose Up
CREATE INDEX site_addresses_harvest_origin_idx ON site_addresses
 ((substring(url from '^https?://[^/?#]+')));
CREATE INDEX site_addresses_harvest_host_idx ON site_addresses
 ((trim(both '[]' from substring(url from '^https?://(\[[^]]+\]|[^:/?#]+)'))));

-- +goose StatementBegin
CREATE FUNCTION site_keyword_matches(keyword text, search_tags text[])
RETURNS TABLE (site_id uuid, relevance bigint) LANGUAGE sql STABLE AS $$
 SELECT site_id,(coalesce(n.score,0)+coalesce(d.score,0)+coalesce(t.score,0))::bigint
 FROM (
  SELECT l.site_id,max(CASE WHEN lower(l.name)=lower(keyword) THEN 8
   WHEN starts_with(lower(l.name),lower(keyword)) THEN 4 ELSE 2 END) AS score
  FROM site_localizations l
  WHERE keyword<>'' AND strpos(lower(l.name),lower(keyword))>0
  GROUP BY l.site_id
 ) n FULL JOIN (
  SELECT l.site_id,1 AS score FROM site_localizations l
  WHERE keyword<>'' AND strpos(lower(l.summary),lower(keyword))>0
  GROUP BY l.site_id
 ) d USING (site_id)
 FULL JOIN (
  SELECT s.id AS site_id,2 AS score FROM site_public_navigation s
  WHERE keyword<>'' AND s.navigation_tags && search_tags
 ) t USING (site_id);
$$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION site_keyword_matches(text,text[]);
DROP INDEX site_addresses_harvest_host_idx;
DROP INDEX site_addresses_harvest_origin_idx;
