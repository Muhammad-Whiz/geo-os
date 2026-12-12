"use client";

// GEO OS Marine app: real sea conditions at any coordinate from the Open-Meteo
// Marine API (keyless). Nulls mean the marine grid cell has no value for that
// variable (open ocean vs coastal cells differ) and are shown honestly as
// "no grid value", never as zeros.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { useGeoOs } from "./store";
import { bearingLabel, fmtNumber, Panel, Stat } from "./shared-ui";

type MarineBeaufort = { scale: number; name: string };

type MarineCurrent = {
  time: string;
  waveHeight: number | null;
  waveDirectionDeg: number | null;
  wavePeriodS: number | null;
  windWaveHeightM: number | null;
  swellWaveHeightM: number | null;
  swellWavePeriodS: number | null;
  seaSurfaceTemperatureC: number | null;
  oceanCurrentVelocity: number | null;
  oceanCurrentVelocityUnit: string;
  oceanCurrentDirectionDeg: number | null;
};

type MarineHourlyRow = { time: string; waveHeight: number | null; swellHeight: number | null; sstC: number | null };

type MarineSummary = {
  maxWaveHeightM: number | null;
  maxWaveHeightTime: string | null;
  meanSstC: number | null;
  sstSamples: number;
  dominantSwellPeriodS: number | null;
  beaufortMax: MarineBeaufort | null;
  beaufortNow: MarineBeaufort | null;
  nullCounts: { hourlyWave: number; hourlySwell: number; hourlySst: number; currentFields: number };
  hourlyRows: number;
};

type MarineResp = {
  lat: number;
  lon: number;
  gridElevationM: number | null;
  utcOffsetSeconds: number;
  timezone: string;
  current: MarineCurrent;
  currentUnits: Record<string, string>;
  hourly: MarineHourlyRow[];
  summary: MarineSummary;
  source: string;
  attribution: string;
  fetchedAt: string;
  cached: boolean;
};

const SPOTS: { label: string; lat: number; lon: number }[] = [
  { label: "Karachi port", lat: 24.84, lon: 67.01 },
  { label: "Gwadar offshore", lat: 25.13, lon: 62.32 },
  { label: "Rotterdam offshore", lat: 51.95, lon: 4.05 },
  { label: "Miami offshore", lat: 25.77, lon: -80.13 },
];

function val(v: number | null, digits: number, unit: string, nullLabel = "no grid value"): string {
  if (v === null) return nullLabel;
  return `${fmtNumber(v, digits)}${unit ? ` ${unit}` : ""}`;
}

function dirVal(deg: number | null): string {
  return deg === null ? "no grid value" : bearingLabel(deg);
}

function beaufortTone(scale: number): string {
  if (scale <= 3) return "border-emerald-700 bg-emerald-600/20 text-emerald-300";
  if (scale <= 6) return "border-amber-700 bg-amber-600/20 text-amber-300";
  return "border-red-700 bg-red-600/20 text-red-300";
}

