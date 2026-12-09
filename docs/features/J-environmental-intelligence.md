# Department J: Environmental Intelligence

50 features (target 50).

### J-001 - Environmental indicator dashboard builder

- Description: Authorable dashboard workspace that combines indicator cards, time-series charts, maps, gauges and live sensor readouts into shareable views. Layouts bind directly to map layers, query results and computed indicators so each card refreshes as source data updates. Concept reference: ArcGIS Dashboards and Google Earth Engine Apps cover comparable dashboard construction for environmental programs.
- User problem: Program managers assemble manual slide decks and spreadsheet summaries every reporting cycle because indicator data live in separate systems.
- Target user: environmental program managers, regulator liaison officers, NGO monitoring leads
- Dependencies: J-002; J-003; J-004; PostGIS; WebSocket push updates
- Required components: dashboard layout editor; widget binding engine; aggregation query service; role-based sharing and export
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Government environment agencies, catchment authorities and industrial operators with permit reporting duties pay because dashboards replace recurring manual reporting labor.
- Testing and validation: Build a reference dashboard from three indicator datasets; verify card refresh under simulated live updates and compare computed card values against independently computed SQL aggregates.

### J-002 - Environmental sensor network ingestion

- Description: Connects field telemetry stations (air quality monitors, water sondes, weather stations, hydrological gauges) through standard protocols and normalizes readings into geolocated time series. Tracks station health, last-seen timestamps, calibration flags and gap detection so operators see which instruments are trustworthy. Concept reference: commercial telemetry platforms used by water utilities and air quality networks.
- User problem: Station data arrive as heterogeneous CSV exports and vendor formats that analysts reformat by hand before any mapping is possible.
- Target user: environmental monitoring technicians, network operators, data engineers
- Dependencies: MQTT; HTTP polling adapters; TimescaleDB; PostGIS
- Required components: protocol adapters; ingest scheduler; quality flag pipeline; station registry with geolocation; time-series store
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Agencies and utilities operating monitor networks pay to cut per-vendor integration cost; station operators buy it, GIS teams benefit from it.
- Testing and validation: Simulate 100 stations sending readings over MQTT with injected gaps and out-of-range values; verify flagging, gap detection and time-series completeness counts.

### J-003 - Environmental threshold alerting engine

- Description: Defines per-station or per-zone threshold rules on any indicator (pollutant concentration, water level, NDVI drop, temperature anomaly) and dispatches alerts by email, SMS or webhook when readings cross limits. Rules support persistence windows, hysteresis and escalation ladders to avoid flapping. Standard SCADA-style alerting adapted for geospatial indicator layers.
- User problem: Operators discover threshold exceedances days later during manual chart review, losing response time on pollution or drought events.
- Target user: compliance officers, duty response officers, environmental operations staff
- Dependencies: J-002; J-005; streaming rule evaluator; notification gateway
- Required components: rule definition UI; streaming rule evaluator; alert dispatcher (email, SMS, webhook); alert history and audit log
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Regulated industries and agencies pay to reduce incident response time and demonstrate early warning capability in permit conditions.
- Testing and validation: Inject synthetic exceedance sequences including borderline flapping cases; verify alert firing, suppression windows and escalation ordering against expected event lists.

### J-004 - Environmental dataset catalog and provenance tracking

- Description: Catalogs every environmental dataset (imagery, model outputs, field samples, regulatory boundaries) with STAC-style metadata, licensing, update cadence and processing lineage. Search by area, theme, quality flag and timestamp answers which dataset a map or statistic came from. Concept reference: STAC catalogs and ArcGIS data pipelines provide comparable lineage tracking.
- User problem: Analysts cannot reliably answer which imagery version or sampling round produced a published number, so audit responses take days.
- Target user: data stewards, GIS analysts, audit and compliance staff
- Dependencies: STAC; PostGIS; object storage; GDAL
- Required components: metadata harvester; lineage graph store; search API; dataset health dashboard
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Paid by organizations subject to audits or legal evidence requirements; value is avoided provenance reconstruction time.
- Testing and validation: Register 20 synthetic datasets with nested processing steps; verify lineage queries return complete upstream chains and search returns correct area-time intersections.

### J-005 - Area-of-interest satellite change watchlist

- Description: Users register areas of interest and an imagery schedule; the system acquires new scenes (Sentinel-2, Landsat, Planet style daily imagery, or Maxar tasking for priority sites), runs change detection against a baseline and posts flagged detections to a review queue. Reviewers confirm or reject each event with imagery side-by-side, building a curated change log per AOI. Concept reference: Planet monitoring and Sentinel Hub statistical feature workflows.
- User problem: Teams manually download imagery for monitored sites each pass and compare by eye, which does not scale beyond a handful of sites.
- Target user: environmental compliance inspectors, land trust stewards, NGO watchers
- Dependencies: J-004; Sentinel-2; Landsat 8/9; Planet APIs; STAC
- Required components: AOI registry; scene acquisition scheduler; change detection job runner; review queue UI; evidence packet generator
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Land trusts, regulators and corporate land portfolios pay for scalable site watching that replaces per-analyst manual image review.
- Testing and validation: Register synthetic AOIs and feed simulated scene pairs with known changes; measure detection recall, post-review false alarm rate and queue turnaround time.

### J-006 - Near-real-time deforestation alerting

- Description: Produces per-pixel forest disturbance alerts from regularly refreshed radar and optical imagery using change detection tuned for tropical and temperate forest, conceptually in the family of GLAD and RADD alert systems consumed through Global Forest Watch. Alerts arrive as vector patches with confidence values, linked to imagery evidence and AOI ownership. Districts, protected areas or supply shed polygons filter the alert feed.
- User problem: Forest agencies and buyers learn of clearing weeks or months late when annual products publish, after enforcement value is gone.
- Target user: forest guard coordinators, enforcement officers, supply chain risk analysts
- Dependencies: J-005; J-050; Sentinel-1; Sentinel-2; forest baseline mask; Global Forest Watch alert methodology (concept)
- Required components: disturbance detection pipeline; alert vectorization service; AOI subscription service; evidence packet generator
- Provenance: existing-industry
- Complexity: very-high
- Priority: P0
- Commercial potential: Governments, donors and commodity buyers with zero-deforestation commitments pay because alert latency directly affects enforcement and sourcing decisions.
- Testing and validation: Validate against a held-out region with independently mapped clearing events; report detection precision, recall and mean time from clearing to alert.

### J-007 - Annual tree cover loss and gain accounting

