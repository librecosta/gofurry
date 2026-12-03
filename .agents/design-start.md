# GoFurry Start Design

Start is a wallpaper-first browser workspace. Keep search dominant, tools compact and secondary, and popups legible against changing imagery. Use the existing Light and Dark palettes. Frosted is the default material. Liquid replaces eligible visible surfaces where supported and retains the Frosted fallback. Transparent uses dedicated contrast tokens.

## Ownership

- `apps/web/src/start/styles/` owns the Start document, semantic tokens, theme scopes and acrylic field recipe. The product document selects its stylesheet before paint. CSS variables inherit through the document body so Base UI portals receive the same appearance as the trigger.
- `apps/web/src/start/ui/` owns material bindings, icon buttons, acrylic inputs, segmented controls, radios, switches, popup and dialog surfaces, and status notices. Give domain controls their layout and labels in the consuming feature. Use Base UI for focus and interaction, Motion for entry, exit and selected indicators, and Phosphor for icons.
- `apps/web/src/start/preferences.tsx` owns Start theme, materials and other product preferences. Start retains its existing theme cookie and wallpaper storage keys. Locale routing and the browser color-scheme mechanism are shared infrastructure.
- Start styles and UI are independent of the main site. Keep web routing and document wiring outside reusable visual components where possible so the future extension can supply its own host and persistence.

## Gallery

Open `/lab/ui/start/` on the Vite development server. Inspect both themes, all three materials, keyboard states and nested overlays. The source and usage disclosures identify the shared components behind each example and list their product consumers. Preview settings apply within the Gallery session. Use the Available and Planned catalog to decide whether a new consumer can reuse an existing primitive.
