// GEO OS Utilities API: department Z energy and utilities methods (network
// connectivity tracing, fault isolation with verified closure sets, outage
// footprint with restoration ordering, least-cost routing with constraint
// penalties, US DOT 49 CFR 192.5 class location analysis). All computation is
// delegated to the pure functions in src/lib/geoos/utilities.ts; this route
// adds typed validation with verbatim errors, rate limiting and the capability
// description. No live feeds: every node, segment, building and constraint
// polygon is user-supplied request data.

import { clientIp, jsonError, rateLimit } from "@/lib/geoos/http";
import { ValidationError } from "@/lib/geoos/intel";
import {
  buildNetwork,
  classLocation,
  isolateFault,
  leastCostRoute,
  outageFootprint,
  samplePipeline,
  sampleNetwork,
  traceConnectivity,
  type UtilNode,
  type UtilSegment,
} from "@/lib/geoos/utilities";

export const dynamic = "force-dynamic";

const CAPABILITY = {
  api: "/api/geoos/utilities",
  department: "Z",
  title: "Energy and Utilities",
  actions: ["build", "trace", "isolate", "route", "class-location", "outage", "sample"],
  description:
    "Utility network modeling: build from nodes and segments, trace upstream/downstream connectivity, plan fault isolation with verified closure sets, outage footprint with greedy restoration ordering, least-cost grid routing around constraint polygons, and 49 CFR 192.5 class location windows with building counts.",
  note: "All inputs are user-supplied request data; results are computed, never sampled.",
};

function parseNodes(raw: unknown): UtilNode[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new ValidationError("nodes must be a non-empty array");
  return raw.map((n, i) => {
    if (typeof n !== "object" || n === null) throw new ValidationError(`nodes[${i}] must be an object`);
    const o = n as Record<string, unknown>;
    if (typeof o.id !== "string" || o.id.length === 0) throw new ValidationError(`nodes[${i}].id must be a non-empty string`);
    const lat = Number(o.lat);
    const lon = Number(o.lon);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new ValidationError(`nodes[${i}].lat must be a number in [-90, 90], got ${o.lat}`);
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) throw new ValidationError(`nodes[${i}].lon must be a number in [-180, 180], got ${o.lon}`);
    const kind = o.kind;
    if (kind !== "source" && kind !== "valve" && kind !== "switch" && kind !== "junction" && kind !== "customer")
      throw new ValidationError(`nodes[${i}].kind must be source | valve | switch | junction | customer, got ${String(kind)}`);
    let customers: number | undefined;
    if (o.customers !== undefined) {
      customers = Number(o.customers);
      if (!Number.isInteger(customers) || customers < 0) throw new ValidationError(`nodes[${i}].customers must be a non-negative integer`);
    }
    return { id: o.id, lat, lon, kind, customers, critical: Boolean(o.critical) };
  });
}

function parseSegments(raw: unknown): UtilSegment[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new ValidationError("segments must be a non-empty array");
  return raw.map((s, i) => {
    if (typeof s !== "object" || s === null) throw new ValidationError(`segments[${i}] must be an object`);
    const o = s as Record<string, unknown>;
    if (typeof o.id !== "string" || o.id.length === 0) throw new ValidationError(`segments[${i}].id must be a non-empty string`);
    if (typeof o.from !== "string") throw new ValidationError(`segments[${i}].from must be a node id string`);
    if (typeof o.to !== "string") throw new ValidationError(`segments[${i}].to must be a node id string`);
    return { id: o.id, from: o.from, to: o.to };
  });
}

function parseLatLon(raw: unknown, name: string): [number, number] {
  if (typeof raw !== "object" || raw === null) throw new ValidationError(`${name} must be an object {lat, lon}`);
  const o = raw as Record<string, unknown>;
  const lat = Number(o.lat);
  const lon = Number(o.lon);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new ValidationError(`${name}.lat must be a number in [-90, 90]`);
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) throw new ValidationError(`${name}.lon must be a number in [-180, 180]`);
  return [lat, lon];
}

