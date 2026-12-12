# Deliverable: Phase 0 - Existing Earth Commons Audit

Date: 2026-12-09 (Asia/Karachi). Prepared from direct code inspection of the Earth Commons repository (`/tmp/my-project/ec-source`, 10 commits on main after the pre-push secret scrub) and the project ledger (`agent-ctx/v2-phase-ledger.md`). Every number below was counted in the actual tree; nothing is estimated unless labeled.

## 1. What Earth Commons is today

Earth Commons (EC) is a geography intelligence and knowledge ecosystem: a single-page application (one signed-in `/` route plus six public routes: `/gallery`, `/help`, `/pricing`, `/donor`, `/join/[token]`, `/s/[token]`) backed by 100 API routes, 44 Prisma models, roughly 40 purpose-built `earth` components, 26 library modules, about 35k lines of TypeScript/TSX, and two mini services (socket.io chat on port 3003, collaboration service on port 3004).

Authentication is NextAuth v4 (signup route, sessions, admin user management via `ADMIN_EMAILS`). Production runs PostgreSQL with PostGIS 3.3.7 on Vercel (health endpoint reports the extension version and user count); the sandbox runs SQLite through the same schema family with a runtime DDL guard layer (`src/lib/db-bootstrap.ts`) so new tables appear on production without a migration pipeline. `scripts/db-push.mjs` resolves the database URL with a documented `.env` fallback (fixed in the offline-PWA run after it was found to silently pick the wrong schema under `env -u DATABASE_URL`).

## 2. Verified capability inventory (from real routes and components)

| Surface | Evidence in code | State |
|---|---|---|
| Atlas map workspace | `atlas-view`, `atlas-layer-panel`, `atlas-add-layer`, `atlas-geoman`, `atlas-print-studio`, `atlas-collab-pins` | Live; map + geoman draw + measure + identify + print verified in Chromium at 1440 and 390 px |
| Live Earth observation feeds | `earth-watch-view`, 11-feed pulse (`/api/cron/pulse`), `SystemPulse` model, `/api/cron/news` | Live; pulse 11/11 and news 6/6 measured repeatedly in ledger entries |
| Archive imagery | Time Machine (GIBS layers), `/api/archive/pixel` server-side pixel probe (sharp decode, honest NDVI from bands 7-2-1) | Shipped 2026-12-08, browser-verified sandbox + prod |
| Place intelligence | `/api/intel/place` with 10 composed keyless sources: OSM census, UK street crime + H3 hex hotspots, logistics compose (Overpass + Open-Meteo Marine + forecast), GIBS pixel probe and others | Live; UK census 11,891 real records verified end to end |
| AI intelligence | `/api/intelligence/chat`, conversations, `AiConversation`/`AiMessage` models | Live |
| Academy | 12 courses, 36 lessons, 108 quizzes, 65 flashcards; classes, enrollments, assignments, certificates with verification badges, learning paths | Live; seeded via `scripts/seed-academy.mjs` |
| Research | Notebooks (`/api/research/notebooks`), thesis, notes with export | Live |
| Collaboration | Projects, members, invites, annotations, annotation comments, notes, activity (collab mini service on :3004) | Live |
| Sharing | Share snapshots (`/s/[token]`, zod-validated `PlaceBriefInput` payload), public gallery | Live |
| Alerts | Alert rules, evaluation, triggers, digest | Live (one known 30 s evaluation-window timeout class recorded honestly) |
| Community | Network feed, challenges, projects, chat (chat mini service :3003) | Live |
| Infrastructure | Builder sites, datasets, integrations key vault, analytics ingest + summary, push subscriptions + send, config, catalogue, gislab, testinglab, solve, futures DEM + ensemble | Live |
| PWA | `manifest.ts` (standalone, real icons), `sw.js` (API never cached, hashed assets cache-first, navigations network-first with cached-shell fallback), `pwa-shell.tsx` offline banner | Shipped 2026-12-08; `scripts/verify-pwa.mjs` 14/14 on sandbox and prod |
| Commerce surfaces | Pricing page + interest capture, donor page | Live (no payment processor yet; honest interest-only) |

The Solutions board tracks 40 target industries: 10 live, 27 partial, 2 upgraded this month (law enforcement via the UK crime census; logistics via the 15 km freight census), 1 remaining from the "next" pair (indoor mapping). Zero TODO/FIXME/mock debt in `src`; failures are surfaced verbatim rather than masked; every capability shipped with a Chromium golden-path verification script.

## 3. Honest gaps in Earth Commons

