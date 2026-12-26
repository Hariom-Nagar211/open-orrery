// Makes site/data/saturn-rings.b64: how much light Saturn's main rings stop, one value per kilometer.
// Input: a folder with passages of the star Beta Centauri behind the rings, seen by Cassini's ultraviolet spectrograph (UVIS),
// at 1 km resolution, from https://pds-rings.seti.org/holdings/volumes/COUVIS_8xxx/COUVIS_8001/data/
//   UVIS_HSP_2008_202_BETCEN_I_TAU01KM.TAB   UVIS_HSP_2008_203_BETCEN_E_TAU01KM.TAB   UVIS_HSP_2009_031_BETCEN_I_TAU01KM.TAB
// Usage: node tools/data/pack-rings.js <folder>
// These three saw the star almost from above the rings (67°), cover all of them and are rated "good". The middle one of the
// three values counts, which removes single bad readings. Ring edges move by some km, waves by more: this is their state
// around 2008. Values below 0.01 cannot be told from nothing and become nothing, so the D ring farther in is missing.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { COUNT, START, pack } from '../../site/js/astro/ringlight.js';

const folder = process.argv[2],
  files = readdirSync(folder).filter((f) => /^UVIS_HSP_.*_TAU01KM\.TAB$/.test(f));
if (files.length !== 3) throw new Error(`Expected 3 files, found ${files.length}.`);
const passages = files.map((f) => {
  const depth = new Float64Array(COUNT).fill(NaN);
  for (const line of readFileSync(join(folder, f), 'latin1').split(/\r?\n/)) {
    const c = line.split(',').map(Number);
    if (c.length < 12 || c[4] <= -1 || c[11] & (8 | 32 | 64)) continue; // no value, planet in the way, or damaged
    const i = Math.round(c[0]) - START;
    if (i >= 0 && i < COUNT) depth[i] = c[4];
  }
  return depth;
});
const out = new Uint8Array(COUNT);
let missing = 0;
for (let i = 0; i < COUNT; i++) {
  const v = passages
    .map((p) => p[i])
    .filter((x) => !Number.isNaN(x))
    .sort((a, b) => a - b);
  if (!v.length) missing++;
  const middle = v.length ? (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2 : 0;
  out[i] = middle < 0.01 || i + START > 136790 ? 0 : pack(middle); // the F ring is drawn from its orbit
}
writeFileSync(new URL('../../site/data/saturn-rings.b64', import.meta.url), Buffer.from(out).toString('base64') + '\n');
console.log(`${COUNT} km from ${files.length} passages, ${missing} without a value`);
