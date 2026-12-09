# Department L: Civil Engineering and Infrastructure

55 features (target 55).

### L-001 - Horizontal alignment design support

- Description: Design and edit horizontal alignments from PIs with circular curves, clothoid-style transition spirals, station equations and alignment stationing on the project grid. Element tables, curve widening display and stakeout-ready geometry follow the workflow proven in Autodesk Civil 3D and Bentley OpenRoads. Alignments round-trip through LandXML so designs stay exchangeable with other engineering tools. The deliverable is a governed alignment feature layer rather than a CAD drawing.
- User problem: Alignments usually live in disconnected CAD files, so GIS, planning and asset teams cannot see the current design basis.
- Target user: Highway design engineers, civil designers, engineering surveyors, CAD-GIS coordinators
- Dependencies: DEM; orthophoto base mapping; LandXML import and export; PostGIS
- Required components: alignment geometry engine for lines, arcs and spirals; station equation handling; LandXML parser and writer; alignment feature layer with stationing; plan view overlay services
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Engineering consultancies and road authorities pay because the alignment is the reference for every corridor, earthwork and right-of-way product downstream.
- Testing and validation: Round-trip a reference LandXML alignment through import, edit and export and compare element tables field by field; verify arc length, tangent and chord values against an independent geometry library.

### L-002 - Vertical profile design support

- Description: Build profiles with PVIs, constant grades and parabolic vertical curves, with K value and sight distance style checks surfaced during editing. Grade limits and minimum curve parameters are flagged against agency design criteria tables loaded per project. Profile-to-surface sampling reports existing ground elevation at any station. This is the vertical counterpart of the alignment workflow standard in Civil 3D and OpenRoads.
- User problem: Profile design data is trapped in CAD and is rarely available to GIS-based corridor and volume tooling.
- Target user: Highway design engineers, civil designers, drainage designers
- Dependencies: L-001; DEM; LandXML import and export
- Required components: PVI profile editor; vertical curve computation; design criteria check tables; ground elevation sampling service
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Same buyers as alignment design: consultancies and road agencies who need profile geometry shared across tools and phases.
- Testing and validation: Compute known vertical curves from a textbook example and compare elevations at quarter points; confirm criteria warnings fire when a K value violates the loaded table.

### L-003 - Superelevation and cross-slope application

- Description: Apply superelevation transition tables along the alignment, computing runoff and runoff transition lengths between normal crown and full super. Cross-slope state is queryable at any station and drives corridor template behavior. Tables follow common AASHTO style policies and agency custom tables can be loaded.
- User problem: Superelevation is usually a spreadsheet step that never reaches the GIS model, causing template errors during corridor builds.
- Target user: Highway design engineers, roadway design technicians
- Dependencies: L-001; L-002; L-004
- Required components: superelevation table loader; transition length calculator; station-based cross-slope query; template parameter hookup
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Design consultancies pay to keep superelevation consistent between design files and corridor models.
- Testing and validation: Recompute a published superelevation example and compare transition station ranges; verify cross-slope query output at control stations against table values.

### L-004 - Corridor modeling from assemblies and templates

- Description: Sweep parametric assemblies of lanes, shoulders, kerbs, sidewalks, ditches and side slopes along an alignment and profile to build the 3D corridor and its finished ground surface. Template insertion points, slope overrides and station range targets are managed per corridor. Civil 3D corridor modeling and OpenRoads templates are the proven industry pattern; InfraWorks is a useful concept reference for early corridor studies.
- User problem: Without corridor models, earthworks, quantity takeoff and as-built comparison all become manual drawing work.
- Target user: Road design engineers, civil designers, BIM-GIS coordinators
- Dependencies: L-001; L-002; L-003; DEM
- Required components: parametric assembly editor; corridor sweep engine with targets; corridor surface triangulation; station range override management
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Consultancies and contractors pay because the corridor surface feeds volumes, machine guidance and progress checks.
- Testing and validation: Build a corridor from a reference template over a synthetic terrain and verify key breakline elevations at sample stations; confirm surface extents match the design station range.

### L-005 - Cross-section extraction and template editing

- Description: Cut perpendicular sections at station intervals from terrain and corridor surfaces, display existing versus proposed, and edit template geometry per station range. Sections export as sheet sets and as attributed geometry for volume and clearance work.
- User problem: Design review boards still ask for sections, and producing them manually from surfaces is slow and error-prone.
- Target user: Road design engineers, reviewers, quantity surveyors
- Dependencies: L-004; DEM
- Required components: section cutter at station intervals; existing versus proposed section viewer; section sheet export; section geometry store
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Design firms and public reviewers pay because sections are the standard review and payment evidence.
- Testing and validation: Cut sections across a synthetic embankment of known cross-sectional area and compare computed areas against closed-form values.

### L-006 - Intersection and curb return modeling support

- Description: Profile intersection legs, grade curb returns with widening and tie slopes between approach profiles. Junction layout review includes kerb line gradient checks before detailed design proceeds. Civil 3D intersection tools demonstrate the capability pattern this feature follows.
- User problem: Junction grading errors are found late on site when kerb lines do not drain.
- Target user: Municipal road designers, subdivision engineers
- Dependencies: L-001; L-002; L-009
- Required components: curb return alignment generator; leg profile tie tooling; kerb gradient checks; junction review layer
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Municipal engineering departments and consultancies pay to catch drainage and grading issues at design time.
- Testing and validation: Model a standard three-leg junction on a synthetic slope and verify kerb gradients stay above the minimum drainage grade at all returns.

### L-007 - Cut and fill surface differencing and volumes

