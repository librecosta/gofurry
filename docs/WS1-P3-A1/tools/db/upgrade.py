"""Previous real schema, simulated migration abort, official upgrade. Dedicated lab only."""

from seed import *


def mark(c):
    return c.execute("""select (select max(version_id) from goose_db_version),count(*),sum(original_bytes)::bigint,
           bit_xor(hashtextextended(resources::text,0)), (select sum(used_bytes)::bigint from user_storage),
           (select count(*) from share_items), (select count(*) from gallery_uploads) from gallery_images""").fetchone()


def main():
    prev = W / "previous-run"
    prev.mkdir(exist_ok=False)
    for path in sorted(M.glob("*.sql"))[:-1]:
        shutil.copy(path, prev / path.name)
    with connect("postgres", ADMIN) as c:
        c.execute("CREATE DATABASE lab_upgrade_next OWNER gofurry_migrator")
    migrate("lab_upgrade_next", prev)
    with connect("lab_upgrade_next") as c:
        prepare(c)
        with c.transaction():
            owners(c, 0, 2)
            c.execute("select pg_temp.load_images(1,1100)")
            c.execute("""insert into gallery_shares(id,owner,slug,kind,sync,title,description,nsfw,download,strip,allow_save,bulk,identity_visible,names,credits,paths)
            values(pg_temp.a(8,1),pg_temp.a(1,2),repeat('a',52),'selection',false,'Historic','',false,'preview',true,true,true,false,false,false,false)""")
            c.execute("""insert into share_items(owner,link,image,pinned,rank)
            select pg_temp.a(1,2),pg_temp.a(8,1),pg_temp.a(2,n),pg_temp.a(3,n),j from input where u=2 and j<=10""")
        a = mark(c)
        assert a[0] == 202612310002 and a[1] == 1100
        f = prev / "202612310003_lab_abort.sql"
        f.write_text("-- +goose Up\nCREATE TABLE a1_fail_marker(v int);\nSELECT 1/0;\n")
        try:
            migrate("lab_upgrade_next", prev)
        except sp.CalledProcessError:
            pass
        else:
            raise RuntimeError("migration should abort")
        b = mark(c)
        assert b == a and c.execute("select to_regclass('a1_fail_marker')").fetchone()[0] is None
        migrate("lab_upgrade_next")
        after = mark(c)
        assert after[1:] == a[1:] and after[0] == 202612310003
    grants = (
        (R / "deploy/database/grants.sql")
        .read_text()
        .replace("'gofurry'", "'lab_upgrade_next'")
        .replace("DATABASE gofurry ", "DATABASE lab_upgrade_next ")
    )
    run(["psql", "-X", "-q", "-d", "lab_upgrade_next"], input=grants.encode(), **pgargs(MIG))
    with connect("lab_upgrade_next", APP) as c:
        n = c.execute(
            """select share_visit(slug,1,false,'page',0,null,'development')->>'total' from gallery_shares"""
        ).fetchone()[0]
        assert n == "10"
        save("upgrade", dict(old=a, after_aborted_migration=b, after=after, viewer_count=n))


if __name__ == "__main__":
    main()
