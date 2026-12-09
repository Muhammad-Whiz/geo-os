# Department T: Reporting and Automation

45 features (target 45).

### T-001 - Visual report layout canvas

- Description: Drag-and-drop canvas for composing report pages with map frames, tables, text blocks, images and chart items on a page grid with snap guides and alignment aids. Items bind to project layers so the same layout regenerates correctly when data changes. The concept follows QGIS print layouts and ArcGIS layout authoring, but operates on live platform data and shared templates rather than a single desktop project file.
- User problem: Analysts rebuild the same report page structure by hand for every project, wasting hours and producing inconsistent documents.
- Target user: GIS analyst; cartographer; survey report author; planning consultant
- Dependencies: T-002; T-003; T-037
- Required components: layout document model (JSON page tree); canvas renderer; undo-redo command stack; snap and alignment engine; layout item plugin API
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Included in all paid tiers because every professional deliverable starts from a layout; the canvas is the anchor that sells template packs and automation.
- Testing and validation: Build a layout containing map, table, text and chart items, change the underlying layer data, re-render and verify item geometry, bindings and correct behavior across 50 undo-redo operations.

### T-002 - Live map frame component

- Description: Layout item that renders a map view bound to a layer set, extent, scale and rotation, refreshed from platform data at render time. Supports locking extent or scale, scale rounding linked to a scalebar and clipping to the frame boundary. Equivalent in role to the map item in QGIS layouts and map frames in ArcGIS layouts.
- User problem: Screenshots pasted into documents go stale the moment the data changes and carry no record of what they show.
- Target user: GIS analyst; cartographer; surveyor producing site plans
- Dependencies: T-001; map rendering engine (GPU or canvas based)
- Required components: map renderer service; extent and scale controller; rotation handler; clipping mask; render cache keyed by data version
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Core capability included in every tier; premium tiers add high-DPI and oversize plotting output.
- Testing and validation: Render the same map frame at three extents and scales and compare against reference rasters with tolerance, then edit a feature and confirm the render cache invalidates and the frame re-renders correctly.

### T-003 - Dynamic attribute table component

- Description: Layout table item that pulls rows from a layer or saved query with column selection, sorting, filter expressions and statistical footer rows such as totals and counts. Long tables flow across pages with repeated header rows. Comparable to attribute table frames in QGIS layouts and data tables in business reporting tools.
- User problem: Copy-pasting attribute tables into word processors breaks formatting and loses the link to the source data.
- Target user: GIS analyst; surveyor listing parcel or control point data; asset manager
- Dependencies: T-001; query engine
- Required components: table query binder; pagination and page-flow engine; expression evaluator for footer statistics; cell conditional style rules
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Included in all paid tiers; heavily used in survey, inventory and register deliverables.
- Testing and validation: Bind a 5000-row layer, verify page flow with repeated headers, apply sort and filter expressions, and check footer totals against an independent SQL computation.

### T-004 - Data-bound chart embedding

- Description: Chart items for report pages that render bar, line, pie, scatter and histogram series from layer attributes, aggregates or query results, refreshed at render time. Per-series styling, axis formatting and data labels are supported. Charts in business reports are standard; treating charts as first-class data-bound layout items inside a geospatial report builder is only partially supported in current GIS tools, so GEO-OS makes it explicit.
- User problem: Authors export charts from separate BI or spreadsheet tools and paste them into reports, where they silently go out of date.
- Target user: Environmental scientist; planner reporting statistics; utilities analyst
- Dependencies: T-001; statistical aggregation service
- Required components: chart rendering library (SVG or canvas); series data binder with aggregation; chart style schema; axis and legend engines
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in professional tiers; scientific tiers add statistical chart types such as box plots and distributions.
- Testing and validation: Render each chart type against a known dataset and compare series counts and numeric labels against expected aggregates, then edit the source data and verify the chart refreshes on re-render.

### T-005 - Synced report fragment libraries

- Description: Reusable report fragments such as disclaimers, methodology blocks, logo bands, standard map notes and contact pages are stored as organization-wide library items that live-sync into every report referencing them. Editing a fragment updates all consuming reports at next render, with per-report override and lock options. Fragment libraries exist in desktop publishing tools, but data-bound fragments synchronized across an entire reporting estate are not established product behavior in GIS platforms.
- User problem: Legal disclaimers and methodology text drift out of date across hundreds of delivered reports because each copy is maintained independently.
- Target user: Report author; QA manager; practice lead in surveying and engineering firms
- Dependencies: T-001; T-008; fragment version store
- Required components: fragment store with versioning; reference resolution at render time; override and lock semantics; usage index listing consuming reports
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Firm-wide document consistency is a governance sell; bundle with the enterprise tier where template governance is the purchasing motive.
- Testing and validation: Create a fragment consumed by three reports, edit it, re-render and assert all three reflect the change, then override one instance and confirm only that instance diverges.

### T-006 - Survey report template library

- Description: Ready-made parameterized templates for boundary survey reports, topographic survey reports, control network reports and as-built survey reports, with placeholder slots for client, site, coordinate system, control tables, plan sheets and certification blocks. Templates carry recommended page order and mandatory content checklists. Mirrors the deliverable structures produced today with QGIS report layouts and ArcGIS layout templates in survey practice.
- User problem: Every surveyor recreates report structure from a previous job, and junior staff omit required certification content.
- Target user: Licensed surveyor; survey technician; survey firm QA reviewer
- Dependencies: T-001; T-037; T-039; sample survey data packs
- Required components: template package format; template inheritance from base layouts; mandatory content checklist schema; placeholder slot registry
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Template packs are a concrete reason for a survey firm to standardize on the platform; base packs included, discipline packs paid.
- Testing and validation: Generate a report from each template with sample survey data and validate that all placeholder slots resolve, certification blocks render and page order matches the template definition.

