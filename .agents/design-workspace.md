# Workspace design

Workspace manages personal resources. Keep image color, readable names, predictable geometry and efficient keyboard paths ahead of decoration. Use Neutral Graphite and Compact on desktop. The product has no user-selectable density.

## Foundations

- [Scoped foundations](../apps/workspace/src/styles/foundations/) define the palette, role colors, type, spacing, sizing, radii, shadows and motion. Use semantic CSS properties in SCSS Modules. Keep one-off variables with the component. Avoid global control selectors, local gray scales and theme branches in components.
- Use the document's Light, Dark or System appearance. Opt in with `data-workspace-design` on a subtree and on the Base UI portal host when it mounts outside that subtree. Use canvas for work, shell for navigation, elevated for overlays, selected for persistent selection, primary for the main action, brand for limited emphasis, link for links and danger for destructive actions. Use secondary on surfaces where muted lacks contrast. Essential outlines use control-border-strong. Keep keyboard focus visible with focus-indicator.
- Use local Inter Variable and Noto Sans SC Variable. Body is 13/20 at 400, navigation 13/18 at 450, controls 13/18 at 500, labels 14/20 at 500. Titles are 22/30, 18/26 and 16/24 at 600. Reserve 12/18 for captions. Use 13/20 monospace for technical identifiers and tabular figures for changing data. Avoid synthetic weight, tracking and scaled text.
- Use the spacing scale. Default MD controls and navigation rows are 32 px with 10 px horizontal padding and a 6 px icon gap. Use only relevant sizes from XS through XL. Keep the 56 px header aligned with the 248 px sidebar or 56 px rail. Leave room for touch targets. Use 4 px for tags, 6 px for controls and menu items, 8 px for images and popovers, 12 px for dialogs and full radius for avatars.
- Use Phosphor Regular at the matching token size, normally 16 px, inheriting text color. Reserve other weights for meaningful states. Name icon-only controls.
- Prefer flat surfaces and fine dividers. Use small elevation for tooltips, medium for menus and popovers, large for dialogs. Never use shadow for focus. Reserve panel timing for selection indicators and dialog timing for larger overlays.
- Keep frequent controls geometrically stable. Prefer fast color and opacity feedback. Avoid hover or press scaling, card lifts, decorative translation or rotation, glow, springs, bounce and idle loops. Use movement for switch thumbs, segment indicators, expansion, direction changes, drag positioning and progress. Respect reduced motion.

## Actions

Use [Button and IconButton](../apps/workspace/src/ui/actions/Actions.tsx) for operations and links for navigation. Button defaults to secondary, IconButton to ghost. Both default to neutral, MD (32 px), and native button type. Use primary for one leading action, secondary and outline as peers, ghost for quiet or inline actions. Combine any variant with danger for destructive intent. Reserve solid danger for final confirmation.

- Button uses SM–XL heights of 28/32/36/40 px and icons of 14/16/16/18 px. IconButton uses square XS–XL controls of 24/28/32/36/40 px and icons of 14/14/16/18/20 px. Require a descriptive aria-label. Keep touch targets apart.
- Supply icon and trailingIcon as needed. Loading retains the accessible name, geometry and keyboard focus while blocking activation. Disabled controls stay inactive. Preserve visible keyboard focus, distinguish aria-pressed toggles from aria-expanded triggers and keep clearance around the outline.
- Inherit [action colors](../apps/workspace/src/styles/foundations/_actions.scss) from the enclosing surface. Use ghost for quiet resource actions. Reserve outline for controls that need a distinct edge.
- Review /workspace/lab/ui/ with #button, #icon-button, #states, #surfaces and #action-patterns before integration. Product screens still import ui/components/Button.tsx until their migration.

### Related actions

