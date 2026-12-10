/* EARTH COMMONS service worker (v4, PWA v4).
 * Five honest jobs:
 * 1. Push (VAPID, Phase 5): receive web push messages and show a system
 *    notification; clicking one focuses the app (or opens the payload url).
 * 2. Offline shell (PWA v1): make the app openable with no network. Static
 *    build assets are cache-first (hashed filenames, safe to pin). A small
 *    honest fallback page is served when nothing was cached.
 * 3. API last-known-good (PWA v2): GETs to same-origin read APIs are tried
 *    against the network first; a successful answer is ALSO stored as that
 *    endpoint's last known good (LKG) copy. When the network is down and the
 *    app asks again, the stored copy is served WITH explicit X-EC-LKG /
 *    X-EC-LKG-AGE headers so the UI can (and does) label it as outdated in
 *    the page. This is an emergency layer, never a freshness lie: the stored
 *    copy is only reachable when the network itself fails, an error answer
 *    from a reachable server is passed through untouched (an outage must stay
 *    visible, not be masked by old data), auth/analytics/push endpoints are
 *    excluded, and every stale serve is loudly labeled.
 * 4. Background revalidation (PWA v3): a stale serve is never the end of the
 *    line. Three paths keep stored copies fresh once the network returns:
 *    (a) right after serving a stale copy the worker quietly retries that one
 *    request in the background with a longer timeout; (b) any page can ask
 *    the worker to revalidate specific stored endpoints with a message and
 *    gets one honest reply per endpoint (ok or fail); (c) a Background Sync
 *    registration (where the browser supports it) triggers a full sweep when
 *    connectivity is restored. A failed revalidation leaves the stored copy
 *    untouched, still old, still labeled; nothing is ever masked.
 * 5. Navigation last-known-good + freshness policies (PWA v4): successful
 *    HTML navigations are stored (capped, oldest-first) as labeled page
 *    copies; when the network fails a later navigation to the SAME url, the
 *    stored copy is served and its injected timestamp lets the page admit
 *    "you are reading a stored copy of this page". Per-endpoint freshness
 *    policies (public/sw-policy.js, shared with the tests) decide how old an
 *    emergency copy may be: past the warn window it is served with class
 *    "old" (X-EC-LKG-CLASS) so the UI labels it louder; past the hard TTL it
 *    is NOT served at all (deleted, honest failure), because for a
 *    time-sensitive feed a clear failure beats very old data.
 */
importScripts('/sw-policy.js')

const SHELL_CACHE = 'ec-shell-v1'
const API_CACHE = 'ec-api-lkg-v1'
const NAV_CACHE = 'ec-nav-lkg-v1'
const API_LKG_MAX_ENTRIES = 60
const NAV_LKG_MAX_ENTRIES = 20
const API_LKG_TIMEOUT_MS = 5000
// navigations get their own network-first timeout: a dead network must fail
// over to the stored page copy fast (OS-level TCP timeouts can take minutes
// on a silently dropped connection, which would leave the user on a spinner
// far longer than any honest "this page is a stored copy" answer)
const NAV_TIMEOUT_MS = 10000
// background revalidation gets a longer leash than the live path: a paused
// or flaky connection often needs more than 5 s to come back
const REVALIDATE_TIMEOUT_MS = 30000
// a sweep revalidates stored entries with this concurrency cap so one page
// request never opens dozens of sockets at once
const REVALIDATE_CONCURRENCY = 3
const SYNC_TAG = 'ec-lkg-revalidate'
// endpoints that must never be cached or served stale (auth sessions,
// analytics beacons, push subscription plumbing)
const API_EXCLUDE = ['/api/auth/', '/api/analytics/', '/api/push/']
// the navigation marker is injected before the closing body tag of a STORED
// copy only; live documents never carry it, so its presence is the honest
// signal that this document came from the navigation last-known-good store
const NAV_BODY_CLOSE_RE = /<\/body>/i

self.addEventListener('install', (event) => {
 // Precache the app shell during install so the very first visit can still
 // reopen offline (the initial navigation is never seen by the fetch handler,
 // because the worker activates only after that response was served).
 event.waitUntil(
  (async () => {
   const cache = await caches.open(SHELL_CACHE)
   await cache.add('/').catch(() => null)
  })(),
 )
 self.skipWaiting()
})

