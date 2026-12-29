from plans import *


def run_audit(c):
    result = {}
    with c.transaction(force_rollback=True):
        u = point(c, 101)

        def one(s, *p):
            return c.execute(s, (u, *p)).fetchone()

        def tier(t):
            c.execute("update users set membership_tier=%s where id=%s", (t, u))
            return one("""select p.tier,p.limit_bytes,s.used_bytes,p.weekly_bytes,p.weekly_files,p.links,p.items,p.albums,
             (select count(*) from storage_overages where user_id=s.user_id and ended_at is null)
             from users u join user_storage s on s.user_id=u.id join storage_policy p on p.tier=u.membership_tier where u.id=%s""")

        result["tiers"] = [
            tier(t) for t in ["free", "go", "plus", "pro", "go", "plus", "free", "pro", "free", "go", "free"]
        ]
        episode = one("select id from storage_overages where user_id=%s and ended_at is null")[0]

        def check(day):
            c.execute(
                "update storage_overages set started_at=statement_timestamp()-interval '1 day'*%s - interval '2 seconds' where id=%s",
                (day, episode),
            )
            c.execute(
                "update storage_reminders r set due_at=o.started_at+day_number*interval '1 day' from storage_overages o where o.id=r.episode_id and o.id=%s",
                (episode,),
            )
            start = time.perf_counter()
            one("select gallery_review(%s,true)")
            ms = round(1000 * (time.perf_counter() - start), 2)
            return dict(
                day=day,
                ms=ms,
                images=one("""select count(*),count(*) filter(where pending_since is not null),
             count(*) filter(where protected and pending_since is not null),sum(original_bytes) filter(where trash_id is not null),
             sum(original_bytes) filter(where pending_since is not null),sum(original_bytes) filter(where protected)
             from gallery_images where user_id=%s"""),
                visible=c.execute(
                    "select count(*) from inbox_events where episode=%s", (episode,)
                ).fetchone()[0],
            )

        result["timeline"] = [check(d) for d in [0, 90, 150, 173, 180, 203, 209]]
        assert [x["visible"] for x in result["timeline"]] == list(range(1, 8))
        c.execute(
            "update gallery_images set pending_since=now()-interval '29 days' where user_id=%s and pending_since is not null",
            (u,),
        )
        target = one(
            "select id from gallery_images where user_id=%s and pending_since is not null order by original_bytes desc limit 1"
        )[0]
        result["protect"] = c.execute(
            statement(
                c,
                "ChangeProtection",
                owner=u,
                folders=[],
                images=[target],
                environment="development",
                enable=True,
                remaining=1000000000,
            )
        ).fetchone()[:3]
        result["day209_replan"] = check(209)
        result["new_pending"] = one(
            "select count(*) from gallery_images where user_id=%s and pending_since>now()-interval '5 minutes'"
        )[0]
        result["late"] = [check(d) for d in [210, 365, 730]]
        result["count_after"] = one("select count(*) from gallery_images where user_id=%s")[0]
        result["restore_tier"] = tier("plus")
        result["pending_after_recovery"] = one(
            "select count(*) from gallery_images where user_id=%s and pending_since is not null"
        )[0]
        result["mail_cancelled"] = c.execute(
            "select count(*) from storage_reminders where episode_id=%s and mail_state='cancelled'",
            (episode,),
        ).fetchone()[0]
        tier("free")
        result["new_episode"] = one(
            "select id<>%s from storage_overages where user_id=%s and ended_at is null".replace(
                "select id<>%s", "select id<>" + sql.Literal(episode).as_string(c)
            )
        )[0]
        result["recovered_notifications"] = c.execute(
            "select count(*) from inbox_events where episode=%s and resolved_at is not null", (episode,)
        ).fetchone()[0]
        for t in ["pro", "free"] * 8:
            tier(t)
        result["cycles"] = one(
            "select count(*),count(*) filter(where ended_at is null) from storage_overages where user_id=%s"
        )
        result["policy"] = c.execute("select * from storage_policy").fetchall()
        assert (
            result["mail_cancelled"] == 7
            and result["cycles"][1] == 1
            and not result["pending_after_recovery"]
        )
        print(result)
        save("retention", result)


if __name__ == "__main__":
    with connect(user=APP) as c:
        run_audit(c)
