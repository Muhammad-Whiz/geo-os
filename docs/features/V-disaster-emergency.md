# Department V: Disaster Management and Emergency Response

35 features (target 35).

### V-001 - Flood hazard mapping and floodplain delineation

- Description: Maintains authoritative flood hazard layers for emergency planning: flood extent zones derived from hydraulic model outputs, historical flood footprints and regulatory floodplain boundaries. Ingests model results in standard formats (HEC-RAS style depth grids, GeoTIFF) and publishes them as OGC services for EOC use. Pattern follows FEMA floodplain mapping practice and Copernicus EMS flood mapping products. Focused on operational hazard consumption, not hydrologic model development which belongs to the Hydrology department.
- User problem: Emergency planners need one authoritative flood extent layer, but depth grids sit in consultant deliverables and model outputs rather than in the operational GIS.
- Target user: emergency management planners, floodplain managers, civil protection GIS analysts, water authority liaisons
- Dependencies: I dept hydraulic model outputs; PostGIS; GDAL; raster analysis services
- Required components: depth grid raster ingestion (HEC-RAS style, GeoTIFF); flood extent polygonization with GDAL; depth-band symbology renderer; OGC API Tiles and WMS publication; versioned hazard layer registry; PostGIS storage
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Municipal, regional and national civil protection agencies pay; flood hazard mapping is a statutory preparedness activity in many jurisdictions funded through mitigation grant programs.
- Testing and validation: Round-trip test: ingest a public sample depth grid, verify polygonized extent matches raster classification within tolerance; regression suite over multiple depth-band configurations and projection scenarios.

### V-002 - Earthquake hazard mapping with ShakeMap integration

- Description: Ingests USGS ShakeMap products for documented earthquakes and renders shaking intensity surfaces, MMI contours and station observations over the operational base map. Supports locally produced scenario shaking surfaces for planning studies using standard attenuation inputs. Provides clipping services so exposure workflows can consume intensity surfaces directly without reprocessing.
- User problem: Response teams need ground shaking intensity immediately after an event, but ShakeMap products live on external sites and are never fused with local exposure data.
- Target user: earthquake program managers, seismic safety officers, EOC GIS staff, regional civil protection analysts
- Dependencies: USGS ShakeMap product feeds; V-007; V-010; real-time feed ingestion
- Required components: ShakeMap product parser (grid and intensity raster formats); MMI contour renderer; station overlay layer; scenario intensity surface builder; intensity clipping service for exposure layers; event history archive in PostGIS
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: National seismic programs and state emergency management agencies pay; ShakeMap consumption is a recognized requirement in earthquake response planning.
- Testing and validation: Parse sample ShakeMap product sets for documented past events and verify intensity contours, station placement and event metadata round-trip fidelity against source products.

### V-003 - Landslide susceptibility mapping toolkit

- Description: Builds landslide susceptibility surfaces from slope, lithology, land cover, rainfall and historical landslide inventory inputs using weighted overlay and statistically based susceptibility methods. Includes inventory capture from field surveys and imagery interpretation, plus validation against known landslide locations. Positioned for municipal risk screening, not site-specific geotechnical stability analysis.
- User problem: Landslide-prone municipalities rarely have susceptibility maps they can defend, so slope development and evacuation decisions rest on anecdote.
- Target user: geological survey analysts, municipal planners, civil protection risk officers, road authority engineers
- Dependencies: DEM derivatives; H dept geology datasets; PostGIS; raster algebra engine
- Required components: weighted overlay model builder; slope and curvature derivation from DEM; landslide inventory capture forms; rainfall threshold layer ingestion; withheld-sample validation reporting; raster publication service
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Geological surveys and mountainous municipalities pay; susceptibility mapping is commonly commissioned or mandated after slope disasters.
- Testing and validation: Back-test on a documented landslide inventory: withheld-sample validation must show improved discrimination versus a slope-only baseline under stated metrics.

### V-004 - Wildfire hazard mapping and fire behavior input layers

- Description: Maintains wildfire hazard layers: fuel model maps, fire history perimeters, fire weather climatology and wildland-urban interface (WUI) exposure boundaries. Ingests fuel model rasters and fire behavior output grids from established fire science tools for pre-incident planning scenarios. Live satellite fire detections are handled by the separate feed feature V-014.
- User problem: Pre-incident plans for WUI communities lack a current fuel and hazard picture, forcing fire agencies to plan from stale perimeter maps.
- Target user: wildfire mitigation specialists, fire prevention officers, county emergency managers, forestry agency planners
- Dependencies: V-010; V-014; land cover datasets; DEM derivatives
- Required components: fuel model raster ingestion (standard fuel model sets); fire history perimeter library; WUI boundary computation from structure density and fuels; fire behavior grid ingestion (GeoTIFF); pre-incident scenario symbology set; PostGIS and raster storage
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Fire districts, forestry agencies and county governments pay through mitigation budgets; WUI mapping is a standard grant-eligible preparedness activity.
- Testing and validation: Verify fuel model ingestion against reference rasters; confirm computed WUI boundaries reproduce manual delineations on benchmark areas within agreed tolerance.

