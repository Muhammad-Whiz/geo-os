# Department D: Cartography

60 features (target 60).

### D-001 - Professional map layout composer

- Description: A page-based design canvas for composing print and PDF map products with arbitrary page sizes, margins, orientation and multiple coordinated map frames. Includes guides, snapping, alignment, distribution, z-ordering, locking and grouping comparable to QGIS Print Layouts and ArcGIS Pro Layouts. Supports paper sizes from A0 down to custom plotter rolls with millimeter or inch precision positioning.
- User problem: Cartographers fall back to external drawing software to assemble map sheets because their GIS cannot lay out map elements with page-level precision.
- Target user: cartographers, map production teams, GIS analysts preparing report maps
- Dependencies: D-004; D-007; GDAL; GEOS
- Required components: vector graphics canvas; page setup engine with print presets; snap and alignment engine; layout template store
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Print shops, mapping agencies and engineering firms pay for reliable sheet production because layout quality is the most visible deliverable of a GIS.
- Testing and validation: Render a reference layout with known element coordinates and compare exported PDF geometry against expected positions within tolerance; verify page size, margin and orientation presets across A0 to A4 and ANSI sizes.

### D-002 - Collaborative layout review and proofing

- Description: Reviewers open a shared layout, drop pinned comments on map elements and regions, and track approval status per sheet through review rounds. Revisions are versioned so a cartographer can compare sheet revisions and roll back individual element edits. Today this happens by emailing flattened PDFs and redlining in external PDF tools, decoupled from the source layout.
- User problem: Map sign-off cycles rely on flattened PDF markups that cannot be traced back to the layout elements that need fixing.
- Target user: mapping agency editors, cartography team leads, external map clients
- Dependencies: D-001; D-003
- Required components: layout version store; comment and annotation service; diff rendering for layout items; role-based review workflow
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Mapping agencies and atlas publishers with formal review chains pay to cut iteration time between cartographer, editor and client.
- Testing and validation: Run a two-user scenario: reviewer pins a comment on a legend, cartographer edits the element, revision history shows the edit and comment linkage, and rollback restores the prior element state.

### D-003 - Layout template gallery

- Description: A curated library of ready layout templates (topographic sheet, atlas page, poster, briefing map) that users instantiate with their own data. Templates carry page size, grids, fonts, legend placeholders and organization branding. Administrators can publish organization-approved templates alongside community-contributed ones.
- User problem: Every new map sheet starts from a blank page and teams rebuild the same sheet structure repeatedly with drift between staff members.
- Target user: cartographers, GIS teams, mapping agencies
- Dependencies: D-001; D-058
- Required components: template file format; template browser with thumbnails; placeholder resolution at instantiation
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Agencies standardizing map products pay for template governance because it directly reduces per-sheet production hours.
- Testing and validation: Instantiate each bundled template with sample datasets and verify all placeholders resolve and the exported sheet is valid.

### D-004 - Multi-frame linked map layouts

- Description: One layout holds several map frames, each with its own extent, projection, rotation and layer set. Frames can be linked so panning or zooming one updates another (overview-detail pattern), or locked independently for before/after panels. This matches the multi-frame model in ArcGIS Pro layouts and QGIS Print Layouts.
- User problem: Users cannot place a detail view and a context view of the same theme on one sheet without exporting separate images and pasting them together.
- Target user: cartographers, atlas editors, urban planners
- Dependencies: D-001; D-042
- Required components: multi-frame layout model; frame link expressions; per-frame render caches
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Atlas publishers, municipal planning teams and hazard briefing authors pay for professional multi-panel sheets.
- Testing and validation: Link two frames with an overview expression, pan the detail frame and verify the overview updates; verify independent frames do not cross-update.

### D-005 - Inset and overview maps with extent indicators

- Description: Adds locator and inset frames that show where the main map sits in a larger context, with an extent indicator automatically derived from the parent frame. Insets can use a different projection and simplified context layers for clarity. Extent indicators can be rectangles, crosshairs or arrow styles as in ArcGIS extent indicators and QGIS overview maps.
- User problem: Readers of large-scale sheets get lost without an index showing the mapped area in regional context.
- Target user: cartographers, map publishers, emergency briefing authors
- Dependencies: D-004; D-043
- Required components: inset frame type; extent indicator renderer; context layer presets
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Street atlas and field map book producers pay for readable locators because they are a standard expectation of paid map products.
- Testing and validation: Generate an inset for a rotated main frame and verify the indicator geometry matches the main frame extent reprojected into the inset frame.

### D-006 - Dynamic text and data-bound layout elements

- Description: Layout text and element properties bind to expressions: page number, map extent coordinates, layer statistics, current date or any feature attribute. When the driving data changes, all bound elements update on redraw. QGIS dynamic text and ArcGIS Pro dynamic text establish this pattern.
- User problem: Producers hand-edit titles, dates and coordinate readouts on every sheet and introduce transcription errors.
- Target user: cartographers, map series producers, report authors
- Dependencies: D-001; D-036
- Required components: expression engine with layout context; element property bindings; refresh scheduler
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Series producers pay because data-bound text eliminates per-sheet manual editing across hundreds of pages.
- Testing and validation: Bind title and extent text to expressions, change the map extent and dataset, and verify exported text matches the computed values.

### D-007 - Legend builder and refinement

- Description: Generates a legend automatically from map layers and their symbology, then allows per-layer control: hide classes, rename entries, set patch shapes and sizes, group items and arrange multi-column layouts. Legends can filter to the mapped extent or visible scale range. QGIS legend items and ArcGIS Pro legends with legend patch shapes provide the reference behavior.
- User problem: Auto-generated legends arrive bloated with classes that are not on the sheet, and manual rebuilds drift out of sync with the data.
- Target user: cartographers, GIS analysts, infographic designers
- Dependencies: D-001; D-020; D-021
- Required components: legend model bound to renderer state; patch shape library; multi-column flow layout; extent and scale filters
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Every paid map product carries a legend; refinement controls reduce manual layout hours for production teams.
- Testing and validation: Build a legend from a 25-class layer, exclude 10 classes, filter to extent and verify the exported legend matches the configuration after a data update.

### D-008 - Scale bar and scale text generator

