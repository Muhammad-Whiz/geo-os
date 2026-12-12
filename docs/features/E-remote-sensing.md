# Department E: Remote Sensing

70 features (target 70).

### E-001 - Sentinel-1/2/3 imagery ingestion

- Description: Ingests Sentinel-1 SAR (GRD and SLC), Sentinel-2 MSI (L1C and L2A) and Sentinel-3 OLCI/SLSTR products from Copernicus access points, reading SAFE packaging, manifest metadata and GRIB or NetCDF payloads. Handles the MGRS tile structure of Sentinel-2 and the orbit and slice structure of Sentinel-1. SNAP and GDAL read these formats; the feature packages ingestion with metadata normalization into the platform inventory.
- User problem: Analysts waste hours unzipping SAFE packages and reconciling inconsistent band naming across missions before any analysis can start.
- Target user: remote sensing analysts, earth observation scientists, data engineers
- Dependencies: GDAL; STAC; E-006; E-007
- Required components: SAFE reader; product metadata normalizer; band name harmonization table; inventory writer
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Any team working with Copernicus data pays for friction-free ingestion; Sentinel data dominates European monitoring work.
- Testing and validation: Ingest sample SAFE packages for Sentinel-1 GRD, Sentinel-2 L1C and L2A and Sentinel-3, and verify band counts, wavelengths and footprint polygons against product specifications.

### E-002 - Landsat 8/9 ingestion

- Description: Ingests Landsat 8 and 9 Collection 2 products at Level 1 and Level 2, including MTL metadata, per-band radiometric offsets and the QA pixel and QA RADSAT bands. Reads both tar bundles and cloud-delivered GeoTIFF sets and maps Collection 2 level semantics into the inventory. USGS provides the data and GDAL reads the formats.
- User problem: Level-1 versus Level-2 semantics and QA band bit layouts confuse users who then misuse pixels in analysis.
- Target user: remote sensing analysts, land cover scientists
- Dependencies: GDAL; E-006; E-007; STAC
- Required components: MTL parser; band and QA mapper; collection level normalizer; inventory writer
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Landsat is the backbone of long-term land monitoring; ingestion quality gates every downstream product.
- Testing and validation: Ingest sample Level 1 and Level 2 scenes and verify band scaling factors, QA bit definitions and acquisition metadata against the MTL file.

### E-003 - MODIS and VIIRS ingestion

- Description: Reads MODIS and VIIRS products in HDF4, HDF5 and NetCDF, resolving sinusoidal and swath geometries, scale factors and fill values, with reprojection options to standard grids. Includes SDS browsing so users see the product science data sets with units and valid ranges. GDAL and NASA SeaDAS handle these formats today.
- User problem: Swath geometry, fill values and scale factors make coarse-resolution products a specialty skill to even display correctly.
- Target user: global monitoring scientists, fire and vegetation analysts
- Dependencies: GDAL; E-012; E-007
- Required components: HDF4, HDF5 and NetCDF readers; SDS browser; sinusoidal grid handling; scale and fill applicator
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Global change and fire monitoring teams pay for dependable coarse-resolution ingestion pipelines.
- Testing and validation: Ingest MOD13 and VNP13 sample files, apply scale factors and verify NDVI values fall within documented valid ranges.

### E-004 - Commercial imagery connectors

- Description: Connects to commercial providers such as Planet (Data and Orders APIs) and Maxar ARD delivery to search, order and ingest imagery with provider-native metadata. Absorbs provider differences in masking, radiometric conventions and file layout, normalizing everything to the platform inventory. The commercial APIs exist and are documented; the feature is the unified connector layer.
- User problem: Each provider has its own API, authentication and file conventions, so shops write bespoke glue for every contract.
- Target user: commercial imagery users, defense analysts, agriculture service providers
- Dependencies: E-005; E-007; E-015
- Required components: provider API adapters; credential vault; order lifecycle tracker; delivery normalizer
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Organizations with commercial imagery budgets pay to reduce integration cost per provider.
- Testing and validation: Mock provider endpoints and verify search, order status transitions and normalized delivery metadata, then validate one live read-only catalog search.

### E-005 - STAC catalog search client

- Description: Searches local and remote SpatioTemporal Asset Catalog endpoints by area of interest, time, collection, cloud cover and other queryables, with paginated browsing, item previews and saved searches. Results feed directly into download, cube building and processing pipelines. STAC is an established specification with stac-browser and pystac-client as reference tooling.
- User problem: Users bounce between provider portals with different search semantics and cannot chain results into analysis.
- Target user: remote sensing analysts, data engineers, researchers
- Dependencies: STAC; E-006; E-008
- Required components: STAC API client; query builder with spatial and temporal filters; thumbnail and preview panel; saved search store
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Everyone discovering imagery pays for unified search; it is the front door of the platform.
- Testing and validation: Run conformance-oriented searches against a reference STAC API fixture and verify filters, pagination and sort behaviors match the specification.

### E-006 - Scene metadata and QA decoding

- Description: Normalizes per-scene metadata into a common inventory schema: footprint, acquisition time, sun and sensor geometry, cloud estimates, processing level and tile identifiers. Decodes QA bit bands into human-readable flags (cloud, cirrus, shadow, snow, water, saturation) for masking and filtering.
- User problem: Every mission names and encodes quality information differently, so cross-mission filtering is brittle.
- Target user: remote sensing analysts, data engineers
- Dependencies: GDAL; E-001; E-002; E-003
- Required components: metadata schema; per-mission QA bit decoders; geometry footprint extractor; inventory indexer
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Foundational for filtering and masking; buyers pay indirectly through the reliability of every product built on it.
- Testing and validation: Decode fixture QA bands for Landsat and Sentinel-2 and compare flag meanings and counts against documented bit definitions.

### E-007 - Raster warehouse registration

- Description: Registers local and object-store raster holdings into a searchable inventory with footprints, overviews, statistics and provenance links, without moving the data. Supports S3, Azure Blob, Google Cloud Storage and HTTP access through GDAL virtual filesystems. Indexing existing archives in place is the core value.
- User problem: Organizations hold petabytes of imagery that nobody can search because the index lives in folder conventions and spreadsheets.
- Target user: data engineers, GIS administrators, imagery librarians
- Dependencies: GDAL; COG; E-006
- Required components: GDAL virtual filesystem reader layer; footprint and statistics indexer; inventory database (PostGIS); overview generator
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Enterprises and agencies pay to make existing holdings discoverable instead of rebuying data.
- Testing and validation: Register a fixture archive across local and S3 paths, verify footprints and statistics, then search and retrieve by area of interest and date.

### E-008 - Resumable bulk download manager

- Description: Downloads scenes and derived products with pause, resume, checksum verification, throttle control and retry backoff, plus bandwidth scheduling for constrained sites. Supports parallel chunked transfers from provider endpoints and mirroring into the warehouse. Resumable transfer tooling is standard; the integration with catalog selections is the convenience layer.
- User problem: Bulk scene downloads fail overnight and restart from zero, burning bandwidth and deadlines.
- Target user: data engineers, analysts on slow links, national mapping teams
- Dependencies: E-005; E-007
- Required components: chunked transfer engine with resume; checksum verifier; bandwidth scheduler; queue with priority
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Anyone moving large imagery volumes pays for reliable transfer; the cost of failure is direct.
- Testing and validation: Interrupt transfers at fixed percentages and verify resume completes with matching checksums and no duplicate chunks.

### E-009 - Radiometric calibration

