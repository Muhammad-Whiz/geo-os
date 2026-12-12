// GEO OS urban API route: department M tools. GET serves the capability
// description; POST serves the five pure deterministic planning tools (zoning
// capacity, Hansen gravity potential, weighted overlay suitability, transit
// catchment, parcel subdivision). Everything is computed in-process from the
// request body; no external fetches exist for this vertical. Malformed input
// surfaces as a 400 whose `error` joins the verbatim field errors (also kept
// itemized in `errors`); real tool errors surface verbatim; success is never
// faked.
//
// Contract bridging (documented per the route conventions): the drone route
// keys the tool on body.tool, while the existing urban UI
// (src/components/geoos/urban-app.tsx postJson) posts body.action. This route
// accepts body.tool and body.action as exact aliases (tool wins when both are
// sent; default capacity) and echoes both keys plus app on every success
// response, so drone-convention clients and the UI share one contract. The
// catchment parcelsGeojson spelling used by the UI is likewise an alias of
// parcels. Response field names otherwise match the lib results exactly, which
// is what the UI types expect.
import { clientIp, jsonError } from "@/lib/geoos/http";
import { rateLimit } from "@/lib/rate-limit";
import {
  CAPACITY_METHOD_NOTE,
  CATCHMENT_METHOD_NOTE,
  HANSEN_METHOD_NOTE,
  MAX_SUBDIVIDE_LOTS,
  SUBDIVIDE_METHOD_NOTE,
  SUITABILITY_METHOD_NOTE,
  ZONING_PRESETS,
  firstPolygonRing,
  gravityPotential,
  parcelsFromInput,
  parseRing,
  subdivideParcel,
  transitCatchment,
  weightedSuitability,
  zoningCapacity,
  type GravityDestination,
  type LatLon,
  type SubdivideInputs,
  type SuitabilityCriterion,
  type TransitStation,
  type ZoningInputs,
} from "@/lib/geoos/urban";

export const dynamic = "force-dynamic";

const URBAN_TOOLS = ["capacity", "gravity", "suitability", "catchment", "subdivide"];

const CAPABILITY = {
  app: "urban",
  endpoint: "/api/geoos/urban",
  department: "M (Urban and Regional Planning)",
  get: {
    capability:
      "GET with no parameters returns this description; there are no GET data tools because every urban capability is deterministic over the POST body",
  },
  post: {
    capacity:
      "body {tool:'capacity' (action alias accepted), parcel: lat/lon ring array | {name?,ring} | GeoJSON Polygon|Feature|FeatureCollection, zoning: {farMax 0..100, coveragePctMax 0..100, maxHeightM 0.1..1000, floorHeightM? 0.5..20 default 3, minUnitAreaM2 0.1..10000, parkingPerUnit 0..20, openSpacePct 0..100}, areaMethod?:'geodesic'|'planar' default geodesic}: max buildable floor area with the binding constraint named honestly (FAR, coverage x height, both, or none), units, parking, open space",
    gravity:
      "body {tool:'gravity' (action alias accepted), destinations: [{name?,lat,lon,mass>0}], sites: [{name?,lat,lon}], alpha? positive default 2}: Hansen (1959) gravity potential P_i = sum M_j / d_ij^alpha over haversine distances with rank, accessibility share and nearest destination per site",
    suitability:
      "body {tool:'suitability' (action alias accepted), geojson: FeatureCollection whose features carry the criterion attributes, criteria: [{attribute, weight>=0, scoring: {type:'minmax',direction:'higher'|'lower'} | {type:'threshold',direction:'above'|'below',cutoff} | {type:'breakpoints',points:[[value,score]...]} }]}: min-max / threshold / breakpoint scoring, weighted sum and weighted product, ranks and a top-two weight swap sensitivity check",
    catchment:
      "body {tool:'catchment' (action alias accepted), stations: [{name?,lat,lon}], parcels: [{name?,ring,popPerHa?}] or parcelsGeojson: FeatureCollection with popPerHa properties, walkSpeedMs? 0.01..10 default 1.2, minutesBands? 1..8 strictly increasing minutes default [5,10,15], networkFactor? 0.001..1 default 0.75}: circular-buffer-equivalent walk bands, exact annulus areas, Sutherland-Hodgman parcel clipping and catchment population with a nearest-station deduplicated allocation",
    subdivide:
      "body {tool:'subdivide' (action alias accepted), parcel: ring | {name?,ring} | GeoJSON, bearingDeg 0..360, exactly one of count 1..200 | requestedFrontageM>0 | targetLotAreaM2>0, minFrontageM?, minLotAreaM2?}: strip subdivision along the bearing with frontage, depth and area checks plus a count-of-lots optimizer",
  },
  fieldAliases:
    "action is accepted as an alias of tool (the urban UI posts action; body.tool wins when both are sent); parcelsGeojson is accepted as an alias of parcels for catchment",
  presets: ZONING_PRESETS,
  rateLimit: "30 calls per minute per IP across the route",
  methodNotes: {
    capacity: CAPACITY_METHOD_NOTE,
    gravity: HANSEN_METHOD_NOTE,
    suitability: SUITABILITY_METHOD_NOTE,
    catchment: CATCHMENT_METHOD_NOTE,
    subdivide: SUBDIVIDE_METHOD_NOTE,
  },
  notes: [
    "no external urban or planning API exists for this vertical; every number is computed from the request payload and nothing is fabricated",
    "zoning presets are editable illustrations of values common in ordinances, not claims about any specific jurisdiction",
    "POST responses echo tool, app and action plus the tool result fields verbatim from the lib",
  ],
};

function isFiniteNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

type NumSpec = {
  min: number;
  max: number;
  required: boolean;
  dflt?: number;
  integer?: boolean;
};

// numField-style validation: pushes one verbatim error per bad field into
// `errors` and keeps collecting, mirroring the drone route convention.
function numFieldIn(obj: Record<string, unknown>, key: string, label: string, spec: NumSpec, errors: string[]): number | null {
  const raw = obj[key];
  if (raw === undefined || raw === null) {
    if (!spec.required) return spec.dflt ?? null;
    errors.push(`${label} is required`);
    return null;
  }
  const v = typeof raw === "string" && String(raw).trim() !== "" ? Number(raw) : raw;
  if (!isFiniteNum(v)) {
    errors.push(`${label} must be a finite number, got ${JSON.stringify(raw)?.slice(0, 60)}`);
    return null;
  }
  if (spec.integer && !Number.isInteger(v)) {
    errors.push(`${label} must be an integer, got ${v}`);
    return null;
  }
  if (v < spec.min || v > spec.max) {
    errors.push(`${label} must be between ${spec.min} and ${spec.max}, got ${v}`);
    return null;
  }
  return v;
}

function numField(body: Record<string, unknown>, keys: string[], label: string, spec: NumSpec, errors: string[]): number | null {
  for (const k of keys) {
    if (body[k] !== undefined && body[k] !== null) return numFieldIn(body, k, label, spec, errors);
  }
  if (!spec.required) return spec.dflt ?? null;
  errors.push(`${label} is required`);
  return null;
}

function errorResponse(errors: string[]) {
  return Response.json({ error: errors.join(" | "), errors }, { status: 400 });
}

// Parcel geometry: a lat/lon ring array, a {name?, ring} wrapper, or a GeoJSON
// Polygon / Feature / FeatureCollection (first polygon exterior ring; holes
// are ignored as documented by the lib).
function parseParcel(v: unknown, label: string): { ring: LatLon[]; name?: string } {
  if (Array.isArray(v)) return { ring: parseRing(v, label) };
  if (v !== null && typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (Array.isArray(o.ring)) {
      return {
        ring: parseRing(o.ring, `${label}.ring`),
        name: typeof o.name === "string" && o.name.trim() !== "" ? o.name : undefined,
      };
    }
    const t = o.type;
    if (t === "FeatureCollection" || t === "Feature" || t === "Polygon" || t === "MultiPolygon") {
      return firstPolygonRing(v, label);
    }
    throw new Error(`${label} must be a lat/lon ring array, a {name?, ring} wrapper or a GeoJSON Polygon/Feature/FeatureCollection, got type ${String(t)}`);
  }
  throw new Error(`${label} must be a lat/lon ring array or a GeoJSON object, got ${typeof v}`);
}

