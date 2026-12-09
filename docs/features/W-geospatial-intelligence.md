# Department W: Geospatial Intelligence and Public Safety

35 features (target 35).

### W-001 - Imagery analysis workspace

- Description: Dedicated imagery analysis environment with measurement tools (point, line, area, height estimation), annotation and bookmark management, multi-view swipe and flicker comparison, and coordinate readouts in multiple formats. Organizes work by AOI and case with analysis notes attached to geometries. Capabilities follow patterns established in ArcGIS Pro image analysis and comparable desktop tooling.
- User problem: Analysts juggle desktop packages and ad hoc viewers, and their measurements and annotations never attach to a case record.
- Target user: imagery analysts, civilian geospatial intelligence officers, satellite tasking coordinators, OSINT researchers working with licensed sources
- Dependencies: E dept image services; object storage for imagery; W-013
- Required components: dynamic image service client with band and histogram controls; measurement toolset (distance, area, height estimation); swipe, flicker and split multi-view comparison; annotation and bookmark layer per case; coordinate readout (DD, DMS, MGRS, USNG); analysis notes attached to features
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Public safety agencies, civil protection units and licensed commercial imagery customers pay; analysis productivity is the core purchase driver.
- Testing and validation: Measurement accuracy tests against survey-grade reference targets; view-state persistence and coordinate conversion round-trip tests.

### W-002 - Multi-temporal change detection workflow

- Description: Guided change detection over imagery epochs: paired-date processing with change highlight rasters, vector change candidate extraction and analyst review queues that classify confirmed, rejected or pending changes. Supports pixel-based difference methods and object-based comparison on segmented features. Maintains epoch provenance so every change claim traces back to its source image pair.
- User problem: Change detection results are rasters nobody trusts, and analysts eyeball image pairs manually without a repeatable review trail.
- Target user: imagery analysts, environmental compliance inspectors, infrastructure monitoring staff, land management officers
- Dependencies: E dept image processing; W-001; task queue service
- Required components: epoch pair manager; change detection jobs (raster difference, index change, object comparison); change candidate vectorization; review queue with confirmed, rejected and pending states; epoch and sensor provenance stamping; change history layers per AOI
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Agencies monitoring land, assets and compliance pay; structured change review converts raw processing into defensible findings.
- Testing and validation: Detection benchmark on seeded synthetic changes; review workflow state machine tests; provenance chain integrity checks.

### W-003 - Object-based feature extraction for civilian inventories

- Description: Extracts and refreshes feature inventories from imagery - building footprints, roads, water bodies, agricultural parcels - using segmentation and classification workflows, including managed deep learning inference following the pattern of ArcGIS image analysis deep learning tools. Extracted features enter review queues before publication into authoritative layers. Trained models are versioned with training data references and limitation notes.
- User problem: Inventories of buildings and assets drift out of date because manual digitizing cannot keep pace with imagery refresh cycles.
- Target user: national mapping agency production teams, infrastructure operators, municipal GIS departments, humanitarian baseline mapping units
- Dependencies: E dept image processing; model registry service; W-002
- Required components: segmentation job runner; classification and deep learning inference adapter with model version pinning; extraction review and edit UI; authoritative layer publication workflow; model card registry (training data, limitations); batch job throughput monitoring
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Mapping agencies and infrastructure operators pay; inventory refresh at scale replaces repeated manual digitizing contracts.
- Testing and validation: Extraction quality sampling against manually digitized control sets; model version regression tests; publication gating tests confirming unreviewed features are never promoted.

### W-004 - Multi-source data overlay and fusion canvas

- Description: Fusion canvas that co-registers raster, vector, streaming and tabular sources into one analytical view with per-layer transparency, temporal filtering and cross-layer selection. Handles differing datums and resolutions with documented transformation choices, and supports saved fusion views that teams can share and reload identically. Designed for combining open, licensed and internal sources side by side.
- User problem: Multi-source work means juggling browser tabs and desktop sessions, and nobody can reproduce the exact overlay a finding was based on.
- Target user: civilian intelligence analysts, environmental compliance teams, humanitarian information managers, infrastructure security staff
- Dependencies: PostGIS; GDAL; W-013; coordinate transformation services
- Required components: multi-source layer compositor with resampling controls; datum and projection reconciliation with logged choices; temporal filter across heterogeneous layers; cross-layer selection and attribute pinning; shareable saved fusion snapshots; layer source and license badge display
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: All professional user groups pay; reproducible fusion of licensed and open sources is the daily work the platform must support.
- Testing and validation: Co-registration accuracy tests on known control points; saved view determinism (reload reproduces identical layer stack); datum transformation unit tests.

### W-005 - Full-motion and UAV video georeferencing and annotation

