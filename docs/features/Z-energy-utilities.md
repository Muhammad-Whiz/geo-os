# Department Z: Energy and Utilities

35 features (target 35).

### Z-001 - Electric grid base mapping

- Description: Maps the distribution network as a connectivity-aware model: substations, feeders, switches, fuses, transformers, service points and conductors with real electrical connectivity, not just line geometry. Phase and voltage attributes travel with every element so downstream analysis sees which phase serves which customer. Follows the modeling approach popularized by ArcGIS Utility Network and Smallworld GIS: features connect through associations and containment rather than coincidence of geometry.
- User problem: Networks drawn as anonymous lines cannot answer which transformer feeds which customer, so outage response and planning work from guesses.
- Target user: utility GIS administrators, distribution planners, operations supervisors
- Dependencies: PostGIS; Z-005
- Required components: utility network schema; connectivity association model; phase attribute propagation; diagram generation hooks
- Provenance: existing-industry
- Complexity: very-high
- Priority: P0
- Commercial potential: Distribution utilities pay because regulatory reporting, outage response and capital planning all consume this model.
- Testing and validation: Load a reference feeder model; tracing from any switch must return the expected customer set and phase propagation must match the reference model exactly through switches and transformers.

### Z-002 - Transmission network mapping

- Description: Maps transmission lines, towers, circuits, bays and terminations with circuit continuity across voltage levels. Supports multi-circuit corridors where several circuits share one right-of-way with separate ownership and status. Line attribute sets cover conductor type, rating basis and voltage class with source citations per attribute.
- User problem: Transmission records fragment across corridor maps and circuit sheets, so shared-corridor work risks disturbing the wrong circuit.
- Target user: transmission planners, line maintenance engineers, corridor managers
- Dependencies: Z-001; Z-022
- Required components: circuit continuity model; corridor association layer; attribute citation store
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Transmission owners and regional operators pay because interconnection studies and maintenance clearances depend on it.
- Testing and validation: Trace each circuit end to end through a multi-circuit test corridor; continuity must hold with correct ownership separation and every mapped attribute must carry its citation.

### Z-003 - Connectivity tracing and isolation planning

- Description: Traces electrically upstream and downstream from any device: which customers de-energize if this switch opens, which devices isolate a fault, and which switching steps restore load with the fewest customer interruptions. Traces respect normally-open points and support what-if switching before crews act. Results list devices in switching order with safety-relevant flags.
- User problem: Operators plan isolation and restoration on wall diagrams and memory, and one wrong device assumption extends outages.
- Target user: distribution operators, switching coordinators, outage planners
- Dependencies: Z-001
- Required components: trace engine; normally-open handling; switching order generator; what-if session store
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Utilities pay directly through outage duration metrics and regulatory reliability targets.
- Testing and validation: On a reference network with known switching behavior, each what-if trace must reproduce the expected energized and de-energized sets and generated switching orders must sequence correctly.

### Z-004 - Substation asset mapping and diagram linkage

- Description: Maps substations from fence line to individual bays, linking geospatial features to one-line diagrams and protection zone records. Supports equipment hierarchies so a breaker record carries its bay, voltage level and protection associations. Condition and maintenance status attributes link to asset management systems by stable identifiers.
- User problem: Substation records live apart from their one-line diagrams, so field crews reconcile drawings to yards by walking the site.
- Target user: substation engineers, maintenance planners, protection engineers
- Dependencies: Z-001; asset management systems
- Required components: bay hierarchy model; one-line diagram linker; protection zone store; asset identifier bridge
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Utilities pay because protection coordination audits require the diagram-to-yard link.
- Testing and validation: Round trip a test substation: every yard feature must resolve to its diagram element and protection zone, and the identifier bridge must fail loudly on orphaned identifiers.

### Z-005 - Utility network topology rules and validation

- Description: Enforces network correctness rules: devices connect only through defined junctions, phases stay consistent along conductors, transformer ratings match downstream load records, and no orphaned segments exist after edits. Validation runs on edit batches and nightly with a rule violation register assigned to data stewards. Rules are configured per network type so electric, gas and water each get their own rulebook.
- User problem: Network edits from as-builts and field updates break connectivity silently, and traces then return wrong customer sets.
- Target user: utility GIS data stewards, network editors
- Dependencies: Z-001; Z-012; Z-011
- Required components: rulebook configuration; validation engine; violation register; steward assignment workflow
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: All network utilities pay; this is the hygiene layer protecting every trace-based product.
- Testing and validation: Inject one violation per rule class into test edits; the engine must catch each with the right rule identity and the register must route to the configured steward.

