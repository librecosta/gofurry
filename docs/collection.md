# Harvest integration and Steam facts

## Ownership and recovery

The private listener exposes `GET /internal/v2/harvest/sources/steam` and `/internal/v2/harvest/sources/web`. Supply separate service credentials for inventory, product results and Admin. Active Steam sources can belong to drafts or published games. Web inventory uses eligible current address periods. Prefill can run before registration.

Harvest owns plans, quotas, execution, history checkpoints and results. GoFurry owns product membership, editorial decisions and local projections. The consumer applies each provider page and its cursor in one transaction. On failure retry from the last commit. Check provider, stage, position, last success and gaps before classifying a deferred sync. Recover expired history or changed membership with a fresh snapshot. Keep last-known-good evidence when transport, parsing or retrieval fails. Preserve observation times and provenance.

After registration the durable first collection sends `execution: initial`.
An operator refresh sends `manual`. Editorial previews use `prefill`.
Harvest separates historical event work from the other first-collection
operations. Upgrade Center before enabling the new producer. An old Center
can reject the new execution as an invalid request.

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
