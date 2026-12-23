# Private gallery storage

WS1-C1 accepts **declared metadata only**. The API cannot ingest, fetch or serve image bytes. No Gallery PUT or confirmation endpoint exists. The [shared vector](../services/edge/tests/gallery-vector.json) contains synthetic metadata, a public test key and all three grants.

## Private API

Use the [account contract](accounts.md#browser-contract) under `/api/v1/gallery`. The active product session supplies `users.id` (ApplicationAccountID). Responses are `private, no-store`. Send Origin and `X-GoFurry-Session` for writes and discard grants on session changes. Never put grants or receipts in logs, URLs or persistent browser storage.

| Method | Relative path | Response |
| --- | --- | --- |
| GET | `/storage` | `limit_bytes`, `used_bytes`, `reserved_bytes`, `available_bytes` as integers |
| POST | `/uploads` | 200 with `status: pending`, `upload_id`, `image_id`, `expires_at`, `confirm_before`, `upload_tokens` keyed by variant and the updated `storage` |
| GET | `/uploads/{id}` | IDs, status, original destination, filename, source, resource manifest and deadlines including `issued_at`. No tokens or deadline extension. |
| DELETE | `/uploads/{id}` | Empty body. 204 for pending, cancelled or expired. A confirmed upload returns 409 `upload_confirmed`. |

POST the vector's `request` object as JSON. Supply `original_filename` (a basename of up to 1,024 UTF-8 bytes), optional `folder_id` (null or omitted for root), optional `source_url` (HTTP/S without credentials, up to 4,096 bytes, never fetched), and exactly three resource descriptions. Each has `mime`, `bytes`, `width`, `height` and a 64-character lowercase hex `sha256`. Dimensions refer to the correctly oriented display. No owner or storage key is accepted.

- A confirmed original with the same SHA-256 in this account returns 200 with `status: duplicate`, `image_id` and `folder_id`. Its metadata and location are unchanged. A pending match returns 409 `upload_in_progress`. Neither reserves again. Other accounts are independent.
- Invalid JSON or fields return 400 `invalid_request` or `invalid_image_metadata`. Missing and foreign destinations or intents give the same 404 `folder_not_found` or `upload_not_found`. Insufficient capacity gives 409 `storage_limit`. Without signing configuration POST returns 503 `gallery_upload_unavailable`. Queries and cancellation remain available.

## Resources and accounting

The [migration](../services/api/migrations/202612230003_gallery_storage.sql) stores a server-built JSONB manifest on each intent and future image. Original SHA-256 and billing bytes are generated from the manifest. UUIDv7 image IDs and keys remain stable across folder moves. The composite owner and folder constraint forbids foreign destinations. Keys use `gallery/{account_id}/{image_id}/` plus the filename below.

| Variant | Filename | [Limits](../services/api/internal/gallery/resources.go) |
| --- | --- | --- |
| original | `original.jpg`, `.png`, `.webp` or `.avif` | Static JPEG, PNG, WebP or AVIF. Preserve all original bytes. At most 50 MiB, 36,000,000 pixels and 16,384 pixels per side. |
| thumbnail | `thumbnail.webp` | Static WebP, longest side min(original longest side, 480), at most 1 MiB. |
| preview | `preview.webp` | Static WebP, longest side min(original longest side, 1920), at most 8 MiB. |

Scale both axes proportionally without enlargement. The short edge permits floor or ceiling rounding to a positive pixel count. Only original bytes count. The [effective tier policy](../services/api/internal/account/membership/membership.go) gives Free 100 MB, Go 2 GB, Plus 10 GB and Pro 50 GB in decimal units.

The account lifecycle lock serializes expiry, same-owner hash checks, quota checks and writes. Available bytes are clamped to zero after subtracting used and reserved bytes. A downgrade preserves images and existing grants. It never blocks future reads, downloads or deletion. The first pending insert creates `user_storage` lazily. A database trigger charges the reservation and releases it on a single terminal transition. A confirmed transition also adds the same amount to usage. An accounting failure rolls back the transaction.

## Edge handoff for WS1-C2

Use the optional [Gallery configuration](../config.example.yaml) with a fresh, environment-specific 32-byte key encoded as unpadded base64url, separate from the Identity Vault and Avatar keys. Development targets `gofurry-user-private-dev`, production `gofurry-user-private`. The API needs no bucket credentials for C1.

Each future raw binary PUT sends one `Authorization: Bearer <token>` without cookies. The [API signer](../services/api/internal/gallery/authorization.go) and [independent JavaScript test](../services/edge/tests/gallery.test.mjs) use this exact ASCII payload.

```text
v1.gallery-upload.{environment}.{upload_id}.{image_id}.{account_id}.{variant}.{base64url(key)}.{mime}.{bytes}.{width}.{height}.{sha256}.{issued}.{expires}
```

Append a dot and the unpadded base64url HMAC-SHA256 of the payload. IDs are canonical lowercase UUIDv7. Integers are unsigned decimal without leading zeros. The key field encodes the UTF-8 object path. Validate purpose, environment, exact variant and regenerated key, MAC and every claim. Never accept Avatar grants, receipts or a client-selected destination. Unix seconds use `issued <= now < expires`. Issuance starts two seconds before the API's current whole second, as for avatars. Upload expires at issuance plus 900 seconds. Confirmation must finish before issuance plus 1,800 seconds. API timestamps are UTC RFC 3339.

Before enabling writes, Edge must validate actual bytes, type, static format, dimensions and hashes, use create-only writes and return independently signed completion evidence bound to the exact resources and original deadlines. The API must verify all three proofs against the locked pending manifest and owner, recheck the destination and deadline, insert the matching image and transition to confirmed atomically. Never accept upload grants as completion evidence. The database accounting guard alone cannot authenticate a Worker.

## Expiry and disposal

Pending intents expire at the confirmation deadline. Storage reads, upload requests and intent operations reclaim due reservations under the owner lock. The existing minute maintenance loop also visits up to 50 due owners per pass. Deleting a subtree cancels pending uploads in it, keeping their original folder IDs. An image anywhere in the subtree blocks the transaction with 409 `folder_not_empty`.

Cancellation does not revoke an issued bearer token. Terminal rows retain keys, environment and grant times for late-write cleanup. Recovery blocks gallery access and retains data while expiry continues. Final account disposition explicitly removes both sets of manifests before deleting the profile and counters. **Before enabling physical uploads**, persist deletion work at this point and coordinate completion with account disposition. C2 must cover partial uploads, late writes after cancellation, retries and retention of cleanup evidence. C1 performs no physical cleanup.
