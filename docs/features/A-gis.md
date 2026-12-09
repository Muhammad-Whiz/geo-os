# Department A: Geographic Information Systems (GIS)

80 features (target 80).

### A-001 - Project file containers

- Description: A project bundles map views, layer references, styles, bookmarks, query definitions and tool settings into one openable artifact. ArcGIS Pro documents project files (.aprx) and QGIS documents project files (.qgz) backed by SQLite, and MapInfo Pro workspaces follow the same pattern. GEO-OS projects also record provenance for every referenced source so hand-offs remain auditable.
- User problem: Analysts lose hours reconstructing map setups from scattered files and loose settings when work is revisited or handed to a colleague.
- Target user: GIS analyst at a municipal government; GIS team lead in an engineering consultancy
- Dependencies: A-032
- Required components: project container store (SQLite-backed); layer reference resolver; project schema migration service
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Table stakes for desktop GIS adoption; agencies and consultancies pay for reliable project files that survive version upgrades and hand-offs.
- Testing and validation: Create a project with file, database and service layers plus styles and bookmarks; save, close, reopen and assert layer order, styles, CRS and bookmarks match exactly; test upgrade from a prior schema version.

### A-002 - Workspace profiles and recents

- Description: Per-user profiles hold default data paths, CRS, database connections, tool defaults and UI state separately from projects, following the user profiles documented in QGIS and application options documented in ArcGIS Pro. A recents index tracks recently opened projects, datasets, services and tools for fast re-access. Profiles can be backed up and moved between workstations.
- User problem: Every analyst re-entering connections, paths and defaults per machine wastes setup time and drifts into inconsistent configurations across a team.
- Target user: GIS analyst; GIS administrator managing many desktops
- Dependencies: A-001
- Required components: profile store; recents index; connection settings vault reference
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: GIS administrators at organizations with many desktops pay for profile management because it cuts onboarding and support load.
- Testing and validation: Create two profiles with different defaults and verify isolation of settings and recents; delete a recent item and confirm removal; move a profile folder to another machine and verify behavior.

### A-003 - Project templates

- Description: New projects can start from templates that predefine layer groups, connections, CRS, folder structure and starter styles. ArcGIS Pro documents project templates and QGIS supports creating projects from template files. Templates reduce setup drift for teams doing repeat work such as quarterly inspections.
- User problem: Teams repeating the same map setup for every job waste time and diverge in structure, making results harder to compare and review.
- Target user: Program managers running recurring survey or inspection workflows; GIS team lead
- Dependencies: A-001
- Required components: template store; template instantiation service
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Organizations with standardized recurring workflows pay for templates because they enforce consistency and speed up project kickoff.
- Testing and validation: Instantiate a template twice and verify both projects contain identical layer groups, CRS and connections; modify one and confirm the other is unaffected.

### A-004 - Project packaging and consolidation

- Description: Collect a project with its referenced data, styles and attachments into a single portable package that unpacks on another workstation, following the Package Project and Consolidate workflows documented in ArcGIS Pro. The packager reports unresolved references before bundling so nothing is silently dropped. Packages are the transport format for offline review and delivery.
- User problem: Sharing a project means chasing down every referenced file by hand, and missing sources are usually discovered only after delivery fails on the recipient machine.
- Target user: Consultant delivering projects to clients; reviewer receiving packaged work
- Dependencies: A-001; A-005
- Required components: packaging service; dependency collector; archive format handler
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Consultancies and contractors pay for packaging because complete deliveries are contractual obligations and failed hand-offs cost money.
- Testing and validation: Package a project referencing mixed local and database sources, unpack on a clean machine and verify all layers open; confirm the pre-packaging report lists unreachable sources.

### A-005 - Project dependency graph with impact preview

- Description: A live graph lists every dataset, service, style, model, definition query and saved selection a project depends on, with reachability and freshness status per node. Before an edit session is saved, the graph enumerates downstream artifacts that consume the edited data and previews which results would change. Existing applications list project data sources, but none document dependency-graph impact analysis tied to editing.
- User problem: Editors change a source layer without knowing that models, filters and saved selections built on it will silently shift, and errors surface only downstream.
- Target user: GIS analyst maintaining production datasets; QA reviewer for published maps
- Dependencies: A-001; A-076; A-065
- Required components: dependency graph service; dataset fingerprint store; impact preview engine
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Data custodians at utilities, cadastres and agencies would pay to prevent silent downstream breakage, which today costs rework and erodes trust in published products.
- Testing and validation: Build a chain where a layer feeds a model and a saved selection; edit the layer and verify both appear in the impact preview; remove the model and confirm the preview updates.

### A-006 - Multi-format vector import and export

- Description: Read and write vector data across Shapefile, GeoPackage, GeoJSON, KML, GML, CSV/WKT and CAD-derived formats through a driver layer, with geometry type coercion and Z/M dimension handling. GDAL/OGR documents this driver model, and QGIS, Global Mapper and ArcGIS Pro expose broad driver support. Loading reports format quirks that affect fidelity instead of failing silently.
- User problem: Practitioners juggle data from clients, agencies and CAD systems in a dozen formats and lose geometry or attributes on every conversion.
- Target user: GIS analyst receiving multi-source data; data engineer preparing datasets
- Dependencies: GDAL
- Required components: GDAL/OGR integration; format driver registry; import fidelity reporter
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Universal format support is a baseline purchase criterion for every GIS buyer; poor conversion fidelity is a common reason teams keep multiple tools.
- Testing and validation: Round-trip a fixture dataset through each supported format and compare feature counts, geometries and attributes; assert Z/M dimensions survive where the format supports them.

### A-007 - On-screen digitizing with edit sessions

- Description: Create point, line and polygon features in freehand, streaming or segmented modes inside an explicit edit session with save, discard and full undo/redo. ArcGIS Pro documents edit sessions and QGIS documents toggle editing with undo/redo. Session boundaries protect users from partial accidental writes.
- User problem: Digitizing from imagery or scanned plans is daily work, and accidental partial writes corrupt datasets that others depend on.
- Target user: GIS technician digitizing parcels, utilities or assets
- Dependencies: A-008; GEOS
- Required components: editing engine; edit session journal; undo/redo stack
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Editing is the daily core for municipal and utility GIS teams; a dependable editing engine is a primary purchase driver.
- Testing and validation: Digitize features of each geometry type, undo to empty, redo, save, reload from source and verify persisted geometry matches; discard a session and verify the source is unchanged.

### A-008 - Snapping engine

- Description: Snap digitizing and editing actions to vertices, edges, midpoints, intersections and perpendiculars with configurable tolerance and per-layer priority, following the snapping environments documented in ArcGIS Pro and QGIS. Live guides show the snap target before commitment so operators trust the result. Snapping state is saved per project and per user.
- User problem: Without reliable snapping, digitized boundaries drift and adjacent features do not close, producing slivers and topology errors that cost hours to clean.
- Target user: GIS technician digitizing parcel fabric or utility networks
- Dependencies: GEOS
- Required components: snapping candidate index; tolerance manager; snap guide renderer
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Snapping quality directly determines editing throughput; teams replace tools that snap unreliably.
- Testing and validation: Digitize near known coordinates with each snap mode and assert resulting vertex coordinates equal the target within tolerance; verify tolerance changes alter behavior.

### A-009 - Vertex and coordinate-precise geometry editing

- Description: Move, add and delete vertices, reshape segments, and enter exact coordinates, distances and angles through a numeric constraints panel. QGIS documents the Advanced Digitizing panel and ArcGIS Pro documents vertex editing with absolute and relative coordinate entry. This closes the gap between freehand sketching and survey-grade coordinate input.
- User problem: Editing against surveyed coordinates through mouse dragging alone introduces errors that violate cadastral and engineering tolerances.
- Target user: GIS technician maintaining parcel or asset geometry; survey technician loading measured points
- Dependencies: A-008; GEOS
- Required components: vertex editor; numeric constraint engine; geometry verifier
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Cadastral and utility editors pay for numeric geometry entry because it is required to honor legal and engineering tolerances.
- Testing and validation: Enter exact vertex coordinates and distances on a test line and assert output geometry matches analytic values; verify segment reshape preserves snapped coincidences.

### A-010 - Topology-aware editing

