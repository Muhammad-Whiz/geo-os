# Department H: Geology and Earth Sciences

45 features (target 45).

### H-001 - Geological formation polygon mapping

- Description: Digitize and edit formation, lithology and surficial unit polygons with shared-boundary topology so adjacent units never gap or overlap. Unit attributes carry map code, age, lithology and description links and follow national mapping conventions such as those published by the British Geological Survey. QGIS and ArcGIS Pro provide the digitizing baseline; GEO-OS adds geology-specific topology rules and unit validation on top.
- User problem: Geologists compiling formation maps from many sources in generic CAD or GIS tools fight sliver polygons, mismatched boundaries and inconsistent unit attributes.
- Target user: field geologists, geological survey mapping teams, engineering geologists
- Dependencies: H-009; H-010; QGIS; ArcGIS Pro; PostGIS
- Required components: shared-boundary topology engine; geology attribute templates; sliver and gap detection; unit code validator
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Geological surveys and mining companies pay because standards-compliant formation maps are statutory and contractual deliverables.
- Testing and validation: Import a published geological map dataset, re-draw two units, and verify topology violation reports and boundary snapping preserve shared vertices exactly.

### H-002 - Fault trace mapping with kinematic attributes

- Description: Map fault traces as directed polylines with dip direction, dip, sense of movement, activity class and confidence attributes. Hanging-wall and footwall sides are tagged so displacement and cross-section work stays consistent. The attribute model mirrors structural database practice in Move and geological survey fault registers.
- User problem: Fault data captured as plain lines loses kinematics and activity, forcing geologists to re-derive attributes when building sections or hazard layers.
- Target user: structural geologists, hazard mappers, mine geologists
- Dependencies: H-001; H-004; Move
- Required components: fault polyline schema; kinematic attribute editor; fault intersection checker; activity class vocabulary
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Geological surveys, hazard agencies and mining groups pay because fault attributes drive hazard, groundwater and resource decisions.
- Testing and validation: Load a survey fault dataset with known attributes and verify intersection detection and hanging-wall tagging round trip without loss.

### H-003 - Lineament extraction and editing

- Description: Detect candidate lineaments from DEM derivatives using hillshade stacks, curvature and directional filters, then edit them into fault, joint or fracture origin classes. PCI Geomatica offers automated lineament extraction and terrain packages such as WhiteboxTools supply the derivative rasters. Detection outputs are suggestion overlays that geologists confirm, not black-box results.
- User problem: Manual lineament mapping over large areas is slow and subjective, while fully automatic outputs are noisy and untrusted.
- Target user: exploration geologists, hydrogeologists, geological survey analysts
- Dependencies: DEM; H-002; PCI Geomatica; WhiteboxTools
- Required components: hillshade stack generator; directional filter bank; suggestion overlay editor; origin class attributes
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Mineral explorers and groundwater consultancies pay because fracture-zone hints focus fieldwork and drilling budgets.
- Testing and validation: Run extraction on a benchmark DEM with mapped faults and measure overlap between suggestions and the reference traces.

### H-004 - Strike and dip station capture

- Description: Capture bedding, foliation, joint and fault orientations as stations with dip, dip direction, precision and quality flags, or as oriented planes attached to mapped contacts. Handles planar and linear measurements and right-hand-rule conventions consistently. GeoSoft Target and Move manage orientation data this way, and FieldMove Clino captures it in the field.
- User problem: Orientation readings scattered in notebooks and spreadsheets lose their link to map features and break structural analysis downstream.
- Target user: structural geologists, mine geologists, field mapping teams
- Dependencies: H-002; H-006; H-039
- Required components: orientation station schema; measurement quality flags; azimuth convention handling; field app CSV import
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Mining and consulting geologists pay because orientation data is the foundation of structural and geotechnical work.
- Testing and validation: Import FieldMove Clino exports and synthetic stations, then verify dip and dip direction conversions and right-hand-rule consistency.

### H-005 - Geologic map structural symbology

- Description: Render strike and dip, overturned and horizontal bedding, lineations, fold axial traces and fault symbols from the FGDC Digital Cartographic Standard for Geologic Map Symbolization, with symbol rotation driven by measurement azimuth. Custom packs for national survey standards load beside the base set. Rotation updates automatically when orientation attributes change.
- User problem: Generic GIS symbol sets cannot express geologic map conventions, so teams hand-build symbols that break when data moves between projects.
- Target user: geological survey cartographers, field geologists, map editors
- Dependencies: H-004; H-002
- Required components: FGDC symbol library; rotation-by-attribute renderer; custom symbol pack loader; legend generation hooks
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Geological surveys pay to produce map products that meet national symbolization standards without custom development.
- Testing and validation: Render a test sheet of all symbol classes and compare against FGDC standard reference layouts.

### H-006 - Stereonet and structural statistics

