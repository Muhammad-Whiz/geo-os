// GEO OS deterministic command console. A real command registry with its own
// tokenizer, WKT parser and executors, shared verbatim by the browser UI and
// the /api/geoos/console route. No eval anywhere: every argument is parsed by
// hand and validated, and every result is a computed value or a verbatim error.
//
// Execution model:
//   where "client"  = applied in the browser against the GEO OS store
//   where "server"  = pure computation, run through POST /api/geoos/console
//                     with a local fallback when the route is unreachable
//   where "both"    = pure computation, safe in either place

import areaTurf from "@turf/area";
import bufferTurf from "@turf/buffer";
import centroidTurf from "@turf/centroid";
import lengthTurf from "@turf/length";
import { forward as mgrsForward, toPoint as mgrsToPoint } from "mgrs";
import proj4 from "proj4";

// ---------- result types ----------

export type ConsoleFc = {
  type: "FeatureCollection";
  features: {
    type: "Feature";
    geometry: { type: string; coordinates: unknown } | null;
    properties: Record<string, unknown> | null;
  }[];
};

export type ConsoleAction =
  | { type: "setUnits"; value: "m" | "km" | "ft" | "mi" }
  | { type: "setBasemap"; value: "osm" | "satellite" | "topo" }
  | { type: "setMode"; value: "pan" | "drawPoint" | "drawLine" | "drawPolygon" | "measure" | "note" }
  | { type: "ver" };

export type ConsoleResult =
  | { kind: "text"; lines: string[]; payload?: Record<string, unknown> }
  | { kind: "table"; title: string; columns: string[]; rows: string[][]; note?: string; payload?: Record<string, unknown> }
  | { kind: "jump"; label: string; lat: number; lon: number; zoom?: number; lines: string[]; payload?: Record<string, unknown> }
  | { kind: "fit"; label: string; bbox: [number, number, number, number]; lines: string[]; payload?: Record<string, unknown> }
  | { kind: "fc"; label: string; fc: ConsoleFc; lines: string[]; note?: string; payload?: Record<string, unknown> }
  | { kind: "client"; action: ConsoleAction; lines: string[] }
  | { kind: "error"; message: string; help?: string; suggestions?: string[] };

export class ConsoleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConsoleError";
  }
}

type CommandWhere = "client" | "server" | "both";

type CommandDef = {
  name: string;
  usage: string;
  help: string;
  where: CommandWhere;
  run: (tokens: string[], rest: string) => ConsoleResult | Promise<ConsoleResult>;
};

// ---------- tokenizer (own, no eval) ----------

export function splitCommand(raw: string): { name: string; rest: string } {
  const trimmed = raw.trim();
  const m = /^([A-Za-z][A-Za-z0-9_-]*)([\s\S]*)$/.exec(trimmed);
  if (!m) return { name: "", rest: "" };
  return { name: m[1].toLowerCase(), rest: trimmed.slice(m[1].length).trim() };
}

export function tokenizeArgs(rest: string): string[] {
  const tokens: string[] = [];
  let i = 0;
  while (i < rest.length) {
    const ch = rest[i];
    if (ch === " " || ch === "\t") {
      i++;
      continue;
    }
    if (ch === '"') {
      const end = rest.indexOf('"', i + 1);
      if (end === -1) {
        tokens.push(rest.slice(i + 1));
        break;
      }
      tokens.push(rest.slice(i + 1, end));
      i = end + 1;
      continue;
    }
    let j = i;
    while (j < rest.length && rest[j] !== " " && rest[j] !== "\t") j++;
    tokens.push(rest.slice(i, j));
    i = j;
  }
  return tokens;
}

// WKT may be quoted or bare; bare WKT is captured by balanced parentheses so
// `buffer POLYGON((0 0, 1 0, 1 1, 0 0)) 500` works like the quoted form.
export function extractWkt(rest: string): { wkt: string; remainder: string } {
  const trimmed = rest.trim();
  if (trimmed.startsWith('"')) {
    const end = trimmed.indexOf('"', 1);
    if (end === -1) {
      throw new ConsoleError('unterminated quote: wrap the WKT in double quotes, e.g. "POLYGON((0 0, 1 0, 1 1, 0 1, 0 0))"');
    }
    return { wkt: trimmed.slice(1, end).trim(), remainder: trimmed.slice(end + 1).trim() };
  }
  const kw = /^(MULTIPOLYGON|POLYGON)/i.exec(trimmed);
  if (!kw) {
    throw new ConsoleError('expected POLYGON or MULTIPOLYGON WKT as the first argument; wrap it in double quotes, e.g. "POLYGON((0 0, 1 0, 1 1, 0 1, 0 0))"');
  }
  let depth = 0;
  let opened = false;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === "(") {
      depth++;
      opened = true;
    } else if (ch === ")") {
      depth--;
      if (opened && depth === 0) {
        return { wkt: trimmed.slice(0, i + 1), remainder: trimmed.slice(i + 1).trim() };
      }
    }
  }
  throw new ConsoleError("unclosed WKT: the parentheses never balance in the input");
}

