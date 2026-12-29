-- Verify the data-bearing upgrade before allowing a fresh application to use it.
\set ON_ERROR_STOP on
DO $$
DECLARE s gallery_shares;
BEGIN
 SELECT * INTO STRICT s FROM gallery_shares WHERE title='migration' FOR UPDATE;
 IF share_synced(s) OR s.visits<>13 OR s.downloads<>7 OR s.download<>'view'
 OR NOT EXISTS (SELECT FROM share_items m JOIN gallery_images i ON m.image=i.id AND i.content_id=m.pinned
 JOIN gallery_uploads u ON u.content_id=i.content_id AND u.user_id=i.user_id
 WHERE m.link=s.id AND u.state='confirmed' AND gallery_proven(u.resources,i.resources))
 OR to_regclass('gallery_pending_owner') IS NULL OR to_regclass('gallery_pending_expiry') IS NULL THEN
  RAISE EXCEPTION 'incorrect migration state';
 END IF;
 PERFORM share_sync(s,share_capacity(s),false);
 IF NOT share_synced(s) OR (SELECT count(*) FROM share_items WHERE link=s.id AND present)<>1 THEN
  RAISE EXCEPTION 'legacy link did not synchronize';
 END IF;
END $$;
