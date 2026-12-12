# Department G: 3D Geospatial Computing

60 features (target 60).

### G-001 - Interactive 3D globe viewer

- Description: WebGL globe with WGS84 ellipsoid rendering, multiple projections (3D perspective, Columbus view, orthographic), imagery basemap layers, entity rendering and camera navigation with tilt and heading. This is the CesiumJS core competency and the platform's 3D entry surface. GEO-OS wraps it with project context, layer management and platform styling rather than reimplementing rendering.
- User problem: Users need one consistent 3D entry point for all scenes instead of juggling separate viewers per data type with divergent navigation conventions.
- Target user: GIS analysts, 3D visualization specialists, planners, engineers
- Dependencies: CesiumJS; WebGL
- Required components: CesiumJS-based globe renderer; layer manager integration; camera and navigation controls; atmosphere and lighting environment; performance HUD
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Included in every tier; the globe is the platform surface that other paid capabilities plug into.
- Testing and validation: Visual regression suite against CesiumJS reference scenes; frame rate and memory budgets on mid-range hardware with representative layer stacks; projection math unit tests.

### G-002 - Streaming global terrain (quantized mesh)

- Description: Streams multi-resolution quantized-mesh terrain tiles globally with client-side LOD, including ocean rendering and water masks, so the globe shows real elevation everywhere instead of a flat ellipsoid. Cesium World Terrain via Cesium ion and open terrain tile stacks establish the pattern. GEO-OS supports both hosted global terrain and self-hosted tilesets side by side.
- User problem: Flat-ellipsoid globes misrepresent every mountainous project, and teams lack a reliable path to stream their own high-resolution terrain alongside global base terrain.
- Target user: GIS analysts, 3D visualization specialists, infrastructure engineers
- Dependencies: G-001; G-048; CesiumJS; quantized-mesh
- Required components: quantized-mesh tile client; terrain provider registry (global plus project); water mask and ocean rendering; tile cache with offline capture
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Global terrain licensing costs money (the Cesium ion model); GEO-OS can offer self-hosted open terrain to differentiate and premium hosted terrain for convenience.
- Testing and validation: Terrain sampling accuracy at known peaks and valleys versus source DEM; streaming behavior under throttled network; offline capture round trip.

### G-003 - OGC 3D Tiles rendering engine

- Description: Renders OGC 3D Tiles tilesets (b3dm, i3dm, pnts and glTF content, implicit tiling, subtree availability) from any conformant source with screen-space-error refinement, tile caching and styling hooks. 3D Tiles is the OGC community standard used by CesiumJS, Cesium ion, Google Photorealistic 3D Tiles and city platforms such as PLATEAU. GEO-OS treats 3D Tiles as its primary 3D exchange format.
- User problem: 3D data arrives in incompatible vendor formats, so organizations reconvert assets for every new tool instead of standardizing on one streaming format.
- Target user: GIS analysts, platform engineers, smart-city program managers
- Dependencies: G-001; 3D Tiles; glTF
- Required components: 3D Tiles 1.1 conformant loader; implicit tiling and subtree handling; tile cache and memory governor; styling engine hooks
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Table stakes for enterprise 3D; enables consuming paid tilesets (Google tiles, vendor city models) inside GEO-OS subscriptions.
- Testing and validation: Conformance suite against published 3D Tiles sample tilesets; memory stability on long sessions; styling application verified across b3dm and i3dm content.

### G-004 - Massive point cloud streaming (Potree style)

- Description: Streams billion-scale point clouds via octree LOD (Potree and Entwine EPT class) with view-dependent point budgeting, screen-size point sizing and progressive display, in both desktop and web clients. Potree and Cesium ion point cloud tiling prove the approach at national scale. GEO-OS connects the streaming client to platform-managed cloud stores.
- User problem: LiDAR and photogrammetry clouds of hundreds of gigabytes crash desktop viewers, so stakeholders cannot access the data their teams already paid to collect.
- Target user: Surveyors, LiDAR analysts, infrastructure managers
- Dependencies: G-034; Potree; Entwine; WebGL
- Required components: octree and EPT streaming client; point budget and LOD governor; classification and attribute filters; desktop and web parity layer
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Included in professional tier; large-cloud hosting and conversion sold as storage and processing services.
- Testing and validation: Load a reference national-scale cloud; measure load-to-first-point and interaction latency; attribute filter correctness on synthetic clouds with known class mix.

### G-005 - Photogrammetry mesh ingestion and tiling

- Description: Imports drone and terrestrial photogrammetry meshes (OBJ, FBX, glTF, RealityCapture and Metashape exports), georeferences them, simplifies as needed, and converts to streamed 3D Tiles, the pipeline Cesium ion offers commercially. GEO-OS embeds the same capability for user-owned infrastructure with full settings control. Includes texture handling and texture-compression choices.
- User problem: Project meshes sit as giant OBJ files that no stakeholder can open, while cloud conversion services cost recurring money per asset.
- Target user: Drone mapping teams, GIS analysts, digital twin builders
- Dependencies: G-003; G-029; G-031; Cesium ion
- Required components: mesh importer with format sniffing; georeferencing workflow; tiling worker producing b3dm and glTF tiles; texture compression pipeline (KTX2)
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Replaces per-asset conversion fees; billed via platform storage and processing quotas.
- Testing and validation: Round-trip a known mesh through import to tileset; geometric deviation from source within tolerance; acceptable texture visual diff; streaming verified in the reference viewer.

### G-006 - 3D city model composition

- Description: Assembles city-scale building models from footprints with heights, roof shapes and textures at graduated LODs (block models, extruded, roof-structured, photoreal), aligned with CityGML and 3D Tiles conventions as used by national programs like Japan's PLATEAU. Supports mixing source qualities per district and updating districts independently. Includes terrain integration so buildings sit correctly.
- User problem: City models exist as fragments in different LODs and formats; assembling a coherent city scene for planning takes bespoke scripting per project.
- Target user: Urban planners, smart-city engineers, municipal GIS teams
- Dependencies: G-003; G-008; CityGML; 3D Tiles
- Required components: footprint-to-solid extruder with roof templates; LOD harmonization rules; CityGML importer; district-based tileset assembly
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Public-sector planning departments and smart-city vendors pay for city model pipelines; consulting and setup services around it.
- Testing and validation: Load PLATEAU-style sample datasets and verify building counts, heights and placement; terrain conformance (no floating or embedded buildings) checked automatically.

### G-007 - Procedural city modeling rules engine

- Description: Applies rule-based procedural generation (CityEngine CGA style) to turn footprints and attributes into detailed building geometry with facades, roofs and street furniture, driven by editable rules rather than hand modeling. CityEngine is the category reference; open implementations are thinner. Enables massing studies and scenario generation at city scale.
- User problem: Detailed 3D for whole districts cannot be hand-modeled, and planners need to see code-change consequences on build-out geometry quickly.
- Target user: Urban designers, planners, real estate developers
- Dependencies: G-006
- Required components: rule authoring UI with live preview; rule library (facades, roofs, setbacks); batch generation worker; scenario variant storage
- Provenance: existing-industry
- Complexity: very-high
- Priority: P2
- Commercial potential: Advanced planning and AEC upsell; strong differentiator against basic GIS 3D stacks.
- Testing and validation: Golden rule sets must produce deterministic geometry; regeneration across platform versions compared geometrically; performance benchmark on district-scale batch runs.

