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
- TextField, SearchField and Textarea share the confirmed Focus B treatment. Filled changes the background and reveals a reserved 1 px neutral edge. Outline strengthens its existing edge. Show errors through the field edge and nearby text. Keep visible keyboard focus and the forced-color outline. Never add an external dot for focus or error, including on pickers and textareas. Avoid glow, layout shifts and additional rings.
- [SearchField](../apps/workspace/src/ui/fields/SearchField.tsx) is a controlled native search input. Commit the IME draft once. Escape belongs to the IME first, then the caller, then a nonempty editable field, then its parent. Clearing restores input focus. Keep typing and clearing available while busy. Replace the leading icon with a spinner after 150 ms. The caller owns submission, debouncing, cancellation and results.
- Register shortcuts only in the owning page or local scope. SearchField never registers global keys. Supply a shortcut hint only for a working binding. Use [Kbd](../apps/workspace/src/ui/components/Kbd.tsx) for keyboard hints. Review #search-field.
- [Textarea](../apps/workspace/src/ui/fields/Textarea.tsx) uses native scrolling and four rows by default. Choose vertical for manual resizing, auto for content fitting between rows and maxRows (default eight), or none for fixed height. Never combine manual and automatic sizing. Use showCount with maxLength for UTF-16 code units, preserve external excess values and keep counters out of live regions. Review #textarea.

## Select

- Use [Select](../apps/workspace/src/ui/fields/Select.tsx) for one value from a fixed list. Keep short, visible choices in RadioGroup, frequent switches in SegmentedControl and command options in MenuRadioGroup. Reserve search or typed input for Combobox and hierarchy for a tree picker.
- Use Filled by default, Outline for a stronger boundary and Ghost for toolbars. Match TextField SM/MD (28/32 px, 13 px type, 14/16 px icons). Use Fill in forms and Content for a stable toolbar width. Reserve space for the longest label or placeholder and optional icon, cap the width and truncate only the trigger.
- Supply unique string values, text labels and optional icons or disabled states. Group related options under named, nonselectable headings. A null or unmatched value shows the placeholder, omits the form entry and fails an editable required field. An empty string is a valid explicit choice, satisfies required and submits unchanged. Read-only fields stay focusable and submit. Disabled fields do neither. Controlled callers own reset.
- Name the trigger through FieldFrame. Keep Focus B for fields and visible keyboard focus for Ghost. Open a non-modal listbox below the trigger using floatingPosition, with a 280 px height cap. Use Compact menu geometry, aligned icon columns, wrapping text and a trailing brand check independent of the current highlight. Preserve typeahead and arrow navigation. Enter confirms, Escape cancels navigation and restores focus. Inside a Popover, dismiss the list first and commit filter drafts only on Apply. Review #select and #popover.

## Combobox and Autocomplete

- Use [Combobox](../apps/workspace/src/ui/fields/Combobox.tsx) to search for one entity. A string ID, including an empty string, identifies the choice. Submit that ID once. Null means no choice and fails editable required fields. A null query displays the committed label. Typing, deleting text, highlighting and replacing results leave the choice intact. Confirm a row by click or Enter. Escape, blur or closing discards the draft. Only explicit clear removes the choice. Supply selectedOption for an initial ID outside the result window.
- Use Autocomplete for free text. Submit the text exactly as entered, even without a match. Suggestions insert editable labels. Escape and blur dismiss suggestions while retaining text. Offer suggestions on input or on focus. Clear returns focus to the input. Both fields follow FieldFrame for naming, errors, read-only and disabled behavior. The caller resets controlled values.
- Follow Filled or Outline and Focus B at SM/MD. Use the Select floating geometry and Compact rows. Keep the active row distinct from the trailing Combobox check. Emphasize a local substring lightly. External results retain caller order without refiltering. Use one polite status for progress, empty results or suggestion failure. Delay the visible spinner 150 ms. Keep request failures separate from field validation.
- Keep transport, debounce, cancellation and response ordering in the caller. Remove stale actions immediately. Keep composition text local until committed and give the IME priority over navigation, Enter and Escape. Keep focus in the input for arrow navigation, preserve editing shortcuts and let Tab leave. Inside a Popover, portal the list in design scope and dismiss it first. Changes remain in the filter draft until Apply. Review #combobox.

