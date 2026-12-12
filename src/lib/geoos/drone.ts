// GEO OS drone mapping and photogrammetry: department F planning math.
// Five real capabilities, all deterministic, no mock data, no external fetches:
//   1. Flight plan generator: AOI polygon to lawn-mower flight lines with
//      camera geometry (GSD, footprints, overlaps), altitude cap honesty,
//      line/waypoint/photo counts, distances, times and battery legs.
//   2. Image footprint calculator: exact pinhole projection of the sensor
//      frame onto the ground plane for nadir and tilted gimbal shots
//      (trapezoid corners, near/far widths, center distances, area).
//   3. Coverage verification: polygon-strip model that integrates the AOI
//      cross-sections minus the union of photo-footprint strips and reports
//      an honest uncovered area with the gap locations that caused it.
//   4. GCP plan: accuracy class table anchored on the ASPRS Positional
//      Accuracy Standards for Digital Geospatial Data (2014) conversion
//      factors, plus GCP count/spacing heuristics and an accuracy budget
//      that separates the sensor/GSD floor from control-driven error.
//   5. Battery mission slicing: splits the ordered waypoint route into
//      feasible battery legs given endurance, reserve margin, swap time.
// Photogrammetry processing itself (feature matching, dense reconstruction,
// orthomosaic generation) is out of scope and stated honestly in the UI;
// there is no flight-controller uplink either, this is planning math only.

export const M_PER_DEG_LAT = 110540;
export const M_PER_DEG_LON_EQUATOR = 111320;
export const EARTH_RADIUS_M = 6371008.8;

// ASPRS Positional Accuracy Standards for Digital Geospatial Data (2014):
// horizontal accuracy at 95 percent confidence = 1.7308 x RMSE_h where RMSE_h
// is the radial RMSE sqrt(RMSE_x^2 + RMSE_y^2) under equal axes (equivalently
// 2.4477 x the per-axis RMSE, the Rayleigh 95 percent radius); vertical
// accuracy at 95 percent confidence = 1.9600 x RMSE_v (two-sided normal).
export const ASPRS_H95_FACTOR = 1.7308;
export const ASPRS_V95_FACTOR = 1.96;
// sqrt(2): converts a per-axis error budget to the radial RMSE convention.
export const RADIAL_PER_AXIS = Math.SQRT2;
// Accuracy classes used by this tool's planning table: horizontal 95 percent
// (cm) = map scale denominator / 96 (12.5 cm at 1:1200, 25 cm at 1:2400,
// 50 cm at 1:4800, 100 cm at 1:9600). These anchors follow the classic
// surveying scale/accuracy rule of thumb; ASPRS 2014 Table 1 pairs scales
// with RMSE via the same chain of factors.
export const ASPRS_CLASS_SCALES = [1200, 2400, 4800, 9600];

// Overlap-safety margin: two extra photos per flight line (one beyond each
// end of the geometric minimum) so the first and last frame always carry a
// full neighbor overlap even after trigger rounding.
export const MARGIN_PHOTOS_PER_LINE = 2;
export const AOI_WARN_AREA_KM2 = 50;
export const DEFAULT_MAX_ALTITUDE_M = 120;
// Hard response guards: honest 400 instead of a multi-gigabyte plan.
export const MAX_LINES = 20000;
export const MAX_PHOTOS = 200000;
// Recommended reserve margin for battery slicing (fraction of endurance held
// back for wind, climb-out, descent and missed-approach; commonly 25 percent
// in small-UAS practice).
export const RECOMMENDED_RESERVE_PERCENT = 25;

export const DRONE_SCOPE_NOTE =
  "planning math only: no flight-controller uplink, no telemetry, waypoints are not uploaded to any aircraft; photogrammetry processing (feature matching, dense point clouds, orthomosaics) is out of scope";
export const WIND_MODEL_NOTE =
  "wind model: flight lines alternate headwind and tailwind legs (wind assumed aligned with the line direction), headwind legs fly at max(1, speed - wind) and tailwind legs at speed + wind; connectors use the nominal ground speed";
export const COVERAGE_METHOD_NOTE =
  "coverage: 2D polygon-strip model at the nadir footprint; the AOI cross-section is integrated across the scan axis in slabs bounded by strip edges and polygon vertices (midpoint rule, 8 samples per slab); terrain relief, gimbal pitch during capture and turn dynamics are not modeled";
export const CLIMB_NOTE =
  "climb to cruise altitude and landing descent are not modeled; the endurance reserve is expected to absorb them";
export const GCP_HEURISTIC_NOTE =
  "GCP counts are practitioner heuristics, not an ASPRS requirement: minimum 5 targets (4 perimeter + 1 interior) for small sites, about 1 target per 4 ha for larger blocks, at least 2 independent checkpoints (about 20 percent of the GCP count), uniform grid spacing sqrt(area / count); counts are capped at 200 because uniform grids beyond that need block planning";
export const BUDGET_MODEL_NOTE =
  "accuracy budget: per-axis RMSE = sqrt(GSD floor^2 + aerial triangulation^2 + control^2) with the sensor floor at 1.0 x GSD (one pixel of image measurement error) and aerial triangulation at 1.5 x GSD for a well-blocked mission at 60 to 80 percent overlap (practitioner rule of thumb, not a guarantee); ASPRS horizontal 95 percent = 1.7308 x radial RMSE (radial = per-axis x sqrt(2) under equal axes); vertical 95 percent = 1.9600 x per-axis RMSE assuming the same control quality vertically";

export type LatLon = { lat: number; lon: number };
export type XY = { x: number; y: number };

export type DroneCamera = {
  name: string;
  sensorWidthMm: number;
  sensorHeightMm: number;
  focalLengthMm: number;
  imageWidthPx: number;
  imageHeightPx: number;
};

// Published DJI specifications.
// Mavic 3E wide (mapping) camera: 4/3 CMOS, active area 17.3 x 12.9 mm,
// 20 MP effective (5280 x 3956 px), actual focal length 12.29 mm
// (24 mm full-frame equivalent), aperture f/2.8 to f/11, mechanical shutter.
// Zenmuse P1: full-frame CMOS 35.9 x 24 mm, 45 MP (8192 x 5460 px),
// interchangeable lenses; the preset ships the 24 mm lens.
// (Note: the build directive mentioned "f/34mm-eq" for the M3E; DJI publishes
// 24 mm equivalent for the wide mapping camera, so the published value is
// used and the discrepancy is flagged here rather than silently copied.)
export const CAMERA_PRESETS: Record<"m3e" | "p1", DroneCamera & { key: string; label: string; note: string }> = {
  m3e: {
    key: "m3e",
    label: "DJI Mavic 3E wide (mapping)",
    name: "DJI Mavic 3E wide camera",
    sensorWidthMm: 17.3,
    sensorHeightMm: 12.9,
    focalLengthMm: 12.29,
    imageWidthPx: 5280,
    imageHeightPx: 3956,
    note: "DJI published Mavic 3E wide camera: 4/3 CMOS 17.3 x 12.9 mm, 20 MP (5280 x 3956 px), 12.29 mm actual focal length, 24 mm full-frame equivalent, f/2.8 to f/11",
  },
  p1: {
    key: "p1",
    label: "DJI Zenmuse P1 (full frame, 24 mm)",
    name: "DJI Zenmuse P1",
    sensorWidthMm: 35.9,
    sensorHeightMm: 24,
    focalLengthMm: 24,
    imageWidthPx: 8192,
    imageHeightPx: 5460,
    note: "DJI published Zenmuse P1: full frame 35.9 x 24 mm CMOS, 45 MP (8192 x 5460 px), interchangeable lenses; preset uses the 24 mm lens",
  },
};