- Description: Converts raw digital numbers to top-of-atmosphere radiance and reflectance using per-sensor, per-band calibration coefficients, solar angle corrections and published formulas, as in GRASS i.landsat.toar and SNAP calibration operators. Maintains a coefficient registry with version and acquisition-date validity. Outputs are physically meaningful inputs for correction and indices.
- User problem: Users compare raw digital numbers across dates and sensors, which is physically meaningless.
- Target user: remote sensing scientists, monitoring analysts
- Dependencies: E-001; E-002; E-006
- Required components: sensor coefficient registry; top-of-atmosphere conversion operators; sun angle correction; unit metadata writer
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Any science-grade product depends on calibration; agencies pay for traceable radiometry.
- Testing and validation: Calibrate fixture scenes against published worked examples and verify radiance and reflectance values match reference computations within floating point tolerance.

### E-010 - Atmospheric correction suite

- Description: Corrects multispectral imagery to surface reflectance using radiative transfer (6S-based as in GRASS i.atcorr), per-mission processors (Sen2Cor for Sentinel-2, LaSRC for Landsat) and simpler dark-object-subtraction methods for quick work. Exposes parameter presets per sensor and carries quality metadata on outputs. These processors exist and are widely published; the feature integrates them behind one interface.
- User problem: Comparing reflectance across dates or sensors without correction misleads every downstream index and classifier.
- Target user: remote sensing scientists, agriculture and forestry analysts
- Dependencies: E-009; E-011; Sen2Cor; 6S
- Required components: processor adapters (Sen2Cor, LaSRC, i.atcorr); dark object subtraction fallback operator; aerosol and water vapor parameter handling; surface reflectance output with quality bands
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Time-series and multi-sensor products are unsellable without consistent surface reflectance.
- Testing and validation: Process a reference scene and compare output reflectance against officially distributed surface reflectance products within documented agreement ranges.

### E-011 - Topographic and BRDF correction

- Description: Applies topographic correction to reduce slope illumination effects using C, Minnaert and SCS methods as implemented in GRASS i.topo.corr and SAGA GIS, and normalizes view-angle BRDF effects for multi-angle or mosaicked data. Uses a co-registered DEM and solar geometry from scene metadata.
- User problem: Mountainous imagery shows artificial brightness differences between slopes that mask the real land cover signal.
- Target user: alpine and forestry analysts, change detection specialists
- Dependencies: E-010; E-069; SAGA GIS; GRASS GIS
- Required components: C, Minnaert and SCS correction operators; DEM co-registration checker; BRDF normalization kernels
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Forestry and hazard teams in mountainous regions pay for slope-debiased reflectance.
- Testing and validation: Correct a reference mountainous scene and verify inter-slope reflectance variance decreases while band means stay within plausible bounds against published behavior.

### E-012 - Orthorectification

- Description: Orthorectifies imagery using RPC or rational polynomial coefficients and sensor models with a co-registered DEM, handling rigorous sensor models where available as in PCI Geomatica OrthoEngine, SNAP Range-Doppler for SAR and Orfeo Toolbox OrthoRectification. Supports block adjustment hints and produces per-scene residual reporting.
- User problem: Uncorrected imagery is displaced by terrain and sensor geometry, breaking overlays with vector data.
- Target user: photogrammetrists, remote sensing analysts, mapping teams
- Dependencies: E-069; GDAL; E-007
- Required components: RPC and sensor model solver; DEM sampler; resampling kernels (nearest, bilinear, cubic); residual report writer
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Any mapping deliverable from imagery requires ortho accuracy; engineering clients pay for documented residuals.
- Testing and validation: Orthorectify a reference scene with RPC and DEM, then measure independent checkpoint offsets and verify they fall within the model's stated accuracy.

### E-013 - GCP refinement and geometric QC

- Description: Refines geometric solutions with ground control points: automatic GCP measurement from reference imagery or manual digitizing, polynomial and rubber-sheet adjustment, and residual tables with RMSE per point. Includes independent checkpoint evaluation and an outlier review workflow as in ERDAS IMAGINE and Geomatica.
- User problem: Areas with poor RPC fit such as steep terrain produce local distortions that pass unnoticed.
- Target user: photogrammetrists, surveying QC staff
- Dependencies: E-012; GDAL
- Required components: GCP digitizing and matching tools; adjustment solvers (polynomial, rubber sheet); RMSE residual tables; checkpoint evaluation
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Production mapping shops pay for control-based accuracy because contracts demand it.
- Testing and validation: Inject synthetic distortion into a fixture, add GCPs from reference data and verify the solver recovers the distortion within tolerance and RMSE reflects the injected error.

### E-014 - Cloud and shadow masking

- Description: Generates cloud, cirrus, cloud shadow and snow masks using QA bands, threshold methods and dedicated classifiers (Fmask-style cloud and shadow logic, s2cloudless for Sentinel-2), with per-pixel probability options and buffered dilation controls. Masks attach to scenes as reusable layers that mosaics and compositing respect.
- User problem: Clouds contaminate composites and statistics, and naive threshold masks leak cloud edges and shadows into results.
- Target user: remote sensing analysts, time series researchers
- Dependencies: E-006; E-010
- Required components: QA band mask builder; s2cloudless-style classifier integration; shadow matching operator; dilation and probability controls; mask layer registry
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Every product in cloud-prone regions depends on masking; buyers pay for cleaner composites and fewer artifacts.
- Testing and validation: Run masking on reference scenes with published validation masks and report omission and commission rates within documented ranges.

### E-015 - Sensor harmonization and cross-calibration

- Description: Aligns comparable bands across sensors (Landsat to Sentinel-2, MODIS to VIIRS) using published band adjustments, spectral response considerations and histogram or regression harmonization on overlapping scenes. Produces harmonized stacks suitable for multi-sensor time series.
- User problem: Multi-sensor time series jump at sensor transitions, creating false change signal.
- Target user: long-term monitoring scientists, data cube builders
- Dependencies: E-009; E-010; E-059
- Required components: band pairing table; regression and histogram harmonizers; overlap scene sampler; harmonization quality report
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Agencies and NGOs running decade-scale monitoring pay to remove sensor-transition artifacts.
- Testing and validation: Harmonize overlapping Landsat and Sentinel-2 fixture pairs and verify distribution statistics converge within stated tolerance compared to published harmonization studies.

### E-016 - Mosaicking with automated seamlines

- Description: Builds seamless mosaics from multiple scenes with automated seamline generation that follows natural boundaries, feathering options, per-scene color contributions and manual seamline editing. Handles large out-of-core outputs. ERDAS MosaicPro, ArcGIS mosaic datasets and Orfeo Toolbox mosaicking implement comparable pipelines.
- User problem: Naive overlays show hard scene edges and duplicated overlaps that ruin basemaps.
- Target user: basemap producers, ortho pipeline engineers
- Dependencies: E-012; E-017; GDAL
- Required components: seamline network generator; feathering blender; out-of-core mosaic writer; manual seam editor
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Basemap and ortho product vendors pay directly; seam quality is a sales criterion.
- Testing and validation: Mosaic a fixture with known overlaps and verify seamlines follow the configured rules, no gaps remain, and blend zones stay within the configured width.

### E-017 - Color balancing across scenes

- Description: Balances radiometry between scenes in a mosaic using histogram matching, dodging with local means and global gain and bias models, with exclusion masks for water and clouds. Preserves per-scene statistics for audit. ArcGIS mosaic color balancing and ERDAS mosaic tools provide comparable options.
- User problem: Mosaics from different dates look like patchwork quilts without radiometric normalization.
- Target user: basemap producers, imagery analysts
- Dependencies: E-016; E-014
- Required components: histogram matching operator; dodging algorithm with grid; exclusion mask support; balance audit statistics
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Commercial basemap quality depends on color balance; it is a paid product differentiator.
- Testing and validation: Balance a multi-date fixture and verify inter-scene band statistics converge while reference target statistics are preserved within tolerance.

