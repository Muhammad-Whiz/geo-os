# Deliverable 3: GEO-OS Product Architecture

Status: research deliverable, proposal only. Nothing in this document is built or committed until the Phase 0 approval gate passes.
Inputs: docs/01_EARTH_COMMONS_AUDIT.md (verified Earth Commons inventory), depts.json (26 departments A to Z, 1,290 features), docs/02_FEATURE_INVENTORY.md (feature master catalogue, 1,290 valid rows).
Scope: product and system architecture for GEO-OS as a distinct professional product that shares engines and libraries with Earth Commons (EC) without inheriting EC's consumer identity.

## 1. Architecture principles

P1 - One shared geospatial core, two products. EC and GEO-OS share engines (map canvas, CRS, caching, ingestion, collaboration primitives, offline shell) as versioned internal libraries. EC keeps its consumer and knowledge surfaces; GEO-OS reuses engines, not surfaces (audit section 5: "it gets engines, not surfaces").

P2 - Modularity with a registry, not a directory tree. The 26 departments are product modules registered against a small kernel. Modules never reach into each other; they communicate through the registry, an event bus, and shared data services. A department can ship, disable, or fail independently.

P3 - No unjustified microservices. The default is a modular monolith. A separate deployable service must pass explicit criteria (section 5.3). EC runs two mini services (chat on :3003, collaboration on :3004); GEO-OS absorbs the collaboration capability into its team service and does not inherit the chat service.

P4 - Browser, worker, backend split. Interactive rendering and light geometry in the browser; CPU-bound transforms and decodes in Web Workers; anything that outlives a few seconds or exceeds browser memory becomes a backend job. No feature may do heavy work on the main thread.

P5 - Standards-first. OGC APIs, STAC, COG, GeoPackage, GeoParquet, GeoTIFF, PROJ, and GDAL conventions are the contract layer. Proprietary choices are allowed only where standards have no answer (for example PMTiles for single-file offline tiles) and always with import and export paths.

P6 - Honest failure surfacing. EC's SourceCache discipline (cached results with explicit failure lines, nothing masked) becomes a platform rule: every service and module reports degraded state verbatim, with staleness labels where cached data is shown.

P7 - Data portability and exit. Any dataset a user brings or creates can be exported (GeoPackage, GeoTIFF/COG, GeoParquet, GeoJSON, CSV). No lock-in by format, ever.

P8 - Graceful tiering. One architecture must run as a cloud tenant, a Docker Compose self-host, and an air-gapped install. Capabilities degrade by tier explicitly, never silently.

P9 - Approval gate. This document proposes; it does not authorize. Each architectural commitment enters the build plan only after the Phase 0 review signs it off.

## 2. System context

### 2.1 Context diagram

```mermaid
flowchart TD
    subgraph Clients["Client tier"]
        SPA["Browser workspace - Next.js SPA"]
        PWA["Field PWA - offline shell"]
        CLI["Scripting clients - Python, CLI"]
        OGC["Third-party GIS clients - QGIS, ArcGIS"]
    end

    subgraph Plane["GEO-OS application plane"]
        APP["Web app - Next.js, UI shell and BFF"]
        CORE["Core API - TypeScript"]
        GEO["Geoprocessing API - Python FastAPI"]
        JOBS["Background workers - ingest, process, export"]
        PLUG["Plugin runtime - sandboxed"]
    end

    subgraph Data["Data plane"]
        PG[("PostgreSQL + PostGIS")]
        STAC[("STAC catalog - pgstac, proposal")]
        OBJ[("Object storage - COG, GeoPackage, LAZ")]
        LAKE[("GeoParquet analytics lake")]
        TILES[("Tile cache - PMTiles, MBTiles, CDN")]
        QUEUE[("Queue and cache - Redis or Valkey")]
    end

    subgraph Ext["External world"]
        EOS["EO sources - NASA GIBS, Copernicus, USGS, STAC catalogs"]
        VEC["Vector sources - OSM, Overpass, national open data"]
        LIVE["Live feeds - weather, seismic, hydrology pulse APIs"]
        IDP["Identity providers - OIDC, SAML for enterprise"]
        MKT["Plugin marketplace registry"]
    end

    SPA --> APP
    PWA --> APP
    APP --> CORE
    PLUG --> CORE
    CLI --> CORE
    OGC --> CORE
    CORE --> PG
    CORE --> STAC
    CORE --> QUEUE
    CORE --> TILES
    GEO --> PG
    GEO --> STAC
    GEO --> LAKE
    GEO --> OBJ
    JOBS --> QUEUE
    JOBS --> OBJ
    JOBS --> EOS
    JOBS --> VEC
    JOBS --> LIVE
    APP --> IDP
    CORE --> MKT
```

