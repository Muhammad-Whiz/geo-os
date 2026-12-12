# Department M: Urban and Regional Planning

45 features (target 45).

### M-001 - Zoning district mapping and management

- Description: Maintain the authoritative zoning layer with district codes, sub-districts and boundary amendment history tied to ordinance effective dates. Cartographic standards per district code keep public maps consistent. ArcGIS Urban and municipal GIS practice are the reference pattern for zoning layers.
- User problem: Zoning maps drift from adopted ordinances, so staff answer public questions from stale screenshots.
- Target user: Municipal planners, zoning administrators, GIS analysts
- Dependencies: parcel polygon dataset; PostGIS
- Required components: zoning district schema with amendment history; district code cartography rules; effective date management; public map publishing hooks
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Municipalities pay because the zoning layer is legal communication, and errors create liability.
- Testing and validation: Topology check for gaps and overlaps on a synthetic jurisdiction; reconcile district codes against an adopted ordinance excerpt and confirm amendment dates sort correctly.

### M-002 - Planning parcel fabric and status tracking

- Description: Planning-side parcel layer with development status covering planned, application, approved, under construction and occupied stages, with case links, synchronized from cadastral sources rather than duplicating cadastre authority. Status views roll up to districts for reporting and monitoring.
- User problem: Planners track development status in spreadsheets detached from parcel geometry.
- Target user: Municipal planners, development monitoring staff
- Dependencies: parcel polygon dataset; PostGIS
- Required components: status attribute model; cadastre synchronization profile; case linkage tables; district rollup views
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Municipalities pay because parcel status is the basis of growth monitoring and permit workload planning.
- Testing and validation: Synchronize a synthetic parcel set with planted changes and verify status propagation and rollup counts; confirm synchronization never edits the cadastral source.

### M-003 - Overlay and special district mapping

- Description: Map overlay districts such as flood, heritage, transit-oriented development, airport influence and coastal zones, each carrying rule summaries and reference documents. Composite views show base zoning combined with applicable overlays per parcel.
- User problem: Staff manually cross-reference several PDF maps to know which overlay rules apply to a parcel.
- Target user: Municipal planners, permit technicians
- Dependencies: M-001; PostGIS
- Required components: overlay district schema; rule summary fields with document links; parcel overlay composite view; overlay boundary amendment tracking
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Municipalities pay because overlay answers speed permit intake and reduce errors.
- Testing and validation: Compose overlays on a synthetic parcel set and verify composite views list correct applicable overlays; confirm boundary edits keep history.

### M-004 - Zoning case and application spatial tracking

- Description: Track rezoning, variance and subdivision applications as spatial records with pipeline status, hearing dates and decision outcomes linked to affected parcels. Case maps and status views support commission agendas and public queries.
- User problem: Case status lives in permit software that is not connected to the map, so spatial context is lost.
- Target user: Zoning administrators, planning technicians, commission clerks
- Dependencies: M-001; M-002; PostGIS
- Required components: case schema with parcel links; pipeline status model; hearing calendar fields; case map and agenda exports
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Municipalities pay because case transparency reduces counter traffic and appeals confusion.
- Testing and validation: Create synthetic cases across pipeline stages and verify status flows, parcel links and agenda exports; confirm closed cases retain decision history.

### M-005 - Zoning capacity and buildout analysis

- Description: Compute theoretical buildout per parcel from district rules: allowable floor area, height envelopes and dwelling unit estimates, aggregated to districts and corridors. Capacity numbers support housing targets and infrastructure demand studies. ArcGIS Urban demonstrates this capability pattern for capacity analysis.
- User problem: Capacity claims are made without a repeatable calculation, so plan debates stall on numbers.
- Target user: City planners, housing analysts, urban economists
- Dependencies: M-001; M-002
- Required components: rule-based capacity calculator; unit estimate methods with documented assumptions; district and corridor aggregation; capacity comparison across plan scenarios
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Municipalities and consultancies pay because credible capacity numbers anchor housing policy.
- Testing and validation: Compute capacity for synthetic parcels under known rules and verify against hand calculations; vary rule inputs and confirm aggregation changes accordingly.

### M-006 - Planning land use inventory mapping

- Description: Maintain an observed land use layer, meaning what is on the ground, distinct from zoning, meaning what is allowed, coded to a municipal classification with parcel-level attribution. The inventory is the base for scenario planning, heat mapping and service analysis across this department.
- User problem: Zoning and actual use are conflated, so analyses mislead when a parcel is vacant or nonconforming.
- Target user: Municipal planners, GIS analysts, research staff
- Dependencies: orthoimages; parcel polygon dataset; PostGIS
- Required components: land use classification schema; parcel attribution editor; nonconforming use flags; inventory versioning
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Municipalities pay because every downstream planning analysis needs a trustworthy use layer.
- Testing and validation: Code a synthetic parcel sample against classification definitions and verify inter-coder agreement targets; confirm version snapshots separate inventory epochs.

