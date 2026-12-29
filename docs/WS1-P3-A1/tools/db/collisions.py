"""Two real connections; commit only against synthetic identities in lab_restore, after all read measurements."""

from plans import *
import concurrent.futures as cf


def lab(c, d):
    rows = []

    def cmd(conn, op, lid, **opts):
        return conn.execute(
            "select share_command(%s,%s)", (uid, Jsonb(dict(id=str(lid), action=op, version=1, **opts)))
        ).fetchone()[0]

    def guest(conn):
        return conn.execute(
            "select share_visit(%s,1,false,'page',0,null,'development')->>'total'", (slug,)
        ).fetchone()[0]

    def gov(conn):
        return conn.execute(
            """select apply_decision(t,uuidv7(),true,jsonb_build_object('scope','share','version',1,'reason','Audit',
            'explanation','Fixture','stamp',decision_stamp(r.owner))) is not null from support_tickets t join share_reports r on r.ticket=t.id where r.link=%s""",
            (lid,),
        ).fetchone()[0]

    def lock(conn):
        conn.execute(statement(conn, "LockLifecycle", uid))

    def collide(name, first, second):
        def work():
            start = time.perf_counter()
            try:
                with d.transaction():
                    r = second(d)
            except psycopg.errors.RaiseException as e:
                if e.diag.message_primary not in ("gallery_changed", "share_restricted"):
                    raise
                r = e.diag.message_primary
            return r, round((time.perf_counter() - start) * 1000, 2)

        with cf.ThreadPoolExecutor(1) as pool:
            with c.transaction():
                a = first(c)
                job = pool.submit(work)
                time.sleep(0.12)
                blocked = (
                    c.info.backend_pid
                    in c.execute("select pg_blocking_pids(%s)", (d.info.backend_pid,)).fetchone()[0]
                )
            b, t = job.result()
        assert blocked
        rec = dict(pair=name, first=a, waiter=b, blocked=blocked, waiter_ms=t)
        print(rec)
        rows.append(rec)
        return rec

    for i, op in enumerate(
        ["revoke", "edit", "restrict", "governThenEdit", "editThenGovern", "albumDelete", "folderTrash"], 1
    ):
        uid = point(c, i * 25)
        lid, slug = c.execute(
            "select id,slug from gallery_shares where owner=%s and expires is null and not sync and phase='active'",
            (uid,),
        ).fetchone()
        assert guest(c) == "19"

        def edit(conn, action="edit"):
            lock(conn)
            opts = dict(
                title="Changed",
                description="",
                download="preview",
                nsfw=False,
                strip=True,
                allow_save=True,
                bulk=True,
                identity_visible=False,
                names=False,
                credits=False,
                paths=False,
            )
            return cmd(conn, action, lid, options=opts)["version"]

        if op == "revoke":
            assert collide("revoke vs stale access", lambda x: edit(x, "revoke"), guest)["waiter"] is None
        elif op == "edit":
            assert collide("read vs edit", guest, edit)["waiter"] == 2 and guest(c) is None
        elif op == "restrict":
            a, p = c.execute(
                "select alias,pinned from share_items where link=%s and not blocked order by rank limit 1",
                (lid,),
            ).fetchone()

            def valid(conn):
                return conn.execute("select share_import_valid(%s,1,%s,%s,false)", (lid, a, p)).fetchone()[0]

            assert valid(c)
            assert collide("restrict vs import", gov, valid)["waiter"] == False and guest(c) is None
        elif op == "governThenEdit":
            assert collide("restrict vs edit", gov, edit)["waiter"] == "share_restricted"
        elif op == "editThenGovern":
            assert collide("edit vs stale restriction", edit, gov)["waiter"] == False
        elif op == "albumDelete":
            album = c.execute(
                "select id from gallery_albums where owner=%s order by rank limit 1", (uid,)
            ).fetchone()[0]
            img = c.execute(
                "select id from gallery_images where user_id=%s and trash_id is null order by id limit 1",
                (uid,),
            ).fetchone()[0]

            def albumchange(conn, act):
                lock(conn)
                r = {"action": act, "id": str(album), "version": 1}
                if act == "add":
                    r["images"] = [str(img)]
                return bool(conn.execute("select album_command(%s,%s)", (uid, Jsonb(r))).fetchone()[0])

            assert (
                collide(
                    "album delete vs add", lambda x: albumchange(x, "delete"), lambda x: albumchange(x, "add")
                )["waiter"]
                == "gallery_changed"
            )
        else:
            folder = c.execute(
                "select id from gallery_folders where user_id=%s order by id desc limit 1", (uid,)
            ).fetchone()[0]

            def remove(conn):
                lock(conn)
                return conn.execute(
                    statement(
                        conn,
                        "GalleryChange",
                        owner=uid,
                        environment="development",
                        payload=Jsonb({"action": "trash", "folder_ids": [str(folder)]}),
                    )
                ).fetchone()[0]["folders"]

            def movecheck(conn):
                lock(conn)
                return conn.execute(statement(conn, "GalleryFolderExists", uid, folder)).fetchone()[0]

            assert collide("trash folder vs batch validation", remove, movecheck)["waiter"] == False
        save("collisions", rows)


if __name__ == "__main__":
    with connect("lab_restore", APP) as c, connect("lab_restore", APP) as d:
        lab(c, d)
