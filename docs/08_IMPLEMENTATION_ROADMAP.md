# Deliverable 8: GEO-OS Implementation Roadmap

Date: 2026-12-09 (Asia/Karachi). Status: research phase, strict approval gate. No feature work is approved to start; this document sequences the approved catalogue into gated phases. Every duration and cost figure below is an ESTIMATE with its team-size and scale assumptions stated next to it. No figure in this document is a commitment.

Inputs: Deliverable 1 (Earth Commons audit, docs/01_EARTH_COMMONS_AUDIT.md), Deliverable 2 (feature master catalogue, 1,290 features across departments A-Z, data/counts.json, per-department reports in docs/features/). Feature IDs follow the catalogue convention: department letter plus zero-padded number (for example A-001 to A-080 for the 80 features of department A).

---

## 1. How to read this roadmap

### 1.1 The honest headline

A catalogue of 1,290 production-grade features is a multi-year engineering program, not a 21-day project. Mature professional GIS platforms were not built in weeks by one person; they represent years of sustained team effort. GEO-OS is no exception. Using the estimating model in Section 1.3, the full catalogue represents roughly 6,900 to 13,300 engineer-days of production-grade work (including tests, documentation, and review). At the team sizes defined below, that converts to calendar spans measured in years, not weeks. Anyone who tells the owner this fits in a quarter is inflating the estimate.

The 21-day deliverable (Section 12) is a thin but real slice of Phase 1-2 for a solo founder. It is the honest first step of the program, not the program.

### 1.2 Team-size assumptions (all estimates depend on these)

| Profile | Composition | Assumed effective program throughput (ESTIMATE) |
|---|---|---|
| Solo founder | 1 generalist, full-time on the program, also handling ops and support | 15 productive program-days per month (180 per year) after meetings, admin, and context switching |
| Four-person team | 1 senior geospatial/generalist lead, 1 backend engineer, 1 frontend engineer, 1 QA/data engineer | 60 productive program-days per month (15 per person) |
| Twelve-person team | The four-person core plus a CRS/processing specialist, a data engineer, a security engineer, a DevOps engineer, 2 domain engineers, and a designer | 180 productive program-days per month nominal; less on cross-cutting core work where parallelism is limited by coordination |

Calendar conversion used throughout: months = engineer-days divided by (team size x 15). Twelve-person estimates on cross-cutting phases carry a coordination penalty and are quoted conservatively; one engineer cannot parallelize a core abstraction by adding people to it.

### 1.3 Estimating conventions

- Unit: engineer-day = one productive day of design, implementation, tests, docs, and review for one engineer.
- Per-feature mapping (production grade, labeled ESTIMATE): low complexity = 1-2 days, medium = 3-6 days, high = 8-15 days, very-high = 20-40 days.
- Catalogue complexity distribution (Deliverable 2): 146 low, 683 medium, 380 high, 81 very-high. Applied to the mapping, the full 1,290-feature catalogue totals roughly 6,900 to 13,300 engineer-days (ESTIMATE).
- Phase estimates below cover priority-ordered slices of departments (P0 and P1 first per Deliverable 2). The full catalogue includes P2/P3 items scheduled only through the annual priority review (Section 13).
- Infrastructure costs are USD per month, list-price ESTIMATEs for a pilot-scale deployment (one region, dev plus staging plus a small pilot tenant), excluding salaries, support contracts, and negotiated discounts. They scale with usage and are not commitments.
- No benchmarks are claimed. Performance targets are stated as verifiable acceptance criteria against named reference datasets, not as invented speed numbers.
- Every phase ends in a gate review (Section 13). A phase that fails its gate does not open the next one.
- Estimate sensitivity: each mapping step above compounds. If the per-feature day mapping is halved, the full-catalogue total halves; if real project overhead adds 20 percent, it grows accordingly. The ranges are therefore order-of-magnitude planning tools, and every phase gate compares actuals against them so the model itself gets corrected with real data instead of being defended.

### 1.4 What is deliberately not in any phase

Earth Commons consumer surfaces stay out of GEO-OS scope per Deliverable 1: geo news, Earth Watch consumer feeds, the community network, the academy consumer experience, gallery, donor and pricing pages. GEO-OS reuses engines, not surfaces.

### 1.5 Gate review procedure (applies to every phase)

1. The phase owner presents: acceptance criteria status (each criterion pass or fail with evidence), test suite health, actual infrastructure spend versus the phase ESTIMATE, and a written lessons entry.
2. A criterion that cannot be demonstrated is a fail; "mostly done" is not a state the gate recognizes.
3. Gate outcomes: pass (next phase may open), conditional pass (next phase opens but the fix list is gate-blocking for the phase after), or fail (scope cut, rework, or stop).
4. Gate outcomes may re-slice later phases; they may never waive acceptance criteria.
5. Every gate produces a one-page record appended to this document series, so the roadmap's ESTIMATEs get corrected by actuals over time.

### 1.6 Phase overview at a glance

