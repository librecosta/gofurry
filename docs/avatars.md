# Static avatars

[Product accounts](accounts.md) own the current version. The browser crops and encodes three static WebP files locally. [GoFurry Edge](../services/edge/) validates and stores them. The API handles authorization, profile changes and deletion. Keep binary data out of API requests, shared HTML and logs.

## Browser contract

Use the [account write preconditions](accounts.md#browser-contract) on API writes. No password prompt is needed. Keep tokens and receipts in memory only.

1. Send an empty `POST /api/v1/me/avatar/uploads`. Expect `upload_id`, `upload_url`, `upload_token`, `expires_at` and `confirm_before`. A new request supersedes any unconfirmed version. A rolling Valkey window admits three requests per account per minute. A Valkey outage blocks new grants.
2. POST one `FormData` to the returned Edge URL with `Authorization: Bearer <upload_token>` and `credentials: 'omit'`. Let the browser set the boundary. Use exactly three `image/webp` files and at most 1 MiB including framing. Send `small` (64×64, 32 KiB), `medium` (256×256, 128 KiB) and `large` (512×512, 512 KiB). Edge checks RIFF, chunk order, coded dimensions, transparency and a bounded optional Canvas RGB profile, then decodes each file through libwebp. No animation, EXIF, XMP or transformations. It does not compare visual content.
3. Send the returned `{"receipt":"…"}` as JSON to `POST /api/v1/me/avatar/uploads/{upload_id}/complete`. The API checks the current UID, account, pending version and deadline under lock. Repeating the current confirmation within the deadline is idempotent. PostgreSQL charges at most 20 committed changes per UTC calendar day.
4. An empty `DELETE /api/v1/me/avatar` invalidates outstanding work and removes the reference even at quota. Both mutation results and the authenticated profile contain `avatar`, either null (use the UI default) or an object with direct `small`, `medium` and `large` URLs.

On an uncertain confirmation read `/api/v1/me` and retry only the same receipt within its deadline. For an uncertain Edge upload, expired grant or superseded intent, start with a new grant. A session change requires discarding the old form. Respect 429 limits and retry transient 503s without signing out.

## Protocol and retention

Sign the ASCII bytes of `v1.<purpose>.<environment>.<upload_id>.<uid>.<issued>.<expires>` with HMAC-SHA256 and append a dot and the unpadded base64url MAC. Use canonical lowercase UUIDv7, decimal UID and Unix seconds. The exclusive deadline is issuance plus 300 seconds for `avatar-upload` and the **same issuance** plus 900 seconds for `avatar-complete`. The shared [test vector](../services/edge/tests/vector.json) uses public test material only.

The API starts both windows two seconds before its current whole second to accommodate a slightly slower Edge clock. Use the returned deadlines. Both verifiers enforce strict expiry without a grace period.

Three sequential create-only puts to `{uid}/avatar/{upload_id}/{64,256,512}.webp` must all succeed. The first conditional put selects one writer. Edge checks expiry before each write and caps the write phase at 15 seconds. Even unconfirmed versions are public to anyone who knows a URL. Successful confirmation consumes the job and stores the precise prefix, which survives a founder UID adjustment. An outstanding grant from before renumbering cannot confirm.

The account maintenance loop claims up to 50 unreferenced versions each minute with four workers and a ten-second budget. It deletes three exact keys outside the transaction. Collection starts after the confirmation deadline. Work first collected before minute 20 remains for a late-write sweep at or after minute 20. Failed leases retry with backoff capped at an hour. Monitor `avatar cleanup batch` and deferred maintenance. Keep the storage configuration available while any references or work remain. Drain both before switching backends on one database.

Logout and revocation preserve the avatar. Recoverable closure invalidates pending changes and keeps the current avatar. Final deletion retains cleanup work independently of the profile. Both Identity deletion ACK and product close wait for origin deletion. Existing cached copies can outlive deletion (browser max-age 3600, shared s-maxage 86400).

## Configuration and manual deployment

Apply migrations and runtime grants first. Omit `avatars` to run without uploads. Use [the API example](../config.example.yaml) with independent public-bucket credentials and a stable, environment-specific 32-byte random key encoded as unpadded base64url. Keep API credentials out of the Worker. Only its `AVATARS` R2 binding touches storage.

- For local simulation enable loopback development, use `http://127.0.0.1:8787` as both endpoint and Edge base, append `/gofurry-user-public-dev` for the public base and use `local` for both dummy S3 fields. Put the matching `UPLOAD_SIGNING_KEY` and `ALLOWED_ORIGINS` (comma-separated exact Web origins, no paths) in the ignored `services/edge/.dev.vars.development`. Run `task dev:edge` alongside the API and Web. Stop with Ctrl+C. Only the local entry adds GET and path-style DELETE for simulated R2. Keep it on loopback.
- `task check:edge` runs type checking, a Wrangler dry build and workerd tests with local R2. CI includes it in `task check:fast` and needs no Cloudflare credentials.
- From the root, run `pnpm --filter @gofurry/edge exec wrangler login` and verify `pnpm --filter @gofurry/edge exec wrangler whoami`. Inspect [environment bindings](../services/edge/wrangler.jsonc). Keep the separate [Gallery secret](gallery-storage.md#configuration-and-checks) in the same ignored file. Avoid process overrides. `task deploy:edge:dev` explicitly sends the development values with the deployment of `gofurry-edge-dev`, including the custom domain `edge-dev.gofurry.com` and dev bucket. Use the HTTPS settings in the API example after checking preflight and the binding.

### Production cutover

1. Confirm the target account and the [production bindings](../services/edge/wrangler.jsonc).
   Connect `usercontent.gofurry.com` to the public R2 bucket `gofurry-user-public`.
   The Worker binds this bucket as `AVATARS`. Its custom domain is
   `edge.gofurry.com` and the only allowed Web origin is `https://gofurry.com`.
   Keep the editorial bucket `gofurry-assets-prod` and its credentials separate.
2. Use an independent 32-byte random value in unpadded base64url as both
   `avatars.upload_signing_key` in the [private API YAML](../deploy/compose/config.example.yaml)
   and the production Worker secret `UPLOAD_SIGNING_KEY`. Never reuse the
   Identity Vault key or development values. Give the API dedicated object
   read/write credentials scoped to the user bucket for verification and cleanup.
3. First deployment requires the secret in the upload. On the authorized
   operator machine prepare the ignored `services/edge/.dev.vars.production`
   with `UPLOAD_SIGNING_KEY` and a separate `GALLERY_SIGNING_KEY`, restrict file access and run
   `task deploy:edge:production CONFIRM=gofurry-edge-production WITH_SECRETS=true`
   from the root. Keep the value in protected storage and remove the transfer
   file after use. The production target and confirmation remain fixed.
4. For subsequent releases use `task deploy:edge:production CONFIRM=gofurry-edge-production`
   to inherit the existing Worker secrets. CI never deploys Edge. Coordinate
   any key change with the API and drain outstanding grants first.
5. Verify preflight from the exact Web origin, then enable the API block
   alongside managed accounts. Check upload, completion, public reads and
   cleanup with approved disposable objects.
