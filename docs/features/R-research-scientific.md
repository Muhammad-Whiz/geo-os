# Department R: Research and Scientific Analysis

45 features (target 45).

### R-001 - Scientific Workflow Composer

- Description: Visual directed acyclic graph editor for composing multi-step spatial analyses from processing nodes, model nodes and notebook cells. Each node declares inputs, outputs, parameters and an execution engine such as PostGIS SQL, Python, R or GDAL. Graphs are stored as versioned JSON documents and reference department datasets in place rather than copying them. The role is comparable to KNIME, ArcGIS ModelBuilder and QGIS processing models, extended to heterogeneous engines.
- User problem: Researchers assemble analyses across many tools by hand, and the assembled chain exists only in scripts that break silently when inputs or parameters change.
- Target user: Quantitative geographers, environmental scientists, research software engineers, doctoral researchers
- Dependencies: PostGIS; GDAL; R-013; R-043
- Required components: DAG editor UI; workflow JSON schema; node registry; engine adapters for Python, R and SQL; workflow store
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Included in the research tier; institutional labs buy the platform largely on the strength of this backbone.
- Testing and validation: Compose a five node workflow mixing SQL, Python and R nodes, execute it end to end, and compare output hashes against a scripted reference run.

### R-002 - Workflow Versioning and Run History

- Description: Every workflow edit and execution is recorded as an immutable version with parameters, input references, code and result identifiers. Users can diff two workflow versions node by node and re-run any historical version unchanged. Run history stores status, duration, engine logs and output links, similar to MLflow tracking and GitHub Actions run history applied to spatial workflows.
- User problem: Published results cannot be traced back to the exact workflow version and parameters that produced them.
- Target user: Research leads, journal authors, lab managers, audit reviewers
- Dependencies: R-001; R-026; R-043
- Required components: immutable run store; graph diff service; historical re-run executor; log collector
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Included in the research tier; institutions with audit obligations treat complete run history as a purchase requirement.
- Testing and validation: Edit a workflow twice and execute both versions; verify the diff lists changed nodes and that re-running version one reproduces its stored outputs.

### R-003 - Global Moran's I Autocorrelation Test

- Description: Computes global Moran's I with configurable spatial weights matrices including contiguity, distance band and k-nearest-neighbor definitions. Reports the statistic, expected value, z-score and permutation based pseudo p-values under randomization assumptions. Functionally aligned with PySAL esda.Moran, R spdep moran.test and the ArcGIS Spatial Autocorrelation tool.
- User problem: Analysts need a defensible test of spatial autocorrelation before applying methods that assume independent observations.
- Target user: Spatial statisticians, epidemiologists, ecologists, regional scientists
- Dependencies: PySAL; R spdep; PostGIS; R-013
- Required components: weights matrix builder; Moran I solver; permutation engine; results report generator
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Part of the statistics module purchased through institutional site licenses.
- Testing and validation: Run on a PySAL esda reference dataset and assert statistic, z-score and p-value match within tolerance across queen, rook and k-nearest-neighbor weights.

### R-004 - LISA Cluster and Outlier Analysis

- Description: Computes local Moran's I for every feature and classifies locations into high-high, low-low, high-low and low-high clusters plus a not-significant class. Applies conditional permutation for pseudo p-values and supports false discovery rate adjustment. Matches the behavior of PySAL esda.Moran_Local, R spdep localmoran and ArcGIS Cluster and Outlier Analysis.
- User problem: Global statistics hide where clusters and spatial outliers actually occur, which is where interventions must respond.
- Target user: Epidemiologists, crime analysts, regional economists, ecologists
- Dependencies: R-003; PySAL; R spdep
- Required components: local statistic engine; quadrant classifier; significance adjustment module; cluster map renderer
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Statistics module; a common purchase driver for public health and safety analytics teams.
- Testing and validation: Compare per feature local I values and quadrant assignments against spdep localmoran on a fixed sample dataset; verify significance adjustment changes flagged features as expected.

### R-005 - Getis-Ord Gi* Hot Spot Analysis

- Description: Computes Getis-Ord Gi and Gi* statistics over distance band or k-nearest-neighbor weights to identify statistically significant hot and cold spots. Returns z-scores, p-values and bin classifications per feature with optional false discovery rate correction. Equivalent in scope to PySAL esda G_Local and the ArcGIS Hot Spot Analysis tool.
- User problem: Decision makers ask where concentrations are statistically significant rather than visually apparent on a density map.
- Target user: Crime analysts, public health officers, market analysts, ecologists
- Dependencies: PySAL; PostGIS; R-013
- Required components: Gi* solver; distance band tool; FDR correction; hot spot renderer
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Statistics module; frequently requested by municipal safety and health programs with grant budgets.
- Testing and validation: Validate z-scores against PySAL G_Local on synthetic clustered and uniform point sets and confirm FDR flagging behavior on simulated null data.

### R-006 - Geographically Weighted Regression