### Z-006 - Outage footprint mapping and customer impact

- Description: Takes outage tickets or SCADA flags and maps the probable de-energized footprint using network tracing, then lists affected customers, priority customers such as medical baseline accounts, and critical facilities inside the footprint. Supports partial footprints during patrol when the exact device is not yet known. Produces public-facing outage extent summaries governed by the utility disclosure policy.
- User problem: Call centers see ticket clusters without geometry, and utilities under-respond to outages that have actually hit a nursing home.
- Target user: outage managers, customer operations leads, emergency coordinators
- Dependencies: Z-001; Z-003; customer information systems; Z-033
- Required components: footprint tracer; priority customer overlay; critical facility registry; disclosure-filtered public layer
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Utilities pay because outage metrics face regulator and media scrutiny and both depend on accurate impact counts.
- Testing and validation: Simulate outages at known devices; footprints and customer lists must match reference traces exactly and priority accounts must never be omitted from internal lists while staying excluded from public layers.

### Z-007 - Storm response mapping and crew assignment support

- Description: During storm events, maps damage reports, assessed jobs, assigned crews and completed restorations on one operational canvas with restoration status feeds. Computes suggested crew-to-job assignments by travel time and skill class, leaving final dispatch to human coordinators. Provides damage density views that guide where assessment teams go next.
- User problem: Storm rooms run on whiteboards and spreadsheets, so crew utilization is poor and executives get stale situation pictures.
- Target user: storm center coordinators, distribution superintendents, mutual assistance coordinators
- Dependencies: Z-006; Z-003; crew management systems
- Required components: incident canvas; crew-job suggestion engine; status feed integration; damage density mapper
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Utilities pay because storm cost recovery and reliability reporting require documented response operations.
- Testing and validation: Replay a scripted storm scenario; the canvas must reflect event times exactly and the suggestion engine output must respect skill and travel constraints in every proposed pairing.

### Z-008 - Pipeline route alternatives planning

- Description: Designs and compares pipeline route alternatives between fixed endpoints with consistent centerline construction, stationing and material assumptions per alternative. Computes per-alternative metrics: length, parcel and owner counts crossed, crossings by class such as roads, railways, watercourses and other utilities, and special-area crossings. Alternatives remain versioned with their inputs so reviews can revisit any option.
- User problem: Route choices are argued with hand-built maps per option, and crossing counts that drive permits and cost are inconsistently counted.
- Target user: pipeline engineers, route selection leads, project planners
- Dependencies: Z-009; Z-010; parcel layers
- Required components: centerline designer; stationing engine; crossing classifier; alternatives comparison report
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Pipeline developers and engineering contractors pay because route selection sets the permit and cost trajectory.
- Testing and validation: Compare two alternatives over a synthetic corridor with planted crossings; every crossing class must be counted identically to an independent intersect audit and stationing must be monotonic and consistent.

### Z-009 - Environmental constraint screening for routing

- Description: Screens linear routes against constraint layers: protected areas, wetlands, threatened species habitat mapping, floodplains, cultural heritage buffers, contaminated sites and slope classes. Produces a constraint density profile per kilometer with the source and vintage of each constraint layer recorded, so screening stays honest about data age. Supports weighting by project-specific policy and produces exclusion, avoidance and mitigation zone maps.
- User problem: Routing studies cite constraint layers of unknown vintage and miss seasonal or newly designated protections until permitting stalls.
- Target user: environmental planners, permitting leads, route engineers
- Dependencies: environmental layers; Z-008
- Required components: constraint catalog with vintage tracking; density profiler; weighting policy config; zone map generator
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Infrastructure developers and their environmental consultants pay; screening speed shortens pre-feasibility cycles.
- Testing and validation: Screen a synthetic route crossing planted constraint zones; the density profile must match intersect calculations exactly and every layer contribution must carry its recorded vintage.

### Z-010 - Class location and high consequence area analysis

