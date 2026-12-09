# Department P: Geospatial AI

60 features (target 60).

### P-001 - Natural Language to Spatial SQL

- Description: Translates plain language questions into spatial SQL against PostGIS or DuckDB spatial, showing the generated query before execution. Generation is constrained to the actual schemas, tables, and columns present in connected databases, and references to missing layers trigger a clarification instead of a guessed answer. Text-to-SQL products are established in the market; the delta here is grounding in spatial types, SRIDs, and geometry functions.
- User problem: Analysts who know their question but not PostGIS syntax cannot self-serve spatial answers, and database specialists drown in ad hoc query requests.
- Target user: GIS analysts, data engineers, database administrators
- Dependencies: LLM with tool calling; PostGIS; DuckDB spatial
- Required components: schema introspection service; LLM query generator; SQL validator with EXPLAIN dry run; result viewer
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Analyst productivity is the core paid AI feature; organizations pay to reduce dependence on scarce SQL specialists.
- Testing and validation: Golden set of 200 question-to-SQL pairs across seeded PostGIS schemas; measure execution success and result correctness; verify no query can reference a nonexistent column.

### P-002 - Natural Language to Geoprocessing Chain

- Description: Builds a draft geoprocessing chain such as reproject, clip, buffer, intersect, and zonal statistics from a text description, using GDAL and platform tools. Each generated step is shown as an editable node graph before anything executes. Ambiguous steps ask which layer, distance unit, or output format is meant rather than assuming defaults.
- User problem: Graphical model builders require manual wiring of every step, which is slow for one-off analyses and error prone for non-experts.
- Target user: GIS analysts, environmental scientists, planners
- Dependencies: LLM with tool calling; GDAL; P-001
- Required components: tool registry with machine-readable signatures; LLM planner; node graph editor; execution engine
- Provenance: hybrid
- Complexity: high
- Priority: P1
- Commercial potential: Sold into analyst teams that run many repeat analyses; reduces time spent assembling routine chains.
- Testing and validation: For 50 scripted task descriptions compare generated graphs against reference chains; all invalid layer references must fail validation before any execution.

### P-003 - Ambiguity Clarification Dialog

- Description: Detects underspecified requests such as colliding layer names, unit-less distances, or missing dates and asks targeted follow-up questions with selectable options drawn from the workspace. Maintains a running interpretation summary the user can correct at any point. Refuses to proceed on guessed parameters so silent wrong answers cannot happen.
- User problem: Conversational assistants often guess parameters and produce plausible but wrong results that users then trust.
- Target user: All GIS users interacting with AI assistants
- Dependencies: P-001; P-002; LLM with tool calling
- Required components: intent classifier; clarification question generator; workspace option provider
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Quality differentiator bundled with the AI assistant module; reduces support tickets from wrong results.
- Testing and validation: Unit tests with deliberately ambiguous prompts must produce a clarification request rather than a default; measure clarification precision and question count on recorded sessions.

### P-004 - Query Result Explanation

- Description: Explains in plain language why returned features match a query, citing the attribute comparisons and spatial predicates that were used. Summarizes row counts, extent, and notable attribute distributions alongside the map view. Every statement links back to the executed SQL so users can verify the reasoning.
- User problem: Users receiving query results often cannot tell whether the query expressed what they actually intended.
- Target user: GIS analysts, planners, auditors
- Dependencies: P-001
- Required components: query AST summarizer; result profiler; citation renderer
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Bundled with the natural language query module to build trust with regulated users.
- Testing and validation: Review 100 generated explanations against their SQL; any explanation asserting a predicate absent from the SQL counts as a defect.

### P-005 - Reusable Natural Language Macros

- Description: Saves a natural language request together with its validated SQL or pipeline as a named, parameterized macro. Re-running only prompts for parameters marked as variable and substitutes them safely. Macros can be shared across teams with usage counts and edit history.
- User problem: Repeated questions require retyping prompts or hand-maintaining SQL snippet collections.
- Target user: GIS analysts, team leads
- Dependencies: P-001
- Required components: macro store; parameter binding layer; share permissions
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Team collaboration feature inside the standard subscription; drives retention.
- Testing and validation: Save a macro, re-run it with new parameters, and share it between two accounts; parameter substitution must always yield valid SQL.

### P-006 - Brief-Driven Map Assembly

- Description: Assembles a draft map from a short text brief by ranking candidate layers from the connected catalogue and setting order, viewport, and basemap. The draft opens in the standard map editor where every AI choice stays manually editable. The assistant states which datasets it considered and why the selected ones fit the brief.
- User problem: Starting a thematic map means hunting for the right layers across a large catalogue before any real work begins.
- Target user: Cartographers, GIS analysts, planning technicians
- Dependencies: LLM with tool calling; data catalogue index; OGC API - Features
- Required components: layer relevance ranker; map template engine; draft renderer; rationale display
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Differentiator for the authoring product; appeals most to organizations with very large internal catalogues.
- Testing and validation: Generate maps from 30 briefs against a seeded catalogue; human judges rate layer relevance; every AI choice must be overridable in the editor.

### P-007 - Cartographic Styling Suggestions

- Description: Proposes classification method, color ramp, and symbol sizing for a selected layer based on data type, value distribution, and intended audience. Styles are emitted as standard SLD or Mapbox style JSON so results remain portable across GeoServer and web maps. Each suggestion carries a one-line explanation, for example why quantiles suit a skewed distribution.
- User problem: Choosing symbology that reads well requires cartographic training that many GIS users lack.
- Target user: GIS analysts, junior cartographers, web map developers
- Dependencies: GDAL; GeoServer SLD support
- Required components: distribution profiler; style generator with SLD and Mapbox GL output; explanation generator
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Productivity feature for the authoring tier; helps non-cartographers produce acceptable maps.
- Testing and validation: Apply generated styles to 40 datasets with known intended reading; check that the chosen classification statistically matches the distribution shape.

### P-008 - Label Conflict Assistant