export function megapixels(camera: DroneCamera): number {
  return (camera.imageWidthPx * camera.imageHeightPx) / 1e6;
}

function finite(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function deg2rad(d: number): number {
  return (d * Math.PI) / 180;
}

// ---------------------------------------------------------------------------
// Geometry in a local flat-earth meter frame
// ---------------------------------------------------------------------------

export function mPerLonDeg(latDeg: number): number {
  return M_PER_DEG_LON_EQUATOR * Math.cos(deg2rad(latDeg));
}

export type LocalFrame = {
  originLat: number;
  originLon: number;
  latMid: number;
  mPerLatDeg: number;
  mPerLonDeg: number;
};

export function toLocalMeters(ring: LatLon[]): { pts: XY[]; frame: LocalFrame } {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const p of ring) {
    minLat = Math.min(minLat, p.lat);
    maxLat = Math.max(maxLat, p.lat);
    minLon = Math.min(minLon, p.lon);
    maxLon = Math.max(maxLon, p.lon);
  }
  const latMid = (minLat + maxLat) / 2;
  const frame: LocalFrame = {
    originLat: minLat,
    originLon: minLon,
    latMid,
    mPerLatDeg: M_PER_DEG_LAT,
    mPerLonDeg: mPerLonDeg(latMid),
  };
  const pts = ring.map((p) => ({
    x: (p.lon - frame.originLon) * frame.mPerLonDeg,
    y: (p.lat - frame.originLat) * frame.mPerLatDeg,
  }));
  return { pts, frame };
}

export function localToLatLon(frame: LocalFrame, x: number, y: number): LatLon {
  return {
    lat: frame.originLat + y / frame.mPerLatDeg,
    lon: frame.originLon + x / frame.mPerLonDeg,
  };
}

export function polygonAreaM2(pts: XY[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
}

export function polygonBBoxM(pts: XY[]): { minX: number; maxX: number; minY: number; maxY: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, maxX, minY, maxY };
}

// Great-circle distance (published spherical haversine, mean Earth radius).
export function haversineM(a: LatLon, b: LatLon): number {
  const dLat = deg2rad(b.lat - a.lat);
  const dLon = deg2rad(b.lon - a.lon);
  const s =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(deg2rad(a.lat)) * Math.cos(deg2rad(b.lat)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(s)));
}

// Rotate into the scan frame: lines run along direction theta (degrees from
// east); u is the along-track coordinate, v the across-track coordinate.
export function rotateToScan(pts: XY[], directionDeg: number): XY[] {
  const t = deg2rad(directionDeg);
  const c = Math.cos(t);
  const s = Math.sin(t);
  return pts.map((p) => ({ x: p.x * c + p.y * s, y: -p.x * s + p.y * c }));
}

// Scanline clip of a simple polygon against the horizontal line v = k in the
// scan frame. Half-open rule ((a.v > k) !== (b.v > k)) handles vertices on
// the line exactly once; collinear edges contribute nothing (a scanline on
// the polygon's top boundary is intentionally not generated; the previous
// strip covers that sliver). Returns paired along-track intervals sorted by u.
export function scanSegments(uv: XY[], v: number): { u0: number; u1: number }[] {
  const xs: number[] = [];
  for (let i = 0; i < uv.length; i++) {
    const a = uv[i];
    const b = uv[(i + 1) % uv.length];
    if (a.y > v !== b.y > v) {
      xs.push(a.x + ((v - a.y) * (b.x - a.x)) / (b.y - a.y));
    }
  }
  xs.sort((p, q) => p - q);
  const out: { u0: number; u1: number }[] = [];
  for (let i = 0; i + 1 < xs.length; i += 2) {
    if (xs[i + 1] - xs[i] > 1e-9) out.push({ u0: xs[i], u1: xs[i + 1] });
  }
  return out;
}

// ---------------------------------------------------------------------------
// 1. Photogrammetry camera math (pinhole model, similar triangles)
// ---------------------------------------------------------------------------

// Ground sample distance across the image width, in cm per pixel:
// GSD = (sensorWidth_mm x altitude_m x 100) / (focalLength_mm x imageWidth_px).
// Standard pinhole relation (ground width across the sensor width equals
// altitude x sensorWidth / focalLength; divide by pixels and convert m to cm).
export function gsdCmFromAltitude(camera: DroneCamera, altitudeM: number): number {
  if (!finite(altitudeM) || altitudeM <= 0) {
    throw new Error(`altitudeM must be a positive finite number, got ${altitudeM}`);
  }
  return (camera.sensorWidthMm * altitudeM * 100) / (camera.focalLengthMm * camera.imageWidthPx);
}

// Exact inverse: altitude (m) needed for a requested GSD (cm per pixel).
export function altitudeForGsd(camera: DroneCamera, gsdCmPx: number): number {
  if (!finite(gsdCmPx) || gsdCmPx <= 0) {
    throw new Error(`gsdCmPx must be a positive finite number, got ${gsdCmPx}`);
  }
  return (gsdCmPx * camera.focalLengthMm * camera.imageWidthPx) / (camera.sensorWidthMm * 100);
}

// Nadir ground footprint: rectangle, width x height in meters.
export function nadirFootprint(camera: DroneCamera, altitudeM: number): { widthM: number; heightM: number } {
  return {
    widthM: (altitudeM * camera.sensorWidthMm) / camera.focalLengthMm,
    heightM: (altitudeM * camera.sensorHeightMm) / camera.focalLengthMm,
  };
}

export type TiltedFootprint = {
  gimbalPitchDeg: number;
  // corner positions in the ground frame: xAlong (meters along the tilt
  // direction from the point directly below the camera, positive toward the
  // tilted side) and yAcross (meters perpendicular).
  corners: { xAlong: number; yAcross: number }[];
  nearEdgeAlongM: number;
  farEdgeAlongM: number;
  centerAlongM: number;
  nearEdgeWidthM: number;
  farEdgeWidthM: number;
  alongTrackExtentM: number;
  areaM2: number;
  gsdCenterAcrossCmPx: number;
  gsdCenterAlongCmPx: number;
  note: string;
};