function Sparkline({
  rows,
  pick,
  barClass,
  label,
  unit,
}: {
  rows: MarineHourlyRow[];
  pick: (r: MarineHourlyRow) => number | null;
  barClass: string;
  label: string;
  unit: string;
}) {
  const vals = rows.map(pick);
  const finite = vals.filter((v): v is number => v !== null);
  const max = finite.length > 0 ? Math.max(...finite) : 0;
  const aria = `${label}: 3-day hourly series, ${finite.length} of ${rows.length} grid cells with values, maximum ${max > 0 ? `${fmtNumber(max, 2)} ${unit}` : "none"}`;
  return (
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-xs text-zinc-500">
        <span>{label}</span>
        <span>
          max {max > 0 ? `${fmtNumber(max, 2)} ${unit}` : "none"} over {rows.length} h
        </span>
      </div>
      <div
        role="img"
        aria-label={aria}
        className="mt-1 flex h-14 items-end gap-px rounded-md border border-zinc-800 bg-zinc-950/60 p-1"
      >
        {vals.map((v, i) => (
          <div
            key={i}
            title={`${rows[i].time} | ${v === null ? "no grid value" : `${fmtNumber(v, 2)} ${unit}`}`}
            className={
              v === null
                ? "min-w-[2px] flex-1 rounded-[1px] border border-dashed border-zinc-700 bg-zinc-900"
                : `min-w-[2px] flex-1 rounded-t-[1px] ${barClass}`
            }
            style={{ height: v === null ? "6px" : `${max > 0 ? Math.max(6, Math.round((v / max) * 100)) : 6}%` }}
          />
        ))}
      </div>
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

export function MarineApp() {
  const { toast } = useToast();
  const mapView = useGeoOs((s) => s.mapView);
  const [latStr, setLatStr] = useState("25.13");
  const [lonStr, setLonStr] = useState("62.32");
  const [data, setData] = useState<MarineResp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load(lat: number, lon: number) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/geoos/marine?lat=${lat}&lon=${lon}`);
      const body = await res.json();
      if (!res.ok) {
        setData(null);
        setError(typeof body?.error === "string" ? body.error : `HTTP ${res.status}`);
      } else {
        setData(body as MarineResp);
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
      toast({ title: "Invalid coordinates", description: "lat and lon must be decimal degree numbers", variant: "destructive" });
      return;
    }
    void load(lat, lon);
  }

  function useMapView() {
    const view = useGeoOs.getState().mapView;
    if (!view) {
      toast({
        title: "No map view yet",
        description: "Open the Map app and move or click the map first; its current center becomes the marine query point.",
        variant: "destructive",
      });
      return;
    }
    setLatStr(view.lat.toFixed(5));
    setLonStr(view.lon.toFixed(5));
    void load(view.lat, view.lon);
  }

  const cur = data?.current ?? null;
  const sum = data?.summary ?? null;
  const hourlyRows = data?.hourly ?? [];

  return (
    <div className="grid gap-4">
      <Panel
        title="Marine conditions (Open-Meteo Marine API, keyless)"
        actions={
          sum?.beaufortNow ? (
            <span
              className={`rounded-md border px-2 py-1 text-xs font-medium ${beaufortTone(sum.beaufortNow.scale)}`}
              aria-label={`Beaufort sea state ${sum.beaufortNow.scale}: ${sum.beaufortNow.name}`}
            >
              Sea state {sum.beaufortNow.scale}: {sum.beaufortNow.name}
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
          <Button size="sm" onClick={submit} disabled={busy} aria-label="fetch marine conditions for entered coordinates">
            {busy ? "Fetching..." : "Fetch"}
          </Button>
          <Button size="sm" variant="outline" onClick={useMapView} disabled={busy} aria-label="use current map view center as query point">
            Use map view {mapView ? `(${mapView.lat.toFixed(3)}, ${mapView.lon.toFixed(3)})` : "(map not moved yet)"}
          </Button>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5" aria-label="quick sea spot chips">
          {SPOTS.map((s) => (
            <Button
              key={s.label}
              size="sm"
              variant="ghost"
              className="h-7 border border-zinc-800 px-2 text-xs"
              disabled={busy}
              aria-label={`load ${s.label} at ${s.lat}, ${s.lon}`}
              onClick={() => { setLatStr(String(s.lat)); setLonStr(String(s.lon)); void load(s.lat, s.lon); }}
            >
              {s.label}
            </Button>
          ))}
        </div>

        {error ? (
          <div
            role="alert"
            aria-live="assertive"
            className="mt-3 rounded-md border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-200"
          >
            <p className="font-medium">Upstream failure (verbatim)</p>
            <p className="mt-1 break-words font-mono text-xs text-red-300">{error}</p>
            <Button size="sm" variant="outline" className="mt-2" onClick={submit} disabled={busy} aria-label="retry marine fetch">
              Retry
            </Button>
          </div>
        ) : null}

        {!data && !error ? (
          <p className="mt-3 text-sm text-zinc-500">
            Enter coordinates or pick a sea spot. Nulls mean the marine grid cell has no value for that variable; they are
            shown as "no grid value", never as zeros.
          </p>
        ) : null}

        {data && cur && sum ? (
          <div className="mt-3 grid gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
              <span aria-label="query point">
                {data.lat.toFixed(4)}, {data.lon.toFixed(4)}
              </span>
              {data.timezone ? <span>{data.timezone} (UTC{data.utcOffsetSeconds >= 0 ? "+" : "-"}{fmtNumber(Math.abs(data.utcOffsetSeconds) / 3600, 1)})</span> : null}
              {data.gridElevationM !== null ? <span>grid cell elevation {fmtNumber(data.gridElevationM, 1)} m</span> : null}
              <span>current time {cur.time || "unknown"}</span>
              <span>{data.cached ? "cache hit (15 min TTL)" : "fresh fetch"}</span>
              <span>{data.source}</span>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              <Stat label="Wave height" value={val(cur.waveHeight, 2, "m")} sub={`upstream unit ${data.currentUnits.wave_height ?? "?"}`} />
              <Stat label="Wave period" value={val(cur.wavePeriodS, 2, "s")} sub={`upstream unit ${data.currentUnits.wave_period ?? "?"}`} />
              <Stat label="Wave direction" value={dirVal(cur.waveDirectionDeg)} sub="degrees from north + compass" />
              <Stat label="Sea surface temp" value={val(cur.seaSurfaceTemperatureC, 1, "C")} sub="marine grid cell value" />
              <Stat label="Swell height" value={val(cur.swellWaveHeightM, 2, "m")} sub={`period ${val(cur.swellWavePeriodS, 1, "s")}`} />
              <Stat label="Wind wave height" value={val(cur.windWaveHeightM, 2, "m")} sub="wind sea component" />
              <Stat
                label="Ocean current"
                value={val(cur.oceanCurrentVelocity, 2, cur.oceanCurrentVelocityUnit || "")}
                sub={`direction ${dirVal(cur.oceanCurrentDirectionDeg)}`}
              />
              <Stat
                label="Beaufort (3-day max)"
                value={sum.beaufortMax ? `${sum.beaufortMax.scale}` : "no data"}
                sub={sum.beaufortMax ? sum.beaufortMax.name : "no wave values in series"}
              />
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400" aria-label="3-day summary">
              <span>3-day max wave: {val(sum.maxWaveHeightM, 2, "m")}{sum.maxWaveHeightTime ? ` at ${sum.maxWaveHeightTime}` : ""}</span>
              <span>mean SST: {val(sum.meanSstC, 2, "C")} ({sum.sstSamples} non-null samples)</span>
              <span>dominant swell period: {val(sum.dominantSwellPeriodS, 1, "s")} (mode)</span>
              <span>
                no-value cells: wave {sum.nullCounts.hourlyWave}/{sum.hourlyRows}, swell {sum.nullCounts.hourlySwell}/{sum.hourlyRows}, SST {sum.nullCounts.hourlySst}/{sum.hourlyRows}
              </span>
            </div>

            <div className="grid gap-3 lg:grid-cols-2" aria-label="3-day hourly sparklines">
              <Sparkline rows={hourlyRows} pick={(r) => r.waveHeight} barClass="bg-emerald-500/80" label="Wave height (m)" unit="m" />
              <Sparkline rows={hourlyRows} pick={(r) => r.swellHeight} barClass="bg-sky-500/80" label="Swell height (m)" unit="m" />
            </div>

            <p className="text-xs text-zinc-600">
              Ocean current velocity unit comes verbatim from the upstream grid ({data.currentUnits.ocean_current_velocity ?? "not provided"}).
              Dashed sparkline cells are grid cells with no value. {COASTAL_NOTE_TEXT}
            </p>
            <p className="text-xs text-zinc-600">{data.attribution}</p>
          </div>
        ) : null}
      </Panel>
    </div>
  );
}

const COASTAL_NOTE_TEXT =
  "Coastal census (ports, harbours, shoreline facilities) comes from the Place app facilities census; nearest-coastline distance is deliberately not computed here.";