self.addEventListener('activate', (event) => {
 event.waitUntil(
  (async () => {
   const names = await caches.keys()
   const keep = new Set([SHELL_CACHE, API_CACHE, NAV_CACHE])
   await Promise.all(names.filter((n) => !keep.has(n)).map((n) => caches.delete(n)))
   await self.clients.claim()
  })()
 )
})

function isStaticAsset(url) {
 return (
  url.pathname.startsWith('/_next/static/') ||
  url.pathname.startsWith('/icons/') ||
  url.pathname === '/favicon.ico' ||
  url.pathname === '/favicon-32.png' ||
  url.pathname === '/logo.svg' ||
  url.pathname === '/manifest.webmanifest' ||
  url.pathname === '/maplibre-gl-worker.mjs'
 )
}

function isApiLkgCandidate(url) {
 if (!url.pathname.startsWith('/api/')) return false
 return !API_EXCLUDE.some((p) => url.pathname.startsWith(p))
}

// navigation fallback: honest, dependency-free, no emoji
function offlineFallback() {
 return new Response(
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>EARTH COMMONS: offline</title><style>body{background:#0b0f0b;color:#fbfaf7;font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0}main{max-width:36rem;padding:2rem}h1{font-size:1.25rem;font-weight:600}p{line-height:1.6;color:#a7b0a7}</style></head><body><main><h1>You are offline</h1><p>EARTH COMMONS could not reach the network and this page was not cached yet. Live feeds, sign-in and saving all need a connection. Reconnect and reload to continue.</p></main></body></html>',
  { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
 )
}

function offlineNotCached() {
 return new Response('', { status: 504, statusText: 'offline and not cached' })
}

// ---- API last-known-good helpers ------------------------------------------

// store the response as an explicit LKG copy: same body, same status, plus a
// timestamp header the serve-stale path reads to compute the honest age
async function putApiLkg(cache, request, response) {
 try {
  const body = await response.clone().arrayBuffer()
  const headers = new Headers(response.headers)
  headers.set('X-EC-LKG-AT', String(Date.now()))
  headers.set('X-EC-LKG', 'stored')
  // stored copies must never be confused with live answers by other caches
  headers.set('Cache-Control', 'no-store')
  const tagged = new Response(body, { status: response.status, headers })
  await cache.put(request, tagged)
  await evictApiLkg(cache)
 } catch (err) {
  // a tagging failure must never break the live answer path
 }
}

async function evictApiLkg(cache) {
 try {
  const keys = await cache.keys()
  if (keys.length <= API_LKG_MAX_ENTRIES) return
  const withTimes = await Promise.all(
   keys.map(async (k) => {
    const hit = await cache.match(k)
    const at = hit ? Number(hit.headers.get('X-EC-LKG-AT') || 0) : 0
    return { key: k, at }
   })
  )
  withTimes.sort((a, b) => a.at - b.at)
  const overflow = withTimes.length - API_LKG_MAX_ENTRIES
  for (let i = 0; i < overflow; i++) await cache.delete(withTimes[i].key)
 } catch (err) {
  // eviction is housekeeping, never load-bearing
 }
}

// ---- PWA v4 navigation last-known-good helpers -----------------------------

// store an HTML navigation as a labeled page copy: same body plus an injected
// one-line script the page reads to admit it is a stored copy, and a
// timestamp header for oldest-first eviction
async function putNavLkg(cache, request, response) {
 try {
  const ct = response.headers.get('content-type') || ''
  if (!ct.includes('text/html')) return
  const text = await response.clone().text()
  if (!NAV_BODY_CLOSE_RE.test(text)) return
  const at = Date.now()
  const tagged = text.replace(NAV_BODY_CLOSE_RE, (m) => `<script>window.__EC_NAV_LKG_AT=${at};</script>${m}`)
  const headers = new Headers(response.headers)
  headers.set('X-EC-NAV-LKG-AT', String(at))
  // stored copies must never be confused with live answers by other caches
  headers.set('Cache-Control', 'no-store')
  await cache.put(request, new Response(tagged, { status: response.status, headers }))
  await evictNavLkg(cache)
 } catch (err) {
  // a tagging failure must never break the live navigation path
 }
}

async function evictNavLkg(cache) {
 try {
  const keys = await cache.keys()
  if (keys.length <= NAV_LKG_MAX_ENTRIES) return
  const withTimes = await Promise.all(
   keys.map(async (k) => {
    const hit = await cache.match(k)
    const at = hit ? Number(hit.headers.get('X-EC-NAV-LKG-AT') || 0) : 0
    return { key: k, at }
   })
  )
  withTimes.sort((a, b) => a.at - b.at)
  const overflow = withTimes.length - NAV_LKG_MAX_ENTRIES
  for (let i = 0; i < overflow; i++) await cache.delete(withTimes[i].key)
 } catch (err) {
  // eviction is housekeeping, never load-bearing
 }
}

// serve the stored page copy for THIS url on a navigation failure; the
// injected marker inside the body is what the page will read and admit
async function serveNavLkg(request) {
 const cache = await caches.open(NAV_CACHE)
 const stored = await cache.match(request)
 if (!stored) return null
 return new Response(await stored.arrayBuffer(), { status: stored.status, headers: new Headers(stored.headers) })
}

// ---- PWA v3 background revalidation ---------------------------------------

// refresh one stored entry from the network; true only when a fresh ok answer
// replaced the stored copy, false leaves the old copy untouched
async function revalidateOne(cache, key) {
 try {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), REVALIDATE_TIMEOUT_MS)
  let res = null
  try {
   res = await fetch(key.url, { signal: ctrl.signal, cache: 'no-store' })
  } finally {
   clearTimeout(timer)
  }
  if (res && res.ok) {
   await putApiLkg(cache, key, res)
   return true
  }
  // a reachable server answering with an error must NOT overwrite the stored
  // good copy: the emergency layer keeps its last known good data
  return false
 } catch (err) {
  return false
 }
}

