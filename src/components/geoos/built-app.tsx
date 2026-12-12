"use client";

// GEO OS Built Environment app: civil engineering and urban planning tools
// over real GeoJSON and real DEM grids. Samples are the same Karachi fixtures
// the verification harness uses (real Open-Meteo Copernicus DEM 90 m samples
// and OpenStreetMap-derived parcel, street, land-use and facility layers);
// pasted data runs the same deterministic engines. Nothing is synthesized.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { fmtNumber, Panel, Stat } from "./shared-ui";

type ToolId = "cut-fill" | "alignment" | "setback" | "street-stats" | "land-use-mix" | "walkability" | "coverage";

const TOOLS: { id: ToolId; label: string; hint: string; input: "json" | "dual" | "triple" }[] = [
  { id: "cut-fill", label: "Earthworks", hint: "two DEM grids (existing and proposed), same extent", input: "dual" },
  { id: "alignment", label: "Alignment", hint: "line FeatureCollection centerline", input: "json" },
  { id: "setback", label: "Setbacks", hint: "parcels + roads FeatureCollections and numeric rules", input: "triple" },
  { id: "street-stats", label: "Street stats", hint: "street network FeatureCollection", input: "json" },
  { id: "land-use-mix", label: "Land-use mix", hint: "land-use polygon FeatureCollection", input: "json" },
  { id: "walkability", label: "Walkability", hint: "streets plus optional land use (prototype index)", input: "dual" },
  { id: "coverage", label: "Facility coverage", hint: "street network plus facilities", input: "dual" },
];

type ResultRow = { label: string; value: string; sub?: string };

