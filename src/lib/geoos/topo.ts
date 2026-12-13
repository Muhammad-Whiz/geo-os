// GEO OS Topo: department C topographic surveying methods. Scattered
// elevation points to interpolated DEM grid, marching squares contour
// generation, bilinear spot elevation queries, slope, aspect and hillshade
// rasters. All computation is pure and deterministic on user-supplied points;
// formulas and interpolation parameters are disclosed in every response.

import { ValidationError } from "@/lib/geoos/intel";

function requireCond(cond: boolean, message: string): void {
  if (!cond) throw new ValidationError(message);
}

export type ElevationPoint = { lat: number; lon: number; elevM: number };

export type TopoGrid = {
  rows: number;
  cols: number;
  cellDeg: number;
  minLon: number;
  minLat: number;
  elev: number[][];
  minM: number;
  maxM: number;
  method: string;
};

export function gridFromPoints(points: ElevationPoint[], cellDeg: number, power = 2): TopoGrid {
  requireCond(Array.isArray(points) && points.length >= 4, "elevation gridding needs at least 4 points");
  requireCond(Number.isFinite(cellDeg) && cellDeg > 0 && cellDeg <= 0.1, "cellDeg must be in (0, 0.1] degrees");
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    requireCond(Number.isFinite(p.lat) && p.lat >= -90 && p.lat <= 90, `points[${i}].lat out of domain`);
    requireCond(Number.isFinite(p.lon) && p.lon >= -180 && p.lon <= 180, `points[${i}].lon out of domain`);
    requireCond(Number.isFinite(p.elevM), `points[${i}].elevM must be a finite number`);
  }
  const minLon = Math.min(...points.map((p) => p.lon));
  const maxLon = Math.max(...points.map((p) => p.lon));
  const minLat = Math.min(...points.map((p) => p.lat));
  const maxLat = Math.max(...points.map((p) => p.lat));
  const cols = Math.max(2, Math.ceil((maxLon - minLon) / cellDeg) + 1);
  const rows = Math.max(2, Math.ceil((maxLat - minLat) / cellDeg) + 1);
  requireCond(rows * cols <= 1000000, `grid too large: ${rows} x ${cols}; increase cellDeg`);
  const elev: number[][] = [];
  let min = Infinity;
  let max = -Infinity;
  for (let r = 0; r < rows; r++) {
    const row: number[] = [];
    for (let c = 0; c < cols; c++) {
      const lat = minLat + r * cellDeg;
      const lon = minLon + c * cellDeg;
      let wSum = 0;
      let vSum = 0;
      let exact = false;
      let exactV = 0;
      for (const p of points) {
        const dLat = (lat - p.lat) * 111320;
        const dLon = (lon - p.lon) * 111320 * Math.cos((lat * Math.PI) / 180);
        const d2 = dLat * dLat + dLon * dLon;
        if (d2 === 0) {
          exact = true;
          exactV = p.elevM;
          break;
        }
        const w = 1 / Math.pow(d2, power / 2);
        wSum += w;
        vSum += w * p.elevM;
      }
      const v = exact ? exactV : vSum / wSum;
      row.push(v);
      if (v < min) min = v;
      if (v > max) max = v;
    }
    elev.push(row);
  }
  return {
    rows,
    cols,
    cellDeg,
    minLon,
    minLat,
    elev,
    minM: min,
    maxM: max,
    method: `inverse distance weighted interpolation, power ${power}, ${rows} x ${cols} grid; exact at point locations when a cell center coincides`,
  };
}

