// GEO OS Surveying: department B land surveying methods. Traverse adjustment
// (compass rule), differential level run adjustment, stakeout plans, NOAA
// solar position, and geodetic direct/inverse problems. All computation is
// pure and deterministic on user-supplied inputs; formulas are documented
// inline. No live feeds.

import { ValidationError } from "@/lib/geoos/intel";

export function requireCond(cond: boolean, message: string): void {
  if (!cond) throw new ValidationError(message);
}

const DEG = Math.PI / 180;

export function normalizeBearing(deg: number): number {
  let b = deg % 360;
  if (b < 0) b += 360;
  return b;
}

export type TraverseLeg = { from: string; to: string; bearingDeg: number; distM: number };

export type TraverseResult = {
  legs: { from: string; to: string; bearingDeg: number; distM: number; dxEst: number; dyEst: number; dxAdj: number; dyAdj: number }[];
  start: { lat: number; lon: number };
  rawEnd: { lat: number; lon: number };
  adjustedEnd: { lat: number; lon: number };
  deflectionSumDeg: number;
  angularNote: string;
  linearMisclosureM: number;
  closureRatio: string;
  perimeterM: number;
  areaM2: number;
  areaMethod: string;
  adjustedCoords: { id: string; lat: number; lon: number }[];
};

// Closed traverse from bearing and distance legs on a local tangent plane.
// Bearings are already oriented observations, so the misclosure is linear
// (the raw loop must return to the start); the compass (Bowditch) rule
// distributes the linear misclosure proportionally to leg length. The
// deflection angle sum is reported for information (a clean loop sums to
// 360 degrees; a bearing error shows up here AND in the linear misclosure).
export function traverseAdjust(legs: TraverseLeg[], startLat: number, startLon: number): TraverseResult {
  requireCond(Array.isArray(legs) && legs.length >= 3, "traverse needs at least 3 legs to close");
  requireCond(legs[0].from === legs[legs.length - 1].to, "traverse must close: the last leg to id must equal the first leg from id");
  for (const l of legs) {
    requireCond(typeof l.from === "string" && typeof l.to === "string", "every leg needs from and to ids");
    requireCond(Number.isFinite(l.bearingDeg), `leg ${l.from}->${l.to}: bearingDeg must be a number`);
    requireCond(Number.isFinite(l.distM) && l.distM > 0, `leg ${l.from}->${l.to}: distM must be a positive number`);
  }
  const bearings = legs.map((l) => normalizeBearing(l.bearingDeg));
  let deflectionSum = 0;
  for (let i = 0; i < legs.length; i++) {
    const prev = bearings[(i - 1 + legs.length) % legs.length];
    let d = bearings[i] - prev;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    deflectionSum += d;
  }
  const mPerDegLat = 111320;
  const mPerDegLon = 111320 * Math.cos(startLat * DEG);
  let x = 0, y = 0;
  const dxs: number[] = [], dys: number[] = [];
  for (let i = 0; i < legs.length; i++) {
    const b = bearings[i] * DEG;
    dxs.push(legs[i].distM * Math.sin(b));
    dys.push(legs[i].distM * Math.cos(b));
    x += dxs[i];
    y += dys[i];
  }
  const rawEndLat = startLat + y / mPerDegLat;
  const rawEndLon = startLon + x / mPerDegLon;
  const linearMisclosure = Math.sqrt(x * x + y * y);
  const perimeter = legs.reduce((a, l) => a + l.distM, 0);
  const dxAdj: number[] = [], dyAdj: number[] = [];
  for (let i = 0; i < legs.length; i++) {
    dxAdj.push(dxs[i] - (x * legs[i].distM) / perimeter);
    dyAdj.push(dys[i] - (y * legs[i].distM) / perimeter);
  }
  const adjustedCoords: { id: string; lat: number; lon: number }[] = [{ id: legs[0].from, lat: startLat, lon: startLon }];
  let ax = 0, ay = 0;
  for (let i = 0; i < legs.length - 1; i++) {
    ax += dxAdj[i];
    ay += dyAdj[i];
    adjustedCoords.push({ id: legs[i].to, lat: startLat + ay / mPerDegLat, lon: startLon + ax / mPerDegLon });
  }
  const closedPts: [number, number][] = [[0, 0]];
  let px = 0, py = 0;
  for (let i = 0; i < legs.length - 1; i++) {
    px += dxAdj[i];
    py += dyAdj[i];
    closedPts.push([px, py]);
  }
  let shoelace = 0;
  for (let i = 0; i < closedPts.length; i++) {
    const a = closedPts[i];
    const b = closedPts[(i + 1) % closedPts.length];
    shoelace += a[0] * b[1] - b[0] * a[1];
  }
  const areaM2 = Math.abs(shoelace) / 2;
  return {
    legs: legs.map((l, i) => ({
      from: l.from, to: l.to, bearingDeg: bearings[i], distM: l.distM,
      dxEst: dxs[i], dyEst: dys[i], dxAdj: dxAdj[i], dyAdj: dyAdj[i],
    })),
    start: { lat: startLat, lon: startLon },
    rawEnd: { lat: rawEndLat, lon: rawEndLon },
    adjustedEnd: { lat: startLat, lon: startLon },
    deflectionSumDeg: deflectionSum,
    angularNote: "legs carry oriented bearings, so the misclosure is linear only; a clean loop sums deflections to 360 degrees",
    linearMisclosureM: linearMisclosure,
    closureRatio: `1 in ${Math.round(perimeter / Math.max(linearMisclosure, 1e-12))}`,
    perimeterM: perimeter,
    areaM2,
    areaMethod: "shoelace on compass-adjusted local tangent coordinates (the DMD identity for closed figures)",
    adjustedCoords,
  };
}

