# GEO-OS

**Status: BUILD APPROVED by the owner on 2026-12-09. Phase 1 (shared geospatial core) is underway.**

Owner approval, verbatim from chat on 2026-12-09: "start building and enable the cron job, 8 time a days meaning 1 time every hour ok? and make sure each time it fire it coneoituneu where it left off, and start the next phase, and dont;t stop untill it build 100% ready platform which worth in million dollars ok? NOW GO and start building, and also deploy o vercel"

The research package below is the scope of record and stays unchanged: every build slice must trace back to the catalogue, the architecture, the security spec and the roadmap gates documented here. An automated hourly build loop executes one slice per fire, records evidence in docs/09_BUILD_LEDGER.md, pushes to GitHub and deploys to Vercel.

## The application (Phase 1 first cut)

- Next.js 16 App Router, TypeScript, Tailwind 4. One public page, API-first: /api/health, /api/catalog, /api/geo/transform, /api/geo/ingest.
- src/components/geo/os-map-canvas.tsx: keyless MapLibre canvas, OpenStreetMap raster tiles (ODbL attribution), Natural Earth vector context (public domain), honest loading and error states.
- src/lib/geo-os/crs.ts: constrained CRS registry (EPSG:4326, 3857, 32642, 32643) with explicit definitions, measured round trip errors and a server-side known-answer fixture suite.
- src/lib/geo-os/ingest.ts: structural RFC 7946 GeoJSON validation with exact failure paths, honest statistics, no invented counts.
- src/lib/geo-os/cache.ts: honest caching contract (hit or miss, failures never cached as values).
- src/lib/geo-os/models.ts: workspace, project, dataset and layer schemas for the Phase 2 persistence work.
- Local: bun install, bun run dev (port 3100), bun run typecheck, bun run validate:catalog.

## What is inside

| Deliverable | File | What it answers |
|---|---|---|
| 1. Executive research report | docs/00_EXECUTIVE_RESEARCH_REPORT.md | Vision, market, competitors, differentiation, challenges, decision request |
| Phase 0. Earth Commons audit | docs/01_EARTH_COMMONS_AUDIT.md | What EC already has (verified by direct code inspection), reusable foundations, honest gaps |
| 2. Feature master catalogue | docs/02_FEATURE_INVENTORY.md + docs/features/*.md + data/ | 1,290 individually documented features |
| 3. Product architecture | docs/03_PRODUCT_ARCHITECTURE.md | System, app, backend, database, processing, plugin, deployment architecture with diagrams |
| 4. UI/UX design specification | docs/04_UI_UX_DESIGN_SPECIFICATION.md | Visual identity, tokens, navigation, 20 screens, interactions, accessibility, performance UX |
| 5. Industry workflow documentation | docs/05_INDUSTRY_WORKFLOWS.md | 30 target professions, end to end |
| 6. Security and risk assessment | docs/06_SECURITY_AND_RISK_ASSESSMENT.md | Threat model, OWASP mappings, controls, geospatial privacy, vulnerability management |
| 7. Commercial strategy | docs/07_COMMERCIAL_STRATEGY.md | Honest pricing research, personas, free vs paid split, GTM, risks |
| 8. Implementation roadmap | docs/08_IMPLEMENTATION_ROADMAP.md | Phases 0-9, per-phase estimates and acceptance criteria, honest 21-day slice |

## The 1,290-feature master catalogue

Machine-validated (0 rejected rows) by scripts/merge-features.mjs. To reproduce: `node scripts/merge-features.mjs` (writes data/counts.json, data/geo-os-features-master.csv, data/geo-os-features-master.json, docs/02_FEATURE_INVENTORY.md and the 26 per-department readable reports in docs/features/).

- Departments: 26 (A GIS 80, B Land Surveying 60, C Topographic Surveying 55, D Cartography 60, E Remote Sensing 70, F Drone Mapping and Photogrammetry 55, G 3D Geospatial Computing 60, H Geology and Earth Sciences 45, I Hydrology and Water Resources 50, J Environmental Intelligence 50, K Agriculture and Forestry 50, L Civil Engineering and Infrastructure 55, M Urban and Regional Planning 45, N Oceanography and Coastal Geography 40, O GIS Field Operations 45, P Geospatial AI 60, Q Geospatial Data Infrastructure 60, R Research and Scientific Analysis 45, S Enterprise Management 45, T Reporting and Automation 45, U Platform and Extensibility 50, V Disaster Management and Emergency Response 35, W Geospatial Intelligence and Public Safety 35, X Land Administration and Real Estate 30, Y Transportation and Logistics 30, Z Energy and Utilities 35)
- Provenance: 994 existing-industry (a named real product documents it), 164 hybrid, 132 proposed
- Complexity: 146 low, 683 medium, 380 high, 81 very-high
- Priority: 304 P0 (core foundation) out of 1,290
- Every feature carries: unique ID, department, name, description, user problem, target user, dependencies, required technical components, provenance, implementation complexity, priority, commercial potential, testing and validation requirements

## Honesty rules honored in this package

1. Verified vs proposed is explicit: every feature and claim is tagged existing-industry (named product referenced in the description), hybrid, or proposed.
2. No invented numbers: market figures appear only as labeled directional estimates; pricing uses only publicly documented prices, each marked for verification; sustainability arithmetic is labeled illustrative.
3. No invented customer demand, no fabricated benchmarks, no fake URLs. Sources used are the public documentation of named products and the public OGC / STAC / GeoParquet / GTFS / LADM specifications; no live customer interviews or proprietary market data were used.
4. The Earth Commons audit numbers (100 API routes, 44 Prisma models, feed results, verification scores) were counted in the actual repository, not estimated.

## Approval gate record (all six items approved by the owner on 2026-12-09)

1. Feature inventory (scope and the 26-department split)
2. Technical architecture
3. Product scope and the two-product separation from Earth Commons
4. UI/UX specification
5. Security strategy
6. Commercial strategy and the phased roadmap

Approval received 2026-12-09. Work follows docs/08_IMPLEMENTATION_ROADMAP.md phase by phase, each phase behind its acceptance criteria, with the phase gate records appended to the roadmap series. Current phase: Phase 1 shared geospatial core (ledger: docs/09_BUILD_LEDGER.md).

## Repository layout

- docs/ - the eight deliverables (readable)
- docs/features/ - 26 per-department readable feature reports
- data/ - machine-readable catalogue (CSV + JSON) and counts.json
- features/ - 26 source JSON files (the catalogue of record)
- scripts/merge-features.mjs - validation and report generator

## Sister-product note

Earth Commons source lives in the separate private repository Muhammad-Whiz/earth-commons. Before that push, its git history was scrubbed with git-filter-repo to remove a tracked credentials sheet (details in the EC ledger and docs/01_EARTH_COMMONS_AUDIT.md section 6).