// Ground footprint of a tilted camera via the exact pinhole projection.
// Camera at height H, optical axis tilted pitchDeg from the vertical (nadir),
// rotating about the across-track axis. Camera basis: axis u = (sin t, 0, -cos t),
// image-right r = (0, 1, 0), image-down (toward the far ground) v = (cos t, 0, sin t).
// A sensor point (p_x, p_y) casts the ray u + (p_x/f) r + (p_y/f) v which hits
// the ground plane z = 0 at parameter T = H / (cos t - (p_y/f) sin t).
// For an exact rectilinear lens this is the correct perspective (the tan of
// the angles, no small-angle truncation beyond the pinhole idealization).
export function tiltedFootprint(camera: DroneCamera, altitudeM: number, gimbalPitchDeg: number): TiltedFootprint {
  if (!finite(gimbalPitchDeg) || gimbalPitchDeg < -89 || gimbalPitchDeg > 89) {
    throw new Error(`gimbalPitchDeg must be a finite number between -89 and 89 (0 is nadir), got ${gimbalPitchDeg}`);
  }
  const t = deg2rad(gimbalPitchDeg);
  const sinT = Math.sin(t);
  const cosT = Math.cos(t);
  const f = camera.focalLengthMm;
  const halfW = camera.sensorWidthMm / 2;
  const halfH = camera.sensorHeightMm / 2;
  const denomNear = cosT + (halfH / f) * sinT;
  const denomFar = cosT - (halfH / f) * sinT;
  const tNear = altitudeM / denomNear;
  const tFar = altitudeM / denomFar;
  const xNear = tNear * (sinT - (halfH / f) * cosT);
  const xFar = tFar * (sinT + (halfH / f) * cosT);
  const wNear = tNear * ((2 * halfW) / f);
  const wFar = tFar * ((2 * halfW) / f);
  const center = altitudeM * (sinT / cosT);
  const area = ((wNear + wFar) / 2) * Math.abs(xFar - xNear);
  const gsdAcross = gsdCmFromAltitude(camera, altitudeM) / cosT;
  const gsdAlongNadir = (camera.sensorHeightMm * altitudeM * 100) / (f * camera.imageHeightPx);
  const gsdAlong = gsdAlongNadir / (cosT * cosT);
  return {
    gimbalPitchDeg,
    corners: [
      { xAlong: xNear, yAcross: -wNear / 2 },
      { xAlong: xFar, yAcross: -wFar / 2 },
      { xAlong: xFar, yAcross: wFar / 2 },
      { xAlong: xNear, yAcross: wNear / 2 },
    ],
    nearEdgeAlongM: xNear,
    farEdgeAlongM: xFar,
    centerAlongM: center,
    nearEdgeWidthM: wNear,
    farEdgeWidthM: wFar,
    alongTrackExtentM: xFar - xNear,
    areaM2: area,
    gsdCenterAcrossCmPx: gsdAcross,
    gsdCenterAlongCmPx: gsdAlong,
    note:
      "exact pinhole projection onto the ground plane for a rectilinear lens; nadir (pitch 0) degenerates to the rectangle H x sensor/focal; ground sampling is not uniform on a tilted frame, the center-row values are reported",
  };
}

// ---------------------------------------------------------------------------
// 2. Flight line generation (lawn-mower pattern)
// ---------------------------------------------------------------------------

export type FlightLineGeom = {
  index: number;
  vM: number;
  u0M: number;
  u1M: number;
  lengthM: number;
  photoCountGeometric: number;
  photoCount: number;
  triggerSpacingM: number;
  photoUsM: number[];
};

export type LineScan = {
  directionDeg: number;
  uv: XY[];
  lines: FlightLineGeom[];
  lineSpacingM: number;
  photoSpacingM: number;
};

export function autoLineDirection(pts: XY[]): number {
  const b = polygonBBoxM(pts);
  return b.maxX - b.minX >= b.maxY - b.minY ? 0 : 90;
}

// Lawn-mower scanlines over the polygon: lines run parallel to directionDeg
// (null = auto, along the longer bbox side), spaced lineSpacingM apart in the
// across direction starting at the polygon's scan-frame minimum. Photo
// triggers tighten to include the end-of-line safety margin.
export function generateFlightLines(
  pts: XY[],
  camera: DroneCamera,
  altitudeM: number,
  forwardOverlapPct: number,
  sideOverlapPct: number,
  directionDeg: number | null
): LineScan {
  const dir = directionDeg === null || directionDeg === undefined ? autoLineDirection(pts) : directionDeg;
  const uv = rotateToScan(pts, dir);
  const fp = nadirFootprint(camera, altitudeM);
  const lineSpacing = fp.widthM * (1 - sideOverlapPct / 100);
  const photoSpacing = fp.heightM * (1 - forwardOverlapPct / 100);
  const bb = polygonBBoxM(uv);
  const lines: FlightLineGeom[] = [];
  const kMax = Math.floor((bb.maxY - bb.minY) / lineSpacing + 1e-9);
  for (let k = 0; k <= kMax; k++) {
    const v = bb.minY + k * lineSpacing;
    for (const seg of scanSegments(uv, v)) {
      const len = seg.u1 - seg.u0;
      const geometric = Math.floor(len / photoSpacing + 1e-9) + 1;
      const planned = geometric + MARGIN_PHOTOS_PER_LINE;
      const trigger = planned > 1 ? len / (planned - 1) : len;
      const photoUs: number[] = [];
      for (let i = 0; i < planned; i++) {
        photoUs.push(planned > 1 ? seg.u0 + i * trigger : (seg.u0 + seg.u1) / 2);
      }
      lines.push({
        index: lines.length,
        vM: v,
        u0M: seg.u0,
        u1M: seg.u1,
        lengthM: len,
        photoCountGeometric: geometric,
        photoCount: planned,
        triggerSpacingM: trigger,
        photoUsM: photoUs,
      });
    }
  }
  return { directionDeg: dir, uv, lines, lineSpacingM: lineSpacing, photoSpacingM: photoSpacing };
}

// Serpentine ordering: lines fly boustrophedon (direction alternates per
// global line index); connectors join the oriented end of one line to the
// oriented start of the next.
export function orientSerpentine(lines: FlightLineGeom[]): { lines: FlightLineGeom[]; connectors: { fromLine: number; toLine: number; distanceM: number }[] } {
  const ordered = lines.map((l, i) => {
    const asc = i % 2 === 0;
    const u0 = asc ? l.u0M : l.u1M;
    const u1 = asc ? l.u1M : l.u0M;
    const photoUs = asc ? l.photoUsM : [...l.photoUsM].reverse();
    return { ...l, u0M: u0, u1M: u1, photoUsM: photoUs, ascending: asc };
  });
  const connectors: { fromLine: number; toLine: number; distanceM: number }[] = [];
  for (let i = 0; i + 1 < ordered.length; i++) {
    const a = ordered[i];
    const b = ordered[i + 1];
    connectors.push({
      fromLine: a.index,
      toLine: b.index,
      distanceM: Math.hypot(b.u0M - a.u1M, b.vM - a.vM),
    });
  }
  return { lines: ordered, connectors };
}

// ---------------------------------------------------------------------------
// 3. Coverage verification (polygon-strip model)
// ---------------------------------------------------------------------------

export type CoverageGap = {
  fromVM: number;
  toVM: number;
  uncoveredM2: number;
  nearestLineVM: number | null;
  cause: string;
};

export type CoverageResult = {
  coveragePct: number;
  coveredM2: number;
  uncoveredM2: number;
  areaM2: number;
  method: string;
  gaps: CoverageGap[];
};

