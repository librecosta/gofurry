# GoFurry deployment

Use [Compose](compose/compose.yaml) with the matching Linux amd64 images `ghcr.io/librecosta/gofurry-api:sha-<full-sha>` and `ghcr.io/librecosta/gofurry-web:sha-<full-sha>` from one verified master commit. Record both digests. Preserve the host's overrides, deployment environment and existing external `librecosta-backend` network. Production checkouts follow master by fast-forward.

## Runtime

The Web build (`pnpm --filter @gofurry/web build`) first builds `apps/start/dist/` and `apps/workspace/dist/`. Nitro serves the standalone clients at `/start/` and `/workspace/` without SSR. Keep both paths and the existing API routes on one origin.

- Set `GOFURRY_API_IMAGE` and `GOFURRY_WEB_IMAGE` together. Use the existing private `API_CONFIG_FILE`, `WEB_CONFIG_FILE` and `API_DATA_DIR` mounts. Keep migration credentials separate. API and migration use UID 65532. Web uses the Node image's unprivileged user.
- Configure [API](compose/config.example.yaml), [Web](compose/web.example.yaml) and [maintenance](compose/migrate.example.yaml) from separate files. Follow the [content-mode rollout checks](../docs/main-content-confirmation.md), including removal of the obsolete API preview key. Keep the interaction HMAC key separate from the read credential. Match the public HTTPS origin on the interaction and Web sides.
- Keep Web and API on their declared application network with the existing gateway upstreams. Only API joins the database network. Preserve private Management access, the API service alias and the authenticated proxy boundary. Use separate Admin, inventory and results tokens. Never publish the Management listener.
- PostgreSQL holds durable records. Redis uses a dedicated user, DB 0 and the [scoped ACL](database/redis.acl.example) for cache, limits and deduplication. Configure dedicated object storage access and an HTTPS media origin. Back up objects and database references together. Mount [weather data](../docs/weather.md) read-only.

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

## Maintenance

On an empty PostgreSQL 18 instance use [provision.sql](database/provision.sql) once as administrator and set independent passwords securely. Existing installations retain all roles and data. The current database is `gofurry`. Historical CN provisioning files are outside the deployment path.

1. Check the selected master SHA, matching images, resolved Compose configuration, private mounts, current health and target migration status. Use the target API image with `migrate status --config /run/migrate.yaml --dir /app/migrations` and a read-only maintenance mount.
2. Verify a recoverable backup before changing schema or privileges. Pause affected writers. Run `migrate up` only for pending migrations as `gofurry_migrator`. Apply the same revision's [grants.sql](database/grants.sql) as that role after migrations or grant changes. Check `public.goose_db_version` through migration status. Serve only as `gofurry_runtime`.
3. Start the selected Web and API pair. Verify image IDs, health, SSR, [public and private reads](../docs/main-content-confirmation.md), staff access, uploads, provider sync and interaction writes. Check external assets separately.
4. Keep the previous SHA, digests and private configuration. Roll back images only with compatible schema and persistent state. On a partial migration or grants failure keep writers stopped. Database and object recovery require a separate verified procedure.

The [workflow](../.github/workflows/check.yml) verifies the merged develop PR against its successful release checks, exact parents and tested file tree, builds Go natively and SSR in an isolated container, then checks the running pair before publishing. `task check:docker` and `task check:containers` are dedicated packaging checks. They do not update running servers.
