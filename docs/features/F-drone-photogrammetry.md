# Department F: Drone Mapping and Photogrammetry

55 features (target 55).

### F-001 - Nadir grid mission planner

- Description: Interactive planner that generates single-pass lawn-mower flight grids over a user-defined polygon, deriving line spacing and photo points from camera footprint, forward overlap and sidelap. Supports per-camera profiles and returns estimated flight time, image count and battery count before launch. Grid planning of this kind is standard in Pix4Dcapture, DJI Pilot, DJI Terra and DroneDeploy.
- User problem: Pilots plan mapping flights in separate vendor apps with different conventions, and mission geometry cannot be reused or audited inside the platform that will process the images.
- Target user: Drone pilots, photogrammetry production leads, survey crew chiefs
- Dependencies: F-006; F-007; PostGIS; WebGL
- Required components: mission planner UI on map canvas; camera and lens profile library; waypoint generator with GeoJSON output; flight time and battery estimator; vendor flight plan exporters (DJI WPML, Litchi-compatible CSV)
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Included in the base mapping tier because capture planning is the entry point that ties customers to downstream processing revenue, the bundling pattern used by DroneDeploy and Pix4D.
- Testing and validation: Generate plans for synthetic sites and check waypoint and image counts against hand-computed values for at least ten camera profiles; export and re-import DJI WPML files and verify geometry survives the round trip.

### F-002 - Double grid mission planner

- Description: Adds a crosshatch second pass flown 90 degrees to the primary grid to strengthen tie point geometry on low-texture terrain such as sand, snow and plowed fields, and to improve vertical accuracy. Double grid mode exists in Pix4Dcapture and DJI Terra. The planner prices the doubled flight time and battery cost so crews decide with numbers.
- User problem: On uniform low-texture sites a single grid yields weak matches and doming distortion, but crews lack guidance on when the second pass is worth the battery time.
- Target user: Drone pilots, photogrammetry production leads, QA engineers
- Dependencies: F-001; F-006; F-007
- Required components: crosshatch path generator; texture-based recommendation hints; costed mission comparison view
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Part of the planning module; strengthens accuracy-critical contract work where deliverable specs justify extra flight time.
- Testing and validation: Verify 90 degree interleaving and spacing math on synthetic polygons; fly a low-texture sand site single versus double grid and compare checkpoint height residuals between the two reconstructions.

### F-003 - Corridor mission planner

- Description: Builds flight lines along a digitized polyline for roads, pipelines, rivers and rail, with configurable corridor width, altitude and camera yaw handling at line ends, and exports the corridor polygon that later constrains processing extent. Corridor planning is standard in DJI Terra and in Pix4Dmapper corridor projects. Includes fixed-wing and VTOL turn profiles.
- User problem: Long thin assets waste battery and generate excess imagery when planned as rectangular grids, and that excess slows reconstruction.
- Target user: Utility inspectors, road survey crews, linear asset mapping teams
- Dependencies: F-001; PostGIS
- Required components: polyline corridor path generator; corridor polygon export; turn smoothing profiles per airframe class
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Utilities and transport corridor operators are steady commercial buyers; corridor missions reduce their flight and processing costs.
- Testing and validation: Plan a corridor along a synthetic highway centerline and verify line count, spacing and per-waypoint yaw against manual computation; verify the exported polygon bounds all image centers.

### F-004 - Orbit and facade capture missions

- Description: Point-of-interest orbit and facade missions that circle a structure at set radius, altitude steps and gimbal pitch to capture vertical detail for 3D models. Orbit capture is a standard mission type in Pix4Dcapture POI mode and DJI Terra. Each image records its expected view direction so alignment and texture quality can be judged per facade later.
- User problem: Vertical structures need deliberate oblique capture, and manual ad-hoc orbits produce inconsistent overlap that breaks facade reconstruction.
- Target user: Reality capture specialists, inspection pilots, 3D model producers
- Dependencies: F-001; F-006
- Required components: orbit path generator with altitude stepping; gimbal pitch schedule; facade overlap estimator
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Inspection and reality-capture teams pay for reliable facade capture; feeds the inspection and meshing features.
- Testing and validation: A simulated orbit around a synthetic tower must produce even angular coverage; reconstruct a real facade and measure vertical control residuals within stated tolerance.

### F-005 - Terrain-following flight planning

- Description: Offsets planned paths above a reference DEM or DTM to hold constant above-ground height over sloped sites, clips waypoints that would breach minimum altitude, and flags terrain-occluded legs where the sensor view would be blocked. Terrain following exists in DJI Terra and Pix4Dmapper with imported elevation models. The occlusion check reuses the same visibility math as the 3D department.
- User problem: Flying constant sea-level altitude over hilly terrain changes GSD across the site and risks upslope collisions.
- Target user: Drone pilots, mining and forestry survey crews, flight safety officers
- Dependencies: F-001; F-024; GDAL
- Required components: DEM sampler along flight paths; AGL waypoint offsetter; terrain occlusion checker; minimum altitude guardrails
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in pro planning; hilly-site industries such as mining, forestry and infrastructure are the paying segments.
- Testing and validation: Plan over a synthetic mountain DEM and assert per-waypoint AGL equals the target within tolerance; occlusion flags verified against manual profile inspection.

### F-006 - Flight altitude and GSD calculator

- Description: Two-way calculator linking sensor width, focal length, image size and altitude to GSD and footprint, with overlap interplay notes and checking against deliverable spec requirements. Every serious planner exposes this math; GEO-OS binds it to the camera profile library so the numbers used in planning match the numbers used in processing.
- User problem: Crews reuse altitude numbers from previous jobs with different cameras and discover too late that the GSD fails the deliverable spec.
- Target user: Drone pilots, project estimators, QA engineers
- Dependencies: F-001
- Required components: camera profile library; GSD and footprint calculator; spec checker against contract limits
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Table stakes in the planning module; prevents costly re-flights, which is the value story.
- Testing and validation: Unit tests against worked sensor examples (for example a 20 MP 1-inch sensor at 100 m) and cross-check outputs against Pix4D and DroneDeploy calculators for identical inputs.

### F-007 - Mission simulation with reconstruction risk prediction

- Description: Simulates the planned mission on terrain data to produce predicted image footprints, overlap maps and risk zones where tie point density will likely be weak due to occlusion, repetitive texture or shallow view angles. Standard planners show footprints and overlap polygons but do not predict reconstruction quality before flight. Predicted risk zones feed the automatic re-flight generator (F-034).
- User problem: Teams discover holes and doming after processing, when the site visit is over and re-flying means a second mobilization.
- Target user: Photogrammetry production leads, enterprise mapping teams, bid estimators
- Dependencies: F-001; F-005; F-006; GDAL
- Required components: footprint projector; overlap heat raster; texture and occlusion risk scorer; simulated capture preview in 3D
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Sold to enterprise mapping teams as a re-fly reducer; also strengthens bidding where quality risk carries contractual weight.
- Testing and validation: Backtest against archived projects: run the predictor on the original plans, then compare predicted risk zones with actual alignment gaps and checkpoint error maps from the finished reconstructions.