export function BuiltApp() {
  const { toast } = useToast();
  const [tool, setTool] = useState<ToolId>("street-stats");
  const [aJson, setAJson] = useState("");
  const [bJson, setBJson] = useState("");
  const [cJson, setCJson] = useState("");
  const [rulesFront, setRulesFront] = useState("5");
  const [rulesSide, setRulesSide] = useState("3");
  const [rulesRear, setRulesRear] = useState("5");
  const [running, setRunning] = useState(false);
  const [stats, setStats] = useState<ResultRow[] | null>(null);
  const [rawSummary, setRawSummary] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const spec = TOOLS.find((t) => t.id === tool) ?? TOOLS[0];

  const loadSample = async (which: "dem" | "parcels" | "streets" | "landuse" | "facilities") => {
    try {
      const res = await fetch(`/api/geoos/built?sample=${which}`);
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `HTTP ${res.status}`);
      }
      const text = await res.text();
      if (tool === "cut-fill" || tool === "alignment" || tool === "street-stats" || tool === "land-use-mix") setAJson(text);
      else if (tool === "walkability" || tool === "coverage") setAJson(text);
      if (tool === "walkability" && which === "landuse") setBJson(text);
      if (tool === "coverage" && which === "facilities") setBJson(text);
      if (tool === "setback") {
        if (which === "parcels") setAJson(text);
        if (which === "streets") setBJson(text);
      }
      toast({ title: `Sample loaded (${which})`, description: `${Math.round(text.length / 1024)} KB of real fixture data` });
    } catch (e) {
      toast({ title: "Sample load failed", description: (e as Error).message, variant: "destructive" });
    }
  };

  const parseJson = (text: string, label: string): unknown => {
    if (text.trim() === "") throw new Error(`${label} input is empty; paste GeoJSON/DEM JSON or load a sample`);
    try {
      return JSON.parse(text);
    } catch (e) {
      throw new Error(`${label} input is not valid JSON: ${(e as Error).message}`);
    }
  };

  const rowsFromResult = (r: Record<string, unknown>): ResultRow[] => {
    const rows: ResultRow[] = [];
    const pushNum = (label: string, v: unknown, digits = 2, unit = "", sub?: string) => {
      if (typeof v === "number" && Number.isFinite(v)) rows.push({ label, value: `${fmtNumber(v, digits)}${unit ? ` ${unit}` : ""}`, sub });
    };
    pushNum("Cut volume", r.cutVolumeM3, 1, "m3", "material removed");
    pushNum("Fill volume", r.fillVolumeM3, 1, "m3", "material added");
    pushNum("Net balance", r.netVolumeM3, 1, "m3", "cut minus fill");
    pushNum("Total length", r.totalLengthM, 1, "m");
    pushNum("Total chainage", r.totalChainageM, 1, "m");
    pushNum("Min radius", r.minRadiusM, 1, "m", "tightest horizontal curve");
    pushNum("Vertices", r.vertexCount, 0);
    pushNum("Violations", r.violationCount, 0, "", "parcels breaking setback rules");
    pushNum("Parcels checked", r.parcelsChecked, 0);
    pushNum("Intersections", r.intersectionCount, 0, "", "nodes with 3 or more street edges");
    pushNum("Intersection density", r.intersectionDensityPerKm2, 2, "per km2");
    pushNum("Dead end ratio", r.deadEndRatio, 3);
    pushNum("Mean block area", r.meanBlockAreaM2, 0, "m2");
    pushNum("Land-use entropy", r.entropy, 4, "", "Shannon, nats, 0 to ln(classes)");
    pushNum("Classes", r.classCount, 0);
    pushNum("Walkability index", r.walkabilityIndex, 4, "", "prototype composite 0 to 1");
    pushNum("Coverage ratio", r.coverageRatio, 4, "", "street length inside buffers");
    pushNum("Network length", r.networkLengthM, 0, "m");
    if (rows.length === 0) {
      rows.push({ label: "Raw result", value: "see JSON below", sub: "tool returned counts the UI does not chart yet" });
    }
    return rows;
  };

  const run = async () => {
    setRunning(true);
    setError(null);
    setStats(null);
    setRawSummary("");
    try {
      const params: Record<string, unknown> = {};
      if (tool === "cut-fill") {
        params.existing = parseJson(aJson, "existing DEM");
        params.proposed = parseJson(bJson, "proposed DEM");
      } else if (tool === "alignment" || tool === "street-stats" || tool === "land-use-mix") {
        params[tool === "alignment" ? "fc" : "fc"] = parseJson(aJson, "GeoJSON");
        if (tool === "land-use-mix") params.options = { classProperty: "landuse" };
      } else if (tool === "setback") {
        params.parcelsFc = parseJson(aJson, "parcels");
        params.roadsFc = parseJson(bJson, "roads");
        params.rules = { frontM: Number(rulesFront), sideM: Number(rulesSide), rearM: Number(rulesRear) };
        if (cJson.trim() !== "") params.buildingsFc = parseJson(cJson, "buildings");
      } else if (tool === "walkability") {
        params.streets = parseJson(aJson, "streets");
        if (bJson.trim() !== "") params.landUse = parseJson(bJson, "land use");
      } else if (tool === "coverage") {
        params.networkFc = parseJson(aJson, "street network");
        params.facilitiesFc = parseJson(bJson, "facilities");
      }
      const res = await fetch("/api/geoos/built", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool, params }),
      });
      const body = (await res.json()) as Record<string, unknown> & { error?: string };
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setStats(rowsFromResult(body));
      setRawSummary(JSON.stringify(body, null, 2).slice(0, 4000));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning(false);
    }
  };

  const sampleButtons: { which: "dem" | "parcels" | "streets" | "landuse" | "facilities"; label: string }[] =
    tool === "cut-fill"
      ? [
          { which: "dem", label: "Load DEM into existing" },
          { which: "dem", label: "Load DEM into proposed" },
        ]
      : tool === "setback"
        ? [
            { which: "parcels", label: "Load parcels" },
            { which: "streets", label: "Load roads" },
          ]
        : tool === "walkability"
          ? [
              { which: "streets", label: "Load streets" },
              { which: "landuse", label: "Load land use" },
            ]
          : tool === "coverage"
            ? [
                { which: "streets", label: "Load network" },
                { which: "facilities", label: "Load facilities" },
              ]
            : tool === "alignment"
              ? [{ which: "streets", label: "Load streets" }]
              : tool === "street-stats"
                ? [{ which: "streets", label: "Load streets" }]
                : [{ which: "landuse", label: "Load land use" }];

  return (
    <div className="flex flex-col gap-3 min-w-0" aria-label="Built environment app">
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="built environment tools">
        {TOOLS.map((t) => (
          <Button
            key={t.id}
            role="tab"
            aria-selected={tool === t.id}
            variant={tool === t.id ? "default" : "outline"}
            size="sm"
            className="h-7 text-xs"
            onClick={() => {
              setTool(t.id);
              setStats(null);
              setError(null);
              setRawSummary("");
            }}
          >
            {t.label}
          </Button>
        ))}
      </div>
      <p className="text-xs text-zinc-400">{spec.hint}</p>
      <div className="flex flex-wrap gap-1.5">
        {sampleButtons.map((b, i) => (
          <Button
            key={i}
            variant="secondary"
            size="sm"
            className="h-7 text-xs"
            onClick={() => {
              if (tool === "cut-fill") {
                if (i === 0) void (async () => { setAJson(await (await fetch("/api/geoos/built?sample=dem")).text()); })();
                else void (async () => { setBJson(await (await fetch("/api/geoos/built?sample=dem")).text()); })();
              } else if (tool === "setback") {
                void loadSample(i === 0 ? "parcels" : "streets");
              } else if (tool === "walkability" || tool === "coverage") {
                void loadSample(i === 0 ? (tool === "coverage" ? "streets" : "streets") : (tool === "coverage" ? "facilities" : "landuse"));
              } else if (tool === "street-stats" || tool === "alignment") {
                void loadSample("streets");
              } else {
                void loadSample("landuse");
              }
            }}
          >
            {b.label}
          </Button>
        ))}
      </div>
      <div className={spec.input === "json" ? "grid gap-2" : "grid gap-2 md:grid-cols-2"}>
        <label className="grid gap-1 min-w-0">
          <span className="text-xs text-zinc-400">
            {spec.input === "dual" ? "Primary input (DEM grid / streets / parcels)" : spec.input === "triple" ? "Parcels GeoJSON" : "GeoJSON input"}
          </span>
          <textarea
            aria-label="primary JSON input"
            className="h-40 w-full rounded-md border border-zinc-800 bg-zinc-950 p-2 font-mono text-[11px] text-zinc-200"
            value={aJson}
            onChange={(e) => setAJson(e.target.value)}
            placeholder="Paste GeoJSON or DEM grid JSON here"
          />
        </label>
        {spec.input !== "json" && (
          <label className="grid gap-1 min-w-0">
            <span className="text-xs text-zinc-400">{spec.input === "triple" ? "Roads GeoJSON" : "Secondary input (proposed DEM / land use / facilities)"}</span>
            <textarea
              aria-label="secondary JSON input"
              className="h-40 w-full rounded-md border border-zinc-800 bg-zinc-950 p-2 font-mono text-[11px] text-zinc-200"
              value={bJson}
              onChange={(e) => setBJson(e.target.value)}
              placeholder="Paste the second JSON input here"
            />
          </label>
        )}
      </div>
      {tool === "setback" && (
        <div className="grid grid-cols-3 gap-2">
          <label className="grid gap-1">
            <span className="text-xs text-zinc-400">Front setback (m)</span>
            <Input aria-label="front setback meters" type="number" step="0.5" min="0" value={rulesFront} onChange={(e) => setRulesFront(e.target.value)} className="h-8 text-xs" />
          </label>
          <label className="grid gap-1">
            <span className="text-xs text-zinc-400">Side setback (m)</span>
            <Input aria-label="side setback meters" type="number" step="0.5" min="0" value={rulesSide} onChange={(e) => setRulesSide(e.target.value)} className="h-8 text-xs" />
          </label>
          <label className="grid gap-1">
            <span className="text-xs text-zinc-400">Rear setback (m)</span>
            <Input aria-label="rear setback meters" type="number" step="0.5" min="0" value={rulesRear} onChange={(e) => setRulesRear(e.target.value)} className="h-8 text-xs" />
          </label>
        </div>
      )}
      <div>
        <Button size="sm" className="h-8 text-xs" disabled={running} onClick={() => void run()}>
          {running ? "Running..." : "Run tool"}
        </Button>
      </div>
      {error && (
        <div className="rounded-lg border border-red-900 bg-red-950/30 px-3 py-2 text-xs text-red-300 break-words" aria-label="built tool error" role="alert">
          {error}
        </div>
      )}
      {stats && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4" aria-label="built tool results">
          {stats.map((s) => (
            <Stat key={s.label} label={s.label} value={s.value} sub={s.sub} />
          ))}
        </div>
      )}
      {rawSummary && (
        <details className="min-w-0">
          <summary className="cursor-pointer text-xs text-zinc-400">Full tool response (JSON)</summary>
          <pre className="mt-1 max-h-64 overflow-auto rounded-md border border-zinc-800 bg-zinc-950 p-2 font-mono text-[10px] text-zinc-300">{rawSummary}</pre>
        </details>
      )}
      <p className="text-[11px] text-zinc-500">
        Real data only: samples are the repository Karachi fixtures (Open-Meteo Copernicus DEM 90 m and OpenStreetMap-derived layers). Pasted inputs run the same engines; nothing is invented.
      </p>
    </div>
  );
}
