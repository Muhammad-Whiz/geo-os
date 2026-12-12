# Department S: Enterprise Management

45 features (target 45).

### S-001 - Organization and Tenancy Management

- Description: Creates and manages isolated organizations with their own members, workspaces, configuration and billing identity, mirroring multi-tenant organization models in ArcGIS Enterprise portals and SaaS platforms such as Nextcloud. Supports organization settings inheritance, sub-organization hierarchies for agencies with regional offices, and organization-scoped identifiers for every resource. Deleting an organization requires a two-step confirmation with data export.
- User problem: Large agencies and companies need hard isolation between business units that share one deployment but must not see each other's data.
- Target user: Enterprise IT administrators, platform owners, agency CIO staff
- Dependencies: PostgreSQL; OIDC; S-004; S-015
- Required components: tenancy service; org hierarchy model; org settings store; deletion workflow
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Platform foundation; enterprise contracts are sold per organization with minimum seat counts.
- Testing and validation: Create two organizations with overlapping usernames and verify full isolation of members, workspaces and settings; test sub-organization inheritance and the deletion confirmation flow.

### S-002 - Workspace Management

- Description: Workspaces are collaborative project containers holding datasets, maps, workflows, notebooks and settings, with membership, storage accounting and per-workspace configuration. Creation, renaming, transfer between owners and workspace-level access are managed centrally, following the project space patterns of ArcGIS Online groups and Nextcloud shares. Workspaces are the unit for quotas, cost attribution and approval policies.
- User problem: Project data scattered across personal accounts cannot be governed, transferred or costed when staff change roles.
- Target user: GIS managers, project leads, enterprise IT administrators
- Dependencies: S-001; S-004; S-018
- Required components: workspace service; membership manager; storage accounting; transfer workflow
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Platform foundation; workspace count and storage are billable dimensions.
- Testing and validation: Create a workspace, add members with different roles, transfer ownership and verify storage accounting matches uploaded dataset sizes.

### S-003 - Teams and Group Management

- Description: Named groups collect users for access grants, notification targeting and approval routing, with nested groups and synchronization from external identity providers. Groups can be owned by designated group managers rather than central admins, following ArcGIS Enterprise group and GitLab group patterns. Group membership changes are audited.
- User problem: Granting access per user does not scale, and directory group structures get re-created inconsistently inside every tool.
- Target user: GIS managers, team leads, IT administrators
- Dependencies: S-001; S-010; S-020
- Required components: group service; nested membership model; directory sync adapter; group ownership roles
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Included with every tier; group count above plan limits is a mild upsell.
- Testing and validation: Map an external directory group to a platform group, add a member in the directory and verify the membership and audit entry appear after the next sync.

### S-004 - Role-Based Access Control

- Description: Roles bundle permissions across resources such as layers, workflows, services and admin functions, and users hold roles per workspace or organization. Built-in roles cover viewer, editor, publisher and administrator with documented permission sets, in the pattern of GeoServer security layers and ArcGIS portal roles. All permission checks are centralized in one policy service so behavior is identical across modules.
- User problem: Without a single consistent permission model, each module invents its own access rules and audits become impossible.
- Target user: Security officers, GIS managers, IT administrators
- Dependencies: S-001; S-002; S-003
- Required components: policy decision service; role registry; permission catalog; policy cache
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Platform foundation; included, but granular enterprise controls beyond built-ins are higher tier.
- Testing and validation: Grant viewer and publisher roles to two users in one workspace and verify each against a defined permission matrix of allowed and denied actions.

### S-005 - Custom Roles and Permission Matrix

- Description: Administrators compose custom roles by selecting permissions from the full catalog, previewing effective access per resource type and cloning built-in roles as starting points. The permission matrix editor shows explicit allow and deny combinations and warns on dead-end roles that cannot reach any resource. Changes are versioned and take effect on next policy evaluation without redeploy.
- User problem: Built-in roles never match real structures such as contractor-who-can-edit-but-not-export, forcing dangerous over-grants.
- Target user: Security officers, enterprise IT administrators, GIS managers
- Dependencies: S-004; S-020
- Required components: role editor UI; permission matrix model; effective access preview; role version history
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Enterprise tier feature; a standard line item in security reviews of large tenders.
- Testing and validation: Create a custom role excluding export permission, assign it and verify export endpoints return forbidden while edit actions succeed.

### S-006 - Row-Level Security with Geometry Predicates

