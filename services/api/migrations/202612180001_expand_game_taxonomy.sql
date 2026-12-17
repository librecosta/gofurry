-- +goose Up
INSERT INTO game_taxonomy_terms (code,domain,zh,en,position) VALUES
 ('vr','play-mode','虚拟现实','VR',6),
 ('investigation','gameplay','调查推理','Investigation',16),
 ('exploration','gameplay','探索','Exploration',17),
 ('point-and-click','gameplay','点击式冒险','Point-and-Click',18),
 ('walking-simulator','gameplay','步行模拟','Walking Simulator',19),
 ('multiple-endings','gameplay','多结局','Multiple Endings',20),
 ('dating-sim','gameplay','恋爱模拟','Dating Sim',21),
 ('hack-and-slash','gameplay','砍杀','Hack and Slash',22),
 ('bullet-hell','gameplay','弹幕射击','Bullet Hell',23),
 ('survivors-like','gameplay','类幸存者','Survivors-like',24),
 ('precision-platformer','gameplay','精准平台跳跃','Precision Platformer',25),
 ('boss-rush','gameplay','首领连战','Boss Rush',26),
 ('dungeon-crawler','gameplay','地牢探索','Dungeon Crawler',27),
 ('rts','gameplay','即时战略','Real-Time Strategy',28),
 ('turn-based-tactics','gameplay','回合制战棋','Turn-Based Tactics',29),
 ('tower-defense','gameplay','塔防','Tower Defense',30),
 ('auto-battler','gameplay','自走棋','Auto Battler',31),
 ('resource-management','gameplay','资源管理','Resource Management',32),
 ('incremental','gameplay','增量游戏','Incremental',33),
 ('automation','gameplay','自动化','Automation',34),
 ('base-building','gameplay','基地建设','Base Building',35),
 ('city-building','gameplay','城市建设','City Building',36),
 ('life-sim','gameplay','生活模拟','Life Sim',37),
 ('fishing','gameplay','钓鱼','Fishing',38),
 ('shopkeeping','gameplay','店铺经营','Shopkeeping',39),
 ('time-management','gameplay','时间管理','Time Management',40),
 ('hidden-object','gameplay','寻物','Hidden Object',41),
 ('physics-based','gameplay','物理机制','Physics-Based',42),
 ('escape-room','gameplay','密室逃脱','Escape Room',43),
 ('social-deduction','gameplay','社交推理','Social Deduction',44),
 ('detective','themes','侦探','Detective',11);

-- +goose Down
-- Editorial JSON and published snapshots may already reference these codes.
-- +goose StatementBegin
DO $$ BEGIN RAISE EXCEPTION 'Restore a verified backup to remove the expanded game taxonomy'; END $$;
-- +goose StatementEnd
