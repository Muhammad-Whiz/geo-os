# Department N: Oceanography and Coastal Geography

40 features (target 40).

### N-001 - Bathymetric survey data ingestion

- Description: Imports raw and processed depth soundings from single-beam echo sounders, multibeam systems and bathymetric lidar in formats such as XYZ text, BAG, GSF, LAS/LAZ and GeoTIFF. Includes coordinate system detection, sounding density statistics and initial screening for spikes and gross outliers. Mirrors the ingestion role that MB-System and CARIS-type hydrographic software play in survey workflows.
- User problem: Hydrographic survey data arrives in many vendor formats and analysts waste time on file conversion before any gridding or analysis can start.
- Target user: Hydrographic surveyor; marine geodesist; coastal engineer; port GIS analyst
- Dependencies: GDAL; MB-System (concept reference); GeoTIFF; OGC BAG format support; PostGIS point store
- Required components: format parsers for XYZ, GSF, BAG, LAS/LAZ; coordinate system detection via PROJ; sounding outlier pre-screen; staging database; CLI batch importer
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Hydrographic consultancies, port authorities and national hydrographic offices pay because survey ingestion is a daily bottleneck in every bathymetric project.
- Testing and validation: Round-trip import of sample XYZ, BAG and LAS bathymetric datasets; verify point counts, extents and datum metadata against the source files and report any silent drops.

### N-002 - Bathymetric gridding engine

- Description: Converts irregular depth soundings into regular grids using inverse distance weighting, natural neighbor, kriging and spline interpolation with configurable cell size and search radius. Provides interpolation diagnostics such as cross-validation residuals so users can compare methods before committing. Follows the conventions of GMT surface and Surfer gridding used across marine survey practice.
- User problem: Sounding clouds must become clean depth grids before contours, volume calculations or habitat analysis, and choosing the wrong interpolator silently distorts the seabed model.
- Target user: Hydrographic surveyor; coastal process scientist; dredging engineer
- Dependencies: N-001; GEBCO bathymetry grids; GDAL; numeric array core
- Required components: gridding kernels (IDW, natural neighbor, ordinary kriging, spline); cross-validation residual report; tile-parallel grid builder; GeoTIFF and NetCDF-CF grid export
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Dredging contractors, survey companies and research labs pay for defensible seabed models because volumes drive payment and engineering design.
- Testing and validation: Grid synthetic sounding sets generated from known surfaces; compare interpolation error metrics against GMT surface and Surfer outputs on the same inputs.

### N-003 - BAG read and write with uncertainty layers

- Description: Reads and writes Bathymetric Attributed Grid (BAG) files including depth, uncertainty and tracking list layers per the OGC BAG standard. Renders uncertainty-aware products where cell confidence drives symbology and lets users inspect the tracking list of resolved survey issues. Keeps deliverables interoperable with hydrographic office workflows.
- User problem: Hydrographic deliverables increasingly require uncertainty metadata, and losing it during GIS processing makes products non-compliant with survey standards.
- Target user: Hydrographic surveyor; national hydrographic office staff; marine GIS analyst
- Dependencies: N-001; OGC BAG standard; GDAL
- Required components: BAG reader and writer library; uncertainty layer renderer; tracking list viewer; XML metadata inspector
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Hydrographic offices and survey contractors pay because BAG is the interchange format they are contractually required to deliver.
- Testing and validation: Validate written BAG files against a reference implementation; confirm depth, uncertainty and tracking list content survive a full round trip.

### N-004 - Sounding-derived surface workflow (TIN and DEM)

- Description: Builds triangulated irregular networks and bare-earth DEMs from cleaned soundings, combining spike removal, datum correction and surface generation in one guided workflow. Supports breakline integration for channels and berths where linear features must be preserved exactly. Goes beyond generic TIN tools by keeping bathymetric QC state, datum and uncertainty attached to the surface throughout.
- User problem: Analysts juggle separate tools for cleaning, datum shift and surface building, and loose intermediate files break traceability between raw soundings and the final seabed model.
- Target user: Hydrographic surveyor; dredging project engineer; coastal modeler
- Dependencies: N-001; N-002; N-006; GDAL; PostGIS
- Required components: sounding QC filter chain; TIN builder with breaklines; DEM rasterizer; surface metadata sidecar; reversible workflow steps
- Provenance: hybrid
- Complexity: high
- Priority: P1
- Commercial potential: Dredging and marine construction firms pay for one traceable surface workflow because handoff errors between cleaning and surface steps are a known source of payment disputes.
- Testing and validation: Run end to end on a published sample survey; verify TIN-derived volumes against known cut and fill calculations within stated tolerance.

### N-005 - Hydrographic survey coverage and crossline QA

