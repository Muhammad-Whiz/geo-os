# Department K: Agriculture and Forestry

50 features (target 50).

### K-001 - Farm and field parcel register

- Description: Maintains the farm hierarchy (farm, field, sub-block, tunnel) with authoritative boundaries, cropping history, tenant and ownership links, and identifiers that flow through every downstream analysis. Boundaries support GNSS capture, heading-corrected headland driving and import from equipment displays. Concept reference: field record structures in Trimble Ag and John Deere Operations Center (integration concept).
- User problem: Fields are renamed and re-split each season in different systems, so yield, soil and prescription records stop matching each other across years.
- Target user: farm managers, agronomists, precision agriculture service providers
- Dependencies: GNSS boundary capture; PostGIS; ISOXML import; John Deere Operations Center API (integration concept); Trimble Ag file formats (concept)
- Required components: farm hierarchy editor; boundary version history; cropping history ledger; equipment display import adapters
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Farms and agronomy service providers pay because field identity is the join key for every paid analytics layer.
- Testing and validation: Create a farm hierarchy with split and merge events across seasons; verify history rollups and that downstream datasets join by stable field identifiers.

### K-002 - Management zone delineation from multi-layer clustering

- Description: Derives management zones by clustering multi-layer inputs (multi-year NDVI statistics, elevation and slope, soil test values, yield maps) using k-means or similar zone algorithms with user-controlled layer weights and zone count. Outputs zone polygons with per-zone statistics and quality checks for homogeneity and size constraints. Standard precision agriculture practice reflected in commercial zone tools and published management zone analysis workflows.
- User problem: Blanket field management wastes inputs and money because variability is real but zone maps are built ad hoc in different tools each season.
- Target user: precision agriculture specialists, agronomists, farm managers
- Dependencies: K-001; K-003; K-007; K-013; k-means clustering implementation
- Required components: layer stack assembler; zone clustering runner; homogeneity and size checks; zone statistics report
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Agronomy retailers and growers pay because zones are the basis for input savings and variable rate services sold per hectare.
- Testing and validation: Delineate zones on a benchmark field with known productivity structure; verify stability across years and within-zone variance reduction versus the unzoned field.

### K-003 - NDVI and crop health time series explorer

- Description: Provides per-field vegetation index time series (NDVI, NDRE, LAI proxies) from Sentinel-2 and Planet-style daily imagery with cloud masking, crop mask filtering and smoothing, plus intra-field variability maps for any date. Users replay seasons, compare fields or years and annotate anomalies for later reference. Concept reference: Sentinel Hub and Google Earth Engine based crop monitoring platforms.
- User problem: Scouts and agronomists get occasional single-date index images with no season context, so stress signals are read out of context.
- Target user: agronomists, crop scouts, growers, agronomy service desks
- Dependencies: Sentinel-2; Planet APIs; K-001; cloud masking pipeline; time-series database
- Required components: index computation pipeline; smoothing and gap fill service; field time series service; anomaly annotation store
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Agronomy platforms and growers pay for season-scale monitoring bundled with advisory services.
- Testing and validation: Compute index series for benchmark fields with known treatment differences; verify cloud mask behavior and that smoothing does not shift phenology dates beyond tolerance.

### K-004 - Vegetation health anomaly alerting

- Description: Continuously compares each field's latest index values against its own historical trajectory, phenological stage and neighboring field norms to raise anomaly alerts (drop, stagnation, divergence between zones) with suspected cause hints (water, nutrient, damage). Alerts carry confidence and evidence links to imagery and weather so scouts can prioritize field visits. Concept reference: crop monitoring alert features in commercial platforms.
- User problem: Yield loss from stress discovered late is unrecoverable, and scouts cannot watch every field every day.
- Target user: crop scouts, agronomists, farm managers, insurance inspectors
- Dependencies: K-003; K-006; weather data service; alert dispatch service
- Required components: baseline trajectory model; anomaly detector; cause hint rules; mobile alert routing
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Growers and agronomy providers pay because earlier detection converts directly to saved input or yield value.
- Testing and validation: Replay historical seasons with known stress events; measure alert lead time and false alarm rate versus naive threshold alerting.

### K-005 - Crop type classification and planted acreage mapping

- Description: Classifies crop type per parcel from multi-date imagery using trained classifiers with regional crop calendars, producing crop maps with confidence and per-parcel planted area. Supports season-normal training data libraries and semi-automatic verification from grower declarations. Concept reference: national crop mapping programs and commercial parcel-level crop classification.
- User problem: Programs need parcel-level crop identity for subsidy control, advisory targeting and market analysis, but manual surveys are slow and unverifiable.
- Target user: subsidy control officers, agricultural statisticians, agribusiness analysts
- Dependencies: Sentinel-2; K-001; K-040; random forest classifier; training data library
- Required components: multi-date feature assembler; classifier training service; parcel crop map publisher; declaration cross-check tool
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Government payment agencies and agribusiness pay for scalable crop identification with documented accuracy.
- Testing and validation: Validate classification against ground truth parcel records for held-out regions; report per-crop accuracy, confusion structure and area bias.

### K-006 - Growth stage and phenology tracking

- Description: Tracks crop development stage by combining thermal time (growing degree days from local weather), sowing date records and remote sensing phenology detection (greenup, peak, senescence) into stage estimates per field. Stage feeds irrigation scheduling, spray windows and alert context. Agronomic degree day models are standard; fused model and sensing stage tracking with per-field calibration is the hybrid layer.
- User problem: Stage-dependent decisions such as spray timing and irrigation start run off generic calendars that ignore actual sowing date and season weather.
- Target user: agronomists, farm managers, spray contractors
- Dependencies: K-001; K-003; weather station network; growing degree day models
- Required components: growing degree day calculator; phenology detection module; stage fusion model; stage-based task triggers
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: Growers and contractors pay because stage accuracy improves input timing; value is agronomic savings rather than new compliance.
- Testing and validation: Compare fused stage estimates against weekly field observations across seasons and crops; report stage error distribution and timing bias.

### K-007 - Yield monitor data import and normalization

