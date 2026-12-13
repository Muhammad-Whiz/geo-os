// GEO OS RS: department E remote sensing methods. A spectral index library
// computed per pixel from user band grids (NDVI, NDWI, NDBI, SAVI, EVI, NBR),
// polygon zonal statistics over index grids, and index change between two
// dates with a histogram. All bands are user-supplied arrays; nothing is
// downloaded or faked here. Alignment across bands is enforced: every band
// must share identical dimensions or the call fails verbatim.

import { ValidationError } from "@/lib/geoos/intel";

function requireCond(cond: boolean, message: string): void {
  if (!cond) throw new ValidationError(message);
}

export type BandGrid = {
  name: string;
  rows: number;
  cols: number;
  cellDeg: number;
  minLon: number;
  minLat: number;
  values: number[][]; // NaN = nodata, preserved honestly
};

export function parseBandGrid(raw: unknown, name: string): BandGrid {
  if (typeof raw !== "object" || raw === null) throw new ValidationError(`${name} must be an object`);
  const o = raw as Record<string, unknown>;
  if (typeof o.name !== "string" || o.name.length === 0) throw new ValidationError(`${name}.name must be a non-empty string`);
  const rows = Number(o.rows);
  const cols = Number(o.cols);
  const cellDeg = Number(o.cellDeg);
  const minLon = Number(o.minLon);
  const minLat = Number(o.minLat);
  if (!Number.isInteger(rows) || rows < 2 || rows > 4096) throw new ValidationError(`${name}.rows must be an integer in [2, 4096]`);
  if (!Number.isInteger(cols) || cols < 2 || cols > 4096) throw new ValidationError(`${name}.cols must be an integer in [2, 4096]`);
  if (!Number.isFinite(cellDeg) || cellDeg <= 0 || cellDeg > 1) throw new ValidationError(`${name}.cellDeg must be in (0, 1]`);
  if (!Number.isFinite(minLon) || Math.abs(minLon) > 180) throw new ValidationError(`${name}.minLon out of domain`);
  if (!Number.isFinite(minLat) || Math.abs(minLat) > 90) throw new ValidationError(`${name}.minLat out of domain`);
  if (!Array.isArray(o.values) || o.values.length !== rows) throw new ValidationError(`${name}.values must have ${rows} rows`);
  const values: number[][] = [];
  for (let r = 0; r < rows; r++) {
    const row = (o.values as unknown[])[r];
    if (!Array.isArray(row) || row.length !== cols) throw new ValidationError(`${name}.values[${r}] must have ${cols} values`);
    values.push(row.map((v) => (v === null || v === undefined || Number.isNaN(Number(v)) ? NaN : Number(v))));
  }
  return { name: o.name, rows, cols, cellDeg, minLon, minLat, values };
}

export function requireAligned(bands: BandGrid[]): void {
  const first = bands[0];
  for (const b of bands) {
    if (b.rows !== first.rows || b.cols !== first.cols) throw new ValidationError(`band ${b.name} is ${b.rows}x${b.cols} but ${first.name} is ${first.rows}x${first.cols}; all bands must be aligned (stated, not resampled)`);
    if (Math.abs(b.cellDeg - first.cellDeg) > 1e-12) throw new ValidationError(`band ${b.name} has cellDeg ${b.cellDeg} but ${first.name} has ${first.cellDeg}`);
    if (Math.abs(b.minLon - first.minLon) > 1e-12 || Math.abs(b.minLat - first.minLat) > 1e-12) throw new ValidationError(`band ${b.name} has a different origin than ${first.name}`);
  }
}

export type IndexName = "NDVI" | "NDWI" | "NDBI" | "SAVI" | "EVI" | "NBR";

export const INDEX_FORMULAS: Record<IndexName, { needs: string[]; formula: string }> = {
  NDVI: { needs: ["nir", "red"], formula: "(nir - red) / (nir + red)" },
  NDWI: { needs: ["green", "nir"], formula: "(green - nir) / (green + nir)" },
  NDBI: { needs: ["swir1", "nir"], formula: "(swir1 - nir) / (swir1 + nir)" },
  SAVI: { needs: ["nir", "red"], formula: "((nir - red) / (nir + red + L)) * 1.5 with L = 0.5" },
  EVI: { needs: ["nir", "red", "blue"], formula: "2.5 * (nir - red) / (nir + 6*red - 7.5*blue + 1)" },
  NBR: { needs: ["swir2", "nir"], formula: "(nir - swir2) / (nir + swir2)" },
};

export type IndexResult = {
  index: IndexName;
  formula: string;
  rows: number;
  cols: number;
  stats: { min: number; max: number; mean: number; validCount: number; nodataCount: number };
  histogram: number[]; // 10 bins over [-1, 1]
  values: number[][]; // NaN where any input band is nodata
};

function div(numer: number, denom: number): number {
  return denom === 0 ? NaN : numer / denom;
}