### G-008 - Raster draping and vector clamping to 3D surfaces

- Description: Drapes imagery and raster layers over terrain and meshes with configurable drape targets and draws vector features clamped to ground, relative to ground, or at absolute height with per-feature overrides. Standard behavior in CesiumJS entities and ArcGIS 3D. Handles drape precedence between multiple rasters and correct sampling along draped lines.
- User problem: Vectors float above or sink into terrain, and plans drawn in 2D misalign when visualized in 3D, undermining trust in scenes.
- Target user: GIS analysts, engineers, planners
- Dependencies: G-001; G-002
- Required components: clamp mode engine (ground, relative, absolute); raster drape compositor; per-feature height overrides; drape sampling QA probes
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Included in every tier; correctness here is what makes all other 3D layers usable.
- Testing and validation: Synthetic terrain with vectors at all clamp modes; sampled heights must equal expected values within tolerance; multi-raster drape precedence rules tested.

### G-009 - 3D measurement tools (distance, area, volume, height)

- Description: Interactive measurements directly in the 3D scene: point-to-point geodesic and scene distance, polygon area on terrain or tilted surfaces, object height via two-point vertical probing, and volume of user-defined regions between surfaces. ArcGIS 3D Analyst and Cesium-based viewers offer comparable tools. GEO-OS adds uncertainty hints from terrain and mesh quality metadata.
- User problem: Stakeholders ask simple spatial questions in reviews and currently get answers from ad-hoc desktop sessions that are hard to reproduce.
- Target user: Engineers, GIS analysts, planners, site managers
- Dependencies: G-001; G-002; G-006
- Required components: measure interaction toolkit; geodesic math (ellipsoid-correct); surface sampling for area and volume; measurement persistence with attribution
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Included in professional tiers; measurement is a top-three used capability in 3D GIS reviews.
- Testing and validation: Measured values on synthetic scenes with known ground truth; ellipsoidal distance accuracy versus a reference geodesic library; volume convergence across terrain resolutions.

### G-010 - 3D feature digitizing and editing

- Description: Creates and edits features directly in the 3D scene with snap-to-terrain drawing, vertex editing at height, extrusion to solids, and synchronized dual 2D and 3D views so edits stay consistent with the GIS database. Qgis2threejs and ArcGIS Pro editing show partial patterns; full round-trip 3D editing synced to a spatial database is not standard in open GIS. GEO-OS writes edits to the same feature store as 2D editing.
- User problem: Any 3D correction means exporting to desktop GIS, editing, and re-importing, so 3D layers rot while 2D data stays current.
- Target user: GIS analysts, utilities editors, campus and facility managers
- Dependencies: G-008; PostGIS; WebGL
- Required components: 3D vertex and edge editor; terrain snapping engine; solid extrusion editor; 2D and 3D edit sync bus; PostGIS write-through
- Provenance: hybrid
- Complexity: very-high
- Priority: P1
- Commercial potential: Professional editor capability included in pro tiers; reduces external tool spending for AEC and utilities.
- Testing and validation: Edit round trips (create, move, extrude, delete) verified in PostGIS; concurrent edit conflict handling; snapping accuracy on steep terrain.

### G-011 - Terrain and vertical exaggeration control

- Description: Scene-wide vertical exaggeration factor for terrain and elevation-based layers with sensible per-layer handling (exaggerate terrain but keep buildings true, or vice versa), plus per-layer vertical offsets. ArcGIS Pro and Cesium-based tools offer scene exaggeration. GEO-OS makes the factor explicit and stamps it into exports so screenshots are honest.
- User problem: Gently sloped sites look flat in true-scale scenes, so reviewers misread terrain; exaggeration applied blindly distorts analysis views.
- Target user: GIS analysts, geologists, planners
- Dependencies: G-002; G-003
- Required components: scene exaggeration control; per-layer exaggeration policy; exaggeration watermark in exports; vertical offset tool
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Included in every tier; small feature with outsized usability impact.
- Testing and validation: Exaggeration factor applied consistently across terrain and draped layers in automated scene comparisons; export watermark presence asserted.

### G-012 - Sun and shadow analysis over time

- Description: Positional sun lighting with animation across day and year, shadow accumulation views, and fixed-date study bookmarks for design and planning reviews. ArcGIS 3D Analyst shadow analysis and CesiumJS lighting cover the fundamentals. GEO-OS renders shadow casting from tilesets and models with documented accuracy limits relative to true solar position.
- User problem: Planning committees ask what shadows a new building casts on winter afternoons, and current answers come from screenshots with unclear sun settings.
- Target user: Urban planners, architects, solar engineers
- Dependencies: G-001; G-006
- Required components: solar position engine (NOAA-class algorithms); shadow rendering pass; day and year animation timeline; shadow accumulation raster export
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Planning and AEC upsell; shadow studies are a recurring paid deliverable in consultancies.
- Testing and validation: Solar azimuth and altitude validated against published NOAA algorithm outputs for sample dates and latitudes; shadow footprint on a synthetic building matches analytic projection.

### G-013 - 3D viewshed analysis

- Description: Computes visible areas from observer points or multipoint observers over terrain and built structures, with offset heights, angular limits and combined or intersect viewsheds, rendered as scene overlays. ArcGIS 3D Analyst viewshed and open terrain tool equivalents define the capability. Supports cell-size and observer-density tradeoffs with runtime feedback.
- User problem: Telecom, wind and planning siting questions need defensible visibility answers that account for buildings, not just bare terrain.
- Target user: Telecom planners, wind farm developers, landscape architects
- Dependencies: G-002; G-006; GDAL
- Required components: viewshed raster engine (GPU and CPU paths); observer editor with eye height; built-structure inclusion via tileset sampling; overlay legend with visible and hidden classes
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Siting consultants and infrastructure developers pay for defensible visibility studies.
- Testing and validation: Analytic hilltop scenes with known visibility; GPU and CPU outputs must agree; a case study compared against published ArcGIS results on the same DEM.

### G-014 - Skyline and silhouette analysis

- Description: Extracts the skyline silhouette from a viewer position across terrain and buildings, compares scenarios (with and without proposed development), and exports skyline profiles for heritage and visual impact studies. ArcGIS Skyline tooling established the workflow. GEO-OS renders scenario skylines side by side with angular annotations.
- User problem: Visual impact assessments need objective skyline comparisons, not curated renderings from the developer.
- Target user: Heritage consultants, planning officers, landscape architects
- Dependencies: G-006; G-013
- Required components: silhouette extractor from scene render; scenario comparison view; angular profile export (CSV, SVG); heritage report template
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Consulting niche with consistent demand in heritage-sensitive cities; sells into planning consultancies.
- Testing and validation: Synthetic skyline scenes with known silhouette; extraction must match the analytic profile within tolerance; scenario overlay correctness verified.

### G-015 - Line-of-sight and corridor visibility

