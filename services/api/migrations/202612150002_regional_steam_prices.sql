-- +goose Up
-- +goose StatementBegin
CREATE FUNCTION steam_store_currency(market text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT AS $$
 SELECT CASE market
  WHEN 'cn' THEN 'CNY' WHEN 'us' THEN 'USD' WHEN 'hk' THEN 'HKD'
  WHEN 'tw' THEN 'TWD' WHEN 'jp' THEN 'JPY' WHEN 'de' THEN 'EUR'
  WHEN 'br' THEN 'BRL' WHEN 'tr' THEN 'USD' WHEN 'ru' THEN 'RUB'
  WHEN 'ar' THEN 'USD' END
$$;
-- +goose StatementEnd

-- Preserve original observations, including off-market AppDetails evidence.
-- Only priced observations can come from the additional price-only stores.
ALTER TABLE game_price_observations DROP CONSTRAINT steam_price_market_currency,
 ADD CONSTRAINT steam_price_market_currency CHECK (
  (store_country IN ('cn','us','hk') AND (
   (output_schema=1 AND currency=steam_store_currency(store_country))
   OR (output_schema=3 AND currency ~ '^[A-Z]{3}$')))
  OR (output_schema=3 AND state<>'free' AND steam_store_currency(store_country) IS NOT NULL
      AND currency=steam_store_currency(store_country)));

-- +goose Down
-- The original check prevents a downgrade once a new market has observations.
ALTER TABLE game_price_observations DROP CONSTRAINT steam_price_market_currency,
 ADD CONSTRAINT steam_price_market_currency CHECK (
  (output_schema=1 AND (store_country,currency) IN (('cn','CNY'),('us','USD'),('hk','HKD')))
  OR (output_schema=3 AND store_country IN ('cn','us','hk') AND currency ~ '^[A-Z]{3}$'));
DROP FUNCTION steam_store_currency(text);