### T-007 - Engineering report template library

- Description: Templates for site grading and earthworks reports, drainage and stormwater reports, pavement and utility as-built reports and construction progress reports, with slots for design tables, profile extracts and drawing references. Templates follow the sheet and revision table conventions of civil deliverables. Comparable in role to report tooling around civil design packages, but rendered through the GEO-OS report engine so tables stay bound to current design data.
- User problem: Engineers assemble civil reports in word processors with manually maintained tables that diverge from the current design data.
- Target user: Civil engineer; engineering technician; construction QA staff
- Dependencies: T-001; T-003; T-037
- Required components: template package format; profile and section sheet slots; design table binders; revision table component
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Paid engineering template pack; ties the platform into civil consultancy deliverable workflows.
- Testing and validation: Generate each engineering template with sample design data, verify tables match their source layers and revision tables increment correctly when a report is re-issued.

### T-008 - Organizational template store with governance

- Description: A managed repository where organizations publish, version, approve and retire their own report and export templates, with role-gated publishing, per-team visibility and usage tracking. Combines familiar shared-drive template practice with marketplace-style metadata of the kind used in public plugin repositories, packaged for enterprise governance.
- User problem: Template chaos: teams keep private copies, and nobody knows which template version is current or approved.
- Target user: GIS manager; QA manager; template author; team lead
- Dependencies: T-001; T-039; U-018
- Required components: template registry service; versioned storage; approval workflow states; usage and adoption analytics; access control integration
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: Enterprise-tier governance feature; the approval trail justifies the platform as the system of record for deliverables.
- Testing and validation: Publish a template through the approval flow, verify visibility rules per team, retire a version and confirm new reports cannot select it while old reports still resolve their pinned version.

### T-009 - Map book and atlas generator with sheet index

- Description: Generates multi-sheet map books driven by a grid index or feature set: each sheet renders a map frame, title, sheet number, neighboring-sheet references and a leading overview index sheet. Supports per-sheet layer visibility rules, sheet numbering schemes and batch output. Directly comparable to QGIS atlas generation and ArcGIS Map Series and Data Driven Pages.
- User problem: Producing a 60-sheet site map book by hand takes days, and sheet numbering and neighbor references go stale after any change.
- Target user: Cartographer; surveyor; emergency planning mapper; utilities GIS staff
- Dependencies: T-001; T-002; T-012; T-013
- Required components: index grid generator; atlas iteration engine; sheet composition pipeline; cross-reference resolver; batch renderer hookup
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Map books are a flagship deliverable capability; included in professional tiers and a core evaluation feature.
- Testing and validation: Generate a 100-sheet atlas from a grid index and verify sheet extents abut correctly, neighbor references point to the right sheets and the index sheet lists every sheet with correct numbers.

### T-010 - Data-driven pages with per-feature extent control

- Description: Atlas mode in which each output sheet follows one feature, with extent, scale, rotation and margin derived from feature attributes or expressions, including fixed-scale modes and feature-margin padding. Handles rotated frames such as road corridors following alignment bearings. Equivalent to data-driven page properties in ArcGIS and atlas feature-driven settings in QGIS.
- User problem: Corridor and parcel series need each sheet framed on its feature with correct rotation, which manual framing cannot sustain over hundreds of sheets.
- Target user: Surveyor; transportation GIS staff; utilities mapper
- Dependencies: T-009; expression engine
- Required components: feature-driven extent calculator; rotation from geometry or attribute; scale modes (fixed, auto-fit, padded); expression bindings
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included with atlas generation; corridor industries such as transport and utilities are the paying adopters.
- Testing and validation: Run a feature-driven atlas over a curved road centerline and assert each sheet rotation matches the local bearing within tolerance and the fixed-scale rule is respected on every sheet.

### T-011 - Scheduled layer change digest reports

- Description: Scheduled comparison of a layer or layer set against its last published snapshot that produces a digest report of added, deleted and geometry-modified features, with before-and-after map excerpts for a sampled subset of changes. Edit auditing exists in edit-tracking systems, but packaging change digests as recurring stakeholder reports tied to the report engine is not established product behavior. Scope is vector layer changes, distinct from imagery change detection in the remote sensing department.
- User problem: Managers want to know what changed in the asset inventory since the last report, and staff answer by reading raw edit histories.
- Target user: GIS manager; asset owner; program manager; auditor
- Dependencies: T-001; T-029; T-035; snapshot differ
- Required components: geometry and attribute diff engine; snapshot store; digest report template; scheduler integration
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Sells to organizations with regulatory or contractual reporting duties on asset data; priced with the reporting module.
- Testing and validation: Edit, add and delete features in a watched layer between runs, execute the digest and verify the change list matches the edit log and every before-and-after map link resolves.

### T-012 - Per-page dynamic legend and dynamic text

