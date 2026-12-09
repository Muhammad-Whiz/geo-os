# Department I: Hydrology and Water Resources

50 features (target 50).

### I-001 - DEM hydrologic conditioning

- Description: Prepare DEMs for hydrologic analysis by filling or breaching spurious sinks so flow paths drain realistically, with options to preserve real depressions flagged as lakes or wetlands. ArcGIS Pro ArcHydro, TauDEM, WhiteboxTools and GRASS GIS all condition DEMs this way. GEO-OS keeps conditioning as a versioned preprocessing step with before-and-after diagnostics.
- User problem: Unconditioned DEMs trap flow in artifacts, so every downstream delineation and runoff result is wrong in subtle ways.
- Target user: hydrologists, water resources engineers, flood modelers
- Dependencies: DEM; WhiteboxTools; GRASS GIS; TauDEM; ArcGIS Pro
- Required components: fill and breach algorithms; depression flagging; conditioning diagnostics; versioned raster store
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Water agencies and consultancies pay because every flood and runoff model downstream depends on a clean conditioned DEM.
- Testing and validation: Run fill and breach variants on a benchmark DEM and compare flow path continuity and depression counts against WhiteboxTools outputs.

### I-002 - Flow direction computation

- Description: Compute flow direction rasters with D8, D-infinity and multi-flow-direction methods, exposing method choice because it changes stream placement and catchment shapes. ArcHydro in ArcGIS Pro, TauDEM, GRASS GIS and WhiteboxTools implement these methods as standard terrain analysis. Method metadata is stamped on outputs so downstream results stay traceable.
- User problem: Analysts inherit flow grids with no record of which method produced them and cannot defend catchment boundaries.
- Target user: hydrologists, watershed analysts, flood modelers
- Dependencies: I-001; DEM; TauDEM
- Required components: D8, D-infinity and MFD engines; method metadata stamping; direction encoding for routing
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Every hydrology workflow pays for this once; it is the base layer of the discipline.
- Testing and validation: Compute directions for a synthetic cone and a real basin and verify consistency against TauDEM for the same method.

### I-003 - Flow accumulation rasters

- Description: Accumulate upslope area along flow directions to rank cells by contributing area, the base layer for stream extraction, pour point selection and index computations. TauDEM, ArcHydro, GRASS GIS and WhiteboxTools all provide flow accumulation as core terrain analysis. Output units switch between cell counts and drainage area.
- User problem: Slow accumulation on large DEMs blocks iterative catchment work, and unit confusion between cells and area causes sizing errors.
- Target user: watershed analysts, hydrologists, drainage engineers
- Dependencies: I-002
- Required components: accumulation engine; area and cell count units; log scaling for display
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Baseline capability bundled with terrain analysis; differentiation is performance on national-scale DEMs.
- Testing and validation: Verify accumulated area at a known outlet equals its mapped catchment area on a reference dataset.

### I-004 - Stream burning onto DEM

- Description: Carve digitized stream lines into the DEM with AGREE-style buffer lowering and strength controls so conditioned flow follows mapped channels instead of zig-zagging across flats. ArcHydro popularized stream burning to align modeled and mapped networks. Misburns are flagged by comparing carved flow paths against the source lines.
- User problem: Modeled streams wander off mapped channels in flat terrain, undermining stakeholder confidence in delineations.
- Target user: watershed analysts, flood modelers, basin agencies
- Dependencies: I-001; I-009
- Required components: AGREE buffer carving; burn strength parameters; alignment QA report
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Basin agencies pay because mapped-versus-modeled network agreement is a reporting requirement.
- Testing and validation: Burn a mapped network into a benchmark DEM and quantify the fraction of modeled cells within the buffer.

### I-005 - Drainage network extraction

- Description: Extract channel networks from flow accumulation above a user threshold, vectorize them with topology, and snap network nodes to flow lines. TauDEM, ArcHydro, GRASS GIS r.watershed and WhiteboxTools extract networks as a core hydrology capability. Threshold choice is surfaced as an explicit, saved parameter.
- User problem: Networks regenerated with different thresholds produce different streams, and teams rarely record which threshold was official.
- Target user: hydrologists, drainage engineers, watershed planners
- Dependencies: I-003; I-004
- Required components: threshold parameter store; raster to vector with topology; node snapping; network QA
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Core capability for every basin study, drainage design and flood model preparation.
- Testing and validation: Extract networks at two thresholds on a reference DEM and verify topology integrity and node snapping distances.

### I-006 - Strahler stream ordering

- Description: Assign Strahler and Shreve orders to extracted networks so tributary hierarchy supports morphometric analysis, gauging network design and discharge scaling. TauDEM computes stream order grids and ArcHydro orders vector networks, while RivEX provides ordering workflows on river polylines. Order attributes persist on both raster and vector forms.
- User problem: Ordering redone by hand on vector networks is slow and inconsistent between analysts.
- Target user: hydrologists, geomorphologists, basin agencies
- Dependencies: I-005; TauDEM; RivEX
- Required components: Strahler and Shreve ordering engines; order symbology presets; order-based network queries
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Standard step inside network analysis; value is consistency with published morphometric practice.
- Testing and validation: Order a synthetic dendritic network with known orders and verify exact match for both Strahler and Shreve.

