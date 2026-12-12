// GEO OS drone API route: department F tools. GET serves the capability
// description; POST serves the pure deterministic planning tools (full flight
// plan, tilted image footprint, GCP plan against the ASPRS 2014 class table,
// battery slicing). Everything is computed in-process from the request body;
// no external fetches exist for this vertical. Malformed input surfaces as a
// 400 with verbatim field errors; advisory warnings ride along on success.
import { clientIp, jsonError } from "@/lib/geoos/http";
import { rateLimit } from "@/lib/rate-limit";
import {
  CAMERA_PRESETS,
  DRONE_SCOPE_NOTE,
  buildFlightPlan,
  gcpPlan,
  haversineM,
  megapixels,
  nadirFootprint,
  parseAoiGeoJson,
  gsdCmFromAltitude,
  sliceBatteryLegs,
  tiltedFootprint,
  type BatteryEvent,
  type DroneCamera,
  type FlightPlanResult,
  type GcpResult,
  type LatLon,
  type TiltedFootprint,
} from "@/lib/geoos/drone";

export const dynamic = "force-dynamic";

const CAPABILITY = {
  app: "drone",
  endpoint: "/api/geoos/drone",
  department: "F (Drone Mapping and Photogrammetry)",
  get: {
    capability: "GET with no parameters returns this description; there are no GET data tools because every drone capability is deterministic over the POST body",
  },
  post: {
    plan: "body {tool?:'plan', aoi: GeoJSON Polygon|Feature|FeatureCollection|[[lon,lat]...], camera: {preset?:'m3e'|'p1', sensorWidthMm, sensorHeightMm, focalLengthMm, imageWidthPx, imageHeightPx}, gsdCm, forwardOverlap, sideOverlap, speed, windSpeed, maxAltitudeM, batteryEnduranceMin, batterySwapMin, turnTimeS, reservePercent, lineDirectionDeg?}: full deterministic lawn-mower flight plan with GSD/altitude honesty, footprint math, line and photo counts, distances and times, battery legs, coverage verification and a GCP plan",
    footprint: "body {tool:'footprint', camera, altitudeM, gimbalPitchDeg}: exact pinhole trapezoid ground footprint for a tilted camera plus the nadir rectangle; pitch 0 is nadir",
    gcp: "body {tool:'gcp', areaM2, gsdCmPx?, targetScaleDenom?, targetAccuracyCm?, controlAccuracyCm?}: ASPRS 2014 accuracy class table, GCP count and spacing heuristics, and an accuracy budget separating the sensor/GSD floor from control-driven error",
    battery: "body {tool:'battery', route:[{lat,lon}...], speed, batteryEnduranceMin, batterySwapMin, reservePercent, turnTimeS?, photosPerSegment?}: battery leg slicing over an ordered waypoint route (haversine segment distances)",
  },
  fieldAliases: "gsdCmPx, forwardOverlapPct, sideOverlapPct, speedMs and windSpeedMs are accepted as aliases of gsdCm, forwardOverlap, sideOverlap, speed and windSpeed",
  scope: DRONE_SCOPE_NOTE,
  rateLimit: "30 calls per minute per IP across the route",
  notes: [
    "no external drone or e-commerce API exists for this vertical; the live geometry check is a real polygon round trip through this very route",
    "altitude is capped by maxAltitudeM (default 120 m AGL); when the requested GSD needs more altitude the plan says so honestly and reports the required altitude",
  ],
};

function isFiniteNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

type NumSpec = {
  keys: string[];
  label: string;
  min: number;
  max: number;
  required: boolean;
  dflt?: number;
  integer?: boolean;
};

function numField(body: Record<string, unknown>, spec: NumSpec, errors: string[]): number | null {
  let raw: unknown = undefined;
  for (const k of spec.keys) {
    if (body[k] !== undefined && body[k] !== null) {
      raw = body[k];
      break;
    }
  }
  if (raw === undefined) {
    if (!spec.required) return spec.dflt ?? null;
    errors.push(`${spec.label} is required`);
    return null;
  }
  const v = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
  if (!isFiniteNum(v)) {
    errors.push(`${spec.label} must be a finite number, got ${JSON.stringify(raw)?.slice(0, 60)}`);
    return null;
  }
  if (spec.integer && !Number.isInteger(v)) {
    errors.push(`${spec.label} must be an integer, got ${v}`);
    return null;
  }
  if (v < spec.min || v > spec.max) {
    errors.push(`${spec.label} must be between ${spec.min} and ${spec.max}, got ${v}`);
    return null;
  }
  return v;
}

