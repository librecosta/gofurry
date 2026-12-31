# GoFurry deployment

Use [Compose](compose/compose.yaml) with the matching Linux amd64 images `ghcr.io/librecosta/gofurry-api:sha-<full-sha>` and `ghcr.io/librecosta/gofurry-web:sha-<full-sha>` from one verified master commit. Record both digests. Preserve the host's overrides, deployment environment and existing external `librecosta-backend` network. Production checkouts follow master by fast-forward.

## Runtime

The Web build (`pnpm --filter @gofurry/web build`) first builds `apps/start/dist/` and `apps/workspace/dist/`. Nitro serves the standalone clients at `/start/` and `/workspace/` without SSR. Keep both paths and the existing API routes on one origin.

- Set `GOFURRY_API_IMAGE` and `GOFURRY_WEB_IMAGE` together. Use the existing private `API_CONFIG_FILE`, `WEB_CONFIG_FILE` and `API_DATA_DIR` mounts. Keep migration credentials separate. API and migration use UID 65532. Web uses the Node image's unprivileged user.
- Configure [API](compose/config.example.yaml), [Web](compose/web.example.yaml) and [maintenance](compose/migrate.example.yaml) from separate files. Follow the [content-mode rollout checks](../docs/main-content-confirmation.md), including removal of the obsolete API preview key. Keep the interaction HMAC key separate from the read credential. Match the public HTTPS origin on the interaction and Web sides.
- Keep Web and API on their declared application network with the existing gateway upstreams. Only API joins the database network. Preserve private Management access, the API service alias and the authenticated proxy boundary. Use separate Admin, inventory and results tokens. Never publish the Management listener.
- PostgreSQL holds durable records. Use distinct valkey.cache and valkey.state endpoints and credentials in DB 0. Ops provisions separate scoped ACLs. The [combined test ACL](database/valkey.acl.example) is for isolated fixtures only. Cache stores public content, suggestions and weather. State owns login, admission, weather cooldown and locks, navigation and uncommitted share counters. Configure dedicated object storage access and an HTTPS media origin. Back up objects and database references together. Mount [weather data](../docs/weather.md) read-only.

## Start delivery

Serve `/start/` and `/workspace/` through Web and retain the existing API routing. Only hashed files under `/start/assets/` and `/workspace/assets/` have a one-year immutable lifetime for these clients. Honor each document's `private, no-store` and script hash. Do not rewrite inline scripts or cache errors. Check the [weather license prerequisites](../docs/weather.md) before rollout.

At the gateway verify Brotli or gzip on a hashed script and stylesheet with `curl -sSI -H 'Accept-Encoding: br, gzip' "$url"`. Verify `Vary: Accept-Encoding` for negotiated responses, the correct MIME type and that the identity variant works. Keep prior SHA image references for compatible recovery.

## Managed accounts and avatars