- Description: Checks that executed survey lines achieve the required coverage and crossline consistency, computing depth differences where crossing lines meet and flagging disagreements beyond tolerance. Produces coverage heatmaps of unsurveyed gaps against the plan. Automates QA steps that hydrographic software such as CARIS and QINSy perform in dedicated modules.
- User problem: Delivering a survey without quantified coverage and crossline agreement risks rejection by clients and hydrographic offices.
- Target user: Hydrographic surveyor; survey QA manager; port hydrographer
- Dependencies: N-001; N-002
- Required components: line coverage calculator; crossline difference statistics; tolerance flagging rules; gap heatmap layer; QA report generator
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Survey contractors pay because QA evidence is contractually required before survey acceptance and payment.
- Testing and validation: Run on synthetic crossed-line datasets with seeded depth discrepancies; confirm flagged differences match manually computed values.

### N-006 - Vertical datum transformation for depths

- Description: Converts bathymetric data between chart datums, tidal datums and ellipsoidal heights using transformation grids and tidal datum relationships, in the spirit of NOAA VDatum. Handles MSL, MLLW, LAT and GNSS ellipsoid relationships so depths from different eras and instruments can be combined safely. Logs the full transformation chain for auditability.
- User problem: Mixing soundings referenced to different vertical datums creates depth errors large enough to invalidate charts, volumes and clearance calculations.
- Target user: Hydrographic surveyor; coastal engineer; GIS data manager
- Dependencies: PROJ; NOAA VDatum (concept reference); tidal datum grids; N-018
- Required components: datum transformation grid loader; transformation chain logger; batch depth conversion; residual uncertainty estimator
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Ports, navies and survey firms pay because datum errors have legal and navigational safety consequences.
- Testing and validation: Transform a sample dataset between two datums and compare against VDatum-style reference outputs; verify the logged chain is complete and reproducible.

### N-007 - Chart-style depth contours and sounding selection

- Description: Generates depth contours with hydrographic conventions including smoothing, shoal-biased interpolation and automated sounding selection so products stay readable at chart scales. Supports safety-depth highlighting consistent with nautical charting practice. Complements the general cartography tools of Department D with marine-specific rules.
- User problem: Generic contour generators treat all contours equally and clutter nautical products, while manual sounding selection is slow and inconsistent between compilers.
- Target user: Marine cartographer; hydrographic office staff; port GIS analyst
- Dependencies: N-002; N-006; GDAL
- Required components: shoal-biased contour generator; sounding selection algorithm; safety depth styling; contour smoothing controls; label placement hooks
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Hydrographic offices and chart publishers pay because sounding selection is a skilled, labor-intensive step in every chart compilation.
- Testing and validation: Generate contours and selected soundings for a sample bay; compare selection density and shoal bias against manual chart drafts by an experienced compiler.

### N-008 - Seafloor classification from acoustic backscatter

- Description: Classifies seabed type from multibeam backscatter mosaics and terrain derivatives using supervised and unsupervised clustering, following approaches popularized by the ArcGIS Benthic Terrain Modeler toolbox and commercial acoustic classification products. Accepts training points from grab samples or video ground truth and exports class maps with per-class confidence. Terrain derivatives include slope, ruggedness and bathymetric position index.
- User problem: Seafloor maps are needed for habitat, engineering and cable routing, but turning backscatter and terrain into defensible substrate classes requires a chain of specialist steps few analysts can reproduce.
- Target user: Marine ecologist; benthic mapping scientist; offshore cable and wind site analyst
- Dependencies: N-002; N-001; machine learning stack (scikit-learn class); Benthic Terrain Modeler (concept reference)
- Required components: backscatter mosaic loader; terrain derivative calculator; supervised classifier with training sample manager; unsupervised clustering; class confidence layer export
- Provenance: hybrid
- Complexity: high
- Priority: P1
- Commercial potential: Offshore wind developers, cable route planners and environmental consultancies pay because substrate maps reduce ground-truth survey cost.
- Testing and validation: Classify a published backscatter dataset with known ground truth; report a confusion matrix and compare against Benthic Terrain Modeler results on the same derivatives.

### N-009 - Benthic habitat mapping with ground truth integration

- Description: Assembles substrate classes, imagery interpretation and point observations into standardized habitat units using classification schemes such as CMECS. Links photo and video logs to habitat polygons and extends classes between samples with predictive habitat models. Outputs habitat maps structured for regulatory submissions.
- User problem: Regulators expect habitat maps in recognized classification schemes, and scientists struggle to keep samples, imagery and class assignments traceable in one product.
- Target user: Marine ecologist; environmental consultant; MPA manager
- Dependencies: N-008; CMECS classification scheme; PostGIS; object storage for media
- Required components: habitat unit editor; classification scheme validator; media-to-polygon linkage; predictive habitat model wrapper; regulatory map template
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Environmental consultancies and government marine programs pay because habitat maps underpin permits and conservation planning.
- Testing and validation: Build a habitat map from a sample survey and run the CMECS structure validator; verify every unit carries scheme-compliant codes and linked evidence.

### N-010 - Satellite-derived bathymetry (SDB)

