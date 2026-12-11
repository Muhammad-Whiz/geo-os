"use client";

import { useEffect, useRef, useState } from "react";
import { Map as MapLibreMap, type ErrorEvent as MapLibreErrorEvent } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { FeatureCollection, Geometry } from "geojson";

// GEO-OS shared canvas, first cut (Phase 1). Keyless: OpenStreetMap raster
// tiles under the ODbL attribution, Natural Earth vector context in the public
// domain. The canvas never invents data: if a sample layer fails to load the
// error is shown on the tile, not hidden.

type CanvasStatus = "loading" | "ready" | "error";

export function OsMapCanvas() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [status, setStatus] = useState<CanvasStatus>("loading");
  const [statusText, setStatusText] = useState("initializing canvas");

  useEffect(() => {
    let cancelled = false;

    async function boot() {
      try {
        const [countries, places] = await Promise.all([
          fetch("/data/ne_110m_countries.geojson").then((r) => {
            if (!r.ok) throw new Error(`countries layer HTTP ${r.status}`);
            return r.json() as Promise<FeatureCollection<Geometry>>;
          }),
          fetch("/data/ne_110m_populated_places.geojson").then((r) => {
            if (!r.ok) throw new Error(`populated places layer HTTP ${r.status}`);
            return r.json() as Promise<FeatureCollection<Geometry>>;
          }),
        ]);
        if (cancelled) return;

        const map = new MapLibreMap({
          container: containerRef.current as HTMLDivElement,
          style: {
            version: 8,
            sources: {
              osm: {
                type: "raster",
                tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
                tileSize: 256,
                attribution:
                  '(c) <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors. Vector context: Natural Earth (public domain).',
              },
            },
            layers: [{ id: "osm-base", type: "raster", source: "osm" }],
          },
          center: [40, 25],
          zoom: 1.6,
        });
        mapRef.current = map;

        map.on("load", () => {
          map.addSource("geo-os-countries", { type: "geojson", data: countries });
          map.addLayer({
            id: "countries-outline",
            type: "line",
            source: "geo-os-countries",
            paint: { "line-color": "#34d399", "line-opacity": 0.55, "line-width": 0.8 },
          });
          map.addSource("geo-os-places", { type: "geojson", data: places });
          map.addLayer({
            id: "places-circle",
            type: "circle",
            source: "geo-os-places",
            paint: {
              "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 2.5, 6, 7],
              "circle-color": "#fbbf24",
              "circle-opacity": 0.85,
              "circle-stroke-color": "#070b08",
              "circle-stroke-width": 0.8,
            },
          });
          if (!cancelled) {
            setStatus("ready");
            setStatusText("canvas ready: OpenStreetMap raster + Natural Earth context");
          }
        });
        map.on("error", (e: MapLibreErrorEvent) => {
          if (!cancelled) {
            setStatus("error");
            setStatusText(`canvas error: ${e.error?.message ?? "unknown map error"}`);
          }
        });
      } catch (err) {
        if (!cancelled) {
          setStatus("error");
          setStatusText(err instanceof Error ? err.message : String(err));
        }
      }
    }

    boot();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  return (
    <div className="relative h-[420px] w-full overflow-hidden rounded-lg border border-emerald-900/60 bg-[#0a100b]">
      <div ref={containerRef} className="absolute inset-0" />
      <div className="pointer-events-none absolute left-3 top-3 z-10 rounded-md border border-emerald-900/60 bg-[#070b08]/90 px-3 py-1.5 text-xs">
        {status === "ready" ? (
          <span className="text-emerald-300">{statusText}</span>
        ) : status === "loading" ? (
          <span className="text-amber-300">{statusText}</span>
        ) : (
          <span className="text-red-300">{statusText}</span>
        )}
      </div>
    </div>
  );
}