- Description: Imports raw yield monitor files and CSV exports, applies moisture correction, delay and smoothing correction, removes known bad passes and aggregates to clean yield maps on field geometries. Normalization to standard moisture and units makes multi-year and multi-machine comparison valid. Concept reference: yield data cleaning practice in commercial farm software (John Deere Operations Center integration concept, SMS-style tools).
- User problem: Raw yield maps contain header errors, delays and moisture noise that make comparisons across fields and years misleading.
- Target user: precision agriculture specialists, farm analysts, agronomists
- Dependencies: K-001; yield monitor file parsers; moisture normalization rules; GPS delay correction
- Required components: yield file ingestion adapters; delay and overlap correction; moisture standardization; clean yield map publisher
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Growers and agronomy providers pay because trustworthy yield data underpins every variable rate and trial decision they sell.
- Testing and validation: Process synthetic harvest logs with seeded delay, overlap and moisture errors; verify corrections against hand-computed expected values.

### K-008 - Yield gap and profitability zone analysis

- Description: Combines cleaned multi-year yield maps with input cost records to compute per-zone gross margin and yield stability, distinguishing consistently underperforming zones (fixable constraints) from unstable ones (risk). Generates investigation priority lists linking low-margin zones to soil, drainage or management causes. Yield stability mapping exists in research and partial commercial tools; integrated margin-based zone triage is the hybrid layer.
- User problem: Growers see low-yield patches every year but cannot tell which ones justify spending on diagnosis versus accepting as fixed constraints.
- Target user: farm business analysts, agronomists, farm managers
- Dependencies: K-007; K-002; K-013; cost record import
- Required components: multi-year yield stack builder; stability classifier; margin calculator; investigation priority report
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: Farm consultancies and lenders pay for margin-based diagnostics that direct capital to fields with recoverable value.
- Testing and validation: Apply to synthetic multi-year yields with seeded stable and unstable low zones; verify classification against known causes and margin arithmetic.

### K-009 - Variable rate prescription generation and export

- Description: Converts management zones or continuous maps into application prescriptions (seeding, nitrogen, lime, growth regulators) using agronomic rule sets and product constraints, then exports industry-standard files (ISOXML, shapefile) to equipment controllers. Includes prescription versioning, as-applied comparison and multi-product handling. Concept reference: variable rate workflows in Trimble Ag and John Deere Operations Center (integration concept).
- User problem: Prescriptions are rebuilt in controller-specific tools each season and never compared to what was actually applied.
- Target user: precision agriculture specialists, agronomists, machinery operators
- Dependencies: K-002; K-007; K-010; ISOXML export library; shapefile export
- Required components: rule set editor; prescription generator; ISOXML and shapefile exporter; as-applied comparison report
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Agronomy retailers bill variable rate services per hectare; growers pay through input savings verified against as-applied maps.
- Testing and validation: Round-trip prescriptions through a synthetic ISOXML controller simulator; verify rate maps match prescriptions and comparison reports reconcile.

### K-010 - As-applied and machinery telematics ingestion

- Description: Ingests as-applied logs, task data and machine telematics positions (through ISOXML and vendor API integration concepts) to map what was actually applied and where machines operated. Powers coverage maps, double-application detection and work verification against task orders. Concept reference: John Deere Operations Center and Trimble ag data integration concepts.
- User problem: What was actually applied differs from prescriptions due to overlap, skips and controller faults, and nobody verifies until yield surprises appear.
- Target user: farm managers, machinery coordinators, agricultural service providers
- Dependencies: K-001; ISOXML parsers; vendor telematics APIs (integration concept)
- Required components: telematics ingestion service; coverage map engine; overlap and skip detector; task verification reports
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Farms and custom operators pay for verification that contracted work was done correctly; service providers pay to prove job quality.
- Testing and validation: Simulate as-applied logs with seeded overlaps and skips; verify detection, coverage percentages and task completion flags.

### K-011 - On-farm trial and check strip analysis

- Description: Designs and analyzes replicated field trials (check strips, split-field, randomized block layouts) with geolocated treatment polygons and harvest-based analysis that compares treatment effects using yield data while controlling for spatial covariates. Produces treatment effect estimates with uncertainty and exportable trial summaries. On-farm trial analysis exists in commercial and research tools; the geospatial-native workflow with covariate control is the hybrid layer.
- User problem: Product trials on farms are judged by eyeballing yield maps, and dealer recommendations rest on uncontrolled comparisons.
- Target user: agronomists, product trial coordinators, farm managers
- Dependencies: K-007; K-002; treatment polygon editor; R statistical stack
- Required components: trial design editor; treatment assignment map; spatial covariate adjustment analysis; effect estimate reports
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Agronomy retailers and input manufacturers pay for credible trial evidence; growers pay to verify claims before adopting.
- Testing and validation: Analyze synthetic trials with known treatment effects and spatial gradients; verify unbiased effect recovery versus naive map comparison.

### K-012 - Soil sampling plan design

- Description: Designs soil sampling plans by grid (regular or hexagonal) or management-zone stratification, with per-point georeference files for navigation, depth protocol and composite rules, plus resample tracking so repeat rounds hit the same locations. Concept reference: soil sampling workflows in Trimble Ag and agronomy service tools.
- User problem: Sampling plans are drawn freehand, so later rounds cannot be compared to earlier ones and results mislead fertilizer decisions.
- Target user: soil samplers, agronomists, laboratory service coordinators
- Dependencies: K-002; K-001; GNSS navigation export
- Required components: grid and zone sample designer; navigation export files; composite rule editor; resample alignment registry
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Agronomy retailers pay because sampling programs drive soil test and fertilizer sales; consistency is their quality bar.
- Testing and validation: Generate grid and zone plans with constraints; verify point counts, spacing statistics and that resample exports align exactly to round-one coordinates.

### K-013 - Soil fertility interpolation mapping

