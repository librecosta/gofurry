# Catalog and public navigation

## Identity and publication

Sites and games have internal UUIDs and immutable public IDs. Resolve a public page by ID and use the current slug for its readable URL. Correct stale slugs using the resolved entity. Exclude drafts, archived records and unreviewed ratings from public reads. For a reviewed, published NSFW game, SFW direct access returns the restricted profile without its gallery, news or related games. Discovery and gallery endpoints still enforce the active mode. Keep source identities, official addresses and localizations separate from the public ID.

Operators create and review entries through Admin. Check existing primary and alternate addresses or channel identities first. Preserve address ownership periods and effective source bindings so reassignment cannot transfer historical observations. Observations can suggest copy. Only operators approve ratings and publish drafts. Respect revisions, preview tokens and operation receipts. An edit to a live site's fields or bound image can affect the listing immediately.

The authenticated Management lists at `/internal/v1/ops/sites` and `/internal/v1/ops/games` accept a positive one-based `page` for operator navigation. They count the filtered catalog and read 30 rows ordered by public ID in the same read-only snapshot. The result includes `total`, `page_size` and the effective `page`, clamped to the last page (1 for empty results). Omit `page` for cursor searches. Never combine it with `after` or `limit`. The read-only `/catalog/owner` operation checks current website address claims and existing game distribution identities before intake. Creation still enforces ownership.

A published site can stop operating. Keep eligible profiles and historical yearbooks available while enforcing visit and discovery restrictions. Directory filters, feature eligibility, popularity and editorial order have separate roles. [Homepage picks](homepage-editorial.md) reference entities and resolve against current visibility.

The Sites overview has its own ordered list of up to 12 candidates. Show the first six discoverable picks visible in the authorized mode, six seven-day leaders and eight recent additions. Each live random batch returns up to six distinct sites, preferring alternatives to the previous six and the other 20 displayed entries. The compact `sites.overview` placement uses the existing delivery and measurement endpoints. GoFurry Start supplies the house promotion when no campaign is returned.

Game profiles combine reviewed localizations and channels with [source facts](collection.md) and [published media](game-unified-asset-library.md). Collections resolve eligible members from rules and editorial choices. Timeline and editorial order use the same visible members. For `view=timeline`, the optional `phase` query selects one of `released`, `released_unknown`, `upcoming_overdue`, `upcoming`, `upcoming_tba` or `unknown` before cursor pagination. Counts and the snapshot cover the whole visible collection. Web defaults to `released`. The API returns all phases when omitted. Preserve date precision, the UTC snapshot and stable tie breakers. Keep release claims, observed availability and first publication distinct.

## Official publications

The built-in `gofurry` publisher has no login or UID. Only the management
gateway edits announcements, standalone articles and notices. Each save
checks the revision and invalidates any pending schedule. The public snapshot
changes atomically on release. The first release reserves the slug permanently.
The account maintenance tick drains due publications in locked batches.
Versioned dispatch, operator receipts and the notification fact commit together.
The management preview and public snapshot use the same server renderer.
Version 1 accepts bounded structured text, HTTP(S) links and managed public
WebP keys. Both drafts and published snapshots protect referenced media.

Main reads `/api/v1/announcements` through its authenticated SSR catalog client.
The list contains announcements only. Direct detail uses `slug` and serves
either `/announcements/{slug}` or `/articles/{slug}` with optional `/zh`.
Missing translations redirect to an available locale. Only live languages
enter the sitemap. Private notices have no public route. Recalling a linked
notice leaves the public version intact. Withdrawing a public version removes
its link from the inbox while retaining the sent summary.

## Store prices and ordering

The Main `gf-main-store` cookie holds `auto` or a supported Steam store code. SSR and the Web relays derive the same ordered `regions` query from [markets](../apps/web/src/games/markets.ts). Chinese uses CN → HK → US and English uses US → DE → JP. Header and account settings alone set the browser default. A valid `market` on the directory or game profile (including insights) selects a single store ahead of the browser default. A pinned default also selects one store. Returning to default removes that page override. Omitted `regions` preserves the API's configured store. Only Web preferences use the cookie. Do not add it to canonical links.

