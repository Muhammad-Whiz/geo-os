# Department Y: Transportation and Logistics

30 features (target 30).

### Y-001 - Transport network dataset construction

- Description: Builds routable network datasets from OpenStreetMap extracts, agency centerlines or surveyed road data, including edge geometry, connectivity at intersections and elevation-aware grades where DEM data exists. Handles source conflation so multiple sources merge without duplicate edges. Output is a versioned network snapshot that routing engines and analysis tools consume.
- User problem: Analysts rebuild routing networks from raw centerlines for every project, and inconsistent junction handling silently breaks routing results.
- Target user: transport modelers, GIS analysts at logistics firms and transit agencies
- Dependencies: OpenStreetMap data; PostGIS; DEM
- Required components: network builder pipeline; junction cleaner; conflation service; versioned snapshot store
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Agencies and logistics companies pay because every downstream routing and accessibility product depends on a trustworthy network.
- Testing and validation: Build from a reference city extract; compare connectivity against an independent topology audit with zero dangling edges at real intersections and identical route times to a reference build.

### Y-002 - Turn and movement restriction modeling

- Description: Models one-way streets, turn restrictions, banned movements, gated access and time-dependent turn rules as first-class network records. Editors get junction-level visualization of allowed movements so complex intersections stay auditable. Restrictions carry validity periods so seasonal and works-related changes can be staged ahead of time.
- User problem: Routes that ignore turn and access restrictions look optimal but are illegal or impossible, destroying user trust in routing outputs.
- Target user: network editors, transport planners, routing engineers
- Dependencies: Y-001
- Required components: restriction schema; junction movement editor; validity scheduler; restriction validation report
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Any routing operator pays; this is a trust feature that prevents illegal-route incidents.
- Testing and validation: Seed a network with each restriction class; routes must respect every restriction in both directions and staged validity must activate on the configured date.

### Y-003 - Travel time profiles and speed attributes

- Description: Assigns per-edge travel time attributes by time of day and day type, sourced from posted speeds, probe vehicle data or agency counts. Profiles are stored as structured attribute sets so routing can query 08:00 Tuesday versus free-flow. Includes profile comparison views that expose where congestion changes route choice.
- User problem: Single static speeds make morning accessibility studies and delivery schedules unrealistic, and nobody can see how results shift with congestion.
- Target user: transport planners, delivery operations analysts, modelers
- Dependencies: Y-001; probe vehicle data feeds; traffic count datasets
- Required components: profile attribute store; speed harmonization pipeline; profile comparison viewer
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Logistics and transit agencies pay for realistic schedules; mobility data vendors pay for profile hosting reach.
- Testing and validation: Load a probe-derived profile with known values; edge times must match the source within tolerance and the comparison view must flag planted changed corridors.

### Y-004 - Routing engine integration facade

- Description: Wraps OSRM, Valhalla and OpenTripPlanner style engines behind one service contract so applications request routes, matrices and isochrones without binding to a specific engine. Manages engine profiles, network snapshot binding and version pinning, and records engine and network versions with every response for reproducibility. Supports per-request options such as avoid polygons and vehicle profiles.
- User problem: Teams hard-code one routing engine, then discover late that its model or licensing does not fit the use case.
- Target user: application developers, GIS platform teams
- Dependencies: Y-001; OSRM; Valhalla; OpenTripPlanner
- Required components: routing facade API; engine adapter layer; version pinning store; response reproducibility log
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Platform teams pay for engine portability; procurement gains leverage from avoiding lock-in.
- Testing and validation: Fire the same request set at two engines through the facade; responses must be schema-identical and version logs must allow replay of any stored response.

### Y-005 - Origin-destination matrix computation