| Phase | Theme | Headline departments | ESTIMATE engineer-days | Driving consumers |
|---|---|---|---|---|
| 0 | Earth Commons audit (completed) | - | done, counted not estimated | all later phases |
| 1 | Shared geospatial core | Q slice | 300-500 | Q-001 to Q-020 |
| 2 | GEO-OS foundation | A slice | 250-400 | A P0 band |
| 3 | Professional GIS and surveying | A, B, D core | 450-750 | A/B/D fixtures |
| 4 | Topography, remote sensing, terrain | C, E, F core | 600-1,000 | C/E/F fixtures |
| 5 | 3D, digital twins, advanced processing | G, H/I advanced, Q pipeline | 620-1,050 | G/H/I fixtures |
| 6 | Industry modules | K, L, M, N, V, W, X, Y, Z | 1,400-2,400 | per-module P0 |
| 7 | AI and intelligent automation | P | 350-600 | P-001 to P-060 |
| 8 | Enterprise, collaboration, marketplace | S, T, U (plus J, O, Q tail) | 550-950 | S/T/U fixtures |
| 9 | Advanced research and future | R + standards | 300-550 | R-001 to R-045 |

Sums and per-profile calendar totals are in Section 13. Ranges are ESTIMATEs, not commitments.

### 1.7 Worked example of the estimating model (so the arithmetic is checkable)

Take a hypothetical department slice of 20 medium features and 5 high features:

- Medium band: 20 x 3-6 days = 60-120 engineer-days.
- High band: 5 x 8-15 days = 40-75 engineer-days.
- Slice total: 100-195 engineer-days (ESTIMATE).
- Four-person team calendar: 100/60 to 195/60 = roughly 1.7-3.3 months.
- Solo founder calendar: 100/15 to 195/15 = roughly 6.7-13 months, which is why solo slices must be thinner than this example.

Every phase figure below comes from the same arithmetic applied to its slice, rounded and padded for coordination; no figure was picked to sound good.

---

## 2. Phase 0 - Existing Earth Commons audit (completed)

- Goal: establish exactly what already exists, what is reusable, and what is honest gap before any new work is proposed.
- Activities: direct code inspection of the Earth Commons repository, verified capability inventory, gap list, and mapping of reusable foundations to GEO-OS departments. Status: completed; published as docs/01_EARTH_COMMONS_AUDIT.md.
- Outputs: verified capability table (map workspace, live feeds, archive imagery with pixel probe, place intelligence, AI chat, collaboration, sharing, alerts, PWA shell, infrastructure), honest gap list (7 items), reuse map for 14 foundations, and the EC-only surface boundary.
- Acceptance criteria (met): every claimed capability cites evidence in code; numbers counted, not estimated; gaps stated in the negative.
- Cost: developer time only; no infrastructure.
- This phase is the proof of method for all later gates: count, verify, and state gaps plainly.

---

## 3. Phase 1 - Shared geospatial core

- Features included: cross-cutting core, not catalogue features themselves. Extracts and hardens: the map canvas (from EC atlas components), the CRS service, the caching and error-surfacing layer, the ingestion pipeline, and the shared data models. Touches catalogue surface Q-001 to Q-020 (Q, Geospatial Data Infrastructure, storage and cataloguing fundamentals) as its first consumers. Slice selection per Deliverable 2 priority ordering.
- Dependencies: Phase 0 outputs (reuse map). No new dependencies.
- Required engineering skills: TypeScript, MapLibre/GL rendering, geodesy and PROJ-based coordinate handling, PostGIS, API design, test engineering.
- Complexity rating: high overall (few individual features are very-high, but the cross-cutting coordination cost is real).
- Estimated development time (ESTIMATE; assumptions per Section 1.2): 300-500 engineer-days of extraction and hardening.
  - Solo founder: 20-34 months. Note: a solo founder should not attempt full Phase 1; the solo path is the 21-day slice (Section 12) plus incremental extension. The figure is given for completeness.
  - Four-person team: 5-9 months.
  - Twelve-person team: 2-3 months nominal; realistically 3-4 because core abstraction work is coordination-bound.
- Estimated infrastructure cost (ESTIMATE): 35-200 USD/month. Assumptions: managed PostgreSQL with PostGIS (20-70), object storage for datasets (5-25), CI runners (0-50), tile and CDN egress at pilot scale (10-50).
- Acceptance criteria (all browser-verified in Chromium unless stated):
  - AC1: a dataset ingested through the UI (GeoJSON and zipped Shapefile and CSV with coordinates) appears as a layer on the canvas within 5 seconds for reference datasets under 50 MB; failures surface verbatim error text, never silent blanks.
  - AC2: reprojection on the fly between WebMercator, WGS84, and at least one national projected grid produces visually aligned overlays; round-trip coordinate conversion agrees with known-answer fixtures to sub-centimeter precision at test points.
  - AC3: cached layers return honest last-known-good or a visible error state when a source is unreachable; no fake data is ever rendered.
  - AC4: data models (workspace, project, dataset, layer) persist across restart and survive a schema migration drill.
- Testing requirements: unit tests for CRS math against PROJ known-answer fixtures; property tests for coordinate round-trips; contract tests for ingestion formats; a browser golden-path script for AC1-AC3; cache behavior tests including forced failure injection.
- Risks and mitigations: extraction drags EC product code along (mitigate with a strict public-interface boundary and no EC UI surfaces); CRS corner-case defects (mitigate with property tests and a constrained initial EPSG set); over-engineering the core before consumers exist (mitigate by shipping Q-001 to Q-020 as the driving consumer in the same phase).
- Explicitly deferred: full CRS coverage, STAC cataloguing, tiled big-raster processing (Phase 4-5), plugin interfaces (Phase 8). Deferral is recorded here so the core does not absorb them silently.

