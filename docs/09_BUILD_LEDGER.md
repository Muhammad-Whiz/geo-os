# GEO-OS Master Build Ledger

Single source of truth for the automated hourly build loop. Every fire reads
this file first, executes exactly one pending slice, records evidence here,
pushes to GitHub and deploys to Vercel when code changed. The roadmap of
record is docs/08_IMPLEMENTATION_ROADMAP.md; the catalogue of record is
data/geo-os-features-master.json (1,290 features, 26 departments).

## Per-fire protocol

1. RESTORE: ensure /home/z/my-project/agent-ctx/geo-os points to
   /tmp/my-project/geo-os (symlink) and the working tree is intact.
2. READ: this ledger, the roadmap, and the Earth Commons ledger mirror in
   /home/z/my-project/agent-ctx/.
3. EXECUTE: exactly one pending slice from the queue below.
4. VERIFY: typecheck (bunx tsc --noEmit with tsbuildinfo removed), catalogue
   validation (node scripts/merge-features.mjs must report 0 rejected rows),
   and for UI work a Chromium golden-path pass.
5. PUSH: git push main to github.com/Muhammad-Whiz/geo-os using GH_PAT from
   /tmp/my-project/geo-os/.env. Never print or echo the token.
6. DEPLOY: if code changed, npx vercel deploy --prod --yes with VERCEL_TOKEN
   from ../ec-source/.env. Record the deployment URL.
7. RECORD: append a dated entry below with slice ID, evidence (commit SHA,
   deploy URL, verification results) and the next pending slice.
8. CLOSE: end with one honest status line (slice, phase, next slice). Never
   claim a milestone that is not verified. Never ask the user questions.

## Hard rules

- Real data only: zero mocks, zero placeholder numbers, no fabricated
  competitor claims, no invented benchmarks. Unverified claims are labeled.
- No emojis in UI. No em dashes anywhere.
- API routes, not server actions. Footer credits "Built by MuhammadWhiz"
  linking https://muhammadwhiz.vercel.app.
- Phase gates per roadmap Section 1.5: a failed criterion is a fail; a
  failing phase does not open the next one.

## Slice queue

- S1 [DONE 2026-12-09]: build authorization recorded; Next.js 16 scaffold;
  Phase 1 first cut (map canvas, CRS service with fixture suite, honest cache,
  RFC 7946 ingestion validation with rate limit, shared data models, catalog
  and health APIs, catalogue browser); first Vercel production deploy.
- S2 [PENDING]: Phase 1 hardening: end to end dataset ingestion (UI upload,
  persistence, layer list rendered from storage), expanded CRS set and
  fixtures, cache behavior tests.
- S3 [PENDING]: Phase 2 foundation: workspace/project/dataset persistence,
  golden path G1 (sign up, create workspace, create project, ingest dataset,
  reopen identical state), provenance records.
- S4 [PENDING]: Phase 2 security baseline: auth, RBAC matrix tests, audit
  rows for destructive actions, shared validation and rate limit modules,
  cross-workspace 403 test.
- S5 [PENDING]: Phase 3 department A P0 slice per Deliverable 2 priority
  ordering (A-001 project containers first).
- S6 [PENDING]: Phase 3 departments B and D core slices.
- S7+ [PENDING]: continue per roadmap Phases 4-9, one work package per fire,
  gate records appended to the roadmap series.

## Entries

### 2026-12-09 S1: build authorization + Phase 1 first cut + first deploy

- Owner approval received in chat (quoted verbatim in README.md) after the
  research package review gate. Authorization recorded in README.md; the
  research documents remain the scope of record.
- Scaffold: package.json (next pinned to the Earth Commons proven 16.1.x
  version after the 16.5.1 package was found to ship broken type metadata),
  next.config.ts (pragmatic CSP baseline, keyless tile hosts), tsconfig,
  Tailwind 4 via @tailwindcss/postcss.
- Phase 1 code: os-map-canvas (MapLibre, named imports per the v6 ESM build,
  keyless OSM + Natural Earth layers, honest status chips), crs.ts (registry,
  transforms, round trip measurement, known-answer fixtures using only
  documented constants), ingest.ts (RFC 7946 structural validation, exact
  failure paths), cache.ts (honest contract), models.ts (Phase 2 schemas),
  catalog.ts (read-only access to the validated catalogue), API routes
  (health with live fixture results, catalog with filters, transform, ingest
  with per-IP rate limit), landing page rendering real catalogue statistics
  and the phase program, sticky footer with the MuhammadWhiz credit.
- Verification: bunx tsc --noEmit clean after dependency pinning (see
  install note below); catalogue already machine-validated (0 rejected).
- Install note (honest): bun installs of next were slow in this sandbox
  (200-300 s); the 16.5.1 next package ships an index.d.ts path that does
  not exist, so the dependency was pinned to the Earth Commons proven
  16.1.x line.
- Deploy: pending (recorded below when the production URL is confirmed).
- Next: S2.

### Deploy evidence S1

- First production deploy: geo-lr1nt8wd8, live at https://geo-os-eta.vercel.app. Remote `next build` (with type checking enabled, no ignoreBuildErrors) passed. Home renders the catalogue statistics and the MuhammadWhiz credit; /api/health returns ok=true with catalog total 1290, departments 26, P0 304, 8 fixture checks executed.
- Honest defect found by the live fixture suite itself: the first (0, 0) known-answer check was mathematically wrong for UTM zones (the origin only maps to the false easting pair at each central meridian). Fixture corrected to the documented UTM central meridian property (500000 m easting, 0 northing at the equator for EPSG:32642/69 E and EPSG:32643/75 E). Correction redeployed after this entry's commit.
- Local sandbox note: the bun-installed next 16.1.3 tarball ships a broken package (index.d.ts and sibling type references missing), so the complete next package was copied from the Earth Commons working tree to make local `tsc --noEmit` meaningful. The Vercel npm install is unaffected and passed its own type checking.
- ONP record (same session, owner directive): One Nation Pakistan (one-nation-pk.vercel.app) source was reconstructed from the Vercel deployment file API into /tmp/my-project/one-nation-pk, all youth club content was removed (code, seeded bootstrap, shipped CSS theme rule, Turso DB rows: 1 event, 1 blog post, 1 page content pillar, 5 blog rows word-neutralized), binaries re-encoded to strip embedded metadata, and the cleaned site was redeployed and verified live youth-free (home, about, mission, events, events API 0, page-content API clean). Recommend committing the reconstructed source to a GitHub repository for durability (next fire can do it if the owner wants it tracked).
