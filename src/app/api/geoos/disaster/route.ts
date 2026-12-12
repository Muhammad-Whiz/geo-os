// GEO OS disaster API: department V disaster-management and emergency-response
// tools in one endpoint. POST { action, params } runs one tool and returns the
// full result:
//   floodDamage  HAZUS-style depth-damage economics over a building inventory
//                with editable percent-of-value curves and a sensitivity band
//   inundation   bathtub flood screening: connected flood fill from the grid
//                boundary or spill points, reported next to naive marking
//   cyclone      Holland (1980) parametric wind footprint with Saffir-Simpson
//                radii and inventory exposure
//   evacuation   nearest-shelter accessibility with detour ratio, road-capacity
//                clearing hours and greedy (heuristic) supply prepositioning
//   readiness    20-item weighted self-assessment checklist with letter grade
// GET returns this capability document. Every failure is HTTP 400 with the
// verbatim message. This vertical is fully deterministic on caller inputs and
// deliberately has no live feed; the geohaz vertical owns the live USGS
// earthquake integration.
import { jsonError, clientIp, rateLimit } from "@/lib/geoos/http";
import {
  floodDamage,
  inundationScreening,
  cycloneWindField,
  evacuationAccess,
  readinessAudit,
  type FloodStructureType,
  type EvacAccessOptions,
} from "@/lib/geoos/disaster";

export const dynamic = "force-dynamic";

const ACTIONS = ["floodDamage", "inundation", "cyclone", "evacuation", "readiness"] as const;
type Action = (typeof ACTIONS)[number];

export async function GET() {
  return Response.json({
    app: "disaster",
    department: "V",
    actions: [
      { id: "floodDamage", params: { inventory: "array of { id, structureType: resOneStory | resMultiStory | commercial, structureValue, contentValue, firstFloorElevM }", depthsById: "object mapping inventory id to water depth above first floor in meters", uniformDepthM: "alternative to depthsById: one depth for every building", curves: "optional partial override of the 16-knot percent curves (0 to 15 ft)", sensitivityBand: "optional band in (0, 0.9], default 0.25" }, description: "HAZUS-style depth-damage economics: per-building percent and dollar damage, aggregate exposure table by occupancy, deterministic curve sensitivity band" },
      { id: "inundation", params: { dem: "rectangular array of rows (elevation meters, or null for no-data)", cellSizeM: "positive number", originLat: "number, center of cell (0,0)", originLon: "number, center of cell (0,0)", waterLevelM: "number", mode: "boundary (default) or spill", spillPoints: "required for spill mode: array of { row, col }", inventory: "optional array of { id, lat, lon }" }, description: "bathtub flood screening with queue-based connected flood fill reported next to naive below-threshold marking, including depth stats and affected inventory; screening only, no hydrodynamic routing" },
      { id: "cyclone", params: { centerLat: "number", centerLon: "number", centralPressureHpa: "number in [500, 1100]", ambientPressureHpa: "number in [500, 1100], greater than central", radiusMaxWindKm: "number in [2, 200]", forwardSpeedKmh: "number in [0, 150]", headingDeg: "number in [0, 360]", latitudeDeg: "optional, defaults to centerLat, drives Coriolis and hemisphere", shapeB: "optional Holland B in [0.5, 2.5], default 1.3", rhoAirKgM3: "optional in [0.8, 1.4], default 1.0", gridSizeN: "optional odd integer in [3, 201], default 41", gridSpacingKm: "optional in [0.5, 50], default 5", inventory: "optional array of { id?, lat, lon }" }, description: "Holland (1980) parametric gradient-wind field with forward-motion superposition, Saffir-Simpson wind radii (NOAA NWS scale) and per-building category exposure" },
      { id: "evacuation", params: { points: "array of { id, lat, lon, persons }", shelters: "array of { id, lat, lon, capacity }", walkSpeedKmh: "optional in [0.5, 40], default 5", detourRatio: "optional in [1, 5], default 1.3", thresholdMin: "optional in (0, 1440], default 30", lanes: "optional integer in [1, 64], default 2", personsPerVehicle: "optional in [0.5, 10], default 3", roadCapacityVehPerLaneHour: "optional in [100, 5000], default 800", supplies: "optional array of { id, lat, lon, tons }", demands: "optional array of { id, lat, lon, tons }, required when supplies is given" }, description: "nearest-shelter accessibility times with detour ratio, underserved zones above threshold, road-capacity clearing hours (800 vehicles per lane per hour heuristic) and a greedy supply prepositioning plan explicitly labeled a heuristic" },
      { id: "readiness", params: { scores: "array of exactly 20 integers, each 0 (absent), 1 (partial) or 2 (adequate)", weights: "optional array of 20 positive numbers, defaults to the built-in weights that sum to 100" }, description: "20-item weighted readiness self-assessment: earned vs maximum points, percentage, internal letter grade, critical gaps; explicitly not a certification" },
    ],
    models: {
      distance: "haversine on the mean Earth radius 6371008.8 m; local planar convention 111320*cos(lat) m per degree longitude and 110540 m per degree latitude",
      foot: "exact international foot 0.3048 m",
      depthDamage: "HAZUS-MH Flood Model Technical Manual percent-of-value functions, editable defaults",
      wind: "Holland (1980) gradient wind, Coriolis f = 2 * 7.292115e-5 * sin(lat)",
      saffir: "NOAA National Weather Service Saffir-Simpson scale boundaries 63, 119, 154, 178, 209, 252 km/h",
      clearing: "800 vehicles per lane per hour planning heuristic (editable)",
    },
    dataSources: { note: "all five actions are deterministic on caller-supplied inputs; this vertical has no live feed (the geohaz vertical owns live USGS earthquakes)" },
    errors: "HTTP 400 with the verbatim failure message",
  });
}

