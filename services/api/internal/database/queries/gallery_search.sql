-- name: GalleryRecent :many
-- Keep the index order and seek bound visible even in a generic plan.
SELECT i.id FROM gallery_images i
JOIN LATERAL (
    SELECT 1 FROM gallery_uploads g
    WHERE g.user_id=i.user_id AND g.image_id=i.id AND g.content_id=i.content_id
        AND g.state='confirmed' AND g.environment=sqlc.arg(environment)::text LIMIT 1
) published ON true
WHERE i.user_id=sqlc.arg(owner) AND i.trash_id IS NULL AND i.pending_since IS NULL
    AND (i.created_at,i.id)<(coalesce(sqlc.narg(before_at)::timestamptz,'infinity'::timestamptz),sqlc.arg(marker)::uuid)
ORDER BY i.created_at DESC,i.id DESC
LIMIT sqlc.arg(page_size) OFFSET sqlc.arg(page_offset)::bigint;

-- name: PlanGallerySearch :exec
-- Only the search transaction needs parameter-sensitive optional filters.
SET LOCAL plan_cache_mode = force_custom_plan;

-- name: GalleryAlbumRank :one
SELECT rank FROM album_members WHERE owner=$1 AND album=$2 AND image=$3;

-- name: GalleryImages :one
-- Share one predicate and snapshot. Inline the two scans so pages without
-- statistics can still use the keyset indexes and stop at the limit.
WITH matching AS NOT MATERIALIZED (
SELECT am.rank AS ordinal, i.id, i.created_at, coalesce(i.taken_at,i.created_at) AS taken, i.original_filename, i.original_bytes FROM gallery_images i
JOIN LATERAL (
    SELECT 1 FROM gallery_uploads g
    WHERE g.user_id=i.user_id AND g.image_id=i.id AND g.content_id=i.content_id
        AND g.state='confirmed' AND g.environment=sqlc.arg(environment)::text LIMIT 1
) published ON true
LEFT JOIN (
    -- Keep the single-tag frequency visible to the planner. The primary
    -- key guarantees one row per image and tag in either branch.
    SELECT t.image_id FROM gallery_image_tags t
    WHERE cardinality(sqlc.arg(tags)::uuid[])=1 AND t.user_id=sqlc.arg(owner)
        AND t.tag_id=(sqlc.arg(tags)::uuid[])[1]
    UNION ALL
    SELECT t.image_id FROM gallery_image_tags t
    WHERE cardinality(sqlc.arg(tags)::uuid[])>1 AND t.user_id=sqlc.arg(owner)
        AND t.tag_id=ANY(sqlc.arg(tags)::uuid[])
    GROUP BY t.image_id HAVING count(*)=cardinality(sqlc.arg(tags)::uuid[])
) matches ON matches.image_id=i.id
LEFT JOIN album_members am ON am.album=sqlc.narg(album)::uuid AND am.image=i.id
WHERE (sqlc.narg(album)::uuid IS NULL OR am.image IS NOT NULL) AND i.trash_id IS NULL AND i.pending_since IS NULL AND i.user_id=sqlc.arg(owner)
    AND (NOT sqlc.arg(protected_only)::boolean OR i.protected)
    AND (sqlc.arg(scope)::text='all' OR (sqlc.arg(scope)='root' AND i.folder_id IS NULL)
         OR (sqlc.arg(scope)='folder' AND i.folder_id=sqlc.arg(folder)::uuid))
    AND (sqlc.arg(author)::text='' OR gallery_fold(i.author_name)=gallery_fold(sqlc.arg(author)))
    AND (sqlc.arg(host)::text='' OR i.source_host=sqlc.arg(host))
    AND (sqlc.arg(mime)::text='' OR i.resources->'original'->>'mime'=sqlc.arg(mime))
    AND (sqlc.arg(direction)::text='' OR sqlc.arg(direction)=CASE
        WHEN (i.resources->'original'->>'width')::int > (i.resources->'original'->>'height')::int THEN 'landscape'
        WHEN (i.resources->'original'->>'width')::int < (i.resources->'original'->>'height')::int THEN 'portrait'
        ELSE 'square' END)
    AND (sqlc.arg(term)::text=''
        OR strpos(gallery_fold(i.original_filename),gallery_fold(sqlc.arg(term)))>0
        OR strpos(gallery_fold(i.author_name),gallery_fold(sqlc.arg(term)))>0
        OR strpos(gallery_fold(i.source_url),gallery_fold(sqlc.arg(term)))>0
        OR strpos(gallery_fold(i.source_host),gallery_fold(sqlc.arg(term)))>0
        OR i.id IN (SELECT x.image_id FROM gallery_image_tags x JOIN gallery_tags t ON t.user_id=x.user_id AND t.id=x.tag_id
            WHERE x.user_id=sqlc.arg(owner) AND strpos(gallery_fold(t.name),gallery_fold(sqlc.arg(term)))>0))
    AND (cardinality(sqlc.arg(tags)::uuid[])=0 OR matches.image_id IS NOT NULL)
)
SELECT ARRAY(SELECT i.id FROM matching i
WHERE (NOT sqlc.arg(paged)::boolean
        OR (sqlc.arg(ordering)::text='manual' AND (i.ordinal,i.id)>(
            coalesce(sqlc.narg(after_rank)::bigint, (SELECT m.rank FROM album_members m
                WHERE m.owner=sqlc.arg(owner) AND m.album=sqlc.narg(album) AND m.image=sqlc.arg(marker)::uuid)),sqlc.arg(marker)))
        OR (sqlc.arg(ordering)::text='newest' AND (i.created_at,i.id)<(sqlc.arg(stamp)::timestamptz,sqlc.arg(marker)::uuid))
        OR (sqlc.arg(ordering)='taken_desc' AND (i.taken,i.id)<(sqlc.arg(stamp),sqlc.arg(marker)))
        OR (sqlc.arg(ordering)='taken_asc' AND (i.taken,i.id)>(sqlc.arg(stamp),sqlc.arg(marker)))
        OR (sqlc.arg(ordering)='oldest' AND (i.created_at,i.id)>(sqlc.arg(stamp),sqlc.arg(marker)))
        OR (sqlc.arg(ordering)='name_asc' AND (gallery_fold(i.original_filename),i.id)>(gallery_fold(sqlc.arg(filename)::text),sqlc.arg(marker)))
        OR (sqlc.arg(ordering)='name_desc' AND (gallery_fold(i.original_filename),i.id)<(gallery_fold(sqlc.arg(filename)),sqlc.arg(marker)))
        OR (sqlc.arg(ordering)='size_asc' AND (i.original_bytes,i.id)>(sqlc.arg(bytes)::bigint,sqlc.arg(marker)))
        OR (sqlc.arg(ordering)='size_desc' AND (i.original_bytes,i.id)<(sqlc.arg(bytes),sqlc.arg(marker))))
ORDER BY
    CASE WHEN sqlc.arg(ordering)='manual' THEN i.ordinal END,
    CASE WHEN sqlc.arg(ordering)='taken_desc' THEN i.taken END DESC,
    CASE WHEN sqlc.arg(ordering)='taken_asc' THEN i.taken END,
    CASE WHEN sqlc.arg(ordering)='newest' THEN i.created_at END DESC,
    CASE WHEN sqlc.arg(ordering)='oldest' THEN i.created_at END,
    CASE WHEN sqlc.arg(ordering)='name_asc' THEN gallery_fold(i.original_filename) END,
    CASE WHEN sqlc.arg(ordering)='name_desc' THEN gallery_fold(i.original_filename) END DESC,
    CASE WHEN sqlc.arg(ordering)='size_asc' THEN i.original_bytes END,
    CASE WHEN sqlc.arg(ordering)='size_desc' THEN i.original_bytes END DESC,
    CASE WHEN sqlc.arg(ordering) IN ('taken_desc','newest','name_desc','size_desc') THEN i.id END DESC,
    CASE WHEN sqlc.arg(ordering) IN ('taken_asc','oldest','name_asc','size_asc','manual') THEN i.id END
LIMIT sqlc.arg(page_size) OFFSET sqlc.arg(page_offset)::bigint)::uuid[] AS ids,
    count(*) AS total_count, coalesce(sum(m.original_bytes), 0)::bigint AS total_bytes
