// JPL improves its orbits now and then. This brings the correction tables of planets and dwarf planets in
// site/data/ephemeris.json up to date with what JPL Horizons gives today, and the positions the tests compare with.
// The tables reach a little further, so that those years are not left at a ragged end.
// Usage: node tools/data/refresh-planets.js <folder for downloads> uranus neptune …
import { readFile, writeFile } from 'node:fs/promises';
import { heliocentric, moonVector, tables } from '../../site/js/astro/orbits.js';
import { AU_KM, base64Bytes } from '../../site/js/core/constants.js';
import { PLANET_DEFS } from '../../site/js/data/bodies.js';
import { vectors } from './horizons.js';

// Horizons numbers. "earth" and "pluto" are the centers of mass they share with their big moons. The giant planets
// circle such a center too: Uranus and Neptune within 80 km, so their own centers are used. For Jupiter and Saturn it
// is 300 km within days, too fast for these tables, so theirs hold the shared center.
const TARGETS = {
  mercury: 199,
  venus: 299,
  earth: 3,
  mars: 499,
  moon: 301,
  jupiter: 5,
  saturn: 6,
  uranus: 799,
  neptune: 899,
  pluto: 9,
  vesta: '4;',
  ceres: '1;',
  eris: '136199;',
};
const FROM = -36524, // the years 1900 to 2100, the last one to its end
  TO = 36891;

const [folder, ...ids] = process.argv.slice(2),
  site = new URL('../../site/data/ephemeris.json', import.meta.url),
  tests = new URL('../../tests/reference/positions.json', import.meta.url);
const E = JSON.parse(await readFile(site, 'utf8')),
  JPL = JSON.parse(await readFile(tests, 'utf8'));
for (const id of ids) {
  const t = E.tables[id],
    old = new Int16Array(base64Bytes(t.data).buffer),
    el = PLANET_DEFS.find((p) => p.id === id)?.el,
    center = id === 'moon' ? 399 : 10,
    list = JPL[id === 'moon' ? 'moons' : 'planets'][id];
  const at = (d) => {
    if (id === 'moon') return moonVector(id, d);
    const h = heliocentric(id, el, d);
    return [h.x * AU_KM, h.y * AU_KM, h.z * AU_KM];
  };
  const before = Math.max(0, Math.ceil((t.d0 - FROM) / t.step) + 3),
    n = Math.ceil((TO - t.d0) / t.step) + 3 + before,
    d0 = t.d0 - before * t.step;
  const rows = await vectors(folder, TARGETS[id], center, d0, d0 + (n - 1) * t.step, n - 1);
  // The orbit without its correction, from which the new table is measured.
  const bare = tables[id].q;
  tables[id].q = 0;
  const wanted = rows.flatMap(([d, x, y, z]) => {
    const p = at(d);
    return [x - p[0], y - p[1], z - p[2]];
  });
  tables[id].q = bare;
  const q = wanted.reduce((m, km) => Math.max(m, Math.abs(km)), 0) / 32767, // km per step of the table
    v = Int16Array.from(wanted, (km) => Math.round(km / q));
  let most = 0;
  for (let i = 0; i < t.n && i + before < n; i++)
    most = Math.max(most, Math.hypot(...[0, 1, 2].map((k) => old[3 * i + k] * t.q - v[3 * (i + before) + k] * q)));
  Object.assign(t, { d0, n, q, data: Buffer.from(v.buffer).toString('base64') });
  for (const row of list) {
    const [now] = await vectors(folder, TARGETS[id], center, row[0], row[0] + 1, 1);
    for (const k of [1, 2, 3]) row[k] = Math.round(now[k]);
  }
  console.log(`${id}: moved by up to ${most.toFixed(1)} km, stored in steps of ${q.toFixed(2)} km`);
}
await writeFile(site, JSON.stringify(E));
// One position per line.
const text = JSON.stringify(JPL, null, 2).replace(
  /\[\s+(-?[\d.]+),\s+(-?\d+),\s+(-?\d+),\s+(-?\d+)\s+\]/g,
  '[$1, $2, $3, $4]',
);
await writeFile(tests, `${text}\n`);