- Description: For gas and hazardous liquid pipelines, computes population-based class locations and high consequence areas along the route from building counts and distance bands, in the style regulators expect for integrity planning. Recomputes when land development changes building patterns and flags segments whose class location has escalated. Integrates with integrity management schedules by segment identifier.
- User problem: Class location determinations are manual and stale, so segments operated under an old class fail integrity expectations when regulators recheck.
- Target user: pipeline integrity engineers, compliance staff
- Dependencies: Z-008; building footprints; population data
- Required components: building count engine; distance band analyzer; class location tracker; integrity schedule linker
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Pipeline operators pay because integrity regulatory compliance is non-negotiable and audits are frequent.
- Testing and validation: Compute class locations for a route with planted building clusters; results must match a hand-worked reference method and escalation flags must fire on the planted changed segments.

### Z-011 - Gas network pressure zones and isolation analysis

- Description: Maps gas distribution by pressure tiers with district regulator stations, valve isolation footprints and pressure zone boundaries maintained as connected models rather than colored polygons. Supports which-valve-shuts-what queries, supply source tracing and pressure zone demand aggregation for capacity reviews. Zone edits propagate into the connected model integrity checks from Z-005.
- User problem: Pressure zones drawn as static polygons hide valve reality, so emergency isolation decisions risk shutting down the wrong district.
- Target user: gas network controllers, network planners, emergency response staff
- Dependencies: Z-001; Z-005
- Required components: pressure tier model; isolation trace engine; zone demand aggregator; regulator station registry
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Gas utilities pay because emergency isolation accuracy is a safety obligation.
- Testing and validation: Close each valve in a reference network; the isolated footprint and affected meter counts must match the reference model and zone aggregations must conserve meter totals.

### Z-012 - Water and sewer network mapping

- Description: Applies the same connected network model approach to water distribution and sewer collection: mains, valves, hydrants, service connections, manholes, pump stations and outlets with flow-direction-aware connectivity. Sharing schema concepts with electric means one platform serves both through configured rulebooks per Z-005, the shared angle with the water utility sector. Supports pressure district delineation and gravity main profiling for water, and sewer shed and flow accumulation views for collection systems.
- User problem: Water utilities run separate drawing systems with no connectivity, so valve shutdowns and sewer backups are planned with incomplete isolation pictures.
- Target user: water utility GIS teams, distribution operators, hydraulic modelers
- Dependencies: Z-001; Z-005
- Required components: water and sewer schema profile; flow direction model; isolation trace engine; hydraulic model export adapters
- Provenance: existing-industry
- Complexity: very-high
- Priority: P1
- Commercial potential: Water utilities pay for shutdown planning and hydraulic model maintenance; shared modeling reduces total cost of ownership across utility types.
- Testing and validation: Build a dual-service test network; valve isolation must return correct shut-off customers for water and sewer separately and the hydraulic export must open cleanly in a reference model with matching topology.

### Z-013 - District heating and cooling network mapping

- Description: Maps district energy networks: production plants, transmission and distribution pipe runs, substations or energy transfer stations, and consumer connections with supply temperature classes. Supports looped network tracing, capacity summaries per pipe run and connection queue management for new buildings. Handles both heating and cooling circuits with their distinct temperature regimes.
- User problem: District energy operators manage pipe capacity and connection queues in spreadsheets, so expansion decisions overload sections discovered only at commissioning.
- Target user: district energy operators, energy services companies, municipal energy planners
- Dependencies: Z-014; Z-005
- Required components: thermal network schema; capacity summary engine; connection queue tracker; temperature class model
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Municipal utilities and energy services companies pay where district energy growth is policy-driven; connection queue clarity drives revenue.
- Testing and validation: Trace supply paths in a looped test network with planted capacity limits; every overloaded run must be flagged against queue demand and consumer connections must resolve to correct plants.

### Z-014 - District energy demand estimation and pipe capacity review