- Description: Legend items that filter to the layers actually visible on each atlas or report page, and text fields that substitute expressions such as sheet name, feature attributes, current date, scale and coordinate values at render time. Both capabilities are established in QGIS (legend filtering by atlas feature, expression-based labels) and ArcGIS dynamic text.
- User problem: Atlases ship with legends listing layers that are not on the page and titles retyped manually on every sheet.
- Target user: Cartographer; atlas producer; survey report author
- Dependencies: T-009; T-037
- Required components: legend filter engine; dynamic text evaluator; expression function library (dates, scale, coordinate notation, area units)
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included with the report module; a visible quality differentiator in atlas-heavy sales.
- Testing and validation: Render a three-sheet atlas with differing visible layers and assert each legend lists exactly the visible layers and every dynamic text field resolves to the correct value.

### T-013 - Headless server-side PDF rendering

- Description: Server-side pipeline that turns any layout, template or atlas definition into PDF files without a desktop client, driven by API call or schedule, using a headless browser or native renderer behind a job queue. Equivalent in role to headless layout execution such as qgis_process and to server report rendering in geoportals.
- User problem: Report generation currently requires a licensed desktop seat with the project open, which blocks automation and scaling.
- Target user: GIS manager; developer; automation engineer
- Dependencies: T-001; T-029; Puppeteer-style headless renderer; job queue infrastructure
- Required components: render orchestrator; headless renderer workers; font and symbol server; output object store writer; render telemetry
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Unlocks unattended operation; render capacity can be metered per job or sold as capacity packs for heavy atlas workloads.
- Testing and validation: Submit 50 concurrent render jobs through the API and assert all complete with checksum-identical output compared to desktop-rendered references and no font substitutions.

### T-014 - Automatic headers, footers and page numbering

- Description: Page-level automation that stamps headers, footers, page numbers in page X of Y form, document title, revision labels, dates and confidentiality classifications onto every page, with first-page and odd-even variants and per-section restart of numbering. Standard capability of PDF generation libraries and layout tools, applied here to geospatial report templates.
- User problem: Manual page numbering breaks whenever content shifts, and classification stamps get forgotten on some pages.
- Target user: Report author; document controller; survey and engineering firm staff
- Dependencies: T-013; T-037
- Required components: header and footer band renderer; numbering scheme engine with per-section counters; total-page resolver (two-pass render); classification stamp component
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Table stakes included in all tiers; required for professional deliverables.
- Testing and validation: Render a 25-page report with sections and assert page counters restart per section, totals match actual page counts and odd-even variants apply to the correct pages.

### T-015 - PDF bookmarks and table of contents

- Description: Generates PDF outline bookmarks from report section structure and an optional table of contents page with clickable internal links whose page references are resolved after pagination. Named destinations allow deep links from external documents. Comparable to outline and link support in standard PDF libraries and layout tools.
- User problem: Long engineering and atlas PDFs arrive as flat page stacks that reviewers cannot navigate.
- Target user: Report author; reviewer; document controller
- Dependencies: T-013; T-014
- Required components: outline builder; TOC page generator with two-pass page resolution; named destination registry; link annotation writer
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in professional tiers; improves perceived document quality in client deliverables.
- Testing and validation: Render a sectioned report and verify every bookmark targets the correct page, TOC page numbers match final pagination after a reflow and internal links navigate correctly.

### T-016 - GeoPDF georeferenced export

- Description: Exports report map pages as georeferenced GeoPDF carrying coordinate metadata so coordinates can be read from the PDF and pages can be loaded into GIS tools with spatial registration. Handles multi-map pages with per-frame coordinate mapping. Follows the geospatial PDF conventions supported by the GDAL PDF driver and the TerraGo GeoPDF tradition.
- User problem: Field crews receive plan PDFs they cannot measure or load against GPS position because the PDF has no coordinate registration.
- Target user: Field surveyor; emergency responder; engineer reviewing plans
- Dependencies: T-013; T-002; PDF writer with geospatial extension support
- Required components: georeferencing embedder with page coordinate mappings; multi-frame coordinate mapping; PDF layer structure preservation; coordinate readout validation
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in professional tiers; a strong differentiator for field-facing customers.
- Testing and validation: Export a georeferenced sheet, open it with GDAL and an independent viewer and verify reported coordinates at known ground control points match the source CRS within tolerance.

### T-017 - PDF/A archival export

- Description: PDF/A conformance option covering PDF/A-2b and PDF/A-3: fonts embedded and subsetted, transparency handled per profile, XMP metadata written and optional source-data attachments embedded for long-term archiving of regulatory deliverables. PDF/A export exists in QGIS and mainstream PDF libraries; GEO-OS adds conformance validation to the render pipeline.
- User problem: Archival submissions to registries and government portals get rejected for non-conformant PDFs.
- Target user: Document controller; GIS manager; compliance officer
- Dependencies: T-013; PDF/A validation library (veraPDF-style)
- Required components: PDF/A conversion profile; font embedder with subsetting; XMP metadata writer; conformance validator hook; attachment embedder for PDF/A-3
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Compliance-driven adopters in government, utilities and mining pay for archival-grade output.
- Testing and validation: Export a report with fonts, raster and vector content and validate against a veraPDF-style checker for PDF/A-2b with zero errors, then attach source data and re-validate as PDF/A-3.

### T-018 - Print production presets