Reference prices use the first qualifying observed quote from the last 48 hours. Filters, offers, discount rankings and explicitly selected stores use one market. Steam amounts use hundredths, including JPY. Currency formatting follows the store currency. Budget rankings apply adjacent (lower, upper] bands to positive sale prices, breaking ties by discount descending and Public ID. Directory price caps remain cumulative. The rolling `peak_24h` query is independent of `peak_30d`.

The Games overview switches between up to eight releases, additions, free games and offers from one discovery response. The overview keeps six heat leaders, six upcoming titles, four updates and the first four visible featured collections. Genre editing replaces only the ordered genre codes. The former resource links are no longer read or edited.

### Game rankings

`/games/rankings` and its localized route accept `view`, `q` and one-based `page`. The Web server reads `GET /api/v1/games/rankings` with those parameters, locale and ordered regions. The overview takes ten rows from the same 50-row first page. Number visible, eligible games before matching localized names. Break final ties by public ID. Player and rising charts share a ranked projection across locales, stores, searches and pages within one visibility mode, publication generation, egress region and UTC day. Only localize the requested page. Cache the unfiltered first page against the projection timestamp and locale under the same publication fence. Do not cache individual searches or later pages. Above 2,048 eligible entries or the byte budget (256 KiB less 128 bytes for the envelope), cache an overflow marker and use complete SQL pagination. The usual payload limit also applies. Other charts cache only the unfiltered first page. Include the UTC date in first-page keys and bound expiry by midnight and applicable quote expiry.

- **players** ranks the largest observed Steam sample in the last 24 hours. Average the available samples in the current UTC day and previous 29 dates using the existing hourly Harvest V2 and half-hour historical slots.
- **discount** compares valid positive markdowns in the first store only. Exclude permanent free distribution and retain 100% offers with a positive original and a zero final price.
- **released** uses the same available, day-precision dates through today as the release segment. Reference prices follow store preference order.
- **rising** uses the last 14 completed UTC days. Keep the latest sample per hour and require 12 hours covering all four six-hour intervals for a daily mean. Pair equal weekdays across weeks and require at least five pairs. Average days equally. Require prior mean ≥ 5, recent mean ≥ 10 and gain ≥ 5 before rounding. Order by relative growth and then absolute gain. Show all seven recent means, leaving missing days null. Cache through the next UTC day boundary at most.

Migration `202701030002` derives a day summary on writes and backfills existing days in one transaction. Allow for a table lock and WAL during migration. Only use the summary for complete, correctly dated single-route days with a uniform binding and unique hours. Resolve Harvest V2 bindings at read time. Re-read raw samples for partial windows or ambiguous coverage. Routine observation corrections take effect on the next chart build within the existing freshness policy. Rebuild summaries by updating `hourly_summary=NULL` on affected rows. Roll the API back before removing the derived column and functions.

Release sorting compares the window end for ascending lists and the start for descending lists. Finer precision comes first on a shared boundary, followed by Public ID. Unknown dates come last within their phase. This ordering never changes public dates or calendar evidence.

## Discovery and evidence

Both directories accept comma-separated `tags`, `tags_all` and `tags_exclude`. Match any `tags` code per taxonomy domain, require every `tags_all` code and reject any `tags_exclude` hit. All populated domains must match. Site tags form one domain. Legacy Game `genre` (genres only) and `tag` contribute to `tags`. Sort and deduplicate each set. Reject unknown codes, conflicting roles and more than 92 unique Game terms or the Site registry size. Exclusion alone is valid. Optional `rating=sfw` or `rating=nsfw` narrows server-confirmed visibility. A safe document drops rating and cursor on entry. The API rejects unauthorized NSFW filters. Advanced filters remain out of the index and combinations over two tags bypass Valkey.

Collection composition uses `rules`, `rules_all` and `rules_exclude` with the same semantics. Empty rules keep only manual pins. Exclusions alone cannot select the catalog. Migration `202612310013` preserves old cross-domain OR as `match_kind='legacy'`. List affected collections with `SELECT DISTINCT c.public_id FROM game_collections c JOIN game_collection_taxonomy_rules r ON r.collection_id=c.id WHERE r.match_kind='legacy'`. Review the grouped preview before saving conversion. Pause collection edits during upgrade, apply migrations and runtime grants, upgrade API and Web, then Admin. Rollback rejects rules the old schema cannot express.

