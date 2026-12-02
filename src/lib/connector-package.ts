// The campus connector bundle, embedded as strings and served from
// POST /api/connector/package. The browser zips it client-side so the
// connector token never round-trips through a server-side archive.
//
// The connector is a zero-dependency Node script (Node 18+) that runs on the
// campus PC: it pulls the NVR fleet from this portal, discovers every camera
// channel (Hikvision ISAPI plus RTSP liveness probes), serves low-latency
// HLS/WebRTC through go2rtc behind an authenticated proxy, opens a public
// HTTPS tunnel via cloudflared, records continuous segments, and heartbeats
// camera liveness back to the portal.
// NOTE: the connector code avoids template literals on purpose so it can be
// embedded here without escaping headaches.

export const CONNECTOR_VERSION = '1.7.0'

const CONNECTOR_MAIN = String.raw`#!/usr/bin/env node
'use strict'
/*
 * CAUGHT ON CAMERA - campus connector
 * Runs on the campus PC (24/7), discovers every camera on the NVR fleet,
 * serves live streams and recordings, and reports liveness to the portal.
 * Zero npm dependencies. Node 18+ required. (CommonJS file: connector.cjs)
 */
const fs = require('fs')
const path = require('path')
const http = require('http')
const net = require('net')
const { spawn } = require('child_process')
const crypto = require('crypto')

const VERSION = '1.7.0'
const ROOT = __dirname
const BIN = path.join(ROOT, 'bin')
const DATA = path.join(ROOT, 'data')
const REC = path.join(DATA, 'recordings')
const LOG = path.join(DATA, 'connector.log')

// ---------- config ----------
function loadEnv() {
  const p = path.join(ROOT, '.env')
  if (!fs.existsSync(p)) return
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}
loadEnv()

const API_BASE = (process.env.COC_API_BASE || '').replace(/\/+$/, '')
const TOKEN = process.env.COC_TOKEN || ''
const NAME = process.env.COC_NAME || 'pinehills-main'
const MAX_CHANNEL = parseInt(process.env.COC_MAX_CHANNEL || '16', 10)
const RETENTION_HOURS = parseInt(process.env.COC_RETENTION_HOURS || '2400', 10) // default 100 days
const SEGMENT_SECONDS = parseInt(process.env.COC_SEGMENT_SECONDS || '60', 10)
const GO2RTC_PORT = parseInt(process.env.COC_GO2RTC_PORT || '1984', 10)
const PROXY_PORT = parseInt(process.env.COC_PROXY_PORT || '8080', 10)
const REC_PORT = parseInt(process.env.COC_REC_PORT || '8099', 10)

if (!API_BASE || !TOKEN) {
  console.error('[connector] Missing COC_API_BASE or COC_TOKEN in .env')
  process.exit(1)
}

// ---------- logging ----------
let logStream = null
function log(msg) {
  const line = new Date().toISOString() + '  ' + msg
  console.log(line)
  try {
    if (!logStream) logStream = fs.createWriteStream(LOG, { flags: 'a' })
    logStream.write(line + '\n')
  } catch (e) {}
}

// ---------- state ----------
const state = {
  tunnelUrl: null,
  nvrs: [],
  cameras: {},        // streamKey -> { nvrId, channel, name, online, lastBytes }
  recording: {},      // streamKey -> true while a loop runs
  channelToKey: {},   // nvrId:channel -> streamKey (for smart-event mapping)
  events: [],         // buffered detection events awaiting flush
  eventTimers: {},    // streamKey:kind -> last flush timestamp (10s throttle)
  nvrStatus: {},      // nvrId -> { host, name, http, rtsp, isapi, detail } (network diagnostics)
  diagnostics: null,  // assembled snapshot sent with every heartbeat
  startedAt: Date.now(),
  lastError: null,
}
for (const dir of [BIN, DATA, REC]) { try { fs.mkdirSync(dir, { recursive: true }) } catch (e) {} }

// mediaKey guards the public tunnel: anyone with it can watch the streams.
// It is generated once, stored next to the data, and shared with the portal
// so signed-in users can reach video directly.
const MEDIA_KEY_FILE = path.join(DATA, 'media-key.txt')
let MEDIA_KEY = process.env.COC_MEDIA_KEY || ''
if (!MEDIA_KEY) {
  try {
    MEDIA_KEY = fs.readFileSync(MEDIA_KEY_FILE, 'utf8').trim()
  } catch (e) {}
}
if (!MEDIA_KEY) {
  MEDIA_KEY = crypto.randomBytes(24).toString('base64url')
  try { fs.writeFileSync(MEDIA_KEY_FILE, MEDIA_KEY) } catch (e) {}
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)) }

// ---------- Tailscale detection (zero cost, no spawn unless needed) ----------
// Tailscale gives itself addresses in 100.64.0.0/10 (CGNAT range), so a
// network interface holding one of those means this PC is logged in to a
// tailnet right now.
function tailscaleIface() {
  try {
    const ifaces = require('os').networkInterfaces()
    for (const list of Object.values(ifaces)) {
      for (const a of list || []) {
        if (a.family !== 'IPv4' || a.internal) continue
        const m = a.address.match(/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./)
        if (m) return a.address
      }
    }
  } catch (e) {}
  return null
}
function tailscaleCliExists() {
  try {
    if (process.platform === 'win32') {
      const p = 'C:\\Program Files\\Tailscale\\tailscale.exe'
      if (fs.existsSync(p)) return true
      require('child_process').execSync('where tailscale', { stdio: 'ignore' })
      return true
    }
    require('child_process').execSync('which tailscale', { stdio: 'ignore' })
    return true
  } catch (e) {}
  return false
}

function ts(d) {
  const x = d || new Date()
  const p = (n, l) => String(n).padStart(l || 2, '0')
  return x.getFullYear() + p(x.getMonth() + 1) + p(x.getDate()) + '-' + p(x.getHours()) + p(x.getMinutes()) + p(x.getSeconds())
}
function api(pathname, body) {
  const opts = { headers: { 'Authorization': 'Bearer ' + TOKEN, 'Content-Type': 'application/json' } }
  if (body) { opts.method = 'POST'; opts.body = JSON.stringify(body) }
  return fetch(API_BASE + pathname, opts)
}

// ---------- network preflight ----------
// A fast TCP connect test. Telling "your PC cannot even open a TCP connection
// to the NVR" apart from "auth failed" is the difference between a 2 minute
// fix and a week of confusion, so every NVR gets this check first.
function tcpProbe(host, port, timeoutMs) {
  return new Promise((resolve) => {
    if (!host) return resolve(false)
    const s = new net.Socket()
    let done = false
    const finish = (ok) => { if (done) return; done = true; try { s.destroy() } catch (e) {}; resolve(ok) }
    s.setTimeout(timeoutMs || 4000)
    s.once('connect', () => finish(true))
    s.once('timeout', () => finish(false))
    s.once('error', () => finish(false))
    try { s.connect(port || 80, host) } catch (e) { finish(false) }
  })
}

// ---------- HTTP digest auth (RFC 2617, qop=auth, MD5) ----------
function parseAuthHeader(header) {
  const out = {}
  const re = /(\w+)=(?:"([^"]*)"|([^,]*))/g
  let m
  const inner = header.replace(/^Digest\s+/i, '')
  while ((m = re.exec(inner))) out[m[1]] = m[2] !== undefined ? m[2] : m[3]
  return out
}
function digestHeader(method, uri, challenge, user, pass) {
  const p = parseAuthHeader(challenge)
  const cnonce = crypto.randomBytes(8).toString('hex')
  const nc = '00000001'
  const ha1 = crypto.createHash('md5').update(user + ':' + (p.realm || '') + ':' + pass).digest('hex')
  const ha2 = crypto.createHash('md5').update(method + ':' + uri).digest('hex')
  let response
  let tail = ''
  if (p.qop) {
    response = crypto.createHash('md5').update(ha1 + ':' + p.nonce + ':' + nc + ':' + cnonce + ':' + p.qop + ':' + ha2).digest('hex')
    tail = ', qop=' + p.qop + ', nc=' + nc + ', cnonce="' + cnonce + '"'
  } else {
    response = crypto.createHash('md5').update(ha1 + ':' + p.nonce + ':' + ha2).digest('hex')
  }
  return 'Digest username="' + user + '", realm="' + (p.realm || '') + '", nonce="' + (p.nonce || '') + '"' +
    ', uri="' + uri + '", algorithm=' + (p.algorithm || 'MD5') + ', response="' + response + '"' + tail +
    (p.opaque ? ', opaque="' + p.opaque + '"' : '')
}
async function digestFetch(url, user, pass, timeoutMs) {
  const u = new URL(url)
  const full = u.pathname + u.search
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), timeoutMs || 8000)
  try {
    const first = await fetch(url, { signal: ac.signal, headers: {} })
    if (first.status !== 401) return first
    const challenge = first.headers.get('www-authenticate') || ''
    if (!challenge) return first
    try { await first.arrayBuffer() } catch (e) {}
    const auth = digestHeader('GET', full, challenge, user, pass)
    const ac2 = new AbortController()
    const timer2 = setTimeout(() => ac2.abort(), timeoutMs || 8000)
    try {
      return await fetch(url, { signal: ac2.signal, headers: { Authorization: auth } })
    } finally { clearTimeout(timer2) }
  } finally { clearTimeout(timer) }
}

// ---------- binary management ----------
function platformKey() {
  return process.platform + '-' + process.arch
}
async function downloadTo(url, destPath, minBytes) {
  log('download ' + url)
  const res = await fetch(url, { redirect: 'follow' })
  if (!res.ok) throw new Error('download failed ' + res.status + ' for ' + url)
  const buf = Buffer.from(await res.arrayBuffer())
  if (minBytes && buf.length < minBytes) {
    throw new Error('download incomplete (' + buf.length + ' bytes, expected at least ' + minBytes + ') - this network probably blocks github.com')
  }
  fs.writeFileSync(destPath, buf)
  return buf.length
}
async function fetchWithRetry(url, destPath, minBytes, tries) {
  let lastErr = null
  for (let i = 1; i <= (tries || 3); i++) {
    try { return await downloadTo(url, destPath, minBytes) }
    catch (e) {
      lastErr = e
      log('download attempt ' + i + '/' + (tries || 3) + ' failed: ' + e.message)
      if (i < (tries || 3)) await sleep(4000)
    }
  }
  throw lastErr
}
function extractZip(zipPath, destDir) {
  if (process.platform === 'win32') {
    const ps = "Expand-Archive -Path '" + zipPath + "' -DestinationPath '" + destDir + "' -Force"
    try {
      require('child_process').execSync('powershell -nologo -noprofile -command "' + ps + '"', { stdio: 'ignore' })
      return
    } catch (e) { log('Expand-Archive failed, trying tar instead') }
    try {
      require('child_process').execSync('tar -xf ' + JSON.stringify(zipPath) + ' -C ' + JSON.stringify(destDir), { stdio: 'ignore' })
      return
    } catch (e) {}
    throw new Error('could not unzip automatically - extract ' + zipPath + ' by hand (right click > Extract All) into ' + destDir)
  }
  try {
    require('child_process').execSync('cd ' + JSON.stringify(destDir) + ' && unzip -o ' + JSON.stringify(zipPath), { stdio: 'ignore' })
  } catch (e) {
    require('child_process').execSync('tar -xf ' + JSON.stringify(zipPath) + ' -C ' + JSON.stringify(destDir), { stdio: 'ignore' })
  }
}
function antivirusHint() {
  log('NOTE: if a file keeps disappearing from bin\\, your antivirus removed it:')
  log('  Windows Security > Virus & threat protection > Manage settings > Exclusions')
  log('  > Add an exclusion > Folder > select this connector folder, then run start.bat again')
}
// Direct release URLs: no GitHub API round trip, so no rate limit problems.
const GO2RTC_ASSETS = {
  'win32-x64': 'go2rtc_win64.zip',
  'linux-x64': 'go2rtc_linux_amd64',
  'linux-arm64': 'go2rtc_linux_arm64',
  'darwin-x64': 'go2rtc_darwin_amd64',
  'darwin-arm64': 'go2rtc_darwin_arm64',
}
const CLOUDFLARED_ASSETS = {
  'win32-x64': 'cloudflared-windows-amd64.exe',
  'linux-x64': 'cloudflared-linux-amd64',
  'linux-arm64': 'cloudflared-linux-arm64',
  'darwin-x64': 'cloudflared-darwin-amd64.tgz',
  'darwin-arm64': 'cloudflared-darwin-arm64.tgz',
}
const BINARY_MIN_BYTES = 1000000 // real helper binaries are several MB; smaller means a block page or a truncated download
async function ensureGo2rtc() {
  const exe = process.platform === 'win32' ? path.join(BIN, 'go2rtc.exe') : path.join(BIN, 'go2rtc')
  if (fs.existsSync(exe)) {
    const st = fs.statSync(exe)
    if (st.size > BINARY_MIN_BYTES) return exe
    log('bin/go2rtc exists but is suspiciously small (' + st.size + ' bytes) - reinstalling it')
    try { fs.unlinkSync(exe) } catch (e) {}
  }
  const asset = GO2RTC_ASSETS[platformKey()]
  if (!asset) throw new Error('unsupported platform ' + platformKey())
  log('fetching go2rtc binary')
  const url = 'https://github.com/AlexxIT/go2rtc/releases/latest/download/' + asset
  const tmp = path.join(BIN, asset)
  try {
    await fetchWithRetry(url, tmp, BINARY_MIN_BYTES, 3)
    if (tmp.endsWith('.zip')) extractZip(tmp, BIN)
    else fs.renameSync(tmp, exe)
    if (process.platform !== 'win32') { try { fs.chmodSync(exe, 0o755) } catch (e) {} }
  } catch (e) {
    log('')
    log('!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!')
    log('COULD NOT INSTALL go2rtc: ' + e.message)
    log('MANUAL FIX (takes 2 minutes):')
    log('  1. In a browser open: https://github.com/AlexxIT/go2rtc/releases')
    log('  2. Download ' + asset)
    if (asset.endsWith('.zip')) {
      log('  3. It is a zip: extract go2rtc.exe from it')
    } else {
      log('  3. Save it and rename it to: go2rtc')
    }
    log('  4. Put the file into this folder: ' + BIN)
    log('  5. Run start.bat again.')
    antivirusHint()
    log('!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!')
    throw new Error('go2rtc install failed: ' + e.message)
  }
  if (!fs.existsSync(exe)) {
    antivirusHint()
    throw new Error('go2rtc file vanished right after install - your antivirus most likely deleted it; add this folder to the antivirus exclusions and run start.bat again')
  }
  return exe
}
async function ensureCloudflared() {
  const exe = process.platform === 'win32' ? path.join(BIN, 'cloudflared.exe') : path.join(BIN, 'cloudflared')
  if (fs.existsSync(exe)) {
    const st = fs.statSync(exe)
    if (st.size > BINARY_MIN_BYTES) return exe
    log('bin/cloudflared exists but is suspiciously small (' + st.size + ' bytes) - reinstalling it')
    try { fs.unlinkSync(exe) } catch (e) {}
  }
  const asset = CLOUDFLARED_ASSETS[platformKey()]
  if (!asset) throw new Error('unsupported platform ' + platformKey())
  log('fetching cloudflared binary')
  const url = 'https://github.com/cloudflare/cloudflared/releases/latest/download/' + asset
  const tmp = path.join(BIN, asset)
  try {
    await fetchWithRetry(url, tmp, BINARY_MIN_BYTES, 3)
    if (asset.endsWith('.tgz')) {
      require('child_process').execSync('tar -xzf ' + JSON.stringify(tmp) + ' -C ' + JSON.stringify(BIN), { stdio: 'ignore' })
    } else if (process.platform !== 'win32') {
      fs.renameSync(tmp, exe)
    }
    if (process.platform !== 'win32') { try { fs.chmodSync(exe, 0o755) } catch (e) {} }
  } catch (e) {
    log('')
    log('!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!')
    log('COULD NOT INSTALL cloudflared: ' + e.message)
    log('MANUAL FIX (takes 2 minutes):')
    log('  1. In a browser open: https://github.com/cloudflare/cloudflared/releases')
    log('  2. Download ' + asset)
    log('  3. Rename it to: ' + (process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared'))
    log('  4. Put the file into this folder: ' + BIN)
    log('  5. Run start.bat again.')
    antivirusHint()
    log('!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!')
    throw new Error('cloudflared install failed: ' + e.message)
  }
  if (!fs.existsSync(exe)) {
    antivirusHint()
    throw new Error('cloudflared file vanished right after install - your antivirus most likely deleted it; add this folder to the antivirus exclusions and run start.bat again')
  }
  return exe
}

// ---------- go2rtc ----------
function writeGo2rtcConfig(streams) {
  const lines = [
    'api:',
    '  listen: "127.0.0.1:' + GO2RTC_PORT + '"',
    '  origin: "*"',
    'rtsp:',
    '  listen: "127.0.0.1:8554"',
    'hls:',
    '  enable: true',
    'webrtc:',
    '  enable: false',
    'log:',
    '  level: info',
    'streams:',
  ]
  for (const [key, src] of Object.entries(streams)) {
    lines.push('  ' + key + ': ' + JSON.stringify(src))
  }
  const cfg = path.join(DATA, 'go2rtc.yaml')
  fs.writeFileSync(cfg, lines.join('\n') + '\n')
  return cfg
}
let go2rtcProc = null
async function startGo2rtc(streams) {
  const exe = await ensureGo2rtc()
  writeGo2rtcConfig(streams)
  if (go2rtcProc) { try { go2rtcProc.kill() } catch (e) {} }
  if (!fs.existsSync(exe)) {
    antivirusHint()
    throw new Error('go2rtc.exe is missing right before launch - run start.bat again; if it keeps vanishing, add this folder to the antivirus exclusions')
  }
  go2rtcProc = spawn(exe, ['-config', path.join(DATA, 'go2rtc.yaml')], { stdio: ['ignore', 'pipe', 'pipe'] })
  go2rtcProc.on('error', (e) => { log('go2rtc could not start: ' + e.message); go2rtcProc = null })
  go2rtcProc.stdout.on('data', (d) => { const s = d.toString(); if (/ERR|error/i.test(s)) log('go2rtc: ' + s.trim().split('\n')[0]) })
  go2rtcProc.stderr.on('data', (d) => log('go2rtc!: ' + d.toString().trim().split('\n')[0]))
  go2rtcProc.on('exit', (code) => { log('go2rtc exited ' + code); go2rtcProc = null })
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch('http://127.0.0.1:' + GO2RTC_PORT + '/api/streams')
      if (r.ok) { log('go2rtc ready on ' + GO2RTC_PORT); return true }
    } catch (e) {}
    await sleep(500)
  }
  throw new Error('go2rtc did not start')
}

// ---------- discovery ----------
function xmlTexts(xml, tag) {
  const out = []
  const re = new RegExp('<' + tag + '[^>]*>([^<]*)</' + tag + '>', 'g')
  let m
  while ((m = re.exec(xml))) out.push(m[1].trim())
  return out
}
async function discoverNvr(nvr) {
  const found = new Map()
  const base = 'http://' + nvr.host + ':' + nvr.httpPort
  const u = encodeURIComponent
  const user = nvr.username || ''
  const pass = nvr.password || ''
  let reachable = false
  let deviceName = ''
  // Preflight: can this PC even open a TCP connection to the NVR?
  const ports = await Promise.all([tcpProbe(nvr.host, nvr.httpPort, 4000), tcpProbe(nvr.host, nvr.rtspPort, 4000)])
  if (!ports[0]) {
    log('NVR UNREACHABLE ' + nvr.host + ' (http port ' + (ports[0] ? 'open' : 'no answer') + ', rtsp port ' + (ports[1] ? 'open' : 'no answer') + ' from this PC)')
    log('  this PC is NOT on the same network as ' + nvr.name + ' (' + nvr.host + ') - see the NETWORK PROBLEM block below')
    state.nvrStatus[nvr.id] = { name: nvr.name, host: nvr.host, http: 'no-answer', rtsp: ports[1] ? 'open' : 'no-answer', isapi: 'unreachable', detail: '' }
    // keep the channel candidates so the connector can adopt the cameras
    // automatically the moment the network is fixed, without a restart
    for (let c = 1; c <= MAX_CHANNEL; c++) found.set(c, '')
    const channels = []
    for (const [ch, name] of found) channels.push({ channel: ch, name: name || '', rtspPath: '/Streaming/Channels/' + ch + '01' })
    channels.sort((a, b) => a.channel - b.channel)
    return { channels, reachable: false, deviceName: '', unreachable: true }
  }
  state.nvrStatus[nvr.id] = { name: nvr.name, host: nvr.host, http: 'open', rtsp: ports[1] ? 'open' : 'no-answer', isapi: 'not_checked', detail: '' }
  try {
    const r = await digestFetch(base + '/ISAPI/System/deviceInfo', user, pass, 8000)
    if (r.ok) {
      const xml = await r.text()
      reachable = true
      deviceName = (xmlTexts(xml, 'deviceName')[0] || '')
      log('ISAPI ok: ' + nvr.name + ' (' + (xmlTexts(xml, 'model')[0] || '?') + ')')
      state.nvrStatus[nvr.id].isapi = 'ok'
      state.nvrStatus[nvr.id].detail = (xmlTexts(xml, 'model')[0] || '') + ' ' + (xmlTexts(xml, 'firmwareVersion')[0] || '')
    } else if (r.status === 401 || r.status === 403) {
      state.nvrStatus[nvr.id].isapi = 'auth_failed'
      state.nvrStatus[nvr.id].detail = 'HTTP ' + r.status + ' login refused'
      log('ISAPI ' + nvr.host + ' login refused (' + r.status + ')')
    } else {
      state.nvrStatus[nvr.id].isapi = 'http_error'
      state.nvrStatus[nvr.id].detail = 'HTTP ' + r.status
      log('ISAPI ' + nvr.host + ' status ' + r.status)
    }
  } catch (e) {
    state.nvrStatus[nvr.id].isapi = 'unreachable'
    state.nvrStatus[nvr.id].detail = (e.message || '').slice(0, 120)
    log('ISAPI unreachable ' + nvr.host + ': ' + e.message)
  }
  if (reachable) {
    try {
      const r = await digestFetch(base + '/ISAPI/ContentMgmt/StreamingProxy/channels', user, pass, 8000)
      if (r.ok) {
        const xml = await r.text()
        const ids = xmlTexts(xml, 'id')
        const names = xmlTexts(xml, 'channelName')
        ids.forEach((id, i) => {
          const n = parseInt(id, 10)
          if (!n) return
          const ch = Math.floor(n / 100)
          if (ch >= 1 && !found.has(ch)) found.set(ch, names[i] || '')
        })
      }
    } catch (e) { log('StreamingProxy failed: ' + e.message) }
    try {
      const r = await digestFetch(base + '/ISAPI/ContentMgmt/InputProxy/channels', user, pass, 8000)
      if (r.ok) {
        const xml = await r.text()
        const ids = xmlTexts(xml, 'id')
        const names = xmlTexts(xml, 'name')
        ids.forEach((id, i) => {
          const ch = parseInt(id, 10)
          if (ch >= 1 && ch <= 256 && !found.has(ch)) found.set(ch, names[i] || '')
        })
      }
    } catch (e) { log('InputProxy failed: ' + e.message) }
  }
  if (found.size === 0) {
    for (let c = 1; c <= MAX_CHANNEL; c++) found.set(c, '')
    log('no ISAPI channel list; probing 1..' + MAX_CHANNEL + ' on ' + nvr.host)
  }
  const channels = []
  for (const [ch, name] of found) {
    channels.push({ channel: ch, name: name || '', rtspPath: '/Streaming/Channels/' + ch + '01' })
  }
  channels.sort((a, b) => a.channel - b.channel)
  return { channels, reachable, deviceName }
}

function rtspUrl(nvr, rtspPath) {
  const u = encodeURIComponent(nvr.username || '')
  const p = encodeURIComponent(nvr.password || '')
  return 'rtsp://' + u + ':' + p + '@' + nvr.host + ':' + nvr.rtspPort + rtspPath
}

// probe one channel through go2rtc: ask for 1 second of MP4 and count bytes
async function probeChannel(key) {
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), 12000)
  try {
    const r = await fetch('http://127.0.0.1:' + GO2RTC_PORT + '/api/stream.mp4?src=' + encodeURIComponent(key) + '&duration=1', { signal: ac.signal })
    if (!r.ok) return { online: false, bytes: 0, error: 'probe status ' + r.status }
    const chunk = r.body.getReader ? await readSome(r.body, 200000) : null
    const bytes = chunk ? chunk.length : 0
    return { online: bytes > 100, bytes, error: bytes > 100 ? null : 'no video data' }
  } catch (e) {
    return { online: false, bytes: 0, error: e.message }
  } finally { clearTimeout(timer) }
}
async function readSome(body, max) {
  const reader = body.getReader()
  const chunks = []
  let total = 0
  try {
    while (total < max) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(Buffer.from(value))
      total += value.length
      if (total > 4096) break // enough to prove video flows
    }
  } finally { try { reader.cancel() } catch (e) {} }
  return Buffer.concat(chunks)
}

// ---------- auth proxy (public entry behind the tunnel) ----------
let authProxyServer = null
let recServer = null
function startAuthProxy() {
  if (authProxyServer) return Promise.resolve(authProxyServer)
  const server = http.createServer((req, res) => {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, Range',
      'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Content-Type',
    }
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end() }
    const u = new URL(req.url, 'http://x')
    const k = u.searchParams.get('k') || ''
    const authHeader = (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
    if (k !== TOKEN && k !== MEDIA_KEY && authHeader !== TOKEN && authHeader !== MEDIA_KEY) {
      res.writeHead(401, Object.assign({ 'Content-Type': 'application/json' }, cors))
      return res.end(JSON.stringify({ error: 'unauthorized' }))
    }
    if (u.pathname === '/diagnostics') {
      res.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, cors))
      return res.end(JSON.stringify({ ok: true, diagnostics: runDiagnostics() }))
    }
    const targetPort = u.pathname.startsWith('/recordings/') || u.pathname.startsWith('/recapi/') ? REC_PORT : GO2RTC_PORT
    const target = { host: '127.0.0.1', port: targetPort, path: req.url, method: req.method, headers: Object.assign({}, req.headers, { host: '127.0.0.1:' + targetPort }) }
    const up = http.request(target, (upres) => {
      const headers = Object.assign({}, upres.headers, cors)
      res.writeHead(upres.statusCode || 502, headers)
      upres.pipe(res)
    })
    up.on('error', () => { try { res.writeHead(502, cors); res.end('upstream error') } catch (e) {} })
    req.pipe(up)
  })
  return new Promise((resolve) => {
    server.listen(PROXY_PORT, '127.0.0.1', () => { log('auth proxy on 127.0.0.1:' + PROXY_PORT); authProxyServer = server; resolve(server) })
  })
}

// ---------- recordings server (static mp4 + listing, with Range support) ----------
function startRecServer() {
  if (recServer) return Promise.resolve(recServer)
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x')
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': 'Range', 'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Content-Type' }
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end() }
    if (u.pathname === '/recapi/list') {
      const src = u.searchParams.get('src') || ''
      const dir = path.join(REC, path.basename(src))
      const files = []
      if (fs.existsSync(dir)) {
        for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.mp4')).sort().reverse()) {
          const st = fs.statSync(path.join(dir, f))
          files.push({ name: f, size: st.size, mtime: st.mtimeMs, url: '/recordings/' + src + '/' + f })
        }
      }
      res.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, cors))
      return res.end(JSON.stringify({ src, files }))
    }
    const m = u.pathname.match(/^\/recordings\/([a-z0-9-]+)\/([A-Za-z0-9._-]+\.mp4)$/i)
    if (!m) { res.writeHead(404, cors); return res.end('not found') }
    const file = path.join(REC, m[1], m[2])
    if (!fs.existsSync(file)) { res.writeHead(404, cors); return res.end('not found') }
    const st = fs.statSync(file)
    const range = req.headers.range
    if (range) {
      const rm = range.match(/bytes=(\d*)-(\d*)/)
      let start = rm && rm[1] ? parseInt(rm[1], 10) : 0
      let end = rm && rm[2] ? Math.min(parseInt(rm[2], 10), st.size - 1) : st.size - 1
      if (isNaN(start) || start > end) { res.writeHead(416, cors); return res.end() }
      res.writeHead(206, Object.assign({
        'Content-Type': 'video/mp4',
        'Content-Range': 'bytes ' + start + '-' + end + '/' + st.size,
        'Content-Length': end - start + 1,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
      }, cors))
      fs.createReadStream(file, { start, end }).pipe(res)
    } else {
      res.writeHead(200, Object.assign({
        'Content-Type': 'video/mp4',
        'Content-Length': st.size,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
      }, cors))
      fs.createReadStream(file).pipe(res)
    }
  })
  return new Promise((resolve) => {
    server.listen(REC_PORT, '127.0.0.1', () => { log('recordings server on 127.0.0.1:' + REC_PORT); recServer = server; resolve(server) })
  })
}

// ---------- recording loops ----------
async function pruneCamera(key) {
  const dir = path.join(REC, key)
  if (!fs.existsSync(dir)) return
  const cutoff = Date.now() - RETENTION_HOURS * 3600 * 1000
  let bytes = 0
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f)
    try {
      const st = fs.statSync(p)
      if (st.mtimeMs < cutoff) { fs.unlinkSync(p); continue }
      bytes += st.size
    } catch (e) {}
  }
  return bytes
}
async function recordLoop(key) {
  if (state.recording[key]) return
  state.recording[key] = true
  const dir = path.join(REC, key)
  try { fs.mkdirSync(dir, { recursive: true }) } catch (e) {}
  log('recording loop start ' + key)
  while (state.running) {
    try {
      const name = ts() + '.mp4'
      const tmp = path.join(dir, name + '.part')
      const res = await fetch('http://127.0.0.1:' + GO2RTC_PORT + '/api/stream.mp4?src=' + encodeURIComponent(key) + '&duration=' + SEGMENT_SECONDS)
      if (!res.ok || !res.body) throw new Error('segment status ' + res.status)
      const w = fs.createWriteStream(tmp)
      let count = 0
      await new Promise((resolve, reject) => {
        w.on('error', reject)
        w.on('finish', resolve)
        ;(async () => {
          try {
            for await (const chunk of res.body) {
              count += chunk.length
              w.write(Buffer.from(chunk))
            }
            w.end()
          } catch (e) { try { w.end() } catch (e2) {} reject(e) }
        })()
      })
      if (count > 4096) {
        fs.renameSync(tmp, path.join(dir, name))
        state.cameras[key] = Object.assign(state.cameras[key] || {}, { online: true, lastBytes: Date.now(), error: null })
      } else {
        try { fs.unlinkSync(tmp) } catch (e) {}
        throw new Error('segment too small (' + count + ' bytes)')
      }
    } catch (e) {
      state.cameras[key] = Object.assign(state.cameras[key] || {}, { online: false, error: (e.message || '').slice(0, 120) })
      await sleep(5000)
    }
    try { await pruneCamera(key) } catch (e) {}
  }
  delete state.recording[key]
  log('recording loop stop ' + key)
}

// ---------- cloudflared tunnel ----------
let tunnelProc = null
async function startTunnel() {
  const exe = await ensureCloudflared()
  return new Promise((resolve) => {
    log('starting cloudflared quick tunnel')
    if (!fs.existsSync(exe)) {
      antivirusHint()
      throw new Error('cloudflared is missing right before launch - run start.bat again')
    }
    tunnelProc = spawn(exe, ['tunnel', '--url', 'http://127.0.0.1:' + PROXY_PORT, '--no-autoupdate', '--protocol', 'http2'], { stdio: ['ignore', 'pipe', 'pipe'] })
    tunnelProc.on('error', (e) => { log('cloudflared could not start: ' + e.message); tunnelProc = null })
    let found = null
    const onData = (d) => {
      const s = d.toString()
      const m = s.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i)
      if (m && !found) { found = m[0]; log('tunnel: ' + found) }
      else if (/failed|error/i.test(s)) log('cloudflared: ' + s.trim().split('\n')[0].slice(0, 160))
    }
    tunnelProc.stdout.on('data', onData)
    tunnelProc.stderr.on('data', onData)
    tunnelProc.on('exit', (code) => { log('cloudflared exited ' + code); if (!found) resolve(null) })
    setTimeout(() => resolve(found), 60000)
  })
}

// ---------- main cycle ----------
// ---------- network diagnostics snapshot ----------
// Assembled from cached discovery results (never blocks): sent with every
// heartbeat so the portal can show a plain-English network health card, and
// served locally at GET /diagnostics behind the media key.
let tailscaleCliCache = null
function runDiagnostics() {
  const tsAddr = tailscaleIface()
  if (tailscaleCliCache === null) tailscaleCliCache = tailscaleCliExists()
  const diag = {
    checkedAt: new Date().toISOString(),
    connector: 'online',
    tailscale: tsAddr ? 'connected' : (tailscaleCliCache ? 'installed_not_connected' : 'not_installed'),
    tailscaleIp: tsAddr || null,
    tunnel: state.tunnelUrl ? 'connected' : (state.running ? 'starting' : 'down'),
    tunnelUrl: state.tunnelUrl || null,
    nvrs: [],
  }
  for (const item of state.perNvr || []) {
    const st = state.nvrStatus[item.nvr.id] || {}
    let streamOk = false
    for (const ch of item.channels) {
      const cam = state.cameras[item.slug + '-c' + ch.channel]
      if (cam && cam.online) { streamOk = true; break }
    }
    diag.nvrs.push({
      id: item.nvr.id,
      name: item.nvr.name,
      host: item.nvr.host || '',
      http: st.http || 'not_checked',
      rtsp: st.rtsp || 'not_checked',
      isapi: st.isapi || 'not_checked',
      detail: st.detail || '',
      stream: streamOk ? 'ok' : (item.unreachable ? 'unreachable' : 'no_data'),
    })
  }
  state.diagnostics = diag
  return diag
}

async function handshake() {
  const r = await api('/api/connector/handshake', { hostname: require('os').hostname(), version: VERSION, lanUrl: null, mediaKey: MEDIA_KEY })
  if (!r.ok) throw new Error('handshake failed ' + r.status + ': ' + (await r.text()).slice(0, 160))
  return r.json()
}
async function registerCameras(nvrId, channels) {
  const r = await api('/api/connector/register-cameras', { nvrId, channels, maxChannelSeen: channels.length })
  if (!r.ok) throw new Error('register failed ' + r.status + ': ' + (await r.text()).slice(0, 160))
  return r.json()
}
async function heartbeat() {
  const diagnostics = runDiagnostics()
  const cameras = Object.entries(state.cameras).map(([streamKey, c]) => ({ streamKey, online: !!c.online, error: c.error || undefined }))
  const body = { tunnelUrl: state.tunnelUrl || undefined, version: VERSION, mediaKey: MEDIA_KEY, cameras, lastError: state.lastError || undefined, diagnostics }
  const r = await api('/api/connector/heartbeat', body)
  if (!r.ok) log('heartbeat failed ' + r.status)
}

// ---------- smart events (person / vehicle / motion via Hikvision alertStream) ----------
const EVENT_KINDS = {
  linedetection: 'line_crossing',
  fielddetection: 'region_intrusion',
  motiondetection: 'motion',
  vandalproof: 'tamper',
  videoloss: null,
  tamperdetection: 'tamper',
  facesnap: 'person',
  humanmisclassification: 'person',
  peoplecounting: 'person',
  scenechangedetection: 'motion',
  audioexception: null,
  diskfull: null,
  diskerror: null,
  ipconflict: null,
}
function xmlTagNum(xml, tag) {
  const m = xml.match(new RegExp('<' + tag + '>(\\d+)<'))
  return m ? parseInt(m[1], 10) : null
}
function xmlTagStr(xml, tag) {
  const m = xml.match(new RegExp('<' + tag + '>([^<]*)<'))
  return m ? m[1].trim() : null
}
async function flushEvents() {
  if (state.events.length === 0) return
  const batch = state.events.splice(0, 100)
  try {
    const r = await api('/api/connector/events', { events: batch })
    if (!r.ok) log('event flush failed ' + r.status)
  } catch (e) {
    log('event flush error: ' + e.message)
  }
}
function queueEvent(streamKey, kind, count, at) {
  if (!streamKey || !kind) return
  const now = Date.now()
  const gate = state.eventTimers[streamKey + ':' + kind] || 0
  if (now - gate < 10000) return // Hikvision repeats active alerts; throttle to one per 10s
  state.eventTimers[streamKey + ':' + kind] = now
  state.events.push({ camera: streamKey, kind, count: count || 1, at: (at || new Date()).toISOString() })
  if (state.events.length > 200) state.events.splice(0, state.events.length - 200)
}
async function pollNvrEvents(item) {
  const nvr = item.nvr
  if (!nvr.host || !nvr.username) return
  const base = 'http://' + nvr.host + ':' + nvr.httpPort
  const user = nvr.username || ''
  const pass = nvr.password || ''
  const uri = '/ISAPI/Event/notification/alertStream'
  let buffer = ''
  while (state.running) {
    let res = null
    try {
      const first = await fetch(base + uri, { headers: { Accept: 'application/xml' } })
      if (first.status === 401) {
        const challenge = first.headers.get('www-authenticate') || ''
        try { const b = await first.arrayBuffer() } catch (e) {}
        if (!challenge) throw new Error('alertStream auth failed: no challenge')
        const auth = digestHeader('GET', uri, challenge, user, pass)
        res = await fetch(base + uri, { headers: { Authorization: auth, Accept: 'application/xml' } })
      } else {
        res = first
      }
      if (!res.ok || !res.body) throw new Error('alertStream status ' + res.status)
      log('smart-event stream connected: ' + nvr.name)
      buffer = ''
      for await (const chunk of res.body) {
        buffer += Buffer.from(chunk).toString('utf8')
        if (buffer.length > 400000) buffer = buffer.slice(-100000) // safety cap
        let idx
        while ((idx = buffer.indexOf('</EventNotificationAlert>')) !== -1) {
          const end = idx + '</EventNotificationAlert>'.length
          const block = buffer.slice(0, end)
          buffer = buffer.slice(end)
          try {
            const state2 = (xmlTagStr(block, 'eventState') || 'active').toLowerCase()
            if (state2 !== 'active' && state2 !== 'alarm') continue
            const rawType = (xmlTagStr(block, 'eventType') || '').toLowerCase()
            const kind = EVENT_KINDS[rawType] !== undefined ? EVENT_KINDS[rawType] : (rawType || 'other')
            if (!kind) continue // videoloss / disk noise: not a detection
            const chan = xmlTagNum(block, 'channelID') || xmlTagNum(block, 'dynChannelID')
            const key = chan ? state.channelToKey[nvr.id + ':' + chan] : null
            const count = xmlTagNum(block, 'targetNum') || xmlTagNum(block, 'DetectionTargetNum') || 1
            const at = xmlTagStr(block, 'dateTime')
            queueEvent(key, kind, count, at ? new Date(at) : new Date())
          } catch (e) {}
        }
      }
      log('smart-event stream ended for ' + nvr.name + '; retrying')
    } catch (e) {
      log('smart-event stream ' + nvr.name + ': ' + (e.message || e).toString().slice(0, 120))
    }
    try { if (res) { try { const a = await res.arrayBuffer() } catch (e) {} } } catch (e) {}
    await sleep(30000)
  }
}

async function main() {
  log('connector ' + VERSION + ' starting (max channel ' + MAX_CHANNEL + ', retention ' + RETENTION_HOURS + 'h, segment ' + SEGMENT_SECONDS + 's)')
  state.running = true

  const hand = await handshake()
  state.nvrs = hand.nvrs || []
  log('handshake ok: ' + state.nvrs.length + ' NVR device(s)')
  const withHost = state.nvrs.filter((n) => n.host)
  if (withHost.length === 0) { state.lastError = 'No NVR with an IP address is registered in the portal'; log(state.lastError) }

  // start local services first so probes have something to hit
  await startAuthProxy()
  await startRecServer()

  // build the full candidate stream map for every NVR
  const streams = {}
  const perNvr = []
  for (const nvr of withHost) {
    const disc = await discoverNvr(nvr)
    const words = nvr.name.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').trim().split(/\s+/)
    const num = words.filter((w) => /^\d+$/.test(w))
    const alpha = words.filter((w) => /^[a-z]{3,}$/.test(w)).slice(0, 1)
    const slug = [...alpha, ...num].join('-') || 'nvr'
    perNvr.push({ nvr, slug, channels: disc.channels, unreachable: !!disc.unreachable })
    for (const ch of disc.channels) {
      const key = slug + '-c' + ch.channel
      streams[key] = rtspUrl(nvr, ch.rtspPath)
    }
  }
  state.perNvr = perNvr
  const unreachableCount = perNvr.filter((i) => i.unreachable).length
  if (unreachableCount > 0) {
    state.lastError = unreachableCount === perNvr.length
      ? 'This PC cannot reach ANY NVR - it is not on the campus NVR network'
      : unreachableCount + ' of ' + perNvr.length + ' NVRs are not reachable from this PC'
    log('')
    log('====================================================================')
    log('  NETWORK PROBLEM: ' + state.lastError)
    log('')
    log('  The connector MUST run on a PC that is connected to the SAME')
    log('  network as the NVRs (192.168.100.x). It will keep watching and')
    log('  will connect the cameras by itself once the network is fixed.')
    log('')
    log('  HOW TO FIX (pick one):')
    log('   1. Connect THIS PC to the campus NVR network (cable or WiFi).')
    log('      A PC can be on both networks at once: WiFi for internet +')
    log('      one network cable into the NVR switch/router for cameras.')
    log('   2. OR copy this connector folder to any PC that IS inside the')
    log('      campus network, install Node.js there (nodejs.org), and run')
    log('      start.bat on that PC instead.')
    log('')
    log('  THE TEST: on this PC, open http://192.168.100.101 in a browser.')
    log('  When the Hikvision login page appears, the cameras will follow.')
    log('====================================================================')
    log('')
  }
  const allKeys = Object.keys(streams)
  if (allKeys.length === 0) { state.lastError = 'No candidate channels to probe; check NVR IPs and credentials in the portal'; log(state.lastError) }
  if (allKeys.length > 0) {
    await startGo2rtc(streams)
    log('probing ' + allKeys.length + ' candidate channel(s)')
    for (const item of perNvr) {
      for (const ch of item.channels) {
        const key = item.slug + '-c' + ch.channel
        if (item.unreachable) {
          // no point burning 12 seconds per channel on a network we cannot reach
          state.cameras[key] = { nvrId: null, online: false, lastBytes: 0, error: 'NVR ' + item.nvr.host + ' not reachable from this PC (check network)' }
          continue
        }
        const res = await probeChannel(key)
        state.cameras[key] = { nvrId: null, online: res.online, lastBytes: res.online ? Date.now() : 0, error: res.error }
        log('probe ' + key + ': ' + (res.online ? 'ONLINE' : 'offline (' + (res.error || '?') + ')'))
      }
    }
  }

  // register discovered cameras per NVR (only channels proven to stream)
  for (const item of perNvr) {
    const onlineChannels = []
    for (const ch of item.channels) {
      const key = item.slug + '-c' + ch.channel
      const st = state.cameras[key]
      if (st && st.online) onlineChannels.push({ channel: ch.channel, name: ch.name || '', online: true, rtspPath: ch.rtspPath })
    }
    if (onlineChannels.length > 0) {
      try {
        const rr = await registerCameras(item.nvr.id, onlineChannels)
        log('registered ' + item.nvr.name + ': ' + rr.created + ' created, ' + rr.updated + ' updated')
        for (const ch of onlineChannels) {
          const key = item.slug + '-c' + ch.channel
          state.cameras[key].nvrId = item.nvr.id
        }
      } catch (e) { log('register error for ' + item.nvr.name + ': ' + e.message) }
    } else {
      log('no online channels on ' + item.nvr.name + '; nothing registered yet')
    }
  }

  // start recording loops for online channels
  for (const key of Object.keys(state.cameras)) {
    if (state.cameras[key].online) recordLoop(key)
  }

  // channel map for smart events + event pollers per NVR + batch flush
  for (const item of perNvr) {
    for (const ch of item.channels) {
      state.channelToKey[item.nvr.id + ':' + ch.channel] = item.slug + '-c' + ch.channel
    }
  }
  for (const item of perNvr) { try { pollNvrEvents(item) } catch (e) { log('event poller error: ' + e.message) } }
  setInterval(() => { try { flushEvents() } catch (e) {} }, 5000)

  // public tunnel
  state.tunnelUrl = await startTunnel()
  if (!state.tunnelUrl) log('WARNING: tunnel URL not captured yet; heartbeats will retry')

  await heartbeat()
  setInterval(() => { heartbeat().catch((e) => log('heartbeat error: ' + e.message)) }, 15000)

  // re-discovery cycle: catch newly added channels and revive dead ones
  setInterval(async () => {
    try {
      if (!state.running || allKeys.length === 0) return
      for (const item of perNvr) {
        // cheap gate: skip the whole NVR while this PC cannot even reach it
        const up = await tcpProbe(item.nvr.host, item.nvr.httpPort, 3000)
        if (!up) continue
        const changed = []
        for (const ch of item.channels) {
          const key = item.slug + '-c' + ch.channel
          const st = state.cameras[key]
          if (!st) continue
          if (!st.online) {
            const res = await probeChannel(key)
            if (res.online) {
              st.online = true; st.error = null
              recordLoop(key)
              try { await registerCameras(item.nvr.id, [{ channel: ch.channel, name: ch.name || '', online: true, rtspPath: ch.rtspPath }]) } catch (e) {}
              log('recovered ' + key)
            } else {
              st.error = (res.error || 'offline').slice(0, 120)
            }
          }
          changed.push(key)
        }
      }
    } catch (e) { log('rediscovery error: ' + e.message) }
    try { runDiagnostics() } catch (e) {}
  }, 120000)

  log('connector fully started; ' + Object.values(state.cameras).filter((c) => c.online).length + ' camera(s) online')
}

process.on('SIGINT', () => { log('shutting down'); state.running = false; try { go2rtcProc && go2rtcProc.kill() } catch (e) {}; try { tunnelProc && tunnelProc.kill() } catch (e) {}; setTimeout(() => process.exit(0), 1500) })
process.on('unhandledRejection', (e) => { log('unhandled: ' + (e && e.message ? e.message : String(e))) })
process.on('uncaughtException', (e) => { try { log('caught internal error (connector keeps running): ' + (e && e.message ? e.message : String(e))) } catch (e2) {} })

main().catch((e) => { state.lastError = e.message; log('FATAL: ' + e.message); log('the connector keeps retrying every 60s'); setInterval(() => { main().catch(() => {}) }, 60000) })
`