### I-007 - Watershed delineation from DEM

- Description: Delineate catchments upstream of user pour points snapped to high-accumulation cells, and derive full watershed partitions for outlet networks. ArcHydro, TauDEM, GRASS GIS and SAGA GIS delineate watersheds as standard practice. Basin polygons inherit conditioning and method metadata for auditability.
- User problem: Catchment boundaries redone per project in different tools never match, so area-dependent numbers cannot be compared.
- Target user: hydrologists, flood engineers, water resource planners
- Dependencies: I-002; I-005
- Required components: pour point snapping; upslope tracing engine; basin polygon dissolve and QA
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Foundational paid capability; every consultancy and agency delineates basins constantly.
- Testing and validation: Delineate at a reference outlet and verify catchment area matches published values for that gauge.

### I-008 - Nested subcatchment topology and batch delineation

- Description: Split large basins into nested subcatchments at confluences and user points, storing upstream-downstream topology so accumulation, routing and reporting cascade correctly. ArcHydro batch watershed delineation and hydrologic network models establish this pattern. Topology tables drive runoff and water balance aggregation.
- User problem: Subcatchment splits done as loose polygons lose upstream-downstream logic, breaking routing and rollups.
- Target user: hydrological modelers, stormwater engineers, basin agencies
- Dependencies: I-007
- Required components: confluence splitter; topology tables with from and to nodes; batch delineation runner
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Model preparation time is billable; agencies pay for repeatable nested basins feeding HEC-HMS style models.
- Testing and validation: Batch delineate a basin into 50 subcatchments and verify topology closure and area conservation against the parent.

### I-009 - River centerline and bank mapping

- Description: Digitize and maintain river centerlines and banks with flow direction, order and stationing, and detect topology problems such as unintended loops before network analysis. RivEX demonstrates centerline-based river network tooling on vectors. Stationing supports section and hydraulic model referencing.
- User problem: River polylines drawn without topology and stationing break every downstream network calculation.
- Target user: river engineers, floodplain managers, hydrographers
- Dependencies: I-005
- Required components: centerline schema with stationing; topology validator; bank polygon tools
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Floodplain and river management agencies pay because centerlines anchor hydraulic and regulatory work.
- Testing and validation: Import a real river network export and verify loop detection and stationing continuity end to end.

### I-010 - Drainage density analytics

- Description: Compute drainage density, stream frequency, texture and length-over-area metrics per catchment or moving window, and map their spatial variation alongside land use and lithology. Morphometric analysis is standard in hydrology literature and scripts. The hybrid contribution is integrated per-catchment analytics tied to the live network rather than one-off exports.
- User problem: Morphometric indices are computed by hand in spreadsheets per catchment and never mapped consistently across a basin.
- Target user: geomorphologists, watershed planners, groundwater recharge analysts
- Dependencies: I-005; I-006; I-007
- Required components: windowed density calculator; catchment metric tables; choropleth mapping
- Provenance: hybrid
- Complexity: low
- Priority: P2
- Commercial potential: Researchers and basin agencies pay modestly for repeatable basin-wide morphometric analytics.
- Testing and validation: Compute density for a catchment with a hand-verified length and area and confirm the metric matches.

### I-011 - Catchment shape and relief metrics

- Description: Derive form factors, elongation and circularity ratios, relief ratio, ruggedness and hypsometric integrals per catchment from DEM and basin polygons. These morphometric indices are textbook methods usually computed by hand or scripts. GEO-OS computes them as repeatable catchment attributes with data lineage to the inputs.
- User problem: Shape and relief indices live in individual studies and cannot be compared across a basin set without manual rework.
- Target user: geomorphologists, flood regionalization analysts, watershed planners
- Dependencies: I-007; DEM
- Required components: metric formula library; batch catchment profiling; lineage metadata
- Provenance: hybrid
- Complexity: low
- Priority: P2
- Commercial potential: Value is in bulk: flood regionalization and prioritization studies pay for consistent multi-catchment attributes.
- Testing and validation: Compute known-index catchments and verify each ratio against hand calculations from published examples.

### I-012 - Longest flow path and time of concentration

- Description: Trace the longest flow path to each outlet and compute time of concentration with overland and channel splits using common engineering formulas. ArcHydro produces longest flow paths and the formulas are standard hydrology practice. Path profiles export for hydraulic review.
- User problem: Tc values are guessed in spreadsheets and cannot be traced to the terrain they should represent.
- Target user: stormwater engineers, hydrologists, drainage designers
- Dependencies: I-007; I-003
- Required components: longest path tracer; Kirpich and NRCS lag calculators; path profile plots
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Design consultancies pay because Tc feeds every peak flow estimate they certify.
- Testing and validation: Trace a synthetic basin with known longest path length and verify path and Tc against hand computation.

### I-013 - Topographic wetness and stream power indices

