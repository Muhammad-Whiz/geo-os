// The campus connector bundle, embedded as strings and served from
// POST /api/connector/package. The browser zips it client-side so the
// connector token never round-trips through a server-side archive.
//
// The connector is a zero-dependency Node script (Node 18+) that runs on the
// campus PC: it pulls the NVR fleet from this portal, discovers every camera
// channel (Hikvision ISAPI plus RTSP liveness probes), serves low-latency
// HLS/WebRTC through go2rtc behind an authenticated proxy, relays NVR
// recordings on demand (search via ISAPI, playback via RTSP), heartbeats
// camera liveness back to the portal, runs a LOCAL AI face detection pipeline
// on periodic snapshots (pure Node: jpeg-js + PICO cascade, no cloud), relays
// hardware FaceSnap events with their crops, and listens for ZKTeco biometric
// machines speaking the /iclock/cdata PUSH protocol. Since v2.0.0 it is a
// pure BRIDGE for video: permanent footage stays on the NVRs and the
// connector never archives video.

export const CONNECTOR_VERSION = '3.0.0'

// Face AI vendor libraries embedded for the connector package (generated,
// see scripts/gen-connector-libs.mjs and connector-libs.ts)
import { CONNECTOR_LIB_JPEG_SRC, CONNECTOR_LIB_PICO_SRC, CONNECTOR_LIB_FACEFINDER_B64 } from '@/lib/connector-libs'

// lib/facefinder.js: exports the trained PICO cascade as a Buffer.
const FACEFINDER_MODULE_SRC = [
  '/* lib/facefinder.js - PICO face cascade (github.com/nenadmarkus/pico, MIT). */',
  'module.exports = Buffer.from([',
  ...chunkBase64(CONNECTOR_LIB_FACEFINDER_B64),
  '].join(\'\'), \'base64\')',
  '',
].join('\n')

function chunkBase64(b64: string): string[] {
  const parts: string[] = []
  for (let i = 0; i < b64.length; i += 100000) parts.push('  ' + JSON.stringify(b64.slice(i, i + 100000)) + ',')
  return parts
}

