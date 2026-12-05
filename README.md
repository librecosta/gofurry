# GoFurry

The current `/start` retains its layout, search, theme, weather and local quick access. Official wallpapers have a regional PostgreSQL catalog and a separate authenticated Management API with immutable R2 storage. The separate LibreCosta Admin provides the regional GoFurry operations workspace.

GoFurry registers regional Steam and Web inventories through its private
management listener and consumes Harvest V2 results into the same regional
database used by the public API. See the [operating guide](docs/harvest-v2-go-furry.md)
[V2-C integration acceptance](docs/harvest-v2c-integration-acceptance.md), and [V2-D on-demand collection acceptance](docs/harvest-v2d-acceptance.md).

## Setup and development

Pinned tools: Node **24.22.1**, pnpm **12.8.1**, Go **1.27.3**, Task **3.53.1**. Root version files and `package.json` are authoritative; `task tools` checks consistency and Go configuration/JSON rules. Install the required Go toolchain on PATH. Task sets `GOTOOLCHAIN=local` and refuses automatic toolchain downloads.

Run `task install`. Copy `config.example.yaml` to `config.yaml` once (PowerShell: `Copy-Item config.example.yaml config.yaml`), checking first that no private file exists. Then use separate terminals:

```sh
task dev:api
task dev:web
```

For main-site development and review, prefer the INTL deployment. Use the same region for the API, Web and migrations.

```sh
task migrate REGION=INTL ACTION=status
task dev:api REGION=INTL
task dev:web REGION=INTL
```

Use `REGION=CN` for the CN deployment. Keep private YAML in the following locations and configure the infrastructure for each deployment separately.

| Region | API and migrations | Web |
| --- | --- | --- |
| CN | `config.cn.local.yaml` | `apps/web/config.cn.local.yaml` |
| INTL | `config.intl.local.yaml` | `apps/web/config.intl.local.yaml` |

Set `deployment.region` in the API file and `region` in the Web file to the requested region. An explicit `REGION` requires a matching file. Use `CONFIG=<absolute YAML>` on any of the three tasks to choose an alternate file. Without `REGION` or `CONFIG`, the API and migrations use `config.yaml`. The Web uses `GOFURRY_WEB_CONFIG_FILE` when set and otherwise uses `apps/web/config.example.yaml`.

Run `task stop` before switching both services to another region. Use `task stop:web` or `task stop:api` to stop one service. These commands check process ownership in this checkout before stopping listeners on 17320/17321. Already-free ports are harmless. PostgreSQL, Redis and containers are outside the stop commands' scope. Windows uses native process inspection. macOS and Linux use `lsof`. On Windows, use Ctrl+C in the original terminal for a graceful shutdown.

- Web: <http://127.0.0.1:17320>; development `/api/**` proxies through Nitro route rules to API port 17321. Production has no general automatic API proxy or cross-region fallback.
- API: <http://127.0.0.1:17321/api/v1/status>. Both expose `/livez` and `/readyz`.
- Official wallpapers need `database` and development `storage` in the selected API YAML, with PostgreSQL running and explicit migrations applied. `/readyz` can remain healthy while this optional feature is unavailable. A missing database makes detail/random return 503. Keep daily development databases separate from resettable `_test` databases. See [wallpaper setup and development import](docs/wallpapers.md).
- Standalone API: `bin/api --config config.yaml` (`bin/api.exe` on Windows). Probe: `bin/api healthcheck --config config.yaml`. The probe derives host/port from that YAML, including wildcard listeners.
- Production Web: `task build:web` compiles SSR in Docker; package with `apps/web/Dockerfile` and run the Node-only image. Native development can still use `pnpm --filter @gofurry/web build` and `pnpm --filter @gofurry/web start`. For local Node, set `HOST=127.0.0.1 PORT=17320` (PowerShell: `$env:HOST='127.0.0.1'; $env:PORT='17320'`). The container retains internal port 3000.

For native development with an existing VPN database, run `task migrate ACTION=status` with the same `REGION` or `CONFIG` used by `task dev:api`. Confirm the development target and verify a restorable backup before explicitly applying a pending migration. After starting both services, check the catalog API and `/games` in addition to readiness. For Management or Harvest changes, also verify the affected flow with the native services. Record isolated tests, the real migration status and the native smoke test separately.

## API configuration and JSON

