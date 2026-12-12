"use client";

// GEO OS cadastre: parcel register, adjacency graph, overlap suspects, hull
// gap area and id lookup over polygon datasets. All numbers come from the
// server-side cadastre engine (real geometry math on the stored coordinates);
// approximations are always shown verbatim next to the values they affect.

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Panel, Stat, fmtNumber, bearingLabel } from "./shared-ui";
import type { AdjacencyResult, GapsResult, LookupResult, OverlapResult, ParcelRow, RegisterResult } from "@/lib/geoos/cadastre";

type DatasetSummary = {
  id: string;
  name: string;
  format: string;
  featureCount: number;
  polygonCount: number;
  lineCount: number;
  pointCount: number;
};

type Operation = "register" | "adjacency" | "overlap" | "gaps" | "lookup";

type OpResponse =
  | { operation: "register"; result: RegisterResult }
  | { operation: "adjacency"; result: AdjacencyResult }
  | { operation: "overlap"; result: OverlapResult }
  | { operation: "gaps"; result: GapsResult }
  | { operation: "lookup"; result: LookupResult };

const OPERATIONS: { id: Operation; title: string; blurb: string }[] = [
  { id: "register", title: "Register", blurb: "area, perimeter, centroid, rings, vertices, bbox, validity, duplicates" },
  { id: "adjacency", title: "Adjacency", blurb: "shared edges, vertex contacts, per-parcel counts, isolated parcels" },
  { id: "overlap", title: "Overlap", blurb: "suspect pairs (approximation) and exact duplicate geometry" },
  { id: "gaps", title: "Gaps", blurb: "convex hull residual area (hull method approximation)" },
  { id: "lookup", title: "Lookup", blurb: "find parcels by id substring" },
];

function notesBlock(notes: string[], label: string) {
  if (!notes.length) return null;
  return (
    <details className="rounded-md border border-zinc-800 bg-zinc-900/40 px-3 py-2" aria-label={label}>
      <summary className="cursor-pointer text-xs font-medium text-zinc-400">{label} ({notes.length})</summary>
      <ul className="mt-1.5 list-disc space-y-1 pl-4">
        {notes.map((n, i) => (
          <li key={i} className="text-xs leading-relaxed text-zinc-500">{n}</li>
        ))}
      </ul>
    </details>
  );
}

function typeChip(kind: "edge" | "vertex" | "coincident") {
  if (kind === "coincident") {
    return <Badge variant="outline" className="border-amber-700 bg-amber-600/20 text-amber-300 hover:bg-amber-600/30">coincident</Badge>;
  }
  if (kind === "edge") {
    return <Badge variant="outline" className="border-emerald-700 bg-emerald-600/20 text-emerald-300 hover:bg-emerald-600/30">shared edge</Badge>;
  }
  return <Badge variant="outline" className="border-sky-800 bg-sky-950/50 text-sky-300 hover:bg-sky-950/60">vertex only</Badge>;
}