- Description: Analyzes label collisions on dense layers using the existing placement engine, then suggests priorities, scale thresholds, and simplification for chronic hotspots. Outputs standard label layer settings rather than a proprietary format. Shows before and after previews so the cartographer stays in control.
- User problem: Label clutter on dense layers requires repeated manual tuning of priorities and scale ranges.
- Target user: Cartographers, map production teams
- Dependencies: MapServer label engine; P-007
- Required components: collision analyzer; rule suggestion engine; preview renderer
- Provenance: proposed
- Complexity: medium
- Priority: P3
- Commercial potential: Nice-to-have in the authoring tier; low standalone willingness to pay but strengthens the cartography story.
- Testing and validation: Compare collision counts before and after on 10 dense layers at 3 zoom levels; suggested settings must never degrade placement below the default engine.

### P-009 - Layout Scaffold Generation

- Description: Generates print layout scaffolding including title, legend, scale bar, north arrow, and attribution sized to a chosen paper format. The legend populates automatically from visible layers using human-readable names pulled from metadata records. All elements remain ordinary layout objects the user can rearrange or delete.
- User problem: Assembling a dozen standard layout elements for every print product is repetitive and often forgotten elements force rework.
- Target user: GIS technicians, report authors, planning staff
- Dependencies: metadata service; P-006
- Required components: layout template engine; metadata-driven legend builder; PDF and plotter export
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Bundled with authoring and reporting; saves layout time that customers currently bill internally.
- Testing and validation: Generate A4, A3, and A0 layouts from 15 briefs; verify all elements present, legend entries match visible layers, and export produces valid PDF.

### P-010 - Building Footprint Extraction

- Description: Segments building footprints from high-resolution aerial or satellite imagery using promptable segmentation models in the SAM style, finetuned for overhead views. Outputs polygons with per-polygon confidence scores, area filters, and review flags for low-confidence detections. Tile-wise inference with overlap merging prevents seam artifacts on large scenes.
- User problem: Manual digitizing of buildings takes days per project area and consistency varies between operators.
- Target user: Photogrammetrists, mapping agencies, GIS technicians
- Dependencies: GPU inference service; GDAL
- Required components: segmentation model server; tiling and seamline merger; polygon vectorizer; confidence rasters
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Consumption priced per square kilometer processed; surveyors and mapping agencies pay instead of manual digitizing.
- Testing and validation: Report F1 and IoU on held-out labeled tiles; polygon topology validity rate above agreed threshold; seam artifact inspection on mosaicked output.

### P-011 - Road Network Extraction

- Description: Extracts road edges from imagery via segmentation and converts them to topology-clean centerlines with graph thinning and snapping. Direction attributes are attached where lane markings are visible, and all outputs carry a gap heatmap showing where the network is incomplete. Designed for handoff to routing and inventory systems rather than as picture-only results.
- User problem: Extraction outputs often arrive as disconnected line fragments that are useless for routing without heavy cleanup.
- Target user: GIS data engineers, transportation departments, navigation data teams
- Dependencies: P-010; GPU inference service
- Required components: segmentation model server; skeletonization and graph builder; topology snap rules; gap heatmap
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Per-kilometer pricing; transportation agencies and navigation companies are the natural buyers.
- Testing and validation: Compare centerline length and connectivity against a reference network; measure a graph-distance metric such as APLS; no self-intersecting centerlines allowed.

### P-012 - Land Cover Segmentation Training and Inference

- Description: Config-driven training and inference of land cover segmentation models following the Raster Vision pattern, with shipped base classes for vegetation, water, impervious surface, and bare soil that teams can extend. Exports classified rasters plus per-class area statistics per region of interest. Runs and models are registered so repeat contracts are reproducible.
- User problem: Land cover contracts need repeatable classification runs, not one-off hand-tuned models that cannot be rerun when imagery updates.
- Target user: Remote sensing specialists, environmental consultants, ML engineers
- Dependencies: P-044; GPU training service
- Required components: training config manager; segmentation trainer; inference tiler; area statistics reporter
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Consultancies and government mapping programs pay per project or per area subscription.
- Testing and validation: Per-class precision and recall on a held-out test set; rerun with identical config and data must reproduce identical metrics.

### P-013 - Water Body Delineation

- Description: Detects open water from optical and radar scenes by combining spectral index preprocessing with learned segmentation for turbid, vegetated, and shadowed cases. Outputs water polygons and shoreline polylines stamped with acquisition dates, and supports multi-temporal batches for seasonal extent comparison. Intended to replace threshold-only workflows that need heavy manual correction.
- User problem: Index thresholds fail on turbid or shadowed water, forcing analysts to fix masks by hand across every scene.
- Target user: Hydrologists, water authorities, environmental scientists
- Dependencies: P-012; GDAL
- Required components: spectral index preprocessor; segmentation model; shoreline vectorizer; batch runner
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Water authorities and environmental consultancies pay per area for monitoring campaigns.
- Testing and validation: IoU against labeled water masks across turbid and clear scenes; shoreline positional error against surveyed reference banks.

### P-014 - Tree Canopy and Crown Mapping

- Description: Maps individual tree crowns using models in the DeepForest style plus wall-to-wall canopy segmentation for coverage percentages. Produces canopy share per parcel or management unit and height proxies when stereo or lidar derivatives exist. Flags orchard versus natural forest confusion zones for human review.
- User problem: Urban forestry and forest inventory need canopy metrics per parcel and unit, not coarse rasters averaged over whole districts.
- Target user: Urban foresters, forestry consultants, municipal GIS staff
- Dependencies: P-012; P-010
- Required components: crown detection model; canopy segmentation; zonal statistics integration
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Municipalities and forestry firms pay per project for canopy and stocking metrics.
- Testing and validation: Crown detection F1 on benchmark plots; canopy percentage error per polygon against manual interpretation.

### P-015 - Imagery Change Detection

- Description: Compares two dated image sets or classified layers and produces change polygons for built growth, removal, and class change with confidence scores. Paired-scene normalization suppresses irrelevant change from sun angle, season, and shadow. A review interface orders results by confidence so analysts confirm the most likely changes first.
- User problem: Manual before and after comparison across a city is impractical and naive image differencing floods results with seasonal noise.
- Target user: Remote sensing analysts, compliance inspectors, disaster mapping teams
- Dependencies: P-010; P-012
- Required components: co-registration checker; change model ensemble; polygon merger; review queue
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Subscription for monitoring programs such as construction compliance, informal settlement tracking, and damage assessment.
- Testing and validation: Precision and recall on labeled change sites across seasons; false-change rate on unchanged control areas must stay below the agreed threshold.