- Description: Attribute-based rules restrict which rows of a dataset a user may read or edit, extending predicate-based row level security with spatial conditions such as within-region-of-responsibility polygons. Rules compose from user attributes, group membership and geometry relationships, implemented on PostgreSQL row security with a spatial policy compiler. Applies to tables served through the platform's PostGIS stores.
- User problem: Regional contractors must edit only their own jurisdiction's assets, and today that is enforced by splitting datasets into copies.
- Target user: Security officers, GIS managers, utility and government data stewards
- Dependencies: PostgreSQL RLS; PostGIS; S-004
- Required components: spatial policy compiler; predicate generator; rule validator; policy test harness
- Provenance: hybrid
- Complexity: high
- Priority: P1
- Commercial potential: Enterprise tier; utilities and governments pay to avoid data duplication and its sync costs.
- Testing and validation: Apply a jurisdiction polygon rule to a shared asset table and verify users see exactly the rows whose geometry falls in their polygon, including shared boundary edge cases.

### S-007 - Column-Level Security and Field Masking

- Description: Grants and masks at column granularity: sensitive fields such as owner names or exact coordinates can be hidden, redacted or degraded in precision per role, for example truncating coordinates to a grid cell before exposure. Built on PostgreSQL column privileges and view-based masking with dynamic redaction rules. Masking applies consistently across maps, exports and API responses.
- User problem: Dataset sharing is blocked entirely because some fields are confidential, although consumers only need the non-sensitive columns.
- Target user: Security officers, data stewards, open data publishers
- Dependencies: PostgreSQL; S-004; S-006
- Required components: column policy engine; precision degradation functions; masking view generator; API response filter
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: Enterprise tier; open data portals and statistical agencies are typical buyers.
- Testing and validation: Mask a coordinate column to 3 decimal places for a role and verify map rendering, service API responses and exports all return degraded values consistently.

### S-008 - SAML 2.0 Single Sign-On

- Description: Federates authentication with SAML 2.0 identity providers for organization members, including metadata exchange, assertion signature validation, clock skew handling and attribute mapping to platform roles and groups. First login auto-provisions accounts through just-in-time rules with optional group filtering. Configuration mirrors Keycloak and ArcGIS Enterprise SAML federation behavior.
- User problem: Employees juggle a separate GIS password, and offboarded staff retain credentials the directory no longer knows about.
- Target user: Enterprise IT administrators, identity engineers, security officers
- Dependencies: SAML 2.0; Keycloak or equivalent IdP; S-001
- Required components: SAML SP service; metadata manager; attribute mapper; JIT provisioning rules
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Enterprise tier; SSO support is a hard requirement in most institutional procurements.
- Testing and validation: Federate against a test SAML IdP, verify signed assertion acceptance, attribute-to-group mapping and that a deprovisioned directory user loses access on next authentication.

### S-009 - OIDC Single Sign-On

- Description: Supports OpenID Connect and OAuth 2.0 federation with authorization code and PKCE flows, discovery documents, token validation and claim-based role mapping. Includes just-in-time provisioning on first login and token refresh handling for API clients. Compatible with Keycloak, Entra ID class providers and other conformant identity providers.
- User problem: Modern identity stacks standardize on OIDC, and each internal tool that lacks it becomes an integration exception with its own passwords.
- Target user: Enterprise IT administrators, identity engineers, application developers
- Dependencies: OIDC; Keycloak or equivalent IdP; S-001
- Required components: OIDC client service; PKCE flow handler; claim mapper; token refresh manager
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Enterprise tier; bundled with SAML support in identity federation packaging.
- Testing and validation: Authenticate through a compliant OIDC provider using PKCE, verify claim to role mapping, refresh token rotation and logout propagation.

### S-010 - SCIM User Provisioning

- Description: Implements SCIM 2.0 style provisioning so an external identity provider creates, updates and deactivates platform users and group memberships automatically. Supports filtering rules to provision only licensed subsets, bulk imports from CSV as an offline path, and full event logging of every provisioning change. Follows the directory-driven lifecycle pattern of enterprise SaaS.
- User problem: Manual account administration drifts from the directory, leaving stale accounts that are both a security risk and a billing distortion.
- Target user: Enterprise IT administrators, identity engineers
- Dependencies: SCIM 2.0; S-003; S-012; S-020
- Required components: SCIM API service; provisioning filters; CSV bulk importer; provisioning event log
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Enterprise tier; reduces support load and is demanded in security questionnaires.
- Testing and validation: Drive provisioning from a SCIM test suite creating, updating, grouping and deactivating a user and verify platform state and audit entries match each operation.

### S-011 - Data Sharing Agreement Manager

- Description: Records bilateral data sharing agreements between organizations as machine-readable grants: which datasets, which purpose, expiry date, usage metering caps and required acknowledgements. Enforcement hooks evaluate the agreement at access time, suspend expired or exhausted grants automatically and produce usage statements per agreement. The legal concept is standard between agencies; automated metered enforcement inside a platform is the proposed part.
- User problem: Data exchanged between organizations under formal agreements is enforced by trust and spreadsheets, and nobody can prove compliance afterward.
- Target user: Data sharing coordinators, legal and compliance staff, GIS managers
- Dependencies: S-001; S-016; S-020
- Required components: agreement schema and store; grant evaluation hook; expiry and cap monitor; usage statement generator
- Provenance: proposed
- Complexity: high
- Priority: P3
- Commercial potential: Government and utility tier; valuable where formal data exchange agreements exist and audits follow.
- Testing and validation: Create an agreement capping downloads at a fixed count with a near expiry date, consume the cap and verify automatic suspension, notifications and the generated usage statement.

