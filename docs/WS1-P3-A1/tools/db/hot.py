"""Direct DB service curves on the dedicated cluster. Excludes TCP startup, includes local round trip."""

from lab import *
import concurrent.futures as cf, threading, statistics, math


def pctl(xs, p):
    return sorted(xs)[math.ceil(len(xs) * p / 100) - 1]


def visit(c, key, op):
    result = c.execute(
        "SELECT share_visit(%s,1,false,%s,0,null,'development')->>'total'", (key, op)
    ).fetchone()[0]
    if result != "19":
        raise ValueError("fixture must have 19 visible members")


def bench(c, conns, keys, op, same):
    budget()
    tab = connect(user=ADMIN)
    count = len(conns)
    gates = threading.Barrier(count + 1)
    loops = math.ceil(300 / count)
    lat = []
    errors = []
    samples = []

    def worker(i):
        client = conns[i]
        gates.wait(timeout=15)
        for j in range(loops):
            t = time.perf_counter()
            try:
                visit(client, keys[0 if same else i], op)
            except Exception as ex:
                errors.append(getattr(ex, "sqlstate", None) or type(ex).__name__)
            else:
                lat.append((time.perf_counter() - t) * 1000)

    def wal():
        return tab.execute("select pg_current_wal_insert_lsn()-'0/0'::pg_lsn").fetchone()[0]

    def cpu():
        return sum(sum(x.cpu_times()[:2]) for x in procs)

    procs = [psutil.Process(cc.info.backend_pid) for cc in conns]
    with cf.ThreadPoolExecutor(max_workers=count) as exe:
        jobs = [exe.submit(worker, i) for i in range(count)]
        w0 = wal()
        c0 = cpu()
        start = time.perf_counter()
        gates.wait(timeout=15)
        while not all(x.done() for x in jobs):
            samples.append(
                tab.execute("""select count(*) filter(where state='active'), count(*) filter(where wait_event_type='Lock')
              from pg_stat_activity where datname=current_database() and pid<>pg_backend_pid()""").fetchone()
            )
            time.sleep(0.01)
        for j in jobs:
            j.result()
        elapsed = time.perf_counter() - start
        w1 = wal()
        c1 = cpu()
    tab.close()
    return dict(
        concurrency=count,
        op=op,
        distribution="single" if same else "distinct",
        seconds=round(elapsed, 3),
        ok=len(lat),
        errors={e: errors.count(e) for e in set(errors)},
        rps=round(len(lat) / elapsed, 2),
        p50=round(pctl(lat, 50), 2),
        p95=round(pctl(lat, 95), 2),
        p99=round(pctl(lat, 99), 2) if len(lat) >= 300 else None,
        mean=round(statistics.mean(lat), 2),
        wal_bytes=int(w1 - w0),
        pg_cpu_seconds=round(c1 - c0, 3),
        peak_active=max(a for a, b in samples),
        max_lock_waiters=max(b for a, b in samples),
        polls=len(samples),
        avg_waiters=round(statistics.mean(b for a, b in samples), 2),
        approx_lock_ms_per_call=round(elapsed * 1000 * statistics.mean(b for a, b in samples) / len(lat), 2),
    )


def main():
    results = []
    with connect(user=APP) as c:
        keys = [
            r[0]
            for r in c.execute("""SELECT slug FROM gallery_shares s join users u on u.id=s.owner WHERE uid between 21000201 and 21000300
          AND phase='active' AND expires IS NULL AND NOT sync ORDER BY uid""")
        ]
        assert len(keys) == 100
        sessions = []

        def make(i):
            client = connect(user=APP)
            client.execute("SET statement_timeout='5s'")
            visit(client, keys[i], "page")
            return client

        try:
            for count in (1, 10, 25, 50, 100):
                with cf.ThreadPoolExecutor(max_workers=5) as pool:
                    sessions.extend(pool.map(make, range(len(sessions), count)))
                for same, op in [(True, "visit"), (False, "visit"), (True, "page")]:
                    v = bench(c, sessions, keys, op, same)
                    print(v, flush=True)
                    results.append(v)
                    save("hot", results)
                    if sum(v["errors"].values()) > 10:
                        raise RuntimeError("stop on excess errors")
        finally:
            for cc in sessions:
                cc.close()


if __name__ == "__main__":
    main()
