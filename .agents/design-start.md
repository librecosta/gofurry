# GoFurry Start Design

Start is a wallpaper-first browser workspace. Keep search dominant, tools compact and secondary, and popups legible against changing imagery. Use semantic fills, text colors and focus indicators so controls stay legible over both the plain canvas and a wallpaper.

## Color and material

- Original preserves the default Start palette. Each curated theme defines a Light and Dark canvas, tint, selection tint, foreground and accent. The original tokens live in `apps/web/src/start/styles/_tokens.scss` and the additional palettes in `_color-themes.scss`. Read the source for values and use semantic variables in components.
- Settings → Basic → Color Theme selects the palette. Its `gf-start-color-theme-INTL` cookie is independent of System/Light/Dark, the material, and wallpaper storage. The server validates the preference and paints the enabled palette before hydration. Both the page and document-level portals inherit it.
- Settings → Advanced → Visual material persists independently in `gf-start-material-INTL`. Both cookie names retain their historical suffix so existing browser preferences stay available. Frosted is the default. Liquid uses SVG refraction on eligible, visible surfaces and falls back to Frosted when unsupported. Transparent uses a translucent fill with no blur on eligible workspace controls. Solid maps opaque surface, field, hover, selection and popup colors in `_solid-material.scss`, with backdrop blur disabled. SSR sets the material on the Start document so both the workspace and Base UI's document-level portals inherit the recipe. Wallpaper selection is independent of these changes.

## Ownership

- `apps/web/src/start/styles/` owns the Start document, semantic tokens, theme scopes and acrylic field recipe. The product document selects its stylesheet before paint. CSS variables inherit through the document body so Base UI portals receive the same appearance as the trigger.
- `apps/web/src/start/ui/` owns material bindings, buttons, acrylic fields, selection and navigation controls, popup and dialog surfaces, and feedback. Use Base UI for focus and interaction, Motion for entry, exit and selected indicators, and Phosphor for icons. Use SCSS Modules and share Sass recipes with `@use` where multiple modules need the same styling.
- Keep domain layout and labels in the consuming feature. The shared pager uses localized navigation labels and accepts a current page and page count. Featured wallpapers use numbered pagination for direct jumps. Local wallpapers and the widget library use compact pagination. Their queries and paging limits stay in each feature. The wallpaper card is shared by Featured and Local, with their media and pin actions supplied by the library panels.
- `apps/web/src/start/preferences.tsx` owns Start appearance, material and product preferences. Locale routing and the browser color-scheme mechanism provide shared infrastructure.
- Start styles and UI are independent of the main site. Keep web routing and document wiring outside reusable visual components where possible so the future extension can supply its own host and persistence.

## Interaction primitives

- `ui/overlays.tsx` uses one menu surface and item style for anchored menus and context menus. Attach a context menu to an item with contextual actions and keep those actions available through ordinary controls. Right-click outside item triggers keeps native browser behavior. On keyboard focus, Shift+F10 and the Menu key open the same actions. Use `KeyboardShortcut` to display an existing key binding.
- Use `StartTooltip` for short descriptions of icon controls. Leave the trigger's accessible name on the control. Use `useStartToast` for temporary confirmations or operation failures outside an inline status area. For clipboard actions, `CopyButton` keeps success and failure adjacent to the action and announces them without moving focus.
- Use `StartCombobox` when entering text filters a known choice list. Consumers supply filtered options and async status. Weather owns city queries and selection, including composition and cancellation. The Start search box owns provider suggestions and its search-specific navigation.
- Reuse the sortable list styles, handle, move buttons and `moveSortableItem` with Motion Reorder. The consumer owns drag constraints, scroll handling and persistence timing.

## Gallery

Open `/lab/ui/start/` on the Vite development server. Foundation opens by default, and the category navigation uses shareable links such as `/lab/ui/start?section=overlays`. The shared theme picker shows twelve palettes in six columns at normal widths and reflows in narrower spaces. Inspect both appearance modes, the four materials, keyboard states and nested overlays. The Gallery uses its own page, card and stage surfaces, with a local color-rich backdrop behind the material and workspace examples.

Each example links to its source, shows a usage snippet and identifies the product consumer or preview-only status. Add samples to their group in [`start-sections.tsx`](../apps/web/src/lab/ui/start-sections.tsx) and reuse actual controls and compositions. Gallery links that enter or leave the Start preview load the destination document so it initializes its own product stylesheet and preferences. Preview controls stay active across category changes, and each group's sample interactions are local to that view. Check the Available and Planned catalog when adding a component.
