# Department Q: Geospatial Data Infrastructure

60 features (target 60).

### Q-001 - Spatial Database Health Dashboard

- Description: Reads PostgreSQL and PostGIS statistics into an operations dashboard covering table sizes, dead tuples, index bloat, connection counts, slow queries, and per-table spatial index usage. Highlights geometry tables with missing or stale GiST indexes and growing bloat trends. Presents drill-down SQL views rather than locking administrators into a proprietary console.
- User problem: Spatial databases degrade silently, and bloated geometry tables or missing indexes show up only as mysteriously slow maps.
- Target user: Database administrators, geospatial data engineers, platform operators
- Dependencies: PostGIS; PostgreSQL statistics views
- Required components: stats collector; health dashboard UI; diagnostic SQL library; alert hooks
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in operations tier subscriptions; database teams pay to avoid outages during peak map traffic.
- Testing and validation: Seed a database with known bloat and one missing spatial index; the dashboard must flag both and reported sizes must match direct psql queries.

### Q-002 - Spatial Index Advisor

- Description: Analyzes query plans and table statistics to recommend GiST, SP-GiST, or BRIN indexes and CLUSTER orderings for spatial tables covering both geometry and geography columns. Expected benefit is estimated from sampled query traces, and recommendations are applied as reviewed SQL scripts. Follows the pattern of established database index advisors extended to spatial access methods.
- User problem: Choosing the right spatial index type per table and workload is expert knowledge most teams lack.
- Target user: Database administrators, performance engineers
- Dependencies: PostGIS
- Required components: query plan analyzer; recommendation engine; script generator; benefit estimator
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Operations tier feature that visibly improves map and query performance.
- Testing and validation: Apply recommendations on a benchmark workload and measure latency improvement; no recommendation may degrade the benchmark.

### Q-003 - Service Connection and Role Administration

- Description: Manages service accounts for data services, pooled connection settings, and least-privilege roles for readers, writers, and editors against spatial databases. Shows which services hold connections and allows safe credential rotation. Maps platform groups to database roles so permissions stay consistent across the stack.
- User problem: Hand-managed database roles drift out of sync with platform permissions and break services after staff changes.
- Target user: Database administrators, platform administrators
- Dependencies: PostGIS; connection pooler
- Required components: role mapping service; pool configuration UI; credential rotation
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Standard operations capability bundled with managed database tiers.
- Testing and validation: Create a role mapping, connect a service, rotate credentials, and verify the service reconnects without manual database edits.

### Q-004 - Data Catalogue and Discovery

- Description: A unified searchable inventory of all registered datasets including vector layers, rasters, tile services, and STAC collections, with owner, extent preview, update time, and lineage links per entry. Search works by name, theme, schema, and geographic extent, in the tradition of pycsw, GeoNetwork, and CKAN. Serves both human discovery pages and API-level lookup for other platform features.
- User problem: Organizations hold thousands of datasets and nobody can find the right one, so work is duplicated and stale data is reused.
- Target user: All platform users, data stewards, GIS managers
- Dependencies: PostGIS; STAC
- Required components: catalogue index; extent-aware search API; discovery web UI; entry lifecycle manager
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Core platform capability included in all tiers; drives adoption of everything else.
- Testing and validation: Register 500 mixed datasets, search by name, theme, and drawn extent; result correctness and sub-second response required.

### Q-005 - Dataset Detail Pages

- Description: Each catalogue entry renders a detail page with a live map preview, schema listing, row counts, quality scores, version history, access rules, and available OGC endpoints. Preview tiles are generated from the actual service so what users see is what clients get. Downstream consumers copy connection details directly from the page.
- User problem: Dataset information is scattered across wikis, tickets, and tribal knowledge, forcing repeated questions to data owners.
- Target user: All platform users, data consumers, GIS technicians
- Dependencies: Q-004; GeoServer; TiTiler
- Required components: detail page renderer; preview tile service; endpoint descriptor generator
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Included in catalogue capability; reduces onboarding time for new staff.
- Testing and validation: Open detail pages for 50 datasets of differing types; preview must render, counts must match the source, and endpoint URLs must validate.

### Q-006 - Federated Catalogue Search

- Description: Federates catalogue queries across partner nodes and agencies using OGC API - Records and CSW federation, merging results with relevance ranking and extent filtering. Remote records open in a unified view with their origin clearly marked. Enables one search across organizational boundaries without centralizing the data.
- User problem: Data held by partner agencies is invisible in local search, so collaborations start from incomplete information.
- Target user: GIS managers, national mapping agencies, consortium members
- Dependencies: Q-004; OGC API - Records; CSW
- Required components: federation client; result merger with ranking; origin attribution
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Sold into multi-agency programs and SDI consortia that need cross-organization discovery.
- Testing and validation: Federate across three seeded nodes; merged results must respect extent filters and degrade gracefully when one node is down.

### Q-007 - Dataset Versioning

- Description: Records a version snapshot for every ingested or edited dataset state with who, when, and why, letting users open any dataset as of a past date. Editing layers integrate with versioned editing in the ArcGIS tradition, while file datasets version by content hash. Versions are addressable by APIs so analyses can pin a specific state.
- User problem: When a dataset changes, prior analyses silently break and nobody can reproduce last quarter's map.
- Target user: GIS analysts, data stewards, auditors
- Dependencies: PostGIS; object storage
- Required components: version store; as-of query layer; snapshot metadata; pinning API
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Included in professional tiers; mandatory for customers with regulatory reporting duties.
- Testing and validation: Edit a dataset across five versions, query as-of each date, and verify row-level state matches the recorded snapshots.

### Q-008 - Version Difference Review

