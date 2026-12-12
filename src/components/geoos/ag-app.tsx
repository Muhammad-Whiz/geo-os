"use client";

// GEO OS Agriculture and Forestry app (department K). Self-contained client
// component with its own local state; it talks to /api/geoos/agri only and
// does not import the desktop store. Real data everywhere: Open-Meteo Archive
// API (ERA5 reanalysis, keyless) for climate and fire weather, user-supplied
// GeoJSON and GeoTIFF for geometry and raster tools. Nulls are shown as "no
// grid value", errors surface verbatim, and the fire index is labelled a
// prototype in every surface that shows it.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { fmtNumber, Panel, Stat } from "./shared-ui";

// --------------------------------------------------------------- types

type ArchiveRow = { date: string; tmaxC: number | null; tminC: number | null; precipMm: number | null; et0Mm: number | null };

type GddYear = { year: number; totalGdd: number; contributingDays: number; skippedNullDays: number; firstGddDate: string | null; lastGddDate: string | null };

type GddSummary = {
  baseC: number;
  capC: number | null;
  dayCount: number;
  contributingDays: number;
  skippedNullDays: number;
  totalGdd: number;
  meanYearGdd: number | null;
  medianYearGdd: number | null;
  perYear: GddYear[];
};

type FrostYear = {
  year: number;
  thresholdC: number;
  lastSpringFrostDate: string | null;
  firstFallFrostDate: string | null;
  frostFreeDays: number | null;
  note: string;
};

type WaterRow = { date: string; et0Mm: number | null; etcMm: number | null };

type WaterSummary = {
  kc: number;
  et0TotalMm: number;
  etcTotalMm: number;
  nullEt0Days: number;
  peakEt0: { date: string; et0Mm: number } | null;
  peakEtc: { date: string; etcMm: number } | null;
  rows: WaterRow[];
};

type ClimateResp = {
  lat: number;
  lon: number;
  gridElevationM: number | null;
  requestedYears: { startYear: number; endYear: number };
  rows: ArchiveRow[];
  nullCounts: { tmax: number; tmin: number; precip: number; et0: number };
  gdd: GddSummary;
  frost: FrostYear[];
  frostSummary: { thresholdC: number; yearsWithBothBounds: number; medianFrostFreeDays: number | null };
  water: WaterSummary;
  source: string;
  attribution: string;
  cached: boolean;
};

type FireRow = {
  time: string;
  tempC: number | null;
  relHumidityPct: number | null;
  windKmh: number | null;
  fosberg: number | null;
  category: string | null;
};

type FireResp = {
  lat: number;
  lon: number;
  window: { startDay: string; endDay: string };
  rows: FireRow[];
  days: { date: string; hoursIndexed: number; maxFosberg: number | null; maxFosbergTime: string | null; meanTempC: number | null; minRhPct: number | null; maxWindKmh: number | null }[];
  summary: { hoursTotal: number; hoursIndexed: number; peakFosberg: number | null; peakFosbergTime: string | null; meanFosberg: number | null; peakCategory: string | null };
  indexNote: string;
  attribution: string;
  cached: boolean;
};

type RingAudit = { ringIndex: number; role: "exterior" | "hole"; vertexCount: number; closed: boolean; closureGapM: number; areaM2: number; perimeterM: number; winding: "ccw" | "cw" };

type ParcelAudit = {
  featureCount: number;
  totalAreaM2: number;
  totalAreaHa: number;
  totalExteriorPerimeterM: number;
  closedRings: number;
  unclosedRings: number;
  exteriorCcwRings: number;
  exteriorCwRings: number;
  warnings: string[];
  polygons: {
    polygonIndex: number;
    areaM2: number;
    exteriorPerimeterM: number;
    holesPerimeterM: number;
    rings: RingAudit[];
    warnings: string[];
  }[];
};

type MarginStats = {
  fieldCount: number;
  totalAreaM2: number;
  totalExteriorPerimeterM: number;
  meanExteriorPerimeterM: number;
  hedgerowMinLengthM: number;
  hedgerowSegmentCount: number;
  totalHedgerowLengthM: number;
  longestHedgerowSegmentM: number;
  meanCompactness: number;
  totalSegments: number;
  warnings: string[];
  polygons: { polygonIndex: number; areaM2: number; exteriorPerimeterM: number; compactness: number; perimeterPerHa: number; segmentCount: number; hedgerowSegmentCount: number; hedgerowLengthM: number }[];
};

type HeatZone = { label: string; lowerBound: number | null; upperBound: number | null; pixelCount: number; areaM2: number; areaHa: number; fraction: number; meanValue: number | null; minValue: number | null; maxValue: number | null };

type ZoningResp = {
  bandIndex: number;
  thresholds: number[];
  width: number;
  height: number;
  pixelWidthDeg: number;
  pixelHeightDeg: number;
  nodata: number | null;
  bandStats: { min: number; max: number; mean: number; validCount: number; nodataCount: number };
  zones: HeatZone[];
  nodataZone: { pixelCount: number; areaM2: number; fraction: number };
  totalDataAreaM2: number;
  crsNote: string;
};

type CanopyResp = {
  redBand: number;
  nirBand: number;
  coverThreshold: number;
  stats: { min: number; max: number; mean: number; validCount: number; nodataCount: number };
  stdDev: number;
  canopyCoverFraction: number;
  gapFraction: number;
  canopyPixelCount: number;
  validPixelCount: number;
  histogram: { bins: number[] };
  crsNote: string;
};