---

## 4. Phase 2 - GEO-OS foundation

- Features included: distinct GEO-OS product identity (no EC branding or consumer surfaces); workspace and project model; dataset catalogue with metadata and provenance; the first department A slice, roughly 20 features from A-001 to A-080 (P0 band, including A-001 project file containers as the anchor); security baseline. Slice selection per Deliverable 2 priority ordering.
- Dependencies: Phase 1 (canvas, CRS, ingestion, models).
- Required engineering skills: product design, authentication and authorization (ABAC basics), zod-style validation discipline, PostGIS schema design, audit logging.
- Complexity rating: moderate to high.
- Estimated development time (ESTIMATE): 250-400 engineer-days.
  - Solo founder: 17-27 months (not recommended as a solo block; see Section 12 for the solo slice).
  - Four-person team: 4-7 months.
  - Twelve-person team: 1.5-2.5 months.
- Estimated infrastructure cost (ESTIMATE): 70-300 USD/month. Assumptions: Phase 1 stack plus staging environment parity (25-100) and audit log storage (5-40), secrets management (10-60), baseline monitoring (30-100).
- Acceptance criteria:
  - AC1: a new user can sign up, create a workspace, create a project, ingest a dataset, and reopen the identical project state after logout and login (browser-verified golden path G1).
  - AC2: every project records provenance for each referenced source; deleting a source surfaces a dependency warning listing affected projects.
  - AC3: the security baseline passes a written checklist: validation on every new API route, rate limiting on ingestion, no caching of authenticated API responses, audit rows written for every destructive action, and an attempted unauthorized cross-workspace read fails with 403 in a test.
  - AC4: the product presents GEO-OS identity and no EC consumer surfaces (verified by a route and asset inventory check).
- Testing requirements: golden-path browser script for G1; authorization matrix tests (role x action); audit-log completeness test; ingestion fuzz smoke for malformed inputs; schema migration drill.
- Risks and mitigations: identity drift back toward EC (mitigate with the route and asset inventory check in CI); authorization holes (mitigate with the matrix test and deny-by-default); project schema churn (mitigate with versioned schema and a migration drill in every gate).
- Explicitly deferred: multi-tenancy and SSO (Phase 8), collaboration service hardening (Phase 8), billing and payment processing (Phase 8, decision-gated).

---

## 5. Phase 3 - Professional GIS and surveying

- Features included: department A completion (A-001 to A-080, the remaining roughly 60 features), department B (Land Surveying, B-001 to B-060), and department D core (Cartography, D-001 to D-035). Approximately 175 features, dominated by low and medium complexity items. Slice selection per Deliverable 2 priority ordering.
- Dependencies: Phase 2 (project model, catalogue, security baseline).
- Required engineering skills: computational geometry, geodesy (survey-grade distance, area, and adjustment basics), coordinate systems at depth, symbology and layout engines, print pipelines, performance profiling.
- Complexity rating: high in aggregate; B contains the first survey-grade correctness obligations.
- Estimated development time (ESTIMATE): 450-750 engineer-days.
  - Solo founder: 30-50 months (shown for completeness; solo delivery at this scope is a multi-year commitment and should be re-scoped to P0 only).
  - Four-person team: 8-13 months.
  - Twelve-person team: 2.5-4.5 months.
- Estimated infrastructure cost (ESTIMATE): 100-400 USD/month. Assumptions: Phase 2 stack plus compute for geometry-heavy jobs and adjustments (50-250), print/export workers (20-100), additional storage for project artifacts (30-50).
- Acceptance criteria:
  - AC1: every A and B feature that ships has a named reference dataset and a browser-verified golden path (layer styling, selection, attribute editing, measurement) run in CI.
  - AC2: geodesic measurements agree with known-answer fixtures (declared control values, for example a documented baseline) within stated tolerances; planar and geodesic modes are visually distinguishable in the UI and labeled with their method.
  - AC3: a survey workflow (import control points, compute and apply an adjustment, export results) completes end to end with a verifiable residual report; residuals match fixture expectations.
  - AC4: a styled map with a legend and scale bar exports to PDF and matches the on-canvas layout in a visual regression check.
  - AC5: catalogue browsing and search across datasets returns correct results for fixture queries.
- Testing requirements: geometry property tests (area and length invariants under translation), known-answer geodesy fixtures, golden-path scripts per shipped feature group, visual regression for cartographic output, performance smoke against the reference datasets with stated budgets.
- Risks and mitigations: survey-grade correctness defects damaging professional credibility (mitigate with known-answer fixtures, external review of geodesy code, and a constrained scope until reviewed); scope explosion in A (80 features) (mitigate with P0-first slicing and the feature freeze rule); cartographic output divergence across browsers (mitigate with visual regression runs in two browser engines).
- Explicitly deferred: D-036 to D-060 advanced cartography (next priority review), certification-grade survey claims (requires external validation not scheduled in this phase).

---

## 6. Phase 4 - Topography, remote sensing, terrain