- Description: Named output presets combining page size (ISO A-series, ANSI and ARCH series), orientation, margins, bleed, DPI and raster versus vector rendering of map content, applied per layout or per batch job. Includes plotter-specific presets for large-format output. Page setup management of this kind is standard in layout and print tools.
- User problem: Sheets come back from the plotter with clipped margins or rasterized linework because each author sets output options differently.
- Target user: Cartographer; plotting room staff; survey and engineering drafters
- Dependencies: T-001; T-013
- Required components: preset registry; page size catalog (ISO, ANSI, ARCH); bleed and margin handler; per-layer raster versus vector output policy; plotter profile import
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Included in all tiers; print-heavy survey firms and mapping agencies value predictable plotter output.
- Testing and validation: Apply each preset to a test layout and verify output dimensions, bleed allowance and DPI in the produced file, and confirm linework stays vector under vector presets.

### T-019 - CMYK color management for print output

- Description: Color conversion pipeline that transforms report output from the RGB working space into CMYK using ICC profiles, with spot color mapping for cartographic conventions and soft-proof preview before export. Professional print tooling supports CMYK separation; most GIS layout tools do not natively, so GEO-OS treats print color as an explicit production feature.
- User problem: Maps sent to offset or digital print shops shift color unpredictably because output stays in RGB.
- Target user: Cartographer producing printed map products; print shop liaison; atlas publisher
- Dependencies: T-013; ICC profile engine (LittleCMS-style)
- Required components: ICC profile store; RGB to CMYK conversion stage; spot color definitions; soft proof preview renderer
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Print-atlas and mapping agency customers pay for print-grade color; not needed by most corporate users.
- Testing and validation: Convert a color-test layout with a standard ICC profile and verify CMYK values, spot color naming and soft-proof consistency with a print inspection tool.

### T-020 - Report preflight and accessibility validation

- Description: Pre-render validation pass that checks layouts for broken data sources, unresolved variables, overlapping items, missing north arrows or scalebars, unreadable text sizes and PDF accessibility issues such as missing alt text and untagged structure. Document preflight exists in print workflows and accessibility checkers exist in PDF tools; combining both as an automated gate for geospatial report production is not established product behavior.
- User problem: Broken reports reach clients because nothing checks that every data source resolved and every map has required elements before sending.
- Target user: Report author; QA manager; accessibility officer in public agencies
- Dependencies: T-001; T-013; PDF tagging library
- Required components: preflight rule engine with severities; data source resolver check; item overlap detector; accessibility tagger with alt-text prompts; gate integration into the render pipeline
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Public agencies with accessibility mandates are the buyers; the compliance framing supports premium pricing.
- Testing and validation: Deliberately break a layout with a missing layer, an unresolved variable and overlapping items and confirm preflight blocks rendering with actionable messages, then validate that a corrected report passes tagging checks.

### T-021 - Unified export engine with format driver abstraction

- Description: Common export service behind which every raster and vector format driver implements the same contract for schema mapping, CRS handling, options, progress and cancellation, so new formats slot in without UI changes. Modeled on the GDAL/OGR driver architecture and GeoServer REST output patterns.
- User problem: Each export path in legacy tooling has its own options dialog and quirks, so results differ depending on which button was pressed.
- Target user: GIS analyst; developer; data engineer
- Dependencies: GDAL/OGR-style format driver layer; PROJ coordinate engine
- Required components: driver interface contract; per-driver option schema; progress and cancellation protocol; driver registry with capability flags; error taxonomy
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Foundation for all export features; platform-level investment priced into base subscriptions.
- Testing and validation: Export one identical dataset through three drivers and assert consistent schema mapping, CRS handling and option plumbing, then register a test stub driver to verify the plugin contract.

### T-022 - GeoJSON export with coordinate precision control

- Description: RFC 7946 compliant GeoJSON export with configurable coordinate decimal precision, property type coercion, CRS declaration for non-WGS84 output and optional bbox members. Streaming writer handles large layers without loading everything into memory. Follows GeoJSON driver behavior familiar from GDAL/OGR and GeoServer.
- User problem: GeoJSON exports balloon in size or lose precision, and web clients break on inconsistent property types.
- Target user: Web developer; GIS analyst; API consumer
- Dependencies: T-021; GeoJSON writer (RFC 7946)
- Required components: per-axis precision rounding; property schema coercion; bbox computation; streaming writer for large layers
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Included in all tiers as the web interchange format.
- Testing and validation: Export a layer at precision 6 versus precision 3, validate RFC 7946 conformance, check rounding at axis boundaries and compare file sizes and parsed property types.

### T-023 - GeoPackage export with schema mapping

- Description: OGC GeoPackage export supporting feature tables, attributes-only tables, tile pyramids and spatial indexes, with field type mapping, table and column name control and multiple layers in one package. Follows GeoPackage driver conventions from GDAL/OGR so exports open cleanly in other tools.
- User problem: Teams need a single-file standards-based container for field data collection and handoff, but manual exports drop types or indexes.
- Target user: GIS data engineer; field operations lead; database administrator
- Dependencies: T-021; GeoPackage writer (SQLite-based OGC standard)
- Required components: GeoPackage writer with SRS registry entries; field type mapper; spatial index builder; tile pyramid embedder; metadata and extent tables
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Included in all tiers; the default interchange format for field workflows.
- Testing and validation: Export mixed point, line and polygon layers plus a tile set into one GeoPackage, reopen it with OGR and independent readers and verify types, indexes and SRS identifiers.

### T-024 - Shapefile export with field-name sanitization