- Description: Estimates heat and cooling demand for buildings from floor area, use class and climate-normalized benchmarks, then loads those demands onto network sections to review pipe capacity headroom for planned connections. Flags sections where queued connections exceed available capacity and quantifies reinforcement needs by run. Benchmarks stay transparent and adjustable per city rather than a black box.
- User problem: Connection decisions rely on rough per-building guesses, so networks are reinforced too late or oversized without evidence.
- Target user: district energy planners, network engineers, city energy officers
- Dependencies: Z-013; building footprints; climate data
- Required components: benchmark demand calculator; network load assignment; headroom analyzer; reinforcement summary report
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: District energy operators and city planners pay during expansion planning; consultants pay per study.
- Testing and validation: Apply benchmarks to a building set with metered truth; error distribution must be reported openly per use class and capacity flags must reproduce from documented arithmetic on planted overload cases.

### Z-015 - Wind resource site screening

- Description: Screens candidate wind development areas by combining Global Wind Atlas style resource surfaces with exclusion and constraint layers: protected areas, radar and aviation buffers, setbacks, land cover, slope, road access and grid proximity. Produces ranked screening scores with per-criterion contribution and the data vintage of each input. Outputs screening packs suitable for land agent follow-up and feasibility scoping.
- User problem: Development teams chase sites with headline wind speeds and discover access or constraint showstoppers after options are paid for.
- Target user: wind development analysts, land agents, renewable consultancy screeners
- Dependencies: Global Wind Atlas datasets; Z-009; grid layers
- Required components: resource surface ingest; constraint weighting engine; ranked screening report; vintage metadata store
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Developers and consultancies pay per screening campaign; speed of rejection is the value.
- Testing and validation: Screen a region with planted viable and fatal sites; every planted fatal constraint must eliminate its site with the reason recorded and rankings must be reproducible from stored inputs and vintages.

### Z-016 - Solar resource site screening

- Description: Screens utility-scale solar candidates using Global Solar Atlas style resource data with terrain-derived slope and aspect filters, land parcel availability, flood and constraint overlays, road access and substation or line proximity bands. Distinguishes fixed-tilt versus tracking suitability by slope class. Produces ranked shortlists with per-criterion evidence and data vintage tracking consistent with Z-009.
- User problem: Solar screening spreadsheets ignore terrain and grid reality, so shortlists carry sites that die the first time an engineer looks at the land.
- Target user: solar development analysts, land origination teams
- Dependencies: Global Solar Atlas datasets; DEM; Z-009; grid layers
- Required components: resource and terrain ingest; slope-aspect classifier; proximity band analyzer; ranked shortlist generator
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Developers pay per campaign; land teams pay for fewer wasted option payments.
- Testing and validation: Screen parcels with planted slope, flood and proximity fails; each planted fail must be detected with correct criterion attribution and the fixed-tilt versus tracking classification must match the slope rules.

### Z-017 - Solar array layout and shading geometry analysis

- Description: Designs array layouts on screened sites: row pitch, tilt, azimuth, setback and inverter block placement with terrain-following geometry, then computes inter-row shading by solar geometry for representative days. Computes array area, geometry-driven string count estimates and grading extents from cut-and-fill on sloped sites. Layout versions persist so engineering iterations stay comparable.
- User problem: Early layouts ignore terrain and self-shading, so yield estimates sold upstream collapse at detailed engineering.
- Target user: solar design engineers, project developers, construction pre-contract teams
- Dependencies: Z-016; DEM; photovoltaic geometry libraries
- Required components: layout designer; shading calculator; cut-and-fill estimator; layout version store
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Developers and construction contractors pay to converge layouts faster before expensive detailed design.
- Testing and validation: On a reference sloped site, shading results must match an independent solar geometry calculation within tolerance and cut-and-fill volumes must reconcile to the terrain difference model.

### Z-018 - Offshore wind support mapping

- Description: Supports offshore wind workflows: lease area and corridor mapping, export cable route options against bathymetry and seabed substrate, turbine layout envelopes, exclusion zones for shipping lanes, dredging areas and military exercise areas, plus port staging site layers. Depth-derived metrics per cable option include length, burial risk classes from substrate mapping and crossing counts. Designed for pre-consent screening and option comparison, not detailed marine engineering.
- User problem: Offshore project teams juggle marine charts, lease GIS and cable studies in different tools, so option comparisons are never like-for-like.
- Target user: offshore wind developers, consenting teams, marine spatial planners
- Dependencies: bathymetry data; marine spatial plan layers; Z-009
- Required components: lease area layer; cable route comparator; substrate risk class mapper; option metrics report
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Offshore developers pay during site screening and consenting; marine consultancies pay per project.
- Testing and validation: Compare two cable options across synthetic bathymetry with planted crossings and substrate changes; length and risk class metrics must match independent computation and both options must render from the same layer set.