`config.example.yaml` defines one schema: required `server.address`, `deployment.region` (`CN` / `INTL`) and positive `logging.slow_request` (e.g. `1s`), plus optional `storage`, `search_suggestions`, `geoip`, `cities`, `qweather`, `redis`, `database`, `management` and `harvest`. `server.trusted_proxies` defaults to empty; only explicit IPs/CIDRs may supply forwarded client IPs. Unknown YAML fields fail. Cobra requires `--config` for serving, probing and importing. Viper reads exactly that file: no automatic search, merging, environment bindings, .env, or individual business-field flag overrides. Private `config.yaml` is ignored everywhere and excluded from build contexts.

Fiber uses standard-library `encoding/json/v2` and `encoding/json/jsontext` through non-variadic adapters. Existing status/error fields and null collections are preserved. Invalid UTF-8, duplicate JSON names and trailing JSON values are rejected; no Sonic dependency or JSON experiment flags remain.

`GET /api/v1/start/location` resolves an approximate city from an optional local DB-IP Lite City MMDB, without a network lookup. Set `geoip.database_path` in the private YAML; relative paths belong to that file's directory. Unconfigured/missing/corrupt data or non-public/loopback IPs return `unavailable` without affecting other APIs. The database/archive are ignored. See [C1 configuration, attribution, proxy boundary and verification](docs/v0.1-c1-weather.md) before using the result.

`GET /api/v1/start/weather?lang=zh|en` uses that resolved city with an optional QWeather current-weather Provider. The private YAML holds its dedicated Host, IDs, PKCS#8 Ed25519 key path and explicit proxy; no environment credentials/proxy are read. `data/private/` is ignored. JWTs are reused/refreshed only in server memory. A 512-entry coordinate/language cache is Fresh for 20 minutes and can explicitly return Stale for less than 60 minutes; merged requests, concurrency, cooldown and HTTP quotas bound cost. Unavailable means `weather:null`. Original provider attributions are retained; `fetched_at` is retrieval time. The lightweight `/start` widget fetches after hydration, shows sources in its weather Popover and refreshes on a visibility return after 20 minutes, without polling. Automatic IP lookup on local loopback correctly shows unavailable. The linked C1 document includes the opt-in two-request development integration test; ordinary tests use Mock data only.

Manual weather cities are optional: run `task cities:init` (Python 3.10+, one-time official GeoNames downloads), then set `cities.index_path: data/cities/cities.json` in the private YAML and restart the API. Downloads and the compact index stay under ignored `data/cities/`. `/api/v1/start/cities?q=...` returns up to 10 local matches; `/api/v1/start/weather?lang=zh&city_id=1815286` validates the GeoNames ID server-side and uses the existing weather cache/quotas, including on loopback. The weather Popover persists only the selected ID in region-scoped local storage. “Locate current position” asks for browser permission only on a click, then POSTs city-level rounded coordinates to `/api/v1/start/cities/nearest` for a catalog city within 50 km; it never submits coordinates to the weather endpoint. “Use network location” separately clears the ID and restores coarse IP lookup. GeoNames/DB-IP attribution is visible in city selection; weather details retain QWeather and meaningful links to original attribution URLs. Official local QWeather outline SVGs include day/night variants and a neutral fallback; their MIT notice ships in `apps/web/public/weather/`. See the C1 document for snapshot/version, licensing, explicit proxy and update instructions.

## Region, language and theme

The Web server reads one YAML selected by GOFURRY_WEB_CONFIG_FILE. Copy apps/web/config.example.yaml for native use, set region and api_origin, and set public_origin for a public hostname. Compose mounts deploy/compose/web.yaml, based on web.example.yaml. Keep Web and API in the same region with separate regional databases and credentials. Vite uses the checked-in loopback example when no path is selected.

CN defaults to `zh`, INTL to `en`; both offer both languages. Locale never selects a region. Both APIs currently expose SFW policy metadata; CN remains permanently SFW. INTL may remember an SFW/NSFW preference, while actual backend content remains SFW. Search queries/suggestions are independent of site-published content; both regions share the same search behavior and capabilities. No adult-content query module or account integration exists.

Start URLs own language: CN `/start` (zh), `/en/start` (en); INTL `/start` (en), `/zh/start` (zh). `src/locale-path.ts` centralizes prefix construction for Start and catalog details. Explicit URLs are never redirected by Cookie, IP or browser language; `gf-locale` only remembers the choice. Both Start versions send noindex metadata and X-Robots-Tag and stay out of sitemaps. The engineering diagnostics retain their preference controls.