### M-007 - Land use field verification workflow

- Description: Field workflow that assigns parcels or street segments to verifiers, captures observed use with photos and form-driven codes, and syncs results back into the inventory with verifier and date metadata. QA sampling re-checks a percentage of assignments.
- User problem: Inventory updates from desk interpretation alone accumulate silent errors.
- Target user: Planning technicians, field verification teams
- Dependencies: M-006; mobile data capture forms; PostGIS
- Required components: assignment and routing of verification tasks; form driven capture with photo evidence; sync and conflict resolution; QA re-check sampling
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Municipalities pay because verified inventories stand up in hearings and studies.
- Testing and validation: Run a synthetic verification round with planted disagreements and confirm sync, conflict flags and QA sampling statistics.

### M-008 - Vacant and underutilized land inventory

- Description: Identify vacant parcels and underbuilt parcels by comparing building footprint and improvement indicators against allowable envelope from capacity rules, categorized into redevelopment potential bands. Supports housing studies and infill strategies.
- User problem: Infill targets are set without knowing where land is actually available and underused.
- Target user: City planners, housing analysts, economic development staff
- Dependencies: M-006; M-005; building footprints; parcel attribute data
- Required components: vacancy detection rules; underbuilding ratio computation; potential band classification; site candidate lists with map views
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Municipalities and developers pay because site availability inventories drive infill programs.
- Testing and validation: Apply rules to synthetic parcels with planted vacancy and underbuilding cases and verify band assignments; confirm exclusion of protected and public parcels when configured.

### M-009 - Gridded population surface generation

- Description: Disaggregate census unit populations to a regular grid using dasymetric weights from building footprints or land cover, producing population rasters consistent across years. National products in the style of WorldPop and GHSL are concept references; the local version feeds service and exposure analysis at city scale.
- User problem: Choropleth census maps hide where people actually live inside large units.
- Target user: Planners, demographers, emergency planners
- Dependencies: census boundary and count data; building footprints or land cover rasters; PostGIS
- Required components: dasymetric weighting engine; grid resolution configuration; year consistent production runs; population raster publication
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Municipalities and agencies pay because grid population feeds siting, exposure and equity analyses.
- Testing and validation: Disaggregate synthetic census units with known per-building populations and verify grid sums preserve unit totals; check conservation under weight changes.

### M-010 - Dasymetric population density refinement and QC

- Description: Refine population grids with building volume and block structure priors, and QC results against known unit counts and occupancy samples. Output includes confidence layers showing where estimates are structure-based versus interpolated.
- User problem: Population grids look precise everywhere even where inputs are thin, misleading siting decisions.
- Target user: Demographers, GIS analysts, service planners
- Dependencies: M-009; building footprints
- Required components: building volume prior refinement; occupancy sample QC workflow; confidence raster output; error reporting by district
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Agencies pay because honest confidence layers prevent overconfident decisions.
- Testing and validation: Refine a synthetic grid with planted low-evidence zones and verify confidence downgrades there; compare refined totals against held-out known counts.

### M-011 - Multimodal isochrone generation

- Description: Generate walk, bike, transit and drive isochrones from points using valhalla/OSRM style routing engines with configurable speeds, penalties and time-of-day settings, over OSM data or agency networks. Batch runs cover facility sets for coverage and equity work.
- User problem: Straight-line buffers overstate access, and ad-hoc routing tools produce inconsistent results across studies.
- Target user: Transport planners, service planners, accessibility analysts
- Dependencies: valhalla/OSRM style routing engines; OSM data
- Required components: isochrone computation services; mode profile configuration; batch facility runner; isochrone polygon store with profile metadata
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Municipalities and agencies pay because consistent isochrones underpin service and transit decisions.
- Testing and validation: Compute isochrones on a synthetic grid network with known shortest path times and verify polygon extents against independent routing results for each mode.

### M-012 - Service area and catchment delineation

- Description: Delineate network-based service areas and catchments for facilities with mode, time or distance limits and barrier handling, as the shared catchment engine for school, health and infrastructure analyses. Custom limits and merge options support policy configurations.
- User problem: Catchments drawn as circles or ad hoc polygons make facility adequacy studies non-comparable.
- Target user: Service planners, school planners, facility managers
- Dependencies: M-011; valhalla/OSRM style routing engines
- Required components: network service area engine; policy limit configuration; barrier and restriction handling; catchment store with versioning
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Municipalities pay because one consistent catchment engine makes all adequacy studies comparable.
- Testing and validation: Delineate service areas on a synthetic network with a planted barrier and verify detour-aware extents and configured limits.

