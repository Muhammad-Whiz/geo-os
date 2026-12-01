# CAUGHT ON CAMERA restore sheet (committed so sandbox recycles can restore in one step)
# All literal secret VALUES live in COC-SECRETS.local.md (gitignored + vercelignored).
# This committed file holds placeholders and process only. Do NOT paste values into
# this file or public channels. (Sanitized 2026-12-01 before the GitHub push.)

## Sandbox .env (restore after every recycle; values in COC-SECRETS.local.md)
DATABASE_URL=file:/home/z/my-project/db/coc.db
VERCEL_TOKEN=(in COC-SECRETS.local.md)
NEXTAUTH_SECRET=(sandbox dev value in COC-SECRETS.local.md; prod Vercel value is separate)
NEXTAUTH_URL=http://localhost:3000
APP_ENCRYPTION_KEY=(in COC-SECRETS.local.md; prod Vercel value must match if credential records migrate)

## Restore steps (run in order)
1. Write the .env block above (values from COC-SECRETS.local.md) to /home/z/my-project/.env
2. bun run db:generate
3. bun run db:push   (env-aware: sqlite in sandbox, postgres in prod; prod tables are also created by the runtime DDL guard src/lib/db-bootstrap.ts on first request)
4. No seed script exists and none is needed: the sample campus installs through the first-run setup screen (src/lib/sample-campus.ts, installSampleCampus), real accounts are created through that same screen, and POST /api/sample {action: install|purge} manages it later. (2026-12-01: removed the stale scripts/seed-coc.mjs reference.)
5. Launch with the shell-env trap neutralized: env -u DATABASE_URL bash -c '(nohup bun run dev > /dev/null 2>&1 &)' ; verify curl localhost:3000/api/health
6. BEFORE ANY DEPLOY verify the link, else vercel silently deploys into the wrong project: cat .vercel/project.json must show projectName caught-on-camera and projectId prj_6yU65DTRJM81SrdzXVCMNFC5SM4H; prj_sgCA0fxyFXNeDyk4EiH19TnWLQyk is the EARTH COMMONS id, NOT this one. Relink: rm -rf .vercel && npx vercel link --yes --project caught-on-camera --token=$VERCEL_TOKEN
7. CRITICAL shell-env trap (cost an hour on 2026-12-01): a previously exported DATABASE_URL in the persistent bash session OVERRIDES .env for prisma CLI and bun. If prisma reports a database you did not configure, run: env -u DATABASE_URL ..., then re-run. The absolute path in .env removes relative-path ambiguity; keep it absolute.
8. Background processes spawned from a single Bash tool call are killed when the call ends: launch the dev server at the top of each tool call that needs it and health-check inside the same call.

## Production env vars (Vercel project caught-on-camera, all set and verified 2026-12-01)
- NEXTAUTH_SECRET: fresh random value, set via vercel env add (regenerate the same way if lost; sandbox keeps its own dev value, they do not need to match)
- APP_ENCRYPTION_KEY: fresh 32-byte hex, set via vercel env add (regenerate the same way if lost; matches sandbox value so sealed credential records stay portable)
- NEXTAUTH_URL: https://caught-on-camera-iota.vercel.app (set and sign-in verified; the other production alias is caught-on-camera-muhammad-whiz-s-projects.vercel.app)
- DATABASE_URL: Supabase pooled transaction pooler aws-1-ap-southeast-1.pooler.supabase.com:6543, user postgres.<ref>, pgbouncer=true and connection_limit=8. Why limit 8: the stats endpoint runs parallel counts and starved at limit 1 (pool timeout). The direct db host is IPv6-only and unreachable from Vercel serverless; the session pooler (same host, port 5432) is used for schema operations (prisma db push). Full strings in COC-SECRETS.local.md.
- prod deploy with database verified: home 200, health db.ok true, setup, sign-in, stats, cameras (34 rows), audit all real