// Integrates the AOI cross-section minus the union of photo-footprint strips.
// Each flight line contributes the strip [u0 - L/2, u1 + L/2] x [v - w/2,
// v + w/2] where w is the across-track footprint width and L the along-track
// footprint length (first and last photos sit on the line endpoints, so the
// strip extends half a footprint beyond the polygon intersection). The scan
// axis is cut into slabs bounded by strip edges and polygon vertex
// coordinates; each slab is integrated with the midpoint rule at
// samplesPerSlab points (constant integrands are exact, so rectangles verify
// to machine precision).
export function verifyCoverage(
  uv: XY[],
  lines: { u0M: number; u1M: number; vM: number }[],
  footprintWidthM: number,
  footprintLengthM: number,
  samplesPerSlab = 8
): CoverageResult {
  const area = polygonAreaM2(uv);
  const bb = polygonBBoxM(uv);
  const strips = lines.map((l) => ({
    vLo: l.vM - footprintWidthM / 2,
    vHi: l.vM + footprintWidthM / 2,
    uLo: Math.min(l.u0M, l.u1M) - footprintLengthM / 2,
    uHi: Math.max(l.u0M, l.u1M) + footprintLengthM / 2,
  }));
  const edgeSet = new Set<number>([bb.minY, bb.maxY]);
  for (const s of strips) {
    if (s.vLo > bb.minY && s.vLo < bb.maxY) edgeSet.add(s.vLo);
    if (s.vHi > bb.minY && s.vHi < bb.maxY) edgeSet.add(s.vHi);
  }
  for (const p of uv) {
    if (p.y > bb.minY && p.y < bb.maxY) edgeSet.add(p.y);
  }
  const edges = [...edgeSet].sort((a, b) => a - b);
  const halfW = footprintWidthM / 2;
  let uncovered = 0;
  const slabAreas: { fromVM: number; toVM: number; areaM2: number }[] = [];
  for (let e = 0; e + 1 < edges.length; e++) {
    const a = edges[e];
    const b = edges[e + 1];
    const span = b - a;
    if (span <= 1e-12) continue;
    const dw = span / samplesPerSlab;
    let slabUncovered = 0;
    for (let sIdx = 0; sIdx < samplesPerSlab; sIdx++) {
      const v = a + (sIdx + 0.5) * dw;
      const poly = scanSegments(uv, v);
      const stripIntervals = strips
        .filter((s) => v >= s.vLo && v <= s.vHi)
        .map((s) => ({ u0: s.uLo, u1: s.uHi }))
        .sort((p, q) => p.u0 - q.u0);
      // merge strip intervals
      const merged: { u0: number; u1: number }[] = [];
      for (const it of stripIntervals) {
        const last = merged[merged.length - 1];
        if (last && it.u0 <= last.u1 + 1e-9) last.u1 = Math.max(last.u1, it.u1);
        else merged.push({ ...it });
      }
      for (const p of poly) {
        let rem = p.u1 - p.u0;
        for (const m of merged) {
          const lo = Math.max(p.u0, m.u0);
          const hi = Math.min(p.u1, m.u1);
          if (hi > lo) rem -= hi - lo;
        }
        if (rem > 0) slabUncovered += rem;
      }
    }
    const slabArea = slabUncovered * dw;
    uncovered += slabArea;
    slabAreas.push({ fromVM: a, toVM: b, areaM2: slabArea });
  }
  // merge adjacent slabs with positive uncovered area into reported gaps
  const gaps: CoverageGap[] = [];
  const eps = 1e-6;
  for (const slab of slabAreas) {
    if (slab.areaM2 > eps) {
      const last = gaps[gaps.length - 1];
      if (last && Math.abs(last.toVM - slab.fromVM) < 1e-9) {
        last.toVM = slab.toVM;
        last.uncoveredM2 += slab.areaM2;
      } else {
        gaps.push({ fromVM: slab.fromVM, toVM: slab.toVM, uncoveredM2: slab.areaM2, nearestLineVM: null, cause: "" });
      }
    }
  }
  for (const g of gaps) {
    let nearest: number | null = null;
    let best = Infinity;
    for (const l of lines) {
      const d = Math.abs(l.vM - (g.fromVM + g.toVM) / 2);
      if (d < best) {
        best = d;
        nearest = l.vM;
      }
    }
    g.nearestLineVM = nearest;
    g.cause =
      nearest === null
        ? "the AOI is not covered by any flight line strip"
        : `no photo strip covers the AOI across-track range here; the nearest line runs at v = ${nearest.toFixed(2)} m and its strip reaches half a footprint width (${halfW.toFixed(2)} m) beyond the line`;
  }
  const covered = Math.max(0, area - uncovered);
  return {
    coveragePct: area > 0 ? (covered / area) * 100 : 100,
    coveredM2: covered,
    uncoveredM2: uncovered,
    areaM2: area,
    method: COVERAGE_METHOD_NOTE,
    gaps,
  };
}

// ---------------------------------------------------------------------------
// 4. Battery mission slicing
// ---------------------------------------------------------------------------

export type BatteryEvent = {
  kind: "line" | "connector" | "turn" | "segment";
  distanceM: number;
  timeS: number;
  photoCount: number;
  refIndex: number | null;
};

export type BatteryLeg = {
  leg: number;
  batteryNumber: number;
  kind: BatteryEvent["kind"][];
  lineIndexes: number[];
  distanceM: number;
  flightTimeS: number;
  photos: number;
  feasible: boolean;
};

export type BatteryResult = {
  usableEnduranceMin: number;
  reservePercent: number;
  legs: BatteryLeg[];
  swaps: number;
  batteries: number;
  flightTimeMin: number;
  swapTimeMin: number;
  wallTimeMin: number;
  feasible: boolean;
  warnings: string[];
  note: string;
};

export function sliceBatteryLegs(
  events: BatteryEvent[],
  opts: { enduranceMin: number; reservePercent: number; swapMin: number }
): BatteryResult {
  const usableS = opts.enduranceMin * (1 - opts.reservePercent / 100) * 60;
  const warnings: string[] = [];
  const legs: BatteryLeg[] = [];
  let cur: BatteryLeg | null = null;
  const fresh = (n: number): BatteryLeg => ({
    leg: n,
    batteryNumber: n + 1,
    kind: [],
    lineIndexes: [],
    distanceM: 0,
    flightTimeS: 0,
    photos: 0,
    feasible: true,
  });
  let n = 0;
  const EPS = 1e-9;
  for (const ev of events) {
    if (cur && cur.flightTimeS + ev.timeS > usableS + EPS) {
      legs.push(cur);
      n += 1;
      cur = null;
    }
    if (!cur) cur = fresh(n);
    cur.kind.push(ev.kind);
    if (ev.refIndex !== null) cur.lineIndexes.push(ev.refIndex);
    cur.distanceM += ev.distanceM;
    cur.flightTimeS += ev.timeS;
    cur.photos += ev.photoCount;
    if (cur.flightTimeS > usableS + EPS) {
      cur.feasible = false;
      const label = ev.kind === "line" ? `flight line ${ev.refIndex}` : ev.kind;
      warnings.push(
        `${label} needs ${cur.flightTimeS.toFixed(1)} s of flight but battery ${cur.batteryNumber} has only ${usableS.toFixed(1)} s usable after the ${opts.reservePercent} percent reserve; the mission cannot be flown as planned`
      );
      legs.push(cur);
      n += 1;
      cur = null;
    }
  }
  if (cur) legs.push(cur);
  const swaps = Math.max(0, legs.length - 1);
  const flightS = legs.reduce((acc, l) => acc + l.flightTimeS, 0);
  const wallS = flightS + swaps * opts.swapMin * 60;
  return {
    usableEnduranceMin: usableS / 60,
    reservePercent: opts.reservePercent,
    legs,
    swaps,
    batteries: legs.length,
    flightTimeMin: flightS / 60,
    swapTimeMin: (swaps * opts.swapMin * 60) / 60,
    wallTimeMin: wallS / 60,
    feasible: legs.every((l) => l.feasible),
    warnings,
    note: `usable endurance = endurance x (1 - reserve/100) = ${opts.enduranceMin} min x ${1 - opts.reservePercent / 100} = ${(usableS / 60).toFixed(2)} min per battery; each swap adds ${opts.swapMin} min of wall time; reserve covers wind, climb-out, descent and approach misses (recommended ${RECOMMENDED_RESERVE_PERCENT} percent)`,
  };
}

