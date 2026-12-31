# Static avatars

[Product accounts](accounts.md) own the current version. The browser crops and encodes three static WebP files locally. [GoFurry Edge](../services/edge/) validates and stores them. The API handles authorization, profile changes and deletion. Keep uploads on Edge. Return public rendition URLs from the API and load the bytes directly from the user media CDN. Keep binary data out of shared HTML and logs.

## Browser contract

Use the [account write preconditions](accounts.md#browser-contract) on API writes. No password prompt is needed. Keep tokens and receipts in memory only.

1. Send an empty `POST /api/v1/me/avatar/uploads`. Expect `upload_id`, `upload_url`, `upload_token`, `expires_at` and `confirm_before`. A new request supersedes any unconfirmed version. A rolling Valkey window admits three requests per account per minute. A Valkey outage blocks new grants.
2. POST one `FormData` to the returned Edge URL with `Authorization: Bearer <upload_token>` and `credentials: 'omit'`. Let the browser set the boundary. Use exactly three `image/webp` files and at most 1 MiB including framing. Send `small` (64×64, 32 KiB), `medium` (256×256, 128 KiB) and `large` (512×512, 512 KiB). Edge checks RIFF, chunk order, coded dimensions, transparency and a bounded optional Canvas RGB profile, then decodes each file through libwebp. No animation, EXIF, XMP or transformations. It does not compare visual content.
3. Send the returned `{"receipt":"…"}` as JSON to `POST /api/v1/me/avatar/uploads/{upload_id}/complete`. The API checks the current UID, account, pending version and deadline under lock. Repeating the current confirmation within the deadline is idempotent. PostgreSQL charges at most 20 committed changes per UTC calendar day.
4. An empty `DELETE /api/v1/me/avatar` invalidates outstanding work and removes the reference even at quota. Both mutation results and the authenticated profile contain `avatar`, either null (use the UI default) or an object with public CDN `small`, `medium` and `large` URLs.

On an uncertain confirmation read `/api/v1/me` and retry only the same receipt within its deadline. For an uncertain Edge upload, expired grant or superseded intent, start with a new grant. A session change requires discarding the old form. Respect 429 limits and retry transient 503s without signing out.

## Protocol and retention

Sign the ASCII bytes of `v1.<purpose>.<environment>.<upload_id>.<uid>.<issued>.<expires>` with HMAC-SHA256 and append a dot and the unpadded base64url MAC. Use canonical lowercase UUIDv7, decimal UID and Unix seconds. The exclusive deadline is issuance plus 300 seconds for `avatar-upload` and the **same issuance** plus 900 seconds for `avatar-complete`. The shared [test vector](../services/edge/tests/vector.json) uses public test material only.

The API starts both windows two seconds before its current whole second to accommodate a slightly slower Edge clock. Use the returned deadlines. Both verifiers enforce strict expiry without a grace period.

Three sequential create-only puts to private `GALLERY` keys `staging/{uid}/avatar/{upload_id}/{64,256,512}.webp` must all succeed. The first conditional put selects one writer. Edge checks expiry before each write and caps the write phase at 15 seconds. Store each object as `private, no-store`. The API fingerprints the private 256 rendition before confirmation. Successful confirmation consumes the job and stores the precise prefix, which survives a founder UID adjustment. An outstanding grant from before renumbering cannot confirm.

The account maintenance loop claims up to 50 unreferenced versions each minute with four workers and a ten-second budget. It deletes three exact keys outside the transaction. Collection starts after the confirmation deadline. Work first collected before minute 20 remains for a late-write sweep at or after minute 20. Failed leases retry with backoff capped at an hour. Monitor `avatar cleanup batch` and deferred maintenance. Keep the storage configuration available while any references or work remain. Drain both before switching backends on one database.

Logout and revocation preserve the avatar. Recoverable closure invalidates pending changes and keeps the current avatar. Final deletion retains cleanup work independently of the profile. Both Identity deletion ACK and product close wait for origin deletion. The original UID in a key can differ from the current UID.

## Publication and removal

After the transaction commits, the API authorizes Edge for 30 seconds to publish only that version. The server-only POST to `/v1/cover` binds purpose, environment, UID, asset and, for crops, revision, dimensions and layout. The Worker copies confirmed avatar renditions to `AVATARS` under `{uid}/avatar/{upload_id}/{64,256,512}.webp` and discards staging. An upload grant or receipt cannot publish. A pending `profile_image_hashes.publish_after` survives failures. Account maintenance retries up to eight due versions per pass with a minute lease. Investigate repeated `profile publication deferred` warnings. Do not manually promote unconfirmed uploads.

Direct reads use `avatars.storage.public_base_url` and immutable WebP keys with R2 ETags and `public, max-age=3600, s-maxage=86400`. Keep shared caching off for private APIs and avoid long negative caching for new keys. Product restrictions, profile privacy and review moderation affect business visibility. They do not revoke published URLs. Closing a profile prevents new public profile reads. A previous link, browser copy or download may remain usable.

For an image violation, field moderation checks the current version, resets the reference and queues expedited cleanup. Lifting a restriction never recreates removed images. Keep report previews in private, retention-limited evidence storage.

1. From the authorized user history take the server-appended final `[CDN]` relative prefix. Verify UID at upload, UUID, field and optional numeric cover revision against the decision. Never use arbitrary URLs from notes.
2. Check the exact versions in the user bucket and confirm origin deletion. Pending `avatar_uploads` and cleanup warnings identify retry work. For an avatar append `64.webp`, `256.webp` and `512.webp`. For a cover append `desktop.webp` and `mobile.webp` to the revision prefix. Include previously distributed crop revisions of that asset if applicable. Preserve unrelated assets.
3. In the matching Cloudflare zone use Custom Purge by URL with `public_base_url` plus only those exact paths. Record the result separately from object removal. On failure retry the same list. Verify each URL returns 404 and the replacement still works. Never purge the entire zone. Previously cached browser copies and downloads cannot be recalled.

## Profile covers

Migration `202612310028` adds `profile_details` and separates pending avatar and cover grants in the leased upload queue. Keep the existing Edge signing key and private `GALLERY` binding configured. Cover keys use a separate `{uid}/cover/{upload_id}/` prefix. They never appear as gallery items or count against storage quotas. Keep all three source sizes in private storage.

- Read the revision from `GET /api/v1/me/profile`. Send it to `POST /api/v1/me/cover/uploads`. Each owner has one pending cover slot, three grants per minute and twenty confirmed replacements per UTC day.
- Main accepts still JPEG, PNG and WebP up to 25 MiB and 24 million pixels. It applies orientation, flattens transparency onto white and sends only an opaque static WebP to the returned Edge URL. The original file stays on the device. Edge independently bounds the upload to 6 MiB, 4,194,304 pixels and 2560 pixels per side, validates the container and decodes the pixels. It stores the metadata-free master and generates 1280 and 640 long-edge variants without upscaling. The three names are `2560.webp`, `1280.webp` and `640.webp`.
- Use the same grant and confirmation windows as avatars with distinct purposes `cover-upload` and `cover-complete-{width}x{height}`. Confirm all three writes via `POST /api/v1/me/cover/uploads/{upload_id}/complete` with receipt, width, height, revision and framing. Only confirmation changes the live asset. Repeating a current confirmation is safe within its window.
- Framing version 1 stores separate `desktop` (7:2) and `mobile` (4:3) objects. Each has `zoom` from 1 to 4 relative to aspect-preserving cover and `x` and `y` from 0 to 1 as fractions of horizontal and vertical overflow. Center defaults to 0.5 on both axes. Send asset, revision and framing to `PATCH /api/v1/me/cover` for a crop-only change. Remove with an empty `DELETE /api/v1/me/cover/{asset}/{revision}`. Reload on a version conflict.
- Only the signed-in owner can fetch `/api/v1/me/cover/{uid}/{asset}/{size}` for editing. The API checks the live reference and sends private, no-store responses. On confirmation, reframing or opening the profile, Edge renders the saved crops for an open profile from its private master. The public profile returns only `desktop` and `mobile` URLs under `{uid}/cover/{upload_id}/{revision}/`. Each crop uses a separate WebP object. Reframing retires earlier crops of that same asset. Never publish the master or depend on CSS for privacy.
- Recoverable closure keeps the confirmed cover. Replacement, removal and final user deletion queue the previous prefix in the same transaction. Leased cleanup retires private variants and public crops of that version.

## Configuration and manual deployment

Apply migrations and runtime grants first. Omit `avatars` to run without uploads. Use [the API example](../config.example.yaml) with independent avatar bucket credentials and a stable, environment-specific 32-byte random key encoded as unpadded base64url. Keep API credentials out of the Worker. Edge needs both `AVATARS` and `GALLERY` bindings. Keep `staging/` and private cover keys outside gallery inventory and billing.

- For local simulation enable loopback development, use `http://127.0.0.1:8787` as both endpoint and Edge base, append `/gofurry-user-public-dev` for the public base and use `local` for both dummy S3 fields. Put the matching `UPLOAD_SIGNING_KEY` and `ALLOWED_ORIGINS` (comma-separated exact Web origins, no paths) in the ignored `services/edge/.dev.vars.development`. Run `task dev:edge` alongside the API and Web. Stop with Ctrl+C. Only the local entry simulates public GET for final keys and authenticated S3 DELETE. Keep it on loopback.
- `task check:edge` runs type checking, a Wrangler dry build and workerd tests with local R2. CI includes it in `task check:fast` and needs no Cloudflare credentials.
- From the root, run `pnpm --filter @gofurry/edge exec wrangler login` and verify `pnpm --filter @gofurry/edge exec wrangler whoami`. Inspect [environment bindings](../services/edge/wrangler.jsonc). Keep the separate [Gallery secret](gallery-storage.md#configuration-and-checks) in the same ignored file. Avoid process overrides. `task deploy:edge:dev` explicitly sends the development values with the deployment of `gofurry-edge-dev`, including the custom domain `edge-dev.gofurry.com` and dev bucket. Use the HTTPS settings in the API example after checking preflight and the binding.

### Production cutover

1. Confirm the target account and the [production bindings](../services/edge/wrangler.jsonc).
   Keep `gofurry-user-public` on `https://usercontent.gofurry.com` and `GALLERY` on private `gofurry-user-private` without a public alias. Keep r2.dev disabled on both. Retain existing confirmed avatar keys.
   Pause uploads and drain outstanding confirmations before changing the staging protocol. Check expired and superseded versions against `avatar_uploads`, allow normal cleanup and purge only known stale URLs as needed. Deploy matching Edge and API together before restoring writes. A rollback must keep staging private.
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
