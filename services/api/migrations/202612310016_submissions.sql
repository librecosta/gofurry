-- +goose Up
CREATE TABLE submissions (
 ticket text PRIMARY KEY REFERENCES support_tickets,
 kind text NOT NULL CHECK (kind IN ('site','game','site_fix','game_fix')),
 identifier text CHECK (length(identifier) BETWEEN 1 AND 2048),
 site_name text CHECK (length(site_name)<=150),
 rating text CHECK (rating IN ('sfw','nsfw','unknown')),
 site text REFERENCES sites(public_id) ON DELETE SET NULL,
 game text REFERENCES games(public_id) ON DELETE SET NULL,
 correction text,
 reference text CHECK (length(reference)<=2048),
 credit boolean NOT NULL DEFAULT false,
 outcome text NOT NULL DEFAULT 'pending' CHECK (outcome IN ('pending','accepted','rejected','duplicate','withdrawn','revoked')),
 accepted_at timestamptz,
 CHECK ((outcome='accepted')=(accepted_at IS NOT NULL)),
 CHECK ((kind IN ('site','game'))=(identifier IS NOT NULL AND rating IS NOT NULL)),
 CHECK (kind='site' OR site_name IS NULL),
 CHECK (site IS NULL OR kind='site_fix'),
 CHECK (game IS NULL OR kind='game_fix'),
 CHECK ((kind IN ('site_fix','game_fix'))=(correction IS NOT NULL)),
 CHECK (correction IN ('description','taxonomy','rating','other') OR
   kind='site_fix' AND correction IN ('url','status') OR
   kind='game_fix' AND correction IN ('characters','release','media'))
);
CREATE INDEX submission_candidates ON submissions(kind,identifier) WHERE outcome='pending';
-- An accepted ticket is the contribution. Links never multiply it.
CREATE TABLE contribution_links (
 ticket text NOT NULL REFERENCES submissions,
 site text REFERENCES sites(public_id) ON DELETE CASCADE,
 game text REFERENCES games(public_id) ON DELETE CASCADE,
 CHECK (num_nonnulls(site,game)=1),
 UNIQUE NULLS NOT DISTINCT(ticket,site,game)
);
CREATE INDEX contribution_sites ON contribution_links(site) WHERE site IS NOT NULL;
CREATE INDEX contribution_games ON contribution_links(game) WHERE game IS NOT NULL;

-- +goose StatementBegin
CREATE FUNCTION submission_check(person uuid, category_name text, identifier_key text, except_ticket text)
 RETURNS text LANGUAGE plpgsql AS $function$
DECLARE existing text;
BEGIN
 IF person IS NULL THEN RAISE EXCEPTION 'support_missing'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('submission:'||person,0));
 IF identifier_key IS NOT NULL THEN
  SELECT t.id INTO existing FROM support_tickets t JOIN submissions s ON s.ticket=t.id
  WHERE t.owner=person AND s.outcome='pending' AND s.kind=category_name AND s.identifier=identifier_key AND t.id<>except_ticket LIMIT 1;
  IF FOUND THEN RETURN existing; END IF;
 END IF;
 IF (SELECT count(*) FROM support_tickets WHERE owner=person AND kind='submission'
     AND status IN ('open','in_progress','waiting') AND id<>except_ticket)>=5 THEN RAISE EXCEPTION 'support_active'; END IF;
 RETURN NULL;
END
$function$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION submission_transition() RETURNS trigger LANGUAGE plpgsql AS $function$
DECLARE s submissions;
BEGIN
 SELECT * INTO STRICT s FROM submissions WHERE ticket=NEW.id;
 IF NEW.status IN ('closed','cancelled') AND s.outcome='pending' THEN
   UPDATE submissions SET outcome='withdrawn' WHERE ticket=NEW.id;
 ELSIF OLD.status IN ('resolved','closed','cancelled') AND NEW.status IN ('open','in_progress','waiting') THEN
   IF s.outcome IN ('accepted','revoked') OR submission_check(NEW.owner,s.kind,s.identifier,NEW.id) IS NOT NULL THEN
     RAISE EXCEPTION 'support_conflict';
   END IF;
   UPDATE submissions SET outcome='pending' WHERE ticket=NEW.id;
 END IF;
 RETURN NEW;
END
$function$;
-- +goose StatementEnd
CREATE TRIGGER submission_status BEFORE UPDATE OF status ON support_tickets
 FOR EACH ROW WHEN (NEW.kind='submission' AND OLD.status<>NEW.status) EXECUTE FUNCTION submission_transition();

-- +goose StatementBegin
CREATE FUNCTION submission_decide(t support_tickets, cmd text, req jsonb)
 RETURNS jsonb LANGUAGE plpgsql AS $function$
DECLARE s submissions; target_ids text[]; is_site boolean; before_links jsonb;
BEGIN
 SELECT * INTO STRICT s FROM submissions WHERE ticket=t.id FOR UPDATE;
 IF t.owner IS NULL OR (cmd IN ('amend','revoke') AND (s.outcome<>'accepted' OR nullif(btrim(req->>'reason'),'') IS NULL))
   OR (cmd IN ('accept','reject','duplicate') AND (s.outcome<>'pending' OR t.status NOT IN ('open','in_progress','waiting')))
   THEN RAISE EXCEPTION 'support_conflict'; END IF;
 SELECT jsonb_agg(coalesce(site,game) ORDER BY coalesce(site,game)) INTO before_links FROM contribution_links WHERE ticket=t.id;
 DELETE FROM contribution_links WHERE ticket=t.id;
 IF cmd IN ('accept','amend') THEN
   is_site:=s.kind IN ('site','site_fix');
   SELECT array_agg(DISTINCT v ORDER BY v) INTO target_ids FROM jsonb_array_elements_text(req->'targets') v;
   IF coalesce(cardinality(target_ids),0) NOT BETWEEN 1 AND 50 OR
      (s.kind LIKE '%_fix' AND NOT coalesce(coalesce(s.site,s.game)=ANY(target_ids),false))
      THEN RAISE EXCEPTION 'support_invalid'; END IF;
   INSERT INTO contribution_links(ticket,site,game)
    SELECT t.id,public_id,NULL FROM sites WHERE is_site AND public_id=ANY(target_ids) AND status<>'archived'
    UNION ALL SELECT t.id,NULL,public_id FROM games WHERE NOT is_site AND public_id=ANY(target_ids) AND status<>'archived';
   IF (SELECT count(*) FROM contribution_links WHERE ticket=t.id)<>cardinality(target_ids) THEN RAISE EXCEPTION 'support_invalid'; END IF;
 END IF;
 UPDATE submissions SET outcome=CASE cmd WHEN 'accept' THEN 'accepted' WHEN 'reject' THEN 'rejected'
    WHEN 'duplicate' THEN 'duplicate' WHEN 'revoke' THEN 'revoked' ELSE outcome END,
    accepted_at=CASE cmd WHEN 'accept' THEN now() WHEN 'amend' THEN accepted_at END
 WHERE ticket=t.id;
 RETURN jsonb_build_object('before',before_links,'targets',target_ids,'reason',req->>'reason');
END
$function$;
-- +goose StatementEnd

-- +goose Down
DROP TRIGGER submission_status ON support_tickets;
DROP FUNCTION submission_transition,submission_check,submission_decide;
DROP TABLE contribution_links,submissions;
