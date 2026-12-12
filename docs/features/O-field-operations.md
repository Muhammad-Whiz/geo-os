# Department O: GIS Field Operations

45 features (target 45).

### O-001 - Mobile GIS field app shell

- Description: Provides the cross-platform mobile application frame that hosts offline maps, forms, GPS, tasks and media capture as one coherent field experience, following the pattern proven by QField, Mergin Maps and ArcGIS Field Maps. Includes project selection, layer visibility controls and a map-first interface designed for gloves and sunlight. Ships as native Android and iOS with a shared core so plugins behave identically across devices.
- User problem: Field crews juggle separate apps for navigation, forms and photos, so data lands in silos and nobody trusts the merged result.
- Target user: Field surveyor; inspector; field biologist; utility locator
- Dependencies: PWA service worker or native shell; SQLite; O-002; O-004
- Required components: native app shell for Android and iOS; map view engine; project switcher; layer visibility manager; glove-friendly UI theme
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Organizations with field staff pay for one app instead of stitching together three, because training time and data quality both improve.
- Testing and validation: Smoke test core journeys (open project, capture point, attach photo, sync) on a device matrix covering representative Android and iOS versions.

### O-002 - Offline map package creation

- Description: Lets users define areas of interest and compile map packages that combine vector data, basemap tiles and metadata into portable files using GeoPackage and MBTiles conventions, as practiced by QField projects and ArcGIS Field Maps map areas. Packages include feature data with edit state so crews work fully offline. Package size, format version and coverage bounds are shown before download.
- User problem: Fieldwork happens where connectivity does not, and crews cannot build reliable offline coverage from streaming maps on the fly.
- Target user: GIS project manager; field coordinator; surveyor
- Dependencies: GeoPackage; MBTiles; O-001; vector tile basemaps
- Required components: AOI selection UI; package compiler; vector and raster tile bundler; package integrity checksum; download resume support
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Any organization deploying offline field GIS pays for reliable packages because failed coverage mid-task stalls crews.
- Testing and validation: Compile a package for a sample AOI; verify data completeness offline, checksum validity and resume behavior after dropped connections.

### O-003 - Basemap tile cache management

- Description: Manages on-device caches of raster and vector basemap tiles with size quotas, expiry and per-source control, extending the tile caching pattern of Avenza Maps and QField. Supports prefetching along planned routes and multi-source blending of street, imagery and terrain tiles. Users see exact disk usage per source and can evict selectively.
- User problem: Devices fill up with tiles and crews lose hours to slow basemaps or full storage during long deployments.
- Target user: Field crew lead; GIS administrator; mobile user
- Dependencies: O-002; device file system; vector tile basemaps
- Required components: tile cache store; quota and eviction policy; route prefetcher; multi-source basemap switcher; disk usage dashboard
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in platform value; organizations pay indirectly because storage failures and slow maps degrade field adoption.
- Testing and validation: Prefetch a long route offline; confirm cache hit rates, quota enforcement and that eviction frees expected space without corrupting active edits.

### O-004 - Offline feature capture with local queue

- Description: Captures features, geometry edits and attachments fully offline into an on-device queue using SQLite or IndexedDB, as QField and Mergin Maps do with project data. Every queued change is transactional, timestamped and replayable in order after outages lasting days. Users always see pending change counts and can inspect or discard queued items.
- User problem: Captured work disappears or duplicates when connections drop mid-shift, forcing crews to redo sites or office staff to untangle duplicates.
- Target user: Field surveyor; inspector; field biologist
- Dependencies: SQLite; IndexedDB; O-001; O-013
- Required components: local edit journal; transactional capture API; pending queue viewer; ordered replay engine; attachment staging store
- Provenance: existing-industry
- Complexity: high
- Priority: P0
- Commercial potential: Field-driven organizations pay because data loss in the field is unacceptable and re-surveys cost real money.
- Testing and validation: Capture edits through forced disconnects and app kills; verify journal integrity, ordered replay and zero loss or duplication.

### O-005 - Custom data collection forms

- Description: Builds structured collection forms from a custom field schema with types including text, numbers, choices, dates, media and geometry binding, using the XLSForm convention familiar from ODK, KoBoToolbox and ArcGIS Survey123. Forms bind directly to feature layers so attributes land in the right fields with domains enforced. Supports form versioning alongside project versions.
- User problem: Projects need specific attributes and domains, and generic note apps produce inconsistent data that fails QA.
- Target user: Program manager; GIS analyst designing surveys; field crew
- Dependencies: XLSForm spec (concept reference); O-001; O-004
- Required components: form schema designer; XLSForm importer; domain and choice list store; form renderer; schema to layer mapper
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Programs pay because schema-faithful capture is the difference between analyzable data and expensive cleanup projects.
- Testing and validation: Deploy a sample XLSForm covering all supported types; verify the rendered form writes correct domains and types to the target layer.

### O-006 - Form logic engine

