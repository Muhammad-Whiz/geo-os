// GEO OS Utilities: department Z energy and utilities methods. All computation
// is pure and deterministic on user-supplied network and geometry inputs: BFS
// connectivity tracing, isolation planning with verified closure sets, outage
// restoration ordering, least-cost grid routing with constraint penalties, and
// US DOT 49 CFR 192.5 class location analysis. No live feeds: every node,
// segment, building and constraint polygon is request data.

import { ValidationError } from "@/lib/geoos/intel";

export type NodeKind = "source" | "valve" | "switch" | "junction" | "customer";

export type UtilNode = {
  id: string;
  lat: number;
  lon: number;
  kind: NodeKind;
  customers?: number;
  critical?: boolean;
};

export type UtilSegment = { id: string; from: string; to: string };

export type UtilityNetwork = {
  nodes: UtilNode[];
  segments: { id: string; from: string; to: string; lengthM: number }[];
  adjacency: Map<string, { to: string; segmentId: string; lengthM: number }[]>;
  integrity: { danglingRefs: string[]; duplicateNodeIds: string[]; duplicateSegmentIds: string[]; totalLengthKm: number };
};

export function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371008.8;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function requireCondition(cond: boolean, message: string): void {
  if (!cond) throw new ValidationError(message);
}

export function buildNetwork(nodes: UtilNode[], segments: UtilSegment[]): UtilityNetwork {
  requireCondition(Array.isArray(nodes) && nodes.length > 0, "nodes must be a non-empty array");
  requireCondition(Array.isArray(segments), "segments must be an array");
  const seenNode = new Set<string>();
  const dupNode: string[] = [];
  for (const n of nodes) {
    requireCondition(typeof n.id === "string" && n.id.length > 0, "every node needs a non-empty id");
    requireCondition(Number.isFinite(n.lat) && n.lat >= -90 && n.lat <= 90, `node ${n.id}: lat must be a finite number in [-90, 90]`);
    requireCondition(Number.isFinite(n.lon) && n.lon >= -180 && n.lon <= 180, `node ${n.id}: lon must be a finite number in [-180, 180]`);
    requireCondition(["source", "valve", "switch", "junction", "customer"].includes(n.kind), `node ${n.id}: kind must be source | valve | switch | junction | customer`);
    if (n.customers !== undefined) requireCondition(Number.isInteger(n.customers) && n.customers >= 0, `node ${n.id}: customers must be a non-negative integer`);
    if (seenNode.has(n.id)) dupNode.push(n.id);
    seenNode.add(n.id);
  }
  requireCondition(dupNode.length === 0, `duplicate node ids: ${dupNode.join(", ")}`);
  const seenSeg = new Set<string>();
  const dupSeg: string[] = [];
  const dangling: string[] = [];
  for (const s of segments) {
    requireCondition(typeof s.id === "string" && s.id.length > 0, "every segment needs a non-empty id");
    requireCondition(seenNode.has(s.from), `segment ${s.id}: from references unknown node ${s.from}`);
    requireCondition(seenNode.has(s.to), `segment ${s.id}: to references unknown node ${s.to}`);
    if (seenSeg.has(s.id)) dupSeg.push(s.id);
    seenSeg.add(s.id);
    if (!seenNode.has(s.from) || !seenNode.has(s.to)) dangling.push(s.id);
  }
  requireCondition(dupSeg.length === 0, `duplicate segment ids: ${dupSeg.join(", ")}`);
  const segs = segments.map((s) => {
    const a = nodes.find((n) => n.id === s.from)!;
    const b = nodes.find((n) => n.id === s.to)!;
    return { id: s.id, from: s.from, to: s.to, lengthM: haversineM(a.lat, a.lon, b.lat, b.lon) };
  });
  const adjacency = new Map<string, { to: string; segmentId: string; lengthM: number }[]>();
  for (const n of nodes) adjacency.set(n.id, []);
  for (const s of segs) {
    adjacency.get(s.from)!.push({ to: s.to, segmentId: s.id, lengthM: s.lengthM });
    adjacency.get(s.to)!.push({ to: s.from, segmentId: s.id, lengthM: s.lengthM });
  }
  const totalLengthKm = segs.reduce((acc, s) => acc + s.lengthM, 0) / 1000;
  return { nodes, segments: segs, adjacency, integrity: { danglingRefs: dangling, duplicateNodeIds: dupNode, duplicateSegmentIds: dupSeg, totalLengthKm } };
}

