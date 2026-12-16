# Catalog and public navigation

## Identity and publication

Sites and games have internal UUIDs and immutable public IDs. Resolve a public page by ID and use the current slug for its readable URL. Correct stale slugs using the resolved entity. Exclude drafts, archived records and unreviewed ratings from public reads. For a reviewed, published NSFW game, SFW direct access returns the restricted profile without its gallery, news or related games. Discovery and gallery endpoints still enforce the active mode. Keep source identities, official addresses and localizations separate from the public ID.

Operators create and review entries through Admin. Check existing primary and alternate addresses or channel identities first. Preserve address ownership periods and effective source bindings so reassignment cannot transfer historical observations. Observations can suggest copy. Only operators approve ratings and publish drafts. Respect revisions, preview tokens and operation receipts. An edit to a live site's fields or bound image can affect the listing immediately.

A published site can stop operating. Keep eligible profiles and historical yearbooks available while enforcing visit and discovery restrictions. Directory filters, feature eligibility, popularity and editorial order have separate roles. [Homepage picks](homepage-editorial.md) reference entities and resolve against current visibility.

Game profiles combine reviewed localizations and channels with [source facts](collection.md) and [published media](game-unified-asset-library.md). Collections resolve eligible members from rules and editorial choices. Timeline and editorial order use the same visible members. Preserve date precision, the UTC snapshot and stable tie breakers. Keep release claims, observed availability and first publication distinct.

## Discovery and evidence

Directories use incremental loading. Keep search and filter criteria, locale, market, visibility and applicable revisions bound to their cursors. Restart a stale sequence. Never add signed cursors to the sitemap. Yearbook links point to adjacent available years, even across gaps. A missing observation is unknown. Yearbooks use stored observations, changes and coverage in GoFurry, independent of live acquisition. Use the API's `yearbook` commands to preview, reconcile, publish, hide and audit. Preserve evidence for published years. See [calendar rules](game-calendar.md) for releases and events.

Detail views and outbound clicks pass through a same-origin Web relay. Keep Origin, Fetch Metadata, proxy and signature checks, Redis limits and deduplication. The API locks eligible public views with `FOR SHARE` before the statistics insert or update. Runtime needs column-level `UPDATE (id)` on both public views. Keep identifiers immutable and run interaction tests as Runtime.

## Public URLs and metadata

English uses unprefixed paths. Simplified Chinese uses `/zh`. Direct requests retain their language. Missing translations follow the actual fallback language and index rules. Generate title, description, canonical URL, real alternate languages, sharing fields and JSON-LD from the same eligible SSR data. Check client navigation for stale head entries.

- Public indexing and the sitemap include safe detail pages for both reviewed ratings. Discovery remains SFW by default. The homepage graph links LibreCosta to the GoFurry website. Third-party games and sites keep their own identities. Use a shareable cover or the [brand image](../apps/web/public/brand/gofurry-og.png).
- Keep Start, filtered and search states, legal pages under review and private responses out of the index. Announcements resolve within their parent game. Calendar drawers do not create separate indexed pages.
- Preserve accepted campaign parameters in the browser, outside business filters and canonical URLs. Continue rejecting invalid business arguments. Follow [signed content mode](main-content-confirmation.md) for private responses.

## External visits

Use the shared ExternalLink and rich-text link handling. Keep real HTTP(S) anchors and safe new tabs. Match exact [product hosts](../apps/web/src/external-url.ts). Shares and special actions keep their own flow. Ordinary third-party visits prompt by default. Disabling prompts requires separate consent in Preferences and persists in local storage until reset. Native browser menu actions can bypass the prompt and cannot reliably be counted.

Record an applicable business click once on navigation. Cancellation and opening a prompt do not count. Use `noopener` for new tabs, `nofollow` for unverified collected links and `sponsored nofollow` for paid placements. Keep ordinary editorial links and the private referrer policy intact.
