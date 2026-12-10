#!/usr/bin/env python3
"""Patch v2: restructure the sw.js navigation branch so the network failure
fallback lives in the SAME try/catch as the fetch (an abort thrown by the
first try must not escape and reject respondWith)."""
import sys

PATH = '/tmp/my-project/ec-source/public/sw.js'
with open(PATH, 'r', encoding='utf-8') as f:
    src = f.read()

old = """   event.respondWith(
    (async () => {
     const ctrl = new AbortController()
     const timer = setTimeout(() => ctrl.abort(), NAV_TIMEOUT_MS)
     let res = null
     try {
      res = await fetch(req, { signal: ctrl.signal })
     } finally {
      clearTimeout(timer)
     }
     try {
      if (res && res.ok) {
       const cache = await caches.open(NAV_CACHE)
       await putNavLkg(cache, req, res)
      }
      return res
     } catch (err) {
      const stored = await serveNavLkg(req)
      if (stored) return stored
      const shell = await caches.match('/')
      if (shell) return shell
      return offlineFallback()
     }
    })(),
   )"""
new = """   event.respondWith(
    (async () => {
     const ctrl = new AbortController()
     const timer = setTimeout(() => ctrl.abort(), NAV_TIMEOUT_MS)
     let res = null
     try {
      res = await fetch(req, { signal: ctrl.signal })
     } catch (err) {
      clearTimeout(timer)
      const stored = await serveNavLkg(req)
      if (stored) return stored
      const shell = await caches.match('/')
      if (shell) return shell
      return offlineFallback()
     } finally {
      clearTimeout(timer)
     }
     if (res && res.ok) {
      const cache = await caches.open(NAV_CACHE)
      await putNavLkg(cache, req, res)
     }
     return res
    })(),
   )"""
if old not in src:
    sys.exit('FAIL: nav handler anchor not found')
src = src.replace(old, new, 1)
with open(PATH, 'w', encoding='utf-8') as f:
    f.write(src)
print('OK: navigation branch restructured (fallback inside the fetch try/catch)')