### V-005 - Tropical cyclone track, wind swath and storm surge overlay

- Description: Visualizes official forecast tracks, cone of uncertainty, wind speed probability swaths and warnings from meteorological advisory feed formats, layered with storm surge advisories and evacuation zones. Maintains historical track archives for seasonal preparedness reviews and briefing comparisons. Designed for decision briefing; meteorological modeling itself is out of scope.
- User problem: During cyclone events, analysts retype forecast coordinates into the GIS by hand while the EOC needs a fused track, surge and evacuation zone map within minutes.
- Target user: EOC GIS coordinators, coastal emergency managers, hurricane program managers, meteorological service liaison staff
- Dependencies: meteorological advisory feed ingestion; V-019; real-time feed ingestion
- Required components: track and cone parser (standard advisory formats); wind swath renderer; storm surge advisory overlay; evacuation zone cross-reference join; track animation with advisory sequencing; advisory archive in PostGIS
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Coastal state and county emergency management agencies pay; cyclone season operations are a recurring budgeted activity every season.
- Testing and validation: Ingest sample advisories and verify track, cone geometry and wind probability rendering consistency; animation ordering tests against advisory sequence numbers.

### V-006 - Multi-hazard composite risk map builder

- Description: Lets risk officers build composite risk surfaces by combining normalized hazard layers (flood, seismic, landslide, wildfire) with exposure and vulnerability indices under configurable weighting schemes. Includes sensitivity analysis that shows how weight choices change the ranking of high-risk areas. Composite outputs carry explicit methodology metadata and a warning that they are screening products, not replacements for hazard-specific engineering analysis.
- User problem: Multi-hazard rankings are produced once in spreadsheets and never updated, and reviewers cannot see how weighting choices drive the results.
- Target user: disaster risk reduction officers, DRR program analysts, regional planners, civil protection strategy staff
- Dependencies: V-001; V-002; V-003; V-004; V-008; raster algebra engine
- Required components: layer normalization methods (min-max, z-score, rank); weight configuration UI with audit log; weight perturbation sensitivity runs with fixed seeds; comparison map generation; composite registry with methodology metadata; raster statistics service
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: DRR programs, development banks and regional governments pay for screening products; sensitivity tooling is the capability they lack in desktop GIS stacks today.
- Testing and validation: Verify normalization and aggregation math against hand-computed examples; sensitivity runs must reproduce identical rankings for fixed seeds and weights.

### V-007 - Exposure asset inventory builder for risk modeling

- Description: Structured exposure database of buildings, lifelines and critical facilities carrying the attributes loss models need: occupancy class, construction type, story count, year built and replacement cost class. Provides schema templates aligned to loss estimation practice (HAZUS-style exposure schemas) with bulk import from cadastre, assessor and field sources. A data quality panel flags missing or implausible attribute combinations before model runs.
- User problem: Loss estimation stalls because exposure attributes sit in incompatible assessor tables and nobody owns a modeling-ready building inventory.
- Target user: risk modelers, emergency management analysts, public works asset managers, municipal assessor staff
- Dependencies: X dept cadastral integration; PostGIS; ETL pipeline framework
- Required components: exposure schema templates (HAZUS-style occupancy and construction classes); bulk importer with validation rules; attribute completeness dashboard; lifeline network registration (power, water, transport); change history with source attribution; export adapters for loss estimation tools
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Government risk programs and utilities pay; exposure inventory maintenance is the main recurring cost that blocks local loss estimation, so they fund tooling that reduces it.
- Testing and validation: Import benchmark municipal datasets and verify validation-rule precision against hand-audited samples; round-trip export into a loss estimation tool schema and re-import comparison.

### V-008 - Social vulnerability and community sensitivity overlay

- Description: Integrates published social vulnerability indices (CDC SVI-style products) and locally computed sensitivity indicators such as dependent-population shares, linguistic isolation and medical facility capacity. Renders tract or block-level vulnerability alongside hazard exposure to support prioritization. Enforces small-population suppression rules so sparse geographies cannot be read as identifying specific households.
- User problem: Planners want vulnerability-weighted prioritization but raw census tables and published indices never line up with their hazard geography.
- Target user: emergency management planners, public health preparedness staff, social services analysts, equity officers
- Dependencies: census data ingestion; V-010; PostGIS
- Required components: published index ingestion (SVI-style products); local indicator computation from census tables; small-population suppression rules; bivariate vulnerability-exposure map style; indicator metadata and source registry; choropleth renderer
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Health departments and civil protection agencies pay; equity-focused preparedness funding increasingly requires documented vulnerability analysis.
- Testing and validation: Verify published index values load unchanged at source resolution; suppression-rule unit tests over synthetic small-population tracts.

### V-009 - Scenario loss estimation engine