Directories use incremental loading. The Sites and Games directories request 48 entries per batch at every viewport width. Both APIs default to 48 and accept smaller explicit sizes. Keep search and filter criteria, locale, market, visibility and applicable revisions bound to their cursors. For heat-sorted site directories, key the first batch by heat status and computation timestamp as well as the content generation. Reject mismatched cache fills, including background refreshes. Ready cursors use the computation timestamp in microseconds. Cold and stale cursors use zero and publication order. Restart a stale sequence. Never add signed cursors to the sitemap. Yearbook links point to adjacent available years, even across gaps. A missing observation is unknown. Yearbooks use stored observations, changes and coverage in GoFurry, independent of live acquisition. Use the API's `yearbook` commands to preview, reconcile, publish, hide and audit. Preserve evidence for published years. See [calendar rules](game-calendar.md) for releases and events.

Detail views and outbound clicks pass through a same-origin Web relay. Keep Origin, Fetch Metadata, proxy and signature checks, Valkey limits and deduplication. The API locks eligible public views with `FOR SHARE` before the statistics insert or update. Runtime needs column-level `UPDATE (id)` on both public views. Keep identifiers immutable and run interaction tests as Runtime.

## Main content cache

The API caches public projections in Valkey under the configured prefix and `main:v1`. Admission and content-mode authorization run first. Keys include the committed scope generation, authorized mode and a digest of parsed business inputs, including locale and ordered store preferences. Store selection determines currency. Free text, arbitrary price and date ranges, secondary cursors and private resources bypass this cache. Site observations and counters, random choices, live Showcase pins, ad delivery and interaction writes stay live.

| Projection | Fresh lifetime before jitter |
| --- | --- |
| Mixed home and game cards, prices, rankings, site discovery | 15 minutes |
| Filtered game directory | 10 minutes |
| Showcase candidates, Steam stories, site directory | 30 minutes |
| Calendar and events | 1 hour |
| Site profiles, game galleries, collection lists and official announcements | 2 hours |
| Current and historical yearbooks | 6 hours and 7 days respectively |

Freshness is shortened by up to 8%. Stale reuse lasts at most 20% of the target lifetime or ten minutes, whichever is shorter. Known event transitions and price expiry cap both windows. One background refresh can run alongside foreground misses, with four builds total per process. Requests for one key share a build. Regular API reads and background refreshes have five seconds, yearbooks ten. The Web allows eight and fifteen seconds respectively. Showcase allows six seconds directly and 1.5 seconds during initial SSR. Advertising has one second.

The Cache index targets 192 game entries, 128 site entries and 64 each for home and the two yearbook scopes. The 256 KiB value limit targets 128 MiB of indexed payloads. LFU may evict a value or its index independently. A write reclaims missing members before enforcing capacity. Unindexed values expire by TTL and the instance memory limit applies throughout. Monitor the management read at `GET /internal/v1/ops/content-cache` for cumulative hits, misses, stale reuse, build time, failures, Valkey errors and pool wait time since startup. The wire field redis_errors counts Valkey errors to preserve the management contract. Cache errors fall back to bounded reads with a short Valkey cooldown.

Editorial changes rotate PostgreSQL generations in the same transaction as publication. The API checks the generation again outside the read snapshot before returning cached content. A conflicting commit rejects the obsolete response. Old keys expire naturally. Routine Steam observations rely on TTL. Moderation changes invalidate immediately. Apply migrations and refresh runtime grants before updating the API. Admin can invalidate a fixed scope through the private management listener. The next reader rebuilds it.

For native verification use a disposable migrated loopback database ending in `_native_test` and a test Valkey on loopback. Pass the absolute fixture YAML path to `go -C services/api test ./internal/maincache -count=1 -args -main-cache-config <path>` and `go -C services/api test ./internal/management -run '^TestNativeCacheInvalidation$' -count=1 -args -native-content-cache-config <path>`.

## Public URLs and metadata

English uses unprefixed paths. Simplified Chinese uses `/zh`. Without a saved language, direct requests retain their language. An explicit Main language selection uses a private, non-cacheable temporary redirect for other-language links. Keep numeric pages and filters, dropping language-bound cursors. Missing translations follow the actual fallback language and index rules. Generate title, description, canonical URL, real alternate languages, sharing fields and JSON-LD from the same eligible SSR data. Check client navigation for stale head entries.