Theme preference is `system` (first visit), `light` or `dark`, persisted in host-only `gf-theme` for one year. SCSS themes expose semantic CSS custom properties; media queries select system colors before JavaScript, so SSR does not guess the OS or produce a mismatching hydration tree. React tracks the resolved OS theme only in system mode; manual choices remain fixed. Personalized responses remain private/no-store, without a localStorage second source. INTL's `gf-content-preference` remembers only a future preference; CN ignores NSFW and renders no such controls. API SFW policy is unchanged.

The frontend uses TanStack Start, React, SCSS Modules, Base UI, Motion and Phosphor Icons. Start and the main site each own their appearance preferences, tokens and typography. The root links the shared reset and the active product's appearance stylesheet before first paint. See the [Start design guide](.agents/design-start.md) and [main-site design guide](.agents/design-main.md). The Vite development server exposes the [UI Gallery](http://127.0.0.1:17320/lab/ui/).

Motion owns popup opacity/translation, Tab layout, segmented selection and image fading. `AnimatePresence` retains complete exits; reduced-motion resolves to zero duration. Static geometry, colors and focus states stay in SCSS; the same property never has both a CSS transition and a Motion timeline. Base UI remains responsible for positioning, focus and semantics after the C0 A/B/C comparison; it has no visual animation rules. See [C0 evidence and decision](docs/v0.1-c0.md). No shared design-system package is introduced.

## Site and Game details

The regional PostgreSQL database owns both catalogs. Apply reviewed schema changes explicitly with `task migrate ACTION=up CONFIG=<private-yaml>`. Startup and migration status are read-only with respect to schema. `GET /api/v1/sites` and `GET /api/v1/games` return published pages with optional `limit` (1–50) and a Public ID `after` cursor. Append a Public ID for the corresponding detail response. The Web loads its own API at `WEB_API_BASE_URL` and serves `/sites/{public_id}/{slug}` and `/games/{public_id}/{slug}` with the local language prefixes.

The Games channel serves `/games`, `/games/directory`, and `/games/collections`. Published games appear automatically. The private `game-channel` CLI curates optional featured slots and manages bilingual collections with revision checks. See the [D3-B acceptance and commands](docs/v0.1-d3-b-acceptance.md).

Set `WEB_PUBLIC_ORIGIN` to the exact canonical Web origin in each deployment, such as `https://catalog.example`. Local loopback development can use the request origin. Run `task build:web` and `task check:catalog` to verify both regions against disposable PostgreSQL 18 databases. See the [D1-A acceptance](docs/v0.1-d1-a-acceptance.md) and [legacy mapping specification](docs/v0.1-d1-a-legacy-mapping.md).

Published Sites link to their historical Yearbooks once evidence qualifies. Reports use confirmed UTC observation days, with missing days shown as Unknown. They are not uptime reports. After explicit Goose migration, set `yearbook.enabled: true` in the regional API YAML to run closure and monthly coverage compaction in the existing API. The default is off. Public reads use the local database, including when Harvest is offline. See the [D1-B2 acceptance and operator commands](docs/v0.1-d1-b2-acceptance.md).

Site discovery is available from the Start Sites menu and at `/sites`, with shareable filters and cursor pagination at `/sites/directory`. Each region lists its own reviewed SFW Sites. Profiles show reviewed addresses, related Sites and any qualifying activity, technology and Yearbooks. Heat v1 and anonymous interactions are independently opt-in, and discovery works with no Redis. See the [D2-A operations guide](docs/v0.1-d2-a-acceptance.md), [D2-B asset guide](docs/v0.1-d2-b-acceptance.md) and [D2-C profile and editorial guide](docs/v0.1-d2-c-acceptance.md).

Regional deployments can opt in to Harvest result consumption and optional Steam Catalog discovery through private API YAML. Use GoFurry game and site management in Admin for prefill, draft creation, and on-demand refresh. Open the draft, review its publication preview, and select the content rating to publish. CN and INTL publish only SFW games. Withdrawal and archive remove public visibility. Restoring an archive returns it to Draft.

## Start page

Quick access is opt-in in Settings → Basic. Its single responsive row combines ordered pins with actual GoFurry link visits; a separate `+` opens add/edit/reorder/recent management. Site data stays in region-scoped browser storage, with memory fallback. Only the enabled Boolean is sent in a host-only cookie to keep the SSR search layout stable; searches are never recorded. See [C2 storage, privacy and focused checks](docs/v0.1-c2.md).

