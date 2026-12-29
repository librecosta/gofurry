"""Only for a fresh, loopback-only PostgreSQL 18 lab. Run from the repository root."""

import json, os, secrets, shutil, socket, subprocess as sp, sys, time
from pathlib import Path
import psycopg, psutil
from psycopg import sql
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

R = Path.cwd()
T = Path(__file__).resolve().parent
D = T.parents[1] / "data"
W = R / ".local" / "a1-db"
P = W / "cluster"
M = R / "services/api/migrations"
ADMIN = "lab_owner"
MIG = "gofurry_migrator"
APP = "gofurry_runtime"


def budget():
    if psutil.virtual_memory().available < 3 * 2**30 or shutil.disk_usage(R).free < 35 * 2**30:
        raise RuntimeError("Stop: RAM below 3 GiB or disk below 35 GiB")


def read():
    cfg = json.loads((W / "owner.json").read_text())
    if not 1024 < cfg["port"] < 65536 or P.is_symlink() or not (P / "PG_VERSION").exists():
        raise RuntimeError("Invalid lab")
    return cfg


def connect(db="gofurry", user=MIG, **opts):
    cfg = read()
    c = psycopg.connect(
        host="127.0.0.1",
        port=cfg["port"],
        dbname=db,
        user=user,
        password=cfg[user],
        autocommit=True,
        connect_timeout=3,
        application_name="a1-measure",
        **opts,
    )
    if (
        c.execute(
            "SELECT current_setting('cluster_name')='a1_isolated' AND inet_server_addr()='127.0.0.1' AND current_database() IN ('gofurry','postgres','lab_restore','lab_upgrade','lab_upgrade_next')"
        ).fetchone()[0]
        is not True
    ):
        c.close()
        raise RuntimeError("Refusing any non-lab operation")
    return c


def run(args, **kw):
    sp.run([str(x) for x in args], check=True, **kw)


def pgargs(user):
    cfg = read()
    return dict(
        env={
            **os.environ,
            "PGHOST": "127.0.0.1",
            "PGPORT": str(cfg["port"]),
            "PGUSER": user,
            "PGPASSWORD": cfg[user],
            "PGCLIENTENCODING": "UTF8",
        }
    )


def save(key, v):
    D.mkdir(parents=True, exist_ok=True)
    (D / (key + ".json")).write_text(
        json.dumps(v, indent=2, ensure_ascii=False, default=str) + "\n", encoding="utf8"
    )


def ctl(action):
    read()
    run(["pg_ctl", "-D", P.relative_to(R), "-l", (W / "server.log").relative_to(R), "-w", action])


def migrate(db, dir=M):
    cfg = read()
    with connect(db) as c:
        pass
    f = W / "migrate.yaml"
    f.write_text(
        'server:\n  address: 127.0.0.1:17321\nlogging:\n  slow_request: 1s\ndatabase:\n  host: 127.0.0.1\n  port: %s\n  user: %s\n  name: %s\n  password: "%s"\n  ssl_mode: disable\n  connect_timeout: 3s\n  max_connections: 5\n  min_connections: 0\n  max_connection_lifetime: 30m\n  max_connection_idle_time: 5m\n'
        % (cfg["port"], MIG, db, cfg[MIG])
    )
    try:
        run([W / "audit-api.exe", "migrate", "up", "--dir", dir, "--config", f])
    finally:
        f.unlink(missing_ok=True)


def setup():
    budget()
    if not M.is_dir() or (W / "owner.json").exists() or P.exists():
        raise RuntimeError("Need a fresh lab")
    W.mkdir(parents=True, exist_ok=True)
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        cfg = {"port": s.getsockname()[1], **{k: secrets.token_hex(24) for k in [APP, MIG, ADMIN]}}
    (W / "owner.json").write_text(json.dumps(cfg))
    pw = W / "init.secret"
    pw.write_text(cfg[ADMIN])
    try:
        import tempfile

        with tempfile.TemporaryDirectory(prefix="a1-pg-") as temp:
            share = shutil.copytree(
                Path(shutil.which("initdb")).resolve().parents[1] / "share", Path(temp) / "share"
            )
            run(
                [
                    "initdb",
                    "-L",
                    share,
                    "-U",
                    ADMIN,
                    "-A",
                    "scram-sha-256",
                    "--pwfile",
                    pw.relative_to(R),
                    "-D",
                    P.relative_to(R),
                    "--locale=C",
                    "--encoding=UTF8",
                    "--no-instructions",
                ]
            )
    finally:
        pw.unlink(missing_ok=True)
    with (P / "postgresql.conf").open("a") as f:
        f.write(
            """
cluster_name='a1_isolated'
listen_addresses='127.0.0.1'
shared_buffers='256MB'
work_mem='4MB'
maintenance_work_mem='64MB'
max_connections=115
max_parallel_workers_per_gather=1
statement_timeout='120s'
lock_timeout='12s'
shared_preload_libraries='pg_stat_statements'
pg_stat_statements.track='all'
track_io_timing=on
log_min_error_statement=panic
port=%s
"""
            % cfg["port"]
        )
    ctl("start")
    with connect("postgres", ADMIN) as c:
        run(["psql", "-X", "-q", "-d", "postgres", "-f", "deploy/database/provision.sql"], **pgargs(ADMIN))
        for u in [APP, MIG]:
            c.execute(sql.SQL("alter role {} password {}").format(sql.Identifier(u), sql.Literal(cfg[u])))
    run(["go", "-C", "services/api", "build", "-o", W / "audit-api.exe", "./cmd/api"])
    provision()


def provision():
    migrate("gofurry")
    run(["psql", "-X", "-q", "-d", "gofurry", "-f", "deploy/database/grants.sql"], **pgargs(MIG))
    with connect(user=ADMIN) as c:
        c.execute("CREATE EXTENSION IF NOT EXISTS pg_stat_statements")
    with connect(user=APP) as c:
        print(c.execute("select current_user, current_database(),version()").fetchone())
    with connect() as c:
        print(
            c.execute("select count(*),max(version_id) from goose_db_version where version_id>0").fetchone()
        )


if __name__ == "__main__":
    dict(setup=setup, provision=provision, stop=lambda: ctl("stop"), start=lambda: ctl("start"))[
        sys.argv[1]
    ]()
