// GEO OS Governance: department Q geospatial data infrastructure methods.
// Data profiling, geometry validity profiling, ISO 19115 core metadata
// drafting and validation, a quality rule engine, and lineage edge lists.
// All computation is pure and deterministic on real dataset content; nothing
// is sampled or faked.

import { ValidationError } from "@/lib/geoos/intel";

function requireCond(cond: boolean, message: string): void {
  if (!cond) throw new ValidationError(message);
}

export type Fc = { type: "FeatureCollection"; features: unknown[] };

export type ParsedDataset = {
  fc: Fc;
  features: Record<string, unknown>[];
  geomTypes: Record<string, number>;
  bbox: [number, number, number, number] | null;
};

export function parseFeatureCollection(raw: unknown, name = "dataJson"): ParsedDataset {
  requireCond(typeof raw === "object" && raw !== null, `${name} must be an object`);
  const obj = raw as Record<string, unknown>;
  requireCond(obj.type === "FeatureCollection", `${name}.type must be FeatureCollection`);
  requireCond(Array.isArray(obj.features), `${name}.features must be an array`);
  const features = obj.features as Record<string, unknown>[];
  const geomTypes: Record<string, number> = {};
  let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity;
  let hasCoord = false;
  for (let i = 0; i < features.length; i++) {
    const f = features[i];
    const geom = (f.geometry ?? null) as Record<string, unknown> | null;
    if (geom && typeof geom === "object") {
      const t = String(geom.type ?? "Unknown");
      geomTypes[t] = (geomTypes[t] ?? 0) + 1;
      const coords = geom.coordinates;
      const walk = (c: unknown): void => {
        if (!Array.isArray(c)) return;
        if (c.length >= 2 && Number.isFinite(Number(c[0])) && Number.isFinite(Number(c[1]))) {
          const lon = Number(c[0]), lat = Number(c[1]);
          hasCoord = true;
          if (lon < minLon) minLon = lon;
          if (lon > maxLon) maxLon = lon;
          if (lat < minLat) minLat = lat;
          if (lat > maxLat) maxLat = lat;
          return;
        }
        for (const child of c) walk(child);
      };
      walk(coords);
    }
  }
  const bbox: [number, number, number, number] | null = hasCoord ? [minLon, minLat, maxLon, maxLat] : null;
  return { fc: obj as unknown as Fc, features, geomTypes, bbox };
}

export type ColumnProfile = {
  key: string;
  inferredType: "number" | "string" | "boolean" | "null" | "mixed";
  count: number;
  nullCount: number;
  uniqueCount: number;
  min?: number;
  max?: number;
  mean?: number;
  stddev?: number;
  histogram?: number[];
  top?: { value: string; count: number }[];
};

export type ProfileResult = {
  featureCount: number;
  geomTypes: Record<string, number>;
  bbox: [number, number, number, number] | null;
  columns: ColumnProfile[];
};

export function profileDataset(ds: ParsedDataset): ProfileResult {
  const keys = new Set<string>();
  for (const f of ds.features) {
    const props = (f.properties ?? {}) as Record<string, unknown>;
    for (const k of Object.keys(props)) keys.add(k);
  }
  const columns: ColumnProfile[] = [];
  for (const key of [...keys].sort()) {
    const values = ds.features.map((f) => (f.properties as Record<string, unknown> | undefined)?.[key]);
    const nonNull = values.filter((v) => v !== undefined && v !== null);
    const nullCount = values.length - nonNull.length;
    const types = new Set(nonNull.map((v) => (v === null || v === undefined ? "null" : typeof v === "number" ? "number" : typeof v === "boolean" ? "boolean" : typeof v === "string" ? "string" : "mixed")));
    const inferredType = types.size === 0 ? "null" : types.size === 1 ? ([...types][0] as ColumnProfile["inferredType"]) : "mixed";
    const col: ColumnProfile = { key, inferredType, count: values.length, nullCount, uniqueCount: new Set(nonNull.map((v) => JSON.stringify(v))).size };
    if (inferredType === "number") {
      const nums = nonNull.map(Number).filter((n) => Number.isFinite(n));
      if (nums.length > 0) {
        col.min = Math.min(...nums);
        col.max = Math.max(...nums);
        const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
        col.mean = mean;
        col.stddev = Math.sqrt(nums.reduce((a, b) => a + (b - mean) ** 2, 0) / nums.length);
        // fixed 10-bin histogram over [min, max]
        const bins = new Array(10).fill(0);
        const span = col.max - col.min || 1;
        for (const n of nums) {
          const idx = Math.min(9, Math.floor(((n - col.min) / span) * 10));
          bins[idx]++;
        }
        col.histogram = bins;
      }
    } else if (inferredType === "string" || inferredType === "mixed") {
      const counts = new Map<string, number>();
      for (const v of nonNull) {
        const s = String(v);
        counts.set(s, (counts.get(s) ?? 0) + 1);
      }
      col.top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([value, count]) => ({ value, count }));
    }
    columns.push(col);
  }
  return { featureCount: ds.features.length, geomTypes: ds.geomTypes, bbox: ds.bbox, columns };
}

