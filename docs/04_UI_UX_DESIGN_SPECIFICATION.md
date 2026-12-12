# Deliverable 4: GEO-OS UI/UX Design Specification

Status: Research phase, strict approval gate. Everything in this document that is not a published fact is a proposal and must pass the design review gate before implementation. Values labeled "proposed" are starting points for that review, not decisions.

Prepared: 2026-12-09 (Asia/Karachi).

Companion documents: 01_EARTH_COMMONS_AUDIT.md (sister product inventory), 02_FEATURE_INVENTORY.md (capability scope).

## 1. Design direction and principles

The working name for the GEO-OS design language is "Meridian" (proposal). The intended feel: a professional desktop operating environment crossed with a premium scientific workstation. It should feel like an instrument, not a website.

- P1 - Calm precision. The interface is quiet so measurements are loud. Chrome is low-chroma and low-contrast; the only saturated elements are data, selections, and active tools. No element competes with the map for attention except current state.
- P2 - Canvas first. The map, scene, or working canvas is the product. At 1440 px wide the canvas owns at least 60 percent of the viewport in the default layout; docks fold, collapse, and remember. Nothing floats over data unless the user pinned it there.
- P3 - Density with breathing room. Professional tools need density (28 px table rows, 12 px panel gutters), but density is earned by alignment on a strict 4 px grid, never by shrinking padding to zero. Whitespace is allocated by the grid, not by accident.
- P4 - Motion with restraint. Motion exists to explain state change: 120 to 200 ms, opacity and transform only, one easing curve (ease-out). No decorative animation, no parallax, no celebratory effects. prefers-reduced-motion collapses all of it to instant state change.
- P5 - Honest surfaces. Empty, loading, error, and partial states are explicit and truthful. No fake data in demos of empties, no indeterminate progress where progress is known, no masked failures.
- P6 - Keyboard-equivalent everything. Every pointer action has a keyboard path; the command palette can drive the whole application. The mouse is an accelerant, not a requirement.
- P7 - Distinct identity from Earth Commons. Earth Commons is the consumer sibling: dark green-tinted (oklch(0.165 0.02 155)), warm, editorial, PWA shell. GEO-OS deliberately shares none of that visual DNA. See section 3: near-neutral warm graphite, amber plus teal accents, desktop-first shell. Same engines underneath, different face (per the audit extraction principle).

## 2. Visual identity

### 2.1 Wordmark concept (proposal)

- Primary lockup: the word "geo-os" set in IBM Plex Mono Medium, letter-spaced +2 percent, with the hyphen replaced by a drawn survey benchmark tick: a short 45 degree stroke with a small serif foot, the mark used on physical survey benchmarks. It signals "a fix on the ground" and gives the wordmark one distinctive detail without a mascot or gradient.
- Compact mark: a 16 px graticule crosshair (circle with four ticks) with the lower-right quadrant filled in signal amber. Used alone in dock headers, favicons, and the field profile.
- Rules: never outline-plus-gradient, never 3D, never animated. The mark is one color (foreground) or two (foreground + amber quadrant).

### 2.2 Typography system

| Role | Typeface | License | Weights used | Rationale |
|---|---|---|---|---|
| UI primary | IBM Plex Sans | SIL OFL 1.1 | 400, 500, 600 | Engineered, slightly technical voice; coherent superfamily with Plex Mono; distinct from consumer defaults |
| UI alternate | Inter | SIL OFL 1.1 | 400, 500, 600 | Accepted substitute if Plex Sans rendering regresses on Linux/CJK fallback; no metric rework needed |
| Data and coordinates | IBM Plex Mono | SIL OFL 1.1 | 400, 500 | Coordinates, CRS codes, extents, IDs, residuals; tabular figures by default in data contexts |
| Data alternate | JetBrains Mono | SIL OFL 1.1 | 400, 500 | Accepted substitute; taller x-height helps dense logs |
| Map labels | System UI stack by default; per-project embedded OFL fonts in layout composer | OFL only | 400, 700 | Canvas labels follow project cartography, not app chrome |

Rules: coordinates, CRS strings, measurement readouts, IDs, and table numerics are always mono; body text is never justified; nothing interactive is labeled below 12 px; UI text is never below 11 px anywhere including status bars.

### 2.3 Type scale (proposed)

