# Department U: Platform and Extensibility

50 features (target 50).

### U-001 - Module package format and manifest

- Description: Defines the first-class module package: a signed archive containing a manifest with identity, semantic version, platform compatibility range, declared permissions, extension points used, dependencies and entry points for UI, processing and service contributions. Modules are installed, versioned and upgraded as whole units. Comparable to the QGIS plugin package model and npm-style package manifests.
- User problem: Add-ons for GIS tools have historically been loose script collections whose dependencies and compatibility are undiscoverable until they break.
- Target user: Extension developer; platform administrator; GIS manager
- Dependencies: U-002; U-003; U-016
- Required components: package archive format; manifest schema and validator; semver compatibility range checks; entry point registry; integrity checksums
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Foundation of the extension economy; included in the base platform.
- Testing and validation: Package a sample module, validate its manifest, install it, upgrade through two semver versions and verify compatibility range rejection for an unsupported platform version.

### U-002 - Module lifecycle manager

- Description: Installs, enables, disables, upgrades and rolls back modules with transactional safety: failed upgrades restore the prior version, and data written by modules is tagged for cleanup policy. Lifecycle states and events are exposed to administrators and to the marketplace. Comparable to plugin managers in QGIS and extension hosts in code editors such as VS Code.
- User problem: A failed plugin install can leave the platform half-configured, and the only fix is manual file cleanup.
- Target user: Platform administrator; IT operations; GIS manager
- Dependencies: U-001
- Required components: lifecycle state machine (available, installed, enabled, disabled, failed); transactional installer with rollback journal; module data tagging and cleanup policies; lifecycle event emission to U-043; admin console views
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Included in the base platform; reliability here underpins marketplace trust.
- Testing and validation: Install, disable, re-enable, upgrade and force a failing upgrade, verifying state transitions, rollback to the prior version and cleanup of tagged module data.

### U-003 - Module dependency resolution with semantic versioning

- Description: Resolves module-to-module dependencies with semver constraints, detects cycles and conflicts, computes an install plan before anything changes and supports optional dependencies with capability fallbacks. Package manager behavior modeled on npm and cargo conventions.
- User problem: Installing one plugin silently upgrades another, and version conflicts surface as runtime errors.
- Target user: Extension developer; platform administrator
- Dependencies: U-001; U-002
- Required components: constraint solver over dependency graphs; cycle and conflict detection; install plan preview with change list; optional dependency and fallback registry
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Included in the base platform; prevents the support burden of broken dependency states.
- Testing and validation: Resolve a dependency graph with shared dependencies across two constraint ranges, verify chosen versions satisfy all constraints and confirm a cycle is rejected with a clear error.

### U-004 - Plugin permission manifests and consent flow

- Description: Modules declare required capabilities (network access, file system scopes, data read or write per layer class, background jobs, credential use) in a permission manifest; the platform enforces grants at runtime and shows administrators and users a consent screen at install with plain-language explanations. Permission manifest patterns are proven on mobile operating systems; applying them to GIS plugins is a transfer of the pattern rather than established GIS practice.
- User problem: GIS plugins today run with full user privileges, so a malicious or buggy plugin can read or delete anything.
- Target user: Platform administrator; security officer; extension developer; end user consenting at install
- Dependencies: U-001; U-005
- Required components: permission schema (network, filesystem scopes, data scopes, jobs, credentials); runtime enforcement interceptors; consent UI with plain-language capability descriptions; grant audit log; permission diff view on upgrade
- Provenance: hybrid
- Complexity: very-high
- Priority: P0
- Commercial potential: Security governance feature; a decisive control for public sector and enterprise procurement.
- Testing and validation: Install a module requesting data read and network scopes, attempt runtime actions beyond its grants and verify denial with audit entries, then upgrade the module with new permissions and confirm re-consent is required.

### U-005 - Sandboxed extension execution with resource quotas

- Description: Runs third-party module code in isolated execution contexts (separate processes or WebAssembly sandboxes depending on runtime) with CPU, memory, execution time and API call quotas, plus crash containment so a failing module cannot take down the host. Isolation concepts are established in container and WebAssembly practice; their application to a GIS plugin host is contemporary engineering.
- User problem: One runaway plugin loop can consume the server or freeze the desktop client for everyone.
- Target user: Platform administrator; extension developer; SRE staff
- Dependencies: U-004; OCI container runtime; WebAssembly runtime
- Required components: host isolation boundary (process or wasm); resource quota meter (CPU, memory, wall time, API calls); crash containment and restart policy; quota telemetry per module
- Provenance: existing-industry
- Complexity: very-high
- Priority: P1
- Commercial potential: Enables safe marketplace distribution; reduces enterprise objections to third-party code.
- Testing and validation: Run test modules that spin, allocate memory, call APIs in loops and crash hard; verify quota enforcement stops them, the host stays healthy and telemetry records each breach.

### U-006 - Cross-module capability negotiation

- Description: Modules declare optional capabilities they can use (3D rendering, geodetic transformations, vector tiles) and query the platform and peer modules for available capability versions at runtime, degrading gracefully or surfacing missing-capability errors instead of crashing. Capability negotiation across a GIS module ecosystem is not established product behavior; extension point checks exist today only as ad hoc practices.
- User problem: Plugins assume features that may not exist in a given deployment (air-gapped, older server, mobile) and fail unpredictably.
- Target user: Extension developer; platform administrator; deployment engineer
- Dependencies: U-001; U-007
- Required components: capability declaration schema; capability registry with version queries; graceful degradation helpers; missing capability diagnostics; compatibility report at install time
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Ecosystem reliability feature; reduces support costs across diverse deployments from cloud to air-gapped.
- Testing and validation: Install a capability-using module on a deployment lacking the capability and verify clean degradation messages, then add the capability and confirm the module upgrades its behavior without reinstall.

### U-007 - Extension point and hook registry

