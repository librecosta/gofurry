-- +goose Up
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_public_image(work uuid, language text, requested_slot text) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object('position',i.position,'role',a.source_role,'thumbnail_url',thumbnail.location,'full_url',full_image.location)
 FROM game_public_presentation(work,language) p
 JOIN game_asset_presentation_items i ON i.game_id=p.game_id AND i.surface=p.surface AND i.locale IN (p.locale,'und')
 JOIN game_asset_versions v ON v.id=i.version_id JOIN game_assets a ON a.id=v.asset_id
 CROSS JOIN LATERAL (
  SELECT coalesce(object_key,url) AS location FROM game_asset_variants t WHERE t.version_id=v.id AND t.variant_key IN ('full','standard','2x','thumbnail')
  ORDER BY (t.variant_key=i.variant_key) DESC NULLS LAST,
   array_position(ARRAY['full','standard','2x','thumbnail'],t.variant_key) LIMIT 1
 ) full_image
 LEFT JOIN LATERAL (
  SELECT coalesce(object_key,url) AS location FROM game_asset_variants t WHERE t.version_id=v.id AND t.variant_key IN ('thumbnail','standard','2x','full')
  ORDER BY (t.variant_key=i.variant_key) DESC NULLS LAST,
   array_position(ARRAY['thumbnail','standard','2x','full'],t.variant_key) LIMIT 1
 ) thumbnail ON true
 WHERE a.kind='image' AND (i.slot=requested_slot OR
  (requested_slot='showcase_hero' AND i.slot='gallery' AND a.source_role IN ('library_hero','library_hero_2x')))
 ORDER BY (i.locale=p.locale) DESC,i.position LIMIT 1
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_public_image(work uuid, language text, requested_slot text) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object('position',i.position,'role',a.source_role,'thumbnail_url',thumbnail.location,'full_url',full_image.location)
 FROM game_public_presentation(work,language) p
 JOIN game_asset_presentation_items i ON i.game_id=p.game_id AND i.surface=p.surface AND i.locale IN (p.locale,'und')
 JOIN game_asset_versions v ON v.id=i.version_id JOIN game_assets a ON a.id=v.asset_id
 CROSS JOIN LATERAL (
  SELECT coalesce(object_key,url) AS location FROM game_asset_variants t WHERE t.version_id=v.id AND t.variant_key IN ('full','standard','2x','thumbnail')
  ORDER BY (t.variant_key=i.variant_key) DESC NULLS LAST,
   array_position(ARRAY['full','standard','2x','thumbnail'],t.variant_key) LIMIT 1
 ) full_image
 LEFT JOIN LATERAL (
  SELECT coalesce(object_key,url) AS location FROM game_asset_variants t WHERE t.version_id=v.id AND t.variant_key IN ('thumbnail','standard','2x','full')
  ORDER BY (t.variant_key=i.variant_key) DESC NULLS LAST,
   array_position(ARRAY['thumbnail','standard','2x','full'],t.variant_key) LIMIT 1
 ) thumbnail ON true
 WHERE i.slot=requested_slot AND a.kind='image'
 ORDER BY (i.locale=p.locale) DESC LIMIT 1
$$;
-- +goose StatementEnd
