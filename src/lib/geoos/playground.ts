// GEO OS API Playground catalogue and request helpers. The ENDPOINTS list is
// derived directly from the route files under src/app/api/geoos/*/route.ts
// (read at build time of this catalogue, task 8-f) plus the selective non-geoos
// inclusion /api/health. Every sampleBody is a REAL minimal valid body that the
// route's own validation accepts: the import sample parses as GeoJSON, the
// console sample is the route's own documented example command, the workflow
// sample references a real template id, and so on. No mock responses anywhere:
// the playground and its verifier always hit the live server.
//
// This module is intentionally dependency-free (no imports) so scripts can
// load it under node type stripping and the client bundle stays lean.

export type ParamIn = "query" | "body" | "path" | "form";

export type ParamType = "string" | "number" | "integer" | "boolean" | "json" | "file";

export type PlaygroundParam = {
  name: string;
  in: ParamIn;
  type: ParamType;
  required: boolean;
  description: string;
  // Verbatim rejection text shown when a required param is missing. Where the
  // route file has a distinct contract message, it is quoted from there.
  missingError?: string;
};

export type PlaygroundEndpoint = {
  id: string;
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  group: string;
  description: string;
  params: PlaygroundParam[];
  // Real minimal valid JSON body for POST/PATCH/DELETE-with-body endpoints.
  // null means the endpoint takes no JSON body (GET, DELETE-by-path, multipart).
  sampleBody: Record<string, unknown> | null;
  requiresFile: boolean;
  fileField?: string;
  // Prefill values for query/path/form params. Tokens like {{datasetId}} must
  // be replaced with a real id (the verifier creates fixtures for them).
  sampleValues?: Record<string, string>;
};

export type ParamValues = Record<string, unknown>;

export type BuiltRequest = {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string | null;
  curl: string;
};

export type ResponseHeader = { name: string; value: string };

export type DescribedResponse = {
  status: number;
  ok: boolean;
  contentType: string;
  sizeBytes: number;
  latencyMs: number;
  isJson: boolean;
  json: unknown;
  jsonError: string | null;
  headers: ResponseHeader[];
  bodyText: string;
};

// ---------------------------------------------------------------------------
// shared real sample payloads (all valid against the route validation)
// ---------------------------------------------------------------------------

const SAMPLE_POINT_FEATURE: Record<string, unknown> = {
  type: "Feature",
  geometry: { type: "Point", coordinates: [67.0093, 24.8607] },
  properties: { name: "playground sample point" },
};

const SAMPLE_PARCEL_FEATURE: Record<string, unknown> = {
  type: "Feature",
  geometry: {
    type: "Polygon",
    coordinates: [[[67.02, 24.86], [67.024, 24.86], [67.024, 24.864], [67.02, 24.864], [67.02, 24.86]]],
  },
  properties: { name: "playground sample parcel" },
};

const SAMPLE_FC: Record<string, unknown> = {
  type: "FeatureCollection",
  features: [SAMPLE_PARCEL_FEATURE],
};

// ---------------------------------------------------------------------------
// ENDPOINTS catalogue (derived from the route files; 40 paths, 62 methods)
// ---------------------------------------------------------------------------