- Description: Runs scenario-based loss estimation by joining hazard scenarios (shaking, flood depth, wind) to the exposure inventory through damage functions, producing damage state distributions, casualty screening estimates and displaced household counts. Report structure follows the spirit of HAZUS and InaSAFE impact reporting. All outputs carry explicit uncertainty labels and are positioned as planning estimates, not predictions.
- User problem: Jurisdictions cannot answer how bad a magnitude 7 scenario or a 100-year flood would be in losses because they lack a repeatable exposure-to-damage workflow.
- Target user: risk modelers, emergency planners, mitigation grant writers, utility resilience engineers
- Dependencies: V-001; V-002; V-007; V-010; PostGIS; compute job scheduler
- Required components: hazard-exposure join engine on PostGIS; versioned damage function library with documentation; casualty and displacement screening modules; batch scenario runner; loss report generator with uncertainty annotations; scenario comparison tables
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Mitigation planning programs pay; jurisdictions need documented loss estimates to qualify for federal and donor mitigation funding.
- Testing and validation: Benchmark runs against documented HAZUS example scenarios and published methodology; damage function unit tests and mass-balance checks across damage states.

### V-010 - Population exposure estimation and dasymetric redistribution

- Description: Produces population grids and settlement exposure layers by disaggregating census counts onto buildings and land cover using dasymetric methods, following established practice (WorldPop-style products). Supports nighttime and daytime variants reflecting workplace and school populations. Gives every downstream impact, evacuation and shelter workflow one consistent population denominator.
- User problem: Impact numbers derived from raw census polygons are badly wrong near boundaries, and different teams produce irreconcilable population counts.
- Target user: risk analysts, emergency planners, health geographers, humanitarian information managers
- Dependencies: census data ingestion; land cover datasets; V-007; raster algebra engine
- Required components: dasymetric redistribution engine (building and land-cover weighting); day and night population variants; population grid publisher at standard resolutions; building footprint ingestion; per-zone uncertainty annotation; grid statistics service
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: National statistics and civil protection agencies pay; a shared population denominator eliminates repeated purchases of incompatible population grids.
- Testing and validation: Disaggregation mass-balance tests confirming totals are preserved; grid sum comparisons against source census totals across multiple administrative levels.

### V-011 - Impact assessment with impact-function report workflow

- Description: Executes InaSAFE-style impact assessments: a hazard layer intersects an exposure layer through a selectable, user-inspectable impact function, producing affected-people, affected-buildings and affected-area tables by aggregation unit. Includes the report template system that made InaSAFE useful to humanitarian and government users. Impact functions are open for inspection so assumptions stay auditable.
- User problem: Agencies need quick affected-people numbers in a standard report format during response, not a research modeling exercise.
- Target user: humanitarian information managers, civil protection analysts, municipal disaster risk officers, Red Cross and Red Crescent GIS staff
- Dependencies: V-001; V-007; V-010; InaSAFE concept reference; PostGIS
- Required components: impact function registry (exposure-specific thresholds); hazard-exposure intersection engine; aggregation by administrative and custom units; report template renderer (PDF and tabular); function inspection and override UI; results archive with function version stamping
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Humanitarian organizations and municipal disaster risk units pay; many already run InaSAFE and want the workflow embedded in a maintained platform.
- Testing and validation: Regression suite with fixed sample hazard-exposure pairs and expected affected tables; report template rendering snapshot tests.

### V-012 - CAP early warning feed integration

- Description: Ingests OASIS CAP (Common Alerting Protocol) feeds from national warning systems and renders active alerts as styled layers with severity, certainty and urgency handling. Supports polygon and point alert geometries, per-feed channel configuration and full alert lifecycle tracking from issued to expired. Downstream workflows subscribe to alert events on the platform event bus for automation.
- User problem: Warnings arrive through email, web portals and radio, and the EOC map never reflects the current alert state automatically.
- Target user: EOC duty officers, national warning center operators, public safety dispatch GIS staff
- Dependencies: real-time feed ingestion; Kafka-style event streaming; V-021
- Required components: CAP 1.2 parser and validator; alert layer renderer with severity symbology; alert lifecycle state machine; feed channel manager with health monitoring; event bus publication of alert events; alert archive with audit trail
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: National meteorological and civil protection services pay; CAP adoption mandates make feed integration a compliance item rather than an option.
- Testing and validation: Conformance tests over a corpus of public sample CAP messages including malformed cases; lifecycle transition tests from issued through expired.

### V-013 - Seismic event feed ingestion and aftershock tracking

- Description: Streams earthquake event catalogs (standard earthquake feed formats such as USGS) into the platform with magnitude, depth and location uncertainty rendering. Maintains an aftershock sequence view that associates events with mainshocks through space-time clustering for response and structural triage support. Historical catalog queries feed scenario selection for exercises and planning studies.
- User problem: Aftershock patterns that drive building inspection priorities are only visible by manually pasting catalog rows into spreadsheets.
- Target user: seismic safety officers, EOC GIS staff, geotechnical liaisons, rapid structural evaluation coordinators
- Dependencies: real-time feed ingestion; PostGIS; V-002
- Required components: seismic catalog poller (standard earthquake feed formats); location uncertainty ellipse renderer; aftershock sequence clustering by space-time windows; magnitude and depth time series charts; catalog query API; event-to-scenario export
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: State seismic programs and EOCs pay; aftershock situational awareness is a recurring operational gap in moderate earthquake responses.
- Testing and validation: Feed simulation tests with recorded catalog streams; clustering determinism tests on documented aftershock sequences.

