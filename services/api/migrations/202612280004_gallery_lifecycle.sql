-- +goose Up
-- A detached trash root retains its original ancestors. Children retain their
-- real foreign keys. Independent deletions never cascade into older batches.
ALTER TABLE gallery_folders ADD COLUMN trash_id uuid, ADD COLUMN deleted_at timestamptz,
    ADD COLUMN origin jsonb, ADD COLUMN rebuilt_from uuid,
    ADD CHECK ((trash_id IS NULL) = (deleted_at IS NULL)),
    ADD CHECK (origin IS NULL OR (trash_id IS NOT NULL AND parent_id IS NULL));
DROP INDEX gallery_folder_siblings;
CREATE UNIQUE INDEX gallery_folder_siblings ON gallery_folders
    (user_id,parent_id,casefold(name COLLATE pg_unicode_fast)) NULLS NOT DISTINCT WHERE trash_id IS NULL;
CREATE INDEX gallery_folder_expiry ON gallery_folders(deleted_at,user_id) WHERE trash_id IS NOT NULL;
ALTER TABLE gallery_images ADD COLUMN trash_id uuid, ADD COLUMN deleted_at timestamptz,
    ADD COLUMN origin jsonb, ADD COLUMN pending_since timestamptz,
    ADD CHECK ((trash_id IS NULL) = (deleted_at IS NULL)),
    ADD CHECK (origin IS NULL OR (trash_id IS NOT NULL AND folder_id IS NULL)),
    ADD CHECK (trash_id IS NULL OR pending_since IS NULL);
CREATE INDEX gallery_image_expiry ON gallery_images(deleted_at,user_id) WHERE trash_id IS NOT NULL;
CREATE INDEX gallery_image_trash ON gallery_images(user_id,folder_id,id) WHERE trash_id IS NOT NULL;
CREATE INDEX gallery_pending ON gallery_images(user_id,id) WHERE pending_since IS NOT NULL;
CREATE INDEX gallery_candidates ON gallery_images(user_id,created_at DESC,id DESC)
    INCLUDE (original_bytes) WHERE NOT protected AND trash_id IS NULL;

ALTER TABLE user_storage ADD COLUMN gallery_version bigint NOT NULL DEFAULT 0;
ALTER TABLE storage_reminders ADD COLUMN visible_at timestamptz, ADD COLUMN cancelled_at timestamptz,
    ADD COLUMN email_sent_at timestamptz, ADD COLUMN retry_at timestamptz,
    ADD COLUMN attempts integer NOT NULL DEFAULT 0, ADD COLUMN blocked_reason text;
ALTER TABLE storage_overages ADD COLUMN review_at timestamptz NOT NULL DEFAULT now();
CREATE INDEX storage_review ON storage_overages(review_at) WHERE ended_at IS NULL;