- Description: Generate topographic wetness index, stream power index and related secondary derivatives that flag moisture accumulation and erosion potential. SAGA GIS and WhiteboxTools compute TWI and SPI as standard terrain derivatives. Index grids register as analysis layers with legend presets tuned for interpretation.
- User problem: Wetness and erosional energy patterns are invisible on raw DEMs, so siting and soil conservation decisions lack terrain evidence.
- Target user: soil conservationists, land planners, ecologists, hydrologists
- Dependencies: I-002; I-003; DEM; SAGA GIS
- Required components: TWI and SPI engines; specific catchment area inputs; legend presets
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Agriculture, forestry and planning users pay through the terrain analysis bundle.
- Testing and validation: Compare computed TWI against SAGA output on a shared DEM and verify values within tolerance.

### I-014 - Hypsometric analysis

- Description: Produce hypsometric area-elevation curves and integrals per catchment to support geomorphic maturity comparisons and snow-line work. WhiteboxTools includes hypsometric analysis among its terrain tools. GEO-OS ties curves to live catchment selections so comparisons update as basins change.
- User problem: Hypsometric curves are plotted manually per study and cannot be compared across many catchments quickly.
- Target user: geomorphologists, snow hydrologists, basin researchers
- Dependencies: I-007; DEM
- Required components: area-elevation curve engine; integral computation; multi-catchment comparison plots
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Academic and basin-comparison users pay modestly for multi-catchment curve tooling.
- Testing and validation: Compute a curve for a synthetic cone basin and verify the integral against the analytic value.

### I-015 - Basic flood inundation mapping

- Description: Map flood extent and depth by interpolating water surface elevations along cross sections or meshes onto the terrain, producing depth grids, extent polygons and depth class symbology without running a full 2D solver. HEC-RAS RAS Mapper produces depth rasters from model results and GEO-OS covers the mapping side plus lighter local interpolation inside the GIS. Results are labeled as mapping products, not hydraulic simulations.
- User problem: Planners and responders need depth and extent maps but cannot run or license a full hydraulic model for every screening question.
- Target user: floodplain managers, emergency planners, consulting engineers
- Dependencies: I-017; I-019; DEM
- Required components: water surface interpolation; depth grid differencing against terrain; extent polygon extraction; depth class symbology
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Flood agencies and consultancies pay because inundation maps are statutory planning and insurance inputs.
- Testing and validation: Interpolate a synthetic water surface over a known valley and verify depth values and extent against hand computation.

### I-016 - Flood scenario transition analytics

- Description: Compare two or more inundation scenarios as class-transition matrices and change maps, showing which parcels gain or lose depth classes and where extents diverge most. Practitioners compare floods with raster math today, but no mainstream product ships transition analytics tied to parcel exposure. GEO-OS proposes this as a decision-support layer for levee, zoning and mitigation studies.
- User problem: Scenario comparisons are eyeballed side by side, so the spatial story of what changes is never quantified.
- Target user: floodplain managers, levee districts, mitigation planners
- Dependencies: I-015; I-019; I-020
- Required components: class transition matrix engine; gain and loss mapping; parcel exposure joins; scenario metadata registry
- Provenance: proposed
- Complexity: medium
- Priority: P2
- Commercial potential: Flood agencies and insurers would pay if scenario deltas become auditable decision evidence.
- Testing and validation: Feed two synthetic depth grids with known differences and verify the transition matrix and parcel joins exactly.

### I-017 - HEC-RAS geometry import

- Description: Import HEC-RAS geometry including river centerlines, cross sections, bank stations, ineffective flow areas and lateral structures into GIS layers with station-elevation points intact, following interchange patterns established by HEC-GeoRAS and the RiverGIS plugin. Imported geometry stays linked to the source model file for round trips. Attribute validation flags incomplete sections before modeling.
- User problem: Hydraulic geometry arrives as model files that GIS staff cannot view, QA or map without bespoke scripts.
- Target user: hydraulic engineers, GIS flood analysts, model QA reviewers
- Dependencies: I-009; HEC-RAS; RiverGIS
- Required components: HEC-RAS geometry reader; station-elevation table store; cross-section to centerline linking; attribute validation
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Flood studies are universal; agencies and consultancies pay for reliable model-to-map interchange.
- Testing and validation: Import a reference HEC-RAS geometry file and verify section counts, stationing and elevation points against the source.

### I-018 - HEC-RAS geometry export

- Description: Author or edit cross sections, centerlines and hydraulic structures in the GIS and export valid HEC-RAS geometry files with correct stationing, so engineers round-trip between mapping and modeling without re-digitizing. HEC-GeoRAS established this export path and RiverGIS continues it in QGIS. A round-trip diff report shows what changed versus the source model.
- User problem: Sections redrawn by engineers in model software diverge from GIS-mapped reality and QA becomes manual.
- Target user: hydraulic engineers, GIS flood analysts
- Dependencies: I-017; I-009; HEC-RAS
- Required components: geometry writer with station checking; structure attribute mapping; round-trip diff report
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Consultancies pay because modeling setup hours dominate flood study budgets.
- Testing and validation: Export an authored reach and re-import it in HEC-RAS reference tooling; verify zero geometry loss.

### I-019 - Hydraulic results raster ingest

