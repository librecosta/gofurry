"""DB-only disposal cost including all gallery queries on the restored lab, rollback."""

from plans import *


def main(c):
    results = []
    for i in (2, 101, 102):
        uid = point(c, i)

        def counts():
            return c.execute(
                """select count(*),(select count(*) from gallery_cleanup where user_id=%s) from gallery_images where user_id=%s""",
                (uid, uid),
            ).fetchone()

        n = counts()
        for ms in (2000, 60000):
            budget()
            rec = dict(rows=n[0], budget_ms=ms, stages={})
            try:
                with c.transaction(force_rollback=True):
                    start = time.perf_counter()
                    for key in [
                        "LockLifecycle",
                        "RetireGallery",
                        "RemoveGalleryUploads",
                        "RemoveGalleryImages",
                        "RemoveUser",
                        "MediaWorkExists",
                    ]:
                        dt = ms - int(1000 * (time.perf_counter() - start))
                        if dt <= 0:
                            raise TimeoutError()
                        c.execute(f"set local statement_timeout={dt}")
                        t = time.perf_counter()
                        s = c.execute(statement(c, key, uid))
                        rec["stages"][key] = [s.rowcount, round(1000 * (time.perf_counter() - t), 2)]
                    c.execute("SET CONSTRAINTS ALL IMMEDIATE")
                    rec["pending"] = counts()[1]
                    assert n[0] == rec["pending"]
            except (TimeoutError, psycopg.errors.QueryCanceled):
                rec["timeout"] = key
            rec["elapsed_ms"] = round(1000 * (time.perf_counter() - start), 2)
            assert counts() == n
            print(rec, flush=True)
            results.append(rec)
            save("dispose", results)
            if "timeout" not in rec:
                break


if __name__ == "__main__":
    with connect("lab_restore", APP) as c:
        main(c)