- Description: Computes tree cover loss and gain summaries per administrative unit, concession, watershed or custom polygon using established annual forest change baselines such as the Hansen/UMD layers distributed via Global Forest Watch. Outputs include area by year, primary forest versus plantation splits where the baseline supports it, and per-polygon loss totals for reporting. Concept reference: Global Forest Watch jurisdiction dashboards.
- User problem: Reporting teams recompute forest statistics from raw rasters with ad hoc scripts, producing inconsistent numbers across departments.
- Target user: national forest monitoring staff, sustainability report writers, researchers
- Dependencies: J-004; Global Forest Watch tree cover loss layers (Hansen/UMD); Google Earth Engine or equivalent raster engine; PostGIS
- Required components: zonal statistics engine; precomputed jurisdiction tables; report export service
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Governments and corporates with disclosure obligations pay for standardized, reproducible loss accounting instead of bespoke analysis.
- Testing and validation: Recompute loss areas for sample polygons and cross-check against published Global Forest Watch dashboard figures within tolerance; verify area units and projection handling.

### J-008 - Deforestation driver attribution mapping

- Description: Classifies detected forest loss patches into likely drivers (smallholder agriculture, mechanized cropping, pasture establishment, roads, mining, fire) by combining patch geometry, adjacent land cover trajectories, road proximity and imagery inspection. Attribution stays probabilistic and every class carries an evidence score for reviewer confirmation. Driver classification exists mainly as research prototypes; a production workflow with human review is the proposed integration.
- User problem: Enforcement and supply chain teams receive loss alerts with no indication of cause, so response prioritization is guesswork.
- Target user: forest enforcement analysts, sustainability risk teams, researchers
- Dependencies: J-006; J-007; J-050; road network data; random forest classifier; human review queue
- Required components: patch feature extractor; driver classifier; human review UI; attribution confidence store
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Buyers under zero-deforestation regulation and enforcement agencies pay for prioritized responses; value depends on honest confidence reporting.
- Testing and validation: Build a labeled test set of at least 300 loss patches across regions; report per-driver accuracy and inter-reviewer agreement before and after classifier assistance.

### J-009 - Deforestation-free sourcing parcel screening

- Description: Batch-screens supplied farm and plot polygons against forest change baselines and protected area layers, producing per-parcel compliance status with evidence imagery and dates. Designed around regulatory supply chain checks of the kind introduced for deforestation-free commodities, where each delivery lot must trace to plots verified clear of recent forest change. Concept reference: Global Forest Watch Pro and commercial compliance platforms.
- User problem: Commodity buyers must prove every sourcing polygon was forest-free by a cutoff date and currently juggle spreadsheets and manual image checks.
- Target user: supply chain sustainability managers, compliance officers, cooperative extension agents
- Dependencies: J-006; J-007; J-038; parcel registry; ERP integration API (concept)
- Required components: batch screening runner; evidence pack export; status API for ERP integration; dispute re-check workflow
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Commodity traders, processors and retailers pay because market access depends on demonstrating plot-level compliance.
- Testing and validation: Screen a synthetic supplier list with seeded violations; verify per-parcel statuses, evidence pack completeness and deterministic re-runs for disputed parcels.

### J-010 - Land degradation index computation

- Description: Computes land degradation status using the SDG 15.3.1 three-subindicator approach (land cover change, land productivity dynamics, soil organic carbon proxy) following the Trends.Earth methodology developed by Conservation International and partners as a QGIS plugin. Produces degraded, stable and improved classes per reporting unit with per-indicator breakdowns for transparency.
- User problem: Countries and programs must report degradation indicators in a standardized way but lack tools that assemble productivity, cover and carbon inputs consistently.
- Target user: national reporting officers, land management planners, NGO program evaluators
- Dependencies: J-050; J-032; NDVI time series; soil organic carbon layers; Trends.Earth methodology (concept); QGIS (reference)
- Required components: productivity dynamics module; cover transition module; soil organic carbon proxy module; reporting unit aggregation
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Paid by UNCCD reporting governments and land restoration funders who need method-consistent numbers across programs.
- Testing and validation: Reproduce Trends.Earth example outputs for a reference region within documented tolerance; verify unit handling and per-indicator agreement.

### J-011 - Soil erosion risk mapping (RUSLE)

- Description: Computes Revised Universal Soil Loss Equation estimates from rainfall erosivity, soil erodibility, slope length and steepness, cover management and support practice factor grids. Outputs expected annual soil loss per cell with hotspot ranking and per-catchment summaries. RUSLE and regional variants are standard in SAGA GIS, ArcGIS workflows and national erosion assessments.
- User problem: Catchment managers need spatially explicit erosion estimates to target conservation subsidies, but current spreadsheets ignore spatial variation.
- Target user: soil conservation officers, catchment planners, agricultural extension agents
- Dependencies: J-050; DEM (30m or finer); rainfall erosivity data; soil texture data; SAGA GIS (reference)
- Required components: R-factor assembler; LS computation from DEM; C and P factor editors; hotspot ranking reports
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Soil conservation agencies and water utilities pay to target erosion control spending and protect reservoirs from sedimentation.
- Testing and validation: Compare computed LS and A values against published RUSLE worked examples; run sensitivity checks on each factor input.

### J-012 - Air quality monitor interpolation mapping

- Description: Builds continuous pollutant surfaces (PM2.5, NO2, O3) from monitor network readings using IDW, kriging or land-use regression with covariates such as traffic density, land cover and population. Surfaces compute as daily snapshots or rolling averages and carry uncertainty indication where geostatistical methods are used. Concept reference: land-use regression studies and national air quality mapping practice.
- User problem: Health impact and compliance analysis needs pollutant exposure fields between sparse monitors, but interpolation is done inconsistently in standalone statistics tools.
- Target user: air quality analysts, public health assessors, environmental consultants
- Dependencies: J-002; J-001; road network data; land cover layers; kriging implementation
- Required components: covariate assembler; interpolation model runner; uncertainty surface generator; exposure extraction API
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Public health agencies and consultants pay for reproducible exposure surfaces used in assessments and epidemiology.
- Testing and validation: Cross-validate on held-out monitors; report RMSE and bias per pollutant per method, and verify uncertainty bands cover held-out values at stated rates.

### J-013 - Satellite atmospheric pollution column mapping