### P-016 - Satellite Interpretation Assistant

- Description: A chat assistant that inspects the loaded scene and answers questions about visible features, texture, and likely land use, grounded only in the pixel data and its metadata. Answers reference the image region they describe so users can verify visually. It declines to speculate beyond what the imagery supports, for example it will not infer building age.
- User problem: Junior imagery analysts need years of training to read scenes confidently while experts spend time explaining basics.
- Target user: Imagery analysts, geologists, environmental scientists
- Dependencies: multimodal vision LLM; COG; TiTiler
- Required components: vision LLM service; region referencing with bounding boxes; metadata context injector
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: General multimodal assistants exist; customers pay for the geospatial grounding, region references, and refusal behavior tied to their own scenes.
- Testing and validation: Blind evaluation of 100 questions with expert ground truth; measure factual accuracy and region-reference correctness; unanswerable questions must be declined, never invented.

### P-017 - Machine learning cloud and shadow compositing

- Description: Generates per-pixel cloud, cloud shadow, snow, and water masks for optical scenes using learned models that handle thin cloud and haze better than fixed spectral tests, in the tradition of established Sentinel-2 cloud masking models. Masks publish as sidecar rasters and STAC item assets. Mosaicking pipelines exclude masked pixels automatically.
- User problem: Cloud contamination ruins composites and statistics, and hand-drawn masks do not scale across large archives.
- Target user: Remote sensing engineers, imagery pipeline operators
- Dependencies: STAC; COG
- Required components: mask inference model; sidecar writer; STAC asset publisher; mosaic integration hooks
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Standard component of the imagery processing subscription; buyers need clean composites for everything downstream.
- Testing and validation: Mask accuracy on labeled scenes including thin cloud; composite quality comparison with and without masks.

### P-018 - Imagery Quality Scoring

- Description: Scores incoming scenes for blur, haze, saturation clipping, and blockiness using no-reference image quality assessment before they enter workflows. Produces a per-scene quality report and flags scenes unsuitable for extraction tasks. Automated triage replaces opening every delivery by eye.
- User problem: Analysts waste processing time on unusable imagery and often discover the problem mid-workflow.
- Target user: Imagery pipeline operators, QA staff, data acquisition managers
- Dependencies: GDAL; STAC
- Required components: no-reference quality models; report generator; ingest triage hook
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Cuts rework cost; included in ingestion pipeline tiers and imagery procurement workflows.
- Testing and validation: Correlate scores with human quality rankings on 200 varied scenes; degraded control samples must be recalled reliably.

### P-019 - Scene Suitability Ranking

- Description: Given an analysis intent such as extraction, change detection, or classification, ranks available scenes and products by sensor, resolution, date, cloud cover, and viewing geometry, reading STAC metadata rather than pixels so it scales to huge archives. Each ranking factor is displayed so users can override the order. Works as the front door for procurement and analysis planning.
- User problem: Choosing the right scenes among thousands of candidates is manual and inconsistent between analysts.
- Target user: Remote sensing analysts, imagery procurement staff
- Dependencies: STAC; P-042
- Required components: STAC query builder; suitability scoring service; explanation renderer
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Improves imagery purchase decisions; bundled with data discovery and STAC hosting.
- Testing and validation: Ranked lists for 20 intents compared against expert selections; ranking must complete in seconds over 100000 item metadata records.

### P-020 - Spatial Outlier Detection

- Description: Finds records whose attribute values or spatial patterns deviate from local neighbors using spatial statistics such as local Moran and kNN distance plus learned density models. Designed for point datasets like asset inspections, addresses, and sensor readings. Outputs suspicious records with a stated reason per flag.
- User problem: Data errors and unusual events hide inside millions of rows until they surface as wrong analyses or missed incidents.
- Target user: Data stewards, asset managers, quality analysts
- Dependencies: PostGIS; DuckDB spatial
- Required components: spatial statistics engine; density model service; flag explainer
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Data quality add-on for asset-heavy utilities and agencies.
- Testing and validation: Seeded-error benchmarks with known inserted outliers; measure detection recall and false flag rate at fixed thresholds.

### P-021 - Sensor Time Series Anomaly Detection

- Description: Monitors time series from geolocated sensors such as water level, air quality, and movement trackers, flagging level shifts, drift, and impossible jumps. Per-sensor seasonal baselines are learned so predictable seasonal variation is not flagged as anomalous. Alerts reach the platform notification system with the affected location attached.
- User problem: Fixed threshold alarms fire constantly for normal seasonal behavior and still miss slow drift.
- Target user: Network operations staff, environmental monitoring teams, utilities
- Dependencies: Kafka; PostGIS
- Required components: seasonal baseline models; online anomaly scorer; alert publisher
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Utilities and environmental agencies pay for monitoring reliability and fewer false alarms.
- Testing and validation: Backtest on labeled sensor histories with injected faults; measure detection latency and false alarms per sensor-day.

### P-022 - Inline Digitizing Error Watch

- Description: Watches edits as they happen and flags likely mistakes such as duplicated geometry, slivers, wrong-side polygons, implausible attribute values, and edits far from previous activity. Runs inline in the editor with one-click accept or dismiss per flag. Per-layer plausibility is learned from existing attribute distributions rather than hand-written thresholds.
- User problem: Editing mistakes surface late downstream in analysis or field work when they are expensive to fix.
- Target user: GIS editors, cadastral technicians, utility data maintainers
- Dependencies: PostGIS; editing service
- Required components: edit stream monitor; topology and plausibility rules; inline UI hook
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Editing QA for cadastral and utility teams; sold as reduced downstream rework.
- Testing and validation: Replay recorded edit sessions with seeded errors; measure catch rate, false flags per editing hour, and disruption to normal editing pace.