## MultiSelect

- Use [MultiSelect](../apps/workspace/src/ui/fields/MultiSelect.tsx) for continuous search and selection of several entities. Combobox picks one. Preserve unique string IDs in selection order and submit one field per ID. An empty collection submits no values and fails required validation. Keep selected labels across result changes and supply selectedOptions for initial IDs outside the window. The caller owns request ordering and creation.
- Adding clears the query and keeps the list open. Toggle a checked row or remove a chip without losing the query. Closing discards the search. Keep the Compact list in source order with trailing brand checks. Use Neutral Soft chips while editing and Brand Soft FilterChip for applied conditions. At maxSelected, show the count and block additions including creation. Preserve externally supplied values, search and removals.
- Arrows navigate and Enter confirms. Left at the start reaches chips for keyboard removal. On empty input, Backspace marks the last chip before a second deliberate press removes it. Escape cancels that mark first. Give composition and ordinary editing priority. In a Popover, keep suggestions in flow or dismiss the floating list before the parent. Apply commits the draft, cancel or dismissal discards it.
- Detached is the default. Anchor and observe the search field itself, 6 px from the list even when it covers chips below. Inline uses the entire editable container. Let floating lists flip and close when the anchor is clipped. Persistent results stay in flow. Review both layouts and the local TagPicker creation example at #multi-select.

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

## Dialogs

- Use [Dialog](../apps/workspace/src/ui/floating/Dialog.tsx) for a focused modal task. Use SM (360 px) for confirmations, MD (440 px default) for short forms, LG (560 px) for several fields and XL (720 px) for batch review. Constrain even custom widths to the dynamic viewport with 24 px clearance, 16 px on small screens and room for safe areas.
- Use opaque Elevated, a 12 px radius, inset divider, large shadow and 20 px padding. Pair a 16 px semibold title with an optional short description and named close action. Supply aria-label without a title. Space body groups 16 px apart and leave 20 px before the optional ActionRow. Scroll long bodies independently with header and footer visible. Allow whole-panel scrolling at very low heights.
- Use Base UI for modal focus, background isolation and scroll lock. Focus the editable field for explicit edits and select the current name on rename. Return to the trigger or set finalFocus to a surviving target such as the menu button. Keep child portals in design scope and dismiss the top layer first on Escape. Keep native form submission, multiline editing and IME composition intact.
- Use controlled ConfirmDialog for brief decisions. Name the action explicitly. For irreversible actions use alertdialog semantics, initial focus on Cancel, a danger button and no backdrop dismissal. The caller owns the draft, submission and recovery. Prevent repeated confirmation while pending, retain input on failure and offer an inline error and retry.
- Fade the panel and backdrop together over 150 ms in and 100 ms out. Respect reduced motion. Review #dialog and #confirm-dialog. Use the approved Dim backdrop for Dialog, ConfirmDialog and Drawer. Apply black at 28% in light mode and 45% in dark mode without blur.

## Drawers

- Use [Drawer](../apps/workspace/src/ui/floating/Drawer.tsx) for a temporary modal edit, management list or longer settings task. Keep short focused tasks in Dialog. Reserve a future non-modal Inspector for persistent work alongside the page.
- Open from the right by default or from the left. Choose SM (320 px), MD (400 px default), LG (480 px) or XL (640 px). Use full dynamic viewport height, square corners and opaque Elevated. Put the hairline and soft shadow only on the edge facing the workspace. Keep the page stationary.
- Use a 16 px title, optional description and named close button. Provide aria-label when omitting the title. Use 20 px insets, 16 px group gaps and subtle dividers. Scroll the body independently between the header and optional ActionRow footer. Allow whole-panel scrolling at very low heights. Use full width on phones, respect safe areas and keep actions reachable in landscape.
- Share Dialog’s focus containment, background isolation and scroll lock. Start on Close or the panel unless an edit requests a field. Return to the opener or a surviving target. Keep nested controls in scoped portals. Dismiss the top layer first on Escape. When a child dialog takes focus, dim only the drawer in addition to the existing page backdrop. Preserve the underlying scroll position and draft.
- Directional translation conveys the drawer’s origin. Enter over 200 ms with ease-out and exit over 160 ms with ease-in. Fade Dim in 150 ms and out 100 ms. Skip movement under reduced motion. Review #drawer.

