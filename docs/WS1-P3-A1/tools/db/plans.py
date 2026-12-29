"""EXPLAIN on unchanged repository SQL using literal custom plans. No parameters in results."""

from lab import *
import re, statistics

Q = {}
for f in (M.parent / "internal/database/queries").glob("*.sql"):
    for key, source in re.findall(
        r"^-- name: (\w+) :\w+\s*\n(.*?)(?=^-- name:|\Z)", f.read_text(encoding="utf8"), re.M | re.S
    ):
        Q[key] = re.sub(r"^--.*$", "", source, flags=re.M).strip().rstrip(";")


def statement(c, name, *pos, **kw):
    def literal(x):
        return sql.Literal(x).as_string(c)

    s = re.sub(r"\$(\d+)", lambda m: literal(pos[int(m[1]) - 1]), Q.get(name, name))
    return re.sub(r"sqlc\.n?arg\((\w+)\)", lambda m: literal(kw[m[1]]), s)


def point(c, n):
    return c.execute("SELECT id FROM users WHERE uid=%s", (21000000 + n,)).fetchone()[0]


def opts(c, uid):
    m = c.execute(
        "select created_at,id from gallery_images where user_id=%s and trash_id is null order by created_at desc,id desc offset 59 limit 1",
        (uid,),
    ).fetchone()
    return dict(
        environment="development",
        owner=uid,
        scope="all",
        protected_only=False,
        album=None,
        folder=None,
        author="",
        host="",
        mime="",
        direction="",
        term="",
        tags=[],
        paged=False,
        ordering="newest",
        stamp=m[0],
        marker=m[1],
        filename="",
        bytes=0,
        page_size=61,
        page_offset=0,
        include_stats=False,
    )


def compact(p):
    root = p["Plan"]
    nodes = []

    def walk(n):
        if "Scan" in n["Node Type"] or "Sort" in n["Node Type"] or n.get("Actual Loops", 0) > 100:
            nodes.append(
                {
                    k: n[k]
                    for k in (
                        "Node Type",
                        "Relation Name",
                        "Index Name",
                        "Plan Rows",
                        "Actual Rows",
                        "Actual Loops",
                        "Rows Removed by Filter",
                        "Sort Method",
                        "Sort Space Used",
                        "Sort Space Type",
                        "Shared Read Blocks",
                        "Shared Hit Blocks",
                        "Index Searches",
                    )
                    if k in n
                }
            )
        for sub in n.get("Plans", []):
            walk(sub)

    walk(root)
    return dict(
        ms=p["Execution Time"],
        plan_ms=p["Planning Time"],
        rows=root["Actual Rows"],
        hit=root["Shared Hit Blocks"],
        read=root["Shared Read Blocks"],
        temp=root["Temp Written Blocks"],
        wal=root.get("WAL Bytes"),
        nodes=nodes,
    )


def explain(c, s):
    return compact(c.execute("EXPLAIN (ANALYZE, BUFFERS, WAL, SETTINGS, FORMAT JSON) " + s).fetchone()[0][0])