### E-018 - Best-pixel temporal compositing

- Description: Builds best-pixel composites from scene stacks: medoid, median and percentile compositing with cloud and shadow exclusion priority rules, configurable windows and a per-pixel date-of-source output. Google Earth Engine and Open Data Cube workflows demonstrate the pattern; local-first compositing with the same rigor is the offering.
- User problem: Single-date analyses fail in cloudy regions; users need representative clear-sky composites.
- Target user: vegetation monitoring analysts, land cover mappers
- Dependencies: E-014; E-059; E-055
- Required components: medoid and median compositors; priority scoring (cloud, view angle, date); source date band writer; window scheduler
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Seasonal monitoring services pay for composites as their base product.
- Testing and validation: Composite a synthetic stack with injected cloud pixels and verify outputs exclude contaminated pixels and date bands report the chosen source.

### E-019 - Gap filling and interpolation

- Description: Fills missing data from cloud gaps, sensor failures and scene edges using spatial interpolation, temporal substitution from neighbor dates and weighted blending, with fill provenance stored per pixel. Includes specific handling for Landsat 7 SLC-off gap patterns as in ENVI gap fill tooling.
- User problem: Cloud holes and striping break rasters for statistics and derived products.
- Target user: time series analysts, product pipeline engineers
- Dependencies: E-014; E-018
- Required components: spatial interpolators (IDW, TIN-based); temporal substitution operator; fill provenance band; SLC-off gap handler
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Product producers pay to deliver continuous rasters that clients can run statistics on.
- Testing and validation: Mask synthetic holes in a fixture, fill them and verify filled values against held-out truth with quantified error metrics.

### E-020 - Pan-sharpening suite

- Description: Fuses a higher-resolution panchromatic band with multispectral bands using Brovey, HSV/IHS, Gram-Schmidt, PCA and NNDiffuse-style methods, with quality metrics for spectral fidelity. Provides per-sensor presets such as Landsat 15 m pan and commercial high-resolution pans. ArcGIS Pro, ENVI and GRASS i.pansharpen implement these algorithms.
- User problem: Users choose sharpening methods blindly and deliver products with color distortion or blocking artifacts.
- Target user: imagery analysts, visual interpretation teams, basemap producers
- Dependencies: E-009; E-012
- Required components: fusion algorithm suite (Brovey, IHS, Gram-Schmidt, PCA, NNDiffuse-style); spectral fidelity metrics; sensor presets; resampling kernel control
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Visual interpretation and media products pay for crisp, color-true high-resolution imagery.
- Testing and validation: Pan-sharpen a reference scene with each method and compare spectral consistency against the original multispectral bands using established fidelity metrics.

### E-021 - Spectral index library

- Description: Computes a catalog of published spectral indices (NDVI, EVI, SAVI, MSAVI, NDWI, MNDWI, NDBI, NBR, BSI and burn indices) with sensor-aware band mapping, formula provenance and valid-range handling. Each index records its citation so products can state their lineage. SNAP, ENVI, GRASS GIS and Orfeo Toolbox ship index calculators.
- User problem: Analysts hard-code index formulas with wrong band mappings per sensor, producing subtly invalid rasters.
- Target user: vegetation, water and urban analysts, researchers
- Dependencies: E-006; E-022
- Required components: index definition registry with citations; sensor band mapping tables; batch index calculator; valid range masking
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Agriculture and environment services build their offerings on indices; correctness is the paid value.
- Testing and validation: Compute each index on fixture scenes and compare against hand-calculated reference values, and verify band mapping warnings fire for unsupported sensors.

### E-022 - Band math and expression engine

- Description: A raster calculator supporting array math across bands, scenes and raster stacks with per-sensor band aliases, conditional logic, masking and chunked evaluation for large data. Includes a function library (trigonometric, relational, bitwise) and integration points for custom expressions in renderers and pipelines. ENVI Band Math, the QGIS raster calculator and OTB BandMathX are reference implementations.
- User problem: Users need ad hoc formulas beyond the index library but face per-tool syntax differences and memory blowups on big rasters.
- Target user: remote sensing analysts, scientists, engineers
- Dependencies: E-021; E-055
- Required components: expression parser and compiler; chunked array evaluator; band alias resolver; null and mask semantics
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Power users pay for expressive math as it replaces scripting glue in many workflows.
- Testing and validation: Evaluate a battery of expressions on small fixtures and compare against independently computed ground truth, including masked and division-by-zero edge cases.

### E-023 - Custom index studio

- Description: Lets users define, test and register their own indices with formulas, band requirements, valid ranges and documentation, then share them organization-wide with usage tracking. Includes a what-if previewer that renders candidate indices side by side on sample image chips. ENVI Band Math and OTB BandMathX compute custom formulas; a managed studio with provenance and sharing is the added layer.
- User problem: Useful in-house indices circulate as scripts nobody can find, rerun or trust.
- Target user: research teams, remote sensing service developers
- Dependencies: E-021; E-022
- Required components: index definition editor; chip-based preview renderer; registry with versioning; sharing and usage tracking
- Provenance: hybrid
- Complexity: low
- Priority: P2
- Commercial potential: Remote sensing service providers pay to productize proprietary indices safely.
- Testing and validation: Register a custom index, compute it on two fixtures and verify stored formula, version and documentation round trip through export and import.

### E-024 - Filtering and Fourier denoising

- Description: Applies convolution filters (mean, Gaussian, Sobel, Prewitt, Laplacian, high-pass), rank and morphological operators, and FFT-based periodic noise removal with interactive filter design and kernel previews. ENVI filtering tools and Orfeo Toolbox morphological applications cover this space.
- User problem: Sensor striping, salt-and-pepper noise and ringing corrupt imagery before analysis and display.
- Target user: image analysts, SAR and thermal specialists, researchers
- Dependencies: GDAL
- Required components: convolution kernel engine; morphological operator set; FFT processor with mask editor; kernel preview panel
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Analysis shops pay for clean inputs because noisy imagery degrades every classifier downstream.
- Testing and validation: Inject known periodic noise and speckle into fixtures, apply corresponding filters and quantify signal-to-noise improvement against reference implementations.

### E-025 - Multiband display builder

- Description: Configures true-color, false-color and custom band combinations with per-band stretching (min-max, percentage clip, standard deviation, histogram equalization), gamma and dithering controls, saved as reusable display profiles per sensor. Includes a histogram panel with live stretch preview. ENVI, QGIS and ArcGIS Pro provide comparable raster display controls.
- User problem: Analysts misread imagery because default stretches saturate or wash out scene content.
- Target user: all imagery interpreters, trainers
- Dependencies: E-006; E-055
- Required components: band combination selector; stretch engines (percent clip, standard deviation, equalize); histogram widget; display profile store
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Table stakes for any imagery tool; performance on large scenes is the paid differentiator.
- Testing and validation: Apply each stretch algorithm to a fixture histogram and verify output distributions and lookup tables match reference computations.

### E-026 - Per-pixel uncertainty propagation

- Description: Carries per-pixel uncertainty (validity masks, quality flags, error estimates) through processing chains so derived products expose confidence layers automatically. Chains combine uncertainties through documented rules: masked inputs propagate as invalid and interpolation raises uncertainty. Research literature treats uncertainty propagation for earth observation chains; no mainstream suite exposes it as an automatic product property.
- User problem: Users make decisions from derived products with no idea which pixels are interpolated, borderline or unreliable.
- Target user: risk analysts, scientists, product QA teams
- Dependencies: E-010; E-014; E-019
- Required components: uncertainty metadata model; propagation rules per operator; confidence layer renderer; product validity summary statistics
- Provenance: proposed
- Complexity: very-high
- Priority: P2
- Commercial potential: Insurance, defense and science buyers pay for quantified reliability in decision-grade products.
- Testing and validation: Run a chain with injected masks and noise on a fixture and verify propagated confidence matches independently simulated ground truth of pixel reliability.