const CONNECTOR_MAIN = String.raw`#!/usr/bin/env node
'use strict'
/*
 * CAUGHT ON CAMERA - campus connector
 * Runs on the campus PC (24/7), discovers every camera on the NVR fleet,
 * serves live streams and recordings, reports liveness to the portal, runs
 * local AI face detection on snapshots, relays hardware FaceSnap crops, and
 * speaks the ZKTeco /iclock/cdata PUSH protocol for biometric machines.
 * Zero npm dependencies. Node 18+ required. (CommonJS file: connector.cjs)
 */
const fs = require('fs')
const path = require('path')
const http = require('http')
const net = require('net')
const { spawn } = require('child_process')
const crypto = require('crypto')

const VERSION = '3.0.0'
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
const GO2RTC_PORT = parseInt(process.env.COC_GO2RTC_PORT || '1984', 10)
const PROXY_PORT = parseInt(process.env.COC_PROXY_PORT || '8080', 10)
const REC_PORT = parseInt(process.env.COC_REC_PORT || '8099', 10)

// ---------- face AI pipeline config (all local, nothing leaves campus except crops) ----------
const FACE_DISABLE = process.env.COC_FACE_DISABLE === '1'
const FACE_SNAPSHOT_SEC = Math.max(20, parseInt(process.env.COC_FACE_CAM_SEC || '90', 10)) // min seconds between snapshots of the same camera
const FACE_TICK_MS = Math.max(1000, parseInt(process.env.COC_FACE_TICK_MS || '4000', 10)) // one camera is processed per tick
const FACE_MAX_CROP = Math.min(200, Math.max(48, parseInt(process.env.COC_FACE_MAX_CROP || '96', 10))) // crop is downscaled to this many pixels
const FACE_THRESHOLD = parseFloat(process.env.COC_FACE_THRESHOLD || '5.0') // PICO accumulated confidence threshold
const FACE_DETECT_WIDTH = Math.min(720, Math.max(240, parseInt(process.env.COC_FACE_DETECT_WIDTH || '480', 10))) // detection runs on this width
const FACE_MAX_PER_SNAPSHOT = 12

// ---------- ZKTeco biometric machines (PUSH protocol) ----------
const ZK_DISABLE = process.env.COC_ZK_DISABLE === '1'
const ZK_PORT = parseInt(process.env.COC_ZK_PORT || '4210', 10)

// STORAGE RULE (v2.0.0): this connector is a BRIDGE, not a recorder. Permanent
// footage lives ONLY on the NVRs. The connector streams live video through
// go2rtc and relays NVR playback on demand; it never writes video files to
// disk. A data/recordings folder from connector v1.x may still exist with
// legacy local segments; they are listed as legacy and are never written to.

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
  channelToKey: {},   // nvrId:channel -> streamKey (for smart-event mapping)
  playbackStreams: {},// playbackKey -> createdAt (dynamic go2rtc streams for NVR playback)
  events: [],         // buffered detection events awaiting flush
  eventTimers: {},    // streamKey:kind -> last flush timestamp (10s throttle)
  faces: [],          // buffered face detections awaiting flush (crop + box)
  faceStats: { detected: 0, uploaded: 0, snapshots: 0, snapErrors: 0, lastSnapshotAt: null, lastError: null, startedAt: null },
  biometrics: [],     // buffered ZKTeco PUSH events awaiting flush
  zk: { listening: false, port: 0, devices: {}, lastError: null },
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
  return digestRequest('GET', url, null, user, pass, timeoutMs)
}

// Generic digest-auth request with method + body support. ISAPI recording
// search is a POST with an XML body, so GET-only helpers are not enough.
async function digestRequest(method, url, body, user, pass, timeoutMs) {
  const u = new URL(url)
  const full = u.pathname + u.search
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), timeoutMs || 8000)
  try {
    const opts = { method, signal: ac.signal, headers: {} }
    if (body) { opts.body = body; opts.headers['Content-Type'] = 'application/xml' }
    const first = await fetch(url, opts)
    if (first.status !== 401) return first
    const challenge = first.headers.get('www-authenticate') || ''
    if (!challenge) return first
    try { await first.arrayBuffer() } catch (e) {}
    const auth = digestHeader(method, full, challenge, user, pass)
    const ac2 = new AbortController()
    const timer2 = setTimeout(() => ac2.abort(), timeoutMs || 8000)
    try {
      const opts2 = { method, signal: ac2.signal, headers: { Authorization: auth } }
      if (body) { opts2.body = body; opts2.headers['Content-Type'] = 'application/xml' }
      return await fetch(url, opts2)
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

// ---------- NVR recordings: search, storage info, playback relay ----------
// All of this talks to the NVR and relays results. Nothing is written to disk.

function nvrSlug(nvr) {
  const words = (nvr.name || '').toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').trim().split(/\s+/)
  const num = words.filter((w) => /^\d+$/.test(w))
  const alpha = words.filter((w) => /^[a-z]{3,}$/.test(w)).slice(0, 1)
  return [...alpha, ...num].join('-') || 'nvr'
}

function findNvrBySlug(slug) {
  for (const item of state.perNvr || []) {
    if (item.slug === slug) return item.nvr
  }
  return null
}

// Hikvision ISAPI recording search (POST /ISAPI/ContentMgmt/search).
// Returns segments per channel: [{ channel, start, end }]
function hiFormat(d) {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z') // 20260212T090000Z
}
function searchBody(startISO, endISO, max) {
  return '<CMSearchDescription>' +
    '<searchID>C4-COC</searchID>' +
    '<searchResultPosition>0</searchResultPosition>' +
    '<maxResults>' + (max || 200) + '</maxResults>' +
    '<taxonomies>taxontology</taxonomies>' +
    '<timeSpanList><timeSpan>' +
    '<startTime>' + startISO + '</startTime>' +
    '<endTime>' + endISO + '</endTime>' +
    '</timeSpan></timeSpanList>' +
    '<metadataList>/metadata.xml/Tracks/myreceiver Tracks, /metadata.xml/CustomTracks/extension</metadataList>' +
    '</CMSearchDescription>'
}
function parseSearchResult(xml) {
  const segments = []
  const itemRe = /<searchMatchItem>[\s\S]*?<\/searchMatchItem>/g
  const tag = (block, name) => {
    const m = block.match(new RegExp('<' + name + '>([^<]*)<'))
    return m ? m[1].trim() : null
  }
  let m
  while ((m = itemRe.exec(xml))) {
    const block = m[0]
    const trackId = tag(block, 'trackID') || ''
    const tm = trackId.match(/(\d+)/)
    if (!tm) continue
    const trackNum = parseInt(tm[1], 10)
    const channel = Math.floor(trackNum / 100) // videoid_101 -> channel 1
    const start = tag(block, 'startTime')
    const end = tag(block, 'endTime')
    if (channel >= 1 && start && end) {
      segments.push({ channel, start, end })
    }
  }
  return segments
}
async function searchNvrRecordings(nvr, startISO, endISO, max) {
  const base = 'http://' + nvr.host + ':' + nvr.httpPort
  const res = await digestRequest('POST', base + '/ISAPI/ContentMgmt/search', searchBody(startISO, endISO, max), nvr.username || '', nvr.password || '', 15000)
  if (res.status === 401 || res.status === 403) throw new Error('NVR auth failed (' + res.status + ')')
  if (!res.ok) throw new Error('NVR search returned HTTP ' + res.status)
  const xml = await res.text()
  return parseSearchResult(xml)
}

// HDD + device facts (used by the portal NVR health cards and AI tools).
async function nvrSystemInfo(nvr) {
  const base = 'http://' + nvr.host + ':' + nvr.httpPort
  const info = { host: nvr.host, name: nvr.name || '', device: null, time: null, storage: null }
  try {
    const r = await digestFetch(base + '/ISAPI/System/deviceInfo', nvr.username || '', nvr.password || '', 8000)
    if (r.ok) {
      const xml = await r.text()
      info.device = {
        model: xmlTexts(xml, 'model')[0] || null,
        firmware: xmlTexts(xml, 'firmwareVersion')[0] || null,
        serial: xmlTexts(xml, 'serialNumber')[0] || null,
        deviceName: xmlTexts(xml, 'deviceName')[0] || null,
      }
    }
  } catch (e) {}
  try {
    const r = await digestFetch(base + '/ISAPI/System/time', nvr.username || '', nvr.password || '', 8000)
    if (r.ok) {
      const xml = await r.text()
      info.time = { localTime: xmlTexts(xml, 'localTime')[0] || null, timeZone: xmlTexts(xml, 'timeZone')[0] || null }
    }
  } catch (e) {}
  try {
    const r = await digestFetch(base + '/ISAPI/ContentMgmt/Storage', nvr.username || '', nvr.password || '', 8000)
    if (r.ok) {
      const xml = await r.text()
      const disks = []
      const re = /<HDD>[\s\S]*?<\/HDD>/g
      let m
      while ((m = re.exec(xml))) {
        const b = m[0]
        const num = (t) => { const v = parseInt(t, 10); return isNaN(v) ? null : v }
        disks.push({
          id: xmlTexts(b, 'id')[0] || null,
          name: xmlTexts(b, 'hddName')[0] || null,
          status: xmlTexts(b, 'status')[0] || null,
          type: xmlTexts(b, 'hddType')[0] || null,
          capacityGB: num(xmlTexts(b, 'capacity')[0]),
          freeGB: num(xmlTexts(b, 'freeSpace')[0]),
        })
      }
      if (disks.length > 0) info.storage = { disks }
    }
  } catch (e) {}
  return info
}

// Playback relay: register a temporary go2rtc stream that sources the NVR's
// RTSP playback endpoint for one channel + time window, then hand back the
// HLS/MP4 URLs the browser can open through the same authenticated proxy.
function playbackRtspUrl(nvr, channel, start, end) {
  const u = encodeURIComponent(nvr.username || '')
  const p = encodeURIComponent(nvr.password || '')
  return 'rtsp://' + u + ':' + p + '@' + nvr.host + ':' + nvr.rtspPort + '/Streaming/tracks/' + channel + '01?starttime=' + hiFormat(start) + '&endtime=' + hiFormat(end)
}
async function registerPlaybackStream(nvr, channel, start, end) {
  const key = 'pb-' + nvrSlug(nvr) + '-c' + channel + '-' + hiFormat(start)
  const src = playbackRtspUrl(nvr, channel, start, end)
  const res = await fetch('http://127.0.0.1:' + GO2RTC_PORT + '/api/streams?name=' + encodeURIComponent(key) + '&src=' + encodeURIComponent(src), { method: 'POST' })
  if (!res.ok) throw new Error('go2rtc rejected playback stream (' + res.status + ')')
  state.playbackStreams[key] = Date.now()
  return key
}
// Prune playback streams older than 10 minutes so go2rtc stays lean.
setInterval(() => {
  const cutoff = Date.now() - 10 * 60 * 1000
  for (const [key, at] of Object.entries(state.playbackStreams)) {
    if (at < cutoff) {
      fetch('http://127.0.0.1:' + GO2RTC_PORT + '/api/streams?name=' + encodeURIComponent(key), { method: 'DELETE' }).catch(() => {})
      delete state.playbackStreams[key]
    }
  }
}, 120000).unref()

function isoMs(iso) {
  const t = Date.parse(iso)
  return isNaN(t) ? null : t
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
    // --- NVR bridge endpoints (portal Recording Explorer + AI tools) ---
    if (u.pathname === '/recapi/nvr-search') {
      const slug = u.searchParams.get('nvr') || ''
      const startISO = u.searchParams.get('start') || ''
      const endISO = u.searchParams.get('end') || ''
      const onlyCh = parseInt(u.searchParams.get('channel') || '0', 10)
      const nvr = findNvrBySlug(slug)
      const handleErr = (msg) => {
        res.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, cors))
        return res.end(JSON.stringify({ ok: false, error: msg, segments: [] }))
      }
      if (!nvr) return handleErr('unknown NVR (not discovered by this connector)')
      if (!nvr.host) return handleErr('NVR has no IP address configured')
      const st = isoMs(startISO), en = isoMs(endISO)
      if (st === null || en === null) return handleErr('start and end must be ISO timestamps')
      if (en <= st) return handleErr('end must be after start')
      if (en - st > 24 * 3600 * 1000) return handleErr('window too large (max 24 hours per search)')
      searchNvrRecordings(nvr, new Date(st).toISOString(), new Date(en).toISOString(), 400)
        .then((segments) => {
          const filtered = onlyCh >= 1 ? segments.filter((s) => s.channel === onlyCh) : segments
          res.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, cors))
          res.end(JSON.stringify({ ok: true, nvr: slug, host: nvr.host, segments: filtered, source: 'nvr' }))
        })
        .catch((e) => handleErr((e.message || 'NVR search failed').slice(0, 200)))
      return
    }
    if (u.pathname === '/recapi/nvr-info') {
      const slug = u.searchParams.get('nvr') || ''
      const nvr = findNvrBySlug(slug)
      const handleErr = (msg) => {
        res.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, cors))
        return res.end(JSON.stringify({ ok: false, error: msg, info: null }))
      }
      if (!nvr) return handleErr('unknown NVR (not discovered by this connector)')
      if (!nvr.host) return handleErr('NVR has no IP address configured')
      nvrSystemInfo(nvr)
        .then((info) => {
          res.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, cors))
          res.end(JSON.stringify({ ok: true, info }))
        })
        .catch((e) => handleErr((e.message || 'NVR info failed').slice(0, 200)))
      return
    }
    if (u.pathname === '/playapi/create') {
      const slug = u.searchParams.get('nvr') || ''
      const ch = parseInt(u.searchParams.get('ch') || '0', 10)
      const startISO = u.searchParams.get('start') || ''
      const endISO = u.searchParams.get('end') || ''
      const nvr = findNvrBySlug(slug)
      const handleErr = (msg, code) => {
        res.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, cors))
        return res.end(JSON.stringify({ ok: false, error: msg }))
      }
      if (!nvr) return handleErr('unknown NVR (not discovered by this connector)')
      if (!nvr.host) return handleErr('NVR has no IP address configured')
      if (ch < 1) return handleErr('channel must be 1 or higher')
      const st = isoMs(startISO), en = isoMs(endISO)
      if (st === null || en === null) return handleErr('start and end must be ISO timestamps')
      if (en <= st) return handleErr('end must be after start')
      if (en - st > 120 * 60 * 1000) return handleErr('playback window too large (max 120 minutes)')
      registerPlaybackStream(nvr, ch, new Date(st), new Date(en))
        .then((key) => {
          res.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, cors))
          res.end(JSON.stringify({
            ok: true,
            stream: key,
            hls: '/api/stream.m3u8?src=' + encodeURIComponent(key),
            mp4: '/api/stream.mp4?src=' + encodeURIComponent(key),
            source: 'nvr',
          }))
        })
        .catch((e) => handleErr((e.message || 'playback setup failed').slice(0, 200)))
      return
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
      // legacy: v1.x connectors wrote local segments here; v2.0.0 never writes
      // video files. Permanent recordings live on the NVRs (see /recapi/nvr-search).
      return res.end(JSON.stringify({ src, files, legacy: true, note: files.length > 0 ? 'Legacy local segments from connector v1.x (read-only). Permanent recordings are on the NVR.' : null }))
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
    version: VERSION,
    storageMode: 'nvr-native',   // v2.0.0: permanent footage lives ONLY on the NVRs
    localArchive: 'disabled',    // the connector never writes video files
    tailscale: tsAddr ? 'connected' : (tailscaleCliCache ? 'installed_not_connected' : 'not_installed'),
    tailscaleIp: tsAddr || null,
    tunnel: state.tunnelUrl ? 'connected' : (state.running ? 'starting' : 'down'),
    tunnelUrl: state.tunnelUrl || null,
    face: {
      enabled: !FACE_DISABLE,
      libs: faceLibs ? 'loaded' : (FACE_DISABLE ? 'disabled' : 'loading'),
      snapshotSec: FACE_SNAPSHOT_SEC,
      threshold: FACE_THRESHOLD,
      snapshots: state.faceStats.snapshots,
      snapErrors: state.faceStats.snapErrors,
      facesQueued: state.faces.length,
      lastSnapshotAt: state.faceStats.lastSnapshotAt,
      lastError: state.faceStats.lastError,
    },
    zk: {
      listening: state.zk.listening,
      port: state.zk.port,
      devices: Object.values(state.zk.devices).map((d) => ({ serial: d.serial, ip: d.ip, lastSeen: d.lastSeen, punches: d.punches, registered: !!d.registered })),
      queued: state.biometrics.length,
      lastError: state.zk.lastError,
    },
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

// ---------- smart events (person / vehicle / motion / face via Hikvision alertStream) ----------
const EVENT_KINDS = {
  linedetection: 'line_crossing',
  fielddetection: 'region_intrusion',
  motiondetection: 'motion',
  vandalproof: 'tamper',
  videoloss: null,
  tamperdetection: 'tamper',
  facesnap: 'face',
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
            // hardware face detection: relay the crop the camera itself produced
            if (rawType === 'facesnap') {
              extractFaceSnap(nvr, block, key, at ? new Date(at) : new Date())
            }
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

// ---------- face AI pipeline (LOCAL, pure Node, no cloud) ----------
// Every camera with a working stream gets a periodic JPEG snapshot from the
// NVR ISAPI picture endpoint (digest auth). The snapshot is decoded with the
// bundled jpeg-js, downscaled, and scanned by the PICO face detector with the
// bundled cascade. For every detection the connector crops the face from the
// FULL-resolution snapshot, downscales it, and queues it for upload. Only the
// small crop leaves the campus PC; nothing is ever sent to an AI provider.
//
// Hardware faces are preferred when the camera reports them (facesnap events
// with an embedded crop, see extractFaceSnap below): that is the camera's own
// neural engine, and connector AI snapshots back it up on every channel.

let faceLibs = null // { jpeg, pico, cascade } | null
function loadFaceLibs() {
  if (faceLibs) return faceLibs
  try {
    const jpeg = require('./lib/jpeg.js')
    const pico = require('./lib/pico.js')
    const cascadeBytes = require('./lib/facefinder.js') // Buffer
    if (!jpeg || typeof jpeg.decode !== 'function') throw new Error('lib/jpeg.js missing decode()')
    if (!pico || typeof pico.detectFaces !== 'function') throw new Error('lib/pico.js missing detectFaces()')
    if (!cascadeBytes || cascadeBytes.length < 10000) throw new Error('lib/facefinder.js cascade missing (' + (cascadeBytes ? cascadeBytes.length : 0) + ' bytes)')
    const cascade = pico.unpackCascade(new Uint8Array(cascadeBytes))
    faceLibs = { jpeg, pico, cascade }
    log('face AI loaded: jpeg-js + PICO cascade (tdepth ' + cascade.tdepth + ', ' + cascade.ntrees + ' trees, ' + cascadeBytes.length + ' bytes)')
  } catch (e) {
    state.faceStats.lastError = ('face AI not available: ' + (e.message || e)).slice(0, 200)
    log('face AI DISABLED: ' + (e.message || e))
    faceLibs = null
  }
  return faceLibs
}

function clampInt(v, lo, hi) { return Math.min(hi, Math.max(lo, Math.trunc(v))) }

// Nearest-neighbour resize of an RGBA region into a square crop buffer.
function cropFaceRgba(rgba, width, height, box, outSize) {
  const cx = box.c, cy = box.r, size = box.s
  const half = size / 2
  // 40% margin around the detection square, clamped to the frame
  const x1 = clampInt(cx - half * 1.4, 0, width - 1)
  const y1 = clampInt(cy - half * 1.4, 0, height - 1)
  const x2 = clampInt(cx + half * 1.4, x1 + 1, width)
  const y2 = clampInt(cy + half * 1.4, y1 + 1, height)
  const sw = x2 - x1, sh = y2 - y1
  if (sw < 16 || sh < 16) return null
  const side = Math.max(sw, sh)
  const out = Buffer.alloc(outSize * outSize * 4)
  for (let oy = 0; oy < outSize; oy++) {
    const sy = y1 + Math.min(sh - 1, Math.floor(((oy * sh) / outSize) + ((sh - (outSize * sh) / outSize) / 2)))
    for (let ox = 0; ox < outSize; ox++) {
      const sx = x1 + Math.min(sw - 1, Math.floor(((ox * sw) / outSize) + ((sw - (outSize * sw) / outSize) / 2)))
      const si = (sy * width + sx) * 4
      const di = (oy * outSize + ox) * 4
      out[di] = rgba[si]; out[di + 1] = rgba[si + 1]; out[di + 2] = rgba[si + 2]; out[di + 3] = 255
    }
  }
  return { data: out, box: { x: x1, y: y1, w: sw, h: sh }, side }
}

// Downscale full RGBA to detection width (nearest neighbour, aspect preserved).
function downscaleRgba(rgba, width, height, targetW) {
  if (width <= targetW) return { data: rgba, width, height }
  const outW = targetW
  const outH = Math.max(1, Math.round((height * outW) / width))
  const out = new Uint8Array(outW * outH * 4)
  for (let oy = 0; oy < outH; oy++) {
    const sy = Math.min(height - 1, Math.floor((oy * height) / outH))
    for (let ox = 0; ox < outW; ox++) {
      const sx = Math.min(width - 1, Math.floor((ox * width) / outW))
      const si = (sy * width + sx) * 4
      const di = (oy * outW + ox) * 4
      out[di] = rgba[si]; out[di + 1] = rgba[si + 1]; out[di + 2] = rgba[si + 2]; out[di + 3] = 255
    }
  }
  return { data: out, width: outW, height: outH }
}

// Which ISAPI picture endpoint works per NVR: remember once, reuse always.
const snapPathByNvr = {}
async function fetchSnapshot(nvr, channel) {
  const base = 'http://' + nvr.host + ':' + nvr.httpPort
  const paths = snapPathByNvr[nvr.id] ? [snapPathByNvr[nvr.id]] : [
    '/ISAPI/Streaming/channels/' + channel + '01/picture',
    '/ISAPI/ContentMgmt/StreamingProxy/channels/' + channel + '01/picture?videoResolutionWidth=1920&videoResolutionHeight=1080',
  ]
  for (const p of paths) {
    try {
      const r = await digestFetch(base + p, nvr.username || '', nvr.password || '', 9000)
      if (!r.ok) continue
      const buf = Buffer.from(await r.arrayBuffer())
      if (buf.length < 2000) continue
      if (buf[0] !== 0xff || buf[1] !== 0xd8) continue // must be JPEG
      snapPathByNvr[nvr.id] = p
      return buf
    } catch (e) {}
  }
  return null
}

// One camera per tick, round-robin over online channels.
let faceCursor = 0
async function faceTick() {
  const libs = loadFaceLibs()
  if (!libs || FACE_DISABLE) return
  if (state.faceStats.startedAt === null) state.faceStats.startedAt = new Date().toISOString()
  const entries = Object.entries(state.cameras).filter(([, c]) => c.online)
  if (entries.length === 0) return
  const now = Date.now()
  let picked = null
  for (let i = 0; i < entries.length; i++) {
    const idx = (faceCursor + i) % entries.length
    const [key, cam] = entries[idx]
    if (now - (cam.lastFaceAt || 0) >= FACE_SNAPSHOT_SEC * 1000) { picked = { key, cam, idx }; break }
  }
  if (!picked) return
  faceCursor = (picked.idx + 1) % entries.length
  picked.cam.lastFaceAt = now
  const nvrId = picked.cam.nvrId
  const item = (state.perNvr || []).find((i) => i.nvr.id === nvrId)
  if (!item || item.unreachable || !item.nvr.host) return
  const channel = picked.key.split('-c')[1]
  const ch = parseInt(channel, 10) || 1
  const snap = await fetchSnapshot(item.nvr, ch)
  if (!snap) {
    state.faceStats.snapErrors++
    state.faceStats.lastError = 'snapshot failed for ' + picked.key
    return
  }
  try {
    const full = libs.jpeg.decode(snap, { useTArray: true })
    const small = downscaleRgba(full.data, full.width, full.height, FACE_DETECT_WIDTH)
    const t0 = Date.now()
    const faces = libs.pico.detectFaces(libs.cascade, small.data, small.width, small.height, { threshold: FACE_THRESHOLD, startFrac: 0.15 })
    state.faceStats.snapshots++
    state.faceStats.lastSnapshotAt = new Date().toISOString()
    if (faces.length > 0) {
      log('face AI: ' + faces.length + ' face(s) on ' + picked.key + ' (' + (Date.now() - t0) + 'ms detect)')
      const scaleBack = full.width / small.width
      for (const d of faces.slice(0, FACE_MAX_PER_SNAPSHOT)) {
        const cropSize = Math.min(FACE_MAX_CROP, Math.round(d.s * scaleBack))
        const crop = cropFaceRgba(full.data, full.width, full.height, { r: d.r * (full.height / small.height), c: d.c * scaleBack, s: d.s * scaleBack }, cropSize)
        if (!crop) continue
        let encoded = null
        try {
          const enc = libs.jpeg.encode({ data: crop.data, width: cropSize, height: cropSize }, 65)
          encoded = Buffer.from(enc.data).toString('base64')
        } catch (e) { continue }
        queueFace({
          camera: picked.key,
          source: 'connector_ai',
          boxX: (crop.box.x / full.width) * 100,
          boxY: (crop.box.y / full.height) * 100,
          boxW: (crop.box.w / full.width) * 100,
          boxH: (crop.box.h / full.height) * 100,
          score: Math.min(0.99, d.q / 100),
          jpeg: encoded,
          width: cropSize,
          height: cropSize,
          at: new Date().toISOString(),
        })
        state.faceStats.detected++
      }
      queueEvent(picked.key, 'face', Math.min(faces.length, 99), new Date())
    }
    state.faceStats.lastError = null
  } catch (e) {
    state.faceStats.snapErrors++
    state.faceStats.lastError = ('detect failed: ' + (e.message || e)).slice(0, 200)
  }
}

function queueFace(face) {
  if (!face.camera || !face.jpeg) return
  state.faces.push(face)
  if (state.faces.length > 60) state.faces.splice(0, state.faces.length - 60)
}

async function flushFaces() {
  if (state.faces.length === 0) return
  const batch = state.faces.splice(0, 40)
  try {
    const r = await api('/api/connector/faces', { faces: batch })
    if (!r.ok) { log('face flush failed ' + r.status) }
    else {
      const j = await r.json().catch(() => ({}))
      state.faceStats.uploaded += j.stored || 0
    }
  } catch (e) {
    log('face flush error: ' + (e.message || e))
    if (state.faces.length < 200) state.faces.unshift(...batch.slice(0, 20)) // retry the freshest half
  }
}

// Hardware FaceSnap: the camera's own face engine reports the crop either as
// an embedded base64 JPEG (facePicBuf) or as a picture URL to fetch with the
// NVR login. Both are downscaled and relayed as source=nvr_facesnap.
function extractFaceSnap(nvr, block, streamKey, at) {
  if (!streamKey) return
  const pass = (buf, via) => {
    try {
      const libs = loadFaceLibs()
      let data = buf
      if (libs) {
        // downscale through decode+encode when possible; pass through raw if not
        try {
          const img = libs.jpeg.decode(data, { useTArray: true })
          const small = downscaleRgba(img.data, img.width, img.height, 160)
          const enc = libs.jpeg.encode({ data: small.data, width: small.width, height: small.height }, 65)
          data = Buffer.from(enc.data)
        } catch (e) { /* raw crop still uploaded */ }
      }
      const b64 = data.toString('base64')
      if (b64.length < 500 || b64.length > 200000) return
      queueFace({ camera: streamKey, source: 'nvr_facesnap', jpeg: b64, score: null, at: at.toISOString() })
      state.faceStats.detected++
      log('facesnap relayed (' + via + ', ' + b64.length + ' b64 chars)')
    } catch (e) {}
  }
  const mBuf = block.match(/<facePicBuf>([\s\S]*?)<\/facePicBuf>/i)
  if (mBuf && mBuf[1].trim().length > 100) {
    const raw = mBuf[1].replace(/\s+/g, '')
    try { pass(Buffer.from(raw, 'base64'), 'embedded') } catch (e) {}
    return
  }
  const mUrl = block.match(/<facePicUrl>([\s\S]*?)<\/facePicUrl>/i)
  if (mUrl && mUrl[1].trim()) {
    let urlPath = mUrl[1].trim()
    const am = urlPath.match(/^https?:\/\/[^/]+(\/.*)$/i)
    if (am) urlPath = am[1]
    if (urlPath.startsWith('/')) {
      const base = 'http://' + nvr.host + ':' + nvr.httpPort
      digestFetch(base + urlPath, nvr.username || '', nvr.password || '', 9000)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('facePicUrl http ' + r.status))))
        .then((ab) => pass(Buffer.from(ab), 'url'))
        .catch((e) => log('facesnap fetch failed: ' + (e.message || e).slice(0, 120)))
    }
  }
}

// ---------- ZKTeco biometric machines (/iclock/cdata PUSH protocol) ----------
// Real PUSH protocol server: biometric machines (attendance, face, access)
// are configured with the campus PC address (http://<pc>:' + ZK_PORT) and
// they push register/heartbeat/punch data here. Parsed rows are forwarded to
// the portal. This listener accepts only plain PUSH data; it never exposes
// NVR credentials or anything else.
let zkServer = null
function normalizeZkTime(t) {
  const m = (t || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/)
  if (m) return new Date(m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':' + m[6]).toISOString()
  const p = Date.parse(t)
  return isNaN(p) ? new Date().toISOString() : new Date(p).toISOString()
}
function queueBiometric(ev) {
  state.biometrics.push(ev)
  if (state.biometrics.length > 300) state.biometrics.splice(0, state.biometrics.length - 300)
}
async function flushBiometrics() {
  if (state.biometrics.length === 0) return
  const batch = state.biometrics.splice(0, 100)
  try {
    const r = await api('/api/connector/biometric', { events: batch })
    if (!r.ok) log('biometric flush failed ' + r.status)
  } catch (e) {
    log('biometric flush error: ' + (e.message || e))
  }
}
const ZK_VERIFY_LABELS = { 1: 'fingerprint', 15: 'face', 3: 'password', 4: 'card', 2: 'pin' }
function startZkListener() {
  if (ZK_DISABLE) return Promise.resolve(null)
  const server = http.createServer((req, res) => {
    try {
      const u = new URL(req.url, 'http://x')
      const sn = (u.searchParams.get('SN') || '').trim()
      if (!sn) { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('ERR:no-serial') }
      const ip = (req.socket.remoteAddress || '').replace('::ffff:', '')
      const dev = state.zk.devices[sn] || (state.zk.devices[sn] = { serial: sn, ip, firstSeen: new Date().toISOString(), lastSeen: null, punches: 0, registered: false })
      dev.ip = ip
      dev.lastSeen = new Date().toISOString()
      const table = (u.searchParams.get('table') || '').toUpperCase()
      if (req.method === 'GET') {
        if (!dev.registered) {
          dev.registered = true
          queueBiometric({ serial: sn, kind: 'register', detail: { ip } })
          log('ZKTeco device registered: SN ' + sn + ' from ' + ip)
        } else if (!table) {
          queueBiometric({ serial: sn, kind: 'heartbeat', detail: { ip } })
        }
        res.writeHead(200, { 'Content-Type': 'text/plain' })
        return res.end('OK\nServerVer=3.0.0\nErrorDelay=60\nRequestDelay=10\nTransInterval=1\nTransFlags=0\nRealTime=1\nEncrypt=0')
      }
      // POST: transaction push
      let body = ''
      req.on('data', (chunk) => { body += chunk.toString('binary'); if (body.length > 4000000) req.destroy() })
      req.on('end', () => {
        if (table === 'ATTLOG' || (!table && /\d+\t\d{4}-\d{2}-\d{2}/.test(body))) {
          for (const line of body.split('\n')) {
            const t = line.split('\t')
            if (t.length < 4 || !t[0].trim()) continue
            const verify = parseInt(t[3], 10) || 0
            state.zk.devices[sn].punches++
            queueBiometric({
              serial: sn,
              kind: 'punch',
              personPin: t[0].trim(),
              at: normalizeZkTime(t[1]),
              detail: { status: parseInt(t[2], 10) || 0, verify, verifyLabel: ZK_VERIFY_LABELS[verify] || null, workcode: parseInt(t[5], 10) || 0 },
            })
          }
          log('ZKTeco ATTLOG: ' + body.split('\n').filter((l) => l.trim()).length + ' row(s) from SN ' + sn)
        } else if (table === 'USERINFO' || table === 'USER') {
          queueBiometric({ serial: sn, kind: 'userinfo', detail: { rows: body.split('\n').filter((l) => l.trim()).length } })
        } else if (table === 'OPLOG') {
          queueBiometric({ serial: sn, kind: 'enroll', detail: { op: (body.match(/(?:OPLOG|UPDATE|INSERT|DELETE)[\t ]+(\w+)/) || [null, 'unknown'])[1], bytes: body.length } })
        } else if (table) {
          queueBiometric({ serial: sn, kind: 'other', detail: { table, bytes: body.length } })
        }
        res.writeHead(200, { 'Content-Type': 'text/plain' })
        res.end('OK')
      })
    } catch (e) {
      try { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('OK') } catch (e2) {}
    }
  })
  return new Promise((resolve) => {
    server.listen(ZK_PORT, '0.0.0.0', () => {
      state.zk.listening = true
      state.zk.port = ZK_PORT
      log('ZKTeco PUSH listener on 0.0.0.0:' + ZK_PORT + ' (configure machines with http://<this-pc-ip>:' + ZK_PORT + ')')
      zkServer = server
      resolve(server)
    })
    server.on('error', (e) => { state.zk.lastError = ('ZK listener: ' + e.message).slice(0, 160); resolve(null) })
  })
}

async function main() {
  log('connector ' + VERSION + ' starting (bridge mode: max channel ' + MAX_CHANNEL + ', storage stays on the NVRs)')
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
    const slug = nvrSlug(nvr)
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
          state.cameras[key] = { nvrId: null, channel: ch.channel, online: false, lastBytes: 0, error: 'NVR ' + item.nvr.host + ' not reachable from this PC (check network)' }
          continue
        }
        const res = await probeChannel(key)
        state.cameras[key] = { nvrId: null, channel: ch.channel, online: res.online, lastBytes: res.online ? Date.now() : 0, error: res.error }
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

  // probe offline channels periodically so recovery needs no restart (no local
  // recording anymore: NVRs hold the recordings, this PC is only a bridge)
  for (const item of perNvr) {
    for (const ch of item.channels) {
      state.channelToKey[item.nvr.id + ':' + ch.channel] = item.slug + '-c' + ch.channel
    }
  }
  for (const item of perNvr) { try { pollNvrEvents(item) } catch (e) { log('event poller error: ' + e.message) } }
  setInterval(() => { try { flushEvents() } catch (e) {} }, 5000)

  // face AI pipeline (local PICO detection on periodic snapshots) + flush
  if (!FACE_DISABLE) {
    setInterval(() => { try { faceTick().catch((e) => log('face tick error: ' + (e.message || e))) } catch (e) {} }, FACE_TICK_MS)
    setInterval(() => { try { flushFaces() } catch (e) {} }, 5000)
    log('face AI pipeline active: one camera every ' + (FACE_TICK_MS / 1000) + 's, per-camera every ' + FACE_SNAPSHOT_SEC + 's, threshold ' + FACE_THRESHOLD)
  }

  // ZKTeco biometric PUSH listener + flush
  try { await startZkListener() } catch (e) { state.zk.lastError = ('ZK start failed: ' + (e.message || e)).slice(0, 160) }
  setInterval(() => { try { flushBiometrics() } catch (e) {} }, 10000)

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

process.on('SIGINT', () => { log('shutting down'); state.running = false; try { go2rtcProc && go2rtcProc.kill() } catch (e) {}; try { tunnelProc && tunnelProc.kill() } catch (e) {}; try { zkServer && zkServer.close() } catch (e) {}; setTimeout(() => process.exit(0), 1500) })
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

const README = `CAUGHT ON CAMERA - campus connector v3.0.0 (bridge + face AI edition)
======================================================================