- Description: ESRI Shapefile export that manages the format's hard limits: 10-character field names with collision-free truncation, field type downgrades with warnings, codepage handling and packaging of the shp, shx, dbf, prj and cpg file set. Behavior matches the GDAL/OGR shapefile driver conventions.
- User problem: Exports to Shapefile silently mangle field names and dates, breaking downstream scripts that expect the original schema.
- Target user: GIS analyst exchanging data with legacy toolchains; contractor data teams
- Dependencies: T-021; Shapefile writer (DBF-compatible)
- Required components: field-name truncation with collision suffixes; type downgrade rules and warnings; codepage and encoding writer (cpg); prj writer from CRS; multi-file packaging
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Included in all tiers because the format remains the lowest-common-denominator exchange format.
- Testing and validation: Export a layer with twelve long field names plus date and unicode fields and verify truncation collisions are resolved uniquely, dates round-trip within DBF limits and the prj matches the source CRS.

### T-025 - KML and KMZ export with style translation

- Description: KML 2.3 and KMZ export that translates platform layer styles into KML styling for icons, line and polygon colors and labels, handles per-feature views and region settings, and packages ground overlays and screen overlays inside KMZ archives. Follows the behavior of GDAL/OGR KML and LIBKML drivers.
- User problem: KML handoffs to Earth-viewer users arrive unstyled or with broken image links.
- Target user: GIS analyst; outreach and communication staff; field teams using Earth viewers
- Dependencies: T-021; KML writer; zip packaging for KMZ
- Required components: style translation mapper (symbols, colors, labels); region and LOD handling; ground overlay embedder; network link generator; KMZ archive packager
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in all tiers; public communication and engagement use cases drive adoption.
- Testing and validation: Export styled point, line and polygon layers with an embedded ground overlay image, load the result in an Earth viewer and verify icons, colors, labels and overlay placement.

### T-026 - DXF and DWG CAD export with layer mapping

- Description: CAD export that writes DXF, and DWG where licensing permits, with a configurable mapping from GIS layers and attributes to CAD layers, colors and linetypes, plus text annotation translation and block references for repeated symbols. Matches the role of the OGR DXF driver and the layer-mapping workflows surveyors use between GIS and CAD.
- User problem: Surveyors and engineers exchange data with CAD teams and lose layer structure, leaving CAD staff to reorganize drawings by hand.
- Target user: Surveyor; CAD technician; civil engineer; utility designer
- Dependencies: T-021; DXF writer; layer mapping rule set
- Required components: DXF entity writer (points, lines, polylines, text, blocks); GIS-to-CAD layer mapping table; attribute-to-annotation mapping; block definition exporter; CAD origin and unit handling
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Paid add-on strength: CAD interoperability is a decisive purchase factor for survey and civil firms.
- Testing and validation: Export a mixed layer set with a layer mapping table, reopen in a CAD library or viewer and verify entity types, layer names, colors and text placement survive the round trip.

### T-027 - CSV, CSVW and Excel tabular export

- Description: Tabular export of attributes and query results to plain CSV with delimiter, quote and encoding control, to CSVW (CSV on the Web) with schema metadata, and to styled Excel workbooks with typed columns, frozen headers and optional geometry as WKT. Mirrors tabular output paths in GDAL/OGR and spreadsheet tooling.
- User problem: Tabular handoffs lose column types and geometry, forcing recipients to re-parse coordinates from text.
- Target user: Analyst; non-GIS stakeholder; data scientist; asset and finance staff
- Dependencies: T-021; CSV writer; XLSX writer
- Required components: CSV writer with delimiter, quote and encoding options; CSVW metadata generator; XLSX writer with cell typing and styles; WKT geometry column emitter; large-file streaming
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Included in all tiers; the primary path for non-GIS stakeholders into platform data.
- Testing and validation: Export a layer with unicode text, nulls, dates and geometry to all three formats and verify round-trip typing, WKT validity and correct CSVW schema descriptions.

### T-028 - On-export CRS reprojection

- Description: Every export can reproject on the fly to a target coordinate reference system with explicit transformation selection including grid-based and NTV2-style transformations where available, axis-order control and datum shift reporting in the result. Built on PROJ conventions, matching GeoServer reprojection behavior on output.
- User problem: Recipients receive data in the wrong CRS or silently transformed with an inappropriate datum shift.
- Target user: GIS analyst; geodesist; data custodian
- Dependencies: T-021; PROJ coordinate transformation engine; CRS registry (EPSG database)
- Required components: target CRS selector with search; transformation path chooser with accuracy notes; axis order handler; transformation metadata embedder
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Included in all tiers; a correctness feature that protects the platform's credibility with surveyors.
- Testing and validation: Export known control points between two national grid systems and a UTM zone, verify residuals against published transformation samples and confirm axis order in the produced files.

### T-029 - Scheduled batch processing with cron-style triggers

- Description: Scheduler that runs reports, exports, atlases and workflows on cron-style or interval schedules with time zones, blackout windows, concurrency limits, retries with exponential backoff and failure digests, plus a run history per schedule. Standard pattern from cron systems and scheduled runs in CI platforms such as GitHub Actions.
- User problem: Recurring deliverables depend on a staff member remembering to click export every Monday.
- Target user: GIS manager; automation engineer; data engineer
- Dependencies: T-013; cron scheduler; job queue infrastructure; T-035
- Required components: schedule definition store (cron expressions, intervals); timezone-aware trigger service; concurrency and blackout controls; retry policy engine with backoff; run history and failure digest emitter
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Automation is the retention feature; heavy schedules are metered through job capacity.
- Testing and validation: Create schedules at minute, daily and monthly cron cadences across two time zones including a DST boundary and verify firing times, concurrency limits and retry behavior on injected failures.

