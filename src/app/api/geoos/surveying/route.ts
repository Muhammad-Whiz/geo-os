// GEO OS Surveying API: department B land surveying methods (closed traverse
// adjustment with the compass rule, differential level run adjustment,
// stakeout plans, NOAA solar position, geodetic direct and inverse problems).
// All computation is delegated to the pure functions in
// src/lib/geoos/surveying.ts; this route adds typed validation with verbatim
// errors, rate limiting and the capability description. No live feeds.

import { clientIp, jsonError, rateLimit } from "@/lib/geoos/http";
import { ValidationError } from "@/lib/geoos/intel";
import {
  geodesicDirect,
  geodesicInverse,
  levelAdjust,
  solarPosition,
  stakeoutPlan,
  traverseAdjust,
  type LevelSetup,
  type StakeoutPoint,
  type TraverseLeg,
} from "@/lib/geoos/surveying";

export const dynamic = "force-dynamic";

const CAPABILITY = {
  api: "/api/geoos/surveying",
  department: "B",
  title: "Land Surveying",
  actions: ["traverse", "level-run", "stakeout", "solar", "geodesic"],
  description:
    "Field survey computations: closed traverse adjustment with the compass (Bowditch) rule and shoelace area, differential level runs with proportional closure distribution, numbered stakeout sheets from a station and backsight, NOAA solar position for field session planning, and Vincenty geodetic direct and inverse problems on WGS84.",
  note: "All inputs are user-supplied request data; results are computed, never sampled.",
};

function parseLegs(raw: unknown): TraverseLeg[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new ValidationError("legs must be a non-empty array");
  return raw.map((l, i) => {
    if (typeof l !== "object" || l === null) throw new ValidationError(`legs[${i}] must be an object`);
    const o = l as Record<string, unknown>;
    if (typeof o.from !== "string" || o.from.length === 0) throw new ValidationError(`legs[${i}].from must be a non-empty string`);
    if (typeof o.to !== "string" || o.to.length === 0) throw new ValidationError(`legs[${i}].to must be a non-empty string`);
    const bearingDeg = Number(o.bearingDeg);
    if (!Number.isFinite(bearingDeg)) throw new ValidationError(`legs[${i}].bearingDeg must be a number, got ${o.bearingDeg}`);
    const distM = Number(o.distM);
    if (!Number.isFinite(distM) || distM <= 0) throw new ValidationError(`legs[${i}].distM must be a positive number, got ${o.distM}`);
    return { from: o.from, to: o.to, bearingDeg, distM };
  });
}