- Description: Estimates shallow-water depths from multispectral satellite imagery using band-ratio and physics-based methods, following the Stumpf ratio approach widely used in coral reef and clear-water coastal studies. Requires calibration points from soundings or tide-adjusted references and produces residual error maps alongside the depth raster. Complements acoustic surveys in shallow, hazardous or inaccessible zones.
- User problem: Acoustic surveying of vast shallow areas is slow and risky, while freely available satellite scenes hold unused depth information.
- Target user: Coastal scientist; charting agency analyst; reef manager; hydrographic survey planner
- Dependencies: N-002; Sentinel-2 and Landsat imagery; atmospheric correction tooling (ACOLITE concept); N-018
- Required components: band ratio SDB processor; physics-based SDB option; calibration point manager; residual error map; cloud and turbidity masking
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Charting agencies and reef programs pay to extend depth coverage at a fraction of acoustic survey cost in shallow water.
- Testing and validation: Derive depths for a documented test site and compare against published acoustic control points; report bias and RMSE honestly within stated method limits.

### N-011 - Shoreline extraction from imagery

- Description: Extracts instantaneous shorelines from optical imagery using water indices such as NDWI, MNDWI and AWEI with optional sub-pixel refinement and tide-state annotation per extraction date. Handles cloud shadow confusion and lets operators correct misclassified segments manually. Follows methods established in coastline mapping research and the DSAS data workflow.
- User problem: Erosion studies need consistent shorelines across years and sensors, and manual digitization is too slow for repeat mapping.
- Target user: Coastal geomorphologist; coastal planner; engineer assessing shoreline change
- Dependencies: Sentinel-2 and Landsat imagery; N-018; GDAL
- Required components: water index calculator; sub-pixel shoreline refiner; tide-state annotation; manual correction editor; shoreline export to time-series store
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Coastal management agencies pay because shoreline position time series feed legally relevant setback and erosion decisions.
- Testing and validation: Extract shorelines for a documented coast across multiple dates; compare against digitized reference lines and report mean positional difference.

### N-012 - Shoreline time-series store with lineage

- Description: Stores extracted and surveyed shoreline positions as versioned features with capture date, tide state, sensor and extraction method attached, structured as DSAS expects. Records lineage from raw scene to final line and supports merging survey-grade and image-derived lines under quality flags. Enables the repeatable analysis that erosion monitoring programs require.
- User problem: Shoreline analyses fall apart when line provenance, dates and methods are not recorded, making change rates impossible to defend.
- Target user: Coastal scientist; GIS analyst in a coastal agency; consultant
- Dependencies: N-011; PostGIS; USGS DSAS (concept reference)
- Required components: versioned shoreline table; lineage metadata model; quality flag schema; deduplication and harmonization tools
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Government coastal programs pay because defensible multi-decade shoreline records anchor policy, setback lines and litigation.
- Testing and validation: Load a multi-date shoreline dataset; verify lineage queries return complete source chains and that DSAS-compatible export matches its table expectations.

### N-013 - DSAS-style transect change analysis

- Description: Casts perpendicular transects along a baseline, intersects them with the shoreline time series and computes change statistics including end point rate, linear regression rate and weighted linear regression following the USGS DSAS methodology. Propagates uncertainty and ranks hotspots of erosion and accretion. Outputs transect layers joinable to land parcels and assets.
- User problem: Coastal managers must quantify erosion rates to set setbacks and prioritize protection, and hand-computed rates neither scale nor standardize.
- Target user: Coastal planner; geomorphologist; coastal engineer; asset owner
- Dependencies: N-012; USGS DSAS (concept reference); PostGIS
- Required components: baseline and transect generator; rate statistics engine (EPR, LRR, WLR); uncertainty propagation; hotspot ranking; parcel join tooling
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Coastal agencies and insurers pay because standardized erosion rates drive setbacks, insurance zones and capital works.
- Testing and validation: Reproduce published DSAS rates on a documented shoreline dataset and match the statistics within numerical tolerance.

### N-014 - Coastal vulnerability index computation

- Description: Computes coastal vulnerability indices by combining ranked variables such as geomorphology, shoreline change rate, elevation, wave exposure, tidal range and surge potential, following the CVI formulation established in USGS coastal vulnerability work. Weights are configurable and the sensitivity table exports with every run. Maps coast segments into vulnerability classes with full variable traceability.
- User problem: Decision makers need a transparent ranking of which coast segments are most vulnerable, not just a pile of raw hazard layers.
- Target user: Coastal zone manager; climate adaptation planner; municipal engineer
- Dependencies: N-013; N-015; N-017; raster algebra engine
- Required components: variable ranking schema; weighted index calculator; class mapping; sensitivity export; segment reporting
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Adaptation programs and local governments pay because CVI outputs justify and prioritize resilience funding.
- Testing and validation: Replicate a published CVI study for one region using the same variable ranks; confirm class boundaries match the reference method.

### N-015 - Storm surge exposure mapping