- Description: Point-to-point and multi-segment line-of-sight with obstruction attribution (which terrain cell or building blocks the path), plus corridor checks along routes for continuous visibility. ArcGIS 3D line-of-sight tools are the reference. Used for CCTV placement, RF planning support and sight-line reviews.
- User problem: Teams eyeball sight lines in scenes and miss obstructions, then discover blind spots after cameras or beacons are installed.
- Target user: Security engineers, telecom planners, transport designers
- Dependencies: G-013
- Required components: LOS ray engine with hit attribution; corridor sampler along polylines; obstruction listing export; camera placement helper view
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Security and telecom integrators pay because mis-placed cameras and links are expensive to redo.
- Testing and validation: Synthetic obstruction field with known blocked segments; engine must attribute hits to the correct objects; corridor visibility matches the per-segment LOS union.

### G-016 - Time animation of 3D layers

- Description: Animates time-enabled 3D content: CZML-style moving objects with paths, time-filtered tilesets for phased construction, and synchronized 2D and 3D temporal playback on a shared timeline. CesiumJS CZML and ArcGIS time sliders cover parts. GEO-OS extends the timeline to drive platform layers, telemetry bindings and camera paths together.
- User problem: Temporal questions such as how a site evolves or where vehicles moved need synchronized playback across layers instead of per-layer sliders.
- Target user: Construction monitors, GIS analysts, operations managers
- Dependencies: G-001; G-043; CZML
- Required components: unified timeline service; CZML track renderer; time-filtered tileset switching; playback recorder for exports
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in professional tiers; time animation is heavily used in construction and logistics reviews.
- Testing and validation: CZML fixtures with known trajectories rendered and sampled at timestamps; multi-layer sync drift asserted below tolerance.

### G-017 - Camera paths and flythrough authoring

- Description: Keyframe-based camera path authoring with smooth interpolation (Catmull-Rom class), speed curves, look-at targets and loop options, saved per scene and exportable. Cesium camera flights and ArcGIS animation tooling are precedents. Integrates with the cinematic rendering queue (G-018) and time animation for combined shows.
- User problem: Presentation-quality flights are re-created by hand for every meeting, and recorded screen pans look amateur in client deliverables.
- Target user: Visualization specialists, marketing teams, planners
- Dependencies: G-001
- Required components: keyframe editor with timeline; interpolation and easing library; look-at and target tracks; path library per project
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in professional tiers; feeds the paid rendering service for stakeholder videos.
- Testing and validation: Path playback sampled at intervals must match analytic interpolation; loop seam continuity asserted; export and import round trip preserves keyframes.

### G-018 - Cinematic offline rendering queue

- Description: Offline renderer that records camera paths and animations frame-accurately at chosen resolution and frame rate on headless workers, so long flythroughs export deterministically without screen-capture stutter. Browser tools cannot guarantee frame pacing; ArcGIS Pro offers animation export in desktop. GEO-OS adds a server-side queue with per-frame resume.
- User problem: Client-facing videos need stable frame rates and high resolution, but live capture on laptops drops frames mid-render.
- Target user: Visualization specialists, marketing teams, consultancies
- Dependencies: G-016; G-017
- Required components: headless scene renderer (GPU workers); frame chunk scheduler with resume; codec encoder pipeline (H.264, H.265); render preset profiles
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Add-on render-minutes pricing; used by marketing teams and consultancies for stakeholder videos.
- Testing and validation: Render an identical path twice; frames must match per preset; resume after a simulated crash continues from the last completed frame.

### G-019 - IFC BIM viewing and georeferencing

- Description: Loads IFC models (IfcOpenShell-class parsing) with element visibility, property inspection and spatial structure browsing, and places them in georeferenced scenes via project georeference, shared coordinates or manual alignment handles. Bentley iTwin and Esri BIM connectors define the enterprise pattern; open stacks rely on IfcOpenShell. Includes LOD-aware display for heavy models.
- User problem: BIM models live in desktop authoring tools, so GIS teams cannot answer where building elements sit relative to parcels and terrain.
- Target user: BIM coordinators, civil engineers, GIS analysts
- Dependencies: G-003; IfcOpenShell; glTF
- Required components: IFC parser and element store; geometry converter to glTF; georeferencing workflow (project north, EPSG binding); element tree and property panel
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Construction and public-owner accounts pay for BIM-GIS convergence; per-seat professional feature.
- Testing and validation: Load openBIM sample IFC files; element counts and property reads must match IfcOpenShell reference output; georeferenced placement accuracy verified on a surveyed site model.

### G-020 - BIM-GIS semantic mapping and integration

- Description: Maps BIM semantics to GIS features: spaces to floor plans, elements to thematic layers, property sets to attribute schemas, with configurable mapping templates persisted per organization. Bentley iTwin and Esri BIM-GIS connectors pursue this commercially; a transparent, editable mapping layer is the GEO-OS angle. Enables queries such as all doors on floor 3 within parcel X.
- User problem: BIM attributes arrive as opaque property sets, so GIS queries and dashboards cannot use them without one-off scripting.
- Target user: BIM managers, GIS administrators, facility managers
- Dependencies: G-010; G-019
- Required components: semantic mapping template editor; space-to-polygon extractor; property schema mapper; mapped-layer query integration
- Provenance: hybrid
- Complexity: high
- Priority: P1
- Commercial potential: Enterprise integration value; consulting-heavy adoption but sticky once templates exist.
- Testing and validation: Mapping template applied to an openBIM reference building; extracted floor plans must match source geometry areas within tolerance; query results verified against hand-built ground truth.

### G-021 - Indoor 3D floor and level management

- Description: Manages multi-level indoor content: level switching, floor stacking with vertical offsets, per-level visibility, indoor routing geometry display and floor-aware picking so the right level's features respond. Indoor mapping products and ArcGIS Indoors define the space. Integrates with indoor floor plans stored as GIS layers and with BIM floors from G-020.
- User problem: Multi-storey buildings render as stacked z-fighting geometry, and tools cannot answer which floor a point or asset belongs to.
- Target user: Facility managers, indoor mapping teams, emergency planners
- Dependencies: G-003; G-020
- Required components: level manager with stack offsets; floor-aware picking; per-level symbology and filtering; indoor-to-outdoor transition handling
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Campus, hospital and airport operators pay for indoor 3D; feeds safety and operations use cases.
- Testing and validation: Synthetic ten-floor building; level switch must show only the active floor plus configurable context; picking returns correct floor attributes.

### G-022 - Underground utility visualization

- Description: Renders utility networks below surface with x-ray terrain, depth-based fading, per-type symbology (water, gas, power, telecom) and vault detail, plus depth exaggeration and warning proximity to surface works. Bentley and Esri utility 3D tools and Cesium-based subsurface viewers cover the space. Includes conflict flags when utility depth conflicts with proposed excavation surfaces.
- User problem: Utility maps are flat and abstract; crews and planners cannot judge depth conflicts against terrain and excavation designs until clashes are dug into.
- Target user: Utility engineers, excavation planners, damage-prevention teams
- Dependencies: G-001; G-023; G-026
- Required components: terrain transparency modes; depth encoding and exaggeration; utility symbology set; excavation surface conflict checker; utility data importer (utility network schemas)
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Utilities pay for damage prevention; struck utility costs make this an easy business case.
- Testing and validation: Synthetic utility grid at known depths; depth readouts and fading behavior verified; a conflict test with a designed excavation catches planted violations.

### G-023 - Cutting planes and scene slicing