- Description: Central registry of platform extension points (layer load, feature edit commit, project open, export pipeline stages, map render hooks) where modules register handlers with ordering, priority and async semantics, plus introspection tooling showing what hooks into what. Extension point architecture is standard in QGIS, VS Code style and Eclipse style platforms.
- User problem: Modules patch host internals because there is no supported seam, so every platform upgrade breaks them.
- Target user: Extension developer; core platform engineer
- Dependencies: U-001
- Required components: hook point definitions with typed payloads; handler registration with priority ordering; async execution semantics with error isolation; introspection and trace tooling; deprecation tagging per hook
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Platform investment that enables the ecosystem; not separately priced.
- Testing and validation: Register handlers from three modules on one hook with different priorities and verify order, error isolation when one handler throws and correct async completion before the pipeline continues.

### U-008 - UI contribution system

- Description: Modules contribute panels, dock windows, menu actions, map tools, property pages and dialogs through declarative descriptors merged into the shell, with layout persistence per user and theme-aware styling. Mirrors contribution models in QGIS, VS Code and Eclipse.
- User problem: Extension UIs are bolted on with inconsistent styling and placement that resets every session.
- Target user: Extension developer; UI designer; end user
- Dependencies: U-001; U-007; U-049
- Required components: UI contribution descriptors (panels, actions, tools); shell merge and placement engine; layout persistence per user; theme token compliance checks; contribution conflict resolution
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Included in the base platform; a quality lever for third-party UX.
- Testing and validation: Install a module contributing a panel, tool and menu action and verify placement, persistence across restarts, theme adaptation and conflict resolution when two modules claim the same dock area.

### U-009 - Unified action registry and command palette

- Description: Every module action registers in a searchable command palette with keyboard shortcuts, parameter forms for parameterized commands and context awareness so enabled states follow selection and project state. Command palettes of this kind are established in VS Code style tools; making one the universal launcher over all GIS actions is a natural application of the pattern.
- User problem: Power users cannot find or trigger the hundreds of actions scattered across menus contributed by many modules.
- Target user: Power user; GIS analyst; extension developer registering actions
- Dependencies: U-007; U-008
- Required components: action registry with metadata (title, icon, context, parameters); fuzzy search indexer; keybinding manager with conflict detection; parameter prompt forms; context enablement evaluator
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in the base platform; a productivity differentiator in evaluations.
- Testing and validation: Register 500 synthetic actions, measure palette search responsiveness, trigger a parameterized action and verify keybinding conflicts are detected and reported.

### U-010 - Developer SDK with scaffolding and typed clients

- Description: A developer SDK that packages typed API clients for platform REST and internal APIs, module scaffolding generators, a local emulator of core services, documentation and upgrade guides between API versions. Comparable in role to the ArcGIS SDK family for developers and to extension authoring packs in modern editor platforms.
- User problem: Integrators reverse-engineer undocumented endpoints and rewrite integration code after every platform upgrade.
- Target user: Extension developer; integration engineer; partner developer
- Dependencies: U-042; U-013
- Required components: typed client generation from OpenAPI; module scaffold generator with templates; local service emulator; API changelog and migration guides; sample module gallery
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Partner enablement asset; lowers integration cost and grows the ecosystem.
- Testing and validation: Scaffold a module from the SDK, run it against the emulator, verify typed clients compile against the current OpenAPI document and confirm the samples execute end to end.

### U-011 - JavaScript automation API

- Description: A first-class JavaScript API for scripting platform operations (layers, queries, exports, reports, jobs) usable in the console, in automation workflows and inside web client modules, with promise-based async and typed definitions. Comparable to scripting APIs in modern SaaS platforms and browser extension models.
- User problem: Web-tier automation requires raw REST calls and copied token handling in every script.
- Target user: GIS developer; automation engineer; solution consultant
- Dependencies: U-010; U-042
- Required components: promise-based API surface over REST and events; typed definitions with documentation; script host in web client and node runtime; error and retry helpers; module-level API versioning
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Included in the base platform; a key adoption lever for developer-heavy customers.
- Testing and validation: Execute a script covering layer query, export kickoff and polling to completion against a test deployment and verify typed metadata matches runtime behavior.

### U-012 - Python automation API

- Description: Python API mirroring the JavaScript automation surface for data processing, geoprocessing chains, batch exports and administration, with a local execution mode binding processing libraries and a remote mode over REST. The pattern follows PyQGIS and ArcPy, which made Python the default automation language of GIS.
- User problem: Python-first GIS teams must rewrite familiar PyQGIS or ArcPy logic against undocumented REST endpoints.
- Target user: GIS analyst scripting workflows; data scientist; geoprocessing engineer
- Dependencies: U-010; U-014; Python runtime binding layer
- Required components: Python package with typed stubs; local processing bindings (GDAL/OGR and PROJ wrappers); remote REST session client with auth; dataframe interop for attributes; notebook integration examples
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Included in the base platform; decisive for organizations standardized on Python.
- Testing and validation: Run a parity suite of 40 operations in both local and remote modes and assert identical results, then verify dataframe interop round-trips attribute edits.

### U-013 - Local development harness with hot reload

- Description: Developer tooling that runs modules locally against a development platform instance with hot reload of UI and code changes, a debug bridge with breakpoints and console access, and fixtures for maps, layers and events. Hot reload and debug bridging are established in web and extension development tooling.
- User problem: Module authors rebuild and reinstall packages after every change, burning hours in the edit-test loop.
- Target user: Extension developer; partner developer; core contributor
- Dependencies: U-010; U-012; U-045
- Required components: dev server with file watch and reload channel; debug bridge (breakpoints, console, state inspection); fixture loader for layers, maps and events; log stream viewer; packaging and install round-trip command
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Included with the SDK; ecosystem growth depends on developer experience.
- Testing and validation: Edit a module's UI and logic with the harness attached and verify reload without reinstall, breakpoint hits and a fixture-driven test run completing within a target time budget.

### U-014 - Headless processing service API

