#!/usr/bin/env python3
"""Phase 18 patch 2: idle-warm the boot map chunks in page.tsx.

The default view (Atlas) is a dynamic chunk that dynamically imports
maplibre-gl at mount, so the first map paint waits for a sequential
waterfall: shell hydration -> atlas chunk -> maplibre chunk. Warming both
modules in the first idle slot lets those transfers run DURING the
hydration/idle window instead of strictly after it; the later dynamic
imports then resolve from the module cache. Idempotent: both calls are
plain dynamic imports whose errors are swallowed (warming is
best-effort, never load-bearing).
"""
import sys

PATH = '/tmp/my-project/ec-source/src/app/page.tsx'
with open(PATH, 'r', encoding='utf-8') as f:
    src = f.read()

# 1. add the warm helper right after the imports block (anchor: the IdleMount import)
anchor_import = "import { IdleMount } from '@/components/earth/idle-mount'"
warm_helper = anchor_import + """

// Boot performance (Phase 18): the default Atlas view is a dynamic chunk that
// itself dynamically imports maplibre-gl, so the first map paint sits behind
// a sequential chunk waterfall. Kicking both module loads in the first idle
// slot lets the transfers overlap the hydration tail instead of chaining
// after it; the real imports later resolve from the module cache. Errors are
// swallowed: warming is best-effort, never load-bearing.
function warmBootChunks() {
 try {
  if (typeof requestIdleCallback === 'function') {
   requestIdleCallback(() => {
    import('@/components/earth/atlas-view').catch(() => null)
    import('maplibre-gl').catch(() => null)
   }, { timeout: 1500 })
  } else {
   const t = window.setTimeout(() => {
    import('@/components/earth/atlas-view').catch(() => null)
    import('maplibre-gl').catch(() => null)
   }, 700)
   void t
  }
 } catch {
  // warming must never break boot
 }
}"""
if anchor_import not in src:
    sys.exit('FAIL: import anchor not found')
src = src.replace(anchor_import, warm_helper, 1)

# 2. call it once on mount: find the component's first useEffect and hook before it
# safer anchor: the component body start after `function Home()` or `export default function`
import re
m = re.search(r"(export default function \w+\(\) \{(?:.|\n)*?)\n( useEffect\()", src)
if not m:
    sys.exit('FAIL: component body anchor not found')
src = src[:m.end(1)] + "\n useEffect(() => {\n  warmBootChunks()\n }, [])" + src[m.end(1):]

with open(PATH, 'w', encoding='utf-8') as f:
    f.write(src)
print('OK: page.tsx idle chunk warm added')
