// GEO OS live feature mapping: scans the 1,290-feature master catalogue and
// marks features as live ONLY where a genuinely working GEO OS capability backs
// them. Conservative keyword rules with negative guards; output is audited by
// hand before the mapping is published. Writes public/geoos/live-map.json.
import { readFileSync, writeFileSync } from "node:fs";

const cat = JSON.parse(readFileSync("public/geoos/catalogue.json", "utf8"));

// Each capability: id, tool label, match keywords (against name+description,
// lowercased), negative keywords that disqualify a hit.
const CAPS = [
  {
    id: "projects",
    label: "Projects app (persistent project containers with layers and saved views)",
    kw: ["project file", "project container", "project bundle", "project template", "project package", "workspace file", "project document", "project artifact", "project handoff", "project hand-off", "save a project", "saved project", "open a project", "project store", "project schema"],
    neg: ["plugin project", "code project", "billing project", "quotes for"],
  },
  {
    id: "map-canvas",
    label: "Map app (interactive web map canvas with pan, zoom and basemap switching)",
    kw: ["basemap", "base map", "map canvas", "interactive map", "web map", "map view", "map rendering", "tile basemap", "map background", "slippy map", "pan and zoom", "map navigation", "web mapping"],
    neg: ["3d", "globe in", "print", "paper", "atlas layout", "layout"],
  },
  {
    id: "draw-sketch",
    label: "Map app sketch tools (draw point, line and polygon features on the map)",
    kw: ["draw", "sketch", "digitiz", "create features", "create new features", "capture geometry", "heads-up digitizing", "edit geometry", "vertex editing"],
    neg: ["3d", "tablet", "stylus", "handwriting", "drawing production", "drawing rules"],
  },
  {
    id: "feature-info",
    label: "Map app feature information (click a feature to read its attributes)",
    kw: ["attribute inspection", "identify tool", "feature information", "feature info", "popup", "attribute viewer", "inspect attributes", "view attributes", "attribute table", "click a feature", "attribute query", "attributes of a feature", "feature details", "select a feature and view"],
    neg: ["3d", "image table"],
  },
  {
    id: "layer-style",
    label: "Map app layer styling (per-layer color and visibility control)",
    kw: ["layer visibility", "toggle layers", "layer styling", "symbology", "change the color of a layer", "style layers", "layer color", "simple styling", "single symbol", "layer transparency", "layer opacity", "turn layers on", "layer order", "legend for layers"],
    neg: ["3d", "print", "layout legend", "thematic mapping standards"],
  },
  {
    id: "measure-distance",
    label: "Map measure tool (geodesic line length)",
    kw: ["measure distance", "distance measurement", "measure the distance", "distance tool", "measuring distances", "length measurement", "measure line", "measure the length", "path length", "distance and bearing", "distance between two"],
    neg: ["3d", "network", "river", "road centerline", "stream", "pipeline route length in km of network"],
  },
  {
    id: "measure-area",
    label: "Map measure tool (polygon area)",
    kw: ["measure area", "area measurement", "polygon area", "area of a polygon", "area tool", "measure the area", "area and perimeter", "calculate area"],
    neg: ["3d", "farm", "field boundary for subsidies", "net area with exclusions"],
  },
  {
    id: "buffer",
    label: "Analysis buffer tool (geodesic buffer generation)",
    kw: ["buffer", "buffers around", "buffer zone", "buffer analysis", "proximity zone", "radius around"],
    neg: ["3d", "riparian buffer design standards", "riparian buffer width"],
  },
  {
    id: "area-perimeter",
    label: "Analysis geometry statistics (area, perimeter, vertex counts)",
    kw: ["perimeter", "area and length", "polygon geometry", "geometry statistics", "geometry properties", "vertex count", "shape metrics", "compactness", "area calculation", "compute area"],
    neg: ["3d"],
  },
  {
    id: "centroid",
    label: "Analysis centroid tool",
    kw: ["centroid", "center of mass", "representative point", "label point", "polygon center"],
    neg: ["3d"],
  },
  {
    id: "convex-hull",
    label: "Analysis convex hull tool",
    kw: ["convex hull", "hull of", "bounding geometry of points", "minimum bounding", "envelope", "extent of a dataset", "bounding box", "extent polygon"],
    neg: ["3d", "minimum bounding volume"],
  },
  {
    id: "point-in-polygon",
    label: "Analysis point-in-polygon classification",
    kw: ["point in polygon", "point-in-polygon", "spatial join", "point falls within", "inside which polygon", "which polygon contains", "spatial selection by location", "intersect tool", "point coverage", "overlay analysis", "polygon overlay"],
    neg: ["3d", "raster overlay", "topology overlay rules", "network"],
  },
  {
    id: "elevation-sample",
    label: "Analysis elevation sampling (Open-Meteo elevation service)",
    kw: ["elevation of a point", "elevation query", "spot elevation", "elevation at a point", "height at a point", "point elevation", "elevation sample", "spot height", "elevation value"],
    neg: ["3d", "contour", "dem generation", "lidar", "drone", "photogrammetry"],
  },
  {
    id: "geojson-import",
    label: "Data app (GeoJSON file import with validation)",
    kw: ["geojson", "json vector", "import vector data", "vector file import", "load vector data", "import gis data", "ingest vector", "data ingestion", "file import", "import data files", "import and open"],
    neg: ["shapefile import", "import shapefile", "kml", "gml", "dxf", "dwg", "geopackage import", "gpkg", "las", "tif", "geotiff", "raster import", "netcdf", "hdf", "csv import", "autocad", "revit", "ifc"],
  },
  {
    id: "csv-import",
    label: "Data app (CSV table import with coordinate columns or WKT)",
    kw: ["csv", "spreadsheet import", "excel table", "table import", "tabular data import", "wkt", "coordinates in a spreadsheet", "address table", "latitude and longitude columns"],
    neg: ["database table publishing", "trend table", "report table"],
  },
  {
    id: "export-geojson",
    label: "Data and Map apps (GeoJSON export)",
    kw: ["export geojson", "geojson export", "export vector data", "export data in", "data export", "export features", "download the data", "share datasets", "export formats"],
    neg: ["pdf export", "report export", "cad export", "dxf", "kml export", "kml/kmz", "kmz", "shapefile export", "export shapefile", "geopackage", "gpkg", "3d", "raster export"],
  },
  {
    id: "dataset-catalogue",
    label: "Data app (dataset list with counts, bbox and metadata)",
    kw: ["data catalog", "dataset catalog", "metadata catalog", "dataset inventory", "catalog of datasets", "data inventory", "dataset discovery", "browse datasets", "dataset listing", "catalogue of data", "data register", "search the catalog", "searchable catalog"],
    neg: ["imagery catalog", "stac", "satellite catalog", "image catalog", "service catalog", "wms catalog", "arcgis", "ogc api"],
  },
  {
    id: "crs-wgs84-mercator",
    label: "Converter (WGS84 to Web Mercator and back)",
    kw: ["web mercator", "epsg:3857", "epsg 3857", "pseudo-mercator", "coordinate conversion", "coordinate transformation", "reprojection", "on-the-fly reprojection", "coordinate reference system conversion", "transform coordinates", "convert coordinates", "lat/lon conversion", "crs conversion", "projections supported", "project coordinates"],
    neg: ["3d", "print", "grid for cadastral", "national grid of", "layout", "state plane", "nztm", "igd", "etrs", "nad83", "nad27", "osgb", "irish grid", "jgd", "korean grid", "indian grid", "dhdn", "lv95", "sweref", "itrf", "epoch"],
  },
  {
    id: "crs-utm",
    label: "Converter (WGS84 to UTM zone coordinates)",
    kw: ["utm", "universal transverse mercator", "utm zone"],
    neg: ["3d"],
  },
  {
    id: "dms-format",
    label: "Converter (decimal degrees and DMS formatting)",
    kw: ["dms", "degrees minutes seconds", "decimal degrees", "coordinate format", "format coordinates", "display coordinates in", "sexagesimal"],
    neg: ["3d"],
  },
  {
    id: "geocoding",
    label: "Place app (address and place search via Nominatim)",
    kw: ["geocoding", "geocode", "address search", "place search", "search for an address", "address lookup", "forward geocoding", "reverse geocoding", "poi search", "search places", "find a place", "search by place"],
    neg: ["batch geocoding of a database", "geocoding thousands", "address cleaning", "australian", "uk addresses", "japan", "canada", "india specific"],
  },
  {
    id: "weather-forecast",
    label: "Place app (current conditions and 7 day forecast via Open-Meteo)",
    kw: ["weather forecast", "current weather", "weather data", "temperature forecast", "daily forecast", "weather conditions", "rainfall forecast", "forecast data", "hourly weather", "precipitation forecast", "climate normals for a place", "weather at a site", "weather service"],
    neg: ["historical reanalysis archive", "era5", "climate projection", "cmip", "downscaling", "trend analysis over decades", "insurance", "parametric", "irrigation scheduling engine", "crop model", "agricultural model", "energy demand model", "wind resource assessment", "solar resource assessment", "flood forecast", "glofas"],
  },
  {
    id: "routing",
    label: "Place app (driving route with distance and duration via OSRM)",
    kw: ["route planning", "routing", "shortest path", "route between", "drive time", "travel time", "route optimization", "network route", "turn-by-turn", "isochrone", "drive-time", "service area by drive", "route distance", "road network routing", "vehicle routing"],
    neg: ["fleet", "multi-vehicle", "driver", "delivery", "dispatch", "courier", "last mile", "ev charging", "traffic-aware live", "rail", "transit", "gtfs", "flight", "maritime", "vessel", "shipping", "port", "optimization solver", "vrp", "team routes", "territory"],
  },
  {
    id: "api-health",
    label: "Status app (honest platform and service status board)",
    kw: ["health check", "service status", "status page", "system health", "health endpoint", "monitor the platform", "service monitoring", "uptime monitoring", "api monitoring", "platform diagnostics", "diagnostics", "error tracking", "error reporting"],
    neg: ["camera", "sensor health", "drone health", "device health", "equipment", "infrastructure asset health", "network equipment"],
  },
];

const matched = {};
for (const cap of CAPS) matched[cap.id] = [];

for (const f of cat) {
  const text = (f.name + " " + f.description).toLowerCase();
  for (const cap of CAPS) {
    if (cap.kw.some((k) => text.includes(k)) && !cap.neg.some((n) => text.includes(n))) {
      matched[cap.id].push(f.id);
    }
  }
}

// report
let totalLive = 0;
const seen = new Set();
for (const cap of CAPS) {
  const ids = matched[cap.id].filter((id) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  totalLive += ids.length;
  console.log(`\n== ${cap.id} (${matched[cap.id].length} raw, ${ids.length} new) ${cap.label}`);
  const names = matched[cap.id].slice(0, 60).map((id) => {
    const f = cat.find((x) => x.id === id);
    return `${f.id} ${f.name}`;
  });
  console.log(names.join(" | "));
}

const out = {};
for (const cap of CAPS) out[cap.id] = { label: cap.label, features: matched[cap.id] };
writeFileSync("public/geoos/live-map.json", JSON.stringify(out, null, 1));
console.log(`\nTOTAL live-mapped features (deduped): ${totalLive} of ${cat.length}`);