- Description: Shared-boundary editing where moving a vertex propagates to every feature sharing that edge, following map topology editing documented in ArcGIS Pro and GRASS vector topology. GEO-OS extends this with continuous rule evaluation during digitizing, so gaps and overlaps are flagged the moment they are created rather than after a separate validation pass. Shared geometry updates stay consistent across the layer set.
- User problem: Editing one parcel boundary silently desynchronizes neighbors, and the resulting gaps and overlaps are found late in batch checks.
- Target user: Cadastral editor maintaining parcel fabric; utility editor keeping connected networks
- Dependencies: A-007; GEOS
- Required components: shared geometry graph; live rule evaluator; violation highlighter
- Provenance: hybrid
- Complexity: high
- Priority: P1
- Commercial potential: Parcel and network custodians pay for topology-safe editing because post-hoc cleanup of shared-boundary errors is a persistent cost.
- Testing and validation: Move a shared vertex in a fixture parcel set and assert all neighbors updated; create an overlap during editing and verify the violation flag appears without running a batch validation.

### A-011 - Multipart feature handling

- Description: Explode multipart features to single parts, merge selected features into one multipart feature, and edit or delete individual parts. ArcGIS Pro and QGIS document these operations. Correct multipart handling prevents double-counting in area statistics and summaries.
- User problem: Multipart features inflate counts and areas in reports when analysts do not realize one record spans several polygons.
- Target user: GIS analyst producing area statistics; data custodian cleaning imported data
- Dependencies: GEOS
- Required components: part manipulation service; multipart integrity checks
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Needed by anyone producing authoritative statistics from parcel or habitat layers; small but expected capability in the core editing bundle.
- Testing and validation: Explode a known multipart polygon and verify part count and total area conservation; merge parts back and compare geometry to the original.

### A-012 - Tracing and auto-complete digitizing

- Description: Trace along existing shared boundaries and auto-complete new polygons against adjacent features so shared edges match exactly. QGIS documents auto-trace and ArcGIS Pro documents autocomplete polygon construction. This removes the most common source of sliver errors in manual digitizing.
- User problem: Redrawing boundaries that already exist beside other features produces tiny mismatches that accumulate into unusable polygon fabrics.
- Target user: GIS technician digitizing subdivisions or land cover patches
- Dependencies: A-007; A-008
- Required components: trace path finder; auto-complete geometry solver
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Speeds up high-volume digitizing contracts; survey and mapping contractors price jobs by digitized feature, so throughput tools have direct value.
- Testing and validation: Trace a fixture boundary and assert the resulting segment coincides with the source; auto-complete a polygon against a neighbor and assert zero-area gap.

### A-013 - Export schema mapping

- Description: Rename, reorder, derive and coerce fields, and select target geometry type when exporting, so downstream systems receive their expected schema. FME documents visual schema mapping in Workbench and GDAL supports field selection and layer creation options on export. Mapping definitions are saved and reusable across deliveries.
- User problem: Each recipient system demands its own field names and types, and ad hoc conversions break on every delivery cycle.
- Target user: Data supplier feeding government portals; GIS analyst producing standard exchange formats
- Dependencies: A-006; GDAL
- Required components: schema mapper; reusable mapping definitions; type coercion library
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Data providers pay for reusable schema mappings because delivery specifications recur and manual remapping is a recurring cost.
- Testing and validation: Export a fixture with a saved mapping and assert target field names, order and types; verify a type coercion that loses precision raises a documented warning.

### A-014 - Raster display and rendering configuration

- Description: Render GeoTIFF, COG, IMG, NetCDF and related formats with grayscale or percentage stretch, palettes, multi-band combinations, nodata masking and transparency. QGIS and ArcGIS Pro document raster symbology and GDAL documents the driver coverage. Display choices here underpin every visual interpretation task.
- User problem: Imagery and model rasters look wrong or hide information unless stretch, palette and nodata handling are set deliberately, and users cannot tell whether what they see is meaningful.
- Target user: GIS analyst interpreting imagery and analysis rasters
- Dependencies: GDAL
- Required components: raster rendering pipeline; stretch and palette engine; nodata handler
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Baseline capability for any raster-using buyer; correct default rendering reduces misinterpretation complaints in environmental and planning work.
- Testing and validation: Load fixture rasters with known statistics and assert stretch output values at sample pixels; verify nodata pixels are excluded from rendering and statistics.

### A-015 - Pyramids and overview generation

- Description: Build multi-resolution overviews internally or as sidecar files with selectable resampling so large rasters draw quickly at small scales, following gdaladdo and raster pyramids documented for ArcGIS Pro. Overview state is tracked so stale pyramids are flagged when source data changes. The builder runs as a background job for large mosaics.
- User problem: Large imagery becomes unusable in desktop sessions without overviews, and stale pyramids mislead users after source updates.
- Target user: GIS analyst serving and viewing large imagery; data manager maintaining raster stores
- Dependencies: GDAL
- Required components: overview builder; resampling kernels; staleness tracker
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Anyone serving imagery pays for fast display; overview automation protects the perceived performance of the whole platform.
- Testing and validation: Build overviews on a large fixture raster and measure draw time improvement; modify the source and verify the staleness flag appears.

### A-016 - Resampling and cell-grid control

- Description: Choose nearest-neighbour, bilinear, cubic, average or majority resampling for reprojection, grid alignment and analysis, matching the resampling controls documented for gdalwarp and ArcGIS Pro geoprocessing environments. Explicit control prevents silent value distortion in analytical rasters. The choice is recorded in outputs for reproducibility.
- User problem: Default resampling silently changes cell values, and analysts discover biased results only when cross-checking against field data.
- Target user: Environmental analyst combining rasters on different grids; raster data manager
- Dependencies: GDAL
- Required components: resampling kernel library; grid alignment service
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Required by analysis-heavy users who must defend methodology; explicit resampling control is expected in scientific procurement.
- Testing and validation: Resample a synthetic raster with each kernel and assert output cell values match analytic expectations for that kernel.

### A-017 - Raster reclassification

- Description: Remap continuous values to classes through tables, ranges or expressions, producing categorical rasters for suitability, zoning and risk work. ArcGIS Pro Reclassify and GRASS r.reclass document this capability. Reclass maps are saved, versioned and reusable across projects so classification schemes stay consistent over time.
- User problem: Analysts retype the same classification tables per project, and inconsistent classes across runs make maps incomparable.
- Target user: Environmental and planning analyst producing suitability and risk maps
- Dependencies: A-014; GDAL
- Required components: reclass table engine; saved reclass maps
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Core for suitability and risk workflows in consulting and government; reusable reclass maps are what turn a one-off tool into a standard method.
- Testing and validation: Apply a known remap table to a fixture raster and assert output class values at sample cells; verify unclassified ranges behave per the nodata policy.

### A-018 - Local and cell statistics across raster stacks

- Description: Compute per-cell minimum, maximum, mean, sum, range and count across a set of aligned rasters, the capability documented by ArcGIS Cell Statistics and GRASS r.series. Misaligned grids are handled with an explicit resampling policy rather than silent snapping. Outputs record which inputs and policy produced them.
- User problem: Combining scenario, season or sensor rasters cell by cell is required for change and risk work, and silent grid misalignment corrupts the result.
- Target user: Environmental analyst; hazard modeler; agricultural analyst
- Dependencies: GDAL; A-016
- Required components: stack alignment checker; local statistics engine
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Used by consulting and research teams for multi-scenario analysis; part of the analytical credibility that justifies platform purchases.
- Testing and validation: Run each statistic over aligned fixture rasters and verify per-cell results against reference values; feed misaligned grids and verify the policy prompt appears.

### A-019 - Virtual mosaics and raster collections

- Description: Compose many rasters into one logical mosaic without copying pixels, the pattern documented by GDAL VRT and ArcGIS mosaic datasets. GEO-OS extends this by mixing local files and remote services in one mosaic with per-source health status and automatic substitution when a source is unreachable. The mosaic behaves as one layer for styling, statistics and export.
- User problem: Tile inventories span local archives and services, and stitching them by hand duplicates data or breaks whenever one source moves.
- Target user: Imagery librarian; GIS analyst working across tiled coverage
- Dependencies: GDAL
- Required components: mosaic composer; per-source health monitor; fallback substitution logic
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Imagery-intensive organizations (mapping agencies, aerial survey firms) pay for seamless access to mixed archives without duplicating storage.
- Testing and validation: Build a mosaic from local and remote sources, verify seamless draw across source boundaries, then block one source and confirm the mosaic still renders with a health warning.

### A-020 - Attribute table browser