export async function GET() {
  return Response.json(CAPABILITY);
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(ip, 120, 60000);
  if (!rl.ok) return jsonError(429, `rate limit exceeded, retry after ${rl.retryAfterSec}s`);
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonError(400, "request body must be valid JSON");
  }
  const action = body.action;
  try {
    switch (action) {
      case "traverse": {
        const legs = parseLegs(body.legs);
        const startLat = Number(body.startLat);
        const startLon = Number(body.startLon);
        if (!Number.isFinite(startLat) || startLat < -90 || startLat > 90) throw new ValidationError("startLat must be a number in [-90, 90]");
        if (!Number.isFinite(startLon) || startLon < -180 || startLon > 180) throw new ValidationError("startLon must be a number in [-180, 180]");
        return Response.json(traverseAdjust(legs, startLat, startLon));
      }
      case "level-run": {
        if (!Array.isArray(body.setups) || body.setups.length === 0) throw new ValidationError("setups must be a non-empty array of {bs, fs}");
        const setups: LevelSetup[] = (body.setups as unknown[]).map((s, i) => {
          if (typeof s !== "object" || s === null) throw new ValidationError(`setups[${i}] must be an object`);
          const o = s as Record<string, unknown>;
          const bs = Number(o.bs);
          const fs = Number(o.fs);
          if (!Number.isFinite(bs) || bs < 0) throw new ValidationError(`setups[${i}].bs must be a non-negative number, got ${o.bs}`);
          if (!Number.isFinite(fs) || fs < 0) throw new ValidationError(`setups[${i}].fs must be a non-negative number, got ${o.fs}`);
          return { bs, fs };
        });
        const startElevation = Number(body.startElevation);
        if (!Number.isFinite(startElevation)) throw new ValidationError("startElevation must be a number");
        const knownEndElevation = body.knownEndElevation === undefined ? undefined : Number(body.knownEndElevation);
        if (knownEndElevation !== undefined && !Number.isFinite(knownEndElevation)) throw new ValidationError("knownEndElevation must be a number");
        return Response.json(levelAdjust(setups, startElevation, knownEndElevation));
      }
      case "stakeout": {
        const stationLat = Number(body.stationLat);
        const stationLon = Number(body.stationLon);
        if (!Number.isFinite(stationLat) || stationLat < -90 || stationLat > 90) throw new ValidationError("stationLat must be a number in [-90, 90]");
        if (!Number.isFinite(stationLon) || stationLon < -180 || stationLon > 180) throw new ValidationError("stationLon must be a number in [-180, 180]");
        const backsightAzimuthDeg = Number(body.backsightAzimuthDeg);
        if (!Number.isFinite(backsightAzimuthDeg)) throw new ValidationError("backsightAzimuthDeg must be a number");
        if (!Array.isArray(body.points) || body.points.length === 0) throw new ValidationError("points must be a non-empty array of {id, lat, lon, elevationM?}");
        const points: StakeoutPoint[] = (body.points as unknown[]).map((p, i) => {
          if (typeof p !== "object" || p === null) throw new ValidationError(`points[${i}] must be an object`);
          const o = p as Record<string, unknown>;
          if (typeof o.id !== "string" || o.id.length === 0) throw new ValidationError(`points[${i}].id must be a non-empty string`);
          const lat = Number(o.lat);
          const lon = Number(o.lon);
          if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new ValidationError(`points[${i}].lat must be a number in [-90, 90], got ${o.lat}`);
          if (!Number.isFinite(lon) || lon < -180 || lon > 180) throw new ValidationError(`points[${i}].lon must be a number in [-180, 180], got ${o.lon}`);
          const elevationM = o.elevationM === undefined ? undefined : Number(o.elevationM);
          if (elevationM !== undefined && !Number.isFinite(elevationM)) throw new ValidationError(`points[${i}].elevationM must be a number`);
          return { id: o.id, lat, lon, elevationM };
        });
        return Response.json(stakeoutPlan(stationLat, stationLon, backsightAzimuthDeg, points));
      }
      case "solar": {
        const lat = Number(body.lat);
        const lon = Number(body.lon);
        if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new ValidationError("lat must be a number in [-90, 90]");
        if (!Number.isFinite(lon) || lon < -180 || lon > 180) throw new ValidationError("lon must be a number in [-180, 180]");
        const dateUtc = new Date(String(body.dateUtc ?? ""));
        if (isNaN(dateUtc.getTime())) throw new ValidationError("dateUtc must be an ISO 8601 date string, got " + String(body.dateUtc));
        return Response.json(solarPosition(lat, lon, dateUtc));
      }
      case "geodesic": {
        const mode = body.mode === "direct" ? "direct" : "inverse";
        const lat1 = Number(body.lat1);
        const lon1 = Number(body.lon1);
        if (!Number.isFinite(lat1) || lat1 < -90 || lat1 > 90) throw new ValidationError("lat1 must be a number in [-90, 90]");
        if (!Number.isFinite(lon1) || lon1 < -180 || lon1 > 180) throw new ValidationError("lon1 must be a number in [-180, 180]");
        if (mode === "inverse") {
          const lat2 = Number(body.lat2);
          const lon2 = Number(body.lon2);
          if (!Number.isFinite(lat2) || lat2 < -90 || lat2 > 90) throw new ValidationError("lat2 must be a number in [-90, 90]");
          if (!Number.isFinite(lon2) || lon2 < -180 || lon2 > 180) throw new ValidationError("lon2 must be a number in [-180, 180]");
          return Response.json(geodesicInverse(lat1, lon1, lat2, lon2));
        }
        const azimuth1Deg = Number(body.azimuth1Deg);
        const distM = Number(body.distM);
        if (!Number.isFinite(azimuth1Deg)) throw new ValidationError("azimuth1Deg must be a number");
        if (!Number.isFinite(distM) || distM < 0) throw new ValidationError("distM must be a non-negative number");
        return Response.json(geodesicDirect(lat1, lon1, azimuth1Deg, distM));
      }
      default:
        return jsonError(400, `unknown action ${String(action)}; expected one of ${CAPABILITY.actions.join(", ")}`);
    }
  } catch (err) {
    if (err instanceof ValidationError) return jsonError(400, err.message);
    const message = err instanceof Error ? err.message : String(err);
    return jsonError(500, message);
  }
}