function reachableAfterClosure(net: UtilityNetwork, closedNodes: Set<string>, removedSegments: Set<string> = new Set()): Set<string> {
  const seen = new Set<string>();
  // BFS from every source that is itself not closed; a closed source serves nothing
  const queue: string[] = [];
  for (const n of net.nodes) {
    if (n.kind === "source" && !closedNodes.has(n.id)) {
      seen.add(n.id);
      queue.push(n.id);
    }
  }
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const edge of net.adjacency.get(cur) ?? []) {
      if (closedNodes.has(edge.to) || removedSegments.has(edge.segmentId)) continue;
      if (seen.has(edge.to)) continue;
      seen.add(edge.to);
      queue.push(edge.to);
    }
  }
  return seen;
}

export type TraceResult = {
  nodeId: string;
  sourcesReachable: string[];
  upstreamNodes: string[];
  upstreamCustomers: number;
  downstreamNodes: string[];
  downstreamCustomers: number;
  downstreamCritical: string[];
};

function customersIn(net: UtilityNetwork, ids: Set<string>): number {
  return net.nodes.filter((n) => ids.has(n.id) && n.kind === "customer").reduce((acc, n) => acc + (n.customers ?? 1), 0);
}

export function traceConnectivity(net: UtilityNetwork, nodeId: string): TraceResult {
  requireCondition(net.adjacency.has(nodeId), `unknown node id ${nodeId}`);
  requireCondition(net.nodes.some((n) => n.id === nodeId), `unknown node id ${nodeId}`);
  const sources = new Set(net.nodes.filter((n) => n.kind === "source").map((n) => n.id));
  // downstream: nodes that lose source connectivity when nodeId is closed
  // (every path from any source to them passes through nodeId); in an
  // undirected network this is the only honest definition
  const liveClosed = reachableAfterClosure(net, new Set([nodeId]));
  const down = new Set<string>();
  for (const n of net.nodes) {
    if (n.id === nodeId) continue;
    if (sources.has(n.id)) continue;
    if (!liveClosed.has(n.id)) down.add(n.id);
  }
  const downstreamNodes = [...down];
  // upstream: everything source-connected (no closures) that is not downstream
  const live = reachableAfterClosure(net, new Set());
  const upstream = new Set([...live].filter((id) => !down.has(id) && id !== nodeId));
  const upstreamNodes = [...upstream];
  const downstreamCritical = net.nodes.filter((n) => down.has(n.id) && n.critical).map((n) => n.id);
  return {
    nodeId,
    sourcesReachable: [...sources].filter((s) => upstream.has(s)),
    upstreamNodes,
    upstreamCustomers: customersIn(net, upstream),
    downstreamNodes,
    downstreamCustomers: customersIn(net, down),
    downstreamCritical,
  };
}

export type IsolateResult = {
  faultNodeId: string;
  closureSet: string[];
  closureValid: boolean;
  customersAffected: number;
  criticalAffected: string[];
  perDeviceDelta: { deviceId: string; customersIfClosedAlone: number }[];
  note: string;
};