### E-027 - Unsupervised classification

- Description: Clusters pixels into spectral classes using k-means and ISODATA with iteration controls, convergence criteria and class merging and splitting tools, then maps clusters to thematic labels. GRASS i.cluster with i.maxlik, ENVI and ERDAS IMAGINE provide these classifiers.
- User problem: Analysts without reference data need a defensible first-cut land cover split they can refine.
- Target user: land cover mappers, students, exploratory analysts
- Dependencies: E-010; E-025
- Required components: k-means and ISODATA engines; convergence and iteration controls; cluster statistics tables; class-to-label mapping editor
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Training and rapid assessment workflows pay through time savings on unlabeled data.
- Testing and validation: Cluster a two-class synthetic fixture with well-separated spectra and verify cluster assignments match ground truth regions above a stated accuracy.

### E-028 - Supervised classification

- Description: Trains classifiers from samples (maximum likelihood, minimum distance, Mahalanobis, random forest, SVM) with cross-validation, class probability outputs and per-class feature contribution reporting. Supports multi-band and derived-feature stacks. ENVI, ERDAS IMAGINE, GRASS i.smap and Orfeo Toolbox classification applications implement these families.
- User problem: Thematic mapping quality depends on classifier choice and tuning, which most tools hide behind a single button.
- Target user: land cover scientists, agriculture mappers, urban analysts
- Dependencies: E-022; E-029; E-031
- Required components: classifier suite (parametric and machine-learning based); training interface hooks; probability band outputs; model persistence and versioning
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Land cover products are commercial deliverables; classifier control differentiates professional tools.
- Testing and validation: Train on benchmark sample sets from public land cover benchmarks and reproduce accuracy metrics within stated tolerance for each classifier.

### E-029 - Training sample management

- Description: Manages training and validation samples as first-class records: geometry or pixel regions of interest, class assignment, metadata, imagery source linkage, collection date and reviewer status. Supports versioned sample sets, splitting into train and validate partitions, quality review flags and export formats compatible with common machine learning stacks. ENVI ROI tools and ERDAS signature editors cover the base; lifecycle management is the extension.
- User problem: Sample sets rot in ad hoc shapefiles, get silently duplicated between projects and are impossible to audit later.
- Target user: classification teams, machine learning engineers, QA reviewers
- Dependencies: E-006; E-028
- Required components: sample store schema (PostGIS); digitizing and import tools; partition and stratification utilities; review workflow with status flags
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Organizations training models repeatedly pay for sample reuse and auditability.
- Testing and validation: Create, split, review and export a sample set; verify partition reproducibility with fixed seeds and export compatibility with standard machine learning tooling.

### E-030 - Object-based image analysis

- Description: Segments imagery into objects (mean-shift, SLIC-style superpixels, watershed, chessboard) and classifies objects using spectral, shape, texture and contextual features with rule-based or machine learning classifiers. Includes hierarchical segmentation and object editing. Trimble eCognition defines the commercial benchmark; Orfeo Toolbox and SAGA GIS provide open implementations.
- User problem: Pixel classifiers produce salt-and-pepper noise on high-resolution imagery; users need object-level mapping.
- Target user: high-resolution imagery analysts, urban and forestry mappers
- Dependencies: E-024; E-028; E-029
- Required components: segmentation engines (mean-shift, watershed, superpixel); object feature extractor (spectral, shape, texture); rule-based classifier interface; segment hierarchy manager
- Provenance: existing-industry
- Complexity: very-high
- Priority: P1
- Commercial potential: High-resolution mapping vendors pay for object-based analysis since pixel methods visibly fail on very high resolution imagery.
- Testing and validation: Segment a reference high-resolution scene, tune to expected object counts, then classify with a rule set and compare against manual interpretation polygons.

### E-031 - Confusion matrix and accuracy assessment

- Description: Computes confusion matrices, producer and user accuracy, overall accuracy, kappa and area-adjusted estimates from validation samples, with per-class error breakdowns and bootstrap confidence intervals. Supports stratified estimators for unequal sampling. ERDAS accuracy assessment, ENVI and R-based workflows (caret) implement the statistics.
- User problem: Maps ship with no defensible accuracy statement, blocking scientific and contractual use.
- Target user: land cover scientists, QA managers, journal authors
- Dependencies: E-029; E-032
- Required components: confusion matrix engine; area-adjusted estimator; bootstrap confidence interval calculator; per-class diagnostics report
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Buyers increasingly require accuracy statements; tools that produce them enable compliance.
- Testing and validation: Score a fixture classification against known-reference samples and verify matrix cells and metrics match hand-computed values, including a stratified case.

### E-032 - Design-based validation sampling

- Description: Designs validation samples properly: stratified random and systematic allocation by class area, minimum sample guidance per class, response design templates and reference data collection forms with disagreement resolution. Olofsson-style good practices are published; integrated sampling design tooling in desktop GIS is rare, which is the added value.
- User problem: Accuracy samples are grabbed opportunistically, biasing accuracy estimates that later fail review.
- Target user: accuracy assessment leads, researchers, monitoring program managers
- Dependencies: E-029; E-031
- Required components: stratified sample allocator; sample size guidance calculator; reference collection form; agreement reconciliation workflow
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Carbon, forestry and land change programs pay for publication-grade accuracy protocols.
- Testing and validation: Generate a stratified design over a fixture map and verify allocations match target proportions and computed sample sizes within rounding.

### E-033 - Post-classification refinement

- Description: Cleans classified outputs with majority and sieve filters, clump-and-sieve size thresholds, class merging, rule-based reassignment (for example water below an elevation threshold) and manual class editing. Preserves class statistics for audit. GRASS r.clump and r.neighbors and ENVI post-classification tools implement the basics.
- User problem: Raw classifications ship with speckle and impossible class combinations that reviewers flag immediately.
- Target user: land cover production teams
- Dependencies: E-022; E-028
- Required components: majority and sieve filters; clump operator; rule-based reassignment engine; class merge and rename tools
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Production pipelines pay for consistent, presentable thematic outputs.
- Testing and validation: Apply filters to a noisy fixture classification and verify speckle class counts drop below thresholds while class area changes stay within configured limits.

### E-034 - Class scheme harmonization

- Description: Maps class legends between schemes (project legend to CORINE, LUCAS or national schemes) with crosswalk tables, many-to-one and one-to-many handling and validation of unmapped classes. Maintains a scheme registry with versioned definitions. Crosswalk practice exists in land cover research; integrated tooling is the gap.
- User problem: Aggregating map products from different legends silently merges incompatible classes.
- Target user: land cover program managers, data integrators, reporting teams
- Dependencies: E-029; E-033
- Required components: scheme registry with versions; crosswalk table editor; unmapped class validator; reclassification engine
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Multi-program agencies and NGOs pay for comparable statistics across legacy products.
- Testing and validation: Apply a many-to-one crosswalk to a fixture and verify area totals are conserved and unmapped classes are reported before commit.

### E-035 - Bi-temporal change detection

- Description: Detects change between two dates via image differencing, change vector analysis, ratioing, correlation and post-classification comparison, with threshold tools (histogram, statistical, training-based) and change magnitude and confidence layers. ENVI change tools, ERDAS IMAGINE and Orfeo Toolbox provide comparable operators.
- User problem: Users eyeball two images and report change with no quantitative, repeatable evidence.
- Target user: environmental monitors, defense analysts, urban researchers
- Dependencies: E-010; E-015; E-022
- Required components: difference, change vector and ratio operators; threshold selector with histograms; post-classification comparison; change magnitude renderer
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Monitoring and compliance programs pay for defensible change evidence.
- Testing and validation: Run each method on a fixture with synthetic known-change patches and verify detection rates and false alarms against the injected truth.

