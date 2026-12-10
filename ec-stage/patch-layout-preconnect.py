#!/usr/bin/env python3
"""Phase 18 patch 1: preconnect hints for the boot tile origin in layout.tsx."""
import sys

PATH = '/tmp/my-project/ec-source/src/app/layout.tsx'
with open(PATH, 'r', encoding='utf-8') as f:
    src = f.read()

old = """      <head>
        <link rel="sitemap" href="/sitemap.xml" type="application/xml" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>"""
new = """      <head>
        {/* Boot performance: the default view is the Atlas on the keyless OSM
            raster, so the first tile fetches hit the OSM tile hosts seconds
            after hydration. Warming DNS+TCP+TLS during document parse removes
            a measured ~300 ms of mobile connect time from the map's first
            tiles. Only origins the boot actually hits are hinted; key-backed
            tile hosts are deliberately NOT preconnected (they may be unused). */}
        <link rel="preconnect" href="https://a.tile.openstreetmap.org" crossorigin="" />
        <link rel="dns-prefetch" href="https://b.tile.openstreetmap.org" />
        <link rel="dns-prefetch" href="https://c.tile.openstreetmap.org" />
        <link rel="sitemap" href="/sitemap.xml" type="application/xml" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>"""
if old not in src:
    sys.exit('FAIL: layout head anchor not found')
src = src.replace(old, new, 1)
with open(PATH, 'w', encoding='utf-8') as f:
    f.write(src)
print('OK: layout.tsx preconnect hints added')
