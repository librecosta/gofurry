-- +goose Up
-- Evidence is an identity, never a copy or a retention lock on gallery data.
CREATE TABLE share_reports (
 ticket text PRIMARY KEY REFERENCES support_tickets, owner uuid NOT NULL, link uuid NOT NULL,
 version bigint NOT NULL, phase text NOT NULL, item uuid, image uuid, content uuid, digest text,
 declared boolean NOT NULL, rated boolean, case_key text NOT NULL
);
CREATE TABLE report_access (
 id uuid PRIMARY KEY DEFAULT uuidv7(),ticket text NOT NULL REFERENCES support_tickets, actor uuid NOT NULL, content uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX share_cases ON share_reports(case_key);
CREATE INDEX report_link ON share_reports(owner,link);
CREATE TABLE share_decisions (
 id uuid PRIMARY KEY DEFAULT uuidv7(), ticket text NOT NULL REFERENCES support_tickets,
 report text NOT NULL REFERENCES share_reports, actor uuid NOT NULL, owner uuid NOT NULL,
 scope text NOT NULL CHECK(scope IN ('share','content','freeze','suspend','rating','restore')),
 link uuid NOT NULL, content uuid, digest text, adult boolean, previous boolean,
 reason text NOT NULL, explanation text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 until_at timestamptz, ended_at timestamptz, restores uuid UNIQUE REFERENCES share_decisions,
 notified_at timestamptz, expiry_notified_at timestamptz,
 CHECK((scope='rating')=(adult IS NOT NULL)), CHECK((scope='restore')=(restores IS NOT NULL)),
 CHECK(scope NOT IN ('content','rating') OR (content IS NOT NULL AND digest IS NOT NULL))
);
CREATE INDEX decision_link ON share_decisions(owner,link) WHERE ended_at IS NULL;
CREATE INDEX decision_bytes ON share_decisions(owner,digest) WHERE ended_at IS NULL;
CREATE INDEX decision_report ON share_decisions(report);
CREATE INDEX decision_notice ON share_decisions(created_at) WHERE notified_at IS NULL;
CREATE INDEX decision_expiry ON share_decisions(until_at) WHERE expiry_notified_at IS NULL AND ended_at IS NULL;
CREATE UNIQUE INDEX appeal_once ON support_tickets(object_id) WHERE kind='appeal';
CREATE INDEX share_pinned ON share_items(pinned,link) WHERE present;
ALTER TABLE share_imports ADD COLUMN adult boolean NOT NULL DEFAULT false;
CREATE VIEW share_current AS SELECT * FROM share_decisions
 WHERE scope<>'restore' AND ended_at IS NULL AND (until_at IS NULL OR until_at>statement_timestamp());

-- +goose StatementBegin
CREATE FUNCTION share_locked(uid uuid,k uuid,expanding boolean) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT FROM share_current d WHERE d.owner=uid AND
   (d.scope='suspend' OR (expanding AND d.scope='freeze') OR (d.scope='share' AND d.link=k)))
$$;
-- +goose StatementEnd

-- Platform ratings override the image declaration, never the link's own stricter choice.
-- +goose StatementBegin
CREATE FUNCTION share_members(k uuid) RETURNS TABLE(pic uuid,adult boolean,hidden boolean) LANGUAGE sql STABLE AS $$
 SELECT i.id,coalesce(a.adult,g.nsfw,false), EXISTS(
  SELECT FROM share_current b WHERE b.owner=i.user_id AND b.scope='content' AND b.digest=i.original_sha256)
 FROM share_items m JOIN gallery_images i ON i.id=m.image AND i.content_id=m.pinned
 LEFT JOIN gallery_ratings g ON g.content=i.content_id
 LEFT JOIN share_current a ON a.owner=i.user_id AND a.scope='rating' AND a.digest=i.original_sha256
 WHERE m.link=k AND m.present AND NOT m.blocked AND i.trash_id IS NULL AND i.pending_since IS NULL
$$;
-- +goose StatementEnd