- Description: Interpolates soil test results (pH, phosphorus, potassium, magnesium, organic matter) into continuous maps with IDW and kriging options and per-field nutrient requirement calculations against crop targets and soil class. Flags extrapolation zones and test staleness by sample age. Standard agronomy practice; concept references in commercial soil mapping tools.
- User problem: Fertilizer plans are written from point averages, over-applying where fertility is high and under-applying where it is low.
- Target user: agronomists, soil fertility specialists, lime and fertilizer planners
- Dependencies: K-012; lab result import; K-002; kriging/IDW implementation
- Required components: lab import validator; interpolation engine; nutrient requirement calculator; test staleness flags
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Retailers and growers pay through optimized fertilizer and lime spend; maps justify variable rate services.
- Testing and validation: Cross-validate interpolated maps on held-out sample points; report RMSE per nutrient and verify requirement calculations against reference tables.

### K-014 - Digital soil mapping from covariates

- Description: Builds soil property and class maps from environmental covariates (DEM derivatives, imagery, climate, geology) using SCORPAN-style digital soil mapping with limited field samples, delivering baseline maps where sampling density is too low for interpolation. Produces uncertainty estimates and sample recommendations where model disagreement is highest. Concept reference: SoilGrids methodology and digital soil mapping literature.
- User problem: Large estates and regions lack dense soil data, and traditional soil maps are too coarse for field-scale decisions.
- Target user: soil scientists, land resource surveyors, carbon program teams
- Dependencies: DEM derivatives; Sentinel-2; SoilGrids (reference); K-015; quantile random forest
- Required components: covariate stack builder; digital soil mapping training pipeline; uncertainty map generator; sample recommendation module
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Soil survey agencies and carbon projects pay for baseline mapping ahead of expensive sampling campaigns.
- Testing and validation: Validate predicted properties against independent profile data; report accuracy metrics and calibration of uncertainty intervals.

### K-015 - Reference soil database integration

- Description: Integrates public soil survey data (SSURGO-style map units, SoilGrids property layers, national soil profile archives) with on-farm maps, exposing soil class, drainage class, rooting depth and available water capacity per field. Provides harmonization of map unit naming and translation to agronomic interpretation tables. Concept reference: USDA NRCS SSURGO and ISRIC SoilGrids services.
- User problem: Public soil data arrive in specialist formats with map unit jargon, so agronomists ignore information that would change drainage, variety and irrigation decisions.
- Target user: agronomists, soil surveyors, land valuers
- Dependencies: SSURGO-style services (concept); SoilGrids; K-001; interpretation table editor
- Required components: soil data harvester; map unit translator; field soil profile views; interpretation table editor
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Consultancies and agencies pay for soil context that improves advice quality; low incremental cost, bundled value.
- Testing and validation: Harvest reference data for benchmark areas; verify map unit joins, translation outputs and available water capacity computations against source documentation.

### K-016 - Soil organic carbon baseline and change tracking

- Description: Establishes field-level soil organic carbon baselines from sampling programs and digital soil mapping, then tracks change through repeat sampling rounds with proper pairing statistics and zone stratification, supporting carbon program participation and regenerative practice reporting. Measurement protocols are established in soil carbon programs; integrated spatial baseline-to-change tracking with program-ready reporting is the hybrid layer.
- User problem: Soil carbon programs require defensible change evidence, but farms lack organized baseline sampling and lose eligibility through poor records.
- Target user: soil carbon project developers, regenerative program managers, agronomists
- Dependencies: K-014; K-002; K-012; SOC lab protocol templates
- Required components: baseline sampling planner; paired round statistics engine; SOC change reports; program export formats
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Carbon program aggregators and growers share payments tied to verified change; reporting quality decides eligibility.
- Testing and validation: Simulate paired sampling rounds with known SOC deltas and noise; verify change detection power calculations and report correctness.

### K-017 - Field trafficability nowcasting

- Description: Predicts field trafficability over coming days by combining soil moisture models, soil class sensitivity, weather forecasts and machine load limits, producing go/no-go maps for field operations per soil type and machine class. Outputs confidence and the evidence chain (which moisture estimate, which threshold) so decisions remain reviewable. Operational trafficability nowcasts of this integrated kind are research-stage and not standard commercial products.
- User problem: Machinery schedules sink into wet fields causing compaction damage and stuck machines, because trafficability is judged by feel each morning.
- Target user: farm managers, contractors scheduling crews, soil physicists advising farms
- Dependencies: K-015; K-018; weather forecast service; soil moisture model
- Required components: soil moisture model runner; trafficability threshold editor; forecast fusion module; go/no-go map service
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Contractors and large farms pay to protect soil assets and avoid schedule losses; compaction damage is a durable cost.
- Testing and validation: Backtest against seasons of recorded field condition observations; measure hit rate of no-go predictions against documented stuck-machine and rutting events.

### K-018 - Crop water use estimation from weather and ET

- Description: Computes reference evapotranspiration (Penman-Monteith) from weather data and derives crop water use through stage-based coefficients per field and crop, producing daily and seasonal water demand series. Handles local calibration of coefficients and data gaps with documented defaults. Standard irrigation science following FAO Irrigation and Drainage Paper 56 methodology.
- User problem: Irrigation plans rely on rough evaporation pan guesses or generic tables, over- and under-watering fields through the season.
- Target user: irrigation managers, water resource officers, agronomists
- Dependencies: weather station network; K-001; K-006; FAO Irrigation and Drainage Paper 56 (method reference)
- Required components: ET computation engine; crop coefficient library; water demand series generator; data gap handling rules
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Irrigators pay through water and energy savings; water agencies pay for basin-scale demand estimates.
- Testing and validation: Verify reference ET computations against FAO-56 reference calculations for benchmark climates; check crop demand series against published examples.

### K-019 - Irrigation scheduling decision support

- Description: Combines soil water holding capacity (from soil data), current soil moisture probes, crop water use and rainfall records to recommend irrigation events per field with amounts and timing windows, respecting allocation limits and system capacity. Maintains a water balance ledger per field that auditors and water regulators can inspect. Concept reference: scheduling logic in commercial irrigation management platforms.
- User problem: Irrigators apply fixed schedules that waste water and energy or stress crops, with no defensible record when allocations are questioned.
- Target user: irrigation managers, water allocation officers, agronomists
- Dependencies: K-018; K-015; K-020; soil moisture probe network; rainfall records
- Required components: soil water balance engine; probe integration module; recommendation generator; allocation tracking ledger
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Irrigators and water utilities pay for reduced water use and compliance-ready allocation records.
- Testing and validation: Simulate seasons with synthetic weather and probe data; verify water balance closure, recommendation timing versus stress thresholds, and ledger completeness.

