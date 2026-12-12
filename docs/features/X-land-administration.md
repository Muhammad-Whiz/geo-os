# Department X: Land Administration and Real Estate

30 features (target 30).

### X-001 - Cadastral parcel fabric editing

- Description: Maintains parcels as a topology-aware fabric where boundary lines, corner points and parcel polygons are first-class records with lineage. Editing a shared boundary updates all adjacent parcels atomically and records who changed what and when. Supports bearing and distance (COGO) line entry, dimension checks, and merge and split of parcels with automatic parent-child history. Concept parity with the ArcGIS Pro parcel fabric and QGIS digitizing workflows.
- User problem: Parcel edits done as loose polygons create gaps, overlaps and silent loss of boundary evidence that later trigger disputes and resurveys.
- Target user: cadastre editors, survey office technicians, land registry staff
- Dependencies: PostGIS; X-015; X-016
- Required components: parcel fabric data model; topology engine; COGO entry tools; edit lineage tables
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: National and municipal cadastres and survey firms pay because the parcel fabric is the legal backbone of every transaction and permit.
- Testing and validation: Round-trip a sample subdivision: split, merge and re-survey operations must preserve adjacency, area closure tolerances and full edit history; run a concurrency test with two editors on a shared boundary.

### X-002 - Ownership record linking

- Description: Connects parcel geometry to ownership records held in external registry, title or tax systems through stable identifiers and fuzzy matching on owner names and addresses. Handles one parcel to many owners, co-ownership shares and parcels described across multiple title documents. Flags unresolved links into a review queue rather than guessing. This is an integration-level feature that treats the registry as the system of record.
- User problem: Parcel maps and ownership registers live in different systems, so staff reconcile them by hand and mistakes propagate into notices, tax bills and deeds.
- Target user: land registry integrators, GIS administrators, title clerks
- Dependencies: X-001; PostGIS; registry databases
- Required components: identifier match service; fuzzy name matcher; link review queue; sync scheduler
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Cadastres, municipalities and utilities pay because every statutory notice, sale and tax roll depends on correct parcel-to-owner joins.
- Testing and validation: Load a synthetic registry extract with known errors; measure match precision and recall against a ground truth link table and verify unresolved cases land in the review queue with no silent joins.

### X-003 - Comparable sales mapping for valuation

- Description: Maps validated sale transactions on parcels with normalized price per unit area and time-adjustment metadata. Appraisers select a subject parcel and draw a neighborhood filter to pull comparable sales within distance, size band and date windows. Displays adjustment grids alongside the map so comparability judgements stay auditable. Common in mass appraisal and CAMA-linked GIS deployments.
- User problem: Appraisers compile comparables from disconnected listing systems and cannot see spatial factors such as adjacency to nuisance sites that move values.
- Target user: property appraisers, assessors, valuation analysts
- Dependencies: X-002; PostGIS
- Required components: sales normalization layer; spatial comparables query; adjustment grid view; valuation sheet export
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Assessment offices and appraisal firms pay to defend valuations against appeals with documented spatial evidence.
- Testing and validation: Seed a test market with known sales; verify filters return the expected comparable set, time adjustment math matches a reference spreadsheet and exports reconcile to the sales table.

### X-004 - Mass valuation support surfaces

- Description: Builds spatial value surfaces and location covariate rasters (accessibility, view exposure, noise exposure) that assessors combine with attribute models for mass appraisal. Provides leave-one-zone-out checks so model quality can be compared across zones without leaking spatial autocorrelation. Exports predicted values and uncertainty to the assessment roll pipeline. Supports but does not replace statutory valuation software.
- User problem: Mass appraisal models ignore location covariates or overfit them, producing inequitable values that trigger appeals.
- Target user: assessment statisticians, CAMA analysts, property tax directors
- Dependencies: X-003; X-002; PostGIS; Python or R model runtime
- Required components: covariate raster builder; surface model trainer; cross-validation harness; roll export adapter
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Assessment districts and valuation consultancies pay because equitable rolls reduce appeal workload and litigation.
- Testing and validation: Benchmark predicted ratio studies against withheld sales in each zone; require documented assessment-to-sale ratio statistics and coefficient of dispersion within agreed tolerances on synthetic data.