- Description: Compute cut and fill between existing and proposed surfaces using grid and TIN methods, with volume reporting by depth range, station range and zone. Results include area breakdowns and uncertainty notes when source surfaces differ in density. Surface differencing of this kind is standard in Civil 3D and in QGIS raster workflows.
- User problem: Earthwork volumes drive pay items, and ad-hoc measurements cause disputes between owner and contractor.
- Target user: Earthworks engineers, quantity surveyors, construction managers
- Dependencies: L-004; DEM
- Required components: grid method volume engine; TIN prism volume engine; zone and station range breakdowns; volume uncertainty metadata
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Owners and contractors pay because volumes convert directly to payment and haulage quantities.
- Testing and validation: Difference two synthetic surfaces with analytically known volumes and confirm both grid and TIN methods converge within stated tolerance; repeat at two grid resolutions.

### L-008 - Mass haul diagram and haul balancing

- Description: Generate cumulative cut and fill ordinates along stationing, identify balance points, and expose free haul and average haul distances for contract language. Borrow and spoil needs become explicit per station range. Mass haul production is a standard Civil 3D capability.
- User problem: Haul planning is done by intuition on long linear jobs, inflating trucking costs.
- Target user: Earthworks engineers, estimators, construction planners
- Dependencies: L-007; L-001
- Required components: cumulative ordinate engine; balance point finder; haul distance statistics; mass haul chart renderer
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Contractors and owners pay because haul distance is a direct contract cost.
- Testing and validation: Produce a mass haul curve for a synthetic alternating cut-fill profile and verify balance points at analytically known stations.

### L-009 - Feature-line grading and daylighting

- Description: Grade sites from 3D feature lines with slope-to-target criteria, projected slopes and infill surfaces that daylight to existing ground. Grading objects update when feature lines move, keeping pads, berms and swales consistent. Feature-line grading is proven practice in Civil 3D.
- User problem: Site grading is redone from scratch whenever a pad elevation changes because the model is not parametric.
- Target user: Site civil engineers, land development designers
- Dependencies: DEM; L-004
- Required components: 3D feature line editor; grading criteria engine with targets; infill surface builder; daylight conflict display
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Land development firms pay because grading drives lot yield and earthwork cost.
- Testing and validation: Grade a synthetic pad with a 3:1 slope to target and compare the daylight line location against a manually computed set; verify infill surfaces close without gaps.

### L-010 - Earthworks balance and borrow-spoil optimization

- Description: Proposed optimization layer on top of mass haul: assign cut and fill blocks to borrow pits, spoil sites and on-site balances while minimizing weighted haul cost over the road network, with truck capacity and route restriction inputs. Scenario runs compare candidate pit and spoil site sets. Mass haul diagrams exist in Civil 3D; the cost-minimizing assignment solver inside a GIS context is the proposed step.
- User problem: Haul assignment is planned on spreadsheets and misses route-dependent costs and restrictions.
- Target user: Earthworks engineers, construction planners, estimators
- Dependencies: L-007; L-008; road network dataset with haul costs
- Required components: haul cost matrix builder; assignment solver with capacity constraints; scenario comparison tables; borrow and spoil site layers
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Large civil contractors pay when haulage is a dominant line item on heavy linear projects.
- Testing and validation: Run the solver on a synthetic job with a known optimal assignment computed by an independent linear programming library and compare total haul cost and assignment.

### L-011 - Construction site base mapping

- Description: Maintain the current site base map: boundaries, fencing and gates, haul roads, site offices, excavation zones, stockpiles and survey control marks, refreshed from periodic UAV ortho imagery and GNSS pick-ups. Layer governance keeps one authoritative site picture for all contractors.
- User problem: Site knowledge sits in emailed PDFs and inconsistent drawings, so visitors and new crews work from stale maps.
- Target user: Site engineers, construction managers, HSE officers
- Dependencies: orthoimages; GNSS/RTK survey data; PostGIS
- Required components: site layer template with governance rules; stockpile volume hooks; survey pickup import; imagery refresh workflow
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Contractors pay for a single live site picture because it reduces rework and safety incidents.
- Testing and validation: Register a synthetic site ortho to control, map a known feature set, and confirm positional agreement within project tolerance; verify layer versioning increments on refresh.

### L-012 - Laydown, staging and crane zone mapping

- Description: Map material laydown areas, crane pads with swing radius envelopes, exclusion zones and temporary works footprints, with time windows when zones are active. Overlap checks flag crane envelopes crossing live haul routes or work zones.
- User problem: Crane swings and deliveries conflict with laydown space, causing unsafe improvisation on site.
- Target user: Site engineers, lift planners, HSE officers
- Dependencies: L-011; orthoimages
- Required components: zone polygon templates with time windows; swing radius envelope generator; overlap and conflict checks; zone occupancy timeline
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Contractors and lift planners pay for collision awareness between lifts, logistics and storage.
- Testing and validation: Create two overlapping zone windows and verify the conflict check fires; confirm swing radius polygons render correctly from mast height and jib length inputs.

### L-013 - Construction staging and sequencing visualization

- Description: Visualize the site and corridor state per construction stage on a timeline: which links are open, which detours apply, where earthworks stand. Stages are time-phased layer states over the corridor model and site layers. InfraWorks and scheduling-first tools show what full 4D looks like; this feature delivers stage-level GIS scenes, which is the practical middle ground and therefore hybrid.
- User problem: Staging plans are static drawings that nobody can query, so detour and closure impacts are hard to communicate.
- Target user: Construction planners, traffic managers, public liaison teams
- Dependencies: L-011; L-012; L-004
- Required components: time-phased layer groups; stage timeline controller; stage attribute standards; scene snapshot export for briefings
- Provenance: hybrid
- Complexity: high
- Priority: P1
- Commercial potential: Road authorities and contractors pay to communicate staging to the public and to coordinate utilities inside the same stages.
- Testing and validation: Build three synthetic stages over a corridor and verify layer states, dates and visibility switch correctly when scrubbing the timeline.

### L-014 - Infrastructure asset registry with linear referencing