- Description: Provides scale bar styles (single and double division, alternating boxes, hollow bar) with configurable units, subdivision counts and automatic round-number sizing. Also provides representative fraction and verbal scale text that recomputes when the frame scale changes. QGIS and ArcGIS Pro scale bar items support these styles.
- User problem: Hand-built scale bars drift out of agreement with the actual frame scale after zooming or resizing.
- Target user: cartographers, field map producers
- Dependencies: D-001
- Required components: scale bar renderer; unit conversion service; auto-sizing to page units
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: A base element of every printed map; agencies pay indirectly through production speed and error reduction.
- Testing and validation: Place a scale bar on a frame at a known scale, export at a set DPI and measure the bar length in the raster to confirm it equals the computed ground distance.

### D-009 - North arrow library with declination support

- Description: Ships true north, grid north and magnetic north arrow styles with configurable declination, plus ornamental compass roses. Arrows auto-orient to the map frame rotation, and magnetic variants document declination and grid convergence values on the sheet. ArcGIS Pro supports true, grid and magnetic north arrows and QGIS ships north arrow items.
- User problem: Rotated map frames end up with north arrows pointing the wrong way, and declination values are copied manually from external calculators.
- Target user: cartographers, survey deliverable producers, navigational map makers
- Dependencies: D-001; D-042
- Required components: north arrow symbol library; frame rotation listener; declination field with World Magnetic Model lookup
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Navigation-oriented map producers pay for declination-correct arrows to meet orientation accuracy expectations.
- Testing and validation: Rotate a frame 30 degrees, set declination from the World Magnetic Model for a test location and verify the exported arrow orientation equals true north direction minus rotation plus declination.

### D-010 - Grid and graticule generator

- Description: Builds latitude-longitude graticules and projected coordinate grids over any map frame with configurable interval, line style, frame ticks, inside and outside labels and label formats (decimal degrees, degrees-minutes-seconds). Supports clipped grids that follow irregular frame shapes. QGIS grid items and ArcGIS data frame grids provide the baseline.
- User problem: Users hand-draw grid lines in drawing software when their GIS grid tools cannot match the sheet projection and label conventions.
- Target user: cartographers, topographic map producers
- Dependencies: D-001; D-042; PROJ
- Required components: grid geometry generator; coordinate label formatter; grid line style set; frame tick renderer
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Topographic and planning map products are expected to carry grids; agencies pay for correct automatic grids instead of manual drafting.
- Testing and validation: Generate a 1 km UTM grid and a 30-minute graticule on the same frame and verify label coordinates against PROJ-computed values at grid intersections.

### D-011 - Advanced grid systems (MGRS, index, measured)

- Description: Templates and generators for specialized grids: MGRS with 100 km square labels, index grids with alpha-numeric cells for map books, and measured grids tied to a datum. Includes grid zone boundary rendering and lettered or numbered cell identification for find-by-reference workflows. ArcGIS Grid and Graticule Builder supports comparable grid styles.
- User problem: Military, emergency and atlas products need reference grid systems that plain latitude-longitude grids cannot express.
- Target user: defense cartographers, emergency planners, atlas editors
- Dependencies: D-010
- Required components: MGRS geometry and label engine; index grid cell generator; grid template format
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Defense and emergency mapping organizations pay for compliance with standard reference grid conventions.
- Testing and validation: Generate an MGRS grid over a known zone and verify 100 km square identifiers and coordinate strings against published reference tables.

### D-012 - Cartographic typography engine

- Description: Fine-grained text control for map labels and layout text: font family and style, size units (points, millimeters, map units), letter and word spacing, capitalization transforms, halos, shadows, outlines and background shapes. Supports multi-line formatting, character-level overrides and consistent rendering across export formats through a shared shaping stack built on FreeType and HarfBuzz.
- User problem: Type set in the GIS reflows or loses halos when exported, and designers cannot apply house typography rules consistently.
- Target user: cartographers, typographers, map publishers
- Dependencies: D-013; FreeType; HarfBuzz
- Required components: text shaping pipeline; text style store; halo and shadow renderer; font fallback manager
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Publishers with brand standards pay for typography fidelity across print and web outputs.
- Testing and validation: Render a label set with halos, spacing and mixed scripts, export to PDF and SVG, and compare glyph positions and halo geometry between outputs.

### D-013 - Automated label placement engine

- Description: Places labels for point, line and polygon layers using candidate generation and scoring to minimize overlaps, as in the Esri Maplex engine and the QGIS PAL labeling engine. Supports placement priorities, repetition intervals, obstacle layers, text fitting and rotation rules. Runs incrementally so editing one feature only re-solves its neighborhood.
- User problem: Manual label dragging over dense maps takes days and still misses collisions when data updates.
- Target user: cartographers, atlas producers, topographic mapping teams
- Dependencies: D-012; GEOS
- Required components: candidate generation per geometry type; conflict solver with priority and cost; obstacle registry; incremental re-solve on edit
- Provenance: existing-industry
- Complexity: very-high
- Priority: P0
- Commercial potential: Any organization producing dense reference maps (topographic, street, atlas) pays for labeling because it dominates production time.
- Testing and validation: Label a benchmark dataset with known dense areas and assert zero label-label overlaps at final scale while priority rules are honored and runtime stays within budget.

### D-014 - Expression-driven labeling and class priorities

- Description: Label text and properties derive from expressions: multi-field concatenation, conditional casing, numeric formatting, language variants and per-class placement styles. Label priority weights, display scale ranges and classification-based label classes let streets outrank buildings and capitals outrank towns.
- User problem: Users need different label treatment per feature class but must clone layers to fake it.
- Target user: cartographers, GIS analysts
- Dependencies: D-013
- Required components: expression engine with feature context; class-based label rules; priority weight editor
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Production teams pay for rule-driven labeling to keep hundreds of layers maintainable across releases.
- Testing and validation: Define conditional label expressions over a test layer and verify rendered text, casing and priority order match the rules.

### D-015 - Curved, along-line and area labeling

- Description: Places labels curved along lines with upright and bidirectional control, offset and spacing rules for rivers and roads, and inside or outside area placement with polygon fitting for irregular boundaries. Supports per-symbol labeling for multi-part streets. These behaviors exist in Maplex, QGIS PAL and MapServer labeling.
- User problem: Straight labels over curved streets and rivers look amateur and often fall off the line entirely.
- Target user: cartographers, street and hydrography map producers
- Dependencies: D-013; GEOS
- Required components: curved text layout along path; line placement spacing rules; polygon interior fit solver
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Road atlas and topographic producers pay for curved placement since it is the visible quality bar of professional sheets.
- Testing and validation: Label a sinusoidal test road and a crescent-shaped lake and verify arc-length positioning, upright character orientation and no label extends beyond geometry end points.