### X-005 - Land use rights and encumbrances mapping

- Description: Maps rights, restrictions and responsibilities attached to parcels: easements, covenants, mineral rights, conservation restrictions and customary use claims held as separate spatial interests, not parcel attributes. Supports interests that cover part of a parcel with their own geometry and legal document links. Overlap analysis lists every interest affecting a selected parcel with links to source instruments. Follows the LADM (ISO 19152) party-rights-parcel separation in spirit.
- User problem: Encumbrances stored as text codes on the parcel hide their true extent, so developments and transfers proceed on incomplete legal pictures.
- Target user: land registrars, title examiners, planning lawyers
- Dependencies: X-001; PostGIS
- Required components: interest data model; partial parcel geometry editor; instrument link store; overlap query service
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Registries, banks and utilities pay because a missed encumbrance creates legal exposure far larger than the software cost.
- Testing and validation: Create a parcel with three overlapping partial interests; verify the affected-parcels query returns exact intersection geometry and document links survive a schema round trip.

### X-006 - Lease area mapping and portfolio timeline

- Description: Maps leased areas as time-bounded interests with start and end dates, renewal options and rent review milestones on a timeline. Shows current, expiring and historical lease footprints for a portfolio owner or for land leased out by a public agency. Generates expiry watchlists by area and by counterparty. Handles stacked leases, such as a rooftop lease over a ground lease on the same parcel.
- User problem: Public agencies and portfolio holders lose track of which leased parcels expire soon, leading to holdover occupation or missed renewal windows.
- Target user: portfolio managers, agency land officers, lease administrators
- Dependencies: X-005
- Required components: temporal interest layer; expiry watchlist service; counterparty view; timeline UI component
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Agencies, rail and utility land departments pay because unmanaged expiries convert directly into legal disputes and lost revenue.
- Testing and validation: Simulate a portfolio with staggered dates; the watchlist must surface expiries inside configurable windows and historical lease footprints must replay correctly at any past date.

### X-007 - Development site screening

- Description: Scores candidate parcels against user-defined screening criteria: area thresholds, slope, flood exposure, contamination buffers, transit access and utility proximity. Produces a ranked shortlist with per-criterion pass, fail and warn breakdowns and the evidence layers behind each score. Criteria sets are saved and versioned so screening runs stay reproducible. Standard workflow in site selection consultancies and economic development agencies.
- User problem: Site searches are done ad hoc in desktop GIS, so criteria drift between projects and rejected sites cannot be defended later.
- Target user: site selection analysts, economic development officers, corporate real estate managers
- Dependencies: X-001; flood hazard layers; PostGIS
- Required components: criteria rule engine; scoring workflow; shortlist report generator; criteria version store
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Developers, agencies and site consultancies pay to shorten searches and document defensible rejections.
- Testing and validation: Run a fixed criteria set over a synthetic parcel set with planted passes and fails; verify every parcel classifies correctly and evidence links point to the exact contributing layers.

### X-008 - Zoning compliance rule checks

- Description: Checks a proposed building envelope or lot change against machine-readable zoning rules: setback lines, height planes, floor area ratio, parking counts, lot coverage and use class. Rules are authored as structured constraints per zone rather than buried in code text. Returns itemized pass, fail and warning results with the geometry of each violated envelope drawn on the plan. Complements rather than replaces statutory planning review.
- User problem: Planners re-check the same dimensional rules by hand for every application, and applicants learn about violations late in the process.
- Target user: zoning examiners, planning technicians, pre-application advisers
- Dependencies: X-001; zoning district layers
- Required components: zoning rule schema; rule evaluation engine; violation geometry renderer; ruleset versioning
- Provenance: hybrid
- Complexity: high
- Priority: P1
- Commercial potential: Municipalities pay to cut review cycles; developers and their consultants pay for early self-checks before filing.
- Testing and validation: Convert one municipal code excerpt into rules with a known violation set; the engine must reproduce every expected failure and no false failures on a compliant design.