### Z-019 - Transmission sag and clearance review

- Description: Reviews conductor clearance to ground and to crossings at a geometry level: given span geometry, conductor curve assumptions and temperature or load case settings, computes clearance envelopes along the route and flags crossings of roads, railways, waterways and other lines below configured margins. Handles terrain profile extraction from LiDAR or DEM and identifies spans that need professional detail design in dedicated line design software. Positioned as a screening and review layer, not a certified design tool.
- User problem: Crossing and clearance problems surface during construction when redesign and rerating are costly.
- Target user: transmission line engineers, project reviewers, asset condition engineers
- Dependencies: Z-002; LiDAR point clouds; line design software for final design
- Required components: span geometry model; clearance envelope calculator; crossing inventory linker; escalation flag workflow
- Provenance: hybrid
- Complexity: very-high
- Priority: P2
- Commercial potential: Utilities and construction contractors pay as a review gate before detailed design handoff.
- Testing and validation: Recompute clearances for reference spans with known answers; results must match within stated tolerance and every planted sub-margin crossing must be flagged with its location and case settings.

### Z-020 - LiDAR vegetation encroachment analysis near lines

- Description: Classifies vegetation points from corridor LiDAR, computes tree heights and positions relative to conductors, and flags grow-in and fall-in risks against configurable clearance margins per span. Produces work lists of trees by severity with locations and quantities to feed vegetation contracts. Repeat flights show where prior cutting was missed or regrowth outpaced schedule.
- User problem: Utilities fly LiDAR once and file it, while vegetation drives a large share of outage events and wildfire ignition exposure every year.
- Target user: vegetation program managers, utility foresters, reliability engineers
- Dependencies: LiDAR point clouds; Z-002; Z-019
- Required components: point classification pipeline; clearance margin engine; work list generator; flight comparison module
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Utilities pay annually because vegetation spend is one of the largest controllable line budgets.
- Testing and validation: Process a reference corridor with hand-verified trees; height and margin flagging must match field measurements within stated tolerance and work lists must reconcile to the planted inventory.

### Z-021 - Vegetation management program planning

- Description: Turns vegetation work lists into program plans: trim and removal cycles by zone, budget-year workloads balanced geographically, contractor allocation areas and completion tracking mapped back to each tree or span. Monitors cycle slippage so managers see where the next outage exposure is growing. Links to Z-020 outputs and field completion records.
- User problem: Vegetation budgets are spread by habit across zones rather than by risk, and completion records never map back to the trees that justified them.
- Target user: vegetation program managers, contract administrators, utility foresters
- Dependencies: Z-020
- Required components: cycle planner; workload balancer; contractor area manager; completion tracking layer
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Utilities pay through better-targeted spend and auditable completion for regulators and insurers.
- Testing and validation: Plan a synthetic multi-zone program; workload balance and cycle assignments must respect zone inventories exactly and completion updates must reconcile to the work list with no orphan records.

### Z-022 - Utility pole and tower registry

- Description: Maintains a registry of poles and towers with structure type, material, owner, installation vintage, inspection dates and attachment capacity notes. Supports joint use attachment records so communication licenses attach to the correct structure with spatial verification that attachments sit on mapped structures. Inspection cycles and replacement candidates roll up by district for budgeting.
- User problem: Pole records lag the field by years, so joint use licensing disputes and replacement planning both start from wrong counts.
- Target user: joint use administrators, inspection program managers, asset planners
- Dependencies: Z-001; Z-002
- Required components: structure registry; attachment association model; inspection cycle tracker; district rollup reports
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Utilities and attachers both pay; utilities through audit compliance and attachers through license accuracy.
- Testing and validation: Load a district with planted orphan attachments and unregistered poles; the registry must flag each case and rollups must match the cleaned inventory counts exactly.

### Z-023 - Joint use attachment loading review support