### F-008 - Battery-aware mission budgeting and resume planning

- Description: Splits large sites into battery-sized sub-missions with predicted per-battery image counts and swap points, and records resume offsets so interrupted blocks continue exactly where they stopped instead of duplicating or missing rows. DJI Pilot resumes interrupted mapping tasks within one flight; GEO-OS generalizes resume planning across batteries, airframes and days inside one project plan.
- User problem: Large sites require manual battery math, and resumes often duplicate or miss rows, creating weak seams in the block.
- Target user: Drone pilots, field operations leads, large-site mapping crews
- Dependencies: F-001; F-010
- Required components: battery endurance model per airframe; sub-mission splitter; resume offset ledger; row completion tracker
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: High-volume contractors pay for this implicitly through productivity; included in pro tier with fleet scheduling as upsell.
- Testing and validation: Split a simulated 200 hectare mission across battery profiles and verify no row gaps or overlaps after battery swaps; field test with two swaps and check tie point density at block seams.

### F-009 - Airspace and weather awareness (informational)

- Description: Displays advisory information layers inside the mission planner: controlled airspace polygons, NOTAM and TFR feeds, forecast wind and precipitation, KP index and daylight windows, all labeled informational and non-authoritative with the pilot retaining compliance responsibility. AirMap-class services and DJI Geo normalized this pattern. GEO-OS stores the observed conditions with the mission record so failures can be explained later.
- User problem: Pilots juggle separate airspace and weather apps, and the platform keeps no record of conditions at flight time, which matters when auditing why a survey failed.
- Target user: Drone pilots, flight operations managers, compliance officers
- Dependencies: F-001; F-010; open airspace data feeds; weather data APIs
- Required components: airspace advisory layer renderer; NOTAM and TFR feed poller; weather snapshot service; condition log attached to mission records
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: Included tier feature that reduces support burden; premium where advisory data providers license paid feeds.
- Testing and validation: Fixture tests against cached airspace and NOTAM responses verify displayed geometry matches source feeds; disclaimers render on every layer; the condition log write is atomic with mission creation.

### F-010 - Flight log ingestion and parsing

- Description: Parses flight telemetry logs from major vendors (DJI TXT and DAT, ArduPilot logs, PX4 ulog, generic CSV) into a normalized schema covering position, attitude, gimbal angles, battery, GNSS health and control link events, storing originals immutably with content hashes. AirData and DJI Flight Log Analyzer established this category. Logs become queryable records attached to projects and feed replay and QC features.
- User problem: Flight logs sit as opaque files on SD cards and phones, so teams lose the evidence trail that explains missing images or GPS dropouts.
- Target user: Drone pilots, fleet managers, QA and compliance officers
- Dependencies: F-011
- Required components: multi-vendor log parser suite; normalized telemetry schema on PostGIS tracks; original file integrity hashing
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Included in professional tier; compliance and audit buyers value the immutable log store.
- Testing and validation: Round-trip parse an anonymized corpus of real logs across vendors and compare extracted positions with vendor viewer replays; verify hashes before and after ingestion.

### F-011 - Flight log replay and trajectory visualization

- Description: Replays ingested logs on 2D map and 3D globe with synchronized gimbal orientation, battery curve and event markers, with scrubbing, speed control and image-footprint overlays. AirData replay and DJI log viewers are the reference behaviors. Doubles as the debugging surface when alignment QC points at acquisition anomalies.
- User problem: Reviewing a 40 minute flight as tabular data is impractical, so anomalies like GPS glitches or gimbal stalls go unnoticed until reconstruction fails.
- Target user: Drone pilots, fleet QA managers, photogrammetry production leads
- Dependencies: F-010; CesiumJS
- Required components: trajectory renderer for map and globe; timeline scrubber; event marker overlays; image footprint toggle
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included with log ingestion; strengthens the platform story for fleet QA.
- Testing and validation: Replay synthetic logs with planted anomalies (GPS jump, RC loss window) and assert markers, path and footprint behavior match ground truth.

### F-012 - EXIF and geotag quality checks

- Description: Batch scans incoming imagery for EXIF and XMP completeness and quality: GPS fix type and HDOP, camera clock versus GPS time, focal length, gimbal angles, with per-image flagging of missing or implausible values and a fix queue. ExifTool-based checking exists in production pipelines; GEO-OS presents it as a project QC dashboard with one-click fixes.
- User problem: A handful of images with missing or offset geotags silently degrade alignment or georeferencing and are nearly impossible to find among tens of thousands.
- Target user: Photogrammetry operators, data QA staff, production leads
- Dependencies: F-010; ExifTool
- Required components: EXIF and XMP scanner; geotag plausibility rules (speed, altitude, fence); per-image QC report; fix queue hooks
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Core QC gate included in processing tiers; reduces support tickets caused by bad inputs.
- Testing and validation: Inject synthetic EXIF defects into a clean image set and verify every injected defect is flagged with zero false positives on the control set.

### F-013 - Post-flight image quality screening

- Description: Screens images before reconstruction for sharpness (Laplacian-variance class metrics), exposure clipping and usable-overlap problems, quarantining failing frames with reasons. Blur detection exists in research and some production pipelines, but a configurable QC gate tied to quarantine and re-capture decisions is not standard product behavior. Thresholds are per-camera and versioned.
- User problem: Blurry or blown-out frames waste hours of GPU time and are usually found by paging through thumbnails.
- Target user: Photogrammetry operators, production leads, QC staff
- Dependencies: F-012
- Required components: sharpness scorer; histogram clipping detector; quarantine store with reasons; per-camera threshold presets
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: Pro QC feature; direct compute savings for high-volume processors.
- Testing and validation: Use a curated annotated set of blurry and overexposed frames; report precision and recall against human labels with threshold sensitivity curves.

### F-014 - Geotag correction and time synchronization

