#!/usr/bin/env python3
"""Phase 19 patch 1: navigation TTL policies in public/sw-policy.js."""
import sys

PATH = '/tmp/my-project/ec-source/public/sw-policy.js'
with open(PATH, 'r', encoding='utf-8') as f:
    src = f.read()

old = """ var PWA_LKG_DEFAULT = { prefix: '*', warnSec: 43200, hardSec: 259200 }"""
new = """ var PWA_LKG_DEFAULT = { prefix: '*', warnSec: 43200, hardSec: 259200 }

 // PWA v5: the same freshness discipline for NAVIGATION last-known-good
 // copies (whole-page stored copies). Stored page copies of fast-moving app
 // pages must not masquerade as usable pages forever either: past the hard
 // TTL the stored navigation is refused (deleted) and the generic cached
 // shell or the honest fallback serves instead. Public snapshot pages
 // (/s/<token>) are frozen documents by design, so they get the longest
 // window; gallery and pricing change with the product.
 var PWA_NAV_POLICY = [
  { prefix: '/s/', warnSec: 86400, hardSec: 604800 },
  { prefix: '/help', warnSec: 86400, hardSec: 604800 },
  { prefix: '/gallery', warnSec: 3600, hardSec: 86400 },
  { prefix: '/pricing', warnSec: 3600, hardSec: 86400 },
  { prefix: '/donor', warnSec: 3600, hardSec: 86400 },
  { prefix: '/join/', warnSec: 3600, hardSec: 21600 },
 ]
 var PWA_NAV_DEFAULT = { prefix: '*', warnSec: 3600, hardSec: 86400 }"""
if old not in src:
    sys.exit('FAIL: policy default anchor not found')
src = src.replace(old, new, 1)

old2 = """ var api = {
  PWA_LKG_POLICY: PWA_LKG_POLICY,
  PWA_LKG_DEFAULT: PWA_LKG_DEFAULT,
  lkgPolicyFor: lkgPolicyFor,
  lkgClassFor: lkgClassFor,
  lkgRefused: lkgRefused,
 }"""
new2 = """ // refusal decision for a stored page copy of ageSec under its policy
 function navRefused(ageSec, policy) {
  if (!policy || typeof ageSec !== 'number' || !isFinite(ageSec)) return true
  return ageSec >= policy.hardSec
 }

 var api = {
  PWA_LKG_POLICY: PWA_LKG_POLICY,
  PWA_LKG_DEFAULT: PWA_LKG_DEFAULT,
  PWA_NAV_POLICY: PWA_NAV_POLICY,
  PWA_NAV_DEFAULT: PWA_NAV_DEFAULT,
  lkgPolicyFor: lkgPolicyFor,
  lkgClassFor: lkgClassFor,
  lkgRefused: lkgRefused,
  navPolicyFor: navPolicyFor,
  navRefused: navRefused,
 }"""
if old2 not in src:
    sys.exit('FAIL: api export anchor not found')
src = src.replace(old2, new2, 1)

old3 = """ // refusal decision: at or beyond hardSec the emergency copy must not serve
 function lkgRefused(ageSec, policy) {"""
new3 = """ function navPolicyFor(pathname) {
  if (typeof pathname !== 'string') return PWA_NAV_DEFAULT
  for (var i = 0; i < PWA_NAV_POLICY.length; i++) {
   if (pathname.indexOf(PWA_NAV_POLICY[i].prefix) === 0) return PWA_NAV_POLICY[i]
  }
  return PWA_NAV_DEFAULT
 }

 // refusal decision: at or beyond hardSec the emergency copy must not serve
 function lkgRefused(ageSec, policy) {"""
if old3 not in src:
    sys.exit('FAIL: lkgRefused anchor not found')
src = src.replace(old3, new3, 1)

with open(PATH, 'w', encoding='utf-8') as f:
    f.write(src)
print('OK: sw-policy.js navigation TTL policies added')
