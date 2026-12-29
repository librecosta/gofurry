# Harvest integration and Steam facts

## Ownership and recovery

The private listener exposes `GET /internal/v2/harvest/sources/steam` and `/internal/v2/harvest/sources/web`. Supply separate service credentials for inventory, product results and Admin. Active Steam sources can belong to drafts or published games. Web inventory uses eligible current address periods. Prefill can run before registration.

Harvest owns plans, quotas, execution, history checkpoints and results. GoFurry owns product membership, editorial decisions and local projections. The consumer applies each provider page and its cursor in one transaction. On failure retry from the last commit. Check provider, stage, position, last success and gaps before classifying a deferred sync. Recover expired history or changed membership with a fresh snapshot. Keep last-known-good evidence when transport, parsing or retrieval fails. Preserve observation times and provenance.

### Snapshot recovery

Preserve the last committed cursor across membership changes. Send it as
`resume` on every snapshot page. Publish the authoritative current set and
store the reissued delta cursor together. Consume retained deltas through
`history_target` and beyond using the same page transaction. Authorize each
read against current membership and attribute facts to the applicable
binding period. Only an initial bootstrap starts at the snapshot head
without a previous cursor. An incompatible registration or position requires
an explicit gap and a new baseline. Record a lost prefix when retention
overtakes progress. Never recreate an expired sample from current state.

For Steam membership growth, request `additions=1` with the committed
baseline. Merge only when Center returns the matching `additions_since`.
Preserve unlisted rows for that merge and replay retained deltas as usual.
Removals, expired history and new registrations still use full snapshots.

Each new Steam binding receives a full snapshot projection once. Later
snapshots use the accepted row identity to skip unchanged observations.
Keep binding lookups local to the current source and transaction. A changed
observation time, position or completeness can matter even for identical
content. Delta history still accepts eligible older observations.

For recovery, deploy a Center supporting `resume` first. Finish any old
snapshot and stop the old consumer before applying the coverage migration.
A consumer with an outstanding resume cursor rejects a snapshot that omits
the reissued boundary. Keep the database and consumer version together
until catch-up finishes.

## Steam editorial links

The prefill response and game editor use `suggested_information.official_links`.
Read only the matching Steam app page's website and social links from
`store_links`. Exclude AppDetails contacts, description anchors, Steam
navigation, manuals and privacy notices. Related links preserve valid URL fragments. Source identities and collection targets reject them. A failed page yields no new
evidence. Active bindings read stored suggestions without another request.
The editor owns adoption and revision-checked writes.
Preserve the original rich text in its existing source projection. Editorial
translations belong in localizations and never become Steam observations.

## First delivery

Draft saves persist an intent in the editorial transaction. The dispatcher
gathers adjacent saves for two seconds after a wake and drains due rows
without waiting for a full batch. Each `initial` POST contains one provider
and up to 20 distinct keys. Keep a game's sources together. Steam uses the
normal plan conditions with historical events. Web requests fresh evidence
after the address claim. An operator refresh sends `manual`. Editorial
previews use `prefill`.

Install the matching Center before GoFurry. The dispatcher sends the
activation time in Unix microseconds as the version for each binding or
Web origin. A retry may regroup sources. Center returns the original
request UUID for each accepted key, including work still in progress.
Each local intent requires coverage of all its current keys and its own
claim fence. A rejected batch can isolate an invalid owner. Timeouts,
rate limits and temporary failures use the existing backoff. Check
per-source results before requesting a manual refresh.

Steam admission wakes the result consumer. While Center reports active
product work, follow Steam deltas at most three seconds apart when idle.
The game editor requests `source-status?progress=1`. An item stays in
`syncing` until both the membership and result positions have committed.
Single-game retries can include `source_key` from the game's active sources.

## Current and historical facts

Migration `202612170001` separates initial Steam display values from daily
facts. Complete English/US rich details from the current result stream can
seed a first binding within six hours of observation. The projection keeps
the original observation ID, time and egress. A reopened binding cannot
inherit that seed. A genuine daily value wins independently for each fact,
and structured StoreBrowse languages take precedence.

Initial values never enter availability, price history, change derivation
or Players sampling. No scheduled plan or automatic force refresh is needed
to turn an accepted preview into a display value. Draft and published
editorial fields remain independent.

## Steam

Enter a positive uint32 AppID in Admin. Steam URLs derive from that identity. Other channels keep their addresses. Review bilingual suggestions, platforms and categories before saving. Repeated acquisition cannot take ownership of manual edits.

| Evidence | Projection |
| --- | --- |
| Details | AppDetails supplies localized descriptions, compatibility, release facts, screenshots, trailers and CN/CNY and US/USD prices. |
| Artwork and languages | One StoreBrowse call supplies independent sections. Complete structured support wins over AppDetails. Preserve unknown values, additional languages and actual interface, subtitles and full audio flags. A complete newer result can withdraw support. Partial or late evidence cannot erase a complete table. |
| Regional quotes | One `steam.price` plan selects HK/HKD, TW/TWD, JP/JPY, DE/EUR, BR/BRL, TR/USD, RU/RUB and AR/USD. Each selected market uses a filtered AppDetails request through INTL. US, TR and AR remain separate stores. An empty response never renews a quote. Public prices expire after 48 hours. Admin can show a stale quote as such. |
| Events | Store Events is authoritative. New Steam sources request history. Use explicit backfill for existing games. Ordinary refresh starts with four events and follows a gap to the confirmed head for a covered source. |
| Players | Preserve the hourly observation and its actual sample time. Zero and missing evidence are distinct. |

Group localized articles by the proper Steam identity. Use the actual returned language. An old zero Event GID keeps its separate announcement identity and Community URL. Never derive one GID from another. Steam News can supplement a unique official author matching app, exact title and publication second. Preserve reliable attribution and operator visibility. Neither attribution nor interaction changes create new body versions. Compare Harvest language coverage with local group counts and dates after consumption.

Keep [media](game-unified-asset-library.md) and manual language fields independent of source tables. A game's editorial languages can cover other channels. Periodic refresh does not publish changes to a draft.

## Websites

Use the current origin homepage for metadata and icon hints. The editor can suggest untouched fields in a reliably identified language. Keep uncertain copy and path-specific addresses for review. Admin captures a browser tab only on operator request. Review the frame, crop to the existing cover ratio and apply through the same WebP upload and R2 binding flow as manual media. Harvest does not run a screenshot service.

HTTP, DNS and TLS keep observed geography. Complete sections update current observations, coverage and changes independently. A partial HTML prefix can be useful evidence without replacing the complete projection. RDAP follows registered domains and matches each subscribed hostname. Raw Web evidence has a bounded 30-day retention period. Yearbooks and published evidence references have their own lifetime.

## Maintenance

Inspect the effective binding and scope before replaying facts. Treat changes in market, language or egress as scoped evidence. Use the existing scoped Steam change preview before any authorized recomputation. Do not reset provider cursors to refresh one entry.

The [Harvest contract](https://github.com/librecosta/harvest/blob/develop/docs/harvest-v2-on-demand.md) covers requests and continuation. The SDK is pinned in [go.mod](../services/api/go.mod).