- Description: Registry for road-corridor assets such as lanes, shoulders, kerbs, guardrail, walls and drainage furniture, referenced by route and station so inspection events, conditions and work items attach to segments. Linear referencing supports dynamic segmentation without duplicating geometry per event. LRS practice is standard at road agencies.
- User problem: Asset events are stored in spreadsheets keyed to vague descriptions, so condition and works history never line up with the map.
- Target user: Asset managers, maintenance engineers, road authority GIS staff
- Dependencies: L-001; PostGIS
- Required components: route and station reference model; dynamic segment views; event attachment schema; registry admin interface
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Road agencies and asset owners pay because linear referencing is the backbone of maintenance programming and reporting.
- Testing and validation: Load a synthetic route with events and verify dynamic segments recompute when event tables change; confirm station math behaves correctly across station equations from L-001.

### L-015 - Water distribution network mapping

- Description: Map water mains, valves, hydrants, tanks and service connections with connectivity topology, material, diameter and pressure zone attributes. Network tracing answers which valves isolate a segment for shutdown planning views. Symbology and data structure follow common utility data model conventions.
- User problem: Utilities keep network knowledge in mixed CAD and paper records, so shutdown planning takes days.
- Target user: Water utility GIS staff, network engineers, shutdown planners
- Dependencies: PostGIS topology; orthophoto base mapping; L-027
- Required components: water feature classes with connectivity; valve isolation trace; pressure zone layering; feature symbology set
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Water utilities pay because isolation tracing and accurate records reduce shutdown duration and damage claims.
- Testing and validation: Load a synthetic network with a known isolation set and verify the valve trace returns exactly the boundary valves; verify topology flags disconnected dangling mains.

### L-016 - Sewer and stormwater gravity network mapping

- Description: Map gravity mains, manholes, laterals and outfalls with invert elevations, ground levels, computed pipe slopes and flow directions. Manhole-to-manhole slope computation exposes flat or reverse pipes immediately. Depth and cover attributes support excavation risk views.
- User problem: Gravity networks fail silently in records: wrong inverts make every downstream analysis and dig risky.
- Target user: Sewer utility engineers, stormwater designers, CCTV program managers
- Dependencies: L-027; PostGIS topology; DEM
- Required components: gravity feature classes with invert schema; slope and drop computation; flow direction rules; outfall registry
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Sewer utilities pay because invert correctness underpins CCTV scoping, infiltration studies and safe excavation.
- Testing and validation: Compute slopes for a synthetic trunk with a planted reverse pipe and confirm the QA flag raises; verify cover depth equals ground minus invert at manholes.

### L-017 - Gas distribution network mapping

- Description: Map gas mains, services, valves and regulator stations with material, pressure class and installation era attributes. Pressure class boundaries are mapped explicitly to support permit and excavation screening. Access is role-gated because of safety sensitivity.
- User problem: Emergency crews need fast, correct gas network pictures during digs and incidents.
- Target user: Gas utility GIS staff, emergency response planners, permit reviewers
- Dependencies: PostGIS topology; L-027
- Required components: gas feature classes with pressure schema; pressure class boundary layers; role-based access controls; emergency print views
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Gas utilities pay because excavation damage prevention depends on accurate, quickly retrievable records.
- Testing and validation: Verify pressure class boundary polygons close without gaps on a synthetic network; confirm role gating blocks unprivileged edits on safety attributes.

### L-018 - Electric distribution network mapping

- Description: Map overhead and underground electric distribution: feeders, poles, transformers, switchgear and duct banks with phasing and voltage attributes. Connectivity supports feeder tracing views for outage communication, while full outage management remains with specialized systems.
- User problem: Planners and field crews need one current picture of the LV and MV network across mixed vintages of records.
- Target user: Electric utility GIS staff, distribution planners, field crews
- Dependencies: PostGIS topology; L-027
- Required components: electric feature classes with phasing schema; feeder trace views; pole and duct bank registries; voltage layering
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Distribution utilities pay to consolidate legacy records into one traced, maintained model.
- Testing and validation: Trace a synthetic feeder from source to end and confirm phasing continuity checks catch a swapped phase at a transformer.

### L-019 - Telecom and fiber network mapping

- Description: Map fiber routes, duct banks, manholes, splice closures and strand-level assignments with capacity attributes. Route and strand views support design of new services and quick fault location context. Strand-level records are the hard part and are modeled explicitly.
- User problem: Fiber operators lose time reconciling duct routes with strand assignments across vendors and eras of records.
- Target user: Telecom GIS staff, outside plant designers, network operations support
- Dependencies: PostGIS topology; L-027
- Required components: duct and route model; splice closure and strand schema; capacity and assignment views; fault location context layer
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Telecom operators pay because strand-level accuracy shortens design and repair cycles.
- Testing and validation: Assign strands across a synthetic route with a splice and verify continuity end to end; confirm capacity views decrement correctly as assignments are added.

### L-020 - Composite utility overlay and conflict screening

- Description: Overlay all utility layers with proposed earthworks, corridors and foundations, and screen for horizontal and vertical proximity conflicts using depth attributes and tolerance rules. Output is a ranked conflict list per station or structure that drives potholing programs in L-051. Utility conflict screening is standard practice in SUE workflows and in Civil 3D and OpenRoads design checks.
- User problem: Utility strikes are among the costliest construction failures, and they usually trace back to unscreened overlays.
- Target user: Design engineers, utility coordinators, SUE practitioners
- Dependencies: L-004; L-015; L-016; L-017; L-018; L-019
- Required components: proximity screening rules engine; depth-aware 3D clearance checks; ranked conflict list output; potholing program handoff
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Owners and contractors pay because screening cuts strike risk and redesign loops.
- Testing and validation: Run screening over a synthetic crossing with a known conflict and one near-miss; verify ranking and tolerance behavior and that lowering a utility below threshold clears the flag.

