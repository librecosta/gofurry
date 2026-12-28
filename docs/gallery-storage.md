# Private gallery storage

Workspace transfers image bytes directly through the existing Edge Worker. The API manages metadata, storage accounting and access grants. It never proxies image data.

## Browser processing

Selection captures a folder ID. [Workspace](../apps/workspace/src/features/gallery/uploads/upload-queue.ts) runs one image processor and at most two active image jobs, with sequential PUTs per image. A dedicated Worker inspects the file before decoding, hashes the unchanged original, decodes once with native orientation and draws complete, proportional sRGB canvases with alpha. A bounded main-thread Canvas path covers missing background APIs. WebP starts at 0.82 for thumbnails and 0.88 for previews, with two smaller quality settings if needed. The browser checks the encoded bytes and dimensions. Bitmaps, canvases, workers and fallback URLs are released after use.

The [shared streaming parser](../packages/browser/gallery-image.ts) checks container structure and oriented dimensions. It rejects GIF, APNG, animated WebP and AVIF sequences. AVIF supports directly coded primary AV1 items in one extent, with associated dimensions, rotation and mirror properties. Unsupported grids, clean apertures, extended box lengths and ambiguous metadata fail closed. Metadata reads are capped at 1 MiB each. The browser requires a successful decode. Edge does not decode pixels or compare the visual content of derivatives.

## Private API