- Description: Maps population, buildings, infrastructure and land use exposed to modeled storm surge by intersecting surge polygons or water surfaces with asset layers. Imports surge results from models such as ADCIRC and SLOSH and from advisories, with a historical event library for comparison. Produces exposure summaries by administrative unit and asset category.
- User problem: Emergency planners and insurers need to know who and what lies inside potential surge zones before and during events.
- Target user: Emergency manager; coastal engineer; insurer; municipal planner
- Dependencies: surge model outputs (ADCIRC and SLOSH concepts); building footprint layers; PostGIS
- Required components: surge polygon importer; asset intersection engine; exposure summary tables; event library; scenario comparison view
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Emergency management agencies and insurers pay because surge exposure quantification supports drills, warnings and risk pricing.
- Testing and validation: Intersect a reference surge polygon with sample building data; reconcile exposed-unit counts against manual GIS measurement.

### N-016 - Sea level rise inundation scenarios

- Description: Generates inundation layers for user-selected sea level rise amounts and years using elevation-based methods with hydrologic connectivity enforcement, in the style of the NOAA Sea Level Rise Viewer. Uses vertical datum-aware elevation data and optional extreme water level offsets. Presents scenario comparison and affected-asset summaries for planning documents.
- User problem: Planners must communicate when and where rising seas affect roads, homes and infrastructure under different scenarios.
- Target user: Planner; climate adaptation staff; public works engineer
- Dependencies: high-resolution coastal DEMs; N-006; NOAA Sea Level Rise Viewer (concept reference)
- Required components: scenario inundation calculator; hydrologic connectivity enforcement; scenario comparison view; affected asset summaries; export for planning documents
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Municipalities and regional agencies pay to localize SLR planning that national viewers show only coarsely.
- Testing and validation: Reproduce NOAA-style inundation extents for a test county at fixed scenarios; check area agreement within stated method limits.

### N-017 - Beach profile survey analysis

- Description: Analyzes repeated beach cross-section surveys for elevation change, sand volume change above and below reference datums, and dune toe and berm feature movement. Accepts profiles from Emery rod, total station, RTK and GPS surveys and computes the metrics used in beach nourishment monitoring. Visualizes profiles as animated cross-sections per transect.
- User problem: Beach managers and nourishment designers need volume-based answers from repeated profiles, not raw line files.
- Target user: Coastal engineer; beach nourishment monitor; researcher
- Dependencies: N-001; N-006
- Required components: profile importer; common-datum profile alignment; volume change calculator; dune toe and berm feature extractor; cross-section animation
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Nourishment project owners and coastal districts pay because contractor payment and project performance depend on measured volume change.
- Testing and validation: Process repeated profiles of a synthetic beach with known volume change; confirm computed volumes match truth within tolerance.

### N-018 - Tide gauge data ingestion and harmonic analysis

- Description: Ingests tide gauge records from CSV, netCDF and sensor telemetry, performs quality control for gaps, spikes and datum jumps, and fits harmonic constituents using UTide-style least squares analysis. Produces tidal datums, prediction residuals and extreme water level context for coastal studies. Keeps station metadata and datum offsets organized per station.
- User problem: Tide records arrive fragmented and uncorrected, and analysts need reliable constituents and datums before any depth or flood work can proceed.
- Target user: Oceanographer; coastal engineer; hydrographic surveyor
- Dependencies: netCDF-CF; UTide (concept reference); time series store
- Required components: gauge record importer; QC rule engine; harmonic fit engine; residual explorer; station metadata registry
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Port authorities and coastal agencies pay because tidal datums and predictions underpin navigation, dredging and engineering design.
- Testing and validation: Fit constituents to a published gauge record and compare predicted heights and derived datums against the reference analysis.

### N-019 - Tidal correction of soundings and tidal zoning

- Description: Applies water level corrections to soundings using station records, tidal zoning or co-tidal correction surfaces so depths reduce to chart datum consistently across a survey. Flags zones where correction confidence degrades due to distance or phase differences between gauges. Integrates with hydrographic QA reporting.
- User problem: Uncorrected or wrongly zoned tide corrections introduce systematic depth bias that corrupts charts and volume calculations.
- Target user: Hydrographic surveyor; survey processor; port hydrographer
- Dependencies: N-018; N-001; N-006
- Required components: tidal zoning editor; correction application engine; confidence flagging; QC comparison against observed gauge; correction audit report
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Survey firms and hydrographic offices pay because soundings reduced to datum are a contractual deliverable.
- Testing and validation: Correct a sample survey with known gauge truth; verify residual statistics fall within the stated hydrographic order tolerance.

### N-020 - Tide prediction and gridded tidal datums

- Description: Generates tide predictions per station from fitted constituents and builds time-varying or datum conversion grids across a region where gauge coverage permits interpolation, extending the point prediction role of XTide to spatial products. Supports tide-aware scheduling windows for fieldwork and imagery acquisition. Exposes predictions through an API for other workflows.
- User problem: Field campaigns and image interpretation need expected water levels in advance, and point-only predictions do not cover wide work areas.
- Target user: Survey planner; coastal scientist; drone and vessel operators
- Dependencies: N-018; N-006
- Required components: constituent prediction engine; datum grid builder; low-tide window planner; prediction export API
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Survey companies and research campaigns pay to plan work windows that only exist at certain tide states.
- Testing and validation: Compare generated predictions against reference tide tables for validation stations across a full lunar month.