// ---------------------------------------------------------------------------
// 5. GCP plan and ASPRS 2014 accuracy classes
// ---------------------------------------------------------------------------

export type AsprsClassRow = {
  scaleDenom: number;
  horizontal95Cm: number;
  rmseHCm: number;
  vertical95Cm: number;
  rmseVCm: number;
};

export function accuracyFromScale(scaleDenom: number): number {
  return scaleDenom / 96;
}

export function asprsAccuracyTable(): AsprsClassRow[] {
  return ASPRS_CLASS_SCALES.map((scale) => {
    const h95 = accuracyFromScale(scale);
    const rmseH = h95 / ASPRS_H95_FACTOR;
    // vertical: RMSE_v assumed equal to the per-axis horizontal component
    // (RMSE_h / sqrt(2) under equal axes); vertical 95 percent = 1.96 x RMSE_v
    const rmseV = rmseH / RADIAL_PER_AXIS;
    return {
      scaleDenom: scale,
      horizontal95Cm: h95,
      rmseHCm: rmseH,
      vertical95Cm: ASPRS_V95_FACTOR * rmseV,
      rmseVCm: rmseV,
    };
  });
}

export type GcpOptions = {
  areaM2: number;
  gsdCmPx?: number | null;
  controlAccuracyCm?: number | null;
  targetAccuracyCm?: number | null;
  targetScaleDenom?: number | null;
};

export type GcpBudget = {
  gsdFloorCm: number;
  aerialTriangulationCm: number;
  controlCm: number;
  perAxisRmseCm: number;
  rmseHCm: number;
  horizontal95Cm: number;
  vertical95Cm: number;
  targetCm: number;
  verdict: string;
  maxGsdForTargetCm: number | null;
};

export type GcpResult = {
  areaM2: number;
  classes: AsprsClassRow[];
  target: { source: "explicit" | "scale" | "default"; horizontal95Cm: number; scaleDenom: number | null };
  recommended: { gcpCount: number; checkpoints: number; spacingM: number; note: string };
  budget: GcpBudget | null;
  note: string;
};

export function gcpPlan(opts: GcpOptions): GcpResult {
  const areaM2 = opts.areaM2;
  const classes = asprsAccuracyTable();
  // target accuracy: explicit value wins, then the map-scale rule, then the
  // strictest standard class
  let targetCm: number;
  let source: GcpResult["target"]["source"];
  let scaleDenom: number | null = null;
  if (finite(opts.targetAccuracyCm) && (opts.targetAccuracyCm as number) > 0) {
    targetCm = opts.targetAccuracyCm as number;
    source = "explicit";
  } else if (finite(opts.targetScaleDenom) && (opts.targetScaleDenom as number) > 0) {
    scaleDenom = opts.targetScaleDenom as number;
    targetCm = accuracyFromScale(scaleDenom);
    source = "scale";
  } else {
    targetCm = classes[0].horizontal95Cm;
    scaleDenom = classes[0].scaleDenom;
    source = "default";
  }
  // GCP heuristics (see GCP_HEURISTIC_NOTE): 1 per 4 ha, floor of 5, cap 200
  const areaHa = areaM2 / 10000;
  const GCP_CAP = 200;
  const raw = Math.ceil(areaHa / 4);
  const capped = raw > GCP_CAP;
  const gcpCount = Math.max(5, Math.min(GCP_CAP, raw));
  const checkpoints = Math.max(2, Math.ceil(gcpCount * 0.2));
  const spacing = Math.sqrt(areaM2 / gcpCount);
  const recommended = {
    gcpCount,
    checkpoints,
    spacingM: spacing,
    note: capped
      ? `heuristic density (1 per 4 ha) suggests ${raw} targets for ${areaHa.toFixed(0)} ha; capped at ${GCP_CAP} because uniform grids beyond that need block planning; use at least 4 perimeter plus a spaced interior grid and independent checkpoints`
      : `minimum 5 targets for small sites, about 1 per 4 ha above that; distribute in a perimeter-plus-interior pattern at roughly ${spacing.toFixed(1)} m spacing and survey ${checkpoints} independent checkpoints with the same workflow`,
  };
  let budget: GcpBudget | null = null;
  if (finite(opts.gsdCmPx) && (opts.gsdCmPx as number) > 0) {
    const gsd = opts.gsdCmPx as number;
    const control = finite(opts.controlAccuracyCm) && (opts.controlAccuracyCm as number) >= 0 ? (opts.controlAccuracyCm as number) : 2.0;
    const floor = 1.0 * gsd;
    const at = 1.5 * gsd;
    const perAxis = Math.sqrt(floor * floor + at * at + control * control);
    const rmseH = RADIAL_PER_AXIS * perAxis;
    const h95 = ASPRS_H95_FACTOR * rmseH;
    const v95 = ASPRS_V95_FACTOR * perAxis;
    const achievable = h95 <= targetCm + 1e-12;
    // max GSD that still meets the target: 1.7308 x sqrt(2) x sqrt(3.25 g^2 + c^2) <= T
    const inner = Math.pow(targetCm / (ASPRS_H95_FACTOR * RADIAL_PER_AXIS), 2) - control * control;
    const maxGsd = inner > 0 ? Math.sqrt(inner / (1 + 1.5 * 1.5)) : 0;
    budget = {
      gsdFloorCm: floor,
      aerialTriangulationCm: at,
      controlCm: control,
      perAxisRmseCm: perAxis,
      rmseHCm: rmseH,
      horizontal95Cm: h95,
      vertical95Cm: v95,
      targetCm,
      verdict: achievable
        ? `achievable: the modeled horizontal 95 percent budget ${h95.toFixed(2)} cm meets the ${targetCm} cm target`
        : `not achievable at this GSD: the modeled horizontal 95 percent budget ${h95.toFixed(2)} cm exceeds the ${targetCm} cm target; GSD must drop to about ${maxGsd.toFixed(2)} cm/px or better (or the target must be relaxed)`,
      maxGsdForTargetCm: maxGsd,
    };
  }
  return {
    areaM2,
    classes,
    target: { source, horizontal95Cm: targetCm, scaleDenom },
    recommended,
    budget,
    note: GCP_HEURISTIC_NOTE + " " + BUDGET_MODEL_NOTE,
  };
}

