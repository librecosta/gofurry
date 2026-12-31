# Main content modes and acceptance

Main defaults to SFW. Enabling NSFW for the first time requires separate confirmation of age eligibility and acceptance of the content access rules. Choosing SFW preserves valid acceptance. The local preference for [external link warnings](catalog.md#external-visits) applies to Main. Start opens external links directly and uses the same seven search engines in every locale.

## Discovery and direct access

SFW excludes NSFW entries from recommendations, listings, search and rankings. Direct links and the sitemap include reviewed, published game and site profiles in each published language. Unreviewed, draft and archived entries stay unavailable. Site yearbooks, game news and gallery reads retain their own visibility checks.

Keep public names, summaries, descriptions, site logos and site covers suitable for general audiences. Review them before publication. A restricted game response contains text without embedded media or live links. Web uses a placeholder for game art, hides the gallery and uses the brand preview for either restricted profile. Selecting a restricted destination opens the same confirmation as unlocking media. Only an explicit confirmation and successful mode change can continue that visit.

The essential cookie notice remembers dismissal in local storage. It grants no access and does not change external link warnings.

## Credential lifecycle

Web checks the actual Host, same-origin POST and both declarations before signing `gf-nsfw-confirmation`. This host-only HttpOnly cookie records mode, age declaration, accepted content access version and status, issuance and expiration. Its HMAC binds the payload to the public origin. Use path `/`, SameSite=Lax and Secure on HTTPS. Valid acceptance lasts 365 days. Visits and server rechecks in the last 30 days can renew it. Tabs signal changes and recheck with the server. A client preference alone never authorizes a restricted read.

Sign-out from any product, an account switch, confirmed session loss, suspension or closure recovery resets display to SFW. First guest login and ordinary same-user reauthentication preserve the valid mode. Temporary verification failures do not revoke acceptance. Main hides unverified content pending a successful check.

Web binds the signed mode to the browser generation in the HttpOnly `gf_content_scope` cookie (`__Host-` prefix on HTTPS). The API advances this opaque generation at session boundaries. Web advances it on an explicit switch to SFW. Missing expected sessions and mismatches downgrade reads, including SSR and late mode responses. The generation grants no access. Valid acceptance survives a downgrade so the visitor can explicitly opt in again.

Missing, expired or invalid credentials default to SFW. A valid signature for an older acceptance version grants only SFW reads. A saved NSFW preference opens the updated content access dialog outside legal pages. Both declarations are required to resume. Declining or closing clears the outdated credential. A saved SFW preference stays quiet until the visitor opts in. The independent [content version](../apps/web/src/content-preference.ts) is `nsfw-2`. The existing wire fields `termsID` and `termsAccepted` refer only to these rules. The acceptance contains no account identifier or session token. Legal reading never requires this dialog. Official catalog ratings grant no community posting permission. Avatars and display names remain SFW. Ordinary non-sexual nudity alone does not establish a violation.

## Editing the legal documents

In `apps/web/src/information` edit `terms-copy.tsx` and `terms-{en,zh}.ts`, `privacy-copy.tsx` or `legal-copy.tsx`. These contain the document data including links, row IDs, titles, supplements and revision dates. Keep existing fragment IDs, especially `content-ratings` and `rights-notices`. The approved terms, privacy policy and legal notice use revision `2026-12-22`. Verify both language routes, tables, anchors, public metadata and sitemap entries in a production build. Follow the [agreement handoff](accounts.md#agreement-handoff) for future approved revisions. Only material product changes increase product acceptance version. Ordinary revisions do not change the content cookie.

Age self-declaration cannot replace legally required age verification. Verify applicable regional access controls independently.

## Deployment checks

1. Match API `server.web_read_token` and Web `web_read_token`. Give Web an independent, persistent `nsfw_confirmation_key`. Each uses 32 random bytes encoded as unpadded base64url. Keep both private. Remove the retired API setting `server.nsfw_preview` before starting the new API. Restore compatible configuration along with any rollback.
2. Configure Web `public_origin` as `https://gofurry.com` and use a private `api_origin`. Preserve actual Host and Origin. Forward `/api/v1/preferences/content`, SSR and the catalog, search and interaction relays to Web. Remove incoming internal authorization, mode and read-client headers at the gateway. Trust only configured proxies and the single visitor address they establish.
3. The API requires both Web authorization and NSFW mode for transaction-local restricted reads. Keep signed sessions and preference responses private and non-cacheable. Preserve `Vary: Cookie` and `private, no-store` for confirmed reads. Index eligibility is independent of the cache policy. Ensure the CDN bypasses personalized traffic and never shares Set-Cookie or private responses.
4. Alternate anonymous and confirmed sessions against a restricted URL. Expect a safe public profile, a private unlocked response and a safe public profile again, all HTTP 200. Verify identical canonical URLs, titles, descriptions, robots directives, brand previews and public entities across these visits. Verify that the sitemap is identical across sessions. Direct access to published CDN objects and third-party media remains under their respective hosts' control.