- Description: Computes batch origin-destination cost matrices between point sets, zones or parcel centroids with time-of-day profiles, returning time and distance plus per-pair path signatures for later disaggregation. Supports millions of pairs via chunked parallel jobs with resume on failure. Outputs feed accessibility scoring, catchment models and trip distribution work.
- User problem: OD matrices are computed ad hoc in desktop tools with row limits, so regional studies get truncated or take days.
- Target user: transport modelers, accessibility analysts, logistics network planners
- Dependencies: Y-004; Y-003
- Required components: matrix batch engine; chunk scheduler; path signature store; zone centroid manager
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Modeling consultancies and agencies pay per study; logistics teams pay for network design work.
- Testing and validation: Compute a reference matrix through different chunk sizes; results must be identical and a killed job must resume without recomputing finished chunks.

### Y-006 - Isochrone and service area generation

- Description: Generates travel time or distance contours around points along the network, with polygons reconciled to one output style across engines and broken down by time-of-day profile. Supports hierarchical service areas for facility tiers such as clinics, hospitals and trauma centers. Exports both polygons and edge-level reachability sets.
- User problem: Service areas drawn as straight buffers misrepresent reachability and mislead facility planning decisions.
- Target user: health service planners, emergency planners, retail analysts
- Dependencies: Y-004; Y-003
- Required components: isochrone service; polygon assembler; profile-aware runner; edge set exporter
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Public agencies and retail chains pay; accessibility evidence supports funding bids and site decisions.
- Testing and validation: Compare generated isochrone polygons to engine-native output on the same network for geometric agreement and verify profile switching changes contours only where congestion exists.

### Y-007 - Vehicle routing problem solving

- Description: Solves core VRP variants: multi-vehicle assignment, capacity limits, time windows, duration limits and depot constraints, producing stop sequences with arrival estimates. Accepts constraint matrices from Y-005 so road reality governs sequencing rather than straight-line guesses. Solutions are stored with solver settings and input snapshots so any run can be re-explained to operations staff.
- User problem: Dispatchers sequence dozens of routes by hand each morning; manual plans look fine until missed windows and overtime appear.
- Target user: dispatch planners, field service managers, logistics analysts
- Dependencies: Y-005; Y-003
- Required components: VRP solver service; constraint mapper; solution store; route manifest generator
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Fleets and service organizations pay because sequencing quality lands directly in fuel and overtime cost.
- Testing and validation: Solve benchmark VRP instances with published optimal or best-known solutions; report optimality gap and confirm every constraint class binds when deliberately violated.

### Y-008 - Closest facility and depot assignment

- Description: Assigns demand points to the nearest suitable facility under network travel time with capacity caps and facility closures considered. Supports what-if closures so planners see reassignment effects before they happen. Used for depot-to-customer assignment, ambulance base planning and school catchment boundary work.
- User problem: Catchments drawn by administrative boundary ignore who can actually reach which facility fastest under network reality.
- Target user: logistics network planners, emergency service planners, school district analysts
- Dependencies: Y-004; Y-005
- Required components: assignment solver; capacity constraint handler; closure scenario runner
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Agencies and fleets pay to rebalance workloads and justify facility locations.
- Testing and validation: Close a facility in a scenario run; every demand point must reassign to the correct next-best facility and capacity caps must hold without silent overflow.

### Y-009 - Fleet tracking ingestion with privacy controls

- Description: Ingests live GPS positions from vehicles through a standard feed with pseudonymous vehicle identifiers, configurable retention windows and role-based access so raw traces are visible only to authorized roles. Aggregated products such as heat surfaces and speed profiles publish only above a minimum trip count per cell to limit re-identification. Consent basis and retention rules are recorded per feed source.
- User problem: Fleet traces are operational gold but raw positions expose driver behavior, and most teams have no policy layer between the feed and the map.
- Target user: fleet operations managers, privacy officers, data engineers
- Dependencies: telemetry feeds; PostGIS; stream ingestion stack
- Required components: trace ingestion pipeline; pseudonymization service; retention policy engine; trip-threshold aggregation layer; access control policy store
- Provenance: hybrid
- Complexity: high
- Priority: P1
- Commercial potential: Fleet operators and public transport agencies pay to unlock telemetry legally; privacy officers are the gatekeepers who approve purchase.
- Testing and validation: Feed synthetic traces through the pipeline; verify pseudonym rotation, expiry deletion and that no published aggregate layer exposes any cell below the configured trip threshold.

