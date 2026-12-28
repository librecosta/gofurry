# Product accounts

## Build and run

The API uses the private `github.com/librecosta/identity-go@v0.1.2` module. Configure Git read access through your credential manager. Task includes the module in `GOPRIVATE`. For direct Go commands or an existing environment override, append the module to the existing `GOPRIVATE` list and to any explicit `GONOPROXY` and `GONOSUMDB` lists. Do this before any dependency resolution. Use `GOWORK=off` for an independent build. CI needs the GoFurry Actions secret `LIBRECOSTA_DEPENDENCIES_READ` with read-only Contents access to the SDK repository. Only the module download step receives it. Package the host-built API without Git credentials.

Keep catalog-only configurations valid by omitting `identity`. To enable product accounts, configure PostgreSQL and Redis and follow [the example](../config.example.yaml). Register a dedicated **managed** application, approve **persistent** sessions and enable both `<origin>/api/v1/auth/callback` and `<origin>/api/v1/auth/callback?purpose=reauthenticate`. Use `<origin>/account` for account management. Never share a managed application between independent databases or test consumers. Set the issuer, origin, UUID, application credential and a separate stable 32-byte vault key. Protect the key and include it in recovery plans. Losing it makes existing Vaults unreadable. Never log callback queries, cookies, request bodies or credentials at any hop.

Match Web `public_origin` and navigation `interaction_origin` to the API's product origin. Use HTTPS, preserve Host, overwrite forwarded protocol and trust only the terminating proxy. For local HTTP only, set `identity.loopback_http: true` with literal loopback IPs on separate hosts, explicit non-default ports and a loopback API listener. Vite uses the configured IPv4 loopback host and its existing port. Follow the [migration playbook](../.agents/playbook.md) and apply [runtime grants](../deploy/database/grants.sql). Run `task dev`. Stop with `task stop`.

For isolated tests point `-account-config` at a private YAML with a migrated disposable loopback database named `gofurry_account_test` and a disposable loopback Redis. Run from `services/api` with an absolute fixture path.

```sh
go test -race -count=1 -tags=integration ./internal/account -args -account-config "$FIXTURE"
```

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

Main reads the profile after hydration. Start and [Workspace](workspace.md) use the same account client on mount. The localized `/account` shell is private and excluded from indexing. No user data is included in server-rendered HTML. Foreground tabs recheck after an account change or a return to the page. The `gf-account` channel only signals invalidation. Start keeps its search draft in the current tab across sign-in and consumes it on return. The UI Gallery uses isolated examples.

[Workspace folders](workspace.md#gallery-and-folders) and [gallery uploads](gallery-storage.md) use the same session and lifecycle checks. They require an active product account outside the closure grace period.

## Private notifications

Main, Start and Workspace use the product session for `GET /api/v1/me/notifications`.
The summary returns an unread flag and the last committed publication number.
The account menu refreshes `view=summary` on open and links to the full notification center.
The center uses `view=list` with
`filter=all|unread|system|official` and an exclusive `before` number, or
`view=detail&id=…`. Responses are private and never cached. Main renders
the signed-in list after hydration at `/notifications` and `/zh/notifications`.
Account checks on visibility and focus do not refresh an unchanged inbox.

Send `read` or `delete` with up to 100 IDs to the same endpoint by POST.
`read_all` uses `through` from the displayed snapshot. Deliveries and membership
changes serialize on `inbox_clock`. Global notices include new accounts,
tier notices use the membership interval at publication, and UID dispatch
binds to the product account. Each reader has separate sparse state. Account
removal cascades to personal state, preferences and direct deliveries.

`preferences` saves `announcements` and `updates` together. Disabling hides
that topic, and enabling it starts after the current publication number.
Storage obligations remain visible regardless of either switch. Deleting
an inbox item has no effect on the underlying obligation or another reader.
Ordinary and important system notice retention targets are 180 and 365
days. The current producer is a critical storage event with its own
resolution window. Official messages follow the operator's optional end time.

## Membership

Every signed-in profile, including `GET /api/v1/me` and display name updates, includes `"membership":{"product_tier":"free","ecosystem_tier":"none","effective_tier":"free"}`. Guests and accounts awaiting recovery have no membership in the response.

- GoFurry owns `product_tier` on the product account. `users.membership_tier` defaults to `free` for existing and new accounts and also accepts `go`, `plus` and `pro`. It survives session changes, profile edits and recovery, and is removed with the profile at final disposition. UID and Identity roles have no effect.
- `ecosystem_tier` is always `none`. A future LibreCosta membership could independently link product accounts by global Identity user UUID. The contract reserves `go`, `plus` and `pro` without storing or fetching ecosystem data.
- Use `effective_tier` for future product decisions. It currently equals `product_tier`. [Account storage and upload limits](gallery-storage.md#account-storage) use the product tier directly while those two tiers are equal. Keep the database policy in sync if the effective tier calculation changes. No ecosystem mapping, membership writes, billing or membership UI are provided.

## Ownership and persistence

`users.id` is the SDK's managed `ApplicationAccountID`. Only a fresh validated exchange provisions a profile. The transaction locks its lifecycle row, reserves a random eight-digit UID under uniqueness and commits with the encrypted session. `allocated_uids` retains only numbers forever. Include it in every backup and reconcile post-backup allocations before resuming issuance after a restore.

For founder assignment, verify the exact active managed UUID through a trusted operator procedure after normal login. Check the target still holds an ordinary number and 1 is unused. With owner access, from the repository root run `psql -X -v account_id="$VERIFIED_UUID" -f deploy/database/founder.sql` against the intended database. The transaction stops on a missing target or occupied number. Both numbers remain reserved. This confers no privileges.

Redis stores encrypted single-use attempts for five minutes. Redis outages interrupt new sign-ins and avatar upload requests. Existing sessions remain in PostgreSQL. A host-only HttpOnly cookie names one PostgreSQL session by a random handle. The Vault uses AES-GCM with a random nonce, bound to account, handle digest and generation. Keep the configured key stable. Identity authorizes every protected request. A successful foreground rotation advances the 30-day idle deadline without a calendar cap. Undetected active misuse can persist. A generation-checked lease persists the original material, key and start before network I/O. Uncertain attempts use lookup-only recovery within 30 seconds. Never replay a rotation or replace its key. An exhausted recovery requires a new login.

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