export function isolateFault(net: UtilityNetwork, faultNodeId: string): IsolateResult {
  requireCondition(net.adjacency.has(faultNodeId), `unknown fault node id ${faultNodeId}`);
  const interruptible = net.nodes.filter((n) => n.kind === "valve" || n.kind === "switch").map((n) => n.id);
  requireCondition(interruptible.length > 0, "no interruptible devices (valve or switch nodes) exist in this network");
  const sources = new Set(net.nodes.filter((n) => n.kind === "source").map((n) => n.id));
  // candidate: closing device d must disconnect the fault from all sources:
  // apply d as closed AND removed from the graph, then check the fault is
  // unreachable. Closed nodes are removed entirely (valve/switch closure cuts
  // the node out of the network).
  const disconnected = (closed: Set<string>): boolean => {
    // BFS from sources over nodes not in closed
    const seen = new Set<string>();
    const queue = [...sources];
    for (const s of sources) seen.add(s);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const edge of net.adjacency.get(cur) ?? []) {
        if (closed.has(edge.to)) continue;
        if (seen.has(edge.to)) continue;
        seen.add(edge.to);
        queue.push(edge.to);
      }
    }
    return !seen.has(faultNodeId);
  };
  const closure = new Set<string>();
  // greedy: repeatedly add the candidate that maximizes customers removed from
  // the fault's reachable side while still disconnecting when applied together
  const customersAround = (d: string): number => customersIn(net, new Set(net.adjacency.get(d)?.map((e) => e.to) ?? []));
  const sorted = [...interruptible].sort((a, b) => customersAround(b) - customersAround(a));
  for (const d of sorted) {
    const trial = new Set([...closure, d]);
    if (disconnected(trial)) closure.add(d);
    if (closure.size > 0 && disconnected(closure)) break;
  }
  const closureValid = closure.size > 0 && disconnected(closure);
  if (!closureValid) {
    return {
      faultNodeId,
      closureSet: [],
      closureValid: false,
      customersAffected: 0,
      criticalAffected: [],
      perDeviceDelta: [],
      note: "no closure set of valves and switches disconnects this fault node from all sources; the network needs an additional interruptible device (reported honestly, not faked)",
    };
  }
  // apply closure: fault side = nodes reachable from fault when closed devices removed
  const faultSide = (): Set<string> => {
    const seen = new Set<string>([faultNodeId]);
    const queue = [faultNodeId];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const edge of net.adjacency.get(cur) ?? []) {
        if (closure.has(edge.to)) continue;
        if (seen.has(edge.to)) continue;
        seen.add(edge.to);
        queue.push(edge.to);
      }
    }
    return seen;
  };
  const side = faultSide();
  side.delete(faultNodeId);
  // the fault node's own customers are part of the outage impact
  const customersAffected = customersIn(net, side) + customersIn(net, new Set([faultNodeId]));
  const criticalAffected = net.nodes.filter((n) => side.has(n.id) && n.critical).map((n) => n.id);
  const perDeviceDelta = [...closure].map((d) => {
    const alone = new Set([d]);
    let affected = 0;
    if (disconnected(alone)) {
      const s2 = new Set<string>([faultNodeId]);
      const q = [faultNodeId];
      while (q.length > 0) {
        const cur = q.shift()!;
        for (const edge of net.adjacency.get(cur) ?? []) {
          if (alone.has(edge.to)) continue;
          if (s2.has(edge.to)) continue;
          s2.add(edge.to);
          q.push(edge.to);
        }
      }
      s2.delete(faultNodeId);
      affected = customersIn(net, s2);
    }
    return { deviceId: d, customersIfClosedAlone: affected };
  });
  return {
    faultNodeId,
    closureSet: [...closure],
    closureValid: true,
    customersAffected,
    criticalAffected,
    perDeviceDelta,
    note: "closure verified by breadth-first reachability after applying the set: the fault node is disconnected from every source",
  };
}

export type OutageResult = {
  faultNodeId: string;
  closureSet: string[];
  customersOut: number;
  criticalOut: string[];
  restorationOrder: { step: number; deviceId: string; customersRestored: number; cumulativeRestored: number }[];
  totalRestored: number;
};

