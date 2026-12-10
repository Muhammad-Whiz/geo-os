/* PWA v4 E2E verification (real Chromium, honest failure paths only).
 * Two layers:
 * UNIT: the freshness policy module (public/sw-policy.js) is required
 * directly and its decisions asserted at exact boundaries. This is the only
 * deterministic way to prove the beyond-TTL refusal (waiting hours in real
 * time is impossible in a sandbox run).
 * INTEGRATION (SIGSTOP fidelity, the documented strongest-fidelity method:
 * CDP offline emulation does NOT intercept service worker network fetches in
 * this Chromium build). Two pages:
 * - MAIN page, fully loaded ONLINE before the pause: API assertions run here
 *   exactly like the proven v3 suite (stale serve, class headers, refusal).
 * - NAV page: navigates to /gallery ONLINE (stored as a labeled page copy),
 *   then, while the server is paused, navigates again and must receive the
 *   STORED copy (injected marker present, real age, banner admits it).
 * Steps:
 * 1. MAIN: SW controls; a real digest fetch is stored (at1 recorded).
 * 2. NAV: /gallery online stores a tagged HTML copy in ec-nav-lkg-v1.
 * 3. pause: NAV page navigates /gallery again and the STORED page copy is
 *    served (marker, real age, banner row "stored page copy").
 * 4. MAIN: paused digest served stale with X-EC-LKG: 1, real age, class
 *    "fresh" and the policy TTL header.
 * 5. MAIN: beyond-TTL refusal (time-travel fixture, fully disclosed): the
 *    REAL stored digest bytes re-put with X-EC-LKG-AT aged 3 h (past the
 *    /api/alerts hard TTL of 2 h); the next digest fetch FAILS honestly and
 *    the entry is deleted.
 * 6. resume: fresh digest answers with no LKG header; a fresh navigation to
 *    / carries NO marker (live documents are never labeled).
 * 7. zero page errors throughout.
 */
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
const require = createRequire('/home/z/.npm-global/lib/node_modules/')
const { chromium } = require('playwright')

const BASE = 'http://localhost:3000'
const EXEC = `${process.env.HOME}/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome`
let pass = 0
let fail = 0
function check(name, cond, detail = '') {
 if (cond) { pass++; console.log(`PASS ${name}${detail ? ' | ' + detail : ''}`) }
 else { fail++; console.log(`FAIL ${name}${detail ? ' | ' + detail : ''}`) }
}

function serverPid() {
 try {
  const out = execSync('ss -tlnp | grep ":3000" | head -1').toString()
  const m = out.match(/pid=(\d+)/)
  return m ? Number(m[1]) : null
 } catch { return null }
}

// ---- UNIT: the policy module (same file the worker loads) -------------------
const policy = require('/tmp/my-project/ec-source/public/sw-policy.js')
check('unit: policy module loads with the api surface',
 typeof policy.lkgPolicyFor === 'function' &&
 typeof policy.lkgClassFor === 'function' &&
 typeof policy.lkgRefused === 'function' &&
 Array.isArray(policy.PWA_LKG_POLICY))

const pAlerts = policy.lkgPolicyFor('/api/alerts/digest')
check('unit: /api/alerts policy is warn 1800 / hard 7200',
 pAlerts.warnSec === 1800 && pAlerts.hardSec === 7200, JSON.stringify(pAlerts))
const pNews = policy.lkgPolicyFor('/api/news?mode=latest')
check('unit: /api/news policy is warn 3600 / hard 21600',
 pNews.warnSec === 3600 && pNews.hardSec === 21600, JSON.stringify(pNews))
const pDefault = policy.lkgPolicyFor('/api/something-else')
check('unit: unknown endpoint falls to the default policy',
 pDefault.warnSec === 43200 && pDefault.hardSec === 259200, JSON.stringify(pDefault))

check('unit: class fresh inside the warn window', policy.lkgClassFor(0, pAlerts) === 'fresh')
check('unit: class old exactly at the warn boundary', policy.lkgClassFor(1800, pAlerts) === 'old')
check('unit: refusal exactly at the hard boundary', policy.lkgRefused(7200, pAlerts) === true)
check('unit: no refusal one second before the hard boundary', policy.lkgRefused(7199, pAlerts) === false)
check('unit: garbage age refuses (no number, no serve)',
 policy.lkgRefused(Number.NaN, pAlerts) === true && policy.lkgClassFor(Number.NaN, pAlerts) === 'old')