- Description: Plot planes and lineations on equal-area and equal-angle stereonets with contouring, great circles, density maxima and eigenvalue summaries. Domains split by map selection so structural domains compare statistically. Allmendinger Stereonet and OpenStereo define the desktop workflow, and Move adds kinematic context.
- User problem: Structural analysis lives in separate stereonet apps disconnected from the map, so domain assignments drift out of date.
- Target user: structural geologists, geotechnical engineers, mining geologists
- Dependencies: H-004
- Required components: equal-area and equal-angle projection engine; Kamb contouring; eigenvector computation; map-selection domain subsets
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Mining geotechnical teams, surveys and academia pay because stereonet analysis is mandatory in structural reports.
- Testing and validation: Compare density contours and eigenvalues against Allmendinger Stereonet output for a shared synthetic dataset.

### H-007 - Rose diagrams and directional statistics

- Description: Generate rose diagrams for lineations, paleocurrent indicators, joint sets and lineament azimuths with configurable class widths and circular statistics such as vector mean and resultant length. RockWorks and GeoSoft Target produce rose diagrams for geoscience data. Each diagram stays linked to its map selection and refreshes when data changes.
- User problem: Directional summaries are rebuilt by hand in spreadsheets and silently go stale after map edits.
- Target user: sedimentologists, exploration geologists, structural analysts
- Dependencies: H-003; H-004
- Required components: rose diagram renderer; circular statistics engine; selection-linked refresh
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Sedimentology teams and exploration groups pay for defensible directional statistics in reports.
- Testing and validation: Validate vector means against published circular statistics examples and check refresh after selection edits.

### H-008 - Fold geometry analysis

- Description: Derive fold axial traces, hinge points and interlimb angles from mapped bedding orientations using beta and pi diagram methods, and classify folds by standard geometric classes. Move supports fold analysis and section balancing in the structural geology market. GEO-OS keeps axial traces linked to the bedding data that generated them.
- User problem: Fold geometry is inferred qualitatively on maps and rarely recomputed when new bedding data arrives.
- Target user: structural geologists, geological survey mappers, mining geologists
- Dependencies: H-004; H-006; Move
- Required components: axial trace solver; beta and pi diagram engine; fold classification vocabulary
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Surveys and structural consultancies pay because fold geometry feeds section balancing and ore-body geometry work.
- Testing and validation: Validate axial orientation outputs on textbook fold datasets with published solutions.

### H-009 - Rock classification schema management

- Description: Manage hierarchical lithology vocabularies based on published schemes such as the BGS Rock Classification Scheme with coded picklists for lithology, grain size, colour, alteration and weathering. Survey-specific extensions slot in without breaking the base hierarchy. Codes drive symbology, drillhole logs, legends and voxel models consistently.
- User problem: Teams improvise lithology codes in spreadsheets, so maps, logs and models cannot be joined reliably.
- Target user: geological survey data managers, mine geologists, database administrators
- Dependencies: H-001; H-011; H-020
- Required components: versioned vocabulary store; code lookup service; extension namespaces; survey dictionary import
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Surveys and mining companies pay to standardize vocabularies across offices and decades of data.
- Testing and validation: Import a BGS-derived vocabulary, apply extensions, and verify code resolution across map, log and voxel consumers.

### H-010 - Stratigraphic lexicon and timescale registry

- Description: Load and maintain the ICS International Chronostratigraphic Chart and national stratigraphic lexicons so units, borehole intervals and model layers reference formal age and hierarchy. Boundary alignment keeps sections, columns and maps consistent. Lexicon versions are tracked so historical products reproduce exactly.
- User problem: Age assignments drift between charts and lexicons, making cross-project correlation arguments hard to defend.
- Target user: stratigraphers, geological survey mappers, database managers
- Dependencies: H-009; H-022
- Required components: ICS chart store; unit-age mapping tables; lexicon version tracking
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Surveys and academia pay because formal stratigraphy underpins map credibility.
- Testing and validation: Load the current ICS chart and verify boundary alignment on a test project spanning Cambrian to Quaternary units.

### H-011 - Drillhole and borehole master database

- Description: Manage collar, survey, lithology, assay and intercept tables for drillholes and boreholes in one relational store with hole status, project linkage and coordinate metadata. acQuire, GeoSoft Target and RockWorks define the industry collar-survey-assay pattern; GEO-OS implements it inside the shared GIS database instead of a silo. Validators catch duplicate holes, depth gaps and coordinate errors at entry.
- User problem: Drillhole data lives in disconnected spreadsheets and proprietary databases that cannot be joined to maps and models cleanly.
- Target user: mine geologists, exploration database managers, hydrogeologists
- Dependencies: H-009; PostGIS; acQuire
- Required components: collar, survey, lithology and assay tables; hole lifecycle status; coordinate reprojection; integrity validators
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Mining companies, surveys and groundwater consultancies pay because drillhole data is their most expensive asset.
- Testing and validation: Load a multi-project synthetic hole dataset, inject duplicates and gaps, and confirm validators catch every injected fault.

