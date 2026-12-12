// GEO OS coastal and oceanography library: real-data coastal tools with
// deterministic math on top. Sources, all keyless:
//   - Open-Meteo Marine API (wave height, period, direction, SST, CC BY 4.0)
//   - NOAA CO-OPS API (tide predictions and water level station metadata,
//     public US government data). Scope note: NOAA covers US and territory
//     stations only; for every other coast the honest answer is "no station
//     coverage", never synthesized tide values.
//   - Natural Earth 1:50m coastline (public domain) for distance-to-coast and
//     shoreline sinuosity at published generalization scale.
//   - Open-Meteo Elevation (Copernicus DEM GLO-90) with OpenTopoData
//     (NASA SRTM 30m, NOAA ETOPO 1) fallbacks for elevation sampling.
// Every fetcher surfaces the verbatim upstream error on failure; nulls are
// preserved as "no value" and never converted to zeros or synthetic data.
import { fetchJsonVerbose } from "./http";

export const COASTAL_SOURCE = "geoos-coastal";
export const OPEN_METEO_ATTRIBUTION = "Data by Open-Meteo.com (CC BY 4.0)";
export const NOAA_ATTRIBUTION = "Tide predictions and station metadata by NOAA CO-OPS (tidesandcurrents.noaa.gov), US public domain";
export const NATURAL_EARTH_ATTRIBUTION = "Coastline: Natural Earth 1:50m, public domain (naturalearthdata.com)";
export const OPENTOPODATA_ATTRIBUTION_SRTM = "Elevation: NASA SRTM 30m via OpenTopoData (opentopodata.org)";
export const OPENTOPODATA_ATTRIBUTION_ETOPO = "Elevation: NOAA ETOPO 1 global relief via OpenTopoData (opentopodata.org)";
export const OPEN_METEO_ELEV_ATTRIBUTION = "Elevation: Copernicus DEM GLO-90 via Open-Meteo Elevation API (CC BY 4.0)";

export const NOAA_US_ONLY_NOTE =
  "NOAA CO-OPS tide predictions cover US and US territory stations only. When the query point is far from every NOAA water level station, no tide values are returned and none are synthesized.";
export const CVI_PROTOTYPE_NOTE =
  "Prototype index: geometric mean of the available variable ranks mapped onto the published USGS CVI class bands (Thieler and Hammar-Klose, USGS open file reports). This is a subset of the full six variable USGS formulation: geomorphology, shoreline change rate and sea level rise trend are not observable here and are never improvised.";
export const CVI_CLASS_NOTE =
  "Class bands (cvi < 1.55 very low, < 2.3 low, < 3.4 moderate, < 4.2 high, otherwise very high) follow the USGS CVI class table.";
export const NATURAL_EARTH_SCALE_NOTE =
  "Distance is haversine to the nearest Natural Earth 1:50m coastline vertex. That is a vertex level distance at 1:50m generalization, not a perpendicular shore distance or a high precision geodetic result.";
export const TIDAL_RANGE_NOTE =
  "Tidal range here is the predicted great diurnal range (mean predicted high minus mean predicted low over the requested window), not an official NOAA tidal datum such as MLHW or MLLW.";
export const WAVE_POWER_NOTE =
  "Deep water wave power P = rho g^2 Hs^2 Te / (64 pi) with rho = 1025 kg/m3 and g = 9.80665 m/s2. Energy period is approximated as Te = 0.9 Tp because the marine grid provides peak period.";
export const TRANSECT_DEM_NOTE =
  "Beach transect slope comes from elevation samples of real DEMs along the line. SRTM 30m covers land only (offshore samples return no value); ETOPO 1 adds bathymetry at about 1 arc minute (~1.8 km) so it resolves regional profile shape, not fine beach face slope. For survey grade beach profiles use RTK or total station profiles.";

const MARINE_URL = "https://marine-api.open-meteo.com/v1/marine";
const OPEN_METEO_ELEV_URL = "https://api.open-meteo.com/v1/elevation";
const OPENTOPODATA_URL = "https://api.opentopodata.org/v1";
// The CO-OPS API host documented in NOAA literature, api.tideandcurrents.noaa.gov
// (singular tide), does not resolve on public DNS at build time; NOAA's own
// tidesandcurrents.noaa.gov web host 301-redirects the datagetter path to the
// plural host below. Both candidates are tried in order and the working one is
// remembered; if all fail the verbatim errors surface.
const NOAA_DATAGETTER_HOSTS = [
  "api.tidesandcurrents.noaa.gov",
  "api.tideandcurrents.noaa.gov",
];
const NOAA_MDAPI_STATIONS_URL = "https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json?type=waterlevels";
const NATURAL_EARTH_COASTLINE_URL =
  "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_coastline.geojson";
const COASTLINE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const STATION_LIST_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const NOAA_COVERAGE_MAX_M = 300_000;
const EARTH_RADIUS_M = 6_371_008.8;
const RHO_SEAWATER = 1025;
const G_STD = 9.80665;
const MDAPI_USER_AGENT = "GEO-OS/1.0 (coastal department; contact: https://muhammadwhiz.vercel.app)";

export type LatLon = { lat: number; lon: number };

export type WaveClimateHourRow = {
  time: string;
  hsM: number | null;
  periodS: number | null;
  directionDeg: number | null;
  sstC: number | null;
};

export type WaveClimateStats = {
  rowCount: number;
  meanHsM: number | null;
  maxHsM: number | null;
  maxHsTime: string | null;
  meanPeriodS: number | null;
  dominantDirectionDeg: number | null;
  dominantSectorLabel: string | null;
  sectors: { label: string; count: number }[];
  meanPowerKwPerM: number | null;
  maxPowerKwPerM: number | null;
  meanSstC: number | null;
  sstSamples: number;
  nullCounts: { hs: number; period: number; direction: number; sst: number };
};

export type WaveClimateData = {
  lat: number;
  lon: number;
  rows: WaveClimateHourRow[];
  stats: WaveClimateStats;
  source: string;
  attribution: string;
  notes: string[];
  fetchedAt: string;
};

export type TideEvent = { t: string; v: number; type: "H" | "L" };

export type TideStats = {
  usableEvents: number;
  skippedEvents: number;
  highs: number;
  lows: number;
  meanHighM: number | null;
  meanLowM: number | null;
  rangeM: number | null;
  maxEventM: number | null;
  minEventM: number | null;
};