// ---------------------------------------------------------------------------
// 6. Full flight plan
// ---------------------------------------------------------------------------

export type FlightPlanInput = {
  aoiRing: LatLon[];
  camera: DroneCamera;
  cameraPreset: string | null;
  gsdCm: number;
  forwardOverlapPct: number;
  sideOverlapPct: number;
  speedMs: number;
  windSpeedMs: number;
  maxAltitudeM: number;
  batteryEnduranceMin: number;
  batterySwapMin: number;
  turnTimeS: number;
  reservePercent: number;
  lineDirectionDeg: number | null;
  gcpTargetScaleDenom?: number | null;
  gcpTargetAccuracyCm?: number | null;
  gcpControlAccuracyCm?: number | null;
};

export type PlanLine = FlightLineGeom & {
  startLatLon: LatLon;
  endLatLon: LatLon;
  batteryLeg: number;
};

export type FlightPlanResult = {
  aoi: {
    vertexCount: number;
    areaM2: number;
    areaKm2: number;
    bbox: { minLat: number; maxLat: number; minLon: number; maxLon: number };
    ring: LatLon[];
    frame: LocalFrame;
  };
  camera: DroneCamera & { preset: string | null; megapixels: number; presetNote: string | null };
  altitude: {
    requestedGsdCm: number;
    altitudeForRequestedGsdM: number;
    usedAltitudeM: number;
    usedGsdCm: number;
    maxAltitudeM: number;
    capped: boolean;
    note: string;
  };
  footprint: { nadirWidthM: number; nadirHeightM: number };
  spacing: {
    lineSpacingM: number;
    photoSpacingM: number;
    plannedTriggerSpacingM: number;
    plannedForwardOverlapPct: number;
    marginPhotosPerLine: number;
  };
  lines: PlanLine[];
  connectors: { fromLine: number; toLine: number; distanceM: number }[];
  totals: {
    flightLines: number;
    waypoints: number;
    photosGeometric: number;
    photos: number;
    lineDistanceM: number;
    connectorDistanceM: number;
    distanceM: number;
    turnCount: number;
    turnTimeMin: number;
    flightTimeMin: number;
    wallTimeMin: number;
    batteries: number;
    swaps: number;
  };
  battery: BatteryResult;
  coverage: CoverageResult;
  gcp: GcpResult;
  warnings: string[];
  notes: string[];
  viz: {
    directionDeg: number;
    ringScanM: XY[];
    scanVMinM: number;
    scanVMaxM: number;
    footprintWidthM: number;
    footprintLengthM: number;
  };
};