### H-012 - Borehole desurvey and trajectory computation

- Description: Convert downhole survey azimuth-dip-depth records into 3D trajectories using minimum curvature, balanced tangential and tangential methods with per-hole method selection. Outputs depth-to-position lookups consumed by sections, fences and voxel models. RockWorks and Target implement these algorithms as industry standards.
- User problem: Wrong desurvey methods silently move holes tens of metres, corrupting sections and resource models.
- Target user: mine geologists, exploration database managers, drilling engineers
- Dependencies: H-011; H-015
- Required components: desurvey algorithm suite; method comparison report; trajectory QA checks
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Mining and drilling contractors pay because trajectory errors cost re-drills and model rework.
- Testing and validation: Recompute reference hole trajectories with each method and compare against RockWorks outputs for identical inputs.

### H-013 - Downhole log plotting

- Description: Plot lithology, assay, geotechnical and geophysical logs as strip logs and multi-page hole reports with depth scales, pattern fills and legends. Golden Software Strater and RockWorks are the reference tools for log presentation. GEO-OS plots from the same drillhole store used by maps and models so layouts never desynchronize.
- User problem: Log layouts built in office software go stale when the database updates, and reformatting burns geologist time.
- Target user: mine geologists, exploration reporting teams, hydrogeologists
- Dependencies: H-011; H-009
- Required components: strip log template engine; pattern fill library; batch hole plotting; legend builder
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Mining groups and consultancies pay because hole logs are contractual deliverables in exploration reporting.
- Testing and validation: Render a template on ten synthetic holes and verify depth alignment, pattern mapping and legend completeness.

### H-014 - Borehole geophysical log ingest (LAS)

- Description: Import LAS-format wireline logs such as gamma, resistivity, caliper and sonic with curve metadata and depth datum handling, and attach them to drillholes for composite display beside lithology. LAS from the Canadian Well Logging Society is the industry exchange standard. Multi-run merging handles overlapping depth intervals.
- User problem: Wireline logs arrive in LAS files that generic GIS ignores, so petrophysical context never reaches mapping and sections.
- Target user: hydrogeologists, mine geologists, petrophysicists
- Dependencies: H-011; H-013; LAS format
- Required components: LAS reader; curve unit dictionary; depth datum harmonization; multi-run merge
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Groundwater and mining consultants pay because geophysical logs constrain aquifer and rock property interpretation.
- Testing and validation: Parse a LAS 2.0 reference file and verify curve values, units and depth alignment against the source.

### H-015 - 3D drillhole scene rendering

- Description: Render drillholes in the 3D scene as tubes colored by lithology, grade or log values with interval picking, hole filtering and collar labeling. Leapfrog Geo and Micromine set the industry standard for drillhole visualization. GEO-OS renders from the live drillhole store so scene edits never fork from the data.
- User problem: Hole data exported between tools loses styling and filters, so every review meeting rebuilds the scene from scratch.
- Target user: mine geologists, resource geologists, groundwater modelers
- Dependencies: H-012; 3D scene engine
- Required components: tube renderer with level of detail; interval color rules; filter and query panel; collar and depth labeling
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Mining companies pay because 3D hole review drives drill targeting and resource sign-off.
- Testing and validation: Render 100 synthetic holes with attribute rules and verify interval picking returns correct depths and values.

### H-016 - Geological cross-section generation

- Description: Build map-anchored cross sections that cut map polygons and fault traces and project nearby drillhole logs onto the section plane with vertical exaggeration control. Interpreted contact and fault lines are drawn directly on sections while staying linked to map evidence. GeoSoft Target and RockWorks generate drillhole sections; GEO-OS keeps map, holes and interpretation in one section space.
- User problem: Sections drawn in CAD drift from the map and holes they claim to represent, undermining review credibility.
- Target user: consulting geologists, mine geologists, hydrogeologists
- Dependencies: H-001; H-002; H-011; H-012
- Required components: section plane editor; hole projection engine; on-section interpretation linework; section to map synchronization
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Mining, groundwater and engineering consultancies pay because sections are the core communication product of geology.
- Testing and validation: Cut a synthetic project with known geometry and verify projected hole positions and polygon intersections match analytic values.

### H-017 - Fence diagram assembly

- Description: Assemble multiple cross sections or panel diagrams into fence diagrams so subsurface geometry can be inspected from several directions at once. RockWorks provides fence diagrams for borehole data. Panels stay linked to the live section store and refresh when sections change.
- User problem: Fence diagrams rebuilt manually after every section edit introduce transcription errors.
- Target user: hydrogeologists, basin analysts, mine geologists
- Dependencies: H-016
- Required components: panel layout engine; panel linking to sections; refresh and versioning
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Consultancies pay because fence diagrams communicate basin or deposit architecture to non-specialists.
- Testing and validation: Build a three-panel fence from synthetic sections and verify panel alignment and refresh behavior.