- Description: Processes Sentinel-5P TROPOMI (and comparable sensor) retrievals into gridded NO2, SO2, CO and aerosol maps with temporal compositing and city or industrial plume views. Column values are labeled as column densities, not surface concentrations, and can be fused with monitor data for calibrated surface estimates. Concept reference: TROPOMI-based mapping studies and Google Earth Engine datasets.
- User problem: Regions without dense monitor networks have no pollution mapping, and raw satellite products require specialist processing most teams cannot run.
- Target user: air quality researchers, regulator analysts, advocacy organization analysts
- Dependencies: Sentinel-5P TROPOMI; J-012; Google Earth Engine or equivalent raster engine
- Required components: L2 gridding pipeline; compositing service; city plume view generator; monitor fusion module
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Agencies and NGOs in monitor-poor regions pay for accessible pollution intelligence; research groups pay for time savings.
- Testing and validation: Compare gridded TROPOMI output against published ground-based validation results for sample cities; verify compositing reproducibility across reruns.

### J-014 - Industrial emission dispersion scenario modeling

- Description: Runs Gaussian plume or screening dispersion models (AERMOD methodology concept) over facility emission inventories and local meteorology to produce ground-level concentration surfaces for permit review and scenario comparison. Supports stack parameter editing, source grouping and percentile meteorology so planners test mitigation options before field campaigns. Concept reference: AERMOD screening practice and NoiseModelling-style open tooling.
- User problem: Permit reviewers and consultants need defensible concentration estimates around facilities but closed dispersion suites are costly and siloed from GIS.
- Target user: air permit engineers, environmental consultants, industrial EH&S staff
- Dependencies: emission inventory tables; hourly meteorological data; DEM; Gaussian plume model; AERMOD methodology (concept)
- Required components: stack and source editor; meteorological data preprocessor; model job runner; concentration surface renderer
- Provenance: existing-industry
- Complexity: very-high
- Priority: P2
- Commercial potential: Consultancies and regulated facilities pay to run screening scenarios in-house; agencies pay for review-side replication.
- Testing and validation: Reproduce reference Gaussian plume textbook cases within tolerance; verify concentration fields against a benchmark dataset for a simple two-source scenario.

### J-015 - Water quality sampling program management

- Description: Manages sampling station registries, field parameter logs, lab result imports and QA/QC flags, then maps results with temporal filtering and interpolation surfaces. Handles detection limits, duplicate checks and holding-time flags so data used in compliance reporting is defensible. Concept reference: water quality database systems used by environmental agencies following STORET-style practice.
- User problem: Sampling programs keep results in spreadsheets with inconsistent station naming, making trend and compliance mapping unreliable.
- Target user: water quality technicians, program managers, compliance officers
- Dependencies: J-002; J-001; PostGIS; lab result import templates
- Required components: station registry; result import validator; QA flag workflow; trend chart and map services
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Environment agencies, utilities and industrial dischargers pay because sampling data feeds permits and legal processes.
- Testing and validation: Import a synthetic multi-round dataset with deliberate errors (duplicates, unit mismatches, detections below limit); verify flags, unit normalization and trend computation.

### J-016 - Lake and coastal water optical quality mapping

- Description: Derives chlorophyll-a, turbidity and suspended sediment proxies from Sentinel-2 and Landsat water-leaving reflectance using established empirical and semi-analytical algorithms with per-waterbody calibration. Includes water polygon masking, cloud screening and per-waterbody time series for seasonal monitoring. Concept reference: published Sentinel-2 water color algorithms and Google Earth Engine implementations.
- User problem: Agencies monitor hundreds of lakes and coastal bays with too few field campaigns, and imagery processing for water color is specialist work.
- Target user: lake managers, coastal program staff, harmful bloom watchers
- Dependencies: Sentinel-2; Landsat 8/9; water body polygon layer; J-015
- Required components: water reflectance processing pipeline; algorithm library; waterbody time-series service; calibration fit module
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Water agencies and reservoir operators pay to extend sparse field sampling with repeat imagery coverage.
- Testing and validation: Match image-derived chlorophyll and turbidity against coincident field samples for at least 30 sampling events; report regression fit and per-algorithm residuals.

### J-017 - Sensor-satellite fusion water quality nowcasting

- Description: Combines in-water sondes (chlorophyll, turbidity, dissolved oxygen, temperature) with same-day satellite optical estimates to produce calibrated nowcast surfaces and short-horizon bloom risk flags between field campaigns. Fusion weights satellite estimates by recent sonde agreement and degrades confidence with scene age and cloud cover. Integrated nowcast loops with automatic calibration drift tracking are not a standard product capability today.
- User problem: Bloom response teams get sonde readings at fixed points or satellite maps days old, and cannot answer where bloom concentration is right now across a whole reservoir.
- Target user: reservoir operators, drinking water utilities, aquaculture managers
- Dependencies: J-016; J-002; J-003; Kalman-style fusion filter; Sentinel-2
- Required components: sonde ingestion link; satellite surface service; fusion weighting model; bloom risk flag rules
- Provenance: proposed
- Complexity: very-high
- Priority: P2
- Commercial potential: Drinking water utilities and aquaculture operators pay to reduce emergency treatment and fish-kill losses; savings are operational and quantifiable.
- Testing and validation: Backtest on historical scenes and sonde records from a monitored reservoir; report nowcast error at held-out sonde locations versus pure satellite and pure sonde baselines.

### J-018 - Catchment pollutant load modeling

- Description: Estimates nutrient and sediment loads to receiving waters using export coefficient accounting with event-mean concentrations by land cover, optionally coupled to SWAT-style catchment models for physically detailed runs. Outputs loads by subcatchment and source sector with scenario switches for land use change or best management practice adoption. Export coefficient methods are standard; the integrated scenario GIS wrapper is the value-add.
- User problem: Water quality planners must allocate load reductions among sources and subcatchments, but current tools are either oversimplified spreadsheets or heavy model setups.
- Target user: catchment planners, load reduction program analysts, environmental consultants
- Dependencies: J-050; J-015; catchment boundaries; land cover layers; SWAT (optional external model)
- Required components: export coefficient tables; subcatchment load calculator; BMP scenario switchboard; external model bridge (SWAT concept)
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Catchment authorities and consultant teams under load reduction mandates pay for faster defensible scenario runs.
- Testing and validation: Compare modeled annual loads against published measured load estimates for a gauged catchment; verify scenario arithmetic and subcatchment disaggregation.

### J-019 - Habitat suitability modeling (MaxEnt style)