- Description: Interactive clipping planes that cut through terrain, tilesets and models for cross-section inspection, with locked axis modes, saved section states and exportable section views. CesiumJS clipping planes and CAD-style sections are precedents. Essential for subsurface, BIM and earthwork review inside the globe.
- User problem: Reviewers need section cuts like in CAD, but GIS 3D viewers usually only hide layers, so internal structure stays invisible.
- Target user: Engineers, geologists, BIM coordinators
- Dependencies: G-003; G-019
- Required components: multi-plane clipping controller; section state save and restore; section profile export; cap rendering for cut meshes
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in professional tiers; frequently requested in subsurface and construction reviews.
- Testing and validation: A plane cut through a synthetic solid produces the correct open cross-section; cap rendering validated; saved sections restore exactly.

### G-024 - 3D symbology and attribute extrusion

- Description: Styles vector layers in 3D with extrusion by attribute (population, floors, elevation), 3D marker sets, line widths in scene units, labels with leader lines, and attribute-driven color ramps, mirroring ArcGIS 3D symbology breadth. GEO-OS keeps 2D and 3D symbology derived from one style definition so maps and scenes do not diverge.
- User problem: Scenes styled separately from 2D maps drift apart, and stakeholders see different colors for the same data in different deliverables.
- Target user: GIS analysts, cartographers, planners
- Dependencies: G-001; G-008
- Required components: extrusion rule engine; 3D marker and model symbol library; style unifier with 2D mapping; label and leader-line renderer
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Included in every tier; thematic 3D maps are a headline demo capability that sells the platform.
- Testing and validation: Extrusion heights sampled against attribute values; style unifier round trip (2D to 3D) preserves thematic breaks; symbol rendering snapshots regression-tested.

### G-025 - 3D tileset styling engine

- Description: Applies declarative styles to 3D Tiles content (Cesium 3D Tiles Styling language class): color by attribute, show and hide conditions, point cloud color ramps by classification or intensity, applied dynamically without re-tiling. CesiumJS styling is the direct precedent. GEO-OS stores styles alongside scenes and exposes them to the tiling pipeline for baked variants.
- User problem: Restyling a city model or point cloud currently means reprocessing or hand-editing tilesets, so thematic 3D mapping barely happens.
- Target user: GIS analysts, smart-city engineers, LiDAR analysts
- Dependencies: G-003; G-004
- Required components: style parser and evaluator (3D Tiles Styling); point cloud color ramp engine; style library per project; baked-style export path
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in professional tiers; enables thematic products on top of customer tilesets.
- Testing and validation: Style expressions evaluated against fixture tilesets with expected colors and show states; dynamic restyle latency budget asserted.

### G-026 - Occlusion and depth handling controls

- Description: Manages how depth interacts with readability: occluding and non-occluding labels, depth-test switches for underground or interior viewing, translucent-terrain modes, and picking that respects or ignores occlusion by mode. Cesium label and depth options and x-ray viewing modes across 3D tools are precedents. GEO-OS bundles them into consistent scene profiles per use case.
- User problem: Labels vanish behind buildings or float through walls inconsistently, and users toggle random settings to see underground content.
- Target user: GIS analysts, utility engineers, visualization specialists
- Dependencies: G-001; G-022
- Required components: label occlusion modes; depth-test profile presets (surface, subsurface, interior); translucent terrain shader; picking policy per profile
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in professional tiers; prerequisite for the underground and interior workflows customers pay for.
- Testing and validation: Scene profiles verified by rendered snapshots (label visibility behind occluders); picking behavior unit tests per profile.

### G-027 - Level of detail and SSE management

- Description: Controls tile refinement: maximum screen-space error, memory and tile count caps, fog culling and per-tileset LOD overrides to balance fidelity against frame rate, with diagnostics showing current tile tree statistics. CesiumJS exposes the primitives; GEO-OS adds profiles (presentation, analysis, mobile) and per-project defaults.
- User problem: Heavy scenes stutter on stakeholder laptops, and tuning refinement settings requires undocumented expert knowledge.
- Target user: GIS analysts, application developers, sales engineers
- Dependencies: G-003; G-004
- Required components: SSE and memory governor UI; scene quality profiles; tile statistics HUD; per-tileset overrides
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in every tier; keeps demos and deployments working on customer hardware.
- Testing and validation: Profile switches produce measured frame-rate deltas on benchmark scenes; memory caps enforced without visual corruption (snapshot diff).

### G-028 - 3D Tiles production pipeline service

- Description: Server-side tiling service converting source data (photogrammetry meshes, point clouds, building models, terrain) into optimized 3D Tiles with compression choices (Draco, KTX2), spatial subdivision control and metadata enrichment, analogous to Cesium ion tiling but self-hostable. Includes re-tiling when sources update and tiling QC reports covering tile counts, bounds and texture budgets.
- User problem: Organizations depend on per-asset conversion services or fragile scripts, with no visibility into how outputs were produced.
- Target user: GIS administrators, data engineers, smart-city program teams
- Dependencies: G-005; G-034; G-048; FME
- Required components: tiling workers (mesh, points, terrain, vector); compression pipeline (Draco, KTX2); tiling QC report generator; re-tiling trigger on source change
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Processing and storage metered like Cesium ion; self-hosted option for sensitive data, which enterprise buyers pay extra for.
- Testing and validation: Tiling golden sources twice must produce equivalent tilesets (content hashes stable, compression nondeterminism documented); QC report accuracy verified against tileset inspection.

### G-029 - Mesh simplification and LOD generation

- Description: Decimates and re-meshes models to multiple LOD levels with quality metrics (Hausdorff distance, normal deviation), producing pyramid tilesets that stream smoothly. MeshLab quadric decimation and meshoptimizer are the open references; Cesium ion and Bentley services do it commercially. Includes priority presets for preserving boundaries, silhouettes and UVs.
- User problem: One-resolution meshes either look coarse up close or choke viewers, and hand-building LODs in desktop tools is slow and unreproducible.
- Target user: Reality capture specialists, GIS administrators, web developers
- Dependencies: G-005; MeshLab; meshoptimizer
- Required components: quadric decimation worker; LOD pyramid builder; quality metric reporter; boundary and UV preservation options
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included with asset ingestion; the reason uploaded meshes become usable streaming tilesets.
- Testing and validation: Golden mesh simplified to defined budgets; geometric deviation reported and capped; the streamed pyramid must render without visible popping at reference distances.

### G-030 - Mesh repair and cleanup

- Description: Fixes photogrammetry and imported mesh defects: duplicate faces, non-manifold edges, holes, flipped normals, self-intersections and degenerate triangles, following the classic MeshLab cleaning filter suite. Includes batch repair profiles and reports of what changed, so repaired assets remain traceable to sources.
- User problem: Meshes fail downstream tiling or printing because of defects invisible until tools error out.
- Target user: Reality capture specialists, 3D asset managers, print technicians
- Dependencies: G-005; MeshLab
- Required components: cleaning filter pipeline; defect report generator; batch profile runner; pre and post geometry diff
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included with asset ingestion; prevents failed tiling jobs that generate support tickets.
- Testing and validation: Corrupted-mesh fixtures with known defect counts; pipeline must fix or flag every planted defect; repaired meshes must pass a stricter validator than the input.

### G-031 - Mesh georeferencing and coordinate alignment

