"""Compact snapshot after S2. No SQL text, bind values, client identity or filesystem information."""

from plans import *


def run(c):
    r = {}
    with c.cursor(row_factory=dict_row) as cur:
        r["expensive"] = (
            cur.execute("""select queryid::text,calls,round(total_exec_time::numeric,2) ms_total,round(mean_exec_time::numeric,2) ms_mean,rows,
          shared_blks_hit,shared_blks_read,temp_blks_written,wal_bytes::bigint,case
          when query ilike 'select pg_temp.load_images%' then 'load'
          when query ilike '%gallery_uploads%' then 'uploads'
          when query ilike '%gallery_images%' then 'images'
          when query ilike '%share_sync(%' or query ilike '%share_scope(%' then 'sync'
          else 'other' end as class
          from pg_stat_statements where dbid=(select oid from pg_database where datname=current_database())
          order by total_exec_time desc limit 25""").fetchall()
        )
        r["indexes"] = cur.execute("""select relname,indexrelname,idx_scan,idx_tup_read,idx_tup_fetch
          from pg_stat_user_indexes where relname~'^(gallery|share|album|storage|support|user)' order by relname,indexrelname""").fetchall()
        r["wal"] = cur.execute(
            "select wal_records,wal_fpi,wal_bytes::bigint,wal_buffers_full from pg_stat_wal"
        ).fetchone()
        r["last"] = (
            cur.execute("""select count(*)::int owners,sum(files)::int originals,count(*) filter(where n<>used_bytes)::int mismatches,
           count(*) filter(where reserved_bytes<>0)::int reservations from user_storage s join
           (select user_id,sum(original_bytes) n,count(*) files from gallery_images group by user_id) g using(user_id)""").fetchone()
        )
        assert r["last"] == dict(owners=10000, originals=1000000, mismatches=0, reservations=0)
    return r


def sample(c, r):
    c.execute("set statement_timeout='12s'")
    plans = {}
    for profile in [1, 101, 102]:
        u = point(c, profile)
        for key in [
            "GalleryStorage",
            "GalleryActivity",
            "GallerySummary",
            "GalleryFolderUsage",
            "GalleryImages",
            "first",
        ]:
            if key in ["GalleryActivity", "GalleryStorage"]:
                s = statement(c, key, u)
            else:
                s = statement(
                    c,
                    "GalleryImages" if key == "first" else key,
                    **(opts(c, u) | {"include_stats": key == "GalleryImages"}),
                )
            metrics = [explain(c, s) for i in range(3)]
            plans[f"{profile}/{key}"] = metrics[-1] | dict(times=[v["ms"] for v in metrics])
    r["plans"] = plans
    save("pulse", r)
    print(r["last"], {k: v["times"] for k, v in plans.items()})


if __name__ == "__main__":
    budget()
    with connect(user=ADMIN) as c:
        r = run(c)
    with connect(user=APP) as c:
        sample(c, r)
