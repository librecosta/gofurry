# Private gallery storage

Workspace transfers image bytes directly through the existing Edge Worker. The API manages metadata, storage accounting and access grants. It never proxies image data.

## Browser processing

Selection captures a destination and a per-batch privacy choice. [Workspace](../apps/workspace/src/features/gallery/uploads/upload-queue.ts) serializes processing and permits up to two active jobs, with sequential PUTs per image. Only the final file enters hashing, duplicate detection, grant requests and billing. No external conversion or geolocation service is involved.

[Local cleaning](../apps/workspace/src/features/gallery/uploads/privacy.ts) has three modes. Keep preserves every byte. Location removes supported EXIF GPS, location fields in XMP and IPTC and embedded thumbnails, preserving unrelated credits. Clear removes non-rendering metadata including artist, attribution, copyright, text, XMP, IPTC, capture time and embedded thumbnails. It can reconstruct an orientation-only TIFF and a supported RGB matrix profile. Encoded frames are copied. The cleaner checks the resulting structure, oriented dimensions, animation and repeatability before upload. Unrecognized layouts, vendor-specific offsets in location mode, unsupported profiles and unsupported formats fail the individual job. No automatic fallback to Keep. Location handling only covers identifiable structured fields. Neither mode redacts the picture itself or gallery annotations.

The [streaming parser](../packages/browser/gallery-image.ts) checks actual container structure, oriented dimensions and exact length at the browser and Edge. The browser additionally requires a decoded raster. Gallery Edge independently checks MIME, dimensions, frame budgets and the static WebP structure of derivatives. It does not decode gallery pixels. Upload receipts bind the verified lengths and digests to the grant, not the visual relationship between derivatives and originals. Only the separate [avatar validator](../services/edge/src/webp.ts) additionally decodes WebP pixels. Shared delivery applies its own metadata policy. Metadata reads are bounded to 1 MiB per parser read.

| Original | Admission | Local cleaning |
| --- | --- | --- |
| JPEG including JFIF | 8-bit supported scans and EXIF orientation | Location and Clear for supported segments |
| PNG and APNG | Static or sequenced animation chunks | Both for supported chunks. Clear rejects compressed ICC profiles. |
| WebP | Lossy, lossless or animated | Both for supported chunks |
| GIF | Static or animated | Clear strips comments and non-rendering application extensions. Unsupported extensions fail location mode. |
| AVIF | Static primary AV1 item or bounded grid, supported crop and transforms | Keep only |
| HEIC or HEIF | Static primary HEVC `hvc1` or bounded HEVC grid | Keep only. No motion component of Live Photo. |
| BMP | Uncompressed 24-bit Windows bitmap, 40-byte info header | Keep only |

