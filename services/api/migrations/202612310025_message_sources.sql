-- +goose Up
CREATE TABLE inbox_source_preferences (
    owner uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    source text NOT NULL CHECK (source IN ('support','submission','community')),
    pinned boolean NOT NULL DEFAULT false,
    muted boolean NOT NULL DEFAULT false,
    hidden_through bigint NOT NULL DEFAULT 0 CHECK (hidden_through >= 0),
    PRIMARY KEY (owner,source)
);

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.message_page(person uuid, req jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE channel text:=req->>'source'; focus uuid:=(req->>'message')::uuid;
 direction text:=req->>'direction'; edge bigint:=nullif((req->>'cursor')::bigint,0);
 stamp timestamptz:=(req->>'stamp')::timestamptz; lang text:=req->>'locale';
BEGIN
 IF person IS NULL THEN RAISE EXCEPTION 'support_missing'; END IF;
 IF channel='' THEN
   RETURN (WITH recent AS (
     SELECT i.*,max(number) OVER (PARTITION BY source) newest,count(*) FILTER(WHERE NOT seen) OVER (PARTITION BY source) unread,
       row_number() OVER (PARTITION BY source ORDER BY published_at DESC,number DESC) pos
     FROM message_index(person) i
   )
   SELECT jsonb_build_object('through',(SELECT last_number FROM inbox_clock),
    'focus',(SELECT source FROM recent WHERE id=focus),
    'sources',coalesce(jsonb_agg(jsonb_build_object('source',i.source,'unread',i.unread,
     'muted',coalesce(p.muted,false),'pinned',coalesce(p.pinned,false),
     'hidden',coalesce(p.hidden_through>=i.newest,false),
     'published_at',i.published_at,'topic',e.topic,'texts',(SELECT jsonb_object_agg(k,jsonb_build_object('title',v->'title'))
       FROM jsonb_each(e.texts) t(k,v)),'resolved',e.resolved_at IS NOT NULL)
     ORDER BY coalesce(p.pinned,false) DESC,i.published_at DESC,i.number DESC),'[]'))
   FROM recent i JOIN inbox_events e USING(id)
   LEFT JOIN inbox_source_preferences p ON p.owner=person AND p.source=i.source WHERE i.pos=1);
 END IF;
 -- Seek to an explicit event or the first unread, without loading intervening pages.
 IF direction='' THEN
   IF focus IS NOT NULL OR channel NOT IN ('official','system') THEN
     SELECT i.published_at,i.number INTO stamp,edge FROM message_index(person) i
     WHERE source=channel AND CASE WHEN focus IS NULL THEN NOT i.seen ELSE i.id=focus END
     ORDER BY i.published_at,i.number LIMIT 1;
     IF focus IS NOT NULL AND edge IS NULL THEN RAISE EXCEPTION 'support_missing'; END IF;
   END IF;
   IF edge IS NULL THEN direction:='older'; stamp:='infinity'; edge:=0; END IF;
 END IF;
 RETURN (WITH pool AS MATERIALIZED (
    SELECT * FROM message_index(person) WHERE source=channel
 ), batch AS MATERIALIZED (
   (SELECT * FROM pool WHERE direction<>'newer' AND (published_at,number)<(stamp,edge)
    ORDER BY published_at DESC,number DESC LIMIT CASE WHEN direction='' THEN 8 ELSE 20 END)
   UNION ALL
   (SELECT * FROM pool WHERE direction<>'older' AND ((published_at,number)>(stamp,edge) OR direction='' AND number=edge)
    ORDER BY published_at,number LIMIT CASE WHEN direction='' THEN 12 ELSE 20 END)
 ), items AS (
   SELECT b.number,b.published_at,jsonb_build_object(
     'id',e.id,'number',e.number,'read',b.seen,'published_at',e.published_at,'topic',e.topic,
     'resolved',e.resolved_at IS NOT NULL,'day',e.day_number,'texts',
       CASE WHEN p.live IS NOT NULL AND p.kind<>'notice' THEN
         (SELECT jsonb_object_agg(k,v-'html') FROM jsonb_each(e.texts) a(k,v))
         ELSE e.texts END,
     'slug',CASE WHEN p.live IS NOT NULL AND p.kind<>'notice' THEN p.slug END,'kind',p.kind,
     'ticket',t.id,'title',CASE WHEN t.kind='feedback' THEN t.title END,
     'reply',left(nullif(h.body,CASE h.action
       WHEN 'accept' THEN '投稿已采纳 · Accepted'
       WHEN 'reject' THEN '投稿未采纳 · Declined'
       WHEN 'duplicate' THEN '重复投稿 · Duplicate'
       WHEN 'amend' THEN '关联内容已修正 · Links updated'
       WHEN 'revoke' THEN '贡献已撤销 · Credit revoked' END),240),
     'community',r.id,
     'targets',(SELECT jsonb_agg(community_label(x,lang,true) ORDER BY x.public_id)
       FROM community_targets x JOIN (
          SELECT site,game FROM contribution_links WHERE ticket=s.ticket AND s.outcome='accepted' AND h.action IN ('accept','amend')
          UNION SELECT s.site,s.game WHERE s.site IS NOT NULL OR s.game IS NOT NULL
          UNION SELECT r.site,r.game WHERE r.id IS NOT NULL
       ) l ON x.public_id=coalesce(l.site,l.game) AND (x.kind='site')=(l.site IS NOT NULL))
   ) AS item
   FROM batch b JOIN inbox_events e ON e.id=b.id
   LEFT JOIN publications p ON p.id=e.entry
   LEFT JOIN support_tickets t ON t.id=e.ticket AND t.owner=person
   LEFT JOIN support_history h ON h.id=e.ticket_event AND h.ticket=t.id AND NOT h.internal
   LEFT JOIN submissions s ON s.ticket=t.id
   LEFT JOIN community_reviews r ON r.id=e.community_ref AND r.author=person AND r.status<>'deleted'
 )
 SELECT jsonb_build_object('anchor',CASE WHEN direction='' THEN edge END,
   'older',EXISTS(SELECT FROM pool WHERE (published_at,number)<(SELECT published_at,number FROM batch ORDER BY published_at,number LIMIT 1)),
   'newer',EXISTS(SELECT FROM pool WHERE (published_at,number)>(SELECT published_at,number FROM batch ORDER BY published_at DESC,number DESC LIMIT 1)),
   'items',coalesce(jsonb_agg(item ORDER BY published_at,number),'[]')) FROM items);
END
$function$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.message_page(person uuid, req jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE channel text:=req->>'source'; focus uuid:=(req->>'message')::uuid;
 direction text:=req->>'direction'; edge bigint:=nullif((req->>'cursor')::bigint,0);
 stamp timestamptz:=(req->>'stamp')::timestamptz; lang text:=req->>'locale';
BEGIN
 IF person IS NULL THEN RAISE EXCEPTION 'support_missing'; END IF;
 IF channel='' THEN
   RETURN (WITH recent AS (
     SELECT i.*,count(*) FILTER(WHERE NOT seen) OVER (PARTITION BY source) unread,
       row_number() OVER (PARTITION BY source ORDER BY published_at DESC,number DESC) pos
     FROM message_index(person) i
   )
   SELECT jsonb_build_object('through',(SELECT last_number FROM inbox_clock),
    'focus',(SELECT source FROM recent WHERE id=focus),
    'sources',coalesce(jsonb_agg(jsonb_build_object('source',i.source,'unread',i.unread,
     'published_at',i.published_at,'topic',e.topic,'texts',(SELECT jsonb_object_agg(k,jsonb_build_object('title',v->'title'))
       FROM jsonb_each(e.texts) t(k,v)),'resolved',e.resolved_at IS NOT NULL)
     ORDER BY i.published_at DESC,i.number DESC),'[]'))
   FROM recent i JOIN inbox_events e USING(id) WHERE i.pos=1);
 END IF;
 -- Seek to an explicit event or the first unread, without loading intervening pages.
 IF direction='' THEN
   IF focus IS NOT NULL OR channel NOT IN ('official','system') THEN
     SELECT i.published_at,i.number INTO stamp,edge FROM message_index(person) i
     WHERE source=channel AND CASE WHEN focus IS NULL THEN NOT i.seen ELSE i.id=focus END
     ORDER BY i.published_at,i.number LIMIT 1;
     IF focus IS NOT NULL AND edge IS NULL THEN RAISE EXCEPTION 'support_missing'; END IF;
   END IF;
   IF edge IS NULL THEN direction:='older'; stamp:='infinity'; edge:=0; END IF;
 END IF;
 RETURN (WITH pool AS MATERIALIZED (
    SELECT * FROM message_index(person) WHERE source=channel
 ), batch AS MATERIALIZED (
   (SELECT * FROM pool WHERE direction<>'newer' AND (published_at,number)<(stamp,edge)
    ORDER BY published_at DESC,number DESC LIMIT CASE WHEN direction='' THEN 8 ELSE 20 END)
   UNION ALL
   (SELECT * FROM pool WHERE direction<>'older' AND ((published_at,number)>(stamp,edge) OR direction='' AND number=edge)
    ORDER BY published_at,number LIMIT CASE WHEN direction='' THEN 12 ELSE 20 END)
 ), items AS (
   SELECT b.number,b.published_at,jsonb_build_object(
     'id',e.id,'number',e.number,'read',b.seen,'published_at',e.published_at,'topic',e.topic,
     'resolved',e.resolved_at IS NOT NULL,'day',e.day_number,'texts',
       CASE WHEN p.live IS NOT NULL AND p.kind<>'notice' THEN
         (SELECT jsonb_object_agg(k,v-'html') FROM jsonb_each(e.texts) a(k,v))
         ELSE e.texts END,
     'slug',CASE WHEN p.live IS NOT NULL AND p.kind<>'notice' THEN p.slug END,'kind',p.kind,
     'ticket',t.id,'title',t.title,'reply',left(h.body,240),'community',r.id,
     'accepted',s.outcome='accepted' AND h.action IN ('accept','amend'),
     'targets',(SELECT jsonb_agg(community_label(x,lang,true) ORDER BY x.public_id)
       FROM community_targets x JOIN (
          SELECT site,game FROM contribution_links WHERE ticket=s.ticket AND s.outcome='accepted' AND h.action IN ('accept','amend')
          UNION SELECT s.site,s.game WHERE s.site IS NOT NULL OR s.game IS NOT NULL
          UNION SELECT r.site,r.game WHERE r.id IS NOT NULL
       ) l ON x.public_id=coalesce(l.site,l.game) AND (x.kind='site')=(l.site IS NOT NULL))
   ) AS item
   FROM batch b JOIN inbox_events e ON e.id=b.id
   LEFT JOIN publications p ON p.id=e.entry
   LEFT JOIN support_tickets t ON t.id=e.ticket AND t.owner=person
   LEFT JOIN support_history h ON h.id=e.ticket_event AND h.ticket=t.id AND NOT h.internal
   LEFT JOIN submissions s ON s.ticket=t.id
   LEFT JOIN community_reviews r ON r.id=e.community_ref AND r.author=person AND r.status<>'deleted'
 )
 SELECT jsonb_build_object('anchor',CASE WHEN direction='' THEN edge END,
   'older',EXISTS(SELECT FROM pool WHERE (published_at,number)<(SELECT published_at,number FROM batch ORDER BY published_at,number LIMIT 1)),
   'newer',EXISTS(SELECT FROM pool WHERE (published_at,number)>(SELECT published_at,number FROM batch ORDER BY published_at DESC,number DESC LIMIT 1)),
   'items',coalesce(jsonb_agg(item ORDER BY published_at,number),'[]')) FROM items);
END
$function$;
-- +goose StatementEnd

DROP TABLE inbox_source_preferences;
