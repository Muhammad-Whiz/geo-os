"use client";

// GEO OS desktop shell: top bar, app dock, active app surface, sticky status
// bar with the Built by MuhammadWhiz attribution. Single page operating shell.
import { useEffect, useState, useSyncExternalStore } from "react";
import { Activity, BookOpen, Compass, Database, FolderOpen, Grid2X2, Map as MapIcon, MapPinned, Calculator, Layers, FileOutput, Box, Workflow, FileText, Search, Table2, TerminalSquare, CircleHelp, LayoutTemplate, Waves, Ship, Route, LandPlot, Sigma, Plug, Sprout, Anchor, Zap, FlaskConical, Mountain, Building2, Plane, Leaf, MapPinned as UrbanIcon, Siren, Radar, BrainCircuit, Waves as SurveyIcon, ScrollText, ShieldCheck, Fuel, Ruler, ClipboardList, Mountain as TopoIcon, Satellite } from "lucide-react";
import { useGeoOs } from "./store";
import type { AppId } from "./store";
import { LIVE_MAP } from "@/lib/geoos/live-map-data";
import { MapApp } from "./map-app";
import { CatalogueApp } from "./catalogue-app";
import { DataApp } from "./data-app";
import { AnalysisApp } from "./analysis-app";
import { ConverterApp } from "./converter-app";
import { PlaceApp } from "./place-app";
import { ProjectsApp } from "./projects-app";
import { DepartmentsApp } from "./departments-app";
import { StatusApp } from "./status-app";
import { RasterLabApp } from "./raster-lab-app";
import { ExportApp } from "./export-app";
import { Viewer3dApp } from "./viewer3d-app";
import { WorkflowsApp } from "./workflows-app";
import { ReportsApp } from "./reports-app";
import { SearchApp } from "./search-app";
import { TableApp } from "./table-app";
import { ConsoleApp } from "./console-app";
import { HelpApp } from "./help-app";
import { LayoutApp } from "./layout-app";
import { HydroApp } from "./hydro-app";
import { MarineApp } from "./marine-app";
import { NetworkApp } from "./network-app";
import { CadastreApp } from "./cadastre-app";
import { StatsApp } from "./stats-app";
import { AgApp } from "./ag-app";
import { CoastalApp } from "./coastal-app";
import { EnergyApp } from "./energy-app";
import { ResearchApp } from "./research-app";
import { GeohazApp } from "./geohaz-app";
import { BuiltApp } from "./built-app";
import { DroneApp } from "./drone-app";
import { EnvApp } from "./env-app";
import { UrbanApp } from "./urban-app";
import { DisasterApp } from "./disaster-app";
import { IntelApp } from "./intel-app";
import { GeoaiApp } from "./geoai-app";
import { SurveyApp } from "./survey-app";
import { GovernanceApp } from "./governance-app";
import { AdminApp } from "./enterprise-app";
import { UtilitiesApp } from "./utilities-app";
import { SurveyingApp } from "./surveying-app";
import { FieldApp } from "./field-app";
import { TopoApp } from "./topo-app";
import { RsApp } from "./rs-app";
import { PlaygroundApp } from "./playground-app";