- Description: Places unregistered meshes into a CRS using control points, pose metadata or ICP alignment against georeferenced references, then transforms vertices with PROJ including datum changes. CloudCompare and Metashape provide the desktop equivalents. GEO-OS records the registration method and residuals with the asset.
- User problem: Scanned and modeled assets arrive in local coordinates, and georeferencing happens inconsistently, breaking multi-layer scenes.
- Target user: Surveyors, reality capture specialists, BIM coordinators
- Dependencies: G-005; G-052; PROJ; CloudCompare
- Required components: control-point registration UI; ICP alignment engine; PROJ transform pipeline for meshes; registration residual report
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included with asset ingestion; required before any paid analysis on unregistered assets.
- Testing and validation: Synthetic misaligned mesh with a known transform; registration must recover it within tolerance; large-scene PROJ transforms validated against GDAL on sampled vertices.

### G-032 - Mesh texturing, atlas and PBR material handling

- Description: Manages mesh appearance: texture atlasing and resizing, PBR material support (glTF metallic-roughness), texture baking from image collections, and compression to KTX2 with mipmap policies for streaming. glTF ecosystem tooling and Cesium ion texture handling are references. Pairs with G-029 so visual fidelity holds per LOD.
- User problem: Textured meshes look wrong in web viewers (washed out, mismatched colors) because texture pipelines and color spaces are handled ad hoc.
- Target user: Reality capture specialists, 3D artists, web developers
- Dependencies: G-029; G-045
- Required components: atlas packer; PBR material validator; KTX2 and Basis compression worker; bake-from-images pipeline
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Included with mesh pipelines; visual quality is a frequent enterprise evaluation criterion.
- Testing and validation: Color-space round trips verified with reference images; atlas packing efficiency reported; compressed textures visually diffed against originals under threshold.

### G-033 - Point cloud classification and ground filtering for 3D scenes

- Description: Classifies point clouds into ASPRS-style classes (ground, buildings, vegetation, noise) using PDAL filter chains (progressive morphological filter, SMRF) and cloth simulation (CloudCompare CSF) with manual correction tools, then feeds classified products to 3D scenes and downstream departments. Land surveying uses the same science for deliverables; this feature owns the 3D-scene integration, batch automation and pipeline UI. Classification reports include class histograms and accuracy samples.
- User problem: Raw clouds flood viewers with unclassified points, and classification happens in disconnected desktop tools with no pipeline record.
- Target user: LiDAR analysts, surveyors, forestry and construction teams
- Dependencies: G-034; G-035; PDAL
- Required components: PDAL pipeline runner; classification preset library (urban, forest, corridor); manual segment reclassifier; class histogram reports
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Included with professional processing; classification accuracy is a recurring reason organizations buy commercial point cloud tools.
- Testing and validation: Published benchmark clouds with reference labels (ISPRS-style sets); per-class confusion matrices reported; presets regression-tested per release.

### G-034 - Point cloud tiling, thinning and EPT preparation

- Description: Prepares raw LAS and LAZ for streaming: spatial tiling, octree hierarchy build (Entwine EPT), statistical thinning, z-standardization and attribute selection, producing streamable stores for Potree and EPT clients and the 3D Tiles pnts path. Entwine and PotreeConverter are the open references. Runs incrementally so appended flights extend existing stores.
- User problem: Every new survey cloud requires manual conversion rituals before anyone can view it, and conversions are redone wholesale on each update.
- Target user: LiDAR analysts, GIS administrators, drone mapping teams
- Dependencies: G-004; Entwine; PDAL; F-021
- Required components: Entwine build runner; thinning policy engine (grid, random, importance); LAZ and LAS ingest with integrity checks; incremental append protocol
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Storage and conversion metered; incremental append removes the biggest recurring pain for monitoring customers.
- Testing and validation: Build EPT from a billion-point synthetic cloud; sampled points must match source positions; an append test adds a new block without rebuilding untouched data (asserted via store diff).

### G-035 - Interactive point cloud segmentation and editing

- Description: Manual and semi-automatic cloud editing: brush and polygon selection, region growing, plane fitting for removal, and class reassignment on streamed clouds, following CloudCompare's interactive workflow. Edits persist as overlay segments rather than rewriting source clouds, keeping originals immutable and edits auditable.
- User problem: Cleaning artifacts from clouds means downloading gigabytes to desktop tools, and edits are lost to the platform record.
- Target user: LiDAR analysts, surveyors, QA staff
- Dependencies: G-004; G-033; CloudCompare
- Required components: streamed selection engine (brush, polygon, grow); segment store with class edits; plane-fit removal tool; edit history and undo
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Included in professional tier; interactive cleanup is a daily task for point cloud teams.
- Testing and validation: Scripted edits on a streamed cloud; segment persistence and replay verified; undo restores the exact prior state (point-set hash comparison).

### G-036 - Point cloud attribute styling

- Description: Colors and sizes streamed points by RGB, intensity, classification, height, return number or custom attributes with gradient ramps, per-class visibility and eye-dome lighting for depth readability. Potree gradient styling and Cesium point styling are precedents. Styling states save with scenes and reports.
- User problem: Intensity and height structure is invisible in default RGB rendering, so QA of clouds misses artifacts that one gradient would reveal.
- Target user: LiDAR analysts, surveyors, QA staff
- Dependencies: G-004
- Required components: attribute ramp engine; eye-dome lighting shader; per-class visibility toggles; saved styling states
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Included in every tier; the most-used point cloud capability after streaming itself.
- Testing and validation: Ramp outputs sampled against expected colors at known attribute values; eye-dome lighting toggle changes depth readability measurably in snapshot tests.

### G-037 - Surface reconstruction from point clouds

- Description: Converts point clouds to surfaces via Poisson-class reconstruction with parameters for density, depth and hole handling, including oriented normal estimation. MeshLab, CloudCompare and OpenMVS provide the algorithm families. GEO-OS positions it for turning classified or edited clouds into analysis-ready meshes and 3D-printable models.
- User problem: Teams need meshes for downstream tools but only have clouds, and reconstruction parameters are opaque trial and error.
- Target user: LiDAR analysts, researchers, heritage documentation teams
- Dependencies: G-035; MeshLab; OpenMVS
- Required components: Poisson worker with parameter presets; normal orientation pass; hole policy controls; reconstruction QA (watertightness, area versus point density)
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Included with processing tiers; used by heritage and mining customers for mesh deliverables.
- Testing and validation: Reconstruct synthetic surfaces with known area and volume; outputs must match analytic values within tolerance across density settings; sparse areas produce flagged holes, not silent errors.

### G-038 - Georeferenced video overlay in 3D scenes

- Description: Streams video (drone footage, CCTV, body-cam style) into 3D scenes positioned by platform pose: camera frustum and footprint projected on terrain, video texture projected onto surfaces (projective texture mapping), and time-synced playback with the platform timeline. CesiumJS drone-video demos and Bentley reality mesh integrations show feasibility. GEO-OS treats video as a first-class georeferenced layer with searchable pose tracks.
- User problem: Recorded footage is reviewed in video players disconnected from the map, so teams cannot correlate what the camera saw with locations.
- Target user: Security operators, drone teams, incident reviewers
- Dependencies: G-001; G-016; FFmpeg
- Required components: pose-track ingest (telemetry SRT, MXF metadata); frustum and footprint renderer; projective video-texture shader; timeline sync service
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Security and emergency operations buyers; strengthens the platform's public safety story.
- Testing and validation: Synthetic flight video with a known pose track; footprint projection must match analytic ground intersections; projection alignment QA with annotated ground targets.