### M-013 - Public transport coverage and level-of-service mapping

- Description: Ingest GTFS feeds to map stops, route alignments, headways and walk-shed coverage by time-of-day, producing coverage gap views and frequency tiers for planning studies. Coverage metrics support route restructuring debates with evidence.
- User problem: Transit coverage is argued anecdotally because headway and walk-shed facts are not mapped.
- Target user: Transit planners, mobility analysts, city planners
- Dependencies: GTFS feeds; M-011; OSM data
- Required components: GTFS import and validation; walk-shed coverage computation per headway tier; coverage gap mapping; time-of-day service views
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Transit agencies and municipalities pay because coverage evidence guides route and frequency decisions.
- Testing and validation: Load a synthetic GTFS feed with planted frequency changes and verify headway tiers and coverage updates; validate feed error reporting.

### M-014 - Heat-aware pedestrian route ranking

- Description: Rank pedestrian routes between activity centers by combining distance, shade probability from tree canopy and building shadows, urban heat intensity surfaces and crossing burden, producing cooler route suggestions for summer conditions. Proposed because heat-aware routing exists mainly in research prototypes rather than operational planning tools.
- User problem: Pedestrian guidance ignores summer heat, although shade can change route choice materially.
- Target user: Pedestrian planners, public health analysts, city designers
- Dependencies: M-027; M-029; valhalla/OSRM style routing engines; tree canopy raster
- Required components: shade probability computation along edges; heat weighting on routing costs; crossing burden measure; route ranking outputs with map views
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Municipalities with heat action plans pay for shade-aware pedestrian tools in public health programs.
- Testing and validation: Rank routes on a synthetic network with planted shade and heat values and verify the cooler shaded route outranks an equally long hot route; confirm weights are configurable and documented.

### M-015 - Urban growth scenario modeling

- Description: Calibrate growth models of cellular automata and regression styles on historical urban footprints, then run policy and infrastructure scenarios to produce future footprint rasters with demand controls. SLEUTH style cellular automata models and UrbanFootprint are concept references for this practice.
- User problem: Growth debates run on intuition, with no calibrated model to compare policy options.
- Target user: Regional planners, foresight analysts, researchers
- Dependencies: historical urban footprint rasters; M-009; M-016
- Required components: calibration workflow against historical epochs; scenario driver configuration; demand allocation controls; future footprint raster outputs with uncertainty notes
- Provenance: existing-industry
- Complexity: very-high
- Priority: P2
- Commercial potential: Regional bodies and consultancies pay for scenario evidence in long-range plan cycles.
- Testing and validation: Calibrate on synthetic historical epochs with known transition rules and verify hindcast agreement metrics; confirm scenario outputs respect demand controls.

### M-016 - Scenario land use painting and comparison

- Description: Paint future land use on parcels or districts under plan scenarios and compute impact indicators per scenario: population housed, jobs capacity, open space change and infrastructure exposure. UrbanFootprint and ArcGIS Urban scenario tools are concept references for scenario painting workflows.
- User problem: Plan alternatives are compared qualitatively, so indicator differences are never quantified.
- Target user: Plan authors, scenario analysts, stakeholder facilitators
- Dependencies: M-001; M-006; M-009
- Required components: scenario painter on parcel and district layers; indicator computation pipeline; scenario version management; side-by-side comparison views
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Municipalities and consultancies pay because quantified alternatives survive public scrutiny.
- Testing and validation: Paint two synthetic scenarios and verify indicator deltas match hand-computed expectations from painted changes; confirm scenario versions remain immutable after comparison.

### M-017 - Public infrastructure gap analysis

- Description: Compare provision of parks, clinics, schools, libraries and fire facilities against population distribution and accessibility catchments, mapping deficit areas per standards adopted by the city. Results support capital improvement programming arguments with spatial evidence.
- User problem: Investment debates lack a shared map of where service deficits actually are.
- Target user: Capital planning staff, service department planners, council analysts
- Dependencies: M-009; M-012; facility point datasets
- Required components: facility provision standards configuration; deficit computation against population and catchments; deficit maps per service type; program scenario overlays
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Municipalities pay because deficit maps anchor capital budgets and grant applications.
- Testing and validation: Run gap analysis on synthetic facilities and population with planted deficits and verify flagged areas match the planted shortfalls under chosen standards.