- Description: Ingest depth, velocity, water surface and shear result rasters exported from HEC-RAS RAS Mapper and similar model post-processors as registered time-stamped layers for mapping, exposure queries and animation. RAS Mapper raster outputs are standard practice in flood mapping work. Derived maximum and arrival layers generate automatically per scenario.
- User problem: Model results land as loose rasters without scenario or timestamp context, so exposure analysis mislabels floods.
- Target user: floodplain managers, emergency planners, GIS flood analysts
- Dependencies: I-015
- Required components: multi-timestamp raster registry; max and arrival derived layers; velocity symbology
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Bundled with flood mapping; value is trustworthy scenario metadata on results.
- Testing and validation: Ingest a synthetic result set with timestamps and verify max and arrival layers against the source series.

### I-020 - Floodplain zoning overlays

- Description: Build regulatory-style floodplain overlays classifying floodway, flood fringe and floodway fringe from mapped extents, with zone symbology, parcel intersections and edit rules for adopted boundaries. FEMA-style floodway mapping and national floodplain zoning practice define the workflow. Adopted boundaries version separately from draft model outputs.
- User problem: Regulatory zones are maintained as flat shapefiles that drift from model outputs and cannot be traced to an adoption decision.
- Target user: floodplain administrators, planning departments, regulators
- Dependencies: I-015; I-019
- Required components: zone classifier; parcel intersection reports; adopted boundary versioning
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Local governments and flood agencies pay because zoning maps carry legal weight.
- Testing and validation: Classify a synthetic floodway study and verify zone polygons, parcel tallies and version snapshots.

### I-021 - Flood frequency analysis support

- Description: Store annual peak flow series per gauge, fit distributions such as Log-Pearson III and Gumbel with return-period estimates, and attach design flows to hydraulic modeling setup. HEC-SSP performs frequency analysis in US practice and GEO-OS keeps series and fits alongside the mapped gauge network. Fit diagnostics and record lengths stay visible for defensibility.
- User problem: Peak series and design flow tables live in statistics packages disconnected from gauges and model setup.
- Target user: hydrologists, hydraulic engineers, design reviewers
- Dependencies: I-031
- Required components: peak series tables; distribution fitting engine; return period plots; design flow registry
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Design consultancies pay because defensible design flows are the legal basis of drainage works.
- Testing and validation: Fit a published peak series and verify quantile estimates against reference computations for the same distribution.

### I-022 - Rain gauge network registry

- Description: Register rain gauges and climate stations with locations, periods of record, datum and data links, and map network coverage against catchments to expose gaps. Station network management is standard in hydro-met agencies. Coverage views drive where new gauges justify funding.
- User problem: Gauge metadata lives in national archives while basin analysts rebuild station lists project by project.
- Target user: hydro-met agencies, hydrologists, water resource planners
- Dependencies: I-007
- Required components: station registry; period of record tracking; coverage gap maps; data link fields
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Agencies pay for network planning; consultancies pay for reliable station metadata on every study.
- Testing and validation: Load a station list, compute coverage per catchment, and verify gap flags against hand-checked areas.

### I-023 - Areal precipitation and Thiessen weighting

- Description: Compute catchment-average rainfall by arithmetic mean, Thiessen polygons and isohyetal methods, with weights saved per catchment and storm. These are standard hydrology methods implemented in textbook workflows and GIS overlays. Storm averages feed runoff models and design checks with full provenance.
- User problem: Areal averages are recomputed inconsistently per event, so runoff comparisons across storms are unreliable.
- Target user: hydrologists, storm analysts, dam safety engineers
- Dependencies: I-022; I-007
- Required components: Thiessen generator; isohyetal weighting; storm average report tables
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Dam safety and design teams pay because storm averages anchor inflow estimates.
- Testing and validation: Compute Thiessen and isohyetal averages on a synthetic storm and verify against hand-computed weights.

### I-024 - Isohyet mapping

- Description: Interpolate point rainfall into isohyetal contour maps with storm totals and durations, using Surfer-style gridding adapted for rainfall surfaces, and attach maps to storm event records. Isohyetal mapping is a classic rainfall analysis product and Golden Software Surfer is the reference gridding tool. Maps version per event for design storm documentation.
- User problem: Storm contour maps are produced one-off in gridding software and lose their link to the station data used.
- Target user: hydrologists, design engineers, meteorology analysts
- Dependencies: I-022; Golden Software Surfer
- Required components: rainfall gridding; contour labeling; storm event registry links
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Design storm documentation is a paid deliverable in dam and drainage studies.
- Testing and validation: Grid a synthetic storm field and verify contour placement and totals against the generating function.

### I-025 - IDF curve fitting workspace

- Description: Fit intensity-duration-frequency curves from station annual maxima with common distributions, plot curves per station, and adjust regionalized IDF for site use. IDF data products such as NOAA Atlas 14 exist and HEC-HMS consumes IDF for frequency storms. The hybrid step is station-linked curve fitting and scenario adjustment inside the GIS with citable parameters.
- User problem: IDF curves are copied from reports without local fitting, so urban drainage designs inherit unknown uncertainty.
- Target user: drainage design engineers, hydrologists, standards bodies
- Dependencies: I-022; HEC-HMS
- Required components: annual maxima extraction; distribution fitting; IDF plot engine; adjustment factor tables
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Municipal engineering departments pay for locally fitted IDF curves behind drainage approvals.
- Testing and validation: Fit a reference station series and verify curve ordinates against independently computed quantiles.

