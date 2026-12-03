// Regenerates src/lib/connector-libs.ts, the embedded vendor libraries that
// ship inside the campus connector package (lib/jpeg.js, lib/pico.js,
// lib/facefinder.js).
//
// Sources (all free licenses, fetched once and committed in connector-libs.ts):
//   jpeg-js    https://github.com/jpeg-js/jpeg-js           (BSD 3-Clause)
//   pico port  https://github.com/nenadmarkus/pico          (MIT, rnt/picornt.c)
//   cascade    https://github.com/nenadmarkus/pico rnt/cascades/facefinder (MIT)
//
// Usage: drop the three raw sources into /tmp as jpeg-lib.js (decoder.js +
// encoder.js bundle), pico-connector.js and facefinder.bin, then run:
//   node scripts/gen-connector-libs.mjs
//
// The generated module is plain TypeScript: three exported string constants,
// safe JSON-escaped, no template literals (vendor code may contain backticks).

import { readFileSync, writeFileSync, existsSync } from 'node:fs'

const SRC_JPEG = '/tmp/jpeg-lib.js'
const SRC_PICO = '/tmp/pico-connector.js'
const SRC_CASCADE = '/tmp/facefinder.bin'

for (const p of [SRC_JPEG, SRC_PICO, SRC_CASCADE]) {
  if (!existsSync(p)) {
    console.error(`missing ${p}; see the header of this script for the source list`)
    process.exit(1)
  }
}

const jpegSrc = readFileSync(SRC_JPEG, 'utf8')
const picoSrc = readFileSync(SRC_PICO, 'utf8')
const b64 = readFileSync(SRC_CASCADE).toString('base64')

const chunk = []
for (let i = 0; i < b64.length; i += 100000) chunk.push(b64.slice(i, i + 100000))

const out = [
  '// Embedded vendor libraries for the campus connector face pipeline (v3.0.0).',
  '// GENERATED FILE: do not edit by hand. Regenerate with scripts/gen-connector-libs.mjs.',
  '//',
  '// - jpeg.js: jpeg-js bundled (BSD 3-Clause, https://github.com/jpeg-js/jpeg-js)',
  '// - pico.js: PICO face detector Node port (MIT, (c) 2013 Nenad Markus,',
  '//   github.com/nenadmarkus/pico, port of rnt/picornt.c)',
  '// - facefinder: trained PICO face cascade (github.com/nenadmarkus/pico,',
  '//   rnt/cascades/facefinder, MIT). 239,632 bytes, base64.',
  '',
  'const CONNECTOR_LIB_JPEG_SRC: string = ' + JSON.stringify(jpegSrc),
  '',
  'const CONNECTOR_LIB_PICO_SRC: string = ' + JSON.stringify(picoSrc),
  '',
  'const CONNECTOR_LIB_FACEFINDER_CHUNKS: string[] = [',
  ...chunk.map((c) => '  ' + JSON.stringify(c) + ','),
  ']',
  '',
  'const CONNECTOR_LIB_FACEFINDER_B64: string = CONNECTOR_LIB_FACEFINDER_CHUNKS.join(\'\')',
  '',
  'export { CONNECTOR_LIB_JPEG_SRC, CONNECTOR_LIB_PICO_SRC, CONNECTOR_LIB_FACEFINDER_B64 }',
]

writeFileSync('src/lib/connector-libs.ts', out.join('\n') + '\n')
console.log('wrote src/lib/connector-libs.ts (' + Math.round((out.join('\n').length + 1) / 1024) + ' KB, ' + chunk.length + ' cascade chunks)')