### D-016 - Label conflict resolution and obstacle weighting

- Description: Global conflict handling across all labeled layers on a layout: label ranking between layers, declared obstacle features (for example protected building footprints), cost penalties for overlaps and callout fallback when no free candidate exists. Includes cross-layer priority tables so one composite sheet deconflicts coherently.
- User problem: Independent per-layer labelers stack text on top of each other in mixed-scale compositions.
- Target user: cartographers, map series producers
- Dependencies: D-013
- Required components: global conflict solver; obstacle weight editor; cross-layer priority table
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Agencies producing composite sheets pay for coherent deconfliction instead of per-layer manual fixes.
- Testing and validation: Run a synthetic scenario with guaranteed cross-layer conflicts and verify the higher-priority class wins per the configured priority table.

### D-017 - Callouts and leader lines

- Description: Converts displaced labels into callouts with leader lines, balloons and anchored boxes. Leader routing respects obstacles and page elements; styles include single-segment, elbow and curved leaders. ArcGIS annotation callouts and QGIS label callouts provide the reference behavior.
- User problem: Dense point maps force labels far from features with no clean connector, producing ambiguous reference.
- Target user: cartographers, reference map editors, infographic designers
- Dependencies: D-013; D-018
- Required components: leader router with obstacle avoidance; callout symbol styles; anchor and gap controls
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Atlases and reference maps pay for callouts to keep dense metropolitan sheets readable.
- Testing and validation: Force collisions in a point cluster, enable callouts and verify leaders avoid obstacles and terminate with correct anchors and gaps.

### D-018 - Editable annotation store

- Description: Converted and hand-placed text persists as annotation records with position, style and reference scale, editable individually or by class. Annotation can link back to source features or stand alone, and imports from CAD text and label engines. ArcGIS annotation feature classes and QGIS annotation layers implement this pattern.
- User problem: Hand-fixed labels vanish when a layer is re-labeled or the project is shared because the fixes live only in the session.
- Target user: cartographers, production teams maintaining reference maps
- Dependencies: D-012; D-013
- Required components: annotation storage schema; annotation edit tools; link-to-feature binding; import converters
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Reference map maintainers pay to preserve editorial labor across update cycles.
- Testing and validation: Convert labels to annotation, move 20 items, re-run automated labeling and verify hand placements survive and linked items follow geometry edits.

### D-019 - Label placement quality report

- Description: A first-class QA report for labeling: counts of unresolved overlaps, displaced labels, callout fallbacks, label-to-feature ambiguity and obstacle violations, per layer and per sheet. Includes a conflict density heatmap and a queue of suggested fixes such as shrinking font, raising priority or adding callouts. No mainstream GIS ships labeling diagnostics as an inspectable report; teams currently eyeball printed sheets.
- User problem: Reviewers find label collisions after printing, when fixes are most expensive.
- Target user: cartography QC leads, production managers
- Dependencies: D-013; D-016
- Required components: conflict metrics collector; report renderer; fix suggestion rules
- Provenance: proposed
- Complexity: medium
- Priority: P2
- Commercial potential: Map production teams pay for measurable QC gates that catch collisions before print or publication.
- Testing and validation: Inject known conflicts into a fixture map, run the report and assert every injected conflict is detected and correctly classified.

### D-020 - Categorized symbology renderer

- Description: Assigns colors, symbols and transparency to unique attribute values with automatic class generation, value merging, grouping and reordering. Supports date and time categories and null handling. Equivalent to unique-value renderers in ArcGIS Pro and categorized styling in QGIS.
- User problem: Users hand-build per-value styles in spreadsheets and lose them when categories change.
- Target user: GIS analysts, cartographers
- Dependencies: D-038; D-058
- Required components: unique-value classifier; category table editor; palette binding
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Core styling capability every buyer expects; differentiation comes from speed on high-cardinality data.
- Testing and validation: Categorize a 10,000-unique-value column, edit 5 class symbols, save and reload, and verify persistence plus renderer performance against a budget.

### D-021 - Graduated symbology with classification modes

- Description: Class-breaks styling with natural breaks (Jenks), equal interval, quantile, standard deviation, pretty breaks and manual breaks, each with histogram preview and break editing. Applies to colors, symbol sizes and graduated line widths. Matches graduated color and size renderers in QGIS and ArcGIS Pro.
- User problem: Choosing break positions by eyeballing histograms produces misleading choropleth classes.
- Target user: cartographers, statisticians, planners
- Dependencies: D-020; D-038
- Required components: classification algorithms (Jenks, quantile, standard deviation, pretty); histogram widget; break editor
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Thematic map producers pay for statistically defensible classification with visible justification.
- Testing and validation: Unit-test each classification algorithm against reference datasets with known break values and verify histogram selection stays in sync with edits.

### D-022 - Rule-based symbology

- Description: Symbology defined as ordered, expression-backed rules where the first matching rule styles the feature, supporting scale conditions, geometry conditions and else-fallbacks. Includes rule import and export and drag reordering. This is QGIS rule-based rendering and ArcGIS Pro expression-based symbology.
- User problem: Complex styling intent such as status combined with season and scale cannot be expressed by simple category or break renderers.
- Target user: advanced GIS analysts, cartographers, utility and pipeline mappers
- Dependencies: D-020
- Required components: rule tree editor; expression compiler; rule evaluation engine with scale filter
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Utilities and infrastructure mappers pay because their styling logic encodes operational rules.
- Testing and validation: Compose overlapping rules with known precedence and verify first-match semantics and scale gating across zoom levels.

### D-023 - Bivariate symbology

- Description: Cross-classifies two attributes into a bivariate color matrix (for example income by population density) with a two-dimensional legend and optional second-variable transparency. Includes ramp design for the matrix and a diagnostic scatterplot for class balance. ArcGIS Pro ships bivariate choropleth; deeper matrix legend editing and multivariate diagnostics here extend that baseline.
- User problem: Analysts overlay two rate variables as separate layers and readers cannot see the joint pattern.
- Target user: demographic analysts, planners, health geographers
- Dependencies: D-021; D-038
- Required components: bivariate matrix classifier; two-dimensional legend renderer; paired color ramp designer; scatter diagnostic panel
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Census, health and real estate analytics teams pay for joint-pattern maps that communicate two variables honestly.
- Testing and validation: Render a 3 by 3 bivariate map against a manually built reference and verify legend cells map one-to-one to data classes.