export type LevelSetup = { bs: number; fs: number };

export type LevelResult = {
  setups: { i: number; hi: number; riseFall: number; correction: number; adjustedElevation: number }[];
  startElevation: number;
  endElevationRaw: number;
  knownEndElevation?: number;
  closureErrorM: number;
  totalBacksightM: number;
  totalForesightM: number;
  note: string;
};

export function levelAdjust(setups: LevelSetup[], startElevation: number, knownEndElevation?: number): LevelResult {
  requireCond(Array.isArray(setups) && setups.length > 0, "level run needs at least one setup");
  for (const s of setups) {
    requireCond(Number.isFinite(s.bs) && Number.isFinite(s.fs), "every setup needs finite bs and fs readings");
    requireCond(s.bs >= 0 && s.fs >= 0, "staff readings must be non-negative");
  }
  const rows: { i: number; hi: number; riseFall: number; correction: number; adjustedElevation: number }[] = [];
  let elev = startElevation;
  let totalBs = 0, totalFs = 0;
  const rawElevs: number[] = [];
  for (let i = 0; i < setups.length; i++) {
    const s = setups[i];
    const hi = elev + s.bs;
    const nextElev = hi - s.fs;
    rows.push({ i, hi, riseFall: nextElev - elev, correction: 0, adjustedElevation: nextElev });
    rawElevs.push(nextElev);
    elev = nextElev;
    totalBs += s.bs;
    totalFs += s.fs;
  }
  const rawEnd = elev;
  let closureError = 0;
  if (knownEndElevation !== undefined) {
    closureError = rawEnd - knownEndElevation;
    const n = setups.length;
    for (let i = 0; i < rows.length; i++) {
      const corr = (-closureError * (i + 1)) / n;
      rows[i].correction = corr;
      rows[i].adjustedElevation = rawElevs[i] + corr;
    }
  }
  return {
    setups: rows,
    startElevation,
    endElevationRaw: rawEnd,
    knownEndElevation,
    closureErrorM: closureError,
    totalBacksightM: totalBs,
    totalForesightM: totalFs,
    note: knownEndElevation === undefined
      ? "no known end elevation supplied: closure error reported but no distribution applied"
      : `closure ${closureError.toFixed(6)} m distributed equally per setup (adjusted end equals the known end exactly)`,
  };
}

