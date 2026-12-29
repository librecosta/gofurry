"""60 monthly cycles on lab_upgrade_next only. SQL stock/flow model with instant successful object sink.
Time is compressed; use real triggers for upload accounting, gallery_change and support_notify.
The sink consumes cleanup rows directly; it tests no network, retries or leases (see service suite)."""

from seed import *
from plans import Q, statement, point


def size(c, n):
    return {
        k: [live, dead, bytes_total, idx]
        for k, live, dead, bytes_total, idx in c.execute("""select relname,n_live_tup,n_dead_tup,
           pg_total_relation_size(relid),pg_indexes_size(relid) from pg_stat_user_tables where schemaname='public'
           and relname ~ '^(gallery|share|user_storage|inbox|support)' order by relname""")
    }


def run_month(c, u, m):
    c.execute("update user_storage set uploaded_bytes=0,uploaded_files=0 where user_id=%s", (u,))
    # Last 200 move through the same album each month. Twenty permanent photos back archived links.
    c.execute("truncate input")
    base = 1000000 + 1000 * m
    c.execute("insert into input select 2,j,%s+j from generate_series(1,210)j", (base,))
    c.execute("select pg_temp.load_images(%s,%s)", (base + 1, base + 200))
    template = (T / "fixtures.sql").read_text(encoding="utf8").split("BEGIN\n", 1)[1].split(";")[0]
    c.execute(template.replace("lo AND hi", f"{base + 201} AND {base + 210}"))
    c.execute(
        """update gallery_uploads set state=case when right(original_sha256,1)<'8' then 'cancelled' else 'expired' end,
                updated_at=now()-interval '2 days' where state='pending' and user_id=%s""",
        (u,),
    )
    c.execute("delete from album_members where owner=%s", (u,))
    c.execute(
        "insert into album_members select %s,pg_temp.a(7,201),pg_temp.a(2,n),j from input where j<=200", (u,)
    )
    c.execute("insert into gallery_ratings select pg_temp.a(3,n),false from input where j<=200")
    c.execute("select share_sync(s,500,false) from gallery_shares s where sync")
    c.execute("""update gallery_images set author_name='Lab Author',updated_at=clock_timestamp() where id in
       (select pg_temp.a(2,n) from input where j<=50)""")
    for j in range(2):
        ids = [
            str(x[0])
            for x in c.execute(
                """select id from gallery_images where user_id=%s and
             id>pg_temp.a(2,120) order by id limit 100""",
                (u,),
            )
        ]
        req = {"action": "destroy", "image_ids": ids}

        def send(r):
            return c.execute(
                statement(c, "GalleryChange", owner=u, environment="development", payload=Jsonb(r))
            ).fetchone()[0]

        snap = send(req | {"preview": True})
        assert send(req | {"snapshot": snap["snapshot"]})["image_count"] == 100
    c.execute(
        """insert into gallery_shares(id,owner,slug,kind,sync,title,description,nsfw,download,strip,allow_save,bulk,identity_visible,names,credits,paths)
       select pg_temp.a(88,%s+n),pg_temp.a(1,2),left(encode(sha256(convert_to('loop/'||(%s+n),'UTF8')),'hex'),52),
       'selection',false,'光与影 · '||n,'A weekend at the lake',false,'preview',true,true,false,false,false,false,false
       from generate_series(1,20)n""",
        (base, base),
    )
    c.execute(
        """insert into share_items(owner,link,image,pinned,rank)
       select pg_temp.a(1,2),pg_temp.a(88,%s+n),pg_temp.a(2,100+j),pg_temp.a(3,100+j),j
       from generate_series(1,20)n,generate_series(1,5)j""",
        (base,),
    )
    c.execute(
        "update gallery_shares set phase='revoked',version=version+1 where id in (select pg_temp.a(88,%s+n) from generate_series(1,20)n)",
        (base,),
    )
    c.execute(
        "insert into support_history(ticket,revision,action,body,status) select repeat('a',16),%s+n,'reply','感谢反馈。','open' from generate_series(1,2)n",
        (m * 2,),
    )
    c.execute(
        "select support_notify(t,h.id,'reply') from support_tickets t join support_history h on h.ticket=t.id where h.revision>%s",
        (m * 2,),
    )
    c.execute(
        "update inbox_events set expires_at=now()-interval '1 second' where number<=%s and texts<>'{}'",
        (2 * (m - 6),),
    )
    c.execute("select publication_maintenance()")
    peak = c.execute("select count(*) from gallery_cleanup").fetchone()[0]
    c.execute("delete from gallery_cleanup")
    c.execute(Q["PruneGallery"])
    return peak


def main(c):
    prepare(c)
    u = point(c, 2)
    assert c.execute("select count(*) from gallery_images").fetchone()[0] == 1100
    out = []
    with c.transaction():
        c.execute(
            "insert into gallery_albums(id,owner,name,rank) values(pg_temp.a(7,201),%s,'Monthly',1)", (u,)
        )
        c.execute(
            """insert into gallery_shares(owner,slug,kind,target,sync,title,description,nsfw,download,strip,allow_save,bulk,identity_visible,names,credits,paths)
        values(%s,repeat('b',52),'album',pg_temp.a(7,201),true,'Album','',false,'view',true,false,false,false,false,false,false)""",
            (u,),
        )
        c.execute(
            """insert into support_tickets(id,owner,category,title,principal,network,source)
        values(repeat('a',16),%s,'bug','导入问题','fixture','fixture','workspace')""",
            (u,),
        )

    def lsn():
        return c.execute("select pg_current_wal_insert_lsn()").fetchone()[0]

    start = lsn()
    for m in range(61):
        budget()
        peak = 0
        if m:
            with c.transaction():
                peak = run_month(c, u, m)
        if m not in [0, 1, 3, 6, 12, 36, 60]:
            continue
        c.execute("select pg_stat_force_next_flush()")
        s = size(c, m)
        data = c.execute(
            """select count(*) as n,sum(original_bytes)::bigint,(select used_bytes from user_storage where user_id=%s),
              (select count(*) from gallery_shares where phase='revoked'),(select count(*) from share_items),
              (select count(*) from inbox_events),(select count(*) from inbox_events where texts<>'{}'),
              (select count(*) from gallery_uploads where user_id=%s) from gallery_images where user_id=%s""",
            (u, u, u),
        ).fetchone()
        assert data[0] == data[-1] == 1000 and data[1] == data[2]
        rec = dict(
            month=m,
            stock=data,
            queue_before_sink=peak,
            total=sum(v[2] for v in s.values()),
            db_bytes=c.execute("select pg_database_size(current_database())").fetchone()[0],
            wal_cluster=int(
                c.execute("select pg_current_wal_insert_lsn()-%s::pg_lsn", (start,)).fetchone()[0]
            ),
            tables=s,
        )
        print(m, data, rec["total"], flush=True)
        out.append(rec)
        save("churn", out)
    c.execute("vacuum (analyze) " + ",".join(s.keys()))
    out[-1]["after_vacuum"] = size(c, 60)
    save("churn", out)


if __name__ == "__main__":
    with connect("lab_upgrade_next") as c:
        main(c)
