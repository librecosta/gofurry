//go:build integration

package account

import (
	"os"
	"strings"
	"testing"
)

// Exercise the real previous schema in a rollback-only namespace of the
// disposable integration database, including jobs whose profile is gone.
func TestStorageUpgrade(t *testing.T) {
	pool := maintenance(t)
	ctx := t.Context()
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	run := func(s string) {
		t.Helper()
		if _, err := tx.Exec(ctx, s); err != nil {
			t.Fatal(err)
		}
	}
	up := func(name string) {
		t.Helper()
		b, err := os.ReadFile("../../migrations/" + name + ".sql")
		if err != nil {
			t.Fatal(err)
		}
		sql, _, _ := strings.Cut(string(b), "-- +goose Down")
		run(sql)
	}
	run(`CREATE SCHEMA storage_upgrade;
 SET LOCAL search_path TO storage_upgrade;
 CREATE TABLE account_lifecycle(id uuid PRIMARY KEY DEFAULT uuidv7());
 CREATE TABLE users(id uuid PRIMARY KEY, membership_tier text NOT NULL);
 INSERT INTO account_lifecycle DEFAULT VALUES;
 INSERT INTO users SELECT id,'go' FROM account_lifecycle;`)
	for _, name := range []string{"202612230002_gallery_folders", "202612230003_gallery_storage", "202612230004_gallery_cleanup", "202612230005_gallery_pages", "202612260001_gallery_organization", "202612280001_gallery_folder_order"} {
		up(name)
	}
	run(`INSERT INTO gallery_folders(user_id,name) SELECT id,'album' FROM users;
 INSERT INTO gallery_uploads(id,image_id,user_id,folder_id,original_filename,resources,environment,issued_at,expires_at,confirm_before)
 SELECT uuidv7(),img,user_id,id,n::text, jsonb_object_agg(variant,jsonb_build_object('key','gallery/'||user_id||'/'||img||'/'||variant||'.webp',
 'mime','image/webp','bytes',n*10,'width',1,'height',1,'sha256',repeat(n::text,64))),
 'development',now(),now()+interval '15 minutes',now()+interval '30 minutes'
 FROM (SELECT uuidv7() AS img,f.user_id,f.id,n FROM gallery_folders f CROSS JOIN generate_series(1,4)n) t
 CROSS JOIN unnest(ARRAY['original','thumbnail','preview'])variant GROUP BY img,user_id,id,n;
 INSERT INTO gallery_images(id,user_id,folder_id,original_filename,resources)
 SELECT image_id,user_id,folder_id,original_filename,resources FROM gallery_uploads WHERE original_filename='1';
 UPDATE gallery_uploads SET state='confirmed' WHERE original_filename='1';
 UPDATE gallery_uploads SET state='cancelled' WHERE original_filename='3';
 UPDATE gallery_uploads SET state='expired' WHERE original_filename='4';
 INSERT INTO gallery_tags(user_id,name) SELECT id,'tag' FROM users;
 INSERT INTO gallery_image_tags SELECT i.user_id,i.id,t.id FROM gallery_images i JOIN gallery_tags t USING(user_id);
 WITH gone AS (INSERT INTO account_lifecycle DEFAULT VALUES RETURNING id)
 INSERT INTO gallery_cleanup(image_id,user_id,environment,original_mime,next_attempt,swept)
 SELECT uuidv7(),id,'development','image/jpeg',now(),true FROM gone;
 CREATE TABLE before_keys AS SELECT id,resources FROM gallery_images;
 CREATE TABLE before_cleanup AS SELECT image_id,swept FROM gallery_cleanup;`)
	up("202612280002_account_storage")
	up("202612280003_gallery_content")
	up("202612280004_gallery_lifecycle")
	up("202612290001_trash_order")
	up("202612290002_manifest_lookup")
	var ok bool
	err = tx.QueryRow(ctx, `SELECT (SELECT count(*)=4 AND bool_and(image_id=content_id) FROM gallery_uploads)
 AND (SELECT count(*)=3 FROM gallery_cleanup c JOIN before_cleanup b ON c.content_id=b.image_id AND c.swept=b.swept)
 AND (SELECT count(*)=1 FROM gallery_images i JOIN before_keys b USING(id,resources)
 JOIN gallery_folders f ON f.id=i.folder_id JOIN gallery_image_tags t ON t.image_id=i.id
 JOIN gallery_uploads g ON g.content_id=i.content_id AND g.state='confirmed' WHERE i.id=i.content_id AND i.trash_id IS NULL AND i.pending_since IS NULL AND f.trash_id IS NULL)
 AND (SELECT used_bytes=10 AND reserved_bytes=20 AND uploaded_files=0 AND uploaded_bytes=0 AND membership_tier='go' FROM user_storage JOIN users ON users.id=user_id)
 AND NOT EXISTS (SELECT FROM storage_overages)`).Scan(&ok)
	if err != nil || !ok {
		t.Fatal("migration changed data", err)
	}
	run(`INSERT INTO gallery_images(id,content_id,user_id,folder_id,original_filename,resources)
 SELECT image_id,content_id,user_id,folder_id,original_filename,resources FROM gallery_uploads WHERE state='pending';
 UPDATE gallery_uploads SET state='confirmed' WHERE state='pending'`)
	if err := tx.QueryRow(ctx, "SELECT used_bytes=30 AND reserved_bytes=0 AND uploaded_bytes=20 AND uploaded_files=1 FROM user_storage").Scan(&ok); err != nil || !ok {
		t.Fatal("migrated pending settlement", err)
	}
	run(`UPDATE user_storage SET used_bytes=16000000000;
 UPDATE storage_reminders SET visible_at=now(),attempts=10,blocked_reason='no_mail_provider',retry_at=now() WHERE day_number=0;`)
	up("202612290004_storage_email")
	if err := tx.QueryRow(ctx, `SELECT count(distinct message_id)=7 AND count(email_accepted_at)=0
 AND count(*) FILTER (WHERE mail_state='cancelled' AND visible_at IS NOT NULL AND attempts=0 AND retry_at IS NULL)=1
 AND count(*) FILTER (WHERE mail_state='pending' AND day_number>0)=6 FROM storage_reminders`).Scan(&ok); err != nil || !ok {
		t.Fatal("pre-provider mail replay or missing obligations", err)
	}
	up("202612310005_gallery_proof")
	run("SELECT compact_gallery_proofs(); SELECT compact_gallery_proofs()")
	if err := tx.QueryRow(ctx, `SELECT (SELECT converted=2 AND finished AND anomalies=0 FROM gallery_proof_progress)
 AND (SELECT count(*)=2 FROM gallery_uploads g JOIN gallery_images i USING(content_id) WHERE gallery_proven(g.resources,i.resources) AND NOT (g.resources ? 'preview'))
 AND (SELECT count(*)=2 FROM gallery_uploads WHERE state IN ('expired','cancelled') AND resources ? 'preview')`).Scan(&ok); err != nil || !ok {
		t.Fatal("upgrade lost provenance", err)
	}
}
