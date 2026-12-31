-- +goose Up
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.support_admit(person text, ip_key text, account_id uuid, operation text, amount integer)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
DECLARE start_day timestamptz:=date_trunc('day',now(),'UTC'); anon boolean:=account_id IS NULL; n int; total bigint;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('ticket-ip:'||ip_key,0));
 PERFORM pg_advisory_xact_lock(hashtextextended('ticket-user:'||person,0));
 IF EXISTS(SELECT FROM support_limits WHERE owner=account_id AND (until_at IS NULL OR until_at>now())) THEN RAISE EXCEPTION 'support_limited'; END IF;
 IF operation='create' THEN
   SELECT count(*) INTO n FROM support_tickets WHERE principal=person AND kind='feedback' AND created_at>=start_day;
   IF n>=(CASE WHEN anon THEN 2 ELSE 5 END) THEN RAISE EXCEPTION 'support_daily'; END IF;
   IF (SELECT count(*) FROM support_tickets WHERE network=ip_key AND created_at>=start_day AND (NOT anon OR guest IS NOT NULL))>=(CASE WHEN anon THEN 12 ELSE 100 END)
     THEN RAISE EXCEPTION 'support_rate'; END IF;
 ELSIF operation='upload' THEN
   SELECT count(*),coalesce(sum(bytes),0) INTO n,total FROM support_files WHERE budget_key=person AND created_at>=start_day;
   IF anon OR amount NOT BETWEEN 1 AND 1048576 OR n>=10 OR total+amount>10485760
    OR (SELECT coalesce(sum(bytes),0) FROM support_files WHERE budget_key=person AND NOT removed)+amount>31457280
    OR (SELECT count(*) FROM support_files WHERE network=ip_key AND created_at>=start_day)>=120 THEN RAISE EXCEPTION 'support_upload_limit'; END IF;
 END IF;
 IF operation='create' AND
 (SELECT count(*) FROM support_tickets WHERE owner=account_id AND kind='feedback' AND status IN ('open','in_progress','waiting'))>=5
 THEN RAISE EXCEPTION 'support_active'; END IF;
