# Department C: Topographic Surveying

55 features (target 55).

### C-001 - Field-to-finish linework automation

- Description: Converts coded field observations into 3D linework (edges of pavement, fences, tree lines, building footprints) using a feature code dictionary that defines layer, symbol, linetype, and connection rules. Supports numeric control codes for start, continue, close, and curve fitting as used in Carlson field-to-finish and Trimble and Topcon coding conventions. Produces review layers where ambiguous codes are flagged rather than silently drawn.
- User problem: Crews collect coded points but offices redraw linework manually, multiplying drafting hours.
- Target user: survey technicians, field crew chiefs, drafting staff
- Dependencies: code dictionary; B-019; CAD linework engine
- Required components: feature code dictionary with linework rules; connection code interpreter (start, continue, close, curve); flagged ambiguity review layer; dictionary import and sharing
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Survey offices pay because field-to-finish is the main lever on topographic drafting cost.
- Testing and validation: Dictionary-driven sample datasets drawn as expected; ambiguity flag tests; round-trip dictionary sharing between jobs.

### C-002 - Topo feature code dictionary management

- Description: Maintains shared code dictionaries with per-code geometry rules, attribute capture, and symbol mapping, versioned per project or office standard. Validates field coding against the dictionary at import and reports unknown or misused codes. Office, agency, and client dictionaries can coexist per job with defined precedence.
- User problem: Every crew codes slightly differently, and inconsistent codes break downstream linework and extraction.
- Target user: survey managers, CAD leads, agency standards staff
- Dependencies: C-001; standards templates
- Required components: dictionary editor with rules and attributes; versioning per project and office; import-time code validation report; multi-dictionary resolution per job
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Bundled with field-to-finish; agencies pay to enforce coding standards.
- Testing and validation: Dictionary validation catches seeded misuse; version merge behavior; multi-dictionary precedence tests.

### C-003 - Setup-based topo observation reduction

- Description: Reduces radial topo observations from recorded setups (backsight orientation, instrument height, atmospheric inputs) to coordinates and elevations, preserving setup lineage per point. Handles multiple setups per day, resections, and manual setups from notes. Flags points reduced from weak orientation so reviewers can trace questionable elevations.
- User problem: Topo points must trace back to their setup for QC, but reduced exports often lose that lineage.
- Target user: survey technicians, office reduction staff
- Dependencies: B-019; setup model; B-026
- Required components: setup and orientation resolution (backsight, resection); radial reduction to coordinates; setup lineage on every point; weak orientation flags
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Baseline reduction capability expected in all survey office software.
- Testing and validation: Reduction against instrument-computed coordinates on sample jobs; resection accuracy tests; lineage completeness audits.

### C-004 - Breakline capture and QA

- Description: Captures and validates 3D breaklines (edges, ridges, valleys, curb lines) checking for dangles, crossings, elevation reversals, and soft-versus-hard designation. Provides interactive repair (snap, extend, split, reverse) with immediate revalidation. Enforces flow direction rules where the surface must drain along a line.
- User problem: Bad breaklines corrupt surfaces in ways that only appear as strange contours far from the error.
- Target user: survey technicians, surface modelers, terrain editors
- Dependencies: 3D polyline model; surface triangulation
- Required components: breakline validation rules (dangle, crossing, reversal); soft and hard breakline designation; interactive repair tools; flow enforcement attributes
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Surface quality is a selling point for civil and survey users; breakline QA underpins it.
- Testing and validation: Seeded defects (dangles, crossings, reversals) detected exhaustively; repair operations verified by re-triangulation results.

### C-005 - Live surface preview during capture

- Description: Builds a provisional surface in the field controller as points and breaklines arrive, showing live contours and cut-fill to a reference so crews catch gaps and bad shots immediately. Supports offline mode with synchronization on reconnect. Live or near-live surface display exists in some field ecosystems; deeper QC feedback (coverage gap alerts, conflict detection) is the extension this feature carries.
- User problem: Crews discover holes and blunders back at the office when returning to the site is expensive.
- Target user: field crew chiefs, topo surveyors, hybrid ground and drone crews
- Dependencies: field surface engine; C-004; sync service
- Required components: incremental TIN builder on device; live contour and cut-fill display; coverage gap alerting; offline-first sync
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Crews pay through productivity on large topo and construction topo jobs.
- Testing and validation: Incremental build equivalence to batch triangulation; gap alert sensitivity tests; offline sync conflict resolution drills.

### C-006 - TIN surface construction

- Description: Builds triangulated surfaces from points, breaklines, boundaries (outer, hide, show), and mass points, with edge and triangle count reporting. Supports Delaunay triangulation with constraint enforcement and boundary clipping. Output feeds contours, analysis, and volumes as the project master surface.
- User problem: The master surface is the core artifact of topographic work and must combine all observation types correctly.
- Target user: survey technicians, surface modelers, civil designers
- Dependencies: triangulation kernel; C-004; boundary model
- Required components: Delaunay TIN builder with constraints; boundary and hide/show region handling; surface statistics (triangle and edge counts); master surface versioning
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Core capability every civil and survey user needs; foundation for most other terrain features.
- Testing and validation: Triangulation correctness on analytic point sets; constraint and boundary behavior tests; equivalence checks with reference TIN libraries.

### C-007 - Constrained triangulation controls

- Description: Controls how constraints behave in triangulation: enforced breaklines versus densified constraints, swap decisions at near-degenerate cases, maximum triangle aspect filters, and duplicate point tolerance. Exposes the tradeoffs (exact breakline fidelity versus triangle quality) that affect contours and volumes downstream.
- User problem: Default triangulation settings silently produce sliver triangles and contours that wiggle around breaklines.
- Target user: surface modelers, terrain QC staff
- Dependencies: C-006; triangulation kernel
- Required components: constraint enforcement modes; degeneracy and swap policy controls; triangle quality filters; duplicate point tolerance
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Professional surface builders pay attention to triangulation controls; distinguishes serious tools.
- Testing and validation: Near-degenerate case suites; visual and numeric contour comparisons across enforcement modes; sliver triangle incidence metrics.

### C-008 - Gridded DEM interpolation suite

