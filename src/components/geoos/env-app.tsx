"use client";

// GEO OS Environmental Intelligence app: live air quality (Open-Meteo Air
// Quality API, CAMS model, keyless), Gaussian plume dispersion (Pasquill-
// Gifford + Briggs), point-source noise attenuation (ISO 9613-2 simplified),
// water quality index (NSF style sub-indices plus CCME WQI) and wind-rose
// weighted site screening. All computation runs server-side through
// /api/geoos/env; failures are shown verbatim and nulls stay honest.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useGeoOs } from "./store";
import { fmtNumber, Panel, Stat } from "./shared-ui";

type UsAqiBandKey = "good" | "moderate" | "usg" | "unhealthy" | "very-unhealthy" | "hazardous";

type AirCurrent = {
  time: string;
  pm25: number | null;
  pm10: number | null;
  ozone: number | null;
  no2: number | null;
  so2: number | null;
  co: number | null;
  usAqi: number | null;
  eaqi: number | null;
};

type AirHourlyRow = {
  time: string;
  pm25: number | null;
  pm10: number | null;
  ozone: number | null;
  no2: number | null;
  so2: number | null;
  co: number | null;
  usAqi: number | null;
  eaqi: number | null;
};

type AirResp = {
  lat: number;
  lon: number;
  timezone: string;
  utcOffsetSeconds: number;
  current: AirCurrent;
  currentUnits: Record<string, string>;
  hourly: AirHourlyRow[];
  summary: {
    maxPm25Ugm3: number | null;
    maxPm25Time: string | null;
    maxUsAqi: number | null;
    maxEaqi: number | null;
    hourlyRows: number;
    nullCounts: { pm25: number; pm10: number; usAqi: number; eaqi: number };
  };
  computed: {
    usAqiBand: { key: UsAqiBandKey; label: string } | null;
    eea: { index: number; band: string; worst: string; subIndices: { pollutant: string; band: string; index: number }[] } | null;
    upstreamEaqiBand: string | null;
    bandAgreesWithUpstreamEaqi: boolean | null;
  };
  source: string;
  attribution: string;
  fetchedAt: string;
  cached: boolean;
};

type PlumeRow = { xM: number; sigmaYM: number; sigmaZM: number; cUgm3: number };

type PlumeResp = {
  ok: boolean;
  inputs: Record<string, unknown>;
  windSpeedMpsUsed: number;
  buoyancyFluxM4S3: number | null;
  plumeRiseFinalM: number;
  plumeRiseMode: string;
  riseTrajectory: { xM: number; riseM: number }[];
  effectiveHeightM: number;
  grid: PlumeRow[];
  peak: { xM: number; cUgm3: number };
  contours: { thresholdUgm3: number; contourXM: number | null; exceededThroughGridEnd: boolean }[];
  notes: string[];
};

type NoiseBandRow = { hz: number; lwDb: number; adivDb: number; aatmDb: number; abarDb: number; lpDb: number; aWeightDb: number; lpADb: number };

type NoiseResp = {
  ok: boolean;
  inputs: Record<string, unknown>;
  bands: NoiseBandRow[];
  totalLpADb: number;
  geometricDropPerDoublingDb: number;
  doubling: { distanceM: number; totalLpADb: number }[];
  doublingDropDb: number;
  who: { dayThresholdDb: number; nightThresholdDb: number; dayVerdict: string; nightVerdict: string; dayExceedDb: number; nightExceedDb: number };
  notes: string[];
};

type WqiResp = {
  ok: boolean;
  nsf: {
    readings: Record<string, number | null>;
    doSaturationMgL: number | null;
    doPercentSat: number | null;
    subIndices: { param: string; label: string; value: number | null; unit: string; q: number | null; weightNorm: number }[];
    wqi: number | null;
    wqiClass: string | null;
    weightsRenormalized: boolean;
    notes: string[];
  };
  ccme: {
    totalParams: number;
    failedParams: number;
    totalTests: number;
    failedTests: number;
    f1: number;
    f2: number;
    f3: number;
    wqi: number;
    category: string;
    harmonicVariantWqi: number;
    nse: { param: string; nse: number }[];
    notes: string[];
  } | null;
};

type ScreenResp = {
  ok: boolean;
  activities: {
    id: string;
    kind: string;
    lat: number;
    lon: number;
    severity: number;
    bufferM: number;
    distanceM: number;
    bearingDeg: number;
    decayWeight: number;
    downwindFraction: number | null;
    windMixFactor: number;
    contribution: number;
  }[];
  compositeScore: number | null;
  band: string | null;
  windHours: number;
  meanWindSpeedMs: number | null;
  windDataAvailable: boolean;
  formula: string;
  notes: string[];
  wind: { hours: number; attribution: string };
  cached: boolean;
};

type TabId = "air" | "plume" | "noise" | "wqi" | "screen";

const TABS: { id: TabId; label: string }[] = [
  { id: "air", label: "Air quality" },
  { id: "plume", label: "Plume dispersion" },
  { id: "noise", label: "Noise attenuation" },
  { id: "wqi", label: "Water quality index" },
  { id: "screen", label: "Site screening" },
];

const AIR_SPOTS: { label: string; lat: number; lon: number }[] = [
  { label: "Karachi", lat: 24.86, lon: 67.01 },
  { label: "Delhi", lat: 28.61, lon: 77.21 },
  { label: "Lahore", lat: 31.55, lon: 74.35 },
  { label: "Beijing", lat: 39.9, lon: 116.41 },
];

const SAMPLE_SCREEN_JSON = JSON.stringify(
  [
    { id: "iron works", kind: "industry", lat: 24.8789, lon: 67.01, severity: 6, bufferKm: 5 },
    { id: "landfill", kind: "waste", lat: 24.85, lon: 67.001, severity: 4, bufferKm: 3 },
  ],
  null,
  2
);

function numStr(v: number | null, digits = 2, suffix = "", nullLabel = "no value"): string {
  if (v === null) return nullLabel;
  return `${fmtNumber(v, digits)}${suffix}`;
}