## Feedback

- Let controls show their own state. Put invalid values and corrections in FieldFrame. Use [InlineNotice](../apps/workspace/src/ui/feedback/InlineNotice.tsx) for persistent local information, success, warnings and operation errors. Choose Plain for a short line and Subtle for a tinted section with an optional title and action. Keep static text quiet. Use status for changes and reserve alerts for urgent failures. Announce each result once.
- Use [Toast](../apps/workspace/src/ui/feedback/Toast.tsx) for brief results and at most one action such as Undo or Retry. Call show, update and dismiss by stable operation ID. Let the caller handle cancellation, retries and stale responses. Summarize a batch once and keep long-running work accessible elsewhere.
- Success and info last 3 s, warning 5 s, error and actionable messages 6 s by default. Loading and explicit duration 0 persist until updated or dismissed. Pause the affected item on hover, touch or focus. Pause the region while focused, hidden or blocked by a modal. Resume the remaining time. Keep actions and dismissal named and reachable via F6 and Tab.
- Stack up to three Elevated surfaces with 8 px gaps, newest at the bottom. Replace the oldest unfocused transient first. If all slots are protected, show returns null. Keep gaps click-through. Fade in over 150 ms and out over 120 ms, respecting reduced motion.
- Keep feedback inside the active modal portal. Suspend background notifications during Dialog or Drawer use. Show submission errors inline and announce success after close. Preserve editing focus, focus containment and layered Escape.
- Review #toast and #inline-notice in the development gallery. Toast uses Bottom Right on desktop with 24 px clearance. Center it at the bottom on narrow or touch screens. Leave at least 16 px on both sides and respect the safe area.

## Navigation

- Use [Tabs](../apps/workspace/src/ui/navigation/Tabs.tsx) for related panels in one task. Use stable values and a named list. Arrow keys and Home/End move focus. Activate on focus for lightweight panels or require Enter/Space for manual activation. Keep keyboard focus distinct from selection. Preserve mounted content only when needed. Use SegmentedControl for a setting.
- NavTabs uses a named nav and real links. Supply one current ID for aria-current. Handle only ordinary same-origin clicks in client navigation. Preserve modified clicks, downloads and native link actions.
- Underline uses 36 px items, 8 px gaps and one 2 px brand line per strip. Measure the active item in track coordinates. Ease position and width over 150 ms on selection changes. Place immediately on mount, reflow and reduced motion. Tabs and NavTabs share Content Width in #tabs. Cover the icon, label and count, excluding horizontal padding and gaps between items. Soft uses separate neutral surfaces, 32 px items and 4 px gaps.
- Keep 13 px medium labels on one line with optional 16 px icons and 12 px tabular counts, including zero. Reveal the active or focused item within its own horizontal viewport. Offer desktop arrows only on overflow and preserve touch scrolling.
- [Breadcrumb](../apps/workspace/src/ui/navigation/Breadcrumb.tsx) uses a named nav, an ordered path of stable IDs and a non-interactive current page. Measure intrinsic labels against available width. Keep the current name readable, retain the root and nearby parents where possible, and fold one contiguous range into a keyboard-accessible Compact menu in path order. Include the root there if necessary. Truncate visually while preserving full accessible text. Review #breadcrumb on resize and with long multilingual names.

### Sidebar navigation

