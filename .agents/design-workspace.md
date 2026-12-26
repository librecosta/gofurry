# Workspace design

Workspace manages personal resources. Keep image color, readable names, predictable geometry and efficient keyboard paths ahead of decoration. Use Neutral Graphite and Compact on desktop. The product has no user-selectable density.

## Foundations

- [Scoped foundations](../apps/workspace/src/styles/foundations/) define the palette, role colors, type, spacing, sizing, radii, shadows and motion. Use semantic CSS properties in SCSS Modules. Keep one-off variables with the component. Avoid global control selectors, local gray scales and theme branches in components.
- Use the document's Light, Dark or System appearance. Opt in with `data-workspace-design` on a subtree and on the Base UI portal host when it mounts outside that subtree. Use canvas for work, shell for navigation, elevated for overlays, selected for persistent selection, primary for the main action, brand for limited emphasis, link for links and danger for destructive actions. Use secondary on surfaces where muted lacks contrast. Essential outlines use control-border-strong. Keep keyboard focus visible with focus-indicator.
- Use local Inter Variable and Noto Sans SC Variable. Body is 13/20 at 400, navigation 13/18 at 450, controls 13/18 at 500, labels 14/20 at 500. Titles are 22/30, 18/26 and 16/24 at 600. Reserve 12/18 for captions. Use 13/20 monospace for technical identifiers and tabular figures for changing data. Avoid synthetic weight, tracking and scaled text.
- Use the spacing scale. Default MD controls and navigation rows are 32 px with 10 px horizontal padding and a 6 px icon gap. Use only relevant sizes from XS through XL. Keep the 56 px header aligned with the 248 px sidebar or 56 px rail. Leave room for touch targets. Use 4 px for tags, 6 px for controls and menu items, 8 px for images and popovers, 12 px for dialogs and full radius for avatars.
- Use Phosphor Regular at the matching token size, normally 16 px, inheriting text color. Reserve other weights for meaningful states. Name icon-only controls.
- Prefer flat surfaces and fine dividers. Use small elevation for tooltips, medium for menus and popovers, large for dialogs. Never use shadow for focus. Use fast color feedback, normal state changes, panel transitions for small overlays and dialog transitions for large ones. Respect reduced motion. Avoid layout animation and bounce. Keep portals mounted through exit and restore focus on dismissal.

## Actions

Use [Button and IconButton](../apps/workspace/src/ui/actions/Actions.tsx) for operations and links for navigation. Button defaults to secondary, IconButton to ghost. Both default to neutral, MD (32 px), and native button type. Use primary for one leading action, secondary and outline as peers, ghost for quiet or inline actions. Combine any variant with danger for destructive intent. Reserve solid danger for final confirmation.

- Button uses SM–XL heights of 28/32/36/40 px and icons of 14/16/16/18 px. IconButton uses square XS–XL controls of 24/28/32/36/40 px and icons of 14/14/16/18/20 px. Require a descriptive aria-label. Keep touch targets apart.
- Supply icon and trailingIcon as needed. Loading retains the accessible name, geometry and keyboard focus while blocking activation. Disabled controls stay inactive. Preserve visible keyboard focus, distinguish aria-pressed toggles from aria-expanded triggers and keep clearance around the outline.
- The design scope defaults to canvas. Mark containers with data-action-surface="surface", "elevated" or "canvas" to reset [action colors](../apps/workspace/src/styles/foundations/_actions.scss) in nested regions. Mark portalled overlays too. Do not pass theme or background to buttons.
- Review /workspace/lab/ui/ with #button, #icon-button, #states, #surfaces and #action-patterns before integration. Product screens still import ui/components/Button.tsx until their migration.

## Interaction and review

Reuse [Workspace controls](../apps/workspace/src/ui/components/) and Base UI before adding primitives. Keep folder, upload and image behavior in the feature. Preserve native keyboard, touch and forced-color behavior. Check pointer focus, visible keyboard focus, Escape, long bilingual content, zoom and narrow widths.

- [ScrollArea](../apps/workspace/src/ui/components/ScrollArea.tsx) needs a bounded parent, a label and the appropriate axis. Its ref points to the native viewport for positioning and observers. Leave room for the overlaid track. Keep system scrollbars for touch and forced colors. Do not intercept wheel input or globally hide scrollbars.
- [NavigationProgress](../apps/workspace/src/ui/components/NavigationProgress.tsx) accepts the current page's pending state. The navigation owner must ignore stale completions. Reserve it for module changes and blocking page initialization. Use local feedback for thumbnails, previews, search, filters, folder browsing, transfers and refreshes. Use contained mode in a positioned preview.

Design and test the shared implementation in the [development gallery](../apps/workspace/src/ui-gallery/) at `/workspace/lab/ui/` before product integration. Use real components, local fixtures, stable links and isolated preferences. Verify both appearances, System changes and interaction states. Keep the gallery out of production builds.

Product pages still use [legacy tokens](../apps/workspace/src/styles/tokens/) through globals.scss. Keep these pages and legacy gallery samples unchanged until their migration is approved. Migrate each surface together with its portals and compare before and after. Retire legacy rules as their last consumers move. Do not extend both systems.
