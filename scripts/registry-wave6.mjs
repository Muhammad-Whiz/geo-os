// Wave 6 registry update: adds the survey, governance, enterprise, utilities,
// surveying and field entries with verifier evidence, and upgrades the four
// partial entries the wave closed. Idempotent: rerunning updates in place.
import fs from "node:fs";
const path = "./src/lib/geoos/feature-registry.json";
const reg = JSON.parse(fs.readFileSync(path, "utf8"));

const NEW = [
  { id: "N-002", status: "live", tool: "Survey app IDW bathymetric gridding", gaps: ["TIN and kriging variants", "anisotropic scaling"], evidence: "Wave 6 IDW gridding with power parameter and per-grid stats; contours and inundation derive from the same grid (verify-survey-coastal 26/26 with a planted 500 m spike rejected by robust MAD z-score).", app: "Survey", gap: "TIN and kriging variants" },
  { id: "N-007", status: "live", tool: "Survey app marching squares contours and shoalest sounding selection", gaps: ["contour smoothing and labelling"], evidence: "Wave 6 marching squares with linear edge interpolation over the IDW grid plus chart-style shoalest per cell (verify-survey-coastal 26/26).", app: "Survey", gap: "contour smoothing and labelling" },
  { id: "N-016", status: "live", tool: "Survey app SLR bathtub inundation with sea connectivity", gaps: ["hydrodynamic routing", " tidal datum integration"], evidence: "Wave 6 flood fill from border water cells; interior depressions below sea level stay dry (verified on an 11x11 beach wedge: 88 of 121 cells flood at 1 m, 121 at 100 m).", app: "Survey", gap: "hydrodynamic routing" },
  { id: "Q-010", status: "live", tool: "Governance app ISO 19115 core metadata editor", gaps: ["full 19115 profile", "XML export"], evidence: "Wave 6 metadata drafting from the real dataset row, JSON persistence in geo_os_metadata with server-recomputed valid flag and issue count, round-trip identical (verify-governance 39/39).", app: "Governance", gap: "full 19115 profile and XML export" },
  { id: "Q-011", status: "live", tool: "Governance app metadata validation", gaps: ["schema-driven custom profiles"], evidence: "Wave 6 eight required-element checklist with WGS84 domain checks; removed elements flagged verbatim (verify-governance 39/39).", app: "Governance", gap: "schema-driven custom profiles" },
  { id: "Q-014", status: "live", tool: "Governance app lineage edge list", gaps: ["column-level lineage", "graph visual layout"], evidence: "Wave 6 real database edges dataset-to-layer-to-project plus dataset-to-metadata with live counts (verify-governance 39/39).", app: "Governance", gap: "column-level lineage and graph layout" },
  { id: "Q-017", status: "live", tool: "Governance app quality rule engine", gaps: ["cross-dataset rules", "scheduled runs"], evidence: "Wave 6 six rule kinds (required attribute, numeric range, allowed values, non-empty geometry, area range, bbox containment) with exact violation counts on planted fixtures (verify-governance 39/39).", app: "Governance", gap: "cross-dataset rules and schedules" },
  { id: "Q-018", status: "live", tool: "Governance app data profiling reports", gaps: ["incremental profiling beyond memory scale"], evidence: "Wave 6 per-column type inference, null/unique counts, numeric min/max/mean/stddev with 10-bin histograms and top-5 categories, all exact on planted data (verify-governance 39/39).", app: "Governance", gap: "incremental profiling beyond memory scale" },
  { id: "Q-019", status: "live", tool: "Governance app geometry validity profiling", gaps: ["pinch and spike detection", "covers beyond the 2000 segment cap"], evidence: "Wave 6 six RFC 7946 rules with per-feature offender indices; planted bowtie self-intersection detected exactly (verify-governance 39/39).", app: "Governance", gap: "pinch and spike detection" },
  { id: "S-004", status: "live", tool: "Admin app RBAC policy engine over persisted grants", gaps: ["identity provider binding (roles presented via x-geoos-role)", "row and column level security"], evidence: "Wave 6 persisted grant rows, allow/deny with verbatim reasons, self-enforcing mutating endpoints: viewer denied 403 with a persisted policy.denied audit row (verify-enterprise 23/23).", app: "Admin", gap: "identity provider binding" },
  { id: "S-005", status: "live", tool: "Admin app custom roles and permission matrix", gaps: ["role hierarchies"], evidence: "Wave 6 custom role grant round trip; custom-role datasets:write allowed after grant (verify-enterprise 23/23).", app: "Admin", gap: "role hierarchies" },
  { id: "S-016", status: "live", tool: "Admin app usage metering", gaps: ["per-key attribution"], evidence: "Wave 6 real upsert counters on route and UTC day; increments asserted across calls (verify-enterprise 23/23).", app: "Admin", gap: "per-key attribution" },
  { id: "S-018", status: "live", tool: "Admin app resource quotas", gaps: ["hard enforcement middleware"], evidence: "Wave 6 quotas persisted in the documented __quota__ grant convention with live snapshot bars over real database counts (verify-enterprise 23/23).", app: "Admin", gap: "hard enforcement middleware" },
  { id: "S-019", status: "live", tool: "Admin app quota projection and budget alerts", gaps: ["seasonality in the trend model"], evidence: "Wave 6 least squares projection over real daily totals with days-to-limit and the 80 percent alert flag (verify-enterprise 23/23).", app: "Admin", gap: "seasonality" },
  { id: "S-020", status: "live", tool: "Admin app append-only audit log", gaps: ["export and retention policy"], evidence: "Wave 6 immutable audit rows for mutations and policy denials with identical verbatim policy reasons in detail (verify-enterprise 23/23).", app: "Admin", gap: "export and retention policy" },
  { id: "Z-006", status: "live", tool: "Utilities app outage footprint and restoration ordering", gaps: ["crew scheduling optimisation"], evidence: "Wave 6 greedy restoration that provably restores all customers with per-step customer counts on a hand-built network (verify-survey-utilities 30/30).", app: "Utilities", gap: "crew scheduling optimisation" },
  { id: "Z-008", status: "live", tool: "Utilities app least-cost route alternatives", gaps: ["multiple ranked alternatives", "cost surfaces from raster data"], evidence: "Wave 6 A* with 8-neighbourhood, diagonal cost fixed (geometric step length), and a wall constraint forcing 62 penalised cells (verify-survey-utilities 30/30).", app: "Utilities", gap: "multiple ranked alternatives" },
  { id: "Z-009", status: "live", tool: "Utilities app constraint screening for routing", gaps: ["soft versus hard constraint classes"], evidence: "Wave 6 point-in-polygon cell penalties with oriented [lat, lon] rings; detour length and penalty cost both verified (verify-survey-utilities 30/30).", app: "Utilities", gap: "soft versus hard constraint classes" },
  { id: "Z-010", status: "live", tool: "Utilities app 49 CFR 192.5 class location analysis", gaps: ["structure counts from live imagery"], evidence: "Wave 6 sliding one-mile windows with 220-yard building counts, Class 1 to 4 including the 4-story rule, along-distance restricted to each window (verify-survey-utilities 30/30).", app: "Utilities", gap: "live structure counts" },
  { id: "B-010", status: "live", tool: "Surveying app traverse entry and closure analysis", gaps: ["GNSS vector input"], evidence: "Wave 6 closed traverse on a local tangent plane: exact square closes at 1 in 4e14 with 10000.00 m2 area; a 0.5 degree bearing error yields the analytic 0.87 m misclosure (verify-surveying 36/36).", app: "Surveying", gap: "GNSS vector input" },
  { id: "B-011", status: "partial", tool: "Surveying app compass (Bowditch) traverse adjustment", gaps: ["transit rule variant", "Crandall variant", "least squares adjustment"], evidence: "Wave 6 compass rule proportional-to-length distribution verified (verify-surveying 36/36); the transit and Crandall variants remain planned and are not claimed.", app: "Surveying", gap: "transit and Crandall variants" },
  { id: "O-005", status: "live", tool: "Field app custom data collection forms", gaps: ["form logic branching"], evidence: "Wave 6 persisted form definitions with server-side schema validation and verbatim duplicate-key or select-without-options rejections (verify-field 28/28).", app: "Field", gap: "form logic branching" },
  { id: "O-014", status: "live", tool: "Field app real-time submission validation", gaps: ["QA flag workflows"], evidence: "Wave 6 per-field coercion with verbatim issues for missing required, out-of-range, unlisted options and unknown keys (verify-field 28/28).", app: "Field", gap: "QA flag workflows" },
];