- Description: Organizes attachment inventories per pole with occupant, height zone and equipment class so loading review engineers can prioritize which poles receive structural analysis. Flags poles with high attachment counts, stacked equipment or vintage concerns for engineering review rather than performing the structural calculation itself. Feeds make-ready workflows when new attachers request space, showing physically conflicting height zones.
- User problem: Attachment licensing proceeds by paperwork while overloaded poles stay invisible until failures or storm damage reveal them.
- Target user: joint use coordinators, loading engineers, make-ready analysts
- Dependencies: Z-022
- Required components: height zone occupancy model; priority flag engine; make-ready conflict view; license inventory reconciliation
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Utilities and attachers pay; dispute reduction and faster make-ready clearances justify it.
- Testing and validation: Stack synthetic attachments with planted height zone conflicts; the conflict view must catch each overlap and priority flags must rank the planted overloaded cases first.

### Z-024 - Energy demand surface estimation

- Description: Produces gridded or building-attributed estimates of electricity and thermal demand by disaggregating regional statistics onto building footprints, population rasters and land use, with each surface carrying its method and uncertainty notes. Surfaces feed demand-side screening, network loading studies and electrification planning. Methods are documented and adjustable, never a single opaque answer.
- User problem: Planners need demand geography at building or block level but statistics exist only at regional level, so studies stall on disaggregation.
- Target user: energy planners, distribution engineers, development program analysts
- Dependencies: building footprints; population grids; statistical datasets; Z-001
- Required components: disaggregation engine; method documentation store; uncertainty annotation; surface export services
- Provenance: hybrid
- Complexity: high
- Priority: P1
- Commercial potential: Utilities, ministries and consultants pay for defensible demand geography in planning studies.
- Testing and validation: Disaggregate for a region with metered sub-area truth; totals must conserve to the source statistic exactly and error against sub-area truth must be reported per method setting.

### Z-025 - Energy access and electrification mapping

- Description: Maps electricity access status by settlement using a blend of night lights-derived indicators, network proximity, settlement footprints and survey datasets in the style of World Bank electrification tracking. Distinguishes grid-connected, off-grid and no-access categories with the evidence basis for each area kept visible. Serves as the shared baseline for electrification planning and program targeting across agencies.
- User problem: Access maps from different agencies disagree widely, so electrification programs double-build or miss settlements entirely.
- Target user: energy access program managers, ministry planners, development bank teams
- Dependencies: night lights data; Z-001; settlement footprints; survey datasets
- Required components: access classification engine; evidence basis layer; conflict reconciliation view; program targeting export
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Development banks, ministries and NGOs pay; access baselines gate program funding decisions.
- Testing and validation: Classify a test region with surveyed access truth; report agreement per class and ensure the evidence basis layer identifies which input drove each contested settlement.

### Z-026 - Least-cost electrification scenario mapping

- Description: Compares grid extension versus mini-grid versus standalone solar options per settlement cluster using distance to network, demand estimates from Z-024 and cost function assumptions that are explicit and editable. Produces technology choice maps with per-cluster rationale and sensitivity views when cost assumptions shift. Designed to support planning conversations, not to replace national master plans built with dedicated tools.
- User problem: Electrification plans lock into one technology per region by habit, and programs fund grid lines to settlements that cheaper options serve better.
- Target user: electrification planners, development finance analysts, utility planning teams
- Dependencies: Z-025; Z-024; Z-001; cost assumption libraries
- Required components: cluster builder; option comparator; sensitivity view; rationale document generator
- Provenance: hybrid
- Complexity: very-high
- Priority: P2
- Commercial potential: Ministries and development banks pay at program design stage; consultancies pay per country study.
- Testing and validation: Reproduce a published least-cost study on its own open assumptions within stated tolerance and verify sensitivity views flip cluster choices only where assumption deltas actually cross the decision margin.

### Z-027 - Rooftop solar suitability mapping

- Description: Scores building rooftops for photovoltaic potential using roof plane geometry from LiDAR or photogrammetry: orientation, slope, shading from nearby structures and vegetation, and usable area after equipment zones. Aggregates scores to district totals for planning and grid impact screening. Building-level results remain screening-grade with documented assumptions rather than construction estimates.
- User problem: Cities and utilities guess rooftop potential from roof area alone, overstating capacity by ignoring orientation and shading.
- Target user: city energy planners, utility distributed energy planners, solar aggregation companies
- Dependencies: LiDAR point clouds; building footprints; Z-024
- Required components: roof plane extractor; shading analyzer; aggregation service; assumption documentation layer
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Cities, utilities and aggregation startups pay; potential maps anchor solar program design.
- Testing and validation: Compare scores on buildings with known installations; ranking must place real installations in the top suitability band and aggregate totals must reconcile to summed building scores.

