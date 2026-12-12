"use client";

// GEO OS GeoAI app (catalogue department P): classical machine learning from
// scratch over pasted vector attributes. Dataset paste area with a real
// labeled SAMPLE (synthetic land-cover-style numbers, honestly marked), six
// action cards, k slider, and full result rendering: cluster tables, silhouette
// histogram as SVG, confusion matrices, OLS coefficient table with p-values,
// anomaly tables, and the IDW vs kriging-lite cross-validation cross-tab.
//
// HONESTY: this app performs classical machine learning implemented from
// scratch. It does NOT use deep learning, neural networks, pretrained models
// or satellite imagery inference. Every algorithm is hand-written in
// src/lib/geoos/geoai.ts and runs deterministically (seeded mulberry32) on the
// attributes pasted below. API failures are shown verbatim, never blanked.

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Panel, fmtNumber } from "./shared-ui";
import { sphericalGamma } from "@/lib/geoos/geoai";

type Action = "kmeans" | "knn" | "bayes" | "ols" | "anomaly" | "interpolate";

const ACTIONS: { id: Action; label: string; hint: string }[] = [
  { id: "kmeans", label: "K-means", hint: "k-means++ seeding, Lloyd iterations, WSS, silhouettes, elbow helper" },
  { id: "knn", label: "K-NN", hint: "leave-one-out classify or regress, confusion matrix, P/R/F1" },
  { id: "bayes", label: "Naive Bayes", hint: "Gaussian NB from scratch, LOO accuracy, class means table" },
  { id: "ols", label: "OLS", hint: "normal equations, R2, F with exact p, coefficient table, prediction intervals" },
  { id: "anomaly", label: "Anomaly", hint: "MAD z-scores, IQR fences, Mahalanobis with contributions" },
  { id: "interpolate", label: "Interpolate", hint: "IDW vs kriging-lite, semivariogram, cross-validated MAE cross-tab" },
];

// ---------------------------------------------------------------- result types

type ElbowResult = { ks: number[]; wss: number[]; deltas: (number | null)[]; seed: number; note: string };

type KmeansResult = {
  k: number;
  n: number;
  dims: number;
  seed: number;
  normalize: string;
  iterations: number;
  stopReason: string;
  counts: number[];
  centroids: number[][];
  wss: number;
  silhouettes: number[];
  meanSilhouette: number;
  emptyClusterFixes: number;
  note: string;
  elbow: ElbowResult | null;
};

type ConfusionMatrix = { classes: string[]; matrix: number[][] };
type PerClassMetric = { label: string; support: number; tp: number; fp: number; fn: number; precision: number; recall: number; f1: number };

type KnnClassifyResult = {
  n: number;
  k: number;
  mode: "classify";
  normalize: string;
  classes: string[];
  accuracy: number;
  confusion: ConfusionMatrix;
  perClass: PerClassMetric[];
  note: string;
};

type KnnRegressResult = {
  n: number;
  k: number;
  mode: "regress";
  normalize: string;
  predictions: { index: number; truth: number; predicted: number; error: number }[];
  mae: number;
  rmse: number;
  note: string;
};

type NbModel = {
  classes: string[];
  priorMode: string;
  priors: number[];
  varSmoothing: number;
  eps: number[];
  means: number[][];
  variances: number[][];
};

type NbResult = {
  n: number;
  dims: number;
  classes: string[];
  model: NbModel;
  loo: { accuracy: number; confusion: ConfusionMatrix; perClass: PerClassMetric[] };
  note: string;
};

type OlsFit = {
  n: number;
  p: number;
  coefficients: number[];
  sse: number;
  sst: number;
  ssr: number;
  r2: number;
  adjR2: number;
  df: number;
  sigma2: number | null;
  residualStdError: number | null;
  se: number[] | null;
  tStats: (number | null)[] | null;
  pValues: (number | null)[] | null;
  fStat: number | null;
  fPValue: number | null;
  note: string;
};

type OlsResponse = {
  fit: OlsFit;
  predictions: { x0: number[]; prediction: number; predictionSe: number | null; interval95NormalApprox: [number, number] | null; note: string }[] | null;
};

type AnomalyAttribute = {
  field: string;
  median: number;
  mad: number;
  q1: number;
  q3: number;
  iqr: number;
  lowerFence: number;
  upperFence: number;
  madFlagged: number[];
  iqrFlagged: number[];
};

type AnomalyResult = {
  n: number;
  fields: string[];
  zThreshold: number;
  iqrK: number;
  perAttribute: AnomalyAttribute[];
  mahalanobis: {
    d2: number[];
    contributions: number[][];
    cutoff: number | null;
    cutoffRule: string;
    flagged: number[];
    note: string;
  } | null;
  flaggedUnion: number[];
  note: string;
};

type SemivariogramBins = { from: number; to: number; mid: number; gamma: number | null; count: number };

type InterpResult = {
  n: number;
  valueField: string;
  idw: { power: number; k: number; predictions: { x: number; y: number; value: number; exact: boolean }[]; cv: { mae: number; rmse: number; n: number } };
  kriging:
    | { skipped: true; reason: string }
    | {
        skipped: false;
        model: { nugget: number; sill: number; range: number; maxLag: number };
        semivariogram: { bins: SemivariogramBins[]; nugget: number; sill: number; range: number; maxLag: number; excludedPairs: number; pairs: number; fitNote: string };
        predictions: { x: number; y: number; value: number; variance: number }[];
        cv: { mae: number; rmse: number; n: number };
        note: string;
      };
  crossTab: { rows: { method: string; mae: number; rmse: number }[]; n: number; note: string };
};

type GeoAiResponse = {
  app: string;
  action: Action;
  n: number;
  label?: string;
  mode?: string;
  target?: string;
  predictors?: string[];
  fields?: string[] | string;
  valueField?: string;
  result?: KmeansResult | KnnClassifyResult | KnnRegressResult | NbResult | OlsResponse | AnomalyResult | InterpResult;
  error?: string;
};

// ----------------------------------------------------------------- helpers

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

function NoteLine({ children }: { children: React.ReactNode }) {
  return <p className="rounded border border-amber-900/60 bg-amber-950/30 px-2.5 py-2 text-xs leading-relaxed text-amber-200">{children}</p>;
}

function ErrLine({ children }: { children: React.ReactNode }) {
  return <p role="alert" className="break-words rounded border border-red-900 bg-red-950/40 px-2.5 py-2 font-mono text-xs text-red-300">{children}</p>;
}