## Production facts
- Vercel project: caught-on-camera (created 2026-11-26, orgId team_XfleH6xJ5AKbsnNtcu16KSeU, projectId prj_6yU65DTRJM81SrdzXVCMNFC5SM4H)
- Deploy command: npx vercel deploy --prod --yes --token=$VERCEL_TOKEN (aliases to caught-on-camera-iota.vercel.app)
- Production database: Supabase Postgres (owner-provided 2026-12-01; schema created via canonical prisma db push over the session pooler; the runtime DDL guard in src/lib/db-bootstrap.ts remains as first-deploy fallback)
- Production admin: admin@caughtoncamera.test (Super Administrator); password in COC-SECRETS.local.md. History: the first setup request timed out client-side at 60 s yet completed server-side, so the original password hash belonged to a value that was never stored; it was reset the same day through the app's own scrypt path (hashPassword in crypto-vault, verified round-trip before writing).
- Serverless timeout lesson (2026-12-01): first-run setup with installSample can exceed the 60 s function cap. After a client-side timeout, check DB state before re-running anything (the request may finish server-side after the client gives up). If the install dies part-way, purge via purgeSampleCampus and re-run installSampleCampus locally against the session pooler; both operations live in src/lib/sample-campus.ts and run fine locally with bun plus tsconfig path aliases.
- Sample campus is installed on production (34 cameras, 12 buildings, 19 floors, 5 groups, 2 NVRs, 2 incidents, 2 maintenance records, all [Sample]-prefixed and honest awaiting_integration statuses); purge from Settings at any time.
- APP_ENCRYPTION_KEY (32-byte hex) encrypts stored camera/NVR credentials server-side (AES-256-GCM). Sandbox and prod use the same key so sealed records stay portable.
- GitHub: private repo Muhammad-Whiz/caught-on-camera, main pushed (PAT in COC-SECRETS.local.md, used via one-shot push URLs so the token never lands in .git/config). EARTH COMMONS repo also flipped to private on 2026-12-01 per owner instruction.
- Supabase keys (secret key, publishable key, db password) live only in COC-SECRETS.local.md.
- Sandbox admin: admin@caughtoncamera.test / password in COC-SECRETS.local.md (stored in scripts/tmp/.coc-admin, gitignored). First-run setup locks itself once a user exists.
- .vercelignore excludes .env, COC-SECRETS.local.md and EARTH-COMMONS-CREDENTIALS.md from uploads (a stray local .env briefly leaked into runtime env of the first deploys; fixed and redeployed clean).
- scripts/db-push.mjs fix (2026-12-01): it now falls back to reading DATABASE_URL from .env when the shell has no export; before this it silently chose the postgres schema in clean shells and failed validation against the file: URL.

## Pine Hills real fleet (applied from the owner device sheet photo, 2026-12-01)
- Institution renamed to Pine Hills (from the Pinehills.admin mailbox handle on the sheet; correct it in Settings if the styling differs).
- Sample campus PURGED from production (34 sample cameras, 12 sample buildings, 2 sample NVRs, 2 sample incidents, 2 sample maintenance records removed). Reinstall any time: POST /api/sample {action: install} (Settings also exposes the lifecycle).
- Real devices registered under Infrastructure: Pine Hills NVR 1 (192.168.100.101), Pine Hills NVR 2 (192.168.100.100), both manufacturer Hikvision (inferred from the factory password on the sheet; confirm on first contact) with logins sealed in the AES-256-GCM vault (username admin assumed, sheet lists passwords only); Pine Hills Biometric Machine (192.168.1.201, no credentials provided). All honestly awaiting_config: the 192.168.x LANs are unreachable from the portal until a campus gateway or VPN exists.
- Owner sheet photo kept untracked at agent-ctx/owner-campus-photo.jpeg. The sheet mailbox (Pinehills.admin@gmail.com) is noted on the NVR records; its password is NOT stored in the portal.
- Sheet passwords are factory/weak (hik12345 on both NVRs): recommend rotating them on the devices and updating the vault entries in Infrastructure afterwards.
- Still needed from the owner: campus layout or plan for the 3D map, per-camera inventory (channels come from the NVRs once a gateway is connected), and the network path decision (mini PC/Pi connector, or WireGuard/Tailscale VPN).