// revalidate the stored entries whose pathname is in paths (empty = all);
// returns one honest result per entry, concurrency-capped
async function sweepApiLkg(paths) {
 const cache = await caches.open(API_CACHE)
 const keys = await cache.keys()
 const targets = keys.filter((k) => {
  if (paths.length === 0) return true
  const p = new URL(k.url).pathname
  return paths.includes(p)
 })
 const results = []
 let index = 0
 async function worker() {
  while (index < targets.length) {
   const key = targets[index++]   // eslint-disable-line no-await-in-loop
   const ok = await revalidateOne(cache, key)   // eslint-disable-line no-await-in-loop
   results.push({ path: new URL(key.url).pathname, ok })
  }
 }
 const pool = []
 for (let i = 0; i < Math.min(REVALIDATE_CONCURRENCY, targets.length); i++) pool.push(worker())
 await Promise.all(pool)
 return results
}

async function broadcast(results) {
 const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
 for (const client of clients) {
  for (const r of results) client.postMessage({ type: 'ec-lkg-revalidated', path: r.path, ok: r.ok })
 }
}

// a page can ask the worker to revalidate specific stored endpoints (or all
// of them); every endpoint gets one honest ok or fail reply so pages can
// clear their stale labels only when the data truly refreshed
self.addEventListener('message', (event) => {
 const data = event.data
 if (!data || data.type !== 'ec-lkg-revalidate') return
 const paths = Array.isArray(data.paths) ? data.paths.filter((p) => typeof p === 'string') : []
 event.waitUntil(
  sweepApiLkg(paths)
   .then((results) => broadcast(results))
   .catch(() => null),
 )
})

// Background Sync (Chromium): when connectivity is restored after a failure,
// the browser wakes the worker for this tag and the full stored set is swept.
// Not every browser supports it; the page-level sweeper covers the rest.
self.addEventListener('sync', (event) => {
 if (event.tag !== SYNC_TAG) return
 event.waitUntil(
  sweepApiLkg([])
   .then((results) => broadcast(results))
   .catch(() => null),
 )
})

// serve the stored LKG copy with loud staleness headers; returns null when
// nothing was stored (the caller then lets the original network error surface)
// v4: the per-endpoint freshness policy decides whether the stored copy may
// serve at all (past the hard TTL it must not) and how the UI should label it
async function serveApiLkg(request) {
 const cache = await caches.open(API_CACHE)
 const stored = await cache.match(request)
 if (!stored) return null
 const at = Number(stored.headers.get('X-EC-LKG-AT') || 0)
 const ageSec = at ? Math.max(1, Math.round((Date.now() - at) / 1000)) : 0
 const policy = lkgPolicyFor(new URL(request.url).pathname)
 if (lkgRefused(ageSec, policy)) {
  // far past its useful freshness for a time-sensitive feed: the emergency
  // copy is deleted and the request fails honestly instead of serving it
  await cache.delete(request)
  return null
 }
 const headers = new Headers(stored.headers)
 headers.set('X-EC-LKG', '1')
 headers.set('X-EC-LKG-AGE', String(ageSec))
 headers.set('X-EC-LKG-CLASS', lkgClassFor(ageSec, policy))
 headers.set('X-EC-LKG-TTL-SECS', String(policy.hardSec))
 headers.delete('X-EC-LKG-AT')
 return new Response(await stored.arrayBuffer(), { status: stored.status, headers })
}