END $function$;
-- +goose StatementEnd
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.support_submit(account_id uuid, guest_key text, person text, ip_key text, new_id text, req jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
DECLARE purpose text:=coalesce(nullif(req->>'kind',''),'feedback'); urgent boolean:=req->>'category' IN ('child_safety','intimate','danger');
 link_row gallery_shares; target share_reports; decision share_decisions; related_id text; previous_ticket support_tickets;
 day_start timestamptz:=date_trunc('day',now(),'UTC');
 t support_tickets%ROWTYPE; seen support_requests%ROWTYPE; prev text;
 stamp timestamptz:=clock_timestamp(); cmd text:=req->>'action'; txt text:=nullif(req->>'body','');
 subject text:=req->>'title'; cat text:=req->>'category'; item_id uuid; att uuid[];
 token_id uuid:=(req->>'token')::uuid; fingerprint bytea:=sha256(convert_to(req::text,'UTF8'));
 principal_id text:=coalesce(account_id::text,guest_key); object_kind text; object_key text;
BEGIN
 IF principal_id IS NULL OR cmd IS NULL OR cmd NOT IN ('create','reply','close','cancel') OR token_id IS NULL THEN RAISE EXCEPTION 'support_invalid'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('support-request:'||principal_id,0));
 SELECT * INTO seen FROM support_requests WHERE principal=principal_id AND token=token_id;
 IF FOUND THEN
   IF fingerprint<>seen.intent THEN RAISE EXCEPTION 'support_conflict'; END IF;
   RETURN (SELECT jsonb_build_object('id',id,'number',number) FROM support_tickets WHERE id=seen.ticket);
 END IF;
 IF cmd<>'create' THEN
   SELECT kind INTO purpose FROM support_tickets WHERE id=req->>'id' AND (owner=account_id OR guest=guest_key);
 END IF;
 IF purpose='feedback' AND cmd IN ('create','reply') THEN PERFORM support_admit(person,ip_key,account_id,cmd,0); END IF;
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
   IF prev IN ('resolved','closed','cancelled') THEN RAISE EXCEPTION 'support_conflict'; END IF;
   IF cmd='reply' THEN
     IF (SELECT count(*) FROM support_history WHERE ticket=t.id AND actor IS NULL AND action='reply' AND occurred_at>stamp-interval '10 minutes') >= (CASE WHEN account_id IS NULL THEN 3 ELSE 5 END)
       THEN RAISE EXCEPTION 'support_rate'; END IF;
     IF EXISTS(SELECT FROM support_history WHERE ticket=t.id AND actor IS NULL AND body=txt AND occurred_at>stamp-interval '10 minutes') THEN RAISE EXCEPTION 'support_duplicate'; END IF;
   END IF;
   UPDATE support_tickets SET revision=revision+1,public_revision=public_revision+1,updated_at=stamp,activity_at=stamp,
    status=CASE WHEN cmd='close' THEN 'closed' WHEN cmd='cancel' THEN 'cancelled'
                WHEN status='waiting' THEN CASE WHEN assigned IS NULL THEN 'open' ELSE 'in_progress' END ELSE status END,
    closed_at=CASE WHEN cmd IN ('cancel','close') THEN stamp END,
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
END $function$;
-- +goose StatementEnd
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.support_view(account_id uuid, guest_key text, staff boolean, req jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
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
       'name',u.display_name,'assigned',a.assigned,'anonymous',a.guest IS NOT NULL) WHEN a.kind='submission' THEN jsonb_build_object('outcome',s.outcome) ELSE '{}' END AS item
     FROM support_tickets a LEFT JOIN users u ON u.id=a.owner LEFT JOIN submissions s ON s.ticket=a.id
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
    'target',t.object_type,'revision',CASE WHEN staff THEN t.revision ELSE t.public_revision END,
    'publisher',official_publisher());
 IF t.kind='submission' THEN
   meta:=meta||jsonb_build_object('submission',(SELECT to_jsonb(s)-'ticket' ||
    CASE WHEN staff THEN jsonb_build_object('targets',coalesce((SELECT jsonb_agg(coalesce(site,game)) FROM contribution_links WHERE ticket=t.id),'[]'),
      'related',(SELECT coalesce(jsonb_agg(z),'[]') FROM (
        SELECT a.id,a.number,a.status FROM submissions b JOIN support_tickets a ON a.id=b.ticket
        WHERE b.ticket<>t.id AND b.kind=s.kind AND coalesce(b.identifier,b.site,b.game)=coalesce(s.identifier,s.site,s.game)
        ORDER BY a.number LIMIT 20) z)) ELSE '{}' END
    FROM submissions s WHERE s.ticket=t.id));
 ELSIF staff AND t.kind='review' THEN
   meta:=meta||jsonb_build_object('review',(SELECT to_jsonb(rr)-'ticket' FROM review_reports rr WHERE rr.ticket=t.id));
 END IF;
 IF staff THEN
   meta:=meta||jsonb_build_object('context',report_context(t),'assigned',t.assigned,'priority',t.priority,'related',t.related,
     'reference',t.object_type||':'||t.object_id,'anonymous',t.guest IS NOT NULL,
     'uid',(SELECT uid FROM users WHERE id=t.owner),'name',(SELECT display_name FROM users WHERE id=t.owner),
     'restriction',(SELECT jsonb_build_object('reason',reason,'until',until_at) FROM support_limits WHERE owner=t.owner AND (until_at IS NULL OR until_at>now())));
 END IF;
 WITH messages AS MATERIALIZED (
  -- Page over the conversation itself. Staff still receive the full audit trail.
  SELECT h.* FROM support_history h WHERE h.ticket=t.id AND (staff OR (NOT h.internal AND (
    (nullif(btrim(h.body),'') IS NOT NULL AND h.body IS DISTINCT FROM CASE h.action
       WHEN 'accept' THEN '投稿已采纳 · Accepted'
       WHEN 'reject' THEN '投稿未采纳 · Declined'
       WHEN 'duplicate' THEN '重复投稿 · Duplicate'
       WHEN 'revoke' THEN '贡献已撤销 · Credit revoked' END)
    OR EXISTS(SELECT FROM support_files f WHERE f.message=h.id)
  )))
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
END $function$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.support_admit(person text, ip_key text, account_id uuid, operation text, amount integer)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
DECLARE start_day timestamptz:=date_trunc('day',now(),'UTC'); anon boolean:=account_id IS NULL; n int; total bigint;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('ticket-ip:'||ip_key,0));
 PERFORM pg_advisory_xact_lock(hashtextextended('ticket-user:'||person,0));
 IF EXISTS(SELECT FROM support_limits WHERE owner=account_id AND (until_at IS NULL OR until_at>now())) THEN RAISE EXCEPTION 'support_limited'; END IF;
 IF operation='create' THEN
   SELECT count(*) INTO n FROM support_tickets WHERE principal=person AND kind='feedback' AND created_at>=start_day;
   IF n>=(CASE WHEN anon THEN 2 ELSE 5 END) THEN RAISE EXCEPTION 'support_daily'; END IF;
   IF (SELECT count(*) FROM support_tickets WHERE network=ip_key AND created_at>=start_day AND (NOT anon OR guest IS NOT NULL))>=(CASE WHEN anon THEN 12 ELSE 100 END)
     THEN RAISE EXCEPTION 'support_rate'; END IF;
 ELSIF operation='upload' THEN
   SELECT count(*),coalesce(sum(bytes),0) INTO n,total FROM support_files WHERE budget_key=person AND created_at>=start_day;
   IF anon OR amount NOT BETWEEN 1 AND 1048576 OR n>=10 OR total+amount>10485760
    OR (SELECT coalesce(sum(bytes),0) FROM support_files WHERE budget_key=person AND NOT removed)+amount>31457280
    OR (SELECT count(*) FROM support_files WHERE network=ip_key AND created_at>=start_day)>=120 THEN RAISE EXCEPTION 'support_upload_limit'; END IF;
 END IF;
 IF operation IN ('create','reopen') AND
 (SELECT count(*) FROM support_tickets WHERE owner=account_id AND kind='feedback' AND status IN ('open','in_progress','waiting'))>=5
 THEN RAISE EXCEPTION 'support_active'; END IF;