- Description: Sortable, searchable attribute grid with field summary statistics, multi-row selection synchronized with the map, column show/hide and conditional formatting. QGIS attribute tables and ArcGIS Pro table views document this core surface. Large tables are served incrementally rather than fully loaded.
- User problem: Inspecting and correcting records is half of daily GIS work, and tables that choke on large datasets or desynchronize from the map waste hours.
- Target user: GIS analyst at a municipal government; asset data custodian
- Dependencies: GDAL; PostGIS
- Required components: virtualized table grid; selection sync bridge; field summary engine
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Universal need; responsive large-table handling is a common benchmark buyers test during evaluation.
- Testing and validation: Open a large fixture table, verify scrolling and sorting stay responsive and selection sync matches map selection counts; test filters against known subsets.

### A-021 - Field calculator and calculated fields

- Description: Create or update fields through an expression engine spanning attributes, geometry functions and conditionals, with result preview and stored virtual fields that compute on the fly without altering the source. QGIS documents virtual fields and the field calculator; ArcGIS Pro documents Calculate Field. Expressions are validated before execution with row-level error reporting.
- User problem: Bulk attribute correction and derivation is constant work, and unvalidated bulk updates destroy data faster than any other routine task.
- Target user: GIS analyst maintaining authoritative layers
- Dependencies: A-020
- Required components: expression engine; virtual field store; preview sampler
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Daily-driver capability; preview and validation features are what convince custodians to trust a platform with authoritative data.
- Testing and validation: Apply expressions with known outputs to fixture data and assert results; introduce a type error and verify the validator reports it before any write.

### A-022 - Attribute joins with key diagnostics

- Description: Join external tables to layers by key with live or materialized results and explicit cardinality handling, following Add Join documented in ArcGIS Pro and joins documented in QGIS. GEO-OS adds pre-join diagnostics that report key type mismatches, duplicate keys and unmatched record rates before the join is applied, catching silent row multiplication. Join definitions persist in the project.
- User problem: Joins on dirty keys multiply or drop rows silently, and the damage is often noticed only in downstream statistics.
- Target user: GIS analyst joining census, asset or finance tables to geometry
- Dependencies: A-020
- Required components: join engine; key diagnostics analyzer; live join provider
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: Analysts who join external records weekly pay for diagnostics because bad joins directly corrupt published statistics.
- Testing and validation: Join tables with known duplicate and unmatched keys and assert the diagnostic report matches expectations; verify a one-to-many join produces the declared row counts.

### A-023 - Relates and one-to-many browsing

- Description: Define one-to-many relationships and navigate related records from a selected feature without denormalizing the data, following ArcGIS Pro relates and QGIS relations. Related record views support editing when the source allows it. Relationship definitions are shared with the layer schema.
- User problem: One-to-many data such as inspections per asset or owners per parcel cannot be flattened without losing structure or duplicating geometry.
- Target user: Asset manager tracking inspections; parcel analyst handling ownership history
- Dependencies: A-020
- Required components: relationship registry; related record viewer
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Valuable wherever structured records attach to features; strengthens the case for the platform over flat-file tools.
- Testing and validation: Define a one-to-many relationship on fixture data, select a parent and verify the related record list matches known children; edit a child where writable and confirm persistence.

### A-024 - Domains, constraints and custom forms

- Description: Coded-value and range domains, conditional form sections, defaults and validation messages govern attribute entry, following ArcGIS Pro domains and subtypes and QGIS edit widgets and attribute forms. Forms are defined per layer and shared with the project so data entry is uniform across editors. Violations are blocked or flagged at entry time.
- User problem: Free-text entry produces inconsistent categories that break filtering, symbology and reporting downstream.
- Target user: Data entry teams in utilities and public works; crowdsourced mapping coordinators
- Dependencies: A-021
- Required components: domain registry; form designer; input validation engine
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Organizations with many editors and data standards pay for domains because they prevent the data quality debt that later costs remediation projects.
- Testing and validation: Enter values violating a coded domain and verify rejection with the configured message; verify conditional sections appear only when trigger fields match.

### A-025 - Definition query builder with saved filters

- Description: Persistent per-layer filters built in a validated expression editor, with a reusable library of saved queries, following ArcGIS Pro definition queries and MapInfo Pro saved queries. Filters travel with layers in projects and can be toggled without data modification. Filter state is visible on the layer at all times so users never mistake a filtered view for the full dataset.
- User problem: Analysts repeatedly rebuild the same subsets by hand and forget that a filter is active, publishing incomplete maps.
- Target user: GIS analyst preparing themed views; reviewer checking published layers
- Dependencies: A-020
- Required components: expression editor; saved query library; filter applier
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Everyday capability across all buyer segments; visible filter state reduces the embarrassing error of publishing partial data.
- Testing and validation: Apply a known filter and assert visible feature counts; save, reopen the project and verify the filter and its saved copy persist and re-apply identically.

### A-026 - Spatial predicate queries

- Description: Filter or select features by intersects, contains, within, crosses, touches and distance predicates against other layers or interactively drawn geometries, with PostGIS ST_ predicate semantics and QGIS geometry functions documenting the approach. Distance predicates honor CRS-appropriate geodesic or planar measurement. Predicate results are reusable as layers, selections or exports.
- User problem: Finding everything inside, near or crossing something else is the fundamental spatial question, and inconsistent predicate semantics produce wrong answers silently.
- Target user: GIS analyst; planner screening sites; emergency analyst
- Dependencies: GEOS; A-066
- Required components: predicate evaluator; geodesic distance service; drawn-geometry input
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Core spatial reasoning capability demanded by every professional buyer; correctness here anchors trust in the whole stack.
- Testing and validation: Run each predicate against fixture layers with known expected sets and assert exact matches; verify a distance query returns consistent results in planar and geodesic modes on a projected test area.

### A-027 - Combined attribute and location query builder

- Description: Compose single queries mixing attribute comparisons and spatial predicates with grouping, precedence and negation, as documented in the QGIS expression engine and PostGIS SQL. The builder previews match counts before execution and explains the evaluated structure. Queries are saved and shareable like other project objects.
- User problem: Real screening questions mix attributes and location (vacant parcels over two hectares inside the flood zone), and stitching separate filters by hand invites mistakes.
- Target user: Planner; site analyst; regulator running criteria checks
- Dependencies: A-025; A-026
- Required components: composite query planner; match count preview
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Directly serves land screening and compliance checks that consulting firms and agencies bill for; saves analyst hours per study.
- Testing and validation: Execute composite queries with hand-computed expected results on fixture data; verify precedence and negation behave per the documented grammar.

### A-028 - Federated cross-source query

- Description: One declarative query is planned and executed across heterogeneous sources such as files, GeoPackage, PostGIS, WFS and ArcGIS REST, with predicate pushdown wherever a source supports it and unified results usable as a single layer for styling and selection. Current products require per-source queries and manual reconciliation; no product documents unified query planning across this source mix.
- User problem: Answers that require combining a file, a database and a live service today mean multiple exports and a fragile manual merge.
- Target user: Enterprise GIS analyst working across legacy and modern stores; integration engineer
- Dependencies: A-026; GDAL; PostGIS
- Required components: query planner with source adapters; predicate pushdown layer; unified schema mapper
- Provenance: proposed
- Complexity: very-high
- Priority: P3
- Commercial potential: Large organizations with mixed data estates would pay to eliminate the export-merge cycle; the savings grow with the number of disconnected sources.
- Testing and validation: Run a join-style federated query across a file, a PostGIS table and a WFS endpoint and verify results equal the union of per-source reference queries; measure that pushdown reduces transferred records.

### A-029 - Layer tree with ordering, grouping and visibility

- Description: Draw order, nested groups, per-layer and group visibility with master toggles, all synchronized with the map canvas, following the QGIS layers panel and ArcGIS Pro contents pane. Group state persists in the project and supports drag reorganization. Visibility changes are undoable.
- User problem: Compositional control of dozens of layers is the base of every map product, and panels that fight the user slow every task.
- Target user: Every GIS professional; cartographic reviewer checking draw order
- Dependencies: A-001
- Required components: layer tree model; render order manager; group visibility propagator
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Baseline usability capability; sluggish or buggy layer management is a leading evaluation complaint.
- Testing and validation: Reorder and group layers, verify draw order changes rendering accordingly, save and reload and assert identical structure and state.

### A-030 - Scale-dependent visibility and rendering rules

- Description: Per-layer and per-class minimum and maximum display scales keep dense data legible as users zoom, following scale ranges documented in ArcGIS Pro and QGIS scale-dependent visibility. Scale rules apply to layers, labels and rule-based styles. Effective ranges are visible in the layer panel so behavior is predictable.
- User problem: National datasets rendered at street level drown the map, and users cannot tell whether features are missing or merely hidden.
- Target user: GIS analyst serving multi-scale maps; web map publisher
- Dependencies: A-029
- Required components: scale range manager; render rule evaluator
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Required for usable multi-scale products in every sector; visible scale rules reduce support questions about missing data.
- Testing and validation: Zoom through defined scale ranges and assert layer and class visibility matches configured thresholds; verify label rules respect the same ranges.