### H-018 - Assisted stratigraphic correlation

- Description: Suggest correlation links between borehole intervals using depth, thickness, lithology and log-signature similarity, presenting candidates with evidence scores on sections for geologists to accept or reject. Manual correlation in sections is standard practice in RockWorks and Target; automated candidate suggestion with auditable scores is the proposed step. Accepted links build correlation surfaces directly.
- User problem: Correlating dozens of holes bed by bed takes weeks and the reasoning behind each link is rarely recorded.
- Target user: hydrogeologists, basin analysts, coal and sedimentary resource geologists
- Dependencies: H-011; H-014; H-016
- Required components: interval similarity scoring; candidate link overlay; accept and reject audit log; surface builder from links
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Groundwater and sedimentary basin studies would pay if correlation time drops measurably while experts keep final control.
- Testing and validation: Blind-test suggestion quality on a synthetic basin with known true correlations and measure acceptance rates and error cases.

### H-019 - Implicit geological surface modeling

- Description: Build geological contact and fault surfaces from scattered orientation and contact observations using implicit interpolation with live updates as data changes. Leapfrog Geo established implicit modeling commercially and GeoModeller applies it to gravity-integrated workflows. GEO-OS targets the same core capability backed by an open project store.
- User problem: Explicit surface digitizing cannot keep pace with drilling programs, so models lag behind data by weeks.
- Target user: resource geologists, mine geologists, groundwater modelers
- Dependencies: H-004; H-011; H-016; H-020; Leapfrog Geo
- Required components: RBF interpolation core; orientation-constrained solver; incremental model refresh; uncertainty hints
- Provenance: existing-industry
- Complexity: very-high
- Priority: P2
- Commercial potential: Mining companies pay directly for implicit modeling today because faster model turnaround de-risks drilling decisions.
- Testing and validation: Reconstruct a synthetic folded layer from sampled contact points and measure surface error against the analytic truth.

### H-020 - Subsurface voxel lithology modeling

- Description: Fill a 3D voxel grid between modeled surfaces and assign each voxel a dominant lithology with rules for thin beds and unresolved zones. RockWorks performs lithology voxel modeling for borehole data and Petrel operates voxel grids in reservoir workflows as a concept reference. Voxels export for downstream statistics and modeling.
- User problem: Between sections and surfaces there is no honest 3D representation of rock distribution for volume and property work.
- Target user: groundwater modelers, mine geologists, engineering geologists
- Dependencies: H-019; H-011; H-009
- Required components: voxel engine; lithology assignment rules; thin-bed handling; voxel statistics and export
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Mining and groundwater modelers pay because voxel models feed resource estimates and flow models.
- Testing and validation: Voxelize a synthetic three-layer basin and verify layer volumes match analytic volumes within tolerance.

### H-021 - Mining block model support

- Description: Import, visualize and query mining block models with grade and density attributes for resource work, keeping blocks alongside geological voxels in one scene. Datamine, Surpac and Micromine are the industry references for block models. GEO-OS treats blocks as a first-class viewing and filtering type rather than a mine-planning replacement.
- User problem: Block models live in mining software that geologists cannot cross-reference against maps and sections in review.
- Target user: resource geologists, mine planners, geological reviewers
- Dependencies: H-020; H-024
- Required components: block model reader; attribute filtering; grade shading; voxel and block co-registration
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Mining companies pay to review resource models against geology without swapping tools mid-meeting.
- Testing and validation: Load a reference block model file subset and verify block counts, grades and extents match the source report.

### H-022 - Stratigraphic column visualization

- Description: Draw lithostratigraphic and chronostratigraphic columns from unit tables with pattern fills, age axes aligned to the ICS chart and unconformity marks. RockWorks and TSCreator are the reference tools for column graphics. Columns bind to the same stratigraphic lexicon used by maps and holes.
- User problem: Stratigraphic columns are redrawn in drawing tools and diverge from the data they summarize.
- Target user: stratigraphers, sedimentologists, survey publication teams
- Dependencies: H-010; H-009; H-011
- Required components: column layout engine; pattern fill library; ICS time axis; unconformity notation
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Surveys and academia pay because columns appear in nearly every geological report and publication.
- Testing and validation: Generate a column from a synthetic unit table and verify age alignment and pattern assignment against the lexicon.

### H-023 - Measured section field logging

