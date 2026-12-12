"use client";

// GEO OS Drone Mapping and Photogrammetry app: department F tools with local
// state only (no store). Every capability is deterministic planning math
// served by /api/geoos/drone: lawn-mower flight plans with GSD and altitude
// honesty, pinhole footprint trapezoids, polygon-strip coverage verification,
// ASPRS 2014 anchored GCP plans and battery slicing. Errors surface verbatim,
// never blanked. Honest scope note: no flight-controller uplink; photogrammetry
// processing itself is out of scope.
import { useState, type ReactElement } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { fmtNumber, Panel, Stat } from "./shared-ui";

type LatLon = { lat: number; lon: number };
type XY = { x: number; y: number };

type PlanLine = {
  index: number;
  vM: number;
  u0M: number;
  u1M: number;
  lengthM: number;
  photoCountGeometric: number;
  photoCount: number;
  triggerSpacingM: number;
  photoUsM: number[];
  batteryLeg: number;
  startLatLon: LatLon;
  endLatLon: LatLon;
};

type CoverageGap = { fromVM: number; toVM: number; uncoveredM2: number; nearestLineVM: number | null; cause: string };

type PlanResp = {
  aoi: { vertexCount: number; areaM2: number; areaKm2: number; bbox: { minLat: number; maxLat: number; minLon: number; maxLon: number } };
  camera: { name: string; megapixels: number; preset: string | null; presetNote: string | null };
  altitude: { requestedGsdCm: number; altitudeForRequestedGsdM: number; usedAltitudeM: number; usedGsdCm: number; maxAltitudeM: number; capped: boolean; note: string };
  footprint: { nadirWidthM: number; nadirHeightM: number };
  spacing: { lineSpacingM: number; photoSpacingM: number; plannedTriggerSpacingM: number; plannedForwardOverlapPct: number; marginPhotosPerLine: number };
  lines: PlanLine[];
  totals: {
    flightLines: number;
    waypoints: number;
    photosGeometric: number;
    photos: number;
    lineDistanceM: number;
    connectorDistanceM: number;
    distanceM: number;
    turnCount: number;
    turnTimeMin: number;
    flightTimeMin: number;
    wallTimeMin: number;
    batteries: number;
    swaps: number;
  };
  battery: {
    usableEnduranceMin: number;
    reservePercent: number;
    legs: { leg: number; batteryNumber: number; lineIndexes: number[]; distanceM: number; flightTimeS: number; photos: number; feasible: boolean }[];
    swaps: number;
    wallTimeMin: number;
    feasible: boolean;
    note: string;
  };
  coverage: { coveragePct: number; coveredM2: number; uncoveredM2: number; areaM2: number; method: string; gaps: CoverageGap[] };
  gcp: {
    target: { source: string; horizontal95Cm: number; scaleDenom: number | null };
    recommended: { gcpCount: number; checkpoints: number; spacingM: number; note: string };
    budget: {
      gsdFloorCm: number;
      aerialTriangulationCm: number;
      controlCm: number;
      perAxisRmseCm: number;
      horizontal95Cm: number;
      vertical95Cm: number;
      targetCm: number;
      verdict: string;
      maxGsdForTargetCm: number | null;
    } | null;
    note: string;
  };
  warnings: string[];
  notes: string[];
  viz: { directionDeg: number; ringScanM: XY[]; scanVMinM: number; scanVMaxM: number; footprintWidthM: number; footprintLengthM: number };
};

type FootprintResp = {
  camera: { name: string; megapixels: number };
  altitudeM: number;
  gimbalPitchDeg: number;
  nadir: { widthM: number; heightM: number };
  trapezoid: {
    corners: { xAlong: number; yAcross: number }[];
    nearEdgeAlongM: number;
    farEdgeAlongM: number;
    centerAlongM: number;
    nearEdgeWidthM: number;
    farEdgeWidthM: number;
    alongTrackExtentM: number;
    areaM2: number;
    gsdCenterAcrossCmPx: number;
    gsdCenterAlongCmPx: number;
  };
  gsdNadirCm: number;
  note: string;
};

type GcpResp = {
  areaM2: number;
  classes: { scaleDenom: number; horizontal95Cm: number; rmseHCm: number; vertical95Cm: number; rmseVCm: number }[];
  target: { source: string; horizontal95Cm: number; scaleDenom: number | null };
  recommended: { gcpCount: number; checkpoints: number; spacingM: number; note: string };
  budget: {
    gsdFloorCm: number;
    aerialTriangulationCm: number;
    controlCm: number;
    perAxisRmseCm: number;
    horizontal95Cm: number;
    vertical95Cm: number;
    targetCm: number;
    verdict: string;
    maxGsdForTargetCm: number | null;
  } | null;
  note: string;
};

const TABS = ["plan", "footprint", "gcp"] as const;
type Tab = (typeof TABS)[number];

// Sample AOI: approximate Karachi Port / Keamari harbour waterfront, a
// concave hexagon around the port basins. Approximate planning coordinates,
// not an official boundary.
const KARACHI_PORT_RING: [number, number][] = [
  [66.985, 24.838],
  [67.012, 24.83],
  [67.028, 24.849],
  [67.014, 24.844],
  [67.006, 24.86],
  [66.988, 24.855],
];