### E-036 - Time series change detection

- Description: Detects breaks and trends across dense time series using published algorithms (BFAST-style seasonal-trend decomposition, LandTrendr-style trajectory segmentation, CCDC-style continuous monitoring), running per pixel over image stacks. Implementations exist in R packages and Google Earth Engine; local-first execution over COG stacks is the practical integration.
- User problem: Bi-temporal methods miss gradual degradation and multiple disturbance events within a season-long series.
- Target user: forest monitoring scientists, land degradation analysts
- Dependencies: E-051; E-053; E-059
- Required components: per-pixel time series engine; breakpoint detection operators (BFAST, LandTrendr and CCDC style); magnitude and duration outputs; event attribution tables
- Provenance: existing-industry
- Complexity: very-high
- Priority: P2
- Commercial potential: Forest carbon and degradation programs pay for event-level disturbance histories.
- Testing and validation: Run detectors on synthetic series with planted breaks of known date and magnitude and verify detection date accuracy and false alarm rates.

### E-037 - Time series anomaly alerting

- Description: Continuously scores new scenes against historical baselines per pixel and region, raising alerts when vegetation loss, water appearance or construction signatures exceed thresholds, with alert records, area-of-interest subscriptions and deduplication across dates. Alert services exist in global forest monitoring systems; a configurable, self-hosted alerting engine inside the platform is the hybrid value.
- User problem: Teams notice losses weeks late during manual review because no alert pipeline watches their areas of interest.
- Target user: enforcement teams, conservation programs, operations monitors
- Dependencies: E-036; E-051; E-060
- Required components: baseline scorer; alert rule engine with area subscriptions; alert store with deduplication; notification hooks (email, webhook)
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Monitoring programs pay for timely alerts that trigger field verification and enforcement.
- Testing and validation: Replay a scene sequence with a planted event and verify the alert fires once, deduplicates across subsequent scenes and links to the area record.

### E-038 - Change validation toolkit

- Description: Structures review of detected change: sampling change pixels for interpretation, side-by-side and swipe evidence views, accept or reject adjudication with reviewer identity, and validation metrics such as precision and recall against adjudicated truth. Change products in research get validated ad hoc; a structured adjudication workflow is the value add.
- User problem: Change maps contain false alarms that nobody systematically reviews, so users lose trust in alerts.
- Target user: monitoring program managers, analysts validating alerts
- Dependencies: E-031; E-032; E-035
- Required components: change sample generator; evidence viewer with swipe; adjudication store with reviewer identity; precision and recall reports
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Programs paying for alerts pay again for validated change statistics they can report.
- Testing and validation: Adjudicate a fixture change map with injected disagreement cases and verify metrics computation and reviewer attribution are correct.

### E-039 - SAR speckle filtering

- Description: Reduces speckle with Lee, refined Lee, Frost and Gamma MAP filters plus multitemporal stacking that preserves resolution by using multiple dates, with edge-preservation metrics. SNAP SAR processors and Orfeo Toolbox provide these filters.
- User problem: Raw SAR speckle blocks interpretation and breaks simple thresholds for water or change mapping.
- Target user: SAR analysts, flood and ship monitoring users
- Dependencies: E-001; E-059
- Required components: single-image filter suite (Lee, refined Lee, Frost, Gamma MAP); multitemporal speckle stacker; equivalent number of looks and edge-preservation metrics; parameter presets per product type
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: SAR monitoring services pay for clean, resolution-preserving inputs to their detections.
- Testing and validation: Filter fixtures with synthetic speckle at known equivalent number of looks and verify noise reduction and edge retention metrics against reference implementations.

### E-040 - SAR terrain correction

- Description: Applies radiometric calibration to sigma0, beta0 and gamma0 and Range-Doppler terrain correction with a DEM to remove layover, shadow and foreshortening distortions, outputting geocoded products. SNAP's S1TBX implements the standard Sentinel-1 chain; the feature exposes it with per-step quality outputs.
- User problem: Un-terrain-corrected SAR is geometrically misplaced and radiometrically biased on slopes.
- Target user: SAR analysts, deformation and flood mapping teams
- Dependencies: E-009; E-039; E-069
- Required components: calibration operators (sigma0, beta0, gamma0); Range-Doppler terrain correction with DEM; layover and shadow mask outputs; ellipsoid and geocoding options
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Operational SAR chains for flood and agriculture pay for automated, auditable terrain correction.
- Testing and validation: Process a reference Sentinel-1 GRD through calibration and terrain correction and compare geolocation and backscatter statistics against SNAP-produced reference outputs.

### E-041 - InSAR interferometry basics

- Description: Generates interferograms from SAR pairs: precise coregistration, interferogram formation, coherence estimation, Goldstein-style filtering, phase unwrapping through SNAPHU integration and displacement conversion per wavelength. Covers single-pair workflows and basic stacks, and surfaces caveats about atmospheric and decorrelation limits. SNAP InSAR tools and ISCE provide the reference capabilities.
- User problem: Teams needing ground displacement evidence face a toolchain gap between raw SLC products and usable deformation maps.
- Target user: geohazard analysts, infrastructure monitors, researchers
- Dependencies: E-040; E-069
- Required components: coregistration engine; interferogram and coherence generators; Goldstein filter; SNAPHU unwrapping integration; phase-to-displacement converter
- Provenance: existing-industry
- Complexity: very-high
- Priority: P2
- Commercial potential: Infrastructure and geohazard consultancies pay for displacement evidence without outsourcing to specialists.
- Testing and validation: Process a reference pair with a known deformation signal and verify fringe geometry, coherence statistics and unwrapped displacement against published reference products.

### E-042 - SAR polarimetric decomposition

- Description: Processes dual-pol and quad-pol SAR into decomposition parameters (H/A/alpha, Freeman-Durden, Van Zyl style) and derived classifications of scattering mechanism (surface, double bounce, volume). PolSARpro and SNAP provide reference implementations for the core math.
- User problem: Polarimetric data is shipped raw; users cannot exploit scattering mechanisms without specialist tooling.
- Target user: agriculture and forestry SAR researchers, wetland mappers
- Dependencies: E-001; E-040
- Required components: covariance and coherency matrix builders; decomposition operators (H/A/alpha, Freeman-Durden); mechanism classification renderer; polarimetric basis conversions
- Provenance: existing-industry
- Complexity: very-high
- Priority: P2
- Commercial potential: Research groups and advanced SAR service providers pay for mechanism-level analysis.
- Testing and validation: Decompose reference quad-pol scenes and compare H/A/alpha outputs against PolSARpro results within tolerance.

### E-043 - SAR multitemporal statistics

- Description: Computes per-pixel statistics across SAR stacks (mean, standard deviation, minimum, percentiles, temporal coherence) with seasonal grouping, enabling soil moisture proxies, water dynamics and change baselines. Multitemporal SAR processing is standard in SNAP chains and data cube approaches.
- User problem: Single-date SAR misreads conditions; users need temporal statistics to separate stable from dynamic surfaces.
- Target user: hydrology and agriculture SAR users, monitoring analysts
- Dependencies: E-039; E-040; E-059
- Required components: stack statistics engine; seasonal grouping options; temporal coherence metric; baseline product writer
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Flood and agriculture services pay for baselines that make single-date scenes interpretable.
- Testing and validation: Compute statistics on a synthetic stack with known per-pixel distributions and verify outputs match direct calculation.

### E-044 - Thermal calibration to brightness temperature