THE ONE REQUIREMENT (read this first)
  This connector must run on a PC that is connected to the SAME
  network as the NVRs. Your three NVRs live on the campus network
  at 192.168.100.x:
    - NVR 1: 192.168.100.101
    - NVR 2: 192.168.100.102
    - NVR 3: 192.168.100.103

  QUICK TEST on the connector PC:
    1. Open a browser and go to:  http://192.168.100.101
    2. If the Hikvision login page appears: you are on the right
       network and the cameras WILL work.
    3. If the page does not load: this PC is on the wrong network.
       Fix it one of these ways:
       - Connect the PC to the campus NVR network. The Admin Office
         network is already linked to the Computer Lab by Ethernet,
         so a PC in the Lab should normally reach the NVRs.
       - OR use Tailscale (section below).

STORAGE RULE (what changed in v2.0.0)
  The NVRs are the ONLY permanent recording storage. This connector
  is a BRIDGE: it streams live video and reads recordings straight
  from the NVRs on demand. It NEVER writes video files to disk.
  - If you upgraded from v1.x, the old data/recordings folder may
    still hold legacy segments. The connector leaves them untouched
    (read-only). Delete that folder by hand when you no longer need
    the legacy copies to reclaim disk space.
  - Recording search and playback in the portal read the NVRs
    directly. If an NVR cannot supply footage for a time window,
    the portal says so instead of pretending.