- Description: Fits GWR and multiscale GWR where regression coefficients vary over space, with fixed or adaptive kernel bandwidths selected by AICc or cross-validation. Produces local coefficient surfaces, local R-squared and standard diagnostics, with Gaussian and bisquare kernels. Matches the scope of the Python mgwr package, R GWmodel and the ArcGIS Pro GWR tool.
- User problem: Global regression averages away spatially varying relationships and hides where drivers are strong or weak.
- Target user: Human geographers, environmental modelers, transport researchers
- Dependencies: R-003; mgwr; R GWmodel
- Required components: bandwidth optimizer; local fitting engine; coefficient rasterizer; diagnostics report
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Statistics module; a differentiator against basic GIS tooling for academic buyers.
- Testing and validation: Reproduce published GWR tutorial results on the standard dataset; verify bandwidth selection converges and coefficient surfaces match reference values within tolerance.

### R-007 - Kriging and Geostatistics Suite

- Description: Variogram estimation and model fitting with spherical, exponential, Gaussian and Matern models, plus ordinary, simple, universal and indicator kriging and kriging standard errors. Includes cross-validation error statistics, anisotropy handling and trend removal. Mirrors the capabilities of R gstat, Pykrige and ArcGIS Geostatistical Analyst.
- User problem: Interpolating sparse field measurements requires defensible variogram models and quantified prediction uncertainty rather than smooth deterministic surfaces alone.
- Target user: Soil scientists, hydrogeologists, mining engineers, air quality researchers
- Dependencies: R gstat; Pykrige; PostGIS
- Required components: variogram fitter; kriging solvers; cross-validation module; uncertainty raster writer
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Statistics module; mining, soil and groundwater consultancies show strong willingness to pay.
- Testing and validation: Fit a variogram on the classic meuse dataset and compare kriged predictions and standard errors against R gstat output on the same prediction grid.

### R-008 - Point Pattern Analysis Toolkit

- Description: Quadrat analysis, kernel density estimation with bandwidth selection, nearest neighbor index and Ripley's K and L functions with Monte Carlo envelopes and edge corrections. Supports marked point patterns and covariate conditioning. Aligns with R spatstat and PySAL pointpats.
- User problem: Analysts need rigorous tests of whether point events are clustered, dispersed or random beyond inspecting density maps.
- Target user: Urban researchers, ecologists, epidemiologists, archaeologists
- Dependencies: R spatstat; PySAL pointpats; PostGIS
- Required components: K function engine; envelope simulator; KDE module; quadrat analyzer
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Statistics module; niche but valued in ecology and criminology research groups.
- Testing and validation: Verify Ripley's K estimates and envelopes against spatstat on a benchmark pattern and confirm a homogeneous Poisson null yields K near pi r squared.

### R-009 - Spatial Regression Models

- Description: Maximum likelihood estimation of spatial lag, spatial error and SARAR specifications with spatial weights matrices, plus LM and robust LM diagnostics and Moran tests on residuals. Supports fixed effects panel variants for repeated observations. Corresponds to the PySAL spreg and R spatialreg model families.
- User problem: Ordinary regression on spatial data violates independence assumptions and produces misleading standard errors and significance.
- Target user: Regional scientists, land economists, environmental social scientists
- Dependencies: R-003; PySAL spreg; R spatialreg
- Required components: ML estimator; weights integration; diagnostic test suite; coefficient export
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Statistics module; academic and policy research groups.
- Testing and validation: Estimate a spatial lag model on a published example dataset and compare coefficients, log-likelihood and LM diagnostics with spreg reference output.

### R-010 - Cellular Automata Scenario Engine

- Description: Grid based cellular automata engine with scripted transition rules, Markov chain transition probability estimation and constraint layers for exclusion, suitability and inertia. Built for land use change, urban growth and spread style models in the tradition of IDRISI CA_MARKOV and SLEUTH. Scenarios run in parallel and each run is versioned and comparable.
- User problem: Land change researchers glue raster tools and ad hoc scripts together, so scenario comparisons are error prone and unreproducible.
- Target user: Land change scientists, urban modelers, foresight and scenario analysts
- Dependencies: R-001; GDAL; numpy
- Required components: CA raster kernel; rule DSL parser; Markov estimator; scenario runner; constraint manager
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Modeling module; funded by research institutes and consultancies running scenario studies.
- Testing and validation: Run a two step CA_MARKOV scenario on sample land cover rasters and verify transition areas match a direct NumPy reference implementation with constraints honored.

### R-011 - Agent-Based Model Coupling Hooks

- Description: Adapter layer that couples external agent-based engines such as Mesa, NetLogo and GAMA to platform datasets and maps: agents read spatial inputs, trajectories import back as point layers and scenario definitions are versioned. Includes a scenario schema with environment layers, parameters and step counts and an orchestration API. The platform integrates rather than reimplements ABM engines.
- User problem: ABM researchers manually shuttle rasters and CSV files between GIS software and simulators, losing synchronization and provenance.
- Target user: Computational social scientists, epidemiological modelers, ecology simulation researchers
- Dependencies: R-001; Mesa; NetLogo headless; GAMA
- Required components: adapter SDK for Python and JVM engines; scenario schema; run orchestrator; trajectory importer
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Modeling module add-on; bought by simulation heavy labs that want one integrated environment.
- Testing and validation: Run a Mesa demo model with a platform population raster as input and verify agents read correct cell values and output trajectories import with matching counts.