| Token | Size / line height | Weight | Usage |
|---|---|---|---|
| fs-2xs | 11 / 14 | 500 | Status bar, badges, axis ticks (mono) |
| fs-xs | 12 / 16 | 400 | Dense table cells, captions, tooltips |
| fs-sm | 13 / 18 | 400 | Panel body, secondary controls |
| fs-base | 14 / 20 | 400 | Default UI text, buttons, inputs |
| fs-md | 16 / 24 | 400 | Inspector section headings, intros |
| fs-lg | 18 / 26 | 600 | Panel titles |
| fs-xl | 20 / 28 | 600 | Dialog and screen titles |
| fs-2xl | 24 / 32 | 600 | Project dashboard header, report cover |
| fs-3xl | 30 / 38 | 600 | Empty-state display text, launcher title |

## 3. Color system

### 3.1 Foundation and differentiation from Earth Commons

Earth Commons dark chrome is green-tinted: oklch(0.165 0.02 155). GEO-OS keeps a similar lightness family but drops the green: hue moves to the warm 75 to 80 axis and chroma drops to roughly a quarter (0.004 to 0.006). The result reads as warm graphite, not green. The map supplies the color; the chrome stays out of the way.

Accent system (proposal): signal amber is the single interactive accent (selection, active tools, focus, primary buttons). Field teal is the secondary informational accent (links to informational flows, background-task states, 3D scene chrome). Amber was chosen because it is rare in incumbent GIS chrome and reads as "instrument", and because it is unmistakable against the near-neutral graphite. It is not Earth Commons green, not incumbent blue.

### 3.2 Semantic tokens (proposed values, to be contrast-verified before approval)

Dark theme:

| Token | Value | Notes |
|---|---|---|
| background | oklch(0.165 0.004 75) | App background; warm graphite, deliberately not EC green |
| surface | oklch(0.205 0.004 75) | Panels, docks, cards |
| elevated | oklch(0.245 0.005 75) | Popovers, menus, dialogs |
| border | oklch(0.30 0.005 75) | 1 px hairlines |
| border-strong | oklch(0.38 0.006 75) | Active borders, separators |
| text-primary | oklch(0.93 0.003 75) | Body and titles |
| text-secondary | oklch(0.72 0.004 75) | Labels, metadata |
| text-muted | oklch(0.56 0.004 75) | Placeholders, disabled |
| accent | oklch(0.78 0.13 75) | Signal amber: selection, focus, primary |
| accent-hover | oklch(0.83 0.12 80) | Hover on accent fills |
| on-accent | oklch(0.20 0.02 75) | Text on amber fills |
| teal | oklch(0.75 0.09 195) | Informational secondary accent |
| success | oklch(0.70 0.13 155) | Valid, adjusted, complete |
| warning | oklch(0.80 0.14 85) | Misclosure flags, stale caches |
| danger | oklch(0.64 0.19 25) | Errors, destructive |
| selection-wash | oklch(0.78 0.13 75 / 0.20) | Selected rows, region select |
| focus-ring | oklch(0.78 0.13 75) | 2 px ring, see section 10 |
| canvas-backdrop | oklch(0.19 0.003 75) | Behind map when no data |

Light theme:

| Token | Value | Notes |
|---|---|---|
| background | oklch(0.945 0.003 80) | Warm paper grey, not pure white |
| surface | oklch(0.985 0.002 80) | Panels |
| elevated | oklch(0.995 0.001 80) | Popovers, dialogs |
| border | oklch(0.885 0.004 80) | Hairlines |
| border-strong | oklch(0.80 0.006 80) | Active borders |
| text-primary | oklch(0.23 0.006 75) | Near-black warm |
| text-secondary | oklch(0.44 0.006 75) | |
| text-muted | oklch(0.57 0.005 75) | |
| accent | oklch(0.56 0.11 65) | Darker ochre so amber passes contrast on light fills |
| accent-hover | oklch(0.50 0.11 60) | |
| on-accent | oklch(0.99 0.002 80) | |
| teal | oklch(0.54 0.08 195) | |
| success | oklch(0.55 0.11 150) | |
| warning | oklch(0.62 0.13 80) | |
| danger | oklch(0.53 0.18 27) | |
| selection-wash | oklch(0.56 0.11 65 / 0.15) | |
| focus-ring | oklch(0.56 0.11 65) | |
| canvas-backdrop | oklch(0.92 0.003 80) | |