### V-014 - Satellite active fire detection feed integration

- Description: Consumes NASA FIRMS near-real-time active fire detections (VIIRS and MODIS products) with confidence filtering, consolidates detections across satellite passes into operational fire layers, and generates distance or travel-time threat rings against WUI and infrastructure exposure. Handles detection quality flags and staleness rules so old detections do not persist on the map. Complements rather than replaces official incident perimeters.
- User problem: Fire dispatch hears about a detection through informal channels while the GIS operator is still downloading text files.
- Target user: fire dispatch centers, county fire GIS staff, rural civil protection officers, park ranger dispatch
- Dependencies: NASA FIRMS feed access; real-time feed ingestion; V-004
- Required components: FIRMS feed poller (CSV and API formats); confidence and satellite filter configuration; detection-to-cluster consolidation; threat ring and travel-time buffer generator; detection age and staleness rules; detection history archive
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Fire agencies and land management bodies pay; FIRMS data are free but agencies lack the integration layer that turns raw detections into dispatch-grade layers.
- Testing and validation: Replay recorded FIRMS sample feeds and verify clustering, deduplication and staleness behavior; buffer geometry unit tests.

### V-015 - Flood forecast and gauge threshold feed integration

- Description: Ingests river gauge telemetry and forecast products (GloFAS-style outlook footprints) and renders gauge status, exceedance thresholds and forecast inundation footprints for emergency operations. Publishes threshold-crossing events to the platform event bus so duty officers see breaches on the map rather than hearing about them by phone. Operational consumption layer only; gauge networks and hydrological modeling belong to the Hydrology department.
- User problem: Duty officers learn about a gauge crossing flood stage from a phone call instead of seeing threshold breaches on the operational map.
- Target user: flood forecast duty officers, dam safety operators, river authority emergency staff, municipal emergency managers
- Dependencies: I dept gauge telemetry services; real-time feed ingestion; V-001; Kafka-style event streaming
- Required components: gauge telemetry adapter with quality flags; per-station threshold configuration; forecast footprint ingestion (GeoTIFF); exceedance event publisher; station health dashboard widget; gauge time-series archive in PostGIS
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: River basin authorities and national hydrological services pay; they operate the models and need the emergency-side integration layer for EOC use.
- Testing and validation: Simulated telemetry streams with threshold breach scenarios; forecast footprint ingest round-trip and timing tests.

### V-016 - Rapid damage assessment from post-event imagery

- Description: Structured production workflow for post-event rapid mapping: pre and post image pairing, quick change review, damage proxy annotation at building footprint level, and release of situation products modeled on Copernicus EMS rapid mapping deliverables (reference, delineation and grading products). Manages analyst task allocation over AOI tiles with versioned product releases. Optimizes for speed and traceability rather than exhaustive accuracy.
- User problem: After a disaster, imagery arrives faster than agencies can analyze it, and results scatter across emails instead of versioned situation products.
- Target user: rapid mapping analysts, national mapping agency crisis staff, emergency mapping service contractors, civil protection imagery leads
- Dependencies: E dept imagery processing; V-007; object storage for imagery; task queue service
- Required components: pre and post image pair manager with swipe and flicker views; AOI tiling and analyst task allocation; footprint-level damage proxy annotation editor; product templates (reference, delineation, grading styles); versioned product release workflow; quality control cross-check sampling
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: National mapping agencies, emergency mapping service contractors and civil protection pay; rapid mapping contracts demand structured, auditable production workflows.
- Testing and validation: Timed workflow drills on documented past-event imagery; inter-analyst agreement statistics on a held-out annotated sample.

### V-017 - SAR-based damage proxy map comparison

- Description: Compares pre and post event synthetic aperture radar scenes to derive damage proxy maps from coherence and amplitude change, following methods demonstrated by NASA JPL ARIA analyses and Copernicus EMS SAR-based rapid mapping. Provides change-signal review, filtering by land cover stability, and export of priority tiles for field triage targeting. Outputs are explicitly labeled as damage proxies that require field confirmation.
- User problem: Cloud cover blocks optical damage assessment after storms, leaving responders without any area-wide damage picture for days.
- Target user: rapid mapping analysts, InSAR specialists, civil protection imagery leads, research partners
- Dependencies: E dept SAR processing; V-016; object storage for imagery
- Required components: InSAR coherence computation job runner; amplitude change ratio renderer; land cover stability mask ingestion; proxy map quality review workflow; priority tile export for field triage; processing parameter provenance logging
- Provenance: hybrid
- Complexity: very-high
- Priority: P2
- Commercial potential: Advanced civil protection and national mapping agencies pay; in-house SAR capability reduces dependence on external rapid mapping turnaround times.
- Testing and validation: Processing validation on documented past events using published damage proxy products as reference; false-positive review over stable land cover control sites.

### V-018 - Evacuation route analysis and network capacity modeling

