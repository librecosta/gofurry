-- name: ChangePublication :one
SELECT publication_change(sqlc.arg(entry)::text,sqlc.arg(actor)::uuid,sqlc.arg(command)::text,sqlc.arg(payload)::jsonb)::bigint AS revision;

-- name: MaintainPublications :exec
SELECT publication_maintenance();

-- name: PublicationAdmin :one
WITH selected AS (
    SELECT p.* FROM publications p
    WHERE (sqlc.arg(entry)::text='' OR p.id=sqlc.arg(entry))
        AND (sqlc.arg(kind)::text='' OR p.kind=sqlc.arg(kind) OR (sqlc.arg(kind)='content' AND p.kind<>'notice'))
        AND (sqlc.arg(state)::text='' OR CASE WHEN p.scheduled_at IS NOT NULL THEN 'scheduled' ELSE p.state END=sqlc.arg(state))
        AND (sqlc.arg(term)::text='' OR strpos(lower(concat_ws(' ',p.draft#>>'{texts,zh,title}',p.draft#>>'{texts,en,title}')),lower(sqlc.arg(term)))>0)
    ORDER BY p.updated_at DESC,p.id LIMIT 21 OFFSET sqlc.arg(skip_rows)
), rows AS (
    SELECT p.id,p.updated_at,jsonb_build_object(
        'id',p.id,'kind',p.kind,'revision',p.revision,'draft_version',p.draft_version,'live_version',p.live_version,
        'created_at',p.created_at,'updated_at',p.updated_at,'published_at',p.published_at,'scheduled_at',p.scheduled_at,
        'state',CASE WHEN p.scheduled_at IS NOT NULL THEN 'scheduled' ELSE p.state END,
        'slug',p.slug,'category',p.draft->'category','zh',p.draft#>>'{texts,zh,title}','en',p.draft#>>'{texts,en,title}',
        'draft',CASE WHEN sqlc.arg(entry)<>'' THEN p.draft END,
        'events',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',e.id,'version',e.version,'sent',e.published_at,
            'expires',e.expires_at,'withdrawn',e.withdrawn_at,'readers',coalesce(a.readers,0)+
            (SELECT count(*) FROM inbox_state s WHERE s.event=e.id AND s.read_at IS NOT NULL)) ORDER BY e.number DESC),'[]')
            FROM (SELECT * FROM inbox_events t WHERE t.entry=p.id AND t.withdrawn_at IS NULL AND
                (t.expires_at IS NULL OR t.expires_at>now()) ORDER BY t.number DESC LIMIT 20) e
            LEFT JOIN inbox_archive_counts a ON a.event=e.id)
    ) AS value FROM selected p ORDER BY p.updated_at DESC,p.id LIMIT 20
)
SELECT jsonb_build_object('items',coalesce(jsonb_agg(value ORDER BY updated_at DESC,id),'[]'),
    'more',(SELECT count(*)>20 FROM selected),'publisher',official_publisher())::jsonb FROM rows;

-- name: PublicContent :one
WITH selected AS (
    SELECT p.*,p.live->'texts' AS texts FROM publications p WHERE p.live IS NOT NULL AND p.kind<>'notice'
      AND CASE WHEN sqlc.arg(index_only)::boolean THEN true WHEN sqlc.arg(slug)::text='' THEN p.kind='announcement'
          ELSE p.slug=sqlc.arg(slug) END
    ORDER BY p.published_at DESC,p.id LIMIT CASE WHEN sqlc.arg(index_only) THEN 50001 ELSE 21 END OFFSET sqlc.arg(skip_rows)
), rows AS (
    SELECT p.id,p.published_at,jsonb_build_object('kind',p.kind,'slug',p.slug,'updated_at',p.published_at,
        'languages',ARRAY(SELECT jsonb_object_keys(p.texts))) ||
        CASE WHEN sqlc.arg(index_only) THEN '{}'::jsonb ELSE
            jsonb_build_object('published_at',p.first_release,'priority',p.live->'priority',
            'category',p.live->'category','tags',p.live->'tags','cover',p.live->'cover_url','alt',p.live->'cover_alt',
            'texts',(SELECT jsonb_object_agg(k,CASE WHEN sqlc.arg(slug)='' THEN v-'doc'-'html' ELSE v-'doc' END)
             FROM jsonb_each(p.texts) AS t(k,v))) END AS value
    FROM selected p ORDER BY p.published_at DESC,p.id LIMIT CASE WHEN sqlc.arg(index_only) THEN 50001 ELSE 20 END
)
SELECT jsonb_build_object('publisher',official_publisher(),'items',coalesce(jsonb_agg(value ORDER BY published_at DESC,id),'[]'),
    'more',(SELECT count(*)>20 FROM selected))::jsonb FROM rows;