### K-020 - Irrigation system layout and hydraulic inventory mapping

- Description: Maps irrigation infrastructure (center pivots with span geometry, drip laterals, hose reels, pump stations, hydrants and mains) with attributes for capacity, age and maintenance state, enabling coverage analysis per field and water accounting by system. Supports layout edits when systems are rebuilt, with history retained. Standard GIS asset practice applied to irrigation; concept references in irrigation district GIS.
- User problem: Irrigation assets are recorded on paper or CAD disconnected from fields, so system capacity and maintenance status never inform scheduling decisions.
- Target user: irrigation scheme managers, farm infrastructure staff, water district engineers
- Dependencies: K-001; K-018; PostGIS; DXF import
- Required components: asset editors (pivot, lateral, pump); per-field coverage analysis; maintenance state tracking; water accounting by system
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Irrigation schemes and large farms pay to manage capital maintenance; districts pay for allocation accounting.
- Testing and validation: Map synthetic pivot and drip systems; verify span geometry rendering, per-field coverage joins and capacity queries against hand calculations.

### K-021 - Field water stress nowcasting from probe-satellite fusion

- Description: Fuses in-field soil moisture probes and canopy temperature or vegetation index signals from imagery into daily field-scale water stress nowcasts with short-horizon forecasts, weighted by probe density and recent agreement. Outputs stress maps, probe drift alerts and irrigation trigger flags. Integrated stress nowcasting with automatic probe calibration tracking is not standard in commercial irrigation tools.
- User problem: Probe networks are sparse and satellite indices lag or saturate, so stress is confirmed only after visible damage in high-value crops.
- Target user: orchard, vineyard and vegetable irrigators, agronomists, water managers
- Dependencies: K-018; K-003; K-020; soil moisture probes; fusion weighting model
- Required components: probe ingestion module; satellite stress index service; fusion weighting model; trigger rule engine
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Orchard and vineyard operators pay to protect quality-dependent yield; water savings are secondary to quality protection.
- Testing and validation: Backtest against seasons with probe networks and documented stress events; measure stress detection lead time and false alarms versus single-source baselines.

### K-022 - Forest stand delineation and type mapping

- Description: Delineates forest stands from imagery, LiDAR structure and existing inventory layers, attributing dominant species mix, age class, stocking and site quality estimates per stand with editing tools for forester review. Maintains stand boundaries as versioned working units for planning and harvest scheduling. Concept reference: stand delineation practice in commercial forestry GIS and national forest inventories.
- User problem: Stand maps are outdated hand-digitized layers, so harvest planning and inventory statistics rest on stale boundaries.
- Target user: foresters, forest planners, inventory analysts
- Dependencies: Sentinel-2; LiDAR DSM/DTM; K-025; K-031; segmentation tools
- Required components: stand segmentation pipeline; attribution editors; versioned stand registry; statistics rollups
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Forest owners, timber companies and public forest agencies pay because stand data drives harvest, certification and valuation.
- Testing and validation: Delineate stands for benchmark forest estates; measure boundary agreement with forester-digitized references and attribution accuracy on known stands.

### K-023 - Forest inventory plot design and cruise data management

- Description: Designs inventory plot layouts (systematic, stratified by stand), exports plot navigation files, and manages cruise measurements (species, DBH, height, quality) with per-plot QA and expansion to per-hectare estimates. Supports prism and fixed-area plot method configuration and re-measurement scheduling. Concept reference: National Forest Inventory plot methods and cruise software practice.
- User problem: Cruise data live in spreadsheets and paper forms, and expansion factors are applied inconsistently between crews and years.
- Target user: inventory foresters, timber cruisers, forest biometricians
- Dependencies: K-022; plot navigation export; mobile cruise form framework
- Required components: plot design module; navigation file exporter; measurement QA engine; expansion and estimate calculator
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Forest managers and buyers pay because cruise accuracy sets transaction confidence in timber valuation.
- Testing and validation: Process synthetic cruise datasets with seeded measurement errors; verify QA catch, expansion arithmetic and estimate confidence intervals.

### K-024 - Stand volume, stocking and site index computation

- Description: Converts cruise measurements into stand-level volume, basal area, stocking percent and site index using species volume equations and site curves, with thinning history adjustments. Outputs feed harvest scheduling, growth projection inputs and certification reporting. Standard forestry biometrics; concept references in forest inventory software.
- User problem: Volume calculations are redone in spreadsheets per crew with different equations, so stand valuations are inconsistent.
- Target user: forest biometricians, timber valuers, harvest planners
- Dependencies: K-023; species volume equation library; site index curves
- Required components: volume equation engine; stocking calculator; site index fitter; valuation export tables
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Timber owners and buyers pay for consistent, auditable valuation inputs.
- Testing and validation: Compute volumes for benchmark plots against published equation results; verify stocking arithmetic and site index fitting on known datasets.

### K-025 - LiDAR canopy height and forest attribute mapping

- Description: Produces canopy height models and wall-to-wall forest attribute maps (height, cover, biomass proxies) from airborne or spaceborne LiDAR calibrated with field plots, using area-based approaches and per-pixel products. Supports stratification for inventory intensification and monitoring. Concept reference: area-based LiDAR inventory methods used in national forest programs.
- User problem: Field-only inventory cannot cover large estates at needed frequency, and LiDAR processing is outsourced without calibration transparency.
- Target user: forest inventory teams, forest carbon projects, land managers
- Dependencies: LiDAR point clouds (PDAL); K-023; area-based regression models; K-022
- Required components: point cloud processing pipeline (PDAL); area-based attribute models; plot calibration module; attribute map publisher
- Provenance: existing-industry
- Complexity: very-high
- Priority: P1
- Commercial potential: Inventory agencies and carbon projects pay because wall-to-wall attributes multiply the value of sparse plots.
- Testing and validation: Calibrate on benchmark LiDAR and plot datasets with published results; report R-squared, RMSE and bias per attribute against reference studies.