### T-030 - Distributed render workers for batch map jobs

- Description: Worker pool architecture in which batch report, atlas and export jobs are distributed across horizontally scalable render workers with work stealing, per-job resource caps and priority lanes separating interactive from bulk work. Render farm concepts are established in 3D and VFX production; applying them to map and report rendering inside a GIS platform is a hybrid engineering capability rather than off-the-shelf product behavior.
- User problem: A single 500-sheet atlas request blocks everyone else's exports because rendering happens on one machine.
- Target user: Platform operator; GIS manager running bulk production; agencies with printing obligations
- Dependencies: T-013; T-029; container runtime for worker scaling; message broker (AMQP-style)
- Required components: job dispatcher with priority lanes; stateless render workers; per-job resource caps (memory, CPU, time); work stealing queue; worker autoscaling policy; dead letter handling
- Provenance: hybrid
- Complexity: very-high
- Priority: P2
- Commercial potential: Capacity-based pricing: bulk production tiers sold to mapping agencies and large consultancies.
- Testing and validation: Submit 1000 mixed-priority jobs to a three-worker cluster and verify priority ordering, fair share for interactive jobs, worker crash recovery and that no job exceeds its resource cap.

### T-031 - Bulk multi-format export manager

- Description: Batch UI and API for exporting many layers, areas or layouts at once: define a set of layers, a list of areas of interest, target formats and a naming scheme, then run as one job producing an output manifest, per-item success status and a download bundle. Bulk behavior parallels FME batch processing and scripted GDAL batch runs but is packaged for non-programmers.
- User problem: Exporting 40 layers in three formats means 120 manual exports with no record of what was produced.
- Target user: GIS analyst; data custodian; project handoff manager
- Dependencies: T-021; T-022; T-023; T-024; T-026; T-030; T-044
- Required components: bulk job definition schema (layer list, AOI list, formats); naming template engine; output manifest generator; zip or folder bundler; per-item status tracker
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in professional tiers; saves measurable staff hours in handoff-heavy organizations.
- Testing and validation: Run a bulk job over 30 layers by 3 formats with one invalid layer and verify 89 outputs succeed, the invalid one is reported with its cause and the manifest matches the delivered files.

### T-032 - Visual workflow builder with transformer nodes

- Description: Node-based canvas where users chain data inputs, transformers, report and export steps into reusable workflows, with per-node parameter dialogs, data previews between nodes and error routing ports. Directly comparable to the FME transformer canvas and node editors in ETL tools; GEO-OS nodes wrap platform capabilities including report rendering and exports.
- User problem: Multi-step production chains such as filter, reproject, style, export and notify live in undocumented scripts only one staff member understands.
- Target user: GIS analyst; automation engineer; data engineer
- Dependencies: T-021; T-013; U-023
- Required components: node graph editor with pan, zoom and wiring; transformer library with search; per-node parameter forms generated from schemas; sample-based data preview; error and conditional routing ports; workflow serializer (JSON graph)
- Provenance: existing-industry
- Complexity: very-high
- Priority: P1
- Commercial potential: Flagship automation differentiator; drives seat expansion into production and operations teams.
- Testing and validation: Build a five-node workflow with a branch and an error path, run it on sample data, verify previews match final outputs and the serialized graph round-trips through save, load and version upgrade.

### T-033 - Inbound webhook triggers

- Description: Authenticated HTTP endpoints that start workflows, exports or reports when called, with HMAC or token verification, payload schema validation, replay protection and per-endpoint delivery logs. Webhook ingestion of this kind is standard in automation platforms and CI systems.
- User problem: External systems such as data suppliers, sensors and job management tools have no way to kick off GEO-OS processing when their events occur.
- Target user: Integration engineer; automation engineer; GIS manager
- Dependencies: T-032; U-039; HMAC verification library
- Required components: endpoint registry with secrets; HMAC-SHA256 signature verification; payload schema validator; idempotency and replay window checks; delivery log with redelivery
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Integration capability that lands platform-of-record deals; included in professional tiers.
- Testing and validation: Fire valid and invalid signed requests at an endpoint and verify acceptance, rejection of bad signatures, duplicate suppression within the replay window and correct workflow parameters taken from the payload.

### T-034 - Outbound webhooks with signing and retry

- Description: Emits signed webhook events for report and export lifecycle occurrences such as job completed, report published and export failed, to registered subscriber URLs, with HMAC signatures, exponential backoff retry, dead lettering and a delivery inspection UI. Scope is report and export events specifically; the platform-wide event surface is the event subscription feature in the platform department. Follows GitHub and Stripe webhook conventions.
- User problem: Downstream systems such as document management and client portals learn about finished reports only when someone emails them.
- Target user: Integration engineer; IT operations; client portal administrator
- Dependencies: T-013; T-029; HMAC-SHA256 signing; retry scheduler
- Required components: subscriber registry; versioned event payloads; signature header generation; retry with exponential backoff and jitter; dead letter queue with manual replay; delivery inspection UI
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: API-tier feature that keeps GEO-OS inside the customer's system-of-systems.
- Testing and validation: Subscribe an echo service, trigger each event type and verify signature validity, retry behavior against a failing endpoint, dead letter capture and successful manual replay.

