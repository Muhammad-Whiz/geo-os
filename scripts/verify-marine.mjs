#!/usr/bin/env node
// GEO OS verify script: Marine app over the live dev server.
// Targets http://localhost:3000/api/geoos/marine (Open-Meteo Marine API, keyless).
// Real upstream calls for two sea points (Gwadar offshore, Rotterdam offshore),
// typed null checks, a WMO sea state recompute, cache identity, and verbatim
// 400/upstream-failure paths. One retry per check for upstream flakiness;
// 429 backs off once. All numbers printed as observed.

const BASE = process.env.GEOOS_BASE ?? "http://localhost:3000";
const ROUTE = `${BASE}/api/geoos/marine`;
const ATTRIBUTION = "Data by Open-Meteo.com (CC BY 4.0)";

// WMO sea state code (table 3700) by significant wave height in metres.
// Mirrors src/lib/geoos/marine.ts: upper bound inclusive, 9 covers > 14 m.
const WMO = [
  [0, 0, "Calm (glassy)"],
  [0.1, 1, "Calm (rippled)"],
  [0.5, 2, "Smooth"],
  [1.25, 3, "Slight"],
  [2.5, 4, "Moderate"],
  [4, 5, "Rough"],
  [6, 6, "Very rough"],
  [9, 7, "High"],
  [14, 8, "Very high"],
];

function beaufortScale(h) {
  if (h === null || !Number.isFinite(h) || h < 0) return null;
  for (const [maxM, scale] of WMO) if (h <= maxM) return scale;
  return 9;
}

function beaufortName(h) {
  if (h === null || !Number.isFinite(h) || h < 0) return null;
  for (const [maxM, scale, name] of WMO) if (h <= maxM) return `${scale} (${name})`;
  return "9 (Phenomenal)";
}

const CURRENT_FIELDS = [
  "waveHeight",
  "waveDirectionDeg",
  "wavePeriodS",
  "windWaveHeightM",
  "swellWaveHeightM",
  "swellWavePeriodS",
  "seaSurfaceTemperatureC",
  "oceanCurrentVelocity",
  "oceanCurrentDirectionDeg",
];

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

function note(msg) {
  console.log(`NOTE ${msg}`);
}

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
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
    note(`429 rate limited, backing off ${wait}s and retrying once (noted, not asserted)`);
    await sleep(wait * 1000);
    r = await getJson(url);
  }
  return r;
}

async function withRetry(fn, label) {
  try {
    return await fn();
  } catch (e) {
    note(`attempt 1 for ${label} failed (${e.message}), retrying once in 3s`);
    await sleep(3000);
    return fn();
  }
}

// A 502 from our route means the upstream call failed; tolerate it with one
// retry, then report the verbatim error if upstream is down.
async function fetchPointWithRetry(lat, lon, label) {
  let r = await withRetry(() => getJsonWithBackoff(`${ROUTE}?lat=${lat}&lon=${lon}`), label);
  if (r.status === 502) {
    note(`${label} got upstream failure 502 (${String(r.body && r.body.error).slice(0, 200)}), retrying once in 5s`);
    await sleep(5000);
    r = await getJsonWithBackoff(`${ROUTE}?lat=${lat}&lon=${lon}`);
  }
  return r;
}

function numOrNullOk(v) {
  return v === null || (typeof v === "number" && Number.isFinite(v));
}