1. Homepage TBT step 3 is parked: the remaining cost is the map library itself plus tile churn; further work means splitting map init or route-level department splitting.
2. Indoor mapping industry remains "next".
3. PWA v2 (API last-known-good responses behind explicit staleness labels) is unbuilt; v1 is shell-only by design.
4. The logistics census real-counts render awaits Overpass mirror recovery (code and parser are proven; honest failure lines show meanwhile).
5. 15 optional provider keys are unused (keyless-first was the deliberate trade).
6. Real users and revenue: owner-only acquisition so far; no payment processor.
7. GitHub push was blocked on a working PAT until this session (now resolved; see the push note in this repository).

## 4. Reusable foundations mapped to GEO-OS departments

Extraction principle: EC keeps its consumer identity and knowledge surfaces; GEO-OS reuses the engines underneath, rebranded and hardened for professional use.

| EC foundation | Where it lives | Reuse for GEO-OS department(s) | Extraction strategy |
|---|---|---|---|
| MapLibre + geoman map workspace with layer panel and tile proxy | `atlas-*` components | A (GIS), D (Cartography), G (3D shell point) | Extract as shared "geospatial canvas" library; GEO-OS adds dockable panels, inspectors, multi-frame layouts |
| GIBS time machine + server-side pixel probe (sharp decode) | `/api/archive/pixel`, time-machine view | E (Remote Sensing) | Move tile URL builders and pixel decoding into the shared core; GEO-OS adds band math, classification, STAC |
| SourceCache L2 caching with honest failure surfacing | `src/lib` caching modules | Q (Data Infrastructure), P (GeoAI) | Adopt as the standard caching and error-verbosity layer |
| Feed/pulse system with `SystemPulse` ledger and cron routes | `/api/cron/*`, alerts | Q, J (Environmental), V (Disaster) | Generalize into ingestion + monitoring service |
| Alert rules engine (rules, evaluate, triggers, digest) | `/api/alerts/*` | T (Reporting/Automation), V | Extend with spatial predicates and webhook actions |
| Share snapshot system (zod payload, public token pages) | `/api/share/*`, `/s/[token]` | T (Reporting), S (Enterprise: publish gates) | Rebrand as "publication snapshots" with approval gates |
| Collaboration core (projects, members, invites, annotations, comments, activity) | `/api/collab/*` + :3004 service | S (Enterprise), O (Field Ops sync) | Extract as team service; add ABAC and tenant isolation |
| Academy models (courses, classes, certificates, paths) | `academy-*`, `/api/academy/*` | U (Platform: training module), T | Keep in EC; GEO-OS gets an optional training module later |
| Research notebooks + thesis | `/api/research/*` | R (Research) | Extract notebook engine with spatial outputs |
| Integration key vault + crypto | `IntegrationKey`, crypto-vault | Q, U | Harden with KMS-style secrets management |
| NextAuth + admin users + audit basics | `/api/auth/*`, `/api/admin/*`, `/api/audit` | S (Enterprise) | Replace with SSO-ready layer (SAML/OIDC) per security spec |
| db-bootstrap DDL guards + db-push with `.env` fallback | `src/lib/db-bootstrap.ts`, `scripts/db-push.mjs` | U (deployment tooling) | Reuse for GEO-OS self-hosted bootstrap |
| PWA offline shell (manifest, sw policy, banner) | `manifest.ts`, `sw.js`, `pwa-shell.tsx` | O (Field Operations) | Extend with field forms and sync conflict resolution |
| Place Intel brief + PDF export pipeline | place-intel, share payload | P (GeoAI briefs), T (Reporting) | Generalize into report templates |

## 5. What stays Earth Commons-only

Geo news, Earth Watch consumer feeds, the community Network, Academy consumer experience, gallery, donor and pricing pages, and the onboarding tour remain EC product identity. GEO-OS must not clone these; it gets engines, not surfaces.

## 6. EC improvements identified during this audit (backlog, not GEO-OS scope)

1. Promote the alert rules engine to the documented evaluation-window fix (the 30 s timeout class).
2. Finish the indoor-mapping industry upgrade to close the "2 of 40 next" list.
3. PWA v2 staleness-labeled last-known-good API responses.
4. Rotate the Vercel token that was recovered from git history (it was scrubbed from this repo's history on 2026-12-09 before push, but the token itself remains valid and should be rotated by the owner at the Vercel dashboard).

## 7. Conclusion

Earth Commons already contributes a real, verified base: a working map workspace, honest live-data pipelines, caching and failure-surfacing discipline, sharing, collaboration, auth, and offline shell plumbing. That is a credible starting point for the shared geospatial core (GEO-OS Phase 0 to Phase 1 in the roadmap), but GEO-OS professional requirements (CRS rigor, survey-grade calculations, tiled big-raster processing, plugin SDK, tenant isolation, audit trails) are new engineering, not renaming.