### M-018 - Municipal base map stewardship

- Description: Curate the municipal base map: parcels, buildings, addresses, transport, water bodies and administrative boundaries with QA rules, change tracking and publication pipelines. OpenStreetMap-based tools and Osmose style QA are concept references for automated cross-checks against external data.
- User problem: Departments each maintain private base layers that disagree by meters and versions.
- Target user: Municipal GIS managers, base map editors, data stewards
- Dependencies: PostGIS; GeoServer or map tile service; OSM data
- Required components: base layer stewardship schema; QA rule set with Osmose style cross-checks; change tracking and blame views; publication pipelines to web services
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Municipalities pay because one trusted base map removes duplicated maintenance across departments.
- Testing and validation: Run the QA rule set over a synthetic base map with planted topology and attribution errors and verify detection; confirm publication snapshots are versioned.

### M-019 - Zoning rule conformance audit across parcel fabric

- Description: Automated scan of parcel geometry and attributes against machine-readable rules from M-043 covering minimum lot size, frontage, coverage and setback proxies, producing an exception queue for planners instead of case-by-case discovery. Proposed because city-wide conformance scanning against structured rules is rare in practice.
- User problem: Nonconforming lot patterns are found parcel by parcel only when problems surface.
- Target user: Zoning administrators, code enforcement planners
- Dependencies: M-043; M-001; M-002
- Required components: rule evaluation engine over parcel fabric; exception queue workflow with planner disposition; audit run versioning; trend reports of exceptions by district
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Municipalities pay because systematic conformance auditing catches issues before permit and legal costs.
- Testing and validation: Run the audit over synthetic parcels with planted violations of each rule type and verify detection, exception details and low false positives on conforming parcels.

### M-020 - 3D zoning envelope and FAR checking

- Description: Generate allowable building envelopes per parcel from setbacks, height limits and floor area ratio rules as 3D volumes, and test proposed massing geometry against the envelope with violation reporting by surface. CityEngine and ArcGIS Urban are reference implementations for rule-based 3D envelope work.
- User problem: Envelope compliance is checked visually in massing models and errors surface at permit stage.
- Target user: Development reviewers, urban designers, architects
- Dependencies: M-001; M-002; 3D scene tiles; building massing geometry
- Required components: rule to envelope generator; massing versus envelope intersection checks; violation surfaces by rule; reviewer report outputs
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Municipalities and developers pay because automated envelope checks cut permit iteration loops.
- Testing and validation: Generate envelopes from synthetic rules and verify volumes against hand-built envelopes; plant massing violations of each rule type and confirm detection surfaces.

### M-021 - Shadow impact analysis for proposed massing

- Description: Compute sun path aware shadow volumes for proposed buildings across representative design days, mapping affected parcels, open spaces and building facades with hourly shadow summaries. ArcGIS Pro shadow geoprocessing and MicroStation solar study workflows are reference patterns.
- User problem: Shadow concerns are raised at hearings without objective hourly evidence.
- Target user: Urban designers, development reviewers, community planners
- Dependencies: M-020; 3D scene tiles; sun position computations
- Required components: sun position and shadow volume engine; design day configuration; affected area mapping per hour; summary reporting per proposal
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Municipalities and developers pay because shadow evidence de-escalates hearings.
- Testing and validation: Compute shadows for a synthetic massing on a known date and location and verify shadow polygon extents against an independent solar library; confirm hourly summaries aggregate correctly.

### M-022 - Solar exposure and daylight potential mapping

- Description: Compute cumulative solar radiation on roofs and facades across the year to grade parcels for rooftop solar potential and daylight access, integrating DSM detail for shading context. Outputs feed energy planning conversations and solar program targeting.
- User problem: Solar programs target roofs by area alone, ignoring shading and orientation reality.
- Target user: Energy planners, sustainability officers, urban designers
- Dependencies: 3D scene tiles; DSM; radiation computation tooling
- Required components: radiation accumulation on roof and facade surfaces; parcel potential grading; shading context from DSM; program targeting layers
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Municipal energy programs pay because realistic potential maps improve program conversion rates.
- Testing and validation: Compute radiation on synthetic roofs with planted obstructions and verify reductions against an independent radiation model; confirm grading thresholds behave as configured.

### M-023 - Participatory mapping portal