async function checkSeaPoint(lat, lon, label) {
  const r = await fetchPointWithRetry(lat, lon, label);
  check(`${label} http 200`, r.status === 200, `status=${r.status} body=${JSON.stringify(r.body).slice(0, 300)}`);
  if (r.status !== 200) {
    note(`${label} upstream appears down; verbatim error: ${JSON.stringify(r.body && r.body.error)}`);
    return null;
  }
  const body = r.body;

  // Upstream key echo: wave_height must be present in the units echo.
  check(`${label} wave_height key present in currentUnits`, body.currentUnits && typeof body.currentUnits.wave_height === "string", JSON.stringify(body.currentUnits ?? {}).slice(0, 120));
  check(`${label} waveHeight key present in current`, "waveHeight" in (body.current ?? {}), Object.keys(body.current ?? {}).join(","));
  check(`${label} attribution exact`, body.attribution === ATTRIBUTION, body.attribution);
  check(`${label} source open-meteo-marine`, body.source === "open-meteo-marine", body.source);

  // Typed check: every current value is null or a finite number.
  let typedOk = true;
  const typedDetail = {};
  for (const f of CURRENT_FIELDS) {
    const v = body.current ? body.current[f] : undefined;
    typedDetail[f] = v;
    if (!numOrNullOk(v)) typedOk = false;
  }
  check(`${label} current fields all number-or-null (typed)`, typedOk, JSON.stringify(typedDetail));
  check(`${label} oceanCurrentVelocityUnit is string`, typeof body.current.oceanCurrentVelocityUnit === "string", body.current.oceanCurrentVelocityUnit);
  check(`${label} current.time is string`, typeof body.current.time === "string", body.current.time);

  // Hourly rows: typed, and length 72 unless upstream returned fewer.
  const hourly = Array.isArray(body.hourly) ? body.hourly : [];
  let rowsTypedOk = true;
  for (const row of hourly) {
    if (typeof row.time !== "string" || !numOrNullOk(row.waveHeight) || !numOrNullOk(row.swellHeight) || !numOrNullOk(row.sstC)) {
      rowsTypedOk = false;
      break;
    }
  }
  check(`${label} hourly rows typed (time string, values number-or-null)`, rowsTypedOk && hourly.length > 0, `n=${hourly.length}`);
  if (hourly.length === 72) {
    check(`${label} hourly length 72 (3 days x 24)`, true, "n=72");
  } else {
    note(`${label} upstream returned ${hourly.length} hourly rows instead of 72; verbatim count noted, tolerant assertion applied`);
    check(`${label} hourly non-empty (tolerant)`, hourly.length > 0, `n=${hourly.length}`);
  }

  // Recompute summary from the returned hourly arrays.
  const waveVals = hourly.map((x) => x.waveHeight).filter((v) => v !== null);
  const sstVals = hourly.map((x) => x.sstC).filter((v) => v !== null);
  const maxWave = waveVals.length > 0 ? Math.max(...waveVals) : null;
  const meanSst = sstVals.length > 0 ? sstVals.reduce((a, b) => a + b, 0) / sstVals.length : null;
  const summary = body.summary ?? {};

  check(
    `${label} summary.maxWaveHeightM matches recomputed max of hourly`,
    maxWave === null ? summary.maxWaveHeightM === null : Math.abs(summary.maxWaveHeightM - maxWave) < 1e-9,
    `summary=${summary.maxWaveHeightM} recomputed=${maxWave}`
  );
  check(
    `${label} summary.meanSstC matches recomputed mean`,
    meanSst === null ? summary.meanSstC === null : Math.abs(summary.meanSstC - meanSst) < 1e-9,
    `summary=${summary.meanSstC} recomputed=${meanSst} samples=${sstVals.length}`
  );
  check(`${label} dominantSwellPeriodS number-or-null`, numOrNullOk(summary.dominantSwellPeriodS), String(summary.dominantSwellPeriodS));

  // WMO sea state consistency, recomputed from the returned max wave height.
  const expectMax = beaufortScale(maxWave);
  check(
    `${label} summary.beaufortMax within 0..9`,
    Number.isInteger(summary.beaufortMax?.scale) && summary.beaufortMax.scale >= 0 && summary.beaufortMax.scale <= 9,
    JSON.stringify(summary.beaufortMax)
  );
  check(
    `${label} beaufortMax consistent with WMO table for max wave ${maxWave}`,
    summary.beaufortMax?.scale === expectMax,
    `expected=${expectMax} (${beaufortName(maxWave)}) got=${summary.beaufortMax?.scale}`
  );
  const expectNow = beaufortScale(body.current?.waveHeight ?? null);
  check(
    `${label} beaufortNow consistent with current waveHeight ${body.current?.waveHeight ?? null}`,
    summary.beaufortNow?.scale === expectNow,
    `expected=${expectNow} got=${summary.beaufortNow?.scale}`
  );

  const nc = summary.nullCounts ?? {};
  const nullCountsOk =
    Number.isInteger(nc.hourlyWave) && Number.isInteger(nc.hourlySwell) && Number.isInteger(nc.hourlySst) &&
    nc.hourlyWave >= 0 && nc.hourlyWave <= hourly.length &&
    nc.hourlySwell >= 0 && nc.hourlySwell <= hourly.length &&
    nc.hourlySst >= 0 && nc.hourlySst <= hourly.length &&
    nc.hourlyWave + hourly.filter((x) => x.waveHeight !== null).length === hourly.length &&
    nc.hourlySwell + hourly.filter((x) => x.swellHeight !== null).length === hourly.length &&
    nc.hourlySst + hourly.filter((x) => x.sstC !== null).length === hourly.length;
  check(`${label} nullCounts consistent with hourly null census`, nullCountsOk, JSON.stringify({ ...nc, rows: hourly.length }));

  console.log(
    `OBSERVED ${label}: wave=${JSON.stringify(body.current.waveHeight)} m, period=${JSON.stringify(body.current.wavePeriodS)} s, waveDir=${JSON.stringify(body.current.waveDirectionDeg)} deg, sst=${JSON.stringify(body.current.seaSurfaceTemperatureC)} C, currentVel=${JSON.stringify(body.current.oceanCurrentVelocity)} ${body.current.oceanCurrentVelocityUnit}, maxWave3d=${summary.maxWaveHeightM} m, seaState=${summary.beaufortMax ? `${summary.beaufortMax.scale} (${summary.beaufortMax.name})` : "null"}, meanSst=${summary.meanSstC}, nulls=${JSON.stringify(summary.nullCounts)}, hourlyRows=${hourly.length}, cached=${body.cached}`
  );
  return body;
}