Contrast discipline: text tokens must meet 4.5:1 against their own surfaces and 3:1 for large text; focus rings must meet 3:1 against adjacent colors; these specific oklch values are proposals and every pairing must be re-verified with a contrast checker before the gate. Amber on light backgrounds always uses the darker ochre accent token, never the dark-theme amber.

### 3.3 Map ramps (published systems, named honestly)

| Purpose | System | License and attribution |
|---|---|---|
| Categorical, up to 8 classes | Okabe-Ito (Okabe and Ito, 2008) | Published in Color Research and Application (2008); widely distributed for unrestricted use; shipped verbatim with attribution in-app |
| Categorical thematic sets | ColorBrewer qualitative (Set2, Dark2, Paired) | Cynthia A. Brewer, Penn State; schemes under CC BY 3.0 with attribution; reference code Apache 2.0 |
| Sequential continuous | Viridis family (viridis, magma, plasma, inferno, cividis) | BSD-3 via the matplotlib project |
| Sequential choropleth | ColorBrewer sequential (e.g. YlGnBu, OrRd) | CC BY 3.0 with attribution |
| Diverging | ColorBrewer diverging (RdBu, PiYG, BrBG) with enforced midpoint | CC BY 3.0 with attribution |

Rules: cividis is the documented color-vision-deficiency-safe fallback for continuous ramps. Beyond 8 categories the UI requires grouping rather than stacking more hues. Rainbow/jet is never a default; it appears only as an explicit "spectrum" option for domain conventions (interferograms, bathymetry legacy products) with a CVD warning in the picker. The chosen ramp is recorded in layer metadata so maps are reproducible.

## 4. Spacing, radius, elevation and grid

### 4.1 Spacing (4 px base grid, proposed tokens)

| Token | px | Usage |
|---|---|---|
| space-0 | 0 | Flush edges inside panels |
| space-1 | 4 | Icon-to-label gaps, dense list padding |
| space-1h | 2 | Optical corrections only |
| space-2 | 8 | Control padding, table cell padding |
| space-3 | 12 | Panel gutters, form field gaps |
| space-4 | 16 | Section padding, card padding |
| space-5 | 24 | Group separation inside panels |
| space-6 | 32 | Screen margins, dialog padding |
| space-7 | 48 | Large separations, empty-state padding |
| space-8 | 64 | Launcher and dashboard margins |

Density modes: comfortable (default) and compact (tables, logs, code). Compact reduces row height 36 to 28 px and list item height to 24 px; it never reduces below 4 px padding or 12 px type.

### 4.2 Radius scale (proposed)

| Token | px | Usage |
|---|---|---|
| r-xs | 2 | Inputs, table cells, code chips |
| r-sm | 4 | Buttons, toolbar buttons, badges |
| r-md | 6 | Panels, popovers, menus |
| r-lg | 8 | Dialogs, floating inspector cards |
| r-full | 999 | Pills, avatars |

The map and scene canvases are always square-cornered; radius belongs to chrome, never to the data view.

### 4.3 Elevation (proposed)

| Level | Treatment |
|---|---|
| e0 | Flat: panels flush with 1 px border, no shadow |
| e1 | Popover, menu, tooltip: 0 2px 8px warm-black 18 percent (dark) / 10 percent (light), border retained |
| e2 | Dialog, drawer: 0 8px 32px, scrim 40 percent over canvas |
| e3 | Toast: 0 4px 16px, auto-dismiss with visible timer ring only if action available |

Dark theme leans on borders and surface steps, not heavy shadows. Shadows are warm-tinted black, never pure black.

### 4.4 Layout grid and panel widths (proposed)

- The workspace is a dock layout, not a column grid. 12-column fluid grids are used only in the project dashboard and report composer.
- Left dock: 280 px default, range 220 to 480. Right inspector: 320 px default, range 260 to 560. Bottom dock: 240 px default, range 120 to 60 percent of viewport height. Double-click a dock divider snaps to default.
- Main toolbar 40 px tall; contextual tool strip 36 px; status bar 28 px.
- Minimum supported desktop window: 1024 x 680. At 1280 wide the canvas is guaranteed at least 50 percent of width with default docks open.

## 5. Iconography