- Description: Creates raster elevation grids from points and surfaces using inverse distance weighting, splines, and natural neighbor, with cell size, extent, and mask controls. Reports interpolation behavior at data gaps so users know where the grid is inferred rather than measured. Method choices match the interpolation families in QGIS, GRASS GIS, SAGA GIS, and Global Mapper.
- User problem: Users need predictable, documented interpolation rather than a single black-box gridding default.
- Target user: GIS analysts, terrain modelers, scientists
- Dependencies: interpolation library; grid raster store
- Required components: IDW, spline, and natural neighbor interpolators; cell size and mask controls; data gap reporting (distance to nearest observation); method comparison view
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Standard analysis capability across GIS and survey markets.
- Testing and validation: Interpolators against analytic surfaces with known values; leave-one-out cross-validation statistics reported per method; boundary behavior tests.

### C-009 - Geostatistical kriging and variogram modeling

- Description: Fits experimental variograms (spherical, exponential, gaussian models) and performs ordinary and universal kriging with kriging standard deviation output. Cross-validation reports per-point prediction errors guide model choice. Anisotropy and nugget handling follow geostatistical practice as implemented in SAGA GIS and R geostatistics libraries.
- User problem: Sparse or clustered spot data needs geostatistical interpolation with honest uncertainty, not IDW smoothing.
- Target user: geostatisticians, scientists, mine surveyors
- Dependencies: geostatistics library; C-008
- Required components: variogram estimation and model fitting; ordinary and universal kriging; kriging variance output; cross-validation reporting; anisotropy support
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Mining, environmental, and research users pay for defensible geostatistics.
- Testing and validation: Variogram fitting on published datasets; kriging results versus reference implementations within tolerance; variance calibration via simulation.

### C-010 - DEM grid management and resampling

- Description: Manages DEM grids: cell alignment to a target grid, resampling (nearest, bilinear, cubic), mosaicking multiple DEMs into one extent, and pyramid or overview generation. Reports resampling-induced elevation changes so users avoid artificial terrain smoothing. Handles very large grids with tiling under the hood, using GDAL-class infrastructure.
- User problem: Mixing DEMs of different cells and extents produces artifacts that contaminate analysis.
- Target user: GIS analysts, terrain data engineers
- Dependencies: GDAL; grid raster store
- Required components: grid alignment and snapping tools; resampling methods with change reporting; mosaicking with extent control; tiling engine for large grids
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Infrastructure-level capability everyone consumes; differentiates on handling of big data.
- Testing and validation: Resampling identity tests at matching grids; synthetic shift tests quantifying reported changes; large grid performance benchmarks.

### C-011 - Interactive TIN surface editing

- Description: Edits master surfaces directly: delete and move points, swap triangle edges, add or remove breaklines, delete triangles in artifacts, and paste surface patches, with full undo and audit trail. Editing propagates immediately to contours and analysis. Equivalent to surface editing in Civil 3D, Bentley OpenRoads, and Global Mapper.
- User problem: Real-world surfaces always contain artifacts (holes, spikes, wrong linework) that need surgical repair.
- Target user: surface modelers, terrain editors, survey technicians
- Dependencies: C-006; audit event log
- Required components: point move and delete with retriangulation; triangle operations (delete, swap); surface patch paste; undo and edit audit trail
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Daily-use capability for surface-heavy firms; quality of editing tools drives tool choice.
- Testing and validation: Edit operation correctness on seeded artifacts; audit trail completeness; propagation tests to contours and volumes.

### C-012 - Multi-source surface merge and paste

- Description: Combines surfaces from different sources (field topo, photogrammetry, LiDAR) by priority paste, feathered blending at seams, or region rules, with overlap conflict reporting. Preserves source attribution per cell or triangle. Typical use is updating an old survey area with new data while retaining the rest.
- User problem: Projects accumulate terrain data from different vintages and sensors that must be merged coherently.
- Target user: surface modelers, GIS analysts, project managers
- Dependencies: C-006; C-010
- Required components: priority paste rules; feathered seam blending; conflict and vintage reporting; source attribution layer
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Multi-phase infrastructure and mining projects pay for coherent data fusion.
- Testing and validation: Merge correctness on synthetic overlapping surfaces; feathering continuity (no elevation steps at seams); attribution integrity checks.

### C-013 - Elevation uncertainty modeling

- Description: Derives per-cell or per-region elevation uncertainty from check point residuals, point density, slope, and source quality, producing an uncertainty surface that accompanies the DEM. Analysis functions can consume it to mask or annotate low-confidence areas. Uncertainty surfaces are standard in scientific practice but absent from mainstream civil terrain tools, so integrated propagation is the proposed step.
- User problem: Terrain products look uniformly confident even where data is sparse or noisy, misleading design and analysis decisions.
- Target user: terrain data producers, scientists, QC reviewers
- Dependencies: check point data; C-010; statistics library
- Required components: uncertainty estimation model (density, slope, residuals); uncertainty raster output; confidence masking hooks for analysis functions; policy thresholds per product class
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Agencies and engineering firms with risk exposure pay for defensible uncertainty; research users adopt for honest products.
- Testing and validation: Uncertainty estimates calibrated against held-out check points on real projects; masking behavior tests; propagation to derived products verified.

### C-014 - Contour generation

- Description: Generates contours from TIN and raster surfaces at user intervals with minor, major, and intermediate classes, smoothing options, and boundary clipping. Supports index contour logic and supplemental contours in restricted flat areas where standard intervals hide detail. Output as 3D polylines with elevation attributes or raster-linked layers.
- User problem: Contours remain the lingua franca of terrain communication for plans, permits, and public review.
- Target user: survey drafting staff, engineers, planners
- Dependencies: C-006; C-008; contour tracing engine
- Required components: contour tracer for TIN and raster inputs; interval class management (minor, major, intermediate); smoothing controls; supplemental contour regions; 3D polyline output
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Universal deliverable capability; every terrain user needs contours.
- Testing and validation: Contour elevations verified by sampling along lines; TIN versus raster contour consistency checks; clipping and supplemental region tests.

### C-015 - Contour labeling and index system

