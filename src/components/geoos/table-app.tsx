"use client";

// GEO OS attribute table editor: dataset picker, server-side paginated and
// filtered feature rows, per-feature property editing guarded by
// ifMatchSizeBytes, delete and duplicate actions, geometry inspect, and live
// recomputed counters with a stored-vs-recomputed consistency badge.
// The row index is the 0-based position inside the stored FeatureCollection,
// which is the same index the feature API accepts.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { Panel } from "./shared-ui";

type DatasetSummary = {
  id: string;
  name: string;
  format: string;
  featureCount: number;
  pointCount: number;
  lineCount: number;
  polygonCount: number;
  sizeBytes: number;
  createdAt: string;
};

type Counters = {
  featureCount: number;
  pointCount: number;
  lineCount: number;
  polygonCount: number;
  sizeBytes: number;
};

type FeatureRow = {
  index: number;
  id?: string | number;
  geometryType: string | null;
  properties: Record<string, unknown>;
};

type FeaturesResponse = {
  dataset: DatasetSummary;
  recomputed: Counters;
  features: FeatureRow[];
  total: number;
  page: number;
  pageSize: number;
  q: string;
};

type GeoFeature = {
  type: "Feature";
  geometry: { type: string; coordinates: unknown } | null;
  properties: Record<string, unknown> | null;
  id?: string | number;
};

type PropKind = "string" | "number" | "boolean" | "null";
type PropRow = { key: string; kind: PropKind; text: string; bool: boolean };
type Editing = { index: number; rows: PropRow[]; err: string | null };
type Inspecting = { index: number; geometryType: string | null; json: string };
type Deleting = { index: number; geometryType: string | null; err: string | null };

const PAGE_SIZES = [25, 50, 100];
const MAX_COLUMNS = 15;

function seedRows(props: Record<string, unknown>): PropRow[] {
  return Object.entries(props).map(([key, v]) => {
    if (typeof v === "number") return { key, kind: "number" as PropKind, text: String(v), bool: false };
    if (typeof v === "boolean") return { key, kind: "boolean" as PropKind, text: "", bool: v };
    if (v === null || v === undefined) return { key, kind: "null" as PropKind, text: "", bool: false };
    if (typeof v === "string") return { key, kind: "string" as PropKind, text: v, bool: false };
    // imported data can carry nested values; editing them as their JSON text
    // keeps every byte visible and stores them back as strings on save
    return { key, kind: "string" as PropKind, text: JSON.stringify(v), bool: false };
  });
}

function buildProperties(rows: PropRow[]): { ok: true; value: Record<string, string | number | boolean | null> } | { ok: false; message: string } {
  const out: Record<string, string | number | boolean | null> = {};
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const key = r.key.trim();
    if (!key) return { ok: false, message: `property ${i + 1}: the key cannot be empty` };
    if (key in out) return { ok: false, message: `duplicate property key "${key}" after edits; merge or rename the rows first` };
    if (r.kind === "number") {
      const n = Number(r.text.trim());
      if (r.text.trim() === "" || !Number.isFinite(n)) return { ok: false, message: `property "${key}": "${r.text}" is not a finite number` };
      out[key] = n;
    } else if (r.kind === "boolean") {
      out[key] = r.bool;
    } else if (r.kind === "null") {
      out[key] = null;
    } else {
      out[key] = r.text;
    }
  }
  return { ok: true, value: out };
}

function fmtCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") {
    try {
      return JSON.stringify(v);
    } catch {
      return String(v);
    }
  }
  return String(v);
}

function chipClass(type: string | null): string {
  if (!type) return "border-zinc-700 bg-zinc-800/40 text-zinc-500";
  if (type === "Point" || type === "MultiPoint") return "border-sky-800 bg-sky-950/50 text-sky-300";
  if (type === "LineString" || type === "MultiLineString") return "border-violet-800 bg-violet-950/50 text-violet-300";
  if (type === "Polygon" || type === "MultiPolygon") return "border-emerald-800 bg-emerald-950/50 text-emerald-300";
  return "border-amber-800 bg-amber-950/50 text-amber-300";
}