### S-012 - User Lifecycle Management

- Description: Manages invitation, activation, role assignment, suspension and deletion of user accounts with defined states and required approvals for sensitive transitions. Suspended accounts keep authored content but lose access; deletion follows a grace period with content reassignment options. Integrates with provisioning sync so directory events and manual administration do not conflict.
- User problem: Joiners, movers and leavers are handled inconsistently, so leavers keep access and movers keep outdated permissions.
- Target user: Enterprise IT administrators, HR-IT liaison staff, GIS managers
- Dependencies: S-001; S-010; S-004
- Required components: account state machine; invitation service; content reassignment tool; grace period scheduler
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Included in all tiers; content reassignment tooling is an enterprise convenience feature.
- Testing and validation: Invite, activate, suspend and delete a user through the defined state machine and verify access, content visibility and audit records at each transition.

### S-013 - Workspace Templates

- Description: Predefined workspace blueprints provision standard folder structures, layer schemas, role assignments, approval policies and linked basemaps when a project starts. Templates are versioned and organization-managed so every new project in a program starts identically. Comparable to ArcGIS project packages and SharePoint site templates applied to geospatial workspaces.
- User problem: Every project re-invents its folder and schema conventions, making cross-project search and handover unreliable.
- Target user: GIS managers, program managers, enterprise architects
- Dependencies: S-002; S-004
- Required components: template definition schema; provisioning engine; template gallery; version manager
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Enterprise tier; standardizes onboarding of many projects and reduces consulting effort.
- Testing and validation: Provision a workspace from a template and verify folders, schemas, roles and approval policies match the blueprint.

### S-014 - Workspace Archiving and Lifecycle

- Description: Archives completed projects by freezing their workspaces into read-only state with full index and export, or schedules deletion after retention rules. Archived workspaces can be restored to active state with intact history and provenance. Storage of archived content can move to cheaper tiers.
- User problem: Finished projects either linger as live clutter or are deleted with no way back when a dispute or reuse arrives years later.
- Target user: GIS managers, records managers, enterprise IT administrators
- Dependencies: S-002; S-026
- Required components: archive service; read-only enforcement; restore workflow; storage tier mover
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Included; cheaper archive storage tiers create a small ongoing revenue stream.
- Testing and validation: Archive a workspace, verify read-only enforcement and search exclusion, restore it and confirm datasets, history and provenance are intact.

### S-015 - Subscription and Billing Management

- Description: Manages subscription plans, seat counts, add-on modules and payment methods per organization with plan change proration and invoice history. Supports purchase through self-service checkout or quote-based enterprise contracts with annual true-ups. Plans gate module availability through entitlements rather than ad hoc feature flags.
- User problem: Enterprises need procurement-friendly invoicing and entitlement control rather than per-credit-card self-service only.
- Target user: Procurement staff, finance managers, platform account administrators
- Dependencies: S-001; S-016
- Required components: plan catalog; subscription service; proration calculator; invoice and quote generator; entitlement service
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Direct revenue machinery; accuracy here is existential for the vendor.
- Testing and validation: Upgrade a subscription mid-cycle and verify proration math, entitlement changes applying to modules and a correctly issued invoice.

### S-016 - Usage Metering

- Description: Meters platform consumption per organization, workspace and user: storage bytes, raster processing area, compute minutes by resource class, API calls and export volumes. Meters aggregate into hourly and daily rollups with immutable event records feeding billing and chargeback. Comparable to cloud metering models and ArcGIS credit accounting.
- User problem: Vendors and customers alike cannot answer what a department actually consumed without defensible, itemized metering.
- Target user: Finance managers, platform operators, department heads
- Dependencies: S-002; S-034; S-035
- Required components: meter event bus; rollup aggregator; meter registry; billing export adapter
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Core of consumption-based revenue; enterprises use the same meters for internal chargeback.
- Testing and validation: Generate known workload volumes of each meter type and verify event counts, rollup totals and billing exports match independently computed expectations.

### S-017 - License Management

- Description: Administers license entitlements for desktop connectors and premium modules, including seat-based, floating and concurrent-use styles similar to Esri license manager behavior. Displays who currently holds which licenses, allows administrators to recall idle sessions within policy and reserves licenses per group. Works offline with signed license files for air-gapped deployments.
- User problem: Organizations overbuy expensive premium licenses because nobody can see actual concurrent usage.
- Target user: License administrators, procurement staff, GIS managers
- Dependencies: S-001; S-016
- Required components: license service; concurrent session tracker; signed license verifier; usage dashboard
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: License efficiency analytics justify renewals and expand sales of premium modules.
- Testing and validation: Simulate concurrent checkouts exceeding license count, verify denial with clear messaging, recall an idle session and confirm reserved group behavior.