Open <http://127.0.0.1:17320/start> after `task dev:api` and `task dev:web`. The homepage `/` is unchanged. The search group is horizontally centered near 27% of the first viewport, with the legacy 500px input width. Five categories sit above it; desktop platform buttons sit below. On mobile, the selected platform and CaretDown occupy the left end of the same input, with a left-aligned menu below it. Provider IDs remain stable across locale changes. Both regions default to the first catalog platform, Bing; manual selection remains unchanged. Enter or the search icon opens an encoded, trimmed query in a new tab; the default native GET form also works without JavaScript. Composition-confirming Enter never submits. Escape closes the mobile picker; arrows navigate its options, and outside focus/click or a desktop breakpoint closes it with appropriate focus restoration.

Start alone uses a fixed, isolated `100dvh` viewport with a full-height main, dynamic viewport spacing and compact spacing for short windows. Its body overrides and the root dot-height cap are scoped by `:has([data-start-page])`; other routes retain normal scrolling. Background layers are absolute at z-index 0 inside that viewport, below the search/header/footer. This removes the root 720px dot overflow on short desktops and the main's excessive minimum-height/padding combination without hiding document scrollbars or remounting images on resize.

The Logo preserves the original SVG alpha mask, constant light-gray color, geometry and 300ms flat hover. Its Base UI Popover contains Home, Sites and Games, with locale-aware target paths. Sites and Games open the localized channels. Default-language Home opens the `/` engineering page. The portal positioner uses a fixed strategy before/after measurement and an explicit width, without coordinate transitions or render timers. Base UI hides the unpositioned pass; the popup owns 420ms opacity/4px motion. Initial visible-frame bounds and focus restoration are browser-tested.

Top-right actions remain Settings and User. User's Menu contains one disabled Sign in placeholder. Settings has Basic/empty Advanced text Tabs with a Motion underline, unfilled language RadioGroup, 400ms appearance/content selection blocks and a dashed text-only GitHub footer. INTL alone offers SFW/NSFW with the existing current-SFW-only explanation. Base UI retains keyboard choices, dialog focus trapping, outside/Escape dismissal and restoration. Controlled roots use `AnimatePresence`, `Portal keepMounted` and Motion `render` composition for complete 420ms exits, without CSS starting/ending animation rules. Static Dialog centering uses CSS `translate`; Motion owns the separate animated transform. The shared `_start` shell preserves dialog/query/provider/decoded wallpaper across language URLs. No Identity integration is added.

`start/theme-reveal.ts` retains the legacy 420ms circle reveal, now centered on the selected appearance control. React `flushSync` settles the complete new theme before the snapshot. Unsupported API/reduced-motion switches directly. Repeated clicks are guarded; resize, visibility/page changes and unmount release snapshot state. Only color/surface transitions are settled; R2 opacity fading stays independent.

`start/search.module.scss` consumes inherited search material properties. Existing geometry remains: 48px input, desktop platform wrapping and inline mobile selector. Toolbar hover stays at 300ms; search color states use 420ms, and Motion owns the shared platform/suggestion panel's complete 420ms entry/exit. The panel becomes inert during exit and is not removed by an arbitrary timeout. Preview/HD images fade over 480ms, without remounting on resize. Start alone hides the native cancel button and provides a localized Phosphor X, separated from Submit; clearing cancels suggestions and restores focus. Narrow categories have directional overflow cues and focus/selection auto-scrolling. One immediate keyboard-only input ring replaces stacked shadows. Native Up/Down remains available without suggestions; wallpapers are unaffected by theme changes.

`apps/web/src/start/search-platforms.ts` owns the approved C5 static catalog: INTL 33 / CN 31 entries before visibility filters, with shared Games/Art and explicit regional Search/Furry/Novels. Both default to Bing. Only INTL's enabled NSFW preference exposes e621/YiffParty; this does not filter external-site content. Settings → Basic → Show furry search options defaults on and uses a regional SSR Cookie; disabling it removes the category/targets without clearing the keyword, submitting or changing NSFW preference. Invalid selections fall back immediately; locale changes retain valid IDs. The ten user-tested URLs and Faloo's legacy Unicode encoder have focused tests; other routes' external validation limits are recorded in the [search contract](docs/v0.1-c1-d1.md). `GET /api/v1/start/search/suggestions?q=...` calls DuckDuckGo's official `/ac/` through the regional Go API, independently of the selected search destination. Only the Search category requests suggestions, after 600ms. AbortController, request generations and IME guards prevent stale results; arrows select, Enter/click searches the current platform, and Escape/outside/blur closes. Empty/error/timeout/429 responses leave no empty/loading/error UI. Platform choices and suggestions share one animated panel, so they cannot overlap. Native Up/Down remains available without results.