async function main() {
  console.log(`verify-marine against ${ROUTE}`);

  // 1. Capability JSON
  await (async () => {
    const r = await getJson(ROUTE);
    check("capability http 200", r.status === 200, `status=${r.status}`);
    check("capability app marine", r.body.app === "marine", r.body.app);
    check("capability lists wave_height", Array.isArray(r.body.currentVariables) && r.body.currentVariables.includes("wave_height"), JSON.stringify(r.body.currentVariables));
    check("capability null semantics documented", typeof r.body.nullSemantics === "string" && r.body.nullSemantics.includes("verbatim"), r.body.nullSemantics);
    check("capability attribution", r.body.attribution === ATTRIBUTION, r.body.attribution);
  })();

  // 2. Real sea point: Gwadar offshore 25.13, 62.32
  const gwadar = await checkSeaPoint(25.13, 62.32, "gwadar");
  // 3. Real sea point: Rotterdam offshore 51.95, 4.05
  const rotterdam = await checkSeaPoint(51.95, 4.05, "rotterdam");

  // 4. Cache: immediate second call is a hit and byte-identical apart from cached flag
  if (gwadar) {
    const c2 = await fetchPointWithRetry(25.13, 62.32, "cache second call");
    check("cache second call http 200", c2.status === 200, `status=${c2.status}`);
    check("cache second call cached true", c2.body.cached === true, `cached=${c2.body.cached}`);
    const strip = (b) => JSON.stringify({ ...b, cached: undefined });
    check("cache payload byte-identical apart from cached flag", strip(c2.body) === strip(gwadar), `identical=${strip(c2.body) === strip(gwadar)}`);
  }

  // 5. Verbatim 400s
  const e1 = await getJson(`${ROUTE}?lat=999&lon=62.32`);
  check("lat 999 http 400", e1.status === 400, `status=${e1.status} body=${JSON.stringify(e1.body).slice(0, 200)}`);
  check("lat 999 verbatim message", e1.body.error === "lat out of range: 999 (valid -90..90)", e1.body.error);
  const e2 = await getJson(`${ROUTE}?lat=25.13&lon=200`);
  check("lon 200 http 400", e2.status === 400, `status=${e2.status} body=${JSON.stringify(e2.body).slice(0, 200)}`);
  check("lon 200 verbatim message", e2.body.error === "lon out of range: 200 (valid -180..180)", e2.body.error);
  const e3 = await getJson(`${ROUTE}?lat=25.13`);
  check("missing lon http 400", e3.status === 400, `status=${e3.status}`);
  check("missing lon verbatim message", e3.body.error === "lon is required as a decimal degree number", e3.body.error);
  const e4 = await getJson(`${ROUTE}?lat=abc&lon=62.32`);
  check("non-numeric lat http 400", e4.status === 400, `status=${e4.status}`);
  check("non-numeric lat verbatim message", e4.body.error === "lat is not a number: abc", e4.body.error);

  // 6. Inland coordinate: honest outcome either way (verbatim upstream failure,
  //    or a 200 whose current fields are nulls preserved verbatim)
  const inland = await fetchPointWithRetry(31.55, 74.35, "inland lahore");
  if (inland.status === 200) {
    const cur = inland.body.current ?? {};
    const allNull = CURRENT_FIELDS.every((f) => cur[f] === null);
    const typed = CURRENT_FIELDS.every((f) => numOrNullOk(cur[f]));
    check("inland response typed nulls preserved", typed, JSON.stringify(cur).slice(0, 200));
    note(`inland lahore returned 200 with ${allNull ? "all-null current fields (grid has no marine value)" : "some marine values"}`);
    check("inland outcome acceptable (200 typed)", true, "200 path");
  } else if (inland.status === 502) {
    check("inland upstream failure surfaced verbatim", typeof inland.body.error === "string" && inland.body.error.length > 0, inland.body.error);
    note(`inland lahore verbatim upstream failure: ${inland.body.error}`);
  } else {
    check("inland outcome acceptable", false, `unexpected status ${inland.status}`);
  }

  console.log(`\n${pass}/${pass + fail} checks passed`);
  if (fail > 0) {
    console.log(`FAILED: ${failures.join(", ")}`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(`verify-marine fatal: ${e.message}`);
  process.exit(1);
});
