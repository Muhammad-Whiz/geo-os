"use client";

// GEO OS Place app: Nominatim search, Open-Meteo current conditions and 7 day
// forecast, Copernicus DEM elevation, and OSRM driving routes between places.
import { useState } from "react";
import { Bar, BarChart, CartesianAxis, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { useGeoOs, layerKey } from "./store";
import { copyText, Panel, Stat } from "./shared-ui";
import type { Fc } from "./types";

type PlaceResult = { id: number; name: string; lat: number; lon: number; type: string; class: string; importance: number };
type ClimateData = {
  lat: number; lon: number; elevationM: number; cached?: boolean;
  current: { time: string; tempC: number; humidityPct: number; windKmh: number; conditions: string };
  daily: { date: string; maxC: number; minC: number; precipMm: number }[];
  source: string;
};
type RouteData = {
  distanceKm: number; durationMin: number; geometry: { coordinates: [number, number][] }; profile: string; source: string; cached?: boolean;
  from: { lon: number; lat: number }; to: { lon: number; lat: number };
};

export function PlaceApp() {
  const { toast } = useToast();
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<PlaceResult[] | null>(null);
  const [sel, setSel] = useState<PlaceResult | null>(null);
  const [climate, setClimate] = useState<ClimateData | null>(null);
  const [route, setRoute] = useState<RouteData | null>(null);
  const [busy, setBusy] = useState<"climate" | "elevation" | "route" | null>(null);

  async function search() {
    if (!q.trim()) return;
    setSearching(true);
    setResults(null);
    try {
      const res = await fetch(`/api/geoos/places?q=${encodeURIComponent(q.trim())}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setResults(body.results);
    } catch (e) {
      toast({ title: "Search failed", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setSearching(false);
    }
  }

  function choose(p: PlaceResult) {
    setSel(p);
    setClimate(null);
    setRoute(null);
    useGeoOs.getState().requestJump(p.lat, p.lon, 12);
    useGeoOs.getState().setApp("map");
    toast({ title: "Map moved to place", description: p.name.slice(0, 90) });
  }

  async function loadClimate(p: PlaceResult) {
    setBusy("climate");
    try {
      const res = await fetch(`/api/geoos/climate?lat=${p.lat}&lon=${p.lon}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setClimate(body);
    } catch (e) {
      toast({ title: "Climate failed", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setBusy(null);
    }
  }

  async function loadElevation(p: PlaceResult) {
    setBusy("elevation");
    try {
      const res = await fetch(`/api/geoos/elevation?lat=${p.lat}&lon=${p.lon}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      toast({ title: `Elevation: ${body.elevationM} m`, description: body.source });
    } catch (e) {
      toast({ title: "Elevation failed", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setBusy(null);
    }
  }

  async function loadRoute(a: PlaceResult, b: PlaceResult) {
    setBusy("route");
    try {
      const res = await fetch(`/api/geoos/routing?from=${a.lon},${a.lat}&to=${b.lon},${b.lat}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setRoute(body);
    } catch (e) {
      toast({ title: "Routing failed", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setBusy(null);
    }
  }

  function drawRoute() {
    if (!route) return;
    const fc: Fc = {
      type: "FeatureCollection",
      features: [
        { type: "Feature", geometry: { type: "LineString", coordinates: route.geometry.coordinates }, properties: { name: "route", profile: route.profile, distanceKm: route.distanceKm, durationMin: route.durationMin } },
      ],
    };
    useGeoOs.getState().addLayer({ key: layerKey(), name: `Route ${route.distanceKm} km`, kind: "route", color: "#f59e0b", visible: true, fc });
    useGeoOs.getState().setApp("map");
    toast({ title: "Route drawn on map", description: `${route.distanceKm} km, ${route.durationMin} min driving (OSRM demo server)` });
  }

  return (
    <div className="grid gap-4">
      <Panel title="Place search (Nominatim)">
        <div className="flex flex-wrap gap-2">
          <Input
            className="h-9 w-full max-w-md"
            placeholder="search places, addresses, landmarks"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") search(); }}
            aria-label="place search"
          />
          <Button size="sm" onClick={search} disabled={searching}>{searching ? "Searching..." : "Search"}</Button>
        </div>
        {results === null && !searching ? <p className="mt-2 text-xs text-zinc-500">Results include the Nominatim match type and importance as basic confidence hints (composite scoring is a documented gap, P-049).</p> : null}
        {results && results.length === 0 ? <p className="mt-2 text-sm text-zinc-500">No matches.</p> : null}
        {results && results.length > 0 ? (
          <ul className="mt-3 grid max-h-72 gap-2 overflow-y-auto pr-1 scrollbar-thin">
            {results.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm">
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => choose(p)}>
                  <span className="block truncate text-zinc-200">{p.name}</span>
                  <span className="text-xs text-zinc-500">
                    {p.lat.toFixed(5)}, {p.lon.toFixed(5)} | {p.class}/{p.type} | importance {p.importance.toFixed(3)}
                  </span>
                </button>
                <Button size="sm" variant="outline" onClick={() => { setSel(p); loadClimate(p); }}>Climate</Button>
                <Button size="sm" variant="outline" onClick={() => loadElevation(p)} disabled={busy === "elevation"}>Elevation</Button>
                <Button size="sm" variant="ghost" onClick={async () => { const ok = await copyText(`${p.lat}, ${p.lon}`); toast({ title: ok ? "Coordinates copied" : "Clipboard blocked in this browser" }); }}>Copy</Button>
              </li>
            ))}
          </ul>
        ) : null}
      </Panel>

      {sel ? (
        <Panel title={`Selected place: ${sel.name.slice(0, 70)}`}>
          <div className="grid gap-3">
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => loadClimate(sel)} disabled={busy === "climate"}>{busy === "climate" ? "Loading..." : "Load 7 day climate"}</Button>
              <Button size="sm" variant="outline" onClick={() => loadElevation(sel)} disabled={busy === "elevation"}>{busy === "elevation" ? "Loading..." : "Query elevation"}</Button>
              {results && results.length > 1 ? (
                <Button size="sm" variant="outline" onClick={() => { const other = results.find((r) => r.id !== sel.id); if (other) loadRoute(sel, other); }} disabled={busy === "route"}>
                  Route to next result
                </Button>
              ) : null}
            </div>

            {climate ? (
              <div className="grid gap-3">
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  <Stat label="Now" value={`${climate.current.tempC} C`} sub={climate.current.conditions} />
                  <Stat label="Humidity" value={`${climate.current.humidityPct}%`} sub={`wind ${climate.current.windKmh} km/h`} />
                  <Stat label="DEM elevation" value={`${climate.elevationM} m`} sub="Copernicus DEM GLO-90" />
                  <Stat label="As of" value={climate.current.time.slice(0, 16).replace("T", " ")} sub={climate.cached ? "cached" : "fresh"} />
                </div>
                <div className="h-48 rounded border border-zinc-800 bg-zinc-900 p-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={climate.daily.map((d) => ({ date: d.date.slice(5), "max C": d.maxC, "min C": d.minC }))}>
                      <XAxis dataKey="date" tick={{ fill: "#71717a", fontSize: 11 }} />
                      <YAxis tick={{ fill: "#71717a", fontSize: 11 }} width={30} />
                      <Tooltip contentStyle={{ background: "#18181b", border: "1px solid #3f3f46", fontSize: 12 }} />
                      <Bar dataKey="max C" fill="#f59e0b" radius={[2, 2, 0, 0]} />
                      <Bar dataKey="min C" fill="#10b981" radius={[2, 2, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="text-xs text-zinc-500">
                  Daily precipitation (mm): {climate.daily.map((d) => `${d.date.slice(5)}: ${d.precipMm}`).join(" | ")}
                  <br />Source: {climate.source}. Historical reanalysis and climate projections are separate roadmap capabilities.
                </div>
              </div>
            ) : null}

            {route ? (
              <div className="grid gap-2 rounded border border-zinc-800 bg-zinc-900 p-3">
                <div className="text-sm text-zinc-200">
                  Driving route: <span className="font-semibold">{route.distanceKm} km</span> in about <span className="font-semibold">{route.durationMin} min</span> ({route.profile}, {route.cached ? "cached" : "fresh"})
                </div>
                <div className="text-xs text-zinc-500">{route.source}. Live traffic, fleet routing and travel-time profiles are documented roadmap gaps (Y-003).</div>
                <Button size="sm" variant="outline" className="w-fit" onClick={drawRoute}>Draw route on map</Button>
              </div>
            ) : null}
          </div>
        </Panel>
      ) : null}
    </div>
  );
}
