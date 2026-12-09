import proj4 from "proj4";

// GEO-OS CRS service (Phase 1 shared core). A constrained registry that grows
// by explicit definitions with stated provenance, never by silent guessing.
// Axis convention: projected CRS are x=easting, y=northing; geographic CRS are
// x=longitude, y=latitude. This mirrors proj4 and keeps transforms predictable.

export interface CrsDefinition {
  code: string;
  name: string;
  units: "degree" | "metre";
  proj4Def: string;
  origin: string;
}

export const CRS_REGISTRY: Record<string, CrsDefinition> = {
  "EPSG:4326": {
    code: "EPSG:4326",
    name: "WGS 84 (geographic, lon lat degrees)",
    units: "degree",
    proj4Def: "+proj=longlat +datum=WGS84 +no_defs",
    origin: "EPSG registry definition expressed via proj4",
  },
  "EPSG:3857": {
    code: "EPSG:3857",
    name: "WGS 84 / Web Mercator",
    units: "metre",
    proj4Def:
      "+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +no_defs",
    origin: "EPSG registry definition expressed via proj4",
  },
  "EPSG:32642": {
    code: "EPSG:32642",
    name: "WGS 84 / UTM zone 42N",
    units: "metre",
    proj4Def: "+proj=utm +zone=42 +datum=WGS84 +units=m +no_defs",
    origin: "EPSG registry definition expressed via proj4",
  },
  "EPSG:32643": {
    code: "EPSG:32643",
    name: "WGS 84 / UTM zone 43N",
    units: "metre",
    proj4Def: "+proj=utm +zone=43 +datum=WGS84 +units=m +no_defs",
    origin: "EPSG registry definition expressed via proj4",
  },
};

export class CrsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CrsError";
  }
}

export function getCrs(code: string): CrsDefinition {
  const def = CRS_REGISTRY[code];
  if (!def) {
    const available = Object.keys(CRS_REGISTRY).join(", ");
    throw new CrsError(
      `Unknown CRS code "${code}". Registered codes: ${available}. New codes are added explicitly with their EPSG definition, never guessed.`,
    );
  }
  return def;
}

export interface TransformResult {
  from: string;
  to: string;
  points: [number, number][];
  roundTripMaxError: number;
  roundTripUnits: "degree" | "metre";
}

