"use client";

// GEO OS Analysis app: buffer, summarize by area, select by location, nearest
// feature, missing line, area and perimeter, and spot elevation. All results
// can be saved as map layers or exported. Geodesic math via turf; elevation
// via the Open-Meteo Copernicus DEM GLO-90 service through the platform API.
import { useEffect, useMemo, useState } from "react";
import length from "@turf/length";
import area from "@turf/area";
import buffer from "@turf/buffer";
import bearing from "@turf/bearing";
import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useGeoOs, layerKey } from "./store";
import { bearingLabel, copyText, downloadText, formatArea, formatDistance, Panel } from "./shared-ui";
import type { Fc } from "./types";

type ToolId = "buffer" | "summarize" | "select" | "nearest" | "missingline" | "areaperimeter" | "elevation";

type Row = Record<string, string | number>;

export function AnalysisApp() {
  const { toast } = useToast();
  const layers = useGeoOs((s) => s.layers);
  const [tool, setTool] = useState<ToolId>("buffer");
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<{ title: string; rows: Row[]; note?: string } | null>(null);
  const [lastFc, setLastFc] = useState<Fc | null>(null);
  const [captureA, setCaptureA] = useState<null | "a" | "b" | "center" | "nearest">(null);

  // buffer
  const [bufLayer, setBufLayer] = useState("");
  const [bufRadius, setBufRadius] = useState("5");
  const [bufUnit, setBufUnit] = useState<"km" | "m" | "mi">("km");
  // summarize
  const [polyLayer, setPolyLayer] = useState("");
  const [pointLayer, setPointLayer] = useState("");
  const [statCol, setStatCol] = useState("");
  // select
  const [selLayer, setSelLayer] = useState("");
  const [selMode, setSelMode] = useState<"within" | "inside">("within");
  const [selCenter, setSelCenter] = useState<{ lat: number; lon: number } | null>(null);
  const [selRadius, setSelRadius] = useState("10");
  // nearest
  const [nearPoint, setNearPoint] = useState<{ lat: number; lon: number } | null>(null);
  const [nearLayer, setNearLayer] = useState("");
  const [nearK, setNearK] = useState("3");
  // missing line
  const [mlA, setMlA] = useState<{ lat: number; lon: number } | null>(null);
  const [mlB, setMlB] = useState<{ lat: number; lon: number } | null>(null);
  const [mlLat, setMlLat] = useState("");
  const [mlLon, setMlLon] = useState("");
  // area/perimeter
  const [apLayer, setApLayer] = useState("");
  const [apUnit, setApUnit] = useState<"m" | "km" | "ft" | "mi">("km");
  // elevation
  const [elLat, setElLat] = useState("");
  const [elLon, setElLon] = useState("");
  const [elLineLayer, setElLineLayer] = useState("");
  const [elStepKm, setElStepKm] = useState("5");

  useEffect(() => {
    // first selectable layer becomes the default for each picker
    const first = layers[0]?.key ?? "";
    setBufLayer((v) => v || first);
    setPolyLayer((v) => v || first);
    setPointLayer((v) => v || first);
    setSelLayer((v) => v || first);
    setNearLayer((v) => v || first);
    setApLayer((v) => v || first);
    setElLineLayer((v) => v || first);
  }, [layers]);

  // click capture routing
  useEffect(() => {
    const st = useGeoOs.getState();
    if (!st.captureClicks) return;
    const unsub = useGeoOs.subscribe((s) => {
      if (s.lastClick && captureA) {
        const p = { lat: s.lastClick.lat, lon: s.lastClick.lon };
        if (captureA === "a") setMlA(p);
        else if (captureA === "b") setMlB(p);
        else if (captureA === "center") setSelCenter(p);
        else if (captureA === "nearest") setNearPoint(p);
        setCaptureA(null);
        useGeoOs.setState({ lastClick: null });
      }
    });
    return unsub;
  }, [captureA]);

  function fcOf(key: string): { name: string; fc: Fc } | null {
    const l = layers.find((x) => x.key === key);
    if (!l?.fc || !l.fc.features.length) return null;
    return { name: l.name, fc: l.fc };
  }

  function saveAsLayer(fc: Fc, name: string, color = "#a78bfa") {
    useGeoOs.getState().addLayer({ key: layerKey(), name, kind: "result", color, visible: true, fc });
    toast({ title: "Result layer added to map", description: name });
  }

  function numericCols(fc: Fc): string[] {
    const cols = new Set<string>();
    for (const f of fc.features) {
      for (const [k, v] of Object.entries((f.properties ?? {}) as Record<string, unknown>)) {
        if (v !== null && v !== "" && !Number.isNaN(parseFloat(String(v)))) cols.add(k);
      }
    }
    return [...cols].slice(0, 20);
  }

  async function runBuffer() {
    const src = fcOf(bufLayer);
    if (!src) return toast({ title: "Pick a layer with features first", variant: "destructive" });
    const r = parseFloat(bufRadius);
    if (Number.isNaN(r) || r <= 0) return toast({ title: "Radius must be a positive number", variant: "destructive" });
    const meters = bufUnit === "km" ? r * 1000 : bufUnit === "mi" ? r * 1609.344 : r;
    const features = src.fc.features.slice(0, 300);
    const out: Fc = { type: "FeatureCollection", features: [] };
    const rows: Row[] = [];
    let failed = 0;
    for (const f of features) {
      try {
        // turf buffers in kilometers by default; convert explicitly and record it
        const b = buffer(f as never, meters / 1000, { units: "kilometers" });
        if (b) {
          out.features.push({ ...(b as unknown as Fc["features"][number]), properties: { ...((f.properties ?? {}) as Record<string, unknown>), bufferMeters: meters } });
          rows.push({ feature: String((f.properties as Record<string, unknown>)?.name ?? f.geometry?.type ?? "feature"), bufferMeters: meters, resultType: "Polygon" });
        }
      } catch {
        failed++;
      }
    }
    if (!out.features.length) return toast({ title: "Buffer produced no features", description: "geometry may be unsupported", variant: "destructive" });
    setResults({ title: `Buffer: ${out.features.length} zones at ${r} ${bufUnit}${failed ? `, ${failed} features failed` : ""}`, rows });
    setLastFc(out);
    saveAsLayer(out, `Buffer ${r}${bufUnit} of ${src.name}`);
    toast({
      title: "Buffer complete",
      description: `${out.features.length} zones generated. Honest note: computed on the sphere (geodesic approximation); cap/join/side options and dissolve are documented gaps (A-038). Parameters recorded in output properties.`,
    });
    if (failed) toast({ title: `${failed} features failed buffering`, description: "they were skipped; others remain valid", variant: "destructive" });
  }

  function runSummarize() {
    const polys = fcOf(polyLayer);
    const pts = fcOf(pointLayer);
    if (!polys || !pts) return toast({ title: "Pick a polygon source and a point source", variant: "destructive" });
    const polyFeatures = polys.fc.features.filter((f) => f.geometry?.type === "Polygon" || f.geometry?.type === "MultiPolygon").slice(0, 500);
    if (!polyFeatures.length) return toast({ title: "The polygon source has no polygons", variant: "destructive" });
    const rows: Row[] = [];
    let outside = 0;
    for (const pf of polyFeatures) {
      const p = (pf.properties ?? {}) as Record<string, unknown>;
      let count = 0;
      const vals: number[] = [];
      for (const pt of pts.fc.features) {
        const c = pt.geometry?.coordinates;
        if (Array.isArray(c) && typeof c[0] === "number") {
          try {
            if (booleanPointInPolygon([c[0], c[1]] as [number, number], pf as never)) {
              count++;
              if (statCol) {
                const v = parseFloat(String((pt.properties as Record<string, unknown>)?.[statCol]));
                if (!Number.isNaN(v)) vals.push(v);
              }
            }
          } catch {
            // malformed polygon: skip
          }
        }
      }
      const row: Row = { polygon: String(p.name ?? p.NAME ?? p.title ?? "polygon"), pointsInside: count };
      if (statCol && vals.length) {
        const sum = vals.reduce((a, b) => a + b, 0);
        row.sum = Number(sum.toFixed(3));
        row.mean = Number((sum / vals.length).toFixed(3));
        row.min = Math.min(...vals);
        row.max = Math.max(...vals);
      }
      rows.push(row);
    }
    for (const pt of pts.fc.features) {
      const c = pt.geometry?.coordinates;
      if (Array.isArray(c) && typeof c[0] === "number") {
        const inside = polyFeatures.some((pf) => {
          try {
            return booleanPointInPolygon([c[0], c[1]] as [number, number], pf as never);
          } catch {
            return false;
          }
        });
        if (!inside) outside++;
      }
    }
    setResults({ title: `Summarize by area: ${rows.length} polygons, ${outside} points outside any polygon`, rows, note: "count/sum/mean/min/max per zone; weighted statistics are a documented gap (A-054)" });
  }

  function runSelect() {
    const src = fcOf(selLayer);
    if (!src) return toast({ title: "Pick a layer to select from", variant: "destructive" });
    let selected: Fc["features"];
    let note = "";
    if (selMode === "within") {
      const r = parseFloat(selRadius);
      if (Number.isNaN(r) || r <= 0) return toast({ title: "Radius must be a positive number", variant: "destructive" });
      if (!selCenter) return toast({ title: "Set a center point (capture from map or type coordinates)", variant: "destructive" });
      const center = { type: "Feature", geometry: { type: "Point", coordinates: [selCenter.lon, selCenter.lat] }, properties: {} };
      const zone = buffer(center as never, r, { units: "kilometers" });
      if (!zone) return toast({ title: "Could not build the radius zone", variant: "destructive" });
      selected = [];
      for (const f of src.fc.features) {
        const c = f.geometry?.coordinates;
        if (Array.isArray(c) && typeof c[0] === "number") {
          if (booleanPointInPolygon([c[0], c[1]] as [number, number], zone as never)) selected.push(f);
        }
      }
      note = `within ${r} km of ${selCenter.lat.toFixed(4)}, ${selCenter.lon.toFixed(4)}`;
    } else {
      const polys = src.fc.features.filter((f) => f.geometry?.type === "Polygon" || f.geometry?.type === "MultiPolygon");
      const target = polys.length ? polys : fcOf(selLayer)?.fc.features ?? [];
      if (!target.length) return toast({ title: "Nothing to select inside", variant: "destructive" });
      if (!selCenter) return toast({ title: "Set a point to test containment", variant: "destructive" });
      selected = [];
      for (const f of target) {
        try {
          if (booleanPointInPolygon([selCenter.lon, selCenter.lat], f as never)) selected.push(f);
        } catch {
          // skip malformed
        }
      }
      note = `polygons containing ${selCenter.lat.toFixed(4)}, ${selCenter.lon.toFixed(4)}`;
    }
    const out: Fc = { type: "FeatureCollection", features: selected };
    setResults({ title: `Select by location: ${selected.length} features (${note})`, rows: selected.slice(0, 100).map((f, i) => ({ row: i + 1, feature: String((f.properties as Record<string, unknown>)?.name ?? f.geometry?.type ?? "feature") })) });
    if (selected.length) setLastFc(out);
    toast({ title: `${selected.length} features selected`, description: selected.length ? "Result can be saved as a layer" : "Try a larger radius", variant: selected.length ? "default" : "destructive" });
  }

  function runNearest() {
    const src = fcOf(nearLayer);
    if (!src) return toast({ title: "Pick a target layer with features", variant: "destructive" });
    const p = nearPoint ?? (mlLat && mlLon ? { lat: parseFloat(mlLat), lon: parseFloat(mlLon) } : null);
    if (!p || Number.isNaN(p.lat) || Number.isNaN(p.lon)) return toast({ title: "Set an origin point", variant: "destructive" });
    const k = Math.max(1, Math.min(10, parseInt(nearK, 10) || 3));
    const scored: { f: Fc["features"][number]; distM: number; brg: number }[] = [];
    const origin: [number, number] = [p.lon, p.lat];
    for (const f of src.fc.features.slice(0, 2000)) {
      const c = f.geometry?.coordinates;
      const pt = pointOf(c);
      if (!pt) continue;
      const line = { type: "Feature", geometry: { type: "LineString", coordinates: [origin, pt] }, properties: {} };
      const distM = length(line as never, { units: "kilometers" }) * 1000;
      const brg = bearing(origin, pt as [number, number]);
      scored.push({ f, distM, brg });
    }
    scored.sort((a, b) => a.distM - b.distM);
    const rows: Row[] = scored.slice(0, k).map((s, i) => ({
      rank: i + 1,
      feature: String((s.f.properties as Record<string, unknown>)?.name ?? s.f.geometry?.type ?? "feature"),
      distanceM: Number(s.distM.toFixed(2)),
      bearing: bearingLabel(s.brg),
    }));
    if (!rows.length) return toast({ title: "No target features had usable coordinates", variant: "destructive" });
    setResults({ title: `Nearest ${k} feature(s) in ${fcOf(nearLayer)?.name} from ${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}`, rows, note: "distances are geodesic; batch runs are capped at 2000 features (A-053)" });
  }

  function runMissingLine() {
    const a = mlA ?? (mlLat && mlLon ? { lat: parseFloat(mlLat), lon: parseFloat(mlLon) } : null);
    if (!a || Number.isNaN(a.lat)) return toast({ title: "Set point A (capture from map or type coordinates)", variant: "destructive" });
    if (!mlB) return toast({ title: "Set point B (capture from map)", variant: "destructive" });
    const from: [number, number] = [a.lon, a.lat];
    const to: [number, number] = [mlB.lon, mlB.lat];
    const distM = length({ type: "Feature", geometry: { type: "LineString", coordinates: [from, to] }, properties: {} } as never, { units: "kilometers" }) * 1000;
    const fwd = bearing(from, to);
    const back = bearing(to, from);
    setResults({
      title: "Missing line (total station routine)",
      rows: [
        { quantity: "horizontal distance", value: formatDistance(distM, "m") },
        { quantity: "forward bearing A to B", value: bearingLabel(fwd) },
        { quantity: "back bearing B to A", value: bearingLabel(back) },
      ],
      note: "coordinates used: A = " + `${a.lat.toFixed(6)}, ${a.lon.toFixed(6)}` + "; B = " + `${mlB.lat.toFixed(6)}, ${mlB.lon.toFixed(6)} (WGS84)`,
    });
  }

  function runAreaPerimeter() {
    const src = fcOf(apLayer);
    if (!src) return toast({ title: "Pick a layer", variant: "destructive" });
    const polys = src.fc.features.filter((f) => f.geometry?.type === "Polygon" || f.geometry?.type === "MultiPolygon").slice(0, 100);
    if (!polys.length) return toast({ title: "The layer has no polygons", variant: "destructive" });
    const rows: Row[] = [];
    for (const f of polys) {
      const m2 = area(f as never);
      const perimM = length(f as never, { units: "kilometers" }) * 1000;
      rows.push({
        polygon: String((f.properties as Record<string, unknown>)?.name ?? "polygon"),
        area: formatArea(m2, apUnit),
        hectares: (m2 / 10000).toFixed(2),
        acres: (m2 / 4046.8564224).toFixed(2),
        perimeter: formatDistance(perimM, apUnit),
        vertices: JSON.stringify(f.geometry?.coordinates).match(/,/g)?.length ?? 0,
      });
    }
    setResults({ title: `Area and perimeter: ${rows.length} polygon(s)`, rows, note: "acreage and hectares included; arc/curve segments are a documented gap (B-008)" });
  }

  async function runElevation() {
    setBusy(true);
    try {
      if (elLineLayer) {
        const src = fcOf(elLineLayer);
        const line = src?.fc.features.find((f) => f.geometry?.type === "LineString" || f.geometry?.type === "MultiLineString");
        if (line) {
          const step = Math.max(0.5, parseFloat(elStepKm) || 5);
          const coords: [number, number][] = [];
          const walk = (c: unknown) => {
            if (Array.isArray(c) && typeof c[0] === "number" && typeof c[1] === "number") coords.push([c[0] as number, c[1] as number]);
            else if (Array.isArray(c)) c.forEach(walk);
          };
          walk(line.geometry?.coordinates);
          const totalKm = length({ type: "Feature", geometry: { type: "LineString", coordinates: coords }, properties: {} } as never, { units: "kilometers" });
          const n = Math.max(2, Math.min(60, Math.ceil(totalKm / step) + 1));
          const rows: Row[] = [];
          for (let i = 0; i < n; i++) {
            const t = i / (n - 1);
            const idx = Math.min(coords.length - 1, Math.round(t * (coords.length - 1)));
            const [lon, lat] = coords[idx];
            const res = await fetch(`/api/geoos/elevation?lat=${lat}&lon=${lon}`);
            const body = await res.json();
            rows.push({ sample: `#${i + 1}`, lat: lat.toFixed(5), lon: lon.toFixed(5), elevationM: res.ok ? body.elevationM : `error: ${body.error}` });
          }
          setResults({ title: `Spot elevation along line: ${n} samples over ${totalKm.toFixed(1)} km`, rows, note: "source: Copernicus DEM GLO-90 via Open-Meteo; TIN/grid/point surface sources are documented gaps (C-018)" });
          return;
        }
      }
      const lat = parseFloat(elLat);
      const lon = parseFloat(elLon);
      if (Number.isNaN(lat) || Number.isNaN(lon)) return toast({ title: "Enter a numeric latitude and longitude", variant: "destructive" });
      const res = await fetch(`/api/geoos/elevation?lat=${lat}&lon=${lon}`);
      const body = await res.json();
      if (!res.ok) return toast({ title: `Elevation failed (HTTP ${res.status})`, description: body.error, variant: "destructive" });
      const slope = await estimateSlope(lat, lon);
      setResults({
        title: `Spot elevation at ${lat}, ${lon}`,
        rows: [
          { quantity: "elevation", value: `${body.elevationM} m` },
          { quantity: "approximate max slope within 200 m", value: slope !== null ? `${slope.toFixed(2)} deg (estimate from offset samples)` : "unavailable" },
          { quantity: "source", value: body.source },
        ],
        note: "surface source is the Copernicus DEM GLO-90 service, not TIN/grid/point sets; snapping to survey points is a documented gap (C-018)",
      });
    } finally {
      setBusy(false);
    }
  }

  async function estimateSlope(lat: number, lon: number): Promise<number | null> {
    const offsets: [number, number][] = [[0, 0], [0.0009, 0], [0, 0.0009], [-0.0009, 0], [0, -0.0009]];
    const vals: number[] = [];
    for (const [dlon, dlat] of offsets) {
      try {
        const res = await fetch(`/api/geoos/elevation?lat=${lat + dlat}&lon=${lon + dlon}`);
        const body = await res.json();
        if (res.ok) vals.push(body.elevationM);
      } catch {
        // ignore individual failures
      }
    }
    if (vals.length < 2) return null;
    const maxDrop = Math.max(...vals) - Math.min(...vals);
    return (Math.atan2(maxDrop, 200) * 180) / Math.PI;
  }

  const layerOptions = layers.map((l) => ({ key: l.key, label: `${l.name} (${l.kind})` }));
  const captureHint = captureA
    ? "click the map to capture the point (switch to the Map app)"
    : "or capture a point by clicking the map";

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2">
        {([
          ["buffer", "Buffer"], ["summarize", "Summarize by area"], ["select", "Select by location"], ["nearest", "Nearest feature"],
          ["missingline", "Missing line"], ["areaperimeter", "Area and perimeter"], ["elevation", "Spot elevation"],
        ] as [ToolId, string][]).map(([id, label]) => (
          <Button key={id} size="sm" variant={tool === id ? "default" : "outline"} onClick={() => { setTool(id); setResults(null); }}>
            {label}
          </Button>
        ))}
      </div>

      <Panel title={TOOL_TITLES[tool]}>
        {tool === "buffer" ? (
          <div className="flex flex-wrap items-end gap-3">
            <Pick label="Source layer" value={bufLayer} onChange={setBufLayer} options={layerOptions} />
            <label className="grid gap-1 text-xs text-zinc-400">Radius<Input className="h-9 w-28" value={bufRadius} onChange={(e) => setBufRadius(e.target.value)} inputMode="decimal" aria-label="buffer radius" /></label>
            <Select value={bufUnit} onValueChange={(v) => setBufUnit(v as typeof bufUnit)}>
              <SelectTrigger className="h-9 w-[110px]" aria-label="buffer unit"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="m">meters</SelectItem><SelectItem value="km">kilometers</SelectItem><SelectItem value="mi">miles</SelectItem></SelectContent>
            </Select>
            <Button size="sm" onClick={runBuffer}>Generate buffer</Button>
          </div>
        ) : null}

        {tool === "summarize" ? (
          <div className="flex flex-wrap items-end gap-3">
            <Pick label="Polygon source" value={polyLayer} onChange={setPolyLayer} options={layerOptions} />
            <Pick label="Point source" value={pointLayer} onChange={setPointLayer} options={layerOptions} />
            <label className="grid gap-1 text-xs text-zinc-400">
              Numeric column (optional)
              <Input className="h-9 w-44" value={statCol} onChange={(e) => setStatCol(e.target.value)} placeholder="e.g. value" aria-label="numeric column" />
            </label>
            <Button size="sm" onClick={runSummarize}>Summarize</Button>
          </div>
        ) : null}

        {tool === "select" ? (
          <div className="grid gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <Pick label="Layer to select from" value={selLayer} onChange={setSelLayer} options={layerOptions} />
              <Select value={selMode} onValueChange={(v) => setSelMode(v as typeof selMode)}>
                <SelectTrigger className="h-9 w-[180px]" aria-label="selection mode"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="within">features within radius</SelectItem><SelectItem value="inside">polygons containing point</SelectItem></SelectContent>
              </Select>
              <label className="grid gap-1 text-xs text-zinc-400">Radius km<Input className="h-9 w-24" value={selRadius} onChange={(e) => setSelRadius(e.target.value)} inputMode="decimal" aria-label="selection radius" /></label>
              <Button size="sm" variant="outline" onClick={() => { setCaptureA("center"); useGeoOs.getState().setCaptureClicks(true); useGeoOs.getState().setApp("map"); }}>
                Capture center from map
              </Button>
              <Button size="sm" onClick={runSelect}>Run selection</Button>
            </div>
            <div className="flex flex-wrap items-end gap-3 text-xs text-zinc-500">
              <span>center: {selCenter ? `${selCenter.lat.toFixed(5)}, ${selCenter.lon.toFixed(5)}` : captureHint}</span>
              <label className="grid gap-1 text-xs text-zinc-400">lat
                <Input className="h-8 w-32" value={mlLat} onChange={(e) => setMlLat(e.target.value)} aria-label="center latitude override" />
              </label>
              <label className="grid gap-1 text-xs text-zinc-400">lon
                <Input className="h-8 w-32" value={mlLon} onChange={(e) => setMlLon(e.target.value)} aria-label="center longitude override" />
              </label>
            </div>
          </div>
        ) : null}

        {tool === "nearest" ? (
          <div className="flex flex-wrap items-end gap-3">
            <Pick label="Target layer" value={nearLayer} onChange={setNearLayer} options={layerOptions} />
            <label className="grid gap-1 text-xs text-zinc-400">k<Input className="h-9 w-16" value={nearK} onChange={(e) => setNearK(e.target.value)} inputMode="numeric" aria-label="k nearest" /></label>
            <Button size="sm" variant="outline" onClick={() => { setCaptureA("nearest"); useGeoOs.getState().setCaptureClicks(true); useGeoOs.getState().setApp("map"); }}>Capture origin from map</Button>
            <div className="text-xs text-zinc-500">{nearPoint ? `origin ${nearPoint.lat.toFixed(5)}, ${nearPoint.lon.toFixed(5)}` : captureHint}</div>
            <Button size="sm" onClick={runNearest}>Find nearest</Button>
          </div>
        ) : null}

        {tool === "missingline" ? (
          <div className="grid gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm text-zinc-300">A: {mlA ? `${mlA.lat.toFixed(6)}, ${mlA.lon.toFixed(6)}` : "not set"}</span>
              <Button size="sm" variant="outline" onClick={() => { setCaptureA("a"); useGeoOs.getState().setCaptureClicks(true); useGeoOs.getState().setApp("map"); }}>Capture A</Button>
              <span className="text-sm text-zinc-300">B: {mlB ? `${mlB.lat.toFixed(6)}, ${mlB.lon.toFixed(6)}` : "not set"}</span>
              <Button size="sm" variant="outline" onClick={() => { setCaptureA("b"); useGeoOs.getState().setCaptureClicks(true); useGeoOs.getState().setApp("map"); }}>Capture B</Button>
              <Button size="sm" onClick={runMissingLine}>Compute missing line</Button>
            </div>
            <p className="text-xs text-zinc-500">Manual point entry (used by A, B, or the nearest tool when nothing was captured from the map):</p>
            <div className="flex flex-wrap items-end gap-3">
              <label className="grid gap-1 text-xs text-zinc-400">lat<Input className="h-8 w-32" value={mlLat} onChange={(e) => setMlLat(e.target.value)} aria-label="manual latitude" /></label>
              <label className="grid gap-1 text-xs text-zinc-400">lon<Input className="h-8 w-32" value={mlLon} onChange={(e) => setMlLon(e.target.value)} aria-label="manual longitude" /></label>
              <Button size="sm" variant="outline" onClick={() => { const lat = parseFloat(mlLat); const lon = parseFloat(mlLon); if (!Number.isNaN(lat) && !Number.isNaN(lon)) setMlB({ lat, lon }); toast({ title: "B set from manual coordinates" }); }}>Set B from coords</Button>
            </div>
          </div>
        ) : null}

        {tool === "areaperimeter" ? (
          <div className="flex flex-wrap items-end gap-3">
            <Pick label="Layer" value={apLayer} onChange={setApLayer} options={layerOptions} />
            <Select value={apUnit} onValueChange={(v) => setApUnit(v as typeof apUnit)}>
              <SelectTrigger className="h-9 w-[110px]" aria-label="unit"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="m">meters</SelectItem><SelectItem value="km">kilometers</SelectItem><SelectItem value="ft">feet</SelectItem><SelectItem value="mi">miles</SelectItem></SelectContent>
            </Select>
            <Button size="sm" onClick={runAreaPerimeter}>Compute</Button>
          </div>
        ) : null}

        {tool === "elevation" ? (
          <div className="grid gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <label className="grid gap-1 text-xs text-zinc-400">lat<Input className="h-9 w-36" value={elLat} onChange={(e) => setElLat(e.target.value)} aria-label="elevation latitude" /></label>
              <label className="grid gap-1 text-xs text-zinc-400">lon<Input className="h-9 w-36" value={elLon} onChange={(e) => setElLon(e.target.value)} aria-label="elevation longitude" /></label>
              <Button size="sm" onClick={runElevation} disabled={busy}>{busy ? "Sampling..." : "Query elevation"}</Button>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <Pick label="Or sample along a line layer" value={elLineLayer} onChange={setElLineLayer} options={layerOptions} />
              <label className="grid gap-1 text-xs text-zinc-400">step km<Input className="h-9 w-24" value={elStepKm} onChange={(e) => setElStepKm(e.target.value)} inputMode="decimal" aria-label="sample step km" /></label>
              <Button size="sm" variant="outline" onClick={runElevation} disabled={busy}>Batch along line</Button>
            </div>
          </div>
        ) : null}
      </Panel>

      {results ? (
        <Panel
          title={results.title}
          actions={
            <div className="flex gap-2">
              {lastFc && lastFc.features.length ? (
                <Button size="sm" variant="outline" onClick={() => saveAsLayer(lastFc, results.title.slice(0, 60))}>Save as layer</Button>
              ) : null}
              <Button size="sm" variant="ghost" onClick={() => downloadText(`geo-os-analysis-${Date.now()}.csv`, toCsv(results.rows), "text/csv")}>Export CSV</Button>
              <Button size="sm" variant="ghost" onClick={async () => { const ok = await copyText(JSON.stringify(results.rows, null, 1)); toast({ title: ok ? "Result JSON copied" : "Clipboard blocked; use Export CSV instead" }); }}>Copy</Button>
            </div>
          }
        >
          <div className="max-h-72 overflow-auto rounded border border-zinc-800 scrollbar-thin">
            <table className="w-full text-xs" aria-label="analysis results">
              <thead className="sticky top-0 bg-zinc-900 text-zinc-500">
                <tr>{Object.keys(results.rows[0] ?? { note: "" }).map((k) => <th key={k} className="px-2 py-1.5 text-left">{k}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {results.rows.map((r, i) => (
                  <tr key={i}>
                    {Object.values(r).map((v, j) => <td key={j} className="px-2 py-1 text-zinc-300">{String(v)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {results.note ? <p className="mt-2 text-xs text-zinc-500">{results.note}</p> : null}
        </Panel>
      ) : null}

      {layers.length === 0 ? (
        <p className="text-sm text-zinc-500">No layers loaded yet. Import data in the Data app or draw features on the Map app, then return here.</p>
      ) : null}
    </div>
  );
}

const TOOL_TITLES: Record<ToolId, string> = {
  buffer: "Buffer and proximity zones (A-038)",
  summarize: "Aggregate joins and summaries by area (A-054)",
  select: "Select by location (A-062)",
  nearest: "Nearest neighbor joins (A-053)",
  missingline: "Missing line computation (B-003)",
  areaperimeter: "Area and perimeter computation (B-008)",
  elevation: "Spot elevation queries (C-018)",
};

function pointOf(c: unknown): [number, number] | null {
  if (Array.isArray(c) && typeof c[0] === "number" && typeof c[1] === "number") return [c[0] as number, c[1] as number];
  if (Array.isArray(c) && Array.isArray(c[0])) {
    const first = flattenFirst(c);
    if (first) return first;
  }
  return null;
}

function flattenFirst(c: unknown): [number, number] | null {
  if (Array.isArray(c) && typeof c[0] === "number" && typeof c[1] === "number") return [c[0] as number, c[1] as number];
  if (Array.isArray(c)) {
    for (const sub of c) {
      const r = flattenFirst(sub);
      if (r) return r;
    }
  }
  return null;
}

function toCsv(rows: Row[]): string {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]);
  const esc = (v: unknown) => `"${String(v).replace(/"/g, '""')}"`;
  return [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
}

function Pick({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { key: string; label: string }[] }) {
  return (
    <label className="grid gap-1 text-xs text-zinc-400">
      {label}
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="h-9 w-[210px]" aria-label={label}>
          <SelectValue placeholder={options.length ? "choose layer" : "no layers yet"} />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </label>
  );
}