### I-026 - Gridded precipitation ingest

- Description: Import gridded precipitation products in NetCDF and related formats, clip to basins, aggregate to daily or storm totals, and compare gauge data against grid cells for bias screening. NetCDF reading is established in QGIS and GRASS tooling and reanalysis products are common hydro-met inputs. Aggregates carry dataset identity so mixing sources stays visible.
- User problem: Gridded rainfall products arrive in formats that spreadsheet-era workflows cannot exploit basin-wide.
- Target user: hydrologists, climate adaptation analysts, basin modelers
- Dependencies: I-022; I-007; NetCDF; QGIS
- Required components: NetCDF reader; temporal aggregation; gauge-grid bias scatter tools
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Agencies and researchers pay because gridded products fill gauge gaps in ungauged basins.
- Testing and validation: Aggregate a reference NetCDF to monthly basin totals and verify against published sample computations.

### I-027 - SCS curve number runoff estimation

- Description: Combine land cover, soils and hydrologic condition into curve number grids, compute retention and runoff depth per storm rainfall, and aggregate runoff volume per subcatchment. NRCS curve number methods are implemented in ArcGIS workflows and consumed by HEC-HMS. CN tables are versioned so scenario reruns stay comparable.
- User problem: Runoff volumes computed in spreadsheets per subcatchment cannot be updated when land cover changes.
- Target user: stormwater engineers, watershed planners, drainage reviewers
- Dependencies: I-008; I-023; ArcGIS Pro; HEC-HMS
- Required components: soil and land cover CN lookup matrices; runoff depth raster engine; subcatchment volume aggregation
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Municipal drainage and land development reviews pay because CN runoff numbers approve or reject projects.
- Testing and validation: Compute runoff for a reference rainfall on published CN examples and verify depths against manual NRCS computation.

### I-028 - Rational method and Tc calculators

- Description: Run rational method peak flow estimates for small urban catchments with intensity from IDF, runoff coefficient tables and computed times of concentration, with assumptions and limits surfaced in reports. The rational method is standard engineering practice taught and coded widely. Results attach to the mapped catchment for review.
- User problem: Rational method runs live in spreadsheets and cannot be audited against the catchments they claim to represent.
- Target user: municipal drainage engineers, site developers, reviewers
- Dependencies: I-025; I-012
- Required components: runoff coefficient tables; IDF intensity lookup; peak flow report generator
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Small-catchment design is high-volume municipal work; reviewers pay for checkable calculations.
- Testing and validation: Compute peak flow for a textbook example and verify against the published worked solution.

### I-029 - Synthetic unit hydrograph support

- Description: Derive SCS dimensionless and synthetic unit hydrographs per subcatchment from lag time and area, and expose them as tables ready for event model assembly. HEC-HMS builds unit hydrographs from basin parameters and GEO-OS prepares and visualizes them map-side. Parameter changes propagate to UH plots immediately.
- User problem: UH parameters are tuned inside models where their spatial meaning disappears from the map.
- Target user: event modelers, dam safety engineers, hydrology consultants
- Dependencies: I-012; I-027; HEC-HMS
- Required components: UH computation engine; parameter tables; UH plots per subcatchment
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Dam breach and storm studies pay because UH quality changes routed peaks.
- Testing and validation: Derive a UH from a reference lag and area and verify peak and timing against HEC-HMS values.

### I-030 - HEC-HMS basin model interchange

- Description: Export subcatchment schemas covering areas, curve number or lag parameters and downstream topology as HEC-HMS basin model inputs, and import HMS-run results back for mapping, keeping the GIS as the basin parameter authority. HEC-HMS is the standard event modeling tool and the exchange layer is a hybrid contribution because no GIS ships first-class HMS interchange today. Parameter comparison reports flag drift between map and model.
- User problem: Basin parameters are retyped between GIS and HMS, and when models update nobody knows which numbers are current.
- Target user: hydrologic modelers, flood study teams, dam safety engineers
- Dependencies: I-008; I-027; I-029; HEC-HMS
- Required components: basin schema exporter; result ingest mapper; parameter comparison reports
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Flood study teams pay to eliminate re-keying errors between GIS and the modeling standard.
- Testing and validation: Round trip a synthetic basin schema through export and import and verify parameter and topology equality.

### I-031 - Hydrometric station registry and rating tables

- Description: Register river gauges with datum, period of record and stage-discharge rating tables, and link observed series to mapped reaches for validation and reporting. Gauge registries and ratings are standard hydrometric agency practice. Rating shifts and revisions are tracked with dates so historical flows reproduce correctly.
- User problem: Gauge metadata and rating curves live in agency systems that project GIS cannot query, so validation repeats from scratch.
- Target user: hydrometric agencies, flood forecasters, water resource engineers
- Dependencies: I-009
- Required components: gauge registry; rating curve tables with shift tracking; series linkage
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Agencies pay for internal use; consultancies pay for licensed gauge context in studies.
- Testing and validation: Load a rating table and verify stage-to-discharge conversions against published rating values.

### I-032 - Gauge-to-network flow animation