### L-021 - Legacy utility record georeferencing and digitization

- Description: Georeference scanned as-built sheets against control or known fabric, then digitize utility features with attributes plus a record quality flag and source document link. Every feature keeps provenance so downstream users know what is measured versus inferred. Bulk progress tracking shows coverage by district.
- User problem: Decades of paper as-builts are invisible to modern workflows until someone re-creates them from memory.
- Target user: Utility GIS technicians, digitization contractors, records managers
- Dependencies: georeferencing tooling with ground control points; L-027; PostGIS
- Required components: scan georeferencing workflow; digitization editor with provenance fields; source document attachment store; district progress tracking
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Utilities and municipalities pay to convert legacy paper into queryable network records.
- Testing and validation: Georeference a test scan to known control and measure residual error; digitize a sample and verify provenance flags and document links persist through export.

### L-022 - Subsurface utility data quality classification

- Description: Tag utility features with positional confidence classes following ASCE 38 style SUE quality levels, from records-based inference up to exposed and surveyed verification. Classification drives symbology, conflict screening thresholds and risk language in reports. Classification practice exists in SUE work; a managed, queryable classification layer inside the GIS is the hybrid addition.
- User problem: Designers cannot tell which utility lines are confirmed and which are folklore, so risk decisions are guesswork.
- Target user: SUE practitioners, utility coordinators, design leads
- Dependencies: L-020; L-021
- Required components: quality level attribute schema; confidence symbology set; screening threshold integration; source and method metadata
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Owners pay on risk-sensitive projects because confidence classes let them target verification spending.
- Testing and validation: Classify a synthetic network with mixed sources and verify symbology and screening thresholds respond per class; confirm class changes require reason metadata.

### L-023 - Site planning constraints support

- Description: Assemble site constraints for layout studies: easements and right-of-way bands, buffer zones, slope bands from DEM, drainage paths and known utility corridors, composed into a buildable area screening layer. Supports early site layout comparisons before detailed grading. InfraWorks is a useful concept reference for fast site context modeling.
- User problem: Early site layouts ignore constraints that surface later as redesign and permit delays.
- Target user: Site civil engineers, land development planners, feasibility analysts
- Dependencies: DEM; L-044; L-043
- Required components: constraint layer compiler; buildable area screening raster; slope and drainage band styling; scenario comparison views
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Developers and consultancies pay because early constraint screening protects feasibility margins.
- Testing and validation: Compose constraints on a synthetic site with a known buildable pocket and verify the screening layer excludes exactly the constrained areas at set thresholds.

### L-024 - Construction progress monitoring with imagery comparison

- Description: Register periodic UAV ortho mosaics to site control and compare epochs to highlight active work areas through change rasters. Overlay designed elements from the corridor model on current imagery to review built versus planned state at zone level. Progress claims can be checked against imagery evidence before payment.
- User problem: Progress reports are self-declared and hard to verify, delaying payments and hiding schedule risk.
- Target user: Construction managers, owners engineers, progress consultants
- Dependencies: orthoimages; L-011; L-004; change detection raster tooling
- Required components: epoch image registration; change raster generation; design overlay on imagery; zone-level progress annotation
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Owners and lenders pay for independent, imagery-based progress evidence on major jobs.
- Testing and validation: Register two synthetic epochs with a known change footprint and verify the change raster bounds the changed area; confirm design overlay alignment on imagery within tolerance.

### L-025 - As-built versus design surface comparison

- Description: Compare as-built topographic surfaces from survey or UAV capture against design corridor surfaces, producing residual maps styled by tolerance bands plus volume deltas by zone. Repeating the comparison across epochs shows convergence toward design. This closes the loop between L-004 design surfaces and field capture.
- User problem: Acceptance arguments between contractor and owner need an objective, repeatable surface comparison.
- Target user: Construction engineers, survey managers, QA inspectors
- Dependencies: L-004; L-007; survey or UAV surface import
- Required components: surface residual computation; tolerance band styling; zone volume delta reports; epoch convergence tracker
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Owners and contractors pay because objective comparison accelerates acceptance and payment.
- Testing and validation: Difference a synthetic as-built with planted deviations against design and verify residual map values and volume deltas match planted magnitudes within tolerance.

### L-026 - Station-based as-built alignment deviation analytics

- Description: Compare as-built stringlines against design alignment and profile station by station, producing horizontal offset and vertical deviation series with tolerance bands and outlier flags, tracked across survey epochs. Deviation tables exist in survey office software; the proposed step is corridor-wide automated flagging, epoch trending and GIS-integrated reporting without manual extraction.
- User problem: Deviation checking is done in fragments by hand, so systematic drift or settlement along a corridor goes unnoticed.
- Target user: Construction surveyors, QA engineers, track and pavement engineers
- Dependencies: L-001; L-002; L-027
- Required components: station offset deviation computation; tolerance band engine; epoch trend tracking; flagged outlier queue with map jump
- Provenance: proposed
- Complexity: medium
- Priority: P2
- Commercial potential: Rail and highway owners pay on precision jobs where systematic deviation means rework or speed restrictions.
- Testing and validation: Inject known deviations into a synthetic as-built stringline and verify computed offsets, band flags and epoch trend direction match the injected pattern.

### L-027 - Engineering survey point integration

- Description: Ingest total station, GNSS/RTK and leveling observations with full metadata covering instrument, crew, method and epoch, apply coordinate transformations to the project CRS, and store points with quality flags and adjustment references. Points become the shared substrate for stakeout, as-built and monitoring features.
- User problem: Survey data arrives as scattered CSV exports with unknown datums, breaking every downstream computation.
- Target user: Licensed surveyors, survey office managers, construction engineers
- Dependencies: PROJ coordinate transformations; GNSS/RTK survey data; total station data imports; PostGIS
- Required components: observation importer with metadata schema; CRS transformation service; point quality flag model; adjustment result linkage
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Survey firms and contractors pay because clean point ingestion protects every measured deliverable.
- Testing and validation: Import a sample dataset in a known CRS with deliberate datum mismatch and verify transformation correctness against reference coordinates; confirm metadata round-trips without loss.

