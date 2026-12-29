"""Collect nested planner evidence from the unchanged share_sync through auto_explain in one trusted lab session."""

from plans import *


def run_lab(c):
    c.execute("LOAD 'auto_explain'")
    c.execute("""SET auto_explain.log_format = 'json'; SET auto_explain.log_level='notice';
      SET auto_explain.log_analyze=on; SET auto_explain.log_buffers=on; SET auto_explain.log_timing=off;
      SET auto_explain.log_nested_statements=on; SET auto_explain.log_verbose=off;
      SET auto_explain.log_min_duration='0ms'; SET role gofurry_runtime; SET client_min_messages='notice'""")
    out = []

    def receive(diag):
        m = diag.message_primary
        if "plan:" not in m:
            return
        p = json.loads(m.split("plan:", 1)[1])
        nodes = []

        def walk(n):
            nodes.append(
                {
                    k: n[k]
                    for k in (
                        "Node Type",
                        "Join Type",
                        "Index Name",
                        "Relation Name",
                        "Plan Rows",
                        "Actual Rows",
                        "Actual Loops",
                        "Rows Removed by Join Filter",
                        "Rows Removed by Filter",
                        "Temp Written Blocks",
                        "Shared Hit Blocks",
                        "Shared Read Blocks",
                        "Sort Method",
                        "Index Searches",
                    )
                    if k in n
                }
            )
            for sub in n.get("Plans", []):
                walk(sub)

        walk(p["Plan"])
        out.append(
            dict(ms=float(m.split("duration:")[1].split()[0]), kind=p["Query Text"][:18].strip(), nodes=nodes)
        )

    c.add_notice_handler(receive)
    with c.transaction(force_rollback=True):
        owner = point(c, 102)
        link = c.execute("select id from gallery_shares where owner=%s and sync", (owner,)).fetchone()[0]
        c.execute("set local statement_timeout='25s'")
        s = "select share_sync(s,2000,false) from gallery_shares s where id=%s"
        album = c.execute(
            "insert into gallery_albums(owner,name,rank) values(%s,'Profile',9) returning id", (owner,)
        ).fetchone()[0]
        c.execute("update gallery_shares set target=%s where id=%s", (album, link))
        c.execute("delete from share_items where link=%s", (link,))
        c.execute(
            "insert into album_members select %s,%s,id,row_number() over(order by id) from gallery_images where user_id=%s and trash_id is null limit 2000",
            (owner, album, owner),
        )
        c.execute(s, (link,))
        out.clear()
        c.execute(s, (link,))

    for r in out:
        print(
            r["ms"],
            r["kind"],
            max(n.get("Rows Removed by Join Filter", 0) * n["Actual Loops"] for n in r["nodes"]),
        )
    assert out
    save("nested-live", out)


if __name__ == "__main__":
    with connect("gofurry", ADMIN) as c:
        run_lab(c)
