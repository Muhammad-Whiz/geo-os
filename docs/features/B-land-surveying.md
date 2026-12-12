# Department B: Land Surveying

60 features (target 60).

### B-001 - COGO bearing and distance point creation

- Description: Enters points by bearing or azimuth and distance from a setup point, with support for angle right, angle left, deflection, and direction reversal. Handles curves entered as radius with chord or tangent definitions and stores each solution with its construction lineage. This is the core coordinate geometry calculator found in Carlson Survey, MicroSurvey CAD, Trimble Business Center and Topcon MAGNET. Solutions are reversible so the surveyor can walk a boundary forward or backward.
- User problem: Surveyors spend a large share of boundary work recomputing corners by hand from deed calls, and manual arithmetic invites transcription errors.
- Target user: land surveyors, cadastral mappers, survey technicians
- Dependencies: coordinate geometry core; project point store
- Required components: COGO command line and dialog tooling; point store with construction lineage; bearing and azimuth input parser (quadrant and whole-circle); undo and recompute chain
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Land surveying firms and civil consultants pay as baseline office capability; no survey office will adopt the platform without it.
- Testing and validation: Golden case tests against published bearing-distance examples; round-trip tests where a solution is re-inverted to recover the origin; property tests that reversing a call returns the same geometry.

### B-002 - Inverse computation reporting

- Description: Computes bearing or azimuth, horizontal distance, and vertical difference between any two stored points, in the units of the active job. Produces tabular reports for boundary courses, control ties, and check measurements, and flags courses that exceed job tolerance. Batch inverse runs over point pairs or a sequential point list support deed description checks.
- User problem: Surveyors repeatedly need the bearing and distance between existing points to compare against record deeds and to draft descriptions.
- Target user: land surveyors, survey technicians, plan review agencies
- Dependencies: coordinate geometry core; B-032
- Required components: inverse engine for 2D and 3D; batch pair and sequential list runner; report tabulation with tolerance flags; clipboard and CSV export
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Included capability that survey offices expect; it retains users rather than generating standalone revenue.
- Testing and validation: Compare against hand-computed inverses and vendor sample jobs; verify unit conversions (degrees-minutes-seconds, gons, feet variants) to machine precision.

### B-003 - Missing line computation

- Description: Derives the bearing and distance between two points that were observed from a common setup without a direct shot between them, reproducing the total station missing line routine. Supports multiple setups and reports both forward and back bearings. Essential for boundary ties where obstacles block direct measurement.
- User problem: Obstacles often prevent a direct measurement between corners, yet the relationship between those corners is legally required in descriptions and plats.
- Target user: land surveyors, construction surveyors
- Dependencies: coordinate geometry core; setup and backsight orientation model
- Required components: missing line solver; multi-setup association; reporting with forward and reverse values
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Expected table stakes in survey software; bundled value for field-crew productivity.
- Testing and validation: Validate against instrument-generated missing line results on sample jobs; algebraic test that the derived line matches the direct inverse.

### B-004 - Circular curve computation suite

- Description: Solves horizontal circular curves from any two known elements such as radius, delta angle, tangent, chord, arc length, middle ordinate, or external. Produces PC, PI, PT, and curve midpoint coordinates and supports curve-through-three-points fitting. Curves can be attached to alignments and exported to LandXML.
- User problem: Deeds and right-of-way plans define boundaries on curves, and surveyors must solve or reconstruct them from incomplete record elements.
- Target user: land surveyors, right-of-way agents, highway surveyors
- Dependencies: coordinate geometry core; LandXML parser
- Required components: curve solver with element-pair combinations; point-of-curve and point-of-tangent placement; LandXML import and export of curve data; curve table generation
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Core for survey and right-of-way work at DOTs, municipalities, and land development firms.
- Testing and validation: Solve every element-pair combination with known-answer tests; cross-check chord and arc geometry numerically against analytic circle math.

### B-005 - Spiral and transition curve geometry

- Description: Computes clothoid transition spirals including shift, TS, SC, CS, and ST points, spiral angles, and p and k values from record parameters. Supports symmetric and asymmetric spirals between tangents and circular curves. Needed for rail and highway right-of-way retracement where records define spirals, and LandXML carries spiral elements.
- User problem: Rail and highway records define spirals by parameters that most basic COGO tools cannot handle, forcing external calculation.
- Target user: rail and highway surveyors, right-of-way specialists
- Dependencies: coordinate geometry core; alignment model
- Required components: clothoid element solver; spiral point computation; alignment attachment; LandXML spiral support
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: DOTs, railroads, and their consultants pay for reliable spiral support; niche but persistent demand.
- Testing and validation: Verify against published clothoid tables and vendor sample alignments; round-trip through LandXML files containing spirals.

### B-006 - Intersection solvers

- Description: Solves bearing-bearing, bearing-distance, distance-distance, direction-perpendicular, and angle-bisector intersections between defined lines and arcs. Reports all valid solutions and marks ambiguous or degenerate cases instead of silently picking one. Widely used to reestablish corners from record ties.
- User problem: Boundary corners are often defined only as the meeting of two record lines, which must be intersected to create the corner point.
- Target user: land surveyors, cadastral technicians
- Dependencies: coordinate geometry core
- Required components: intersection solver family; degenerate case detection; multi-solution presentation
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Standard office capability bundled with survey tools.
- Testing and validation: Known-answer tests for each solver type including parallel, coincident, and no-solution cases.

### B-007 - Offset and parallel geometry tools

- Description: Creates parallel lines, offset curves, and corner chords at specified distances inside or outside a boundary or centerline, with fillets at deflections. Computes gutter lines, sidewalk lines, and fence lines from right-of-way centerlines. Offsets preserve curve radius relationships and report arc element changes.
- User problem: Surveyors constantly generate offset lines for rights-of-way, easements, and construction reference from record centerlines.
- Target user: land surveyors, construction surveyors, right-of-way agents
- Dependencies: coordinate geometry core; B-004
- Required components: parallel line and curve offsetter; fillet and corner treatment; offset point generation
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Bundled capability used daily in right-of-way and site survey work.
- Testing and validation: Geometric invariants: offset distance constant along lines and curves; fillet tangency checks; round-trip comparisons with vendor outputs.

### B-008 - Area and perimeter computation

- Description: Computes enclosed area and perimeter from point sequences, polylines, and parcel boundaries including arc segments, with acreage and hectares in job units. Supports segment deletion, insertion, and curve replacement with recomputation, and reports the closure condition of the defining traverse. Covers curved-boundary area where segments are arcs.
- User problem: Legal area reporting requires exact tract computation from survey geometry, not scaled measurements from a drawing.
- Target user: land surveyors, cadastral mappers, title reviewers
- Dependencies: coordinate geometry core; parcel geometry model
- Required components: area and perimeter engine with arc handling; closure condition report; unit-aware area output (acres, hectares, square feet)
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Every boundary deliverable depends on it; expected in survey office tools.
- Testing and validation: Compare against closed-form areas for synthetic shapes with arcs; cross-check with independent geometry libraries; closure sensitivity tests.

