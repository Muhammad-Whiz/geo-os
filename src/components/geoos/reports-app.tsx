"use client";

// GEO OS Reports app: composes a professional report document from real
// datasets (GeoOsDataset rows) and an optional open project (GeoOsProject),
// previews it in a style-isolated iframe, saves the definition through
// SystemSetting keys "geoos-report:<id>", reloads saved definitions, downloads
// the rendered document as a standalone .html file, and prints it.
//
// Print approach (documented on purpose): the rendered HTML goes into a
// dedicated hidden iframe via srcdoc and window.print() is called on that
// frame's contentWindow. The report carries its own inline print CSS (@page
// A4 margins, white background) so the app chrome never prints and no global
// print stylesheet is needed. If the frame path is unavailable (rare embed
// restrictions) the same HTML is opened in a popup window and printed there;
// if popups are blocked the failure surfaces verbatim.
//
// Map snapshot source (documented on purpose): the live map unmounts when the
// Reports app is active, so a live canvas capture is not possible from here.
// The snapshot is therefore a real image the author supplies (PNG/JPEG/WEBP
// file picked locally, read as a data URL). It is validated as data:image/*
// server-side and dropped with a verbatim warning otherwise.
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { Panel, downloadText } from "./shared-ui";
import type { ComposedReportDoc, ReportInput } from "@/lib/geoos/report-builder";

type DatasetRow = {
  id: string;
  name: string;
  format: string;
  featureCount: number;
};

type SavedRow = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  error?: string;
};

type SectionFlags = { project: boolean; analysis: boolean; notes: boolean; mapSnapshot: boolean };

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "report";
}