### A-031 - Style assignment and stored style switching

- Description: Attach named styles to layers, switch between stored styles without redefinition, and import or export style files, following QGIS .qml styles and ArcGIS Pro .lyrx files. Style libraries are shared across projects and searchable. Switching styles never alters the underlying data.
- User problem: Teams redesign symbology for every map instead of reusing governed styles, so related maps look inconsistent.
- Target user: Cartographic lead enforcing house styles; analyst reusing thematic styles
- Dependencies: A-029
- Required components: style repository; style applier; style import/export handlers
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Organizations with brand and mapping standards pay for style libraries to keep outputs consistent across authors.
- Testing and validation: Save two styles on a fixture layer, switch and verify rendering changes; export and re-import a style and assert identical rendering parameters.

### A-032 - Data source browser, loading and repair

- Description: A catalog tree over files, folders, databases and services with drag-drop loading, format auto-detection and metadata preview, following QGIS Browser and ArcGIS Pro Catalog. Broken data sources are detected on project open and relinked through a guided repair flow, as documented in QGIS unavailable-layer handling. The browser is the single front door for all data access.
- User problem: Data access is scattered across dialogs and moving a folder breaks projects, with repair today a manual hunt for paths.
- Target user: GIS analyst connecting to agency stores; administrator fixing broken projects
- Dependencies: GDAL; PostGIS
- Required components: catalog tree service; format detector; source repair wizard
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Data access quality shapes first impressions; guided repair cuts the support cost of moved or renamed sources.
- Testing and validation: Move a fixture file, reopen the project, verify the broken source is reported and repair succeeds after relinking; verify format auto-detection on mixed-folder drops.

### A-033 - Task-based layer view presets

- Description: Named presets switch an entire map's visibility, filters, styles and basemap in one action for tasks such as editing review, map production or field checking. QGIS documents map themes that switch layer visibility sets; extending presets to cover filters, styles and basemaps as governed, shareable task bundles is the new combination. Presets are listed with descriptions so newcomers pick the right context.
- User problem: Before every task users manually flip a dozen layer states, and missed toggles lead to editing against wrong layers or printing wrong basemaps.
- Target user: Production teams alternating between editing and cartography; field crews with predefined contexts
- Dependencies: A-029; A-031; A-025
- Required components: preset store; state snapshot engine; preset switcher
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Operations-heavy teams pay for workflow presets because they reduce context-switch errors during repetitive production cycles.
- Testing and validation: Capture a preset, change several layer states, switch back and verify every captured state is restored exactly; share the preset into another project and repeat.

### A-034 - Spatial index creation and management

- Description: Create, verify and drop spatial indexes on datasets, with automatic detection of missing indexes at load, following PostGIS GiST indexing, QGIS spatial index tooling and GDAL index support. Index state is surfaced per layer so slow queries are diagnosable. Indexing policy can be set per data type and size.
- User problem: Large datasets become unusable for interactive queries when indexes are missing, and users blame the software rather than the data.
- Target user: Database administrator; GIS analyst with large parcel or asset layers
- Dependencies: PostGIS; GDAL
- Required components: index builder; index state inspector; auto-index policy
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Performance capability that determines interactive usability at scale; a strong differentiator in benchmarks against legacy stacks.
- Testing and validation: Benchmark spatial predicate queries with and without an index on a large fixture dataset and assert the documented speedup; verify auto-index triggers on unindexed loads.

### A-035 - Layer statistics and summaries

- Description: On-demand feature counts, extents, per-field minima, maxima, means, distinct values and null rates, computable over full layers or filtered subsets, following ogrinfo reports and the QGIS statistics panel. Statistics respect active definition queries and selections. Results are exportable for documentation and QA records.
- User problem: Quick data profiling is needed before every analysis and publication, and ad hoc counting in external tools is slow and error-prone.
- Target user: GIS analyst profiling datasets; QA reviewer validating deliverables
- Dependencies: A-020; GDAL
- Required components: statistics engine; filtered subset evaluator
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Profile-driven QA is standard in data-focused organizations; fast statistics reduce time spent in side tools.
- Testing and validation: Compute statistics on fixture data with known values and assert exact results; apply a definition query and verify statistics recompute over the filtered subset only.

### A-036 - Adaptive draw-time quality

- Description: The renderer continuously measures frame cost per layer and temporarily degrades only layers that exceed their budget, using geometry simplification, label thinning and deferred raster decode, restoring full quality when interaction stops. QGIS documents manual geometry simplification settings, but automatic budget-driven per-layer degradation is not documented in any product. Degradation state is indicated so users know when they see a reduced view.
- User problem: Maps with one heavy layer stutter for every interaction, and current fixes require each user to hand-tune simplification settings.
- Target user: Analysts working with dense national datasets; field users on modest hardware
- Dependencies: A-030; A-014
- Required components: render cost profiler; per-layer budget manager; quality policy engine
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Perceived performance drives adoption; keeping heavy data usable without manual tuning widens the audience beyond power users.
- Testing and validation: Pan a map mixing heavy and light layers and verify only budget-exceeding layers degrade during interaction and restore fully when idle; assert no permanent visual change.

### A-037 - Project performance advisor

- Description: Scans the active project and reports ranked, concrete fixes: missing spatial indexes or pyramids, oversized draw extents, repeated coordinate transformations, slow services and definition queries that defeat index use, each linked to the exact object with a one-click action. Existing products expose some diagnostics separately; no product documents a consolidated project-wide performance advisor. Findings are re-checked automatically after fixes.
- User problem: Slow projects are diagnosed by folklore and forum posts, wasting expert time that could be billed to actual work.
- Target user: GIS lead responsible for team productivity; support engineer triaging performance tickets
- Dependencies: A-034; A-015; A-051
- Required components: project scanner; advice rule pack; one-click remediation actions
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Organizations pay for reduced support burden and faster analysts; the advisor turns performance troubleshooting from expert time into a click.
- Testing and validation: Construct a project with seeded defects (missing index, missing pyramids, mixed CRS) and verify each is detected, ranked and remediable; verify a clean project produces no findings.

### A-038 - Buffer and proximity zones

- Description: Generate fixed-distance or field-driven buffers with cap, join and side options and optional dissolve by attribute, following ArcGIS Pro Pairwise Buffer, QGIS buffer tools and GRASS v.buffer. Geodesic buffering is available for large-extent data in geographic CRS. Outputs record the distance parameters used.
- User problem: Proximity zones such as setbacks, service radii and impact areas are requested in nearly every planning and engineering job, and planar buffers on wrong projections produce wrong zones.
- Target user: Planner computing setbacks; utility analyst sizing service areas
- Dependencies: GEOS; PROJ
- Required components: buffer kernel; dissolve combiner; geodesic buffer option
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Highest-frequency single analysis in GIS; correct geodesic handling is a credibility issue for large-extent users.
- Testing and validation: Buffer fixture points by known distances and assert area and perimeter analytically; verify dissolve output counts against expected groups.

### A-039 - Clip and extract by mask

- Description: Keep input features or raster cells inside clip polygons or an extent, discarding the rest, following ArcGIS Pro Clip, QGIS clip tools and gdalwarp cutline masking. Attributes of the clip layer can optionally attach to outputs. Very large rasters are clipped via COG-aware window reads to avoid full file scans.
- User problem: Study areas demand trimmed data for analysis and delivery, and brute-force clipping of big rasters wastes hours.
- Target user: Analyst preparing study-area data; data supplier delivering clipped extents
- Dependencies: GEOS; GDAL
- Required components: vector clip kernel; raster cutline masker
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Routine preparation step across all sectors; COG-aware speed is a visible performance win on modern imagery workflows.
- Testing and validation: Clip fixture data with a known mask and verify geometry counts, areas and attribute transfer; compare raster clip cell counts against reference.

### A-040 - Intersect overlay