### Y-010 - GPS trace map matching and route reconstruction

- Description: Snaps noisy vehicle and device traces to the network with confidence scores per point, reconstructing driven routes and deriving observed travel times per edge. Outputs feed Y-003 profile building and road asset verification. Handles trace gaps, loops and multimodal segments with explicit markers instead of silent guessing.
- User problem: Raw GPS points wobble across blocks and rooftops, so observed travel times and driven routes cannot be trusted without proper matching.
- Target user: data engineers, transport analysts, asset verification teams
- Dependencies: Y-001; Y-009
- Required components: map matching engine; confidence scorer; edge time aggregator; gap handler
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Anyone building empirical travel time layers pays; match quality is the differentiator.
- Testing and validation: Match synthetic traces with controlled noise and ground truth routes; report match accuracy per noise level and ensure gap regions are marked rather than interpolated.

### Y-011 - Warehouse and hub location modeling

- Description: Evaluates candidate warehouse or hub locations against demand distribution using network-based cost from Y-005, covering facility location formulations such as p-median and maximal coverage with capacity limits. Compares candidates side by side on cost, coverage and service-time equity per scenario. Produces defensible memos with the assumptions and network version used.
- User problem: Hub choices made on maps with straight-line distances lock in decades of excess transport cost.
- Target user: supply chain network analysts, logistics real estate teams, public facility planners
- Dependencies: Y-005; Y-003
- Required components: facility location solver; scenario comparison engine; demand grid input adapter; memo generator
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Retailers, carriers and public agencies pay because a single siting decision carries long-term cost consequences.
- Testing and validation: Solve small instances with known optima; the solver must match them and scenario memos must reconstruct exactly from stored inputs and network version.

### Y-012 - Hub catchment and trade area analysis

- Description: Maps existing facilities' catchments by drive time, transit time or delivery zone, overlapped with demand and competitor locations. Quantifies overlap between branches to find cannibalization and uncovered demand pockets. Supports both physical stores and distribution hubs with different service models.
- User problem: Networks grow branch by branch until overlaps and gaps are invisible, and expansion decisions repeat the same local blind spots.
- Target user: retail network planners, franchise development teams, logistics analysts
- Dependencies: Y-006; Y-011
- Required components: catchment builder; overlap quantifier; demand overlay; gap finder
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Retail chains and carriers pay during network expansion and rationalization programs.
- Testing and validation: Construct synthetic branches with known overlaps; quantified overlap areas must match planar geometry checks and planted demand pockets must appear in the gap list.

### Y-013 - Multimodal accessibility audits

- Description: Scores how well locations reach essential destinations such as jobs, healthcare, education and food by walking, cycling, transit and car within policy-defined time budgets. Produces per-zone accessibility indicators and gap maps for equity review, with each score decomposable into network, service and land use contributions. Uses Y-005 matrices and GTFS transit times where available.
- User problem: Equity claims about service access rest on straight-line guesses, so programs fund the wrong neighborhoods.
- Target user: transport policy analysts, equity program officers, municipal planners
- Dependencies: Y-005; Y-014; land use datasets
- Required components: destination catalog; accessibility scorer; contribution decomposition; gap map generator
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Governments and development banks pay for evidence-based program targeting and ex-post evaluation.
- Testing and validation: Reproduce a published accessibility methodology on a small test region within stated tolerance and verify decomposition sums reconcile to headline scores.

### Y-014 - GTFS ingestion and transit network mapping