- Description: Record measured stratigraphic sections bed by bed in the field with facies codes, grain size, sedimentary structures and thickness, then render strip logs that slot directly into cross sections. Strip log software such as LogPlot exists for office plotting and field apps capture structural data separately. The hybrid step is keeping measured sections, maps and sections synchronized in one project store.
- User problem: Field-measured sections retyped into office software lose fidelity and never feed sections automatically.
- Target user: sedimentologists, basin analysts, field geologists
- Dependencies: H-004; H-013; H-016; H-022
- Required components: bed-level capture form; facies vocabulary; strip log renderer; thickness QA checks
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Sedimentology teams in energy and academia pay when field-to-section turnaround becomes hours instead of weeks.
- Testing and validation: Capture a synthetic 40-bed section, render it, and verify thickness totals and facies patterns match the input.

### H-024 - Geochemical sample database and mapping

- Description: Register soil, stream sediment, rock chip and water geochemistry samples with coordinates, media, method and lab results, and map them with class breaks, proportional symbols and media-specific legends. GeoSoft Target handles exploration geochemistry mapping and ioGAS adds deeper analysis. Detection limits and below-detection values are handled explicitly.
- User problem: Geochemistry spreadsheets lose detection limits and method context, so mapped anomalies are not reproducible.
- Target user: exploration geochemists, survey geochemical mapping teams
- Dependencies: H-011; H-040
- Required components: sample registry tables; lab result import mapping; class break symbology; detection limit handling
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Mineral explorers pay because geochemical mapping directs staking and drill targets.
- Testing and validation: Import a multi-element lab CSV with censored values and verify class breaks, symbols and detection flags.

### H-025 - Geochemical gridding and anomaly mapping

- Description: Grid scattered geochemical samples with IDW, kriging and minimum curvature, contour the results and flag threshold anomalies per element using percentile or population breaks. Golden Software Surfer is the reference gridding tool and Target grids geochemistry directly. Thresholds are saved as auditable parameters tied to each output.
- User problem: Anomaly thresholds chosen ad hoc in spreadsheets cannot be defended or reproduced in reviews.
- Target user: exploration geochemists, target generation teams
- Dependencies: H-024; Golden Software Surfer
- Required components: gridding adapters; threshold tools; anomaly polygon capture; parameter audit records
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Exploration teams pay because reproducible anomaly maps support tenement decisions and reporting.
- Testing and validation: Grid a reference dataset with three methods and verify contour consistency against Surfer output on identical parameters.

### H-026 - Multi-element geochemical analysis plots

- Description: Explore multi-element relationships with scatter plots, box plots, correlation matrices and ratio plots that stay linked to map selections so spatial element associations can be traced to individual samples. ioGAS is the industry reference for geochemical data analysis as a standalone package. GEO-OS integrates a lighter analysis layer with live map linkage.
- User problem: Element associations are examined in separate analytics software, so map and chart selections never inform each other.
- Target user: exploration geochemists, deposit modelers
- Dependencies: H-024
- Required components: linked chart engine; correlation matrix; ratio and normalization transforms; selection bus
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Exploration geochemists pay when pathfinder element patterns can be chased interactively during target reviews.
- Testing and validation: Select a map polygon and verify chart subsets update correctly on a synthetic multi-element dataset.

### H-027 - Mineral occurrence and prospect registry

- Description: Maintain a mineral occurrence and prospect register with commodity, mineralogy, host lithology, deposit type, work history and resource status, map-linked to geology and tenement context layers managed elsewhere in the platform. National geological surveys publish registers of this kind. GEO-OS provides the register as an editable, versioned dataset rather than a static publication.
- User problem: Occurrence knowledge sits in scanned reports and legacy databases that cannot be queried spatially.
- Target user: government geologists, exploration managers, mineral policy analysts
- Dependencies: H-001; H-011
- Required components: occurrence schema; commodity vocabulary; work history timeline; resource status fields
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Surveys, explorers and governments pay because occurrence registers underpin mineral policy and prospecting decisions.
- Testing and validation: Import a register extract, verify schema completion, and confirm timeline rendering for a multi-event occurrence.

### H-028 - Exploration program and grid design

- Description: Plan exploration campaigns as line grids, soil grids and drill programs over target geology, generating station layouts, sample numbering and progress tracking from field receipt to assay return. Survey grid design exists in Oasis montaj and program tracking in drillhole DBMS products like acQuire. GEO-OS combines design, tracking and map context in one workflow.
- User problem: Grid design, sample numbering and progress chasing live in three tools, so programs lose samples and duplicate numbers.
- Target user: exploration managers, field program coordinators, survey designers
- Dependencies: H-024; H-027; Oasis montaj
- Required components: grid line and station generator; sample numbering rules; progress dashboard; assay turnaround tracking
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Exploration managers pay to keep programs on schedule with auditable sample custody from grid to lab.
- Testing and validation: Generate a 50-line grid with numbering rules and simulate partial dispatch to verify progress states.

### H-029 - Geophysical raster overlay management