export function bilinearElevation(grid: TopoGrid, lat: number, lon: number): { elevM: number; inside: boolean } {
  requireCond(Number.isFinite(lat) && lat >= -90 && lat <= 90, "lat out of domain");
  requireCond(Number.isFinite(lon) && lon >= -180 && lon <= 180, "lon out of domain");
  const fx = (lon - grid.minLon) / grid.cellDeg;
  const fy = (lat - grid.minLat) / grid.cellDeg;
  const c0 = Math.floor(fx);
  const r0 = Math.floor(fy);
  if (r0 < 0 || c0 < 0 || r0 >= grid.rows - 1 || c0 >= grid.cols - 1) {
    // outside the grid: nearest-cell value with the honest inside flag false
    const r = Math.max(0, Math.min(grid.rows - 1, Math.round(fy)));
    const c = Math.max(0, Math.min(grid.cols - 1, Math.round(fx)));
    return { elevM: grid.elev[r][c], inside: false };
  }
  const tx = fx - c0;
  const ty = fy - r0;
  const z00 = grid.elev[r0][c0];
  const z10 = grid.elev[r0][c0 + 1];
  const z01 = grid.elev[r0 + 1][c0];
  const z11 = grid.elev[r0 + 1][c0 + 1];
  const elevM = z00 * (1 - tx) * (1 - ty) + z10 * tx * (1 - ty) + z01 * (1 - tx) * ty + z11 * tx * ty;
  return { elevM, inside: true };
}

export type ContourResult = {
  levels: number[];
  counts: { level: number; segments: number }[];
  geojson: { type: "FeatureCollection"; features: { type: "Feature"; properties: { level: number }; geometry: { type: "MultiLineString"; coordinates: [number, number][][] } }[] };
  note: string;
};

export function contoursFromGrid(grid: TopoGrid, levels: number[], indexInterval?: number): ContourResult {
  requireCond(Array.isArray(levels) && levels.length > 0, "levels must be a non-empty array of elevations");
  const { elev, rows, cols, minLon, minLat, cellDeg } = grid;
  const features: ContourResult["geojson"]["features"] = [];
  const counts: ContourResult["counts"] = [];
  for (const level of levels) {
    requireCond(Number.isFinite(level), "every level must be a finite number");
    const segments: [number, number][][] = [];
    const segAt = (p: [number, number], q: [number, number]): void => {
      const x1 = minLon + p[1] * cellDeg;
      const y1 = minLat + p[0] * cellDeg;
      const x2 = minLon + q[1] * cellDeg;
      const y2 = minLat + q[0] * cellDeg;
      segments.push([[x1, y1], [x2, y2]]);
    };
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const tl = elev[r][c] - level;
        const tr = elev[r][c + 1] - level;
        const br = elev[r + 1][c + 1] - level;
        const bl = elev[r + 1][c] - level;
        const code = (tl > 0 ? 8 : 0) | (tr > 0 ? 4 : 0) | (br > 0 ? 2 : 0) | (bl > 0 ? 1 : 0);
        if (code === 0 || code === 15) continue;
        const top: [number, number] = [r, c + tl / (tl - tr)];
        const right: [number, number] = [r + tr / (tr - br), c + 1];
        const bottom: [number, number] = [r + 1, c + bl / (bl - br)];
        const left: [number, number] = [r + bl / (bl - tl), c];
        switch (code) {
          case 1: case 14: segAt(left, bottom); break;
          case 2: case 13: segAt(bottom, right); break;
          case 3: case 12: segAt(left, right); break;
          case 4: case 11: segAt(top, right); break;
          case 6: case 9: segAt(top, bottom); break;
          case 7: case 8: segAt(left, top); break;
          case 5: segAt(left, top); segAt(bottom, right); break;
          case 10: segAt(top, right); segAt(left, bottom); break;
        }
      }
    }
    features.push({ type: "Feature", properties: { level }, geometry: { type: "MultiLineString", coordinates: segments } });
    counts.push({ level, segments: segments.length });
  }
  return {
    levels,
    counts,
    geojson: { type: "FeatureCollection", features },
    note: `marching squares with linear edge interpolation; index interval ${indexInterval ?? "not applied"} (index contours are a display convention applied downstream)`,
  };
}

export type TerrainStats = {
  slopeDegGrid: number[][];
  aspectDegGrid: number[][];
  meanSlopeDeg: number;
  maxSlopeDeg: number;
  aspectHistogram: number[];
  note: string;
};