// silhouette histogram as an SVG over the theoretical range [-1, 1]
function SilhouetteSvg({ scores }: { scores: number[] }) {
  const bins = 10;
  const counts = new Array<number>(bins).fill(0);
  for (const s of scores) {
    let idx = Math.floor(((s + 1) / 2) * bins);
    if (idx >= bins) idx = bins - 1;
    if (idx < 0) idx = 0;
    counts[idx] += 1;
  }
  const max = Math.max(...counts, 1);
  const w = 520;
  const h = 150;
  const pad = 30;
  const bw = (w - 2 * pad) / bins;
  const scale = (h - 2 * pad) / max;
  const mean = scores.reduce((a, b) => a + b, 0) / Math.max(scores.length, 1);
  const meanX = pad + ((mean + 1) / 2) * (w - 2 * pad);
  return (
    <svg role="img" aria-label={`silhouette histogram over [-1, 1]: ${scores.length} points, mean ${mean.toFixed(3)}`} width="100%" viewBox={`0 0 ${w} ${h}`} className="max-w-[560px]">
      <text x={pad} y={h - 8} className="fill-zinc-500 text-[10px]" style={{ fontSize: 10 }}>-1</text>
      <text x={w / 2 - 4} y={h - 8} className="fill-zinc-500" style={{ fontSize: 10 }}>0</text>
      <text x={w - pad - 8} y={h - 8} className="fill-zinc-500" style={{ fontSize: 10 }}>1</text>
      <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} stroke="#52525b" strokeWidth={1} />
      <line x1={meanX} y1={pad - 6} x2={meanX} y2={h - pad} stroke="#34d399" strokeWidth={1} strokeDasharray="3 3" />
      {counts.map((c, i) => {
        const bh = c * scale;
        return (
          <g key={i}>
            <rect x={pad + i * bw + 1} y={h - pad - bh} width={Math.max(bw - 2, 1)} height={bh} fill="#059669" opacity={0.8} />
            {c > 0 ? <text x={pad + i * bw + bw / 2} y={h - pad - bh - 3} textAnchor="middle" className="fill-zinc-400" style={{ fontSize: 9 }}>{c}</text> : null}
          </g>
        );
      })}
      <text x={w - pad} y={pad - 12} textAnchor="end" className="fill-emerald-300" style={{ fontSize: 10 }}>mean {mean.toFixed(3)}</text>
    </svg>
  );
}

// semivariogram: empirical bins as dots, spherical model as a curve
function SemivariogramSvg({ bins, model }: { bins: SemivariogramBins[]; model: { nugget: number; sill: number; range: number; maxLag: number } }) {
  const w = 520;
  const h = 170;
  const pad = 36;
  const maxGamma = Math.max(model.sill, ...bins.map((b) => b.gamma ?? 0), 1e-9) * 1.15 || 1;
  const xOf = (v: number) => pad + (v / model.maxLag) * (w - 2 * pad);
  const yOf = (g: number) => h - pad - (g / maxGamma) * (h - 2 * pad);
  const steps = 120;
  const path = Array.from({ length: steps + 1 }, (_, i) => {
    const hVal = (i / steps) * model.maxLag;
    return `${i === 0 ? "M" : "L"}${xOf(hVal).toFixed(2)},${yOf(sphericalGamma(hVal, model)).toFixed(2)}`;
  }).join(" ");
  return (
    <svg role="img" aria-label={`empirical semivariogram with spherical model, nugget ${model.nugget}, sill ${model.sill}, range ${model.range}`} width="100%" viewBox={`0 0 ${w} ${h}`} className="max-w-[560px]">
      <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} stroke="#52525b" strokeWidth={1} />
      <line x1={pad} y1={pad - 10} x2={pad} y2={h - pad} stroke="#52525b" strokeWidth={1} />
      <text x={w - pad} y={yOf(model.sill) - 4} textAnchor="end" className="fill-zinc-400" style={{ fontSize: 10 }}>sill {fmtNumber(model.sill, 3)}</text>
      <line x1={pad} y1={yOf(model.sill)} x2={w - pad} y2={yOf(model.sill)} stroke="#3f6212" strokeWidth={1} strokeDasharray="4 3" />
      <text x={xOf(model.range)} y={h - pad + 12} textAnchor="middle" className="fill-zinc-400" style={{ fontSize: 10 }}>range {fmtNumber(model.range, 2)}</text>
      <line x1={xOf(model.range)} y1={pad - 10} x2={xOf(model.range)} y2={h - pad} stroke="#713f12" strokeWidth={1} strokeDasharray="4 3" />
      <path d={path} fill="none" stroke="#34d399" strokeWidth={1.5} />
      {bins.filter((b) => b.gamma !== null).map((b, i) => (
        <circle key={i} cx={xOf(b.mid)} cy={yOf(b.gamma as number)} r={3.5} fill="#fbbf24" opacity={0.9} />
      ))}
      <text x={pad} y={pad - 14} className="fill-zinc-500" style={{ fontSize: 10 }}>gamma(h) empirical (dots) vs spherical model (line)</text>
    </svg>
  );
}