### K-026 - Individual tree crown delineation

- Description: Segments individual tree crowns from high-resolution imagery, LiDAR or drone data, estimating per-tree positions, heights and crown widths, with optional species labeling from imagery or hyperspectral inputs. Outputs feed orchard and tree registers, selective harvest marking and urban forest studies. Crown delineation methods exist in research and some commercial tools; a robust multi-source operational workflow with per-tree register linkage is the hybrid layer.
- User problem: Per-tree decisions such as selective thinning, orchard replacement and heritage tree care need tree-level geography that stand maps cannot provide.
- Target user: orchard managers, urban foresters, selective harvesting planners
- Dependencies: K-025; K-047; high resolution imagery; segmentation models
- Required components: crown segmentation pipeline; per-tree attribute estimator; species labeling module; tree register linker
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Orchards, municipalities and high-value timber operations pay for tree-level management granularity.
- Testing and validation: Evaluate crown segmentation against manually annotated reference crowns; report detection F1 score, height error and omission and commission rates by density class.

### K-027 - Harvest cut block tracking and compliance mapping

- Description: Manages cut block lifecycle (planned, approved, active, complete) with boundary versions, harvest progress mapping from GNSS and imagery, and compliance checks against permit conditions, buffer exclusions and seasonal restrictions. Produces completion records with evidence for regulatory reporting. Concept reference: harvest compliance workflows in forestry management systems; buffer rule logic complements J-047.
- User problem: Harvest compliance is tracked in documents while boundaries drift, and buffer or permit breaches surface only at audit.
- Target user: harvest managers, compliance foresters, regulators
- Dependencies: K-022; J-047; GNSS progress logs; permit condition registry
- Required components: block lifecycle registry; progress mapping service; condition checker; completion evidence packs
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Forest companies and regulators pay because compliance evidence protects certifications and avoids penalties.
- Testing and validation: Simulate block harvest with seeded buffer incursions and boundary edits; verify condition checks, progress percentages and evidence pack completeness.

### K-028 - Forest disturbance change detection

- Description: Detects and classifies forest disturbances (harvest, fire, windthrow, insect mortality, drought decline) from dense imagery time series, distinguishing gradual decline from abrupt loss, with attribution confidence. Outputs feed annual reporting, salvage planning and forest health monitoring. Concept reference: time-series change detection practice in Google Earth Engine monitoring and Global Forest Watch loss data concepts.
- User problem: Between inventory cycles, disturbances accumulate unseen, and annual loss products arrive too late for operational salvage and health response.
- Target user: forest health officers, forest planners, certification auditors
- Dependencies: Sentinel-2; K-022; K-032; time-series change algorithms; Google Earth Engine or equivalent raster engine
- Required components: time-series disturbance detector; attribution classifier; disturbance registry; annual report exporter
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Forest owners and agencies pay to catch disturbances early for salvage value and health management.
- Testing and validation: Validate detection against known disturbance records (harvest dates, fire perimeters); report detection latency and attribution accuracy.

### K-029 - Silviculture and replanting progress monitoring

- Description: Tracks regeneration and silviculture treatments (planting, pre-commercial thinning, pruning, fertilization) against prescription by combining treatment records, imagery signals of seedling establishment and sample plot survival surveys. Produces per-block treatment status and establishment success scoring feeding rotation management. Concept reference: silviculture tracking in forest management systems.
- User problem: Replanting success is assumed rather than measured, so failed regeneration is discovered late and rotations slip.
- Target user: silviculture foresters, nursery planners, certification auditors
- Dependencies: K-027; K-003; establishment survey forms
- Required components: treatment record registry; establishment signal analysis; survival plot integration; block status dashboard
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Forest owners pay to protect rotation timelines; certification schemes reward documented establishment.
- Testing and validation: Track synthetic blocks with known establishment outcomes; verify status transitions and success scoring against ground survey records.

### K-030 - Forest road and skid trail planning

- Description: Plans forest road and skid trail networks using least-cost path analysis over slope, soil sensitivity, stream crossings and haul cost objectives, with construction cost estimation and environmental constraint avoidance (riparian exclusions, erosion risk). Compares network alternatives with coverage and impact tradeoffs. Concept reference: road network planning tools in forestry GIS.
- User problem: Road layouts are designed by experience, leaving expensive networks that cross erodible ground and miss timber access.
- Target user: operations foresters, road engineers, certification auditors
- Dependencies: DEM; K-022; soil sensitivity layers; least-cost path algorithms
- Required components: cost surface builder; network alternative generator; crossing and constraint checker; cost estimate reports
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Forest operators pay because road capital is a dominant cost and misplacement creates lasting environmental liabilities.
- Testing and validation: Generate network alternatives on benchmark terrain; verify constraint avoidance, coverage statistics and cost estimate sanity against reference designs.

### K-031 - Tree species distribution mapping

- Description: Maps tree species composition and distribution from multi-season imagery, hyperspectral or LiDAR-derived structural cues where available, calibrated with inventory plots, producing species share maps per stand and regional distribution summaries. Handles mixed stands with proportion estimates and confidence. Concept reference: national species mapping programs and operational remote sensing species classification.
- User problem: Species composition maps rest on sparse inventory plots, yet species drives valuation, ecology and pest vulnerability.
- Target user: inventory foresters, ecologists, timber valuation teams
- Dependencies: K-022; K-023; Sentinel-2; random forest classifier
- Required components: seasonal feature stack; species classifier; proportion estimation module; confidence maps
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Forest owners and agencies pay for species layers that improve valuation and pest response planning.
- Testing and validation: Validate species maps against independent plot records; report per-species accuracy and mixed-stand proportion error.

### K-032 - Forest pest and disease susceptibility mapping