- Description: Re-writes image geotags from corrected sources: PPK or RTK positions, survey-grade POS files, or camera-clock versus GPS time offset adjustment, writing sidecar XMP so originals stay untouched and every correction is versioned. Pix4D geotagging tools and Emlid Studio geotagging cover parts of this workflow. Corrections carry provenance so accuracy reports can cite them.
- User problem: Camera clocks drift against GPS by seconds, mis-assigning positions on fast flights and destroying the geometry the reconstruction depends on.
- Target user: Surveyors using PPK, photogrammetry operators, QA staff
- Dependencies: F-012; F-054; ExifTool
- Required components: timestamp offset estimator; sidecar XMP writer (non-destructive); POS and CSV geotag importer; correction provenance records
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Included in processing tiers; accuracy-critical customers depend on it for PPK workflows.
- Testing and validation: Apply a known synthetic clock offset, run the estimator, and verify recovery within tolerance; confirm source files remain byte-identical after correction.

### F-015 - Image alignment and feature matching

- Description: Runs feature extraction and image matching across the block to build the match graph and initial camera poses, the front end of aerotriangulation. OpenSfM, COLMAP and every commercial photogrammetry suite implement this stage. GEO-OS exposes it as a visible, restartable step with per-pair match statistics feeding tie point QC (F-017).
- User problem: Alignment is a black box in most tools; when it fails on repetitive texture or thin coverage there is no visibility into which image pairs matched.
- Target user: Photogrammetry operators, production leads, pipeline engineers
- Dependencies: F-013; F-014; OpenSfM; COLMAP
- Required components: GPU feature extraction workers; pairing strategy engine (sequential, GPS-guided, exhaustive); sparse reconstruction store; match statistics database
- Provenance: existing-industry
- Complexity: very-high
- Priority: P0
- Commercial potential: The engine of the photogrammetry product; compute-metered or subscription processing is the direct monetization.
- Testing and validation: On a published benchmark dataset compare match graph density and camera pose residuals against COLMAP defaults; verify deterministic restart from checkpoints after simulated interruption.

### F-016 - Bundle adjustment and camera self-calibration

- Description: Joint bundle adjustment refining all camera poses and intrinsics (focal length, principal point, distortion) against tie points, with options to fix known calibrated intrinsics and to report parameter covariances. Metashape, Pix4Dmapper and RealityCapture all perform self-calibrating bundle adjustment. GEO-OS records the full calibration report per project as a versioned artifact.
- User problem: Unmodeled lens distortion bends orthomosaics and elevation models so straight ground lines curve, quietly failing survey specifications.
- Target user: Photogrammetry operators, surveyors, QA engineers
- Dependencies: F-015
- Required components: sparse bundle adjustment solver; distortion model library (Brown-Conrady, fisheye); calibration report generator; covariance diagnostics
- Provenance: existing-industry
- Complexity: very-high
- Priority: P0
- Commercial potential: Core engine; accuracy guarantees are what customers pay processing fees for.
- Testing and validation: Process synthetic imagery with known intrinsics and distortion and verify recovered parameters converge within tolerance; compare reprojection RMSE against Metashape on identical image sets.

### F-017 - Tie point quality control

- Description: Interactive QC over the sparse network: reprojection residual outliers, per-image tie counts, weak camera identification, doming diagnostics and targeted re-matching of failing pairs. Metashape tie point filtering and the Pix4D quality report are the familiar references. GEO-OS makes the sparse cloud an inspectable, editable artifact rather than a pass-fail stage.
- User problem: When alignment quality is marginal, users get one final accuracy number and cannot trace or repair the specific image pairs causing it.
- Target user: Photogrammetry operators, QA engineers, production leads
- Dependencies: F-015; F-016; Potree
- Required components: residual outlier explorer; per-image tie count heatmap; re-matching task runner; doming and curvature diagnostic
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Included in professional processing; differentiates production-grade tooling from consumer apps.
- Testing and validation: Inject synthetic bad pairs into a clean block and verify QC localizes them to the correct images; after re-match, reprojection RMSE must drop measurably.

### F-018 - Ground control point management

- Description: Manages ground control end to end: importing survey measurements, marking points in imagery with subpixel precision, automatic detection of coded targets (checkerboard and circular coded patterns), accuracy class assignment and control scheme design for tests such as leave-one-out. Metashape marker handling and Pix4D GCP workflows define the standard behavior.
- User problem: Manual marking of hundreds of GCP images is slow and inconsistent between operators, and control schemes are rarely tested before delivery.
- Target user: Licensed surveyors, photogrammetry operators, QA engineers
- Dependencies: F-016; F-019
- Required components: GCP point store on PostGIS; coded target detector; manual marker editor with image magnifier; control scheme designer
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Survey-grade workflows are the premium segment; GCP tooling is what separates professional products from consumer apps.
- Testing and validation: Render coded targets into synthetic imagery and measure detection recall and localization accuracy; run a double-marking experiment across operators to bound inter-operator variance.

### F-019 - Checkpoint accuracy assessment and reports

- Description: Evaluates reconstruction accuracy against withheld checkpoints, computing per-axis, horizontal and 3D RMSE in the project CRS, with leave-one-out control variants and PDF or CSV reports formatted for survey deliverables. The Pix4D quality report defines the expected shape of this artifact. Reports distinguish control quality classes and document every excluded checkpoint with a reason.
- User problem: Deliverables need defensible accuracy statements; teams hand-build spreadsheets from a few spot checks and omit methodology.
- Target user: Licensed surveyors, QA engineers, project managers
- Dependencies: F-018; F-023
- Required components: checkpoint residual engine; RMSE and bias statistics module; PDF and CSV report templates; control scheme comparison view
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Required for contract compliance; survey and engineering customers pay for deliverables that include these reports.
- Testing and validation: Golden dataset with surveyed checkpoints and known reconstruction error; computed statistics must match a reference implementation within rounding; report generation must be deterministic.

### F-020 - Manual tie point management

- Description: Places and edits manual tie points across images to stitch weak areas such as seams between flight days, vegetation edges and corridor turns, the Metashape MTP mechanism. GEO-OS adds guided suggestions that list zero-match image pairs inside user-drawn areas, so operators fix exactly the broken geometry.
- User problem: Blocks from different days or sensors drift apart at seams, and fixing them today is blind trial and error.
- Target user: Photogrammetry operators, production leads
- Dependencies: F-017
- Required components: cross-image point placement editor; zero-match pair finder within polygons; MTP residual tracking
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in professional tier; saves operator hours on multi-day projects.
- Testing and validation: Two-block synthetic dataset with a deliberate seam; the MTP workflow must close the seam to within checkpoint tolerance versus the unpatched baseline.

### F-021 - Dense point cloud generation

