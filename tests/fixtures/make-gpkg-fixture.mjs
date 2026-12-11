// Builds tests/fixtures/karachi-cadastre.gpkg: a REAL, spec-shaped GeoPackage
// (SQLite container with gpkg_spatial_ref_sys, gpkg_contents,
// gpkg_geometry_columns and two vector feature tables). Used by
// scripts/verify-drivers2.mjs and the browser drop-zone test. Run: node
// tests/fixtures/make-gpkg-fixture.mjs
import initSqlJs from "sql.js";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const wasmBinary = readFileSync(path.join(process.cwd(), "node_modules/sql.js/dist/sql-wasm.wasm"));
const SQL = await initSqlJs({ wasmBinary });
const db = new SQL.Database();

db.run("PRAGMA application_id = 1196444488"); // GPKG application id per spec
db.run(`
CREATE TABLE gpkg_spatial_ref_sys (
  srs_name TEXT NOT NULL, srs_id INTEGER NOT NULL PRIMARY KEY,
  organization TEXT NOT NULL, organization_coordsys_id INTEGER NOT NULL,
  definition TEXT NOT NULL, description TEXT
);
INSERT INTO gpkg_spatial_ref_sys VALUES
  ('Undefined cartesian SRS', -1, 'NONE', -1, 'undefined', 'undefined cartesian coordinate reference system'),
  ('Undefined geographic SRS', 0, 'NONE', 0, 'undefined', 'undefined geographic coordinate reference system'),
  ('WGS 84 geodetic', 4326, 'EPSG', 4326, 'GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]', 'longitude/latitude coordinates in decimal degrees');
CREATE TABLE gpkg_contents (
  table_name TEXT NOT NULL PRIMARY KEY, data_type TEXT NOT NULL,
  identifier TEXT UNIQUE, description TEXT DEFAULT '', last_change DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  min_x DOUBLE, min_y DOUBLE, max_x DOUBLE, max_y DOUBLE, srs_id INTEGER
);
CREATE TABLE gpkg_geometry_columns (
  table_name TEXT NOT NULL, column_name TEXT NOT NULL, geometry_type_name TEXT NOT NULL,
  srs_id INTEGER NOT NULL, z TINYINT NOT NULL, m TINYINT NOT NULL,
  CONSTRAINT pk_geom_cols PRIMARY KEY (table_name, column_name)
);
`);

// little-endian WKB encoder for 2D geometries
const wkbPoint = ([x, y]) => { const b = Buffer.alloc(21); b.writeUInt8(1, 0); b.writeUInt32LE(1, 1); b.writeDoubleLE(x, 5); b.writeDoubleLE(y, 13); return b; };
function wkbLine(pts) { const h = Buffer.alloc(9); h.writeUInt8(1, 0); h.writeUInt32LE(2, 1); h.writeUInt32LE(pts.length, 5); return Buffer.concat([h, ...pts.map(([x, y]) => { const c = Buffer.alloc(16); c.writeDoubleLE(x, 0); c.writeDoubleLE(y, 8); return c; })]); }
function wkbPolygon(rings) { const h = Buffer.alloc(9); h.writeUInt8(1, 0); h.writeUInt32LE(3, 1); h.writeUInt32LE(rings.length, 5); const parts = [h]; for (const ring of rings) { const rh = Buffer.alloc(4); rh.writeUInt32LE(ring.length, 0); parts.push(rh, ...ring.map(([x, y]) => { const c = Buffer.alloc(16); c.writeDoubleLE(x, 0); c.writeDoubleLE(y, 8); return c; })); } return Buffer.concat(parts); }