### G-039 - 360-degree imagery spheres in 3D scenes

- Description: Places equirectangular 360 captures as oriented spheres with pose, links adjacent captures into walkable tours, and overlays vector annotations onto panoramas; ground views integrate with the globe view. Street-level products and indoor capture tools establish the interaction pattern. Supports capture sets from drones and tripods with pose from GPS metadata or scene registration.
- User problem: Site documentation in 360 photos sits in separate viewers, disconnected from the 3D scene where design decisions happen.
- Target user: Site managers, heritage documenters, facility teams
- Dependencies: G-001; G-038
- Required components: sphere renderer with pose; tour graph builder; panorama annotation overlay; capture set importer (GPS-tagged JPG)
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Included in pro tiers; documentation-heavy industries (construction, heritage) adopt quickly.
- Testing and validation: Synthetic panoramas with known yaw offsets must align to scene north; tour link topology preserved on import; annotations anchored to correct panorama coordinates.

### G-040 - Surface difference and volume between 3D epochs

- Description: Computes signed differences and volumes between surfaces of any provenance (DSMs, DTMs, meshes, classified clouds) with robust handling of differing resolutions, M3C2-style distance metrics for clouds and uncertainty reporting from local roughness. CloudCompare M3C2 and change-detection tools define the science. Distinct from drone stockpile work by operating on arbitrary 3D assets platform-wide.
- User problem: Cross-source comparisons (LiDAR versus photogrammetry, design versus as-built) are done in desktop tools with methods nobody documents.
- Target user: Engineers, mine surveyors, researchers
- Dependencies: G-033; G-037; CloudCompare
- Required components: raster and mesh differencing engine; M3C2 cloud distance module; uncertainty estimator; difference report with method metadata
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Monitoring and verification workflows; volumes and change numbers drive recurring revenue in construction and mining.
- Testing and validation: Synthetic known-change surfaces; volume error within tolerance; M3C2 distances validated against CloudCompare output on shared fixtures.

### G-041 - Multi-format 3D streaming ingestion (I3S, iModel, KML)

- Description: Reads additional streaming and exchange formats beyond 3D Tiles: Esri I3S and SLPK scene layers, Bentley iModel exports, KML and KMZ with models and tours, and glTF or GLB, converting internally to the platform streaming layer. Interoperability products (FME, iTwin converters) established the need. GEO-OS keeps original format metadata and warns on lossy conversions.
- User problem: Enterprise teams receive 3D in whatever format the vendor chose, and every format boundary loses attributes or textures.
- Target user: GIS administrators, data engineers, enterprise integration teams
- Dependencies: G-003; G-044; FME
- Required components: I3S reader; iModel ingestion path; KML and KMZ model and tour importer; conversion fidelity report
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Enterprise integration necessity; removes switching barriers for Esri- and Bentley-heavy organizations.
- Testing and validation: Sample assets per format verified for geometry counts and attribute survival; fidelity report flags must match injected loss sources in test fixtures.

### G-042 - Digital twin scene authoring

- Description: Composes twins as saved scenes: layered 3D content, styles, telemetry bindings, camera states, schedules and access rules in one versioned artifact that can be duplicated per site and shared with roles. Bentley iTwin and enterprise twin platforms commercialize similar composition; GEO-OS makes it an open, portable scene format. Includes twin templates per vertical (campus, plant, corridor).
- User problem: Every twin becomes bespoke glue code, so organizations rebuild the same scene plumbing for each site and cannot hand twins between teams.
- Target user: Digital twin leads, GIS administrators, operations engineers
- Dependencies: G-003; G-043
- Required components: twin scene schema and store; composition editor; template library per vertical; role-based sharing
- Provenance: hybrid
- Complexity: high
- Priority: P1
- Commercial potential: Core enterprise offering; twin projects are high-value multi-year engagements, and templates shorten delivery.
- Testing and validation: Template instantiation into a new site with substituted asset IDs; scene schema validated against JSON Schema; sharing matrix enforced in access tests.

### G-043 - Live telemetry binding to 3D objects

- Description: Binds live data feeds (IoT sensors, vehicle positions, status systems) to 3D objects so twins show current state: color rules on thresholds, moving markers, gauge labels, with replay of historical windows. iTwin IoT-class connectors provide the commercial precedent. GEO-OS standardizes bindings declaratively in twin scenes rather than code.
- User problem: Operational dashboards are 2D widgets, so spatial context of sensor readings is lost exactly when operators need it.
- Target user: Operations engineers, utility controllers, campus managers
- Dependencies: G-016; G-042
- Required components: feed connector framework (MQTT, WebSocket, REST polling); binding rule editor; state store with replay buffer; threshold alert visuals
- Provenance: hybrid
- Complexity: high
- Priority: P1
- Commercial potential: Operational subscriptions; utilities and campuses pay for spatial situational dashboards.
- Testing and validation: Simulated MQTT streams drive bindings; end-to-end latency measured; the replay window reproduces recorded states deterministically.

### G-044 - 3D export format suite

- Description: Exports scenes and selections to interoperable targets: 3D Tiles packages, glTF and GLB, OBJ with MTL, KML and KMZ with models, CityJSON, GeoJSON with z coordinates, and DXF 3D, with CRS assignment and metadata preservation choices. Covers the hand-off needs that FME-style pipelines serve. Each export states fidelity caveats (textures, LOD, attributes) in the UI.
- User problem: Downstream tools (CAD, game engines, analysis stacks) need specific formats, and manual exports lose georeferencing or attributes.
- Target user: GIS analysts, engineers, 3D artists
- Dependencies: G-003; G-041; PROJ; CityJSON
- Required components: export framework with per-format writers; CRS assignment UI; fidelity checklist in export dialog; batch export queue
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Included in professional tiers; interchange support is a procurement checkbox in enterprise evaluations.
- Testing and validation: Round-trip each format into a reference reader (three.js for glTF, GDAL for KML) asserting geometry and attribute survival; CRS metadata validated.

### G-045 - glTF optimization and compression pipeline

- Description: Optimizes 3D content for delivery: Draco geometry compression, KTX2 and Basis texture compression, meshoptimizer vertex cache optimization, instancing of repeated elements and pruning of unused nodes, following gltf-pipeline and gltf-transform practice. Pairs with G-028 tiling so outputs are optimized at creation. Reports size and performance deltas per optimization.
- User problem: Unoptimized exports are several times heavier than needed, inflating hosting costs and slowing stakeholder access.
- Target user: GIS administrators, web developers, data engineers
- Dependencies: G-005; G-044; gltf-transform; Draco; KTX2
- Required components: gltf-transform worker chains; instancing detector; optimization report generator; quality guardrails (visual diff threshold)
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included with tiling and export; hosting cost reduction is a quantifiable enterprise benefit.
- Testing and validation: Optimize benchmark assets; size reduction and load-time deltas measured; decoded geometry must match source within compression tolerance.

### G-046 - Offline 3D scene packaging and caching