export function outageFootprint(net: UtilityNetwork, faultNodeId: string): OutageResult {
  const iso = isolateFault(net, faultNodeId);
  requireCondition(iso.closureValid, `isolation impossible for ${faultNodeId}: ${iso.note}`);
  const closed = new Set(iso.closureSet);
  const sources = new Set(net.nodes.filter((n) => n.kind === "source").map((n) => n.id));
  const servedWith = (open: Set<string>): number => {
    const seen = new Set<string>();
    const queue = [...sources];
    for (const s of sources) seen.add(s);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const edge of net.adjacency.get(cur) ?? []) {
        if (closed.has(edge.to) && !open.has(edge.to)) continue;
        if (seen.has(edge.to)) continue;
        seen.add(edge.to);
        queue.push(edge.to);
      }
    }
    return customersIn(net, seen);
  };
  const fullServed = servedWith(new Set([...closed]));
  const customersOut = fullServed - servedWith(new Set());
  // critical nodes on the fault side (cut off from sources by the closure)
  const faultSideNodes = new Set<string>();
  {
    const seen = new Set<string>([faultNodeId]);
    const queue = [faultNodeId];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const edge of net.adjacency.get(cur) ?? []) {
        if (closed.has(edge.to)) continue;
        if (seen.has(edge.to)) continue;
        seen.add(edge.to);
        queue.push(edge.to);
      }
    }
    for (const id of seen) faultSideNodes.add(id);
  }
  const criticalList = net.nodes.filter((n) => faultSideNodes.has(n.id) && n.critical).map((n) => n.id);
  const restorationOrder: { step: number; deviceId: string; customersRestored: number; cumulativeRestored: number }[] = [];
  const remaining = new Set(iso.closureSet);
  let cumulative = 0;
  let step = 0;
  while (remaining.size > 0) {
    let best: string | null = null;
    let bestRestored = -1;
    for (const d of remaining) {
      // customers restored by opening d now = served after opening d minus served before
      const openSet = new Set([...iso.closureSet].filter((x) => !remaining.has(x) || x === d));
      const after = servedWith(openSet);
      const beforeSet = new Set([...iso.closureSet].filter((x) => !remaining.has(x)));
      const before = servedWith(beforeSet);
      const gain = after - before;
      if (gain > bestRestored) {
        bestRestored = gain;
        best = d;
      }
    }
    if (best === null) break;
    remaining.delete(best);
    step++;
    cumulative += bestRestored;
    restorationOrder.push({ step, deviceId: best, customersRestored: bestRestored, cumulativeRestored: cumulative });
  }
  return {
    faultNodeId,
    closureSet: iso.closureSet,
    customersOut,
    criticalOut: criticalList,
    restorationOrder,
    totalRestored: cumulative,
  };
}

export type RouteResult = {
  path: { type: "LineString"; coordinates: [number, number][] };
  lengthKm: number;
  baseCost: number;
  penaltyCost: number;
  constraintCellsCrossed: number;
  cells: { cols: number; rows: number; cellDeg: number; bboxMinLon: number; bboxMinLat: number };
  note: string;
};