- Description: Network-based evacuation analysis: clearance-time estimation over the road graph under scenario demand assumptions, bottleneck identification, and comparison of closure and contraflow variants. Uses standard network routing analysis patterns comparable to ArcGIS Network Analyst tooling. Results support plan negotiation with traffic authorities; real-time traffic prediction is out of scope.
- User problem: Evacuation plans assert routes without any quantitative clearance estimate, and proposed closures or contraflow schemes are never tested before the event.
- Target user: emergency planners, traffic engineers, public safety planners, evacuation study consultants
- Dependencies: Y dept road network datasets; V-010; V-019; network routing engine
- Required components: network dataset with evacuation attributes (capacity, speed, turn restrictions); scenario runner for demand, closure and contraflow variants; clearance time estimation reports; bottleneck identification views; population assignment summary by zone and route; scenario comparison dashboards
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: State and county emergency management plus transport agencies co-fund; clearance studies are recurring consultant contract work that agencies want to bring in-house.
- Testing and validation: Benchmark against a documented coastal evacuation study; invariant tests that demand is conserved and assigned routes remain connected.

### V-019 - Evacuation zone delineation and notification mapping

- Description: Maintains hurricane and flood evacuation zones as versioned polygons with surge or depth rationale, pre-computed zone-to-route assignments and resident address crosswalks for mass-notification systems. Produces zone activation maps for specific forecast scenarios and exports address lists to notification platforms. Zone changes carry effective dates and public communication notes.
- User problem: Evacuation zones live in static PDFs that dispatch cannot slice into notification lists when a storm track shifts.
- Target user: emergency managers, public safety communications staff, county GIS officers, warning center operators
- Dependencies: V-005; V-018; X dept address data; PostGIS
- Required components: zone polygon editor with effective dating; zone-to-route assignment maintenance; address-to-zone crosswalk generator; scenario activation map products; mass-notification platform export adapters; public web map zone lookup
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Coastal counties and civil protection agencies pay; zone-to-notification integration is a repeated pain point every activation.
- Testing and validation: Crosswalk completeness audits confirming every address resolves to exactly one zone; scenario activation map regression tests.

### V-020 - Incident command live situation map

- Description: Multi-editor live situation map for EOC operations: incident perimeters, road status, resource positions, damage points and planned actions edited concurrently with presence indicators and full edit provenance. Supports ICS-aligned symbology sets and incident-period based layer organization. Every edit is attributed and time-stamped so after-action review can reconstruct the operational picture.
- User problem: Six people edit six copies of the situation map and the printed briefing map contradicts what the operations section announced.
- Target user: EOC situation unit leaders, incident commanders, GIS responders, operations section chiefs
- Dependencies: real-time collaboration services; V-021; PostGIS; WebSocket push layer
- Required components: concurrent feature editing with conflict resolution; presence and cursor awareness; ICS symbology library (standard incident symbols); incident period layer organization; edit provenance log (actor, time, feature); briefing map export with generation stamp
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: County and city emergency management pay; agencies currently improvise shared editing with consumer tools that lack geospatial integrity and attribution.
- Testing and validation: Concurrency stress tests with simulated multi-client edits and conflict assertions; edit attribution audit tests.

### V-021 - Common operating picture portal with multi-agency layer sync

- Description: Read-optimized common operating picture portal federating live layers from partner agencies (fire perimeters, road closures, shelter status, weather) into one synchronized view with per-agency source attribution and refresh health indicators. Supports embargoed layers visible only to authorized organizations and duty-shift view state profiles. Serves as the fusion layer consumed by the incident map and dashboards.
- User problem: Each agency publishes its own map and the EOC assembles the true picture from screenshots during multi-agency events.
- Target user: EOC managers, mutual aid coordinators, regional civil protection staff, partner agency GIS leads
- Dependencies: V-020; Q dept federation services; Keycloak-style ABAC; real-time feed ingestion
- Required components: federated layer registry with source attribution; refresh health and staleness badges per layer; embargoed layer visibility rules; duty-shift view state profiles; read-only viewer clients for wall displays and mobile; sync event bus (Kafka-style)
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: State and regional civil protection programs pay; COP federation is a named deliverable in most preparedness grant portfolios.
- Testing and validation: Multi-agency simulation with federated test servers verifying sync latency, staleness badge behavior and embargo enforcement.

### V-022 - Emergency resource inventory and allocation mapping

- Description: Maps emergency resources - personnel teams, generators, high-water vehicles, sandbags, medical surge capacity - with status, quantity and staging location, and tracks commitments to incidents. Supports resource typing concepts used in mutual aid systems and nearest-available-resource queries with route preview. Serves live operations and after-action accounting from one registry.
- User problem: Resource requests are tracked in phone calls and spreadsheets, so the EOC cannot see what is committed, staged or exhausted.
- Target user: logistics section chiefs, mutual aid coordinators, EOC resource unit leaders, fire and public works chiefs
- Dependencies: V-020; V-021; network routing engine; PostGIS
- Required components: resource registry with typing codes and status states; staging area and depot mapping; commitment tracking to incidents; nearest-available query with route preview; shortfall dashboard by resource type; mutual aid request export templates
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: County EOCs and state mutual aid programs pay; agencies want auditable resource tracking instead of improvised spreadsheets.
- Testing and validation: Lifecycle tests (available, committed, released) with concurrent-request race assertions; nearest-resource query performance tests on synthetic networks.

