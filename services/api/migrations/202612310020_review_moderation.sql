-- +goose Up
-- +goose StatementBegin
CREATE FUNCTION community_manage_list(req jsonb)
 RETURNS jsonb LANGUAGE plpgsql STABLE AS $function$
DECLARE records jsonb; term text:=coalesce(req->>'q',''); section text:=req->>'section';
 skip_rows int:=(req->>'page')::int*20;
BEGIN
 IF section IN ('site','game') THEN
   SELECT jsonb_agg(x) INTO records FROM (
    SELECT public_id AS id,slug,status FROM sites s WHERE section='site' AND status<>'archived'
     AND (s.public_id=term OR position(lower(term) in lower(slug))>0 OR EXISTS(SELECT FROM site_localizations WHERE site_id=s.id AND position(lower(term) in lower(name))>0)
      OR EXISTS(SELECT FROM site_addresses WHERE site_id=s.id AND url=term))
    UNION ALL
    SELECT public_id,slug,status FROM games g WHERE section='game' AND status<>'archived'
     AND (g.public_id=term OR position(lower(term) in lower(slug))>0 OR EXISTS(SELECT FROM game_localizations WHERE game_id=g.id AND position(lower(term) in lower(name))>0)
      OR EXISTS(SELECT FROM game_sources WHERE game_id=g.id AND platform_code='steam' AND external_key=term))
    ORDER BY id LIMIT 21 OFFSET skip_rows
   ) x;
 ELSIF section='rules' THEN
   SELECT jsonb_agg(x) INTO records FROM (SELECT * FROM community_rules ORDER BY term LIMIT 21 OFFSET skip_rows) x;
 ELSE
   SELECT jsonb_agg(x) INTO records FROM (
    SELECT r.id,r.body,r.status,r.created_at,r.spoiler,r.positive,r.explanation,r.revision,
      r.site,r.game,coalesce(s.slug,g.slug) AS slug,u.uid,u.display_name AS name,
      coalesce(l.revision,0) AS limit_revision, l.until_at,l.reason,
      (l.person IS NOT NULL AND (l.until_at IS NULL OR l.until_at>now())) AS limited
    FROM community_reviews r LEFT JOIN users u ON u.id=r.author LEFT JOIN community_limits l ON l.person=u.id
    LEFT JOIN sites s ON s.public_id=r.site LEFT JOIN games g ON g.public_id=r.game
    WHERE (coalesce(req->>'status','')='' OR r.status=req->>'status')
     AND (term='' OR term IN (r.id,u.uid::text,r.site,r.game) OR position(lower(term) in lower(r.body))>0)
    ORDER BY (r.id=term) DESC,r.created_at DESC,r.id LIMIT 21 OFFSET skip_rows
   ) x;
 END IF;
 RETURN jsonb_build_object('items',coalesce(records-20,'[]'),'more',coalesce(jsonb_array_length(records)>20,false));
END
$function$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION community_manage(entry text, operator_id uuid, cmd text, req jsonb)
 RETURNS bigint LANGUAGE plpgsql AS $function$
DECLARE expected bigint:=(req->>'revision')::bigint; message text:=req->>'reason'; next_rev bigint;
 r community_reviews; new_status text; dest uuid; until_time timestamptz;
BEGIN
 IF cmd='rule' THEN
   IF expected=0 THEN
     INSERT INTO community_rules(id,term,effect,enabled) VALUES(entry,lower(req->>'term'),req->>'effect',(req->>'enabled')::boolean)
       ON CONFLICT DO NOTHING RETURNING revision INTO next_rev;
   ELSE
     UPDATE community_rules SET enabled=(req->>'enabled')::boolean,effect=req->>'effect',revision=revision+1
       WHERE id=entry AND revision=expected RETURNING revision INTO next_rev;
   END IF;
   message:=(req->>'effect')||':'||(req->>'enabled');
 ELSIF cmd IN ('limit','restore') THEN
   SELECT author INTO dest FROM community_reviews WHERE id=entry;
   IF dest IS NULL THEN RETURN 0; END IF;
   PERFORM pg_advisory_xact_lock(hashtextextended('community:'||dest,0));
   until_time:=CASE WHEN cmd='restore' THEN now() WHEN req->>'duration'='day' THEN now()+interval '1 day'
     WHEN req->>'duration'='week' THEN now()+interval '7 days' END;
   IF expected=0 AND cmd='limit' THEN
    INSERT INTO community_limits VALUES(dest,message,until_time,1) ON CONFLICT DO NOTHING RETURNING revision INTO next_rev;
   ELSE
    UPDATE community_limits SET reason=message,until_at=until_time,revision=revision+1
      WHERE person=dest AND revision=expected RETURNING revision INTO next_rev;
   END IF;
   IF next_rev IS NOT NULL THEN
    PERFORM community_notice(dest,entry,NULL,CASE WHEN cmd='restore' THEN '社区互动已恢复' ELSE '社区互动已受限' END,
      CASE WHEN cmd='restore' THEN 'Community access restored' ELSE 'Community access limited' END);
   END IF;
 ELSE
   new_status:=CASE cmd WHEN 'publish' THEN 'published' WHEN 'reject' THEN 'rejected' WHEN 'hide' THEN 'hidden' WHEN 'delete' THEN 'deleted' END;
   UPDATE community_reviews SET status=new_status,revision=revision+1,explanation=message
    WHERE id=entry AND revision=expected AND status NOT IN ('deleted',new_status) RETURNING * INTO r;
   IF NOT FOUND THEN RETURN 0; END IF;
   next_rev:=r.revision;
   IF cmd='delete' THEN DELETE FROM review_likes WHERE review=entry; END IF;
   PERFORM community_notice(r.author,entry,NULL,CASE cmd WHEN 'publish' THEN '评价审核通过' WHEN 'reject' THEN '评价审核未通过'
    WHEN 'hide' THEN '评价已隐藏' ELSE '评价已移除' END,
    CASE cmd WHEN 'publish' THEN 'Review approved' WHEN 'reject' THEN 'Review declined'
    WHEN 'hide' THEN 'Review hidden' ELSE 'Review removed' END);
 END IF;
 IF next_rev IS NULL THEN RETURN 0; END IF;
 INSERT INTO review_actions(actor,subject,command,reason,revision) VALUES(operator_id,entry,cmd,message,next_rev);
 RETURN next_rev;
END
$function$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION community_manage,community_manage_list;