### B-009 - Area partitioning and lot split

- Description: Splits a tract by a line at a bearing through a point, parallel to a side, or by cut-off area, including equal-area and ratio splits and corner clipping. Maintains parent-child area lineage so original and remainder areas always reconcile. Handles curved boundaries and generates new lot corners with computed descriptions.
- User problem: Subdivision and family-split work requires cutting tracts to exact target areas while keeping a defensible record of the parent parcel.
- Target user: land surveyors, subdivision designers, land planners
- Dependencies: coordinate geometry core; B-008; parcel geometry model
- Required components: split solvers (bearing line, area cutoff, parallel); parent-child lineage store; new corner labeling and reporting
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Survey firms doing subdivisions and estate splits pay for reliable area-targeted cutting.
- Testing and validation: Split-to-target-area tests with exact area assertions; lineage reconciliation where the sum of parts equals the parent within numeric tolerance.

### B-010 - Traverse entry and closure analysis

- Description: Enters traverse legs from field notes or instrument files, computes angular and linear misclosure, and reports closure precision as a ratio. Supports closed loops, closed-link traverses between control, and open traverses with warnings. Provides a closure diagram for review before adjustment.
- User problem: Field crews need immediate closure feedback to decide whether to re-observe before leaving the site.
- Target user: land surveyors, geodetic surveyors, survey crew chiefs
- Dependencies: coordinate geometry core; B-032
- Required components: traverse data model with setups and observations; misclosure computation (angular and linear); precision ratio and closure diagram; open traverse handling
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Foundational for survey offices and public agencies with traverse-based control practice.
- Testing and validation: Classic textbook traverses with known misclosures; synthetic traverses built from exact geometry then perturbed to produce measurable misclosure.

### B-011 - Compass, transit, and Crandall traverse adjustments

- Description: Distributes traverse misclosure using compass (Bowditch), transit, or Crandall rules, selected per agency practice. Reports adjusted bearings, distances, and coordinates with before-and-after comparison. Preserves raw observations so alternative adjustments can be replayed against the same data.
- User problem: Different jurisdictions mandate different adjustment rules, and offices must reproduce agency-specified methods exactly.
- Target user: land surveyors, agency review staff
- Dependencies: B-010; least squares engine
- Required components: adjustment rule implementations (Bowditch, transit, Crandall); raw observation retention; adjustment comparison report
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Required by agency workflows; a differentiator when agency methods are supported out of the box.
- Testing and validation: Published example traverses adjusted by each rule with reference results; identical-input replay checks between methods.

### B-012 - Least squares adjustment engine

- Description: Network least squares adjustment of 2D and 3D survey networks from angles, distances, GNSS baselines, and leveling observations, with full covariance propagation. Supports fixed and weighted control, observation weighting by standard deviations, and error ellipses for every adjusted point. Role-equivalent to the adjustment engines in STAR*NET, Trimble Business Center, and Leica Infinity.
- User problem: Modern control and boundary work increasingly demands defensible least squares results rather than rule-of-thumb adjustments.
- Target user: licensed surveyors, geodetic engineers, agency checkers
- Dependencies: least squares engine; observation data model; sparse matrix solvers
- Required components: observation equation builder; sparse normal equation solver; covariance and error ellipse computation; chi-square and variance factor reporting
- Provenance: existing-industry
- Complexity: very-high
- Priority: P0
- Commercial potential: Survey firms, DOTs, and calibration-heavy industrial sites pay for defensible adjustment; it anchors professional trust in the platform.
- Testing and validation: Adjust reference networks with independently known solutions and compare coordinates and ellipses within documented tolerances; simulation tests where noise of known variance is injected and recovered statistics are verified.

### B-013 - Adjustment scenario management

- Description: Runs and stores multiple adjustment scenarios of the same network: minimally constrained, constrained, and fully constrained, with side-by-side comparison of residuals and coordinate shifts. Tracks which constraints were used in each run and produces a comparison report for review sign-off. This minimally-constrained-first workflow is standard practice in Trimble Business Center and Leica Infinity.
- User problem: Reviewers require evidence that control constraints were tested before being held fixed, but offices track these runs informally.
- Target user: licensed surveyors, quality reviewers, agency checkers
- Dependencies: B-012; project record store
- Required components: scenario versioning; constraint set definition; comparison tables and shift vectors; sign-off report export
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: QC-driven firms and agencies pay for auditability of adjustment decisions.
- Testing and validation: Scenario replay determinism tests; constraint sensitivity analysis on synthetic networks where moving a constraint produces known shifts.

### B-014 - Blunder detection and data snooping

- Description: Detects gross errors using standardized residuals, data snooping (Baarda), and redundancy numbers, identifying suspect observations before adjustment acceptance. Marks observations for de-weighting or removal with an audit trail of decisions. Produces reliability measures so users know which points are actually controlled.
- User problem: A single mis-entered distance can silently corrupt an adjustment that later passes closure checks.
- Target user: licensed surveyors, quality control staff, geodetic engineers
- Dependencies: B-012
- Required components: standardized residual computation; data snooping test statistics; redundancy and reliability measures; suspect list with decision audit
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: QC-focused organizations pay because undetected blunders create liability.
- Testing and validation: Inject single and multiple blunders of varying magnitude into synthetic networks and verify detection and localization; verify no false positives on clean networks.

### B-015 - Differential and trigonometric leveling

- Description: Manages leveling runs including rise-and-fall and three-wire methods, computes loop closures, and adjusts loops and networks by least squares or distribution rules. Supports trigonometric leveling with reciprocal observations and applies curvature and refraction corrections. Handles benchmark hierarchies and reports rod readings and instrument heights with full metadata.
- User problem: Precise elevation control for construction and monitoring still relies on leveling, and offices need rigorous loop management rather than spreadsheets.
- Target user: survey technicians, geodetic surveyors, monitoring specialists
- Dependencies: least squares engine; vertical datum definitions
- Required components: leveling run data model (backsight, foresight, intermediate); loop closure and adjustment; trigonometric leveling module with curvature and refraction; benchmark registry links
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Survey and monitoring contractors pay for defensible vertical control; agencies require it for benchmark networks.
- Testing and validation: Three-wire reduction against instrument-generated example data; loop closure tests on synthetic networks with known misclosure; reciprocal trig leveling checks on simulated symmetric sights.

### B-016 - Control network design pre-analysis

- Description: Simulates a proposed control network before field work, predicting expected coordinate and height accuracies from planned observations and their weights. Suggests where additional observations strengthen weak geometry and produces a design report with predicted ellipses. Pre-analysis exists in geodetic practice but is rarely integrated with office survey software, so the hybrid value is simulation wired to the live project database.
- User problem: Crews discover weak geometry in the field only after observing the network, forcing expensive revisit trips.
- Target user: geodetic engineers, survey planners, project managers
- Dependencies: B-012; design observation model
- Required components: network simulator with observation weighting; predicted accuracy and ellipse computation; geometry weakness ranking; design report generator
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Large monitoring and corridor projects pay to avoid remobilization; smaller firms rarely buy pre-analysis alone.
- Testing and validation: Simulation versus actual adjustment comparison on completed projects (predicted versus realized covariance); analytical single-baseline cases with closed-form variances.