- Description: Maps stand susceptibility to major pest and disease agents (bark beetle style systems) by combining species composition, stand age and density, drought stress indicators, wind exposure and proximity to prior outbreak cores, producing risk tiers with recommended surveillance and treatment priorities. Susceptibility frameworks exist in forest health literature and agency tools; dynamic remote-sensing stress inputs with a tier workflow is the hybrid layer.
- User problem: Outbreaks expand while managers lack a current risk map, so sanitation efforts lag behind beetle or pathogen fronts.
- Target user: forest health officers, state forest services, plantation managers
- Dependencies: K-031; K-028; drought indicator layers (J-032); outbreak history registry
- Required components: susceptibility model; risk tier renderer; surveillance priority generator; treatment tracking link
- Provenance: hybrid
- Complexity: high
- Priority: P1
- Commercial potential: Public forest services and large plantation owners pay to concentrate sanitation and surveillance where risk is highest.
- Testing and validation: Backtest susceptibility tiers against historical outbreak records; report outbreak occurrence rates by tier and tier stability across years.

### K-033 - Crop pest and disease scouting hotspot mapping

- Description: Maps scouting observations (pest counts, disease incidence, beneficials) from mobile scouting forms onto field zones, producing hotspot maps, incidence trends and treatment threshold flags per zone. Links observations to weather windows and treatment records for efficacy review. Concept reference: scouting modules in farm management platforms (AgWorld integration concept).
- User problem: Scouting notes are scattered across phones and PDFs, so hotspots and repeat infestations never aggregate into field intelligence.
- Target user: crop scouts, agronomists, integrated pest management coordinators
- Dependencies: K-002; K-041; mobile scouting form framework; treatment threshold tables
- Required components: observation mapper; hotspot analyzer; threshold flag engine; efficacy review reports
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Agronomy providers and growers pay through targeted treatment savings and integrated pest management documentation.
- Testing and validation: Ingest synthetic scouting rounds with seeded hotspots; verify hotspot maps, threshold flags and treatment efficacy aggregation.

### K-034 - Crowdsourced scouting observation intake with validation

- Description: Lets trained community scouts and growers submit structured pest, disease and crop condition observations with photos, then validates them through pest plausibility scoring, image quality checks, duplicate clustering and reporter reliability weighting before promoting accepted records into the scouting map. Accepted observations carry validation status visible to agronomists using them. A validated crowdsourced scouting pipeline integrated with field zoning is not a standard commercial capability.
- User problem: Agronomy desks cannot scale human scouting across thousands of smallholder or cooperative fields, and unvalidated crowdsourced reports are unusable for advice.
- Target user: cooperative agronomists, extension officers, smallholder program staff
- Dependencies: K-033; K-003; image plausibility models; duplicate clustering service
- Required components: submission portal; plausibility scoring engine; duplicate clustering service; reliability-weighted promotion queue
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Development programs, cooperatives and input companies pay to extend advisory coverage at low marginal cost per field.
- Testing and validation: Submit synthetic observation batches with seeded errors and duplicates; measure validation precision and the effect of reliability weighting on accepted-record accuracy.

### K-035 - Agricultural zoning overlay records and compliance checking

- Description: Maintains agricultural zoning overlays (farmland preservation zones, right-to-farm areas, protected cropping allowances, non-agricultural use restrictions) as versioned rule layers with effective dates, and checks proposed land uses, subdivisions or structures against them with documented determinations. Includes boundary change tracking when rezonings occur. Standard GIS regulatory practice applied to agriculture.
- User problem: Zoning compliance checks rely on reading current paper schedules, and disputes arise over which rule version applied at decision time.
- Target user: county planners, agricultural land officers, farm law advisors
- Dependencies: K-001; rule version registry; cadastral parcel reference (external)
- Required components: overlay layer registry; determination workflow; rule citation engine; rezoning history tracking
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Local governments pay for defensible determinations; farms pay consultants who use the tool to secure approvals.
- Testing and validation: Check synthetic proposals against versioned overlays with seeded rezoning events; verify rule citations and determination reproducibility.

### K-036 - Farmland capability classification mapping

- Description: Maps agricultural land capability (prime farmland status, land capability classes, soil-based cropping limitations) by combining soil survey attributes, slope, climate limitations and stoniness, with district-level summaries for land use planning. Supports policy screens that protect high-capability farmland from conversion. Concept reference: USDA land capability classification and national farmland classification practice.
- User problem: Farmland protection decisions lack a consistent capability evidence base, so high-grade land is rezoned without documented tradeoffs.
- Target user: land use planners, agricultural policy officers, land valuers
- Dependencies: K-015; DEM; climate limitation layers; USDA land capability classification (method reference)
- Required components: capability rule engine; class map generator; district summary reports; conversion impact screening
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Governments and planning consultancies pay because capability evidence shapes zoning policy and compensation cases.
- Testing and validation: Compute capability classes for benchmark areas against official published classifications; verify rule application and summary arithmetic.

### K-037 - Weighted overlay land suitability evaluation

- Description: Evaluates land suitability for specified crops and land uses using FAO-framework weighted overlay of climatic, soil, terrain and water factors with factor rating tables, producing suitability classes (highly suitable to not suitable) with limitation diagnostics naming the binding constraints. Supports multi-crop comparison and sensitivity testing of factor weights. Concept reference: FAO land evaluation framework and ArcGIS Pro weighted overlay practice.
- User problem: Investors and planners assess crop suitability with intuition, missing binding limitations such as rooting depth, drainage or frost until after planting failures.
- Target user: agronomic consultants, investment analysts, land planners
- Dependencies: K-015; K-036; climate normals layers; weighted overlay engine; FAO land evaluation framework (method reference)
- Required components: factor rating table editor; overlay computation engine; limitation diagnostics; multi-crop comparison reports
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Agribusiness investors and development programs pay to de-risk crop siting decisions.
- Testing and validation: Reproduce FAO worked suitability examples within tolerance; verify limitation diagnostics identify seeded binding constraints.

### K-038 - Crop rotation and enterprise scenario optimizer

