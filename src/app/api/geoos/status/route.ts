import { LIVE_MAP as liveMap } from "@/lib/geoos/live-map-data";
import { registryCounts } from "@/lib/geoos/feature-registry";
import { db } from "@/lib/db";
import { jsonError } from "@/lib/geoos/http";

export const dynamic = "force-dynamic";

const CAPABILITY_BOARD = [
  { capability: "Interactive map canvas (OSM, satellite, topo, custom XYZ)", surface: "Map app", state: "live" },
  { capability: "Sketch drawing: point, line, polygon, notes", surface: "Map app", state: "live" },
  { capability: "Geodesic measure: distance, area, bearing, units", surface: "Map app", state: "live" },
  { capability: "Dataset ingestion: GeoJSON, CSV/WKT, KML, KMZ, zipped shapefile, GeoPackage, GML, DXF, GeoTIFF/COG", surface: "Data app", state: "live" },
  { capability: "Attribute table with sort, search, stats, map sync", surface: "Data app", state: "live" },
  { capability: "GeoJSON export with precision control, CSV export", surface: "Data app", state: "live" },
  { capability: "Buffer, summarize by area, select by location, nearest feature", surface: "Analysis app", state: "live" },
  { capability: "Missing line, area/perimeter, spot elevation", surface: "Analysis app", state: "live" },
  { capability: "Coordinate conversion: DD, DMS, UTM, Web Mercator, MGRS forward and inverse", surface: "Converter app", state: "live" },
  { capability: "Print layout sheet from live map state (title block, snapshot, scale bar, tables)", surface: "Map app", state: "live" },
  { capability: "Place search (Nominatim), climate forecast (Open-Meteo)", surface: "Place app", state: "live" },
  { capability: "Driving route (OSRM), elevation (Copernicus DEM GLO-90)", surface: "Place app", state: "live" },
  { capability: "Persistent projects, layers, saved views (SQLite/Postgres)", surface: "Projects app", state: "live" },
  { capability: "1,290 feature catalogue with live/planned status per feature", surface: "Catalogue app", state: "live" },
  { capability: "GeoPackage, GML, DXF import drivers", surface: "Data app", state: "live" },
  { capability: "Raster ingest and display: GeoTIFF/COG drivers, nodata-aware RGBA preview, footprint, stats", surface: "Data app + Map", state: "partial" },
  { capability: "NDVI, remote sensing pipelines and raster analysis beyond ingest", surface: "Remote sensing", state: "planned" },
  { capability: "3D globe and terrain", surface: "3D", state: "planned" },
  { capability: "Multiuser roles and permissions", surface: "Enterprise", state: "planned" },
  { capability: "USNG formatting variants and national CRS families", surface: "Converter", state: "planned" },
  { capability: "Full layout composer: page sizes, multi-frame, legend builder, PDF/X", surface: "Cartography", state: "planned" },
];

export async function GET() {
  try {
    const liveMapObj = liveMap as { live: Record<string, { tool: string }>; partial: Record<string, { tool: string }> };
    const liveIds = Object.keys(liveMapObj.live);
    const partialIds = Object.keys(liveMapObj.partial);
    let dbState: { ok: boolean; error: string | null; projects: number; datasets: number } = { ok: false, error: null, projects: 0, datasets: 0 };
    try {
      const [projects, datasets] = await Promise.all([db.geoOsProject.count(), db.geoOsDataset.count()]);
      dbState = { ok: true, error: null, projects, datasets };
    } catch (e) {
      dbState = { ok: false, error: e instanceof Error ? e.message : String(e), projects: 0, datasets: 0 };
    }
    const rc = registryCounts();
    return Response.json({
      version: "1.3.0",
      catalogue: { features: 1290, departments: 26, live: liveIds.length, partial: partialIds.length, planned: 1290 - liveIds.length - partialIds.length },
      coveragePct: Number(((liveIds.length / 1290) * 100).toFixed(1)),
      registry: {
        entries: rc.entries,
        live: rc.live,
        partial: rc.partial,
        planned: rc.planned,
        source: "src/lib/geoos/feature-registry.json (append entries there, rerun scripts/geoos-live-map.mjs and scripts/verify-registry.mjs)",
      },
      db: dbState,
      capabilities: CAPABILITY_BOARD,
      liveFeatureIds: liveIds,
      partialFeatureIds: partialIds,
      roadmapBasis: "docs/08_IMPLEMENTATION_ROADMAP.md: full catalogue is a multi-year program (6,900 to 13,300 engineer-days estimated); this build ships the Phase 1-2 core slice with every shipped capability browser verified",
    });
  } catch (e) {
    return jsonError(500, e instanceof Error ? e.message : String(e));
  }
}
