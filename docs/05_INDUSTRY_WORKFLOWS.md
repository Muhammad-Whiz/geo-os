# GEO-OS Research Package - Deliverable 5: Industry Workflows

Status: research draft for the GEO-OS planning package. GEO-OS is in the research phase behind a strict approval gate; nothing in this document is a product commitment or a statement of shipped capability.

## How to read this document

- Purpose. This deliverable maps the planned GEO-OS department catalogue (26 departments, A to Z, 1,290 features) onto the end-to-end workflows of the 30 target professions named in the research brief.
- Department letters. References like "(B)" or "(O, T)" point to the departments defined in depts.json: A GIS, B Land Surveying, C Topographic Surveying, D Cartography, E Remote Sensing, F Drone Mapping and Photogrammetry, G 3D Geospatial Computing, H Geology and Earth Sciences, I Hydrology and Water Resources, J Environmental Intelligence, K Agriculture and Forestry, L Civil Engineering and Infrastructure, M Urban and Regional Planning, N Oceanography and Coastal Geography, O GIS Field Operations, P Geospatial AI, Q Geospatial Data Infrastructure, R Research and Scientific Analysis, S Enterprise Management, T Reporting and Automation, U Platform and Extensibility, V Disaster Management and Emergency Response, W Geospatial Intelligence and Public Safety, X Land Administration and Real Estate, Y Transportation and Logistics, Z Energy and Utilities.
- Sourcing honesty. The workflows below are synthesized from publicly documented professional practice: standards bodies, agency guidance, vendor documentation, and professional literature. They are not based on customer interviews, and no customer demand claims are made. The "Most expensive problems" entries list recurring cost drivers that appear in public professional discussion; no cost figures, market sizes, or survey statistics are claimed.
- Software lists. Products named under "Software used today" are real, publicly documented tools commonly associated with the profession in vendor and agency literature. They are examples, not endorsements, and no capability or price claims are made about them.
- "What GEO-OS adds" is design intent. Items describe differentiators the catalogue is designed to enable if approved: integration across departments, keyless onboarding, and shared data infrastructure. They are not claims of existing or shipped features.
- Structure. Every profession is covered in the same five-part structure so sections can be compared line by line.

## Summary table

| # | Industry | Main departments | Current software examples |
|---|----------|------------------|---------------------------|
| 1 | Surveying companies | B, C, O, D, S | Trimble Business Center, Leica Infinity, Carlson Survey, Civil 3D |
| 2 | Land surveyors | B, X, D, O | Trimble Business Center, Carlson, Civil 3D, Star*Net |
| 3 | Topographic surveyors | C, B, G, L | Civil 3D, Carlson, Leica Infinity, Global Mapper |
| 4 | Civil engineers | L, C, G, I | Civil 3D, Bentley OpenRoads, MicroStation, InfraWorks |
| 5 | Geographers | A, R, E, D | ArcGIS Pro, QGIS, Google Earth Engine, R, Python |
| 6 | Cartographers | D, A, Q, T | ArcGIS Pro, QGIS, Adobe Illustrator with MAPublisher, Mapbox Studio |
| 7 | Urban planners | M, X, A, G | ArcGIS Urban, CityEngine, QGIS, UrbanFootprint |
| 8 | Architects | G, L, C, A | Revit, Rhino with Grasshopper, SketchUp, Autodesk Forma |
| 9 | Geological engineers | H, G, I, D | Leapfrog, RockWorks, Surfer, Petrel, QGIS |
| 10 | Mining companies | H, B, C, J | GEOVIA Surpac, Datamine, Maptek Vulcan, Micromine, Deswik |
| 11 | Environmental scientists | J, E, P, R | ArcGIS, QGIS, ENVI, ERDAS IMAGINE, R |
| 12 | Hydrologists | I, C, R, D | HEC-RAS, HEC-HMS, SWMM, DHI MIKE, WaterGEMS |
| 13 | Agricultural companies | K, E, P, T | John Deere Operations Center, Climate FieldView, Trimble Ag Software |
| 14 | Forestry departments | K, E, F, O | ArcGIS, QGIS, FVS, FUSION |
| 15 | Government agencies | A, Q, D, V | ArcGIS Enterprise, QGIS, ERDAS IMAGINE, FME, GeoServer |
| 16 | Municipal authorities | A, X, O, T | ArcGIS, Cityworks, Accela, QGIS |
| 17 | Construction companies | L, B, F, C | Autodesk Construction Cloud, Trimble Connect, Procore, Leica iCON |
| 18 | Infrastructure operators | L, O, S, T | ArcGIS Utility Network, IBM Maximo, GE Smallworld, Cityworks |
| 19 | Research institutions | R, Q, P, E | QGIS, GRASS GIS, R, Python, Google Earth Engine |
| 20 | Universities | A, B, E, M | ArcGIS, QGIS, ENVI, Google Earth Engine |
| 21 | Disaster management organizations | V, O, W, T | ArcGIS, WebEOC, HAZUS, QGIS |
| 22 | Energy companies | Z, H, F, T | ArcGIS Utility Network, GE Smallworld, Petrel, AutoCAD Map 3D |
| 23 | Water management organizations | I, L, T, J | WaterGEMS, InfoWater, HEC-RAS, SWMM, ArcGIS |
| 24 | Transportation authorities | Y, L, R, T | Bentley OpenRoads/OpenRail, Civil 3D, TransCAD, PTV Vissim |
| 25 | Drone mapping companies | F, G, D, Q | Pix4D, DroneDeploy, Agisoft Metashape, DJI Terra |
| 26 | Remote sensing specialists | E, P, Q, R | ENVI, ERDAS IMAGINE, SNAP, PCI Geomatica |
| 27 | Archaeologists | O, H, F, T | QGIS, ArcGIS, Agisoft Metashape, Leica Cyclone |
| 28 | Conservation organizations | J, K, O, T | SMART, ArcGIS, QGIS, Marxan, Global Forest Watch |
| 29 | Real estate developers | X, M, G, T | ArcGIS, QGIS, CoStar, Mapbox |
| 30 | Geospatial data companies | Q, A, P, T | Safe Software FME, PostGIS, GeoServer, ArcGIS, CARTO |