- Description: Packages tilesets, terrain, imagery and styles for defined areas of interest into offline stores for field laptops, vehicles and disconnected sites, with cache policies and version refresh when connectivity returns. Cesium offline workflows and mobile map packages cover parts of this pattern. Essential for remote infrastructure, defense and disaster use.
- User problem: Remote sites lack bandwidth, so 3D situational awareness dies exactly where it is needed most.
- Target user: Field engineers, disaster responders, defense and resources sector teams
- Dependencies: G-002; G-003; G-044
- Required components: AOI-based packager; portable tile store format; cache versioning and delta refresh; offline license handling hooks
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Included in enterprise and offline licenses; offline capability is a stated purchase driver in defense and resources sectors.
- Testing and validation: Package a benchmark AOI, disconnect the network, verify the full scene loads and navigates; delta refresh must change only expired tiles (store diff).

### G-047 - Terrain flattening and scenario terrain editing

- Description: Edits scene terrain for planning scenarios: flatten pads to design elevations, carve roads, add conceptual berms, all as non-destructive scenario layers over source terrain with export to grading-ready surfaces. Terrain modification exists in CAD land (Bentley, Civil 3D class) but not as interactive scenario layering in web globes. Pairs design intent with globe context before engineering handoff.
- User problem: Early site options get evaluated on unmodified terrain, so cut-fill intuition and visual impact are wrong until engineers rebuild surfaces in CAD.
- Target user: Planners, site developers, civil engineers
- Dependencies: G-002; G-040; G-048
- Required components: pad, road and berm terrain editors; scenario layer stack; design elevation import; export to TIN and LandXML
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Pre-sales and early design engagement tool; consultancies pay for faster option screening.
- Testing and validation: Flatten a synthetic hill to a target pad; resulting surface elevations sampled and compared to design; scenario stack toggles restore original terrain exactly.

### G-048 - Terrain tileset production from elevation sources

- Description: Builds quantized-mesh terrain tilesets from DEMs and classified point cloud ground returns with pyramid generation, water masking and vertex normal handling, the open-source Cesium Terrain Builder and Entwine-adjacent path versus Cesium ion's hosted service. Includes void filling policies and multi-source mosaicking with feathered seams. Outputs are standard quantized mesh consumable by any 3D Tiles client.
- User problem: High-resolution local terrain cannot be merged affordably into scenes because hosted services price per asset and open tools are fragile scripts.
- Target user: GIS administrators, surveyors, terrain data producers
- Dependencies: G-002; G-033; GDAL; PDAL
- Required components: terrain pyramid builder (quantized-mesh writer); water mask derivation; void fill policy engine; mosaic feathering; tileset QC report
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Processing metered; self-hosted terrain production saves recurring per-asset hosting fees.
- Testing and validation: Build terrain from a golden DEM; sample tiles against source within interpolation tolerance; client rendering smoke test in a CesiumJS reference app.

### G-049 - Vertical datum and geoid handling for 3D layers

- Description: Applies vertical datum transformations (geoid models, local height datums) to 3D layers so terrain, BIM, point clouds and utilities share one height truth, with per-layer offset overrides and audit logs of what was transformed. PROJ and GDAL vertical grids provide the engine. Prevents the classic mixed-datum scene where everything floats or sinks slightly.
- User problem: Scenes mixing ellipsoidal terrain with orthometric survey data show decimeter-level offsets that poison measurements and stakeholder trust.
- Target user: Surveyors, GIS administrators, engineers
- Dependencies: G-002; G-031; PROJ; GDAL
- Required components: geoid grid integration; per-layer vertical transform registry; offset audit log; datum QA probe tool (sample known benchmarks)
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in professional tiers; correctness here is a trust precondition for survey-grade customers.
- Testing and validation: Transform known benchmarks between datums and compare against published values; the scene probe reports offsets at control points; registry prevents double-transform errors.

### G-050 - First-person and walk navigation modes

- Description: Ground-level navigation modes: walk with gravity and collision against terrain and buildings, drive profiles, and fly modes with altitude constraints, plus keyboard and gamepad bindings, supporting site familiarization and accessibility review. ArcGIS Pro walk mode and game-engine viewers provide the pattern. Includes eye height settings and step handling on BIM stairs.
- User problem: Globe orbit cameras cannot answer human-scale questions like what a driver or pedestrian actually sees at street level.
- Target user: Planners, designers, safety reviewers
- Dependencies: G-001; G-006; G-021
- Required components: gravity and collision controller; mode switcher (walk, drive, fly); gamepad and keyboard bindings; eye height and accessibility presets
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Included in professional tiers; differentiates review meetings from static screenshots.
- Testing and validation: Controller physics on synthetic slopes (no sinking, correct stair climb on BIM stairs); frame budget maintained with collision enabled.

### G-051 - 3D clearance and proximity checks

- Description: Computes clearances between objects and surfaces: vertical clearance under bridges and cables, minimum approach between moving and static elements, and user-defined exclusion zone checks, with violation listing and report export. ArcGIS 3D proximity tools and CAD clearance studies cover parts. Essential for infrastructure QA before construction or modification.
- User problem: Clearance violations are found in CAD late or in the field too late, when redesign is expensive.
- Target user: Bridge and cable engineers, rail and road designers, QA teams
- Dependencies: G-009; G-022; G-040
- Required components: clearance ray and field engine; exclusion zone editor; violation report generator; design versus existing mode
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Infrastructure owners pay because clearance violations discovered late force expensive redesign.
- Testing and validation: Synthetic bridge and cable scene with planted violations at known clearances; the engine must list all of them and no false ones at the stated sampling density.

### G-052 - Multi-asset 3D scene registration and assembly

- Description: Aligns heterogeneous 3D assets (photogrammetry mesh, LiDAR block, BIM shell, terrain) into one coherent scene via pairwise ICP, control points and constraint-based placement, with residual reporting per pair, extending CloudCompare registration practice to platform scenes. Keeps alignment graphs per site so new epochs register against established references.
- User problem: Every new asset (drone mesh, scan, BIM) arrives offset from the others, and each project re-solves alignment with undocumented methods.
- Target user: Reality capture specialists, BIM coordinators, surveyors
- Dependencies: G-031; G-040; CloudCompare
- Required components: pairwise ICP service; constraint placement editor; alignment graph store; residual dashboard
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Included with multi-source projects; alignment quality determines whether customers trust combined scenes.
- Testing and validation: Known synthetic misalignments across asset pairs; recovered transforms within tolerance; the alignment graph reused across simulated epochs with consistent residuals.

### G-053 - Georeferenced 3D printing export

- Description: Exports terrain and mesh patches as print-ready STL and OBJ with scale calibration, base thickness options, carved labels and scale bars, so physical relief models can be produced for planning exhibits and classrooms. Community terrain-to-STL tools cover simple cases; GEO-OS integrates with scene selection and real CRS scaling. Includes printability checks for wall thickness and overhangs.
- User problem: Physical models for exhibits require bespoke tool chains, and prints come back without any scale or georeference information.
- Target user: Planners, educators, museum and exhibition designers
- Dependencies: G-005; G-037; G-044
- Required components: STL writer with scale metadata; base and label generator; printability checker; scale bar and north arrow embossing
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Niche but beloved feature; drives visibility and demos rather than direct revenue.
- Testing and validation: Export synthetic terrain at a stated scale; virtual measurement of the file must match the target within tolerance; printability checks catch planted thin walls.

