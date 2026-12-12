// GEO-OS honest ingestion (Phase 1). Structural RFC 7946 GeoJSON validation
// implemented directly, because the contract matters more than the validator:
// every rejection states exactly which path failed and why, and the statistics
// never invent a count (a truncated or empty geometry is reported, not guessed).

export interface IngestStats {
  featureCount: number;
  geometryTypes: Record<string, number>;
  coordinateCount: number;
  bbox: [number, number, number, number] | null;
  crsNote: string;
}

export interface IngestResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  stats: IngestStats | null;
}

interface Ctx {
  errors: string[];
  warnings: string[];
  geometryTypes: Record<string, number>;
  coordinateCount: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  hasCoords: boolean;
}

function pushError(ctx: Ctx, at: string, msg: string): void {
  ctx.errors.push(`${at}: ${msg}`);
}

function isNumberArray(v: unknown): v is number[] {
  return Array.isArray(v) && v.length >= 2 && v.every((n) => typeof n === "number" && Number.isFinite(n));
}

function walkCoordinates(ctx: Ctx, at: string, c: unknown, depth: number): void {
  if (isNumberArray(c)) {
    ctx.coordinateCount += 1;
    ctx.hasCoords = true;
    const [x, y] = c;
    if (x < ctx.minX) ctx.minX = x;
    if (x > ctx.maxX) ctx.maxX = x;
    if (y < ctx.minY) ctx.minY = y;
    if (y > ctx.maxY) ctx.maxY = y;
    if (depth > 3) {
      ctx.warnings.push(`${at}: coordinate position deeper than 4 levels, treated as a position`);
    }
    return;
  }
  if (Array.isArray(c)) {
    if (c.length === 0) {
      ctx.warnings.push(`${at}: empty coordinate ring or list present`);
      return;
    }
    c.forEach((child, i) => walkCoordinates(ctx, `${at}[${i}]`, child, depth + 1));
    return;
  }
  pushError(ctx, at, "coordinates must be nested arrays ending in [x, y] number positions");
}

const GEOMETRY_TYPES = [
  "Point",
  "MultiPoint",
  "LineString",
  "MultiLineString",
  "Polygon",
  "MultiPolygon",
  "GeometryCollection",
] as const;

function validateGeometry(ctx: Ctx, at: string, g: unknown): void {
  if (g === null) {
    ctx.warnings.push(`${at}: null geometry (allowed by RFC 7946 for featureless records)`);
    return;
  }
  if (typeof g !== "object" || g === null) {
    pushError(ctx, at, "geometry must be an object or null");
    return;
  }
  const geo = g as { type?: unknown; coordinates?: unknown; geometries?: unknown };
  if (geo.type === "GeometryCollection") {
    if (!Array.isArray(geo.geometries)) {
      pushError(ctx, `${at}.geometries`, "GeometryCollection.geometries must be an array");
      return;
    }
    ctx.geometryTypes["GeometryCollection"] = (ctx.geometryTypes["GeometryCollection"] ?? 0) + 1;
    geo.geometries.forEach((child, i) => validateGeometry(ctx, `${at}.geometries[${i}]`, child));
    return;
  }
  if (typeof geo.type !== "string" || !(GEOMETRY_TYPES as readonly string[]).includes(geo.type)) {
    pushError(ctx, `${at}.type`, `geometry type must be one of ${GEOMETRY_TYPES.join(", ")}`);
    return;
  }
  ctx.geometryTypes[geo.type] = (ctx.geometryTypes[geo.type] ?? 0) + 1;
  if (geo.coordinates === undefined) {
    pushError(ctx, `${at}.coordinates`, "geometry is missing coordinates");
    return;
  }
  walkCoordinates(ctx, `${at}.coordinates`, geo.coordinates, 0);
}

export function ingestGeoJson(input: unknown): IngestResult {
  const ctx: Ctx = {
    errors: [],
    warnings: [],
    geometryTypes: {},
    coordinateCount: 0,
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
    hasCoords: false,
  };

  if (typeof input !== "object" || input === null) {
    return {
      valid: false,
      errors: ["root: body must be a JSON object (FeatureCollection, Feature or Geometry)"],
      warnings: [],
      stats: null,
    };
  }
  const root = input as { type?: unknown; features?: unknown; geometry?: unknown; properties?: unknown };

  if (root.type === "FeatureCollection") {
    if (!Array.isArray(root.features)) {
      return {
        valid: false,
        errors: ["root.features: FeatureCollection.features must be an array"],
        warnings: [],
        stats: null,
      };
    }
    root.features.forEach((f, i) => {
      if (typeof f !== "object" || f === null) {
        pushError(ctx, `features[${i}]`, "feature must be an object");
        return;
      }
      const feature = f as { type?: unknown; geometry?: unknown };
      if (feature.type !== "Feature") {
        pushError(ctx, `features[${i}].type`, `expected "Feature", got ${JSON.stringify(feature.type)}`);
        return;
      }
      validateGeometry(ctx, `features[${i}].geometry`, feature.geometry);
    });
  } else if (root.type === "Feature") {
    validateGeometry(ctx, "geometry", root.geometry);
  } else if (typeof root.type === "string" && (GEOMETRY_TYPES as readonly string[]).includes(root.type)) {
    validateGeometry(ctx, "root", root);
  } else {
    return {
      valid: false,
      errors: [
        "root.type: expected FeatureCollection, Feature, or one of the seven RFC 7946 geometry types",
      ],
      warnings: [],
      stats: null,
    };
  }

  if (ctx.errors.length > 0) {
    return { valid: false, errors: ctx.errors.slice(0, 50), warnings: ctx.warnings.slice(0, 20), stats: null };
  }

  const stats: IngestStats = {
    featureCount:
      root.type === "FeatureCollection" && Array.isArray(root.features)
        ? root.features.length
        : root.type === "Feature"
          ? 1
          : 1,
    geometryTypes: ctx.geometryTypes,
    coordinateCount: ctx.coordinateCount,
    bbox: ctx.hasCoords
      ? [
          Number(ctx.minX.toFixed(6)),
          Number(ctx.minY.toFixed(6)),
          Number(ctx.maxX.toFixed(6)),
          Number(ctx.maxY.toFixed(6)),
        ]
      : null,
    crsNote:
      "RFC 7946 assumes WGS 84 lon lat. GeoJSON files that use a projected CRS are reported here honestly: reproject to EPSG:4326 with the transform API before overlaying on the canvas.",
  };

  return { valid: true, errors: [], warnings: ctx.warnings.slice(0, 20), stats };
}
