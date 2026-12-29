from lab import *
import re

pat = "^(user|account|alloc|avatar|inbox|support|album|gallery|report|share|storage|publ|management)"


def snapshot(c, name):
    budget()
    c.execute("ANALYZE")
    c.execute("select pg_stat_force_next_flush()")
    out = {}
    with c.cursor(row_factory=dict_row) as cur:
        for it in cur.execute(
            """SELECT relname as name,pg_relation_size(oid) AS heap,
        pg_indexes_size(oid) AS indexes,coalesce(pg_total_relation_size(nullif(reltoastrelid,0)),0) AS toast,
        pg_total_relation_size(oid) AS total,
        (SELECT string_agg(pg_get_constraintdef(k.oid),'; ' ORDER BY k.conname) FROM pg_constraint k WHERE k.conrelid=t.oid AND contype='f') AS fk,
        (SELECT jsonb_object_agg(indexrelname,pg_relation_size(indexrelid)) FROM pg_stat_user_indexes WHERE relid=t.oid) AS index_bytes,
        (SELECT jsonb_build_array(n_dead_tup,n_tup_ins,n_tup_upd,n_tup_hot_upd,n_tup_del,autovacuum_count) FROM pg_stat_user_tables WHERE relid=t.oid) AS stats
        FROM pg_class t WHERE relnamespace='public'::regnamespace AND relkind='r' AND relname~%s ORDER BY relname""",
            (pat,),
        ).fetchall():
            key = it.pop("name")
            it["other"] = it["total"] - it["heap"] - it["indexes"] - it["toast"]
            it["rows"] = cur.execute("select count(*) n from " + key).fetchone()["n"]
            it["sample"] = (
                cur.execute(
                    "select round(avg(pg_column_size(t)),1)::float8 n from (select * from "
                    + key
                    + " limit 5000)t"
                ).fetchone()["n"]
                if it["rows"]
                else None
            )
            out[key] = it
        facts = cur.execute("""select pg_database_size(current_database()) as db_bytes, pg_current_wal_insert_lsn()::text lsn,
             temp_files,temp_bytes,deadlocks,blks_read,blks_hit,xact_commit,xact_rollback,
             (select avg(pg_column_size(resources))::float8 from (select resources from gallery_images limit 10000)t) manifest,
             (select sum(used_bytes) from user_storage)::bigint as charged,
             (select sum(original_bytes) from gallery_images)::bigint as originals,
             (select sum(reserved_bytes) from user_storage)::bigint as reserved from pg_stat_database where datname=current_database()""").fetchone()
    facts.update({k: sum(v[k] for v in out.values()) for k in ("heap", "indexes", "other", "toast", "total")})
    assert facts["charged"] == facts["originals"] and facts["reserved"] == 0
    print(name, facts, flush=True)
    save("space-" + name, dict(facts=facts, tables=out))


if __name__ == "__main__":
    with connect() as c:
        snapshot(c, sys.argv[1])
