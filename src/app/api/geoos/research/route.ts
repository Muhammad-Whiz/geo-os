// GEO OS Research API: dept R methods (Moran's I, bootstrap CI, Welch t-test,
// Clark-Evans index) and dept W geoint tools (terrain line of sight over real
// DEM elevations, AOI change summary). All computation is delegated to the
// pure functions in src/lib/geoos/research.ts; this route adds validation,
// rate limiting and the real upstream elevation fetch for the LOS profile.
//
// Elevation upstreams, both keyless and real, tried in order:
// 1. Open-Meteo elevation (Copernicus DEM GLO-90)
// 2. Open-Topo-Data srtm90m (USGS/NASA SRTM 90 m)
// When an upstream fails its verbatim error is recorded in upstreamAttempts
// and surfaced; if both fail the request returns 502 with both reasons.

import { cacheGet, cacheSet, clientIp, fetchJsonVerbose, jsonError, rateLimit } from "@/lib/geoos/http";
import {
  ValidationError,
  aoiChangeSummary,
  bootstrapCi,
  clarkEvans,
  generatePattern,
  generateSampleAoiPair,
  generateValues,
  generateWelchGroups,
  lineOfSight,
  moransI,
  mulberry32,
  profileCoords,
  welchTTest,
  type MoranWeights,
  type LosSample,
} from "@/lib/geoos/research";

export const dynamic = "force-dynamic";

const OPERATIONS = new Set([
  "moran",
  "bootstrap",
  "welch",
  "clark-evans",
  "los",
  "los-samples",
  "aoi-diff",
  "sample",
]);
const OPERATION_LIST = "moran, bootstrap, welch, clark-evans, los, los-samples, aoi-diff, sample";

type Body = { operation?: unknown; params?: Record<string, unknown> | undefined };

function asObject(v: unknown, label: string): Record<string, unknown> {
  if (v === null || typeof v !== "object" || Array.isArray(v)) {
    throw new ValidationError(`${label} must be an object; got ${Array.isArray(v) ? "array" : typeof v}`);
  }
  return v as Record<string, unknown>;
}

function num(v: unknown, label: string): number {
  if (typeof v !== "number" || !Number.isFinite(v)) {
    throw new ValidationError(`${label} must be a finite number; got ${JSON.stringify(v) ?? String(v)}`);
  }
  return v;
}

function optNum(params: Record<string, unknown>, key: string): number | undefined {
  const v = params[key];
  if (v === undefined) return undefined;
  return num(v, `params.${key}`);
}

function numArray(v: unknown, label: string): number[] {
  if (!Array.isArray(v)) throw new ValidationError(`${label} must be an array of numbers; got ${typeof v}`);
  const out: number[] = [];
  for (let i = 0; i < v.length; i++) {
    const x = v[i];
    if (typeof x !== "number" || !Number.isFinite(x)) {
      throw new ValidationError(`${label}[${i}] is not a finite number; got ${JSON.stringify(x) ?? String(x)}`);
    }
    out.push(x);
  }
  return out;
}

function latLon(v: unknown, label: string): { lat: number; lon: number } {
  const o = asObject(v, label);
  return { lat: num(o.lat, `${label}.lat`), lon: num(o.lon, `${label}.lon`) };
}

type PointIn = { lat: number; lon: number; value?: number };

function pointsArray(v: unknown, label: string, withValue: boolean): PointIn[] {
  if (!Array.isArray(v)) throw new ValidationError(`${label} must be an array of point objects`);
  const out: PointIn[] = [];
  for (let i = 0; i < v.length; i++) {
    const o = asObject(v[i], `${label}[${i}]`);
    if (typeof o.lat !== "number" || !Number.isFinite(o.lat)) {
      throw new ValidationError(`${label}[${i}].lat is not a finite number; got ${JSON.stringify(o.lat) ?? String(o.lat)}`);
    }
    if (typeof o.lon !== "number" || !Number.isFinite(o.lon)) {
      throw new ValidationError(`${label}[${i}].lon is not a finite number; got ${JSON.stringify(o.lon) ?? String(o.lon)}`);
    }
    if (withValue && (typeof o.value !== "number" || !Number.isFinite(o.value))) {
      throw new ValidationError(`${label}[${i}].value is not a finite number; got ${JSON.stringify(o.value) ?? String(o.value)}`);
    }
    out.push(withValue ? { lat: o.lat, lon: o.lon, value: o.value as number } : { lat: o.lat, lon: o.lon });
  }
  return out;
}