- Description: Compares two dataset versions and reports added, modified, and deleted features with attribute-level changes and geometry change areas drawn on a review map. Differences summarize at both feature and aggregate levels including net area and count change. Reviewers approve or reject the transition with comments.
- User problem: Version histories exist but nobody can see what actually changed without exporting and diffing by hand.
- Target user: Data stewards, editors, auditors
- Dependencies: Q-007; PostGIS
- Required components: difference engine; change map renderer; approval flow
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Review capability bundled with versioning; strong draw for cadastral and utility data teams.
- Testing and validation: Construct known changes between versions; the engine must classify every change correctly with no false additions or omissions.

### Q-009 - Branch and Merge Workflows

- Description: Teams work on branches of a dataset and merge after review, with conflicts detected feature by feature when both branches touch the same geometry or attributes, following the reconcile and post model of ArcGIS versioning generalized to arbitrary platform datasets. Merges produce a reviewable change set rather than a blind overwrite. Long-lived branches carry staleness warnings as the base advances.
- User problem: Two teams editing the same dataset concurrently force serialized work or destructive overwrites.
- Target user: Editing teams, GIS managers, data stewards
- Dependencies: Q-007; PostGIS
- Required components: branch manager; conflict detector; merge review UI; staleness tracker
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Adoption driver for large editing programs such as utilities and cadastres.
- Testing and validation: Branch, edit the same features in both branches, merge, and verify conflict detection and reviewable resolution with no silent loss.

### Q-010 - ISO 19115 Metadata Editor

- Description: Form-based editor for ISO 19115 style metadata covering identification, extents, lineage, constraints, and distribution fields. Organization profiles define required elements and value lists per dataset type. Metadata saves with the catalogue entry and publishes alongside OGC services.
- User problem: Metadata is written inconsistently or skipped, making catalogues useless for external discovery and legal compliance.
- Target user: Data stewards, metadata librarians, GIS managers
- Dependencies: Q-004
- Required components: ISO 19115 form engine; profile configuration; template library
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Included with the catalogue; public agencies require it for SDI compliance.
- Testing and validation: Create records against three profiles; required-field enforcement and generated XML must validate against the profile.

### Q-011 - Metadata Validation

- Description: Validates metadata records against ISO 19115 conformance classes and organization profiles before publication, listing failures with the offending element. Publication of datasets or services can be blocked until required metadata passes. Supports batch validation of the whole catalogue with a compliance report.
- User problem: Invalid metadata slips into catalogues and fails only during external audits or portal ingestion.
- Target user: Metadata librarians, SDI coordinators
- Dependencies: Q-010
- Required components: validation rule engine; compliance reporter; publication gate
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Compliance feature bundled with metadata tooling.
- Testing and validation: Validate seeded good and defective records; all defects must be caught with correct element references and zero false positives.

### Q-012 - Automatic Metadata Drafting

- Description: Extracts projection, bounds, schema, feature counts, and basic statistics from uploaded files using GDAL and drafts a metadata record for human completion. Drafted records prefill the ISO editor so stewards confirm rather than type. Flags fields that cannot be inferred, such as lineage and use constraints, as required follow-ups.
- User problem: Filling metadata from scratch is tedious, so it gets postponed until nobody remembers the dataset details.
- Target user: Data stewards, ingestion operators
- Dependencies: GDAL; Q-010
- Required components: file introspection service; draft record generator; follow-up flagging
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Included with ingestion; measurably raises catalogue completeness rates.
- Testing and validation: Ingest 30 file types and compare drafted values against ground truth; inferred fields must be marked as inferred.

### Q-013 - Remote Metadata Harvesting

- Description: Crawls remote catalogues and partner shares on schedule, importing or updating metadata records and tracking what changed between harvests. Handles OGC CSW and OGC API - Records endpoints. Harvest runs are logged with counts so gaps in partner feeds are visible.
- User problem: Partner and national portal metadata goes stale locally because manual re-imports are forgotten.
- Target user: SDI coordinators, catalogue administrators
- Dependencies: Q-004; CSW; OGC API - Records
- Required components: harvest scheduler; endpoint adapters; change tracker; run logger
- Provenance: existing-industry
- Complexity: medium
- Priority: P3
- Commercial potential: Required by national SDI participants; bundled with federation capability.
- Testing and validation: Harvest a changing seeded endpoint twice; updates must be detected and counts must match the endpoint state.

### Q-014 - Data Lineage Graph

- Description: Records upstream and downstream relationships across datasets, ETL jobs, models, and derived products, and renders lineage as a navigable graph following the OpenLineage and Marquez pattern. Every pipeline run attaches its inputs and outputs automatically. Lineage answers who produced this layer and what it was built from.
- User problem: Derived products lose their provenance the moment the analyst who built them moves on.
- Target user: Data engineers, analysts, auditors
- Dependencies: Q-033; Q-035
- Required components: lineage event collector; graph store; lineage viewer
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in professional tiers; auditors and new staff both depend on it.
- Testing and validation: Run a three-step pipeline and verify the graph shows correct two-hop upstream and downstream closure.

### Q-015 - Column-Level Lineage

- Description: Traces lineage to the column level including geometry columns and derived fields such as calculated areas or normalized names, extending enterprise column lineage practice to spatial attributes. Shows which transformation produced each derived column with its formula or parameters. Supports audit questions about where a specific attribute value came from.
- User problem: Attribute-level provenance is unknown, so wrong values in a derived column are nearly impossible to trace.
- Target user: Data engineers, auditors, quality analysts
- Dependencies: Q-014
- Required components: column lineage extractor; formula registry; trace viewer
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Advanced governance feature for regulated data programs.
- Testing and validation: Build pipelines with known column derivations; extracted lineage must match the declared derivations exactly.

### Q-016 - Lineage Impact Analysis