### 1. Surveying companies
- Primary workflows:
  - Project intake, control planning, and crew assignment with client deliverables tracked (S, O).
  - GNSS and total station field capture feeding traverse adjustment and network least squares (O, B).
  - Boundary resolution and plat preparation tied to cadastral records (B, X).
  - Topographic detail capture and surface modeling prepared for engineering handoff (C, G).
  - Final plat, map, and report composition in client-ready layouts (D, T).
  - Job costing, deliverable archiving, and repeat-client reporting (S, T).
- Most expensive problems:
  - Rework when data moves between field software, CAD, and GIS in incompatible formats.
  - Duplicated data entry between office and field systems.
  - Reformatting deliverables to match each client's required coordinate system and schema.
- Software used today: Trimble Business Center, Leica Infinity, Carlson Survey, Autodesk Civil 3D, Star*Net, QGIS, Global Mapper.
- What GEO-OS adds:
  - A single data backbone from raw observations to signed plats, replacing per-stage file exports.
  - Keyless onboarding so new crews and seasonal staff start without license provisioning delays.
  - Automated reporting and archiving tied directly to the project record (T, S).
- Accuracy and compliance notes: Adjustment and closure reporting must follow jurisdictional survey standards; GEO-OS records metadata and adjustment provenance to support review under those rules.

### 2. Land surveyors
- Primary workflows:
  - Monument search and boundary evidence research against cadastral records (X, O).
  - Field traverse and GNSS observation with closure and least squares adjustment (B).
  - Boundary computation with record-plat comparisons and conflict flagging (B, X).
  - Plat drafting, legal description support, and map composition (D, X).
  - Deliverable submission, approval tracking, and client archiving (T, Q).
- Most expensive problems:
  - Reconciling conflicting record evidence across old plats, deeds, and field notes.
  - Getting office-grade adjustment and drafting capability to small field teams.
  - Repeated manual digitizing of historic documents for each new project.
- Software used today: Trimble Business Center, Carlson, Autodesk Civil 3D, AutoCAD, Star*Net, QGIS.
- What GEO-OS adds:
  - Evidence, observations, and computations kept in one lineage-tracked project (B, X, Q).
  - Reproducible adjustment runs so results can be re-derived and defended.
  - Simple role-based onboarding for licensed surveyors and trainees.
- Accuracy and compliance notes: Plat content, monumentation, and record research must meet state or provincial survey statutes; GEO-OS preserves provenance to support professional review and stamping.

### 3. Topographic surveyors
- Primary workflows:
  - Survey scheme design with control points and check points (C, B).
  - GNSS, total station, and level capture of breaklines, features, and spot heights (O, C).
  - Surface model construction, contouring, and feature extraction (C, G).
  - Cross-sections, volume computations, and grading support for engineers (C, L).
  - Plan and profile drawing export in client templates (D, T).
- Most expensive problems:
  - Cleaning noise such as vegetation, vehicles, and pedestrians out of captured surfaces.
  - Volume disputes when contractor and surveyor surfaces differ.
  - Rebuilding the same feature coding to match each client's schema.
- Software used today: Autodesk Civil 3D, Carlson, Leica Infinity, Trimble Business Center, QGIS, Global Mapper.
- What GEO-OS adds:
  - One shared feature-code library used by both field capture and office production (O, C).
  - Volume computations with documented surface provenance for dispute avoidance (C, T).
  - Direct export into recurring client templates instead of manual redraw (T, D).
