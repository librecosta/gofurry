-- +goose Up
-- review_change checks for a moderation reason on prior deletions. An edit
-- clears the previous reason and re-enters the queue. Preserve that hold
-- when an author deletes the replacement before a moderator can decide.
-- +goose StatementBegin
CREATE FUNCTION retain_review_hold() RETURNS trigger LANGUAGE plpgsql AS $function$
BEGIN
 NEW.explanation := 'Deleted during moderation';
 RETURN NEW;
END
$function$;
-- +goose StatementEnd
CREATE TRIGGER review_hold BEFORE UPDATE OF status ON community_reviews FOR EACH ROW
 WHEN (OLD.status IN ('pending','hidden','rejected') AND NEW.status='deleted' AND NEW.explanation='')
 EXECUTE FUNCTION retain_review_hold();

-- +goose Down
DROP TRIGGER review_hold ON community_reviews;
DROP FUNCTION retain_review_hold();