Online suggestions default to enabled in both deployments, including when the YAML section/flag is omitted. Set `search_suggestions.enabled: false` to explicitly disable the whole feature. `proxy_url: ""` connects directly; an explicit HTTP(S)/SOCKS URL selects a proxy, and HTTP_PROXY/HTTPS_PROXY are never read. Queries are limited to 128 Unicode characters, upstream requests to 3 seconds/64KiB/4 merged-key flights, results to 8 deduplicated phrases and local/shared caches to 256 entries/10 minutes. Control/format characters and malformed input are rejected; there is no keyword allowlist/blacklist or regional content filter. Upstream failures return the unified 503 error envelope and a bounded `X-GoFurry-Suggestions-State` (e.g. timeout/network/upstream_http/invalid_response), with safe correlated server diagnostics; a successful empty upstream response is 200/empty. Explicit disable is 503/disabled, saturation 429/busy. The frontend quietly closes on errors.

Optional `redis` uses the existing regional server: `address` (host:port), `username` (optional ACL user), `password` (may be empty) and `db`, from the same Go YAML only. Blank/unconfigured Redis keeps local fallback. One go-redis/v9 client is created at startup and closed at shutdown. Suggestions share a 10-minute cache; weather shares the original retrieval time, 20-minute Fresh / under-60-minute Stale window and 512-entry cap. Short Redis leases merge cross-process cold misses; weather cooldowns and request quotas are shared too. Redis errors have bounded deadlines and fall back to bounded local caches/official Fiber quotas. Keys hash query/coordinate/client values and carry the deployment namespace; do not log raw inputs or credentials. Production regions must use physically separate infrastructure, not rely on key prefixes as isolation.

Official Fiber quotas and the Redis shared budget each allow suggestions 60/client and 240/deployment per minute, weather 20/client and 120/deployment per minute. Behind the Web relay, clients share its source IP; untrusted forwarded headers are not accepted. The same-origin relay rejects mismatched Region/SFW headers and forwards no visitor credentials or proxy settings. [D1 audit and live evidence](docs/v0.1-c1-d1.md) records the removed CN restrictions, dynamic upstream results, Redis checks and remaining approved regional differences.

CN alone renders small company/filing text with a centered · separator: slightly translucent light text in Light and dark text in Dark, without text shadow, stroke or filter. There is no fill, card, padding or backdrop blur. INTL renders no footer. Public filing metadata is explicit in `apps/web/src/start/filing.config.ts`, with no environment lookup or Go configuration change. Both numbers remain `null`; local review shows non-link pending labels. Before publication, disable `showPending`; populate only this site's approved ICP number and the police platform's issued number, local icon and official query URL. The ICP target is fixed to `https://beian.miit.gov.cn/`. No old-domain registration or invented number/icon is used.

`GET /api/v1/start/backgrounds?page=1&page_size=9&q=` returns a PostgreSQL page (`backgrounds,total,page,page_size`), with at most nine Published records. `/random?exclude=<uuid>` returns one; `/:id` returns Published details only. The 64-page/60-second cache invalidates after management changes and refuses database outages. An unconfigured list returns an empty page; unconfigured detail/random and configured database failures return 503, preserving fixed selections. Settings → Basic → Background opens an independent two-column Featured/Local wallpaper library. Browsing only previews; pinning, source-specific random and off share one regional versioned LocalStorage preference. Local read-only folder handles live in IndexedDB, indexes remain bounded in memory, and only visible thumbnails/selected metadata are decoded. No local images, EXIF or paths are uploaded. Unsupported persistent access uses a clearly labeled session-only directory input. Web metadata uses one `WEB_API_BASE_URL` with Region/SFW checks. CDN image bytes are direct: WebP preview → decoded HD, retaining the previous image during a 480ms transition. Off performs no wallpaper metadata/CDN requests. Theme/locale/resize never rerandomize. Contracts, permissions, limits and focused live verification are in [wallpapers](docs/wallpapers.md); no Admin UI is included in this repository.