### 2.2 Narrative

Four client classes reach the application plane: the primary browser workspace (Next.js SPA, same framework family as EC), the field PWA (EC's verified offline shell extended for field operations, department O), scripting clients (department R and T automation), and third-party GIS clients consuming OGC API endpoints (departments Q and S interop obligations).

The application plane is deliberately small: one web app, one core API, one geoprocessing API, one worker pool, one plugin runtime. Everything else is data plane infrastructure. Trust boundaries sit between clients and the application plane (all external calls from browsers are proxied, never direct with user credentials) and between the plugin runtime and everything else (sandboxed, capability-token gated).

External sources are always mediated: ingestion workers and the tile proxy touch GIBS, Copernicus, USGS, OSM, Overpass, and live feeds, using the integration key vault inherited from EC (IntegrationKey plus crypto-vault, hardened toward KMS-style management). EC's keyless-first lesson stands: the product must degrade honestly, not fail, when an external source is down or rate-limited. Identity federation (OIDC, SAML) applies to enterprise and government tiers only; consumer-grade sign-up stays in EC.

## 3. Shared geospatial core

### 3.1 What is shared, what is new, what stays product-specific

| Layer | Earth Commons contributes (verified in audit) | New in GEO-OS | Stays product-specific |
|---|---|---|---|
| Map canvas | MapLibre + geoman workspace, layer panel, add-layer, print studio (atlas-* components) | Dockable multi-frame layout, inspectors, crosshair sync between frames, projected views | EC atlas views and consumer styling |
| Imagery and time | GIBS time machine, tile URL builders, server-side pixel probe (sharp decode, honest NDVI from bands 7-2-1) | STAC search, band math, COG range requests, multi-mission catalogs | EC Earth Watch consumer feed presentation |
| Caching and failure | SourceCache L2 caching, honest failure surfacing | Four-tier cache (browser, server, CDN, pregenerated tiles), staleness labels, budgets | Nothing; fully shared |
| Ingestion and pulse | 11-feed cron pulse, SystemPulse ledger, news cron | Generalized ingestion service, per-source adapters, backfill and replay | EC news and feed editorial choices |
| Alerts | Alert rules, evaluation, triggers, digest (one known 30 s evaluation-window timeout class) | Spatial predicates, webhook actions, escalation policies, worker-based evaluation | EC digest copy and UX |
| Sharing | Share snapshots (zod-validated payload, public token pages), gallery | Publication snapshots with approval gates, styled report export | EC public gallery |
| Collaboration | Projects, members, invites, annotations, comments, activity (mini service on :3004) | Tenant isolation, ABAC, presence, full audit trail | EC community network and chat |
| Identity | NextAuth v4, admin user management, audit basics | SSO (OIDC/SAML), enterprise session policy, tenant provisioning (proposal) | EC consumer sign-up UX |
| Offline | PWA shell (manifest, sw policy, banner; verify-pwa 14/14 on sandbox and prod) | Field sync engine, conflict resolution, offline tile packs | EC knowledge content caching |
| Persistence bootstrap | db-bootstrap DDL guards, db-push with documented .env fallback | Real migration pipeline, self-hosted installer | EC runtime-DDL habits (not inherited; see 6.1) |

Reading the table honestly: the right column is what makes GEO-OS a distinct product, the middle column is genuine new engineering (CRS rigor, STAC, plugins, tenancy), and the left column is why the roadmap is credible rather than a rewrite.

### 3.2 Coordinate and CRS service

A single CRS service is the source of truth for both products (proposal). It maintains: the EPSG registry plus custom WKT definitions; transformation with explicit axis order; browser-side transforms via proj4js for common cases and server-side PROJ for grid-based and exotic transformations (NTV2-class grid files are too large for browsers); survey-grade geodesic measurement via GeographicLib (departments B and C require this; simple haversine is not acceptable for survey modules). Every stored geometry carries an SRID. Departments get per-project CRS defaults pinned in settings; the service refuses mixed-SRID operations rather than guessing.

### 3.3 Spatial engines

- Vector engine: GEOS-class operations (buffer, intersection, union, overlay, validity repair). Server-side execution in PostGIS for persisted data; browser-side turf-class libraries for light preview only. The two contexts must agree on tolerance policy, documented per operation.
- Raster engine: GDAL-based windowed operations, band math, classification, terrain derivatives (slope, aspect, hillshade from DEMs), zonal statistics.
- Network engine: routing and topology on PostGIS with pgRouting (proposal; serves departments Y and Z, not a general routing product).
- Geodesic engine: GeographicLib for area, distance, and geodetic line math.
- Point cloud engine: PDAL for LAS/LAZ pipelines (departments F and G).

Rule: engines expose versioned APIs to modules. Departments never implement their own geometry math; that is how EC's ~35k lines stayed coherent, and GEO-OS scales the same discipline to 26 departments.

### 3.4 Rendering infrastructure

Shared layer conventions on MapLibre (style schema, symbolization rules, layer ordering); the geoman editing wrapper moves from EC into the core; CesiumJS provides the globe with 3D Tiles streaming; deck.gl-class overlay layers serve point and line volumes beyond MapLibre's native budgets (proposal); custom WebGL layers register through one shared layer factory so EC and GEO-OS render identically. Print and export extends EC's atlas-print-studio into server-composited outputs for print-grade cartography (department D).

### 3.5 Connectors

Inherited from EC: tile proxy, GIBS URL builders, pixel probe (generalized from GIBS to any COG asset), Overpass/OSM compose, feed/pulse adapters, OAuth integration key vault. New: STAC client, OGC API client, WMS/WFS/WMTS readers, GeoPackage/GeoParquet readers. Connectors are written against a Connector SDK so departments add sources without core changes; every connector declares capability flags (keyless, rate limits, staleness behavior) surfaced verbatim in the UI.

## 4. Application architecture (frontend)

### 4.1 Stack

Next.js (App Router) + React + TypeScript, sharing design tokens and component primitives with EC where they are product-neutral (forms, tables, panels), never EC's consumer surfaces. MapLibre GL JS for 2D; CesiumJS for globe and 3D Tiles, loaded as a separate lazy chunk (the globe is opt-in per workspace, never part of the initial bundle). WebGL for custom layers. A Web Worker pool for geometry, decoding, and transforms. Virtualized panels (TanStack Virtual class) for attribute tables, feature lists, search results, and logs.

EC lesson applied ahead of time: the audit records that homepage TBT work stalled because the map library and tile churn dominate cost. GEO-OS therefore loads map initialization per workspace route with dynamic imports and keeps every non-map landing surface light.

### 4.2 Module registry pattern

Each department ships a module manifest declaring: id, version, engine compatibility range, permissions required, and its contributions. The kernel loads manifests, verifies capabilities, mounts contributions, and provides the event bus and command palette. Modules are lazy-loaded ES modules; a module that fails to load degrades to a disabled entry with an honest error line, never a broken shell (P6).

| Contribution type | Example (department) |
|---|---|
| panel | attribute inspector (A), band calculator (E) |
| mapLayer | hex hotspot overlay, terrain shader layer |
| tool | measure, geoman draw extension, COG probe |
| command | palette actions, batch exports |
| dataSource | connector registrations |
| job | backfill, mosaic, export templates |
| settings | per-department CRS and symbology defaults |
| reportTemplate | publication snapshot layouts (T, S) |

### 4.3 Workspace shell

A dockable layout (dockview-class library, proposal) hosts map frames (2D and globe), inspectors, a shared timeline (department E time machine generalized), attribute tables, and a console. Multi-frame synchronized cursors serve cartography (D) and GIS (A). Layouts are saved per user and per department template. State management uses a small store (zustand class) plus a command bus; no module mutates another module's state directly.

## 5. Backend architecture

### 5.1 Two runtimes, one contract

Node/TypeScript core API: CRUD, tenancy, identity, registry, sharing, webhooks, OGC API Features, tile proxying, alert evaluation dispatch. Python/FastAPI geoprocessing API: raster windows, band math, terrain, classification, PDAL point cloud work, GDAL orchestration. Rationale, stated honestly: the professional geospatial Python stack (GDAL, rasterio, GeoPandas, PDAL, pyproj) is the de facto standard with no realistic Node equivalent, while the transactional product stack is already TypeScript across both products. The contract between runtimes is OpenAPI-documented JSON; shared schemas are generated from one source (zod and pydantic from a common spec, proposal); inter-runtime work goes through the queue when latency allows, synchronous HTTP only for short interactive calls.

### 5.2 Service inventory (initial proposal)

- web app: Next.js, SSR plus BFF.
- core API: TypeScript, owns OLTP data and platform logic.
- geoprocessing API: FastAPI, owns raster, point cloud, and heavy vector processing.
- worker pool: ingestion workers (Node), processing workers (Python and GDAL CLI), export workers.
- team service: extracted from EC's collaboration service (:3004) with WebSocket presence, tenant isolation, and audit trail.

### 5.3 Criteria for a separate service

A separate deployable is justified only when at least one of these holds:

1. Runtime necessity: it needs a language or native library the core lacks. FastAPI geoprocessing passes (GDAL, rasterio, PDAL). A "notifications microservice" does not.
2. Independent scaling: its load profile differs from the core by an order of magnitude. Tile proxying and geoprocessing pass.
3. Lifetime: work outlives a request. Jobs pass, expressed as queue plus workers.
4. Isolation: it executes untrusted code or holds separated credentials. The plugin runner passes.
5. Ownership boundary: distinct on-call ownership at enterprise scale. Nothing currently passes on this criterion alone.

Everything else stays in the modular monolith. EC's chat mini service is not inherited; community chat remains an EC surface, and GEO-OS gains messaging later only as a team-service feature if a department requires it.

### 5.4 Jobs and background workers

Queue: Redis-backed (BullMQ class for Node; Python workers consume a separate queue namespace on the same Redis, proposal). Job classes: ingest, process, export, alert-evaluate, digest, sync. Precedent and lesson: EC's cron pulse runs 11/11 feeds reliably, but its alert evaluation shows a known 30-second evaluation-window timeout class because it runs inside request handlers. GEO-OS moves all evaluation and long work into workers from day one, which removes that failure class structurally rather than patching it.

## 6. Database architecture

### 6.1 Primary store

PostgreSQL + PostGIS is the authoritative store: vector data, tenancy, registry state, job metadata, audit trail. EC runs PostGIS 3.3.7 in production on Vercel (health endpoint verified); GEO-OS targets a current Postgres plus PostGIS pair. All geometry columns are SRID-tagged with GiST indexes; event and activity tables partition by time. ORM honesty: EC uses Prisma across 44 verified models, and Prisma has no native PostGIS column types. GEO-OS therefore uses Prisma for plain OLTP models and a typed SQL layer (pg-based) for spatial reads and writes; Drizzle is evaluated at build time as a possible single-layer alternative (proposal). Either way, spatial SQL is written explicitly, not hidden behind an ORM.

### 6.2 Object storage and lake

S3-compatible object storage (cloud provider buckets, or MinIO for self-hosted) holds COGs, GeoPackages, LAZ files, exports, and signed plugin packages. The GeoParquet analytics lake (department-scale scans, zonal summaries, training inputs for department P) is queried by DuckDB with its spatial extension (section 7). The tile cache holds pregenerated PMTiles and MBTiles plus a CDN front; invalidation keys on dataset version, never on time guesses.

### 6.3 Queue and cache

Redis or Valkey serves the job queue, rate-limit counters, ephemeral state, and the server-side L2 cache that generalizes EC's SourceCache discipline, including its honest failure lines and staleness labels.

### 6.4 When SQLite is acceptable

SQLite is acceptable for single-user, self-hosted, desktop-class installs when all of these hold: exactly one writer, no tenant isolation required, datasets fit local disk, and background work is limited to a single local worker. EC proves the pattern: its sandbox runs SQLite through the same schema family with db-bootstrap DDL guards. Honest limits must be stated at startup by the installer: no concurrent writers, no PostGIS functions (SpatiaLite or a WASM geometry build substitutes partially), weaker spatial SQL. A capability matrix is printed at boot so the user knows what is degraded before they work, not after (P6, and the EC lesson of surfacing failures verbatim).

## 7. Processing architecture

### 7.1 Catalog

STAC is the index for all scene-like and raster assets (proposal: pgstac, a Postgres-backed STAC API implementation, running on the Postgres instance already in the stack). Every ingested scene becomes a STAC item with COG asset URLs; every derived product registers as a new item with lineage. Departments E, F, J, K, P, and V consume the catalog rather than raw URLs, which is what makes their features composable instead of duplicated.

### 7.2 COG range-request strategy

No full-raster downloads to answer window questions. The flow: read the COG header, use internal overviews, issue HTTP range requests for exactly the blocks needed. EC's server-side pixel probe (/api/archive/pixel, sharp decode, honest NDVI from bands 7-2-1) generalizes from GIBS to any COG asset as the smallest expression of this strategy. Interactive band math previews compute per-request windows; exports are queued jobs that may materialize new COGs back into object storage. Ingest enforces overview presence so range requests stay cheap.

### 7.3 Vector pipelines

Ingest (upload, URL, OGC API - Features, WFS, STAC) -> validate (OGR-based schema inference and geometry checks) -> normalize (SRID assignment, validity repair) -> publish (PostGIS table, registry entry, optional vector tile generation, STAC or catalog entry). Each stage reports verbatim failures with the offending feature identifiers, following EC's honest-failure rule.

### 7.4 Distributed processing ladder

A decision ladder, applied per job, not per product:

- Step 1: DuckDB with the spatial extension over GeoParquet for single-node analytics. Embeddable, fast, zero cluster operations. This is the default for department-scale scans.
- Step 2: GDAL CLI workers in containers for raster batches (warp, translate, rasterize, calc-class operations), orchestrated by the queue. Most raster work ends here.
- Step 3: Apache Sedona on Spark only when data or parallelism genuinely exceeds single node (national-scale vector joins, massive raster mosaics). Not the default; its operational cost is real and principle P3 applies to it like any other service.

```mermaid
flowchart LR
    SRC["Source - upload, URL, STAC, OGC API"] --> VAL["Validate - OGR, schema, geometry"]
    VAL --> NORM["Normalize - SRID, validity, overviews"]
    NORM --> PUB["Publish - PostGIS, STAC item, tiles"]
    PUB --> ANA["Analyze - DuckDB, PostGIS, Python"]
    ANA --> EXP["Export - COG, GeoPackage, GeoParquet, PDF"]
    SRC --> COG["COG window reads - HTTP range requests"]
    COG --> ANA
```

## 8. Plugin and module architecture

All of section 8 is proposal; it exists because department U (Platform and Extensibility, 50 features) requires a concrete design to evaluate.

Manifest: JSON document with plugin id, semantic version, engine compatibility range, declared permissions (storage scopes, network host allowlist, map write, data read scopes, job submission, UI slots), entry points, and resource limits. Packages are signed at review time (ed25519-class signing) and verified at install.

Permissions: enumerated capabilities granted per install by an administrator; least privilege by default; network access only to the declared allowlist; permission changes between versions require re-approval with a visible diff.

Sandboxing, staged by trust: first stage runs plugins in browser Web Worker and iframe isolation talking to core APIs through capability tokens; compute-heavy plugins compile to WASM (deterministic, resource-limited); server-side plugin jobs run in a separate container holding no tenant credentials, hardened with seccomp-class controls where the platform allows. Native-code plugins are out of marketplace scope entirely.

SDK surface: a typed, versioned API grouped as registry (register panels, layers, tools, commands), map (add layers, query, camera), data (read datasets via scopes, submit jobs), ui (slots, dialogs, settings pages), events (subscription bus). TypeScript definitions plus a template repository; the SDK is semver-guaranteed so departments and third parties can upgrade independently.

Marketplace review: automated static scan, dependency license audit, permission diff review, manual review for any network or storage permission, staged rollout with a kill switch per plugin, and published review results on the listing for transparency. Department S (Enterprise) consumes these review artifacts as governance evidence.

## 9. Deployment architecture

### 9.1 Topologies

- Cloud SaaS: edge/CDN for static assets and tiles; the Next.js app stays on the EC-proven Vercel-style platform; core API, geoprocessing API, and workers run in containers (serverless is rejected for GDAL workloads: long durations, large binaries, filesystem assumptions).
- Self-hosted Docker Compose: services are app, core-api, geo-api, workers, postgres-postgis, redis-or-valkey, minio, optional tile CDN. EC's db-bootstrap and db-push heritage informs the installer, but GEO-OS ships real migrations from day one; the runtime-DDL guard pattern is explicitly not inherited.
- Kubernetes: Helm chart (proposal) with horizontal scaling driven by queue depth and CPU, external object storage, rolling updates. Enterprise and government tiers, or heavy SaaS regions, only.
- Air-gapped: an offline bundle containing container images, basemap and terrain packs, EPSG/PROJ data, fonts, and curated plugin packs; zero external calls; license file validation; updates via signed media with a bundle verifier script (modeled on EC's verify-pwa discipline).

### 9.2 Sizing tiers (indicative proposals, to be validated during build; no benchmark numbers are claimed)

| Tier | Profile | Topology | Data plane notes |
|---|---|---|---|
| Individual | single user, browser-first | SaaS or compose-lite | SQLite or small PostGIS; local tile packs |
| Team | 5 to 50 users | Docker Compose or small k8s | PostGIS, MinIO, one worker pool |
| Enterprise | 50 to 2,000 users, SSO, SLA | Kubernetes | PostGIS HA, object storage, queue, CDN |
| Government | on-premises or air-gapped, audit obligations | Kubernetes or air-gapped bundle | plus audit store and offline bundles |
| Very large datasets | TB-scale rasters, national layers | Kubernetes plus object lake | plus GeoParquet lake; Sedona-class step 3 only with an ops commitment |

Tier boundaries are hypotheses for the build plan to confirm with load testing; they are intentionally qualitative here to avoid inventing numbers.

## 10. Performance engineering

### 10.1 What runs where

| Work | Where it runs | Why |
|---|---|---|
| Pan, zoom, render | GPU in browser (MapLibre, Cesium) | compositor-bound, never main-thread |
| Geometry edit preview | browser, turf-class ops | must be interactive |
| Heavy vector overlay | Web Worker or server job | keeps main thread free (P4) |
| CRS transforms, common | browser (proj4js) | instant, offline-capable |
| CRS transforms, grid-based | server (PROJ) | grid files too large for browsers |
| COG window reads | server, HTTP range requests | never download full rasters |
| Band math preview | server window plus client shader (proposal) | hybrid latency/quality |
| Attribute tables, result lists | virtualized lists | DOM budget stays constant |
| Large point and line volumes | GPU overlay layers (deck.gl class) | beyond MapLibre native budgets |
| Exports, prints, mosaics | queued workers | outlives any request |
| Tile delivery | CDN edge | latency and offload |

### 10.2 Techniques

- Virtualization everywhere: TanStack Virtual-class rendering for feature tables, search results, logs, and the layer panel when a project carries hundreds of layers.
- Workers: a pool sized to hardware concurrency minus headroom; data crosses the boundary as transferable typed arrays, not JSON megablobs; workers are also the decode path for GeoParquet and PMTiles in the browser (proposal).
- GPU acceleration points: MapLibre's WebGL rendering; the Cesium globe; deck.gl-class overlays; client-side raster shaders for band math previews; print compositing deliberately falls back to server rendering because WebGL-to-print pipelines are fragile.
- Progressive rendering: overview-first (COG overviews, low-zoom vector tiles before detail), skeleton panels while modules load, streamed attribute pages, staged globe (vector base first, imagery second).
- Tile strategies: vector tiles for basemaps and dense vectors; raster COG tiles for imagery; PMTiles single-file packs for offline field use; per-frame tile budget with LRU eviction.
- Caching: L1 service worker with EC's verified policy (API never cached, hashed assets cache-first, navigations network-first with cached-shell fallback); L2 server cache from SourceCache discipline with staleness labels, which also realizes EC's PWA v2 backlog item inside GEO-OS; L3 CDN; L4 pregenerated tiles.
- Memory management: GPU resources disposed on frame close, tile LRU caps, worker pool caps, a large-GeoJSON-to-tiles conversion threshold, and a per-workspace memory budget visible in an inspector. Professional users trust tools that tell them their memory state; this is also honest-failure discipline applied to resources.

## 11. Technology evaluation

| Decision area | Chosen (proposal unless noted) | Alternatives considered | Honest reasons |
|---|---|---|---|
| 2D map engine | MapLibre GL JS (EC-verified) | OpenLayers; Leaflet | EC's atlas already runs MapLibre, so shared core reuse is maximal; WebGL vector tiles scale beyond Leaflet's DOM model; OpenLayers is more complete for WMS and measure but heavier and would fork EC's learned patterns. Weakness stated: MapLibre lacks geoman-grade editing natively; EC's geoman wrapper moves into the core. |
| Globe and 3D | CesiumJS | three.js custom globe; deck.gl globe | 3D Tiles (an OGC standard), terrain, and time-dynamic imagery are Cesium's core competence; a custom three.js globe is months of unreimbursed engineering; deck.gl globe is an overlay engine, not a full client. Cost: bundle weight, mitigated by a lazy separate chunk and 2D-first default. |
| OLTP spatial database | PostgreSQL + PostGIS | SpatiaLite; DuckDB spatial | PostGIS is the production standard with full spatial SQL coverage; EC already runs it in prod (3.3.7 verified); SpatiaLite has single-writer limits; DuckDB is analytics, not OLTP. |
| Analytics queries | DuckDB spatial over GeoParquet | PostGIS-only scans; Spark-first | No cluster to operate for department-scale scans; Spark-first violates P3 at current scale. |
| Cluster processing | Apache Sedona, conditional | always-Spark; always-GDAL | Sedona only when data genuinely exceeds single node; GDAL workers cover most raster batches at far lower operational cost. |
| Geoprocessing runtime | Python / FastAPI | Node-only; JVM GeoTools; R services | The GDAL, rasterio, PDAL, numpy ecosystem is the professional norm with no Node equivalent; GeoTools adds a third runtime for little gain; R stays out of the service tier and enters later as job-based stats modules if needed. |
| Job queue | Redis plus BullMQ-class | Temporal; plain cron | EC's cron precedent works for pulse but produced the 30 s alert timeout class inside request handlers; BullMQ adds retries, backoff, and delays; Temporal is powerful but heavy for Phase 1, revisited if multi-step durable workflows emerge. |
| ORM and SQL layer | Prisma for OLTP plus typed SQL for spatial | raw pg everywhere; Drizzle | EC team knowledge is Prisma (44 verified models); honest friction: no native PostGIS columns in Prisma; Drizzle evaluated at build as a single-layer option. |
| STAC catalog | pgstac | bespoke tables; static STAC files | pgstac implements the STAC API on the Postgres already in the stack; bespoke catalogs re-implement a standard, violating P5; static files cannot handle item-scale writes. |
| Frontend framework | Next.js + React | SvelteKit; Vue | One codebase family with EC maximizes shared core reuse; switching frameworks carries cost with zero product gain. |
| Tile packaging | PMTiles for offline and object storage; MBTiles for compatibility | plain ZXY directory trees | PMTiles serves tiles from object storage and single-file offline packs without a tile server; MBTiles keeps tool compatibility. |
| Coordinate math | PROJ server-side, proj4js browser-side, GeographicLib for geodesics | proj4js-only | proj4js covers common cases; departments B and C need survey-grade geodesics; PROJ grid files do not fit in browsers. |

## 12. Standards and interoperability

| Standard | Role in GEO-OS |
|---|---|
| OGC API - Features | Primary vector API surface for external clients; QGIS and ArcGIS consume it directly |
| OGC API - Tiles | Tile serving contract for modern clients |
| OGC API - Coverages | Raster window access contract (proposal; COG range requests under the hood) |
| OGC API - Processes | Expose geoprocessing as callable processes (later phase, proposal) |
| WMS / WFS / WMTS | Legacy interoperability endpoints, read-mostly, server-side |
| STAC | Catalog format in and out; all scenes and derived assets registered |
| GeoTIFF / COG | Raster interchange and internal analysis format |
| GeoPackage | Default vector and raster exchange and export format |
| GeoParquet | Analytics lake and bulk interchange format |
| LAS / LAZ | Point cloud exchange, processed via PDAL |
| PROJ / EPSG | CRS definitions, transformations, registry |
| GDAL / OGR | Processing backbone CLI and library |
| Mapbox Vector Tiles | Rendering interchange (de facto standard, consumed via MapLibre) |
| 3D Tiles | Globe and streamed 3D, consumed via CesiumJS |

Version pinning happens at build time in a dedicated interoperability matrix; this document fixes intent, not versions. Every import path has a matching export path (P7), and every standard endpoint is tested against at least one third-party client (QGIS) before a department depending on it ships.

## 13. Security architecture (pointer)

GEO-OS inherits EC's verified baseline - NextAuth-class authentication with admin user management, an encrypted integration key vault, zod-validated payloads on shared surfaces, and honest error surfacing - and adds professional obligations: tenant isolation, RBAC and ABAC, enterprise SSO (OIDC/SAML), complete audit trails, plugin sandboxing and signed packages, KMS-style secrets management, and per-tier deployment hardening including the air-gapped bundle chain of custody. The full model - identity, tenancy, threat model, plugin trust, deployment hardening, incident response - is specified in the dedicated security deliverable, which governs this architecture wherever the two overlap; nothing in this document should be read as a security decision, and any conflict resolves in favor of the security deliverable.

## 14. Risks and mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Dual-product core drift: EC and GEO-OS fork shared engines | High | High | Versioned internal packages, contract tests on engine APIs, one changelog, and the extraction plan already mapped in audit section 4 |
| Scope: 1,290 features across 26 departments | High | High | P0-first sequencing (304 P0 rows in the inventory), module registry lets departments ship independently and fail safely |
| CesiumJS bundle weight hurts load performance | Medium | Medium | Lazy globe chunk, 2D-first default, per-workspace code splitting (the EC TBT lesson applied early) |
| Prisma and PostGIS friction slows spatial work | Medium | Medium | Typed SQL layer for all spatial reads and writes; Drizzle evaluation at build; no spatial logic hidden in ORM |
| Plugin sandbox escape | Low | Very high | Capability tokens, WASM for compute, no native plugins in marketplace, signed packages, kill switch, review process |
| STAC ecosystem variance across catalogs and extensions | Medium | Medium | Strict core profile at ingest, tolerant adapter layer per source, honest failure lines on unsupported extensions |
| COG range-request latency on slow or distant storage | Medium | Medium | Overview enforcement at ingest, pregenerated tiles for hot layers, regional cache nodes |
| Self-hosted SQLite divergence bugs | Medium | Medium | Startup capability matrix, CI matrix covering SQLite and PostGIS, EC guard-layer lesson formalized into tests |
| Air-gapped bundle incompleteness (missing CRS data, fonts, basemaps) | Medium | Medium | Offline bundle checklist plus a verifier script, modeled on EC's verify-pwa discipline |
| Very-large-dataset overpromises | Medium | High | Tier sizing stays labeled as proposals until load tested; Sedona-class step 3 requires an explicit ops commitment |
| Team capacity across two products | High | High | Shared core reduces duplication, strict approval gate, no cloning of EC consumer surfaces (audit section 5) |
| Upstream license or direction changes (CesiumJS, MapLibre) | Low | Medium | Both are permissively licensed today (Apache-2.0 and BSD-3-Clause respectively); license audit runs in marketplace review and at every upgrade |

## Closing

This architecture keeps the promise the audit makes credible: EC's verified engines (map workspace, pixel probe, pulse, alerts, caching, sharing, collaboration, offline shell) become the shared geospatial core, while CRS rigor, STAC, COG processing, plugins, tenancy, and tiered deployment are named as new engineering rather than renaming. Next deliverables in the package: the security specification (which governs section 13), API and module-SDK contracts, and the build plan sequencing departments P0-first. All of it remains behind the Phase 0 approval gate.
