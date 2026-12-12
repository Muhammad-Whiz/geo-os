// GEO OS attribute table API: paginated feature rows with a server-side text
// filter, plus validated per-feature writes (PATCH properties, DELETE, POST
// append). Every write rewrites dataJson and recomputes the GeoOsDataset
// counters (feature/point/line/polygon) and sizeBytes from the edited content,
// so stored counters always describe the stored GeoJSON.
// Schema note (checked): GeoOsDataset has no updatedAt column, only createdAt,
// so there is no row timestamp to bump here; consistency is carried by the
// counters + sizeBytes pair that every write keeps in sync.
import { db } from "@/lib/db";
import { jsonError } from "@/lib/geoos/http";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

type Position = number[];
type Geometry = { type: string; coordinates: unknown };
type Feature = {
  type: "Feature";
  geometry: Geometry | null;
  properties: Record<string, unknown> | null;
  id?: string | number;
};
type FeatureCollection = { type: "FeatureCollection"; features: Feature[] };

type Counters = {
  featureCount: number;
  pointCount: number;
  lineCount: number;
  polygonCount: number;
  sizeBytes: number;
};

const MAX_PAGE_SIZE = 500;

// ---------- shared helpers ----------

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function snippet(v: unknown): string {
  try {
    const s = JSON.stringify(v);
    if (typeof s === "string" && s.length > 70) return `${s.slice(0, 67)}...`;
    return String(s);
  } catch {
    return String(v);
  }
}

function parseStoredFc(dataJson: string): FeatureCollection {
  let doc: unknown;
  try {
    doc = JSON.parse(dataJson);
  } catch (e) {
    throw new Error(`stored dataJson failed to parse: ${(e as Error).message}`);
  }
  const fc = doc as FeatureCollection;
  if (!isPlainObject(doc) || fc.type !== "FeatureCollection" || !Array.isArray(fc.features)) {
    throw new Error("stored dataJson is not a GeoJSON FeatureCollection with a features array");
  }
  return fc;
}

// Same kind buckets as src/lib/geoos/ingest.ts bumpType: Point/MultiPoint,
// LineString/MultiLineString, Polygon/MultiPolygon; other kinds are not counted.
function bumpKind(type: string, counts: { point: number; line: number; polygon: number }) {
  if (type === "Point" || type === "MultiPoint") counts.point++;
  else if (type === "LineString" || type === "MultiLineString") counts.line++;
  else if (type === "Polygon" || type === "MultiPolygon") counts.polygon++;
}

function walkBbox(coords: unknown, bbox: [number, number, number, number] | null): [number, number, number, number] | null {
  let b = bbox;
  const walk = (c: unknown) => {
    if (Array.isArray(c) && typeof c[0] === "number" && typeof c[1] === "number") {
      const [lon, lat] = c as [number, number];
      if (!b) b = [lon, lat, lon, lat];
      else {
        b[0] = Math.min(b[0], lon);
        b[1] = Math.min(b[1], lat);
        b[2] = Math.max(b[2], lon);
        b[3] = Math.max(b[3], lat);
      }
    } else if (Array.isArray(c)) {
      c.forEach(walk);
    }
  };
  walk(coords);
  return b;
}

function recompute(features: Feature[]): Counters & {
  bbox: [number, number, number, number] | null;
} {
  const counts = { point: 0, line: 0, polygon: 0 };
  let bbox: [number, number, number, number] | null = null;
  for (const f of features) {
    if (f.geometry && typeof f.geometry.type === "string") bumpKind(f.geometry.type, counts);
    if (f.geometry) bbox = walkBbox(f.geometry.coordinates, bbox);
  }
  const sizeBytes = Buffer.byteLength(JSON.stringify({ type: "FeatureCollection", features }), "utf8");
  return {
    featureCount: features.length,
    pointCount: counts.point,
    lineCount: counts.line,
    polygonCount: counts.polygon,
    sizeBytes,
    bbox,
  };
}

// ---------- property validation (PATCH and POST share this contract) ----------

type ScalarProps = Record<string, string | number | boolean | null>;