const UPGRADES = [
  { id: "N-013", status: "live", tool: "Survey app DSAS-style transect change analysis", gaps: ["shoreline extraction from imagery"], evidence: "Wave 6 perpendicular transects from a baseline with NSM, SCE-compatible offsets and end point rate: two 40 m offsets yield 80 m NSM at 20 years (verify-survey-coastal 26/26).", app: "Survey", gap: "shoreline extraction from imagery" },
  { id: "N-018", status: "live", tool: "Survey app NOAA CO-OPS tide ingestion with reduced harmonic fit", gaps: ["full constituent set", "non-US station coverage"], evidence: "Wave 6 real water levels (station 8410140: 3057 observations, max 6.272 m) plus a least squares M2/S2/K1/O1 fit with residual RMS 0.3188 m (verify-survey-coastal 26/26).", app: "Survey", gap: "full constituent set and non-US coverage" },
  { id: "Z-003", status: "live", tool: "Utilities app connectivity tracing and isolation planning", gaps: ["directed and switch-aware tracing"], evidence: "Wave 6 upstream/downstream as closure semantics with BFS verification of every closure set; minimal valve or switch isolation proven by independent re-traversal (verify-survey-utilities 30/30).", app: "Utilities", gap: "directed and switch-aware tracing" },
  { id: "O-011", status: "live", tool: "Field app dispatch summary board", gaps: ["assignment dispatch to devices"], evidence: "Wave 6 per-form submission counts, last recorded time, geometry coverage and UTC today counts from real rows (verify-field 28/28).", app: "Field", gap: "assignment dispatch to devices" },
];