- Description: Public web map where residents drop comment pins, sketch idea areas and answer structured questions per study area, with moderation queue and export into case files. Participation extent and coverage statistics inform outreach follow-ups.
- User problem: Public input arrives as scattered emails that cannot be mapped or counted per area.
- Target user: Public engagement teams, planners, communications staff
- Dependencies: M-018; web map application; comment store
- Required components: comment pin and sketch capture; structured question forms per study; moderation queue; participation coverage statistics and exports
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Municipalities pay because mapped participation improves engagement quality and audit trails.
- Testing and validation: Submit synthetic comments with duplicates and out-of-area pins and verify moderation, area assignment and coverage statistics; confirm exports carry full submission metadata.

### M-024 - Spatial scenario comparison for plan alternatives

- Description: Side-by-side maps and indicator tables for plan alternatives across land use, density and transport layers, with publishing of the preferred draft for public review. ArcGIS Urban scenario comparison is the reference pattern for alternatives workflows.
- User problem: Alternatives are presented as separate PDFs that are hard to compare fairly.
- Target user: Plan authors, commissions, engagement teams
- Dependencies: M-016; M-009; M-013
- Required components: alternative side-by-side views; indicator tables aligned to scenario layers; preferred draft publishing workflow; public review layer toggles
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Municipalities pay because fair comparison materials speed plan adoption.
- Testing and validation: Publish two synthetic alternatives and verify view parity, indicator table alignment and that draft publishing locks layer versions.

### M-025 - Master plan synthesis mapping

- Description: Assemble adopted master plan layers covering proposed land use, road hierarchy, open space networks, phasing and priority areas, then map conformance of current development against plan targets over time. The synthesis becomes the shared reference for capital programming and development review.
- User problem: Master plans are documents with map plates that nobody can query against actual growth.
- Target user: Chief planners, capital programmers, development reviewers
- Dependencies: M-001; M-006; M-016
- Required components: plan layer synthesis schema; phasing and priority area attributes; conformance tracking views; plan versus observed comparison maps
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Municipalities pay because queryable plans get used instead of shelved.
- Testing and validation: Load a synthetic adopted plan and observed development and verify conformance indicators and comparison maps against planted matches and mismatches.

### M-026 - Parcel subdivision and consolidation feasibility mapping

- Description: Test subdivision and consolidation options against minimum lot size, frontage and access rules with candidate lot layout geometry for feasibility review, clearly scoped as planning feasibility rather than legal survey. Outcome summaries support developer pre-applications and city negotiations.
- User problem: Feasibility of assembling or splitting parcels is judged by eye before expensive surveys.
- Target user: Development planners, subdivision reviewers, developers
- Dependencies: M-002; M-001
- Required components: rule based lot layout candidate generator; frontage and access checks; feasibility summary outputs; pre-application review views
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Municipalities and developers pay because early feasibility saves application cycles.
- Testing and validation: Generate candidate lots on synthetic parent parcels under known rules and verify rule conformance of layouts and correct failure reporting on infeasible configurations.

### M-027 - Urban heat island mapping

- Description: Map land surface temperature from thermal satellite passes related to land cover density and impervious fraction, producing block-level heat exposure surfaces and hotspot rankings. Landsat class thermal imagery is the workhorse; Envi-met is a concept reference for microscale physics beyond this mapping scope.
- User problem: Heat mitigation is targeted by anecdote because block-level exposure is not mapped.
- Target user: Climate planners, public health analysts, urban foresters
- Dependencies: thermal satellite imagery of Landsat class; land cover rasters; M-009
- Required components: thermal image ingest and calibration workflow; surface temperature to block aggregation; hotspot ranking views; exposure and population overlay
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Municipalities pay because heat maps justify canopy and cool-roof programs and grants.
- Testing and validation: Process synthetic thermal rasters with known temperature patterns and verify calibration and block aggregation; confirm hotspot ranking matches planted extremes.

### M-028 - Walkability index computation

- Description: Compute network based walkability metrics per block group: intersection density, block length distributions, mixed use entropy from the land use inventory and transit proximity, combined into a configurable composite index. GeoDa is a concept reference for spatial clustering of results to find coherent walkability regions.
- User problem: Walkability claims are qualitative, so capital and policy choices lack comparable numbers.
- Target user: Transport planners, public health analysts, urban designers
- Dependencies: OSM data; M-013; M-006; spatial statistics library such as GeoDa
- Required components: metric computation per block group; entropy and network measures; composite index configuration; clustering and outlier review
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Municipalities and health agencies pay because comparable walkability numbers steer investment.
- Testing and validation: Compute metrics on synthetic street and land use patterns with known values and verify each metric; confirm the composite index reacts predictably to weight changes.

### M-029 - Street connectivity and permeability audit

