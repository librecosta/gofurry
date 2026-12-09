-- name: AddCatalogPublicationDecision :exec
INSERT INTO catalog_publication_decisions (id,entity_kind,entity_id,revision,action,actor,reason,management_request_id,content_rating)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9);

-- name: RestoreSitePublication :one
UPDATE sites SET status='published',archived_at=NULL,published_at=coalesce(published_at,transaction_timestamp()),
 revision=revision+1,updated_at=transaction_timestamp()
WHERE id=$1 RETURNING *;

-- name: LockGamePublicID :one
SELECT * FROM games WHERE public_id=$1 FOR UPDATE;

-- name: ApplyInitialSiteRating :one
UPDATE sites SET content_rating=$2,revision=revision+1,updated_at=transaction_timestamp()
WHERE id=$1 RETURNING *;
