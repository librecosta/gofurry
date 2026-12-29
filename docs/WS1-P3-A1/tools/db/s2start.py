from space import *

if __name__ == "__main__":
    with connect() as c:
        assert c.execute("select count(*) from gallery_images").fetchone()[0] == 100000
        v = c.execute(
            """select sum(pg_total_relation_size(oid))::bigint,pg_current_wal_insert_lsn(),pg_database_size(current_database())
             from pg_class where relkind='r' and relnamespace='public'::regnamespace and relname~%s""",
            (pat,),
        ).fetchone()
        save("s2start", dict(total=v[0], lsn=v[1], db_bytes=v[2]))
