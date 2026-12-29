-- +goose Up
CREATE TABLE support_tickets (
 id text PRIMARY KEY CHECK(id ~ '^[0-9a-hjkmnp-tv-z]{16}$'),
 number bigint GENERATED ALWAYS AS IDENTITY (START WITH 10001) UNIQUE,
 kind text NOT NULL DEFAULT 'feedback' CHECK(kind IN ('feedback','report','review','appeal','rights','submission','contribution','support')),
 category text NOT NULL CHECK(kind<>'feedback' OR category IN ('bug','suggestion','experience','correction','other')),
 title text NOT NULL CHECK(char_length(title) BETWEEN 1 AND 150),
 owner uuid REFERENCES users ON DELETE SET NULL,
 guest text UNIQUE, principal text NOT NULL, network text NOT NULL,
 CHECK(owner IS NULL OR guest IS NULL),
 source text NOT NULL,page text, object_type text,object_id text,content_version text,
 CHECK ((object_type IS NULL)=(object_id IS NULL)),
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','in_progress','waiting','resolved','closed','cancelled')),
 priority smallint NOT NULL DEFAULT 2 CHECK(priority BETWEEN 0 AND 3),
 assigned uuid,related text REFERENCES support_tickets CHECK(related<>id),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 activity_at timestamptz NOT NULL DEFAULT now(),last_reply_at timestamptz,
 resolved_at timestamptz,closed_at timestamptz,result text,
 revision bigint NOT NULL DEFAULT 1, public_revision bigint NOT NULL DEFAULT 1,
 unread boolean NOT NULL DEFAULT false
);
CREATE INDEX support_owner ON support_tickets(owner,activity_at DESC,id);
CREATE INDEX support_queue ON support_tickets(status,updated_at DESC,id);
CREATE INDEX support_assigned ON support_tickets(assigned,updated_at DESC);
CREATE INDEX support_subject ON support_tickets(object_type,object_id,content_version);
CREATE INDEX support_principal ON support_tickets(principal,created_at DESC);
CREATE INDEX support_origin ON support_tickets(network,created_at DESC);
CREATE INDEX support_unresolved ON support_tickets(owner) WHERE status IN ('open','in_progress','waiting');
CREATE INDEX support_idle ON support_tickets(created_at) WHERE status='open';

CREATE TABLE support_history (
 id uuid PRIMARY KEY DEFAULT uuidv7(),ticket text NOT NULL REFERENCES support_tickets,
 revision bigint NOT NULL, action text NOT NULL,actor uuid,actor_name text,
 internal boolean NOT NULL DEFAULT false,body text CHECK(char_length(body) BETWEEN 1 AND 5000),
 previous text,status text NOT NULL,detail jsonb NOT NULL DEFAULT '{}',
 occurred_at timestamptz NOT NULL DEFAULT now(), UNIQUE(ticket,revision)
);
CREATE INDEX support_public_history ON support_history(ticket,revision DESC) WHERE NOT internal;
CREATE INDEX support_replies ON support_history(ticket,occurred_at DESC) WHERE actor IS NULL;
CREATE TABLE support_requests (
 principal text NOT NULL, token uuid NOT NULL, intent bytea NOT NULL, ticket text NOT NULL REFERENCES support_tickets,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(principal,token)
);
CREATE INDEX support_request_age ON support_requests(created_at);

CREATE TABLE support_files (
 id uuid PRIMARY KEY,principal text NOT NULL,budget_key text NOT NULL,network text NOT NULL,
 mime text NOT NULL CHECK(mime IN ('image/jpeg','image/webp','image/png')),
 bytes integer NOT NULL CHECK(bytes BETWEEN 1 AND 10485760),
 created_at timestamptz NOT NULL DEFAULT now(), ready boolean NOT NULL DEFAULT false,
 message uuid REFERENCES support_history,expires_at timestamptz DEFAULT now()+interval '1 hour',
 removing boolean NOT NULL DEFAULT false, removed boolean NOT NULL DEFAULT false,
 CHECK((message IS NULL)=(expires_at IS NOT NULL)),
 CHECK(message IS NULL OR (ready AND NOT removing))
);
CREATE INDEX support_media ON support_files(message);
CREATE INDEX support_expiry ON support_files(expires_at) WHERE message IS NULL;
CREATE INDEX support_media_owner ON support_files(budget_key,created_at);
CREATE INDEX support_media_origin ON support_files(network,created_at);

