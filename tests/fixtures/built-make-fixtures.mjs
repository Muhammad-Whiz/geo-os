#!/usr/bin/env node
// Built environment fixture generator for GEO OS departments L and M.
// One-time generator: every fixture here is real data derived from live,
// keyless sources over real Karachi coordinates:
//   - OpenStreetMap API 0.6 map call (c) OpenStreetMap contributors, ODbL:
//     streets, land use polygons, public facilities, and (from the street
//     graph) urban block faces subdivided into parcels.
//   - Open-Meteo elevation (Copernicus DEM GLO-90). The dedicated elevation
//     endpoint is tried first; when its shared-IP daily quota is exhausted the
//     historical-forecast host serves the same DEM field and the fixture
//     records which host served it.
// Deterministic: no randomness, no timestamps in file content, features
// sorted by OSM id, fixed property mapping, and rounding fixed at 7 decimals.
// Re-running the script re-fetches current upstream state; OSM edits upstream
// may legitimately change the bytes, but the construction itself is stable.
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import dns from "node:dns";

dns.setDefaultResultOrder("ipv4first");
const require = createRequire(import.meta.url);

const UA = "GEO-OS/1.0 (built fixture generator; contact: https://muhammadwhiz.vercel.app)";
const M_PER_DEG_LAT = 110540;
const OSM_API = "https://api.openstreetmap.org/api/0.6/map?bbox=";
const ELEV_PRIMARY = "https://api.open-meteo.com/v1/elevation";
const ELEV_FALLBACK = "https://historical-forecast-api.open-meteo.com/v1/forecast";

// Real Karachi areas (decimal degrees WGS84):
// Nazimabad: dense residential grid with mapped land use and amenities.
const BB_CITY = { minLon: 67.030, minLat: 24.868, maxLon: 67.058, maxLat: 24.890 };
// Lyari/Kharadar edge: low-lying coastal terrain with real elevation relief.
const BB_DEM = { minLon: 67.0, minLat: 24.846, maxLon: 67.012, maxLat: 24.856 };
const DEM_ROWS = 26;
const DEM_COLS = 26;

const STREET_CLASSES = ["motorway", "trunk", "primary", "secondary", "tertiary", "residential", "unclassified"];
const GREEN_LEISURE = new Set(["park", "garden", "pitch", "playground", "common", "golf_course"]);
const FACILITY_AMENITIES = new Set([
  "hospital", "clinic", "doctors", "school", "college", "university",
  "kindergarten", "library", "fire_station", "police",
]);

function httpsGet(url, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    const https = require("node:https");
    const u = new URL(url);
    const req = https.request(
      {
        host: u.host, servername: u.hostname, hostname: u.hostname,
        port: 443, path: u.pathname + u.search, method: "GET", family: 4,
        timeout: timeoutMs,
        headers: { "User-Agent": UA, Accept: "application/json, application/xml;q=0.9, */*;q=0.8" },
      },
      (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (c) => (text += c));
        res.on("end", () => resolve({ status: res.statusCode, text }));
      },
    );
    req.on("timeout", () => req.destroy(new Error(`upstream connect timeout after ${timeoutMs}ms (${u.host})`)));
    req.on("error", reject);
    req.end();
  });
}

function assert(cond, msg) {
  if (!cond) throw new Error(`fixture generation failed: ${msg}`);
}

function cleanText(s) {
  // em dash and en dash are forbidden in this repo; normalize OSM names
  return String(s).replace(/[\u2013\u2014]/g, "-").trim();
}

function metersPerDegLon(lat) {
  return 111320 * Math.cos((lat * Math.PI) / 180);
}

function toLocal(p, origin) {
  return [(p[0] - origin[0]) * metersPerDegLon(origin[1]), (p[1] - origin[1]) * M_PER_DEG_LAT];
}

function toDegrees(pLocal, origin) {
  return [
    +(origin[0] + pLocal[0] / metersPerDegLon(origin[1])).toFixed(7),
    +(origin[1] + pLocal[1] / M_PER_DEG_LAT).toFixed(7),
  ];
}