### G-054 - Saved viewpoints and scene states

- Description: Captures camera pose, visible layers, styles, time and clipping states as named bookmarks and guided tour sequences, shareable via links and embeds, with thumbnail previews. Standard in ArcGIS Pro bookmarks, Google Earth tours and Cesium apps. GEO-OS ties bookmarks into twin scenes (G-042) and report exports.
- User problem: Presenters spend meeting time rebuilding camera angles and layer toggles, and reviewers cannot jump to agreed inspection points.
- Target user: GIS analysts, project managers, review meeting participants
- Dependencies: G-001; G-042
- Required components: bookmark store with thumbnails; tour sequence player; shareable state links; embed widget hooks
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Included in every tier; small feature that measurably improves meeting productivity.
- Testing and validation: Bookmark restore reproduces the exact camera and layer state (hash compare); link access honors permissions; tour playback timing matches the definition.

### G-055 - Predictive streaming prefetch and bandwidth adaptation

- Description: Anticipates camera movement (pan and zoom trajectories, flythrough paths) to prefetch tiles before they are needed, with bandwidth probing and quality adaptation to keep interactions smooth on weak links. View-dependent streaming is standard; predictive prefetch tuned to user motion patterns is not mainstream in geospatial viewers. Particularly valuable for field and mobile use.
- User problem: Scenes stutter during pans on slow connections, breaking stakeholder demos and field usability.
- Target user: Field users, sales engineers, mobile application teams
- Dependencies: G-002; G-003; G-004
- Required components: camera motion predictor; prefetch priority queue; bandwidth prober; adaptive quality governor; cache warming for scheduled meetings
- Provenance: proposed
- Complexity: high
- Priority: P3
- Commercial potential: Quality-of-service differentiator for mobile tiers; measurable retention value in field deployments.
- Testing and validation: Replay recorded navigation sessions; measure stutter events and time-to-first-tile with the predictor on versus off on throttled links; prefetch of never-viewed tiles must stay within a set budget (cache efficiency audit).

### G-056 - Photogrammetry mesh versus BIM reconciliation

- Description: Aligns as-built photogrammetry meshes against BIM or design models and reports deviations per element (walls, slabs, columns) using the mesh as the reality check for construction progress and defect detection. Reality-capture-to-BIM workflows exist in high-end services; automated per-element deviation mapping inside a GIS platform is the proposed step. Ties the differencing science of G-040 to BIM semantics from G-020.
- User problem: Progress and defect checks against design require manual inspection in CAD or bespoke scan-to-BIM services with long turnarounds.
- Target user: Construction QA managers, general contractors, owner representatives
- Dependencies: G-019; G-020; G-040; G-052
- Required components: element-based deviation sampler; progress percentage estimator per element; deviation heat overlay on BIM; reconciliation report
- Provenance: proposed
- Complexity: very-high
- Priority: P2
- Commercial potential: Construction owners and GCs pay for progress verification; competes with manual scan-to-BIM service spend.
- Testing and validation: Synthetic building built with planted deviations (slab offset, wall tilt); per-element deviation must localize planted errors within tolerance and quantify progress deltas.

### G-057 - Incremental 3D tileset delta updates

- Description: Updates published 3D Tiles tilesets with change-aware re-tiling: only tiles intersecting changed source areas are rebuilt, versions are issued with manifests, and clients pull deltas rather than full re-downloads. Tiling services generally rebuild wholesale; incremental update semantics with client manifests are not standard practice. Vital for regularly refreshed city models and construction sites.
- User problem: Weekly site or city refreshes re-download gigabytes and reprocess unchanged areas, wasting compute and bandwidth at scale.
- Target user: Smart-city program teams, construction monitoring providers, GIS administrators
- Dependencies: G-003; G-028
- Required components: change-region detector on sources; partial re-tiling scheduler; version manifest service; client delta fetch protocol; tile content addressing
- Provenance: proposed
- Complexity: very-high
- Priority: P2
- Commercial potential: Hosting cost reducer and refresh enabler; sells at scale to smart-city and construction programs with recurring updates.
- Testing and validation: Edit a small region of a source city model; the delta must rebuild only intersecting tiles (asserted via tile hashes); a client applying the delta renders a scene identical to a full rebuild.

### G-058 - Collaborative synchronized 3D sessions

- Description: Multi-user live sessions where participants share one camera state (with follow and free-roam modes), synchronized bookmarks, measurements and annotations appearing for all in real time, with voice and chat integration hooks. Design-review tools in AEC do this behind proprietary walls; open geospatial 3D viewing is single-user today. Built on WebRTC and WebSocket session services.
- User problem: 3D reviews happen by screen share, so participants cannot drive their own viewpoints, and annotations die in screenshots.
- Target user: Design review teams, emergency coordination rooms, remote consultants
- Dependencies: G-001; G-054; WebSocket
- Required components: session service (WebSocket rooms); camera state replication with follow modes; shared annotation bus; presence and permission model
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Collaboration upsell for design reviews and emergency coordination; strong stickiness once reviews run in-platform.
- Testing and validation: Two simulated clients: state replication latency under budget; conflicting edits resolved by last-write with audit; follow mode fidelity verified.

### G-059 - WebXR immersive site walkthrough

- Description: Runs platform scenes in WebXR headsets and viewers with teleport and smooth locomotion, scales models 1:1 at georeferenced positions, and keeps measurement and annotation tools usable in immersive mode. Browser VR for geospatial twins exists in demos more than products; GEO-OS proposes product-grade immersive review tied to twin scenes. Sessions use the same scenes as desktop, not separate builds.
- User problem: Stakeholders understand scale best in immersive walkthroughs, but that today means bespoke game-engine builds disconnected from GIS data.
- Target user: Urban designers, plant and campus stakeholders, sales teams
- Dependencies: G-001; G-042; G-050; WebXR
- Required components: WebXR session layer; immersive locomotion controller; in-VR tool adaptations (measure, bookmark); comfort and performance guardrails
- Provenance: proposed
- Complexity: very-high
- Priority: P3
- Commercial potential: Premium differentiator for campus, plant and urban projects; demonstration value accelerates enterprise sales.
- Testing and validation: Comfort profiler (frame rate floors) on benchmark scenes; georeferenced placement validated against surveyed control; locomotion unit tests for collision and height.

### G-060 - 3D scene diffing between epochs

- Description: Compares two versions of a 3D scene (tilesets, models, terrain) and produces a semantic change set: added, removed, moved and modified objects with change summaries viewable as scene overlays and reports. File diff tools exist for meshes in research contexts; product-grade scene diffing for city and site models is missing in mainstream tools. Powers review workflows such as what changed in the city model since last quarter.
- User problem: Reviewers receive full replacement tilesets and cannot see what actually changed, so they re-inspect everything or trust nothing.
- Target user: City model program managers, construction QA teams, GIS administrators
- Dependencies: G-003; G-040; G-057
- Required components: tile-level change detector; object identity matcher across versions; change overlay renderer; change report and review checklist
- Provenance: proposed
- Complexity: very-high
- Priority: P2
- Commercial potential: Enterprise governance feature for city model programs and construction QA; supports paid review workflows.
- Testing and validation: Synthetic city edits (new building, moved bridge, deleted wall) must all be classified correctly with the false-positive rate measured on unchanged content; report completeness audited.