- Description: Evaluates crop rotation plans across field groups under agronomic constraints (disease break rules, soil fertility dynamics, labor and machinery windows, contract commitments) and market price scenarios, ranking rotations by expected margin and risk with spatially explicit field-by-field plans. Explicitly exposes assumptions and constraint sources rather than black-box optimization. Integrated spatial rotation planning with constraint transparency is not a standard commercial product capability.
- User problem: Rotation decisions are made from experience and last year's prices, locking farms into disease and fertility problems that cost yield later.
- Target user: farm business managers, agronomy consultants, cooperative planners
- Dependencies: K-001; K-037; K-033; price scenario inputs; constraint solver
- Required components: rotation constraint editor; scenario ranking engine; field plan calendar output; assumption exposure panel
- Provenance: proposed
- Complexity: very-high
- Priority: P2
- Commercial potential: Large arable farms and consultancies pay for rotation planning that quantifies margin and risk tradeoffs across seasons.
- Testing and validation: Run synthetic farm scenarios with known optimal rotations under seeded constraints; verify ranking correctness and that outputs respect all stated constraints.

### K-039 - Cover crop and intercropping spatial planner

- Description: Plans cover crop species mixes and intercropping arrangements field-by-field, accounting for nitrogen credit estimates to following crops, erosion protection on vulnerable slopes, biomass targets and termination windows by species and zone. Produces seed mixes per zone, spatial planting plans and expected nitrogen credit maps that flow into fertilizer plans. Spatially explicit cover crop planning with nitrogen credit integration is not standard in commercial tools.
- User problem: Cover crop decisions ignore field variability and nitrogen credits, so mixes underperform and fertilizer reductions never materialize.
- Target user: agronomists, regenerative program managers, soil conservation staff
- Dependencies: K-002; K-013; K-009; cover crop species trait database
- Required components: species selection engine; nitrogen credit estimator; termination window calculator; zone seed mix export
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Growers in incentive programs and supply chain sustainability schemes pay because cover crop performance affects payments.
- Testing and validation: Plan synthetic rotations with cover crops; verify nitrogen credit arithmetic against published credits by species and that zone assignments respect slope constraints.

### K-040 - Crop calendar and sowing window planning

- Description: Generates crop calendars per field combining crop-specific sowing windows, variety maturity classes, local climate probabilities (frost dates, rainfall onset) and soil trafficability constraints, with alerts when operations fall outside optimal windows. Maintains multi-year actual dates to improve future window estimates for each farm. Concept reference: FAO agro-ecological zoning crop calendar concepts and farm planning tools.
- User problem: Sowing and harvest planning follows habit while seasonal shifts push operations outside viable windows unnoticed until yield suffers.
- Target user: farm managers, agronomists, contractors planning capacity
- Dependencies: K-001; K-006; K-017; climate probability layers; FAO agro-ecological zoning (concept reference)
- Required components: window computation engine; climate probability service; actual date ledger; window breach alerts
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Farms and contractors pay because window discipline affects yield and equipment utilization across many clients.
- Testing and validation: Compute windows for benchmark climates against published agronomic windows; verify breach alerts on seeded late operations.

### K-041 - Field activity logging and season operation schedule

- Description: Logs every field operation (tillage, spraying, fertilizing, irrigation, scouting, harvest) with date, operator, product, rate and equipment against field and task records, and schedules upcoming work by crop calendar, stage triggers and resource availability. Produces complete operation history per field for audits, warranties and residue intervals. Concept reference: farm management record systems (AgWorld integration concept, Trimble Ag practice).
- User problem: Operation histories are scattered across notebooks and text messages, so residue intervals, warranty claims and audits rely on memory.
- Target user: farm managers, agronomists, food safety auditors
- Dependencies: K-001; K-040; K-010; resource calendar; mobile logging app
- Required components: operation log engine; schedule planner; residue interval checker; audit history export
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Farms pay because records underpin certification, audits and insurance; service providers pay for shared visibility with clients.
- Testing and validation: Log synthetic season operations with seeded conflicts (residue breaches, double bookings); verify schedule flags and audit exports.

### K-042 - Crop damage event assessment mapping

- Description: Maps damage events (hail, flood, wind, drought, frost, wildlife) by combining event footprints, affected field polygons, damage severity sampling and imagery evidence into per-parcel damage assessments with before and after imagery and yield impact estimates where data allows. Produces consistent, time-stamped damage records across many affected farms. Concept reference: agricultural damage assessment practice after disasters.
- User problem: After widespread damage events, assessments are improvised per farm, delaying relief and creating inconsistent claim evidence.
- Target user: insurance adjusters, government disaster assessors, grower associations
- Dependencies: K-001; K-003; event footprint data; severity sampling forms
- Required components: event registry; affected parcel analyzer; severity sampling module; damage report generator
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Insurers and government programs pay because consistent damage mapping reduces claim disputes and processing cost.
- Testing and validation: Simulate damage events over seeded parcels with known severity; verify footprint intersection, severity aggregation and report reproducibility.

### K-043 - Crop insurance claim and acreage certification mapping package

- Description: Assembles insurance-ready mapping packages: planted acreage certification maps with crop and planting date evidence, damage extent summaries, operation history extracts and imagery chronologies, formatted for adjuster review and program compliance. Tracks package versions as claims evolve. Concept reference: acreage and claim documentation workflows in insurance systems using imagery-based verification practice.
- User problem: Claim files miss maps and dated evidence that adjusters request, causing repeated information rounds and delayed payments.
- Target user: growers, insurance agents, adjusters
- Dependencies: K-042; K-041; K-005; package export templates
- Required components: package assembler; imagery chronology generator; acreage certification maps; version tracking
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Insurers pay for faster claim settlement; growers indirectly benefit through premium service tiers.
- Testing and validation: Assemble synthetic claim packages with seeded revisions; verify completeness against checklist, version diffs and export integrity.

### K-044 - Wildfire fuel load and fire risk mapping

- Description: Maps fuel loads and fire behavior risk by combining vegetation type and structure (from imagery and LiDAR), fuel model assignment, dead fuel moisture scenarios, slope and weather inputs into risk surfaces and behavior proxies (spread direction, intensity classes) for estate-level planning. Supports treatment prioritization by exposure of assets and timber. Concept reference: fuel mapping and fire behavior assessment practice in standard fire science frameworks.
- User problem: Forest estates cannot show where fuel reduction reduces risk most, so treatments follow road access rather than risk.
- Target user: forest fire planners, estate managers, public land agencies
- Dependencies: K-022; K-025; fuel model tables; DEM; weather scenario inputs
- Required components: fuel model assignment engine; risk surface computation; asset exposure overlay; treatment priority ranking
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Forest owners, insurers and public agencies pay because risk mapping drives treatment budgets and insurance terms.
- Testing and validation: Verify fuel assignment and risk computation on benchmark landscapes with published assessments; check behavior proxy plausibility against documented fire case studies.

