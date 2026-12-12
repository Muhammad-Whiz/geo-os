#!/usr/bin/env node
// GEO OS verify script: geocoding search app over the live dev server.
// Targets http://localhost:3000/api/geoos/geocode (OpenStreetMap Nominatim).
// One automatic retry per check for upstream flakiness; 429 backs off once.
// Zero results from a nonsense query is asserted as a valid outcome, not an error.

const BASE = process.env.GEOOS_BASE ?? "http://localhost:3000";
const ROUTE = `${BASE}/api/geoos/geocode`;
const ATTRIBUTION = "Search by OpenStreetMap Nominatim";
const EMPTY_Q_MESSAGE = "q (search text) is required";

let pass = 0;
let fail = 0;
const failures = [];

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function check(name, cond, detail) {
  const d = detail === undefined ? "" : ` :: ${String(detail).slice(0, 300)}`;
  if (cond) {
    pass += 1;
    console.log(`PASS ${name}${d}`);
  } else {
    fail += 1;
    failures.push(name);
    console.log(`FAIL ${name}${d}`);
  }
}

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(25000) });
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = { parseError: `response was not JSON (HTTP ${res.status})` };
  }
  return { status: res.status, body };
}

async function getJsonWithBackoff(url) {
  let r = await getJson(url);
  if (r.status === 429) {
    const wait = Math.min(70, Number(r.body && r.body.retryAfterSec) || 15);
    console.log(`NOTE 429 rate limited, backing off ${wait}s and retrying once (noted, not asserted)`);
    await sleep(wait * 1000);
    r = await getJson(url);
  }
  return r;
}

async function withRetry(fn, label) {
  try {
    return await fn();
  } catch (e) {
    console.log(`NOTE attempt 1 for ${label} failed (${e.message}), retrying once in 3s`);
    await sleep(3000);
    return fn();
  }
}

async function section(label, fn) {
  try {
    await fn();
  } catch (e) {
    fail += 1;
    failures.push(label);
    console.log(`FAIL ${label} :: upstream/transport error after retry: ${e.message}`);
  }
}