- Description: Fits presence-based habitat suitability models (MaxEnt concept) from occurrence records and environmental covariates (climate, topography, land cover, vegetation indices), producing suitability surfaces with variable response curves and contribution ranking. Includes sampling bias handling and area-under-curve reporting with honest caveats about evaluation limits. Concept reference: MaxEnt and its widespread use in species distribution modeling literature.
- User problem: Ecologists and planners need reproducible suitability maps but assemble ad hoc scripts per project with inconsistent preprocessing.
- Target user: conservation biologists, ecological consultants, park planners
- Dependencies: J-021; WorldClim-style climate layers; DEM; land cover layers; MaxEnt (concept)
- Required components: occurrence preprocessing module; covariate stack builder; model runner; response curve and permutation report
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Consultancies and agencies pay for defensible, reproducible modeling in environmental assessment and protected area planning.
- Testing and validation: Run benchmark species datasets with known distributions; report AUC, omission rates and variable contributions against published MaxEnt reference runs.

### J-020 - Ensemble species distribution modeling

- Description: Runs multiple SDM algorithms (random forest, generalized linear and additive models, MaxEnt) over standardized covariate stacks and combines them into weighted ensembles with per-model agreement maps. Produces thresholded presence maps with sensitivity and specificity tradeoff curves so users pick thresholds by intended use. Concept reference: biomod2-style ensemble workflows in R.
- User problem: Single-algorithm suitability maps vary sharply with method choice, and reviewers ask which model a published map actually represents.
- Target user: research ecologists, conservation planners, biosecurity risk analysts
- Dependencies: J-019; J-021; scikit-learn; R statistical stack
- Required components: multi-algorithm runner; ensemble weighting module; agreement map generator; threshold selection tool
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Research institutions and biosecurity agencies pay for ensemble rigor required in peer review and regulatory submissions.
- Testing and validation: Cross-validate the ensemble against held-out occurrences for benchmark species; verify weighting arithmetic and agreement map correctness.

### J-021 - GBIF-style biodiversity occurrence integration

- Description: Imports, deduplicates and maps species occurrence records from GBIF-style APIs and internal survey databases, with taxonomic name harmonization, coordinate uncertainty filtering and record quality flags. Provides species page views with occurrence density, date filtering and export to modeling or assessment workflows. Concept reference: GBIF occurrence services.
- User problem: Occurrence data arrive from many sources with taxonomic and georeferencing errors that silently corrupt downstream maps and models.
- Target user: biodiversity data managers, ecologists, museum collection staff
- Dependencies: GBIF API; taxonomic name backbone service; PostGIS; J-004
- Required components: occurrence harvester; taxon harmonizer; coordinate uncertainty filter; occurrence map and export services
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Museums, government biodiversity units and consultancies pay for clean, citable occurrence pipelines feeding assessments.
- Testing and validation: Harvest a synthetic multi-source occurrence set with seeded taxonomic synonyms, gridded centroids and duplicate coordinates; verify flag counts and deduplication results.

### J-022 - Habitat connectivity and corridor mapping

- Description: Models structural and current-flow connectivity across resistance surfaces built from land cover, roads and slope, using circuit theory or least-cost corridor methods (Circuitscape and Linkage Mapper concept). Outputs corridor priority maps, pinch point identification and per-pair connectivity metrics between core habitat patches. Concept reference: Circuitscape, Linkage Mapper.
- User problem: Fragmentation analyses run sporadically with borrowed scripts, so corridor recommendations rarely update as land cover changes.
- Target user: landscape ecologists, transportation mitigation planners, land trust staff
- Dependencies: J-050; core habitat patch layer; resistance surface editor; Circuitscape (concept); Linkage Mapper (concept)
- Required components: resistance surface builder; circuit and least-cost solver runner; pinch point analyzer; corridor report generator
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Transport agencies and conservation funders pay for corridor prioritization that directs mitigation and land acquisition budgets.
- Testing and validation: Verify solver outputs against published Circuitscape benchmark landscapes; check pinch point locations against known case studies.

### J-023 - Animal telemetry movement and home range analysis

- Description: Ingests GPS collar and tag tracks, applies speed and implausibility filtering, and computes utilization distributions (kernel density and Brownian bridge concept), home range contours and movement corridors. Supports track segmentation by behavior proxies and seasonal range comparison. Concept reference: Movebank data practice and adehabitat-style analysis.
- User problem: Wildlife teams process collar data in fragmented scripts, so range estimates differ between staff and reporting cycles.
- Target user: wildlife biologists, protected area ecologists, human-wildlife conflict officers
- Dependencies: Movebank-style track schema (concept); PostGIS; kernel density estimation; Brownian bridge method
- Required components: track ingestion and filter service; utilization distribution engine; home range contour service; seasonal comparison reports
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Wildlife agencies and research programs pay for standardized range analytics feeding management plans and permits.
- Testing and validation: Analyze synthetic tracks with known utilization distributions; verify contour area accuracy and filter behavior on injected implausible jumps.

### J-024 - Camera trap and acoustic sensor geo-registration pipeline

- Description: Registers camera trap and autonomous recording unit deployments as geolocated monitoring stations, ingests detection event tables from any detector tool and standardizes them into effort-aware biodiversity observation records. Deployment lifecycle tracking (setup, battery change, retrieval) normalizes detection rates by actual active hours across sites. Integrated effort-aware geo-registration across camera and acoustic streams is not offered as a unified GIS product today.
- User problem: Camera and acoustic surveys produce thousands of detections in tool-specific formats with no map, and effort differences between sites distort comparisons.
- Target user: wildlife ecologists, biodiversity monitoring program leads, consultants
- Dependencies: J-021; camera trap deployment logs; detection event CSV schemas; PostGIS
- Required components: deployment registry; event ingestion mapper; effort normalization calculator; detection map and rate reports
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Consultancies and monitoring programs pay because effort-standardized detection reporting is required for credible environmental impact surveys.
- Testing and validation: Ingest synthetic deployments with seeded gaps and effort variations; verify normalized detection rates match hand calculations and maps align to station coordinates.

### J-025 - Biodiversity survey adaptive sampling optimizer

- Description: Recommends next survey locations by combining existing occurrence coverage, environmental representativeness gaps, accessibility cost and target species suitability, balancing exploration of unsampled environments against intensification where target species are likely. Produces ranked candidate sites with expected information gain rationale and updates recommendations after each logged survey round. Adaptive spatial survey design of this integrated kind is research-stage, not a standard commercial capability.
- User problem: Survey budgets are spent on convenient repeat sites while entire environmental gradients go unsampled, biasing every downstream model.
- Target user: biodiversity survey leads, ecological consultants, national inventory programs
- Dependencies: J-019; J-021; J-024; environmental covariate stack; spatial coverage optimizer
- Required components: representativeness gap analyzer; information gain scorer; accessibility cost layer; round-by-round recommendation log
- Provenance: proposed
- Complexity: very-high
- Priority: P3
- Commercial potential: Large inventory programs and offset assessment consultancies pay when survey cost per species record directly limits project scope.
- Testing and validation: Simulate sequential survey rounds on synthetic species distributions; measure model improvement per survey budget versus random and grid sampling baselines.