- Description: Animate mapped stream networks with gauge-derived discharge over time, scaling line weight or color by flow per reach between gauges, so basin response to a storm can be reviewed as a moving map. Time-enabled mapping exists, but routing gauge series along live network topology for animation is proposed as an integrated capability. Reach flows between gauges carry interpolation confidence flags.
- User problem: Storm response is reviewed as gauge hydrographs in isolation, and the basin-wide spatial story never reaches decision makers.
- Target user: flood forecasters, basin agencies, communication teams
- Dependencies: I-031; I-005; I-008
- Required components: network routing of time series; animation renderer; interpolation confidence flags
- Provenance: proposed
- Complexity: medium
- Priority: P2
- Commercial potential: Flood agencies and water managers would pay for communication-grade basin animations during events.
- Testing and validation: Animate a synthetic event on a branched network and verify reach scaling matches the routed series.

### I-033 - Drought index mapping

- Description: Compute Standardized Precipitation Index and related indices from station or gridded rainfall, map them by period, and track drought classes over time per catchment. SPI is a widely adopted standard index with established computation practice. Catchment-level time series support drought declaration and relief processes.
- User problem: Drought assessments assemble indices per station in spreadsheets and never roll up to catchment decisions.
- Target user: drought managers, agricultural agencies, water resource planners
- Dependencies: I-022; I-026
- Required components: SPI engine; class symbology; index time series by catchment
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Governments pay because drought declarations trigger compensation and restrictions.
- Testing and validation: Compute SPI on a reference rainfall series and verify class assignments against published worked examples.

### I-034 - Baseflow and low-flow mapping

- Description: Estimate baseflow contribution and low-flow susceptibility by combining geology, soils and recession behavior of gauge records, mapping a baseflow index per catchment. National datasets use soil-and-geology-based BFI estimation such as BFIHOST-style methods in UK practice. The hybrid step is computing comparable indices from local data inside the GIS.
- User problem: Low-flow design for abstractions and effluent dilution relies on national grids that miss local geology and recession behavior.
- Target user: water abstraction regulators, environmental flow analysts, hydrogeologists
- Dependencies: I-031; I-007; H-009
- Required components: recession segment analyzer; BFI estimator; catchment index tables
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Regulators and water utilities pay because abstraction licensing depends on defensible low-flow statistics.
- Testing and validation: Estimate BFI for a reference gauged catchment and compare with the national grid value for that catchment.

### I-035 - Water well database

- Description: Manage water well records with construction details, screen intervals, casing, lithology logs, yield tests and ownership, tied to point geometry and reprojection. State and national well databases set the pattern and GMS concept references show well data feeding groundwater models. Lithology picks share the rock vocabulary so wells and geology stay joinable.
- User problem: Well records sit in scanned paper archives, so drilling decisions repeat past mistakes and aquifer data stays locked.
- Target user: hydrogeologists, water utility engineers, drilling regulators
- Dependencies: H-011; H-009; PostGIS
- Required components: well registry tables; construction diagram fields; lithology vocabulary link; yield test records
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Utilities and regulators pay because well records are legal and operational assets.
- Testing and validation: Import a sample well registry, verify screen and lithology integrity checks, and confirm reprojection round trip.

### I-036 - Groundwater level surfaces

- Description: Build water table and potentiometric surfaces from well level measurements with kriging or IDW, flagging interpolation confidence where control is sparse, and version surfaces by season or year. Surfer and ArcGIS gridding cover the mechanics and groundwater practice adds interpretation rules. Versioned surfaces support storage change and trend questions.
- User problem: Water table maps are drawn once per study and cannot be compared across seasons or years consistently.
- Target user: hydrogeologists, groundwater managers, wellfield operators
- Dependencies: I-035; H-025; Golden Software Surfer
- Required components: level measurement registry; surface gridding adapters; confidence masking; seasonal versioning
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Utilities and regulators pay because water level trends drive abstraction decisions.
- Testing and validation: Grid synthetic heads with known field and verify residuals and confidence masks against the truth surface.

### I-037 - Head gradient and flow direction mapping

- Description: Derive hydraulic gradient arrows and inferred groundwater flow directions from head surfaces, with checks against known boundaries such as rivers and barriers, supporting plume and recharge reasoning. Gradient mapping from potentiometric surfaces is standard hydrogeology practice supported by GMS-class tooling. Vector fields export for modeling pre-processing.
- User problem: Flow directions are sketched manually on potentiometric maps and misread near boundaries and barriers.
- Target user: hydrogeologists, contaminant hydrogeologists, wellfield planners
- Dependencies: I-036; GMS
- Required components: gradient vector field engine; boundary alignment QA; flow net support tables
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Contaminated site assessments pay because flow direction evidence anchors plume interpretation.
- Testing and validation: Derive gradients on a synthetic tilted head field and verify arrow directions match the analytic gradient.

### I-038 - Well hydrograph recession analysis