self.addEventListener('fetch', (event) => {
 const req = event.request
 if (req.method !== 'GET') return
 const url = new URL(req.url)
 if (url.origin !== self.location.origin) return // third-party tiles and terrain: network only
 if (url.pathname.startsWith('/_next/dev/')) return // Turbopack HMR in dev: network only
 if (req.headers.has('range')) return // byte-range media: network only

 try {
  if (req.mode === 'navigate') {
   // PWA v4: network first; every ok HTML navigation is stored as a labeled
   // page copy (capped, oldest-first). On a navigation failure the stored
   // copy of THIS url is served (its marker lets the page admit the fact);
   // without one, the generic cached shell; without that, the honest
   // fallback page.
   event.respondWith(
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
   )
   return
  }

  if (isStaticAsset(url)) {
   event.respondWith(
    (async () => {
     const cached = await caches.match(req)
     if (cached) return cached
     try {
      const res = await fetch(req)
      if (res && res.ok) {
       const cache = await caches.open(SHELL_CACHE)
       cache.put(req, res.clone())
      }
      return res
     } catch (err) {
      return offlineNotCached()
     }
    })(),
   )
   return
  }

  if (isApiLkgCandidate(url)) {
   // PWA v2: network first with a timeout, pass reachable-server answers
   // (including errors) through untouched, and only when the network itself
   // fails serve the labeled last known good copy (v4: the freshness policy
   // may refuse it entirely once it is past the endpoint's hard TTL)
   event.respondWith(
    (async () => {
     const ctrl = new AbortController()
     const timer = setTimeout(() => ctrl.abort(), API_LKG_TIMEOUT_MS)
     let res = null
     try {
      res = await fetch(req, { signal: ctrl.signal })
     } catch (err) {
      const stale = await serveApiLkg(req)
      if (stale) {
       // PWA v3: the stale answer must not be the end of the line. Quietly
       // retry this one request in the background with the longer timeout so
       // a short hiccup self-heals even if the page never asks again.
       event.waitUntil(
        (async () => {
         const cache = await caches.open(API_CACHE)
         const keys = await cache.keys(req)
         if (keys[0]) await revalidateOne(cache, keys[0])
        })(),
       )
       return stale
      }
      throw err // nothing stored (or the policy refused it): the caller sees the real network failure
     } finally {
      clearTimeout(timer)
     }
     if (res && res.ok) {
      const cache = await caches.open(API_CACHE)
      await putApiLkg(cache, req, res)
     }
     return res
    })(),
   )
   return
  }

  // other same-origin GETs (cesium assets and workers fetched at runtime):
  // stale-while-revalidate, safe because none of it carries a freshness claim
  event.respondWith(
   (async () => {
    const cache = await caches.open(SHELL_CACHE)
    const cached = await cache.match(req)
    const network = fetch(req)
     .then((r) => {
      if (r && r.ok) cache.put(req, r.clone())
      return r
     })
     .catch(() => null)
    event.waitUntil(network)
    return cached || (await network) || offlineNotCached()
   })(),
  )
 } catch (err) {
  // never let the handler break a request: fall back to default browser behavior
 }
})

self.addEventListener('push', (event) => {
 let data = { title: 'EARTH COMMONS alert', body: 'New hazard alert digest available.', url: '/' }
 try {
  if (event.data) {
   const parsed = event.data.json()
   data = { ...data, ...parsed }
  }
 } catch (err) {
  // payload was not JSON: fall back to the raw text so nothing is silently dropped
  if (event.data) data.body = event.data.text().slice(0, 300)
 }
 event.waitUntil(
  self.registration.showNotification(data.title, {
   body: data.body,
   icon: '/favicon-32.png',
   badge: '/favicon-32.png',
   tag: data.tag || 'earth-commons',
   data: { url: data.url || '/' },
  }),
 )
})

self.addEventListener('notificationclick', (event) => {
 event.notification.close()
 const url = (event.notification.data && event.notification.data.url) || '/'
 event.waitUntil(
  self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
   for (const client of clientList) {
    if ('focus' in client) return client.focus()
   }
   return self.clients.openWindow(url)
  }),
 )
})