- Description: Converts thermal infrared bands to at-sensor radiance and brightness temperature using calibration coefficients and inverse Planck functions, with per-sensor presets for Landsat TIRS, MODIS and VIIRS thermal bands and Sentinel-3 SLSTR. Includes quality flags for saturated and non-uniform pixels. SNAP, ENVI and GRASS handle the math in mission-specific tools.
- User problem: Thermal bands arrive as scaled digital numbers, and users misinterpret brightness temperature as air temperature.
- Target user: urban climate researchers, thermal anomaly analysts
- Dependencies: E-006; E-009
- Required components: thermal band calibration operators; inverse Planck solver; sensor presets; saturation flag propagation
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Urban heat and industrial monitoring studies pay for physically correct temperature inputs.
- Testing and validation: Calibrate reference thermal scenes and verify brightness temperatures against official products within documented agreement.

### E-045 - Land surface temperature retrieval

- Description: Retrieves land surface temperature from brightness temperature using published single-channel and split-window algorithms with NDVI-classified or library-based emissivity, and reports retrieval assumptions and error bounds per pixel class. The algorithms are published and mission processors exist; an integrated, sensor-agnostic retrieval with emissivity tooling is the hybrid layer.
- User problem: Researchers reimplement land surface temperature algorithms per sensor from papers, with inconsistent emissivity handling.
- Target user: urban climatologists, agronomists, geologists studying thermal anomalies
- Dependencies: E-021; E-044; E-048
- Required components: single-channel and split-window operators; emissivity estimator (NDVI method, library lookup); error bound reporting; sensor presets
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Urban planning and heat-health studies pay for comparable surface temperature across cities and dates.
- Testing and validation: Retrieve surface temperature on reference scenes and compare against official MODIS and Landsat temperature products within published agreement ranges.

### E-046 - Thermal anomaly toolkit

- Description: Detects and characterizes thermal anomalies: threshold and contextual hotspot detection, sub-pixel fire sizing where sensor design allows, temperature profile extraction along transects and time profiling at points. Thermal analysis operators exist across ENVI, SNAP and mission-specific products; a unified desktop toolkit with reporting is the added layer.
- User problem: Hotspot and heat-island work is scattered across bespoke scripts and screenshots.
- Target user: fire analysts, industrial compliance monitors, urban climate researchers
- Dependencies: E-037; E-044; E-045
- Required components: contextual anomaly detector; sub-pixel estimation where applicable; transect and point profile tools; anomaly report writer
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Fire agencies and industrial compliance teams pay for repeatable anomaly evidence.
- Testing and validation: Inject synthetic hotspots into thermal fixtures at known sub-pixel fractions and verify detection thresholds and sizing estimates within stated tolerance.

### E-047 - Hyperspectral cube ingestion

- Description: Reads hyperspectral data cubes (ENVI BSQ, BIL and BIP headers, HDF5, NetCDF) from airborne and space sensors such as AVIRIS, PRISMA and EnMAP, handling wavelength and FWHM metadata, bad band lists and detector joins. Provides cube browsing with per-band statistics. ENVI defines the header standard and GDAL reads many of these formats.
- User problem: Hyperspectral packages arrive as opaque multi-file bundles with sensor quirks that stall every new team.
- Target user: hyperspectral researchers, mineral exploration geologists
- Dependencies: E-006; E-007; GDAL
- Required components: cube readers with header parsing; wavelength registry and bad band handling; detector mosaicking for pushbroom joins; per-band statistics browser
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Mining and research organizations with hyperspectral programs pay for dependable cube handling.
- Testing and validation: Ingest reference cubes for each supported format and verify wavelength axes, bad band lists and spatial dimensions against the headers.

### E-048 - Spectral library integration

- Description: Manages spectral libraries (USGS and ECOSTRESS/ASTER lineage plus in-house measurements) with wavelength resampling to sensor bandsets, library search against image spectra and metadata editing. Supports field spectrometer imports. ENVI spectral library tools and the published USGS and ECOSTRESS libraries provide the reference data and baseline tooling.
- User problem: Analysts guess material identities because published reference spectra sit outside their workflow.
- Target user: mineral explorers, soil scientists, material identification researchers
- Dependencies: E-047; E-067
- Required components: library store with metadata; wavelength resampler to sensor bands; library-to-image similarity search; field spectra importer
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Exploration and research teams pay to ground interpretations in measured reference spectra.
- Testing and validation: Resample library entries to a sensor bandset and verify resampled values against reference computations, then match a fixture material spectrum and confirm correct ranking.

### E-049 - Spectral unmixing

- Description: Estimates sub-pixel material fractions using linear spectral mixture analysis and MESMA-style multiple endmember approaches, with endmember selection support (pixel purity style screening, manual picks) and fraction and error outputs. ENVI unmixing tools and published SMA and MESMA methods cover the algorithms, and Orfeo Toolbox includes unmixing applications.
- User problem: Mixed pixels dominate moderate-resolution imagery, and hard classification hides real sub-pixel composition.
- Target user: urban ecologists, soil and geology mappers, researchers
- Dependencies: E-047; E-048
- Required components: endmember screening tools; SMA and MESMA-style solvers; fraction and RMS error outputs; shade and endmember normalization options
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Research and mapping programs pay for sub-pixel fractions in impervious surface and soil studies.
- Testing and validation: Unmix synthetic mixtures with known fractions and verify fraction estimates and RMS errors against ground truth within tolerance.

### E-050 - Hyperspectral target detection

- Description: Detects sub-pixel targets using matched filter, ACE and CEM-style algorithms with target signatures from libraries or pixels, background statistics estimation and score and confidence outputs. ENVI's target detection workflow is the established reference implementation.
- User problem: Rare material detection requires statistical detectors that generic band math cannot express.
- Target user: mineral explorationists, defense analysts, researchers
- Dependencies: E-047; E-048
- Required components: matched filter, ACE and CEM operators; background statistics estimator (whitening); target signature manager; detection score rendering
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Exploration and security applications pay for target detection as a specialized capability.
- Testing and validation: Plant sub-pixel targets with known abundances in fixtures and verify detection scores rank planted pixels above background with controlled false alarm rates.

### E-051 - Pixel time series extraction

- Description: Extracts per-pixel and per-polygon time profiles from scene stacks and cloud-hosted catalogs, with quality filtering, gap handling and multi-band profiles. Includes bulk extraction for sample networks and export to tabular analysis formats. Google Earth Engine, the Sentinel Hub Statistical API and Open Data Cube demonstrate the pattern; local COG-based extraction is the platform route.
- User problem: Analysts script fragile readers per format to pull pixel histories for field sites.
- Target user: ecologists, agronomists, hydrologists, field program managers
- Dependencies: E-014; E-055; E-059
- Required components: stack and COG reader with windowing; quality filter integration; polygon zonal profile extractor; export to tabular formats
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Monitoring programs pay for reliable site histories feeding dashboards and reports.
- Testing and validation: Extract profiles from a fixture stack and verify values against direct reads, and compare cloud-filtered and unfiltered outputs on contaminated dates.

### E-052 - Phenology metrics

- Description: Derives phenological metrics from vegetation index time series: seasonal amplitude, start and end of season, peak date, integrated greenness and number of cycles, using smoothing and curve-fitting approaches like TIMESAT-style logistic fits. TIMESAT and Google Earth Engine implementations exist; integrated metrics generation is the delivery.
- User problem: Raw index series are noisy and site comparisons need standardized seasonal metrics.
- Target user: ecologists, crop modelers, phenology researchers
- Dependencies: E-051; E-053
- Required components: smoothing operators (Savitzky-Golay, harmonic, logistic fits); metric calculator (start, peak and end of season, integral); quality flags for short series; metric raster writer
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Agriculture and ecology services pay for standardized seasonal indicators.
- Testing and validation: Run metrics on synthetic series with known season parameters and verify recovered start, peak and end dates within defined day tolerances.

