"use client";

// GEO OS Search app: forward and reverse geocoding over the keyless public
// OpenStreetMap Nominatim API. Every result comes from the live API; zero
// results and verbatim upstream errors are shown honestly, never mocked.
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useGeoOs } from "./store";
import { copyText, Panel } from "./shared-ui";

type GeocodeAddress = Record<string, string>;

type GeocodeResult = {
  placeId: number;
  displayName: string;
  shortName: string;
  lat: number;
  lon: number;
  type: string;
  class: string;
  importance: number;
  bbox: [number, number, number, number]; // west, south, east, north
  address: GeocodeAddress;
};

type ReverseResult = {
  displayName: string;
  address: GeocodeAddress;
  lat: number;
  lon: number;
};

type GeocodeResponse = {
  results?: GeocodeResult[];
  error?: string;
  cached?: boolean;
};

type ReverseResponse = {
  results?: ReverseResult[];
  error?: string;
};

const QUICK_PLACES = ["Karachi", "Berlin", "Tokyo", "Rotterdam"] as const;
const LIMIT_OPTIONS = ["5", "10", "15", "25", "50"] as const;

function importancePct(v: number): number {
  // Nominatim importance is roughly 0..1; clamp for display
  return Math.max(2, Math.min(100, Math.round(v * 100)));
}

function addressSummary(addr: GeocodeAddress): string {
  const parts = [addr.road, addr.house_number, addr.city ?? addr.town ?? addr.village ?? addr.municipality, addr.postcode, addr.state, addr.country];
  return parts.filter((p) => typeof p === "string" && p.length > 0).join(", ");
}