-- name: InboxPage :one
WITH visible AS NOT MATERIALIZED (
    SELECT e.*,s.read_at FROM inbox_visible(sqlc.arg(owner)::uuid) e
    LEFT JOIN inbox_state s ON s.owner=sqlc.arg(owner) AND s.event=e.id
), page AS (
    SELECT * FROM visible e
    WHERE (sqlc.narg(detail)::uuid IS NULL OR e.id=sqlc.narg(detail))
        AND CASE sqlc.arg(filter_by)::text WHEN 'unread' THEN read_at IS NULL
            WHEN 'official' THEN topic='announcement'
            WHEN 'system' THEN e.id IN (SELECT m.id FROM message_index(sqlc.arg(owner)) m WHERE m.source='system')
            ELSE true END
        AND (sqlc.arg(before_number)::bigint=0 OR e.number<sqlc.arg(before_number))
    ORDER BY number DESC LIMIT sqlc.arg(page_size)::int+1
), items AS (
    SELECT e.number,jsonb_build_object('id',e.id,'number',e.number,'topic',e.topic,'moderation',coalesce(e.community_key LIKE 'moderation:%',false),'ticket',e.ticket,'community',e.community_ref,'priority',e.priority,'read',e.read_at IS NOT NULL,
        'published_at',e.published_at,'day',e.day_number,'resolved',e.resolved_at IS NOT NULL,
        'texts',CASE WHEN sqlc.narg(detail)::uuid IS NOT NULL THEN e.texts ELSE
            coalesce((SELECT jsonb_object_agg(k,v-'html') FROM jsonb_each(e.texts) AS t(k,v)),'{}') END,
        'slug',CASE WHEN p.live IS NOT NULL AND p.kind<>'notice' THEN p.slug END,'kind',p.kind) AS value
    FROM page e LEFT JOIN publications p ON p.id=e.entry ORDER BY e.number DESC LIMIT sqlc.arg(page_size)
)
SELECT jsonb_build_object('publisher',official_publisher(),'through',(SELECT last_number FROM inbox_clock),
    'unread',EXISTS(SELECT FROM message_index(sqlc.arg(owner)) m
        LEFT JOIN inbox_source_preferences pref ON pref.owner=sqlc.arg(owner) AND pref.source=m.source
        WHERE NOT m.seen AND NOT coalesce(pref.muted,false) AND m.number>coalesce(pref.hidden_through,0)),
    'announcements',NOT EXISTS(SELECT FROM inbox_preferences pref WHERE pref.owner=sqlc.arg(owner) AND announcements IS NULL),
    'updates',NOT EXISTS(SELECT FROM inbox_preferences pref WHERE pref.owner=sqlc.arg(owner) AND updates IS NULL),
    'items',coalesce(jsonb_agg(value ORDER BY number DESC),'[]'),
    'more',(SELECT count(*)>sqlc.arg(page_size) FROM page))::jsonb FROM items;

-- name: ChangeInbox :execrows
INSERT INTO inbox_state(owner,event,read_at,deleted_at)
SELECT sqlc.arg(owner)::uuid,e.id,CASE WHEN NOT sqlc.arg(remove)::boolean THEN now() END,
    CASE WHEN sqlc.arg(remove) THEN now() END FROM inbox_visible(sqlc.arg(owner)) e
