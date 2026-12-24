// Packs every star visible to the naked eye into site/data/stars.b64.
// Input: stars.8.json from https://github.com/ofrohn/d3-celestial (BSD-3-Clause), compiled from
// XHIP, the Extended Hipparcos Compilation (Anderson & Francis 2012, VizieR V/137D).
// Usage: node tools/data/pack-stars.js path/to/stars.8.json
//
// Six bytes per star, brightest first, little-endian:
//   uint16 right ascension (0–360°), int16 declination (±90°), uint8 (magnitude + 2) × 25, int8 B−V color × 50
import { readFile, writeFile } from 'node:fs/promises';

const FAINTEST = 6.5;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

const stars = JSON.parse(await readFile(process.argv[2], 'utf8'))
  .features.map(({ geometry, properties }) => ({
    ra: (geometry.coordinates[0] + 360) % 360,
    dec: geometry.coordinates[1],
    mag: Number(properties.mag),
    color: properties.bv === '' || Number.isNaN(Number(properties.bv)) ? 0.5 : Number(properties.bv),
  }))
  .filter((s) => s.mag <= FAINTEST)
  .sort((a, b) => a.mag - b.mag);

const out = Buffer.alloc(stars.length * 6);
stars.forEach((s, i) => {
  out.writeUInt16LE(Math.round((s.ra / 360) * 65535), 6 * i);
  out.writeInt16LE(Math.round((s.dec / 90) * 32767), 6 * i + 2);
  out.writeUInt8(clamp(Math.round((s.mag + 2) * 25), 0, 255), 6 * i + 4);
  out.writeInt8(clamp(Math.round(s.color * 50), -127, 127), 6 * i + 5);
});
await writeFile(new URL('../../site/data/stars.b64', import.meta.url), out.toString('base64'));
console.log(`${stars.length} stars to magnitude ${FAINTEST}`);