export function computeIndex(index: IndexName, bands: Record<string, BandGrid>): IndexResult {
  const spec = INDEX_FORMULAS[index];
  for (const need of spec.needs) {
    if (!bands[need]) throw new ValidationError(`index ${index} requires band ${need}; provided bands: ${Object.keys(bands).join(", ")}`);
  }
  requireAligned(spec.needs.map((n) => bands[n]));
  const base = bands[spec.needs[0]];
  const out: number[][] = Array.from({ length: base.rows }, () => new Array(base.cols).fill(NaN));
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let valid = 0;
  let nodata = 0;
  const hist = new Array(10).fill(0);
  const at = (name: string, r: number, c: number): number => bands[name].values[r][c];
  for (let r = 0; r < base.rows; r++) {
    for (let c = 0; c < base.cols; c++) {
      let v = NaN;
      switch (index) {
        case "NDVI": v = div(at("nir", r, c) - at("red", r, c), at("nir", r, c) + at("red", r, c)); break;
        case "NDWI": v = div(at("green", r, c) - at("nir", r, c), at("green", r, c) + at("nir", r, c)); break;
        case "NDBI": v = div(at("swir1", r, c) - at("nir", r, c), at("swir1", r, c) + at("nir", r, c)); break;
        case "SAVI": v = div((at("nir", r, c) - at("red", r, c)) * 1.5, at("nir", r, c) + at("red", r, c) + 0.5); break;
        case "EVI": {
          const denom = at("nir", r, c) + 6 * at("red", r, c) - 7.5 * at("blue", r, c) + 1;
          v = denom === 0 ? NaN : (2.5 * (at("nir", r, c) - at("red", r, c))) / denom;
          break;
        }
        case "NBR": v = div(at("nir", r, c) - at("swir2", r, c), at("nir", r, c) + at("swir2", r, c)); break;
      }
      out[r][c] = v;
      if (Number.isNaN(v)) {
        nodata++;
        continue;
      }
      valid++;
      sum += v;
      if (v < min) min = v;
      if (v > max) max = v;
      const bin = Math.max(0, Math.min(9, Math.floor(((v + 1) / 2) * 10)));
      hist[bin]++;
    }
  }
  return {
    index,
    formula: spec.formula,
    rows: base.rows,
    cols: base.cols,
    stats: { min, max, mean: valid > 0 ? sum / valid : NaN, validCount: valid, nodataCount: nodata },
    histogram: hist,
    values: out,
  };
}

export type ZonalStats = {
  polygons: number;
  results: { polygonIndex: number; featureCountLabel: string; validCount: number; nodataCount: number; min: number; max: number; mean: number; std: number; areaM2: number }[];
  note: string;
};

function pointInRing(lon: number, lat: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    const hit = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (hit) inside = !inside;
  }
  return inside;
}

function ringAreaM2(ring: [number, number][]): number {
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  const latAvg = ring.reduce((acc, p) => acc + p[1], 0) / ring.length;
  return (Math.abs(a) / 2) * 111320 * (111320 * Math.cos((latAvg * Math.PI) / 180));
}

