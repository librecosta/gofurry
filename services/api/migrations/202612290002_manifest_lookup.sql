-- +goose Up
-- Look up exact provenance keys and hydrate each image directory once
-- per page. Keep the manifest, order and cursors unchanged.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION gallery_manifest(owner_id uuid, env text, req jsonb) RETURNS jsonb LANGUAGE sql STABLE AS $$
WITH RECURSIVE args AS NOT MATERIALIZED (
    SELECT req->>'scope' AS scope, (req->>'parent_id')::uuid AS parent,
        (req->>'after')::uuid AS marker,
        (req->>'deleted')::timestamptz AS boundary, coalesce((req->>'include_trash')::boolean,false) AS include_trash,
        gallery_fold(coalesce(req->>'search','')) AS term, coalesce((req->>'descending')::boolean,req->>'scope'='trash') AS descending_order
), branch AS (
    SELECT id FROM gallery_folders WHERE user_id=owner_id AND trash_id IS NULL
        AND id IN (SELECT jsonb_array_elements_text(req->'folder_ids')::uuid)
    UNION SELECT f.id FROM gallery_folders f JOIN branch b ON b.id=f.parent_id WHERE f.user_id=owner_id AND f.trash_id IS NULL
), plan AS (
    SELECT image FROM gallery_plan(owner_id) WHERE (req->>'scope')='plan'
), matches AS NOT MATERIALIZED (
    SELECT f.id,true AS folder,0::bigint AS bytes,
        CASE WHEN a.scope='trash' THEN f.deleted_at ELSE '-infinity'::timestamptz END AS removed
    FROM gallery_folders f CROSS JOIN args a
    WHERE f.user_id=owner_id AND CASE a.scope
        WHEN 'trash' THEN f.trash_id IS NOT NULL AND ((a.term='' AND f.parent_id IS NOT DISTINCT FROM a.parent)
            OR (a.term<>'' AND strpos(gallery_fold(f.name),a.term)>0))
        WHEN 'all' THEN f.trash_id IS NULL OR a.include_trash
        WHEN 'selected' THEN f.id IN (SELECT id FROM branch) ELSE false END
    UNION ALL
    SELECT i.id,false,i.original_bytes,
        CASE WHEN a.scope='trash' THEN i.deleted_at ELSE '-infinity'::timestamptz END
    FROM gallery_images i JOIN LATERAL (
        -- Bound provenance lookup even for recently imported owners whose
        -- cardinality isn't yet reflected in the planner's statistics.
        SELECT 1 FROM gallery_uploads u WHERE u.content_id=i.content_id
          AND u.image_id=i.id AND u.user_id=i.user_id AND u.state='confirmed' AND u.environment=env LIMIT 1
    ) published ON true CROSS JOIN args a
    WHERE i.user_id=owner_id AND CASE a.scope
        WHEN 'trash' THEN i.trash_id IS NOT NULL AND ((a.term='' AND i.folder_id IS NOT DISTINCT FROM a.parent)
            OR (a.term<>'' AND strpos(gallery_fold(i.original_filename),a.term)>0))
        WHEN 'plan' THEN i.id IN (SELECT image FROM plan)
        WHEN 'pending' THEN i.pending_since IS NOT NULL
        WHEN 'all' THEN i.trash_id IS NULL OR a.include_trash
        WHEN 'protected' THEN i.protected AND (i.trash_id IS NULL OR a.include_trash)
        WHEN 'selected' THEN i.trash_id IS NULL AND (i.folder_id IN (SELECT id FROM branch)
            OR i.id IN (SELECT jsonb_array_elements_text(req->'image_ids')::uuid)) ELSE false END
), page AS MATERIALIZED (
    SELECT bounded.*,row_number() OVER (ORDER BY CASE WHEN descending_order THEN removed END DESC,
        CASE WHEN descending_order THEN id END DESC,removed,id) AS pos
    FROM (
        SELECT m.*,a.descending_order FROM matches m CROSS JOIN args a
        WHERE a.marker IS NULL OR CASE WHEN a.descending_order
            THEN (m.removed,m.id)<(coalesce(a.boundary,'-infinity'::timestamptz),a.marker)
            ELSE (m.removed,m.id)>(coalesce(a.boundary,'-infinity'::timestamptz),a.marker) END
        ORDER BY CASE WHEN a.descending_order THEN m.removed END DESC,
            CASE WHEN a.descending_order THEN m.id END DESC,m.removed,m.id LIMIT 101
    ) bounded
), visible_tree AS (
    SELECT p.id AS root,p.id FROM page p WHERE p.folder AND p.pos<=100 AND req->>'scope'='trash'
    UNION ALL
    SELECT t.root,f.id FROM visible_tree t JOIN gallery_folders f ON f.parent_id=t.id
        WHERE f.user_id=owner_id AND f.trash_id IS NOT NULL
), folder_sizes AS (
    SELECT t.root,sum(i.original_bytes) AS size,count(*) FILTER (WHERE i.protected) AS shields
    FROM visible_tree t JOIN gallery_images i ON i.folder_id=t.id
    WHERE i.user_id=owner_id AND i.trash_id IS NOT NULL GROUP BY t.root
), parents AS MATERIALIZED (
    SELECT DISTINCT i.folder_id FROM page p JOIN gallery_images i ON i.id=p.id
    WHERE NOT p.folder AND p.pos<=100 AND i.user_id=owner_id AND i.folder_id IS NOT NULL
), paths AS MATERIALIZED (
    SELECT folder_id,gallery_path(owner_id,folder_id) AS nodes FROM parents
), records AS (
    SELECT p.id,p.pos,CASE WHEN p.folder THEN jsonb_build_object('kind','folder','id',f.id,'name',f.name,
        'path',coalesce(f.origin,gallery_path(owner_id,f.parent_id)),'trash_id',f.trash_id,'deleted_at',f.deleted_at,
        'created_at',f.created_at,'updated_at',f.updated_at,'sort_order',f.sort_order::text,
        'subtree_bytes',totals.size,'protected_files',totals.shields)
    ELSE jsonb_build_object('kind','image','id',i.id,'name',i.original_filename,'path',coalesce(i.origin,paths.nodes,'[]'),
        'content_id',i.content_id,'protected',i.protected,'deleted_at',i.deleted_at,'trash_id',i.trash_id,'pending_since',i.pending_since,
        'created_at',i.created_at,'updated_at',i.updated_at,'taken_at',i.taken_at,'camera_local',i.camera_local,
        'source_url',i.source_url,'author_name',i.author_name,'bytes',i.original_bytes,'sha256',i.original_sha256,
        'mime',i.resources->'original'->>'mime','width',i.resources->'original'->'width','height',i.resources->'original'->'height',
        'animation',i.resources->'original'->'animation','tags',coalesce((SELECT jsonb_agg(t.name ORDER BY t.id)
            FROM gallery_image_tags x JOIN gallery_tags t ON t.user_id=x.user_id AND t.id=x.tag_id
            WHERE x.user_id=owner_id AND x.image_id=i.id),'[]')) END AS entry
    FROM (SELECT * FROM page ORDER BY pos LIMIT 100) p
    LEFT JOIN folder_sizes totals ON totals.root=p.id
    LEFT JOIN gallery_images i ON NOT p.folder AND i.id=p.id AND i.user_id=owner_id
    LEFT JOIN paths ON paths.folder_id=i.folder_id
    LEFT JOIN gallery_folders f ON p.folder AND f.id=p.id AND f.user_id=owner_id
)
SELECT jsonb_build_object('revision',coalesce((SELECT gallery_version FROM user_storage WHERE user_id=owner_id),0)::text,'items',coalesce(jsonb_agg(entry ORDER BY pos),'[]'),
    'next',(SELECT CASE WHEN req->>'scope'='trash'
        THEN to_char(removed AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')||'@'||id::text
        ELSE id::text END FROM page WHERE pos=100 AND EXISTS (SELECT 1 FROM page WHERE pos=101)))
    ||CASE WHEN req->>'after' IS NULL THEN (SELECT jsonb_build_object('count',count(*) FILTER (WHERE NOT folder),
        'folders',count(*) FILTER (WHERE folder),'bytes',coalesce(sum(bytes),0)) FROM matches) ELSE '{}'::jsonb END
FROM records
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$ BEGIN RAISE EXCEPTION 'Restore a verified backup. Apply a forward change to the manifest query.'; END $$;
-- +goose StatementEnd
