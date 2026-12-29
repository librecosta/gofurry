-- +goose Up
-- Public cards use the locale overload. Keep its sources identical to homepage cards.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_channel_card(work uuid, pid text, slug text, first_at timestamptz, locale text,
 genres text[], systems text[], phase text, release jsonb, price jsonb) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT game_public_card_summary(work,pid,slug,first_at,locale) ||
  jsonb_build_object('genres',genres,'systems',systems,'release_state',phase,'release',release,'price_summary',price,
   'platforms',game_channel_sources(work,false))
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_channel_card(work uuid, pid text, slug text, first_at timestamptz, locale text,
 genres text[], systems text[], phase text, release jsonb, price jsonb) RETURNS jsonb LANGUAGE sql VOLATILE AS $$
 SELECT game_public_card_summary(work,pid,slug,first_at,locale) ||
  jsonb_build_object('genres',genres,'systems',systems,'release_state',phase,'release',release,'price_summary',price,
   'platforms',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.platform_code,s.external_key) FROM (
    SELECT platform_code,external_key,nullif(source_url,'') AS source_url FROM game_sources
    WHERE game_id=work AND active ORDER BY platform_code,external_key LIMIT 16) s),'[]'))
$$;
-- +goose StatementEnd