- Description: Before changing or retiring a dataset, lists every affected downstream product, service, report, and model derived from it, using the lineage graph. Impact views distinguish direct consumers from transitive ones. Supports change planning meetings with concrete dependency lists instead of guesses.
- User problem: Retiring or altering a source dataset breaks unknown downstream products and teams find out from users complaining.
- Target user: Data owners, GIS managers, change planners
- Dependencies: Q-014
- Required components: impact query service; transitive closure engine; impact report exporter
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Included with lineage; justifies itself the first time a schema change is planned safely.
- Testing and validation: Seed a dependency tree with known depth; impact queries from each node must return the exact affected set.

### Q-017 - Data Quality Rule Engine

- Description: Declarative quality rules covering geometry validity, nulls in key fields, attribute ranges, domain lists, duplicate detection, and topology such as no overlaps for parcel layers, executed per ingest or on schedule. Rules compile to PostGIS checks and run at scale, following the expectations-framework pattern of Great Expectations with a spatial rule vocabulary. Failures route to review queues with the offending features attached.
- User problem: Quality checks are improvised per project, so the same defects recur silently across datasets.
- Target user: Data stewards, quality analysts, ingestion operators
- Dependencies: PostGIS; GDAL
- Required components: rule definition language; rule executor; violation queue; rule library
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: Data quality add-on priced per dataset volume; utilities and cadastres are core buyers.
- Testing and validation: Seed datasets with known violations of each rule class; every violation must be caught and clean datasets must pass without false flags.

### Q-018 - Data Profiling Reports

- Description: Automatically profiles registered datasets for completeness, uniqueness, attribute histograms, distinct value lists, numeric ranges, and spatial density distribution. Profiles regenerate on version changes and display alongside the dataset detail page. Gives consumers realistic expectations before they build on a dataset.
- User problem: Consumers discover data gaps only after building analysis on a dataset.
- Target user: Data consumers, stewards, analysts
- Dependencies: Q-005; DuckDB spatial
- Required components: profiling engine; profile renderer; version-aware refresh
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Included with catalogue; improves trust and reduces support questions.
- Testing and validation: Profile datasets with known null rates and duplicates; reported statistics must match computed ground truth within tolerance.

### Q-019 - Geometry Validity Profiling

- Description: Scans geometry columns using PostGIS validity functions to count and classify invalid geometries such as self-intersections and unclosed rings, then offers GDAL and PostGIS repair options with a preview of changed geometry. Results feed the quality rule engine and history shows validity trends per dataset. Handles both polygon and line geometry types.
- User problem: Invalid geometries break buffers, overlays, and exports with cryptic errors far from the root cause.
- Target user: Data stewards, GIS technicians, ETL developers
- Dependencies: PostGIS; GDAL
- Required components: validity scanner; cause classifier; repair previewer
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Included in data quality tooling; prevents costly downstream failures.
- Testing and validation: Scan a corpus with seeded invalid geometries; every seeded case must be detected and classified, and repairs must produce valid output.

### Q-020 - Quality Score Dashboard

- Description: Computes per-dataset quality scores from rule results and profiles, weighted by organization-defined criteria, and shows them as badges on catalogue pages with trends across versions. Scores make quality visible to consumers who will never read rule details. Degradation between versions raises alerts to stewards.
- User problem: Quality information exists in rule runs and profiles but decision makers only ask which dataset is better.
- Target user: GIS managers, data consumers, stewardship teams
- Dependencies: Q-017; Q-018
- Required components: scoring model; badge renderer; trend tracker; degradation alerts
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Governance visibility feature bundled with data quality subscriptions.
- Testing and validation: Inject a quality regression between versions; the score must drop, the trend must show it, and the alert must fire.

### Q-021 - OGC API Features Hosting

- Description: Publishes vector datasets as OGC API - Features collections with paging, CQL2 filtering, alternate CRS selection, and JSON-LD links, generated directly from catalogue entries in the pygeoapi and GeoServer tradition. OpenAPI descriptions are produced for every collection. Service health and request metrics surface in the operations dashboard.
- User problem: Exposing data to web and GIS clients requires hand-built service configs per layer that drift from the data.
- Target user: Data publishers, web developers, GIS administrators
- Dependencies: Q-004; pygeoapi; PostGIS
- Required components: collection generator; CQL2 filter engine; OpenAPI generator; metrics hooks
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Core serving capability included in all serving tiers; standards compliance is the purchase condition for agencies.
- Testing and validation: Validate endpoints against the OGC API - Features conformance suite; paging and CQL2 filters must return correct subsets.

### Q-022 - Vector Tile Service

- Description: Serves vector tiles consistent with OGC API - Tiles from PostGIS sources with on-the-fly generation plus pre-generated caches for heavy layers, alongside the patterns proven by Martin, pg_tileserv, and GeoServer. Styling binds through Mapbox GL style documents. Zoom range and extent controls protect the database from oversized requests.
- User problem: Dense vector layers become unusable in web maps without tiles, and tile pipelines are fiddly to operate.
- Target user: Web GIS developers, GIS administrators
- Dependencies: PostGIS; Martin; Q-021
- Required components: tile generator; cache store; style binding; request guards
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Serving tier feature; web map performance is a direct purchase driver.
- Testing and validation: Tile requests across zoom levels must return valid MVT with correct features; request guards must reject oversized extents.

### Q-023 - OGC API Coverages Hosting

- Description: Exposes raster collections as OGC API - Coverages with subsetting by space and time, scaling, and format negotiation backed by COG sources through a TiTiler-style dynamic engine. Coverage metadata derives from STAC records so requests are validated against real bounds. Enables standards-based raster access for modelers and web clients.
- User problem: Rasters are usually only reachable through bespoke download links that modelers cannot call programmatically.
- Target user: Raster data publishers, modelers, web developers
- Dependencies: Q-044; TiTiler; COG
- Required components: coverage endpoint engine; subset validator; format negotiator
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in raster serving tiers; required by scientific and agency consumers.
- Testing and validation: Subset requests against known bounds must return exactly the requested window; out-of-bounds requests must fail with clear errors.

### Q-024 - OGC API Records Endpoint

