// One-shot upstream validation for the logistics vertical (not a deliverable):
// 1) the Overpass union query at Rotterdam 25 km, 2) Open-Meteo ops weather gusts.
import dns from 'node:dns';
import net from 'node:net';
dns.setDefaultResultOrder('ipv4first');
net.setDefaultAutoSelectFamily(false);

const BBOX = '50.24,3.37,52.66,4.91';
const q =
  `[out:json][timeout:25];(` +
  `node["building"="warehouse"](${BBOX});way["building"="warehouse"](${BBOX});` +
  `node["industrial"="warehouse"](${BBOX});way["industrial"="warehouse"](${BBOX});` +
  `node["landuse"="port"](${BBOX});way["landuse"="port"](${BBOX});` +
  `node["industrial"="port"](${BBOX});way["industrial"="port"](${BBOX});` +
  `node["amenity"="ferry_terminal"](${BBOX});way["amenity"="ferry_terminal"](${BBOX});` +
  `node["railway"="yard"](${BBOX});way["railway"="yard"](${BBOX});` +
  `node["aeroway"="aerodrome"](${BBOX});way["aeroway"="aerodrome"](${BBOX});` +
  `);out center 300;`;
const eps = ['https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass-api.de/api/interpreter'];
for (const ep of eps) {
  try {
    const r = await fetch(ep, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'data=' + encodeURIComponent(q),
      signal: AbortSignal.timeout(40000),
    });
    if (!r.ok) { console.log(ep, 'HTTP', r.status); continue; }
    const j = await r.json();
    const els = j.elements ?? [];
    const c = {};
    let named = 0;
    for (const e of els) {
      const t = e.tags ?? {};
      const k = t.building || t.industrial || t.landuse || t.amenity || t.railway || t.aeroway;
      c[k] = (c[k] ?? 0) + 1;
      if (t.name) named++;
    }
    console.log(ep, 'OK elements:', els.length, 'remark:', j.remark ?? 'none', JSON.stringify(c), 'named:', named);
    const sample = els.filter((e) => e.tags?.name && e.tags?.landuse === 'port').slice(0, 3).map((e) => e.tags.name);
    console.log('sample port names:', sample);
    break;
  } catch (e) {
    console.log(ep, 'FAIL', e.message);
  }
}
// ops weather gusts (Open-Meteo forecast, keyless)
const wr = await fetch('https://api.open-meteo.com/v1/forecast?latitude=51.9494&longitude=4.1395&current=wind_speed_10m,wind_gusts_10m,precipitation&daily=wind_gusts_10m_max,precipitation_sum&forecast_days=7&timezone=auto', { signal: AbortSignal.timeout(20000) });
const wj = await wr.json();
console.log('ops weather HTTP', wr.status, 'current:', JSON.stringify(wj.current), 'daily gusts:', JSON.stringify(wj.daily?.wind_gusts_10m_max));