Use the [production API example](compose/config.example.yaml) with the
[managed registration](../docs/accounts.md#production-identity-transport).
Preserve the existing Vault key. Only the API uses the internal Identity
address. Enable the optional avatar block after the
[manual Edge deployment](../docs/avatars.md#production-cutover). Keep both
the upload key and user bucket credentials separate from editorial storage.

### Community upgrades

Keep catalog-only installations distinct from installations with user content.
For full community service enable Identity, avatar and private Gallery storage,
and both Valkey instances. Check actual object permissions and the private
Management connection in addition to readiness. Do not use a successful
catalog-only startup to accept the account paths.

During a coordinated maintenance window drain public writes, uploads and Admin
mutations. If `public.community_limits` exists, check for rows with
`until_at IS NULL OR until_at > now()` before applying migration 202612310031.
Stop for an active restriction. Preserve its original scope and expiry.
Apply migrations and grants with writers stopped. Use matching API and Web
images, update Edge for cover support and verify the [avatar cutover](../docs/avatars.md#production-cutover)
before opening traffic. Serve `/community-data` through Web and
`/api/v1/profile-avatar/` through API. Preserve conditional requests and bypass
shared caches for both routes. Keep legacy bucket aliases closed on rollback.
Do not run an older moderation client against new decisions.

## Maintenance

On an empty PostgreSQL 18 instance use [provision.sql](database/provision.sql) once as administrator and set independent passwords securely. Existing installations retain all roles and data. The current database is `gofurry`. Historical CN provisioning files are outside the deployment path.

1. Check the selected master SHA, matching images, resolved Compose configuration, private mounts, current health and target migration status. Use the target API image with `migrate status --config /run/migrate.yaml --dir /app/migrations` and a read-only maintenance mount.
2. Verify a recoverable backup before changing schema or privileges. Pause affected writers. Run `migrate up` only for pending migrations as `gofurry_migrator`. Apply the same revision's [grants.sql](database/grants.sql) as that role after migrations or grant changes. Check `public.goose_db_version` through migration status. Serve only as `gofurry_runtime`.
3. Start the selected Web and API pair. Verify image IDs, health, SSR, [public and private reads](../docs/main-content-confirmation.md), staff access, uploads, provider sync and interaction writes. Check external assets separately.
4. Keep the previous SHA, digests and private configuration. Roll back images only with compatible schema and persistent state. On a partial migration or grants failure keep writers stopped. Database and object recovery require a separate verified procedure.

The [workflow](../.github/workflows/check.yml) verifies the merged develop PR against its successful release checks, exact parents and tested file tree, builds Go natively and SSR in an isolated container, then checks the running pair before publishing. `task check:docker` and `task check:containers` are dedicated packaging checks. They do not update running servers.

## Private media recovery

Build `go build -o /usr/local/bin/gofurry-recovery ./cmd/recovery` from services/api on the operations host with PostgreSQL 18 clients. Install the [oneshot](database/gofurry-backup.service) and [timer](database/gofurry-backup.timer) for a dedicated, unprivileged `gofurry-backup` user. Adapt the maintenance YAML path and state mount before enabling the timer. Restrict the directory to 0700 and the YAML and artifacts to 0600. Use a separate encrypted failure domain for completed directories. Checksums detect corruption, not hostile replacement. Never restore untrusted SQL archives.

```sh
dr=/usr/local/bin/gofurry-recovery
root=/var/lib/gofurry-backup
"$dr" backup --root "$root" --environment production --config /etc/gofurry/backup.yaml
"$dr" status --root "$root"
"$dr" verify --root "$root" --id "$id"
"$dr" prune --root "$root" --days 14
```

The timer runs twice daily and prunes only after success. Monitor nonzero exits, including a snapshot age over 24 hours. The dump and expected inventory use one exported snapshot. The inventory contains sensitive object keys, not the bytes. Copy the whole UUID directory. A partial directory or abandoned lock requires operator inspection after all writers have stopped. Never treat an old database as proof that an object or grant may be restored.

1. Drain traffic, stop **all** API, management and job instances, isolate storage writes and outbound effects, preserve the incident state and use a **fresh isolated cluster** with the migration and runtime roles. Create `gofurry_restore_incident` from template0 owned by `gofurry_migrator`. Revoke database privileges from PUBLIC and runtime. Point a separate migrator YAML at that database. Confirm the exact target below. Do not reuse a failed target.
2. Run the dry run and explicit restore. The committed hold, denied runtime connection and reserved database name exclude ordinary listeners. Restore invalidates local sessions and dynamic checkpoints. Check the matching schema and apply [grants](database/grants.sql) as migrator without granting CONNECT. Keep all traffic closed even after successful checks.

```sh
target=127.0.0.1:5432/gofurry_restore_incident
"$dr" restore --root "$root" --id "$id" --config "$isolated" --target "$target"
"$dr" restore --root "$root" --id "$id" --config "$isolated" --target "$target" --apply
"$dr" audit --root "$root" --id "$id" --config "$isolated" --target "$target"
api gallery storage-check --config "$isolated" --json
```

3. Use `api gallery object-check --help` for bounded account checks. For a private inventory, `scan --root "$root" --id "$id" --config "$storage" --prefix gallery/` uses one LIST page and bounded HEADs. Capture private JSONL and the separate progress stream. Resume with `--after` only after a successful page, then repeat for `support/`. Hold writers throughout. Supply `compare --root "$root" --id "$id" --inventory "$file"` with sorted unique observations (bucket, key in byte order, point, environment, state, bytes, mime and sha256 when known). Only use `--complete` with independently verified coverage of **all** namespaces. Missing, uncertain and extra objects require review. Never automatically delete them.
4. Independently reconcile post-snapshot deletion and Identity facts, membership, shares, restrictions, pending uploads, leases, retirement acknowledgements, notifications and deliveries. Use a fresh Valkey namespace and invalidate old proofs. If authoritative evidence is unavailable, stay isolated. No command automatically opens access.
5. After documented approval and reconciliation, while offline, remove only the recovery hold table and schema. Rename the database to `gofurry` on the replacement cluster, reapply grants, verify runtime permissions and migrations, then start one instance behind a closed gateway. Startup runs maintenance immediately. Verify readiness, access and task effects before progressively routing traffic. Retain the original incident cluster offline.

For an urgent image build, open [Manual Publish](https://github.com/librecosta/gofurry/actions/workflows/manual-publish.yml) and select `master` or `develop` under **Run workflow**. The run builds its event SHA without CI or PR proof. It still checks the containers and verifies both GHCR pulls. Only the current master promotes production tags. Use the two verified `sha-<full-sha>` images in the run summary. Production updates require a revision on master.

[Browser Regression](https://github.com/librecosta/gofurry/actions/workflows/browser-regression.yml) runs separately on master pushes or manual dispatch. Investigate failures on the reported revision. Do not retry a test to establish a pass.