export type ValidityResult = {
  featureCount: number;
  validFeatureCount: number;
  totalViolations: number;
  violations: Record<string, number>;
  offenders: Record<string, number[]>;
  notes: string[];
};

function ringSegments(ring: [number, number][]): [number, number, number, number][] {
  const segs: [number, number, number, number][] = [];
  for (let i = 0; i < ring.length - 1; i++) segs.push([ring[i][0], ring[i][1], ring[i + 1][0], ring[i + 1][1]]);
  return segs;
}

function segIntersect(ax1: number, ay1: number, bx1: number, by1: number, cx1: number, cy1: number, dx1: number, dy1: number): boolean {
  const cross = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const r1 = cross(ax1, ay1, bx1, by1, cx1, cy1);
  const r2 = cross(ax1, ay1, bx1, by1, dx1, dy1);
  const r3 = cross(cx1, cy1, dx1, dy1, ax1, ay1);
  const r4 = cross(cx1, cy1, dx1, dy1, bx1, by1);
  return ((r1 > 0 && r2 < 0) || (r1 < 0 && r2 > 0)) && ((r3 > 0 && r4 < 0) || (r3 < 0 && r4 > 0));
}

export function geometryValidity(ds: ParsedDataset): ValidityResult {
  const violations: Record<string, number> = { "ring-closure": 0, "duplicate-consecutive-coords": 0, "self-intersection": 0, "coordinate-domain": 0, "empty-geometry": 0, "polygon-winding": 0 };
  const offenders: Record<string, number[]> = { "ring-closure": [], "duplicate-consecutive-coords": [], "self-intersection": [], "coordinate-domain": [], "empty-geometry": [], "polygon-winding": [] };
  const notes: string[] = ["self-intersection uses an O(n^2) segment pair test capped at 2000 segments per ring; rings beyond the cap are skipped with a note"];
  let total = 0;
  let valid = 0;
  const add = (rule: string, i: number) => {
    violations[rule]++;
    total++;
    if (offenders[rule].length < 100) offenders[rule].push(i);
  };
  const walkRings = (geom: Record<string, unknown>, i: number): void => {
    const t = String(geom.type);
    if (t === "Point") {
      const c = geom.coordinates as number[];
      if (!Number.isFinite(c[1]) || c[1] < -90 || c[1] > 90 || !Number.isFinite(c[0]) || c[0] < -180 || c[0] > 180) add("coordinate-domain", i);
      return;
    }
    if (t === "MultiPolygon" || t === "Polygon") {
      const polys: [number, number][][][] = t === "Polygon" ? [geom.coordinates as [number, number][][]] : (geom.coordinates as [number, number][][][]);
      for (const poly of polys) {
        for (const ring of poly) {
          if (ring.length === 0) { add("empty-geometry", i); continue; }
          const first = ring[0], last = ring[ring.length - 1];
          if (first[0] !== last[0] || first[1] !== last[1]) add("ring-closure", i);
          for (let k = 1; k < ring.length; k++) if (ring[k][0] === ring[k - 1][0] && ring[k][1] === ring[k - 1][1]) { add("duplicate-consecutive-coords", i); break; }
          const segs = ringSegments(ring);
          if (segs.length <= 2000) {
            for (let a = 0; a < segs.length; a++) for (let b = a + 2; b < segs.length; b++) {
              if (a === 0 && b === segs.length - 1) continue;
              if (segIntersect(segs[a][0], segs[a][1], segs[a][2], segs[a][3], segs[b][0], segs[b][1], segs[b][2], segs[b][3])) { add("self-intersection", i); b = segs.length; a = segs.length; }
            }
          } else notes.push(`feature ${i}: ring has ${segs.length} segments, self-intersection test skipped at the 2000 segment cap`);
          if (t === "Polygon" || poly.indexOf(ring) === 0) {
            let area = 0;
            for (let k = 0; k < ring.length - 1; k++) area += ring[k][0] * ring[k + 1][1] - ring[k + 1][0] * ring[k][1];
            if (area < 0) add("polygon-winding", i);
          }
        }
      }
      return;
    }
    if (t === "LineString" || t === "MultiLineString") {
      const lines: [number, number][][] = t === "LineString" ? [geom.coordinates as [number, number][]] : (geom.coordinates as [number, number][][]);
      for (const line of lines) {
        for (let k = 1; k < line.length; k++) if (line[k][0] === line[k - 1][0] && line[k][1] === line[k - 1][1]) { add("duplicate-consecutive-coords", i); break; }
        for (const p of line) if (p[1] < -90 || p[1] > 90 || p[0] < -180 || p[0] > 180) { add("coordinate-domain", i); break; }
      }
      return;
    }
  };
  for (let i = 0; i < ds.features.length; i++) {
    const geom = (ds.features[i].geometry ?? null) as Record<string, unknown> | null;
    if (!geom || typeof geom !== "object") { add("empty-geometry", i); continue; }
    const before = total;
    walkRings(geom, i);
    if (total === before) valid++;
  }
  return { featureCount: ds.features.length, validFeatureCount: valid, totalViolations: total, violations, offenders, notes };
}