function ParcelTable({ rows, totals, resetKey }: { rows: ParcelRow[]; totals?: { totalAreaM2: number; totalPerimeterM: number }; resetKey: string }) {
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const cap = 100;
  const shown = rows.slice(0, cap);
  const totalPages = Math.max(1, Math.ceil(shown.length / pageSize));
  const cur = Math.min(page, totalPages);
  const slice = shown.slice((cur - 1) * pageSize, cur * pageSize);

  useEffect(() => {
    setPage(1);
  }, [resetKey]);

  const start = (cur - 1) * pageSize;

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-400">
        <Button size="sm" variant="outline" className="h-7" disabled={cur <= 1} onClick={() => setPage(1)} aria-label="first register page">
          First
        </Button>
        <Button size="sm" variant="outline" className="h-7" disabled={cur <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} aria-label="previous register page">
          Prev
        </Button>
        <span>
          page {cur} of {totalPages}, showing {slice.length === 0 ? 0 : start + 1}-{start + slice.length} of {fmtNumber(rows.length, 0)} parcels
          {rows.length > cap ? ` (display capped at ${cap})` : ""}
        </span>
        <Button size="sm" variant="outline" className="h-7" disabled={cur >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))} aria-label="next register page">
          Next
        </Button>
        <Button size="sm" variant="outline" className="h-7" disabled={cur >= totalPages} onClick={() => setPage(totalPages)} aria-label="last register page">
          Last
        </Button>
      </div>
      <div className="overflow-x-auto rounded-md border border-zinc-800">
        <table className="w-full min-w-[900px] text-xs" aria-label="parcel register rows">
          <thead className="bg-zinc-900 text-zinc-400">
            <tr>
              <th className="px-2 py-2 text-left font-medium">parcel id</th>
              <th className="px-2 py-2 text-right font-medium">area m²</th>
              <th className="px-2 py-2 text-right font-medium">perimeter m</th>
              <th className="px-2 py-2 text-left font-medium">centroid</th>
              <th className="px-2 py-2 text-right font-medium">rings</th>
              <th className="px-2 py-2 text-right font-medium">holes</th>
              <th className="px-2 py-2 text-right font-medium">verts</th>
              <th className="px-2 py-2 text-left font-medium">bbox</th>
              <th className="px-2 py-2 text-left font-medium">status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60">
            {slice.map((r) => (
              <tr key={`${r.index}-${r.id}`} className="hover:bg-zinc-900/60">
                <td className="whitespace-nowrap px-2 py-1.5 font-medium text-zinc-200">
                  {r.id}
                  <span className="ml-1 text-zinc-600">(row {r.index})</span>
                </td>
                <td className="px-2 py-1.5 text-right tabular-nums text-zinc-100">{fmtNumber(r.areaM2, 1)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums text-zinc-300">{fmtNumber(r.perimeterM, 1)}</td>
                <td className="whitespace-nowrap px-2 py-1.5 text-zinc-400">
                  {r.centroidLonLat[0].toFixed(5)}, {r.centroidLonLat[1].toFixed(5)}
                </td>
                <td className="px-2 py-1.5 text-right tabular-nums text-zinc-300">{r.ringCount}</td>
                <td className="px-2 py-1.5 text-right tabular-nums text-zinc-300">{r.holeCount}</td>
                <td className="px-2 py-1.5 text-right tabular-nums text-zinc-300">{r.vertexCount}</td>
                <td className="whitespace-nowrap px-2 py-1.5 text-zinc-500" title={r.bbox.map((v) => v.toFixed(5)).join(", ")}>
                  {r.bbox.map((v) => v.toFixed(4)).join(" ")}
                </td>
                <td className="px-2 py-1.5">
                  {r.valid ? (
                    <Badge variant="outline" className="border-emerald-700 bg-emerald-600/20 text-emerald-300 hover:bg-emerald-600/30">valid</Badge>
                  ) : (
                    <Badge variant="outline" className="border-rose-800 bg-rose-950/50 text-rose-300 hover:bg-rose-950/60">invalid</Badge>
                  )}
                  {r.duplicateOf !== null ? (
                    <Badge variant="outline" className="ml-1 border-amber-700 bg-amber-600/20 text-amber-300 hover:bg-amber-600/30">
                      duplicate of {r.duplicateOf}
                    </Badge>
                  ) : null}
                  {r.issues.length > 0 ? (
                    <p className="mt-1 max-w-[260px] break-words text-[11px] text-rose-300" title={r.issues.join(" | ")}>
                      {r.issues.join(" | ")}
                    </p>
                  ) : null}
                </td>
              </tr>
            ))}
            {slice.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-3 py-6 text-center text-zinc-500">
                  No parcel rows.
                </td>
              </tr>
            ) : null}
          </tbody>
          {totals ? (
            <tfoot className="bg-zinc-900/80 text-zinc-300">
              <tr>
                <td className="px-2 py-1.5 font-medium">totals</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{fmtNumber(totals.totalAreaM2, 1)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{fmtNumber(totals.totalPerimeterM, 1)}</td>
                <td colSpan={6} className="px-2 py-1.5 text-zinc-500">
                  sums over all parcels (holes excluded from perimeter totals)
                </td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </div>
  );
}

export function CadastreApp() {
  const [datasets, setDatasets] = useState<DatasetSummary[] | null>(null);
  const [listErr, setListErr] = useState<string | null>(null);
  const [dsId, setDsId] = useState("");
  const [idProp, setIdProp] = useState("auto");
  const [candidates, setCandidates] = useState<string[]>([]);
  const [operation, setOperation] = useState<Operation>("register");
  const [query, setQuery] = useState("");
  const [resp, setResp] = useState<OpResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const polygonDatasets = (datasets ?? []).filter((d) => d.polygonCount > 0);

  const refreshList = useCallback(async () => {
    try {
      const res = await fetch("/api/geoos/datasets");
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setDatasets((body.datasets ?? []) as DatasetSummary[]);
      setListErr(null);
    } catch (e) {
      setListErr(e instanceof Error ? e.message : String(e));
      setDatasets([]);
    }
  }, []);

  useEffect(() => {
    refreshList();
  }, [refreshList]);

  // id property candidates: keys from the first polygon feature of the chosen dataset
  useEffect(() => {
    setIdProp("auto");
    setCandidates([]);
    if (!dsId) return;
    let alive = true;
    (async () => {
      try {
        const res = await fetch(`/api/geoos/datasets/${dsId}`);
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        const feats = (body?.dataset?.geojson?.features ?? []) as { geometry?: { type?: string } | null; properties?: Record<string, unknown> | null }[];
        const first = feats.find((f) => f.geometry && (f.geometry.type === "Polygon" || f.geometry.type === "MultiPolygon"));
        if (alive) setCandidates(first?.properties && typeof first.properties === "object" ? Object.keys(first.properties) : []);
      } catch {
        if (alive) setCandidates([]);
      }
    })();
    return () => {
      alive = false;
    };
  }, [dsId]);

  const runOp = useCallback(
    async (op: Operation) => {
      if (!dsId) return;
      setLoading(true);
      setErr(null);
      try {
        const params: { idProp?: string; query?: string } = {};
        if (idProp !== "auto") params.idProp = idProp;
        if (op === "lookup") params.query = query;
        const res = await fetch("/api/geoos/cadastre", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ datasetId: dsId, operation: op, params }),
        });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        setResp({ operation: op, result: body.result });
      } catch (e) {
        setResp(null);
        setErr(e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
      }
    },
    [dsId, idProp, query]
  );

  const pickDataset = useCallback((id: string) => {
    setDsId(id);
    setResp(null);
    setErr(null);
    setQuery("");
  }, []);

  const resetKey = `${dsId}|${idProp}|${operation}`;

  return (
    <div className="grid gap-4">
      <Panel
        title="Cadastre: parcel register, adjacency and overlap"
        actions={
          <Button size="sm" variant="outline" onClick={refreshList} disabled={loading}>
            Reload datasets
          </Button>
        }
      >
        <div className="grid gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Select value={dsId || undefined} onValueChange={pickDataset}>
              <SelectTrigger className="h-8 w-[260px] max-w-[62vw]" aria-label="select polygon dataset">
                <SelectValue placeholder="pick a polygon dataset" />
              </SelectTrigger>
              <SelectContent>
                {polygonDatasets.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.name} ({d.polygonCount} polygons)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={idProp} onValueChange={setIdProp}>
              <SelectTrigger className="h-8 w-[220px] max-w-[55vw]" aria-label="select id property">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">auto (P-### by feature index)</SelectItem>
                {candidates.map((k) => (
                  <SelectItem key={k} value={k}>
                    properties.{k}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5" role="group" aria-label="cadastre operations">
            {OPERATIONS.map((op) => {
              const active = operation === op.id;
              return (
                <button
                  key={op.id}
                  type="button"
                  aria-pressed={active}
                  aria-label={`operation ${op.title}`}
                  onClick={() => setOperation(op.id)}
                  className={`rounded-md border px-3 py-2 text-left transition-colors ${
                    active
                      ? "border-emerald-600 bg-emerald-950/40 text-emerald-200"
                      : "border-zinc-800 bg-zinc-900/60 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                  }`}
                >
                  <span className="block text-sm font-semibold">{op.title}</span>
                  <span className="mt-0.5 block text-[11px] leading-snug opacity-80">{op.blurb}</span>
                </button>
              );
            })}
          </div>

          {operation === "lookup" ? (
            <div className="flex flex-wrap items-center gap-2">
              <Input
                className="h-8 w-52 max-w-[55vw]"
                placeholder="parcel id substring"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void runOp("lookup");
                }}
                aria-label="parcel id lookup query"
              />
              <Button size="sm" className="h-8 bg-emerald-600 text-white hover:bg-emerald-500" disabled={loading || !dsId || !query.trim()} onClick={() => void runOp("lookup")}>
                Run lookup
              </Button>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              className="h-8 bg-emerald-600 text-white hover:bg-emerald-500"
              disabled={loading || !dsId}
              onClick={() => void runOp(operation)}
            >
              {loading ? "Running..." : `Run ${operation}`}
            </Button>
            {loading ? <span className="animate-pulse text-xs text-zinc-400" role="status">computing on stored geometry...</span> : null}
          </div>

          {listErr ? (
            <p className="text-sm text-rose-300" role="alert">
              Dataset list error: {listErr}
            </p>
          ) : null}
          {err ? (
            <div className="flex items-start justify-between gap-2 rounded-md border border-rose-900 bg-rose-950/40 px-3 py-2" role="alert">
              <p className="min-w-0 break-words text-xs text-rose-200">{err}</p>
              <button type="button" className="shrink-0 text-xs text-rose-300 hover:text-rose-100" aria-label="dismiss error" onClick={() => setErr(null)}>
                X
              </button>
            </div>
          ) : null}

          {!dsId ? <p className="text-sm text-zinc-500">Pick a polygon dataset, choose an operation and run it against the stored geometry.</p> : null}
        </div>
      </Panel>

      {resp?.operation === "register" ? (
        <Panel title={`Parcel register: ${resp.result.parcelCount} parcels`}>
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label="parcels" value={fmtNumber(resp.result.parcelCount, 0)} sub={`${resp.result.totals.skippedNonPolygon} non-polygon skipped`} />
              <Stat label="total area" value={`${fmtNumber(resp.result.totals.totalAreaM2, 1)} m²`} sub={`${fmtNumber(resp.result.totals.totalAreaM2 / 10000, 3)} ha`} />
              <Stat label="invalid rows" value={fmtNumber(resp.result.totals.invalidParcels, 0)} sub={resp.result.totals.invalidParcels === 0 ? "all self-checks passed" : "see row issues"} />
              <Stat label="duplicate rows" value={fmtNumber(resp.result.totals.duplicateParcels, 0)} sub={`${resp.result.totals.totalHoles} holes total`} />
            </div>
            {notesBlock(resp.result.notes, "register method notes")}
            <ParcelTable rows={resp.result.parcels} totals={{ totalAreaM2: resp.result.totals.totalAreaM2, totalPerimeterM: resp.result.totals.totalPerimeterM }} resetKey={resetKey} />
          </div>
        </Panel>
      ) : null}

      {resp?.operation === "adjacency" ? (
        <Panel title={`Adjacency graph: ${resp.result.adjacencies.length} contact pairs`}>
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label="parcels" value={fmtNumber(resp.result.parcelCount, 0)} sub={`${resp.result.adjacencies.length} contact pairs`} />
              <Stat
                label="shared edges"
                value={fmtNumber(resp.result.adjacencies.filter((p) => p.sharedEdge).length, 0)}
                sub="full segments common to both parcels"
              />
              <Stat
                label="vertex contacts"
                value={fmtNumber(resp.result.adjacencies.filter((p) => !p.sharedEdge).length, 0)}
                sub="corner touches, no common segment"
              />
              <Stat label="isolated" value={fmtNumber(resp.result.isolated.length, 0)} sub={resp.result.isolated.length ? resp.result.isolated.join(", ") : "every parcel touches another"} />
            </div>
            {notesBlock(resp.result.notes, "adjacency method notes")}
            <div className="overflow-x-auto rounded-md border border-zinc-800">
              <table className="w-full min-w-[640px] text-xs" aria-label="adjacency pairs">
                <thead className="bg-zinc-900 text-zinc-400">
                  <tr>
                    <th className="px-2 py-2 text-left font-medium">parcel a</th>
                    <th className="px-2 py-2 text-left font-medium">parcel b</th>
                    <th className="px-2 py-2 text-left font-medium">contact</th>
                    <th className="px-2 py-2 text-right font-medium">shared length m</th>
                    <th className="px-2 py-2 text-left font-medium">bearing</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {resp.result.adjacencies.map((p) => (
                    <tr key={`${p.a}|${p.b}`} className="hover:bg-zinc-900/60">
                      <td className="px-2 py-1.5 font-medium text-zinc-200">{p.a}</td>
                      <td className="px-2 py-1.5 font-medium text-zinc-200">{p.b}</td>
                      <td className="px-2 py-1.5">{typeChip(p.coincident ? "coincident" : p.sharedEdge ? "edge" : "vertex")}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-zinc-300">{p.sharedLengthM === null ? "null" : fmtNumber(p.sharedLengthM, 1)}</td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-zinc-400">{p.sharedBearingDeg === null ? "null" : bearingLabel(p.sharedBearingDeg)}</td>
                    </tr>
                  ))}
                  {resp.result.adjacencies.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-zinc-500">
                        No contact pairs: every parcel is isolated.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
            <div className="overflow-x-auto rounded-md border border-zinc-800">
              <table className="w-full min-w-[420px] text-xs" aria-label="per-parcel adjacency counts">
                <thead className="bg-zinc-900 text-zinc-400">
                  <tr>
                    <th className="px-2 py-2 text-left font-medium">parcel</th>
                    <th className="px-2 py-2 text-right font-medium">shared edges</th>
                    <th className="px-2 py-2 text-right font-medium">vertex contacts</th>
                    <th className="px-2 py-2 text-right font-medium">total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {Object.entries(resp.result.byParcel).map(([id, c]) => (
                    <tr key={id} className="hover:bg-zinc-900/60">
                      <td className="px-2 py-1.5 font-medium text-zinc-200">{id}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-zinc-300">{c.sharedEdges}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-zinc-300">{c.vertexContacts}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-zinc-100">{c.total}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Panel>
      ) : null}

      {resp?.operation === "overlap" ? (
        <Panel title={`Overlap check: ${resp.result.suspects.length} suspects, ${resp.result.duplicates.length} duplicates`}>
          <div className="grid gap-3">
            <div className="rounded-md border border-amber-800 bg-amber-950/30 px-3 py-2" role="note">
              <p className="break-words text-xs leading-relaxed text-amber-200">{resp.result.notes[0]}</p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <Stat label="suspect pairs" value={fmtNumber(resp.result.suspects.length, 0)} sub="approximation, areas unknown" />
              <Stat label="exact duplicates" value={fmtNumber(resp.result.duplicates.length, 0)} sub="identical rings, exact test" />
              <Stat label="bbox prefilter hits" value={fmtNumber(resp.result.bboxPrefilterPairs, 0)} sub="pairs that entered the centroid test" />
            </div>
            {notesBlock(resp.result.notes.slice(1), "overlap method notes")}
            <div className="overflow-x-auto rounded-md border border-zinc-800">
              <table className="w-full min-w-[560px] text-xs" aria-label="overlap suspect pairs">
                <thead className="bg-zinc-900 text-zinc-400">
                  <tr>
                    <th className="px-2 py-2 text-left font-medium">parcel a</th>
                    <th className="px-2 py-2 text-left font-medium">parcel b</th>
                    <th className="px-2 py-2 text-left font-medium">class</th>
                    <th className="px-2 py-2 text-left font-medium">overlap area</th>
                    <th className="px-2 py-2 text-left font-medium">basis</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {resp.result.suspects.map((s) => (
                    <tr key={`suspect-${s.a}|${s.b}`} className="hover:bg-zinc-900/60">
                      <td className="px-2 py-1.5 font-medium text-zinc-200">{s.a}</td>
                      <td className="px-2 py-1.5 font-medium text-zinc-200">{s.b}</td>
                      <td className="px-2 py-1.5">
                        <Badge variant="outline" className="border-amber-700 bg-amber-600/20 text-amber-300 hover:bg-amber-600/30">suspect</Badge>
                      </td>
                      <td className="px-2 py-1.5 text-zinc-400">unknown (not measured)</td>
                      <td className="px-2 py-1.5 text-zinc-400">{s.basis}</td>
                    </tr>
                  ))}
                  {resp.result.suspects.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-zinc-500">
                        No suspect pairs under the centroid approximation.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
            <div className="overflow-x-auto rounded-md border border-zinc-800">
              <table className="w-full min-w-[420px] text-xs" aria-label="exact duplicate pairs">
                <thead className="bg-zinc-900 text-zinc-400">
                  <tr>
                    <th className="px-2 py-2 text-left font-medium">first parcel</th>
                    <th className="px-2 py-2 text-left font-medium">duplicate</th>
                    <th className="px-2 py-2 text-left font-medium">basis</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {resp.result.duplicates.map((d) => (
                    <tr key={`dup-${d.a}|${d.b}`} className="hover:bg-zinc-900/60">
                      <td className="px-2 py-1.5 font-medium text-zinc-200">{d.a}</td>
                      <td className="px-2 py-1.5 font-medium text-zinc-200">{d.b}</td>
                      <td className="px-2 py-1.5">
                        <Badge variant="outline" className="border-rose-800 bg-rose-950/50 text-rose-300 hover:bg-rose-950/60">{d.basis}</Badge>
                      </td>
                    </tr>
                  ))}
                  {resp.result.duplicates.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-3 py-6 text-center text-zinc-500">
                        No identical ring sequences found.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>
        </Panel>
      ) : null}

      {resp?.operation === "gaps" ? (
        <Panel title="Gaps within convex hull">
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label="hull area" value={`${fmtNumber(resp.result.hullAreaM2, 1)} m²`} sub={`${resp.result.hullVertexCount} hull vertices`} />
              <Stat label="parcel area sum" value={`${fmtNumber(resp.result.parcelAreaSumM2, 1)} m²`} sub={`${resp.result.parcelCount} parcels`} />
              <Stat
                label="gap area"
                value={`${fmtNumber(resp.result.gapAreaM2, 1)} m²`}
                sub={resp.result.gapAreaM2 >= 0 ? "hull residual" : "negative: parcels overlap or duplicate"}
              />
              <Stat label="gap share" value={`${fmtNumber(resp.result.hullAreaM2 > 0 ? (resp.result.gapAreaM2 / resp.result.hullAreaM2) * 100 : 0, 2)} %`} sub="of hull area" />
            </div>
            <div className="rounded-md border border-amber-800 bg-amber-950/30 px-3 py-2" role="note">
              <p className="break-words text-xs leading-relaxed text-amber-200">{resp.result.method}</p>
            </div>
            {notesBlock(resp.result.notes.slice(1), "gap method notes")}
            <details className="rounded-md border border-zinc-800 bg-zinc-900/40 px-3 py-2" aria-label="hull coordinates">
              <summary className="cursor-pointer text-xs font-medium text-zinc-400">hull coordinates (lon, lat)</summary>
              <pre className="mt-1.5 max-h-48 overflow-auto whitespace-pre-wrap break-words text-[11px] leading-relaxed text-zinc-400">
                {resp.result.hullCoordinates.map((p) => `${p[0].toFixed(6)}, ${p[1].toFixed(6)}`).join("\n")}
              </pre>
            </details>
          </div>
        </Panel>
      ) : null}

      {resp?.operation === "lookup" ? (
        <Panel title={`Lookup "${resp.result.query}": ${resp.result.matches.length} of ${resp.result.totalParcels} parcels`}>
          <div className="grid gap-3">
            <ParcelTable rows={resp.result.matches} resetKey={`${resetKey}|${resp.result.query}`} />
          </div>
        </Panel>
      ) : null}
    </div>
  );
}