function forwardBearing(a, b) {
  const rad = Math.PI / 180;
  const f1 = a[1] * rad, f2 = b[1] * rad, dl = (b[0] - a[0]) * rad;
  const y = Math.sin(dl) * Math.cos(f2);
  const x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
  return ((Math.atan2(y, x) / rad) + 360) % 360;
}

function shoelace(ring) {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

function ringCcw(ring) {
  return shoelace(ring) > 0 ? ring : ring.slice().reverse();
}

// ---------- OSM parse (the map call returns JSON when asked for it) ----------

function parseOsmMap(jsonText) {
  const doc = JSON.parse(jsonText);
  if (!doc || !Array.isArray(doc.elements)) {
    throw new Error(`OSM map response is not the expected JSON document: ${jsonText.slice(0, 200)}`);
  }
  const nodes = new Map();
  const nodeTags = new Map();
  const ways = [];
  for (const el of doc.elements) {
    if (el.type === "node") {
      nodes.set(String(el.id), [el.lon, el.lat]);
      if (el.tags && el.tags.amenity) nodeTags.set(String(el.id), el.tags);
    } else if (el.type === "way") {
      ways.push({ id: String(el.id), tags: el.tags ?? {}, refs: (el.nodes ?? []).map(String) });
    }
  }
  return { nodes, nodeTags, ways };
}

function wayPositions(way, nodes) {
  const out = [];
  for (const ref of way.refs) {
    const p = nodes.get(ref);
    if (p) out.push(p);
  }
  return out;
}

function isClosed(way) {
  return way.refs.length >= 4 && way.refs[0] === way.refs[way.refs.length - 1];
}

// ---------- planar face tracing over the street graph ----------

function buildStreetGraph(streetLines) {
  const keyOf = (lon, lat) => `${Math.round(lon * 1e6)}:${Math.round(lat * 1e6)}`;
  const nodes = new Map();
  const getNode = (p) => {
    const key = keyOf(p[0], p[1]);
    let n = nodes.get(key);
    if (!n) {
      n = { key, pos: p, out: [] };
      nodes.set(key, n);
    }
    return n;
  };
  const edges = [];
  for (const line of streetLines) {
    for (let i = 1; i < line.length; i++) {
      const a = getNode(line[i - 1]);
      const b = getNode(line[i]);
      if (a.key === b.key) continue;
      const edge = { index: edges.length, a: nodePos(a), b: nodePos(b) };
      edges.push(edge);
      a.out.push({ edge, to: b, dir: 0 });
      b.out.push({ edge, to: a, dir: 1 });
    }
  }
  function nodePos(n) {
    return n.pos;
  }
  for (const n of nodes.values()) {
    for (const o of n.out) o.bearing = forwardBearing(n.pos, o.to.pos);
    n.out.sort((x, y) => x.bearing - y.bearing || x.edge.index - y.edge.index || x.dir - y.dir);
  }
  return { nodes, edges };
}

function traceFaces(graph, origin) {
  const visited = new Set();
  const faces = [];
  for (const n of graph.nodes.values()) {
    for (const start of n.out) {
      const startId = `${start.edge.index}:${start.dir}`;
      if (visited.has(startId)) continue;
      const ring = [];
      let cur = start;
      let guard = 0;
      while (guard++ < 100000) {
        visited.add(`${cur.edge.index}:${cur.dir}`);
        ring.push(cur.to.pos);
        const outs = cur.to.out;
        let revIdx = -1;
        for (let i = 0; i < outs.length; i++) {
          if (outs[i].edge === cur.edge && outs[i].dir !== cur.dir) { revIdx = i; break; }
        }
        if (revIdx < 0) break;
        const revBearing = outs[revIdx].bearing;
        let next = null;
        for (let i = 1; i <= outs.length; i++) {
          const cand = outs[(revIdx + i) % outs.length];
          if (cand.edge === cur.edge && cand.dir !== cur.dir) continue;
          if (cand.bearing > revBearing) { next = cand; break; }
        }
        if (!next) {
          for (const cand of outs) {
            if (cand.edge === cur.edge && cand.dir !== cur.dir) continue;
            next = cand;
            break;
          }
        }
        if (!next) break;
        if (next.edge === start.edge && next.dir === start.dir) break;
        cur = next;
      }
      const local = ring.map((p) => toLocal(p, origin));
      const area = shoelace(local);
      faces.push({ ring: local, areaM2: area, vertexCount: ring.length });
    }
  }
  return faces;
}

// ---------- half-plane polygon clipping (Sutherland-Hodgman) ----------

function clipHalfPlane(poly, nx, ny, c) {
  const eps = 1e-9;
  const out = [];
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const cur = poly[i];
    const nxt = poly[(i + 1) % n];
    const dc = cur[0] * nx + cur[1] * ny;
    const dn = nxt[0] * nx + nxt[1] * ny;
    const curIn = dc <= c + eps;
    const nxtIn = dn <= c + eps;
    if (curIn) {
      out.push(cur);
      if (!nxtIn) out.push(lineHit(cur, nxt, nx, ny, c));
    } else if (nxtIn) {
      out.push(lineHit(cur, nxt, nx, ny, c));
    }
  }
  return out;
  function lineHit(a, b, nx2, ny2, c2) {
    const da = a[0] * nx2 + a[1] * ny2;
    const db = b[0] * nx2 + b[1] * ny2;
    const t = (c2 - da) / (db - da);
    return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  }
}