- [SidebarNavigation](../apps/workspace/src/ui/navigation/SidebarNavigation.tsx) provides a named, scrolling nav. The caller owns the current destination, collapsed state and preferences. Use 248 px expanded and 56 px collapsed. Keep SidebarToggle in a fixed 48 px footer with an accessible name, aria-expanded and aria-controls. Restore the expanded scroll offset locally. Clip a stable column during the 180 ms ease-out width change and switch immediately for reduced motion.
- Use NavItem links with href and current for pages. Preserve native link gestures. Use buttons for actions. An active collapsed area can restore its section without claiming aria-current. Keep normal Tab order, visible focus and a reachable toggle when focused content disappears.
- Use 36 px rows with a 2 px gap, 18 px icons, 13 px navigation labels and optional 12 px tabular counts. Truncate long labels without shrinking icons or counts. Center rail items in 36 px squares, increasing targets on touch. Supply right-side Dark Neutral hints for icon-only items and truncated labels.
- Use NavGroup for static groups, NavSeparator between distinct responsibilities and NavSectionHeader for an optional disclosure and independent action. Replace detailed content with a single meaningful rail entry where appropriate. On mobile place expanded content in a left Drawer without a second footer. The caller dismisses after navigation.
- Keep the current item distinct from hover. Use Brand Soft with brand text and icon in both the directory and the rail. Review #sidebar-navigation. Legacy NavigationItem remains in product screens until a later integration and cleanup.

### Tree navigation

- Use [Tree](../apps/workspace/src/ui/navigation/Tree.tsx) for a single current location in a hierarchy. Supply stable node IDs, labels, optional icons, disabled state and children. The caller owns the current ID, expanded set, commands and move policy. Keep folder models, routing and writes outside the tree.
- TreeItem uses a 32 px row (40 px on touch), 14 px disclosure, 16 px icon and 13 px regular label. Reserve action space, truncate long names and show the full name in a Tooltip. Indent 14 px up to five steps while retaining the real accessible level. Use Brand Soft only on the current item, neutral hover and separate keyboard focus.
- Use one roving tree item. Up/Down and Home/End traverse visible rows. Right opens or enters a branch, Left closes it or goes to the parent. Enter activates. Clicking the caret changes only expansion. Double-click toggles a branch without duplicating activation. F2 requests rename and Shift+F10 opens the same actions as the trailing menu. Keep touch actions visible.
- Accept moves only after caller validation. Expand eligible targets after 550 ms, scroll within the viewport near its edges and clear pending feedback on cancellation. Offer a menu alternative to dragging. Use Clean indentation with no hierarchy lines in both navigation and pickers.

### Tree and folder pickers

- [TreePicker](../apps/workspace/src/ui/fields/TreePicker.tsx) controls a single value by ID. Give it a label, localized empty text and optional search labels. Use a reserved trailing check and Brand Soft for selection, independent of focus. Enter and Space select. Carets only expand or collapse.
- An unselectable node can receive focus and reveal children. Supply a localized reason for assistive technology and Tooltip. Disabled nodes cannot be activated or expanded. Keep commands and dragging in browsing trees.
- Reveal the selected path on entry within ScrollArea. Local search retains matching ancestors and the selected value. Clear it to restore the earlier expansion set. Down from SearchField enters the tree.
- Use [FolderPicker](../apps/workspace/src/ui/fields/FolderPicker.tsx) with a localized root. Embed it for moves, with the target path outside the scrollport. Use a FieldFrame and Popover for forms. A valid choice closes the popover and returns focus to the field.
- When the folder field is inside a confirmation Dialog, initialize a local draft on open. Only Done commits. Cancel, Escape and backdrop dismissal discard it. Dismiss the nested Popover first and return focus one layer at a time.
- Keep destination checks and operations with the caller. In #tree-picker, inline creation clears search, opens the parent and focuses the editor. Escape cancels editing first. Creating a directory selects it and survives cancelling a later move. Only the Move button commits the move.

### Pagination and append loading

- Use [Pagination](../apps/workspace/src/ui/navigation/Pagination.tsx) for known, one-based page counts. The caller owns the page and corrects it after filtering. Clamp only for display, hide empty pagination and ignore repeated requests for the current page. Numbered keeps both ends and the current page in seven or five slots. Show a single skipped number directly. Compact keeps the arrows and read-only page count in narrow containers or when explicitly requested.
- Use separate Ghost buttons with 4 px gaps, tabular digits and a visible keyboard outline. Mark the current page with aria-current. Use Brand Soft with brand text for the current number, consistent with Sidebar and Tree. Review both layouts in #pagination.
- [PaginationBar](../apps/workspace/src/ui/navigation/PaginationBar.tsx) derives the final inclusive range from total and page size. Show an optional localized count or range and an optional Ghost Select. The caller sets page sizes and the reset policy.
- Use [LoadMore](../apps/workspace/src/ui/feedback/LoadMore.tsx) for cursor-based lists. Keep existing items during loading and retries, announce only the append status and retain a focus target on completion. Callers own requests, cursor progression and appending. Never infer page numbers from cursors.