// Camera: a known preset fills the sensor fields; explicit fields override.
function parseCamera(raw: unknown, errors: string[]): DroneCamera | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    errors.push("camera must be an object with preset or sensor fields");
    return null;
  }
  const o = raw as Record<string, unknown>;
  let base: DroneCamera | null = null;
  const presetRaw = o.preset;
  if (presetRaw !== undefined && presetRaw !== null && presetRaw !== "custom") {
    if (typeof presetRaw === "string" && presetRaw in CAMERA_PRESETS) {
      base = { ...CAMERA_PRESETS[presetRaw as "m3e" | "p1"] };
    } else {
      errors.push(`camera.preset must be one of m3e, p1 or custom, got ${JSON.stringify(presetRaw)?.slice(0, 40)}`);
      return null;
    }
  }
  const override = (key: string): number | null => {
    const v = o[key];
    if (v === undefined || v === null) return null;
    const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
    if (!isFiniteNum(n) || n <= 0) {
      errors.push(`camera.${key} must be a positive finite number, got ${JSON.stringify(v)?.slice(0, 40)}`);
      return null;
    }
    return n;
  };
  const sensorWidthMm = override("sensorWidthMm");
  const sensorHeightMm = override("sensorHeightMm");
  const focalLengthMm = override("focalLengthMm");
  const imageWidthPxRaw = override("imageWidthPx");
  const imageHeightPxRaw = override("imageHeightPx");
  if (!base && (sensorWidthMm === null || sensorHeightMm === null || focalLengthMm === null || imageWidthPxRaw === null || imageHeightPxRaw === null)) {
    const missing = [
      sensorWidthMm === null ? "camera.sensorWidthMm" : null,
      sensorHeightMm === null ? "camera.sensorHeightMm" : null,
      focalLengthMm === null ? "camera.focalLengthMm" : null,
      imageWidthPxRaw === null ? "camera.imageWidthPx" : null,
      imageHeightPxRaw === null ? "camera.imageHeightPx" : null,
    ].filter(Boolean);
    errors.push(`${missing.join(", ")} must be positive finite numbers when no camera preset is given (valid presets: m3e, p1)`);
    return null;
  }
  if (imageWidthPxRaw !== null && (!Number.isInteger(imageWidthPxRaw) || imageWidthPxRaw < 16 || imageWidthPxRaw > 40000)) {
    errors.push(`camera.imageWidthPx must be an integer between 16 and 40000, got ${String(o.imageWidthPx)}`);
    return null;
  }
  if (imageHeightPxRaw !== null && (!Number.isInteger(imageHeightPxRaw) || imageHeightPxRaw < 16 || imageHeightPxRaw > 40000)) {
    errors.push(`camera.imageHeightPx must be an integer between 16 and 40000, got ${String(o.imageHeightPx)}`);
    return null;
  }
  const name = typeof o.name === "string" && o.name.trim() !== "" ? o.name.trim() : base?.name ?? "custom camera";
  return {
    name,
    sensorWidthMm: sensorWidthMm ?? (base as DroneCamera).sensorWidthMm,
    sensorHeightMm: sensorHeightMm ?? (base as DroneCamera).sensorHeightMm,
    focalLengthMm: focalLengthMm ?? (base as DroneCamera).focalLengthMm,
    imageWidthPx: imageWidthPxRaw ?? (base as DroneCamera).imageWidthPx,
    imageHeightPx: imageHeightPxRaw ?? (base as DroneCamera).imageHeightPx,
  };
}

function errorResponse(errors: string[]) {
  return Response.json({ error: errors.join(" | "), errors }, { status: 400 });
}