### P-023 - Scanned Map Georeferencing Assistance

- Description: Suggests ground control points on scanned maps by detecting graticule ticks, grid intersections, and readable text labels, then proposes an affine or polynomial transform with per-point residuals. The user keeps or discards each suggestion inside the standard georeferencer rather than a black-box replacement. OCR support reads coordinate labels where legible.
- User problem: Georeferencing old scanned sheets by clicking control points takes hours per sheet and accuracy varies by operator.
- Target user: Map librarians, archive technicians, GIS technicians
- Dependencies: GDAL; OCR service
- Required components: graticule detector; OCR label reader; transform fitter; residual reporter
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Archives, libraries, and agencies digitizing historical map series under grant programs.
- Testing and validation: RMSE against hand-georeferenced reference sheets across topographic, cadastral, and nautical map types; operator acceptance rate of suggested points.

### P-024 - Historic Map Vectorization

- Description: Extracts buildings, roads, shorelines, and land use parcels from georeferenced historic scans as vector layers with period-appropriate schemas, using segmentation models finetuned on cartographic styles rather than photography. Every output layer carries confidence so researchers know which vectors need checking. Targets unlocking land change data trapped in raster map series.
- User problem: Historical map series hold decades of land change information locked in raster form that nobody can query.
- Target user: Historical geographers, digital humanities researchers, archive managers
- Dependencies: P-023; GPU inference service
- Required components: style-adapted segmentation models; vectorizer; schema mapper; confidence layer
- Provenance: proposed
- Complexity: very-high
- Priority: P2
- Commercial potential: Niche but real demand from digital humanities, land use change research, and funded archive digitization projects.
- Testing and validation: Extraction on benchmark sheets with hand-drawn reference vectors; per-class F1 plus review by domain historians of seam and style errors.

### P-025 - Document Table Extraction

- Description: Extracts tables from PDFs, scans, and reports such as well logs, soil tests, and monitoring results into typed attribute tables. Units and sample identifiers are preserved, and every imported row keeps a link to its source document page for audit. Multi-page tables with repeated headers are stitched automatically.
- User problem: Decades of laboratory and inspection reports exist only as documents, and retyping them into GIS is slow and error prone.
- Target user: Environmental scientists, geotechnical engineers, data stewards
- Dependencies: OCR service; document LLM
- Required components: table detector; column typer; source page linker; import validator
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Consultancies and agencies with paper archives pay per document volume or as a migration project.
- Testing and validation: Round-trip comparison on 100 documents with known tables; measure cell-level accuracy, unit preservation, and page-link correctness.

### P-026 - Legal and Survey Document Extraction

- Description: Reads deed descriptions, survey reports, and permit documents to pull coordinates, bearings and distances, parcel identifiers, and party names into structured records. Ambiguous metes-and-bounds traverses are flagged for surveyor review instead of silently guessed. Outputs are drafts compatible with coordinate geometry tools and never final legal boundaries.
- User problem: Transcribing legal descriptions into geometry by hand is slow and one bearing typo propagates into titles and fences.
- Target user: Surveyors, land administrators, title researchers
- Dependencies: document LLM; OCR service
- Required components: entity extractor for coordinates and bearings; traverse parser; review queue
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Land administration offices and title companies processing document backlogs pay for throughput with human sign-off.
- Testing and validation: Extraction accuracy on 200 documents with ground-truth coordinates; seeded ambiguity cases must always land in review rather than auto-accept.

### P-027 - Event-Triggered AI Workflows

- Description: Defines event triggers such as new imagery landing, a dataset update, or a field form submission that launch AI processing chains and route results. Chains compose extraction, quality checks, and notifications with explicit human approval steps where configured. Every run is logged with inputs, model versions, and outputs.
- User problem: Recurring AI tasks run as ad hoc scripts on individual laptops with no visibility, consistency, or auditability.
- Target user: GIS managers, operations engineers, imagery pipeline operators
- Dependencies: workflow engine; P-010; STAC
- Required components: event bus; workflow definition store; runner with approval gates; run history
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Operations teams pay for monitoring pipelines that previously required repeated manual effort.
- Testing and validation: End-to-end trigger test: ingest a test scene, verify the chain runs, approvals pause correctly, and the run record contains all provenance fields.

### P-028 - Workflow Mining Suggestions

- Description: Observes repeated manual step sequences in project logs and proposes a saved workflow that would automate them, following the process mining pattern. The proposal shows exactly which steps would be automated and requires explicit adoption before anything replaces manual work. Suggested workflows arrive as editable drafts, never as silently deployed automation.
- User problem: Teams repeat the same ten-step routine weekly without realizing it could be automated safely.
- Target user: GIS managers, operations leads
- Dependencies: P-027
- Required components: step sequence miner; workflow draft generator; diff presentation
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Productivity upsell inside the automation tier; adoption depends on the drafts-first trust model.
- Testing and validation: Mine synthetic logs with known patterns; suggested workflows must match the pattern and nothing may run without explicit user adoption.

### P-029 - Job Failure Diagnosis Assistant

- Description: When ETL, training, or extraction jobs fail, the assistant reads logs and job metadata to classify the failure class such as bad CRS, missing input, out of memory, or corrupt file, and proposes the fix. It links to the exact failing step and input asset. Follow-up questions about the failure are answered from the same log context.
- User problem: Diagnosing failures in long geoprocessing chains takes hours across unfamiliar logs.
- Target user: Data engineers, GIS operations staff, ML engineers
- Dependencies: P-027; LLM with tool calling
- Required components: log parser; failure classifier; fix suggestion library; linked log viewer
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Operations teams value reduced mean time to repair; bundled with automation tiers.
- Testing and validation: Diagnose 100 historical failures with known root causes; measure top-3 classification accuracy and verify suggested fixes succeed on replay.

### P-030 - AI Report Drafting