### L-028 - Construction control network registry

- Description: Registry of project control monuments with coordinates, elevation, observation history and stability notes, linked to survey epochs from L-027. Stability trends warn when a control point moved before it corrupts stakeout. This is the backbone every site measurement trusts.
- User problem: Control points get disturbed without anyone noticing, silently corrupting weeks of stakeout work.
- Target user: Chief surveyors, survey office managers
- Dependencies: L-027; PostGIS
- Required components: monument registry schema; epoch observation history; stability trend flags; control print sheets for crews
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Contractors and agencies pay because control integrity prevents expensive re-survey.
- Testing and validation: Add synthetic re-observations with a planted displacement at one epoch and verify the stability flag fires with correct epoch identification.

### L-029 - Stakeout preparation and markout generation

- Description: Generate stakeout lists and cut/fill markout values at stations, offsets and grid nodes from the current design model, formatted for field crews and total station or GNSS controllers. Sets are versioned against design revisions so crews never stake a superseded design.
- User problem: Stakeout sheets are prepared manually and drift out of sync with the latest design revision.
- Target user: Construction surveyors, crew leads, site engineers
- Dependencies: L-001; L-002; L-004; L-027
- Required components: station offset stakeout generator; cut fill markout computation; controller-ready export formats; revision bound set versioning
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Contractors pay because wrong-version stakeout is a direct rework cost.
- Testing and validation: Generate stakeout for a synthetic alignment and verify computed offsets and cut/fill against hand calculations; confirm a new design revision invalidates prior stakeout sets.

### L-030 - Machine guidance model export

- Description: Export design surfaces, alignments and linework in file formats accepted by major GNSS machine control and grading systems, with per-revision model versioning and checksum records. Export logs record which model version each machine received.
- User problem: Model transfers to machines are ad hoc, and grader operators sometimes work from stale surfaces.
- Target user: Construction surveyors, machine control technicians, grading superintendents
- Dependencies: L-004; L-007; LandXML export; surface triangulation tooling
- Required components: machine control format export profiles; model version registry with checksums; transfer log per machine unit; simplified design surface packaging
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Earthmoving contractors pay because guided machines only earn their value on current models.
- Testing and validation: Export a synthetic corridor model, re-import with an independent reader and compare triangle counts and vertex coordinates; verify the version registry updates on re-export.

### L-031 - Infrastructure digital twin scene assembly

- Description: Assemble a scene-level twin for a corridor or campus: terrain, corridor models, utility networks, structures and imagery draped in one 3D scene with layer provenance and epoch metadata per asset. InfraWorks and Bentley infrastructure twin programs are concept references for the full ambition; the honest hybrid scope here is scene-level integration with GIS governance, not full BIM fidelity.
- User problem: Project knowledge is split across CAD, GIS and documents, so stakeholders cannot see one current picture.
- Target user: Asset owners, project directors, GIS managers
- Dependencies: L-004; L-015; L-016; L-046; 3D tile scene layers; orthoimages
- Required components: scene assembly pipeline; provenance and epoch metadata model; 3D tiling services; twin layer governance rules
- Provenance: hybrid
- Complexity: very-high
- Priority: P2
- Commercial potential: Infrastructure owners pay for a single governed scene used across design, construction and operations handover.
- Testing and validation: Assemble a synthetic scene from corridor, network and structure layers and verify each asset carries provenance metadata; confirm scene tiling loads progressively without coordinate drift.

### L-032 - Asset lifecycle status mapping

- Description: Propose a governed status model per asset: designed, approved, under construction, as-built accepted, operational, decommissioned, propagated from project events and inspection outcomes. Queries answer lifecycle questions corridor-wide, for example which as-built acceptance is still pending. The proposed part is status propagation as a managed, cross-phase GIS layer rather than per-team spreadsheets.
- User problem: Nobody can answer corridor-wide what is built, accepted and operational without collecting status by hand.
- Target user: Project directors, asset managers, program controls teams
- Dependencies: L-014; L-031
- Required components: lifecycle state model; status propagation rules from events; status history tables; corridor-wide status views
- Provenance: proposed
- Complexity: medium
- Priority: P2
- Commercial potential: Owner organizations pay because lifecycle status underpins warranty, handover and operations readiness.
- Testing and validation: Push synthetic project events through propagation rules and verify resulting states and history entries; confirm rejected events land in an exception queue with reasons.

### L-033 - Pavement condition segment mapping

- Description: Map pavement condition ratings, PCI style following ASTM D6433 concepts or agency-defined indices, onto linearly referenced segments with color ramps by rating class and year. Condition history per segment supports deterioration views and program targeting. Registry references come from L-014.
- User problem: Condition data sits in inspection spreadsheets that never align with the network map.
- Target user: Pavement engineers, asset managers, program planners
- Dependencies: L-014; PostGIS
- Required components: condition rating schema; LRS segment condition join; rating color ramp standards; condition history tables
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Road agencies pay because condition maps justify and target maintenance budgets.
- Testing and validation: Load synthetic ratings with known segment ranges and verify joins, ramps and history views; confirm rating changes produce dated history entries.

### L-034 - Pavement distress photo inventory

- Description: Attach geo-tagged distress photos to pavement segments with distress type, severity and direction of travel, captured from survey vehicles or tablets. Photos become verifiable evidence for condition ratings and contractor disputes.
- User problem: Condition disputes end unresolved because there is no location-exact photo evidence.
- Target user: Pavement inspectors, contract administrators
- Dependencies: L-033; image attachment store
- Required components: geo-tagged photo capture schema; distress type and severity coding; segment photo gallery views; inspection QA sampling
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Agencies pay because photo evidence standardizes inspection quality across districts.
- Testing and validation: Attach photos with synthetic coordinates and verify segment association by direction of travel; confirm QA sampling draws a balanced random set with audit trail.