SETUP (Windows)
  1. Unzip this whole folder anywhere on the campus PC (example: Desktop).
  2. If the PC has no Node.js: install it once from https://nodejs.org
     (the green LTS button, then next-next-finish).
  3. Double-click start.bat and leave the window open.
  4. Within a minute or two, every camera appears online in the portal.
  5. AUTOMATIC START AFTER REBOOT: double-click install-autostart.bat
     once. It registers a Windows scheduled task so the connector
     starts by itself every time the PC boots or the user logs on.
     Use remove-autostart.bat to undo it.

SETUP (Linux / Mac)
  1. Unzip, open a terminal in this folder.
  2. chmod +x start.sh && ./start.sh
  3. Leave the terminal open (or run it inside tmux/screen for 24/7).

WHAT IT DOES UNDER THE HOOD
  - Downloads two small helper programs on first run (go2rtc for video,
    cloudflared for the secure public tunnel). They are stored in bin/.
  - Reads the NVR logins already saved in the portal (never stored here).
  - Probes every channel: only channels that really stream get registered.
  - Serves live video (HLS) through an authenticated proxy + tunnel.
  - Searches NVR recordings (Hikvision ISAPI) and relays NVR playback
    (RTSP) on demand. Nothing is stored locally.
  - Reports NVR health: model, firmware, time and HDD capacity/free space.
  - Reconnects itself after network or power cuts, re-probes offline
    channels every 2 minutes, and start.bat restarts it if it ever stops.