- Description: Exposes geoprocessing and analysis operations as a stable service API callable without a UI, from the CLI, scripts, workflows and external systems, with synchronous and queued execution modes and result persistence. Role comparable to GeoServer REST service endpoints and headless execution such as qgis_process.
- User problem: Server-side geoprocessing is locked behind desktop tools or bespoke services per deployment.
- Target user: Developer; data engineer; automation engineer
- Dependencies: U-042; job queue infrastructure; processing engine (vector and raster operations)
- Required components: operation registry with parameter schemas; sync and queued execution modes; result store with download endpoints; progress and cancellation protocol; quota integration per key
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: API usage metered per key; enterprise integrations priced on processing volume.
- Testing and validation: Invoke 20 operations synchronously and queued with a cancellation mid-run and verify identical results across modes, quota enforcement and result persistence links.

### U-015 - Extensions marketplace

- Description: Public catalog where published modules are listed with descriptions, screenshots, version history, compatibility ranges, permissions requested, download counts and ratings, supporting search, categories and free or paid listings. Directly comparable to the QGIS plugin repository and the VS Code marketplace model.
- User problem: Organizations reinvent the same utility plugins because no trusted catalog of what exists is available.
- Target user: Extension developer publishing; GIS user discovering; platform administrator vetting
- Dependencies: U-001; U-016; U-019
- Required components: listing service with metadata schema; search and category index; version channels per listing (stable, beta); ratings, reviews and download metrics; publishing pipeline hookup; install source verification
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Revenue share on paid listings; marketplace gravity increases platform retention.
- Testing and validation: Publish a module with two channels, verify search findability, install from the marketplace into a test instance, check compatibility gating and confirm metrics increment correctly.

### U-016 - Extension signing and review pipeline

- Description: Publishing pipeline that verifies artifact signatures (Sigstore-style signing), runs automated analysis (manifest validation, permission audit, dependency license checks, secret scanning) and supports human review for flagged submissions before listing, with provenance records for every published version. Artifact signing and provenance practices are established in modern package ecosystems.
- User problem: Administrators install extensions with no assurance of who built them or what changed between versions.
- Target user: Marketplace reviewer; extension developer; security officer
- Dependencies: U-001; U-015; artifact signing service (Sigstore-style); static analysis toolchain
- Required components: signature verification gate; automated policy scanner (permissions, licenses, secrets); human review queue with checklists; provenance ledger per version; revocation and takedown mechanism
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Trust infrastructure for marketplace revenue; enterprise tiers can mandate signed-only installs.
- Testing and validation: Submit an unsigned package, a signed package and a policy-violating package; verify the unsigned is rejected, the signed passes automation and the violating package is quarantined for review with findings listed.

### U-017 - Extension health and quality telemetry

- Description: Opt-in runtime telemetry aggregated per extension: crash rates, quota breaches, slow API calls and install success, surfaced as quality indicators on marketplace listings and to developers in dashboards, with raw data restricted to aggregate and anonymized forms. App store quality metrics exist in mobile ecosystems; runtime health scoring for GIS extensions is not established product behavior.
- User problem: Users choose extensions blind and keep broken ones installed because nothing shows real-world reliability.
- Target user: Extension developer; marketplace user; platform administrator
- Dependencies: U-005; U-015; telemetry pipeline with aggregation
- Required components: opt-in telemetry collector with privacy controls; aggregation service (crash rate, quota breaches, latency); listing quality badges; developer dashboard with release comparison; anonymization and retention policies
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Ecosystem trust feature; improves marketplace conversion and reduces support load.
- Testing and validation: Inject synthetic telemetry for two extension versions with different crash profiles and verify badge computation, dashboard deltas after a release and that no raw user data is queryable.

### U-018 - Private enterprise extension registries

- Description: Organizations host private registries for internal modules with the same package format and tooling as the public marketplace, supporting access control, internal review states, promoted version channels and air-gapped mirroring of selected public extensions. Private registry patterns are standard in npm, container and PyPI ecosystems.
- User problem: Internal tools circulate as email attachments with no versioning or approval trail.
- Target user: Enterprise platform administrator; internal development team; IT operations
- Dependencies: U-001; U-015; U-034
- Required components: registry service with organization scoping; access control per registry and channel; promotion flow (dev, test, approved); air-gapped mirror sync of selected public packages; usage analytics per internal module
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Enterprise-tier feature; anchors the platform as the distribution point for in-house geospatial tooling.
- Testing and validation: Publish to a private registry with promotion through two channels, verify access control for outside users, mirror a public extension into an offline registry and install from it.

### U-019 - Paid extension entitlements and licensing

- Description: Marketplace support for paid modules: publisher-set pricing, seat or site licensing, trial periods, entitlement verification at install and runtime with an offline grace period, and revenue reporting to publishers. Paid extension ecosystems exist in mobile and IDE marketplaces; entitlement enforcement inside a GIS platform marketplace is a contemporary combination rather than a legacy GIS capability.
- User problem: Commercial GIS extension vendors have no clean way to sell and enforce licenses inside the platform their customers already use.
- Target user: Commercial extension vendor; procurement team; platform administrator
- Dependencies: U-015; U-001; entitlement verification service
- Required components: pricing and listing commerce fields; entitlement service with seat counting; trial license issuance and expiry; runtime verification with offline grace period; publisher revenue reporting
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Revenue share mechanism; expands the marketplace into a real channel for GIS ISVs.
- Testing and validation: Purchase a two-seat license and install on three installations and verify the third is blocked, confirm trial expiry disables runtime features after the grace period and publisher reporting records the sale.

### U-020 - Custom module scaffolding generator

- Description: Generator that creates a working module skeleton from templates (UI extension, processing provider, data provider, automation pack) with manifest, permission declarations, tests, CI configuration and build tooling preconfigured. Scaffold generators are standard practice in modern frameworks.
- User problem: New extension authors spend days wiring boilerplate before writing their first useful line.
- Target user: Extension developer; partner developer; internal tool team
- Dependencies: U-010; U-001
- Required components: template catalog per module type; interactive prompt flow for identity and permissions; generated test harness and CI config; build toolchain with packaging commands; docs stub generation
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included with the SDK; accelerates ecosystem growth at low cost.
- Testing and validation: Generate each module type, build, package, install into a test instance and run the generated tests green without manual edits.