For HEIC, try native decoding first. The [libheif-js](https://github.com/catdad-experiments/libheif-js) WebAssembly fallback is a separate same-origin, replaceable worker asset loaded only after native HEIC failure, limited to 50 MP. Keep the decoder notice and license with the Web distribution. Other formats depend on browser support. A device reporting at most 4 GiB or a main-thread fallback rejects images over 36 MP. [Bitmap resizing](https://developer.mozilla.org/en-US/docs/Web/API/Window/createImageBitmap) requests at most 1920 px for derivative generation. Peak internal decoder memory still depends on the engine. Each job releases its worker, bitmaps, canvases and temporary URLs.

Both derivatives are static alpha-capable sRGB WebP. Encoding starts at 0.82 for thumbnails and 0.88 for previews with two lower settings if necessary. When ImageDecoder supports animation the processor samples up to six composited frames for visible content, falling back to the native first image. No additional motion rendition is created.

## Private API

Use the [account contract](accounts.md#browser-contract) under `/api/v1/gallery`. The active product session supplies `users.id` (ApplicationAccountID). Responses are `private, no-store`. Send Origin and `X-GoFurry-Session` for writes and discard grants on session changes. Keep upload tokens and receipts out of URLs. Never log or persist any grant, receipt or signed URL in application storage or analytics.

| Method | Relative path | Response |
| --- | --- | --- |
| GET | `/images` | `{images, next_cursor}` with one signed thumbnail per image and optional totals via `include_stats=true`. |
| GET | `/images/{id}/access?variant=preview` | `{url, expires_at}` for thumbnail, preview or original. Add `&disposition=download` only for original. |
| GET | `/images/options?field=author&q=…` | Up to 50 distinct `values` from this account. Choose `author` or `host`. Omit `q` for the first suggestions. |
| PATCH | `/images/{id}` | Change any of `folder_id` (null for root), `source_url`, `author_name` and `tag_ids`. Metadata edits return the saved fields and `updated_at`. A folder-only move returns 204. |
| POST | `/images/protection` | Set `protected` for the union of `image_ids` and recursive `folder_ids`. Returns `changed` and the `updated_at` timestamp of changed rows. |
| POST | `/images/lifecycle` | Preview or apply a trash, restore, unprotect or permanent deletion operation under the owner lock. |
| POST | `/images/manifest` | Request up to 100 owner-scoped entries, keyset continuation and a revision. No signed URLs. |
| POST | `/images/batch` | Apply one action to 1–100 unique `image_ids` atomically. Returns 204. |
| GET, POST | `/tags` | Read `{tags}` or create with `{name}`. Each tag has an ID, name and timestamps. |
| PATCH, DELETE | `/tags/{id}` | Rename with `{name}` or delete with no body. Writes return the saved tag or 204 on deletion. |
| DELETE | `/images/{id}` | Empty body. Supply `expected_updated_at` in the query to reject stale confirmations. Returns 204 after moving to trash. Repeated deletion returns 404. |
| GET | `/storage` | `limit_bytes`, `used_bytes`, `reserved_bytes`, `available_bytes` as integers. Also returns the weekly snapshot, `next_reset` and nullable `over_since`. Add `summary=true` for resource totals and `protected_bytes`, `protected_files`, `protected_limit`. |
| POST | `/uploads` | 200 with `status: pending`, `upload_id`, `image_id`, `content_id`, `expires_at`, `confirm_before`, `upload_url`, `upload_tokens` keyed by variant and the updated `storage` |
| GET | `/uploads/{id}` | IDs, status, original destination, filename, source, resource manifest and deadlines including `issued_at`. No tokens or deadline extension. |
| POST | `/uploads/{id}/complete` | Send `{"receipts":{"original":"…","thumbnail":"…","preview":"…"}}`. Returns `status: confirmed`, upload, image and folder IDs. |
| DELETE | `/uploads/{id}` | Empty body. 204 for pending, cancelled or expired. A confirmed upload returns 409 `upload_confirmed`. |

Omit `folder` for all images, use `folder=root` for unfiled images or `folder=<uuid>` for direct children. Each page contains up to `limit` (default 60, range 1–100) confirmed images, newest first by default. Pass the opaque `next_cursor` as `cursor` in the same scope until null. For direct page access send a one-based `page` (1–2147483647) and the same `limit` range. The offset uses 64-bit arithmetic. Numbered pages return `next_cursor: null`. Past the end, `images` is empty. Combining `page` and `cursor`, even an empty cursor, returns 400.

`include_stats=true` adds integer `total_count` and `total_bytes` over the complete filtered set before the cursor or offset. Both are zero for an empty set. False or omission leaves both fields out. The [query](../services/api/internal/database/queries/gallery_search.sql) shares predicates and a snapshot between the page IDs and totals. Counts include only confirmed images in this account and environment. Byte sums use original bytes. Sort changes and subsequent pages can reuse totals until a relevant write or scope change.

`GET /folders` groups the same unfiltered measures once per occupied folder in `usage`, keyed by `folder_id` (null for Root). Empty folders have no group. The client sums the requested subtree for Properties. `GET /storage?summary=true` adds all-image `total_count`, `total_bytes`, real `folder_count` and `tag_count` to the existing quota response. Always use the returned available bytes for upload capacity.

[Paging indexes](../services/api/migrations/202612230005_gallery_pages.sql) cover both account and folder views. Rows include ID, folder, original filename, MIME, bytes, display dimensions, optional source, derived `source_host`, optional `author_name`, `tag_ids`, timestamps and a thumbnail link. Foreign or missing images share 404 `image_not_found`.

## Search and organization

[Search](../services/api/internal/database/queries/gallery_search.sql) runs inside the requested folder scope. Use `q` for a literal, Unicode case-folded substring (up to 1,024 UTF-8 bytes) of filename, author, source URL, host or tag. Combine any of the following filters with AND.

- `tags` takes up to 20 comma-separated, distinct tag UUIDs. Every tag must match.
- `author` matches a full case-folded name. `host` matches the lowercased hostname including subdomains, without port or trailing dot. The [migration](../services/api/migrations/202612260001_gallery_organization.sql) generates this column for existing rows and every source change. No URL is fetched.
- `protected=true` restricts results and totals to protected images. Omit it for both states. It participates in cursor scope.
- `mime` matches the original image MIME. `orientation` is `landscape`, `portrait` or `square` from display dimensions.

Choose `sort=newest`, `oldest`, `name_asc`, `name_desc`, `size_asc`, `size_desc`, `taken_asc` or `taken_desc`. Each keyset uses creation time, folded filename, original bytes or `coalesce(taken_at,created_at)`, then ID in the same direction. Historical rows fall back to creation time for ordering only. Keep the same account, scope, filters, order and page size for the signed cursor. An invalid cursor returns 400. The list fetches tag associations once per page.

Omitted PATCH fields are unchanged. An empty string or null clears author or source. Author names accept up to 128 Unicode code points and 512 bytes. Sources follow the upload URL rules. `tag_ids` replaces the set, and `[]` clears it. These edits preserve filenames, hashes, keys, manifests and billing.

Tags are private to a product account. Names are trimmed, normalized to NFC, unique under Unicode case folding and limited to 1–32 code points and 128 bytes without controls. All tiers allow 1,000 tags and 20 per image. Both association foreign keys include the owner. Removing a tag or image cascades only its associations. Recovery retains tags and final profile deletion removes them.

Send `action` with `image_ids` in a batch. Use `move` with `folder_id`, `delete` alone, or `add_tags` / `remove_tags` with distinct `tag_ids`. Tag actions change only the requested associations. Optional `expected_updated_at` is the image timestamp on PATCH and an ID-to-timestamp map covering every target on a batch. Refresh on 409 `gallery_changed` or missing targets. The account lock covers all checks and writes. A missing or foreign target, tag limit or accounting failure aborts the entire operation.

## Upload requests

POST the vector's `request` object as JSON. Supply `original_filename` (a basename of up to 1,024 UTF-8 bytes), optional `folder_id` (null or omitted for root), optional `source_url` (HTTP/S without credentials, up to 4,096 bytes, never fetched), and exactly three resource descriptions. Each has `mime`, `bytes`, `width`, `height` and a 64-character lowercase hex `sha256`. Dimensions refer to the correctly oriented display. No owner or storage key is accepted. For motion include `original.animation` with integer `frames`, `duration_ms` (one pass) and `loops` (play count, zero for infinite). Optional `taken_at` is RFC 3339. Known offsets are normalized to UTC. A camera clock without an offset uses its wall time in the UTC slot with `camera_local=true`. Missing and invalid times remain absent. These values are informational. No separate database fields store GPS, camera identifiers or full EXIF.

- A confirmed original with the same SHA-256 in this account returns 200 with `status: duplicate`, `image_id` and `folder_id`. Its metadata and location are unchanged. A pending match returns 409 `upload_in_progress`. Neither reserves again. Other accounts are independent.
- Invalid JSON or fields return 400 `invalid_request` or `invalid_image_metadata`. Missing and foreign destinations or intents give the same 404 `folder_not_found` or `upload_not_found`. Insufficient capacity gives 409 `storage_limit`. Without signing or private storage configuration POST returns 503 `gallery_upload_unavailable`. Queries and cancellation remain available.

### Replacing content

Supply `replace_image_id` and the displayed `expected_content_id` together on POST /uploads. Omit folder and source. The [migration](../services/api/migrations/202612280003_gallery_content.sql) preserves historical manifests, paths and upload reservations. An identical original returns `unchanged` without a grant. A match to another image returns `duplicate` without merging. Serialize changes under the account lock and allow one pending replacement per logical image.

Each candidate has fresh keys. Reserve only positive growth in storage and the full new bytes and one file for the week. Recheck ownership, old content, tier, protection headroom, expiry and receipts on confirmation. The publish transaction changes the content, original filename, capture fields, manifest and modification time on the same image. Retain creation time, folder, protection, tags and user edits. Settle storage by signed delta, charge the full file for the confirmation week, retire the former grant and queue only its physical prefix. Failure rolls back publication. Cancellation, expiry and deletion release candidate reservations. Superseded bases return 409 `gallery_changed`. Old content has no recovery or version history.

Existing-image cleaning uses the same operation after a private original read and local rewrite. Unchanged files are skipped. Bind reads and downloads to the displayed version with `content_id` on /access. New authorizations use only current content. Existing bearers expire normally or stop when the object is removed. No client can recall previously downloaded bytes.

## Resources and accounting

Pending, expired and cancelled uploads retain the server-built manifest. [Confirmation](../services/api/migrations/202612310005_gallery_proof.sql) validates the entire manifest against the published image in the same transaction. The image is authoritative. Its confirmed upload retains the original SHA-256, byte count and MIME plus a digest of the complete JSONB description. Original SHA-256 and billing bytes remain generated columns. Intent reads resolve the current version by owner, image and content. Maintenance reduces at most 500 old uploads per pass, preserving mismatches for investigation. Check the anomaly count before treating backfill as complete. The API addresses an image by logical `image_id`. A separate UUIDv7 `content_id` identifies its current immutable object set. The confirmed intent, image and cleanup job refer to that physical ID. Both IDs survive folder moves. The [account storage migration](../services/api/migrations/202612280002_account_storage.sql) uses the existing image UUID as the content ID for every legacy manifest and cleanup job, preserving keys and issued grants. The composite owner and folder constraint forbids foreign destinations. Keys use `gallery/{account_id}/{content_id}/` plus the filename below.

| Variant | Filename | [Limits](../services/api/internal/gallery/resources.go) |
| --- | --- | --- |
| original | `original.jpg`, `.png`, `.webp`, `.avif`, `.gif`, `.heic` or `.bmp` | Static files up to 95 MiB, 100,000,000 pixels and 32,768 px per side. GIF, APNG and animated WebP motion up to 50 MiB, 16 MP per canvas, 8192 px per side, 1,000 frames, 120 s per pass and 500 MP summed full canvases. |
| thumbnail | `thumbnail.webp` | Static WebP, longest side min(original longest side, 480), at most 1 MiB. |
| preview | `preview.webp` | Static WebP, longest side min(original longest side, 1920), at most 8 MiB. |

95 MiB is 99,614,720 bytes, below the decimal 100 MB [Cloudflare request limit](https://developers.cloudflare.com/workers/platform/limits/) on the smallest supported ingress plans. The [R2 single-write limit](https://developers.cloudflare.com/r2/platform/limits/) is higher. No multipart upload is required.

Scale both axes proportionally without enlargement. The short edge permits floor or ceiling rounding to a positive pixel count. Only original bytes count toward account capacity. Derivatives and references do not add usage.

### Account storage

The database view `storage_policy` defines the byte and file limits for the [product tier](accounts.md#membership). Decimal units apply to all account limits. One GB is 1,000,000,000 bytes. The image processor retains its separate MiB limits.

| Tier | Storage | Upload per UTC week | Files per UTC week |
| --- | ---: | ---: | ---: |
| Free | 2 GB | 10 GB | 2,000 |
| Go | 15 GB | 75 GB | 10,000 |
| Plus | 50 GB | 250 GB | 30,000 |
| Pro | 100 GB | 500 GB | 50,000 |

The lifecycle lock serializes expiry, duplicate detection, admission, protection and changes to usage for one owner. The first reservation creates `user_storage`. Available space is the nonnegative balance after subtracting used and reserved bytes. Pending grants reserve storage until a terminal transition. Only grants reserved this week contribute to this week's `pending_bytes` and `pending_files`. The API reports `weekly_bytes` and `weekly_files` as limits and `uploaded_bytes` and `uploaded_files` as confirmed usage. `next_reset` is the next Monday at 00:00 UTC.

Confirmation checks the current locked tier and both budgets again, excluding the intent's own reservations. A grant crossing Monday must fit the new week. One statement publishes the image and charges its confirmation week atomically. Earlier counters read as zero and roll over on the next confirmation. Cancellation and expiry release reservations. A refusal for `storage_limit`, `weekly_bytes_limit` or `weekly_files_limit` commits cancellation and cleanup before returning 409. Retrying a confirmation or uploading a duplicate never charges twice. Deletion releases storage without refunding weekly usage. Migration preserves used bytes and pending reservations and starts confirmed weekly usage at zero.

### Protection and overage

All tiers can protect up to 2 GB within used storage. Send 1–100 explicit IDs in total. Folder targets include all current descendants once, even for overlapping selections. New children do not inherit protection. For direct image updates, optional `expected_updated_at` covers all explicit images as in batch requests. A 409 `protected_limit` reports `limit_bytes`, `used_bytes` and additional `required_bytes`. No partial change is applied. Removing protection or permanently deleting the image frees its protection usage. Moving to trash retains that usage. Replacement checks the byte difference.

Only used bytes above the current limit open a continuous overage. Restoring capacity closes the episode. Changes to tier or usage and a maintenance reconciliation preserve the first start time. Outstanding obligations for days 0, 90, 150, 173, 180, 203 and 209 apply only to open episodes. The maintenance loop publishes each due reminder once. Workspace reads the latest visible day. The first visibility transition creates one mandatory inbox event per episode and day. Closing an episode changes these events to resolved history for 180 days, cancels outstanding work and releases pending images. Personal inbox reads and deletions never acknowledge or cancel mail.

Each reminder has an immutable message ID. GoFurry calls identity-go's `NotifyStorage` with the product account generation, event, usage, limit, milestone time and applicable review time. Identity chooses the agreement language or configured fallback, resolves the verified address and submits `gofurry.storage-overage.v1`. The first four milestones use day 180 as the review transition. Later ones use the earliest actual candidate reassessment, if any, respecting day 210 and each candidate's 30 days. Neither date schedules deletion.

Mail runs in bounded maintenance batches. Under the account lock, claim the latest visible milestone within 24 hours and verify the active account, balance and episode. Release the lock before I/O. A two-minute lease and call counter fence late replies. Expired claims and lost Identity replies (`reconciling`) reuse the identical message, attempt and snapshot. Changed snapshots and stale reminders stop. Only an explicit Identity `retry` advances the attempt. Admission throttling and `deferred` keep the same attempt. Cap at three provider attempts and six calls with backoff per milestone. An explicit `unknown` stops automatic retries. Check `storage_reminders.mail_state`, `blocked_reason`, `attempts` and `retry_at` for follow-up. `email_accepted_at` records observation of upstream acceptance only. No inbox delivery, bounce or read receipt is available. Permanent overage deletion stays disabled.

Roll out Notification first, then Identity migration 00021, runtime grants, enabled mail and the restricted grant on the verified GoFurry application. Apply GoFurry migration 202612290004 and runtime grants before starting the updated API. Historical due or already visible reminders keep their inbox evidence and do not trigger a mail backlog. No mailbox, Worker key or new user session is needed in GoFurry.

A [retention review](../services/api/migrations/202612280004_gallery_lifecycle.sql) credits trash bytes, then orders unprotected originals by first addition and ID descending. It stops as soon as the prefix covers the excess. During the first 180 days this is a projection. Later reviews set `pending_since` only on entry and remove it when a resource leaves the plan. Each candidate needs 720 hours of its own even if day 210 has passed. `earliest_review` is the first possible review among current candidates. There is no automatic overage purge path. Enabling one requires verified delivery, recovery and export, then an owner-locked recheck of episode, deadline, plan, remaining excess, protection and immutable content identity immediately before disposal.

The account limiter permits 120 starts per rolling minute including rejected requests. Under the account lock, issuance also requires fewer than eight pending grants and fewer than 60 issuances in the preceding 63 seconds (including cancellations and the issuance clock allowance). Excess requests return 429 `upload_rate_limit`.

## Edge upload and confirmation

Send three binary PUTs to the API-provided `/v1/uploads/gallery` URL on the configured Edge origin. Each uses the exact resource Content-Type and one `Authorization: Bearer <token>` without cookies. The [API signer](../services/api/internal/gallery/authorization.go) and [independent JavaScript test](../services/edge/tests/gallery.test.mjs) use this exact ASCII payload.

```text
v1.gallery-upload.{environment}.{upload_id}.{content_id}.{account_id}.{variant}.{base64url(key)}.{mime}.{bytes}.{width}.{height}.{sha256}.{issued}.{expires}
```

For an animated original only, append `.{frames},{duration_ms},{loops}` to the payload before signing. Retain this suffix on the receipt. The static wire vector is unchanged. Append a dot and the unpadded base64url HMAC-SHA256 of the payload. IDs are canonical lowercase UUIDv7. Integers are unsigned decimal without leading zeros. The key field encodes the UTF-8 object path. Validate purpose, environment, exact variant and regenerated key, MAC and every claim. Never accept Avatar grants, receipts or a client-selected destination. Unix seconds use `issued <= now < expires`. Issuance starts two seconds before the API's current whole second, as for avatars. Upload expires at issuance plus 900 seconds. Confirmation must finish before issuance plus 1,800 seconds. API timestamps are UTC RFC 3339.

[Edge](../services/edge/src/gallery.ts) uses an exact origin allowlist. Originals have at most ten minutes and derivatives two minutes each, always bounded by the original grant expiry. It counts bytes, checks the container, recomputes SHA-256 and withholds the last chunk until exact EOF and validation. Originals use a backpressured fixed-length stream. Derivatives additionally use the bounded static WebP checker. R2 requires the SHA-256 checksum and a create-only conditional write with private, no-store metadata. A lost response can be retried with the same grant. An existing object must match the intent, size, MIME and native checksum, and the incoming bytes must pass all checks again.

A successful PUT returns `{variant, receipt}`. Replace the payload purpose with `gallery-complete` and the expires field with the original confirmation deadline, then sign again. The [shared vector](../services/edge/tests/gallery-vector.json) uses a public test key. Under the account and session locks, the API reconstructs all three receipts from the stored manifest, checks owner, status, deadline and folder, inserts the image and confirms in one transaction. Invalid proofs return 400 `invalid_receipt`. Cancelled and expired intents return 409 `upload_inactive`. Repeating an already committed confirmation returns its IDs without charging again.

Retry checks the intent first. Successful receipts stay in memory while the failed resource is retried. Reprocessing must reproduce the same hashes. After grant expiry, complete proofs may still be submitted until the confirmation deadline. Otherwise cancel and reapply. Changing sessions stops work and drops secrets without using the next session for cleanup.

## Private reads

Album and link management request visible cover thumbnails with `POST /api/v1/gallery/images/thumbnails`. The body contains `images` with 1–48 distinct image UUIDs. The private, session-bound read returns `thumbnails` keyed by image UUID. Missing, foreign, trashed, pending and unconfirmed content is omitted. The response only grants inline thumbnails, with the same lifetime and origin checks as the private gallery.

[The API](../services/api/internal/gallery/images.go) checks the active session, owner and confirmed storage provenance. [Edge](../services/edge/src/read.ts) accepts GET or HEAD at `/v1/gallery/{content_id}/{variant}?token=…`. The bearer token uses the environment's Gallery key and the same MAC encoding as uploads over this ASCII payload.

```text
v1.gallery-read.{environment}.{account_id}.{content_id}.{variant}.{mode}.{base64url(key)}.{mime}.{bytes}.{sha256}.{filename}.{issued}.{expires}.{nonce}
```

Mode is `inline` with filename `-`, or `download` for originals with a base64url UTF-8 filename. A random nonce separates independent issuances. Edge verifies the MAC and route, regenerates the key, checks R2 metadata and streams the object. Original downloads use attachment disposition with an encoded Unicode filename. Original GET supports one byte range including suffixes (206 with Content-Range). Unsatisfiable or multiple ranges return 416. If-Range falls back to the full representation. Invalid or expired tokens return 403, missing objects 404 and storage failures 5xx.

Thumbnail and preview grants last ten minutes, originals five. Only the former allow private browser caching, capped at five minutes and the remaining grant lifetime. Originals use private, no-store. Never enable shared caching or URL logging on this route. Signed URLs remain usable until expiry or physical removal, including after logout or logical deletion. There is no immediate revocation. Workspace keeps a bounded in-memory cache for one login, renews on demand through the same authenticated API and only requests originals for playback, metadata, cleaning, viewing or download.

## Moves, deletion and disposal

Moving changes only the folder and modification time. Ordinary DELETE and the batch `delete` action move active resources into trash. The lifecycle endpoint accepts `action` and a union of up to 100 explicit `image_ids` and `folder_ids`. Use `trash` for a recursive move, `restore` for selected trashed nodes and `unprotect` to release protection in trash. Use `preview: true` to obtain counts, bytes, protected count and a snapshot. Send the matching snapshot with `purge` for selected trash, `empty` without IDs for all trash, or `destroy` to bypass trash. Any changed target invalidates the confirmation. Undo passes the returned `trash_id` to restore only the original deletion.

A batch detaches its roots with saved ancestor identities and names. Descendants keep their real parent IDs. Independently trashed roots stay detached. Restoration uses the nearest surviving ancestor, rebuilds missing paths, suffixes conflicting folder names and enforces depth and count limits atomically. Images keep their metadata and content. An independently pending image whose folder is removed moves to the virtual root. Pending images are never eligible for trash purge. Active queries, usage counts, normal grants and replacement exclude both retained states. Explicit owner reads of retained images require matching `content_id` and `scope=trash` or `scope=pending`. The same-account hash remains unique. Upload duplicates return `location` as `gallery`, `trash` or `pending`.

The storage summary separates active counts from `trash_count`, `trash_bytes`, plan count and bytes. Only permanent deletion releases storage and protection. Weekly use stays charged. Under the lifecycle lock, physical removal queues each retired Content ID with its original grant deadline, removes the matching image, tag links and confirmed intent, and debits the sum of original bytes once. Missing provenance or accounting underflow rolls back the transaction. Maintenance reselects trash aged at least 720 hours under the same lock, up to 250 images and 100 empty leaf folders per owner per pass. Protection does not extend user trash retention.


Pending intents expire at the confirmation deadline. Storage reads, upload requests and intent operations reclaim due reservations under the owner lock. The existing minute maintenance loop also visits up to 50 due owners per pass. Deleting a subtree cancels pending uploads in it, keeping their original folder IDs. Pending replacements of removed images also cancel.

Cancellation releases capacity but cannot revoke issued bearers. The [cleanup queue](../services/api/migrations/202612230004_gallery_cleanup.sql) persists immutable IDs, MIME, environment and due time for every expired or cancelled grant. Confirmed intents stay with their images as storage provenance. A separate minute loop leases up to 50 groups with up to four workers and a 15-second normal budget. A shared 50-second slot limits overlapping instances per environment. A backlog above 50 eligible groups, a two-minute wait or sustained growth enables up to four batches of 50 and six workers within 40 seconds. Configure the catch-up limits with `gallery.cleanup_batches` and `gallery.cleanup_workers` (1–8 each). Each group gets at most four seconds. High failure rates reduce the following round to ten groups and up to two workers. Storage calls hold no database connection. It excludes live images and active grants. The first deletion is due two minutes after grant expiry. A second successful sweep at least five minutes later closes the job. Failures retry with backoff up to one hour. Up to 500 cancelled or expired intents older than a day are pruned per pass after cleanup.

Recovery blocks access and preserves images. Final disposition queues all remaining pending and confirmed keys before deleting the manifests and profile. The lifecycle fence, Identity deletion ACK and product closure wait for both Gallery and Avatar cleanup. Keep the matching storage credentials available until all references and work have drained.

## Owner exports

Manifest scopes are `all` (including pending), `protected`, `selected` (recursive folders and explicit images), `plan`, `pending` and `trash`. Trash browsing accepts `parent_id` or a global `search`. [Trash pagination](../services/api/migrations/202612290002_manifest_lookup.sql) orders by `deleted_at` and ID, most recent first by default. Set `descending` to `false` for oldest first. Treat the cursor as opaque and restart paging when the query changes. Export scopes retain ID order. Only interactive `trash` and `plan` pages may request `thumbnails: true`. These short-lived grants are keyed by Content ID outside `items` and never included in exports. Set `include_trash` explicitly for all or protected exports. Keep filters and `descending` unchanged and pass `next` as `after`. First pages include image count, folder count and original bytes. The client stops on a changed page revision. Each original access binds to the listed Content ID and state, including Range retries. The Worker exposes `X-Content-SHA256` for originals with a verified R2 checksum. Already issued short-lived URLs keep their normal expiry.

Each part carries a JSON array of logical metadata, original hash, path segments, retention state and sanitized export path. Stable ID suffixes avoid ambiguous names. No object keys, grants or credentials are exported. The browser streams sequentially to a fresh directory where [directory selection](https://developer.mozilla.org/en-US/docs/Web/API/Window/showDirectoryPicker) is available. It commits [one file at close](https://developer.mozilla.org/en-US/docs/Web/API/FileSystemFileHandle/createWritable). Fallback downloads use independent uncompressed UTF-8 ZIP files capped at 128 MiB of originals and 100 records per part, below ZIP64 thresholds. Metadata-only exports produce JSON parts. Keep the dialog open for retry or resume. A stopped directory export keeps completed files. A failed ZIP part must restart. If a browser blocks a generated download, the current part can be downloaded again until the next part starts or the dialog closes. No account-wide archive or recovery journal is persisted.

## Configuration and checks

Use `api gallery cleanup-status --config <file> [--json]` to inspect the oldest 100,001 groups per environment. First and second are stage totals. Scheduled, leased, backoff and executable counts distinguish deadlines from actual backlog. The last sweep reports claimed groups, successful first passes, completions, failures and elapsed milliseconds. The slot end includes the quiet period after completion. `api gallery maintenance-status --config <file> [--json]` includes proof migration progress and outstanding maintenance. Queue counts of 501 in that report are lower bounds. Both commands are read-only, time out after five seconds and return nonzero on inspection failure. A successful inspection can still report anomalies.

Update the compatible Worker before enabling new uploads. Drain API writers and maintenance before upgrading the database. Apply the forward migration, refresh runtime grants and start the matching API before serving the updated Workspace. Do not mix old and new database clients. Edge v1 keeps the same UUID slot and key layout for both old and new content. No bucket rewrite or signing key rotation is needed. Use the [API example](../config.example.yaml) with a private bucket credential limited to the correct environment and no public URL. The Worker uses only its `GALLERY` binding, pointing to `gofurry-user-private-dev` in development and `gofurry-user-private` in production. Keep buckets private. Use an independent random 32-byte unpadded base64url value for `gallery.upload_signing_key` and the matching Worker secret `GALLERY_SIGNING_KEY`. Keep the existing Avatar key and exact comma-separated `ALLOWED_ORIGINS` in ignored `services/edge/.dev.vars.development`. Verify the Wrangler account and bindings before an authorized `task deploy:edge:dev`.

Run `task check:edge` for workerd with simulated R2, then build Web and run `pnpm --filter @gofurry/web exec playwright test images.spec.ts uploads.spec.ts folders.spec.ts workspace.spec.ts`. From `services/api`, run `go test -race -count=1 -tags=integration ./internal/account -args -account-config <absolute-test-yaml>` against migrated, disposable loopback PostgreSQL and Valkey. For cloud verification use an isolated development account, check hashes and usage after confirmation, then verify disposition of only the generated test keys.

## Albums and unlisted links

Use the account session and origin checks on `POST /api/v1/gallery/albums` and `POST /api/v1/gallery/shares`. The account lock serializes mutations. Album actions are `list/create/edit/delete/add/remove/cover/up/down`. Include the current version for edits and removals. Adding the same image is idempotent. Gallery reads accept `album` for manual order and `membership` for picker indicators. Album deletion revokes its links and leaves the images in their folders.

The storage policy view also controls active or paused nonexpired links, photos per link and private albums. Free allows 50 / 100 / 20, Go 200 / 500 / 50, Plus 500 / 1,000 / 200 and Pro 2,000 / 2,000 / 500. Existing links survive a downgrade. Owners can pause, revoke or restrict a link to viewing without disclosing optional fields. Recheck limits before resuming or extending. Link actions include `list/create/items/confirm/edit/restrict/pause/resume/revoke/rotate/forget`. Supply the version with every command targeting a link. Rotation replaces the address and invalidates password proofs.

Fixed selections reference pinned content. Folder snapshots retain paths relative to the selected root. Dynamic membership reconciles at authorized reads and owner inspection, prioritizing existing members within the current limit. The management list reflects the last reconciliation. Album links default to sync. No sync overrides the block on replacement, trash or pending removal. Reconfirm a blocked photo with its current content version, item alias and classification. New unclassified photos require confirmation. The highest rating gates the entire link. Deleting an album or trashing a shared folder revokes the corresponding link. Account closure blocks visitor reads.

### Link history

Permanent revocation stops access immediately. Membership, the address and sensitive settings are removed after 30 days. Ordinary history expires 180 days from revocation. Legacy revocations without a trustworthy timestamp start both periods at their first maintenance classification.

Natural expiry stops access at `expires`. For 90 days the owner can extend the link with `edit` after account, quota, scope, rating and restriction checks. A paused link stays paused. The list returns `recover_until` for eligible links. The server enforces this deadline even if maintenance is offline. At 90 days only a summary remains, and at 180 days ordinary history ends. Permanent links have no idle timeout.

After confirmation, `forget` hides an expired or revoked link immediately, irrevocably surrenders recovery and schedules early removal. It leaves photos, albums, other links, reports, appeals and independent governance decisions intact. A reported link keeps a non-public case reference. Members drain in batches before deleting a parent. Ordinary dynamic departures age out after 30 days and get new aliases on re-entry. Blocked members retain their confirmation requirement.

### Visitor delivery and independent copies

Keep `/s/{slug}` out of request logs, indexing and shared caches. The browser posts to `/shared-access`. Web sends its server read credential, trusted visitor and confirmed content mode to `POST /api/v1/shared`. Passwords use bcrypt. A 30-minute proof binds the address and policy revision. A visit counts a successful page opening. Download requests count explicit file-grant requests, including loading a full animation, without claiming completed transfers. No visitor identity appears in the owner statistics.

Visit and download counts and the last visit time are display-only. The API combines increments in Valkey and normally flushes them every 30 seconds. An outage may lose unflushed statistics. Access, limits and moderation remain independent. A concurrent source change can require a retry before the API issues new grants.

The production Worker accepts opaque AES-GCM grants on `POST /v1/shared` via the Authorization header. Grants expire within 90 seconds and never outlive a fixed link expiry. They identify one variant and content version. Revocation stops issuance. Previously issued grants may run to expiry and downloaded copies cannot be recalled. Keep the bucket private. Deploy the compatible Worker before enabling the API and apply forward migrations and runtime grants before serving new clients. Local Vite uses the same delivery code with an encrypted, short-lived development object request at `/shared-media` on loopback. Production does not accept that adapter.

Process display derivatives and cleaned originals on demand, without retaining extra objects. Check the digest, structure and dimensions, then use the browser package's full container cleanup. Only eligible JPEG, PNG, GIF and WebP up to 16 MiB support cleaned original delivery. Fail closed on unsupported metadata or codecs. Animation is a still cover unless the owner allows original access. Unmodified originals require explicit owner opt-in.

Saving downloads the authorized bytes into the recipient browser and publishes through ordinary gallery upload and confirmation. A Worker receipt binds the submitted digest and a short-lived import intent to the share, policy revision, alias and pinned content. Check membership and access at both admission and settlement. No API byte relay or cross-account object reference is required. The recipient's own quota, duplicate detection, cleanup and authorization apply. The optional album association follows publication so a concurrent album deletion leaves the new image in the library.

### Link governance

Links are unlisted. Public publishing and discovery are deferred to
[issue 41](https://github.com/librecosta/gofurry/issues/41). Exclude these
paths from sitemaps, IndexNow, search, analytics and public cache keys.
Keep `noindex`, `no-referrer` and `private, no-store` through the proxy.
Login returns through `/s/return` with the address held in tab storage.

A private upload needs no classification. A shared selection requires an
explicit declaration. A group NSFW declaration gates the link without
classifying every member as adult. A single-image declaration or explicit
member confirmation records a rating on the pinned content. A stricter
link declaration always applies. Preserve historical ratings. A platform
correction can override the image rating in either direction. Effective
access uses the strictest visible member and link rating with Main's
existing confirmation. Replacement and trash block the old membership.
New unrated dynamic members wait for confirmation.

`share_decisions` records an actor, reason, public explanation, report
and affected object. Restore by decision ID. Link restrictions survive
address rotation attempts. Content restrictions and corrections match
owner plus original SHA-256, including identical reuploads by that account.
Changed bytes and other owners are outside that match. There is no
perceptual matching. Restricted members leave the visitor count, cover,
paging and batch scope. A link with only restricted members is unavailable.
Account freeze stops new links, edits, resume, rotation, confirmation and
dynamic additions. Suspension also stops delivery. Neither affects private
storage. Owner pause, withdrawal, expiration and lifecycle checks remain
independent. A deadline stops enforcement even before the next sweep.

Check both the link and current member on acquisition and import settlement.
The Worker copies the confirmed mode bit from the encrypted grant into the
import receipt. An older receipt without the bit cannot authorize adult
content. The 90-second media grant ceiling still applies. Ticket history
outlives removal of the source. No report foreign key prevents gallery
deletion. Final account cleanup removes the owner's links, detaches
tickets and leaves scoped identifiers in the operational record. A new
product account cannot inherit the old identity.

Before rollout, back up and quiesce writers. Apply
[the forward migration](../services/api/migrations/202612310003_share_governance.sql)
and refresh runtime grants. Ship the compatible Worker and API together
before opening traffic, then the clients and Admin Gateway. Review severe
incident handling, retention of identifiers and evidence, removal policy
and the legal notices before the first deployment.