### D-024 - Proportional symbol mapping

- Description: Sizes point and polygon-centroid symbols proportionally to data values with a Flannery perceptual compensation option, legend sizing keys and data-defined min-max clamping. Handles overlapping symbols by drawing order on value. Equivalent to proportional symbol renderers in QGIS and ArcGIS Pro.
- User problem: City populations mapped with uniform symbols hide magnitude differences, and naive linear scaling misleads size perception.
- Target user: cartographers, demographers, data journalists
- Dependencies: D-020; D-037
- Required components: proportional size solver; Flannery exponent option; value-sorted draw order; nested legend sizing key
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Newsroom and census products pay for perceptually correct magnitude display.
- Testing and validation: Verify symbol areas follow the value transform within tolerance and that draw order avoids occlusion of smaller values.

### D-025 - Dot density mapping

- Description: Renders counts as stably distributed dots inside polygons, with configurable dot value, dot size, multi-variable colors and seeded reproducibility across renders and exports. Supports masking dots out of water and other exclusion zones. Dot density renderers exist in ArcGIS Pro and QGIS.
- User problem: Choropleths of counts over large areal units mislead; readers need raw magnitude impressions inside each unit.
- Target user: demographers, election analysts, historians
- Dependencies: D-020
- Required components: seeded in-polygon point sampler; multi-variable dot renderer; exclusion mask handling
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Census and polling organizations pay for count-preserving visuals in publications.
- Testing and validation: Render twice with the same seed and verify identical dot layouts; verify dot counts per polygon match the expected value conversion.

### D-026 - Density and heatmap rendering

- Description: Kernel density estimation and weighted heat surfaces rendered live over point sets with configurable radius, kernel and color ramp, plus optional weighting by an attribute. Provides inverse-distance interpolation as an alternative surface. Live heat renderers exist in QGIS, ArcGIS Pro and web mapping stacks.
- User problem: Analysts export point clouds to separate statistics software just to see an intensity surface.
- Target user: crime analysts, ecologists, epidemiologists, operations managers
- Dependencies: D-020; D-038
- Required components: kernel density raster engine; live preview renderer; attribute weighting; ramp binding
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Public safety and ecology teams pay for immediate intensity views during exploration and briefings.
- Testing and validation: Compare renderer output against an independently computed kernel density raster on identical parameters with maximum cell difference within tolerance.

### D-027 - Symbol level ordering and blend modes

- Description: Controls drawing order across symbol layers and features so road casings interleave correctly at junctions (symbol levels), and offers blend modes (multiply, screen, overlay) across layers for overprinting effects. Supported in QGIS symbol levels and ArcGIS symbol level drawing.
- User problem: Road network symbols draw casings incorrectly at junctions, and designers fake blend effects in image editors after export.
- Target user: cartographers, basemap designers
- Dependencies: D-020; D-029
- Required components: symbol level table; global draw order scheduler; compositor blend modes
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Basemap teams pay because casing correctness is a visible quality marker of professional maps.
- Testing and validation: Render a synthetic road junction fixture and verify casing continuity per the configured level table and blend compositing against reference rasters.

### D-028 - Point symbol editor

- Description: Builds multi-layer point symbols from SVG, TrueType glyphs, raster markers, geometric shapes and vector strokes, with rotation, anchoring, offset and size units. Includes character previews, symbol previews against light and dark backgrounds and export or import of symbol files. Comparable to the ArcGIS Pro symbol builder and QGIS symbol editor.
- User problem: Teams cannot reproduce house symbol sets without external vector editors and repeated manual export rounds.
- Target user: cartographers, symbol librarians
- Dependencies: D-058; D-060
- Required components: layered symbol model; SVG and TrueType import; preview renderer; symbol file format
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Agencies maintaining symbol standards pay to author and version symbols in-house.
- Testing and validation: Author a 3-layer symbol, apply it to a fixture layer, export and reload, and verify pixel-equivalent rendering at 96 and 300 DPI.

### D-029 - Line and polygon symbol editor

- Description: Composes line symbols from multiple strokes with dashes, arrows, line joins and caps and per-layer offsets, and polygon fills from solid, pattern, SVG, shapeburst gradient and hatched fills with outlines. Includes per-feature symbol overrides for exceptions. Matches capabilities in QGIS and ArcGIS Pro symbol editors.
- User problem: Complex basemap strokes such as fenced roads, rail with ticks and dashed boundaries require stacked layers that teams rebuild ad hoc.
- Target user: cartographers, basemap maintainers
- Dependencies: D-027; D-058
- Required components: multi-stroke line composer; fill pattern engine; gradient and shapeburst renderer; override store
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Basemap and atlas producers pay for reusable complex symbols instead of repeated manual reconstruction.
- Testing and validation: Rebuild reference symbols (rail with ticks, dual-casing road) and compare rendering against reference images at two scales.

### D-030 - Choropleth normalization assistant

- Description: Guides rate selection for choropleths: detects count versus rate fields, proposes normalization (area, population, per time), warns against raw-count mapping and computes rate reliability for small denominators with optional hatching of unreliable units. Classification engines exist everywhere; the reliability diagnostics and guided normalization flow are the added layer.
- User problem: Users map raw counts and produce maps that mostly show population distribution rather than the phenomenon of interest.
- Target user: data journalists, planners, public health analysts
- Dependencies: D-020; D-021
- Required components: field type inference; normalization advisor rules; reliability estimator; hatch overlay renderer
- Provenance: hybrid
- Complexity: low
- Priority: P2
- Commercial potential: Newsrooms and public agencies pay for guardrails that prevent statistically indefensible maps.
- Testing and validation: Feed a fixture with known small-population units and verify reliability flags and hatch overlays mark exactly those units.

### D-031 - Flow map renderer