- Description: Drafts structured reports such as site assessments, monitoring summaries, and change reports from analysis results, maps, and tables already in the workspace. Every number in the draft is bound to its source result object, so editing the analysis regenerates the affected text. Drafts open in the standard report editor with AI-written text marked for human review.
- User problem: Writing narrative around finished analyses consumes days, and copied numbers go stale as soon as the analysis changes.
- Target user: Consultants, environmental scientists, planners, report authors
- Dependencies: P-031; reporting engine
- Required components: narrative planner; number binding layer; report editor integration; regeneration diff
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Consultancies bill report writing by the hour, so time savings are directly monetizable.
- Testing and validation: Generate 30 reports from prepared analyses; verify every numeric claim matches its bound source; stale-number regeneration test after editing one input.

### P-031 - Plain Language Statistics Narration

- Description: Turns result tables and summaries into honest plain language paragraphs covering trends, extremes, distributions, and caveats, similar in spirit to smart narrative features in BI products but with geospatial statistics. Refuses to state significance or causality the numbers do not support and says so when sample sizes are too small. Exact figures with units are inlined beside each statement.
- User problem: Decision makers want narrative, but hand-written prose tends to overstate or understate what the statistics actually show.
- Target user: Analysts, report authors, decision support staff
- Dependencies: LLM with tool calling
- Required components: statistical summarizer; claim validator; figure inliner
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Bundled with reporting; also sold into government analytics teams that need defensible summaries.
- Testing and validation: Corpus of 100 results with expert-written truthful narratives; check claim-by-claim entailment against the statistics and detection of unsupported causal language.

### P-032 - Auto Chart Composition

- Description: Chooses sensible chart types and builds them from analysis outputs, respecting data types and temporal structure, following the auto-visualization pattern proven in BI tools. Charts embed in reports linked to live datasets and refresh when the data updates. Each chart carries a short reason for its type choice so the decision is teachable rather than hidden.
- User problem: Analysts lose time configuring charts and often pick chart types that misrepresent the data.
- Target user: Analysts, report authors
- Dependencies: P-031
- Required components: data shape profiler; chart recommender; live-linked chart renderer
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Reporting tier feature that shortens the path from analysis to deliverable.
- Testing and validation: Chart type appropriateness judged on 50 datasets with known semantics; live refresh correctness verified after data edits.

### P-033 - Grounded Citation Layer

- Description: Attaches machine-checkable citations to AI-generated text so every factual claim links to the dataset, feature, image region, or document page supporting it. Claims without resolvable backing are visually marked so reviewers see exactly what lacks evidence. Citations survive export into PDF and DOCX deliverables.
- User problem: AI-drafted reports cannot be audited when it is unclear which statements rest on which data.
- Target user: Consultants, auditors, compliance officers, government analysts
- Dependencies: P-030; P-031
- Required components: claim-citation indexer; verification checker; export renderers
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Required by regulated users; the honest justification for premium AI tiers.
- Testing and validation: Automated audit that factual sentences in generated reports carry a resolvable citation; spot-check validity by opening linked sources.

### P-034 - Agent Task Planner

- Description: A geospatial agent decomposes a stated goal such as mapping all pools in a county or building a flood exposure table into an ordered plan of concrete platform operations. The plan is displayed for approval before any execution, with dependencies and expected outputs per step. The planner selects tools only from a registered, permission-scoped tool catalog in the OpenAI-style tool calling pattern.
- User problem: Multi-step geospatial tasks require orchestrating many tools, which non-experts cannot sequence correctly.
- Target user: GIS analysts, operations engineers, power users
- Dependencies: LLM with tool calling; P-001; P-002
- Required components: planner LLM; tool catalog with schemas; plan editor; approval gate
- Provenance: existing-industry
- Complexity: very-high
- Priority: P2
- Commercial potential: Next-generation assistant tier for power users and operations teams.
- Testing and validation: Score plan quality on 40 goals against reference plans; no plan may contain steps outside the registered tool catalog; approval gate blocking tests.

### P-035 - Agent Execution Sandbox

- Description: Executes approved agent plans inside a sandbox with per-step resource limits, isolated scratch storage, and read-only access unless write is explicitly granted, following the code-interpreter isolation pattern. Every tool call is validated against its schema before running. Failed steps stop the plan and surface state for human diagnosis rather than improvising.
- User problem: Autonomous execution against production data is unsafe without isolation and hard limits.
- Target user: Platform administrators, security officers, operations engineers
- Dependencies: P-034
- Required components: sandbox runner; schema validator; quota limiter; state checkpoint store
- Provenance: existing-industry
- Complexity: very-high
- Priority: P2
- Commercial potential: Enterprise security prerequisite that unlocks agent features for regulated organizations.
- Testing and validation: Adversarial tests attempting file escape, quota breach, and unregistered tool calls from plans; all must fail closed.

### P-036 - Agent Step Verification and Recovery

- Description: After each plan step the agent checks outputs against declared expectations such as row counts, extents, and file existence before proceeding, following the verification loop pattern established in agent frameworks. On failure it retries once with the diagnosed correction, then escalates to the human with a state summary. This blocks the common failure of continuing a plan on corrupted intermediate results.
- User problem: Agents that plow ahead after silent step failures produce confidently wrong final products.
- Target user: Operations engineers, GIS managers trusting agent output
- Dependencies: P-034; P-035
- Required components: output validators per tool; retry policy engine; escalation reporter
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Reliability requirement for adopting agents in production environments.
- Testing and validation: Inject step-level faults into 50 plan runs; verify detection, single retry, escalation, and final output correctness versus an unguarded baseline.

### P-037 - Agent Audit Trail

- Description: Records every agent action including plans, tool calls, parameters, outputs, approvals, and escalations in a tamper-evident log bound to user identity. Audit views reconstruct what an agent did step by step for any run. Logs export in standard formats for compliance review.
- User problem: Organizations cannot approve autonomous software they cannot audit after the fact.
- Target user: Compliance officers, security officers, platform administrators
- Dependencies: P-035
- Required components: append-only log store; identity binding; reconstruction viewer; exporter
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Compliance prerequisite for government and enterprise agent deployments.
- Testing and validation: Run plans and reconstruct them from logs alone; a tamper attempt on the log must be detectable; exports validate against the audit schema.

### P-038 - Geospatial Model Registry