### X-009 - LADM-inspired cadastral export

- Description: Exports parcels, parties, rights, restrictions and responsibilities into structures modeled on LADM (ISO 19152) classes so national datasets can interoperate and feed land governance reporting. Maps internal identifiers to LADM namespaces and validates required attributes and geometry validity before export. Supports both a full profile and a minimal administrative subset. Export definitions are versioned against the source schema.
- User problem: Cadastres must report or share data in standard structures but each export is hand-built, so versions drift and downstream consumers break.
- Target user: cadastre data managers, land governance program staff, system integrators
- Dependencies: X-001; X-002; X-005; LADM ISO 19152
- Required components: LADM mapping definitions; export validator; namespace registry; versioned export jobs
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: National mapping and cadastre agencies and donor-funded land programs pay for standards-compliant reporting.
- Testing and validation: Validate an exported sample against an ISO 19152 schema checker; round trip a foreign LADM file through the importer and confirm lossless identity mapping on the test profile.

### X-010 - Tax parcel and assessment roll support

- Description: Keeps the tax parcel layer synchronized with assessment codes, exemption flags and roll identifiers, and processes split and merge events so tax obligations follow the correct new parcels. Produces change files for the billing system listing every parcel whose geometry or code changed in a period. Includes proration helpers that apportion assessed value between parent and child parcels by area or custom factors.
- User problem: When parcels split mid-year, tax rolls end up billing stale parcels and staff repair the mismatch manually each cycle.
- Target user: assessment staff, tax roll administrators, revenue agency GIS teams
- Dependencies: X-001; X-002; billing systems
- Required components: parcel change detector; proration calculator; billing change file exporter; exemption flag layer
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Municipal finance departments and county assessors pay because billing errors translate directly into refunds and audit findings.
- Testing and validation: Split and merge test parcels with prorated values; the change file must enumerate exactly the touched parcels and proration must reconcile to parent totals within rounding tolerance.

### X-011 - Land acquisition corridor mapping

- Description: Builds acquisition corridors for linear projects (roads, pipelines, transmission lines) with variable widths, offsets from centerline and staged landtaking buffers. Lists every parcel intersected by each stage with area taken, remaining area and interest types affected. Tracks alternatives so negotiators can compare parcel impacts between route options before commitment. Standard practice in utility and highway land departments.
- User problem: Acquisition teams estimate impacts from static buffer maps, then discover late that a width change added dozens of affected parcels.
- Target user: right-of-way agents, infrastructure land officers, project engineers
- Dependencies: X-005; X-001; X-030
- Required components: corridor builder; impact intersection service; alternatives comparison view; parcel take calculator
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Linear infrastructure owners pay because early accurate parcel counts anchor budgets and schedules.
- Testing and validation: Move a corridor design and verify the affected parcel list recomputes identically to an independent PostGIS intersection query, including partial takes and interest overlaps.

### X-012 - Compensation and payment workflow tracking

- Description: Turns affected parcel and interest lists into compensation cases with claim status, valuation basis, negotiation notes and payment milestones, each anchored to the geometry of the take. Produces statutory notices with parcel schedules and maps. Monitors case aging and blocked cases by region so managers can reallocate agents. Every case stays anchored to parcel and interest records rather than freeform spreadsheets.
- User problem: Compensation for land acquisition is tracked in spreadsheets detached from maps, causing missed notices and disputes over what was paid for.
- Target user: resettlement officers, right-of-way agents, social safeguards specialists
- Dependencies: X-011; X-005
- Required components: case data model; notice generator; aging dashboard; geometry-anchored evidence store
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Infrastructure agencies and donor-funded projects pay because compensation compliance is a funding condition.
- Testing and validation: Run a synthetic project of 50 cases; every notice must render the correct parcel schedule and maps, and case aging must match case timestamps exactly.

### X-013 - Subdivision design review checks