- Description: Renders origin-destination pairs as weighted, curved flow lines with optional edge bundling, arrowheads, direction coloring and magnitude-based width, plus filtering and animation hooks. Web tools such as flowmap.blue and research bundling algorithms exist; a first-class desktop renderer with legend integration is the gap this fills.
- User problem: Origin-destination matrices sit in tables; users export to bespoke JavaScript tools to see flows and lose print composition control.
- Target user: transport planners, migration researchers, trade analysts
- Dependencies: D-024; D-037; GEOS
- Required components: origin-destination edge renderer; edge bundling option; width and opacity scaling solver; flow legend key
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Transport authorities, logistics firms and migration studies pay for publication-grade flow visuals.
- Testing and validation: Render a known origin-destination fixture and verify edge widths map linearly to weights and bundling reduces crossings without moving endpoints.

### D-032 - Cartogram generator

- Description: Warps polygon geometries so areas become proportional to a chosen attribute using diffusion-based (Gastner-Newman) or rubber-sheet methods while keeping topology recognizable. Outputs feed any symbology, and side-by-side comparison panels show original versus cartogram. The QGIS cartogram plugin and ScapeToad implement diffusion cartograms.
- User problem: Electoral and population stories distort on geographic area maps, and cartogram generation requires separate tools with clunky data exchange.
- Target user: cartographers, political scientists, data journalists
- Dependencies: D-044; GDAL
- Required components: diffusion cartogram solver; topology preservation checks; comparison frame layout
- Provenance: existing-industry
- Complexity: high
- Priority: P3
- Commercial potential: Media and research groups pay occasionally; a specialist feature with strong communication value.
- Testing and validation: Run a fixture where the attribute equals known target areas and verify polygon areas converge within tolerance while adjacency is preserved.

### D-033 - Dasymetric refinement toolkit

- Description: Redistributes areal-unit statistics onto inhabited zones using ancillary layers (buildings, land cover, water exclusion) with binary and percent-weight dasymetric methods, and validates mass conservation per source unit. Dasymetric workflows exist in research and via areal interpolation in ArcGIS Geostatistical Analyst; a guided general-purpose toolkit is the value add.
- User problem: Population or density mapped on census polygons smears people over uninhabitable land, misleading exposure and service analysis.
- Target user: population mappers, health researchers, planners
- Dependencies: D-030; GDAL; GEOS
- Required components: ancillary layer weighting engine; mass conservation checks; validation against control totals; grid and polygon output writer
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Epidemiology, disaster exposure and market analysis teams pay for finer, defensible population surfaces.
- Testing and validation: Distribute synthetic totals with known weights and verify every source unit sum is conserved and exclusion zones receive zero population.

### D-034 - Small multiples generation

- Description: Generates repeated mini-maps (one per category or time slice) on one or more pages with shared extent, shared symbology and per-panel titles from a single configuration. QGIS reports and atlas generation cover part of this; a dedicated small-multiples composer with panel grid control closes the gap.
- User problem: Analysts duplicate a layout 12 times by hand to show a variable across months or classes.
- Target user: data journalists, researchers, report authors
- Dependencies: D-001; D-036; D-006
- Required components: panel grid generator; per-panel data filter bindings; shared style propagation
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Reporting teams and publishers pay for one-click repeated panels in recurring publications.
- Testing and validation: Generate 12 monthly panels from a time-enabled layer and verify each panel filters to its slice while sharing extent and symbology.

### D-035 - Temporal animation export

- Description: Exports map animations over time-enabled layers as GIF, MP4 or frame sequences with configurable frame rate, cumulative or snapshot modes, and animated legends and labels. The QGIS Temporal Controller and ArcGIS Pro animations support this pattern.
- User problem: Time-enabled maps stay static in deliverables; clients ask for videos for briefings and public channels.
- Target user: cartographers, communication teams, emergency analysts
- Dependencies: D-001; D-006
- Required components: temporal controller; frame renderer; video encoder wrapper (GIF, MP4); animation timeline editor
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Communications teams pay because video deliverables extend map reach beyond technical audiences.
- Testing and validation: Render a 24-frame animation from a daily dataset and verify frame timestamps, cumulative mode behavior and output codec properties.

### D-036 - Atlas series generation engine

- Description: Generates one output page per feature of a coverage layer (data-driven pages): each page gets its extent, dynamic text, filtered layers and optional single-page legend. Includes cover pages, page ordering rules, expression-based filenames and page skipping rules. QGIS Atlas generation and ArcGIS Map Series (Data Driven Pages) are the reference implementations.
- User problem: Producing 500 parcel or district sheets by hand is infeasible, and manual copies drift from the source data.
- Target user: atlas producers, municipal GIS teams, field map book makers
- Dependencies: D-001; D-006; D-051
- Required components: coverage feature iterator; per-page render pipeline; filename and ordering rules; cover page support
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Map book producers pay directly: atlas automation is a headline productivity feature.
- Testing and validation: Generate a 50-page series from a fixture coverage, verify each page extent, filtered content and naming rule, and compare a random page against a manual reference.

### D-037 - Attribute-driven symbology overrides

- Description: Data-defined overrides bind any symbol property (size, color, rotation, transparency, offset) to attributes or expressions, with per-feature exception editing. Supports size-by-field, rotation-by-bearing and color-by-value patterns. QGIS data-defined overrides and ArcGIS Pro attribute-driven symbology provide this.
- User problem: Symbology that must vary per feature, such as bearing, measured width or status color, forces layer cloning or manual edits.
- Target user: utility mappers, surveyors, hydrographers
- Dependencies: D-020; D-028; D-029
- Required components: override binding on every symbol property; expression engine hooks; per-feature override editor
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Network and hydrographic producers pay because per-feature variation is inherent to their data.
- Testing and validation: Bind rotation to a bearing field and size to a width field, then verify rendered geometry matches expected transforms on sampled features.

### D-038 - Color ramp designer and palette library

- Description: Creates and edits color ramps (continuous, discrete, class-break) with interpolation in RGB and CIELAB or CIELCh spaces, imports palettes from ColorBrewer, cpt-city and images, and stores organization ramps with usage notes. Includes ramp previews on live maps and value readout at any fraction. QGIS ramp tooling and ArcGIS color schemes cover this space.
- User problem: Teams rebuild the same ramps per project and lose color consistency across the organization's products.
- Target user: cartographers, brand guardians, map designers
- Dependencies: D-058; D-060
- Required components: ramp editor with color space interpolation; palette importers; organization ramp store; ramp preview
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Organizations enforcing visual identity pay for shared, versioned palettes.
- Testing and validation: Interpolate a ramp in CIELAB between two anchors and verify midpoint values; import a cpt file and verify stop fidelity.

### D-039 - Color vision deficiency simulation