- Index the localized home, Start, information and legal pages, channel overviews, default directories, game calendar and collections, published game and site profiles and publicly readable yearbooks. The sitemap uses the same routes and actual published translations. The yearless channel shortcuts redirect to the current year. Rankings, calendar drawers and game announcements have no separate document URL.
- Use the same public head for signed-in and anonymous visits. Keep SFW discovery as the default. Both reviewed ratings have public detail pages. The API returns the stored `content_rating` alongside the access-dependent `restricted` flag. Share only eligible SFW covers, logos and website destinations. Use the brand preview for restricted resources even after unlocking. A site archive behind the confirmation boundary has no public head or sitemap entry. Never infer explicit page content from the preference or broad rating.
- Keep campaigns in the browser. Canonicalize equivalent sorts and views to the clean URL. Keep search, filters, cursor states, missing translations, accounts and development pages out of the index. Serve actual HTTP errors without structured data. HTML uses a single robots meta tag. API and server function responses use `X-Robots-Tag`.
- The homepage links LibreCosta to the GoFurry website. Third-party entities retain their own identities. Use [the metadata helper](../apps/web/src/catalog/metadata.ts) and [signed content mode](main-content-confirmation.md) without changing private cache boundaries.

## External visits

Use the shared ExternalLink and rich-text link handling. Keep real HTTP(S) anchors and safe new tabs. Match exact [product hosts](../apps/web/src/external-url.ts). Shares and special actions keep their own flow. Ordinary third-party visits prompt by default. Disabling prompts requires separate consent in Preferences and persists in local storage until reset. Native browser menu actions can bypass the prompt and cannot reliably be counted.

Classify each placement by editorial control and compensation. Apply the same
policy in every channel, in server-rendered HTML and after hydration.

| Destination | Required treatment |
| --- | --- |
| Paid placement, affiliate or sponsored recommendation | `sponsored nofollow noopener`, even for a catalog entry or internal destination |
| User website or other unreviewed UGC destination | Server-validated HTTP(S), `target="_blank"` and `ugc nofollow noopener noreferrer`. Keep biographies and review text plain. |
| Editorial site address, game homepage or release channel | Use `noopener` for a new tab. A verified submission incorporated into the catalog becomes editorial. |
| Internal navigation, profile byline or collection | Real navigable links. Preserve discovery and keyboard access. |
| Unverified third-party links inside imported descriptions | Keep the importer’s restrictive sanitizer and referrer policy. |

`noopener` prevents the destination from controlling the opening window.
`noreferrer` also suppresses the Referer header. Keep the document default
`no-referrer`. Explicitly set `referrerPolicy="strict-origin"` on verified public
SFW site destinations, official resources, release channels and event links.
This permits the origin alone and suppresses HTTPS-to-HTTP downgrade referrals.
Use the shared link controls so the confirmation link retains the policy and
private mode can force `no-referrer`. Never opt in personal websites, ads,
imported links, account or support pages, private shares or signed resources.
Reuse [Main constants](../apps/web/src/external-links.tsx),
[ExternalLink](../packages/browser/external-links.tsx), [promotion strips](../apps/web/src/navigation/site-promotion.tsx)
and [Showcase](../apps/web/src/games/game-showcase.tsx). Carry the same attributes
through confirmation. Count a business click once on navigation. Cancellation
and opening a prompt do not count.

### Community indexing

Only the anonymous SFW projection of a canonical open personal profile may be
indexed. Require a visible published written review or a credited accepted
contribution with a visible target. Never qualify on a rating without text,
a biography, a website, membership or a lock. Use the existing profile counts
in the [profile route](../apps/web/src/routes/%7B-%24language%7D.users.%24uid.tsx).
Emit `noindex` on empty, unavailable, closed, banned, visitor-preview, parameterized
and unresolved profiles. Keep these responses private and outside the sitemap.
Allow crawlers to read the robots meta tag. Account pages, support, messages and
private Workspace pages also stay out of the index.

Canonical URLs use the local language path and public resource identifier.
Drop tab, filters, sort, paging, preview and review focus parameters. Never use
a user's website as a canonical. Preserve catalog translations and hreflang.
For new channels verify metadata, real anchor attributes and click handling
before enabling discovery.