// Horn's method (3x3 finite difference, as used by GDAL): dz/dx and dz/dy from
// the eight neighbours, slope and aspect in degrees, per-cell grids returned.
export function slopeAspect(grid: TopoGrid, zScale = 1): TerrainStats {
  requireCond(Number.isFinite(zScale) && zScale > 0, "zScale must be a positive number (elevation units per meter, default 1 for meters)");
  const { elev, rows, cols, cellDeg } = grid;
  const slopeDegGrid: number[][] = Array.from({ length: rows }, () => new Array(cols).fill(0));
  const aspectDegGrid: number[][] = Array.from({ length: rows }, () => new Array(cols).fill(-1));
  const metersPerDegLat = 111320;
  const metersPerDegLon = 111320 * Math.cos(((minLatMid(grid)) * Math.PI) / 180);
  let slopeSum = 0;
  let slopeCount = 0;
  let maxSlope = 0;
  const aspectHistogram = new Array(8).fill(0);
  const cellLatM = cellDeg * metersPerDegLat;
  const cellLonM = cellDeg * metersPerDegLon;
  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      const a = elev[r - 1][c - 1], b = elev[r - 1][c], d = elev[r - 1][c + 1];
      const e = elev[r][c - 1], f = elev[r][c + 1];
      const g = elev[r + 1][c - 1], h = elev[r + 1][c], i = elev[r + 1][c + 1];
      const dzdx = ((d + 2 * f + i) - (a + 2 * e + g)) / (8 * cellLonM);
      const dzdy = ((g + 2 * h + i) - (a + 2 * b + d)) / (8 * cellLatM);
      const slopeRad = Math.atan(zScale * Math.sqrt(dzdx * dzdx + dzdy * dzdy));
      const slopeDeg = (slopeRad * 180) / Math.PI;
      slopeDegGrid[r][c] = slopeDeg;
      slopeSum += slopeDeg;
      slopeCount++;
      if (slopeDeg > maxSlope) maxSlope = slopeDeg;
      if (slopeDeg > 0.1) {
        let aspect = (270 + (Math.atan2(dzdy, -dzdx) * 180) / Math.PI) % 360;
        if (aspect < 0) aspect += 360;
        aspectDegGrid[r][c] = aspect;
        aspectHistogram[Math.floor(aspect / 45) % 8]++;
      }
    }
  }
  return {
    slopeDegGrid,
    aspectDegGrid,
    meanSlopeDeg: slopeCount > 0 ? slopeSum / slopeCount : 0,
    maxSlopeDeg: maxSlope,
    aspectHistogram,
    note: "Horn 3x3 finite difference as used by GDAL; aspect histogram bins are N, NE, E, SE, S, SW, W, NW; cells flatter than 0.1 degrees have aspect -1 and are excluded",
  };
}

function minLatMid(grid: TopoGrid): number {
  return grid.minLat + (grid.rows / 2) * grid.cellDeg;
}

export type HillshadeResult = {
  shadeGrid: number[][];
  min: number;
  max: number;
  note: string;
};