type Params = Record<string, unknown>;

function needParams(body: { params?: unknown }): Params {
  if (!body.params || typeof body.params !== "object" || Array.isArray(body.params)) {
    throw new Error(`field "params" must be a JSON object of action parameters; received ${body.params === undefined ? "nothing" : Array.isArray(body.params) ? "an array" : typeof body.params}`);
  }
  return body.params as Params;
}

function arr(params: Params, key: string): unknown[] {
  const v = params[key];
  if (!Array.isArray(v)) throw new Error(`params.${key} must be an array; received ${v === undefined ? "nothing" : JSON.stringify(v).slice(0, 80)}`);
  return v;
}

function num(params: Params, key: string): number {
  const v = params[key];
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isFinite(n)) {
    throw new Error(`params.${key} must be a number; received ${JSON.stringify(v ?? null)}`);
  }
  return n;
}

function optNum(params: Params, key: string): number | undefined {
  return params[key] === undefined ? undefined : num(params, key);
}

function optInt(params: Params, key: string): number | undefined {
  const v = optNum(params, key);
  if (v !== undefined && !Number.isInteger(v)) {
    throw new Error(`params.${key} must be an integer, received ${JSON.stringify(params[key] ?? null)}`);
  }
  return v;
}

function optObj(params: Params, key: string): Record<string, unknown> | undefined {
  const v = params[key];
  if (v === undefined) return undefined;
  if (typeof v !== "object" || Array.isArray(v) || v === null) {
    throw new Error(`params.${key} must be an object; received ${Array.isArray(v) ? "an array" : typeof v}`);
  }
  return v as Record<string, unknown>;
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(ip, 120, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 120 calls per minute; retry after ${rl.retryAfterSec}s`, { retryAfterSec: rl.retryAfterSec });
  try {
    const body = (await req.json().catch(() => {
      throw new Error("request body is not valid JSON");
    })) as { action?: unknown; params?: unknown };
    if (typeof body.action !== "string" || !(ACTIONS as readonly string[]).includes(body.action)) {
      return jsonError(400, `field "action" must be one of: ${ACTIONS.join(", ")}; received ${JSON.stringify(body.action ?? null)}`);
    }
    const action = body.action as Action;
    const params = needParams(body);

    if (action === "floodDamage") {
      const result = floodDamage(arr(params, "inventory") as Parameters<typeof floodDamage>[0], {
        depthsById: optObj(params, "depthsById") as Record<string, number> | undefined,
        uniformDepthM: optNum(params, "uniformDepthM"),
        curves: optObj(params, "curves") as Partial<Record<FloodStructureType, number[]>> | undefined,
        sensitivityBand: optNum(params, "sensitivityBand"),
      });
      return Response.json({ ok: true, action, ...result });
    }
    if (action === "inundation") {
      const modeRaw = params.mode === undefined ? "boundary" : params.mode;
      if (modeRaw !== "boundary" && modeRaw !== "spill") {
        throw new Error(`params.mode must be "boundary" or "spill"; received ${JSON.stringify(modeRaw)}`);
      }
      const result = inundationScreening(arr(params, "dem") as Parameters<typeof inundationScreening>[0], {
        cellSizeM: num(params, "cellSizeM"),
        originLat: num(params, "originLat"),
        originLon: num(params, "originLon"),
        waterLevelM: num(params, "waterLevelM"),
        mode: modeRaw as "boundary" | "spill",
        spillPoints: params.spillPoints === undefined ? undefined : (arr(params, "spillPoints") as Parameters<typeof inundationScreening>[1]["spillPoints"]),
        inventory: params.inventory === undefined ? undefined : (arr(params, "inventory") as Parameters<typeof inundationScreening>[1]["inventory"]),
      });
      return Response.json({ ok: true, action, ...result });
    }
    if (action === "cyclone") {
      const result = cycloneWindField({
        centerLat: num(params, "centerLat"),
        centerLon: num(params, "centerLon"),
        centralPressureHpa: num(params, "centralPressureHpa"),
        ambientPressureHpa: num(params, "ambientPressureHpa"),
        radiusMaxWindKm: num(params, "radiusMaxWindKm"),
        forwardSpeedKmh: num(params, "forwardSpeedKmh"),
        headingDeg: num(params, "headingDeg"),
        latitudeDeg: optNum(params, "latitudeDeg"),
        shapeB: optNum(params, "shapeB"),
        rhoAirKgM3: optNum(params, "rhoAirKgM3"),
        gridSizeN: optInt(params, "gridSizeN"),
        gridSpacingKm: optNum(params, "gridSpacingKm"),
        inventory: params.inventory === undefined ? undefined : (arr(params, "inventory") as Parameters<typeof cycloneWindField>[0]["inventory"]),
      });
      return Response.json({ ok: true, action, ...result });
    }
    if (action === "evacuation") {
      const result = evacuationAccess(
        arr(params, "points") as Parameters<typeof evacuationAccess>[0],
        arr(params, "shelters") as Parameters<typeof evacuationAccess>[1],
        {
          walkSpeedKmh: optNum(params, "walkSpeedKmh"),
          detourRatio: optNum(params, "detourRatio"),
          thresholdMin: optNum(params, "thresholdMin"),
          lanes: optInt(params, "lanes"),
          personsPerVehicle: optNum(params, "personsPerVehicle"),
          roadCapacityVehPerLaneHour: optNum(params, "roadCapacityVehPerLaneHour"),
          supplies: params.supplies === undefined ? undefined : (arr(params, "supplies") as EvacAccessOptions["supplies"]),
          demands: params.demands === undefined ? undefined : (arr(params, "demands") as EvacAccessOptions["demands"]),
        },
      );
      return Response.json({ ok: true, action, ...result });
    }
    // readiness
    const result = readinessAudit(
      arr(params, "scores") as number[],
      params.weights === undefined ? undefined : (arr(params, "weights") as number[]),
    );
    return Response.json({ ok: true, action, ...result });
  } catch (e) {
    return jsonError(400, e instanceof Error ? e.message : String(e));
  }
}