END $function$;
-- +goose StatementEnd
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.support_submit(account_id uuid, guest_key text, person text, ip_key text, new_id text, req jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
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
END $function$;
-- +goose StatementEnd
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.support_view(account_id uuid, guest_key text, staff boolean, req jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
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
    'target',t.object_type,'can_reopen',t.kind<>'appeal' AND t.status='resolved'
      AND NOT EXISTS(SELECT FROM support_history h WHERE h.ticket=t.id AND h.actor IS NULL AND h.action='reopen' AND h.occurred_at>now()-interval '1 day')
      AND NOT EXISTS(SELECT FROM submissions s WHERE s.ticket=t.id AND s.outcome IN ('accepted','revoked'))
      AND NOT (t.kind='feedback' AND EXISTS(SELECT FROM support_limits WHERE owner=t.owner AND (until_at IS NULL OR until_at>now())))
      AND (t.kind NOT IN ('feedback','submission') OR (SELECT count(*) FROM support_tickets a WHERE a.owner=t.owner AND a.kind=t.kind AND a.status IN ('open','in_progress','waiting'))<5) AND now()<t.resolved_at+interval '168 hours',
    'revision',CASE WHEN staff THEN t.revision ELSE t.public_revision END,
    'publisher',official_publisher());
 IF t.kind='submission' THEN
   meta:=meta||jsonb_build_object('submission',(SELECT to_jsonb(s)-'ticket' ||
    CASE WHEN staff THEN jsonb_build_object('targets',coalesce((SELECT jsonb_agg(coalesce(site,game)) FROM contribution_links WHERE ticket=t.id),'[]'),
      'related',(SELECT coalesce(jsonb_agg(z),'[]') FROM (
        SELECT a.id,a.number,a.status FROM submissions b JOIN support_tickets a ON a.id=b.ticket
        WHERE b.ticket<>t.id AND b.kind=s.kind AND coalesce(b.identifier,b.site,b.game)=coalesce(s.identifier,s.site,s.game)
        ORDER BY a.number LIMIT 20) z)) ELSE '{}' END
    FROM submissions s WHERE s.ticket=t.id));
 ELSIF staff AND t.kind='review' THEN
   meta:=meta||jsonb_build_object('review',(SELECT to_jsonb(rr)-'ticket' FROM review_reports rr WHERE rr.ticket=t.id));
 END IF;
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
END $function$;
-- +goose StatementEnd