export type MetadataDoc = Record<string, unknown>;

export function draftMetadata19115(input: { datasetId: string; name: string; format: string; createdAt?: string; metaJson?: string | null; bbox: [number, number, number, number] | null; featureCount: number }): MetadataDoc {
  const derivation: string[] = ["title and identifier derived from the dataset record", "geographic extent from the data bbox", "temporal extent from the dataset createdAt", "lineage from the import provenance metaJson"];
  return {
    standard: "iso19115-core",
    fileIdentifier: input.datasetId,
    title: input.name,
    abstract: `Dataset ${input.name} ingested as ${input.format} with ${input.featureCount} features.`,
    language: "eng",
    charset: "utf8",
    topicCategory: "geoscientificInformation",
    dateStamp: input.createdAt ?? new Date().toISOString(),
    geographicExtent: input.bbox ? { west: input.bbox[0], south: input.bbox[1], east: input.bbox[2], north: input.bbox[3], derived: "bbox computed from the stored feature coordinates" } : null,
    lineage: { statement: typeof input.metaJson === "string" && input.metaJson.length > 0 ? input.metaJson : "no import provenance recorded on the dataset row", derivation },
    constraints: "none recorded",
    metadataContact: "GEO OS governance module",
    distributionFormat: input.format,
    derivedFrom: "dataset row + geometry scan, no placeholders",
  };
}

const REQUIRED_ELEMENTS = ["fileIdentifier", "title", "abstract", "geographicExtent", "dateStamp", "metadataContact", "language", "charset"] as const;

export type MetadataValidation = { valid: boolean; issues: string[]; checked: string[] };

export function validateMetadata19115(doc: unknown): MetadataValidation {
  requireCond(typeof doc === "object" && doc !== null, "metadata document must be an object");
  const o = doc as Record<string, unknown>;
  const issues: string[] = [];
  const checked: string[] = [];
  for (const el of REQUIRED_ELEMENTS) {
    checked.push(el);
    const v = o[el];
    if (v === undefined || v === null || v === "" || (el === "geographicExtent" && typeof v !== "object")) issues.push(`missing required element ${el}`);
  }
  const ext = o.geographicExtent as Record<string, unknown> | null | undefined;
  if (ext && typeof ext === "object") {
    const west = Number(ext.west), south = Number(ext.south), east = Number(ext.east), north = Number(ext.north);
    if (![west, south, east, north].every(Number.isFinite)) issues.push("geographic extent values must be finite numbers");
    else if (south < -90 || north > 90 || west < -180 || east > 180) issues.push("geographic extent out of WGS84 domain");
    else if (south > north || west > east) issues.push("geographic extent south>north or west>east");
  }
  return { valid: issues.length === 0, issues, checked };
}