function validateProperties(props: unknown): { ok: true; value: ScalarProps } | { ok: false; message: string } {
  if (!isPlainObject(props)) {
    const got = Array.isArray(props) ? "array" : props === null ? "null" : typeof props;
    return { ok: false, message: `properties must be a plain JSON object with scalar values (got ${got})` };
  }
  const out: ScalarProps = {};
  for (const [key, v] of Object.entries(props)) {
    if (v === null || typeof v === "string" || typeof v === "boolean" || typeof v === "number") {
      if (typeof v === "number" && !Number.isFinite(v)) {
        return { ok: false, message: `properties."${key}" must be a finite number (got ${v})` };
      }
      out[key] = v;
      continue;
    }
    if (Array.isArray(v)) {
      return { ok: false, message: `properties."${key}" is an array; nested values are not allowed, flatten it or send JSON.stringify(value) and store it as a string` };
    }
    return { ok: false, message: `properties."${key}" is a nested object; nested values are not allowed, flatten it or send JSON.stringify(value) and store it as a string` };
  }
  return { ok: true, value: out };
}

// ---------- GeoJSON geometry validator (real, depth-aware, verbatim) ----------

type VOk<T> = { ok: true; value: T };
type VErr = { ok: false; message: string };

function validatePosition(v: unknown, where: string): VOk<Position> | VErr {
  if (!Array.isArray(v)) {
    return { ok: false, message: `${where}: position must be an array of 2 or 3 numbers [lon, lat, alt?]; got ${snippet(v)}` };
  }
  if (Array.isArray(v[0])) {
    return { ok: false, message: `${where}: coordinates are nested one level too deep; a position is [lon, lat], not [[lon, lat]] (got ${snippet(v)})` };
  }
  if (v.length < 2 || v.length > 3) {
    return { ok: false, message: `${where}: position needs 2 or 3 numbers [lon, lat, alt?]; got ${v.length} ${v.length === 1 ? "value" : "values"}` };
  }
  if (!v.every((n) => typeof n === "number" && Number.isFinite(n))) {
    return { ok: false, message: `${where}: position values must be finite numbers; got ${snippet(v)}` };
  }
  const [lon, lat] = v as [number, number];
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return { ok: false, message: `${where}: coordinate out of WGS84 range: lon ${lon}, lat ${lat}` };
  }
  return { ok: true, value: v as Position };
}

function validatePositions(v: unknown, where: string, min: number): VOk<Position[]> | VErr {
  if (!Array.isArray(v)) {
    return { ok: false, message: `${where} must be an array of positions; got ${snippet(v)}` };
  }
  if (Array.isArray(v[0]) && Array.isArray(v[0][0])) {
    return { ok: false, message: `${where}: coordinates are nested one level too deep; each position is [lon, lat], not [[lon, lat]] (got ${snippet(v[0])} at position 0)` };
  }
  if (v.length < min) {
    return { ok: false, message: `${where} needs at least ${min} position${min === 1 ? "" : "s"}; got ${v.length}` };
  }
  const out: Position[] = [];
  for (let i = 0; i < v.length; i++) {
    const r = validatePosition(v[i], `${where} position ${i}`);
    if (!r.ok) return r;
    out.push(r.value);
  }
  return { ok: true, value: out };
}

function validateRing(v: unknown, where: string): VOk<Position[]> | VErr {
  const r = validatePositions(v, where, 4);
  if (!r.ok) return r;
  const first = r.value[0];
  const last = r.value[r.value.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    return { ok: false, message: `${where} is not closed: first position ${snippet(first)} does not equal last position ${snippet(last)}; a linear ring must repeat the first point at the end` };
  }
  return r;
}

function validatePolygonRings(v: unknown, where: string): VOk<Position[][]> | VErr {
  if (!Array.isArray(v)) {
    return { ok: false, message: `${where} must be an array of linear rings; got ${snippet(v)}` };
  }
  if (Array.isArray(v[0]) && typeof v[0][0] === "number") {
    return { ok: false, message: `${where}: coordinates are nested one level too shallow; Polygon coordinates are [[ [lon, lat], ... ]] (an array of rings), got a flat ring; wrap the ring in an array` };
  }
  if (v.length < 1) {
    return { ok: false, message: `${where} needs at least one linear ring; got ${v.length}` };
  }
  const rings: Position[][] = [];
  for (let i = 0; i < v.length; i++) {
    const r = validateRing(v[i], `${where} ring ${i}`);
    if (!r.ok) return r;
    rings.push(r.value);
  }
  return { ok: true, value: rings };
}

const GEOMETRY_TYPES = "Point, LineString, Polygon, MultiPoint, MultiLineString, MultiPolygon";