- Description: Multi-view stereo depth estimation fused into a dense colored point cloud at selectable quality and depth filtering, with output versioning and settings lineage. Metashape, Pix4D, RealityCapture and OpenMVS implement this; OpenDroneMap provides the open path. Results stream directly into the 3D viewer on completion.
- User problem: Dense reconstruction is the most expensive step, and users cannot see progress or reuse earlier runs when only a few settings change.
- Target user: Photogrammetry operators, surveyors, 3D analysts
- Dependencies: F-016; OpenMVS; OpenDroneMap
- Required components: MVS depth map workers (GPU); fusion and filtering stage; output versioning; progress streaming to viewer
- Provenance: existing-industry
- Complexity: very-high
- Priority: P0
- Commercial potential: Core compute product; the main per-job or subscription revenue driver alongside orthomosaics.
- Testing and validation: Benchmark wall clock and memory against OpenMVS defaults on fixed hardware; geometric accuracy at surveyed checkpoints must match Metashape within a stated band on the golden dataset.

### F-022 - Photogrammetric point cloud cleanup and classification

- Description: Cleans photogrammetry-derived clouds: statistical outlier removal, floating artifact removal and ground versus non-ground classification using cloth simulation (CloudCompare CSF) and morphological approaches (PDAL progressive morphological filter and SMRF), tuned for the noise structure of MVS clouds rather than LiDAR. Presets exist for construction, stockpile and terrain contexts.
- User problem: Raw dense clouds contain vegetation, cars and floating speckle that corrupt volumes and contours unless cleaned by hand in desktop tools.
- Target user: Photogrammetry operators, mining and construction surveyors
- Dependencies: F-021; PDAL; CloudCompare
- Required components: statistical outlier removal; ground filter chain (CSF, PMF, SMRF); manual segment reclassification; site-type cleanup presets
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included with processing; classified clouds are prerequisite for the volume features customers pay for.
- Testing and validation: Manually classified MVS cloud patches serve as reference; report per-class agreement and ground RMSE; presets must stay stable across releases via a regression suite.

### F-023 - DSM generation from imagery

- Description: Rasterizes the dense cloud into a digital surface model at chosen resolution with interpolation policy controls and a void mask marking interpolated areas over water and glass. Standard deliverable in Metashape, Pix4D and ODM. The DSM shares the project version tree with the orthomosaic so all raster products stay mutually consistent.
- User problem: Teams produce DSMs with extents and versions that do not match their orthomosaics, breaking change detection and volume work downstream.
- Target user: Photogrammetry operators, construction surveyors, GIS analysts
- Dependencies: F-021; GDAL
- Required components: rasterizer with hole policy; interpolated-area mask band; versioned raster store; CRS handling via PROJ
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Bundled deliverable; correctness here underpins the volume and monitoring products that drive renewals.
- Testing and validation: Rasterize a known cloud and verify sampled elevations match source points within tolerance; confirm the mask band correctly flags interpolation over water in reference imagery.

### F-024 - DTM extraction from imagery

- Description: Filters non-ground points and interpolates a bare-earth DTM with explicit handling of bridges and overpasses so deck structure is not baked into the ground, plus quality flags distinguishing observed from interpolated cells. Standard in photogrammetry suites and the ODM dem pipeline. The DTM is the base for cut-fill and contour products.
- User problem: Without a proper DTM, volumes and contours include parked trucks, stockpiles and structures, producing wrong earthwork numbers.
- Target user: Construction surveyors, earthwork engineers, GIS analysts
- Dependencies: F-022; F-023
- Required components: ground-class interpolation; bridge and overpass handling rules; observed versus interpolated quality flags
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Bundled deliverable feeding earthwork products; errors here create liability, so correctness is the pitch.
- Testing and validation: Synthetic scene with known ground plane plus objects: DTM RMSE against true ground within tolerance; a bridge deck case must follow deck edges without smearing.

### F-025 - Orthomosaic generation

- Description: Renders a georeferenced, seam-optimized orthomosaic from aligned images using the DSM for true orthorectification, with blending, per-image exposure compensation and tiled output as GeoTIFF and COG. The core deliverable of every photogrammetry product from Metashape to WebODM. Preview tiles stream while final quality layers render.
- User problem: Orthos are the deliverable clients judge first, and naive mosaics show ghosting at buildings and color seams between flight lines.
- Target user: Photogrammetry operators, surveyors, GIS analysts
- Dependencies: F-016; F-023; OpenDroneMap; GDAL
- Required components: true orthorectification renderer; seam optimizer (graph-cut class); exposure compensation; COG pyramid writer
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: The flagship deliverable customers pay per project or subscription for.
- Testing and validation: Golden dataset checks: geometric fidelity at checkpoints, no double edges on synthetic towers within tolerance, COG structure validated.

### F-026 - Orthomosaic seamline editing

- Description: Manual and semi-automatic seamline editing that drags seams away from problem areas such as cars, equipment and water glint, then re-blends only the affected tiles without re-running global processing. Pix4D provides seam editing in the desktop product. GEO-OS keeps seam edits as versioned overlays so the base ortho and the delivered ortho are both traceable.
- User problem: A dozen visible artifacts in a client deliverable otherwise force full reprocessing or external image editing that breaks georeferencing discipline.
- Target user: Photogrammetry operators, production leads, deliverable QA staff
- Dependencies: F-025
- Required components: seamline vector editor; local re-blend renderer; tile cache invalidation; seam edit history
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Deliverable-polish tool that reduces reprocessing cost for production teams; pro tier feature.
- Testing and validation: Move a seam across a synthetic parallax object and verify re-rendered tiles show a single crisp object while untouched tiles remain byte-identical, proving cache efficiency.

### F-027 - Orthomosaic retouching tools

- Description: Clone-stamp and patch tools constrained to georeferenced image space for repairing small ortho artifacts such as holes, smears and aircraft shadows, with an edit journal recording user, time and source patch. Touch-up of this kind exists in commercial mapping platforms. GEO-OS keeps every retouch reversible and traceable so delivered pixels remain auditable.
- User problem: Small blemishes otherwise ship in deliverables or get fixed in Photoshop, silently altering pixels clients will measure against.
- Target user: Deliverable QA staff, production leads, GIS analysts
- Dependencies: F-025
- Required components: georeferenced patch editor; patch source library across epochs; edit journal with tile attribution
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Convenience feature in pro tiers; cuts support escalations on deliverable polish.
- Testing and validation: Retouch a synthetic hole and verify edits are confined to the selection, georeferencing is unchanged, and the journal entry is complete.

### F-028 - Textured 3D mesh generation