CREATE TABLE support_limits (
 owner uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE, ticket text NOT NULL REFERENCES support_tickets,
 actor uuid NOT NULL, reason text NOT NULL, since timestamptz NOT NULL DEFAULT now(), until_at timestamptz
);
CREATE INDEX support_limit_expiry ON support_limits(until_at);
CREATE TABLE support_alert_config (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), enabled boolean NOT NULL DEFAULT false,
 revision bigint NOT NULL DEFAULT 1, next_send timestamptz, last_test timestamptz,
 success_at timestamptz, failure_at timestamptz, failure_code text
);
INSERT INTO support_alert_config DEFAULT VALUES;
CREATE TABLE support_alerts (
 event uuid PRIMARY KEY DEFAULT uuidv7(), ticket text REFERENCES support_tickets, kind text NOT NULL,
 group_key text NOT NULL, due_at timestamptz NOT NULL, attempts smallint NOT NULL DEFAULT 0,
 lease uuid, completed_at timestamptz,error_code text
);
CREATE INDEX support_alert_due ON support_alerts(due_at) WHERE completed_at IS NULL;
CREATE INDEX support_group ON support_alerts(group_key,due_at) WHERE completed_at IS NULL;
CREATE UNIQUE INDEX support_idle_once ON support_alerts(ticket) WHERE kind='idle';

ALTER TABLE inbox_events DROP CONSTRAINT inbox_events_topic_check, DROP CONSTRAINT inbox_events_check2,
 ADD COLUMN ticket text REFERENCES support_tickets, ADD COLUMN ticket_event uuid UNIQUE,
 ADD CHECK(topic IN ('announcement','update','storage','ticket')),
 ADD CHECK ((entry IS NULL)=(topic IN ('storage','ticket'))),
 ADD CHECK ((topic='ticket')=(ticket IS NOT NULL AND owner IS NOT NULL AND ticket_event IS NOT NULL));
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION inbox_visible(account_id uuid) RETURNS SETOF inbox_events LANGUAGE sql STABLE AS $$
    SELECT e.* FROM inbox_events e LEFT JOIN inbox_preferences p ON p.owner=account_id
    WHERE e.withdrawn_at IS NULL AND (e.texts<>'{}' OR e.topic='storage') AND (e.expires_at IS NULL OR e.expires_at>statement_timestamp())
      AND (e.owner IS NULL OR e.owner=account_id)
      AND (e.tier IS NULL OR EXISTS (SELECT FROM inbox_membership m WHERE m.owner=account_id
          AND m.tier=e.tier AND e.number>=m.first_number AND (m.last_number IS NULL OR e.number<=m.last_number)))
      AND (p.owner IS NULL OR e.topic IN ('storage','ticket') OR
          e.number>CASE WHEN e.topic='update' THEN p.updates ELSE p.announcements END)
      AND NOT EXISTS (SELECT FROM inbox_state s WHERE s.owner=account_id AND s.event=e.id AND s.deleted_at IS NOT NULL)
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION support_notify(t support_tickets, event_id uuid, action_name text) RETURNS void LANGUAGE plpgsql AS $$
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
 UPDATE inbox_clock SET last_number=last_number+1 RETURNING last_number INTO n;
 INSERT INTO inbox_events(number,topic,priority,ticket,ticket_event,owner,texts,expires_at)
 VALUES(n,'ticket','normal',t.id,event_id,t.owner,
 jsonb_build_object('zh',jsonb_build_object('title',zh,'summary','工单 #'||t.number),
 'en',jsonb_build_object('title',en,'summary','Ticket #'||t.number)),now()+interval '4320 hours')
 ON CONFLICT(ticket_event) DO NOTHING;
END $$;
-- +goose StatementEnd