### R-012 - Monte Carlo Uncertainty Propagation

- Description: Propagates input uncertainty through workflows by executing parameterized realizations with perturbed inputs drawn from specified distributions. Aggregates realizations into mean, variance and percentile surfaces and exceedance probability rasters. Realizations run in parallel with per-realization seeds derived from a single root seed.
- User problem: Deterministic maps hide how input errors in elevation, classification or measurements propagate into downstream results and decisions.
- Target user: Environmental modelers, risk analysts, geostatisticians
- Dependencies: R-001; R-014; R-028; numpy
- Required components: realization scheduler; perturbation applier; aggregation engine; probability raster writer
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Statistics module; valued in flood, landslide and contamination risk consulting where uncertainty statements are contractual.
- Testing and validation: Propagate a known normal error through a simple elevation plus slope workflow and verify aggregated mean and variance match closed form error propagation within tolerance.

### R-013 - Pinned Analysis Environments

- Description: Every workflow and notebook binds to a locked environment definition covering language runtimes, package versions and system libraries, captured in lockfiles and resolved from a curated geospatial package mirror. Resolution and hash verification happen at run start and mismatched environments refuse to run unless the override is logged. Follows conda-lock, pip constraints and renv practices.
- User problem: Results change or break months later because package versions drifted silently between machines and collaborators.
- Target user: Research software engineers, data scientists, lab managers
- Dependencies: conda-lock; renv; pip; container registry
- Required components: environment resolver; lockfile store; package mirror; hash verifier
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Included with research seats; private curated mirrors are an enterprise tier feature.
- Testing and validation: Resolve a locked environment on a clean runner, execute a fixed script and confirm installed versions match the lockfile exactly and the environment hash is stable.

### R-014 - Seed and Determinism Management

- Description: Central seed registry where stochastic steps such as permutation tests, Monte Carlo runs and random sampling draw seeds deterministically derived from the run root seed and step path. Re-running a run identifier reproduces identical stochastic outputs where algorithms permit, and nondeterministic steps are flagged explicitly. All seeds are written into provenance metadata.
- User problem: Permutation p-values and simulations differ between runs, so coauthors and reviewers cannot verify reported numbers.
- Target user: Statisticians, simulation researchers, journal authors
- Dependencies: R-002; R-026
- Required components: seed derivation service; nondeterminism flags; provenance writer
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: Included in the research tier; reduces review friction and builds the trust that retains research customers.
- Testing and validation: Execute a workflow containing permutation tests three times under one root seed, assert identical outputs, and verify a different root seed changes results as expected.

### R-015 - Analysis Environment Snapshot Export

- Description: Captures the full execution context of an analysis including locked packages, base image, code, seeds and data references into a re-runnable archive, following ReproZip and binder style reproducibility practices. Archives rehydrate on another platform instance or a plain container runtime. Includes an integrity manifest with content hashes for every artifact.
- User problem: Sharing an analysis folder loses system libraries and environment context, so it never runs the same way on another machine.
- Target user: Researchers publishing papers, research software engineers, repository managers
- Dependencies: R-013; R-032; container runtime
- Required components: snapshot builder; manifest generator; rehydrate importer; integrity verifier
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Research tier feature; institutions with data management mandates pay for credible export capability.
- Testing and validation: Export a snapshot, remove the original environment, rehydrate on a second instance and confirm outputs hash match the original run.

### R-016 - Spatial Research Notebooks

- Description: Jupyter compatible notebooks with geospatial aware cells for map viewers, layer pickers, dataset browsers and inline execution of workflow nodes alongside Python and R kernels. Notebooks reference workspace datasets directly with schema validation, and kernel management reuses standard Jupyter infrastructure. Notebook files are versioned with their workspace.
- User problem: Notebook authors keep writing boilerplate to load, preview and map spatial data and lose track of which dataset version each notebook used.
- Target user: Data scientists, geographers, remote sensing researchers, educators
- Dependencies: Jupyter; R-013; R-043; PostGIS
- Required components: Jupyter server integration; spatial cell widgets; dataset reference resolver; kernel manager
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Included with research seats; a primary reason researchers choose the platform over generic notebooks.
- Testing and validation: Open a notebook, load a PostGIS layer into a map cell, filter it in a pandas cell and verify the result renders and persists across kernel restart.

### R-017 - Rich Spatial Notebook Outputs