### L-035 - Pavement rehabilitation treatment mapping

- Description: Assign treatment zones covering patching, mill and overlay, reconstruction and sealing, with planned year and estimated quantities, mapped as program scenario layers for multi-year planning. Scenario comparisons show treatment mix and coverage across the network.
- User problem: Rehabilitation programs are communicated as tables, so councils and publics cannot see where work lands.
- Target user: Pavement program managers, public works directors
- Dependencies: L-033; L-014
- Required components: treatment zone editor; program year scenario layers; quantity rollups per scenario; public communication map exports
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Agencies pay because visible programs survive budget scrutiny better than tables.
- Testing and validation: Create a three-year synthetic program and verify quantities roll up per year and scenario; confirm scenario toggling changes only intended layers.

### L-036 - Drainage design support overlays

- Description: Corridor-scale drainage overlays for design review: flow accumulation and catchment boundaries computed from DEM around the alignment, contributing areas draining to proposed drainage points, and minimum grade heatmaps along profiles. This is mapped decision support, not hydrologic modeling, which remains with specialty engines, and is therefore hybrid.
- User problem: Drainage designers scan terrain by eye to place culverts and inlets, missing upslope contributors.
- Target user: Drainage designers, road design engineers
- Dependencies: DEM; L-001; L-002
- Required components: flow accumulation rasters; catchment delineation along corridor; contributing area maps per drainage point; profile grade heatmaps
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: Design consultancies pay because early contributor mapping prevents late culvert resizing.
- Testing and validation: Run delineation over a synthetic terrain with a known catchment and compare boundary and contributing area against an independent hydrology tool result.

### L-037 - Stormwater network tracing and discharge mapping

- Description: Trace upstream and downstream through storm sewer networks to map the contributing system and ultimate discharge point for any pipe or inlet, supporting permitting reviews and water quality questions. Outfall registry links each system to receiving waters.
- User problem: Permit reviewers ask which outfall serves a given inlet and nobody can answer quickly from flat drawings.
- Target user: Stormwater engineers, permitting staff, municipal stormwater program managers
- Dependencies: L-016; pgRouting style network tracing; PostGIS
- Required components: upstream and downstream trace services; contributing system maps; outfall registry with receiving water links; permit review exports
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Municipal stormwater programs pay because trace answers speed permits and compliance reviews.
- Testing and validation: Trace a synthetic branching network and verify upstream sets and discharge points match the known topology; confirm loop prevention on cyclic test data.

### L-038 - Culvert and drainage structure inventory

- Description: Inventory culverts, headwalls, ditches, energy dissipators and trash racks with size, material, slope, condition notes and photo links, referenced to the corridor registry. Inspections can be scheduled by risk and age filters.
- User problem: Culverts are only found when they fail, because no one maintains a complete structure inventory.
- Target user: Maintenance engineers, drainage inspectors
- Dependencies: L-014; PostGIS
- Required components: drainage structure schema; photo and condition links; risk and age filter views; inspection scheduling hooks
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Road agencies pay because proactive culvert replacement is far cheaper than washout repairs.
- Testing and validation: Load a synthetic inventory and verify filter views and photo links; confirm registry reference integrity against L-014 routes.

### L-039 - Gravity network invert and slope QA checks

- Description: Automated checks across gravity networks: reverse or flat slopes, invert discrepancies at manholes, implausible drops, cover depth outside design ranges, and missing inverts. Findings are listed per segment with map jump and severity, feeding design and digitization QC.
- User problem: Bad inverts enter records through digitization and are discovered during excavation or modeling.
- Target user: Sewer utility GIS staff, modelers, design reviewers
- Dependencies: L-016; PostGIS
- Required components: rule-based QA engine; severity classification; segment finding lists with map jump; remediation tracking fields
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Utilities and consultants pay because QA records protect modeling and excavation decisions.
- Testing and validation: Plant each defect type in a synthetic network and confirm the engine reports exactly those findings with correct severity; verify no false positives on clean data.

### L-040 - Quantity takeoff from geometry

- Description: Measure lengths, areas, volumes and counts directly from governed geometry layers, for example kerb lengths by type, pavement areas by structure and trench volumes by utility segment, itemized per location. Each measurement records source layer version and date so quantities are auditable when designs change. Measurement-based takeoff exists in Civil 3D QTO and QGIS workflows; the governed audit trail is the integration value.
- User problem: Quantity spreadsheets decouple from drawings and silently go stale after every revision.
- Target user: Quantity surveyors, estimators, design leads
- Dependencies: L-004; L-007; L-016; PostGIS
- Required components: measurement engine by geometry type; item mapping to measurement sets; source version stamping; audit trail and diff reports
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Estimators and owners pay because auditable quantities cut variation disputes.
- Testing and validation: Measure a synthetic kit of known lengths, areas and volumes and confirm engine outputs match closed-form values; revise a layer and verify the diff report lists changed quantities.

### L-041 - Geometry-linked bill of quantities

- Description: Link bill of quantities item codes to geometry selections so quantity recomputation updates items when the design changes, with change logs per revision. Payment applications can reference measurement sets with full provenance. Costing software exists everywhere; live geometry-linked recomputation inside the GIS is the hybrid step.
- User problem: Bill of quantities lines and drawings drift apart, and every revision triggers days of manual recount.
- Target user: Quantity surveyors, estimators, contract administrators
- Dependencies: L-040; PostGIS
- Required components: item to geometry linkage schema; revision recomputation service; change log per item line; payment application extracts
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: Contractors and owners pay because linked quantities reduce re-measure labor and disputes.
- Testing and validation: Change a linked design element and verify affected item lines recompute with correct deltas logged; unlinked items remain flagged as manual.

