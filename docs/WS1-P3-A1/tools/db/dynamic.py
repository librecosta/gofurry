from plans import *


def main(c):
    owner = point(c, 102)
    results = {}
    with c.transaction(force_rollback=True):
        c.execute("set local statement_timeout='30s'")
        (link, slug) = c.execute(
            "select id,slug from gallery_shares where owner=%s and sync", (owner,)
        ).fetchone()
        album = c.execute(
            "insert into gallery_albums(owner,name,rank) values(%s,'Lab',10) returning id", (owner,)
        ).fetchone()[0]
        c.execute("update gallery_shares set target=%s where id=%s", (album, link))
        c.execute("delete from share_items where link=%s", (link,))
        c.execute(
            """create temp table if not exists probes on commit drop as select id,content_id,row_number() over(order by id) i
           from gallery_images where user_id=%s and trash_id is null limit 16000""",
            (owner,),
        )
        c.execute("insert into gallery_ratings select content_id,false from probes on conflict do nothing")

        def add(lo, hi):
            c.execute(
                "insert into album_members select %s,%s,id,i from probes where i between %s and %s",
                (owner, album, lo, hi),
            )

        def sync():
            s = statement(c, "select share_sync(s,2000,false) from gallery_shares s where id=$1", link)
            p = explain(c, s)
            return (p["ms"], p["hit"], p["read"], p["wal"], p["temp"])

        def observe(key):
            nonlocal results
            budget()
            initial = sync()
            steady = [sync() for _ in range(3)]
            count = c.execute(
                "select count(*) filter(where present),count(*) filter(where not present) from share_items where link=%s",
                (link,),
            ).fetchone()
            t = time.perf_counter()
            ans = c.execute(
                "select share_visit(%s,1,false,'page',0,null,'development')->>'total'", (slug,)
            ).fetchone()[0]
            wall = (time.perf_counter() - t) * 1000
            results[key] = dict(
                first=initial, unchanged=steady, counts=count, total=ans, page_ms=round(wall, 2)
            )
            print(key, initial, steady[-1], count, round(wall, 2), flush=True)
            save("dynamic", results)

        last = 0
        for n in [10, 100, 1000, 2000]:
            add(last + 1, n)
            last = n
            observe("album" + str(n))
        c.execute("delete from album_members where album=%s and rank=1", (album,))
        add(2001, 2001)
        observe("changeOne")
        c.execute("delete from album_members where album=%s", (album,))
        add(2101, 4100)
        observe("changeAll")
        c.execute(
            """insert into share_items(owner,link,image,pinned,rank,present) select %s,%s,id,content_id,i,false from probes where i>4100""",
            (owner, link),
        )
        observe("history")
        c.execute(
            "update gallery_shares set target=(select id from gallery_folders where user_id=%s and parent_id is null),kind='folder' where id=%s",
            (owner, link),
        )
        observe("folderOverCap")


if __name__ == "__main__":
    with connect() as c:
        main(c)
