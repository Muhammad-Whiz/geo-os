#!/usr/bin/env python3
"""Phase 19 patch 2: navigation TTL enforcement in public/sw.js serveNavLkg."""
import sys

PATH = '/tmp/my-project/ec-source/public/sw.js'
with open(PATH, 'r', encoding='utf-8') as f:
    src = f.read()

old = """// serve the stored page copy for THIS url on a navigation failure; the
// injected marker inside the body is what the page will read and admit
async function serveNavLkg(request) {
 const cache = await caches.open(NAV_CACHE)
 const stored = await cache.match(request)
 if (!stored) return null
 return new Response(await stored.arrayBuffer(), { status: stored.status, headers: new Headers(stored.headers) })
}"""
new = """// serve the stored page copy for THIS url on a navigation failure; the
// injected marker inside the body is what the page will read and admit.
// v5: stored page copies age out under the navigation policy the same way
// API copies do - past the hard TTL the copy is refused (deleted) and the
// caller falls through to the generic cached shell or the honest fallback,
// never to a page copy pretending to be usable.
async function serveNavLkg(request) {
 const cache = await caches.open(NAV_CACHE)
 const stored = await cache.match(request)
 if (!stored) return null
 const at = Number(stored.headers.get('X-EC-NAV-LKG-AT') || 0)
 const ageSec = at ? Math.max(1, Math.round((Date.now() - at) / 1000)) : 0
 const policy = navPolicyFor(new URL(request.url).pathname)
 if (navRefused(ageSec, policy)) {
  await cache.delete(request)
  return null
 }
 return new Response(await stored.arrayBuffer(), { status: stored.status, headers: new Headers(stored.headers) })
}"""
if old not in src:
    sys.exit('FAIL: serveNavLkg anchor not found')
src = src.replace(old, new, 1)

# header comment: note v5 in the header block
old2 = """ *    page copies of fast-moving app pages must not masquerade as usable pages"""
if old2 not in src:
    # add a v5 note at the end of the header job 5 paragraph instead
    anchor = """ *    time-sensitive feed a clear failure beats very old data.
 */"""
    repl = """ *    time-sensitive feed a clear failure beats very old data.
 *    v5: the same discipline applies to STORED PAGE COPIES: a navigation
 *    copy past its own policy hard TTL is refused and deleted, so a
 *    fast-moving app page cannot masquerade as usable forever.
 */"""
    if anchor not in src:
        sys.exit('FAIL: header anchor not found')
    src = src.replace(anchor, repl, 1)
with open(PATH, 'w', encoding='utf-8') as f:
    f.write(src)
print('OK: sw.js navigation TTL enforcement added')