- Description: Executes branching, relevance, constraints, required conditions, defaults and calculated fields within forms, following ODK and Survey123 logic semantics. Enables adaptive interviews where follow-up questions appear based on prior answers and computed values feed subsequent fields. Errors prevent submission with clear human-readable reasons.
- User problem: Static forms collect contradictory or incomplete records, and paper-style logic reproduced manually on devices fails silently.
- Target user: Survey designer; QA lead; program manager
- Dependencies: O-005; expression evaluation engine
- Required components: relevance evaluator; constraint validator; calculated field engine; default value resolver; submission blocker with reasons
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Organizations with complex inspections pay because correct branching reduces field time and rework.
- Testing and validation: Run a logic-heavy sample form through a complete answer matrix; verify every branch, constraint and calculation against expected outcomes.

### O-007 - GNSS position capture with accuracy metadata

- Description: Captures positions from device and external GNSS with full metadata including fix type, horizontal and vertical accuracy, HDOP, satellite count and antenna height, as supported by Survey123 and Field Maps with external receivers. Averages positions over configurable time windows and records the method used. Accuracy thresholds can block or flag capture that misses project tolerance.
- User problem: Collected points without accuracy context are unusable for engineering or regulatory decisions, and crews discover tolerance failures only back at the office.
- Target user: Surveyor; utility locator; natural resource technician
- Dependencies: O-001; device location APIs; NMEA 0183 (external units)
- Required components: position metadata schema; position averaging; accuracy threshold rules; antenna height field; fix quality display
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Utilities and engineering firms pay because positional confidence is contractual and safety relevant.
- Testing and validation: Capture with simulated and real receivers; verify metadata fidelity against receiver reports and correct threshold blocking behavior.

### O-008 - External GNSS receiver integration

- Description: Connects external Bluetooth and networked GNSS receivers including RTK rovers, consuming NMEA and corrections so survey-grade positions flow into field capture, the pattern used by Emlid and Trimble receivers with mainstream field apps. Manages receiver profiles, correction sources such as NTRIP and receiver battery status. Falls back gracefully to device GNSS when the rover drops.
- User problem: Centimeter capture requires external rovers, and configuring them per device per project is error prone for non-specialists.
- Target user: Surveyor; RTK technician; high-accuracy asset mapper
- Dependencies: O-007; Bluetooth LE; NTRIP client; NMEA 0183
- Required components: receiver connection manager; NTRIP correction client; receiver profile store; fix status monitor; automatic fallback logic
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Surveying and construction firms pay to make rover setup repeatable for crews beyond dedicated surveyors.
- Testing and validation: Pair test receivers over Bluetooth with NTRIP corrections; verify position metadata, fallback behavior and profile persistence.

### O-009 - Location privacy controls

- Description: Applies purpose-bound privacy to location data including coarse-location modes, delayed or fuzzy track storage, per-purpose retention periods and worker-visible redaction, going beyond the admin location sharing controls that ArcGIS Field Maps provides. Workers see exactly what is recorded about them and can flag sensitive stops. Policy templates map to jurisdictions and data protection regimes.
- User problem: Crews resist tracking features when they cannot see or control what is stored, and organizations lack tooling to honor privacy obligations.
- Target user: Field workforce manager; privacy officer; union representative
- Dependencies: O-032; policy configuration service; device location APIs
- Required components: privacy policy templates; location fuzzing modes; retention timer service; worker transparency panel; redaction request workflow
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: Enterprises and public agencies pay because tracking programs fail without credible privacy controls.
- Testing and validation: Apply each privacy mode to simulated tracks; verify stored precision, retention expiry and that worker redaction requests alter only their own data.

### O-010 - Geotagged photo capture

- Description: Captures photos attached to features or free observations with coordinates, heading and timestamp embedded via EXIF, as supported across QField, Survey123 and Field Maps. Manages storage through compression profiles, offline staging and gallery views per feature. Photos remain linked through sync and survive later feature edits.
- User problem: Photo evidence scattered in camera rolls loses location context and cannot be joined back to assets or inspections later.
- Target user: Inspector; damage assessor; biologist; claims adjuster
- Dependencies: O-001; EXIF GPS metadata; O-004
- Required components: camera integration; EXIF geotag writer; attachment store with compression; per-feature gallery; offline staging queue
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Inspection-heavy industries pay because photographic evidence drives compliance and dispute resolution.
- Testing and validation: Capture photos offline under location spoofing scenarios; verify EXIF values, compression settings and linkage after sync.

### O-011 - Task assignment and dispatch board

- Description: Assigns work orders and site visits to crews with priority, due dates, status and assignment windows, following the dispatch model of ArcGIS Workforce. Dispatchers see crew load and location while crews see assigned lists with navigation links. Assignments carry forms, assets and map packages so a task arrives as a complete field kit.
- User problem: Dispatch happens over phone calls and spreadsheets, so assignments arrive incomplete and completion status is unknown until crews call back.
- Target user: Dispatcher; field supervisor; project manager
- Dependencies: O-012; O-037; O-001; PostGIS
- Required components: assignment schema with priority, window and status; dispatch board UI; crew load view; assignment to form binding; status update flow
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Utilities, municipalities and service contractors pay because dispatch efficiency directly affects response times and service levels.
- Testing and validation: Run a dispatch simulation with multiple crews; verify assignment delivery, status transitions and load balancing views.