- Features included: department C (Topographic Surveying, C-001 to C-055), department E (Remote Sensing, E-001 to E-070), and department F core (Drone Mapping and Photogrammetry, F-001 to F-035). Approximately 160 features with a rising share of high-complexity items. Slice selection per Deliverable 2 priority ordering.
- Dependencies: Phase 3 (canvas maturity, measurement core); Phase 1 ingestion extended to raster formats (GeoTIFF and COG first).
- Required engineering skills: raster processing and tiling (COG, overviews), band math and indices, DEM processing (hillshade, slope, contouring), photogrammetry fundamentals, batch job orchestration, storage engineering.
- Complexity rating: high; first appearance of very-high items (dense matching and adjustment-adjacent work).
- Estimated development time (ESTIMATE): 600-1,000 engineer-days.
  - Solo founder: 40-67 months (shown for completeness; not a solo-scope phase).
  - Four-person team: 10-17 months.
  - Twelve-person team: 3.5-6 months.
- Estimated infrastructure cost (ESTIMATE): 300-1,500 USD/month. Assumptions: Phase 3 stack plus raster object storage growth (50-300), batch compute for processing jobs (200-900), egress for imagery tiles (50-300). Highly usage-dependent; capped per phase gate.
- Acceptance criteria:
  - AC1: a reference DEM produces hillshade, slope, aspect, and contours that visually and numerically match fixture expectations at declared control points.
  - AC2: a multiscene time machine view loads a declared GIBS scene list; the pixel probe returns band values that match an independent decode of the same tile (fixture-tested).
  - AC3: an NDVI-style index computed on an ingested multispectral fixture raster matches a reference computation within stated tolerance, and the result is labeled with its formula and inputs (provenance rule).
  - AC4: a drone image set flows through ingest, orientation, and product generation for the F core slice; outputs carry the processing parameters used (auditability).
  - AC5: raster ingestion honors size caps and fails honestly with verbatim errors on unsupported formats.
- Testing requirements: raster golden files with checksums, numerical tolerance tests at declared control points, batch job retry and failure tests, large-fixture performance smoke with stated budgets, golden-path browser scripts for the terrain viewer and time machine.
- Risks and mitigations: unbounded compute costs from processing jobs (mitigate with per-job cost caps and queue limits reviewed at the gate); raster storage growth (mitigate with lifecycle rules and format discipline, COG-first); photogrammetry quality claims (mitigate by shipping F core only, deferring F-036 to F-055 advanced matching until validated against reference surveys).
- Explicitly deferred: C and E P2 tails, drone-survey certification workflows, SAR and hyperspectral processing (no fixtures exist yet; scheduling them without fixtures would be dishonest).

---

## 7. Phase 5 - 3D, digital twins, advanced processing

- Features included: department G (3D Geospatial Computing, G-001 to G-060), advanced slices of H (Geology, H-001 to H-025) and I (Hydrology, I-001 to I-025), and the big-raster pipeline that underpins Q processing features (Q-001 to Q-020 completion). Roughly 130 catalogue features plus the pipeline itself.
- Dependencies: Phase 4 (raster and terrain stack); Phase 1 canvas extended with 3D rendering capability.
- Required engineering skills: 3D tiles and WebGL rendering, mesh and point cloud handling, hydrological modeling basics, subsurface data modeling, distributed batch processing, performance engineering.
- Complexity rating: very high (the densest phase technically).
- Estimated development time (ESTIMATE): 620-1,050 engineer-days.
  - Solo founder: 41-70 months (shown for completeness; not a solo-scope phase).
  - Four-person team: 10-18 months.
  - Twelve-person team: 3.5-6 months.
- Estimated infrastructure cost (ESTIMATE): 500-2,500 USD/month. Assumptions: Phase 4 stack plus GPU-enabled workers for 3D and processing (200-1,200), larger object storage and lifecycle tiering (100-500), egress growth (100-300). Usage-dependent; capped per gate.
- Acceptance criteria:
  - AC1: a 3D tiles scene with terrain and at least one draped layer renders and navigates smoothly against the stated reference scene; frame drops below the stated budget are logged, not hidden.
  - AC2: a watershed delineation run on the reference DEM produces a drainage network that matches fixture expectations at declared outlets.
  - AC3: a subsurface cross-section view renders from a fixture borehole set with correct ordering and depth labeling.
  - AC4: the big-raster pipeline processes a stated large reference raster end to end (tile, overview, publish) within the stated time budget on the stated worker class, resumable after a forced interruption.
  - AC5: every 3D or processing output records its input versions and parameters (provenance rule continues).
- Testing requirements: pipeline chaos tests (kill and resume), numerical fixtures for hydrology and terrain derivatives, 3D rendering smoke in two engines, load tests on the tile service, golden-path scripts for 3D navigation and cross-sections.
- Risks and mitigations: GPU cost escalation (mitigate with worker-class caps and gate review of actual spend); 3D performance variance across hardware (mitigate by publishing minimum-spec hardware and enforcing budgets on it, not on dev machines); hydrology correctness (mitigate with published fixtures and external review before claiming professional use).
- Explicitly deferred: H-026 to H-045 and I-026 to I-050 completion, digital-twin simulation claims, point-cloud survey certification (each waits for validated Phase 5 outputs).

---

## 8. Phase 6 - Industry modules

