"use client";

// GEO OS Energy app: department Z tools with local state only (no store).
// Solar geometry runs on NOAA equations plus published clear-sky models;
// wind and terrain pull real keyless upstreams (Open-Meteo forecast,
// USGS 3DEP point elevations, Open-Meteo Copernicus DEM); Voronoi catchments,
// demand proxies and corridor sinuosity are deterministic math over the
// entered data. Failures surface verbatim, never blanked.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { fmtNumber, Panel, Stat } from "./shared-ui";

type LatLon = { lat: number; lon: number };

type SolarPositionNoon = {
  solarZenithDeg: number;
  solarElevationDeg: number;
  solarAzimuthDeg: number;
  hourAngleDeg: number;
  airMass: number | null;
  dni: number;
  ghi: number;
  dhi: number;
};

type SolarResp = {
  tool: string;
  lat: number;
  lon: number;
  date: string;
  stepMinutes: number;
  solarNoonUtcIso: string;
  declinationDeg: number;
  eqTimeMin: number;
  atSolarNoon: SolarPositionNoon;
  insolation: { totalWhPerM2: number; sunUpHours: number; stepMinutes: number; solarNoonUtcIso: string; note: string };
  hourlyClearSky: { utcIso: string; elevationDeg: number; zenithDeg: number; azimuthDeg: number; dni: number; ghi: number; dhi: number }[];
  modelNote: string;
  note: string;
  cached: boolean;
};

type WindSector = {
  centerDeg: number;
  fromDeg: number;
  toDeg: number;
  count: number;
  frequencyPct: number;
  meanSpeedMs: number | null;
  maxSpeedMs: number | null;
  meanDirectionDeg: number | null;
};

type WindResp = {
  tool: string;
  lat: number;
  lon: number;
  days: number;
  sectors: number;
  rows: { time: string; speedMs: number | null; dirDeg: number | null }[];
  nulls: { speed: number; direction: number };
  rose: {
    sectors: WindSector[];
    sectorSpanDeg: number;
    rows: number;
    validTotal: number;
    calmCount: number;
    calmPct: number;
    invalidCount: number;
    noDirectionCount: number;
    noSpeedCount: number;
    overallMeanSpeedMs: number | null;
    overallMaxSpeedMs: number | null;
    calmThresholdMs: number;
    note: string;
  };
  source: string;
  attribution: string;
  fetchedAt: string;
  cached: boolean;
};

type TerrainResp = {
  tool: string;
  start: LatLon;
  end: LatLon;
  count: number;
  source: string;
  requestedSource: string;
  attribution: string;
  fetchedAt: string;
  notes: string[];
  samples: { lat: number; lon: number; elevM: number }[];
  profile: {
    steps: { index: number; lat: number; lon: number; distM: number; elevM: number; segDistM: number | null; gradientPct: number | null }[];
    totalDistM: number;
    cumUpM: number;
    cumDownM: number;
    maxGradientPct: number | null;
    maxGradientIndex: number | null;
    methodNote: string;
  };
  cached: boolean;
};

type VoronoiCell = {
  name: string;
  lat: number;
  lon: number;
  cellPolygon: LatLon[];
  areaM2: number;
  loadCount: number;
  loadIndexes: number[];
};

type VoronoiResp = {
  tool: string;
  sites: VoronoiCell[];
  ties: number;
  notes: string[];
  methodNote: string;
};

type DemandResp = {
  tool: string;
  zones: {
    name: string;
    areaM2: number;
    population: number;
    densityPerKm2: number;
    perCapitaW: number;
    sharePct: number;
    peakKw: number;
    annualMWh: number;
  }[];
  totals: { population: number; areaM2: number; peakKw: number; annualMWh: number; sharePct: number };
  loadFactor: number;
  diversityFactor: number;
  methodNote: string;
};

type SinuosityResp = {
  tool: string;
  points: number;
  segments: number;
  pathLengthM: number;
  endpointDistanceM: number;
  sinuosity: number | null;
  classification: string;
  maxBearingChangeDeg: number | null;
  note: string;
};

const TABS = ["solar", "wind", "terrain", "voronoi", "demand", "sinuosity"] as const;
type Tab = (typeof TABS)[number];

const SOLAR_SPOTS = [
  { label: "Karachi", lat: 24.86, lon: 67.01, date: "2024-03-20" },
  { label: "Boulder", lat: 40.02, lon: -105.27, date: "2024-06-21" },
  { label: "Quito", lat: -0.18, lon: -78.47, date: "2024-03-20" },
];

const WIND_SPOTS = [
  { label: "Karachi coast", lat: 24.84, lon: 67.01 },
  { label: "Jhimpir wind corridor", lat: 25.76, lon: 67.9 },
  { label: "Gwadar", lat: 25.13, lon: 62.32 },
];

const VORONOI_SAMPLE_SITES = "A, 24.86, 67.01\nB, 24.88, 67.01\nC, 24.86, 67.04";
const VORONOI_SAMPLE_LOADS = "24.855, 67.0\n24.885, 67.02\n24.862, 67.038\n24.87, 67.01\n24.86, 67.01";