### O-012 - Field team roster and presence

- Description: Maintains crew rosters with skills, certifications, availability windows and shift presence including check-in and check-out, in the workforce pattern of ArcGIS Workforce. Presence drives assignment eligibility so dispatch only sees crews actually on shift and qualified. Integrates leave and on-call calendars to avoid assigning absent staff.
- User problem: Dispatchers assign work to crews who are off shift, unqualified or double-booked because availability lives in another system.
- Target user: Field supervisor; dispatcher; HR coordinator
- Dependencies: O-011; identity service
- Required components: roster store with skills; presence check-in flow; availability calendar; assignment eligibility rules; on-call rotation support
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Organizations with regulated trades pay because only certified staff may legally perform certain fieldwork.
- Testing and validation: Simulate shift boundaries and certification limits; verify ineligible crews never receive assignments and presence updates propagate.

### O-013 - Synchronization with conflict resolution

- Description: Synchronizes field edits with server projects using change tracking and ordered replay, following the project sync model of Mergin Maps and Field Maps. Detects conflicts when server and device change the same feature and offers merge, keep-ours, keep-theirs and three-way geometry merge with a visual diff. Sync is resumable, bandwidth aware and reports per-layer progress.
- User problem: Multiple crews editing shared layers collide, and naive last-write-wins sync silently destroys fieldwork.
- Target user: GIS administrator; field crew; data steward
- Dependencies: O-004; PostGIS; change tracking log
- Required components: change set builder; conflict detector; three-way geometry merger; visual diff viewer; resumable transfer protocol
- Provenance: existing-industry
- Complexity: very-high
- Priority: P0
- Commercial potential: Every multi-user deployment pays for trustworthy sync because silent data loss is a project killer.
- Testing and validation: Force conflicts between two devices editing the same features; verify detection, diff correctness and that every resolution path yields valid geometry.

### O-014 - Real-time field validation and QA flags

- Description: Validates entries as they are captured using constraints, ranges, geometry rules such as must-be-within-polygon and cross-field logic, following Survey123 constraint practice extended with spatial rules. Failures set visible QA flags that crews resolve on the spot rather than weeks later. All flags persist with the record for office review.
- User problem: Bad values surface during analysis months later when re-visiting sites is expensive or impossible.
- Target user: Field crew; QA coordinator; program manager
- Dependencies: O-005; O-006; PostGIS
- Required components: constraint rule set; spatial rule evaluator; QA flag schema; inline error UI; flag persistence to record
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Programs with regulatory reporting pay because clean data at capture removes costly remediation.
- Testing and validation: Attempt submissions violating each rule class; verify blocking, flag persistence and correct office-side flag visibility.

### O-015 - QA review dashboard and flag triage

- Description: Gives office reviewers a queue of flagged records filtered by flag type, crew, age and severity, enabling fix-in-field tasks that route corrections back to the original crew. Complements desktop rule engines like ArcGIS Data Reviewer with a closed field-loop workflow. Tracks resolution statistics and repeat offenders by rule and crew.
- User problem: QA flags pile up in exports with no owner, so data release dates slip while reviewers chase crews by email.
- Target user: QA coordinator; data steward; field supervisor
- Dependencies: O-014; O-011; dashboard framework
- Required components: flag triage queue; fix-in-field task creator; resolution statistics; repeat offender report; acceptance workflow
- Provenance: hybrid
- Complexity: medium
- Priority: P1
- Commercial potential: Agencies and contractors pay to shorten the capture-to-acceptance cycle that drives payment milestones.
- Testing and validation: Generate flagged records across rules and crews; verify triage routing, the fix-in-field round trip and accurate statistics.

### O-016 - Location-based observations and notes

- Description: Lets users drop geolocated notes with text, audio, photo and sketches that may or may not attach to managed features, similar to the notes and annotation modes in QField and Field Maps. Observations are searchable by area, time, author and tag and can be promoted into formal features later. Position capture at note creation time is configurable for privacy.
- User problem: Important field knowledge lives in notebooks and messages, disconnected from the map where the next crew needs it.
- Target user: Biologist; inspector; utility locator; researcher
- Dependencies: O-001; O-004; O-010
- Required components: observation schema; free and feature-anchored modes; tag and search index; promotion to feature workflow; privacy-aware position capture
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Environmental and utility programs pay because location-tied institutional memory reduces repeat visits.
- Testing and validation: Create observations in all modes offline; verify search, promotion to features and position capture respecting privacy settings.

### O-017 - QR code asset tagging

- Description: Scans and generates QR codes (ISO/IEC 18004) that link physical assets to GIS records so a scan opens the asset form, history and location instantly. Supports printing label sheets with encoded identifiers and verifying tag-to-asset integrity. Works offline by embedding asset identifiers that resolve through the local package.
- User problem: Crews misidentify similar assets in the field, causing inspections and readings to be recorded against the wrong pole, valve or plot.
- Target user: Asset inspector; utility crew; facility manager
- Dependencies: O-001; ISO/IEC 18004 QR; camera API; O-021
- Required components: QR scanner; label generator; asset identifier resolver; offline resolution via local cache; scan history log
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Utilities and facility operators pay because wrong-asset errors corrupt inspection history and compliance records.
- Testing and validation: Scan generated labels under low light and damaged label scenarios; verify resolution online and offline plus audit logging.