function usAqiTone(key: UsAqiBandKey | undefined): string {
  switch (key) {
    case "good":
      return "border-emerald-700 bg-emerald-600/20 text-emerald-300";
    case "moderate":
      return "border-lime-700 bg-lime-600/20 text-lime-300";
    case "usg":
      return "border-amber-700 bg-amber-600/20 text-amber-300";
    case "unhealthy":
      return "border-orange-700 bg-orange-600/20 text-orange-300";
    case "very-unhealthy":
      return "border-red-700 bg-red-600/20 text-red-300";
    case "hazardous":
      return "border-rose-800 bg-rose-700/30 text-rose-200";
    default:
      return "border-zinc-700 bg-zinc-800 text-zinc-400";
  }
}

function eeaTone(band: string | undefined): string {
  switch (band) {
    case "Good":
      return "border-emerald-700 bg-emerald-600/20 text-emerald-300";
    case "Fair":
      return "border-lime-700 bg-lime-600/20 text-lime-300";
    case "Moderate":
      return "border-yellow-700 bg-yellow-600/20 text-yellow-300";
    case "Poor":
      return "border-orange-700 bg-orange-600/20 text-orange-300";
    case "Very poor":
      return "border-red-700 bg-red-600/20 text-red-300";
    case "Extremely poor":
      return "border-rose-800 bg-rose-700/30 text-rose-200";
    default:
      return "border-zinc-700 bg-zinc-800 text-zinc-400";
  }
}

function wqiTone(cls: string | null): string {
  if (cls === "Excellent") return "border-emerald-700 bg-emerald-600/20 text-emerald-300";
  if (cls === "Good") return "border-lime-700 bg-lime-600/20 text-lime-300";
  if (cls === "Medium" || cls === "Fair") return "border-yellow-700 bg-yellow-600/20 text-yellow-300";
  if (cls === "Marginal" || cls === "Bad") return "border-orange-700 bg-orange-600/20 text-orange-300";
  return "border-red-700 bg-red-600/20 text-red-300";
}

function screenTone(band: string | null): string {
  if (band === "low") return "border-emerald-700 bg-emerald-600/20 text-emerald-300";
  if (band === "moderate") return "border-yellow-700 bg-yellow-600/20 text-yellow-300";
  if (band === "elevated") return "border-orange-700 bg-orange-600/20 text-orange-300";
  if (band === "high") return "border-red-700 bg-red-600/20 text-red-300";
  return "border-zinc-700 bg-zinc-800 text-zinc-400";
}

function ErrorBanner({ error, onRetry, busy }: { error: string; onRetry: () => void; busy: boolean }) {
  return (
    <div role="alert" aria-live="assertive" className="mt-3 rounded-md border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-200">
      <p className="font-medium">Failure (verbatim)</p>
      <p className="mt-1 break-words font-mono text-xs text-red-300">{error}</p>
      <Button size="sm" variant="outline" className="mt-2" onClick={onRetry} disabled={busy}>
        Retry
      </Button>
    </div>
  );
}

// Hour sparkline as SVG from the real hourly series. Null values render as
// dashed hollow cells, never as zeros.
function HourSparkline({
  rows,
  pick,
  strokeClass,
  label,
  unit,
}: {
  rows: { time: string; value: number | null }[];
  pick: (r: { time: string; value: number | null }) => number | null;
  strokeClass: string;
  label: string;
  unit: string;
}) {
  const vals = rows.map(pick);
  const finite = vals.filter((v): v is number => v !== null);
  const max = finite.length > 0 ? Math.max(...finite) : 0;
  const W = 600;
  const H = 110;
  const n = Math.max(vals.length, 1);
  const bw = W / n;
  const aria = `${label}: 48 hour series, ${finite.length} of ${vals.length} hours with values, maximum ${max > 0 ? `${fmtNumber(max, 2)} ${unit}` : "none"}`;
  return (
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-xs text-zinc-500">
        <span>{label}</span>
        <span>
          max {max > 0 ? `${fmtNumber(max, 2)} ${unit}` : "none"} over {rows.length} h
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 h-24 w-full rounded-md border border-zinc-800 bg-zinc-950/60" role="img" aria-label={aria} preserveAspectRatio="none">
        {vals.map((v, i) => {
          const h = v === null ? 4 : Math.max(4, (v / max) * (H - 8));
          const x = i * bw + bw * 0.15;
          const w = bw * 0.7;
          return v === null ? (
            <rect key={i} x={x} y={H - h} width={w} height={h} fill="none" stroke="currentColor" strokeDasharray="2 2" className="text-zinc-700" strokeWidth={1} />
          ) : (
            <rect key={i} x={x} y={H - h} width={w} height={h} className={strokeClass} rx={1} />
          );
        })}
      </svg>
      <div className="mt-0.5 flex justify-between text-[10px] text-zinc-600">
        {rows.length > 0 ? (
          <>
            <span>{rows[0].time.slice(0, 10)}</span>
            <span>{rows[Math.floor(rows.length / 2)].time.slice(0, 10)}</span>
            <span>{rows[rows.length - 1].time.slice(0, 10)}</span>
          </>
        ) : null}
      </div>
    </div>
  );
}

