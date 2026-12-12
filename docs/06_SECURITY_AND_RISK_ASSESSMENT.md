# Deliverable 6: Security and Risk Assessment

Date: 2026-12-09 (Asia/Karachi). Status: design-time assessment for the GEO-OS research package. GEO-OS is planned, not built: everything in this document is a design commitment, a proposed control, or a proposed process unless explicitly labeled otherwise. This deliverable supports the owner's stated security target: no known critical or high severity unresolved vulnerabilities at production release, backed by a documented vulnerability management process.

## 1. Security objectives and honest scope statement

### 1.1 Security objectives

1. Protect tenant data (maps, layers, annotations, jobs) against unauthorized access by other tenants, including when tenants are competitors or governments holding each other's data.
2. Protect people data: field team locations must never become a silent surveillance feature.
3. Protect high-consequence datasets: sensitive infrastructure (utilities, energy, transport), private property records, and licensed government datasets.
4. Enforce tenant isolation as a hard architectural boundary, not a query filter habit.
5. Never parse untrusted geospatial files in the web tier; treat every upload as hostile input to a native parser.
6. Keep the plugin runtime from becoming the platform-wide privilege escalation path.
7. Meet the owner's release gate: zero known unresolved critical or high vulnerabilities at production release, with the vulnerability management process of Section 16 actually operating before that gate is claimed.
8. Make security auditable: if an action touches tenant data, an authorized auditor can later reconstruct who did what, when, and under which permission.

### 1.2 What this document is

- A threat model over the planned GEO-OS component set (Section 2), mapped against the OWASP Top 10 and OWASP API Security Top 10 (Sections 3 and 4) so controls trace to known attack classes.
- Proposed controls, policies, and cadences for the engineering plan (Sections 5 through 18).
- A record of real lessons already learned in the sister project (Section 9.2).

### 1.3 What this document is not

- It is not an audit result. No production GEO-OS code exists to audit; findings-based claims would be fabricated. It is not a certification or compliance claim: Section 17 names real standards only as future goals.
- It is not a guarantee. No complex application is completely invulnerable. GEO-OS will have vulnerabilities; some will be found by strangers before we find them. The realistic objective is a small, short-lived, quickly patched vulnerability population, full honesty about what is known, and the process discipline to keep the release gate meaningful.
- It does not cover physical security of offices, endpoint security of field devices beyond transport encryption, or legal advice. Compliance questions need counsel in each operating jurisdiction. Numbers marked "target" or "proposal" are policy proposals for approval, not measurements.

## 2. Threat model

### 2.1 Assets and trust boundaries

Primary assets: tenant geodata and schemas; credentials and session tokens; licensed imagery and its tile cache (a licensing liability, not just an asset); field team location traces; government datasets under usage agreements; platform secrets; audit trails.

Trust boundaries:

1. Browser (map canvas, admin UI) to API gateway: untrusted client, untrusted geometry payloads.
2. Platform to external tile/WMS/feature services: untrusted third-party responses, user-influenced URLs (the SSRF boundary).
3. Upload intake to job workers: untrusted files handed to native parsers (GDAL, PDAL, image decoders).
4. Plugin runtime to core platform: semi-trusted third-party code with declared capabilities.
5. Self-hosted deployment to customer infrastructure: platform code running on networks we do not control.
6. Backup and analytics pipelines to production data: secondary stores with different access patterns.

### 2.2 STRIDE mapping to GEO-OS components