- Description: Exposes the catalogue itself as an OGC API - Records endpoint so external portals and harvesters can discover and cite platform datasets. Records carry the ISO 19115 mappings, extents, and themes. Supports templated and bbox searches per the Records specification.
- User problem: External portals cannot index the catalogue unless it speaks the standard records protocol.
- Target user: SDI coordinators, catalogue administrators
- Dependencies: Q-004; Q-010; pygeoapi
- Required components: records endpoint; ISO to records mapper; search handlers
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Required for agency catalogue integration deals.
- Testing and validation: Validate against the OGC API - Records conformance requirements; bbox and text searches must return correct record sets.

### Q-025 - Legacy WMS and WFS Bridge

- Description: Also exposes catalogue datasets as OGC WMS and WFS for the large installed base of legacy desktop and web clients, reusing the same styling and permission layer as the modern endpoints. Version negotiation covers WMS 1.1.1 and 1.3.0 plus WFS 2.0. Bridge services are flagged as legacy in monitoring so migration progress is measurable.
- User problem: Legacy municipal and desktop clients only speak WMS and WFS, so new platforms get bypassed unless the old protocols work.
- Target user: GIS administrators, legacy client maintainers
- Dependencies: Q-021; GeoServer; MapServer
- Required components: WMS endpoint; WFS endpoint; shared style resolver; usage tagging
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Adoption necessity when replacing GeoServer or MapServer estates; priced inside serving tiers.
- Testing and validation: Validate GetCapabilities, GetMap, and GetFeature responses with legacy client request patterns; permissions must apply identically to modern endpoints.

### Q-026 - File Ingestion Connectors

- Description: Ingests shapefile, GeoPackage, GeoTIFF and COG, CSV with coordinate columns, KML, and DXF through one guided flow using GDAL/OGR for reading. The flow infers schema and CRS, shows a preview map and attribute sample, and stages the result for confirmation before anything is published. Warnings surface for mixed geometry types or suspicious coordinate ranges before commit.
- User problem: Getting a partner's files into the platform is a manual GDAL ritual that ends with wrong CRS guesses in production.
- Target user: GIS technicians, data stewards, partner organizations
- Dependencies: GDAL; Q-004
- Required components: reader adapters; schema and CRS inferrer; preview renderer; staging store
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Gateway feature included in all tiers; every customer journey starts here.
- Testing and validation: Ingest a corpus covering each format including known-bad CRS files; previews must be faithful and suspicious CRS must warn before commit.

### Q-027 - Database Ingestion Connectors

- Description: Connects PostGIS, Oracle Spatial, SQL Server spatial, and SpatiaLite sources to register tables and views as platform datasets through OGR, with read-only credentials by default. Periodic re-scans pick up schema changes and new rows. Large tables register lazily so registration does not trigger full copies.
- User problem: Spatial data lives in operational databases that the platform cannot see, forcing export-and-import copies.
- Target user: Data engineers, database administrators
- Dependencies: GDAL; PostGIS; Q-004
- Required components: connection manager; table registrar; re-scan scheduler; credential vault
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Enterprise integration feature; eliminates brittle CSV handoffs between systems.
- Testing and validation: Register tables in each supported database, change source rows, verify re-scan reflects changes and permissions stay read-only.

### Q-028 - Stream Ingestion

- Description: Consumes Kafka and MQTT streams carrying geometry payloads into live platform tables with retention windows and backpressure handling, following established geospatial streaming practice. Schema mapping handles GeoJSON and WKT payloads plus flat telemetry with coordinate fields. Live layers feed maps, dashboards, and anomaly detection directly.
- User problem: Vehicle, sensor, and IoT feeds reach the platform as batch CSV dumps hours or days late.
- Target user: IoT platform engineers, fleet managers, monitoring teams
- Dependencies: Kafka; PostGIS
- Required components: stream readers; payload mappers; live table manager; retention policies
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Real-time tier subscription for fleets, utilities, and sensor networks.
- Testing and validation: Replay a recorded stream at high rate; ingestion must keep up with configured backpressure and retained windows must be queryable.

### Q-029 - Object Store Registration

- Description: Registers S3-compatible object stores and scans for Cloud Optimized GeoTIFF and GeoParquet objects, mounting them as queryable datasets without copying data. Scans build STAC-style inventories with footprints and temporal ranges. Access uses scoped credentials so tenants only see their own buckets.
- User problem: Cloud data lakes already hold analysis-ready rasters, but platforms insist on re-uploading everything.
- Target user: Cloud data engineers, remote sensing teams
- Dependencies: COG; GeoParquet; S3-compatible object storage
- Required components: bucket scanner; dataset mounter; scoped credential handling; inventory builder
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Cloud-native tier feature; avoids storage duplication costs that customers currently pay twice.
- Testing and validation: Mount a bucket with mixed COG and GeoParquet content; query results must match direct reads and tenant scoping must hold.

### Q-030 - Dataset Synchronization

- Description: Synchronizes registered datasets between platform instances on schedule with change tracking rather than blind re-copy, designed for field servers with intermittent connectivity and multi-region deployments. Sync scopes can be filtered by extent so field servers only pull their region. Runs resume after interruption and log byte-level progress.
- User problem: Field offices work on stale copies because synchronization is a manual export ritual.
- Target user: Field operations managers, multi-site GIS administrators
- Dependencies: Q-007; Q-026
- Required components: sync planner; change tracker; extent scoping; resumable transport
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Multi-site and field tier feature; disaster-prone regions and utilities are steady buyers.
- Testing and validation: Sync a large dataset over a throttled flaky link; runs must resume, converge to identical state, and report accurate progress.

### Q-031 - Spatial Conflict Resolution