### V-023 - Shelter and relief site mapping with capacity tracking

- Description: Maintains a shelter and relief site registry: capacity, opening status, accessibility attributes, population served and supply levels, with suitability analysis for candidate sites against hazard exposure and population coverage. Produces public-facing shelter maps and internal operations views. Gap analysis shows populated areas beyond acceptable travel distance to open shelters.
- User problem: During activation, shelter status lives in a call log, and planners cannot show where coverage gaps leave residents without accessible shelter.
- Target user: sheltering leads in Red Cross and Red Crescent societies, EOC human services branches, municipal social services
- Dependencies: V-010; V-008; V-021; network routing engine
- Required components: shelter registry with status and capacity fields; accessibility attribute set (accessibility checklist concepts); coverage gap analysis with travel-time isochrones; public shelter map publisher; supply level tracker; candidate site suitability scoring
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Civil protection agencies, Red Cross and Red Crescent national societies and municipalities pay; shelter mapping is repeatedly required in response plans.
- Testing and validation: Isochrone coverage validation on synthetic road networks; status transition tests and public map staleness checks.

### V-024 - Road network status and closure management

- Description: Operational road status layer: closures, damage blocks, weight restrictions, water-over-road reports and reopenings, maintained by field and desk staff with time windows and cause codes. Publishes barriers to the COP and to routing engines so evacuation and response routing respects live conditions. Ingests supplementary events from external traffic partnership feeds (Waze-style programs) with source labeling.
- User problem: Routing sends responders down roads that are already flooded or blocked because closure updates never reach the map.
- Target user: EOC situation staff, public works dispatch, state DOT emergency operators, fire and EMS dispatch
- Dependencies: V-020; V-021; Y dept network data; external traffic feed ingestion
- Required components: closure editor with cause codes and time windows; barrier feature publishing to routing engines; external traffic event harmonizer with source labels; status history timeline; change subscriptions for routing recompute; field verification workflow for reported closures
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Transport departments and municipal public works pay; keeping routing truthful during floods and storms prevents repeated wasted dispatches.
- Testing and validation: Barrier publication round-trip into the routing engine with recompute assertions; external feed harmonization tests with recorded sample events.

### V-025 - Offline post-event field damage survey application

- Description: Mobile field survey for rapid windshield and detailed damage assessment: offline basemaps and forms aligned to damage classification practice used in FEMA-style preliminary damage assessments, photo capture with location stamping, and sync-on-reconnect with conflict resolution. Assignments follow the inspection triage queue so crews verify the most significant damage signals first. Supervisor dashboards track completion and quality.
- User problem: Field crews lose connectivity in damaged areas and their paper forms cannot be aggregated into the damage picture for days.
- Target user: damage assessment field teams, building department inspectors, civil protection assessment units, public works crews
- Dependencies: V-016; V-033; O dept field app infrastructure; offline sync services
- Required components: offline map packages with vector basemaps; damage classification form templates (preliminary damage assessment style); photo attachment with geostamp; assignment queue consuming triage priorities; sync service with conflict resolution and audit; supervisor quality review dashboard
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Municipalities and counties pay; damage assessment accuracy directly drives disaster declaration and reimbursement documentation quality.
- Testing and validation: Offline scenario tests (airplane mode, intermittent sync, conflicting edits); form validation unit tests against classification rule sets.

### V-026 - Damage cost zone delineation and valuation workflow

- Description: Delineates damage assessment zones from field survey results and imagery grading, aggregates damage percentages and cost classes by zone, and produces valuation roll-ups joined to local cost tables. Output structure supports FEMA-style preliminary damage assessment documentation and recovery budgeting. Valuation logic stays transparent and locally parameterized rather than black-box.
- User problem: Assessment teams estimate costs per site while leadership needs zone-level totals for declarations and recovery budgeting, stitched together manually.
- Target user: recovery managers, emergency management finance sections, municipal assessors, recovery consultancies
- Dependencies: V-025; V-016; V-007; PostGIS
- Required components: zone delineation editor over damage points; damage percentage aggregation with sample-size flags; local cost table join engine; damage assessment summary document generator; zone comparison across incident periods; audit trail from field record to zone total
- Provenance: hybrid
- Complexity: high
- Priority: P1
- Commercial potential: Local governments and recovery consultancies pay; defensible cost aggregation shortens disaster declaration and reimbursement cycles.
- Testing and validation: Aggregation math tests against hand-computed zone totals; round-trip audit trail reconstruction on sample incidents.

### V-027 - Critical facility and lifeline monitoring dashboard