FROM matching m WHERE sqlc.arg(include_stats)::boolean;

-- name: GalleryPageImages :many
SELECT i.* FROM unnest(sqlc.arg(images)::uuid[]) WITH ORDINALITY AS page(id, position)
JOIN gallery_images i ON i.id=page.id AND i.trash_id IS NULL AND i.pending_since IS NULL AND i.user_id=sqlc.arg(owner)
ORDER BY page.position;

-- name: GalleryFolderUsage :many
SELECT i.folder_id, count(*) AS total_count, sum(i.original_bytes)::bigint AS total_bytes
FROM gallery_images i JOIN gallery_uploads g ON g.user_id=i.user_id AND g.image_id=i.id AND g.content_id=i.content_id
    AND g.state='confirmed' AND g.environment=sqlc.arg(environment)::text
WHERE i.trash_id IS NULL AND i.pending_since IS NULL AND i.user_id=sqlc.arg(owner)
GROUP BY i.folder_id;

-- name: GallerySummary :one
SELECT count(*) AS total_count, coalesce(sum(i.original_bytes),0)::bigint AS total_bytes,
    (SELECT count(*) FROM gallery_folders f WHERE f.trash_id IS NULL AND f.user_id=sqlc.arg(owner))::bigint AS folder_count,
    (SELECT count(*) FROM gallery_tags t WHERE t.user_id=sqlc.arg(owner))::bigint AS tag_count
FROM gallery_images i JOIN gallery_uploads g ON g.user_id=i.user_id AND g.image_id=i.id AND g.content_id=i.content_id
    AND g.state='confirmed' AND g.environment=sqlc.arg(environment)::text
WHERE i.trash_id IS NULL AND i.pending_since IS NULL AND i.user_id=sqlc.arg(owner);

-- name: GalleryOptions :many
SELECT DISTINCT (CASE WHEN sqlc.arg(field)::text='author' THEN i.author_name ELSE i.source_host END)::text AS choice
FROM gallery_images i JOIN gallery_uploads g ON g.user_id=i.user_id AND g.image_id=i.id AND g.content_id=i.content_id
    AND g.state='confirmed' AND g.environment=sqlc.arg(environment)::text
WHERE i.trash_id IS NULL AND i.pending_since IS NULL AND i.user_id=sqlc.arg(owner)
AND strpos(gallery_fold(CASE WHEN sqlc.arg(field)='author' THEN i.author_name ELSE i.source_host END),
    gallery_fold(sqlc.arg(term)::text))>0
ORDER BY choice LIMIT 50;