- Description: When synchronization or merge finds both sides changed the same features, applies configurable policies covering last-write, source priority, and geometry-aware merge such as keeping the larger edit area, with true conflicts routed to review queues showing side-by-side maps. Policy results are recorded per feature for audit. This closes the gap left by row-level timestamp rules that ignore spatial semantics.
- User problem: Two-sided edits to the same features resolve silently by timestamp today, discarding real work without anyone noticing.
- Target user: Data stewards, editing teams, multi-site administrators
- Dependencies: Q-009; Q-030
- Required components: conflict policy engine; geometry-aware comparator; review queue; audit records
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Differentiator for multi-team editing programs where silent data loss is a known pain point.
- Testing and validation: Scripted conflict scenarios covering each policy; resolution outcomes must match policy definitions and all unresolved pairs must reach review.

### Q-032 - Change Data Capture

- Description: Captures row-level inserts, updates, and deletes from source databases via write-ahead log replication so registered datasets stay current without full reloads, following established CDC practice. Applies changes to the platform copy with ordering guarantees and lag monitoring. Handles schema evolution by pausing affected streams for review rather than guessing.
- User problem: Nightly full reloads of large tables waste hours and still leave the platform a day behind the source.
- Target user: Data engineers, database administrators
- Dependencies: PostGIS; Q-027
- Required components: log replication reader; change applier; lag monitor; schema evolution guard
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Integration tier feature for operational data freshness.
- Testing and validation: Apply a scripted change workload at source; the platform copy must converge with correct ordering and lag must be reported accurately.

### Q-033 - Visual ETL Builder

- Description: Node-based pipeline editor chaining readers, transformers, and writers in the FME tradition, executing on the platform's GDAL and Apache Sedona engines. Pipelines save as versioned definitions and can run interactively on samples before full runs. Intermediate results are inspectable node by node so debugging is visual.
- User problem: Pipelines exist as opaque scripts owned by one person, so troubleshooting and handover are painful.
- Target user: Data engineers, GIS analysts building integrations
- Dependencies: GDAL; Apache Sedona; Q-034
- Required components: node graph editor; execution engine adapter; sample run mode; definition versioning
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Direct competitor space to FME; sold per author seat plus runtime capacity.
- Testing and validation: Build reference pipelines for common integration patterns; sample runs must match full run results and definitions must round-trip across versions.

### Q-034 - Transformation Library

- Description: A documented library of reusable transformations covering reprojection, clipping, dissolving, simplification with topology awareness, attribute mapping, unit conversion, geometry validation, and coordinate extraction. Each transformer declares its inputs, outputs, and parameter schema so it is composable in the visual builder and callable from APIs. New transformers ship with the platform release notes.
- User problem: Every team rewrites the same clip-and-reproject snippets with subtly different edge case handling.
- Target user: ETL developers, GIS analysts
- Dependencies: GDAL; PostGIS
- Required components: transformer implementations; parameter schema registry; documentation generator
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Breadth of the library is a stated purchase criterion against FME-class tools.
- Testing and validation: Each transformer runs against reference input and output pairs; edge cases like empty inputs and mixed geometry must behave as documented.

### Q-035 - Pipeline Scheduling and Monitoring

- Description: Schedules ETL pipelines with dependency ordering, retries with backoff, concurrency limits, and full run history in the Airflow pattern. Alerting fires on failure or on missed schedules so silent pipeline rot is visible. Dashboards show duration trends and the slowest nodes across runs.
- User problem: Pipelines run unattended and failures are noticed days later when a report looks wrong.
- Target user: Data engineers, operations staff
- Dependencies: Q-033
- Required components: scheduler; retry engine; run history store; alert integrations
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included with the ETL module; reliability is the renewal criterion.
- Testing and validation: Inject failures and missed schedules; retries follow policy, alerts fire once per incident, and history records are complete.

### Q-036 - Error Handling and Replay

- Description: Failed records from pipeline runs go to dead-letter storage with the reason, the raw payload, and the failing step preserved. Operators fix data or rules and replay only the failed records without rerunning whole pipelines. Replay results merge back and the dead-letter queue drains with full accounting.
- User problem: One malformed row currently aborts a whole pipeline run or worse gets skipped with no trace.
- Target user: Data engineers, ingestion operators
- Dependencies: Q-033; Q-035
- Required components: dead-letter store; replay engine; accounting reports
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Included with ETL; direct reducer of pipeline operating cost.
- Testing and validation: Inject poisoned records into a run; they must land in dead-letter with correct causes, and replay after fixing must converge the output.

### Q-037 - Dynamic Raster Tile Serving

- Description: Serves XYZ and WMTS tiles dynamically from Cloud Optimized GeoTIFF sources through a TiTiler-style engine with on-the-fly reprojection, resampling, band selection, and styling expressions. COG internal structure means only requested windows and overviews are read, keeping cold data servable without pre-tiling. Colormap and rendering parameters travel in the request so clients control their own visualization.
- User problem: Making imagery browsable traditionally means pre-generating millions of tile files per layer.
- Target user: Web developers, imagery publishers, dashboard builders
- Dependencies: TiTiler; COG; Q-044
- Required components: dynamic tile engine; reprojection on read; styling expression handler; request metrics
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Core raster serving capability; COG-native serving is the stated reason customers replace MapServer setups.
- Testing and validation: Tile requests across CRS and zoom must match reference renders; cold COG reads must serve within agreed latency.

### Q-038 - Vector Tile Serving from Database

- Description: Serves vector tiles straight from PostGIS tables in the Martin and pg_tileserv pattern, with automatic zoom-level simplification and source-driven field filtering. Pre-generation to MBTiles archives is available for static high-traffic layers. Tile JSON endpoints describe layers so map clients auto-configure.
- User problem: Web teams hand-roll tile servers per project and each one re-solves simplification and performance tuning.
- Target user: Web GIS developers, GIS administrators
- Dependencies: PostGIS; Martin; pg_tileserv
- Required components: database tile server; simplification rules; MBTiles pre-generator; TileJSON endpoints
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Serving tier feature; database-backed tiles avoid a separate tile store for most customers.
- Testing and validation: Tiles at successive zooms must show correct feature reduction; TileJSON must describe all served fields accurately.