function insideConstraints(ringLocal) {
  // half planes that keep points inside a CCW ring
  const out = [];
  const n = ringLocal.length;
  for (let i = 0; i < n; i++) {
    const a = ringLocal[i];
    const b = ringLocal[(i + 1) % n];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-9) continue;
    const nx = dy / len, ny = -dx / len; // outward for CCW
    out.push([nx, ny, nx * a[0] + ny * a[1]]);
  }
  return out;
}

function clipByAll(subject, constraints) {
  let poly = subject;
  for (const [nx, ny, c] of constraints) {
    poly = clipHalfPlane(poly, nx, ny, c);
    if (poly.length < 3) return [];
  }
  return poly;
}

// ---------- parcel subdivision ----------

function subdivideBlock(ringLocal, blockId, origin) {
  const ring = ringCcw(ringLocal);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of ring) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const w = maxX - minX, h = maxY - minY;
  const alongX = w >= h;
  const span = alongX ? w : h;
  const nStrips = Math.max(2, Math.min(12, Math.round(span / 30)));
  const constraints = insideConstraints(ring);
  const parcels = [];
  for (let k = 0; k < nStrips; k++) {
    const lo = alongX ? minX : minY;
    const hi = alongX ? maxX : maxY;
    const loK = lo + ((hi - lo) * k) / nStrips;
    const hiK = lo + ((hi - lo) * (k + 1)) / nStrips;
    const stripCons = alongX
      ? [...constraints, [-1, 0, -loK], [1, 0, hiK]]
      : [...constraints, [0, -1, -loK], [0, 1, hiK]];
    const poly = clipByAll(ring, stripCons);
    if (poly.length < 3) continue;
    const areaM2 = Math.abs(shoelace(poly));
    if (areaM2 < 150) continue;
    const ringDeg = poly.map((p) => toDegrees(p, origin));
    parcels.push({
      type: "Feature",
      geometry: { type: "Polygon", coordinates: [[...ringDeg, ringDeg[0]]] },
      properties: {
        parcelId: `parcel-${blockId}-${String(k).padStart(2, "0")}`,
        blockId,
        blockAreaM2: Math.round(Math.abs(shoelace(ring))),
        areaSource: "OSM street network face, subdivided into strips by half-plane clipping",
      },
    });
  }
  return parcels;
}

// ---------- main ----------