### Z-028 - Distribution capacity headroom mapping

- Description: Combines feeder loading records, transformer ratings and observed demand from Z-024 outputs into headroom maps showing where new load such as electric vehicle charging, heat pumps or commercial connections can connect without reinforcement, and where capacity blocks development. Headroom is expressed per connection point class with the loading basis and data vintage attached. Designed for published or semi-published use by developers and city planners to pre-screen interconnection questions.
- User problem: Developers wait months for connection feasibility answers that a map could pre-screen, and planners approve projects the grid cannot serve.
- Target user: distribution planning engineers, interconnection desk staff, city development agencies
- Dependencies: Z-001; Z-024; loading records
- Required components: loading integration service; headroom calculation engine; vintage and basis annotation; developer-facing viewer layer
- Provenance: proposed
- Complexity: very-high
- Priority: P1
- Commercial potential: Utilities pay to deflect feasibility queue workload; some models sell planner access; accuracy risk is managed by publishing basis and vintage rather than raw promises.
- Testing and validation: Back-test headroom against historical connections with known outcomes; classifications must align with the utility actual feasibility answers on the test set and every map element must expose its loading basis and vintage.

### Z-029 - Electric vehicle charging infrastructure siting support

- Description: Screens candidate charging sites by combining traffic and parking demand indicators, grid capacity context from Z-028, land availability and equity coverage analysis of existing and planned chargers. Compares site candidates under corridor, destination and depot charging archetypes with different demand drivers. Coverage views show underserved areas rather than only promising hotspots.
- User problem: Charging network buildout chases hotspots and leaves corridor gaps and equity deserts that policy later pays to fix.
- Target user: charging network planners, city transport and energy teams, fleet electrification managers
- Dependencies: Z-028; traffic datasets; land availability layers; Y-013
- Required components: demand indicator ingest; archetype screener; coverage gap analyzer; candidate comparison report
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Charge point operators, fleets and public agencies pay; grant programs increasingly require coverage evidence.
- Testing and validation: Screen a region with planted corridor gaps; gap analysis must identify each planted underserved segment and archetype results must respond correctly to changed demand driver inputs.

### Z-030 - Multi-utility corridor coordination mapping

- Description: Provides a cross-operator view where electric, gas, water, sewer and telecom corridors and planned works from different owners overlay on one canvas with approval status and contact resolution per owner. Flags planned excavations that conflict, overlap or could share trenching, and tracks coordination agreements spatially. Each operator keeps authorship and access control over its own layers while contributing to the shared view.
- User problem: Utilities damage each other's assets during routine works because planned excavations never meet on one map, and shared trenching opportunities die unnoticed.
- Target user: utility coordination committees, excavation permit desks, asset owner planning staff
- Dependencies: Z-001; Z-012; Z-011; permit systems
- Required components: federated layer access model; conflict and opportunity detector; coordination agreement tracker; owner contact resolution service
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Each operator contributes layers to reduce its own damage costs; municipalities pay as the permit process backbone.
- Testing and validation: Simulate two operators with overlapping planned works and access rules; conflicts must flag across the federation boundary without exposing restricted attributes and agreement tracking must bind to the exact spatial overlap.

### Z-031 - Pipeline integrity data alignment

- Description: Aligns in-line inspection runs, coating surveys and repair records onto the mapped pipeline by stationing from Z-008 so defect locations land on real geography. Produces dig lists and integrity segment condition maps with the alignment confidence stated per run. Maintains alignment history so successive inspection runs compare on common geometry.
- User problem: Integrity data keyed to inspection distance does not match GIS stationing, so defect digs target wrong coordinates and repeat inspections cannot be compared.
- Target user: pipeline integrity engineers, GIS alignment teams, inspection vendors
- Dependencies: Z-008; integrity inspection datasets
- Required components: stationing alignment engine; confidence attribution; dig list generator; run comparison module
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Pipeline operators pay because mis-located digs cost mobilization money and regulatory standing.
- Testing and validation: Align synthetic inspection runs against a reference pipeline with known control points; residual alignment error must be reported per run and the comparison module must detect planted run misalignment.