function validateGeometry(type: string, coordinates: unknown): VOk<Geometry> | VErr {
  if (type === "Point") {
    if (Array.isArray(coordinates) && Array.isArray(coordinates[0])) {
      return { ok: false, message: `Point coordinates must be a single position [lon, lat]; got an array of ${coordinates.length} positions (nested one level too deep; use MultiPoint for a position list)` };
    }
    const r = validatePosition(coordinates, "Point coordinates");
    return r.ok ? { ok: true, value: { type, coordinates: r.value } } : r;
  }
  if (type === "MultiPoint") {
    const r = validatePositions(coordinates, "MultiPoint coordinates", 1);
    return r.ok ? { ok: true, value: { type, coordinates: r.value } } : r;
  }
  if (type === "LineString") {
    const r = validatePositions(coordinates, "LineString coordinates", 2);
    return r.ok ? { ok: true, value: { type, coordinates: r.value } } : r;
  }
  if (type === "MultiLineString") {
    if (!Array.isArray(coordinates)) {
      return { ok: false, message: `MultiLineString coordinates must be an array of lines; got ${snippet(coordinates)}` };
    }
    const lines: Position[][] = [];
    for (let i = 0; i < coordinates.length; i++) {
      const r = validatePositions(coordinates[i], `MultiLineString line ${i}`, 2);
      if (!r.ok) return r;
      lines.push(r.value);
    }
    return { ok: true, value: { type, coordinates: lines } };
  }
  if (type === "Polygon") {
    const r = validatePolygonRings(coordinates, "Polygon coordinates");
    return r.ok ? { ok: true, value: { type, coordinates: r.value } } : r;
  }
  if (type === "MultiPolygon") {
    if (!Array.isArray(coordinates)) {
      return { ok: false, message: `MultiPolygon coordinates must be an array of polygons; got ${snippet(coordinates)}` };
    }
    const polys: Position[][][] = [];
    for (let i = 0; i < coordinates.length; i++) {
      const r = validatePolygonRings(coordinates[i], `MultiPolygon polygon ${i}`);
      if (!r.ok) return r;
      polys.push(r.value);
    }
    return { ok: true, value: { type, coordinates: polys } };
  }
  if (type === "GeometryCollection") {
    return { ok: false, message: `geometry.type "GeometryCollection" is not supported here; use one of ${GEOMETRY_TYPES}` };
  }
  return { ok: false, message: `unknown geometry type ${snippet(type)}; expected one of ${GEOMETRY_TYPES}` };
}

function validateFeature(input: unknown): VOk<Feature> | VErr {
  if (!isPlainObject(input)) {
    const got = Array.isArray(input) ? "array" : input === null ? "null" : typeof input;
    return { ok: false, message: `feature must be a JSON object (got ${got})` };
  }
  const f = input as { type?: unknown; geometry?: unknown; properties?: unknown; id?: unknown };
  if (f.type !== "Feature") {
    return { ok: false, message: `feature.type must be "Feature" (got ${snippet(f.type)})` };
  }
  if (!isPlainObject(f.geometry) || typeof (f.geometry as { type?: unknown }).type !== "string") {
    return { ok: false, message: "feature.geometry is required as an object with a type field; null geometry features are not supported" };
  }
  const g = f.geometry as { type: string; coordinates?: unknown };
  const geo = validateGeometry(g.type, g.coordinates);
  if (!geo.ok) return geo;
  if (f.properties !== undefined && f.properties !== null) {
    const props = validateProperties(f.properties);
    if (!props.ok) return props;
    const feature: Feature = { type: "Feature", geometry: geo.value, properties: props.value };
    if (typeof f.id === "string" || typeof f.id === "number") feature.id = f.id;
    return { ok: true, value: feature };
  }
  const feature: Feature = { type: "Feature", geometry: geo.value, properties: {} };
  if (typeof f.id === "string" || typeof f.id === "number") feature.id = f.id;
  return { ok: true, value: feature };
}

// ---------- optimistic write engine ----------

type Mutation = (features: Feature[]) => { features?: Feature[]; error?: string };
type WriteResult =
  | { ok: true; recomputed: Counters }
  | { ok: false; status: number; error: string };