// --------------------------------------------------------------- sample data
// Deterministic sample field set (Story County, Iowa area), identical to the
// generated fixture tests/fixtures/agri-fields.geojson. Sample geometry, not
// survey data: every tool result is computed from whatever the user supplies.
const AGRI_SAMPLE_FIELDS = {
  type: "FeatureCollection",
  name: "agri sample field set (deterministic geometry, Story County Iowa area)",
  features: [
    {
      type: "Feature",
      properties: { name: "North quarter field", crop: "maize 2024" },
      geometry: { type: "Polygon", coordinates: [[[-93.58, 42.03], [-93.574, 42.03], [-93.574, 42.0344], [-93.58, 42.0344], [-93.58, 42.03]]] },
    },
    {
      type: "Feature",
      properties: { name: "L-shaped block", crop: "soybean 2024" },
      geometry: { type: "Polygon", coordinates: [[[-93.57, 42.03], [-93.565, 42.03], [-93.565, 42.034], [-93.568, 42.034], [-93.568, 42.033], [-93.57, 42.033], [-93.57, 42.03]]] },
    },
    {
      type: "Feature",
      properties: { name: "Pond field", crop: "alfalfa 2024" },
      geometry: {
        type: "Polygon",
        coordinates: [
          [[-93.56, 42.031], [-93.554, 42.031], [-93.554, 42.035], [-93.56, 42.035], [-93.56, 42.031]],
          [[-93.558, 42.0325], [-93.558, 42.0335], [-93.556, 42.0335], [-93.556, 42.0325], [-93.558, 42.0325]],
        ],
      },
    },
    {
      type: "Feature",
      properties: { name: "Slanted paddock", crop: "pasture" },
      geometry: { type: "Polygon", coordinates: [[[-93.552, 42.03], [-93.547, 42.031], [-93.5478, 42.0348], [-93.553, 42.0342], [-93.552, 42.03]]] },
    },
  ],
} as unknown as GeoJSONInput;

type GeoJSONInput = { type: string; features?: unknown[] };

function val(v: number | null | undefined, digits: number, unit: string, nullLabel = "no grid value"): string {
  if (v === null || v === undefined) return nullLabel;
  return `${fmtNumber(v, digits)}${unit ? ` ${unit}` : ""}`;
}

function catTone(category: string | null): string {
  if (category === "low") return "border-emerald-700 bg-emerald-600/20 text-emerald-300";
  if (category === "moderate") return "border-amber-700 bg-amber-600/20 text-amber-300";
  return "border-red-700 bg-red-600/20 text-red-300";
}

function ErrorBox({ error, onRetry, retryLabel }: { error: string; onRetry: () => void; retryLabel: string }) {
  return (
    <div role="alert" aria-live="assertive" className="mt-3 rounded-md border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-200">
      <p className="font-medium">Upstream or input failure (verbatim)</p>
      <p className="mt-1 break-words font-mono text-xs text-red-300">{error}</p>
      <Button size="sm" variant="outline" className="mt-2" onClick={onRetry} aria-label={retryLabel}>
        Retry
      </Button>
    </div>
  );
}

function HourBars({ rows, pick, barClass, label, unit }: { rows: FireRow[]; pick: (r: FireRow) => number | null; barClass: string; label: string; unit: string }) {
  const vals = rows.map(pick);
  const finite = vals.filter((v): v is number => v !== null);
  const max = finite.length > 0 ? Math.max(...finite) : 0;
  return (
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-xs text-zinc-500">
        <span>{label}</span>
        <span>
          max {max > 0 ? `${fmtNumber(max, 1)} ${unit}` : "none"} over {rows.length} h
        </span>
      </div>
      <div
        role="img"
        aria-label={`${label}: hourly series, ${finite.length} of ${rows.length} hours with values, maximum ${max > 0 ? `${fmtNumber(max, 2)} ${unit}` : "none"}`}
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
    </div>
  );
}

const CLIMATE_SPOTS = [
  { label: "Ames, Iowa (maize belt)", lat: 42.03, lon: -93.58 },
  { label: "Fairbanks (boreal)", lat: 64.84, lon: -147.72 },
  { label: "Black Forest (forestry)", lat: 48.55, lon: 8.2 },
];

const FIRE_SPOTS = [
  { label: "Athens, Georgia (forest)", lat: 33.95, lon: -83.43 },
  { label: "Black Forest, Germany", lat: 48.55, lon: 8.2 },
];