### O-018 - NFC tag read and write

- Description: Reads and writes NFC Forum tags for asset registration and check-in, encoding asset identifiers or task references that trigger the correct form on tap, as NFC workflows do in utility inspection practice. Handles tag types, write protection and duplicate tag detection. Provides a QR fallback path for devices without NFC.
- User problem: In wet, gloved or dirty conditions scanning QR codes fails, while tapping a rugged tag is fast and reliable.
- Target user: Utility crew; meter reader; maintenance technician
- Dependencies: O-017; NFC Forum tag specs; device NFC APIs
- Required components: NFC reader and writer; tag payload encoder; write protection options; duplicate tag detector; QR fallback path
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Metering and water utilities pay for tap-based workflows that keep gloved crews productive in bad conditions.
- Testing and validation: Read and write sample NFC tags across supported types; verify payload correctness, protection behavior and duplicate detection.

### O-019 - Field survey progress tracking

- Description: Tracks collection progress against plan by counting completed versus assigned units such as parcels, plots, poles or stream reaches, with map overlays of done, pending and skipped areas. Progress rolls up per crew, project and date for supervisor dashboards. Feeds honest completion reporting rather than manual percent-done guesses.
- User problem: Managers learn surveys are behind schedule only when deadlines pass, because nobody counts what is actually done in the field.
- Target user: Project manager; field coordinator; contract administrator
- Dependencies: O-011; O-004; PostGIS
- Required components: unit of work schema; progress aggregation engine; status map overlay; rollup dashboards; skip and void accounting
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Contract survey firms pay because progress evidence supports invoices and deadline management.
- Testing and validation: Simulate a survey plan with partial completion; verify counts, overlays and rollups reconcile with the edit log.

### O-020 - Battery and connectivity aware capture

- Description: Adapts capture behavior to device state by tuning GPS sample rate, deferring large attachment uploads, dimming non-essential rendering and warning before actions that risk data loss at low battery, informed by battery, signal and storage telemetry. Field apps today expose manual power settings, but no mainstream product closes the loop automatically. Capture continues longer on degraded batteries and uploads resume opportunistically when connectivity returns.
- User problem: Long days kill devices mid-task and crews lose the tail of their work because the app kept burning power at full rate regardless of conditions.
- Target user: Remote survey crew; expedition team; field biologist on multi-day deployments
- Dependencies: O-004; O-003; device telemetry APIs
- Required components: device state monitor; adaptive GPS scheduler; deferred upload manager; power budget estimator; critical battery guard
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Organizations running remote expeditions pay because captures lost at day end are unrecoverable.
- Testing and validation: Run scripted battery and connectivity profiles in emulators; verify sampling adaptation, deferred uploads and zero data loss under simulated shutdown.

### O-021 - Field inspection checklists

- Description: Runs repeatable checklists bound to assets or sites with pass, fail and not-applicable states, evidence photos and conditional follow-up questions, as inspection products built on Survey123 and Workforce do. Checklist history forms an asset condition timeline with delta highlighting between visits. Templates are versioned so historical inspections retain the template they used.
- User problem: Inspections done from memory or paper vary by crew and cannot be compared over time to detect deterioration.
- Target user: Asset inspector; compliance officer; maintenance planner
- Dependencies: O-005; O-006; O-017
- Required components: checklist template designer; pass and fail state machine; evidence binding; template versioning; history timeline view
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Regulated asset owners pay because consistent inspection records are required for safety and compliance audits.
- Testing and validation: Execute a versioned checklist across two visits with a changed template; verify history integrity and delta computation.

### O-022 - Trail and route logging

- Description: Logs continuous or interval-based GPS tracks with elevation, speed and accuracy, similar to track logging in Avenza Maps and outdoor navigation apps. Tracks attach to observations and can be simplified, split or exported as GPX and line features. Battery-conscious logging modes trade interval length against detail.
- User problem: Patrols, habitat transects and asset walks need route evidence, and separate tracking apps create files nobody can join to the GIS record.
- Target user: Patrol ranger; ecologist walking transects; utility patrol staff
- Dependencies: O-007; O-004; GPX export
- Required components: track logger with continuous and interval modes; track simplifier; GPX and layer export; track to observation attachment; logging mode presets
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Agencies with patrol obligations pay because route logs prove coverage of mandated areas.
- Testing and validation: Log tracks with simulated movement; verify interval modes, simplification tolerance and lossless GPX round trip.

### O-023 - Incident field reporting