export const ENDPOINTS: PlaygroundEndpoint[] = [
  // ---- Core ---------------------------------------------------------------
  {
    id: "health",
    method: "GET",
    path: "/api/geoos/health",
    group: "Core",
    description: "Liveness probe: database check with row counts and catalogue constants.",
    params: [],
    sampleBody: null,
    requiresFile: false,
  },
  {
    id: "status",
    method: "GET",
    path: "/api/geoos/status",
    group: "Core",
    description: "Honest capability board: registry counts, coverage percent, database state, live and partial feature id lists, capability list and roadmap basis.",
    params: [],
    sampleBody: null,
    requiresFile: false,
  },
  {
    id: "health-root",
    method: "GET",
    path: "/api/health",
    group: "Core",
    description: "Root health probe kept stable at /api/health for restore scripts and monitors; mirrors the /api/geoos/health facts plus dbConfigured.",
    params: [],
    sampleBody: null,
    requiresFile: false,
  },
  {
    id: "help-doc",
    method: "GET",
    path: "/api/geoos/help",
    group: "Core",
    description: "Product documentation as JSON: the full doc with no query, one section with section=, or ranked search hits with q=.",
    params: [
      { name: "q", in: "query", type: "string", required: false, description: "Search text; tokenized and scored across titles, paths and bodies, capped at 12 ranked hits." },
      { name: "section", in: "query", type: "string", required: false, description: "One of getting-started, apps, api, keyboard-and-tips, data-formats, limitations." },
    ],
    sampleBody: null,
    requiresFile: false,
  },
  {
    id: "console-catalogue",
    method: "GET",
    path: "/api/geoos/console",
    group: "Core",
    description: "Console command catalogue: every command with its usage line, served by the same registry the browser console uses.",
    params: [],
    sampleBody: null,
    requiresFile: false,
  },
  {
    id: "console-run",
    method: "POST",
    path: "/api/geoos/console",
    group: "Core",
    description: "Execute one console command server-side with the exact pure command registry (no eval); unknown commands return a verbatim error with suggestions.",
    params: [
      {
        name: "command",
        in: "body",
        type: "string",
        required: true,
        description: "The command line to run, e.g. dist 52.52 13.405 48.8566 2.3522. The ver command runs client-side and returns a client action descriptor.",
        missingError: 'missing command string: POST { command: "dist 52.52 13.405 48.8566 2.3522" }',
      },
    ],
    sampleBody: { command: "dist 52.52 13.405 48.8566 2.3522" },
    requiresFile: false,
  },

  // ---- Data ---------------------------------------------------------------
  {
    id: "datasets-list",
    method: "GET",
    path: "/api/geoos/datasets",
    group: "Data",
    description: "List stored datasets, newest first, without payload data.",
    params: [],
    sampleBody: null,
    requiresFile: false,
  },
  {
    id: "datasets-import",
    method: "POST",
    path: "/api/geoos/datasets",
    group: "Data",
    description: "Import a dataset: parses the payload server-side and stores a normalized GeoJSON FeatureCollection. Rate limit 20 imports per minute per IP.",
    params: [
      { name: "name", in: "body", type: "string", required: false, description: "Dataset label, max 120 chars; defaults to a timestamped import label." },
      {
        name: "format",
        in: "body",
        type: "string",
        required: true,
        description: "One of geojson, csv, kml, kmz, shapefile (zipped .shp), gpkg, gml, dxf, geotiff (.tif/.tiff/.cog).",
        missingError: "format must be geojson, csv, kml, kmz, shapefile (a zipped .shp), gpkg (GeoPackage), gml, dxf, or geotiff (.tif/.tiff/.cog)",
      },
      { name: "content", in: "body", type: "string", required: true, description: "Text content for text formats; base64 bytes for binary formats. Capped at 8 MB (decoded size for binary).", missingError: "content is empty" },
    ],
    sampleBody: { name: "playground sample parcel", format: "geojson", content: JSON.stringify(SAMPLE_FC) },
    requiresFile: false,
  },
  {
    id: "datasets-get",
    method: "GET",
    path: "/api/geoos/datasets/{id}",
    group: "Data",
    description: "Fetch one dataset including its full GeoJSON payload.",
    params: [{ name: "id", in: "path", type: "string", required: true, description: "Dataset id returned by the import response or the list endpoint.", missingError: 'missing required path param "id" for GET /api/geoos/datasets/{id}' }],
    sampleBody: null,
    requiresFile: false,
    sampleValues: { id: "{{datasetId}}" },
  },
  {
    id: "features-list",
    method: "GET",
    path: "/api/geoos/datasets/{id}/features",
    group: "Data",
    description: "Paginated attribute rows with a server-side text filter over one dataset; counters recomputed from the stored GeoJSON.",
    params: [
      { name: "id", in: "path", type: "string", required: true, description: "Dataset id.", missingError: 'missing required path param "id" for GET /api/geoos/datasets/{id}/features' },
      { name: "page", in: "query", type: "integer", required: false, description: "1-based page number, default 1." },
      { name: "pageSize", in: "query", type: "integer", required: false, description: "Rows per page, 1 to 500, default 50." },
      { name: "q", in: "query", type: "string", required: false, description: "Case-insensitive text filter across property values." },
    ],
    sampleBody: null,
    requiresFile: false,
    sampleValues: { id: "{{datasetId}}" },
  },
  {
    id: "features-append",
    method: "POST",
    path: "/api/geoos/datasets/{id}/features",
    group: "Data",
    description: "Append one validated GeoJSON Feature to a stored dataset; counters and sizeBytes are recomputed from the edited content.",
    params: [
      { name: "id", in: "path", type: "string", required: true, description: "Dataset id.", missingError: 'missing required path param "id" for POST /api/geoos/datasets/{id}/features' },
      {
        name: "feature",
        in: "body",
        type: "json",
        required: true,
        description: "A GeoJSON Feature object with a typed geometry and scalar properties (Point, LineString, Polygon, MultiPoint, MultiLineString, MultiPolygon).",
        missingError: "feature must be a JSON object (got undefined)",
      },
    ],
    sampleBody: { feature: SAMPLE_POINT_FEATURE },
    requiresFile: false,
    sampleValues: { id: "{{datasetId}}" },
  },
  {
    id: "features-patch",
    method: "PATCH",
    path: "/api/geoos/datasets/{id}/features",
    group: "Data",
    description: "Replace the properties object of one feature by index; an optional ifMatchSizeBytes guard turns concurrent-write races into honest 409s.",
    params: [
      { name: "id", in: "path", type: "string", required: true, description: "Dataset id.", missingError: 'missing required path param "id" for PATCH /api/geoos/datasets/{id}/features' },
      { name: "index", in: "body", type: "integer", required: true, description: "Zero-based feature index inside the stored FeatureCollection.", missingError: "index must be an integer (got undefined)" },
      { name: "properties", in: "body", type: "json", required: true, description: "Plain JSON object with scalar values (string, number, boolean, null); nested objects and arrays are rejected verbatim.", missingError: "properties must be a plain JSON object with scalar values (got undefined)" },
      { name: "ifMatchSizeBytes", in: "body", type: "integer", required: false, description: "Optimistic guard: reject with 409 when the stored sizeBytes no longer matches." },
    ],
    sampleBody: { index: 0, properties: { name: "renamed by playground", source: "api playground" } },
    requiresFile: false,
    sampleValues: { id: "{{datasetId}}" },
  },
  {
    id: "features-delete",
    method: "DELETE",
    path: "/api/geoos/datasets/{id}/features",
    group: "Data",
    description: "Remove one feature by index; counters and sizeBytes recomputed from the edited content.",
    params: [
      { name: "id", in: "path", type: "string", required: true, description: "Dataset id.", missingError: 'missing required path param "id" for DELETE /api/geoos/datasets/{id}/features' },
      { name: "index", in: "body", type: "integer", required: true, description: "Zero-based feature index to remove.", missingError: "index must be an integer (got undefined)" },
      { name: "ifMatchSizeBytes", in: "body", type: "integer", required: false, description: "Optimistic guard: reject with 409 when the stored sizeBytes no longer matches." },
    ],
    sampleBody: { index: 0 },
    requiresFile: false,
    sampleValues: { id: "{{datasetId}}" },
  },
  {
    id: "datasets-delete",
    method: "DELETE",
    path: "/api/geoos/datasets/{id}",
    group: "Data",
    description: "Delete a stored dataset permanently.",
    params: [{ name: "id", in: "path", type: "string", required: true, description: "Dataset id.", missingError: 'missing required path param "id" for DELETE /api/geoos/datasets/{id}' }],
    sampleBody: null,
    requiresFile: false,
    sampleValues: { id: "{{datasetId}}" },
  },
  {
    id: "export-formats",
    method: "GET",
    path: "/api/geoos/export",
    group: "Data",
    description: "List the export formats with extensions, content types and option flags.",
    params: [],
    sampleBody: null,
    requiresFile: false,
  },
  {
    id: "export-run",
    method: "POST",
    path: "/api/geoos/export",
    group: "Data",
    description: "Convert a stored dataset or posted features into a downloadable artifact (geojson, kml, kmz, csv, gpx, wkt, shapefile, svg). Rate limit 30 exports per minute per IP.",
    params: [
      {
        name: "format",
        in: "body",
        type: "string",
        required: true,
        description: "One of geojson, kml, kmz, csv, gpx, wkt, shapefile, svg.",
        missingError: "format must be one of: geojson, kml, kmz, csv, gpx, wkt, shapefile, svg; got null",
      },
      { name: "datasetId", in: "body", type: "string", required: false, description: "Stored dataset id; used when features is absent." },
      { name: "features", in: "body", type: "json", required: false, description: "Array of GeoJSON Feature objects; wins over datasetId when present." },
      { name: "name", in: "body", type: "string", required: false, description: "Output file base name, max 120 chars." },
      { name: "precision", in: "body", type: "integer", required: false, description: "Integer 0 to 12, coordinate decimal rounding (GeoJSON)." },
      { name: "widthPx", in: "body", type: "integer", required: false, description: "Integer 100 to 4000, SVG width." },
    ],
    sampleBody: { format: "geojson", name: "playground export", features: [SAMPLE_PARCEL_FEATURE] },
    requiresFile: false,
  },

  // ---- Services -----------------------------------------------------------
  {
    id: "places",
    method: "GET",
    path: "/api/geoos/places",
    group: "Services",
    description: "Free-text place search against Nominatim (OpenStreetMap), top 5 hits, cached 1 hour per query. Rate limit 15 searches per minute per IP.",
    params: [{ name: "q", in: "query", type: "string", required: true, description: "Search text, max 120 characters.", missingError: "q (search text) is required" }],
    sampleBody: null,
    requiresFile: false,
    sampleValues: { q: "Karachi" },
  },
  {
    id: "geocode",
    method: "GET",
    path: "/api/geoos/geocode",
    group: "Services",
    description: "Forward and reverse geocoding over Nominatim with address details, bbox support and a normalized 30 minute cache. Reverse mode: reverse=1 plus lat and lon.",
    params: [
      { name: "q", in: "query", type: "string", required: false, description: "Search text for forward geocoding; required unless reverse=1.", missingError: "q (search text) is required" },
      { name: "reverse", in: "query", type: "string", required: false, description: "Pass 1 to switch to reverse geocoding by coordinates." },
      { name: "lat", in: "query", type: "number", required: false, description: "Latitude for reverse mode, -90 to 90." },
      { name: "lon", in: "query", type: "number", required: false, description: "Longitude for reverse mode, -180 to 180." },
      { name: "zoom", in: "query", type: "integer", required: false, description: "Reverse mode zoom, integer 0 to 21." },
      { name: "limit", in: "query", type: "integer", required: false, description: "Forward mode result cap, integer 1 to 50, default 10." },
    ],
    sampleBody: null,
    requiresFile: false,
    sampleValues: { q: "Karachi", limit: "3" },
  },
  {
    id: "climate",
    method: "GET",
    path: "/api/geoos/climate",
    group: "Services",
    description: "Open-Meteo 7 day forecast for a point: current conditions plus daily max, min and precipitation, cached 10 minutes per rounded coordinate. Rate limit 30 calls per minute per IP.",
    params: [
      { name: "lat", in: "query", type: "number", required: true, description: "Latitude, -90 to 90.", missingError: "lat is required: the route validates lat -90..90 and lon -180..180" },
      { name: "lon", in: "query", type: "number", required: true, description: "Longitude, -180 to 180.", missingError: "lon is required: the route validates lat -90..90 and lon -180..180" },
    ],
    sampleBody: null,
    requiresFile: false,
    sampleValues: { lat: "52.52", lon: "13.405" },
  },
  {
    id: "elevation",
    method: "GET",
    path: "/api/geoos/elevation",
    group: "Services",
    description: "Spot elevation from Open-Meteo elevation (Copernicus DEM GLO-90, keyless), cached 1 hour per rounded coordinate. Rate limit 60 calls per minute per IP.",
    params: [
      { name: "lat", in: "query", type: "number", required: true, description: "Latitude, -90 to 90.", missingError: "lat is required: the route validates lat -90..90 and lon -180..180" },
      { name: "lon", in: "query", type: "number", required: true, description: "Longitude, -180 to 180.", missingError: "lon is required: the route validates lat -90..90 and lon -180..180" },
    ],
    sampleBody: null,
    requiresFile: false,
    sampleValues: { lat: "52.52", lon: "13.405" },
  },
  {
    id: "routing",
    method: "GET",
    path: "/api/geoos/routing",
    group: "Services",
    description: "Driving route between two points via the OSRM public demo server with full geometry, cached 10 minutes per pair. Rate limit 20 routes per minute per IP.",
    params: [
      { name: "from", in: "query", type: "string", required: true, description: "Start point as lon,lat (WGS84, comma separated).", missingError: 'from is required (format: lon,lat)' },
      { name: "to", in: "query", type: "string", required: true, description: "End point as lon,lat (WGS84, comma separated).", missingError: 'to is required (format: lon,lat)' },
    ],
    sampleBody: null,
    requiresFile: false,
    sampleValues: { from: "13.405,52.52", to: "2.3522,48.8566" },
  },

  // ---- Raster and terrain -------------------------------------------------
  {
    id: "raster-catalogue",
    method: "GET",
    path: "/api/geoos/raster/analysis",
    group: "Raster and terrain",
    description: "Self-describing catalogue of raster operations, their parameters and the limits (8 MB file, 1024 parse long edge, preview long edge).",
    params: [],
    sampleBody: null,
    requiresFile: false,
  },
  {
    id: "raster-run",
    method: "POST",
    path: "/api/geoos/raster/analysis",
    group: "Raster and terrain",
    description: "Run NDVI, band math, stretch, hillshade, histogram or truecolor over an uploaded GeoTIFF; change and ndvi-change need fileA and fileB instead of file. Multipart form. Rate limit 120 runs per minute per IP.",
    params: [
      { name: "file", in: "form", type: "file", required: true, description: "GeoTIFF bytes (.tif/.tiff/.cog), 8 MB cap; used by the six single-file operations.", missingError: 'multipart field "file" is required and must be the GeoTIFF bytes; got nothing' },
      {
        name: "operation",
        in: "form",
        type: "string",
        required: true,
        description: "One of ndvi, bandmath, stretch, hillshade, histogram, truecolor, change, ndvi-change.",
        missingError: "operation is required; one of ndvi, bandmath, stretch, hillshade, histogram, truecolor, change, ndvi-change (change operations need fileA and fileB)",
      },
      { name: "fileA", in: "form", type: "file", required: false, description: "Before-date GeoTIFF bytes for change and ndvi-change." },
      { name: "fileB", in: "form", type: "file", required: false, description: "After-date GeoTIFF bytes for change and ndvi-change." },
      { name: "redBand", in: "form", type: "integer", required: false, description: "1-based red band override for ndvi and ndvi-change (default 3)." },
      { name: "nirBand", in: "form", type: "integer", required: false, description: "1-based near-infrared band override for ndvi and ndvi-change (default 4)." },
      { name: "expression", in: "form", type: "string", required: false, description: "bandmath expression, e.g. (b4-b3)/(b4+b3); supports + - * / ( ) numbers b1..bN min max clamp." },
      { name: "bandIndex", in: "form", type: "integer", required: false, description: "1-based band for stretch, hillshade and histogram (default 1)." },
      { name: "mode", in: "form", type: "string", required: false, description: "stretch mode: none, minmax, percentile or equalize (default minmax)." },
      { name: "azimuth", in: "form", type: "number", required: false, description: "hillshade light azimuth, 0..360 degrees, default 315." },
      { name: "altitude", in: "form", type: "number", required: false, description: "hillshade sun altitude, 0..90 degrees, default 45." },
      { name: "cellSize", in: "form", type: "number", required: false, description: "hillshade cell size, positive number, default 1." },
      { name: "bins", in: "form", type: "integer", required: false, description: "histogram bins, 1..1024, default 64." },
      { name: "rgbBands", in: "form", type: "string", required: false, description: "truecolor: three comma separated 1-based band indices, default 1,2,3." },
      { name: "bandA", in: "form", type: "integer", required: false, description: "1-based band in fileA for the change operation (default 1)." },
      { name: "bandB", in: "form", type: "integer", required: false, description: "1-based band in fileB for the change operation (default 1)." },
      { name: "gainThreshold", in: "form", type: "number", required: false, description: "Absolute gain threshold for change (default 0) or ndvi-change (default 0.05)." },
      { name: "lossThreshold", in: "form", type: "number", required: false, description: "Absolute loss threshold for change (default 0) or ndvi-change (default 0.05)." },
    ],
    sampleBody: null,
    requiresFile: true,
    fileField: "file",
    sampleValues: { operation: "histogram", bins: "64" },
  },
  {
    id: "terrain3d-info",
    method: "GET",
    path: "/api/geoos/terrain3d",
    group: "Raster and terrain",
    description: "Self-describing capability descriptor for the terrain mesh endpoint: fields, limits, response shape and projection model.",
    params: [],
    sampleBody: null,
    requiresFile: false,
  },
  {
    id: "terrain3d-run",
    method: "POST",
    path: "/api/geoos/terrain3d",
    group: "Raster and terrain",
    description: "Convert a GeoTIFF DEM into a react-three-fiber ready terrain mesh (vertices, indices, hypsometric colors, summary). Multipart form, 8 MB cap, magic bytes checked.",
    params: [
      { name: "file", in: "form", type: "file", required: true, description: "GeoTIFF elevation raster (.tif/.tiff/.cog); band 1 is used as elevation.", missingError: 'field "file" is required and must be a GeoTIFF elevation raster (.tif/.tiff/.cog)' },
      { name: "exaggeration", in: "form", type: "number", required: true, description: "Vertical exaggeration, number greater than 0 and at most 1000 (UI slider range 1 to 10).", missingError: 'field "exaggeration" is required as a number string greater than 0 (UI slider range 1-10); received nothing' },
    ],
    sampleBody: null,
    requiresFile: true,
    fileField: "file",
    sampleValues: { exaggeration: "2" },
  },

  // ---- Workflows ------------------------------------------------------------
  {
    id: "workflows-list",
    method: "GET",
    path: "/api/geoos/workflows",
    group: "Workflows",
    description: "Read-only catalogue of the five runnable department playbooks with typed input schemas and step names.",
    params: [],
    sampleBody: null,
    requiresFile: false,
  },
  {
    id: "workflows-runs",
    method: "GET",
    path: "/api/geoos/workflows/run",
    group: "Workflows",
    description: "Read run records persisted in SystemSetting: the 20 most recent with runs=1, or one full record with runId. Bare GET returns a verbatim usage 400.",
    params: [
      { name: "runs", in: "query", type: "string", required: false, description: "Pass runs=1 to list the 20 most recent run records, newest first." },
      { name: "runId", in: "query", type: "string", required: false, description: "One run record id for the full record with steps." },
    ],
    sampleBody: null,
    requiresFile: false,
    sampleValues: { runs: "1" },
  },
  {
    id: "workflows-run",
    method: "POST",
    path: "/api/geoos/workflows/run",
    group: "Workflows",
    description: "Execute a playbook and persist the run record; step failures are recorded verbatim in the record, the HTTP response is still the full record. Rate limit 30 runs per minute per IP.",
    params: [
      {
        name: "workflowId",
        in: "body",
        type: "string",
        required: true,
        description: "One of L-road-buffer-impact, M-density-proxy-audit, V-hazard-proximity-census, O-field-visit-route, K-parcel-area-ledger.",
        missingError: 'body must be {"workflowId": string, "params": object}; workflowId is missing',
      },
      { name: "params", in: "body", type: "json", required: false, description: "Object keyed by the template input keys (dataset ids and numbers); see the template inputs from GET /api/geoos/workflows." },
    ],
    sampleBody: { workflowId: "K-parcel-area-ledger", params: { datasetId: "{{datasetId}}" } },
    requiresFile: false,
  },

  // ---- Reports ---------------------------------------------------------------
  {
    id: "reports-read",
    method: "GET",
    path: "/api/geoos/reports",
    group: "Reports",
    description: "Read saved report definitions stored under geoos-report:<id> SystemSetting keys: one with id=, or the saved list with list=1 (cap 20).",
    params: [
      { name: "id", in: "query", type: "string", required: false, description: "Fetch one saved report as { id, doc, updatedAt }." },
      { name: "list", in: "query", type: "string", required: false, description: "Pass list=1 for the saved report list, newest first, capped at 20." },
    ],
    sampleBody: null,
    requiresFile: false,
    sampleValues: { list: "1" },
  },
  {
    id: "reports-actions",
    method: "POST",
    path: "/api/geoos/reports",
    group: "Reports",
    description: "Compose, render or save a report document: compose builds a composed doc from a ReportInput, render returns standalone HTML, save upserts the definition. Rate limit 30 report actions per minute per IP.",
    params: [
      {
        name: "action",
        in: "body",
        type: "string",
        required: true,
        description: "One of compose, render, save.",
        missingError: 'action must be "compose", "render", or "save"',
      },
      { name: "doc", in: "body", type: "json", required: true, description: "ReportInput or composed doc: header (title required), project.datasetIds, sections, analysisBlocks, notes.", missingError: "doc must be a JSON object holding the report input or a composed report" },
    ],
    sampleBody: { action: "compose", doc: { header: { title: "Playground verification report" } } },
    requiresFile: false,
  },

  // ---- Projects and layers ----------------------------------------------------
  {
    id: "projects-list",
    method: "GET",
    path: "/api/geoos/projects",
    group: "Projects and layers",
    description: "List projects, newest updated first, with layer counts.",
    params: [],
    sampleBody: null,
    requiresFile: false,
  },
  {
    id: "projects-create",
    method: "POST",
    path: "/api/geoos/projects",
    group: "Projects and layers",
    description: "Create a project container with optional center, zoom and basemap (osm, satellite, topo).",
    params: [
      { name: "name", in: "body", type: "string", required: true, description: "Project name, 1 to 120 chars.", missingError: "project name is required" },
      { name: "description", in: "body", type: "string", required: false, description: "Up to 500 chars." },
      { name: "centerLat", in: "body", type: "number", required: false, description: "Center latitude, clamped to -85..85 (default 30.3753)." },
      { name: "centerLon", in: "body", type: "number", required: false, description: "Center longitude, clamped to -180..180 (default 69.3451)." },
      { name: "zoom", in: "body", type: "number", required: false, description: "Initial zoom, clamped to 2..19 (default 6)." },
      { name: "basemap", in: "body", type: "string", required: false, description: "osm (default), satellite or topo." },
    ],
    sampleBody: { name: "Playground verification project", description: "created through the API playground" },
    requiresFile: false,
  },
  {
    id: "projects-get",
    method: "GET",
    path: "/api/geoos/projects/{id}",
    group: "Projects and layers",
    description: "Fetch one project with its layers (dataset references resolved).",
    params: [{ name: "id", in: "path", type: "string", required: true, description: "Project id.", missingError: 'missing required path param "id" for GET /api/geoos/projects/{id}' }],
    sampleBody: null,
    requiresFile: false,
    sampleValues: { id: "{{projectId}}" },
  },
  {
    id: "projects-update",
    method: "PATCH",
    path: "/api/geoos/projects/{id}",
    group: "Projects and layers",
    description: "Update any subset of project fields; same clamps as create; a body that changes nothing returns an honest 400 nothing to update.",
    params: [
      { name: "id", in: "path", type: "string", required: true, description: "Project id.", missingError: 'missing required path param "id" for PATCH /api/geoos/projects/{id}' },
      { name: "name", in: "body", type: "string", required: false, description: "New project name, 1 to 120 chars." },
      { name: "description", in: "body", type: "string", required: false, description: "New description, up to 500 chars." },
      { name: "centerLat", in: "body", type: "number", required: false, description: "New center latitude, clamped to -85..85." },
      { name: "centerLon", in: "body", type: "number", required: false, description: "New center longitude, clamped to -180..180." },
      { name: "zoom", in: "body", type: "number", required: false, description: "New zoom, clamped to 2..19." },
      { name: "basemap", in: "body", type: "string", required: false, description: "osm, satellite or topo." },
    ],
    sampleBody: { name: "Playground project (renamed)" },
    requiresFile: false,
    sampleValues: { id: "{{projectId}}" },
  },
  {
    id: "projects-delete",
    method: "DELETE",
    path: "/api/geoos/projects/{id}",
    group: "Projects and layers",
    description: "Delete a project and its layers.",
    params: [{ name: "id", in: "path", type: "string", required: true, description: "Project id.", missingError: 'missing required path param "id" for DELETE /api/geoos/projects/{id}' }],
    sampleBody: null,
    requiresFile: false,
    sampleValues: { id: "{{projectId}}" },
  },
  {
    id: "layers-create",
    method: "POST",
    path: "/api/geoos/layers",
    group: "Projects and layers",
    description: "Create a layer in a project: either a dataset layer referencing a stored dataset or an inline sketch layer carrying a GeoJSON FeatureCollection.",
    params: [
      { name: "projectId", in: "body", type: "string", required: true, description: "Existing project id.", missingError: "projectId is required" },
      { name: "kind", in: "body", type: "string", required: false, description: "dataset (default) or sketch." },
      { name: "datasetId", in: "body", type: "string", required: false, description: "Required for a dataset layer." },
      { name: "sketchJson", in: "body", type: "json", required: false, description: "GeoJSON FeatureCollection, required for a sketch layer.", missingError: "sketchJson (GeoJSON FeatureCollection) is required for a sketch layer" },
      { name: "name", in: "body", type: "string", required: false, description: "Layer label, default Layer, max 120 chars." },
      { name: "styleColor", in: "body", type: "string", required: false, description: "#rrggbb hex, default #10b981." },
    ],
    sampleBody: { projectId: "{{projectId}}", kind: "sketch", name: "Playground sketch layer", sketchJson: SAMPLE_FC },
    requiresFile: false,
  },
  {
    id: "layers-update",
    method: "PATCH",
    path: "/api/geoos/layers/{id}",
    group: "Projects and layers",
    description: "Update layer name, visibility or style color; a body that changes nothing returns an honest 400 nothing to update.",
    params: [
      { name: "id", in: "path", type: "string", required: true, description: "Layer id.", missingError: 'missing required path param "id" for PATCH /api/geoos/layers/{id}' },
      { name: "name", in: "body", type: "string", required: false, description: "New layer name, 1 to 120 chars." },
      { name: "visible", in: "body", type: "boolean", required: false, description: "true or false." },
      { name: "styleColor", in: "body", type: "string", required: false, description: "#rrggbb hex." },
    ],
    sampleBody: { name: "Playground layer (renamed)" },
    requiresFile: false,
    sampleValues: { id: "{{layerId}}" },
  },
  {
    id: "layers-delete",
    method: "DELETE",
    path: "/api/geoos/layers/{id}",
    group: "Projects and layers",
    description: "Delete a layer.",
    params: [{ name: "id", in: "path", type: "string", required: true, description: "Layer id.", missingError: 'missing required path param "id" for DELETE /api/geoos/layers/{id}' }],
    sampleBody: null,
    requiresFile: false,
    sampleValues: { id: "{{layerId}}" },
  },

  // ---- Verticals (department verticals F, J, M, V, W, P; Wave 5) ----------
  {
    id: "drone-cap",
    method: "GET",
    path: "/api/geoos/drone",
    group: "Verticals",
    description: "Drone mapping capability board: department F vertical, POST tool schemas for plan, footprint, gcp and battery.",
    params: [],
    sampleBody: null,
    requiresFile: false,
  },
  {
    id: "drone-run",
    method: "POST",
    path: "/api/geoos/drone",
    group: "Verticals",
    description: "Deterministic drone tools: lawn-mower flight plan with GSD honesty, pinhole footprints, ASPRS GCP plans, battery slicing. Sample computes the nadir footprint at 100 m for the DJI Mavic 3E preset.",
    params: [{ name: "tool", in: "body", type: "json", required: true, description: "tool: JSON body field (see the route GET capability board for the full schema)." }, { name: "camera", in: "body", type: "json", required: true, description: "camera: JSON body field (see the route GET capability board for the full schema)." }, { name: "altitudeM", in: "body", type: "json", required: true, description: "altitudeM: JSON body field (see the route GET capability board for the full schema)." }, { name: "gimbalPitchDeg", in: "body", type: "json", required: true, description: "gimbalPitchDeg: JSON body field (see the route GET capability board for the full schema)." }],
    sampleBody: {"tool":"footprint","camera":{"preset":"m3e"},"altitudeM":100,"gimbalPitchDeg":0},
    requiresFile: false,
  },
  {
    id: "env-cap",
    method: "GET",
    path: "/api/geoos/env",
    group: "Verticals",
    description: "Environmental intelligence capability board: department J vertical with air, plume, noise, wqi and screen actions.",
    params: [],
    sampleBody: null,
    requiresFile: false,
  },
  {
    id: "env-run",
    method: "POST",
    path: "/api/geoos/env",
    group: "Verticals",
    description: "Environmental tools: live Open-Meteo air quality, Pasquill-Gifford Gaussian plume, ISO 9613-2 noise, CCME water quality. Sample is the deterministic octave-band noise attenuation case.",
    params: [{ name: "action", in: "body", type: "json", required: true, description: "action: JSON body field (see the route GET capability board for the full schema)." }, { name: "params", in: "body", type: "json", required: true, description: "params: JSON body field (see the route GET capability board for the full schema)." }],
    sampleBody: {"action":"noise","params":{"octaveLw500Db":95,"octaveLw1000Db":92,"octaveLw2000Db":88,"receiverDistanceM":40}},
    requiresFile: false,
  },
  {
    id: "urban-cap",
    method: "GET",
    path: "/api/geoos/urban",
    group: "Verticals",
    description: "Urban planning capability board: department M vertical with capacity, gravity, suitability, catchment and subdivide tools.",
    params: [],
    sampleBody: null,
    requiresFile: false,
  },
  {
    id: "urban-run",
    method: "POST",
    path: "/api/geoos/urban",
    group: "Verticals",
    description: "Urban tools: zoning capacity with the binding constraint named, Hansen gravity potential, weighted overlay suitability, transit catchment, parcel subdivision. Sample is a 4-point parcel with a FAR 2.0 zoning envelope.",
    params: [{ name: "tool", in: "body", type: "json", required: true, description: "tool: JSON body field (see the route GET capability board for the full schema)." }, { name: "parcel", in: "body", type: "json", required: true, description: "parcel: JSON body field (see the route GET capability board for the full schema)." }, { name: "zoning", in: "body", type: "json", required: true, description: "zoning: JSON body field (see the route GET capability board for the full schema)." }],
    sampleBody: {"tool":"capacity","parcel":[{"lat":24.8,"lon":67.0},{"lat":24.8,"lon":67.01},{"lat":24.81,"lon":67.01},{"lat":24.81,"lon":67.0}],"zoning":{"farMax":2,"coveragePctMax":40,"maxHeightM":15,"minUnitAreaM2":80,"parkingPerUnit":1,"openSpacePct":20}},
    requiresFile: false,
  },
  {
    id: "disaster-cap",
    method: "GET",
    path: "/api/geoos/disaster",
    group: "Verticals",
    description: "Disaster management capability board: department V vertical with floodDamage, inundation, cyclone, evacuation and readiness actions.",
    params: [],
    sampleBody: null,
    requiresFile: false,
  },
  {
    id: "disaster-run",
    method: "POST",
    path: "/api/geoos/disaster",
    group: "Verticals",
    description: "Disaster tools: HAZUS-style depth-damage economics, connected flood-fill screening, Holland cyclone wind fields, evacuation accessibility. Sample is the 20-item readiness audit.",
    params: [{ name: "action", in: "body", type: "json", required: true, description: "action: JSON body field (see the route GET capability board for the full schema)." }, { name: "params", in: "body", type: "json", required: true, description: "params: JSON body field (see the route GET capability board for the full schema)." }],
    sampleBody: {"action":"readiness","params":{"scores":[2,2,2,1,1,2,2,1,0,2,1,2,2,1,2,1,2,1,1,2]}},
    requiresFile: false,
  },
  {
    id: "intel-cap",
    method: "GET",
    path: "/api/geoos/intel",
    group: "Verticals",
    description: "Geospatial intelligence capability board: department W vertical with kde, dbscan, watchlist, patrol and response actions.",
    params: [],
    sampleBody: null,
    requiresFile: false,
  },
  {
    id: "intel-run",
    method: "POST",
    path: "/api/geoos/intel",
    group: "Verticals",
    description: "Intel tools: Gaussian KDE hotspots with Silverman or Scott bandwidth, DBSCAN clustering, watchlist proximity, patrol corridor coverage. Sample clusters 4 points with eps 60 m.",
    params: [{ name: "action", in: "body", type: "json", required: true, description: "action: JSON body field (see the route GET capability board for the full schema)." }, { name: "params", in: "body", type: "json", required: true, description: "params: JSON body field (see the route GET capability board for the full schema)." }],
    sampleBody: {"action":"dbscan","params":{"points":[{"lat":24.86,"lon":67.0},{"lat":24.8601,"lon":67.0},{"lat":24.8602,"lon":67.0},{"lat":24.9,"lon":67.1}],"epsM":60,"minPts":2}},
    requiresFile: false,
  },
  {
    id: "geoai-cap",
    method: "GET",
    path: "/api/geoos/geoai",
    group: "Verticals",
    description: "GeoAI capability board: department P vertical, classical machine learning from scratch with an honesty statement (no neural nets, no pretrained models).",
    params: [],
    sampleBody: null,
    requiresFile: false,
  },
  {
    id: "geoai-run",
    method: "POST",
    path: "/api/geoos/geoai",
    group: "Verticals",
    description: "GeoAI tools: seeded k-means with silhouettes, k-NN, Gaussian naive Bayes, OLS with p-values, robust anomaly scores, IDW vs kriging-lite. Sample clusters 4 point features into k=2.",
    params: [{ name: "action", in: "body", type: "json", required: true, description: "action: JSON body field (see the route GET capability board for the full schema)." }, { name: "data", in: "body", type: "json", required: true, description: "data: JSON body field (see the route GET capability board for the full schema)." }, { name: "params", in: "body", type: "json", required: true, description: "params: JSON body field (see the route GET capability board for the full schema)." }],
    sampleBody: {"action":"kmeans","data":{"type":"FeatureCollection","features":[{"type":"Feature","properties":{"ndvi":0.6,"elev":4},"geometry":{"type":"Point","coordinates":[1,1]}},{"type":"Feature","properties":{"ndvi":0.61,"elev":5},"geometry":{"type":"Point","coordinates":[1.2,1.1]}},{"type":"Feature","properties":{"ndvi":0.1,"elev":30},"geometry":{"type":"Point","coordinates":[9,9]}},{"type":"Feature","properties":{"ndvi":0.11,"elev":31},"geometry":{"type":"Point","coordinates":[9.2,9.1]}}]},"params":{"k":2,"seed":7}},
    requiresFile: false,
  },
  // ---- Wave 6 verticals ---------------------------------------------------
  {
    id: "survey-cap",
    method: "GET",
    path: "/api/geoos/survey",
    group: "Verticals",
    description: "Survey capability board: department N hydrography and coastal vertical (sounding QC, gridding, contours, transects, inundation, NOAA CO-OPS tides).",
    params: [],
    sampleBody: null,
    requiresFile: false,
  },
  {
    id: "survey-run",
    method: "POST",
    path: "/api/geoos/survey",
    group: "Verticals",
    description: "Survey tools: robust MAD sounding QC, IDW bathymetric gridding, marching squares contours, shoalest selection, DSAS transects, connectivity-enforced SLR inundation, NOAA CO-OPS water levels with a reduced harmonic fit. Sample runs QC on a 5-point line with one 500 m outlier.",
    params: [{ name: "action", in: "body", type: "json", required: true, description: "action: JSON body field (see the route GET capability board for the full schema)." }, { name: "soundings", in: "body", type: "json", required: true, description: "soundings: array of {lat, lon, depthM} observations." }],
    sampleBody: {"action":"sounding-qc","soundings":[{"lat":24.7,"lon":67.0,"depthM":5},{"lat":24.705,"lon":67.0,"depthM":11},{"lat":24.71,"lon":67.0,"depthM":17},{"lat":24.715,"lon":67.0,"depthM":23},{"lat":24.72,"lon":67.0,"depthM":29},{"lat":24.71,"lon":67.005,"depthM":500}]},
    requiresFile: false,
  },
  {
    id: "governance-cap",
    method: "GET",
    path: "/api/geoos/governance",
    group: "Verticals",
    description: "Governance capability board: department Q data infrastructure vertical (profiling, validity, ISO 19115 metadata, quality rules, lineage).",
    params: [],
    sampleBody: null,
    requiresFile: false,
  },
  {
    id: "governance-run",
    method: "POST",
    path: "/api/geoos/governance",
    group: "Verticals",
    description: "Data governance on real stored datasets. Sample validates a minimal ISO 19115 core document without touching the database (persistence actions like save-metadata also exist).",
    params: [{ name: "action", in: "body", type: "json", required: true, description: "action: JSON body field (see the route GET capability board for the full schema)." }, { name: "doc", in: "body", type: "json", required: true, description: "doc: metadata document object or JSON string." }],
    sampleBody: {"action":"validate-metadata","doc":{"fileIdentifier":"demo","title":"Demo","abstract":"Minimal valid core metadata.","geographicExtent":{"west":67,"south":24.8,"east":67.1,"north":24.9},"dateStamp":"2026-12-14","metadataContact":"GEO OS","language":"eng","charset":"utf8"}},
    requiresFile: false,
  },
  {
    id: "enterprise-cap",
    method: "GET",
    path: "/api/geoos/enterprise",
    group: "Verticals",
    description: "Enterprise capability board: department S vertical (RBAC policy engine, audit log, usage metering, quotas) with the honest SSO gap note.",
    params: [],
    sampleBody: null,
    requiresFile: false,
  },
  {
    id: "enterprise-run",
    method: "POST",
    path: "/api/geoos/enterprise",
    group: "Verticals",
    description: "Policy evaluation and enterprise state. Sample evaluates the default matrix (admin allowed on admin:manage); mutating actions require the x-geoos-role header to carry an allowed role.",
    params: [{ name: "action", in: "body", type: "json", required: true, description: "action: JSON body field (see the route GET capability board for the full schema)." }, { name: "role", in: "body", type: "json", required: true, description: "role: role name to evaluate." }, { name: "resource", in: "body", type: "json", required: true, description: "resource: one of datasets, projects, exports, admin, api." }, { name: "evalAction", in: "body", type: "json", required: true, description: "evalAction: the action string to test." }],
    sampleBody: {"action":"policy-eval","role":"admin","resource":"admin","evalAction":"manage"},
    requiresFile: false,
  },
  {
    id: "utilities-cap",
    method: "GET",
    path: "/api/geoos/utilities",
    group: "Verticals",
    description: "Utilities capability board: department Z energy and utilities vertical (tracing, isolation, outage, least-cost routing, class location).",
    params: [],
    sampleBody: null,
    requiresFile: false,
  },
  {
    id: "utilities-run",
    method: "POST",
    path: "/api/geoos/utilities",
    group: "Verticals",
    description: "Utility network modeling. Sample traces downstream of a switch on a 6-node network built from nodes and segments.",
    params: [{ name: "action", in: "body", type: "json", required: true, description: "action: JSON body field (see the route GET capability board for the full schema)." }, { name: "nodeId", in: "body", type: "json", required: true, description: "nodeId: the node to trace from." }, { name: "nodes", in: "body", type: "json", required: true, description: "nodes: array of {id, lat, lon, kind} network nodes." }, { name: "segments", in: "body", type: "json", required: true, description: "segments: array of {id, from, to} connections." }],
    sampleBody: {"action":"trace","nodeId":"SW1","nodes":[{"id":"SRC","lat":24.86,"lon":67.0,"kind":"source","customers":0},{"id":"V1","lat":24.861,"lon":67.001,"kind":"valve","customers":0},{"id":"SW1","lat":24.862,"lon":67.002,"kind":"switch","customers":0},{"id":"C1","lat":24.863,"lon":67.0,"kind":"customer","customers":120},{"id":"C2","lat":24.863,"lon":67.002,"kind":"customer","customers":45},{"id":"C3","lat":24.864,"lon":67.003,"kind":"customer","customers":30}],"segments":[{"id":"S1","from":"SRC","to":"V1"},{"id":"S2","from":"V1","to":"SW1"},{"id":"S3","from":"V1","to":"C1"},{"id":"S4","from":"SW1","to":"C2"},{"id":"S5","from":"SW1","to":"C3"}]},
    requiresFile: false,
  },
  {
    id: "surveying-cap",
    method: "GET",
    path: "/api/geoos/surveying",
    group: "Verticals",
    description: "Surveying capability board: department B land surveying vertical (traverse, level runs, stakeout, solar, geodesic).",
    params: [],
    sampleBody: null,
    requiresFile: false,
  },
  {
    id: "surveying-run",
    method: "POST",
    path: "/api/geoos/surveying",
    group: "Verticals",
    description: "Field survey computations. Sample solves the Vincenty inverse between Karachi and Lahore on the WGS84 ellipsoid.",
    params: [{ name: "action", in: "body", type: "json", required: true, description: "action: JSON body field (see the route GET capability board for the full schema)." }, { name: "mode", in: "body", type: "json", required: true, description: "mode: inverse or direct." }, { name: "lat1", in: "body", type: "json", required: true, description: "lat1: origin latitude." }, { name: "lon1", in: "body", type: "json", required: true, description: "lon1: origin longitude." }, { name: "lat2", in: "body", type: "json", required: true, description: "lat2: destination latitude (inverse mode)." }, { name: "lon2", in: "body", type: "json", required: true, description: "lon2: destination longitude (inverse mode)." }],
    sampleBody: {"action":"geodesic","mode":"inverse","lat1":24.86,"lon1":67.01,"lat2":31.5497,"lon2":74.3436},
    requiresFile: false,
  },
  {
    id: "field-cap",
    method: "GET",
    path: "/api/geoos/field",
    group: "Verticals",
    description: "Field capability board: department O GIS field operations vertical (forms, submissions, GPX import, visited coverage, dispatch).",
    params: [],
    sampleBody: null,
    requiresFile: false,
  },
  {
    id: "field-run",
    method: "POST",
    path: "/api/geoos/field",
    group: "Verticals",
    description: "Field operations. Sample computes grid coverage for a short straight track (form and submission actions persist real rows; this sample is read-only).",
    params: [{ name: "action", in: "body", type: "json", required: true, description: "action: JSON body field (see the route GET capability board for the full schema)." }, { name: "points", in: "body", type: "json", required: true, description: "points: track points as {lat, lon} objects or [lat, lon] pairs." }, { name: "radiusM", in: "body", type: "json", required: true, description: "radiusM: visit radius around each point." }, { name: "cellDeg", in: "body", type: "json", required: true, description: "cellDeg: coverage grid cell size in degrees." }, { name: "bbox", in: "body", type: "json", required: true, description: "bbox: [west, south, east, north] grid extent." }],
    sampleBody: {"action":"coverage","points":[[24.86,67.0],[24.8605,67.0],[24.861,67.0],[24.8615,67.0],[24.862,67.0]],"radiusM":50,"cellDeg":0.0005,"bbox":[66.9995,24.8595,67.0005,24.8625]},
    requiresFile: false,
  },

];