WHERE CASE WHEN sqlc.arg(through)::bigint>0 THEN e.number<=least(sqlc.arg(through),(SELECT last_number FROM inbox_clock))
    AND (sqlc.arg(source)::text='' OR e.id IN (SELECT m.id FROM message_index(sqlc.arg(owner)) m WHERE m.source=sqlc.arg(source)))
    AND NOT EXISTS(SELECT FROM inbox_state s WHERE s.owner=sqlc.arg(owner) AND s.event=e.id)
    ELSE e.id=ANY(sqlc.arg(ids)::uuid[]) END
ON CONFLICT(owner,event) DO UPDATE SET read_at=coalesce(inbox_state.read_at,excluded.read_at),
  deleted_at=coalesce(inbox_state.deleted_at,excluded.deleted_at);

-- name: SetMessageSource :execrows
-- Keep each setting independent, including concurrent updates from another device.
INSERT INTO inbox_source_preferences(owner,source,pinned,muted,hidden_through)
SELECT sqlc.arg(owner)::uuid,sqlc.arg(source)::text,sqlc.arg(command)::text='pin',
    sqlc.arg(command)='mute',sqlc.arg(through)::bigint
WHERE EXISTS (SELECT FROM message_index(sqlc.arg(owner)) m WHERE m.source=sqlc.arg(source))
    AND sqlc.arg(through)<=(SELECT last_number FROM inbox_clock)
ON CONFLICT(owner,source) DO UPDATE SET
    pinned=CASE WHEN sqlc.arg(command) IN ('pin','unpin') THEN excluded.pinned ELSE inbox_source_preferences.pinned END,
    muted=CASE WHEN sqlc.arg(command) IN ('mute','unmute') THEN excluded.muted ELSE inbox_source_preferences.muted END,
    hidden_through=greatest(inbox_source_preferences.hidden_through,excluded.hidden_through);

-- name: SetInboxPreferences :exec
INSERT INTO inbox_preferences(owner,announcements,updates)
VALUES(sqlc.arg(owner)::uuid,
    CASE WHEN sqlc.arg(field)::text='announcements' AND NOT sqlc.arg(enabled)::boolean THEN NULL ELSE 0 END,
    CASE WHEN sqlc.arg(field)::text='updates' AND NOT sqlc.arg(enabled)::boolean THEN NULL ELSE 0 END)
ON CONFLICT(owner) DO UPDATE SET
    announcements=CASE WHEN sqlc.arg(field)::text='announcements' THEN CASE WHEN sqlc.arg(enabled)::boolean THEN coalesce(inbox_preferences.announcements,(SELECT last_number FROM inbox_clock)) END ELSE inbox_preferences.announcements END,
    updates=CASE WHEN sqlc.arg(field)::text='updates' THEN CASE WHEN sqlc.arg(enabled)::boolean THEN coalesce(inbox_preferences.updates,(SELECT last_number FROM inbox_clock)) END ELSE inbox_preferences.updates END;

-- name: DeliveryAdmin :one
WITH entries AS (
    SELECT e.id,e.number,p.id AS entry,p.revision,p.kind,e.version,e.published_at,e.expires_at,e.withdrawn_at,e.priority,
        coalesce(e.texts#>>'{zh,title}',e.texts#>>'{en,title}',p.draft#>>'{texts,zh,title}',p.draft#>>'{texts,en,title}') AS title,
        CASE WHEN e.owner IS NOT NULL THEN 'uid:'||u.uid WHEN e.tier IS NOT NULL THEN 'tier:'||e.tier ELSE 'all' END AS audience,
        coalesce(a.readers,0)+(SELECT count(*) FROM inbox_state s WHERE s.event=e.id AND s.read_at IS NOT NULL) AS readers
    FROM inbox_events e JOIN publications p ON p.id=e.entry LEFT JOIN users u ON u.id=e.owner
    LEFT JOIN inbox_archive_counts a ON a.event=e.id ORDER BY e.number DESC LIMIT 21 OFFSET sqlc.arg(skip_rows)
)
SELECT jsonb_build_object('items',coalesce(jsonb_agg(to_jsonb(r) ORDER BY number DESC),'[]'),
    'more',(SELECT count(*)>20 FROM entries))::jsonb FROM (SELECT * FROM entries ORDER BY number DESC LIMIT 20) r;
