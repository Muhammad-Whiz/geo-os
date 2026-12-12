"use client";

// GEO OS Stats app: real descriptive and inferential statistics over dataset
// attributes. Dataset dropdown, property picker (server-listed from the stored
// FeatureCollection), five operation cards and full result rendering. All API
// failures are shown verbatim; numbers come only from stored datasets.

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Panel, fmtNumber } from "./shared-ui";

// mirrors AREA_COLUMN from the server lib without pulling @turf/area into the
// client bundle
const AREA_COLUMN = "__area_m2";

type DatasetSummary = {
  id: string;
  name: string;
  format: string;
  featureCount: number;
};

type PropertyInfo = {
  name: string;
  features: number;
  nonMissing: number;
  detectedType: "numeric" | "categorical" | "boolean";
};

type Operation = "profile" | "histogram" | "correlation" | "outliers" | "anova";

const OPERATIONS: { id: Operation; label: string; hint: string }[] = [
  { id: "profile", label: "Profile", hint: "type detection, coercion report, full summary stats" },
  { id: "histogram", label: "Histogram", hint: "binned counts, Freedman-Diaconis width by default" },
  { id: "correlation", label: "Correlation", hint: "Pearson + Spearman pair, or full numeric matrix" },
  { id: "outliers", label: "Outliers", hint: "z-score outliers against population stddev" },
  { id: "anova", label: "ANOVA", hint: "group means and F statistic by a categorical property" },
];

type CoercionReport = {
  total: number;
  nonNull: number;
  missing: number;
  coerced: number;
  nonNumeric: number;
  nonNumericShare: number | null;
  examples: string[];
};

type NumericProfile = {
  kind: "numeric";
  count: number;
  missing: number;
  nonNumeric: number;
  mean: number | null;
  min: number | null;
  max: number | null;
  median: number | null;
  p25: number | null;
  p75: number | null;
  iqr: number | null;
  stddevPopulation: number | null;
  stddevSample: number | null;
  skewness: number | null;
  kurtosis: number | null;
  percentileDefinition: string;
};

type CategoricalProfile = {
  kind: "categorical";
  nonNull: number;
  distinct: number;
  missing: number;
  top: { value: string; count: number; share: number }[];
};

type BooleanProfile = {
  kind: "boolean";
  trueCount: number;
  falseCount: number;
  missing: number;
  nonNull: number;
};

type ProfileResult = {
  detectedType: "numeric" | "categorical" | "boolean";
  coercion: CoercionReport;
  numeric: NumericProfile | null;
  categorical: CategoricalProfile | null;
  boolean: BooleanProfile | null;
};

type HistogramResult = {
  n: number;
  binCount: number;
  method: string;
  requestedBinWidth: number | null;
  usedBinWidth: number;
  edges: number[];
  bins: { from: number; to: number; count: number }[];
  note: string;
};

type CorrPair = {
  n: number;
  r: number | null;
  tStat: number | null;
  df: number;
  criticalValue: number;
  criticalBasis: string;
  significant: boolean;
  note: string | null;
};

type PairResult = {
  pearson: CorrPair;
  spearman: { rho: CorrPair; note: string };
  skipped: number;
};

type MatrixResult = {
  columns: string[];
  cells: { x: string; y: string; n: number; r: number | null; tStat: number | null; df: number; criticalValue: number; criticalBasis: string; significant: boolean }[];
  note: string;
};

type OutlierResult = {
  n: number;
  threshold: number;
  mean: number;
  stddev: number;
  basis: string;
  maxAbsZ: number | null;
  outliers: { index: number; value: number; z: number }[];
  note: string;
};

type AnovaResult = {
  k: number;
  n: number;
  grandMean: number;
  groups: { id: string; n: number; mean: number; sumSq: number }[];
  ssBetween: number;
  ssWithin: number;
  dfBetween: number;
  dfWithin: number;
  msBetween: number;
  msWithin: number;
  f: number | null;
  note: string;
  skippedMissingGroup?: number;
};

type StatsResponse = {
  dataset: DatasetSummary;
  operation: Operation;
  property?: string;
  propertyX?: string;
  propertyY?: string;
  mode?: string;
  result?: ProfileResult | HistogramResult | PairResult | MatrixResult | OutlierResult | AnovaResult;
  error?: string;
};