### B-017 - Deformation monitoring epoch comparison

- Description: Compares repeated survey epochs of monitored points after stabilization of control, producing displacement vectors, rates, and significance tests against measurement noise. Supports total station, leveling, and GNSS observation types and maintains epoch metadata. Role-equivalent to epoch analysis in Leica GeoMoS and Trimble 4D Control.
- User problem: Dam, structure, and landslide owners need defensible evidence of movement, not eyeball comparisons of coordinate lists.
- Target user: monitoring specialists, geotechnical engineers, dam safety engineers
- Dependencies: B-012; epoch-stable control; time series store
- Required components: epoch alignment and transformation; displacement computation with significance testing; alert thresholds; movement diagrams
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Dam owners, tunnel and bridge operators, and geohazard programs pay recurring fees for monitoring analysis.
- Testing and validation: Synthetic epoch series with imposed known movements and noise; verify detection significance and rate estimation; zero-movement series must produce no significant displacements.

### B-018 - Settlement monitoring time series

- Description: Stores precise leveling and GNSS height results for settlement points as calibrated time series, separating measurement scatter from trend. Fits settlement curves (logarithmic, hyperbolic) used in geotechnical practice and reports rates and predicted residual settlement with uncertainty. Flags points breaching settlement tolerances from design assumptions.
- User problem: Engineers receive settlement data as disconnected spreadsheets and cannot quickly distinguish trend from noise.
- Target user: geotechnical engineers, construction QA managers, monitoring surveyors
- Dependencies: B-015; time series store; statistics library
- Required components: settlement point registry; curve fitting library (asymptotic, hyperbolic, logarithmic); tolerance alerting; trend versus scatter reporting
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Geotechnical consultants and infrastructure owners pay during construction and post-construction settlement periods.
- Testing and validation: Fit curves to synthetic settlement series with known parameters and verify parameter recovery; alert threshold tests with boundary cases.

### B-019 - Total station raw data import

- Description: Imports raw field data from total stations and field controllers including LandXML, manufacturer job and database formats, GSI, and coordinate and observation text files. Preserves raw observations (directions, distances, faces, prism constants, atmospheric data) rather than only reduced coordinates, so re-reduction and adjustment remain possible. Maps instrument and crew metadata onto the project record.
- User problem: Offices lose the ability to re-reduce or audit surveys when only coordinates are imported from field software.
- Target user: survey office staff, field crew chiefs, QC reviewers
- Dependencies: LandXML parser; vendor format readers; observation data model
- Required components: format readers (LandXML, GSI, job and database formats, delimited text); raw observation preservation; setup and backsight reconstruction; import validation report
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Non-negotiable adoption requirement for any survey office; drives platform replacement decisions.
- Testing and validation: Round-trip tests with vendor sample files and open LandXML examples; re-reduction equivalence checks where imported raw data reproduces field-computed coordinates.

### B-020 - GNSS/RTK receiver integration

- Description: Connects to GNSS receivers over Bluetooth, serial, USB, and network using NMEA 0183, RTCM corrections, and vendor proprietary streams for position, quality indicators, and metadata. Supports rover and base roles, observation quality flags, and antenna metadata capture at the time of measurement. Vendor-agnostic connection management is modeled on Trimble Access, Leica Captivate, and Topcon MAGNET Field.
- User problem: Surveyors juggle multiple receiver brands and field apps, and position metadata gets lost between field and office.
- Target user: field surveyors, GNSS technicians, crew chiefs
- Dependencies: GNSS NMEA/RTCM drivers; Bluetooth and network transport; antenna metadata model
- Required components: connection manager (Bluetooth, USB, serial, network); NMEA and RTCM decoders; vendor raw stream adapters; position quality metadata capture
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Field crews pay for reliable multi-brand receiver support; it determines field software choice.
- Testing and validation: Hardware-in-the-loop tests with simulator-generated NMEA and RTCM streams; latency and drop-recovery tests; cross-vendor field trial checklist.

### B-021 - NTRIP and network RTK corrections

- Description: Acts as an NTRIP client to RTK network casters (VRS, FKP, single-base modes) with source table browsing, mountpoint selection, credentials management, and reconnect logic. Logs correction streams and rover messages for later QC of fix quality and latency. Realizes the connectivity that Trimble Access and MAGNET Field provide, independent of receiver brand.
- User problem: Network RTK access details (mountpoints, credentials, casters) are managed ad hoc and failures in the field waste crew time.
- Target user: field surveyors, GNSS network administrators
- Dependencies: NTRIP client stack; RTCM 3 decoders; credentials vault
- Required components: caster source table browser; mountpoint and correction mode selection (VRS, FKP, nearest base); stream logging and latency statistics; automatic reconnect
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Included in field capability bundles; RTK network subscriptions are separate commercial services this feature consumes.
- Testing and validation: Public and simulated caster interoperability tests; reconnect and failover tests under induced network interruptions; stream integrity logging verification.

### B-022 - GNSS baseline processing

- Description: Processes static and rapid-static GNSS baselines from RINEX and vendor raw observations, resolving integer ambiguities and producing baseline vectors with covariance. Supports network solutions combining baselines and feeds results into least squares adjustment. Commercial engines exist in Trimble Business Center, Leica Infinity, and MAGNET; an open-source route such as RTKLIB can anchor a first implementation.
- User problem: Offices currently need vendor lock-in to process static GNSS campaigns at survey grade.
- Target user: geodetic surveyors, control network engineers
- Dependencies: RINEX reader; GNSS observation models; B-012
- Required components: baseline processor (ambiguity resolution, ionosphere and troposphere models); network solution combiner; vector output with covariance; quality diagnostics (ratio tests, residuals)
- Provenance: existing-industry
- Complexity: very-high
- Priority: P2
- Commercial potential: Control-intensive firms and agencies pay to avoid vendor lock-in and to batch-process campaigns.
- Testing and validation: Process public RINEX datasets with independently known baselines; compare vectors against published solutions within documented tolerances; short-baseline zero-test where both antennas occupy one point.

### B-023 - PPK post-processing workflow

- Description: Post-processes rover logs against base observations (PPK) when real-time corrections were unavailable, producing adjusted trajectories or point positions with quality estimates. Handles time alignment, ephemeris selection, and forward and reverse solution combining. Common in drone and hydrographic support work where RTK corrections drop out.
- User problem: Field sessions with poor correction links must be salvaged afterward instead of discarded.
- Target user: drone mapping crews, hydrographic surveyors, GNSS technicians
- Dependencies: RINEX reader; GNSS positioning engine; time synchronization tools
- Required components: rover and base log ingestion; solution computation (forward and reverse); solution quality classification; export of corrected positions
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Drone service providers and marine survey contractors pay to rescue otherwise lost missions.
- Testing and validation: PPK against RTK on the same session with agreement assertions; known-baseline tests using public RINEX pairs.