- Description: Retain only overlapping geometry from two or more inputs, carrying attributes from every input into the output, following ArcGIS Pro Intersect, GRASS overlay operators and PostGIS ST_Intersection. Multi-input runs report attribute name collisions with resolution options. Overlay topology is preserved so outputs remain valid polygons.
- User problem: Finding where multiple criteria overlap with combined attributes is the backbone of suitability and impact analysis, and broken overlay outputs ripple through every downstream step.
- Target user: Suitability analyst; impact assessor; land screening teams
- Dependencies: GEOS
- Required components: overlay kernel; attribute collision resolver
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Core analytical capability; robustness on messy real-world data is what professional buyers test.
- Testing and validation: Intersect fixture polygons with known overlap geometry and assert output parts and merged attributes; run three inputs and verify collision handling.

### A-041 - Union overlay

- Description: Preserve all input geometry including non-overlapping portions, with combined attributes, following ArcGIS Pro Union, QGIS union and PostGIS ST_Union. Union is the baseline for coverage building and change comparison. Inputs with differing CRS are rejected with guidance rather than silently transformed.
- User problem: Building complete coverages and before-and-after comparisons requires unions that keep every piece and attribute honest.
- Target user: Land cover analyst; zoning administrator building combined districts
- Dependencies: GEOS
- Required components: union kernel; attribute combiner
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Core overlay operation expected in every professional toolkit.
- Testing and validation: Union two fixture coverages and assert total area conservation and correct attribute propagation per region; verify no gaps remain against analytic expectations.

### A-042 - Difference and erase

- Description: Subtract overlay geometry from the input, keeping input attributes, following ArcGIS Pro Erase and Difference and QGIS difference tools. This underpins exclusion analysis such as removing constrained areas from development envelopes. Empty results and full-overlap cases are reported explicitly.
- User problem: Exclusion analysis (what remains after removing buffers, flood zones, protected areas) is constant, and silent edge cases corrupt residual area figures.
- Target user: Planner computing developable areas; environmental assessor computing net impact
- Dependencies: GEOS
- Required components: difference kernel
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Standard exclusion analysis in planning and environmental consulting workflows.
- Testing and validation: Difference fixture polygons and assert output area equals input minus overlap within tolerance; verify attributes come solely from the input.

### A-043 - Dissolve and aggregation

- Description: Merge features sharing attribute keys into multipart results with optional summary statistics over the dissolved members, following ArcGIS Pro Dissolve, GRASS v.dissolve and PostGIS grouped ST_Union. Multi-field keys and null-key handling are explicit. Dissolve outputs record the key definition for traceability.
- User problem: Report boundaries and generalized themes require merging thousands of features, and mishandled null keys or multipart results distort statistics.
- Target user: Analyst producing district summaries; cartographer building generalized themes
- Dependencies: GEOS
- Required components: dissolve kernel; summary statistics engine
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Feeds every per-zone report; correctness on real-world keys is the difference between a usable and a broken statistics chain.
- Testing and validation: Dissolve fixture parcels by key and verify output counts, multipart structure and aggregate columns; test null and multi-field keys.

### A-044 - Merge and append

- Description: Combine datasets into one output with schema harmonization and field mapping, following ArcGIS Pro Merge and Append and ogr2ogr concatenation. Schema drift between inputs is reported rather than silently coerced. Append targets can be files or database tables with transaction safety.
- User problem: Regional datasets arrive as many deliveries with drifting schemas, and merging them by hand introduces type changes that corrupt databases.
- Target user: Data custodian consolidating regional deliveries; GIS technician updating master layers
- Dependencies: GDAL; A-013
- Required components: append engine; schema harmonizer
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Routine consolidation work in every multi-jurisdiction program; transaction-safe appends protect authoritative stores.
- Testing and validation: Merge inputs with differing schemas using an explicit field map and verify the output schema and row counts; feed conflicting geometry types and verify the report.

### A-045 - Generalization

- Description: Simplify and smooth line and polygon geometry with tolerance controls and options to preserve topology and minimum area, following ArcGIS Pro Simplify Polygon and Smooth tools and GRASS v.generalize. Results report geometry reduction and area change so cartographic intent stays measurable. Shared boundaries remain coincident when topology preservation is enabled.
- User problem: Detailed source data is unreadable and oversized at small scales, and naive simplification tears apart adjacent polygons.
- Target user: Cartographic producer preparing small-scale maps; data publisher reducing dataset size
- Dependencies: GEOS
- Required components: simplification kernels; topology preservation checks; reduction reporter
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Map producers and publishers pay for generalization that preserves topology because manual repair after simplification is expensive.
- Testing and validation: Generalize fixture lines at several tolerances and assert vertex reduction and area change within documented bounds; verify shared boundaries remain coincident when topology preservation is on.

### A-046 - Geoprocessing environments with consistency guard

- Description: Shared environment settings such as output extent, snap raster, cell size and output CRS are inherited by tools, following ArcGIS Pro geoprocessing environments and the GRASS region. GEO-OS adds a consistency guard that warns when a tool output would violate the assumptions of downstream tools in the same chain, for example a cell size mismatch feeding a stack analysis. Environments are visible during every run.
- User problem: Hidden environment mismatches produce subtly wrong analytical outputs that are discovered late and are expensive to redo.
- Target user: Analysts running multi-step analyses; reviewers auditing methodology
- Dependencies: A-039; A-016
- Required components: environment store; inheritance engine; consistency checker
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: Analysis-heavy organizations pay for guardrails because environment mistakes produce deliverables that fail review.
- Testing and validation: Set environment extent and CRS, run a chain and verify outputs inherit them; introduce a conflicting cell size and verify the guard warning fires.

### A-047 - CRS assignment and transformation selection

- Description: Assign or correct a dataset CRS from the EPSG registry and choose datum transformation steps with accuracy notes, following the transformation pickers documented in ArcGIS Pro and the PROJ transformation machinery. The chosen pipeline is stored with the dataset so later steps reuse it. Ambiguous or missing CRS assignments are flagged instead of assumed.
- User problem: Wrong or missing CRS assignments are the most common silent error in geospatial work, shifting data by hundreds of metres.
- Target user: GIS analyst ingesting third-party data; data custodian certifying datasets
- Dependencies: PROJ
- Required components: EPSG registry client; transformation selector; pipeline store
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: CRS correctness is a top procurement concern for engineering and government buyers; explicit pipeline storage supports audit requirements.
- Testing and validation: Assign known CRS values and verify identification; select a transformation between two datums on fixture data and verify identical coordinates result on reapplication.

### A-048 - On-the-fly reprojection

- Description: Layers stored in differing CRS render correctly in the project CRS without data duplication, the default behavior documented in QGIS and ArcGIS Pro. Transformation choice and any accuracy caveats are surfaced per layer. Mixed-datum projects show which transformation is in effect so results are explainable.
- User problem: Teams waste time duplicating datasets into a common projection, or worse, overlay layers that silently do not align.
- Target user: Every GIS professional working with multi-source data
- Dependencies: PROJ; A-047
- Required components: live reprojection pipeline; transformation cache
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Universal expectation in modern GIS; transparent transformation choice is what distinguishes trustworthy overlays from lucky ones.
- Testing and validation: Load fixtures in three CRS into one project and verify overlay alignment at control points within documented tolerance; toggle project CRS and re-verify.

### A-049 - Dataset reprojection and batch warp

- Description: Permanently reproject vectors and rasters with selected datum transformations and resampling, singly or in batches, following gdalwarp and the ArcGIS Pro Project tool. Batch runs report per-dataset success, failures and applied pipelines for audit. Outputs carry metadata linking to the pipeline used.
- User problem: Delivery specifications force reprojecting entire archives, and doing it one file at a time with manual notes does not scale or audit.
- Target user: Data engineer preparing delivery archives; imagery librarian
- Dependencies: PROJ; GDAL
- Required components: warp engine; batch runner; pipeline audit log
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Bulk reprojection with audit trails is paid for by agencies and contractors that must certify delivered products.
- Testing and validation: Reproject fixture datasets to a target CRS and verify coordinates against control points; run a batch with one invalid dataset and verify per-item reporting.

### A-050 - Custom CRS editor

- Description: Define user coordinate systems through WKT or PROJ parameter strings with validation and conflict checks against registry definitions, following the custom CRS editors documented in QGIS and PROJ. Custom definitions are named, shared and versioned to prevent drift between teams. Definitions carry usage notes so future users know their intended scope.
- User problem: Local engineering and mining grids exist outside official registries, and undocumented per-team definitions cause incompatibilities discovered only on data exchange.
- Target user: Mine surveyor; local engineer; GIS administrator sharing firm-wide grids
- Dependencies: PROJ
- Required components: CRS definition editor; definition validator; shared custom registry
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Firms tied to local grids (mining, engineering) pay for reliable custom CRS sharing because exchange failures are costly.
- Testing and validation: Enter a valid custom WKT and verify it round-trips through transformation of fixture coordinates; enter a malformed definition and verify rejection with cause.