- Description: Places inline contour labels with an automatic gap in the line, rotation along slope, and collision avoidance between labels and other annotation, with label density tied to output scale. Manages the index contour system (heavier lineweight and labels on every Nth intermediate contour). Handles closed contours and steep areas where labels must stack.
- User problem: Manual contour labeling is notoriously fiddly; poor labels make otherwise good maps unreadable.
- Target user: cartographic drafters, survey drafting staff
- Dependencies: C-014; label placement engine
- Required components: inline labeling with line breaking; slope-aligned rotation; collision avoidance rules; index contour emphasis with intermediate indexing rules; scale-dependent label density
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Directly reduces map production hours for drafting teams.
- Testing and validation: Label collision tests on dense contour sets; rotation correctness versus slope direction; closed contour and stacking cases.

### C-016 - Contour smoothing and generalization

- Description: Simplifies and smooths contours for smaller-scale output using tolerance-based line simplification, spline or Bezier smoothing, and minimum size filtering, preserving topological consistency so no crossings are introduced and elevation consistency is maintained. Supports scale-paired settings so 1:500 and 1:5000 products derive from one master surface.
- User problem: Raw contours are too dense and jagged for small-scale maps, and naive smoothing creates crossings and false features.
- Target user: cartographers, GIS analysts, map producers
- Dependencies: C-014; generalization algorithms
- Required components: tolerance-based simplification; spline and Bezier smoothing; crossing prevention checks; scale-paired generalization profiles
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Mapping agencies and multi-scale publishers pay; generalization quality differentiates map products.
- Testing and validation: Crossing detection on generalized sets (must be zero); area and length change reporting within policy; scale-pair regression on master surfaces.

### C-017 - Spot versus contour consistency QC

- Description: Scores agreement between surveyed spot elevations, breaklines, and generated contours, flagging contours that contradict nearby spots by more than tolerance and detecting self-intersections, dangling ends, and interval drift. Produces a review queue with map-linked issues and one-click navigation. Contour QC exists piecemeal in CAD tools; a unified scored review queue is the proposed integration.
- User problem: Contour errors are found by clients and reviewers instead of by the producer, damaging trust.
- Target user: surface QC staff, review engineers, survey office leads
- Dependencies: C-014; spot elevation data; rule engine
- Required components: spot-versus-contour residual scoring; topology checks (self-intersection, dangles); interval and index consistency checks; review queue with map navigation
- Provenance: proposed
- Complexity: medium
- Priority: P1
- Commercial potential: Firms whose deliverables face agency review pay to catch errors before submission.
- Testing and validation: Seeded contour defects (intersections, contradictions) detected with known-answer rates; false positive measurement on clean products; queue workflow usability trials.

### C-018 - Spot elevation queries

- Description: Queries elevation at any picked location from TIN, grid, or point sets, reporting the source surface, slope at the location, and nearest observation distance to distinguish measured from interpolated values. Batch queries along lines or over polygons produce tabular spot reports for plans and forms. Includes snapping to true survey points versus surface sampling.
- User problem: Plan reviewers and engineers constantly ask for elevations at specific spots and need to know whether the value is measured or inferred.
- Target user: engineers, plan reviewers, survey technicians
- Dependencies: C-006; C-008; point store
- Required components: interactive elevation query with source report; batch queries along lines and over polygons; nearest observation distance reporting; snap-to-point versus surface-sample distinction
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Everyday capability that builds trust in terrain products.
- Testing and validation: Query accuracy against analytic surfaces; source reporting correctness; batch output completeness.

### C-019 - Spot height network design and adaptive densification

- Description: Designs spot height networks from contours and terrain complexity: places spots at policy intervals on a grid, adds points where curvature and drainage divergence are high, and skips redundant locations in simple terrain, balancing a target count against terrain representativeness. Suggests field visit lists when existing data cannot meet the target. Adaptive densification driven by terrain structure is a proposed alternative to uniform spot grids.
- User problem: Uniform spot grids waste effort in flat areas and miss critical breaks in complex ones.
- Target user: national mapping staff, topo survey planners, GIS data producers
- Dependencies: C-014; C-023; sampling planner
- Required components: interval-based baseline network; curvature and drainage divergence scoring for densification; redundancy thinning in simple terrain; field visit task lists
- Provenance: proposed
- Complexity: medium
- Priority: P2
- Commercial potential: National mapping agencies and GIS data producers pay to hit spot height standards at lower cost.
- Testing and validation: Network representativeness metrics (terrain descriptive error) against uniform grids on benchmark DEMs; cost versus accuracy trade curves in pilot areas.

### C-020 - Slope analysis

- Description: Computes slope in degrees, percent, and ratio from grids or TINs with classification tables for plan requirements (buildable bands, erosion risk bands) and slope arrows or steepest-path depiction where needed. Handles edge effects at raster boundaries and reports the neighborhood method used. Core terrain analysis present in GRASS GIS, QGIS, SAGA GIS, and Global Mapper.
- User problem: Slope drives zoning compliance, erosion control, and constructability, and users need defensible classifications not just colored rasters.
- Target user: planners, engineers, geoscientists, erosion control specialists
- Dependencies: C-008; C-010
- Required components: slope computation (degrees, percent) with method metadata; classification table editor; edge effect handling; steepest path and arrow depiction
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Universal analysis capability across all terrain-consuming departments.
- Testing and validation: Slope values against analytic surfaces (planes, spheres); classification output correctness; method comparison across window sizes.

### C-021 - Aspect analysis

- Description: Computes aspect direction with proper handling of flat cells and north wraparound, classifies into directional sectors, and reports dominant aspect statistics per area. Supports solar and drainage interpretation contexts that consume aspect. Standard capability in GRASS r.slope.aspect, SAGA GIS, and QGIS.
- User problem: Naive aspect outputs break at flat areas and the 360-degree wraparound, corrupting sector statistics.
- Target user: planners, ecologists, solar analysts, geomorphologists
- Dependencies: C-020; C-008
- Required components: aspect computation with flat cell handling; sector classification (8 or 16 direction roses); dominant aspect statistics per region; wraparound-correct statistics
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Standard analysis bundled with terrain tools.
- Testing and validation: Aspect on synthetic cones and planes with known directions; flat area handling; sector statistic verification.

### C-022 - Hillshade and relief shading