FACE AI (new in v3.0.0, runs 100% locally on this PC)
  Every online camera gets a periodic JPEG snapshot from the NVR (ISAPI
  picture endpoint, every 90 seconds by default). The bundled PICO face
  detector (a real published algorithm, no cloud, no API keys) scans each
  snapshot and every detected face is cropped, downscaled to ~96 pixels
  and uploaded to the portal with its position and confidence.
  - Nothing leaves this PC except the small face crops. Snapshots and
    full frames are processed in memory and never written to disk.
  - When a camera detects a face itself (Hikvision FaceSnap smart event,
    available on smart cameras), that hardware crop is relayed too and
    marked as hardware-detected in the portal.
  - Tune it in .env: COC_FACE_CAM_SEC (seconds per camera),
    COC_FACE_THRESHOLD (higher = fewer false positives), COC_FACE_DISABLE=1
    (turn the whole pipeline off).

ZKTECO BIOMETRIC MACHINES (new in v3.0.0)
  This PC also listens on port 4210 for ZKTeco machines speaking the
  standard /iclock/cdata PUSH protocol (attendance, face terminals).
  To connect a machine: in the machine's menu set the Cloud Server /
  Server Address to THIS PC's LAN IP and the port to 4210. The machine
  then registers itself, heartbeats, and pushes punches/records; the
  connector forwards them to the portal in real time.
  - Punch rows keep the verified method: fingerprint, face, card or PIN.
  - Set COC_ZK_DISABLE=1 in .env if you do not use biometric machines.
  - Windows firewall may ask for permission the first time - allow it on
    private networks so the machines on the campus LAN can reach this PC.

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