// ---------- WKT parser (own, minimal, verbatim errors) ----------

type WktGeometry =
  | { type: "Polygon"; coordinates: number[][][] }
  | { type: "MultiPolygon"; coordinates: number[][][][] };

const NUM_RE = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/;

export function parseWkt(input: string): WktGeometry {
  const s = input.trim();
  const kw = /^(MULTIPOLYGON|POLYGON)/i.exec(s);
  if (!kw) {
    throw new ConsoleError(`WKT parse error at position 0: expected POLYGON or MULTIPOLYGON, found "${s.slice(0, 24) || "empty input"}"`);
  }
  const multi = kw[1].toUpperCase() === "MULTIPOLYGON";
  let i = kw[0].length;

  const fail = (why: string): never => {
    throw new ConsoleError(`WKT parse error at position ${i}: ${why}`);
  };
  const ws = () => {
    while (i < s.length && /\s/.test(s[i])) i++;
  };
  const expect = (ch: string) => {
    ws();
    if (s[i] !== ch) fail(`expected "${ch}", found "${s[i] ?? "end of input"}"`);
    i++;
  };
  const readNumber = (label: string): number => {
    ws();
    const m = NUM_RE.exec(s.slice(i));
    if (!m) {
      throw new ConsoleError(`WKT parse error at position ${i}: expected ${label}, found "${s[i] ?? "end of input"}"`);
    }
    i += m[0].length;
    return Number(m[0]);
  };

  function readPosition(): [number, number] {
    const lon = readNumber("a longitude number");
    const lat = readNumber("a latitude number after the longitude");
    // optional Z or M value: accepted and ignored (output stays planar lon lat)
    ws();
    if (i < s.length && /^[-+.\d]/.test(s[i])) {
      const m3 = NUM_RE.exec(s.slice(i));
      if (m3) i += m3[0].length;
    }
    if (lon < -180 || lon > 180) {
      throw new ConsoleError(`WKT validation error: longitude ${lon} outside [-180, 180]`);
    }
    if (lat < -90 || lat > 90) {
      throw new ConsoleError(`WKT validation error: latitude ${lat} outside [-90, 90]`);
    }
    return [lon, lat];
  }

  function readRing(label: string): number[][] {
    expect("(");
    ws();
    if (s[i] === ")") fail(`${label} is empty`);
    const ring: number[][] = [];
    for (;;) {
      ring.push(readPosition());
      ws();
      if (s[i] === ",") {
        i++;
        continue;
      }
      if (s[i] === ")") {
        i++;
        break;
      }
      fail(`expected "," or ")" between positions, found "${s[i] ?? "end of input"}"`);
    }
    if (ring.length < 4) {
      throw new ConsoleError(`WKT validation error: ${label} has ${ring.length} positions; a valid ring needs at least 4`);
    }
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) {
      throw new ConsoleError(
        `WKT validation error: ${label} is not closed: first position (${first[0]}, ${first[1]}) differs from last (${last[0]}, ${last[1]})`,
      );
    }
    return ring;
  }

  function readPolygonBody(label: string): number[][][] {
    expect("(");
    const rings: number[][][] = [readRing(`${label} ring 1`)];
    for (;;) {
      ws();
      if (s[i] === ",") {
        i++;
        rings.push(readRing(`${label} ring ${rings.length + 1}`));
        continue;
      }
      if (s[i] === ")") {
        i++;
        break;
      }
      fail(`expected "," or ")" between rings, found "${s[i] ?? "end of input"}"`);
    }
    return rings;
  }

  ws();
  if (/^EMPTY/i.test(s.slice(i))) {
    throw new ConsoleError("WKT EMPTY geometries are not supported by this parser: list explicit coordinates");
  }
  if (!multi) {
    const rings = readPolygonBody("polygon");
    ws();
    if (i < s.length) fail(`unexpected trailing characters "${s.slice(i, i + 12)}"`);
    return { type: "Polygon", coordinates: rings };
  }
  expect("(");
  const polys: number[][][][] = [];
  for (;;) {
    ws();
    if (s[i] === ")") {
      if (polys.length === 0) fail("MULTIPOLYGON lists at least one polygon body");
      i++;
      break;
    }
    polys.push(readPolygonBody(`polygon ${polys.length + 1}`));
    ws();
    if (s[i] === ",") {
      i++;
      continue;
    }
    if (s[i] === ")") {
      i++;
      break;
    }
    fail(`expected "," or ")" between polygons, found "${s[i] ?? "end of input"}"`);
  }
  ws();
  if (i < s.length) fail(`unexpected trailing characters "${s.slice(i, i + 12)}"`);
  return { type: "MultiPolygon", coordinates: polys };
}