function AirTab() {
  const [latStr, setLatStr] = useState("24.86");
  const [lonStr, setLonStr] = useState("67.01");
  const [data, setData] = useState<AirResp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load(lat: number, lon: number) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/geoos/env", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "air", params: { lat, lon } }),
      });
      const body = await res.json();
      if (!res.ok) {
        setData(null);
        setError(typeof body?.error === "string" ? body.error : `HTTP ${res.status}`);
      } else {
        setData(body as AirResp);
        setError(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function submit() {
    const lat = Number(latStr);
    const lon = Number(lonStr);
    if (Number.isNaN(lat) || Number.isNaN(lon)) {
      setError("lat and lon must be decimal degree numbers");
      return;
    }
    void load(lat, lon);
  }

  const cur = data?.current ?? null;
  const sparkRows = (data?.hourly ?? []).map((r) => ({ time: r.time, value: r.pm25 }));

  return (
    <Panel title="Air quality (Open-Meteo Air Quality API, CAMS model, keyless)">
      <div className="flex flex-wrap items-center gap-2">
        <Input className="h-9 w-28" inputMode="decimal" aria-label="latitude" placeholder="lat" value={latStr} onChange={(e) => setLatStr(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submit(); }} />
        <Input className="h-9 w-28" inputMode="decimal" aria-label="longitude" placeholder="lon" value={lonStr} onChange={(e) => setLonStr(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submit(); }} />
        <Button size="sm" onClick={submit} disabled={busy}>{busy ? "Fetching..." : "Fetch"}</Button>
        <div className="flex flex-wrap gap-1.5">
          {AIR_SPOTS.map((s) => (
            <Button key={s.label} size="sm" variant="ghost" className="h-7 border border-zinc-800 px-2 text-xs" disabled={busy} aria-label={`load ${s.label} at ${s.lat}, ${s.lon}`} onClick={() => { setLatStr(String(s.lat)); setLonStr(String(s.lon)); void load(s.lat, s.lon); }}>
              {s.label}
            </Button>
          ))}
        </div>
      </div>

      {error ? <ErrorBanner error={error} onRetry={submit} busy={busy} /> : null}

      {!data && !error ? (
        <p className="mt-3 text-sm text-zinc-500">
          Pick a sample city or enter coordinates. Nulls mean the CAMS grid cell has no value for that variable and are shown as &quot;no value&quot;, never as zeros.
        </p>
      ) : null}

      {data && cur ? (
        <div className="mt-3 grid gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
            <span aria-label="query point">{data.lat.toFixed(4)}, {data.lon.toFixed(4)}</span>
            {data.timezone ? <span>{data.timezone} (UTC{data.utcOffsetSeconds >= 0 ? "+" : "-"}{fmtNumber(Math.abs(data.utcOffsetSeconds) / 3600, 1)})</span> : null}
            <span>current time {cur.time || "unknown"}</span>
            <span>{data.cached ? "cache hit (15 min TTL)" : "fresh fetch"}</span>
            <span>{data.source}</span>
          </div>

          <div className="flex flex-wrap gap-2">
            <span className={`rounded-md border px-2 py-1 text-xs font-medium ${usAqiTone(cur.usAqi !== null ? data.computed.usAqiBand?.key : undefined)}`} aria-label={`US AQI ${cur.usAqi ?? "no value"}: ${data.computed.usAqiBand?.label ?? "no value"}`}>
              US AQI {cur.usAqi !== null ? fmtNumber(cur.usAqi, 0) : "no value"}: {data.computed.usAqiBand?.label ?? "no value"}
            </span>
            <span className={`rounded-md border px-2 py-1 text-xs font-medium ${eeaTone(data.computed.eea?.band)}`} aria-label={`European AQI ${data.computed.eea?.index ?? "no value"}: ${data.computed.eea?.band ?? "no value"}`}>
              European AQI {data.computed.eea ? `${fmtNumber(data.computed.eea.index, 0)}: ${data.computed.eea.band}` : "no value"}
              {data.computed.eea ? ` (worst: ${data.computed.eea.worst.replace("_", ".")})` : ""}
            </span>
            {data.computed.bandAgreesWithUpstreamEaqi === false ? (
              <span className="rounded-md border border-amber-700 bg-amber-600/20 px-2 py-1 text-xs text-amber-300">
                note: computed EEA band differs from upstream european_aqi band ({data.computed.upstreamEaqiBand ?? "unknown"})
              </span>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            <Stat label="PM2.5" value={numStr(cur.pm25, 1, " ug/m³")} sub={`upstream unit ${data.currentUnits.pm2_5 ?? "?"}`} />
            <Stat label="PM10" value={numStr(cur.pm10, 1, " ug/m³")} sub={`upstream unit ${data.currentUnits.pm10 ?? "?"}`} />
            <Stat label="Ozone" value={numStr(cur.ozone, 1, " ug/m³")} sub={`upstream unit ${data.currentUnits.ozone ?? "?"}`} />
            <Stat label="NO2" value={numStr(cur.no2, 1, " ug/m³")} sub={`upstream unit ${data.currentUnits.nitrogen_dioxide ?? "?"}`} />
            <Stat label="SO2" value={numStr(cur.so2, 1, " ug/m³")} sub={`upstream unit ${data.currentUnits.sulphur_dioxide ?? "?"}`} />
            <Stat label="CO" value={numStr(cur.co, 1, " ug/m³")} sub={`upstream unit ${data.currentUnits.carbon_monoxide ?? "?"}`} />
            <Stat label="US AQI (3 day max)" value={numStr(data.summary.maxUsAqi, 0)} sub={`hourly max over ${data.summary.hourlyRows} rows`} />
            <Stat label="European AQI (3 day max)" value={numStr(data.summary.maxEaqi, 0)} sub="upstream index, hourly max" />
          </div>

          {data.computed.eea ? (
            <p className="text-xs text-zinc-400" aria-label="EEA sub-indices">
              EEA sub-indices from CAMS concentrations: {data.computed.eea.subIndices.map((s) => `${s.pollutant.replace("_", ".")} ${fmtNumber(s.index, 0)} (${s.band})`).join("; ")}
            </p>
          ) : null}

          <div className="grid gap-3 lg:grid-cols-2" aria-label="48 hour sparklines">
            <HourSparkline rows={sparkRows} pick={(r) => r.value} strokeClass="fill-sky-500/80" label="PM2.5 (ug/m³), 48 h" unit="ug/m³" />
            <HourSparkline rows={(data.hourly ?? []).map((r) => ({ time: r.time, value: r.usAqi }))} pick={(r) => r.value} strokeClass="fill-emerald-500/80" label="US AQI, 48 h" unit="AQI" />
          </div>

          <p className="text-xs text-zinc-600">
            3 day max PM2.5 {numStr(data.summary.maxPm25Ugm3, 1, " ug/m³")}{data.summary.maxPm25Time ? ` at ${data.summary.maxPm25Time}` : ""}. No-value hours: PM2.5 {data.summary.nullCounts.pm25}/{data.summary.hourlyRows}, PM10 {data.summary.nullCounts.pm10}/{data.summary.hourlyRows}, US AQI {data.summary.nullCounts.usAqi}/{data.summary.hourlyRows}.
          </p>
          <p className="text-xs text-zinc-600">
            US AQI categories per US EPA (40 CFR Part 58 Appendix G). European AQI band classification computed here from CAMS sub-indices per EEA European Air Quality Index band ranges. The computed EEA band follows the official band-top sub-index method on instantaneous concentrations; Open-Meteo&apos;s own index fields use rolling means with linear interpolation, so the two bands can legitimately differ and any disagreement is shown above.
          </p>
          <p className="text-xs text-zinc-600">{data.attribution}</p>
        </div>
      ) : null}
    </Panel>
  );
}

function PlumeTab() {
  const [q, setQ] = useState("100");
  const [stackH, setStackH] = useState("100");
  const [diam, setDiam] = useState("");
  const [exitV, setExitV] = useState("");
  const [gasT, setGasT] = useState("");
  const [ambT, setAmbT] = useState("20");
  const [wind, setWind] = useState("5");
  const [cls, setCls] = useState("D");
  const [terrain, setTerrain] = useState("rural");
  const [thresholds, setThresholds] = useState("150, 500");
  const [data, setData] = useState<PlumeResp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    setError(null);
    const parts = thresholds.split(",").map((s) => Number(s.trim())).filter((n) => Number.isFinite(n) && n > 0);
    try {
      const res = await fetch("/api/geoos/env", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "plume",
          params: {
            emissionRateGps: Number(q),
            stackHeightM: Number(stackH),
            windSpeedMps: Number(wind),
            stabilityClass: cls,
            terrain,
            stackDiameterM: diam.trim() === "" ? undefined : Number(diam),
            stackGasExitVelocityMps: exitV.trim() === "" ? undefined : Number(exitV),
            gasTempC: gasT.trim() === "" ? undefined : Number(gasT),
            ambientTempC: ambT.trim() === "" ? undefined : Number(ambT),
            thresholdsUgm3: parts.length > 0 ? parts : undefined,
          },
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setData(null);
        setError(typeof body?.error === "string" ? body.error : `HTTP ${res.status}`);
      } else {
        setData(body as PlumeResp);
        setError(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  // Top-down contour footprint: at each grid x the half width where the
  // crosswind concentration falls to the first threshold, y = sigmaY * sqrt(2
  // ln(Ccenter / threshold)) when the centreline value exceeds the threshold.
  const thr = data?.contours?.[0]?.thresholdUgm3 ?? null;
  const footprint: { x: number; halfWidth: number }[] = [];
  if (data && thr !== null) {
    for (const row of data.grid) {
      if (row.cUgm3 >= thr) {
        const hw = row.sigmaYM * Math.sqrt(2 * Math.log(row.cUgm3 / thr));
        if (Number.isFinite(hw) && hw > 0) footprint.push({ x: row.xM, halfWidth: hw });
      }
    }
  }
  const W = 620;
  const Hh = 220;
  const xMin = 50;
  const xMax = 5000;
  const xToPx = (x: number) => 30 + ((x - xMin) / (xMax - xMin)) * (W - 50);
  const maxHw = footprint.reduce((m, p) => Math.max(m, p.halfWidth), 0);
  const hwScale = maxHw > 0 ? 78 / maxHw : 1;
  const midY = Hh / 2;
  const polyPoints = footprint.length > 1
    ? [
        ...footprint.map((p) => `${xToPx(p.x).toFixed(1)},${(midY - p.halfWidth * hwScale).toFixed(1)}`),
        ...[...footprint].reverse().map((p) => `${xToPx(p.x).toFixed(1)},${(midY + p.halfWidth * hwScale).toFixed(1)}`),
      ].join(" ")
    : "";

  const tableXs = [50, 100, 200, 500, 1000, 2000, 5000];
  const tableRows = data ? tableXs.map((x) => data.grid.find((r) => r.xM === x)).filter((r): r is PlumeRow => Boolean(r)) : [];

  return (
    <Panel title="Gaussian plume dispersion (Pasquill-Gifford + Briggs, steady state)">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Emission rate Q (g/s)", value: q, set: setQ, id: "plume-q" },
          { label: "Stack height (m)", value: stackH, set: setStackH, id: "plume-h" },
          { label: "Wind speed (m/s)", value: wind, set: setWind, id: "plume-u" },
          { label: "Ambient temp (C)", value: ambT, set: setAmbT, id: "plume-amb" },
          { label: "Stack diameter (m, optional)", value: diam, set: setDiam, id: "plume-d" },
          { label: "Exit velocity (m/s, optional)", value: exitV, set: setExitV, id: "plume-v" },
          { label: "Stack gas temp (C, optional)", value: gasT, set: setGasT, id: "plume-gt" },
          { label: "Thresholds ug/m³ (comma separated)", value: thresholds, set: setThresholds, id: "plume-thr" },
        ].map((f) => (
          <label key={f.id} className="grid gap-1 text-xs text-zinc-400">
            {f.label}
            <Input id={f.id} className="h-9" inputMode="decimal" value={f.value} onChange={(e) => f.set(e.target.value)} />
          </label>
        ))}
        <label className="grid gap-1 text-xs text-zinc-400">
          Stability class (Pasquill-Gifford)
          <select className="h-9 rounded-md border border-zinc-700 bg-zinc-900 px-2 text-sm text-zinc-100" value={cls} onChange={(e) => setCls(e.target.value)} aria-label="stability class">
            {["A", "B", "C", "D", "E", "F"].map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-zinc-400">
          Terrain (Briggs sigma set)
          <select className="h-9 rounded-md border border-zinc-700 bg-zinc-900 px-2 text-sm text-zinc-100" value={terrain} onChange={(e) => setTerrain(e.target.value)} aria-label="terrain">
            <option value="rural">rural</option>
            <option value="urban">urban</option>
          </select>
        </label>
        <div className="flex items-end">
          <Button size="sm" onClick={run} disabled={busy}>{busy ? "Computing..." : "Compute"}</Button>
        </div>
      </div>

      {error ? <ErrorBanner error={error} onRetry={run} busy={busy} /> : null}

      {!data && !error ? (
        <p className="mt-3 text-sm text-zinc-500">
          Ground-level centreline C(x,0,0) = Q / (pi sigmaY sigmaZ U) exp(-H² / (2 sigmaZ²)) with Briggs 1973 sigma curves and Briggs buoyant plume rise; leave the stack gas fields empty to use the physical stack height as the effective height.
        </p>
      ) : null}

      {data ? (
        <div className="mt-3 grid gap-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            <Stat label="Peak C" value={`${fmtNumber(data.peak.cUgm3, 1)} ug/m³`} sub={`at ${fmtNumber(data.peak.xM, 0)} m downwind`} />
            <Stat label="Effective height H" value={`${fmtNumber(data.effectiveHeightM, 1)} m`} sub={`stack ${fmtNumber(Number(data.inputs.stackHeightM ?? 0), 0)} m + rise`} />
            <Stat label="Plume rise (final)" value={`${fmtNumber(data.plumeRiseFinalM, 1)} m`} sub={data.plumeRiseMode} />
            <Stat label="Buoyancy flux F" value={data.buoyancyFluxM4S3 !== null ? `${fmtNumber(data.buoyancyFluxM4S3, 3)} m⁴/s³` : "n/a"} sub="g v_s d_s² (Ts-Ta) / (4 Ts)" />
            <Stat label="Wind used" value={`${fmtNumber(data.windSpeedMpsUsed, 2)} m/s`} sub="clamped to 0.5 m/s minimum" />
          </div>

          {polyPoints ? (
            <div>
              <p className="text-xs text-zinc-500">Top-down footprint where ground-level concentration exceeds the first threshold ({fmtNumber(thr ?? 0, 0)} ug/m³); half width y(x) = sigmaY sqrt(2 ln(C(x)/threshold)).</p>
              <svg viewBox={`0 0 ${W} ${Hh}`} className="mt-1 w-full rounded-md border border-zinc-800 bg-zinc-950/60" role="img" aria-label={`plume footprint top down view, threshold ${fmtNumber(thr ?? 0, 0)} micrograms per cubic metre, maximum half width ${fmtNumber(maxHw, 0)} metres`}>
                <line x1={xToPx(50)} y1={midY} x2={xToPx(5000)} y2={midY} stroke="currentColor" className="text-zinc-600" strokeDasharray="4 3" strokeWidth={1} />
                <polygon points={polyPoints} className="fill-emerald-500/20 stroke-emerald-400" strokeWidth={1.5} />
                {[0, 1000, 2000, 3000, 4000, 5000].map((xk) => (
                  <g key={xk}>
                    <line x1={xToPx(xk)} y1={midY - 84} x2={xToPx(xk)} y2={midY + 84} stroke="currentColor" className="text-zinc-800" strokeWidth={1} />
                    <text x={xToPx(xk)} y={Hh - 4} fontSize={10} fill="currentColor" className="text-zinc-500" textAnchor="middle">{xk === 0 ? "stack" : `${xk / 1000} km`}</text>
                  </g>
                ))}
                {data.contours[0]?.contourXM !== null && data.contours[0]?.contourXM !== undefined ? (
                  <g>
                    <line x1={xToPx(data.contours[0].contourXM)} y1={12} x2={xToPx(data.contours[0].contourXM)} y2={Hh - 12} stroke="currentColor" className="text-amber-400" strokeWidth={1} />
                    <text x={xToPx(data.contours[0].contourXM)} y={10} fontSize={10} fill="currentColor" className="text-amber-300" textAnchor="middle">contour {fmtNumber(data.contours[0].contourXM, 0)} m</text>
                  </g>
                ) : null}
              </svg>
            </div>
          ) : (
            <p className="text-sm text-zinc-500">The centreline never reaches the first threshold inside 50 m..5 km; no footprint drawn.</p>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-xs" aria-label="centreline concentration table">
              <thead>
                <tr className="text-left text-zinc-500">
                  <th className="py-1 pr-3 font-medium">x (m)</th>
                  <th className="py-1 pr-3 font-medium">sigmaY (m)</th>
                  <th className="py-1 pr-3 font-medium">sigmaZ (m)</th>
                  <th className="py-1 pr-3 font-medium">C ug/m³</th>
                </tr>
              </thead>
              <tbody className="font-mono text-zinc-300">
                {tableRows.map((r) => (
                  <tr key={r.xM} className="border-t border-zinc-800/60">
                    <td className="py-1 pr-3">{fmtNumber(r.xM, 0)}</td>
                    <td className="py-1 pr-3">{fmtNumber(r.sigmaYM, 2)}</td>
                    <td className="py-1 pr-3">{fmtNumber(r.sigmaZM, 2)}</td>
                    <td className="py-1 pr-3">{fmtNumber(r.cUgm3, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.contours.length > 0 ? (
            <p className="text-xs text-zinc-400">
              Threshold contour distances: {data.contours.map((c) => `${fmtNumber(c.thresholdUgm3, 0)} ug/m³ -> ${c.contourXM !== null ? `${fmtNumber(c.contourXM, 0)} m${c.exceededThroughGridEnd ? " (grid end, still exceeded)" : ""}` : "not exceeded within 5 km"}`).join("; ")}
            </p>
          ) : null}

          <p className="text-xs text-zinc-600">Rise trajectory (Briggs): {data.riseTrajectory.map((p) => `${fmtNumber(p.xM, 0)} m: ${fmtNumber(p.riseM, 1)} m`).join("; ")}</p>
          {data.notes.map((n) => (
            <p key={n.slice(0, 24)} className="text-xs text-zinc-600">{n}</p>
          ))}
        </div>
      ) : null}
    </Panel>
  );
}

function NoiseTab() {
  const [lw500, setLw500] = useState("100");
  const [lw1000, setLw1000] = useState("98");
  const [lw2000, setLw2000] = useState("95");
  const [dist, setDist] = useState("100");
  const [tempC, setTempC] = useState("20");
  const [rh, setRh] = useState("70");
  const [barrier, setBarrier] = useState("none");
  const [data, setData] = useState<NoiseResp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/geoos/env", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "noise",
          params: { octaveLw500Db: Number(lw500), octaveLw1000Db: Number(lw1000), octaveLw2000Db: Number(lw2000), receiverDistanceM: Number(dist), tempC: Number(tempC), rhPercent: Number(rh), barrier },
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setData(null);
        setError(typeof body?.error === "string" ? body.error : `HTTP ${res.status}`);
      } else {
        setData(body as NoiseResp);
        setError(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const whoTone = (verdict: string) => (verdict === "exceeds" ? "border-red-700 bg-red-600/20 text-red-300" : "border-emerald-700 bg-emerald-600/20 text-emerald-300");

  return (
    <Panel title="Point-source noise attenuation (ISO 9613-2 simplified)">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Lw 500 Hz (dB re 1 pW)", value: lw500, set: setLw500, id: "noise-500" },
          { label: "Lw 1 kHz (dB re 1 pW)", value: lw1000, set: setLw1000, id: "noise-1k" },
          { label: "Lw 2 kHz (dB re 1 pW)", value: lw2000, set: setLw2000, id: "noise-2k" },
          { label: "Receiver distance (m)", value: dist, set: setDist, id: "noise-d" },
          { label: "Air temp (C)", value: tempC, set: setTempC, id: "noise-t" },
          { label: "Relative humidity (%)", value: rh, set: setRh, id: "noise-rh" },
        ].map((f) => (
          <label key={f.id} className="grid gap-1 text-xs text-zinc-400">
            {f.label}
            <Input id={f.id} className="h-9" inputMode="decimal" value={f.value} onChange={(e) => f.set(e.target.value)} />
          </label>
        ))}
        <label className="grid gap-1 text-xs text-zinc-400">
          Barrier (ISO 9613-2 screening)
          <select className="h-9 rounded-md border border-zinc-700 bg-zinc-900 px-2 text-sm text-zinc-100" value={barrier} onChange={(e) => setBarrier(e.target.value)} aria-label="barrier attenuation">
            <option value="none">none</option>
            <option value="marginal">marginal (5 dB)</option>
            <option value="good">good (10 dB)</option>
          </select>
        </label>
        <div className="flex items-end">
          <Button size="sm" onClick={run} disabled={busy}>{busy ? "Computing..." : "Compute"}</Button>
        </div>
      </div>

      {error ? <ErrorBanner error={error} onRetry={run} busy={busy} /> : null}

      {!data && !error ? (
        <p className="mt-3 text-sm text-zinc-500">
          Lp = Lw - Adiv - Aatm - Abar per octave band with Adiv = 20 lg(d) + 11 (ISO 9613-2 eq. 3), atmospheric absorption per ISO 9613-1 and barrier screening values of 5/10 dB.
        </p>
      ) : null}

      {data ? (
        <div className="mt-3 grid gap-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Total LpA at receiver" value={`${fmtNumber(data.totalLpADb, 1)} dB(A)`} sub={`at ${fmtNumber(Number(data.inputs.receiverDistanceM ?? 0), 0)} m`} />
            <span className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3" aria-label={`WHO daytime verdict ${data.who.dayVerdict}`}>
              <div className="text-xs uppercase tracking-wider text-zinc-500">WHO day (55 dB)</div>
              <div className="mt-1">
                <span className={`rounded-md border px-2 py-1 text-xs font-medium ${whoTone(data.who.dayVerdict)}`}>{data.who.dayVerdict}{data.who.dayVerdict === "exceeds" ? ` by ${fmtNumber(data.who.dayExceedDb, 1)} dB` : ""}</span>
              </div>
            </span>
            <span className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3" aria-label={`WHO night verdict ${data.who.nightVerdict}`}>
              <div className="text-xs uppercase tracking-wider text-zinc-500">WHO night (45 dB)</div>
              <div className="mt-1">
                <span className={`rounded-md border px-2 py-1 text-xs font-medium ${whoTone(data.who.nightVerdict)}`}>{data.who.nightVerdict}{data.who.nightVerdict === "exceeds" ? ` by ${fmtNumber(data.who.nightExceedDb, 1)} dB` : ""}</span>
              </div>
            </span>
            <Stat label="Drop per doubling" value={`${fmtNumber(data.doublingDropDb, 2)} dB`} sub={`pure geometric ${fmtNumber(data.geometricDropPerDoublingDb, 2)} dB; from ${fmtNumber(data.doubling[0]?.totalLpADb ?? 0, 1)} to ${fmtNumber(data.doubling[1]?.totalLpADb ?? 0, 1)} dB(A) at ${fmtNumber(data.doubling[1]?.distanceM ?? 0, 0)} m`} />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs" aria-label="octave band propagation table">
              <thead>
                <tr className="text-left text-zinc-500">
                  <th className="py-1 pr-3 font-medium">Octave band</th>
                  <th className="py-1 pr-3 font-medium">Lw dB</th>
                  <th className="py-1 pr-3 font-medium">Adiv dB</th>
                  <th className="py-1 pr-3 font-medium">Aatm dB</th>
                  <th className="py-1 pr-3 font-medium">Abar dB</th>
                  <th className="py-1 pr-3 font-medium">Lp dB</th>
                  <th className="py-1 pr-3 font-medium">A-wt dB</th>
                  <th className="py-1 pr-3 font-medium">LpA dB</th>
                </tr>
              </thead>
              <tbody className="font-mono text-zinc-300">
                {data.bands.map((b) => (
                  <tr key={b.hz} className="border-t border-zinc-800/60">
                    <td className="py-1 pr-3">{b.hz} Hz</td>
                    <td className="py-1 pr-3">{fmtNumber(b.lwDb, 1)}</td>
                    <td className="py-1 pr-3">{fmtNumber(b.adivDb, 2)}</td>
                    <td className="py-1 pr-3">{fmtNumber(b.aatmDb, 2)}</td>
                    <td className="py-1 pr-3">{fmtNumber(b.abarDb, 1)}</td>
                    <td className="py-1 pr-3">{fmtNumber(b.lpDb, 2)}</td>
                    <td className="py-1 pr-3">{fmtNumber(b.aWeightDb, 1)}</td>
                    <td className="py-1 pr-3">{fmtNumber(b.lpADb, 2)}</td>
                  </tr>
                ))}
                <tr className="border-t border-zinc-700 text-zinc-100">
                  <td className="py-1 pr-3">A-weighted total</td>
                  <td className="py-1 pr-3" />
                  <td className="py-1 pr-3" />
                  <td className="py-1 pr-3" />
                  <td className="py-1 pr-3" />
                  <td className="py-1 pr-3" />
                  <td className="py-1 pr-3" />
                  <td className="py-1 pr-3">{fmtNumber(data.totalLpADb, 2)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {data.notes.map((n) => (
            <p key={n.slice(0, 24)} className="text-xs text-zinc-600">{n}</p>
          ))}
        </div>
      ) : null}
    </Panel>
  );
}

function WqiTab() {
  const fields = [
    { key: "ph", label: "pH", def: "7.2" },
    { key: "doMgL", label: "Dissolved oxygen (mg/L)", def: "8.0" },
    { key: "doTempC", label: "Water temp (C)", def: "20" },
    { key: "bod", label: "BOD (mg/L)", def: "2" },
    { key: "nitrate", label: "Nitrate (mg/L N)", def: "3" },
    { key: "phosphate", label: "Phosphate (mg/L PO4)", def: "0.4" },
    { key: "turbidity", label: "Turbidity (NTU)", def: "4" },
  ] as const;
  const [vals, setVals] = useState<Record<string, string>>(Object.fromEntries(fields.map((f) => [f.key, f.def])));
  const [data, setData] = useState<WqiResp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    setError(null);
    const readings: Record<string, number> = {};
    for (const f of fields) {
      const v = vals[f.key];
      if (v !== undefined && v.trim() !== "") readings[f.key] = Number(v);
    }
    try {
      const res = await fetch("/api/geoos/env", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "wqi", params: { readings } }),
      });
      const body = await res.json();
      if (!res.ok) {
        setData(null);
        setError(typeof body?.error === "string" ? body.error : `HTTP ${res.status}`);
      } else {
        setData(body as WqiResp);
        setError(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="Water quality index (NSF style sub-indices + CCME WQI)">
      <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {fields.map((f) => (
          <label key={f.key} className="grid gap-1 text-xs text-zinc-400">
            {f.label}
            <Input className="h-9" inputMode="decimal" aria-label={f.label} value={vals[f.key] ?? ""} onChange={(e) => setVals((v) => ({ ...v, [f.key]: e.target.value }))} />
          </label>
        ))}
        <div className="flex items-end">
          <Button size="sm" onClick={run} disabled={busy}>{busy ? "Computing..." : "Compute"}</Button>
        </div>
      </div>

      {error ? <ErrorBanner error={error} onRetry={run} busy={busy} /> : null}

      {!data && !error ? (
        <p className="mt-3 text-sm text-zinc-500">
          Manual lab or field readings are scored on documented piecewise-linear rating curves (NSF WQI concept, Brown et al. 1970; McClelland 1974 weights renormalized over present parameters) and cross-checked with the CCME WQI 1.0 (CCME 2001).
        </p>
      ) : null}

      {data ? (
        <div className="mt-3 grid gap-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Weighted WQI" value={data.nsf.wqi !== null ? fmtNumber(data.nsf.wqi, 1) : "no data"} sub={`DO saturation ${data.nsf.doSaturationMgL !== null ? `${fmtNumber(data.nsf.doSaturationMgL, 2)} mg/L` : "n/a"}, DO ${data.nsf.doPercentSat !== null ? `${fmtNumber(data.nsf.doPercentSat, 1)}% sat` : "n/a"}`} />
            <span className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3" aria-label={`WQI class ${data.nsf.wqiClass ?? "none"}`}>
              <div className="text-xs uppercase tracking-wider text-zinc-500">NSF style class</div>
              <div className="mt-1">
                <span className={`rounded-md border px-2 py-1 text-xs font-medium ${wqiTone(data.nsf.wqiClass)}`}>{data.nsf.wqiClass ?? "no data"}</span>
              </div>
              {data.nsf.weightsRenormalized ? <div className="mt-0.5 text-xs text-zinc-500">weights renormalized over present params</div> : null}
            </span>
            <Stat label="CCME WQI" value={data.ccme ? fmtNumber(data.ccme.wqi, 1) : "no data"} sub={data.ccme ? `F1 ${fmtNumber(data.ccme.f1, 1)} / F2 ${fmtNumber(data.ccme.f2, 1)} / F3 ${fmtNumber(data.ccme.f3, 2)}` : ""} />
            <span className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3" aria-label={`CCME category ${data.ccme?.category ?? "none"}`}>
              <div className="text-xs uppercase tracking-wider text-zinc-500">CCME category</div>
              <div className="mt-1">
                <span className={`rounded-md border px-2 py-1 text-xs font-medium ${wqiTone(data.ccme?.category ?? null)}`}>{data.ccme?.category ?? "no data"}</span>
              </div>
              <div className="mt-0.5 text-xs text-zinc-500">harmonic variant {data.ccme ? fmtNumber(data.ccme.harmonicVariantWqi, 1) : "n/a"}</div>
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs" aria-label="water quality sub-index table">
              <thead>
                <tr className="text-left text-zinc-500">
                  <th className="py-1 pr-3 font-medium">Parameter</th>
                  <th className="py-1 pr-3 font-medium">Reading</th>
                  <th className="py-1 pr-3 font-medium">q sub-index (0-100)</th>
                  <th className="py-1 pr-3 font-medium">Weight</th>
                </tr>
              </thead>
              <tbody className="font-mono text-zinc-300">
                {data.nsf.subIndices.map((s) => (
                  <tr key={s.param} className="border-t border-zinc-800/60">
                    <td className="py-1 pr-3 font-sans">{s.label}</td>
                    <td className="py-1 pr-3">{s.value !== null ? `${fmtNumber(s.value, 2)} ${s.unit}` : "not provided"}</td>
                    <td className="py-1 pr-3">{s.q !== null ? fmtNumber(s.q, 1) : "not provided"}</td>
                    <td className="py-1 pr-3">{fmtNumber(s.weightNorm, 3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.ccme && data.ccme.nse.length > 0 ? (
            <p className="text-xs text-zinc-400">
              CCME excursions (normalized so the scale is the same whatever the guideline units): {data.ccme.nse.map((n) => `${n.param}: ${fmtNumber(n.nse, 3)}`).join("; ")}
            </p>
          ) : null}

          {data.nsf.notes.map((n) => (
            <p key={n.slice(0, 24)} className="text-xs text-zinc-600">{n}</p>
          ))}
          {data.ccme?.notes.map((n) => (
            <p key={n.slice(0, 24)} className="text-xs text-zinc-600">{n}</p>
          ))}
        </div>
      ) : null}
    </Panel>
  );
}

function ScreenTab() {
  const [latStr, setLatStr] = useState("24.86");
  const [lonStr, setLonStr] = useState("67.01");
  const [jsonStr, setJsonStr] = useState(SAMPLE_SCREEN_JSON);
  const [data, setData] = useState<ScreenResp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const activities = JSON.parse(jsonStr) as unknown;
      const res = await fetch("/api/geoos/env", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "screen", params: { lat: Number(latStr), lon: Number(lonStr), activities } }),
      });
      const body = await res.json();
      if (!res.ok) {
        setData(null);
        setError(typeof body?.error === "string" ? body.error : `HTTP ${res.status}`);
      } else {
        setData(body as ScreenResp);
        setError(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="Environmental site screening (distance decay + Open-Meteo wind rose)">
      <div className="flex flex-wrap items-center gap-2">
        <Input className="h-9 w-28" inputMode="decimal" aria-label="site latitude" placeholder="site lat" value={latStr} onChange={(e) => setLatStr(e.target.value)} />
        <Input className="h-9 w-28" inputMode="decimal" aria-label="site longitude" placeholder="site lon" value={lonStr} onChange={(e) => setLonStr(e.target.value)} />
        <Button size="sm" onClick={run} disabled={busy}>{busy ? "Screening..." : "Screen"}</Button>
      </div>
      <label className="mt-2 grid gap-1 text-xs text-zinc-400">
        Activities JSON (array of {`{ lat, lon, kind?, id?, severity 0..10, bufferKm }`})
        <textarea
          className="h-40 w-full rounded-md border border-zinc-800 bg-zinc-950/60 p-2 font-mono text-xs text-zinc-200"
          value={jsonStr}
          onChange={(e) => setJsonStr(e.target.value)}
          aria-label="activities JSON"
          spellCheck={false}
        />
      </label>

      {error ? <ErrorBanner error={error} onRetry={run} busy={busy} /> : null}

      {!data && !error ? (
        <p className="mt-3 text-sm text-zinc-500">
          Prototype proximity screening: linear distance decay inside each activity buffer, downwind fraction from 48 h of Open-Meteo forecast wind (weighted by speed within a 45 degree cone), composite score formula disclosed in the result.
        </p>
      ) : null}

      {data ? (
        <div className="mt-3 grid gap-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Composite score" value={data.compositeScore !== null ? fmtNumber(data.compositeScore, 1) : "no data"} sub={`${data.activities.length} activities`} />
            <span className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3" aria-label={`screening band ${data.band ?? "none"}`}>
              <div className="text-xs uppercase tracking-wider text-zinc-500">Band</div>
              <div className="mt-1">
                <span className={`rounded-md border px-2 py-1 text-xs font-medium ${screenTone(data.band)}`}>{data.band ?? "no data"}</span>
              </div>
            </span>
            <Stat label="Wind data" value={data.windDataAvailable ? `${data.windHours} h` : "unavailable"} sub={data.meanWindSpeedMs !== null ? `mean ${fmtNumber(data.meanWindSpeedMs, 2)} m/s` : "no wind rows"} />
            <Stat label="Cache" value={data.cached ? "hit" : "fresh"} sub={data.wind.attribution} />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs" aria-label="activity contribution table">
              <thead>
                <tr className="text-left text-zinc-500">
                  <th className="py-1 pr-3 font-medium">Activity</th>
                  <th className="py-1 pr-3 font-medium">Distance</th>
                  <th className="py-1 pr-3 font-medium">Bearing to site</th>
                  <th className="py-1 pr-3 font-medium">Downwind fraction</th>
                  <th className="py-1 pr-3 font-medium">Decay</th>
                  <th className="py-1 pr-3 font-medium">Wind mix</th>
                  <th className="py-1 pr-3 font-medium">Contribution</th>
                </tr>
              </thead>
              <tbody className="font-mono text-zinc-300">
                {data.activities.map((a) => (
                  <tr key={a.id} className="border-t border-zinc-800/60">
                    <td className="py-1 pr-3 font-sans">{a.id} ({a.kind})</td>
                    <td className="py-1 pr-3">{fmtNumber(a.distanceM / 1000, 2)} km</td>
                    <td className="py-1 pr-3">{fmtNumber(a.bearingDeg, 1)}°</td>
                    <td className="py-1 pr-3">{a.downwindFraction !== null ? fmtNumber(a.downwindFraction * 100, 0) : "n/a"}</td>
                    <td className="py-1 pr-3">{fmtNumber(a.decayWeight, 3)}</td>
                    <td className="py-1 pr-3">{fmtNumber(a.windMixFactor, 2)}</td>
                    <td className="py-1 pr-3">{fmtNumber(a.contribution, 3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="text-xs text-zinc-400">Formula: {data.formula}</p>
          {data.notes.map((n) => (
            <p key={n.slice(0, 24)} className="text-xs text-zinc-600">{n}</p>
          ))}
        </div>
      ) : null}
    </Panel>
  );
}

export function EnvApp() {
  const [tab, setTab] = useState<TabId>("air");
  const mapView = useGeoOs((s) => s.mapView);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="environmental intelligence sections">
        {TABS.map((t) => (
          <Button
            key={t.id}
            size="sm"
            variant={tab === t.id ? "default" : "ghost"}
            className={tab === t.id ? "h-8 px-3" : "h-8 border border-zinc-800 px-3"}
            role="tab"
            aria-selected={tab === t.id}
            aria-label={`show ${t.label}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </Button>
        ))}
        <span className="ml-auto text-xs text-zinc-600">
          map view {mapView ? `(${mapView.lat.toFixed(3)}, ${mapView.lon.toFixed(3)})` : "not moved yet"}
        </span>
      </div>
      {tab === "air" ? <AirTab /> : null}
      {tab === "plume" ? <PlumeTab /> : null}
      {tab === "noise" ? <NoiseTab /> : null}
      {tab === "wqi" ? <WqiTab /> : null}
      {tab === "screen" ? <ScreenTab /> : null}
    </div>
  );
}