- Accuracy and compliance notes: Deliverables typically specify contour intervals, accuracy classes, and metadata; GEO-OS documents capture method and accuracy per layer to support those specifications.

### 4. Civil engineers
- Primary workflows:
  - Site data intake from survey, lidar, and imagery with source accuracy preserved (C, E, F).
  - Terrain and corridor modeling with grading and earthwork analysis (L, G).
  - Utility and drainage design tied to catchment and network data (L, I).
  - Plan production, quantity takeoff, and constructability checks (L, T).
  - As-built capture and structured handoff to asset owners (L, Q).
- Most expensive problems:
  - Survey data translation into design packages losing coordinate system and accuracy metadata.
  - Parallel models in design, GIS, and owner systems that drift apart over the project life.
  - Earthwork quantity disputes between contractor and owner surfaces.
- Software used today: Autodesk Civil 3D, Bentley OpenRoads, MicroStation, InfraWorks, 12d Model, ArcGIS.
- What GEO-OS adds:
  - One shared base surface of record across survey, design, and quantities (C, L).
  - Reproducible quantity reports regenerated from tracked data versions (T, Q).
  - Handoff to owners that keeps asset attributes instead of flattening everything to drawings.
- Accuracy and compliance notes: Designs and drainage must meet local codes and authority approval processes; GEO-OS keeps source accuracy and design versions auditable for those reviews.

### 5. Geographers
- Primary workflows:
  - Multi-source data assembly, cleaning, and cataloguing (A, Q).
  - Spatial analysis: overlay, interpolation, network, and suitability studies (A, R).
  - Remote sensing classification and change detection (E, P).
  - Cartographic communication, atlases, and story-style outputs (D).
  - Reproducible analysis notebooks and published results (R, T).
- Most expensive problems:
  - Gluing together tools from different ecosystems for every project.
  - Reproducing an analysis years later when inputs and code have changed.
  - Sharing results with colleagues and stakeholders outside the GIS team.
- Software used today: ArcGIS Pro, QGIS, Google Earth Engine, GRASS GIS, SAGA GIS, R with sf and terra, Python with GeoPandas.
- What GEO-OS adds:
  - Analysis, sensing, and cartography in one environment instead of three toolchains (A, E, D).
  - Analysis lineage stored with the datasets it used (Q, R).
  - Outputs that non-specialists can open without the originating software (T).
- Compliance and accuracy notes: Geographic research involving people or restricted sites must respect data licenses and privacy rules; GEO-OS records license and sensitivity metadata per layer.

### 6. Cartographers
- Primary workflows:
  - Source data selection, generalization, and scale decisions (A, D).
  - Symbolization, label placement, and color design (D).
  - Multi-scale map series and atlas production (D, T).
  - Web tile and vector style publication (D, Q).
  - Print proofing and press-ready handoff (D, T).
- Most expensive problems:
  - Label placement and map-quality editing still consuming large manual effort.
  - Print and web products drifting apart as each is updated separately.
  - Source data updates forcing manual redo of styling work.
- Software used today: ArcGIS Pro, QGIS, Adobe Illustrator with MAPublisher, Mapbox Studio.
- What GEO-OS adds:
  - Styles applied against a live catalogue so source updates flow into products (Q, D).
  - Automation for series, atlas, and template-driven products (T).
  - Attribution and license metadata carried through into published maps (Q, D).
- Accuracy and compliance notes: Published maps must honor data attribution terms and restricted-data handling rules; GEO-OS keeps attribution as part of the product record.

### 7. Urban planners
- Primary workflows:
  - Existing conditions mapping: parcels, land use, transit, and demographics (M, X, A).
  - Zoning capacity and build-out analysis (M, R).
  - Scenario sketching and 3D massing review (M, G).
  - Public consultation mapping and feedback capture (M, O).
  - Adoption documents and statutory zoning map updates (D, T, X).
- Most expensive problems:
  - Scenarios built in one tool and mapped in another, with manual transfer between them.
  - Parcel and zoning layers maintained separately from the municipal GIS.
  - 3D studies requiring a separate visualization pipeline and specialist time.
- Software used today: ArcGIS Urban, Esri CityEngine, QGIS, SketchUp, UrbanFootprint.
- What GEO-OS adds:
  - Parcels, zoning, and scenarios in one model rather than linked exports (X, M).
  - 3D massing inside the same environment as the underlying data (G, M).
  - Consultation feedback flowing back into the same database (O, Q).
- Accuracy and compliance notes: Plans follow statutory notice, engagement, and adoption procedures; GEO-OS timestamps plan versions to support public records requirements.

### 8. Architects
- Primary workflows:
  - Site selection studies using terrain, access, and context layers (A, G).
  - Topographic and constraint intake for siting and setbacks (C, L).
  - 3D site and building massing with solar and view studies (G).
  - Coordination of documentation with the survey basis of the project (L, D).
  - Permit set export and municipal submission packaging (T, X).