export function ReportsApp() {
  const { toast } = useToast();

  // builder form state
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [author, setAuthor] = useState("");
  const [date, setDate] = useState("");
  const [datasetIds, setDatasetIds] = useState<string[]>([]);
  const [sections, setSections] = useState<SectionFlags>({ project: true, analysis: true, notes: true, mapSnapshot: false });
  const [notes, setNotes] = useState("");
  const [blocks, setBlocks] = useState<{ label: string; json: string }[]>([]);
  const [blockLabel, setBlockLabel] = useState("");
  const [blockJson, setBlockJson] = useState("");
  const [snapshot, setSnapshot] = useState<string | null>(null);

  // data state
  const [datasets, setDatasets] = useState<DatasetRow[] | null>(null);
  const [datasetsErr, setDatasetsErr] = useState<string | null>(null);
  const [savedList, setSavedList] = useState<SavedRow[] | null>(null);
  const [savedErr, setSavedErr] = useState<string | null>(null);
  const [composed, setComposed] = useState<ComposedReportDoc | null>(null);
  const [html, setHtml] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // fill the date after mount to keep SSR hydration deterministic
  useEffect(() => {
    setDate(new Date().toISOString().slice(0, 10));
  }, []);

  const refreshDatasets = useCallback(async () => {
    try {
      const res = await fetch("/api/geoos/datasets");
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setDatasets(body.datasets ?? []);
      setDatasetsErr(null);
    } catch (e) {
      setDatasetsErr(e instanceof Error ? e.message : String(e));
      setDatasets([]);
    }
  }, []);

  const refreshSaved = useCallback(async () => {
    try {
      const res = await fetch("/api/geoos/reports?list=1");
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setSavedList(body.reports ?? []);
      setSavedErr(null);
    } catch (e) {
      setSavedErr(e instanceof Error ? e.message : String(e));
      setSavedList([]);
    }
  }, []);

  useEffect(() => {
    refreshDatasets();
    refreshSaved();
  }, [refreshDatasets, refreshSaved]);

  function buildInput(): ReportInput {
    return {
      header: { title, subtitle, author, date },
      project: { datasetIds, projectId: null },
      sections,
      analysisBlocks: blocks,
      notes,
      mapSnapshot: sections.mapSnapshot ? snapshot : null,
    };
  }

  async function postAction(action: string, doc: unknown): Promise<{ ok: boolean; status: number; body: { error?: string; doc?: ComposedReportDoc; html?: string; id?: string; key?: string } }> {
    const res = await fetch("/api/geoos/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, doc }),
    });
    const body = await res.json();
    return { ok: res.ok, status: res.status, body };
  }

  async function composeAndPreview() {
    setError(null);
    setBusy("compose");
    try {
      const r1 = await postAction("compose", buildInput());
      if (!r1.ok) throw new Error(r1.body.error ?? `HTTP ${r1.status}`);
      const doc = r1.body.doc as ComposedReportDoc;
      setComposed(doc);
      const r2 = await postAction("render", doc);
      if (!r2.ok) throw new Error(r2.body.error ?? `HTTP ${r2.status}`);
      setHtml(r2.body.html ?? null);
      toast({ title: "Report composed", description: `${doc.datasets.length} dataset row(s) fetched from the database` });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function ensureComposed(): Promise<ComposedReportDoc> {
    if (composed) return composed;
    const r1 = await postAction("compose", buildInput());
    if (!r1.ok) throw new Error(r1.body.error ?? `HTTP ${r1.status}`);
    const doc = r1.body.doc as ComposedReportDoc;
    setComposed(doc);
    return doc;
  }

  async function ensureHtml(): Promise<string> {
    if (html) return html;
    const doc = await ensureComposed();
    const r2 = await postAction("render", doc);
    if (!r2.ok) throw new Error(r2.body.error ?? `HTTP ${r2.status}`);
    const rendered = r2.body.html ?? "";
    setHtml(rendered);
    return rendered;
  }

  async function saveReport() {
    if (!title.trim()) return toast({ title: "A report title is required before saving", variant: "destructive" });
    setError(null);
    setBusy("save");
    try {
      const doc = await ensureComposed();
      const r = await postAction("save", doc);
      if (!r.ok) throw new Error(r.body.error ?? `HTTP ${r.status}`);
      toast({ title: "Report definition saved", description: `SystemSetting key ${r.body.key}` });
      refreshSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function loadSaved(id: string) {
    setError(null);
    setBusy("load");
    try {
      const res = await fetch(`/api/geoos/reports?id=${encodeURIComponent(id)}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      const doc = body.doc as ComposedReportDoc;
      hydrateFromDoc(doc);
      const r2 = await postAction("render", doc);
      if (!r2.ok) throw new Error(r2.body.error ?? `HTTP ${r2.status}`);
      setHtml(r2.body.html ?? null);
      toast({ title: "Report loaded", description: doc.header.title });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  function hydrateFromDoc(doc: ComposedReportDoc) {
    setTitle(doc.header.title);
    setSubtitle(doc.header.subtitle);
    setAuthor(doc.header.author);
    setDate(doc.header.date);
    setDatasetIds(doc.datasetIds ?? []);
    setSections({ ...doc.sections });
    setNotes(doc.notes ?? "");
    setBlocks(
      (doc.analysis?.blocks ?? []).map((b) => ({
        label: b.label,
        json: b.parseError ? b.raw : b.raw && b.raw.trim() ? b.raw : JSON.stringify(b.data ?? null, null, 2),
      })),
    );
    setSnapshot(doc.mapSnapshot ?? null);
    setComposed(doc);
  }

  async function downloadHtml() {
    setError(null);
    setBusy("download");
    try {
      const rendered = await ensureHtml();
      const doc = composed as ComposedReportDoc;
      downloadText(`geoos-report-${slugify(doc.header.title)}.html`, rendered, "text/html");
      toast({ title: "HTML downloaded", description: "standalone file, opens and prints on its own" });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  // Print: dedicated hidden iframe (see the header comment for the rationale).
  function printReport() {
    const rendered = html;
    if (!rendered) {
      toast({ title: "Compose the report first", description: "the print pipeline renders the same HTML the preview shows" });
      return;
    }
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.setAttribute("title", "report print frame");
    frame.style.position = "fixed";
    frame.style.right = "0";
    frame.style.bottom = "0";
    frame.style.width = "0";
    frame.style.height = "0";
    frame.style.border = "0";
    frame.style.visibility = "hidden";
    document.body.appendChild(frame);
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      window.removeEventListener("afterprint", cleanup);
      setTimeout(() => frame.remove(), 500);
    };
    frame.onload = () => {
      try {
        const win = frame.contentWindow;
        if (!win || typeof win.print !== "function") throw new Error("the print frame did not expose a printable window");
        window.addEventListener("afterprint", cleanup);
        win.focus();
        win.print();
        // Safari does not always fire afterprint: schedule a lazy cleanup
        setTimeout(cleanup, 60_000);
      } catch (e) {
        cleanup();
        // fallback: popup window with the same standalone HTML
        const popup = window.open("", "_blank");
        if (!popup) {
          setError(`print frame failed verbatim: ${(e as Error).message}; popup fallback was blocked by the browser`);
          return;
        }
        popup.document.open();
        popup.document.write(rendered);
        popup.document.close();
        popup.focus();
        popup.print();
      }
    };
    frame.srcdoc = rendered;
  }

  function toggleDataset(id: string) {
    setDatasetIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function addBlock() {
    if (!blockJson.trim()) return toast({ title: "Paste JSON for the analysis block first", variant: "destructive" });
    setBlocks((prev) => [...prev, { label: blockLabel.trim() || `analysis block ${prev.length + 1}`, json: blockJson }]);
    setBlockLabel("");
    setBlockJson("");
  }

  function onSnapshotFile(ev: React.ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!dataUrl.startsWith("data:image/")) {
        toast({ title: "The picked file is not an image", description: "expected PNG, JPEG or WEBP", variant: "destructive" });
        return;
      }
      setSnapshot(dataUrl);
      setSections((s) => ({ ...s, mapSnapshot: true }));
      toast({ title: "Map snapshot attached", description: `${file.name} (${(dataUrl.length / 1024).toFixed(0)} KB as data URL)` });
    };
    reader.onerror = () => toast({ title: "File read failed", description: reader.error?.message ?? "unknown FileReader error", variant: "destructive" });
    reader.readAsDataURL(file);
    ev.target.value = "";
  }

  const matchSummary = composed
    ? `${composed.datasets.filter((d) => d.match === true).length}/${composed.datasets.length} dataset(s) stored vs recomputed match`
    : null;

  return (
    <div className="grid gap-4">
      <Panel
        title="Report builder"
        actions={
          <>
            <Button size="sm" onClick={composeAndPreview} disabled={busy !== null || !title.trim()} aria-label="compose report and refresh preview">
              {busy === "compose" ? "Composing..." : "Compose and preview"}
            </Button>
            <Button size="sm" variant="outline" onClick={saveReport} disabled={busy !== null || !title.trim()} aria-label="save report definition">
              {busy === "save" ? "Saving..." : "Save definition"}
            </Button>
            <Button size="sm" variant="outline" onClick={downloadHtml} disabled={busy !== null || !title.trim()} aria-label="download report as standalone html">
              {busy === "download" ? "Preparing..." : "Download HTML"}
            </Button>
            <Button size="sm" variant="outline" onClick={printReport} disabled={!html} aria-label="print report">
              Print
            </Button>
          </>
        }
      >
        {error ? (
          <p className="mb-3 rounded-md border border-rose-800 bg-rose-950/40 px-3 py-2 text-xs text-rose-300" role="alert">
            {error}
          </p>
        ) : null}

        <div className="grid gap-3 md:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="report-title" className="text-xs text-zinc-400">Title</Label>
            <Input id="report-title" className="h-9" placeholder="e.g. Karachi survey progress report" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="report title" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="report-subtitle" className="text-xs text-zinc-400">Subtitle</Label>
            <Input id="report-subtitle" className="h-9" placeholder="optional subtitle" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} aria-label="report subtitle" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="report-author" className="text-xs text-zinc-400">Author</Label>
            <Input id="report-author" className="h-9" placeholder="author name" value={author} onChange={(e) => setAuthor(e.target.value)} aria-label="report author" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="report-date" className="text-xs text-zinc-400">Report date</Label>
            <Input id="report-date" className="h-9" type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="report date" />
          </div>
        </div>

        <div className="mt-4 grid gap-1.5">
          <Label className="text-xs text-zinc-400">Datasets (fetched live from the database at compose time)</Label>
          {datasetsErr ? (
            <p className="text-xs text-rose-300" role="alert">Dataset list error: {datasetsErr}</p>
          ) : null}
          {datasets === null ? (
            <p className="animate-pulse text-xs text-zinc-500">Loading datasets...</p>
          ) : datasets.length === 0 ? (
            <p className="text-xs text-zinc-500">No datasets yet. Import one in the Data app first.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setDatasetIds(datasets.map((d) => d.id))} aria-label="select all datasets">Select all</Button>
                <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setDatasetIds([])} aria-label="clear dataset selection">Clear</Button>
                <span className="text-xs text-zinc-500">{datasetIds.length} selected</span>
              </div>
              <ul className="max-h-48 space-y-1 overflow-y-auto rounded-md border border-zinc-800 bg-zinc-900/80 p-2 scrollbar-thin">
                {datasets.map((d) => (
                  <li key={d.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      id={`report-ds-${d.id}`}
                      checked={datasetIds.includes(d.id)}
                      onChange={() => toggleDataset(d.id)}
                      className="accent-emerald-500"
                      aria-label={`include dataset ${d.name} in the report`}
                    />
                    <label htmlFor={`report-ds-${d.id}`} className="min-w-0 flex-1 cursor-pointer truncate text-zinc-300">
                      {d.name} <span className="text-xs text-zinc-500">({d.format}, {d.featureCount} features)</span>
                    </label>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="text-xs uppercase tracking-wider text-zinc-500">Sections</span>
          {(
            [
              ["project", "Project + dataset inventory"],
              ["analysis", "Analysis"],
              ["notes", "Notes"],
              ["mapSnapshot", "Map snapshot"],
            ] as [keyof SectionFlags, string][]
          ).map(([key, label]) => (
            <label key={key} className="flex cursor-pointer items-center gap-1.5 text-sm text-zinc-300">
              <input
                type="checkbox"
                checked={sections[key]}
                onChange={(e) => setSections((s) => ({ ...s, [key]: e.target.checked }))}
                className="accent-emerald-500"
                aria-label={`toggle ${label} section`}
              />
              {label}
            </label>
          ))}
        </div>

        <div className="mt-4 grid gap-1.5">
          <Label htmlFor="report-notes" className="text-xs text-zinc-400">Notes (blank line separates paragraphs)</Label>
          <Textarea id="report-notes" rows={3} placeholder="free text carried into the report verbatim" value={notes} onChange={(e) => setNotes(e.target.value)} aria-label="report notes" className="resize-y" />
        </div>

        <div className="mt-4 grid gap-2">
          <Label className="text-xs text-zinc-400">Analysis blocks (pasted JSON, parsed server-side, failures reported verbatim)</Label>
          {blocks.length ? (
            <ul className="grid gap-1.5">
              {blocks.map((b, i) => (
                <li key={`${b.label}-${i}`} className="flex items-center gap-2 rounded-md border border-zinc-800 bg-zinc-900/80 px-2.5 py-1.5 text-xs text-zinc-300">
                  <span className="font-medium">{b.label}</span>
                  <span className="text-zinc-500">{b.json.length} chars</span>
                  <Button size="sm" variant="ghost" className="ml-auto h-6 px-2 text-xs text-rose-400" onClick={() => setBlocks((prev) => prev.filter((_, j) => j !== i))} aria-label={`remove analysis block ${b.label}`}>
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-zinc-500">No analysis blocks pasted.</p>
          )}
          <div className="grid gap-2 md:grid-cols-[180px_1fr_auto]">
            <Input className="h-9" placeholder="block label" value={blockLabel} onChange={(e) => setBlockLabel(e.target.value)} aria-label="analysis block label" />
            <Textarea rows={2} placeholder='{"crs": "EPSG:4326", "reviewed": true}' value={blockJson} onChange={(e) => setBlockJson(e.target.value)} aria-label="analysis block json" className="resize-y font-mono text-xs" />
            <Button variant="outline" className="h-9" onClick={addBlock} aria-label="add analysis block">Add block</Button>
          </div>
        </div>

        <div className="mt-4 grid gap-1.5">
          <Label htmlFor="report-snapshot" className="text-xs text-zinc-400">Map snapshot (optional PNG/JPEG/WEBP; embedded as a data URL)</Label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              id="report-snapshot"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={onSnapshotFile}
              aria-label="map snapshot image file"
              className="text-xs text-zinc-400 file:mr-2 file:cursor-pointer file:rounded-md file:border-0 file:bg-zinc-800 file:px-2 file:py-1.5 file:text-xs file:text-zinc-200"
            />
            {snapshot ? (
              <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-rose-400" onClick={() => { setSnapshot(null); setSections((s) => ({ ...s, mapSnapshot: false })); }} aria-label="remove map snapshot">
                Remove snapshot
              </Button>
            ) : null}
            {snapshot ? <span className="text-xs text-zinc-500">attached ({(snapshot.length / 1024).toFixed(0)} KB)</span> : null}
          </div>
          <p className="text-xs text-zinc-500">The live map unmounts while Reports is open, so capture an image from the map or print sheet first and attach it here.</p>
        </div>
      </Panel>

      <Panel
        title="Preview"
        actions={
          matchSummary ? (
            <span className="text-xs text-zinc-400" role="status">{matchSummary}</span>
          ) : null
        }
      >
        {composed?.warnings.length ? (
          <ul className="mb-3 list-disc rounded-md border border-amber-800 bg-amber-950/30 px-6 py-2 text-xs text-amber-300" role="alert">
            {composed.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        ) : null}
        {composed?.datasets.some((d) => d.error) ? (
          <p className="mb-3 text-xs text-rose-300" role="alert">
            Dataset rows carrying verbatim errors are listed inside the report inventory; they are never blanked out.
          </p>
        ) : null}
        <div className="overflow-hidden rounded-lg border border-zinc-800 bg-white">
          {html ? (
            <iframe
              title="report preview"
              aria-label="report preview"
              srcDoc={html}
              className="block h-[560px] w-full bg-white"
            />
          ) : (
            <div className="grid h-[280px] place-items-center px-4 text-center text-sm text-zinc-500" aria-label="report preview placeholder">
              Compose a report to see the printable preview here. The preview renders the exact standalone HTML that download and print use.
            </div>
          )}
        </div>
        {composed ? (
          <p className="mt-2 text-xs text-zinc-500" role="status">
            Report id <span className="font-mono">{composed.id}</span> | composed {composed.createdAt} | {composed.datasets.length} dataset row(s), {composed.analysis.blocks.length} analysis block(s)
          </p>
        ) : null}
      </Panel>

      <Panel
        title="Saved reports"
        actions={
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={refreshSaved} aria-label="refresh saved report list">Refresh</Button>
        }
      >
        {savedErr ? <p className="mb-2 text-xs text-rose-300" role="alert">Saved list error: {savedErr}</p> : null}
        {savedList === null ? (
          <p className="animate-pulse text-sm text-zinc-500">Loading saved reports...</p>
        ) : savedList.length === 0 ? (
          <p className="text-sm text-zinc-500">No saved report definitions yet. Save one to persist it under a geoos-report key.</p>
        ) : (
          <ul className="grid max-h-72 gap-2 overflow-y-auto pr-1 scrollbar-thin">
            {savedList.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <span className="font-medium text-zinc-200">{r.title}</span>
                  <span className="block truncate text-xs text-zinc-500" title={r.id}>
                    id <span className="font-mono">{r.id}</span> | created {r.createdAt}
                    {r.error ? ` | ${r.error}` : ""}
                  </span>
                </div>
                <Button size="sm" variant="outline" onClick={() => loadSaved(r.id)} disabled={busy !== null} aria-label={`load saved report ${r.title}`}>
                  {busy === "load" ? "Loading..." : "Load"}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
