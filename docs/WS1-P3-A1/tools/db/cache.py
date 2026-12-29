"""Use native PREPARE to distinguish generic-plan risk from the default auto policy."""

from plans import *


def profile(c):
    query = Q["GalleryImages"]
    keys = list(dict.fromkeys(re.findall(r"sqlc\.n?arg\((\w+)\)", query)))
    bound = re.sub(r"sqlc\.n?arg\((\w+)\)", lambda m: "$" + str(keys.index(m[1]) + 1), query)
    r = []
    for mode in ("auto", "force_generic_plan", "force_custom_plan"):
        c.execute("set plan_cache_mode=" + mode)
        c.execute("prepare browse as " + bound)
        for i in [1, 2, 3, 101, 102, 101, 102, 101]:
            uid = point(c, i)
            params = opts(c, uid)
            for stats in [False, True]:
                params["include_stats"] = stats
                s = "execute browse(" + ",".join(sql.Literal(params[k]).as_string(c) for k in keys) + ")"
                p = explain(c, s)
                g, custom = c.execute(
                    "select generic_plans,custom_plans from pg_prepared_statements where name='browse'"
                ).fetchone()
                print(mode, i, stats, p["ms"], g, custom)
                r.append(dict(mode=mode, profile=i, stats=stats, generic=g, custom=custom, plan=p))
        c.execute("deallocate browse")
    save("cache", r)


if __name__ == "__main__":
    with connect("lab_restore", APP) as c:
        profile(c)
