"""Synthetic due-date/retained-image and read-only drift checks. No email or object dispatch."""

from plans import *


def runchecks(c):
    u = point(c, 101)
    r = {}
    with c.transaction(force_rollback=True):

        def get(query):
            return c.execute(query, (u,)).fetchone()

        def op(action, ids):
            payload = dict(action=action, image_ids=list(map(str, ids)))

            def change(x):
                return c.execute(
                    statement(c, "GalleryChange", owner=u, environment="development", payload=Jsonb(x))
                ).fetchone()[0]

            if action == "destroy":
                payload["snapshot"] = change(payload | {"preview": True})["snapshot"]
            v = change(payload)
            assert "error" not in v and v["image_count"] == len(ids)

        def manifest():
            return get("""select gallery_manifest(%s,'development','{"scope":"all"}')""")[0]

        def summary():
            return get("""select count(*),sum(original_bytes)::bigint,(select used_bytes from user_storage where user_id=i.user_id),
          count(*) filter(where pending_since is not null),count(*) filter(where trash_id is not null),
          (select count(*) from storage_overages where user_id=i.user_id and ended_at is null)
          from gallery_images i where user_id=%s group by i.user_id""")

        c.execute("update users set membership_tier='free' where id=%s", (u,))
        get("select gallery_review(%s,true)")
        a = manifest()
        get("select gallery_review(%s,true)")
        b = manifest()
        r["idle_review"] = [a["revision"], b["revision"], len(a["items"]), a["items"] == b["items"]]
        c.execute("update storage_overages set started_at=now()-interval '731 days' where user_id=%s", (u,))
        get("select gallery_review(%s,true)")
        c.execute(
            "update gallery_images set pending_since=now()-interval '550 days' where user_id=%s and pending_since is not null",
            (u,),
        )
        r["before_expire"] = summary()
        get("""select gallery_change(%s,'development','{"action":"expire"}')""")
        get("select gallery_review(%s,true)")
        r["after_expire"] = summary()
        tid = get("select id from gallery_images where user_id=%s and trash_id is not null limit 1")[0]
        op("restore", [tid])
        get("select gallery_review(%s,true)")
        r["after_trash_restore"] = summary()
        ids = [
            x[0]
            for x in c.execute(
                "select id from gallery_images where user_id=%s and pending_since is null and trash_id is null and not protected order by id limit 100",
                (u,),
            )
        ]
        op("destroy", ids)
        get("select gallery_review(%s,true)")
        r["after_release"] = summary()
        assert r["before_expire"] == r["after_expire"] and r["after_release"][1] == r["after_release"][2]
    with c.transaction(force_rollback=True):
        # Sentinel drift inside a rolled-back isolated transaction only.
        c.execute("update user_storage set used_bytes=used_bytes+1 where user_id=%s", (u,))
        r["one_byte_drift_detected"] = any(x[0] == u for x in c.execute(Q["StorageDrift"]))
        get("select reconcile_storage(%s)")
        r["one_byte_delta_after_reconciliation"] = int(
            get(
                "select used_bytes-(select sum(original_bytes) from gallery_images where user_id=s.user_id) from user_storage s where user_id=%s"
            )[0]
        )
    print(r)
    save("boundaries", r)


if __name__ == "__main__":
    with connect("lab_restore", APP) as c:
        runchecks(c)