Use the [account contract](accounts.md#browser-contract) under `/api/v1/gallery`. The active product session supplies `users.id` (ApplicationAccountID). Responses are `private, no-store`. Send Origin and `X-GoFurry-Session` for writes and discard grants on session changes. Keep upload tokens and receipts out of URLs. Never log or persist any grant, receipt or signed URL in application storage or analytics.

| Method | Relative path | Response |
| --- | --- | --- |
| GET | `/images` | `{images, next_cursor}` with one signed thumbnail per image and optional totals via `include_stats=true`. |
| GET | `/images/{id}/access?variant=preview` | `{url, expires_at}` for thumbnail, preview or original. Add `&disposition=download` only for original. |
| GET | `/images/options?field=author&q=…` | Up to 50 distinct `values` from this account. Choose `author` or `host`. Omit `q` for the first suggestions. |
| PATCH | `/images/{id}` | Change any of `folder_id` (null for root), `source_url`, `author_name` and `tag_ids`. Metadata edits return the saved fields and `updated_at`. A folder-only move returns 204. |
| POST | `/images/batch` | Apply one action to 1–100 unique `image_ids` atomically. Returns 204. |
| GET, POST | `/tags` | Read `{tags}` or create with `{name}`. Each tag has an ID, name and timestamps. |
| PATCH, DELETE | `/tags/{id}` | Rename with `{name}` or delete with no body. Writes return the saved tag or 204 on deletion. |
| DELETE | `/images/{id}` | Empty body. Returns 204 after logical deletion. Repeated deletion returns 404. |
| GET | `/storage` | `limit_bytes`, `used_bytes`, `reserved_bytes`, `available_bytes` as integers. Add `summary=true` for resource totals. |
| POST | `/uploads` | 200 with `status: pending`, `upload_id`, `image_id`, `expires_at`, `confirm_before`, `upload_url`, `upload_tokens` keyed by variant and the updated `storage` |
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
- `mime` matches the original image MIME. `orientation` is `landscape`, `portrait` or `square` from display dimensions.

Choose `sort=newest`, `oldest`, `name_asc`, `name_desc`, `size_asc` or `size_desc`. Each keyset uses creation time, folded filename or original bytes, then ID in the same direction. Keep the same account, scope, filters, order and page size for the signed cursor. An invalid cursor returns 400. The list fetches tag associations once per page.

Omitted PATCH fields are unchanged. An empty string or null clears author or source. Author names accept up to 128 Unicode code points and 512 bytes. Sources follow the upload URL rules. `tag_ids` replaces the set, and `[]` clears it. These edits preserve filenames, hashes, keys, manifests and billing.

Tags are private to a product account. Names are trimmed, normalized to NFC, unique under Unicode case folding and limited to 1–32 code points and 128 bytes without controls. All tiers allow 1,000 tags and 20 per image. Both association foreign keys include the owner. Removing a tag or image cascades only its associations. Recovery retains tags and final profile deletion removes them.

Send `action` with `image_ids` in a batch. Use `move` with `folder_id`, `delete` alone, or `add_tags` / `remove_tags` with distinct `tag_ids`. Tag actions change only the requested associations. Optional `expected_updated_at` is the image timestamp on PATCH and an ID-to-timestamp map covering every target on a batch. Refresh on 409 `gallery_changed` or missing targets. The account lock covers all checks and writes. A missing or foreign target, tag limit or accounting failure aborts the entire operation.

## Upload requests

POST the vector's `request` object as JSON. Supply `original_filename` (a basename of up to 1,024 UTF-8 bytes), optional `folder_id` (null or omitted for root), optional `source_url` (HTTP/S without credentials, up to 4,096 bytes, never fetched), and exactly three resource descriptions. Each has `mime`, `bytes`, `width`, `height` and a 64-character lowercase hex `sha256`. Dimensions refer to the correctly oriented display. No owner or storage key is accepted.

- A confirmed original with the same SHA-256 in this account returns 200 with `status: duplicate`, `image_id` and `folder_id`. Its metadata and location are unchanged. A pending match returns 409 `upload_in_progress`. Neither reserves again. Other accounts are independent.
- Invalid JSON or fields return 400 `invalid_request` or `invalid_image_metadata`. Missing and foreign destinations or intents give the same 404 `folder_not_found` or `upload_not_found`. Insufficient capacity gives 409 `storage_limit`. Without signing or private storage configuration POST returns 503 `gallery_upload_unavailable`. Queries and cancellation remain available.

## Resources and accounting

The [migration](../services/api/migrations/202612230003_gallery_storage.sql) stores a server-built JSONB manifest on each intent and confirmed image. Original SHA-256 and billing bytes are generated from the manifest. UUIDv7 image IDs and keys remain stable across folder moves. The composite owner and folder constraint forbids foreign destinations. Keys use `gallery/{account_id}/{image_id}/` plus the filename below.

| Variant | Filename | [Limits](../services/api/internal/gallery/resources.go) |
| --- | --- | --- |
| original | `original.jpg`, `.png`, `.webp` or `.avif` | Static JPEG, PNG, WebP or AVIF. Preserve all original bytes. At most 50 MiB, 36,000,000 pixels and 16,384 pixels per side. |
| thumbnail | `thumbnail.webp` | Static WebP, longest side min(original longest side, 480), at most 1 MiB. |
| preview | `preview.webp` | Static WebP, longest side min(original longest side, 1920), at most 8 MiB. |

Scale both axes proportionally without enlargement. The short edge permits floor or ceiling rounding to a positive pixel count. Only original bytes count. The [effective tier policy](../services/api/internal/account/membership/membership.go) gives Free 100 MB, Go 2 GB, Plus 10 GB and Pro 50 GB in decimal units.

The account lifecycle lock serializes expiry, same-owner hash checks, quota checks and writes. Available bytes are clamped to zero after subtracting used and reserved bytes. A downgrade preserves images and existing grants. It never blocks future reads, downloads or deletion. The first pending insert creates `user_storage` lazily. A database trigger charges the reservation and releases it on a single terminal transition. A confirmed transition also adds the same amount to usage. An accounting failure rolls back the transaction.

The account limiter permits 120 starts per rolling minute including rejected requests. Under the account lock, issuance also requires fewer than eight pending grants and fewer than 60 issuances in the preceding 63 seconds (including cancellations and the issuance clock allowance). Excess requests return 429 `upload_rate_limit`.

## Edge upload and confirmation

Send three binary PUTs to the API-provided `/v1/uploads/gallery` URL on the configured Edge origin. Each uses the exact resource Content-Type and one `Authorization: Bearer <token>` without cookies. The [API signer](../services/api/internal/gallery/authorization.go) and [independent JavaScript test](../services/edge/tests/gallery.test.mjs) use this exact ASCII payload.

```text
v1.gallery-upload.{environment}.{upload_id}.{image_id}.{account_id}.{variant}.{base64url(key)}.{mime}.{bytes}.{width}.{height}.{sha256}.{issued}.{expires}
```

Append a dot and the unpadded base64url HMAC-SHA256 of the payload. IDs are canonical lowercase UUIDv7. Integers are unsigned decimal without leading zeros. The key field encodes the UTF-8 object path. Validate purpose, environment, exact variant and regenerated key, MAC and every claim. Never accept Avatar grants, receipts or a client-selected destination. Unix seconds use `issued <= now < expires`. Issuance starts two seconds before the API's current whole second, as for avatars. Upload expires at issuance plus 900 seconds. Confirmation must finish before issuance plus 1,800 seconds. API timestamps are UTC RFC 3339.

[Edge](../services/edge/src/gallery.ts) uses an exact origin allowlist. Originals have at most ten minutes and derivatives two minutes each, always bounded by the original grant expiry. It counts bytes, checks the container, recomputes SHA-256 and withholds the last chunk until exact EOF and validation. Originals use a backpressured fixed-length stream. Derivatives additionally use the bounded static WebP checker. R2 requires the SHA-256 checksum and a create-only conditional write with private, no-store metadata. A lost response can be retried with the same grant. An existing object must match the intent, size, MIME and native checksum, and the incoming bytes must pass all checks again.

A successful PUT returns `{variant, receipt}`. Replace the payload purpose with `gallery-complete` and its last field with the original confirmation deadline, then sign again. The [shared vector](../services/edge/tests/gallery-vector.json) uses a public test key. Under the account and session locks, the API reconstructs all three receipts from the stored manifest, checks owner, status, deadline and folder, inserts the image and confirms in one transaction. Invalid proofs return 400 `invalid_receipt`. Cancelled and expired intents return 409 `upload_inactive`. Repeating an already committed confirmation returns its IDs without charging again.

Retry checks the intent first. Successful receipts stay in memory while the failed resource is retried. Reprocessing must reproduce the same hashes. After grant expiry, complete proofs may still be submitted until the confirmation deadline. Otherwise cancel and reapply. Changing sessions stops work and drops secrets without using the next session for cleanup.

## Private reads

[The API](../services/api/internal/gallery/images.go) checks the active session, owner and confirmed storage provenance. [Edge](../services/edge/src/read.ts) accepts GET or HEAD at `/v1/gallery/{image_id}/{variant}?token=…`. The bearer token uses the environment's Gallery key and the same MAC encoding as uploads over this ASCII payload.

```text
v1.gallery-read.{environment}.{account_id}.{image_id}.{variant}.{mode}.{base64url(key)}.{mime}.{bytes}.{sha256}.{filename}.{issued}.{expires}.{nonce}
```

Mode is `inline` with filename `-`, or `download` for originals with a base64url UTF-8 filename. A random nonce separates independent issuances. Edge verifies the MAC and route, regenerates the key, checks R2 metadata and streams the object. Original downloads use attachment disposition with an encoded Unicode filename. Original GET supports one byte range including suffixes (206 with Content-Range). Unsatisfiable or multiple ranges return 416. If-Range falls back to the full representation. Invalid or expired tokens return 403, missing objects 404 and storage failures 5xx.

Thumbnail and preview grants last ten minutes, originals five. Only the former allow private browser caching, capped at five minutes and the remaining grant lifetime. Originals use private, no-store. Never enable shared caching or URL logging on this route. Signed URLs remain usable until expiry or physical removal, including after logout or logical deletion. There is no immediate revocation. Workspace keeps a bounded in-memory cache for one login, renews on demand through the same authenticated API and never prefetches originals.

## Moves, deletion and disposal

Moving changes only the folder and modification time. Deletion under the lifecycle lock first records a [cleanup job](../services/api/internal/database/queries/gallery_images.sql) with the original grant deadline. Removing both the image and confirmed intent makes the job claimable. Single and batch deletion use the same set operations. The transaction queues each image, removes the selected images, tag links and confirmed intents, then debits the sum of original bytes once. Missing provenance, accounting underflow or any other failure rolls everything back. A later upload of identical bytes gets a new immutable image ID.


Pending intents expire at the confirmation deadline. Storage reads, upload requests and intent operations reclaim due reservations under the owner lock. The existing minute maintenance loop also visits up to 50 due owners per pass. Deleting a subtree cancels pending uploads in it, keeping their original folder IDs. An image anywhere in the subtree blocks the transaction with 409 `folder_not_empty`.

Cancellation releases capacity but cannot revoke issued bearers. The [cleanup queue](../services/api/migrations/202612230004_gallery_cleanup.sql) persists immutable IDs, MIME, environment and due time for every expired or cancelled grant. Confirmed intents stay with their images as storage provenance. The maintenance loop leases up to 50 groups per pass with four workers and a 15-second budget. It excludes live images and active grants. The first deletion is due two minutes after grant expiry. A second successful sweep at least five minutes later closes the job. Failures retry with backoff up to one hour. Up to 500 cancelled or expired intents older than a day are pruned per pass after cleanup.

Recovery blocks access and preserves images. Final disposition queues all remaining pending and confirmed keys before deleting the manifests and profile. The lifecycle fence, Identity deletion ACK and product closure wait for both Gallery and Avatar cleanup. Keep the matching storage credentials available until all references and work have drained.

## Configuration and checks

Apply migrations and refresh runtime grants. Use the [API example](../config.example.yaml) with a private bucket credential limited to the correct environment and no public URL. The Worker uses only its `GALLERY` binding, pointing to `gofurry-user-private-dev` in development and `gofurry-user-private` in production. Keep buckets private. Use an independent random 32-byte unpadded base64url value for `gallery.upload_signing_key` and the matching Worker secret `GALLERY_SIGNING_KEY`. Keep the existing Avatar key and exact comma-separated `ALLOWED_ORIGINS` in ignored `services/edge/.dev.vars.development`. Verify the Wrangler account and bindings before an authorized `task deploy:edge:dev`.

Run `task check:edge` for workerd with simulated R2, then build Web and run `pnpm --filter @gofurry/web exec playwright test images.spec.ts uploads.spec.ts folders.spec.ts workspace.spec.ts`. From `services/api`, run `go test -race -count=1 -tags=integration ./internal/account -args -account-config <absolute-test-yaml>` against migrated, disposable loopback PostgreSQL and Redis. For cloud verification use an isolated development account, check hashes and usage after confirmation, then verify disposition of only the generated test keys.