- Features included: departments K (Agriculture and Forestry, K-001 to K-050), L (Civil Engineering and Infrastructure, L-001 to L-055), M (Urban and Regional Planning, M-001 to M-045), N (Oceanography and Coastal Geography, N-001 to N-040), V (Disaster Management, V-001 to V-035), W (Geospatial Intelligence and Public Safety, W-001 to W-035), X (Land Administration, X-001 to X-030), Y (Transportation and Logistics, Y-001 to Y-030), Z (Energy and Utilities, Z-001 to Z-035). Total 355 features, the largest phase by feature count.
- Rollout order within the phase and reasoning (ESTIMATE ordering, revisited at the gate):
  1. L (Civil) first: reuses A-D core and B surveying directly; civil consultancies are natural early professional adopters.
  2. M (Planning) second: reuses L outputs (parcels, infrastructure) at low marginal cost.
  3. K (Agriculture and Forestry) third: rides Phase 4 remote sensing products (indices, orthomosaics).
  4. X (Land Administration) fourth: needs survey-grade B plus cadastral rigor; a regulated domain entered only after the core is proven.
  5. Y (Transportation) fifth: network analysis builds on A and Q data infrastructure work.
  6. Z (Energy and Utilities) sixth: connectivity-aware network modeling builds on L and X structures.
  7. N (Ocean and Coastal) seventh: depends on the Phase 5 big-raster pipeline and specialized sources; smaller addressable market, so later.
  8. V (Disaster Management) eighth and W (Public Safety) ninth: safety-critical domains with 24/7 reliability expectations, audit obligations, and legal review; scheduled last so operational maturity from earlier gates is in place.
- Dependencies: Phases 3-5 (core GIS, remote sensing, terrain/3D); Phase 2 security baseline.
- Required engineering skills: domain analysis per module (cadastral, network modeling, hydrographic basics), regulated-data handling, reporting pipelines, integration engineering.
- Complexity rating: high by volume; individual items mostly medium, but domain correctness obligations are strict.
- Estimated development time (ESTIMATE): 1,400-2,400 engineer-days for the full phase; the rollout order above allows partial gate reviews per module.
  - Solo founder: 93-160 months (shown for completeness; clearly not a solo-scope phase, and the honest conclusion is that a solo founder selects at most one or two modules per year).
  - Four-person team: 23-40 months.
  - Twelve-person team: 8-14 months (parallelizable across modules once domain leads exist).
- Estimated infrastructure cost (ESTIMATE): 800-3,000 USD/month aggregate at pilot scale. Assumptions: Phase 5 stack plus per-module integration storage and workers (100-400 each at pilot scale) and module-specific data feeds where keyless sources exist. Capped per module gate.
- Acceptance criteria:
  - AC1: each shipped module has at least three browser-verified golden paths covering its P0 features, run in CI against named fixtures (for example: parcel query and report for X; feeder connectivity trace for Z; drainage and flood overlay for N coastal slice).
  - AC2: module outputs carry provenance and method labels; regulated modules (X, V, W) pass a documented legal and audit checklist before gate.
  - AC3: cross-module workflows work where declared (for example an L project referencing B survey adjustments) without data duplication.
  - AC4: no module ships with silent data degradation; source failures surface verbatim.
- Testing requirements: per-module fixture suites, golden-path scripts, cross-module integration tests, reliability drills for V and W (forced failure, recovery, notification), legal checklist review.
- Risks and mitigations: nine modules dilute focus (mitigate with strict per-module gates and the rollout order; a module that misses its gate waits, nothing else slips); domain correctness errors in regulated fields (mitigate with domain expert review per module and explicit non-certification language in docs); integration sprawl (mitigate with a shared module contract tested in CI).
- Explicitly deferred: J-001 to J-050 completion and O-001 to O-045 field operations (Phase 8 and the coverage map in Section 11.1); P2 items inside all nine departments enter the annual priority review rather than this phase.

---

## 9. Phase 7 - AI and intelligent automation

- Features included: department P (Geospatial AI, P-001 to P-060), built on the EC AI chat foundation and the caching and provenance layers, with explicit safety gates.
- Dependencies: Phases 3-5 outputs as grounded context; Phase 2 audit and auth.
- Required engineering skills: LLM application engineering, evaluation suite design, prompt and context management, safety engineering, provenance labeling.
- Complexity rating: high, with unusual risk concentration.
- Estimated development time (ESTIMATE): 350-600 engineer-days.
  - Solo founder: 23-40 months (shown for completeness).
  - Four-person team: 6-10 months.
  - Twelve-person team: 2-3.5 months.
- Estimated infrastructure cost (ESTIMATE): 500-3,000 USD/month, usage-dependent. Assumptions: model API spend at pilot usage (300-2,000), evaluation and logging infrastructure (100-500), vector/search store (100-500). Hard monthly cap enforced.
- Acceptance criteria (safety gates are acceptance criteria, not aspirations):
  - AC1: every AI-derived output is labeled with model, inputs, and confidence basis; an output without provenance cannot be saved into a project.
  - AC2: no AI feature can write, delete, or publish without explicit human confirmation recorded in the audit log (enforced by test).
  - AC3: a declared evaluation suite (fixture questions with known-correct answers) is run per release; score regressions block the gate.
  - AC4: AI features degrade honestly: when the model or context is unavailable, the UI states so; no fabricated data is rendered.
  - AC5: injected instructions in ingested data cannot trigger AI actions outside declared read-only capabilities (prompt-injection test set).