export async function GET() {
  return Response.json(CAPABILITY);
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(`drone:${ip}`, 30, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 30 calls per minute; retry after ${rl.retryAfterSec}s`);

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch (e) {
    return jsonError(400, `invalid JSON body: ${e instanceof Error ? e.message : String(e)}`);
  }
  const tool = body.tool === undefined || body.tool === null ? "plan" : body.tool;
  const errors: string[] = [];

  if (tool === "plan") {
    let ring: LatLon[];
    try {
      ring = parseAoiGeoJson(body.aoi);
    } catch (e) {
      return errorResponse([e instanceof Error ? e.message : String(e)]);
    }
    const camera = parseCamera(body.camera, errors);
    if (!camera) return errorResponse(errors);
    const gsdCm = numField(body, { keys: ["gsdCm", "gsdCmPx"], label: "gsdCm", min: 0.1, max: 100, required: true }, errors);
    const forwardOverlap = numField(body, { keys: ["forwardOverlap", "forwardOverlapPct"], label: "forwardOverlap", min: 0, max: 95, required: true }, errors);
    const sideOverlap = numField(body, { keys: ["sideOverlap", "sideOverlapPct"], label: "sideOverlap", min: 0, max: 95, required: true }, errors);
    const speed = numField(body, { keys: ["speed", "speedMs"], label: "speed", min: 0.5, max: 30, required: true }, errors);
    const windSpeed = numField(body, { keys: ["windSpeed", "windSpeedMs"], label: "windSpeed", min: 0, max: 30, required: true }, errors);
    const maxAltitudeM = numField(body, { keys: ["maxAltitudeM"], label: "maxAltitudeM", min: 10, max: 500, required: false, dflt: 120 }, errors);
    const endurance = numField(body, { keys: ["batteryEnduranceMin"], label: "batteryEnduranceMin", min: 1, max: 180, required: true }, errors);
    const swap = numField(body, { keys: ["batterySwapMin"], label: "batterySwapMin", min: 0, max: 60, required: true }, errors);
    const turnTimeS = numField(body, { keys: ["turnTimeS"], label: "turnTimeS", min: 0, max: 120, required: false, dflt: 5 }, errors);
    const reservePercent = numField(body, { keys: ["reservePercent"], label: "reservePercent", min: 0, max: 50, required: false, dflt: 25 }, errors);
    let lineDirectionDeg: number | null = null;
    const dirRaw = body.lineDirectionDeg;
    if (dirRaw !== undefined && dirRaw !== null && dirRaw !== "") {
      const d = typeof dirRaw === "string" ? Number(dirRaw) : dirRaw;
      if (!isFiniteNum(d) || d < 0 || d >= 360) {
        errors.push(`lineDirectionDeg must be null (auto) or a finite number in 0 to 359.999, got ${JSON.stringify(dirRaw)?.slice(0, 40)}`);
      } else {
        lineDirectionDeg = d;
      }
    }
    const gcpTargetScaleDenom = numField(body, { keys: ["gcpTargetScaleDenom"], label: "gcpTargetScaleDenom", min: 96, max: 100000, required: false }, errors);
    const gcpTargetAccuracyCm = numField(body, { keys: ["gcpTargetAccuracyCm"], label: "gcpTargetAccuracyCm", min: 0.1, max: 1000, required: false }, errors);
    const gcpControlAccuracyCm = numField(body, { keys: ["gcpControlAccuracyCm"], label: "gcpControlAccuracyCm", min: 0, max: 100, required: false }, errors);
    if (errors.length > 0) return errorResponse(errors);
    try {
      const plan = buildFlightPlan({
        aoiRing: ring,
        camera,
        cameraPreset:
          typeof body.camera === "object" && body.camera !== null && (body.camera as Record<string, unknown>).preset !== undefined
            ? String((body.camera as Record<string, unknown>).preset)
            : null,
        gsdCm: gsdCm as number,
        forwardOverlapPct: forwardOverlap as number,
        sideOverlapPct: sideOverlap as number,
        speedMs: speed as number,
        windSpeedMs: windSpeed as number,
        maxAltitudeM: maxAltitudeM as number,
        batteryEnduranceMin: endurance as number,
        batterySwapMin: swap as number,
        turnTimeS: turnTimeS as number,
        reservePercent: reservePercent as number,
        lineDirectionDeg,
        gcpTargetScaleDenom,
        gcpTargetAccuracyCm,
        gcpControlAccuracyCm,
      });
      return Response.json({ tool: "plan", app: "drone", ...(plan as unknown as FlightPlanResult) });
    } catch (e) {
      return errorResponse([e instanceof Error ? e.message : String(e)]);
    }
  }

  if (tool === "footprint") {
    const camera = parseCamera(body.camera, errors);
    if (!camera) return errorResponse(errors);
    const altitudeM = numField(body, { keys: ["altitudeM"], label: "altitudeM", min: 1, max: 1000, required: true }, errors);
    const pitch = numField(body, { keys: ["gimbalPitchDeg"], label: "gimbalPitchDeg", min: -89, max: 89, required: false, dflt: 0 }, errors);
    if (errors.length > 0) return errorResponse(errors);
    try {
      const trapezoid = tiltedFootprint(camera, altitudeM as number, pitch as number);
      const nadir = nadirFootprint(camera, altitudeM as number);
      return Response.json({
        tool: "footprint",
        app: "drone",
        camera: { ...camera, megapixels: megapixels(camera) },
        altitudeM,
        gimbalPitchDeg: pitch,
        nadir: { widthM: nadir.widthM, heightM: nadir.heightM },
        trapezoid: trapezoid as unknown as TiltedFootprint,
        gsdNadirCm: gsdCmFromAltitude(camera, altitudeM as number),
        note: trapezoid.note,
      });
    } catch (e) {
      return errorResponse([e instanceof Error ? e.message : String(e)]);
    }
  }

  if (tool === "gcp") {
    const areaM2 = numField(body, { keys: ["areaM2"], label: "areaM2", min: 1, max: 1e11, required: true }, errors);
    const gsdCmPx = numField(body, { keys: ["gsdCm", "gsdCmPx"], label: "gsdCmPx", min: 0.1, max: 100, required: false }, errors);
    const targetScaleDenom = numField(body, { keys: ["targetScaleDenom"], label: "targetScaleDenom", min: 96, max: 100000, required: false }, errors);
    const targetAccuracyCm = numField(body, { keys: ["targetAccuracyCm"], label: "targetAccuracyCm", min: 0.1, max: 1000, required: false }, errors);
    const controlAccuracyCm = numField(body, { keys: ["controlAccuracyCm"], label: "controlAccuracyCm", min: 0, max: 100, required: false }, errors);
    if (errors.length > 0) return errorResponse(errors);
    const out = gcpPlan({
      areaM2: areaM2 as number,
      gsdCmPx,
      targetScaleDenom,
      targetAccuracyCm,
      controlAccuracyCm,
    });
    return Response.json({ tool: "gcp", app: "drone", ...(out as unknown as GcpResult) });
  }

  if (tool === "battery") {
    const routeRaw = body.route;
    if (!Array.isArray(routeRaw) || routeRaw.length < 2) {
      return errorResponse(["route must be an array of at least 2 {lat, lon} waypoints"]);
    }
    const route: LatLon[] = [];
    routeRaw.forEach((p, i) => {
      const o = p as Record<string, unknown>;
      if (!isFiniteNum(o.lat) || !isFiniteNum(o.lon)) {
        errors.push(`route[${i}] must carry numeric lat and lon, got ${JSON.stringify(p)?.slice(0, 80)}`);
        return;
      }
      if (o.lat < -90 || o.lat > 90) errors.push(`route[${i}].lat out of range (-90..90): ${String(o.lat)}`);
      if (o.lon < -180 || o.lon > 180) errors.push(`route[${i}].lon out of range (-180..180): ${String(o.lon)}`);
      route.push({ lat: o.lat, lon: o.lon });
    });
    const speed = numField(body, { keys: ["speed", "speedMs"], label: "speed", min: 0.5, max: 30, required: true }, errors);
    const endurance = numField(body, { keys: ["batteryEnduranceMin"], label: "batteryEnduranceMin", min: 1, max: 180, required: true }, errors);
    const swap = numField(body, { keys: ["batterySwapMin"], label: "batterySwapMin", min: 0, max: 60, required: true }, errors);
    const reservePercent = numField(body, { keys: ["reservePercent"], label: "reservePercent", min: 0, max: 50, required: false, dflt: 25 }, errors);
    const turnTimeS = numField(body, { keys: ["turnTimeS"], label: "turnTimeS", min: 0, max: 120, required: false, dflt: 0 }, errors);
    let photosPerSegment: number[] = [];
    const ppsRaw = body.photosPerSegment;
    if (ppsRaw !== undefined && ppsRaw !== null) {
      if (!Array.isArray(ppsRaw) || ppsRaw.length !== routeRaw.length - 1) {
        errors.push(`photosPerSegment must be an array of ${routeRaw.length - 1} non-negative integers (one per segment)`);
      } else {
        photosPerSegment = ppsRaw.map((v, i) => {
          const n = typeof v === "string" ? Number(v) : v;
          if (!isFiniteNum(n) || !Number.isInteger(n) || n < 0) {
            errors.push(`photosPerSegment[${i}] must be a non-negative integer, got ${JSON.stringify(v)?.slice(0, 40)}`);
            return 0;
          }
          return n;
        });
      }
    }
    if (errors.length > 0) return errorResponse(errors);
    const events: BatteryEvent[] = [];
    let totalDistance = 0;
    for (let i = 0; i + 1 < route.length; i++) {
      const d = haversineM(route[i], route[i + 1]);
      totalDistance += d;
      events.push({ kind: "segment", refIndex: i, distanceM: d, timeS: d / (speed as number), photoCount: photosPerSegment[i] ?? 0 });
      if (i + 2 < route.length && (turnTimeS as number) > 0) {
        events.push({ kind: "turn", refIndex: null, distanceM: 0, timeS: turnTimeS as number, photoCount: 0 });
      }
    }
    const result = sliceBatteryLegs(events, {
      enduranceMin: endurance as number,
      reservePercent: reservePercent as number,
      swapMin: swap as number,
    });
    return Response.json({
      tool: "battery",
      app: "drone",
      routePoints: route.length,
      totalDistanceM: totalDistance,
      speedMs: speed,
      ...result,
      note: `${result.note} segment distances use the spherical haversine formula`,
    });
  }

  return errorResponse([`unknown tool: ${String(tool)} (valid POST tools: plan, footprint, gcp, battery)`]);
}
