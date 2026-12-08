-- +goose Up
CREATE TABLE game_taxonomy_domains (
 code text PRIMARY KEY,
 zh text NOT NULL,
 en text NOT NULL,
 position integer NOT NULL UNIQUE
);
CREATE TABLE game_taxonomy_terms (
 code text PRIMARY KEY CHECK (code ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 domain text NOT NULL REFERENCES game_taxonomy_domains(code),
 zh text NOT NULL,
 en text NOT NULL,
 position integer NOT NULL,
 UNIQUE(domain,position)
);

INSERT INTO game_taxonomy_domains (code,zh,en,position) VALUES
 ('genre','核心类型','Genre',1),
 ('character','角色形态','Character',2),
 ('species','代表物种','Species',3),
 ('play-mode','游玩方式','Play Mode',4),
 ('gameplay','玩法机制','Gameplay',5),
 ('themes','世界与题材','Themes',6),
 ('moods','氛围','Moods',7),
 ('dimensions','画面维度','Dimensions',8),
 ('perspective','游戏视角','Perspective',9),
 ('art-style','美术风格','Art Style',10);

INSERT INTO game_taxonomy_terms (code,domain,zh,en,position) VALUES
 ('visual-novel','genre','视觉小说','Visual Novel',1),
 ('interactive-fiction','genre','互动文字','Interactive Fiction',2),
 ('rpg','genre','角色扮演','RPG',3),
 ('adventure','genre','冒险探索','Adventure',4),
 ('action','genre','动作','Action',5),
 ('shooter','genre','射击','Shooter',6),
 ('fighting','genre','格斗','Fighting',7),
 ('platformer','genre','平台跳跃','Platformer',8),
 ('party','genre','派对','Party',9),
 ('strategy','genre','策略','Strategy',10),
 ('simulation','genre','模拟','Simulation',11),
 ('management','genre','经营','Management',12),
 ('sandbox','genre','沙盒建造','Sandbox',13),
 ('survival','genre','生存','Survival',14),
 ('puzzle','genre','解谜','Puzzle',15),
 ('card-game','genre','卡牌','Card Game',16),
 ('board-game','genre','桌游','Board Game',17),
 ('idle','genre','放置','Idle',18),
 ('casual','genre','休闲','Casual',19),
 ('racing','genre','竞速','Racing',20),
 ('sports','genre','体育','Sports',21),
 ('rhythm','genre','音乐节奏','Rhythm',22),
 ('anthro','character','兽人','Anthro',1),
 ('feral','character','纯兽','Feral',2),
 ('wolf','species','狼','Wolf',1),
 ('fox','species','狐狸','Fox',2),
 ('dog','species','犬','Dog',3),
 ('other-canine','species','其他犬科','Other Canine',4),
 ('cat','species','猫','Cat',5),
 ('big-cat','species','大型猫科','Big Cat',6),
 ('dragon','species','龙','Dragon',7),
 ('other-reptile','species','其他爬行类','Other Reptile',8),
 ('avian','species','鸟类','Avian',9),
 ('rabbit','species','兔类','Rabbit',10),
 ('rodent','species','啮齿类','Rodent',11),
 ('bear','species','熊类','Bear',12),
 ('equine','species','马科','Equine',13),
 ('deer','species','鹿类','Deer',14),
 ('marine','species','海洋生物','Marine',15),
 ('hyena','species','鬣狗','Hyena',16),
 ('fantasy-species','species','其他幻想物种','Other Fantasy Species',17),
 ('single-player','play-mode','单人','Single-player',1),
 ('co-op','play-mode','合作','Co-op',2),
 ('pvp','play-mode','对战','PvP',3),
 ('local-multiplayer','play-mode','本地多人','Local Multiplayer',4),
 ('online-multiplayer','play-mode','在线多人','Online Multiplayer',5),
 ('story-rich','gameplay','剧情驱动','Story Rich',1),
 ('choices-matter','gameplay','选择分支','Choices Matter',2),
 ('open-world','gameplay','开放世界','Open World',3),
 ('turn-based','gameplay','回合制','Turn-Based',4),
 ('roguelike','gameplay','肉鸽','Roguelike / Roguelite',5),
 ('metroidvania','gameplay','银河恶魔城','Metroidvania',6),
 ('soulslike','gameplay','类魂','Soulslike',7),
 ('jrpg','gameplay','JRPG','JRPG',8),
 ('stealth','gameplay','潜行','Stealth',9),
 ('raising','gameplay','养成','Raising',10),
 ('character-customization','gameplay','角色自定义','Character Customization',11),
 ('crafting','gameplay','采集制作','Crafting',12),
 ('deckbuilding','gameplay','卡牌构筑','Deckbuilding',13),
 ('moddable','gameplay','模组支持','Moddable',14),
 ('farming','gameplay','农场','Farming',15),
 ('fantasy','themes','奇幻','Fantasy',1),
 ('sci-fi','themes','科幻','Sci-Fi',2),
 ('modern','themes','现代','Modern',3),
 ('historical','themes','历史','Historical',4),
 ('post-apocalyptic','themes','末世','Post-Apocalyptic',5),
 ('cyberpunk','themes','赛博朋克','Cyberpunk',6),
 ('supernatural','themes','超自然','Supernatural',7),
 ('romance','themes','恋爱','Romance',8),
 ('transfur','themes','兽化','Transformation',9),
 ('lgbtq','themes','LGBTQ+','LGBTQ+',10),
 ('cozy','moods','轻松治愈','Cozy',1),
 ('comedy','moods','喜剧','Comedy',2),
 ('horror','moods','恐怖','Horror',3),
 ('mystery','moods','悬疑','Mystery',4),
 ('dark','moods','黑暗','Dark',5),
 ('emotional','moods','感人','Emotional',6),
 ('2d','dimensions','2D','2D',1),
 ('2-5d','dimensions','2.5D','2.5D',2),
 ('3d','dimensions','3D','3D',3),
 ('first-person','perspective','第一人称','First-Person',1),
 ('third-person','perspective','第三人称','Third-Person',2),
 ('top-down','perspective','俯视','Top-Down',3),
 ('isometric','perspective','等距','Isometric',4),
 ('side-scrolling','perspective','横版','Side-Scrolling',5),
 ('pixel','art-style','像素','Pixel Art',1),
 ('hand-drawn','art-style','手绘','Hand-Drawn',2),
 ('cartoon','art-style','卡通','Cartoon',3),
 ('anime','art-style','动漫','Anime',4),
 ('realistic','art-style','写实','Realistic',5),
 ('voxel','art-style','体素','Voxel',6),
 ('low-poly','art-style','低多边形','Low Poly',7);

-- +goose StatementBegin
CREATE FUNCTION game_taxonomy_genres(info jsonb) RETURNS text[]
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
 SELECT array_remove(ARRAY[info#>>'{classification,primary}',info#>>'{classification,secondary}'],NULL)
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION game_taxonomy_codes(info jsonb) RETURNS text[]
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
 SELECT public.game_taxonomy_genres(info) ||
  ARRAY(SELECT jsonb_array_elements_text(coalesce(info#>'{classification,tags}','[]')))
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION game_taxonomy_labels(info jsonb, locale text) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('code',t.code,'name',CASE WHEN locale='zh' THEN t.zh ELSE t.en END,
  'domain',t.domain,'role',CASE t.code WHEN info#>>'{classification,primary}' THEN 'primary'
   WHEN info#>>'{classification,secondary}' THEN 'secondary' ELSE 'tag' END) ORDER BY selected.position),'[]')
 FROM unnest(game_taxonomy_codes(info)) WITH ORDINALITY selected(code,position)
 JOIN game_taxonomy_terms t ON t.code=selected.code
$$;
-- +goose StatementEnd

CREATE TEMP TABLE prior_taxonomy_collection_members ON COMMIT DROP AS
SELECT m.collection_id,m.game_id FROM game_collection_effective_members m
JOIN game_channel_public g ON g.id=m.game_id
WHERE EXISTS (SELECT 1 FROM game_collection_tag_rules r WHERE r.collection_id=m.collection_id);

-- Permanent codes from the legacy catalog, including compounds with explicit semantics.
CREATE TEMP TABLE taxonomy_conversion (
 old_code text, code text NOT NULL, component integer NOT NULL, equivalent boolean NOT NULL,
 PRIMARY KEY (old_code,code)
) ON COMMIT DROP;

INSERT INTO taxonomy_conversion SELECT code,code,1,true FROM game_taxonomy_terms;
INSERT INTO taxonomy_conversion VALUES
 ('fvn','visual-novel',1,true),('interactive-novel','interactive-fiction',1,true),
 ('act','action',1,true),('avg','adventure',1,true),('fig','fighting',1,true),
 ('stg','shooter',1,true),('rhythm-game','rhythm',1,true),('afk','idle',1,true),
 ('arpg','rpg',1,false),('arpg','action',2,false),
 ('fps','shooter',1,false),('fps','first-person',2,false),
 ('tps','shooter',1,false),('tps','third-person',2,false),
 ('jrpg','rpg',2,false),('tactical-rpg','rpg',1,false),('tactical-rpg','strategy',2,false),
 ('adventure-puzzle','adventure',1,false),('adventure-puzzle','puzzle',2,false),
 ('strategy-management','strategy',1,false),('strategy-management','management',2,false),
 ('puzzle-solving','puzzle',1,true),('exploration','adventure',1,false),
 ('story-exploration','adventure',1,false),('story-exploration','story-rich',2,false),
 ('rich-narrative','story-rich',1,true),
 ('walking-simulator','adventure',1,false),('precision-platformer','platformer',1,false),
 ('dating','romance',1,false),('lighthearted','comedy',1,true),('healing','cozy',1,false),
 ('warmth','cozy',1,false),('deck-building','deckbuilding',1,true),
 ('fishing','farming',1,false),('tiger','big-cat',1,false),('lion','big-cat',1,false),
 ('leopard','big-cat',1,false),('lynx','big-cat',1,false),('crocodile','other-reptile',1,false),
 ('lizard','other-reptile',1,false),('crow','avian',1,false),('shark','marine',1,false),
 ('orca','marine',1,false),('mouse','rodent',1,false),('furred-dragon','dragon',1,false);

-- Preserve explicit genre roles first. If the cap is exceeded, keep complete
-- feature priority groups only, avoiding arbitrary selection within a group.
WITH expanded AS (
 SELECT m.game_id,x.code,t.domain,t.position,d.position AS domain_position,
  min(CASE m.role WHEN 'primary' THEN 0 WHEN 'secondary' THEN 1 ELSE 2 END) AS old_role,
  min(x.component) AS component
 FROM game_editorial_tag_members m JOIN game_editorial_tags old ON old.id=m.tag_id AND old.archived_at IS NULL
 JOIN game_editorial_tag_categories cat ON cat.id=old.category_id AND cat.archived_at IS NULL
 JOIN taxonomy_conversion x ON x.old_code=old.code JOIN game_taxonomy_terms t ON t.code=x.code
 JOIN game_taxonomy_domains d ON d.code=t.domain
 GROUP BY m.game_id,x.code,t.domain,t.position,d.position
), genres AS (
 SELECT game_id,(array_agg(code ORDER BY old_role,component,position))[1:2] AS codes
 FROM expanded WHERE domain='genre' GROUP BY game_id
), feature_groups AS (
 SELECT game_id,CASE WHEN old_role<2 THEN 0 WHEN domain IN ('character','species') THEN 1
                     WHEN domain IN ('play-mode','gameplay','themes') THEN 2 ELSE 3 END AS priority,
  array_agg(code ORDER BY domain_position,position) AS codes
 FROM expanded WHERE domain<>'genre' GROUP BY game_id,priority
), ranked AS (
 SELECT *,sum(cardinality(codes)) OVER (PARTITION BY game_id ORDER BY priority) AS needed FROM feature_groups
), classified AS (
 SELECT g.id,jsonb_strip_nulls(jsonb_build_object('primary',genres.codes[1],'secondary',genres.codes[2],
  'tags',coalesce((SELECT jsonb_agg(code ORDER BY priority, seq) FROM ranked r
    CROSS JOIN LATERAL unnest(r.codes) WITH ORDINALITY tag(code,seq)
    WHERE r.game_id=g.id AND r.needed<=12-coalesce(cardinality(genres.codes),0)),'[]'))) AS value
 FROM games g LEFT JOIN genres ON genres.game_id=g.id
 WHERE EXISTS (SELECT 1 FROM expanded x WHERE x.game_id=g.id)
)
UPDATE games g SET draft_information=g.draft_information||jsonb_build_object('classification',c.value),
 published_information=CASE WHEN EXISTS (SELECT 1 FROM game_published_localizations p WHERE p.game_id=g.id)
  THEN g.published_information||jsonb_build_object('classification',c.value) ELSE g.published_information END
FROM classified c WHERE g.id=c.id AND c.value<>'{"tags":[]}'::jsonb;

CREATE INDEX games_published_taxonomy_codes ON games USING gin (game_taxonomy_codes(published_information));
CREATE INDEX games_published_taxonomy_genres ON games USING gin (game_taxonomy_genres(published_information));

WITH mapped AS (
 SELECT coalesce(array_agg(code ORDER BY first_position),'{}') AS codes FROM (
  SELECT x.code,min(h.position) AS first_position FROM homepage_editorial
  CROSS JOIN LATERAL unnest(game_interests) WITH ORDINALITY h(old_code,position)
  JOIN taxonomy_conversion x ON x.old_code=h.old_code AND x.component=1
  JOIN game_editorial_tags t ON t.code=h.old_code AND t.archived_at IS NULL
  JOIN game_editorial_tag_categories d ON d.id=t.category_id AND d.archived_at IS NULL
  GROUP BY x.code
 ) valid
)
UPDATE homepage_editorial SET game_interests=mapped.codes,revision=revision+1
FROM mapped WHERE game_interests<>mapped.codes;

DROP VIEW game_public_editorial_tags;
ALTER TABLE game_collection_tag_rules RENAME TO legacy_game_collection_tag_rules;
DROP TRIGGER editorial_rules_revision ON legacy_game_collection_tag_rules;
DROP TRIGGER editorial_assignments_revision ON game_editorial_tag_members;
DROP TRIGGER editorial_categories_revision ON game_editorial_tag_categories;
DROP TRIGGER editorial_tags_revision ON game_editorial_tags;
ALTER TABLE game_editorial_tag_members RENAME TO legacy_game_tag_members;
ALTER TABLE game_editorial_tags RENAME TO legacy_game_tags;
ALTER TABLE game_editorial_tag_categories RENAME TO legacy_game_tag_categories;

CREATE TABLE game_collection_taxonomy_rules (
 collection_id uuid NOT NULL REFERENCES game_collections(id),
 code text NOT NULL REFERENCES game_taxonomy_terms(code),
 PRIMARY KEY(collection_id,code)
);
CREATE INDEX game_collection_taxonomy_by_code ON game_collection_taxonomy_rules (code,collection_id);

-- Keep a rule only if it has an equivalent term with the same public matches.
-- Broader, compound and unmapped rules keep their existing curated members.
INSERT INTO game_collection_taxonomy_rules
SELECT DISTINCT r.collection_id,x.code FROM legacy_game_collection_tag_rules r
JOIN legacy_game_tags t ON t.id=r.tag_id AND t.archived_at IS NULL
JOIN legacy_game_tag_categories c ON c.id=t.category_id AND c.archived_at IS NULL
JOIN taxonomy_conversion x ON x.old_code=t.code AND x.equivalent
WHERE NOT EXISTS (
 SELECT 1 FROM game_channel_public p JOIN games g ON g.id=p.id
 WHERE (game_taxonomy_codes(g.published_information) @> ARRAY[x.code])
  IS DISTINCT FROM EXISTS (SELECT 1 FROM legacy_game_tag_members a WHERE a.tag_id=t.id AND a.game_id=g.id)
);

CREATE OR REPLACE VIEW game_collection_effective_members AS
SELECT m.collection_id,m.game_id,min(m.position)::integer AS position
FROM (
 SELECT collection_id,game_id,position FROM game_collection_members
 UNION ALL
 SELECT r.collection_id,g.id,NULL::integer FROM game_collection_taxonomy_rules r
 JOIN games g ON game_taxonomy_codes(g.published_information) @> ARRAY[r.code]
 JOIN game_channel_public public ON public.id=g.id
) m
WHERE NOT EXISTS (SELECT 1 FROM game_collection_exclusions x WHERE x.collection_id=m.collection_id AND x.game_id=m.game_id)
GROUP BY m.collection_id,m.game_id;

INSERT INTO game_collection_members (collection_id,game_id,position)
SELECT m.collection_id,m.game_id,
 coalesce((SELECT max(p.position) FROM game_collection_members p WHERE p.collection_id=m.collection_id),0)
 + row_number() OVER (PARTITION BY m.collection_id ORDER BY g.first_published_at DESC NULLS LAST,g.public_id)
FROM prior_taxonomy_collection_members m JOIN game_channel_public g ON g.id=m.game_id
WHERE NOT EXISTS (SELECT 1 FROM game_collection_effective_members p WHERE p.collection_id=m.collection_id AND p.game_id=m.game_id);

UPDATE game_collections c SET revision=revision+1,updated_at=transaction_timestamp()
WHERE EXISTS (SELECT 1 FROM legacy_game_collection_tag_rules old WHERE old.collection_id=c.id);

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION bump_editorial_collection_revisions() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE ids uuid[];
BEGIN
 ids:=ARRAY[CASE WHEN TG_OP<>'DELETE' THEN NEW.collection_id END,CASE WHEN TG_OP<>'INSERT' THEN OLD.collection_id END];
 UPDATE game_collections SET revision=revision+1,updated_at=transaction_timestamp() WHERE id=ANY(ids);
 RETURN NULL;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER taxonomy_collection_rules_revision AFTER INSERT OR DELETE ON game_collection_taxonomy_rules
 FOR EACH ROW EXECUTE FUNCTION bump_editorial_collection_revisions();

-- +goose StatementBegin
CREATE FUNCTION bump_game_taxonomy_collection_revisions() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE before_codes text[];
DECLARE after_codes text[];
DECLARE ids uuid[];
BEGIN
 before_codes:=CASE WHEN OLD.status='published' AND OLD.content_rating='sfw' THEN game_taxonomy_codes(OLD.published_information) ELSE '{}' END;
 after_codes:=CASE WHEN NEW.status='published' AND NEW.content_rating='sfw' THEN game_taxonomy_codes(NEW.published_information) ELSE '{}' END;
 SELECT array_agg(DISTINCT collection_id) INTO ids FROM game_collection_taxonomy_rules
 WHERE (code=ANY(before_codes)) IS DISTINCT FROM (code=ANY(after_codes));
 PERFORM id FROM game_collections WHERE id=ANY(ids) ORDER BY id FOR UPDATE;
 UPDATE game_collections SET revision=revision+1,derived_membership_revision=derived_membership_revision+1,
  updated_at=transaction_timestamp() WHERE id=ANY(ids);
 RETURN NULL;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER game_taxonomy_collection_revisions AFTER UPDATE OF published_information,status,content_rating ON games
 FOR EACH ROW WHEN ((OLD.published_information,OLD.status,OLD.content_rating) IS DISTINCT FROM
                    (NEW.published_information,NEW.status,NEW.content_rating))
 EXECUTE FUNCTION bump_game_taxonomy_collection_revisions();

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_public_card_summary(work uuid, pid text, slug text, first_at timestamptz, locale text) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object('public_id',pid,'slug',slug,'first_published_at',first_at,
  'localizations',game_published_text(work),'cover',game_public_cover(work,locale),
  'editorial_tags',coalesce((SELECT jsonb_agg(label ORDER BY position) FROM (
   SELECT label,position FROM jsonb_array_elements(game_taxonomy_labels(g.published_information,locale))
   WITH ORDINALITY terms(label,position) ORDER BY position LIMIT 3
  ) card_labels),'[]'))
 FROM games g WHERE g.id=work
$$;
-- +goose StatementEnd


-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_channel_facts(work uuid, preferred uuid, language text, country text, egress text)
RETURNS TABLE (genres text[], systems text[], developers text[], release_state text, release_day date,
 release jsonb) LANGUAGE sql STABLE AS $$
 SELECT coalesce((SELECT game_taxonomy_genres(published_information) FROM games WHERE id=work),'{}'),game_runtime_platforms(work),coalesce(d.developers,'{}'),
  CASE f.value->>'state' WHEN 'upcoming' THEN 'upcoming' WHEN 'available' THEN 'released' ELSE 'unknown' END,
  (f.value->>'exact_date')::date,
  CASE WHEN f.id IS NOT NULL THEN jsonb_build_object(
   'platform','steam','app_id',b.external_key,'text',f.value->>'raw_text','precision',f.value->>'precision',
   'day',f.value->>'exact_date','locale',f.locale,'store_country',f.market,
   'observed_at',f.observed_at,'observation_id',f.observation_id,'early_access',d.early_access) END
 FROM (VALUES (1)) seed(x)
 LEFT JOIN LATERAL (
  SELECT m.developers,
   CASE WHEN jsonb_typeof(src.payload->'genres')='array' THEN EXISTS (SELECT 1 FROM jsonb_array_elements(src.payload->'genres') genre WHERE genre->>'id'='70') END AS early_access FROM game_channel_steam m
  JOIN game_sources s ON s.id=m.game_source_id AND s.game_id=work
  JOIN game_source_metadata src ON (src.game_source_id,src.locale,src.store_country,src.egress_region,src.section)
   =(m.game_source_id,m.locale,m.store_country,m.egress_region,m.section)
  WHERE m.game_id=work AND m.section='details' AND NOT s.demo AND (src.payload->>'type') IS DISTINCT FROM 'demo'
  ORDER BY (m.game_source_id=preferred) DESC NULLS LAST,s.active DESC,
   (m.store_country=country) DESC,(m.locale=language) DESC,(src.epoch IS NULL) DESC,
   (m.egress_region=egress) DESC,m.observed_at DESC,m.game_source_id,m.locale,m.store_country,m.egress_region LIMIT 1
 ) d ON true
 LEFT JOIN LATERAL (
  SELECT b.id,s.external_key FROM game_sources s
  JOIN collection_bindings b ON b.game_source_id=s.id AND b.game_id=s.game_id
  JOIN collection_sources src ON src.id=b.source_id AND src.provider='steam' AND src.external_key=s.external_key
  WHERE s.game_id=work AND s.platform_code='steam' AND s.active AND NOT s.demo
   AND b.purpose='steam' AND b.effective_until IS NULL AND b.effective_from<=transaction_timestamp()
   AND NOT EXISTS (SELECT 1 FROM game_source_metadata m WHERE m.game_source_id=s.id AND m.section='details' AND m.payload->>'type'='demo')
  ORDER BY (s.id=preferred) DESC NULLS LAST,b.effective_from DESC,b.id DESC LIMIT 1
 ) b ON true
 LEFT JOIN LATERAL steam_current_daily_fact(ARRAY(SELECT steam_active_fact_bindings(b.id)),'release') f ON true
$$;
-- +goose StatementEnd
CREATE OR REPLACE VIEW game_channel_public AS
SELECT g.id,g.public_id,g.slug,g.first_published_at,g.intake_display_source,g.published_information
FROM games g WHERE g.status='published' AND g.content_rating='sfw'
 AND EXISTS (SELECT 1 FROM game_published_localizations p WHERE p.game_id=g.id);