// ------------------------------------------------------------ elevation

type ElevResult = { elevations: number[]; source: string; upstreamAttempts: { source: string; error: string }[] };

function rounded(coords: { lat: number; lon: number }[]): { lat: number; lon: number }[] {
  return coords.map((c) => ({ lat: Number(c.lat.toFixed(6)), lon: Number(c.lon.toFixed(6)) }));
}

async function fetchProfileElevations(coords: { lat: number; lon: number }[]): Promise<ElevResult> {
  const attempts: { source: string; error: string }[] = [];
  const n = coords.length;
  const lats = coords.map((c) => c.lat).join(",");
  const lons = coords.map((c) => c.lon).join(",");

  try {
    const raw = (await fetchJsonVerbose(
      `https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lons}`
    )) as { elevation?: unknown };
    const arr = raw?.elevation;
    if (!Array.isArray(arr) || arr.length !== n || arr.some((e) => typeof e !== "number" || !Number.isFinite(e))) {
      throw new Error(
        `Open-Meteo elevation returned an unexpected body for ${n} points: ${JSON.stringify(raw).slice(0, 300)}`
      );
    }
    return { elevations: arr as number[], source: "Open-Meteo elevation (Copernicus DEM GLO-90, keyless)", upstreamAttempts: attempts };
  } catch (e) {
    attempts.push({ source: "Open-Meteo elevation", error: e instanceof Error ? e.message : String(e) });
  }

  try {
    const locs = coords.map((c) => `${c.lat},${c.lon}`).join("|");
    const raw = (await fetchJsonVerbose(
      `https://api.opentopodata.org/v1/srtm90m?locations=${encodeURIComponent(locs)}`
    )) as { status?: unknown; results?: unknown };
    const results = raw?.results;
    if (!Array.isArray(results) || results.length !== n) {
      throw new Error(
        `Open-Topo-Data srtm90m returned ${Array.isArray(results) ? results.length : "no"} results for ${n} points: ${JSON.stringify(raw).slice(0, 300)}`
      );
    }
    const elevations: number[] = [];
    const gaps: number[] = [];
    for (let i = 0; i < results.length; i++) {
      const row = asObject(results[i], `results[${i}]`);
      const e = row.elevation;
      if (typeof e !== "number" || !Number.isFinite(e)) {
        gaps.push(i);
      } else {
        elevations.push(e);
      }
    }
    if (gaps.length > 0) {
      throw new Error(
        `Open-Topo-Data srtm90m returned null elevation at sample indices ${gaps.slice(0, 10).join(", ")}${gaps.length > 10 ? ` and ${gaps.length - 10} more` : ""} (open water or DEM gap); pick a profile over land`
      );
    }
    return { elevations, source: "Open-Topo-Data srtm90m (USGS/NASA SRTM 90 m, keyless)", upstreamAttempts: attempts };
  } catch (e) {
    attempts.push({ source: "Open-Topo-Data srtm90m", error: e instanceof Error ? e.message : String(e) });
  }

  throw new Error(
    `both elevation upstreams failed; ${attempts.map((a) => `${a.source}: ${a.error}`).join(" | ")}`
  );
}

// ---------------------------------------------------------------- handler

