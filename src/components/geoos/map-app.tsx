"use client";

// GEO OS Map app: Leaflet canvas, basemaps (OSM / satellite / topo / custom
// XYZ), layer tree rendering, sketch draw tools, geodesic measure with unit
// switching, location-anchored notes, graticule, scale control, live cursor
// readout, GPS position, and GeoJSON export of the session sketch.
import { useEffect, useMemo, useRef, useState } from "react";
import type * as LType from "leaflet";
import "leaflet/dist/leaflet.css";
import length from "@turf/length";
import area from "@turf/area";
import bearing from "@turf/bearing";
import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useGeoOs, layerKey } from "./store";
import { downloadText, formatArea, formatDistance, Panel, bearingLabel, copyText, toDms } from "./shared-ui";
import { PrintSheet } from "./print-sheet";
import type { Fc } from "./types";

const TILE_URLS: Record<string, { url: string; attribution: string }> = {
  osm: { url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' },
  satellite: { url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics" },
  topo: { url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}", attribution: "Tiles &copy; Esri" },
};

type MeasureState = { points: [number, number][]; segments: string[] };

export function MapApp() {
  const { toast } = useToast();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LType.Map | null>(null);
   
  const LRef = useRef<any>(null); // leaflet namespace, loaded once on mount
  const tileRef = useRef<LType.TileLayer | null>(null);
  const graticuleRef = useRef<LType.LayerGroup | null>(null);
   
  const layerGroupsRef = useRef<Map<string, any>>(new Map());
   
  const sketchGroupRef = useRef<any>(null);
   
  const notesGroupRef = useRef<any>(null);
   
  const measureGroupRef = useRef<any>(null);
  const draftRef = useRef<[number, number][]>([]); // lon,lat vertices being drawn or measured
   
  const draftLayerRef = useRef<any>(null);
  const [measure, setMeasure] = useState<MeasureState>({ points: [], segments: [] });
  const [draftCount, setDraftCount] = useState(0);
  const [printOpen, setPrintOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState<{ lat: number; lon: number } | null>(null);
  const [noteComment, setNoteComment] = useState("");
  const [noteStatus, setNoteStatus] = useState<"open" | "resolved">("open");
  const [graticuleInterval, setGraticuleInterval] = useState("5");
  const [customUrlDraft, setCustomUrlDraft] = useState("");
  const [ready, setReady] = useState(false);

  const store = useGeoOs();

  // init leaflet once
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = await import("leaflet");
      if (cancelled || !containerRef.current || mapRef.current) return;
      LRef.current = L;
      const map = L.map(containerRef.current, { center: [30.3753, 69.3451], zoom: 6, zoomControl: true });
      mapRef.current = map;
      const base = TILE_URLS.osm;
      tileRef.current = L.tileLayer(base.url, { attribution: base.attribution, maxZoom: 19, crossOrigin: true }).addTo(map);
      L.control.scale({ imperial: true, metric: true, position: "bottomleft" }).addTo(map);
      graticuleRef.current = L.layerGroup().addTo(map);
      sketchGroupRef.current = L.layerGroup().addTo(map);
      notesGroupRef.current = L.layerGroup().addTo(map);
      measureGroupRef.current = L.layerGroup().addTo(map);

      const emitClick = (e: LType.LeafletMouseEvent) => {
        const st = useGeoOs.getState();
        if (st.captureClicks) {
          st.setCaptureClicks(false);
          st.lastClick = null;
          useGeoOs.setState({ lastClick: { lat: e.latlng.lat, lon: e.latlng.lng, nonce: Date.now() + Math.random() } });
          return;
        }
        const mode = st.mapMode;
        if (mode === "drawPoint") {
          st.addSketchFeature({
            type: "Feature",
            geometry: { type: "Point", coordinates: [e.latlng.lng, e.latlng.lat] },
            properties: { drawn: "point", capturedAt: new Date().toISOString() },
          });
          st.setMapMode("pan");
          toast({ title: "Point captured to sketch", description: `${e.latlng.lat.toFixed(5)}, ${e.latlng.lng.toFixed(5)}` });
          renderDraft(null);
          setDraftCount(0);
        } else if (mode === "drawLine" || mode === "drawPolygon" || mode === "measure") {
          draftRef.current.push([e.latlng.lng, e.latlng.lat]);
          setDraftCount(draftRef.current.length);
          renderDraft(mode);
        } else if (mode === "note") {
          setNoteDraft({ lat: e.latlng.lat, lon: e.latlng.lng });
          setNoteComment("");
          setNoteStatus("open");
          st.setMapMode("pan");
        }
      };
      map.on("click", emitClick);
      map.on("mousemove", (e: LType.LeafletMouseEvent) => {
        useGeoOs.getState().setCursor({ lat: e.latlng.lat, lon: e.latlng.lng });
      });
      const emitView = () => {
        const c = map.getCenter();
        useGeoOs.getState().setMapView({ lat: c.lat, lon: c.lng, zoom: map.getZoom() });
      };
      map.on("moveend zoomend", emitView);
      emitView();
      // consume any pending jump/fit that fired while this component was unmounted
      const pending = useGeoOs.getState();
      if (pending.jump) {
        map.setView([pending.jump.lat, pending.jump.lon], pending.jump.zoom ?? map.getZoom());
        useGeoOs.setState({ jump: null });
      }
      if (pending.fit) {
        const b = pending.fit.bbox;
        map.fitBounds([[b[1], b[0]], [b[3], b[2]]]);
        useGeoOs.setState({ fit: null });
      }
      setReady(true);
    })();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
     
  }, []);

  // draft rendering (draw/measure vertices)
  function renderDraft(mode: string | null) {
    const L = LRef.current;
    const map = mapRef.current;
    if (!L || !map) return;
    if (draftLayerRef.current) {
      draftLayerRef.current.remove();
      draftLayerRef.current = null;
    }
    const verts = draftRef.current;
    if (!mode || verts.length === 0) {
      setDraftCount(0);
      setMeasure({ points: [], segments: [] });
      return;
    }
    const latlngs = verts.map(([lon, lat]) => [lat, lon]);
    if (verts.length >= 2) {
      draftLayerRef.current = L.polyline(latlngs, { color: "#f59e0b", weight: 2, dashArray: "6 4" }).addTo(map);
    }
    for (const [lon, lat] of verts) {
      L.circleMarker([lat, lon], { radius: 5, color: "#f59e0b", fillOpacity: 0.9 }).addTo(map);
    }
    if (mode === "measure") {
      const line = { type: "Feature", geometry: { type: "LineString", coordinates: verts }, properties: {} };
      const totalM = length(line as never, { units: "kilometers" }) * 1000;
      const segs: string[] = [];
      for (let i = 1; i < verts.length; i++) {
        const segM = length({ type: "Feature", geometry: { type: "LineString", coordinates: [verts[i - 1], verts[i]] }, properties: {} } as never, { units: "kilometers" }) * 1000;
        const brg = bearing([verts[i - 1][0], verts[i - 1][1]] as [number, number], [verts[i][0], verts[i][1]] as [number, number]);
        segs.push(`Segment ${i}: ${formatDistance(segM, useGeoOs.getState().measureUnits)} on ${bearingLabel(brg)}`);
      }
      setMeasure({ points: verts, segments: segs });
      draftLayerRef.current?.bindTooltip(`Total: ${formatDistance(totalM, useGeoOs.getState().measureUnits)}`, { permanent: false }).openTooltip();
    }
  }

  // basemap switching
  useEffect(() => {
    const L = LRef.current;
    const map = mapRef.current;
    if (!ready || !L || !map) return;
    const st = useGeoOs.getState();
    if (tileRef.current) tileRef.current.remove();
    const cfg = st.useCustomTiles && st.customTileUrl.trim()
      ? { url: st.customTileUrl.trim(), attribution: "Custom XYZ layer (operator supplied)" }
      : TILE_URLS[st.basemap] ?? TILE_URLS.osm;
    tileRef.current = L.tileLayer(cfg.url, { attribution: cfg.attribution, maxZoom: 19, crossOrigin: true }).addTo(map);
  }, [ready, store.basemap, store.useCustomTiles, store.customTileUrl]);

  // graticule
  useEffect(() => {
    const L = LRef.current;
    const g = graticuleRef.current;
    if (!ready || !L || !g) return;
    g.clearLayers();
    if (!store.graticuleOn) return;
    const step = parseFloat(graticuleInterval) || 5;
    const style = { color: "#52525b", weight: 1, opacity: 0.6, interactive: false };
    for (let lon = -180; lon <= 180; lon += step) {
      L.polyline([[85, lon], [-85, lon]], style).addTo(g);
    }
    for (let lat = -80; lat <= 80; lat += step) {
      L.polyline([[lat, -180], [lat, 180]], style).addTo(g);
      L.marker([lat, 0], { opacity: 0, interactive: false })
         
        .bindTooltip(toDms(lat, true), { permanent: true, className: "text-[10px]", direction: "right" })
         
        .addTo(g as any);
    }
  }, [ready, store.graticuleOn, graticuleInterval]);

  // layer rendering from the store
  useEffect(() => {
    const L = LRef.current;
    const map = mapRef.current;
    if (!ready || !L || !map) return;
    const groups = layerGroupsRef.current;
    const activeKeys = new Set(store.layers.map((l) => l.key));
    for (const [key, group] of groups) {
      if (!activeKeys.has(key)) {
        group.remove();
        groups.delete(key);
      }
    }
    for (const layer of store.layers) {
      if (!layer.fc && !layer.rasterPreview) continue;
      let group = groups.get(layer.key);
      if (!group) {
        group = L.layerGroup();
        groups.set(layer.key, group);
      }
      group.remove();
      if (!layer.visible) continue;
      group.addTo(map);

      if (layer.rasterPreview && layer.rasterBounds) {
        // raster pixels: real image overlay clipped to the file's georeferenced bounds
        const [[south, west], [north, east]] = layer.rasterBounds;
        L.imageOverlay(layer.rasterPreview, L.latLngBounds([south, west], [north, east]), {
          opacity: 0.9,
          interactive: true,
          attribution: `raster preview: ${layer.name}`,
        }).addTo(group);
      }
      if (layer.fc) {
        L.geoJSON(layer.fc as never, {

          pointToLayer: (feature: any, latlng: LType.LatLngExpression) =>
            L.circleMarker(latlng, { radius: 5, color: layer.color, weight: 1.5, fillOpacity: 0.75 }),

          style: (feature: any) => ({ color: layer.color, weight: 2, fillOpacity: 0.18 }),

          onEachFeature: (feature: any, lyr: LType.Layer) => {
            const props = feature?.properties ?? {};
            const rows = Object.entries(props)
              .slice(0, 14)
              .map(([k, v]) => `<tr><td style="padding:1px 6px;color:#a1a1aa">${escapeHtml(String(k))}</td><td style="padding:1px 6px;color:#e4e4e7">${escapeHtml(String(v ?? "").slice(0, 90))}</td></tr>`)
              .join("");
            lyr.bindPopup(
              `<div style="max-height:220px;overflow:auto"><div style="font-weight:600;color:#fafafa;margin-bottom:4px">${escapeHtml(String(feature?.properties?.name ?? feature?.geometry?.type ?? "Feature"))}</div><table style="font-size:11px">${rows}</table></div>`
            );
          },
        }).addTo(group);
      }
    }
  }, [ready, store.layers]);

  // sketch + notes + measure groups redraw
  useEffect(() => {
    const L = LRef.current;
    const g = sketchGroupRef.current;
    if (!ready || !L || !g) return;
    g.clearLayers();
    for (const f of store.sketch.features) {
       
      const geo = L.geoJSON({ type: "FeatureCollection", features: [f] } as never, {
         
        pointToLayer: (_f: any, latlng: LType.LatLngExpression) => L.circleMarker(latlng, { radius: 6, color: "#34d399", fillOpacity: 0.8 }),
         
        style: () => ({ color: "#34d399", weight: 2.5, fillOpacity: 0.25 }),
         
        onEachFeature: (feature: any, lyr: LType.Layer) => {
          lyr.bindPopup(`<div style="color:#fafafa;font-size:12px">sketch ${escapeHtml(String(feature?.geometry?.type ?? ""))}${Object.keys(feature?.properties ?? {}).length ? "<br/>" + escapeHtml(JSON.stringify(feature.properties).slice(0, 160)) : ""}</div>`);
        },
      });
      geo.addTo(g);
    }
  }, [ready, store.sketch]);

  useEffect(() => {
    const L = LRef.current;
    const g = notesGroupRef.current;
    if (!ready || !L || !g) return;
    g.clearLayers();
    for (const n of store.notes) {
      const color = n.status === "open" ? "#f43f5e" : "#22c55e";
      const m = L.circleMarker([n.lat, n.lon], { radius: 8, color, fillOpacity: 0.85, weight: 2 });
      m.bindPopup(
        `<div style="font-size:12px"><b style="color:#fafafa">Review note</b> (${n.status})<br/><span style="color:#d4d4d8">${escapeHtml(n.comment)}</span><br/><span style="color:#71717a">${new Date(n.createdAt).toLocaleString()}</span></div>`
      );
      m.addTo(g);
    }
  }, [ready, store.notes]);

  useEffect(() => {
    // jump intents
    const map = mapRef.current;
    if (!ready || !map) return;
    const st = useGeoOs.getState();
    if (st.jump) {
      map.setView([st.jump.lat, st.jump.lon], st.jump.zoom ?? map.getZoom());
      useGeoOs.setState({ jump: null });
    }
  }, [ready, store.jump]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const st = useGeoOs.getState();
    if (st.fit) {
      const [minLon, minLat, maxLon, maxLat] = st.fit.bbox;
      map.fitBounds([
        [minLat, minLon],
        [maxLat, maxLon],
      ]);
      useGeoOs.setState({ fit: null });
    }
  }, [ready, store.fit]);

  function finishDraw(kind: "line" | "polygon") {
    const verts = draftRef.current;
    if (kind === "line" && verts.length < 2) {
      toast({ title: "A line needs at least 2 vertices", variant: "destructive" });
      return;
    }
    if (kind === "polygon" && verts.length < 3) {
      toast({ title: "A polygon needs at least 3 vertices", variant: "destructive" });
      return;
    }
    const coords = kind === "polygon" ? [...verts, verts[0]] : verts;
    useGeoOs.getState().addSketchFeature({
      type: "Feature",
      geometry: { type: kind === "polygon" ? "Polygon" : "LineString", coordinates: kind === "polygon" ? [coords] : coords },
      properties: { drawn: kind, vertexCount: verts.length, capturedAt: new Date().toISOString() },
    });
    draftRef.current = [];
    setDraftCount(0);
    renderDraft(null);
    useGeoOs.getState().setMapMode("pan");
    toast({ title: `${kind === "line" ? "Line" : "Polygon"} added to sketch` });
  }

  function finishMeasure(asPolygon: boolean) {
    const verts = draftRef.current;
    if (asPolygon && verts.length < 3) {
      toast({ title: "An area measure needs at least 3 vertices", variant: "destructive" });
      return;
    }
    if (!asPolygon && verts.length < 2) {
      toast({ title: "A distance measure needs at least 2 vertices", variant: "destructive" });
      return;
    }
    const coords = asPolygon ? [...verts, verts[0]] : verts;
    const geom = asPolygon
      ? { type: "Polygon" as const, coordinates: [coords] }
      : { type: "LineString" as const, coordinates: coords };
    if (asPolygon) {
      const m2 = area({ type: "Feature", geometry: geom, properties: {} } as never);
      const perimM =
        length({ type: "Feature", geometry: { type: "LineString", coordinates: coords }, properties: {} } as never, { units: "kilometers" }) * 1000;
      toast({
        title: "Measured area",
        description: `${formatArea(m2, store.measureUnits)} perimeter ${formatDistance(perimM, store.measureUnits)} (geodesic approx)`,
      });
    } else {
      const totalM = length({ type: "Feature", geometry: geom, properties: {} } as never, { units: "kilometers" }) * 1000;
      toast({ title: "Measured distance", description: `${formatDistance(totalM, store.measureUnits)} (geodesic)` });
    }
    draftRef.current = [];
    setDraftCount(0);
    renderDraft(null);
    useGeoOs.getState().setMapMode("pan");
    setMeasure({ points: [], segments: [] });
  }

  function addNote() {
    if (!noteDraft) return;
    const comment = noteComment.trim();
    if (!comment) {
      toast({ title: "Note text is required", variant: "destructive" });
      return;
    }
    useGeoOs.getState().addNote({
      id: `N${Date.now()}`,
      lat: noteDraft.lat,
      lon: noteDraft.lon,
      comment,
      status: noteStatus,
      createdAt: new Date().toISOString(),
    });
    setNoteDraft(null);
    setNoteComment("");
    toast({ title: "Review note pinned", description: "Notes persist in the session and can be saved into the open project" });
  }

  const cursorTxt = useMemo(() => {
    const c = store.cursor;
    if (!c) return "move the cursor over the map";
    return `${c.lat.toFixed(5)}, ${c.lon.toFixed(5)} | ${toDms(c.lat, true)} | ${toDms(c.lon, false)}`;
  }, [store.cursor]);

  const totalMeasureM = useMemo(() => {
    if (measure.points.length < 2) return 0;
    return length({ type: "Feature", geometry: { type: "LineString", coordinates: measure.points }, properties: {} } as never, { units: "kilometers" }) * 1000;
  }, [measure.points]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant={store.mapMode === "pan" ? "default" : "outline"} onClick={() => { useGeoOs.getState().setMapMode("pan"); draftRef.current = []; setDraftCount(0); renderDraft(null); }}>
          Pan / Identify
        </Button>
        <Button size="sm" variant={store.mapMode === "drawPoint" ? "default" : "outline"} onClick={() => useGeoOs.getState().setMapMode("drawPoint")}>
          Draw point
        </Button>
        <Button size="sm" variant={store.mapMode === "drawLine" ? "default" : "outline"} onClick={() => useGeoOs.getState().setMapMode("drawLine")}>
          Draw line
        </Button>
        <Button size="sm" variant={store.mapMode === "drawPolygon" ? "default" : "outline"} onClick={() => useGeoOs.getState().setMapMode("drawPolygon")}>
          Draw polygon
        </Button>
        <Button size="sm" variant={store.mapMode === "measure" ? "default" : "outline"} onClick={() => { useGeoOs.getState().setMapMode("measure"); draftRef.current = []; setDraftCount(0); renderDraft(null); }}>
          Measure
        </Button>
        <Button size="sm" variant={store.mapMode === "note" ? "default" : "outline"} onClick={() => useGeoOs.getState().setMapMode("note")}>
          Add note
        </Button>
        <Select value={store.measureUnits} onValueChange={(v) => useGeoOs.getState().setMeasureUnits(v as "m" | "km" | "ft" | "mi")}>
          <SelectTrigger className="h-8 w-[110px]" aria-label="measure units">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="m">meters</SelectItem>
            <SelectItem value="km">kilometers</SelectItem>
            <SelectItem value="ft">feet</SelectItem>
            <SelectItem value="mi">miles</SelectItem>
          </SelectContent>
        </Select>
        <Button size="sm" variant="outline" onClick={() => { navigator.geolocation?.getCurrentPosition((pos) => useGeoOs.getState().requestJump(pos.coords.latitude, pos.coords.longitude, 15), () => toast({ title: "GPS position unavailable", description: "browser geolocation refused or unsupported", variant: "destructive" })); }}>
          My position
        </Button>
      </div>

      {store.mapMode === "drawLine" || store.mapMode === "drawPolygon" ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-emerald-900/60 bg-emerald-950/30 px-3 py-2 text-sm text-emerald-200">
          <span>Click vertices on the map ({draftCount} placed).</span>
          <Button size="sm" onClick={() => finishDraw(store.mapMode === "drawLine" ? "line" : "polygon")}>Finish</Button>
          <Button size="sm" variant="outline" onClick={() => { draftRef.current = []; renderDraft(null); }}>Reset</Button>
        </div>
      ) : null}

      {store.mapMode === "measure" ? (
        <div className="rounded-md border border-amber-900/60 bg-amber-950/30 px-3 py-2 text-sm text-amber-100" role="status">
          <div className="flex flex-wrap items-center gap-2">
            <span>Click along the path; the readout is geodesic and updates live.</span>
            <Button size="sm" onClick={() => finishMeasure(false)}>Read distance</Button>
            <Button size="sm" variant="outline" onClick={() => finishMeasure(true)}>Read area (close polygon)</Button>
            <Button size="sm" variant="ghost" onClick={() => { draftRef.current = []; setDraftCount(0); renderDraft(null); }}>Reset</Button>
          </div>
          {measure.segments.length ? (
            <div className="mt-2 grid gap-1 md:grid-cols-2">
              <div>
                <div className="font-semibold">Total: {formatDistance(totalMeasureM, store.measureUnits)}</div>
                {measure.segments.map((s) => (
                  <div key={s} className="text-xs text-amber-200/80">{s}</div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {noteDraft ? (
        <div className="rounded-md border border-rose-900/60 bg-rose-950/30 px-3 py-2 text-sm text-rose-100">
          <div className="font-semibold">New review note at {noteDraft.lat.toFixed(5)}, {noteDraft.lon.toFixed(5)}</div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Input className="h-8 w-72" placeholder="comment (required)" value={noteComment} onChange={(e) => setNoteComment(e.target.value)} aria-label="note comment" />
            <Select value={noteStatus} onValueChange={(v) => setNoteStatus(v as "open" | "resolved")}>
              <SelectTrigger className="h-8 w-[120px]" aria-label="note status"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="open">open</SelectItem>
                <SelectItem value="resolved">resolved</SelectItem>
              </SelectContent>
            </Select>
            <Button size="sm" onClick={addNote}>Pin note</Button>
            <Button size="sm" variant="ghost" onClick={() => setNoteDraft(null)}>Cancel</Button>
          </div>
        </div>
      ) : null}

      <div className="relative min-h-[320px] flex-1 overflow-hidden rounded-lg border border-zinc-800">
        <div ref={containerRef} className="absolute inset-0 z-0" aria-label="GEO OS map canvas" role="application" />
      </div>

      <Panel
        title="Layers, basemap and graticule"
        actions={
          <>
            <Button size="sm" variant="outline" onClick={() => setPrintOpen(true)}>Print layout</Button>
            <Button size="sm" variant="outline" disabled={!store.sketch.features.length} onClick={() => {
              downloadText(`geo-os-sketch-${Date.now()}.geojson`, JSON.stringify(store.sketch, null, 1));
            }}>
              Export sketch GeoJSON
            </Button>
            <Button size="sm" variant="ghost" disabled={!store.sketch.features.length} onClick={() => { useGeoOs.getState().clearSketch(); toast({ title: "Session sketch cleared" }); }}>
              Clear sketch
            </Button>
          </>
        }
      >
        <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
          <div className="min-h-[120px] max-h-56 overflow-y-auto pr-1 scrollbar-thin">
            {store.layers.length === 0 ? (
              <p className="text-sm text-zinc-500">No layers yet. Import a dataset in the Data app or add drawn features to the sketch.</p>
            ) : (
              <ul className="grid gap-2">
                {store.layers.map((l, i) => (
                  <li key={l.key} className="flex flex-wrap items-center gap-2 rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm">
                    <input type="checkbox" checked={l.visible} onChange={() => useGeoOs.getState().toggleVisible(l.key)} aria-label={`toggle layer ${l.name}`} className="accent-emerald-500" />
                    <span className="font-medium text-zinc-200">{l.name}</span>
                    <span className="text-xs text-zinc-500">{l.kind}{l.fc ? ` (${l.fc.features.length} features)` : ""}</span>
                    <input type="color" value={l.color} onChange={(e) => useGeoOs.getState().setColor(l.key, e.target.value)} aria-label={`color for ${l.name}`} className="h-6 w-8 cursor-pointer rounded border border-zinc-700 bg-transparent" />
                    <span className="text-xs text-zinc-500">draw order {i + 1}</span>
                    <Button size="sm" variant="ghost" onClick={() => useGeoOs.getState().moveLayer(l.key, "up")} aria-label={`raise layer ${l.name}`}>Up</Button>
                    <Button size="sm" variant="ghost" onClick={() => useGeoOs.getState().moveLayer(l.key, "down")} aria-label={`lower layer ${l.name}`}>Down</Button>
                    <Button size="sm" variant="outline" onClick={() => { const b = bboxOf(l.fc); if (b) useGeoOs.getState().requestFit(b); }} disabled={!l.fc}>Zoom to</Button>
                    <Button size="sm" variant="ghost" onClick={() => useGeoOs.getState().removeLayer(l.key)} aria-label={`remove layer ${l.name}`}>Remove</Button>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-2 text-xs text-zinc-500">
              Notes: {store.notes.length} pinned ({store.notes.filter((n) => n.status === "open").length} open). Notes render on the map and persist with the project when saved from the Projects app.
            </div>
          </div>
          <div className="grid content-start gap-3 text-sm">
            <div>
              <div className="mb-1 text-xs uppercase tracking-wider text-zinc-500">Basemap</div>
              <div className="flex gap-2">
                <Button size="sm" variant={store.basemap === "osm" && !store.useCustomTiles ? "default" : "outline"} onClick={() => useGeoOs.getState().setBasemap("osm")}>OSM</Button>
                <Button size="sm" variant={store.basemap === "satellite" && !store.useCustomTiles ? "default" : "outline"} onClick={() => useGeoOs.getState().setBasemap("satellite")}>Satellite</Button>
                <Button size="sm" variant={store.basemap === "topo" && !store.useCustomTiles ? "default" : "outline"} onClick={() => useGeoOs.getState().setBasemap("topo")}>Topo</Button>
              </div>
              <div className="mt-2 flex gap-2">
                <Input className="h-8 w-full" placeholder="custom XYZ template URL" value={customUrlDraft} onChange={(e) => setCustomUrlDraft(e.target.value)} aria-label="custom XYZ tile URL" />
                <Button size="sm" variant="outline" onClick={() => {
                  const u = customUrlDraft.trim();
                  if (!u.includes("{z}") || !u.includes("{x}") || !u.includes("{y}")) {
                    toast({ title: "XYZ template must contain {z} {x} {y}", variant: "destructive" });
                    return;
                  }
                  useGeoOs.getState().setCustomTileUrl(u);
                  useGeoOs.getState().setUseCustomTiles(true);
                  toast({ title: "Custom XYZ layer active" });
                }}>Apply</Button>
              </div>
            </div>
            <div>
              <div className="mb-1 flex items-center gap-2 text-xs uppercase tracking-wider text-zinc-500">
                <input id="graticule-toggle" type="checkbox" checked={store.graticuleOn} onChange={(e) => useGeoOs.getState().setGraticuleOn(e.target.checked)} className="accent-emerald-500" aria-label="toggle graticule" />
                <label htmlFor="graticule-toggle">Graticule</label>
              </div>
              {store.graticuleOn ? (
                <Select value={graticuleInterval} onValueChange={setGraticuleInterval}>
                  <SelectTrigger className="h-8 w-[140px]" aria-label="graticule interval"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="10">every 10 deg</SelectItem>
                    <SelectItem value="5">every 5 deg</SelectItem>
                    <SelectItem value="1">every 1 deg</SelectItem>
                  </SelectContent>
                </Select>
              ) : null}
            </div>
            <div className="text-xs text-zinc-500">
              Cursor: <span className="text-zinc-300">{cursorTxt}</span>
              <Button size="sm" variant="ghost" className="ml-2 h-6" onClick={async () => {
                const c = store.cursor;
                if (!c) return;
                const ok = await copyText(`${c.lat.toFixed(6)}, ${c.lon.toFixed(6)}`);
                toast({ title: ok ? "Coordinates copied" : "Clipboard blocked in this browser; value shown in readout", description: ok ? `${c.lat.toFixed(6)}, ${c.lon.toFixed(6)}` : undefined });
              }}>Copy</Button>
            </div>
          </div>
        </div>
      </Panel>

      <PrintSheet open={printOpen} onClose={() => setPrintOpen(false)} mapEl={containerRef.current} />
    </div>
  );
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function bboxOf(fc?: Fc): [number, number, number, number] | undefined {
  if (!fc || !fc.features.length) return undefined;
  let minLon = 180, minLat = 90, maxLon = -180, maxLat = -90;
  const walk = (c: unknown) => {
    if (Array.isArray(c) && typeof c[0] === "number" && typeof c[1] === "number") {
      minLon = Math.min(minLon, c[0] as number);
      maxLon = Math.max(maxLon, c[0] as number);
      minLat = Math.min(minLat, c[1] as number);
      maxLat = Math.max(maxLat, c[1] as number);
    } else if (Array.isArray(c)) c.forEach(walk);
  };
  for (const f of fc.features) walk(f.geometry?.coordinates);
  if (minLon > maxLon) return undefined;
  return [minLon, minLat, maxLon, maxLat];
}

export function classifyPoint(point: [number, number], fc: Fc): { name: string; props: Record<string, unknown> } | null {
  for (const f of fc.features) {
    if (f.geometry?.type === "Polygon" || f.geometry?.type === "MultiPolygon") {
      try {
        if (booleanPointInPolygon(point, f as never)) {
          const p = (f.properties ?? {}) as Record<string, unknown>;
          const name = String(p.name ?? p.NAME ?? p.title ?? "polygon");
          return { name, props: p };
        }
      } catch {
        // malformed polygon: skip it, never crash the readout
      }
    }
  }
  return null;
}
