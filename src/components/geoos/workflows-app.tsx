"use client";

// GEO OS Workflows app: five real, runnable department playbooks. Pick a
// template, point its dataset inputs at imported datasets, run it, and read
// the per-step results (each step carries an honest status, note and data
// table). Run records come from SystemSetting via /api/geoos/workflows/run.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Panel, Stat, fmtNumber } from "./shared-ui";

// ---------- client-side API types ----------

type WfInput = {
  key: string;
  label: string;
  type: "dataset" | "number";
  required: boolean;
  geometry?: "point" | "line" | "polygon" | "any";
  description: string;
  default?: number;
  min?: number;
  max?: number;
};

type WfTemplate = {
  id: string;
  department: string;
  departmentName: string;
  name: string;
  description: string;
  inputs: WfInput[];
  steps: string[];
  catalogueRefs: string[];
};

type DatasetSummary = {
  id: string;
  name: string;
  format: string;
  featureCount: number;
  pointCount: number;
  lineCount: number;
  polygonCount: number;
  createdAt: string;
};

type StepStatus = "ok" | "skipped" | "failed";

type StepResult = { name: string; status: StepStatus; note: string; data: unknown };

type RunRecord = {
  id: string;
  workflowId: string;
  workflowName: string;
  department: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  params: Record<string, unknown>;
  steps: StepResult[];
  summary: Record<string, unknown> | null;
  status: "ok" | "failed";
  error?: string;
  persistError?: string;
};

type RunMeta = Omit<RunRecord, "steps"> & { stepStatuses: { name: string; status: StepStatus }[] };

// ---------- small presentational helpers ----------

function StatusChip({ status }: { status: StepStatus | "ok" | "failed" }) {
  if (status === "ok") {
    return <Badge variant="outline" className="bg-emerald-600/20 text-emerald-300 border-emerald-700">OK</Badge>;
  }
  if (status === "skipped") {
    return <Badge variant="outline" className="bg-amber-600/20 text-amber-300 border-amber-700">SKIPPED</Badge>;
  }
  return <Badge variant="outline" className="bg-red-600/20 text-red-300 border-red-700">FAILED</Badge>;
}

function fmtTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-US", { dateStyle: "short", timeStyle: "medium" });
}