### K-045 - Prescribed burn planning and burn unit management

- Description: Plans prescribed burns as burn units with prescription parameters (weather windows, fuel moisture limits, smoke sensitivity receptors), escape-containment boundaries and go/no-go checklists tied to live weather, then records execution and post-burn outcomes per unit. Maintains burn history for rotation planning of fuel reduction. Concept reference: prescribed burn planning workflows used by fire agencies.
- User problem: Burn plans live in documents while weather decisions are made by phone, and unit history needed for rotation is incomplete.
- Target user: burn bosses, forest managers, fire agency planners
- Dependencies: K-044; weather forecast service; smoke sensitivity layers; burn checklist engine
- Required components: burn unit registry; prescription window checker; containment boundary editor; burn history ledger
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Fire agencies and landowners pay for compliant, documented burn programs with defensible go/no-go records.
- Testing and validation: Simulate burn days with in-window and out-of-window weather; verify checklist gating, unit history updates and containment boundary exports.

### K-046 - Post-fire burn severity and salvage priority mapping

- Description: Maps burn severity from pre and post imagery differences (dNBR-style) calibrated with field assessment, classifies severity zones, and ranks salvage and rehabilitation priorities combining timber value, erosion risk and road access. Tracks recovery trajectories through multi-season vegetation index monitoring. Concept reference: standard dNBR burn severity assessment practice.
- User problem: Post-fire decisions on salvage and erosion control are rushed without severity evidence, wasting value and missing erosion control windows.
- Target user: forest managers, rehabilitation teams, insurance assessors
- Dependencies: Sentinel-2; K-044; field severity plots; K-030; dNBR method
- Required components: dNBR processing pipeline; severity calibration module; priority ranking engine; recovery monitoring series
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Timber owners and agencies pay because salvage value and erosion response are time-critical after fires.
- Testing and validation: Validate dNBR classifications against field severity plots on documented burns; verify ranking logic and recovery series trend computation.

### K-047 - Orchard and vineyard row and tree mapping

- Description: Maps orchard and vineyard infrastructure at row and tree level: row orientation and spacing, individual tree or vine positions from high-resolution imagery or LiDAR, missing or dead plant detection, block and variety boundaries, with trellis and irrigation line layers. Maintains per-tree registers supporting replant tracking and precise treatment zones. Concept reference: precision viticulture and orchard mapping practice in commercial tools.
- User problem: Per-tree operations such as replacement, treatment and harvest allocation run off aging hand maps that no longer match the orchard.
- Target user: orchard managers, viticulturists, farm mapping staff
- Dependencies: K-026; high resolution imagery; LiDAR (optional); block registry
- Required components: row extraction pipeline; per-tree register; missing plant detector; block and variety layer editors
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: High-value horticulture operators pay because tree-level accuracy enables replant economics and targeted treatment savings.
- Testing and validation: Map synthetic orchards with seeded missing trees; verify row geometry, per-tree counts, missing detection accuracy and register exports.

### K-048 - Vineyard block vigor and quality zoning

- Description: Partitions vineyard blocks into vigor and quality zones from multi-year vegetation indices, elevation and soil electrical conductivity data, linking harvest records and must quality parameters (where provided) to zones for harvest segregation and differential management. Produces zone-based picking plans with yield and quality targets. Standard precision viticulture practice.
- User problem: Uniform harvest ignores within-block quality variation, blending down premium fruit and missing quality-based contract targets.
- Target user: viticulturists, winemakers, vineyard managers
- Dependencies: K-002; K-003; K-047; harvest and must quality record import; soil EC data
- Required components: zone partitioning engine; quality linkage analysis; picking plan generator; season comparison reports
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Premium producers pay because zone-based segregation moves fruit to the right price tier with measurable quality uplift.
- Testing and validation: Zone benchmark vineyard blocks with known quality variation; verify zone stability across seasons and quality linkage statistics.

### K-049 - Grazing paddock rotation and stocking planning

- Description: Manages paddock inventories with area, pasture type and water points, plans grazing rotations with rest periods per paddock, tracks stock movement dates and computes stocking pressure and feed demand against forage estimates. Produces rotation calendars and movement maps for managers and auditors of grazing programs. Concept reference: rotational grazing planning in farm management tools and rangeland programs.
- User problem: Rotations are tracked on whiteboards, so rest periods shorten under pressure and paddock condition diverges without a documented cause.
- Target user: grazing managers, ranchers, extension officers
- Dependencies: K-001; K-050; water point layers; stock movement records
- Required components: paddock registry; rotation planner; stocking pressure calculator; movement history maps
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Ranches and grazing program participants pay because rotation discipline drives condition, carrying capacity and program eligibility.
- Testing and validation: Simulate grazing seasons with seeded movements; verify rest period accounting, pressure calculations and rotation calendar outputs.

### K-050 - Rangeland forage productivity monitoring

- Description: Monitors rangeland forage production and composition through annual vegetation cover and production estimates from imagery time series (Rangeland Analysis Platform-style annual cover products), with stocking rate guidance against estimated forage and long-term trend per pasture. Flags degradation signals (cover loss, annual invasion increase) for management response. Concept reference: Rangeland Analysis Platform style products and USDA rangeland monitoring practice.
- User problem: Stocking decisions rely on visual assessment of a few transects, so overstocking degrades pastures before trend data exist.
- Target user: rangeland managers, ranchers, conservation district staff
- Dependencies: Sentinel-2; Landsat archives; Rangeland Analysis Platform style annual cover products (concept); K-049
- Required components: annual cover estimation pipeline; forage-to-stocking calculator; trend dashboards; degradation flag rules
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Ranchers, land agencies and conservation programs pay for objective forage data that settle stocking disputes.
- Testing and validation: Compare estimated annual cover and production against ground transect data on benchmark rangelands; report bias and trend detection capability.