### S-018 - Resource Quotas

- Description: Enforces hard limits per workspace, user and organization on storage, compute classes, service instances and concurrent jobs, following Kubernetes ResourceQuota semantics adapted to geospatial workloads. Quota checks happen before job admission and storage writes, returning clear errors with current usage. Quotas are hierarchical so organizational caps bound workspace sums.
- User problem: One runaway export job or careless bulk load can exhaust shared infrastructure for everyone.
- Target user: Platform operators, GIS managers, IT administrators
- Dependencies: S-002; S-016; R-042
- Required components: quota service; admission checks; hierarchical accounting; usage display
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Included; quotas make multi-tenant operations safe and drive upgrades when limits bind.
- Testing and validation: Set a storage quota below a bulk load size and a job quota below a sweep requirement and verify clean admission failures with accurate usage reporting.

### S-019 - Quota Pre-Flight Estimator and Budget Alerts

- Description: Estimates the quota and meter impact of a planned analysis before execution by dry-running admission calculations over job definitions, input sizes and parameter sweeps. Teams see projected compute minutes and storage deltas before committing, and can set budget thresholds that pause or notify when projected consumption crosses them. Pre-run cost estimation exists for single cloud operations elsewhere, but full workflow projection for composed geoprocessing is the proposed element.
- User problem: Researchers discover quota exhaustion and budget overruns only after hours of execution have already failed or billed.
- Target user: Research leads, project finance controllers, platform operators
- Dependencies: S-018; S-016; R-001
- Required components: cost model registry; dry-run estimator; budget threshold monitor; notification hook
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Included in enterprise tiers; reduces support disputes over surprise consumption.
- Testing and validation: Estimate cost of a parameter sweep and verify projected minutes within a tolerance of actuals from a real run, and that threshold notifications fire at the configured crossings.

### S-020 - Immutable Audit Log

- Description: Records security-relevant events including logins, permission changes, data access grants, publishes, exports and administrative actions into an append-only store with hash chaining so tampering is detectable. Events carry actor, target, timestamp, source context and outcome. Comparable to enterprise audit standards in SaaS platforms and designed to feed SIEM systems.
- User problem: After an incident or dispute, nobody can prove which account changed what and when, or whether logs were edited.
- Target user: Security officers, auditors, compliance teams
- Dependencies: S-004; S-010; S-021
- Required components: append-only event store; hash chain verifier; event schema registry; SIEM forwarding adapter
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Enterprise tier; audit capability is a frequent contractual requirement.
- Testing and validation: Write a sequence of events, alter the store underneath in a test harness and verify chain verification detects the modification; forward events to a SIEM sink and confirm fidelity.

### S-021 - Audit Log Search, Retention and Export

- Description: Provides indexed search over audit events with filters by actor, action, resource, workspace and time range, saved audit queries and scheduled exports. Retention periods are configurable per organization within compliance floors, and exports produce signed archive files suitable for evidence handling. Search stays performant over years of events via time-partitioned indexes.
- User problem: Audit data exists but answering an auditor's specific question takes days of manual log assembly.
- Target user: Auditors, security analysts, compliance officers
- Dependencies: S-020
- Required components: audit search index; query builder UI; retention scheduler; signed export generator
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Enterprise tier; sold with the audit log as a combined compliance capability.
- Testing and validation: Run filtered searches over a seeded multi-year event set, verify result correctness against direct queries, and produce a signed export whose contents match the query.

### S-022 - Publish Approval Gate

- Description: Publishing a dataset, map or service to a broader audience can require approval from designated reviewers, with the publish request carrying a preview, checklist answers and the intended audience. Reviewers approve, reject or request changes with comments, and the gate state is recorded in provenance and audit. Follows stage-and-promote publishing discipline familiar from ArcGIS Enterprise workflows.
- User problem: Draft analyses reach the public portal directly because nothing forces a review step between authoring and publication.
- Target user: GIS managers, publication reviewers, data stewards
- Dependencies: S-004; S-020; R-026
- Required components: approval request service; preview assembler; reviewer routing; gate state tracker
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: Enterprise tier; agencies adopting official publication policies pay for enforced gates.
- Testing and validation: Submit a publish request, reject it with comments, revise and re-submit, approve, and verify the item is published only after approval with the full trail recorded.

### S-023 - Share Approval Gate