- Description: Builds triangulated meshes from the dense cloud and bakes image textures with atlas packing, exporting OBJ, FBX and glTF at quality tiers matched to end use such as web viewing, 3D printing and analysis. Metashape, RealityCapture and the ODM mesh step are the references. Tier presets record settings lineage for reproducibility.
- User problem: Clients need light models for viewing and heavier meshes for engineering, and regenerating with different settings is trial and error.
- Target user: Reality capture specialists, 3D analysts, drone service providers
- Dependencies: F-021; OpenMVS
- Required components: meshing kernel (Poisson-class and voxel approaches); texture baker with atlas packer; format writers (OBJ, FBX, glTF); quality tier presets
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: 3D deliverables are a growing revenue line for drone service providers; tier presets let them price by use case.
- Testing and validation: Report manifoldness and atlas statistics on the golden dataset; fidelity scored against reference renders; file size targets per tier verified.

### F-029 - Mesh simplification and repair for drone models

- Description: Decimates drone meshes to target budgets with quadric edge collapse (the MeshLab and meshoptimizer class of tools), removes non-manifold debris, closes holes and recomputes normals, then re-tiles for streaming the way Cesium ion handles uploaded meshes. Before-and-after geometry metrics document the loss.
- User problem: Photogrammetry meshes are far too heavy for web viewers, and teams juggle desktop tools plus paid cloud services to get usable LOD.
- Target user: Reality capture specialists, GIS analysts, web deliverable producers
- Dependencies: F-028; MeshLab; meshoptimizer; Cesium ion
- Required components: quadric decimation worker; hole fill and normal fixer; 3D Tiles re-tiler; geometry quality metrics
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included with mesh deliverables; keeps viewing workloads inside the platform instead of paid conversion services.
- Testing and validation: Simplify the golden mesh to a 10 percent triangle budget and verify Hausdorff distance stays within the published band and streams in a CesiumJS reference viewer.

### F-030 - Nadir mapping workflow preset

- Description: One-click pipeline preset for standard 2D mapping: capture settings, alignment, dense cloud, DSM, DTM and ortho with proven defaults per camera, producing the conventional deliverable set end to end. DJI Terra quick products and Pix4Dmapper default templates cover comparable workflows. GEO-OS presets are open, editable and exportable.
- User problem: New operators drown in dozens of processing parameters while each production lead maintains private recipes in spreadsheets.
- Target user: New drone mapping operators, production leads, trainers
- Dependencies: F-001; F-023; F-024; F-025
- Required components: preset store; pipeline orchestrator wiring; preset import and export; per-camera default tables
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Onboarding accelerator included in every tier; drives time-to-first-deliverable.
- Testing and validation: Run the preset end to end on the golden dataset and compare outputs against expert-tuned reference processing; deltas must stay within stated tolerance.

### F-031 - Oblique and facade workflow with nadir fusion

- Description: Combined workflow that ingests nadir and oblique sets together, weights views in alignment and meshing by pitch and texture sharpness, and prioritizes facade texture for vertical structures while protecting ortho quality from oblique artifacts. Mixed nadir and oblique processing is standard capability in Metashape, RealityCapture and DJI Terra smart 3D workflows.
- User problem: Facade detail is lost when only nadir imagery is processed, but mixing oblique sets naively can degrade the ortho customers expect.
- Target user: Reality capture specialists, inspection teams, 3D model producers
- Dependencies: F-015; F-028
- Required components: per-image pitch routing; multi-view weighting in meshing; facade texture priority pass; split ortho and mesh outputs
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Inspection and reality modeling teams pay for facade-grade models of towers and structures.
- Testing and validation: Tower dataset flown nadir-only versus nadir plus oblique: facade texture sharpness and vertical checkpoint accuracy must improve measurably with the combined workflow.

### F-032 - Stockpile volume computation

- Description: Computes stockpile volumes from drone DSMs, DTMs or classified clouds against a chosen base reference (interpolated toe, custom plane, previous terrain), with per-pile editing, tonnage conversion from material densities and incremental inventory over time. DroneDeploy, Propeller and Pix4D established this as the leading drone survey use case. Reports state the reference surface and method so numbers are auditable.
- User problem: Sites need monthly inventory numbers they can defend commercially, not pretty maps with undocumented volume math.
- Target user: Mine surveyors, aggregate site managers, construction earthwork teams
- Dependencies: F-022; F-023; F-024
- Required components: reference surface builder (plane, polygon, terrain); volume integrator with cut and fill modes; pile boundary editor; density-based tonnage converter; volume history series
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Aggregates and mining operations are the highest-retention paying segment; volume tracking is the anchor use case.
- Testing and validation: Synthetic cones and prisms with analytic volumes: computed error within tolerance across resolutions; reproduce a toe polygon case against manual calculation.

### F-033 - Cut-and-fill volume against design surfaces

- Description: Compares as-built drone surfaces against imported design surfaces (LandXML TINs, grading plans) to produce cut, fill and net volumes plus a colorized difference map tracked against budgets over time. Civil contractors run equivalents in DroneDeploy and Propeller today. Design import, comparison and reporting stay linked to the same versioned survey data as everything else.
- User problem: Earthwork reconciliation against design happens in CAD with stale surfaces instead of on current drone terrain.
- Target user: Civil engineers, earthwork estimators, construction project managers
- Dependencies: F-023; F-032
- Required components: design surface importer (LandXML, TIN); surface differencing engine; cut-fill color map; progress volume tracker
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Heavy-civil contractors pay because cut-fill numbers drive payment applications.
- Testing and validation: Design TIN versus manufactured as-built surface with known cut and fill: engine totals must match analytic values; LandXML round trip validated.

### F-034 - Gap detection and automatic re-flight generation

- Description: After processing, detects coverage holes, weak-overlap zones and alignment voids, then generates ready-to-fly re-flight missions covering only the deficient areas and queues them to the pilot task view. No mainstream product currently closes the loop from QC defect to a targeted re-flight mission automatically. This turns re-flights from a manual chore into a one-click task with minimal flight time.
- User problem: QC finds a hole and someone re-plans a flight from memory, usually over-collecting or missing the actual gap.
- Target user: Drone pilots, production leads, enterprise mapping teams
- Dependencies: F-001; F-007; F-017; F-025
- Required components: coverage void detector; weak tie density raster; minimal-area re-flight mission generator; task queue to pilot devices
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Enterprise differentiator because re-flights cost mobilization money; customers directly value automated gap closure.
- Testing and validation: Simulate holes in coverage and verify the detector finds all planted holes at configured sensitivity; generated missions must cover the holes with correct overlap and no wasted rows in simulation.

### F-035 - Multispectral radiometric calibration and reflectance maps