function ringToFc(ring: [number, number][]): string {
  return JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", properties: { name: "sample AOI" }, geometry: { type: "Polygon", coordinates: [ring] } }] }, null, 1);
}

// Hand-checkable rectangle: exactly 200 x 150 m in the local meter frame at
// (24.85 N, 67.0 E), built with the same constants as the server lib.
function rectRing(widthM: number, heightM: number): [number, number][] {
  const lat0 = 24.85;
  const lon0 = 67.0;
  const dLat = heightM / 110540;
  const latMid = lat0 + dLat / 2;
  const mPerLon = 111320 * Math.cos((latMid * Math.PI) / 180);
  const dLon = widthM / mPerLon;
  return [
    [lon0, lat0],
    [lon0 + dLon, lat0],
    [lon0 + dLon, lat0 + dLat],
    [lon0, lat0 + dLat],
    [lon0, lat0],
  ];
}

const KARACHI_SAMPLE = ringToFc(KARACHI_PORT_RING);
const RECT_SAMPLE = ringToFc(rectRing(200, 150));

// Published DJI sensor presets (same values as the server lib CAMERA_PRESETS).
const PRESETS = {
  m3e: { label: "DJI Mavic 3E wide (mapping)", sensorWidthMm: 17.3, sensorHeightMm: 12.9, focalLengthMm: 12.29, imageWidthPx: 5280, imageHeightPx: 3956 },
  p1: { label: "DJI Zenmuse P1 (full frame, 24 mm)", sensorWidthMm: 35.9, sensorHeightMm: 24, focalLengthMm: 24, imageWidthPx: 8192, imageHeightPx: 5460 },
};