- Description: Register aeromagnetic, gravity, radiometric and electromagnetic rasters as georeferenced layers with units, acquisition metadata and pseudocolor legends tuned for geophysics, blended with geology vectors. Oasis montaj is the reference platform for geophysical grid handling. Metadata capture follows common grid delivery conventions.
- User problem: Geophysical grids arrive as bare GeoTIFFs without units or acquisition context, inviting misinterpretation.
- Target user: geophysicists, exploration geologists, survey data managers
- Dependencies: H-001; raster mosaic engine; GeoTIFF
- Required components: geophysics raster registry; pseudocolor legend templates; blend and hillshade combining; metadata forms
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Explorers and surveys pay because proper geophysics context changes interpretation outcomes.
- Testing and validation: Register sample magnetic and gravity grids and verify units, legends and blend rendering.

### H-030 - Geophysical grid filtering

- Description: Apply FFT-based filters to gridded geophysics including wavelength cuts, directional derivatives, upward and downward continuation and analytic signal. Oasis montaj implements this filter chain as standard geophysics processing. Filters run non-destructively so originals and derivatives coexist with provenance.
- User problem: Without continuation and derivative filters, interpreters cannot separate deep from shallow sources on grids.
- Target user: geophysicists, potential-field interpreters
- Dependencies: H-029
- Required components: FFT filter engine; filter presets; before and after comparison view
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Geophysical consultants pay because derivative maps are billable interpretation products.
- Testing and validation: Process a synthetic two-source magnetic grid and verify expected source separation after wavelength filtering.

### H-031 - Magnetic derivative mapping

- Description: Produce reduction-to-pole, vertical derivative and tilt derivative maps from total magnetic intensity grids so sources and edges interpret more cleanly. These derivatives are standard aeromagnetic interpretation products built on Oasis montaj and similar packages. Parameter provenance is stored with each derivative grid.
- User problem: Unreduced total magnetic intensity grids mislead source location at latitudes away from the magnetic pole.
- Target user: aeromagnetic interpreters, exploration geophysicists
- Dependencies: H-030
- Required components: reduction-to-pole transform; vertical derivative operators; tilt angle calculation; parameter provenance
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Aeromagnetic contractors and explorers pay because derivative grids are contracted deliverables.
- Testing and validation: Apply reduction-to-pole to a synthetic dipole grid at an off-pole inclination and verify source alignment recovers.

### H-032 - Gravity correction and anomaly mapping

- Description: Compute free-air and Bouguer anomaly grids from raw gravity readings with elevation, density and terrain correction parameters, then separate residual and regional fields for interpretation. Bouguer workflows are standard in gravity processing packages such as Oasis montaj and Intrepid. Correction parameters are recorded per campaign.
- User problem: Manual correction chains in spreadsheets are error-prone and undocumented.
- Target user: gravity survey geophysicists, basin analysts
- Dependencies: H-030; DEM; Intrepid
- Required components: correction pipeline tables; density parameter sets; terrain correction step; regional and residual separation tools
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Survey contractors pay because corrected anomaly grids are the contractual base product of gravity campaigns.
- Testing and validation: Correct synthetic readings with known parameters and verify anomaly values against hand calculations.

### H-033 - Seismic section geo-registration viewer

- Description: Load exported seismic section images or SEG-Y-derived rasters, georeference them by shotpoint coordinates and depths, and digitize horizon picks that project to map coordinates as lightweight interpretation hints. Full interpretation lives in Petrel-class platforms as a concept reference. GEO-OS proposes a lightweight map-linked section viewer for reconnaissance and integration with geological maps, not a seismic workstation replacement.
- User problem: Geologists without seismic workstations cannot even view or loosely georeference section exports against their maps.
- Target user: basin analysts, energy geologists, academic researchers
- Dependencies: H-029; H-001; SEG-Y
- Required components: section raster reader; shotpoint georeferencing; horizon pick digitizing; pick-to-map projection
- Provenance: proposed
- Complexity: high
- Priority: P3
- Commercial potential: Energy and basin-study teams might pay for a light integration layer, though demand beyond reconnaissance is unproven.
- Testing and validation: Georeference a synthetic section with known shotpoint geometry and verify pick projection error stays within tolerance.

### H-034 - Petrophysical property database

- Description: Store measured rock properties such as density, magnetic susceptibility, porosity, permeability and seismic velocity against samples, holes and map units, and propagate representative values to units and voxels for modeling and geophysical sanity checks. Petrophysical databases exist in industry packages and national repositories as separate systems. The hybrid step is unit-level propagation into maps and voxel models inside one project.
- User problem: Rock property measurements never reach the map units and voxels they should constrain.
- Target user: petrophysicists, geophysical modelers, groundwater modelers
- Dependencies: H-009; H-020; H-040
- Required components: property tables; per-unit statistics; unit and voxel assignment; measurement method metadata
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Mining and groundwater modelers pay because property assignment quality directly changes model outputs.
- Testing and validation: Assign synthetic densities to units, propagate to voxels, and verify weighted averages match source statistics.