const APPS: { id: AppId; label: string; icon: React.ReactNode }[] = [
  { id: "map", label: "Map", icon: <MapIcon className="h-4 w-4" /> },
  { id: "catalogue", label: "Catalogue", icon: <BookOpen className="h-4 w-4" /> },
  { id: "data", label: "Data", icon: <Database className="h-4 w-4" /> },
  { id: "analysis", label: "Analysis", icon: <Calculator className="h-4 w-4" /> },
  { id: "converter", label: "Converter", icon: <Compass className="h-4 w-4" /> },
  { id: "place", label: "Place", icon: <MapPinned className="h-4 w-4" /> },
  { id: "projects", label: "Projects", icon: <FolderOpen className="h-4 w-4" /> },
  { id: "departments", label: "Departments", icon: <Grid2X2 className="h-4 w-4" /> },
  { id: "status", label: "Status", icon: <Activity className="h-4 w-4" /> },
  { id: "rasterlab", label: "Raster Lab", icon: <Layers className="h-4 w-4" /> },
  { id: "export", label: "Export", icon: <FileOutput className="h-4 w-4" /> },
  { id: "viewer3d", label: "3D", icon: <Box className="h-4 w-4" /> },
  { id: "workflows", label: "Workflows", icon: <Workflow className="h-4 w-4" /> },
  { id: "reports", label: "Reports", icon: <FileText className="h-4 w-4" /> },
  { id: "search", label: "Search", icon: <Search className="h-4 w-4" /> },
  { id: "table", label: "Table", icon: <Table2 className="h-4 w-4" /> },
  { id: "console", label: "Console", icon: <TerminalSquare className="h-4 w-4" /> },
  { id: "help", label: "Help", icon: <CircleHelp className="h-4 w-4" /> },
  { id: "layout", label: "Layout", icon: <LayoutTemplate className="h-4 w-4" /> },
  { id: "hydro", label: "Hydrology", icon: <Waves className="h-4 w-4" /> },
  { id: "marine", label: "Marine", icon: <Ship className="h-4 w-4" /> },
  { id: "network", label: "Network", icon: <Route className="h-4 w-4" /> },
  { id: "cadastre", label: "Cadastre", icon: <LandPlot className="h-4 w-4" /> },
  { id: "stats", label: "Stats", icon: <Sigma className="h-4 w-4" /> },
  { id: "ag", label: "Agriculture", icon: <Sprout className="h-4 w-4" /> },
  { id: "coastal", label: "Coastal", icon: <Anchor className="h-4 w-4" /> },
  { id: "energy", label: "Energy", icon: <Zap className="h-4 w-4" /> },
  { id: "research", label: "Research", icon: <FlaskConical className="h-4 w-4" /> },
  { id: "geohaz", label: "Geohaz", icon: <Mountain className="h-4 w-4" /> },
  { id: "built", label: "Built Env", icon: <Building2 className="h-4 w-4" /> },
  { id: "drone", label: "Drone", icon: <Plane className="h-4 w-4" /> },
  { id: "env", label: "Environment", icon: <Leaf className="h-4 w-4" /> },
  { id: "urban", label: "Urban", icon: <UrbanIcon className="h-4 w-4" /> },
  { id: "disaster", label: "Disaster", icon: <Siren className="h-4 w-4" /> },
  { id: "intel", label: "Intel", icon: <Radar className="h-4 w-4" /> },
  { id: "geoai", label: "Geo AI", icon: <BrainCircuit className="h-4 w-4" /> },
  { id: "survey", label: "Survey", icon: <SurveyIcon className="h-4 w-4" /> },
  { id: "governance", label: "Governance", icon: <ScrollText className="h-4 w-4" /> },
  { id: "admin", label: "Admin", icon: <ShieldCheck className="h-4 w-4" /> },
  { id: "utilities", label: "Utilities", icon: <Fuel className="h-4 w-4" /> },
  { id: "surveying", label: "Surveying", icon: <Ruler className="h-4 w-4" /> },
  { id: "field", label: "Field", icon: <ClipboardList className="h-4 w-4" /> },
  { id: "topo", label: "Topo", icon: <TopoIcon className="h-4 w-4" /> },
  { id: "rs", label: "RS", icon: <Satellite className="h-4 w-4" /> },
  { id: "playground", label: "API", icon: <Plug className="h-4 w-4" /> },
];