- Description: Sharing datasets or maps to external organizations or public links can be gated behind approval, with requests specifying recipients, permissions and expiry. Policy rules can auto-approve low-risk cases such as internal read-only shares and escalate external or editable shares to reviewers. Every granted share links back to its approving request for later review.
- User problem: Anyone with share rights can expose sensitive layers externally in one click and nobody notices until an incident.
- Target user: Security officers, data stewards, GIS managers
- Dependencies: S-004; S-022; S-043
- Required components: share policy engine; request routing; risk classifier rules; share-to-request linkage
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: Enterprise tier; bundled with governance features in security-focused deployments.
- Testing and validation: Attempt an external share of a sensitive layer, verify it routes to approval, approve with expiry and confirm the link stops working after expiry.

### S-024 - Export Approval Gate with Policy Checks

- Description: Exports of datasets and maps pass through an approval gate that additionally runs automated policy checks on the payload: sensitivity label of sources, presence of restricted attributes, precision masking application and destination restrictions. The gate attaches a signed export certificate listing what left, who approved it and which policies applied. Approval gates exist in defense-adjacent systems, but automated payload inspection against geospatial sensitivity policy is the proposed advance.
- User problem: Bulk exports leak restricted layers wholesale, and manual review cannot inspect every download's actual content.
- Target user: Security officers, data custodians, export compliance reviewers
- Dependencies: S-004; S-022; S-007; S-020
- Required components: payload inspector; policy check engine; export certificate signer; destination rule store
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Defense, government and infrastructure operators pay where export control obligations are explicit.
- Testing and validation: Export a layer whose source carries a restricted label with an unmasked sensitive column and verify the gate blocks with findings, then approve a compliant export and validate the signed certificate.

### S-025 - Central Admin Console

- Description: Single administrative surface for organizations, users, groups, workspaces, quotas, licenses, jobs, integrations and platform health, with delegated views per scope. Includes global search across admin objects, bulk actions, change previews for destructive operations and links into audit history for every object. Follows the consolidated admin patterns of enterprise cloud consoles.
- User problem: Administration scattered across per-module settings means every task needs tribal knowledge and nothing cross-references.
- Target user: Enterprise IT administrators, platform operators, helpdesk staff
- Dependencies: S-001; S-002; S-004; S-018; S-017
- Required components: admin UI shell; object search service; bulk action engine; health widgets; audit deep links
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Included; console completeness strongly influences enterprise evaluations.
- Testing and validation: Locate a user, inspect their roles, workspaces and recent audit events from one console session, and execute a bulk role change with preview and confirmation.

### S-026 - Data Retention Policies

- Description: Defines retention rules per data class and workspace: how long datasets, run artifacts, notebooks and audit events persist, with legal exceptions and purge schedules. Policy evaluation produces deletion candidates that pass through review or run automatically according to configuration, with certificates of deletion recorded in audit. Follows records management practice in enterprise content platforms.
- User problem: Data accumulates forever because deletion decisions have no mechanism, creating cost, risk and privacy exposure.
- Target user: Records managers, compliance officers, GIS managers
- Dependencies: S-002; S-020; S-014
- Required components: policy definition schema; evaluation scheduler; purge executor; deletion certificate writer
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Enterprise tier; privacy regulations make retention control a compliance purchase.
- Testing and validation: Configure a short retention on a test data class, advance the scheduler, verify deletion of eligible items, retention of items under hold and correct certificates in audit.

### S-027 - Legal Hold and eDiscovery Support

- Description: Places holds on users, workspaces or datasets that suspend retention purges and normal deletion, preserving content in a documented hold state with custodian records. Supports scoped searches to identify responsive material and exports hold reports for counsel. Standard capability in enterprise content management, applied to geospatial artifacts.
- User problem: Litigation requires preserving exactly what existed at a point in time, but routine deletion and edits keep destroying evidence.
- Target user: Legal counsel, records managers, compliance officers
- Dependencies: S-026; S-020
- Required components: hold service; custodian registry; purge suspension hook; hold report generator
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Enterprise and government tier; required by public sector legal departments.
- Testing and validation: Apply a hold to a workspace with scheduled deletions, verify nothing purges and edits preserve versions, release the hold and confirm the documented state transitions.

### S-028 - Session and Device Management

- Description: Controls session lifetimes with idle and absolute timeouts, concurrent session limits, revocation of all sessions per user and per-device listing of active sessions with location context. Supports step-up authentication requirements for sensitive actions and remembers trusted devices within policy. Patterns align with enterprise IAM session controls and Keycloak session management.
- User problem: Long-lived unattended sessions on shared field laptops are a standing access risk nobody reviews.
- Target user: Security officers, IT administrators, field operations coordinators
- Dependencies: S-008; S-009; S-040
- Required components: session service; device registry; timeout and revocation engine; step-up authentication hook
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Enterprise tier; standard checklist item in security reviews.
- Testing and validation: Open sessions from simulated devices, exceed idle timeout, revoke all sessions for a user and verify immediate invalidation and correct device list contents.

### S-029 - LDAP and Active Directory Synchronization