async function main() {
  console.log(`verify-geocode against ${ROUTE}`);

  // 1. Forward search: Karachi
  await section("karachi", async () => {
    const r = await withRetry(() => getJsonWithBackoff(`${ROUTE}?q=${encodeURIComponent("Karachi")}&limit=5`), "karachi");
    check("karachi http 200", r.status === 200, `status=${r.status} body=${JSON.stringify(r.body).slice(0, 300)}`);
    const list = Array.isArray(r.body && r.body.results) ? r.body.results : [];
    const first = list[0] ?? {};
    check("karachi results non-empty", list.length > 0, `n=${list.length}`);
    check("karachi displayName contains Karachi", typeof first.displayName === "string" && /karachi/i.test(first.displayName), first.displayName);
    check("karachi lat within 24.7..24.95", Number.isFinite(first.lat) && first.lat >= 24.7 && first.lat <= 24.95, `lat=${first.lat}`);
    check("karachi lon within 66.9..67.3", Number.isFinite(first.lon) && first.lon >= 66.9 && first.lon <= 67.3, `lon=${first.lon}`);
    check("karachi source nominatim", r.body.source === "nominatim", r.body.source);
    check("karachi attribution exact", r.body.attribution === ATTRIBUTION, r.body.attribution);
    check("karachi bbox is [w,s,e,n] numbers", Array.isArray(first.bbox) && first.bbox.length === 4 && first.bbox.every(Number.isFinite), JSON.stringify(first.bbox));
    check("karachi bbox contains the point", Array.isArray(first.bbox) && first.bbox.length === 4 && first.bbox[0] <= first.lon && first.lon <= first.bbox[2] && first.bbox[1] <= first.lat && first.lat <= first.bbox[3], JSON.stringify(first.bbox));
    check("karachi address object present", first.address && typeof first.address === "object" && !Array.isArray(first.address), JSON.stringify(first.address).slice(0, 120));
    check("karachi importance numeric", Number.isFinite(first.importance), `importance=${first.importance}`);
    console.log(`OBSERVED karachi first hit: ${JSON.stringify({ displayName: first.displayName, lat: first.lat, lon: first.lon, type: first.type, class: first.class, importance: first.importance, bbox: first.bbox })}`);
  });

  // 2. Forward search: Berlin Hbf
  await section("berlin hbf", async () => {
    const r = await withRetry(() => getJsonWithBackoff(`${ROUTE}?q=${encodeURIComponent("Berlin Hbf")}&limit=5`), "berlin hbf");
    check("berlin http 200", r.status === 200, `status=${r.status}`);
    const list = Array.isArray(r.body && r.body.results) ? r.body.results : [];
    const first = list[0] ?? {};
    check("berlin results non-empty", list.length > 0, `n=${list.length}`);
    check("berlin displayName contains Berlin", typeof first.displayName === "string" && /berlin/i.test(first.displayName), first.displayName);
    check("berlin lat within 52.3..52.7", Number.isFinite(first.lat) && first.lat >= 52.3 && first.lat <= 52.7, `lat=${first.lat}`);
    check("berlin lon within 13.0..13.6", Number.isFinite(first.lon) && first.lon >= 13.0 && first.lon <= 13.6, `lon=${first.lon}`);
    console.log(`OBSERVED berlin first hit: ${JSON.stringify({ displayName: first.displayName, lat: first.lat, lon: first.lon, type: first.type, class: first.class })}`);
  });

  // 3. Nonsense query: zero results is a valid outcome, not an error
  await section("nonsense", async () => {
    const r = await withRetry(() => getJsonWithBackoff(`${ROUTE}?q=${encodeURIComponent("zxq wkfv blqzz 12345 nonsense")}&limit=5`), "nonsense");
    check("nonsense http 200", r.status === 200, `status=${r.status}`);
    check("nonsense zero results valid outcome", Array.isArray(r.body.results) && r.body.results.length === 0, `n=${r.body.results ? r.body.results.length : "not-array"}`);
    check("nonsense carries no error field", !("error" in (r.body || {})), JSON.stringify(r.body).slice(0, 200));
    check("nonsense still carries attribution", r.body.attribution === ATTRIBUTION, r.body.attribution);
  });

  // 4. Reverse geocode: Brandenburg Gate
  await section("reverse brandenburg gate", async () => {
    const r = await withRetry(() => getJsonWithBackoff(`${ROUTE}?reverse=1&lat=52.5163&lon=13.3777`), "reverse");
    check("reverse http 200", r.status === 200, `status=${r.status} body=${JSON.stringify(r.body).slice(0, 300)}`);
    const list = Array.isArray(r.body && r.body.results) ? r.body.results : [];
    check("reverse one result", list.length === 1, `n=${list.length}`);
    const first = list[0] ?? {};
    check("reverse displayName non-empty", typeof first.displayName === "string" && first.displayName.length > 0, first.displayName);
    check("reverse address country is Germany", first.address && first.address.country === "Germany", first.address ? first.address.country : "no address");
    console.log(`OBSERVED reverse hit: ${JSON.stringify({ displayName: first.displayName, address: first.address, lat: first.lat, lon: first.lon })}`);
  });

  // 5. Cache: identical second call returns cached true with identical payload
  await section("cache", async () => {
    const c1 = await withRetry(() => getJsonWithBackoff(`${ROUTE}?q=${encodeURIComponent("Karachi")}&limit=5`), "cache call 1");
    const c2 = await withRetry(() => getJsonWithBackoff(`${ROUTE}?q=${encodeURIComponent("Karachi")}&limit=5`), "cache call 2");
    check("cache second call cached true", c2.body.cached === true, `first=${c1.body.cached} second=${c2.body.cached}`);
    check("cache payloads identical", JSON.stringify(c1.body.results) === JSON.stringify(c2.body.results), `results equal=${JSON.stringify(c1.body.results) === JSON.stringify(c2.body.results)}`);
    check("cache second call http 200", c2.status === 200, `status=${c2.status}`);
  });

  // 6. Verbatim error paths
  await section("errors", async () => {
    const e1 = await getJson(`${ROUTE}?q=`);
    check("empty q http 400", e1.status === 400, `status=${e1.status} body=${JSON.stringify(e1.body).slice(0, 200)}`);
    check("empty q verbatim message", e1.body.error === EMPTY_Q_MESSAGE, e1.body.error);
    const e2 = await getJson(ROUTE);
    check("missing q http 400", e2.status === 400, `status=${e2.status}`);
    check("missing q verbatim message", e2.body.error === EMPTY_Q_MESSAGE, e2.body.error);
    const e3 = await getJson(`${ROUTE}?q=Karachi&limit=0`);
    check("limit 0 http 400", e3.status === 400, `status=${e3.status}`);
    check("limit 0 verbatim message", typeof e3.body.error === "string" && e3.body.error.startsWith("limit must be an integer between 1 and 50"), e3.body.error);
    const e4 = await getJson(`${ROUTE}?reverse=1`);
    check("reverse missing coords http 400", e4.status === 400, `status=${e4.status}`);
    check("reverse missing coords verbatim message", e4.body.error === "lat and lon are required for reverse geocoding", e4.body.error);
    const e5 = await getJson(`${ROUTE}?reverse=1&lat=999&lon=13.3777`);
    check("reverse out-of-range lat http 400", e5.status === 400, `status=${e5.status}`);
    check("reverse out-of-range lat verbatim message", typeof e5.body.error === "string" && e5.body.error.startsWith("lat out of range"), e5.body.error);
  });

  // 7. Rate limit behavior: noted, not asserted; these hit the in-memory cache
  await section("rate limit note", async () => {
    const burst = [0, 1, 2, 3, 4, 5].map(() => getJson(`${ROUTE}?q=Karachi&limit=5`));
    const rs = await Promise.all(burst);
    const n429 = rs.filter((x) => x.status === 429).length;
    const n200 = rs.filter((x) => x.status === 200).length;
    console.log(`NOTE rate limit probe: 6 parallel cached calls -> ${n200} x 200, ${n429} x 429 (cap is 30/min/IP; not asserted)`);
  });

  console.log(`\n${pass}/${pass + fail} checks passed`);
  if (fail > 0) {
    console.log(`FAILED: ${failures.join(", ")}`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(`verify-geocode fatal: ${e.message}`);
  process.exit(1);
});
