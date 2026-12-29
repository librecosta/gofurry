"""Plain targeted VACUUM only in isolated S2, never on the observational connection."""

from plans import *


def snap(c):
    a = point(c, 1)
    out = {}
    for k in ("GalleryStorage", "GalleryActivity"):
        out[k] = [explain(c, statement(c, k, a)) for _ in range(3)]
    out["stats"] = c.execute("""select n_live_tup,n_dead_tup,autovacuum_count,pg_total_relation_size(relid)
                       from pg_stat_user_tables where relname='gallery_uploads'""").fetchone()
    return out


if __name__ == "__main__":
    with connect() as c:
        assert c.execute("select count(*) from gallery_images").fetchone()[0] == 1000000
        out = {"before": snap(c)}
        budget()
        start = time.perf_counter()
        c.execute("vacuum (analyze) gallery_uploads")
        out["seconds"] = round(time.perf_counter() - start, 3)
        out["after"] = snap(c)
        for k in ["before", "after"]:
            print(k, out[k]["stats"], [(v["ms"], v["hit"], v["read"]) for v in out[k]["GalleryStorage"]])
        save("postvac", out)