- Description: Reports hazards, spills, injuries and infrastructure failures from the field with location, severity, immediate-action notes and photo evidence, structured so reports route automatically to responsible responders, a pattern standard in emergency and utility field apps. Incident records track acknowledgment, dispatch linkage and closure from the same mobile client. Works offline with urgent-report flagging that prioritizes sync.
- User problem: Incidents reported by phone lose location precision and evidence, delaying response and weakening after-action review.
- Target user: Field crew; safety officer; emergency coordinator
- Dependencies: O-010; O-011; O-004
- Required components: incident schema with severity; routing rules to responders; urgent sync priority; closure and after-action fields; acknowledgment tracking
- Provenance: existing-industry
- Complexity: medium
- Priority: P0
- Commercial potential: Utilities, agencies and industrial operators pay because incident response timing is regulated and litigation sensitive.
- Testing and validation: File offline incidents with urgent priority; verify routing, acknowledgment, sync ordering and a complete audit trail.

### O-024 - Field map markup and sketching

- Description: Provides freehand sketch, shape drawing and text annotation on the live map for communicating field context, as markup modes in QField and Field Maps do. Sketches carry author and time, can be shared to other crews as review items and convert to real geometry when warranted. Stylus and finger input both supported with pressure-aware strokes.
- User problem: Crews photograph the screen or describe locations verbally, and the resulting notes are useless to the next shift.
- Target user: Field crew; supervisor; designer coordinating with field staff
- Dependencies: O-001; O-004
- Required components: sketch layer engine; shape and text tools; author and timestamp metadata; share as review item; sketch to feature conversion
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Included in platform value; engineering handoffs benefit through fewer site revisit cycles.
- Testing and validation: Create markup across devices and orientations; verify metadata, sharing and conversion to valid feature geometry.

### O-025 - Field measurement tools

- Description: Measures geodesic lengths, areas and perimeters directly on the map with units appropriate to the project and region, using geodesic computation so long lines are not distorted by projection error. Includes quick measurements from the current GPS position to a target. Results can be saved as observations or attributes.
- User problem: Crews switch to separate calculator apps and reproduce planar measurements that are wrong at field scales that matter.
- Target user: Surveyor; farmer; forester; incident mapper
- Dependencies: O-001; geodesic library (GeographicLib concept)
- Required components: geodesic measurement engine; unit and datum configuration; live GPS to target measure; save measurement to record; display overlays
- Provenance: existing-industry
- Complexity: low
- Priority: P1
- Commercial potential: Included in platform value; agriculture and forestry crews benefit directly through faster acreage answers.
- Testing and validation: Measure known geodesic lines and polygons; verify results against independent geodesic computations within tolerance.

### O-026 - Monitoring revisit scheduling

- Description: Schedules recurring visits to monitoring plots, assets or sampling stations with cadence rules, season windows and overdue escalation, extending work order recurrence with the station-based logic that ecological and environmental monitoring programs need. Maintains visit history per station and suggests catch-up sequencing when visits slip. Ties each visit to the correct form and offline package automatically.
- User problem: Monitoring programs miss required revisit windows because spreadsheets of dates drift from reality and crew changes.
- Target user: Monitoring program manager; ecologist; water quality technician
- Dependencies: O-011; O-002; O-021
- Required components: cadence rule engine; seasonal window constraints; overdue escalation; catch-up sequencer; station visit history
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Environmental monitoring programs pay because missed windows void data used for compliance and research.
- Testing and validation: Simulate a year of cadenced visits with slippage; verify windows, escalations and catch-up ordering respect the rules.

### O-027 - Project versioning and audit trail

- Description: Keeps every project change attributable with user, device, timestamp and change set, following the version history model of Mergin Maps projects. Supports rollback points, per-feature history views and export of audit evidence for legal or scientific needs. Office and field edits share one history so provenance never forks.
- User problem: When data is questioned, teams cannot answer who changed what, when and from where, undermining legal and scientific defensibility.
- Target user: Data steward; QA manager; legal and compliance staff
- Dependencies: O-013; PostGIS
- Required components: immutable change log; per-feature history view; rollback point management; audit export; device fingerprint recording
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Regulated industries and research programs pay because auditability is a condition of data acceptance.
- Testing and validation: Edit features across devices and office; verify history completeness, rollback correctness and audit export content.

### O-028 - Map-anchored team messaging

- Description: Exchanges short messages pinned to map locations between field and office, following the geochat pattern proven in ATAK for tactical teams. Messages carry attachments and delivery state and are retained with project history for context. Threads live beside the data instead of in separate chat apps nobody can correlate later.
- User problem: Field coordination by SMS or chat loses the where, forcing recipients to guess locations from verbal descriptions.
- Target user: Field crew; dispatcher; incident response team
- Dependencies: O-001; O-004; messaging service
- Required components: anchored message store; delivery state machine; attachment support; thread-by-location view; history retention policy
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Response organizations and dispersed field programs pay because decision context survives shift changes.
- Testing and validation: Exchange anchored messages across offline and online devices; verify delivery states, attachment sync and history retention.

### O-029 - Voice-dictated field notes

- Description: Transcribes dictated speech into structured note fields and observation text on device, going beyond OS-level dictation keyboards by mapping spoken values into typed form fields using grammar hints from the form schema. Works with offline speech models for remote areas. Every transcription stores the audio for verification.
- User problem: Typing long notes with gloves on wet screens is slow, so crews write nothing and context is lost.
- Target user: Biologist; inspector; patrol staff
- Dependencies: O-016; on-device speech recognition
- Required components: dictation capture UI; schema-aware transcription mapping; offline speech model; audio retention for verification; confidence display
- Provenance: hybrid
- Complexity: medium
- Priority: P3
- Commercial potential: Programs with heavy note-taking pay through measurable time saved per stop.
- Testing and validation: Dictate sample phrases against a test form; verify field mapping accuracy and audio retention offline.