- Base set: Lucide (ISC license), 24 px master grid, 2 px stroke, round caps and joins. Used for all general UI: files, panels, settings, users, dialogs.
- GEO-OS extension pack (proposal): 40 to 60 geospatial icons drawn on the same 24 px grid with the same stroke grammar, so the two sets are indistinguishable at a glance. Planned names include: crs-globe, graticule, benchmark, traverse-line, profile-section, contour-lines, hillshade, point-cloud, ortho-grid, tie-point, bundle-adjust, tile-service, vertex, snap-node, measure-chain, datum-shift, epoch-time, workflow-node, portal-publish, field-sync.
- Rendered sizes: 16 px in dense tables and inline text; 18 px default toolbar; 20 px toolbox lists; 24 px only in launcher and empty states. Never render below 16 px.
- Stroke rules: 1.75 px when rendered at 16 px in dense lists, 2 px standard; outline style everywhere; a filled variant is used only for the active tool state, never decoratively; active state is stroke 2 px + accent color + a 2 px underline bar, not a fill swap; every icon has a tooltip or visible label; icon-only controls are banned from toolbars (labels or tooltips are mandatory).

## 6. Navigation model

- Global project launcher. Replaces a splash screen. Full-window overlay from the app menu button (top-left): recent projects with thumbnails, organization spaces, templates, and a search-first field. Keyboard: opens with Ctrl/Cmd+Shift+O, arrows to move, Enter to open.
- Command centre. The persistent top strip: project name and dirty/sync state, active CRS badge (click opens CRS manager), live cursor coordinate readout in mono, background job count, and org switcher. It is 40 px and always present on desktop.
- Command palette. Ctrl/Cmd+K. Fuzzy search across commands, layers, datasets, tools, and settings with scoped prefixes: ">" commands, "@" datasets, "#" layers. Supports arrow navigation, recent history, and running one-off geoprocessing without opening the toolbox. The palette is the keyboard-first spine of the app.
- Dockable/resizable panels. Four dock zones (left, right, bottom, and tabbed center). Panels drag by their tab to redock, float, or collapse to an edge tab. Layouts persist per user per project, with one-click reset to workspace defaults.
- Contextual toolbars. The strip above the canvas swaps content to match the active tool family (draw, measure, edit vertices, terrain). Maximum nine visible actions; overflow collects under a single "more" control.
- Property inspector. Right dock. Shows the selected object: geometry summary, attributes, style, provenance line (source layer, last editor, timestamp). Editable inline with immediate apply and undo.
- Advanced search. Fielded query builder over datasets, layers, features, and places; supports saved searches, inline syntax help, and results grouped by kind. Opens with Ctrl/Cmd+F.
- Dataset browser. Two-pane: connection tree (files, databases, STAC endpoints, cloud stores) plus detail pane with thumbnail, extent preview, schema, and sample rows. "Add to map" is always visible on the selected item.
- Workflow editor. A node-graph canvas in its own center tab; each node maps one-to-one to a geoprocessing tool. Run state shows on node borders; it is separate from the map canvas by design.
- Project dashboard. The project home tab: open tasks, recent edits, data health (broken or stale sources), team activity, and quick links. Dense widgets at e0 elevation, not giant cards.
- Reporting interface. Template-driven report composer with live paginated preview and a section rail; binds report sections to live project data; exports PDF and HTML with a version stamp.

## 7. Twenty key screens