export type TideStationHit = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  state: string | null;
  distanceM: number;
  bearingDeg: number;
  tidal: boolean | null;
  greatLakes: boolean | null;
};

export type TideStationSearch = {
  queryLat: number;
  queryLon: number;
  stationsScanned: number;
  stations: TideStationHit[];
  nearest: TideStationHit | null;
  coverage: boolean;
  nonTidal: boolean;
  coverageNote: string;
  scopeNote: string;
};

export type TidePredictionData = {
  stationId: string;
  beginDate: string;
  endDate: string;
  datum: string;
  unit: string;
  timezone: string;
  host: string;
  events: TideEvent[];
  stats: TideStats;
  source: string;
  attribution: string;
  notes: string[];
  fetchedAt: string;
};

export type TransectSample = { lat: number; lon: number; distM: number; elevationM: number | null };

export type TransectMetrics = {
  sampleCount: number;
  usedCount: number;
  lengthM: number;
  slopeMPerM: number | null;
  slopeDeg: number | null;
  r2: number | null;
  meanElevationM: number | null;
  minElevationM: number | null;
  maxElevationM: number | null;
  reliefM: number | null;
  netChangeM: number | null;
};

export type ElevationProviderResult = {
  provider: "open-meteo-elevation" | "opentopodata-srtm30m" | "opentopodata-etopo1";
  dataset: string;
  attribution: string;
  elevations: (number | null)[];
  attemptErrors: string[];
};

export type TransectData = {
  startLat: number;
  startLon: number;
  endLat: number;
  endLon: number;
  sampleCount: number;
  provider: ElevationProviderResult["provider"];
  dataset: string;
  attribution: string;
  attemptErrors: string[];
  samples: TransectSample[];
  metrics: TransectMetrics;
  note: string;
  fetchedAt: string;
};

export type CviVariable = {
  name: string;
  value: number | null;
  rank: number | null;
  rankSource: string;
};

export type CviResult = {
  cvi: number | null;
  classLabel: string | null;
  variables: CviVariable[];
  usedCount: number;
  omittedCount: number;
  note: string;
  classNote: string;
};

export type CoastVertexHit = {
  distanceM: number;
  vertexLat: number;
  vertexLon: number;
  bearingFromPointDeg: number;
  lineIndex: number;
  vertexIndex: number;
  vertexCount: number;
  lineCount: number;
};

export type SinuositySegment = {
  lineIndex: number;
  pathLenM: number;
  chordLenM: number;
  sinuosity: number;
  label: string;
  vertices: number;
  startLat: number;
  startLon: number;
  endLat: number;
  endLon: number;
  verticesLatLon: [number, number][];
  truncated: boolean;
};

export type SinuosityReport = {
  segmentCount: number;
  skippedLines: number;
  verticesScanned: number;
  totalPathLenM: number;
  totalChordLenM: number;
  aggregatedSinuosity: number | null;
  meanSinuosity: number | null;
  segments: SinuositySegment[];
};

// ---------------------------------------------------------------------------
// Deterministic math (no network, no randomness)
// ---------------------------------------------------------------------------

export function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = p2 - p1;
  const dl = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function bearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dl = ((lon2 - lon1) * Math.PI) / 180;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

const COMPASS16 = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];

export function compassLabel16(deg: number): string {
  const norm = ((deg % 360) + 360) % 360;
  return COMPASS16[Math.round(norm / 22.5) % 16];
}

// Spherical direct problem: destination point from a start, a bearing and a
// distance on the mean radius sphere. Used to lay out a seaward transect start
// from the query point and a real onshore/offshore bearing.
export function destinationPointM(lat: number, lon: number, bearing: number, distM: number): LatLon {
  const d = distM / EARTH_RADIUS_M;
  const th = (bearing * Math.PI) / 180;
  const p1 = (lat * Math.PI) / 180;
  const l1 = (lon * Math.PI) / 180;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(th));
  const l2 = l1 + Math.atan2(Math.sin(th) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  let lon2 = (l2 * 180) / Math.PI;
  lon2 = ((lon2 + 540) % 360) - 180;
  return { lat: (p2 * 180) / Math.PI, lon: lon2 };
}

export function wavePowerKwPerM(hsM: number | null, teS: number | null): number | null {
  if (hsM === null || teS === null || !Number.isFinite(hsM) || !Number.isFinite(teS)) return null;
  if (hsM < 0 || teS <= 0) return null;
  const watts = ((RHO_SEAWATER * G_STD * G_STD * hsM * hsM * teS) / (64 * Math.PI));
  return watts / 1000;
}

export function wavePowerFromPeak(hsM: number | null, tpS: number | null): number | null {
  if (tpS === null || !Number.isFinite(tpS) || tpS <= 0) return null;
  return wavePowerKwPerM(hsM, tpS * 0.9);
}

// Prototype rank tables. Each maps a real physical value to the USGS CVI
// 1 (low contribution to vulnerability) to 5 (high) scale. Thresholds are
// prototype values chosen to mirror the USGS variable tables; the classic
// USGS treatment ranks tidal range inversely (micro-tidal coasts rank more
// vulnerable) and that direction is preserved here.
export function rankElevationM(elevM: number | null): number | null {
  if (elevM === null || !Number.isFinite(elevM)) return null;
  if (elevM <= 1) return 5;
  if (elevM <= 3) return 4;
  if (elevM <= 5) return 3;
  if (elevM <= 10) return 2;
  return 1;
}

export function rankWaveExposureM(meanHsM: number | null): number | null {
  if (meanHsM === null || !Number.isFinite(meanHsM) || meanHsM < 0) return null;
  if (meanHsM < 0.85) return 1;
  if (meanHsM < 1.05) return 2;
  if (meanHsM < 1.25) return 3;
  if (meanHsM < 1.55) return 4;
  return 5;
}

export function rankTidalRangeM(rangeM: number | null): number | null {
  if (rangeM === null || !Number.isFinite(rangeM) || rangeM < 0) return null;
  if (rangeM < 1.5) return 5;
  if (rangeM < 3.0) return 4;
  if (rangeM < 4.5) return 3;
  if (rangeM < 6.0) return 2;
  return 1;
}

