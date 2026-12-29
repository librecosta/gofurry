"""Measure high-water deltas, not logical tuples. S1, dedicated cluster."""

from seed import *


def main(c):
    budget()
    prepare(c)

    def sizes():
        return {
            k: [n, total, idx]
            for k, n, total, idx in c.execute("""select relname,reltuples,pg_total_relation_size(oid),pg_indexes_size(oid)
              from pg_class where relnamespace='public'::regnamespace and relname in ('gallery_shares','share_items','support_history')""")
        }

    before = sizes()
    with c.transaction(force_rollback=True):
        c.execute("""insert into gallery_shares(id,owner,slug,phase,kind,sync,title,description,nsfw,download,strip,allow_save,bulk,identity_visible,names,credits,paths)
           select pg_temp.a(77,n),pg_temp.a(1,2),left(encode(sha256(convert_to('archived/'||n,'UTF8')),'hex'),52),'revoked','image',false,
           'Landscape · 风光系列 '||n,'A morning walk · 晨雾与云海',false,'preview',true,true,false,false,false,false,false
           from generate_series(1,100000)n""")
        c.execute("""insert into share_items(owner,link,image,pinned,rank)
           select pg_temp.a(1,2),pg_temp.a(77,n),pg_temp.a(2,101+n%900),pg_temp.a(3,101+n%900),1 from generate_series(1,100000)n""")
        c.execute("""insert into support_history(ticket,revision,action,internal,body,status)
           select left(md5('case'||u),16),b,'reply',b%5=0,
             repeat('图片加载与分享预览 · technical description. ',4)||b,'open'
           from generate_series(5,1000,5)u,generate_series(4,503)b""")
        after = sizes()
        result = {
            k: dict(before=v[1:], after=after[k][1:], bytes_per_added_row=(after[k][1] - v[1]) / 100000)
            for k, v in before.items()
        }
        print(result)
        save("history", result)


if __name__ == "__main__":
    with connect("lab_restore") as c:
        main(c)