function walkPositions(coords: unknown, out: number[][]): void {
  if (Array.isArray(coords) && typeof coords[0] === "number") {
    out.push([coords[0] as number, coords[1] as number]);
    return;
  }
  if (Array.isArray(coords)) {
    for (const c of coords) walkPositions(c, out);
  }
}

function geometryPositions(geom: WktGeometry): number[][] {
  const out: number[][] = [];
  walkPositions(geom.coordinates, out);
  return out;
}

function ringCount(geom: WktGeometry): number {
  if (geom.type === "Polygon") return geom.coordinates.length;
  return geom.coordinates.reduce((sum, poly) => sum + poly.length, 0);
}

// ---------- math helpers (own formulas, documented) ----------

const EARTH_R = 6371008.8; // mean Earth radius, the same constant turf uses

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function initialBearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const p1 = lat1 * rad;
  const p2 = lat2 * rad;
  const dl = (lon2 - lon1) * rad;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return (Math.atan2(y, x) / rad + 360) % 360;
}

const COMPASS16 = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];

function compass16(deg: number): string {
  const norm = ((deg % 360) + 360) % 360;
  return COMPASS16[Math.round(norm / 22.5) % 16];
}

export function fmtDms(value: number, isLat: boolean): string {
  const hemi = isLat ? (value >= 0 ? "N" : "S") : value >= 0 ? "E" : "W";
  const abs = Math.abs(value);
  let deg = Math.floor(abs);
  const minFloat = (abs - deg) * 60;
  let min = Math.floor(minFloat);
  let sec = (minFloat - min) * 60;
  if (sec >= 59.995) {
    sec = 0;
    min += 1;
    if (min === 60) {
      min = 0;
      deg += 1;
    }
  }
  return `${deg} ${String(min).padStart(2, "0")} ${sec.toFixed(2).padStart(5, "0")} ${hemi}`;
}

function fmt(v: number, digits = 3): string {
  return v.toLocaleString("en-US", { maximumFractionDigits: digits });
}

// ---------- argument helpers ----------

function num(tok: string, label: string): number {
  const v = Number(tok);
  if (!Number.isFinite(v)) throw new ConsoleError(`${label} must be a finite number, got "${tok}"`);
  return v;
}

function latLon(tok: string, label: string, isLat: boolean): number {
  const v = num(tok, label);
  const max = isLat ? 90 : 180;
  if (v < -max || v > max) throw new ConsoleError(`${label} must be in [${-max}, ${max}], got ${v}`);
  return v;
}

function groupedMgrs(raw: string): string {
  const m = /^(\d{1,2}[A-Z])([A-Z]{2})(\d+)$/.exec(raw);
  if (!m) return raw;
  const digits = m[3].length / 2;
  return `${m[1]} ${m[2]} ${m[3].slice(0, digits)} ${m[3].slice(digits)}`;
}

// ---------- CRS registry (proj4 defs registered locally) ----------
// There is no external CRS transform endpoint in this build, so the console
// registers its own proj4 definitions: WGS84, NAD83, Web Mercator and all 120
// UTM zone codes. Conversions run through proj4 with these defs only.

const WGS84_DEF = "+proj=longlat +datum=WGS84 +no_defs";

proj4.defs("EPSG:4326", WGS84_DEF);
proj4.defs("EPSG:4269", "+proj=longlat +datum=NAD83 +no_defs");
proj4.defs("EPSG:3857", "+proj=merc +a=6378137 +b=6378137 +lat_ts=0.0 +lon_0=0.0 +x_0=0.0 +y_0=0 +k=1.0 +units=m +nadgrids=@null +no_defs");
const CRS_DEFS = new Map<number, string>([
  [4326, WGS84_DEF],
  [4269, "+proj=longlat +datum=NAD83 +no_defs"],
  [3857, "+proj=merc +a=6378137 +b=6378137 +lat_ts=0.0 +lon_0=0.0 +x_0=0.0 +y_0=0 +k=1.0 +units=m +nadgrids=@null +no_defs"],
]);
for (let z = 1; z <= 60; z++) {
  const zone = String(z).padStart(2, "0");
  const north = `+proj=utm +zone=${z} +datum=WGS84 +units=m +no_defs`;
  const south = `+proj=utm +zone=${z} +south +datum=WGS84 +units=m +no_defs`;
  proj4.defs(`EPSG:326${zone}`, north);
  proj4.defs(`EPSG:327${zone}`, south);
  CRS_DEFS.set(32600 + z, north);
  CRS_DEFS.set(32700 + z, south);
}