function KvList({ obj }: { obj: Record<string, unknown> }) {
  const entries = Object.entries(obj).filter(([, v]) => v !== undefined);
  if (!entries.length) return <p className="text-xs text-zinc-500">empty object</p>;
  return (
    <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
      {entries.map(([k, v]) => (
        <div key={k} className="min-w-0 flex gap-2">
          <dt className="shrink-0 text-zinc-500">{k}</dt>
          <dd className="min-w-0 break-words text-zinc-300">
            {v === null
              ? "null"
              : typeof v === "number"
                ? fmtNumber(v, 6)
                : typeof v === "object"
                  ? JSON.stringify(v)
                  : String(v)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function DataTable({ rows }: { rows: Record<string, unknown>[] }) {
  const renderable = rows.filter((r) => r && typeof r === "object" && !Array.isArray(r));
  if (!renderable.length) {
    return <pre className="overflow-x-auto rounded-md border border-zinc-800 bg-zinc-950 p-2 text-xs text-zinc-400">{JSON.stringify(rows, null, 2)}</pre>;
  }
  const cols = Object.keys(renderable[0]).slice(0, 12);
  const shown = renderable.slice(0, 50);
  return (
    <div>
      <div className="max-h-72 overflow-auto rounded-md border border-zinc-800">
        <Table aria-label="Step data table">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {cols.map((c) => (
                <TableHead key={c} className="whitespace-nowrap text-zinc-400">{c}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((r, i) => (
              <TableRow key={i}>
                {cols.map((c) => {
                  const v = r[c];
                  return (
                    <TableCell key={c} className="whitespace-nowrap text-zinc-300">
                      {v === null || v === undefined
                        ? "-"
                        : typeof v === "number"
                          ? fmtNumber(v, 6)
                          : typeof v === "object"
                            ? JSON.stringify(v)
                            : String(v)}
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {renderable.length > 50 ? (
        <p className="mt-1 text-xs text-zinc-500">showing first 50 of {renderable.length} rows</p>
      ) : null}
    </div>
  );
}

function StepDataView({ data }: { data: unknown }) {
  if (data === null || data === undefined) {
    return <p className="text-xs text-zinc-500">no data recorded for this step</p>;
  }
  if (Array.isArray(data)) {
    return <DataTable rows={data as Record<string, unknown>[]} />;
  }
  if (typeof data === "object") {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj.rows)) {
      return (
        <div className="space-y-2">
          <DataTable rows={obj.rows as Record<string, unknown>[]} />
          <KvList obj={Object.fromEntries(Object.entries(obj).filter(([k]) => k !== "rows"))} />
        </div>
      );
    }
    return <KvList obj={obj} />;
  }
  return <p className="text-xs text-zinc-300">{String(data)}</p>;
}

function SummaryStats({ summary }: { summary: Record<string, unknown> }) {
  const stats = Object.entries(summary)
    .filter(([, v]) => v === null || ["string", "number", "boolean"].includes(typeof v))
    .slice(0, 8);
  if (!stats.length) return null;
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
      {stats.map(([k, v]) => (
        <Stat
          key={k}
          label={k}
          value={v === null ? "null" : typeof v === "number" ? fmtNumber(v, 4) : String(v)}
        />
      ))}
    </div>
  );
}

// ---------- main app ----------

function matchesGeometry(ds: DatasetSummary, geometry: WfInput["geometry"]): boolean {
  if (!geometry || geometry === "any") return ds.featureCount > 0;
  if (geometry === "point") return ds.pointCount > 0;
  if (geometry === "line") return ds.lineCount > 0;
  return ds.polygonCount > 0;
}

export function WorkflowsApp() {
  const [templates, setTemplates] = useState<WfTemplate[] | null>(null);
  const [templatesError, setTemplatesError] = useState<string | null>(null);
  const [datasets, setDatasets] = useState<DatasetSummary[] | null>(null);
  const [datasetsError, setDatasetsError] = useState<string | null>(null);
  const [runs, setRuns] = useState<RunMeta[] | null>(null);
  const [runsError, setRunsError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [run, setRun] = useState<RunRecord | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const refreshRuns = useCallback(async () => {
    try {
      const res = await fetch("/api/geoos/workflows/run?runs=1", { cache: "no-store" });
      const body = (await res.json()) as { runs?: RunMeta[]; error?: string };
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setRuns(body.runs ?? []);
      setRunsError(null);
    } catch (e) {
      setRunsError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    fetch("/api/geoos/workflows", { cache: "no-store" })
      .then(async (res) => {
        const body = (await res.json()) as { workflows?: WfTemplate[]; error?: string };
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        setTemplates(body.workflows ?? []);
      })
      .catch((e) => setTemplatesError(e instanceof Error ? e.message : String(e)));
    fetch("/api/geoos/datasets", { cache: "no-store" })
      .then(async (res) => {
        const body = (await res.json()) as { datasets?: DatasetSummary[]; error?: string };
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        setDatasets(body.datasets ?? []);
      })
      .catch((e) => setDatasetsError(e instanceof Error ? e.message : String(e)));
    void refreshRuns();
  }, [refreshRuns]);

  const openTemplate = useMemo(() => templates?.find((t) => t.id === openId) ?? null, [templates, openId]);

  function startConfig(template: WfTemplate) {
    const initial: Record<string, string> = {};
    for (const input of template.inputs) {
      initial[input.key] = input.type === "number" && input.default !== undefined ? String(input.default) : "";
    }
    setForm(initial);
    setRunError(null);
    setOpenId(template.id);
  }

  async function submitRun() {
    const template = openTemplate;
    if (!template) return;
    const params: Record<string, unknown> = {};
    for (const input of template.inputs) {
      const raw = (form[input.key] ?? "").trim();
      if (input.type === "dataset") {
        if (raw && raw !== "none") params[input.key] = raw;
        else if (input.required) {
          setRunError(`${input.label} is required: pick a dataset`);
          return;
        }
      } else {
        if (raw) {
          const n = parseFloat(raw);
          if (Number.isNaN(n)) {
            setRunError(`${input.label} must be a number; got "${raw}"`);
            return;
          }
          params[input.key] = n;
        } else if (input.required) {
          setRunError(`${input.label} is required`);
          return;
        }
      }
    }
    setRunning(true);
    setRunError(null);
    try {
      const res = await fetch("/api/geoos/workflows/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workflowId: template.id, params }),
      });
      const body = (await res.json()) as { run?: RunRecord; error?: string };
      if (!res.ok || !body.run) throw new Error(body.error ?? `HTTP ${res.status}`);
      setRun(body.run);
      setOpenId(null);
      void refreshRuns();
    } catch (e) {
      setRunError(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(false);
    }
  }

  async function viewRun(id: string) {
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/geoos/workflows/run?runId=${encodeURIComponent(id)}`, { cache: "no-store" });
      const body = (await res.json()) as { run?: RunRecord; error?: string };
      if (!res.ok || !body.run) throw new Error(body.error ?? `HTTP ${res.status}`);
      setRun(body.run);
    } catch (e) {
      setRunError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoadingDetail(false);
    }
  }

  const matchingFor = useCallback(
    (input: WfInput): DatasetSummary[] =>
      (datasets ?? []).filter((ds) => matchesGeometry(ds, input.geometry)).slice(0, 200),
    [datasets],
  );

  return (
    <div className="space-y-4" aria-label="Workflows">
      {templatesError ? (
        <p role="alert" className="rounded-lg border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-300">
          templates failed to load: {templatesError}
        </p>
      ) : null}
      {datasetsError ? (
        <p role="alert" className="rounded-lg border border-amber-800 bg-amber-950/40 px-3 py-2 text-sm text-amber-300">
          dataset list failed to load: {datasetsError}
        </p>
      ) : null}

      <Panel
        title="Department playbooks"
        actions={<span className="text-xs text-zinc-500">{templates ? `${templates.length} runnable templates` : "loading..."}</span>}
      >
        {!templates ? (
          <p className="text-sm text-zinc-500">loading templates...</p>
        ) : templates.length === 0 ? (
          <p className="text-sm text-zinc-500">no templates returned by the server</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {templates.map((t) => (
              <article key={t.id} className="flex flex-col rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="bg-zinc-800 text-zinc-300 border-zinc-700">
                    {t.department} | {t.departmentName}
                  </Badge>
                </div>
                <h3 className="mt-2 text-sm font-semibold text-zinc-100">{t.name}</h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">{t.description}</p>
                <ul className="mt-2 space-y-1 text-xs text-zinc-500" aria-label={`${t.name} input requirements`}>
                  {t.inputs.map((inp) => (
                    <li key={inp.key} className="flex gap-1.5">
                      <span className={inp.required ? "text-emerald-400" : "text-zinc-600"}>{inp.required ? "required" : "optional"}</span>
                      <span className="min-w-0 break-words text-zinc-400">
                        {inp.label}
                        {inp.type === "dataset" ? ` (${inp.geometry ?? "any"} dataset)` : ` (${inp.type}${inp.default !== undefined ? `, default ${inp.default}` : ""})`}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-zinc-600">steps: {t.steps.join(" > ")}</p>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="text-xs text-zinc-600">covers {t.catalogueRefs.join(", ")}</span>
                  <Button size="sm" onClick={() => startConfig(t)} aria-label={`Run ${t.name}`}>
                    Run
                  </Button>
                </div>
              </article>
            ))}
          </div>
        )}
      </Panel>

      {run ? (
        <Panel
          title={`Run result: ${run.workflowName}`}
          actions={
            <span className="flex items-center gap-2 text-xs text-zinc-500">
              <StatusChip status={run.status} />
              <span>{run.durationMs} ms</span>
              <span>{fmtTime(run.finishedAt)}</span>
              <span className="hidden sm:inline">id {run.id}</span>
            </span>
          }
        >
          <div className="space-y-3">
            {run.persistError ? (
              <p role="alert" className="rounded-md border border-amber-800 bg-amber-950/40 px-3 py-2 text-xs text-amber-300">
                {run.persistError}
              </p>
            ) : null}
            {run.error ? (
              <p role="alert" className="rounded-md border border-red-800 bg-red-950/40 px-3 py-2 text-xs text-red-300">
                run aborted: {run.error}
              </p>
            ) : null}
            <KvList obj={Object.fromEntries(Object.entries(run.params).map(([k, v]) => [`param: ${k}`, v]))} />
            {run.summary ? <SummaryStats summary={run.summary} /> : null}
            <Accordion type="multiple" className="rounded-md border border-zinc-800 px-3" aria-label="Run steps">
              {run.steps.map((step, i) => (
                <AccordionItem key={`${step.name}-${i}`} value={`${step.name}-${i}`}>
                  <AccordionTrigger className="py-3 text-sm text-zinc-200">
                    <span className="flex min-w-0 items-center gap-2">
                      <StatusChip status={step.status} />
                      <span className="truncate">{step.name}</span>
                    </span>
                  </AccordionTrigger>
                  <AccordionContent>
                    <div className="space-y-2">
                      <p className="text-xs leading-relaxed text-zinc-400">{step.note}</p>
                      <StepDataView data={step.data} />
                    </div>
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </div>
        </Panel>
      ) : null}

      <Panel
        title="Recent runs"
        actions={
          <Button size="sm" variant="outline" onClick={() => void refreshRuns()} aria-label="Refresh recent runs">
            Refresh
          </Button>
        }
      >
        {runsError ? (
          <p role="alert" className="text-sm text-red-400">runs list failed to load: {runsError}</p>
        ) : !runs ? (
          <p className="text-sm text-zinc-500">loading runs...</p>
        ) : runs.length === 0 ? (
          <p className="text-sm text-zinc-500">no runs yet: pick a playbook above and press Run</p>
        ) : (
          <ul className="divide-y divide-zinc-800" aria-label="Recent workflow runs">
            {runs.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <StatusChip status={r.status} />
                <span className="min-w-0 flex-1 truncate text-sm text-zinc-200">
                  {r.workflowName} <span className="text-zinc-600">({r.department})</span>
                </span>
                <span className="text-xs text-zinc-500">{fmtTime(r.finishedAt)}</span>
                <span className="text-xs text-zinc-500">{r.durationMs} ms</span>
                <Button size="sm" variant="outline" disabled={loadingDetail} onClick={() => void viewRun(r.id)} aria-label={`View run ${r.workflowName} from ${r.finishedAt}`}>
                  {loadingDetail ? "..." : "View"}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Dialog open={openId !== null} onOpenChange={(o) => (o ? null : setOpenId(null))}>
        <DialogContent
          className="max-h-[85vh] w-[calc(100vw-2rem)] overflow-y-auto sm:max-w-lg"
          aria-label={openTemplate ? `Configure ${openTemplate.name}` : "Configure workflow run"}
        >
          <DialogHeader>
            <DialogTitle>{openTemplate ? openTemplate.name : "Run workflow"}</DialogTitle>
            <DialogDescription>{openTemplate?.description}</DialogDescription>
          </DialogHeader>
          {openTemplate ? (
            <div className="space-y-3">
              {openTemplate.inputs.map((input) => {
                const options = matchingFor(input);
                return (
                  <div key={input.key} className="space-y-1.5">
                    <Label htmlFor={`wf-${input.key}`} className="text-xs text-zinc-300">
                      {input.label} {input.required ? <span className="text-emerald-400">(required)</span> : <span className="text-zinc-600">(optional)</span>}
                    </Label>
                    {input.type === "dataset" ? (
                      <Select
                        value={form[input.key] ?? ""}
                        onValueChange={(v) => setForm((f) => ({ ...f, [input.key]: v }))}
                      >
                        <SelectTrigger id={`wf-${input.key}`} className="w-full" aria-label={input.label}>
                          <SelectValue placeholder={options.length ? "pick a dataset" : "no matching datasets"} />
                        </SelectTrigger>
                        <SelectContent className="max-h-60">
                          {!input.required ? (
                            <SelectItem value="none">none</SelectItem>
                          ) : null}
                          {options.map((ds) => (
                            <SelectItem key={ds.id} value={ds.id}>
                              {ds.name} ({ds.featureCount} features)
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Input
                        id={`wf-${input.key}`}
                        type="number"
                        inputMode="decimal"
                        value={form[input.key] ?? ""}
                        min={input.min}
                        max={input.max}
                        placeholder={input.default !== undefined ? String(input.default) : input.description}
                        onChange={(e) => setForm((f) => ({ ...f, [input.key]: e.target.value }))}
                        aria-label={input.label}
                        className="w-full"
                      />
                    )}
                    <p className="text-xs text-zinc-500">{input.description}</p>
                  </div>
                );
              })}
              {runError ? (
                <p role="alert" className="rounded-md border border-red-800 bg-red-950/40 px-3 py-2 text-xs text-red-300">
                  {runError}
                </p>
              ) : null}
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpenId(null)} aria-label="Cancel run configuration">
              Cancel
            </Button>
            <Button onClick={() => void submitRun()} disabled={running} aria-label="Execute workflow run">
              {running ? "Running..." : "Run"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