- Description: Continuous monitoring view over critical facilities and lifelines: hospitals, water treatment plants, power substations and emergency operations centers with status feeds, outage markers, backup power state and hazard exposure context. Visualizes lifeline dependency attributes (which facilities depend on which utilities) for impact reasoning. Built for EOC infrastructure branch situational awareness during events and steady-state preparedness.
- User problem: Infrastructure statuses arrive through separate utility portals, so the EOC cannot see which hospitals have lost water or power on one screen.
- Target user: EOC infrastructure branch directors, utility emergency managers, hospital preparedness coordinators, public works directors
- Dependencies: V-007; V-021; utility status feeds (integration level); real-time feed ingestion
- Required components: critical facility registry with lifeline dependency attributes; status feed adapters (integration level); outage and backup state markers; hazard exposure context join; dependency-aware impact notes; dashboard template suite (ArcGIS Dashboards concept reference)
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Utilities, hospital preparedness coalitions and municipal EOCs co-fund; shared monitoring avoids per-utility bespoke dashboard rebuilds.
- Testing and validation: Feed adapter mock tests with injected outage sequences; dependency propagation logic unit tests.

### V-028 - Community risk communication map products

- Description: Produces public-facing risk communication products: hazard awareness maps, evacuation zone lookups, shelter maps and preparedness briefs with accessibility and plain-language constraints. Templates enforce legend clarity, print and screen variants and multilingual label sets. Web variants provide address search so residents can locate their own exposure without the platform releasing granular data.
- User problem: Public risk maps are made by whoever has desktop GIS time, and quality, accessibility and language coverage vary wildly between departments.
- Target user: public information officers, emergency managers, municipal communications teams, community liaison staff
- Dependencies: V-001; V-019; V-023; D dept cartographic tooling
- Required components: product template library with locked cartographic rules; address lookup web map component; multilingual label configuration; accessibility checks (contrast and label size rules); print and screen export presets; publication workflow with review states
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Municipal communications budgets and preparedness grants pay; agencies need repeatable products without depending on scarce cartographer time.
- Testing and validation: Template regression rendering tests; automated contrast and label size lint checks; address lookup accuracy sampling.

### V-029 - Exercise and scenario planning environment

- Description: Supports disaster exercises with simulated event injection: scripted incident evolution (perimeter growth, road closures, shelter activations, alert arrivals) replayed into COP layers on a controlled master clock, so training audiences exercise real tools against realistic data. Controller inject scripts stay isolated from participant views. Reuses production symbology and dashboards for training fidelity, in a sandbox fully separated from production data.
- User problem: Exercises run on printed injects and static maps, so participants never practice using the actual operational GIS under time pressure.
- Target user: exercise controllers and evaluators (HSEEP-style roles), EOC training coordinators, civil protection academies
- Dependencies: V-020; V-021; V-012; Kafka-style event streaming; scenario script runtime
- Required components: exercise sandbox environment isolated from production data; inject script player with master clock, pause and rewind; simulated feed adapters (alerts, imagery, resource updates); controller-only inject console; participant view isolation with audit; exercise data reset and archive tooling
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Training academies and EOC preparedness budgets pay; periodic mandated exercises currently consume large manual preparation effort.
- Testing and validation: Sandbox isolation tests confirming no production writes; scripted replay determinism and clock control tests.

### V-030 - Crisis timeline replay and after-action analytics

- Description: Reconstructs an incident's full spatiotemporal record - alert arrivals, map edits, resource movements, closures, shelter openings - into a synchronized timeline that review teams can scrub, replay and annotate. Computes response-phase indicators such as time from alert to first map action, closure confirmation latency and shelter opening lag, with published definitions to prevent gaming. After-action reports link every claim back to timeline evidence.
- User problem: After-action reviews argue from memory and screenshots because the operational timeline of who did what where is not reconstructable.
- Target user: after-action review teams, EOC managers, civil protection evaluators, improvement plan owners
- Dependencies: V-020; V-021; V-022; V-024; event sourcing storage; PostGIS
- Required components: event-sourced incident log (append-only); synchronized timeline scrubber across layers; phase indicator definitions and computation jobs; annotations and discussion threads pinned to time and place; after-action report generator with evidence links; indicator trend storage across incidents
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Civil protection agencies and EOCs pay from improvement and accreditation budgets; evidence-linked reviews reduce blame disputes and support preparedness audits.
- Testing and validation: Replay determinism tests (same event log produces same reconstruction); indicator unit tests with synthetic incident logs; provenance link integrity checks.

### V-031 - Missing persons and family reunification data integration

- Description: Integration layer for missing persons tracking during disasters, connecting to family reunification systems on the Google Person Finder model and national registries at record-linkage level rather than duplicating personal data. Maps last-known locations, search assignments and found-status flows for search teams while personal records remain inside the source-of-trust system. Privacy controls restrict personal attributes to cleared roles with full access logging.
- User problem: Search teams and reunification hotlines work from incompatible lists, and personal data gets copied into uncontrolled spreadsheets.
- Target user: search and rescue coordinators, civil protection family liaison units, Red Cross tracing services, EOC human services branches
- Dependencies: V-020; external reunification system APIs (Google Person Finder concept, integration level); Keycloak-style ABAC; audit logging service
- Required components: record-linkage adapter to reunification platforms; last-known-location mapping view with restricted fields; search assignment tracking; found-status reconciliation workflow; access log with field-level masking; data minimization exports (non-identifying aggregates only)
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Government civil protection and Red Cross tracing services fund it; data protection compliance makes a controlled integration layer preferable to improvised sharing.
- Testing and validation: Linkage adapter tests against reunification-style sample data; field-level access control matrix tests; data minimization audit confirming no personal fields in exports.