export async function GET() {
  return Response.json({
    app: "research",
    departments: {
      R: "Research and Scientific Analysis: Moran's I, bootstrap CI, Welch t-test, Clark-Evans index",
      W: "Geospatial Intelligence and Public Safety: terrain line of sight over real DEM, AOI change summary",
    },
    operations: [
      { id: "moran", params: { points: "[{lat, lon, value}]", weights: '"knn" | "band"', k: "optional int (knn, default 4)", bandM: "required meters for band", permutations: "optional 99..9999 (default 999)", seed: "optional int (default 20240517)" }, description: "global Moran's I, row-standardized symmetrized weights, seeded permutation pseudo p-value" },
      { id: "bootstrap", params: { values: "number[]", statistic: '"mean" | "proportion"', level: "optional 0..1 (default 0.95)", iterations: "optional 100..20000 (default 2000)", seed: "optional int" }, description: "deterministic iid bootstrap percentile and basic CIs" },
      { id: "welch", params: { groupA: "number[]", groupB: "number[]" }, description: "Welch t-test with Welch-Satterthwaite df, exact two-sided p via incomplete beta, Cohen's d and Hedges' g" },
      { id: "clark-evans", params: { points: "[{lat, lon}]", studyArea: '"bbox" | "hull"', simulations: "optional 99..9999 (default 999)", seed: "optional int" }, description: "Clark-Evans nearest neighbor index with naive closed forms and a seeded Monte Carlo CSR null in the same study area" },
      { id: "los", params: { observer: "{lat, lon}", target: "{lat, lon}", samples: "optional 2..100 (default 40)", observerHeightM: "optional (default 2)", targetHeightM: "optional (default 2)", refractionK: "optional (default 1.0; 1.33 standard refraction)" }, description: "fetches real DEM elevations for the great-circle profile then computes terrain line of sight with curvature correction" },
      { id: "los-samples", params: { samples: "[{lat, lon, elevationM}]", observerHeightM: "optional", targetHeightM: "optional", refractionK: "optional" }, description: "pure line of sight from provided elevation samples (no upstream call)" },
      { id: "aoi-diff", params: { before: "FeatureCollection", after: "FeatureCollection", keyProperty: "optional string (default id when present)" }, description: "AOI change summary: added, removed, geometry-changed, unchanged counts with centroid shifts and area deltas in keyed mode" },
      { id: "sample", params: { kind: "moran-gradient | moran-random | points-clustered | points-grid | points-dispersed | points-random | values | proportion | welch-groups | aoi-pair", count: "optional int", seed: "optional int" }, description: "deterministic synthetic samples for the app flows (labeled synthetic everywhere)" },
    ],
    notes: [
      "every stochastic step is seeded (mulberry32) so results are reproducible; no Math.random is used",
      "elevation upstreams for op los: Open-Meteo elevation first, Open-Topo-Data srtm90m second, verbatim upstream errors are returned when both fail",
      "op los-samples and every dept R method run without any upstream call",
    ],
  });
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(ip, 120, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 120 research requests per minute; retry after ${rl.retryAfterSec}s`);
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch (e) {
    return jsonError(400, `request body is not valid JSON: ${(e as Error).message}`);
  }
  const operation = typeof body.operation === "string" ? body.operation : "";
  if (!OPERATIONS.has(operation)) {
    return jsonError(400, `operation must be one of ${OPERATION_LIST}; got "${operation}"`);
  }
  const params = asObject(body.params ?? {}, "params");

  try {
    if (operation === "moran") {
      const pts = pointsArray(params.points, "params.points", true);
      const weights = (params.weights ?? "knn") as MoranWeights;
      const result = moransI(
        pts.map((p) => ({ lat: p.lat, lon: p.lon, value: p.value as number })),
        {
          weights,
          k: optNum(params, "k"),
          bandM: optNum(params, "bandM"),
          permutations: optNum(params, "permutations"),
          seed: optNum(params, "seed"),
        }
      );
      return Response.json({ operation, result });
    }

    if (operation === "bootstrap") {
      const values = numArray(params.values, "params.values");
      const statistic = params.statistic === undefined ? "mean" : params.statistic;
      if (statistic !== "mean" && statistic !== "proportion") {
        throw new ValidationError(`params.statistic must be "mean" or "proportion"; got ${JSON.stringify(statistic)}`);
      }
      const result = bootstrapCi(values, {
        statistic,
        level: optNum(params, "level"),
        iterations: optNum(params, "iterations"),
        seed: optNum(params, "seed"),
      });
      return Response.json({ operation, result });
    }

    if (operation === "welch") {
      const a = numArray(params.groupA, "params.groupA");
      const b = numArray(params.groupB, "params.groupB");
      return Response.json({ operation, result: welchTTest(a, b) });
    }

    if (operation === "clark-evans") {
      const pts = pointsArray(params.points, "params.points", false);
      const studyArea = params.studyArea === undefined ? "bbox" : params.studyArea;
      if (studyArea !== "bbox" && studyArea !== "hull") {
        throw new ValidationError(`params.studyArea must be "bbox" or "hull"; got ${JSON.stringify(studyArea)}`);
      }
      const result = clarkEvans(pts, {
        studyArea,
        simulations: optNum(params, "simulations"),
        seed: optNum(params, "seed"),
      });
      return Response.json({ operation, result });
    }

    if (operation === "los" || operation === "los-samples") {
      const obsH = optNum(params, "observerHeightM") ?? 2;
      const tgtH = optNum(params, "targetHeightM") ?? 2;
      const k = optNum(params, "refractionK") ?? 1.0;
      if (operation === "los-samples") {
        const raw = params.samples;
        if (!Array.isArray(raw)) throw new ValidationError("params.samples must be an array of {lat, lon, elevationM}");
        const samples: LosSample[] = raw.map((s, i) => {
          const o = asObject(s, `params.samples[${i}]`);
          return {
            lat: num(o.lat, `params.samples[${i}].lat`),
            lon: num(o.lon, `params.samples[${i}].lon`),
            elevationM: num(o.elevationM, `params.samples[${i}].elevationM`),
          };
        });
        return Response.json({
          operation,
          profileSource: "provided elevation samples (no upstream call)",
          upstreamAttempts: [],
          result: lineOfSight(samples, { observerHeightM: obsH, targetHeightM: tgtH, refractionK: k }),
        });
      }
      const observer = latLon(params.observer, "params.observer");
      const target = latLon(params.target, "params.target");
      const nReq = optNum(params, "samples") ?? 40;
      if (!Number.isInteger(nReq) || nReq < 2 || nReq > 100) {
        throw new ValidationError(`params.samples must be an integer between 2 and 100 for the upstream elevation request; got ${nReq}`);
      }
      const cacheKey = `research-los:${observer.lat.toFixed(5)},${observer.lon.toFixed(5)},${target.lat.toFixed(5)},${target.lon.toFixed(5)},${nReq},${obsH},${tgtH},${k}`;
      const cached = cacheGet<ElevResult>(cacheKey);
      const coords = rounded(profileCoords(observer, target, nReq));
      let elev: ElevResult;
      if (cached) {
        elev = cached;
      } else {
        elev = await fetchProfileElevations(coords);
        cacheSet(cacheKey, elev, 600_000);
      }
      const samples: LosSample[] = coords.map((c, i) => ({
        lat: c.lat,
        lon: c.lon,
        elevationM: elev.elevations[i],
      }));
      return Response.json({
        operation,
        profileSource: elev.source,
        upstreamAttempts: elev.upstreamAttempts,
        result: lineOfSight(samples, { observerHeightM: obsH, targetHeightM: tgtH, refractionK: k }),
      });
    }

    if (operation === "aoi-diff") {
      const before: unknown = params.before;
      const after: unknown = params.after;
      const keyProperty = typeof params.keyProperty === "string" ? params.keyProperty : undefined;
      return Response.json({ operation, result: aoiChangeSummary(before, after, { keyProperty }) });
    }

    // sample
    const kind = typeof params.kind === "string" ? params.kind : "";
    const count = optNum(params, "count") ?? 120;
    const seed = optNum(params, "seed") ?? 20240517;
    if (!Number.isInteger(count) || count < 2 || count > 2000) {
      throw new ValidationError(`params.count must be an integer between 2 and 2000; got ${count}`);
    }
    const patternKinds: Record<string, Parameters<typeof generatePattern>[0]> = {
      "points-clustered": "clustered",
      "points-grid": "grid",
      "points-dispersed": "dispersed",
      "points-random": "random",
    };
    if (kind === "moran-gradient" || kind === "moran-random") {
      return Response.json({
        operation,
        synthetic: true,
        result: generatePattern(kind === "moran-gradient" ? "gradient" : "random", count, seed),
      });
    }
    if (kind in patternKinds) {
      return Response.json({ operation, synthetic: true, result: generatePattern(patternKinds[kind], count, seed) });
    }
    if (kind === "values") {
      return Response.json({ operation, synthetic: true, result: generateValues(count, seed) });
    }
    if (kind === "proportion") {
      const rng = mulberry32(seed);
      return Response.json({
        operation,
        synthetic: true,
        result: Array.from({ length: count }, () => (rng() < 0.45 ? 0 : 1)),
        note: "seeded binary sample with target proportion 0.45 (deterministic)",
      });
    }
    if (kind === "welch-groups") {
      return Response.json({ operation, synthetic: true, result: generateWelchGroups(count, seed) });
    }
    if (kind === "aoi-pair") {
      const pair = generateSampleAoiPair();
      return Response.json({ operation, synthetic: true, result: pair });
    }
    return jsonError(400, `params.kind must be one of moran-gradient, moran-random, points-clustered, points-grid, points-dispersed, points-random, values, proportion, welch-groups, aoi-pair; got "${kind}"`);
  } catch (e) {
    if (e instanceof ValidationError) return jsonError(400, e.message);
    return jsonError(502, e instanceof Error ? e.message : String(e));
  }
}