function parseZoning(raw: unknown, errors: string[]): ZoningInputs | null {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    errors.push("zoning must be an object with farMax, coveragePctMax, maxHeightM, floorHeightM?, minUnitAreaM2, parkingPerUnit, openSpacePct");
    return null;
  }
  const z = raw as Record<string, unknown>;
  const farMax = numFieldIn(z, "farMax", "zoning.farMax", { min: 0, max: 100, required: true }, errors);
  const coveragePctMax = numFieldIn(z, "coveragePctMax", "zoning.coveragePctMax", { min: 0, max: 100, required: true }, errors);
  const maxHeightM = numFieldIn(z, "maxHeightM", "zoning.maxHeightM", { min: 0.1, max: 1000, required: true }, errors);
  const floorHeightM = numFieldIn(z, "floorHeightM", "zoning.floorHeightM", { min: 0.5, max: 20, required: false, dflt: 3 }, errors);
  const minUnitAreaM2 = numFieldIn(z, "minUnitAreaM2", "zoning.minUnitAreaM2", { min: 0.1, max: 10000, required: true }, errors);
  const parkingPerUnit = numFieldIn(z, "parkingPerUnit", "zoning.parkingPerUnit", { min: 0, max: 20, required: true }, errors);
  const openSpacePct = numFieldIn(z, "openSpacePct", "zoning.openSpacePct", { min: 0, max: 100, required: true }, errors);
  if (errors.length > 0) return null;
  return {
    farMax: farMax as number,
    coveragePctMax: coveragePctMax as number,
    maxHeightM: maxHeightM as number,
    floorHeightM: floorHeightM as number | undefined,
    minUnitAreaM2: minUnitAreaM2 as number,
    parkingPerUnit: parkingPerUnit as number,
    openSpacePct: openSpacePct as number,
  };
}

type PointIn = { name?: string; lat: number; lon: number; mass?: number };

// Named points for gravity (with mass) and stations (without). Verbatim field
// errors accumulate; lat/lon ranges match the drone battery route convention.
function parsePoints(v: unknown, label: string, withMass: boolean, errors: string[]): PointIn[] | null {
  if (!Array.isArray(v) || v.length === 0) {
    errors.push(
      withMass
        ? `${label} must be a non-empty array of {name?, lat, lon, mass}`
        : `${label} must be a non-empty array of {name?, lat, lon}`
    );
    return null;
  }
  const out: PointIn[] = [];
  let ok = true;
  v.forEach((p, i) => {
    if (p === null || typeof p !== "object" || Array.isArray(p)) {
      errors.push(`${label}[${i}] must be an object with numeric lat and lon, got ${JSON.stringify(p)?.slice(0, 80)}`);
      ok = false;
      return;
    }
    const o = p as Record<string, unknown>;
    if (!isFiniteNum(o.lat) || !isFiniteNum(o.lon)) {
      errors.push(`${label}[${i}] must carry numeric lat and lon, got ${JSON.stringify(p)?.slice(0, 120)}`);
      ok = false;
      return;
    }
    if ((o.lat as number) < -90 || (o.lat as number) > 90) errors.push(`${label}[${i}].lat out of range (-90..90): ${String(o.lat)}`);
    if ((o.lon as number) < -180 || (o.lon as number) > 180) errors.push(`${label}[${i}].lon out of range (-180..180): ${String(o.lon)}`);
    const row: PointIn = { lat: o.lat as number, lon: o.lon as number };
    if (typeof o.name === "string" && o.name.trim() !== "") row.name = o.name;
    if (withMass) {
      if (!isFiniteNum(o.mass) || (o.mass as number) <= 0) {
        errors.push(`${label}[${i}].mass must be a positive finite number, got ${JSON.stringify(o.mass)?.slice(0, 40)}`);
        ok = false;
        return;
      }
      row.mass = o.mass as number;
    }
    out.push(row);
  });
  return ok ? out : null;
}

