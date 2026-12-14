# Main content modes and acceptance

Main defaults to SFW. Enabling NSFW for the first time requires separate confirmation of age eligibility and acceptance of the current Terms. Choosing SFW preserves valid acceptance. Start's external search options and the local preference for [external link warnings](catalog.md#external-visits) are independent.

## Credential lifecycle

Web checks the actual Host, same-origin POST and both declarations before signing `gf-nsfw-confirmation`. This host-only HttpOnly cookie records mode, age declaration, accepted Terms version and status, issuance and expiration. Its HMAC binds the payload to the public origin. Use path `/`, SameSite=Lax and Secure on HTTPS. Valid acceptance lasts 365 days. Visits and server rechecks in the last 30 days can renew it. Tabs signal changes and recheck with the server. A client preference alone never authorizes a restricted read.

Missing, expired, invalid or outdated credentials restore SFW and require fresh confirmation. Change `termsAcceptanceID` only when acceptance must be renewed. Keep the revision date separate. Terms and the confirmation dialog share [one version](../apps/web/src/information/terms-copy.ts) and localized text. Public Terms, Privacy and Legal pages retain a review notice and noindex. Age self-declaration cannot replace legally required age verification. Verify applicable regional access controls independently.

## Deployment checks

1. Match API `server.web_read_token` and Web `web_read_token`. Give Web an independent, persistent `nsfw_confirmation_key`. Each uses 32 random bytes encoded as unpadded base64url. Keep both private. Remove the retired API setting `server.nsfw_preview` before starting the new API. Restore compatible configuration along with any rollback.
2. Configure Web `public_origin` as `https://gofurry.com` and use a private `api_origin`. Preserve actual Host and Origin. Forward `/api/v1/preferences/content`, SSR and the catalog, search and interaction relays to Web. Remove incoming internal authorization, mode and read-client headers at the gateway. Trust only configured proxies and the single visitor address they establish.
3. The API requires both Web authorization and NSFW mode for transaction-local restricted reads. Keep signed sessions and preference responses private and non-cacheable. Preserve `Vary: Cookie` and noindex for restricted reads. Ensure the CDN bypasses personalized traffic and never shares Set-Cookie or private responses.
4. Alternate anonymous and confirmed sessions against a restricted URL. Expect 404, then 200 with private/no-store, noindex and no sensitive sharing metadata, then 404 again. Check that the sitemap stays SFW. Direct access to published CDN objects and third-party media remains under their respective hosts' control.