function fmt(v: number | null | undefined, digits = 4): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "n/a";
  return fmtNumber(v, digits);
}

function StatCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-zinc-800 bg-zinc-900 px-2.5 py-2" aria-label={`${label}: ${value}`}>
      <div className="text-[10px] uppercase tracking-wider text-zinc-500 leading-tight">{label}</div>
      <div className="mt-1 font-mono text-sm text-zinc-100 break-all">{value}</div>
    </div>
  );
}

function SigChip({ significant }: { significant: boolean }) {
  return significant ? (
    <Badge variant="outline" className="bg-emerald-600/20 text-emerald-300 border-emerald-700 hover:bg-emerald-600/30 px-1.5 py-0 text-[10px]">sig</Badge>
  ) : (
    <Badge variant="outline" className="bg-zinc-700/40 text-zinc-400 border-zinc-600 hover:bg-zinc-700/60 px-1.5 py-0 text-[10px]">n.s.</Badge>
  );
}

export function StatsApp() {
  const [datasets, setDatasets] = useState<DatasetSummary[] | null>(null);
  const [listErr, setListErr] = useState<string | null>(null);
  const [datasetId, setDatasetId] = useState<string>("");
  const [properties, setProperties] = useState<PropertyInfo[] | null>(null);
  const [propErr, setPropErr] = useState<string | null>(null);
  const [property, setProperty] = useState<string>("");
  const [propertyY, setPropertyY] = useState<string>("__none__");
  const [groupsProperty, setGroupsProperty] = useState<string>("");
  const [bins, setBins] = useState<string>("");
  const [threshold, setThreshold] = useState<string>("3");
  const [operation, setOperation] = useState<Operation>("profile");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<StatsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/geoos/datasets");
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        setDatasets(body.datasets);
        setListErr(null);
      } catch (e) {
        setListErr(e instanceof Error ? e.message : String(e));
        setDatasets([]);
      }
    })();
  }, []);

  useEffect(() => {
    if (!datasetId) {
      setProperties(null);
      setPropErr(null);
      return;
    }
    let alive = true;
    (async () => {
      try {
        const res = await fetch(`/api/geoos/stats?datasetId=${encodeURIComponent(datasetId)}`);
        const body = await res.json();
        if (!alive) return;
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        setProperties(body.properties);
        setPropErr(null);
        const first = (body.properties as PropertyInfo[])[0];
        setProperty(first ? first.name : "");
        setPropertyY("__none__");
        setGroupsProperty("");
        setResult(null);
        setError(null);
      } catch (e) {
        if (!alive) return;
        setProperties([]);
        setPropErr(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      alive = false;
    };
  }, [datasetId]);

  const run = useCallback(async () => {
    if (!datasetId) return;
    setBusy(true);
    setError(null);
    try {
      const params: Record<string, unknown> = { property: property || undefined };
      if (operation === "histogram" && bins.trim() !== "") params.bins = Number(bins);
      if (operation === "outliers" && threshold.trim() !== "") params.threshold = Number(threshold);
      if (operation === "correlation") {
        if (propertyY !== "__none__") {
          params.propertyX = property;
          params.propertyY = propertyY;
        }
      }
      if (operation === "anova") params.groupsProperty = groupsProperty || undefined;
      const res = await fetch("/api/geoos/stats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ datasetId, operation, params }),
      });
      const body = await res.json();
      if (!res.ok) {
        setResult(null);
        setError(body.error ?? `HTTP ${res.status}: ${JSON.stringify(body)}`);
        return;
      }
      setResult(body as StatsResponse);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setResult(null);
    } finally {
      setBusy(false);
    }
  }, [bins, datasetId, groupsProperty, operation, property, propertyY, threshold]);

  const numericProps = (properties ?? []).filter((p) => p.detectedType === "numeric");
  const needsGroups = operation === "anova";
  const canRun = Boolean(datasetId) && Boolean(property) && (!needsGroups || Boolean(groupsProperty));

  return (
    <div className="flex flex-col gap-3">
      <Panel
        title="Stats"
        actions={
          <span className="text-xs text-zinc-500">
            {datasets ? `${datasets.length} dataset(s) available` : "loading datasets..."}
          </span>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-zinc-400" htmlFor="stats-dataset">Dataset</label>
            <Select value={datasetId} onValueChange={setDatasetId}>
              <SelectTrigger id="stats-dataset" aria-label="dataset" className="w-full">
                <SelectValue placeholder={datasets === null ? "loading..." : "pick a dataset"} />
              </SelectTrigger>
              <SelectContent className="max-h-64">
                {(datasets ?? []).map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.name} ({d.format}, {d.featureCount} features)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-400" htmlFor="stats-property">Property</label>
            <Select value={property} onValueChange={setProperty} disabled={!datasetId || (properties ?? []).length === 0}>
              <SelectTrigger id="stats-property" aria-label="property" className="w-full">
                <SelectValue placeholder={properties === null ? "..." : properties.length === 0 ? "no properties" : "pick a property"} />
              </SelectTrigger>
              <SelectContent className="max-h-64">
                {(properties ?? []).map((p) => (
                  <SelectItem key={p.name} value={p.name}>
                    {p.name} [{p.detectedType}]{p.name === AREA_COLUMN ? " (computed polygon area m2)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        {listErr ? (
          <p role="alert" className="mt-3 break-words rounded border border-red-900 bg-red-950/40 px-2.5 py-2 font-mono text-xs text-red-300">{listErr}</p>
        ) : null}
        {propErr ? (
          <p role="alert" className="mt-3 break-words rounded border border-red-900 bg-red-950/40 px-2.5 py-2 font-mono text-xs text-red-300">{propErr}</p>
        ) : null}
        {properties && properties.length > 0 ? (
          <p className="mt-3 text-xs text-zinc-500">
            {properties.length} propert{properties.length === 1 ? "y" : "ies"} listed from all {datasetId ? "features of this dataset" : "features"}; {numericProps.length} numeric. &quot;{AREA_COLUMN}&quot; is computed per polygon with @turf/area when polygons exist.
          </p>
        ) : null}
      </Panel>

      <Panel title="Operation">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5" role="group" aria-label="operation cards">
          {OPERATIONS.map((op) => (
            <button
              key={op.id}
              type="button"
              aria-label={`${op.label}: ${op.hint}`}
              aria-pressed={operation === op.id}
              onClick={() => setOperation(op.id)}
              className={`rounded-lg border px-3 py-2.5 text-left transition-colors ${
                operation === op.id
                  ? "border-emerald-700 bg-emerald-600/15 text-emerald-200"
                  : "border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700 hover:bg-zinc-800/60"
              }`}
            >
              <div className="text-sm font-semibold">{op.label}</div>
              <div className="mt-0.5 text-[10px] leading-tight text-zinc-500">{op.hint}</div>
            </button>
          ))}
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {operation === "histogram" ? (
            <div>
              <label className="mb-1 block text-xs text-zinc-400" htmlFor="stats-bins">Bins (empty = Freedman-Diaconis)</label>
              <Input id="stats-bins" aria-label="histogram bins" inputMode="numeric" value={bins} onChange={(e) => setBins(e.target.value)} placeholder="auto" className="w-full" />
            </div>
          ) : null}
          {operation === "outliers" ? (
            <div>
              <label className="mb-1 block text-xs text-zinc-400" htmlFor="stats-threshold">z threshold</label>
              <Input id="stats-threshold" aria-label="outlier z threshold" inputMode="decimal" value={threshold} onChange={(e) => setThreshold(e.target.value)} className="w-full" />
            </div>
          ) : null}
          {operation === "correlation" ? (
            <div>
              <label className="mb-1 block text-xs text-zinc-400" htmlFor="stats-property-y">Property Y (empty = full matrix)</label>
              <Select value={propertyY} onValueChange={setPropertyY} disabled={!datasetId || (properties ?? []).length === 0}>
                <SelectTrigger id="stats-property-y" aria-label="property y" className="w-full">
                  <SelectValue placeholder="none (matrix)" />
                </SelectTrigger>
                <SelectContent className="max-h-64">
                  <SelectItem value="__none__">none (matrix over all numeric)</SelectItem>
                  {(properties ?? []).map((p) => (
                    <SelectItem key={p.name} value={p.name}>{p.name} [{p.detectedType}]</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          {operation === "anova" ? (
            <div>
              <label className="mb-1 block text-xs text-zinc-400" htmlFor="stats-groups">Groups property (categorical)</label>
              <Select value={groupsProperty} onValueChange={setGroupsProperty} disabled={!datasetId || (properties ?? []).length === 0}>
                <SelectTrigger id="stats-groups" aria-label="groups property" className="w-full">
                  <SelectValue placeholder="pick a categorical property" />
                </SelectTrigger>
                <SelectContent className="max-h-64">
                  {(properties ?? []).filter((p) => p.detectedType !== "numeric").map((p) => (
                    <SelectItem key={p.name} value={p.name}>{p.name} [{p.detectedType}]</SelectItem>
                  ))}
                  {(properties ?? []).filter((p) => p.detectedType === "numeric").map((p) => (
                    <SelectItem key={p.name} value={p.name}>{p.name} [numeric, grouped by value]</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          <div className="flex items-end">
            <Button onClick={run} disabled={!canRun || busy} aria-label="run stats" className="w-full bg-emerald-600 text-white hover:bg-emerald-500 sm:w-auto">
              {busy ? "Running..." : "Run stats"}
            </Button>
          </div>
        </div>
      </Panel>

      {error ? (
        <Panel title="Error">
          <p role="alert" className="break-words rounded border border-red-900 bg-red-950/40 px-2.5 py-2 font-mono text-xs text-red-300">{error}</p>
        </Panel>
      ) : null}

      {result ? <ResultView response={result} /> : null}
    </div>
  );
}

function ResultView({ response }: { response: StatsResponse }) {
  const r = response.result;
  const header = (
    <p className="text-xs text-zinc-500">
      {response.dataset.name} | {response.dataset.featureCount} features
      {response.property ? ` | property ${response.property}` : ""}
      {response.mode === "pair" && response.propertyX && response.propertyY ? ` | ${response.propertyX} vs ${response.propertyY}` : ""}
      {response.mode === "matrix" ? " | matrix mode" : ""}
    </p>
  );
  if (response.operation === "profile") return <Panel title="Profile result">{header}<ProfileView result={r as ProfileResult} /></Panel>;
  if (response.operation === "histogram") return <Panel title="Histogram result">{header}<HistogramView result={r as HistogramResult} /></Panel>;
  if (response.operation === "correlation") {
    return (
      <Panel title="Correlation result">
        {header}
        {response.mode === "pair" ? <PairView result={r as PairResult} /> : <MatrixView result={r as MatrixResult} />}
      </Panel>
    );
  }
  if (response.operation === "outliers") return <Panel title="Outliers result">{header}<OutlierView result={r as OutlierResult} /></Panel>;
  return <Panel title="ANOVA result">{header}<AnovaView result={r as AnovaResult} /></Panel>;
}

function ProfileView({ result }: { result: ProfileResult }) {
  const c = result.coercion;
  return (
    <div className="mt-2 flex flex-col gap-3">
      <p className="text-xs text-zinc-400">
        detected type <span className="font-semibold text-emerald-300">{result.detectedType}</span> | coercion: {c.coerced} of {c.nonNull} non-null values coerced to numbers; {c.nonNumeric} non-numeric{c.nonNumericShare !== null ? ` (${(c.nonNumericShare * 100).toFixed(1)}% of non-null)` : ""}; {c.missing} missing
        {c.examples.length > 0 ? ` | non-numeric examples: ${c.examples.map((e) => `"${e}"`).join(", ")}` : ""}
      </p>
      {result.numeric ? (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <StatCell label="count (numeric)" value={String(result.numeric.count)} />
            <StatCell label="missing" value={String(result.numeric.missing)} />
            <StatCell label="non-numeric" value={String(result.numeric.nonNumeric)} />
            <StatCell label="mean" value={fmt(result.numeric.mean)} />
            <StatCell label="median" value={fmt(result.numeric.median)} />
            <StatCell label="min" value={fmt(result.numeric.min)} />
            <StatCell label="max" value={fmt(result.numeric.max)} />
            <StatCell label="p25" value={fmt(result.numeric.p25)} />
            <StatCell label="p75" value={fmt(result.numeric.p75)} />
            <StatCell label="IQR (p75 - p25)" value={fmt(result.numeric.iqr)} />
            <StatCell label="stddev (population, n)" value={fmt(result.numeric.stddevPopulation)} />
            <StatCell label="stddev (sample, n-1)" value={fmt(result.numeric.stddevSample)} />
            <StatCell label="skewness (population)" value={fmt(result.numeric.skewness)} />
            <StatCell label="kurtosis (population, not excess)" value={fmt(result.numeric.kurtosis)} />
          </div>
          <p className="text-xs text-zinc-500">percentiles: {result.numeric.percentileDefinition}; skewness = m3/m2^(3/2) and kurtosis = m4/m2^2 over population moments</p>
        </>
      ) : null}
      {result.categorical ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[340px] text-left text-sm" aria-label="top categorical values">
            <thead>
              <tr className="border-b border-zinc-800 text-xs uppercase tracking-wider text-zinc-500">
                <th className="py-1.5 pr-3 font-medium">value</th>
                <th className="py-1.5 pr-3 font-medium">count</th>
                <th className="py-1.5 pr-3 font-medium">share</th>
              </tr>
            </thead>
            <tbody>
              {result.categorical.top.map((t) => (
                <tr key={t.value} className="border-b border-zinc-800/60">
                  <td className="py-1.5 pr-3 font-mono text-zinc-200">{t.value}</td>
                  <td className="py-1.5 pr-3 font-mono text-zinc-300">{t.count}</td>
                  <td className="py-1.5 pr-3 font-mono text-zinc-300">{(t.share * 100).toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-zinc-500">distinct non-null values: {result.categorical.distinct} over {result.categorical.nonNull} non-null | missing {result.categorical.missing} | top {result.categorical.top.length} shown</p>
        </div>
      ) : null}
      {result.boolean ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatCell label="true" value={String(result.boolean.trueCount)} />
          <StatCell label="false" value={String(result.boolean.falseCount)} />
          <StatCell label="missing / null" value={String(result.boolean.missing)} />
          <StatCell label="non-null" value={String(result.boolean.nonNull)} />
        </div>
      ) : null}
    </div>
  );
}

function HistogramView({ result }: { result: HistogramResult }) {
  const maxCount = Math.max(...result.bins.map((b) => b.count), 1);
  return (
    <div className="mt-2 flex flex-col gap-3">
      <p className="text-xs text-zinc-400">
        n {result.n} | {result.binCount} bin{result.binCount === 1 ? "" : "s"} | method {result.method}
        {result.requestedBinWidth !== null ? ` | FD width ${fmt(result.requestedBinWidth, 6)}` : ""}
        {` | used width ${fmt(result.usedBinWidth, 6)}`}
      </p>
      <p className="text-xs text-zinc-500">{result.note}</p>
      <div className="overflow-x-auto pb-1">
        <div className="flex h-40 min-w-full items-end gap-1" style={{ minWidth: `${result.bins.length * 34}px` }} role="img" aria-label={`histogram with ${result.bins.length} bins, tallest bin ${maxCount} values`}>
          {result.bins.map((b, i) => (
            <div key={i} className="flex min-w-[30px] flex-1 flex-col items-center justify-end gap-0.5" title={`[${b.from}, ${b.to}) count ${b.count}`}>
              <span className="font-mono text-[10px] text-zinc-400">{b.count}</span>
              <div
                className="w-full rounded-t bg-emerald-600/70"
                style={{ height: `${Math.max((b.count / maxCount) * 100, b.count > 0 ? 2 : 0)}%` }}
              />
            </div>
          ))}
        </div>
        <div className="mt-1 flex gap-1" style={{ minWidth: `${result.bins.length * 34}px` }}>
          {result.bins.map((b, i) => (
            <div key={i} className="min-w-[30px] flex-1 text-center font-mono text-[9px] leading-tight text-zinc-500">
              {fmt(b.from, 2)}
            </div>
          ))}
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[300px] text-left text-sm" aria-label="histogram bin edges and counts">
          <thead>
            <tr className="border-b border-zinc-800 text-xs uppercase tracking-wider text-zinc-500">
              <th className="py-1.5 pr-3 font-medium">bin</th>
              <th className="py-1.5 pr-3 font-medium">from</th>
              <th className="py-1.5 pr-3 font-medium">to</th>
              <th className="py-1.5 pr-3 font-medium">count</th>
            </tr>
          </thead>
          <tbody>
            {result.bins.map((b, i) => (
              <tr key={i} className="border-b border-zinc-800/60">
                <td className="py-1 pr-3 font-mono text-zinc-400">{i}</td>
                <td className="py-1 pr-3 font-mono text-zinc-200">{b.from}</td>
                <td className="py-1 pr-3 font-mono text-zinc-200">{b.to}</td>
                <td className="py-1 pr-3 font-mono text-zinc-300">{b.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-zinc-500">last bin is closed on the right: [from, to]</p>
      </div>
    </div>
  );
}

function PairView({ result }: { result: PairResult }) {
  const p = result.pearson;
  const s = result.spearman.rho;
  return (
    <div className="mt-2 flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="rounded border border-zinc-800 bg-zinc-900 p-3" aria-label="pearson result">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-zinc-200">Pearson r</h3>
            <SigChip significant={p.significant} />
          </div>
          <div className="mt-1 font-mono text-2xl text-emerald-300">{fmt(p.r, 6)}</div>
          <dl className="mt-2 space-y-1 text-xs text-zinc-400">
            <div className="flex justify-between gap-2"><dt>n (complete pairs)</dt><dd className="font-mono">{p.n}</dd></div>
            <div className="flex justify-between gap-2"><dt>df</dt><dd className="font-mono">{p.df}</dd></div>
            <div className="flex justify-between gap-2"><dt>t statistic</dt><dd className="font-mono">{fmt(p.tStat, 4)}</dd></div>
            <div className="flex justify-between gap-2"><dt>critical (alpha 0.05)</dt><dd className="font-mono">{fmt(p.criticalValue, 3)}</dd></div>
          </dl>
          <p className="mt-1 text-[10px] text-zinc-500">{p.criticalBasis}</p>
          {p.note ? <p className="mt-1 text-xs text-amber-300">{p.note}</p> : null}
        </div>
        <div className="rounded border border-zinc-800 bg-zinc-900 p-3" aria-label="spearman result">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-zinc-200">Spearman rho</h3>
            <SigChip significant={s.significant} />
          </div>
          <div className="mt-1 font-mono text-2xl text-emerald-300">{fmt(s.r, 6)}</div>
          <dl className="mt-2 space-y-1 text-xs text-zinc-400">
            <div className="flex justify-between gap-2"><dt>n</dt><dd className="font-mono">{s.n}</dd></div>
            <div className="flex justify-between gap-2"><dt>t statistic</dt><dd className="font-mono">{fmt(s.tStat, 4)}</dd></div>
            <div className="flex justify-between gap-2"><dt>critical</dt><dd className="font-mono">{fmt(s.criticalValue, 3)}</dd></div>
          </dl>
          <p className="mt-1 text-[10px] text-zinc-500">{result.spearman.note}</p>
        </div>
      </div>
      {result.skipped > 0 ? <p className="text-xs text-zinc-500">{result.skipped} features skipped: missing or non-numeric on either side (pairwise complete)</p> : null}
    </div>
  );
}

function MatrixView({ result }: { result: MatrixResult }) {
  return (
    <div className="mt-2 flex flex-col gap-2">
      <p className="text-xs text-zinc-500">{result.note}</p>
      <div className="overflow-x-auto">
        <table className="text-left text-sm" aria-label="correlation matrix">
          <thead>
            <tr>
              <th className="sticky left-0 bg-zinc-900 px-2 py-1.5 text-xs font-medium text-zinc-500" aria-label="matrix corner" />
              {result.columns.map((c) => (
                <th key={c} className="px-2 py-1.5 font-mono text-xs font-medium text-zinc-300">{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.columns.map((row) => (
              <tr key={row}>
                <th className="sticky left-0 bg-zinc-900 px-2 py-1.5 font-mono text-xs font-medium text-zinc-300">{row}</th>
                {result.columns.map((col) => {
                  if (row === col) {
                    return <td key={col} className="px-2 py-1.5 text-center font-mono text-xs text-zinc-600">1</td>;
                  }
                  const a = row < col ? row : col;
                  const b = row < col ? col : row;
                  const cell = result.cells.find((c) => c.x === a && c.y === b);
                  if (!cell) return <td key={col} className="px-2 py-1.5 text-center font-mono text-xs text-zinc-600">-</td>;
                  return (
                    <td key={col} className="px-1 py-1" title={`${a} vs ${b}: r ${cell.r ?? "undefined"}, n ${cell.n}, t ${cell.tStat ?? "infinite/undefined"}, critical ${cell.criticalValue} (${cell.criticalBasis})`}>
                      <div className="flex flex-col items-center gap-0.5 rounded border border-zinc-800 px-1.5 py-1">
                        <span className="font-mono text-xs text-zinc-100">{fmt(cell.r, 3)}</span>
                        <span className="font-mono text-[9px] text-zinc-500">n{cell.n}</span>
                        <SigChip significant={cell.significant} />
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function OutlierView({ result }: { result: OutlierResult }) {
  return (
    <div className="mt-2 flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <StatCell label="n" value={String(result.n)} />
        <StatCell label="mean" value={fmt(result.mean)} />
        <StatCell label="stddev (population)" value={fmt(result.stddev)} />
        <StatCell label="threshold |z|" value={String(result.threshold)} />
        <StatCell label="max |z|" value={fmt(result.maxAbsZ)} />
      </div>
      <p className="text-xs text-zinc-500">{result.note} | z basis: {result.basis}</p>
      {result.outliers.length === 0 ? (
        <p className="rounded border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-zinc-400">
          no values exceed |z| &gt; {result.threshold}{result.maxAbsZ !== null ? ` (max |z| ${fmt(result.maxAbsZ, 4)})` : ""}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[300px] text-left text-sm" aria-label="outlier values">
            <thead>
              <tr className="border-b border-zinc-800 text-xs uppercase tracking-wider text-zinc-500">
                <th className="py-1.5 pr-3 font-medium">feature index</th>
                <th className="py-1.5 pr-3 font-medium">value</th>
                <th className="py-1.5 pr-3 font-medium">z</th>
              </tr>
            </thead>
            <tbody>
              {result.outliers.map((o) => (
                <tr key={o.index} className="border-b border-zinc-800/60">
                  <td className="py-1.5 pr-3 font-mono text-zinc-300">{o.index}</td>
                  <td className="py-1.5 pr-3 font-mono text-zinc-200">{o.value}</td>
                  <td className="py-1.5 pr-3 font-mono text-red-300">{fmt(o.z, 4)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function AnovaView({ result }: { result: AnovaResult }) {
  return (
    <div className="mt-2 flex flex-col gap-3">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[320px] text-left text-sm" aria-label="anova group means">
          <thead>
            <tr className="border-b border-zinc-800 text-xs uppercase tracking-wider text-zinc-500">
              <th className="py-1.5 pr-3 font-medium">group</th>
              <th className="py-1.5 pr-3 font-medium">n</th>
              <th className="py-1.5 pr-3 font-medium">mean</th>
              <th className="py-1.5 pr-3 font-medium">within SS</th>
            </tr>
          </thead>
          <tbody>
            {result.groups.map((g) => (
              <tr key={g.id} className="border-b border-zinc-800/60">
                <td className="py-1.5 pr-3 font-mono text-zinc-200">{g.id}</td>
                <td className="py-1.5 pr-3 font-mono text-zinc-300">{g.n}</td>
                <td className="py-1.5 pr-3 font-mono text-emerald-300">{fmt(g.mean, 6)}</td>
                <td className="py-1.5 pr-3 font-mono text-zinc-400">{fmt(g.sumSq, 4)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCell label="grand mean" value={fmt(result.grandMean, 6)} />
        <StatCell label={`SS between (df ${result.dfBetween})`} value={fmt(result.ssBetween, 4)} />
        <StatCell label="SS within" value={fmt(result.ssWithin, 4)} />
        <StatCell label="F (MSb / MSw)" value={fmt(result.f, 6)} />
        <StatCell label={`df between (k-1, k ${result.k})`} value={String(result.dfBetween)} />
        <StatCell label={`df within (n-k, n ${result.n})`} value={String(result.dfWithin)} />
        <StatCell label="MS between" value={fmt(result.msBetween, 4)} />
        <StatCell label="MS within" value={fmt(result.msWithin, 4)} />
      </div>
      {result.skippedMissingGroup ? (
        <p className="text-xs text-zinc-500">{result.skippedMissingGroup} features skipped: missing group label</p>
      ) : null}
      <p className="rounded border border-amber-900/60 bg-amber-950/30 px-2.5 py-2 text-xs text-amber-200">{result.note}</p>
    </div>
  );
}