### A-051 - Distortion-aware CRS recommendation

- Description: Given a project's data extent and task emphasis (area, distance or angle), the system ranks candidate projections by computed distortion for that exact region and previews residual distortion as an interactive overlay. PROJ and ArcGIS documentation cover transformation mechanics and projection search by name, but no product documents distortion-ranked recommendation with visual residual previews. The chosen projection is justified in the project record.
- User problem: Choosing a working projection is folklore-dependent; teams inherit projections that quietly distort areas or distances relevant to the task.
- Target user: Analyst starting a regional study; cartographer choosing projection for measured maps
- Dependencies: PROJ; A-047
- Required components: projection candidate enumerator; distortion metric engine; residual distortion overlay renderer
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Engineering and research buyers pay for defensible methodology; recorded distortion justifications simplify review and audit.
- Testing and validation: For known test extents verify ranked candidates match analytic distortion ordering; render the residual overlay and verify plotted distortion values at sample points.

### A-052 - Spatial join with attribute transfer

- Description: Transfer attributes between layers by spatial relationship with match policies such as first match, all matches or largest overlap, following ArcGIS Pro Spatial Join and QGIS Join attributes by location. Cardinality outcomes are explicit so one-to-many transfers do not silently duplicate features. The join predicate and policies are recorded in the output metadata.
- User problem: Attaching zone attributes to points or vice versa is a daily operation, and silent one-to-many duplication corrupts counts that reports rely on.
- Target user: Analyst enriching points with district attributes; asset manager tagging assets to zones
- Dependencies: GEOS
- Required components: spatial join engine; match policy resolver
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Core enrichment capability used across government, utilities and retail analytics; predictable cardinality is what buyers trust for reporting.
- Testing and validation: Run known point-in-polygon transfers and assert attribute values and counts per policy; verify one-to-many handling matches declared cardinality.

### A-053 - Nearest neighbor joins

- Description: Attach nearest features with distance and bearing fields, or k-nearest lists per feature, following PostGIS indexed nearest-neighbor operators and ArcGIS Pro Near and Generate Near Table. Distances honor planar or geodesic measurement by CRS. Results are deterministic with documented tie-breaking.
- User problem: Assigning each feature its nearest facility or measuring closest hazards is constant work, and unindexed implementations time out on real datasets.
- Target user: Network planner assigning assets to depots; analyst measuring proximity to hazards
- Dependencies: PostGIS; GEOS
- Required components: knn engine; geodesic distance service
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Directly supports service-area and proximity studies that firms bill for; indexed performance keeps large inventories interactive.
- Testing and validation: Verify nearest results against brute-force reference on fixture data; confirm k-nearest ordering and distance units match configuration.

### A-054 - Aggregate joins and summaries by area

- Description: Summarize features inside each polygon with count, sum, mean, min, max and weighted statistics, including unmatched handling, following QGIS join-by-location summaries and ArcGIS Spatial Join merge rules. This powers per-zone reporting such as population or asset totals per district. Weighted statistics state the weight field explicitly in outputs.
- User problem: Per-district totals are the most requested statistic in government work, and hand-built summaries drift from the underlying data with every update.
- Target user: Planning analyst producing district reports; demographer summarizing census units
- Dependencies: GEOS; A-052
- Required components: aggregate join engine; weighted statistics
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Feeds recurring official reporting; reproducible summaries reduce the correction cycles that erode confidence in published numbers.
- Testing and validation: Aggregate known fixture values by polygon and assert exact statistics; verify unmatched polygons receive the configured null or zero policy.

### A-055 - Geometry validity checking and repair

- Description: Detect invalid geometries with cause reporting and offer make-valid repairs, following PostGIS ST_IsValidReason and ST_MakeValid and the QGIS Check Validity tool. Repairs are previewed so users see what changes before writing back. Checks can run on load, on demand or before exports.
- User problem: Invalid geometries from CAD imports and careless edits break buffers, overlays and exports unpredictably, usually mid-project.
- Target user: Data custodian validating imports; analyst unblocking failed geoprocessing
- Dependencies: GEOS; PostGIS
- Required components: validity checker; make-valid repair engine; preview diff view
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Preventive validation saves expensive failed runs; buyers with mixed-source data treat validity checking as essential hygiene.
- Testing and validation: Validate a fixture set containing known invalid geometries and assert cause classification; apply repair and verify the repaired geometry passes re-validation.

### A-056 - Sliver and small-artifact detection

- Description: Flag polygons below shape-ratio or area thresholds typical of slivers and offer merge-into-neighbor or elimination, following small-area removal in GRASS v.clean and sliver handling in FME data-cleaning workflows. Thresholds are parameterized per dataset with preview of candidates. Elimination reports where each sliver's area went.
- User problem: Overlay operations and sloppy digitizing leave thousands of sliver polygons that distort area statistics and clutter maps.
- Target user: Cadastral editor; analyst cleaning overlay outputs
- Dependencies: GEOS; A-055
- Required components: shape metric calculator; candidate preview; merge-into-neighbor solver
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Cleaning overlay outputs is recurring paid work in parcel and environmental projects; automated sliver handling reduces that cost.
- Testing and validation: Seed a fixture with known sliver polygons and verify detection at set thresholds; merge and confirm neighbor areas absorb them with topology intact.

### A-057 - Gap and overlap detection

- Description: Find uncovered gaps and double-covered overlaps between polygon sets, quantify each, and emit them as reportable features, following gap and overlap topology rules documented for ArcGIS and FME data-cleaning transformers. Results feed direct edit workflows to close or trim. Detection works between selected layers or within a single layer set.
- User problem: Coverage datasets are expected to be gap-free, and manual inspection of large fabrics for gaps and overlaps is infeasible.
- Target user: Land cover and zoning custodians; QA reviewers of delivered coverages
- Dependencies: GEOS; PostGIS
- Required components: gap/overlap analyzer; quantification reporter; result feature emitter
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Coverage acceptance criteria in contracts make this a must-have for suppliers; quantified error reports speed client sign-off.
- Testing and validation: Run on a fixture mosaic with seeded gaps and overlaps and verify detected areas match seeded values; confirm emitted features carry area attributes.

### A-058 - Topology rule validation and error inspection

- Description: Validate configurable rule catalogs such as must not overlap, must not have gaps, must be covered by and must not intersect with, then inspect errors in a list with zoom-to and exception marking, following the topology engine documented in ArcGIS Pro. Rule sets are saved per dataset schema and run in batch. Exceptions carry justifications and reviewer identity.
- User problem: Authoritative datasets carry rule contracts (parcels must not overlap, buildings must be inside lots) that must be proven, not assumed.
- Target user: Data custodian certifying datasets; reviewer approving deliveries
- Dependencies: GEOS; A-057
- Required components: rule catalog; batch validator; error inspector
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Agencies with data standards pay for rule validation because acceptance of deliveries depends on documented compliance.
- Testing and validation: Validate a fixture with seeded violations per rule type and verify exact error counts and locations; mark an exception and confirm it is excluded on re-run.

### A-059 - Edit-triggered attribute rules

- Description: Constraint and calculation rules fire on insert, update or delete with informative rejections, following ArcGIS Pro attribute rules and PostGIS trigger patterns. Rules are defined per layer, versioned with the schema and evaluated before persistence. Bulk edits evaluate rules per feature with a consolidated error report.
- User problem: Business rules (inspection dates must follow installation dates) are enforced by memory and review today, long after bad rows have propagated.
- Target user: Utility and public works data managers; administrators of authoritative databases
- Dependencies: A-024; PostGIS
- Required components: rule trigger engine; rejection messaging; rule versioning
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Database-quality demands in utilities and government justify rule engines; they prevent corruption that later triggers remediation contracts.
- Testing and validation: Insert records violating constraints and verify rejection messages; verify calculation rules persist expected values across edits including bulk updates.

### A-060 - Learned validation rules from corrections

- Description: When editors manually fix geometry or attributes, before-and-after pairs are captured and generalized into candidate rules such as minimum lot size, naming patterns or forbidden overlaps with a layer, each offered for review with measured precision on historical edits. Approved candidates become ordinary validation rules. Existing products require explicit rule authoring; no product documents rule inference from editor corrections.
- User problem: Most data rules are never written down; they live in the heads of senior editors whose corrections are lost once applied.
- Target user: Data steward formalizing house rules; team lead onboarding new editors
- Dependencies: A-058; A-059
- Required components: correction capture hooks; pattern induction service; rule candidate review UI
- Provenance: proposed
- Complexity: very-high
- Priority: P3
- Commercial potential: Institutional knowledge capture has clear value for agencies and utilities with long-lived datasets and staff turnover; priced as a premium governance capability.
- Testing and validation: Replay a scripted correction history over fixture data and verify proposed candidate rules match the seeded patterns; verify precision estimates against held-out corrections.