-- Serialize quota checks in network, then principal order. Guest credentials
-- identify one ticket only. Their cookie is a separate daily budget key.
-- +goose StatementBegin
CREATE FUNCTION support_admit(person text,ip_key text,account_id uuid,operation text,amount int) RETURNS void LANGUAGE plpgsql AS $$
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
   IF n>=(CASE WHEN anon THEN 8 ELSE 30 END) OR total+amount>(CASE WHEN anon THEN 26214400 ELSE 104857600 END)
    OR (SELECT count(*) FROM support_files WHERE network=ip_key AND created_at>=start_day)>=120 THEN RAISE EXCEPTION 'support_upload_limit'; END IF;
 END IF;
 IF operation IN ('create','reopen') AND
 (SELECT count(*) FROM support_tickets WHERE owner=account_id AND kind='feedback' AND status IN ('open','in_progress','waiting'))>=5
 THEN RAISE EXCEPTION 'support_active'; END IF;
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION support_submit(account_id uuid,guest_key text,person text,ip_key text,new_id text,req jsonb)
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
   IF cardinality(att)>5 OR cmd NOT IN ('create','reply') THEN RAISE EXCEPTION 'support_invalid'; END IF;
   PERFORM 1 FROM support_files WHERE id=ANY(att) ORDER BY id FOR UPDATE;
   IF (SELECT count(*)<>cardinality(att) OR sum(bytes)>26214400 FROM support_files WHERE id=ANY(att)
      AND principal=principal_id AND ready AND NOT removing AND message IS NULL AND expires_at>clock_timestamp())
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
CREATE FUNCTION support_operate(key_id text,operator_id uuid,operator_name text,cmd text,req jsonb)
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
 IF cmd IN ('restrict','release') THEN
   IF t.owner IS NULL THEN RETURN 0; END IF;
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
 ELSIF cmd='category' THEN
   t.category:=req->>'category';extra:=jsonb_build_object('category',t.category);
 ELSIF cmd='link' THEN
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
  CASE WHEN cmd IN ('reply','wait','resolve','note','restrict') THEN txt END,NOT visible,extra) RETURNING id INTO note_id;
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
CREATE FUNCTION support_view(account_id uuid, guest_key text, staff boolean, req jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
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
  SELECT message,jsonb_agg(jsonb_build_object('id',id,'bytes',bytes,'mime',mime) ORDER BY created_at) AS attachments
  FROM support_files WHERE message IN (SELECT id FROM messages) GROUP BY message
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',h.id,'action',CASE WHEN NOT staff AND h.action='claim' THEN 'status' ELSE h.action END,
 'official',h.actor IS NOT NULL,'body',h.body,'status',h.status,'previous',h.previous,'at',h.occurred_at,'files',coalesce(f.attachments,'[]'))
 || CASE WHEN staff THEN jsonb_build_object('staff',h.actor_name,'actor',h.actor,'internal',h.internal,'detail',h.detail) ELSE '{}' END ORDER BY h.revision DESC),'[]')
 INTO rows_json FROM messages h LEFT JOIN files f ON f.message=h.id;
 RETURN meta||jsonb_build_object('history',rows_json-20,'more',jsonb_array_length(rows_json)>20);
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION support_stage(person text,ip_key text,account_id uuid, principal_id text,asset uuid,media text,amount int)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 PERFORM support_admit(person,ip_key,account_id,'upload',amount);
 INSERT INTO support_files(id,principal,budget_key,network,mime,bytes) VALUES(asset,principal_id,person,ip_key,media,amount);
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION support_sweep() RETURNS void LANGUAGE plpgsql AS $$
DECLARE l support_limits%ROWTYPE; t support_tickets%ROWTYPE;
BEGIN
 FOR l IN SELECT * FROM support_limits WHERE until_at<=now() ORDER BY until_at LIMIT 32 LOOP
    SELECT * INTO t FROM support_tickets WHERE id=l.ticket FOR UPDATE SKIP LOCKED;
    IF NOT FOUND THEN CONTINUE; END IF;
    DELETE FROM support_limits WHERE owner=l.owner AND since=l.since AND until_at<=now();
    IF FOUND THEN
      PERFORM support_notify(t,uuidv7(),'release');
    END IF;
 END LOOP;
 DELETE FROM support_files WHERE id IN (SELECT id FROM support_files WHERE removed AND message IS NULL AND created_at<now()-interval '24 hours' LIMIT 500);
 DELETE FROM support_requests WHERE (principal,token) IN
  (SELECT principal,token FROM support_requests WHERE created_at<now()-interval '7 days' LIMIT 500);
 UPDATE support_alerts SET completed_at=now(),error_code='exhausted' WHERE attempts>=5 AND completed_at IS NULL AND due_at<=now();
 IF (SELECT enabled FROM support_alert_config) THEN
  INSERT INTO support_alerts(ticket,kind,group_key,due_at)
   SELECT id,'idle','digest',date_trunc('hour',now(),'UTC')+interval '1 hour'
   FROM support_tickets idle_ticket WHERE status='open' AND created_at<=now()-interval '48 hours' AND assigned IS NULL
     AND NOT EXISTS(SELECT FROM support_alerts a WHERE a.ticket=idle_ticket.id AND a.kind='idle')
   ORDER BY created_at LIMIT 100 ON CONFLICT DO NOTHING;
 END IF;
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION support_alert_command(cmd text, expected bigint) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE c support_alert_config%ROWTYPE;
BEGIN
 SELECT * INTO c FROM support_alert_config FOR UPDATE;
 IF c.revision<>expected THEN RETURN 0; END IF;
 IF cmd='test' THEN
   IF NOT c.enabled OR c.last_test>clock_timestamp()-interval '5 minutes' THEN RETURN 0; END IF;
   INSERT INTO support_alerts(kind,group_key,due_at) VALUES('test','test',now());
 ELSIF cmd='disable' THEN
   UPDATE support_alerts SET completed_at=now(),error_code='disabled' WHERE completed_at IS NULL;
 ELSIF cmd<>'enable' THEN RETURN 0; END IF;
 UPDATE support_alert_config SET revision=revision+1,enabled=cmd<>'disable',
  last_test=CASE WHEN cmd='test' THEN now() ELSE last_test END;
 RETURN expected+1;
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION support_claim_alert() RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE k text; group_id uuid:=uuidv7(); info jsonb;
BEGIN
 PERFORM 1 FROM support_alert_config WHERE enabled AND (next_send IS NULL OR next_send<=now()) FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN NULL; END IF;
 UPDATE support_alerts SET completed_at=now(),error_code='obsolete'
 WHERE event IN (SELECT a.event FROM support_alerts a JOIN support_tickets t ON t.id=a.ticket
 WHERE a.completed_at IS NULL AND a.due_at<=now() AND (t.status IN ('resolved','cancelled','closed') OR
   a.kind='idle' AND (t.status<>'open' OR t.assigned IS NOT NULL) OR a.kind IN ('urgent','reply') AND t.priority>1) LIMIT 500);
 SELECT group_key INTO k FROM support_alerts WHERE due_at<=now() AND completed_at IS NULL AND attempts<5
 ORDER BY CASE WHEN group_key LIKE 'p0:%' THEN 0 WHEN group_key='digest' THEN 2 ELSE 1 END,due_at LIMIT 1;
 IF NOT FOUND THEN RETURN NULL; END IF;
 UPDATE support_alert_config SET next_send=now()+interval '2 seconds';
 WITH claimed AS (
  UPDATE support_alerts SET lease=group_id,attempts=attempts+1,due_at=now()+interval '2 minutes'
   WHERE event IN (SELECT event FROM support_alerts WHERE group_key=k AND completed_at IS NULL AND due_at<=now() AND attempts<5 ORDER BY due_at LIMIT 500)
  RETURNING ticket,kind
 )
 SELECT jsonb_build_object('lease',group_id,'kind',split_part(k,':',1),'count',count(*),
   'idle',count(*) FILTER(WHERE c.kind='idle'),'number',coalesce(min(t.number),0),'priority',coalesce(min(t.priority),2),
   'ticket',coalesce((array_agg(t.id ORDER BY t.number))[1],''),'category',coalesce((array_agg(t.category ORDER BY t.number))[1],''),
   'created',coalesce(to_char(min(t.created_at) AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI'),''))
 INTO info FROM claimed c LEFT JOIN support_tickets t ON t.id=c.ticket;
 RETURN info;
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION support_finish_alert(group_id uuid, failure text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 PERFORM 1 FROM support_alert_config FOR UPDATE;
 UPDATE support_alerts SET completed_at=CASE WHEN failure='' OR attempts>=5 THEN now() END,
   due_at=now()+CASE attempts WHEN 1 THEN interval '1 minute' WHEN 2 THEN interval '5 minutes'
          WHEN 3 THEN interval '15 minutes' ELSE interval '1 hour' END, error_code=nullif(failure,''),lease=NULL
 WHERE lease=group_id AND completed_at IS NULL;
 IF FOUND THEN
   UPDATE support_alert_config SET success_at=CASE WHEN failure='' THEN now() ELSE success_at END,
   failure_at=CASE WHEN failure<>'' THEN now() ELSE failure_at END,
   failure_code=CASE WHEN failure<>'' THEN failure ELSE failure_code END,
   next_send=CASE WHEN failure='limited' THEN now()+interval '1 minute' ELSE next_send END;
 END IF;
END $$;
-- +goose StatementEnd