function parsePolyline(raw: unknown, name: string): [number, number][] {
  if (!Array.isArray(raw) || raw.length < 2) throw new ValidationError(`${name} must be an array of at least 2 [lat, lon] pairs`);
  return raw.map((p, i) => {
    if (!Array.isArray(p) || p.length < 2) throw new ValidationError(`${name}[${i}] must be a [lat, lon] pair`);
    const lat = Number(p[0]);
    const lon = Number(p[1]);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new ValidationError(`${name}[${i}].lat out of domain`);
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) throw new ValidationError(`${name}[${i}].lon out of domain`);
    return [lat, lon] as [number, number];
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
      case "sample": {
        return Response.json({ network: sampleNetwork(), pipeline: samplePipeline() });
      }
      case "build": {
        const net = buildNetwork(parseNodes(body.nodes), parseSegments(body.segments));
        return Response.json({ nodeCount: net.nodes.length, segmentCount: net.segments.length, integrity: net.integrity });
      }
      case "trace": {
        const net = buildNetwork(parseNodes(body.nodes), parseSegments(body.segments));
        if (typeof body.nodeId !== "string") throw new ValidationError("nodeId must be a string");
        return Response.json(traceConnectivity(net, body.nodeId));
      }
      case "isolate": {
        const net = buildNetwork(parseNodes(body.nodes), parseSegments(body.segments));
        if (typeof body.nodeId !== "string") throw new ValidationError("nodeId must be a string");
        return Response.json(isolateFault(net, body.nodeId));
      }
      case "outage": {
        const net = buildNetwork(parseNodes(body.nodes), parseSegments(body.segments));
        if (typeof body.nodeId !== "string") throw new ValidationError("nodeId must be a string");
        return Response.json(outageFootprint(net, body.nodeId));
      }
      case "route": {
        const start = parseLatLon(body.start, "start");
        const end = parseLatLon(body.end, "end");
        if (!Array.isArray(body.constraints)) throw new ValidationError("constraints must be an array of rings ([lat, lon] pairs)");
        const constraints = (body.constraints as unknown[]).map((ring, i) => {
          if (!Array.isArray(ring) || ring.length < 3) throw new ValidationError(`constraints[${i}] must be a ring of at least 3 [lat, lon] pairs`);
          return parsePolyline(ring, `constraints[${i}]`);
        });
        const cellDeg = Number(body.cellDeg ?? 0.0005);
        const penaltyFactor = Number(body.penaltyFactor ?? 10);
        return Response.json(leastCostRoute(start, end, constraints, cellDeg, penaltyFactor));
      }
      case "class-location": {
        const pipeline = parsePolyline(body.pipeline, "pipeline");
        if (!Array.isArray(body.buildings) || body.buildings.length === 0) throw new ValidationError("buildings must be a non-empty array of {lat, lon, stories?}");
        const buildings = (body.buildings as unknown[]).map((b, i) => {
          if (typeof b !== "object" || b === null) throw new ValidationError(`buildings[${i}] must be an object`);
          const o = b as Record<string, unknown>;
          const lat = Number(o.lat);
          const lon = Number(o.lon);
          if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new ValidationError(`buildings[${i}].lat out of domain`);
          if (!Number.isFinite(lon) || lon < -180 || lon > 180) throw new ValidationError(`buildings[${i}].lon out of domain`);
          const stories = o.stories === undefined ? undefined : Number(o.stories);
          if (stories !== undefined && (!Number.isInteger(stories) || stories < 1)) throw new ValidationError(`buildings[${i}].stories must be a positive integer`);
          return { lat, lon, stories };
        });
        const windowMiles = Number(body.windowMiles ?? 1);
        const stepMiles = Number(body.stepMiles ?? 0.25);
        return Response.json(classLocation(pipeline, buildings, windowMiles, stepMiles));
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
