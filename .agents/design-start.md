# Start design

Start is a wallpaper-first workspace. Search is the primary control. Keep shortcuts and widgets compact and legible over plain backgrounds, bright images and dark images.

The [client](../apps/start/src/) owns `/start/`. Keep language and appearance local to Start. Retain the existing shortcut, widget and wallpaper storage keys and folder permissions.

## Appearance

[Start styles](../apps/start/src/styles/) own the document, semantic tokens, palettes and surfaces. Restore the device preferences on mount. Portals inherit the active document. System, Light and Dark are independent of the palette and wallpaper. Preserve the existing preference keys, including historical suffixes.

Frosted is the default material. Liquid uses SVG refraction on eligible visible surfaces with a Frosted fallback. Transparent avoids blur. Solid uses opaque surfaces. Keep contrast and focus visible in each material. Never import Main's visual controls or theme.

## Interaction

Use [Start UI](../apps/start/src/ui/) for buttons, acrylic fields, selection controls, pagers and overlays. Use SCSS Modules, Base UI for focus and interaction, Phosphor icons and Motion for transitions and selection. Preserve exit lifetimes, viewport collision handling and reduced motion. Keep the theme reveal in `apps/start/src/theme-reveal.ts`.

Use the shared combobox for filtered options. Weather owns city queries, composition and cancellation. The main search box owns provider suggestions. Reuse sortable handles and keyboard actions. Keep the [wallpaper library](../docs/wallpapers.md) separate from the fullscreen renderer. Close Settings before opening the library and restore focus on return.

## Review

Open the development Gallery at `/start/lab/ui/`. Use shareable sections such as `?section=overlays`. Show working components, source and actual consumers in the existing gallery. Check light and dark appearances, each material, keyboard navigation, constrained widths and heights, and a real wallpaper. Keep Gallery preferences isolated.