### L-042 - Right-of-way encroachment detection

- Description: Detect fences, buildings, vegetation, stockpiles and parked equipment inside the right-of-way band by comparing periodic imagery and survey captures against ROW geometry, producing an encroachment case list with photos, location and severity for follow-up.
- User problem: Encroachments accumulate quietly along corridors until they block works or create liability.
- Target user: ROW agents, corridor maintenance teams, legal support staff
- Dependencies: L-043; orthoimages; L-027
- Required components: in-band intersection screening; imagery and survey change inputs; case list with severity workflow; evidence photo attachment
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Road and rail owners pay because encroachment management protects safety and future works.
- Testing and validation: Plant synthetic features partially inside a ROW band and verify detection cases with correct geometry splits and severity assignment; confirm re-scan closes resolved cases.

### L-043 - Right-of-way mapping and band generation

- Description: Generate right-of-way bands at variable widths along the alignment from station-width tables, map acquired versus required ROW, and maintain amendment history when widths change by section. Bands feed encroachment screening and acquisition analysis.
- User problem: ROW extents are maintained as disconnected legal exhibits that rarely match the current alignment.
- Target user: ROW agents, design engineers, property teams
- Dependencies: L-001; L-044; PostGIS
- Required components: station-width band generator; acquired versus required status fields; amendment history tracking; legal exhibit export views
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Road authorities pay because ROW bands anchor acquisition, access control and encroachment work.
- Testing and validation: Generate a band from a synthetic width table with a planted width change and verify geometry, station ranges and amendment history; confirm band edges follow curve widening rules when configured.

### L-044 - Easement and construction easement mapping

- Description: Map permanent and temporary construction easements with instrument references, grantor, expiry dates and condition notes, styled as constraints over design and site layers. Expiry reports warn about temporary easements lapsing while works or staging still need them.
- User problem: Temporary easements expire unnoticed, forcing last-minute renegotiation while equipment sits on site.
- Target user: ROW agents, project managers, legal support staff
- Dependencies: L-043; PostGIS
- Required components: easement schema with instrument links; constraint symbology over design layers; expiry and lapse reports; grantor contact references
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Agencies and contractors pay because lapse surprises cost more than record keeping.
- Testing and validation: Create synthetic easements with expiry dates straddling a report date and verify lapse warnings; confirm constraint styling appears in design overlay views.

### L-045 - Property impact and acquisition screening

- Description: Intersect proposed corridor and site footprints with parcel fabric to list affected parcels, impact areas, partial take geometry and buildings inside impact zones, as screening support for acquisition scoping. Authoritative cadastral management remains with the land administration side; this feature is project-side impact analysis.
- User problem: Impact counts for budgeting are assembled by hand and miss partial takes and structure impacts.
- Target user: Acquisition agents, project managers, estimators
- Dependencies: L-004; L-043; parcel polygon dataset
- Required components: footprint parcel intersection engine; partial take geometry extraction; affected building screening; impact summary tables
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Project owners pay because early impact screening anchors acquisition budgets.
- Testing and validation: Intersect a synthetic corridor with parcels of known areas and verify impact areas and partial take geometry match hand-computed values.

### L-046 - Bridge and structure registry mapping

- Description: Registry map of bridges, culvert structures, retaining walls, sign gantries and noise walls with type, span summary, material, year and inspection dates, referenced to the corridor registry. Structure points and footprint polygons support design, load permitting context and maintenance views.
- User problem: Structure knowledge is split between bridge management systems and drawing archives with no GIS entry point.
- Target user: Bridge inspectors, asset managers, permit engineers
- Dependencies: L-014; PostGIS
- Required components: structure registry schema; footprint and point representations; inspection date tracking; permitting context layers
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Agencies pay because structure registries feed inspections, permits and replacement programming.
- Testing and validation: Load synthetic structures with references and verify registry joins, footprint rendering and inspection date tracking; confirm referential integrity to routes.

### L-047 - Structure inspection and condition logging

- Description: Log inspection events per structure with condition state, element-level defects referenced to spans and abutments, and photo evidence. Defects map to structure geometry so deterioration can be viewed spatially over successive inspections.
- User problem: Inspection findings sit in PDFs, so deterioration trends across years are invisible.
- Target user: Bridge inspectors, structural engineers, asset managers
- Dependencies: L-046; image attachment store
- Required components: inspection event schema; element and span defect references; photo evidence links; condition trend views per structure
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Agencies pay because structured inspection data drives load rating and repair priorities.
- Testing and validation: Record two synthetic inspections with planted defect growth and verify trend views show the delta by element; confirm photos attach to correct spans.

### L-048 - Structure clearance mapping from scans

- Description: Extract vertical and lateral clearances under bridges, sign gantries and overhead utilities from mobile laser scans or targeted total station shots, and publish maintained clearance constraint layers for oversize vehicle permit screening and works planning. Clearance surveys exist as service work; the proposed step is keeping clearances as governed, current GIS layers instead of one-off reports.
- User problem: Oversize permits rely on stale clearance notes, and vehicles strike structures in practice.
- Target user: Permit engineers, maintenance engineers, haulage planners
- Dependencies: L-046; point cloud data
- Required components: clearance extraction from scan profiles; minimum clearance per segment; clearance constraint layers; measured versus recorded discrepancy flags
- Provenance: proposed
- Complexity: medium
- Priority: P2
- Commercial potential: Road authorities and permit offices pay because current clearance layers cut strike incidents.
- Testing and validation: Extract clearances from a synthetic scan with planted limiting points and verify per-segment minimums and discrepancy flags against known values.

### L-049 - Construction haul route mapping