### O-030 - External sensor integration framework

- Description: Connects Bluetooth and USB environmental sensors such as water quality probes, air quality meters and rangefinders so readings land directly in form fields with units, calibration state and device metadata, extending the external device pattern that field GIS apps offer only for GNSS today. A plugin interface defines discovery, read and calibration commands per sensor family. Readings attach to features with automatic timestamps.
- User problem: Crews read instruments and then type numbers into forms, introducing transcription errors and losing calibration context.
- Target user: Water quality technician; environmental monitor; survey assistant
- Dependencies: O-005; Bluetooth LE; USB serial support
- Required components: sensor plugin interface; driver registry per sensor family; unit and calibration metadata; reading to field binding; device health monitor
- Provenance: hybrid
- Complexity: high
- Priority: P2
- Commercial potential: Environmental consultancies and utilities pay because sensor-integrated capture cuts transcription errors substantially.
- Testing and validation: Integrate one mock and one real Bluetooth sensor; verify discovery, readings, unit handling and calibration metadata end to end.

### O-031 - Device security and data encryption

- Description: Protects field data with at-rest encryption of project databases and media, certificate-pinned transport and enterprise controls for remote wipe and app lock consistent with MDM practice. Supports biometric unlock and enforced passcodes for sensitive deployments such as utility infrastructure and enforcement work. Security posture is reportable per device to administrators.
- User problem: Lost field phones expose sensitive infrastructure data and personal information, creating breach obligations and safety risks.
- Target user: IT administrator; security officer; agency handling sensitive sites
- Dependencies: O-001; SQLCipher-class encryption (concept reference); MDM integration; certificate pinning
- Required components: encrypted local stores; transport security layer; remote wipe hook; app lock and biometric unlock; security posture reporting
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Enterprises and governments pay because field deployments fail security review without these controls.
- Testing and validation: Verify encryption at rest by inspecting storage, test certificate pinning failure paths and exercise remote wipe on a managed device.

### O-032 - Live crew location map

- Description: Shares crew positions to supervisors on a live map with movement trails and last-known fallback when offline, honoring the privacy modes from O-009, extending the location sharing pattern of ArcGIS Field Maps. Supervisors see coverage against assignments and can filter by crew or task. Position cadence adapts to battery policy rather than fixed polling.
- User problem: Dispatchers coordinate blind, sending the nearest qualified crew only when someone answers a phone call.
- Target user: Dispatcher; field supervisor; safety officer
- Dependencies: O-009; O-011; realtime transport (WebSocket or MQTT)
- Required components: position sharing service; last-known fallback store; supervisor live map; trail rendering; cadence policy engine
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Operations centers pay because nearest-crew response measurably shortens service and safety times.
- Testing and validation: Simulate multi-crew movement with dropouts; verify fallback display, privacy mode enforcement and cadence adaptation.

### O-033 - Geofenced task activation

- Description: Triggers arrival and departure events when crews enter or leave assignment geofences, auto-checking tasks and prompting for required actions, in line with geofenced alerting now common in mobile field platforms. Geofences derive from assignment geometry or custom areas with configurable radius and dwell rules. Events feed timesheets and progress without manual status calls.
- User problem: Crews forget to update task status, so completion records and response metrics depend on memory.
- Target user: Dispatcher; field crew; program auditor
- Dependencies: O-011; O-032; device geofencing APIs
- Required components: geofence registration from assignments; dwell and radius rules; arrival and departure events; auto status prompt; event audit log
- Provenance: existing-industry
- Complexity: medium
- Priority: P2
- Commercial potential: Service organizations pay because verified arrival times settle service-level disputes.
- Testing and validation: Simulate entry, dwell and exit paths; verify event firing, status prompts and audit records under varying position accuracy.

### O-034 - Navigation and stakeout guidance

- Description: Guides crews to targets with bearing and distance readouts, left-right offset indicators for stakeout of design points, and handoff to turn-by-turn apps for travel legs, as stakeout works in survey field software. Supports target lists built from assignments and bookmarks. Guidance continues against last-known position when signal degrades.
- User problem: Crews find assets and survey points slowly by panning and guessing, wasting hours on sites visited for the first time.
- Target user: Surveyor; utility locator; monitoring technician
- Dependencies: O-007; O-011; O-025
- Required components: stakeout guidance engine; bearing and distance HUD; offset indicators; target list manager; external navigation handoff
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Survey and utility firms pay because faster locates translate directly into more completed tasks per day.
- Testing and validation: Stake out synthetic targets with simulated movement; verify bearing, distance and offset readouts against ground truth.

### O-035 - Offline search and geocoding