- Description: Cell outputs render interactive maps, attribute tables, choropleths, raster previews and linked statistical graphics as first class notebook outputs with widget state saved in the notebook file. Rendering reuses established Jupyter widget infrastructure in the style of ipyleaflet and lonboard. Outputs degrade to static images for export and printing.
- User problem: Researchers paste screenshots into notebooks, so reviewers cannot interact with spatial results and outputs cannot be verified.
- Target user: Notebook authors, course instructors, peer reviewers
- Dependencies: R-016; ipywidgets; ipyleaflet
- Required components: map output widget; linked view coordinator; widget state serializer; static fallback renderer
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included with notebooks; improves adoption and retention of the research tier.
- Testing and validation: Render a choropleth widget, save and reopen the notebook and verify widget state restores; confirm static export embeds a correct image.

### R-018 - Dataset Comparison Studies

- Description: Structured comparison of two or more datasets or two versions of one dataset over a common study area: agreement matrices, difference maps, per class accuracy metrics and spatial disagreement statistics. Comparison definitions are saved, versioned and citable like analyses. Designed for validating new data products against reference data in the way mapping agencies and data vendors must document.
- User problem: Teams compare new map products to reference data with ad hoc scripts and every study counts disagreement differently.
- Target user: Remote sensing validation scientists, mapping agencies, ML evaluation engineers
- Dependencies: R-001; PostGIS; scikit-learn
- Required components: comparison definition schema; agreement engine; difference cartography; metric report generator
- Provenance: proposed
- Complexity: high
- Priority: P1
- Commercial potential: Research tier; mapping agencies and data vendors pay because product validation is often contractual.
- Testing and validation: Compare two known rasters with injected disagreement and verify confusion matrix totals, kappa and disagreement pixel counts against a NumPy reference.

### R-019 - Linked Distribution Graphics on Maps

- Description: Renders box plots, violin plots, strip plots and ECDF curves grouped by spatial units with linked selection: brushing a distribution highlights corresponding map features and vice versa. Supports within unit distributions of raster cell values for zonal comparisons. Implemented as composable linked views rather than static images.
- User problem: Researchers cannot see how value distributions differ across regions without exporting everything to separate plotting tools.
- Target user: Quantitative geographers, urban analysts, climate impact researchers
- Dependencies: R-016; R-041; chart engine such as plotly
- Required components: distribution chart engine; zonal value extractor; linked selection bus; map highlight renderer
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Included in the visualization module; strengthens the analytical story for academic users.
- Testing and validation: Brush the upper tail of one region's violin and assert the map highlights exactly that region's features; verify zonal extraction matches a SQL GROUP BY aggregate.

### R-020 - Uncertainty Visualization Toolkit

- Description: Cartographic uncertainty styles including hatching and texture overlays, bivariate color maps pairing value with uncertainty, reliability diagrams, ensemble strip plots and ensemble animation for stochastic outputs. Encodings follow established uncertainty visualization taxonomies from the cartographic research literature. Styles attach to any layer carrying uncertainty fields or ensemble members.
- User problem: Maps look confident even where model uncertainty varies dramatically, misleading readers and decision makers.
- Target user: Cartographic researchers, risk mappers, climate scientists, authors preparing peer reviewed figures
- Dependencies: R-007; R-012; cartographic rendering engine
- Required components: bivariate color ramps; hatch pattern engine; ensemble animator; reliability diagram builder
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Visualization module; demanded by science publishing and risk communication workflows.
- Testing and validation: Render a kriging variance layer with a bivariate ramp and verify legend classes, color values and hatch density match the style specification; check ensemble animation frame counts.

### R-021 - Spatial Hypothesis Testing Suite

- Description: Spatially aware tests including constrained permutation tests, Mantel and partial Mantel tests, join-count statistics for categorical rasters and spatially adjusted mean comparisons. Each test reports the statistic, null distribution and effect size with assumptions documented. Reuses the weights matrix infrastructure of the autocorrelation tools.
- User problem: Classic tests assume independent samples and return inflated significance on spatially autocorrelated data.
- Target user: Ecologists, geographers, soil scientists, epidemiologists
- Dependencies: R-003; PySAL; R spdep
- Required components: permutation engine; Mantel module; join-count module; assumptions documentation generator
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Statistics module; included to complete the statistical story of the platform.
- Testing and validation: Validate join-count and Mantel statistics against spdep reference outputs on textbook datasets and verify seeded permutation nulls are reproducible.

### R-022 - Spatial Resampling and Cross-Validation

- Description: Block bootstrap, spatially buffered cross-validation folds, stratified spatial sampling and leave-location-out resampling for honest model evaluation on spatial data. Fold assignments are materialized as reusable layers so different models are evaluated on identical splits. Follows recommendations from the spatial cross-validation literature and packages such as sperrorest.
- User problem: Random cross-validation on spatial data leaks autocorrelation between train and test sets and overstates model skill.
- Target user: Machine learning geoscientists, remote sensing modelers, statisticians
- Dependencies: R-038; scikit-learn
- Required components: fold generator; buffered split engine; fold layer exporter; evaluation aggregator
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Statistics module; adoption driven by machine learning heavy research groups.
- Testing and validation: Generate buffered folds over a clustered sample and verify no training point lies within the buffer distance of any test point and fold areas match specification.

### R-023 - Anchored Analysis Comments

