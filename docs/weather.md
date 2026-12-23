# Start location and weather

Start uses a local DB-IP lookup and a local GeoNames city index. QWeather supplies optional current conditions. Use the [API configuration example](../config.example.yaml) and keep private resources outside the checkout. Paths resolve relative to the API YAML.

| Resource | Maintenance |
| --- | --- |
| [DB-IP City Lite](https://db-ip.com/db/download/ip-to-city-lite) | Review monthly. Verify type, build time, integrity and sample lookups. Prefer `data/geoip/dbip-city-lite.mmdb`. Preserve source attribution and the CC BY 4.0 license. |
| [GeoNames](https://www.geonames.org/) | Review quarterly. Use [init-geonames.py](../scripts/init-geonames.py) via `task cities:init` or its explicit directory, refresh and proxy options. Validate source, generation time, loader limits and real searches in `data/cities/cities.json`. Preserve GeoNames attribution and license. |
| QWeather | Configure the assigned API host and identifiers with a readable PKCS#8 Ed25519 private key only when enabled. Keep the key server-side. Preserve provider attribution and the [icon license](../apps/start/public/weather/README.md). |

The [legal notice](../apps/web/src/information/legal-copy.tsx) lists the data providers and licenses. Start validates attribution metadata but does not display it in weather or city panels. Keep these panels free of source notices per [repository policy](../.agents/forbidden.md). Before enabling this build on the server, verify written permission for centralized attribution. [QWeather's public requirements](https://dev.qweather.com/en/docs/terms/attribution/) include a visible link on the weather page and applicable additional attribution. [DB-IP Lite](https://db-ip.com/db/download/ip-to-city-lite) asks for a link on pages using its results. A legal page alone does not establish permission for this placement.

## Request boundary

The edge supplies a single verified visitor IP to the direct API routes. The API trusts forwarded addresses only from configured peers. Never accept a caller-supplied lookup IP. The browser can select a validated catalog city. Do not persist coordinates or full provider responses. Preserve the provider's bounded cache, shared in-flight requests and quotas. Omit unavailable readings.

## Replacement

Stage and validate on the same filesystem. Keep the previous version and replace atomically. Never overwrite a mapped MMDB in place. Coordinate with application updates and backups. Reload the resources by restarting only the API, verify location and city lookup, and restore the previous files if validation fails. Preserve private permissions and the configured paths.

The optional `TestLocalDBIPCity` uses the November 2026 fixture and known answers specific to that edition. Run `go -C services/api test ./internal/geoip ./internal/cities ./internal/weather` for native coverage.