- Description: Processes multispectral sets (five-band MicaSense class, DJI multispectral) with calibration panel and sun sensor corrections into per-band reflectance maps rather than raw DN mosaics, including band-to-band registration and vignette correction. Pix4Dfields and MicaSense tooling define the standard approach. Reflectance maps are the comparability foundation for index maps and time series.
- User problem: Raw multispectral mosaics are not comparable across dates or flights, so index maps misrepresent crop vigor trends.
- Target user: Agronomy service providers, precision agriculture specialists, researchers
- Dependencies: F-025; F-012
- Required components: sun sensor and panel correction chain; band-to-band registration; vignette and irradiance correction; per-band reflectance map outputs
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Agronomy service providers and input companies pay for comparable reflectance products; the agriculture department consumes these outputs.
- Testing and validation: Calibration panel captures across dates must map to consistent reflectance within panel tolerance; synthetic gradient targets must be recovered linearly.

### F-036 - Multispectral index map generation

- Description: Computes vegetation and water indices (NDVI, NDRE, NDWI, GNDVI and user-defined formulas) from calibrated reflectance maps, validating band availability per formula, and exports zonation polygons ready for prescription workflows. Pix4Dfields covers the standard index set. Agronomic interpretation belongs to the agriculture department; this feature guarantees correct, comparable index rasters.
- User problem: Analysts hand-compute indices in desktop GIS with wrong band mappings, and zones are not reproducible from flight to flight.
- Target user: Precision agriculture specialists, agronomists, farm advisors
- Dependencies: F-035; GDAL
- Required components: index formula engine with band validation; zonation segmentation; prescription-ready polygon export; index time series store
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included with multispectral processing; sticky because index history accumulates value across seasons.
- Testing and validation: Index outputs validated against independent numerical references on test rasters; formula validation must reject band mismatches with clear errors.

### F-037 - Thermal radiometric mapping

- Description: Processes radiometric thermal imagery (FLIR and DJI Zenmuse R-JPEG class) into calibrated temperature rasters, applying emissivity, distance, humidity and atmospheric parameters from metadata, and renders temperature-calibrated orthomosaics. Non-radiometric cameras are flagged and processed as apparent temperature only. FLIR tooling and thermography workflows in commercial photogrammetry products define the pattern.
- User problem: Thermal JPGs processed without radiometric handling produce pretty but meaningless temperature maps that fail inspection audits.
- Target user: Thermal inspection specialists, solar and electrical inspectors, building envelope auditors
- Dependencies: F-025; F-012
- Required components: R-JPEG metadata parser; emissivity and atmospheric correction chain; temperature ortho renderer; calibrated versus apparent mode flags
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Electrical inspection, solar and building-envelope contractors pay for defensible temperature deliverables.
- Testing and validation: Blackbody reference captures at known temperatures must recover within stated accuracy; metadata round trips verified across supported camera families.

### F-038 - Thermal and RGB co-registration

- Description: Registers narrow-field thermal imagery to wide RGB imagery using per-frame homography or full co-registration inside the reconstruction, with rig offset models and lens profiles per camera pair, so thermal anomalies land on the correct visible features. Pix4D thermography workflows and FLIR tooling handle variants of this, and it remains a persistent fleet pain point.
- User problem: Unregistered thermal overlays miss building corners by meters, so a hot spot cannot be tied to the exact panel or joint.
- Target user: Thermal inspection specialists, QA engineers, camera rig integrators
- Dependencies: F-015; F-016; F-037
- Required components: rig offset model store; homography and dense registration modes; overlay QA checker with control points
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Inspection teams pay because unregistered thermal products are rejected by asset owners.
- Testing and validation: Synthetic dual-rig renders with known offsets must be recovered within subpixel to stated tolerance; field imagery QA via annotated corner controls.

### F-039 - Radiometric consistency across flights

- Description: Normalizes brightness and color across flights, cameras and dates using histogram alignment, anchor-image selection and optional reflectance targets so multi-session projects do not show tonal jumps at seams. Photogrammetry suites balance color within a project; cross-date consistency is handled weakly in practice. Essential for construction time series and automated change detection.
- User problem: Weekly site flights render as a patchwork of tonally different mosaics, undermining progress comparisons and change detection.
- Target user: Monitoring program managers, production leads, GIS analysts
- Dependencies: F-014; F-025
- Required components: global histogram alignment; anchor image selection; per-flight lookup table store; cross-epoch tone QA view
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included with monitoring subscriptions; quality here is why customers renew monitoring contracts.
- Testing and validation: Two-date synthetic scenes with a known gain shift: normalization must reduce inter-flight tone distance while preserving true reflectance differences.

### F-040 - Processing queue and resource management

- Description: Central job queue for photogrammetry stages across GPU nodes and field laptops, with priority lanes, per-project quotas, retry policies, checkpoint resume and job accounting that answers which project consumed which resources. WebODM node orchestration and cloud offerings cover single-cluster versions. Offline nodes synchronize results when connectivity returns.
- User problem: Processing bottlenecks silently serialize behind one workstation, and nobody can answer which project used which GPU hours.
- Target user: Production leads, IT operations, processing service providers
- Dependencies: F-021; F-025
- Required components: distributed job queue (Celery and Redis class); GPU worker registry with capability tags; quota and priority policies; job accounting ledger; offline node sync protocol
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Backbone of processing subscriptions; quotas meter usage for pricing tiers.
- Testing and validation: Chaos test killing workers mid-stage and verify resume from checkpoints without duplicate outputs; quota enforcement verified with concurrent projects.

### F-041 - Progressive preview during processing

- Description: Streams low-fidelity intermediates (sparse preview, coarse ortho draft, mesh proxy) into the viewer while heavy stages run, upgrading fidelity as stages complete. Cloud products show rapid previews at fixed milestones; continuous streaming of intermediates through one viewer is not standard in open pipelines. Field teams start QA before the final render finishes.
- User problem: Teams wait hours staring at progress bars before they can see whether anything is wrong with the block.
- Target user: Photogrammetry operators, field QA staff, client-facing project managers
- Dependencies: F-015; F-025; CesiumJS; Potree
- Required components: intermediate artifact publisher; tile-level preview renderer; progressive fidelity switcher; stage-to-viewer event bus
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Perceived-speed feature that improves trial conversion and cuts support tickets; bundled in cloud tiers.
- Testing and validation: Coarse preview must render shortly after stage start on the golden dataset; final tiles replace previews without reload; throttled-network test remains functional at 5 Mbps.

### F-042 - In-flight acquisition quality feedback loop