### T-035 - Notification center with email, in-app and webhook channels

- Description: Central notification service that fans job, report and system events to user-selected channels: email with digests and quiet hours, an in-app notification inbox and a webhook channel for power users. Includes per-event-type preferences, read states and mute rules. The pattern is standard in CI and SaaS platforms.
- User problem: Users either miss finished batch jobs or drown in individual completion emails for a 200-sheet atlas.
- Target user: All platform users; GIS manager tuning team noise; IT administrator
- Dependencies: SMTP relay service; T-034; in-app websocket or polling channel
- Required components: event to notification mapper; per-user preference store; email templater with digest batching; in-app inbox with read state; quiet hours and rate limiting; webhook channel adapter
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Included in all tiers; digest and quiet-hour controls reduce email fatigue complaints.
- Testing and validation: Trigger 150 events for one user with digest mode on and verify one digest email contains all items, in-app read states work correctly and quiet hours suppress immediate delivery.

### T-036 - Event-driven notification rules

- Description: User-definable rules that bind platform occurrences (layer edited past a threshold, export failed twice, report awaiting approval) to notification actions with condition expressions, escalation after configurable delays and targeting of users, groups or rotation lists. Rule engines exist in monitoring products; binding them to geospatial data and report lifecycle events inside the reporting module is not established product behavior.
- User problem: Teams want alerts tied to their own data and deliverables but can only get generic job-complete pings.
- Target user: GIS manager; data steward; operations lead
- Dependencies: T-035; U-043; condition expression evaluator
- Required components: rule builder (trigger, condition, action); condition evaluator over event payloads; escalation timers; target resolver (users, groups, rotation lists); rule testing mode with synthetic events
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Operations-oriented upsell that pairs with data stewardship and QA workflows.
- Testing and validation: Configure rules for three trigger types with conditions and escalation, inject synthetic events and verify matching, non-matching and escalation firing after the configured delay.

### T-037 - Template engine with variables and expressions

- Description: Report and export templating built on a Jinja-style engine: variables resolved from project, layer, feature, user and run contexts; filters for formatting dates, numbers, coordinates and areas; and strict mode that fails rendering on unresolved variables instead of emitting raw placeholders. Template engines of this kind are standard in web and document tooling.
- User problem: Report titles, file names and footnotes must be edited by hand whenever site names, dates or CRS labels change.
- Target user: Report author; template designer; developer
- Dependencies: T-001; T-013; Jinja-style template engine
- Required components: variable context resolver (project, layer, feature, user, run); filter and formatter library; strict undefined handling mode; template linter; sandboxed expression evaluation
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Foundation for all template packs; included in the base platform.
- Testing and validation: Render templates covering each context source and filter, verify strict mode raises on a deliberately undefined variable and confirm sandboxing blocks access to non-whitelisted context.

### T-038 - Conditional sections, loops and filters in templates

- Description: Template control structures that include or exclude report sections by condition (client type, data presence, jurisdiction), loop over feature collections for per-parcel or per-sheet sections and apply formatting filters inline. Control structures are standard in template engines; the feature is their exposure in the report builder UI with schema-aware validation and diagnostics.
- User problem: Authors duplicate template variants for every minor difference, multiplying maintenance when one clause changes.
- Target user: Template author; report QA staff; consultancies with varied clients
- Dependencies: T-037; T-001
- Required components: conditional section UI wrappers; loop over query results with per-iteration context; empty-state fallback blocks; expression validation against context schema; template compile diagnostics
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included with the template engine; reduces the support burden of template sprawl.
- Testing and validation: Render one template with conditions that flip across three data scenarios and a loop over 250 features, verifying section presence, iteration context correctness and graceful empty-state rendering.

### T-039 - Report versioning, history and diff

- Description: Every rendered report and its defining inputs (layout, template version, data snapshot references, parameters) are recorded as immutable versions, with comparison of two versions showing text diffs, changed table rows and a visual overlay diff of map sheets. Document versioning exists in content systems, but diffing composed geospatial reports including map appearance and data state is not established product behavior.
- User problem: When a client disputes numbers from last quarter's report, nobody can reproduce what that report actually contained.
- Target user: Survey firm QA manager; consultant; auditor; document controller
- Dependencies: T-013; T-037; immutable object store
- Required components: version registry (report, inputs, render recipe); content-addressed storage for outputs; text and table diff engine; map sheet visual overlay differ; pin and label semantics (issued, superseded)
- Provenance: proposed
- Complexity: very-high
- Priority: P2
- Commercial potential: A strong trust and compliance story; premium governance capability for firms whose deliverables are contractual documents.
- Testing and validation: Render a report, alter data and parameters, re-render and diff: verify text and table diffs match the known changes and the visual overlay highlights added and removed map features.

### T-040 - Email report delivery with schedules and attachments

- Description: Delivers rendered reports to recipient lists on schedule or on job completion, with attachment size management that falls back to secure links, per-recipient formats such as PDF plus XLSX extracts, subject and body templating and bounce handling. Standard capability of reporting and BI distribution tools.
- User problem: Staff manually email the same weekly PDFs to the same distribution lists and forget to update recipients when people change roles.
- Target user: GIS manager; report owner; client-facing project manager
- Dependencies: T-013; T-029; T-037; SMTP relay service; T-042
- Required components: recipient list manager (users, groups, external addresses); delivery scheduler hookup; attachment packager with size thresholds; subject and body templating via T-037; bounce and suppression handling; delivery log per message
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Included in professional tiers; the most requested automation after batch export.
- Testing and validation: Schedule a weekly delivery to mixed internal and external recipients with an oversized attachment and verify link fallback triggers, templated subjects render, bounces mark recipients and logs record each send.

