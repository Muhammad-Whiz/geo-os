"use client";

// GEO OS Research app: Research and Scientific Analysis (dept R) methods,
// Moran's I, bootstrap CI, Welch t-test and the Clark-Evans index, plus
// Geospatial Intelligence and Public Safety (dept W) tools, terrain line of
// sight over real DEM elevations and an AOI change summary. Self-contained
// local state; computation runs through POST /api/geoos/research; sample
// generators are seeded and deterministic and are labeled synthetic wherever
// they appear; every API error is surfaced verbatim.

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Panel, fmtNumber } from "./shared-ui";
import { generatePattern, generateValues, generateWelchGroups, generateSampleAoiPair, mulberry32 } from "@/lib/geoos/research";

type RMethod = "moran" | "bootstrap" | "welch" | "clark-evans";
type WMethod = "los" | "aoi-diff";

// ---------------------------------------------------------------- types

type MoranResult = {
  n: number;
  weightsKind: string;
  kUsed: number | null;
  bandUsedM: number | null;
  isolatedPoints: number;
  links: number;
  I: number;
  expectedI: number;
  permutations: number;
  seed: number;
  permMean: number;
  permSd: number;
  zPermutation: number;
  pTwoSided: number;
  pGreater: number;
  pLess: number;
  note: string;
};

type BootstrapResult = {
  statistic: string;
  n: number;
  observed: number;
  iterations: number;
  seed: number;
  level: number;
  bootMean: number;
  bootSe: number;
  bias: number;
  ciPercentile: [number, number];
  ciBasic: [number, number];
  note: string;
};

type WelchResult = {
  nA: number;
  nB: number;
  meanA: number;
  meanB: number;
  diff: number;
  standardError: number;
  tStat: number;
  df: number;
  pTwoSided: number;
  cohensD: number;
  hedgesG: number;
  note: string;
};

type ClarkEvansResult = {
  n: number;
  studyArea: string;
  areaM2: number;
  perimeterM: number;
  lambda: number;
  meanNnDistanceM: number;
  naive: { expectedM: number; R: number; z: number; pClustered: number; pDispersed: number; pTwoSided: number; basis: string };
  monteCarlo: { simulations: number; seed: number; simulatedMeanM: number; simulatedSd: number; R: number; pClustered: number; pDispersed: number; pTwoSided: number; requestedSimulations: number };
  caveat: string;
};

type LosRow = { index: number; lat: number; lon: number; distanceM: number; elevationM: number; correctedM: number; lineM: number; clearanceM: number; blocks: boolean };

type LosResult = {
  distanceM: number;
  observer: { elevationM: number; heightM: number; eyeM: number };
  target: { elevationM: number; heightM: number; eyeCorrectedM: number };
  clear: boolean;
  blockIndex: number | null;
  blockDistanceM: number | null;
  minClearanceM: number;
  minClearanceIndex: number | null;
  horizonAngleDeg: number | null;
  targetAngleDeg: number;
  refractionK: number;
  earthRadiusM: number;
  samples: LosRow[];
  note: string;
};

type AoiChangedRow = { key: string; centroidShiftM: number | null; areaBeforeM2: number | null; areaAfterM2: number | null; areaDeltaPct: number | null };

type AoiDiffResult = {
  keyProperty: string | null;
  mode: string;
  totalBefore: number;
  totalAfter: number;
  added: string[];
  removed: string[];
  changed: AoiChangedRow[];
  unchanged: string[];
  addedUpperBound: number | null;
  removedUpperBound: number | null;
  unchangedGeometryCount: number | null;
  notes: string[];
};

type OpResponse<T> = { operation: string; result?: T; profileSource?: string; upstreamAttempts?: { source: string; error: string }[]; error?: string };

// ------------------------------------------------------------- small ui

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
    <Badge variant="outline" className="bg-emerald-600/20 text-emerald-300 border-emerald-700 hover:bg-emerald-600/30 px-1.5 py-0 text-[10px]">significant</Badge>
  ) : (
    <Badge variant="outline" className="bg-zinc-700/40 text-zinc-400 border-zinc-600 hover:bg-zinc-700/60 px-1.5 py-0 text-[10px]">not significant</Badge>
  );
}

function Caveat({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-2 rounded border border-amber-900/60 bg-amber-950/30 px-2.5 py-2 text-xs leading-relaxed text-amber-300/90">
      {children}
    </p>
  );
}

function ErrorBox({ message }: { message: string }) {
  return (
    <div className="mt-3 rounded border border-red-900 bg-red-950/40 px-3 py-2" aria-label="error">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-red-400">Error (verbatim)</div>
      <div className="mt-1 font-mono text-xs leading-relaxed text-red-200 break-words">{message}</div>
    </div>
  );
}

function fmt(v: number | null | undefined, digits = 4): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "n/a";
  return fmtNumber(v, digits);
}

function fmtP(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "n/a";
  return v < 0.001 ? `< 0.001` : fmtNumber(v, 4);
}