Private YAML `storage` contains `endpoint`, `region`, `bucket`, `access_key_id`, `secret_access_key`, `public_base_url`; all six are required when enabled and URLs must be HTTPS. AWS SDK v2 uses only static YAML credentials, without AWS profiles, environment credentials/proxies or .env. Management requires an explicitly migrated GoFurry database, a separate listener and a private random 256-bit Bearer token. Use loopback for native development and keep the container Management port private. Catalog and collection management work independently of object storage. See the [D4 acceptance](docs/v0.1-d4-acceptance.md). It is disabled by default and never mounted on Public. Data/upload/publication and C3 service-header contracts: [docs/wallpapers.md](docs/wallpapers.md).

Prepare an independent database and private YAML without overwriting existing configuration, run `task migrate ACTION=up CONFIG=<absolute YAML>`, then start the API with that YAML. `task migrate ACTION=status` is read-only. CN/INTL require separate databases/connections/credentials. Generate service token bytes with Go `crypto/rand`, encode exactly 32 bytes as unpadded base64url, and store only in ignored YAML. Do not put tokens in CLI arguments, query strings or browser storage.

Admin C3 uses these fixed internal endpoints through its own authenticated backend; no Admin Session or database is shared. New uploads are **AVIF HD + WebP preview, both exact 16:9**; preview <=480×270, HD remains resolution-independent within 36MP/16384px/50MiB. Incremental migration preserves incompatible C2 history and blocks new incompatible writes/publication; never modify the applied first migration or overwrite R2 to convert an old record. Controlled replacement and actual C3 acceptance are recorded in [wallpapers](docs/wallpapers.md). `task check:wallpapers:link CONFIG=<C3专用YAML> OBSERVATION=<浏览器非敏感请求记录>` checks the real cross-service audit Request ID without clearing tables. Existing storage/schema acceptance also includes 4K, strict formats and legacy migration checks.

Development catalog migration: `task wallpaper:import CONFIG=<absolute YAML> BUCKET=<confirmed-dev-bucket> PUBLIC_BASE=<confirmed-dev-domain> REVIEWED=true`. First verify bucket/domain and human SFW/public-use review. This reads `services/api/internal/handlers/backgrounds.json` only as migration input, validates actual development S3/CDN objects and image metadata, creates UUIDv7 Published records with system audit, and safely skips existing records. It never uploads, overwrites or republishes an archived row. Runtime has no JSON dependency. `background-import FILE --config ...` remains a separate development object-only utility using complete format/privacy validation; it creates no database record.

Focused checks: `task check:wallpapers`, `task sql:check`, `task check:wallpapers:db CONFIG=<owned-test-YAML>`. Tests reset only explicitly owned `gofurry_c2_*_test` databases; never pass daily development databases. Real storage/native HTTP acceptance additionally requires `task check:wallpapers:storage CONFIG=<owned-test-YAML> BUCKET=<confirmed-dev-bucket> PUBLIC_BASE=<confirmed-dev-domain>`. Stop other test instances first. `task check:wallpapers:schema` requires a separate initially empty `gofurry_c2_*_empty_test` database. Ownership role for these destructive fixture tests is explicitly `gofurry_c2_test`.

Focused styling checks: `task build:web`, `pnpm --filter @gofurry/web typecheck`, then `pnpm --filter @gofurry/web exec playwright test runtime.spec.ts governance.spec.ts start.spec.ts start-suggestions.spec.ts --workers=1`. Repeat with `WEB_REGION=INTL` for regional UI/URLs. Cases cover pre-JS CSS/SSR/system colors, dialog focus, real animation frames and complete exits, first/repeated popup placement, preferences, narrow categories and suggestion IME/races/selection. External search navigation is intercepted locally. Run `task check:hmr` after styling/build changes. Full CI, unrelated Go tests and Docker builds are unnecessary for this migration.

Catalog/preference checks: `pnpm --filter @gofurry/web exec playwright test search-platforms.spec.ts start-search-catalog.spec.ts start-suggestions.spec.ts --workers=1`, with `PLAYWRIGHT_CHANNEL=chrome` and each deployment's `WEB_REGION`. Unit URL tests do not establish live third-party search success.