// ---- INTEGRATION ------------------------------------------------------------
const browser = await chromium.launch({ executablePath: EXEC, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const context = await browser.newContext({ viewport: { width: 412, height: 823 } })
const page = await context.newPage()
const pageErrors = []
page.on('pageerror', (e) => pageErrors.push(String(e)))
page.on('crash', () => pageErrors.push('MAIN PAGE CRASH'))

// 1. MAIN page fully online
await page.goto(BASE + '/', { waitUntil: 'load', timeout: 60000 })
const controlled = await page
 .waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 30000 })
 .then(() => true)
 .catch(() => false)
if (!controlled) {
 await page.reload({ waitUntil: 'load' })
 await page
  .waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 30000 })
  .catch(() => {})
}
check('SW controls the page', await page.evaluate(() => navigator.serviceWorker.controller !== null))

let onlineFetch = null
for (let i = 0; i < 6; i++) {
 onlineFetch = await page.evaluate(async () => {
  try {
   const r = await fetch('/api/alerts/digest', { cache: 'no-store' })
   return { ok: r.ok, status: r.status }
  } catch (e) {
   return { threw: true }
  }
 })
 if (onlineFetch.ok === true) break
 await page.waitForTimeout(2500)
}
check('1 online digest ok and stored', onlineFetch.ok === true, JSON.stringify(onlineFetch))

// 2. NAV page: /gallery online stores a tagged page copy
const navPage = await context.newPage()
const navErrors = []
navPage.on('pageerror', (e) => navErrors.push(String(e)))
navPage.on('crash', () => navErrors.push('NAV PAGE CRASH'))
await navPage.goto(BASE + '/gallery', { waitUntil: 'load', timeout: 60000 })
await navPage.waitForTimeout(1500)
const navStored = await navPage.evaluate(async () => {
 const c = await caches.open('ec-nav-lkg-v1')
 const keys = await c.keys()
 const k = keys.find((x) => new URL(x.url).pathname === '/gallery')
 if (!k) return { stored: false, keys: keys.map((x) => new URL(x.url).pathname).slice(0, 8) }
 const hit = await c.match(k)
 const text = await hit.text()
 return {
  stored: true,
  tagged: text.includes('__EC_NAV_LKG_AT'),
  atHeader: hit.headers.get('X-EC-NAV-LKG-AT'),
 }
})
check('2 /gallery stored in the navigation LKG cache', navStored.stored === true, JSON.stringify(navStored).slice(0, 300))
check('2 stored /gallery html carries the injected marker', navStored.tagged === true && Number(navStored.atHeader) > 0,
 `atHeader=${navStored.atHeader}`)
const navAtStored = Number(navStored.atHeader)

