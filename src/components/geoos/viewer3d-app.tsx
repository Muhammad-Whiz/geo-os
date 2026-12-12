"use client";

// GEO OS 3D terrain viewer: pick a GeoTIFF DEM, choose a vertical exaggeration,
// POST it to /api/geoos/terrain3d and render the returned mesh with
// react-three-fiber (vertex hypsometric colors, orbit controls, ground grid,
// screenshot download with the exaggeration stamped into the caption).
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Camera, Mountain, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { HYPSOMETRIC_STOPS, NODATA_COLOR, DEFAULT_GRID_CAP } from "@/lib/geoos/terrain3d";

interface TerrainSummaryDto {
  minElev: number;
  maxElev: number;
  exaggeration: number;
  metersPerLon: number;
  metersPerLat: number;
  cols: number;
  rows: number;
  bbox: [number, number, number, number];
  unitsNote: string;
}

interface TerrainResponse {
  ok: boolean;
  summary: TerrainSummaryDto;
  cols: number;
  rows: number;
  positions: number[];
  elevations: number[];
  colors: number[];
  indices: number[];
  nodataCount: number;
  grid: {
    cols: number;
    rows: number;
    values: number[];
    nodata: number | null;
    bbox: [number, number, number, number];
    unitsNote: string;
    sourceWidth: number;
    sourceHeight: number;
    bandCount: number;
    decimated: boolean;
  };
  warnings: string[];
}

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

function fmt(n: number, digits = 2): string {
  return n.toLocaleString("en-US", { maximumFractionDigits: digits });
}

function TerrainMesh({ positions, indices, colors }: { positions: Float32Array; indices: Uint32Array; colors: Uint8Array }) {
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3, true));
    g.setIndex(new THREE.BufferAttribute(indices, 1));
    g.computeVertexNormals();
    return g;
  }, [positions, indices, colors]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial vertexColors side={THREE.DoubleSide} roughness={0.85} metalness={0.05} />
    </mesh>
  );
}

function CameraRig({ spanX, spanZ, yMax }: { spanX: number; spanZ: number; yMax: number }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null;
  useEffect(() => {
    const dist = Math.max(spanX, spanZ, 1);
    camera.position.set(dist * 0.55, Math.max(yMax + dist * 0.6, dist * 0.7), dist * 0.8);
    // three.js camera objects are mutable by design; the react-hooks/immutability
    // rule targets component state, not external scene graph instances.
    /* eslint-disable-next-line react-hooks/immutability */
    camera.near = Math.max(0.1, dist / 2000);
    /* eslint-disable-next-line react-hooks/immutability */
    camera.far = dist * 40;
    camera.updateProjectionMatrix();
    if (controls) {
      controls.target.set(0, yMax * 0.3, 0);
      controls.update();
    }
  }, [spanX, spanZ, yMax, camera, controls]);
  return null;
}

