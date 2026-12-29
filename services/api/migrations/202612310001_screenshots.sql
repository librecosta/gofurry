-- +goose Up
ALTER TABLE support_files DROP CONSTRAINT support_files_check1,
 ADD CHECK(message IS NULL OR ready);
ALTER TABLE support_files ADD COLUMN retry_at timestamptz;
-- Give legacy terminal attachments a full window after rollout.
UPDATE support_files SET retry_at=now()+interval '720 hours' WHERE message IS NOT NULL AND NOT removing;
CREATE INDEX support_terminal ON support_tickets(closed_at) WHERE status IN ('cancelled','closed');
CREATE INDEX support_resolved ON support_tickets(resolved_at) WHERE status='resolved';
CREATE INDEX support_retry ON support_files(retry_at) WHERE removing AND NOT removed;

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION support_admit(person text,ip_key text,account_id uuid,operation text,amount int) RETURNS void LANGUAGE plpgsql AS $$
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
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION support_stage(person text,ip_key text,account_id uuid, principal_id text,asset uuid,media text,amount int)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 IF media<>'image/webp' OR account_id IS NULL OR principal_id<>account_id::text OR person<>principal_id THEN RAISE EXCEPTION 'support_attachment'; END IF;
 PERFORM support_admit(person,ip_key,account_id,'upload',amount);
 INSERT INTO support_files(id,principal,budget_key,network,mime,bytes) VALUES(asset,principal_id,person,ip_key,media,amount);
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION support_submit(account_id uuid,guest_key text,person text,ip_key text,new_id text,req jsonb)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE t support_tickets%ROWTYPE; seen support_requests%ROWTYPE; prev text;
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
 IF cmd IN ('create','reopen','reply') THEN PERFORM support_admit(person,ip_key,account_id,cmd,0); END IF;
 IF cmd IN ('create','reply') AND (txt IS NULL OR length(txt)>5000) THEN RAISE EXCEPTION 'support_invalid'; END IF;
 IF cmd='create' THEN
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
 ELSE
   SELECT * INTO t FROM support_tickets WHERE id=req->>'id' AND (owner=account_id OR guest=guest_key) FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'support_missing'; END IF;
   prev:=t.status;
   IF t.public_revision IS DISTINCT FROM (req->>'revision')::bigint THEN RAISE EXCEPTION 'support_conflict'; END IF;
   IF prev IN ('closed','cancelled') OR (prev='resolved' AND cmd NOT IN ('close','reopen')) THEN RAISE EXCEPTION 'support_conflict'; END IF;
   IF cmd='reopen' THEN
     IF prev<>'resolved' OR stamp>=t.resolved_at+interval '168 hours' THEN RAISE EXCEPTION 'support_conflict'; END IF;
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
   SELECT item_id,t.id,cmd,CASE WHEN cmd='create' THEN 'digest' ELSE 'reply:'||coalesce(t.related,t.id) END,
     CASE WHEN cmd='create' THEN date_trunc('hour',stamp,'UTC')+interval '1 hour' ELSE stamp+interval '5 minutes' END
   FROM support_alert_config WHERE enabled;
 END IF;
 RETURN jsonb_build_object('id',t.id,'number',t.number);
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
    'can_reopen',t.status='resolved' AND now()<t.resolved_at+interval '168 hours',
    'revision',CASE WHEN staff THEN t.revision ELSE t.public_revision END,
    'publisher',official_publisher());
 IF staff THEN
   meta:=meta||jsonb_build_object('assigned',t.assigned,'priority',t.priority,'related',t.related,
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

-- Serialize the end of the reopen window and irreversible logical expiry with ticket actions.
-- +goose StatementBegin
CREATE FUNCTION support_retire_files() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 WITH done AS (
 UPDATE support_tickets SET status='closed',closed_at=now(),revision=revision+1,
   public_revision=public_revision+1,activity_at=now(),updated_at=now()
 WHERE id IN (SELECT id FROM support_tickets WHERE status='resolved' AND EXISTS(SELECT FROM support_history h JOIN support_files f ON f.message=h.id WHERE h.ticket=support_tickets.id AND NOT f.removing) AND resolved_at<=now()-interval '168 hours'
 ORDER BY resolved_at LIMIT 64 FOR UPDATE SKIP LOCKED)
 RETURNING id,revision)
 INSERT INTO support_history(ticket,revision,action,previous,status) SELECT id,revision,'close','resolved','closed' FROM done;

 WITH due AS MATERIALIZED (
 SELECT t.id FROM support_tickets t WHERE t.status IN ('closed','cancelled') AND t.closed_at<=now()-interval '720 hours'
 AND EXISTS(SELECT FROM support_history h JOIN support_files f ON f.message=h.id WHERE h.ticket=t.id AND NOT f.removing AND coalesce(f.retry_at,now())<=now())
 ORDER BY t.closed_at LIMIT 16 FOR UPDATE SKIP LOCKED)
 UPDATE support_files f SET removing=true,retry_at=now() FROM support_history h JOIN due d ON d.id=h.ticket
 WHERE f.message=h.id AND NOT f.removing AND coalesce(f.retry_at,now())<=now();
END $$;
-- +goose StatementEnd
