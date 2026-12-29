-- On the last schema before the pending-index and share generation changes.
\set ON_ERROR_STOP on
INSERT INTO allocated_uids VALUES (10000001);
INSERT INTO account_lifecycle(id) VALUES (uuidv7()) RETURNING id AS owner \gset
INSERT INTO users(id,uid) VALUES (:'owner',10000001);
INSERT INTO gallery_albums(owner,name,rank) VALUES (:'owner','migration',1) RETURNING id AS album \gset
SELECT uuidv7() AS content, uuidv7() AS image \gset
INSERT INTO gallery_uploads(id,image_id,content_id,user_id,original_filename,resources,environment,issued_at,expires_at,confirm_before)
SELECT uuidv7(),:'image',:'content',:'owner','sample.webp',jsonb_object_agg(v,jsonb_build_object(
 'key','gallery/'||:'owner'||'/'||:'content'||'/'||v||'.webp',
 'mime','image/webp','bytes',42,'width',1,'height',1,'sha256',repeat('a',64))),
 'development',now(),now()+interval '15 minutes',now()+interval '30 minutes'
FROM unnest(ARRAY['original','thumbnail','preview']) v;
INSERT INTO gallery_images(id,user_id,content_id,original_filename,resources)
SELECT image_id,user_id,content_id,original_filename,resources FROM gallery_uploads WHERE user_id=:'owner';
UPDATE gallery_uploads SET state='confirmed' WHERE user_id=:'owner';
INSERT INTO album_members VALUES (:'owner',:'album',:'image',1);
INSERT INTO gallery_shares(owner,slug,kind,target,sync,title,description,nsfw,download,strip,allow_save,bulk,identity_visible,names,credits,paths,visits,downloads)
VALUES (:'owner',repeat('a',52),'album',:'album',true,'migration','',false,'view',true,false,false,false,false,false,false,13,7)
RETURNING id AS link \gset
INSERT INTO share_items(owner,link,image,pinned,rank) VALUES (:'owner',:'link',:'image',:'content',1);