1. Map canvas (default workspace). Fills all space not occupied by docks; renders progressively from coarse to fine. Scale bar, north indicator, and coordinate readout live in the status bar, never floating over data. Selection is an amber outline with halo; measurement readouts dock to a canvas-edge mono chip. Grid/graticule overlay toggles from the status bar.
2. Layer panel. Left dock tree grouped by type (basemap, vector, raster, annotation, temporary). Each row: type icon, name, visibility eye, opacity chip, overflow menu; drag to reorder; broken sources get a warning badge. A filter box at top and 28 px compact rows keep 40-plus layers readable; double-click opens the symbology editor.
3. Attribute table. Bottom dock or center tab. Virtualized rows, per-column sort, multi-column filters, and a field summary (stats and mini histogram) per column. Selection syncs bidirectionally with the canvas; first column freezes; copy out as CSV or GeoJSON; numerics render mono in compact density.
4. Geoprocessing toolbox. Search-first list with a category tree; a tool's parameter form opens in the right inspector so the map stays visible. Parameters accept layer drag-drop, and every form states the output name and destination before running. Runs join the background queue with progress in the status bar.
5. CRS manager. Modal dialog showing project CRS, per-layer CRS, and the transformation chain as a readable pipeline (source, transformation, target) with accuracy notes. Search by code, name, or region; favorites; "set project CRS from layer" shortcut. A warning banner appears when on-the-fly reprojection introduces known distortion at the current extents.
6. Symbology editor. Inspector mode for the selected layer: renderer type (single, categorized, graduated, rule-based), ramp picker with live swatch preview, and class-break editing in a table. Preview applies to the canvas immediately with explicit apply/revert discipline. Styles save into a reusable project style library.
7. Layout composer. Its own tab: page canvas with rulers, guides, and item frames (map frame, legend, scale bar, north arrow, text, table). Selected items show handles; a map frame can be locked or activated for live edits. Export presets (PDF at 300 dpi and similar) sit in a right rail.
8. Survey traverse editor. Dedicated tab. Top: station table (point ID, angles, distances, residuals in mono). Middle: schematic traverse diagram where open traverses color-code misclosure. Bottom: adjustment summary (angular, linear, per-loop) with method note and pass/fail. Every computed value links to its input observations; nothing overrides silently.
9. Terrain profile view. Opens as a bottom-dock panel under a drawn profile line. The elevation section has a hover crosshair synced to a moving marker on the map; a stats row (min, max, gain, loss, distance) renders mono. Multiple profiles stack as translucent bands for comparison; export to SVG or CSV.
10. Ortho processing queue. Full-width tab with a job table (project, images, GCP count, stage, ETA, throughput) and stage progress bars. Each row expands to show a live log tail; global pause/resume controls the queue; failed steps surface the exact error and offer retry of affected stages only. The queue persists across sessions.
11. 3D scene. A second canvas type inside the same dock system, sharing the layer tree with per-scene visibility. Minimal overlay panel for vertical exaggeration and lighting; navigation via orbit or fly with dismissible hint chips; the coordinate readout switches to scene pick (x, y, z). A performance HUD toggle (fps, tile budget) exists for diagnosis and is off by default.
12. Dataset catalogue. Registry of internal and connected external data: table with thumbnail, type, size, last modified, owner, and quality badge; facet filters in a left rail. The detail pane shows schema, sample rows, extent preview, and lineage. Every item offers "open in map" and "copy reference".
13. Metadata editor. Form-based editor following a simplified ISO 19115-inspired profile: identification, extent, CRS, lineage, constraints, distribution. Required fields are marked, and a completeness meter counts filled versus required honestly (no gamified percent ring). A validation panel lists failures with jump-to-field links.
14. Workflow builder. The workflow editor in authoring mode: tool palette on the left, node graph with typed ports (raster, vector, table) in the center, node parameters in the inspector, run history and versions on top. Validation marks unconnected required inputs; outputs auto-register in the catalogue after a run.
15. Report builder. Two-pane: template outline on the left (sections, tables, maps, charts), live paginated preview on the right. Sections drag to reorder, and each binds to a data source with an optional refresh-on-open. Export stamps template version and generation time.
16. Admin console. Organization level: users and roles (RBAC matrix), connections and the credential vault, quotas, audit log viewer, and plugin approvals. Dense tables with bulk actions; destructive actions require typed confirmation; audit entries are read-only with filters, never editable.
17. Field mobile view. Simplified shell: the current task or inspection card, a map strip, and sync status. Large 44 px touch targets, high-contrast palette option, offline banner with last-sync timestamp, and a conflict screen that shows local versus incoming values per field for picking. Editing is limited to forms and captured geometry; maps are read-mostly.
18. Alerts centre. Lists alert rules and triggered events; each event shows what, where (mini static map thumbnail), when, severity, and acknowledgment state. A spatial predicate builder composes rules. Notifications surface first as a status-bar badge; the centre is for triage, not a popup storm.
19. Sharing and publication. The publication snapshot flow: choose layers and views, set permission (org, link, public), pass the enterprise approval gate, then generate a versioned snapshot page with terms-of-use note. A dry-run diff ("what the recipient will see") previews before publish.
20. Settings. Two-pane: category list left, grouped settings right (appearance with theme and density, units, editing defaults, performance caps, network and proxy, shortcuts, language). Search over settings; every setting shows its scope (user, project, or org); org-managed fields show a lock and the managing role.

