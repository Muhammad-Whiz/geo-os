"use client";

// GEO OS Projects app: persistent project containers (A-001 partial): layers,
// saved views, notes persistence, dataset layer references. SQLite sandbox,
// Postgres in production through the runtime DDL guard.
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useGeoOs, layerKey } from "./store";
import { Panel } from "./shared-ui";
import type { Fc } from "./types";

type ProjectRow = {
  id: string;
  name: string;
  description: string | null;
  centerLat: number;
  centerLon: number;
  zoom: number;
  basemap: string;
  createdAt: string;
  updatedAt: string;
  layerCount: number;
};

type LayerRow = {
  id: string;
  name: string;
  kind: string;
  styleColor: string;
  visible: boolean;
  datasetId: string | null;
  sketchJson: string | null;
  dataset?: { id: string; name: string; featureCount: number; format: string } | null;
};

export function ProjectsApp() {
  const { toast } = useToast();
  const [projects, setProjects] = useState<ProjectRow[] | null>(null);
  const [listErr, setListErr] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [openLayers, setOpenLayers] = useState<LayerRow[] | null>(null);
  const [datasets, setDatasets] = useState<{ id: string; name: string; featureCount: number }[]>([]);
  const [dsPick, setDsPick] = useState("");
  const project = useGeoOs((s) => s.project);
  const dbOk = useGeoOs((s) => s.dbOk);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/geoos/projects");
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setProjects(body.projects);
      setListErr(null);
    } catch (e) {
      setListErr(e instanceof Error ? e.message : String(e));
      setProjects([]);
    }
  }, []);

  const refreshDatasets = useCallback(async () => {
    try {
      const res = await fetch("/api/geoos/datasets");
      const body = await res.json();
      if (res.ok) setDatasets(body.datasets);
    } catch {
      // dataset list is optional here
    }
  }, []);

  useEffect(() => {
    refresh();
    refreshDatasets();
  }, [refresh, refreshDatasets]);

  async function createProject() {
    const view = useGeoOs.getState().mapView;
    try {
      const res = await fetch("/api/geoos/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description: desc, centerLat: view?.lat, centerLon: view?.lon, zoom: view?.zoom, basemap: useGeoOs.getState().basemap }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      toast({ title: "Project created", description: body.project.name });
      setName("");
      setDesc("");
      refresh();
    } catch (e) {
      toast({ title: "Create failed", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  }

  async function openProject(p: ProjectRow) {
    try {
      const res = await fetch(`/api/geoos/projects/${p.id}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      const proj = body.project as { layers: LayerRow[] };
      useGeoOs.getState().setProject({ id: p.id, name: p.name });
      useGeoOs.getState().setBasemap((proj.layers.length ? p.basemap : p.basemap) as "osm" | "satellite" | "topo");
      useGeoOs.getState().requestJump(p.centerLat, p.centerLon, p.zoom);
      setOpenLayers(proj.layers);
      const layers = useGeoOs.getState().layers.filter((l) => l.kind === "result" || l.kind === "route");
      for (const lr of proj.layers) {
        if (lr.datasetId) {
          const dr = await fetch(`/api/geoos/datasets/${lr.datasetId}`);
          const db = await dr.json();
          if (dr.ok) {
            layers.push({ key: layerKey(), name: lr.name, kind: "dataset", color: lr.styleColor, visible: lr.visible, datasetId: lr.datasetId, fc: db.dataset.geojson as Fc });
          } else {
            toast({ title: `Layer ${lr.name} could not load its dataset`, description: db.error ?? `HTTP ${dr.status}`, variant: "destructive" });
          }
        } else if (lr.sketchJson) {
          try {
            layers.push({ key: layerKey(), name: lr.name, kind: "sketch", color: lr.styleColor, visible: lr.visible, fc: JSON.parse(lr.sketchJson) as Fc });
          } catch {
            toast({ title: `Layer ${lr.name} has corrupt sketch JSON`, variant: "destructive" });
          }
        }
      }
      useGeoOs.setState({ layers });
      toast({ title: `Project opened: ${p.name}`, description: `${proj.layers.length} layers, view restored` });
    } catch (e) {
      toast({ title: "Open failed", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  }

  async function saveView() {
    if (!project) return toast({ title: "No project is open", variant: "destructive" });
    const view = useGeoOs.getState().mapView;
    if (!view) return toast({ title: "Move the map first so there is a view to save", variant: "destructive" });
    try {
      const res = await fetch(`/api/geoos/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ centerLat: view.lat, centerLon: view.lon, zoom: view.zoom, basemap: useGeoOs.getState().useCustomTiles ? undefined : useGeoOs.getState().basemap }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      toast({ title: "Saved view", description: `center ${view.lat.toFixed(4)}, ${view.lon.toFixed(4)} at z${view.zoom.toFixed(0)}` });
      refresh();
    } catch (e) {
      toast({ title: "Save view failed", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  }

  async function saveSessionAsSketchLayer() {
    if (!project) return toast({ title: "No project is open", variant: "destructive" });
    const st = useGeoOs.getState();
    if (!st.sketch.features.length && !st.notes.length) return toast({ title: "Nothing to save: draw features or pin notes first", variant: "destructive" });
    const fc: Fc = { type: "FeatureCollection", features: [...st.sketch.features] };
    for (const n of st.notes) {
      fc.features.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [n.lon, n.lat] },
        properties: { note: n.comment, status: n.status, createdAt: n.createdAt },
      });
    }
    try {
      const res = await fetch("/api/geoos/layers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: project.id, kind: "sketch", name: `Session ${new Date().toLocaleString()}`, sketchJson: fc, styleColor: "#34d399" }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      toast({ title: "Session saved to project", description: `${fc.features.length} features and notes persisted` });
      openProject({ ...(projects?.find((p) => p.id === project.id) as ProjectRow) ?? { id: project.id, name: project.name, description: null, centerLat: 0, centerLon: 0, zoom: 6, basemap: "osm", createdAt: "", updatedAt: "", layerCount: 0 } });
    } catch (e) {
      toast({ title: "Save failed", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  }

  async function addDatasetLayer() {
    if (!project) return toast({ title: "No project is open", variant: "destructive" });
    if (!dsPick) return toast({ title: "Pick a dataset", variant: "destructive" });
    const ds = datasets.find((d) => d.id === dsPick);
    try {
      const res = await fetch("/api/geoos/layers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: project.id, datasetId: dsPick, name: ds?.name ?? "dataset layer", kind: "dataset" }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      toast({ title: "Dataset layer added", description: ds?.name });
      const p = projects?.find((x) => x.id === project.id);
      if (p) openProject(p);
    } catch (e) {
      toast({ title: "Add layer failed", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  }

  async function deleteLayer(layer: LayerRow) {
    try {
      const res = await fetch(`/api/geoos/layers/${layer.id}`, { method: "DELETE" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      toast({ title: "Layer removed", description: layer.name });
      const p = projects?.find((x) => x.id === project?.id);
      if (p) openProject(p);
    } catch (e) {
      toast({ title: "Delete failed", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  }

  async function deleteProject(p: ProjectRow) {
    try {
      const res = await fetch(`/api/geoos/projects/${p.id}`, { method: "DELETE" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      if (project?.id === p.id) {
        useGeoOs.getState().setProject(null);
        setOpenLayers(null);
      }
      toast({ title: "Project deleted", description: p.name });
      refresh();
    } catch (e) {
      toast({ title: "Delete failed", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  }

  return (
    <div className="grid gap-4">
      <Panel
        title={project ? `Open project: ${project.name}` : "Projects (no project open)"}
        actions={
          project ? (
            <>
              <Button size="sm" variant="outline" onClick={saveView}>Save current view</Button>
              <Button size="sm" variant="outline" onClick={saveSessionAsSketchLayer}>Save session sketch + notes</Button>
              <Button size="sm" variant="ghost" onClick={() => { useGeoOs.getState().setProject(null); setOpenLayers(null); toast({ title: "Project closed (layers stay on the map)" }); }}>Close</Button>
            </>
          ) : null
        }
      >
        {dbOk === false ? (
          <p className="mb-3 text-xs text-amber-400" role="alert">Server database is not configured: projects cannot persist until DATABASE_URL is set. The error will surface verbatim on attempts.</p>
        ) : null}
        <div className="grid gap-2 md:grid-cols-[1fr_1fr_auto]">
          <Input className="h-9" placeholder="project name" value={name} onChange={(e) => setName(e.target.value)} aria-label="project name" />
          <Input className="h-9" placeholder="description (optional)" value={desc} onChange={(e) => setDesc(e.target.value)} aria-label="project description" />
          <Button onClick={createProject} disabled={!name.trim()}>Create project at current view</Button>
        </div>
        {project ? (
          <div className="mt-3 grid gap-2 md:grid-cols-[1fr_auto]">
            <Select value={dsPick} onValueChange={setDsPick}>
              <SelectTrigger className="h-9" aria-label="dataset to add as layer"><SelectValue placeholder="add a dataset layer to the open project" /></SelectTrigger>
              <SelectContent>
                {datasets.map((d) => <SelectItem key={d.id} value={d.id}>{d.name} ({d.featureCount})</SelectItem>)}
              </SelectContent>
            </Select>
            <Button variant="outline" onClick={addDatasetLayer}>Add dataset layer</Button>
          </div>
        ) : null}
      </Panel>

      {listErr ? <p className="text-sm text-rose-300" role="alert">Project list error: {listErr}</p> : null}

      <Panel title="All projects">
        {projects === null ? <p className="animate-pulse text-sm text-zinc-500">Loading projects...</p> : null}
        {projects?.length === 0 ? <p className="text-sm text-zinc-500">No projects yet.</p> : null}
        <ul className="grid max-h-72 gap-2 overflow-y-auto pr-1 scrollbar-thin">
          {projects?.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm">
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => openProject(p)}>
                <span className="font-medium text-zinc-200">{p.name}</span>
                <span className="block text-xs text-zinc-500">
                  {p.layerCount} layers | center {p.centerLat.toFixed(3)}, {p.centerLon.toFixed(3)} at z{p.zoom.toFixed(0)} | {p.basemap} | updated {new Date(p.updatedAt).toLocaleString()}
                </span>
                {p.description ? <span className="block text-xs text-zinc-500">{p.description}</span> : null}
              </button>
              <Button size="sm" variant="outline" onClick={() => openProject(p)}>Open</Button>
              <Button size="sm" variant="ghost" className="text-rose-400" onClick={() => deleteProject(p)}>Delete</Button>
            </li>
          ))}
        </ul>
      </Panel>

      {openLayers && project ? (
        <Panel title={`Layers in ${project.name}`}>
          {openLayers.length === 0 ? <p className="text-sm text-zinc-500">This project has no layers yet.</p> : null}
          <ul className="grid gap-2">
            {openLayers.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-2 rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm">
                <span className="font-medium text-zinc-200">{l.name}</span>
                <span className="rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] uppercase text-zinc-400">{l.kind}</span>
                <span className="text-xs text-zinc-500">{l.dataset ? `${l.dataset.name} (${l.dataset.featureCount} features)` : l.sketchJson ? `${countSketch(l.sketchJson)} features/notes` : ""}</span>
                <span className="text-xs text-zinc-600">saved {""}</span>
                <Button size="sm" variant="ghost" className="ml-auto text-rose-400" onClick={() => deleteLayer(l)}>Remove</Button>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </div>
  );
}

function countSketch(json: string): number {
  try {
    const fc = JSON.parse(json) as { features?: unknown[] };
    return fc.features?.length ?? 0;
  } catch {
    return 0;
  }
}