- Most expensive problems:
  - Survey base data arriving as drawings that hide the true source accuracy.
  - Site context modeling rebuilt for every project from scratch.
  - Solar and shadow analysis run in disconnected add-on tools.
- Software used today: Autodesk Revit, AutoCAD, Rhino with Grasshopper, SketchUp, ArcGIS, Autodesk Forma.
- What GEO-OS adds:
  - Site intelligence attached to the model from day one instead of imported late (A, C, G).
  - One environment from context to massing without constant round-tripping (G, L).
  - Submission packages generated from tracked, dated source data (T, Q).
- Accuracy and compliance notes: Submissions must meet municipal drawing, setback, and energy rules; GEO-OS keeps the survey basis and analysis versions auditable.

### 9. Geological engineers
- Primary workflows:
  - Compilation of boreholes, outcrops, and geophysical results (H, O, Q).
  - 3D geological modeling and cross-section generation (H, G).
  - Hazard and slope stability screening against terrain data (H, C).
  - Groundwater interaction mapping with hydrology staff (H, I).
  - Report figures, logs, and maps for clients and regulators (D, T).
- Most expensive problems:
  - Moving subsurface interpretations between modeling and GIS environments by export and reimport.
  - Version confusion as 3D models evolve across reporting rounds.
  - Figures reassembled by hand for every report submission.
- Software used today: Seequent Leapfrog, RockWorks, Golden Software Surfer, SLB Petrel, Micromine, QGIS.
- What GEO-OS adds:
  - A common data store between 3D models, maps, and reports (H, G, D).
  - Report figures regenerated from the current model version (T).
  - Hazard screening that shares data directly with planning and civil work (M, L).
- Accuracy and compliance notes: Geotechnical deliverables follow jurisdictional engineering practice standards; GEO-OS logs model versions and input provenance for peer and regulator review.

### 10. Mining companies
- Primary workflows:
  - Exploration capture: geology logs, geochemistry, and geophysics (H, E, O).
  - Resource modeling and grade estimation (H, R).
  - Mine planning with terrain, haulage, and pit shell studies (H, L).
  - Survey-controlled volumes, stockpiles, and reconciliation (B, C, T).
  - Environmental monitoring and closure planning (J, K).
- Most expensive problems:
  - Exploration databases, resource models, and survey data held in separate systems.
  - Reconciliation gaps between planned and actual tonnages traced by hand.
  - Reporting cycles that recompile maps and figures manually.
- Software used today: GEOVIA Surpac, Datamine, Maptek Vulcan, Micromine, Seequent Leapfrog, Deswik, QGIS.
- What GEO-OS adds:
  - Survey, geology, and environment sharing one geodatabase (B, H, J).
  - Drone volume workflows feeding the same pit surfaces used by planning (F, C).
  - Scheduled automated report packs for operations and regulators (T).
- Accuracy and compliance notes: Public resource reporting follows recognized codes such as JORC and NI 43-101; GEO-OS keeps estimation inputs and survey sources traceable.

### 11. Environmental scientists
- Primary workflows:
  - Baseline study design and field sampling plans (J, O).
  - Remote sensing change detection and habitat mapping (E, P).
  - Integration of air, water, and noise results with sample locations (J, I).
  - Impact assessment overlays and cumulative effects analysis (J, R).
  - Regulatory report production with standard map sets (T, D).
- Most expensive problems:
  - Sample results living in spreadsheets disconnected from the maps they support.
  - Seasonal change analyses re-run across separate tool chains each cycle.
  - Regulator-required figures assembled manually at every submission.
- Software used today: ArcGIS, QGIS, ENVI, ERDAS IMAGINE, R, Google Earth Engine.
- What GEO-OS adds:
  - Field sampling, lab results, and imagery in one linked record (O, J, Q).
  - Automated recurring report packs for permit conditions (T).
  - Analysis scripts executed against shared, versioned data (R, Q).
- Accuracy and compliance notes: Assessments follow environmental assessment law and permit conditions; GEO-OS preserves collection method and chain-of-custody style provenance for samples.

### 12. Hydrologists
- Primary workflows:
  - Catchment delineation and terrain preprocessing (I, C).
  - Gauge, rainfall, well, and abstraction data integration (I, Q).
  - Rainfall-runoff and hydraulic modeling (I, R).
  - Floodplain mapping and profile production (I, D).
  - Drought, supply, and allocation monitoring dashboards (I, T).
- Most expensive problems:
  - Terrain data passed between GIS and hydraulic models with cleanup on every cycle.
  - Model versions diverging across studies and agencies.
  - Gauge networks monitored outside their spatial context.
