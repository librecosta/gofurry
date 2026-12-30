# GoFurry Workspace

[Workspace](../apps/workspace/) is a client-rendered React application for personal resources. The [app](../apps/workspace/src/app/App.tsx) opens Overview without gallery requests. The [shell](../apps/workspace/src/app/shell/Shell.tsx) pairs the header with one contextual sidebar or drawer. The [gallery](../apps/workspace/src/features/gallery/GallerySession.tsx) loads on first visit. Its in-memory upload queue survives navigation to Overview and Workspace settings. A new session or a document reload discards it. The gallery manages private folders and [private image uploads](gallery-storage.md). Selecting or dropping images captures the current folder. All images and Root both upload to the virtual root. Upload progress and retry state live only in the signed-in tab.

On desktop the header and sidebar stay in place while the main pane and navigation scroll independently. The footer toggles the icon rail. Open Folders on the rail to return to the tree. Below 841 px the drawer always shows full navigation. The desktop choice stays on this device under `gofurry.workspace.sidebar`. Signed-in users open Workspace settings from the account menu or the bottom of the Overview sidebar. The guest gear offers the same General controls in a popover. Language, appearance and scrolling apply immediately. The [local preferences](../apps/workspace/src/i18n/preferences.ts) use the `gofurry.workspace.` prefix with `locale`, `theme`, `sidebar` and `scrollBehavior`. Blocked storage keeps the choices in memory. Development examples use the separate `gofurry.workspace.lab.` prefix.

Overview and the private gallery keep their titles visible by default (`pinned`, also the fallback for invalid values). With `compact`, the title scrolls out. Gallery tools and applied filters stay together at the top of the content viewport. Short windows release sticky rows to keep resources reachable. Storage appears below the folder tree, with upload reservations separate from used space.

## Run and verify

- Run `task dev` for same-origin account work. Open `/workspace/` on the configured Web origin. Stop with `task stop`.
- `task dev:workspace` serves the isolated UI at http://127.0.0.1:17326/workspace/. This listener has no account backend. Use browser fixtures for signed states or use the integrated origin for sign-in. Stop with `task stop:workspace`.
- `task check:workspace` typechecks the client and Vite configuration and runs `pnpm --filter @gofurry/workspace test`. This includes the UI dependency rules and an in-memory production build that checks lazy chunks and assets. CI runs the task through `task check:fast`. `task build:workspace` writes `apps/workspace/dist/`.
- Run `pnpm --filter @gofurry/web build`, then `pnpm --filter @gofurry/web exec playwright test workspace.spec.ts folders.spec.ts uploads.spec.ts images.spec.ts` for production routing and browser checks with isolated account responses.

Web mounts Workspace's Vite middleware during development. In production the [Nitro handler](../apps/web/server/workspace-handler.ts) serves the built shell without SSR or a separate process. Both normalize `/workspace` and `/workspace/index.html` to `/workspace/` with the query intact. Missing assets return 404. Only hashed assets under `/workspace/assets/` are immutable. Keep the shell private, unindexed and uncached. The script policy hashes the exact inline theme initializer.

## Development UI Gallery

Open Workspace UI Gallery at `/workspace/lab/ui/` on the integrated Web origin or at http://127.0.0.1:17326/workspace/lab/ui/. Vite serves the same entry on refresh. The development-only import has no account reader. Its independent `gofurry.workspace.lab.*` settings control English, Simplified Chinese and system, light or dark appearance. The production handler returns 404.

Follow the [Workspace design guide](../.agents/design-workspace.md) for [foundations](../apps/workspace/src/styles/foundations/) and [shared components](../apps/workspace/src/ui/components/). The product and its portals use the same scoped foundations. Review the native scrolling and navigation samples at `#scroll-area`, `#navigation-progress` and `?preview=full#inspector-panel`. Open preview settings to switch scroll behavior. [Examples](../apps/workspace/src/ui-gallery/) use local data. Keep folder, upload, grid and viewer styles in the gallery feature. Check examples with `task check:hmr` while the main Vite listener is stopped.