- Description: Central registry for segmentation, detection, and classification models used on the platform, with versioning, training data references, and evaluation summaries, in the MLflow registry pattern adapted to geospatial products. Deployments pin exact model versions so production behavior is reproducible. The registry records who trained, evaluated, and approved each version.
- User problem: Teams lose track of which model version produced which product, making quality disputes unresolvable.
- Target user: ML engineers, GIS managers, QA staff
- Dependencies: P-039; object storage
- Required components: model artifact store; version metadata; deployment pinning; approval workflow
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: MLOps foundation included in professional tiers; required by any customer finetuning models.
- Testing and validation: Pin a version and run inference twice on identical tiles; outputs must be identical; registry round-trip of version, metrics, and approvals.

### P-039 - Model Evaluation Harness

- Description: Runs standardized evaluations of models on held-out labeled tiles reporting IoU, F1, boundary F-score, and per-class metrics. Evaluation configs are versioned so results across model versions stay comparable. Scorecards publish into the model registry instead of living in ad hoc notebooks.
- User problem: Model comparisons rely on inconsistent homemade scripts, so vendor and colleague claims cannot be checked.
- Target user: ML engineers, remote sensing scientists, procurement reviewers
- Dependencies: P-044; GPU service
- Required components: evaluation dataset manager; metric library; scorecard generator
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Needed by anyone training or buying models; included in ML tiers.
- Testing and validation: Evaluate one model twice under the same config and require identical metrics; cross-check one metric against an independent implementation.

### P-040 - Training Data Provenance

- Description: Records full lineage for every trained model covering source imagery IDs from STAC, label set versions, augmentation configuration, and training run logs. Any registered model version can answer which images and labels trained it. Supports takedown and retraining decisions when a data source is later found flawed.
- User problem: When training data is later questioned, teams cannot determine which models are affected.
- Target user: ML engineers, data governance officers, legal reviewers
- Dependencies: STAC; P-038; P-044
- Required components: lineage capture hooks; run log store; impact query service
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Model governance requirement for government and enterprise buyers.
- Testing and validation: Train a small model and query lineage for full closure over imagery, labels, and config; inject a takedown event and verify the affected model listing is correct.

### P-041 - Model Drift Monitoring

- Description: Compares live inference input distributions against training baselines and flags drift from new sensors, different seasons, or resolution changes, following established MLOps drift monitoring practice. When drift is detected it suggests evaluation on fresh labeled samples. Rolling accuracy proxies are tracked wherever reference labels exist.
- User problem: Models silently degrade as imagery conditions shift and nobody notices until products are visibly wrong.
- Target user: ML engineers, monitoring program owners
- Dependencies: P-038; P-039
- Required components: distribution monitors; drift detectors; re-evaluation trigger
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Subscription component for long-running monitoring pipelines where silent degradation is costly.
- Testing and validation: Feed shifted synthetic imagery and verify detection; measure false alarm rate on matched-distribution traffic.

### P-042 - Semantic Dataset Search

- Description: Embedding-based search over catalogue metadata, descriptions, and sample content so an intent like datasets about landslide risk in river valleys returns relevant layers instead of only keyword matches. Vector similarity via a pgvector-style index combines with classic filters for extent, date, and type. Indexes STAC items and ISO metadata records alike.
- User problem: Keyword catalogue search fails when users describe intent rather than exact dataset names.
- Target user: All platform users, data stewards
- Dependencies: embedding service; STAC; ISO 19115 metadata store
- Required components: metadata embedder; vector index; hybrid ranker; search API
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Discovery layer of the platform; drives adoption of paid data and AI services.
- Testing and validation: Relevance judged on 100 intent queries against a seeded catalogue, compared to a keyword baseline; extent filter correctness tests.

### P-043 - Semantic Document Search

- Description: Indexes project documents, reports, and standards with location-aware chunking so answers cite the exact page or section. Supports questions such as which study covers floodplain compensation for a given reach. Access controls apply per document so search never leaks restricted material.
- User problem: Institutional knowledge sits in unsearchable PDF folders so past work is unknowingly redone.
- Target user: Engineers, planners, researchers, librarians
- Dependencies: embedding service; OCR service
- Required components: document indexer; chunk store; permission-aware query service; citation renderer
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Knowledge management upsell for large organizations with long project histories.
- Testing and validation: Question set with known supporting documents; measure retrieval hit rate and verify permission filtering by probing as a restricted user.

### P-044 - Training Sample Store

- Description: Manages labeled training samples including polygons, points, and chips with class taxonomies, imagery source binding, versioning, and split assignment, in the spirit of established label management platforms. Train and test leakage is prevented by tracking scene identity rather than only sample identity. Exports to common formats for external training frameworks.
- User problem: Training samples scattered in shapefiles get reused inconsistently and leak between train and test sets.
- Target user: ML engineers, remote sensing scientists, annotation leads
- Dependencies: STAC; PostGIS
- Required components: sample store schema; taxonomy manager; leakage guard; export adapters
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Foundation for every training and labeling feature; included in the ML tier.
- Testing and validation: Samples from the same scene forced into different splits must be rejected or flagged; export and re-import must round-trip without loss.

### P-045 - Segmentation-Assisted Labeling

- Description: A labeling canvas where clicks and boxes produce refined polygons via SAM-style promptable segmentation, following the pattern already established in Label Studio and CVAT. Inference runs server-side on GPU so the browser stays light. Labels save directly into the training sample store with imagery binding and annotator identity.
- User problem: Pixel by pixel polygon labeling is the dominant cost of building geospatial ML datasets.
- Target user: Annotation teams, ML engineers, remote sensing scientists
- Dependencies: P-044; GPU inference service
- Required components: annotation canvas; promptable segmentation service; undo and redo stack; store integration
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Per-seat labeling tools; customers pay because labeling cost drops measurably.
- Testing and validation: Prompt to polygon round trip under 2 seconds on reference hardware; polygon topology validity measured over 1000 annotations.

### P-046 - Annotation Quality Control