### B-024 - GNSS session planning

- Description: Plans satellite visibility, dilution of precision windows, obstruction effects, and session duration for static and RTK work using almanac and ephemeris data. Produces session schedules and crew notes with recommended observation windows. Similar capability exists in Trimble Planning tools and online planners; integration with project schedules is the differentiator.
- User problem: Crews observe during poor satellite geometry and discover degraded results only in post-processing.
- Target user: crew chiefs, project managers, geodetic planners
- Dependencies: almanac and ephemeris data; site elevation model; scheduling service
- Required components: satellite visibility and DOP prediction; obstruction profile input (horizon mask); session schedule output; calendar integration
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Bundled planning value; strong for high-precision campaigns where remobilization is costly.
- Testing and validation: Planner predictions versus actual observed DOP logs on completed sessions; almanac correctness checks against broadcast ephemerides.

### B-025 - Antenna and prism metadata management

- Description: Maintains antenna models with true vertical heights, phase center variants, and antenna reference point definitions, plus prism constants and target types, applied automatically at import. Prevents the classic wrong-antenna or wrong-height errors that silently shift heights by centimeters to decimeters. Validates metadata against equipment inventory at import time.
- User problem: Antenna height and constant mistakes are among the most common causes of systematic survey error.
- Target user: field crews, office technicians, QC staff
- Dependencies: equipment inventory; B-019; B-020
- Required components: antenna model library (phase center variants); prism constant library; height method capture (slant, vertical); import-time validation warnings
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Everyone pays indirectly through error prevention; QC-driven firms value it explicitly.
- Testing and validation: Metadata propagation tests through import to adjustment; error-injection tests that wrong constants raise warnings; library correctness against manufacturer specifications.

### B-026 - Atmospheric and EDM corrections

- Description: Applies atmospheric corrections to distance observations from temperature, pressure, and humidity inputs, plus prism constant and EDM cycle error corrections. Applies earth curvature and refraction corrections to vertical angles and trigonometric heights per job policy. Corrections are recorded per observation so raw values remain recoverable.
- User problem: Unapplied or double-applied atmospheric corrections produce distance biases that survive closure checks.
- Target user: survey technicians, office reduction staff
- Dependencies: observation data model; job settings store
- Required components: PPM atmospheric model inputs (temperature, pressure, humidity); prism constant application; curvature and refraction correction policy; per-observation correction audit
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Accuracy-sensitive users (monitoring, control) pay for explicit correction control.
- Testing and validation: Correction formulas verified against published examples and instrument manual test cases; round-trip removal of corrections recovers raw observations.

### B-027 - Instrument calibration test records

- Description: Records collimation, circular bubble, index, and two-face test results per instrument with dates and computed corrections, and warns when observations come from instruments overdue for testing. Tracks total station, level, and GNSS antenna calibration events against manufacturer procedures. Keeps a defensible equipment quality history per project.
- User problem: Instruments drift between calibrations and offices rarely connect observation quality to instrument test history.
- Target user: survey managers, equipment custodians, QC staff
- Dependencies: equipment inventory; B-019
- Required components: calibration test data capture per instrument type; computed correction storage; overdue warnings at import; quality history report
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Firms with QA certification requirements (monitoring, industrial) pay for compliance evidence.
- Testing and validation: Two-face test computations against worked examples; overdue warning behavior tests; equipment history report completeness checks.

### B-028 - Robotic and remote instrument control

- Description: Drives robotic total stations and motorized instruments for remote stakeout and monitoring through a vendor-neutral control abstraction covering search, lock, automatic target recognition, and drive-to-point commands. Manages radio and modem links and reports connection health during automated sessions. Vendor SDKs exist; the unified abstraction across brands is the integration value.
- User problem: Automation scripts and monitoring routines are locked to one instrument brand per office.
- Target user: monitoring specialists, robotic stakeout crews, integrators
- Dependencies: vendor instrument SDKs; radio and network transport; instrument control model
- Required components: vendor-neutral command abstraction (search, lock, ATR, drive); link health monitoring; automated session scheduler; error and retry policies
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Monitoring contractors and high-throughput crews pay for automation across mixed instrument fleets.
- Testing and validation: Simulator-driven command tests; controlled hardware trials per instrument brand; long-run stability soak tests on automated monitoring sessions.

### B-029 - Field book structured digitization

- Description: Digitizes hand-recorded notes into structured angle-right, azimuth, and distance records with instrument height, target height, and description fields, reducing to coordinates against the recorded setup. Validates arithmetic (summed angles, cumulative distances) during entry and preserves the original note transcription. Supports historic field book recovery for retracement work.
- User problem: Decades of paper field books remain inaccessible to digital search and analysis until transcribed.
- Target user: survey technicians, records researchers, retracement surveyors
- Dependencies: coordinate geometry core; setup model
- Required components: note entry forms (angle right, azimuth, distances, HI/HR); entry-time arithmetic validation; reduction against recorded setups; transcription-to-source linking
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Survey offices and public agencies with legacy books pay for digitization during records research.
- Testing and validation: Transcription then reduction of sample books with independently computed coordinates; arithmetic validation trigger tests.

### B-030 - Handwritten field book OCR capture

- Description: Applies handwriting recognition to photographed field book pages, proposing structured observations (angles, distances, heights, descriptions) with per-field confidence. The surveyor confirms or corrects each proposal, and corrections improve transcription models over time. Handles common note layouts and column conventions without pretending to read arbitrary handwriting perfectly.
- User problem: Manual transcription of field books takes hours per book and errors are invisible once entered.
- Target user: records researchers, survey office staff, archives managers
- Dependencies: OCR and handwriting recognition engine; note layout templates; B-029
- Required components: page image ingestion with deskew; handwriting recognition with field-level confidence; human confirmation interface; model improvement loop from confirmed records
- Provenance: proposed
- Complexity: high
- Priority: P3
- Commercial potential: Agencies and older firms with large physical archives pay per-project for digitization; volume drives value.
- Testing and validation: Benchmark on curated labeled page sets with field-level accuracy reporting; human-in-loop acceptance rate tracking; regression sets per handwriting style.

### B-031 - Field-to-office data transfer QC

- Description: Validates field data at arrival: file integrity, duplicate point names, missing setups, clock and metadata gaps, and incomplete sessions. Produces a transfer report the office reviews before data enters project datasets, and quarantines suspect files. Prevents downstream confusion from half-downloaded jobs.
- User problem: Partial or corrupted field downloads are discovered days later when coordinates do not match expectations.
- Target user: office technicians, QC staff, crew chiefs
- Dependencies: B-019; project record store
- Required components: transfer validation rules (integrity, duplicates, gaps); quarantine area for suspect data; transfer acceptance report; session completeness checklist
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included QA value; firms with tight project turnaround benefit most.
- Testing and validation: Corruption and truncation injection tests; duplicate detection across multi-day jobs; quarantine workflow behavior tests.

