# Main site design

Main is an editorial directory. Give names, bylines and summaries a readable hierarchy. Use neutral surfaces and whitespace for structure. Reserve brand orange for identity and selected emphasis. Preserve the hierarchy in Light, Dark and System.

## Foundations

- [Tokens](../apps/web/src/styles/tokens.scss) and [themes](../apps/web/src/styles/themes.scss) define spacing, type and color. [Appearance](../apps/web/src/styles/appearance.scss) scopes Main to its document before paint. Portals inherit these variables.
- Use local Inter and Noto Sans SC, tabular figures for aligned values and monospace for identifiers. Keep mixed-language bylines on a shared baseline. Hide separators with no corresponding value.
- Reuse [Main controls](../apps/web/src/main/ui/) and SCSS Modules. Use neutral ink for primary actions, link color for navigation and keyboard focus, and labels with semantic tones for feedback. Give fields and floating surfaces distinct roles.
- Base UI owns interaction, focus and positioning. Motion owns entry, exit and selection movement. Preserve mounted portals through exits. Keep CSS transitions limited to color states and static transforms separate from animated ones.

## Composition

[MainSiteShell](../apps/web/src/main/main-site-shell.tsx) owns the header, channel navigation, page container, footer, progress and scroll controls. Keep preferences, search and menus keyboard accessible. Restore focus on dismissal. Keep footer actions clear of the scroll gauge and safe area.

Reuse cards across editorial sections, directories and profiles. Home pairs site discovery with game grids and shares genre links and compact lists with Games. Keep carousel behavior in Showcase. Keep Home ad-free. Place sidebar ads after primary discovery or reference content, outside sticky navigation. Distinguish sponsored placements. Use real links for destinations and buttons for local actions. Preserve headings, bylines, loading space, image aspect ratios and media playback cleanup.

Choose responsive layouts from available content width. The About timeline wraps in chronological order and switches to a vertical track in narrow containers. Test long titles, missing authors, real translations, empty sections and delayed media.

## Review

Use `/lab/ui/main` and the real consumer. Show new shared patterns with representative data and behavior. Check both themes, pointer and keyboard input, visible keyboard focus, disabled states, reduced motion and mobile widths. Use `:focus-visible` and check text fields with the pointer. Main owns its visual system independently of Start.
