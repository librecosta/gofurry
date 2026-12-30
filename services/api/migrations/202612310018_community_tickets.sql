-- +goose Up
-- +goose StatementBegin
CREATE FUNCTION community_submit(person_id uuid, network_id text, entry text, req jsonb)
 RETURNS jsonb LANGUAGE plpgsql AS $function$
DECLARE request_id uuid:=(req->>'token')::uuid; fingerprint bytea:=sha256(convert_to(req::text,'UTF8'));
 seen support_requests; ticket_kind text:='submission'; category_name text:=req->>'kind'; identifier_key text:=nullif(req->>'identifier','');
 target text:=req->>'target'; existing text; entity community_targets; r community_reviews; t support_tickets; event_id uuid;
BEGIN
 IF person_id IS NULL OR request_id IS NULL OR length(req->>'body') NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'support_invalid'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('support-request:'||person_id,0));
 SELECT * INTO seen FROM support_requests WHERE principal=person_id::text AND token=request_id;
 IF FOUND THEN
   IF seen.intent<>fingerprint THEN RAISE EXCEPTION 'support_conflict'; END IF;
   RETURN jsonb_build_object('id',seen.ticket);
 END IF;
 IF req->>'action'='report' THEN
   ticket_kind:='review'; category_name:=req->>'category';
   SELECT v.* INTO r FROM community_reviews v JOIN community_authors a ON a.id=v.author
    JOIN community_targets x ON x.public_id=coalesce(v.site,v.game) AND (x.kind='site')=(v.site IS NOT NULL)
    WHERE v.id=req->>'id' AND v.status='published' AND v.body<>'' AND v.author<>person_id FOR UPDATE OF v;
   IF NOT FOUND THEN RAISE EXCEPTION 'support_missing'; END IF;
   SELECT a.id INTO existing FROM support_tickets a JOIN review_reports b ON b.ticket=a.id
    WHERE b.review=r.id AND a.owner=person_id AND a.status IN ('open','in_progress','waiting') LIMIT 1;
   IF existing IS NULL AND (SELECT count(*) FROM support_tickets WHERE owner=person_id AND kind='review'
    AND created_at>=date_trunc('day',now(),'UTC'))>=10 THEN RAISE EXCEPTION 'support_daily'; END IF;
 ELSE
   IF category_name IN ('site','game') THEN
     SELECT x.* INTO entity FROM community_targets x WHERE kind=category_name AND (
       kind='game' AND EXISTS(SELECT FROM game_sources WHERE game_id=x.id AND active AND platform_code='steam' AND external_key=identifier_key)
       OR kind='site' AND EXISTS(SELECT FROM site_addresses WHERE active AND site_id=x.id AND url=identifier_key)) LIMIT 1;
     IF FOUND THEN RETURN jsonb_build_object('duplicate',community_label(entity,req->>'locale')); END IF;
   ELSIF NOT EXISTS(SELECT FROM community_targets WHERE kind||'_fix'=category_name AND public_id=target) THEN
     RAISE EXCEPTION 'support_missing';
   END IF;
   existing:=submission_check(person_id,category_name,identifier_key,'');
 END IF;
 IF existing IS NULL THEN
   INSERT INTO support_tickets(id,owner,principal,network,kind,category,title,source)
    VALUES(entry,person_id,person_id::text,network_id,ticket_kind,category_name,req->>'title','main') RETURNING * INTO t;
   IF ticket_kind='submission' THEN
     INSERT INTO submissions(ticket,kind,identifier,site_name,rating,site,game,correction,reference,credit)
      VALUES(entry,category_name,identifier_key,nullif(req->>'name',''),nullif(req->>'rating',''),
       CASE WHEN category_name='site_fix' THEN target END,CASE WHEN category_name='game_fix' THEN target END,
       nullif(req->>'category',''),nullif(req->>'reference',''),(req->>'credit')::boolean);
     INSERT INTO community_preferences(owner,credit) VALUES(person_id,(req->>'credit')::boolean)
      ON CONFLICT(owner) DO UPDATE SET credit=excluded.credit;
   ELSE
     INSERT INTO review_reports VALUES(entry,r.id,r.revision,r.body);
   END IF;
   INSERT INTO support_history(ticket,revision,action,body,status) VALUES(entry,1,'create',req->>'body','open') RETURNING id INTO event_id;
   INSERT INTO support_alerts(event,ticket,kind,group_key,due_at)
     SELECT event_id,entry,'create','digest',date_trunc('hour',now(),'UTC')+interval '1 hour' FROM support_alert_config WHERE enabled;
 END IF;
 INSERT INTO support_requests VALUES(person_id::text,request_id,fingerprint,coalesce(existing,entry),now());
 RETURN jsonb_build_object('id',coalesce(existing,entry),'existing',existing IS NOT NULL);