### B-032 - Angle and distance units management

- Description: Manages job-level angular units (degrees-minutes-seconds, decimal degrees, gons, mils), distance units including the US survey foot versus international foot distinction, and unit conversion at every import and report boundary. Converts between quadrant bearings and azimuths without data loss. Every stored value records its original unit system to prevent silent conversion errors.
- User problem: Mixed-unit projects (metric control, imperial deeds) cause silent conversion errors that shift boundaries by fractions of a foot.
- Target user: survey offices, agency reviewers, international project teams
- Dependencies: project settings store; unit conversion library
- Required components: unit system definitions per job; US survey foot versus international foot handling; bearing format parser and formatter; unit provenance on stored values
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Baseline correctness capability; agencies with legacy unit systems require it.
- Testing and validation: Exact conversion factor tests (foot definitions); round-trip unit conversion identity checks; parsing tests for all bearing formats.

### B-033 - Grid-to-ground distance transformations

- Description: Applies scale factor, elevation factor, and combined factor transformations between grid coordinates and ground distances per job, with point-specific or project-average factors. Reports grid and ground distances side by side in stakeout and check measurements. Manages localized project calibrations that define their own combined factors.
- User problem: Confusing grid and ground distances causes stakeout errors and mismatched measured versus record distances.
- Target user: surveyors, construction surveyors, DOT project staff
- Dependencies: PROJ; project settings store; coordinate system definitions
- Required components: scale and elevation factor computation; grid and ground dual reporting; project calibration factors; per-point factor lookup
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Mandatory for state plane and similar projected systems; universally needed where projections distort distances.
- Testing and validation: Factor computations against published state plane zone examples; dual-report consistency checks; localized calibration round-trips.

### B-034 - Survey datum and epoch management

- Description: Manages survey coordinates across datums and epochs (NAD83 editions and epochs, ITRF realizations, time-dependent positions) with transformations using PROJ and NGS tools such as NADCON and HTDP where applicable. Records which datum, epoch, and realization every control point position belongs to. Prevents mixing of coordinates across realizations that differ by decimeters.
- User problem: Teams mix NAD83 epochs and ITRF-derived coordinates unknowingly, creating apparent control inconsistencies.
- Target user: geodetic surveyors, agency GIS staff, project surveyors
- Dependencies: PROJ; NGS transformation grids (NADCON, HTDP); control registry
- Required components: datum and realization metadata model; transformation pipelines with method recording; epoch dating of positions; mixed-datum detection warnings
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Agencies and multi-phase projects pay because datum mixing causes expensive rework.
- Testing and validation: Transformation comparisons against NGS published transformation examples; mixed-datum detection tests with synthetic point sets.

### B-035 - Geoid models and orthometric heights

- Description: Loads geoid models (for example NGS GEOID models and EGM2008) to convert ellipsoidal GNSS heights to orthometric elevations, storing the model and version used per point. Supports local geoid refinements where agencies publish them and reports interpolation edge effects near model boundaries. Delivers survey-grade elevation from GNSS rather than leveled-only heights.
- User problem: GNSS gives ellipsoidal heights that mean nothing for construction and drainage until a geoid model is applied correctly.
- Target user: surveyors, engineers, construction QA staff
- Dependencies: geoid model grid files; GNSS position engine; vertical datum definitions
- Required components: geoid grid interpolation engine; model version provenance per point; local model support; edge effect and coverage warnings
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Required by every GNSS-based survey workflow; drives trust in platform heights.
- Testing and validation: Interpolation against published geoid model values at test points; comparison of GNSS-derived orthometric heights against leveled benchmarks on test projects.

### B-036 - GNSS local site calibration

- Description: Computes a local similarity transformation (horizontal plus vertical) from GNSS-observed points to local control, following the site calibration practice in Trimble Access and Trimble Business Center. Reports residuals at each calibration point, flags poor geometry, and stores the calibration for reuse in the same project area. Enforces minimum point spread rules before accepting a calibration.
- User problem: GNSS work must fit local project control, and ad hoc calibrations produce inconsistent fits between crews.
- Target user: field surveyors, project surveyors, construction teams
- Dependencies: least squares engine (similarity transformation); control registry; B-020
- Required components: 3D and 2D similarity solver with vertical shift model; residual reporting per calibration point; geometry adequacy checks; calibration storage and reuse
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Construction and site survey teams pay for consistent local fits across crews and seasons.
- Testing and validation: Calibration on synthetic transforms with known parameters; residual recovery checks; geometry adequacy rule tests with deficient configurations.

### B-037 - Vertical datum conversion toolkit

- Description: Converts elevations between vertical datums and local benchmark-based systems using published transformation grids and locally derived adjustments, recording method and source per conversion. Handles agency-specific conversions (national orthometric systems, legacy local datums) with documented uncertainty. Supports batch conversion of points, observation sets, and surfaces.
- User problem: Legacy surveys reference obsolete local datums that modern design files do not understand.
- Target user: survey offices, agencies with legacy data, engineers integrating old surveys
- Dependencies: vertical datum grids; VDatum or equivalent transformation services; batch processing engine
- Required components: datum pair transformation registry; local adjustment storage; batch conversion for points, observations, and surfaces; uncertainty and method metadata
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Agencies and consultants integrating historic survey data pay for defensible conversions.
- Testing and validation: Conversions against published grid values at sample points; batch consistency checks across data types; uncertainty propagation verification.

### B-038 - Deed metes-and-bounds parsing and plotting

- Description: Parses written deed descriptions (courses, distances, curves, and references to monuments) into plot geometry with open-miss closure reported against the record. Supports curve clauses, course reversals, and references to prior deeds, and flags unparseable clauses for manual handling. Plot output annotates each course with its record bearing and distance. Dedicated deed plotting programs exist; parsing integrated with the survey project database is the hybrid step.
- User problem: Retracement starts with dense legal text that surveyors manually transcribe into geometry, wasting time and introducing errors.
- Target user: land surveyors, title researchers, attorney coordination staff
- Dependencies: B-001; deed text parser; B-032
- Required components: metes-and-bounds grammar parser; curve clause interpreter; closure miss computation against record; annotated plot output; clause exception queue
- Provenance: hybrid
- Complexity: high
- Priority: P1
- Commercial potential: Survey firms and title companies pay to accelerate records research and reduce transcription errors.
- Testing and validation: Corpus of public deed descriptions parsed with closure results compared against manual plots; grammar coverage tests on clause variants; failure-case handling audits.

### B-039 - Deed clause extraction to structured records