- Description: Renders analytical hillshade with configurable sun azimuth and altitude, multi-directional shading that reduces directional bias, and normalization for consistent tone across mosaics. Supports shaded relief blending with hypsometric tints for production maps. Standard in GDAL dem tools, GRASS GIS, QGIS, and Global Mapper.
- User problem: Relief visualization communicates terrain instantly but default settings often wash out detail or bias direction.
- Target user: cartographers, GIS analysts, report authors
- Dependencies: C-008; rendering engine
- Required components: single and multi-directional hillshade renderer; sun geometry controls; mosaic tone normalization; hypsometric blend workflow
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Standard visualization capability; quality differences influence product perception.
- Testing and validation: Shade values against analytic surfaces with known normals; multi-directional bias reduction quantified on test DEMs; mosaic tone continuity checks.

### C-023 - Curvature analysis

- Description: Computes plan, profile, total, and tangential curvature with classification into convex and concave classes used for landform, soil, and erosion interpretation. Multiscale options analyze curvature across window sizes to separate feature scales. Implemented in SAGA GIS, GRASS morphometric modules, and WhiteboxTools.
- User problem: Curvature reveals drainage and stability behavior invisible in raw elevation but is misused without scale awareness.
- Target user: geomorphologists, soil scientists, engineers
- Dependencies: C-008; statistics library
- Required components: plan, profile, total, and tangential curvature computation; convex-concave classification; multiscale window options; no-data and edge handling
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Scientific and engineering analysis users pay; bundled value elsewhere.
- Testing and validation: Curvature on analytic surfaces (paraboloids) with closed-form values; multiscale behavior on synthetic feature sets.

### C-024 - Roughness and ruggedness indices

- Description: Computes terrain roughness measures including standard deviation of elevation, Riley ruggedness index, terrain ruggedness index, and vector ruggedness measure, at user window sizes. Outputs support trail difficulty, habitat, and geomorphology interpretations. Available in WhiteboxTools and SAGA GIS families.
- User problem: Elevation statistics alone misrepresent surface character; purpose-built roughness indices answer specific questions.
- Target user: geomorphologists, ecologists, trail and recreation planners
- Dependencies: C-008; statistics library
- Required components: roughness and ruggedness index set; window size controls; habitat and trail interpretation presets; batch computation per region
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Niche scientific demand; bundled with analysis suites.
- Testing and validation: Indices on synthetic surfaces with known roughness (stepped, corrugated); cross-index correlation sanity checks; window sensitivity reporting.

### C-025 - TPI landform classification

- Description: Computes Topographic Position Index at nested neighborhood scales and classifies landforms (ridge, upper slope, lower slope, valley) following TPI practice, with class table editing per landscape. Produces landform rasters usable for soil mapping, habitat, and landslide susceptibility contexts. TPI tools exist in WhiteboxTools and SAGA GIS workflows.
- User problem: Landform classes need scale-aware computation, and default single-scale TPI misclassifies broad ridges versus small knolls.
- Target user: soil scientists, ecologists, geomorphologists, hazard analysts
- Dependencies: C-008; C-023
- Required components: TPI computation at nested scales; editable landform classification tables; class area reporting; landscape preset profiles
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Government mapping and environmental consultants pay; scientific credibility feature.
- Testing and validation: Classification on synthetic landform mosaics with known classes; scale sensitivity documentation; expert-reviewed pilot classifications.

### C-026 - Multi-scale terrain analysis

- Description: Runs terrain parameters (slope, curvature, TPI, roughness) across user-defined window size series and reports how values stabilize or shift with scale, helping users pick analysis scales honestly. Produces multiscale parameter stacks and stability plots. Multiscale analysis exists in GRASS and SAGA research workflows; consolidated scale-selection tooling is the differentiator.
- User problem: Results change with neighborhood size and most tools hide that dependence, producing arbitrary outputs.
- Target user: geomorphologists, researchers, senior analysts
- Dependencies: C-020; C-023; C-025
- Required components: parameter computation across window series; scale stability plots and reports; multiscale raster stacks; scale recommendation from stability analysis
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Research-heavy users and agencies pay; strengthens scientific defensibility.
- Testing and validation: Scale series on synthetic multiscale surfaces where true scale is known; stability metric behavior; reproducibility of stacks.

### C-027 - Elevation band area tabulation

- Description: Tabulates areas and perimeters between elevation bands for a site or parcel set, following contour interval bands, producing the area-breakdown tables used in earthwork estimates, storage calculations, and permit forms. Handles curved boundaries and multiple surfaces (existing versus proposed). Equivalent to elevation analysis tables in Civil 3D and Global Mapper.
- User problem: Area-by-elevation tables are required in many permits and reservoir calculations but are built manually from contours.
- Target user: engineers, earthwork estimators, permit applicants
- Dependencies: C-006; B-008
- Required components: band definition editor (intervals, custom breaks); area and perimeter tabulation per band; multi-surface comparison tables; export to report formats
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Repeatedly needed in earthwork and storage workflows; bundled value.
- Testing and validation: Band areas against analytic shapes (truncated cones); multi-surface table consistency; boundary clipping correctness.

### C-028 - Geomorphometric feature extraction

- Description: Extracts linear terrain features (ridgelines, valley lines, channel heads, break-of-slope lines, knickpoints) from DEMs using curvature, flow, and profile heuristics, with manual refinement tools. Outputs vector layers attributed by feature type and confidence. Research tools and terrain packages offer partial extraction; a curated, editable pipeline for survey-grade topographic work is the hybrid contribution.
- User problem: Ridge, valley, and knickpoint features are digitized by hand from hillshades, slowly and inconsistently.
- Target user: geomorphologists, mappers, hazard analysts
- Dependencies: C-023; C-008; vector editing tools
- Required components: ridge and valley extraction heuristics; channel head and knickpoint detection; confidence attribution; manual refinement and splitting tools
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Mapping agencies and geomorphology researchers pay; hazard studies consume the outputs.
- Testing and validation: Extraction on benchmark catchments compared with expert-digitized references (overlap and omission metrics); refinement workflow usability; confidence calibration.

### C-029 - Terrain profile extraction