- Description: Threaded comments anchored to workflow nodes, notebook cells, map extents and specific output features, with mentions and resolution status. Comments are version aware so feedback always refers to the exact run or version under discussion. The interaction model follows GitHub pull request review comments extended with spatial anchors.
- User problem: Review feedback lives in email and PDFs, disconnected from the exact map location or processing step it concerns.
- Target user: Research groups, peer reviewers, supervisors, project collaborators
- Dependencies: R-001; R-002; R-016
- Required components: comment service; spatial anchor resolver; mention notifier; thread UI
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included with the collaboration tier; drives team adoption over single user desktop tools.
- Testing and validation: Anchor a comment to a map extent and a workflow node, edit the workflow and confirm the comment still resolves to the correct version and geometry.

### R-024 - Change Request Workflow for Analyses

- Description: Proposed edits to workflows, notebooks or published maps are submitted as change requests with diffs, reviewer approval and merge semantics adapted to analysis assets including parameters, code, styles and data references. Conflicts are detected when two requests touch the same node or style. Requests can require the test suite to pass before merge, and full request history is retained.
- User problem: Coauthors overwrite each other's workflow edits with no review trail, unlike what version control gives them for plain code.
- Target user: Research leads, journal authors, GIS analysts on review teams
- Dependencies: R-001; R-023; R-030
- Required components: request lifecycle service; graph diff engine; merge resolver; pre-merge test hook
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Collaboration tier; seat based teams see review features as the upgrade trigger.
- Testing and validation: Submit two overlapping change requests against the same node, verify conflict detection fires, then merge one and confirm version history and the optional test gate execution.

### R-025 - Citation and Bibliography Integration

- Description: Attaches bibliographic references to datasets, workflows and results through DOI metadata lookup against Crossref and DataCite, with BibTeX and CSL JSON export and hooks to Zotero style libraries. Auto-generates a citations appendix listing every external dataset and package used in an analysis. Citations persist inside provenance records.
- User problem: Papers routinely omit or misformat citations for the datasets and software that produced the results.
- Target user: Journal authors, research librarians, data managers
- Dependencies: Crossref API; DataCite API; R-026
- Required components: DOI metadata resolver; CSL JSON store; bibliography exporter; citations appendix generator
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in the research tier; library consortia advocate for it institutionally.
- Testing and validation: Resolve a known DOI, verify returned metadata fields, export BibTeX and CSL JSON and confirm the appendix lists all packages used in a sample workflow.

### R-026 - Provenance Graph Capture

- Description: Records every dataset, transformation, parameter, environment and actor involved in producing a result as a W3C PROV style graph of entities, activities and agents. The graph is queryable, rendered as a lineage diagram and exportable as PROV-JSON. Capture happens automatically at execution time rather than being hand maintained.
- User problem: When a result is questioned, nobody can reconstruct which inputs, code versions and parameters produced it.
- Target user: Research integrity officers, auditors, journal authors, data scientists
- Dependencies: R-001; R-002; R-013
- Required components: PROV recorder; lineage graph store; lineage diagram renderer; PROV-JSON exporter
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Platform capability; strong pull from institutions with research integrity and audit mandates.
- Testing and validation: Run a four step workflow, query the provenance graph for the final output and verify all upstream entities, activities and parameters appear and the PROV-JSON validates.

### R-027 - Analysis Containerization

- Description: Builds a Docker image from any workflow or notebook combining a base geospatial image, locked packages and analysis assets, tagged with content digests. Images push to a registry and run on any compatible runtime, guaranteeing the same engine versions as the original execution. Large data is referenced rather than embedded by default with an optional bundling mode.
- User problem: Reproducibility stops at the laptop edge: colleagues and journals cannot rerun the exact computational stack that produced a result.
- Target user: Research software engineers, HPC facilitators, journal reproducibility reviewers
- Dependencies: Docker; R-013; container registry
- Required components: image builder service; base geospatial images; registry client; digest tagger
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Included with self hosted deployments; managed tiers charge for registry storage and build minutes.
- Testing and validation: Containerize a sample workflow, run the image standalone and verify outputs hash match the in-platform run and the image digest matches the registry listing.

### R-028 - Parameter Sweep Runner

- Description: Executes a workflow across a parameter grid, random sample or scenario list, materializing each combination as a labeled realization under a single seed policy. Results collect into a comparative table and optional raster ensemble, and interrupted sweeps resume from the last completed realization. Parallelism is bounded by workspace quotas.
- User problem: Researchers loop over parameter combinations manually and lose track of which combination produced which output.
- Target user: Modelers, geostatisticians, simulation researchers
- Dependencies: R-001; R-014; R-042
- Required components: sweep definition schema; batch executor; resume tracker; realization collector
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Research tier; compute heavy sweeps drive metered usage revenue.
- Testing and validation: Run a twelve combination sweep with a deliberate interruption, resume it and verify all twelve realizations complete exactly once with correct parameter labels.

### R-029 - Sensitivity Analysis Methods

