# Homepage editorial

The GoFurry database stores one homepage arrangement. English and Chinese share its revision and order. The arrangement stores Site and Game Public IDs, Site category codes and stable Game editorial tag codes. It resolves the current entity and label data when read. Sites and Games channel features have separate settings.

## Management

Use the authenticated private Management listener at `/internal/v1/ops/homepage/editorial` with the standard Bearer, actor and request headers.

- `GET` returns `revision` and the four ordered lists. Featured entities include `public_id`, `slug`, `localizations`, publication `status` and `content_rating`. Sites also include `operating_status`. Site interests include `code`, `en` and `zh`. Game interests include `code`, `category`, `localizations` and a `public` flag for the taxonomy term.
- `PUT` replaces all four lists and takes effect at commit. Owners and Operators may save. Successful saves write a `homepage.editorial` receipt with target `homepage` and return the new revision. A stale revision returns 409. Invalid references, duplicate entries, missing lists and oversized featured lists return 400. An archived Game interest may be kept or removed after archival. Adding an archived interest is invalid.

```json
{
  "revision": 1,
  "featured_sites": [],
  "featured_games": [],
  "site_interests": ["community", "gallery"],
  "game_interests": []
}
```

Supply at most six Public IDs per featured list. Send an empty array to clear a list. Choose Site categories from the existing Site taxonomy and Game interests from the existing editorial tag definitions. The save response has the form `{"target":"homepage","revision":2}`.

## Public reads

`GET /api/v1/homepage/editorial?locale=en` returns `featured_sites`, `featured_games`, `explore_sites` and `explore_games`. Supported locales are `en` and `zh`, with English when omitted. Featured Sites use the public navigation card. Featured Games use the shared public Game card summary with the published cover, localizations and editorial tags. Explore entries have `code` and localized `name`. All four arrays follow the saved order and omit currently ineligible entries. Site and Game visibility follows the publication and content-mode policy. Restoring visibility makes a retained selection eligible again.

Shared Game cards expose `editorial_tags` as an array of up to three `{code,name}` entries. The primary tag comes first, the secondary tag follows, and a server-side random selection of ordinary tags fills available positions. Active definitions use the requested locale, then an available localization, then the code. A game with zero eligible tags returns an empty array. Steam genres remain available as storefront facts and directory filters.

`GET /api/v1/games/directory?tag=<code>` filters by a single active editorial tag across all assignment roles. The Web route accepts the same `tag` parameter. The filter combines with existing criteria and is part of the opaque cursor. Valid codes with zero eligible games return an empty page.

The Web homepage reads this API alongside Sites and Games Discovery. Featured content and Explore More use the returned order and localized labels. Explore More links to Site categories with `category` and Game Taxonomy terms with `tag`. Each empty section collapses.