- Description: Imports GTFS feeds including routes, stops, trips, shapes, frequencies and fare files where present, validating structure against the specification on load. Builds the scheduled transit network as map layers with stop, route and pattern detail, joined to the street network for walk access legs. Handles multi-feed regions by merging feeds with explicit agency separation.
- User problem: Transit data lives as opaque feed files, so planners map routes by hand and miss schedule reality in their analyses.
- Target user: transit planners, metropolitan planning organization analysts, mobility app developers
- Dependencies: GTFS; Y-001
- Required components: GTFS parser and validator; transit layer builder; multi-feed merger; walk access connector
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Transit agencies and planning organizations pay; GTFS is the universal interchange so ingestion quality defines perceived platform value.
- Testing and validation: Load reference feeds with planted spec violations; the validator must catch each one with file and line references and the built layers must match feed entity counts exactly.

### Y-015 - GTFS feed quality diagnostics

- Description: Runs deeper diagnostics beyond schema validity: missing shapes, stop gaps, impossible transfer times, headway discontinuities and stale calendar coverage. Scores feeds over time so agencies see whether quality is improving. Reports are structured for the agency data team rather than a generic scorecard.
- User problem: Feeds pass basic validators yet still break journey planners through subtle schedule and geometry defects.
- Target user: transit data teams, open data portal managers
- Dependencies: Y-014; GTFS
- Required components: diagnostic rule library; temporal coverage analyzer; quality trend store; issue report generator
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Agencies and journey planner operators pay because feed defects surface as their customer complaints.
- Testing and validation: Inject each defect class into a clean feed; diagnostics must identify every injected issue and none on the clean baseline.

### Y-016 - Transit service frequency and headway mapping

- Description: Derives and maps service frequency by route segment and time band from GTFS or agency schedules, showing headways rather than only route presence. Highlights segments where frequency collapses at evenings or weekends relative to demand indicators. Supports service change proposals with before and after frequency layers.
- User problem: Frequency maps drawn as route presence lines hide the difference between a 4-minute and a 40-minute wait, distorting coverage claims.
- Target user: service planners, transit board staff, advocacy analysts
- Dependencies: Y-014
- Required components: headway calculator; segment frequency renderer; change proposal diff view
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Transit agencies pay for service change communication; advocacy groups buy lightweight access.
- Testing and validation: Derive headways from a feed with known schedules; segment values must match schedule arithmetic exactly and the diff view must isolate planted service cuts.

### Y-017 - Freight corridor analysis

- Description: Analyzes freight movement along corridors: combines truck restriction layers with observed or modeled truck volumes, weight-limited bridges and vertical clearance constraints to show where freight flows concentrate and degrade. Produces corridor profiles with bottleneck tables and first-last mile terminal links. Feeds investment case maps for public freight programs.
- User problem: Freight investment debates lack a shared map of where restrictions and congestion actually bite corridors.
- Target user: freight planners, road authority corridor managers, port authority analysts
- Dependencies: Y-003; Y-018; Y-001; truck volume datasets
- Required components: restriction overlay engine; bottleneck profiler; terminal link analyzer; investment case map export
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Transport departments and ports pay because freight program applications require corridor evidence.
- Testing and validation: Profile a synthetic corridor with planted restrictions and volumes; the bottleneck table must rank the planted segments correctly and outputs must regenerate identically from stored inputs.

### Y-018 - Truck-accurate routing with dimensional restrictions

- Description: Provides routing that respects vehicle dimensions and weights: height, width, length, axle and total weight limits, hazardous material classes and designated truck routes. Restriction data is stored with source and verification dates so stale restrictions stay visible rather than silently trusted. Supports configurable vehicle fleets so a light van and a heavy combination get different routes.
- User problem: Treating truck-aware routing as an afterthought causes bridge strikes and illegal approaches that cost lives and money.
- Target user: freight dispatchers, carrier safety managers, routing data curators
- Dependencies: Y-002; restriction datasets; Y-001
- Required components: vehicle profile schema; restriction verification tracker; hazmat rule layer; routing profile pack
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Carriers pay directly through safety and insurance exposure; data curation is part of the value.
- Testing and validation: Route fleets past a planted low bridge and posted limits; every planted violation must be avoided, stale-dated restrictions must be flagged in results and van versus combination routes must diverge where limits apply.