- Description: Global sensitivity analysis over workflow parameters using Sobol indices, Morris elementary effects and one-at-a-time screening, driven by the sweep runner. Reports first and total order indices with confidence intervals and ranks parameters by influence on output variance. Implements standard methods comparable to the SALib library.
- User problem: Modelers cannot tell which of dozens of parameters actually drive output variability, so calibration effort is wasted.
- Target user: Environmental modelers, hydrologists, land change scientists
- Dependencies: R-028; SALib
- Required components: sampling plan generator; index estimator; parameter ranking report; confidence interval engine
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Statistics module; valued in funded model calibration projects.
- Testing and validation: Apply Sobol analysis to an analytical function with known sensitivity structure and verify index ordering and approximate values match SALib reference output.

### R-030 - Unit Testing for Geoprocessing Chains

- Description: Test framework where workflow nodes and chains carry declared tests with fixture datasets, geometry validity checks, attribute invariants, topological relations and value ranges. Spatial assertions such as intersects, within and bounded area change are first class test primitives. Tests run in continuous integration or on demand before publishing.
- User problem: A change to one processing step silently corrupts downstream layers and defects surface only after publication.
- Target user: Research software engineers, geospatial developers, QA minded analysts
- Dependencies: R-001; pytest; GDAL; Shapely
- Required components: test definition schema; spatial assertion library; test runner; CI hook
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in the team tier; institutional buyers weigh reduced operational risk.
- Testing and validation: Author tests for a clip and dissolve chain, inject a deliberate bug, verify the suite fails with a spatial assertion diff and passes after the fix.

### R-031 - Golden Output Regression Tests

- Description: Stores blessed reference outputs for geoprocessing chains and compares new runs against them with tolerance aware matching: geometry equality within tolerance, raster similarity metrics such as RMSE and maximum difference, and attribute table equality. Tolerance profiles are configurable per chain and divergence reports attach to run history. Golden file testing practice applied to spatial outputs.
- User problem: Library upgrades and refactors subtly change numeric results and reviewers cannot tell improvement from regression.
- Target user: Research software engineers, national mapping agencies, data pipeline maintainers
- Dependencies: R-030; R-002
- Required components: golden store; vector, raster and table comparators; tolerance profiles; divergence reporter
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Included in the team tier; mapping agencies treat it as mandatory infrastructure.
- Testing and validation: Bless outputs of a raster algebra chain, perturb one constant slightly and verify the comparator reports differences within and beyond configured tolerance correctly.

### R-032 - Analysis Bundle Export

- Description: Exports an analysis as a self describing bundle containing the workflow or notebook, environment lock, container image reference, input snapshots or references, seeds, tests, provenance graph and a human readable manifest. Bundles are zip or OCI format archives importable into another platform instance or inspectable without it. Optional embargo metadata supports journal code availability policies.
- User problem: Funders and journals require code and data availability, but assembling a complete runnable package by hand is error prone.
- Target user: Journal authors, repository managers, funder reviewers
- Dependencies: R-013; R-026; R-027; R-015
- Required components: bundle assembler; manifest schema; OCI layout writer; importer service
- Provenance: hybrid
- Complexity: high
- Priority: P1
- Commercial potential: Research tier export feature; data mandates make it a purchase criterion for institutes.
- Testing and validation: Export a bundle from a sample analysis, import into a clean second instance and verify the workflow, tests and provenance rehydrate and the chain re-runs.

### R-033 - DOI Minting Integration

- Description: Integrates with DataCite and Crossref DOI services so datasets, workflows, bundles and published analyses can receive DOIs, with metadata harvested from provenance and citation records. Supports versioned DOIs linking analysis versions and tracks identifier status. The platform acts as a client while minting rules stay with the institution's provider account.
- User problem: Repositories want stable, citable identifiers for analysis packages and data versions instead of internal URLs that rot.
- Target user: Data managers, repository administrators, journal authors
- Dependencies: DataCite API; Crossref API; R-032; R-025
- Required components: DataCite client; Crossref client; metadata mapper; identifier registry
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Institution level add-on; libraries fund it from repository budgets.
- Testing and validation: Mint a DOI against the DataCite test prefix, verify resolution and version linking of returned metadata and test failure handling for invalid metadata.

### R-034 - ORCID Researcher Identity

- Description: Links researcher ORCID iDs through ORCID public and member APIs to authorship records on datasets, analyses and publications. Supports OAuth authentication for verified claims and records CRediT contributor roles in provenance and citation metadata. Identity bindings are user controlled and revocable.
- User problem: Contributions across datasets and analyses cannot be attributed unambiguously, weakening credit and institutional reporting.
- Target user: Researchers, research office administrators, journal authors
- Dependencies: ORCID API; OIDC; R-026
- Required components: ORCID OAuth client; contributor role model; identity binding store; metadata injector
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Included; institutions under research assessment frameworks expect ORCID support.
- Testing and validation: Authenticate a sandbox ORCID iD via OAuth, attach it as an author to a dataset and verify CRediT roles persist in exported citation metadata.