- Description: Extracts elevation profiles along arbitrary lines, alignments, or recorded paths, sampling TIN, grid, or multiple surfaces simultaneously with source attribution per sample. Supports offset profiles (parallel lines) for corridor context and export to section plotting. Native profile tools exist in QGIS (3.26 and later), Global Mapper, and Civil 3D.
- User problem: Profiles are needed constantly for routes, pipelines, and drainage checks and must be reproducible and source-attributed.
- Target user: engineers, planners, pipeline and route surveyors
- Dependencies: C-006; C-008; line geometry model
- Required components: profile sampler for TIN and raster surfaces; multi-surface simultaneous sampling; offset parallel profiles; profile export for plotting
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Universal daily capability; correctness builds trust.
- Testing and validation: Profile sampling against analytic surfaces; multi-surface attribution correctness; offset profile geometry checks.

### C-030 - Cross-section extraction at stations

- Description: Generates perpendicular cross sections at defined stations along an alignment, with configurable width, sampling interval, and cut or fill reporting against a comparison surface. Handles curved alignments with proper normal direction and stations at critical points such as high and low points. Equivalent to sample line workflows in Civil 3D and Bentley OpenRoads.
- User problem: Section-based review is the standard language of corridor design and checking, and manual section cutting is slow.
- Target user: corridor engineers, surveyors, reviewers
- Dependencies: alignment model; C-029
- Required components: station-based section generator; normal direction handling on curves; critical point stations (high, low); section versus surface comparison reporting
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Corridor and site teams pay as part of design-review tooling.
- Testing and validation: Section geometry on curved alignments verified analytically; critical station detection on synthetic profiles; width and interval compliance.

### C-031 - Multi-surface section overlay

- Description: Overlays existing ground, proposed design, and reference surfaces (utilities, limits, water) in one section view with cut and fill shading, superimposed sections from other alignments, and station-linked navigation from plan to section. This overlaying is standard in Civil 3D and OpenRoads section workflows.
- User problem: Reviewers need one place to see ground versus design versus conflicts, not separate exports stitched by hand.
- Target user: design reviewers, corridor engineers, utility coordinators
- Dependencies: C-030; rendering engine; utility layers
- Required components: multi-surface section rendering; cut-fill shading logic; superimposition from other alignments; plan-section linked navigation
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Design-review efficiency sells to engineering firms and agencies.
- Testing and validation: Overlay correctness on seeded surface differences; superimposition geometry tests; navigation link integrity.

### C-032 - Erosion and deposition hotspot ranking

- Description: Ranks landscape areas by erosion and deposition intensity from DEM differencing between epochs, aggregating volume change per cell neighborhood and scoring hotspots by magnitude, area, and proximity to assets (roads, streams). Produces a prioritized review list with map links rather than another undifferentiated change raster. Ranking on top of differencing is a proposed analysis layer.
- User problem: Change maps show millions of colored cells; nobody knows where to send the field crew first.
- Target user: geomorphologists, river managers, mine closure staff
- Dependencies: C-038; asset layers; statistics library
- Required components: neighborhood aggregation of change volume; hotspot scoring (magnitude, area, asset proximity); prioritized review list with map links; epoch pair management
- Provenance: proposed
- Complexity: medium
- Priority: P2
- Commercial potential: River, mine, and coastal managers pay for actionable prioritization after survey campaigns.
- Testing and validation: Ranking behavior on synthetic change fields with planted hotspots; asset proximity scoring correctness; field validation of top-ranked sites in pilot studies.

### C-033 - Cut and fill analysis

- Description: Computes cut and fill between existing ground and proposed surfaces, producing depth rasters with class bands, per-region volume summaries, and balance reports (total cut versus fill). Handles multi-phase designs where phased surfaces are compared to successive ground states. Standard in Civil 3D, Bentley OpenRoads, and Global Mapper workflows.
- User problem: Earthwork balance determines project cost and haul, and manual comparisons are slow and disputed.
- Target user: site civil engineers, earthwork estimators, contractors
- Dependencies: C-006; design surface model
- Required components: depth raster with class bands; per-region volume summaries; balance and off-haul reporting; multi-phase comparison
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Direct cost driver for site development; every civil user needs it.
- Testing and validation: Volumes against analytic solids with known prism volumes; phase comparison correctness; band classification checks.

### C-034 - Earthwork volume methods and reconciliation

- Description: Computes volumes by TIN prism, grid method, and end-area (sectional) methods with side-by-side reconciliation reports showing method differences and their causes (grid resolution, section interval). Lets users choose the method an agency mandates while understanding the spread between methods. Vendor tools report multiple methods (Civil 3D surfaces and sections); explicit reconciliation guidance is the added value.
- User problem: Different volume methods give different numbers and disputes arise when methods are mixed without documentation.
- Target user: earthwork estimators, DOT reviewers, contractors
- Dependencies: C-033; C-030
- Required components: TIN prism, grid, and end-area volume engines; method reconciliation report; sensitivity to resolution and interval; agency method presets
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Payment disputes on earthwork quantities make this a high-stakes capability for contractors and owners.
- Testing and validation: Analytic solids with closed-form volumes for each method; documented method spread on benchmark datasets; reconciliation report correctness.

### C-035 - Volume computation from contour-only data

- Description: Computes volumes and areas directly from contour datasets (historic surveys without surfaces) by building surfaces from contour lines with proper treatment of peaks, pits, and closed contours. Warns where contour-only interpolation is unreliable (flat areas, sparse contours) and reports confidence accordingly. Contour-based volume capability exists in some survey and GIS products; reliability grading and confidence reporting around contour-only sources is the hybrid contribution.
- User problem: Old surveys exist only as contours, and volume questions (landfill history, reservoir capacity) still need answers.
- Target user: environmental consultants, mine and landfill operators, reservoir engineers
- Dependencies: C-014; surface-from-contour builder
- Required components: surface builder from contours with closed contour handling; peak and pit inference; reliability warnings by terrain context; volume reporting with confidence notes
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Environmental liability and reservoir work pay; niche but recurring.
- Testing and validation: Volume-from-contours on surfaces degraded to contours and compared with surface-based truth; peak and pit handling cases; reliability warning behavior.

### C-036 - Stockpile volume measurement

