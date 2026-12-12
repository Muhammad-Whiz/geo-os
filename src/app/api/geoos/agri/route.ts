// GEO OS agriculture and forestry API route (department K). GET ops serve
// archive-backed growing-season climate and the trailing-window fire-weather
// index; POST ops run geometry audits and raster band tools on submitted
// payloads. Validation errors return 400 verbatim; upstream archive failures
// return 502 with the verbatim upstream message. No synthetic data anywhere.
import { clientIp, jsonError } from "@/lib/geoos/http";
import { rateLimit } from "@/lib/rate-limit";
import { parseTiffBuffer } from "@/lib/geoos/raster-analysis";
import {
  AGRI_ATTRIBUTION,
  AGRI_SOURCE_ARCHIVE,
  FIRE_PROTOTYPE_NOTE,
  auditParcelGeometry,
  canopyIndexAnalysis,
  cropWaterUse,
  fetchAgriArchive,
  fetchFireWeatherWindow,
  fieldMarginStats,
  frostDates,
  growingDegreeDays,
  isFiniteNumber,
  validateLatLon,
  zoneHeatUnits,
} from "@/lib/geoos/agri";

export const dynamic = "force-dynamic";

const CACHE_TTL_MS = 15 * 60 * 1000;
const CACHE_CAP = 100;

const globalForAgri = globalThis as unknown as {
  geoosAgriCache?: Map<string, { value: Record<string, unknown>; expires: number }>;
};
const cache = (globalForAgri.geoosAgriCache ??= new Map());

function cacheGet(key: string): Record<string, unknown> | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (hit.expires < Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return hit.value;
}