-- Owner projection deliberately excludes the reporter, operator, digest and internal reason.
-- +goose StatementBegin
CREATE FUNCTION share_notices(uid uuid,k uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',d.id,'scope',d.scope,'reason',d.explanation,
  'created',d.created_at,'until',d.until_at,'adult',d.adult,'appeal',t.id) ORDER BY d.created_at DESC),'[]')
 FROM share_current d LEFT JOIN support_tickets t ON t.kind='appeal' AND t.owner=uid AND t.object_id=d.id::text
 WHERE d.owner=uid AND (k IS NULL AND d.scope IN ('suspend','freeze') OR d.scope='share' AND d.link=k OR
  d.scope IN ('rating','content') AND EXISTS(SELECT FROM share_items m JOIN gallery_images i ON i.id=m.image
    WHERE m.link=k AND m.present AND i.original_sha256=d.digest AND i.content_id=m.pinned))
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION share_sync(s gallery_shares,cap int,initial boolean) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE occupied int; n int;
BEGIN
 IF NOT initial AND NOT s.sync THEN RETURN false; END IF;
 IF NOT initial THEN
   IF share_locked(s.owner,s.id,true) THEN cap:=0; END IF;
   WITH wanted AS MATERIALIZED (SELECT * FROM share_scope(s)),
   delta AS (SELECT a.image,w.pos,w.dirs FROM share_items a LEFT JOIN wanted w ON w.pic=a.image WHERE a.link=s.id AND a.present)
   UPDATE share_items x SET present=d.pos IS NOT NULL,rank=coalesce(d.pos,x.rank),path=coalesce(d.dirs,x.path)
     FROM delta d WHERE x.link=s.id AND x.image=d.image AND (d.pos IS NULL OR x.rank<>d.pos OR x.path<>d.dirs);
 END IF;
 SELECT count(*) INTO occupied FROM share_items WHERE link=s.id AND present;
 WITH fresh AS MATERIALIZED (
 SELECT w.pic,w.pos,w.dirs,i.content_id,coalesce(a.adult,r.nsfw) AS nsfw FROM share_scope(s) w JOIN gallery_images i ON i.id=w.pic
 LEFT JOIN gallery_ratings r ON r.content=i.content_id
 LEFT JOIN share_current a ON a.owner=s.owner AND a.scope='rating' AND a.digest=i.original_sha256
 WHERE NOT EXISTS(SELECT FROM share_items m WHERE m.link=s.id AND m.image=w.pic AND m.present)
 ORDER BY w.pos,w.pic LIMIT greatest(0,cap-occupied)+1),
 added AS (
 INSERT INTO share_items(owner,link,image,pinned,rank,path,blocked)
 SELECT s.owner,s.id,pic,content_id,pos,dirs,NOT initial AND nsfw IS NULL FROM fresh ORDER BY pos,pic LIMIT greatest(0,cap-occupied)
 ON CONFLICT(link,image) DO UPDATE SET present=true,rank=excluded.rank,path=excluded.path)
 SELECT count(*) INTO n FROM fresh;
 RETURN n>greatest(0,cap-occupied);
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION share_command(uid uuid,r jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE op text:=r->>'action'; s gallery_shares; cap storage_policy; used int; overflow boolean:=false; initial boolean:=op='create';
 opts jsonb:=r->'options'; stamp timestamptz:=clock_timestamp(); cnt int; target_id uuid:=(r->>'target')::uuid; result jsonb;
BEGIN
 SELECT p.* INTO STRICT cap FROM users u JOIN storage_policy p ON p.tier=u.membership_tier WHERE u.id=share_command.uid;
 SELECT count(*) INTO used FROM gallery_shares WHERE owner=uid AND phase IN ('active','paused') AND (expires IS NULL OR expires>stamp);
 IF op='list' THEN
   WITH page AS (
    SELECT a.*,(CASE WHEN a.phase IN ('active','paused') AND a.expires<=stamp THEN 'expired' ELSE a.phase END) AS status
    FROM gallery_shares a WHERE a.owner=uid AND position(lower(coalesce(r->>'q','')) in lower(a.title))>0
     AND (target_id IS NULL OR a.target=target_id OR EXISTS(SELECT FROM share_items m WHERE m.link=a.id AND m.image=target_id AND m.present))
     AND (coalesce(r->>'filter','')='' OR (r->>'filter'='restricted' AND (share_locked(uid,a.id,false) OR EXISTS(SELECT FROM share_members(a.id) v WHERE v.hidden))) OR r->>'filter'=CASE WHEN a.phase IN ('active','paused') AND a.expires<=stamp THEN 'expired' ELSE a.phase END)
    ORDER BY a.created_at DESC,a.id LIMIT 31 OFFSET coalesce((r->>'page')::int,0)*30)
   SELECT jsonb_agg((to_jsonb(d)-'password_hash'-'owner')||jsonb_build_object('notices',share_notices(uid,d.id),'limited',c.limited,'effective',d.nsfw OR c.adult,'locked',d.password_hash IS NOT NULL,'total',c.total,'blocked',c.blocked,'cover',c.cover) ORDER BY d.created_at DESC,d.id)
   INTO result FROM page d CROSS JOIN LATERAL (
     SELECT count(*) AS total,count(*) FILTER(WHERE m.blocked) AS blocked,
      coalesce(bool_or(v.adult AND NOT v.hidden),false) AS adult,count(*) FILTER(WHERE v.hidden) AS limited,
      (array_agg(m.image ORDER BY m.rank) FILTER(WHERE NOT v.hidden))[1] AS cover
     FROM share_items m LEFT JOIN share_members(d.id) v ON v.pic=m.image WHERE m.link=d.id AND m.present) c;
   RETURN jsonb_build_object('notices',share_notices(uid,NULL),'links',coalesce(result,'[]'),'used',used,'limit',cap.links,'max',cap.items);
 END IF;
 IF op IN ('create','edit','rotate','confirm','resume') AND share_locked(uid,(r->>'id')::uuid,true)
  THEN RAISE EXCEPTION 'share_restricted'; END IF;
 IF initial THEN
  IF used>=cap.links THEN RAISE EXCEPTION 'link_limit'; END IF;
  IF r->>'kind'='album' AND NOT EXISTS(SELECT FROM gallery_albums WHERE id=target_id AND owner=uid)
    OR r->>'kind'='folder' AND NOT EXISTS(SELECT FROM gallery_folders WHERE id=target_id AND user_id=uid AND trash_id IS NULL)
    THEN RAISE EXCEPTION 'gallery_changed'; END IF;
  INSERT INTO gallery_shares(owner,slug,kind,target,sync,title,description,nsfw,download,strip,allow_save,bulk,identity_visible,names,credits,paths)
   VALUES(uid,r->>'slug',r->>'kind',target_id,r->>'kind' IN ('folder','album') AND coalesce((r->>'sync')::boolean,false),
   '','',false,'view',true,false,false,false,false,false,false) RETURNING * INTO s;
  IF s.kind IN ('folder','album') THEN
    IF share_sync(s,cap.items,true) THEN RAISE EXCEPTION 'item_limit'; END IF;
  ELSE
    INSERT INTO share_items(owner,link,image,pinned,rank)
    SELECT uid,s.id,i.id,i.content_id,min(n) FROM jsonb_array_elements_text(r->'images') WITH ORDINALITY x(pic,n)
    JOIN gallery_images i ON i.id=pic::uuid AND i.user_id=uid AND i.trash_id IS NULL AND i.pending_since IS NULL GROUP BY i.id;
    GET DIAGNOSTICS cnt=ROW_COUNT;
    IF cnt<>(SELECT count(DISTINCT v::uuid) FROM jsonb_array_elements_text(r->'images') v)
      OR (s.kind='image' AND cnt<>1) THEN RAISE EXCEPTION 'gallery_changed'; END IF;
  END IF;
 ELSE
  SELECT * INTO s FROM gallery_shares WHERE owner=uid AND id=(r->>'id')::uuid FOR UPDATE;
  IF NOT FOUND OR s.version IS DISTINCT FROM (r->>'version')::bigint THEN RAISE EXCEPTION 'gallery_changed'; END IF;
  IF op='items' THEN
   IF s.phase='active' AND (s.expires IS NULL OR s.expires>stamp) THEN overflow:=share_sync(s,CASE WHEN used>cap.links THEN 0 ELSE cap.items END,false); END IF;
   SELECT jsonb_agg(d) INTO result FROM (
    SELECT m.image,i.original_filename AS name,m.blocked,m.alias,i.content_id FROM share_items m JOIN gallery_images i ON m.image=i.id
    WHERE m.link=s.id AND m.present AND i.trash_id IS NULL AND i.pending_since IS NULL ORDER BY m.rank,m.image LIMIT 2000) d;
   RETURN jsonb_build_object('items',coalesce(result,'[]'),'overflow',overflow);
  END IF;
  IF s.phase IN ('restricted','revoked') THEN RAISE EXCEPTION 'gallery_changed'; END IF;
 END IF;
 SELECT count(*) INTO cnt FROM share_items WHERE link=s.id AND present;
 IF initial AND EXISTS(SELECT FROM share_members(s.id) WHERE hidden) THEN RAISE EXCEPTION 'share_restricted'; END IF;
 IF initial AND cnt=0 THEN RAISE EXCEPTION 'share_empty'; END IF;
 IF op IN ('resume','confirm','rotate','edit','create') THEN
    IF cnt>cap.items THEN RAISE EXCEPTION 'item_limit'; END IF;
    IF NOT initial AND used+(CASE WHEN s.expires<=stamp THEN 1 ELSE 0 END)>cap.links THEN RAISE EXCEPTION 'link_limit'; END IF;
 END IF;
 IF op IN ('edit','create') THEN
   s.title:=trim(opts->>'title');s.description:=opts->>'description';s.download:=opts->>'download';
   s.nsfw:=s.nsfw OR (opts->>'nsfw')::boolean;
   s.expires:=(opts->>'expires')::timestamptz;
   IF s.expires<=stamp THEN RAISE EXCEPTION 'share_expiry'; END IF;
   s.strip:=(opts->>'strip')::boolean;s.allow_save:=(opts->>'allow_save')::boolean;s.bulk:=(opts->>'bulk')::boolean;
   s.identity_visible:=(opts->>'identity_visible')::boolean;s.names:=(opts->>'names')::boolean;s.credits:=(opts->>'credits')::boolean;s.paths:=(opts->>'paths')::boolean;
   IF r ? 'hash' THEN s.password_hash:=nullif(r->>'hash',''); END IF;
 ELSIF op='pause' THEN s.phase:='paused';
 ELSIF op='resume' AND (s.expires IS NULL OR s.expires>stamp) THEN s.phase:='active';
 ELSIF op='revoke' THEN s.phase:='revoked';s.password_hash:=NULL;
 ELSIF op='rotate' THEN s.slug:=r->>'slug';
 ELSIF op='confirm' THEN
   UPDATE share_items m SET pinned=i.content_id,blocked=false,alias=gen_random_uuid()
   FROM gallery_images i WHERE m.link=s.id AND m.image=i.id AND m.present AND m.blocked
   AND m.alias=(r->>'item')::uuid AND i.content_id=(r->>'content')::uuid AND i.trash_id IS NULL AND i.pending_since IS NULL;
   IF NOT FOUND THEN RAISE EXCEPTION 'gallery_changed'; END IF;
   IF EXISTS(SELECT FROM share_members(s.id) WHERE hidden AND pic IN
     (SELECT id FROM gallery_images WHERE content_id=(r->>'content')::uuid)) THEN RAISE EXCEPTION 'share_restricted'; END IF;
 ELSE RAISE EXCEPTION 'gallery_changed'; END IF;
 IF op IN ('create','edit','confirm') THEN
   IF s.download='original' AND s.strip AND EXISTS(SELECT FROM share_items m JOIN gallery_images i ON i.id=m.image
     WHERE m.link=s.id AND m.present AND NOT m.blocked AND (i.original_bytes>16777216 OR i.resources->'original'->>'mime' NOT IN ('image/jpeg','image/png','image/webp','image/gif')))
     THEN RAISE EXCEPTION 'privacy_unsupported'; END IF;
   INSERT INTO gallery_ratings(content,nsfw) SELECT pinned,CASE WHEN op='confirm' THEN (r->>'adult')::boolean ELSE s.nsfw END
    FROM share_items WHERE link=s.id AND present AND NOT blocked AND (op='confirm' OR s.kind='image' OR (op='create' AND NOT s.nsfw))
    AND (op<>'confirm' OR pinned=(r->>'content')::uuid)
   ON CONFLICT(content) DO UPDATE SET nsfw=true WHERE excluded.nsfw AND NOT gallery_ratings.nsfw;
 END IF;
 UPDATE gallery_shares SET title=s.title,description=s.description,phase=s.phase,slug=s.slug,version=s.version+1,updated_at=stamp,
   nsfw=s.nsfw,expires=s.expires,download=s.download,strip=s.strip,allow_save=s.allow_save,bulk=s.bulk,identity_visible=s.identity_visible,
   names=s.names,credits=s.credits,paths=s.paths,password_hash=s.password_hash WHERE id=s.id RETURNING * INTO s;
 RETURN jsonb_build_object('id',s.id,'slug',s.slug,'version',s.version,'expires',s.expires);
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION share_visit(code text,expected bigint,adult boolean,op text,idx int,asset uuid,env text)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE s gallery_shares; cap storage_policy; overflow boolean; rows_json jsonb; total int; label text; hero uuid;
BEGIN
 SELECT * INTO s FROM gallery_shares WHERE slug=code AND version=expected FOR UPDATE;
 IF NOT FOUND OR s.phase<>'active' OR share_locked(s.owner,s.id,false) OR s.expires<=clock_timestamp() OR NOT EXISTS(
    SELECT FROM account_lifecycle WHERE id=s.owner AND state='active' AND close_at IS NULL) THEN RETURN NULL; END IF;
 IF s.sync THEN
   SELECT p.* INTO cap FROM users u JOIN storage_policy p ON p.tier=u.membership_tier WHERE u.id=s.owner;
   overflow:=share_sync(s,CASE WHEN (SELECT count(*) FROM gallery_shares WHERE owner=s.owner AND phase IN ('active','paused')
    AND (expires IS NULL OR expires>now()))>cap.links THEN 0 ELSE cap.items END,false);
 END IF;
 IF NOT adult AND (s.nsfw OR EXISTS(SELECT FROM share_members(s.id) x WHERE x.adult AND NOT hidden)) THEN
   RETURN '{"gate":"adult"}';
 END IF;
 IF op='save' AND NOT s.allow_save OR op IN ('save','download') AND s.download='view' THEN RETURN NULL; END IF;
 IF s.identity_visible THEN SELECT display_name INTO label FROM users WHERE id=s.owner; END IF;
 IF s.kind='album' THEN SELECT cover INTO hero FROM gallery_albums WHERE id=s.target AND owner=s.owner; END IF;
 WITH visible AS NOT MATERIALIZED (
 SELECT m.alias,m.path,m.rank,i.id,i.content_id,i.resources,i.original_filename,i.author_name,i.source_url
 FROM share_items m JOIN gallery_images i ON i.id=m.image AND i.user_id=s.owner AND i.content_id=m.pinned
 JOIN gallery_uploads u ON u.content_id=i.content_id AND u.environment=env AND u.state='confirmed'
 JOIN share_members(s.id) v ON v.pic=m.image AND NOT v.hidden
 WHERE m.link=s.id AND m.present AND NOT m.blocked AND i.trash_id IS NULL AND i.pending_since IS NULL),
 page AS (SELECT * FROM visible WHERE asset IS NULL OR alias=asset
 ORDER BY (id IS NOT DISTINCT FROM hero) DESC,rank,id LIMIT 36 OFFSET idx*36)
 SELECT (SELECT count(*) FROM visible),jsonb_agg(jsonb_build_object(
 'id',alias,'path',CASE WHEN s.paths THEN path END,'name',CASE WHEN s.names THEN original_filename END,
 'author',CASE WHEN s.credits THEN author_name END,'source',CASE WHEN s.credits THEN source_url END,
 'pinned',content_id,'resources',resources) ORDER BY (id IS NOT DISTINCT FROM hero) DESC,rank,id)
 INTO total,rows_json FROM page;
 IF total=0 AND EXISTS(SELECT FROM share_members(s.id) WHERE hidden) THEN RETURN '{"gate":"restricted"}'; END IF;
 IF op='visit' THEN UPDATE gallery_shares SET visits=visits+1,last_visit=now() WHERE id=s.id;
 ELSIF op='download' AND rows_json IS NOT NULL THEN UPDATE gallery_shares SET downloads=downloads+1 WHERE id=s.id;
 END IF;
 RETURN jsonb_build_object('title',s.title,'description',s.description,'kind',s.kind,'download',s.download,'strip',s.strip,'bulk',s.bulk,
  'save',s.allow_save,'identity',label,'items',coalesce(rows_json,'[]'),'total',total,'expires',s.expires);
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION share_import_valid(k uuid,v bigint,a uuid,p uuid,confirmed boolean) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE s gallery_shares;
BEGIN
 SELECT * INTO s FROM gallery_shares WHERE id=k AND version=v AND phase='active' AND allow_save FOR UPDATE;
 IF NOT FOUND OR s.expires<=clock_timestamp() OR NOT EXISTS(SELECT FROM account_lifecycle WHERE id=s.owner AND state='active' AND close_at IS NULL) THEN RETURN false; END IF;
 IF s.sync THEN
  PERFORM share_sync(s,CASE WHEN (SELECT count(*) FROM gallery_shares WHERE owner=s.owner AND phase IN ('active','paused')
   AND (expires IS NULL OR expires>now()))>policy.links THEN 0 ELSE policy.items END,false)
  FROM users u JOIN storage_policy policy ON policy.tier=u.membership_tier WHERE u.id=s.owner;
 END IF;
 IF share_locked(s.owner,k,false) OR (NOT confirmed AND (s.nsfw OR EXISTS(
    SELECT FROM share_members(k) WHERE adult AND NOT hidden))) THEN RETURN false; END IF;
 RETURN EXISTS(SELECT FROM share_items m JOIN gallery_images i ON i.id=m.image AND i.content_id=p
   WHERE EXISTS(SELECT FROM share_members(k) WHERE pic=i.id AND NOT hidden) AND m.link=k AND m.alias=a AND m.pinned=p AND NOT m.blocked AND m.present AND i.trash_id IS NULL AND i.pending_since IS NULL
     AND (NOT s.sync OR EXISTS(SELECT FROM share_scope(s) WHERE pic=i.id))
   FOR SHARE OF i,m);
END $$;
-- +goose StatementEnd

DROP FUNCTION share_import_valid(uuid,bigint,uuid,uuid);

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION support_submit(account_id uuid,guest_key text,person text,ip_key text,new_id text,req jsonb)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE purpose text:=coalesce(nullif(req->>'kind',''),'feedback'); urgent boolean:=req->>'category' IN ('child_safety','intimate','danger');
 link_row gallery_shares; target share_reports; decision share_decisions; related_id text; previous_ticket support_tickets;
 day_start timestamptz:=date_trunc('day',now(),'UTC');
 t support_tickets%ROWTYPE; seen support_requests%ROWTYPE; prev text;
 stamp timestamptz:=clock_timestamp(); cmd text:=req->>'action'; txt text:=nullif(req->>'body','');
 subject text:=req->>'title'; cat text:=req->>'category'; item_id uuid; att uuid[];
 token_id uuid:=(req->>'token')::uuid; fingerprint bytea:=sha256(convert_to(req::text,'UTF8'));
 principal_id text:=coalesce(account_id::text,guest_key); object_kind text; object_key text;
BEGIN
 IF principal_id IS NULL OR cmd NOT IN ('create','reply','close','cancel','reopen') OR token_id IS NULL THEN RAISE EXCEPTION 'support_invalid'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('support-request:'||principal_id,0));
 SELECT * INTO seen FROM support_requests WHERE principal=principal_id AND token=token_id;
 IF FOUND THEN
   IF fingerprint<>seen.intent THEN RAISE EXCEPTION 'support_conflict'; END IF;
   RETURN (SELECT jsonb_build_object('id',id,'number',number) FROM support_tickets WHERE id=seen.ticket);
 END IF;
 IF cmd<>'create' THEN
   SELECT kind INTO purpose FROM support_tickets WHERE id=req->>'id' AND (owner=account_id OR guest=guest_key);
 END IF;
 IF purpose='feedback' AND cmd IN ('create','reopen','reply') THEN PERFORM support_admit(person,ip_key,account_id,cmd,0); END IF;
 IF cmd IN ('create','reply') AND (txt IS NULL OR length(txt)>5000) THEN RAISE EXCEPTION 'support_invalid'; END IF;
 IF cmd='create' THEN
   IF purpose IN ('report','appeal') THEN
     PERFORM pg_advisory_xact_lock(hashtextextended('ticket-ip:'||ip_key,0));
     PERFORM pg_advisory_xact_lock(hashtextextended('ticket-user:'||person,0));
     IF purpose='report' THEN
       IF cat IS NULL OR cat NOT IN ('child_safety','intimate','danger','rights','rating','spam','other') THEN RAISE EXCEPTION 'support_invalid'; END IF;
       SELECT * INTO link_row FROM gallery_shares WHERE id=(req->>'link')::uuid AND version=(req->>'version')::bigint FOR UPDATE;
       IF NOT FOUND OR link_row.phase<>'active' OR link_row.expires<=now() OR NOT EXISTS(SELECT FROM account_lifecycle
        WHERE id=link_row.owner AND state='active' AND close_at IS NULL) THEN RAISE EXCEPTION 'support_missing'; END IF;
       target.owner:=link_row.owner;target.link:=link_row.id;target.version:=link_row.version;
       target.phase:=CASE WHEN share_locked(target.owner,target.link,false) THEN 'restricted' ELSE link_row.phase END;target.declared:=link_row.nsfw;target.ticket:=new_id;
       target.item:=(req->>'item')::uuid;
       IF target.item IS NOT NULL THEN
         SELECT i.id,i.content_id,i.original_sha256,v.adult INTO target.image,target.content,target.digest,target.rated
          FROM share_items m JOIN gallery_images i ON i.id=m.image JOIN share_members(link_row.id) v ON v.pic=i.id AND NOT v.hidden
          WHERE m.link=link_row.id AND m.alias=target.item AND m.pinned=(req->>'pinned')::uuid AND
            (NOT link_row.sync OR EXISTS(SELECT FROM share_scope(link_row) WHERE pic=m.image));
         IF NOT FOUND OR share_locked(target.owner,target.link,false) OR NOT EXISTS(
           SELECT FROM account_lifecycle WHERE id=target.owner AND state='active' AND close_at IS NULL) OR
           (NOT coalesce((req->>'adult')::boolean,false) AND (link_row.nsfw OR EXISTS(SELECT FROM share_members(target.link) WHERE adult AND NOT hidden)))
           THEN RAISE EXCEPTION 'support_missing'; END IF;
       END IF;
       object_kind:=CASE WHEN target.item IS NULL THEN 'share' ELSE 'image' END;
       object_key:=coalesce(target.image,target.link)::text;
       target.case_key:=coalesce(target.content::text,target.link::text||':'||target.version)||':'||cat;
       PERFORM pg_advisory_xact_lock(hashtextextended(target.case_key,0));
       SELECT a.* INTO previous_ticket FROM share_reports b JOIN support_tickets a ON a.id=b.ticket
        WHERE b.case_key=target.case_key AND a.principal=person AND a.created_at>stamp-interval '24 hours' LIMIT 1;
       SELECT a.id INTO related_id FROM share_reports b JOIN support_tickets a ON a.id=b.ticket
        WHERE b.case_key=target.case_key AND a.status IN ('open','in_progress','waiting') ORDER BY a.number LIMIT 1;
     ELSE
       SELECT * INTO decision FROM share_decisions WHERE id=(req->>'decision')::uuid AND owner=account_id AND scope<>'restore' FOR UPDATE;
       IF NOT FOUND THEN RAISE EXCEPTION 'support_missing'; END IF;
       SELECT * INTO previous_ticket FROM support_tickets WHERE kind='appeal' AND object_id=decision.id::text AND owner=account_id;
       IF NOT FOUND AND (decision.ended_at IS NOT NULL OR decision.until_at<=now()) THEN RAISE EXCEPTION 'support_conflict'; END IF;
       object_kind:='decision';object_key:=decision.id::text;cat:='appeal';urgent:=false;
     END IF;
     IF previous_ticket.id IS NOT NULL THEN
       IF previous_ticket.guest IS DISTINCT FROM guest_key THEN RAISE EXCEPTION 'support_duplicate'; END IF;
       RETURN jsonb_build_object('id',previous_ticket.id,'number',previous_ticket.number,'existing',true);
     END IF;
     IF EXISTS(SELECT FROM support_tickets WHERE guest=guest_key) THEN RAISE EXCEPTION 'support_conflict'; END IF;
     IF (SELECT count(*) FROM support_tickets WHERE network=ip_key AND created_at>=day_start AND (account_id IS NOT NULL OR guest IS NOT NULL))
       >=(CASE WHEN account_id IS NULL THEN 12 ELSE 100 END)+(CASE WHEN urgent THEN 2 ELSE 0 END) THEN RAISE EXCEPTION 'support_rate'; END IF;
     IF (SELECT count(*) FROM support_tickets WHERE principal=person AND created_at>=day_start AND kind=purpose
        AND (category IN ('child_safety','intimate','danger'))=urgent)
       >=(CASE WHEN urgent THEN CASE WHEN account_id IS NULL THEN 1 ELSE 2 END WHEN account_id IS NULL THEN 3 ELSE 10 END)
       THEN RAISE EXCEPTION 'support_daily'; END IF;
     INSERT INTO support_tickets(id,kind,title,category,owner,guest,principal,network,source,priority,object_type,object_id,content_version,related)
     VALUES(new_id,purpose,subject,cat,account_id,guest_key,person,ip_key,'main',CASE WHEN urgent THEN 0 WHEN cat='rights' THEN 1 ELSE 2 END,
        object_kind,object_key,coalesce(target.content::text,target.version::text),related_id) RETURNING * INTO t;
     IF purpose='report' THEN INSERT INTO share_reports SELECT target.*; END IF;
   ELSIF purpose='feedback' THEN
   IF length(subject) NOT BETWEEN 1 AND 150 OR cat NOT IN ('bug','suggestion','experience','correction','other') THEN RAISE EXCEPTION 'support_invalid'; END IF;
   IF EXISTS(SELECT FROM support_tickets WHERE guest=guest_key) THEN RAISE EXCEPTION 'support_conflict'; END IF;
   IF EXISTS(SELECT FROM support_tickets a JOIN support_history h ON h.ticket=a.id AND h.revision=1
     WHERE a.principal=person AND a.created_at>stamp-interval '10 minutes' AND a.title=subject AND h.body=txt) THEN RAISE EXCEPTION 'support_duplicate'; END IF;
   object_kind:=nullif(req->>'object_type','');
   IF object_kind='site' THEN SELECT public_id INTO object_key FROM site_public_navigation WHERE public_id=req->>'object_id';
   ELSIF object_kind='game' THEN SELECT public_id INTO object_key FROM game_channel_public WHERE public_id=req->>'object_id';
   ELSIF object_kind='publication' THEN SELECT id INTO object_key FROM publications WHERE slug=req->>'object_id' AND live IS NOT NULL AND kind<>'notice';
   END IF;
   IF object_kind IS NOT NULL AND object_key IS NULL THEN RAISE EXCEPTION 'support_invalid'; END IF;
   INSERT INTO support_tickets(id,title,category,owner,guest,principal,network,source,page,priority,object_type,object_id)
   VALUES(new_id,subject,cat,account_id,guest_key,person,ip_key,req->>'source',nullif(req->>'page',''),
     CASE WHEN cat IN ('experience','suggestion') THEN 3 ELSE 2 END,object_kind,object_key) RETURNING * INTO t;
   ELSE RAISE EXCEPTION 'support_invalid'; END IF;
 ELSE
   SELECT * INTO t FROM support_tickets WHERE id=req->>'id' AND (owner=account_id OR guest=guest_key) FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'support_missing'; END IF;
   prev:=t.status;
   IF t.public_revision IS DISTINCT FROM (req->>'revision')::bigint THEN RAISE EXCEPTION 'support_conflict'; END IF;
   IF prev IN ('closed','cancelled') OR (prev='resolved' AND cmd NOT IN ('close','reopen')) THEN RAISE EXCEPTION 'support_conflict'; END IF;
   IF cmd='reopen' THEN
     IF t.kind='appeal' OR prev<>'resolved' OR stamp>=t.resolved_at+interval '168 hours' THEN RAISE EXCEPTION 'support_conflict'; END IF;
     IF EXISTS(SELECT FROM support_history WHERE ticket=t.id AND actor IS NULL AND action='reopen' AND occurred_at>stamp-interval '1 day') THEN RAISE EXCEPTION 'support_rate'; END IF;
   ELSIF cmd='reply' THEN
     IF (SELECT count(*) FROM support_history WHERE ticket=t.id AND actor IS NULL AND action='reply' AND occurred_at>stamp-interval '10 minutes') >= (CASE WHEN account_id IS NULL THEN 3 ELSE 5 END)
       THEN RAISE EXCEPTION 'support_rate'; END IF;
     IF EXISTS(SELECT FROM support_history WHERE ticket=t.id AND actor IS NULL AND body=txt AND occurred_at>stamp-interval '10 minutes') THEN RAISE EXCEPTION 'support_duplicate'; END IF;
   END IF;
   UPDATE support_tickets SET revision=revision+1,public_revision=public_revision+1,updated_at=stamp,activity_at=stamp,
    status=CASE WHEN cmd='close' THEN 'closed' WHEN cmd='cancel' THEN 'cancelled'
                WHEN cmd='reopen' OR status='waiting' THEN CASE WHEN assigned IS NULL THEN 'open' ELSE 'in_progress' END ELSE status END,
    closed_at=CASE WHEN cmd IN ('cancel','close') THEN stamp END,
    result=CASE WHEN cmd<>'reopen' THEN result END,resolved_at=CASE WHEN cmd<>'reopen' THEN resolved_at END,
    last_reply_at=CASE WHEN cmd='reply' THEN stamp ELSE last_reply_at END WHERE id=t.id RETURNING * INTO t;
 END IF;
 INSERT INTO support_history(ticket,revision,action,body,previous,status)
 VALUES(t.id,t.revision,cmd,CASE WHEN cmd IN ('create','reply') THEN txt END,prev,t.status) RETURNING id INTO item_id;
 SELECT array_agg(x::uuid) INTO att FROM jsonb_array_elements_text(req->'files') x;
 IF cardinality(att)>0 THEN
   IF account_id IS NULL OR cardinality(att)>3 OR cmd NOT IN ('create','reply') THEN RAISE EXCEPTION 'support_invalid'; END IF;
   PERFORM 1 FROM support_files WHERE id=ANY(att) ORDER BY id FOR UPDATE;
   IF (SELECT count(*)<>cardinality(att) OR sum(bytes)>3145728 FROM support_files WHERE id=ANY(att)
      AND mime='image/webp' AND bytes<=1048576 AND principal=principal_id AND ready AND NOT removing AND message IS NULL AND expires_at>clock_timestamp())
     THEN RAISE EXCEPTION 'support_attachment'; END IF;
   UPDATE support_files SET message=item_id,expires_at=NULL WHERE id=ANY(att);
 END IF;
 INSERT INTO support_requests VALUES(principal_id,token_id,fingerprint,t.id,stamp);
 IF cmd='create' OR (cmd='reply' AND t.priority<=1 AND t.assigned IS NOT NULL) THEN
   INSERT INTO support_alerts(event,ticket,kind,group_key,due_at)
   SELECT item_id,t.id,CASE WHEN cmd='create' AND t.priority<2 THEN 'urgent' ELSE cmd END,
    CASE WHEN cmd='reply' THEN 'reply:'||coalesce(t.related,t.id)
         WHEN t.priority<2 THEN 'p'||t.priority||':'||coalesce(t.related,t.id)
         WHEN t.kind='feedback' THEN 'digest' ELSE t.kind||':'||coalesce(t.related,t.id) END,
    CASE WHEN cmd='reply' THEN stamp+interval '5 minutes' WHEN t.priority<2 THEN stamp
         ELSE date_trunc('hour',stamp,'UTC')+interval '1 hour' END
   FROM support_alert_config WHERE enabled AND NOT (cmd='create' AND t.related IS NOT NULL AND EXISTS(
     SELECT FROM support_alerts WHERE ticket=t.related AND completed_at>stamp-interval '1 hour'));
 END IF;
 RETURN jsonb_build_object('id',t.id,'number',t.number);
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION report_source(t support_tickets) RETURNS share_reports LANGUAGE sql STABLE AS $$
 SELECT r FROM share_reports r WHERE ticket=CASE WHEN t.kind='report' THEN t.id WHEN t.kind='appeal'
  THEN (SELECT d.report FROM share_decisions d WHERE d.id=t.object_id::uuid) END