export function endpointById(id: string): PlaygroundEndpoint | undefined {
  return ENDPOINTS.find((e) => e.id === id);
}

// ---------------------------------------------------------------------------
// buildRequest: constructs the real HTTP request from the catalogue + values
// ---------------------------------------------------------------------------

function isEmptyValue(v: unknown): boolean {
  if (v === undefined || v === null) return true;
  if (typeof v === "string" && v.trim() === "") return true;
  return false;
}

function shellQuoteEscape(s: string): string {
  return s.replace(/'/g, "'\\''");
}

function coerceValue(p: PlaygroundParam, raw: unknown): unknown {
  if (p.type === "json") {
    if (typeof raw !== "string") return raw;
    try {
      return JSON.parse(raw) as unknown;
    } catch (e) {
      throw new Error(`param "${p.name}" is not valid JSON: ${(e as Error).message}`);
    }
  }
  const s = typeof raw === "string" ? raw.trim() : String(raw);
  if (p.type === "number" || p.type === "integer") {
    const n = Number(s);
    if (!Number.isFinite(n)) throw new Error(`param "${p.name}" is not a number: got "${s}"`);
    if (p.type === "integer" && !Number.isInteger(n)) throw new Error(`param "${p.name}" must be an integer: got "${s}"`);
    return n;
  }
  if (p.type === "boolean") {
    if (s === "true") return true;
    if (s === "false") return false;
    throw new Error(`param "${p.name}" must be "true" or "false": got "${s}"`);
  }
  return s;
}

export function buildRequest(endpoint: PlaygroundEndpoint, paramValues: ParamValues, origin = ""): BuiltRequest {
  const query: string[] = [];
  const pathVals = new Map<string, string>();
  const bodyObj: Record<string, unknown> = {};
  const formPairs: { name: string; value: string }[] = [];

  for (const p of endpoint.params) {
    if (p.type === "file") {
      // File bytes never travel through paramValues; the caller attaches the
      // real File to the FormData at send time and validates presence there
      // with the same verbatim missingError text. buildRequest always renders
      // the url and the curl template (with a -F placeholder) so the request
      // preview works before a file is picked.
      continue;
    }
    const raw = paramValues[p.name];
    if (isEmptyValue(raw)) {
      if (p.required) {
        throw new Error(p.missingError ?? `missing required ${p.in} param "${p.name}" for ${endpoint.method} ${endpoint.path}`);
      }
      continue;
    }
    const val = coerceValue(p, raw);
    if (p.in === "query") {
      query.push(`${encodeURIComponent(p.name)}=${encodeURIComponent(String(val))}`);
    } else if (p.in === "path") {
      pathVals.set(p.name, encodeURIComponent(String(val)));
    } else if (p.in === "body") {
      bodyObj[p.name] = val;
    } else {
      formPairs.push({ name: p.name, value: String(val) });
    }
  }

  const urlPath = endpoint.path.replace(/\{(\w+)\}/g, (_match, name: string) => {
    const v = pathVals.get(name);
    if (v === undefined) {
      throw new Error(`missing required path param "${name}" for ${endpoint.method} ${endpoint.path}`);
    }
    return v;
  });

  const url = `${origin}${urlPath}${query.length ? `?${query.join("&")}` : ""}`;
  const sendJsonBody = endpoint.sampleBody !== null && !endpoint.requiresFile;
  const body = sendJsonBody ? JSON.stringify(bodyObj) : null;
  const headers: Record<string, string> = body !== null ? { "Content-Type": "application/json" } : {};

  const parts: string[] = ["curl -s"];
  if (endpoint.method !== "GET") parts.push("-X", endpoint.method);
  parts.push(`'${url}'`);
  if (body !== null) {
    parts.push("-H", "'Content-Type: application/json'");
    parts.push("-d", `'${shellQuoteEscape(body)}'`);
  }
  if (endpoint.requiresFile) {
    for (const fp of formPairs) {
      parts.push("-F", `'${fp.name}=${shellQuoteEscape(fp.value)}'`);
    }
    parts.push("-F", `'${endpoint.fileField ?? "file"}=@/path/to/your-file.tif'`);
  }

  return { method: endpoint.method, url, headers, body, curl: parts.join(" ") };
}

// ---------------------------------------------------------------------------
// describeResponse: parses JSON when possible, sizes, content type, latency
// ---------------------------------------------------------------------------

export function describeResponse(status: number, headers: Headers, bodyText: string, latencyMs: number): DescribedResponse {
  const headerList: ResponseHeader[] = [];
  headers.forEach((value, name) => {
    headerList.push({ name, value });
  });
  const contentType = headers.get("content-type") ?? "(none)";
  let isJson = false;
  let json: unknown = null;
  let jsonError: string | null = null;
  try {
    json = JSON.parse(bodyText) as unknown;
    isJson = true;
  } catch (e) {
    jsonError = (e as Error).message;
  }
  return {
    status,
    ok: status >= 200 && status < 300,
    contentType,
    sizeBytes: new TextEncoder().encode(bodyText).length,
    latencyMs,
    isJson,
    json,
    jsonError,
    headers: headerList,
    bodyText,
  };
}
