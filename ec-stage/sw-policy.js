/*
 * EARTH COMMONS PWA v4 freshness policy (single source of truth).
 * Loaded by public/sw.js via importScripts (classic worker context) and
 * required directly by scripts/verify-pwa4.mjs (unit tests), so the worker
 * and the tests can never drift apart on the policy numbers.
 *
 * The last-known-good (LKG) layer is an EMERGENCY layer: a stored copy is
 * served ONLY when the network itself fails. v4 adds per-endpoint freshness
 * policies so an emergency copy cannot serve time-sensitive data forever:
 * - warnSec: stored copies older than this are served with the honest class
 *   "old" in the X-EC-LKG-CLASS header (the UI labels the row).
 * - hardSec: stored copies older than this are NOT served at all. The entry
 *   is deleted and the request fails honestly. For a time-sensitive feed,
 *   a clear failure beats data that is far past its useful freshness.
 *
 * Policies are mapped to the real production refresh cadence (the hourly
 * owner-side pulse/news cron) and to what each endpoint actually carries.
 */
;(function (global) {
 'use strict'

 var PWA_LKG_POLICY = [
  // news digest: hourly cron refresh
  { prefix: '/api/news', warnSec: 3600, hardSec: 21600 },
  // pulse digest (hazards, feeds): hourly cron refresh
  { prefix: '/api/pulse', warnSec: 7200, hardSec: 21600 },
  // alert rules digest: user-configured churn, shorter leash
  { prefix: '/api/alerts', warnSec: 1800, hardSec: 7200 },
  // heavy computed intel (place briefs): expensive to recompute
  { prefix: '/api/intel/', warnSec: 21600, hardSec: 86400 },
  // health probe: tiny, cheap, keep it strict
  { prefix: '/api/health', warnSec: 600, hardSec: 3600 },
 ]
 var PWA_LKG_DEFAULT = { prefix: '*', warnSec: 43200, hardSec: 259200 }

 function lkgPolicyFor(pathname) {
  if (typeof pathname !== 'string') return PWA_LKG_DEFAULT
  for (var i = 0; i < PWA_LKG_POLICY.length; i++) {
   if (pathname.indexOf(PWA_LKG_POLICY[i].prefix) === 0) return PWA_LKG_POLICY[i]
  }
  return PWA_LKG_DEFAULT
 }

 // honest freshness class of a stored copy of ageSec under its policy:
 // "fresh" inside the warn window, "old" beyond it (still servable, but the
 // UI must label it); refusal beyond hardSec is a separate decision
 function lkgClassFor(ageSec, policy) {
  if (!policy || typeof ageSec !== 'number' || !isFinite(ageSec)) return 'old'
  return ageSec < policy.warnSec ? 'fresh' : 'old'
 }

 // refusal decision: at or beyond hardSec the emergency copy must not serve
 function lkgRefused(ageSec, policy) {
  if (!policy || typeof ageSec !== 'number' || !isFinite(ageSec)) return true
  return ageSec >= policy.hardSec
 }

 var api = {
  PWA_LKG_POLICY: PWA_LKG_POLICY,
  PWA_LKG_DEFAULT: PWA_LKG_DEFAULT,
  lkgPolicyFor: lkgPolicyFor,
  lkgClassFor: lkgClassFor,
  lkgRefused: lkgRefused,
 }

 // classic service worker context (importScripts): expose on self
 if (typeof importScripts === 'function' && typeof self !== 'undefined') {
  for (var k in api) {
   if (Object.prototype.hasOwnProperty.call(api, k)) self[k] = api[k]
  }
 } else if (typeof module !== 'undefined' && module.exports) {
  module.exports = api
 } else if (global) {
  global.EC_PWA_POLICY = api
 }
})(typeof globalThis !== 'undefined' ? globalThis : this)