### N-021 - Sea surface temperature visualization and animation

- Description: Streams and renders SST raster time series from sources such as the Copernicus Marine Service, GHRSST products and ERDDAP servers, with temporal animation, front highlighting and region-of-interest statistics. Handles gap-filled multi-sensor merged products with visible provenance. Supports clipping to any user area and export for reports.
- User problem: Scientists and managers need to see how thermal patterns move over time against their own layers, not scroll through separate downloads and viewers.
- Target user: Oceanographer; fisheries scientist; marine heatwave analyst
- Dependencies: ERDDAP client; Copernicus Marine Service; GHRSST products; multidimensional raster store (Zarr or NetCDF)
- Required components: time-enabled raster renderer; animation controller; front highlighting; ROI statistics; GeoTIFF and video export
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Research institutions and fisheries agencies pay to integrate ocean conditions directly into their GIS workflows instead of external viewers.
- Testing and validation: Load a documented GHRSST subset via ERDDAP; verify pixel values against the source and confirm animation timeline correctness.

### N-022 - Ocean profile visualization (CTD and Argo)

- Description: Visualizes vertical profiles of temperature, salinity and derived variables from CTD casts and Argo floats, with multi-profile overlay, depth-time sections and interpolation onto analysis grids. Profiles join to their map locations so in-situ data sits beside remote sensing layers in one view. Exports section plots and quality flags.
- User problem: Profile data lives in scattered formats while map work happens in GIS, forcing constant context switching during analysis.
- Target user: Oceanographer; marine chemist; graduate researcher
- Dependencies: Argo netCDF format; N-021; multidimensional raster store
- Required components: profile importer for CTD and Argo data; profile overlay plotter; depth-time section builder; grid interpolation hook; quality flag editor
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Universities and marine institutes pay for tighter coupling between in-situ profiles and spatial analysis.
- Testing and validation: Import Argo float cycles; verify profile plots and sections reproduce the values held in the source netCDF files.

### N-023 - Ocean current visualization with particle advection

- Description: Renders current fields from model outputs as vectors, streamlines and animated particle advection over user layers, using time-enabled flow rendering similar to web viewers such as earth.nullschool. Imports current products from the Copernicus Marine Service and regional models and probes values along routes. Combines scientific fields with operational layers for planning work.
- User problem: Current patterns matter for spill response, larval connectivity and navigation planning, but flow visualization usually lives outside the GIS where the operational layers are.
- Target user: Oceanographer; spill responder; offshore operation planner
- Dependencies: N-021; Copernicus Marine Service; GPU-accelerated rendering
- Required components: current field importer; vector and streamline renderer; particle advection engine; route value probing; time animation controls
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Response organizations and offshore operators pay for flow context integrated directly with their response and planning layers.
- Testing and validation: Animate a documented current product; verify particle seeding stability, integration step behavior and value probing against the source grid.

### N-024 - Ocean color and chlorophyll analysis

- Description: Processes ocean color imagery to derive chlorophyll-a, turbidity and suspended sediment proxies using band ratio algorithms, following workflows established by SeaDAS and ACOLITE for coastal waters. Supports regional algorithm switching, in-situ match-up statistics and time-series extraction at sample points. Flags conditions where coastal optical complexity violates open-ocean algorithms.
- User problem: Coastal water quality and productivity monitoring needs repeated chlorophyll and turbidity maps, and raw imagery processing is a specialist pipeline most agencies cannot staff.
- Target user: Oceanographer; water quality manager; aquaculture analyst
- Dependencies: Sentinel-3 OLCI and MODIS imagery; SeaDAS and ACOLITE (concept references); N-022
- Required components: band ratio chlorophyll processor; regional algorithm registry; match-up statistics against in-situ samples; point time-series extractor; validity flagging
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Environmental agencies and aquaculture operators pay for routine water quality mapping without operating full remote sensing pipelines.
- Testing and validation: Derive chlorophyll for a documented coastal scene; compare against published match-up statistics and verify validity flags fire under known problem conditions.

### N-025 - Harmful algal bloom detection and monitoring

- Description: Detects and tracks bloom indicators from ocean color using cyanobacteria and chlorophyll anomaly approaches similar to the multi-agency CyAN program, with advisory-grade thresholds and event tracking. Adds shellfish bed and beach proximity context so advisories map to actual exposures. Maintains bloom event histories for seasonal trend review.
- User problem: Managers need early, location-specific awareness of developing blooms to protect shellfish operations and recreation.
- Target user: Public health official; aquaculture manager; water quality agency analyst
- Dependencies: N-024; CyAN program (concept reference); shellfish bed layers
- Required components: bloom index calculator; anomaly tracker; event history store; exposure proximity joins; advisory map export
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: State environmental and health agencies pay for localized bloom awareness that feeds advisory decisions.
- Testing and validation: Run detection over a season of imagery covering a documented bloom event; verify detected extent and timing against the published event record.