- Description: Audit cul-de-sac ratios, dead-end links, barrier blockages such as fences and walls from imagery, and pedestrian crossing spacing on arterials, producing connectivity gap lists that feed improvement programming and connectivity ordinance reviews.
- User problem: Disconnected subdivisions pass review because connectivity is not measured systematically.
- Target user: Subdivision reviewers, transport planners, pedestrian advocates
- Dependencies: OSM data; M-028; orthoimages
- Required components: connectivity ratio metrics; barrier mapping from imagery interpretation; crossing spacing checks; gap list outputs with map links
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Municipalities pay because connectivity audits support ordinance enforcement and walk programs.
- Testing and validation: Audit a synthetic network with planted dead ends and barriers and verify metric and gap list accuracy against the planted inventory.

### M-030 - School catchment delineation and utilization

- Description: Delineate school catchments under walk distance and capacity rules, compare resident school-age population from population grids against capacity, and map utilization and projected enrollment scenarios. Boundary options can be compared before board decisions.
- User problem: Catchment changes are negotiated with weak spatial evidence about utilization and growth.
- Target user: School district planners, education facility managers
- Dependencies: M-009; M-012; school point and capacity data
- Required components: catchment delineation under policy rules; utilization and capacity comparison; enrollment projection overlays; boundary option comparison views
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: School districts pay because boundary decisions are politically costly and data-sensitive.
- Testing and validation: Delineate catchments on a synthetic network with planted capacity limits and verify utilization numbers and boundary option comparisons against hand checks.

### M-031 - Health and social service adequacy mapping

- Description: Map clinics, hospitals and social services with capacity attributes, compute accessibility based adequacy against population grids, and flag underserved areas per adopted service standards. Supports siting studies and program funding applications.
- User problem: Service gaps are reported anecdotally, weakening funding cases for clinics and social programs.
- Target user: Health planners, social service planners, NGO program staff
- Dependencies: M-009; M-012; facility point datasets
- Required components: facility capacity registry; accessibility adequacy computation; underserved area flags per standard; siting candidate overlays
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Health agencies and municipalities pay because adequacy maps anchor funding and siting decisions.
- Testing and validation: Compute adequacy on synthetic facilities and population with planted gaps and verify flagged underserved areas match planted shortfalls under chosen standards.

### M-032 - Historic and cultural resource inventory mapping

- Description: Map heritage buildings, districts and archaeological sensitivity zones with protection status, citation references and boundary history, exposed to permit review as an overlay. Standard municipal practice that protects review quality.
- User problem: Heritage constraints are checked late in review because inventories are not integrated.
- Target user: Heritage officers, planners, permit technicians
- Dependencies: M-001; parcel polygon dataset; PostGIS
- Required components: resource registry with status fields; district and sensitivity boundaries; permit review overlay exposure; boundary amendment history
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Municipalities pay because integrated heritage overlays prevent legal and reputational damage.
- Testing and validation: Load synthetic resources with boundaries and statuses and verify overlay exposure in permit views and amendment history tracking.

### M-033 - Housing stock age and condition mapping

- Description: Map building age bands, structure types and permit history as condition proxies at block level, with privacy-safe aggregation rules, supporting retrofit targeting and redevelopment studies. Condition proxies are explicitly labeled as proxies, not inspections.
- User problem: Retrofit and renewal programs lack a defensible picture of where older stock concentrates.
- Target user: Housing analysts, retrofit program managers, planners
- Dependencies: building footprints; permit records; M-006
- Required components: age band and type attribution; permit history joins; block level aggregation with privacy thresholds; proxy labeling and caveats metadata
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Municipalities and utilities pay because stock age guides retrofit and electrification programs.
- Testing and validation: Aggregate synthetic building ages to blocks and verify threshold enforcement for small counts; confirm proxy caveats render in outputs.

### M-034 - Planning notification buffer generation

- Description: Generate statutory notification areas from case geometry using distance and adjacency rules, produce owner and occupant label lists from parcel attributes, and print notification label maps for hearings. Reduces manual clerk work and standardizes notice quality.
- User problem: Notification lists are compiled manually and occasionally miss owners, voiding hearings.
- Target user: Clerks, zoning administrators, planning technicians
- Dependencies: M-004; parcel owner attribute data
- Required components: buffer and adjacency rule engine; owner label list extraction; label map printing; notice audit trail
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Municipalities pay because defective notice is a common cause of overturned decisions.
- Testing and validation: Generate notifications for synthetic cases with planted adjacency edge cases and verify list completeness and rule application; confirm the audit trail records run parameters.

### M-035 - Zoning map publication and open data export