- Description: Uses language processing to extract easements, exceptions, reservations, mineral rights references, and encumbrance phrases from deed text into a structured, queryable register linked to parcel geometry. Distinguishes record facts from interpretation and always keeps the original clause text alongside extracted fields. Output is research assistance for the surveyor, never a legal determination.
- User problem: Critical deed limitations hide in dense legal prose and get missed under deadline pressure.
- Target user: land surveyors, title researchers, landmen, attorney support staff
- Dependencies: NLP pipeline; document store; B-038
- Required components: clause classification models; entity extraction (parcels, parties, restrictions); evidence linking to source text; structured register with query tools
- Provenance: proposed
- Complexity: high
- Priority: P3
- Commercial potential: Title companies, law firms, and energy land teams pay for due diligence speed; survey firms buy it for records research.
- Testing and validation: Annotated deed corpora with extraction precision and recall reported per clause type; human review interface tests; regression sets to catch missed encumbrance phrasing.

### B-040 - Adjoining deed gap and overlap analysis

- Description: Plots adjoining record parcels from deeds and plats, then computes gaps, overlaps, and sliver discrepancies between neighbors, ranking them by area and legal significance. Maintains the geometry as a record-fit layer distinct from surveyed boundaries. Parcel fabric tools in GIS platforms report gaps and overlaps; this extends the analysis to record-document comparison workflows.
- User problem: Abutters record parcels routinely conflict, and finding those conflicts manually consumes retracement time.
- Target user: land surveyors, county surveyors, title analysts
- Dependencies: B-038; parcel geometry model; topology engine
- Required components: multi-deed plotting workspace; gap and overlap geometry computation; significance ranking; record-fit versus surveyed layer separation
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Survey firms and county offices pay because conflict discovery is the slow part of retracement.
- Testing and validation: Synthetic neighbor sets with planted gaps and overlaps detected exhaustively; real-world regression from plotted deed sets checked against manual findings.

### B-041 - Deed-to-monument least squares fit

- Description: Adjusts record deed geometry to found monument positions by weighted least squares, with weights reflecting monument character (found original, recoverable, questionable) and record quality. Produces fitted corner positions, residuals per monument, and identifies record courses inconsistent with the physical evidence. Supports hold-one-corner and hold-bearing constraint strategies used in retracement practice.
- User problem: Surveyors reconcile deed calls to monuments by trial-and-error sketching rather than transparent computation.
- Target user: land surveyors, retracement specialists, expert witnesses
- Dependencies: least squares engine; B-038; B-045
- Required components: weighted record-to-monument adjustment; monument character weighting; constraint strategies (hold corner, hold bearing); residual and inconsistency report
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Retracement-heavy firms and agencies pay for transparent, repeatable reconciliation in disputed areas.
- Testing and validation: Synthetic deed-plus-monument cases with known true corners recovered within tolerances; sensitivity tests where monument weights change fitted results predictably; expert review panels on real retracement cases.

### B-042 - Plat scan georeferencing and digitization

- Description: Registers scanned plats and record drawings by affine or rubber-sheet transformation using control cross references or known coordinate grids, then digitizes boundaries, easements, and annotations into geometry with source image links. Reports transformation residuals per tie point and warns where scan distortion is high. Preserves original imagery alongside digitized geometry for evidence purposes.
- User problem: Record plats exist only on paper or flat scans and must be brought into modern geometry for comparison work.
- Target user: records researchers, county staff, survey technicians
- Dependencies: image registration engine; digitizing tools; document store
- Required components: affine and rubber-sheet registration; tie point residual reporting; digitizing workflow with source linking; scan distortion warnings
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: County offices and survey firms with legacy plat estates pay per digitization project.
- Testing and validation: Registration accuracy checks against known-grid test scans; residual reporting correctness; round-trip digitization audits against manual measurement.

### B-043 - Cadastral parcel fabric construction

- Description: Builds a connected parcel fabric from boundary surveys where shared lines are single features, parcels traverse closed rings, and edit propagation moves adjoining parcels coherently. Maintains survey-grade precision within the fabric (coordinates plus bearing-distance-arc record values) rather than generalized GIS geometry. Point and line edit histories support parcel retacement. Parcel fabric concepts exist in GIS platforms; survey-grade construction from field surveys is the surveying-department concern.
- User problem: Editing one boundary in disconnected parcel layers desynchronizes neighbors and corrupts areas.
- Target user: cadastral coordinators, county surveyors, GIS-survey hybrid staff
- Dependencies: topology engine; parcel geometry model; B-040
- Required components: connected fabric data model with shared lines; closed-ring parcel traversal; edit propagation rules; survey precision retention (COGO values on lines); fabric integrity checker
- Provenance: existing-industry
- Complexity: very-high
- Priority: P1
- Commercial potential: Counties, cadastre agencies, and high-volume title firms pay for coherent parcel maintenance.
- Testing and validation: Fabric integrity tests (no gaps, no overlaps, ring closure) on synthetic subdivisions; edit propagation regression suites; precision retention checks after topology operations.

### B-044 - Historic survey record overlay

- Description: Aggregates historic record sources (original government survey notes, plats, corner records, prior filed surveys) as georeferenced overlays aligned to the project area, with source citations on every layer. Supports side-by-side comparison of record positions versus found monuments during research. Access relies on agency sources and scanned archives, which the platform indexes rather than replaces.
- User problem: Records research means visiting multiple archives and websites, and nothing ties the results together spatially.
- Target user: land surveyors, records researchers, county surveyors
- Dependencies: georeferencing engine; document store; web map services
- Required components: record source index with citations; overlay alignment tools; comparison viewers (record versus found); research note capture linked to sources
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Survey firms bill research hours; faster research converts directly to margin, and agencies pay for consolidated access.
- Testing and validation: Overlay registration accuracy on sample record sets; citation completeness audits; research workflow time comparisons on pilot projects.

### B-045 - Monument recovery and tie management

- Description: Manages monument records with location, condition, accessory ties (distances and directions to reference objects), and recovery photos, following Public Land Survey System and local corner record practice. Generates corner record forms and perpetuation documentation from stored ties. Warns when new surveys reference monuments without current recovery evidence.
- User problem: Monument perpetuation is legally required yet managed in filing cabinets, so corners are lost between generations of surveyors.
- Target user: land surveyors, county surveyors, PLSS specialists
- Dependencies: control registry; document store; photograph handling
- Required components: monument record schema (condition, type, accessories); tie measurement capture and validation; corner record form generation; recovery history timeline
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: County surveyor offices and PLSS-heavy states pay because monument loss is a persistent institutional problem.
- Testing and validation: Tie geometry validation (ties must converge on the monument); form generation against agency templates; recovery timeline completeness checks.

### B-046 - USPLS aliquot part computation

- Description: Computes aliquot parts of sections (quarter-quarters, lots, tracts) under Public Land Survey System rules, including meander line interactions and lot numbering against original plat notes. Handles sections with anomalies from original surveys and protracted areas. Produces legal subdivision descriptions consistent with BLM Manual of Surveying Instructions conventions.
- User problem: PLSS subdivision is rule-dense and error-prone without specialized tooling, especially where original surveys were defective.
- Target user: PLSS surveyors, BLM and state land offices, title researchers
- Dependencies: coordinate geometry core; GLO record data; B-045
- Required components: aliquot part solver (quartering, lotting); meander line handling; anomaly and protraction support; legal description output
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Public land state agencies, BLM contractors, and rural title companies pay where sections dominate tenure.
- Testing and validation: Computed subdivision against published BLM manual examples and known sample sections; meander interaction cases; legal description text checks.

