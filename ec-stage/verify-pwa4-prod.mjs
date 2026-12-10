/* PWA v4 prod verification (real Chromium against production).
 * Production cannot be SIGSTOP-paused, so the offline paths (stored page
 * copy serve, stale API serve, beyond-TTL refusal) stay dev-verified (27/27).
 * What IS verifiable on prod:
 * 1. the v4 worker is served and controlling the page (v4 markers incl the
 *    navigation store and the policy import);
 * 2. /sw-policy.js is served as executable classic JS (importScripts needs
 *    a JS content type);
 * 3. an online navigation to /gallery stores a TAGGED page copy in
 *    ec-nav-lkg-v1 (marker + timestamp header);
 * 4. an online read API stores an LKG copy and the v4 sweep still answers
 *    honestly ok=true with the timestamp moving forward (v3 regression);
 * 5. zero page errors.
 */
import { createRequire } from 'node:module'
const require = createRequire('/home/z/.npm-global/lib/node_modules/')
const { chromium } = require('playwright')

const BASE = 'https://earth-commons-ruby.vercel.app'
const EXEC = `${process.env.HOME}/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome`
let pass = 0
let fail = 0
function check(name, cond, detail = '') {
 if (cond) { pass++; console.log(`PASS ${name}${detail ? ' | ' + detail : ''}`) }
 else { fail++; console.log(`FAIL ${name}${detail ? ' | ' + detail : ''}`) }
}

const browser = await chromium.launch({ executablePath: EXEC, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const context = await browser.newContext({ viewport: { width: 412, height: 823 } })
const page = await context.newPage()
const pageErrors = []
page.on('pageerror', (e) => pageErrors.push(String(e)))

await page.goto(BASE + '/', { waitUntil: 'load', timeout: 90000 })
const controlled = await page
 .waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 45000 })
 .then(() => true)
 .catch(() => false)
if (!controlled) {
 await page.reload({ waitUntil: 'load' })
 await page
  .waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 45000 })
  .catch(() => {})
}
check('SW controls the page on prod', await page.evaluate(() => navigator.serviceWorker.controller !== null))

// 1. the served worker carries the v4 markers
const swHasV4 = await page.evaluate(async () => {
 const r = await fetch('/sw.js')
 const text = await r.text()
 return {
  navCache: text.includes("NAV_CACHE = 'ec-nav-lkg-v1'"),
  policyImport: text.includes("importScripts('/sw-policy.js')"),
  navTimeout: text.includes('NAV_TIMEOUT_MS'),
  ttlRefusal: text.includes('lkgRefused'),
  markerInject: text.includes('__EC_NAV_LKG_AT'),
  v3Sweep: text.includes('sweepApiLkg'),
 }
})
check('served sw.js contains the v4 navigation store', swHasV4.navCache === true, JSON.stringify(swHasV4))
check('served sw.js imports the shared policy module', swHasV4.policyImport === true)
check('served sw.js has the navigation fast-fail timeout', swHasV4.navTimeout === true)
check('served sw.js applies the beyond-TTL refusal', swHasV4.ttlRefusal === true)
check('served sw.js injects the stored-copy marker', swHasV4.markerInject === true)
check('served sw.js keeps the v3 sweep', swHasV4.v3Sweep === true)

// 2. /sw-policy.js served as executable JS (importScripts compatibility)
const policyServed = await page.evaluate(async () => {
 const r = await fetch('/sw-policy.js')
 const text = await r.text()
 return {
  status: r.status,
  ct: r.headers.get('content-type') || '',
  js: text.includes('lkgPolicyFor') && text.includes('lkgRefused'),
 }
})
check('/sw-policy.js served 200 with executable policy code',
 policyServed.status === 200 && policyServed.js === true && /javascript|ecmascript/i.test(policyServed.ct),
 JSON.stringify(policyServed))

// 3. online navigation to /gallery stores a tagged page copy
await page.goto(BASE + '/gallery', { waitUntil: 'load', timeout: 90000 })
await page.waitForTimeout(2000)
const navStored = await page.evaluate(async () => {
 const c = await caches.open('ec-nav-lkg-v1')
 const keys = await c.keys()
 const k = keys.find((x) => new URL(x.url).pathname === '/gallery')
 if (!k) return { stored: false, keys: keys.map((x) => new URL(x.url).pathname).slice(0, 8) }
 const hit = await c.match(k)
 const text = await hit.text()
 return { stored: true, tagged: text.includes('__EC_NAV_LKG_AT'), at: hit.headers.get('X-EC-NAV-LKG-AT') }
})
check('prod navigation stored a tagged /gallery page copy',
 navStored.stored === true && navStored.tagged === true && Number(navStored.at) > 0, JSON.stringify(navStored).slice(0, 300))

// 4. read API stores an LKG copy and the v4 sweep still revalidates honestly
let onlineFetch = null
for (let i = 0; i < 5; i++) {
 onlineFetch = await page.evaluate(async () => {
  try {
   const r = await fetch('/api/alerts/digest', { cache: 'no-store' })
   return { ok: r.ok, lkg: r.headers.get('X-EC-LKG') }
  } catch (e) {
   return { threw: true }
  }
 })
 if (onlineFetch.ok === true) break
 await page.waitForTimeout(3000)
}
check('online digest ok on prod', onlineFetch.ok === true, JSON.stringify(onlineFetch))
const readAt = () => page.evaluate(async () => {
 const c = await caches.open('ec-api-lkg-v1')
 const keys = await c.keys()
 const k = keys.find((x) => new URL(x.url).pathname === '/api/alerts/digest')
 if (!k) return null
 const hit = await c.match(k)
 return Number(hit.headers.get('X-EC-LKG-AT') || 0)
})
const at1 = await readAt()
check('LKG copy stored on prod with timestamp', typeof at1 === 'number' && at1 > 0, `at1=${at1}`)
await page.waitForTimeout(4000)
await page.evaluate(() => {
 navigator.serviceWorker.controller.postMessage({
  type: 'ec-lkg-revalidate', paths: ['/api/alerts/digest'],
 })
})
const sweep = await page
 .waitForFunction(() => new Promise((resolve) => {
  navigator.serviceWorker.addEventListener('message', function h(e) {
   if (e.data && e.data.type === 'ec-lkg-revalidated' && e.data.path === '/api/alerts/digest') {
    navigator.serviceWorker.removeEventListener('message', h)
    resolve({ ok: e.data.ok })
   }
  })
 }), null, { timeout: 45000 })
 .then((h) => h.jsonValue())
 .catch(() => null)
check('prod v4 sweep replies ok=true (v3 regression)', sweep !== null && sweep.ok === true, JSON.stringify(sweep))
const at2 = await readAt()
check('stored timestamp moved forward on prod', typeof at2 === 'number' && at2 > at1 + 3000, `at1=${at1} at2=${at2}`)

check('zero page errors on prod flow', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '))

console.log(`\nRESULT: ${pass} passed, ${fail} failed`)
await browser.close()
process.exit(fail > 0 ? 1 : 0)
