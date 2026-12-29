-- Ordered, one row per object. No signed URLs, passwords or display metadata.
WITH gallery AS (
 SELECT u.user_id,u.image_id,u.content_id,u.environment,
        CASE WHEN u.state='confirmed' THEN i.resources ELSE u.resources END AS resources,
        CASE WHEN u.state<>'confirmed' THEN u.state
             WHEN NOT coalesce(gallery_proven(u.resources,i.resources),false) THEN 'invalid'
             WHEN i.trash_id IS NOT NULL THEN 'trash'
             WHEN i.pending_since IS NOT NULL THEN 'retained'
             ELSE 'active' END AS state
 FROM gallery_uploads u LEFT JOIN gallery_images i
   ON (i.user_id,i.id,i.content_id)=(u.user_id,u.image_id,u.content_id)
), avatars AS (
 SELECT avatar_prefix AS prefix,id AS owner,'active' AS state FROM users WHERE avatar_prefix IS NOT NULL
 UNION ALL
 SELECT object_prefix,user_id,CASE WHEN pending THEN 'pending' ELSE 'cleanup' END
 FROM avatar_uploads WHERE NOT EXISTS(SELECT FROM users WHERE avatar_prefix=object_prefix)
), editorial AS (
 SELECT object_key AS k FROM managed_game_images UNION SELECT object_key FROM promotion_images
 UNION SELECT still_key FROM promotion_images UNION SELECT object_key FROM game_asset_variants
 UNION SELECT object_key FROM advertising_creatives UNION SELECT cover_key FROM game_events
 UNION SELECT logo_asset_key FROM sites UNION SELECT featured_cover_asset_key FROM sites
 UNION SELECT image_key FROM start_wallpapers UNION SELECT preview_key FROM start_wallpapers
), objects AS (
 SELECT 'private' AS bucket,g.environment,g.user_id::text AS owner,g.content_id::text AS content,
        g.image_id::text AS image,v AS role,g.state,r->>'key' AS key,r->>'mime' AS mime,
        (r->>'bytes')::bigint AS bytes,r->>'sha256' AS sha
 FROM gallery g CROSS JOIN unnest(ARRAY['original','preview','thumbnail'])v
 CROSS JOIN LATERAL (SELECT g.resources->v AS r) asset
 UNION ALL
 SELECT 'private',c.environment,c.user_id::text,c.content_id::text,'',v,'cleanup',
        'gallery/'||c.user_id||'/'||c.content_id||'/'||v||'.'||
        CASE WHEN v<>'original' THEN 'webp' WHEN c.original_mime='image/jpeg' THEN 'jpg'
             ELSE split_part(c.original_mime,'/',2) END,
        CASE WHEN v='original' THEN c.original_mime ELSE 'image/webp' END,0,''
 FROM gallery_cleanup c CROSS JOIN unnest(ARRAY['original','preview','thumbnail'])v
 WHERE NOT EXISTS(SELECT FROM gallery_uploads u WHERE u.content_id=c.content_id)
 UNION ALL
 SELECT 'private',$1,coalesce(t.owner::text,''),f.id::text,'','attachment',
        CASE WHEN f.removing THEN 'cleanup' WHEN f.message IS NULL THEN 'pending'
             WHEN t.kind IN ('appeal','report','review') THEN 'evidence' ELSE 'active' END,
        'support/'||f.id,f.mime,f.bytes,''
 FROM support_files f LEFT JOIN support_history h ON h.id=f.message
 LEFT JOIN support_tickets t ON t.id=h.ticket WHERE NOT f.removed
 UNION ALL
 SELECT 'avatars',$1,owner::text,split_part(prefix,'/',3),'','avatar',state,prefix||size||'.webp','image/webp',0,''
 FROM avatars CROSS JOIN unnest(ARRAY['64','256','512'])size
 UNION ALL
 SELECT 'editorial',$1,'','','','asset','reference',k,'',0,'' FROM editorial WHERE k IS NOT NULL AND k<>''
)
SELECT * FROM objects ORDER BY bucket COLLATE "C",key COLLATE "C"
