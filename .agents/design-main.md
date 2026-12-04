# GoFurry Main Site Design

## Visual language

Neutral Editorial is a content-first design language for the international GoFurry site. Give catalog entries, profiles, yearbooks and articles clear titles, readable copy and scan-friendly metadata. Use neutral surfaces and spacing for hierarchy, with the density of an editorial directory. Start owns separate tokens, typography, visual components and appearance preferences.

Design the light theme first and preserve the same hierarchy in dark mode. The main site supports Light, Dark and System. Catalog routes continue to follow the system color scheme. The active product stylesheet is linked in the initial document, and main-site selectors are scoped to `html[data-product='main']`.

## Foundations

### Color and surfaces

- **Canvas** is the page background and the default for reading, lists and tables.
- **Soft surface** groups summaries and related content in a borderless panel.
- **Contextual field** uses the neutral hover / field fill to distinguish editable areas. Selected and keyboard focus each use a distinct treatment.
- **Floating** is the raised surface for menus and overlays. Reserve the floating shadow for this layer. Keep dividers for meaningful separation and borders for functional boundaries.

Primary controls use neutral ink and contrasting foregrounds. Use the link color for navigation and keyboard focus. Brand Orange and theme-specific Brand Ink identify GoFurry. Use Success, Warning, Danger, Info and Neutral foreground/surface pairs for feedback, with labels that communicate meaning alongside color.

### Typography and rhythm

Use locally hosted Inter Variable for Latin and Noto Sans SC Variable for Simplified Chinese, with system fallbacks. The English main document preloads the Latin Inter subset. The stylesheet uses Unicode ranges so the browser can request the glyph subsets used by the page. Use the system monospace token for identifiers, code and technical readings. Use tabular figures for aligned numeric values.

Use Display for the main editorial lead, H1–H3 for page hierarchy, Content Title for directory entries, Body for standard content and Reading for long-form prose. Use UI / List for dense rows, Metadata for supporting facts and Caption for attribution.

The spacing scale runs from 4 to 64 px. Use 4, 6 and 8 px radii for smaller elements, 12 px for grouped panels and Full for deliberate pill or circular shapes.

| Density | Use | Spacing guidance |
| --- | --- | --- |
| Compact | Directory lists, filters and metadata | Use 4–8 px for related items and 12 px between rows or groups. |
| Balanced | Default page sections, summaries and catalog groups | Use 12–16 px within a group and 24–32 px between groups. |
| Comfortable | Long-form reading and editorial leads | Use the Reading type role, 20–24 px for paragraph rhythm and 40–64 px between major sections. |

## Working with the system

Use CSS variables in feature SCSS Modules. [Main-site tokens](../apps/web/src/styles/tokens.scss) own exact values. [Theme rules](../apps/web/src/styles/themes.scss) select the palette, and the [appearance entry](../apps/web/src/styles/appearance.scss) loads the typefaces. Base UI, Motion and Phosphor are the shared technical foundations for accessible controls, motion and icons.

Open the [development Main UI Gallery](http://127.0.0.1:17320/lab/ui/main/) for color, type, spacing, radius and surface specimens. Colors opens by default. Every category has a shareable link such as `/lab/ui/main?section=typography`. The Light, Dark and System preview stays active across category changes during the visit. The component directory links to available foundations and lists planned component groups. Add specimens to their category in [`main-sections.tsx`](../apps/web/src/lab/ui/main-sections.tsx).
