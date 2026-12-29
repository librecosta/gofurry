"""Quantify reusable heap space after plain VACUUM; no rewriting of the table."""

from lab import *

with connect("lab_upgrade_next", ADMIN) as c:
    with c.transaction(force_rollback=True):
        c.execute("create extension if not exists pgstattuple")
        vals = {}
        for key in json.loads((D / "churn.json").read_text(encoding="utf8"))[-1]["tables"]:
            with c.cursor(row_factory=dict_row) as cur:
                v = cur.execute(
                    """SELECT table_len,tuple_count,tuple_len,dead_tuple_count,dead_tuple_len,free_space,free_percent
                 FROM pgstattuple(%s::regclass)""",
                    (key,),
                ).fetchone()
                vals[key] = v
        print(
            "heap, live, dead, free",
            *[
                sum(r[k] for r in vals.values())
                for k in ["table_len", "tuple_len", "dead_tuple_len", "free_space"]
            ],
        )
        save("churn-space", vals)