- Description: Reviews proposed subdivision layouts against checkable design rules: minimum lot size and dimensions, frontage and access, road hierarchy connectivity, open space contributions and buildable area outside constraints. Runs against a draft layout and returns a redline-style report with the geometry of each failing lot or road. Supports iterative designer fixes without full resubmission.
- User problem: Subdivision applications bounce for weeks between designers and reviewers because rule failures are found manually one at a time.
- Target user: subdivision reviewers, land development engineers, planning consultants
- Dependencies: X-008; X-001
- Required components: layout rule engine; lot geometry checker; access connectivity analyzer; redline report generator
- Provenance: hybrid
- Complexity: high
- Priority: P1
- Commercial potential: Municipalities pay to shorten approvals; engineering consultants pay to pre-validate layouts before lodgment.
- Testing and validation: Prepare layouts that violate each rule class individually; the checker must isolate the correct failing element in every case and pass a known-good layout cleanly.

### X-014 - Easement and right-of-way tracking

- Description: Maintains a registry of easements and rights-of-way with geometry, dominant and servient tenements, purpose, width and expiry or abandonment status. Alerts when proposed works or parcel changes intersect a live right-of-way so consent workflows are triggered. Keeps historical and abandoned routes visible but marked non-active. Operates as a dedicated view over the X-005 interest model.
- User problem: Crews and contractors break ground across unmarked or forgotten easements, creating liability and emergency-response delays.
- Target user: right-of-way coordinators, utility land agents, permit desk staff
- Dependencies: X-005; X-001
- Required components: easement registry; intersection alert service; activity status layer; consent trigger workflow
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Utilities, pipelines and municipalities pay because a single severed line or blocked access costs far more than the registry.
- Testing and validation: Submit test work proposals crossing active, expired and abandoned rights-of-way; alerts must fire only on active instruments with correct dominant tenement resolution.

### X-015 - Survey plan digitization and coordinate reconciliation

- Description: Digitizes deposited survey plans and deed annexures with bearing and distance entry, then reconciles the resulting boundary geometry against the parcel fabric by best-fit transformation per plan block. Reports closure error per traverse and highlights parcels whose boundaries disagree with the source document beyond tolerance. Keeps the source plan image linked as evidence for every derived boundary.
- User problem: Older cadastres hold legal boundaries as scanned plans while the digital fabric has drifted, and nobody can quantify where the two disagree.
- Target user: survey office technicians, cadastre modernization teams
- Dependencies: X-001; document store; PostGIS
- Required components: COGO plan entry; block adjustment fitter; closure report; plan image linker
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Cadastre agencies undergoing digitization pay because fabric credibility depends on documented plan provenance.
- Testing and validation: Digitize plans with known coordinates; best-fit residuals must fall under configured tolerance and deliberately corrupted bearings must surface in the closure report.

### X-016 - Parcel fabric conformance auditing

- Description: Runs scheduled conformance checks over the parcel fabric: gaps between parcels, overlaps, sliver polygons, dangling boundary lines, mismatched corner points and area versus recorded area deltas. Produces an error register with severity, location and suggested repair path, and tracks fix rate over time. Batch mode allows whole-jurisdiction audits without blocking editors.
- User problem: Fabric errors accumulate silently from years of edits, and downstream users only discover them when an overlay or export fails.
- Target user: GIS data custodians, cadastre QA staff
- Dependencies: X-001; PostGIS
- Required components: topology rule suite; error register; repair workflow hooks; fix trend metrics
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Data custodians pay because fabric quality gates every statutory product built on top of it.
- Testing and validation: Inject known defect geometries into a test fabric; the suite must detect each defect class with zero false positives on the clean control fabric.

### X-017 - Strata and condominium unit mapping

- Description: Maps vertically stratified ownership: unit parcels, common property and utility lots within a scheme, including stacked units by level. Maintains schedule-of-unit tables linked to plan geometry and computes unit entitlement factors used for fee apportionment. Renders scheme plans in plan and isometric context so stacked ownership stays readable.
- User problem: Strata schemes are stored as paper plans and flat tables, so mixed-use schemes with stacked units are mis-billed and mis-registered.
- Target user: strata registrars, body corporate managers, property tax staff
- Dependencies: X-001; X-010
- Required components: strata data model; level-aware geometry editor; entitlement calculator; scheme plan renderer
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Land registries and local governments in high-rise tenure markets pay because billing and registration depend on it.
- Testing and validation: Build a test scheme with stacked units and shared common property; entitlement totals must equal the scheme total and level filtering must resolve each unit unambiguously.