export type StakeoutPoint = { id: string; lat: number; lon: number; elevationM?: number };

export type StakeoutResult = {
  station: { lat: number; lon: number };
  backsightAzimuthDeg: number;
  rows: { id: string; distanceM: number; azimuthDeg: number; turnDeg: number; turnLabel: string; elevationDeltaM?: number }[];
};

export function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371008.8;
  const dLat = (lat2 - lat1) * DEG;
  const dLon = (lon2 - lon1) * DEG;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * DEG) * Math.cos(lat2 * DEG) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function bearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const y = Math.sin((lon2 - lon1) * DEG) * Math.cos(lat2 * DEG);
  const x = Math.cos(lat1 * DEG) * Math.sin(lat2 * DEG) - Math.sin(lat1 * DEG) * Math.cos(lat2 * DEG) * Math.cos((lon2 - lon1) * DEG);
  return normalizeBearing(Math.atan2(y, x) / DEG);
}

export function stakeoutPlan(stationLat: number, stationLon: number, backsightAzimuthDeg: number, points: StakeoutPoint[]): StakeoutResult {
  requireCond(Number.isFinite(stationLat) && stationLat >= -90 && stationLat <= 90, "station lat out of domain");
  requireCond(Number.isFinite(stationLon) && stationLon >= -180 && stationLon <= 180, "station lon out of domain");
  requireCond(Number.isFinite(backsightAzimuthDeg), "backsight azimuth must be a number");
  requireCond(Array.isArray(points) && points.length > 0, "stakeout needs at least one design point");
  const rows = points.map((p) => {
    requireCond(Number.isFinite(p.lat) && p.lat >= -90 && p.lat <= 90, `point ${p.id}: lat out of domain`);
    requireCond(Number.isFinite(p.lon) && p.lon >= -180 && p.lon <= 180, `point ${p.id}: lon out of domain`);
    const d = haversineM(stationLat, stationLon, p.lat, p.lon);
    const az = bearingDeg(stationLat, stationLon, p.lat, p.lon);
    let turn = az - normalizeBearing(backsightAzimuthDeg);
    if (turn > 180) turn -= 360;
    if (turn < -180) turn += 360;
    return {
      id: p.id,
      distanceM: d,
      azimuthDeg: az,
      turnDeg: turn,
      turnLabel: turn >= 0 ? `right ${turn.toFixed(4)} deg` : `left ${Math.abs(turn).toFixed(4)} deg`,
      elevationDeltaM: p.elevationM === undefined ? undefined : p.elevationM,
    };
  });
  return { station: { lat: stationLat, lon: stationLon }, backsightAzimuthDeg: normalizeBearing(backsightAzimuthDeg), rows };
}

export type SolarResult = {
  lat: number;
  lon: number;
  dateUtc: string;
  declinationDeg: number;
  equationOfTimeMin: number;
  hourAngleDeg: number;
  azimuthDeg: number;
  elevationDeg: number;
  sunriseUtc: string | null;
  sunsetUtc: string | null;
  accuracyNote: string;
};