- [ButtonGroup](../apps/workspace/src/ui/actions/ButtonGroup.tsx) joins related, independent commands such as zoom or undo and redo. Name the group with aria-label or aria-labelledby. It preserves normal Tab order and does not own a mutually exclusive selection. Use direct Button or IconButton children, optionally with a Tooltip. The group sets neutral tone, outline (default) or secondary, and SM–XL size (MD by default). Group disabled overrides individual availability. Loading only blocks that action.
- Keep the group horizontal, unbroken and gapless. Only the outer corners have a 6 px radius. Paint one 1 px seam, full for outline and inset 6 px for solid actions. Keep keyboard focus above siblings. On coarse pointers use actual targets of at least 40 px with no overlapping hit extensions.
- [SplitButton](../apps/workspace/src/ui/actions/SplitButton.tsx) pairs a stable default command with a separately named menu trigger. Use secondary (default), primary or outline. At MD the control is 32 px high with a 28 px trigger and 14 px caret. The main action owns the ref and form behavior. The trigger never submits. Primary-only disabling leaves the menu available. Loading or disabling the whole control closes it.
- [ActionRow](../apps/workspace/src/ui/actions/ActionRow.tsx) places distinct actions, including cancel and confirm, 6 px apart. Wrap between controls, never inside a joined group. Use the containing action surface and the elevated scope for portalled menus.
- Review #button-group, #split-button, #action-row, #group-surfaces and #group-patterns in the development gallery.

## Surfaces and cards

- Inside the design scope, mark an existing container with `data-surface` to set its background, reset text and adapt child actions and fields. Use canvas (default), shell, subtle, surface, field or elevated according to [role](../apps/workspace/src/styles/foundations/_semantic.scss). Mark the portal host with `data-workspace-design` and the popup with `data-surface="elevated"`.
- Lead with images, names and spacing. Prefer a small background change or a local [Divider](../apps/workspace/src/ui/components/Layout.tsx) between adjacent information. Use a 1 px regular or subtle line, horizontal or vertical. Hide decorative separators from assistive technology.
- Use [Card](../apps/workspace/src/ui/components/Card.tsx) only for a distinct unit. Keep continuous rows and ordinary sections open. Avoid nested cards, default outlines and shadows. SM, MD (default) and LG use padding/radius pairs of 8/6, 12/8 and 16/12 px. Use padding="none" for edge-to-edge media and clip only the image. Add CardHeader and CardFooter as needed, with a heading level that fits the page and an optional footer divider.
- Static cards have no click or hover behavior. Use a real link or button for a resource and a separate sibling for auxiliary commands. Preserve keyboard focus and add a visible marker to persistent selection.
- Card sets its own surface through variant. Prefer subtle (default), use surface for stronger grouping and reserve outline for an independent contour on canvas. Keep its inset divider subtle. Review #surface and #card in the gallery. Keep representative uses together and cover edge cases in tests without adding navigation entries.

## Text fields

- [FieldFrame](../apps/workspace/src/ui/fields/FieldFrame.tsx) associates the label, description and local error with a control. Preserve external description IDs and keep a hint alongside an error only when needed for correction. Use a real label or an accessible name, even in compact layouts.
- [TextField](../apps/workspace/src/ui/fields/TextField.tsx) keeps native selection, keyboard, IME, form and ref behavior. Use filled by default and outline for adjacent fields that need a distinct boundary. Inherit [field colors](../apps/workspace/src/styles/foundations/_fields.scss) from the nearest surface. Leave room for visible focus and give auxiliary actions independent focus.
- SM, MD (default), LG and XL align with 28, 32, 36 and 40 px buttons. Use input weight 400 and action weight 500. Space fields 12 px apart in the form. Allow larger text and targets on touch devices.
- Read-only values remain focusable, copyable and submitted. Disabled fields and their editing actions are unavailable. Let the caller validate and show nearby error text without changing the input text color or adding a glow. Review #text-field in the development gallery.
- TextField, SearchField and Textarea share the confirmed Focus B treatment. Filled changes the background and reveals a reserved 1 px neutral edge. Outline strengthens its existing edge. Keep the adjacent focus marker, error feedback and forced-color outline. Avoid glow, layout shifts and additional rings.
- [SearchField](../apps/workspace/src/ui/fields/SearchField.tsx) is a controlled native search input. Commit the IME draft once. Escape belongs to the IME first, then the caller, then a nonempty editable field, then its parent. Clearing restores input focus. Keep typing and clearing available while busy. Replace the leading icon with a spinner after 150 ms. The caller owns submission, debouncing, cancellation and results.
- Register shortcuts only in the owning page or local scope. SearchField never registers global keys. Supply a shortcut hint only for a working binding. Use [Kbd](../apps/workspace/src/ui/components/Kbd.tsx) for keyboard hints. Review #search-field.
- [Textarea](../apps/workspace/src/ui/fields/Textarea.tsx) uses native scrolling and four rows by default. Choose vertical for manual resizing, auto for content fitting between rows and maxRows (default eight), or none for fixed height. Never combine manual and automatic sizing. Use showCount with maxLength for UTF-16 code units, preserve external excess values and keep counters out of live regions. Review #textarea.