export const CVI_CLASS_BANDS: { limit: number; label: string }[] = [
  { limit: 1.55, label: "very low" },
  { limit: 2.3, label: "low" },
  { limit: 3.4, label: "moderate" },
  { limit: 4.2, label: "high" },
];

export function cviClassLabel(cvi: number): string {
  for (const band of CVI_CLASS_BANDS) {
    if (cvi < band.limit) return band.label;
  }
  return "very high";
}

// Geometric mean of the finite ranks. The published USGS formula is
// sqrt(product of six ranks) / 6, which is only comparable across the full six
// variable set; the geometric mean keeps subset indices on the same 1 to 5
// scale, which is the honest choice when variables are missing. Deviation from
// the published aggregation is stated in CVI_PROTOTYPE_NOTE.
export function computeCVI(ranks: (number | null)[]): CviResult & { cvi: number | null; classLabel: string | null } {
  const finite = ranks.filter((r): r is number => r !== null && Number.isFinite(r));
  if (finite.length === 0) {
    throw new Error("computeCVI requires at least one finite rank, got none");
  }
  for (const r of finite) {
    if (r < 1 || r > 5) {
      throw new Error(`computeCVI ranks must be in the 1..5 scale, got ${r}`);
    }
  }
  const cvi = Math.exp(finite.reduce((acc, r) => acc + Math.log(r), 0) / finite.length);
  return {
    cvi,
    classLabel: cviClassLabel(cvi),
    variables: [],
    usedCount: finite.length,
    omittedCount: ranks.length - finite.length,
    note: CVI_PROTOTYPE_NOTE,
    classNote: CVI_CLASS_NOTE,
  };
}

export type TransectPoint = LatLon & { distM: number };

// Even linear interpolation in lat/lon between the seaward start and the
// landward end, with cumulative haversine distance from the start. Linear
// interpolation is exact enough for coastal transects of a few km and keeps
// the tool deterministic; spacing along the line is uniform in degree space,
// which differs from uniform arc distance by a negligible amount at this scale.
export function sampleTransectPoints(
  startLat: number,
  startLon: number,
  endLat: number,
  endLon: number,
  samples: number
): TransectPoint[] {
  for (const [v, lo, hi, name] of [
    [startLat, -90, 90, "startLat"],
    [startLon, -180, 180, "startLon"],
    [endLat, -90, 90, "endLat"],
    [endLon, -180, 180, "endLon"],
  ] as const) {
    if (!Number.isFinite(v) || v < lo || v > hi) {
      throw new Error(`${name} out of range: ${v} (valid ${lo}..${hi})`);
    }
  }
  if (!Number.isInteger(samples) || samples < 2 || samples > 100) {
    throw new Error(`samples must be an integer between 2 and 100, got ${samples}`);
  }
  const pts: TransectPoint[] = [];
  for (let i = 0; i < samples; i++) {
    const f = samples === 1 ? 0 : i / (samples - 1);
    const lat = startLat + (endLat - startLat) * f;
    const lon = startLon + (endLon - startLon) * f;
    pts.push({ lat, lon, distM: haversineM(startLat, startLon, lat, lon) });
  }
  return pts;
}

export function transectMetrics(distM: number[], elevM: (number | null)[]): TransectMetrics {
  if (distM.length !== elevM.length) {
    throw new Error(`transectMetrics length mismatch: ${distM.length} distances vs ${elevM.length} elevations`);
  }
  if (distM.length < 2) {
    throw new Error(`transectMetrics needs at least 2 samples, got ${distM.length}`);
  }
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < distM.length; i++) {
    const v = elevM[i];
    if (v !== null && Number.isFinite(v)) {
      xs.push(distM[i]);
      ys.push(v);
    }
  }
  const used = xs.length;
  if (used < 2) {
    throw new Error(`transectMetrics needs at least 2 non-null elevation samples, got ${used}`);
  }
  const mx = xs.reduce((a, b) => a + b, 0) / used;
  const my = ys.reduce((a, b) => a + b, 0) / used;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < used; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) * (xs[i] - mx);
    syy += (ys[i] - my) * (ys[i] - my);
  }
  const slope = sxy / sxx;
  const r2 = syy > 0 ? (sxy * sxy) / (sxx * syy) : 1;
  const finite = ys;
  return {
    sampleCount: distM.length,
    usedCount: used,
    lengthM: distM[distM.length - 1] - distM[0],
    slopeMPerM: slope,
    slopeDeg: (Math.atan(slope) * 180) / Math.PI,
    r2,
    meanElevationM: finite.reduce((a, b) => a + b, 0) / finite.length,
    minElevationM: Math.min(...finite),
    maxElevationM: Math.max(...finite),
    reliefM: Math.max(...finite) - Math.min(...finite),
    netChangeM: finite[finite.length - 1] - finite[0],
  };
}