- Description: Connects to on-premises directories through LDAP for authentication federation, group synchronization and periodic attribute refresh, with service account credentials stored in the platform secret store. Handles directory outages gracefully with cached membership and marks drift for reconciliation. Complements SCIM-based provisioning for organizations whose directory is Active Directory without a SCIM gateway.
- User problem: On-premises agencies cannot adopt cloud identity provider provisioning quickly, so directory integration must work over plain LDAP too.
- Target user: IT administrators in government and utilities, identity engineers
- Dependencies: LDAP; Active Directory; S-003; S-012
- Required components: LDAP connector; group sync scheduler; credential secret store; drift reconciliation job
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Enterprise and government tier; decisive for on-premises deployments.
- Testing and validation: Point the connector at a test LDAP directory, verify authentication, group membership sync and correct behavior during a simulated directory outage.

### S-030 - API Key Lifecycle

- Description: Issues, lists, rotates and revokes API keys with metadata including owner, purpose note, scopes, last use and expiry. Keys are stored hashed, displayed once at creation and support scheduled rotation reminders and automatic expiry. Follows API key practice in cloud platforms and developer APIs.
- User problem: Old keys with unbounded lifetime circulate in scripts for years and nobody knows what they can access.
- Target user: Application developers, integration engineers, IT administrators
- Dependencies: S-004; S-032; S-020
- Required components: key service; hashed secret store; expiry scheduler; usage tracking
- Provenance: existing-industry
- Complexity: low
- Priority: P0
- Commercial potential: Included; key hygiene reduces incident load and support cost.
- Testing and validation: Create a key with scope and expiry, verify it works within scope and fails outside, confirm display-once behavior, rotate it and confirm the old key stops authenticating.

### S-031 - Service Accounts

- Description: Provides non-human identities for integrations, ETL jobs and automated agents with their own credentials, role bindings and ownership metadata. Service accounts cannot log into the UI, are owned by responsible humans or teams for accountability and are inventoried with last-used tracking. Standard enterprise IAM pattern applied to geospatial integrations.
- User problem: Integrations run under personal accounts, so when the person leaves, production pipelines break mysteriously.
- Target user: Integration engineers, IT administrators, GIS managers
- Dependencies: S-004; S-012; S-030
- Required components: service identity model; ownership registry; credential manager; usage tracker
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Included in enterprise tiers; prevents operational incidents and audit findings.
- Testing and validation: Create a service account with scoped roles, run an API job with it, verify UI login is rejected and that ownership and last-use metadata are correct.

### S-032 - Key Scoping and Least Privilege

- Description: Every API key and service account carries explicit scopes limiting it to resource types, workspaces and actions, with read-only and write-split scopes for sensitive operations. Scope templates exist for common integrations such as data sync, monitoring and field data upload, and the platform warns when keys are created with broader scope than their stated purpose. Aligns with OAuth scope and least privilege practice.
- User problem: Keys default to full power, so one leaked integration credential becomes a full data breach.
- Target user: Security officers, integration engineers, platform developers
- Dependencies: S-030; S-031; S-004
- Required components: scope model; scope template library; scope advisor; policy evaluation hook
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included with the API platform; scope control is checked in security reviews.
- Testing and validation: Issue keys with narrow and broad scopes and verify access matrices against protected endpoints, including write attempts with read-only scopes.

### S-033 - Compliance Evidence Exports

- Description: Generates evidence packages for audits and certifications: access control matrices, audit excerpts, retention policy summaries, provisioning event logs and configuration snapshots assembled per framework section. Exports are timestamped, signed and cover a selectable period, with templates mappable to common control structures such as SOC 2 or ISO 27001 style checks. Content pulls live from platform state rather than asking admins to screenshot consoles.
- User problem: Audit preparation consumes weeks because every control answer must be assembled manually from live systems.
- Target user: Compliance officers, auditors, security managers
- Dependencies: S-004; S-020; S-026; S-010
- Required components: evidence collector; framework template mapper; period selector; signed package generator
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Enterprise tier; direct cost saver that compliance teams champion internally.
- Testing and validation: Generate an evidence package for a seeded period and verify every document matches live platform state and the package signature validates.

### S-034 - Cost Center Tagging

- Description: Resources including workspaces, datasets, services and jobs carry cost center tags with required-tag policies per organization, validation at creation and bulk tagging tools. Tags flow into metering rollups and billing exports so consumption can be attributed to budget lines. Follows cloud cost allocation tagging practice.
- User problem: The bill arrives as one number and finance cannot split geospatial spending across departments or projects.
- Target user: Finance managers, department heads, platform administrators
- Dependencies: S-002; S-016
- Required components: tag schema service; required-tag policy engine; bulk tagger; billing export mapping
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Included with metering; removes friction that otherwise stalls enterprise purchases.
- Testing and validation: Enable required-tag policy, attempt creation without a tag and verify rejection, then verify tagged resources roll up under the correct cost center in exports.