### R-035 - Peer Review Workflow for Publications

- Description: Structured review pipeline for publishing analyses and maps internally or externally: reviewer assignment, anchored review comments, verdicts to approve, request changes or reject, tracked revisions and a signed publication state. Blind review modes hide reviewer identity from authors. Publication is blocked until the review trail is complete and stored.
- User problem: Scientific maps and model outputs ship without recorded review, and organizations have no accountable record of who approved what.
- Target user: Journal editors, agency review boards, research supervisors, standards committees
- Dependencies: R-023; R-036; R-024
- Required components: review pipeline service; blind mode masking; verdict and revision tracker; sign-off certificate generator
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Publishing add-on for agencies and journals; direct willingness to pay where map products are official outputs.
- Testing and validation: Run a full review cycle with three reviewers including one blind and verify verdict tracking, masking behavior and that publication stays blocked until required revisions resolve.

### R-036 - Versioned Publication Registry

- Description: Registry of published analyses and maps where each publication is an immutable versioned snapshot carrying its bundle, DOI, license, review record and citation metadata. New versions create successor records with diff links while superseded versions remain resolvable. Provides repository style catalog semantics comparable to Zenodo, integrated with the platform.
- User problem: Once an analysis is published, updates overwrite it and there is no stable record of which version was cited.
- Target user: Data managers, librarians, journal editors, agency communications staff
- Dependencies: R-032; R-033; R-035
- Required components: publication store; version chaining; license field management; catalog API
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: Publishing add-on; institutions managing official map series pay for custody features.
- Testing and validation: Publish version one, revise and publish version two, verify the first version remains resolvable with a correct successor link and citation metadata points to the cited version.

### R-037 - Publication-Quality Figure Export

- Description: Exports maps and statistical graphics as vector PDF, SVG and EPS plus high resolution PNG and TIFF with exact page sizes, embedded fonts, scale bars, north arrows and legends generated from live layers. Supports multi-panel figure layouts with shared legends and per journal styling presets. Aimed at passing journal technical checks without manual redrawing.
- User problem: Researchers rebuild figures in illustration software because GIS exports never match journal technical requirements.
- Target user: Journal authors, cartographic editors, graphics staff in research teams
- Dependencies: cartographic rendering engine; GDAL; Cairo vector backend
- Required components: vector export service; font embedding; layout template manager; journal preset store
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Included in the research tier; cuts per figure production cost that institutions feel at scale.
- Testing and validation: Export a multi-panel figure with a journal preset and verify page size, embedded font list, vector integrity and legend text match the preset specification.

### R-038 - Spatial Sampling Design

- Description: Designs probability samples over space: simple random, systematic grid, stratification by map classes, spatially balanced designs in the generalized random tessellation stratified tradition, and two stage cluster designs. Produces sample point layers with inclusion probabilities and design weights and repeats draws under different seeds. Aligned with R spsurvey and SDraw practices.
- User problem: Field campaigns need statistically defensible sample layouts rather than haphazard points that bias validation and monitoring.
- Target user: Ecologists, survey statisticians, remote sensing validation teams, soil surveyors
- Dependencies: R spsurvey; PostGIS
- Required components: design engine; inclusion probability calculator; weight assignment; seeded draw runner
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Statistics module; drives purchases for monitoring programs with fixed reporting obligations.
- Testing and validation: Generate a spatially balanced sample over a stratified area and verify per stratum counts, inclusion probabilities and that a new seed yields a different but valid design.

### R-039 - Interpolation Comparison Playground

- Description: Side by side evaluation of interpolation methods including IDW with power sweeps, kriging variants, splines and natural neighbor on identical samples with identical cross-validation folds. Reports per method error statistics, predicted and error surfaces and paired significance tests between methods. Folds reuse the spatial resampling engine to prevent leakage, and the full comparison is stored as a citable study.
- User problem: Method selection for interpolation is done by intuition, and conclusions differ every time someone re-runs a comparison.
- Target user: Soil scientists, climatologists, hydrogeologists, mapping agencies
- Dependencies: R-007; R-022; R-018
- Required components: method registry; common fold provider; error aggregation engine; paired test module; comparison report generator
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Statistics module; sells into earth science consultancies as a defensible method selection record.
- Testing and validation: Run the playground on the meuse dataset with fixed folds and verify identical folds across methods, error metrics matching manual cross-validation and present paired test output.

### R-040 - Spatiotemporal Cube Analysis

- Description: Builds regular space time cubes from point or raster time series and runs emerging hot spot analysis, Mann-Kendall trend tests per location and globally, and time series clustering on cube bins. Cube construction and binning parameters are explicit workflow parameters stored per run. Comparable in scope to ArcGIS Space Time Pattern Mining concepts implemented on open engines.
- User problem: Patterns that emerge or fade over time are invisible in single epoch analyses.
- Target user: Criminologists, epidemiologists, climate impact researchers, transport analysts
- Dependencies: R-005; xarray; PostGIS
- Required components: cube builder; emerging hot spot classifier; Mann-Kendall engine; series clustering module
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Statistics module; strong demand from safety and health analytics programs.
- Testing and validation: Build a cube from synthetic points with a scripted emerging trend and verify emerging hot spot categories and Mann-Kendall statistics against a reference implementation.