const START_BAT = String.raw`@echo off
title CAUGHT ON CAMERA - Campus Connector
cd /d "%~dp0"
setlocal
where node >nul 2>nul
if %errorlevel%==0 (
  set RUNTIME=node
  goto run
)
where bun >nul 2>nul
if %errorlevel%==0 (
  set RUNTIME=bun
  goto run
)
echo.
echo  Node.js is required to run the connector.
echo  Install it from https://nodejs.org  (choose the LTS installer, next-next-finish)
echo  Then double-click this file again.
echo.
pause
exit /b 1
:run
echo Starting the campus connector with %RUNTIME% ...
%RUNTIME% connector.cjs
echo.
echo The connector stopped. Restarting in 10 seconds ...
echo (Close this window to stop the connector for good)
timeout /t 10 /nobreak >nul
goto run
`

const START_SH = String.raw`#!/usr/bin/env bash
cd "$(dirname "$0")"
RUNTIME=""
if command -v node >/dev/null 2>&1; then
  RUNTIME=node
elif command -v bun >/dev/null 2>&1; then
  RUNTIME=bun
else
  echo "Node.js is required: install from https://nodejs.org then run ./start.sh" >&2
  exit 1
fi
while true; do
  echo "Starting the campus connector with $RUNTIME ..."
  "$RUNTIME" connector.cjs
  echo ""
  echo "The connector stopped. Restarting in 10 seconds (press Ctrl+C again to stop it for good) ..."
  sleep 10 || exit 0
done
`