### Q-039 - Tile Cache Management

- Description: GeoWebCache-style cache management covering seeding, expiry, storage quota, and automatic invalidation when underlying data versions change. Caches can be scoped by layer, extent, and zoom so re-seeding targets affected areas only. Cache hit ratios and seed jobs are visible in operations views.
- User problem: Tile caches serve stale data after dataset updates unless someone remembers to manually clear them.
- Target user: GIS administrators, platform operators
- Dependencies: GeoWebCache; Q-022; Q-038
- Required components: cache store; seeding scheduler; invalidation hooks on data version change; hit ratio metrics
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Operations necessity for high-traffic public map portals.
- Testing and validation: Update a cached dataset; affected tiles must invalidate automatically and re-seed jobs must cover exactly the changed extent.

### Q-040 - Served Layer Styling Management

- Description: Manages SLD and Mapbox style documents for served layers with version history, preview rendering, and per-style access control, reusing GeoServer and MapServer styling conventions. Styles attach to layers without touching the data. Published style versions pin what live services use until explicitly promoted.
- User problem: Style changes go live instantly with no preview or rollback, breaking public maps on Friday afternoons.
- Target user: Cartographers, GIS administrators
- Dependencies: Q-021; GeoServer
- Required components: style store with versions; preview renderer; promotion flow
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Included with serving; protects organizations from embarrassing style regressions.
- Testing and validation: Promote a style version and roll back; served output must match the pinned version at every step.

### Q-041 - GeoParquet Data Lake Query

- Description: Registers GeoParquet datasets on object storage and queries them with DuckDB spatial or Apache Sedona with predicate and spatial filter pushdown down to row groups and partitions. Partition strategies by date and region prune scans automatically. This gives lakehouse-style analytics over geometry without loading data into a database first.
- User problem: Analysis over billions of geometries in object storage currently means copying subsets into a database per question.
- Target user: Data engineers, geospatial data scientists
- Dependencies: GeoParquet; DuckDB spatial; Apache Sedona
- Required components: lake query engine; partition planner; pushdown optimizer; query metrics
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Big data tier feature; storage and compute savings are directly measurable by customers.
- Testing and validation: Run reference queries over partitioned GeoParquet; results must match a PostGIS ground truth and pushdown must reduce scanned bytes measurably.

### Q-042 - GeoParquet Export

- Description: ETL writers emit GeoParquet 1.x compliant files with correct geometry encoding, CRS metadata, and bbox columns so downstream tools read them without guesswork. Export options cover partitioning, compression, and row group sizing. Compliance is verified by round-trip reading with independent readers.
- User problem: Interchange files claim Parquet but omit geometry metadata, so every consumer re-detects types and CRS wrongly.
- Target user: Data engineers, data publishers
- Dependencies: GDAL; GeoParquet; Q-033
- Required components: GeoParquet writer; compliance checker; partitioning options
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Included with ETL and lake features; interoperability is the selling point.
- Testing and validation: Exported files must validate against the GeoParquet specification checker and round-trip through independent readers with geometry and CRS intact.

### Q-043 - COG Validation and Conversion

- Description: Validates whether GeoTIFF files meet the Cloud Optimized GeoTIFF layout covering internal tiling, overviews, and header ordering, following the rio-cogeo pattern, and converts plain GeoTIFFs to COG with chosen compression and overview levels. Validation reports explain each failure in plain terms. Batch conversion pipelines integrate with ingestion.
- User problem: Files named COG that are not actually COG break streaming tile servers mysteriously.
- Target user: Raster data managers, imagery pipeline operators
- Dependencies: GDAL; COG
- Required components: COG validator; conversion pipeline; batch runner
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Included with raster ingestion and serving; prevents silent serving failures.
- Testing and validation: Validated and converted outputs must pass the community COG validator and serve correctly through the dynamic tile engine.

### Q-044 - STAC Catalog Hosting

- Description: Hosts STAC collections and items with a pgstac-style backend supporting the STAC API, plus static catalog export for free hosting on object storage. Collections define spatial and temporal extents and item templates per product type. Ingestion and serving features register their assets as STAC items automatically at the catalogue level.
- User problem: Imagery archives lack a standard machine-readable index, so every integration builds a bespoke search API.
- Target user: Imagery providers, data engineers, SDI coordinators
- Dependencies: STAC; pgstac; Q-004
- Required components: STAC backend; collection and item store; static catalog exporter
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Standard infrastructure included in data platform tiers; STAC compliance is a common procurement requirement.
- Testing and validation: Validate hosted catalog and API against STAC specification validation tools; collections must enforce consistent item structure.

### Q-045 - STAC Item Generation

- Description: Auto-creates STAC items from ingested rasters with asset links, footprints, temporal metadata, and common extension fields, then queues them for steward review before publication. Inference fills as much as the file honestly supports and marks inferred fields. Handles batch ingestion of thousands of scenes with digest summaries.
- User problem: Hand-authoring STAC items per scene does not survive contact with real ingestion volumes.
- Target user: Imagery pipeline operators, data stewards
- Dependencies: GDAL; Q-044
- Required components: item generator; inference marker; review queue; batch digest
- Provenance: hybrid
- Complexity: low
- Priority: P2
- Commercial potential: Included with imagery ingestion; itemization quality is what reviewers pay attention to.
- Testing and validation: Ingest a mixed scene batch; generated items must carry correct footprints and dates, with inferred fields flagged for review.

### Q-046 - STAC Search API