### J-026 - Marxan-style conservation prioritization

- Description: Runs planning unit based reserve selection with Marxan-style simulated annealing: conservation features with targets, planning unit costs, boundary length modifier and lock-in or lock-out constraints, producing best and selection-frequency portfolios. Supports multiple runs, scenario comparison and clumping or split-run modes. Concept reference: Marxan.
- User problem: Conservation agencies must recommend protection portfolios meeting feature targets at least cost, and spreadsheet scoring cannot handle spatial interdependence.
- Target user: systematic conservation planners, marine spatial planners, national biodiversity strategy contributors
- Dependencies: Marxan (concept reference); planning unit grid builder; J-027; J-021
- Required components: feature target editor; cost and boundary length setup; annealing job runner; selection frequency and best solution reports
- Provenance: existing-industry
- Complexity: very-high
- Priority: P1
- Commercial potential: Government conservation agencies, donors and NGOs pay for defensible, target-based portfolios justifying acquisition and designation.
- Testing and validation: Replicate published Marxan benchmark example datasets and verify best solution scores and selection frequencies within tolerance.

### J-027 - Conservation feature representation gap analysis

- Description: Summarizes how well existing protected and conserved areas represent each conservation feature (species, habitat types, ecological classes) by intersecting feature extents with protected area boundaries and computing protection percentages against targets. Outputs gap tables, underrepresented feature maps and per-region priority lists. Standard practice in protected area gap analyses worldwide.
- User problem: Agencies need to show which ecosystems and species lack protection coverage, but gap statistics are outdated manual intersections.
- Target user: protected area planners, conservation NGOs, national reporting officers
- Dependencies: J-038; J-021; land cover layers; PostGIS
- Required components: feature extent registry; protection intersection engine; target gap report generator; priority map service
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Agencies and multilateral programs pay because gap reporting underpins expansion funding and treaty commitments.
- Testing and validation: Cross-check computed protection percentages for sample features against independently published gap analysis figures within tolerance.

### J-028 - Ecological restoration site prioritization

- Description: Ranks candidate restoration sites by combining degradation status, connectivity benefit to remaining habitat, threat exposure, feasibility (tenure, slope, access) and cost per hectare, with user-controlled transparent weighting. Builds on standard multi-criteria analysis but adds connectivity-aware benefit scoring from corridor modeling and degradation inputs from monitoring products. The coupled benefit-cost-connectivity workflow with audit trail is the differentiator over generic weighted overlay.
- User problem: Restoration funds get allocated politically or by convenience rather than by modeled ecological benefit per dollar.
- Target user: restoration program managers, land trust acquisition staff, catchment boards
- Dependencies: J-010; J-022; J-026; land tenure layers; weighted overlay engine
- Required components: benefit scorer; feasibility and cost editors; connectivity benefit link; sensitivity analysis report
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Restoration funders and offset programs pay for transparent, repeatable prioritization that defends allocation decisions.
- Testing and validation: Run synthetic portfolios with known benefit structures; verify ranking stability under weight perturbation and audit trail completeness.

### J-029 - EIA baseline scoping workspace

- Description: Organizes environmental impact assessment baseline studies: auto-generates scoping buffers around project footprints, pulls relevant indicator layers (air, water, biodiversity, noise, heritage) into a structured baseline report skeleton with maps and data citations. Tracks data gaps per impact topic and assigns collection tasks. Concept reference: EIA baseline practice and GIS support used by consultancies.
- User problem: EIA consultants assemble baselines from many sources under deadline, and scoping decisions are hard to reconstruct during review.
- Target user: EIA consultants, review authorities, proponent environment teams
- Dependencies: J-004; J-015; J-021; J-047; project footprint editor
- Required components: scoping buffer generator; indicator layer templates; baseline report skeleton exporter; data gap tracker
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Consultancies and proponents pay to shorten baseline preparation and survive regulatory scrutiny.
- Testing and validation: Generate a baseline workspace for a synthetic road project; verify buffer geometry, layer coverage citations and gap tracker completeness.

### J-030 - Cumulative impact assessment overlay

- Description: Aggregates spatial footprints of multiple past, present and reasonably foreseeable activities with impact magnitude decay functions into cumulative pressure surfaces per valued ecosystem component. Produces contribution breakdowns showing which activities drive cumulative pressure in any cell, supporting significance conclusions. Cumulative impact concepts exist in literature and agency guidance; a repeatable GIS-native tool with contribution accounting is the proposed part.
- User problem: Assessments evaluate each project separately while reviewers increasingly demand region-scale cumulative evidence nobody can produce consistently.
- Target user: EIA reviewers, regional planners, cumulative effects practitioners
- Dependencies: J-029; impact footprint registry; decay function editor; raster algebra engine
- Required components: activity footprint library; impact magnitude and decay models; accumulation engine; contribution attribution reports
- Provenance: hybrid
- Complexity: very-high
- Priority: P2
- Commercial potential: Government reviewers and large program proponents pay to defend or challenge significance findings in contested assessments.
- Testing and validation: Verify accumulation arithmetic on synthetic footprints with known decay; check contribution sums reconcile to total pressure per cell.

### J-031 - EIA alternative siting comparison

- Description: Compares project alternatives (routes, sites, layouts) side by side on constraint pass rates, impact overlay counts, affected receptors and habitat areas with standardized scorecards. Each alternative stores its own footprint version so comparisons stay reproducible as designs evolve. Weighted overlay and alternatives analysis are standard GIS practice; concept reference: ArcGIS Pro Suitability Modeler.
- User problem: Alternative comparisons are assembled as one-off maps and tables that cannot be rerun when designs change late in assessment.
- Target user: route planners, EIA consultants, approval authorities
- Dependencies: J-029; weighted overlay engine; footprint version store; constraint layer registry
- Required components: alternative footprint version store; constraint pass calculator; scorecard generator; sensitivity weighting panel
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Linear infrastructure proponents and consultancies pay because alternatives analysis is a formal assessment requirement.
- Testing and validation: Create synthetic alternatives over seeded constraints; verify scorecards rerun deterministically after design edits and weighting changes.

### J-032 - Climate indicator time series explorer