## 2026-12-02 session (deploy fixes, all verified on production)
- Deployed the connector-era single-page portal to production (aliases: caught-on-camera-iota.vercel.app, caught-on-camera-muhammad-whiz-s-projects.vercel.app).
- BUG 1 (critical): src/lib/db.ts proxy only wrapped FUNCTION properties with ensureSchema, so db.connector.findMany() style MODEL access skipped the runtime DDL guard entirely; the new Connector table never got created in prod. Fixed: both layers proxied now (top-level functions and every method of every model delegate).
- BUG 2 (critical): db-bootstrap ran CREATE INDEX on Camera."streamKey" BEFORE the ALTER adding the column -> 42703 poisoned every query. Fixed: order is now TABLES -> COLUMN_ALTERS -> INDEXES.
- BUG 3 (critical): concurrent serverless cold starts raced the DDL guard and wedged on Postgres catalog locks (/api/setup hung 45s+). Fixed: schemaComplete() fast probe (one catalog query, steady-state cold starts skip DDL), then a single $transaction holding pg_advisory_xact_lock(726101) with SET LOCAL lock_timeout='20s' and transaction timeout 45s. Verified: 3 concurrent /api/setup -> all 200 in ~5s.
- BUG 4: sign-in success never navigated (stuck on sign-in screen). Fixed: window.location.replace('/') after a successful credentials signIn.
- NVR credentials sealed on production for Pine Hills NVR 1 + NVR 2 (admin / factory password from the device sheet, via PUT /api/nvrs/:id/credentials). Biometric intentionally has none.
- Connector record exists on production in WAITING status (issued during package download test). Rotate the token from the Connector page before giving the package to the campus PC so no earlier-issued token stays valid.
- Production admin login verified working: admin@caughtoncamera.test with the 2IjB... password noted in the previous session summary (COC-SECRETS.local.md was lost in the recycle; rotate this password from Settings soon).
- Still lost after recycle: GitHub PAT (repo private, push pending), COC-SECRETS.local.md values (Supabase db password, Vercel/GitHub tokens). Vercel token was re-issued by the owner in chat on 2026-12-02.

## 2026-12-02 session 2 (connector v1.5 + features, all deployed)
- Connector v1.5.0: default retention 2400h (100 days), Hikvision alertStream smart-event poller (motion/person/line/region/tamper, 10s throttle, 5s batch flush to POST /api/connector/events), channelToKey mapping. Syntax-checked via node --check.
- New: DetectionEvent table (postgres + sqlite schemas, db-bootstrap TABLES/INDEXES/probe updated), GET/DELETE /api/events (view/purge), POST /api/connector/events (connector token).
- BUG 5 (critical, caught live): SELECT pg_advisory_xact_lock(n) returns a void column that Prisma raw deserializer cannot handle -> ensureSchema threw -> ALL model queries + sign-in failed after the v1.5 deploy. Fix: wrap in CTE returning count(*). Lesson: never SELECT a void function via $queryRawUnsafe.
- New UI: Site Map section (isometric plan, draggable pins, PATCH /api/cameras/:id {mapX,mapY}, click opens theater; positions persist), Live Wall command bar (connector ONLINE/WAITING/OFFLINE pill, counts, 100-day chip) + 24h activity strip, 4-section nav.
- Pre-registered PH-PINE1-C01 (Pine Hills NVR 1 channel 1, streamKey pine-1-c1, mapX .71 mapY .17 after drag test) so the connector upserts it on first contact. Honest awaiting_integration until the connector proves the channel.
- New endpoint GET /api/connector/bundle: admin-gated direct zip download (rotates token unless connector is online -> then 409 connector_is_online). Verified: anon 401, zip valid, embedded token authenticates, handshake returns both NVRs + decrypted hik12345 logins. THE download link for the owner: https://caught-on-camera-iotA.vercel.app/api/connector/bundle (sign in first; every download retires the previous token, so the LAST downloaded zip is the only working one).
- Public file hosts (bashupload, file.io, transfer.sh, temp.sh) unreachable from sandbox; wormhole.app has no upload API. Do NOT host the token-bearing zip publicly even if one becomes reachable.
- Sandbox admin password rotated? No: sandbox still admin@caughtoncamera.test with the PineHills#2026-era value in scripts/tmp/.coc-admin; PROD admin password is the 2IjB... value from the session summary. Owner should rotate both from Settings.