CONNECTING FROM A DIFFERENT NETWORK (TAILSCALE)
  If the bridge PC is NOT on the NVR network and cannot be cabled into
  it, use Tailscale (free, tailscale.com):
    1. In the Admin Office: install Tailscale on an always-on device
       and run:  tailscale up --advertise-routes=192.168.100.0/24
       (use the ACTUAL NVR subnet - check it on the NVR network screen)
    2. In the Tailscale admin console (login.tailscale.com) approve
       that subnet route under Machines > ... > Edit route settings.
    3. On THIS PC: install Tailscale and run:  tailscale up
    4. Test: open http://192.168.100.101 in a browser. The Hikvision
       login page must appear. The connector then works unchanged -
       it only needs normal IP reachability, Tailscale provides it.
  Ordinary portal users NEVER need Tailscale: they watch through the
  portal and the Cloudflare tunnel, authenticated by the portal itself.

NVR PLAYBACK REQUIREMENTS
  Playback reads recordings from the NVRs over RTSP. On the NVR make
  sure RTSP is enabled (Configuration > Network > Advanced Settings >
  Integration Protocol) and that the NVR records normally (HDD healthy,
  cameras assigned to channels). If a firmware refuses RTSP playback,
  the portal will say "the NVR cannot supply this window" - that is a
  hardware/firmware limitation, not a portal bug. Report the NVR model
  and firmware so it can be checked against the Hikvision spec sheet.

