// Makes the stars of the journey outward: site/data/deep-stars.b64 (format: site/js/astro/cosmos.js) and
// site/data/deep-names.json ([name, number in the file], nearest first).
//   HYG 4.1, astronexus, CC BY-SA 4.0, https://github.com/astronexus/HYG-Database (hyg/CURRENT/hygdata_v41.csv)
// Both files are adapted from it and stay under the same license.
//
// Usage: node tools/data/pack-stars.js path/to/hygdata_v41.csv
import { readFile, writeFile } from 'node:fs/promises';
import { apparent, packStars } from '../../site/js/astro/cosmos.js';
import { DEG, eqToEcl } from '../../site/js/core/constants.js';

const FAR = 1000; // where naked-eye stars without a reliable distance go: the edge of the catalog, in parsecs
const COLOR = { O: -0.3, B: -0.15, A: 0.08, F: 0.42, G: 0.65, K: 1.1, M: 1.5 }; // for stars without a measured color

const [head, ...lines] = (await readFile(process.argv[2], 'utf8')).trim().split(/\r?\n/);
const cells = (line) => line.split(',').map((x) => x.replaceAll('"', ''));
const keys = cells(head);
let guessed = 0;
const stars = [];
for (const line of lines) {
  const row = Object.fromEntries(cells(line).map((x, i) => [keys[i], x])),
    seen = Number(row.mag);
  let pc = Number(row.dist);
  if (!(pc > 0)) continue; // the Sun
  if (pc >= 100000) {
    if (seen >= 6.5) continue;
    pc = FAR;
    guessed++;
  }
  const a = Number(row.ra) * 15 * DEG,
    d = Number(row.dec) * DEG;
  stars.push({
    name: row.proper,
    seen,
    dir: eqToEcl([Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]),
    pc,
    mag: seen - apparent(0, pc),
    bv: row.ci === '' ? (COLOR[row.spect[0]] ?? 0.6) : Number(row.ci),
  });
}
// Neighbors first, then the brightest: phones draw only the first half.
stars.sort((a, b) => (b.pc < 15) - (a.pc < 15) || a.seen - b.seen);
const names = stars
  .map((s, i) => ({ ...s, i }))
  .filter((s) => s.name && (s.seen < 2.6 || s.pc < 5))
  .sort((a, b) => a.pc - b.pc)
  .map((s) => [s.name, s.i]);
const site = new URL('../../site/data/', import.meta.url),
  bytes = packStars(stars);
await writeFile(new URL('deep-stars.b64', site), Buffer.from(bytes).toString('base64'));
await writeFile(new URL('deep-names.json', site), JSON.stringify(names));
console.log(
  `${stars.length} stars, ${guessed} of them without a distance; ${names.length} names; ${bytes.length} bytes`,
);