for (const u of UPGRADES) {
  const e = reg.entries.find((x) => x.id === u.id);
  if (!e) throw new Error(`upgrade target ${u.id} missing`);
  e.status = u.status;
  e.tool = u.tool;
  e.gaps = u.gaps;
  e.evidence = u.evidence;
  e.app = u.app;
  e.gap = u.gap;
}
for (const n of NEW) {
  if (!reg.entries.find((x) => x.id === n.id)) reg.entries.push(n);
}
reg.entries.sort((a, b) => a.id.localeCompare(b.id));
fs.writeFileSync(path, JSON.stringify(reg, null, 2) + "\n");

const live = reg.entries.filter((e) => e.status === "live").length;
const partial = reg.entries.filter((e) => e.status !== "live").length;
console.log(`entries ${reg.entries.length}, live ${live}, partial ${partial}, planned ${1290 - reg.entries.length} (${((live / 1290) * 100).toFixed(1)} percent live)`);

// Wave 7 additions (topo + rs) - appended idempotently: guarded by existence.
const W7 = [
  { id: "C-008", status: "live", tool: "Topo app gridded DEM interpolation", gaps: ["kriging and variogram variants live in Research", "anisotropic models"], evidence: "Wave 7 IDW gridding from scattered elevation points with exact at-point recovery on a planted plane (verify-topo 23/23).", app: "Topo", gap: "kriging variants covered in Research" },
  { id: "C-014", status: "live", tool: "Topo app contour generation", gaps: ["smoothing and generalization (C-016 stays planned)", "label placement"], evidence: "Wave 7 marching squares with linear edge interpolation over the DEM grid; contour geojson MultiLineString per level (verify-topo 23/23).", app: "Topo", gap: "smoothing and generalization" },
  { id: "C-018", status: "live", tool: "Topo app spot elevation queries", gaps: ["adaptive densification (C-019 stays planned)"], evidence: "Wave 7 bilinear spot queries with honest inside/outside flags; outside queries return nearest-cell values flagged, not faked (verify-topo 23/23).", app: "Topo", gap: "adaptive densification" },
  { id: "C-020", status: "live", tool: "Topo app slope analysis", gaps: ["slope units beyond degrees"], evidence: "Wave 7 Horn 3x3 finite difference slope rasters matching the analytic tilted-plane slope within 0.6 degrees (verify-topo 23/23).", app: "Topo", gap: "slope unit options" },
  { id: "C-021", status: "live", tool: "Topo app aspect analysis", gaps: ["aspect-driven products"], evidence: "Wave 7 Horn aspect rasters with an 8-bin compass histogram and honest flat-cell exclusion below 0.1 degrees (verify-topo 23/23).", app: "Topo", gap: "aspect-driven products" },
  { id: "C-022", status: "live", tool: "Topo app hillshade and relief shading", gaps: ["multi-directional hillshade"], evidence: "Wave 7 relative radiance hillshade with sun azimuth and altitude parameters and disclosed border handling (verify-topo 23/23).", app: "Topo", gap: "multi-directional hillshade" },
  { id: "E-021", status: "live", tool: "RS app spectral index library with zonal statistics and change", gaps: ["atmospheric correction inputs", "radiometric calibration"], evidence: "Wave 7 six indices (NDVI, NDWI, NDBI, SAVI, EVI, NBR) per pixel over aligned band grids with alignment enforcement, polygon zonal stats with exact planted means, and threshold change detection (verify-rs 22/22).", app: "RS", gap: "calibration and correction inputs" },
];
// upsert semantics: new ids insert, existing ids upgrade in place (this is
// how the pre-existing partial E-021 becomes the RS app live entry)
for (const n of W7) {
  const ex = reg.entries.find((x) => x.id === n.id);
  if (ex) {
    ex.status = n.status;
    ex.tool = n.tool;
    ex.gaps = n.gaps;
    ex.evidence = n.evidence;
    ex.app = n.app;
    ex.gap = n.gap;
  } else {
    reg.entries.push(n);
  }
}
reg.entries.sort((a, b) => a.id.localeCompare(b.id));
fs.writeFileSync(path, JSON.stringify(reg, null, 2) + "\n");
const live2 = reg.entries.filter((e) => e.status === "live").length;
console.log(`wave7: entries ${reg.entries.length}, live ${live2}, planned ${1290 - reg.entries.length}`);