- Software used today: HEC-RAS, HEC-HMS, EPA SWMM, DHI MIKE, Bentley WaterGEMS, ArcGIS, QGIS.
- What GEO-OS adds:
  - Terrain, observations, and model outputs in one catalogue (I, C, Q).
  - Dashboards refreshed automatically from live observations (T).
  - Flood maps tied to the exact model version that produced them (D, R).
- Accuracy and compliance notes: Flood mapping follows national floodplain mapping standards and agency review; GEO-OS records model setup and parameters for audit.

### 13. Agricultural companies
- Primary workflows:
  - Field boundary, soil, and drainage base mapping (K, A).
  - Imagery-driven crop monitoring and scouting missions (E, P, O).
  - Variable-rate prescription preparation and export (K, R).
  - Machinery operation and guidance data integration (K, Y).
  - Yield mapping and end-of-season reporting (K, T).
- Most expensive problems:
  - Agronomy, imagery, and machinery data held in separate vendor silos.
  - Prescriptions that do not reach equipment reliably or in the right format.
  - Season records scattered across exports, apps, and paper.
- Software used today: John Deere Operations Center, Climate FieldView, Trimble Ag Software, Agworld, QGIS.
- What GEO-OS adds:
  - Vendor-neutral storage for field operations records (Q, K).
  - Prescriptions exported in standard exchange formats to equipment (K, Y).
  - One season record from planting through yield (K, T).
- Accuracy and compliance notes: Farm data may involve privacy and subsidy reporting rules; GEO-OS keeps per-field access control and audit trails for those obligations.

### 14. Forestry departments
- Primary workflows:
  - Inventory planning and sample plot capture (K, O).
  - Lidar and imagery stand characterization (E, F, P).
  - Timber cruising, harvest planning, and road layout (K, C).
  - Silviculture tracking and regeneration monitoring (K, O).
  - Allowable cut calculations and sustainability reporting (T, R).
- Most expensive problems:
  - Inventory updates lagging field reality by long intervals.
  - Lidar processing requiring separate specialist tooling and staff.
  - Harvest compliance mapping done ad hoc for each operation.
- Software used today: ArcGIS, QGIS, USDA Forest Vegetation Simulator (FVS), FUSION/LDV, agency cruise compilers.
- What GEO-OS adds:
  - Drone and lidar pipelines inside the same system as the inventory (F, E, K).
  - Plot-to-stand updates without export cycles (O, K).
  - Statutory and certification report templates (T).
- Accuracy and compliance notes: Management follows certification schemes such as FSC and public harvest regulations; GEO-OS stores treatment history per stand to evidence compliance.

### 15. Government agencies
- Primary workflows:
  - Authoritative base data production and stewardship (A, Q).
  - Cadastre and survey integration (B, X).
  - Public mapping services and open data publication (D, Q).
  - Inter-agency support for disasters and public safety (V, W).
  - Legislative and statistical reporting (T, R).
- Most expensive problems:
  - Legacy desktop licensing spread unevenly across departments.
  - Data sharing governed by ad hoc file transfers rather than managed access.
  - The same base layers duplicated per department with diverging versions.
- Software used today: Esri ArcGIS Enterprise, QGIS, ERDAS IMAGINE, Safe Software FME, GeoServer.
- What GEO-OS adds:
  - A shared catalogue with per-department stewardship roles (Q).
  - Keyless onboarding that reduces license administration across large workforces.
  - Open data publication built into the same infrastructure (Q, D).
- Accuracy and compliance notes: Agencies operate under records laws, open data mandates, and privacy statutes; GEO-OS supports retention metadata and role-based access control.

### 16. Municipal authorities
- Primary workflows:
  - Parcel, addressing, and asset base mapping (A, X).
  - Permitting and inspection workflows with field capture (X, O).
  - Utilities coordination across water, sewer, and storm layers (I, Z).
  - Public-facing maps and dashboards (D, T).
  - Emergency operations mapping support (V).
- Most expensive problems:
  - Asset data split between GIS and maintenance systems.
  - Permit maps regenerated manually for each submission.
  - Service requests lacking a spatial workflow from intake to closure.
  - Public web maps maintained separately from internal data and going stale.
- Software used today: ArcGIS, Cityworks, Accela, QGIS.
- What GEO-OS adds:
  - One database serving permits, assets, and public maps (Q, X, A).
  - Offline-first field inspection capture that syncs when crews return (O).
  - Dashboards refreshed from live operational data (T).
- Accuracy and compliance notes: Municipalities follow public records law, web accessibility standards for public maps, and cadastral maintenance rules; GEO-OS records edit history for accountability.

### 17. Construction companies
- Primary workflows:
  - Bid-stage quantity takeoff from survey and models (L, C).
  - Layout and machine control data preparation (B, L).
  - Progress capture with drones and robotic total stations (F, O).
  - Earthwork and QA/QC volume checks (C, T).
  - As-built delivery to owners at handover (L, Q).