// Criteria list for suitability. Weight and scoring-type validation happens
// here with verbatim messages; deeper scoring validation (directions, cutoffs,
// breakpoint points) stays in the lib and surfaces verbatim through the catch.
function parseCriteria(v: unknown, errors: string[]): SuitabilityCriterion[] | null {
  if (!Array.isArray(v) || v.length === 0) {
    errors.push("criteria must be a non-empty array of {attribute, weight, scoring}");
    return null;
  }
  const out: SuitabilityCriterion[] = [];
  let ok = true;
  v.forEach((c, i) => {
    if (c === null || typeof c !== "object" || Array.isArray(c)) {
      errors.push(`criteria[${i}] must be an object {attribute, weight, scoring}, got ${JSON.stringify(c)?.slice(0, 80)}`);
      ok = false;
      return;
    }
    const o = c as Record<string, unknown>;
    if (typeof o.attribute !== "string" || o.attribute.trim() === "") {
      errors.push(`criteria[${i}].attribute must be a non-empty string, got ${JSON.stringify(o.attribute)?.slice(0, 40)}`);
      ok = false;
    }
    if (!isFiniteNum(o.weight) || (o.weight as number) < 0) {
      errors.push(`criteria[${i}].weight must be a finite number >= 0, got ${String(o.weight)}`);
      ok = false;
    }
    const sc = o.scoring as { type?: unknown } | null | undefined;
    const scType = sc?.type;
    if (sc === null || typeof sc !== "object" || (scType !== "minmax" && scType !== "threshold" && scType !== "breakpoints")) {
      errors.push(`criteria[${i}].scoring.type must be "minmax", "threshold" or "breakpoints", got ${String(scType)}`);
      ok = false;
    }
    if (ok) out.push(o as unknown as SuitabilityCriterion);
  });
  return ok ? out : null;
}