$$;
-- +goose StatementEnd

-- A second operator may act from another reporter's ticket. Check the subject as well.
-- +goose StatementBegin
CREATE FUNCTION decision_stamp(uid uuid) RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT id FROM share_decisions WHERE owner=uid ORDER BY id DESC LIMIT 1
$$;
-- +goose StatementEnd
CREATE INDEX decision_latest ON share_decisions(owner,id DESC);

-- +goose StatementBegin
CREATE FUNCTION report_context(t support_tickets) RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE r share_reports:=report_source(t); s gallery_shares; current_id uuid; effective boolean; state text; history jsonb; related jsonb;
BEGIN
 IF r.ticket IS NULL THEN RETURN NULL; END IF;
 SELECT * INTO s FROM gallery_shares WHERE id=r.link AND owner=r.owner;
 SELECT content_id INTO current_id FROM gallery_images WHERE id=r.image AND user_id=r.owner;
 SELECT v.adult INTO effective FROM share_members(r.link) v JOIN share_items m ON m.link=r.link AND m.image=v.pic
 WHERE m.alias=r.item AND v.pic=r.image AND (NOT s.sync OR EXISTS(SELECT FROM share_scope(s) WHERE pic=r.image));
 state:=CASE WHEN s.id IS NULL THEN 'missing' WHEN s.phase<>'active' THEN s.phase WHEN s.expires<=now() THEN 'expired'
    WHEN r.image IS NOT NULL AND (effective IS NULL OR current_id IS DISTINCT FROM r.content) THEN 'changed'
    WHEN NOT EXISTS(SELECT FROM account_lifecycle lc WHERE lc.id=r.owner AND lc.state='active' AND close_at IS NULL) THEN 'inactive'
    ELSE 'active' END;
 SELECT jsonb_agg(j) INTO history FROM (
   SELECT d.id,d.scope,d.reason,d.explanation,d.adult,d.previous,d.actor,d.created_at,d.until_at,d.ended_at,d.restores,
    d.scope<>'restore' AND d.ended_at IS NULL AND (d.until_at IS NULL OR d.until_at>now()) AS active
   FROM share_decisions d WHERE d.owner=r.owner AND (d.report=r.ticket OR d.scope IN ('suspend','freeze')
    OR d.scope='share' AND d.link=r.link OR d.scope IN ('rating','content') AND d.digest=r.digest)
   ORDER BY d.ended_at IS NULL DESC,d.id DESC LIMIT 50) j;
 SELECT jsonb_agg(j) INTO related FROM (SELECT a.id,a.number,a.status,count(*) OVER() AS total FROM share_reports b
   JOIN support_tickets a ON a.id=b.ticket WHERE b.case_key=r.case_key ORDER BY a.number LIMIT 20) j;
 RETURN jsonb_build_object('link',r.link,'version',r.version,'currentVersion',s.version,'phase',r.phase,'state',state,
    'image',r.image,'content',r.content,'current',current_id,'uid',(SELECT uid FROM users WHERE id=r.owner),
    'declared',r.declared,'rated',r.rated,'effective',effective,'stamp',decision_stamp(r.owner),
    'history',coalesce(history,'[]'),'related',related,'decision',CASE WHEN t.kind='appeal' THEN t.object_id END);
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION apply_decision(t support_tickets,op_id uuid,privileged boolean,req jsonb) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE r share_reports:=report_source(t); s gallery_shares; d share_decisions; prior share_decisions; result uuid;
 operation text:=req->>'scope'; ends timestamptz:=(req->>'until')::timestamptz;