- Description: Computes and charts climate indicator time series (mean, minimum and maximum temperature, precipitation totals, drought indices such as SPI and SPEI, frost days, growing season length) from gridded products like ERA5 and CHIRPS for any polygon or station. Supports anomaly baselines, trend fitting with significance, and export for indicator reporting. Concept reference: ERA5 and CHIRPS analysis practice in Google Earth Engine.
- User problem: Programs need long-term climate context for impact claims, but teams pick different products and baselines each time, making numbers incomparable.
- Target user: climate adaptation officers, researchers, agricultural extension analysts
- Dependencies: ERA5; CHIRPS; SPI/SPEI computation library; J-001; time-series database
- Required components: indicator computation library; baseline and anomaly service; trend fitting module; chart and CSV export
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Adaptation programs, insurers and agribusiness pay for consistent indicator series used in planning and claims context.
- Testing and validation: Verify computed SPI and SPEI series against reference calculations on benchmark grid cells; check trend significance on known synthetic series.

### J-033 - Climate projection scenario mapping

- Description: Serves bias-adjusted downscaled CMIP6-style projection ensembles as scenario maps and change grids (2050s and 2080s versus baseline) with per-scenario and per-model spread views. Users query projected changes for polygons (delta temperature, delta precipitation, extreme indices) rather than raw model output. Concept reference: downscaled ensemble portals used in national climate assessments.
- User problem: Planners need localized future scenario numbers for design and risk work, but raw model archives are unusable without specialist downscaling.
- Target user: adaptation planners, infrastructure designers, risk analysts
- Dependencies: CMIP6 downscaled ensemble datasets (concept); bias adjustment pipeline; J-032
- Required components: ensemble data store; delta computation service; model spread visualizer; polygon query API
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Public agencies and engineering consultancies pay for ready-to-use localized projections in design standards and risk studies.
- Testing and validation: Verify delta computations and ensemble spreads against published downscaled dataset values for sample regions; confirm baseline period consistency.

### J-034 - Urban heat island intensity mapping

- Description: Maps surface urban heat island intensity from Landsat thermal bands normalized against rural reference areas, combined with vegetation fraction and impervious surface covariates. Produces daytime and nighttime heat intensity grids, hotspot ranking and exposure overlays against population density for prioritizing canopy and cooling interventions. Method follows published Landsat thermal practice; outputs clearly state that surface heat differs from air temperature heat island.
- User problem: Cities need to target tree planting and cool-roof programs to the hottest, most exposed neighborhoods but lack repeatable heat mapping.
- Target user: urban heat officers, urban foresters, public health planners
- Dependencies: Landsat 8/9 thermal bands; population grid; canopy cover layers; J-001
- Required components: thermal compositing pipeline; rural reference normalization; hotspot ranking; population exposure overlay
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Municipalities and health agencies pay to direct cooling investments and justify grant applications.
- Testing and validation: Compare computed heat intensity rankings against independent mobile transect or station air temperature campaigns for a pilot city; report rank correlation.

### J-035 - Ecosystem service mapping (InVEST style)

- Description: Runs spatially explicit ecosystem service models in the InVEST family (water yield, carbon storage and sequestration, nutrient retention, sediment retention, coastal protection, pollination), each producing service maps plus scenario comparison when land cover changes. Models are transparent about data needs and simplified assumptions, with documentation of each model's applicability. Concept reference: InVEST from the Natural Capital Project; i-Tree (concept reference) covers single-tree urban benefits that complement the landscape models.
- User problem: Planners need service supply estimates under land use scenarios, but models live in standalone tools with separate data preparation for each run.
- Target user: natural capital analysts, land use planners, watershed program staff
- Dependencies: InVEST (Natural Capital Project, concept reference); land cover layers; DEM; soil and climate inputs; J-050; i-Tree (concept reference)
- Required components: model runner framework; biophysical table editors; scenario comparison reports; optional value transfer module
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Governments, development banks and corporates pay for service baselines and scenario evidence in natural capital assessments.
- Testing and validation: Replicate InVEST sample dataset outputs within documented tolerance for each service model; verify scenario deltas match hand calculations.

### J-036 - Natural capital accounting ledger

- Description: Maintains spatial natural capital accounts aligned with the SEEA Ecosystem Accounting concept: ecosystem extent, condition and service supply tables linked to the maps that generated them, with change tracked per accounting period. Ledger entries reference underlying model runs and imagery dates so account updates are auditable and repeatable. SEEA frameworks exist in statistical practice; GIS-native ledger tooling with automatic map-to-table linkage is the hybrid contribution.
- User problem: Governments piloting natural capital accounts compile them in spreadsheets decoupled from spatial data, so updates stall and audits fail.
- Target user: national statisticians, natural capital accountants, environment ministry analysts
- Dependencies: J-035; J-050; J-010; SEEA Ecosystem Accounting framework (concept)
- Required components: extent and condition table store; service supply ledger; change reconciliation reports; audit lineage views
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: National statistics offices and development programs piloting SEEA accounts pay for tooling that keeps accounts current.
- Testing and validation: Build two synthetic accounting periods from seeded land cover changes; verify extent, condition and service table deltas reconcile with map transitions.

### J-037 - Environmental scenario digital twin sandbox

- Description: A scenario replay and what-if sandbox where users stack policy or land management changes (rewilding block, harvest plan, new road, buffer policy) over a live environmental layer stack and watch linked indicator models (erosion, water yield, habitat connectivity, carbon) update in a coordinated run. Each session records its assumption set so two teams can compare scenario definitions unambiguously. Tightly integrated multi-model scenario environments of this kind are not standard products; component models exist individually.
- User problem: Scenario workshops stall because each model rerun takes days of data preparation, so decision meetings argue from stale single-model outputs.
- Target user: land use strategy teams, regional planners, restoration program designers
- Dependencies: J-035; J-011; J-022; J-007; model orchestration engine; scenario assumption store
- Required components: scenario assumption editor; coordinated model scheduler; indicator delta dashboard; session assumption log
- Provenance: proposed
- Complexity: very-high
- Priority: P3
- Commercial potential: Large landscape programs, catchment authorities and corporate land portfolios pay to compress scenario iteration from weeks to hours.
- Testing and validation: Run a scripted two-scenario session on a benchmark landscape; verify indicator deltas match standalone model runs and session logs reproduce results.

### J-038 - Protected area registry and designation management