- Most expensive problems:
  - Model-to-field translations causing layout errors and rework.
  - Progress claims disputed over inconsistent volume methods.
  - As-builts assembled at project end from scattered records.
- Software used today: Autodesk Construction Cloud, Trimble Connect, Trimble Business Center, Leica iCON, Topcon Magnet, Procore, Civil 3D.
- What GEO-OS adds:
  - Continuous as-built capture during the job rather than end-of-job assembly (O, Q).
  - One surface of record for volume claims (C, T).
  - Layout data with tracked provenance back to the design model (Q, L).
- Accuracy and compliance notes: Work follows project specifications and local inspection requirements; GEO-OS keeps measurement methods documented to defend claims.

### 18. Infrastructure operators
- Primary workflows:
  - Asset registration and network modeling (L, Q).
  - Inspection routing and field capture (O, Y).
  - Condition data integration from sensors and imagery (E, J).
  - Maintenance prioritization and work order generation (S, T).
  - Capital planning with risk overlays (R, M).
- Most expensive problems:
  - Asset records inconsistent between engineering and operations teams.
  - Inspections recorded on paper or in siloed single-purpose apps.
  - Renewal planning without a unified risk view across asset classes.
- Software used today: ArcGIS Utility Network, IBM Maximo, GE Smallworld, Bentley OpenUtilities, Cityworks.
- What GEO-OS adds:
  - A shared network model across engineering, operations, and finance (L, S, Q).
  - Automated inspection dashboards (T).
  - Risk analytics computed on the same asset data (P, R).
- Accuracy and compliance notes: Operators face regulator reporting and safety obligations; GEO-OS provides edit trails and condition history per asset to evidence those duties.

### 19. Research institutions
- Primary workflows:
  - Study design and data acquisition from sensing platforms (E, R).
  - Data curation in catalogues with complete metadata (Q).
  - Method development in open analysis environments (R, U).
  - Geospatial AI experimentation and benchmarking (P).
  - Publication figures, data releases, and archiving (D, Q).
- Most expensive problems:
  - Methods locked on individual laptops in personal scripts.
  - Data sharing hampered by format heterogeneity across groups.
  - Reproducibility gaps between publications and the raw data behind them.
- Software used today: QGIS, GRASS GIS, R, Python, Google Earth Engine, MATLAB.
- What GEO-OS adds:
  - Reproducible pipelines stored alongside the data they ran on (Q, U).
  - Shared compute infrastructure instead of per-laptop processing (Q).
  - Data releases with preserved lineage so results remain citable (Q, R).
- Accuracy and compliance notes: Research follows funder data-management plans and ethics approval conditions; GEO-OS metadata is structured to support DMP-style reporting.

### 20. Universities
- Primary workflows:
  - Course laboratories in GIS, surveying, sensing, and planning (A, B, C, E, M).
  - Student project data management across semesters (Q).
  - Field campaigns with equipment scheduling and capture apps (O).
  - Thesis analysis and cartographic output (R, D).
  - Grant reporting and shared facility administration (S, T).
- Most expensive problems:
  - License costs and seat limits shaping what curricula can cover.
  - Lab data wiped or abandoned at semester end with no continuity.
  - Field equipment data scattered by course and instructor.
- Software used today: ArcGIS, QGIS, ENVI, ERDAS IMAGINE, Google Earth Engine.
- What GEO-OS adds:
  - One platform for teaching labs across departments (A, B, E, M).
  - Keyless access suited to large classes and rotating cohorts.
  - Student projects preserved in a shared catalogue for later reuse (Q).
- Accuracy and compliance notes: Teaching and research data must respect student privacy and ethics clearance; GEO-OS separates course, project, and personal data spaces.

### 21. Disaster management organizations
- Primary workflows:
  - Hazard and exposure basemapping maintained between events (V, A).
  - Early warning monitoring with sensing feeds (V, E).
  - Impact modeling and scenario exercises (V, R).
  - Response coordination maps and field damage capture (V, O, W).
  - Recovery needs assessment and donor reporting (V, T).
- Most expensive problems:
  - Crisis mapping rebuilt from scratch at each event.
  - Field damage reports not syncing into the common operating picture.
  - Multi-agency data incompatible in format, schema, and coordinate reference.
- Software used today: ArcGIS, Juvare WebEOC, FEMA HAZUS, QGIS.
- What GEO-OS adds:
  - Standing basemaps and exposure data maintained between events (Q, V).
  - Offline field capture that syncs when connectivity returns (O).
  - A common exchange schema for multi-agency operations (Q).
- Accuracy and compliance notes: Response follows national emergency management frameworks and interoperability protocols; GEO-OS logs map products and decisions for after-action review.