BEGIN
 IF r.ticket IS NULL OR operation IS NULL OR operation NOT IN ('freeze','suspend','share','content','rating','restore')
    OR nullif(trim(req->>'reason'),'') IS NULL OR nullif(trim(req->>'explanation'),'') IS NULL
    OR ends<=clock_timestamp() OR (operation IN ('rating','restore') AND ends IS NOT NULL) THEN RETURN NULL; END IF;
 PERFORM 1 FROM account_lifecycle WHERE id=r.owner AND state='active' AND close_at IS NULL FOR UPDATE;
 IF NOT FOUND OR decision_stamp(r.owner) IS DISTINCT FROM (req->>'stamp')::uuid THEN RETURN NULL; END IF;
 SELECT * INTO s FROM gallery_shares WHERE id=r.link AND owner=r.owner FOR UPDATE;
 IF operation<>'restore' AND (s.id IS NULL OR s.version IS DISTINCT FROM (req->>'version')::bigint) THEN RETURN NULL; END IF;
 IF operation IN ('content','rating') THEN
   IF NOT EXISTS(SELECT FROM gallery_images WHERE id=r.image AND user_id=r.owner AND content_id=r.content AND original_sha256=r.digest)
      OR (operation='rating' AND req->>'adult' IS NULL) THEN RETURN NULL; END IF;
   SELECT adult INTO d.previous FROM share_members(r.link) WHERE pic=r.image;
 END IF;
 IF operation='restore' OR t.kind='appeal' THEN
   SELECT * INTO prior FROM share_current WHERE id=(req->>'decision')::uuid AND owner=r.owner AND
    (report=r.ticket OR scope IN ('freeze','suspend') OR scope='share' AND link=r.link OR scope IN ('content','rating') AND digest=r.digest);
   IF NOT FOUND OR (t.kind='appeal' AND t.object_id<>prior.id::text) THEN RETURN NULL; END IF;
   IF operation='restore' THEN ends:=NULL; END IF;
 END IF;
 IF NOT privileged AND (operation IN ('freeze','suspend') OR prior.scope IN ('freeze','suspend')) THEN RETURN NULL; END IF;
 -- Serialize affected links with grant issuance and final import confirmation.
 IF operation IN ('freeze','suspend') OR prior.scope IN ('freeze','suspend') THEN
   PERFORM 1 FROM gallery_shares WHERE owner=r.owner AND phase IN ('active','paused') ORDER BY id FOR UPDATE;
 ELSIF operation IN ('content','rating') OR prior.scope IN ('content','rating') THEN
   PERFORM 1 FROM gallery_shares l WHERE l.owner=r.owner AND EXISTS(
     SELECT FROM share_items m JOIN gallery_images i ON i.id=m.image WHERE m.link=l.id AND i.original_sha256=r.digest)
     ORDER BY l.id FOR UPDATE;
 END IF;
 IF prior.id IS NOT NULL THEN UPDATE share_decisions SET ended_at=now() WHERE id=prior.id; END IF;
 IF operation='rating' THEN
   UPDATE share_decisions SET ended_at=now() WHERE owner=r.owner AND scope='rating' AND digest=r.digest AND ended_at IS NULL;
 END IF;
 INSERT INTO share_decisions(ticket,report,actor,owner,scope,link,content,digest,adult,previous,reason,explanation,until_at,restores)
 VALUES(t.id,r.ticket,op_id,r.owner,operation,r.link,r.content,r.digest,CASE WHEN operation='rating' THEN (req->>'adult')::boolean END,
  d.previous,req->>'reason',req->>'explanation',ends,prior.id) RETURNING id INTO result;
 RETURN result;
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION support_operate(key_id text,operator_id uuid,operator_name text,cmd text,req jsonb)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE t support_tickets%ROWTYPE; prev text; visible boolean; txt text:=nullif(req->>'body',''); note_id uuid;
 stamp timestamptz:=clock_timestamp(); extra jsonb:='{}'; old_priority int; deadline timestamptz;