### N-026 - Marine spatial planning workbench

- Description: Provides layer stacks, zoning polygons, use compatibility matrices and scenario comparison for marine spatial planning, complementing participatory platforms such as SeaSketch with desktop-scale analysis. Evaluates proposed zones against co-use rules, existing permits and ecological layers and reports every conflict with its source layer. Packages stakeholder scenarios for review.
- User problem: Planners juggle ecological, industrial and regulatory layers across disconnected tools, making zoning trade-offs hard to quantify and defend.
- Target user: Marine spatial planner; coastal zone manager; offshore energy siting team
- Dependencies: PostGIS; N-027; permit registry layers
- Required components: zoning editor with rule schema; compatibility matrix engine; scenario conflict report; stakeholder package exporter; permit overlay integrator
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Government MSP programs and offshore developers pay to evaluate zoning proposals against constraints before public consultation.
- Testing and validation: Evaluate a draft zoning scenario with seeded rule conflicts; verify every violation is reported with layer provenance and nothing silently passes.

### N-027 - Marine protected area management and reporting

- Description: Manages MPA and closure boundaries with effective dates, regulation links and change history, and produces area statistics and compliance-relevant summaries. Handles boundary amendments over time so historical analyses use the boundaries in force at the time. Exports datasets in formats used by protected area registries.
- User problem: Protected area boundaries change and layer versions drift, causing enforcement and reporting to reference the wrong geometry.
- Target user: MPA manager; fisheries compliance officer; conservation NGO analyst
- Dependencies: PostGIS; protected area registry formats
- Required components: dated boundary versioning; regulation link store; area and habitat statistics; amendment workflow; registry format export
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Fisheries and conservation agencies pay because enforcement and statutory reporting depend on legally current boundaries.
- Testing and validation: Apply a boundary amendment sequence; verify point-in-time queries return the correct historical geometry and matching statistics.

### N-028 - Maritime boundary and EEZ management

- Description: Manages maritime limits and boundaries including territorial seas, contiguous zones and exclusive economic zones using geodesic calculations on the ellipsoid, consistent with reference datasets such as the VLIZ Maritime Boundaries Geodatabase. Supports envelope-of-arcs and equidistance line generation from baseline points for analysis and negotiation support. Distances and areas are computed geodesically, never planar.
- User problem: Maritime zone lines drawn with planar tools are measurably wrong at national scales, creating dispute and legal exposure.
- Target user: Maritime boundary advisor; hydrographic office analyst; legal geodesist
- Dependencies: geodesic library (GeographicLib concept); baseline feature store; VLIZ Maritime Boundaries Geodatabase (reference data)
- Required components: geodesic zone generator; equidistance line constructor; baseline manager; geodesic area and distance reports; boundary version store
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Hydrographic offices, foreign ministries and offshore regulators pay because boundary geometry carries direct legal weight.
- Testing and validation: Generate a territorial sea envelope from test baselines; verify geodesic distances against independent GeographicLib computations.

### N-029 - Baseline determination support

- Description: Digitizes and maintains normal and straight baselines with justification metadata, validates angular and distance constraints, and produces the low-water line references required for maritime limit construction. Keeps source chart and imagery lineage attached to every baseline segment. Feeds audited inputs to the zone construction tooling in N-028.
- User problem: Baseline decisions determine the extent of national jurisdiction, yet the supporting evidence and geometry sit scattered across old charts and documents.
- Target user: Maritime boundary team; hydrographic office; legal advisor
- Dependencies: N-011; N-028; historical chart store
- Required components: baseline digitizer with constraint checks; low-water line extractor from imagery; evidence linkage store; segment audit report
- Provenance: hybrid
- Complexity: high
- Priority: P3
- Commercial potential: National hydrographic and foreign affairs offices pay because documented baselines underpin sovereignty and jurisdiction claims.
- Testing and validation: Construct straight baselines on a test coast with constraint validation; confirm flagged violations and evidence links appear in the audit report.

### N-030 - AIS data ingestion and decoding

- Description: Decodes AIS messages from NMEA AIVDM streams and archived sources into vessel position tracks with MMSI, ship type, speed and course, following decoder conventions used in open AIS tooling and datasets such as OpenAIS. Handles time alignment, duplicate removal and gap detection. Stores tracks efficiently for density and route analysis at scale.
- User problem: Raw AIS feeds are high volume and cryptic, and analysts need clean vessel tracks before any traffic study is possible.
- Target user: Maritime traffic analyst; port planner; environmental regulator
- Dependencies: AIVDM decoder; OpenAIS datasets (concept reference); track storage (PostGIS or Parquet)
- Required components: AIVDM message parser; track assembler; gap and duplicate handler; vessel metadata joiner; bulk archive loader
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Ports, coast guards and researchers pay because clean AIS tracks underpin safety, security and environmental analyses.
- Testing and validation: Decode sample AIVDM capture files; verify decoded fields against published test vectors and run track continuity checks.