def main(c):
    out = {}

    def test(label, s, repeat=1):
        with c.transaction(force_rollback=True):
            res = [explain(c, s) for _ in range(repeat)]
        out[label] = res[-1] | {"samples_ms": [x["ms"] for x in res]}
        print(label, out[label]["samples_ms"], flush=True)

    for u, count in [(1, 100), (2, 1000), (3, 5000), (101, 10000), (102, 50000)]:
        uid = point(c, u)
        params = opts(c, uid)
        ids = [
            x[0]
            for x in c.execute(
                "select id from gallery_images where user_id=%s and trash_id is null order by created_at desc limit 100",
                (uid,),
            )
        ]
        folder = c.execute(
            "select id from gallery_folders where user_id=%s and parent_id is null", (uid,)
        ).fetchone()[0]
        album = c.execute(
            "select id from gallery_albums where owner=%s order by rank limit 1", (uid,)
        ).fetchone()[0]
        tags = [
            x[0]
            for x in c.execute("select id from gallery_tags where user_id=%s order by name limit 2", (uid,))
        ]
        for label, d in [
            ("stats", dict(include_stats=True)),
            ("first", {}),
            ("next", dict(paged=True)),
            ("term", dict(term="海岸", include_stats=True)),
            ("tags", dict(tags=tags, include_stats=True)),
            ("folder", dict(scope="folder", folder=folder, include_stats=True)),
            ("album", dict(album=album, ordering="manual", include_stats=True)),
        ]:
            test(f"{count}/{label}", statement(c, "GalleryImages", **(params | d)), 3)
        for name in ["GallerySummary", "GalleryFolderUsage", "AlbumList", "ShareList"]:
            x = {"AlbumList": "Albums", "ShareList": "Shares"}.get(name, name)
            test(f"{count}/{name}", statement(c, x, **params, payload=Jsonb({"action": "list"})), 2)
        if u != 101:
            continue
        for label, d in [
            ("offset", dict(page_offset=9000)),
            ("name", dict(ordering="name_asc")),
            ("size", dict(ordering="size_desc")),
            ("taken", dict(ordering="taken_desc")),
            ("english", dict(term="autumn", include_stats=True)),
            ("multiple", dict(tags=tags[:1], direction="landscape", mime="image/jpeg", include_stats=True)),
        ]:
            test(label, statement(c, "GalleryImages", **(params | d)), 2)
        for name, s in [
            ("OwnedGalleryImage", statement(c, "OwnedGalleryImage", uid, ids[0], "development")),
            ("GalleryStorage", statement(c, "GalleryStorage", uid)),
            ("ListGalleryFolders", statement(c, "ListGalleryFolders", uid)),
            ("GalleryPageImages", statement(c, "GalleryPageImages", owner=uid, images=ids[:60])),
            ("MoveGalleryImages", statement(c, "MoveGalleryImages", uid, folder, images=ids)),
            (
                "ChangeProtection",
                statement(
                    c,
                    "ChangeProtection",
                    owner=uid,
                    folders=[folder],
                    images=[],
                    environment="development",
                    enable=False,
                    remaining=2000000000,
                ),
            ),
            ("RetentionOwners", Q["RetentionOwners"]),
            ("StorageDrift", Q["StorageDrift"]),
            ("ClaimGallery", statement(c, "ClaimGallery", "development")),
        ]:
            test(name, s)

        def lifecycle(a):
            return statement(c, "GalleryChange", owner=uid, environment="development", payload=Jsonb(a))

        batch = {"action": "trash", "image_ids": list(map(str, ids))}
        test("trash100", lifecycle(batch))
        test("trashTree", lifecycle({"action": "trash", "folder_ids": [str(folder)]}))
        with c.transaction(force_rollback=True):
            c.execute(lifecycle(batch))
            test("restore100", lifecycle(batch | {"action": "restore"}))
            r = {"action": "purge", "image_ids": [str(ids[0])]}
            snap = c.execute(lifecycle(r | {"preview": True})).fetchone()[0]
            test("purgeOne", lifecycle(r | {"snapshot": snap["snapshot"]}))
            c.execute(
                "UPDATE gallery_images set deleted_at=now()-interval '31 days' where user_id=%s and trash_id is not null",
                (uid,),
            )
            test("trashExpiry250", lifecycle({"action": "expire"}))
        with c.transaction(force_rollback=True):
            c.execute("update users set membership_tier='free' where id=%s", (uid,))
            test("overagePlan", statement(c, "select * from gallery_plan($1)", uid))
        start = time.perf_counter()
        pages = []
        for i in range(100):
            sqltext = statement(c, "GalleryImages", **params)
            st = time.perf_counter()
            page = c.execute(sqltext).fetchone()[0]
            assert len(page) == 61
            pages.append(round((time.perf_counter() - st) * 1000, 3))
            params.update(
                paged=True,
                marker=page[59],
                stamp=c.execute("select created_at from gallery_images where id=%s", (page[59],)).fetchone()[
                    0
                ],
            )
        out["100-cursors"] = {"ms": round(sum(pages), 3), "samples_ms": pages}
        save("plans", out)
    for label, s in [
        ("reportQueue", """select support_view(null,null,true,'{"kind":"report"}')"""),
        (
            "reportDetail",
            """select support_view(null,null,true,jsonb_build_object('id',(select ticket from share_reports limit 1)))""",
        ),
        (
            "visit",
            """select share_visit(slug,version,true,'visit',0,null,'development') from gallery_shares where owner=$1 and phase='active' and not sync and expires is null""",
        ),
        (
            "dynamic",
            """select share_visit(slug,version,true,'page',0,null,'development') from gallery_shares where owner=$1 and sync""",
        ),
    ]:
        test(label, statement(c, s, point(c, 2)), 2)
    save("plans", out)


if __name__ == "__main__":
    with connect(user=APP) as c:
        main(c)