- Description: Ingests full-motion video and UAV footage with telemetry-based georeferencing onto the map (ArcGIS FMV-style capability), providing moving sensor footprint display, frame-level annotation, snapshot capture with coordinates and event bookmarking. Where telemetry is absent, supports manual georeferencing against the basemap with documented confidence. Outputs feed evidence packages and zone monitoring events.
- User problem: Video evidence and UAV footage live as files on laptops, disconnected from the map and from the incidents they relate to.
- Target user: public safety video analysts, search and rescue teams, infrastructure inspection units, civil protection reconnaissance teams
- Dependencies: W-001; video streaming services; telemetry parsers
- Required components: telemetry-based georeferencing (MISB-style metadata concept); moving sensor footprint and frame centerline display; frame annotation and bookmark timeline; snapshot-to-map capture with coordinate stamp; manual georeferencing fallback workflow; video event export to case files
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Public safety agencies and inspection operators pay; georeferenced video turns raw footage into mappable evidence.
- Testing and validation: Georeferencing accuracy tests with telemetry-simulated flights over surveyed areas; annotation timeline integrity tests.

### W-006 - Imagery collection planning and tasking request tracker

- Description: Plans imagery collection over areas of interest: tracks tasking requests to commercial providers or national assets through request, acceptance, capture and delivery states, with coverage prediction footprints and gap reporting against monitoring requirements. Consolidates deliveries into the imagery library with case linkage. Fills the management layer between raw tasking portals and analysis workflows.
- User problem: Tasking requests are tracked in email threads and spreadsheets, so monitoring programs discover coverage gaps only after the fact.
- Target user: satellite tasking coordinators, imagery program managers, monitoring project leads, UAV fleet planners
- Dependencies: W-001; commercial tasking portal APIs (integration level); object storage for imagery
- Required components: tasking request register with lifecycle states; coverage footprint prediction from orbit or flight parameters; requirement-to-coverage gap reports; delivery ingestion and case linkage; provider and license metadata registry; missed-collection escalation notes
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Imagery program managers and monitoring projects pay; they already purchase tasking and want consolidated tracking across providers.
- Testing and validation: Footprint prediction geometry tests against known orbit simulation cases; lifecycle state machine tests; gap report arithmetic checks.

### W-007 - Geofence designer and zone library

- Description: Authoring environment for operational zones: geofences for monitoring (no-go areas, event perimeters, restricted construction sites, environmental buffer zones) with validity periods, schedule rules and metadata including owner and legal basis. Zones are versioned with effective dating and organized in typed libraries with sharing scopes. Designed to be consumed by the monitoring and alerting features.
- User problem: Zone definitions scatter across projects and files, and stale zones keep triggering alerts for rules that were retired months ago.
- Target user: civilian facility security staff, environmental compliance officers, event safety teams, site and airspace managers
- Dependencies: PostGIS; W-014; versioned data services
- Required components: zone editor with validity periods and schedules; zone metadata schema (owner, legal basis, review date); versioned zone library with sharing scopes; zone health review dashboard (expired, unowned zones); bulk import from existing regulation layers; zone change audit trail
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Facility operators, environmental agencies and event authorities pay; unmanaged zones are an operational liability they actively want to fix.
- Testing and validation: Schedule and validity rule unit tests; versioned retrieval tests confirming queries honor effective dating; import fidelity checks.

### W-008 - Zone monitoring and automated geofence alerting

- Description: Evaluates live asset and feed positions against active geofences: entry, exit, dwell and speed events published to the event bus with alert routing to dashboards, notification channels and case creation. Hysteresis and track-quality rules suppress flapping from noisy GPS traces, and per-zone policies support quiet hours. Every alert retains the position evidence that triggered it.
- User problem: Dispatchers watch screens manually and still miss zone breaches, or drown in duplicate alerts from jumpy tracker signals.
- Target user: civilian security operations centers, fleet and site managers, environmental response duty officers, event safety controllers
- Dependencies: W-007; Kafka-style event streaming; real-time feed ingestion; W-012
- Required components: streaming geofence evaluation engine; event taxonomy (entry, exit, dwell, speed); hysteresis and track-quality filters; alert routing rules (channels, rosters, case creation); quiet hours and per-zone policy configuration; triggering position evidence retention
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Facility security, logistics and environmental agencies pay; reliable geofence alerting replaces manual watch-keeping shifts.
- Testing and validation: Synthetic track replay tests covering breach, flap and dwell scenarios with expected event sets; latency benchmarks on the streaming path.

### W-009 - Privacy-aware activity pattern analysis

- Description: Analyzes anonymized, aggregated movement and activity patterns (footfall densities, origin-destination matrices, dwell distributions) from consented or licensed mobility datasets, with privacy safeguards built into the pipeline: spatial and temporal aggregation floors, small-count suppression and exclusion of persistent individual tracking. Analysts work on aggregates; raw traces are never exposed to the analysis layer. Outputs support event planning, transport provision and emergency preparedness studies under privacy officer review.
- User problem: Agencies need population activity insight for planning but face legal and ethical limits on tracking individuals, and desktop tools offer no enforced privacy guarantees.
- Target user: urban mobility planners, event safety planners, emergency preparedness analysts, privacy officers reviewing analyses
- Dependencies: licensed mobility data ingestion; V-010; Keycloak-style ABAC; privacy policy engine
- Required components: aggregation engine with configurable spatial and temporal floors; small-count suppression and rounding rules; origin-destination matrix computation; density heatmap analytics; query-layer policy enforcement (no raw trace access); analysis audit log reviewed by privacy officers
- Provenance: hybrid
- Complexity: very-high
- Priority: P2
- Commercial potential: Municipal planning and transport agencies pay for licensed mobility analytics; enforced privacy controls are what make procurement legally approvable.
- Testing and validation: Suppression unit tests confirming no cell below the aggregation floor ever returns; re-identification risk review on synthetic datasets; penetration checks that raw traces are unreachable from analysis roles.

