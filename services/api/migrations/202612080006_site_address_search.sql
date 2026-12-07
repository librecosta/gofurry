-- +goose Up
CREATE INDEX site_addresses_search_url_idx ON site_addresses(url);

-- +goose StatementBegin
CREATE FUNCTION site_keyword_matches(keyword text, search_tags text[], exact_urls text[], exact_origins text[], hostname text)
RETURNS TABLE (site_id uuid, relevance bigint) LANGUAGE sql STABLE AS $$
 WITH address_matches AS (
  SELECT id,site_id,active,96 AS weight FROM site_addresses WHERE url=ANY(exact_urls)
  UNION ALL
  SELECT id,site_id,active,64 AS weight FROM site_addresses WHERE substring(url from '^https?://[^/?#]+')=ANY(exact_origins)
  UNION ALL
  SELECT id,site_id,active,64 AS weight FROM site_addresses WHERE hostname<>''
   AND trim(both '[]' from substring(url from '^https?://(\[[^]]+\]|[^:/?#]+)'))=hostname
 ), scores AS (
  SELECT a.site_id,max(CASE WHEN EXISTS (SELECT 1 FROM site_address_periods p WHERE p.address_id=a.id AND p.effective_until IS NULL)
   AND a.active THEN a.weight ELSE 1 END) AS score
  FROM address_matches a WHERE EXISTS (SELECT 1 FROM site_address_periods p WHERE p.address_id=a.id)
  GROUP BY a.site_id
  UNION ALL
  SELECT l.site_id,max(CASE WHEN lower(l.name)=lower(keyword) THEN 16
   WHEN starts_with(lower(l.name),lower(keyword)) THEN 8 ELSE 4 END) AS score
  FROM site_localizations l WHERE keyword<>'' AND strpos(lower(l.name),lower(keyword))>0 GROUP BY l.site_id
  UNION ALL
  SELECT l.site_id,2 FROM site_localizations l WHERE keyword<>'' AND strpos(lower(l.summary),lower(keyword))>0 GROUP BY l.site_id
  UNION ALL
  SELECT s.id,4 FROM site_public_navigation s WHERE keyword<>'' AND s.navigation_tags && search_tags
 )
 SELECT scores.site_id,sum(score)::bigint FROM scores GROUP BY scores.site_id;
$$;
-- +goose StatementEnd

DROP FUNCTION site_keyword_matches(text,text[]);