export async function GET() {
  return Response.json(CAPABILITY);
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(`urban:${ip}`, 30, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 30 calls per minute; retry after ${rl.retryAfterSec}s`);

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch (e) {
    return jsonError(400, `invalid JSON body: ${e instanceof Error ? e.message : String(e)}`);
  }

  // Bridge: body.tool (drone convention) and body.action (urban UI) select the
  // same tool; tool wins when both are sent; capacity is the default.
  const rawTool = body.tool !== undefined && body.tool !== null && body.tool !== "" ? body.tool : body.action;
  const tool = rawTool === undefined || rawTool === null || rawTool === "" ? "capacity" : rawTool;
  const echo = { app: "urban", tool: String(tool), action: String(tool) };

  if (tool === "capacity") {
    const errors: string[] = [];
    let parcel: { ring: LatLon[]; name?: string } | null = null;
    try {
      parcel = parseParcel(body.parcel, "parcel");
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
    const zoning = parseZoning(body.zoning, errors);
    let areaMethod: "geodesic" | "planar" = "geodesic";
    const amRaw = body.areaMethod;
    if (amRaw !== undefined && amRaw !== null && amRaw !== "") {
      if (amRaw === "geodesic" || amRaw === "planar") areaMethod = amRaw;
      else errors.push(`areaMethod must be "geodesic" or "planar", got ${JSON.stringify(amRaw)?.slice(0, 40)}`);
    }
    if (errors.length > 0 || !parcel || !zoning) return errorResponse(errors);
    try {
      const result = zoningCapacity(parcel.ring, zoning, { areaMethod, parcelName: parcel.name });
      return Response.json({ ...echo, ...result });
    } catch (e) {
      return errorResponse([e instanceof Error ? e.message : String(e)]);
    }
  }

  if (tool === "gravity") {
    const errors: string[] = [];
    const destinations = parsePoints(body.destinations, "destinations", true, errors);
    const sites = parsePoints(body.sites, "sites", false, errors);
    const alpha = numField(body, ["alpha"], "alpha", { min: 0.0001, max: 1000, required: false, dflt: 2 }, errors);
    if (errors.length > 0 || !destinations || !sites) return errorResponse(errors);
    try {
      const result = gravityPotential(destinations as GravityDestination[], sites, { alpha: alpha ?? 2 });
      return Response.json({ ...echo, ...result });
    } catch (e) {
      return errorResponse([e instanceof Error ? e.message : String(e)]);
    }
  }

  if (tool === "suitability") {
    const errors: string[] = [];
    const criteria = parseCriteria(body.criteria, errors);
    if (errors.length > 0 || !criteria) return errorResponse(errors);
    try {
      const result = weightedSuitability(body.geojson, criteria);
      return Response.json({ ...echo, ...result });
    } catch (e) {
      return errorResponse([e instanceof Error ? e.message : String(e)]);
    }
  }

  if (tool === "catchment") {
    const errors: string[] = [];
    const stations = parsePoints(body.stations, "stations", false, errors);
    const walkSpeedMs = numField(body, ["walkSpeedMs"], "walkSpeedMs", { min: 0.01, max: 10, required: false, dflt: 1.2 }, errors);
    const networkFactor = numField(body, ["networkFactor"], "networkFactor", { min: 0.001, max: 1, required: false, dflt: 0.75 }, errors);
    let minutesBands: number[] | undefined;
    const mbRaw = body.minutesBands;
    if (mbRaw !== undefined && mbRaw !== null) {
      if (!Array.isArray(mbRaw) || mbRaw.length < 1 || mbRaw.length > 8) {
        errors.push(`minutesBands must be an array of 1 to 8 minute values, got ${Array.isArray(mbRaw) ? mbRaw.length : typeof mbRaw}`);
      } else {
        const bands: number[] = [];
        let bandsOk = true;
        mbRaw.forEach((m, i) => {
          const n = typeof m === "string" && String(m).trim() !== "" ? Number(m) : m;
          if (!isFiniteNum(n) || (n as number) <= 0 || (n as number) > 120) {
            errors.push(`minutesBands[${i}] must be a finite minute value in (0..120], got ${JSON.stringify(m)?.slice(0, 40)}`);
            bandsOk = false;
            return;
          }
          bands.push(n as number);
        });
        if (bandsOk) minutesBands = bands;
      }
    }
    if (errors.length > 0 || !stations) return errorResponse(errors);
    try {
      const parcelsRaw = body.parcels !== undefined ? body.parcels : body.parcelsGeojson;
      const parcels = parcelsFromInput(parcelsRaw, "parcels");
      const result = transitCatchment(stations as TransitStation[], parcels, {
        walkSpeedMs: walkSpeedMs ?? undefined,
        minutesBands,
        networkFactor: networkFactor ?? undefined,
      });
      return Response.json({ ...echo, ...result });
    } catch (e) {
      return errorResponse([e instanceof Error ? e.message : String(e)]);
    }
  }

  if (tool === "subdivide") {
    const errors: string[] = [];
    let parcel: { ring: LatLon[]; name?: string } | null = null;
    try {
      parcel = parseParcel(body.parcel, "parcel");
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
    const bearingDeg = numField(body, ["bearingDeg"], "bearingDeg", { min: 0, max: 360, required: true }, errors);
    const count = numField(body, ["count"], "count", { min: 1, max: MAX_SUBDIVIDE_LOTS, required: false, integer: true }, errors);
    const requestedFrontageM = numField(body, ["requestedFrontageM"], "requestedFrontageM", { min: 0.01, max: 100000, required: false }, errors);
    const minFrontageM = numField(body, ["minFrontageM"], "minFrontageM", { min: 0, max: 100000, required: false }, errors);
    const minLotAreaM2 = numField(body, ["minLotAreaM2"], "minLotAreaM2", { min: 0, max: 1e9, required: false }, errors);
    const targetLotAreaM2 = numField(body, ["targetLotAreaM2"], "targetLotAreaM2", { min: 0.01, max: 1e9, required: false }, errors);
    if (errors.length > 0 || !parcel) return errorResponse(errors);
    const inputs: SubdivideInputs = {
      ring: parcel.ring,
      bearingDeg: bearingDeg as number,
      count: count ?? undefined,
      requestedFrontageM: requestedFrontageM ?? undefined,
      minFrontageM: minFrontageM ?? undefined,
      minLotAreaM2: minLotAreaM2 ?? undefined,
      targetLotAreaM2: targetLotAreaM2 ?? undefined,
    };
    try {
      const result = subdivideParcel(inputs);
      return Response.json({ ...echo, parcelName: parcel.name, ...result });
    } catch (e) {
      return errorResponse([e instanceof Error ? e.message : String(e)]);
    }
  }

  return errorResponse([`unknown tool: ${String(tool)} (valid POST tools: ${URBAN_TOOLS.join(", ")})`]);
}