- Description: Maintains authoritative protected and conserved area boundaries with designation type, governance, IUCN-style category, legal date and boundary version history; validates geometry and overlaps on entry and exports WDPA-compatible records. Supports proposed and gazetted statuses with workflow from proposal to legal designation. Concept reference: World Database on Protected Areas data standards.
- User problem: Agencies keep protected area boundaries in scattered files with no versioning, so legal status and area statistics are disputed.
- Target user: protected area authority staff, conservation GIS analysts, legal officers
- Dependencies: PostGIS; WDPA data standard (concept); geometry validation rules; J-004
- Required components: designation record editor; boundary version history; overlap and topology validator; WDPA-compatible export
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Environment ministries and conservation NGOs pay because authoritative boundaries underpin reporting, law enforcement and finance.
- Testing and validation: Enter synthetic designations with seeded topology errors and status transitions; verify validation catch, version diffs and export schema compliance.

### J-039 - Ranger patrol and encroachment monitoring

- Description: Manages patrol routes and GPS tracklogs from ranger smart devices, geofences encroachment risk zones, and correlates patrol coverage with incident and alert locations to expose coverage gaps. Includes incident typing (snares, logging, grazing, mining) with follow-up task assignment. Concept reference: SMART (Spatial Monitoring and Reporting Tool) conservation practice.
- User problem: Patrol data stay in device exports, so managers cannot see which zones go unpatrolled or whether deterrence shifted incident locations.
- Target user: protected area managers, ranger commanders, anti-poaching coordinators
- Dependencies: J-038; J-006; ranger device track logs; incident form framework
- Required components: patrol track ingestion; coverage heat mapping; incident registry; risk zone geofence manager
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Protected area authorities and donor-funded conservation programs pay because patrol accountability is a funder reporting requirement.
- Testing and validation: Load synthetic patrol tracks and incidents over a season; verify coverage statistics, gap flagging and incident-to-zone correlation outputs.

### J-040 - Protected area management effectiveness reporting

- Description: Assembles management effectiveness indicators (threat status, boundary integrity, patrol coverage, ecological condition trend) into standardized scorecards per protected area, aligned with PAME-style methodologies used globally. Scorecards combine GIS-computed indicators with structured staff questionnaires, and trend arrows track effectiveness across assessment cycles. PAME frameworks exist as methodology; integrated GIS-computed indicators with questionnaire capture in one system is the hybrid part.
- User problem: Managers compile effectiveness assessments in documents that are never repeated consistently, so funders cannot compare sites or cycles.
- Target user: protected area managers, funder monitoring staff, park agency planners
- Dependencies: J-038; J-039; J-047; PAME methodology (concept); questionnaire engine
- Required components: indicator computation links; questionnaire module; scorecard generator; cycle comparison views
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Donor-funded agencies and NGO networks pay because effectiveness reporting is tied to grant renewal.
- Testing and validation: Generate scorecards for synthetic sites with seeded indicator inputs; verify computation linkage, questionnaire scoring and cycle trend arithmetic.

### J-041 - Invasive species occurrence tracking

- Description: Records invasive species sightings and control actions with species profiles, infestation polygon or point capture, density scoring and treatment history per site. Maps current distribution, spread between survey rounds and treatment effectiveness, and exports records to national invasive species databases. Concept reference: EDDMapS-style reporting practice and agency invasive species mapping programs.
- User problem: Control crews treat infestations without a shared current picture, so reinfestation and untreated edges are discovered late.
- Target user: biosecurity officers, land managers, community weed control groups
- Dependencies: PostGIS; mobile form framework; J-001
- Required components: sighting and treatment form engine; infestation density scorer; round-over-round spread maps; national database export
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Biosecurity agencies and landowner coalitions pay for coordinated control tracking that reduces duplicate treatment cost.
- Testing and validation: Enter synthetic infestations across three survey rounds with treatments; verify spread maps, treatment effectiveness summaries and export completeness.

### J-042 - Invasive species spread risk modeling

- Description: Models invasion risk by combining habitat suitability for the target species, dispersal kernels from known infestation cores, vector pathways (roads, waterways, nurseries, movement networks) and management pressure, producing risk surfaces and expected front progression under scenarios. Niche and dispersal modeling components are established research methods; the pathway-weighted operational risk product with scenario control is the hybrid layer.
- User problem: Surveillance budgets cannot cover whole jurisdictions, and teams lack a defensible basis for choosing where to look first.
- Target user: biosecurity surveillance planners, plant protection officers, land managers
- Dependencies: J-041; J-019; road and hydrography networks; dispersal kernel library
- Required components: suitability link module; dispersal simulation runner; pathway weighting editor; surveillance priority maps
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Biosecurity agencies pay to focus limited surveillance where expected establishment risk is highest.
- Testing and validation: Backtest modeled fronts against historical invasion chronologies for a species with known spread data; report hit rate of high-risk zones on new detections.

### J-043 - Forest biomass and carbon stock estimation

- Description: Estimates above-ground biomass and carbon stocks by combining spaceborne LiDAR footprints (GEDI-style products), SAR or optical imagery models, and local allometric calibration plots, producing wall-to-wall stock maps with uncertainty layers. Supports stratum-based reporting by forest type and age class and integrates field plot databases for calibration. Concept reference: GEDI L4 biomass products and national forest inventory methods.
- User problem: Carbon and biomass reporting needs stock numbers with defensible uncertainty, and teams currently mix incompatible estimation methods per project.
- Target user: forest inventory analysts, carbon project developers, national reporting staff
- Dependencies: GEDI-style spaceborne LiDAR (concept); Sentinel-1; field plot database; random forest regression; allometric equation library
- Required components: plot database module; model training pipeline; stock map generator with uncertainty; stratified reporting tables
- Provenance: existing-industry
- Complexity: very-high
- Priority: P1
- Commercial potential: Carbon market participants and national inventory programs pay because stock uncertainty directly affects credit issuance and reporting acceptance.
- Testing and validation: Validate map predictions against held-out field plots; report RMSE, bias per stratum and uncertainty interval coverage.

### J-044 - Carbon project MRV area monitoring

- Description: Monitors carbon project areas over time for land cover stability, disturbance events and buffer zone integrity, producing monitoring reports aligned with carbon standard concepts (project area boundaries, leakage belts, disturbance accounting). Every report stores imagery evidence and method versions for verification audits. Concept reference: remote sensing based MRV practice used by forest carbon project developers.
- User problem: Carbon projects must show ongoing area integrity to verifiers with imagery evidence, and ad hoc monitoring causes costly verification delays.
- Target user: carbon project developers, verification auditors, land fund managers
- Dependencies: J-006; J-007; J-043; project boundary registry; audit evidence store
- Required components: project area and leakage belt registry; disturbance event ledger; evidence pack generator; auditor read-only access mode
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Project developers and registries pay because monitoring quality determines verification outcome and credit issuance timelines.
- Testing and validation: Simulate a project area with seeded disturbance and boundary events across reporting periods; verify ledger completeness and evidence pack reproducibility.