(async () => {
  console.log("fetching OSM map for city bbox", JSON.stringify(BB_CITY));
  const t0 = Date.now();
  const map = await httpsGet(OSM_API + `${BB_CITY.minLon},${BB_CITY.minLat},${BB_CITY.maxLon},${BB_CITY.maxLat}`);
  assert(map.status === 200, `OSM map call returned HTTP ${map.status}`);
  console.log(`OSM map: ${map.text.length} bytes in ${Date.now() - t0} ms`);
  const osm = parseOsmMap(map.text);
  console.log(`parsed nodes ${osm.nodes.size}, ways ${osm.ways.length}`);

  const attribution = "OpenStreetMap contributors, ODbL (api.openstreetmap.org)";

  // 1. streets
  const streetLines = [];
  const streetFeatures = [];
  for (const w of osm.ways) {
    const cls = w.tags.highway;
    if (!cls || !STREET_CLASSES.includes(cls)) continue;
    const pos = wayPositions(w, osm.nodes);
    if (pos.length < 2) continue;
    streetLines.push(pos);
    streetFeatures.push({
      type: "Feature",
      geometry: { type: "LineString", coordinates: pos },
      properties: { osmId: `way/${w.id}`, highway: cls, name: w.tags.name ?? "" },
    });
  }
  streetFeatures.sort((a, b) => String(a.properties.osmId).localeCompare(String(b.properties.osmId), "en"));
  assert(streetFeatures.length >= 100, `only ${streetFeatures.length} street ways in the city bbox; widen the bbox`);
  const streetsFc = {
    type: "FeatureCollection",
    features: streetFeatures,
    builtMeta: {
      attribution,
      source: "OpenStreetMap API 0.6 map call",
      bbox: BB_CITY,
      highwayClasses: STREET_CLASSES,
      featureCount: streetFeatures.length,
      note: "Real OSM street centerlines over Nazimabad, Karachi. No timestamps kept so the file stays deterministic.",
    },
  };
  writeFileSync(new URL("./built-karachi-streets.json", import.meta.url), JSON.stringify(streetsFc));
  console.log("streets features:", streetFeatures.length);

  // 2. land use polygons
  const landFeatures = [];
  let unclosedLand = 0;
  for (const w of osm.ways) {
    const cls = w.tags.landuse ?? (GREEN_LEISURE.has(w.tags.leisure ?? "") ? w.tags.leisure : null);
    if (!cls || !isClosed(w)) {
      if (w.tags.landuse && !isClosed(w)) unclosedLand++;
      continue;
    }
    const ring = ringCcw(wayPositions(w, osm.nodes).map((p) => p));
    if (ring.length < 4) continue;
    landFeatures.push({
      type: "Feature",
      geometry: { type: "Polygon", coordinates: [[...ring, ring[0]]] },
      properties: { osmId: `way/${w.id}`, class: cls, name: w.tags.name ?? "" },
    });
  }
  landFeatures.sort((a, b) => String(a.properties.osmId).localeCompare(String(b.properties.osmId), "en"));
  assert(landFeatures.length >= 20, `only ${landFeatures.length} closed land use ways in the city bbox`);
  const landFc = {
    type: "FeatureCollection",
    features: landFeatures,
    builtMeta: {
      attribution,
      source: "OpenStreetMap API 0.6 map call",
      bbox: BB_CITY,
      classRule: "class = landuse tag, or the leisure tag for park-like leisure values",
      unclosedWaysSkipped: unclosedLand,
      featureCount: landFeatures.length,
    },
  };
  writeFileSync(new URL("./built-karachi-landuse.json", import.meta.url), JSON.stringify(landFc));
  console.log("land use features:", landFeatures.length, "(unclosed skipped:", unclosedLand + ")");

  // 3. public facilities (points)
  const facilityFeatures = [];
  for (const [nodeId, tags] of osm.nodeTags) {
    const amenity = tags.amenity;
    if (!amenity || !FACILITY_AMENITIES.has(amenity)) continue;
    const pos = osm.nodes.get(nodeId);
    if (!pos) continue;
    facilityFeatures.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: pos },
      properties: { osmId: `node/${nodeId}`, amenity, name: tags.name ?? "" },
    });
  }
  for (const w of osm.ways) {
    const amenity = w.tags.amenity;
    if (!amenity || !FACILITY_AMENITIES.has(amenity) || !isClosed(w)) continue;
    const ring = wayPositions(w, osm.nodes);
    if (ring.length < 3) continue;
    let lonSum = 0, latSum = 0;
    const uniq = ring.slice(0, ring.length - 1);
    for (const p of uniq) { lonSum += p[0]; latSum += p[1]; }
    facilityFeatures.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [+(lonSum / uniq.length).toFixed(7), +(latSum / uniq.length).toFixed(7)] },
      properties: {
        osmId: `way/${w.id}`, amenity, name: w.tags.name ?? "",
        centroidRule: "mean of unique ring vertices",
      },
    });
  }
  facilityFeatures.sort((a, b) => String(a.properties.osmId).localeCompare(String(b.properties.osmId), "en"));
  assert(facilityFeatures.length >= 30, `only ${facilityFeatures.length} facilities in the city bbox`);
  const facFc = {
    type: "FeatureCollection",
    features: facilityFeatures,
    builtMeta: {
      attribution,
      source: "OpenStreetMap API 0.6 map call",
      bbox: BB_CITY,
      amenityClasses: [...FACILITY_AMENITIES].sort(),
      featureCount: facilityFeatures.length,
    },
  };
  writeFileSync(new URL("./built-karachi-facilities.json", import.meta.url), JSON.stringify(facFc));
  console.log("facility features:", facilityFeatures.length);

  // 4. parcels from real street network block faces
  const graph = buildStreetGraph(streetLines);
  const origin = [(BB_CITY.minLon + BB_CITY.maxLon) / 2, (BB_CITY.minLat + BB_CITY.maxLat) / 2];
  const faces = traceFaces(graph, origin);
  const blocks = faces
    .filter((f) => f.areaM2 >= 1500 && f.areaM2 <= 80000)
    .sort((a, b) => b.areaM2 - a.areaM2)
    .slice(0, 8);
  assert(blocks.length >= 4, `only ${blocks.length} block faces in the 1,500 to 80,000 m2 range; street data too sparse`);
  const parcelFeatures = [];
  blocks.forEach((b, i) => {
    const blockId = `block-${String(i + 1).padStart(2, "0")}`;
    parcelFeatures.push(...subdivideBlock(b.ring, blockId, origin));
  });
  assert(parcelFeatures.length >= 8, `only ${parcelFeatures.length} parcels generated`);
  const parcelFc = {
    type: "FeatureCollection",
    features: parcelFeatures,
    builtMeta: {
      attribution,
      derivation: "block faces traced from the real OSM street graph (planar face traversal), subdivided into equal strips of about 30 m by half-plane clipping",
      bbox: BB_CITY,
      blockCount: blocks.length,
      featureCount: parcelFeatures.length,
      note: "Block boundaries are real OSM street geometry; subdivision lines are deterministic construction geometry inside those real blocks.",
    },
  };
  writeFileSync(new URL("./built-karachi-parcels.json", import.meta.url), JSON.stringify(parcelFc));
  console.log("blocks:", blocks.length, "parcels:", parcelFeatures.length);

  // 5. DEM grid: real elevations from Open-Meteo (Copernicus DEM GLO-90)
  const dLat = (BB_DEM.maxLat - BB_DEM.minLat) / (DEM_ROWS - 1);
  const dLon = (BB_DEM.maxLon - BB_DEM.minLon) / (DEM_COLS - 1);
  const lats = [], lons = [], indexOrder = [];
  for (let j = 0; j < DEM_ROWS; j++) {
    for (let i = 0; i < DEM_COLS; i++) {
      lats.push(+(BB_DEM.minLat + j * dLat).toFixed(7));
      lons.push(+(BB_DEM.minLon + i * dLon).toFixed(7));
      indexOrder.push(j * DEM_COLS + i);
    }
  }
  const elevations = new Array(lats.length).fill(null);
  let servedBy = null;
  let primaryError = null;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function openMeteoWithRetry(url) {
    for (let attempt = 1; attempt <= 5; attempt++) {
      const r = await httpsGet(url);
      if (r.status === 200) return r;
      if (r.status === 429) {
        const waitSec = /minute/.test(r.text) ? 65 : 20;
        console.log(`Open-Meteo 429 (attempt ${attempt}), backing off ${waitSec}s: ${r.text.slice(0, 120)}`);
        await sleep(waitSec * 1000);
        continue;
      }
      throw new Error(`Open-Meteo HTTP ${r.status}: ${r.text.slice(0, 300)}`);
    }
    throw new Error(`Open-Meteo still rate limited after 5 attempts: ${url}`);
  }
  for (let start = 0; start < lats.length; start += 100) {
    const chunkLat = lats.slice(start, start + 100).join(",");
    const chunkLon = lons.slice(start, start + 100).join(",");
    let got = null;
    if (!primaryError) {
      const url = `${ELEV_PRIMARY}?latitude=${chunkLat}&longitude=${chunkLon}`;
      try {
        const r = await openMeteoWithRetry(url);
        const j = JSON.parse(r.text);
        if (!Array.isArray(j.elevation) || j.elevation.length !== chunkLat.split(",").length) {
          throw new Error(`elevation array length mismatch: ${JSON.stringify(j).slice(0, 200)}`);
        }
        got = j.elevation;
        servedBy = ELEV_PRIMARY;
      } catch (e) {
        primaryError = e.message;
        console.log("primary elevation endpoint failed, falling back:", primaryError);
      }
    }
    if (got === null) {
      const url = `${ELEV_FALLBACK}?latitude=${chunkLat}&longitude=${chunkLon}&current=temperature_2m&forecast_days=1`;
      const r = await openMeteoWithRetry(url);
      const j = JSON.parse(r.text);
      const arr = Array.isArray(j) ? j : [j];
      if (!Array.isArray(arr) || arr.length !== chunkLat.split(",").length) {
        throw new Error(`fallback response count mismatch: expected ${chunkLat.split(",").length}, got ${arr.length}`);
      }
      got = arr.map((x) => x.elevation);
      servedBy = ELEV_FALLBACK;
    }
    got.forEach((v, k) => {
      elevations[indexOrder[start + k]] = v;
    });
    await sleep(1500);
  }
  assert(elevations.every((v) => typeof v === "number" && Number.isFinite(v)), "non finite elevation in DEM grid");
  const distinct = [...new Set(elevations.map((v) => v))];
  assert(distinct.length >= 5, `only ${distinct.length} distinct elevations in the DEM grid; terrain too flat for cut and fill checks`);

  // cross check: a single point query for the grid center must match the grid value
  const ci = Math.floor(DEM_ROWS / 2) * DEM_COLS + Math.floor(DEM_COLS / 2);
  const centerUrl = `${ELEV_FALLBACK}?latitude=${lats[ci]}&longitude=${lons[ci]}&current=temperature_2m&forecast_days=1`;
  const cr = await httpsGet(centerUrl);
  const cj = JSON.parse(cr.text);
  const centerElev = Array.isArray(cj) ? cj[0].elevation : cj.elevation;
  assert(Math.abs(centerElev - elevations[ci]) < 0.51, `DEM center cross check failed: grid ${elevations[ci]} vs single query ${centerElev}`);

  const demFixture = {
    grid: {
      name: "existing ground, Lyari-Kharadar edge, Karachi",
      origin: [BB_DEM.minLon, BB_DEM.minLat],
      dLatDeg: +dLat.toFixed(9),
      dLonDeg: +dLon.toFixed(9),
      rows: DEM_ROWS,
      cols: DEM_COLS,
      elevationsM: elevations,
    },
    builtMeta: {
      source: servedBy === ELEV_PRIMARY
        ? "Open-Meteo elevation API (Copernicus DEM GLO-90)"
        : "Open-Meteo historical-forecast host, elevation field (Copernicus DEM GLO-90)",
      primaryEndpoint: ELEV_PRIMARY,
      servedBy,
      primaryError,
      attribution: "Elevation data from Open-Meteo (Copernicus DEM GLO-90), keyless API",
      spacingLatM: +(dLat * M_PER_DEG_LAT).toFixed(2),
      spacingLonM: +(dLon * metersPerDegLon((BB_DEM.minLat + BB_DEM.maxLat) / 2)).toFixed(2),
      rows: DEM_ROWS,
      cols: DEM_COLS,
      distinctElevations: distinct.length,
      minElevM: Math.min(...elevations),
      maxElevM: Math.max(...elevations),
      bbox: BB_DEM,
      note: "Row order runs south to north, row 0 is the southernmost latitude. No timestamps kept so the file stays deterministic.",
    },
  };
  writeFileSync(new URL("./built-karachi-dem.json", import.meta.url), JSON.stringify(demFixture));
  console.log("DEM grid:", DEM_ROWS, "x", DEM_COLS, "elevations", Math.min(...elevations), "to", Math.max(...elevations), "m, distinct", distinct.length, "served by", servedBy);

  console.log("ALL FIXTURES WRITTEN");
})().catch((e) => {
  console.error("FIXTURE GENERATION FAILED:", e.message);
  process.exit(1);
});
