"use client";

// GEO OS shared UI primitives and geo formatting helpers.

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { FeatureStatus } from "./types";

export function StatusBadge({ status, className }: { status: FeatureStatus; className?: string }) {
  if (status === "live") {
    return (
      <Badge className={cn("bg-emerald-600/20 text-emerald-300 border-emerald-700 hover:bg-emerald-600/30", className)} variant="outline">
        LIVE
      </Badge>
    );
  }
  if (status === "partial") {
    return (
      <Badge className={cn("bg-amber-600/20 text-amber-300 border-amber-700 hover:bg-amber-600/30", className)} variant="outline">
        PARTIAL
      </Badge>
    );
  }
  return (
    <Badge className={cn("bg-zinc-700/40 text-zinc-400 border-zinc-600 hover:bg-zinc-700/60", className)} variant="outline">
      PLANNED
    </Badge>
  );
}

export function fmtNumber(v: number, digits = 2): string {
  return v.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: v === 0 ? 0 : digits });
}

export function toDms(value: number, isLat: boolean): string {
  const hemi = isLat ? (value >= 0 ? "N" : "S") : value >= 0 ? "E" : "W";
  const abs = Math.abs(value);
  const deg = Math.floor(abs);
  const minFloat = (abs - deg) * 60;
  const min = Math.floor(minFloat);
  const sec = ((minFloat - min) * 60).toFixed(2);
  return `${deg}° ${String(min).padStart(2, "0")}′ ${sec.padStart(5, "0")}″ ${hemi}`;
}

export function bearingLabel(deg: number): string {
  const dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  const norm = ((deg % 360) + 360) % 360;
  return `${norm.toFixed(1)}° ${dirs[Math.round(norm / 22.5) % 16]}`;
}

export function formatDistance(meters: number, unit: "m" | "km" | "ft" | "mi"): string {
  if (unit === "m") return `${fmtNumber(meters, 1)} m`;
  if (unit === "km") return `${fmtNumber(meters / 1000, 3)} km`;
  if (unit === "ft") return `${fmtNumber(meters * 3.28084, 1)} ft`;
  return `${fmtNumber(meters / 1609.344, 3)} mi`;
}

export function formatArea(m2: number, unit: "m" | "km" | "ft" | "mi"): string {
  if (unit === "m") return `${fmtNumber(m2, 1)} m²`;
  if (unit === "km") return `${fmtNumber(m2 / 1e6, 4)} km²`;
  if (unit === "ft") return `${fmtNumber(m2 * 10.7639, 1)} ft²`;
  return `${fmtNumber(m2 / 2589988.11, 4)} mi²`;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to legacy path
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function downloadText(filename: string, text: string, mime = "application/json") {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function Panel({ title, children, actions, className }: { title: string; children: React.ReactNode; actions?: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-lg border border-zinc-800 bg-zinc-900/60", className)} aria-label={title}>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b border-zinc-800 px-3 py-2.5 sm:px-4">
        <h2 className="min-w-0 text-sm font-semibold tracking-wide text-zinc-200 break-words">{title}</h2>
        {actions ? <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      <div className="p-3 sm:p-4">{children}</div>
    </section>
  );
}

export function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3" aria-label={`${label}: ${String(value)}`}>
      <div className="text-xs uppercase tracking-wider text-zinc-500">{label}</div>
      <div className="mt-1 text-xl font-semibold text-zinc-100">{value}</div>
      {sub ? <div className="mt-0.5 text-xs text-zinc-500">{sub}</div> : null}
    </div>
  );
}