## Gallery and folders

Legacy `/workspace/?folder=…` links redirect to the gallery with their query intact. `/workspace/gallery/` shows all images across folders. It has an empty state until image assets exist. `?folder=root` selects the virtual root and `?folder=<uuid>` opens a folder. The root has no database row. Creating from All images places the folder at the root. One in-memory snapshot drives the tree, breadcrumbs and direct children. On a successful write the client reloads it. Deleting the current branch returns to its surviving parent. A missing bookmark falls back to root. A session change discards the snapshot, pending requests and drafts.

Custom order is shared across sessions. Use the folder tree’s top or bottom edge to insert before or after a sibling, including across levels. The center moves into a folder. Root and the open space below the tree accept top-level drops. The folder menu also offers Move up, Move down and Move. Natural name sorting only changes the device presentation (`gofurry.workspace.gallery.folderSort` with `custom`, `name_asc` or `name_desc`). It disables manual placement while allowing moves into other folders.

Internal image drags move only the dragged image or its selected set, using already decoded thumbnails for feedback. External drops read files only, including when a URI is also offered. Dropping again adds to the same review list without changing the destination or starting transfers.

The title gives the matching image count and original bytes, including unloaded results. Search and filters leave the tree counts unchanged. All images counts the whole library, Root counts unfiled images and each folder counts its direct images. Open Properties in a folder menu to see its location, child count and usage including descendants.

Continuous scrolling requests 48 records per batch as the end approaches one viewport away. Retry resumes a failed batch. Browsers without IntersectionObserver offer Load more. In Pagination, use the page bar or enter a page number. `?page=3` opens the third page in this mode. Changing the folder, search, filters or ordering starts at page one. Page size changes use the first visible image as a reference. The viewer can cross page boundaries in either direction. Closing it returns to the current numbered page.

Grid and List share the active image query. Choose a thumbnail size for Grid or use the fixed 36 px list thumbnails. Device preferences use `gofurry.workspace.gallery.view` (`grid`, `list`) and `gofurry.workspace.gallery.thumbnailSize` (`small`, `medium`, `large`). Grid and Medium are the defaults. Only thumbnails near the viewport load. The Inspector shares their signed links. A panel can dock when the canvas retains at least 560 px. On smaller screens use the right drawer.

