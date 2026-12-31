# Start design

Start is a wallpaper-first workspace. Search is the primary control. Keep shortcuts and widgets compact and legible over plain backgrounds, bright images and dark images.

The [client](../apps/start/src/) owns `/start/`. Keep language and appearance local to Start. Use the independent `gofurry.start.*` records for preferences, shortcuts, widgets, wallpapers and directory permissions. Ignore retired records without migrating or deleting them. Persist explicit edits only. Merge preference changes with the latest readable record.

## Appearance

[Start styles](../apps/start/src/styles/) own the document, semantic tokens, palettes and surfaces. The [HTML entry](../apps/start/index.html) restores the base appearance before paint. Keep its storage keys and system fallback consistent with the [preferences provider](../apps/start/src/preferences.tsx). Only typing mode may focus a native field before mount. Transfer the text and selection after composition ends and remove the early listeners when the workspace takes over. Portals inherit the active document. System, Light and Dark are independent of the palette and wallpaper. The [bootstrap](../apps/start/src/bootstrap.ts) and the mounted field share layout calculations and submit directly during the user's gesture.

Frosted is the default material. Liquid uses SVG refraction on eligible visible surfaces with a Frosted fallback. Transparent avoids blur. Solid uses opaque surfaces. Keep contrast and focus visible in each material. Never import Main's visual controls or theme.

## Desktop layout

[Workspace](../apps/start/src/workspace.tsx) measures the natural toolbar, logo and external engine list. [Desktop layout](../apps/start/src/desktop-layout.ts) combines these with viewport insets and resting widget dimensions. Only the resting clock occupies space in typing mode. Never feed hover, wake or popup animation bounds into shortcut pagination.

Keep the clock mounted during wake. Focus the native field synchronously and animate its reveal independently. The clock alone schedules local minute boundaries and resynchronizes on resume. Bottom search opens its lists upward.

Right-edge shortcut grids fill each column from top to bottom, starting at the right. Keep [cell placement and drop indexing](../apps/start/src/quick-layout.ts) inverse to each other. Preserve DOM order, stored order and page direction.

## Interaction

Use [Start UI](../apps/start/src/ui/) for buttons, acrylic fields, selection controls, pagers and overlays. Use SCSS Modules, Base UI for focus and interaction, Phosphor icons and Motion for transitions and selection. Preserve exit lifetimes, viewport collision handling and reduced motion. Keep the theme reveal in `apps/start/src/theme-reveal.ts`.

Use the shared combobox for filtered options. Weather owns city queries, composition and cancellation. The main search box owns provider suggestions. Reuse sortable handles and keyboard actions. Keep the [wallpaper library](../docs/wallpapers.md) separate from the fullscreen renderer. Close Settings before opening the library and restore focus on return.

Ship settings, quick access, city selection, local tools and Hub interfaces with Start. Mount their contents on interaction. Use system CJK fallback. Keep wallpaper management behind [DeferredPanel](../apps/start/src/ui/deferred-panel.tsx). Settings may warm its code, but only explicit library entry may request its list. Keep image processing and Liquid enhancements conditional. Queue visible Liquid bindings by surface across frames and preserve the original optics and widget settling delay.

## Review

Open the development Gallery at `/start/lab/ui/`. Use shareable sections such as `?section=overlays`. Show working components, source and actual consumers in the existing gallery. Check light and dark appearances, each material, keyboard navigation, constrained widths and heights, and a real wallpaper. Keep Gallery preferences isolated.

Use `/start/lab/ui/?section=minimal` for the bottom search and clock with a sample account. Add `&wake` for typing mode, `&12h` for a twelve-hour clock or `&lang=en` for English. Open preferences from the sample avatar to test other sizes and corners.