- Description: During mapping flights, a lightweight onboard or ground-station pass scores incoming frames for blur, exposure and expected overlap from live telemetry, and triggers targeted re-shoot of failing rows before landing. No mainstream consumer-grade pipeline closes this loop in real time today; it builds on existing live-mapping plumbing. The goal is zero-defect acquisition on sites with one-shot access.
- User problem: Acquisition defects are discovered after landing, when re-flighting means another mobilization and site access window.
- Target user: Drone pilots, fleet operations managers, time-critical survey crews
- Dependencies: F-001; F-010; F-013
- Required components: streaming frame scorer (edge contrast, exposure); overlap monitor from live telemetry; re-shoot task injector; pilot alert channel
- Provenance: proposed
- Complexity: very-high
- Priority: P3
- Commercial potential: Premium fleet feature for contractors with tight site windows; also a hardware partnership hook with drone vendors.
- Testing and validation: Hardware-in-loop simulation with synthetic video and telemetry streams injecting blur and overlap gaps; the system must flag failures and schedule re-shoot rows that fill exactly the planted gaps.

### F-043 - Reprocessing lineage and settings versioning

- Description: Every processing run records its full settings, input versions and dependency graph so any output can be regenerated, diffed across settings changes and audited, with content hashing of inputs and outputs. Products re-run projects but rarely expose complete lineage of settings and inputs as first-class data. This is the governance backbone for production photogrammetry at scale.
- User problem: Nobody can explain why last month's ortho differs from this month's when nothing was flown, because settings and inputs are not versioned.
- Target user: Production leads, QA managers, enterprise data governance staff
- Dependencies: F-040; F-025
- Required components: settings schema store; input and output content hashing; lineage graph database; settings diff viewer; reproduce-from-lineage runner
- Provenance: hybrid
- Complexity: high
- Priority: P1
- Commercial potential: Enterprise governance requirement; organizations delivering contractual products pay for auditability.
- Testing and validation: Reproduce a historical run from lineage and assert match within documented nondeterminism bounds; tamper one hash and the audit view must flag it.

### F-044 - Inspection flight documentation

- Description: Structured inspection mode tying each captured frame to an asset ID, defect annotations, flight metadata and pilot notes, producing per-asset evidence bundles of annotated imagery plus log excerpts exportable to maintenance systems. Pix4Dinspect and industrial inspection platforms established the pattern. Inspection records live in the same project tree as mapping deliverables.
- User problem: Inspection photos end up in camera-roll folders with no link to the tower, panel or joint they document, so findings are hard to file or defend.
- Target user: Inspection pilots, asset integrity engineers, maintenance planners
- Dependencies: F-010; F-012; F-049
- Required components: asset registry binding; per-image annotation editor; evidence bundle exporter (PDF, media, log excerpts); inspection checklist templates
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Inspection teams in energy, telecom and bridges pay per asset or per seat; bundles feed maintenance systems they already own.
- Testing and validation: Scripted inspection of a synthetic asset set: every exported bundle must reference valid asset IDs and complete metadata; round trip into a sample maintenance schema.

### F-045 - Vertical structure inspection annotation

- Description: Oblique-image annotation for towers, chimneys, bridges and facades with height-from-pose readouts, so a mark on image 312 resolves to a height on the structure and defects can be tracked across inspection epochs with before-and-after imagery. Specialized inspection products offer parts of this; GEO-OS keeps it inside the general platform with defect status workflows.
- User problem: Asset owners need defects located on the structure rather than on a photo number, and need to know whether a defect grew since the last flight.
- Target user: Asset integrity engineers, inspection pilots, structure owners
- Dependencies: F-016; F-044; F-049
- Required components: pose-based height readout; structure-relative defect records; epoch comparison view; defect status workflow
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Asset owners pay for defensible inspection records; supports recurring inspection contracts.
- Testing and validation: Calibrated synthetic tower with defects at known heights: readout error within tolerance; epoch comparison must detect planted growth in position and size.

### F-046 - Multi-date change detection between surveys

- Description: Differences orthomosaics, elevation models and meshes across survey epochs with co-registration QC, change masks thresholded by measurement uncertainty, and per-area change reporting tuned for construction and mining monitoring. DroneDeploy progress and change tooling and Pix4D projects cover variants. Elevation change statements carry error bars derived from checkpoint RMSE.
- User problem: Clients ask what changed between flights and get eyeballed comparisons in PDF viewers instead of quantified, registered change maps.
- Target user: Construction monitors, mine surveyors, GIS analysts
- Dependencies: F-019; F-023; F-025
- Required components: inter-epoch co-registration estimator; raster and mesh differencing; uncertainty-thresholded change masks; change report generator
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Monitoring subscriptions; defensible change numbers prevent disputes that cost customers money.
- Testing and validation: Synthetic two-epoch terrain with known edits (cut, fill, added building): changes must localize within tolerance and below-uncertainty noise must be suppressed.

### F-047 - Construction progress tracking with volume history

- Description: Maintains a per-site timeline of flights, orthos, volumes and progress percentages against baselines and schedules, rollable into client-facing progress reports. DroneDeploy progress reports and Propeller dashboards are the commercial pattern. GEO-OS links the timeline to the same versioned data as engineering deliverables instead of a separate reporting silo.
- User problem: Project managers stitch together weekly PDFs by hand and lose the numerical history that supports payment applications and dispute defense.
- Target user: Construction project managers, owner representatives, drone service providers
- Dependencies: F-032; F-046
- Required components: site timeline store; volume history series; baseline and schedule comparison; progress report generator
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: GCs and owners pay for progress visibility; drives weekly active usage that anchors subscriptions.
- Testing and validation: Synthetic twelve-week site with scripted edits: timeline metrics must reproduce the scripted volumes; report exports validated for schema stability.

### F-048 - Photogrammetric measurement tools

- Description: Measurement suite operating on platform outputs: distance, area, perimeter and slope on orthos; 3D point, height, profile and volume on clouds and meshes, all with uncertainty readouts derived from checkpoint RMSE and GSD. Every photogrammetry product includes variants; GEO-OS consolidates them with consistent uncertainty display, and measurements persist as project artifacts with provenance.
- User problem: Measurements taken in different tools carry different assumptions and no error context, so downstream decisions rely on numbers of unknown quality.
- Target user: Surveyors, GIS analysts, engineers reviewing drone deliverables
- Dependencies: F-019; F-021; F-025
- Required components: 2D and 3D measure interactions; uncertainty propagation from QC statistics; measurement store with provenance; CSV and DXF export
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Included across tiers; measurement quality is a frequent deciding factor in competitive evaluations.
- Testing and validation: Measure synthetic known geometries and verify errors are consistent with the stated uncertainty model; DXF export validated in a CAD viewer.

### F-049 - Camera-pose measurement in single oblique images

