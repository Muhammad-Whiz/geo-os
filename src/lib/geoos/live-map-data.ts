// Generated from public/geoos/live-map.json (hand curated live feature mapping).
// Keep in sync with scripts/geoos-live-map.mjs curation notes.
export const LIVE_MAP: { live: Record<string, { tool: string; gaps: string[]; note?: string }>; partial: Record<string, { tool: string; gaps: string[]; note?: string }> } = {
 "live": {
  "A-020": {
    "tool": "Data app attribute table + map identify",
    "gaps": [
      "conditional formatting",
      "incremental serving beyond ~50k rows"
    ]
  },
  "A-029": {
    "tool": "Map app layer tree",
    "gaps": [
      "nested groups",
      "drag reorganization (buttons provided instead)",
      "undo of visibility"
    ]
  },
  "A-038": {
    "tool": "Analysis buffer",
    "gaps": [
      "field-driven distances",
      "cap/join/side options",
      "dissolve by attribute"
    ],
    "note": "fixed-distance buffers with recorded parameters; geodesic approximation disclosed in the tool"
  },
  "A-054": {
    "tool": "Analysis summarize by area",
    "gaps": [
      "weighted statistics",
      "min/max beyond count/sum/mean are included",
      "unmatched handling reports outside-count"
    ]
  },
  "A-062": {
    "tool": "Analysis select by location",
    "gaps": [
      "predicate set limited to within-distance and inside-polygon",
      "selection composition with interactive selection"
    ]
  },
  "A-066": {
    "tool": "Map measure tool",
    "gaps": [
      "planar mode (geodesic only)",
      "angle measurement limited to segment bearings"
    ]
  },
  "A-070": {
    "tool": "Map notes (location-anchored markup)",
    "gaps": [
      "assignee tracking",
      "reply threads",
      "thread import/export"
    ]
  },
  "A-053": {
    "tool": "Analysis nearest feature",
    "gaps": [
      "batch k-nearest capped at 2000 features per run",
      "planar mode"
    ]
  },
  "B-003": {
    "tool": "Analysis missing line",
    "gaps": [
      "multi-setup session storage"
    ]
  },
  "B-008": {
    "tool": "Analysis area and perimeter",
    "gaps": [
      "arc/curve segments",
      "traverse closure editing"
    ]
  },
  "C-018": {
    "tool": "Analysis spot elevation (Open-Meteo Copernicus DEM GLO-90)",
    "gaps": [
      "TIN/grid/point surface sources",
      "snap to survey points"
    ],
    "note": "batch sampling along drawn lines included; slope is an approximate estimate from offset samples"
  },
  "O-025": {
    "tool": "Map measure + save observation + GPS position button",
    "gaps": [
      "native field app packaging"
    ]
  },
  "T-022": {
    "tool": "Data app GeoJSON export",
    "gaps": [
      "property type coercion",
      "non-WGS84 CRS declaration (export is RFC 7946 WGS84)"
    ]
  },
  "T-027": {
    "tool": "Data app CSV export",
    "gaps": [
      "CSVW schema metadata",
      "styled Excel workbooks",
      "geometry as WKT"
    ]
  },
  "A-006": {
    "tool": "Data app import/export",
    "gaps": [
      "export to shapefile and KML (export is GeoJSON and CSV today)"
    ],
    "note": "import verified end to end: GeoJSON, CSV/WKT, KML, KMZ, zipped shapefile, GeoPackage, GML and DXF with real fixtures; export: GeoJSON with precision control and CSV"
  }
 },
 "partial": {
  "A-001": {
    "tool": "Projects app",
    "gaps": [
      "query definitions",
      "tool settings persistence",
      "bookmarks beyond saved view"
    ]
  },
  "A-048": {
    "tool": "Converter + single canvas CRS",
    "gaps": [
      "true on-the-fly multi-CRS layer rendering"
    ]
  },
  "A-052": {
    "tool": "Analysis classify + attribute read",
    "gaps": [
      "match policies (all matches, largest overlap)",
      "line/polygon predicates",
      "cardinality reporting"
    ]
  },
  "A-067": {
    "tool": "Map coordinate readout (DD, DMS, UTM)",
    "gaps": [
      "live raster/DEM value under cursor",
      "user-chosen alternate CRS beyond UTM"
    ]
  },
  "A-073": {
    "tool": "Map custom XYZ basemap",
    "gaps": [
      "MBTiles/PMTiles archives",
      "vector tile styles"
    ]
  },
  "D-008": {
    "tool": "Map scale control",
    "gaps": [
      "style variants",
      "representative fraction and verbal scale text"
    ]
  },
  "D-010": {
    "tool": "Map graticule",
    "gaps": [
      "projected coordinate grids",
      "frame ticks",
      "label format beyond DD and DMS"
    ]
  },
  "P-049": {
    "tool": "Place app geocode result signals",
    "gaps": [
      "composite confidence scoring",
      "spatial implausibility engine",
      "batch reports"
    ]
  },
  "Q-026": {
    "tool": "Data app guided import with preview and validation",
    "gaps": [
      "guided import wizard UI (preview-before-commit flow)"
    ]
  },
  "A-014": {
    "tool": "Raster ingest and display (GeoTIFF, COG)",
    "gaps": [
      "stretch modes beyond per band min/max (percentage, standard deviation)",
      "palette and multi-band combination UI",
      "reprojection of non WGS84 rasters",
      "IMG and NetCDF formats",
      "overview and pyramid management"
    ],
    "note": "GeoTIFF/COG drivers parse real files (geotiff.js): width, height, bands, bits, nodata, tiling, EPSG geokeys, bbox and per band stats; RGBA preview PNG with nodata transparency renders on the map via image overlay plus a WGS84 footprint polygon; non WGS84 CRS stored honestly without reprojection"
  },
  "W-031": {
    "tool": "Converter + measure",
    "gaps": [
      "MGRS/USNG/national grids",
      "batch conversion",
      "datum transformation parameters"
    ]
  },
  "D-001": {
    "tool": "Print layout sheet (Map app print action)",
    "gaps": [
      "arbitrary page sizes and orientation",
      "multiple coordinated map frames",
      "legend builder and template gallery",
      "PDF/X and CMYK export"
    ],
    "note": "A4 portrait sheet from live map state: title block, map snapshot, north arrow, computed scale bar, center coordinates in DD, DMS and MGRS, layer, sketch and notes tables; printed through the browser print pipeline"
  }
 },
};