export function analyzeTideEvents(events: { t: string; v: string | number; type: string }[]): TideStats {
  const highs: number[] = [];
  const lows: number[] = [];
  const values: number[] = [];
  let skipped = 0;
  for (const e of events) {
    const v = typeof e.v === "string" ? Number(e.v) : e.v;
    if (!Number.isFinite(v)) {
      skipped += 1;
      continue;
    }
    const type = String(e.type).trim().toUpperCase();
    values.push(v);
    if (type === "H") highs.push(v);
    else if (type === "L") lows.push(v);
    else skipped += 1;
  }
  const mean = (arr: number[]): number | null => (arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
  const meanHigh = mean(highs);
  const meanLow = mean(lows);
  return {
    usableEvents: highs.length + lows.length,
    skippedEvents: skipped,
    highs: highs.length,
    lows: lows.length,
    meanHighM: meanHigh,
    meanLowM: meanLow,
    rangeM: meanHigh !== null && meanLow !== null ? meanHigh - meanLow : null,
    maxEventM: values.length > 0 ? Math.max(...values) : null,
    minEventM: values.length > 0 ? Math.min(...values) : null,
  };
}

type LineCoords = [number, number][];

function collectLineStrings(input: unknown): { lines: { coords: LineCoords; lineIndex: number }[]; skipped: number } {
  const lines: { coords: LineCoords; lineIndex: number }[] = [];
  let skipped = 0;
  let idx = 0;
  const pushGeom = (geom: unknown) => {
    const g = geom as { type?: string; coordinates?: unknown } | null;
    if (!g || typeof g.type !== "string") {
      skipped += 1;
      return;
    }
    if (g.type === "LineString" && Array.isArray(g.coordinates)) {
      lines.push({ coords: g.coordinates as LineCoords, lineIndex: idx++ });
    } else if (g.type === "MultiLineString" && Array.isArray(g.coordinates)) {
      for (const part of g.coordinates as unknown[]) {
        lines.push({ coords: part as LineCoords, lineIndex: idx++ });
      }
    } else {
      skipped += 1;
    }
  };
  const obj = input as { type?: string; features?: unknown[]; geometry?: unknown; coordinates?: unknown } | null;
  if (!obj || typeof obj.type !== "string") {
    throw new Error("sinuosity input is not GeoJSON: missing or invalid type field");
  }
  if (obj.type === "FeatureCollection" && Array.isArray(obj.features)) {
    for (const f of obj.features) {
      const feat = f as { geometry?: unknown } | null;
      pushGeom(feat?.geometry);
    }
  } else if (obj.type === "Feature") {
    pushGeom(obj.geometry);
  } else {
    pushGeom(obj);
  }
  return { lines, skipped };
}

function sinuosityLabel(s: number): string {
  if (s < 1.05) return "straight";
  if (s < 1.3) return "low";
  if (s < 2.0) return "crenulated";
  return "highly irregular";
}

// Sinuosity index per line: haversine path length divided by the haversine
// chord between the end vertices. For lines whose vertices lie on one great
// circle the ratio is exactly 1; anything above 1 measures real bend.
export function sinuosityStats(geojson: unknown, maxVerticesPerSegment = 20000): SinuosityReport {
  const { lines, skipped } = collectLineStrings(geojson);
  const usable = lines.filter((l) => Array.isArray(l.coords) && l.coords.length >= 2);
  if (usable.length === 0) {
    throw new Error("sinuosityStats found no LineString geometry with at least 2 vertices in the input GeoJSON");
  }
  const segments: SinuositySegment[] = [];
  let verticesScanned = 0;
  let totalPath = 0;
  let totalChord = 0;
  for (const line of usable) {
    if (!Array.isArray(line.coords) || line.coords.length < 2) continue;
    let path = 0;
    let chordOk = true;
    const first = line.coords[0];
    const last = line.coords[line.coords.length - 1];
    for (let i = 1; i < line.coords.length; i++) {
      const a = line.coords[i - 1];
      const b = line.coords[i];
      const [alat, alon] = [a[1], a[0]];
      const [blat, blon] = [b[1], b[0]];
      if (![alat, alon, blat, blon].every(Number.isFinite)) {
        chordOk = false;
        break;
      }
      path += haversineM(alat, alon, blat, blon);
    }
    const [slat, slon] = [first[1], first[0]];
    const [elat, elon] = [last[1], last[0]];
    if (!chordOk || ![slat, slon, elat, elon].every(Number.isFinite)) continue;
    verticesScanned += line.coords.length;
    const chord = haversineM(slat, slon, elat, elon);
    if (chord <= 0) continue;
    const sinuosity = path / chord;
    totalPath += path;
    totalChord += chord;
    const capped = line.coords.slice(0, maxVerticesPerSegment).map(
      (c) => [c[1], c[0]] as [number, number]
    );
    segments.push({
      lineIndex: line.lineIndex,
      pathLenM: path,
      chordLenM: chord,
      sinuosity,
      label: sinuosityLabel(sinuosity),
      vertices: line.coords.length,
      startLat: slat,
      startLon: slon,
      endLat: elat,
      endLon: elon,
      verticesLatLon: capped,
      truncated: line.coords.length > maxVerticesPerSegment,
    });
  }
  if (segments.length === 0) {
    throw new Error("sinuosityStats: every input line was degenerate (no usable vertex pairs with finite coordinates)");
  }
  return {
    segmentCount: segments.length,
    skippedLines: skipped,
    verticesScanned,
    totalPathLenM: totalPath,
    totalChordLenM: totalChord,
    aggregatedSinuosity: totalChord > 0 ? totalPath / totalChord : null,
    meanSinuosity: segments.reduce((a, s) => a + s.sinuosity, 0) / segments.length,
    segments,
  };
}

export function nearestCoastVertex(lat: number, lon: number, geojson: unknown): CoastVertexHit {
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new Error(`lat out of range: ${lat} (valid -90..90)`);
  }
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
    throw new Error(`lon out of range: ${lon} (valid -180..180)`);
  }
  const { lines } = collectLineStrings(geojson);
  let best: CoastVertexHit | null = null;
  let vertexCount = 0;
  for (const line of lines) {
    if (!Array.isArray(line.coords)) continue;
    vertexCount += line.coords.length;
    for (let i = 0; i < line.coords.length; i++) {
      const c = line.coords[i] as [number, number] | undefined;
      if (!c || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) continue;
      const vlat = c[1];
      const vlon = c[0];
      const d = haversineM(lat, lon, vlat, vlon);
      if (best === null || d < best.distanceM) {
        best = {
          distanceM: d,
          vertexLat: vlat,
          vertexLon: vlon,
          bearingFromPointDeg: bearingDeg(lat, lon, vlat, vlon),
          lineIndex: line.lineIndex,
          vertexIndex: i,
          vertexCount: 0,
          lineCount: lines.length,
        };
      }
    }
  }
  if (best === null) {
    throw new Error("nearestCoastVertex found no finite coastline vertex in the input GeoJSON");
  }
  best.vertexCount = vertexCount;
  return best;
}

// ---------------------------------------------------------------------------
// Real data fetchers (honest failure paths, verbatim errors)
// ---------------------------------------------------------------------------

function numOrNull(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export function assertLatLon(lat: number, lon: number, latName = "lat", lonName = "lon"): void {
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new Error(`${latName} out of range: ${lat} (valid -90..90)`);
  }
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
    throw new Error(`${lonName} out of range: ${lon} (valid -180..180)`);
  }
}

