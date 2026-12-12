"use client";

// GEO OS Coastal app: Oceanography and Coastal Geography brief for any coastal
// coordinate. One orchestrated request to /api/geoos/coastal (tool=brief)
// returns real wave climate (Open-Meteo Marine), real NOAA CO-OPS tide
// predictions when the point is inside US coverage, a real DEM beach transect
// slope, a labelled prototype coastal vulnerability index, Natural Earth
// distance-to-coast and shoreline sinuosity. Section failures carry their
// verbatim upstream errors; nothing is ever synthesized. Self-contained: it
// owns its local state and does not depend on the desktop store.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// ---- local formatting helpers ------------------------------------------------

function fmt(v: number, digits = 2): string {
  return v.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: v === 0 ? 0 : digits });
}

function val(v: number | null, digits: number, unit: string, nullLabel = "no value"): string {
  if (v === null || !Number.isFinite(v)) return nullLabel;
  return `${fmt(v, digits)}${unit ? ` ${unit}` : ""}`;
}

const COMPASS16 = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];

function compassLabel(deg: number | null, nullLabel = "no value"): string {
  if (deg === null || !Number.isFinite(deg)) return nullLabel;
  const norm = ((deg % 360) + 360) % 360;
  return `${fmt(norm, 1)} ${COMPASS16[Math.round(norm / 22.5) % 16]}`;
}