const README = `CAUGHT ON CAMERA - campus connector (built for Pine Hills)
============================================================

THE ONE REQUIREMENT (read this first)
  This connector must run on a PC that is connected to the SAME
  network as the NVRs. Your NVRs live on the campus network at
  192.168.100.x. The connector PC must be able to reach them.

  QUICK TEST on the connector PC:
    1. Open a browser and go to:  http://192.168.100.101
    2. If the Hikvision login page appears: you are on the right
       network and the cameras WILL work.
    3. If the page does not load: this PC is on the wrong network.
       Fix it one of these ways:
       - Connect the PC to the campus NVR network (cable or WiFi).
         A laptop can be on both at once: WiFi for internet + one
         network cable into the NVR switch/router for the cameras.
       - OR copy this connector folder to any PC that IS inside the
         campus network (for example the PC in the DVR/NVR room),
         install Node.js there, and run start.bat on that PC.

  The connector does NOT need any router port forwarding. It only
  makes outgoing connections (to the portal and to the NVRs), so
  keep it behind the normal firewall - that is the secure setup.

CONNECTING FROM A DIFFERENT NETWORK (TAILSCALE)
  If this PC is NOT on the NVR network and cannot be cabled into it,
  use Tailscale (free for personal use, tailscale.com):
    1. In the Admin Office: install Tailscale on an always-on device
       (any PC that stays on) and run:  tailscale up
       Then advertise the NVR subnet once:
         tailscale up --advertise-routes=192.168.100.0/24
       (use the ACTUAL NVR subnet - check it on the NVR network screen)
    2. In the Tailscale admin console (login.tailscale.com) approve
       that subnet route under Machines > ... > Edit route settings.
    3. On THIS PC: install Tailscale and run:  tailscale up
    4. Test: open http://192.168.100.101 in a browser. The Hikvision
       login page must appear. The connector then works unchanged -
       it only needs normal IP reachability, Tailscale provides it.
  Ordinary portal users NEVER need Tailscale: they watch through the
  portal and the Cloudflare tunnel, authenticated by the portal itself.

WHAT THIS IS
  A small service that runs on the campus PC (the one that stays on 24/7).
  It connects the portal to your two Hikvision NVRs:
    - NVR 1: 192.168.100.101
    - NVR 2: 192.168.100.100
  It automatically discovers EVERY camera channel on both NVRs, registers
  them in the portal, serves the live view, and records continuously.

SETUP (Windows)
  1. Unzip this whole folder anywhere on the campus PC (example: Desktop).
  2. If the PC has no Node.js: install it once from https://nodejs.org
     (the green LTS button, then next-next-finish).
  3. Double-click start.bat and leave the window open.
  4. Within a minute or two, every camera appears online in the portal.
     The black window must stay open (it is the connector). To start it
     automatically after reboot, put a shortcut to start.bat into the
     Startup folder: press Win+R, type shell:startup, press Enter.
  5. If the window says NVR UNREACHABLE, do the QUICK TEST above.
     Once the network is right, the connector picks the cameras up by
     itself within 2 minutes - no restart needed.

SETUP (Linux / Mac)
  1. Unzip, open a terminal in this folder.
  2. chmod +x start.sh && ./start.sh
  3. Leave the terminal open (or run it inside tmux/screen for 24/7).

WHAT IT DOES UNDER THE HOOD
  - Downloads two small helper programs on first run (go2rtc for video,
    cloudflared for the secure public tunnel). They are stored in bin/.
  - Reads the NVR logins already saved in the portal (never stored here).
  - Probes every channel: only channels that really stream get registered.
  - Records 60-second segments per camera into data/recordings/<camera>/
    and deletes segments older than 100 days (change COC_RETENTION_HOURS
    in .env).
  - Reconnects itself after network or power cuts, re-probes offline
    channels every 2 minutes, and start.bat restarts it if it ever stops.

IF THE HELPER DOWNLOAD FAILS OR FILES VANISH FROM bin\\
  Some campus networks block github.com, and some antivirus tools delete
  unsigned helper programs. The connector prints exact manual steps in
  that case. Short version:
    - go2rtc:   download go2rtc_win64.zip from
                https://github.com/AlexxIT/go2rtc/releases
                and extract go2rtc.exe into the bin\\ folder.
    - cloudflared: download cloudflared-windows-amd64.exe from
                https://github.com/cloudflare/cloudflared/releases
                rename it to cloudflared.exe and put it into bin\\.
    - Antivirus: Windows Security > Virus & threat protection >
                Manage settings > Exclusions > Add an exclusion >
                Folder > select this connector folder.

SECURITY
  - The public tunnel URL only serves video if the caller knows the
    media key or connector token from .env. Keep this folder private.
  - Nothing on the campus network is exposed to the internet: the
    connector only makes OUTGOING connections.
  - The token can be rotated any time from the portal Connector page
    (issuing a new package invalidates the old token).

TROUBLESHOOTING
  - NVR UNREACHABLE in the window: the PC is not on the NVR network.
    Do the QUICK TEST at the top of this file.
  - Camera shows offline but the NVR is reachable: confirm ISAPI is
    enabled on the NVR (Configuration > Network > Advanced Settings >
    Integration Protocol) and that the password in the portal matches.
  - All cameras offline: the NVR password may have changed; update it in
    the portal Infrastructure records, then restart this connector.
  - Check data/connector.log for details.
`

export const CONNECTOR_FILES: Record<string, string> = {
  'connector.cjs': CONNECTOR_MAIN,
  'start.bat': START_BAT,
  'start.sh': START_SH,
  'README.txt': README,
}