### S-035 - Geospatial Chargeback Analytics

- Description: Allocates metered consumption to cost centers using allocation models that fit geospatial work: per processed raster area, per feature count, per compute class and per storage month, with split rules for shared services. Produces departmental statements with trends, drivers and comparisons across periods. Cloud FinOps tools do generic allocation; the geospatial workload dimensions are the hybrid contribution.
- User problem: Shared platform costs are divided by headcount guesses instead of actual geoprocessing consumption.
- Target user: FinOps analysts, department heads, platform product owners
- Dependencies: S-016; S-034
- Required components: allocation model engine; statement generator; driver analysis reports; period comparison views
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Enterprise tier; makes internal platform funding sustainable and defensible.
- Testing and validation: Allocate a seeded period's meters across cost centers with split rules and verify statement totals equal meter totals and allocation shares match the configured model.

### S-036 - Onboarding Checklists

- Description: Guided checklists walk organization administrators and new members through setup: connect identity provider, configure groups and roles, create workspace templates, set quotas, invite members and publish a first layer. Progress persists per organization with contextual links into the relevant console pages and completion metrics for adoption teams. A standard SaaS activation pattern applied to a technical geospatial stack.
- User problem: Organizations stall mid-setup, never connect SSO or quotas, and blame the platform when value does not materialize.
- Target user: Enterprise IT administrators, customer success engineers, GIS managers
- Dependencies: S-001; S-008; S-018; S-013
- Required components: checklist engine; step registry; progress tracker; contextual deep links
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Included; faster activation shortens time to renewal and reduces support tickets.
- Testing and validation: Complete a checklist as a new organization, verify each step detects its real completion state and that skipped steps persist correctly.

### S-037 - Incident Response Hooks

- Description: Emits platform incident events such as service degradation, job failures, quota exhaustion storms and security alerts to external systems through signed webhooks with retry, plus adapters for common alerting pipelines. Payloads include affected scope, severity, suggested runbook links and audit references. Response playbooks can be attached per incident class.
- User problem: Operators learn about platform problems from users complaining, minutes or hours after monitoring could have paged them.
- Target user: Platform operations teams, security operations, IT administrators
- Dependencies: S-020; S-038
- Required components: incident event emitter; webhook dispatcher with retry and signing; severity classifier; runbook linker
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Included in operations tiers; pairs with monitoring features in enterprise packages.
- Testing and validation: Trigger each incident class in a staging harness and verify signed webhook delivery, retry on simulated failure and payload field fidelity.

### S-038 - SLA and SLO Monitoring Views

- Description: Tracks service level indicators for platform services such as API availability, tile serving latency, geoprocessing queue times and job success rates, with objective targets, error budget burn views and period reports. Dashboards follow the SLO monitoring patterns popularized by Datadog-style SLO views and Google SRE practice, adapted to geospatial service types. Reports can back contractual SLA discussions with customers.
- User problem: Contracts promise uptime but the operator has no objective per-service view of whether commitments are being met.
- Target user: Platform operators, service managers, customer success engineers
- Dependencies: S-016; S-037
- Required components: SLI collectors; objective and error budget engine; burn rate alerts; period report generator
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Enterprise and managed tier; supports premium support contracts with SLA commitments.
- Testing and validation: Inject synthetic latency and failure patterns against defined SLIs and verify objective calculations, budget burn alerts and period report accuracy.

### S-039 - Delegated Administration

- Description: Grants scoped administrative powers to non-central staff: workspace administrators manage members and quotas inside their workspace only, group managers manage membership, and departmental admins see billing summaries for their units. Delegation boundaries are enforced by the same central policy service as regular permissions and every delegated action is audited. Mirrors delegated admin models in ArcGIS Online and enterprise suites.
- User problem: Central IT becomes a bottleneck approving every membership change, while blanket admin rights for everyone is worse.
- Target user: Enterprise IT administrators, department leads, GIS managers
- Dependencies: S-004; S-002; S-020
- Required components: delegation scope model; scoped admin roles; boundary enforcement; delegated action audit views
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Enterprise tier; unlocks adoption in large distributed organizations.
- Testing and validation: Delegate workspace administration to a user and verify they can manage that workspace's members while being denied identical actions in another workspace.

### S-040 - Authentication Policy Management

- Description: Central policy for password rules where local authentication is enabled, multi-factor requirement scopes, login attempt lockouts, allowed authentication methods and admin-enforced re-authentication intervals. Policies apply per organization with inheritance and can exempt service accounts explicitly. Standard IAM policy surface following enterprise identity practice.
- User problem: Authentication rules live in folklore, so one department allows password-only access while another enforces MFA inconsistently.
- Target user: Security officers, enterprise IT administrators
- Dependencies: S-008; S-009; S-028
- Required components: policy definition service; MFA enrollment tracking; lockout engine; inheritance resolver
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Included; foundational for security certification of the platform itself.
- Testing and validation: Enable MFA for an organization, verify non-exempt accounts are challenged, simulate lockout after failed attempts and confirm inheritance to sub-organizations.