function ErrorBox({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <div role="alert" aria-live="assertive" className="mt-3 rounded-md border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-200">
      <p className="font-medium">Request failed (verbatim)</p>
      <p className="mt-1 break-words font-mono text-xs text-red-300">{error}</p>
      <Button size="sm" variant="outline" className="mt-2" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

function val(v: number | null | undefined, digits: number, unit: string, nullLabel = "no value"): string {
  if (v === null || v === undefined) return nullLabel;
  return `${fmtNumber(v, digits)}${unit ? ` ${unit}` : ""}`;
}

function NumField({ label, value, onChange, width = "w-24" }: { label: string; value: string; onChange: (v: string) => void; width?: string }) {
  return (
    <label className="flex flex-col gap-1 text-xs text-zinc-400">
      {label}
      <Input className={`h-9 ${width}`} inputMode="decimal" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function DroneApp() {
  const { toast } = useToast();
  const [tab, setTab] = useState<Tab>("plan");
  const [busy, setBusy] = useState(false);

  // AOI state
  const [aoiText, setAoiText] = useState(KARACHI_SAMPLE);
  const [aoiName, setAoiName] = useState("Karachi port sample");

  // camera state
  const [camPreset, setCamPreset] = useState<"m3e" | "p1" | "custom">("m3e");
  const [sensorW, setSensorW] = useState(String(PRESETS.m3e.sensorWidthMm));
  const [sensorH, setSensorH] = useState(String(PRESETS.m3e.sensorHeightMm));
  const [focal, setFocal] = useState(String(PRESETS.m3e.focalLengthMm));
  const [imgW, setImgW] = useState(String(PRESETS.m3e.imageWidthPx));
  const [imgH, setImgH] = useState(String(PRESETS.m3e.imageHeightPx));

  // mission parameters
  const [gsdCm, setGsdCm] = useState("2.5");
  const [fwd, setFwd] = useState("80");
  const [side, setSide] = useState("70");
  const [maxAlt, setMaxAlt] = useState("120");
  const [speed, setSpeed] = useState("6");
  const [wind, setWind] = useState("3");
  const [endurance, setEndurance] = useState("25");
  const [swap, setSwap] = useState("3");
  const [turn, setTurn] = useState("5");
  const [reserve, setReserve] = useState("25");
  const [dir, setDir] = useState("");

  const [plan, setPlan] = useState<PlanResp | null>(null);
  const [planErr, setPlanErr] = useState<string | null>(null);

  // footprint tool state
  const [fpAlt, setFpAlt] = useState("100");
  const [fpPitch, setFpPitch] = useState("30");
  const [fp, setFp] = useState<FootprintResp | null>(null);
  const [fpErr, setFpErr] = useState<string | null>(null);

  // gcp tool state
  const [gArea, setGArea] = useState("30000");
  const [gGsd, setGGsd] = useState("2");
  const [gScale, setGScale] = useState("");
  const [gTarget, setGTarget] = useState("");
  const [gControl, setGControl] = useState("2");
  const [gcp, setGcp] = useState<GcpResp | null>(null);
  const [gcpErr, setGcpErr] = useState<string | null>(null);

  function parseNum(raw: string, label: string): number {
    const v = Number(raw.trim());
    if (!Number.isFinite(v)) {
      throw new Error(`${label} is not a number: "${raw.trim()}"`);
    }
    return v;
  }

  function cameraPayload(): Record<string, unknown> {
    return {
      preset: camPreset === "custom" ? undefined : camPreset,
      sensorWidthMm: parseNum(sensorW, "sensor width"),
      sensorHeightMm: parseNum(sensorH, "sensor height"),
      focalLengthMm: parseNum(focal, "focal length"),
      imageWidthPx: parseNum(imgW, "image width"),
      imageHeightPx: parseNum(imgH, "image height"),
    };
  }

  async function postJson(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    const res = await fetch("/api/geoos/drone", {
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

  function parseAoi(): Record<string, unknown> {
    try {
      const parsed = JSON.parse(aoiText);
      if (!parsed || typeof parsed !== "object") throw new Error("AOI must be a GeoJSON object");
      return parsed as Record<string, unknown>;
    } catch (e) {
      throw new Error(`AOI GeoJSON parse error: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  function applyPreset(p: "m3e" | "p1" | "custom") {
    setCamPreset(p);
    if (p !== "custom") {
      setSensorW(String(PRESETS[p].sensorWidthMm));
      setSensorH(String(PRESETS[p].sensorHeightMm));
      setFocal(String(PRESETS[p].focalLengthMm));
      setImgW(String(PRESETS[p].imageWidthPx));
      setImgH(String(PRESETS[p].imageHeightPx));
    }
  }

  function loadSample(which: "karachi" | "rect") {
    if (which === "karachi") {
      setAoiText(KARACHI_SAMPLE);
      setAoiName("Karachi port sample");
    } else {
      setAoiText(RECT_SAMPLE);
      setAoiName("200 x 150 m rectangle sample");
    }
  }

  function runPlan() {
    setBusy(true);
    setPlanErr(null);
    let payload: Record<string, unknown>;
    try {
      payload = {
        tool: "plan",
        aoi: parseAoi(),
        camera: cameraPayload(),
        gsdCm: parseNum(gsdCm, "GSD"),
        forwardOverlap: parseNum(fwd, "forward overlap"),
        sideOverlap: parseNum(side, "side overlap"),
        speed: parseNum(speed, "speed"),
        windSpeed: parseNum(wind, "wind speed"),
        maxAltitudeM: parseNum(maxAlt, "max altitude"),
        batteryEnduranceMin: parseNum(endurance, "battery endurance"),
        batterySwapMin: parseNum(swap, "battery swap time"),
        turnTimeS: parseNum(turn, "turn time"),
        reservePercent: parseNum(reserve, "reserve"),
        lineDirectionDeg: dir.trim() === "" ? null : parseNum(dir, "line direction"),
      };
    } catch (e) {
      setBusy(false);
      setPlan(null);
      setPlanErr(e instanceof Error ? e.message : String(e));
      return;
    }
    postJson(payload)
      .then((b) => setPlan(b as unknown as PlanResp))
      .catch((e) => {
        setPlan(null);
        setPlanErr(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setBusy(false));
  }

  function runFootprint() {
    setBusy(true);
    setFpErr(null);
    let payload: Record<string, unknown>;
    try {
      payload = { tool: "footprint", camera: cameraPayload(), altitudeM: parseNum(fpAlt, "altitude"), gimbalPitchDeg: parseNum(fpPitch, "gimbal pitch") };
    } catch (e) {
      setBusy(false);
      setFp(null);
      setFpErr(e instanceof Error ? e.message : String(e));
      return;
    }
    postJson(payload)
      .then((b) => setFp(b as unknown as FootprintResp))
      .catch((e) => {
        setFp(null);
        setFpErr(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setBusy(false));
  }

  function runGcp() {
    setBusy(true);
    setGcpErr(null);
    let payload: Record<string, unknown>;
    try {
      payload = {
        tool: "gcp",
        areaM2: parseNum(gArea, "area"),
        gsdCm: parseNum(gGsd, "GSD"),
        targetScaleDenom: gScale.trim() === "" ? undefined : parseNum(gScale, "target scale"),
        targetAccuracyCm: gTarget.trim() === "" ? undefined : parseNum(gTarget, "target accuracy"),
        controlAccuracyCm: parseNum(gControl, "control accuracy"),
      };
    } catch (e) {
      setBusy(false);
      setGcp(null);
      setGcpErr(e instanceof Error ? e.message : String(e));
      return;
    }
    postJson(payload)
      .then((b) => setGcp(b as unknown as GcpResp))
      .catch((e) => {
        setGcp(null);
        setGcpErr(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setBusy(false));
  }

  const megapx = (() => {
    const w = Number(imgW);
    const h = Number(imgH);
    return Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0 ? (w * h) / 1e6 : null;
  })();

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="drone tool tabs">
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

      {tab === "plan" ? (
        <>
          <Panel title="Flight plan from an AOI polygon (deterministic lawn-mower planning)">
            <div className="grid gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="ghost" className="h-7 border border-zinc-800 px-2 text-xs" onClick={() => loadSample("karachi")} aria-label="load Karachi port sample AOI">
                  Sample: Karachi port
                </Button>
                <Button size="sm" variant="ghost" className="h-7 border border-zinc-800 px-2 text-xs" onClick={() => loadSample("rect")} aria-label="load rectangle sample AOI">
                  Sample: 200 x 150 m rectangle
                </Button>
                <span className="text-xs text-zinc-500" aria-live="polite">
                  {aoiName}
                </span>
              </div>
              <Textarea
                aria-label="AOI GeoJSON, Polygon, Feature or FeatureCollection with lon lat coordinates"
                placeholder="Paste GeoJSON Polygon (lon, lat) here"
                className="min-h-32 font-mono text-xs"
                value={aoiText}
                onChange={(e) => setAoiText(e.target.value)}
              />
              <div className="flex flex-wrap gap-2" role="group" aria-label="camera preset">
                {(["m3e", "p1", "custom"] as const).map((p) => (
                  <Button key={p} size="sm" variant={camPreset === p ? "default" : "outline"} onClick={() => applyPreset(p)} aria-label={`camera preset ${p}`}>
                    {p === "m3e" ? "M3E 4/3" : p === "p1" ? "P1 full frame" : "Custom"}
                  </Button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <NumField label="Sensor width mm" value={sensorW} onChange={setSensorW} width="w-20" />
                <NumField label="Sensor height mm" value={sensorH} onChange={setSensorH} width="w-20" />
                <NumField label="Focal length mm" value={focal} onChange={setFocal} width="w-20" />
                <NumField label="Image width px" value={imgW} onChange={setImgW} width="w-24" />
                <NumField label="Image height px" value={imgH} onChange={setImgH} width="w-24" />
                <div className="flex items-end pb-1 text-xs text-zinc-500" aria-label="megapixels">
                  {megapx !== null ? `${fmtNumber(megapx, 2)} MP` : "px fields needed for MP"}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <NumField label="GSD cm/px" value={gsdCm} onChange={setGsdCm} width="w-20" />
                <NumField label="Forward overlap %" value={fwd} onChange={setFwd} width="w-20" />
                <NumField label="Side overlap %" value={side} onChange={setSide} width="w-20" />
                <NumField label="Max altitude m" value={maxAlt} onChange={setMaxAlt} width="w-20" />
                <NumField label="Speed m/s" value={speed} onChange={setSpeed} width="w-16" />
                <NumField label="Wind m/s" value={wind} onChange={setWind} width="w-16" />
                <NumField label="Endurance min" value={endurance} onChange={setEndurance} width="w-16" />
                <NumField label="Swap min" value={swap} onChange={setSwap} width="w-16" />
                <NumField label="Turn s" value={turn} onChange={setTurn} width="w-16" />
                <NumField label="Reserve %" value={reserve} onChange={setReserve} width="w-16" />
                <NumField label="Line direction deg (blank = auto)" value={dir} onChange={setDir} width="w-32" />
                <div className="flex items-end">
                  <Button size="sm" onClick={runPlan} disabled={busy} aria-label="compute flight plan">
                    {busy ? "Computing..." : "Compute plan"}
                  </Button>
                </div>
              </div>
              {planErr ? <ErrorBox error={planErr} onRetry={runPlan} /> : null}
              {!plan && !planErr ? (
                <p className="text-sm text-zinc-500">
                  Paste an AOI (or load a sample), pick a camera preset, set GSD and overlaps, then compute. The plan reports the honest altitude
                  situation: when the requested GSD needs more altitude than the cap, the required altitude is reported instead and the cap value is
                  flown and labeled.
                </p>
              ) : null}
              {plan ? (
                <div className="grid gap-3">
                  {plan.warnings.length > 0 ? (
                    <div role="alert" className="rounded-md border border-amber-800 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
                      <p className="font-medium">Warnings</p>
                      <ul className="mt-1 list-disc pl-4">
                        {plan.warnings.map((w, i) => (
                          <li key={i} className="break-words">
                            {w}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                    <Stat label="AOI area" value={val(plan.aoi.areaKm2, 3, "km2")} sub={`${plan.aoi.vertexCount} vertices`} />
                    <Stat
                      label="Altitude / GSD"
                      value={`${fmtNumber(plan.altitude.usedAltitudeM, 1)} m / ${fmtNumber(plan.altitude.usedGsdCm, 2)} cm/px`}
                      sub={plan.altitude.capped ? "capped, see warning" : `requested ${fmtNumber(plan.altitude.requestedGsdCm, 2)} cm/px`}
                    />
                    <Stat label="Flight lines" value={`${plan.totals.flightLines}`} sub={`spacing ${fmtNumber(plan.spacing.lineSpacingM, 1)} m, dir ${plan.viz.directionDeg} deg`} />
                    <Stat label="Photos" value={`${plan.totals.photos}`} sub={`geometric ${plan.totals.photosGeometric} + ${plan.spacing.marginPhotosPerLine}/line margin`} />
                    <Stat label="Waypoints" value={`${plan.totals.waypoints}`} sub={`trigger ${fmtNumber(plan.spacing.plannedTriggerSpacingM, 2)} m`} />
                    <Stat label="Distance" value={`${fmtNumber(plan.totals.distanceM / 1000, 3)} km`} sub={`lines ${fmtNumber(plan.totals.lineDistanceM / 1000, 2)} + links ${fmtNumber(plan.totals.connectorDistanceM, 0)} m`} />
                    <Stat label="Flight time" value={`${fmtNumber(plan.totals.flightTimeMin, 2)} min`} sub={`turns ${plan.totals.turnCount} x ${fmtNumber(plan.totals.turnTimeMin / Math.max(1, plan.totals.turnCount), 1)} min`} />
                    <Stat label="Wall time" value={`${fmtNumber(plan.totals.wallTimeMin, 2)} min`} sub={`${plan.totals.swaps} battery swaps`} />
                    <Stat label="Batteries" value={`${plan.totals.batteries}`} sub={`usable ${fmtNumber(plan.battery.usableEnduranceMin, 2)} min at ${plan.battery.reservePercent} percent reserve`} />
                    <Stat
                      label="Coverage"
                      value={`${fmtNumber(plan.coverage.coveragePct, 2)}%`}
                      sub={`uncovered ${fmtNumber(plan.coverage.uncoveredM2, 1)} m2 of ${fmtNumber(plan.coverage.areaM2, 0)} m2`}
                    />
                  </div>
                  <CoverageViz plan={plan} />
                  <LinesTable plan={plan} />
                  <div className="grid gap-2 lg:grid-cols-2">
                    <Panel title="Battery mission slicing">
                      <div className="grid gap-2">
                        <p className="text-xs text-zinc-500">{plan.battery.note}</p>
                        <table className="w-full text-xs" aria-label="battery legs">
                          <thead>
                            <tr className="text-left text-zinc-500">
                              <th className="py-1 pr-2">Battery</th>
                              <th className="py-1 pr-2">Lines</th>
                              <th className="py-1 pr-2">Distance m</th>
                              <th className="py-1 pr-2">Flight min</th>
                              <th className="py-1 pr-2">Photos</th>
                              <th className="py-1">Feasible</th>
                            </tr>
                          </thead>
                          <tbody className="text-zinc-300">
                            {plan.battery.legs.map((l) => (
                              <tr key={l.leg} className="border-t border-zinc-800">
                                <td className="py-1 pr-2">{l.batteryNumber}</td>
                                <td className="py-1 pr-2">{l.lineIndexes.length > 0 ? `${Math.min(...l.lineIndexes)} to ${Math.max(...l.lineIndexes)}` : "none"}</td>
                                <td className="py-1 pr-2">{fmtNumber(l.distanceM, 1)}</td>
                                <td className="py-1 pr-2">{fmtNumber(l.flightTimeS / 60, 2)}</td>
                                <td className="py-1 pr-2">{l.photos}</td>
                                <td className={`py-1 ${l.feasible ? "text-emerald-400" : "text-red-400"}`}>{l.feasible ? "yes" : "no"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </Panel>
                    <Panel title="GCP plan (ASPRS 2014 anchored)">
                      <div className="grid gap-2">
                        <div className="grid grid-cols-3 gap-2">
                          <Stat label="Target" value={`${fmtNumber(plan.gcp.target.horizontal95Cm, 2)} cm`} sub={`95 percent horizontal, ${plan.gcp.target.source}`} />
                          <Stat label="GCPs" value={`${plan.gcp.recommended.gcpCount}`} sub={`+ ${plan.gcp.recommended.checkpoints} checkpoints`} />
                          <Stat label="Spacing" value={`${fmtNumber(plan.gcp.recommended.spacingM, 1)} m`} sub="uniform grid heuristic" />
                        </div>
                        {plan.gcp.budget ? (
                          <div className="rounded-md border border-zinc-800 bg-zinc-950/40 p-2 text-xs text-zinc-300">
                            <p>
                              Budget at {fmtNumber(plan.gcp.budget.gsdFloorCm, 2)} cm GSD: sensor floor {fmtNumber(plan.gcp.budget.gsdFloorCm, 2)} cm, aerial
                              triangulation {fmtNumber(plan.gcp.budget.aerialTriangulationCm, 2)} cm, control {fmtNumber(plan.gcp.budget.controlCm, 2)} cm;
                              horizontal 95 percent {fmtNumber(plan.gcp.budget.horizontal95Cm, 2)} cm, vertical 95 percent{" "}
                              {fmtNumber(plan.gcp.budget.vertical95Cm, 2)} cm.
                            </p>
                            <p className={`mt-1 font-medium ${plan.gcp.budget.horizontal95Cm <= plan.gcp.budget.targetCm ? "text-emerald-400" : "text-red-400"}`}>
                              {plan.gcp.budget.verdict}
                            </p>
                          </div>
                        ) : null}
                        <p className="text-xs text-zinc-600">{plan.gcp.recommended.note}</p>
                      </div>
                    </Panel>
                  </div>
                  <div className="grid gap-1">
                    {plan.notes.map((n, i) => (
                      <p key={i} className="text-xs text-zinc-600">
                        {n}
                      </p>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </Panel>
        </>
      ) : null}

      {tab === "footprint" ? (
        <Panel title="Image footprint for any altitude and gimbal pitch (exact pinhole projection)">
          <div className="flex flex-wrap items-end gap-2">
            <NumField label="Altitude m" value={fpAlt} onChange={setFpAlt} width="w-20" />
            <NumField label="Gimbal pitch deg (0 = nadir)" value={fpPitch} onChange={setFpPitch} width="w-28" />
            <Button size="sm" onClick={runFootprint} disabled={busy} aria-label="compute footprint">
              {busy ? "Computing..." : "Compute footprint"}
            </Button>
            <span className="pb-1 text-xs text-zinc-500">camera: {camPreset === "custom" ? "custom fields" : camPreset === "m3e" ? "M3E 4/3" : "P1 full frame"}</span>
          </div>
          {fpErr ? <ErrorBox error={fpErr} onRetry={runFootprint} /> : null}
          {!fp && !fpErr ? (
            <p className="mt-3 text-sm text-zinc-500">
              A tilted frame projects to a trapezoid: the far edge is wider and farther than the near edge, and ground sampling is not uniform. Pitch 0
              degenerates to the nadir rectangle altitude x sensor / focal.
            </p>
          ) : null}
          {fp ? (
            <div className="mt-3 grid gap-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                <Stat label="Nadir rectangle" value={`${fmtNumber(fp.nadir.widthM, 1)} x ${fmtNumber(fp.nadir.heightM, 1)} m`} sub={`GSD ${fmtNumber(fp.gsdNadirCm, 2)} cm/px`} />
                <Stat label="Near edge" value={`${fmtNumber(fp.trapezoid.nearEdgeWidthM, 1)} m wide`} sub={`at ${fmtNumber(fp.trapezoid.nearEdgeAlongM, 1)} m along track`} />
                <Stat label="Far edge" value={`${fmtNumber(fp.trapezoid.farEdgeWidthM, 1)} m wide`} sub={`at ${fmtNumber(fp.trapezoid.farEdgeAlongM, 1)} m along track`} />
                <Stat label="Center reach" value={`${fmtNumber(fp.trapezoid.centerAlongM, 1)} m`} sub={`altitude x tan(pitch)`} />
                <Stat label="Trapezoid area" value={`${fmtNumber(fp.trapezoid.areaM2, 0)} m2`} sub={`extent ${fmtNumber(fp.trapezoid.alongTrackExtentM, 1)} m`} />
                <Stat label="Center GSD across" value={`${fmtNumber(fp.trapezoid.gsdCenterAcrossCmPx, 2)} cm/px`} sub="nadir GSD / cos(pitch)" />
                <Stat label="Center GSD along" value={`${fmtNumber(fp.trapezoid.gsdCenterAlongCmPx, 2)} cm/px`} sub="nadir GSD / cos(pitch) squared" />
              </div>
              <TrapezoidViz fp={fp} />
              <p className="text-xs text-zinc-600">{fp.note}</p>
            </div>
          ) : null}
        </Panel>
      ) : null}

      {tab === "gcp" ? (
        <Panel title="GCP plan against the ASPRS 2014 accuracy classes">
          <div className="flex flex-wrap items-end gap-2">
            <NumField label="Area m2" value={gArea} onChange={setGArea} width="w-28" />
            <NumField label="GSD cm/px" value={gGsd} onChange={setGGsd} width="w-20" />
            <NumField label="Target scale 1:N (blank)" value={gScale} onChange={setGScale} width="w-24" />
            <NumField label="Target accuracy cm (blank)" value={gTarget} onChange={setGTarget} width="w-28" />
            <NumField label="Control accuracy cm" value={gControl} onChange={setGControl} width="w-20" />
            <Button size="sm" onClick={runGcp} disabled={busy} aria-label="compute GCP plan">
              {busy ? "Computing..." : "Compute GCP plan"}
            </Button>
          </div>
          {gcpErr ? <ErrorBox error={gcpErr} onRetry={runGcp} /> : null}
          {gcp ? (
            <div className="mt-3 grid gap-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Stat label="Target" value={`${fmtNumber(gcp.target.horizontal95Cm, 2)} cm`} sub={`source: ${gcp.target.source}`} />
                <Stat label="GCPs" value={`${gcp.recommended.gcpCount}`} sub={`+ ${gcp.recommended.checkpoints} checkpoints`} />
                <Stat label="Spacing" value={`${fmtNumber(gcp.recommended.spacingM, 1)} m`} sub="uniform grid heuristic" />
                <Stat
                  label="Budget 95 percent"
                  value={gcp.budget ? `${fmtNumber(gcp.budget.horizontal95Cm, 2)} cm` : "needs GSD"}
                  sub={gcp.budget ? `vertical ${fmtNumber(gcp.budget.vertical95Cm, 2)} cm` : "pass gsdCm for the budget"}
                />
              </div>
              <table className="w-full text-xs" aria-label="ASPRS accuracy classes">
                <thead>
                  <tr className="text-left text-zinc-500">
                    <th className="py-1 pr-2">Map scale</th>
                    <th className="py-1 pr-2">Horizontal 95% cm</th>
                    <th className="py-1 pr-2">RMSE_h cm</th>
                    <th className="py-1 pr-2">Vertical 95% cm</th>
                    <th className="py-1">RMSE_v cm</th>
                  </tr>
                </thead>
                <tbody className="text-zinc-300">
                  {gcp.classes.map((c) => (
                    <tr key={c.scaleDenom} className={`border-t border-zinc-800 ${gcp.target.horizontal95Cm === c.horizontal95Cm ? "text-emerald-300" : ""}`}>
                      <td className="py-1 pr-2">1:{c.scaleDenom}</td>
                      <td className="py-1 pr-2">{fmtNumber(c.horizontal95Cm, 2)}</td>
                      <td className="py-1 pr-2">{fmtNumber(c.rmseHCm, 3)}</td>
                      <td className="py-1 pr-2">{fmtNumber(c.vertical95Cm, 2)}</td>
                      <td className="py-1">{fmtNumber(c.rmseVCm, 3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {gcp.budget ? (
                <div className="rounded-md border border-zinc-800 bg-zinc-950/40 p-2 text-xs text-zinc-300">
                  <p>
                    Per-axis components: sensor floor {fmtNumber(gcp.budget.gsdFloorCm, 2)} cm (1 x GSD), aerial triangulation{" "}
                    {fmtNumber(gcp.budget.aerialTriangulationCm, 2)} cm (1.5 x GSD), control {fmtNumber(gcp.budget.controlCm, 2)} cm. Per-axis RMSE{" "}
                    {fmtNumber(gcp.budget.perAxisRmseCm, 3)} cm.
                  </p>
                  <p className={`mt-1 font-medium ${gcp.budget.horizontal95Cm <= gcp.budget.targetCm ? "text-emerald-400" : "text-red-400"}`}>{gcp.budget.verdict}</p>
                </div>
              ) : null}
              <p className="text-xs text-zinc-600">{gcp.note}</p>
            </div>
          ) : (
            <p className="mt-3 text-sm text-zinc-500">
              Classes anchor the classic surveying rule horizontal 95 percent accuracy = map scale denominator / 96 (12.5 cm at 1:1200 through 100 cm at
              1:9600); RMSE columns use the ASPRS 2014 factors (1.7308 horizontal, 1.96 vertical).
            </p>
          )}
        </Panel>
      ) : null}

      <p className="text-xs text-zinc-600">
        Honest scope: this app plans missions and verifies geometry on paper. There is no flight-controller uplink and no photogrammetry processing
        (feature matching, dense point clouds, orthomosaics) here.
      </p>
    </div>
  );
}

function CoverageViz({ plan }: { plan: PlanResp }) {
  const { ringScanM, scanVMinM, scanVMaxM, footprintWidthM, footprintLengthM } = plan.viz;
  const lines = plan.lines;
  if (lines.length === 0) return null;
  let uMin = Infinity;
  let uMax = -Infinity;
  for (const l of lines) {
    uMin = Math.min(uMin, l.u0M, l.u1M);
    uMax = Math.max(uMax, l.u0M, l.u1M);
  }
  const pad = 10;
  const u0 = uMin - footprintLengthM / 2 - pad;
  const u1 = uMax + footprintLengthM / 2 + pad;
  const v0 = scanVMinM - footprintWidthM / 2 - pad;
  const v1 = scanVMaxM + footprintWidthM / 2 + pad;
  const W = 340;
  const H = 240;
  const sx = (u: number) => ((u - u0) / (u1 - u0)) * (W - 20) + 10;
  const sy = (v: number) => ((v1 - v) / (v1 - v0)) * (H - 20) + 10;
  const maxPhotos = 400;
  const maxStrips = 160;
  const photoRects: ReactElement[] = [];
  let drawn = 0;
  for (const l of lines) {
    if (drawn >= maxPhotos) break;
    for (const u of l.photoUsM ?? []) {
      if (drawn >= maxPhotos) break;
      photoRects.push(
        <rect
          key={`ph${l.index}-${drawn}`}
          x={sx(u - footprintLengthM / 2)}
          y={sy(l.vM + footprintWidthM / 2)}
          width={Math.max(1, ((footprintLengthM / (u1 - u0)) * (W - 20)))}
          height={Math.max(1, ((footprintWidthM / (v1 - v0)) * (H - 20)))}
          fill="#38bdf8"
          fillOpacity={0.18}
          stroke="#38bdf8"
          strokeOpacity={0.35}
          strokeWidth={0.4}
        />
      );
      drawn++;
    }
  }
  const label = `coverage map: ${plan.totals.flightLines} flight lines, ${plan.totals.photos} photo footprints (${drawn} drawn), coverage ${fmtNumber(plan.coverage.coveragePct, 2)} percent, uncovered ${fmtNumber(plan.coverage.uncoveredM2, 1)} m2, line direction ${plan.viz.directionDeg} degrees`;
  return (
    <div className="grid gap-1">
      <svg role="img" aria-label={label} viewBox={`0 0 ${W} ${H}`} className="w-full max-w-2xl rounded-md border border-zinc-800 bg-zinc-950/60">
        {plan.coverage.gaps.slice(0, 40).map((g, i) => (
          <rect
            key={`gap${i}`}
            x={sx(u0 + 1)}
            y={sy(g.toVM)}
            width={(W - 20) - 2}
            height={Math.max(1, sy(g.fromVM) - sy(g.toVM))}
            fill="#ef4444"
            fillOpacity={0.35}
          />
        ))}
        {lines.slice(0, maxStrips).map((l) => (
          <rect
            key={`st${l.index}`}
            x={sx(Math.min(l.u0M, l.u1M) - footprintLengthM / 2)}
            y={sy(l.vM + footprintWidthM / 2)}
            width={Math.max(1, ((l.lengthM + footprintLengthM) / (u1 - u0)) * (W - 20))}
            height={Math.max(1, ((footprintWidthM / (v1 - v0)) * (H - 20)))}
            fill="#10b981"
            fillOpacity={0.07}
          />
        ))}
        {lines.slice(0, maxStrips).map((l) => (
          <line
            key={`ln${l.index}`}
            x1={sx(l.u0M)}
            y1={sy(l.vM)}
            x2={sx(l.u1M)}
            y2={sy(l.vM)}
            stroke="#7dd3fc"
            strokeWidth={0.8}
          />
        ))}
        {photoRects}
        <polygon
          points={ringScanM.map((p) => `${sx(p.x)},${sy(p.y)}`).join(" ")}
          fill="none"
          stroke="#a1a1aa"
          strokeWidth={1.5}
        />
      </svg>
      <p className="text-xs text-zinc-500">
        Scan-frame view: grey outline is the AOI, blue lines are flight lines with photo footprints as translucent rectangles, green tint is the
        per-line strip, red bands are verified uncovered slabs. {drawn} of {plan.totals.photos} photo footprints drawn (capped for rendering).
      </p>
    </div>
  );
}

function LinesTable({ plan }: { plan: PlanResp }) {
  const cap = 40;
  const rows = plan.lines.slice(0, cap);
  return (
    <div className="grid gap-1">
      <table className="w-full text-xs" aria-label="flight lines">
        <thead>
          <tr className="text-left text-zinc-500">
            <th className="py-1 pr-2">Line</th>
            <th className="py-1 pr-2">Across v m</th>
            <th className="py-1 pr-2">Length m</th>
            <th className="py-1 pr-2">Photos</th>
            <th className="py-1 pr-2">Trigger m</th>
            <th className="py-1 pr-2">Battery</th>
            <th className="py-1 pr-2">Start lat,lon</th>
            <th className="py-1">End lat,lon</th>
          </tr>
        </thead>
        <tbody className="text-zinc-300">
          {rows.map((l) => (
            <tr key={l.index} className="border-t border-zinc-800">
              <td className="py-1 pr-2">{l.index}</td>
              <td className="py-1 pr-2">{fmtNumber(l.vM, 1)}</td>
              <td className="py-1 pr-2">{fmtNumber(l.lengthM, 1)}</td>
              <td className="py-1 pr-2">{l.photoCount}</td>
              <td className="py-1 pr-2">{fmtNumber(l.triggerSpacingM, 2)}</td>
              <td className="py-1 pr-2">{l.batteryLeg >= 0 ? l.batteryLeg + 1 : "-"}</td>
              <td className="py-1 pr-2 font-mono">
                {l.startLatLon.lat.toFixed(4)}, {l.startLatLon.lon.toFixed(4)}
              </td>
              <td className="py-1 font-mono">
                {l.endLatLon.lat.toFixed(4)}, {l.endLatLon.lon.toFixed(4)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {plan.lines.length > cap ? <p className="text-xs text-zinc-500">showing {cap} of {plan.lines.length} lines</p> : null}
    </div>
  );
}

function TrapezoidViz({ fp }: { fp: FootprintResp }) {
  const t = fp.trapezoid;
  const xs = t.corners.map((c) => c.xAlong);
  const ys = t.corners.map((c) => c.yAcross);
  const minX = Math.min(...xs, -10);
  const maxX = Math.max(...xs, 10);
  const minY = Math.min(...ys, -10);
  const maxY = Math.max(...ys, 10);
  const W = 340;
  const H = 180;
  const sx = (x: number) => ((x - minX) / (maxX - minX)) * (W - 20) + 10;
  const sy = (y: number) => ((maxY - y) / (maxY - minY)) * (H - 20) + 10;
  return (
    <svg
      role="img"
      aria-label={`trapezoid footprint at ${fmtNumber(fp.altitudeM, 0)} m altitude and ${fmtNumber(fp.gimbalPitchDeg, 0)} degree pitch, near edge ${fmtNumber(t.nearEdgeWidthM, 1)} m, far edge ${fmtNumber(t.farEdgeWidthM, 1)} m, area ${fmtNumber(t.areaM2, 0)} m2`}
      viewBox={`0 0 ${W} ${H}`}
      className="w-full max-w-xl rounded-md border border-zinc-800 bg-zinc-950/60"
    >
      <polygon points={t.corners.map((c) => `${sx(c.xAlong)},${sy(c.yAcross)}`).join(" ")} fill="#38bdf8" fillOpacity={0.2} stroke="#7dd3fc" strokeWidth={1} />
      <line x1={sx(minX + 2)} y1={sy(0)} x2={sx(maxX - 2)} y2={sy(0)} stroke="#52525b" strokeDasharray="3 3" strokeWidth={0.7} />
      <circle cx={sx(0)} cy={sy(0)} r={3} fill="#f59e0b" />
      <text x={sx(0) + 6} y={sy(0) - 5} fontSize={9} fill="#fbbf24">
        below camera
      </text>
    </svg>
  );
}