### A-061 - Interactive selection tools

- Description: Select features by click, rectangle, polygon, lasso and radius with add, remove, toggle and intersect modifiers, following selection tools documented in ArcGIS Pro and QGIS. Selection state is visible in map, table and statistics simultaneously. Interactive selections feed directly into processing scope and exports.
- User problem: Pointing at what you mean is the fastest way to scope work, and weak selection ergonomics multiply clicks across thousands of daily operations.
- Target user: Every GIS professional; editors and reviewers alike
- Dependencies: A-029
- Required components: selection controller; selection renderer; selection-table sync
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Baseline usability capability; selection quality shapes perceived speed of the entire product.
- Testing and validation: Apply each selection mode over fixture layouts and assert selected sets; verify modifier behavior matches add, remove and intersect semantics.

### A-062 - Select by location

- Description: Select features by spatial predicate against another layer, a drawn geometry or the current selection, with optional buffering, following Select By Location documented in ArcGIS Pro and QGIS spatial selection expressions. Results integrate with the same selection set as interactive selection so operations compose.
- User problem: Scoping work by geography (all parcels touching this road) must be exact, and approximating with manual selection misses features.
- Target user: Analyst scoping edits and analyses by geography
- Dependencies: A-026
- Required components: location selector; buffer option
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Companion to the highest-frequency workflows; correctness and speed here are evaluated in every trial.
- Testing and validation: Select by each predicate against fixtures with known results and assert exact sets; verify buffer distance changes results predictably.

### A-063 - Select by attribute

- Description: Build selections from attribute expressions with the same validated editor used for filters, following Select By Attributes in ArcGIS Pro and select-by-expression in QGIS. Selections can be stepped through, summarized and inverted. The editor shares validation and history with the definition query builder so semantics never diverge.
- User problem: Analysts need ad hoc subsets for immediate work without changing the persistent filter state of layers.
- Target user: GIS analyst working subsets during QA and editing
- Dependencies: A-025
- Required components: expression selector; selection summarizer
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Everyday capability bundled with the query stack; shared semantics between filters and selections reduce training cost.
- Testing and validation: Run expressions with hand-computed expected selections on fixtures and assert matches; verify invert and step-through behave correctly.

### A-064 - Selection-scoped processing

- Description: Geoprocessing tools and exports operate on the active selection where a selection exists, with explicit indication and fallback to full data, following selected-feature processing documented for ArcGIS Pro tools and the selected-features-only options in QGIS processing dialogs. Scope state is announced before each run so users never process more than intended.
- User problem: Tools that ignore selections force users to export subsets first, and tools that honor selections silently can process partial data unnoticed.
- Target user: Analysts iterating on subsets; editors running fixes on selected features
- Dependencies: A-061; A-038
- Required components: selection-aware tool inputs; scope indicator
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Workflow speed capability; explicit scope indication prevents the partial-output errors that damage trust in tools.
- Testing and validation: Run a buffer with and without an active selection on fixture data and assert output feature counts match the selected subset each time.

### A-065 - Named live selection sets