- Description: Publish official zoning and land use layers as web services and open data packages with versioned snapshots tied to ordinance amendments and full publication history. Consumers downstream can pin analysis to the exact published version they used.
- User problem: Published zoning data changes silently, breaking analyses that referenced older versions.
- Target user: Municipal GIS managers, open data program staff
- Dependencies: M-001; GeoServer or map tile service; PostGIS
- Required components: versioned snapshot publishing; open data package builder; publication history registry; service health and freshness checks
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Municipalities pay because stable published data underpins developer and citizen trust.
- Testing and validation: Publish two synthetic snapshots with an amendment between them and verify version pinning and history; confirm freshness checks flag stale services.

### M-036 - Land use inventory update from imagery interpretation

- Description: Structured photointerpretation update cycles: review current ortho imagery against the inventory, digitize observed use changes with interpreter confidence, and verify a sample before committing. Longstanding municipal practice made reproducible with versioned runs.
- User problem: Inventories are updated sporadically and inconsistently between interpreters.
- Target user: GIS analysts, planning technicians
- Dependencies: M-006; orthoimages
- Required components: imagery versus inventory review view; change digitization workflow with confidence; verification sampling; versioned update runs
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Municipalities pay because consistent update cycles keep every downstream analysis current.
- Testing and validation: Run a synthetic update with planted changes and verify digitization capture, confidence recording and verification sampling statistics.

### M-037 - Daytime population and employment distribution modeling

- Description: Estimate daytime population by shifting resident population toward employment and activity zones using journey to work matrices and facility data, producing district level daytime density surfaces. Methods are established in research practice; municipal operational tooling is rare, hence hybrid.
- User problem: Services and emergency plans sized on resident counts miss daytime swelling in job centers.
- Target user: Emergency planners, service planners, transit analysts
- Dependencies: M-009; M-039; employment datasets
- Required components: journey to work based shift model; activity zone weighting; district daytime surfaces; sensitivity configuration for assumptions
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Emergency management and transit agencies pay because daytime counts change sizing decisions.
- Testing and validation: Apply the shift model to synthetic population and commute matrices with conserved totals and verify district daytime sums and sensitivity outputs.

### M-038 - Accessibility equity screening

- Description: Compare isochrone based access to key services across population groups using census attributes, producing equity index maps and gap lists per service, with GeoDa style spatial clustering to review patterns. Equity analysis is established agency and research practice; standardized tooling inside a GIS platform is the hybrid gap.
- User problem: Equity claims are made without a repeatable spatial method, so they fail under scrutiny.
- Target user: Equity officers, transportation planners, service planners
- Dependencies: M-011; M-009; M-012; census attribute data
- Required components: group based access comparison engine; equity index configuration; gap list outputs per service; clustering review workflow
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: Municipalities and transit agencies pay because defensible equity analysis is often grant-required.
- Testing and validation: Run screening on synthetic population and services with planted underserved groups and verify index maps and gap lists reproduce the planted pattern; confirm group definitions are transparent in outputs.

### M-039 - Commute flow and demand corridor mapping

- Description: Map origin destination commute flows as desire lines and corridor loads from census journey to work tables and mobile-network style OD datasets, with district aggregation options. Supports transit corridor studies and major project justifications. Hybrid because OD data sources vary widely and integration tooling is scarce.
- User problem: Demand arguments for corridors rest on a single stale table rather than mapped flows.
- Target user: Transport planners, corridor study teams, transit agencies
- Dependencies: M-011; OD dataset ingestion; OSM data
- Required components: OD matrix ingestion profiles; desire line rendering with scaling controls; corridor load aggregation; district aggregation options
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Transit agencies and consultancies pay because mapped flows strengthen corridor business cases.
- Testing and validation: Ingest a synthetic OD matrix with known totals and verify desire line scaling, corridor aggregation and conservation of totals under aggregation changes.

### M-040 - Smart city sensor feed mapping

- Description: Ingest IoT sensor streams such as air quality, noise, traffic counters and parking occupancy onto live city map layers with last-value symbology and rolling time windows, vendor-neutral, for planner use. Vendor platforms exist per city; the hybrid value is neutral mapping integration and history retention for analysis.
- User problem: Sensor dashboards are vendor silos that planners cannot combine or analyze historically.
- Target user: Smart city program staff, planners, environmental analysts
- Dependencies: M-018; stream message broker such as MQTT; PostGIS time series support
- Required components: sensor feed connectors with schema mapping; live value symbology services; rolling window history store; sensor health and coverage views
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Municipalities pay because neutral integration rescues sensor investments from siloed dashboards.
- Testing and validation: Feed synthetic streams with planted dropouts and verify live symbology, history retention and health views; confirm schema mapping handles unit differences.

