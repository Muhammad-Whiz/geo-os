#!/usr/bin/env python3
"""Patch /tmp/my-project/ec-source/public/sw.js: add NAV_TIMEOUT_MS fast-fail
to the navigation network-first path (PWA v4 product fix)."""
import sys

PATH = '/tmp/my-project/ec-source/public/sw.js'
with open(PATH, 'r', encoding='utf-8') as f:
    src = f.read()

old_const = """const API_LKG_TIMEOUT_MS = 5000
// background revalidation gets a longer leash than the live path: a paused
// or flaky connection often needs more than 5 s to come back"""
new_const = """const API_LKG_TIMEOUT_MS = 5000
// navigations get their own network-first timeout: a dead network must fail
// over to the stored page copy fast (OS-level TCP timeouts can take minutes
// on a silently dropped connection, which would leave the user on a spinner
// far longer than any honest "this page is a stored copy" answer)
const NAV_TIMEOUT_MS = 10000
// background revalidation gets a longer leash than the live path: a paused
// or flaky connection often needs more than 5 s to come back"""
if old_const not in src:
    sys.exit('FAIL: const anchor not found')
src = src.replace(old_const, new_const, 1)

old_nav = """   event.respondWith(
    (async () => {
     try {
      const res = await fetch(req)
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
new_nav = """   event.respondWith(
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
if old_nav not in src:
    sys.exit('FAIL: nav handler anchor not found')
src = src.replace(old_nav, new_nav, 1)

with open(PATH, 'w', encoding='utf-8') as f:
    f.write(src)
print('OK: sw.js patched with NAV_TIMEOUT_MS fast-fail')