### 22. Energy companies
- Primary workflows:
  - Resource prospecting combining geology and sensing (Z, H, E).
  - Site survey and terrain studies for plants, lines, and pipelines (B, C).
  - Network and asset registration (Z, Q).
  - Inspection rounds: drone line patrol and thermal plant surveys (F, Z).
  - Regulatory reporting and outage analysis (T, Z).
- Most expensive problems:
  - Asset data fragmented across legacy drafting systems.
  - Inspection imagery reviewed outside its spatial context.
  - Regulatory submissions compiled by hand each cycle.
- Software used today: ArcGIS Utility Network, GE Smallworld, Bentley OpenUtilities, SLB Petrel, AutoCAD Map 3D.
- What GEO-OS adds:
  - One network model spanning prospecting, build, and operations (Z, Q).
  - Drone inspection pipelines with automated defect flagging (F, P).
  - Regulator report packs generated on schedule (T).
- Accuracy and compliance notes: Utilities report to energy regulators under asset, safety, and reliability rules; GEO-OS maintains inspection and maintenance histories per asset.

### 23. Water management organizations
- Primary workflows:
  - Source, wellfield, and intake mapping (I, Q).
  - Supply and distribution network modeling (I, L).
  - Demand and consumption monitoring (I, T).
  - Flood and drought operations with sensing feeds (I, E, V).
  - Quality sampling and compliance reporting (I, J, T).
- Most expensive problems:
  - Hydraulic models diverging from the GIS network data over time.
  - Meter and consumption records joined to assets manually.
  - Leak and outage records not linked to the modeled network.
  - Compliance sampling tracked in spreadsheets.
- Software used today: Bentley WaterGEMS, Autodesk Innovyze InfoWater, HEC-RAS, EPA SWMM, ArcGIS, SCADA systems.
- What GEO-OS adds:
  - GIS and hydraulic models reading one network source (I, Q).
  - Live dashboards for demand, pressure, and quality (T).
  - Sampling routes and results linked directly to assets (O, I).
- Accuracy and compliance notes: Utilities operate under drinking water and abstraction regulations; GEO-OS stores sampling results with location, method, and time metadata.

### 24. Transportation authorities
- Primary workflows:
  - Network inventory of roads, rail, transit, and signage (Y, A).
  - Condition surveys from instrumented vehicles and drones (Y, F).
  - Corridor design review with terrain and survey data (Y, L, C).
  - Traffic and safety analytics (Y, R, P).
  - Capital program reporting and public dashboards (T, D).
- Most expensive problems:
  - Linear referencing inconsistent across datasets and contractors.
  - Condition data delivered in varied contractor formats.
  - Public reporting requiring repeated manual map updates.
- Software used today: Bentley OpenRoads and OpenRail, Civil 3D, TransCAD, PTV Vissim, ArcGIS with Esri Roads and Highways.
- What GEO-OS adds:
  - One linear reference backbone for all network data (Y, Q).
  - Contractor deliverables validated on ingest (Q).
  - Dashboards regenerated automatically from live condition data (T).
- Accuracy and compliance notes: Authorities follow national road asset and road safety reporting standards; GEO-OS preserves survey and condition metadata per segment.

### 25. Drone mapping companies
- Primary workflows:
  - Flight planning and airspace checks (F, O).
  - Image capture with ground control (F, B).
  - Photogrammetric processing to point clouds and surfaces (F, G).
  - Deliverable production: orthomosaics, DEMs, and 3D models (F, D, G).
  - Client delivery, portals, and archive (Q, T).
- Most expensive problems:
  - Processing toolchains and output formats tied to specific vendors.
  - Ground control and flight logs lost between jobs and crews.
  - Reprocessing when clients change deliverable specifications.
- Software used today: Pix4D, DroneDeploy, Agisoft Metashape, DJI Terra, RealityCapture, Global Mapper.
- What GEO-OS adds:
  - Processing and delivery in one system with retained flight metadata (F, Q).
  - Reusable ground control archives across projects (B, Q).
  - Keyless onboarding for seasonal and contract crews.
- Compliance and accuracy notes: Flights must comply with aviation regulations and, frequently, data protection rules; GEO-OS keeps flight logs and processing parameters as records.

### 26. Remote sensing specialists
- Primary workflows:
  - Sensor data ingestion: optical, radar, and thermal (E, Q).
  - Calibration and atmospheric preprocessing (E).
  - Classification, time series, and change detection (E, P).
  - Product delivery with quality and confidence layers (E, D).
  - Algorithm packaging for reuse across teams (U, P).
- Most expensive problems:
  - Preprocessing chains re-implemented for each sensor or mission.
  - Large data transfers between archives and analysis machines.
  - Validation and accuracy reporting inconsistent across products.
- Software used today: ENVI, ERDAS IMAGINE, ESA SNAP, PCI Geomatica, Google Earth Engine, Orfeo Toolbox.
- What GEO-OS adds:
  - Standardized sensor chains on shared infrastructure (E, Q).
  - Built-in accuracy assessment workflows (R).
  - Published algorithms reusable across projects and teams (U).
  - Sensor-agnostic staging so new missions do not require new tooling (E, U).
