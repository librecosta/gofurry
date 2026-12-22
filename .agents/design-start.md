# Start design

Start is a wallpaper-first workspace. Search is the primary control. Keep shortcuts and widgets compact and legible over plain backgrounds, bright images and dark images.

During migration, keep the original workspace as the reference. The [standalone client](../apps/start/src/) uses its own [styles](../apps/start/src/styles/) and [controls](../apps/start/src/ui/). Store only local appearance, language, homepage visibility and city preferences in `gofurry.start.preferences.v1`. Keep the center and sides empty until their features move.

## Appearance

[Start styles](../apps/web/src/start/styles/) own the document, semantic tokens, palettes and surfaces. SSR selects the style sheet and restores the palette and material before hydration. Portals inherit the active document. System, Light and Dark are independent of the palette and wallpaper. Preserve the existing preference keys, including historical suffixes.

Frosted is the default material. Liquid uses SVG refraction on eligible visible surfaces with a Frosted fallback. Transparent avoids blur. Solid uses opaque surfaces. Keep contrast and focus visible in each material. Never import Main's visual controls or theme.

## Interaction

Use [Start UI](../apps/web/src/start/ui/) for buttons, acrylic fields, selection controls, pagers and overlays. Use SCSS Modules, Base UI for focus and interaction, Phosphor icons and Motion for transitions and selection. Preserve exit lifetimes, viewport collision handling and reduced motion. Keep the theme reveal in `start/theme-reveal.ts`.

Use the shared combobox for filtered options. Weather owns city queries, composition and cancellation. The main search box owns provider suggestions. Reuse sortable handles and keyboard actions. Keep the [wallpaper library](../docs/wallpapers.md) separate from the fullscreen renderer. Close Settings before opening the library and restore focus on return.

## Review

Compare `/lab/ui/start` on Web with `/start/lab/ui/` on standalone Start. Both galleries are development-only. Use shareable sections such as `?section=overlays`. Show working components, source and actual consumers in the existing gallery. Check light and dark appearances, each material, keyboard navigation, constrained widths and heights, and a real wallpaper. Keep Gallery preferences isolated.