| Component | Spoofing | Tampering | Repudiation | Info disclosure | Denial of service | Elevation of privilege |
|---|---|---|---|---|---|---|
| Map canvas (browser) | Stolen session tokens replayed as the user | DOM/DOM-XSS via feature attributes in popups; tampered GeoJSON in transit (mitigated by TLS) | User denies drawing or annotating (mitigated by audit log) | Cross-tenant layer leakage through mis-authorized layer endpoints | Malicious client hammering tile/feature endpoints | Not directly; browser holds no privileges beyond its session |
| Tile proxy | Forged upstream credentials | Cache poisoning (storing one tenant's licensed tiles under another's key) | Denial of tile fetch history | SSRF responses leaking internal services; licensed tiles served to unauthorized viewers | Unbounded fetch fan-out; expensive upstream quota exhaustion | Response headers/redirects smuggling requests past the allowlist |
| Upload pipeline | Fake sender identity on ingest webhooks | Malicious GeoTIFF/Shapefile/KMZ crafted to exploit parsers; zip-slip during archive extraction | Unclear origin of corrupted datasets | Path traversal leaking worker files; archive members overwriting data | Decompression bombs; millions-of-vertices geometries; parser hangs | Crafted files escaping a misconfigured parser sandbox |
| API gateway | Token theft, replay across tenants; confused deputy via legacy endpoints | Request smuggling or parameter pollution altering semantics | Missing audit on mutations | BOLA: object IDs enumerated across tenants; verbose errors leaking schema | Unrestricted resource consumption (giant BBOX, huge page sizes, bulk exports) | Function-level authz gaps (admin routes reachable with user tokens) |
| Job workers | Forged job messages injected into queues | Result poisoning (job writes into another tenant's bucket prefix) | No record of who enqueued what | Job payloads carrying other tenants' data into logs | Worker-pool starvation by expensive geometries | Deserialization of hostile payloads gaining code execution |
| Plugin runtime | Impersonated plugin identity in SDK calls | Plugins rewriting core state or other plugins' data | Plugin actions not attributable | Plugins reading tenant data beyond declared scope | Plugins consuming CPU, memory, network, or export quotas | Capability bypass: plugin escaping sandbox or invoking internal APIs directly |
| Database (PostgreSQL/PostGIS) | Stolen DB credentials from leaked secrets | Direct SQL tampering bypassing the app; supply-chain-tainted extension binaries | Shared superuser logins destroying attribution | Missing row level security; column-level data exfiltrated via aggregate endpoints | Expensive spatial queries (huge ST_Buffer/ST_Intersection) starving the instance | Over-privileged app roles; public schema defaults; extension install rights |
| Object storage | Stolen signing credentials | Public-write buckets; lifecycle rules deleting evidence | Anonymous uploads with no identity | Public-read buckets; signed URL over-sharing (long expiry, wildcard scope) | Bill-and-bandwidth exhaustion via signed URL abuse | Bucket policies granting the app role write access to audit or backup prefixes |

### 2.3 Geospatial abuse cases

1. Tile scraping of licensed imagery. A paying tenant or an outsider scripts the tile proxy to harvest licensed imagery tiles and re-host them, breaking the license and creating legal liability. Countermeasures: signed tile tokens bound to session and layer, per-tenant tile quotas, watermarking of licensed sources, anomaly detection on tile access patterns, license metadata recorded per dataset (Section 15.4).
2. SSRF via user-supplied tile/WMS URLs. "Add layer from URL" features are a classic SSRF door: the platform fetches attacker-chosen URLs from a trusted network. Countermeasures: no raw user URLs; a curated source allowlist; resolution pinning; private-range blocking; response caps (Section 7.6).
3. Malicious GeoTIFF and vector parses. Crafted files exploiting memory-safety bugs in GDAL, PDAL, or image decoders. Treat every parser as a native-code attack surface: isolate, cap, pin versions, subscribe to CVE feeds (Section 7.3).
4. Coordinate injection. Not SQL injection of numbers, but hostile content smuggled through coordinate metadata: CRS strings (proj4/WKT) parsed by native libraries, malicious XML entities in KML/GML, script payloads in feature attribute strings that later render in popups, and degenerate coordinates (NaN, extreme values) that corrupt downstream math or crash renderers. Countermeasures: strict CRS allowlists, schema-validated XML without external entities, attribute encoding at render time, coordinate range validation per CRS before persistence.
5. Oversized geometries. A single polygon with tens of millions of vertices, or a self-intersecting mega-ring, submitted to expensive PostGIS operations (buffering, intersection, topology builds) to starve workers and the database. Countermeasures: vertex and ring caps, complexity scoring at ingest, statement timeouts, queue isolation for heavy spatial jobs (Sections 7.1 and 11).
6. Plugin abuse. A marketplace plugin that exfiltrates layers it is invited to read, escalates via undocumented internal APIs, or turns its export rights into a bulk-copy channel. Countermeasures: capability declaration, signing, review, runtime permission enforcement, plugin-scoped audit records (Section 10.3).

## 3. OWASP Top 10 mapping

Reference baseline: OWASP Top 10 (2021 edition). Exposure is assessed against the planned architecture; mitigations become build requirements, not aspirations.

| OWASP item | GEO-OS exposure | Mitigation proposal |
|---|---|---|
| A01 Broken Access Control | Highest inherent exposure: multi-tenant objects (layers, exports, jobs) addressed by IDs; public share links; plugin data access | Deny-by-default authz middleware; per-tenant Postgres RLS (Section 6.3); server-side ownership checks on every object access; authz regression test suite; share links with scope, expiry, and revocation |
| A02 Cryptographic Failures | Field locations, property data, government datasets in transit and at rest; session tokens; password storage | TLS 1.2+ everywhere (1.3 preferred); at-rest encryption for DB and object storage (Section 13); Argon2id password hashing; no home-made crypto |
| A03 Injection | SQL via dynamic spatial queries; CRS/WKT strings into native parsers; XML/KML entity injection; XSS in popups | Parameterized queries only; PostGIS-safe query builders (Section 8.1); XML parsed with external entities disabled; output encoding plus strict CSP (Section 8.2) |
| A04 Insecure Design | Novel surfaces: tile proxy, plugin runtime, publish gates; surveillance-adjacent features (location history) | This threat model; design reviews for every new trust boundary; privacy-by-design rules for tracking (Section 15.1); approval gates before high-risk features ship |
| A05 Security Misconfiguration | Many services (gateway, workers, DB, storage, proxy); self-hosted installs configured by customers | Hardened defaults; configuration as code with review; prod-vs-dev config separation; self-hosted install checklist and readiness scan; periodic config drift audit |
| A06 Vulnerable and Outdated Components | GDAL/PDAL/proj/native decoders; JS map libraries; every OS package in worker images | Version pinning with documented upgrade runbooks; SCA scanning in CI (Section 10.1); CVE watch on the geospatial stack specifically; fail builds on unresolved critical/high |
| A07 Identification and Authentication Failures | Credential stuffing against a professional SaaS; weak service account keys; missing MFA on admin paths | Breach-list password checks; MFA (TOTP first) encouraged, required proposal for admin roles; session rotation and invalidation (Section 5); throttled auth endpoints |
| A08 Software and Data Integrity Failures | Plugin marketplace supply chain; CI producing signed artifacts; unsigned dataset imports | Plugin signing and review (Section 10.3); signed releases; SBOM per release; integrity checks on job queues and imports |
| A09 Security Logging and Monitoring Failures | Distributed components can each log partially; authz denials easy to miss | Central append-only audit trail (Section 12); alerting on authz denial spikes, export anomalies, tile scraping patterns; audit coverage tests per endpoint |
| A10 Server-Side Request Forgery | Tile proxy fetching user-influenced tile/WMS/XYZ URLs from inside the network | The single highest-rated geospatial-specific risk; full control set in Section 7.6 and API7 mapping in Section 4 |

## 4. OWASP API Security Top 10 mapping

Reference baseline: OWASP API Security Top 10 (2023 edition). The gateway is where most of these become enforceable.

| API item | GEO-OS exposure | Mitigation proposal |
|---|---|---|
| API1 BOLA | Every object-ID endpoint (layers, features, exports, jobs, share tokens, field traces); IDs are sequential and guessable | Server-side authorization per object, per request; UUID public identifiers; cross-tenant access tests in CI; RLS as the backstop |
| API2 Broken Authentication | Token theft on long-lived sessions; weak API keys for integrations; field devices with embedded credentials | Short-lived access tokens with rotation; scoped API keys with rotation and revocation; device keybinding for field clients; anomaly detection on token use |
| API3 Broken Object Property Level Authorization | Feature attributes differ in sensitivity per column (owner names, parcel values); over-serialized admin fields in shared payloads | Response schema allowlists per role; column-level ABAC (Section 6.2); serialization unit tests asserting sensitive fields are absent |
| API4 Unrestricted Resource Consumption | Giant geometries, huge BBOX queries, bulk exports, tile fan-out, oversized uploads | Default pagination and field limits; upload size caps; export quotas per tenant; statement timeouts; queue-based heavy jobs with cost estimation (Section 11) |
| API5 Broken Function Level Authorization | Admin and internal endpoints exposed behind the same gateway; role checks forgotten on new routes | Route-level role metadata enforced centrally; admin surface on separate scope; endpoint inventory review per release |
| API6 Unrestricted Access to Sensitive Business Flows | Bulk exports, public publish, invitation spam, tile mirror abuse | Export approval gates; publish approval workflow (Section 6.4); invitation rate limits; step-up verification for high-consequence flows |
| API7 SSRF | The tile/WMS fetch path (Section 2.3 case 2) | Allowlisted source registry; no raw user URLs; egress proxy with deny-by-default policy; response size and content-type caps (Section 7.6) |
| API8 Security Misconfiguration | Verbose errors, permissive CORS, debug endpoints, GraphQL introspection in prod | Minimal error payloads with correlation IDs; strict CORS per origin allowlist; config review gates; no debug surface in prod images |
| API9 Improper Inventory Management | API versions drifting; forgotten internal endpoints; self-hosted versions lagging | Endpoint inventory generated from route metadata; deprecation policy; versioned API docs; self-hosted version support matrix |
| API10 Unsafe Consumption of APIs | Third-party tile/feature/geocoding responses treated as trusted and cached; upstream compromise poisoning caches | Validate upstream responses against schemas before caching; sanitize upstream strings; cache keys scoped per tenant; quarantine anomalous upstream payloads |

## 5. Authentication and session security

### 5.1 Password policy (proposal)

- Minimum length 12 characters; checked against known-breached password lists; no composition rules or forced periodic rotation, consistent with NIST SP 800-63B guidance; rotation on evidence of compromise.
- Argon2id hashing with per-password salt and tuned cost parameters; upgrade legacy hashes transparently at next login.
- Rate limiting and temporary lockout on repeated failures per account and per source; notification to the account owner on new device sign-in.

### 5.2 MFA (proposal)

- TOTP first: lowest operational friction, no phone-number dependency. Enablement encouraged for all users; required for platform admin, tenant admin, and any role that can approve exports or publish publicly (this requirement needs owner approval).
- WebAuthn/passkeys as the follow-up factor; SMS considered only as a last resort given SIM-swap risk, and explicitly not for admin roles.
- Encrypted recovery codes, single use, generated at enrollment; MFA reset requires a human-reviewed workflow, never a self-service email link alone.

### 5.3 Session management (proposal)

- Short-lived access tokens (minutes) plus rotating refresh tokens (days); refresh rotation with reuse detection that invalidates the whole session family on replay.
- Absolute session lifetime and idle timeout, tiered by role (admin sessions shorter).
- Rotation on any privilege or tenant-context change; server-side session revocation list so logout, admin kill, and credential rotation actually invalidate tokens.
- Cookie attributes: Secure, HttpOnly, SameSite=Lax for the browser session; separate token type for API clients (Section 8.3 for CSRF interactions).

### 5.4 Federated identity for enterprise

- OAuth 2.0 / OIDC for SaaS integrations and enterprise SSO; SAML 2.0 for enterprise IdPs that require it. Both terminate in the same local identity model with tenant-scoped provisioning (SCIM later, proposal).
- Enforce IdP policy mappings: MFA claims honored, group-to-role mapping reviewed by tenant admins, JIT provisioning limited to pre-approved domains.
- No silent account linking: linking an external identity to an existing account requires an authenticated session or a verified email challenge.

### 5.5 Service accounts

- Machine identities for integrations, field sync, and internal services: least-privilege scopes, no interactive login, separate secret per consumer, mandatory rotation cadence and revocation on project end.
- Internal service-to-service authentication uses a workload identity mechanism (mTLS or short-lived platform-issued tokens, proposal), not shared static keys.

## 6. Authorization

### 6.1 RBAC baseline (proposal)

- Platform roles: platform admin, support agent (read-limited), tenant admin, project manager, editor, viewer, field agent. Permissions attached to roles, roles attached per tenant and per project; no user is ever granted raw object IDs without a role path.
- Deny by default at the gateway middleware layer; roles are evaluated centrally so an endpoint cannot ship with a forgotten check.
- Tenant admin manages users and roles within the tenant only; platform staff access to tenant data is itself logged, gated, and ideally time-boxed (break-glass with dual approval, proposal).

### 6.2 Attribute-based access control for datasets (proposal)

Datasets need finer control than roles: a parcel layer may be visible to all editors, but owner names restricted, or one geometry visible to one survey crew.

- Row-level: dataset rules such as "crew_id = user.crew" evaluated server-side, never trusted from the client.
- Column-level: sensitive attribute groups hidden at serialization for roles lacking the attribute grant (ties to API3).
- Geometry-level: spatial predicates (feature intersects an access polygon) enforced via generated per-user view queries; accept the performance cost only on datasets that request it, and cache compiled rules.
- Rules are first-class versioned objects: editable only by tenant admins, evaluated in one engine, tested in CI with fixture datasets.

### 6.3 Tenant isolation with Postgres row level security

- Every tenant-owned table carries tenant_id; RLS policies enforce "tenant_id = current_setting('app.tenant_id')" with the app setting it per request from the verified session, never from client input.
- The application connects with a non-superuser role; RLS cannot be bypassed by application bugs that only forget a WHERE clause. Platform staff and jobs use explicitly separate roles with their own logging.
- Isolation is tested adversarially in CI: cross-tenant access attempts are a permanent test suite, not a one-time review. Self-hosted single-tenant installs run the same schema with a fixed tenant binding.

### 6.4 Publish, share, and export approval gates (proposal)

- Publishing a layer to the public gallery or an anonymous share link requires an approval step by a second authorized user (two-person rule) for tenants that enable it, plus watermarking and revocable, expiring links.
- Bulk exports above a size threshold require approval and generate an audit record listing requester, approver, dataset, extent, and purpose field.
- License-aware gates: datasets with restricted licenses (Section 15.4) cannot enter public share flows at all; the gate is enforced in code, not by policy text alone.

## 7. Secure file and data processing

### 7.1 Upload validation

- Validate content by magic bytes (file signature), never by extension or client-declared MIME; verify the signature matches the declared geospatial format before dispatching to a parser.
- Hard caps per format (proposal): upload size, file count per archive, layer count, feature count, and vertex count per geometry; rejections are explicit and explain which cap was hit.
- Metadata-only pre-scan where possible: parse structure headers first, refuse files whose declared structure already exceeds budgets.
- Coordinate range validation per declared CRS: reject NaN, infinite, and out-of-domain coordinates before anything is persisted (Section 2.3 case 4).

### 7.2 Upload path

- Uploads land in object storage via short-lived signed URLs; the web tier never writes user bytes to local disk.
- Intake is asynchronous: the API enqueues a job; workers parse, validate, and only then register a dataset. Users see a processing state, not a silent failure.

### 7.3 Parser isolation in workers

- All native parsing (GDAL, PDAL, raster decoders) happens in worker containers separate from the web tier, with: no network egress by default, read-only filesystem except a scratch mount, CPU, memory, and wall-clock caps, and one file per worker invocation.
- Crash isolation: a segfaulting parser costs one worker container, not the service. Workers run under seccomp-restricted profiles (proposal) and are restarted automatically.
- Treat parser CVEs as security incidents, not quality issues: subscribe to GDAL/PDAL/security feeds and patch under the Section 16 SLAs.

### 7.4 GDAL/PDAL hygiene

- Pin exact versions of GDAL, PDAL, proj, and all native decoders; record them in the SBOM (Section 10.4); upgrade via a reviewed runbook, never as a side effect of other work.
- Build drivers minimally: disable format drivers that the product does not ingest; fewer parsers means a smaller attack surface.

### 7.5 Archive extraction: zip-slip and decompression bombs

- Shapefile zips, KMZ, and similar containers are extracted only inside worker sandboxes; extraction joins are normalized and verified to remain inside the target directory; absolute paths and parent traversal (..) members are rejected outright.
- Caps on archive member count, total uncompressed size, and compression ratio (bomb detection); nested archives are either rejected or extracted under the same budgets.
- Extraction never preserves archive-set permissions or symlinks; symlink members are rejected.

### 7.6 Tile and WMS proxy SSRF defenses

- No raw user-supplied URLs. Users select from a curated source registry (admin-managed allowlist entries with pinned URL templates and credential slots); the proxy composes requests from validated parameters only.
- Before fetching: resolve DNS and verify every resolved address against the allowlist and against a blocklist of private, link-local, loopback, and metadata ranges (including cloud metadata endpoints); re-verify on redirects, and do not follow redirects to off-registry hosts.
- Response controls: size cap per response and per session, content-type allowlist (image tiles and declared service payloads only), strict timeouts, and no parsing of upstream HTML or scripts.
- Egress isolation: the proxy runs in a dedicated egress-restricted network zone; nothing else in the platform can reach arbitrary external hosts on its behalf. Cache keys are tenant-scoped so one tenant can never read another's cached upstream responses.

## 8. Injection and client attacks

### 8.1 SQL injection

- Parameterized queries everywhere; no string concatenation of user values into SQL, including for spatial predicates. Dynamic SQL fragments (sorting, rule-based views) come from server-side allowlists, never from client tokens.
- WKT, GeoJSON, and CRS strings are passed as bind parameters or validated against strict parsers before any query builder touches them; the query builder is PostGIS-safe by construction and covered by injection-focused tests (classic payloads plus spatial-specific cases).
- CI includes a static analysis rule banning raw query string construction outside a reviewed escape-hatch module (proposal), and the ORM's raw-query usage is audited per release.

### 8.2 Cross-site scripting

- Feature attribute values (the classic popup payload) are treated as untrusted data: rendered through text nodes or attribute-encoded templates, never as raw HTML. Rich text fields, if any, are sanitized server-side with an allowlist sanitizer before storage.
- Content Security Policy: no inline script, script-src pinned to self plus hashed build assets; CSP violations reported and monitored. Map library style/layer JSON validated before client application.
- Client-side rendering of user geometry labels follows the same encoding rules; SVG symbolization inputs are schema-validated.

### 8.3 CSRF

- Browser session flows use SameSite cookies plus a CSRF token (double-submit or synchronizer pattern) on state-changing requests; bearer-token API clients are structurally immune but must never be exposed to the browser.
- Cross-origin state changes also validate Origin; CORS is a strict origin allowlist and is not relied upon as the sole CSRF defense.

### 8.4 Insecure deserialization avoidance

- No native object deserialization of untrusted data anywhere: no language-native serializers (pickle-style mechanisms and their equivalents) on user-influenced bytes; job queues carry schema-validated JSON with size and depth caps.
- Signed integrity envelopes for internal job messages where tampering would be high-impact; verification keys are separate from signing keys per environment.
- Cache and session stores treat stored payloads as data, not code; templates are never built from user strings.

## 9. Secrets management

### 9.1 Environment separation (proposal)

- Three isolated environments (development, staging, production) with separate credentials, separate encryption keys, and separate third-party accounts; no production secret or production data copy is ever valid in development.
- Staging uses production-shaped infrastructure but masked or synthetic data; government or client production datasets never leave production without an approved, logged, minimized extract.

### 9.2 No secrets in git (real lesson recorded)

- The sister project in this research package (Earth Commons) scrubbed a credentials file from git history before push. Recorded as a real, verified lesson: it proves both that the risk is concrete and that pre-push scanning catches it. GEO-OS adopts the same discipline from day one: pre-commit and CI secret scanning, push-time gating, and a rule that any secret that touches git history is treated as compromised and rotated, regardless of whether the push completed.
- .env files are git-ignored by template; example files contain placeholder values only.

### 9.3 Production secret storage (proposal)

- Managed KMS or vault service (cloud KMS in SaaS; HashiCorp Vault or equivalent documented as the self-hosted option) as the single source of runtime secrets; envelope encryption for stored data keys.
- Short-lived credentials preferred (auto-rotating DB credentials, STS-style temporary cloud credentials); long-lived static keys only where a third party forces it, with tracked rotation.
- Access to production secrets requires role-based vault policies with audit logging; break-glass access is dual-approved and time-boxed.

### 9.4 Rotation policy (proposal, for approval)

| Secret type | Rotation cadence | Event-driven triggers |
|---|---|---|
| Database credentials | 90 days | Suspected exposure, staff departure with access |
| API keys (outbound integrations) | 90 days | Any indicator of exposure |
| Session/token signing keys | 12 months | Key ceremony issues, suspected compromise |
| TLS certificates | Per certificate lifetime, automated renewal | Revocation events |
| Service account secrets | 180 days | Project end, consumer change |
| Encryption data keys | Per KMS policy | Root key rotation events |

## 10. Supply chain

### 10.1 Dependency scanning

- Software composition analysis in CI on every build: known-vulnerability databases checked for all application, native, and container dependencies; builds fail on unresolved critical/high findings per Section 16 policy (proposal).
- Automated dependency update proposals on a weekly cadence, reviewed and tested; lockfiles committed and immutable in the build pipeline.

### 10.2 Build integrity

- Pinned toolchains and reproducible build settings where practical; artifacts are signed; only signed artifacts deploy to production (proposal).
- Third-party actions and base images are pinned by digest, sourced from maintained publishers, and reviewed before adoption.

### 10.3 Plugin signing and marketplace review (proposal)

- Every marketplace plugin is signed by its publisher; platform verifies signatures and manifests at install time and records the signature state in the audit trail.
- Review pipeline: automated static analysis, declared-capability validation (network, data read, data write, export), permission prompts to installing tenant admins, and a human review track for plugins requesting broad capabilities or first publication.
- Runtime enforcement: plugins receive only the capabilities they declared; capability denials are logged; plugins can be remotely disabled by platform staff with a tenant-visible notice.
- No sideloading of unsigned plugins outside a documented development mode that is disabled by default and clearly flagged.

### 10.4 SBOM

- An SBOM (CycloneDX or SPDX format) is generated per release, covering application dependencies, native libraries (GDAL, PDAL, proj), and container layers; SBOMs are retained so that a future CVE can be mapped to affected deployed versions quickly, including for self-hosted customers.

## 11. Rate limiting and abuse controls

- Layered limits (proposal): per API key, per user, per tenant, per IP, and per endpoint class (auth, tiles, features, exports, uploads), with the tightest applicable limit winning.
- Token-bucket style enforcement at the gateway with standardized rate-limit response headers so legitimate integrations can adapt; 429 responses include a retry hint, never a silent drop.
- Export quotas: per-tenant monthly cell/feature/area budgets, concurrent export caps, and mandatory queuing for large exports with cost estimation before execution (Section 6.4 for the approval gate).
- Tile endpoint limits: per-session tile request ceilings and anomaly detection for scraping patterns (Section 2.3 case 1); licensed sources get stricter ceilings and watermarking.
- Auth endpoints: aggressive throttling plus progressive backoff; abusive sources face challenge mechanisms (proof-of-work or CAPTCHA, proposal) before hard blocks.
- Heavy spatial operations route through job queues with per-tenant concurrency caps so interactive traffic cannot be starved by batch abuse.

## 12. Audit logging

### 12.1 Trail design (proposal)

- Central append-only audit trail: application code emits events; the pipeline writes to append-only storage (insert-only database tables or WORM object storage with retention lock); no application role holds update or delete rights on the trail.
- Every event carries: timestamp (UTC), actor identity and auth context (user, service account, or plugin), tenant, action, object type and identifier, source context, correlation ID, and outcome (allowed or denied).
- Integrity: periodic hash-chaining or external notarization of the trail (proposal); export copies for incident investigations.

### 12.2 What is logged

- Authentication: sign-in success/failure, MFA enrollment and challenges, token refresh anomalies, session revocation.
- Authorization: all denied requests (sampled or full for sensitive endpoints), role and permission changes.
- Data lifecycle: dataset create/import/delete, publish, share-link creation and revocation, and every export with dataset, extent, and approver.
- Platform operations: plugin install/enable/disable, configuration changes, secret access events (from the vault), staff access to tenant data.
- Privacy-relevant: access to field team location traces (who queried whose history and for what period) is itself an auditable event.

### 12.3 Retention and privacy boundaries (proposal)

- Security-relevant audit events: 12 months hot, then archived to immutable storage until the retention policy (needs owner approval, 24 to 36 months proposed) expires.
- Logs are personal data too: user identifiers are referenced by stable IDs; coordinates, tokens, passwords, and full payloads are never logged verbatim; redaction happens at emit time, not by later cleanup.
- Access to audit data is role-gated and itself audited; tenants can request their own tenant-scoped audit extracts (self-hosted customers own their trails entirely).

## 13. Encryption

### 13.1 In transit

- TLS 1.2 minimum, 1.3 preferred, modern cipher suites only, HSTS with preload on the SaaS domains, certificates automated.
- Internal service-to-service traffic inside the SaaS runs on private networking with mTLS or platform-issued short-lived credentials (proposal); self-hosted documentation specifies the same expectation.
- No cleartext exceptions for "internal only" hops; the threat model assumes network-adjacent compromise.

### 13.2 At rest

- Database: encryption at rest (managed TDE or encrypted volumes) plus encrypted backups; object storage: server-side encryption on every bucket with no public-unencrypted exception path.
- Field team location traces and other restricted-tier data are candidates for application-layer (field-level) encryption so that database operators do not read them casually (proposal; costs and query trade-offs to be evaluated).

### 13.3 Key management (proposal)

- Keys live in KMS/vault, never in application images or config files; hierarchical design (root/KEK in KMS, data keys envelope-encrypted and rotated annually or on event).
- Separation of duties: the humans who can rotate keys are not the humans who approve their own access; all key usage is logged by the KMS.
- Self-hosted: documented KMS integration options including customer-managed keys for enterprise buyers, with an honest statement of what the platform can and cannot protect in customer-run infrastructure.

## 14. Backup, restore and disaster recovery

### 14.1 Targets (all labeled as targets, for approval, not measurements)

| Data class | RPO target | RTO target | Mechanism proposal |
|---|---|---|---|
| Primary SaaS database | 15 minutes (PITR via WAL) | 4 hours | Continuous archiving, point-in-time restore, warm standby |
| Object storage (datasets, tiles, exports) | 24 hours | 8 hours | Versioned buckets, cross-region replication for restricted tiers |
| Audit trail | 5 minutes | 8 hours | Append-only dual write plus WORM copy |
| Self-hosted deployments | Per customer runbook | Per customer runbook | Documented tooling; platform provides the procedures, customer operates them |

### 14.2 Restore testing (proposal)

- Monthly automated restore of a sampled database snapshot into an isolated environment with automated consistency checks; quarterly full DR drill rehearsing the documented runbook end to end, with results recorded as evidence (this also feeds Section 17 readiness).
- Restore tests measure actual RTO against the target table above; misses are tracked as risks, not explained away.

### 14.3 Geo-redundancy and protection of backups

- Cross-region backup copies for the SaaS (proposal): region choice is also a data sovereignty decision (Section 15.3); government tenants may contractually require in-region or in-country retention.
- Backups are encrypted, access-restricted by a separate role from production operators, and protected by deletion windows or object-lock immutability so a compromised production credential cannot destroy recovery paths.
- Documented, tested data deletion propagates to backups via expiry (Section 15.5); immutability windows are sized to be useful for recovery while respecting legal deletion timelines.

## 15. Geospatial-specific privacy

### 15.1 Field team location privacy (proposal)

- Tracking is opt-in per person, with a persistent visible indicator whenever location reporting is active; a worker can always see what the system holds about them.
- Granularity modes: live coarse location for dispatch, precise track recording only during explicit shift or task windows; no silent background collection.
- Aggregation options for reporting (presence by area and time bucket) instead of raw traces wherever the use case allows; trace retention is short by default (proposal: 30 to 90 days) unless a tenant documents a lawful reason and accepts the audit visibility of that choice.
- Purpose limitation: location history features are access-gated, their access is audited (Section 12.2), and they are never exposed to plugins without a specific declared capability plus tenant-admin approval.

### 15.2 Sensitive infrastructure and data classification tiers (proposal)

| Tier | Examples | Baseline controls |
|---|---|---|
| Public | Open basemaps, published maps | Integrity and license controls |
| Internal | Working projects, internal annotations | Tenant authz, audit |
| Confidential | Private property records, commercial site plans | ABAC, export approval, watermarking |
| Restricted | Utility substations, energy and water control sites, government security-relevant layers, precise field traces | Need-to-know grants, two-person export approval, no public share path, possibly field-level encryption, tightened audit review |

- Infrastructure listing risk is real: a platform that makes it easy to assemble authoritative maps of critical sites can itself become reconnaissance tooling. Restricted-tier datasets therefore get friction by design: smaller default extent previews, precision reduction options (deliberate coordinate generalization), and no bulk anonymous access.
- Government dataset handling: usage terms flow with the dataset as machine-readable metadata; export and share flows read that metadata and block forbidden paths (Section 6.4); deployments for government clients may require in-country hosting, which the self-hosted option addresses (Section 15.3).

### 15.3 Data sovereignty

- Region pinning per tenant (proposal): a tenant's data stays in its contracted region; replication exceptions are explicit and approved. Self-hosted deployments exist precisely for clients whose data cannot leave their jurisdiction.

### 15.4 Licensing and provenance records

- Every dataset records provenance: source, provider, license or agreement, acquisition date, and restrictions, stored as metadata that travels with exports.
- Licensed imagery and restricted government layers carry license flags enforced in code: no public share, no export without approval, tile access watermarked and rate-limited (Section 2.3 case 1).
- Derivative datasets inherit and record their lineage so an auditor can trace a published map back to its licensed sources.

### 15.5 Right to be forgotten for location traces

- Deletion requests against personal location data follow a documented workflow: identify the person's traces, delete from the primary store, invalidate derived artifacts (aggregates, caches, report snapshots), and flag backup expiry so traces age out of backups within the documented window (Section 14.3).
- Honest limits stated to requesters: backups are immutable for the window; the commitment is deletion from live systems plus time-bound expiry, as documented.
- Third-party propagation: if a tenant shared or exported traces containing the person, the platform surfaces that fact to the tenant admin with the deletion record; the platform cannot un-share what a tenant already exported, and says so.

## 16. Vulnerability management process (policy proposals, for approval)

### 16.1 Scan cadence (proposal)

| Scan | Cadence | Blocking? |
|---|---|---|
| Secret scanning | Pre-commit and CI on every push | Yes |
| SAST | Every pull request | Yes for new critical/high |
| SCA (dependencies and images) | Every build, plus daily re-scan | Yes per Section 10.1 |
| DAST | Weekly on staging | Report, triaged |
| IaC and configuration scan | Every infrastructure change | Yes for misconfigurations |
| Parser CVE watch | Continuous (feeds) | Patch per SLA |

### 16.2 Severity SLAs (policy proposals, for approval)

- Critical: mitigation or fix within 24 to 48 hours of confirmation; incident process if exploited or externally known.
- High: 7 days to fix release.
- Medium: 30 days.
- Low: 90 days or documented risk acceptance by the owner.
- The release gate is defined against this scale: production release requires zero known unresolved critical/high findings, verified against the scan cadence above. If a finding is risk-accepted rather than fixed, that decision is written down, signed by the owner, and revisited quarterly.

### 16.3 Patch release discipline (proposal)

- Security patches ship independently of the feature calendar; supported self-hosted versions receive backported patches with clear upgrade notes.
- Release notes carry security impact statements and CVE references where applicable; a coordinated disclosure policy and a security contact (security.txt) are published before the first public release.

### 16.4 Penetration test plan (proposal)

- One independent third-party penetration test before the first production release, scoped to: authentication and session, cross-tenant authorization, upload pipeline and parsers, tile proxy and SSRF, plugin runtime, export and publish gates, and the self-hosted install path.
- Findings feed the Section 16.2 SLAs; a retest of remediated criticals/highs precedes the release gate.
- Recurrence: annually, and after any major architectural change (new plugin model, new deployment mode, new data tier).

## 17. Compliance considerations (qualitative, no certification claims)

- GDPR principles as design inputs (for EU-relevant processing): lawfulness and consent where location tracking is involved, purpose limitation (Section 15.1), data minimization, accuracy, storage limitation (trace retention), integrity and confidentiality (this document), and accountability (audit trail and records of processing). A DPIA is proposed before enabling field tracking in any tenant.
- Data subject rights workflows (access, erasure, portability) map to Sections 15.5 and 12; processor obligations flow into tenant contracts.
- SOC 2 style control areas (security, availability, confidentiality, processing integrity, privacy) are treated as future goals: the control proposals in this document are written to be mappable to such criteria when an audit readiness effort is funded. No audit has been performed; no attestation exists or is claimed.
- ISO 27001 is named only as a possible long-term goal. Government clients may impose additional regimes depending on jurisdiction; those are engagement-specific and require counsel. Nothing here is legal advice.

## 18. Security testing requirements per release and per phase (proposal)

Phase names follow the program roadmap; requirements attach to gates, whatever the final phase numbering.

| Phase | Gate | Security testing requirements |
|---|---|---|
| Phase 0: research and planning | Approval to build | This document reviewed by owner; threat model baseline committed; vulnerability management process drafted (Section 16); secret-scan tooling chosen |
| Phase 1: foundation build | Core services runnable | Unit and integration tests for authn/authz; authz regression suite created; SAST/SCA/secret scanning blocking in CI; parser isolation prototype verified (crash containment tested); STRIDE review per new component |
| Phase 2: multi-tenant beta | First external tenants | RLS isolation tests adversarial and passing; DAST weekly live; rate limiting verified under load test; audit trail completeness test per mutation endpoint; beta tenants under explicit security reporting terms |
| Phase 3: enterprise and self-hosted | Enterprise pilots | OIDC/SAML conformance tested against two real IdPs; MFA enforcement verified for admin roles; self-hosted install readiness scan; secrets vault integration audited; export and publish gates penetration-tested internally |
| Phase 4: production GA | Public release | Owner's gate: zero known unresolved critical/high per Section 16.2; independent penetration test completed and remediated with retest; full DR drill executed with measured RTO; SBOM and disclosure policy published; plugin review pipeline live |

### 18.1 Per-release checklist (proposal)

1. Full authz regression suite green (cross-tenant, role matrix, ABAC fixtures).
2. SAST, SCA, secret, and configuration scans clean or risk-accepted in writing.
3. Parser stack diff reviewed for version changes; CVE watch clear.
4. Rate limit and export quota configuration verified against the approved policy.
5. Audit coverage check: every new mutation endpoint emits audit events.
6. Error payload review: no schema or path leakage in new endpoints.
7. Release notes include a security impact statement.

### 18.2 Standing honesty note

Every control above is a proposal until the owner approves it and a test until it is executed. The phase gates are the mechanism that converts this document from intent into evidence. GEO-OS will never be invulnerable; it can be honestly measured, quickly patched, and truthfully reported. Initial version 2026-12-09; records the Earth Commons pre-push secret scrub as a real lesson; all policies marked as proposals pending owner approval.