### X-018 - Parcel history lineage and temporal rollback

- Description: Preserves every parcel state over time so users can query who held what at any past date and replay fabric snapshots before and after a subdivision. Provides lineage graphs showing parent-child descent across splits, merges and re-surveys. Supports point-in-time exports used for legal discovery, historical research and audit.
- User problem: Disputes and audits ask what the cadastre said on a specific date, but overwritten layers make that question unanswerable.
- Target user: registrars, auditors, legal support staff, land historians
- Dependencies: X-001; PostGIS temporal tables
- Required components: temporal snapshot store; lineage graph service; point-in-time exporter; snapshot diff viewer
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Registries and agencies pay because point-in-time answers are a statutory and litigation requirement.
- Testing and validation: Perform a scripted edit sequence; rollback to each prior timestamp must reproduce identical geometry and lineage must show the exact recorded parent-child chain.

### X-019 - Public parcel inquiry viewer

- Description: Publishes a read-only public map of parcels with zoning, address and limited ownership attributes governed by disclosure rules. Supports search by address, parcel identifier or owner where law permits, with print-ready extracts. Rate limits and usage logging protect the underlying fabric service. Deployment scales from single municipality to state-wide.
- User problem: Counter staff answer thousands of routine parcel questions that residents could self-serve if a reliable public map existed.
- Target user: municipal web managers, registry public service teams
- Dependencies: X-001; X-008; tile serving stack
- Required components: public tile service; attribute disclosure filter; search API; extract printer
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Governments pay to deflect counter traffic; disclosure rules make it a policy product rather than a raw data dump.
- Testing and validation: Load test the tile and search endpoints at public traffic levels and verify the disclosure filter hides every attribute on the restricted list.

### X-020 - Address and parcel association management

- Description: Manages many-to-many links between address records and parcels, including multi-unit buildings where one parcel carries many addresses and large sites where one address spans several parcels. Validates against address authority files and flags orphan addresses and duplicate points. Feeds addressing changes back to the authority rather than forking a private register.
- User problem: Emergency dispatch and billing rely on address-parcel joins that silently break whenever units are added or parcels reconfigured.
- Target user: address coordinators, GIS custodians, dispatch data staff
- Dependencies: X-001; address authority databases
- Required components: association table; validation rule set; orphan detector; authority sync adapter
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Municipalities and emergency services agencies pay because address integrity is mission-critical for dispatch.
- Testing and validation: Apply a change set with splits and unit additions; validators must catch every planted orphan and duplicate, and sync output must match the authority format.

### X-021 - Overlapping claim and dispute visualization

- Description: Overlays competing boundary claims, customary tenure claims and survey evidence on one canvas with per-claim styling, date validity and evidence attachments. Computes overlap areas and distances between competing lines to frame negotiation options. Produces hearing-ready exhibits at agreed scales without editorializing which claim is correct.
- User problem: Boundary disputes are argued with separate paper exhibits, so hearing panels cannot see how claims actually interact spatially.
- Target user: land dispute mediators, tribunals, customary tenure program staff
- Dependencies: X-005; X-001
- Required components: claim overlay composer; overlap measurement service; exhibit export; evidence attachment store
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Courts, mediation bodies and land programs pay for exhibits that shorten hearings and settlement time.
- Testing and validation: Reconstruct a synthetic two-claim dispute; the computed overlap area must match an independent geometry check and exhibits must render both claims without preferential styling.

### X-022 - Public and state land inventory

- Description: Inventories land held by the state or an agency: reserves, road allowances, water margins, government lots and surplus candidates, each with custody, purpose and disposition status. Supports transfer workflows where land moves between agencies with full trace. Identifies encroachments where private occupation overlaps public land parcels.
- User problem: Agencies cannot state which public parcels they hold or their condition, so surplus decisions and encroachment actions stall.
- Target user: public works land officers, state land boards, agency property managers
- Dependencies: X-001; X-014
- Required components: custody data model; encroachment detector; transfer workflow; surplus candidate screener
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Public landowners pay because unmanaged holdings carry liability and missed revenue from surplus disposals.
- Testing and validation: Load a mixed inventory with planted encroachments; the detector must flag every overlap case with computed area and custody filters must resolve ownership unambiguously.