export function GeoOsDesktop() {
  const app = useGeoOs((s) => s.app);
  const setApp = useGeoOs((s) => s.setApp);
  const [clock, setClock] = useState("");
  const [dbOk, setDbOk] = useState<boolean | null>(null);
  // The shell is a pure client OS surface (clock, map, radix widgets, live
  // fetches): mounting after hydration removes every server/client mismatch.
  const emptySubscribe = () => () => {};
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);

  useEffect(() => {
    const tick = () => setClock(new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    fetch("/api/geoos/health")
      .then((r) => r.json())
      .then((b) => {
        const ok = Boolean(b?.db?.ok);
        setDbOk(ok);
        useGeoOs.getState().setDbOk(ok);
      })
      .catch(() => {
        setDbOk(false);
        useGeoOs.getState().setDbOk(false);
      });
  }, []);

  if (!mounted) {
    return <div className="min-h-screen bg-zinc-950" aria-label="GEO OS is starting" />;
  }

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <header className="sticky top-0 z-40 border-b border-zinc-800 bg-zinc-950/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] items-center gap-3 px-4 py-2.5">
          <div className="flex items-baseline gap-2">
            <span className="text-lg font-bold tracking-tight">GEO-OS</span>
            <span className="text-xs text-zinc-500">v1.7.0</span>
          </div>
          <span className="hidden text-xs text-zinc-500 sm:inline">professional geospatial operating system</span>
          <div className="ml-auto flex items-center gap-3 text-xs">
            <span
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${dbOk === null ? "border-zinc-700 text-zinc-400" : dbOk ? "border-emerald-800 bg-emerald-950/50 text-emerald-300" : "border-amber-800 bg-amber-950/50 text-amber-300"}`}
              role="status"
              aria-label="database status"
            >
              <span className={`h-1.5 w-1.5 rounded-full ${dbOk === null ? "bg-zinc-500" : dbOk ? "bg-emerald-400" : "bg-amber-400"}`} />
              {dbOk === null ? "checking store" : dbOk ? "store connected" : "store not configured"}
            </span>
            <span className="tabular-nums text-zinc-400" aria-label="clock">{clock}</span>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1600px] flex-1 gap-0">
        <nav className="hidden shrink-0 border-r border-zinc-800 bg-zinc-950 md:sticky md:top-[49px] md:block md:h-[calc(100vh-49px-37px)]" aria-label="applications">
          <ul className="grid gap-1 p-2">
            {APPS.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => setApp(a.id)}
                  aria-current={app === a.id ? "page" : undefined}
                  className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors ${app === a.id ? "bg-emerald-950/60 text-emerald-300" : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"}`}
                >
                  {a.icon}
                  <span>{a.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 flex-1">
          <nav className="border-b border-zinc-800 md:hidden" aria-label="applications mobile">
            <ul className="flex gap-1 overflow-x-auto px-2 py-2 scrollbar-thin">
              {APPS.map((a) => (
                <li key={a.id} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => setApp(a.id)}
                    aria-current={app === a.id ? "page" : undefined}
                    className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs ${app === a.id ? "bg-emerald-950/60 text-emerald-300" : "text-zinc-400 hover:bg-zinc-900"}`}
                  >
                    {a.icon}
                    <span>{a.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          <main className="min-w-0 px-3 py-3 sm:px-4">
            <h1 className="sr-only">GEO OS {APPS.find((a) => a.id === app)?.label} application</h1>
            {app === "map" ? <MapApp /> : null}
            {app === "catalogue" ? <CatalogueApp /> : null}
            {app === "data" ? <DataApp /> : null}
            {/* Analysis stays mounted (hidden when inactive) so captured points and tool state survive map round trips */}
            <div className={app === "analysis" ? "" : "hidden"} aria-hidden={app !== "analysis"}>
              <AnalysisApp />
            </div>
            {app === "converter" ? <ConverterApp /> : null}
            {app === "place" ? <PlaceApp /> : null}
            {app === "projects" ? <ProjectsApp /> : null}
            {app === "departments" ? <DepartmentsApp /> : null}
            {app === "status" ? <StatusApp /> : null}
            {app === "rasterlab" ? <RasterLabApp /> : null}
            {app === "export" ? <ExportApp /> : null}
            {app === "viewer3d" ? <Viewer3dApp /> : null}
            {app === "workflows" ? <WorkflowsApp /> : null}
            {app === "reports" ? <ReportsApp /> : null}
            {app === "search" ? <SearchApp /> : null}
            {app === "table" ? <TableApp /> : null}
            {app === "console" ? <ConsoleApp /> : null}
            {app === "help" ? <HelpApp /> : null}
            {app === "layout" ? <LayoutApp /> : null}
            {app === "hydro" ? <HydroApp /> : null}
            {app === "marine" ? <MarineApp /> : null}
            {app === "network" ? <NetworkApp /> : null}
            {app === "cadastre" ? <CadastreApp /> : null}
            {app === "stats" ? <StatsApp /> : null}
            {app === "ag" ? <AgApp /> : null}
            {app === "coastal" ? <CoastalApp /> : null}
            {app === "energy" ? <EnergyApp /> : null}
            {app === "research" ? <ResearchApp /> : null}
            {app === "geohaz" ? <GeohazApp /> : null}
            {app === "built" ? <BuiltApp /> : null}
            {app === "drone" ? <DroneApp /> : null}
            {app === "env" ? <EnvApp /> : null}
            {app === "urban" ? <UrbanApp /> : null}
            {app === "disaster" ? <DisasterApp /> : null}
            {app === "intel" ? <IntelApp /> : null}
            {app === "geoai" ? <GeoaiApp /> : null}
            {app === "survey" ? <SurveyApp /> : null}
            {app === "governance" ? <GovernanceApp /> : null}
            {app === "admin" ? <AdminApp /> : null}
            {app === "utilities" ? <UtilitiesApp /> : null}
            {app === "surveying" ? <SurveyingApp /> : null}
            {app === "field" ? <FieldApp /> : null}
            {app === "topo" ? <TopoApp /> : null}
            {app === "rs" ? <RsApp /> : null}
            {app === "playground" ? <PlaygroundApp /> : null}
          </main>
        </div>
      </div>

      <footer className="mt-auto border-t border-zinc-800 bg-zinc-950" aria-label="status bar">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 text-xs text-zinc-500">
          <span>1,290 features / 26 departments catalogued</span>
          <span className="text-emerald-500">{Object.keys(LIVE_MAP.live).length} live</span>
          <span className="text-amber-500">{Object.keys(LIVE_MAP.partial).length} partial</span>
          <span>{APPS.find((a) => a.id === app)?.label} active</span>
          <span className="ml-auto">
            Built by{" "}
            <a href="https://muhammadwhiz.vercel.app" target="_blank" rel="noopener noreferrer" className="text-zinc-300 underline decoration-zinc-700 underline-offset-2 hover:text-emerald-300">
              MuhammadWhiz
            </a>
          </span>
        </div>
      </footer>
    </div>
  );
}