- Description: Map approved haul routes between cut and fill zones, borrow pits, plants and disposal sites, with bridge and pavement restriction notes, time windows and community-sensitive segments. Route assignments feed the earthworks optimizer in L-010 and staging visualizations.
- User problem: Trucks default to shortest paths that cross restricted bridges or sensitive neighborhoods.
- Target user: Construction planners, haulage subcontractors, community liaison staff
- Dependencies: L-008; L-010; road network dataset with restrictions
- Required components: route approval workflow layers; restriction and time window attributes; community sensitivity overlays; route assignment exports
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Contractors and authorities pay because compliant routing avoids fines and complaints.
- Testing and validation: Assign routes on a synthetic network with a planted restriction and verify the approved route avoids it; confirm time window logic excludes restricted segments at night where configured.

### L-050 - Slope and embankment movement monitoring overlay

- Description: Overlay repeated GNSS, prism and leveling observations on cut slopes and embankments as displacement vectors and time series, with threshold flags per monitoring point and slope polygon context from design. Instrument monitoring exists in the geotechnical world; the hybrid value is a spatial overlay that ties movement data to design slopes and construction stages.
- User problem: Slope movement data lives in instrument vendor silos and is never seen against the as-built slope map.
- Target user: Geotechnical engineers, construction surveyors, asset owners
- Dependencies: L-027; L-009; time series store
- Required components: monitoring point registry; displacement vector and time series rendering; threshold alert rules; slope context from design layers
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Owners on risky terrain pay for early warning tied to the actual slope geometry.
- Testing and validation: Load synthetic observation epochs with a planted displacement trend at one point and verify vector rendering, threshold flag timing and slope context linkage.

### L-051 - Potholing and utility exposure tracking

- Description: Structured registry of vacuum excavation test holes: location, date, depth, measured position and size of each exposed utility, with photos, feeding quality level upgrades in L-022 from inferred to verified. Proposed because exposure records today live in field notes and PDFs, disconnected from conflict screening.
- User problem: Verified utility positions from potholing are never systematically fed back into the network records.
- Target user: SUE practitioners, utility coordinators, excavation crews
- Dependencies: L-020; L-022; GNSS/RTK survey data
- Required components: test hole registry with depth records; exposed utility measurement capture; photo evidence links; quality level upgrade workflow
- Provenance: proposed
- Complexity: low
- Priority: P2
- Commercial potential: Owners on utility-heavy projects pay because verified exposures reduce strike risk on the most dangerous crossings.
- Testing and validation: Log synthetic test holes with measured offsets against assumed positions and verify registry entries, photo links and the quality level upgrade in L-022 data.

### L-052 - Pavement layer thickness mapping from GPR grids

- Description: Map ground penetrating radar derived pavement layer thickness grids covering surface, bound and base layers along the network, averaged to segments for design and load rating inputs. GPR collection is specialized service work; the hybrid contribution is standardized grid ingest, segment averaging and integration with condition and treatment layers.
- User problem: Thickness assumptions default to as-built drawings that do not match reality after decades of overlays.
- Target user: Pavement designers, load rating engineers, rehabilitation program managers
- Dependencies: L-014; raster ingest tooling
- Required components: GPR grid ingest profile; segment averaging services; thickness layer symbology; links to condition and treatment layers
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Agencies pay because real thickness data prevents under or over-designed rehabilitation.
- Testing and validation: Ingest a synthetic GPR grid with known layer boundaries and verify raster values, segment averages and symbology; confirm flags for gaps outside surveyed sections.

### L-053 - Construction inspection geo-log

- Description: Daily inspection reports pinned to locations: work performed, weather, hold points, defects and instructions, searchable by zone, contract and date, with photo attachments. Over time the log becomes the geo-historical record supporting claims defense and maintenance handover.
- User problem: Daily diaries are paper or word processor files that cannot be searched by location when a dispute arises.
- Target user: Site inspectors, resident engineers, contract administrators
- Dependencies: L-011; image attachment store
- Required components: location pinned report schema; zone and contract filters; photo attachment workflow; claim support search views
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Owners and contractors pay because searchable geo-history settles claims faster.
- Testing and validation: Create synthetic daily logs across zones and dates and verify filtered searches return correct entries; confirm photo attachments resolve to correct locations.

### L-054 - Design epoch comparison for corridor geometry

- Description: Compare design revisions epoch to epoch: alignment shifts, profile changes and corridor surface deltas mapped by station, with a change register per revision for review committees. Revision management lives in CAD and BIM today; the proposed step is a GIS-side spatial change register that non-CAD stakeholders can query.
- User problem: Review committees see final drawings only, so the spatial impact of a revision is not communicated until late.
- Target user: Design leads, review committee members, project controls teams
- Dependencies: L-001; L-002; L-004; PostGIS
- Required components: design revision epochs; station-based geometry diff computations; change register tables; review committee report extracts
- Provenance: proposed
- Complexity: medium
- Priority: P2
- Commercial potential: Owners pay because visible change registers speed approvals and reduce rework surprises.
- Testing and validation: Diff two synthetic design epochs with planted shifts and verify change register entries, station ranges and surface delta magnitudes match the planted changes.

### L-055 - Facility handover GIS data package

- Description: Package as-built geometry, attributes, documents and photos per asset class for operations handover, mapped to receiving asset management schemas, with completeness checks and acceptance sign-off tracking before export. Handover packages become the operational registry seed instead of a folder of PDFs.
- User problem: Handover packages are folder dumps that operations teams spend months re-entering.
- Target user: Project engineers, asset managers, operations readiness teams
- Dependencies: L-014; L-025; L-032; L-046
- Required components: handover schema mapping profiles; completeness and QA checks; acceptance sign-off workflow; package export formats
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Owners pay because structured handover compresses the data re-entry tax at project close.
- Testing and validation: Assemble a synthetic handover with a planted gap and verify completeness checks catch it; confirm the exported package validates against the mapped receiving schema.

