"""Optional, one read-only catalog query on the explicitly selected dev host. No application rows."""

from lab import *
from space import pat
import yaml


def main():
    if sys.argv[1:] != ["--read-only-dev-catalog"]:
        raise SystemExit("Explicit dev opt-in required")
    cfg = yaml.safe_load((R / "config.yaml").read_text(encoding="utf8"))
    d = cfg["database"]
    if (
        cfg["gallery"]["environment"] != "development"
        or not d["name"].endswith("_dev")
        or "-dev-" not in d["host"].split(".")[0]
    ):
        raise ValueError("Development only")
    with psycopg.connect(
        host=d["host"],
        port=d["port"],
        user=d["user"],
        password=d["password"],
        dbname=d["name"],
        sslmode=d["ssl_mode"],
        connect_timeout=5,
        options="-c default_transaction_read_only=on -c statement_timeout=2500 -c lock_timeout=200",
        row_factory=dict_row,
    ) as c:
        assert c.execute("show transaction_read_only").fetchone()["transaction_read_only"] == "on"
        assert c.execute("select current_database() as db").fetchone()["db"] == d["name"]
        ti = []
        for i in range(6):
            t = time.perf_counter()
            c.execute("select 1").fetchone()
            ti.append(round(1000 * (time.perf_counter() - t), 2))
        raw = c.execute(
            """SELECT relname as name,pg_relation_size(oid) AS heap,pg_indexes_size(oid) AS indexes,
             coalesce(pg_total_relation_size(nullif(reltoastrelid,0)),0) AS toast,pg_total_relation_size(oid) AS total,
             (SELECT n_live_tup FROM pg_stat_user_tables WHERE relid=t.oid) AS estimated_rows
             FROM pg_class t WHERE relnamespace='public'::regnamespace AND relkind='r' AND relname~%s ORDER BY relname""",
            (pat,),
        ).fetchall()
        print(len(raw), ti)
        save(
            "dev-catalog",
            dict(
                category="catalog only, n_live_tup estimates",
                rtt_ms=ti,
                tables={r.pop("name"): r for r in raw},
            ),
        )


if __name__ == "__main__":
    main()