-- Credit all trash first. It will expire independently. Never over-select
-- additional live files while a trash purge is outstanding.
-- +goose StatementBegin
CREATE FUNCTION gallery_plan(owner_id uuid) RETURNS TABLE(image uuid, bytes bigint) LANGUAGE sql STABLE AS $$
    WITH budget AS (
        SELECT s.used_bytes-p.limit_bytes-coalesce((SELECT sum(i.original_bytes) FROM gallery_images i
            WHERE i.user_id=owner_id AND i.trash_id IS NOT NULL),0) AS needed
        FROM user_storage s JOIN users u ON u.id=s.user_id JOIN storage_policy p ON p.tier=u.membership_tier
        WHERE s.user_id=owner_id AND s.used_bytes>p.limit_bytes
    )
    SELECT id,original_bytes FROM (
        SELECT i.id,i.original_bytes,b.needed,coalesce(sum(i.original_bytes) OVER
          (ORDER BY i.created_at DESC,i.id DESC ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) AS prior
        FROM gallery_images i CROSS JOIN budget b WHERE i.user_id=owner_id
          AND NOT i.protected AND i.trash_id IS NULL AND b.needed>0
    ) ranked WHERE prior<needed
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION gallery_end_episode() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE gallery_images SET pending_since=NULL WHERE user_id=NEW.user_id AND pending_since IS NOT NULL;
    UPDATE user_storage SET gallery_version=gallery_version+1 WHERE user_id=NEW.user_id;
    UPDATE storage_reminders SET cancelled_at=statement_timestamp(),retry_at=NULL
        WHERE episode_id=NEW.id AND email_sent_at IS NULL;
    RETURN NULL;
END $$;
-- +goose StatementEnd
CREATE TRIGGER gallery_episode_closed AFTER UPDATE OF ended_at ON storage_overages
    FOR EACH ROW WHEN (NEW.ended_at IS NOT NULL) EXECUTE FUNCTION gallery_end_episode();

-- +goose StatementBegin
CREATE FUNCTION gallery_review(owner_id uuid, force_review boolean) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    stamp timestamptz := statement_timestamp();
    episode storage_overages%ROWTYPE;
BEGIN
    IF force_review THEN
        INSERT INTO user_storage(user_id,gallery_version) VALUES(owner_id,1)
        ON CONFLICT(user_id) DO UPDATE SET gallery_version=user_storage.gallery_version+1;
    END IF;
    SELECT * INTO episode FROM storage_overages WHERE user_id=owner_id AND ended_at IS NULL
        AND (force_review OR review_at<=stamp) FOR UPDATE;
    IF NOT FOUND THEN RETURN; END IF;
    IF stamp >= episode.started_at+interval '4320 hours' THEN
        WITH plan AS MATERIALIZED (SELECT image FROM gallery_plan(owner_id))
        UPDATE gallery_images i SET pending_since=CASE WHEN pending_since IS NULL THEN stamp END
        WHERE i.user_id=owner_id AND (i.pending_since IS NOT NULL)<>(i.id IN (SELECT image FROM plan));
        IF FOUND AND NOT force_review THEN
            UPDATE user_storage SET gallery_version=gallery_version+1 WHERE user_id=owner_id;
        END IF;
        UPDATE gallery_uploads u SET state='cancelled',updated_at=stamp
        FROM gallery_images i WHERE u.user_id=owner_id AND i.user_id=owner_id AND i.pending_since IS NOT NULL
            AND u.state='pending' AND u.replaces=i.content_id;
    END IF;
    -- Publish an in-product notice. Email delivery is blocked until there is
    -- an authorised provider. Never turn a retry into a delivery receipt.
    UPDATE storage_reminders SET visible_at=coalesce(visible_at,stamp),
        attempts=attempts+1,retry_at=stamp+interval '24 hours',blocked_reason='no_mail_provider'
    WHERE episode_id=episode.id AND due_at<=stamp AND cancelled_at IS NULL AND email_sent_at IS NULL
        AND coalesce(retry_at,due_at)<=stamp;
    UPDATE storage_overages SET review_at=least(stamp+interval '24 hours',
        (SELECT min(coalesce(retry_at,due_at)) FROM storage_reminders
          WHERE episode_id=episode.id AND cancelled_at IS NULL AND email_sent_at IS NULL),
        CASE WHEN episode.started_at+interval '4320 hours'>stamp THEN episode.started_at+interval '4320 hours' END)
    WHERE id=episode.id;
END $$;
-- +goose StatementEnd

-- Membership changes may leave the same overage open but change its candidates.
-- +goose StatementBegin
CREATE FUNCTION gallery_policy_review() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE storage_overages SET review_at=statement_timestamp() WHERE user_id=NEW.id AND ended_at IS NULL;
    RETURN NULL;
END $$;
-- +goose StatementEnd
CREATE TRIGGER gallery_policy_changed AFTER UPDATE OF membership_tier ON users
    FOR EACH ROW WHEN (OLD.membership_tier IS DISTINCT FROM NEW.membership_tier) EXECUTE FUNCTION gallery_policy_review();

-- +goose StatementBegin
CREATE FUNCTION gallery_path(owner_id uuid, folder uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
    WITH RECURSIVE path AS (
        SELECT f.parent_id,coalesce(f.origin,'[]')||jsonb_build_array(jsonb_build_object('id',f.id,'name',f.name)) AS nodes
        FROM gallery_folders f WHERE f.user_id=owner_id AND f.id=folder
        UNION ALL
        SELECT f.parent_id,coalesce(f.origin,'[]')||jsonb_build_array(jsonb_build_object('id',f.id,'name',f.name))||p.nodes
        FROM gallery_folders f JOIN path p ON f.id=p.parent_id WHERE f.user_id=owner_id
    ) SELECT coalesce((SELECT nodes FROM path WHERE parent_id IS NULL),'[]')
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION gallery_unique_name(owner_id uuid, parent uuid, desired text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
    candidate text := desired;
    n integer := 1;
    suffix text;
BEGIN
    WHILE EXISTS(SELECT FROM gallery_folders WHERE user_id=owner_id AND parent_id IS NOT DISTINCT FROM parent
        AND trash_id IS NULL AND casefold(name COLLATE pg_unicode_fast)=casefold(candidate COLLATE pg_unicode_fast)) LOOP
        n:=n+1;
        suffix:=' ('||n||')';
        candidate:=left(desired,64-length(suffix))||suffix;
    END LOOP;
    RETURN candidate;
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION gallery_restore_path(owner_id uuid, nodes jsonb) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
    parent uuid;
    pos integer;
    node jsonb;
    child uuid;
BEGIN
    SELECT f.id,x.n::integer INTO parent,pos FROM jsonb_array_elements(nodes) WITH ORDINALITY x(v,n)
    JOIN gallery_folders f ON f.id=(x.v->>'id')::uuid AND f.user_id=owner_id AND f.trash_id IS NULL
    ORDER BY x.n DESC LIMIT 1;
    FOR node IN SELECT v FROM jsonb_array_elements(nodes) WITH ORDINALITY x(v,n) WHERE n>coalesce(pos,0) ORDER BY n LOOP
        SELECT id INTO child FROM gallery_folders WHERE user_id=owner_id AND trash_id IS NULL
            AND rebuilt_from=(node->>'id')::uuid AND parent_id IS NOT DISTINCT FROM parent ORDER BY id LIMIT 1;
        IF child IS NULL THEN
            INSERT INTO gallery_folders(user_id,parent_id,name,rebuilt_from,sort_order)
            VALUES(owner_id,parent,gallery_unique_name(owner_id,parent,node->>'name'),(node->>'id')::uuid,1024)
            RETURNING id INTO child;
        END IF;
        parent:=child;
    END LOOP;
    RETURN parent;
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION gallery_change(owner_id uuid, env text, req jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
    op text := req->>'action';
    live boolean := op IN ('trash','destroy');
    batch uuid := uuidv7();
    expected uuid := (req->>'trash_id')::uuid;
    folders uuid[] := ARRAY(SELECT jsonb_array_elements_text(req->'folder_ids')::uuid);
    images uuid[] := ARRAY(SELECT jsonb_array_elements_text(req->'image_ids')::uuid);
    branch uuid[];
    item record;
    parent uuid;
    stamp timestamptz := statement_timestamp();
    n bigint;
    amount bigint;
    shields bigint;
    signature bigint;
    result jsonb;
    queued bigint;
BEGIN
    IF op='expire' THEN
        images:=ARRAY(SELECT i.id FROM gallery_images i WHERE i.user_id=owner_id
            AND deleted_at<=stamp-interval '720 hours' ORDER BY deleted_at,id LIMIT 250);
        folders:=ARRAY(SELECT f.id FROM gallery_folders f WHERE f.user_id=owner_id AND deleted_at<=stamp-interval '720 hours'
            AND NOT EXISTS (SELECT FROM gallery_images WHERE user_id=owner_id AND folder_id=f.id)
            AND NOT EXISTS (SELECT FROM gallery_folders WHERE user_id=owner_id AND parent_id=f.id)
            ORDER BY deleted_at,id LIMIT 100);
    ELSIF op='empty' THEN
        folders:=ARRAY(SELECT id FROM gallery_folders WHERE user_id=owner_id AND trash_id IS NOT NULL AND parent_id IS NULL);
    ELSIF op NOT IN ('restore','purge','trash','destroy','unprotect') OR op IS NULL THEN
        RAISE EXCEPTION 'Unsupported action';
    END IF;
    IF (SELECT count(*) FROM gallery_folders f WHERE f.user_id=owner_id AND f.id=ANY(folders)
          AND (f.trash_id IS NULL)=live AND (expected IS NULL OR f.trash_id=expected))<>cardinality(folders)
       OR (SELECT count(*) FROM gallery_images i WHERE i.user_id=owner_id AND i.id=ANY(images)
          AND (i.trash_id IS NULL)=live AND i.pending_since IS NULL
          AND (expected IS NULL OR i.trash_id=expected))<>cardinality(images)
    THEN RETURN '{"error":"gallery_changed"}'; END IF;

    WITH RECURSIVE tree AS (
        SELECT unnest(folders) AS id UNION
        SELECT f.id FROM gallery_folders f JOIN tree t ON t.id=f.parent_id
        WHERE f.user_id=owner_id AND (f.trash_id IS NULL)=live
    ) SELECT ARRAY(SELECT id FROM tree) INTO branch;
    SELECT count(*),coalesce(sum(i.original_bytes),0),count(*) FILTER (WHERE i.protected),
        bit_xor(hashtextextended(concat_ws('/',i.id,i.content_id,i.folder_id,i.updated_at,i.trash_id,i.protected),0))
    INTO n,amount,shields,signature
    FROM gallery_images i WHERE i.user_id=owner_id AND (i.trash_id IS NULL)=live AND i.pending_since IS NULL
        AND (op='empty' OR i.id=ANY(images) OR i.folder_id=ANY(branch));
    signature:=coalesce(signature,0) # coalesce((SELECT bit_xor(hashtextextended(concat_ws('/',id,parent_id,updated_at,trash_id),0))
        FROM gallery_folders WHERE user_id=owner_id AND id=ANY(branch)),0);
    result:=jsonb_build_object('image_count',n,'folders',cardinality(branch),'bytes',amount,'protected',shields,
        'snapshot',concat_ws('/',op,n,cardinality(branch),signature));
    IF (req->>'preview')::boolean THEN RETURN result; END IF;
    IF (op IN ('destroy','purge','empty') OR req ? 'snapshot') AND req->>'snapshot' IS DISTINCT FROM result->>'snapshot'
        THEN RETURN '{"error":"gallery_changed"}'; END IF;

    IF live THEN
        UPDATE gallery_uploads u SET state='cancelled',updated_at=stamp
        WHERE u.user_id=owner_id AND u.state='pending' AND (u.pending_folder_id=ANY(branch)
            OR (u.replaces IS NOT NULL AND (u.image_id=ANY(images) OR EXISTS (
                SELECT FROM gallery_images i WHERE i.user_id=owner_id AND i.id=u.image_id AND i.folder_id=ANY(branch)))));
        -- Pending removal is independent of user trash. Keep such files
        -- accessible at the virtual root even when their old folder is purged.
        UPDATE gallery_images SET folder_id=NULL,updated_at=stamp WHERE user_id=owner_id
            AND pending_since IS NOT NULL AND folder_id=ANY(branch);
    END IF;
    IF op='trash' THEN
        UPDATE gallery_images i SET trash_id=batch,deleted_at=stamp,updated_at=stamp,
            origin=CASE WHEN coalesce(folder_id=ANY(branch),false) THEN NULL ELSE gallery_path(owner_id,folder_id) END,
            folder_id=CASE WHEN folder_id=ANY(branch) THEN folder_id END
        WHERE i.user_id=owner_id AND i.trash_id IS NULL AND i.pending_since IS NULL
            AND (i.id=ANY(images) OR i.folder_id=ANY(branch));
        UPDATE gallery_folders SET trash_id=batch,deleted_at=stamp,updated_at=stamp,
            origin=CASE WHEN coalesce(parent_id=ANY(branch),false) THEN NULL ELSE gallery_path(owner_id,parent_id) END,
            parent_id=CASE WHEN parent_id=ANY(branch) THEN parent_id END
        WHERE user_id=owner_id AND id=ANY(branch);
        RETURN result||jsonb_build_object('trash_id',batch);
    ELSIF op='unprotect' THEN
        UPDATE gallery_images SET protected=false,updated_at=stamp WHERE user_id=owner_id AND trash_id IS NOT NULL
            AND (id=ANY(images) OR folder_id=ANY(branch)) AND protected;
    ELSIF op='restore' THEN
        FOR item IN SELECT f.id,f.name,coalesce(f.origin,gallery_path(owner_id,f.parent_id)) AS nodes
            FROM gallery_folders f WHERE f.user_id=owner_id AND f.id=ANY(branch)
                AND (parent_id IS NULL OR NOT parent_id=ANY(branch)) ORDER BY id LOOP
            parent:=gallery_restore_path(owner_id,item.nodes);
            UPDATE gallery_folders SET name=gallery_unique_name(owner_id,parent,item.name),parent_id=parent,
                origin=NULL,trash_id=NULL,deleted_at=NULL,updated_at=stamp WHERE user_id=owner_id AND id=item.id;
        END LOOP;
        UPDATE gallery_folders SET trash_id=NULL,deleted_at=NULL,updated_at=stamp
            WHERE user_id=owner_id AND id=ANY(branch) AND trash_id IS NOT NULL;
        FOR item IN SELECT i.id,coalesce(i.origin,gallery_path(owner_id,i.folder_id)) AS nodes FROM gallery_images i
            WHERE i.user_id=owner_id AND i.id=ANY(images) AND (folder_id IS NULL OR NOT folder_id=ANY(branch)) LOOP
            UPDATE gallery_images SET folder_id=gallery_restore_path(owner_id,item.nodes),origin=NULL,
                trash_id=NULL,deleted_at=NULL,updated_at=stamp WHERE user_id=owner_id AND id=item.id;
        END LOOP;
        UPDATE gallery_images SET trash_id=NULL,deleted_at=NULL,updated_at=stamp
            WHERE user_id=owner_id AND folder_id=ANY(branch) AND trash_id IS NOT NULL;
        IF (SELECT count(*) FROM gallery_folders WHERE user_id=owner_id AND trash_id IS NULL)>1000 OR EXISTS(
            WITH RECURSIVE levels AS (
                SELECT id,1 AS depth FROM gallery_folders WHERE user_id=owner_id AND parent_id IS NULL AND trash_id IS NULL
                UNION ALL SELECT f.id,l.depth+1 FROM gallery_folders f JOIN levels l ON l.id=f.parent_id
                    WHERE f.user_id=owner_id AND f.trash_id IS NULL
            ) SELECT FROM levels WHERE depth>16
        ) THEN RAISE EXCEPTION 'Restore exceeds folder limits' USING ERRCODE='GF001'; END IF;
    ELSE
        -- One transaction removes references and records the exact immutable
        -- content keys. Reject a missing or foreign provenance row.
        WITH removed AS (
            DELETE FROM gallery_images i WHERE i.user_id=owner_id AND (i.trash_id IS NULL)=live
                AND i.pending_since IS NULL AND (op='empty' OR i.id=ANY(images) OR i.folder_id=ANY(branch))
            RETURNING i.id,i.content_id
        ), retired AS (
            DELETE FROM gallery_uploads u USING removed r WHERE u.user_id=owner_id AND u.image_id=r.id
              AND u.content_id=r.content_id AND u.environment=env AND u.state='confirmed'
            RETURNING u.content_id,u.resources,u.expires_at
        ), jobs AS (
            INSERT INTO gallery_cleanup(content_id,user_id,environment,original_mime,next_attempt)
            SELECT content_id,owner_id,env,resources->'original'->>'mime',expires_at+interval '2 minutes' FROM retired
            RETURNING content_id
        ) SELECT count(*) INTO queued FROM jobs;
        IF queued<>n THEN RAISE EXCEPTION 'Unmatched gallery content'; END IF;
        DELETE FROM gallery_folders WHERE user_id=owner_id AND id=ANY(branch);
        IF amount>0 THEN
            UPDATE user_storage SET used_bytes=used_bytes-amount,updated_at=stamp
                WHERE user_id=owner_id AND used_bytes>=amount;
            IF NOT FOUND THEN RAISE EXCEPTION 'Invalid gallery balance'; END IF;
        END IF;
    END IF;
    RETURN result;
END $$;
-- +goose StatementEnd

-- Keyset page. Only hydrate paths, tags and public metadata for the returned
-- rows. Credentials and object keys never enter the manifest.
-- +goose StatementBegin
CREATE FUNCTION gallery_manifest(owner_id uuid, env text, req jsonb) RETURNS jsonb LANGUAGE sql STABLE AS $$
WITH RECURSIVE args AS (
    SELECT req->>'scope' AS scope, (req->>'parent_id')::uuid AS parent,
        (req->>'after')::uuid AS marker, coalesce((req->>'include_trash')::boolean,false) AS include_trash,
        gallery_fold(coalesce(req->>'search','')) AS term, coalesce((req->>'descending')::boolean,false) AS descending_order
), branch AS (
    SELECT id FROM gallery_folders WHERE user_id=owner_id AND trash_id IS NULL
        AND id IN (SELECT jsonb_array_elements_text(req->'folder_ids')::uuid)
    UNION SELECT f.id FROM gallery_folders f JOIN branch b ON b.id=f.parent_id WHERE f.user_id=owner_id AND f.trash_id IS NULL
), plan AS (
    SELECT image FROM gallery_plan(owner_id) WHERE (req->>'scope')='plan'
), matches AS NOT MATERIALIZED (
    SELECT f.id,true AS folder,0::bigint AS bytes FROM gallery_folders f CROSS JOIN args a
    WHERE f.user_id=owner_id AND CASE a.scope
        WHEN 'trash' THEN f.trash_id IS NOT NULL AND ((a.term='' AND f.parent_id IS NOT DISTINCT FROM a.parent)
            OR (a.term<>'' AND strpos(gallery_fold(f.name),a.term)>0))
        WHEN 'all' THEN f.trash_id IS NULL OR a.include_trash
        WHEN 'selected' THEN f.id IN (SELECT id FROM branch) ELSE false END
    UNION ALL
    SELECT i.id,false,i.original_bytes FROM gallery_images i JOIN gallery_uploads u ON u.user_id=i.user_id
      AND u.content_id=i.content_id AND u.state='confirmed' AND u.environment=env CROSS JOIN args a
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
    SELECT bounded.*,row_number() OVER (ORDER BY CASE WHEN descending_order THEN id END DESC,id) AS pos
    FROM (
        SELECT m.*,a.descending_order FROM matches m CROSS JOIN args a
        WHERE a.marker IS NULL OR CASE WHEN a.descending_order THEN m.id<a.marker ELSE m.id>a.marker END
        ORDER BY CASE WHEN a.descending_order THEN m.id END DESC,m.id LIMIT 101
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
), records AS (
    SELECT p.id,p.pos,CASE WHEN p.folder THEN jsonb_build_object('kind','folder','id',f.id,'name',f.name,
        'path',coalesce(f.origin,gallery_path(owner_id,f.parent_id)),'trash_id',f.trash_id,'deleted_at',f.deleted_at,
        'created_at',f.created_at,'updated_at',f.updated_at,'sort_order',f.sort_order::text,
        'subtree_bytes',totals.size,'protected_files',totals.shields)
    ELSE jsonb_build_object('kind','image','id',i.id,'name',i.original_filename,'path',coalesce(i.origin,gallery_path(owner_id,i.folder_id)),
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
    LEFT JOIN gallery_folders f ON p.folder AND f.id=p.id AND f.user_id=owner_id
)
SELECT jsonb_build_object('revision',coalesce((SELECT gallery_version FROM user_storage WHERE user_id=owner_id),0)::text,'items',coalesce(jsonb_agg(entry ORDER BY pos),'[]'),
    'next',(SELECT id FROM page WHERE (SELECT count(*) FROM page)>100 ORDER BY pos OFFSET 99 LIMIT 1))
    ||CASE WHEN req->>'after' IS NULL THEN (SELECT jsonb_build_object('count',count(*) FILTER (WHERE NOT folder),
        'folders',count(*) FILTER (WHERE folder),'bytes',coalesce(sum(bytes),0)) FROM matches) ELSE '{}'::jsonb END
FROM records
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$ BEGIN RAISE EXCEPTION 'Restore a verified backup. Discarding retained resource state is unsafe.'; END $$;
-- +goose StatementEnd