function pointInPolygon(lon: number, lat: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    const intersect = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function leastCostRoute(
  start: [number, number],
  end: [number, number],
  constraints: [number, number][][],
  cellDeg: number,
  penaltyFactor: number,
): RouteResult {
  requireCondition(Number.isFinite(start[0]) && start[0] >= -90 && start[0] <= 90, "start lat out of domain");
  requireCondition(Number.isFinite(start[1]) && start[1] >= -180 && start[1] <= 180, "start lon out of domain");
  requireCondition(Number.isFinite(end[0]) && end[0] >= -90 && end[0] <= 90, "end lat out of domain");
  requireCondition(Number.isFinite(end[1]) && end[1] >= -180 && end[1] <= 180, "end lon out of domain");
  requireCondition(cellDeg > 0 && cellDeg <= 1, "cellDeg must be in (0, 1] degrees");
  requireCondition(penaltyFactor >= 1, "penaltyFactor must be >= 1");
  const pad = Math.max(cellDeg * 2, 0.01);
  const minLon = Math.min(start[1], end[1]) - pad;
  const maxLon = Math.max(start[1], end[1]) + pad;
  const minLat = Math.min(start[0], end[0]) - pad;
  const maxLat = Math.max(start[0], end[0]) + pad;
  const cols = Math.max(2, Math.ceil((maxLon - minLon) / cellDeg) + 1);
  const rows = Math.max(2, Math.ceil((maxLat - minLat) / cellDeg) + 1);
  requireCondition(cols * rows <= 4000000, `grid too large: ${cols} x ${rows}; increase cellDeg`);
  // rings are [lat, lon] pairs, so the polygon test uses x = lat, y = lon
  const inConstraint = (lat: number, lon: number): boolean => constraints.some((ring) => pointInPolygon(lat, lon, ring));
  const cellCost = (r: number, c: number): number => {
    const lat = minLat + r * cellDeg;
    const lon = minLon + c * cellDeg;
    return inConstraint(lat, lon) ? penaltyFactor : 1;
  };
  // A* with 8-neighbourhood, step cost = distance scaled by cell cost average
  const startCell = { r: Math.round((start[0] - minLat) / cellDeg), c: Math.round((start[1] - minLon) / cellDeg) };
  const endCell = { r: Math.round((end[0] - minLat) / cellDeg), c: Math.round((end[1] - minLon) / cellDeg) };
  const key = (r: number, c: number) => r * cols + c;
  const h = (r: number, c: number): number => {
    const dr = (r - endCell.r) * cellDeg * 111320;
    const dc = (c - endCell.c) * cellDeg * 111320 * Math.cos((minLat + r * cellDeg) * (Math.PI / 180));
    return Math.sqrt(dr * dr + dc * dc);
  };
  const gScore = new Map<number, number>();
  const cameFrom = new Map<number, number>();
  const openSet: [number, number, number][] = [[h(startCell.r, startCell.c), key(startCell.r, startCell.c), 0]];
  gScore.set(key(startCell.r, startCell.c), 0);
  // 8-neighbourhood: the geometric step length already accounts for diagonal
  // distance, so no extra multiplier (double-applying SQRT2 made diagonals
  // cost more than two cardinals and produced axis-aligned L paths)
  const dirs: [number, number][] = [
    [-1, 0], [1, 0], [0, -1], [0, 1],
    [-1, -1], [-1, 1], [1, -1], [1, 1],
  ];
  let constraintCellsCrossed = 0;
  while (openSet.length > 0) {
    openSet.sort((a, b) => a[0] - b[0]);
    const [, curKey, curG] = openSet.shift()!;
    const curR = Math.floor(curKey / cols);
    const curC = curKey % cols;
    if (curR === endCell.r && curC === endCell.c) break;
    for (const [dr, dc] of dirs) {
      const nr = curR + dr;
      const nc = curC + dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      const stepLatM = dr * cellDeg * 111320;
      const stepLonM = dc * cellDeg * 111320 * Math.cos((minLat + nr * cellDeg) * (Math.PI / 180));
      const stepM = Math.sqrt(stepLatM * stepLatM + stepLonM * stepLonM);
      const cost = stepM * ((cellCost(curR, curC) + cellCost(nr, nc)) / 2);
      const tentative = curG + cost;
      const nk = key(nr, nc);
      if (!gScore.has(nk) || tentative < (gScore.get(nk) ?? Infinity)) {
        gScore.set(nk, tentative);
        cameFrom.set(nk, curKey);
        openSet.push([tentative + h(nr, nc), nk, tentative]);
      }
    }
  }
  requireCondition(gScore.has(key(endCell.r, endCell.c)), "no path found between start and end on the grid");
  const pathKeys: number[] = [];
  let k = key(endCell.r, endCell.c);
  while (k !== undefined) {
    pathKeys.push(k);
    const prev = cameFrom.get(k);
    if (prev === undefined) break;
    k = prev;
  }
  pathKeys.reverse();
  const coords = pathKeys.map((pk) => {
    const r = Math.floor(pk / cols);
    const c = pk % cols;
    return [minLon + c * cellDeg, minLat + r * cellDeg] as [number, number];
  });
  let lengthM = 0;
  let penaltyCost = 0;
  let baseCost = 0;
  for (let i = 1; i < pathKeys.length; i++) {
    const [lonA, latA] = coords[i - 1];
    const [lonB, latB] = coords[i];
    const d = haversineM(latA, lonA, latB, lonB);
    lengthM += d;
    const cA = cellCost(Math.floor(pathKeys[i - 1] / cols), pathKeys[i - 1] % cols);
    const cB = cellCost(Math.floor(pathKeys[i] / cols), pathKeys[i] % cols);
    baseCost += d;
    penaltyCost += d * ((cA + cB) / 2 - 1);
    if (cB > 1) constraintCellsCrossed++;
  }
  return {
    path: { type: "LineString", coordinates: coords },
    lengthKm: lengthM / 1000,
    baseCost,
    penaltyCost,
    constraintCellsCrossed,
    cells: { cols, rows, cellDeg, bboxMinLon: minLon, bboxMinLat: minLat },
    note: `A* on a ${cols} x ${rows} grid at ${cellDeg} degrees resolution; costs are grid-approximate and cells inside constraint polygons cost ${penaltyFactor}x`,
  };
}

export type ClassWindow = { startM: number; endM: number; dwellings: number; classNumber: 1 | 2 | 3 | 4; classLabel: string };

export type ClassLocationResult = {
  windows: ClassWindow[];
  mergedSegments: { startM: number; endM: number; classNumber: number; classLabel: string }[];
  peakWindow: ClassWindow;
  totalLengthM: number;
  methodNote: string;
};

const YARDS_220_M = 201.168;
const MILE_M = 1609.344;

export function classLocation(
  pipeline: [number, number][],
  buildings: { lat: number; lon: number; stories?: number }[],
  windowMiles = 1,
  stepMiles = 0.25,
): ClassLocationResult {
  requireCondition(Array.isArray(pipeline) && pipeline.length >= 2, "pipeline must be a polyline with at least 2 points");
  requireCondition(buildings.every((b) => Number.isFinite(b.lat) && Number.isFinite(b.lon)), "every building needs finite lat and lon");
  // cumulative distance along pipeline with equirectangular scaling
  const dist = (a: [number, number], b: [number, number]): number => {
    const latAvg = ((a[0] + b[0]) / 2) * (Math.PI / 180);
    const dx = (b[1] - a[1]) * 111320 * Math.cos(latAvg);
    const dy = (b[0] - a[0]) * 111320;
    return Math.sqrt(dx * dx + dy * dy);
  };
  const cum: number[] = [0];
  for (let i = 1; i < pipeline.length; i++) cum.push(cum[i - 1] + dist(pipeline[i - 1], pipeline[i]));
  const totalLengthM = cum[cum.length - 1];
  requireCondition(totalLengthM > 0, "pipeline has zero length");
  const windowM = windowMiles * MILE_M;
  const stepM = stepMiles * MILE_M;
  // nearest point on the polyline per building with its along-pipeline distance
  const buildingAlong: { dist: number; along: number; fourPlus: boolean }[] = buildings.map((b) => {
    let minD = Infinity;
    let minAlong = 0;
    let walked = 0;
    for (let i = 1; i < pipeline.length; i++) {
      const a = pipeline[i - 1], c = pipeline[i];
      const segLen = dist(a, c);
      if (segLen === 0) {
        walked += segLen;
        continue;
      }
      const latAvg = ((a[0] + c[0]) / 2) * (Math.PI / 180);
      const ax = a[1] * 111320 * Math.cos(latAvg), ay = a[0] * 111320;
      const cx = c[1] * 111320 * Math.cos(latAvg), cy = c[0] * 111320;
      const bx = b.lon * 111320 * Math.cos(latAvg), by = b.lat * 111320;
      const vx = cx - ax, vy = cy - ay;
      const wx = bx - ax, wy = by - ay;
      const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / (vx * vx + vy * vy)));
      const px = ax + t * vx, py = ay + t * vy;
      const d = Math.sqrt((bx - px) ** 2 + (by - py) ** 2);
      if (d < minD) {
        minD = d;
        minAlong = walked + t * segLen;
      }
      walked += segLen;
    }
    return { dist: minD, along: minAlong, fourPlus: (b.stories ?? 1) >= 4 };
  });
  const windows: ClassWindow[] = [];
  for (let wStart = 0; wStart < totalLengthM - 1e-9; wStart += stepM) {
    const wEnd = Math.min(wStart + windowM, totalLengthM);
    let dwellings = 0;
    let fourPlus = false;
    for (const b of buildingAlong) {
      if (b.dist > YARDS_220_M) continue;
      if (b.along < wStart || b.along > wEnd) continue;
      if (b.fourPlus) fourPlus = true;
      dwellings++;
    }
    let classNumber: 1 | 2 | 3 | 4 = dwellings < 10 ? 1 : dwellings <= 45 ? 2 : 3;
    if (fourPlus) classNumber = 4;
    const label = classNumber === 1 ? "Class 1" : classNumber === 2 ? "Class 2" : classNumber === 3 ? "Class 3" : "Class 4";
    windows.push({ startM: wStart, endM: wEnd, dwellings, classNumber, classLabel: label });
    if (wEnd >= totalLengthM) break;
  }
  // merge consecutive windows of the same class into segments
  const mergedSegments: { startM: number; endM: number; classNumber: number; classLabel: string }[] = [];
  for (const w of windows) {
    const last = mergedSegments[mergedSegments.length - 1];
    if (last && last.classNumber === w.classNumber) last.endM = w.endM;
    else mergedSegments.push({ startM: w.startM, endM: w.endM, classNumber: w.classNumber, classLabel: w.classLabel });
  }
  const peakWindow = windows.reduce((best, w) => (w.dwellings > best.dwellings ? w : best), windows[0]);
  return {
    windows,
    mergedSegments,
    peakWindow,
    totalLengthM,
    methodNote: "49 CFR 192.5 logic on sliding test windows; building distance is equirectangular point-to-polyline scaled by cos(lat), disclosed as an approximation",
  };
}