- Description: Simulates protanopia, deuteranopia, tritanopia and achromatopsia on any map view or layout so authors can check readability using standard color vision deficiency transformation matrices. Applies live to the canvas and to exports. QGIS includes color vision deficiency preview and ArcGIS Pro offers comparable simulation.
- User problem: Roughly one in twelve male readers has a color vision deficiency variant, and authors discover unreadable color pairs only through reader feedback after publication.
- Target user: cartographers, accessibility officers, publishers
- Dependencies: D-038; D-001
- Required components: color vision transform shaders; side-by-side preview; export simulation toggle
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Public sector and education publishers pay for accessibility compliance evidence.
- Testing and validation: Apply published color vision deficiency matrices to reference color patches and verify output matches independently computed values.

### D-040 - Map accessibility linter

- Description: Scans maps and layouts for accessibility issues: color pairs failing contrast or color-vision distinguishability, text below legibility minimums at print size, symbols relying on color alone and missing alternative text in exports. Produces a scored report with per-issue fixes and can gate exports until critical issues clear. No mainstream GIS ships an integrated map accessibility audit; web contrast checkers exist only as external tools.
- User problem: Organizations must meet accessibility mandates for published maps but have no tooling to audit them inside the authoring environment.
- Target user: accessibility officers, public sector map publishers, education providers
- Dependencies: D-038; D-039; D-012
- Required components: contrast and color-vision pair checker; print-size text metrics; color-only encoding detector; report and export gate
- Provenance: proposed
- Complexity: medium
- Priority: P2
- Commercial potential: Government and education buyers pay to demonstrate accessibility compliance for public map products.
- Testing and validation: Build fixture maps with known violations (low contrast pair, undersized text, color-only classes) and assert each is flagged with the correct severity.

### D-041 - Projection selection advisor for display

- Description: Recommends a display projection from the map extent, latitude band and purpose (equal-area for distribution, conformal for navigation, equidistant for measurement), with distortion visualizations such as Tissot indicatrices on any candidate. The Projection Wizard web tool demonstrates the guidance pattern; an integrated advisor with in-app distortion rendering is the hybrid value.
- User problem: Authors pick Web Mercator by default and ship small-scale maps with inflated high-latitude areas.
- Target user: cartographers, educators, analysts producing small-scale maps
- Dependencies: D-042; PROJ
- Required components: purpose-to-projection rule set; Tissot indicatrix renderer; distortion metric panel
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Publishers and educators pay for defensible projection choices and distortion evidence during review.
- Testing and validation: For known extents (global, mid-latitude, polar), verify the advisor returns the expected projection families and indicatrix areas match PROJ-computed distortion.

### D-042 - On-the-fly reprojection with projection metadata

- Description: Reprojects all layers into any map frame CRS at draw time using PROJ with transparent transformation grids, and warns when transformation accuracy is degraded. Auto-fills projection notes (name, EPSG code, units, datum transformation) into layout captions. QGIS and ArcGIS Pro handle on-the-fly reprojection; accuracy warnings and caption automation add polish.
- User problem: Mixed-CRS projects silently misalign layers or apply wrong transformations without telling the map author.
- Target user: all GIS users, cartographers, project leads
- Dependencies: PROJ; GDAL
- Required components: PROJ-based transformation pipeline; transformation grid resolver; accuracy warning service; caption metadata formatter
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Baseline capability expected by every buyer; products differ in transformation transparency and warnings.
- Testing and validation: Load layers in three CRS, set a frame CRS and verify point positions against independently transformed coordinates; force a missing-grid scenario and confirm the warning fires.

### D-043 - Line simplification toolkit

- Description: Simplifies and smooths lines with Douglas-Peucker, Visvalingam-Whyatt and Chaikin or B-spline smoothing, with tolerance preview, shared-boundary preservation option and per-feature vertex and length statistics. GRASS v.generalize and GDAL simplification implement the core algorithms.
- User problem: High-resolution coastline and boundary data renders slowly and prints with unusable clutter at small scales.
- Target user: cartographers, data engineers, web map authors
- Dependencies: GEOS; GDAL; D-044
- Required components: Douglas-Peucker and Visvalingam implementations; smoothing operators; topology-aware mode; preview and statistics panel
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Anyone serving multi-scale data pays for generalization to keep performance and readability.
- Testing and validation: Run each algorithm on reference geometries with known vertex counts and compare preserved area error against published behavior.

### D-044 - Topology-aware polygon generalization

- Description: Simplifies polygon networks while keeping shared boundaries shared, closing tiny slivers and preserving area within tolerance, using topology-first approaches like mapshaper. Includes sliver removal, small island dropping thresholds and coverage repair after simplification.
- User problem: Independent per-polygon simplification tears administrative networks apart at shared borders.
- Target user: cartographers, census map producers, web map data engineers
- Dependencies: D-043; GEOS
- Required components: topology builder and edge map; network simplification solver; sliver and gap repair; area preservation monitor
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Statistical agencies pay because boundary integrity is contractual in published data products.
- Testing and validation: Simplify a multi-region fixture and assert zero gaps or overlaps at shared edges and area change within the stated tolerance.

### D-045 - Point displacement and thinning

- Description: Resolves point pileups by thinning to a minimum spacing or by displacing symbols apart with leader-line (spider) aggregation, preserving one-to-one feature counts or aggregating with counts. Includes scale-driven thresholds so behavior changes per zoom. ArcGIS Pro provides marker dispersion and leader-based aggregation; QGIS relies on processing tools and plugins for comparable behavior.
- User problem: Dense point layers such as crash locations or addresses render as unreadable blobs at small scales.
- Target user: safety analysts, cartographers, facility mappers
- Dependencies: D-013; GEOS
- Required components: minimum spacing solver; leader-line aggregation renderer; scale rule hooks; count-preserving mode
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Safety and asset publishers pay for legible dense-point sheets without discarding data.
- Testing and validation: Generate clustered fixtures, apply displacement and verify no pair violates minimum spacing and every leader maps to exactly one source point.

### D-046 - Cartographic representations and symbol overrides