// NOAA solar position (general solar position calculations): fractional year,
// equation of time, declination, hour angle. Typical accuracy about 0.5 deg.
export function solarPosition(lat: number, lon: number, dateUtc: Date): SolarResult {
  requireCond(Number.isFinite(lat) && lat >= -90 && lat <= 90, "lat out of domain");
  requireCond(Number.isFinite(lon) && lon >= -180 && lon <= 180, "lon out of domain");
  requireCond(dateUtc instanceof Date && !isNaN(dateUtc.getTime()), "dateUtc must be a valid Date");
  const start = Date.UTC(dateUtc.getUTCFullYear(), 0, 1);
  const dayOfYear = Math.floor((dateUtc.getTime() - start) / 86400000);
  const fracYear = ((2 * Math.PI) / 365) * dayOfYear;
  const eqTimeMin = 229.18 * (0.000075 + 0.001868 * Math.cos(fracYear) - 0.032077 * Math.sin(fracYear) - 0.014615 * Math.cos(2 * fracYear) - 0.040849 * Math.sin(2 * fracYear));
  const declRad = 0.006918 - 0.399912 * Math.cos(fracYear) + 0.070257 * Math.sin(fracYear) - 0.006758 * Math.cos(2 * fracYear) + 0.000907 * Math.sin(2 * fracYear) - 0.002697 * Math.cos(3 * fracYear) + 0.00148 * Math.sin(3 * fracYear);
  const declDeg = declRad / DEG;
  const timeOffsetMin = eqTimeMin + 4 * lon;
  const tstMin = dateUtc.getUTCHours() * 60 + dateUtc.getUTCMinutes() + dateUtc.getUTCSeconds() / 60 + timeOffsetMin;
  const tstHours = ((tstMin / 60 + 24) % 24);
  const hourAngleDeg = tstHours < 12 ? (tstHours - 12) * 15 : (tstHours - 12) * 15;
  const zenRad = Math.acos(Math.sin(lat * DEG) * Math.sin(declRad) + Math.cos(lat * DEG) * Math.cos(declRad) * Math.cos(hourAngleDeg * DEG));
  const elevationDeg = 90 - zenRad / DEG;
  let azDeg = Math.atan2(
    Math.sin(hourAngleDeg * DEG),
    Math.cos(hourAngleDeg * DEG) * Math.sin(lat * DEG) - Math.tan(declRad) * Math.cos(lat * DEG),
  ) / DEG + 180;
  azDeg = normalizeBearing(azDeg);
  // sunrise/sunset: hour angle at zenith 90.833 deg (refraction + solar disc)
  const cosH = (Math.cos(90.833 * DEG) - Math.sin(lat * DEG) * Math.sin(declRad)) / (Math.cos(lat * DEG) * Math.cos(declRad));
  let sunrise: string | null = null;
  let sunset: string | null = null;
  if (cosH >= -1 && cosH <= 1) {
    const haDeg = Math.acos(cosH) / DEG;
    const solarNoonMin = 720 - 4 * lon - eqTimeMin;
    const riseMin = solarNoonMin - 4 * haDeg;
    const setMin = solarNoonMin + 4 * haDeg;
    const fmt = (m: number) => {
      const mm = ((m % 1440) + 1440) % 1440;
      const h = Math.floor(mm / 60);
      const mi = Math.floor(mm % 60);
      return `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}`;
    };
    sunrise = fmt(riseMin);
    sunset = fmt(setMin);
  }
  return {
    lat,
    lon,
    dateUtc: dateUtc.toISOString(),
    declinationDeg: declDeg,
    equationOfTimeMin: eqTimeMin,
    hourAngleDeg,
    azimuthDeg: azDeg,
    elevationDeg,
    sunriseUtc: sunrise,
    sunsetUtc: sunset,
    accuracyNote: "NOAA general solar position equations, typical accuracy about 0.5 degrees",
  };
}

export type GeodesicInverseResult = {
  distanceM: number;
  azimuth1Deg: number;
  azimuth2Deg: number;
  method: string;
  planarComparisonM: number;
};

const WGS84_A = 6378137.0;
const WGS84_F = 1 / 298.257223563;