### X-023 - Caveat, lien and restriction registry mapping

- Description: Maps registered caveats, liens, mortgages and statutory restrictions as interests with priority order, lodging dates and affected parcels. Shows competing interests on one parcel in priority sequence and flags conflicts such as two mortgages claiming first position. Integrates lodging events from registry systems where available.
- User problem: Lenders and examiners assess risk per parcel, but interest positions are visible only in registry text, never spatially or comparatively.
- Target user: registry examiners, bank credit risk teams, conveyancers
- Dependencies: X-005; X-002
- Required components: priority ordering model; conflict detector; registry event adapter; parcel interest report
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Registries and lenders pay because priority errors create title insurance losses.
- Testing and validation: Sequence synthetic lodgments with timestamps; priority rendering must follow legal ordering rules and the conflict detector must catch every planted double-claim.

### X-024 - Illegal subdivision and encroachment change detection

- Description: Compares periodic imagery-derived building and footprint layers against the legal parcel and permit baseline to flag suspected unpermitted splits, structures over boundaries and occupation of reserved land. Cases queue with confidence indicators and evidence snapshots for field verification by authorized inspectors. Detection thresholds are set by the agency, keeping the judgement human.
- User problem: Agencies learn about illegal subdivisions years late through complaints, when regularization or demolition is costly and contested.
- Target user: code enforcement teams, cadastre compliance units, planning inspectors
- Dependencies: imagery change detection layers; X-001; permit databases; X-020
- Required components: baseline comparison engine; case queue; evidence snapshot store; field verification mobile hook
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Municipalities and land agencies pay where enforcement backlog has a political price; pricing naturally follows monitored area per jurisdiction.
- Testing and validation: Run against a historical period with documented violations and compliant controls; report detection rate and false positive burden per square kilometer and verify every case carries verifiable evidence snapshots.

### X-025 - Deed clause extraction to rights layer

- Description: Applies document understanding services to digitized deeds and instruments to draft-plot described rights such as easements, covenants and access routes, converting metes and bounds text into candidate geometry. Every draft routes to surveyor review before entering the rights layer, and confidence scores with source text snippets are retained as provenance. Accelerates backlog digitization rather than replacing legal interpretation.
- User problem: Decades of paper instruments hold rights that exist legally but not spatially, and manual plotting backlogs span years.
- Target user: registry digitization teams, title analysts
- Dependencies: document OCR services; X-005; X-015
- Required components: clause pattern library; metes-and-bounds parser; review queue UI; provenance store
- Provenance: proposed
- Complexity: very-high
- Priority: P3
- Commercial potential: Registries modernizing paper backlogs pay per instrument processed; savings scale with backlog size.
- Testing and validation: Process a benchmark instrument set with hand-plotted truth; report geometry agreement rates per clause type and require zero unreviewed drafts entering the rights layer.

### X-026 - Compulsory acquisition stakeholder mapping

- Description: Maps every party affected by a proposed compulsory acquisition: owners, occupants, lessees, mortgagees and licensees derived from linked interest records. Generates engagement segments by impact severity, from full taking to partial easement, with contact data held under privacy controls. Tracks consultation status per party with statutory notice deadlines on a calendar overlay.
- User problem: Acquisition programs miss affected parties holding secondary interests, triggering legal challenge that delays projects for years.
- Target user: acquisition project managers, community liaison officers, legal teams
- Dependencies: X-011; X-002; X-005
- Required components: party resolution service; impact severity classifier; engagement tracker; notice deadline calendar
- Provenance: proposed
- Complexity: medium
- Priority: P2
- Commercial potential: Infrastructure promoters pay because stakeholder misses are a leading cause of project legal failure.
- Testing and validation: Build a synthetic affected-party register including fractional interests; the resolver must enumerate every party class exactly once and notice deadlines must compute from statutory durations held in configuration.