function cacheSet(key: string, value: Record<string, unknown>) {
  cache.set(key, { value, expires: Date.now() + CACHE_TTL_MS });
  while (cache.size > CACHE_CAP) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

const CAPABILITY = {
  app: "agri",
  department: "K",
  title: "Agriculture and Forestry tools",
  endpoint: "/api/geoos/agri",
  methods: ["GET", "POST"],
  getOps: {
    climate: {
      description: "Growing degree days, frost dates and FAO-56 crop water use from the Open-Meteo Archive API (ERA5 reanalysis, keyless)",
      params: {
        lat: "decimal degrees, -90..90 (required)",
        lon: "decimal degrees, -180..180 (required)",
        startYear: "integer in 1940..current year (default current year minus 3)",
        endYear: "integer >= startYear (default current year minus 1, cap 31 years per request)",
        baseC: "growing degree day base temperature in C (default 10)",
        capC: "optional upper temperature cap in C; empty means uncapped",
        kc: "FAO-56 single crop coefficient for ETc = Kc x ET0 (default 1.0, range 0..3)",
        frostC: "frost threshold on daily tmin in C (default 0)",
      },
    },
    fire: {
      description: "Fosberg (1971) prototype fire-weather index over the trailing archive window (reanalysis of the recent past, not a forecast)",
      params: {
        lat: "decimal degrees, -90..90 (required)",
        lon: "decimal degrees, -180..180 (required)",
        days: "integer 1..30 (default 7); the window ends 6 days ago to stay inside ERA5 availability",
      },
      indexNote: FIRE_PROTOTYPE_NOTE,
    },
  },
  postOps: {
    "parcel-audit": {
      description: "Geodesic area, perimeter, ring closure and RFC 7946 winding audit of a GeoJSON Polygon/MultiPolygon set",
      body: { op: "parcel-audit", geojson: "FeatureCollection, Feature or geometry (required)" },
    },
    "margin-stats": {
      description: "Field margin and hedgerow candidate statistics from stored boundary vertices",
      body: { op: "margin-stats", geojson: "GeoJSON polygons (required)", hedgerowMinLengthM: "number >= 0 (required)" },
    },
    "heat-units": {
      description: "Crop heat-unit zoning of a georeferenced single-band GeoTIFF with per-row spherical pixel areas",
      body: { op: "heat-units", geotiffBase64: "base64 GeoTIFF (required)", bandIndex: "1-based band number (required)", thresholds: "array of 1..12 finite numbers (required)" },
    },
    canopy: {
      description: "NDVI canopy cover analysis of a multiband GeoTIFF using the shared raster-analysis NDVI primitive",
      body: { op: "canopy", geotiffBase64: "base64 GeoTIFF (required)", redBand: "1-based red band (required)", nirBand: "1-based NIR band (required)", coverThreshold: "number in -1..1 (required)" },
    },
  },
  nullSemantics: "a null in an archive row means the reanalysis grid has no value for that variable on that day; nulls are preserved verbatim, skipped in sums and counted, never filled",
  attribution: AGRI_ATTRIBUTION,
  sources: [AGRI_SOURCE_ARCHIVE],
  rateLimit: "60 calls per minute per IP",
  cache: "in-memory, 15 min TTL, cap 100, GET ops only, honest cached flag",
};

function parseNumberParam(p: URLSearchParams, name: string): { ok: true; value: number } | { ok: false; message: string } {
  const raw = p.get(name);
  if (raw === null || raw.trim() === "") return { ok: false, message: `${name} is required as a number` };
  const v = Number(raw);
  if (!Number.isFinite(v)) return { ok: false, message: `${name} is not a finite number: ${raw}` };
  return { ok: true, value: v };
}

function parseCoordParam(p: URLSearchParams, name: "lat" | "lon"): { ok: true; value: number } | { ok: false; message: string } {
  const raw = p.get(name);
  if (raw === null || raw.trim() === "") return { ok: false, message: `${name} is required as a decimal degree number` };
  const v = Number(raw);
  if (!Number.isFinite(v)) return { ok: false, message: `${name} is not a number: ${raw}` };
  try {
    validateLatLon(name === "lat" ? v : 0, name === "lon" ? v : 0);
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  return { ok: true, value: v };
}

export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const op = p.get("op");

  if (op === null) return Response.json(CAPABILITY);

  const ip = clientIp(req);
  const rl = rateLimit(`agri:${ip}`, 60, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 60 calls per minute; retry after ${rl.retryAfterSec}s`);

  const latP = parseCoordParam(p, "lat");
  const lonP = parseCoordParam(p, "lon");

  if (op === "climate") {
    if (!latP.ok) return jsonError(400, latP.message);
    if (!lonP.ok) return jsonError(400, lonP.message);
    const thisYear = new Date().getUTCFullYear();
    const startYearRaw = p.get("startYear");
    const endYearRaw = p.get("endYear");
    const startYear = startYearRaw === null || startYearRaw === "" ? thisYear - 3 : Number(startYearRaw);
    const endYear = endYearRaw === null || endYearRaw === "" ? thisYear - 1 : Number(endYearRaw);
    if (!Number.isInteger(startYear)) return jsonError(400, `startYear must be an integer; got ${startYearRaw ?? "(default)"}`);
    if (!Number.isInteger(endYear)) return jsonError(400, `endYear must be an integer; got ${endYearRaw ?? "(default)"}`);
    if (startYear < 1940 || startYear > thisYear) return jsonError(400, `startYear must be an integer in 1940..${thisYear}; got ${startYear}`);
    if (endYear < 1940 || endYear > thisYear) return jsonError(400, `endYear must be an integer in 1940..${thisYear}; got ${endYear}`);
    if (endYear < startYear) return jsonError(400, `endYear ${endYear} is before startYear ${startYear}`);
    if (endYear - startYear > 30) return jsonError(400, `year range ${startYear}..${endYear} spans ${endYear - startYear + 1} years; the archive tool caps at 31 years per request`);
    const baseP = p.get("baseC") === null || p.get("baseC") === "" ? { ok: true as const, value: 10 } : parseNumberParam(p, "baseC");
    if (!baseP.ok) return jsonError(400, baseP.message);
    const capRaw = p.get("capC");
    const capC = capRaw === null || capRaw === "" ? null : Number(capRaw);
    if (capC !== null && !Number.isFinite(capC)) return jsonError(400, `capC is not a finite number: ${capRaw}`);
    if (capC !== null && capC <= baseP.value) return jsonError(400, `growing degree day capC must be greater than baseC ${baseP.value}; got ${capC}`);
    const kcP = p.get("kc") === null || p.get("kc") === "" ? { ok: true as const, value: 1 } : parseNumberParam(p, "kc");
    if (!kcP.ok) return jsonError(400, kcP.message);
    if (kcP.value < 0 || kcP.value > 3) return jsonError(400, `cropWaterUse kc must be a finite number between 0 and 3; got ${kcP.value}`);
    const frostP = p.get("frostC") === null || p.get("frostC") === "" ? { ok: true as const, value: 0 } : parseNumberParam(p, "frostC");
    if (!frostP.ok) return jsonError(400, frostP.message);

    const key = `agri:climate:${latP.value.toFixed(2)},${lonP.value.toFixed(2)}:${startYear}:${endYear}:${baseP.value}:${capC}:${kcP.value}:${frostP.value}`;
    const cached = cacheGet(key);
    if (cached) return Response.json({ ...cached, cached: true });

    try {
      const archive = await fetchAgriArchive(latP.value, lonP.value, startYear, endYear);
      const gdd = growingDegreeDays(archive.rows, { baseC: baseP.value, capC });
      const years: number[] = [];
      for (let y = startYear; y <= endYear; y++) years.push(y);
      const frost = years.map((y) => frostDates(archive.rows, y, frostP.value));
      const bounded = frost.filter((f) => f.frostFreeDays !== null);
      const boundedSorted = [...bounded].sort((a, b) => (a.frostFreeDays as number) - (b.frostFreeDays as number));
      const medianFrostFreeDays =
        boundedSorted.length === 0
          ? null
          : boundedSorted.length % 2 === 1
            ? boundedSorted[(boundedSorted.length - 1) / 2].frostFreeDays
            : ((boundedSorted[boundedSorted.length / 2 - 1].frostFreeDays as number) + (boundedSorted[boundedSorted.length / 2].frostFreeDays as number)) / 2;
      const water = cropWaterUse(archive.rows, kcP.value);
      const out: Record<string, unknown> = {
        lat: archive.lat,
        lon: archive.lon,
        gridElevationM: archive.gridElevationM,
        timezone: archive.timezone,
        requestedYears: archive.requestedYears,
        dailyUnits: archive.dailyUnits,
        rows: archive.rows,
        nullCounts: archive.nullCounts,
        gdd,
        frost,
        frostSummary: {
          thresholdC: frostP.value,
          yearsWithBothBounds: bounded.length,
          medianFrostFreeDays,
        },
        water,
        source: archive.source,
        attribution: archive.attribution,
        fetchedAt: archive.fetchedAt,
      };
      cacheSet(key, out);
      return Response.json({ ...out, cached: false });
    } catch (e) {
      return jsonError(502, e instanceof Error ? e.message : String(e), { attribution: AGRI_ATTRIBUTION });
    }
  }

  if (op === "fire") {
    if (!latP.ok) return jsonError(400, latP.message);
    if (!lonP.ok) return jsonError(400, lonP.message);
    const daysRaw = p.get("days");
    const days = daysRaw === null || daysRaw === "" ? 7 : Number(daysRaw);
    if (!Number.isInteger(days)) return jsonError(400, `days must be an integer; got ${daysRaw}`);
    if (days < 1 || days > 30) return jsonError(400, `fire window days must be an integer in 1..30; got ${days}`);

    const key = `agri:fire:${latP.value.toFixed(2)},${lonP.value.toFixed(2)}:${days}`;
    const cached = cacheGet(key);
    if (cached) return Response.json({ ...cached, cached: true });

    try {
      const fire = await fetchFireWeatherWindow(latP.value, lonP.value, { days });
      const out: Record<string, unknown> = { ...fire };
      cacheSet(key, out);
      return Response.json({ ...out, cached: false });
    } catch (e) {
      return jsonError(502, e instanceof Error ? e.message : String(e), { attribution: AGRI_ATTRIBUTION });
    }
  }

  return jsonError(400, `unknown GET op ${String(op)}; valid ops are climate and fire (POST ops are listed in the capability JSON)`);
}

type PostBody = Record<string, unknown>;

async function readJsonBody(req: Request): Promise<{ ok: true; body: PostBody } | { ok: false; message: string }> {
  let body: unknown;
  try {
    body = await req.json();
  } catch (e) {
    return { ok: false, message: `request body is not valid JSON: ${(e as Error).message}` };
  }
  if (typeof body !== "object" || body === null) return { ok: false, message: "request body must be a JSON object with an op field" };
  return { ok: true, body: body as PostBody };
}

function decodeBase64Field(body: PostBody, field: string): { ok: true; value: Buffer } | { ok: false; message: string } {
  const raw = body[field];
  if (typeof raw !== "string" || raw.length === 0) return { ok: false, message: `${field} is required as a base64 string` };
  try {
    return { ok: true, value: Buffer.from(raw, "base64") };
  } catch (e) {
    return { ok: false, message: `${field} is not valid base64: ${(e as Error).message}` };
  }
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(`agri:${ip}`, 60, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 60 calls per minute; retry after ${rl.retryAfterSec}s`);

  const parsed = await readJsonBody(req);
  if (!parsed.ok) return jsonError(400, parsed.message);
  const body = parsed.body;
  const op = body.op;
  if (typeof op !== "string" || op.length === 0) return jsonError(400, "request body must include an op string");

  if (op === "parcel-audit" || op === "margin-stats") {
    if (!("geojson" in body)) return jsonError(400, `${op} requires a geojson field`);
    try {
      if (op === "parcel-audit") {
        const audit = auditParcelGeometry(body.geojson);
        return Response.json({ op, audit, attribution: AGRI_ATTRIBUTION });
      }
      const thr = body.hedgerowMinLengthM;
      if (!isFiniteNumber(thr) || thr < 0) {
        return jsonError(400, `hedgerowMinLengthM must be a finite number >= 0; got ${typeof thr === "string" ? `"${thr}"` : String(thr)}`);
      }
      const margins = fieldMarginStats(body.geojson, thr);
      return Response.json({ op, margins, attribution: AGRI_ATTRIBUTION });
    } catch (e) {
      return jsonError(400, e instanceof Error ? e.message : String(e));
    }
  }

  if (op === "heat-units") {
    const tif = decodeBase64Field(body, "geotiffBase64");
    if (!tif.ok) return jsonError(400, tif.message);
    const bandIndex = body.bandIndex;
    if (!Number.isInteger(bandIndex)) return jsonError(400, `bandIndex must be an integer; got ${JSON.stringify(bandIndex)}`);
    const thresholds = body.thresholds;
    if (!Array.isArray(thresholds) || thresholds.length === 0) return jsonError(400, `thresholds must be a non-empty array of numbers; got ${JSON.stringify(thresholds)?.slice(0, 80)}`);
    try {
      const parsedRaster = await parseTiffBuffer(tif.value);
      const zoning = zoneHeatUnits(parsedRaster, bandIndex as number, thresholds as number[]);
      return Response.json({ op, zoning, attribution: AGRI_ATTRIBUTION });
    } catch (e) {
      return jsonError(400, e instanceof Error ? e.message : String(e));
    }
  }

  if (op === "canopy") {
    const tif = decodeBase64Field(body, "geotiffBase64");
    if (!tif.ok) return jsonError(400, tif.message);
    const redBand = body.redBand;
    const nirBand = body.nirBand;
    if (!Number.isInteger(redBand) || (redBand as number) < 1) return jsonError(400, `redBand must be a positive integer band number; got ${JSON.stringify(redBand)}`);
    if (!Number.isInteger(nirBand) || (nirBand as number) < 1) return jsonError(400, `nirBand must be a positive integer band number; got ${JSON.stringify(nirBand)}`);
    const coverThreshold = body.coverThreshold;
    if (!isFiniteNumber(coverThreshold) || coverThreshold < -1 || coverThreshold > 1) {
      return jsonError(400, `coverThreshold must be a finite number in -1..1; got ${JSON.stringify(coverThreshold)}`);
    }
    try {
      const parsedRaster = await parseTiffBuffer(tif.value);
      const canopy = canopyIndexAnalysis(parsedRaster, {
        redBand: redBand as number,
        nirBand: nirBand as number,
        coverThreshold,
      });
      return Response.json({ op, canopy, attribution: AGRI_ATTRIBUTION });
    } catch (e) {
      return jsonError(400, e instanceof Error ? e.message : String(e));
    }
  }

  return jsonError(400, `unknown POST op ${op}; valid ops are parcel-audit, margin-stats, heat-units and canopy`);
}