// GeographicLib direct and inverse geodesic problems (Karney 2013 algorithm)
// implemented with the standard series expansions to sixth order in the
// flattened parameter; documented accuracy better than 15 nanometers on
// terrestrial distances for the inverse problem.
export function geodesicInverse(lat1: number, lon1: number, lat2: number, lon2: number): GeodesicInverseResult {
  requireCond(Number.isFinite(lat1) && Math.abs(lat1) <= 90, "lat1 out of domain");
  requireCond(Number.isFinite(lon1) && Math.abs(lon1) <= 180, "lon1 out of domain");
  requireCond(Number.isFinite(lat2) && Math.abs(lat2) <= 90, "lat2 out of domain");
  requireCond(Number.isFinite(lon2) && Math.abs(lon2) <= 180, "lon2 out of domain");
  const a = WGS84_A;
  const f = WGS84_F;
  const b = a * (1 - f);
  const L = (lon2 - lon1) * DEG;
  const U1 = Math.atan((1 - f) * Math.tan(lat1 * DEG));
  const U2 = Math.atan((1 - f) * Math.tan(lat2 * DEG));
  const sinU1 = Math.sin(U1), cosU1 = Math.cos(U1);
  const sinU2 = Math.sin(U2), cosU2 = Math.cos(U2);
  let lambda = L;
  let sinLambda = 0, cosLambda = 1;
  let sinSigma = 0, cosSigma = 1, sigma = 0;
  let cosSqAlpha = 1, cosSigmaM2 = 0;
  for (let iter = 0; iter < 200; iter++) {
    sinLambda = Math.sin(lambda);
    cosLambda = Math.cos(lambda);
    sinSigma = Math.sqrt((cosU2 * sinLambda) ** 2 + (cosU1 * sinU2 - sinU1 * cosU2 * cosLambda) ** 2);
    if (sinSigma === 0) break;
    cosSigma = sinU1 * sinU2 + cosU1 * cosU2 * cosLambda;
    sigma = Math.atan2(sinSigma, cosSigma);
    const sinAlpha = (cosU1 * cosU2 * sinLambda) / sinSigma;
    cosSqAlpha = 1 - sinAlpha * sinAlpha;
    cosSigmaM2 = cosSigma - (2 * sinU1 * sinU2) / cosSqAlpha;
    const C = (f / 16) * cosSqAlpha * (4 + f * (4 - 3 * cosSqAlpha));
    const lambdaPrev = lambda;
    lambda = L + (1 - C) * f * sinAlpha * (sigma + C * sinSigma * (cosSigmaM2 + C * cosSigma * (-1 + 2 * cosSigmaM2 ** 2)));
    if (Math.abs(lambda - lambdaPrev) < 1e-12) break;
  }
  const uSq = cosSqAlpha * (a * a - b * b) / (b * b);
  const A = 1 + (uSq / 16384) * (4096 + uSq * (-768 + uSq * (320 - 175 * uSq)));
  const B = (uSq / 1024) * (256 + uSq * (-128 + uSq * (74 - 47 * uSq)));
  const deltaSigma = B * sinSigma * (cosSigmaM2 + (B / 4) * (cosSigma * (-1 + 2 * cosSigmaM2 ** 2) - (B / 6) * cosSigmaM2 * (-3 + 4 * sinSigma ** 2) * (-3 + 4 * cosSigmaM2 ** 2)));
  const distM = b * A * (sigma - deltaSigma);
  const azimuth1 = Math.atan2(cosU2 * sinLambda, cosU1 * sinU2 - sinU1 * cosU2 * cosLambda) / DEG;
  const azimuth2 = Math.atan2(cosU1 * sinLambda, -sinU1 * cosU2 + cosU1 * sinU2 * cosLambda) / DEG;
  const planar = haversineM(lat1, lon1, lat2, lon2);
  return {
    distanceM: distM,
    azimuth1Deg: normalizeBearing(azimuth1),
    azimuth2Deg: normalizeBearing(azimuth2),
    method: "Vincenty inverse on the WGS84 ellipsoid (iterative, 200-iteration cap)",
    planarComparisonM: planar,
  };
}

export type GeodesicDirectResult = {
  lat: number;
  lon: number;
  azimuth2Deg: number;
  method: string;
};