## Data display

- Use [Badge](../apps/workspace/src/ui/display/Badge.tsx) for short, noninteractive attributes. Prefer Neutral Soft. Reserve Solid for emphasis and Subtle for compact text. Use brand sparingly and info, success, warning or danger only for their meaning. SM and MD are 18 and 22 px high. Only counts use a full radius. Hide zero unless showZero is set and expose the full count above max.
- StatusDot pairs a static 6 or 8 px mark with ordinary text. Give an isolated dot an accessible name. Do not use it for focus or automatic announcements.
- Use [Tag](../apps/workspace/src/ui/display/Tag.tsx) for content metadata. Use plain text, an action button or a separate named removal control. Preserve the full label and show a Tooltip only on truncation. Keep editing chips in MultiSelect and applied filters in FilterChip.
- TagGroup wraps stable IDs in source order. Use maxVisible for a count limit and a +N Popover with a bounded ScrollArea. On removal, move focus to a surviving action or the group. Use Neutral Soft for all content tags, including dense rows and cards. Review #data-display.

### Lists

- Use [List and ListItem](../apps/workspace/src/ui/display/List.tsx) for ordinary content. Keep native list semantics and Tab order. The parent supplies the surface and any bounded ScrollArea. SM, MD (default) and LG rows start at 32, 40 and 52 px. Allow taller content and touch targets. Use 13 px names, 12 px descriptions and tabular metadata. Truncate with a hint only when clipped, or allow wrapping.
- Use a display row for read-only information, onClick for a button or href for a link. Keep the leading image decorative and metadata informational. Supply selection and trailing controls as siblings of the main target. The caller owns checked state, independent control availability and operations. Match selected Brand Soft to a real selection control. Keep the existing content while loading.
- Name the more button for its item. Share its commands with the primary target’s context menu. Reserve space even when hidden. Reveal on hover, focus and open menus, and keep it visible on touch.
- Compare Clean and Subtle Divider at #list across files, people, tasks and cards. Both use a 2 px gap. Only the Gallery adds an inset 1 px subtle line in that gap, omitting it beside selected and hovered actions. The choice remains open.

### Avatars

- [Avatar](../apps/workspace/src/ui/display/Avatar.tsx) uses the shared [account renderer](../packages/account/avatar.tsx), its original Amber artwork and AvatarImages candidates at 64, 256 and 512 px. XS through 2XL use 20, 24, 32, 40, 56 and 80 px. Default to MD Circle. Soft Square uses 12% corners. Square shows the full square.
- Reserve a neutral frame while loading. Use Amber for missing or failed images and the User icon only for explicit anonymous identities. Supply alt for an independent identity and omit it beside the same name. Put actions and focus on a named button or link.
- [AvatarGroup](../apps/workspace/src/ui/display/AvatarGroup.tsx) preserves member order. maxVisible counts people only. The separate +N opens remaining members in a scrollable Popover. Rows are read-only unless the caller provides a member action. Use Stacked with 20% overlap and a 2 px separator in the enclosing surface color (1 px at XS and SM). Keep focused members above their neighbors. Review #avatar.

### Tasks and capacity

- [ProgressBar](../apps/workspace/src/ui/feedback/Progress.tsx) describes one task with a name and external status text. Use 3, 5 (default) or 8 px. Keep percentages outside the rail. Clamp finite values to the scale. Treat invalid readings as empty. Update over 150 ms and snap at reset or completion. Key a new task by its identity.
- Indeterminate work has no numeric value. Use a single 30% segment, stationary for reduced motion. Keep the measured amount on failure. A completed transfer can still await confirmation. Reserve NavigationProgress for navigation.
- UsageBar is one meter. Show used then reserved, capped at the limit. Name actual amounts and available space separately. Leave unknown or invalid capacity to the caller. Combined occupancy gives warning at 80%, critical at 95% and full at 100%. A tone override is visual only. Use Compact in small summaries and Detailed where the reservation breakdown matters.
- Use Neutral for running tasks and normal usage. Preserve status colors independently. Review #progress for simulated uploads, confirmation, pause, retry and cancellation.