export function buildFlightPlan(input: FlightPlanInput): FlightPlanResult {
  // ---- validation (throws verbatim; the route maps throws to 400) ----
  const cam = input.camera;
  for (const [field, v, min, max] of [
    ["camera.sensorWidthMm", cam?.sensorWidthMm, 0.1, 100] as const,
    ["camera.sensorHeightMm", cam?.sensorHeightMm, 0.1, 100] as const,
    ["camera.focalLengthMm", cam?.focalLengthMm, 0.1, 500] as const,
  ]) {
    if (!finite(v) || (v as number) < min || (v as number) > max) {
      throw new Error(`${field} must be a finite number between ${min} and ${max}, got ${String(v)}`);
    }
  }
  for (const [field, v] of [
    ["camera.imageWidthPx", cam?.imageWidthPx] as const,
    ["camera.imageHeightPx", cam?.imageHeightPx] as const,
  ]) {
    if (!finite(v) || !Number.isInteger(v) || (v as number) < 16 || (v as number) > 40000) {
      throw new Error(`${field} must be an integer between 16 and 40000, got ${String(v)}`);
    }
  }
  if (!finite(input.gsdCm) || input.gsdCm < 0.1 || input.gsdCm > 100) {
    throw new Error(`gsdCm must be a finite number between 0.1 and 100, got ${String(input.gsdCm)}`);
  }
  for (const [field, v] of [
    ["forwardOverlap", input.forwardOverlapPct] as const,
    ["sideOverlap", input.sideOverlapPct] as const,
  ]) {
    if (!finite(v) || (v as number) < 0 || (v as number) > 95) {
      throw new Error(`${field} must be a finite number between 0 and 95 percent, got ${String(v)}`);
    }
  }
  if (!finite(input.speedMs) || input.speedMs < 0.5 || input.speedMs > 30) {
    throw new Error(`speed must be a finite number between 0.5 and 30 m/s, got ${String(input.speedMs)}`);
  }
  if (!finite(input.windSpeedMs) || input.windSpeedMs < 0 || input.windSpeedMs > 30) {
    throw new Error(`windSpeed must be a finite number between 0 and 30 m/s, got ${String(input.windSpeedMs)}`);
  }
  if (!finite(input.maxAltitudeM) || input.maxAltitudeM < 10 || input.maxAltitudeM > 500) {
    throw new Error(`maxAltitudeM must be a finite number between 10 and 500 m, got ${String(input.maxAltitudeM)}`);
  }
  if (!finite(input.batteryEnduranceMin) || input.batteryEnduranceMin < 1 || input.batteryEnduranceMin > 180) {
    throw new Error(`batteryEnduranceMin must be a finite number between 1 and 180, got ${String(input.batteryEnduranceMin)}`);
  }
  if (!finite(input.batterySwapMin) || input.batterySwapMin < 0 || input.batterySwapMin > 60) {
    throw new Error(`batterySwapMin must be a finite number between 0 and 60, got ${String(input.batterySwapMin)}`);
  }
  if (!finite(input.turnTimeS) || input.turnTimeS < 0 || input.turnTimeS > 120) {
    throw new Error(`turnTimeS must be a finite number between 0 and 120, got ${String(input.turnTimeS)}`);
  }
  if (!finite(input.reservePercent) || input.reservePercent < 0 || input.reservePercent > 50) {
    throw new Error(`reservePercent must be a finite number between 0 and 50, got ${String(input.reservePercent)}`);
  }
  if (input.lineDirectionDeg !== null && input.lineDirectionDeg !== undefined) {
    if (!finite(input.lineDirectionDeg) || input.lineDirectionDeg < 0 || input.lineDirectionDeg >= 360) {
      throw new Error(`lineDirectionDeg must be null (auto) or a finite number in 0 to 359.999, got ${String(input.lineDirectionDeg)}`);
    }
  }
  if (!Array.isArray(input.aoiRing) || input.aoiRing.length < 3) {
    throw new Error(`aoi: polygon needs at least 3 vertices, got ${Array.isArray(input.aoiRing) ? input.aoiRing.length : String(input.aoiRing)}`);
  }

  // ---- AOI in local meters ----
  const { pts, frame } = toLocalMeters(input.aoiRing);
  const areaM2 = polygonAreaM2(pts);
  if (!(areaM2 > 0.01)) {
    throw new Error("aoi: polygon has zero or degenerate area (check winding, duplicate points and units)");
  }
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const p of input.aoiRing) {
    minLat = Math.min(minLat, p.lat);
    maxLat = Math.max(maxLat, p.lat);
    minLon = Math.min(minLon, p.lon);
    maxLon = Math.max(maxLon, p.lon);
  }
  const warnings: string[] = [];
  const areaKm2 = areaM2 / 1e6;
  if (areaKm2 > AOI_WARN_AREA_KM2) {
    warnings.push(
      `AOI area ${areaKm2.toFixed(2)} km2 exceeds the ${AOI_WARN_AREA_KM2} km2 advisory; computation continues, but verify line counts, watch local regulations and expect a very large plan`
    );
  }

  // ---- altitude honesty ----
  const altForRequested = altitudeForGsd(cam, input.gsdCm);
  const capped = altForRequested > input.maxAltitudeM + 1e-9;
  const usedAlt = capped ? input.maxAltitudeM : altForRequested;
  const usedGsd = gsdCmFromAltitude(cam, usedAlt);
  let altitudeNote: string;
  if (capped) {
    if (usedGsd > input.gsdCm + 1e-9) {
      altitudeNote = `requested GSD ${input.gsdCm} cm/px needs altitude ${altForRequested.toFixed(2)} m but the cap is ${input.maxAltitudeM} m; flying at the cap still gives ${usedGsd.toFixed(3)} cm/px which is coarser than requested; raise maxAltitudeM to ${altForRequested.toFixed(2)} m to reach the requested GSD`;
      warnings.push(altitudeNote);
    } else {
      altitudeNote = `requested GSD ${input.gsdCm} cm/px needs altitude ${altForRequested.toFixed(2)} m, above the maxAltitudeM cap ${input.maxAltitudeM} m; flying at the cap gives ${usedGsd.toFixed(3)} cm/px, finer than requested (more photos than the requested GSD would need); raise the cap to ${altForRequested.toFixed(2)} m if the exact GSD matters`;
      warnings.push(altitudeNote);
    }
  } else {
    altitudeNote = `flying at ${usedAlt.toFixed(2)} m delivers the requested ${usedGsd.toFixed(3)} cm/px`;
  }
  if (usedAlt > DEFAULT_MAX_ALTITUDE_M + 1e-9) {
    warnings.push(
      `altitude ${usedAlt.toFixed(1)} m exceeds ${DEFAULT_MAX_ALTITUDE_M} m AGL, above EASA open-category and many national limits; check local rules before flying`
    );
  }
  const fp = nadirFootprint(cam, usedAlt);

  // ---- flight lines ----
  const scan = generateFlightLines(pts, cam, usedAlt, input.forwardOverlapPct, input.sideOverlapPct, input.lineDirectionDeg);
  if (scan.lines.length === 0) {
    throw new Error("aoi: no flight lines fit the polygon at this spacing (AOI too small or overlaps too tight)");
  }
  if (scan.lines.length > MAX_LINES) {
    throw new Error(`plan produces ${scan.lines.length} flight lines, above the ${MAX_LINES} hard limit; raise the GSD, lower the side overlap or shrink the AOI`);
  }
  const { lines: oriented, connectors } = orientSerpentine(scan.lines);
  const totalPhotos = oriented.reduce((acc, l) => acc + l.photoCount, 0);
  if (totalPhotos > MAX_PHOTOS) {
    throw new Error(`plan produces ${totalPhotos} photos, above the ${MAX_PHOTOS} hard limit; raise the GSD or shrink the AOI`);
  }

  // ---- times and battery slicing ----
  const speedEffFor = (i: number): number => (i % 2 === 0 ? Math.max(1, input.speedMs - input.windSpeedMs) : input.speedMs + input.windSpeedMs);
  if (input.windSpeedMs >= input.speedMs) {
    warnings.push(
      `windSpeed ${input.windSpeedMs} m/s is at or above the ground speed ${input.speedMs} m/s; headwind legs are clamped to 1 m/s and the time estimate is pessimistic, not optimistic`
    );
  }
  if (input.windSpeedMs > 12) {
    warnings.push(`windSpeed ${input.windSpeedMs} m/s exceeds typical small-UAS wind resistance (12 m/s, DJI Mavic 3 class 5); the mission is likely not flyable`);
  } else if (input.windSpeedMs > 8) {
    warnings.push(`windSpeed ${input.windSpeedMs} m/s is high for mapping flights; expect drift and degraded overlap on upwind legs`);
  }
  if (input.reservePercent < RECOMMENDED_RESERVE_PERCENT) {
    warnings.push(`reservePercent ${input.reservePercent} is below the recommended ${RECOMMENDED_RESERVE_PERCENT} percent reserve`);
  }
  const events: BatteryEvent[] = [];
  for (let i = 0; i < oriented.length; i++) {
    const l = oriented[i];
    events.push({
      kind: "line",
      refIndex: l.index,
      distanceM: l.lengthM,
      timeS: l.lengthM / speedEffFor(i),
      photoCount: l.photoCount,
    });
    if (i + 1 < oriented.length) {
      events.push({ kind: "turn", refIndex: null, distanceM: 0, timeS: input.turnTimeS, photoCount: 0 });
      const c = connectors[i];
      events.push({ kind: "connector", refIndex: null, distanceM: c.distanceM, timeS: c.distanceM / input.speedMs, photoCount: 0 });
    }
  }
  const battery = sliceBatteryLegs(events, {
    enduranceMin: input.batteryEnduranceMin,
    reservePercent: input.reservePercent,
    swapMin: input.batterySwapMin,
  });
  warnings.push(...battery.warnings);
  const legByLine = new Map<number, number>();
  for (const leg of battery.legs) {
    for (const li of leg.lineIndexes) legByLine.set(li, leg.leg);
  }

  // ---- coverage ----
  const coverage = verifyCoverage(scan.uv, scan.lines, fp.widthM, fp.heightM);

  // ---- GCP plan ----
  const gcp = gcpPlan({
    areaM2,
    gsdCmPx: usedGsd,
    targetScaleDenom: input.gcpTargetScaleDenom ?? null,
    targetAccuracyCm: input.gcpTargetAccuracyCm ?? null,
    controlAccuracyCm: input.gcpControlAccuracyCm ?? null,
  });

  // ---- assemble lines with lat/lon ----
  const planLines: PlanLine[] = oriented.map((l) => {
    const startXY = scanToLocal(l.u0M, l.vM, scan.directionDeg);
    const endXY = scanToLocal(l.u1M, l.vM, scan.directionDeg);
    return {
      ...l,
      startLatLon: localToLatLon(frame, startXY.x, startXY.y),
      endLatLon: localToLatLon(frame, endXY.x, endXY.y),
      batteryLeg: legByLine.get(l.index) ?? -1,
    };
  });

  const lineDistance = planLines.reduce((acc, l) => acc + l.lengthM, 0);
  const connectorDistance = connectors.reduce((acc, c) => acc + c.distanceM, 0);
  const turnCount = Math.max(0, planLines.length - 1);
  const geometricPhotos = planLines.reduce((acc, l) => acc + l.photoCountGeometric, 0);
  const plannedTrigger = planLines.length > 0 ? planLines[0].triggerSpacingM : 0;
  const plannedOverlap = fp.heightM > 0 && plannedTrigger > 0 ? 100 * (1 - plannedTrigger / fp.heightM) : 100;

  const bbScan = polygonBBoxM(scan.uv);
  return {
    aoi: {
      vertexCount: input.aoiRing.length,
      areaM2,
      areaKm2,
      bbox: { minLat, maxLat, minLon, maxLon },
      ring: input.aoiRing,
      frame,
    },
    camera: { ...cam, preset: input.cameraPreset, megapixels: megapixels(cam), presetNote: input.cameraPreset && input.cameraPreset in CAMERA_PRESETS ? CAMERA_PRESETS[input.cameraPreset as "m3e" | "p1"].note : null },
    altitude: {
      requestedGsdCm: input.gsdCm,
      altitudeForRequestedGsdM: altForRequested,
      usedAltitudeM: usedAlt,
      usedGsdCm: usedGsd,
      maxAltitudeM: input.maxAltitudeM,
      capped,
      note: altitudeNote,
    },
    footprint: { nadirWidthM: fp.widthM, nadirHeightM: fp.heightM },
    spacing: {
      lineSpacingM: scan.lineSpacingM,
      photoSpacingM: scan.photoSpacingM,
      plannedTriggerSpacingM: plannedTrigger,
      plannedForwardOverlapPct: plannedOverlap,
      marginPhotosPerLine: MARGIN_PHOTOS_PER_LINE,
    },
    lines: planLines,
    connectors,
    totals: {
      flightLines: planLines.length,
      waypoints: totalPhotos,
      photosGeometric: geometricPhotos,
      photos: totalPhotos,
      lineDistanceM: lineDistance,
      connectorDistanceM: connectorDistance,
      distanceM: lineDistance + connectorDistance,
      turnCount,
      turnTimeMin: (turnCount * input.turnTimeS) / 60,
      flightTimeMin: battery.flightTimeMin,
      wallTimeMin: battery.wallTimeMin,
      batteries: battery.batteries,
      swaps: battery.swaps,
    },
    battery,
    coverage,
    gcp,
    warnings,
    notes: [DRONE_SCOPE_NOTE, WIND_MODEL_NOTE, COVERAGE_METHOD_NOTE, CLIMB_NOTE, `overlap-safety margin: ${MARGIN_PHOTOS_PER_LINE} extra photos per line (one beyond each end); the trigger interval tightens to keep them inside the line, so the planned forward overlap sits above the requested floor`],
    viz: {
      directionDeg: scan.directionDeg,
      ringScanM: scan.uv,
      scanVMinM: bbScan.minY,
      scanVMaxM: bbScan.maxY,
      footprintWidthM: fp.widthM,
      footprintLengthM: fp.heightM,
    },
  };
}

