#!/usr/bin/env python3
"""Phase 19 patch 3: extend scripts/verify-pwa4.mjs with the navigation
TTL policy unit checks and the paused beyond-TTL navigation refusal."""
import sys

PATH = '/tmp/my-project/ec-source/scripts/verify-pwa4.mjs'
with open(PATH, 'r', encoding='utf-8') as f:
    src = f.read()

# 1. unit block additions after the garbage-age unit check
old_unit = """check('unit: garbage age refuses (no number, no serve)',
 policy.lkgRefused(Number.NaN, pAlerts) === true && policy.lkgClassFor(Number.NaN, pAlerts) === 'old')"""
new_unit = old_unit + """

// v5: navigation TTL policies (same boundary discipline as the API policy)
const pNavSnap = policy.navPolicyFor('/s/abc123')
check('unit v5: /s/ snapshot nav policy is warn 1 d / hard 7 d',
 pNavSnap.warnSec === 86400 && pNavSnap.hardSec === 604800, JSON.stringify(pNavSnap))
const pNavGallery = policy.navPolicyFor('/gallery')
check('unit v5: /gallery nav policy is warn 1 h / hard 1 d',
 pNavGallery.warnSec === 3600 && pNavGallery.hardSec === 86400, JSON.stringify(pNavGallery))
const pNavJoin = policy.navPolicyFor('/join/tok')
check('unit v5: /join/ nav policy is warn 1 h / hard 6 h',
 pNavJoin.warnSec === 3600 && pNavJoin.hardSec === 21600, JSON.stringify(pNavJoin))
const pNavUnknown = policy.navPolicyFor('/anything-else')
check('unit v5: unknown nav path falls to the default nav policy',
 pNavUnknown.warnSec === 3600 && pNavUnknown.hardSec === 86400, JSON.stringify(pNavUnknown))
check('unit v5: nav refusal exactly at the hard boundary', policy.navRefused(86400, pNavGallery) === true)
check('unit v5: no nav refusal one second before the boundary', policy.navRefused(86399, pNavGallery) === false)
check('unit v5: garbage nav age refuses', policy.navRefused(Number.NaN, pNavGallery) === true)"""
if old_unit not in src:
    sys.exit('FAIL: unit anchor not found')
src = src.replace(old_unit, new_unit, 1)

# 2. integration block: insert a v5 nav refusal step between step 5 and step 6
old_step6 = """  // 6. resume: fresh answers and a fresh navigation carry no markers
  execSync(`kill -CONT ${pid}`)"""
new_step6 = """  // 5b. v5: beyond-TTL NAVIGATION refusal (same disclosed time-travel
  // fixture technique): the REAL stored /gallery page copy is re-put with an
  // X-EC-NAV-LKG-AT aged 2 days (past the /gallery hard TTL of 1 day); with
  // the server still paused a fresh navigation to /gallery must NOT serve
  // the stale page copy: the entry is refused, deleted, and the generic
  // cached shell serves instead (no marker, no false stored-copy claim)
  const agedNav = await page.evaluate(async () => {
   const c = await caches.open('ec-nav-lkg-v1')
   const keys = await c.keys()
   const k = keys.find((x) => new URL(x.url).pathname === '/gallery')
   if (!k) return { found: false }
   const hit = await c.match(k)
   const body = await hit.arrayBuffer()
   const headers = new Headers(hit.headers)
   headers.set('X-EC-NAV-LKG-AT', String(Date.now() - 2 * 86400 * 1000))
   await c.put(k, new Response(body, { status: hit.status, headers }))
   return { found: true }
  })
  check('5b fixture aged the stored /gallery nav copy to 2 days', agedNav.found === true, JSON.stringify(agedNav))
  const navPage2 = await context.newPage()
  const nav2Errors = []
  navPage2.on('pageerror', (e) => nav2Errors.push(String(e)))
  await navPage2.goto(BASE + '/gallery', { waitUntil: 'commit', timeout: 20000 }).catch((e) => {
   console.log(`goto note (nav refusal navigation): ${String(e).slice(0, 140)}`)
  })
  let nav2State = null
  for (let i = 0; i < 20; i++) {
   try {
    nav2State = await navPage2.evaluate(() => ({
     at: (window).__EC_NAV_LKG_AT || null,
     title: document.title,
    }))
   } catch (err) {
    nav2State = null
    console.log(`nav page2 evaluate note: ${String(err).slice(0, 140)}`)
    break
   }
   if (nav2State && nav2State.title) break
   await navPage2.waitForTimeout(1000).catch(() => {})
  }
  check('5b beyond-TTL nav copy NOT served (no marker on the document)',
   nav2State !== null && nav2State.at === null, JSON.stringify(nav2State))
  check('5b the generic cached shell served instead (app shell title)',
   nav2State !== null && nav2State.title.includes('EARTH COMMONS'), JSON.stringify(nav2State))
  const navDeleted = await page.evaluate(async () => {
   const c = await caches.open('ec-nav-lkg-v1')
   const keys = await c.keys()
   return !keys.some((x) => new URL(x.url).pathname === '/gallery')
  })
  check('5b refused nav entry was deleted from the store', navDeleted === true)
  await navPage2.close().catch(() => {})

  // 6. resume: fresh answers and a fresh navigation carry no markers
  execSync(`kill -CONT ${pid}`)"""
if old_step6 not in src:
    sys.exit('FAIL: step6 anchor not found')
src = src.replace(old_step6, new_step6, 1)

# 3. error aggregation includes nav2Errors
old_err = """const allErrors = pageErrors.concat(navErrors)"""
new_err = """const allErrors = pageErrors.concat(navErrors, nav2Errors)"""
if old_err not in src:
    sys.exit('FAIL: error aggregation anchor not found')
src = src.replace(old_err, new_err, 1)

with open(PATH, 'w', encoding='utf-8') as f:
    f.write(src)
print('OK: verify-pwa4.mjs extended with v5 nav TTL checks')