- Description: Measures stockpile and excavation volumes by toe boundary selection (manual or semi-automatic detection at the slope break), base plane definition, and TIN or grid volume computation, with per-pile reporting and photography links. Designed for repeated measurement of the same piles over time. Capabilities of this type exist in Global Mapper, Virtual Surveyor, and Propeller workflows.
- User problem: Mines and aggregate operations bill and reconcile inventory by pile volumes measured repeatedly and quickly.
- Target user: mine surveyors, aggregate operations staff, waste facility managers
- Dependencies: C-006; C-037
- Required components: toe boundary tools (manual and slope-break assisted); base plane options (flat, fitted); per-pile volume registry over time; photography and evidence links
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Mines and aggregates pay because inventory accuracy translates directly to money.
- Testing and validation: Analytic pile shapes (cones, prisms) with known volumes; toe detection behavior on seeded slope breaks; time-series registry integrity.

### C-037 - Surface difference comparison

- Description: Differences any two surfaces (grid or TIN resampled to a common grid), producing elevation difference rasters with classification bands, statistics (mean, percentiles by region), and report-ready summaries. Handles shifted extents with overlap reporting. Raster math and dedicated comparison exist in Global Mapper and QGIS, and CloudCompare provides cloud-to-cloud comparison.
- User problem: Comparing surfaces across sensors and dates needs disciplined handling of extents and class bands to be meaningful.
- Target user: engineers, scientists, monitoring staff
- Dependencies: C-010; statistics library
- Required components: surface difference engine with common-grid resampling; classification band editor; regional statistics tables; overlap and coverage reporting
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Broad utility across engineering, mining, and environmental work.
- Testing and validation: Analytic surface pairs with known difference fields; band classification checks; extent overlap handling tests.

### C-038 - Topographic change detection between epochs

- Description: Detects and quantifies topographic change between survey epochs (dune migration, bluff retreat, quarry advance, floodplain scour) using DEM differencing with uncertainty thresholds and, where point clouds are available, cloud-to-cloud comparison methods such as M3C2 in CloudCompare. Produces change maps with significance masking and epoch metadata. Distinguishes real change from measurement noise using registration and uncertainty information.
- User problem: Raw differencing misrepresents noise as change, undermining monitoring conclusions.
- Target user: coastal and river scientists, mine surveyors, hazard monitors
- Dependencies: C-037; registration tools; C-013
- Required components: epoch registration and alignment; thresholded change maps with significance masking; cloud-to-cloud comparison option (M3C2); epoch metadata and provenance
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Monitoring programs (coasts, rivers, mines) pay for defensible change analysis.
- Testing and validation: Synthetic epoch pairs with imposed change and known noise; significance masking behavior; M3C2 comparison on reference cloud pairs.

### C-039 - Grading plan tools

- Description: Builds simple grading designs on surveyed ground: pads and platforms at target elevations, berms and swales from alignments and slopes, daylight lines where design slopes meet existing ground, and slope projections from edges. Produces the proposed surface plus graded-region annotations for plans. Equivalent to grading tools in Civil 3D, Bentley OpenRoads, and Carlson for site-scale work.
- User problem: Surveyors and site designers need to test grading concepts quickly against surveyed ground without full corridor modeling.
- Target user: site civil designers, surveyors doing site plans, land developers
- Dependencies: C-006; B-007; alignment model
- Required components: pad and platform grading; berm and swale generation from alignments and slopes; daylight line solver; slope projection from edges; proposed surface assembly
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Site development teams pay; grading speed affects design iterations.
- Testing and validation: Daylight solutions on analytic ground and slope pairs; pad and berm geometry checks; proposed surface continuity tests.

### C-040 - Grading optimization

- Description: Optimizes pad elevations and slope parameters to balance cut and fill, respect slope and elevation constraints, and minimize earthwork cost proxies, presenting solution alternatives with trade summaries. Constraint types include fixed elevations, slope ranges, drainage directions, and adjacency to existing features. Autodesk offers Grading Optimization for Civil 3D; an integrated open implementation is the platform opportunity.
- User problem: Manual grading iteration rarely reaches a balanced, compliant solution quickly on multi-pad sites.
- Target user: site civil engineers, land developers, mass grading contractors
- Dependencies: C-039; C-033; optimization solver
- Required components: parameterized grading model (pads, slopes, berms); constraint engine (elevations, slope ranges, drainage); objective functions (balance, cost proxy); alternative solution comparison
- Provenance: existing-industry
- Complexity: very-high
- Priority: P2
- Commercial potential: Developers and grading contractors pay because balanced designs save earthwork money.
- Testing and validation: Optimization on benchmark sites with known optimal or near-optimal solutions; constraint satisfaction verification; alternative comparison sanity checks.

### C-041 - Ground point classification

- Description: Classifies ground versus non-ground returns in LiDAR and image-derived point clouds using progressive TIN densification, morphological (PMF, SMRF), and cloth simulation (CSF) filters with parameter presets for terrain types (urban, forest, dune, quarry). Reports classification confidence and warnings where ground density is too low for reliable DEMs. Algorithms exist in LAStools, PDAL, and CloudCompare; curated presets and QC are the platform layer.
- User problem: Bare-earth extraction is the make-or-break step for LiDAR terrain products and defaults rarely fit all landscapes.
- Target user: LiDAR processors, terrain data producers, forestry and mining users
- Dependencies: point cloud store; PDAL or equivalent processing stack
- Required components: filter set (progressive TIN densification, PMF, SMRF, CSF) with parameters; terrain-type presets; classification confidence reporting; ground density adequacy checks
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: LiDAR production shops and agencies pay; terrain product quality depends on it.
- Testing and validation: Benchmark point clouds with reference ground classifications (accuracy reported per filter and preset); parameter sensitivity studies; failure case library.

### C-042 - DEM generation from point clouds

- Description: Rasterizes classified ground points into DEM grids with binning strategies (nearest, mean, inverse distance within cell), gap marking where no ground returns exist, and interpolation options to fill selectively. Preserves point density metadata per cell so downstream users know where the DEM is interpolated. Equivalent to las2dem and PDAL rasterization workflows.
- User problem: Turning clouds into DEMs without density metadata hides interpolated areas that later mislead analysis.
- Target user: LiDAR processors, GIS data producers
- Dependencies: C-041; C-010
- Required components: cell binning strategies; gap marking versus selective interpolation; per-cell density metadata; grid output with provenance
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Core production step for all LiDAR terrain work.
- Testing and validation: Rasterization against reference las2dem outputs; density metadata correctness; gap handling policy tests.