### E-053 - Raster trend statistics

- Description: Computes per-pixel monotonic trend and significance over time series: Theil-Sen slope, Mann-Kendall significance with seasonal variants, and linear regression with autocorrelation care. Provides multi-testing context with effect-size maps. Implementations exist in R and Python packages and Google Earth Engine; integrated raster-scale execution is the offering.
- User problem: Users collapse time series by averaging two dates and call the difference a trend.
- Target user: climate impact researchers, land degradation analysts, hydrologists
- Dependencies: E-051
- Required components: Theil-Sen and Mann-Kendall operators; seasonal Mann-Kendall variant; p-value and effect size rasters; multiple testing notes and masks
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Environmental reporting and research pay for statistically defensible trend maps.
- Testing and validation: Compute trends on synthetic series with known slopes and verify slope estimates and significance flags match reference statistical packages.

### E-054 - Temporal feature extraction

- Description: Builds machine-learning-ready covariate stacks from time series: seasonal percentiles, amplitude and mean, trend coefficients, break counts and harmonic terms, aligned to labeled samples for classification and regression. Feature engineering patterns are standard in Google Earth Engine based work; a managed, versioned feature builder is the platform value.
- User problem: Analysts hand-build covariates per project with no reuse, versioning or consistency between training and inference.
- Target user: machine learning engineers, land cover and crop mapping teams
- Dependencies: E-029; E-051; E-052; E-053
- Required components: feature recipe definitions; percentile, harmonic and trend extractors; sample-aligned export; feature version registry
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Teams operationalizing machine learning maps pay for consistent train and inference feature parity.
- Testing and validation: Build features for a fixture sample set and verify each recipe output against direct computation, and confirm training and inference feature vectors match for identical inputs.

### E-055 - COG conversion and validation

- Description: Converts rasters to Cloud Optimized GeoTIFF with proper internal tiling, overviews and metadata, and validates existing files against the COG layout specification, reporting violations precisely. GDAL's COG driver and its validation scripts define the standard.
- User problem: Un-tiled imagery defeats HTTP range reads, making cloud access slow and expensive.
- Target user: data engineers, platform administrators, publishers
- Dependencies: COG; E-007; GDAL
- Required components: COG writer with overview options; layout validator; batch conversion runner; before and after size and profile report
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Cloud platform owners pay for compliant data because access cost and latency drop measurably.
- Testing and validation: Validate a battery of well-formed and deliberately malformed files; verify the validator catches each known violation class and conversions pass validation.

### E-056 - Tile pyramid generation and serving

- Description: Creates XYZ and TMS tile pyramids and TileJSON metadata from rasters, serving them through a local or hosted tile server with configurable formats and empty-tile handling. gdal2tiles, MapProxy and TileServer GL implement the core serving patterns.
- User problem: Rasters are fine in desktops but unusable in web apps until someone hand-runs tiling scripts.
- Target user: web GIS developers, visualization teams
- Dependencies: E-055; GDAL; TileServer GL
- Required components: tile pyramid generator; TileJSON and metadata writer; serving endpoint (local and hosted); cache refresh controls
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Visualization products pay for instant web access to imagery without heavy client-side loads.
- Testing and validation: Generate tiles for a fixture raster and verify tile coordinates, content equality against reference rendering at zoom levels and TileJSON correctness.

### E-057 - Dynamic raster rendering services

- Description: Serves styled raster views over WMS and WMTS with server-side rendering of stretches, palettes and band combinations defined on the desktop, so web clients see the same visualization without downloading pixels. GeoServer and MapServer provide the serving baseline; style parity with the desktop is the integration value.
- User problem: Web views of imagery disagree with desktop renders, undermining interpretation consistency.
- Target user: GIS server administrators, web map publishers
- Dependencies: E-025; E-055; GeoServer; MapServer
- Required components: style translation to server render rules; WMS and WMTS endpoints; GetCapabilities hygiene; render parity test harness
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Organizations operating spatial servers pay for consistent, low-friction imagery publishing.
- Testing and validation: Publish a styled raster, request the same pixel through WMS and locally, and compare values within resampling tolerance across several extents.

### E-058 - STAC API publishing

- Description: Publishes the platform inventory as a STAC API so external tools (pystac-client, stac-browser, QGIS STAC plugins) can search holdings with standard filters, including collections, item assets and extension metadata. stac-fastapi and stac-server are reference implementations of the API.
- User problem: Internal inventories are invisible to the wider toolchain, so partners re-request data manually.
- Target user: data infrastructure teams, data publishers
- Dependencies: E-006; E-007; STAC
- Required components: STAC API service (collections, items, search); extension support (EO, projection, view); harvest and sync from inventory; conformance reporting
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Data providers pay to make holdings discoverable and machine-readable for customers.
- Testing and validation: Stand up the API over a fixture inventory and run a STAC conformance suite plus cross-client searches to verify filters and pagination.

### E-059 - Analysis-ready data cube management

- Description: Organizes time-aligned imagery into analysis-ready cubes in the xarray and Open Data Cube style, with per-pixel quality, consistent grids and lazy chunked access, supporting virtual views and materialized subsets. Open Data Cube and xarray with dask demonstrate the pattern; integrated cube lifecycle management is the platform layer.
- User problem: Time series analysis starts from folder archaeology instead of queryable, quality-aware stacks.
- Target user: data engineers, time series scientists
- Dependencies: E-006; E-014; E-055
- Required components: cube schema with quality layers; xarray and dask backed access; grid and resampling manager; cube lifecycle (build, update, archive)
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: National monitoring programs pay for cubes as their analytical backbone.
- Testing and validation: Build a cube from fixture scenes, query random windows and verify alignment, nodata handling and quality flag passthrough against source files.

### E-060 - Processing graph engine

- Description: Chains processing operators into directed graphs that run locally or in batch, with parameterization, caching of intermediate products and reproducible serialization of the graph definition. Includes batch execution and retry for large runs. SNAP's gpt graph processing and Orfeo Toolbox application chaining are the reference patterns.
- User problem: Multi-step preprocessing lives in fragile scripts where one changed parameter silently invalidates everything downstream.
- Target user: pipeline engineers, production analysts
- Dependencies: E-009; E-010; E-014; E-059
- Required components: graph editor and executor; operator registry with typed ports; parameterization and templating; cache and lineage per node
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Production teams pay for pipeline robustness and reproducibility across releases.
- Testing and validation: Execute a reference graph twice and verify deterministic outputs; mutate a parameter and confirm only downstream nodes recompute.

### E-061 - Federated catalog layer

- Description: Searches multiple STAC endpoints simultaneously (public and internal), merges and deduplicates results, harmonizes differing metadata into the common schema and brokers credentials per source without exposing them to clients. Includes source health monitoring and fallback behavior. STAC federation across providers is not offered as a unified product capability today; clients manually query portals one by one.
- User problem: Analysts run the same search five times across portals and manually merge results with mismatched fields.
- Target user: data engineers, multi-mission analysts, procurement teams
- Dependencies: E-005; STAC
- Required components: federation query planner; result merger with deduplication keys; credential broker; source health monitor
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Organizations licensed across multiple providers pay for one search surface with governed access.
- Testing and validation: Federate mock endpoints with overlapping items and verify deduplication, schema harmonization and credential isolation under failure of one source.

### E-062 - Scene inventory QC dashboard