- Testing requirements: evaluation suite in CI, prompt-injection test set, red-team review before gate, audit-log completeness tests, cost and latency smoke with stated budgets.
- Risks and mitigations: hallucinated geospatial claims eroding professional trust (mitigate with provenance labels, evaluation gates, and read-only defaults); runaway API cost (mitigate with hard caps and per-user limits); safety gate erosion under feature pressure (mitigate by making AC1-AC5 gate-blocking and change-controlled).
- Explicitly deferred: autonomous agentic workflows that modify projects, model training on user data, and any AI claim without a passing evaluation suite (all rejected at this gate, revisit only with owner approval).

---

## 10. Phase 8 - Enterprise, collaboration, marketplace

- Features included: departments S (Enterprise Management, S-001 to S-045), T (Reporting and Automation, T-001 to T-045), and U (Platform and Extensibility, U-001 to U-050, including the plugin SDK and marketplace foundation). 140 features. Reuses the EC collaboration core (projects, members, invites, annotations) and share snapshot system per Deliverable 1, hardened with tenant isolation and approval gates.
- Dependencies: Phases 2-7 (everything an enterprise deploys and a plugin extends).
- Required engineering skills: multi-tenancy and ABAC at depth, SSO (SAML/OIDC), SDK and API versioning, sandboxing, marketplace review operations, billing-adjacent engineering (interest capture only until a processor decision is approved).
- Complexity rating: high; security obligations peak here.
- Estimated development time (ESTIMATE): 550-950 engineer-days.
  - Solo founder: 37-64 months (shown for completeness; not a solo-scope phase).
  - Four-person team: 9-16 months.
  - Twelve-person team: 3-5.5 months.
- Estimated infrastructure cost (ESTIMATE): 1,000-4,000 USD/month. Assumptions: multi-environment parity (200-600), tenant data isolation storage growth (200-800), marketplace content storage and scanning (100-400), observability stack (200-600), SSO test infrastructure (0-100).
- Acceptance criteria:
  - AC1: an attempted cross-tenant read or write fails with 403 in the automated authorization matrix; tenant data is never co-mingled in storage layout.
  - AC2: SSO login via at least one OIDC provider completes end to end in a browser-verified golden path; fallback local auth remains functional.
  - AC3: a scheduled report generates from a saved template with correct fixture data and honest failure states on source errors.
  - AC4: the SDK ships with versioned APIs and a documented stability contract; a sample plugin builds against it and passes review in the marketplace pipeline; plugins run without arbitrary host access (sandbox test set).
  - AC5: publication snapshots require an approval gate before becoming public; the audit log records approver, time, and payload hash.
- Testing requirements: tenant isolation test suite, SSO integration tests, SDK compatibility tests across two releases, marketplace submission review checklist, publication gate tests, load test for collaboration service.
- Risks and mitigations: tenant isolation breach (highest-severity risk; mitigate with deny-by-default design, the isolation suite, and an external security review before any multi-tenant pilot); marketplace malicious submissions (mitigate with sandboxing, manual review, and no arbitrary code execution in v1); SDK instability breaking plugin authors (mitigate with versioned contract and deprecation policy).
- Explicitly deferred: payment processor integration (owner decision pending; interest capture only per Deliverable 1), revenue-share marketplace economics, on-premise enterprise deployment (each requires its own gate).

---

## 11. Phase 9 - Advanced research and future

- Features included: department R (Research and Scientific Analysis, R-001 to R-045); foundation-model integrations (research-oriented, building on the Phase 7 P department with stricter provenance); standards leadership work (OGC-style conformance participation as approved), reusing the EC research notebook engine per Deliverable 1.
- Dependencies: Phases 4-8 (scientific analysis sits on the full processing stack; standards work needs shipped implementations to conform).
- Required engineering skills: scientific computing, uncertainty and reproducibility practice, standards specification reading, research communication.
- Complexity rating: high in correctness terms; feature count moderate.
- Estimated development time (ESTIMATE): 300-550 engineer-days including non-catalogue standards work.
  - Solo founder: 20-37 months (shown for completeness).
  - Four-person team: 5-9 months.
  - Twelve-person team: 2-3.5 months.
- Estimated infrastructure cost (ESTIMATE): 500-2,000 USD/month. Assumptions: experiment compute (200-1,000), reproducibility artifact storage (100-400), conformance test infrastructure (100-400).
- Acceptance criteria:
  - AC1: a research notebook reproduces a declared analysis end to end from pinned inputs, producing byte-identical or checksum-equal outputs on rerun.
  - AC2: uncertainty is stated wherever the method supports it; results without declared method and inputs cannot be exported.
  - AC3: any conformance claim published is backed by a passing, linked test suite run in CI.
  - AC4: foundation-model integrations meet all Phase 7 safety gates with the stricter research provenance profile.
- Testing requirements: reproducibility CI jobs, statistical fixture tests with declared tolerances, provenance completeness tests, conformance suite runs.
- Risks and mitigations: research drift into unbounded exploration (mitigate with time-boxed spikes and gate review of findings); conformance promises ahead of implementations (mitigate with the AC3 rule: no claim without a passing suite).
- Explicitly deferred: publication of conformance claims before suites pass, foundation-model fine-tuning commitments, and any research output without reproducible artifacts.

