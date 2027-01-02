# Product accounts

## Build and run

The API uses the private `github.com/librecosta/identity-go@v0.1.2` module. Configure Git read access through your credential manager. Task includes the module in `GOPRIVATE`. For direct Go commands or an existing environment override, append the module to the existing `GOPRIVATE` list and to any explicit `GONOPROXY` and `GONOSUMDB` lists. Do this before any dependency resolution. Use `GOWORK=off` for an independent build. CI needs the GoFurry Actions secret `LIBRECOSTA_DEPENDENCIES_READ` with read-only Contents access to the SDK repository. Only the module download step receives it. Package the host-built API without Git credentials.

Keep catalog-only configurations valid by omitting `identity`. To enable product accounts, configure PostgreSQL and Valkey and follow [the example](../config.example.yaml). Register a dedicated **managed** application, approve **persistent** sessions and enable both `<origin>/api/v1/auth/callback` and `<origin>/api/v1/auth/callback?purpose=reauthenticate`. Use `<origin>/account` for account management. Never share a managed application between independent databases or test consumers. Set the issuer, origin, UUID, application credential and a separate stable 32-byte vault key. Protect the key and include it in recovery plans. Losing it makes existing Vaults unreadable. Never log callback queries, cookies, request bodies or credentials at any hop.

Match Web `public_origin` and navigation `interaction_origin` to the API's product origin. Use HTTPS, preserve Host, overwrite forwarded protocol and trust only the terminating proxy. For local HTTP only, set `identity.loopback_http: true` with literal loopback IPs on separate hosts, explicit non-default ports and a loopback API listener. Vite uses the configured IPv4 loopback host and its existing port. Follow the [migration playbook](../.agents/playbook.md) and apply [runtime grants](../deploy/database/grants.sql). Run `task dev`. Stop with `task stop`.

For isolated tests point `-account-config` at a private YAML with a migrated disposable loopback database named `gofurry_account_test` and a disposable loopback Valkey. Run from `services/api` with an absolute fixture path.

```sh
go test -race -count=1 -tags=integration ./internal/account -args -account-config "$FIXTURE"
```

`GET /livez` reports process liveness. `GET /readyz` requires an initialized listener and checks configured PostgreSQL catalog access. With accounts enabled it also checks required schema and runtime privileges for accounts, storage, sharing and maintenance. A failed or timed-out check returns 503. Probes share a one-second result and a single 400 ms database budget. Draining immediately disables readiness. The check makes no external requests to Identity, object storage, mail or notification providers. State failures deny protected operations. Cache misses can fall back to bounded origin reads. Check individual capabilities separately.

## Production Identity transport

Pin `identity.issuer` to `https://accounts.librecosta.com`. Token verification, browser authorization and the Identity account page always use this issuer. Register `https://gofurry.com/api/v1/auth/callback`, `https://gofurry.com/api/v1/auth/callback?purpose=reauthenticate` and `https://gofurry.com/account` for the US site.

Omit `identity.api_base_url` or leave it empty to send server requests to the issuer. The optional override covers keys, code exchange, validation, refresh, revocation and account lifecycle calls. It still requires the registered application credentials.

For the [same-host deployment](../deploy/compose/config.example.yaml), set `identity.api_base_url` to `http://identity-api:8080` only after verifying that both APIs share the isolated `librecosta-backend` network, the alias resolves to Identity and its `http.service_network` admits the GoFurry API. Keep Web off this network. Use verified HTTPS across hosts.

## Browser contract

Use same-origin requests. Keep these responses out of shared caches, HTML loaders, analytics, prefetch and service workers. Check `GET /api/v1/me` on actual foreground demand. Background tabs, timers and weather refreshes must never keep sessions alive.