// Standard hillshade: relative radiance from the surface normal and the sun
// vector, 0 to 255, with the sun azimuth (from north, clockwise) and altitude.
export function hillshade(grid: TopoGrid, azimuthDeg: number, altitudeDeg: number, zScale = 1): HillshadeResult {
  requireCond(Number.isFinite(azimuthDeg) && azimuthDeg >= 0 && azimuthDeg < 360, "azimuthDeg must be in [0, 360)");
  requireCond(Number.isFinite(altitudeDeg) && altitudeDeg > 0 && altitudeDeg <= 90, "altitudeDeg must be in (0, 90]");
  const stats = slopeAspect(grid, zScale);
  const { rows, cols } = grid;
  const shadeGrid: number[][] = Array.from({ length: rows }, () => new Array(cols).fill(0));
  const azRad = azimuthDeg * (Math.PI / 180);
  const altRad = altitudeDeg * (Math.PI / 180);
  const sunX = Math.cos(altRad) * Math.sin(azRad);
  const sunY = Math.cos(altRad) * Math.cos(azRad);
  const sunZ = Math.sin(altRad);
  let min = 255;
  let max = 0;
  const metersPerDegLat = 111320;
  const metersPerDegLon = 111320 * Math.cos(minLatMid(grid) * (Math.PI / 180));
  const cellLatM = grid.cellDeg * metersPerDegLat;
  const cellLonM = grid.cellDeg * metersPerDegLon;
  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      // local dz/dx and dz/dy recomputed for the normal vector
      const a = grid.elev[r - 1][c - 1], b = grid.elev[r - 1][c], d = grid.elev[r - 1][c + 1];
      const e = grid.elev[r][c - 1], f = grid.elev[r][c + 1];
      const g = grid.elev[r + 1][c - 1], h = grid.elev[r + 1][c], i = grid.elev[r + 1][c + 1];
      const dzdx = ((d + 2 * f + i) - (a + 2 * e + g)) / (8 * cellLonM);
      const dzdy = ((g + 2 * h + i) - (a + 2 * b + d)) / (8 * cellLatM);
      // surface normal (zScale folded into dz gradients already)
      let nx = -dzdx * zScale;
      let ny = -dzdy * zScale;
      const nz = 1;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx /= len;
      ny /= len;
      const nzn = nz / len;
      const dot = nx * sunX + ny * sunY + nzn * sunZ;
      const shade = Math.max(0, dot) * 255;
      shadeGrid[r][c] = Math.round(shade);
      if (shade < min) min = Math.round(shade);
      if (shade > max) max = Math.round(shade);
    }
  }
  return {
    shadeGrid,
    min,
    max,
    note: `relative radiance hillshade (GDAL convention) with sun azimuth ${azimuthDeg} deg and altitude ${altitudeDeg} deg; border cells left at 0`,
  };
}

export type ProfileResult = {
  distanceM: number[];
  elevM: number[];
  samples: number;
  minM: number;
  maxM: number;
  gainM: number;
  lossM: number;
  startEnd: [[number, number], [number, number]];
  note: string;
};