### Y-019 - Delivery zone optimization and territory balancing

- Description: Partitions a service area into delivery zones balanced by stop count, drive time and workload using network costs, aligned to natural boundaries and depot locations. Supports territory redesign rounds with before-after workload comparison per driver or contractor. Zones carry metadata so pricing, service promises and driver familiarity are respected in redesign.
- User problem: Delivery territories drift as customers are added, and unbalanced days burn overtime while some zones sit underloaded.
- Target user: last mile operations managers, franchise territory designers, postal planners
- Dependencies: Y-005; Y-007
- Required components: territory partitioner; balance metric engine; redesign diff view; zone metadata store
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Parcel carriers, delivery platforms and postal operators pay because balanced zones are the base unit of last mile cost.
- Testing and validation: Rebalance a synthetic territory set; workload spread across zones must fall under configured tolerance and every stop must remain assigned exactly once.

### Y-020 - Last mile coverage and micro-depot modeling

- Description: Models last mile coverage by combining stop density surfaces, building access constraints, delivery time windows and candidate micro-depot or locker locations to compare service models: van from hub, micro-depot with cargo bikes and parcel locker networks. Estimates coverage, cost proxy and service-time implications per model over the same demand. Scenarios are traceable to demand inputs so assumptions stay visible.
- User problem: Urban delivery model choices are made on intuition, and operators discover too late that a locker network cannot cover their demand profile.
- Target user: last mile strategists, urban logistics planners, postal modernization teams
- Dependencies: Y-005; Y-019; building footprints; Y-013
- Required components: stop density surface builder; service model simulator; locker site screener; scenario comparison report
- Provenance: proposed
- Complexity: very-high
- Priority: P2
- Commercial potential: Carriers and postal operators pay during urban logistics transformation; municipalities may co-fund for traffic reduction goals.
- Testing and validation: Replay a documented pilot corridor demand set through all service models; scenario outputs must rank models consistently across bootstrap resamples of the demand input and every assumption must trace to a stored input file.

### Y-021 - Linear referencing system and road asset attributes

- Description: Maintains routes with measures along the centerline so asset attributes (surface type, lanes, jurisdiction, functional class) are stored as events with from-to measures rather than duplicated segments. Supports multi-carriageway routes with offsets and both-direction measure handling. Event tables link cleanly to inspection and maintenance systems.
- User problem: Road attributes stored as segmented copies multiply on every realignment, and downstream systems lose the link to the authoritative route.
- Target user: asset data managers, road authority GIS teams, maintenance planners
- Dependencies: Y-001; PostGIS
- Required components: route measure engine; event table schema; multi-carriageway offset model; system link adapters
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Road authorities pay because asset registers for maintenance and reporting depend on linear referencing integrity.
- Testing and validation: Realign a route and verify event measures remap within tolerance with no lost events; round trip events through the schema and compare against the reference event set.

### Y-022 - Pavement network segmentation and condition mapping

- Description: Segments the pavement network into homogeneous sections based on construction history, condition ratings and traffic, then maps condition surveys (ride, distress, texture) onto those sections. Shows condition distributions by corridor and maintenance district and flags sections whose condition crosses intervention thresholds. Section definitions are versioned so historical condition trends remain comparable.
- User problem: Condition data collected as continuous runs is unusable for program decisions until cut into consistent sections, which agencies redo badly each cycle.
- Target user: pavement engineers, asset program managers
- Dependencies: Y-021; condition survey datasets
- Required components: section homogenizer; condition join engine; threshold flagging service; section version store
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Road agencies pay because paving programs are justified and audited on these layers.
- Testing and validation: Segment a synthetic corridor with known homogeneous zones; boundaries must match the zones within tolerance and threshold flags must fire on exactly the planted failing sections.