- Navigate to `GET /api/v1/auth/login?return_to=...` with one encoded local path including any query and fragment. The backend owns the callback. A validated cancellation returns without replacing the session. A failed callback redirects to `/?login_error=...`. Start a new attempt after failure.
- A guest gets `{"authenticated":false}`. A signed-in response includes `authenticated`, numeric `uid`, nullable `display_name`, nullable [`avatar`](avatars.md), [`membership`](#membership), `created_at`, `can_change_display_name`, nullable `next_display_name_change_at`, `identity_account_url` (the `/account` page at the configured issuer) and `session_tag`. Localize a null name as “User {uid}” or “用户 {uid}”. Never use these values as account credentials.
- Writes require the exact Origin and the latest `X-GoFurry-Session` precondition from `session_tag`. The same header on a failed authority read permits logout during an outage. Send JSON for edits and closure. Discard stale forms on a session change.
- `PATCH /api/v1/me/display-name` takes `{"display_name":"…"}` and returns the updated profile. Names are trimmed, NFC-normalized, 1–24 grapheme clusters, at most 1024 UTF-8 bytes, with no line breaks or controls. Names may repeat. First assignment starts a 720-hour cooldown. An identical normalized value is a no-op. Clearing is unsupported.
- `POST /api/v1/auth/logout` returns 204 after local sign-out. Only that grant is revoked. An unavailable issuer leaves a blocked row for bounded retries.
- `POST /api/v1/me/closure` takes `{"action":"request","confirm":true}` or `{"action":"cancel","confirm":true}` after explicit confirmation and recent Identity authentication. GoFurry checks the authoritative decision against the grant's original `authenticated_at`, strictly under 30 minutes. The SDK's five-minute `Recent` mode remains available for stricter policies. Request ends local sessions. During the product's 30-day grace period a fresh login grants only recovery access. The self response includes `authenticated:false`, `closure_at` and `session_tag`. Cancellation restores access before the deadline. After it, local disposition precedes retryable `CloseAccount` for the exact generation.
- On `401 session_inactive` discard the old profile and offer a new sign-in. If refresh recovery has ended, the API blocks that Vault generation and queues the grant for revocation by the logout worker.
- On `401 reauthentication_required` during closure or cancellation start `GET /api/v1/auth/login?reauthenticate=1&return_to=...` with an encoded local path. Identity verifies the password on its own origin. The callback must match the original product session and account. Read `/me` again and require a new explicit confirmation. Never replay a closure request automatically.
- Use the stable `error.message` code. A 401 may require sign-in or recent authentication. A 403 can indicate a blocked account or invalid origin. A 409 distinguishes `display_name_cooldown`, `session_changed` and `refresh_pending`. Re-read before retrying. A 503 denies access temporarily. Preserve the local session.

Main reads the profile after hydration. Start and [Workspace](workspace.md) use the same account client on mount. The localized `/account` shell (overview, `profile`, `reviews`, `contributions`, `tickets`, `preferences` and `security`) is private and excluded from indexing. No user data is included in server-rendered HTML. Foreground tabs recheck after an account change or a return to the page. The `gf-account` channel only signals invalidation. Start keeps its search draft in the current tab across sign-in and consumes it on return. The UI Gallery uses isolated examples.

Main follows the link language until the visitor explicitly selects a language. The browser remembers this choice in the host-only `gf-main-locale` cookie for one year. The header and account settings share browser defaults for appearance (system unless explicitly set), [Steam market](catalog.md) and optional external-link warnings. These survive sign-out and account switches. Start and Workspace keep separate device preferences. Workspace scopes the local upload default to the [current UID](workspace.md).

Community visibility, default submission credit, like messages, subscriptions and source preferences belong to the GoFurry account. Changing a default leaves individual credits and read receipts intact. Tabs send invalidation hints and fetch authorized data again. A failed account check hides the unverified snapshot until retry. See [content mode recovery](main-content-confirmation.md#credential-lifecycle).

[Workspace folders](workspace.md#gallery-and-folders) and [gallery uploads](gallery-storage.md) use the same session and lifecycle checks. They require an active product account outside the closure grace period.

## Private notifications

Main, Start and Workspace use the product session for `GET /api/v1/me/notifications`.
The summary returns an unread flag and the last committed publication number.
The account menu refreshes `view=summary` on open and links to `/messages` or
`/zh/messages`. Legacy `/notifications` paths redirect, including event IDs.
After hydration, the private community relay reads `action=messages` with the
verified content mode. An empty source returns source summaries. A source
returns up to 20 messages around a visible event or the first unread assistant
message. Older and newer pages use the exact publication timestamp and number.
Announcements and system messages open newest first. `message_index` applies
`inbox_visible` and classifies deliveries using topic, ticket kind and event
metadata. Product updates belong to System messages. The original list filters use the same classification, with only announcement deliveries under `official`.

Source preferences are private to an account. POST `pin`, `unpin`, `mute`,
`unmute` or `hide` to `/api/v1/me/notifications` with `source` set to
`support`, `submission` or `community`. Hiding also requires the displayed
`through` number. Only events through that boundary become read, in the
same transaction. Newer deliveries reveal the conversation again. Event
links remain readable. Muting suppresses the account reminder and the
category dot while preserving unread receipts and explicit read-all actions.
System messages and announcements are outside these preferences.
Account checks on visibility and focus do not refresh an unchanged inbox.

Send `read` or `delete` with up to 100 IDs to the same endpoint by POST.
`read_all` uses `through` from the displayed snapshot and optionally a single `source`. Deliveries and membership
changes serialize on `inbox_clock`. Global notices include new accounts,
tier notices use the membership interval at publication, and UID dispatch
binds to the product account. Each reader has separate sparse state. Account
removal cascades to personal state, preferences and direct deliveries.

`preferences` takes one `field` (`announcements` or `updates`) and a boolean `enabled`.
An unchanged subscription retains its original boundary. Disabling hides
that topic, and enabling it starts after the current publication number.
Storage obligations and ticket updates remain visible regardless of either switch. Deleting
an inbox item has no effect on the underlying obligation or another reader.
Ordinary and important system notice retention targets are 180 and 365
days. Critical storage events have their own resolution window. Official messages follow the operator's optional end time.

## Support tickets

Start at `/contribute` to choose submission or feedback. Main serves `/support`, `/account/tickets` and `/account/tickets/{id}` with the
usual optional `/zh` prefix. The old list redirects. Keep `/support/tickets/{id}` for guest access and historical links. Only the signed owner can use the account detail route.
Use `kind=feedback` or `kind=submission` for a filtered queue. Other types remain under All. Do not put private content into HTML, analytics,
the sitemap or shared caches. Leave the related page empty until the user supplies a local path. A display
number is a search term, never a credential.

Use same-origin `POST /api/v1/support` with a product session and
`X-GoFurry-Session`. A guest instead supplies `X-GoFurry-Guest` containing
32 fresh random bytes as unpadded base64url. The browser shows this code
once on submission and keeps it for the tab. Save the link and code separately.
Only the digest binds to a ticket. Never log the header or include the
code in URLs. The independent HttpOnly `gf_feedback` cookie scopes the
guest budget. Closing accounts cannot use the normal session. Final
account removal detaches tickets and drops private inbox deliveries.
Ticket records are retained, without giving future registrations access.

| Action | Input and behavior |
| --- | --- |
| `create` | `category` (bug, suggestion, experience, correction, other), `title` (150 characters), `body`, optional `page` and `files`. Returns `id` and `number`. |
| `view` | Without `id` returns the account queue. Optional `status`, `q` and one-based `index`. With `id` returns the conversation, newest messages first. Filter out workflow-only events before pagination. Submission outcomes take precedence over generic ticket status. Page one acknowledges the reply indicator. Both page sizes are 20. The personal list returns the filtered `total`. |
| `reply` | `id`, public `revision`, `body` and optional `files`. A reply ends a waiting state. |
| `cancel`, `close` | Use the same ID and revision to withdraw an active submission or close an active ticket. Only staff may reopen tickets. Appeals remain separate. |
| `access` | `id`, `asset` and optional `download`. Rechecks message visibility and ownership before issuing a two-minute private object URL. |

Use a UUID `token` per mutation. Retry unchanged requests with the same
token. Receipts last seven days. Handle `409` by checking the current
revision. Staff notes have no public revision. Reply and outcome events use
the `ticket` system topic with a ticket ID, no private message body, and
180-day inbox visibility. Reading or deleting them never mutates the ticket.

Daily limits use UTC. Five feedback submissions and five simultaneous
unresolved tickets per account, two submissions per guest and twelve
guest submissions per network per day. Shared source ceilings and Valkey
minute limits supplement these checks. Messages allow 5,000 Unicode
characters. Each ticket accepts five user replies in ten minutes, three
for guests. These limits are independent of membership and image quotas.

Only a signed-in account can upload a screenshot. The browser downsizes a static JPEG, PNG or WebP locally (source up to 25 MiB and 24 MP). It submits one metadata-free WebP per attachment via `POST /api/v1/support/files` as `application/octet-stream`. The API decodes the WebP and rejects metadata, animation, extra chunks, either dimension above 4096 pixels or a file larger than 1 MiB. A message binds at most three ready IDs from the same account within one hour. Each account can stage 10 images and 10 MiB per UTC day with 30 MiB retained, including staging and pending physical removal. This is separate from gallery storage and weekly uploads.

Grant the existing private bucket credential write, read and delete under `support/`. Maintenance retires abandoned uploads after one hour. Resolved tickets with attachments close after seven days without reopening. A closed or cancelled ticket retains its attachments for 30 days. Legacy attached objects get at least 30 days from migration. A staff reopen before expiry cancels eligibility. At expiry the ticket lock serializes logical removal, further grants stop and message history returns `expired: true`. Retry object deletion on a ten-minute lease. Settle each file independently against its claimed deadline and release retained capacity only after successful removal. A failed request does not defer the rest of the batch. Preserve text and history.

### Link reports and appeals

Use the same ticket endpoint, session or guest code and idempotency token.
For `kind=report`, pass the opaque `target` issued only after successful
link access. The 15-minute envelope binds the link and policy version.
Locked pages and individual items supply no targets. At submission the API
rechecks availability and snapshots only version IDs of visible members.
Staff can target a specific version only while it is still in scope.
Keep the slug, password, grant and target out of titles, logs and query
strings. Historical image reports retain their original evidence.
A reporter sees their thread and the target type. The owner sees only
disclosable decisions. Staff history and peer reports stay private.

Categories are `child_safety`, `intimate`, `danger`, `rights`,
`spam` and `other`. The first three use a separate urgent budget of two
per account or one per guest per UTC day. Ordinary reports allow ten or
three respectively. Network limits are 100 or 12 with two additional
urgent slots. Valkey still bounds short bursts. The same person, reason
and version within 24 hours return the same ticket when credentials match.
A different guest code cannot retrieve an earlier ticket. Open reports
against the same version and reason are grouped for staff. Counts confer
no authority to restrict a resource.

For `kind=appeal`, submit the affected account's `decision` ID and a
nonempty `body`. Up to ten per UTC day. A decision has one appeal,
including after resolution. Staff can reopen for review. An appeal never
suspends enforcement. Use ticket replies for supplements and permitted
screenshots. Never request a copy of suspected abuse material.

Automated owner notices use the mandatory `governance` system topic.
The existing minute sweep publishes committed decisions and expirations,
retrying on failure independently of enforcement. Ticket replies, requests
for clarification and resolutions use the reporting or appealing party's
own ticket. Neither queue includes the other party's private details.
No report emails or background browser refresh are involved.

### Operations and Feishu

Use the authenticated Admin Gateway for `/internal/v1/ops/tickets`,
`/tickets/{id}`, `/tickets/{id}/file` and `POST /tickets/{id}/{command}`
under the same prefix. All writes require a current staff revision.
See the Admin management contract for roles and actions. Associated
public records use stable IDs. Future version-sensitive links must also
record `content_version`. A linked case never shares its messages.

Keep the GoFurry API's `feishu.enabled` off unless an operator has approved
the destination. Set `feishu.webhook` to the signed custom bot endpoint on
`open.feishu.cn` and `feishu.signing_secret` in private server YAML.
Optional `feishu.admin_base_url` must be a trusted HTTPS origin without
a path, query or credentials. Restart the API, then an Owner can enable
delivery in Admin and request one test every five minutes. Never forward
these settings or log the webhook. See the [custom bot contract](https://open.feishu.cn/document/client-docs/bot-v3/add-custom-bot).

Ordinary reports and appeals use hourly groups. Urgent reports wake
dispatch immediately and rights complaints use the P1 window. Related
reports share a case key and a recent delivery suppresses repeat cards.
Cards use a closed category dictionary and staff links only.

P0 wakes dispatch immediately. Related P1 alerts share a short window.
Important follow-ups to assigned tickets coalesce for five minutes.
Ordinary feedback and a single 48-hour unclaimed reminder use hourly
batches. No empty digests. PostgreSQL leases last two minutes. At most five
attempts, with one, five, fifteen and sixty minute delays. A lost response
may lead to a repeated card. The worker sends only operational metadata.
Disabling in Admin cancels queued alerts. No email or browser polling.

## Community

Use Main at `/submit`, `/account/contributions`, `/account/reviews` and `/users/{uid}`,
also under `/zh`. Open `?tab=reviews` on a site or game. Main relays same-origin
JSON through `POST /community-data` to `POST /api/v1/community`. Web verifies
the content confirmation and supplies the server credential. The API checks
the viewer session for personal reads and mutations. Responses are private
and must bypass shared caches. Keep the community endpoint out of prefetch.
PostgreSQL owns facts and visibility. Valkey State limits writes by account
and operation. A State failure denies the write.

- Submit a site URL, Steam AppID or store URL, or a correction for a visible
  site or game. No network probe or collection starts. Use one request UUID
  per submission or review report. Each account has five open, in-progress
  or waiting submissions, independent of feedback. Follow up in Support.
- Staff must select existing targets of the same kind, including the
  original correction target. One accepted submission counts once across
  all its links. Revoke before reprocessing an erroneous acceptance.
  The credit preference starts off. A successful submission remembers the
  choice for future forms. Edit each accepted credit separately.
- Send community `preferences` with one `field` (`profile`, `history`, `credit`, `likes`, `show_membership`, `show_contribution_history`, `show_following` or `show_followers`) and boolean `enabled`. Keep the per-ticket `credit` action separate. The private contribution list returns overall `all` and `sites` counts and a filtered `total` for `kind=site` or `kind=game`, including corrections. List URLs start at page 1. Community requests start at 0, support requests at 1.
- `POST /community-data` with action `overview` and the UI locale uses the current product session and signed content mode. It returns the visible non-deleted review count and recommended subset, accepted tickets once each and their site subset, and owned ticket totals. Active includes open, in progress and waiting. Waiting counts only tickets awaiting a reply. Read capacity separately with `GET /api/v1/gallery/storage`.
- `show_contribution_history` and `show_membership` use the same single-field community command, defaulting to true even without a preferences row. Disabled history omits contribution rows and totals from `profile`. Individual bylines remain independent. Hidden membership returns a null author tier. Owner preview at `/users/{uid}?preview=visitor` omits the session header on both public reads. Share only the canonical address.
- Profiles default to public with written history off. A private profile
  disables profile links. Each public byline and written review keeps its
  own visibility. Never include ticket details, hidden targets or the
  identities behind textless ratings in public lists.
- Use a single positive or negative recommendation per account and target.
  Plain text is optional up to 2,000 code points. Only written game reviews
  can have spoilers. Keep them collapsed until revealed. Clearing the text
  removes likes. Edit with the original ID and current revision. The first
  12 written rows load on tab selection. Fetch subsequent pages of 12
  using `more`. Detail filters use `texts` and `text_yes`. Lock rows only
  appear in unfiltered results and do not count as votes. Keep personal
  lists at 20. Show the rounded recommendation rate from five eligible
  votes, including recommendations without text.
- Review reports use dedicated `review` tickets and identify a revision.
  Use `profile_report` for a visible profile field and `service_appeal` for
  the current viewer’s own enforcement decision. Share appeals keep their
  original contract. Like notices are
  optional and deduplicated per user and review. Staff decisions use the
  inbox. Submission outcomes use the original ticket notification.

### Product access and content visibility

`services` returns active restrictions and open appeals for the current user.
`GET /api/v1/me` exposes effective product states. Product restrictions leave
Identity, sessions, membership and the original privacy settings intact.
Main freezes pause new interactions. Main bans also suspend public profiles,
bylines and ratings. The text list can include non-interactive lock rows.
Use the list's `more` or `total` for loading and the eligible rating counts
for statistics. Workspace protects reads and withdrawals independently of Main.

`product_status` points to one `moderation_events` revision per user and product.
An absent row means active. `effective_products` and `service_status` apply expiry
at statement time. Freezes require manual release. Validate the target version,
operator role, current revision and any originating ticket together. Persist the
receipt and service notification with the decision. Keep internal notes out of
user responses. An appeal targets one current decision and permits one open
conversation. Closing a ticket never changes the underlying restriction.

- Start keeps its local features. Its use of gallery objects follows Workspace
  authorization. Workspace restrictions deny new upload grants and completion,
  pause public shares and preserve legitimate reads, downloads and withdrawal.
  Recheck independent share restrictions on release. Gallery PUT grants last
  15 minutes, confirmation 30 minutes, display links 10 minutes, originals
  5 minutes and shared resources up to 90 seconds. Issued links can outlive a change.
- A profile restriction matches a field version. Identical restricted values
  stay blocked after resaving. A new value does not restore the old one on release.
  Remove only the affected field. Use [direct public renditions and precise CDN removal](avatars.md) for profile media. Review
  locks take precedence over author locks. Never send a locked body or vote to
  the public list. Keep withdrawal and support paths available to restricted users.
- A report binds to the server's current visible version. The service stores
  a profile text snapshot or a limited preview (256 avatar or rendered desktop
  crop from the 640 cover). `gofurry.report_retention` defaults to 90 days.
  Access ends at the deadline even before the support worker erases the payload
  in locked batches of 100. Preserve the ticket, review-report history, decisions
  and receipts under their own lifecycles.
- Before migration `202612310031` review outstanding `community_limits`. The
  migration stops on active or indefinite limits. Resolve them within their
  original scope or await expiry. Keep `archived_community_limits` for history.
  Apply `031` through `034` in order with writers quiesced, refresh grants and
  update API, Web and then Admin. Do not downgrade by discarding decisions.

### Reading and invalidation

Use `summary` on an introduction and `reviews` when the review tab opens.
Request `append: true` only on subsequent pages for just `items` and `more`.
Apply counts returned by `like` to that row. Contributors are grouped by owner
and paged after visibility filtering. Review links use `review` for targeted
first-page positioning. Keep filters and sorting out of canonical URLs.

`ReadingProvider` bounds Main reading snapshots to 12 entries in one browser
shell. Keep at most five detail batches per snapshot. Review data stays fresh
for five minutes, contributors for ten and profile and relationship reads for
two. Never extend freshness on hits or appends. Scope by account, service state,
locale, access mode, subject and request. Invalidate on relevant writes, identity
events and page restoration. No polling, offline storage or shared HTML cache
for these projections. See [link and indexing policy](catalog.md#external-visits).

### Profile presentation

`GET /api/v1/me/profile` returns the current user's bio, website, join date, [cover and framing](avatars.md#profile-covers) and cover revision. `PATCH /api/v1/me/profile` accepts one string per request, either `bio` or `website`. Clear either with an empty string. Website accepts a single HTTP(S) URL up to 2048 bytes without credentials and defaults to HTTPS for bare domains. Never fetch user links for validation. For bio, apply the following rules. Normalize CRLF and CR to LF, trim outer whitespace and store empty text as null. Count Unicode code points including line breaks, at most 200 across five logical lines. Render plain text without linkification. The private editor remains available while the profile is closed, subject to active-account and community restrictions.

The public profile projection includes the join month, bio, website and current cover only for an open, active profile. The community `profile` read accepts optional `tab` (reviews or contributions), `kind` (site or game) and a zero-based page. It returns one batch of up to 12 items and its filtered total. Unfiltered counts cover only visible published written reviews and credited accepted tickets with visible targets. Hidden sections omit their counts. The public feed appends batches on scroll. The page URL keeps tab, kind, sort and visitor preview. The default is newest first. Both tabs accept `oldest`, written reviews also accept `popular`. Unfiltered totals and site counts come from the same visibility snapshot. Game counts are the remainder, classifying each accepted ticket by submission kind. Share the canonical path. It excludes the revision and all upload credentials. Keep website, bio and cover out of author summaries and `/me`. Public identity content must be suitable for general audiences in either browsing mode. Valid changes take effect directly. Technical validation does not review content.

Relationship commands use `POST /community-data`. Signed `follow` and `unfollow` accept the target UID only. Each account may follow 5,000 accounts including retained private relationships. Existing edges are idempotent. Followers have no quota. The public `profile` counts exclude unavailable, restricted and private accounts. Counts do not depend on list consent. The signed `relations` projection requires both endpoints to be visible, the follower to allow `show_following` (off by default), and the target to allow `show_followers` (on by default). It applies the cursor inside the most recent 100 eligible edges per direction, returning `limited` on the last batch only when more were withheld by that cap. The signed `overview` and `my_relations` include retained edges for private management. Unavailable rows omit personal details and allow unfollow only. Both list actions take `direction` (`following` or `followers`), then the last row’s `stamp` and UID as `cursor` for the next 20. Relationship flags always describe the session viewer. Closing a profile or entering recovery preserves edges. Final deletion cascades in both directions.

## Membership

Every signed-in profile, including `GET /api/v1/me` and display name updates, includes `"membership":{"product_tier":"free","ecosystem_tier":"none","effective_tier":"free"}`. Guests and accounts awaiting recovery have no membership in the response.

- GoFurry owns `product_tier` on the product account. `users.membership_tier` defaults to `free` for existing and new accounts and also accepts `go`, `plus` and `pro`. It survives session changes, profile edits and recovery, and is removed with the profile at final disposition. UID and Identity roles have no effect.
- `ecosystem_tier` is always `none`. A future LibreCosta membership could independently link product accounts by global Identity user UUID. The contract reserves `go`, `plus` and `pro` without storing or fetching ecosystem data.
- Use `effective_tier` for future product decisions. It currently equals `product_tier`. [Account storage and upload limits](gallery-storage.md#account-storage) use the product tier directly while those two tiers are equal. Keep the database policy in sync if the effective tier calculation changes. No ecosystem mapping, membership writes, billing or membership UI are provided.

## Ownership and persistence

`users.id` is the SDK's managed `ApplicationAccountID`. Only a fresh validated exchange provisions a profile. The transaction locks its lifecycle row, reserves a random eight-digit UID under uniqueness and commits with the encrypted session. `allocated_uids` retains only numbers forever. Include it in every backup and reconcile post-backup allocations before resuming issuance after a restore.

For founder assignment, verify the exact active managed UUID through a trusted operator procedure after normal login. Check the target still holds an ordinary number and 1 is unused. With owner access, from the repository root run `psql -X -v account_id="$VERIFIED_UUID" -f deploy/database/founder.sql` against the intended database. The transaction stops on a missing target or occupied number. Both numbers remain reserved. This confers no privileges.

Valkey stores encrypted single-use attempts for five minutes. Valkey outages interrupt new sign-ins and avatar upload requests. Existing sessions remain in PostgreSQL. A host-only HttpOnly cookie names one PostgreSQL session by a random handle. The Vault uses AES-GCM with a random nonce, bound to account, handle digest and generation. Keep the configured key stable. Identity authorizes every protected request. A successful foreground rotation advances the 30-day idle deadline without a calendar cap. Undetected active misuse can persist. A generation-checked lease persists the original material, key and start before network I/O. Uncertain attempts use lookup-only recovery within 30 seconds. Never replay a rotation or replace its key. An exhausted recovery requires a new login.

The API scans on startup and about every minute. It serializes current targets by account UUID, commits before ACK and ignores older revisions. Identity deletion freezes access and clears sessions. Recovery preserves UID and profile without reviving sessions. Final disposition removes the profile, Vaults and any public avatars before ACK. A short fence outlives outstanding login attempts. The same loop drains expired sessions and retries outstanding closure and logout work. Monitor deferred sync and maintenance warnings. No external scheduler is required.

## Agreement handoff

Identity owns acceptance, version validation, authorization and cleanup for each managed application account. Keep both exact callbacks enabled. Only a reauthentication attempt tied to the original local session can use the callback with `purpose=reauthenticate`. The ordinary callback cannot substitute for it. Recheck the active account and authentication time, return to the previous page, and wait for a fresh confirmation of the sensitive action. Do not replay the original write or provision an account during this continuation.

The approved English and Chinese V1 documents use revision `2026-12-22`. Register the terms and privacy revisions separately at acceptance version 1 during the coordinated maintenance window. The content entries are in `apps/web/src/information/`.

| Document | Editing entry |
| --- | --- |
| Terms | `terms-en.ts` and `terms-zh.ts` for the complete sections. `terms-copy.tsx` for the date. |
| Privacy | `privacy-copy.tsx` for sections, localized content, service rows, references and date. |
| Legal notice | `legal-copy.tsx` for sections, sources, links, tables and date. |

Preserve stable anchors, especially `content-ratings` and `rights-notices`. Use explicit section and table keys. Build the Web and run `runtime.spec.ts` in an isolated preview. Check both locales, public indexing, sitemap inclusion, direct loads, all table and document links, and the two deep links with JavaScript off and on. Send the reviewed terms and privacy revision identifiers and exact public paths to the Identity operator. The notice date stays local. A text-only change keeps the acceptance version. A material change increases the product version. Record the content commit with each release. Neither change rotates the independent [content permission](main-content-confirmation.md).

### Distribution notices

Install the frozen pnpm workspace. After changing dependencies, rebuild the Worker map locally with `pnpm --filter @gofurry/edge exec wrangler deploy --env development --dry-run --outdir dist`. Set `GOFURRY_UPDATE_NOTICES=1` only for `pnpm --filter @gofurry/web build`. Review and commit `apps/web/public/License/THIRD_PARTY_NOTICES.txt`. The generator uses browser chunks from Web, Start and Workspace, imported fonts and the actual Worker source map, checks versions against the lockfile, and includes the WebP codec and liquid glass notices. Confirm any missing text before distribution. The Web build normally ships the reviewed public copy. Keep the two local mirrors identical to the repository and scroll gauge licenses.