async function applyFeatureEdit(id: string, mutate: Mutation, ifMatchSizeBytes: number | undefined): Promise<WriteResult> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const ds = await db.geoOsDataset.findUnique({
      where: { id },
      select: { dataJson: true, sizeBytes: true },
    });
    if (!ds) return { ok: false, status: 404, error: `dataset ${id} not found` };
    if (ifMatchSizeBytes !== undefined && ds.sizeBytes !== ifMatchSizeBytes) {
      return {
        ok: false,
        status: 409,
        error: `size mismatch: dataset sizeBytes is ${ds.sizeBytes} but the client expected ${ifMatchSizeBytes}; reload the dataset and retry`,
      };
    }
    let fc: FeatureCollection;
    try {
      fc = parseStoredFc(ds.dataJson);
    } catch (e) {
      return { ok: false, status: 500, error: e instanceof Error ? e.message : String(e) };
    }
    const r = mutate(fc.features);
    if (r.error) return { ok: false, status: 400, error: r.error };
    const features = r.features as Feature[];
    const rec = recompute(features);
    // updateMany keyed on the observed sizeBytes doubles as an atomic guard:
    // a concurrent writer bumps sizeBytes, the where clause misses, count is 0.
    const upd = await db.geoOsDataset.updateMany({
      where: { id, sizeBytes: ifMatchSizeBytes !== undefined ? ifMatchSizeBytes : ds.sizeBytes },
      data: {
        dataJson: JSON.stringify({ type: "FeatureCollection", features }),
        featureCount: rec.featureCount,
        pointCount: rec.pointCount,
        lineCount: rec.lineCount,
        polygonCount: rec.polygonCount,
        sizeBytes: rec.sizeBytes,
        bboxMinLon: rec.bbox?.[0] ?? null,
        bboxMinLat: rec.bbox?.[1] ?? null,
        bboxMaxLon: rec.bbox?.[2] ?? null,
        bboxMaxLat: rec.bbox?.[3] ?? null,
      },
    });
    if (upd.count === 1) {
      return {
        ok: true,
        recomputed: {
          featureCount: rec.featureCount,
          pointCount: rec.pointCount,
          lineCount: rec.lineCount,
          polygonCount: rec.polygonCount,
          sizeBytes: rec.sizeBytes,
        },
      };
    }
    if (ifMatchSizeBytes !== undefined) {
      return {
        ok: false,
        status: 409,
        error: `size mismatch: dataset sizeBytes changed while writing (client expected ${ifMatchSizeBytes}); reload the dataset and retry`,
      };
    }
    // no client guard: another writer landed between read and write; retry
  }
  return { ok: false, status: 409, error: "concurrent modification: the dataset changed during the write; retry the operation" };
}

function rangeMessage(index: number, count: number): string {
  if (count === 0) return `the dataset has 0 features; there is no feature at index ${index}`;
  return `index ${index} is out of range: the dataset has ${count} features (valid range 0..${count - 1})`;
}

async function readJsonBody(req: Request): Promise<{ ok: true; body: unknown } | { ok: false; message: string }> {
  try {
    return { ok: true, body: await req.json() };
  } catch (e) {
    return { ok: false, message: `request body must be valid JSON: ${(e as Error).message}` };
  }
}

// ---------- GET: paginated, filtered feature rows ----------

export async function GET(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const url = new URL(req.url);
  const pageRaw = url.searchParams.get("page") ?? "1";
  const sizeRaw = url.searchParams.get("pageSize") ?? "50";
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
  const page = Number(pageRaw);
  if (!Number.isInteger(page) || page < 1) {
    return jsonError(400, `page must be an integer >= 1 (got "${pageRaw}")`);
  }
  const pageSize = Number(sizeRaw);
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE) {
    return jsonError(400, `pageSize must be an integer between 1 and ${MAX_PAGE_SIZE} (got "${sizeRaw}")`);
  }
  try {
    const ds = await db.geoOsDataset.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        format: true,
        featureCount: true,
        pointCount: true,
        lineCount: true,
        polygonCount: true,
        sizeBytes: true,
        createdAt: true,
        dataJson: true,
      },
    });
    if (!ds) return jsonError(404, `dataset ${id} not found`);
    const fc = parseStoredFc(ds.dataJson);
    const rows = fc.features.map((f, index) => ({
      index,
      ...(f.id !== undefined ? { id: f.id as string | number } : {}),
      geometryType: f.geometry && typeof f.geometry.type === "string" ? f.geometry.type : null,
      properties: (isPlainObject(f.properties) ? f.properties : {}) as Record<string, unknown>,
    }));
    const filtered = q
      ? rows.filter((r) =>
          Object.values(r.properties).some((v) => v !== null && v !== undefined && String(v).toLowerCase().includes(q))
        )
      : rows;
    const start = (page - 1) * pageSize;
    const features = filtered.slice(start, start + pageSize);
    const rec = recompute(fc.features);
    return Response.json({
      dataset: {
        id: ds.id,
        name: ds.name,
        format: ds.format,
        featureCount: ds.featureCount,
        pointCount: ds.pointCount,
        lineCount: ds.lineCount,
        polygonCount: ds.polygonCount,
        sizeBytes: ds.sizeBytes,
        createdAt: ds.createdAt,
      },
      recomputed: {
        featureCount: rec.featureCount,
        pointCount: rec.pointCount,
        lineCount: rec.lineCount,
        polygonCount: rec.polygonCount,
        sizeBytes: rec.sizeBytes,
      },
      features,
      total: filtered.length,
      page,
      pageSize,
      q,
    });
  } catch (e) {
    return jsonError(500, e instanceof Error ? e.message : String(e));
  }
}