### Y-023 - Road event and closure impact modeling

- Description: Maintains planned works, incidents and seasonal closures as network events with validity windows, then computes their routing and accessibility impact: added travel time, detour paths and affected populations or deliveries. Events publish to routing engines as network modifications so downstream applications see closures without rebuilds. Includes an approval trail before an event goes live.
- User problem: Closures are communicated as notices that never reach routing systems, sending detour traffic into unsuitable streets.
- Target user: traffic management center staff, works promoters, detour planners
- Dependencies: Y-001; Y-004
- Required components: event schema with validity; impact analyzer; engine publish adapter; approval workflow
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Road authorities and works promoters pay; routing platforms benefit from cleaner event data.
- Testing and validation: Publish a closure event and confirm routed paths detour correctly for each vehicle profile; detour paths must avoid the closed edge and revert after validity expiry without manual action.

### Y-024 - Traffic count and AADT visualization

- Description: Maps traffic count stations and their annual average daily traffic volumes, truck percentages and count years as network-anchored points and derived colored segments. Interpolates between stations only as clearly labeled estimates with method metadata, never silently. Tracks station coverage gaps against policy analysis needs.
- User problem: Count data sits in spreadsheets keyed by station numbers nobody can place on a map, so volume evidence is underused.
- Target user: traffic engineers, planning analysts, safety researchers
- Dependencies: Y-021; traffic count databases
- Required components: station layer; AADT symbolization engine; labeled estimate interpolation; coverage gap report
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Road authorities and consultancies pay for honest visualization of a dataset they already own.
- Testing and validation: Load station data with known values; symbolization must match source values exactly and every interpolated segment must carry its estimate method metadata.

### Y-025 - Multimodal connectivity and transfer quality scoring

- Description: Scores how well transit stops, cycling infrastructure and pedestrian networks connect into usable journeys: transfer walk times between lines, shelter and crossing quality at interchange points where surveyed, and bike-to-transit access within policy distances. Produces interchange quality maps that show where a nominal five-minute transfer is actually twelve minutes uphill across an uncontrolled crossing.
- User problem: Planners count transfers on paper diagrams, ignoring that interchange quality decides whether people accept the connection.
- Target user: transit network planners, active travel officers, accessibility auditors
- Dependencies: Y-014; Y-026; GTFS; field survey data
- Required components: transfer analyzer; interchange quality scorer; bike access connector; quality map renderer
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Transit agencies and city active-travel programs pay; scoring guides where interchange investment lands.
- Testing and validation: Score synthetic interchanges with surveyed attributes; computed transfer times must match walk network paths exactly and planted poor interchanges must rank in the bottom decile of the report.

### Y-026 - Pedestrian and sidewalk network routing support

- Description: Builds and maintains a walkable network from sidewalk data, crossing points, stairs, ramps and path attributes including surface and lighting where known. Supports routing with accessibility profiles such as step-free routes and provides gap analysis where the sidewalk layer has missing links between origins and destinations. Attribute completeness is tracked per district so data owners see where field verification is needed.
- User problem: Walk routing on street centerlines pretends pedestrians cross anywhere, and accessibility claims collapse when someone using a wheelchair tries the route.
- Target user: pedestrian planners, disability access officers, campus and city wayfinding teams
- Dependencies: Y-001; sidewalk datasets; imagery basemaps
- Required components: walk network builder; accessibility profile pack; gap analyzer; attribute completeness tracker
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Cities pay under accessibility obligations; campuses and hospitals pay for wayfinding reliability.
- Testing and validation: Route step-free profiles across a test area with planted stairs; step-free routes must avoid them all and gap analysis must list the planted missing sidewalk links.

### Y-027 - Demand-responsive transport zone modeling