### N-031 - Vessel traffic density and route analysis

- Description: Builds vessel density heatmaps, dominant route extraction, speed distributions and port call statistics from AIS tracks, in the analysis space that commercial traffic viewers and MarineCadastre-style density products address. Correlates traffic with user layers such as habitats, cables and wind lease areas for impact assessment. Density grids export for planning and risk studies.
- User problem: Planners assessing anchoring impact, whale strike risk or cable exposure need quantified traffic patterns, not just live vessel maps.
- Target user: Marine planner; port authority analyst; offshore wind siting team; conservation scientist
- Dependencies: N-030; PostGIS; kernel density tooling
- Required components: density grid builder by class and period; route clustering; speed profile statistics; port call detector; layer correlation report
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: Offshore developers and ports pay for traffic evidence required in impact assessments and navigation safety studies.
- Testing and validation: Produce density grids from a sample month of AIS data; compare against published density patterns for the same area and verify class filtering.

### N-032 - Port and maritime infrastructure mapping

- Description: Maps and manages port assets including berths, quays, fenders, anchorages, fairways, turning basins and terminal storage with condition and operational attributes. Supports berth occupancy visualization and per-berth dredging depth references. Provides the infrastructure context layer for navigation, engineering and security work.
- User problem: Port engineering and operations teams need a current, dimensional model of assets, while CAD drawings and GIS layers drift apart.
- Target user: Port engineer; operations manager; port security and GIS staff
- Dependencies: PostGIS; DXF CAD import; N-006
- Required components: asset feature schema for port objects; CAD and survey import; berth occupancy view; depth reference integration; condition attribute tracking
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Port authorities pay to consolidate asset knowledge for maintenance planning, dredging contracts and security compliance.
- Testing and validation: Import a sample port CAD set; verify asset geometry, dimensions and berth depth references reconcile with survey records.

### N-033 - S-57 chart feature rendering

- Description: Reads S-57 electronic navigational chart data and renders features with S-52-consistent symbology alongside user data, going beyond the raw S-57 reading that GDAL and QGIS provide. Lets planners and responders see charted obstructions, soundings and aids together with operational layers. Supports feature queries and subset extraction rather than chart production.
- User problem: Operational marine GIS work needs the authoritative chart picture, but S-57 data is opaque to generic GIS renderers.
- Target user: Marine responder; port GIS staff; planner working near navigation channels
- Dependencies: S-57 data; S-52 symbology rules; GDAL S-57 driver (concept reference); OpenCPN (concept reference)
- Required components: S-57 reader; S-52 style renderer; feature query tools; subset export
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Response organizations and port GIS teams pay to see chart context inside their analysis environment.
- Testing and validation: Render sample S-57 cells; verify feature class completeness and symbology consistency against a reference chart display.

### N-034 - Mangrove extent mapping and change

- Description: Maps mangrove extent from optical and radar imagery with tidal-state masking and spectral thresholds, following methods used by the Global Mangrove Watch program. Produces epoch comparison layers, loss and gain attribution and area statistics by administrative unit. Supports local validation campaigns with field points.
- User problem: Blue carbon accounting and coastal protection planning require reliable mangrove extent change, and ad hoc mapping is inconsistent between studies.
- Target user: Blue carbon practitioner; coastal planner; conservation NGO analyst
- Dependencies: Sentinel-1 and Sentinel-2 imagery; Global Mangrove Watch (concept reference); N-018
- Required components: tidal state masker; mangrove spectral classifier; epoch change comparator; area and loss reporting; validation point workflow
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Carbon project developers and governments pay because extent change drives blue carbon credits and protection budgets.
- Testing and validation: Map mangrove extent for a documented delta across two epochs; compare change statistics against the reference program dataset.

### N-035 - Coral reef mapping and thermal stress

- Description: Maps reef extent and type from imagery and combines reef locations with thermal stress metrics such as Degree Heating Weeks in the manner of NOAA Coral Reef Watch. Supports bleaching risk overlays, exposure summaries per reef unit and post-event change review with imagery. Links survey observations to reef polygons.
- User problem: Reef managers must anticipate and document bleaching events, but reef geometry, thermal stress and field observations live in separate systems.
- Target user: Reef manager; marine park ranger; coral scientist
- Dependencies: NOAA Coral Reef Watch DHW (concept reference); N-024; reef polygon datasets
- Required components: reef extent mapper; DHW overlay engine; reef-unit exposure summaries; survey observation linker; event timeline view
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Marine park authorities and conservation programs pay for reef-specific risk views that support response and statutory reporting.
- Testing and validation: Overlay a documented bleaching event's DHW fields on test reef polygons; verify exposure rankings reproduce the published event narrative.

### N-036 - Coastal defense structure inventory and condition