### T-041 - Export audit trail

- Description: Immutable log of every export and report render: who or what triggered it, source layer versions, parameters, target format, output location and size, held in tamper-evident append-only storage with admin search and CSV export of the log itself. Audit logging of this shape is standard practice in enterprise systems and data platforms.
- User problem: After an incident, nobody can answer which staff member exported the restricted dataset, when, and where it went.
- Target user: Security officer; data custodian; compliance officer; auditor
- Dependencies: T-021; T-013; append-only log storage; U-043
- Required components: audit event schema (actor, action, object, parameters, outcome); append-only log store with hash chaining; search and filter UI by user, layer, format, date; log export to CSV and syslog forwarding; retention policy configuration
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Compliance-required in government and utility deals; part of the governance tier.
- Testing and validation: Perform 20 exports across users and verify each appears with the correct actor and parameters, confirm the log resists modification attempts and hash chain validation passes.

### T-042 - Secure delivery portal with expiring links

- Description: Generated report and export artifacts are published to a branded delivery space where external recipients download via expiring, access-controlled links with optional recipient identity verification, download receipts and revocation. Client delivery portals of this kind are standard in professional services tooling.
- User problem: Large deliverables bounce in email and staff resort to ad-hoc file sharing with no control after sending.
- Target user: Project manager delivering to clients; survey firm staff; IT security officer
- Dependencies: T-013; S3-compatible object storage; T-041
- Required components: delivery space with per-project folders; signed expiring URL generator; optional recipient email verification; download receipts and audit hooks; revocation and reissue controls; storage lifecycle cleanup
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Client-facing polish that survey and engineering firms pay for; ties deliverables to the customer's brand.
- Testing and validation: Publish a bundle, access it via a generated link and verify expiry enforcement at the boundary, verification requirements for new recipients, receipt logging and that revoked links refuse downloads.

### T-043 - Certified as-of report publication with data freeze

- Description: A publishing action that freezes the exact data state a report describes: captures data snapshots or immutable references, records the render recipe including CRS and transformation choices, and issues a certification block stating the as-of timestamp and dataset versions so the same report can be regenerated identically later. Report certification with an enforceable data freeze is not established product behavior in GIS or BI tooling.
- User problem: Regulatory and contractual reports must state the data they were based on, but data keeps moving and the basis becomes unverifiable.
- Target user: Licensed surveyor signing reports; consultant; regulator; document controller
- Dependencies: T-039; T-041; snapshot store; digital signature service
- Required components: data freeze capture (snapshot or content-addressed references); certification block component with as-of stamp; render recipe recorder; regeneration verifier comparing outputs; certification registry with signer identity
- Provenance: proposed
- Complexity: very-high
- Priority: P2
- Commercial potential: Differentiating capability for regulated deliverables; supports the premium governance tier and professional-signer workflows.
- Testing and validation: Certify a report, mutate the underlying layers aggressively, regenerate from the frozen recipe and verify output identity against the certified version, confirming the verifier flags any recipe drift.

### T-044 - Self-describing export packages with lineage manifest

- Description: Exports optionally ship with a machine-readable manifest describing source layer versions, export parameters, CRS and transformation used, filter expressions, QC status and checksums of every file in the package, so recipients can verify integrity and reproduce the export. Lineage metadata standards such as ISO 19115 exist, but automatic per-export lineage manifests bundled with data packages are not established product behavior.
- User problem: Recipients receive data folders with no record of provenance, CRS decisions or whether files are complete and unmodified.
- Target user: Data custodian; recipient GIS team; archive manager; QA staff
- Dependencies: T-021; T-028; T-041; checksum library
- Required components: manifest schema (sources, parameters, CRS, checksums); checksum computation at package time; manifest validator for recipients; optional signature over the manifest; package layout convention
- Provenance: proposed
- Complexity: medium
- Priority: P2
- Commercial potential: Appeals to agencies and contractors exchanging contractually significant data; included in the governance tier.
- Testing and validation: Export a package and verify manifest checksums match all files, tamper one file and confirm validator failure, then reproduce the export from manifest parameters and compare outputs.

### T-045 - Cross-report dependency impact analysis

- Description: Builds a dependency graph from report and workflow definitions to the layers, services, schemas and templates they consume, and answers impact questions: which reports break if a layer schema changes, which templates a deprecated style affects and which deliverables reference a retired CRS. Dependency graph analysis exists in software tooling; surfacing it across a geospatial reporting estate is not established product behavior.
- User problem: Schema or service changes silently break dozens of standing reports that are only discovered when a scheduled run fails or a client complains.
- Target user: GIS manager; data steward; platform administrator; enterprise architect
- Dependencies: T-008; T-032; U-043; graph storage and query layer
- Required components: dependency extractor from layout, template and workflow definitions; graph store with node types (layer, schema, template, report); impact query API (forward and reverse); pre-change impact report generator; scheduled broken dependency scanner
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Enterprise governance capability that helps larger customers justify centralizing on the platform.
- Testing and validation: Create 10 reports over a shared layer, change the layer schema, run impact analysis and verify the affected report set matches ground truth, with the scheduled scanner raising the same list.