### H-035 - Landslide inventory mapping

- Description: Record landslide events as points, lines and polygons with type such as slide, flow, fall and spread, plus date, volume class, trigger and damage notes, following inventory practice used by geological surveys. Multi-temporal layers separate event date from mapping date so inventories remain honest. Inventories feed susceptibility and hazard work.
- User problem: Landslide records scattered across reports and institutional memory cannot support susceptibility statistics.
- Target user: engineering geologists, road agencies, geological survey hazard teams
- Dependencies: H-001; H-038
- Required components: event schema; type vocabulary; multi-temporal event layers; source citation fields
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Geological surveys and road agencies pay because inventories are prerequisites for hazard zoning.
- Testing and validation: Enter a synthetic event set spanning all type classes and verify multi-temporal filtering and citation storage.

### H-036 - Landslide susceptibility modeling

- Description: Combine slope, aspect, lithology, land cover, distance-to-fault and rainfall proxies in weighted overlay and frequency ratio models to rate landslide susceptibility, validating against the inventory with standard success-rate statistics. SAGA GIS and WhiteboxTools supply the terrain derivatives and statistical susceptibility methods are established in research and survey practice. GEO-OS wraps the workflow with inventory-aware validation and map-grade outputs.
- User problem: Susceptibility maps are produced once in academic scripts and cannot be updated when the inventory grows.
- Target user: hazard mappers, planning agencies, road and rail asset managers
- Dependencies: H-035; H-041; H-009; DEM; SAGA GIS
- Required components: factor stack builder; weighted overlay and frequency ratio engines; validation metrics; class symbology
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Surveys, road and planning agencies pay because susceptibility maps steer land-use and maintenance budgets.
- Testing and validation: Run models on a published benchmark inventory region and compare success rates with reported reference results.

### H-037 - Rock slope kinematic screening

- Description: Test mapped discontinuity sets against slope face orientations for planar sliding, wedge and toppling potential using stereonet-based kinematic tests. Rocscience Dips is the reference tool for kinematic analysis in rock engineering. GEO-OS runs the same tests on mapped structure domains and attaches results to slope polygons on the map.
- User problem: Rock slope risk screening stays in separate rock mechanics software, disconnected from the mapped discontinuities it uses.
- Target user: rock slope engineers, highway geotechnical teams, mine engineers
- Dependencies: H-006; H-004; Rocscience Dips
- Required components: kinematic test engine; slope face orientation capture; result tagging on slope features; friction angle parameter sets
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Highway and mine geotechnical teams pay for defensible screening before expensive stability modeling.
- Testing and validation: Apply the tests to a synthetic discontinuity set with known kinematic outcomes and verify classifications.

### H-038 - Geological hazard notes workflow

- Description: Capture geological hazard observations such as crack opening, rockfall, spring emergence and subsidence as dated, photo-backed notes pinned to map features, with severity triage, verification status and notification hooks. No mainstream geological product treats hazard notes as first-class map objects with a review lifecycle. GEO-OS proposes this as connective tissue between field observation, susceptibility layers and hazard reporting.
- User problem: Hazard observations sit in email and notebooks, so recurring problems at the same feature are never linked over time.
- Target user: engineering geologists, road maintenance engineers, local government geotechnical staff
- Dependencies: H-035; H-036; H-039
- Required components: note schema with severity enum; verification workflow states; photo attachment store; notification hooks
- Provenance: proposed
- Complexity: medium
- Priority: P2
- Commercial potential: Road agencies and local governments would pay to manage recurring geohazards; adoption depends on field workflow fit.
- Testing and validation: Simulate a note lifecycle from field entry to verification and confirm state transitions and linkage history.

### H-039 - Outcrop photo and description registry

- Description: Register outcrops with geotagged photos, orientation metadata, exposure quality and description links so mapped contacts and faults point back to field evidence. Photo attachment to features exists in general GIS. The hybrid step is outcrop-specific structure such as photo-to-orientation pairing and exposure confidence that feeds strike and dip capture and mapping QA.
- User problem: Outcrop evidence lives on phones and cameras while the map claims interpretations nobody can verify in the office.
- Target user: field geologists, survey mappers, reviewers
- Dependencies: H-004; H-001
- Required components: photo store with EXIF geotag import; outcrop to photo linkage; exposure confidence attribute; description links
- Provenance: hybrid
- Complexity: low
- Priority: P1
- Commercial potential: Surveys and consultants pay because verifiable field evidence protects map and interpretation credibility.
- Testing and validation: Import a batch of geotagged photos, attach to synthetic outcrops, and verify pairing and confidence fields persist.

### H-040 - Physical sample registry with result linkage

