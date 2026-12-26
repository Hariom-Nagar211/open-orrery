// Makes the web of galaxies: site/data/deep-galaxies.b64 (format: site/js/astro/cosmos.js), in four parts.
//   0  2MASS Redshift Survey, Huchra et al. 2012, ApJS 199, 26, from NASA's archive HEASARC:
//      https://heasarc.gsfc.nasa.gov/FTP/heasarc/dbase/tdat_files/heasarc_twomassrsc.tdat.gz
//   1  DESI Data Release 1, bright galaxies   }  "clustering" catalogs, version 1.5, CC BY 4.0, from
//   2  the same, luminous red galaxies        }  https://data.desi.lbl.gov/public/dr1/survey/catalogs/dr1/LSS/iron/LSScats/v1.5/
//   3  the same, quasars                      }  {BGS_BRIGHT-21.5,LRG,QSO}_{NGC,SGC}_clustering.dat.fits
// Of DESI's three an even random sample is kept. Distances follow from the redshifts, see astro/cosmos.js.
//
// Usage: node tools/data/pack-galaxies.js folder   (with 2mrs.tdat.gz, BGS_BRIGHT-21.5_NGC.fits, BGS_BRIGHT-21.5_SGC.fits, ...)
import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { comoving, packGalaxies } from '../../site/js/astro/cosmos.js';
import { C_KM_S, DEG, eqToEcl, mulberry32 } from '../../site/js/core/constants.js';
import { NEAR_GALAXIES, VIRGO } from '../../site/js/data/galaxies.js';

const KEEP = { 'BGS_BRIGHT-21.5': 90000, LRG: 60000, QSO: 45000 };
const folder = process.argv[2],
  random = mulberry32(2);

function direction(ra, dec) {
  const [x, y, z] = eqToEcl([
    Math.cos(dec * DEG) * Math.cos(ra * DEG),
    Math.cos(dec * DEG) * Math.sin(ra * DEG),
    Math.sin(dec * DEG),
  ]);
  return { lon: (Math.atan2(y, x) / DEG + 360) % 360, lat: Math.asin(z) / DEG };
}
const apart = (a, b) =>
  Math.acos(
    Math.min(
      1,
      Math.sin(a.dec * DEG) * Math.sin(b.dec * DEG) +
        Math.cos(a.dec * DEG) * Math.cos(b.dec * DEG) * Math.cos((a.ra - b.ra) * DEG),
    ),
  ) / DEG;
function shuffled(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const k = Math.floor(random() * (i + 1));
    [list[i], list[k]] = [list[k], list[i]];
  }
  return list;
}

// ---------- 2MRS ----------
const text = gunzipSync(await readFile(`${folder}/2mrs.tdat.gz`)).toString('latin1'),
  rows = text
    .slice(text.indexOf('<DATA>') + 6, text.indexOf('<END>'))
    .trim()
    .split(/\r?\n/);
const skipped = { 'without a velocity': 0, 'drawn as a nearby galaxy': 0, 'too close for a distance from velocity': 0 };
const placed = (g, mpc) => ({ ...direction(g.ra, g.dec), mpc, kpc: 1000 * mpc * g.angle });
const members = [],
  around = [];
for (const row of rows) {
  const c = row.split('|'),
    // The half of the long axis at which the infrared light has faded to 20 mag per square arc second.
    g = { ra: Number(c[1]), dec: Number(c[2]), angle: (10 ** Number(c[18]) / 3600) * DEG },
    l = Number(c[3]) * DEG,
    b = Number(c[4]) * DEG;
  if (c[24] === '') {
    skipped['without a velocity']++;
    continue;
  }
  if (NEAR_GALAXIES.some((n) => apart(n, g) < 0.1)) {
    skipped['drawn as a nearby galaxy']++;
    continue;
  }
  // Seen from the middle of the Local Group: our own motion within it taken out (Karachentsev & Makarov 1996, AJ 111, 794).
  const a = 93 * DEG,
    d = -4 * DEG;
  g.v = Number(c[24]) + 316 * (Math.cos(b) * Math.cos(d) * Math.cos(l - a) + Math.sin(b) * Math.sin(d));
  // Members of the Virgo cluster rush about in it, so their velocities say little about their distances.
  if (apart(VIRGO, g) < VIRGO.degrees && g.v < VIRGO.below) members.push(g);
  else if (g.v < 300) skipped['too close for a distance from velocity']++;
  else around.push(placed(g, comoving(g.v / C_KM_S)));
}
// Those get the distance of the cluster, spread as deep as they are spread across the sky.
const mean = members.reduce((s, g) => s + g.v, 0) / members.length,
  spread = Math.sqrt(members.reduce((s, g) => s + (g.v - mean) ** 2, 0) / members.length),
  wide = Math.sqrt(members.reduce((s, g) => s + apart(VIRGO, g) ** 2, 0) / members.length / 2) * DEG;
for (const g of members) around.push(placed(g, VIRGO.mpc * (1 + (wide * (g.v - mean)) / spread)));

// ---------- DESI ----------
// A table of a FITS file: reads the wanted columns, all of them 8-byte floats.
async function table(file, wanted) {
  const bytes = await readFile(file);
  let at = 0;
  const header = () => {
    const h = {};
    for (;;) {
      const line = bytes.toString('latin1', at, (at += 80)),
        key = line.slice(0, 8).trim();
      if (key === 'END') break;
      if (line[8] === '=') h[key] = line.slice(10).split('/')[0].replaceAll("'", '').trim();
    }
    at = Math.ceil(at / 2880) * 2880;
    return h;
  };
  header();
  const h = header(),
    size = { K: 8, D: 8, E: 4, J: 4, I: 2, A: 1, B: 1, L: 1 },
    offset = {};
  let o = 0;
  for (let i = 1; i <= Number(h.TFIELDS); i++) {
    const [, n, type] = h[`TFORM${i}`].match(/^(\d*)([A-Z])/);
    offset[h[`TTYPE${i}`]] = o;
    o += (n === '' ? 1 : Number(n)) * size[type];
  }
  if (o !== Number(h.NAXIS1)) throw new Error(`${file}: rows of ${h.NAXIS1} bytes, but the columns have ${o}`);
  if (bytes.length < at + o * Number(h.NAXIS2)) throw new Error(`${file} is not complete`);
  return Array.from({ length: Number(h.NAXIS2) }, (_, i) =>
    wanted.map((k) => bytes.readDoubleBE(at + i * o + offset[k])),
  );
}
const parts = [shuffled(around)];
for (const [kind, keep] of Object.entries(KEEP)) {
  const all = [];
  for (const cap of ['NGC', 'SGC'])
    for (const r of await table(`${folder}/${kind}_${cap}.fits`, ['RA', 'DEC', 'Z'])) all.push(r);
  const some = shuffled(all).slice(0, keep);
  console.log(`${kind}: ${keep} of ${all.length}`);
  parts.push(some.map(([ra, dec, z]) => ({ ...direction(ra, dec), mpc: comoving(z) })));
}

const bytes = packGalaxies(parts);
await writeFile(new URL('../../site/data/deep-galaxies.b64', import.meta.url), Buffer.from(bytes).toString('base64'));
console.log(
  `2MRS: ${around.length} of ${rows.length}, ${members.length} of them in the Virgo cluster; left out:`,
  skipped,
);
console.log(`Virgo: ${mean.toFixed(0)} km/s, spread ${spread.toFixed(0)} km/s; ${bytes.length} bytes`);