- Compliance and accuracy notes: Imagery use must respect sensor licensing and national rules on sensitive sites; GEO-OS carries license and provenance metadata with every product.

### 27. Archaeologists
- Primary workflows:
  - Desk study of historic maps, registers, and records (X, A).
  - Geophysical and field survey capture (O, H).
  - Excavation recording: contexts, finds, and survey control (O, B).
  - Photogrammetry and 3D site documentation (F, G).
  - Site reporting and heritage register submission (T, D).
- Most expensive problems:
  - Excavation drawings, photos, and survey data hard to integrate after the dig.
  - 3D documentation requiring a separate photogrammetry toolchain.
  - Heritage reporting formats repeated manually per site.
  - Archive drawings and historic maps re-digitized for each new desk study.
- Software used today: QGIS, ArcGIS, Agisoft Metashape, Leica Cyclone.
- What GEO-OS adds:
  - Contexts, finds, and coordinates in one linked record (O, Q).
  - Photogrammetry inside the project database (F, G).
  - Report figures generated from live project data (T).
- Compliance and accuracy notes: Fieldwork follows heritage permits and site confidentiality rules; GEO-OS supports restricted-access layers and finds provenance records.

### 28. Conservation organizations
- Primary workflows:
  - Habitat and species baseline mapping (J, K, A).
  - Ranger patrol and sighting capture (O, W).
  - Threat monitoring from imagery and alert feeds (E, P).
  - Protected area planning and zoning (M, R).
  - Donor and treaty reporting (T, D).
- Most expensive problems:
  - Patrol data trapped in bespoke or single-purpose apps.
  - Different ranger teams using different patrol apps with no common schema.
  - Imagery alerts reviewed outside the conservation record.
  - Reporting to multiple funders in different templates.
- Software used today: SMART (Spatial Monitoring and Reporting Tool), ArcGIS, QGIS, Google Earth Engine, Marxan, Global Forest Watch.
- What GEO-OS adds:
  - Patrol, sighting, and imagery alerts in one timeline (O, E, Q).
  - Conservation analytics on shared infrastructure (R, P).
  - Templated funder and treaty reports (T).
- Compliance and accuracy notes: Conservation data often includes sensitive species locations; GEO-OS supports location masking and tiered access for sensitive records.

### 29. Real estate developers
- Primary workflows:
  - Site search with zoning, access, and constraint screening (X, M, A).
  - Due diligence surveys and title overlap checks (B, X).
  - Yield studies and massing options (M, G).
  - Entitlement submission packages (T, X).
  - Marketing visuals and phasing maps (D, G).
- Most expensive problems:
  - Cadastral, zoning, and market data pulled from many separate portals.
  - Feasibility studies rebuilt from zero for every site.
  - Entitlement documents assembled manually for each submission.
  - Site data re-collected because earlier sources cannot be re-checked.
- Software used today: ArcGIS, QGIS, CoStar, Mapbox, Google Earth.
- What GEO-OS adds:
  - One screening workspace across parcels, zoning, and terrain (X, M, C).
  - Tracked due-diligence evidence with dates and sources (Q).
  - Reproducible feasibility and submission templates (T).
- Compliance and accuracy notes: Transactions follow land registration and disclosure rules; GEO-OS keeps source licenses and retrieval dates attached to every study.

### 30. Geospatial data companies
- Primary workflows:
  - Multi-source ingestion, conflation, and cleaning (Q, A).
  - Schema and quality management (Q, R).
  - Product packaging: tiles, APIs, and extracts (Q, D).
  - Customer delivery pipelines and service monitoring (T, S).
  - Analytics and derived product development (P, R).
- Most expensive problems:
  - Pipelines stitched together from per-format tools.
  - Quality regressions discovered by customers rather than by tests.
  - Lineage lost between source updates and published products.
- Software used today: Safe Software FME, PostGIS, GeoServer, ArcGIS, CARTO, Snowflake.
- What GEO-OS adds:
  - Lineage-tracked pipelines on shared infrastructure (Q).
  - Automated validation gates before release (R, T).
  - One catalogue spanning sources, products, and customers (Q, S).
- Compliance and accuracy notes: Data businesses operate under licensing terms and privacy law; GEO-OS enforces schema contracts and carries license metadata through derived products.

## Relationship to other deliverables

This document depends on the department catalogue in depts.json and the feature inventory (Deliverable 2). Department references here describe planned capability areas, not shipped features; any workflow claim must be re-validated against the approved catalogue before GEO-OS product statements are made. Corrections to software attributions or workflow steps should be raised as edits to this file only, since the document is a research synthesis and not a statement of customer commitments.