### B-047 - Right-of-way and easement computation

- Description: Computes right-of-way and easement corridors from centerlines or record lines with widths, tapers, and take areas, generating offset boundary geometry and area takeoffs. Handles variable width segments, curve widening, and splits across parent parcels with per-parcel area reports. Produces acquisition-ready geometry and descriptions for agents.
- User problem: Right-of-way agents and surveyors compute takes and easement areas by repetitive manual geometry that is hard to audit.
- Target user: right-of-way agents, acquisition surveyors, utility coordinators
- Dependencies: alignment model; B-007; B-008; B-043
- Required components: corridor generation with variable widths; take area computation per parent parcel; taper and curve widening geometry; acquisition description output
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: DOTs, utilities, and acquisition consultants pay because takeoff accuracy affects compensation payments.
- Testing and validation: Corridor geometry against analytic cases (constant width, curves); per-parcel area reconciliation; taper element verification.

### B-048 - Water and riparian boundary computation

- Description: Supports computation and documentation of water-related boundaries (ordinary high water marks, mean high water lines, thalweg positions) from surveyed evidence, with change over time from historical surveys. Provides geometry for accretion and erosion scenarios as analytical drafts, clearly marked as surveyor-judgment aids rather than legal determinations. Includes meander corner association along navigable rivers under PLSS practice.
- User problem: Water boundaries shift over time and their computation from scattered evidence is laborious and poorly documented.
- Target user: riparian surveyors, coastal consultants, state land offices
- Dependencies: survey evidence store; time series analysis; B-046
- Required components: water line evidence capture (flags, marks, profiles); boundary line fitting from evidence; accretion and erosion geometry scenarios; meander corner association; judgment-aid disclaimers in outputs
- Provenance: proposed
- Complexity: high
- Priority: P3
- Commercial potential: Riparian states, dock and utility permit applicants, and litigation support firms pay; demand concentrates in water-boundary jurisdictions.
- Testing and validation: Boundary fitting against surveyed evidence sets with expert-verified results; scenario reproducibility tests; disclaimers and audit trail presence checks.

### B-049 - Boundary evidence hierarchy decision support

- Description: Guides retracement decisions by structuring the standard evidence hierarchy (undisturbed monuments, natural monuments, record calls, seniority rules, possession) as a checklist that records which evidence governed each corner and why. Produces an evidence table per corner for review and defense, without issuing legal conclusions. Encodes jurisdiction-specific precedence notes where offices supply them.
- User problem: Boundary decisions live in surveyors heads and memos, making review, handover, and litigation defense difficult.
- Target user: land surveyors, review surveyors, expert witnesses
- Dependencies: B-044; B-041; checklist engine
- Required components: evidence hierarchy checklist per corner; evidence table generation with citations; jurisdiction precedence notes; review sign-off flow
- Provenance: proposed
- Complexity: medium
- Priority: P2
- Commercial potential: Firms in litigation-prone markets and agencies reviewing boundary work pay for documented reasoning.
- Testing and validation: Checklist completeness audits on case files; expert panel review of evidence tables for faithfulness; scenario tests ensuring no automatic legal conclusions are emitted.

### B-050 - Legal description writer

- Description: Generates metes-and-bounds legal descriptions from surveyed parcel geometry, choosing point of commencement, course order, curve clauses, and monument references, with caption and tie lines per office style. Runs a self-check that re-parses the generated description and compares closure and area against the source geometry. Styles are configurable to jurisdiction conventions.
- User problem: Writing descriptions by hand is slow and mismatches between text and drawing cause recording rejections.
- Target user: land surveyors, paralegal drafting staff, county recording desks
- Dependencies: B-038; parcel geometry model; style templates
- Required components: description generator with style templates; curve clause writer; self-check re-parse and closure comparison; recording-format output
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: Survey offices pay for drafting speed; recorders and title insurers benefit from fewer rejected documents.
- Testing and validation: Round-trip tests where generated descriptions re-parse to identical geometry and area; style compliance checks against office templates; rejection-rate monitoring in pilot offices.

### B-051 - Survey plat drawing generator

- Description: Produces the survey plat sheet from boundary geometry: boundary lines annotated with bearings, distances, and curve tables; monuments, control, and setbacks; north arrow, legend, and title block with surveyor and license data. Supports standard sheet sizes and scales and keeps drawing geometry linked to survey data so revisions propagate. Role-equivalent to plat drafting in Carlson Survey, MicroSurvey, and Civil 3D survey workflows.
- User problem: Plat drafting is repetitive manual CAD work that must stay perfectly consistent with the survey numbers.
- Target user: survey drafting technicians, licensed surveyors
- Dependencies: parcel geometry model; B-008; drawing engine
- Required components: plat template system (sizes, scales, title blocks); annotation automation (bearings, distances, curves, areas); monument and control symbol placement; survey-data-linked revision propagation
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Every boundary survey ends in a plat; drafting automation directly saves production hours.
- Testing and validation: Annotation correctness against survey geometry on sample projects; template compliance rendering checks; revision propagation regression tests.

### B-052 - Standards compliance checklist tracking

- Description: Tracks survey compliance against standards such as ALTA/NSPS Minimum Standard Detail Requirements or state minimum technical standards as a live checklist bound to project evidence (plots, research notes, measurements). Flags unmet items before delivery and archives the completed checklist with the survey record. Office-defined checklists are supported alongside built-in standards templates.
- User problem: Compliance items are checked by memory or paper forms, and omissions surface during client or insurer review.
- Target user: licensed surveyors, QA reviewers, liability-conscious firms
- Dependencies: checklist engine; evidence store; standards templates
- Required components: standards checklist templates (ALTA/NSPS table items, state standards); evidence binding per item; pre-delivery gap report; archived compliance record
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Firms serving lenders and insurers on ALTA-type surveys pay for demonstrable compliance.
- Testing and validation: Checklist-to-evidence binding integrity tests; gap report accuracy on seeded omissions; template versioning tests as standards update.

### B-053 - Elevation certificate and regulatory form support

- Description: Populates regulatory forms such as the FEMA Elevation Certificate from surveyed elevation data, building diagrams, and photographs, with field-level validation against form logic (diagram selection, reference marks, machine-readable coordinate blocks). Keeps the completed form linked to the survey evidence that supports each entry. Some office software offers form templates; binding to live survey data is the differentiator.
- User problem: Flood elevation certificates require precise form-filling that is error-prone when transcribed from survey notes.
- Target user: surveyors performing flood certifications, floodplain managers, insurance reviewers
- Dependencies: B-035; form template engine; photograph store
- Required components: FEMA Elevation Certificate form model with field validation; building diagram decision helper; photograph attachment per form requirements; evidence linkage per field
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Flood certificate work is recurring revenue in floodplain-heavy areas; accuracy protects the surveyor certification liability.
- Testing and validation: Field validation logic tests against official form rules; sample completed forms reviewed against FEMA instructions; evidence linkage completeness audits.