- Description: Searches addresses, place names and asset identifiers fully offline using locally packaged indexes, as offline search works in Field Maps map areas and QField projects. Supports fuzzy matching, region-biased ranking and coordinate input parsing in common formats. Results snap to the map and feed navigation targets.
- User problem: Search dead-ends without connectivity, and crews resort to paper lists when a client mentions an address in the field.
- Target user: Field crew; dispatcher; inspector
- Dependencies: O-002; offline text index (SQLite FTS concept); O-034
- Required components: offline geocode index builder; fuzzy search engine; asset identifier search; coordinate parser; region ranker
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Included in platform value; search reliability strongly influences perceived product quality in the field.
- Testing and validation: Search a packaged region offline; verify recall on misspellings, coordinate parsing and asset identifier hits.

### O-036 - Activity and timesheet automation from tracks

- Description: Segments continuous GNSS tracks into travel, on-site and idle periods, reconciles segments against dispatched tasks and drafts timesheets and activity logs that workers review and confirm, with the privacy controls from O-009 applying throughout. Existing workforce products timestamp clock-ins, but end-to-end reconciliation of continuous movement against task assignments is not a mainstream capability. Workers always see proposed entries before anything is recorded as time.
- User problem: Field hours are reconstructed from memory days later, producing inaccurate timesheets and unbillable gaps.
- Target user: Field supervisor; payroll administrator; project accountant
- Dependencies: O-032; O-011; O-009
- Required components: track segmentation engine; task reconciliation logic; draft timesheet generator; worker confirmation flow; audit export
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Contractors and agencies pay because defensible activity records support billing and compliance audits.
- Testing and validation: Run segmentation over scripted tracks with known ground truth; verify segment labels, reconciliation and that confirmation gates all recorded time.

### O-037 - Assignment package pre-loading

- Description: Compiles everything a crew needs per shift or per task into one preloaded bundle: assignments, forms, offline basemaps for task areas, asset histories and reference documents, following the packaging direction implied by Field Maps map areas and Mergin projects. Packages are versioned and can be pushed overnight to docked devices. Partial updates avoid re-downloading unchanged data.
- User problem: Crews arrive on site missing the right form, basemap or asset context and burn billable time improvising.
- Target user: Field coordinator; dispatcher; GIS administrator
- Dependencies: O-002; O-011; O-005
- Required components: bundle compiler; versioned package store; delta update engine; overnight push scheduler; completeness checklist per task
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Organizations with scheduled fieldwork pay because complete packages raise first-visit success rates.
- Testing and validation: Compile and update a multi-task package; verify delta updates transfer only changes and completeness checks flag missing pieces.

### O-038 - Predictive completion and deadline risk

- Description: Forecasts which survey units and assignments will miss deadlines by combining per-crew completion rates, remaining unit counts, travel time estimates and calendar constraints, surfacing at-risk areas days ahead instead of after the fact. Existing products show current progress, but predictive deadline risk for field surveys is not available in mainstream field GIS. Managers can rebalance assignments while recovery is still cheap.
- User problem: Progress dashboards report the past, so managers discover slippage when it is too late to reassign work.
- Target user: Project manager; contract administrator; field supervisor
- Dependencies: O-019; O-011
- Required components: completion rate estimator; remaining work model; travel time estimator; risk ranking view; rebalance suggestions
- Provenance: proposed
- Complexity: high
- Priority: P2
- Commercial potential: Contract survey firms and utilities pay because missed deadlines trigger penalties and re-mobilization costs.
- Testing and validation: Backtest the forecaster on recorded survey progress with known outcomes; report the precision of at-risk flags against actual misses.

### O-039 - Schema and project migration propagation

- Description: Propagates controlled project updates including new form fields, layer changes and cartographic updates to field devices with migration of captured data, following the project update model of Mergin Maps and Survey123 form versioning. Migrations are tested against copied data before applying and are reversible using the audit trail from O-027. Devices on old versions keep syncing until upgraded within a grace window.
- User problem: Mid-project schema changes either break deployed devices or force crews to recollect data under the new structure.
- Target user: GIS administrator; project manager; form designer
- Dependencies: O-013; O-005; O-027
- Required components: migration definition format; pre-flight migration test; grace window sync; reversibility hooks; device version fleet view
- Provenance: existing-industry
- Complexity: high
- Priority: P1
- Commercial potential: Long-running programs pay because schema evolution without data loss is a hard operational requirement.
- Testing and validation: Migrate a populated project through several schema versions; verify field data integrity, rollback and old-version sync behavior.

### O-040 - Near-duplicate and outlier capture detection

- Description: Warns at capture time when a new observation duplicates a recent nearby one or deviates from expected patterns such as attribute plausibility, plausible movement or repeated values across a crew session, using on-device spatial and statistical checks. Mainstream apps validate constraints per record but do not detect duplicate or anomalous capture behavior live. Warnings are advisory so crews can justify legitimate duplicates.
- User problem: Duplicate site visits and copy-paste attributes inflate datasets, and teams discover the pollution only after fieldwork ends.
- Target user: QA coordinator; field supervisor; data steward
- Dependencies: O-004; O-014
- Required components: near-duplicate detector; attribute anomaly heuristics; advisory warning UI; justification capture; session pattern monitor
- Provenance: proposed
- Complexity: medium
- Priority: P2
- Commercial potential: Programs paying per completed unit benefit because duplicate detection protects data budgets.
- Testing and validation: Seed capture sessions with duplicates and anomalies; verify detection rates, false positive handling and justification logging.