### Loading feedback

- Use [Spinner and LoadingState](../apps/workspace/src/ui/feedback/Loading.tsx) for short local waits. The decorative CircleNotch uses 12/14/16/20/24 px, secondary ink or the control's current color and an 800 ms linear rotation. Preserve existing icon slots. LoadingState presents one status with a localized label, inline or centered in its own region. Leave focus and other controls available.
- [useDelayedLoading](../apps/workspace/src/ui/feedback/useDelayedLoading.ts) delays the visual cue 150 ms by default. Use zero for immediate feedback. Clear it on completion without a minimum duration. Apply aria-busy and guard submissions immediately. The caller owns cancellation, stale responses, errors and retries.
- Reserve space immediately for known first-load layouts. Use Skeleton text within a line box, blocks with height or image ratio and circles at avatar size. Hide placeholders from assistive technology and mark the region busy. Show local images as soon as ready. Keep existing content during refresh and on failure, indicating work locally. Guard only actions that depend on fresh data.
- Skeleton uses Soft Pulse by default, varying opacity gently over 2 s. For a grouped layout animate only the containing placeholder. Stop pulse and spin under reduced motion. Keep navigation, measured tasks and appending distinct with NavigationProgress, ProgressBar and LoadMore.

### Content states

- [EmptyState, ErrorState and ResultState](../apps/workspace/src/ui/feedback/States.tsx) share a centered layout without a surface or fixed height. Choose the heading level for the host. Hide decorative media from assistive technology. Pair one primary action with at most one secondary action. Allow wrapping.
- Wait for a successful read before showing EmptyState. Use Illustrated for first use (pass the existing Prints for the gallery), Standard for empty folders or no matches and Compact for narrow areas. Offer to clear active filters when appropriate. Use Phosphor Regular for standard empty, error and result icons. Review #content-states.
- Use ErrorState for an unavailable region, with a plain explanation and a secondary retry button. The caller owns pending state, recovery, focus and stale results. Use a single live announcement when needed. Keep usable content during refresh failures with InlineNotice and during append failures with LoadMore. Confine a broken image to its original frame and validation errors to the field.
- Reserve ResultState for an independent outcome with a summary or next step. Use text alongside the success, info, warning, error or restricted icon. Give short actions local feedback or a Toast. Avoid duplicate notifications and internal diagnostics.

## Interaction and review

Reuse [Workspace controls](../apps/workspace/src/ui/components/) and Base UI before adding primitives. Keep folder, upload and image behavior in the feature. Preserve native keyboard, touch and forced-color behavior. Check pointer focus, visible keyboard focus, Escape, long bilingual content, zoom and narrow widths.

- [ScrollArea](../apps/workspace/src/ui/components/ScrollArea.tsx) needs a bounded parent, a label and the appropriate axis. Its ref points to the native viewport for positioning and observers. Leave room for the overlaid track. Keep system scrollbars for touch and forced colors. Do not intercept wheel input or globally hide scrollbars.
- [NavigationProgress](../apps/workspace/src/ui/components/NavigationProgress.tsx) accepts the current page's pending state. The navigation owner must ignore stale completions. Reserve it for module changes and blocking page initialization. Use local feedback for thumbnails, previews, search, filters, folder browsing, transfers and refreshes. Use contained mode in a positioned preview.

Design and test the shared implementation in the [development gallery](../apps/workspace/src/ui-gallery/) at `/workspace/lab/ui/` before product integration. Use real components, local fixtures, stable links and isolated preferences. Verify both appearances, System changes and interaction states. Keep the gallery out of production builds.

Product pages still use [legacy tokens](../apps/workspace/src/styles/tokens/) through globals.scss. Keep these pages and legacy gallery samples unchanged until their migration is approved. Migrate each surface together with its portals and compare before and after. Retire legacy rules as their last consumers move. Do not extend both systems.