### U-021 - Custom layer and data type registration

- Description: API allowing modules to register new layer types (custom data sources with connection dialogs, capability flags and rendering hints) and custom field behaviors, which then work across the platform UI, exports and processing like built-in layers. Custom data provider APIs exist in QGIS and in GDAL-style driver models; this formalizes them as first-class platform extension surface.
- User problem: Proprietary or novel data formats require forking the platform or endless conversion instead of being supported directly.
- Target user: Extension developer; data engineer; sensor and CAD interop teams
- Dependencies: U-007; T-021; data provider contract interface
- Required components: data provider interface (open, read, extent, capabilities); connection UI contribution slot; rendering hint declarations; capability flags for export and processing support; sample provider implementations
- Provenance: existing-industry
- Complexity: very-high
- Priority: P1
- Commercial potential: Enables vertical market entries with sensor vendors and CAD interop; drives platform stickiness.
- Testing and validation: Register a sample custom provider over a test file format, verify it appears in add-layer flows, renders, exports through T-021 when capabilities are declared and reports unsupported operations cleanly.

### U-022 - Interactive scripting console

- Description: In-app console exposing the JavaScript and Python automation APIs with history, autocomplete over live objects, variable inspection, inline output rendering of tables and small maps, and snippet sharing. Scripting consoles of this kind are established in QGIS (Python console) and notebook tooling.
- User problem: One-off data fixes and inspections require writing full scripts and deploying them instead of quick interactive work.
- Target user: GIS analyst; developer; QA engineer
- Dependencies: U-011; U-012
- Required components: REPL hosts for both languages; autocomplete over the live object graph; history with search and re-run; inline output rendering (tables, small maps); snippet sharing with scope warnings
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in professional tiers; a daily-driver feature for technical users.
- Testing and validation: Run interactive sessions in both languages that query a layer, mutate a feature, render an inline table and restore state, verifying history re-run and autocomplete over a live layer object.

### U-023 - Declarative automation workflows (GitHub Actions-style)

- Description: Automation defined as versioned YAML files that declare triggers (schedule, webhook, event, manual), jobs with steps calling platform operations or scripts, matrix runs over parameter sets, caching between steps and artifact outputs, with run logs, re-runs and runner configuration. Directly modeled on GitHub Actions workflow concepts.
- User problem: Automation logic lives in ad-hoc cron jobs and personal scripts that are invisible to review and impossible to hand over.
- Target user: GIS manager; automation engineer; DevOps team
- Dependencies: U-014; T-029; U-026; U-043
- Required components: workflow YAML schema with validation; trigger service (cron, webhook, event, manual); job runner with step isolation; matrix expansion engine; step cache and artifact store; run history with logs and re-run
- Provenance: existing-industry
- Complexity: very-high
- Priority: P0
- Commercial potential: Automation backbone that enterprise customers standardize on; capacity metered per run minutes.
- Testing and validation: Commit a workflow with a cron trigger, a matrix over three parameter sets, a failing middle step and a dependent job; verify trigger firing, matrix fan-out, failure semantics, artifact upload and re-run of only the failed job.

### U-024 - Shareable workflow template packages

- Description: Curated, parameterized workflow templates (nightly export packs, quality check chains, metadata refreshers) installable into any project or organization with a parameter form generated from declared inputs, plus a gallery for publishing and forking templates. Template sharing parallels GitHub Actions reusable workflows and FME template distribution.
- User problem: Every team rewrites the same nightly export and QC chains from scratch with small local mistakes.
- Target user: Automation engineer; GIS manager; template author
- Dependencies: U-023; T-008; U-015
- Required components: template package format with declared parameters; parameter form generator; gallery with categories, ratings and fork counts; fork and customize flow; template version updates with diff preview
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: The template library is a retention feature; premium packs can be sold like extension listings.
- Testing and validation: Install a template with three declared parameters, verify the generated form validates inputs, run it, fork it, apply an upstream update and confirm the diff preview lists changed steps.

### U-025 - Deterministic automation run replay

- Description: Records the inputs, random seeds, data snapshot references and intermediate hashes of an automation run so any run can be replayed later in an isolated environment to reproduce a failure or verify that a code or data change caused a different outcome. Deterministic replay of geospatial automation runs is not established product behavior; record and replay exists in testing tools but is not applied to GIS job pipelines.
- User problem: An automation job that passed yesterday fails today and nobody can say whether data, code or environment changed.
- Target user: Automation engineer; QA engineer; SRE staff
- Dependencies: U-023; T-039; content-addressed storage
- Required components: run recorder (inputs, seeds, snapshot refs, environment fingerprint); isolated replay environment; step-level hash comparison report; divergence locator (first differing step); replay budget controls
- Provenance: proposed
- Complexity: very-high
- Priority: P2
- Commercial potential: Debugging time is a real cost for automation-heavy customers; premium reliability feature.
- Testing and validation: Record a run of a five-step workflow, mutate an input dataset, replay and verify the report identifies the first divergent step with input and output hashes for every step.

### U-026 - Automation secrets management

- Description: Secure storage for credentials used by scripts, workflows and connectors: secrets are referenced by name in automation code, injected at runtime, scoped per project or organization, rotatable with version history and never returned in plaintext after creation. Secret management patterns are standard in CI systems and cloud platforms.
- User problem: Scripts embed passwords and tokens in plain files that end up in repositories and screenshots.
- Target user: Automation engineer; IT security; platform administrator
- Dependencies: U-023; vault service (HashiCorp Vault-style)
- Required components: encrypted secret store with per-scope access; name reference resolution at runtime; injection without code access to raw values; rotation with version history and dual validity window; audit log of secret usage; access request flow
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Security requirement in enterprise procurement; included in professional tiers and above.
- Testing and validation: Store a secret and reference it in a workflow, verify injection at runtime, attempt plaintext retrieval through the API and confirm denial, then rotate it and confirm both versions work during the overlap window.

### U-027 - Object storage integrations

