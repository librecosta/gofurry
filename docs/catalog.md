# Catalog and public navigation

## Identity and publication

Sites and games have internal UUIDs and immutable public IDs. Resolve a public page by ID and use the current slug for its readable URL. Correct stale slugs using the resolved entity. Exclude drafts, archived records and unreviewed ratings from public reads. For a reviewed, published NSFW game, SFW direct access returns the restricted profile without its gallery, news or related games. Discovery and gallery endpoints still enforce the active mode. Keep source identities, official addresses and localizations separate from the public ID.

Operators create and review entries through Admin. Check existing primary and alternate addresses or channel identities first. Preserve address ownership periods and effective source bindings so reassignment cannot transfer historical observations. Observations can suggest copy. Only operators approve ratings and publish drafts. Respect revisions, preview tokens and operation receipts. An edit to a live site's fields or bound image can affect the listing immediately.

A published site can stop operating. Keep eligible profiles and historical yearbooks available while enforcing visit and discovery restrictions. Directory filters, feature eligibility, popularity and editorial order have separate roles. [Homepage picks](homepage-editorial.md) reference entities and resolve against current visibility.

Game profiles combine reviewed localizations and channels with [source facts](collection.md) and [published media](game-unified-asset-library.md). Collections resolve eligible members from rules and editorial choices. Timeline and editorial order use the same visible members. Preserve date precision, the UTC snapshot and stable tie breakers. Keep release claims, observed availability and first publication distinct.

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

The Main `gf-main-store` cookie holds `auto` or a supported Steam store code. SSR and the Web relays derive the same ordered `regions` query from [markets](../apps/web/src/games/markets.ts). Chinese uses CN → HK → US and English uses US → DE → JP. A pinned store or a directory `market` selects only that store. A page selection takes precedence. Omitted `regions` preserves the API's configured store. Only Web preferences use the cookie. Do not add it to canonical links.

Reference prices use the first qualifying observed quote from the last 48 hours. Filters, offers, rankings and explicitly selected stores use one market. Steam amounts use hundredths, including JPY. Currency formatting follows the store currency. Budget rankings apply adjacent (lower, upper] bands to positive sale prices, breaking ties by discount descending and Public ID. Directory price caps remain cumulative. Both ranking columns show up to four cursor pages of 15 results. The rolling `peak_24h` query is independent of `peak_30d`.

Release sorting compares the window end for ascending lists and the start for descending lists. Finer precision comes first on a shared boundary, followed by Public ID. Unknown dates come last within their phase. This ordering never changes public dates or calendar evidence.

## Discovery and evidence

Directories use incremental loading. Keep search and filter criteria, locale, market, visibility and applicable revisions bound to their cursors. Restart a stale sequence. Never add signed cursors to the sitemap. Yearbook links point to adjacent available years, even across gaps. A missing observation is unknown. Yearbooks use stored observations, changes and coverage in GoFurry, independent of live acquisition. Use the API's `yearbook` commands to preview, reconcile, publish, hide and audit. Preserve evidence for published years. See [calendar rules](game-calendar.md) for releases and events.

Detail views and outbound clicks pass through a same-origin Web relay. Keep Origin, Fetch Metadata, proxy and signature checks, Redis limits and deduplication. The API locks eligible public views with `FOR SHARE` before the statistics insert or update. Runtime needs column-level `UPDATE (id)` on both public views. Keep identifiers immutable and run interaction tests as Runtime.

## Public URLs and metadata

English uses unprefixed paths. Simplified Chinese uses `/zh`. Direct requests retain their language. Missing translations follow the actual fallback language and index rules. Generate title, description, canonical URL, real alternate languages, sharing fields and JSON-LD from the same eligible SSR data. Check client navigation for stale head entries.

- Index the localized home, Start, information and legal pages, channel overviews, default directories, game calendar and collections, published profiles and publicly readable yearbooks. The sitemap uses the same routes and actual published translations. The yearless channel shortcuts redirect to the current year. Rankings, calendar drawers and game announcements have no separate document URL.
- Use the same public head for signed-in and anonymous visits. Keep SFW discovery as the default. Both reviewed ratings have public detail pages. The API returns the stored `content_rating` alongside the access-dependent `restricted` flag. Share only eligible SFW covers, logos and website destinations. Use the brand preview for restricted resources even after unlocking. A site archive behind the confirmation boundary has no public head or sitemap entry. Never infer explicit page content from the preference or broad rating.
- Keep campaigns in the browser. Canonicalize equivalent sorts and views to the clean URL. Keep search, filters, cursor states, missing translations, accounts and development pages out of the index. Serve actual HTTP errors without structured data. HTML uses a single robots meta tag. API and server function responses use `X-Robots-Tag`.
- The homepage links LibreCosta to the GoFurry website. Third-party entities retain their own identities. Use [the metadata helper](../apps/web/src/catalog/metadata.ts) and [signed content mode](main-content-confirmation.md) without changing private cache boundaries.

## External visits

Use the shared ExternalLink and rich-text link handling. Keep real HTTP(S) anchors and safe new tabs. Match exact [product hosts](../apps/web/src/external-url.ts). Shares and special actions keep their own flow. Ordinary third-party visits prompt by default. Disabling prompts requires separate consent in Preferences and persists in local storage until reset. Native browser menu actions can bypass the prompt and cannot reliably be counted.

Record an applicable business click once on navigation. Cancellation and opening a prompt do not count. Use `noopener` for new tabs, `nofollow` for unverified collected links and `sponsored nofollow` for paid placements. Keep ordinary editorial links and the private referrer policy intact.