function GeometryChip({ type }: { type: string | null }) {
  return (
    <span className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide ${chipClass(type)}`}>
      {type ?? "none"}
    </span>
  );
}

export function TableApp() {
  const { toast } = useToast();
  const [datasets, setDatasets] = useState<DatasetSummary[] | null>(null);
  const [listErr, setListErr] = useState<string | null>(null);
  const [dsId, setDsId] = useState<string>("");
  const [data, setData] = useState<FeaturesResponse | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<Deleting | null>(null);
  const [inspecting, setInspecting] = useState<Inspecting | null>(null);
  const [tick, setTick] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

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

  // debounce the filter input before it hits the server
  useEffect(() => {
    const t = setTimeout(() => {
      const next = qInput.trim();
      setQ((prev) => {
        if (prev !== next) setPage(1);
        return next;
      });
    }, 300);
    return () => clearTimeout(t);
  }, [qInput]);

  const loadPage = useCallback(async () => {
    if (!dsId) {
      setData(null);
      return;
    }
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (q) params.set("q", q);
      const res = await fetch(`/api/geoos/datasets/${dsId}/features?${params.toString()}`, { signal: ac.signal });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setData(body as FeaturesResponse);
      setBanner(null);
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      setBanner(e instanceof Error ? e.message : String(e));
    } finally {
      if (abortRef.current === ac) setLoading(false);
    }
  }, [dsId, page, pageSize, q]);

  useEffect(() => {
    loadPage();
    return () => abortRef.current?.abort();
  }, [loadPage, tick]);

  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / pageSize));
  // clamp the page after deletes shrink the result set
  useEffect(() => {
    if (data && data.total > 0 && page > totalPages) setPage(totalPages);
  }, [data, page, totalPages]);

  const refetch = useCallback(() => setTick((t) => t + 1), []);

  const pickDataset = useCallback((id: string) => {
    setDsId(id);
    setPage(1);
    setQInput("");
    setQ("");
    setData(null);
    setBanner(null);
  }, []);

  const cols = useMemo(() => {
    const s: string[] = [];
    const seen = new Set<string>();
    for (const r of data?.features ?? []) {
      for (const k of Object.keys(r.properties)) {
        if (!seen.has(k)) {
          seen.add(k);
          s.push(k);
        }
      }
    }
    return s.slice(0, MAX_COLUMNS);
  }, [data]);

  const getStoredFeature = useCallback(
    async (index: number): Promise<GeoFeature> => {
      const res = await fetch(`/api/geoos/datasets/${dsId}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      const feats = ((body.dataset?.geojson?.features ?? []) as GeoFeature[]) ?? [];
      const f = feats[index];
      if (!f) throw new Error(`feature ${index} is not present in the stored dataset (it may have changed); reload and retry`);
      return f;
    },
    [dsId]
  );

  const openEdit = useCallback((row: FeatureRow) => {
    setEditing({ index: row.index, rows: seedRows(row.properties), err: null });
  }, []);

  const saveEdit = useCallback(async () => {
    if (!editing || !data) return;
    const props = buildProperties(editing.rows);
    if (!props.ok) {
      setEditing({ ...editing, err: props.message });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/geoos/datasets/${dsId}/features`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ index: editing.index, properties: props.value, ifMatchSizeBytes: data.dataset.sizeBytes }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      toast({ title: `Feature ${editing.index} properties saved`, description: `${Object.keys(props.value).length} keys, sizeBytes now ${body.recomputed.sizeBytes}` });
      setEditing(null);
      refetch();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setEditing((prev) => (prev ? { ...prev, err: msg } : prev));
      setBanner(msg);
      refetch(); // refresh stored sizeBytes so a retry after 409 can succeed
    } finally {
      setBusy(false);
    }
  }, [editing, data, dsId, toast, refetch]);

  const confirmDelete = useCallback(
    async () => {
      if (!deleting || !data) return;
      setBusy(true);
      try {
        const res = await fetch(`/api/geoos/datasets/${dsId}/features`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ index: deleting.index, ifMatchSizeBytes: data.dataset.sizeBytes }),
        });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        toast({ title: `Feature ${deleting.index} deleted`, description: `featureCount now ${body.recomputed.featureCount}, sizeBytes now ${body.recomputed.sizeBytes}` });
        setDeleting(null);
        refetch();
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setDeleting((prev) => (prev ? { ...prev, err: msg } : prev));
        setBanner(msg);
        refetch();
      } finally {
        setBusy(false);
      }
    },
    [deleting, data, dsId, toast, refetch]
  );

  const duplicate = useCallback(
    async (row: FeatureRow) => {
      setBusy(true);
      try {
        const feature = await getStoredFeature(row.index);
        const res = await fetch(`/api/geoos/datasets/${dsId}/features`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ feature }),
        });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        toast({ title: `Feature ${row.index} duplicated`, description: `appended as row ${body.index}, featureCount now ${body.recomputed.featureCount}` });
        setPage(Math.max(1, Math.ceil((body.recomputed.featureCount as number) / pageSize)));
        refetch();
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setBanner(msg);
        toast({ title: "Duplicate failed", description: msg, variant: "destructive" });
      } finally {
        setBusy(false);
      }
    },
    [dsId, getStoredFeature, pageSize, toast, refetch]
  );

  const inspect = useCallback(
    async (row: FeatureRow) => {
      setBusy(true);
      try {
        const f = await getStoredFeature(row.index);
        setInspecting({
          index: row.index,
          geometryType: f.geometry?.type ?? null,
          json: JSON.stringify({ id: f.id, type: f.type, geometry: f.geometry, properties: f.properties }, null, 2),
        });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setBanner(msg);
        toast({ title: "Inspect failed", description: msg, variant: "destructive" });
      } finally {
        setBusy(false);
      }
    },
    [getStoredFeature, toast]
  );

  const consistent = !!data &&
    data.dataset.featureCount === data.recomputed.featureCount &&
    data.dataset.pointCount === data.recomputed.pointCount &&
    data.dataset.lineCount === data.recomputed.lineCount &&
    data.dataset.polygonCount === data.recomputed.polygonCount &&
    data.dataset.sizeBytes === data.recomputed.sizeBytes;

  return (
    <div className="grid gap-4">
      <Panel
        title="Attribute table editor"
        actions={
          <Button size="sm" variant="outline" onClick={() => { refreshList(); refetch(); }} disabled={loading}>
            Reload
          </Button>
        }
      >
        <div className="grid gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Select value={dsId || undefined} onValueChange={pickDataset}>
              <SelectTrigger className="h-8 w-[260px] max-w-[62vw]" aria-label="select dataset">
                <SelectValue placeholder="pick a dataset" />
              </SelectTrigger>
              <SelectContent>
                {(datasets ?? []).map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.name} ({d.featureCount})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              className="h-8 w-52 max-w-[55vw]"
              placeholder="filter property values"
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
              aria-label="filter property values"
            />
            <Select value={String(pageSize)} onValueChange={(v) => { setPageSize(Number(v)); setPage(1); }}>
              <SelectTrigger className="h-8 w-[112px]" aria-label="rows per page">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAGE_SIZES.map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n} / page
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {listErr ? (
            <p className="text-sm text-rose-300" role="alert">
              Dataset list error: {listErr}
            </p>
          ) : null}

          {banner ? (
            <div className="flex items-start justify-between gap-2 rounded-md border border-rose-900 bg-rose-950/40 px-3 py-2" role="alert">
              <p className="min-w-0 break-words text-xs text-rose-200">{banner}</p>
              <button type="button" className="shrink-0 text-xs text-rose-300 hover:text-rose-100" aria-label="dismiss error" onClick={() => setBanner(null)}>
                X
              </button>
            </div>
          ) : null}

          {data ? (
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400" role="status">
              <span className="font-medium text-zinc-200">{data.dataset.name}</span>
              <span className="rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] uppercase text-zinc-400">{data.dataset.format}</span>
              <span>
                features <span className="font-semibold text-zinc-100">{data.recomputed.featureCount}</span> | points {data.recomputed.pointCount} | lines {data.recomputed.lineCount} | polygons {data.recomputed.polygonCount} | {(data.recomputed.sizeBytes / 1024).toFixed(1)} KB ({data.recomputed.sizeBytes.toLocaleString()} B)
              </span>
              {consistent ? (
                <Badge variant="outline" className="border-emerald-700 bg-emerald-600/20 text-emerald-300 hover:bg-emerald-600/30">
                  consistent
                </Badge>
              ) : (
                <Badge
                  variant="outline"
                  className="border-amber-700 bg-amber-600/20 text-amber-300 hover:bg-amber-600/30"
                  title={`stored featureCount ${data.dataset.featureCount}, sizeBytes ${data.dataset.sizeBytes} differ from recomputed`}
                >
                  out of sync
                </Badge>
              )}
              {loading ? <span className="animate-pulse">loading...</span> : null}
            </div>
          ) : null}

          {!dsId ? (
            <p className="text-sm text-zinc-500">Pick a dataset above to browse and edit its feature attributes.</p>
          ) : data === null && !banner ? (
            <p className="animate-pulse text-sm text-zinc-500" role="status">Loading features...</p>
          ) : data ? (
            <>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-400">
                <Button size="sm" variant="outline" className="h-7" disabled={page <= 1 || loading} onClick={() => setPage(1)}>
                  First
                </Button>
                <Button size="sm" variant="outline" className="h-7" disabled={page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                  Prev
                </Button>
                <span>
                  page {data.page} of {totalPages} ({data.total.toLocaleString()} {q ? `filtered of ${data.recomputed.featureCount}` : "rows"})
                </span>
                <Button size="sm" variant="outline" className="h-7" disabled={page >= totalPages || loading} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
                  Next
                </Button>
                <Button size="sm" variant="outline" className="h-7" disabled={page >= totalPages || loading} onClick={() => setPage(totalPages)}>
                  Last
                </Button>
              </div>

              <div className="overflow-x-auto rounded-md border border-zinc-800">
                <table className="w-full min-w-[760px] text-xs" aria-label={`attribute rows of ${data.dataset.name}`}>
                  <thead className="bg-zinc-900 text-zinc-400">
                    <tr>
                      <th className="px-2 py-2 text-left font-medium">row</th>
                      <th className="px-2 py-2 text-left font-medium">geometry</th>
                      {cols.map((c) => (
                        <th key={c} className="max-w-[200px] truncate px-2 py-2 text-left font-medium" title={c}>
                          {c}
                        </th>
                      ))}
                      <th className="px-2 py-2 text-right font-medium">actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/60">
                    {data.features.map((r) => (
                      <tr key={r.index} className="hover:bg-zinc-900/60">
                        <td className="px-2 py-1.5 text-zinc-500">{r.index}</td>
                        <td className="px-2 py-1.5">
                          <GeometryChip type={r.geometryType} />
                        </td>
                        {cols.map((c) => (
                          <td key={c} className="max-w-[200px] truncate px-2 py-1.5 text-zinc-300" title={fmtCell(r.properties[c])}>
                            {fmtCell(r.properties[c])}
                          </td>
                        ))}
                        <td className="whitespace-nowrap px-2 py-1.5 text-right">
                          <div className="inline-flex justify-end gap-1">
                            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => openEdit(r)}>
                              Edit
                            </Button>
                            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={busy} onClick={() => duplicate(r)}>
                              Duplicate
                            </Button>
                            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={busy} onClick={() => inspect(r)}>
                              Inspect
                            </Button>
                            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-rose-400" onClick={() => setDeleting({ index: r.index, geometryType: r.geometryType, err: null })}>
                              Delete
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {data.features.length === 0 ? (
                      <tr>
                        <td colSpan={cols.length + 3} className="px-3 py-6 text-center text-zinc-500">
                          {q ? `No features match "${q}".` : "This dataset has no features."}
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
              {cols.length === MAX_COLUMNS && (
                <p className="text-xs text-zinc-500">Showing the first {MAX_COLUMNS} property columns found on this page.</p>
              )}
            </>
          ) : null}
        </div>
      </Panel>

      <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent aria-describedby={undefined} className="max-w-[calc(100vw-2rem)] border-zinc-700 bg-zinc-950 sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Edit properties: feature {editing?.index}</DialogTitle>
          </DialogHeader>
          <div className="grid max-h-[46vh] gap-2 overflow-y-auto pr-1">
            {editing?.rows.length === 0 ? <p className="text-sm text-zinc-500">No properties. Add one below.</p> : null}
            {editing?.rows.map((r, i) => (
              <div key={i} className="flex flex-wrap items-center gap-1.5">
                <Input
                  className="h-8 w-40 sm:w-44"
                  value={r.key}
                  placeholder="key"
                  aria-label={`property ${i + 1} key`}
                  onChange={(e) => setEditing((prev) => (prev ? { ...prev, rows: prev.rows.map((row, ri) => (ri === i ? { ...row, key: e.target.value } : row)) } : prev))}
                />
                <Select value={r.kind} onValueChange={(v) => setEditing((prev) => (prev ? { ...prev, rows: prev.rows.map((row, ri) => (ri === i ? { ...row, kind: v as PropKind } : row)) } : prev))}>
                  <SelectTrigger className="h-8 w-[96px]" aria-label={`property ${i + 1} type`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="string">string</SelectItem>
                    <SelectItem value="number">number</SelectItem>
                    <SelectItem value="boolean">boolean</SelectItem>
                    <SelectItem value="null">null</SelectItem>
                  </SelectContent>
                </Select>
                {r.kind === "boolean" ? (
                  <Select value={r.bool ? "true" : "false"} onValueChange={(v) => setEditing((prev) => (prev ? { ...prev, rows: prev.rows.map((row, ri) => (ri === i ? { ...row, bool: v === "true" } : row)) } : prev))}>
                    <SelectTrigger className="h-8 w-24 flex-1" aria-label={`property ${i + 1} value`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="true">true</SelectItem>
                      <SelectItem value="false">false</SelectItem>
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    className="h-8 min-w-[120px] flex-1"
                    value={r.text}
                    disabled={r.kind === "null"}
                    inputMode={r.kind === "number" ? "decimal" : undefined}
                    placeholder={r.kind === "null" ? "null" : "value"}
                    aria-label={`property ${i + 1} value`}
                    onChange={(e) => setEditing((prev) => (prev ? { ...prev, rows: prev.rows.map((row, ri) => (ri === i ? { ...row, text: e.target.value } : row)) } : prev))}
                  />
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  className="px-2 text-rose-400"
                  aria-label={`remove property ${r.key || i + 1}`}
                  onClick={() => setEditing((prev) => (prev ? { ...prev, rows: prev.rows.filter((_, ri) => ri !== i) } : prev))}
                >
                  X
                </Button>
              </div>
            ))}
          </div>
          {editing?.err ? (
            <p className="text-sm text-rose-300" role="alert">
              {editing.err}
            </p>
          ) : null}
          <DialogFooter className="flex-wrap gap-2 sm:gap-2">
            <Button size="sm" variant="outline" onClick={() => setEditing((prev) => (prev ? { ...prev, rows: [...prev.rows, { key: "", kind: "string", text: "", bool: false }] } : prev))}>
              Add property
            </Button>
            <Button size="sm" variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button size="sm" className="bg-emerald-600 text-white hover:bg-emerald-500" onClick={saveEdit} disabled={busy}>
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleting} onOpenChange={(v) => !v && setDeleting(null)}>
        <DialogContent aria-describedby={undefined} className="max-w-[calc(100vw-2rem)] border-zinc-700 bg-zinc-950 sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete feature {deleting?.index}?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-zinc-400">
            This removes the feature from the stored GeoJSON, recomputes the dataset counters and cannot be undone.
          </p>
          {deleting?.err ? (
            <p className="text-sm text-rose-300" role="alert">
              {deleting.err}
            </p>
          ) : null}
          <DialogFooter className="gap-2 sm:gap-2">
            <Button size="sm" variant="outline" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button size="sm" variant="destructive" onClick={confirmDelete} disabled={busy}>
              Delete feature
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!inspecting} onOpenChange={(v) => !v && setInspecting(null)}>
        <DialogContent aria-describedby={undefined} className="max-w-[calc(100vw-2rem)] border-zinc-700 bg-zinc-950 sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              Inspect feature {inspecting?.index} <GeometryChip type={inspecting?.geometryType ?? null} />
            </DialogTitle>
          </DialogHeader>
          <pre
            className="max-h-72 overflow-auto rounded border border-zinc-800 bg-zinc-900 p-2 text-[11px] leading-relaxed text-zinc-300"
            aria-label="feature geometry and properties JSON"
          >
            {inspecting?.json ?? ""}
          </pre>
        </DialogContent>
      </Dialog>
    </div>
  );
}