- Description: Registers engineered coastal defenses such as seawalls, revetments, groins, breakwaters and levees with geometry, materials, design crest levels and standardized condition scores, turning the bespoke national defense datasets some countries maintain into a maintainable GIS workflow. Correlates condition with exposure from N-015 and erosion rates from N-013 to highlight degrading structures that protect high-value assets. Supports inspection scheduling and maintenance prioritization views.
- User problem: Owners of coastal defenses lack a unified spatial picture of what structures exist, their condition and what they protect, so maintenance money lands where attention is loudest rather than where risk is highest.
- Target user: Coastal asset manager; flood defense authority; municipal engineer
- Dependencies: N-013; N-015; PostGIS
- Required components: structure registry schema; condition scoring rubric; exposure correlation report; inspection scheduler; prioritization ranking view
- Provenance: proposed
- Complexity: medium
- Priority: P2
- Commercial potential: Coastal protection agencies and municipalities pay to target scarce maintenance budgets using defensible risk ranking.
- Testing and validation: Load a sample structure set with synthetic condition and exposure data; verify the prioritization ranking shifts correctly when inputs change.

### N-037 - Estuary and inlet morphodynamics analytics

- Description: Tracks morphological change in estuaries, inlets and deltas by differencing repeated bathymetric surfaces into erosion and deposition volumes per morphological unit, and computes inlet channel migration and shoal budget metrics. Summarizes seasonal and event-driven shifts to inform navigation and restoration decisions. This integrated form of analysis is common in research but missing as a productized tool.
- User problem: Estuary managers and dredgers need to know where sediment moves after storms and seasons, but each analysis is hand-built from scratch in different tools.
- Target user: Estuary manager; dredging engineer; restoration scientist
- Dependencies: N-002; N-004; N-017
- Required components: surface differencing engine; morphological unit segmentation; volume budget tables; channel migration metrics; event comparison reports
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Port and estuary authorities pay to anticipate shoaling and to validate the value of restoration and dredging actions.
- Testing and validation: Difference two synthetic bathymetries with known volume changes; verify per-unit budgets and migration metrics against ground truth.

### N-038 - Littoral sediment budget and drift analysis

- Description: Computes longshore sediment transport potential along shorelines from wave and shoreline data using established energy-flux formulations, and assembles sediment cells with inputs, outputs and bypass structures into a coherent budget ledger. Visualizes drift direction and budget deficits that explain persistent erosion hotspots. Research practice exists, but an integrated product for cell budgeting does not.
- User problem: Engineers repeatedly rebuild one-off sediment budget spreadsheets, and hotspots get armored without understanding the cell-wide cause.
- Target user: Coastal engineer; sediment manager; researcher
- Dependencies: N-013; N-017; wave climate data
- Required components: drift potential calculator; cell boundary editor; budget ledger per cell; structure bypass recorder; hotspot to budget linkage
- Provenance: proposed
- Complexity: high
- Priority: P3
- Commercial potential: Coastal districts and consultants pay for budget-grounded explanations before committing to expensive structures.
- Testing and validation: Build a synthetic two-cell coast with known drift inputs; verify computed budgets and deficit ranking against hand calculations.

### N-039 - Coastal wetland and salt marsh mapping and change

- Description: Maps tidal marsh and coastal wetland extent from imagery using spectral and elevation context, tracks marsh edge erosion and platform migration, and summarizes change by marsh unit. Supports restoration monitoring including vegetation cover classes and creek network change. Complements mangrove mapping for temperate coasts.
- User problem: Marsh restoration and living shoreline projects require repeatable extent and condition mapping that agencies can compare across years.
- Target user: Wetland scientist; restoration manager; coastal planner
- Dependencies: N-011; N-016; lidar elevation data
- Required components: marsh extent classifier; edge erosion tracker; vegetation class schema; creek network extractor; restoration monitoring reports
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Restoration programs and coastal agencies pay because funded projects require monitoring evidence.
- Testing and validation: Map marsh extent for a documented site across epochs; verify change metrics against published monitoring reports.

### N-040 - Marine pollution drift trajectory analysis

- Description: Runs forward and backward drift simulations for floating pollutants using current and wind fields with leeway properties by object type, in the model space of NOAA GNOME for oil spill response. Visualizes trajectory ensembles, time-of-arrival contours and source probability areas on operational maps. Supports sensitivity runs across wind and current uncertainties.
- User problem: Responders must estimate where spilled material came from and where it is going, and outside dedicated tools there is no drift capability attached to their GIS evidence.
- Target user: Spill responder; coast guard analyst; maritime safety investigator
- Dependencies: N-023; wind reanalysis data; NOAA GNOME (concept reference)
- Required components: leeway property library; trajectory ensemble simulator; backtracking source estimator; time-of-arrival renderer; sensitivity run manager
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Response agencies and port authorities pay for faster, evidence-integrated drift estimates during incidents and investigations.
- Testing and validation: Simulate drift in a synthetic current and wind field with analytic advection; verify ensemble trajectories match closed-form solutions.

