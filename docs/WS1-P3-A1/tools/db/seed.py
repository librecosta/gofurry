from lab import *
import math


def rows(start, end):
    # Every 1,000 profiles form one independent skewed block of 100,000 originals.
    for u in range(start + 1, end + 1):
        i = (u - 1) % 1000 + 1
        yield (
            u,
            {1: 100, 2: 1000, 3: 5000, 101: 10000, 102: 50000}.get(
                i, 40 + (i <= 23) if i <= 100 else 33 + (i <= 468)
            ),
        )


def prepare(c):
    c.execute((T / "fixtures.sql").read_text(encoding="utf8"))
    c.execute("CREATE UNIQUE INDEX ON input(n)")


def owners(c, start, end):
    c.execute("TRUNCATE profile,input")
    with c.cursor().copy("COPY profile FROM STDIN") as copy:
        for r in rows(start, end):
            copy.write_row(r)
    c.execute("ANALYZE profile")
    c.execute(
        """INSERT INTO input SELECT u,j,row_number() over(order by u,j)+%s
        FROM profile CROSS JOIN LATERAL generate_series(1,cnt) j""",
        (start * 100,),
    )
    c.execute("ANALYZE input")
    c.execute("insert into allocated_uids select 21000000+u from profile")
    c.execute("insert into account_lifecycle(id) select pg_temp.a(1,u) from profile")
    c.execute("""insert into users(id,uid,display_name,display_name_changed_at,membership_tier)
    select pg_temp.a(1,u),21000000+u,'Portfolio '||u,now(),case when cnt>=10000 then 'pro' when cnt=5000 then 'plus' when cnt=1000 then 'go' else 'free' end from profile""")
    c.execute("""insert into gallery_folders(id,user_id,parent_id,name,sort_order)
    select pg_temp.a(5,u*100+j),pg_temp.a(1,u),case when j>1 then pg_temp.a(5,u*100+j/2) end,'Collection · 系列 '||j,j*1024 from profile,generate_series(1,8) j""")


def extra(c):
    c.execute(
        """INSERT INTO gallery_tags(id,user_id,name) SELECT pg_temp.a(6,u*100+b),pg_temp.a(1,u),'Theme · 标签 '||b FROM profile,generate_series(0,11)b"""
    )
    c.execute("""INSERT INTO gallery_image_tags SELECT pg_temp.a(1,u),pg_temp.a(2,n),pg_temp.a(6,u*100+(j+b*5)%12)
    FROM input CROSS JOIN LATERAL generate_series(1,1+j%3)b""")
    c.execute("""INSERT INTO gallery_albums(id,owner,name,description,rank)
    SELECT pg_temp.a(7,u*100+b),pg_temp.a(1,u),'相册 / Travels '||b,'Light · 春日',b FROM profile,generate_series(1,3)b""")
    c.execute("""INSERT INTO album_members SELECT pg_temp.a(1,u),pg_temp.a(7,u*100+b),pg_temp.a(2,n),j
    FROM input,generate_series(1,3)b WHERE j%(b+1)=0""")
    c.execute("""INSERT INTO gallery_shares(id,owner,slug,phase,kind,target,sync,title,description,nsfw,expires,download,strip,allow_save,bulk,identity_visible,names,credits,paths)
    SELECT pg_temp.a(8,u*100+b),pg_temp.a(1,u),left(encode(sha256(convert_to('fixture/'||u||'/'||b,'UTF8')),'hex'),52),case when b=3 then 'revoked' else 'active' end,
    case when b=2 then 'album' else 'selection' end,case when b=2 then pg_temp.a(7,u*100+1) end,b=2,'Spring collection · 共享作品 '||b,'新年的第一场雪，风景选集',false,
    case when b=4 then now()-interval '1 day' end,'preview',true,true,true,false,false,false,false
    FROM profile,generate_series(1,4)b WHERE b<=2 OR b=3 AND u%2=0 OR b=4 AND u%4=0""")
    c.execute("""INSERT INTO share_items(owner,link,image,pinned,rank,alias)
    SELECT s.owner,s.id,pg_temp.a(2,n),pg_temp.a(3,n),j,pg_temp.a(20+b,n) FROM input,generate_series(1,4)b,gallery_shares s
    WHERE j<=20 AND (b<>2 OR j%2=0) AND s.id=pg_temp.a(8,u*100+b)""")
    c.execute("INSERT INTO gallery_ratings SELECT pg_temp.a(3,n),false FROM input WHERE j<=20")
    c.execute(
        """UPDATE gallery_images SET folder_id=null,trash_id=pg_temp.a(10,n),deleted_at=now()-interval '9 days',origin='[]' FROM input WHERE j%20=19 AND id=pg_temp.a(2,n)"""
    )
    c.execute("""INSERT INTO support_tickets(id,owner,kind,category,title,principal,network,source) SELECT left(md5('case'||u),16),pg_temp.a(1,u),
    case when u%25=0 then 'report' else 'feedback' end,case when u%25=0 then 'rating' else 'bug' end,
    '图片预览和分享状态',pg_temp.a(1,u)::text,md5('network'||u),'workspace' FROM profile WHERE u%5=0""")
    c.execute("""INSERT INTO support_history(ticket,revision,action,internal,body,status) SELECT left(md5('case'||u),16),b,'reply',b=3,
    repeat('图片加载与分享预览 · technical description. ',4),'open' FROM profile,generate_series(1,3)b WHERE u%5=0""")
    c.execute(
        """INSERT INTO share_reports(ticket,owner,link,version,phase,declared,case_key) SELECT left(md5('case'||u),16),pg_temp.a(1,u),pg_temp.a(8,u*100+1),1,'active',false,'case/'||u FROM profile WHERE u%25=0"""
    )
    c.execute("""INSERT INTO share_decisions(ticket,report,actor,owner,scope,link,reason,explanation,ended_at)
    SELECT left(md5('case'||u),16),left(md5('case'||u),16),pg_temp.a(12,u),pg_temp.a(1,u),'share',pg_temp.a(8,u*100+1),'Review','测试说明',now() FROM profile WHERE u%50=0""")


def grow(c, start, end):
    budget()
    if start != c.execute("select count(*) from users").fetchone()[0]:
        raise ValueError("starting count")
    t = time.perf_counter()
    with c.transaction():
        owners(c, start, end)
    for lo in range(start * 100 + 1, end * 100 + 1, 500):
        if lo % 10000 == 1:
            budget()
        c.execute("select pg_temp.load_images(%s,%s)", (lo, lo + 499))
        if lo % 10000 == 9501:
            print(lo + 499, round(time.perf_counter() - t, 2), flush=True)
    c.execute("ANALYZE gallery_images")
    c.execute("ANALYZE gallery_uploads")
    with c.transaction():
        extra(c)
    print("seeded", end, round(time.perf_counter() - t, 2), flush=True)


if __name__ == "__main__":
    with connect() as c:
        prepare(c)
        for lo in range(int(sys.argv[1]), int(sys.argv[2]), 1000):
            grow(c, lo, min((lo // 1000 + 1) * 1000, int(sys.argv[2])))