- Description: Stores symbology as rules with per-feature overrides and geometry effects (offset, taper, simplify) so display generalization never edits source geometry. Enables geometry-free display generalization for production databases. ArcGIS cartographic representations implement this model; QGIS approximates it with layer-level overrides.
- User problem: Production teams must fork datasets to make display-only geometry tweaks, doubling maintenance.
- Target user: national mapping agencies, cartographic database maintainers
- Dependencies: D-027; D-029
- Required components: representation rule store; geometry effect operators; override editor; source-data protection mode
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Mapping agencies pay for display-versus-data separation in their master databases.
- Testing and validation: Apply an offset effect to selected features and verify source geometry is unchanged and rendering reflects overrides after reload.

### D-047 - Area aggregation and typification

- Description: Generalizes groups of small features: aggregates adjacent buildings into blocks, collapses building clusters to representative symbols and typifies point clusters by keeping representative samples at target density. Includes removal by minimum size and importance ranking. The ArcGIS generalization toolset includes polygon aggregation; typification support elsewhere is partial.
- User problem: At small scales, thousands of buildings print as ink smears, and manual selection and merging is unaffordable at national coverage.
- Target user: national mapping agencies, topographic database maintainers
- Dependencies: D-044; D-045; GEOS
- Required components: aggregation solver with adjacency and gap tolerance; typification selector; importance ranking; minimum size filters
- Provenance: existing-industry
- Complexity: very-high
- Priority: P2
- Commercial potential: Agencies producing multi-scale national topographic products pay; generalization is a core cost driver.
- Testing and validation: Aggregate a synthetic building cluster fixture and verify output count falls within target density while the block footprint is preserved within tolerance.

### D-048 - Print-ready PDF export with CMYK and bleed

- Description: Exports layouts to PDF with bleed and trim marks, page boxes (trim, bleed, media), ICC-based CMYK color intents for offset printing, optional PDF/X-style conformance and overprint handling. Provides preflight checks for font embedding and spot colors. ArcGIS Pro exports CMYK-capable PDFs and professional print pipelines complement this with MAPublisher and Illustrator workflows.
- User problem: Commercial printers reject GIS PDFs for RGB color, missing bleed and unembedded fonts, forcing rework through design tools.
- Target user: print production staff, map publishers, agencies contracting presses
- Dependencies: D-001; D-049
- Required components: PDF writer with page boxes; ICC color management with CMYK intents; bleed, trim and registration marks; font embedding and preflight checks
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Printers and publishers pay to hand press-ready files straight from the GIS without a design-tool round trip.
- Testing and validation: Export a test sheet with bleed and CMYK intent, open it with a PDF inspection tool and verify page boxes, CMYK ink coverage and the embedded font set.

### D-049 - Georeferenced raster export

- Description: Exports layouts and map views as GeoTIFF, PNG and JPEG with world files, and as tiled GeoTIFF, at chosen DPI with exact extent control and optional transparent background. Includes world-file precision and profile options for downstream georeferencing. GDAL-backed writers provide the baseline.
- User problem: Deliverables need raster copies that stay georeferenced for overlay in other systems, not just display images.
- Target user: GIS analysts, surveyors delivering basemap rasters, planners
- Dependencies: D-001; GDAL
- Required components: GeoTIFF writer; world file generator (tfw, pgw, jgw); DPI and extent controller; tile-aligned export option
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Engineering deliverables pay; georeferenced rasters drop straight into CAD and review platforms.
- Testing and validation: Export at a known DPI and extent, then verify corner pixel coordinates in an independent georeferencing reader against the requested extent.

### D-050 - Layered vector export (SVG and PDF)

- Description: Exports layouts as SVG and layered PDF preserving element grouping, layer names and live text so designers can post-edit in Illustrator or Inkscape. Offers options to rasterize complex fills, embed fonts and organize layers by map layer or element type. QGIS SVG and PDF export provides this pattern and MAPublisher workflows depend on it.
- User problem: Design teams receive flat exports and redo map art by hand because vector structure and text were lost.
- Target user: cartographers collaborating with graphic designers, publishers
- Dependencies: D-001; D-012
- Required components: SVG writer with groups and CSS; layered PDF writer; font embedding options; rasterization fallback for complex symbols
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Publishers with design pipelines pay; it is the handshake between GIS and print design.
- Testing and validation: Export a multi-layer layout, reopen it in a vector editor and verify layer names, editable text nodes and path counts match the source.

### D-051 - Batch and headless layout rendering

- Description: Renders layouts from templates plus parameters via command line and service APIs without the desktop UI, supporting bulk sheet production, scheduled re-renders and pipeline integration. Mirrors QGIS command-line rendering and MapFish Print server patterns. Includes template parameter contracts so callers cannot omit required bindings.
- User problem: Nightly map production and web services need rendered sheets without a human opening the design app.
- Target user: GIS engineers, automation leads, service operators
- Dependencies: D-036; D-001
- Required components: headless render core; command line and HTTP render endpoints; template parameter contract; queue with retry
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Production platforms pay for unattended rendering as an operational dependency.
- Testing and validation: Render 100 sheets headlessly from a parameter file and verify outputs match interactive renders on identical settings.

### D-052 - Print scale accuracy verification

- Description: Verifies that a printed or exported sheet matches its nominal scale: computes expected distances for measured test segments, accounts for printer scaling factors and paper distortion and produces a certificate-style report. Also validates that scale bars and grids on the sheet correspond to the frame's true scale. Professional practice exists but is manual; automated verification integrated with exports is the added layer.
- User problem: Sheets printed at fit-to-page scale quietly lose scale accuracy, and nobody notices until field measurements disagree.
- Target user: survey deliverable reviewers, print shops, agency QC staff
- Dependencies: D-008; D-010; D-048
- Required components: scale audit engine; measured segment overlay generator; print calibration worksheet; certificate report
- Provenance: hybrid
- Complexity: low
- Priority: P2
- Commercial potential: Agencies with contractual scale requirements pay for documented verification of deliverables.
- Testing and validation: Print a fixture at intentionally wrong scaling, run verification and confirm the report detects the deviation within measurement tolerance.

### D-053 - Map series quality control checker

- Description: Scans an atlas or map series before release: missing data sources, empty frames, overflowing labels, legend mismatch per page, broken dynamic text bindings, page order gaps and export failures. Produces per-page findings with severity and jump-to-fix navigation. No mainstream product ships series-wide QC as a first-class gate; teams run ad hoc scripts today.
- User problem: One broken page in a 400-page atlas is found by the client, not the producer.
- Target user: atlas production leads, QC staff, service operators
- Dependencies: D-036; D-019; D-051
- Required components: series-wide validation rules; per-page findings model; report with jump-to-fix; release gate hook
- Provenance: proposed
- Complexity: medium
- Priority: P2
- Commercial potential: Map book producers pay for a release gate that prevents costly reprints and re-shipments.
- Testing and validation: Inject faults into a fixture series (one missing source, one broken binding, one empty frame) and assert each page-level fault is reported with the correct page index.