// ---------- PATCH: replace the properties object of one feature ----------

export async function PATCH(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const body = await readJsonBody(req);
  if (!body.ok) return jsonError(400, body.message);
  if (!isPlainObject(body.body)) return jsonError(400, "request body must be a JSON object");
  const { index, properties, ifMatchSizeBytes } = body.body as {
    index?: unknown;
    properties?: unknown;
    ifMatchSizeBytes?: unknown;
  };
  if (typeof index !== "number" || !Number.isInteger(index)) {
    return jsonError(400, `index must be an integer (got ${snippet(index)})`);
  }
  if (ifMatchSizeBytes !== undefined && (typeof ifMatchSizeBytes !== "number" || !Number.isInteger(ifMatchSizeBytes))) {
    return jsonError(400, `ifMatchSizeBytes must be an integer byte count (got ${snippet(ifMatchSizeBytes)})`);
  }
  const props = validateProperties(properties);
  if (!props.ok) return jsonError(400, props.message);
  try {
    const result = await applyFeatureEdit(
      id,
      (features) => {
        if (index < 0 || index >= features.length) return { error: rangeMessage(index, features.length) };
        features[index] = { ...features[index], properties: props.value };
        return { features };
      },
      ifMatchSizeBytes
    );
    if (!result.ok) return jsonError(result.status, result.error);
    return Response.json({ ok: true, index, properties: props.value, recomputed: result.recomputed });
  } catch (e) {
    return jsonError(500, e instanceof Error ? e.message : String(e));
  }
}

// ---------- DELETE: remove one feature ----------

export async function DELETE(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const body = await readJsonBody(req);
  if (!body.ok) return jsonError(400, body.message);
  if (!isPlainObject(body.body)) return jsonError(400, "request body must be a JSON object");
  const { index, ifMatchSizeBytes } = body.body as { index?: unknown; ifMatchSizeBytes?: unknown };
  if (typeof index !== "number" || !Number.isInteger(index)) {
    return jsonError(400, `index must be an integer (got ${snippet(index)})`);
  }
  if (ifMatchSizeBytes !== undefined && (typeof ifMatchSizeBytes !== "number" || !Number.isInteger(ifMatchSizeBytes))) {
    return jsonError(400, `ifMatchSizeBytes must be an integer byte count (got ${snippet(ifMatchSizeBytes)})`);
  }
  try {
    const result = await applyFeatureEdit(
      id,
      (features) => {
        if (index < 0 || index >= features.length) return { error: rangeMessage(index, features.length) };
        features.splice(index, 1);
        return { features };
      },
      ifMatchSizeBytes
    );
    if (!result.ok) return jsonError(result.status, result.error);
    return Response.json({ ok: true, index, removed: true, recomputed: result.recomputed });
  } catch (e) {
    return jsonError(500, e instanceof Error ? e.message : String(e));
  }
}

// ---------- POST: append a validated GeoJSON Feature ----------

export async function POST(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const body = await readJsonBody(req);
  if (!body.ok) return jsonError(400, body.message);
  if (!isPlainObject(body.body)) return jsonError(400, "request body must be a JSON object");
  const feat = validateFeature((body.body as { feature?: unknown }).feature);
  if (!feat.ok) return jsonError(400, feat.message);
  try {
    const result = await applyFeatureEdit(
      id,
      (features) => {
        features.push(feat.value);
        return { features };
      },
      undefined
    );
    if (!result.ok) return jsonError(result.status, result.error);
    return Response.json({ ok: true, index: result.recomputed.featureCount - 1, recomputed: result.recomputed }, { status: 201 });
  } catch (e) {
    return jsonError(500, e instanceof Error ? e.message : String(e));
  }
}