function Panel({ title, children, actions, className }: { title: string; children: React.ReactNode; actions?: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border border-zinc-800 bg-zinc-900/60 ${className ?? ""}`} aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b border-zinc-800 px-3 py-2.5 sm:px-4">
        <h2 className="text-sm font-semibold tracking-wide text-zinc-200">{title}</h2>
        {actions ? <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      <div className="p-3 sm:p-4">{children}</div>
    </section>
  );
}

function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3" aria-label={`${label}: ${String(value)}`}>
      <div className="text-xs uppercase tracking-wider text-zinc-500">{label}</div>
      <div className="mt-1 text-lg font-semibold text-zinc-100">{value}</div>
      {sub ? <div className="mt-0.5 text-xs text-zinc-500">{sub}</div> : null}
    </div>
  );
}

function ErrorBox({ title, message, onRetry, busy }: { title: string; message: string; onRetry?: () => void; busy?: boolean }) {
  return (
    <div role="alert" aria-live="assertive" className="rounded-md border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-200">
      <p className="font-medium">{title}</p>
      <p className="mt-1 break-words font-mono text-xs text-red-300">{message}</p>
      {onRetry ? (
        <Button size="sm" variant="outline" className="mt-2" onClick={onRetry} disabled={busy} aria-label="retry request">
          Retry
        </Button>
      ) : null}
    </div>
  );
}

function Sparkline({
  values,
  unit,
  barClass,
  label,
  nullLabel = "no value",
}: {
  values: (number | null)[];
  unit: string;
  barClass: string;
  label: string;
  nullLabel?: string;
}) {
  const finite = values.filter((v): v is number => v !== null && Number.isFinite(v));
  const max = finite.length > 0 ? Math.max(...finite) : 0;
  const min = finite.length > 0 ? Math.min(...finite) : 0;
  const span = Math.max(max - min, 1e-9);
  const aria = `${label}: ${finite.length} of ${values.length} samples with values, range ${min} to ${max} ${unit}`;
  return (
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-xs text-zinc-500">
        <span>{label}</span>
        <span>
          min {fmt(min, 2)} / max {fmt(max, 2)} {unit} over {values.length} samples
        </span>
      </div>
      <div
        role="img"
        aria-label={aria}
        className="mt-1 flex h-14 items-end gap-px rounded-md border border-zinc-800 bg-zinc-950/60 p-1"
      >
        {values.map((v, i) => (
          <div
            key={i}
            title={`${v === null ? nullLabel : `${fmt(v, 2)} ${unit}`}`}
            className={
              v === null || !Number.isFinite(v)
                ? "min-w-[2px] flex-1 rounded-[1px] border border-dashed border-zinc-700 bg-zinc-900"
                : `min-w-[2px] flex-1 rounded-t-[1px] ${barClass}`
            }
            style={{ height: v === null || !Number.isFinite(v) ? "6px" : `${Math.max(6, Math.round(((v - min) / span) * 100))}%` }}
          />
        ))}
      </div>
    </div>
  );
}

// ---- response types (mirror /api/geoos/coastal) ------------------------------

type Err = { error: string };

type WaveHourRow = { time: string; hsM: number | null; periodS: number | null; directionDeg: number | null; sstC: number | null };

type WaveStats = {
  rowCount: number;
  meanHsM: number | null;
  maxHsM: number | null;
  maxHsTime: string | null;
  meanPeriodS: number | null;
  dominantDirectionDeg: number | null;
  dominantSectorLabel: string | null;
  meanPowerKwPerM: number | null;
  maxPowerKwPerM: number | null;
  meanSstC: number | null;
  sstSamples: number;
  nullCounts: { hs: number; period: number; direction: number; sst: number };
};

type WaveClimate = {
  lat: number;
  lon: number;
  rows: WaveHourRow[];
  stats: WaveStats;
  source: string;
  attribution: string;
  notes: string[];
};

type TideStation = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  state: string | null;
  distanceM: number;
  bearingDeg: number;
  tidal: boolean | null;
  greatLakes: boolean | null;
};

type TideStations = {
  queryLat: number;
  queryLon: number;
  stationsScanned: number;
  stations: TideStation[];
  nearest: TideStation | null;
  coverage: boolean;
  nonTidal: boolean;
  coverageNote: string;
  scopeNote: string;
};

type TideEvent = { t: string; v: number; type: "H" | "L" };

type TideStats = {
  usableEvents: number;
  skippedEvents: number;
  highs: number;
  lows: number;
  meanHighM: number | null;
  meanLowM: number | null;
  rangeM: number | null;
  maxEventM: number | null;
  minEventM: number | null;
};

type TidePredictions = {
  stationId: string;
  beginDate: string;
  endDate: string;
  datum: string;
  unit: string;
  timezone: string;
  events: TideEvent[];
  stats: TideStats;
  attribution: string;
  notes: string[];
};

type TransectSample = { lat: number; lon: number; distM: number; elevationM: number | null };

type TransectMetrics = {
  sampleCount: number;
  usedCount: number;
  lengthM: number;
  slopeMPerM: number | null;
  slopeDeg: number | null;
  r2: number | null;
  meanElevationM: number | null;
  minElevationM: number | null;
  maxElevationM: number | null;
  reliefM: number | null;
  netChangeM: number | null;
};

type BeachTransect = {
  startLat: number;
  startLon: number;
  endLat: number;
  endLon: number;
  sampleCount: number;
  provider: string;
  dataset: string;
  attribution: string;
  samples: TransectSample[];
  metrics: TransectMetrics;
  note: string;
  seawardBearing: number;
  bearingSource: string;
};

type BeachTransectErr = Err & { seawardBearing?: number; bearingSource?: string };

type CviVariable = { name: string; value: number | null; rank: number | null; rankSource: string };

type Cvi = {
  cvi: number | null;
  classLabel: string | null;
  variables: CviVariable[];
  usedCount: number;
  omittedCount: number;
  note: string;
  classNote: string;
};

type CoastDistance = {
  distanceM: number;
  vertexLat: number;
  vertexLon: number;
  bearingFromPointDeg: number;
  vertexCount: number;
  lineCount: number;
  source: string;
  attribution: string;
  scaleNote: string;
};

type SinuositySegmentMeta = {
  lineIndex: number;
  sinuosity: number;
  label: string;
  vertices: number;
  pathLenM: number;
  chordLenM: number;
};

type ShorelineSinuosity = {
  queryLat: number;
  queryLon: number;
  radiusDeg: number;
  source: string;
  attribution: string;
  report: {
    segmentCount: number;
    verticesScanned: number;
    totalPathLenM: number;
    aggregatedSinuosity: number | null;
    meanSinuosity: number | null;
    segments: SinuositySegmentMeta[];
  };
  note: string;
};

type Brief = {
  lat: number;
  lon: number;
  samples: number;
  days: number;
  sections: {
    waveClimate: WaveClimate | Err;
    coastDistance: CoastDistance | Err;
    beachTransect: BeachTransect | BeachTransectErr;
    tides: { stations: TideStations | Err; predictions: TidePredictions | (Err & { stationId?: string }) | null };
    shorelineSinuosity: ShorelineSinuosity | Err;
    cvi: (Cvi & { lat?: number; lon?: number }) | (Err & { variables?: CviVariable[] });
  };
  notes: string[];
  attributions: string[];
  generatedAt: string;
  cached?: boolean;
};

const PRESETS: { label: string; lat: number; lon: number }[] = [
  { label: "Miami Beach (US)", lat: 25.791, lon: -80.134 },
  { label: "Galveston (US)", lat: 29.284, lon: -94.792 },
  { label: "Clifton, Karachi", lat: 24.789, lon: 67.016 },
  { label: "Gwadar West Bay", lat: 25.118, lon: 62.318 },
];

function cviTone(cls: string | null): string {
  if (cls === "very low" || cls === "low") return "border-emerald-700 bg-emerald-600/20 text-emerald-300";
  if (cls === "moderate") return "border-amber-700 bg-amber-600/20 text-amber-300";
  if (cls === "high") return "border-orange-700 bg-orange-600/20 text-orange-300";
  return "border-red-700 bg-red-600/20 text-red-300";
}

export function CoastalApp() {
  const [latStr, setLatStr] = useState("25.791");
  const [lonStr, setLonStr] = useState("-80.134");
  const [brief, setBrief] = useState<Brief | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load(lat: number, lon: number) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/geoos/coastal?tool=brief&lat=${lat}&lon=${lon}&samples=12&days=3`);
      const body = await res.json();
      if (!res.ok) {
        setBrief(null);
        setError(typeof body?.error === "string" ? body.error : `HTTP ${res.status}`);
      } else {
        setBrief(body as Brief);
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
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      setError("lat and lon must be decimal degrees: lat in -90..90, lon in -180..180");
      return;
    }
    void load(lat, lon);
  }

  const sec = brief?.sections ?? null;
  const wave = sec?.waveClimate && !("error" in sec.waveClimate) ? sec.waveClimate : null;
  const coast = sec?.coastDistance && !("error" in sec.coastDistance) ? sec.coastDistance : null;
  const transect = sec?.beachTransect && !("error" in sec.beachTransect) ? sec.beachTransect : null;
  const sinu = sec?.shorelineSinuosity && !("error" in sec.shorelineSinuosity) ? sec.shorelineSinuosity : null;
  const cvi = sec?.cvi && !("error" in sec.cvi) ? sec.cvi : null;
  const stations = sec?.tides?.stations && !("error" in sec.tides.stations) ? sec.tides.stations : null;
  const preds = sec?.tides?.predictions && !("error" in sec.tides.predictions) ? sec.tides.predictions : null;

  return (
    <div className="grid gap-4">
      <Panel
        title="Coastal brief (Open-Meteo Marine, NOAA CO-OPS, Natural Earth, keyless)"
        actions={
          coast ? (
            <span
              className="rounded-md border border-sky-700 bg-sky-600/20 px-2 py-1 text-xs font-medium text-sky-300"
              aria-label="distance to coast"
            >
              Coast {fmt(coast.distanceM / 1000, 1)} km {compassLabel(coast.bearingFromPointDeg)}
            </span>
          ) : null
        }
      >
        <div className="flex flex-wrap items-center gap-2">
          <Input
            className="h-9 w-28"
            inputMode="decimal"
            aria-label="latitude, decimal degrees between -90 and 90"
            placeholder="lat"
            value={latStr}
            onChange={(e) => setLatStr(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") submit(); }}
          />
          <Input
            className="h-9 w-28"
            inputMode="decimal"
            aria-label="longitude, decimal degrees between -180 and 180"
            placeholder="lon"
            value={lonStr}
            onChange={(e) => setLonStr(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") submit(); }}
          />
          <Button size="sm" onClick={submit} disabled={busy} aria-label="run the coastal brief for entered coordinates">
            {busy ? "Running..." : "Run coastal brief"}
          </Button>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5" aria-label="coastal preset chips">
          {PRESETS.map((s) => (
            <Button
              key={s.label}
              size="sm"
              variant="ghost"
              className="h-7 border border-zinc-800 px-2 text-xs"
              disabled={busy}
              aria-label={`load preset ${s.label} at ${s.lat}, ${s.lon}`}
              onClick={() => { setLatStr(String(s.lat)); setLonStr(String(s.lon)); void load(s.lat, s.lon); }}
            >
              {s.label}
            </Button>
          ))}
        </div>

        {error ? (
          <div className="mt-3">
            <ErrorBox title="Request failure (verbatim)" message={error} onRetry={submit} busy={busy} />
          </div>
        ) : null}

        {!brief && !error ? (
          <p className="mt-3 text-sm text-zinc-500">
            Enter coastal coordinates or pick a preset. Tide predictions come from NOAA CO-OPS and exist for US and
            territory stations only; for other coasts the app says so instead of inventing tide values. All failures are
            shown verbatim per section.
          </p>
        ) : null}

        {brief ? (
          <div className="mt-3 grid gap-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500" aria-label="brief metadata">
              <span aria-label="query point">{brief.lat.toFixed(4)}, {brief.lon.toFixed(4)}</span>
              <span>generated {brief.generatedAt}</span>
              <span>{brief.cached ? "cache hit (15 min TTL)" : "fresh fetch"}</span>
              <span>{brief.samples} transect samples, {brief.days} day tide window</span>
            </div>

            {sec?.waveClimate && "error" in sec.waveClimate ? (
              <ErrorBox title="Wave climate failed (verbatim)" message={sec.waveClimate.error} />
            ) : null}

            {wave ? (
              <Panel title="Wave climate: 7 day hourly marine grid">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                  <Stat label="Mean wave height" value={val(wave.stats.meanHsM, 2, "m")} sub={`${wave.stats.rowCount} hourly grid rows`} />
                  <Stat label="Max wave height" value={val(wave.stats.maxHsM, 2, "m")} sub={wave.stats.maxHsTime ?? "no values"} />
                  <Stat label="Mean period" value={val(wave.stats.meanPeriodS, 2, "s")} sub="peak period, grid mean" />
                  <Stat
                    label="Dominant direction"
                    value={compassLabel(wave.stats.dominantDirectionDeg, "no direction values")}
                    sub={wave.stats.dominantSectorLabel ? `sector ${wave.stats.dominantSectorLabel}` : "no direction values"}
                  />
                  <Stat label="Mean wave power" value={val(wave.stats.meanPowerKwPerM, 2, "kW/m")} sub="deep water, Te = 0.9 Tp" />
                  <Stat label="Max wave power" value={val(wave.stats.maxPowerKwPerM, 2, "kW/m")} sub="deep water flux" />
                  <Stat label="Mean SST" value={val(wave.stats.meanSstC, 2, "C")} sub={`${wave.stats.sstSamples} non-null cells`} />
                  <Stat
                    label="No-value cells"
                    value={`${wave.stats.nullCounts.hs}/${wave.stats.rowCount}`}
                    sub={`period ${wave.stats.nullCounts.period}, dir ${wave.stats.nullCounts.direction}, SST ${wave.stats.nullCounts.sst}`}
                  />
                </div>
                <div className="mt-3">
                  <Sparkline
                    values={wave.rows.map((r) => r.hsM)}
                    unit="m"
                    barClass="bg-emerald-500/80"
                    label="Wave height, hourly (m)"
                  />
                </div>
                <p className="mt-2 text-xs text-zinc-600">{wave.notes.join(" ")} {wave.attribution}</p>
              </Panel>
            ) : null}

            {sec?.tides ? (
              <Panel
                title="Tides (NOAA CO-OPS predictions, US and territory stations)"
                actions={
                  stations ? (
                    <span
                      className={`rounded-md border px-2 py-1 text-xs font-medium ${stations.coverage ? "border-emerald-700 bg-emerald-600/20 text-emerald-300" : "border-amber-700 bg-amber-600/20 text-amber-300"}`}
                      aria-label="NOAA coverage verdict"
                    >
                      {stations.coverage ? "NOAA tide coverage" : "Outside NOAA tide coverage"}
                    </span>
                  ) : null
                }
              >
                {sec.tides.stations && "error" in sec.tides.stations ? (
                  <ErrorBox title="NOAA station search failed (verbatim)" message={sec.tides.stations.error} />
                ) : null}
                {stations ? (
                  <div className="grid gap-2">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <Stat
                        label="Nearest station"
                        value={stations.nearest ? stations.nearest.name : "none"}
                        sub={stations.nearest ? `id ${stations.nearest.id}${stations.nearest.state ? `, ${stations.nearest.state}` : ""}` : "no stations returned"}
                      />
                      <Stat
                        label="Station distance"
                        value={stations.nearest ? `${fmt(stations.nearest.distanceM / 1000, 1)} km` : "no value"}
                        sub={stations.nearest ? `bearing ${compassLabel(stations.nearest.bearingDeg)}` : ""}
                      />
                      <Stat label="Stations scanned" value={String(stations.stationsScanned)} sub="NOAA water level network" />
                      <Stat
                        label="Predicted range"
                        value={preds ? val(preds.stats.rangeM, 2, "m") : "not available"}
                        sub={preds ? "mean high minus mean low" : stations.coverageNote}
                      />
                    </div>
                    <p className="text-xs text-zinc-400">{stations.coverageNote}</p>
                    <p className="text-xs text-zinc-600">{stations.scopeNote}</p>
                    {sec.tides.predictions && "error" in sec.tides.predictions ? (
                      <ErrorBox title={`NOAA predictions failed for station ${sec.tides.predictions.stationId ?? ""} (verbatim)`} message={sec.tides.predictions.error} />
                    ) : null}
                    {preds ? (
                      <div className="grid gap-2">
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                          <Stat label="Mean predicted high" value={val(preds.stats.meanHighM, 3, "m")} sub={`${preds.stats.highs} highs, ${preds.datum} datum`} />
                          <Stat label="Mean predicted low" value={val(preds.stats.meanLowM, 3, "m")} sub={`${preds.stats.lows} lows`} />
                          <Stat label="Highest event" value={val(preds.stats.maxEventM, 3, "m")} sub={preds.beginDate ? `window ${preds.beginDate} to ${preds.endDate} ${preds.timezone}` : ""} />
                          <Stat label="Lowest event" value={val(preds.stats.minEventM, 3, "m")} sub={`${preds.stats.usableEvents} usable events`} />
                        </div>
                        <div className="max-h-44 overflow-y-auto rounded-md border border-zinc-800">
                          <table className="w-full text-left text-xs">
                            <thead className="sticky top-0 bg-zinc-900 text-zinc-500">
                              <tr>
                                <th className="px-2 py-1.5 font-medium">Time ({preds.timezone})</th>
                                <th className="px-2 py-1.5 font-medium">Type</th>
                                <th className="px-2 py-1.5 font-medium">Height ({preds.unit}, {preds.datum})</th>
                              </tr>
                            </thead>
                            <tbody className="text-zinc-300">
                              {preds.events.map((e, i) => (
                                <tr key={i} className="border-t border-zinc-800/70">
                                  <td className="px-2 py-1.5 font-mono">{e.t}</td>
                                  <td className="px-2 py-1.5">{e.type === "H" ? "High" : "Low"}</td>
                                  <td className="px-2 py-1.5 font-mono">{fmt(e.v, 3)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        <p className="text-xs text-zinc-600">{preds.notes.join(" ")} {preds.attribution}</p>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </Panel>
            ) : null}

            {sec?.beachTransect && "error" in sec.beachTransect ? (
              <Panel title="Beach transect slope">
                <ErrorBox title="Transect failed (verbatim)" message={sec.beachTransect.error} />
                <p className="mt-2 text-xs text-zinc-500">
                  Seaward bearing attempted: {compassLabel(sec.beachTransect.seawardBearing ?? null)} ({sec.beachTransect.bearingSource ?? "not reported"}).
                </p>
              </Panel>
            ) : null}

            {transect ? (
              <Panel title="Beach transect slope (real DEM samples, seaward to landward)">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                  <Stat label="Beach slope" value={val(transect.metrics.slopeDeg, 2, "deg")} sub={`gradient ${val(transect.metrics.slopeMPerM, 4, "m/m")}`} />
                  <Stat label="Fit (r squared)" value={val(transect.metrics.r2, 3, "")} sub={`${transect.metrics.usedCount} of ${transect.metrics.sampleCount} samples used`} />
                  <Stat label="Profile length" value={val(transect.metrics.lengthM, 0, "m")} sub={`seaward bearing ${compassLabel(transect.seawardBearing)}`} />
                  <Stat label="Mean elevation" value={val(transect.metrics.meanElevationM, 2, "m")} sub={`DEM ${transect.dataset}`} />
                  <Stat label="Max elevation" value={val(transect.metrics.maxElevationM, 2, "m")} sub={`min ${val(transect.metrics.minElevationM, 2, "m")}`} />
                  <Stat label="Relief" value={val(transect.metrics.reliefM, 2, "m")} sub={`net change ${val(transect.metrics.netChangeM, 2, "m")}`} />
                </div>
                <div className="mt-3">
                  <Sparkline
                    values={transect.samples.map((s) => s.elevationM)}
                    unit="m"
                    barClass="bg-sky-500/80"
                    label="Transect elevation profile (m), seaward start to landward end"
                    nullLabel="water or no DEM value"
                  />
                </div>
                <p className="mt-2 text-xs text-zinc-500">{transect.bearingSource}</p>
                <p className="mt-1 text-xs text-zinc-600">{transect.note} {transect.attribution}</p>
              </Panel>
            ) : null}

            {sec?.cvi && "error" in sec.cvi ? (
              <Panel title="Coastal vulnerability (prototype)">
                <ErrorBox title="CVI failed (verbatim)" message={sec.cvi.error} />
                <ul className="mt-2 text-xs text-zinc-400">
                  {(sec.cvi.variables ?? []).map((v, i) => (
                    <li key={i}>
                      {v.name}: value {val(v.value, 2, v.name === "elevation" ? "m" : v.name === "wave exposure" ? "m" : "m")}, rank {v.rank ?? "not rankable"} ({v.rankSource})
                    </li>
                  ))}
                </ul>
              </Panel>
            ) : null}

            {cvi ? (
              <Panel
                title="Coastal vulnerability (prototype index, subset of USGS CVI variables)"
                actions={
                  <span
                    className={`rounded-md border px-2 py-1 text-xs font-medium ${cviTone(cvi.classLabel)}`}
                    aria-label={`CVI class ${cvi.classLabel}`}
                  >
                    {cvi.classLabel} ({val(cvi.cvi, 2, "")})
                  </span>
                }
              >
                <div className="overflow-x-auto rounded-md border border-zinc-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-zinc-900 text-zinc-500">
                      <tr>
                        <th className="px-2 py-1.5 font-medium">Variable</th>
                        <th className="px-2 py-1.5 font-medium">Value</th>
                        <th className="px-2 py-1.5 font-medium">Rank (1-5)</th>
                        <th className="px-2 py-1.5 font-medium">Rank source</th>
                      </tr>
                    </thead>
                    <tbody className="text-zinc-300">
                      {cvi.variables.map((v, i) => (
                        <tr key={i} className="border-t border-zinc-800/70">
                          <td className="px-2 py-1.5">{v.name}</td>
                          <td className="px-2 py-1.5 font-mono">{val(v.value, 2, "m")}</td>
                          <td className="px-2 py-1.5 font-mono">{v.rank ?? "not rankable"}</td>
                          <td className="px-2 py-1.5 text-zinc-500">{v.rankSource}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-xs text-zinc-400">
                  Geometric mean of {cvi.usedCount} ranked variable(s), {cvi.omittedCount} omitted. {cvi.classNote}
                </p>
                <p className="mt-1 text-xs text-zinc-600">{cvi.note}</p>
              </Panel>
            ) : null}

            {sec?.coastDistance && "error" in sec.coastDistance ? (
              <Panel title="Distance to coast">
                <ErrorBox title="Distance to coast failed (verbatim)" message={sec.coastDistance.error} />
              </Panel>
            ) : null}

            {coast ? (
              <Panel title="Distance to coast (Natural Earth 1:50m vertices)">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <Stat label="Distance" value={`${fmt(coast.distanceM / 1000, 2)} km`} sub="haversine to nearest vertex" />
                  <Stat label="Bearing to vertex" value={compassLabel(coast.bearingFromPointDeg)} sub="from query point" />
                  <Stat
                    label="Nearest vertex"
                    value={`${coast.vertexLat.toFixed(3)}, ${coast.vertexLon.toFixed(3)}`}
                    sub="coordinates returned for recomputation"
                  />
                  <Stat label="Coastline scan" value={`${coast.vertexCount.toLocaleString("en-US")} vertices`} sub={`${coast.lineCount} source lines`} />
                </div>
                <p className="mt-2 text-xs text-zinc-600">{coast.scaleNote} {coast.attribution}</p>
              </Panel>
            ) : null}

            {sec?.shorelineSinuosity && "error" in sec.shorelineSinuosity ? (
              <Panel title="Shoreline sinuosity">
                <ErrorBox title="Shoreline sinuosity failed (verbatim)" message={sec.shorelineSinuosity.error} />
              </Panel>
            ) : null}

            {sinu ? (
              <Panel title={`Shoreline sinuosity near the point (${sinu.radiusDeg} deg radius, Natural Earth 1:50m)`}>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <Stat label="Segments found" value={String(sinu.report.segmentCount)} sub={`${sinu.report.verticesScanned.toLocaleString("en-US")} vertices scanned`} />
                  <Stat label="Aggregated sinuosity" value={val(sinu.report.aggregatedSinuosity, 3, "")} sub="total path over total chord" />
                  <Stat label="Mean segment sinuosity" value={val(sinu.report.meanSinuosity, 3, "")} sub="unweighted mean" />
                  <Stat label="Total shoreline path" value={`${fmt(sinu.report.totalPathLenM / 1000, 1)} km`} sub="within radius" />
                </div>
                <div className="mt-3 overflow-x-auto rounded-md border border-zinc-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-zinc-900 text-zinc-500">
                      <tr>
                        <th className="px-2 py-1.5 font-medium">Line</th>
                        <th className="px-2 py-1.5 font-medium">Sinuosity</th>
                        <th className="px-2 py-1.5 font-medium">Character</th>
                        <th className="px-2 py-1.5 font-medium">Path (km)</th>
                        <th className="px-2 py-1.5 font-medium">Vertices</th>
                      </tr>
                    </thead>
                    <tbody className="text-zinc-300">
                      {sinu.report.segments.slice(0, 8).map((s) => (
                        <tr key={s.lineIndex} className="border-t border-zinc-800/70">
                          <td className="px-2 py-1.5 font-mono">#{s.lineIndex}</td>
                          <td className="px-2 py-1.5 font-mono">{fmt(s.sinuosity, 3)}</td>
                          <td className="px-2 py-1.5">{s.label}</td>
                          <td className="px-2 py-1.5 font-mono">{fmt(s.pathLenM / 1000, 2)}</td>
                          <td className="px-2 py-1.5 font-mono">{s.vertices}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-xs text-zinc-600">{sinu.note} {sinu.attribution}</p>
              </Panel>
            ) : null}

            <p className="text-xs text-zinc-600">{brief.notes.join(" ")}</p>
            <p className="text-xs text-zinc-600">{brief.attributions.join("; ")}</p>
          </div>
        ) : null}
      </Panel>
    </div>
  );
}