- Description: Serves STAC API search over the hosted catalog with intersection, datetime, collection, and query extension filters backed by pgstac indexing. Search underpins the platform's own scene selection and suitability features. Rate limits and pagination follow the API specification.
- User problem: Clients need one standard search across all hosted imagery instead of per-collection endpoints.
- Target user: Application developers, imagery analysts
- Dependencies: Q-044; pgstac
- Required components: search endpoint; index optimizer; pagination and rate limiting
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Included with STAC hosting; measured by client integration success.
- Testing and validation: Reference searches across bbox, datetime windows, and collections must return exactly matching item sets within response time targets.

### Q-047 - Distributed Vector Processing

- Description: Runs large spatial joins, overlays, and aggregations on Apache Sedona clusters with jobs expressed in spatial SQL or launched from the visual ETL builder. Worker scaling and data partitioning are managed by the platform, and job costs are attributed to teams. Results land back as registered datasets with lineage.
- User problem: Continental-scale overlays exhaust single-node PostGIS, and ad hoc Spark setups are beyond most GIS teams.
- Target user: Data engineers, geospatial data scientists
- Dependencies: Apache Sedona; Q-033; Q-049
- Required components: Sedona cluster integration; job translator; result registrar; cost attribution
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Big data tier with cluster capacity pricing; national datasets are the driver.
- Testing and validation: Benchmark reference overlays at billion-row scale; results must match single-node ground truth and scaling must be near-linear on added workers.

### Q-048 - Distributed Raster Processing

- Description: Executes tiled parallel raster operations such as mosaicking, band math, zonal statistics, and change compositing across worker pools, in the spirit of Google Earth Engine but on customer-owned infrastructure. Tile scheduling respects COG layout so reads stay local. Outputs register as COG datasets with processing lineage.
- User problem: National raster analyses run as night-long single-machine jobs that fail halfway and restart from zero.
- Target user: Remote sensing engineers, environmental modelers
- Dependencies: Q-049; COG; Apache Sedona
- Required components: tile scheduler; distributed operators; COG output writer; lineage capture
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Compute-priced feature for monitoring programs and national mapping updates.
- Testing and validation: Distributed results must match single-machine reference outputs pixel for pixel on test scenes; fault injection mid-run must resume, not restart.

### Q-049 - Processing Job Queue and Scheduling

- Description: A shared queue for processing jobs with priorities, CPU and GPU resource classes, concurrency limits per team, and cost accounting, so heavy workloads queue fairly instead of fighting for resources. Jobs declare their needs and the scheduler places them accordingly. Deadlines and deprioritization rules are administrator configurable.
- User problem: One team's bulk reprocessing starves everyone else's interactive jobs on shared infrastructure.
- Target user: Platform operators, team leads, data engineers
- Dependencies: Q-047; Q-048
- Required components: job queue; resource class registry; per-team quotas; cost accounting
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Platform operations foundation; enables fair shared infrastructure billing.
- Testing and validation: Submit mixed-priority workloads from multiple teams; priorities and quotas must hold under contention and accounting must reconcile with actual usage.

### Q-050 - Format Conversion Factory

- Description: Batch conversions across the GDAL/OGR format range with a validation pass, a manifest of outputs, and failure isolation per file so one bad input does not stop a batch. Conversions run as queued jobs and register results directly in the catalogue when requested. Handles raster, vector, and point cloud formats through GDAL and PDAL.
- User problem: Format conversion happens as scattered one-off command lines with no record of what was converted into what.
- Target user: GIS technicians, data migration teams
- Dependencies: GDAL; PDAL; Q-049
- Required components: conversion job runner; validation pass; manifest generator; failure isolation
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Migration project feature; priced within data engineering engagements.
- Testing and validation: Convert a mixed corpus including intentionally corrupt files; valid files must convert with correct metadata and corrupt files must fail alone with reasons.

### Q-051 - Conversion Presets

- Description: Organization-defined conversion templates bundling target schema mapping, target CRS, naming conventions, and validation rules, applied in one click during conversion. Presets encode institutional delivery requirements such as agency exchange formats. Preset usage is tracked per batch for accountability.
- User problem: Delivery requirements exist as PDFs, so conversions to mandated formats are reinterpreted each time with errors.
- Target user: GIS administrators, delivery teams, contractors
- Dependencies: Q-050; Q-052
- Required components: preset definitions; schema mapper; naming rules; usage tracking
- Provenance: existing-industry
- Complexity: low
- Priority: P3
- Commercial potential: Included with conversion; preset libraries are a retention hook for agencies with mandated exchange formats.
- Testing and validation: Apply a preset to sample data; outputs must satisfy the encoded validation rules without operator choices.

### Q-052 - CRS Integrity Enforcement

- Description: At ingest, verifies declared CRS against coordinate range plausibility and known regional bounds, and cross-checks metadata claims against the data itself, since GDAL already warns about missing CRS but platforms rarely enforce a policy. Policy decides whether mismatches block ingestion or pass with a recorded warning. Every override is attributed and logged for audit.
- User problem: Datasets with wrong or missing CRS enter production and poison every downstream analysis until someone notices the shifted map.
- Target user: Ingestion operators, data stewards, QA staff
- Dependencies: GDAL; PROJ; Q-026
- Required components: plausibility checker; policy engine; override audit log; metadata cross-check
- Provenance: proposed
- Complexity: medium
- Priority: P1
- Commercial potential: Data integrity feature inside ingestion tiers; prevents the most common silent data defect.
- Testing and validation: Feed samples with wrong CRS declarations and plausible bounds; policy actions must match configuration and overrides must be fully audited.

### Q-053 - CRS Transformation Policy Registry

- Description: An organization registry of allowed and denied CRS transformations with datum shift choices and pinned PROJ pipelines, so every reprojection across the platform uses the same approved transformation for reproducibility. PROJ already implements the transformations; the registry adds governance over which ones the organization permits. Deviations require a recorded exception.
- User problem: Two tools in one organization apply different datum transformations to the same data, shifting results by meters inconsistently.
- Target user: Survey standards officers, GIS administrators, geodesy specialists
- Dependencies: PROJ; Q-052
- Required components: policy registry; PROJ pipeline pinning; exception workflow; compliance report
- Provenance: proposed
- Complexity: medium
- Priority: P2
- Commercial potential: Required by national mapping and survey organizations with mandated transformation practices.
- Testing and validation: Reproject reference points under registry rules; applied pipelines must match pinned definitions and denied transformations must fail with policy references.

