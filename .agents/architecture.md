# Runtime architecture

GoFurry runs one catalog and one database. English uses the root paths and Simplified Chinese uses `/zh`. Store markets, acquisition egress and interface locale are independent. US/USD is the default market. Localized routes share public identities and editorial membership.

## Web

[TanStack routes](../apps/web/src/routes/) select the shell, server loaders and document head. Main owns the catalog, editorial pages, navigation and information pages. The development Gallery uses isolated examples.

SSR reads the public API over the configured service origin. Browser catalog reads and interactions use explicit same-origin Web relays. The edge forwards visitor location and weather to the API with the verified client address. Preserve the direct peer and forwarding contract. Only trusted proxies can supply a visitor address. The read credential and interaction key stay server-side.

The [Start client](../apps/start/) owns `/start/`, including search, shortcuts, widgets, wallpapers and its own locale. The [Workspace client](../docs/workspace.md) owns the private gallery at `/workspace/`. Vite builds them as separate React applications with independent appearance and language preferences. Web serves both documents and their assets on the same origin, outside the TanStack router and SSR. All three shells use [the same account client](../packages/account/) for foreground session reads, sign-in and guarded writes.

## API and data

The [Go API](../services/api/internal/) is a Fiber modular monolith. Keep [route groups, URL mapping and health](../services/api/routers/) separate from handlers and domain packages. Preserve Go JSON v2 and jsontext wire behavior. Use route templates, request IDs and bounded error classes in logs. Exclude credentials, bodies, cookies, query strings and raw errors.

- PostgreSQL owns identities, editorial decisions, published snapshots, facts and interaction aggregates. Use pgx, sqlc and explicit Goose migrations. Valkey holds bounded caches, admission and deduplication state. Object storage holds immutable media.
- Anonymous reads use SFW. The Web verifies [content acceptance](../docs/main-content-confirmation.md) before passing both the mode and service credential. API visibility is transaction-local. Publication, rating, operating state and editorial placement are distinct decisions.
- A separate authenticated Management listener exposes operator actions to Admin and inventory endpoints to Harvest. Admin owns accounts and sessions. GoFurry verifies service credentials and records management receipts. Keep maintenance credentials and the listener off public paths.
- [Harvest](../docs/collection.md) schedules and executes upstream work. The GoFurry consumer saves product projections with the provider checkpoint. Public reads use local published data even when acquisition is offline.

## Change boundaries

For [catalog identity and publication](../docs/catalog.md), change the owning domain and check its public and management consumers. Keep [media selection](../docs/game-unified-asset-library.md) separate from source observations. Website and game cards consume the same eligible published records as their directories. The [homepage](../docs/homepage-editorial.md) resolves curated references on read. Channel discovery, ads and Showcase have their own eligibility and ordering.

Use the [documentation index](../docs/README.md) for operational contracts. Fixtures and local import utilities are isolated from normal product operation.