// Zonal statistics with the grid origin attached (the real implementation).
export function zonalFromBandGrid(
  grid: { rows: number; cols: number; cellDeg: number; minLon: number; minLat: number },
  indexValues: number[][],
  features: { geometry: { type: string; coordinates: unknown } }[],
  maxFeatures = 200,
): ZonalStats {
  requireCond(Array.isArray(features) && features.length > 0, "features must be a non-empty GeoJSON Feature array");
  if (features.length > maxFeatures) throw new ValidationError(`features exceeds the ${maxFeatures} polygon cap for a single request`);
  const results: ZonalStats["results"] = [];
  for (let fi = 0; fi < features.length; fi++) {
    const f = features[fi];
    const t = String(f.geometry?.type ?? "");
    if (t !== "Polygon") throw new ValidationError(`features[${fi}] must be a Polygon, got ${t || "missing"}`);
    const rings = f.geometry!.coordinates as [number, number][][];
    const outer = rings[0];
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    let sumSq = 0;
    let valid = 0;
    let nodata = 0;
    for (let r = 0; r < grid.rows; r++) {
      const lat = grid.minLat + r * grid.cellDeg;
      for (let c = 0; c < grid.cols; c++) {
        const lon = grid.minLon + c * grid.cellDeg;
        if (!pointInRing(lon, lat, outer)) continue;
        const v = indexValues[r][c];
        if (Number.isNaN(v)) {
          nodata++;
          continue;
        }
        valid++;
        sum += v;
        sumSq += v * v;
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }
    results.push({
      polygonIndex: fi,
      featureCountLabel: `feature ${fi}`,
      validCount: valid,
      nodataCount: nodata,
      min,
      max,
      mean: valid > 0 ? sum / valid : NaN,
      std: valid > 0 ? Math.sqrt(Math.max(0, sumSq / valid - (sum / valid) ** 2)) : NaN,
      areaM2: ringAreaM2(outer),
    });
  }
  return { polygons: features.length, results, note: "stats over grid cell centers inside each polygon; nodata pixels counted separately; polygon area planar scaled by cos(lat)" };
}

export type ChangeResult = {
  stats: { min: number; max: number; mean: number; validCount: number };
  histogram: number[];
  changedCount: number;
  threshold: number;
  note: string;
};

// Index change between two dates on the SAME grid: per-pixel difference with a
// histogram and a threshold-based changed-pixel count.
export function indexChange(before: IndexResult, after: IndexResult, threshold = 0.2): ChangeResult {
  if (before.rows !== after.rows || before.cols !== after.cols) throw new ValidationError(`before is ${before.rows}x${before.cols}, after is ${after.rows}x${after.cols}; the same grid is required (stated, not resampled)`);
  requireCond(Number.isFinite(threshold) && threshold > 0 && threshold < 1, "threshold must be in (0, 1)");
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let valid = 0;
  let changed = 0;
  const hist = new Array(10).fill(0);
  for (let r = 0; r < before.rows; r++) {
    for (let c = 0; c < before.cols; c++) {
      const a = before.values[r][c];
      const b = after.values[r][c];
      if (Number.isNaN(a) || Number.isNaN(b)) continue;
      const d = b - a;
      valid++;
      sum += d;
      if (d < min) min = d;
      if (d > max) max = d;
      const bin = Math.max(0, Math.min(9, Math.floor(((d + 1) / 2) * 10)));
      hist[bin]++;
      if (Math.abs(d) > threshold) changed++;
    }
  }
  return {
    stats: { min, max, mean: valid > 0 ? sum / valid : NaN, validCount: valid },
    histogram: hist,
    changedCount: changed,
    threshold,
    note: `per-pixel difference after minus before; pixels with |difference| above ${threshold} counted as changed; nodata pixels in either date excluded`,
  };
}

export function sampleBands(): Record<string, BandGrid> {
  // sample input: 8x8 vegetation and water patches with a burn scar; users
  // edit this JSON freely
  const rows = 8;
  const cols = 8;
  const mk = (): number[][] => Array.from({ length: rows }, () => new Array(cols).fill(0));
  const nir = mk(), red = mk(), green = mk(), swir1 = mk(), swir2 = mk(), blue = mk();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const veg = r < 3;
      const water = c > 5 && r > 4;
      const burn = r > 2 && r < 6 && c > 2 && c < 6;
      if (water) {
        nir[r][c] = 400; red[r][c] = 300; green[r][c] = 900; swir1[r][c] = 150; swir2[r][c] = 120; blue[r][c] = 800;
      } else if (burn) {
        nir[r][c] = 900; red[r][c] = 1400; green[r][c] = 1100; swir1[r][c] = 2200; swir2[r][c] = 2500; blue[r][c] = 1000;
      } else if (veg) {
        nir[r][c] = 3500; red[r][c] = 800; green[r][c] = 900; swir1[r][c] = 1200; swir2[r][c] = 700; blue[r][c] = 500;
      } else {
        nir[r][c] = 1800; red[r][c] = 1500; green[r][c] = 1600; swir1[r][c] = 1900; swir2[r][c] = 1600; blue[r][c] = 1400;
      }
    }
  }
  const band = (name: string, values: number[][]): BandGrid => ({ name, rows, cols, cellDeg: 0.001, minLon: 67.0, minLat: 24.8, values });
  return { nir: band("nir", nir), red: band("red", red), green: band("green", green), swir1: band("swir1", swir1), swir2: band("swir2", swir2), blue: band("blue", blue) };
}

export function sampleZones(): { type: "FeatureCollection"; features: { type: "Feature"; properties: Record<string, unknown>; geometry: { type: "Polygon"; coordinates: [number, number][][] } }[] } {
  // two sample polygons: vegetation block and burn block over the sample grid
  const cell = 0.001;
  const rect = (r0: number, c0: number, r1: number, c1: number): [number, number][][] => {
    const lat0 = 24.8 + r0 * cell, lat1 = 24.8 + r1 * cell;
    const lon0 = 67.0 + c0 * cell, lon1 = 67.0 + c1 * cell;
    return [[[lon0, lat0], [lon1, lat0], [lon1, lat1], [lon0, lat1], [lon0, lat0]]];
  };
  return {
    type: "FeatureCollection",
    features: [
      { type: "Feature", properties: { label: "vegetation" }, geometry: { type: "Polygon", coordinates: rect(0, 0, 3, 3) } },
      { type: "Feature", properties: { label: "burn scar" }, geometry: { type: "Polygon", coordinates: rect(3, 3, 6, 6) } },
    ],
  };
}