### Q-054 - Bulk Upload with Progress

- Description: Resumable multipart uploads for very large files and multi-file deliveries with live progress, checksum verification on arrival, and a staging review step before catalogue publication. Interrupted uploads resume from the last chunk rather than restarting. Upload queues show per-file state across a whole delivery.
- User problem: Uploading tens of gigabytes of imagery fails at 90 percent and everything restarts from zero.
- Target user: Imagery providers, field teams, data migration staff
- Dependencies: Q-026
- Required components: multipart upload manager; checksum verifier; staging review; queue dashboard
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included with ingestion; resumability is the acceptance criterion for large deliveries.
- Testing and validation: Kill and resume uploads at random points; final files must checksum-identical and staging review must block premature publication.

### Q-055 - Dataset Access Control Lists

- Description: Per-dataset and per-field permissions mapped to roles and groups, enforced consistently across the catalogue, APIs, and all served endpoints, extending database row-level security practice to the platform surface. Read, write, and share rights are separable so contractors can be scoped precisely. Permission changes take effect immediately and are audited.
- User problem: Sensitive layers are protected on the portal but leak through direct API or tile endpoints with different rules.
- Target user: Security officers, GIS administrators, data owners
- Dependencies: PostGIS; Q-004
- Required components: policy store; enforcement middleware for APIs and tiles; field-level masking; audit log
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Security baseline included in professional tiers; often the gating requirement in government tenders.
- Testing and validation: Probe every access path as restricted and privileged users; enforcement must be identical across catalogue, API, and tile routes.

### Q-056 - API Keys and Service Accounts

- Description: Issues scoped API keys and service accounts for machine access with expiry, rotation, usage tracking, and per-key rate limits. Keys bind to the same permission model as human users so service access inherits ACLs. Compromised keys revoke instantly with no shared credential blast radius.
- User problem: Services share one admin credential forever, so nobody knows what accessed what and rotation is feared.
- Target user: Integration developers, security officers, platform administrators
- Dependencies: Q-055
- Required components: key issuance service; rotation flow; usage tracker; rate limiter
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Standard platform security capability bundled in all API tiers.
- Testing and validation: Rotate and revoke keys under load; old keys must fail immediately and usage logs must attribute every call.

### Q-057 - Storage Quota Management

- Description: Quotas per project and team with soft warnings, hard limits, and usage breakdowns by dataset type including databases, object storage, and tile caches. Quota pressure appears in project dashboards before hard stops block work. Administrators adjust quotas with an approval trail.
- User problem: One forgotten export fills shared storage and stalls ingestion for every other team.
- Target user: Platform administrators, project leads
- Dependencies: Q-026; Q-041
- Required components: usage metering; quota policy engine; warning notifications; adjustment audit trail
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Enterprise tier control that makes internal chargeback and capacity planning possible.
- Testing and validation: Grow usage past soft and hard limits on a test project; warnings fire first, hard stops block writes, and metering matches actual storage.

### Q-058 - Cold Storage Tiering

- Description: Policies move stale datasets and old versions to cheaper storage tiers after configurable inactivity, with retrieval SLAs and rehydration jobs that promote data back on access, following cloud storage lifecycle practice. STAC and catalogue records keep pointing at moved assets transparently. Tier moves are logged with cost motivation so administrators can audit the savings.
- User problem: Years of superseded imagery versions sit on expensive hot storage because nobody dares delete or move anything.
- Target user: Platform administrators, finance-minded GIS managers
- Dependencies: S3-compatible object storage; Q-007
- Required components: lifecycle policy engine; rehydration jobs; catalogue pointer updates; savings report
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Storage cost reduction feature; savings are the sales argument.
- Testing and validation: Age test datasets past policy thresholds; they must move tiers, remain discoverable, and rehydrate correctly on access with logged latency.

### Q-059 - Spatial Data Replication and Backup

- Description: Scheduled backups of spatial databases and object data with WAL archiving, point-in-time recovery, and cross-site replication for disaster recovery, following established PostgreSQL backup practice adapted to spatial workloads. Restore drills run on schedule against scrubbed copies and report recovery time achieved. Backups are tested for spatial integrity, not just file checksums.
- User problem: Backups exist but have never been restored, and nobody knows whether spatial indexes or permissions survive recovery.
- Target user: Database administrators, disaster recovery officers
- Dependencies: PostGIS; pgBackRest-style tooling (concept reference)
- Required components: backup scheduler; WAL archiving; point-in-time recovery; restore drill runner
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Continuity requirement in public sector contracts; priced within managed operations.
- Testing and validation: Restore to multiple points in time; row counts, spatial indexes, and permissions must verify, and drill reports must state achieved recovery time.

### Q-060 - Spatial Schema Migration

- Description: Versioned migration scripts for spatial tables covering added columns, geometry type changes, SRID changes, and index rebuilds, following the Alembic and Flyway pattern with spatial-specific preflight checks. Preflight estimates lock times and flags risky operations on large tables before running. Every migration carries a tested rollback path.
- User problem: Schema changes to large spatial tables are hand-run SQL that locks production and has no rollback when it half-fails.
- Target user: Data engineers, database administrators, application developers
- Dependencies: PostGIS; GDAL
- Required components: migration runner; preflight analyzer; rollback executor; migration history
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included with managed database tiers; required by teams under change management rules.
- Testing and validation: Apply and roll back a migration suite including geometry type changes on large seeded tables; history must record every step and preflight predictions must match observed locks.