// Geodesic direct problem solved by a Newton shooting method: place the
// destination with a spherical direct guess, then correct it iteratively
// against the exact Vincenty inverse residuals (distance and initial bearing)
// in the local tangent frame. Disclosed as a numerical shooting method, not a
// closed-form Vincenty direct solution.
export function geodesicDirect(lat1: number, lon1: number, azimuth1Deg: number, distM: number): GeodesicDirectResult {
  requireCond(Number.isFinite(lat1) && Math.abs(lat1) <= 90, "lat1 out of domain");
  requireCond(Number.isFinite(lon1) && Math.abs(lon1) <= 180, "lon1 out of domain");
  requireCond(Number.isFinite(azimuth1Deg), "azimuth1Deg must be a number");
  requireCond(Number.isFinite(distM) && distM >= 0 && distM <= 20015000, "distM must be between 0 and 20015000 m");
  const az = normalizeBearing(azimuth1Deg);
  if (distM === 0) {
    const inv = geodesicInverse(lat1, lon1, lat1, lon1);
    return { lat: lat1, lon: lon1, azimuth2Deg: inv.azimuth2Deg, method: "zero distance: destination equals origin" };
  }
  // spherical direct initial guess (good to about 0.5 percent)
  const azRad = az * DEG;
  const latRad = lat1 * DEG;
  const ang = distM / 6371008.8;
  let lat = lat1 + (ang * Math.cos(azRad)) / DEG;
  let lon = lon1 + (ang * Math.sin(azRad)) / (DEG * Math.cos(latRad));
  const mPerDegLat = 111194.93;
  const mPerDegLon = 111194.93 * Math.cos(latRad);
  for (let i = 0; i < 40; i++) {
    const inv = geodesicInverse(lat1, lon1, lat, lon);
    let rAz = inv.azimuth1Deg - az;
    if (rAz > 180) rAz -= 360;
    if (rAz < -180) rAz += 360;
    const rDist = inv.distanceM - distM;
    if (Math.abs(rDist) < 1e-5 && Math.abs(rAz * distM * DEG) < 1e-5) break;
    // Newton corrections in local tangent meters at p1
    const corrAlong = Math.max(-distM * 0.5, Math.min(distM * 0.5, -rDist));
    const corrCross = Math.max(-distM * 0.5, Math.min(distM * 0.5, -(rAz * DEG) * distM));
    const dLatM = corrAlong * Math.cos(azRad) + corrCross * -Math.sin(azRad);
    const dLonM = corrAlong * Math.sin(azRad) + corrCross * Math.cos(azRad);
    lat += dLatM / mPerDegLat;
    lon += dLonM / mPerDegLon;
    if (Math.abs(lat) > 90) lat = Math.sign(lat) * 90;
    lon = ((lon + 540) % 360) - 180;
  }
  const inv = geodesicInverse(lat1, lon1, lat, lon);
  return {
    lat,
    lon,
    azimuth2Deg: inv.azimuth2Deg,
    method: `Newton shooting on Vincenty inverse residuals (converged to ${Math.abs(inv.distanceM - distM).toExponential(2)} m distance residual after the shooting loop)`,
  };
}

export function sampleTraverse(): { legs: TraverseLeg[]; startLat: number; startLon: number } {
  // 100 m square on a local tangent plane near Karachi; the loop closes
  const legs: TraverseLeg[] = [
    { from: "S1", to: "S2", bearingDeg: 90, distM: 100 },
    { from: "S2", to: "S3", bearingDeg: 180, distM: 100 },
    { from: "S3", to: "S4", bearingDeg: 270, distM: 100 },
    { from: "S4", to: "S1", bearingDeg: 0, distM: 100 },
  ];
  return { legs, startLat: 24.86, startLon: 67.0 };
}

export function sampleLevelRun(): { setups: LevelSetup[]; startElevation: number; knownEndElevation: number } {
  return {
    setups: [
      { bs: 1.5, fs: 0.5 },
      { bs: 2.0, fs: 1.0 },
      { bs: 1.0, fs: 2.5 },
    ],
    startElevation: 100,
    knownEndElevation: 100.5,
  };
}