// Editable example attributes: populations are rounded 2023 Pakistan Bureau
// of Statistics census figures; polygons are rectangular proxies around
// approximate district centers, not official boundaries.
const DEMAND_SAMPLE =
  "Karachi Central, 24.925, 67.03, 3.33, 4.45, 3820000, 450\n" +
  "Karachi East, 24.885, 67.11, 3.33, 4.45, 3950000, 420\n" +
  "Karachi South, 24.85, 67.0, 3.33, 4.45, 2330000, 480\n" +
  "Korangi, 24.83, 67.13, 3.33, 4.45, 3200000, 380";

const SINUOSITY_SAMPLE = "24.86, 67.0\n24.87, 67.02\n24.86, 67.04";

function val(v: number | null | undefined, digits: number, unit: string, nullLabel = "no value"): string {
  if (v === null || v === undefined) return nullLabel;
  return `${fmtNumber(v, digits)}${unit ? ` ${unit}` : ""}`;
}

function ErrorBox({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <div role="alert" aria-live="assertive" className="mt-3 rounded-md border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-200">
      <p className="font-medium">Upstream failure (verbatim)</p>
      <p className="mt-1 break-words font-mono text-xs text-red-300">{error}</p>
      <Button size="sm" variant="outline" className="mt-2" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

function coordInputs(
  pairs: { key: string; label: string; value: string; setter: (v: string) => void }[]
) {
  return pairs.map((p) => (
    <Input
      key={p.key}
      className="h-9 w-28"
      inputMode="decimal"
      aria-label={p.label}
      placeholder={p.key}
      value={p.value}
      onChange={(e) => p.setter(e.target.value)}
    />
  ));
}

function CompassLabel({ deg }: { deg: number }) {
  const dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  return <>{fmtNumber(deg, 1)}&deg; {dirs[Math.round(((deg % 360) + 360) % 360 / 22.5) % 16]}</>;
}

export function EnergyApp() {
  const { toast } = useToast();
  const [tab, setTab] = useState<Tab>("solar");
  const [busy, setBusy] = useState(false);

  // solar state
  const [solLat, setSolLat] = useState("24.86");
  const [solLon, setSolLon] = useState("67.01");
  const [solDate, setSolDate] = useState("2024-03-20");
  const [solar, setSolar] = useState<SolarResp | null>(null);
  const [solarErr, setSolarErr] = useState<string | null>(null);

  // wind state
  const [windLat, setWindLat] = useState("25.76");
  const [windLon, setWindLon] = useState("67.9");
  const [windDays, setWindDays] = useState("3");
  const [windSectors, setWindSectors] = useState<8 | 16>(8);
  const [wind, setWind] = useState<WindResp | null>(null);
  const [windErr, setWindErr] = useState<string | null>(null);

  // terrain state
  const [tLat1, setTLat1] = useState("39.98");
  const [tLon1, setTLon1] = useState("-105.28");
  const [tLat2, setTLat2] = useState("40.02");
  const [tLon2, setTLon2] = useState("-105.35");
  const [tCount, setTCount] = useState("10");
  const [tSource, setTSource] = useState<"auto" | "usgs-epqs" | "open-meteo">("auto");
  const [terrain, setTerrain] = useState<TerrainResp | null>(null);
  const [terrainErr, setTerrainErr] = useState<string | null>(null);

  // voronoi state
  const [vSites, setVSites] = useState(VORONOI_SAMPLE_SITES);
  const [vLoads, setVLoads] = useState(VORONOI_SAMPLE_LOADS);
  const [voronoi, setVoronoi] = useState<VoronoiResp | null>(null);
  const [voronoiErr, setVoronoiErr] = useState<string | null>(null);

  // demand state
  const [demandRows, setDemandRows] = useState(DEMAND_SAMPLE);
  const [demand, setDemand] = useState<DemandResp | null>(null);
  const [demandErr, setDemandErr] = useState<string | null>(null);

  // sinuosity state
  const [sinuosityRows, setSinuosityRows] = useState(SINUOSITY_SAMPLE);
  const [sinuosity, setSinuosity] = useState<SinuosityResp | null>(null);
  const [sinuosityErr, setSinuosityErr] = useState<string | null>(null);

  function parseNum(raw: string, label: string): number {
    const v = Number(raw.trim());
    if (!Number.isFinite(v)) {
      throw new Error(`${label} is not a number: "${raw.trim()}"`);
    }
    return v;
  }

  function parseCoordPair(line: string, i: number): LatLon {
    const parts = line.split(",").map((s) => s.trim());
    if (parts.length !== 2) throw new Error(`line ${i + 1} must be "lat, lon": "${line.trim()}"`);
    const lat = parseNum(parts[0], `line ${i + 1} lat`);
    const lon = parseNum(parts[1], `line ${i + 1} lon`);
    if (lat < -90 || lat > 90) throw new Error(`line ${i + 1} lat out of range (-90..90): ${lat}`);
    if (lon < -180 || lon > 180) throw new Error(`line ${i + 1} lon out of range (-180..180): ${lon}`);
    return { lat, lon };
  }

  function parseRows(text: string, kind: "coord" | "named"): LatLon[] | { name: string; lat: number; lon: number }[] {
    const lines = text.split("\n").map((s) => s.trim()).filter((s) => s.length > 0);
    if (lines.length === 0) throw new Error("enter at least one row");
    return lines.map((line, i) => {
      if (kind === "coord") return parseCoordPair(line, i);
      const parts = line.split(",").map((s) => s.trim());
      if (parts.length !== 3) throw new Error(`line ${i + 1} must be "name, lat, lon": "${line}"`);
      const name = parts[0];
      if (name === "") throw new Error(`line ${i + 1} name is empty`);
      return { name, ...parseCoordPair(`${parts[1]}, ${parts[2]}`, i) };
    });
  }

  async function getJson(url: string): Promise<Record<string, unknown>> {
    const res = await fetch(url);
    const body = await res.json();
    if (!res.ok) {
      throw new Error(typeof body?.error === "string" ? body.error : `HTTP ${res.status}`);
    }
    return body as Record<string, unknown>;
  }

  async function postJson(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    const res = await fetch("/api/geoos/energy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await res.json();
    if (!res.ok) {
      throw new Error(typeof body?.error === "string" ? body.error : `HTTP ${res.status}`);
    }
    return body as Record<string, unknown>;
  }

  function runSolar(latOverride?: number, lonOverride?: number, dateOverride?: string) {
    const lat = latOverride ?? parseNum(solLat, "lat");
    const lon = lonOverride ?? parseNum(solLon, "lon");
    const date = dateOverride ?? solDate.trim();
    setBusy(true);
    setSolarErr(null);
    getJson(`/api/geoos/energy?tool=solar&lat=${lat}&lon=${lon}&date=${encodeURIComponent(date)}&step=10`)
      .then((b) => setSolar(b as unknown as SolarResp))
      .catch((e) => {
        setSolar(null);
        setSolarErr(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setBusy(false));
  }

  function runWind(latOverride?: number, lonOverride?: number) {
    const lat = latOverride ?? parseNum(windLat, "lat");
    const lon = lonOverride ?? parseNum(windLon, "lon");
    const days = parseNum(windDays, "days");
    if (days < 1 || days > 7 || Math.floor(days) !== days) {
      toast({ title: "Invalid days", description: "days must be an integer between 1 and 7", variant: "destructive" });
      return;
    }
    setBusy(true);
    setWindErr(null);
    getJson(`/api/geoos/energy?tool=wind&lat=${lat}&lon=${lon}&days=${days}&sectors=${windSectors}`)
      .then((b) => setWind(b as unknown as WindResp))
      .catch((e) => {
        setWind(null);
        setWindErr(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setBusy(false));
  }

  function runTerrain() {
    const lat1 = parseNum(tLat1, "lat1");
    const lon1 = parseNum(tLon1, "lon1");
    const lat2 = parseNum(tLat2, "lat2");
    const lon2 = parseNum(tLon2, "lon2");
    const count = parseNum(tCount, "count");
    if (count < 2 || count > 24 || Math.floor(count) !== count) {
      toast({ title: "Invalid count", description: "count must be an integer between 2 and 24", variant: "destructive" });
      return;
    }
    setBusy(true);
    setTerrainErr(null);
    getJson(
      `/api/geoos/energy?tool=terrain&lat1=${lat1}&lon1=${lon1}&lat2=${lat2}&lon2=${lon2}&count=${count}&source=${tSource}`
    )
      .then((b) => setTerrain(b as unknown as TerrainResp))
      .catch((e) => {
        setTerrain(null);
        setTerrainErr(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setBusy(false));
  }

  function runVoronoi() {
    setBusy(true);
    setVoronoiErr(null);
    let sites: { name: string; lat: number; lon: number }[];
    let loads: LatLon[];
    try {
      sites = parseRows(vSites, "named") as { name: string; lat: number; lon: number }[];
      loads = parseRows(vLoads, "coord") as LatLon[];
    } catch (e) {
      setBusy(false);
      toast({ title: "Input parse error", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
      return;
    }
    postJson({ tool: "voronoi", sites, loads })
      .then((b) => setVoronoi(b as unknown as VoronoiResp))
      .catch((e) => {
        setVoronoi(null);
        setVoronoiErr(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setBusy(false));
  }

  function runDemand() {
    setBusy(true);
    setDemandErr(null);
    let zones: Record<string, unknown>[];
    try {
      const lines = demandRows.split("\n").map((s) => s.trim()).filter((s) => s.length > 0);
      if (lines.length === 0) throw new Error("enter at least one zone row");
      zones = lines.map((line, i) => {
        const parts = line.split(",").map((s) => s.trim());
        if (parts.length !== 7) {
          throw new Error(
            `line ${i + 1} must be "name, lat, lon, halfLatKm, halfLonKm, population, perCapitaW": "${line}"`
          );
        }
        const lat = parseNum(parts[1], `line ${i + 1} lat`);
        const lon = parseNum(parts[2], `line ${i + 1} lon`);
        const halfLatDeg = parseNum(parts[3], `line ${i + 1} halfLatKm`) / 110.54;
        const halfLonDeg =
          parseNum(parts[4], `line ${i + 1} halfLonKm`) / (111.32 * Math.max(0.01, Math.cos((lat * Math.PI) / 180)));
        const population = parseNum(parts[5], `line ${i + 1} population`);
        const perCapitaW = parseNum(parts[6], `line ${i + 1} perCapitaW`);
        return {
          name: parts[0],
          polygon: [
            { lat: lat - halfLatDeg, lon: lon - halfLonDeg },
            { lat: lat - halfLatDeg, lon: lon + halfLonDeg },
            { lat: lat + halfLatDeg, lon: lon + halfLonDeg },
            { lat: lat + halfLatDeg, lon: lon - halfLonDeg },
          ],
          population,
          perCapitaW,
        };
      });
    } catch (e) {
      setBusy(false);
      toast({ title: "Input parse error", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
      return;
    }
    postJson({ tool: "demand", zones })
      .then((b) => setDemand(b as unknown as DemandResp))
      .catch((e) => {
        setDemand(null);
        setDemandErr(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setBusy(false));
  }

  function runSinuosity() {
    setBusy(true);
    setSinuosityErr(null);
    let points: LatLon[];
    try {
      points = parseRows(sinuosityRows, "coord") as LatLon[];
    } catch (e) {
      setBusy(false);
      toast({ title: "Input parse error", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
      return;
    }
    postJson({ tool: "sinuosity", points })
      .then((b) => setSinuosity(b as unknown as SinuosityResp))
      .catch((e) => {
        setSinuosity(null);
        setSinuosityErr(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setBusy(false));
  }

  const noon = solar?.atSolarNoon ?? null;
  const maxGhi = solar ? Math.max(...solar.hourlyClearSky.map((h) => h.ghi), 0) : 0;
  const rose = wind?.rose ?? null;
  const prof = terrain?.profile ?? null;
  const elevMin = terrain ? Math.min(...terrain.samples.map((s) => s.elevM)) : 0;
  const elevMax = terrain ? Math.max(...terrain.samples.map((s) => s.elevM)) : 0;

  // voronoi svg projection
  let vb: { minLat: number; maxLat: number; minLon: number; maxLon: number } | null = null;
  if (voronoi && voronoi.sites.length > 0) {
    const pts = voronoi.sites.flatMap((s) => s.cellPolygon);
    const lats = pts.map((p) => p.lat);
    const lons = pts.map((p) => p.lon);
    vb = { minLat: Math.min(...lats), maxLat: Math.max(...lats), minLon: Math.min(...lons), maxLon: Math.max(...lons) };
  }
  const CELL_FILLS = ["fill-emerald-500/25 stroke-emerald-400", "fill-sky-500/25 stroke-sky-400", "fill-amber-500/25 stroke-amber-400", "fill-fuchsia-500/25 stroke-fuchsia-400", "fill-rose-500/25 stroke-rose-400", "fill-teal-500/25 stroke-teal-400"];

  function svgXY(p: LatLon): [number, number] {
    if (!vb) return [0, 0];
    const dLat = Math.max(1e-9, vb.maxLat - vb.minLat);
    const dLon = Math.max(1e-9, vb.maxLon - vb.minLon);
    return [((p.lon - vb.minLon) / dLon) * 280 + 10, ((vb.maxLat - p.lat) / dLat) * 180 + 10];
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="energy tool tabs">
        {TABS.map((t) => (
          <Button
            key={t}
            size="sm"
            variant={tab === t ? "default" : "outline"}
            role="tab"
            aria-selected={tab === t}
            aria-label={`${t} tool tab`}
            onClick={() => setTab(t)}
          >
            {t}
          </Button>
        ))}
      </div>

      {tab === "solar" ? (
        <Panel title="Solar geometry and clear-sky resource (NOAA equations, no external data)">
          <div className="flex flex-wrap items-center gap-2">
            {coordInputs([
              { key: "lat", label: "latitude, decimal degrees", value: solLat, setter: setSolLat },
              { key: "lon", label: "longitude, decimal degrees", value: solLon, setter: setSolLon },
            ])}
            <Input
              className="h-9 w-36"
              aria-label="UTC date, YYYY-MM-DD"
              placeholder="YYYY-MM-DD"
              value={solDate}
              onChange={(e) => setSolDate(e.target.value)}
            />
            <Button size="sm" onClick={() => runSolar()} disabled={busy} aria-label="compute solar geometry">
              {busy ? "Computing..." : "Compute"}
            </Button>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5" aria-label="quick solar spots">
            {SOLAR_SPOTS.map((s) => (
              <Button
                key={s.label}
                size="sm"
                variant="ghost"
                className="h-7 border border-zinc-800 px-2 text-xs"
                disabled={busy}
                onClick={() => {
                  setSolLat(String(s.lat));
                  setSolLon(String(s.lon));
                  setSolDate(s.date);
                  runSolar(s.lat, s.lon, s.date);
                }}
              >
                {s.label}
              </Button>
            ))}
          </div>
          {solarErr ? <ErrorBox error={solarErr} onRetry={() => runSolar()} /> : null}
          {!solar && !solarErr ? (
            <p className="mt-3 text-sm text-zinc-500">
              Enter coordinates and a date, or pick a spot. Results are evaluated at local solar noon for that UTC date;
              the insolation total integrates Haurwitz clear-sky GHI over the solar day.
            </p>
          ) : null}
          {solar && noon ? (
            <div className="mt-3 grid gap-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
                <span aria-label="query point">{solar.lat.toFixed(4)}, {solar.lon.toFixed(4)}</span>
                <span>date {solar.date}</span>
                <span>local solar noon {solar.solarNoonUtcIso.slice(11, 19)} UTC</span>
                <span>{solar.cached ? "cache hit" : "computed locally"}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                <Stat label="Declination" value={val(solar.declinationDeg, 2, "deg")} sub="NOAA fractional-year series" />
                <Stat label="Equation of time" value={val(solar.eqTimeMin, 2, "min")} sub="apparent minus mean solar time" />
                <Stat label="Noon zenith" value={val(noon.solarZenithDeg, 2, "deg")} sub={`elevation ${val(noon.solarElevationDeg, 2, "deg")}`} />
                <Stat label="Noon azimuth" value={<CompassLabel deg={noon.solarAzimuthDeg} />} sub="clockwise from north" />
                <Stat label="Air mass" value={val(noon.airMass, 3, "")} sub="Kasten and Young 1989" />
                <Stat label="Clear-sky DNI" value={val(noon.dni, 0, "W/m2")} sub="Meinel and Meinel beam" />
                <Stat label="Clear-sky GHI" value={val(noon.ghi, 0, "W/m2")} sub="Haurwitz global horizontal" />
                <Stat label="Clear-sky DHI" value={val(noon.dhi, 0, "W/m2")} sub="residual, clipped at 0" />
                <Stat
                  label="Daily insolation"
                  value={`${fmtNumber(solar.insolation.totalWhPerM2 / 1000, 2)} kWh/m2`}
                  sub={`sun up ${fmtNumber(solar.insolation.sunUpHours, 2)} h (10 min steps)`}
                />
                <Stat label="Noon hour angle" value={val(noon.hourAngleDeg, 2, "deg")} sub="0 at solar noon" />
              </div>
              <div
                role="img"
                aria-label={`clear-sky GHI across the solar day, 24 hourly points, noon peak ${fmtNumber(maxGhi, 0)} W/m2`}
                className="mt-1 flex h-20 items-end gap-px rounded-md border border-zinc-800 bg-zinc-950/60 p-1"
              >
                {solar.hourlyClearSky.map((h, i) => (
                  <div
                    key={i}
                    title={`${h.utcIso.slice(11, 16)} UTC | elev ${fmtNumber(h.elevationDeg, 1)} deg | GHI ${fmtNumber(h.ghi, 0)} W/m2`}
                    className={
                      h.elevationDeg > 0
                        ? "min-w-[2px] flex-1 rounded-t-[1px] bg-amber-400/80"
                        : "min-w-[2px] flex-1 rounded-[1px] border border-dashed border-zinc-700 bg-zinc-900"
                    }
                    style={{ height: h.ghi > 0 && maxGhi > 0 ? `${Math.max(4, Math.round((h.ghi / maxGhi) * 100))}%` : "6px" }}
                  />
                ))}
              </div>
              <p className="text-xs text-zinc-600">{solar.modelNote}</p>
            </div>
          ) : null}
        </Panel>
      ) : null}

      {tab === "wind" ? (
        <Panel title="Wind rose from real Open-Meteo hourly wind (keyless)">
          <div className="flex flex-wrap items-center gap-2">
            {coordInputs([
              { key: "lat", label: "latitude, decimal degrees", value: windLat, setter: setWindLat },
              { key: "lon", label: "longitude, decimal degrees", value: windLon, setter: setWindLon },
            ])}
            <Input
              className="h-9 w-16"
              inputMode="numeric"
              aria-label="forecast days, integer 1 to 7"
              placeholder="days"
              value={windDays}
              onChange={(e) => setWindDays(e.target.value)}
            />
            <div className="flex items-center gap-1" role="group" aria-label="sector count">
              <Button size="sm" variant={windSectors === 8 ? "default" : "outline"} onClick={() => setWindSectors(8)} aria-label="8 sectors">
                8
              </Button>
              <Button size="sm" variant={windSectors === 16 ? "default" : "outline"} onClick={() => setWindSectors(16)} aria-label="16 sectors">
                16
              </Button>
            </div>
            <Button size="sm" onClick={() => runWind()} disabled={busy} aria-label="fetch wind rose">
              {busy ? "Fetching..." : "Fetch"}
            </Button>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5" aria-label="quick wind spots">
            {WIND_SPOTS.map((s) => (
              <Button
                key={s.label}
                size="sm"
                variant="ghost"
                className="h-7 border border-zinc-800 px-2 text-xs"
                disabled={busy}
                onClick={() => {
                  setWindLat(String(s.lat));
                  setWindLon(String(s.lon));
                  runWind(s.lat, s.lon);
                }}
              >
                {s.label}
              </Button>
            ))}
          </div>
          {windErr ? <ErrorBox error={windErr} onRetry={() => runWind()} /> : null}
          {!wind && !windErr ? (
            <p className="mt-3 text-sm text-zinc-500">
              Directions are FROM directions. Calm hours (speed under 0.5 m/s) are excluded from sectors and reported
              separately; hours with null direction or null speed are counted invalid, never dropped silently.
            </p>
          ) : null}
          {wind && rose ? (
            <div className="mt-3 grid gap-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
                <span aria-label="query point">{wind.lat.toFixed(4)}, {wind.lon.toFixed(4)}</span>
                <span>{wind.days} day(s) UTC hourly, {wind.rows.length} rows</span>
                <span>sectors {wind.sectors} ({rose.sectorSpanDeg} deg each)</span>
                <span>{wind.cached ? "cache hit (15 min TTL)" : "fresh fetch"}</span>
                <span>{wind.source}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                <Stat label="Mean speed" value={val(rose.overallMeanSpeedMs, 2, "m/s")} sub="valid rows" />
                <Stat label="Max speed" value={val(rose.overallMaxSpeedMs, 2, "m/s")} sub="valid rows" />
                <Stat label="Calm" value={`${fmtNumber(rose.calmPct, 1)}%`} sub={`${rose.calmCount} rows under ${rose.calmThresholdMs} m/s`} />
                <Stat label="Invalid" value={`${rose.invalidCount}`} sub={`no dir ${rose.noDirectionCount}, no speed ${rose.noSpeedCount}`} />
                <Stat label="Valid rows" value={`${rose.validTotal}`} sub={`of ${rose.rows} fetched`} />
              </div>
              <div className="grid gap-1" aria-label="wind rose sectors">
                {rose.sectors.map((s, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs">
                    <span className="w-12 shrink-0 text-right text-zinc-400" aria-label={`sector center ${s.centerDeg} degrees`}>
                      {s.centerDeg}&deg;
                    </span>
                    <div className="h-4 min-w-0 flex-1 rounded-sm bg-zinc-950/60" aria-hidden="true">
                      <div
                        className="h-4 rounded-sm bg-sky-500/80"
                        style={{ width: `${Math.min(100, Math.max(0, s.frequencyPct))}%` }}
                        title={`${s.centerDeg} deg | ${s.count} rows | ${fmtNumber(s.frequencyPct, 1)}% | mean ${s.meanSpeedMs === null ? "n/a" : fmtNumber(s.meanSpeedMs, 2)} m/s`}
                      />
                    </div>
                    <span className="w-14 shrink-0 text-zinc-400" aria-label={`sector frequency ${s.frequencyPct} percent`}>
                      {fmtNumber(s.frequencyPct, 1)}%
                    </span>
                    <span className="w-24 shrink-0 text-zinc-500">
                      {s.count > 0 ? `mean ${fmtNumber(s.meanSpeedMs ?? 0, 1)} max ${fmtNumber(s.maxSpeedMs ?? 0, 1)} m/s` : "no rows"}
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-xs text-zinc-600">{rose.note}</p>
              <p className="text-xs text-zinc-600">{wind.attribution}</p>
            </div>
          ) : null}
        </Panel>
      ) : null}

      {tab === "terrain" ? (
        <Panel title="Terrain profile from real DEM elevations (USGS 3DEP / Open-Meteo Copernicus)">
          <div className="flex flex-wrap items-center gap-2">
            {coordInputs([
              { key: "lat1", label: "start latitude", value: tLat1, setter: setTLat1 },
              { key: "lon1", label: "start longitude", value: tLon1, setter: setTLon1 },
              { key: "lat2", label: "end latitude", value: tLat2, setter: setTLat2 },
              { key: "lon2", label: "end longitude", value: tLon2, setter: setTLon2 },
            ])}
            <Input
              className="h-9 w-16"
              inputMode="numeric"
              aria-label="sample count, integer 2 to 24"
              placeholder="count"
              value={tCount}
              onChange={(e) => setTCount(e.target.value)}
            />
            <div className="flex items-center gap-1" role="group" aria-label="elevation source">
              {(["auto", "usgs-epqs", "open-meteo"] as const).map((s) => (
                <Button key={s} size="sm" variant={tSource === s ? "default" : "outline"} onClick={() => setTSource(s)} aria-label={`source ${s}`}>
                  {s}
                </Button>
              ))}
            </div>
            <Button size="sm" onClick={runTerrain} disabled={busy} aria-label="fetch terrain profile">
              {busy ? "Fetching..." : "Fetch"}
            </Button>
          </div>
          {terrainErr ? <ErrorBox error={terrainErr} onRetry={runTerrain} /> : null}
          {!terrain && !terrainErr ? (
            <p className="mt-3 text-sm text-zinc-500">
              The default corridor climbs from Boulder into the Colorado foothills. Inside 3DEP coverage (CONUS, Alaska,
              Hawaii, Puerto Rico) auto selects USGS EPQS point queries at 1 m source resolution, elsewhere Open-Meteo
              serves Copernicus DEM 90 m. USGS calls are spaced 300 ms apart, so keep counts small.
            </p>
          ) : null}
          {terrain && prof ? (
            <div className="mt-3 grid gap-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
                <span aria-label="corridor">
                  {terrain.start.lat.toFixed(4)}, {terrain.start.lon.toFixed(4)} to {terrain.end.lat.toFixed(4)}, {terrain.end.lon.toFixed(4)}
                </span>
                <span>{terrain.samples.length} real elevation points</span>
                <span>source {terrain.source}</span>
                <span>{terrain.cached ? "cache hit (1 h TTL)" : "fresh fetch"}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                <Stat label="Corridor length" value={`${fmtNumber(prof.totalDistM / 1000, 2)} km`} sub="haversine, R 6371008.8 m" />
                <Stat label="Elevation range" value={`${fmtNumber(elevMin, 0)} to ${fmtNumber(elevMax, 0)} m`} sub="from DEM samples" />
                <Stat label="Cumulative up" value={val(prof.cumUpM, 0, "m")} sub="sum of rises" />
                <Stat label="Cumulative down" value={val(prof.cumDownM, 0, "m")} sub="sum of drops" />
                <Stat
                  label="Max gradient"
                  value={prof.maxGradientPct === null ? "no value" : `${fmtNumber(prof.maxGradientPct, 2)}%`}
                  sub={prof.maxGradientIndex === null ? "flat or degenerate" : `at step ${prof.maxGradientIndex}`}
                />
              </div>
              <div
                role="img"
                aria-label={`profile elevation bars from ${fmtNumber(elevMin, 0)} to ${fmtNumber(elevMax, 0)} meters over ${terrain.samples.length} points`}
                className="flex h-20 items-end gap-px rounded-md border border-zinc-800 bg-zinc-950/60 p-1"
              >
                {prof.steps.map((s) => (
                  <div
                    key={s.index}
                    title={`step ${s.index} | ${s.lat.toFixed(4)}, ${s.lon.toFixed(4)} | ${fmtNumber(s.elevM, 1)} m | ${s.gradientPct === null ? "n/a" : `${fmtNumber(s.gradientPct, 2)}%`}`}
                    className={
                      prof.maxGradientIndex === s.index
                        ? "min-w-[2px] flex-1 rounded-t-[1px] bg-red-400/90"
                        : "min-w-[2px] flex-1 rounded-t-[1px] bg-emerald-500/80"
                    }
                    style={{
                      height:
                        elevMax > elevMin
                          ? `${Math.max(4, Math.round(((s.elevM - elevMin) / (elevMax - elevMin)) * 100))}%`
                          : "6px",
                    }}
                  />
                ))}
              </div>
              {terrain.notes.length > 0 ? (
                <div className="text-xs text-zinc-500" aria-label="fetcher notes">
                  {terrain.notes.map((n, i) => (
                    <p key={i}>{n}</p>
                  ))}
                </div>
              ) : null}
              <p className="text-xs text-zinc-600">{prof.methodNote}</p>
              <p className="text-xs text-zinc-600">{terrain.attribution}</p>
            </div>
          ) : null}
        </Panel>
      ) : null}

      {tab === "voronoi" ? (
        <Panel title="Substation catchments (in-house Voronoi, deterministic)">
          <div className="grid gap-2 lg:grid-cols-2">
            <div>
              <label className="text-xs text-zinc-400" htmlFor="v-sites">Sites, one per line: name, lat, lon</label>
              <Textarea
                id="v-sites"
                className="mt-1 min-h-24 font-mono text-xs"
                aria-label="substation sites, one per line as name, lat, lon"
                value={vSites}
                onChange={(e) => setVSites(e.target.value)}
              />
            </div>
            <div>
              <label className="text-xs text-zinc-400" htmlFor="v-loads">Loads, one per line: lat, lon</label>
              <Textarea
                id="v-loads"
                className="mt-1 min-h-24 font-mono text-xs"
                aria-label="load points, one per line as lat, lon"
                value={vLoads}
                onChange={(e) => setVLoads(e.target.value)}
              />
            </div>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={runVoronoi} disabled={busy} aria-label="compute voronoi catchments">
              {busy ? "Computing..." : "Compute"}
            </Button>
            <span className="text-xs text-zinc-600">Editable example set; replace with your real assets.</span>
          </div>
          {voronoiErr ? <ErrorBox error={voronoiErr} onRetry={runVoronoi} /> : null}
          {voronoi && vb ? (
            <div className="mt-3 grid gap-3 lg:grid-cols-2">
              <svg viewBox="0 0 300 200" className="w-full rounded-md border border-zinc-800 bg-zinc-950/60" role="img" aria-label="voronoi cell map">
                {voronoi.sites.map((s, i) => (
                  <polygon
                    key={i}
                    points={s.cellPolygon.map((p) => svgXY(p).join(",")).join(" ")}
                    className={`${CELL_FILLS[i % CELL_FILLS.length]} stroke-1`}
                    fill-opacity="1"
                  >
                    <title>{`${s.name}: ${fmtNumber(s.areaM2 / 1e6, 2)} km2, ${s.loadCount} loads`}</title>
                  </polygon>
                ))}
                {voronoi.sites.map((s, i) => {
                  const [x, y] = svgXY({ lat: s.lat, lon: s.lon });
                  return (
                    <g key={`s${i}`}>
                      <circle cx={x} cy={y} r="4" className="fill-zinc-100" />
                      <text x={x + 6} y={y + 3} className="fill-zinc-100 text-[9px]">{s.name}</text>
                    </g>
                  );
                })}
              </svg>
              <div className="grid gap-2">
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-500">
                  <span>{voronoi.sites.length} cells</span>
                  <span>{voronoi.ties} tie(s) broken to lowest site index</span>
                </div>
                {voronoi.sites.map((s, i) => (
                  <div key={i} className="flex items-center justify-between gap-2 rounded-md border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-sm">
                    <span className="font-medium text-zinc-200">{s.name}</span>
                    <span className="text-zinc-400">{fmtNumber(s.areaM2 / 1e6, 2)} km2</span>
                    <span className="text-zinc-400">{s.loadCount} loads</span>
                    <span className="font-mono text-xs text-zinc-600">[{s.loadIndexes.join(", ")}]</span>
                  </div>
                ))}
                {voronoi.notes.map((n, i) => (
                  <p key={i} className="text-xs text-amber-300/80">{n}</p>
                ))}
                <p className="text-xs text-zinc-600">{voronoi.methodNote}</p>
              </div>
            </div>
          ) : null}
        </Panel>
      ) : null}

      {tab === "demand" ? (
        <Panel title="Energy demand proxy zones (deterministic allocation)">
          <label className="text-xs text-zinc-400" htmlFor="demand-rows">
            One zone per line: name, lat, lon, halfLatKm, halfLonKm, population, perCapitaW (rectangular proxy polygon is
            built around the center; half sizes convert with 110.54 km per degree lat and 111.32 cos(lat) per degree lon)
          </label>
          <Textarea
            id="demand-rows"
            className="mt-1 min-h-24 font-mono text-xs"
            aria-label="demand zones, one per line"
            value={demandRows}
            onChange={(e) => setDemandRows(e.target.value)}
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={runDemand} disabled={busy} aria-label="compute demand zones">
              {busy ? "Computing..." : "Compute"}
            </Button>
            <span className="text-xs text-zinc-600">
              Example rows: rounded 2023 Pakistan census populations (PBS) on approximate district centers; replace with
              your real attributes and boundaries.
            </span>
          </div>
          {demandErr ? <ErrorBox error={demandErr} onRetry={runDemand} /> : null}
          {demand ? (
            <div className="mt-3 grid gap-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Stat label="Total population" value={fmtNumber(demand.totals.population, 0)} sub={`${demand.zones.length} zones`} />
                <Stat label="Total area" value={`${fmtNumber(demand.totals.areaM2 / 1e6, 1)} km2`} sub="shoelace, local meter space" />
                <Stat label="Total peak" value={`${fmtNumber(demand.totals.peakKw / 1000, 0)} MW`} sub={`load factor ${demand.loadFactor}, diversity ${demand.diversityFactor}`} />
                <Stat label="Total annual energy" value={`${fmtNumber(demand.totals.annualMWh / 1000, 1)} GWh`} sub="8760 h basis" />
              </div>
              <div className="grid gap-1" aria-label="zone shares">
                {demand.zones.map((z, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs">
                    <span className="w-32 shrink-0 truncate text-zinc-300">{z.name}</span>
                    <div className="h-4 min-w-0 flex-1 rounded-sm bg-zinc-950/60" aria-hidden="true">
                      <div
                        className="h-4 rounded-sm bg-amber-400/80"
                        style={{ width: `${Math.min(100, Math.max(0, z.sharePct))}%` }}
                        title={`${z.name} | ${fmtNumber(z.sharePct, 2)}% of population | peak ${fmtNumber(z.peakKw / 1000, 1)} MW`}
                      />
                    </div>
                    <span className="w-16 shrink-0 text-zinc-400">{fmtNumber(z.sharePct, 1)}%</span>
                    <span className="w-52 shrink-0 text-zinc-500">
                      {fmtNumber(z.densityPerKm2, 0)}/km2, peak {fmtNumber(z.peakKw / 1000, 1)} MW, {fmtNumber(z.annualMWh / 1000, 1)} GWh/a
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-xs text-zinc-600">{demand.methodNote}</p>
            </div>
          ) : null}
        </Panel>
      ) : null}

      {tab === "sinuosity" ? (
        <Panel title="Corridor sinuosity index (transmission alignment screening)">
          <label className="text-xs text-zinc-400" htmlFor="sinuosity-rows">Corridor polyline, one vertex per line: lat, lon</label>
          <Textarea
            id="sinuosity-rows"
            className="mt-1 min-h-24 font-mono text-xs"
            aria-label="corridor vertices, one per line as lat, lon"
            value={sinuosityRows}
            onChange={(e) => setSinuosityRows(e.target.value)}
          />
          <div className="mt-2">
            <Button size="sm" onClick={runSinuosity} disabled={busy} aria-label="compute sinuosity">
              {busy ? "Computing..." : "Compute"}
            </Button>
          </div>
          {sinuosityErr ? <ErrorBox error={sinuosityErr} onRetry={runSinuosity} /> : null}
          {sinuosity ? (
            <div className="mt-3 grid gap-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                <Stat label="Path length" value={`${fmtNumber(sinuosity.pathLengthM / 1000, 3)} km`} sub={`${sinuosity.segments} segments`} />
                <Stat label="Endpoint distance" value={`${fmtNumber(sinuosity.endpointDistanceM / 1000, 3)} km`} sub="great-circle" />
                <Stat
                  label="Sinuosity"
                  value={sinuosity.sinuosity === null ? "undefined" : fmtNumber(sinuosity.sinuosity, 4)}
                  sub={sinuosity.sinuosity === null ? sinuosity.note : "path / endpoint distance"}
                />
                <Stat label="Classification" value={sinuosity.classification} sub="thresholds documented in the lib" />
                <Stat
                  label="Max bearing change"
                  value={sinuosity.maxBearingChangeDeg === null ? "single segment" : `${fmtNumber(sinuosity.maxBearingChangeDeg, 1)} deg`}
                  sub="largest turn between segments"
                />
              </div>
              <p className="text-xs text-zinc-600">{sinuosity.note}</p>
            </div>
          ) : null}
        </Panel>
      ) : null}
    </div>
  );
}