const pid = serverPid()
check('found dev server pid to pause', pid !== null, `pid=${pid}`)
try {
 if (pid) {
  execSync(`kill -STOP ${pid}`)
  await page.waitForTimeout(500)

  // 3. NAV page, paused: the stored page copy of /gallery is served
  // waitUntil commit: the stored document arrives immediately from the
  // worker cache; on a paused server dev subresources can hang, so waiting
  // for the full load event would stall the harness, not the product
  await navPage.goto(BASE + '/gallery', { waitUntil: 'commit', timeout: 20000 }).catch((e) => {
   console.log(`goto note (paused navigation): ${String(e).slice(0, 140)}`)
  })
  let navServed = null
  let navPageAlive = true
  for (let i = 0; i < 30 && navPageAlive; i++) {
   try {
    navServed = await navPage.evaluate(() => ({
     at: (window).__EC_NAV_LKG_AT || null,
     banner: (document.querySelector('[role="status"][aria-live="polite"]') || {}).textContent || '',
    }))
   } catch (err) {
    navPageAlive = false
    navServed = null
    console.log(`nav page evaluate note: ${String(err).slice(0, 140)}`)
    break
   }
   if (navServed && navServed.at && navServed.banner && navServed.banner.includes('stored page copy')) break
   await navPage.waitForTimeout(1000).catch(() => { navPageAlive = false })
  }
  check('3 paused navigation served the STORED page copy (marker present)',
   navServed !== null && typeof navServed.at === 'number' && navServed.at === navAtStored,
   JSON.stringify(navServed).slice(0, 300))
  const navAge = navServed && navServed.at ? Math.round((Date.now() - navServed.at) / 1000) : -1
  check('3 stored page copy age is real (>= 5 s)', navAge >= 5, `age=${navAge}s`)
  check('3 banner admits the stored page copy',
   navServed !== null && navServed.banner.includes('stored page copy') &&
   navServed.banner.includes('last known good cache'),
   navServed ? navServed.banner.trim().replace(/\s+/g, ' ').slice(0, 220) : 'no banner')
  await navPage.close()

  // 4. MAIN page, paused: stale API serve carries the v4 class headers
  const staleApi = await page.evaluate(async () => {
   try {
    const r = await fetch('/api/alerts/digest', { cache: 'no-store' })
    return {
     lkg: r.headers.get('X-EC-LKG'),
     age: r.headers.get('X-EC-LKG-AGE'),
     cls: r.headers.get('X-EC-LKG-CLASS'),
     ttl: r.headers.get('X-EC-LKG-TTL-SECS'),
    }
   } catch (e) {
    return { threw: String(e) }
   }
  })
  check('4 paused digest served with X-EC-LKG: 1', staleApi.lkg === '1', JSON.stringify(staleApi))
  check('4 class header says fresh (seconds old, policy warn 1800)', staleApi.cls === 'fresh', `cls=${staleApi.cls}`)
  check('4 TTL header carries the /api/alerts hard policy', staleApi.ttl === '7200', `ttl=${staleApi.ttl}`)
  check('4 age is a real number >= 1 s', Number(staleApi.age) >= 1, `age=${staleApi.age}`)

  // 5. beyond-TTL refusal: re-put the REAL stored bytes with a 3 h timestamp
  // (time-travel fixture, disclosed in the suite header; the body is the
  // genuine digest answer, only the stored-at header is aged)
  const aged = await page.evaluate(async () => {
   const c = await caches.open('ec-api-lkg-v1')
   const keys = await c.keys()
   const k = keys.find((x) => new URL(x.url).pathname === '/api/alerts/digest')
   if (!k) return { found: false }
   const hit = await c.match(k)
   const body = await hit.arrayBuffer()
   const headers = new Headers(hit.headers)
   headers.set('X-EC-LKG-AT', String(Date.now() - 3 * 3600 * 1000))
   await c.put(k, new Response(body, { status: hit.status, headers }))
   return { found: true, agedTo: headers.get('X-EC-LKG-AT') }
  })
  check('5 fixture aged the stored digest to 3 h', aged.found === true && Number(aged.agedTo) > 0, JSON.stringify(aged))
  const refused = await page.evaluate(async () => {
   try {
    const r = await fetch('/api/alerts/digest', { cache: 'no-store' })
    return { served: true, lkg: r.headers.get('X-EC-LKG'), status: r.status }
   } catch (e) {
    return { threw: true }
   }
  })
  check('5 beyond-TTL copy is REFUSED (honest failure, not served)', refused.threw === true, JSON.stringify(refused))
  const deleted = await page.evaluate(async () => {
   const c = await caches.open('ec-api-lkg-v1')
   const keys = await c.keys()
   return !keys.some((x) => new URL(x.url).pathname === '/api/alerts/digest')
  })
  check('5 refused entry was deleted from the store', deleted === true)

  // 6. resume: fresh answers and a fresh navigation carry no markers
  execSync(`kill -CONT ${pid}`)
  await page.waitForTimeout(800)
  let fresh = null
  for (let i = 0; i < 5; i++) {
   fresh = await page.evaluate(async () => {
    try {
     const r = await fetch('/api/alerts/digest', { cache: 'no-store' })
     return { ok: r.ok, lkg: r.headers.get('X-EC-LKG') }
    } catch (e) {
     return { threw: true }
    }
   })
   if (fresh.ok === true) break
   await page.waitForTimeout(2000)
  }
  check('6 resumed digest answers fresh with no LKG header', fresh.ok === true && fresh.lkg === null, JSON.stringify(fresh))
  await page.goto(BASE + '/', { waitUntil: 'load', timeout: 60000 })
  await page.waitForTimeout(1200)
  const freshNav = await page.evaluate(() => ({ at: (window).__EC_NAV_LKG_AT || null }))
  check('6 fresh live navigation carries NO stored-copy marker', freshNav.at === null, JSON.stringify(freshNav))
 } else {
  check('found dev server pid to pause', false, 'no pid: integration phase skipped')
 }
} finally {
 try { if (pid) execSync(`kill -CONT ${pid}`) } catch {}
}

const allErrors = pageErrors.concat(navErrors)
check('zero page errors during the whole flow', allErrors.length === 0, allErrors.slice(0, 3).join(' | '))

console.log(`\nRESULT: ${pass} passed, ${fail} failed`)
await browser.close()
process.exit(fail > 0 ? 1 : 0)