- Description: Designs and evaluates zones for demand-responsive and paratransit services: stop pools, target wait and ride time envelopes, and vehicle capacity assumptions, tested against synthetic demand sampled from population and trip indicators. Compares fixed-route extension versus demand-responsive zone coverage per area with explicit service level assumptions. Produces operator-ready zone maps with pickup point catalogs.
- User problem: Rural and off-peak transit decisions flip between bus routes and on-demand vans without evidence, so services launch and quietly fail.
- Target user: rural transit planners, paratransit managers, mobility policy teams
- Dependencies: Y-006; population grids; Y-014
- Required components: zone designer; demand sampler; service envelope simulator; pickup catalog generator
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Transit agencies and local governments running subsidized services pay; evaluation evidence supports grant renewals.
- Testing and validation: Run the simulator on a zone with known service outcomes from a pilot; predicted wait and ride distributions must be within stated tolerance of pilot observations and all assumptions must be parameterized, none hard-coded.

### Y-028 - Anonymized travel pattern estimation

- Description: Derives origin-destination patterns and screenline volumes from aggregated, privacy-thresholded mobility data such as anonymized device traces and connected vehicle samples, with expansion factors documented per source. Produces validation views comparing derived patterns against classic counts where both exist. All outputs respect minimum cell sizes so no small-group movement is reconstructable.
- User problem: Agencies need current origin-destination patterns but household surveys are rare and expensive, while commercial mobility data arrives unusable and unexplained.
- Target user: transport modelers, agency data officers, planning organization analysts
- Dependencies: Y-009; Y-010; aggregated mobility data providers; Y-024
- Required components: pattern derivation pipeline; expansion factor manager; count validation comparator; privacy threshold engine
- Provenance: hybrid
- Complexity: very-high
- Priority: P2
- Commercial potential: Agencies and modelers pay per study region; procurement hinges on documented privacy treatment.
- Testing and validation: Derive patterns on a region with ground truth counts; report agreement metrics on screenlines and verify the privacy engine blocks every attempt to output below minimum cell size.

### Y-029 - Intermodal freight facility siting

- Description: Screens candidate sites for rail-truck and port hinterland terminals using rail access geometry, road network quality to freight corridors, land assembly footprint and environmental buffers. Compares candidates with a consistent constraint and cost lens and documents site-specific risks such as at-grade rail conflicts. Produces screening packs suitable for feasibility study scoping.
- User problem: Intermodal terminal proposals die late when rail or road access reality emerges after political momentum builds.
- Target user: freight development teams, port and rail planners, regional development agencies
- Dependencies: Y-017; rail network data; Y-009; parcel data
- Required components: site constraint screener; access quality analyzer; conflict detector; screening pack generator
- Provenance: existing-industry
- Complexity: medium
- Priority: P3
- Commercial potential: Ports, rail operators and development agencies pay at feasibility stage; deal flow is episodic but high value.
- Testing and validation: Screen synthetic sites with planted fatal constraints; every fatal constraint must be caught with correct severity and candidate packs must regenerate deterministically from stored inputs.

### Y-030 - Network disruption stress testing

- Description: Stress tests the network by removing or degrading sets of links from flood scenarios, bridge closures or incident clusters, then measures connectivity loss: populations or customers losing service-level access, detour overload on remaining links and recovery time under staged reopening. Generates a resilience ranking of critical links based on consequence rather than traffic volume alone. Supports corridor investment arguments with explicit scenario evidence.
- User problem: Criticality assessments based on traffic counts alone miss links whose closure strands whole communities during a flood.
- Target user: resilience planners, emergency management analysts, infrastructure investors
- Dependencies: Y-005; hazard scenario layers; Y-013
- Required components: scenario disruption engine; consequence metrics module; criticality ranker; recovery staging simulator
- Provenance: proposed
- Complexity: very-high
- Priority: P2
- Commercial potential: Transport agencies and insurers pay for resilience evidence; buy-in aligns with adaptation funding cycles.
- Testing and validation: Apply a documented historical closure as a scenario; measured consequences must match observed detour and impact records within tolerance, and the criticality ranker must place the historically disruptive link in the top tier.