export const SUPPORTED_CRS_CODES = [4326, 4269, 3857, "32601-32660", "32701-32760"];

function crsSupported(code: number): boolean {
  return code === 4326 || code === 4269 || code === 3857 || (code >= 32601 && code <= 32660) || (code >= 32701 && code <= 32760);
}

// ---------- turf input types (no @types/geojson dependency needed) ----------

type TurfInput = Parameters<typeof lengthTurf>[0];

function asTurfFeature(geom: WktGeometry): TurfInput {
  return { type: "Feature", geometry: geom, properties: null } as unknown as TurfInput;
}

// ---------- suggestions ----------

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

function suggest(name: string): string[] {
  const lower = name.toLowerCase();
  const names = commandNames();
  const starts = names.filter((n) => n.startsWith(lower));
  const includes = names.filter((n) => !starts.includes(n) && lower.length >= 3 && n.includes(lower));
  const near = names.filter((n) => !starts.includes(n) && !includes.includes(n) && levenshtein(n, lower) <= 2);
  return [...starts, ...includes, ...near].slice(0, 6);
}

// ---------- command definitions ----------

const COMMANDS: CommandDef[] = [
  {
    name: "help",
    usage: "help [command]",
    help: "list every console command, or show usage and notes for one command",
    where: "both",
    run: (tokens) => {
      if (tokens.length === 0) {
        const lines: string[] = ["GEO OS console commands:", ""];
        for (const d of COMMANDS) lines.push(`  ${d.name.padEnd(8)} ${d.usage}`);
        lines.push("", "help <command> shows details; tab completes command names; up/down walks history");
        return { kind: "text", lines };
      }
      const name = tokens[0].toLowerCase();
      const d = COMMANDS.find((c) => c.name === name);
      if (!d) {
        return { kind: "error", message: `unknown command: "${name}"`, help: "type help for the full list", suggestions: suggest(name) };
      }
      return {
        kind: "table",
        title: `${d.name}: help`,
        columns: ["field", "value"],
        rows: [
          ["usage", d.usage],
          ["runs", d.where],
          ["help", d.help],
        ],
        note: "runs: client = applied in the browser, server = POST /api/geoos/console with local fallback, both = either",
      };
    },
  },
  {
    name: "ll",
    usage: "ll <lat> <lon>",
    help: "format a WGS84 coordinate as decimal degrees and DMS and link a jump intent the map applies",
    where: "both",
    run: (tokens) => {
      if (tokens.length !== 2) throw new ConsoleError(`ll takes exactly 2 arguments (lat lon), got ${tokens.length}`);
      const lat = latLon(tokens[0], "lat", true);
      const lon = latLon(tokens[1], "lon", false);
      return {
        kind: "jump",
        label: `${lat.toFixed(6)}, ${lon.toFixed(6)}`,
        lat,
        lon,
        lines: [
          `DD  : ${lat.toFixed(6)}, ${lon.toFixed(6)}`,
          `DMS : ${fmtDms(lat, true)}, ${fmtDms(lon, false)}`,
          "press Go to map to jump the map view to this point",
        ],
        payload: { lat, lon, latDms: fmtDms(lat, true), lonDms: fmtDms(lon, false) },
      };
    },
  },
  {
    name: "dms2dd",
    usage: "dms2dd <N|S> <d> <m> <s> <E|W> <d> <m> <s>",
    help: "convert degrees minutes seconds to decimal degrees exactly: dd = sign * (d + m/60 + s/3600)",
    where: "server",
    run: (tokens) => {
      if (tokens.length !== 8) {
        throw new ConsoleError(`dms2dd takes exactly 8 arguments (hemisphere d m s twice), got ${tokens.length}`);
      }
      const parts: number[] = [];
      for (const idx of [1, 2, 3, 5, 6, 7]) {
        const v = num(tokens[idx], `argument ${idx + 1}`);
        parts.push(v);
      }
      const [latD, latM, latS, lonD, lonM, lonS] = parts;
      for (const [v, label] of [
        [latM, "latitude minutes"],
        [latS, "latitude seconds"],
        [lonM, "longitude minutes"],
        [lonS, "longitude seconds"],
      ] as const) {
        if (v < 0 || v >= 60) throw new ConsoleError(`${label} must be in [0, 60), got ${v}`);
      }
      for (const [v, label] of [
        [latD, "latitude degrees"],
        [lonD, "longitude degrees"],
      ] as const) {
        if (v < 0) throw new ConsoleError(`${label} must be >= 0 (hemisphere carries the sign), got ${v}`);
      }
      const latAbs = latD + latM / 60 + latS / 3600;
      const lonAbs = lonD + lonM / 60 + lonS / 3600;
      if (latAbs > 90) throw new ConsoleError(`latitude magnitude ${latAbs} exceeds 90 degrees`);
      if (lonAbs > 180) throw new ConsoleError(`longitude magnitude ${lonAbs} exceeds 180 degrees`);
      const latHemi = tokens[0].toUpperCase();
      const lonHemi = tokens[4].toUpperCase();
      if (latHemi !== "N" && latHemi !== "S") throw new ConsoleError(`latitude hemisphere must be N or S, got "${tokens[0]}"`);
      if (lonHemi !== "E" && lonHemi !== "W") throw new ConsoleError(`longitude hemisphere must be E or W, got "${tokens[4]}"`);
      const lat = latHemi === "N" ? latAbs : -latAbs;
      const lon = lonHemi === "E" ? lonAbs : -lonAbs;
      return {
        kind: "table",
        title: "dms2dd result",
        columns: ["field", "value"],
        rows: [
          ["latitude DD", String(lat)],
          ["longitude DD", String(lon)],
          ["combined DD", `${lat}, ${lon}`],
          ["input", `${latHemi} ${latD} ${latM} ${latS} ${lonHemi} ${lonD} ${lonM} ${lonS}`],
        ],
        note: "dd = sign * (d + m/60 + s/3600), applied with exact decimal arithmetic on the inputs you gave",
        payload: { lat, lon },
      };
    },
  },
  {
    name: "mgrs",
    usage: "mgrs <MGRS string>",
    help: "convert an MGRS grid reference to lat/lon with the mgrs package; the point is the center of the grid cell",
    where: "server",
    run: (tokens) => {
      const raw = tokens.join("");
      if (!raw) throw new ConsoleError("mgrs takes an MGRS grid reference, e.g. mgrs 42R TN 98038 51004");
      const normalized = raw.toUpperCase().replace(/\s+/g, "");
      let point: [number, number];
      try {
        point = mgrsToPoint(normalized);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        throw new ConsoleError(`mgrs rejected "${raw}": ${msg}`);
      }
      const [lon, lat] = point;
      return {
        kind: "table",
        title: "mgrs result",
        columns: ["field", "value"],
        rows: [
          ["input", normalized],
          ["normalized", normalized],
          ["longitude DD", String(lon)],
          ["latitude DD", String(lat)],
          ["combined DD", `${lat.toFixed(6)}, ${lon.toFixed(6)}`],
          ["cell center", "the point is the center of the cell the reference denotes"],
        ],
        payload: { lon, lat, mgrs: normalized },
      };
    },
  },
  {
    name: "mgrsfwd",
    usage: "mgrsfwd <lat> <lon> [digits 3-5]",
    help: "convert lat/lon to an MGRS grid reference; 3 digits = 100 m, 4 = 10 m, 5 = 1 m resolution",
    where: "server",
    run: (tokens) => {
      if (tokens.length !== 2 && tokens.length !== 3) {
        throw new ConsoleError(`mgrsfwd takes lat lon and an optional digit count 3-5, got ${tokens.length} arguments`);
      }
      const lat = latLon(tokens[0], "lat", true);
      const lon = latLon(tokens[1], "lon", false);
      let digits = 5;
      if (tokens.length === 3) {
        const d = num(tokens[2], "digits");
        if (!Number.isInteger(d) || d < 3 || d > 5) throw new ConsoleError(`digits must be 3, 4 or 5, got ${tokens[2]}`);
        digits = d;
      }
      let raw: string;
      try {
        raw = mgrsForward([lon, lat], digits);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        throw new ConsoleError(`mgrs rejected this point: ${msg}`);
      }
      const resolution = digits === 3 ? "100 m" : digits === 4 ? "10 m" : "1 m";
      return {
        kind: "text",
        lines: [`MGRS: ${raw}`, `formatted: ${groupedMgrs(raw)}`, `resolution: ${resolution}`],
        payload: { mgrs: raw, formatted: groupedMgrs(raw), digits },
      };
    },
  },
  {
    name: "dist",
    usage: "dist <lat1> <lon1> <lat2> <lon2>",
    help: "great circle distance and initial bearing with the haversine formula on a mean Earth radius of 6371008.8 m",
    where: "server",
    run: (tokens) => {
      if (tokens.length !== 4) throw new ConsoleError(`dist takes exactly 4 arguments (lat1 lon1 lat2 lon2), got ${tokens.length}`);
      const lat1 = latLon(tokens[0], "lat1", true);
      const lon1 = latLon(tokens[1], "lon1", false);
      const lat2 = latLon(tokens[2], "lat2", true);
      const lon2 = latLon(tokens[3], "lon2", false);
      const meters = haversineMeters(lat1, lon1, lat2, lon2);
      const bearing = initialBearingDeg(lat1, lon1, lat2, lon2);
      return {
        kind: "table",
        title: "distance result",
        columns: ["metric", "value"],
        rows: [
          ["distance m", fmt(meters, 1)],
          ["distance km", fmt(meters / 1000, 3)],
          ["initial bearing", `${bearing.toFixed(2)} deg (${compass16(bearing)})`],
          ["formula", "haversine, mean Earth radius 6371008.8 m"],
        ],
        payload: { meters, km: meters / 1000, bearingDeg: bearing },
      };
    },
  },
  {
    name: "area",
    usage: 'area <WKT polygon>',
    help: "parse a POLYGON or MULTIPOLYGON (holes supported) and report geodesic area with turf and perimeter with turf length",
    where: "server",
    run: (_tokens, rest) => {
      const w = extractWkt(rest);
      const geom = parseWkt(w.wkt);
      const feature = asTurfFeature(geom);
      const areaM2 = areaTurf(feature);
      const perimeterM = lengthTurf(feature, { units: "meters" });
      const c = centroidTurf(feature);
      const center = c.geometry ? (c.geometry.coordinates as [number, number]) : null;
      const positions = geometryPositions(geom);
      const rings = ringCount(geom);
      return {
        kind: "table",
        title: "area result",
        columns: ["metric", "value"],
        rows: [
          ["geometry", geom.type],
          ["area m2", fmt(areaM2, 1)],
          ["area km2", fmt(areaM2 / 1e6, 6)],
          ["perimeter m", fmt(perimeterM, 1)],
          ["perimeter km", fmt(perimeterM / 1000, 3)],
          ["rings", String(rings)],
          ["vertices", String(positions.length)],
          ["centroid", center ? `${center[1].toFixed(6)}, ${center[0].toFixed(6)}` : "n/a"],
        ],
        note: "area by @turf/area (WGS84 geodesic), perimeter by @turf/length over every ring, coordinates read as lon lat",
        payload: { areaM2, perimeterM, rings, vertices: positions.length, type: geom.type, centroid: center },
      };
    },
  },
  {
    name: "buffer",
    usage: "buffer <WKT> <meters>",
    help: "buffer a polygon by a distance in meters with turf and return a GeoJSON FeatureCollection you can add as a map layer",
    where: "server",
    run: (_tokens, rest) => {
      const w = extractWkt(rest);
      const trailing = tokenizeArgs(w.remainder);
      if (trailing.length !== 1) {
        throw new ConsoleError(`buffer takes a WKT and exactly one distance in meters, got ${trailing.length} trailing tokens`);
      }
      const meters = num(trailing[0], "meters");
      if (meters <= 0) throw new ConsoleError(`meters must be > 0, got ${meters}`);
      if (meters > 5_000_000) throw new ConsoleError(`meters must be <= 5000000, got ${meters}`);
      const geom = parseWkt(w.wkt);
      let buffered: ReturnType<typeof bufferTurf>;
      try {
        buffered = bufferTurf(asTurfFeature(geom), meters, { units: "meters" });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        throw new ConsoleError(`turf buffer failed: ${msg}`);
      }
      const bufFeature = buffered && buffered.type === "Feature" ? buffered : buffered?.features[0] ?? null;
      if (!bufFeature || !bufFeature.geometry) {
        throw new ConsoleError(`buffer produced no geometry for the given WKT and distance ${meters} m`);
      }
      const bgeom = bufFeature.geometry;
      const positions: number[][] = [];
      walkPositions(bgeom.coordinates, positions);
      const rings = ringCount(bgeom.type === "Polygon" ? { type: "Polygon", coordinates: bgeom.coordinates as number[][][] } : { type: "MultiPolygon", coordinates: bgeom.coordinates as number[][][][] });
      const bufferedArea = areaTurf(bufFeature as unknown as TurfInput);
      const fc: ConsoleFc = {
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            geometry: { type: bgeom.type, coordinates: bgeom.coordinates as unknown },
            properties: { generatedBy: "console buffer", bufferMeters: meters, sourceType: geom.type },
          },
        ],
      };
      return {
        kind: "fc",
        label: `buffer ${meters} m`,
        fc,
        lines: [
          `buffer distance: ${fmt(meters, 1)} m`,
          `result: ${bgeom.type} with ${rings} ring${rings === 1 ? "" : "s"} and ${positions.length} vertices`,
          `result area: ${fmt(bufferedArea, 1)} m2 (${fmt(bufferedArea / 1e6, 6)} km2)`,
          "press Add as layer to draw this result on the map",
        ],
        payload: { bufferMeters: meters, rings, vertices: positions.length, areaM2: bufferedArea, type: bgeom.type },
      };
    },
  },
  {
    name: "bbox",
    usage: "bbox <WKT>",
    help: "compute the bounding box of a WKT polygon and link a fit intent the map applies",
    where: "server",
    run: (_tokens, rest) => {
      const w = extractWkt(rest);
      const geom = parseWkt(w.wkt);
      const positions = geometryPositions(geom);
      let minLon = Infinity;
      let minLat = Infinity;
      let maxLon = -Infinity;
      let maxLat = -Infinity;
      for (const [lon, lat] of positions) {
        minLon = Math.min(minLon, lon);
        minLat = Math.min(minLat, lat);
        maxLon = Math.max(maxLon, lon);
        maxLat = Math.max(maxLat, lat);
      }
      const bbox: [number, number, number, number] = [minLon, minLat, maxLon, maxLat];
      const widthM = haversineMeters(minLat, minLon, minLat, maxLon);
      const heightM = haversineMeters(minLat, minLon, maxLat, minLon);
      return {
        kind: "fit",
        label: `bbox ${geom.type}`,
        bbox,
        lines: [
          `bbox: [${bbox.map((v) => v.toString()).join(", ")}]`,
          `size: ${maxLon - minLon} deg lon x ${maxLat - minLat} deg lat`,
          `approx: ${fmt(widthM, 1)} m wide x ${fmt(heightM, 1)} m tall`,
          "press Go to map to fit the view to this bbox",
        ],
        payload: { bbox, widthDeg: maxLon - minLon, heightDeg: maxLat - minLat, widthM, heightM },
      };
    },
  },
  {
    name: "crs",
    usage: "crs <epsg:number> <lat> <lon>",
    help: "transform WGS84 lat/lon to a projected CRS via proj4 on the console server route; registered codes: 4326, 4269, 3857 and UTM zones 32601-32660 and 32701-32760",
    where: "server",
    run: (tokens) => {
      if (tokens.length !== 3) throw new ConsoleError(`crs takes exactly 3 arguments (epsg code, lat, lon), got ${tokens.length}`);
      const codeM = /^(?:epsg[:/]?(\d+))|(\d+)$/i.exec(tokens[0]);
      const codeRaw = codeM ? (codeM[1] ?? codeM[2]) : null;
      if (!codeRaw) throw new ConsoleError(`epsg argument must look like "epsg:32633" or "32633", got "${tokens[0]}"`);
      const code = Number(codeRaw);
      if (!Number.isInteger(code) || code <= 0) throw new ConsoleError(`epsg code must be a positive integer, got "${tokens[0]}"`);
      if (!crsSupported(code)) {
        throw new ConsoleError(
          `unsupported EPSG:${code}: this console registers 4326, 4269, 3857 and UTM zones 32601-32660 and 32701-32760 (no external CRS transform endpoint exists in this build)`,
        );
      }
      const lat = latLon(tokens[1], "lat", true);
      const lon = latLon(tokens[2], "lon", false);
      const target = CRS_DEFS.get(code);
      if (!target) throw new ConsoleError(`proj4 has no definition registered for EPSG:${code}`);
      const out = proj4(WGS84_DEF, target, [lon, lat]) as number[];
      const isDegrees = code === 4326 || code === 4269;
      return {
        kind: "table",
        title: `crs result EPSG:${code}`,
        columns: ["metric", "value"],
        rows: [
          ["code", `EPSG:${code}`],
          ["x (lon/easting)", out[0].toFixed(isDegrees ? 8 : 3)],
          ["y (lat/northing)", out[1].toFixed(isDegrees ? 8 : 3)],
          ["units", isDegrees ? "degrees" : "meters"],
          ["source", "proj4 with locally registered defs on the console server route"],
        ],
        payload: { code, x: out[0], y: out[1], units: isDegrees ? "degrees" : "meters" },
      };
    },
  },
  {
    name: "units",
    usage: "units <m|km|ft|mi>",
    help: "set the measure units the map uses for distances and areas",
    where: "client",
    run: (tokens) => {
      if (tokens.length !== 1) throw new ConsoleError(`units takes exactly one value: m, km, ft or mi`);
      const v = tokens[0].toLowerCase();
      if (v !== "m" && v !== "km" && v !== "ft" && v !== "mi") {
        throw new ConsoleError(`units must be m, km, ft or mi, got "${tokens[0]}"`);
      }
      return { kind: "client", action: { type: "setUnits", value: v }, lines: [`measure units set to ${v}`] };
    },
  },
  {
    name: "basemap",
    usage: "basemap <osm|satellite|topo>",
    help: "set the map basemap",
    where: "client",
    run: (tokens) => {
      if (tokens.length !== 1) throw new ConsoleError(`basemap takes exactly one value: osm, satellite or topo`);
      const v = tokens[0].toLowerCase();
      if (v !== "osm" && v !== "satellite" && v !== "topo") {
        throw new ConsoleError(`basemap must be osm, satellite or topo, got "${tokens[0]}"`);
      }
      return { kind: "client", action: { type: "setBasemap", value: v }, lines: [`basemap set to ${v}`] };
    },
  },
  {
    name: "mode",
    usage: "mode <pan|drawPoint|drawLine|drawPolygon|measure|note>",
    help: "set the map interaction mode",
    where: "client",
    run: (tokens) => {
      if (tokens.length !== 1) throw new ConsoleError(`mode takes exactly one value: pan, drawPoint, drawLine, drawPolygon, measure or note`);
      const v = tokens[0];
      if (v !== "pan" && v !== "drawPoint" && v !== "drawLine" && v !== "drawPolygon" && v !== "measure" && v !== "note") {
        throw new ConsoleError(`mode must be pan, drawPoint, drawLine, drawPolygon, measure or note, got "${tokens[0]}"`);
      }
      return { kind: "client", action: { type: "setMode", value: v }, lines: [`map mode set to ${v}`] };
    },
  },
  {
    name: "time",
    usage: "time",
    help: "print the current time in ISO UTC and local notation",
    where: "both",
    run: () => {
      const now = new Date();
      const iso = now.toISOString();
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "unknown";
      return {
        kind: "text",
        lines: [`UTC  : ${iso}`, `local: ${now.toLocaleString("en-GB")} (${tz})`],
        payload: { iso, tz },
      };
    },
  },
  {
    name: "ver",
    usage: "ver",
    help: "fetch /api/geoos/health and print the server version and store status",
    where: "client",
    run: async () => {
      try {
        const res = await fetch("/api/geoos/health");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const b = (await res.json()) as {
          version?: string;
          db?: { ok?: boolean; error?: string | null; counts?: { datasets?: number } };
        };
        return {
          kind: "text",
          lines: [
            `GEO OS server version: ${b.version ?? "unknown"}`,
            `database: ${b.db?.ok ? "connected" : `not ok: ${b.db?.error ?? "unknown"}`}`,
            `datasets on record: ${b.db?.counts?.datasets ?? "n/a"}`,
          ],
          payload: { version: b.version, dbOk: Boolean(b.db?.ok) },
        };
      } catch (e) {
        throw new ConsoleError(`health check failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
  },
];

const REGISTRY = new Map<string, CommandDef>(COMMANDS.map((d) => [d.name, d]));

export function commandNames(): string[] {
  return COMMANDS.map((d) => d.name);
}

export function commandCatalogue(): { name: string; usage: string; help: string; where: CommandWhere }[] {
  return COMMANDS.map((d) => ({ name: d.name, usage: d.usage, help: d.help, where: d.where }));
}

export function getCommand(name: string): CommandDef | null {
  return REGISTRY.get(name.toLowerCase()) ?? null;
}

export async function runConsole(raw: string): Promise<ConsoleResult> {
  const { name, rest } = splitCommand(raw);
  if (!name) return { kind: "error", message: "empty command: type help for the command list" };
  const def = REGISTRY.get(name);
  if (!def) {
    return {
      kind: "error",
      message: `unknown command: "${name}"`,
      help: "type help to list every command; help <command> shows usage",
      suggestions: suggest(name),
    };
  }
  try {
    const tokens = tokenizeArgs(rest);
    return await def.run(tokens, rest);
  } catch (e) {
    if (e instanceof ConsoleError) {
      return { kind: "error", message: e.message, help: def.usage };
    }
    return { kind: "error", message: `${def.name} failed: ${e instanceof Error ? e.message : String(e)}`, help: def.usage };
  }
}