### S-041 - IP Allowlisting and Network Rules

- Description: Restricts administrative and general access by network origin with allowlists and deny rules per organization, including CIDR ranges, VPN-only admin access and rules for service integrations. Rule changes require confirmation and are audited, with clear lockout recovery through a break-glass procedure. GeoServer and enterprise platforms commonly expose comparable network controls.
- User problem: Sensitive deployments must not accept logins from arbitrary internet addresses, yet teams still need remote work access.
- Target user: Security officers, network administrators, IT administrators
- Dependencies: S-040; S-020
- Required components: network rule engine; CIDR policy store; break-glass recovery flow; rule audit trail
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Enterprise tier; expected in government and defense-adjacent deployments.
- Testing and validation: Apply an allowlist, verify blocked and allowed source addresses, trigger the break-glass flow and confirm every rule change is audited with confirmation.

### S-042 - Data Residency and Region Pinning

- Description: Pins organizations or workspaces to storage and processing regions so data stays within chosen jurisdictions, with residency manifests listing where each dataset and artifact physically resides. Scheduling respects residency when choosing execution regions and cross-region copies require explicit residency policy approval. Cloud platforms offer region selection; organization-level residency manifests and enforcement across geoprocessing is the distinguishing layer.
- User problem: Public sector and regulated customers must guarantee data never leaves a jurisdiction, which default cloud deployments cannot demonstrate.
- Target user: Compliance officers, public sector IT administrators, platform operators
- Dependencies: S-001; R-042
- Required components: region assignment service; residency manifest; residency-aware scheduler hook; cross-region approval gate
- Provenance: existing-industry
- Complexity: high
- Priority: P2
- Commercial potential: Sovereignty-adjacent tier; increasingly a tender requirement for government buyers.
- Testing and validation: Pin a workspace to a region, run jobs and verify no artifact lands elsewhere, then attempt a cross-region copy and confirm the approval gate and manifest update.

### S-043 - Guest Collaborator Management

- Description: Manages external guest accounts with limited, explicitly granted access to specific workspaces, time-bound memberships, bannered identities and restricted feature sets such as no admin pages or bulk export. Guests authenticate through their own identity provider via federation or lightweight invitation flows. Follows guest access patterns in ArcGIS Online collaborations and Nextcloud guest apps.
- User problem: Cross-organization projects need contractor and partner access that expires cleanly without creating full internal accounts.
- Target user: Project leads, GIS managers, IT administrators
- Dependencies: S-001; S-004; S-012
- Required components: guest identity model; membership expiry scheduler; feature restriction layer; invitation flow
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Included in collaboration tiers; guest seats priced separately from full seats.
- Testing and validation: Invite a guest to one workspace with expiry, verify restricted feature access, expiry enforcement and that the guest sees no other workspace data.

### S-044 - Extent-Level Access Auditing

- Description: Beyond event auditing, records the geographic extent of data access: which bounding boxes or geometries were viewed, queried or exported by whom, aggregated per session and user. Enables questions like who examined this neighborhood's imagery last quarter, supports privacy reviews for sensitive imagery and generates extent heat summaries for compliance reporting. Event logging exists everywhere; recording spatial extents of access is the proposed capability.
- User problem: Privacy investigations need to know not just that a sensitive layer was accessed but exactly which areas were looked at.
- Target user: Privacy officers, security analysts, imagery data custodians
- Dependencies: S-020; S-004
- Required components: extent capture hooks in service layer; extent store with spatial index; session aggregation; extent heat report
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Government and defense tiers; valuable wherever sensitive imagery access is regulated.
- Testing and validation: View and export defined map areas, query the extent store and verify recorded geometries match requested extents and session aggregation is complete.

### S-045 - Sensitivity Labels with Derivative Propagation

- Description: Labels datasets and fields with sensitivity classes such as public, internal, restricted and personal data, enforced through display warnings, export gating and sharing limits. When processing creates derived layers, label evaluation rules propagate or downgrade classifications based on the transformation, and the label lineage is recorded. Labeling frameworks exist in enterprise content platforms; automatic propagation through geoprocessing derivatives is the proposed element.
- User problem: Derived layers quietly inherit none of their sources' restrictions, so restricted inputs become unrestricted outputs.
- Target user: Data stewards, security officers, privacy officers
- Dependencies: S-004; S-024; R-026
- Required components: label registry; propagation rule engine; label lineage recorder; enforcement hooks in export and share
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Enterprise and government tier; pairs with export gates as the policy source they inspect.
- Testing and validation: Label a source restricted, run a dissolve producing a derived layer and verify the propagated label, then test a transformation rule that legitimately downgrades classification with recorded lineage.