### M-041 - Public comment consolidation and spatial clustering

- Description: Consolidate comment pins from the participation portal, cluster them spatially and by theme, and produce theme summaries per study area with representative quotes linked to locations. Comment maps exist in many portals; the hybrid layer is the clustering and thematic consolidation workflow that turns pins into findings.
- User problem: Thousands of pins get summarized by hand, and themes are missed under deadline pressure.
- Target user: Engagement leads, planners, report writers
- Dependencies: M-023; PostGIS; text tagging service
- Required components: pin ingestion from participation stores; spatial clustering with sensitivity controls; theme tagging and rollups; findings summaries with quote links
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Municipalities pay because consolidated findings speed plan reports and satisfy participation requirements.
- Testing and validation: Cluster synthetic comments with planted spatial and thematic groups and verify cluster boundaries, theme rollups and quote linkage accuracy.

### M-042 - Microclimate mitigation scenario mapping

- Description: Screen mitigation scenarios such as tree canopy expansion, cool roofs and shade structures against urban heat surfaces, with canopy growth timelines and simple shade geometry, as GIS-first screening. Envi-met is the concept reference for detailed microclimate physics; this feature handles the planning-scale comparison layer.
- User problem: Heat mitigation options are debated without spatial comparison of where each helps most.
- Target user: Climate planners, urban foresters, capital programmers
- Dependencies: M-027; tree canopy raster; building shadow computation
- Required components: scenario layer editor for canopy and albedo changes; shade geometry approximations; mitigation delta maps versus baseline heat; priority ranking by exposed population
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Municipalities pay because screening directs limited canopy and cool surface budgets.
- Testing and validation: Run a synthetic canopy scenario with a known shade footprint and verify delta maps and priority rankings against planted assumptions; confirm timeline stages render separately.

### M-043 - Machine-readable zoning rule extraction

- Description: Parse ordinance text into structured rule sets of district, use and dimensional rules that other tools consume, with planner review interfaces and traceability from each rule to its section text. Zoning-as-code is an active gap in most municipalities; this is the proposed foundation layer for envelope checks and conformance audits.
- User problem: Rules live only in legal text, so every software tool re-encodes them by hand with transcription errors.
- Target user: Zoning administrators, code modernization teams, GIS staff
- Dependencies: document parsing services; M-001; rules version store
- Required components: ordinance text ingestion pipeline; rule object schema with section traceability; planner review and approval workflow; versioned rule publication to consumers
- Provenance: proposed
- Complexity: very-high
- Priority: P2
- Commercial potential: Municipalities modernizing codes pay because structured rules compound value across every permitting tool.
- Testing and validation: Extract rules from a synthetic ordinance excerpt with planted edge cases and verify parsed objects, traceability links and the review workflow; measure precision on a hand-labeled sample.

### M-044 - Parcel assembly suitability scoring

- Description: Score parcel groups for redevelopment assembly using size, contiguity, ownership fragmentation, underbuilding gap and transit access, producing ranked candidate site lists for housing and economic development programs. Proposed as a decision-support composition of indicators the department already produces.
- User problem: Site searches are manual and inconsistent, so program staff miss assembly opportunities.
- Target user: Housing program staff, economic development analysts, planners
- Dependencies: M-008; M-005; M-011; parcel ownership attributes
- Required components: assembly candidate generation from adjacency; scoring model with transparent weights; ranked site lists with evidence links; sensitivity views on weight changes
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Municipalities and housing agencies pay because ranked site lists accelerate program delivery.
- Testing and validation: Score synthetic parcel groups with planted favorable and unfavorable characteristics and verify rankings and evidence links; confirm weight sensitivity reports expose unstable rankings.

### M-045 - Neighborhood service mix profiling

- Description: Score neighborhoods against fifteen minute style targets: share of residents within walk thresholds to groceries, schools, parks, clinics and transit, mapped as service mix heatmaps and gap lists. Proposed as a standardized scoring built on the department's isochrone and catchment outputs.
- User problem: Neighborhood completeness is discussed qualitatively without a shared metric.
- Target user: City planners, neighborhood program staff, council analysts
- Dependencies: M-011; M-012; M-009; facility point datasets
- Required components: service target configuration per amenity type; walk threshold share computation; service mix heatmap rendering; gap list and improvement tracking views
- Provenance: proposed
- Complexity: medium
- Priority: P1
- Commercial potential: Municipalities pay because a shared completeness metric aligns programs on neighborhood outcomes.
- Testing and validation: Compute shares on synthetic service layouts with planted thresholds and verify heatmap values and gap lists; confirm the metric reacts to both network and amenity changes.