export function SearchApp() {
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState("10");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<GeocodeResult[] | null>(null);
  const [resultsCached, setResultsCached] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [revLat, setRevLat] = useState("");
  const [revLon, setRevLon] = useState("");
  const [revBusy, setRevBusy] = useState(false);
  const [revResult, setRevResult] = useState<ReverseResult | null>(null);
  const [revError, setRevError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function runSearch() {
    setSearching(true);
    setError(null);
    setResultsCached(false);
    try {
      const res = await fetch(`/api/geoos/geocode?q=${encodeURIComponent(q.trim())}&limit=${encodeURIComponent(limit)}`);
      const body = (await res.json()) as GeocodeResponse;
      if (!res.ok) {
        // verbatim error from the API (400 validation, 429 rate limit, 502 upstream)
        setResults(null);
        setError(body.error ?? `HTTP ${res.status}`);
        return;
      }
      setResults(body.results ?? []);
      setResultsCached(Boolean(body.cached));
    } catch (e) {
      setResults(null);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSearching(false);
    }
  }

  function jumpOnMap(r: GeocodeResult) {
    useGeoOs.getState().requestJump(r.lat, r.lon, 14);
    useGeoOs.getState().setApp("map");
  }

  function fitBbox(r: GeocodeResult) {
    useGeoOs.getState().requestFit(r.bbox);
    useGeoOs.getState().setApp("map");
  }

  async function runReverse() {
    setRevBusy(true);
    setRevError(null);
    setRevResult(null);
    setCopied(false);
    try {
      const res = await fetch(`/api/geoos/geocode?reverse=1&lat=${encodeURIComponent(revLat.trim())}&lon=${encodeURIComponent(revLon.trim())}`);
      const body = (await res.json()) as ReverseResponse;
      if (!res.ok) {
        setRevError(body.error ?? `HTTP ${res.status}`);
        return;
      }
      const first = body.results?.[0];
      if (!first) {
        setRevError("Nominatim returned no address for these coordinates.");
        return;
      }
      setRevResult(first);
    } catch (e) {
      setRevError(e instanceof Error ? e.message : String(e));
    } finally {
      setRevBusy(false);
    }
  }

  async function copyCoords() {
    if (!revResult) return;
    const ok = await copyText(`${revResult.lat}, ${revResult.lon}`);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  return (
    <div className="grid gap-4">
      <Panel title="Place search (OpenStreetMap Nominatim)">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            className="h-9 min-w-0 flex-1 basis-52"
            placeholder="Search places, addresses, landmarks"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") runSearch();
            }}
            aria-label="search query"
          />
          <Select value={limit} onValueChange={(v) => setLimit(v)}>
            <SelectTrigger className="h-9 w-[7.5rem]" aria-label="result limit">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LIMIT_OPTIONS.map((n) => (
                <SelectItem key={n} value={n}>
                  {n} results
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button size="sm" onClick={runSearch} disabled={searching} aria-label="run search">
            {searching ? "Searching..." : "Search"}
          </Button>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-xs text-zinc-500">Quick:</span>
          {QUICK_PLACES.map((p) => (
            <button
              key={p}
              type="button"
              aria-label={`fill query with ${p}`}
              className="rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-300 transition-colors hover:border-emerald-700 hover:text-emerald-300"
              onClick={() => setQ(p)}
            >
              {p}
            </button>
          ))}
        </div>

        {error ? (
          <div role="alert" className="mt-3 rounded-md border border-red-900 bg-red-950/40 px-3 py-2 text-xs leading-relaxed text-red-300">
            <span className="font-semibold">Error: </span>
            {error}
          </div>
        ) : null}

        {results === null && !error && !searching ? (
          <p className="mt-3 text-sm text-zinc-500">
            Enter a query above (or pick a quick place) and press Search. Results come live from the public OpenStreetMap Nominatim API; nothing is mocked.
          </p>
        ) : null}

        {results !== null && !error ? (
          results.length === 0 ? (
            <p className="mt-3 text-sm text-zinc-500">
              Nominatim returned no matches for this query. Zero results is a valid outcome, not a failure; try a different spelling or add a city or country.
            </p>
          ) : (
            <>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                <span>
                  {results.length} result{results.length === 1 ? "" : "s"} from Nominatim
                </span>
                {resultsCached ? (
                  <Badge variant="outline" className="border-zinc-700 bg-zinc-800/60 text-zinc-400">
                    cached
                  </Badge>
                ) : null}
              </div>
              <ul className="mt-2 grid max-h-96 gap-2 overflow-y-auto pr-1 scrollbar-thin">
                {results.map((r) => (
                  <li key={`${r.placeId}-${r.lat}-${r.lon}`} className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 flex-1 truncate font-semibold text-zinc-100">{r.shortName}</span>
                      <Badge variant="outline" className="border-zinc-700 bg-zinc-800/60 text-[11px] font-normal text-zinc-400">
                        {r.class}/{r.type}
                      </Badge>
                    </div>
                    <div className="mt-0.5 line-clamp-2 text-xs leading-snug text-zinc-400">{r.displayName}</div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                      <span className="font-mono text-zinc-300">
                        {r.lat.toFixed(5)}, {r.lon.toFixed(5)}
                      </span>
                      <span className="flex items-center gap-1.5 text-zinc-500">
                        importance
                        <span className="inline-block h-1.5 w-16 overflow-hidden rounded-full bg-zinc-800" aria-hidden="true">
                          <span className="block h-full bg-emerald-500" style={{ width: `${importancePct(r.importance)}%` }} />
                        </span>
                        {r.importance.toFixed(3)}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" aria-label={`jump on map: ${r.shortName}`} onClick={() => jumpOnMap(r)}>
                        Jump on map
                      </Button>
                      <Button size="sm" variant="ghost" aria-label={`fit bbox on map: ${r.shortName}`} onClick={() => fitBbox(r)}>
                        Fit bbox
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )
        ) : null}
      </Panel>

      <Panel title="Reverse geocode (coordinates to address)">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            className="h-9 w-32"
            inputMode="decimal"
            placeholder="lat"
            value={revLat}
            onChange={(e) => setRevLat(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") runReverse();
            }}
            aria-label="latitude"
          />
          <Input
            className="h-9 w-32"
            inputMode="decimal"
            placeholder="lon"
            value={revLon}
            onChange={(e) => setRevLon(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") runReverse();
            }}
            aria-label="longitude"
          />
          <Button size="sm" onClick={runReverse} disabled={revBusy} aria-label="reverse geocode lookup">
            {revBusy ? "Looking up..." : "Lookup"}
          </Button>
          {revResult ? (
            <Button size="sm" variant="outline" onClick={copyCoords} aria-label="copy coordinates">
              {copied ? "Copied" : "Copy coords"}
            </Button>
          ) : null}
        </div>

        {revError ? (
          <div role="alert" className="mt-3 rounded-md border border-red-900 bg-red-950/40 px-3 py-2 text-xs leading-relaxed text-red-300">
            <span className="font-semibold">Error: </span>
            {revError}
          </div>
        ) : null}

        {revResult ? (
          <div className="mt-3 rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2">
            <div className="text-sm leading-snug text-zinc-100">{revResult.displayName}</div>
            <div className="mt-1 line-clamp-2 text-xs text-zinc-500">{addressSummary(revResult.address)}</div>
            <div className="mt-1.5 font-mono text-xs text-zinc-300">
              {revResult.lat.toFixed(6)}, {revResult.lon.toFixed(6)}
            </div>
          </div>
        ) : (
          <p className="mt-2 text-xs text-zinc-500">Example: 52.5163, 13.3777 resolves near the Brandenburg Gate in Berlin.</p>
        )}
      </Panel>

      <p className="text-xs text-zinc-500">
        Search by OpenStreetMap Nominatim.{" "}
        <a
          className="underline decoration-zinc-700 underline-offset-2 hover:text-zinc-300"
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
          aria-label="OpenStreetMap copyright and attribution"
        >
          (c) OpenStreetMap contributors, ODbL
        </a>
        . Public keyless endpoint with in-memory caching and per-IP rate limiting; heavy use should move to a self-hosted Nominatim instance.
      </p>
    </div>
  );
}