- Description: Fit recession constants to well and spring hydrographs, estimate storage change between recessions, and map recession-derived storage proxies per aquifer compartment. Recession analysis is established hydrogeology in research literature, but integrated recession-to-storage mapping tied to well databases is proposed as a GEO-OS capability. Compartments are user-defined zones over the well network.
- User problem: Aquifer storage trends are inferred qualitatively from scattered hydrographs and cannot be mapped for management.
- Target user: groundwater managers, hydrogeologists, drought planners
- Dependencies: I-035; I-036
- Required components: recession fitting engine; storage change calculator; compartment proxy maps
- Provenance: proposed
- Complexity: medium
- Priority: P2
- Commercial potential: Basin authorities would pay if recession-based storage proxies support pumping restrictions with evidence.
- Testing and validation: Fit recessions on synthetic hydrographs with known constants and verify storage deltas against the truth series.

### I-039 - DRASTIC vulnerability mapping

- Description: Assemble DRASTIC groundwater vulnerability layers covering depth to water, recharge, aquifer media, soil, topography, impact and conductivity with the standard rating and weighting scheme, and map relative vulnerability classes. DRASTIC is an established EPA-origin method widely applied in GIS. Rating tables remain editable so local calibration is transparent.
- User problem: Vulnerability maps are assembled once in consultancy projects and cannot be maintained as new soil or depth data arrives.
- Target user: environmental regulators, source water protection staff, land use planners
- Dependencies: I-036; I-041; H-009
- Required components: DRASTIC rating tables; weighted overlay engine; vulnerability class symbology
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Regulators and water suppliers pay because vulnerability maps steer protection zoning and permitting.
- Testing and validation: Apply the standard DRASTIC ratings to a synthetic area and verify class outputs against a manual walkthrough.

### I-040 - Wellhead protection zone computation

- Description: Compute wellhead protection capture zones using simple analytic or buffer-based methods for screening, and manage adopted protection zones as regulatory layers. Wellhead protection delineation is established practice in water agencies with methods from fixed circles to analytic elements. Screening zones label their method so adopted zones are never confused with estimates.
- User problem: Protection zones are digitized as circles with no method record, weakening legal defensibility.
- Target user: water utility protection coordinators, regulators, planners
- Dependencies: I-037; I-035
- Required components: analytic zone calculator; buffer fallback; adopted zone registry
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Utilities pay because protection zones constrain land use and require defensible delineation.
- Testing and validation: Compute a synthetic capture zone with a known time-of-travel radius and verify the boundary against the analytic result.

### I-041 - Recharge potential mapping

- Description: Score and map relative recharge potential per catchment from rainfall, soils, slope, land cover and geology with transparent weights, then track field-verified estimates against mapped potential to improve the model. Recharge estimation is standard hydrogeology literature but no mainstream product ships a verifiable, auditable recharge mapping workflow. GEO-OS proposes it as a planning-screen tool, not a substitute for measured recharge.
- User problem: Recharge assumptions in allocation plans are invisible and cannot be updated when land cover changes.
- Target user: groundwater allocation planners, basin authorities, hydrogeologists
- Dependencies: I-039; H-041; I-026
- Required components: multi-criteria scorer; weight audit trail; verification sample registry; potential to verified comparison plots
- Provenance: proposed
- Complexity: medium
- Priority: P2
- Commercial potential: Basin authorities would pay if screening-grade recharge maps survive audit in allocation hearings.
- Testing and validation: Score a synthetic basin with known relative recharge ordering and verify rank recovery and audit trail completeness.

### I-042 - Water quality sample registry

- Description: Register surface and groundwater quality samples with coordinates, depth, field parameters and lab analytes, holding detection limits and method metadata so results compare correctly across surveys. Sampling program management is standard practice in environmental agencies and consultancies. The registry joins to wells and gauges so quality reads against its source context.
- User problem: Water quality data lands in lab PDFs and spreadsheets that cannot be mapped or compared across years and labs.
- Target user: water quality regulators, utilities, environmental consultants
- Dependencies: I-035; I-031; H-040
- Required components: sample registry; analyte dictionary with units; detection limit flags; lab import mappings
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Regulators and utilities pay because compliance reporting depends on trustworthy sample records.
- Testing and validation: Import a lab CSV with censored and unit-mismatched values and verify flags and dictionary binding.

### I-043 - Water quality compliance and trend mapping

- Description: Flag sites against standard limits per analyte, map exceedance patterns, and chart parameter trends over time with seasonality-aware summaries. Compliance reporting against standards is routine agency work and GEO-OS keeps thresholds as versioned, citable parameters. Trend summaries separate season from long-term change.
- User problem: Exceedance reviews rebuild threshold logic per report, so enforcement decisions cite inconsistent numbers.
- Target user: water quality regulators, utilities, watershed associations
- Dependencies: I-042
- Required components: versioned threshold tables; exceedance symbology; trend charts with seasonal adjustment; summary tables
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Regulators pay because exceedance maps and trends are enforcement evidence.
- Testing and validation: Run thresholds over a synthetic multi-year dataset with a planted trend and verify detection and seasonality handling.

### I-044 - Water infrastructure registry

- Description: Map water supply and treatment infrastructure including intakes, wells, pumps, transmission mains, reservoirs and treatment plants as networked assets with status, capacity and criticality attributes. Utility GIS practice defines asset registries and GEO-OS keeps water assets linked to hydrologic context like source catchments. Network connectivity fields support tracing from source to tap.
- User problem: Water assets live in CAD and asset software without hydrologic context, so source protection and drought response planning lack the linkage.
- Target user: water utility GIS teams, asset managers, emergency planners
- Dependencies: I-035; PostGIS
- Required components: asset point and line schemas; network connectivity fields; capacity and status attributes; source-catchment linkage
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Utilities pay because asset registries underpin operations, compliance and capital planning.
- Testing and validation: Register a synthetic network of intake, main and plant assets and verify source-to-tap tracing and attributes.