export function sampleNetwork(): { nodes: UtilNode[]; segments: UtilSegment[] } {
  // sample input for the UI: one source feeding a ring with two valves, one
  // switch branch and six customers; users edit this JSON freely
  const nodes: UtilNode[] = [
    { id: "SRC1", lat: 24.86, lon: 67.0, kind: "source", customers: 0 },
    { id: "V1", lat: 24.861, lon: 67.001, kind: "valve", customers: 0 },
    { id: "V2", lat: 24.862, lon: 67.002, kind: "valve", customers: 0 },
    { id: "J1", lat: 24.863, lon: 67.001, kind: "junction" },
    { id: "SW1", lat: 24.861, lon: 67.002, kind: "switch", customers: 0 },
    { id: "C1", lat: 24.864, lon: 67.0, kind: "customer", customers: 120, critical: false },
    { id: "C2", lat: 24.864, lon: 67.001, kind: "customer", customers: 80, critical: true },
    { id: "C3", lat: 24.8625, lon: 67.003, kind: "customer", customers: 45 },
    { id: "C4", lat: 24.865, lon: 67.002, kind: "customer", customers: 200, critical: true },
    { id: "C5", lat: 24.8635, lon: 67.0035, kind: "customer", customers: 60 },
    { id: "C6", lat: 24.8605, lon: 67.0005, kind: "customer", customers: 30 },
  ];
  const segments: UtilSegment[] = [
    { id: "S1", from: "SRC1", to: "V1" },
    { id: "S2", from: "V1", to: "V2" },
    { id: "S3", from: "V1", to: "J1" },
    { id: "S4", from: "J1", to: "C1" },
    { id: "S5", from: "J1", to: "C2" },
    { id: "S6", from: "V2", to: "SW1" },
    { id: "S7", from: "SW1", to: "C3" },
    { id: "S8", from: "SW1", to: "C5" },
    { id: "S9", from: "V2", to: "C4" },
    { id: "S10", from: "V1", to: "C6" },
  ];
  return { nodes, segments };
}

export function samplePipeline(): { pipeline: [number, number][]; buildings: { lat: number; lon: number; stories?: number }[] } {
  // sample input: a straight 3 mile pipeline heading NE with buildings clustered
  // near the middle mile; users edit this JSON freely
  const pipeline: [number, number][] = [
    [30.0, -97.0],
    [30.0225, -96.9815],
    [30.045, -96.963],
    [30.0675, -96.9445],
  ];
  const buildings: { lat: number; lon: number; stories?: number }[] = [];
  for (let i = 0; i < 60; i++) {
    const along = i / 60;
    const lat = 30.0225 + along * 0.0225 * 2;
    const lon = -96.9815 + along * 0.0185 * 2;
    buildings.push({ lat: lat + 0.0005, lon: lon + 0.0005, stories: i % 20 === 0 ? 4 : 1 });
  }
  return { pipeline, buildings };
}