- Description: Selections saved under names either freeze their member lists or stay live by re-evaluating their defining query as data changes, usable to scope tools, exports and statistics and shareable across a team. ArcGIS Pro and QGIS document transient selections and selection layers, but neither documents named, auto-updating, shareable selection sets as first-class project objects. Live sets report membership counts that update with the data.
- User problem: Recurring review scopes (this quarter's permits, active complaints) are re-selected by hand every session and drift between team members.
- Target user: Review teams with standing scopes; analysts tracking working subsets across sessions
- Dependencies: A-062; A-063; A-001
- Required components: selection set store; live re-evaluation engine; team sharing layer
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Teams with standing review duties pay for persistent scopes because re-selection is wasted time and a source of inconsistency.
- Testing and validation: Create a live set from an expression, modify underlying data and verify membership updates; create a frozen set, modify data and verify it does not change.

### A-066 - Unit-aware measurement

- Description: Measure distance, path length, area and angle with unit switching and planar versus geodesic modes, following ellipsoidal measurement documented in QGIS and geodesic measuring in ArcGIS Pro. Results state the mode and units to prevent planar distortion errors on large extents. Cumulative multi-segment measurement supports survey-style traverses.
- User problem: Measured distances and areas feed decisions and contracts, and planar numbers on unsuitable projections are silently wrong by large margins.
- Target user: Planner measuring parcels; engineer checking clearances; field verifier
- Dependencies: PROJ; GEOS
- Required components: measurement engine; unit converter; geodesic calculator
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Measurement correctness is a trust anchor; wrong measurements in published maps create liability, so buyers prioritize it.
- Testing and validation: Measure known distances on fixtures in planar and geodesic modes and assert values against analytic references; verify unit conversions are exact.

### A-067 - Live coordinate and value readout

- Description: Cursor position reads out in the project CRS and a user-chosen alternate CRS, with the raster or DEM value under the cursor and nearest feature hints, following the identify tools documented in QGIS and ArcGIS Pro that report pixel values at locations. Readout formats match field conventions for survey handoff. Elevation readout uses the active elevation source with its units stated.
- User problem: Users constantly need to know where they are and what value lies beneath the cursor, and switching to external tools for coordinates breaks flow.
- Target user: Field-adjacent analysts; survey support staff; imagery interpreters
- Dependencies: A-048; A-014
- Required components: coordinate readout service; point sampler; format templates
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Small but pervasive capability that shapes daily perceived responsiveness; configurable formats matter for survey handoff markets.
- Testing and validation: Hover known locations and assert coordinate conversion and raster value sampling against references; verify format templates render exactly.

### A-068 - Annotation layers

- Description: Map text, leader lines and callouts stored as editable annotation features that persist in projects or datasets rather than as ephemeral screen graphics, following annotation feature classes documented in ArcGIS Pro and annotation layers documented in QGIS. Annotation follows or detaches from linked features by configuration. Annotation styles are shared like layer styles.
- User problem: Placed labels and callouts are real cartographic work, and losing them between sessions forces redoing hours of placement.
- Target user: Cartographic producer; annotator marking plan figures
- Dependencies: A-007
- Required components: annotation store; annotation editor; feature-linkage option
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Production cartography teams pay for persistent annotation because re-placement is pure waste.
- Testing and validation: Create annotations, move linked features and verify follow behavior per configuration; persist, reload and verify text, positions and styling.

### A-069 - Spatial bookmarks

- Description: Named map extents organized in folders and scoped to projects or users, following spatial bookmarks documented in QGIS and ArcGIS Pro. Bookmarks support direct coordinate entry and thumbnails for recognition. Shared bookmark sets give teams common reference views for discussion.
- User problem: Teams coordinate over places by vague descriptions because no shared, named views exist.
- Target user: Project teams coordinating on known locations; reviewers following issue lists
- Dependencies: A-001
- Required components: bookmark store; extent capture service
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Small collaboration capability that improves review meetings; bundled value rather than a purchase driver alone.
- Testing and validation: Create, rename, delete and activate bookmarks and verify exact extent restoration; scope a bookmark to a project and confirm it is absent in others.

### A-070 - Location-anchored review markup

- Description: Pins on the map carry comments, status, assignee and resolution state linked to coordinates or features, forming review threads that survive project hand-off. Redlining and map notes exist in CAD, PDF review and ArcGIS Pro, but a resolvable, state-tracked markup workflow native to GIS projects is the new combination. Threads export and import with projects so review survives team boundaries.
- User problem: Review comments arrive as email and screenshots detached from location, and resolving them requires a hunt for the exact spot and issue each time.
- Target user: Design reviewers; agency comment coordinators; consultants closing out review cycles
- Dependencies: A-068; A-069; A-001
- Required components: markup store; review state machine; hand-off export
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Review cycles are contractual milestones in AEC and agency work; a resolvable markup loop reduces back-and-forth that today consumes meeting time.
- Testing and validation: Create markup threads, assign and resolve them, verify state transitions and persistence; export a hand-off and confirm threads and states survive import.

### A-071 - WMS and WMTS service consumption

- Description: Consume OGC WMS and WMTS services as layers with local tile caching, credential handling and layer introspection, following service consumption documented in QGIS and service output documented for GeoServer. WMTS tile matrices are honored for scale-true rendering. Capabilities are parsed to expose layer titles, legends and CRS options.
- User problem: Reference basemaps and agency services must be consumed alongside local data, and brittle service handling breaks map products unpredictably.
- Target user: Analyst consuming national basemaps; administrator configuring service access
- Dependencies: A-032
- Required components: OGC client stack; tile cache store; capability parser
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Service consumption is a baseline integration requirement for public-sector buyers; reliable caching keeps remote maps usable on poor links.
- Testing and validation: Connect to reference WMS and WMTS endpoints, verify layer listing, rendering at defined scales and cache reuse; verify graceful error reporting for an unreachable endpoint.

### A-072 - WFS and OGC API Features consumption

- Description: Consume feature services with paging, bounding-box and filter queries, schema introspection and transactional editing where WFS-T is supported, following the WFS and OGC API Features providers documented in QGIS. Server-side limits and long transactions are surfaced rather than hidden. Filters map to server-side filtering where supported and degrade to client-side otherwise.
- User problem: Editing and querying authoritative remote feature services is central to agency workflows, and lossy or silent behavior corrupts shared data.
- Target user: Agency analysts editing shared services; integrators connecting to national registries
- Dependencies: A-032; A-007
- Required components: WFS/OAPIF provider; transaction writer; paging manager
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Public-sector interoperability mandates make OGC feature editing a procurement requirement in many countries.
- Testing and validation: Query a reference WFS with filters and verify result correctness; perform WFS-T edits against a test endpoint and confirm persistence and rollback on failure.

### A-073 - XYZ and vector tile layers

- Description: Add XYZ tile URL templates, MBTiles and PMTiles archives and vector tile layers with attached styles, following XYZ connections and vector tile support documented in QGIS. Vector tiles render with style-driven symbology and honor source attribution. Archives render fully offline once fetched.
- User problem: Modern basemap ecosystems are tile-based, and platforms without flexible tile ingestion force teams into specific vendors.
- Target user: Analyst adding basemaps; developer of internal tile services
- Dependencies: A-032
- Required components: tile layer provider; vector tile decoder; style attachment handler
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Tile compatibility keeps the platform viable with open and commercial basemap ecosystems; offline archives matter to field deployments.
- Testing and validation: Load reference XYZ and vector tile sources and verify tile fetch, rendering and attribution; open an offline tile archive and confirm rendering without network.

### A-074 - ArcGIS REST service consumption

- Description: Browse and add map and feature services from ArcGIS Server and ArcGIS Online REST endpoints with query-defined layers, following the ArcGIS REST data provider documented in QGIS. Token-based authentication paths are supported for secured services. Query-defined layers apply server-side where clauses so only needed records transfer.
- User problem: Organizations coexist with Esri stacks, and inability to read their services creates export detours and stale copies.
- Target user: GIS analyst in mixed-vendor organizations; integrator reading partner services
- Dependencies: A-032
- Required components: ArcGIS REST client; query layer builder; auth token handler
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Mixed-stack coexistence is a common enterprise reality; direct REST compatibility removes expensive data-shuttling workarounds.
- Testing and validation: Connect to a reference REST endpoint, list services and add a query layer with a where clause; verify secured service access with a test token.

### A-075 - STAC catalog search and load

- Description: Search STAC catalogs by collection, bounding box and time range, preview item metadata and load selected assets directly as map rasters, following the STACIT driver documented in GDAL and STAC Browser tooling. Search results carry temporal and cloud-cover metadata used for filtering. Loaded assets preserve item provenance in the project.
- User problem: Finding the right imagery scene in large catalogs and wiring it into analysis is a multi-tool chore today.
- Target user: Remote sensing analyst staging imagery; GIS analyst needing current satellite coverage
- Dependencies: GDAL; A-014
- Required components: STAC client; asset loader; metadata filter panel
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: STAC is the emerging standard for imagery discovery; first-class support attracts imagery-intensive buyers and earth observation programs.
- Testing and validation: Query a reference STAC catalog with known spatiotemporal filters and verify item sets; load a selected asset and verify georeferencing matches its item metadata.

### A-076 - Visual model builder as versioned documents

- Description: Models are dataflow graphs of tools, parameters and validators that execute end to end, a pattern established by ArcGIS ModelBuilder and the QGIS Processing Modeler. GEO-OS stores each model as a versioned, diffable document: every change is a tracked revision, two revisions compare node by node, and every run records the revision that produced it. No product documents versioned, diffable model storage linked to run history.
- User problem: Analysis models evolve silently, and nobody can answer which version of a model produced a delivered result or what changed since.
- Target user: Analyst maintaining recurring analyses; reviewer auditing delivered products
- Dependencies: A-038; A-040
- Required components: model graph engine; revision store; model diff viewer
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Auditability of analytical lineage is increasingly demanded in regulated and public work; versioned models make that audit cheap.
- Testing and validation: Edit a model across several revisions and verify diffs show exact node changes; rerun an old revision with fixed inputs and verify outputs match its historical run.

### A-077 - Batch iteration over datasets and fields

- Description: Execute one tool across many datasets, folders, field values or layer selections with parameter substitution per item, following batch modes documented in ArcGIS Pro and QGIS batch processing. Item-level failures are isolated and reported without aborting the batch. Batches run in the background and notify on completion.
- User problem: Real work repeats one operation over hundreds of tiles or files, and manual repetition consumes days and introduces copy-paste errors.
- Target user: Data engineer processing deliveries; analyst batch-processing tile archives
- Dependencies: A-038
- Required components: iteration engine; parameter substitution; per-item report
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Throughput capability that directly reduces labor hours on large jobs; a visible differentiator for production teams.
- Testing and validation: Batch a buffer over fixture folders with per-item distances and verify outputs and reports; inject one failing item and confirm the batch completes with an item-level error.

### A-078 - Reproducible run records with replay

- Description: Every geoprocessing run is persisted as a reproducible record containing the tool, parameters, environment, input fingerprints and outputs, so any run can be re-executed later and compared against fresh data to reveal drift. QGIS documents a processing history that can re-run entries, but fingerprint-verified exact reproducibility with data-drift comparison is not documented in any product. Records are exportable as evidence for methodology review.
- User problem: Months after delivery, reviewers ask what exactly produced a result, and reconstructed workflows are approximations that undermine confidence.
- Target user: Analysts under methodology review; scientists and auditors requiring reproducibility
- Dependencies: A-077; A-035
- Required components: run record store; input fingerprinting; replay and drift diff engine
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Reproducibility requirements in science, government and engineering contracts create direct willingness to pay for verifiable run records.
- Testing and validation: Execute a chain, replay it later against unchanged inputs and verify identical outputs and hashes; modify an input and verify the drift report names the changed dataset.

### A-079 - Script tools inside the toolbox

- Description: Wrap scripts as first-class toolbox tools with generated parameter dialogs, validation and documentation, following script tools documented for ArcGIS Pro and processing scripts documented in QGIS. Scripts inherit environments, undo behavior and batch support like native tools. Script tools are shareable with the same metadata as native tools.
- User problem: Teams write one-off scripts that bypass the toolchain, losing environments, validation and the ability for non-programmers to run them.
- Target user: GIS developer extending workflows; analyst running team scripts
- Dependencies: A-046
- Required components: script tool wrapper; parameter dialog generator; script runtime sandbox
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Extensibility inside the geoprocessing framework keeps custom logic governed; organizations pay for governed extensibility over loose scripts.
- Testing and validation: Register a test script with typed parameters, run it through the dialog and via batch, and verify parameter validation rejects wrong types before execution.

### A-080 - Background execution queue

- Description: Long-running jobs execute in a managed background queue with progress, pause, cancel and completion notifications while the user keeps working, following background geoprocessing documented in ArcGIS Pro. GEO-OS extends this with a persistent cross-session queue that survives application restarts and notifies on completion of jobs started earlier. Queue history shows outcomes and outputs per job.
- User problem: Long exports and analyses freeze the desktop or die when someone closes the app, and users then avoid legitimate heavy work.
- Target user: Analysts running heavy processing; production teams with nightly volumes
- Dependencies: A-049; A-077
- Required components: background worker queue; job persistence store; notification service
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: Production throughput capability; resilient queues prevent lost hours on heavy jobs and support scheduled production patterns.
- Testing and validation: Queue several long jobs, continue working, restart the application mid-queue and verify pending jobs resume and completed ones notify; cancel a running job and verify clean teardown.