BEGIN
 IF cmd IN ('restrict','release') THEN
   PERFORM pg_advisory_xact_lock(hashtextextended('ticket-user:'||owner::text,0)) FROM support_tickets WHERE id=key_id AND owner IS NOT NULL;
 END IF;
 SELECT * INTO t FROM support_tickets WHERE id=key_id FOR UPDATE;
 IF NOT FOUND OR t.revision IS DISTINCT FROM (req->>'revision')::bigint THEN RETURN 0; END IF;
 prev:=t.status;old_priority:=t.priority;
 IF cmd IN ('govern','govern-owner') THEN
   IF t.status IN ('closed','cancelled') OR t.kind NOT IN ('report','appeal') THEN RETURN 0; END IF;
   note_id:=apply_decision(t,operator_id,cmd='govern-owner',req);
   IF note_id IS NULL THEN RETURN 0; END IF;
   extra:=jsonb_build_object('decision',note_id,'scope',req->>'scope');
 ELSIF cmd IN ('restrict','release') THEN
   IF t.kind<>'feedback' OR t.owner IS NULL THEN RETURN 0; END IF;
   IF cmd='restrict' THEN
    IF txt IS NULL OR coalesce(req->>'duration','') NOT IN ('hour','day','week','indefinite') THEN RETURN 0; END IF;
    deadline:=stamp+CASE req->>'duration' WHEN 'hour' THEN interval '1 hour' WHEN 'day' THEN interval '24 hours' WHEN 'week' THEN interval '168 hours' END;
    INSERT INTO support_limits(owner,ticket,actor,reason,until_at) VALUES(t.owner,t.id,operator_id,txt,deadline)
      ON CONFLICT(owner) DO UPDATE SET ticket=t.id,actor=operator_id,reason=txt,since=stamp,until_at=deadline;
    extra:=jsonb_build_object('duration',req->>'duration','until',deadline);
   ELSE
    DELETE FROM support_limits WHERE owner=t.owner;
    IF NOT FOUND THEN RETURN 0; END IF;
   END IF;
 ELSIF cmd='reopen' THEN
   IF prev NOT IN ('closed','cancelled','resolved') THEN RETURN 0; END IF;
   t.status:='in_progress'; t.closed_at:=NULL;t.resolved_at:=NULL;t.result:=NULL;
 ELSIF prev IN ('closed','cancelled') THEN RETURN 0;
 ELSIF cmd='claim' AND t.assigned IS NULL AND prev<>'resolved' THEN
   t.assigned:=operator_id; IF prev='open' THEN t.status:='in_progress'; END IF;
 ELSIF cmd='assign' THEN
   t.assigned:=(req->>'assigned')::uuid;
   extra:=jsonb_build_object('assigned',t.assigned);
 ELSIF cmd='priority' THEN
   t.priority:=(req->>'priority')::smallint;
   extra:=jsonb_build_object('priority',t.priority);
 ELSIF cmd='category' AND t.kind='feedback' THEN
   t.category:=req->>'category';extra:=jsonb_build_object('category',t.category);
 ELSIF cmd='link' AND t.kind<>'appeal' THEN
   SELECT id INTO t.related FROM support_tickets WHERE number=(req->>'number')::bigint AND id<>t.id;
   IF NOT FOUND THEN RETURN 0; END IF;
   extra:=jsonb_build_object('number',req->>'number');
 ELSIF cmd='note' AND txt IS NOT NULL THEN NULL;
 ELSIF cmd='reply' AND txt IS NOT NULL AND prev<>'resolved' THEN
    IF prev='open' THEN t.status:='in_progress'; END IF;
 ELSIF cmd='wait' AND txt IS NOT NULL AND prev<>'resolved' THEN t.status:='waiting';
 ELSIF cmd='resolve' AND prev<>'resolved' AND txt IS NOT NULL THEN
    t.status:='resolved';t.resolved_at:=stamp;t.result:=txt;
 ELSIF cmd='close' THEN t.status:='closed';t.closed_at:=stamp;
 ELSE RETURN 0; END IF;
 visible:=cmd IN ('reply','wait','resolve','close','reopen') OR t.status<>prev;
 UPDATE support_tickets SET status=t.status,assigned=t.assigned,priority=t.priority,category=t.category,related=t.related,
    revision=revision+1,public_revision=public_revision+visible::int,updated_at=stamp,
    activity_at=CASE WHEN visible THEN stamp ELSE activity_at END,
    last_reply_at=CASE WHEN cmd IN ('reply','wait','resolve') THEN stamp ELSE last_reply_at END,
    unread=unread OR (visible AND cmd<>'claim'),result=t.result,closed_at=t.closed_at,resolved_at=t.resolved_at
 WHERE id=t.id RETURNING * INTO t;
 INSERT INTO support_history(ticket,revision,actor,actor_name,action,previous,status,body,internal,detail)
 VALUES(t.id,t.revision,operator_id,operator_name,cmd,prev,t.status,
  CASE WHEN cmd IN ('reply','wait','resolve','note','restrict','govern','govern-owner') THEN txt END,NOT visible,extra) RETURNING id INTO note_id;
 PERFORM support_notify(t,note_id,cmd);
 IF t.priority<=1 AND old_priority>t.priority AND t.status NOT IN ('resolved','closed','cancelled') THEN
   UPDATE support_alerts SET completed_at=stamp,error_code='superseded'
    WHERE ticket=t.id AND kind IN ('create','urgent') AND completed_at IS NULL AND lease IS NULL;
   INSERT INTO support_alerts(event,ticket,kind,group_key,due_at)
    SELECT note_id,t.id,'urgent','p'||t.priority||':'||coalesce(t.related,t.id),stamp FROM support_alert_config WHERE enabled;
 END IF;
 RETURN t.revision;
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION support_view(account_id uuid, guest_key text, staff boolean, req jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE key_id text:=nullif(req->>'id',''); t support_tickets%ROWTYPE; rows_json jsonb; meta jsonb; term text:=coalesce(req->>'q','');
 filter_state text:=coalesce(req->>'status',''); reverse_sort boolean:=staff AND coalesce(req->>'sort','')='oldest';
 skip_rows int:=greatest(coalesce((req->>'page')::int,1)-1,0)*20;
BEGIN
 IF key_id IS NULL THEN
   IF NOT staff AND account_id IS NULL THEN RAISE EXCEPTION 'support_missing'; END IF;
   SELECT coalesce(jsonb_agg(x.item),'[]') INTO rows_json FROM (
     SELECT jsonb_build_object('id',a.id,'number',a.number,'title',a.title,'category',a.category,'kind',a.kind,
       'status',a.status,'created',a.created_at,'updated',CASE WHEN staff THEN a.updated_at ELSE a.activity_at END,
       'unread',a.unread) || CASE WHEN staff THEN jsonb_build_object('priority',a.priority,'uid',u.uid,
       'name',u.display_name,'assigned',a.assigned,'anonymous',a.guest IS NOT NULL) ELSE '{}' END AS item
     FROM support_tickets a LEFT JOIN users u ON u.id=a.owner
     WHERE (staff OR a.owner=account_id)
       AND (filter_state='' OR a.status=filter_state OR filter_state='done' AND a.status IN ('closed','resolved','cancelled'))
       AND (term='' OR a.number::text=ltrim(term,'#') OR position(lower(term) in lower(a.title))>0
            OR staff AND (u.uid::text=term OR EXISTS(SELECT FROM support_history h WHERE h.ticket=a.id AND h.revision=1 AND position(lower(term) in lower(h.body))>0)))
       AND (NOT staff OR (coalesce(req->>'assigned','')='' OR a.assigned::text=req->>'assigned')
         AND (coalesce(req->>'category','')='' OR a.category=req->>'category')
         AND (coalesce(req->>'relation','')='' OR req->>'relation'='decision' AND (a.kind='appeal' OR EXISTS(SELECT FROM share_decisions WHERE report=a.id))
           OR req->>'relation'='duplicate' AND (a.related IS NOT NULL OR EXISTS(SELECT FROM support_tickets WHERE related=a.id)))
         AND (coalesce(req->>'kind','')='' OR a.kind=req->>'kind')
         AND (coalesce(req->>'priority','')='' OR a.priority::text=req->>'priority'))
     ORDER BY CASE WHEN reverse_sort THEN a.updated_at END,
       CASE WHEN staff THEN a.updated_at ELSE a.activity_at END DESC,a.id DESC LIMIT 21 OFFSET skip_rows
   ) x;
   RETURN jsonb_build_object('items',rows_json-20,'more',jsonb_array_length(rows_json)>20);
 END IF;
 SELECT * INTO t FROM support_tickets WHERE id=key_id AND (staff OR owner=account_id OR guest=guest_key) FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'support_missing'; END IF;
 IF NOT staff AND t.unread AND skip_rows=0 THEN UPDATE support_tickets SET unread=false WHERE id=t.id AND revision=t.revision; END IF;
 meta:=jsonb_build_object('id',t.id,'number',t.number,'title',t.title,'category',t.category,'kind',t.kind,
    'source',t.source,'page',t.page,'status',t.status,'created',t.created_at,'updated',t.activity_at,'result',t.result,
    'target',t.object_type,'can_reopen',t.kind<>'appeal' AND t.status='resolved' AND now()<t.resolved_at+interval '168 hours',
    'revision',CASE WHEN staff THEN t.revision ELSE t.public_revision END,
    'publisher',official_publisher());
 IF staff THEN
   meta:=meta||jsonb_build_object('context',report_context(t),'assigned',t.assigned,'priority',t.priority,'related',t.related,
     'reference',t.object_type||':'||t.object_id,'anonymous',t.guest IS NOT NULL,
     'uid',(SELECT uid FROM users WHERE id=t.owner),'name',(SELECT display_name FROM users WHERE id=t.owner),
     'restriction',(SELECT jsonb_build_object('reason',reason,'until',until_at) FROM support_limits WHERE owner=t.owner AND (until_at IS NULL OR until_at>now())));
 END IF;
 WITH messages AS MATERIALIZED (
  SELECT * FROM support_history h WHERE ticket=t.id AND (staff OR NOT h.internal)
  ORDER BY revision DESC LIMIT 21 OFFSET skip_rows
 ), files AS (
  SELECT message,jsonb_agg(jsonb_build_object('id',id,'bytes',bytes,'mime',mime,'expired',removing) ORDER BY created_at) AS attachments
  FROM support_files WHERE message IN (SELECT id FROM messages) GROUP BY message
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',h.id,'action',CASE WHEN NOT staff AND h.action='claim' THEN 'status' ELSE h.action END,
 'official',h.actor IS NOT NULL,'body',h.body,'status',h.status,'previous',h.previous,'at',h.occurred_at,'files',coalesce(f.attachments,'[]'))
 || CASE WHEN staff THEN jsonb_build_object('staff',h.actor_name,'actor',h.actor,'internal',h.internal,'detail',h.detail) ELSE '{}' END ORDER BY h.revision DESC),'[]')
 INTO rows_json FROM messages h LEFT JOIN files f ON f.message=h.id;
 RETURN meta||jsonb_build_object('history',rows_json-20,'more',jsonb_array_length(rows_json)>20);