## 8. Interaction patterns

- Selection states. Canvas selection is an amber outline plus soft halo; table selection is the selection-wash token. Canvas and table selections stay bidirectionally synced; a status-bar counter always reports "N selected". Marquee, click, and ctrl/shift-add all work; Esc or a canvas click clears.
- Editing with snapping feedback. Snap targets (vertex, edge, midpoint, intersection, grid) each get a distinct marker glyph. A snap chip near the cursor names the active target and tolerance in px; while drawing, live length and bearing read out in mono. Esc walks back: first to the last vertex, then cancels the whole sketch.
- Undo/redo discipline. Per-target stacks (project, layer edit, form). Undo tooltips name the operation ("Undo: Buffer layer 'parcels'"). Geoprocessing writes results to new layers by default, never overwriting sources, so undo above the tool level is a revert-to-version action. Redo survives until divergent state is created.
- Keyboard shortcuts (proposed defaults, fully remappable).

| Shortcut | Action |
|---|---|
| Ctrl/Cmd+K | Command palette |
| Ctrl/Cmd+Shift+O | Project launcher |
| Ctrl/Cmd+S | Save project |
| Ctrl/Cmd+Z / Shift+Z | Undo / redo |
| Ctrl/Cmd+F | Advanced search |
| V | Select tool |
| E | Edit vertices |
| D | Draw |
| M | Measure |
| G | Toggle grid/graticule |
| Space+drag or middle-drag | Pan |
| + / - | Zoom in / out |
| F | Zoom to full extent |
| Ctrl+Shift+C | Copy cursor coordinates |
| Ctrl+B | Toggle left dock |
| Tab | Toggle last used dock |
| Esc | Cancel sketch / clear selection / close popover |
| ? | Shortcut cheat sheet |

- Drag and drop. Layers reorder by drag; files dropped on the canvas open an import confirm dialog (never silent import); datasets drop onto tool parameter slots; workflow nodes connect by dragging ports. Drop targets highlight on hover; Esc cancels a drag.
- Context menus. Right-click menus on canvas (topmost layer under cursor), layer rows, table cells, workflow nodes, and file trees. Menus cap at about 12 items with submenus for rare actions; every context action also exists in the menu bar or palette, so nothing is pointer-only.
- Empty, loading, and error states. Empty: one-line explanation, one primary action, optional sample-data link. Loading: skeletons for lists and panels, progressive tiles for the map, spinners only for sub-second actions. Error copy philosophy: name the failing operation, show the underlying cause verbatim when it is technical ("COG header fetch failed for 'sentinel2.tif': signed URL expired (HTTP 403). Re-sign and retry."), never mask with "something went wrong", never blame the user, and always offer the next action (retry, reopen, or revert). Errors persist in an activity log even after dismissal.

## 9. Responsive behavior and the mobile field profile

Breakpoints: 1440 and up, full dock layout; 1024 to 1439, docks open at narrower defaults; below 1024, panels become overlay drawers and the contextual toolbar collapses into a single tool row; below 768, the dedicated field profile activates.

- Degrades gracefully: map viewing and navigation, layer visibility toggles, identify popups, form editing, alert reading, report viewing, and sync status all work in drawers and the field profile.
- Desktop-only: multi-dock workspace arrangement, layout composer, workflow authoring, rule-based symbology editing, CRS transformation chain editing, admin console, and geoprocessing authoring. Running a pre-built workflow is allowed on tablet; authoring is not.
- Field profile specifics: one active task card at a time, fixed bottom action bar, GPS capture button always reachable, offline queue with per-record sync status, conflict resolution screen, forced high-contrast map style option, and a sunlight-boosted palette variant. The status bar shrinks to the essentials: sync, GPS fix quality, battery-aware notices.

## 10. Accessibility