### 11.1 Where the remaining departments land (coverage map)

All 26 departments are covered by the phases above; the headline phases name them explicitly except three, which ride inside other phases as follows (ESTIMATE placement, exact slices per Deliverable 2):

| Dept | Name | Count | Where it lands |
|---|---|---|---|
| J | Environmental Intelligence | 50 | Phase 4 (feeds and monitoring slice), completion in Phase 6 alongside V |
| O | GIS Field Operations | 45 | Phase 8 (offline shell and sync built on EC PWA foundation) |
| Q | Geospatial Data Infrastructure | 60 | Phase 1 (fundamentals), Phase 4-5 (processing), remainder in Phase 8 |
| A-D, E-I, K-N, P, R-W, X-Z | see phases 3-9 | 1,135 | as named in Phases 3-9 |

This table exists so no department silently disappears from the roadmap.

---

## 12. The 21-day initial deliverable (solo founder, honest slice)

This is the only piece of the program scoped for one person in three weeks. It is an ESTIMATE by a solo generalist working full-time, and it ships only what is listed here. Anything not listed does not ship in 21 days, by design.

### 12.1 Exactly what ships

1. Shared geospatial canvas extracted from the EC atlas components into a standalone library package: pan, zoom, basemap swap, layer add and remove via panel. No EC consumer surfaces carried over.
2. CRS service v0: reprojection on the fly for a constrained set (WebMercator, WGS84, one national projected grid), wrapping PROJ; unsupported CRS requests fail with verbatim errors.
3. Ingestion v0: GeoJSON, zipped Shapefile, and CSV with coordinate columns; validation errors surfaced verbatim; size cap enforced.
4. Caching and error-surfacing module adapted from the EC SourceCache pattern: honest last-known-good or visible failure, never fake data.
5. Data models and project/workspace model: create, open, and save a project; dataset catalogue page with metadata and provenance rows (single-tenant).
6. Department A fundamentals on the extracted canvas: A-001 project containers as a v0 partial schema, plus draw, measure (planar and geodesic, method-labeled), identify, and an attribute table, selected from the A-002 to A-080 P0 band per Deliverable 2.
7. Security baseline: existing auth reused and hardened, zod validation on every new API route, rate limiting on ingestion, no caching of authenticated API responses, audit rows for destructive actions.
8. One browser-verified golden path (G1) automated in Chromium, plus a demo script and a written limitations list.

Scope equivalence (honest framing): this slice covers the Phase 1 core fundamentals plus roughly 10-15 feature-equivalents of the Phase 2 A-department slice. It is approximately 1-2 percent of the full catalogue. Anyone describing the 21-day result as "GEO-OS Phase 1 complete" would be inflating it, and this document exists partly to prevent that sentence.

### 12.2 What it explicitly does not include

Survey-grade workflows (B, C), remote sensing and raster processing (E, F), 3D (G), multi-tenancy, SSO, collaboration service, plugin SDK, marketplace, AI features, print studio, more than the three ingestion formats, the full CRS set, performance work beyond the smoke budget, and any department beyond the named A slice. This is roughly 10-15 features-equivalent of Phase 1-2 scope, not the phases.

### 12.3 Day-by-day plan (ESTIMATE)

- Days 1-2: scaffold the package boundary, CI, and test harness; freeze the extraction interface list.
- Days 3-5: canvas extraction with a browser smoke script passing.
- Days 6-8: CRS service v0 with known-answer fixtures; ingestion v0 with format fixtures and failure-path tests.
- Days 9-11: project/workspace models, catalogue page, provenance rows.
- Days 12-15: A fundamentals (draw, measure, identify, attribute table) with golden-path assertions.
- Days 16-17: security baseline and audit rows.
- Days 18-19: automate golden path G1; fix what it catches.
- Day 20: hardening, error-path checks, size-cap and rate-limit verification.
- Day 21: demo script, limitations list, gate review write-up.

### 12.4 Pre-flight checklist (before day 1)

- The reference dataset, the malformed-file fixture, and the CRS fixture values are agreed and committed before day 1; hunting for data mid-sprint is the classic cause of blown slices.
- The extraction interface list (Section 12.1 item 1) is written down and frozen; new interface ideas discovered during the sprint go to the backlog, not the code.
- The gate review for day 21 is scheduled with the owner in advance, so the demo has an audience and the limitations list has a reader.
- Honest stop rule: if by end of day 12 the A fundamentals are not running on the extracted canvas, the sprint de-scopes to the canvas plus ingestion plus catalogue and ships that. A smaller shipped thing beats a larger broken thing.

### 12.5 Demo and acceptance script

Run in Chromium at 1440 px width, against the seeded reference dataset; the script must pass three consecutive runs before ship is declared. A single failed step means no ship.