SECURITY
  - The public tunnel URL only serves video if the caller knows the
    media key or connector token from .env. Keep this folder private.
  - Nothing on the campus network is exposed to the internet: the
    connector only makes OUTGOING connections (plus the local port 4210
    listener that ONLY ZKTeco machines on your LAN use).
  - The token can be rotated any time from the portal Connector page
    (issuing a new package invalidates the old token).
  - Face crops and biometric punch data never touch any third-party AI
    service: the face pipeline is pure Node code running on this PC.

TROUBLESHOOTING
  - NVR UNREACHABLE in the window: the PC is not on the NVR network.
    Do the QUICK TEST at the top of this file.
  - Camera shows offline but the NVR is reachable: confirm ISAPI is
    enabled on the NVR (Configuration > Network > Advanced Settings >
    Integration Protocol) and that the password in the portal matches.
  - All cameras offline: the NVR password may have changed; update it in
    the portal Infrastructure records, then restart this connector.
  - Recording search returns nothing: check the NVR actually records
    (playback inside the NVR web UI works?), then check the time window.
  - Check data/connector.log for details.
`

const INSTALL_AUTOSTART_BAT = `@echo off
title CAUGHT ON CAMERA - Enable automatic start
cd /d "%~dp0"
echo This registers a Windows scheduled task that starts the campus
echo connector automatically every time this PC boots / you log on.
echo Task name: CaughtOnCameraConnector
choice /c YN /m "Register the automatic start task now"
if errorlevel 2 (
  echo Cancelled. Nothing was changed.
  pause
  exit /b 0
)
set SCRIPT="%~dp0start.bat"
schtasks /create /tn "CaughtOnCameraConnector" /tr "%SCRIPT%" /sc onlogon /rl limited /f
if %errorlevel%==0 (
  echo.
  echo Done. The connector will now start automatically after every reboot.
  echo To undo: double-click remove-autostart.bat
) else (
  echo.
  echo Could not create the task. Try running this file as administrator
  echo (right-click > Run as administrator), or keep using start.bat manually
  echo with a shortcut in the Startup folder: press Win+R, type shell:startup
)
echo.
pause
`

const REMOVE_AUTOSTART_BAT = `@echo off
title CAUGHT ON CAMERA - Remove automatic start
echo Removing the CaughtOnCameraConnector scheduled task...
schtasks /delete /tn "CaughtOnCameraConnector" /f
if %errorlevel%==0 (
  echo Done. The connector no longer starts automatically.
) else (
  echo No task found (automatic start was probably never installed).
)
echo.
pause
`

export const CONNECTOR_FILES: Record<string, string> = {
  'connector.cjs': CONNECTOR_MAIN,
  'start.bat': START_BAT,
  'start.sh': START_SH,
  'install-autostart.bat': INSTALL_AUTOSTART_BAT,
  'remove-autostart.bat': REMOVE_AUTOSTART_BAT,
  'README.txt': README,
  // Face AI libraries (generated embed, see connector-libs.ts)
  'lib/jpeg.js': CONNECTOR_LIB_JPEG_SRC,
  'lib/pico.js': CONNECTOR_LIB_PICO_SRC,
  'lib/facefinder.js': FACEFINDER_MODULE_SRC,
}