- Target: WCAG 2.1 AA across desktop, web, and field profile, with AAA contrast adopted where it costs nothing.
- Focus visibility: the 2 px focus-ring token with 2 px offset on all interactive elements, never suppressed. The map canvas itself is focusable and shows a visible focus frame; keyboard panning works when the canvas is focused.
- Screen reader patterns for canvas apps: the canvas is a labelled application region with a text summary (layer count, visible extent, CRS). The layer tree implements the ARIA tree pattern; the attribute table implements the grid pattern with row-count announcements ("row 1,204 of 45,000") despite virtualization. Identify results and coordinate readouts announce via polite live regions, with readout throttling that can be disabled.
- Reduced motion: prefers-reduced-motion removes transitions, tile fades, and animated markers; long jobs switch from indeterminate spinners to text progress.
- Contrast rules: per section 3.2, every token pairing is verified before approval; map symbology itself is exempt from text contrast rules, but selection and focus overlays must remain distinguishable.
- Touch targets: 44 x 44 px minimum in the field profile and all touch contexts; 24 x 24 px minimum for pointer-only desktop controls with generous hit slop.
- No modal traps: every dialog closes with Esc, restores focus to its opener, and supports Tab cycling.

## 11. Performance UX

- Virtualized lists everywhere row counts can exceed about 100: attribute tables, dataset catalogue, logs, alert history. Scrolling stays smooth with mono numerics and sticky headers.
- Map tiles: skeleton placeholders use a flat tint of the current ramp (never a spinner grid); tiles refine progressively with a 120 ms fade; no layout shift when tiles arrive. Pan/zoom never blocks on network.
- Long-task budgets, stated as targets for the gate review, not claims: INP under 200 ms at p75 for canvas interactions on reference hardware; TBT under 200 ms on workspace cold load; steady frame budget 16 ms with a 50 ms allowance during pinch zoom; heavy geometry and raster work moves off the main thread. These are acceptance targets the implementation must be measured against; no dashboard may display them as user-facing claims until measured.
- Background processing: a jobs drawer plus a status-bar count. Progress is staged by named steps, never a fake percent; each job exposes Cancel, with confirmation only when partial results would be discarded, and a note of what completed.
- Startup: shell and canvas first, docks hydrate after first paint, and no blocking modal at launch. The launcher is fast precisely because it defers project load until selection.

## 12. Anti-patterns explicitly avoided

- Glassmorphism and backdrop-blur stacks on panels.
- Gradient buttons, gradient banners, gradient text.
- Giant statistic cards and dashboard-grid aesthetics in the workspace.
- Decorative animation: confetti, parallax, hover wobble, auto-playing tours.
- Dark-mode-only thinking; light theme is a first-class, verified theme.
- AI-chat-first layouts where the map becomes a side panel; the canvas stays central and AI assistants, if any, dock like any other panel.
- Icon-only toolbars without labels or tooltips.
- Rainbow ramps as defaults; silent category stacking past 8 classes.
- Errors reduced to dismiss-only toasts; masked or anthropomorphized failure copy.
- Modal spam; blocking splash screens; unskippable onboarding.
- Fake progress bars and fabricated percentages.
- Custom scrollbars that break platform conventions.
- Feature discovery by surprise; hidden gestures with no documented alternative.
- Cloning ArcGIS or QGIS chrome, or reusing Earth Commons surfaces (per the audit: engines, not surfaces).

## 13. Design QA checklist

1. Canvas owns at least 60 percent of viewport width at 1440 in the default layout.
2. All text meets its contrast target against the actual surface it renders on (verified with a checker, per theme).
3. Focus ring visible on every interactive element; no focus suppression anywhere.
4. Every icon-only control has a tooltip; every toolbar action has a keyboard or palette path.
5. All spacing values resolve to the 4 px grid tokens; no ad hoc 5, 7, or 13 px paddings.
6. Coordinates, CRS codes, and numerics render in the mono face with tabular figures.
7. Empty, loading, and error states designed for every panel; error copy names the operation and offers a next action.
8. No animation exceeds 200 ms; reduced-motion pass leaves the app fully usable.
9. Attribute tables and catalogues virtualized; verified smooth at 50k rows.
10. Background jobs are cancellable and progress is staged by named steps, not fake percent.
11. Touch targets are 44 px in the field profile; no pointer-only actions in drawer mode.
12. Screen reader pass: layer tree, attribute grid, and identify results announce correctly; canvas has a text summary.
13. Map ramps ship with attribution (Okabe-Ito, ColorBrewer, Viridis) recorded in layer metadata and docs.
14. Theme tokens differ visibly from Earth Commons (hue, accent, chrome density) in a side-by-side review.
15. No anti-pattern from section 12 present in reviewed screens.

End of Deliverable 4.