### B-054 - 3D cadastre and strata title volumes

- Description: Models volumetric parcels (condominium units, strata lots, subsurface and airspace lots) as 3D solids with legal relationships to the parent parcel, aligned to ISO 19152 LADM concepts. Computes unit areas and volumes, validates that units tile their parent without gaps or overlaps, and generates plan-ready sections for registration. National 3D cadastre implementations exist; integrated authoring tools for surveyors remain rare, making this a forward-looking capability.
- User problem: Multi-story and subsurface ownership is registered with 2D plans that cannot express volumetric boundaries properly.
- Target user: cadastral surveyors, condominium surveyors, land registry staff
- Dependencies: 3D solid modeling kernel; ISO 19152 LADM schema; B-043
- Required components: 3D parcel solid construction and validation; tiling checks (no gaps, no overlaps between units); LADM-aligned export; section and axonometric plan generation for registration
- Provenance: proposed
- Complexity: very-high
- Priority: P3
- Commercial potential: Land registries in dense urban markets and firms doing condominium and subsurface work pay as 3D cadastre mandates spread.
- Testing and validation: Tiling validation on synthetic unit stacks; LADM export conformance checks; registration pilot feedback from one cooperating registry.

### B-055 - Stakeout guidance and steering

- Description: Guides field crews to staked positions on points, lines, curves, and surfaces with distance and direction steering, cut and fill to design elevation, and reference offsets. Supports total station, GNSS rover, and robotic modes with audible and graphic feedback. Export packages stakeout lists with tolerances and required precision per point class.
- User problem: Stakeout errors from ambiguous guidance create rework and construction delays.
- Target user: field surveyors, construction stakeout crews, machine guidance preparers
- Dependencies: B-020; B-028; design geometry store
- Required components: steering interface (distance, direction, cut-fill); point, line, curve, and surface stakeout modes; tolerance and precision class per stakeout item; stakeout list packaging and transfer
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Construction survey teams pay for reliable guidance; it is a primary field software purchase driver.
- Testing and validation: Simulated steering loops converge to targets within tolerances; cut-fill verification against known design surfaces; hardware trials per instrument class.

### B-056 - As-staked verification records

- Description: Records what was actually staked (position, elevation, mark type, photo) and automatically verifies as-staked positions against intended positions with tolerance flags. Produces a staking report for contractors and inspectors showing deviations and corrective actions. Links stakes to design items so construction claims can reference specific verification records.
- User problem: Disputes over whether a stake matched design are common because verification records are informal.
- Target user: construction surveyors, contractor QA, inspectors
- Dependencies: B-055; design geometry store; photograph store
- Required components: as-staked capture (position, elevation, mark, photo); deviation computation against design; tolerance flags and corrective action notes; staking report generation
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Contractors and owners pay for defensible staking records in claims-sensitive projects.
- Testing and validation: Deviation computation against seeded as-staked offsets; report completeness checks; claim-reconstruction drill using archived records.

### B-057 - Slope staking and line-and-grade stakes

- Description: Computes slope stake positions where designed cut or fill slopes intersect existing ground, iterating along the section until daylight is found, and produces stake marks with cut or fill depth and distance offset. Supports line-and-grade stakes for utilities and pipelines with grade and offset annotations. Slope staking routines exist in field survey products such as Carlson SurvCE.
- User problem: Earthwork contractors depend on accurate slope stakes, and manual daylight-finding on uneven ground is slow and error-prone.
- Target user: highway and site construction surveyors, pipeline crews
- Dependencies: design surface model; cross-section sampling; B-055
- Required components: daylight finder (design slope versus existing ground iteration); slope stake annotation (offset, cut or fill); line-and-grade stake generation for utilities; section-based stake reports
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Heavy civil contractors and DOT projects pay; wrong slope stakes directly cost earthwork money.
- Testing and validation: Daylight iteration on synthetic terrain and design pairs with analytic solutions; field protocol tests against known corridor sections.

### B-058 - Survey quality assurance framework

- Description: Applies job-defined tolerance rules to every survey product (closure ratios, residual limits, stakeout tolerances, monument reference requirements) and gates deliverables until checks pass or exceptions are signed off. Maintains QA records per project suitable for professional review and audit. Distinct from per-computation checks because it is a cross-cutting policy layer over all survey workflows.
- User problem: Quality standards exist on paper but enforcement depends on individual discipline, so defects slip to delivery.
- Target user: survey managers, QA reviewers, agencies accepting deliverables
- Dependencies: checklist engine; B-012; delivery pipeline
- Required components: tolerance rule library per survey type; deliverable gating workflow; exception sign-off with reasons; QA record archive per project
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: Firms with liability exposure and agencies with acceptance criteria pay for enforced QA rather than policy PDFs.
- Testing and validation: Rule engine tests with seeded violations caught or passed correctly; gating workflow behavior tests; audit record completeness reviews.

### B-059 - Coordinate history and provenance audit

- Description: Logs every coordinate change (who, when, from which observation or adjustment run, and why) as an immutable history per point, with side-by-side comparison of any two versions. Supports reconstructing any historical state of the survey dataset and answering how a coordinate changed between deliverable versions. Most survey software stores only current values; full provenance is the proposed advancement.
- User problem: When a coordinate differs between deliverable versions, nobody can reconstruct what changed or whether the change was justified.
- Target user: QC reviewers, project managers, expert witnesses, agency checkers
- Dependencies: project record store; B-012; audit event log
- Required components: immutable coordinate event log; change attribution (user, source, run, reason); version comparison views; historical state reconstruction
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Litigation-exposed firms, agencies, and audit-driven infrastructure owners pay for reconstructable history.
- Testing and validation: Event log immutability and ordering tests; reconstruction equivalence where replay to any version reproduces stored state; attribution completeness audits on seeded edits.

### B-060 - Survey records registry and raw data archive

- Description: Maintains the project registry of surveys (job identifiers, surveyor of record, dates, instrument serials, deliverables) and archives raw observations and job files as immutable records with checksums. Supports retention policies and export of complete project evidence bundles for legal or agency requests. Registry entries link to control, monuments, and deliverables for whole-of-project retrieval.
- User problem: Years later, offices cannot assemble the complete evidence for a survey because files are scattered and unchecksummed.
- Target user: survey office managers, records custodians, agencies and registrars
- Dependencies: document store; checksum and integrity services; retention policy engine
- Required components: project registry schema (surveyor of record, instruments, deliverables); immutable raw archive with checksums; retention and legal hold policies; evidence bundle export
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Firms and agencies pay because professional retention obligations and disputes demand complete records.
- Testing and validation: Checksum verification across archived bundles; retention policy behavior tests; evidence bundle completeness drills against registry entries.