### R-041 - Zonal Statistics with Inference

- Description: Zonal statistics including mean, median, quantiles, majority and area weighted variants for polygon zones over rasters, extended with per zone uncertainty estimates, effective sample size checks and permutation tests for zone to zone differences. Handles overlapping zones and multi scale zone hierarchies with cached binning. Base zonal statistics are standard across QGIS and rasterstats; the inference layer is the addition.
- User problem: Reported zone means ignore within zone variance and pixel correlation, so stated differences between zones are overstated.
- Target user: Environmental scientists, planners, agronomists, validation teams
- Dependencies: rasterstats; PostGIS; GDAL
- Required components: zonal engine with caching; area weighted aggregator; effective sample estimator; permutation differ
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: Statistics module; an everyday workhorse that anchors the module's value.
- Testing and validation: Compute zonal means on a raster with known values and compare to rasterstats, then verify the permutation zone difference test behaves correctly on controlled synthetic cases.

### R-042 - Long-Running Research Job Scheduling

- Description: Queue and scheduler for hours long research jobs such as sweeps, large kriging runs and cellular automata scenarios, with priorities, resource classes, checkpointing and per workspace fair share. Progress, logs and partial outputs are visible in run history. The scheduler honors platform quotas and can dispatch to external HPC endpoints through a SLURM adapter.
- User problem: Long simulations block interactive work or die overnight with no checkpoint, wasting compute and researcher time.
- Target user: HPC facilitators, simulation researchers, computational geographers
- Dependencies: R-001; R-028; SLURM; Kubernetes
- Required components: job queue; fair share scheduler; checkpoint manager; SLURM and Kubernetes executors; progress reporter
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Research and HPC tier; metered compute plus scheduler features are the revenue core for heavy users.
- Testing and validation: Submit twenty jobs of mixed priority against a simulated executor and verify fair share ordering, checkpoint restart of an interrupted job and quota enforcement.

### R-043 - Versioned Research Data Staging

- Description: Content addressed versioned staging of research datasets: committing a dataset version stores a hash addressed snapshot with metadata, and derived data records its parent versions. Large files are chunk deduplicated in object storage with DVC style manifests and versions are referenceable from workflows and provenance. Garbage collection respects pinned versions and published bundles.
- User problem: Analyses reference files that later get overwritten, so historical runs cannot be reproduced even when code is preserved.
- Target user: Research data managers, geoscientists, principal investigators
- Dependencies: S3-compatible object storage; R-026; R-001
- Required components: content addressed store; version commit service; branch tracker; garbage collection policy engine; manifest writer
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Storage linked pricing; institutions pay for durable versioned data custody.
- Testing and validation: Commit version one, modify and commit version two, verify both versions remain retrievable with matching hashes, a workflow pinned to version one still resolves it and garbage collection retains pinned versions.

### R-044 - Automated Methods Documentation

- Description: Generates a methods appendix from any workflow or notebook run covering processing steps in execution order, parameters with values and units, environment versions, data versions, seeds and citation ready references. Output formats include HTML, LaTeX fragments and plain text suitable for manuscripts. Drafts follow reporting norms for spatial analyses and remain human editable before inclusion.
- User problem: Writing the methods section means manually transcribing dozens of parameters from scattered tools, inviting transcription errors.
- Target user: Journal authors, supervisors reviewing manuscripts, research assistants
- Dependencies: R-002; R-026; R-025; R-013
- Required components: methods compiler; parameter unit dictionary; LaTeX and HTML template engine; edit overlay store
- Provenance: proposed
- Complexity: medium
- Priority: P2
- Commercial potential: Included in the research tier; a differentiator that shortens the authoring cycle.
- Testing and validation: Generate methods text from a kriging workflow and verify every parameter value matches run metadata, the LaTeX fragment compiles and manual edits persist across regeneration.

### R-045 - Reproducibility Audit

- Description: Audits an analysis or publication candidate against a reproducibility checklist: environment pinned, seeds recorded, data versions resolvable, tests present and passing, provenance complete, bundle exportable and identifiers minted. Produces a scored report with per check evidence links and can block publication states that policy requires to pass. Checklist content is configurable per institution.
- User problem: Claims that results are reproducible go unverified until someone attempts re-execution, usually after publication.
- Target user: Research integrity officers, journal reproducibility reviewers, data managers
- Dependencies: R-013; R-014; R-026; R-030; R-032
- Required components: check evaluator; evidence linker; scoring engine; policy configuration; audit report generator
- Provenance: proposed
- Complexity: medium
- Priority: P2
- Commercial potential: Integrity add-on; agencies and journals with reproducibility mandates pay for enforcement.
- Testing and validation: Audit one fully prepared analysis and one missing seeds and verify scores, evidence links and that policy blocks publication on the failing audit.

