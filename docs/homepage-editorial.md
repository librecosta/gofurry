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

Supply at most 12 Public IDs per homepage featured list. Each list shows up to six entries. The separate Sites channel takes up to eight candidates and shows four. Resolve the full ordered list through public visibility and discoverability before taking the first eligible entries. Leave short lists short. Fixed collection slots, genre navigation and external resources keep their own limits.

`GET /internal/v1/ops/homepage/editorial/preview?kind=games&ids=…` accepts `sites`, `games` or `channel-sites` and ordered, comma-separated Public IDs. It returns only `sfw` and `nsfw` ID arrays from the same snapshot using the public read queries. It never changes a revision or an operator's preferences.

Send an empty array to clear a list. Choose Site categories from the existing Site taxonomy and Game interests from the existing editorial tag definitions. The save response has the form `{"target":"homepage","revision":2}`.

## Public reads

`GET /api/v1/homepage/editorial?locale=en` returns `featured_sites`, `featured_games`, `explore_sites` and `explore_games`. Supported locales are `en` and `zh`, with English when omitted. Featured Sites use the public navigation card. Explore entries have `code` and localized `name`. All four arrays follow the saved order and omit currently ineligible entries. Site and Game visibility follows the publication and content-mode policy. Restoring visibility makes a retained selection eligible again.

Featured Games use the Games channel's horizontal `GameCard`. Each card includes published localizations, the available cover, `genres`, `editorial_tags`, `systems` and distribution `platforms`. Only labels matching the published genres appear. The same market preferences and price eligibility rules supply `price_summary` when available. Free games use the channel's free distribution indicator.

Shared Game cards use the published classification and localized labels. The primary and secondary genres keep their order and palette. Taxonomy terms describe a game independently of publication status and content rating.

`GET /api/v1/games/directory?tag=<code>` filters by a single active editorial tag across all assignment roles. The Web route accepts the same `tag` parameter. The filter combines with existing criteria and is part of the opaque cursor. Valid codes with zero eligible games return an empty page.

The Web homepage reads this API alongside Sites and Games Discovery. Featured content and Explore More use the returned order and localized labels. Explore More links to Site categories with `category` and Game Taxonomy terms with `tag`. Each empty section collapses.
