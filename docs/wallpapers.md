# Start wallpapers

## Visitor choices

One [controller](../apps/web/src/start/wallpaper-state.tsx) and one fullscreen renderer own the active wallpaper. Previewing a library item leaves the active choice alone. Close Settings before opening the library. Release decoded images and object URLs after use, including transitions.

The local library uses a user-selected read-only directory in supporting secure browsers. Store the handle in IndexedDB and request permission again on explicit action. Keep scans and decoding bounded and cancellable. Never upload file bytes, paths or EXIF. Without persistent handles, selection lasts for the session.

## Official catalog

GoFurry owns `start_wallpapers` and its audit history. Admin authenticates operators and prepares images. The private Management listener handles revision-checked mutations under `/internal/v1/start/wallpapers`.

- A new upload requires a real AVIF image and WebP preview, both exactly 16:9. Bound the preview to 480 × 270 and HD to 36 megapixels, 16,384 pixels per side and 50 MiB. Preserve older records as stored.
- Verify file types and dimensions. Store SHA-256 addressed objects under `start/backgrounds/` with immutable conditional writes. Verify storage metadata and public readability before applying transitions. Recheck state and revision under lock. Commit metadata and audit together.
- Publish a draft only after explicit SFW and rights review. Archive a publication and restore it to draft for another review. Only drafts can be deleted. Preserve object and audit history. Reload after revision conflicts.

## Public reads

`GET /api/v1/start/backgrounds` lists published records by page, size and optional title or credit query. Page size is at most nine. `/random` can exclude the current ID when another record exists. `/:id` resolves a published selection. Keep the catalog cache bounded and invalidate it on change. Reset a fixed selection only on a confirmed detail 404. Network and service failures must preserve it.

Use [the Taskfile](../Taskfile.yml) to select focused wallpaper, storage and cross-service tests. Keep destructive fixtures in isolated databases and use only designated development storage.