- Description: Track physical samples from field collection through storage location to lab dispatch and result return, keeping sample IDs stable across geochemistry, petrophysical and assay tables. Laboratory LIMS systems own custody inside labs. The hybrid step is a map-side registry that keeps field context such as outcrop, hole interval and grid station attached to every sample.
- User problem: Sample identity breaks between field, storage and lab, so expensive results arrive unmatchable to their source.
- Target user: sample coordinators, exploration geochemists, research labs
- Dependencies: H-024; H-034; H-039
- Required components: sample lifecycle states; storage location tracking; dispatch manifest export; result join service
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Exploration and research groups pay because unmatched results are wasted money.
- Testing and validation: Simulate a 100-sample lifecycle with one mismatch injected and verify the join service surfaces it.

### H-041 - Terrain landform classification

- Description: Classify DEM cells into landform classes using multi-scale topographic position index, slope and relative relief, supporting geomorphological mapping of terraces, hillslopes, plains and escarpments. SAGA GIS and WhiteboxTools provide TPI-based landform classification as established tools. Class polygons consolidate for mapping use.
- User problem: Manual geomorphological mapping is slow and inconsistent between mappers.
- Target user: geomorphologists, hazard mappers, planning consultants
- Dependencies: DEM; H-001; SAGA GIS; WhiteboxTools
- Required components: multi-scale TPI classifier; class legend presets; polygon consolidation
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Surveys and planning consultancies pay because landform maps support hazard and siting studies.
- Testing and validation: Classify a benchmark DEM and compare class distributions against published SAGA results.

### H-042 - Geological volume computation

- Description: Compute volumes between geological surfaces or from voxel models, such as overburden thickness, unit volumes and tonnage from density values. Surfer and RockWorks compute grid volumes for surface stacks. GEO-OS extends to voxel aggregation with density weighting and audit trails.
- User problem: Volume estimates rebuilt in spreadsheets cannot be traced to the surfaces and densities used.
- Target user: mine planners, quarry operators, groundwater resource estimators
- Dependencies: H-019; H-020; H-034; Golden Software Surfer
- Required components: surface to surface integrator; voxel volume aggregation; density-weighted tonnage reports
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Mining and quarry operators pay because volume and tonnage numbers drive money directly.
- Testing and validation: Compute volumes for synthetic stacked surfaces with analytic answers and verify within tolerance.

### H-043 - GeoSciML data interchange

- Description: Import and export map units, structures and boreholes in GeoSciML, the OGC standard for geoscience data exchange, so survey datasets move between organizations without ad hoc conversions. GeoSciML is a published OGC standard with established schemas. Vocabulary binding maps local codes to standard terms on exchange.
- User problem: Every data exchange between surveys and partners becomes a bespoke mapping project.
- Target user: geological survey data managers, national data program staff
- Dependencies: H-001; H-002; H-011; H-009; QGIS
- Required components: GeoSciML schema mapper; schema validation; vocabulary binding tables
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Geological surveys pay because inter-organizational data exchange is mandated by national programs.
- Testing and validation: Round trip a sample dataset through GeoSciML export and import and verify feature and attribute fidelity.

### H-044 - Geological interpretation versioning and audit

- Description: Version geological interpretations such as contact lines, fault traces, section linework and correlation links with author, rationale and parent-data snapshots, and diff two interpretations to show what changed and why. Version control exists in software code and some GIS pipelines. No mainstream geology product gives interpretation linework first-class version history tied to evidence, which GEO-OS proposes.
- User problem: Reviewers cannot see why a contact moved or which data supported the previous interpretation.
- Target user: senior geologists, peer reviewers, due diligence teams
- Dependencies: H-001; H-016; H-018
- Required components: interpretation change store; diff visualization; rationale capture; rollback and branch views
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Surveys and mining groups would pay for defensible interpretation history in peer review and due diligence.
- Testing and validation: Edit a synthetic interpretation across three sessions and verify diffs, rationale retrieval and rollback.

### H-045 - Linked multi-view geology workspace

- Description: Open map, cross section, stereonet, stratigraphic column and 3D voxel views of the same project with two-way selection, so highlighting a formation lights up its voxels, section segments, column intervals and orientation populations together. Individual tools offer partial linked views such as Leapfrog scenes and Target sections. A unified workspace where every geology view co-selects is proposed.
- User problem: Geologists juggle five windows from different products and mentally reconcile selections across them.
- Target user: consulting geologists, review teams, educators
- Dependencies: H-001; H-006; H-015; H-016; H-020; H-022
- Required components: selection bus across views; view registry with live sync; co-highlight styling; session layout save
- Provenance: proposed
- Complexity: high
- Priority: P3
- Commercial potential: Training-heavy organizations and review teams would pay for reduced reconciliation effort; value scales with team size.
- Testing and validation: Co-select a unit across five linked views on a synthetic project and verify selection parity and latency.