function scanToLocal(u: number, v: number, directionDeg: number): XY {
  const t = deg2rad(directionDeg);
  const c = Math.cos(t);
  const s = Math.sin(t);
  return { x: u * c - v * s, y: u * s + v * c };
}

// ---------------------------------------------------------------------------
// GeoJSON AOI parsing (verbatim errors)
// ---------------------------------------------------------------------------

function aoiFail(m: string): never {
  throw new Error(`aoi: ${m}`);
}

// pulls the outer ring positions out of any accepted AOI shape, throwing
// verbatim errors for every malformed variant
function aoiOuterRing(v: unknown): unknown[] {
  if (Array.isArray(v)) return v;
  if (!v || typeof v !== "object") {
    aoiFail("must be a GeoJSON Polygon, Feature, FeatureCollection or a [[lon, lat], ...] ring array");
  }
  const o = v as Record<string, unknown>;
  if (o.type === "FeatureCollection") {
    const feats = o.features;
    if (!Array.isArray(feats) || feats.length === 0) {
      aoiFail("FeatureCollection must carry a non-empty features array");
    }
    const list = feats as unknown[];
    const f0 = list[0] as Record<string, unknown> | null | undefined;
    if (!f0 || typeof f0 !== "object") aoiFail("first feature carries no geometry");
    return aoiOuterRingGeometry(f0.geometry);
  }
  if (o.type === "Feature") {
    return aoiOuterRingGeometry(o.geometry);
  }
  if (o.type === "Polygon") {
    return aoiOuterRingGeometry(o);
  }
  if (o.type === "MultiPolygon") {
    aoiFail("geometry type must be Polygon, got MultiPolygon (pass a single polygon)");
  }
  aoiFail(`expected GeoJSON Polygon, Feature or FeatureCollection, got type ${String(o.type)}`);
}

function aoiOuterRingGeometry(geomRaw: unknown): unknown[] {
  if (!geomRaw || typeof geomRaw !== "object") aoiFail("feature carries no geometry");
  const geom = geomRaw as Record<string, unknown>;
  if (geom.type !== "Polygon") aoiFail(`feature geometry type must be Polygon, got ${String(geom.type)}`);
  const coords = geom.coordinates;
  if (!Array.isArray(coords) || coords.length === 0 || !Array.isArray(coords[0])) {
    aoiFail("polygon coordinates must be an array of rings with the outer ring first");
  }
  // Return the outer ring (first ring) itself: aoiOuterRing callers iterate
  // positions, not rings. Returning the rings array here is what produced the
  // "ring needs at least 3 positions, got 1" defect for a one-ring polygon.
  return coords[0] as unknown[];
}

export function parseAoiGeoJson(v: unknown): LatLon[] {
  const raw = aoiOuterRing(v);
  if (raw.length < 3) {
    aoiFail(`polygon ring needs at least 3 positions, got ${raw.length}`);
  }
  const pts: LatLon[] = [];
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i] as unknown;
    if (!Array.isArray(c) || c.length < 2 || !finite(c[0]) || !finite(c[1])) {
      aoiFail(`ring position ${i} must be a [lon, lat] pair of finite numbers, got ${JSON.stringify(c)?.slice(0, 80)}`);
    }
    const lon = c[0] as number;
    const lat = c[1] as number;
    if (lon < -180 || lon > 180) aoiFail(`ring position ${i} longitude out of range (-180..180): ${lon}`);
    if (lat < -90 || lat > 90) aoiFail(`ring position ${i} latitude out of range (-90..90): ${lat}`);
    pts.push({ lat, lon });
  }
  // drop a closing point if it duplicates the first
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (pts.length >= 4 && first.lat === last.lat && first.lon === last.lon) pts.pop();
  if (pts.length < 3) aoiFail("polygon ring needs at least 3 distinct positions after closing-point cleanup");
  return pts;
}

// Sample AOI: approximate Karachi Port / Keamari harbour waterfront, a
// concave hexagon around the port basins. Approximate coordinates for
// planning, not an official boundary.
export const KARACHI_PORT_AOI_RING: LatLon[] = [
  { lat: 24.838, lon: 66.985 },
  { lat: 24.83, lon: 67.012 },
  { lat: 24.849, lon: 67.028 },
  { lat: 24.844, lon: 67.014 },
  { lat: 24.86, lon: 67.006 },
  { lat: 24.855, lon: 66.988 },
];