- Description: Connector framework and bundled connectors for S3-compatible storage, Azure Blob and Google Cloud Storage including self-hosted MinIO, with credential profiles, path browsing, read and write capability detection and use as raster or tile sources and export targets. Storage connector frameworks of this kind are standard in geo software and cloud tooling.
- User problem: Teams juggle ad-hoc upload scripts and dangling links between the platform and their cloud storage estates.
- Target user: GIS data engineer; IT operations; solution architect
- Dependencies: S3-compatible object storage; U-026; T-021
- Required components: connector interface (browse, read, write, stat, delete); bundled drivers (S3, Azure Blob, GCS, MinIO); credential profile management; path browser UI; capability detection per bucket or container; lifecycle metadata passthrough
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Included in all tiers; cloud storage is assumed infrastructure for paying customers.
- Testing and validation: Register each storage type against test buckets, browse, write an export, re-read it, verify capability flags such as read-only buckets and confirm credential rotation without downtime.

### U-028 - Messaging and collaboration integrations

- Description: Outbound connectors for Slack, Microsoft Teams, generic email and webhook relays that deliver notifications, report links and approval requests with interactive elements where supported, configurable per workspace with scoped credentials. Messaging integrations are standard in CI and workflow products.
- User problem: Report approvals and job alerts get lost in email when teams live in chat tools.
- Target user: Team lead; GIS manager; IT administrator
- Dependencies: U-026; T-035; T-034
- Required components: connector interface for messaging targets; bundled Slack and Teams drivers with interactive actions; email driver; message templating with entity links; workspace credential scopes; rate limit handling per platform
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in professional tiers; a visible daily-use integration that champions demo.
- Testing and validation: Send notifications and an approval request to test Slack and Teams workspaces, click interactive buttons and verify callback handling, rate limit backoff and credential scoping.

### U-029 - BI tool connectors

- Description: Connectors that expose platform data to business intelligence tools: query endpoints optimized for BI patterns, aggregate tables refreshable on schedule, and documented integration paths for Tableau, Power BI and Looker-style clients including geometry as WKT and pre-aggregated extracts. BI connectors are standard practice in modern geo data platforms.
- User problem: Analysts copy layers into spreadsheets by hand to build dashboards, and the copies go stale immediately.
- Target user: BI developer; data analyst; enterprise architect
- Dependencies: U-042; T-027; T-029
- Required components: BI-friendly query endpoints with pagination and field filtering; aggregate table builder with schedules; WKT and coordinate column emission options; connection guides per BI product; extract refresh job templates
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Expands platform reach into BI teams; included in professional tiers with refresh capacity metered.
- Testing and validation: Connect a BI client to the endpoints, load a one-million-row aggregate table, verify pagination correctness, WKT validity and that scheduled refresh updates the extract timestamps.

### U-030 - Generic REST connector builder

- Description: No-code builder that turns any REST API into a platform connector: define auth (API key, OAuth2 client credentials, basic), base URL, resource paths, pagination style, field mappings and refresh schedule; the resulting connector appears as a queryable layer or table source. Modeled on connector concepts in Zapier-style automation platforms and data integration tools.
- User problem: Integrating a partner API currently means a custom script project per API, maintained by one person.
- Target user: Integration engineer; GIS analyst; solution consultant
- Dependencies: U-026; U-021; T-033
- Required components: connector definition schema (auth, endpoints, pagination, mapping); auth flow handlers (API key, OAuth2 client credentials, basic); pagination adapters (page, cursor, link header); field mapping and type coercion UI; test request panel; connector runtime as a layer source
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Included in professional tiers; removes bespoke integration projects from delivery quotes.
- Testing and validation: Build connectors against two test APIs with different pagination and auth styles, verify mapped layers query correctly, schedule refresh and confirm error messages locate the failing request.

### U-031 - Unified CLI with non-interactive CI mode

- Description: A single command line tool covering login (token or device flow), data operations, exports, workflow triggers, module management and admin tasks, with machine-readable JSON output, scripting-safe exit codes, config profiles for multiple environments and no interactive prompts when stdin is not a TTY. CLI patterns are standard across modern platforms and continue the spirit of GDAL command line tools for geo operations.
- User problem: Teams glue together disparate tools because the platform has no scriptable front door.
- Target user: DevOps engineer; GIS developer; automation engineer; administrator
- Dependencies: U-042; U-014; U-023
- Required components: command tree with consistent conventions; auth flows (device code, token, profile); JSON output mode with stable schemas; exit code taxonomy for scripting; profile management for environments; shell completion generation
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Included in all tiers; a prerequisite for CI-based customer pipelines.
- Testing and validation: Script a CI job using the CLI with JSON output and strict exit code checks across success, auth failure and quota failure paths, and verify no interactive prompts without a TTY.

### U-032 - Self-hosted Docker Compose deployment

- Description: Complete platform deployment from a compose file: core services, database, queue, an optional object storage service, TLS termination guidance and seeded first-run configuration, with a documented upgrade path by image tag and health checks per service. Docker Compose deployments of this shape are the standard self-hosting pattern for geo stacks such as OSGeo distributions.
- User problem: Small organizations and on-premise sites cannot adopt SaaS-only platforms and lack staff for bespoke installs.
- Target user: IT administrator in SMEs and agencies; self-hoster; deployment consultant
- Dependencies: Docker Compose runtime; PostgreSQL-style database container; message broker container; S3-compatible object storage option
- Required components: compose file set (minimal, full); environment configuration templates; health check definitions per service; first-run seeding and admin bootstrap; image tag upgrade guide with migration steps; backup and restore scripts
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Self-host licensing is a distinct revenue line; the low-friction install widens the addressable market.
- Testing and validation: Deploy the full compose stack on a clean host, run health checks, perform a seeded first-run, execute an upgrade across two image tags and verify data persistence and the accuracy of rollback documentation.

### U-033 - Kubernetes enterprise deployment with Helm

