# Main site design · Modern Editorial

Main is an international editorial directory. Use the latest production pages accepted in visual QA as the reference. Keep the hierarchy compact, calm and readable on desktop and touch screens. Use open sections for reading and discovery, fine dividers for dense comparisons and light cards for independent items. Avoid heavy borders, decorative shadows, excessive rounding and nested cards. Reserve brand orange for identity and selected emphasis.

## Foundations

- [Tokens](../apps/web/src/styles/tokens.scss) and [themes](../apps/web/src/styles/themes.scss) define spacing, type and color. [Appearance](../apps/web/src/styles/appearance.scss) scopes Main to its document before paint. Portals inherit these variables.
- Use local Inter and Noto Sans SC, tabular figures for aligned values and monospace for identifiers. Keep mixed-language bylines on a shared baseline. Hide separators with no corresponding value.
- Reuse [Main controls](../apps/web/src/main/ui/) and SCSS Modules. Use neutral ink for primary actions, link color for navigation and keyboard focus, and labels with semantic tones for feedback. Give fields and floating surfaces distinct roles.
- Base UI owns interaction, focus and positioning. Motion owns entry, exit and selection movement. Preserve mounted portals through exits. Keep CSS transitions limited to color states and static transforms separate from animated ones.

## Composition

[MainSiteShell](../apps/web/src/main/main-site-shell.tsx) owns the public document, Header, channel navigation, Footer and scroll gauge. Use [PageContainer](../apps/web/src/main/ui/page-container.tsx) once for each full-width band. Its border box is capped by --center-width (1200px) and includes --content-gutter (16–32px plus safe-area protection). Use --page-background on the page and --page-surround outside it. Keep reading measures inside the page. The Header uses flush with its own safe 6px start and 12px end (16px on mobile). The Footer and expanded navigation use the body inset. Workspace-style panels own their inset and scroll viewport. Guest links use the same width with an independent shell.

Use [site-columns](../apps/web/src/styles/_site-columns.scss) for continuous column rules. Let the columns stretch and pad the contents on each side. Choose breakpoints from available space, preserve reading order and keep touch targets accessible. Home stays free of promotions. Use [PromotionStrip](../apps/web/src/navigation/site-promotion.tsx) with the correct commercial label in eligible slots.

## Reuse

1. Before creating a component, check the [component directory](../apps/web/src/lab/ui/sections.ts), [Main UI](../apps/web/src/main/ui/) and production consumers. Trace JSX, styles, hooks and tokens. Similar names or colors alone do not prove reuse.
2. Keep equivalent structure, behavior and styling in one implementation. Pages compose data, semantic differences and layout. Add a small, named variant only when the contract differs. Retire replaced code and CSS in the same change.
3. Define common values in tokens and keep control states with their component. Use Button, ButtonLink or IconButton according to action and navigation semantics. Use SegmentedControl for local choices and Tabs for panels. Use feedback components for loading, absence and failure.
4. Use [GameCard](../apps/web/src/games/game-card.tsx) for standard, calendar and yearbook items. Keep the cover flush with the light surface. Use [RankingItem](../apps/web/src/games/ranking-cover.tsx) for continuous rows and RankingTable for tabular metrics. Preserve date precision and distinguish local, UTC and reporting dates.
5. Share [media controls](../apps/web/src/main/ui/media-controls.tsx), BrandLoader and useMediaDialog. Keep stream decoding, signed resource reads and private actions with their owners. Attachment viewing has separate sizing and dialog behavior. Keep the common useZoom hook.

## Review

For every new or materially changed shared component, check its real consumer and update the corresponding /lab/ui/main specimen, source links and usage. Import the production component and its styles directly. Gallery CSS governs the test environment and arrangement only. Use local examples or public reads and keep writes, private assets and live tracking out of specimens. Keep Gallery code behind the development route boundary.

Check Light, Dark and System, pointer and keyboard input, visible focus, disabled states, reduced motion, overflow, long translated labels, empty sections and delayed media. Preserve image ratios, focus return and media cleanup. Main, Workspace and Start own separate visual systems.