### D-054 - Web map publishing

- Description: Publishes authored maps as interactive web maps: layer configuration, popups, visibility rules and basemap selection are exported to a hosted viewer or a self-hostable bundle. Includes share links, embeds and permission options. QGIS2web, ArcGIS Online publishing and GeoServer-based stacks demonstrate the pattern.
- User problem: Maps authored for print cannot reach stakeholders who only consume browsers and phones.
- Target user: GIS analysts, planners, communication teams
- Dependencies: D-057; D-055; GeoServer
- Required components: web map document serializer; hosted viewer template; popup and visibility configuration; embed and link generator
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Public agencies and enterprises pay to distribute maps to non-GIS stakeholders at scale.
- Testing and validation: Publish a reference map, load the result in a headless browser and verify layer visibility, popups and extent round trip against the source.

### D-055 - Vector tile style authoring

- Description: Edits Mapbox GL style JSON against vector tile sources with live preview, layer-by-layer paint and layout control, sprite management and source-layer inspection. Supports zoom-interpolated values and data-driven styling functions. Mapbox Style Specification tooling and Maputnik demonstrate the pattern; integration with desktop symbology is the differentiator.
- User problem: Basemap styling for vector tiles lives in JSON files that cartographers edit blind without map-aware tooling.
- Target user: basemap designers, GIS engineers, style maintainers
- Dependencies: D-056; D-020
- Required components: style JSON editor with schema validation; tile source previewer; sprite manager; zoom interpolation editor
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Organizations running their own basemaps pay for style productivity and brand consistency.
- Testing and validation: Author a style with zoom-interpolated widths, serve tiles locally and verify rendered output matches desktop symbology at the same zooms.

### D-056 - Tile cache export for basemaps

- Description: Generates XYZ, TMS and MBTiles caches from any map composition with configurable zoom ranges, transparent backgrounds and metadata; includes cache size estimation, resume and delta regeneration of changed extents. GDAL gdal2tiles and MapProxy implement the core patterns; integration with authored styles is the value.
- User problem: Field and offline applications need basemap tiles cut from the exact authored style, not generic online basemaps.
- Target user: field operations planners, offline app developers, GIS engineers
- Dependencies: D-055; GDAL
- Required components: tile pyramid renderer and scheduler; MBTiles and directory writers; cache size estimator; delta regeneration
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Offline mapping deployments pay; tiles are the delivery format for disconnected work.
- Testing and validation: Cut a 9-level cache and verify tile count arithmetic, transparency settings and correct tile coordinates against the XYZ scheme.

### D-057 - Scale-dependent rendering configuration

- Description: Manages per-layer and per-rule visibility ranges, symbol size scaling across zooms and label display scales, with a global scale ladder editor shared by print and web outputs. Includes detecting visibility conflicts such as layers that never show, and simulating any scale on canvas. QGIS scale-based rendering and ArcGIS Pro visibility ranges provide the baseline.
- User problem: Multi-scale maps show clutter at small scales and emptiness at large scales because ranges are set ad hoc per layer.
- Target user: basemap designers, web map authors, cartographers
- Dependencies: D-022; D-055
- Required components: scale ladder editor; visibility rule table; conflict detector; scale simulation control
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Anyone publishing multi-scale maps pays for readable zoom behavior; it defines perceived product quality.
- Testing and validation: Configure a ladder on a fixture stack and assert rendered layer sets at each named scale match the table, including the never-visible conflict report.

### D-058 - Organizational style library

- Description: A shared, versioned repository of symbols, color ramps, label styles and layout assets with categories, usage guidance, approval workflow and deprecation marks. Clients browse and pin library versions so older products keep rendering consistently. ArcGIS style files shared via portals and QGIS style databases partially cover this; governance and versioning are the added layer.
- User problem: Style files circulate as email attachments, fork silently and drift between teams and product versions.
- Target user: cartography leads, brand teams, GIS administrators
- Dependencies: D-028; D-029; D-038
- Required components: style repository service; versioning and approval workflow; category browser; client-side style cache with pinning
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: Organizations with map brand standards pay for governance; it prevents inconsistent public-facing products.
- Testing and validation: Publish a symbol, update it, pin a consumer to the old version and verify pinned rendering stays identical while new projects get the update.

### D-059 - Style interchange and conversion

- Description: Imports and exports styles across OGC SLD and Symbology Encoding, QGIS QML, ArcGIS stylx, Mapbox GL style JSON and open symbol formats, mapping symbols, ramps and label rules as faithfully as possible with an explicit loss report for unmapped properties. Enables reuse across the ecosystem instead of one-way lock-in.
- User problem: Styles trapped in one product's format block collaboration with partners using different stacks.
- Target user: GIS administrators, multi-tool cartography teams, open data publishers
- Dependencies: D-058; GeoServer; MapServer
- Required components: format adapters (SLD, SE, QML, stylx, Mapbox GL); semantic mapping table; loss report generator; round-trip validator
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Multi-vendor organizations and government buyers pay to avoid vendor lock-in on map assets.
- Testing and validation: Round-trip a comprehensive test style through each adapter and assert mapped properties survive and the loss report lists exactly the known unmappable items.

### D-060 - Cartographic design token system

- Description: Defines organization-wide design tokens (brand colors, typography scales, casing widths, halo strengths) that symbols, ramps, labels and layouts reference by name; changing a token updates every consuming product after review. Tokens carry color-vision-safe alternates and print or web variants. Mainstream GIS stores styles as static copies; a token layer with propagation does not exist as a product feature.
- User problem: A brand color change means hand-editing hundreds of styles across dozens of products.
- Target user: cartography leads, design system owners, GIS administrators
- Dependencies: D-058; D-038
- Required components: token schema and registry; binding resolver in renderers; change review and propagation job; variant sets (print, web, color-vision-safe)
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Large mapping organizations pay for brand and accessibility consistency at catalog scale.
- Testing and validation: Change a token value in a fixture organization, re-render dependent products and assert every bound style updated while pinned historical products remain unchanged.

