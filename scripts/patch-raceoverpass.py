#!/usr/bin/env python3
"""Patch raceOverpass in the EC intel place route: surface verbatim Overpass
runtime errors from XML error documents instead of a JSON-parse wrapper."""
import sys

PATH = "/tmp/my-project/ec-source/src/app/api/intel/place/route.ts"
OLD = """  if (!r.ok) throw new Error(`${ep} HTTP ${r.status}`);
  const j = await r.json();
  return { ep, elements: (j.elements ?? []) as unknown[], remark: (j.remark as string) ?? undefined };"""
NEW = """  if (!r.ok) throw new Error(`${ep} HTTP ${r.status}`);
  // Overpass error documents (mirror backend outages, QL errors) come back as
  // XML even when out:json was requested; parsing that as JSON throws a
  // confusing "Unexpected token '<'" wrapper that hides the real cause. Read
  // the body ONCE as text (after a failed json() the body is consumed, so a
  // second read cannot work), then parse; on failure surface the verbatim
  // runtime error line from the XML body.
  const raw = await r.text();
  let j: { elements?: unknown[]; remark?: string };
  try {
    j = JSON.parse(raw) as { elements?: unknown[]; remark?: string };
  } catch {
    const m = raw.match(/runtime error[^<]*/);
    throw new Error(m ? `${ep}: ${m[0].trim()}` : `${ep}: non-JSON response (HTTP ${r.status})`);
  }
  return { ep, elements: (j.elements ?? []) as unknown[], remark: (j.remark as string) ?? undefined };"""

src = open(PATH).read()
if src.count(OLD) != 1:
    print(f"FATAL: expected exactly 1 occurrence, found {src.count(OLD)}")
    sys.exit(1)
open(PATH, "w").write(src.replace(OLD, NEW))
print("patched OK")