## Selection controls

- Use [Checkbox, Radio and RadioGroup](../apps/workspace/src/ui/choices/Choices.tsx) for independent flags and mutually exclusive form values respectively. Reserve switches for immediate on/off settings and segmented controls for switching views. Keep choices on the surrounding surface without individual cards.
- Use MD by default (16 px, 8 px label gap, 32 px target) or SM (14 px, 6 px gap, 28 px target). Keep the mark aligned to the first line of a regular 13/18 label. Use real, non-overlapping targets of at least 40 px on touch devices. Keep links and separate commands outside the label.
- Use a neutral primary mark. The caller derives a mixed checkbox from partial selection and owns the boolean submitted value. Small checks and minus marks may use bold weight. Use only the primary ring for selected radios. Draw the 2 px ring and 6 px dot concentrically in one coordinate system at both sizes. Verify rasterized spacing as well as layout bounds.
- Supply label, aria-label or aria-labelledby. Associate descriptions and nearby errors with their control, with one error for the whole radio group. Use a shared name on the group for native form validation and submission. Preserve Tab entry, Space, radio arrow navigation, disabled skipping and visible keyboard focus in forced colors. Review #checkbox and #radio in the development gallery.
- [Switch](../apps/workspace/src/ui/choices/Choices.tsx) applies a binary setting immediately. Use Checkbox for resource selection or a pending form choice. The SM and MD tracks are 28 × 16 and 32 × 18 px with 12 and 14 px thumbs and 2 px insets. Move the round thumb from inline start to end over 150 ms with ease out. Keep hover feedback brief. Use brand for the on track and neutral for off. Review #switch.
- [SegmentedControl](../apps/workspace/src/ui/choices/SegmentedControl.tsx) uses the radio group model for one persistent choice among typically two to five options. Use ButtonGroup for commands and ordinary RadioGroup for longer choices. Prefer content width by default or equal columns for a full row. Give icon-only options accessible names. Preserve switch and radio keyboard focus, Tab order and form behavior.
- Keep a single indicator per group and move it independently of labels over 180 ms. Recalculate its geometry after resizing. Use surface colors, preserve forced-color feedback and skip movement with reduced motion. Review #segmented-control in the gallery.

- [Slider](../apps/workspace/src/ui/choices/Slider.tsx) adjusts a single continuous or stepped value. Use standard with a label and aligned value or inline in a compact row. SM and MD use 3/4 px tracks, 12/14 px thumbs and 28/32 px control heights. Use Neutral fill and thumb. Keep thumb size and track thickness constant on hover, press, drag and release. Move the thumb and fill together without position easing. Preview on change and defer expensive work to commit. Preserve arrow keys, Home, End and vertical page scrolling.
- [FilterChip](../apps/workspace/src/ui/choices/FilterChip.tsx) toggles a filter with a pressed button or displays an applied filter with a separately named remove button. Use a neutral resting surface and Brand Soft for selected and removable filters. Keep the check mark and let the caller own selection. Use SM/MD heights of 24/28 px, wrap between chips and keep the close target visible beside truncated labels.
- Review #slider and #filter-chip in the gallery.

## Floating surfaces and hints

- [FloatingSurface](../apps/workspace/src/ui/floating/FloatingSurface.tsx) uses the approved Hairline + Shadow treatment with opaque Elevated, an 8 px radius, an inset 1 px divider and medium shadow. The content owns its padding and bounded [ScrollArea](../apps/workspace/src/ui/components/ScrollArea.tsx). Use the appropriate Base UI primitive for behavior.
- Mount the Portal with data-workspace-design so typography and theme follow the document without exporting design tokens globally. Spread floatingPosition on the Positioner for fixed placement, 6 px anchor spacing, 8 px viewport clearance, collision handling and the shared menu layer. Keep placement transforms intact. Fade opacity in over 120 ms and out over 80 ms. Release pointer hit testing on exit.
- [Tooltip](../apps/workspace/src/ui/floating/Tooltip.tsx) uses Dark Neutral in both themes. Add only short, noninteractive information to an independently named trigger. Use optional Kbd text only for a shortcut the caller supplies. The hint never registers keys. Prefer top, allow hover into the hint, show promptly on keyboard focus and dismiss on Escape, blur or activation. Group adjacent controls with TooltipProvider for quick handoffs after the initial 500 ms hover.
- Review the final surfaces in #floating-surface and #tooltip.