- Description: Supports double annotation of sample batches and computes agreement metrics, surfacing disagreement zones for adjudication. Tracks per-annotator consistency and flags systematic biases such as consistently undersized building outlines. QC status travels with samples so trainers can filter by quality.
- User problem: Noisy labels quietly cap model accuracy and annotator disagreements go undiscussed.
- Target user: Annotation leads, ML engineers
- Dependencies: P-044; P-045
- Required components: IoU-based agreement calculator; adjudication UI; annotator statistics
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in enterprise labeling tiers where label quality is contractual.
- Testing and validation: Seeded disagreement experiments with known error injection; agreement metrics verified against hand calculation.

### P-047 - Active Learning Sample Selection

- Description: Recommends which unlabeled areas to label next by combining model uncertainty with coverage of underrepresented classes and regions, an approach established in ML labeling tooling. Reduces the labels needed to reach a target accuracy versus random selection. Selection respects the leakage guard in the sample store.
- User problem: Labeling budgets get spent on redundant easy samples instead of informative ones.
- Target user: Annotation leads, ML engineers
- Dependencies: P-044; P-039; GPU service
- Required components: uncertainty scorer; coverage planner; selection queue
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Efficiency feature for high-volume labeling customers.
- Testing and validation: Simulated learning curves comparing active selection against random selection on benchmark datasets; report labels needed to reach target accuracy.

### P-048 - Address Parsing Intelligence

- Description: Parses messy free-form address strings into components for number, street, unit, city, postcode, and country, handling multilingual formats and abbreviations in the LibPostal tradition. Each component gets a confidence score and ambiguous parses are marked rather than forced. Structured output feeds the geocoder cleanly.
- User problem: Real-world address lists are inconsistent and naive parsing breaks geocoding for entire batches.
- Target user: Data stewards, geocoding service users, logistics analysts
- Dependencies: LibPostal-style parser (concept reference); LLM fallback
- Required components: rule and statistical parser; multilingual model; confidence scorer; batch API
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Component of the geocoding service priced with geocoding volume.
- Testing and validation: Parse 10000 addresses across 10 countries with reference parses; measure component-level accuracy and ambiguity flag correctness.

### P-049 - Geocoding Confidence and Plausibility Flags

- Description: Scores each geocode result with interpretable signals covering match type, distance from input hints, candidate disagreement, and spatial implausibility such as a point falling in the ocean or the wrong side of a city, extending the match precision codes that leading geocoding services already expose. Suspicious results route to review instead of silently entering analysis. Batch reports summarize quality per source file.
- User problem: Geocoding failures are silent because results look fine on the map but sit in the wrong place, corrupting analysis.
- Target user: Data stewards, insurance analysts, public health analysts
- Dependencies: P-048; geocoder service; PostGIS
- Required components: confidence model; spatial plausibility checks; review queue; batch reporter
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Quality guarantee sold with high-stakes geocoding such as insurance and epidemiology.
- Testing and validation: Benchmark on addresses with known ground truth; measure how well confidence correlates with correctness and recall on intentionally corrupted inputs.

### P-050 - Geocoding Correction Loop

- Description: Learns from reviewer corrections by recording the recurring pattern behind each fix such as an abbreviation, unit format, or name variant, then suggests the same fix for similar rows. Builds a local alias table that improves future batches without data leaving the organization. Corrections remain human-approved suggestions rather than silent rewrites.
- User problem: The same address problems get corrected manually batch after batch because fixes never persist anywhere.
- Target user: Data stewards, geocoding operations staff
- Dependencies: P-049
- Required components: correction recorder; pattern generalizer; alias store; suggestion engine
- Provenance: proposed
- Complexity: medium
- Priority: P3
- Commercial potential: Retention feature for geocoding subscriptions; reduces per-batch review labor.
- Testing and validation: Seed corrections on 100 rows and measure suggestion precision on a hidden similar batch; verify alias content stays within the customer tenant.

### P-051 - Aerial Video Object Detection

- Description: Detects objects of interest frame by frame in aerial and drone video with geolocation by projecting detections through platform-provided camera poses, a capability long deployed in defense and inspection settings. Handles scale variation from altitude changes and maintains per-frame detection confidence. Outputs timestamped, geolocated detection records rather than loose pixel boxes.
- User problem: Reviewing hours of aerial video manually misses transient events and yields ungeolocated findings.
- Target user: Video analysts, infrastructure inspectors, wildlife monitoring teams
- Dependencies: GPU inference service; video pipeline; photogrammetry pose data
- Required components: detector model server; frame scheduler; geo-projection service; detection store
- Provenance: existing-industry
- Complexity: very-high
- Priority: P1
- Commercial potential: Defense-adjacent, infrastructure inspection, and wildlife monitoring buyers pay per flight hour processed.
- Testing and validation: Detection mAP on annotated video benchmarks; geolocation error against surveyed ground points.

### P-052 - Multi-Object Video Tracking

- Description: Links frame detections into tracklets with consistent identities through occlusion and altitude changes using Kalman plus assignment methods standard in computer vision, with smoothed geolocation along each track. Track attributes include duration, path, and speed where geolocation is reliable. Tracks export as time-aware features for timeline playback.
- User problem: Frame-by-frame detections without tracking produce double counts and fragmented evidence.
- Target user: Video analysts, traffic engineers, security operations staff
- Dependencies: P-051
- Required components: tracking service; identity reconciliation; track store; timeline player
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Sold with video detection into inspection and security markets.
- Testing and validation: Tracking accuracy metrics on annotated sequences; count accuracy versus manual counting; geolocation smoothness checks.

### P-053 - Movement Pattern Event Detection

- Description: Detects defined movement patterns in tracks such as loitering, queueing, flow direction violations, and counter flow using configurable declarative rules plus learned models, extending the pattern vocabulary already common in fixed CCTV analytics to geolocated aerial tracks. Each event arrives with the supporting track evidence attached so reviewers verify instead of re-watching footage. Operators define their own patterns in the rule language.
- User problem: Reviewers cannot watch all footage so important behavior patterns pass unnoticed.
- Target user: Security operations staff, traffic engineers, site managers
- Dependencies: P-052
- Required components: pattern rule engine; learned event models; evidence bundler
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Monitoring contracts in security and traffic operations.
- Testing and validation: Pattern precision and recall on staged scenarios with known ground truth; rule expressiveness tests over the defined pattern vocabulary.