END $$;
-- +goose StatementEnd

CREATE INDEX support_related ON support_tickets(related) WHERE related IS NOT NULL;

ALTER TABLE inbox_events DROP CONSTRAINT inbox_events_topic_check, DROP CONSTRAINT inbox_events_check2,
 ADD CHECK(topic IN ('announcement','update','storage','ticket','governance')),
 ADD CHECK ((entry IS NULL)=(topic IN ('storage','ticket','governance'))),
 ADD CHECK (topic<>'governance' OR owner IS NOT NULL);
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION inbox_visible(account_id uuid) RETURNS SETOF inbox_events LANGUAGE sql STABLE AS $$
    SELECT e.* FROM inbox_events e LEFT JOIN inbox_preferences p ON p.owner=account_id
    WHERE e.withdrawn_at IS NULL AND (e.texts<>'{}' OR e.topic='storage') AND (e.expires_at IS NULL OR e.expires_at>statement_timestamp())
      AND (e.owner IS NULL OR e.owner=account_id)
      AND (e.tier IS NULL OR EXISTS (SELECT FROM inbox_membership m WHERE m.owner=account_id
          AND m.tier=e.tier AND e.number>=m.first_number AND (m.last_number IS NULL OR e.number<=m.last_number)))
      AND (p.owner IS NULL OR e.topic IN ('storage','ticket','governance') OR
          e.number>CASE WHEN e.topic='update' THEN p.updates ELSE p.announcements END)
      AND NOT EXISTS (SELECT FROM inbox_state s WHERE s.owner=account_id AND s.event=e.id AND s.deleted_at IS NOT NULL)
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION support_notify(t support_tickets, event_id uuid, action_name text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE n bigint; zh text; en text;
BEGIN
 IF t.owner IS NULL THEN RETURN; END IF;
 SELECT v.zh,v.en INTO zh,en FROM (VALUES
 ('reply','官方已回复你的工单','New official reply'),
 ('wait','工单需要你补充信息','More information requested'),
 ('resolve','你的工单已解决','Ticket resolved'),
 ('close','你的工单已关闭','Ticket closed'),
 ('reopen','你的工单已重新打开','Ticket reopened'),
 ('restrict','普通反馈提交已受限','Feedback submissions restricted'),
 ('release','普通反馈提交已恢复','Feedback submissions restored')
 ) v(k,zh,en) WHERE v.k=action_name;
 IF NOT FOUND THEN RETURN; END IF;
 IF action_name='resolve' AND t.kind='report' THEN zh:='你的举报已有处理结果';en:='Your report has been reviewed'; END IF;
 IF action_name='resolve' AND t.kind='appeal' THEN zh:='你的申诉已有处理结果';en:='Your appeal has been reviewed'; END IF;
 UPDATE inbox_clock SET last_number=last_number+1 RETURNING last_number INTO n;
 INSERT INTO inbox_events(number,topic,priority,ticket,ticket_event,owner,texts,expires_at)
 VALUES(n,'ticket','normal',t.id,event_id,t.owner,
 jsonb_build_object('zh',jsonb_build_object('title',zh,'summary','工单 #'||t.number),
 'en',jsonb_build_object('title',en,'summary','Ticket #'||t.number)),now()+interval '4320 hours')
 ON CONFLICT(ticket_event) DO NOTHING;
END $$;
-- +goose StatementEnd

-- The committed decision doubles as an outbox. Retrying a failed sweep never re-applies it.
-- +goose StatementBegin
CREATE FUNCTION share_publish_notices() RETURNS void LANGUAGE plpgsql AS $$
DECLARE d share_decisions; n bigint; zh text; en text; expired boolean;
BEGIN
 FOR d IN SELECT * FROM share_decisions WHERE notified_at IS NULL OR
    (until_at<=now() AND ended_at IS NULL AND expiry_notified_at IS NULL)
    ORDER BY created_at LIMIT 100 FOR UPDATE SKIP LOCKED LOOP
   expired:=coalesce(d.until_at<=now() AND d.ended_at IS NULL,false);
   UPDATE share_decisions SET notified_at=coalesce(notified_at,now()),expiry_notified_at=CASE WHEN expired THEN now() END WHERE id=d.id;
   IF d.ended_at IS NOT NULL OR NOT EXISTS(SELECT FROM users WHERE id=d.owner) THEN CONTINUE; END IF;
   SELECT v.zh,v.en INTO zh,en FROM (VALUES
    ('share','一条分享已被限制','A shared link has been restricted'),
    ('content','图片对外传播已受限','Sharing has been restricted for an image'),
    ('rating','图片内容分级已纠正','An image rating has been corrected'),
    ('freeze','新增分享已受限','New sharing has been restricted'),
    ('suspend','账号分享已暂停','Link access has been suspended'),
    ('restore','一项分享处置已解除','A sharing restriction has been lifted')
   ) v(k,zh,en) WHERE v.k=CASE WHEN expired THEN 'restore' ELSE d.scope END;
   UPDATE inbox_clock SET last_number=last_number+1 RETURNING last_number INTO n;
   INSERT INTO inbox_events(number,topic,priority,owner,texts,expires_at)
    VALUES(n,'governance','important',d.owner,jsonb_build_object(
     'zh',jsonb_build_object('title',zh,'summary','请在工作空间查看分享管理。'),
     'en',jsonb_build_object('title',en,'summary','Review your links in Workspace.')),now()+interval '365 days');
 END LOOP;
END $$;
-- +goose StatementEnd

-- +goose Down
-- Governance history cannot be discarded by an automatic rollback.
-- +goose StatementBegin
DO $$ BEGIN RAISE EXCEPTION 'forward-only migration'; END $$;
-- +goose StatementEnd