### X-027 - Land consolidation and readjustment planning

- Description: Supports consolidation programs that exchange and reshape fragmented parcels: designs new parcel layouts, models each owner's contribution and compensation balance, and tracks consent status per holding. Compares before and after fragmentation metrics such as average holding size and access distance. Produces statutory plan documents per consolidation block.
- User problem: Fragmented holdings make modern farming and infrastructure impractical, but consolidation planning without spatial tooling takes decades.
- Target user: land consolidation officers, rural development agencies, agriculture ministry planners
- Dependencies: X-001; X-002; X-007
- Required components: layout design editor; balance calculator; consent tracker; fragmentation metrics module
- Provenance: existing-industry
- Complexity: high
- Priority: P3
- Commercial potential: Agriculture ministries and rural development programs pay for program tooling; procurement is program-based rather than license-based.
- Testing and validation: Run a pilot block with a known owner list; balance totals must conserve total land value within tolerance and before-after metrics must match independently computed statistics.

### X-028 - Fit-for-purpose field boundary capture

- Description: Captures parcel boundaries in the field with phone-grade GNSS accuracy, traced imagery baselines and sketch annotation, using visible per-vertex accuracy stamps instead of pretending survey precision. Syncs to the cadastre backlog through a staging fabric where quality flags determine whether a boundary is provisional or verified. Designed for customary and informal tenure documentation at scale.
- User problem: Formal survey standards are unaffordable for documenting millions of informal parcels, so tenure goes unrecorded and disputes persist.
- Target user: land tenure program field teams, NGO surveyors, community land registrars
- Dependencies: mobile GNSS; X-001; imagery basemap
- Required components: offline field capture data model; accuracy stamp schema; staging fabric sync; verification workflow
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Donor-funded tenure programs and developing-country registries pay per parcel documented; unit economics matter more than seat licenses.
- Testing and validation: Field-truth a test block with known boundaries; per-vertex accuracy stamps must reflect measured error and the staging workflow must quarantine low-quality captures without losing them.

### X-029 - Mortgage and security interest mapping

- Description: Maps secured lending positions by linking mortgage instruments to parcel geometry so portfolio risk teams see collateral concentration by district, exposure band and lien priority. Aggregates exposure surfaces without exposing borrower identities outside authorized roles. Supports revaluation triggers when mapped hazard or market layers change under collateral parcels.
- User problem: Banks analyze mortgage books as tables and miss spatial concentration in flood zones or declining districts until losses crystallize.
- Target user: bank portfolio risk analysts, credit officers, insurance underwriters
- Dependencies: X-002; X-023; hazard layers
- Required components: collateral join layer; exposure aggregation service; role-based privacy filter; revaluation trigger engine
- Provenance: existing-industry
- Complexity: medium
- Priority: P3
- Commercial potential: Banks and insurers pay for spatial collateral insight; buyers are risk departments, not GIS teams.
- Testing and validation: Aggregate a synthetic book with planted concentration clusters; every reported hotspot must trace to the underlying parcels and the privacy filter must block identity fields for unauthorized roles.

### X-030 - Corridor impact reporting across interests

- Description: Given any proposed linear feature, produces a standard impact report: parcels intersected, interests and encumbrances affected, linked owners and occupiers, tax codes touched and statutory notice requirements drawn from configuration. Accepts any geometry the user supplies, not only corridors created internally, so consultant designs can be assessed identically. Reports are versioned per design iteration.
- User problem: Every design iteration triggers a fresh manual impact compilation, so iterations get assessed less often as deadlines press.
- Target user: project engineers, right-of-way agents, approval authority staff
- Dependencies: X-011; X-005; X-002; X-010
- Required components: generic impact engine; report template system; iteration versioning; notice requirement config
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Approval authorities and project sponsors both pay to shorten the design-approval loop.
- Testing and validation: Submit identical geometry through the corridor tool and the generic engine; reports must match row for row, and iteration versioning must reconstruct any prior report on demand.