### C-043 - DTM, DSM, and nDSM product suite

- Description: Produces bare-earth DTM, first-return DSM, and normalized surface (nDSM, object height) products as a coherent set with consistent grids and metadata, including canopy height where vegetation dominates. Ensures product definitions (which returns, which classifications) are explicit per product. Standard production practice in national mapping and commercial terrain pipelines.
- User problem: Teams confuse DTM and DSM products, and inconsistent grids between them break height analysis.
- Target user: mapping agencies, forestry analysts, urban modelers
- Dependencies: C-041; C-042; raster math engine
- Required components: DTM, DSM, and nDSM generators with explicit return rules; consistent grid alignment across products; canopy height output; product definition metadata
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Agencies and analytics firms pay for standardized terrain product sets.
- Testing and validation: Product identity checks (nDSM equals DSM minus DTM within tolerance); return-rule compliance audits; grid alignment verification.

### C-044 - DEM void detection and filling

- Description: Detects voids and low-confidence areas in DEMs (water bodies, canopy shadows, sensor gaps) and fills them with selectable strategies: neighboring interpolation, secondary source filling (older DEM, national dataset), or marked exclusion, with fill provenance recorded per area. Reports fill extent statistics per product. Grid gap filling exists in SAGA GIS and WhiteboxTools; strategy management and provenance are the platform contribution.
- User problem: Voids are either left as holes that break analysis or filled invisibly with methods nobody documented.
- Target user: terrain data producers, agencies, hydrologists
- Dependencies: C-042; secondary data sources; fill algorithms
- Required components: void detection (no-data, low density, water masks); fill strategy selection per region; secondary source filling with vintage metadata; fill provenance raster and report
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Agencies producing seamless national DEMs pay; analysts benefit from documented fills.
- Testing and validation: Synthetic voids filled by each strategy with known truth; provenance completeness; secondary source vintage checks.

### C-045 - Hydrological conditioning

- Description: Conditions DEMs for drainage analysis by breaching or filling depressions (selectable deep breach versus fill, with maximum breach length controls), enforcing flow across flat areas, and carving where records require channels, following methods in WhiteboxTools, SAGA GIS, and ANUDEM practice. Reports modified cell counts and locations so users see where conditioning altered the terrain. Output feeds hydrology department flow modeling.
- User problem: Unconditioned DEMs trap flow in spurious sinks, invalidating watershed and drainage outputs.
- Target user: hydrologists, terrain data producers, stormwater engineers
- Dependencies: C-042; hydro conditioning algorithms
- Required components: breach and fill depression engines with policy controls; flat area flow enforcement; carving where evidence requires; modification report (cells changed, where)
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Agencies and engineering firms pay because conditioning quality determines hydrologic product validity.
- Testing and validation: Conditioning on benchmark DEMs with known depressions (breach versus fill behavior); flat enforcement correctness; modification reports verified.

### C-046 - Point density and coverage QC

- Description: Maps point density, first-versus-last return coverage, scan gap patterns, and overlap consistency across LiDAR or image-derived clouds, flagging areas below project density or quality requirements. Produces coverage reports per deliverable tile, the QC step national specifications require. Tools such as LAStools density images and lasoverlap support parts of this today.
- User problem: Coverage defects are found late by clients when tiles are rejected for density or gaps.
- Target user: LiDAR project managers, QC staff, acquisition contractors
- Dependencies: point cloud store; C-010
- Required components: density and coverage raster generation; gap and overlap pattern analysis; specification threshold checking per tile; coverage report export
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Acquisition and production contracts include QC gates; failing them costs real money.
- Testing and validation: Density maps against known synthetic distributions; threshold flagging correctness; tile report completeness.

### C-047 - LiDAR check-point accuracy assessment

- Description: Assesses vertical and horizontal accuracy of terrain products against surveyed check points, computing bias, RMSE, and distribution statistics per land cover class per ASPRS positional accuracy practice and national lidar specification expectations. Separates check point quality from product error and reports pass or fail per specification thresholds. QC modules in production software (for example LP360) cover parts of this.
- User problem: Deliverables must prove accuracy against specification classes, not just overall averages.
- Target user: QC managers, acquisition contractors, agency acceptance staff
- Dependencies: check point store; statistics library; C-043
- Required components: check point ingestion with land cover classes; bias and RMSE computation per class; specification threshold pass-fail reporting; independent check point separation rules
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Contract acceptance depends on it; QC firms and producers pay for clean assessment workflows.
- Testing and validation: Statistics against hand-computed references on sample check point sets; class separation rule tests; threshold reporting correctness.

### C-048 - Topo-to-control tie-in and residual reporting

- Description: Transforms new topographic surveys onto project control using recorded tie observations, reporting residuals at each control point and flagging weak or conflicting ties before data enters the project dataset. Maintains which control realization the topo data is expressed in. Prevents silent mis-registration between survey campaigns.
- User problem: Campaigns on the same site land on different datums or control realizations and misalign subtly.
- Target user: project surveyors, GIS integration staff, QC reviewers
- Dependencies: control registry; B-034; transformation engine
- Required components: tie observation ingestion; transformation computation with residual reporting; conflict flagging between campaigns; realization metadata on stored topo data
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Multi-visit infrastructure and monitoring sites pay; alignment failures cost rework.
- Testing and validation: Transformation on synthetic ties with known shifts; residual reporting correctness; campaign conflict detection tests.

### C-049 - Accuracy assessment per NSSDA and ASPRS workflow

- Description: Implements the NSSDA and ASPRS positional accuracy workflow for topographic data: check point distribution design by land cover and terrain, independence rules, computation of horizontal and vertical statistics, and reporting in the required statement formats. Guides non-specialists through a defensible assessment rather than ad hoc averaging. The standards are public; the guided workflow is the hybrid contribution.
- User problem: Accuracy statements are required for many deliverables and are often computed incorrectly or inconsistently.
- Target user: QC staff, mapping agencies, data producers
- Dependencies: C-047; standards documentation; check point store
- Required components: check point distribution planner; NSSDA and ASPRS statistic computation; standard statement generation; guidance and rule prompts per standard
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Data producers and agencies pay because contract acceptance hinges on correct accuracy statements.
- Testing and validation: Statistic computation against published worked examples; distribution planner rule compliance; statement format conformance checks.