### I-045 - Irrigation command area mapping

- Description: Map irrigation command areas and distributary boundaries against canal networks, computing areas served per outlet and coverage gaps, with cropping season attributes. Command area mapping is standard practice in irrigation agency GIS. Outlet-to-area linkage supports equitable supply accounting.
- User problem: Command areas exist as legacy maps with no link to outlets, so service fairness and gap analysis stay anecdotal.
- Target user: irrigation department engineers, canal operators, agricultural planners
- Dependencies: I-046; I-044
- Required components: command area polygons; outlet-to-area linkage; coverage gap analysis; season attributes
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Irrigation agencies pay because command accountability drives water distribution disputes.
- Testing and validation: Link synthetic outlets to command polygons and verify served areas and gap flags against hand-measured totals.

### I-046 - Canal network and water duty tables

- Description: Digitize main canals, branches and distributaries with design discharge, and maintain water duty and rotation schedule tables such as warabandi-style allocations that assign flow time per outlet. Canal registers and duty calculations exist in irrigation engineering practice. The hybrid step is binding schedules to mapped outlets with flow-time analytics.
- User problem: Rotation schedules live on paper ledgers disconnected from the canal map, so disputes cannot be checked against records.
- Target user: canal officers, irrigation engineers, water users associations
- Dependencies: I-045
- Required components: canal network schema; water duty tables; rotation schedule store; flow time analytics
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Irrigation departments pay to digitize schedules and settle equity disputes with records.
- Testing and validation: Enter a synthetic rotation schedule and verify per-outlet flow time totals equal the design cycle.

### I-047 - Crop water requirement computation

- Description: Compute crop evapotranspiration per command area using FAO-56 reference ET and crop coefficients with planting calendars, producing seasonal water demand tables that compare against available supplies. FAO methods are standard and CROPWAT implements them as reference tooling. Demand tables bind to command polygons so gaps surface spatially.
- User problem: Water demand estimates are generic per-district figures that ignore which crops actually sit in each command area.
- Target user: irrigation planners, water managers, agricultural agencies
- Dependencies: I-045; I-026; CROPWAT
- Required components: Kc profile library; Penman-Monteith ET0 calculator; demand per command tables; supply-demand comparison
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Irrigation agencies pay because demand-supply gaps justify infrastructure investment.
- Testing and validation: Compute ETc for a reference crop calendar and verify against CROPWAT results for identical inputs.

### I-048 - Snow cover area mapping

- Description: Map snow-covered area from optical satellite scenes using NDSI thresholding with cloud and water masking, tracking SCA depletion curves per catchment across the melt season. NDSI-based snow mapping is standard remote sensing practice in hydrology services. Depletion curves feed melt-runoff forecasting context.
- User problem: Melt-season water supply planning lacks basin-specific snow depletion curves and relies on regional guesses.
- Target user: snow hydrologists, hydropower operators, water supply forecasters
- Dependencies: I-007; raster processing engine
- Required components: NDSI calculator; masking chain; SCA time series per catchment; depletion curve plots
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Hydropower and water agencies pay because melt timing drives reservoir operations.
- Testing and validation: Run NDSI on a reference scene with known snow extent and verify classified area within tolerance.

### I-049 - Glacier inventory and change mapping

- Description: Maintain glacier outlines with area, elevation range and aspect, and measure terminus and area change between epochs by overlaying multi-date inventories. Global and regional glacier inventory practice such as the Randolph Glacier Inventory defines the data model. Change statistics roll up per basin for water resource planning.
- User problem: Glacier change assessments depend on ad hoc digitizing that cannot be repeated consistently across epochs.
- Target user: glaciologists, water resource planners, climate analysts
- Dependencies: I-048; DEM
- Required components: glacier outline registry; epoch change overlays; area-elevation statistics
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Research programs and basin authorities pay because glacier contribution shapes long-term water planning.
- Testing and validation: Overlay two synthetic epoch outlines with known change and verify area delta and terminus metrics.

### I-050 - Catchment water balance ledger

- Description: Maintain per-catchment water balance tables of precipitation, evapotranspiration, runoff, storage change and abstraction with explicit closure checks and data lineage, updated as component datasets change. Basin accounting exists in planning tools like WEAP outside the GIS core. GEO-OS proposes a first-class ledger bound to catchment polygons so balances stay auditable and spatial.
- User problem: Basin water balances are rebuilt in spreadsheets per study and closure errors go unnoticed until they embarrass a review.
- Target user: basin authorities, water allocation planners, integrated water resource managers
- Dependencies: I-007; I-026; I-047; I-043
- Required components: balance table schema with closure checks; component ingest adapters; lineage metadata; per-catchment dashboards
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Basin authorities and development banks would pay because auditable balances underpin allocation agreements.
- Testing and validation: Load components for a synthetic basin with a known balance and verify closure reporting catches injected errors.

