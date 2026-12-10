# GoFurry Main Site Design

## Visual language

Neutral Editorial is a content-first design language for the international GoFurry site. Give catalog entries, profiles, yearbooks and articles clear titles, readable copy and scan-friendly metadata. Use neutral surfaces and spacing for hierarchy, with the density of an editorial directory. Start owns separate tokens, typography, visual components and appearance preferences.

Borderless surfaces are the default, not an absolute rule. Use borders only where they improve recognition, communicate a functional boundary, or provide meaningful separation. Prefer surface contrast, typography and spacing for visual hierarchy.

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

### Spatial Architecture

Use an open editorial layout with a shared page container and consistent horizontal alignment across the main site. Let each page organize its space according to its content. Discovery, Directory, Profile and Reading are reference patterns, not mandatory page templates. Avoid a persistent global sidebar.

Place a [PageContainer](../apps/web/src/main/ui/page-container.tsx) inside each full-width header, channel navigation, main content and footer region. It centers the available content up to `--page-content-max` (1600px), with minimum gutters of 16px below 768px, 24px from 768px and 32px from 1280px. Use `--page-column-gap` (24px) between columns and `--page-section-gap` (32px) between major regions. Center long-form Prose in the container using its existing `--reading-measure` (70ch).

Open [Layouts](http://127.0.0.1:17320/lab/ui/main?section=layouts) from the Gallery to inspect the four patterns at the actual browser width. Discovery combines asymmetric features and a responsive grid. Directory uses a 240px filter rail from 1024px and hides it below that width. Profile uses a 300px context rail from 1024px and places it below the primary column at narrower widths. Reading centers Prose inside PageContainer. The four patterns share Global Header and Global Footer. The Current channel and Current section controls preview channel navigation independently of the pattern. The toolbar reports the viewport, measured content width and actual side gutter, which grows once the content reaches its maximum.

### Main Site Shell

All main-site pages share one public shell. Individual pages own their content layout and domain-specific presentation. Retire superseded page frames and presentation styles instead of maintaining parallel layouts or compatibility wrappers.

[MainSiteShell](../apps/web/src/main/main-site-shell.tsx) owns the header, route-based channel navigation, content PageContainer, footer, navigation progress and document gauge. The document scrolls naturally. The flexible content region pushes the footer to the viewport bottom on short pages. Start, the DEV Gallery and diagnostics have separate layouts.

The locale comes from the URL. Use the current route's published alternate when changing languages and keep valid query and fragment state. Reset the Games keyset cursor when changing languages. Both home paths follow the same default-language prefix rules as the catalog.

Public catalog SSR reads the same content preference as the Main Site shell. A static pre-paint script reads the main appearance cookie and applies the palette before hydration. INTL persists the content preference independently. CN omits the preference control and always renders SFW. INTL defaults to SFW and refreshes the current page on a change, preserving business filters and clearing the former mode’s pagination. The main document shares one media policy across client navigation. Published Steam assets continue to use their source allowlist and validation. Links between Start and the main site open the destination's document so both products apply their own appearance and response policy.

### Global Header

The global masthead uses a stable charcoal surface independent of the reading theme. Content, channel navigation and floating panels follow the active page appearance.

Global navigation uses a bottom-edge brand indicator that expands from the center on hover. The current channel retains its indicator.

Global search queries available content across channels without requiring the reader to choose a search scope first.

The Home mega menu provides ecosystem navigation through a compact two-column structure. Add destinations according to actual product availability and reader needs.

Use [GlobalHeader](../apps/web/src/main/global-header.tsx) in the document scroll flow and align it with PageContainer. The desktop row is 64px high. Preserve the official 128 × 32px logo, the 32px gap to navigation, 14px navigation text, 24px channel gaps, 8px action gaps and 40px icon buttons. Below 768px, use a 56px logo and actions row above a 40px navigation row. The logo scales proportionally as space narrows.

The [masthead stylesheet](../apps/web/src/main/global-header.module.scss) owns its local palette. Background is `#27292D`, primary text `#F0F1F3`, secondary text `#C2C5CB`, field and hover surfaces `#363A40`, selected surface `#454951` and indicator `#E5583D`. Surface contrast defines the masthead's boundary with the page. Keep navigation labels at 500 weight in every state and use text color and the indicator for selection. The 3px indicator sits flush with the bottom edge, fills the interactive width and scales from its center over 200ms. Honor reduced motion and preserve visible keyboard focus.

[Global search](../apps/web/src/main/search/header-search.tsx) uses a 300 × 40px SearchField that can shrink on desktop. Mobile opens the field below the channel row. Results use the page's Floating surface and a roughly 400px panel. Each group pairs its heading with a compact directory link on the same row. Show up to four entries per group, with 32px site logos and 64px game covers. Separate the groups with dividers and link to the localized `/search?q=…` page in the footer. Debounce committed input by 250ms, abort outdated requests, and keep arrow-key selection in the field in visual order. Enter follows the selected option or opens the results page. Escape dismisses suggestions. The same-origin `/search/suggestions` endpoint uses the deployed region, the requested URL locale, and the public directory readers scoped to the current content mode. Sites uses `page_size` and Games uses `limit`. The endpoint sends each group as a separate JSON line as soon as its query finishes. The results page reads up to 12 entries per channel before sending readers to the directories.

The 280px Preferences popover uses SegmentedControl for Appearance, Language and, in INTL, Content preference. SFW is the default. Gallery controls use independent preview state.

The [Home mega menu](../apps/web/src/main/home-mega-menu.tsx) overlays the page without moving it. Use the page's Soft Surface (`#F5F5F6` light, `#222428` dark) and 20px vertical padding. A functional divider sits between the 200px category rail and the full-width responsive destination grid. Keep a 24px gap between the columns and 40px category rows with an icon, label and selected fill. Desktop hover opens after about 150ms. Arrow Down on Home opens the menu for keyboard users. Home remains a native homepage link. The panel clips vertically and fades over 200ms. On mobile, use the Home arrow to open the menu and place category tabs above the single-column destination list. Search, Preferences and the mega menu are mutually exclusive. Sites and Games remain direct header navigation.

### Channel Navigation

Channel navigation belongs to the content canvas. Keep it visually subordinate to the global masthead, using open text navigation and a restrained neutral indicator for the current section.

Place [ChannelNavigation](../apps/web/src/main/channel-navigation.tsx) directly below Global Header and pass the active pathname. Its PageNav row is 48px high with 14px text at 500 weight and 24px between links. Selection changes text color and reveals a 2px neutral indicator with a short fade. Hover changes text color. Keep the links on one row at mobile widths. Sites offers Overview, Directory and Yearbook. Games adds Collections. Channel reports highlight Yearbook. Profiles and individual Site yearbooks highlight Directory. Collection details highlight Collections. Home, global search and footer information pages omit the row. The shared locale path helper keeps the deployment's default language unprefixed and adds the alternate language prefix.

Place Games actions at the trailing edge of the same 48px row. Random Game uses the compact ghost Button with a Shuffle icon and label. Below 600px it uses the shared square IconButton dimensions and keeps its accessible name. In a channel container narrower than 288px, tighten the navigation gaps and allow its links to scroll horizontally while the action stays in view. Keep the same action, progress and retry behavior at every width, including current-game exclusion on profiles.

### Global Footer

The global footer closes the page with a quiet, theme-aware soft surface. Organize real destinations into concise groups and expand them only as the product grows.

Place [GlobalFooter](../apps/web/src/main/global-footer.tsx) 48px after the content. Use Soft Surface (`#F5F5F6` light, `#222428` dark) with 24px top padding, 12px bottom padding and 32px column gaps. From 1024px, the brand column sits to the left of Information and Legal. Below 1024px, dedicate the first row to the brand, with the logo and introduction on the left and community links on the right. Let the brand row wrap when space is limited. Keep Information and Legal side by side below it.

Use the official GoFurry horizontal logo and a short product introduction. Place community links below it on desktop. Use the shared IconLink and Tooltip with 32px actions, 20px Phosphor icons, 8px gaps, Text Secondary and a neutral hover fill. Show the GoFurry GitHub project and QQ group in both regions. INTL also shows GoFurry on Telegram and LibreCosta on X.

Use 14px / 600 group headings and 14px / 400 entries. Information links to About (`/about`), Advertising (`/advertising`) and Contact (`/contact`). Legal links to Terms of Service (`/terms`), Privacy Policy (`/privacy`) and Legal Notice (`/legal`). The footer and information layout use the same localized Router links. Within the Main Shell, use a 208px desktop rail with a thin line marking the current page. Move the two navigation groups above the page title on narrow screens. About uses the GoFurry wordmark, soft category surfaces for product links, and open sections divided by hairlines. About, Advertising and Contact are indexable. Advertising uses static house artwork to illustrate the placements and creative sizes that the Web currently renders. Contact and Advertising share the official email and copy feedback. Contact uses the same regional community destinations as the footer. Legal documents reuse Prose at the reading measure, a fixed content date and a compact table of contents with section anchors. The Terms draft appears only with a loopback canonical origin and retains `noindex`. Public deployments and unfinished legal pages use the preparation notice and `noindex` until the text is approved. Information pages do not request or track ad delivery.

Start the 13px copyright row 16px below the columns and 12px below its divider. Align `© 2026 GoFurry · Explore the Furry World.` with the regional attribution link at the opposite end. In later calendar years, display `2026–YYYY`. Keep the English slogan across languages. INTL links LibreCosta to `https://librecosta.com/`. CN links the company name to `https://librecosta.cn/`. Allow both ends to wrap on narrow screens.

In CN, place the ICP number and public security icon and number at opposite ends of a 12px row, 8px below the copyright, using the same alignment and a single shared divider above both rows. Read the approved numbers, local icon and official lookup URLs from [shared deployment filing data](../apps/web/src/deployment-filings.ts). Use records for the deployed domain and operator. Layouts shows explicit pending labels, and the public footer renders confirmed records. INTL omits the filing row.

### Navigation Progress

The [NavigationProgressBar](../apps/web/src/main/ui/navigation-progress-bar.tsx) sits above the route outlet and its error boundaries. It is fixed at the viewport top, uses a 3px `--brand-navigation` fill (`#E5583D`), and waits 150ms before appearing. Motion advances the fill during a pending location change, then completes and fades once the navigation settles. Reduced motion uses a steady fill and immediate dismissal.

Use this for router-driven navigation. Background queries, route preloads, theme changes and full-document link visits do not drive the bar. Full-document links continue to use normal browser loading behavior. [Feedback](http://127.0.0.1:17320/lab/ui/main?section=feedback) demonstrates the component with a delayed DEV Gallery loader.

### Scrolling

The main document mounts one [DocumentScrollGauge](../apps/web/src/main/ui/document-scroll-gauge.tsx). It reads native document scroll, tracks changes to document height and preserves router scroll restoration. The short bottom-right track fills top to bottom. Click to seek, drag for immediate movement, or use arrows, Page Up, Page Down, Home and End. Reduced motion makes seeks and progress tracking immediate. The gauge appears only when there is vertical scroll travel, and the native document scrollbar remains available until the gauge initializes.

Use the [internal scrollbar recipe](../apps/web/src/styles/_scrollbar.scss) on bounded regions such as dialogs, menus and textareas. Set overflow on the region itself and keep its native scrolling and keyboard behavior.

The document gauge adapts the [TuneShape Vertical Scroll Gauge](https://github.com/gofurry/TuneShape/tree/06c1fd3bddf8ff0eddd1b443dc295d0fc9ec71ca/effects/src). The [MIT notice](../apps/web/src/main/ui/TuneShape.LICENSE.txt) accompanies the adaptation.

### Actions

Use the [main-site action primitives](../apps/web/src/main/ui/actions.tsx). Button offers Primary, Secondary, Ghost and Danger with Compact, Default and Large sizes. Give icon-only actions an accessible name and use the pressed state for toggles. Links retain native anchor behavior.

> Use native underlines for prose and long content, contracting underlines for primary section actions, and directional reveal underlines for standalone short links.

Use Body (`Link` or Prose) for inline reading links. Use Section (`variant="section"`) for a section's primary destination, including View all and other `SectionHeader` actions. Its 1px underline contracts to 62% over 180ms. Use Footer (`variant="footer"`) for standalone resources, secondary destinations and news headlines across Home, Sites and Games. Its 220ms directional underline appears on hover or keyboard focus. Draw it beneath the label and keep icons outside it. Cards, media rows, genre tiles, buttons, tabs, choices and pagination use their own color, surface or selection feedback. Compare the three text treatments in [Actions](http://127.0.0.1:17320/lab/ui/main?section=actions).

The underline motion adapts Tool4Furry's [editorial action](https://github.com/librecosta/tool4furry/blob/master/src/styles/_editorial-link.scss) and [footer styles](https://github.com/librecosta/tool4furry/blob/master/src/components/site/SiteFooter.module.scss). See the [BSD notice](../apps/web/public/License/tool4furry-editorial-links.txt).

### Input fields

Use [TextField, SearchField and Textarea](../apps/web/src/main/ui/fields.tsx) for native text editing. Use [SelectField and ComboboxField](../apps/web/src/main/ui/picker-fields.tsx) for choices. Field sizes share the Compact, Default and Large control tokens. Keep the label visible and associate descriptions and errors with the control. SearchField keeps its query in the caller and publishes composed text after the IME commits it. ComboboxField uses Base UI filtering by default and accepts a caller-managed query and results for asynchronous search.

The [field surface recipe](../apps/web/src/styles/_field-surface.scss) uses a neutral fill on the canvas. Set `data-field-surface="soft"` on a soft panel or `data-field-surface="floating"` on a floating panel to adapt its field colors. Validation uses the danger surface and linked error text. The [main-site native input rules](../apps/web/src/styles/_native-inputs.scss) own text selection, placeholder, caret, autofill and textarea resize styling.

Input focus is expressed through distinct surface fills and the caret, without decorative outlines, inset edges, underlines or glow effects. Preserve system focus indicators in forced-colors mode.

### Choices

Use the [main-site choice primitives](../apps/web/src/main/ui/choices.tsx) for checks, exclusive choices, binary settings and numeric ranges. Provide visible labels. Use an indeterminate Checkbox to summarize a partially selected group. Use RadioGroup when the options benefit from a vertical list and SegmentedControl when a short set of peer views fits side by side. Selection uses a neutral fill with a check, dot or concise label. Switch and Slider use opaque thumbs. The slider can display its formatted value next to the label. Keep a single keyboard focus indicator and honor reduced motion for the segmented selection.

Use FilterChip for compact filters. Keep selection state in the caller and group related filters under an accessible name. Use the removable variant for applied filters with a named remove action.

### Navigation

Use the [main-site navigation primitives](../apps/web/src/main/ui/navigation.tsx). Use PageNav links for real destinations and Base UI Tabs for local content panels. Editorial and Channel use a text-color change on hover and emphasize the current item with an underline. Soft uses a surface for hover and selection. Pair each tab with its panel, and identify the current page in navigation links and breadcrumbs.

Use Numbered pagination when readers need direct access to the first, last or nearby pages. Use Compact when space is limited or when moving one page at a time is sufficient. The caller owns the current page and its data. For cursor-backed lists, use the shared Button for Load More and reflect the existing loading and end-of-list states.

### Overlays

Use [DropdownMenu, Popover and Tooltip](../apps/web/src/main/ui/overlays.tsx) for anchored overlays. Menu, Select and Combobox share the Floating surface, shadow and option states. Use Popover for a short explanation or a small set of inputs. Keep tooltip text optional to understanding the action and give icon triggers their own accessible names.

Compact Select triggers size to the longest label, including the placeholder. The popup accounts for the selected check and item padding. Long labels truncate at the available width and retain their accessible names.

Use [Dialog and Sheet](../apps/web/src/main/ui/dialogs.tsx) for modal tasks. Use ConfirmDialog for an explicit decision. Dialog and Sheet share a backdrop, focus restoration, a bounded scroll region and right-aligned footer actions. Keep nested overlays in Base UI portals so they stay above their parent surface. The main tokens place the document gauge below anchored popups, then the modal layer and its backdrop and content, and finally tooltip and toast layers. Each modal portal establishes its own stacking context for nested content.

### Feedback

Use the [Main Document Toast provider](../apps/web/src/routes/__root.tsx) for the success or failure of one action. Keep existing content in view when a refresh or discovery request fails. Use [InlineNotice](../apps/web/src/main/ui/feedback.tsx) for problems that belong beside content, inline feedback for field validation, and a retry in place for pagination and incremental loading. Use the same Toast API in the Gallery.

Use Progress for a known percentage, Spinner for an unknown wait and Skeleton when the loaded structure is known. Size skeletons to the eventual content. Use EmptyState or ErrorState with a short explanation and a recovery action when one is available.

### Editorial content and media

[Games Overview](../apps/web/src/games/overview.tsx) pairs a three-part content column with a one-part supporting rail. Align the Showcase and Trending at the top and let each column flow independently. The main column follows with Recently Released, Recently Added, Free to Play, Special Offers and Browse by Genre. Discovery grids use four horizontal cards in wide containers, three in intermediate containers and two in narrow containers. The rail follows Trending with the Compact advertisement, Coming Soon, collection entries, thumbnail-led Game Updates and resource links. When the columns collapse, place Trending after the Showcase and the advertisement and Coming Soon after Recently Released so that both discovery lists remain near the top. Use full content width for Steam Rankings below the combined discovery flow.

[Game cards](http://127.0.0.1:17320/lab/ui/main?section=game-cards) share published artwork, linked titles and taxonomy labels. Landscape cards use 460:215, portrait cards use 2:3 and compact rows align optional ranks and numerical values. A soft genre tag marks the primary genre. Only the scene's relevant date, heat, free or offer information appears. Showcase uses a readable gradient and eight-second transitions with manual navigation, hover pause, visibility pause and reduced-motion support. Paid slides display Sponsored.

[Collection cards](http://127.0.0.1:17320/lab/ui/main?section=collection-cards) use a 2:1 artwork area with up to three equal tiles. Prefer portrait artwork for a collage and the landscape cover for a single tile. Use the shared media fallback when no artwork is available. Link the open card as a unit and place the visible member count beside the title above the optional two-line summary. A collection grid fits four, three, two or one cards to the available width.

The [Collections page](../apps/web/src/games/collections.tsx) shares the Gallery card grid. Keep a compact heading above the search, result count, and sort controls. Let the toolbar wrap on narrow screens. Append with one row of 2:1 skeletons during longer requests. Keep loaded cards visible when a request fails and offer a retry at the point of failure.

[Collection Detail](../apps/web/src/games/collection-detail.tsx) opens on Timeline. Use a compact heading with a return link, name, visible game count and description above Editorial tabs. The Editorial view uses ordinary horizontal GameCards in collection order. The [Timelines Gallery](http://127.0.0.1:17320/lab/ui/main?section=timelines) and detail page share the release sequence. Keep DOM and focus order chronological as the layout changes from three columns to two and one. Align horizontal dashes with the middle of the 460:215 covers and keep vertical dashes centered in the column. Flow the dashes toward the next item and hold them still for reduced motion. Use ordinary grids for undated sections. Show one `TimelineMarker` using the API's UTC date when both past and planned releases are present. The timeline GameCard uses release precision and genres, then a two-line title and an optional two-line summary.

The [Sites overview](../apps/web/src/navigation/overview.tsx) uses an open header and a 24px gap between its discovery column and a 320–400px supporting column on wide viewports. The supporting column holds one compact advertisement, the weekly ranking and random discovery. Stack both columns in document order at smaller widths. Keep all eight category tiles, including zero counts. Use soft identity cards with 64px logos for ordered editor picks and open cards for recent sites. Align card footers along the bottom of each grid row. Apply categorical colors to category icons and overview tags by stable code. Ranked rows show the position, linked site identity and heat score. The random pick retains its outbound link. The [Editorial Gallery](http://127.0.0.1:17320/lab/ui/main?section=editorial) uses the actual cards and rows with published discovery data.

Sites channel picks are independently ordered through Admin. Weekly rank and first publication determine Trending and Recently added independently. Random Discovery displays one site before and after Shuffle. The query prefers sites outside both the previous result and the other visible sections.

The Sites directory uses a 240px filter rail from 1024px and shares the result column with the search field. Display one mobile column, two tablet columns and up to four desktop columns. Use open cards with linked 48px logos, two-line summaries and aligned footers. Dates and heat scores follow the effective sort. The Editorial Gallery includes the published directory card and its loading skeleton.

Load 32 sites per directory request through the public cursor contract. Browse by weekly heat by default and use relevance when a keyword is present. Keep explicit sort choices in the URL, including links to the latest additions. Weekly heat falls back to publication date when the snapshot is unavailable. Append when the end marker comes within 300px of the viewport and show a single responsive skeleton row for slower requests. Keep existing results on failure. Offer Retry for unavailable requests and refresh for stale cursors. Use standard labeled checkboxes for categories on desktop and in the filter dialog. Filters live in the URL, and history entries keep the page depth and position for return trips from a site profile.

[Games Directory](../apps/web/src/games/directory.tsx) uses a 280px rail from 1024px. Use the shared Horizontal Game Card with two to four columns based on result width. Keep the result count and sorting near search. Match loading skeletons to the card proportions and restore loaded depth and scroll when returning from a game.

Both directories place the title and a single 3:1 advertisement above the sticky filter panel. The advertisement scrolls with the document. Below 1024px, put it between the title and search, with 4:1 artwork from 768px and 3:1 artwork on phones. Open the filter panel with the shared Filters / 筛选条件 heading and Reset / 重置 action. Keep Categories / 分类 as a Sites filter group.

Directory filter chips use neutral surfaces before selection. A chip with a registered palette uses its categorical surface and text on selection with unchanged width. Other chips retain the neutral check. Use the fixed genre palette for Games and the registered tag palette for Sites. On Games Directory, open Core genres, Character form and Play modes by default. Keep the remaining taxonomy groups collapsible and show their active counts.

Show applied filters as removable chips below the result count and sort controls at every width. Use Clear filters / 清除筛选 for the results action. Hide the row when empty. Reset and Clear filters preserve the keyword and sort and return to the first results batch. Desktop edits apply immediately. Mobile Reset clears the dialog draft, and Apply filters commits it. Keep the footer actions visible while scrolling.

Public discovery uses `GET /api/v1/sites/discovery` for the first render and `GET /api/v1/sites/random` for subsequent batches. Authorized editors read and replace ordered Site references through `GET` and `PUT /internal/v1/ops/sites/features`. Each successful replacement advances the revision and records a `site.feature` receipt for `sites`. Unpublished selections remain visible to editors.

The [Site Profile](../apps/web/src/catalog/site-profile.tsx) starts with a directory breadcrumb and a compact identity. Let the summary fill the identity text column and render About with `Prose width="available"`. Place About, attributed observations and related sites in the main column. Start the secondary column with the single house ad, followed by site information, statistics and yearbook editions. Below 1024px, move the ad directly below the identity. Use 4:1 artwork at tablet widths and 3:1 elsewhere. Display alternate addresses in their editorial order, as native tracked links when the site permits visits or as text for historical reference.

The profile identity, Directory cards and global search share a [semantic operating status](../apps/web/src/navigation/site-operating.tsx). Active needs no public badge. Suspended uses Warning, read-only uses Info, and closed uses Neutral. Use Visit archive for read-only outbound links and View profile on Directory cards without a permitted visit. Closed profiles keep their domain and date-stamped historical observations. The Directory uses the same single-choice operating filter in the desktop sidebar and small-screen filter dialog. Its default Available option includes active and read-only Sites.

Site information shows confirmed website languages as Directory filters. Access and registration conditions use separate soft Status tags. Use Success for public viewing and open registration, Warning for sign-in and restricted content, and Danger for invite-only or closed registration. Official links use the shared external link style and remain available on public profiles for all operating statuses.

Use the reviewed Site detail projection for the first-publication date. Site statistics combines the published seven-day popularity score with cumulative detail views and outbound clicks from the retained daily GoFurry counters. Show real counts, including zero and weekly +0, when counting is configured or recorded history exists. Heat uses the existing snapshot eligibility. Put the seven-day date range and UTC in the heading. The daily interaction records have no age-based pruning.

Show HTTP and TLS values separately from observation dates. When a verified TLS version is known, display the version as the value. Apply semantic text color to recently observed HTTP responses and confirmed TLS versions. Use neutral text for historical results and verified TLS with no recorded version. Show passive detection categories as categorical tags and reveal their dates, confidence and sources in a compact Striped table. Keep missing first-observation dates explicit and link persisted public yearbook editions. Editorial shows the identity and yearbook cover. Data display includes the shared statistics, observation panel and Table variants.

### Site Yearbooks

Channel yearbooks use the Main Shell with a year selector, UTC cutoff, headline statistics, monthly trends and observation coverage. Show future periods as unavailable and list coarse release dates separately from monthly counts. The Sites channel calendar shows distinct Sites per UTC day, supports pointer and keyboard inspection, and distinguishes zero recorded observations from future dates.

The [Site Yearbook](../apps/web/src/yearbook/page.tsx) uses a compact year cover and archived name. A published edition shows its publication date and revision. A current edition shows its update date and In progress state, uses Latest observations in the article and contents, and marks dates beyond its snapshot cutoff as faint outlines. Coverage statistics include only dates through the cutoff. Site Profile gives the cover to the latest edition and shows the current edition's status and update date. Place the review, Coverage Calendar, recorded Timeline and Compact Striped Table in the 70% main column. Place the single 3:1 house ad, sticky contents, archive information and scope in the right column. Below 1024px, put the ad below the identity with 4:1 artwork on tablets and 3:1 below 768px. Keep the contents in the document flow on smaller screens.

Use [Coverage Calendar and Timeline](../apps/web/src/main/ui/archive.tsx) for dated evidence. The calendar aligns weekdays and uses a warm observed fill and neutral unknown fill. The calendar changes from six to four, three and two columns. Show month totals, allow date inspection with a pointer or arrow keys, and keep source and gap details in a disclosure. Label timeline changes by type and give observations their actual confirmation date. The Archived name stays with the published revision. Show a current name separately when it differs. The [Archives Gallery](http://127.0.0.1:17320/lab/ui/main?section=archives) shows the shared calendar, timeline and year-end table together.

Coverage details pair the annual recorded-day proportion with missing dates grouped by month and sources grouped by host. Keep the scope count and regions tied to each collection capability. Explain unknown days and UTC next to the calendar. In the monthly Timeline, show material changes first and disclose routine technical observations. Combine matching public events at the same detection time while preserving each source's evidence and the original record count. Keep evidence controls in place and reveal compact facts below the event or across a full table row. Expanded table rows do not affect the data stripes.

Use [SectionHeader](../apps/web/src/main/ui/editorial.tsx) to introduce a section. Editorial uses the H2 type role with 16px of space before its content. Compact uses H3 with 12px of space. Set the semantic heading level to fit the page outline. Add a short description or a shared editorial action link where it helps navigation. Use the divider when it separates the heading from a dense list.

Use OpenMediaCard for artwork and copy on the canvas, SoftIdentityCard for a logo and related identity information on a soft surface, and HorizontalMediaRow for compact related content. Let titles wrap. Omit unavailable summaries and metadata. Use Metadata for concise sources, formatted dates and categories, and pass ISO values for semantic time elements. Use NewsList for compact headlines with a source and publication date. Add an excerpt or thumbnail where it helps the reader decide what to open. Consumers supply the copy, dates, destinations and domain-specific layouts.

Use [MediaFrame](../apps/web/src/main/ui/media-frame.tsx) to reserve space at 460:215, 16:9, 2:3 or 1:1. Choose the aspect ratio, fit and crop position for the content. Use Contain for logos to preserve the whole mark. Provide meaningful alt text for informative media and empty alt text for decorative media next to equivalent copy. Localize missing and failed image labels. The frame uses Skeleton during loading and EmptyState for absent or unreadable media.

### Advertising & Banners

Advertisements are clearly labeled image placements for relevant furry businesses, creators, services and GoFurry products. Preserve the supplied creative and keep homepage placements occupied by a house ad when commercial creative is unavailable.

Banners are editorial discovery surfaces that link readers to content across channels and products. Keep editorial recommendations independent of advertising placements.

Use [Advertisement](../apps/web/src/main/ui/linked-media.tsx) with Portrait (4:5, 800 × 1000px) in the desktop lead rail, Compact (3:1, 1080 × 360px) at the top of a mobile page and Wide (4:1, 1200 × 300px) in horizontal placements. The linked image uses an 8px radius and preserves the full creative. Pass a meaningful description for the link. One 12px AD or 广告 label sits 8px inside the selected corner, bottom right by default. It uses white text over a translucent dark fill, a 4px radius and 2px vertical by 6px horizontal padding. Placement delivery uses the regional Advertising API. Keep the labeled GoFurry Start house creative for open inventory or failed commercial images. Animated creatives honor reduced motion with the stored still frame. Both creatives use the same placement ratio.

Use Banner with the image's original width and height, a meaningful description and its destination. The page owns the displayed width. Banner preserves the full artwork and keeps the destination and reserved space available if the image fails to load. The creative itself can supply editorial copy.

### Homepage discovery

The [homepage lead](../apps/web/src/home/homepage.tsx) begins 20px below the masthead inside the public shell's PageContainer. Keep 24px between columns. From 1280px it uses a 184–224px ad and discovery rail, a fluid feature and a 320–400px trending and recent column. From 768px it uses the rail and feature. Below 768px use Compact Advertisement, the 16:9 feature and Daily Discovery in that order. The same layout is used for commercial and house creative.

Use [BannerCarousel](../apps/web/src/main/ui/banner-carousel.tsx) for the single homepage editorial feature. Supply 8:3 desktop artwork and a compact alternative for smaller screens. Keep copy within the crop-safe area. The renderer adapts the [LibreCosta About Practice liquid carousel](https://github.com/librecosta/website/blob/1ed8ff06f207bf60ed32e72263e2c48b8a62077a/src/components/about/practice-liquid.ts). Motion drives the 1.6-second refraction, with a Canvas 2D fallback and snapshots for interrupted transitions. At rest, the linked responsive Banner supplies the image. See the [TuneShape MIT notice](../apps/web/public/License/tuneshape-liquid-carousel.txt) and [LibreCosta Website BSD notice](../apps/web/public/License/librecosta-website.txt).

### Games Overview components

Use [GameCard](../apps/web/src/games/game-card.tsx) for open 460:215 cards, compact media rows and 2:3 portrait cards. Horizontal cards place the title, genres and storefronts, then runtime platforms and the lane's relevant fact on distinct rows. In narrow discount cards, keep the discount and original price together above the sale price. Use a categorical Tag for the primary genre on horizontal and portrait cards and plain text for the secondary genre. Compact rows and Showcase use plain genre text. Omit unavailable classification and leave the 70 feature tags on their existing treatment. Check the [Game cards Gallery](http://127.0.0.1:17320/lab/ui/main?section=game-cards) for price and release variants, missing data and long titles.

Use the shared [genre palette](../apps/web/src/games/genre-palette.ts) for all 22 core genres. Directory and Profile presentations can resolve the same categorical tokens from the stable Taxonomy Registry code. Locale, display order and popularity affect the data shown, while the code determines its color.

| Palette | Genre codes |
| --- | --- |
| Rose | `visual-novel`, `interactive-fiction` |
| Indigo | `rpg` |
| Teal | `adventure`, `survival` |
| Terracotta | `action`, `shooter`, `fighting` |
| Amber | `platformer`, `racing`, `sports` |
| Olive | `simulation`, `management`, `sandbox` |
| Blue | `strategy`, `puzzle`, `card-game`, `board-game` |
| Violet | `party`, `idle`, `casual`, `rhythm` |

[GenreLinks](../apps/web/src/games/genre-links.tsx) uses the same category surface and text tokens. Each tile uses surface feedback and a focus ring. Overview displays up to eight editor-selected genres in saved order, including genres with no matching games. Game Resources displays up to twelve editor-selected external links with the Footer link treatment and the same names in both locales. Hide either section when its list is empty. The [Game genres Gallery](http://127.0.0.1:17320/lab/ui/main?section=game-genres) shows the complete palette, filtered Directory links and the Games channel action.

[Game Showcase](../apps/web/src/games/game-showcase.tsx) reuses the Home liquid carousel and progress control with an eight-second dwell. Keep the editorial copy and action on the gradient layer above the background effect. Request anonymous CORS for eligible images and use the existing Canvas 2D transition for displayable images when their host denies WebGL texture access. Preserve the selected game's action and sponsored identity. The [Showcase Gallery](http://127.0.0.1:17320/lab/ui/main?section=game-showcase) uses four official Steam backgrounds.

Use the 1080 × 360 Compact Advertisement in the Overview rail at every viewport. [Steam Rankings](../apps/web/src/games/steam-rankings.tsx) aligns the headings, controls and list starts of its independent panels on wide screens and stacks them on narrow screens. Load each panel when the rankings near the viewport. Keep its displayed rows and their values in place while a newer selection loads, then replace the list with the matching result. Share the compact game row, segmented controls, market picker and pagination. The [Steam Rankings Gallery](http://127.0.0.1:17320/lab/ui/main?section=steam-rankings) exercises all selectors with reproducible sample data.

Place capsule pagination at the image's bottom center with 6 × 6px dots and a 28 × 6px active track. Track width changes over 200ms. Use a translucent white track and brand orange fill to show the five-second visible dwell. Hover, keyboard focus, active touch, hidden documents and leaving the viewport freeze the countdown. Selecting another slide starts a fresh dwell after the transition. Reduced motion uses immediate selection and a steady orange capsule.

Daily Discovery links to the Sites Discovery random pick. When weekly heat is ready, Trending shows the top four sites in one row with a logo, name and heat score. Below 352px of rail width, show three. What's New shows up to five published Sites and Games ordered by first publication time. Keep the type and name on the left and the site category or game platform on the right. Use blue for the Site tag and violet for the Game tag. Use the first public tag in the existing display order, separated by a middle dot when it fits. The More popover links to the default latest-first Site (`published_desc`) and Game (`added_desc`) directories. These sections use the deployment's public discovery data and can display independently when an upstream is unavailable.

Featured content and interest navigation are editorially curated surfaces. Preserve the editor's selection and ordering rather than automatically ranking or filling these placements.

Place [Featured Discovery](../apps/web/src/home/discovery.tsx) 32px below the lead. Show up to six sites as open rows and up to six games as linked covers with editorial tags. At 1280px and above, align the two headings and use a 40:60 split with a 24px gap. At medium widths, stack the sections and arrange site rows in two or three columns. Keep one site and two game columns on narrow screens. Site logos preserve the full image in a 56px frame. Game covers use the 460:215 MediaFrame and scale to 1.025 on hover over 200ms when motion is allowed.

Read the [public homepage arrangement](../docs/homepage-editorial.md) in its saved order. The API supplies eligible entries, published media and localized labels. Explore More links directly to Site categories and Game editorial tags in the localized directories. Let empty sections collapse.

Place [Game Updates and Coming Soon](../apps/web/src/home/game-activity.tsx) 32px below Explore More. Use an open 60:40 split with a 24px gap from 1024px, then stack the sections below it. Both use the same public Games Discovery response as the lead. Omit each empty section.

Game Updates shows up to six official announcements by publication date, newest first. Show a 96 × 54px thumbnail with 6px corners, the title, the published game name, the author when Steam reports one, and the date. The thumbnail and title open the Steam original in a new tab. The game name opens the public game profile. Prefer the announcement cover and use the published game cover when Steam provides none. Coming Soon keeps Discovery order and shows up to four games with 112px-wide covers. Localize confirmed days and preserve the original month, quarter or year for less precise release information. View all opens the game directory with the upcoming filter and upcoming-date sort.

### Game Profile

Start with a compact 460:215 cover, game name, shared genre and runtime presentation, short summary, verified release information and Share. Keep that identity and the single advertisement mounted while changing tabs. The desktop layout uses an open main column and context rail. Start the rail with the 3:1 advertisement, followed by distribution channels, feature tags, official links, statistics and up to six Inset Compact Game Rows. Below 1024px move advertisement and distribution before the tabs, with the remaining context after the active tab. At tablet widths use the Sites Profile 4:1 ad. Keep tabs keyboard-accessible and reachable on narrow screens.

Use the same [Game Media Browser](../apps/web/src/games/profile-published-gallery.tsx) for Overview and Media. Keep the main stage, thumbnail strip and Gallery tiles at 16:9. The strip uses 144 × 81px on desktop and 80 × 45px on phones. Fit each asset inside its frame at its own proportions. Overview prioritizes published trailers and screenshots and links to all media. Media adds categories and cursor pagination. Play the active trailer inline with native controls and open images in a focus-restoring lightbox.

Use the [Share Popover](../apps/web/src/main/ui/share-popover.tsx) with a row of branded social links above the canonical URL and copy action. Use the platform’s native web intent and keep the URL selectable without selecting it on open. Leave 12px between the aligned distribution heading and channel list. Feature one primary store in a soft panel with the current offer and a store button. Other available stores use compact text links. Use Prose for the authoritative introduction and source requirements. Compact DescriptionList labels stay near their values. Show Steam language capabilities by App and keep additional confirmed game languages visible. News rows use their own published artwork when available and a text layout otherwise.

Insights follows player overview, trend, regional prices, price history and change timeline. Use a soft surface for the three readings and open sections for the other modules. Place the player legend above the plot. Use the chart palette for a shaded blue daily average, a thinner solid warm-gold peak, and an amber step area for prices. Use 12px Main UI axis labels, responsive date density and subdued horizontal rules. Keep the gradient and stroke interrupted across missing dates, and show isolated observations and zeroes at their actual values. Use colored markers and aligned readings in the ECharts tooltip, with equivalent keyboard output. Retain the chart instance for query changes. Reveal the chart initially, and fade between date domains without morphing observations across dates. Respect reduced motion. Price history uses the same market as the distribution rail. The [Game Profile Gallery](http://127.0.0.1:17320/lab/ui/main?section=game-profile) uses the same components with normal and boundary observations.

### Data display

Use [Tag](../apps/web/src/main/ui/data-display.tsx) for static categories and attributes. Use FilterChip when a reader can apply or remove a filter. Use Status when the label expresses an explicit state. Soft uses the semantic text and surface pair. Dot adds a semantic color marker to neutral metadata text. Give every status a descriptive visible label.

Tags default to neutral. Use the `--category-*-surface` and `--category-*-text` pairs for stable content categories. Keep those colors separate from semantic feedback. Colors and Data display in the Main Gallery show the pairs and the actual Tag components in both appearances.

Use `HeatScore` for the public weekly popularity score. Format the integer for the page language with tabular numerals and warm brand ink on the flame. Sites Discovery rounds the normalized snapshot score for display and orders by the exact snapshot score. Render the score only when the public payload supplies it.

Use DescriptionList for named attributes with a native term and value relationship. Horizontal aligns labels and values at a shared column and falls back to Stacked in narrow containers. Stacked keeps the label above its value at all widths. Use the default body scale for ordinary details or the compact UI scale in denser groups.

Use Metric to lay out a labeled figure with an optional unit and supporting text. The caller formats values and provides their meaning. The surrounding layout owns spacing between metrics and any soft surface. Decide whether a ranking, rating, timeline, chart or carousel serves the reader when designing its page.

Use Table for comparable rows and columns. Give every table a descriptive caption and use native column and row headers where appropriate. Mark numeric cells and their headers with `data-align="numeric"` for end alignment and tabular figures. Prefer Default for ordinary rows and Compact for dense lists. Plain uses necessary horizontal dividers. Striped uses subtle alternating neutral body rows and Surface Hover, with a divider below the header. Give wide tables a content-appropriate minimum inline size so they scroll within the keyboard-focusable table region.

### Reading

Reading layouts prioritize the content itself. Use open typography, comfortable line lengths and consistent vertical rhythm. Keep prose on the page canvas and reserve grouped surfaces for content that benefits from a distinct visual boundary.

Editorial figures preserve the natural aspect ratio of their images. Scale oversized images proportionally to the available reading width and center smaller images without enlarging them. Use fixed-ratio media frames for covers and thumbnails, not inline article images. Center figure captions and image credits beneath the image.

Use [Prose](../apps/web/src/main/ui/reading.tsx) for semantic article content. It uses the Reading type role with a 70ch measure and 20px between paragraphs. H2 starts a section with 32px above it, and H3 sets off a subsection with 24px above it. Leave 12px between a heading and its content. Use `width="available"` when a surrounding layout sets its own reading width, and set `lang` for content in a different language.

Use ArticleHeading for a title, optional lead and Metadata. Choose its semantic heading level for the document outline. Pass `src` and `alt` directly to Figure, and give the browser the original `width` and `height` when available. Use `loading` for native loading behavior and localize `errorLabel` as needed. The optional caption uses Metadata with Text Secondary. The optional credit uses Caption with Text Muted and the shared Link color. Use SourceReference for a named link to the original source. It follows the text alignment of the surrounding content. Plain semantic images, links and tables use the shared prose presentation.

Use Table for wide tables so they scroll in their own named region. Preformatted blocks share the internal scrollbar and retain whitespace. Give keyboard-focusable code samples an accessible name when readers need to scroll them. Prose takes rendered children and adds presentation. Render reviewed Steam images, animations, and playable clips in the order and positions provided by the source. Keep media within the Prose width and play video on request with native controls.

### Gallery

Open the [development Main UI Gallery](http://127.0.0.1:17320/lab/ui/main/) for color, type, spacing, radius and surface specimens. Colors opens by default. Every category has a shareable link such as `/lab/ui/main?section=typography`. The Light, Dark and System preview stays active across category changes during the visit. The component directory links to available foundations and lists planned component groups. Add specimens to their category in [`main-sections.tsx`](../apps/web/src/lab/ui/main-sections.tsx).

The [Scrollbars](http://127.0.0.1:17320/lab/ui/main?section=scrollbars), [Actions](http://127.0.0.1:17320/lab/ui/main?section=actions) and [Inputs](http://127.0.0.1:17320/lab/ui/main?section=inputs) sections show the live document gauge, bounded scroll regions, shared action controls and field states on different surfaces.

Use [Choices](http://127.0.0.1:17320/lab/ui/main?section=choices) to try selection states, disabled controls and sliders. Use [Navigation](http://127.0.0.1:17320/lab/ui/main?section=navigation) to try page links, tabs, both pagination variants, breadcrumbs and cursor-based loading.

Use [Overlays](http://127.0.0.1:17320/lab/ui/main?section=overlays) to try nested pickers, a confirmation and a scrollable sheet. Use [Feedback](http://127.0.0.1:17320/lab/ui/main?section=feedback) to try toasts, loading and recovery actions. Context Menu remains planned.

Use [Editorial](http://127.0.0.1:17320/lab/ui/main?section=editorial) to inspect section headers, card and row layouts, and announcements. Use [Media](http://127.0.0.1:17320/lab/ui/main?section=media) to compare ratios, image fit and fallbacks. Both sections draw their live examples from the development deployment's public Sites and Games data.

Use [Advertising](http://127.0.0.1:17320/lab/ui/main?section=advertising) to preview the three house ad formats, label positions and languages, linked Banner examples and the homepage liquid carousel.

Use [Data display](http://127.0.0.1:17320/lab/ui/main?section=data-display) to inspect labels, status variants, descriptions, figures and table density on the canvas and a soft surface.

Use [Reading](http://127.0.0.1:17320/lab/ui/main?section=reading) to inspect individual elements in Components or read the complete examples in Article preview. Both views use the same language and appearance selections.