- Description: Production Kubernetes packaging via Helm chart with separate scaling for API, render workers and processing services, horizontal autoscaling on queue depth, persistent volumes for stateful services, ingress guidance, resource requests and limits, pod disruption budgets and liveness and readiness probes. Kubernetes deployment patterns are established practice for stateful geo services such as GeoServer clusters.
- User problem: Enterprise and agency IT mandate Kubernetes, and hand-built deployments drift from vendor guidance and fail audits.
- Target user: Platform SRE team; cloud architect; agency infrastructure staff
- Dependencies: Kubernetes cluster; Helm 3; T-030; container registry
- Required components: Helm chart with values profiles (small, medium, large); HPA based on queue depth and CPU; stateful sets for database and broker; ingress and TLS integration notes; pod disruption budgets and probes; node affinity examples for render workloads
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Enterprise deployment option that unlocks large deals; support contracts attach to it.
- Testing and validation: Install the chart on a test cluster with autoscaling enabled, drive queue depth to trigger scale-out and back, kill a worker pod and verify recovery within disruption budgets.

### U-034 - Air-gapped installation

- Description: Offline installation package containing all container images, module packages, fonts, CRS databases, basemap seeds and documentation as a versioned bundle loadable without internet, with a local registry mirror and a documented procedure for applying patches and security updates offline. Offline bundles are standard practice for defense, utility and government deployments.
- User problem: Secure sites cannot pull images or module packages from the internet, so standard installers fail at the first step.
- Target user: Defense and government IT; utility and mining IT in remote sites; deployment contractor
- Dependencies: U-032; U-033; local container registry mirror
- Required components: versioned offline bundle builder; local registry mirror setup; CRS and EPSG database inclusion; font and symbol packs; offline update procedure with checksum verification; license activation without internet
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Required for defense and critical infrastructure deals; priced as enterprise deployment support.
- Testing and validation: Build an offline bundle, install into a network-isolated environment, verify all services start without external calls, apply an offline patch bundle and confirm checksum validation catches a corrupted bundle.

### U-035 - Staged upgrade orchestration with canary rings and rollback

- Description: Upgrade pipeline that applies platform versions through ordered rings (sandbox, pilot users, production) with health gates between stages, automatic rollback on regression signals such as error rates, job failure rates and render latency, and a pre-upgrade compatibility check against installed modules. Canary deployment practice is established in SaaS operations; productized staged upgrades with compatibility gating for a GIS platform are a hybrid engineering capability.
- User problem: Platform upgrades are all-or-nothing events that teams schedule for weekends and still break production modules.
- Target user: Platform operator; SRE team; IT change manager; GIS manager
- Dependencies: U-033; U-047; U-048; health metrics pipeline
- Required components: ring definitions with membership rules; health gate criteria (error rate, latency, job success); automatic rollback executor; compatibility preflight using U-047; upgrade journal with stage timestamps; maintenance window scheduler
- Provenance: hybrid
- Complexity: very-high
- Priority: P2
- Commercial potential: Reduces upgrade risk, a top objection of large self-hosted customers; a premium support offering.
- Testing and validation: Stage an upgrade through three rings with a deliberately regressing version and verify the health gate catches the regression, rollback completes and the journal records every stage and decision.

### U-036 - Instance configuration profiles

- Description: Named configuration profiles capturing environment variables, service settings, default CRS, unit preferences, storage bindings and integration credential references per environment (dev, staging, production), exportable and diffable, with validation that required settings exist before services start. Configuration profile patterns are standard in twelve-factor deployments.
- User problem: Environment settings live in scattered files and wikis, and staging never quite matches production.
- Target user: Platform administrator; DevOps engineer; deployment contractor
- Dependencies: U-032; U-026
- Required components: profile schema with typed settings; profile diff viewer; settings validation at boot with actionable errors; secret references instead of inline values; profile export and import between instances
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in self-host tiers; reduces deployment support incidents.
- Testing and validation: Export a production profile, import it into staging and verify flagged differences in the diff, then boot with a deliberately missing required setting and confirm the validator stops startup with a clear message.

### U-037 - Declarative instance-as-code

- Description: Describes a complete instance configuration (modules and versions, settings profiles, workflow deployments, integration registrations, role assignments) as a versioned manifest that can be applied to a fresh or existing instance, with plan preview showing changes before apply and drift detection against the manifest. GitOps practice is established in cloud infrastructure; applying declarative instance management to a GIS platform's application layer is a hybrid capability.
- User problem: Rebuilding a customer instance or standing up a test clone means manually clicking through dozens of settings and installs.
- Target user: Platform administrator; DevOps team; solution architect; support engineer
- Dependencies: U-036; U-002; U-023; U-027
- Required components: instance manifest schema (modules, settings, workflows, integrations, roles); plan and apply engine with dry-run diff; drift detector with scheduled comparison; secret reference indirection; partial apply with ordering constraints
- Provenance: hybrid
- Complexity: very-high
- Priority: P2
- Commercial potential: Cuts deployment and support cost; a strong differentiator for managed service partners.
- Testing and validation: Apply a manifest to a fresh instance and verify all declared state, mutate settings manually and reconcile back from drift detection, then apply a changed manifest and check the plan preview matches actual changes.

### U-038 - Edition migration tools

- Description: Tooling that moves deployments between editions and hosting modes: team edition to self-hosted server, self-hosted to cloud and back, and into air-gapped environments, transferring projects, layers, users and role mappings, templates, workflows and modules with a pre-migration compatibility assessment and a post-import validation report. Migration tooling between product editions is uncommon in the GIS market, where users typically rebuild environments manually.
- User problem: Organizations that outgrow a small edition face a manual rebuild of projects, users and automations in the bigger edition.
- Target user: Platform administrator; account team supporting upgrades; IT project manager
- Dependencies: U-032; U-033; U-037; U-034
- Required components: edition capability diff assessor; export bundle format (projects, users, roles, templates, workflows, modules); import validator with conflict resolution; ID and reference remapping; post-migration validation report; rollback point before cutover
- Provenance: hybrid
- Complexity: very-high
- Priority: P1
- Commercial potential: Removes the biggest friction to upsell along the edition ladder; protects expansion revenue.
- Testing and validation: Migrate a seeded team edition instance to a self-hosted server deployment and verify users, projects, workflows and modules function, the validation report is accurate and the rollback point restores the source.