- Description: Measures distances, widths and heights directly in single oblique photos using the drone's calibrated pose and a reference surface drawn from terrain or structure models, for quick field answers without reconstruction. Inspection tools measure on facades in narrow contexts; general pose-based measurement across arbitrary scenes is not a standard product capability. Confidence bands widen when the reference surface is weak.
- User problem: Field staff want a rough height or width answer now, not after a full processing run.
- Target user: Inspection pilots, field engineers, site managers
- Dependencies: F-016; F-031
- Required components: pose-based projection engine; reference surface sampler; in-image measurement UI; confidence display from surface quality
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Pro-tier utility that shortens feedback loops for inspection teams; cheap to maintain once calibration data exists.
- Testing and validation: Synthetic scenes with known object dimensions at varied poses: errors must stay bounded by reference surface quality; flat-earth assumptions must visibly widen confidence bands.

### F-050 - Video ingestion for mapping

- Description: Extracts georeferenced frames from drone video (H.264 and H.265 with embedded DJI-style metadata tracks), filters by quality and decimates by overlap, then feeds the still-image pipeline, enabling mapping from footage when stills were not captured. Metashape and DJI Terra support video import. The feature states accuracy expectations honestly relative to still-image workflows.
- User problem: Crews sometimes return with only video; without ingestion the footage is unusable for mapping and the flight is wasted.
- Target user: Drone pilots, emergency mapping teams, production leads
- Dependencies: F-012; F-015; FFmpeg
- Required components: video demuxer with metadata extraction; frame decimation by predicted overlap; quality gate; handoff to the still pipeline
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Rescue feature that saves otherwise wasted flights; included in pro tiers.
- Testing and validation: Fly a synthetic orbit video with embedded metadata: extracted frames must reconstruct a usable block with the stated accuracy loss versus the stills baseline.

### F-051 - Live mapping during flight

- Description: Progressive 2D mapping streamed to the ground station and web viewers during flight, giving low-resolution ortho coverage within minutes of takeoff for situational awareness and mid-flight tasking changes. DJI Terra live mapping and emergency rapid-mapping products demonstrate feasibility. Live layers route through the same streaming viewer as final products.
- User problem: Commanders and clients on site cannot see emerging coverage until hours after landing, delaying decisions in time-critical work.
- Target user: Emergency response teams, security operations, client-facing project managers
- Dependencies: F-015; F-041; CesiumJS
- Required components: live ingest over tether or cloud link; incremental alignment and quick mosaic; web live layer; coverage status overlay
- Provenance: existing-industry
- Complexity: very-high
- Priority: P2
- Commercial potential: Emergency response and security buyers pay for rapid mapping capability; strong reference-account value.
- Testing and validation: Replay a recorded flight through the live pipeline: first usable tiles within the stated time budget on fixed hardware; coverage overlay must match the flown path exactly.

### F-052 - Processing cost and duration predictor

- Description: Predicts processing duration, GPU hours and storage for planned or ingested jobs from image count, resolution, extent and settings, drawing on historical job telemetry, and warns before a job exceeds quotas. Vendors show loose estimates at best; a predictor trained on fleet telemetry is a GEO-OS proposal. Also powers customer quoting for processing services.
- User problem: Quoting jobs and planning GPU capacity is guesswork, and surprises surface mid-job when budgets are committed.
- Target user: Production leads, processing service operators, sales estimators
- Dependencies: F-040
- Required components: telemetry feature store; duration and cost regression model; quota pre-check hooks; quote helper export
- Provenance: proposed
- Complexity: medium
- Priority: P3
- Commercial potential: Internal operations tool that also feeds customer-facing quotes in a processing marketplace model.
- Testing and validation: Backtest on historical jobs with a held-out split; report the error distribution of predicted versus actual durations; measure the quota pre-check false positive rate.

### F-053 - End-to-end survey provenance chain

- Description: Content-hashed provenance graph linking every deliverable region back through processing versions to source images, flight logs, pilot, airframe and control records, exportable as an audit bundle verifiable by third parties. No mainstream drone platform offers deliverable-level provenance at this depth, while production surveying increasingly demands it. Designed to satisfy quality-management audits without naming specific certification schemes.
- User problem: When a client or regulator questions a deliverable, reconstructing who flew what, with which control and which settings, takes days of forensics.
- Target user: Licensed surveyors, QA managers, public-sector procurement reviewers
- Dependencies: F-010; F-018; F-019; F-043
- Required components: provenance graph service; content hashing pipeline; audit bundle exporter; third-party verification tool
- Provenance: proposed
- Complexity: very-high
- Priority: P2
- Commercial potential: Enterprise and public-sector compliance buyers; provenance accumulates value over time and strongly locks in accounts.
- Testing and validation: Generate a deliverable, sample random pixels and resolve the full provenance path; tamper one input file and verification must fail; bundles validated by an independent checker implementation.

### F-054 - PPK and RTK geotag refinement

- Description: Ingests base and rover GNSS data (RINEX), runs PPK to centimeter-class camera positions with correct antenna geometry and lever arm handling, and writes refined geotags into the pipeline, following the RTKLIB and Emlid Studio patterns and Metashape PPK import behavior. Handles base shift, antenna height and datum conversion transparently with a QC report of fix rates and residuals.
- User problem: PPK processing happens in disconnected tools, and mistakes in antenna height or base coordinates silently corrupt mapping accuracy.
- Target user: Licensed surveyors, PPK workflow specialists, mapping engineers
- Dependencies: F-014; PROJ; RTKLIB
- Required components: RINEX base and rover ingest; PPK engine integration; antenna and lever arm model; datum and CRS transformation chain; PPK QC report (fix rate, residuals)
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: The survey-grade segment pays for centimeter workflows; this feature is the accuracy anchor of the premium tier.
- Testing and validation: Process a published PPK dataset with a known solution: fix rate and residual statistics must match reference tooling within tolerance; wrong antenna height must trigger plausibility warnings.

### F-055 - Mission sharing and fleet tasking

- Description: Publishes planned missions to pilot devices with role-based assignment, pre-flight checklists and completion tracking, and shares project results with clients through expiring links and viewer permissions. DroneDeploy team and fleet features and cloud share links cover the commercial pattern. GEO-OS ties tasks and shares to the same project tree and provenance chain as processing.
- User problem: Tasking pilots over chat apps disconnects flight execution from the project record, and client sharing needs IT-blessed access control.
- Target user: Fleet operations managers, drone service providers, client account managers
- Dependencies: F-001; F-053
- Required components: mission assignment service; pilot mobile task view; completion and deviation tracking; expiring share links with viewer permissions
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: Core SaaS coordination value with seat-based pricing, following the DroneDeploy team plan model.
- Testing and validation: Concurrent tasking with multiple simulated pilots: permission matrix enforced, expired links deny access, and checklist deviations are logged.