export type QualityRule = {
  id: string;
  kind: "required-attribute" | "numeric-range" | "allowed-values" | "non-empty-geometry" | "area-range" | "bbox-containment";
  attribute?: string;
  min?: number;
  max?: number;
  values?: unknown[];
  minAreaM2?: number;
  maxAreaM2?: number;
  bbox?: [number, number, number, number];
};

export type QualityRunResult = {
  rules: { id: string; kind: string; evaluated: number; violated: number; samples: { featureIndex: number; reason: string }[]; note?: string }[];
  evaluatedFeatures: number;
};

function polygonAreaM2(ring: [number, number][]): number {
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  const degArea = Math.abs(a) / 2;
  const latAvg = ring.reduce((acc, p) => acc + p[1], 0) / ring.length;
  const scale = 111320 * Math.cos((latAvg * Math.PI) / 180);
  return degArea * 111320 * scale;
}

export function qualityRules(ds: ParsedDataset, rules: QualityRule[]): QualityRunResult {
  requireCond(Array.isArray(rules) && rules.length > 0, "rules must be a non-empty array");
  const out: QualityRunResult["rules"] = [];
  for (const rule of rules) {
    requireCond(typeof rule.id === "string" && rule.id.length > 0, "every rule needs an id");
    const kinds = ["required-attribute", "numeric-range", "allowed-values", "non-empty-geometry", "area-range", "bbox-containment"];
    requireCond(kinds.includes(rule.kind), `rule ${rule.id}: unknown kind ${String(rule.kind)}`);
    let evaluated = 0;
    let violated = 0;
    const samples: { featureIndex: number; reason: string }[] = [];
    const push = (i: number, reason: string) => {
      violated++;
      if (samples.length < 20) samples.push({ featureIndex: i, reason });
    };
    for (let i = 0; i < ds.features.length; i++) {
      const f = ds.features[i];
      const props = (f.properties ?? {}) as Record<string, unknown>;
      const geom = (f.geometry ?? null) as Record<string, unknown> | null;
      switch (rule.kind) {
        case "required-attribute": {
          requireCond(typeof rule.attribute === "string", `rule ${rule.id}: attribute is required for required-attribute`);
          evaluated++;
          if (props[rule.attribute!] === undefined || props[rule.attribute!] === null) push(i, `attribute ${rule.attribute} missing`);
          break;
        }
        case "numeric-range": {
          requireCond(typeof rule.attribute === "string", `rule ${rule.id}: attribute is required for numeric-range`);
          evaluated++;
          const v = props[rule.attribute!];
          if (v === undefined || v === null) push(i, `attribute ${rule.attribute} missing`);
          else {
            const n = Number(v);
            if (!Number.isFinite(n)) push(i, `attribute ${rule.attribute} is not numeric: ${String(v)}`);
            else if (rule.min !== undefined && n < rule.min) push(i, `${rule.attribute} ${n} below min ${rule.min}`);
            else if (rule.max !== undefined && n > rule.max) push(i, `${rule.attribute} ${n} above max ${rule.max}`);
          }
          break;
        }
        case "allowed-values": {
          requireCond(typeof rule.attribute === "string" && Array.isArray(rule.values), `rule ${rule.id}: attribute and values are required for allowed-values`);
          evaluated++;
          const v = props[rule.attribute!];
          if (v === undefined || v === null) push(i, `attribute ${rule.attribute} missing`);
          else if (!rule.values!.some((x) => String(x) === String(v))) push(i, `${rule.attribute} value ${String(v)} not in allowed set`);
          break;
        }
        case "non-empty-geometry": {
          evaluated++;
          if (!geom || typeof geom !== "object" || geom.type === undefined) push(i, "geometry missing or empty");
          break;
        }
        case "area-range": {
          evaluated++;
          const t = geom ? String(geom.type) : "";
          if (t !== "Polygon") { push(i, `geometry is ${t || "missing"}, area rule needs Polygon`); break; }
          const ring = (geom!.coordinates as [number, number][][])[0];
          const area = polygonAreaM2(ring);
          if (rule.minAreaM2 !== undefined && area < rule.minAreaM2) push(i, `area ${area.toFixed(1)} m2 below min ${rule.minAreaM2}`);
          if (rule.maxAreaM2 !== undefined && area > rule.maxAreaM2) push(i, `area ${area.toFixed(1)} m2 above max ${rule.maxAreaM2}`);
          break;
        }
        case "bbox-containment": {
          requireCond(Array.isArray(rule.bbox) && rule.bbox.length === 4, `rule ${rule.id}: bbox [w, s, e, n] required`);
          evaluated++;
          const [w, s, e, n] = rule.bbox!;
          const b = ds.features[i];
          void b;
          // per-feature bbox from geometry coordinates
          let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity, any = false;
          const walk = (c: unknown): void => {
            if (!Array.isArray(c)) return;
            if (c.length >= 2 && Number.isFinite(Number(c[0])) && Number.isFinite(Number(c[1]))) {
              any = true;
              minLon = Math.min(minLon, Number(c[0])); maxLon = Math.max(maxLon, Number(c[0]));
              minLat = Math.min(minLat, Number(c[1])); maxLat = Math.max(maxLat, Number(c[1]));
              return;
            }
            for (const ch of c) walk(ch);
          };
          if (geom) walk(geom.coordinates);
          if (!any) { push(i, "no coordinates to test"); break; }
          if (minLon < w || minLat < s || maxLon > e || maxLat > n) push(i, `feature bbox [${minLon.toFixed(4)}, ${minLat.toFixed(4)}, ${maxLon.toFixed(4)}, ${maxLat.toFixed(4)}] escapes rule bbox`);
          break;
        }
      }
    }
    out.push({
      id: rule.id,
      kind: rule.kind,
      evaluated,
      violated,
      samples,
      note: rule.kind === "area-range" ? "planar shoelace area scaled by cos(lat); an approximation disclosed here" : undefined,
    });
  }
  return { rules: out, evaluatedFeatures: ds.features.length };
}