- Description: Reports on scene holdings for an area and period: coverage gaps, cloud cover distributions, seasonal balance, geometric quality flags and duplicate detection, with recommended acquisition actions. Pieces exist (cloud statistics in portals, coverage maps in catalogs); a combined QC view tied to project requirements is the added layer.
- User problem: Projects discover coverage holes and over-duplication mid-analysis instead of at data ordering time.
- Target user: project managers, data procurement staff, monitoring leads
- Dependencies: E-005; E-006; E-007
- Required components: coverage matrix calculator; cloud and quality aggregation charts; duplicate detector; gap recommendation report
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Program managers pay to validate data adequacy before committing analysis resources.
- Testing and validation: Analyze a fixture inventory with planted gaps and duplicates and verify each is detected and correctly ranked in the dashboard.

### E-063 - Product lineage graph

- Description: Records a queryable provenance graph for every derived raster: input scenes, parameter values, software versions, processing steps and operator identity, exposed per product and reverse-searchable (which products used scene X). PROV-style models exist as standards; integrated, automatic lineage across an earth observation toolchain does not ship in mainstream suites.
- User problem: When a bug or bad input is found, teams cannot enumerate affected derived products or reproduce them.
- Target user: QA engineers, data producers, auditors
- Dependencies: E-007; E-060; PROV
- Required components: lineage event store (graph or relational); product fingerprinting; reverse dependency search; reproduction manifest export
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Regulated and contractual producers pay for auditability and recall capability.
- Testing and validation: Build a chain of derived products, alter an input, and verify forward impact listing and a full reproduction manifest that regenerates identical outputs from recorded parameters.

### E-064 - Reproducible processing recipes

- Description: Packages a processing workflow as a versioned recipe: operator graph, parameters, environment specification (library versions, container image) and sample data hashes, executable on any conforming worker with one command. Recipe sharing includes verification that outputs match the publisher's checksums on reference fixtures. Scientific reproducibility stacks exist piecemeal; first-class earth observation recipes integrated with the graph engine are proposed.
- User problem: Papers and contracts promise reproducibility that scripts and environments cannot honor across machines.
- Target user: researchers, production engineers, review bodies
- Dependencies: E-060; E-063
- Required components: recipe manifest format; environment lock and container bundling; one-command executor; checksum verification harness
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Research institutions and certification bodies pay for demonstrable reproducibility.
- Testing and validation: Export a recipe, execute it on a clean environment and verify output checksums match the original within declared floating point tolerance.

### E-065 - Computation-to-data routing

- Description: Routes processing to where data lives: local workstations, on-premise workers or cloud catalogs with server-side processing APIs in the Google Earth Engine and Sentinel Hub style, translating the same operator graph per backend and falling back when a backend cannot express an operator. Includes cost and runtime estimates per route. Today users pick one backend and rewrite logic when data moves; unified graph routing across backends is proposed.
- User problem: Analysis logic is rewritten per platform, and big datasets force context switching between tools.
- Target user: analytical engineers, hybrid cloud shops, research computing teams
- Dependencies: E-005; E-059; E-060
- Required components: backend capability descriptors; graph translator per backend; cost and runtime estimator; fallback and split planner
- Provenance: proposed
- Complexity: very-high
- Priority: P2
- Commercial potential: Organizations straddling local and cloud pay to avoid duplicated logic and egress costs.
- Testing and validation: Run an operator graph against local and mocked cloud backends and verify equivalent outputs and correct fallback when an operator is unsupported.

### E-066 - Preprocessing advisor

- Description: Inspects scene metadata and analysis intent to recommend a preprocessing chain (calibration, correction level, masking strategy, resampling and compositing window), explaining each step's rationale and flagging unnecessary work. The rule base draws on published mission guidance, for example using L2A when it is already available. No mainstream suite offers intent-aware preprocessing advice; users copy workflows from forum posts.
- User problem: Novices run wrong or redundant preprocessing such as atmospheric correction on already-corrected L2A data, and ship biased products.
- Target user: junior analysts, educators, pipeline reviewers
- Dependencies: E-006; E-009; E-010; E-060
- Required components: intent capture dialog; rule base per mission and product level; chain generator with rationale; redundancy detector
- Provenance: proposed
- Complexity: medium
- Priority: P2
- Commercial potential: Training-heavy organizations pay for guardrails that shorten onboarding and reduce support load.
- Testing and validation: Present fixtures with known pitfalls (already-corrected scenes, missing DEM for ortho) and verify the advisor flags them and proposes the correct minimal chain.

### E-067 - Spectral profile viewer

- Description: Plots spectral profiles from pixels, regions and library entries on wavelength axes with sensor band centers and FWHM, multiple profiles overlaid, a continuum removal option and export. ENVI's spectral profile and library viewer define the pattern.
- User problem: Interpretation of hyperspectral and multispectral data needs wavelength-true plots, not band number charts.
- Target user: hyperspectral analysts, geologists, vegetation scientists
- Dependencies: E-047; E-048
- Required components: profile extractor; wavelength axis renderer with FWHM; continuum removal option; overlay and export tools
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Spectral work is impractical without profiles; it is included by expectation in professional tools.
- Testing and validation: Plot profiles from fixture cubes and verify wavelength mapping and FWHM rendering match sensor metadata, and verify continuum removal against a reference computation.

### E-068 - Swipe and temporal comparison viewers

- Description: Provides flicker, swipe and side-by-side comparison of two raster states with synced navigation, band and stretch parity controls, and a difference overlay mode. NASA Worldview's compare mode and desktop temporal tools demonstrate the pattern.
- User problem: Reviewing before and after scenes in separate windows loses spatial registration context.
- Target user: change analysts, QA reviewers, briefing authors
- Dependencies: E-025; E-059
- Required components: synced dual viewport renderer; swipe and flicker controllers; difference overlay mode; comparison snapshot export
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Included by expectation; the value is in smoothness on large imagery rather than a standalone purchase driver.
- Testing and validation: Verify pixel registration between viewports under pan and zoom, and that swipe position parity holds across band and stretch changes.

### E-069 - Ancillary data management

- Description: Manages supporting datasets that processing depends on: DEMs (Copernicus and national models), water and land masks (for example JRC surface water), orbit and attitude files, GCP reference imagery and sensor angle grids, with versioning and fitness checks (resolution, datum, coverage). Processing features declare ancillary requirements and the manager resolves suitable versions.
- User problem: Pipelines break because a correction ran against the wrong DEM version or an orbit file went missing.
- Target user: pipeline engineers, processing QA staff
- Dependencies: E-006; E-007
- Required components: ancillary requirement registry; version resolver with fitness rules; auto-download with checksum; fitness report per processing run
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Operational processing chains pay for dependency hygiene; wrong ancillary data is a silent quality killer.
- Testing and validation: Resolve ancillary requirements for a fixture chain with multiple candidate DEMs and verify the manager selects, fetches and reports per declared rules.

### E-070 - Declarative sensor onboarding

- Description: Adds a new sensor by declaring metadata in structured definitions: band wavelengths and widths, calibration coefficients and formulas, QA bit layouts, tiling and naming rules and STAC extension mappings; the platform then generates ingestion, calibration and catalog behaviors without code changes. GDAL drivers and stactools packages achieve parts of this through code; a fully declarative path with validation is proposed.
- User problem: Every new sensor integration is a development project, locking smaller teams out of emerging missions.
- Target user: platform engineers, mission data providers, research groups
- Dependencies: E-006; E-009; E-058
- Required components: sensor definition schema with validation; generated ingestion and calibration bindings; definition test harness with reference scenes; definition versioning and review flow
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Data providers and integrators pay to onboard sensors in days instead of release cycles.
- Testing and validation: Onboard a mock sensor via definition only, run reference scenes through ingestion and calibration, and verify outputs match hand-coded expected results.