### P-054 - Imagery Foundation Model Finetuning

- Description: Adapts a pretrained imagery foundation model to a target domain such as a region, sensor, or class set using parameter-efficient finetuning instead of training from scratch, following the config-driven finetuning pattern of Raster Vision plus LoRA-style adapters. Adapters are versioned artifacts in the model registry so base and adaptation stay separable. The evaluation harness gates deployment of new adapters.
- User problem: Training vision models from scratch per project is expensive and usually unnecessary when a strong base model exists.
- Target user: ML engineers, remote sensing teams, platform providers
- Dependencies: P-038; P-039; P-044; GPU training service
- Required components: adapter trainer; artifact manager; gated deployment; base model hosting
- Provenance: existing-industry
- Complexity: very-high
- Priority: P1
- Commercial potential: ML infrastructure subscription for teams doing repeated regional adaptation.
- Testing and validation: Finetune on a small regional dataset and compare against the base model on a held-out regional test; adapter artifact round trip and gate enforcement.

### P-055 - Few-Shot Class Extension

- Description: Extends an existing extraction model to a new class such as solar panels or billboards from a small labeled set of tens of samples while reusing the frozen backbone. Produces a candidate adapter that is evaluated against the base classes to verify no regression before promotion. Intended for rapid prototypes that graduate to full finetuning if adopted.
- User problem: Adding one new class today implies retraining and revalidating the whole model, so teams postpone it for months.
- Target user: ML engineers, remote sensing product owners
- Dependencies: P-054; P-046
- Required components: few-shot trainer; regression evaluator; prototype flagging
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Acceleration feature inside ML subscriptions; shortens the path from request to new class support.
- Testing and validation: Add classes on public benchmarks with 20 to 50 samples; measure new class performance and regression on original classes against agreed thresholds.

### P-056 - AI Output Validation Guard

- Description: A guard layer validates LLM-generated artifacts including SQL, pipeline definitions, style JSON, and report text against schemas and workspace reality before execution or publication. Catches nonexistent layers, invalid geometry parameters, invented attribute names, and impossible units, extending the schema validation that tool calling standards already require. Failures return precise repair hints to both the model and the user.
- User problem: LLM mistakes in geospatial settings range from harmless typos to silently destructive operations, so raw output cannot be trusted.
- Target user: All AI feature users, platform administrators
- Dependencies: LLM with tool calling; P-001; P-002
- Required components: schema validators; workspace existence checker; unit and range checkers; repair feedback loop
- Provenance: hybrid
- Complexity: high
- Priority: P1
- Commercial potential: Trust infrastructure for the whole AI tier; enterprise buyers require it before rollout.
- Testing and validation: Corpus of 500 mutated outputs with known faults; every fault class must be caught with a correct diagnosis and no false blocks on valid outputs.

### P-057 - Source Citation Enforcement

- Description: Requires AI answers about data to cite concrete sources including dataset identifiers, feature IDs, image scene IDs, or document pages, matching the citation practices of enterprise retrieval augmented generation products. Answers lacking resolvable citations are labeled as unverified and offered with explicit uncertainty rather than asserted fact. Citations are clickable inside the platform.
- User problem: AI assistants present guesses with the same tone as facts, which is dangerous when answers inform field work or compliance decisions.
- Target user: All AI feature users, compliance reviewers
- Dependencies: P-042; P-043; P-056
- Required components: citation requirement checker; resolver service; unverified labeling UI
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Trust feature bundled across AI modules; a purchase condition in government deals.
- Testing and validation: Sampled answer audits verify citation resolvability near 100 percent; adversarial prompts probe for uncited factual claims.

### P-058 - Confidence Disclosure Standard

- Description: Standardizes how uncertainty is presented across AI features so extraction confidence values, model scores, and language model self-reports render consistently with clear legends. This prevents the common pattern where high-looking numbers mean different things per feature. Work queues can be sorted and filtered by confidence so review effort is allocated deliberately.
- User problem: Users cannot calibrate trust when every AI feature displays confidence differently or hides it entirely.
- Target user: All AI feature users, review teams
- Dependencies: P-010; P-051; P-030
- Required components: confidence schema standard; shared UI components; work queue filters
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Usability and trust layer included in AI tiers; improves review throughput which customers feel directly.
- Testing and validation: Cross-feature consistency audit of rendered confidence; user comprehension checks on labeled confidence samples.

### P-059 - Human Review Gates

- Description: Configurable gates pause AI-driven changes including geometry edits, attribution updates, and published outputs until a named human role approves, following the human-in-the-loop review pattern from content moderation and MLOps. Gates support full review as well as sampling such as approving a percentage of edits, with reasons captured per decision. Gate configurations live inside workflow definitions and are audited.
- User problem: Organizations need AI assistance but cannot accept unsupervised changes to authoritative data.
- Target user: Data custodians, GIS managers, compliance officers
- Dependencies: P-027; P-035; P-037
- Required components: gate policy engine; review queue UI; decision recorder; sampling engine
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: Compliance requirement that unlocks AI sales in government and utilities.
- Testing and validation: Gate enforcement across policy permutations covering full, sampled, and none; audit reconstruction of decisions; sampling correctness at stated rates.

### P-060 - AI Governance Console

- Description: An administrator console showing where AI is used across the platform covering which features ran, on which data, at what cost, and with which review outcomes. Supports per-department policy settings for allowed features, auto-approval limits, and data residency choices for language model calls, extending emerging AI governance product patterns into the geospatial domain. Provides exportable usage summaries for governance committees.
- User problem: Management cannot answer basic questions about AI usage, cost, and safety inside their own organization.
- Target user: IT governance officers, department heads, platform administrators
- Dependencies: P-037; P-059
- Required components: usage telemetry store; policy editor; cost accounting view; report exporter
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Enterprise governance requirement; part of enterprise agreements rather than standalone sales.
- Testing and validation: Scenario tests across departments verifying policy enforcement including blocked features and auto-approval limits; telemetry completeness against actual run logs.