## Menus

- Use [Menu and ContextMenu](../apps/workspace/src/ui/floating/Menu.tsx) for short lists of commands. Share the same items across a named button and a scoped context target. Preserve native editing menus, support the context key and Shift + F10, and provide a visible button for touch. Never intercept right clicks globally.
- Use the same floating surface, positioning and opacity timing for both. Let the panel grow from 192 px within the viewport and scroll internally. Menu, ContextMenu and submenus use Compact. Keep 4 px of panel padding, 30 px minimum rows, 2 px gaps, 8 px horizontal insets and 6 px item radii. Extend hit areas across gaps, keep touch targets at least 40 px and leave about 4 px between panels. Review #menu and #context-menu.
- Align 16 px regular icons, 13 px wrapping labels, optional 12 px shortcut text and a trailing check or caret. Reserve the leading column only in panels with icons. Shortcuts are hints only. Label meaningful groups and use subtle separators sparingly.
- Highlight the current pointer or keyboard row with neutral fill. Keep the brand check on selected options, without moving text. Put destructive commands last, with danger text and a soft danger hover. Keep geometry stable during interaction.
- Radio items choose one value and dismiss by default. Checkboxes stay open for repeated changes. Control shared values in the caller or keep an uncontrolled panel mounted across dismissals. Use one submenu for a related branch. Rely on Base UI for directional keys, pointer travel and layered Escape handling.

## Popovers

- Use [Popover](../apps/workspace/src/ui/floating/Popover.tsx) for non-modal settings, filters and small edits anchored to a named button. Reserve Tooltip for hints, Menu for commands and simple choices, Dialog for focused tasks and Drawer for longer workflows.
- Reuse FloatingSurface with 16 px padding. Choose SM (240 px), MD (288 px default), LG (360 px) or a content-specific width. Prefer bottom/start and let Base UI flip, shift and constrain the panel to available space.
- Use an optional 14 px semibold title, caption description and named close action. Supply aria-label without a title. Group related controls in the body and use ActionRow in an optional footer. Keep 16 px between sections and 8 px within a group. Scroll the body independently, keeping the header and footer accessible. Allow the whole panel to scroll if height is extremely limited.
- The caller owns immediate settings or a draft copied on open and committed only on Apply. Use aria-expanded for the neutral open state. Keep any applied count separate from expansion.
- Open without a text caret on pointer input. Give keyboard users a clear starting control, allow Tab to leave and restore the trigger on dismissal unless another target took focus. Portal nested menus and hints in design scope. Let Escape dismiss the inner layer first. Review #popover in the development gallery.

## Interaction and review

Reuse [Workspace controls](../apps/workspace/src/ui/components/) and Base UI before adding primitives. Keep folder, upload and image behavior in the feature. Preserve native keyboard, touch and forced-color behavior. Check pointer focus, visible keyboard focus, Escape, long bilingual content, zoom and narrow widths.

- [ScrollArea](../apps/workspace/src/ui/components/ScrollArea.tsx) needs a bounded parent, a label and the appropriate axis. Its ref points to the native viewport for positioning and observers. Leave room for the overlaid track. Keep system scrollbars for touch and forced colors. Do not intercept wheel input or globally hide scrollbars.
- [NavigationProgress](../apps/workspace/src/ui/components/NavigationProgress.tsx) accepts the current page's pending state. The navigation owner must ignore stale completions. Reserve it for module changes and blocking page initialization. Use local feedback for thumbnails, previews, search, filters, folder browsing, transfers and refreshes. Use contained mode in a positioned preview.

Design and test the shared implementation in the [development gallery](../apps/workspace/src/ui-gallery/) at `/workspace/lab/ui/` before product integration. Use real components, local fixtures, stable links and isolated preferences. Verify both appearances, System changes and interaction states. Keep the gallery out of production builds.

Product pages still use [legacy tokens](../apps/workspace/src/styles/tokens/) through globals.scss. Keep these pages and legacy gallery samples unchanged until their migration is approved. Migrate each surface together with its portals and compare before and after. Retire legacy rules as their last consumers move. Do not extend both systems.