// GeoPackage binary geometry blob: GP + version 0 + flags (bit0 LE header, bits1-3 envelope 001 = xy) + srs + envelope + WKB
function gpBlob(wkb, srs = 4326) {
  const env = envelope(wkb);
  const header = Buffer.alloc(8 + 32);
  header.write("GP", 0, "latin1");
  header.writeUInt8(0, 2);
  header.writeUInt8(0b00000011, 3); // LE header + xy envelope (4 doubles)
  header.writeInt32LE(srs, 4);
  header.writeDoubleLE(env[0], 8); header.writeDoubleLE(env[2], 16);
  header.writeDoubleLE(env[1], 24); header.writeDoubleLE(env[3], 32);
  return Buffer.concat([header, wkb]);
}
function envelope(wkb) {
  // walk the little-endian WKB we just built: enough to compute min/max
  const coords = [];
  const dv = new DataView(wkb.buffer, wkb.byteOffset, wkb.byteLength);
  let pos = 5; // skip byte order + type
  const type = dv.getUint32(1, true);
  const readPt = (p) => { const x = dv.getFloat64(p, true); const y = dv.getFloat64(p + 8, true); coords.push([x, y]); return p + 16; };
  if (type === 1) readPt(5);
  else if (type === 2) { const n = dv.getUint32(pos, true); pos += 4; for (let i = 0; i < n; i++) pos = readPt(pos); }
  else if (type === 3) { const nr = dv.getUint32(pos, true); pos += 4; for (let r = 0; r < nr; r++) { const n = dv.getUint32(pos, true); pos += 4; for (let i = 0; i < n; i++) pos = readPt(pos); } }
  const xs = coords.map((c) => c[0]); const ys = coords.map((c) => c[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

// Feature table 1: three cadastral parcels (polygons) around Karachi Clifton
const parcels = [
  { parcel_name: "Block A plot 1", zone: "residential", geom: wkbPolygon([[[67.001, 24.851], [67.009, 24.851], [67.009, 24.858], [67.001, 24.858], [67.001, 24.851]]]) },
  { parcel_name: "Block A plot 2", zone: "commercial", geom: wkbPolygon([[[67.011, 24.852], [67.019, 24.852], [67.019, 24.857], [67.011, 24.857], [67.011, 24.852]]]) },
  { parcel_name: "Marine Drive strip", zone: "mixed", geom: wkbPolygon([[[67.020, 24.860], [67.034, 24.860], [67.034, 24.864], [67.020, 24.864], [67.020, 24.860]]]) },
];
db.run(`
CREATE TABLE cadastre_parcels (
  fid INTEGER PRIMARY KEY AUTOINCREMENT, geom POLYGON NOT NULL,
  parcel_name TEXT, zone TEXT
);
`);
const envP = envelope(parcels[0].geom);
db.run(`INSERT INTO gpkg_contents VALUES ('cadastre_parcels', 'features', 'Karachi cadastral parcels', 'fixture parcels near Clifton, Karachi', strftime('%Y-%m-%dT%H:%M:%fZ','now'), ?, ?, ?, ?, 4326)`, [Math.min(envP[0], 67.034), Math.min(envP[1], 24.851), Math.max(envP[2], 67.034), Math.max(envP[3], 24.864)]);
db.run(`INSERT INTO gpkg_geometry_columns VALUES ('cadastre_parcels', 'geom', 'POLYGON', 4326, 0, 0)`);
for (const p of parcels) db.run("INSERT INTO cadastre_parcels (geom, parcel_name, zone) VALUES (?, ?, ?)", [new Uint8Array(gpBlob(p.geom)), p.parcel_name, p.zone]);

// Feature table 2: four survey control points (proves multi-table reads)
const points = [
  { point_name: "GCP-01", elev_m: 8.4, geom: wkbPoint([67.002, 24.860]) },
  { point_name: "GCP-02", elev_m: 9.1, geom: wkbPoint([67.015, 24.856]) },
  { point_name: "GCP-03", elev_m: 7.8, geom: wkbPoint([67.024, 24.862]) },
  { point_name: "BM-100", elev_m: 10.2, geom: wkbPoint([67.030, 24.871]) },
];
db.run(`
CREATE TABLE survey_points (
  fid INTEGER PRIMARY KEY AUTOINCREMENT, geom POINT NOT NULL,
  point_name TEXT, elev_m DOUBLE
);
`);
db.run(`INSERT INTO gpkg_contents VALUES ('survey_points', 'features', 'Karachi survey control points', 'fixture control points', strftime('%Y-%m-%dT%H:%M:%fZ','now'), 67.002, 24.856, 67.030, 24.871, 4326)`);
db.run(`INSERT INTO gpkg_geometry_columns VALUES ('survey_points', 'geom', 'POINT', 4326, 0, 0)`);
for (const p of points) db.run("INSERT INTO survey_points (geom, point_name, elev_m) VALUES (?, ?, ?)", [new Uint8Array(gpBlob(p.geom)), p.point_name, p.elev_m]);

const data = Buffer.from(db.export());
writeFileSync("tests/fixtures/karachi-cadastre.gpkg", data);
console.log(`karachi-cadastre.gpkg written: ${data.length} bytes, 2 feature tables, ${parcels.length} parcels + ${points.length} points`);