### V-032 - Event-triggered automated impact screening

- Description: When a qualifying event arrives (seismic feed, flood forecast exceedance, fire cluster near exposure), an automated pipeline runs preconfigured impact functions and publishes draft impact products within minutes, following the spirit of USGS PAGER automated exposure screening and InaSAFE realtime experimentation. Outputs are marked as automated screening requiring analyst confirmation. Trigger rules, function versions and run logs are fully recorded for reproducibility.
- User problem: Analysts start impact estimates from zero after every event, repeating identical manual steps while the EOC waits for numbers.
- Target user: national civil protection duty analysts, warning center staff, humanitarian rapid response teams
- Dependencies: V-009; V-011; V-012; V-013; V-015; compute job scheduler
- Required components: trigger rule engine over the event bus; auto-run pipeline executor with function version pinning; draft product registry with confirmation workflow; run log with input snapshots; duty analyst notification rosters; degraded-mode behavior for partial data
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: National warning centers and civil protection pay; the automation turns repeat manual analysis into a reviewable draft, saving duty-officer hours per event.
- Testing and validation: Trigger-to-product latency tests with recorded event replays; idempotency tests confirming duplicate events do not duplicate runs; confirmation workflow audit checks.

### V-033 - Damage inspection triage and prioritization engine

- Description: Fuses imagery-derived damage proxies, building criticality, lifeline dependency and social vulnerability into a ranked field inspection queue, replacing first-come-first-served crew assignment. Recomputes priorities as new evidence arrives and explains each ranking through its contributing factors so team leads can override with recorded reasons. Positioned explicitly as decision support; field verification remains the authoritative record.
- User problem: Inspection crews are dispatched in arrival order of reports, so critical facilities wait behind low-consequence inspections while imagery and sensor evidence pile up unexploited.
- Target user: rapid evaluation program leads, building department chiefs, civil protection operations sections, utility inspection coordinators
- Dependencies: V-016; V-017; V-007; V-008; V-025
- Required components: evidence fusion scoring model with documented weights; recompute-on-new-evidence job trigger; ranking explanation panel (factor contributions); override workflow with recorded justification; crew assignment queue integration; backlog burn-down analytics
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Municipal building departments and civil protection agencies pay; prioritized inspection directly shortens reoccupancy decisions and declaration documentation.
- Testing and validation: Ranking stability tests under evidence perturbation; explanation factor decomposition unit tests; override audit trail verification.

### V-034 - Post-disaster recovery progress monitoring

- Description: Longitudinal monitoring of recovery: repeated imagery epochs, field status updates and permit data combined into parcel and zone-level recovery states (debris removal, repair, rebuild, occupied) with trend dashboards by neighborhood. Tracks recovery plan milestones against declared targets, with debris cleanup, road repairs and utility restoration as first-class tracked activities. Change alerting flags zones whose progress stalls.
- User problem: Recovery drags on for years and nobody can answer what share of a damaged neighborhood has actually rebuilt, so funding justifications rest on anecdotes.
- Target user: long-term recovery managers, planning departments, disaster recovery program auditors, reconstruction NGOs
- Dependencies: V-025; V-026; E dept imagery time series; X dept permit integration; object storage for imagery
- Required components: epoch-based imagery comparison viewer; recovery state taxonomy with field-verified transitions; permit and inspection data join; zone-level recovery metrics dashboards; milestone tracking against recovery plan targets; stalled-zone change alerting
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Recovery agencies and donor-funded reconstruction programs pay; measurable recovery progress is increasingly demanded by funders and affected communities.
- Testing and validation: State-transition consistency tests (no regression without recorded cause); imagery epoch alignment accuracy checks; metric recomputation reproducibility.

### V-035 - Cascading lifeline failure scenario analysis

- Description: Scenario tool exploring interdependency-driven cascades: when a hazard disables a lifeline node (substation, pump station, exchange), graph traversal propagates service loss to dependent facilities and population through curated dependency tables with depth, duration and recovery parameters. Produces cascade timelines, loss-of-service maps and downstream shelter and hospital impact notes. A planning instrument with deliberately simplified logic, explicitly not a utility-grade simulation.
- User problem: Facility-level planning ignores that losing one substation can idle hospitals, water treatment and shelters simultaneously, so plans discover cascades only during events.
- Target user: resilience planners, utility emergency managers, civil protection risk analysts, public health preparedness staff
- Dependencies: V-007; V-027; V-009; graph processing engine; dependency data curation tools
- Required components: lifeline dependency graph editor with source curation; cascade propagation runner (depth, duration, recovery parameters); loss-of-service map rendering; downstream exposure and facility impact summary; scenario comparison across hazard severities; documented limitation notes and validation guidance
- Provenance: proposed
- Complexity: very-high
- Priority: P2
- Commercial potential: Utilities and critical infrastructure resilience grant programs pay; interdependency planning is a recognized gap in resilience funding.
- Testing and validation: Propagation logic unit tests on synthetic dependency graphs with hand-traced cascades; sensitivity runs across parameter ranges; documented expert review protocol for curated dependency tables.