### U-039 - API gateway with routing and rate limiting

- Description: Single entry gateway that routes to platform services, terminates authentication, applies per-key rate limits and quotas, enforces request size and timeout guards and provides consistent error envelopes and request tracing headers. Concept reference is the API gateway pattern as implemented by Kong-style gateways; service endpoints such as GeoServer-style APIs sit behind it rather than being exposed raw.
- User problem: Internal services are exposed piecemeal with inconsistent auth, and one noisy client degrades everyone.
- Target user: Platform architect; SRE team; API consumer; security officer
- Dependencies: U-040; Kong-style API gateway layer (concept reference); U-041
- Required components: routing table to services; rate limiter with per-key and per-endpoint policies; auth terminator (key, OAuth2, mTLS); request size and timeout guards; standard error envelope; request tracing headers and access logs
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Platform infrastructure investment; enables the metered API business.
- Testing and validation: Drive load above policy limits and verify 429 responses with correct headers, confirm auth termination rejects invalid credentials before routing and check tracing headers propagate through two services.

### U-040 - API key lifecycle management with usage analytics

- Description: Creation and administration of API keys with scopes, expiry, IP and referer constraints, rotation with overlap windows, immediate revocation, per-key usage analytics (call counts, latency, error rates, quota consumption) and owner notifications before expiry. Key management of this shape is standard across cloud and API platforms.
- User problem: Keys are shared forever, never rotated, and nobody knows which integration drives which traffic.
- Target user: API consumer; IT security; platform administrator
- Dependencies: U-039; U-041
- Required components: key issuance with scope selection; constraint engine (expiry, IP, referer); rotation with dual validity window; revocation with instant propagation; usage analytics per key; expiry reminder notifications
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: The metered API business depends on it; included in professional tiers and above.
- Testing and validation: Create keys with scopes and constraints and verify out-of-scope calls fail, rotate with overlap, revoke instantly and confirm propagation within seconds, then validate analytics against synthetic traffic.

### U-041 - Machine-to-machine authentication

- Description: Authentication for services and scripts: OAuth2 client credentials flow, scoped access tokens with audience restriction, mutual TLS for high-trust integrations and short-lived tokens with refresh handled by the SDKs. Machine authentication patterns are standard in modern API platforms.
- User problem: Integrations embed long-lived passwords because the platform lacks proper service identity.
- Target user: Integration engineer; security officer; partner developer
- Dependencies: U-039; identity provider (OIDC)
- Required components: OAuth2 client credentials endpoint with scope grants; token issuance with audience and expiry claims; mTLS certificate management and revocation; SDK token refresh helpers; token introspection endpoint for services
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Security baseline for enterprise deals; included across paid tiers.
- Testing and validation: Complete a client credentials flow with scoped tokens, verify audience and scope enforcement on two services and exercise mTLS with a revoked certificate and confirm rejection.

### U-042 - Versioned APIs with deprecation policy and OpenAPI publication

- Description: All public APIs carry explicit versions with a published deprecation policy: sunset dates in response headers, deprecation notices in documentation and telemetry on deprecated call usage, while every version publishes an OpenAPI document and a browsable reference with change logs between versions. Versioned API practice with sunset headers is established by leading API platforms.
- User problem: Integrations break silently when API behavior changes, and customers learn about removals from runtime errors.
- Target user: API consumer; partner developer; platform product manager
- Dependencies: U-039; U-010; OpenAPI toolchain
- Required components: API version registry with lifecycle states (current, deprecated, sunset); sunset and deprecation response headers; OpenAPI document generation per version; interactive reference browser; deprecation usage telemetry; published deprecation policy document
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Trust requirement for the API business; protects customer integrations and reduces churn.
- Testing and validation: Release a v2 endpoint alongside a deprecated v1 and verify headers and telemetry flag v1 calls, regenerate the OpenAPI documents and confirm the reference shows change logs and state per version.

### U-043 - Platform event bus

- Description: Internal pub/sub event bus where every significant platform occurrence (layer edited, job finished, report published, module installed) is published as a versioned event with a schema registry, ordered delivery per topic where required and consumer groups for internal services and modules. Event bus architectures of this kind are standard in modern platform engineering.
- User problem: Services poll each other and modules hook each other, creating brittle point-to-point couplings.
- Target user: Platform engineer; extension developer; integration engineer
- Dependencies: message broker (AMQP-style); schema registry
- Required components: topic namespace with ownership; versioned event schemas with registry and validation; consumer group management; delivery semantics (at-least-once with dedupe keys); event replay window for consumers; dead letter topic with alerting
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Core platform investment; enables modules and integrations without bespoke coupling.
- Testing and validation: Publish 10000 events across five topics with three consumer groups and verify ordering on an ordered topic, schema validation rejecting malformed events, replay within the retention window and correct dead letter routing.

### U-044 - External event subscriptions with webhook and SSE delivery

- Description: External systems subscribe to platform event bus topics through managed subscriptions delivered as signed webhooks or server-sent event streams, with filter expressions, payload field selection, per-subscription credentials and delivery dashboards. This is the platform-wide counterpart to the report-scoped webhook feature in the reporting department. Managed event delivery to external consumers follows established webhook and streaming practice.
- User problem: Integrators poll the API around the clock to notice changes the platform could push the moment they happen.
- Target user: Integration engineer; partner developer; ISV vendor
- Dependencies: U-043; U-039; U-040
- Required components: subscription registry with topic and filter expressions; webhook delivery with signing and retry; SSE stream endpoints with heartbeat and resume; payload projection (field selection); delivery dashboard with redelivery; subscription credential scoping
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: API-tier capability that anchors ISV integrations around the platform.
- Testing and validation: Create subscriptions with filters on two topics, deliver via webhook and SSE simultaneously, verify filter correctness, resume after a connection drop on SSE and redeliver a failed webhook manually.