function ConfusionView({ cm }: { cm: ConfusionMatrix }) {
  return (
    <div className="overflow-x-auto">
      <table className="text-left text-sm" aria-label="confusion matrix, rows are true class, columns are predicted class">
        <thead>
          <tr>
            <th className="px-2 py-1.5 text-xs font-medium text-zinc-500">true / predicted</th>
            {cm.classes.map((c) => (
              <th key={c} className="px-2 py-1.5 font-mono text-xs font-medium text-zinc-300">{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cm.classes.map((rowLabel, r) => (
            <tr key={rowLabel}>
              <th className="px-2 py-1.5 font-mono text-xs font-medium text-zinc-300">{rowLabel}</th>
              {cm.matrix[r].map((v, c) => (
                <td key={c} className={`px-2 py-1.5 text-center font-mono text-xs ${r === c ? "text-emerald-300" : v > 0 ? "text-red-300" : "text-zinc-600"}`}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PerClassView({ perClass }: { perClass: PerClassMetric[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[420px] text-left text-sm" aria-label="per-class precision, recall and F1">
        <thead>
          <tr className="border-b border-zinc-800 text-xs uppercase tracking-wider text-zinc-500">
            <th className="py-1.5 pr-3 font-medium">class</th>
            <th className="py-1.5 pr-3 font-medium">support</th>
            <th className="py-1.5 pr-3 font-medium">precision</th>
            <th className="py-1.5 pr-3 font-medium">recall</th>
            <th className="py-1.5 pr-3 font-medium">F1</th>
          </tr>
        </thead>
        <tbody>
          {perClass.map((m) => (
            <tr key={m.label} className="border-b border-zinc-800/60">
              <td className="py-1.5 pr-3 font-mono text-zinc-200">{m.label}</td>
              <td className="py-1.5 pr-3 font-mono text-zinc-300">{m.support}</td>
              <td className="py-1.5 pr-3 font-mono text-zinc-300">{fmt(m.precision, 3)}</td>
              <td className="py-1.5 pr-3 font-mono text-zinc-300">{fmt(m.recall, 3)}</td>
              <td className="py-1.5 pr-3 font-mono text-emerald-300">{fmt(m.f1, 3)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ------------------------------------------------------------------- main

export function GeoaiApp() {
  const [capability, setCapability] = useState<{ title: string; honesty: string[]; sample: { description: string; data: unknown } } | null>(null);
  const [capErr, setCapErr] = useState<string | null>(null);
  const [text, setText] = useState<string>("");
  const [parsed, setParsed] = useState<{ n: number; props: { name: string; kind: "numeric" | "categorical"; classes?: string[] }[] } | null>(null);
  const [parseErr, setParseErr] = useState<string | null>(null);
  const [action, setAction] = useState<Action>("kmeans");
  const [k, setK] = useState(3);
  const [seed, setSeed] = useState("42");
  const [normalize, setNormalize] = useState("minmax");
  const [elbow, setElbow] = useState(false);
  const [label, setLabel] = useState("");
  const [priors, setPriors] = useState("frequency");
  const [fields, setFields] = useState<Set<string>>(new Set());
  const [olsTarget, setOlsTarget] = useState("");
  const [predictAt, setPredictAt] = useState("");
  const [zThreshold, setZThreshold] = useState("3.5");
  const [iqrK, setIqrK] = useState("1.5");
  const [valueField, setValueField] = useState("");
  const [idwPower, setIdwPower] = useState("2");
  const [interpTargets, setInterpTargets] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<GeoAiResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/geoos/geoai");
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        setCapability({ title: body.title, honesty: body.honesty, sample: body.sample });
        setCapErr(null);
      } catch (e) {
        setCapErr(e instanceof Error ? e.message : String(e));
      }
    })();
  }, []);

  const parseDataset = useCallback((raw: string) => {
    if (raw.trim() === "") {
      setParsed(null);
      setParseErr(null);
      return;
    }
    try {
      const doc = JSON.parse(raw) as { type?: string; features?: { properties?: Record<string, unknown> }[] };
      if (doc.type !== "FeatureCollection" || !Array.isArray(doc.features)) {
        throw new Error('pasted data must be a GeoJSON FeatureCollection with a "features" array');
      }
      const names: string[] = [];
      const kinds = new Map<string, { numeric: number; other: number; values: Set<string> }>();
      for (const f of doc.features) {
        const props = (f.properties ?? {}) as Record<string, unknown>;
        for (const name of Object.keys(props)) {
          if (!kinds.has(name)) {
            kinds.set(name, { numeric: 0, other: 0, values: new Set() });
            names.push(name);
          }
          const v = props[name];
          const entry = kinds.get(name)!;
          if (typeof v === "number" && Number.isFinite(v)) entry.numeric += 1;
          else entry.other += 1;
          if (typeof v === "string" || typeof v === "boolean" || typeof v === "number") entry.values.add(String(v));
        }
      }
      const props = names.map((name) => {
        const e = kinds.get(name)!;
        const isNumeric = e.numeric > 0 && e.other === 0;
        return {
          name,
          kind: (isNumeric ? "numeric" : "categorical") as "numeric" | "categorical",
          classes: isNumeric ? undefined : [...e.values].slice(0, 12),
        };
      });
      setParsed({ n: doc.features.length, props });
      setParseErr(null);
      const firstCat = props.find((p) => p.kind === "categorical");
      setLabel((prev) => prev || firstCat?.name || props[0]?.name || "");
      const firstNum = props.find((p) => p.kind === "numeric");
      setValueField((prev) => prev || firstNum?.name || "");
      setOlsTarget((prev) => prev || firstNum?.name || "");
      setFields(new Set(props.filter((p) => p.kind === "numeric").map((p) => p.name)));
    } catch (e) {
      setParsed(null);
      setParseErr(e instanceof Error ? e.message : String(e));
    }
  }, []);

  const loadSample = useCallback(() => {
    if (!capability) return;
    const raw = JSON.stringify(capability.sample.data, null, 2);
    setText(raw);
    parseDataset(raw);
  }, [capability, parseDataset]);

  const numericProps = useMemo(() => (parsed?.props ?? []).filter((p) => p.kind === "numeric"), [parsed]);
  const catProps = useMemo(() => (parsed?.props ?? []).filter((p) => p.kind === "categorical"), [parsed]);
  const maxKKmeans = Math.max(1, Math.min(parsed?.n ?? 1, 12));
  const maxKKnn = Math.max(1, Math.min((parsed?.n ?? 2) - 1, 20));

  const toggleField = (name: string) => {
    setFields((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const run = useCallback(async () => {
    if (!parsed) return;
    setBusy(true);
    setError(null);
    try {
      const data = JSON.parse(text) as unknown;
      const params: Record<string, unknown> = {};
      if (action === "kmeans") {
        params.k = k;
        params.seed = Number(seed);
        params.normalize = normalize;
        params.elbow = elbow;
        if (fields.size > 0 && fields.size !== numericProps.length) params.fields = [...fields];
      } else if (action === "knn") {
        params.label = label || undefined;
        params.k = k;
        params.normalize = normalize;
        if (fields.size > 0 && fields.size !== numericProps.length) params.fields = [...fields];
      } else if (action === "bayes") {
        params.label = label || undefined;
        params.priors = priors;
        if (fields.size > 0 && fields.size !== numericProps.length) params.fields = [...fields];
      } else if (action === "ols") {
        params.target = olsTarget || undefined;
        params.predictors = [...fields];
        if (predictAt.trim() !== "") {
          const x0 = predictAt.split(",").map((s) => Number(s.trim()));
          if (x0.some((v) => !Number.isFinite(v))) throw new Error(`prediction vector must be ${fields.size} comma-separated finite numbers; got "${predictAt}"`);
          params.predictAt = [x0];
        }
      } else if (action === "anomaly") {
        params.zThreshold = Number(zThreshold);
        params.iqrK = Number(iqrK);
        if (fields.size > 0 && fields.size !== numericProps.length) params.fields = [...fields];
      } else {
        params.valueField = valueField || undefined;
        params.idwPower = Number(idwPower);
        if (interpTargets.trim() !== "") {
          const t = JSON.parse(interpTargets) as unknown;
          if (!Array.isArray(t)) throw new Error("interpolation targets must be a JSON array of {lon, lat} objects");
          params.targets = t;
        }
      }
      const res = await fetch("/api/geoos/geoai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, data, params }),
      });
      const body = (await res.json()) as GeoAiResponse;
      if (!res.ok) {
        setResult(null);
        setError(body.error ?? `HTTP ${res.status}: ${JSON.stringify(body)}`);
        return;
      }
      setResult(body);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setResult(null);
    } finally {
      setBusy(false);
    }
  }, [action, elbow, fields, iqrK, idwPower, interpTargets, k, label, normalize, numericProps.length, olsTarget, parsed, predictAt, priors, seed, text, valueField, zThreshold]);

  return (
    <div className="flex flex-col gap-3">
      <Panel title={capability?.title ?? "GeoAI"} actions={<Badge variant="outline" className="border-zinc-700 bg-zinc-800/60 px-1.5 py-0 text-[10px] text-zinc-400">classical ML from scratch</Badge>}>
        <p className="text-xs leading-relaxed text-zinc-400">
          Classical machine learning implemented from scratch: k-means, k-NN, Gaussian naive Bayes, OLS regression, robust anomaly scores, IDW and
          kriging-lite interpolation, all hand-written with seeded deterministic math. <span className="font-semibold text-amber-300">No deep learning, no neural
          networks, no pretrained models, no satellite imagery inference:</span> everything runs on the vector attributes pasted below. Distances are
          planar Euclidean on pasted coordinates; kriging-lite is capped at 200 points and assumes stationary isotropy.
        </p>
        {capErr ? <div className="mt-2"><ErrLine>{capErr}</ErrLine></div> : null}
        {capability ? (
          <ul className="mt-2 list-disc space-y-0.5 pl-5 text-[11px] leading-relaxed text-zinc-500">
            {capability.honesty.map((h, i) => (
              <li key={i}>{h}</li>
            ))}
          </ul>
        ) : null}
      </Panel>

      <Panel
        title="Dataset (paste vector attributes)"
        actions={
          <Button onClick={loadSample} disabled={!capability} variant="outline" className="h-7 border-zinc-700 bg-zinc-900 px-2 text-xs text-zinc-300 hover:bg-zinc-800">
            Load SAMPLE dataset
          </Button>
        }
      >
        <Textarea
          aria-label="dataset paste area"
          className="h-56 resize-y border-zinc-800 bg-zinc-950 font-mono text-xs text-zinc-200"
          placeholder={capability ? "Paste a GeoJSON FeatureCollection of Point features, or load the SAMPLE dataset." : "loading sample..."}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            parseDataset(e.target.value);
          }}
        />
        {parseErr ? <div className="mt-2"><ErrLine>{parseErr}</ErrLine></div> : null}
        {parsed ? (
          <p className="mt-2 text-xs text-zinc-500">
            {parsed.n} point feature{parsed.n === 1 ? "" : "s"}; {numericProps.length} numeric propert{numericProps.length === 1 ? "y" : "ies"} ({numericProps.map((p) => p.name).join(", ") || "none"});{" "}
            {catProps.length} categorical ({catProps.map((p) => p.name).join(", ") || "none"}). The SAMPLE dataset is synthetic land-cover-style demo data, honestly marked.
          </p>
        ) : null}
      </Panel>

      <Panel title="Action">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6" role="group" aria-label="action cards">
          {ACTIONS.map((op) => (
            <button
              key={op.id}
              type="button"
              aria-label={`${op.label}: ${op.hint}`}
              aria-pressed={action === op.id}
              onClick={() => setAction(op.id)}
              className={`rounded-lg border px-3 py-2.5 text-left transition-colors ${
                action === op.id
                  ? "border-emerald-700 bg-emerald-600/15 text-emerald-200"
                  : "border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700 hover:bg-zinc-800/60"
              }`}
            >
              <div className="text-sm font-semibold">{op.label}</div>
              <div className="mt-0.5 text-[10px] leading-tight text-zinc-500">{op.hint}</div>
            </button>
          ))}
        </div>

        <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="flex flex-col gap-3">
            {action === "kmeans" || action === "knn" ? (
              <div>
                <div className="mb-1 flex items-center justify-between text-xs text-zinc-400">
                  <span>k ({action === "kmeans" ? "clusters" : "neighbors"})</span>
                  <span className="font-mono text-emerald-300">{k}</span>
                </div>
                <Slider id="geoai-k" aria-label="k slider" min={1} max={action === "kmeans" ? maxKKmeans : maxKKnn} step={1} value={[Math.min(k, action === "kmeans" ? maxKKmeans : maxKKnn)]} onValueChange={(v) => setK(v[0] ?? 1)} />
              </div>
            ) : null}
            {action === "kmeans" ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-zinc-400" htmlFor="geoai-seed">k-means++ seed (deterministic)</label>
                  <Input id="geoai-seed" aria-label="kmeans seed" inputMode="numeric" value={seed} onChange={(e) => setSeed(e.target.value)} className="w-full border-zinc-800 bg-zinc-950" />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400" htmlFor="geoai-norm">feature scaling</label>
                  <Select value={normalize} onValueChange={setNormalize}>
                    <SelectTrigger id="geoai-norm" aria-label="feature scaling" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="minmax">min-max (recommended)</SelectItem>
                      <SelectItem value="none">none (raw)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <label className="flex items-center gap-2 text-xs text-zinc-400">
                  <Checkbox checked={elbow} onCheckedChange={(v) => setElbow(v === true)} aria-label="elbow helper" />
                  elbow helper (k = 2..8 WSS deltas)
                </label>
              </div>
            ) : null}
            {action === "knn" || action === "bayes" ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-zinc-400" htmlFor="geoai-label">Label property</label>
                  <Select value={label} onValueChange={setLabel}>
                    <SelectTrigger id="geoai-label" aria-label="label property" className="w-full"><SelectValue placeholder="pick a property" /></SelectTrigger>
                    <SelectContent className="max-h-64">
                      {(parsed?.props ?? []).map((p) => (
                        <SelectItem key={p.name} value={p.name}>{p.name} [{p.kind}]</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {action === "bayes" ? (
                  <div>
                    <label className="mb-1 block text-xs text-zinc-400" htmlFor="geoai-priors">Priors</label>
                    <Select value={priors} onValueChange={setPriors}>
                      <SelectTrigger id="geoai-priors" aria-label="priors" className="w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="frequency">frequency (class share)</SelectItem>
                        <SelectItem value="uniform">uniform (1 per class)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                ) : (
                  <div>
                    <label className="mb-1 block text-xs text-zinc-400" htmlFor="geoai-knn-norm">feature scaling</label>
                    <Select value={normalize} onValueChange={setNormalize}>
                      <SelectTrigger id="geoai-knn-norm" aria-label="knn feature scaling" className="w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="minmax">min-max (refit per fold)</SelectItem>
                        <SelectItem value="none">none (raw)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            ) : null}
            {action === "ols" ? (
              <div className="grid grid-cols-1 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-zinc-400" htmlFor="geoai-target">Target property</label>
                  <Select value={olsTarget} onValueChange={setOlsTarget}>
                    <SelectTrigger id="geoai-target" aria-label="ols target" className="w-full"><SelectValue placeholder="pick a numeric property" /></SelectTrigger>
                    <SelectContent className="max-h-64">
                      {numericProps.map((p) => (
                        <SelectItem key={p.name} value={p.name}>{p.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400" htmlFor="geoai-predict">Predict at (comma-separated values in field order, optional)</label>
                  <Input id="geoai-predict" aria-label="ols prediction vector" value={predictAt} onChange={(e) => setPredictAt(e.target.value)} placeholder="e.g. 0.4, 150" className="w-full border-zinc-800 bg-zinc-950" />
                </div>
              </div>
            ) : null}
            {action === "anomaly" ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-zinc-400" htmlFor="geoai-z">MAD z threshold</label>
                  <Input id="geoai-z" aria-label="mad z threshold" inputMode="decimal" value={zThreshold} onChange={(e) => setZThreshold(e.target.value)} className="w-full border-zinc-800 bg-zinc-950" />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400" htmlFor="geoai-iqrk">IQR fence multiplier</label>
                  <Input id="geoai-iqrk" aria-label="iqr fence multiplier" inputMode="decimal" value={iqrK} onChange={(e) => setIqrK(e.target.value)} className="w-full border-zinc-800 bg-zinc-950" />
                </div>
              </div>
            ) : null}
            {action === "interpolate" ? (
              <div className="grid grid-cols-1 gap-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs text-zinc-400" htmlFor="geoai-vf">Value field</label>
                    <Select value={valueField} onValueChange={setValueField}>
                      <SelectTrigger id="geoai-vf" aria-label="interpolation value field" className="w-full"><SelectValue placeholder="pick a numeric property" /></SelectTrigger>
                      <SelectContent className="max-h-64">
                        {numericProps.map((p) => (
                          <SelectItem key={p.name} value={p.name}>{p.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-zinc-400" htmlFor="geoai-power">IDW power p</label>
                    <Input id="geoai-power" aria-label="idw power" inputMode="decimal" value={idwPower} onChange={(e) => setIdwPower(e.target.value)} className="w-full border-zinc-800 bg-zinc-950" />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400" htmlFor="geoai-targets">Prediction targets (JSON array of {"{lon, lat}"}, optional)</label>
                  <Input id="geoai-targets" aria-label="interpolation targets" value={interpTargets} onChange={(e) => setInterpTargets(e.target.value)} placeholder='[{"lon": -1.25, "lat": 50.61}]' className="w-full border-zinc-800 bg-zinc-950" />
                </div>
              </div>
            ) : null}
            <div className="flex items-end">
              <Button onClick={run} disabled={!parsed || busy} aria-label="run geoai action" className="w-full bg-emerald-600 text-white hover:bg-emerald-500 sm:w-auto">
                {busy ? "Running..." : `Run ${action}`}
              </Button>
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-medium text-zinc-400">Feature fields (attributes used as the model input)</p>
            <div className="flex flex-col gap-1.5">
              {numericProps.length === 0 ? <p className="text-xs text-zinc-500">no numeric properties detected in the pasted data</p> : null}
              {numericProps.map((p) => (
                <label key={p.name} className="flex items-center gap-2 text-xs text-zinc-300">
                  <Checkbox checked={fields.has(p.name)} onCheckedChange={() => toggleField(p.name)} aria-label={`use field ${p.name}`} />
                  <span className="font-mono">{p.name}</span>
                </label>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-zinc-500">
              {fields.size === numericProps.length && numericProps.length > 0 ? "all numeric fields are used when nothing is deselected" : `${fields.size} of ${numericProps.length} selected`}
              {action === "ols" ? "; OLS uses this selection as the predictor list" : ""}
            </p>
          </div>
        </div>
      </Panel>

      {error ? (
        <Panel title="Error">
          <ErrLine>{error}</ErrLine>
        </Panel>
      ) : null}

      {result ? <ResultView response={result} /> : null}
    </div>
  );
}

// --------------------------------------------------------------- results

function ResultView({ response }: { response: GeoAiResponse }) {
  const header = (
    <p className="text-xs text-zinc-500">
      {response.n} point features
      {response.label ? ` | label ${response.label}` : ""}
      {response.target ? ` | target ${response.target}` : ""}
      {response.predictors ? ` | predictors ${response.predictors.join(", ")}` : ""}
      {response.valueField ? ` | value field ${response.valueField}` : ""}
    </p>
  );
  const r = response.result;
  if (response.action === "kmeans") return <Panel title="K-means result">{header}<KmeansView result={r as KmeansResult} /></Panel>;
  if (response.action === "knn") {
    return (
      <Panel title={`K-NN result (${(r as KnnClassifyResult).mode ?? (r as KnnRegressResult).mode})`}>
        {header}
        {(r as KnnClassifyResult).mode === "classify" ? <KnnClassifyView result={r as KnnClassifyResult} /> : <KnnRegressView result={r as KnnRegressResult} />}
      </Panel>
    );
  }
  if (response.action === "bayes") return <Panel title="Gaussian naive Bayes result">{header}<BayesView result={r as NbResult} /></Panel>;
  if (response.action === "ols") return <Panel title="OLS result">{header}<OlsView result={r as OlsResponse} predictors={response.predictors ?? []} target={response.target ?? ""} /></Panel>;
  if (response.action === "anomaly") return <Panel title="Anomaly result">{header}<AnomalyView result={r as AnomalyResult} /></Panel>;
  return <Panel title="Interpolation result">{header}<InterpView result={r as InterpResult} /></Panel>;
}

function KmeansView({ result }: { result: KmeansResult }) {
  return (
    <div className="mt-2 flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCell label="k" value={String(result.k)} />
        <StatCell label="n points" value={String(result.n)} />
        <StatCell label="seed (reproducible)" value={String(result.seed)} />
        <StatCell label="Lloyd iterations" value={`${result.iterations} (${result.stopReason})`} />
        <StatCell label="WSS (within-cluster SS)" value={fmt(result.wss, 4)} />
        <StatCell label="mean silhouette" value={fmt(result.meanSilhouette, 4)} />
        <StatCell label="scaling" value={result.normalize === "minmax" ? "min-max (constant cols to 0)" : "none (raw)"} />
        <StatCell label="empty cluster re-seeds" value={String(result.emptyClusterFixes)} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[360px] text-left text-sm" aria-label="cluster sizes and centroids">
          <thead>
            <tr className="border-b border-zinc-800 text-xs uppercase tracking-wider text-zinc-500">
              <th className="py-1.5 pr-3 font-medium">cluster</th>
              <th className="py-1.5 pr-3 font-medium">size</th>
              <th className="py-1.5 pr-3 font-medium">centroid (input space)</th>
            </tr>
          </thead>
          <tbody>
            {result.centroids.map((c, i) => (
              <tr key={i} className="border-b border-zinc-800/60">
                <td className="py-1.5 pr-3 font-mono text-zinc-400">{i}</td>
                <td className="py-1.5 pr-3 font-mono text-zinc-200">{result.counts[i]}</td>
                <td className="py-1.5 pr-3 font-mono text-emerald-300">[{c.map((v) => fmtNumber(v, 4)).join(", ")}]</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <p className="mb-1 text-xs text-zinc-400">Silhouette histogram, s = (b - a)/max(a, b) per point over [-1, 1] (lone points get s = 0 by definition)</p>
        <SilhouetteSvg scores={result.silhouettes} />
      </div>
      {result.elbow ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[300px] text-left text-sm" aria-label="elbow helper WSS by k">
            <thead>
              <tr className="border-b border-zinc-800 text-xs uppercase tracking-wider text-zinc-500">
                <th className="py-1.5 pr-3 font-medium">k</th>
                <th className="py-1.5 pr-3 font-medium">WSS</th>
                <th className="py-1.5 pr-3 font-medium">delta from previous k</th>
              </tr>
            </thead>
            <tbody>
              {result.elbow.ks.map((kk, i) => (
                <tr key={kk} className="border-b border-zinc-800/60">
                  <td className="py-1.5 pr-3 font-mono text-zinc-200">{kk}</td>
                  <td className="py-1.5 pr-3 font-mono text-zinc-300">{fmt(result.elbow!.wss[i], 4)}</td>
                  <td className="py-1.5 pr-3 font-mono text-zinc-300">{result.elbow!.deltas[i] === null ? "-" : fmt(result.elbow!.deltas[i] as number, 4)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-zinc-500">{result.elbow.note}</p>
        </div>
      ) : null}
      <NoteLine>{result.note}</NoteLine>
    </div>
  );
}

function KnnClassifyView({ result }: { result: KnnClassifyResult }) {
  return (
    <div className="mt-2 flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCell label="LOO accuracy" value={`${(result.accuracy * 100).toFixed(1)}%`} />
        <StatCell label="k neighbors" value={String(result.k)} />
        <StatCell label="classes" value={result.classes.join(", ")} />
        <StatCell label="scaling" value={result.normalize === "minmax" ? "min-max refit per fold" : "none"} />
      </div>
      <PerClassView perClass={result.perClass} />
      <ConfusionView cm={result.confusion} />
      <NoteLine>{result.note}</NoteLine>
    </div>
  );
}

function KnnRegressView({ result }: { result: KnnRegressResult }) {
  return (
    <div className="mt-2 flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCell label="LOO MAE" value={fmt(result.mae, 4)} />
        <StatCell label="LOO RMSE" value={fmt(result.rmse, 4)} />
        <StatCell label="k neighbors" value={String(result.k)} />
        <StatCell label="n" value={String(result.n)} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[320px] text-left text-sm" aria-label="knn regression leave-one-out predictions">
          <thead>
            <tr className="border-b border-zinc-800 text-xs uppercase tracking-wider text-zinc-500">
              <th className="py-1.5 pr-3 font-medium">feature index</th>
              <th className="py-1.5 pr-3 font-medium">true</th>
              <th className="py-1.5 pr-3 font-medium">predicted</th>
              <th className="py-1.5 pr-3 font-medium">error</th>
            </tr>
          </thead>
          <tbody>
            {result.predictions.map((p) => (
              <tr key={p.index} className="border-b border-zinc-800/60">
                <td className="py-1.5 pr-3 font-mono text-zinc-400">{p.index}</td>
                <td className="py-1.5 pr-3 font-mono text-zinc-200">{fmt(p.truth, 4)}</td>
                <td className="py-1.5 pr-3 font-mono text-emerald-300">{fmt(p.predicted, 4)}</td>
                <td className={`py-1.5 pr-3 font-mono ${p.error >= 0 ? "text-zinc-300" : "text-red-300"}`}>{fmt(p.error, 4)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <NoteLine>{result.note}</NoteLine>
    </div>
  );
}

function BayesView({ result }: { result: NbResult }) {
  const m = result.model;
  return (
    <div className="mt-2 flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCell label="LOO accuracy" value={`${(result.loo.accuracy * 100).toFixed(1)}%`} />
        <StatCell label="classes" value={m.classes.join(", ")} />
        <StatCell label="priors" value={m.classes.map((c, i) => `${c} ${fmt(m.priors[i], 3)}`).join("; ")} />
        <StatCell label="variance smoothing" value={`varSmoothing ${m.varSmoothing} x per-feature variance`} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] text-left text-sm" aria-label="per-feature class-conditional means">
          <thead>
            <tr className="border-b border-zinc-800 text-xs uppercase tracking-wider text-zinc-500">
              <th className="py-1.5 pr-3 font-medium">class</th>
              <th className="py-1.5 pr-3 font-medium">prior</th>
              {Array.from({ length: result.dims }, (_, j) => (
                <th key={j} className="py-1.5 pr-3 font-medium">mean[f{j}]</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {m.classes.map((c, i) => (
              <tr key={c} className="border-b border-zinc-800/60">
                <td className="py-1.5 pr-3 font-mono text-zinc-200">{c}</td>
                <td className="py-1.5 pr-3 font-mono text-zinc-400">{fmt(m.priors[i], 3)}</td>
                {m.means[i].map((v, j) => (
                  <td key={j} className="py-1.5 pr-3 font-mono text-emerald-300">{fmt(v, 4)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-1 text-[11px] text-zinc-500">class-conditional means per feature (column f0 is the first selected field); variances carry the Laplace-style smoothing floor</p>
      </div>
      <PerClassView perClass={result.loo.perClass} />
      <ConfusionView cm={result.loo.confusion} />
      <NoteLine>{result.note}</NoteLine>
    </div>
  );
}

function OlsView({ result, predictors, target }: { result: OlsResponse; predictors: string[]; target: string }) {
  const fit = result.fit;
  const terms = ["intercept", ...predictors];
  return (
    <div className="mt-2 flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCell label={`R2 = 1 - SSE/SST (target ${target})`} value={fmt(fit.r2, 4)} />
        <StatCell label="adjusted R2" value={fmt(fit.adjR2, 4)} />
        <StatCell label={`F (df ${fit.p}, ${fit.df})`} value={fit.fStat === null ? "n/a" : Number.isFinite(fit.fStat) ? fmt(fit.fStat, 4) : "infinite (perfect fit)"} />
        <StatCell label="F p-value" value={fit.fPValue === null ? "n/a" : fmt(fit.fPValue, 6)} />
        <StatCell label="residual std error" value={fmt(fit.residualStdError, 4)} />
        <StatCell label="SSE / SST" value={`${fmt(fit.sse, 4)} / ${fmt(fit.sst, 4)}`} />
        <StatCell label="n / predictors / df" value={`${fit.n} / ${fit.p} / ${fit.df}`} />
        <StatCell label="solver" value="normal equations, Gaussian elimination + partial pivoting" />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[460px] text-left text-sm" aria-label="OLS coefficient table with standard errors, t statistics and p-values">
          <thead>
            <tr className="border-b border-zinc-800 text-xs uppercase tracking-wider text-zinc-500">
              <th className="py-1.5 pr-3 font-medium">term</th>
              <th className="py-1.5 pr-3 font-medium">coefficient</th>
              <th className="py-1.5 pr-3 font-medium">std error</th>
              <th className="py-1.5 pr-3 font-medium">t</th>
              <th className="py-1.5 pr-3 font-medium">p (two-sided)</th>
            </tr>
          </thead>
          <tbody>
            {fit.coefficients.map((b, j) => (
              <tr key={j} className="border-b border-zinc-800/60">
                <td className="py-1.5 pr-3 font-mono text-zinc-200">{terms[j] ?? `x${j}`}</td>
                <td className="py-1.5 pr-3 font-mono text-emerald-300">{fmt(b, 6)}</td>
                <td className="py-1.5 pr-3 font-mono text-zinc-300">{fit.se ? fmt(fit.se[j], 6) : "n/a (df 0)"}</td>
                <td className="py-1.5 pr-3 font-mono text-zinc-300">{fit.tStats && fit.tStats[j] !== null ? fmt(fit.tStats[j] as number, 4) : "n/a"}</td>
                <td className="py-1.5 pr-3 font-mono text-zinc-300">{fit.pValues && fit.pValues[j] !== null ? fmt(fit.pValues[j] as number, 6) : "n/a"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {result.predictions && result.predictions.length > 0 ? (
        <div>
          <p className="mb-1 text-xs text-zinc-400">Predictions with the interval approximation sigma * sqrt(1 + x0&apos;(X&apos;X)^-1 x0) (95% band is the normal 1.96 approximation)</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] text-left text-sm" aria-label="OLS predictions">
              <thead>
                <tr className="border-b border-zinc-800 text-xs uppercase tracking-wider text-zinc-500">
                  <th className="py-1.5 pr-3 font-medium">x0</th>
                  <th className="py-1.5 pr-3 font-medium">prediction</th>
                  <th className="py-1.5 pr-3 font-medium">prediction SE</th>
                  <th className="py-1.5 pr-3 font-medium">95% band (normal approx)</th>
                </tr>
              </thead>
              <tbody>
                {result.predictions.map((p, i) => (
                  <tr key={i} className="border-b border-zinc-800/60">
                    <td className="py-1.5 pr-3 font-mono text-zinc-400">[{p.x0.join(", ")}]</td>
                    <td className="py-1.5 pr-3 font-mono text-emerald-300">{fmt(p.prediction, 6)}</td>
                    <td className="py-1.5 pr-3 font-mono text-zinc-300">{fmt(p.predictionSe, 6)}</td>
                    <td className="py-1.5 pr-3 font-mono text-zinc-300">{p.interval95NormalApprox ? `[${fmt(p.interval95NormalApprox[0], 4)}, ${fmt(p.interval95NormalApprox[1], 4)}]` : "n/a (df 0)"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
      <NoteLine>{fit.note}</NoteLine>
    </div>
  );
}

function AnomalyView({ result }: { result: AnomalyResult }) {
  return (
    <div className="mt-2 flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCell label="n points" value={String(result.n)} />
        <StatCell label="fields" value={result.fields.join(", ")} />
        <StatCell label="MAD z threshold" value={String(result.zThreshold)} />
        <StatCell label="points flagged (union)" value={String(result.flaggedUnion.length)} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-sm" aria-label="per-attribute robust statistics and flag counts">
          <thead>
            <tr className="border-b border-zinc-800 text-xs uppercase tracking-wider text-zinc-500">
              <th className="py-1.5 pr-3 font-medium">field</th>
              <th className="py-1.5 pr-3 font-medium">median</th>
              <th className="py-1.5 pr-3 font-medium">MAD</th>
              <th className="py-1.5 pr-3 font-medium">Q1 / Q3</th>
              <th className="py-1.5 pr-3 font-medium">IQR</th>
              <th className="py-1.5 pr-3 font-medium">fences</th>
              <th className="py-1.5 pr-3 font-medium">MAD-z flagged</th>
              <th className="py-1.5 pr-3 font-medium">IQR flagged</th>
            </tr>
          </thead>
          <tbody>
            {result.perAttribute.map((a) => (
              <tr key={a.field} className="border-b border-zinc-800/60">
                <td className="py-1.5 pr-3 font-mono text-zinc-200">{a.field}</td>
                <td className="py-1.5 pr-3 font-mono text-zinc-300">{fmt(a.median, 4)}</td>
                <td className="py-1.5 pr-3 font-mono text-zinc-300">{fmt(a.mad, 4)}</td>
                <td className="py-1.5 pr-3 font-mono text-zinc-300">{fmt(a.q1, 3)} / {fmt(a.q3, 3)}</td>
                <td className="py-1.5 pr-3 font-mono text-zinc-300">{fmt(a.iqr, 4)}</td>
                <td className="py-1.5 pr-3 font-mono text-zinc-400">[{fmt(a.lowerFence, 3)}, {fmt(a.upperFence, 3)}]</td>
                <td className="py-1.5 pr-3 font-mono text-red-300">{a.madFlagged.length > 0 ? a.madFlagged.join(", ") : "none"}</td>
                <td className="py-1.5 pr-3 font-mono text-red-300">{a.iqrFlagged.length > 0 ? a.iqrFlagged.join(", ") : "none"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {result.mahalanobis ? (
        <div>
          <p className="mb-1 text-xs text-zinc-400">
            Mahalanobis d2 with ridge-regularized covariance; cutoff rule: {result.mahalanobis.cutoffRule}
            {result.mahalanobis.cutoff !== null && Number.isFinite(result.mahalanobis.cutoff) ? ` = ${fmt(result.mahalanobis.cutoff, 4)}` : ""}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] text-left text-sm" aria-label="Mahalanobis flagged points with per-field contributions">
              <thead>
                <tr className="border-b border-zinc-800 text-xs uppercase tracking-wider text-zinc-500">
                  <th className="py-1.5 pr-3 font-medium">feature index</th>
                  <th className="py-1.5 pr-3 font-medium">d2</th>
                  <th className="py-1.5 pr-3 font-medium">top contributing fields</th>
                </tr>
              </thead>
              <tbody>
                {result.mahalanobis.flagged.length === 0 ? (
                  <tr><td colSpan={3} className="py-1.5 font-mono text-xs text-zinc-500">no point exceeds the d2 cutoff</td></tr>
                ) : (
                  result.mahalanobis.flagged.map((i) => {
                    const contrib = result.mahalanobis!.contributions[i]
                      .map((c, j) => ({ field: result.fields[j], c }))
                      .sort((a, b) => Math.abs(b.c) - Math.abs(a.c))
                      .slice(0, 3);
                    return (
                      <tr key={i} className="border-b border-zinc-800/60">
                        <td className="py-1.5 pr-3 font-mono text-red-300">{i}</td>
                        <td className="py-1.5 pr-3 font-mono text-zinc-200">{fmt(result.mahalanobis!.d2[i], 4)}</td>
                        <td className="py-1.5 pr-3 font-mono text-zinc-300">{contrib.map((e) => `${e.field} ${fmt(e.c, 3)}`).join(", ")}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <NoteLine>Multivariate Mahalanobis scan skipped: every attribute is constant (covariance trace 0), so no distance is defined.</NoteLine>
      )}
      <NoteLine>{result.note}</NoteLine>
    </div>
  );
}

function InterpView({ result }: { result: InterpResult }) {
  const kr = result.kriging;
  return (
    <div className="mt-2 flex flex-col gap-3">
      <p className="text-xs font-medium text-zinc-400">Cross-tab: leave-one-out CV error, IDW vs kriging-lite ({result.n} points)</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[360px] text-left text-sm" aria-label="IDW versus kriging-lite cross-validated MAE">
          <thead>
            <tr className="border-b border-zinc-800 text-xs uppercase tracking-wider text-zinc-500">
              <th className="py-1.5 pr-3 font-medium">method</th>
              <th className="py-1.5 pr-3 font-medium">CV MAE</th>
              <th className="py-1.5 pr-3 font-medium">CV RMSE</th>
            </tr>
          </thead>
          <tbody>
            {result.crossTab.rows.map((row) => (
              <tr key={row.method} className="border-b border-zinc-800/60">
                <td className="py-1.5 pr-3 font-mono text-zinc-200">{row.method}</td>
                <td className="py-1.5 pr-3 font-mono text-emerald-300">{fmt(row.mae, 4)}</td>
                <td className="py-1.5 pr-3 font-mono text-zinc-300">{fmt(row.rmse, 4)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-zinc-500">{result.crossTab.note}</p>
      </div>
      {!kr.skipped ? (
        <div>
          <p className="mb-1 text-xs text-zinc-400">
            Spherical semivariogram fitted by moments: nugget {fmtNumber(kr.model.nugget, 4)}, sill {fmtNumber(kr.model.sill, 4)}, range {fmtNumber(kr.model.range, 4)}, maxLag {fmtNumber(kr.model.maxLag, 4)}
          </p>
          <SemivariogramSvg bins={kr.semivariogram.bins} model={kr.model} />
          <p className="mt-1 text-[11px] text-zinc-500">{kr.semivariogram.fitNote}</p>
        </div>
      ) : (
        <NoteLine>{kr.reason}</NoteLine>
      )}
      {result.idw.predictions.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-left text-sm" aria-label="predictions at targets by both methods">
            <thead>
              <tr className="border-b border-zinc-800 text-xs uppercase tracking-wider text-zinc-500">
                <th className="py-1.5 pr-3 font-medium">target (lon, lat)</th>
                <th className="py-1.5 pr-3 font-medium">IDW</th>
                <th className="py-1.5 pr-3 font-medium">kriging-lite</th>
                <th className="py-1.5 pr-3 font-medium">kriging variance</th>
              </tr>
            </thead>
            <tbody>
              {result.idw.predictions.map((p, i) => {
                const kp = !kr.skipped && kr.predictions[i] ? kr.predictions[i].value : null;
                const kv = !kr.skipped && kr.predictions[i] ? kr.predictions[i].variance : null;
                return (
                  <tr key={i} className="border-b border-zinc-800/60">
                    <td className="py-1.5 pr-3 font-mono text-zinc-400">({fmtNumber(p.x, 5)}, {fmtNumber(p.y, 5)})</td>
                    <td className="py-1.5 pr-3 font-mono text-emerald-300">{fmt(p.value, 4)}{p.exact ? " (data point)" : ""}</td>
                    <td className="py-1.5 pr-3 font-mono text-zinc-200">{kp === null ? "skipped" : fmt(kp, 4)}</td>
                    <td className="py-1.5 pr-3 font-mono text-zinc-400">{kv === null ? "-" : fmt(kv, 4)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-xs text-zinc-500">No targets requested; only the cross-validated comparison above is shown. IDW is exact at data points; kriging-lite is an exact interpolator (data points are reproduced).</p>
      )}
      {!kr.skipped ? <NoteLine>{kr.note}</NoteLine> : null}
    </div>
  );
}