Click to preview or, with a docked Inspector, click to inspect and double-click to preview. The context menu acts on one image even during batch selection. In the viewer use arrow keys or swipe to navigate, +/−, wheel or pinch to zoom and Escape to return. Original size requests the original and maps one image pixel to one CSS pixel. View original and Download original are separate actions. See [private reads](gallery-storage.md#private-reads) for expiry and caching.

### Organizing images

[Search and filters](gallery-storage.md#search-and-organization) apply to all images in the current scope, including unloaded pages. Search waits 300 ms after typing and cancels superseded queries. Filter by all selected tags, author, source host, format, orientation and protection. The filter panel holds a draft until Apply. Remove individual applied conditions or clear filters without losing search or sort. Sort by added time, capture time, filename or size in either direction. Use Manage tags for the account library and Edit details in the preview to change author, source and tags.

Review reads `gofurry.workspace.gallery.privacy.v1.{uid}` for the signed-in GoFurry user in this browser (keep, location or clear). The old shared privacy key has no reliable owner and is ignored. With no UID or saved value, Review starts with Keep. A change in the dialog applies only to that batch. The [format and privacy contract](gallery-storage.md#browser-processing) describes limits and rejected combinations. Queue results group failures and duplicates. Use View image, Open folder or an explicit Move here on an existing match.

Motion uses static grid and list covers. `gofurry.workspace.gallery.playback` defaults to `manual`. The optional `hover` setting waits 400 ms for a mouse, stops on selection or departure and respects reduced motion. Grid playback is exclusive. Stop returns to the cover. The viewer can play the authorized original. HEIC uses its compatible preview and retains an original download.

Open Photography in the image Inspector to read a bounded prefix of the original. Location is collapsed. View all metadata requests the original on demand for searchable fields. Replace original compares one candidate with current content before submission. Clean metadata accepts one image or the current batch. It irreversibly updates stored originals, with a full weekly charge per changed file. Failed jobs keep their current content and can be retried individually.

Use Ctrl/Cmd-click to toggle selection or Shift-click for a range. On any device, Select switches from preview to selection. Select this page applies to the current numbered page and turning the page clears selection. In continuous mode, Select all loaded images excludes future batches. Selection follows image IDs across appended pages and resets on a new query, folder or login. Move, delete or add/remove tags on at most 100 images at once. Reduce larger selections before submitting. An ordinary single-image deletion offers Undo. Protected images, batches and folders show the impact before confirmation. Shift+Delete on a focused resource or selection requires explicit confirmation to bypass trash. A conflicting edit requires a refresh before retrying.

### Private API

The [folder handlers](../services/api/internal/gallery/folders.go) run under the [account session contract](accounts.md#browser-contract). Responses are `private, no-store`. Writes require the exact Origin and `X-GoFurry-Session`. Workspace sends the same tag on reads to reject a snapshot from a different login. Callers never supply an owner. A folder is `{"id":"<uuid>","parent_id":null,"name":"Sketches"}`.

| Method | Path | Request and response |
| --- | --- | --- |
| GET | `/api/v1/gallery/folders` | Returns `folders` in saved sibling order and, with storage enabled, `usage` grouped by folder. Pass `structure_only=true` to omit counts on structural refresh. |
| POST | `/api/v1/gallery/folders` | Send `name` and optional `parent_id` (UUID or null). Appends after the last sibling and returns the saved folder. |
| PATCH | `/api/v1/gallery/folders/{id}` | Send at least one of `name` and `parent_id`. Omission keeps the parent. Null moves to root. With an explicit parent, optionally include either `before_id` or `after_id` naming a sibling in that destination. Returns the saved folder. |
| DELETE | `/api/v1/gallery/folders/{id}` | No body. Moves the entire active subtree to trash atomically and returns 204. Confirm the affected descendants before sending. |

A plain parent change appends. A rename or unchanged parent without a sibling retains position. The client projects a single move, then fetches the authoritative tree. On rejection it restores the old rows and reconciles the snapshot. A stale, missing or foreign sibling returns the same 404 as an unknown folder. Invalid placement fields and self anchors return 400.

[Folder positions](../services/api/migrations/202612280001_gallery_folder_order.sql) are private positive bigint values. Backfill follows the previous name and ID order within each account and parent. The account lock protects midpoint allocation and 1024-step appends. Only an exhausted interval or overflow requires respacing the destination siblings. IDs break ties and the wire format excludes positions.

Names are trimmed, NFC-normalized and limited to 1–64 Unicode code points and 256 UTF-8 bytes. Control characters and line separators are rejected. PostgreSQL 18 uses Unicode case folding for sibling uniqueness, including root siblings. All tiers allow 1,000 folders per account and 16 levels (top-level folders are level 1).

Invalid input returns 400 (`invalid_request`, `invalid_folder_name`). Unknown and foreign folders or parents share 404 `folder_not_found`. Conflicts return 409 with `folder_name_taken`, `folder_cycle`, `folder_depth` or `folder_limit`. Session errors keep the existing account codes.

### Ownership and lifecycle

[gallery_folders](../services/api/migrations/202612230002_gallery_folders.sql) uses UUIDv7 IDs and references `users.id` (ApplicationAccountID). A composite foreign key keeps parent and child in the same account. The account lifecycle lock serializes validation and writes across sessions. A move checks the proposed ancestors and the height of the entire subtree. Closure blocks access while preserving folders for recovery. Final profile removal cascades to every folder. Refresh the existing [runtime grants](../deploy/database/grants.sql) after migration.

[Gallery storage](gallery-storage.md) defines image metadata, owner-scoped deduplication, quota reservations and upload grants. Folder moves and renames leave keys unchanged. Deleting a subtree cancels its pending uploads and releases reservations. Restoration retains content IDs, order and tag associations.

## Account and preferences

Main and Start link to Workspace from their signed-in menus. One [shared account reader](../packages/account/current.ts) checks the foreground session. Only a signed [profile](accounts.md#membership) opens the gallery. Sign-in preserves the path, query and fragment. The account menu links to the localized account page on Main. Recovery also goes there. Sign-out uses the current session tag and broadcasts invalidation through the shared client. No profile or tier is embedded in HTML or saved in local preferences.

The independent [preferences](../apps/workspace/src/i18n/preferences.ts) use `gofurry.workspace.locale` and `gofurry.workspace.theme`. Defaults follow the browser language and system appearance. Keep the pre-paint theme key in sync with [index.html](../apps/workspace/index.html). The shared cookie notice uses the existing site-wide acknowledgement.

### Trash and downloads

Open `/workspace/trash/` from the overview navigation. The header shows the current result count. Search across deleted resources, sort by deletion time, open folders, or select entries on the current page. An empty search keeps the controls available. An empty trash root hides them. Restore uses original ancestors when possible. Permanent removal and emptying trash both confirm the current selection. User trash retains originals and protection for 30 days unless purged sooner. The separate overage plan is managed under Data management.

Use Download selected or Export folder for original files and JSON metadata. Single original download remains available. [Export scopes and file formats](gallery-storage.md#owner-exports) also apply to settings exports.

### Workspace settings

- `/workspace/settings/` shares appearance, language and scroll behavior with the guest controls.
- `/workspace/settings/gallery/` and the gallery controls share [local values](../apps/workspace/src/i18n/galleryPreferences.ts). Under `gofurry.workspace.gallery.`, `browseMode` defaults to `pagination` with `continuous` optional. `pageSize` accepts 24, 48 (default) or 96 and applies only to pagination. `imageSort` accepts the [eight list orders](gallery-storage.md#search-and-organization) and defaults to `newest`. Restore defaults affects only the open category. It leaves saved folder positions and uploads intact.
- `/workspace/settings/storage/` shows authoritative account capacity, reservations, protected storage, active resource totals, trash usage and remaining weekly bytes and files net of reservations. The next UTC reset appears in local time.
- `/workspace/settings/data/` shows protected usage, exports and any active overage plan. The gallery still accepts `/workspace/gallery/?protected=true` and supports protection in the item menu, selection menu and Inspector. Folder menus act on current contents. The [account policy](gallery-storage.md#protection-and-overage) applies across devices.

Gallery display preferences remain device-wide across sign-outs. Upload privacy is local to each UID. The active signed session can keep the last gallery query and position in memory during a settings visit. Changing accounts discards the snapshot.

## Albums and links

`/workspace/albums/` and `/workspace/albums/{id}/` use the gallery's browser, selection, preview and upload queue. The picker opens the existing gallery in membership mode. Album uploads remember a real folder per account, independently of visitor saves. If a file already exists, add the normal image without moving it. An unavailable duplicate stays in its existing lifecycle state.

Use `/workspace/shares/` to inspect links, confirm changed content and adjust grants. QR codes encode only the URL locally. Passwords are available for copying only at creation or reset. The visitor page supports bounded ZIP volumes with an explicit next-volume action. Saving creates independent copies through the recipient browser. See [gallery storage](gallery-storage.md) for policy and grant lifetimes.

Use the member confirmation controls in
[Shares](../apps/workspace/src/features/collections/Shares.tsx) after
replacement or an unrated dynamic addition. Inspect a restriction or
rating label to open [Decisions](../apps/workspace/src/features/collections/Decisions.tsx).
Account notices appear above the list. Each notice contains the scope,
public reason, dates and the owner's appeal reference. Submit from this
dialog and continue in My tickets. The visitor's
[report dialog](../apps/web/src/main/shared/ReportDialog.tsx) receives
a link or item envelope. It never needs an account ID or a private
resource URL. See [ticket limits](accounts.md#link-reports-and-appeals).