### U-045 - Developer sandbox environments

- Description: Self-service ephemeral environments seeded with sample data, isolated credentials and quota caps, spawned per developer or per pull request and expiring automatically, with the ability to snapshot a sandbox into a saved image for restore. Per-user environment spawning follows JupyterHub-style patterns and pull-request preview environment practice.
- User problem: Developers test against shared staging, break each other's work and wait days for environments.
- Target user: Extension developer; integration engineer; QA team; partner
- Dependencies: U-033; U-037; container orchestration; JupyterHub-style spawning pattern (concept reference)
- Required components: sandbox spawner with quota templates; seed data loader (sample layers, users, workflows); isolated credential issuance; TTL with extension requests and data preservation warnings; snapshot and restore; cost metering per sandbox
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Accelerates partner onboarding; sandbox hours metered for heavy commercial use.
- Testing and validation: Spawn ten concurrent sandboxes with seed data and verify isolation between them, TTL expiry with warning, snapshot and restore fidelity and quota cap enforcement.

### U-046 - Portable workspace environment bundles

- Description: Exports an entire configured working environment (installed modules with versions, settings profiles, workflow definitions, template packages, saved connections with secret references stubbed out) as a single signed bundle that imports into another instance with conflict resolution, enabling contractor handover, office relocation and disaster recovery rehearsal. Environment portability at this granularity is not established GIS product behavior.
- User problem: Moving a team's setup to a new server or a new consultancy means weeks of reconfiguration archaeology.
- Target user: GIS manager; IT administrator; consultant; support engineer
- Dependencies: U-037; U-002; U-026; U-038
- Required components: bundle format with content-addressed payload; module version resolution and re-fetch plan; secret reference stubbing on export; import conflict resolver (keep mine, take theirs, rename); bundle signature verification; post-import validation checklist runner
- Provenance: proposed
- Complexity: very-high
- Priority: P2
- Commercial potential: Reduces handover friction that stalls renewals and expansions; enterprise governance feature.
- Testing and validation: Export a configured instance with five modules, three workflows and two templates, import into a clean instance and resolve seeded conflicts, then verify functional parity and that a tampered bundle fails signature validation.

### U-047 - Module upgrade compatibility simulation

- Description: Before applying a platform or module upgrade, runs installed modules against the target version in an isolated harness: executes their declared test suites and recorded API usage traces and produces a compatibility report stating which modules pass, degrade or break, with links to required migration steps. Upgrade simulation across a plugin ecosystem is not established product behavior; dependency resolution provides version math only.
- User problem: Administrators discover module breakage only after upgrading production, then scramble to downgrade.
- Target user: Platform administrator; IT change manager; extension developer
- Dependencies: U-002; U-003; U-045; U-042
- Required components: isolated upgrade harness with parallel version runtimes; recorded API trace replayer; module test suite executor; compatibility report generator with severity classes; migration step links from publishers; gate integration into upgrade orchestration
- Provenance: proposed
- Complexity: very-high
- Priority: P2
- Commercial potential: De-risks the upgrade objection for self-hosted enterprises; premium operations feature.
- Testing and validation: Simulate an upgrade with three installed modules (one compatible, one using a removed API, one with failing tests) and verify the report classifies each correctly and gates a simulated production upgrade.

### U-048 - Feature flags with targeting rules

- Description: Platform feature flag service allowing features to be enabled per instance, organization, group or user with percentage rollouts, kill switches for quick disable, audit history of flag changes and SDK access for modules to define their own flags. Feature flag systems of this kind are standard practice in modern software delivery.
- User problem: Enabling a half-finished feature for one pilot team requires a deployment or a code branch.
- Target user: Product manager; platform administrator; extension developer; SRE team
- Dependencies: U-043; U-010
- Required components: flag registry with typed values; targeting rule evaluator (org, group, user, percent); kill switch with instant propagation; change audit log with actor; module-defined flag namespace; SDK evaluation clients
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in the base platform; supports controlled rollouts that reduce incident load.
- Testing and validation: Define flags with user targeting and a 20 percent rollout and verify deterministic assignment per user, kill switch propagation within seconds and audit entries for every change.

### U-049 - Theme customization with design tokens

- Description: Instance-wide theming built on a design token set (colors, typography, spacing, radii) with a live preview editor, light and dark variants, per-organization token overrides in multi-tenant deployments, and token compliance checks so module UIs adapt automatically. Design token systems are established practice in modern UI platforms.
- User problem: Every deployed instance looks identical, and custom styling breaks each release because it hacks CSS.
- Target user: Brand and design team; platform administrator; agency deploying for clients
- Dependencies: U-008; U-050
- Required components: token schema with semantic layers (primitive, semantic, component); live preview editor with contrast checking; light and dark variant pairs; per-organization token override store; token compliance linting for module UI; theme package export and import
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Branding is a procurement checkbox in agency and enterprise deals; included in professional tiers.
- Testing and validation: Apply a custom token set and verify UI surfaces including module-contributed panels restyle without CSS hacks, contrast warnings fire and the dark variant reaches parity across core screens.

### U-050 - White labeling

- Description: Removes or replaces platform branding across product UI, emails, generated report headers and delivery portals: custom logo, product name, custom domain, sender domain for email, favicon and legal pages, with per-tenant branding in multi-tenant deployments. White labeling of this scope is standard in B2B SaaS platforms.
- User problem: Consultancies reselling the platform cannot present it as their own product, blocking resale deals.
- Target user: Consultancy and reseller; enterprise with brand mandates; franchise operator
- Dependencies: U-049; U-042; T-042
- Required components: brand asset manager (logo, favicon, color anchors); custom domain provisioning with TLS automation; email sender domain with DKIM guidance; product name and string replacement layer; per-tenant brand store; brand compliance checklist on activation
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Reseller channel enabler; priced in partner and enterprise tiers because it monetizes resale.
- Testing and validation: Configure a fully branded tenant with custom domain and verify UI, emails, report headers and delivery links all carry the tenant brand, TLS issues automatically and no origin branding leaks in core flows.