1. Sign in and create a workspace named for the demo; expected: workspace created, audit row written.
2. Create a project; expected: project opens with an empty layer panel and a catalogued provenance table.
3. Ingest the reference GeoJSON; expected: layer appears on the canvas within the stated budget; catalogue row appears with metadata.
4. Ingest the reference zipped Shapefile and CSV; expected: both appear; then ingest a deliberately malformed file; expected: verbatim error surfaces and no partial layer is added.
5. Switch the display CRS to the national projected grid; expected: overlay alignment matches the WebMercator view within visual tolerance; unsupported CRS attempt shows the honest error.
6. Draw a polygon, measure its geodesic area; expected: method label reads geodesic and the value matches the fixture within stated tolerance; repeat in planar mode and observe the different, clearly labeled value.
7. Identify a feature; expected: attribute table opens with correct fields for the fixture.
8. Reload the project after logout and login; expected: identical layer list, styles, and measurement bookmarks.
9. Attempt an unauthorized action from a second account; expected: 403 with an audit row.
10. Disconnect the network and reload a cached layer; expected: honest last-known-good label or visible error; no fabricated data.

---

## 13. Long-term outlook (honest)

- The program is multi-year by arithmetic, not by caution. Phase estimates sum to roughly 4,820-8,200 engineer-days (ESTIMATE) for the priority-ordered scope above, against roughly 6,900-13,300 engineer-days (ESTIMATE) for the full 1,290-feature catalogue. The difference is the P2/P3 tail (393 P2 and 31 P3 items catalogue-wide) that enters only through the annual priority review.
- Per-profile totals (ESTIMATE, sequential phases, assumptions per Section 1.2): a solo founder faces roughly 27-46 years of calendar time for the full roadmap, which is the honest proof that the full roadmap is not a solo program; the solo path is the 21-day slice plus one priority-ordered increment at a time. A four-person team faces roughly 80-139 months, about 7-12 years; modest compression from parallel industry modules is possible, fundamental compression is not. A twelve-person team faces roughly 28-50 months sequential, realistically a 3-5 year program once hiring and gate reviews are included.
- Feature-freeze discipline: once a phase opens, its feature set is frozen. Only P0 security and safety fixes enter mid-phase. New ideas go to the next phase's priority review, not into the running phase. This rule exists because 1,290 features is exactly the scale at which scope creep becomes the primary cause of failure.
- Per-phase gate reviews: each phase ends with a gate against its acceptance criteria, actual infrastructure spend versus ESTIMATE, test suite health, and a written lessons entry. A failed gate blocks the next phase. Gate outcomes may re-slice later phases; they may not waive criteria.
- Annual priority review: the remaining catalogue (P2/P3 tail and any re-scoped items) is re-ranked once per year against delivered value and actual usage. Departments with zero demand signals are explicitly allowed to wait indefinitely; the roadmap serves the catalogue, not the reverse.
- Sunset honesty: if a phase repeatedly fails its gate or its actual spend exceeds ESTIMATE beyond an agreed band, the honest response is to cut scope or stop, not to relabel estimates as targets.
- What changes these ESTIMATEs (and how to detect it honestly): actuals recorded at every gate. If the four-person profile finishes Phase 1 in 6 months against a 5-9 month ESTIMATE, the model is validated; if phases consistently overshoot by 50 percent, the correct response is to rescale every later figure and reduce committed scope, not to compress quality by skipping tests or acceptance criteria.

---

## 14. Risks register (top 10)

| # | Risk | Qualitative severity | Mitigation |
|---|---|---|---|
| 1 | Scope explosion: 1,290 features invite endless mid-phase additions | Critical | Phase-level feature freeze; P0-first slicing; annual priority review; gate-blocking acceptance criteria |
| 2 | Solo-founder bus factor and burnout on a multi-year program | Critical | 21-day slice discipline; written docs and fixtures so work transfers; explicit hiring decision criteria at each gate; re-scope before exhaustion |
| 3 | CRS and geodesy correctness defects undermining professional credibility | High | Known-answer fixtures, property tests, constrained initial EPSG set, external review of geodesy code before survey claims |
| 4 | Big-raster and 3D performance shortfalls discovered late | High | Tiling and COG-first in Phase 4; stated budgets on minimum-spec hardware in acceptance criteria; pipeline resumability tests |
| 5 | Third-party data and API drift breaking keyless pipelines | High | Keyless-first with caching, honest failure surfacing, last-known-good labeling, fixture-monitored sources |
| 6 | Tenant isolation or authorization failure in Phase 8 | Critical | Deny-by-default ABAC from Phase 2; automated isolation matrix; external security review before any multi-tenant pilot |
| 7 | AI hallucination or prompt injection in department P outputs | High | Provenance labels mandatory, read-only defaults, human confirmation on writes, evaluation suite and injection test set gate-blocking |
| 8 | Funding and runway mismatch with multi-year reality | High | Per-phase value delivery so each gate yields a usable product; infra cost caps per gate; reversible scope cuts agreed in advance |
| 9 | Standards and regulatory compliance burden arriving faster than implementations | Medium | Conformance only where a passing linked suite exists (AC3 rule); regulated modules (X, V, W) gated on legal checklist |
| 10 | Marketplace and plugin quality or security harming the platform | Medium | Sandbox without arbitrary host access in v1, manual review pipeline, versioned SDK contract, two-release compatibility tests |

Standing rule: any risk that materializes is added to the relevant phase gate review with a written mitigation status; risks are never closed silently.

---

End of Deliverable 8. All figures are ESTIMATEs with stated assumptions; none are commitments. Approval gate remains closed until the owner reviews this roadmap alongside Deliverables 1-7.