### C-050 - Surface and contour export formats

- Description: Exports surfaces and contours in the formats downstream consumers require: LandXML surfaces, DXF and DWG 3D faces and polylines, GeoTIFF DEMs, and tiled raster products, with coordinate system and datum metadata embedded. Export profiles per client avoid repeated configuration. LandXML, DXF, and GeoTIFF handling exists across the market; profile management is the convenience layer.
- User problem: Every client wants a different format and manual exports are error-prone, especially with metadata.
- Target user: survey office staff, data managers, client deliverable teams
- Dependencies: LandXML writer; CAD and raster export engines; metadata service
- Required components: format exporters (LandXML surfaces, DXF 3D, GeoTIFF, tiled rasters); client export profiles; metadata embedding (CRS, datum, vintage); export validation report
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Deliverable flexibility is a purchase criterion for firms serving many clients.
- Testing and validation: Round-trip imports of exports in consuming applications; metadata presence checks; profile reuse behavior.

### C-051 - Automated breakline extraction from point clouds

- Description: Proposes breaklines from point clouds by detecting slope discontinuities and curvature extremes along inferred flow and ridge structure, then presents editable candidate lines with confidence for surveyor review rather than silently inserting them. Curvature and flow-based tracing exists in research tools; a reviewed, survey-grade proposal pipeline is the proposed step.
- User problem: Breakline capture is the most labor-intensive part of high-quality terrain modeling from clouds.
- Target user: LiDAR processors, terrain modelers, production leads
- Dependencies: C-041; C-023; C-028
- Required components: slope discontinuity detection; flow and ridge guided line tracing; candidate proposal with confidence and review interface; acceptance statistics per project
- Provenance: proposed
- Complexity: very-high
- Priority: P3
- Commercial potential: High-volume terrain producers pay when extraction labor drops; quality-sensitive firms pay for reviewed proposals.
- Testing and validation: Proposal quality measured against surveyed breaklines (positional and completeness metrics); human review acceptance rates; regression on benchmark scenes.

### C-052 - DEM tile edge matching QC

- Description: Checks adjacent DEM and contour tiles for edge continuity (elevation steps along shared edges, contour mismatch at boundaries, metadata conflicts) and guides correction by re-feathering or re-exporting problem tiles. Reports per-seam statistics across large tile sets. Edge matching is a known production task handled semi-manually today; systematic seam statistics and guided fixes are the hybrid value.
- User problem: Mosaicked products show visible seams and steps where adjacent tiles disagree.
- Target user: production leads, agencies assembling regional products, QC staff
- Dependencies: C-010; C-014; tile inventory
- Required components: seam elevation difference statistics; contour continuation checks at edges; metadata conflict detection; guided re-feather and re-export actions
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Agencies and producers of large tiled products pay; seam defects are visible embarrassments.
- Testing and validation: Seam detection on synthetic misaligned tiles with planted steps; contour continuation checks; guided fix workflow outcomes verified.

### C-053 - Uncertainty-aware contour and spot products

- Description: Publishes contours and spot heights that carry uncertainty behavior: dashed or suppressed contours where elevation uncertainty exceeds policy, spot heights with confidence codes, and product notes explaining where data is inferred. Consumes the uncertainty model (C-013) so cartographic output reflects data reality. Uncertainty-aware cartography is practiced in scientific products but absent in mainstream civil deliverables, making this a proposed product class.
- User problem: Clients treat every contour as equally reliable, and producers hide low-confidence areas by omission.
- Target user: mapping agencies, engineering firms, risk-exposed infrastructure owners
- Dependencies: C-013; C-014; C-019
- Required components: policy thresholds per product class; dashed and suppressed contour rendering; confidence-coded spot heights; product notes and metadata integration
- Provenance: proposed
- Complexity: medium
- Priority: P3
- Commercial potential: Risk-conscious owners and agencies pay for honest products; differentiates high-stakes deliverables.
- Testing and validation: Policy application tests across uncertainty ranges; rendering behavior verification; client comprehension trials on sample products.

### C-054 - Topographic template projects and standards

- Description: Ships template projects encoding local practice: layer and code standards, contour intervals by product, accuracy classes, breakline rules, and deliverable formats, instantiated per new job. Templates are versioned and inheritable (office, region, client) so practice stays consistent across crews. Templates exist as informal CAD standards; managed, enforced, and evolvable templates are the hybrid contribution.
- User problem: Each new job reinvents settings, and practice drifts between crews and years.
- Target user: survey managers, GIS standards staff, agencies
- Dependencies: C-002; template engine; C-049
- Required components: template library with inheritance (office, region, client); settings coverage (codes, intervals, accuracy classes, formats); template versioning and diffing; instantiation and drift reporting
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Multi-crew firms and agencies pay because consistency is their compliance and brand.
- Testing and validation: Template instantiation completeness (all settings applied); inheritance and override behavior; drift detection on jobs deviating from template.

### C-055 - Surface deliverable packaging with lineage

- Description: Assembles terrain deliverables (DTM, DSM, contours, spot reports, breaklines) as versioned packages with lineage metadata: source surveys, adjustment runs, void fills, conditioning steps, and QC results, exportable as a bundle clients can trust and audit. Rebuilds any package deterministically from recorded lineage. Packaging with full lineage is standard intent in national data programs but rare in commercial deliverables, making this the proposed contribution.
- User problem: Clients receive terrain files with no record of how they were made, so questions about quality cannot be answered later.
- Target user: data producers, agencies, engineering clients
- Dependencies: C-043; C-044; C-045; provenance store
- Required components: deliverable package assembler with versioning; lineage graph capture (sources, edits, fills, QC); deterministic rebuild from lineage; bundle export with metadata manifests
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Agencies and risk-exposed clients pay for auditable products; producers pay to reduce repeated explanation effort.
- Testing and validation: Rebuild determinism (byte-comparable outputs from the same lineage); lineage completeness audits; bundle integrity verification.