### Z-032 - Outage and ignition risk surface mapping

- Description: Builds utility-specific risk surfaces combining weather exposure, vegetation density from Z-020, asset vintage and condition, terrain and fire environment layers where relevant, and historical event patterns, producing ranked risk by circuit and span for hardening, inspection prioritization and public safety power planning conversations. Every surface documents its factor weights and updates when inputs refresh, presenting ranked uncertainty instead of a single confident number.
- User problem: Hardening budgets spread evenly across networks while the small set of spans that cause most events goes untreated another year.
- Target user: utility risk managers, wildfire mitigation program leads, asset strategy teams
- Dependencies: Z-020; weather data feeds; Z-002; fire environment layers
- Required components: factor integration engine; weight documentation store; circuit and span ranker; uncertainty view
- Provenance: proposed
- Complexity: very-high
- Priority: P2
- Commercial potential: Utilities pay where regulators require risk-based spend justification; the documentation layer is what auditors actually review.
- Testing and validation: Back-test rankings against historical event locations on held-out periods; report rank correlation and calibration honestly, and verify weight documentation regenerates from the stored configuration after each refresh.

### Z-033 - Operational live status overlay

- Description: Overlays live device states from SCADA and meter data platforms onto the network map with clear staleness markers when feeds lag or fail, so operators and planners see normally-open, open, closed and anomalous states in geographic context. Read-only by design: control actions remain in the operational systems. State history playback supports after-event review of switching sequences.
- User problem: Operations and GIS see different worlds, so planners model yesterday's topology and incident reviews reconstruct events from memory.
- Target user: control room supervisors, distribution planners, post-event review teams
- Dependencies: Z-001; SCADA platforms; advanced metering platforms
- Required components: state ingestion adapter; staleness monitor; geographic state renderer; playback engine
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Utilities pay because a shared operational picture reduces switching errors and speeds event reviews.
- Testing and validation: Feed scripted state streams including planted dropouts; rendering must show correct states and staleness markers within the stated latency budget and playback must reconstruct the scripted sequence exactly.

### Z-034 - Renewable energy zone aggregation and ranking

- Description: Aggregates resource quality from Z-015 and Z-016 screens into candidate zones, overlaying grid connection capacity, land availability, constraint densities and shared infrastructure potential to rank zones for transmission planning conversations. Produces zone dossiers with comparable metrics so stakeholders argue over assumptions rather than incompatible maps. Zone boundaries are editable so deliberative planning processes can refine them transparently.
- User problem: Renewable zones are negotiated from developer-by-developer site maps, so transmission planning debates start from incompatible evidence.
- Target user: transmission planners, renewable energy program agencies, regional planners
- Dependencies: Z-015; Z-016; Z-002; grid capacity studies
- Required components: zone aggregation engine; dossier generator; versioned boundary editor; metric comparability layer
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Agencies and system planners pay; developers pay for transparency into zone ranking logic.
- Testing and validation: Aggregate a test region with planted resource and constraint gradients; zone rankings must follow documented metrics exactly and boundary edits must recompute dossiers without metric drift.

### Z-035 - Microgrid islanding feasibility mapping

- Description: Screens candidate microgrid service areas for islanding feasibility: maps connected load classes, identifies candidate generation and storage sites inside the footprint, checks existing switchgear that could form island boundaries and flags feeders whose topology makes islanding impractical. Produces feasibility screening reports per candidate area with explicit lists of what detailed engineering must verify. Screening-level only; protection and control design stay with specialist tools.
- User problem: Community and campus microgrid proposals are selected politically, then fail technical screening late on topology or load realities.
- Target user: microgrid developers, community energy program officers, utility distribution planners
- Dependencies: Z-001; Z-003; Z-024; Z-027
- Required components: service area composer; load class profiler; island boundary checker; feasibility report generator
- Provenance: proposed
- Complexity: very-high
- Priority: P3
- Commercial potential: Developers and public programs pay at proposal stage; utilities pay to triage third-party proposals faster.
- Testing and validation: Screen synthetic candidate areas with planted infeasible topologies; every planted blocker must be identified in the report and all open engineering items must be listed rather than assumed resolved.