export function Viewer3dApp() {
  const [file, setFile] = useState<File | null>(null);
  const [exaggeration, setExaggeration] = useState(5);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<TerrainResponse | null>(null);
  const glRef = useRef<THREE.WebGLRenderer | null>(null);

  const span = useMemo(() => {
    if (!data) return { spanX: 100, spanZ: 100, yMax: 1 };
    const s = data.summary;
    const spanX = Math.abs(s.bbox[2] - s.bbox[0]) * s.metersPerLon;
    const spanZ = Math.abs(s.bbox[3] - s.bbox[1]) * s.metersPerLat;
    return { spanX, spanZ, yMax: Math.max(0.001, s.exaggeration) };
  }, [data]);

  const meshBuffers = useMemo(() => {
    if (!data) return null;
    return {
      positions: new Float32Array(data.positions),
      indices: new Uint32Array(data.indices),
      colors: new Uint8Array(data.colors),
    };
  }, [data]);

  const gridSize = useMemo(() => {
    const d = Math.max(span.spanX, span.spanZ, 10) * 1.25;
    return Math.ceil(d / 100) * 100;
  }, [span]);

  async function run() {
    if (!file) return;
    setError(null);
    if (file.size > MAX_UPLOAD_BYTES) {
      setError(`file is ${(file.size / 1048576).toFixed(2)} MB; the limit is 8.00 MB`);
      return;
    }
    setLoading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("exaggeration", String(exaggeration));
      const res = await fetch("/api/geoos/terrain3d", { method: "POST", body: form });
      const text = await res.text();
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
      const obj = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
      if (!res.ok || !obj || typeof obj.error === "string") {
        setError(obj && typeof obj.error === "string" ? obj.error : `HTTP ${res.status}: ${text.slice(0, 300)}`);
        return;
      }
      setData(obj as unknown as TerrainResponse);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  function screenshot() {
    const gl = glRef.current;
    if (!gl || !data) return;
    try {
      const src = gl.domElement;
      const barH = 34;
      const out = document.createElement("canvas");
      out.width = src.width;
      out.height = src.height + barH;
      const ctx = out.getContext("2d");
      if (!ctx) {
        setError("screenshot failed: could not get a 2D canvas context for the caption bar");
        return;
      }
      ctx.fillStyle = "#09090b";
      ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(src, 0, 0);
      ctx.fillStyle = "#a1a1aa";
      ctx.font = "12px ui-monospace, SFMono-Regular, Menlo, monospace";
      const base = (file?.name ?? "dem.tif").replace(/\.[^.]+$/, "").replace(/[^a-z0-9_-]+/gi, "-");
      ctx.fillText(`GEO OS terrain3d | vertical exaggeration ${data.summary.exaggeration}x | ${file?.name ?? "dem"}`, 10, out.height - 12);
      const url = out.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = url;
      a.download = `terrain3d-${base}-${data.summary.exaggeration}x.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (e) {
      setError(`screenshot failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const s = data?.summary ?? null;

  return (
    <section aria-label="3D terrain viewer" className="flex flex-col gap-3">
      <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Mountain className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-zinc-100">3D terrain viewer</h2>
          <span className="text-xs text-zinc-500">GeoTIFF DEM to meshed terrain with hypsometric colors</span>
        </div>

        <div className="flex flex-col gap-3">
          <input
            type="file"
            accept=".tif,.tiff,image/tiff"
            aria-label="GeoTIFF DEM file"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setError(null);
            }}
            className="w-full min-w-0 cursor-pointer rounded-md border border-zinc-800 bg-zinc-950 text-sm text-zinc-300 file:mr-3 file:cursor-pointer file:rounded-l-md file:border-0 file:bg-zinc-900 file:px-3 file:py-2 file:text-sm file:text-zinc-200"
          />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <div className="flex min-w-0 flex-1 basis-52 items-center gap-3">
              <span id="viewer3d-ex-label" className="shrink-0 text-xs text-zinc-400">
                vertical exaggeration
              </span>
              <Slider
                min={1}
                max={10}
                step={1}
                value={[exaggeration]}
                onValueChange={(v) => setExaggeration(Array.isArray(v) && typeof v[0] === "number" ? v[0] : exaggeration)}
                aria-labelledby="viewer3d-ex-label"
                className="min-w-0 flex-1"
              />
              <span className="w-8 shrink-0 rounded border border-zinc-800 bg-zinc-950 px-1 py-0.5 text-center text-xs tabular-nums text-emerald-300">
                x{exaggeration}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" onClick={run} disabled={!file || loading} aria-label="build 3D terrain mesh">
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                {loading ? "Meshing..." : "Run"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={screenshot}
                disabled={!data}
                aria-label="download viewport screenshot"
              >
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                Screenshot
              </Button>
            </div>
          </div>
          {error ? (
            <p role="alert" aria-live="polite" className="rounded-md border border-red-900 bg-red-950/50 p-2 text-xs text-red-300 break-words">
              {error}
            </p>
          ) : null}
        </div>
      </div>

      <div className="relative h-[420px] w-full overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950">
        {data && meshBuffers ? (
          <Canvas
            aria-label="3D terrain viewport"
            camera={{ fov: 50, near: 1, far: 100000, position: [1000, 1500, 1500] }}
            gl={{ preserveDrawingBuffer: true, antialias: true }}
            onCreated={({ gl }) => {
              glRef.current = gl;
            }}
          >
            <ambientLight intensity={0.7} />
            <directionalLight position={[span.spanX * 0.5, Math.max(span.spanX, span.spanZ) * 1.1, span.spanZ * 0.35]} intensity={1.4} />
            <TerrainMesh positions={meshBuffers.positions} indices={meshBuffers.indices} colors={meshBuffers.colors} />
            <gridHelper args={[gridSize, 20, "#064e3b", "#27272a"]} position={[0, -0.5, 0]} />
            <OrbitControls makeDefault enableDamping />
            <CameraRig spanX={span.spanX} spanZ={span.spanZ} yMax={span.yMax} />
          </Canvas>
        ) : (
          <div className="flex h-full w-full items-center justify-center p-6 text-center" role="status" aria-label="no terrain loaded">
            {loading ? (
              <p className="text-sm text-zinc-400">Reading terrain from the GeoTIFF and meshing it server-side...</p>
            ) : (
              <p className="max-w-md text-sm text-zinc-500">
                No terrain loaded yet. Pick a GeoTIFF elevation raster above; band 1 becomes the height field, the grid is decimated to
                {" "}
                {DEFAULT_GRID_CAP} cells on the long edge, and Run meshes it here with orbit controls. Nothing is displayed until a real
                file has been processed.
              </p>
            )}
          </div>
        )}

        {data && s ? (
          <div className="pointer-events-none absolute left-2 top-2 max-w-[calc(100%-1rem)] rounded-md border border-zinc-800 bg-zinc-950/85 p-2 text-[10px] leading-relaxed text-zinc-300">
            <p className="truncate text-[11px] font-semibold text-emerald-300">{file?.name ?? "dem.tif"}</p>
            <p className="tabular-nums">
              {s.cols}x{s.rows} grid | elev {fmt(s.minElev)} to {fmt(s.maxElev)} m | exaggeration x{s.exaggeration}
            </p>
            <p className="tabular-nums">
              {fmt(s.metersPerLon, 3)} m/deg lon | {fmt(s.metersPerLat, 3)} m/deg lat | bbox {s.bbox.map((v) => fmt(v, 4)).join(", ")}
            </p>
          </div>
        ) : null}

        {data ? (
          <div className="pointer-events-none absolute bottom-2 left-2 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-zinc-800 bg-zinc-950/85 px-2 py-1 text-[10px] text-zinc-400">
            <span>low</span>
            {HYPSOMETRIC_STOPS.map((stop) => (
              <span
                key={stop.t}
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-sm border border-zinc-700"
                style={{ backgroundColor: `rgb(${stop.rgb[0]}, ${stop.rgb[1]}, ${stop.rgb[2]})` }}
              />
            ))}
            <span>high</span>
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 rounded-sm border border-zinc-700"
              style={{ backgroundColor: `rgb(${NODATA_COLOR[0]}, ${NODATA_COLOR[1]}, ${NODATA_COLOR[2]})` }}
            />
            <span>nodata</span>
          </div>
        ) : null}
      </div>

      {data && s ? (
        <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-4 text-xs text-zinc-400">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 tabular-nums sm:grid-cols-3">
            <div className="flex justify-between gap-2">
              <dt>min elevation</dt>
              <dd className="text-zinc-200">{fmt(s.minElev, 4)} m</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt>max elevation</dt>
              <dd className="text-zinc-200">{fmt(s.maxElev, 4)} m</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt>exaggeration</dt>
              <dd className="text-zinc-200">x{s.exaggeration}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt>meters per deg lon</dt>
              <dd className="text-zinc-200">{fmt(s.metersPerLon, 4)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt>meters per deg lat</dt>
              <dd className="text-zinc-200">{fmt(s.metersPerLat, 4)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt>mesh vertices</dt>
              <dd className="text-zinc-200">{(s.cols * s.rows).toLocaleString("en-US")}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt>bbox W/S/E/N</dt>
              <dd className="text-zinc-200">{s.bbox.map((v) => fmt(v, 4)).join(", ")}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt>nodata cells</dt>
              <dd className="text-zinc-200">{data.nodataCount.toLocaleString("en-US")}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt>source raster</dt>
              <dd className="text-zinc-200">
                {data.grid.sourceWidth}x{data.grid.sourceHeight} ({data.grid.bandCount} band{data.grid.bandCount === 1 ? "" : "s"})
              </dd>
            </div>
          </dl>
          <p className="mt-2 break-words text-[11px] text-zinc-500">{s.unitsNote}</p>
          {data.warnings.length ? (
            <ul className="mt-2 flex flex-col gap-1">
              {data.warnings.map((w) => (
                <li key={w} className="rounded border border-amber-900 bg-amber-950/40 px-2 py-1 text-[11px] text-amber-300 break-words">
                  {w}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
