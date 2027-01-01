# Homepage editorial

The GoFurry database stores one homepage arrangement. English and Chinese share its revision and order. The arrangement stores Site and Game Public IDs. It resolves the current entity and label data when read. Sites and Games channel features have separate settings.

## Management

Use the authenticated private Management listener at `/internal/v1/ops/homepage/editorial` with the standard Bearer, actor and request headers.

- `GET` returns `revision` and the two ordered lists. Featured entities include `public_id`, `slug`, `localizations`, publication `status` and `content_rating`. Sites also include `operating_status`.
- `PUT` replaces both lists and takes effect at commit. Owners and Operators may save. Successful saves write a `homepage.editorial` receipt with target `homepage` and return the new revision. A stale revision returns 409. Invalid references, duplicate entries and missing lists return 400. An empty array clears that list.

```json
{
  "revision": 1,
  "featured_sites": [],
  "featured_games": []
}
```

The saved lists hold up to 48 sites and 32 games across all ratings. GoFurry checks both lists against the locked revision. A list still over capacity may only retain, reorder or remove existing IDs. No automatic trim or migration changes saved selections.

The editor resolves unsaved selections via `GET /internal/v1/ops/homepage/editorial/preview?kind=games&ids=…`. Send comma-separated Public IDs in batches of 20 for `sites` and `games`. Each response contains eligible IDs under `sfw` and `nsfw`. Combine each mode’s batches in order before taking the first 24 sites or 16 games. The separate `channel-sites` preview takes up to eight candidates and shows four.

## Public reads

`GET /api/v1/homepage/editorial?locale=en` returns `recent`, `featured_sites`, `trending`, `random` and `games`. The public read resolves eligibility before ordering picks. Language, market preferences, UTC day and server-authorized mode partition the 15-minute Home cache. Publication and editorial changes invalidate it. Daily Discovery draws outside the cache.

Recently Added combines discoverable sites and public games by first publication, newest first. Ties put sites first, then use the Public ID. Return up to eight localized names and route identities. Home shows the first six, or five on phones, below the submission and Workspace shortcuts and Daily Discovery. Home has no ad delivery.

The public queries join saved picks to the visible catalog and order by saved position before limiting results to 24 discoverable sites and 16 games. The same limits apply at every width. Featured sites display the logo and name in row order. Featured games follow the tallest discovery column. Both seven-day rankings show up to five entries. Game grids select featured picks, four recent releases, eight offers and four free games in that order. Each later query excludes earlier selections before applying its limit. Upcoming games, news and genre shortcuts remain independent.

Featured Games use the Games channel's horizontal `GameCard`. Each card includes published localizations, the available cover, `genres`, `editorial_tags`, `systems` and distribution `platforms`. Only labels matching the published genres appear. The same market preferences and price eligibility rules supply `price_summary` when available. Free games use the channel's free distribution indicator.

Shared Game cards use the published classification and localized labels. The primary and secondary genres keep their order and palette. Taxonomy terms describe a game independently of publication status and content rating.