### O-041 - Accessibility and rugged device support

- Description: Provides field-conditional usability: high contrast themes, large touch targets, one-handed layouts, gloved input timing, loud audio cues and screen reader compatibility, going beyond standard mobile accessibility with settings profiles per deployment. Rugged device quirks such as slow GPUs and nonstandard scan buttons are handled through device profiles. Profiles can be pushed centrally so every crew device matches program standards.
- User problem: Field UIs designed for office conditions exclude older workers, glove users and staff with impaired vision, and rugged hardware behaves unpredictably with office-grade UIs.
- Target user: Accessibility coordinator; field supervisor; IT deployment team
- Dependencies: O-001; platform accessibility APIs
- Required components: usability profile manager; theme and contrast system; touch target scaler; audio cue engine; device profile store
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Public agencies pay because accessibility compliance is mandated for procured software.
- Testing and validation: Audit core journeys with screen readers and switch access on reference devices; verify profile deployment enforces settings.

### O-042 - Multi-language forms and UI localization

- Description: Localizes forms, choice lists, validation messages and the app UI into multiple languages with per-user language selection and translated choice labels mapped to stable codes, as Survey123 multilingual forms and localized apps support. Forms can require specific languages per region while data stays code-based for analysis. Missing translations fall back visibly rather than silently to a default.
- User problem: Multilingual crews receive forms in one language and misread critical instructions, corrupting data and safety compliance.
- Target user: Program manager in a multilingual region; form designer; field crew
- Dependencies: O-005; translation resource files
- Required components: translation resource model; form label localization; choice code decoupling; fallback visibility rules; per-user language setting
- Provenance: existing-industry
- Complexity: low
- Priority: P2
- Commercial potential: Organizations operating across language regions pay because comprehension failures are safety and data risks.
- Testing and validation: Deploy a form in two languages; verify code-stable data, complete label coverage and explicit fallback behavior for missing strings.

### O-043 - Purpose-bound data retention lifecycle

- Description: Applies automatic lifecycle rules to field data by purpose: location traces expire after their policy period, media downsamples after review and completed projects archive to cold storage, addressing data protection obligations that products only partially cover through manual cleanup. Rules are declared per project and data class, visible to workers and enforced by server-side jobs. Deletion is auditable and reversible within a legal hold exception.
- User problem: Field programs hoard precise location histories and media past any legitimate need, creating privacy liability and storage cost.
- Target user: Privacy officer; GIS administrator; records manager
- Dependencies: O-009; O-010; O-027; object storage
- Required components: retention policy schema; server-side lifecycle jobs; legal hold exceptions; media downsampling policy; deletion audit log
- Provenance: hybrid
- Complexity: medium
- Priority: P2
- Commercial potential: Public agencies and enterprises pay to satisfy data protection obligations without manual purge projects.
- Testing and validation: Run lifecycle jobs over seeded aged data; verify expiry, downsampling, hold exceptions and a complete deletion audit.

### O-044 - Before and after progress photo comparison

- Description: Captures repeat photos at the same asset from guided comparable angles and presents side-by-side and swipe comparison views with change annotations, so deterioration, regrowth or completed work is evidenced visually over time. Inspection apps store photos but none guide repeatable framing or provide asset-anchored comparison views. Comparisons embed directly into inspection reports and dispute packages.
- User problem: Reviewers compare remembered impressions from scattered photos, and claims about gradual deterioration or incomplete work go unresolved.
- Target user: Asset inspector; claims adjuster; restoration monitor
- Dependencies: O-010; O-021; O-017
- Required components: guided capture overlay; angle and distance hints; comparison viewer with side-by-side and swipe modes; change annotation store; report embed export
- Provenance: proposed
- Complexity: medium
- Priority: P3
- Commercial potential: Insurance, utility and restoration programs pay because visual time series settles disputes faster.
- Testing and validation: Capture guided repeats against static test scenes; verify hint accuracy and comparison view alignment across visits.

### O-045 - Webhook and workflow integration

- Description: Fires webhooks and triggers external workflows when submissions, incidents or task status changes occur, following the integration pattern Survey123 provides with automation platforms. Payloads are schema-versioned, retried with backoff and observable through delivery logs. Field events thus update work order systems, dashboards and notification services without custom glue code per deployment.
- User problem: Field data lands in the GIS but operations run in other systems, so teams hand-copy events or build fragile one-off scripts.
- Target user: Integration engineer; IT administrator; automation team
- Dependencies: O-011; O-023; event bus; HTTP client with retry
- Required components: event schema registry; webhook dispatcher with backoff; delivery log and replay; payload template editor; secret management
- Provenance: existing-industry
- Complexity: medium
- Priority: P1
- Commercial potential: Enterprises pay because field-to-backoffice automation removes repetitive clerical work from dispatch desks.
- Testing and validation: Deliver webhooks to a mock endpoint across success, timeout and failure paths; verify retries, replay and payload schema stability.