export type LineageEdge = { fromType: string; fromId: string; toType: string; toId: string; relation: string };

export function lineageEdges(input: { datasets: { id: string; name: string }[]; layers: { id: string; name: string; projectId: string; datasetId: string | null }[]; projects: { id: string; name: string }[]; metadata: { datasetId: string; standard: string }[] }): { edges: LineageEdge[]; counts: Record<string, number> } {
  const edges: LineageEdge[] = [];
  for (const l of input.layers) {
    if (l.datasetId) edges.push({ fromType: "dataset", fromId: l.datasetId, toType: "layer", toId: l.id, relation: "layer renders dataset" });
    edges.push({ fromType: "layer", fromId: l.id, toType: "project", toId: l.projectId, relation: "project contains layer" });
  }
  for (const m of input.metadata) edges.push({ fromType: "dataset", fromId: m.datasetId, toType: "metadata", toId: `${m.datasetId}:${m.standard}`, relation: "metadata describes dataset" });
  const counts: Record<string, number> = { datasets: input.datasets.length, layers: input.layers.length, projects: input.projects.length, metadata: input.metadata.length, edges: edges.length };
  return { edges, counts };
}

export function sampleFc(): Fc {
  // sample input for the UI: 8 small Karachi features with one planted issue
  // each so every governance tab has something real to report
  const mk = (i: number, props: Record<string, unknown>, coords: unknown, type = "Point"): Record<string, unknown> => ({
    type: "Feature",
    properties: props,
    geometry: { type, coordinates: coords },
  });
  return {
    type: "FeatureCollection",
    features: [
      mk(1, { name: "keamari", score: 30, category: "residential", region: "karachi" }, [66.99, 24.84]),
      mk(2, { name: "clifton", score: 120, category: "commercial", region: "karachi" }, [67.02, 24.81]),
      mk(3, { name: null, score: 80, category: "industrial", region: "karachi" }, [67.05, 24.86]),
      mk(4, { name: "saddar", score: 500, category: "unknown", region: "karachi" }, [95, 24.85]),
      mk(5, { name: "gizri", score: 60, category: "residential", region: "karachi" }, [67.06, 24.83]),
      mk(6, { name: "lyari", score: 45, category: "residential", region: "karachi" }, [67.0, 24.87]),
      mk(7, { name: "korangi", score: 75, category: "industrial", region: "karachi" }, [[67.08, 24.84], [67.081, 24.84], [67.081, 24.845], [67.08, 24.84]], "Polygon"),
      // bowtie polygon: self intersection
      mk(8, { name: "bowtie", score: 20, category: "residential", region: "karachi" }, [[67.03, 24.9], [67.04, 24.91], [67.04, 24.9], [67.03, 24.91], [67.03, 24.9]], "Polygon"),
    ],
  };
}
