# Game media

| Layer | Owner and lifetime |
| --- | --- |
| Source evidence | `game_assets` identifies a candidate by binding, capability, source role and identity, locale and market. `game_asset_variants` holds the available resources. A movie with several streams is one asset. |
| Library | `game_asset_library` includes retained Steam assets, manual images and video links. Equivalent source identities and resources reuse retained records. Automatic retention copies metadata and URLs without downloading files or uploading them to R2. |
| Presentation | `game_asset_presentations` and its items assign assets to localized slots. Publishing copies reviewed draft choices into a separate snapshot. |

A complete result can replace candidates in its scope. Partial, truncated and failed observations preserve usable resources. Automatic cleanup requires loss of the current source and absence of draft and published references. Preserve manual choices. Removing membership does not invalidate an existing presentation reference.

## Default composition

The first complete usable results can seed an unpublished draft with landscape and portrait covers, a store background, trailers with playable sources and a poster, then distinct screenshots. Preserve source order within each media type and market preference. Prefer CN and Simplified Chinese for Chinese, US and English for English. Fall back across markets when necessary. Keep store backgrounds, Library Hero artwork and Showcase assets distinct.

As markets arrive, update only automatically managed compositions. A manual edit takes ownership for that locale, even when the editor empties the gallery. A shared manual composition also prevents automatic localization. Existing presentations survive the library migration.

## Management contract

Use `/internal/v1/ops/games/{public_id}` with authenticated Management requests, current revision and operation receipts. Pages contain up to 32 records. Membership patches accept up to 64 items. Save presentation changes atomically within the 320 KiB request limit.

| Endpoint | Behavior |
| --- | --- |
| `GET /assets` and `GET /assets/{asset}` | Inspect current evidence, variant identity, platform, kind, category, locale and source role. |
| `GET /asset-library` | Page through retained and manual media with the same filters. |
| `POST /asset-library` | Add an uploaded image or external video link. |
| `PATCH /asset-library` | Add candidate IDs or remove retained IDs at the supplied revision. |
| `GET /asset-presentation` | Read shared or localized assignments by state and role. Gallery positions are sparse. |
| `PATCH /asset-presentation` | Submit revision, locale and slot/position changes using `set` and `remove`. Assign retained asset IDs and optional variant keys. |

Cards and profiles consume published choices. Preserve the public media allowlist and playback cleanup. Keep preview codec support separate from editorial eligibility.