function fmtM2(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "n/a";
  return `${fmtNumber(v, 0)} m² (${fmtNumber(v / 1e6, 4)} km²)`;
}

async function postOp(operation: string, params: Record<string, unknown>): Promise<OpResponse<never>> {
  const res = await fetch("/api/geoos/research", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ operation, params }),
  });
  const json = (await res.json()) as OpResponse<never>;
  if (!res.ok) throw new Error(String(json.error ?? `HTTP ${res.status} from /api/geoos/research`));
  return json;
}

function roundList(points: { lat: number; lon: number; value: number }[]): { lat: number; lon: number; value: number }[] {
  return points.map((p) => ({ lat: Number(p.lat.toFixed(6)), lon: Number(p.lon.toFixed(6)), value: Number(p.value.toFixed(4)) }));
}

// ------------------------------------------------------------ component

export function ResearchApp() {
  const [rMethod, setRMethod] = useState<RMethod>("moran");
  const [wMethod, setWMethod] = useState<WMethod>("los");

  // dept R inputs
  const [pointsText, setPointsText] = useState("");
  const [valuesText, setValuesText] = useState("");
  const [groupAText, setGroupAText] = useState("");
  const [groupBText, setGroupBText] = useState("");
  const [weights, setWeights] = useState<"knn" | "band">("knn");
  const [k, setK] = useState("4");
  const [bandM, setBandM] = useState("5000");
  const [permutations, setPermutations] = useState("999");
  const [seed, setSeed] = useState("20240517");
  const [statistic, setStatistic] = useState<"mean" | "proportion">("mean");
  const [level, setLevel] = useState("0.95");
  const [iterations, setIterations] = useState("2000");
  const [studyArea, setStudyArea] = useState<"bbox" | "hull">("bbox");
  const [simulations, setSimulations] = useState("999");

  // dept W inputs
  const [obsLat, setObsLat] = useState("24.86");
  const [obsLon, setObsLon] = useState("67.0");
  const [tgtLat, setTgtLat] = useState("24.968");
  const [tgtLon, setTgtLon] = useState("67.0");
  const [losSamples, setLosSamples] = useState("40");
  const [obsHeight, setObsHeight] = useState("2");
  const [tgtHeight, setTgtHeight] = useState("2");
  const [refractionK, setRefractionK] = useState("1.0");
  const [losSamplesText, setLosSamplesText] = useState("");
  const [beforeText, setBeforeText] = useState("");
  const [afterText, setAfterText] = useState("");
  const [keyProperty, setKeyProperty] = useState("");

  const [rBusy, setRBusy] = useState(false);
  const [rError, setRError] = useState<string | null>(null);
  const [rKind, setRKind] = useState<RMethod | null>(null);
  const [rData, setRData] = useState<unknown>(null);
  const [wBusy, setWBusy] = useState(false);
  const [wError, setWError] = useState<string | null>(null);
  const [wKind, setWKind] = useState<WMethod | null>(null);
  const [wMeta, setWMeta] = useState<{ profileSource?: string; upstreamAttempts?: { source: string; error: string }[] } | null>(null);
  const [wData, setWData] = useState<unknown>(null);

  function numParam(v: string, label: string): number {
    const n = Number(v.trim());
    if (!Number.isFinite(n)) throw new Error(`${label} is not a finite number: "${v}"`);
    return n;
  }

  function parseJson<T>(text: string, label: string): T {
    let doc: unknown;
    try {
      doc = JSON.parse(text);
    } catch (e) {
      throw new Error(`${label} is not valid JSON: ${(e as Error).message}`);
    }
    if (!Array.isArray(doc)) throw new Error(`${label} must be a JSON array`);
    return doc as T;
  }

  // ----------------------------------------------------------- dept R run

  async function runR() {
    setRBusy(true);
    setRError(null);
    setRData(null);
    setRKind(null);
    try {
      if (rMethod === "moran") {
        const points = parseJson<{ lat: number; lon: number; value: number }[]>(pointsText, "sample points");
        const params: Record<string, unknown> = {
          points,
          weights,
          permutations: numParam(permutations, "permutations"),
          seed: numParam(seed, "seed"),
        };
        if (weights === "knn") params.k = numParam(k, "k");
        else params.bandM = numParam(bandM, "band width (m)");
        const json = await postOp("moran", params);
        setRKind("moran");
        setRData(json);
      } else if (rMethod === "bootstrap") {
        const values = parseJson<number[]>(valuesText, "values");
        const json = await postOp("bootstrap", {
          values,
          statistic,
          level: numParam(level, "level"),
          iterations: numParam(iterations, "iterations"),
          seed: numParam(seed, "seed"),
        });
        setRKind("bootstrap");
        setRData(json);
      } else if (rMethod === "welch") {
        const a = parseJson<number[]>(groupAText, "group A");
        const b = parseJson<number[]>(groupBText, "group B");
        const json = await postOp("welch", { groupA: a, groupB: b });
        setRKind("welch");
        setRData(json);
      } else {
        const points = parseJson<{ lat: number; lon: number; value?: number }[]>(pointsText, "sample points");
        const json = await postOp("clark-evans", {
          points: points.map((p) => ({ lat: p.lat, lon: p.lon })),
          studyArea,
          simulations: numParam(simulations, "simulations"),
          seed: numParam(seed, "seed"),
        });
        setRKind("clark-evans");
        setRData(json);
      }
    } catch (e) {
      setRError(e instanceof Error ? e.message : String(e));
    } finally {
      setRBusy(false);
    }
  }

  // ----------------------------------------------------------- dept W run

  async function runW() {
    setWBusy(true);
    setWError(null);
    setWData(null);
    setWKind(null);
    setWMeta(null);
    try {
      if (wMethod === "los") {
        const params: Record<string, unknown> = {
          observerHeightM: numParam(obsHeight, "observer height (m)"),
          targetHeightM: numParam(tgtHeight, "target height (m)"),
          refractionK: numParam(refractionK, "refraction factor k"),
        };
        const pasted = losSamplesText.trim();
        if (pasted) {
          const samples = parseJson<{ lat: number; lon: number; elevationM: number }[]>(pasted, "elevation samples");
          params.samples = samples;
          const json = await postOp("los-samples", params);
          setWKind("los");
          setWMeta({ profileSource: "provided elevation samples (no upstream call)", upstreamAttempts: [] });
          setWData(json);
        } else {
          params.observer = { lat: numParam(obsLat, "observer lat"), lon: numParam(obsLon, "observer lon") };
          params.target = { lat: numParam(tgtLat, "target lat"), lon: numParam(tgtLon, "target lon") };
          params.samples = numParam(losSamples, "profile samples");
          const json = await postOp("los", params);
          setWKind("los");
          setWMeta({ profileSource: json.profileSource, upstreamAttempts: json.upstreamAttempts });
          setWData(json);
        }
      } else {
        const parseLayer = (text: string, label: string): unknown => {
          try {
            return JSON.parse(text) as unknown;
          } catch (e) {
            throw new Error(`${label} is not valid JSON: ${(e as Error).message}`);
          }
        };
        const before = parseLayer(beforeText, "before layer");
        const after = parseLayer(afterText, "after layer");
        const params: Record<string, unknown> = { before, after };
        if (keyProperty.trim()) params.keyProperty = keyProperty.trim();
        const json = await postOp("aoi-diff", params);
        setWKind("aoi-diff");
        setWData(json);
      }
    } catch (e) {
      setWError(e instanceof Error ? e.message : String(e));
    } finally {
      setWBusy(false);
    }
  }

  // ------------------------------------------------------ sample loaders

  function loadPoints(kind: "gradient" | "random" | "clustered" | "grid" | "dispersed") {
    const n = kind === "clustered" ? 90 : 120;
    setPointsText(JSON.stringify(roundList(generatePattern(kind, n, 20240517)), null, 0));
    setRMethod(kind === "gradient" || kind === "random" ? "moran" : "clark-evans");
    setRError(null);
    setRData(null);
    setRKind(null);
  }

  function loadValues(kind: "mean" | "proportion") {
    if (kind === "mean") setValuesText(JSON.stringify(generateValues(64, 42)));
    else {
      const rng = mulberry32(99);
      setValuesText(JSON.stringify(Array.from({ length: 80 }, () => (rng() < 0.45 ? 0 : 1))));
    }
    setStatistic(kind);
    setRMethod("bootstrap");
    setRError(null);
    setRData(null);
    setRKind(null);
  }

  function loadWelch() {
    const { a, b } = generateWelchGroups(40, 7);
    setGroupAText(JSON.stringify(a.map((v) => Number(v.toFixed(3)))));
    setGroupBText(JSON.stringify(b.map((v) => Number(v.toFixed(3)))));
    setRMethod("welch");
    setRError(null);
    setRData(null);
    setRKind(null);
  }

  function loadAoiSample() {
    const pair = generateSampleAoiPair();
    setBeforeText(JSON.stringify(pair.before, null, 1));
    setAfterText(JSON.stringify(pair.after, null, 1));
    setKeyProperty("id");
    setWMethod("aoi-diff");
    setWError(null);
    setWData(null);
    setWKind(null);
  }

  function loadLosFixture() {
    setLosSamplesText("");
    setObsLat("24.86");
    setObsLon("67.0");
    setTgtLat("24.968");
    setTgtLon("67.0");
    setLosSamples("40");
    setWMethod("los");
    setWError(null);
    setWData(null);
    setWKind(null);
  }

  // ----------------------------------------------------------- renderers

  function renderMoran(m: MoranResult) {
    return (
      <div className="mt-3 space-y-3">
        <div className="flex items-center gap-2">
          <span className="font-mono text-2xl font-semibold text-zinc-100">I = {fmt(m.I)}</span>
          <SigChip significant={m.pTwoSided < 0.05} />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatCell label="E[I] analytic" value={fmt(m.expectedI, 6)} />
          <StatCell label="z (permutation)" value={fmt(m.zPermutation)} />
          <StatCell label="p two-sided" value={fmtP(m.pTwoSided)} />
          <StatCell label="p clustered / dispersed" value={`${fmtP(m.pLess)} / ${fmtP(m.pGreater)}`} />
          <StatCell label="n / links" value={`${m.n} / ${m.links}`} />
          <StatCell label="weights" value={m.weightsKind === "knn" ? `symmetrized kNN k=${m.kUsed ?? "n/a"}` : `band ${fmt(m.bandUsedM, 0)} m`} />
          <StatCell label="permutation null mean / sd" value={`${fmt(m.permMean, 6)} / ${fmt(m.permSd, 6)}`} />
          <StatCell label="permutations / seed" value={`${m.permutations} / ${m.seed}`} />
        </div>
        <Caveat>{m.note}</Caveat>
      </div>
    );
  }

  function renderBootstrap(b: BootstrapResult) {
    return (
      <div className="mt-3 space-y-3">
        <div className="flex items-center gap-2">
          <span className="font-mono text-2xl font-semibold text-zinc-100">
            {b.observed.toFixed(4)}
            <span className="ml-2 text-sm font-normal text-zinc-400">
              {b.level * 100}% CI [{b.ciPercentile[0].toFixed(4)}, {b.ciPercentile[1].toFixed(4)}]
            </span>
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatCell label={`observed ${b.statistic}`} value={fmt(b.observed, 6)} />
          <StatCell label="percentile CI" value={`[${b.ciPercentile[0].toFixed(4)}, ${b.ciPercentile[1].toFixed(4)}]`} />
          <StatCell label="basic CI" value={`[${b.ciBasic[0].toFixed(4)}, ${b.ciBasic[1].toFixed(4)}]`} />
          <StatCell label="bootstrap SE" value={fmt(b.bootSe, 6)} />
          <StatCell label="bootstrap bias" value={fmt(b.bias, 6)} />
          <StatCell label="iterations / seed" value={`${b.iterations} / ${b.seed}`} />
          <StatCell label="n values" value={String(b.n)} />
        </div>
        <Caveat>{b.note}</Caveat>
      </div>
    );
  }

  function renderWelch(w: WelchResult) {
    return (
      <div className="mt-3 space-y-3">
        <div className="flex items-center gap-2">
          <span className="font-mono text-2xl font-semibold text-zinc-100">
            t = {fmt(w.tStat)}, p = {fmtP(w.pTwoSided)}
          </span>
          <SigChip significant={w.pTwoSided < 0.05} />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatCell label="mean A / n" value={`${fmt(w.meanA, 4)} / ${w.nA}`} />
          <StatCell label="mean B / n" value={`${fmt(w.meanB, 4)} / ${w.nB}`} />
          <StatCell label="diff A - B" value={fmt(w.diff, 6)} />
          <StatCell label="std error" value={fmt(w.standardError, 6)} />
          <StatCell label="Welch df" value={fmt(w.df, 2)} />
          <StatCell label="Cohen's d" value={fmt(w.cohensD, 4)} />
          <StatCell label="Hedges' g" value={fmt(w.hedgesG, 4)} />
        </div>
        <Caveat>{w.note}</Caveat>
      </div>
    );
  }

  function renderClark(c: ClarkEvansResult) {
    const mc = c.monteCarlo;
    return (
      <div className="mt-3 space-y-3">
        <div className="flex items-center gap-2">
          <span className="font-mono text-2xl font-semibold text-zinc-100">
            R = {fmt(c.naive.R)} (naive), {fmt(mc.R)} (Monte Carlo)
          </span>
          <SigChip significant={mc.pTwoSided < 0.05} />
          <Badge variant="outline" className="px-1.5 py-0 text-[10px] text-zinc-300">
            {c.naive.R < 1 ? "clustering" : c.naive.R > 1 ? "dispersion" : "random"}
          </Badge>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatCell label="n points" value={String(c.n)} />
          <StatCell label="study area" value={`${c.studyArea}: ${fmtM2(c.areaM2)}`} />
          <StatCell label="intensity lambda" value={`${fmt(c.lambda, 8)} /m²`} />
          <StatCell label="mean NN distance" value={`${fmt(c.meanNnDistanceM, 2)} m`} />
          <StatCell label="naive E[d] (1954)" value={`${fmt(c.naive.expectedM, 2)} m`} />
          <StatCell label="naive z / p two-sided" value={`${fmt(c.naive.z, 3)} / ${fmtP(c.naive.pTwoSided)}`} />
          <StatCell label="MC CSR mean / sd" value={`${fmt(mc.simulatedMeanM, 2)} / ${fmt(mc.simulatedSd, 2)} m`} />
          <StatCell label="MC p clustered / dispersed" value={`${fmtP(mc.pClustered)} / ${fmtP(mc.pDispersed)}`} />
          <StatCell label="MC simulations / seed" value={`${mc.simulations} / ${mc.seed}${mc.requestedSimulations !== mc.simulations ? ` (capped from ${mc.requestedSimulations})` : ""}`} />
        </div>
        <Caveat>{c.naive.basis}</Caveat>
        <Caveat>{c.caveat}</Caveat>
      </div>
    );
  }

  function renderLos(l: LosResult) {
    return (
      <div className="mt-3 space-y-3">
        <div className="flex items-center gap-2">
          <Badge variant="outline" className={l.clear ? "bg-emerald-600/20 text-emerald-300 border-emerald-700" : "bg-red-600/20 text-red-300 border-red-700"}>
            {l.clear ? "TARGET VISIBLE" : `BLOCKED at sample ${l.blockIndex}`}
          </Badge>
          <span className="font-mono text-sm text-zinc-300">{fmtNumber(l.distanceM / 1000, 2)} km profile</span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatCell label="observer eye (terrain + height)" value={`${fmt(l.observer.elevationM, 1)} + ${fmt(l.observer.heightM, 1)} = ${fmt(l.observer.eyeM, 2)} m`} />
          <StatCell label="target eye (curvature-corrected)" value={`${fmt(l.target.elevationM, 1)} + ${fmt(l.target.heightM, 1)} = ${fmt(l.target.eyeCorrectedM, 2)} m`} />
          <StatCell label="first block distance" value={l.blockDistanceM === null ? "n/a (visible)" : `${fmtNumber(l.blockDistanceM / 1000, 3)} km`} />
          <StatCell label="min clearance" value={l.minClearanceIndex === null ? "n/a" : `${fmt(l.minClearanceM, 2)} m at sample ${l.minClearanceIndex}`} />
          <StatCell label="horizon vs target angle" value={`${fmt(l.horizonAngleDeg, 3)} vs ${fmt(l.targetAngleDeg, 3)} deg`} />
          <StatCell label="refraction k / earth R" value={`${l.refractionK} / ${fmt(l.earthRadiusM, 0)} m`} />
        </div>
        <div className="max-h-48 overflow-auto rounded border border-zinc-800">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-zinc-900 text-zinc-400">
              <tr>
                <th className="px-2 py-1 text-left">#</th>
                <th className="px-2 py-1 text-right">dist km</th>
                <th className="px-2 py-1 text-right">elev m</th>
                <th className="px-2 py-1 text-right">corrected m</th>
                <th className="px-2 py-1 text-right">line m</th>
                <th className="px-2 py-1 text-right">clearance m</th>
                <th className="px-2 py-1 text-left">blocks</th>
              </tr>
            </thead>
            <tbody className="font-mono text-zinc-300">
              {l.samples.map((row) => (
                <tr key={row.index} className={row.blocks ? "bg-red-950/40" : ""}>
                  <td className="px-2 py-0.5">{row.index}</td>
                  <td className="px-2 py-0.5 text-right">{fmtNumber(row.distanceM / 1000, 3)}</td>
                  <td className="px-2 py-0.5 text-right">{fmt(row.elevationM, 1)}</td>
                  <td className="px-2 py-0.5 text-right">{fmt(row.correctedM, 1)}</td>
                  <td className="px-2 py-0.5 text-right">{fmt(row.lineM, 1)}</td>
                  <td className="px-2 py-0.5 text-right">{fmt(row.clearanceM, 1)}</td>
                  <td className="px-2 py-0.5">{row.blocks ? "yes" : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Caveat>{l.note}</Caveat>
      </div>
    );
  }

  function renderAoiDiff(a: AoiDiffResult) {
    return (
      <div className="mt-3 space-y-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatCell label="features before / after" value={`${a.totalBefore} / ${a.totalAfter}`} />
          <StatCell label="added" value={a.mode === "keyed" ? String(a.added.length) : `up to ${a.addedUpperBound ?? "n/a"}`} />
          <StatCell label="removed" value={a.mode === "keyed" ? String(a.removed.length) : `up to ${a.removedUpperBound ?? "n/a"}`} />
          <StatCell label="geometry changed" value={a.mode === "keyed" ? String(a.changed.length) : "not attributable"} />
        </div>
        {a.mode === "keyed" ? (
          <>
            <div className="text-xs text-zinc-400">
              key property: <span className="font-mono text-zinc-200">{a.keyProperty}</span>
              {a.added.length > 0 ? <span className="ml-3">added: <span className="font-mono text-emerald-300">{a.added.join(", ")}</span></span> : null}
              {a.removed.length > 0 ? <span className="ml-3">removed: <span className="font-mono text-red-300">{a.removed.join(", ")}</span></span> : null}
              {a.unchanged.length > 0 ? <span className="ml-3">unchanged: <span className="font-mono text-zinc-300">{a.unchanged.join(", ")}</span></span> : null}
            </div>
            {a.changed.length > 0 ? (
              <div className="overflow-x-auto rounded border border-zinc-800">
                <table className="w-full text-xs">
                  <thead className="bg-zinc-900 text-zinc-400">
                    <tr>
                      <th className="px-2 py-1 text-left">key</th>
                      <th className="px-2 py-1 text-right">centroid shift</th>
                      <th className="px-2 py-1 text-right">area before</th>
                      <th className="px-2 py-1 text-right">area after</th>
                      <th className="px-2 py-1 text-right">area delta</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono text-zinc-300">
                    {a.changed.map((row) => (
                      <tr key={row.key}>
                        <td className="px-2 py-0.5">{row.key}</td>
                        <td className="px-2 py-0.5 text-right">{row.centroidShiftM === null ? "n/a" : `${fmt(row.centroidShiftM, 1)} m`}</td>
                        <td className="px-2 py-0.5 text-right">{fmtM2(row.areaBeforeM2)}</td>
                        <td className="px-2 py-0.5 text-right">{fmtM2(row.areaAfterM2)}</td>
                        <td className="px-2 py-0.5 text-right">{row.areaDeltaPct === null ? "n/a" : `${fmt(row.areaDeltaPct, 2)} %`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </>
        ) : null}
        {a.notes.map((note, i) => (
          <Caveat key={i}>{note}</Caveat>
        ))}
      </div>
    );
  }

  function renderRResult() {
    if (rMethod === "moran" && rKind === "moran") return renderMoran((rData as OpResponse<MoranResult>).result as MoranResult);
    if (rMethod === "bootstrap" && rKind === "bootstrap") return renderBootstrap((rData as OpResponse<BootstrapResult>).result as BootstrapResult);
    if (rMethod === "welch" && rKind === "welch") return renderWelch((rData as OpResponse<WelchResult>).result as WelchResult);
    if (rMethod === "clark-evans" && rKind === "clark-evans") return renderClark((rData as OpResponse<ClarkEvansResult>).result as ClarkEvansResult);
    return null;
  }

  function renderWResult() {
    if (wKind === "los") return renderLos((wData as OpResponse<LosResult>).result as LosResult);
    if (wKind === "aoi-diff") return renderAoiDiff((wData as OpResponse<AoiDiffResult>).result as AoiDiffResult);
    return null;
  }

  const textareaCls = "h-28 font-mono text-xs";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
        <Badge variant="outline" className="border-zinc-700 text-zinc-300">dept R + W</Badge>
        <span>
          Deterministic research methods and geoint tools. All randomness is seeded (mulberry32) so results are reproducible; p-values are honest pseudo p-values; every upstream error is surfaced verbatim.
        </span>
      </div>

      {/* ------------------------------------------------ dept R section */}
      <Panel title="Research methods (dept R: Research and Scientific Analysis)">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["moran", "Moran's I"],
              ["bootstrap", "Bootstrap CI"],
              ["welch", "Welch t-test"],
              ["clark-evans", "Clark-Evans index"],
            ] as [RMethod, string][]
          ).map(([id, label]) => (
            <Button
              key={id}
              size="sm"
              variant={rMethod === id ? "default" : "outline"}
              onClick={() => setRMethod(id)}
              aria-pressed={rMethod === id}
            >
              {label}
            </Button>
          ))}
        </div>

        {rMethod === "moran" || rMethod === "clark-evans" ? (
          <div className="mt-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-zinc-300">Sample points</span>
              <span className="text-xs text-zinc-500">JSON array of {rMethod === "moran" ? "{lat, lon, value}" : "{lat, lon}"}</span>
              <Button size="sm" variant="secondary" onClick={() => loadPoints("gradient")}>Load synthetic gradient</Button>
              <Button size="sm" variant="secondary" onClick={() => loadPoints("random")}>Load synthetic random</Button>
              <Button size="sm" variant="secondary" onClick={() => loadPoints("clustered")}>Load synthetic clustered</Button>
              <Button size="sm" variant="secondary" onClick={() => loadPoints("grid")}>Load synthetic grid</Button>
              <Button size="sm" variant="secondary" onClick={() => loadPoints("dispersed")}>Load synthetic dispersed</Button>
            </div>
            <Textarea className={textareaCls} value={pointsText} onChange={(e) => setPointsText(e.target.value)} placeholder='[{"lat": 24.86, "lon": 67.0, "value": 12.5}, ...]' aria-label="sample points JSON" />
            {rMethod === "moran" ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                <label className="text-xs text-zinc-400">
                  weights
                  <Select value={weights} onValueChange={(v) => setWeights(v === "band" ? "band" : "knn")}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="knn">k nearest (symmetrized)</SelectItem>
                      <SelectItem value="band">distance band</SelectItem>
                    </SelectContent>
                  </Select>
                </label>
                {weights === "knn" ? (
                  <label className="text-xs text-zinc-400">k neighbors
                    <Input className="mt-1" value={k} onChange={(e) => setK(e.target.value)} inputMode="numeric" aria-label="k neighbors" />
                  </label>
                ) : (
                  <label className="text-xs text-zinc-400">band width (m)
                    <Input className="mt-1" value={bandM} onChange={(e) => setBandM(e.target.value)} inputMode="decimal" aria-label="band width meters" />
                  </label>
                )}
                <label className="text-xs text-zinc-400">permutations
                  <Input className="mt-1" value={permutations} onChange={(e) => setPermutations(e.target.value)} inputMode="numeric" aria-label="permutations" />
                </label>
                <label className="text-xs text-zinc-400">seed
                  <Input className="mt-1" value={seed} onChange={(e) => setSeed(e.target.value)} inputMode="numeric" aria-label="seed" />
                </label>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                <label className="text-xs text-zinc-400">
                  study area
                  <Select value={studyArea} onValueChange={(v) => setStudyArea(v === "hull" ? "hull" : "bbox")}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="bbox">bounding box</SelectItem>
                      <SelectItem value="hull">convex hull</SelectItem>
                    </SelectContent>
                  </Select>
                </label>
                <label className="text-xs text-zinc-400">CSR simulations
                  <Input className="mt-1" value={simulations} onChange={(e) => setSimulations(e.target.value)} inputMode="numeric" aria-label="CSR simulations" />
                </label>
                <label className="text-xs text-zinc-400">seed
                  <Input className="mt-1" value={seed} onChange={(e) => setSeed(e.target.value)} inputMode="numeric" aria-label="seed" />
                </label>
              </div>
            )}
            <div className="flex items-center gap-3">
              <Button size="sm" onClick={runR} disabled={rBusy}>{rBusy ? "Running..." : "Run method"}</Button>
              <span className="text-xs text-zinc-500">{rMethod === "moran" ? "global Moran's I, row-standardized weights, seeded permutation pseudo p-value" : "nearest neighbor index with Monte Carlo CSR null in the same study area"}</span>
            </div>
            {rError ? <ErrorBox message={rError} /> : null}
            {renderRResult()}
          </div>
        ) : null}

        {rMethod === "bootstrap" ? (
          <div className="mt-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-zinc-300">Values</span>
              <span className="text-xs text-zinc-500">JSON array of numbers (0/1 for proportion)</span>
              <Button size="sm" variant="secondary" onClick={() => loadValues("mean")}>Load synthetic values</Button>
              <Button size="sm" variant="secondary" onClick={() => loadValues("proportion")}>Load synthetic 0/1</Button>
            </div>
            <Textarea className={textareaCls} value={valuesText} onChange={(e) => setValuesText(e.target.value)} placeholder="[48.2, 51.7, ...]" aria-label="values JSON" />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="text-xs text-zinc-400">
                statistic
                <Select value={statistic} onValueChange={(v) => setStatistic(v === "proportion" ? "proportion" : "mean")}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="mean">mean</SelectItem>
                    <SelectItem value="proportion">proportion (0/1)</SelectItem>
                  </SelectContent>
                </Select>
              </label>
              <label className="text-xs text-zinc-400">confidence level
                <Input className="mt-1" value={level} onChange={(e) => setLevel(e.target.value)} inputMode="decimal" aria-label="confidence level" />
              </label>
              <label className="text-xs text-zinc-400">iterations
                <Input className="mt-1" value={iterations} onChange={(e) => setIterations(e.target.value)} inputMode="numeric" aria-label="bootstrap iterations" />
              </label>
              <label className="text-xs text-zinc-400">seed
                <Input className="mt-1" value={seed} onChange={(e) => setSeed(e.target.value)} inputMode="numeric" aria-label="seed" />
              </label>
            </div>
            <div className="flex items-center gap-3">
              <Button size="sm" onClick={runR} disabled={rBusy}>{rBusy ? "Running..." : "Run method"}</Button>
              <span className="text-xs text-zinc-500">iid percentile and basic intervals; assumes independent sampling</span>
            </div>
            {rError ? <ErrorBox message={rError} /> : null}
            {renderRResult()}
          </div>
        ) : null}

        {rMethod === "welch" ? (
          <div className="mt-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-zinc-300">Two groups</span>
              <Button size="sm" variant="secondary" onClick={loadWelch}>Load synthetic groups</Button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Textarea className={textareaCls} value={groupAText} onChange={(e) => setGroupAText(e.target.value)} placeholder="group A values" aria-label="group A JSON" />
              <Textarea className={textareaCls} value={groupBText} onChange={(e) => setGroupBText(e.target.value)} placeholder="group B values" aria-label="group B JSON" />
            </div>
            <div className="flex items-center gap-3">
              <Button size="sm" onClick={runR} disabled={rBusy}>{rBusy ? "Running..." : "Run method"}</Button>
              <span className="text-xs text-zinc-500">Welch-Satterthwaite df, exact two-sided p via incomplete beta, Cohen&apos;s d and Hedges&apos; g</span>
            </div>
            {rError ? <ErrorBox message={rError} /> : null}
            {renderRResult()}
          </div>
        ) : null}
      </Panel>

      {/* ------------------------------------------------ dept W section */}
      <Panel title="Geoint tools (dept W: Geospatial Intelligence and Public Safety)">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["los", "Terrain line of sight"],
              ["aoi-diff", "AOI change summary"],
            ] as [WMethod, string][]
          ).map(([id, label]) => (
            <Button
              key={id}
              size="sm"
              variant={wMethod === id ? "default" : "outline"}
              onClick={() => setWMethod(id)}
              aria-pressed={wMethod === id}
            >
              {label}
            </Button>
          ))}
        </div>

        {wMethod === "los" ? (
          <div className="mt-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-zinc-300">Profile endpoints</span>
              <Button size="sm" variant="secondary" onClick={loadLosFixture}>Reset to Karachi north profile</Button>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
              <label className="text-xs text-zinc-400">observer lat
                <Input className="mt-1" value={obsLat} onChange={(e) => setObsLat(e.target.value)} inputMode="decimal" aria-label="observer latitude" />
              </label>
              <label className="text-xs text-zinc-400">observer lon
                <Input className="mt-1" value={obsLon} onChange={(e) => setObsLon(e.target.value)} inputMode="decimal" aria-label="observer longitude" />
              </label>
              <label className="text-xs text-zinc-400">target lat
                <Input className="mt-1" value={tgtLat} onChange={(e) => setTgtLat(e.target.value)} inputMode="decimal" aria-label="target latitude" />
              </label>
              <label className="text-xs text-zinc-400">target lon
                <Input className="mt-1" value={tgtLon} onChange={(e) => setTgtLon(e.target.value)} inputMode="decimal" aria-label="target longitude" />
              </label>
              <label className="text-xs text-zinc-400">samples (2..100)
                <Input className="mt-1" value={losSamples} onChange={(e) => setLosSamples(e.target.value)} inputMode="numeric" aria-label="profile samples" />
              </label>
              <label className="text-xs text-zinc-400">observer height (m)
                <Input className="mt-1" value={obsHeight} onChange={(e) => setObsHeight(e.target.value)} inputMode="decimal" aria-label="observer height meters" />
              </label>
              <label className="text-xs text-zinc-400">target height (m)
                <Input className="mt-1" value={tgtHeight} onChange={(e) => setTgtHeight(e.target.value)} inputMode="decimal" aria-label="target height meters" />
              </label>
              <label className="text-xs text-zinc-400">refraction k
                <Input className="mt-1" value={refractionK} onChange={(e) => setRefractionK(e.target.value)} inputMode="decimal" aria-label="refraction factor" />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={runW} disabled={wBusy}>{wBusy ? "Running..." : "Fetch DEM and run"}</Button>
              <span className="text-xs text-zinc-500">
                pasted samples below take precedence; otherwise real DEM elevations are fetched server side (Open-Meteo Copernicus GLO-90, fallback USGS/NASA SRTM 90 m via Open-Topo-Data)
              </span>
            </div>
            <Textarea
              className={textareaCls}
              value={losSamplesText}
              onChange={(e) => setLosSamplesText(e.target.value)}
              placeholder='optional: paste elevation samples [{"lat": .., "lon": .., "elevationM": ..}, ...] to run without any upstream call'
              aria-label="elevation samples JSON"
            />
            {wError ? <ErrorBox message={wError} /> : null}
            {wMeta?.profileSource ? (
              <div className="text-xs text-zinc-400">
                DEM source: <span className="font-mono text-zinc-200">{wMeta.profileSource}</span>
                {wMeta.upstreamAttempts && wMeta.upstreamAttempts.length > 0 ? (
                  <span className="ml-2 text-amber-300/90">fallback used; earlier upstream errors: {wMeta.upstreamAttempts.map((a) => `${a.source}: ${a.error}`).join(" | ")}</span>
                ) : null}
              </div>
            ) : null}
            {renderWResult()}
          </div>
        ) : null}

        {wMethod === "aoi-diff" ? (
          <div className="mt-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-zinc-300">Two AOI layers (GeoJSON FeatureCollections)</span>
              <Button size="sm" variant="secondary" onClick={loadAoiSample}>Load sample AOI pair</Button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Textarea className={textareaCls} value={beforeText} onChange={(e) => setBeforeText(e.target.value)} placeholder="before layer GeoJSON" aria-label="before layer GeoJSON" />
              <Textarea className={textareaCls} value={afterText} onChange={(e) => setAfterText(e.target.value)} placeholder="after layer GeoJSON" aria-label="after layer GeoJSON" />
            </div>
            <label className="text-xs text-zinc-400">key property (blank = auto id, else exact-geometry fallback)
              <Input className="mt-1 max-w-xs" value={keyProperty} onChange={(e) => setKeyProperty(e.target.value)} aria-label="key property" />
            </label>
            <div className="flex items-center gap-3">
              <Button size="sm" onClick={runW} disabled={wBusy}>{wBusy ? "Running..." : "Diff layers"}</Button>
              <span className="text-xs text-zinc-500">added, removed, geometry-changed and unchanged counts; centroid shifts and area deltas in keyed mode</span>
            </div>
            {wError ? <ErrorBox message={wError} /> : null}
            {renderWResult()}
          </div>
        ) : null}
      </Panel>
    </div>
  );
}