END
$function$;
-- +goose StatementEnd
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.support_operate(key_id text, operator_id uuid, operator_name text, cmd text, req jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
AS $function$
DECLARE t support_tickets%ROWTYPE; prev text; visible boolean; txt text:=nullif(req->>'body',''); note_id uuid;
 stamp timestamptz:=clock_timestamp(); extra jsonb:='{}'; old_priority int; deadline timestamptz;
BEGIN
 IF cmd IN ('restrict','release') THEN
   PERFORM pg_advisory_xact_lock(hashtextextended('ticket-user:'||owner::text,0)) FROM support_tickets WHERE id=key_id AND owner IS NOT NULL;
 END IF;
 SELECT * INTO t FROM support_tickets WHERE id=key_id FOR UPDATE;
 IF NOT FOUND OR t.revision IS DISTINCT FROM (req->>'revision')::bigint THEN RETURN 0; END IF;
 prev:=t.status;old_priority:=t.priority;
 IF t.kind='submission' AND cmd IN ('accept','reject','duplicate','amend','revoke') THEN
   extra:=submission_decide(t,cmd,req);
   txt:=coalesce(txt,CASE cmd WHEN 'accept' THEN '投稿已采纳 · Accepted' WHEN 'reject' THEN '投稿未采纳 · Declined'
     WHEN 'duplicate' THEN '重复投稿 · Duplicate' WHEN 'amend' THEN '关联内容已修正 · Links updated' ELSE '贡献已撤销 · Credit revoked' END);
   t.status:='resolved'; t.resolved_at:=stamp; t.closed_at:=NULL; t.result:=txt;
 ELSIF t.kind='submission' AND (cmd='resolve' OR cmd='close' AND prev<>'resolved') THEN RETURN 0;
 ELSIF cmd IN ('govern','govern-owner') THEN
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
 visible:=cmd IN ('accept','reject','duplicate','amend','revoke','reply','wait','resolve','close','reopen') OR t.status<>prev;
 UPDATE support_tickets SET status=t.status,assigned=t.assigned,priority=t.priority,category=t.category,related=t.related,
    revision=revision+1,public_revision=public_revision+visible::int,updated_at=stamp,
    activity_at=CASE WHEN visible THEN stamp ELSE activity_at END,
    last_reply_at=CASE WHEN cmd IN ('accept','reject','duplicate','amend','revoke','reply','wait','resolve') THEN stamp ELSE last_reply_at END,
    unread=unread OR (visible AND cmd<>'claim'),result=t.result,closed_at=t.closed_at,resolved_at=t.resolved_at
 WHERE id=t.id RETURNING * INTO t;
 INSERT INTO support_history(ticket,revision,actor,actor_name,action,previous,status,body,internal,detail)
 VALUES(t.id,t.revision,operator_id,operator_name,cmd,prev,t.status,
  CASE WHEN cmd IN ('accept','reject','duplicate','amend','revoke','reply','wait','resolve','note','restrict','govern','govern-owner') THEN txt END,NOT visible,extra) RETURNING id INTO note_id;
 PERFORM support_notify(t,note_id,cmd);
 IF t.priority<=1 AND old_priority>t.priority AND t.status NOT IN ('resolved','closed','cancelled') THEN
   UPDATE support_alerts SET completed_at=stamp,error_code='superseded'
    WHERE ticket=t.id AND kind IN ('create','urgent') AND completed_at IS NULL AND lease IS NULL;
   INSERT INTO support_alerts(event,ticket,kind,group_key,due_at)
    SELECT note_id,t.id,'urgent','p'||t.priority||':'||coalesce(t.related,t.id),stamp FROM support_alert_config WHERE enabled;
 END IF;
 RETURN t.revision;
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
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.support_notify(t support_tickets, event_id uuid, action_name text)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
DECLARE n bigint; zh text; en text;
BEGIN
 IF t.owner IS NULL THEN RETURN; END IF;
 SELECT v.zh,v.en INTO zh,en FROM (VALUES
 ('accept','你的投稿已采纳','Submission accepted'),
 ('reject','你的投稿未采纳','Submission declined'),
 ('duplicate','你的投稿与已有内容重复','Duplicate submission'),
 ('revoke','你的贡献已撤销','Contribution revoked'),
 ('amend','贡献关联已修正','Contribution links corrected'),
 ('reply','官方已回复你的工单','New official reply'),
 ('wait','工单需要你补充信息','More information requested'),
 ('resolve','你的工单已解决','Ticket resolved'),
 ('close','你的工单已关闭','Ticket closed'),
 ('reopen','你的工单已重新打开','Ticket reopened'),
 ('restrict','普通反馈提交已受限','Feedback submissions restricted'),
 ('release','普通反馈提交已恢复','Feedback submissions restored')
 ) v(k,zh,en) WHERE v.k=action_name;
 IF NOT FOUND THEN RETURN; END IF;
 IF action_name='wait' AND t.kind='submission' THEN zh:='投稿需要你补充信息';en:='More information needed for your submission'; END IF;
 IF action_name='resolve' AND t.kind='report' THEN zh:='你的举报已有处理结果';en:='Your report has been reviewed'; END IF;
 IF action_name='resolve' AND t.kind='appeal' THEN zh:='你的申诉已有处理结果';en:='Your appeal has been reviewed'; END IF;
 UPDATE inbox_clock SET last_number=last_number+1 RETURNING last_number INTO n;
 INSERT INTO inbox_events(number,topic,priority,ticket,ticket_event,owner,texts,expires_at)
 VALUES(n,'ticket','normal',t.id,event_id,t.owner,
 jsonb_build_object('zh',jsonb_build_object('title',zh,'summary','工单 #'||t.number),
 'en',jsonb_build_object('title',en,'summary','Ticket #'||t.number)),now()+interval '4320 hours')
 ON CONFLICT(ticket_event) DO NOTHING;
END $function$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION community_submit;
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.support_operate(key_id text, operator_id uuid, operator_name text, cmd text, req jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
AS $function$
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
END $function$;
-- +goose StatementEnd
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.support_notify(t support_tickets, event_id uuid, action_name text)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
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
END $function$;
-- +goose StatementEnd
