# Changelog

## Unreleased

- Separate public caches from authentication, rate limits and pending share statistics. Configure Valkey Cache and State before switching API images. PostgreSQL schemas and grants are unchanged.

- Reuse safe Main route data and preload likely destinations. Allow edge caching for anonymous static responses.
- Add manual SHA image publication for master and develop. Run browser regressions independently of release validation.

- Follow active Steam requests in the background, merge newly registered sources and report progress after local results commit.

- Ship GoFurry Start at `/start/` with a standalone desktop, search and clock layouts, customizable materials, a unified widget bar and a folder launcher. Keep public bookmark redirects.
- Start fresh for shortcuts, widget layouts and wallpaper selections. Retired Start records remain untouched. Keep up to 24 sites and six folders.
- Restore appearance and typing before the desktop bundle arrives, submit early searches directly, isolate deferred panel failures and warn on local save failures.

- Publish the bilingual terms, privacy policy, legal notice and third-party license texts dated 2026-12-22. List location, city and weather sources in the legal notice.
- Separate versioned NSFW confirmation from product consent, disclose public avatar links and bind sensitive reauthentication to the existing account.

- Suggest developer website and social links from the Steam store sidebar. Preserve anchors on related links while keeping source identity fragment-free.

- Keep result history across membership rebuilds and skip unchanged Steam projections. Apply migration 202612170002 after updating Harvest. Prompt returning NSFW visitors on a Terms version change.
- Batch durable first collections and initialize current Steam display facts from eligible prefill evidence without inventing history. Apply migration 202612170001 with the matching Harvest protocol.
- Streamlined website prefill, automatic Steam asset retention, localized draft presentations and gallery editing.
- Added resumable announcement history, independent HKD pricing and structured Steam language support with steam-go v1.3.14.
- Updated localized metadata and sharing, external link consent, editorial bylines, timeline layout and mobile navigation. Made signed content modes available on the public site with renewable acceptance.
- Updated Go and Web dependencies and production packaging checks. See [configuration changes](docs/main-content-confirmation.md).

## Earlier wallpaper work

- C3: require AVIF HD and exact 16:9 official wallpapers with an incremental legacy-preserving constraint; add real 4K/invalid-format, migration and cross-service audit acceptance.

- C2-A: regional wallpaper PostgreSQL/sqlc/Goose infrastructure and authenticated loopback management runtime.
- C2-B: bounded dual-file uploads, complete AVIF/WebP validation, immutable verified development storage and atomic Draft/audit creation.
- C2-C: revision-checked lifecycle and metadata APIs, atomic audit, PostgreSQL-only public catalog and bounded invalidated cache.
- C2-D: development-only idempotent catalog migration, isolated PostgreSQL/real R2/native HTTP/browser acceptance and maintenance documentation.