function roundTripError(fromCode: string, toCode: string, points: [number, number][]): number {
  const from = getCrs(fromCode);
  const to = getCrs(toCode);
  let maxErr = 0;
  for (const p of points) {
    let fwd: [number, number];
    let back: [number, number];
    try {
      fwd = proj4(from.proj4Def, to.proj4Def, p) as [number, number];
      back = proj4(to.proj4Def, from.proj4Def, fwd) as [number, number];
    } catch (err) {
      throw new CrsError(
        `proj4 failed to transform ${JSON.stringify(p)} from ${fromCode} to ${toCode}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
    const dx = back[0] - p[0];
    const dy = back[1] - p[1];
    const err = Math.sqrt(dx * dx + dy * dy);
    if (err > maxErr) maxErr = err;
  }
  return maxErr;
}

export function transformPoints(
  fromCode: string,
  toCode: string,
  points: [number, number][],
): TransformResult {
  const from = getCrs(fromCode);
  const to = getCrs(toCode);
  if (points.length === 0) {
    throw new CrsError("points array must contain at least one [x, y] pair");
  }
  for (const p of points) {
    if (
      !Array.isArray(p) ||
      p.length !== 2 ||
      !Number.isFinite(p[0]) ||
      !Number.isFinite(p[1])
    ) {
      throw new CrsError(
        `invalid point ${JSON.stringify(p)}: expected a finite [x, y] array of two numbers`,
      );
    }
    if (from.units === "degree") {
      if (p[0] < -180 || p[0] > 180 || p[1] < -90 || p[1] > 90) {
        throw new CrsError(
          `point ${JSON.stringify(p)} is outside the valid lon lat range for ${fromCode} (lon -180..180, lat -90..90)`,
        );
      }
    }
  }
  const out = points.map(
    (p) => proj4(from.proj4Def, to.proj4Def, p) as [number, number],
  );
  return {
    from: from.code,
    to: to.code,
    points: out,
    roundTripMaxError: roundTripError(fromCode, toCode, points),
    roundTripUnits: from.units,
  };
}

// Known-answer checks use only documented constants and self consistency:
// 1. EPSG:4326 to EPSG:3857 at lon 180, lat 0 must equal the published
//    Web Mercator boundary easting 20037508.342789244 (x = R * lambda with
//    R = 6378137, derivable from the EPSG definition, documented by OpenLayers
//    and the MapLibre ecosystem).
// 2. (0, 0) maps to (0, 0) for the geographic and Web Mercator pair.
// 3. UTM: the central meridian easting is the documented false easting
//    500000 m with northing 0 at the equator (EPSG 32642 central meridian
//    69 E, EPSG 32643 central meridian 75 E).
// 4. Round trips must close to under 1e-9 degrees for the geographic grid
//    and under 1e-3 metres for UTM samples inside the usable zone band.
//    The measured maxima are reported, never asserted silently.
export interface FixtureReport {
  passed: boolean;
  checks: { name: string; expected: string; measured: string; pass: boolean }[];
}

export function verifyKnownAnswers(): FixtureReport {
  const checks: FixtureReport["checks"] = [];
  const merc = proj4(
    CRS_REGISTRY["EPSG:4326"].proj4Def,
    CRS_REGISTRY["EPSG:3857"].proj4Def,
    [180, 0],
  ) as [number, number];
  checks.push({
    name: "EPSG:4326 (180, 0) to EPSG:3857 easting",
    expected: "20037508.342789244",
    measured: merc[0].toFixed(9),
    pass: Math.abs(merc[0] - 20037508.342789244) < 1e-4,
  });

  const zeroPair: [string, string][] = [
    ["EPSG:4326", "EPSG:3857"],
    ["EPSG:4326", "EPSG:4326"],
  ];
  for (const [a, b] of zeroPair) {
    const r = proj4(CRS_REGISTRY[a].proj4Def, CRS_REGISTRY[b].proj4Def, [0, 0]) as [
      number,
      number,
    ];
    checks.push({
      name: `${a} (0, 0) to ${b}`,
      expected: "(0, 0)",
      measured: `(${r[0].toFixed(9)}, ${r[1].toFixed(9)})`,
      pass: Math.abs(r[0]) < 1e-6 && Math.abs(r[1]) < 1e-6,
    });
  }

  const utmCentralMeridians: [string, number][] = [
    ["EPSG:32642", 69],
    ["EPSG:32643", 75],
  ];
  for (const [code, cmLon] of utmCentralMeridians) {
    const r = proj4(
      CRS_REGISTRY["EPSG:4326"].proj4Def,
      CRS_REGISTRY[code].proj4Def,
      [cmLon, 0],
    ) as [number, number];
    checks.push({
      name: `${code} central meridian (${cmLon}, 0) easting and northing`,
      expected: "(500000, 0) documented UTM false easting",
      measured: `(${r[0].toFixed(6)}, ${r[1].toFixed(6)})`,
      pass: Math.abs(r[0] - 500000) < 1e-3 && Math.abs(r[1]) < 1e-3,
    });
  }

  const grid: [number, number][] = [];
  for (const lat of [-60, -30, 0, 30, 60]) {
    for (const lon of [-120, -60, 0, 60, 120]) {
      grid.push([lon, lat]);
    }
  }
  const rtDeg = roundTripError("EPSG:4326", "EPSG:3857", grid);
  checks.push({
    name: "round trip WGS84 to Web Mercator over 25 point grid (max error, degrees)",
    expected: "< 1e-9",
    measured: rtDeg.toExponential(3),
    pass: rtDeg < 1e-9,
  });

  // UTM round trip inside each zone's usable band, kept away from zone edges
  // where UTM is documented to distort heavily.
  const utmSamples: [string, [number, number][]][] = [
    ["EPSG:32642", [[69, 30], [70.5, 45], [71, 60]]],
    ["EPSG:32643", [[75, 30], [76.5, 45], [77, 60]]],
  ];
  for (const [code, pts] of utmSamples) {
    const rtM = roundTripError("EPSG:4326", code, pts);
    checks.push({
      name: `round trip WGS84 to ${code} (max error, metres)`,
      expected: "< 1e-3",
      measured: rtM.toFixed(6),
      pass: rtM < 1e-3,
    });
  }

  return { passed: checks.every((c) => c.pass), checks };
}
