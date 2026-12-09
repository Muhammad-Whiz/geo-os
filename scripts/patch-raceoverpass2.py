#!/usr/bin/env python3
"""Patch v2: replace the json()-first implementation (body consumed on parse
failure, text() re-read impossible) with text-first + JSON.parse."""
import sys

PATH = "/tmp/my-project/ec-source/src/app/api/intel/place/route.ts"
OLD = """  let j: { elements?: unknown[]; remark?: string };
  try {
    j = await r.json();
  } catch {
    const t = await r.text().catch(() => '');
    const m = t.match(/runtime error[^<]*/);
    throw new Error(m ? `${ep}: ${m[0].trim()}` : `${ep}: non-JSON response (HTTP ${r.status})`);
  }"""
NEW = """  const raw = await r.text();
  let j: { elements?: unknown[]; remark?: string };
  try {
    j = JSON.parse(raw) as { elements?: unknown[]; remark?: string };
  } catch {
    const m = raw.match(/runtime error[^<]*/);
    throw new Error(m ? `${ep}: ${m[0].trim()}` : `${ep}: non-JSON response (HTTP ${r.status})`);
  }"""

src = open(PATH).read()
if src.count(OLD) != 1:
    print(f"FATAL: expected exactly 1 occurrence, found {src.count(OLD)}")
    sys.exit(1)
open(PATH, "w").write(src.replace(OLD, NEW))
print("patched v2 OK")