// Wave climate: hourly wave height, peak period, direction and sea surface
// temperature for 7 days from the Open-Meteo Marine grid, plus deterministic
// climate statistics computed on the returned series (means, max, dominant
// direction as a vector mean, 16 sector distribution, deep water wave power).
export async function fetchWaveClimate(lat: number, lon: number): Promise<WaveClimateData> {
  assertLatLon(lat, lon);
  const url =
    `${MARINE_URL}?latitude=${lat}&longitude=${lon}` +
    `&hourly=wave_height,wave_period,wave_direction,sea_surface_temperature` +
    `&forecast_days=7&timezone=GMT`;
  const raw = (await fetchJsonVerbose(url)) as {
    latitude?: number;
    longitude?: number;
    hourly?: Record<string, unknown[]>;
  };
  const h = raw.hourly ?? {};
  const times = (h.time as string[] | undefined) ?? [];
  const hs = h.wave_height ?? [];
  const tp = h.wave_period ?? [];
  const dirs = h.wave_direction ?? [];
  const sst = h.sea_surface_temperature ?? [];

  const rows: WaveClimateHourRow[] = times.map((t, i) => ({
    time: t,
    hsM: numOrNull(hs[i]),
    periodS: numOrNull(tp[i]),
    directionDeg: numOrNull(dirs[i]),
    sstC: numOrNull(sst[i]),
  }));
  if (rows.length === 0) {
    throw new Error(`open-meteo marine returned an empty hourly series for ${lat},${lon}`);
  }

  const hsVals = rows.map((r) => r.hsM).filter((v): v is number => v !== null);
  const tpVals = rows.map((r) => r.periodS).filter((v): v is number => v !== null);
  const sstVals = rows.map((r) => r.sstC).filter((v): v is number => v !== null);
  const dirVals = rows.map((r) => r.directionDeg).filter((v): v is number => v !== null);

  let maxHs: number | null = null;
  let maxHsTime: string | null = null;
  for (const r of rows) {
    if (r.hsM !== null && (maxHs === null || r.hsM > maxHs)) {
      maxHs = r.hsM;
      maxHsTime = r.time;
    }
  }

  // Vector mean direction: unit circular mean of the direction samples.
  let dominantDirection: number | null = null;
  if (dirVals.length > 0) {
    let sy = 0;
    let sx = 0;
    for (const d of dirVals) {
      sy += Math.sin((d * Math.PI) / 180);
      sx += Math.cos((d * Math.PI) / 180);
    }
    dominantDirection = ((Math.atan2(sy, sx) * 180) / Math.PI + 360) % 360;
  }

  const sectors = COMPASS16.map((label) => ({ label, count: 0 }));
  for (const d of dirVals) {
    sectors[Math.round((((d % 360) + 360) % 360) / 22.5) % 16].count += 1;
  }

  const powers = rows.map((r) => wavePowerFromPeak(r.hsM, r.periodS)).filter((v): v is number => v !== null);
  const mean = (arr: number[]): number | null => (arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
  const meanHs = mean(hsVals);

  const stats: WaveClimateStats = {
    rowCount: rows.length,
    meanHsM: meanHs,
    maxHsM: maxHs,
    maxHsTime,
    meanPeriodS: mean(tpVals),
    dominantDirectionDeg: dominantDirection,
    dominantSectorLabel: dominantDirection !== null ? compassLabel16(dominantDirection) : null,
    sectors,
    meanPowerKwPerM: mean(powers),
    maxPowerKwPerM: powers.length > 0 ? Math.max(...powers) : null,
    meanSstC: mean(sstVals),
    sstSamples: sstVals.length,
    nullCounts: {
      hs: rows.length - hsVals.length,
      period: rows.length - tpVals.length,
      direction: rows.length - dirVals.length,
      sst: rows.length - sstVals.length,
    },
  };

  return {
    lat: typeof raw.latitude === "number" ? raw.latitude : lat,
    lon: typeof raw.longitude === "number" ? raw.longitude : lon,
    rows,
    stats,
    source: "open-meteo-marine",
    attribution: OPEN_METEO_ATTRIBUTION,
    notes: [WAVE_POWER_NOTE, "Null cells mean the marine grid has no value there (open water cells differ from coastal cells); nulls are never filled."],
    fetchedAt: new Date().toISOString(),
  };
}

type StationListEntry = { id: string; name: string; lat: number; lng: number; state: string | null; tidal: boolean | null; greatlakes: boolean | null };

const globalForCoastal = globalThis as unknown as {
  geoosNoaaStations?: { list: StationListEntry[]; expires: number };
  geoosNoaaDatagetterHost?: string;
  geoosNeCoastline?: { geojson: unknown; expires: number };
};

export async function fetchTideStationList(): Promise<StationListEntry[]> {
  const cached = globalForCoastal.geoosNoaaStations;
  if (cached && cached.expires > Date.now()) return cached.list;
  const raw = (await fetchJsonVerbose(NOAA_MDAPI_STATIONS_URL)) as {
    stations?: {
      id?: string;
      name?: string;
      lat?: number;
      lng?: number;
      state?: string;
      tidal?: boolean;
      greatlakes?: boolean;
    }[];
  };
  const list: StationListEntry[] = (raw.stations ?? [])
    .filter((s) => typeof s.id === "string" && typeof s.lat === "number" && typeof s.lng === "number")
    .map((s) => ({
      id: s.id as string,
      name: typeof s.name === "string" ? s.name : s.id as string,
      lat: s.lat as number,
      lng: s.lng as number,
      state: typeof s.state === "string" ? s.state : null,
      tidal: typeof s.tidal === "boolean" ? s.tidal : null,
      greatlakes: typeof s.greatlakes === "boolean" ? s.greatlakes : null,
    }));
  if (list.length === 0) {
    throw new Error("NOAA MDAPI returned no water level stations with coordinates");
  }
  globalForCoastal.geoosNoaaStations = { list, expires: Date.now() + STATION_LIST_CACHE_TTL_MS };
  return list;
}

// Nearest NOAA CO-OPS water level stations by haversine distance. coverage is
// true only when the nearest station is within 300 km AND is tidal; a Great
// Lakes station is nearby but non-tidal, so tide predictions would be the
// wrong product and the response says so instead of quietly returning them.
export async function fetchTideStationsNear(lat: number, lon: number, count = 5): Promise<TideStationSearch> {
  assertLatLon(lat, lon);
  if (!Number.isInteger(count) || count < 1 || count > 25) {
    throw new Error(`count must be an integer between 1 and 25, got ${count}`);
  }
  const list = await fetchTideStationList();
  const hits: TideStationHit[] = list
    .map((s) => ({
      id: s.id,
      name: s.name,
      lat: s.lat,
      lon: s.lng,
      state: s.state,
      distanceM: haversineM(lat, lon, s.lat, s.lng),
      bearingDeg: bearingDeg(lat, lon, s.lat, s.lng),
      tidal: s.tidal,
      greatLakes: s.greatlakes,
    }))
    .sort((a, b) => a.distanceM - b.distanceM)
    .slice(0, count);
  const nearest = hits.length > 0 ? hits[0] : null;
  const nonTidal = nearest !== null && (nearest.greatLakes === true || nearest.tidal === false);
  const coverage = nearest !== null && nearest.distanceM <= NOAA_COVERAGE_MAX_M && !nonTidal;
  let coverageNote: string;
  if (nearest === null) {
    coverageNote = "NOAA station list was empty; no tide station context is available.";
  } else if (nonTidal) {
    coverageNote = `Nearest NOAA water level station ${nearest.name} (${nearest.id}) is ${Math.round(nearest.distanceM / 1000)} km away and is non-tidal (Great Lakes). Tide predictions do not apply there and are not returned.`;
  } else if (coverage) {
    coverageNote = `Within NOAA CO-OPS tide coverage: nearest station ${nearest.name} (${nearest.id}) is ${Math.round(nearest.distanceM / 1000)} km away.`;
  } else {
    coverageNote = `Outside NOAA CO-OPS tide coverage: nearest station ${nearest.name} (${nearest.id}) is ${Math.round(nearest.distanceM / 1000)} km away, beyond the ${NOAA_COVERAGE_MAX_M / 1000} km honesty cutoff.`;
  }
  return {
    queryLat: lat,
    queryLon: lon,
    stationsScanned: list.length,
    stations: hits,
    nearest,
    coverage,
    nonTidal,
    coverageNote,
    scopeNote: NOAA_US_ONLY_NOTE,
  };
}

function noaaDates(days: number): { beginDate: string; endDate: string } {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const fmt = (d: Date) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
  const end = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
  return { beginDate: fmt(now), endDate: fmt(end) };
}

// Tide predictions (highs and lows) from the NOAA CO-OPS datagetter, metric
// units, MLLW datum, local standard time as NOAA publishes them. Errors from
// NOAA (unknown station, bad datum for that station, rate limiting) surface
// verbatim and never produce synthetic events.
export async function fetchTidePredictions(stationId: string, days = 3): Promise<TidePredictionData> {
  if (!/^\d{4,7}$/.test(stationId)) {
    throw new Error(`stationId must be 4 to 7 digits, got ${JSON.stringify(stationId)}`);
  }
  if (!Number.isInteger(days) || days < 1 || days > 31) {
    throw new Error(`days must be an integer between 1 and 31, got ${days}`);
  }
  const { beginDate, endDate } = noaaDates(days);
  const query =
    `product=predictions&application=GEO-OS-coastal&begin_date=${beginDate}&end_date=${endDate}` +
    `&datum=MLLW&station=${stationId}&time_zone=lst&units=metric&interval=hilo&format=json`;
  const errors: string[] = [];
  let lastRaw: unknown = null;
  let hostUsed: string | null = null;
  for (const host of NOAA_DATAGETTER_HOSTS) {
    try {
      const raw = (await fetchJsonVerbose(`https://${host}/api/prod/datagetter?${query}`)) as {
        predictions?: { t?: string; v?: string | number; type?: string }[];
        error?: { message?: string };
      };
      lastRaw = raw;
      hostUsed = host;
      if (raw && raw.error && typeof raw.error.message === "string") {
        throw new Error(`NOAA CO-OPS error for station ${stationId}: ${raw.error.message}`);
      }
      globalForCoastal.geoosNoaaDatagetterHost = host;
      break;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      errors.push(`${host}: ${msg}`);
      // A verbatim NOAA application error (unknown station, bad datum) is
      // final: retrying the other host would return the same application
      // error, so stop here and surface it.
      if (msg.startsWith("NOAA CO-OPS error")) throw e;
    }
  }
  if (hostUsed === null || lastRaw === null) {
    throw new Error(`all NOAA CO-OPS datagetter hosts failed: ${errors.join(" | ")}`);
  }
  const raw = lastRaw as { predictions?: { t?: string; v?: string | number; type?: string }[] };
  const events: TideEvent[] = (raw.predictions ?? [])
    .filter((p) => typeof p.t === "string" && p.v !== undefined && p.v !== null)
    .map((p) => ({ t: p.t as string, v: Number(p.v), type: String(p.type).trim().toUpperCase() === "H" ? "H" : "L" }));
  const stats = analyzeTideEvents(events);
  return {
    stationId,
    beginDate,
    endDate,
    datum: "MLLW",
    unit: "m",
    timezone: "LST",
    host: hostUsed,
    events,
    stats,
    source: "noaa-coops",
    attribution: NOAA_ATTRIBUTION,
    notes: [TIDAL_RANGE_NOTE, "Predictions are NOAA harmonic model output in local standard time, MLLW datum, metric units."],
    fetchedAt: new Date().toISOString(),
  };
}

// Elevation sampling chain. Provider order: Open-Meteo Elevation (Copernicus
// DEM GLO-90, up to 100 points per request), then OpenTopoData SRTM 30m (land
// only, offshore samples come back null), then OpenTopoData ETOPO 1 (global
// relief including bathymetry at ~1 arc minute). Every failed attempt is kept
// verbatim in attemptErrors; the response always says which provider won.
async function fetchElevations(lats: number[], lons: number[]): Promise<ElevationProviderResult> {
  if (lats.length !== lons.length) {
    throw new Error(`elevation sampling length mismatch: ${lats.length} lats vs ${lons.length} lons`);
  }
  if (lats.length === 0 || lats.length > 100) {
    throw new Error(`elevation sampling supports 1..100 points per request, got ${lats.length}`);
  }
  const attemptErrors: string[] = [];

  // 1. Open-Meteo elevation (Copernicus DEM GLO-90).
  try {
    const url =
      `${OPEN_METEO_ELEV_URL}?latitude=${lats.map((v) => v.toFixed(6)).join(",")}` +
      `&longitude=${lons.map((v) => v.toFixed(6)).join(",")}`;
    const raw = (await fetchJsonVerbose(url)) as { elevation?: unknown[]; error?: boolean; reason?: string };
    if (raw && raw.error === true) {
      throw new Error(`open-meteo elevation error: ${typeof raw.reason === "string" ? raw.reason : "unknown reason"}`);
    }
    const elevations = (raw.elevation ?? []).map((v) => numOrNull(v));
    if (elevations.length !== lats.length) {
      throw new Error(`open-meteo elevation returned ${elevations.length} values for ${lats.length} points`);
    }
    return {
      provider: "open-meteo-elevation",
      dataset: "Copernicus DEM GLO-90",
      attribution: OPEN_METEO_ELEV_ATTRIBUTION,
      elevations,
      attemptErrors,
    };
  } catch (e) {
    attemptErrors.push(e instanceof Error ? e.message : String(e));
  }

  // 2/3. OpenTopoData datasets.
  const locations = lats.map((la, i) => `${la.toFixed(6)},${lons[i].toFixed(6)}`).join("|");
  const topoSets: { path: string; provider: ElevationProviderResult["provider"]; dataset: string; attribution: string }[] = [
    { path: "srtm30m", provider: "opentopodata-srtm30m", dataset: "NASA SRTM 30m", attribution: OPENTOPODATA_ATTRIBUTION_SRTM },
    { path: "etopo1", provider: "opentopodata-etopo1", dataset: "NOAA ETOPO 1", attribution: OPENTOPODATA_ATTRIBUTION_ETOPO },
  ];
  for (const set of topoSets) {
    try {
      const raw = (await fetchJsonVerbose(`${OPENTOPODATA_URL}/${set.path}?locations=${locations}`)) as {
        status?: string;
        error?: unknown;
        results?: { elevation?: number | null }[];
      };
      if (raw && typeof raw.status === "string" && raw.status !== "OK") {
        throw new Error(`opentopodata ${set.path} status ${raw.status}`);
      }
      const results = raw.results ?? [];
      if (results.length !== lats.length) {
        throw new Error(`opentopodata ${set.path} returned ${results.length} rows for ${lats.length} points`);
      }
      return {
        provider: set.provider,
        dataset: set.dataset,
        attribution: set.attribution,
        elevations: results.map((r) => numOrNull(r.elevation)),
        attemptErrors,
      };
    } catch (e) {
      attemptErrors.push(e instanceof Error ? e.message : String(e));
    }
  }
  throw new Error(`all elevation providers failed: ${attemptErrors.join(" | ")}`);
}

export async function fetchPointElevation(lat: number, lon: number): Promise<{
  lat: number;
  lon: number;
  elevationM: number | null;
  provider: ElevationProviderResult["provider"];
  dataset: string;
  attribution: string;
  attemptErrors: string[];
  fetchedAt: string;
}> {
  assertLatLon(lat, lon);
  const res = await fetchElevations([lat], [lon]);
  return {
    lat,
    lon,
    elevationM: res.elevations[0],
    provider: res.provider,
    dataset: res.dataset,
    attribution: res.attribution,
    attemptErrors: res.attemptErrors,
    fetchedAt: new Date().toISOString(),
  };
}

// Beach transect: samples a straight line from the seaward start to the
// landward end on real DEM elevations and computes the least squares beach
// face slope plus profile summary statistics. Nulls (water pixels on a land
// DEM) are excluded from the regression, never zero filled.
export async function fetchTransectProfile(
  startLat: number,
  startLon: number,
  endLat: number,
  endLon: number,
  samples = 12
): Promise<TransectData> {
  const pts = sampleTransectPoints(startLat, startLon, endLat, endLon, samples);
  const elev = await fetchElevations(
    pts.map((p) => p.lat),
    pts.map((p) => p.lon)
  );
  const metrics = transectMetrics(
    pts.map((p) => p.distM),
    elev.elevations
  );
  const providerNote =
    elev.provider === "opentopodata-etopo1"
      ? "ETOPO 1 resolution is about 1 arc minute; slope is a regional profile gradient, not a survey grade beach face slope."
      : elev.provider === "opentopodata-srtm30m"
        ? "SRTM 30m covers land only; offshore samples have no value and are excluded from the slope regression."
        : "Copernicus DEM GLO-90 is a 90 m surface; offshore samples may have no value and are excluded from the slope regression.";
  return {
    startLat,
    startLon,
    endLat,
    endLon,
    sampleCount: pts.length,
    provider: elev.provider,
    dataset: elev.dataset,
    attribution: elev.attribution,
    attemptErrors: elev.attemptErrors,
    samples: pts.map((p, i) => ({ lat: p.lat, lon: p.lon, distM: p.distM, elevationM: elev.elevations[i] })),
    metrics,
    note: `${TRANSECT_DEM_NOTE} ${providerNote}`,
    fetchedAt: new Date().toISOString(),
  };
}

export type CoastlineIndex = {
  geojson: unknown;
  source: string;
  attribution: string;
  fetchedAt: string;
};

// Natural Earth 1:50m coastline, fetched once per server instance and cached
// in process memory for 24 h (the file is 1.6 MB and versioned upstream).
export async function fetchCoastlineIndex(): Promise<CoastlineIndex> {
  const cached = globalForCoastal.geoosNeCoastline;
  if (cached && cached.expires > Date.now() && cached.geojson) {
    return {
      geojson: cached.geojson,
      source: "natural-earth-50m",
      attribution: NATURAL_EARTH_ATTRIBUTION,
      fetchedAt: "cached",
    };
  }
  const geojson = (await fetchJsonVerbose(NATURAL_EARTH_COASTLINE_URL)) as { type?: string };
  if (!geojson || geojson.type !== "FeatureCollection") {
    throw new Error(`Natural Earth coastline fetch did not return a FeatureCollection (got type ${String(geojson?.type)})`);
  }
  globalForCoastal.geoosNeCoastline = { geojson, expires: Date.now() + COASTLINE_CACHE_TTL_MS };
  return {
    geojson,
    source: "natural-earth-50m",
    attribution: NATURAL_EARTH_ATTRIBUTION,
    fetchedAt: new Date().toISOString(),
  };
}

export async function fetchNearestCoast(lat: number, lon: number): Promise<CoastVertexHit & { source: string; attribution: string; scaleNote: string; fetchedAt: string }> {
  assertLatLon(lat, lon);
  const coast = await fetchCoastlineIndex();
  const hit = nearestCoastVertex(lat, lon, coast.geojson);
  return {
    ...hit,
    source: coast.source,
    attribution: coast.attribution,
    scaleNote: NATURAL_EARTH_SCALE_NOTE,
    fetchedAt: coast.fetchedAt === "cached" ? new Date().toISOString() : coast.fetchedAt,
  };
}

// Shoreline sinuosity near a point: takes the subset of Natural Earth 1:50m
// coastline lines that pass within radiusDeg of the query point, computes
// per-line sinuosity on the real vertices, and returns each segment's vertices
// so any consumer can recompute the numbers fetch-back style.
export async function fetchShorelineSinuosity(
  lat: number,
  lon: number,
  radiusDeg = 1.0,
  maxSegments = 12,
  maxVerticesPerSegment = 20000
): Promise<{
  queryLat: number;
  queryLon: number;
  radiusDeg: number;
  source: string;
  attribution: string;
  report: SinuosityReport;
  note: string;
  fetchedAt: string;
}> {
  assertLatLon(lat, lon);
  if (!Number.isFinite(radiusDeg) || radiusDeg <= 0 || radiusDeg > 5) {
    throw new Error(`radiusDeg must be between 0 and 5 degrees, got ${radiusDeg}`);
  }
  const coast = await fetchCoastlineIndex();
  const { lines } = collectLineStrings(coast.geojson);
  const candidates: { lineIndex: number; minDistM: number; coords: LineCoords }[] = [];
  for (const line of lines) {
    if (!Array.isArray(line.coords) || line.coords.length < 2) continue;
    let minDist = Infinity;
    for (const c of line.coords) {
      if (!Number.isFinite(c[0]) || !Number.isFinite(c[1])) continue;
      if (Math.abs(c[1] - lat) > radiusDeg || Math.abs(c[0] - lon) > radiusDeg) continue;
      const d = haversineM(lat, lon, c[1], c[0]);
      if (d < minDist) minDist = d;
    }
    if (Number.isFinite(minDist)) candidates.push({ lineIndex: line.lineIndex, minDistM: minDist, coords: line.coords });
  }
  candidates.sort((a, b) => a.minDistM - b.minDistM);
  const picked = candidates.slice(0, maxSegments);
  if (picked.length === 0) {
    throw new Error(`no Natural Earth 1:50m coastline line passes within ${radiusDeg} deg of ${lat},${lon}`);
  }
  const subset = {
    type: "FeatureCollection",
    features: picked.map((p) => ({
      type: "Feature",
      properties: { lineIndex: p.lineIndex, minDistanceToQueryM: Math.round(p.minDistM) },
      geometry: { type: "LineString", coordinates: p.coords },
    })),
  };
  const report = sinuosityStats(subset, maxVerticesPerSegment);
  return {
    queryLat: lat,
    queryLon: lon,
    radiusDeg,
    source: coast.source,
    attribution: coast.attribution,
    report,
    note:
      "Natural Earth 1:50m lines are pre-split at junctions, so each segment is one source arc; per-arc sinuosity is the honest metric at this scale. Segment vertices are returned for independent recomputation.",
    fetchedAt: coast.fetchedAt === "cached" ? new Date().toISOString() : coast.fetchedAt,
  };
}

// Coastal vulnerability prototype assembled from real fetched values: point
// elevation rank, mean wave height rank, and (when NOAA coverage exists) the
// predicted tidal range rank. Missing variables stay null and the geometric
// mean runs over the variables that exist; the note says exactly that.
export async function fetchCoastalVulnerabilityIndex(
  lat: number,
  lon: number,
  days = 3
): Promise<CviResult & { lat: number; lon: number; fetchedAt: string; attribution: string; sources: string[] }> {
  assertLatLon(lat, lon);
  if (!Number.isInteger(days) || days < 1 || days > 31) {
    throw new Error(`days must be an integer between 1 and 31, got ${days}`);
  }
  const sources: string[] = [];
  const variables: CviVariable[] = [];

  const elev = await fetchPointElevation(lat, lon);
  sources.push(elev.provider);
  variables.push({
    name: "elevation",
    value: elev.elevationM,
    rank: rankElevationM(elev.elevationM),
    rankSource: `${elev.provider} (${elev.dataset})`,
  });

  const wave = await fetchWaveClimate(lat, lon);
  sources.push(wave.source);
  variables.push({
    name: "wave exposure",
    value: wave.stats.meanHsM,
    rank: rankWaveExposureM(wave.stats.meanHsM),
    rankSource: "open-meteo-marine mean Hs over 7 days",
  });

  let tidalRangeM: number | null = null;
  let tidalRankSource = "not available: outside NOAA CO-OPS coverage";
  let tidalRank: number | null = null;
  try {
    const near = await fetchTideStationsNear(lat, lon);
    if (near.coverage && near.nearest) {
      const preds = await fetchTidePredictions(near.nearest.id, days);
      tidalRangeM = preds.stats.rangeM;
      tidalRank = rankTidalRangeM(tidalRangeM);
      tidalRankSource = `NOAA CO-OPS predictions for station ${near.nearest.id} (${near.nearest.name}) over ${days} days`;
    } else {
      tidalRankSource = `not available: ${near.coverageNote}`;
    }
  } catch (e) {
    tidalRankSource = `not available: ${e instanceof Error ? e.message : String(e)}`;
  }
  variables.push({ name: "tidal range", value: tidalRangeM, rank: tidalRank, rankSource: tidalRankSource });

  const ranks = variables.map((v) => v.rank);
  const base = computeCVI(ranks);
  return {
    ...base,
    variables: variables.map((v) => ({ ...v })),
    lat,
    lon,
    fetchedAt: new Date().toISOString(),
    attribution: `${OPEN_METEO_ATTRIBUTION}; ${NOAA_ATTRIBUTION}; ${OPENTOPODATA_ATTRIBUTION_SRTM}`,
    sources,
  };
}

export const COASTAL_TOOLS = [
  "waveclimate",
  "tides",
  "transect",
  "elevation",
  "cvi",
  "coastdist",
  "sinuosity",
  "brief",
] as const;

export type CoastalTool = (typeof COASTAL_TOOLS)[number];