Live checks, with the configured API running: `pnpm --filter @gofurry/web exec playwright test --config playwright.background.config.ts start-suggestions-live.spec.ts`. Both regions verify real `furry`, `兽人` and `GoFurry` suggestions, Bing default and manually selected Baidu (CN) / Google (INTL) submission; no suggestion data is mocked. Screenshots cover desktop Light/Dark and mobile 375/390px. `start-backgrounds.spec.ts` separately checks the unchanged Go/CDN pipeline. Set `PLAYWRIGHT_CHANNEL=chrome`; INTL requires its own API `--config` YAML plus test-only `START_API_URL` and `WEB_REGION=INTL`. Normal tests need no private credentials. See [B2 evidence](docs/v0.1-b2.md) for the unchanged asset import.

## Containers and logs

Copy `deploy/compose/config.example.yaml` to `deploy/compose/config.yaml` and `deploy/compose/web.example.yaml` to `deploy/compose/web.yaml`. Use the same region in both files. The API listens on port 8080 inside the container. Containers use the existing `librecosta-backend` network.

```sh
task build:linux
task build:web
docker compose -f deploy/compose/compose.yaml config --quiet
docker compose -f deploy/compose/compose.yaml up --build --wait
docker compose -f deploy/compose/compose.yaml down
```

The Compose project manages GoFurry API, Web, and the optional Admin service. Host ports default to loopback **17320/17321**, overridable with `WEB_PORT` / `API_PORT`; internal ports stay 3000/8080. `API_CONFIG_FILE` optionally chooses the bind-mount source path, not application fields. YAML is mounted read-only at `/etc/gofurry/config.yaml`; there is no API Compose `environment` / `env_file`. Missing files fail instead of creating directories. Web reads its separate YAML mounted at /etc/gofurry/web.yaml. WEB_CONFIG_FILE selects the host mount path.

Images run non-root, have readiness probes and a 20-second stop window. Logs go to stdout/stderr; Docker `local` rotates at **5m × 3**, compressed. Runtime logging suppresses fast successful requests and probes; errors (including failed probes), slow requests and lifecycle events remain. API slow threshold comes from YAML; Web uses one second. Request logs allowlist route templates/status/duration/IDs, excluding credentials and bodies. Framework banner lines may remain plain text.

If Docker Hub is unreachable, the equivalent official image mirror is supported:

```sh
docker compose -f deploy/compose/compose.yaml build --build-arg NODE_IMAGE=public.ecr.aws/docker/library/node:24.22.1-bookworm-slim
```

Production Go compilation runs on the host with Go 1.27.3 and `GOTOOLCHAIN=local`; frontend compilation uses a disposable Node 24.22.1 / pnpm 12.8.1 container. The host needs Go, Task and Docker. `task build:linux` writes the static API to `bin/linux/amd64/api`; `ARCH=arm64` selects an ARM64 artifact and requires the matching Docker `--platform linux/arm64`. The API Dockerfile copies that binary and the existing migration SQL. `task build:web` clears old output, builds SSR from the lockfile in Docker with a dependency cache, then exports `apps/web/.output`. The Web runtime Dockerfile copies that output into a Node-only runtime. `task check:docker` builds both artifacts before packaging. Runtime Docker contexts allow only artifacts and migration files; the separate frontend build context allows the required source and lockfiles. Runtime YAML, secrets and data remain read-only external mounts.

The [container notes](deploy/cn/README.md) cover the shared middleware network, optional Admin and explicit database maintenance.

## Verification

```sh
task tools
task check:api
pnpm --filter @gofurry/web build
pnpm --filter @gofurry/web typecheck
pnpm --filter @gofurry/web test:e2e
task check:hmr
```

Check INTL defaults separately by setting `WEB_REGION=INTL` and running `pnpm --filter @gofurry/web exec playwright test governance.spec.ts`. Remove that setting before CN/HMR checks. Browser setup: `pnpm --filter @gofurry/web exec playwright install chromium`; an installed Chrome may be selected with `PLAYWRIGHT_CHANNEL=chrome`.

`task check` remains the native general repository entry point. HMR temporarily edits and restores the diagnostic route and its SCSS Module. Leave both files untouched while it runs. `task check:docker` and `task check:containers` are for explicitly authorized container work. The container smoke check uses example YAML, random ports and its own disposable Compose project.

See [B0 verification](docs/v0.1-b0.md), [architecture](.agents/architecture.md) and [historical V0.1-A verification](docs/v0.1-a.md). Legacy source is read-only and excluded from builds/CI. Issue #1 tracks deferred integrations; Issue #2 defers shared UI/Go libraries.