function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371008.8;
  const toR = (d: number) => (d * Math.PI) / 180;
  const a = Math.sin(toR(lat2 - lat1) / 2) ** 2 + Math.cos(toR(lat1)) * Math.cos(toR(lat2)) * Math.sin(toR(lon2 - lon1) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// Terrain profile between two points sampled with bilinear elevation at even
// geodesic steps.
export function terrainProfile(grid: TopoGrid, start: [number, number], end: [number, number], samples: number): ProfileResult {
  requireCond(Number.isFinite(samples) && samples >= 2 && samples <= 2000, "samples must be between 2 and 2000");
  requireCond(Number.isFinite(start[0]) && Math.abs(start[0]) <= 90 && Number.isFinite(start[1]) && Math.abs(start[1]) <= 180, "start out of domain");
  requireCond(Number.isFinite(end[0]) && Math.abs(end[0]) <= 90 && Number.isFinite(end[1]) && Math.abs(end[1]) <= 180, "end out of domain");
  const total = haversineM(start[0], start[1], end[0], end[1]);
  requireCond(total > 0, "start and end coincide");
  const distanceM: number[] = [];
  const elevM: number[] = [];
  let gain = 0;
  let loss = 0;
  let min = Infinity;
  let max = -Infinity;
  let outside = 0;
  for (let i = 0; i < samples; i++) {
    const t = i / (samples - 1);
    const lat = start[0] + t * (end[0] - start[0]);
    const lon = start[1] + t * (end[1] - start[1]);
    const q = bilinearElevation(grid, lat, lon);
    if (!q.inside) outside++;
    distanceM.push(t * total);
    elevM.push(q.elevM);
    if (i > 0) {
      const d = q.elevM - elevM[i - 1];
      if (d > 0) gain += d;
      else loss += -d;
    }
    if (q.elevM < min) min = q.elevM;
    if (q.elevM > max) max = q.elevM;
  }
  return {
    distanceM,
    elevM,
    samples,
    minM: min,
    maxM: max,
    gainM: gain,
    lossM: loss,
    startEnd: [start, end],
    note: outside > 0
      ? `${outside} of ${samples} samples fell outside the grid and used nearest-cell values (flagged, not faked)`
      : "bilinear elevation samples at even geodesic steps; every sample inside the grid",
  };
}

export type ViewshedResult = {
  visibleCells: number;
  totalCells: number;
  visibleFraction: number;
  visibleGeojson: { type: "FeatureCollection"; features: { type: "Feature"; properties: Record<string, unknown>; geometry: { type: "Point"; coordinates: [number, number] } }[] };
  note: string;
};

// Viewshed from an observer: radial line-of-sight over the grid with 2 degree
// azimuth steps, bilinear elevation along each ray, earth curvature ignored and
// disclosed, observer height added to the origin.
export function viewshed(grid: TopoGrid, observer: { lat: number; lon: number; heightM: number }, radiusM: number, capFeatures = 4000): ViewshedResult {
  requireCond(Number.isFinite(observer.lat) && Math.abs(observer.lat) <= 90, "observer lat out of domain");
  requireCond(Number.isFinite(observer.lon) && Math.abs(observer.lon) <= 180, "observer lon out of domain");
  requireCond(Number.isFinite(observer.heightM) && observer.heightM >= 0, "observer heightM must be non-negative");
  requireCond(Number.isFinite(radiusM) && radiusM > 0, "radiusM must be positive");
  const oq = bilinearElevation(grid, observer.lat, observer.lon);
  const obsElev = oq.elevM + observer.heightM;
  const latDegPerM = 1 / 111320;
  const lonDegPerM = 1 / (111320 * Math.cos((observer.lat * Math.PI) / 180));
  const steps = 90; // every 2 degrees
  const visible: { lat: number; lon: number }[] = [];
  let tested = 0;
  for (let k = 0; k < steps; k++) {
    const az = (k * 2 * Math.PI) / 180;
    const maxSteps = Math.floor(radiusM / 25); // 25 m sample spacing along each ray
    let slopeMax = -Infinity;
    for (let s = 1; s <= maxSteps; s++) {
      const d = s * 25;
      const lat = observer.lat + d * latDegPerM * Math.cos(az);
      const lon = observer.lon + d * lonDegPerM * Math.sin(az);
      const q = bilinearElevation(grid, lat, lon);
      if (!q.inside) break;
      tested++;
      const slope = (q.elevM - obsElev) / d;
      if (slope > slopeMax) {
        slopeMax = slope;
        if (visible.length < capFeatures) visible.push({ lat, lon });
      } else if (slope > slopeMax - 1e-12 && visible.length < capFeatures) {
        visible.push({ lat, lon });
      }
      if (slopeMax > 1) break; // tall wall blocks the rest of this ray honestly
    }
  }
  const visibleFraction = tested > 0 ? visible.length / tested : 0;
  const features = visible.slice(0, capFeatures).map((v) => ({
    type: "Feature" as const,
    properties: { sampled: "visible ray samples, 25 m spacing, 2 degree azimuths" },
    geometry: { type: "Point" as const, coordinates: [v.lon, v.lat] as [number, number] },
  }));
  return {
    visibleCells: visible.length,
    totalCells: tested,
    visibleFraction,
    visibleGeojson: { type: "FeatureCollection", features },
    note: "radial line of sight at 2 degree azimuths and 25 m spacing; earth curvature and refraction ignored and disclosed; sample points recorded, not a filled polygon",
  };
}

export function sampleElevationPoints(): ElevationPoint[] {
  // sample input: a cone hill on a 9x9 grid around Karachi with one spur; users
  // edit this JSON freely
  const out: ElevationPoint[] = [];
  for (let i = 0; i < 9; i++) {
    for (let j = 0; j < 9; j++) {
      const lat = 24.8 + i * 0.0025;
      const lon = 67.0 + j * 0.0025;
      const dx = i - 4;
      const dy = j - 4;
      const dist = Math.sqrt(dx * dx + dy * dy);
      let e = Math.max(0, 60 - dist * 18);
      if (i === 4 && j > 4) e = Math.max(e, 35 - (j - 4) * 6); // spur ridge east
      out.push({ lat, lon, elevM: Number(e.toFixed(2)) });
    }
  }
  return out;
}