export function AgApp() {
  const { toast } = useToast();

  // growing-season climate state
  const [clat, setClat] = useState("42.03");
  const [clon, setClon] = useState("-93.58");
  const [startYear, setStartYear] = useState(String(new Date().getUTCFullYear() - 3));
  const [endYear, setEndYear] = useState(String(new Date().getUTCFullYear() - 1));
  const [baseC, setBaseC] = useState("10");
  const [capC, setCapC] = useState("30");
  const [kc, setKc] = useState("0.85");
  const [frostC, setFrostC] = useState("0");
  const [climate, setClimate] = useState<ClimateResp | null>(null);
  const [climateError, setClimateError] = useState<string | null>(null);
  const [climateBusy, setClimateBusy] = useState(false);

  // fire weather state
  const [flat, setFlat] = useState("33.95");
  const [flon, setFlon] = useState("-83.43");
  const [fireDays, setFireDays] = useState("7");
  const [fire, setFire] = useState<FireResp | null>(null);
  const [fireError, setFireError] = useState<string | null>(null);
  const [fireBusy, setFireBusy] = useState(false);

  // parcel and margin state
  const [geoText, setGeoText] = useState("");
  const [hedgerowMin, setHedgerowMin] = useState("80");
  const [audit, setAudit] = useState<ParcelAudit | null>(null);
  const [margins, setMargins] = useState<MarginStats | null>(null);
  const [parcelError, setParcelError] = useState<string | null>(null);
  const [parcelBusy, setParcelBusy] = useState(false);

  // raster tools state
  const [tifBase64, setTifBase64] = useState<string | null>(null);
  const [tifName, setTifName] = useState<string | null>(null);
  const [bandIndex, setBandIndex] = useState("1");
  const [thresholds, setThresholds] = useState("1800, 2100, 2400");
  const [redBand, setRedBand] = useState("3");
  const [nirBand, setNirBand] = useState("4");
  const [coverThreshold, setCoverThreshold] = useState("0.3");
  const [zoning, setZoning] = useState<ZoningResp | null>(null);
  const [canopy, setCanopy] = useState<CanopyResp | null>(null);
  const [rasterError, setRasterError] = useState<string | null>(null);
  const [rasterBusy, setRasterBusy] = useState(false);

  async function loadClimate(lat: number, lon: number) {
    setClimateBusy(true);
    setClimateError(null);
    const qs = new URLSearchParams({
      op: "climate",
      lat: String(lat),
      lon: String(lon),
      startYear,
      endYear,
      baseC,
      capC,
      kc,
      frostC,
    });
    try {
      const res = await fetch(`/api/geoos/agri?${qs.toString()}`);
      const body = await res.json();
      if (!res.ok) {
        setClimate(null);
        setClimateError(typeof body?.error === "string" ? body.error : `HTTP ${res.status}`);
      } else {
        setClimate(body as ClimateResp);
      }
    } catch (e) {
      setClimateError(e instanceof Error ? e.message : String(e));
    } finally {
      setClimateBusy(false);
    }
  }

  function submitClimate() {
    const lat = Number(clat);
    const lon = Number(clon);
    if (Number.isNaN(lat) || Number.isNaN(lon)) {
      toast({ title: "Invalid coordinates", description: "lat and lon must be decimal degree numbers", variant: "destructive" });
      return;
    }
    void loadClimate(lat, lon);
  }

  async function loadFire(lat: number, lon: number) {
    setFireBusy(true);
    setFireError(null);
    const qs = new URLSearchParams({ op: "fire", lat: String(lat), lon: String(lon), days: fireDays });
    try {
      const res = await fetch(`/api/geoos/agri?${qs.toString()}`);
      const body = await res.json();
      if (!res.ok) {
        setFire(null);
        setFireError(typeof body?.error === "string" ? body.error : `HTTP ${res.status}`);
      } else {
        setFire(body as FireResp);
      }
    } catch (e) {
      setFireError(e instanceof Error ? e.message : String(e));
    } finally {
      setFireBusy(false);
    }
  }

  function submitFire() {
    const lat = Number(flat);
    const lon = Number(flon);
    if (Number.isNaN(lat) || Number.isNaN(lon)) {
      toast({ title: "Invalid coordinates", description: "lat and lon must be decimal degree numbers", variant: "destructive" });
      return;
    }
    void loadFire(lat, lon);
  }

  async function runParcels(gj: unknown) {
    setParcelBusy(true);
    setParcelError(null);
    try {
      const [auditRes, marginRes] = await Promise.all([
        fetch("/api/geoos/agri", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "parcel-audit", geojson: gj }) }),
        fetch("/api/geoos/agri", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "margin-stats", geojson: gj, hedgerowMinLengthM: Number(hedgerowMin) }) }),
      ]);
      const auditBody = await auditRes.json();
      const marginBody = await marginRes.json();
      if (!auditRes.ok || !marginRes.ok) {
        const msg = !auditRes.ok ? auditBody?.error : marginBody?.error;
        setAudit(null);
        setMargins(null);
        setParcelError(typeof msg === "string" ? msg : `HTTP ${auditRes.status}/${marginRes.status}`);
        return;
      }
      setAudit(auditBody.audit as ParcelAudit);
      setMargins(marginBody.margins as MarginStats);
    } catch (e) {
      setParcelError(e instanceof Error ? e.message : String(e));
    } finally {
      setParcelBusy(false);
    }
  }

  function submitParcels() {
    if (!geoText.trim()) {
      toast({ title: "No GeoJSON loaded", description: "Paste GeoJSON, load the sample field set, or drop a .geojson file first", variant: "destructive" });
      return;
    }
    let gj: unknown;
    try {
      gj = JSON.parse(geoText);
    } catch (e) {
      setAudit(null);
      setMargins(null);
      setParcelError(`GeoJSON is not valid JSON: ${e instanceof Error ? e.message : String(e)}`);
      return;
    }
    void runParcels(gj);
  }

  function loadSampleFields() {
    setGeoText(JSON.stringify(AGRI_SAMPLE_FIELDS, null, 1));
    void runParcels(AGRI_SAMPLE_FIELDS);
  }

  async function onGeoFile(file: File | undefined) {
    if (!file) return;
    try {
      const text = await file.text();
      setGeoText(text);
      void runParcels(JSON.parse(text));
    } catch (e) {
      setParcelError(`could not read ${file.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  async function onTifFile(file: File | undefined) {
    if (!file) return;
    setRasterError(null);
    try {
      const url = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("FileReader failed"));
        reader.readAsDataURL(file);
      });
      setTifBase64(url.split(",")[1] ?? "");
      setTifName(file.name);
      setZoning(null);
      setCanopy(null);
    } catch (e) {
      setRasterError(`could not read ${file.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  async function runRaster(op: "heat-units" | "canopy") {
    if (!tifBase64) {
      toast({ title: "No GeoTIFF loaded", description: "Choose a georeferenced .tif file first", variant: "destructive" });
      return;
    }
    setRasterBusy(true);
    setRasterError(null);
    try {
      const body =
        op === "heat-units"
          ? { op, geotiffBase64: tifBase64, bandIndex: Number(bandIndex), thresholds: thresholds.split(",").map((s) => Number(s.trim())).filter((n) => Number.isFinite(n)) }
          : { op, geotiffBase64: tifBase64, redBand: Number(redBand), nirBand: Number(nirBand), coverThreshold: Number(coverThreshold) };
      const res = await fetch("/api/geoos/agri", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const out = await res.json();
      if (!res.ok) {
        setRasterError(typeof out?.error === "string" ? out.error : `HTTP ${res.status}`);
        return;
      }
      if (op === "heat-units") {
        setZoning(out.zoning as ZoningResp);
        setCanopy(null);
      } else {
        setCanopy(out.canopy as CanopyResp);
        setZoning(null);
      }
    } catch (e) {
      setRasterError(e instanceof Error ? e.message : String(e));
    } finally {
      setRasterBusy(false);
    }
  }

  const g = climate?.gdd ?? null;
  const w = climate?.water ?? null;
  const fireBars = fire ? fire.rows.slice(-48) : [];

  return (
    <div className="grid gap-4">
      <Panel title="Growing season climate (Open-Meteo Archive API, ERA5 reanalysis, keyless)">
        <div className="flex flex-wrap items-center gap-2">
          <Input className="h-9 w-28" inputMode="decimal" aria-label="latitude, decimal degrees between -90 and 90" placeholder="lat" value={clat} onChange={(e) => setClat(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submitClimate(); }} />
          <Input className="h-9 w-28" inputMode="decimal" aria-label="longitude, decimal degrees between -180 and 180" placeholder="lon" value={clon} onChange={(e) => setClon(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submitClimate(); }} />
          <Input className="h-9 w-24" inputMode="numeric" aria-label="start year" placeholder="from year" value={startYear} onChange={(e) => setStartYear(e.target.value)} />
          <Input className="h-9 w-24" inputMode="numeric" aria-label="end year" placeholder="to year" value={endYear} onChange={(e) => setEndYear(e.target.value)} />
          <Input className="h-9 w-20" inputMode="decimal" aria-label="growing degree day base temperature in Celsius" placeholder="base C" value={baseC} onChange={(e) => setBaseC(e.target.value)} />
          <Input className="h-9 w-20" inputMode="decimal" aria-label="optional upper cap temperature in Celsius, empty for uncapped" placeholder="cap C" value={capC} onChange={(e) => setCapC(e.target.value)} />
          <Input className="h-9 w-20" inputMode="decimal" aria-label="FAO-56 crop coefficient Kc between 0 and 3" placeholder="Kc" value={kc} onChange={(e) => setKc(e.target.value)} />
          <Input className="h-9 w-20" inputMode="decimal" aria-label="frost threshold on daily minimum temperature in Celsius" placeholder="frost C" value={frostC} onChange={(e) => setFrostC(e.target.value)} />
          <Button size="sm" onClick={submitClimate} disabled={climateBusy} aria-label="fetch growing season climate">
            {climateBusy ? "Fetching..." : "Fetch"}
          </Button>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5" aria-label="quick location chips">
          {CLIMATE_SPOTS.map((s) => (
            <Button
              key={s.label}
              size="sm"
              variant="ghost"
              className="h-7 border border-zinc-800 px-2 text-xs"
              disabled={climateBusy}
              aria-label={`load climate for ${s.label} at ${s.lat}, ${s.lon}`}
              onClick={() => { setClat(String(s.lat)); setClon(String(s.lon)); void loadClimate(s.lat, s.lon); }}
            >
              {s.label}
            </Button>
          ))}
        </div>

        {climateError ? <ErrorBox error={climateError} onRetry={submitClimate} retryLabel="retry climate fetch" /> : null}

        {!climate && !climateError ? (
          <p className="mt-3 text-sm text-zinc-500">
            Historical daily climate for any coordinate. Growing degree days use the truncated averaging method on daily tmax/tmin; frost dates come from daily tmin; water use is FAO-56 ETc = Kc x ET0 from the archive&apos;s reference ET. Nulls mean the reanalysis grid has no value for that day and are skipped and counted, never filled.
          </p>
        ) : null}

        {climate && g && w ? (
          <div className="mt-3 grid gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
              <span>{climate.lat.toFixed(4)}, {climate.lon.toFixed(4)}</span>
              <span>years {climate.requestedYears.startYear} to {climate.requestedYears.endYear}</span>
              {climate.gridElevationM !== null ? <span>grid cell elevation {fmtNumber(climate.gridElevationM, 0)} m</span> : null}
              <span>{climate.rows.length} daily rows</span>
              <span>{climate.cached ? "cache hit (15 min TTL)" : "fresh fetch"}</span>
              <span>{climate.source}</span>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              <Stat label="GDD total" value={`${fmtNumber(g.totalGdd, 0)} C-day`} sub={`base ${fmtNumber(g.baseC, 1)} C${g.capC !== null ? `, cap ${fmtNumber(g.capC, 1)} C` : ", uncapped"}, ${g.contributingDays} contributing days`} />
              <Stat label="Median frost-free days" value={climate.frostSummary.medianFrostFreeDays === null ? "not bounded" : `${fmtNumber(climate.frostSummary.medianFrostFreeDays, 0)} d`} sub={`threshold ${fmtNumber(climate.frostSummary.thresholdC, 1)} C on daily tmin, ${climate.frostSummary.yearsWithBothBounds}/${climate.frost.length} years bounded`} />
              <Stat label="Reference ET total" value={`${fmtNumber(w.et0TotalMm, 1)} mm`} sub={`FAO-56 ET0 over ${climate.rows.length} days, ${w.nullEt0Days} null days skipped`} />
              <Stat label={`Crop water use (Kc ${fmtNumber(w.kc, 2)})`} value={`${fmtNumber(w.etcTotalMm, 1)} mm`} sub={w.peakEt0 ? `peak ET0 ${fmtNumber(w.peakEt0.et0Mm, 2)} mm on ${w.peakEt0.date}` : "no ET0 values"} />
            </div>

            <div className="overflow-x-auto" aria-label="per-year growing season table">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="text-zinc-500">
                  <tr className="border-b border-zinc-800">
                    <th className="py-1.5 pr-3 font-medium">Year</th>
                    <th className="py-1.5 pr-3 font-medium">GDD (C-day)</th>
                    <th className="py-1.5 pr-3 font-medium">GDD days</th>
                    <th className="py-1.5 pr-3 font-medium">Null days</th>
                    <th className="py-1.5 pr-3 font-medium">First GDD date</th>
                    <th className="py-1.5 pr-3 font-medium">Last spring frost</th>
                    <th className="py-1.5 pr-3 font-medium">First fall frost</th>
                    <th className="py-1.5 font-medium">Frost-free days</th>
                  </tr>
                </thead>
                <tbody className="text-zinc-300">
                  {g.perYear.map((y, i) => {
                    const f = climate.frost[i];
                    return (
                      <tr key={y.year} className="border-b border-zinc-900">
                        <td className="py-1.5 pr-3">{y.year}</td>
                        <td className="py-1.5 pr-3">{fmtNumber(y.totalGdd, 0)}</td>
                        <td className="py-1.5 pr-3">{y.contributingDays}</td>
                        <td className="py-1.5 pr-3">{y.skippedNullDays}</td>
                        <td className="py-1.5 pr-3">{y.firstGddDate ?? "none"}</td>
                        <td className="py-1.5 pr-3">{f?.lastSpringFrostDate ?? "none"}</td>
                        <td className="py-1.5 pr-3">{f?.firstFallFrostDate ?? "none"}</td>
                        <td className="py-1.5">{f?.frostFreeDays ?? "not bounded"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-zinc-600">
              Frost-free days count the days strictly between the last spring frost and the first fall frost; "not bounded" means no frost day in that year&apos;s windows. Mean annual GDD {g.meanYearGdd === null ? "n/a" : `${fmtNumber(g.meanYearGdd, 0)} C-day`}, median {g.medianYearGdd === null ? "n/a" : `${fmtNumber(g.medianYearGdd, 0)} C-day`}. {climate.attribution}
            </p>
          </div>
        ) : null}
      </Panel>

      <Panel
        title="Fire weather index (prototype, reanalysis of the trailing week)"
        actions={
          fire?.summary.peakCategory ? (
            <span
              className={`rounded-md border px-2 py-1 text-xs font-medium ${catTone(fire.summary.peakCategory)}`}
              aria-label={`peak index category ${fire.summary.peakCategory}`}
            >
              Peak: {fire.summary.peakCategory} ({fmtNumber(fire.summary.peakFosberg ?? 0, 1)})
            </span>
          ) : null
        }
      >
        <div className="flex flex-wrap items-center gap-2">
          <Input className="h-9 w-28" inputMode="decimal" aria-label="latitude, decimal degrees between -90 and 90" placeholder="lat" value={flat} onChange={(e) => setFlat(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submitFire(); }} />
          <Input className="h-9 w-28" inputMode="decimal" aria-label="longitude, decimal degrees between -180 and 180" placeholder="lon" value={flon} onChange={(e) => setFlon(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submitFire(); }} />
          <Input className="h-9 w-20" inputMode="numeric" aria-label="window length in days, 1 to 30" placeholder="days" value={fireDays} onChange={(e) => setFireDays(e.target.value)} />
          <Button size="sm" onClick={submitFire} disabled={fireBusy} aria-label="fetch fire weather window">
            {fireBusy ? "Fetching..." : "Fetch"}
          </Button>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5" aria-label="quick fire location chips">
          {FIRE_SPOTS.map((s) => (
            <Button
              key={s.label}
              size="sm"
              variant="ghost"
              className="h-7 border border-zinc-800 px-2 text-xs"
              disabled={fireBusy}
              aria-label={`load fire weather for ${s.label} at ${s.lat}, ${s.lon}`}
              onClick={() => { setFlat(String(s.lat)); setFlon(String(s.lon)); void loadFire(s.lat, s.lon); }}
            >
              {s.label}
            </Button>
          ))}
        </div>

        {fireError ? <ErrorBox error={fireError} onRetry={submitFire} retryLabel="retry fire weather fetch" /> : null}

        {!fire && !fireError ? (
          <p className="mt-3 text-sm text-zinc-500">
            Prototype index: the published Fosberg (1971) fire-weather index from reanalysis temperature, relative humidity and wind over the trailing archive window. It carries no fuel, slope or live-moisture information and is not a forecast or an operational rating.
          </p>
        ) : null}

        {fire ? (
          <div className="mt-3 grid gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
              <span>{fire.lat.toFixed(4)}, {fire.lon.toFixed(4)}</span>
              <span>window {fire.window.startDay} to {fire.window.endDay}</span>
              <span>{fire.summary.hoursIndexed}/{fire.summary.hoursTotal} hours indexed</span>
              <span>{fire.cached ? "cache hit (15 min TTL)" : "fresh fetch"}</span>
              <span>{fire.attribution}</span>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label="Peak index" value={val(fire.summary.peakFosberg, 1, "", "no indexed hours")} sub={fire.summary.peakFosbergTime ?? "no grid values"} />
              <Stat label="Mean index" value={val(fire.summary.meanFosberg, 1, "", "no indexed hours")} sub="over indexed hours" />
              <Stat label="Peak category" value={fire.summary.peakCategory ?? "none"} sub="tool display bands, not agency thresholds" />
              <Stat label="Lowest RH in window" value={fire.days.length ? val(Math.min(...fire.days.map((d) => d.minRhPct ?? 100)), 0, "%") : "none"} sub="daily minima across the window" />
            </div>

            <HourBars rows={fireBars} pick={(r) => r.fosberg} barClass="bg-orange-500/80" label="Fosberg index, last 48 hours" unit="" />

            <div className="overflow-x-auto" aria-label="per-day fire weather table">
              <table className="w-full min-w-[560px] text-left text-xs">
                <thead className="text-zinc-500">
                  <tr className="border-b border-zinc-800">
                    <th className="py-1.5 pr-3 font-medium">Day</th>
                    <th className="py-1.5 pr-3 font-medium">Peak index</th>
                    <th className="py-1.5 pr-3 font-medium">Peak time</th>
                    <th className="py-1.5 pr-3 font-medium">Mean temp</th>
                    <th className="py-1.5 pr-3 font-medium">Min RH</th>
                    <th className="py-1.5 font-medium">Max wind</th>
                  </tr>
                </thead>
                <tbody className="text-zinc-300">
                  {fire.days.map((d) => (
                    <tr key={d.date} className="border-b border-zinc-900">
                      <td className="py-1.5 pr-3">{d.date}</td>
                      <td className="py-1.5 pr-3">{d.maxFosberg === null ? "no grid value" : fmtNumber(d.maxFosberg, 1)}</td>
                      <td className="py-1.5 pr-3">{d.maxFosbergTime ?? "none"}</td>
                      <td className="py-1.5 pr-3">{val(d.meanTempC, 1, "C")}</td>
                      <td className="py-1.5 pr-3">{val(d.minRhPct, 0, "%")}</td>
                      <td className="py-1.5">{val(d.maxWindKmh, 1, "km/h")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-zinc-600">{fire.indexNote}</p>
          </div>
        ) : null}
      </Panel>

      <Panel title="Parcel audit and field margins (geodesic, RFC 7946 checks)">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={loadSampleFields} disabled={parcelBusy} aria-label="load the sample field set and run the audit">
            Load sample field set
          </Button>
          <label className="text-xs text-zinc-500" aria-label="choose a GeoJSON file">
            <input type="file" accept=".geojson,.json,application/geo+json,application/json" className="max-w-56 text-xs text-zinc-400" aria-label="GeoJSON file input" onChange={(e) => void onGeoFile(e.target.files?.[0])} />
          </label>
          <Input className="h-9 w-24" inputMode="decimal" aria-label="hedgerow candidate minimum segment length in metres" placeholder="min m" value={hedgerowMin} onChange={(e) => setHedgerowMin(e.target.value)} />
          <Button size="sm" onClick={submitParcels} disabled={parcelBusy} aria-label="run parcel audit and margin statistics">
            {parcelBusy ? "Running..." : "Run audit"}
          </Button>
        </div>
        <textarea
          className="mt-2 h-24 w-full rounded-md border border-zinc-800 bg-zinc-950/60 p-2 font-mono text-xs text-zinc-300"
          aria-label="GeoJSON paste area"
          placeholder="Paste a GeoJSON FeatureCollection with Polygon or MultiPolygon features, or load the sample field set"
          value={geoText}
          onChange={(e) => setGeoText(e.target.value)}
        />

        {parcelError ? <ErrorBox error={parcelError} onRetry={submitParcels} retryLabel="retry parcel audit" /> : null}

        {audit && margins ? (
          <div className="mt-3 grid gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              <Stat label="Polygons" value={`${audit.featureCount}`} sub={`${audit.closedRings} closed rings, ${audit.unclosedRings} unclosed`} />
              <Stat label="Total area" value={`${fmtNumber(audit.totalAreaHa, 2)} ha`} sub={`${fmtNumber(audit.totalAreaM2, 0)} m2 geodesic`} />
              <Stat label="Boundary length" value={`${fmtNumber(audit.totalExteriorPerimeterM / 1000, 3)} km`} sub={`mean ${fmtNumber(margins.meanExteriorPerimeterM, 0)} m per field`} />
              <Stat label="Hedgerow candidates" value={`${margins.hedgerowSegmentCount} seg`} sub={`>= ${fmtNumber(margins.hedgerowMinLengthM, 0)} m, ${fmtNumber(margins.totalHedgerowLengthM, 0)} m total`} />
              <Stat label="Mean compactness" value={fmtNumber(margins.meanCompactness, 3)} sub="Gravelius ratio, 1 is a circle" />
              <Stat label="RFC 7946 winding" value={`${audit.exteriorCcwRings} ccw ext`} sub={`${audit.exteriorCwRings} clockwise exteriors flagged`} />
            </div>

            <div className="overflow-x-auto" aria-label="per polygon audit table">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="text-zinc-500">
                  <tr className="border-b border-zinc-800">
                    <th className="py-1.5 pr-3 font-medium">#</th>
                    <th className="py-1.5 pr-3 font-medium">Area (ha)</th>
                    <th className="py-1.5 pr-3 font-medium">Perimeter (m)</th>
                    <th className="py-1.5 pr-3 font-medium">Compactness</th>
                    <th className="py-1.5 pr-3 font-medium">m per ha</th>
                    <th className="py-1.5 pr-3 font-medium">Rings</th>
                    <th className="py-1.5 pr-3 font-medium">Hedgerow (m)</th>
                    <th className="py-1.5 font-medium">Warnings</th>
                  </tr>
                </thead>
                <tbody className="text-zinc-300">
                  {audit.polygons.map((p, i) => {
                    const m = margins.polygons[i];
                    return (
                      <tr key={p.polygonIndex} className="border-b border-zinc-900">
                        <td className="py-1.5 pr-3">{p.polygonIndex}</td>
                        <td className="py-1.5 pr-3">{fmtNumber(p.areaM2 / 1e4, 3)}</td>
                        <td className="py-1.5 pr-3">{fmtNumber(p.exteriorPerimeterM, 1)}</td>
                        <td className="py-1.5 pr-3">{fmtNumber(m.compactness, 3)}</td>
                        <td className="py-1.5 pr-3">{fmtNumber(m.perimeterPerHa, 0)}</td>
                        <td className="py-1.5 pr-3">{p.rings.map((r) => `${r.role[0]}:${r.winding}`).join(", ")}</td>
                        <td className="py-1.5 pr-3">{fmtNumber(m.hedgerowLengthM, 0)} ({m.hedgerowSegmentCount})</td>
                        <td className="py-1.5">{p.warnings.length}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {audit.warnings.length > 0 ? (
              <div className="rounded-md border border-amber-800 bg-amber-950/30 px-3 py-2 text-xs text-amber-200" aria-label="audit warnings">
                <p className="font-medium">Geometry warnings ({audit.warnings.length})</p>
                <ul className="mt-1 list-disc pl-4">
                  {audit.warnings.slice(0, 8).map((warn, i) => (
                    <li key={i} className="mt-0.5 break-words">{warn}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-xs text-zinc-600">No geometry warnings: every ring is explicitly closed, exteriors are counterclockwise and holes clockwise per RFC 7946. Areas use the published Chamberlain-Duquette spherical excess formula and match turf to machine precision.</p>
            )}
          </div>
        ) : null}
      </Panel>

      <Panel title="Raster tools: heat-unit zoning and canopy cover (georeferenced GeoTIFF)">
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-zinc-500" aria-label="choose a GeoTIFF file">
            <input type="file" accept=".tif,.tiff,image/tiff" className="max-w-56 text-xs text-zinc-400" aria-label="GeoTIFF file input" onChange={(e) => void onTifFile(e.target.files?.[0])} />
          </label>
          {tifName ? <span className="text-xs text-zinc-500">{tifName} loaded</span> : <span className="text-xs text-zinc-600">no file loaded</span>}
          <Input className="h-9 w-20" inputMode="numeric" aria-label="band index for zoning, 1-based" placeholder="band" value={bandIndex} onChange={(e) => setBandIndex(e.target.value)} />
          <Input className="h-9 w-44" aria-label="zoning thresholds, comma separated" placeholder="thresholds" value={thresholds} onChange={(e) => setThresholds(e.target.value)} />
          <Button size="sm" onClick={() => void runRaster("heat-units")} disabled={rasterBusy} aria-label="run heat unit zoning">
            Zone heat units
          </Button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Input className="h-9 w-20" inputMode="numeric" aria-label="red band number, 1-based" placeholder="red band" value={redBand} onChange={(e) => setRedBand(e.target.value)} />
          <Input className="h-9 w-20" inputMode="numeric" aria-label="NIR band number, 1-based" placeholder="NIR band" value={nirBand} onChange={(e) => setNirBand(e.target.value)} />
          <Input className="h-9 w-20" inputMode="decimal" aria-label="canopy cover NDVI threshold between -1 and 1" placeholder="threshold" value={coverThreshold} onChange={(e) => setCoverThreshold(e.target.value)} />
          <Button size="sm" onClick={() => void runRaster("canopy")} disabled={rasterBusy} aria-label="run canopy cover analysis">
            Analyze canopy
          </Button>
        </div>
        <p className="mt-2 text-xs text-zinc-600">
          Zoning expects a single-band raster of accumulated heat units or any climatology band and integrates zone areas with per-row spherical pixel areas; areas require WGS 84 geokeys and a bounding box, otherwise the route refuses instead of guessing. Canopy analysis computes NDVI from the red and NIR bands with the shared raster engine and reports cover fraction at your threshold.
        </p>

        {rasterError ? <ErrorBox error={rasterError} onRetry={() => void runRaster(zoning ? "heat-units" : "canopy")} retryLabel="retry raster analysis" /> : null}

        {zoning ? (
          <div className="mt-3 grid gap-3" aria-label="heat unit zoning results">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label="Band stats" value={`${zoning.bandStats.min} to ${zoning.bandStats.max}`} sub={`mean ${fmtNumber(zoning.bandStats.mean, 1)}, ${zoning.bandStats.validCount} valid px, ${zoning.bandStats.nodataCount} nodata`} />
              <Stat label="Data area" value={`${fmtNumber(zoning.totalDataAreaM2 / 1e4, 1)} ha`} sub={`pixel ${zoning.pixelWidthDeg.toFixed(4)} x ${zoning.pixelHeightDeg.toFixed(4)} deg, ${zoning.width}x${zoning.height}`} />
              <Stat label="Nodata area" value={`${fmtNumber(zoning.nodataZone.areaM2 / 1e4, 2)} ha`} sub={`${zoning.nodataZone.pixelCount} px (${(zoning.nodataZone.fraction * 100).toFixed(1)}%)`} />
              <Stat label="CRS" value={zoning.crsNote.length > 24 ? `${zoning.crsNote.slice(0, 24)}...` : zoning.crsNote} sub={zoning.crsNote} />
            </div>
            <div className="overflow-x-auto" aria-label="zone table">
              <table className="w-full min-w-[560px] text-left text-xs">
                <thead className="text-zinc-500">
                  <tr className="border-b border-zinc-800">
                    <th className="py-1.5 pr-3 font-medium">Zone</th>
                    <th className="py-1.5 pr-3 font-medium">Pixels</th>
                    <th className="py-1.5 pr-3 font-medium">Area (ha)</th>
                    <th className="py-1.5 pr-3 font-medium">Share</th>
                    <th className="py-1.5 pr-3 font-medium">Mean value</th>
                    <th className="py-1.5 font-medium">Range</th>
                  </tr>
                </thead>
                <tbody className="text-zinc-300">
                  {zoning.zones.map((z) => (
                    <tr key={z.label} className="border-b border-zinc-900">
                      <td className="py-1.5 pr-3">{z.label}</td>
                      <td className="py-1.5 pr-3">{z.pixelCount}</td>
                      <td className="py-1.5 pr-3">{fmtNumber(z.areaHa, 1)}</td>
                      <td className="py-1.5 pr-3">{(z.fraction * 100).toFixed(1)}%</td>
                      <td className="py-1.5 pr-3">{z.meanValue === null ? "no pixels" : fmtNumber(z.meanValue, 1)}</td>
                      <td className="py-1.5">{z.minValue === null ? "no pixels" : `${z.minValue} to ${z.maxValue}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {canopy ? (
          <div className="mt-3 grid gap-3" aria-label="canopy cover results">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label="Canopy cover" value={`${(canopy.canopyCoverFraction * 100).toFixed(1)}%`} sub={`NDVI >= ${canopy.coverThreshold} on ${canopy.validPixelCount} valid px`} />
              <Stat label="Mean NDVI" value={fmtNumber(canopy.stats.mean, 4)} sub={`stddev ${fmtNumber(canopy.stdDev, 4)}, bands ${canopy.redBand}/R ${canopy.nirBand}/NIR`} />
              <Stat label="NDVI range" value={`${fmtNumber(canopy.stats.min, 3)} to ${fmtNumber(canopy.stats.max, 3)}`} sub={`${canopy.canopyPixelCount} canopy px, ${canopy.stats.nodataCount} nodata`} />
              <Stat label="Gap fraction" value={`${(canopy.gapFraction * 100).toFixed(1)}%`} sub="valid px below the cover threshold" />
            </div>
            <div role="img" aria-label={`NDVI histogram, 16 bins from -1 to 1, tallest bin ${Math.max(...canopy.histogram.bins)} pixels`} className="flex h-16 items-end gap-px rounded-md border border-zinc-800 bg-zinc-950/60 p-1">
              {canopy.histogram.bins.map((b, i) => {
                const max = Math.max(...canopy.histogram.bins);
                return (
                  <div
                    key={i}
                    title={`NDVI ${(-1 + (i * 2) / 16).toFixed(3)} to ${(-1 + ((i + 1) * 2) / 16).toFixed(3)}: ${b} px`}
                    className="min-w-[2px] flex-1 rounded-t-[1px] bg-emerald-500/80"
                    style={{ height: max > 0 ? Math.max(4, Math.round((b / max) * 100)) : 4 }}
                  />
                );
              })}
            </div>
            <p className="text-xs text-zinc-600">{canopy.crsNote}</p>
          </div>
        ) : null}
      </Panel>
    </div>
  );
}
