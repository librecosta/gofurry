from lab import *


def measure(db):
    with connect(db) as c:
        v = c.execute("""SELECT (select count(*) from gallery_uploads WHERE state='confirmed'),
        (select count(*) from gallery_images),(select sum(used_bytes)::bigint from user_storage),
        (select count(*) from share_items),(select count(*) from share_decisions),
        (select count(*) from gallery_images i left join gallery_uploads u on i.content_id=u.content_id where u.resources is distinct from i.resources),
        (select bit_xor(hashtextextended(i.resources::text,0)) from gallery_images i)""").fetchone()
        return v


def recover():
    from space import snapshot

    budget()
    a = measure("gofurry")
    t = time.perf_counter()
    dump = W / "only_synthetic.dump"
    if dump.exists():
        raise ValueError("Existing dump")
    run(
        [
            "pg_dump",
            "--exclude-extension=pg_stat_statements",
            "-Fc",
            "-Z",
            "3",
            "--no-owner",
            "-f",
            dump,
            "gofurry",
        ],
        **pgargs(MIG),
    )
    elapsed = time.perf_counter() - t
    with connect("postgres", ADMIN) as c:
        c.execute("create database lab_restore owner gofurry_migrator")
    t = time.perf_counter()
    run(
        ["pg_restore", "--exit-on-error", "--no-owner", "--role", MIG, "-d", "lab_restore", dump],
        **pgargs(ADMIN),
    )
    restore = time.perf_counter() - t
    b = measure("lab_restore")
    assert a == b and a[5] == 0
    info = dict(
        source=a, restored=b, backup_bytes=dump.stat().st_size, dump_seconds=elapsed, restore_seconds=restore
    )
    print(info, flush=True)
    save("backup", info)
    with connect("lab_restore") as c:
        snapshot(c, "restored")


if __name__ == "__main__":
    recover()