### W-010 - Sensitive feature masking and redaction toolkit

- Description: Toolkit for removing or generalizing sensitive content before publication: feature masking (suppression or geometry generalization of schools, shelters, protected persons' addresses), raster pixel redaction for imagery releases, and format-aware export that refuses unmasked outputs when policy requires. Masking is applied non-destructively through publication-time rules with audit records of who released which version. Complements access labels (W-014) by governing data that leaves the platform.
- User problem: Sensitive layers leak into public PDFs and data portals because redaction is manual, per-map and easily forgotten.
- Target user: data publication officers, GIS administrators, civil protection communications staff, privacy officers
- Dependencies: W-014; W-029; publication services; GDAL
- Required components: feature masking rule set (suppress, generalize, geometry shift); raster redaction filters (pixelization, region removal); publication-time policy hooks that refuse unmasked export; non-destructive masking with audit records; release version registry; pre-publication checklist validator
- Provenance: hybrid
- Complexity: high
- Priority: P1
- Commercial potential: Government GIS programs pay; publication compliance failures carry legal exposure and redaction tooling is largely missing today.
- Testing and validation: Rule engine unit tests confirming masked features are absent or generalized in every export format; audit record completeness checks; adversarial tests attempting unmasked export paths.

### W-011 - Critical infrastructure site monitoring

- Description: Monitoring profiles for critical infrastructure sites (energy, water, communications, transport nodes) combining scheduled imagery epochs, change detection results, status feeds and inspection records in a per-site timeline. Flags material changes against baseline for analyst review and supports watch-list prioritization. Civilian focus: resilience and continuity of essential services, aligned with critical infrastructure resilience programs.
- User problem: Infrastructure owners and civil protection lack a consolidated site view, so changes appear in unrelated reports and nobody connects them to site risk.
- Target user: infrastructure resilience officers, civilian utility security managers, civil protection critical infrastructure liaisons, regulators
- Dependencies: W-002; W-008; W-004; status feed adapters
- Required components: site profile registry with baseline imagery epochs; change watch rules per site; inspection and condition record timeline; material-change review queue; watch-list dashboard with risk notes; site report generator for continuity planning
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Utilities, transport operators and regulators pay; continuity regulations increasingly require documented site monitoring.
- Testing and validation: Change watch rule tests with seeded site changes; timeline reconstruction integrity; review queue routing assertions.

### W-012 - Multi-feed alert correlation across heterogeneous sources

- Description: Correlates alerts arriving from spatial and non-spatial feeds - geofence events, sensor thresholds, weather warnings, incident reports, status feeds - using space-time proximity, entity linkage and user-defined correlation rules, collapsing duplicate signals into consolidated incidents with provenance of contributing feeds. Includes explainable grouping showing why alerts merged, plus manual split and merge controls. Built on Kafka-style streaming with the correlation stage after ingestion; complements single-indicator thresholding engines rather than duplicating them.
- User problem: One real-world event produces a dozen alerts in five systems, and duty officers triage duplicates while missing the pattern connecting them.
- Target user: operations center duty officers, emergency dispatch supervisors, environmental response coordinators, infrastructure watch officers
- Dependencies: Kafka-style event streaming; W-008; W-011; V-012; PostGIS
- Required components: streaming correlation engine (space-time, entity and rule-based); consolidated incident register with feed provenance; explainable grouping view; manual merge and split controls with audit; correlation rule editor and testing sandbox; duplicate suppression statistics
- Provenance: hybrid
- Complexity: very-high
- Priority: P1
- Commercial potential: Operations centers and utilities pay; alert fatigue is a documented operational cost and correlation is the standard remedy in adjacent monitoring domains.
- Testing and validation: Correlation precision and recall tests on scripted multi-feed scenario replays; rule sandbox determinism; merge and split audit integrity.

### W-013 - Open dataset connector library

- Description: Curated connector library for open and licensed external datasets relevant to public safety and intelligence-adjacent work: satellite basemaps and detection feeds, administrative boundaries, population grids, hydrography, transport networks, humanitarian datasets (OCHA HDX-style concept references) and environmental monitor feeds. Each connector declares license, update cadence, citation requirements and quality notes, with caching under a documented staleness policy. OSINT-style open sources are integrated under the same governance as licensed data.
- User problem: Analysts re-download the same open datasets into personal folders, and products lose citations and license compliance along the way.
- Target user: analysts across public safety, humanitarian and environmental teams, GIS librarians, data stewardship officers
- Dependencies: Q dept catalog services; W-004; cache services
- Required components: connector registry with license and cadence metadata; scheduled refresh jobs with staleness badges; citation string generator per dataset; local cache with documented invalidation; quality and known-issues notes per source; usage audit for license compliance
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Platform subscription value for all customers; agencies pay for governance because unmanaged open data use creates citation and audit risk.
- Testing and validation: Connector refresh tests against simulated source schema changes; citation output snapshot tests; cache invalidation behavior tests.

### W-014 - Compartmentalized access labels for sensitive layers

- Description: Attribute-based access control over sensitive geospatial layers using compartment labels (need-to-know categories, case bindings, organization scopes) evaluated through an identity provider following Keycloak-style ABAC patterns. Layers, features and attribute fields can carry labels, and query results are filtered per session at row and column level rather than only per layer. Clearance changes take effect without re-publishing data, with full decision logging and reason codes.
- User problem: A single GIS group permission model forces all-or-nothing access, so sensitive layers are either overexposed or shadow-copied outside the platform.
- Target user: GIS security administrators, data custodians, agency compliance officers, operations center managers
- Dependencies: Keycloak-style ABAC identity provider; Q dept catalog services; PostGIS row-level security
- Required components: label taxonomy and assignment service (layer, feature, field scopes); policy decision point integrated with the identity provider; session-level row and column filtering; decision logging with reason codes; compartment inheritance rules for derived products; access review report for auditors
- Provenance: existing-industry
- Complexity: very-high
- Priority: P0
- Commercial potential: All public safety and intelligence-adjacent agencies pay; data protection law and need-to-know policy make fine-grained access a purchase requirement.
- Testing and validation: Access matrix tests across role and label combinations; row and column filter correctness suites; decision log completeness verification; escalation attempt denial tests.

### W-015 - Chain of custody for imagery and evidence

- Description: Evidence-grade custody tracking for imagery, video and derived products: every acquisition, transformation, annotation, export and handoff is recorded as an append-only custody event with actor, time, method and checksum, so a finding presented in legal or review settings can be reconstructed end to end. Derived products inherit lineage from sources automatically. Hash verification jobs detect alteration of archived originals, and break-glass access requires mandatory justification.
- User problem: When imagery analysis supports legal proceedings or internal reviews, agencies cannot prove what the original file was and who altered what, so evidence gets challenged.
- Target user: evidence custodians, public safety legal advisors, imagery analysts, civilian oversight and internal review staff
- Dependencies: W-001; W-026; object storage with integrity checks; audit logging service
- Required components: append-only custody event log; checksum registration on ingest (standard hash algorithms); lineage graph service linking sources to derivatives; hash verification jobs on archive; custody certificate export per artifact; break-glass access procedure with justification capture
- Provenance: proposed
- Complexity: high
- Priority: P1
- Commercial potential: Public safety agencies and oversight bodies pay; evidentiary defensibility is increasingly demanded by prosecutors and review boards.
- Testing and validation: Tamper simulation tests confirming modified archive files fail verification; lineage reconstruction round-trips; custody certificate content audits.

### W-016 - Data sharing agreement enforcement

- Description: Encodes data sharing agreements as machine-enforceable policies: permitted purposes, retention windows, redistribution rights and geographic scope, attached to datasets at registration. The platform enforces limits at query and export time - blocking exports beyond agreed scope and starting retention countdowns - and produces compliance reports per agreement. Agreement owners receive expiry and potential-breach alerts instead of discovering violations at audit.
- User problem: Sharing agreements are PDF contracts nobody can check at runtime, so license terms are violated accidentally and found only in audits.
- Target user: data stewardship officers, legal counsel for data programs, inter-agency partnership managers, platform administrators
- Dependencies: W-014; Q dept metadata services; policy engine; audit logging service
- Required components: agreement policy schema (purpose, retention, redistribution, scope); registration-time policy attachment; query and export enforcement hooks; retention countdown and expiry alerts; per-agreement compliance reporting; violation investigation workbench
- Provenance: proposed
- Complexity: very-high
- Priority: P1
- Commercial potential: Data providers and partner agencies pay; enforceable agreements reduce legal risk and unlock data deals that legal teams currently refuse.
- Testing and validation: Policy enforcement tests across purpose, scope and retention combinations; expiry countdown simulations; compliance report reconciliation against manually audited samples.

### W-017 - Operations center dashboard suite

- Description: Real-time dashboard suite for operations centers following the ArcGIS Dashboards concept: live indicators, map panels, event feeds and gauge elements driven by the platform streaming layer, with wall-display layouts and operator-specific views. Supports filtering drill-downs by zone, incident and time window, plus read-only partner and public variants. Dashboards are configuration rather than code, so units build their own under layout governance.
- User problem: Operations centers rebuild dashboards per event in presentation software, and indicators go stale mid-shift without anyone noticing.
- Target user: operations center managers, duty officers, emergency dispatch supervisors, partner agency liaison staff
- Dependencies: W-008; W-012; V-021; WebSocket streaming
- Required components: dashboard builder with element library (indicators, lists, maps, gauges, feeds); streaming data bindings with staleness indicators; wall display layout profiles; operator filter presets and drill-downs; read-only partner and public variants; refresh rate performance thresholds
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Operations centers across agencies pay; dashboards are the visible daily-use layer that justifies platform adoption.
- Testing and validation: Streaming update latency tests under load; layout rendering regression suite; staleness indicator behavior tests.

### W-018 - Patrol and coverage planning for public safety agencies

- Description: Civil patrol planning: allocates patrol areas and beats across demand-weighted grids, computes historical coverage statistics by area and shift, and highlights coverage gaps against call density. Supports shift template design and what-if comparisons when staffing changes. Built for police, ranger and security services in a civilian community-safety framing, with coverage transparency reports designed for oversight bodies.
- User problem: Patrol allocation follows habit rather than demand, and commanders cannot show oversight bodies why areas are covered the way they are.
- Target user: civilian police patrol commanders, park ranger supervisors, campus and transit security managers, community safety partnerships
- Dependencies: W-019; network routing engine; PostGIS
- Required components: demand-weighted grid builder from call and incident data; beat and patrol area allocation editor; coverage statistics by shift template; gap identification against demand grids; what-if staffing scenario comparison; oversight-facing coverage transparency reports
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Police departments, park services and campus security pay; coverage transparency increasingly features in community oversight requirements.
- Testing and validation: Allocation coverage arithmetic tests; scenario comparison determinism; historical coverage recomputation against recorded shift logs.

### W-019 - Emergency call hotspot mapping and spatial crime analysis

- Description: Spatial crime and call-for-service analysis: hotspot surfaces from call and incident records using standard optimized hot spot analysis methods, repeat-location identification, temporal period comparisons and density change reporting. Includes a record quality panel (geocoding match rates) and method documentation so results are defensible in community meetings. Disaggregation thresholds prevent labeling whole neighborhoods from sparse counts.
- User problem: Crime and call analysis is done sporadically with inconsistent methods, so hotspot claims vary by analyst and erode community trust.
- Target user: crime analysts, police planning units, community safety partnership coordinators, emergency communications managers
- Dependencies: CAD and records data ingestion; PostGIS; statistical analysis services
- Required components: optimized hot spot computation with documented parameters; repeat location analysis; period-over-period temporal comparison; record quality panel with geocoding match rates; method documentation generator per product; disaggregation thresholds against sparse-count overreach
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Police departments and emergency communications centers pay; crime analysis staffing is standard and consolidated tooling improves their workflow.
- Testing and validation: Statistical method tests against reference implementations on published sample datasets; geocoding quality metric verification; disaggregation rule unit tests.

### W-020 - Environmental compliance monitoring

- Description: Monitors permitted activities and environmental compliance spatially: permit site registry with condition boundaries, inspection scheduling and records, change detection alerts inside permit buffers (clearing, construction, discharge points), and enforcement case tracking with evidence linked to imagery and field reports. Serves environmental regulators and compliance units with defensible, time-stamped records. Enforcement angle distinguishes this from general environmental monitoring dashboards in the Environmental Intelligence department.
- User problem: Compliance teams discover violations through complaints because permit conditions are paper documents disconnected from imagery and site records.
- Target user: environmental inspectors, permitting agencies, conservation officers, water and land regulators
- Dependencies: W-002; W-008; permit registry integration; W-025
- Required components: permit site registry with condition geometry; buffer-based change alert rules; inspection scheduling and record capture; enforcement case tracker with evidence links; violation history per site and permittee; compliance status public register export
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Environmental regulators pay; monitoring mandates outpace inspection staffing, making change-alert tooling a force multiplier.
- Testing and validation: Buffer alert tests with seeded permit-boundary changes; case lifecycle and evidence linkage integrity; scheduling rule unit tests.

### W-021 - Border and coastal civil monitoring support

- Description: Supports civilian border and coastal monitoring tasks: shoreline change tracking, coastal erosion and flood risk watch, maritime zone awareness for coast guard civil missions (search and rescue readiness, marine pollution watch, fisheries compliance support) and cross-agency incident coordination views. Framed for civil protection, coast guard civil functions and environmental agencies, with humanitarian duty emphasis such as distress response readiness. Not oriented toward enforcement targeting of individuals.
- User problem: Coastal civil agencies track erosion, pollution and distress readiness in separate systems, so the civil maritime picture is assembled manually per incident.
- Target user: coast guard civil mission planners, coastal management agencies, maritime rescue coordination centers, marine environmental officers
- Dependencies: W-022; W-004; W-008; coastal monitoring datasets
- Required components: shoreline epoch comparison toolkit; marine pollution watch layers via detection feed integration; SAR readiness coverage views (station ranges, response isochrones); fisheries compliance support layers (zone registries, licensed data); multi-agency incident coordination view; civil mission reporting templates
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Coast guards and coastal management agencies pay; civil maritime missions require fused views they currently assemble ad hoc.
- Testing and validation: Shoreline comparison validation on benchmark coastal epochs; response isochrone accuracy tests; pollution layer ingestion fidelity.

### W-022 - AIS vessel overlay and coastal traffic analysis

- Description: Ingests AIS vessel positions from public research feeds or licensed commercial feeds for coastal traffic analysis: traffic density heatmaps, port call patterns, anchorage usage and anomaly flags such as loitering or signal gaps, rendered alongside marine zones and environmental sensitivities. Used for pollution response planning, fisheries zone awareness and port safety studies. Assumes lawful data sources with license terms recorded in the catalog.
- User problem: Maritime situational products ignore vessel traffic because AIS data handling is a specialist task outside the GIS team's reach.
- Target user: port authorities, marine pollution response planners, fisheries monitoring agencies, coastal emergency managers
- Dependencies: AIS feed ingestion (public and licensed sources); W-004; time-series storage; Kafka-style event streaming
- Required components: AIS message ingestion with validation and deduplication; track construction from position reports; traffic density and port call analytics; anomaly flags (loitering, speed, gaps) with review queue; marine zone and sensitivity overlays; historical traffic study exports
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Port authorities and marine agencies pay; AIS analytics products exist commercially and agencies want them inside their governed platform.
- Testing and validation: Track construction tests with synthetic AIS message sequences; anomaly flag behavior on scripted scenarios; density analytics mass-balance checks.

### W-023 - Humanitarian access mapping

- Description: Humanitarian access products following OCHA practice: access constraint registers (administrative, civil security context, seasonal) as structured layers with source attribution and dating, access severity mapping by area, negotiation-support briefs and movement constraint timelines for humanitarian coordination. Enforces strict neutrality framing and source discipline. Products serve coordination meetings, not operational targeting.
- User problem: Access information sits in narrative reports and meeting notes, so humanitarian coordinators cannot see where constraints concentrate or how they changed.
- Target user: OCHA-style humanitarian information management officers, access and negotiation teams, civilian NGO security advisors, cluster coordinators
- Dependencies: W-004; W-013; W-014; OCHA dataset concept references
- Required components: access constraint register schema (type, source, date, severity, confidence); access severity mapping by administrative unit; constraint change timeline; negotiation-support brief templates; source attribution and dating enforcement; coordination meeting map outputs
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: UN agencies and NGO consortia pay from coordination budgets; standardized access mapping reduces duplicated data work across partners.
- Testing and validation: Schema validation tests with sample constraint records; change timeline integrity; attribution completeness audits confirming no undated or unsourced entries.

### W-024 - IDP camp and humanitarian site mapping

- Description: Registry and mapping of displacement sites (camps, collective centers, spontaneous settlements) with site extent polygons, estimated population figures carrying source and date, service infrastructure points (water points, health posts, sanitation) and monitoring indicators over time. Supports site expansion tracking through imagery comparison and coordination products for camp management actors. Follows humanitarian dataset conventions used by OCHA partners.
- User problem: Site data from camp management agencies is inconsistent in format and currency, so coordination maps undercount or double count sites.
- Target user: camp coordination and camp management officers, humanitarian GIS officers, shelter cluster leads, water and sanitation coordinators
- Dependencies: W-013; W-002; E dept imagery services; OCHA dataset concept references
- Required components: site registry with extent, population (value, source, date) and status; service infrastructure point schema aligned to sector standards; imagery-based expansion review workflow; site monitoring indicator time series; coordination map products per data collection round; duplicate site reconciliation tooling
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: UN agencies, NGO consortia and donors pay; camp data consolidation is a recurring funded activity in displacement responses.
- Testing and validation: Registry validation tests confirming population entries require source and date; duplicate reconciliation unit tests; expansion review workflow state tests.

### W-025 - Case file and evidence package assembly

- Description: Assembles geospatial case files: curated map snapshots, imagery extracts, measurement records, annotations and linked documents packaged as versioned situation or evidence products, following incident command situation product and records management practice. Packages carry a manifest of contents, sources, authors and review state, and can be exported with custody certificates (W-015) where required. Includes review and approval workflow before release.
- User problem: Findings scattered across map screenshots and emails cannot be assembled into a coherent, attributable package when leadership, partners or counsel need one.
- Target user: civilian analysts and investigators, situation unit leaders, compliance inspectors, oversight reviewers
- Dependencies: W-001; W-015; W-026; document management integration
- Required components: case file workspace with curated content collections; map snapshot generator with locked view state; manifest builder (contents, sources, authors, timestamps); review and approval workflow with states; export packaging (PDF, data bundle) with custody option; package version registry
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Agencies pay; defensible packaging shortens legal review and is a standing requirement in oversight and compliance contexts.
- Testing and validation: Manifest completeness tests confirming every listed artifact is present and hash-consistent; approval workflow state tests; export format conformance checks.

### W-026 - Audit-grade activity and product reporting

- Description: Generates audit-grade reports of platform activity and analytical products: who accessed which sensitive layers, what products were derived from which sources, which exports occurred and under what policy context, rendered into auditor-ready formats with reproducible query definitions. Reports can be scheduled or produced on demand for oversight bodies, data protection officers and internal review. Built on the decision and access logging of W-014 and W-015, and distinct from the data catalog lineage tracking maintained by the GDI department.
- User problem: When auditors or oversight boards ask who used sensitive data and for what, agencies reconstruct answers manually from scattered logs.
- Target user: data protection officers, internal auditors, oversight and review boards, agency compliance managers
- Dependencies: W-014; W-015; audit logging service; reporting services
- Required components: audit event store with standardized event schema; report templates (access, derivation, export, policy context); reproducible query definitions attached to each report; scheduled report delivery with recipient registry; anomaly review lists for compliance triage; report integrity sealing (hash of report and inputs)
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Compliance budgets across agencies pay; audit readiness is a recurring legal requirement rather than a nice-to-have.
- Testing and validation: Event store schema conformance tests; report reproducibility checks (re-run yields identical outputs); access anomaly detection benchmark on synthetic logs.

### W-027 - Missing person search area planning

- Description: Search planning for missing persons in wilderness, coastal and disaster displacement contexts: last known point workflows, theoretical search area bounding from movement models and terrain, probability grid construction for resource allocation, and search segment assignment with completion tracking, following established land search and rescue planning practice. Post-search debrief records update case history for future planning. Civilian SAR application only.
- User problem: SAR coordinators assemble search areas from experience and paper maps, and probability coverage of completed segments is hard to account for under pressure.
- Target user: search and rescue coordinators, civil protection SAR units, park services, maritime rescue auxiliary teams
- Dependencies: network and terrain analysis services; W-001; V-025; DEM derivatives
- Required components: last known point case setup with timeline capture; search area bounding tools (movement distance models by subject category); probability grid editor and statistics; segment assignment with completion tracking; terrain and visibility context layers; debrief record templates feeding case history
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: SAR organizations and civil protection budgets pay; structured search planning is trained practice and GIS support is the recognized bottleneck.
- Testing and validation: Area bounding unit tests against published movement model tables; grid statistics verification; segment completion accounting tests.

### W-028 - Public event and crowd safety mapping

- Description: Planning and monitoring maps for public events (festivals, notified assemblies, sports events): site plans with capacity zones, ingress and egress route analysis, medical and safety asset placement, and live occupancy indicators where consent-based counter systems feed the platform. Supports safety officer sign-off products and post-event review. Civilian event safety practice only; no covert monitoring.
- User problem: Event safety plans are static drawings, and live crowd indicators never reach the map where safety commanders coordinate.
- Target user: event safety officers, municipal licensing authorities, crowd management consultants, medical response planners
- Dependencies: W-007; W-008; network routing engine; V-010
- Required components: event site plan editor with capacity zones; ingress and egress route analysis; asset placement registry (medical, fire, barriers); occupancy feed integration from consent-based counter systems; safety sign-off product generator; post-event review analytics
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Municipal licensing authorities and event organizers pay; safety sign-off requirements make mapping a recurring purchase.
- Testing and validation: Route capacity analysis tests on benchmark site plans; occupancy feed simulation tests; sign-off document completeness checks.

### W-029 - Retention and data minimization policy automation

- Description: Automates retention schedules and minimization for sensitive geodata: policy rules that age out or anonymize position tracks, case attachments and imagery derivatives on defined schedules, with legal-hold exceptions and reviewed disposal certificates. Minimization jobs strip or generalize personal identifiers in stored layers where policy allows aggregated retention only. All disposal actions are logged for data protection compliance evidence.
- User problem: Position tracks and case data accumulate indefinitely because deletion is manual and risky, exposing agencies to data protection findings.
- Target user: data protection officers, records managers, GIS administrators, legal counsel
- Dependencies: W-014; W-016; object storage lifecycle services; audit logging service
- Required components: retention policy schema with data class defaults; scheduled aging and anonymization jobs; legal hold registry overriding disposal; disposal certificate generation; minimization transforms (identifier removal, aggregation downgrades); compliance evidence export for supervisors
- Provenance: proposed
- Complexity: high
- Priority: P1
- Commercial potential: Data protection and records budgets pay; automated defensible disposal reduces storage costs and legal exposure.
- Testing and validation: Policy execution tests across data classes and schedule boundaries; legal hold override assertions; disposal certificate audit trail verification.

### W-030 - Joint operations data exchange portal

- Description: Controlled exchange space for multi-agency operations: participating organizations publish agreed layers into a shared operations catalog with per-agreement visibility, contribution provenance and agreed refresh cadences, replacing emailed shapefiles. Includes shared reference data (mutual aid regions, contact grids, resource typologies) maintained jointly. Depends on W-016 for agreement enforcement and W-014 for visibility control; general-purpose GDI publishing belongs to the Q department.
- User problem: Multi-agency response coordination runs on emailed files and stale copies, and nobody knows which version of shared data is current.
- Target user: mutual aid coordinators, regional operations committees, agency GIS leads, emergency management partnership staff
- Dependencies: W-014; W-016; Q dept catalog services; PostGIS
- Required components: shared operations catalog with agreement-scoped visibility; contribution workflow with provenance and cadence metadata; staleness and freshness badges per contribution; shared reference data registry (regions, contacts, typologies); exchange activity audit; onboarding checklist for new partner agencies
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Partnership programs and regional preparedness grants pay; agencies want structured exchange without bespoke portals per partnership.
- Testing and validation: Visibility rule tests across agency and agreement combinations; staleness badge behavior tests; onboarding workflow integration checks.

### W-031 - Coordinate conversion and geodesic measurement toolset

- Description: Professional coordinate toolset: batch conversion across geographic and projected systems including MGRS, USNG and national grids, datum transformation with documented parameters, geodesic distance and area measurement on the ellipsoid, and grid overlay generation for map products. Every conversion records source format, target format and transformation note for operational reports. Coordinate conversion capability of this kind is established in Esri coordinate conversion tools and civilian SAR toolkits; here it serves public safety work.
- User problem: Coordinate formats arrive in every convention and staff convert them by hand, introducing transcription errors into operational reports.
- Target user: dispatch centers, search and rescue teams, field responders, cartographic production staff
- Dependencies: PROJ and GDAL transformation services; D dept cartographic tooling
- Required components: batch coordinate conversion engine (DD, DMS, DDM, MGRS, USNG, national grids); datum transformation registry with parameter provenance; geodesic measurement library (distance, area on ellipsoid); grid overlay generator for map products; conversion history log for operational reports; quick-check validation against known control points
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Broad operational utility across paid seats; a low-cost, high-adoption feature that anchors day-to-day platform stickiness.
- Testing and validation: Conversion round-trip tests against reference geodesy library outputs; control point validation suites per grid system; datum parameter provenance checks.

### W-032 - Illumination and terrain visibility planning

- Description: Environmental visibility analysis for operations planning: sun and moon position with twilight tables for tasking and flight windows, viewshed and inter-visibility analysis over terrain for camera, sensor and observation posts (civilian uses include site security, wildlife observation, event vantage and camera siting), and horizon profile charts. Outputs attach to plans and case files with parameter provenance so analyses are repeatable.
- User problem: Teams schedule aerial captures and camera deployments without checking illumination and visibility, wasting tasking windows and misplacing sensors.
- Target user: imagery tasking planners, civilian site security engineers, wildlife monitoring teams, event safety planners
- Dependencies: DEM derivatives; W-001; astronomical computation library
- Required components: sun and moon position computation with twilight tables; viewshed and inter-visibility analysis on DEM; horizon profile charts from observer points; sensor parameter templates (height, angle, range); flight and capture window recommendation reports; analysis parameter provenance stamping
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in professional subscriptions; saves failed tasking attempts for imagery budget holders and inspection teams.
- Testing and validation: Illumination computation verification against published almanac reference cases; viewshed correctness tests on synthetic DEMs; parameter provenance integrity checks.

### W-033 - Geolocated media verification workflow

- Description: Structured verification of geolocated media (photos, videos, public report location claims): chronolocation checks, landmark matching against reference imagery and terrain, sun angle consistency checks against claimed time, and provenance recording of source, claim and verification outcome. Produces verification confidence notes (corroborated, plausible, refuted, indeterminate) rather than binary verdicts. Used in disaster report verification, incident validation and OSINT-style civil analysis.
- User problem: Crowd and open-source reports reach operations with location claims of wildly varying reliability, and verification happens informally with no record.
- Target user: situation verification desks, humanitarian information officers, public safety communications staff, civilian OSINT researchers
- Dependencies: W-001; W-032; E dept image services; W-025
- Required components: media intake register with claim metadata; landmark matching review workspace against reference imagery; sun angle consistency checker for claimed date, time and place; verification outcome taxonomy with confidence notes; provenance record per media item; verified media map layers for situation products
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Verification desks in humanitarian and civil protection organizations pay; misinformation handling is now a budgeted coordination function.
- Testing and validation: Sun angle checker validation against known photo locations and times; verification workflow state tests; provenance completeness audits.

### W-034 - Ethics and privacy review workflow for intelligence products

- Description: Governance workflow for sensitive analytical products: structured review requests capturing purpose, data sources, subjects involved and legal basis, routed to ethics or privacy reviewers against defined criteria (necessity, proportionality, privacy impact, bias risk), producing recorded decisions and conditions of use. Conditions attach to products so downstream users see restrictions. Civilian oversight orientation: supports public accountability rather than opaque internal approval.
- User problem: Sensitive analyses proceed without documented ethical or privacy review, and agencies cannot show oversight bodies that review actually happened.
- Target user: privacy officers, public agency ethics boards, product owners of sensitive analyses, oversight body staff
- Dependencies: W-014; W-016; W-026; workflow engine
- Required components: review request schema (purpose, sources, subjects, legal basis); reviewer routing with role-based queues; decision records with conditions of use; product-bound condition display downstream; review outcome analytics (types, turnaround, conditions); oversight-facing summary reports
- Provenance: proposed
- Complexity: medium
- Priority: P2
- Commercial potential: Oversight and compliance budgets pay; documented review protects agencies legally and is increasingly demanded by civilian oversight boards.
- Testing and validation: Routing and state machine tests across review paths; condition propagation tests to downstream products; oversight report completeness checks.

### W-035 - Community safety communication products

- Description: Public-facing community safety products derived from analysis layers: neighborhood safety bulletins with hotspot context, prevention campaign maps, resilience and preparedness communications, and transparency reports on patrol coverage or response patterns. Templates enforce aggregation thresholds, avoid stigmatizing granularity and document methods in plain language. Publication workflow includes privacy review hooks from W-034.
- User problem: Community safety communications are ad hoc, sometimes expose granular data, and erode trust when methods are unclear.
- Target user: community policing liaison staff, civil protection communications officers, neighborhood safety partnership coordinators, public information officers
- Dependencies: W-019; W-018; W-034; D dept cartographic tooling
- Required components: product templates with enforced aggregation thresholds; plain-language method note generator; pre-publication privacy review hook (W-034 workflow); multilingual variant support; distribution tracking per channel; feedback capture linked to product versions
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Community policing and civil protection communications budgets pay; trust-building products are tied to oversight and engagement mandates.
- Testing and validation: Threshold enforcement tests confirming below-floor cells are suppressed in all outputs; template rendering regression; privacy review gate behavior tests.