### J-045 - Wetland delineation evidence workspace

- Description: Assembles delineation evidence (hydric soil map units, wetland vegetation indicators, hydrology inputs, jurisdictional and NWI-style wetland layers) around parcel or project polygons with field form capture for sample points. Produces delineation maps distinguishing mapped from field-verified boundaries and stores the determination trail for permit review. Concept reference: US National Wetlands Inventory data practice and delineation workflow standards.
- User problem: Wetland delineations mix desktop mapping and field determinations in separate documents, so reviewers cannot trace which conclusions rest on which evidence.
- Target user: wetland consultants, permit reviewers, environmental agency staff
- Dependencies: NWI-style wetland layers (concept); soil survey data; field form framework; parcel polygons
- Required components: evidence layer assembler; field sample point capture; delineation map generator; determination audit trail
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Environmental consultancies and permitting agencies pay to shorten permit cycles and survive challenge on delineation conclusions.
- Testing and validation: Assemble a synthetic delineation workspace with desktop and field evidence; verify sample point capture, distinction flags and audit trail export.

### J-046 - Wetland change accounting

- Description: Tracks wetland extent and class change over time from imagery classification and historical wetland maps, producing gain and loss ledgers by wetland type and catchment with causal context where identifiable (conversion, drying, restoration). Supports no-net-loss policy reporting and restoration program monitoring. Method follows standard image-based wetland change assessment practice.
- User problem: Regulators require wetland loss accounting, but change is measured inconsistently across programs and years.
- Target user: wetland regulators, restoration program managers, Ramsar-style reporting officers
- Dependencies: J-045; J-050; Sentinel-2; historical wetland maps
- Required components: wetland classification pipeline; change transition analyzer; loss ledger reports; restoration tracking module
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Regulatory agencies and mitigation banks pay for defensible, repeatable loss and restoration accounting.
- Testing and validation: Classify synthetic multi-date wetland scenes with known transitions; verify transition matrix accuracy and ledger totals.

### J-047 - Environmental compliance buffer enforcement

- Description: Generates and enforces environmental setback and buffer zones (riparian buffers, wetland buffers, sensitive receptor setbacks, habitat exclusions) against project footprints and activity records, flagging incursions automatically as footprints or rules change. Buffers carry rule citations and effective dates so enforcement reflects the regulation version in force at each event. Standard GIS buffer practice extended with rule versioning and incursion alerting.
- User problem: Buffer violations are found during manual checks after works have started, when rectification is expensive.
- Target user: compliance inspectors, permitting officers, construction environment managers
- Dependencies: J-038; J-045; rule version registry; footprint change tracker
- Required components: buffer rule engine; incursion detector; rule citation store; inspection task queue
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Regulators and project owners pay to catch incursions early and document compliance for enforcement defense.
- Testing and validation: Seed synthetic footprints with known incursions across rule versions; verify detection, citation accuracy and alert routing.

### J-048 - Citizen environmental observation intake

- Description: Accepts geolocated environmental observations from citizens (odor, noise, discoloration, illegal dumping, wildlife presence) through a structured form with photo capture, then runs automated plausibility triage: location validity, duplicate clustering, seasonal plausibility and reporter history, before routing accepted reports to the responsible inspection queue. Privacy controls separate public observation maps from reporter identity. Integrated triage-to-inspection routing for environmental complaints is not a standard GIS product capability.
- User problem: Agencies receive complaints by phone and email with unusable location information, and credible reports sit in inboxes while inspectors duplicate routes.
- Target user: environmental regulator duty officers, municipal environment departments, community liaison staff
- Dependencies: J-003; J-049; mobile form framework; duplicate clustering service
- Required components: public submission portal; photo and geolocation capture; triage scoring engine; inspection routing queue
- Provenance: proposed
- Complexity: medium
- Priority: P2
- Commercial potential: Municipalities and environment agencies pay to reduce complaint handling cost and prioritize inspections; public trust value is secondary but real.
- Testing and validation: Submit synthetic observation batches with seeded duplicates, implausible coordinates and spam; verify triage scores against hand-labeled expectations and routing correctness.

### J-049 - Environmental noise mapping

- Description: Produces strategic noise maps (road, rail, industrial, aircraft) using CNOSSOS-EU-style or ISO 9613-style propagation calculations over DEM and impedance assumptions, generating Lden and Lnight grids, contour bands and exposed population statistics. Supports scenario runs for mitigation options (barriers, speed limits, traffic reduction). Concept reference: CNOSSOS-EU directive practice, NoiseModelling open tooling, commercial suites like CadnaA.
- User problem: Noise action planning requires standardized exposure maps and population counts, but specialist acoustics suites are costly and disconnected from GIS data.
- Target user: noise action planners, municipal engineers, airport and rail noise officers
- Dependencies: CNOSSOS-EU methodology (concept); ISO 9613 propagation (concept); DEM; traffic flow data; population grid; NoiseModelling (open reference)
- Required components: source editor; propagation solver; contour band renderer; exposed population statistics
- Provenance: existing-industry
- Complexity: very-high
- Priority: P2
- Commercial potential: Municipalities and transport authorities pay because noise mapping is a regulatory obligation with defined report formats.
- Testing and validation: Reproduce NoiseModelling benchmark case results within tolerance; verify contour band geometry and population exposure arithmetic.

### J-050 - Land cover change accounting

- Description: Classifies land cover from imagery time series and computes from-to transition matrices over any period and reporting hierarchy, with class-specific confidence and stable-area checks. Produces national-to-parcel drilldown accounting, change hotspots and export of transition tables for greenhouse gas inventory and land accounting use. Standard practice across CORINE-style national programs and Google Earth Engine change studies.
- User problem: Land accounting teams produce different change numbers each cycle because classification and transition rules are rebuilt ad hoc.
- Target user: national land accountants, greenhouse gas inventory compilers, land use planners
- Dependencies: Sentinel-2; Landsat archives; random forest classifier; training data manager; PostGIS; Google Earth Engine or equivalent raster engine
- Required components: classification pipeline; transition matrix engine; confidence reporting; reporting hierarchy drilldown
- Provenance: existing-industry
- Complexity: very-high
- Priority: P0
- Commercial potential: National statistics and inventory programs pay because land transition tables feed treaty reporting and land policy evaluation.
- Testing and validation: Process benchmark multi-date imagery with known transitions; report classification accuracy, transition matrix reconciliation and stable-area consistency.

