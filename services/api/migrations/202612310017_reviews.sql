-- +goose Up
CREATE TABLE community_reviews (
 id text PRIMARY KEY CHECK (id ~ '^[0-9a-hjkmnp-tv-z]{16}$'),
 author uuid REFERENCES users ON DELETE SET NULL,
 site text REFERENCES sites(public_id) ON DELETE CASCADE,
 game text REFERENCES games(public_id) ON DELETE CASCADE,
 positive boolean NOT NULL,
 body text NOT NULL CHECK (length(body)<=2000),
 spoiler boolean NOT NULL DEFAULT false,
 status text NOT NULL CHECK(status IN ('published','pending','hidden','rejected','deleted')),
 explanation text NOT NULL DEFAULT '',
 revision bigint NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),
 edited_at timestamptz,
 CHECK (num_nonnulls(site,game)=1 AND (NOT spoiler OR (game IS NOT NULL AND body<>'')))
);
CREATE UNIQUE INDEX review_by_site ON community_reviews(author,site) WHERE site IS NOT NULL AND status<>'deleted';
CREATE UNIQUE INDEX review_by_game ON community_reviews(author,game) WHERE game IS NOT NULL AND status<>'deleted';
CREATE INDEX review_target ON community_reviews((coalesce(site,game)),created_at DESC,id DESC) WHERE status='published';
CREATE INDEX review_personal ON community_reviews(author,created_at DESC,id DESC) WHERE status<>'deleted';
CREATE INDEX review_queue ON community_reviews(status,created_at DESC,id DESC);

CREATE TABLE review_likes (
 review text REFERENCES community_reviews ON DELETE CASCADE,
 person uuid REFERENCES users ON DELETE CASCADE,
 PRIMARY KEY(review,person)
);
CREATE INDEX review_liker ON review_likes(person);
CREATE TABLE review_reports (
 ticket text PRIMARY KEY REFERENCES support_tickets,
 review text REFERENCES community_reviews ON DELETE SET NULL,
 revision bigint NOT NULL,
 excerpt text NOT NULL
);
CREATE INDEX reported_review ON review_reports(review);
CREATE TABLE community_rules (
 id text PRIMARY KEY,
 term text NOT NULL UNIQUE CHECK (length(term) BETWEEN 1 AND 100),
 effect text NOT NULL CHECK(effect IN ('pending','rejected')),
 enabled boolean NOT NULL,
 revision bigint NOT NULL DEFAULT 1
);
CREATE TABLE community_limits (
 person uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
 reason text NOT NULL,
 until_at timestamptz,
 revision bigint NOT NULL
);
CREATE TABLE review_actions (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 actor uuid NOT NULL, subject text NOT NULL, command text NOT NULL, reason text NOT NULL,
 revision bigint NOT NULL, occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE VIEW visible_reviews AS
 SELECT r.* FROM community_reviews r JOIN community_authors a ON a.id=r.author
 WHERE r.status='published';

-- +goose StatementBegin
CREATE FUNCTION review_change(person_id uuid, entry text, req jsonb)
 RETURNS jsonb LANGUAGE plpgsql AS $function$
DECLARE r community_reviews; cmd text:=req->>'action'; txt text:=req->>'body'; verdict text:='published';
 desired boolean:=(req->>'positive')::boolean; reveal boolean:=(req->>'spoiler')::boolean;
 is_site boolean:=req->>'kind'='site'; target text:=req->>'target'; expected bigint:=(req->>'revision')::bigint;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('community:'||person_id,0));
 IF cmd<>'delete' AND EXISTS(SELECT FROM community_limits l WHERE l.person=person_id AND (until_at IS NULL OR until_at>now()))
  THEN RAISE EXCEPTION 'support_limited'; END IF;
 IF NOT EXISTS(SELECT FROM community_targets WHERE kind=req->>'kind' AND public_id=target) THEN RAISE EXCEPTION 'support_missing'; END IF;
 IF cmd='like' THEN
   SELECT * INTO r FROM community_reviews WHERE id=req->>'id' AND status='published' AND body<>'' AND author<>person_id
    AND coalesce(site,game)=target AND (site IS NOT NULL)=is_site FOR UPDATE;
   IF NOT FOUND OR NOT EXISTS(SELECT FROM community_authors WHERE id=r.author) THEN RAISE EXCEPTION 'support_missing'; END IF;
   IF (req->>'liked')::boolean THEN
     INSERT INTO review_likes VALUES(r.id,person_id) ON CONFLICT DO NOTHING;
     IF FOUND AND coalesce((SELECT likes FROM community_preferences WHERE owner=r.author),true) THEN
       PERFORM community_notice(r.author,r.id,'like:'||r.id||':'||person_id,'有人赞了你的评测','Someone liked your review');
     END IF;
   ELSE DELETE FROM review_likes WHERE review=r.id AND person=person_id;
   END IF;
   RETURN jsonb_build_object('id',r.id);
 END IF;
 SELECT * INTO r FROM community_reviews WHERE author=person_id AND status<>'deleted'
   AND coalesce(site,game)=target AND (site IS NOT NULL)=is_site FOR UPDATE;
 IF cmd='delete' THEN
   IF r.id IS NULL OR r.id<>req->>'id' OR expected<>r.revision THEN RAISE EXCEPTION 'support_conflict'; END IF;
   UPDATE community_reviews SET status='deleted',revision=revision+1 WHERE id=r.id;
   DELETE FROM review_likes WHERE review=r.id;
   RETURN jsonb_build_object('id',r.id);
 END IF;
 IF desired IS NULL OR txt IS NULL OR length(txt)>2000 OR (reveal AND (is_site OR txt='')) THEN RAISE EXCEPTION 'support_invalid'; END IF;
 IF r.id IS NOT NULL AND r.positive=desired AND r.body=txt AND r.spoiler=reveal AND (req->>'id' IN ('',r.id)) THEN
   RETURN jsonb_build_object('id',r.id,'status',r.status);
 END IF;
 IF coalesce(r.revision,0)<>expected OR coalesce(r.id,'')<>req->>'id' THEN RAISE EXCEPTION 'support_conflict'; END IF;
 IF r.status IN ('hidden','rejected','pending') OR EXISTS(SELECT FROM community_reviews WHERE author=person_id AND status='deleted'
    AND explanation<>'' AND coalesce(site,game)=target AND (site IS NOT NULL)=is_site)
    THEN verdict:='pending'; END IF;
 SELECT coalesce((SELECT effect FROM community_rules WHERE enabled AND position(term in lower(txt))>0
    ORDER BY effect DESC LIMIT 1),verdict) INTO verdict;
 IF r.id IS NULL THEN
   INSERT INTO community_reviews(id,author,site,game,positive,body,spoiler,status)
   VALUES(entry,person_id,CASE WHEN is_site THEN target END,CASE WHEN NOT is_site THEN target END,desired,txt,reveal,verdict) RETURNING * INTO r;
 ELSE
   UPDATE community_reviews SET positive=desired,body=txt,spoiler=reveal,status=verdict,explanation='',revision=revision+1,edited_at=now()
   WHERE id=r.id RETURNING * INTO r;
   IF txt='' THEN DELETE FROM review_likes WHERE review=r.id; END IF;
 END IF;
 IF verdict='rejected' THEN PERFORM community_notice(person_id,r.id,NULL,'评价未通过内容检查','Review declined by content checks'); END IF;
 RETURN jsonb_build_object('id',r.id,'status',verdict);
END
$function$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION review_change;
DROP VIEW visible_reviews;
DROP TABLE review_actions,community_limits,community_rules,review_reports,review_likes,community_reviews;
