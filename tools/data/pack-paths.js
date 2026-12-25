// Fetches paths from JPL Horizons and packs them into site/data/more-paths.json: comets, visitors from other stars,
// and the missions added after the first set. Also writes tests/reference/more-paths.json, at dates not used here.
//   node tools/data/pack-paths.js <cache folder>
import { writeFile } from 'node:fs/promises';
import { days, vectors } from './horizons.js';

const folder = process.argv[2];
if (!folder) throw new Error('Name a folder for the Horizons answers.');

const ID = { sun: 10, earth: 399, moon: 301, mars: 499, jupiter: 599, saturn: 699, iapetus: 608 };
const MIN = 1 / 1440;
// Each leg: center, from, to (TDB, about a minute ahead of UTC), step in days. Comets use JPL's solution for the return named here;
// solutions for neighboring returns agree with it to about 0.1% over the years listed.
const comet = (target, from, to, step) => ({ target, legs: [['sun', from, to, step]] });
const PATHS = {
  encke: comet('90000091;', '1980-01-01', '2050-01-01', 0.5), // solution of 2025
  churyumov: comet('90000703;', '1980-01-01', '2050-01-01', 0.5), // solution of 2015
  halebopp: comet('DES=C/1995 O1;', '1900-01-05', '2099-12-20', 1),
  neowise: comet('DES=C/2020 F3;', '1900-01-05', '2099-12-20', 1),
  tsuchinshan: comet('DES=C/2023 A3;', '1900-01-05', '2099-12-20', 1),
  oumuamua: comet('DES=1I;', '1900-01-05', '2099-12-20', 1),
  borisov: comet('DES=2I;', '1900-01-05', '2099-12-20', 1),
  atlas3i: comet('DES=3I;', '1900-01-05', '2099-12-20', 1),
  shoemaker: { target: '90002235;', legs: [['jupiter', '1994-06-01', '1994-07-18T06:51', 5 * MIN]] }, // fragment G
  perseverance: {
    target: '-168',
    legs: [
      ['earth', '2020-07-30T12:54', '2020-08-05', 10 * MIN],
      ['sun', '2020-08-05', '2021-02-13', 0.5],
      ['mars', '2021-02-13', '2021-02-18T20:46', 0.5 * MIN],
    ],
  },
  artemis2: {
    target: '-1024',
    legs: [['earth', '2026-04-02T02:00', '2026-04-10T23:50', 5 * MIN]],
    near: [['moon', '2026-04-05T12:00', '2026-04-08T06:00', 5 * MIN]],
  },
  cassini: { target: '-82', near: [['iapetus', '2007-09-09T14:15', '2007-09-11T14:15', 2 * MIN]] },
};

const far = (r) => Math.hypot(r[1], r[2], r[3]);
const tolerance = { sun: (r) => Math.max(1500, 4e-5 * far(r)), moon: (r) => Math.max(1, 1e-4 * far(r)) };
tolerance.iapetus = tolerance.moon;
const planet = (r) => Math.max(4, 1.5e-4 * far(r));

// Position at time t on the cubic curve between two rows.
function between(a, b, t) {
  const h = (b[0] - a[0]) * 86400,
    s = (t - a[0]) / (b[0] - a[0]),
    s2 = s * s,
    s3 = s2 * s;
  return [1, 2, 3].map(
    (k) =>
      (2 * s3 - 3 * s2 + 1) * a[k] +
      (s3 - 2 * s2 + s) * h * a[k + 3] +
      (3 * s2 - 2 * s3) * b[k] +
      (s3 - s2) * h * b[k + 3],
  );
}
// Keep as few rows as possible while the curves between them stay within the tolerance.
function thin(rows, limit) {
  const fits = (i, j) => {
    const step = Math.max(1, Math.floor((j - i) / 48));
    for (let k = i + 1; k < j; k += step) {
      const p = between(rows[i], rows[j], rows[k][0]);
      if (Math.hypot(p[0] - rows[k][1], p[1] - rows[k][2], p[2] - rows[k][3]) > limit(rows[k])) return false;
    }
    return true;
  };
  const keep = [rows[0]];
  for (let i = 0; i < rows.length - 1;) {
    let lo = 1;
    while (i + lo * 2 < rows.length && fits(i, i + lo * 2)) lo *= 2;
    let hi = Math.min(lo * 2, rows.length - 1 - i);
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (fits(i, i + m)) lo = m;
      else hi = m - 1;
    }
    i += lo;
    keep.push(rows[i]);
  }
  return keep;
}
// 28 bytes per row: time in ticks from the start (k ticks a second), then position and velocity as 32-bit floats.
function pack(c, rows) {
  const kept = thin(rows, tolerance[c] || planet),
    t0 = rows[0][0],
    t1 = rows[rows.length - 1][0],
    k = (t1 - t0) * 86400 * 8 < 4e9 ? 8 : 0.5,
    bytes = Buffer.alloc(28 * kept.length);
  kept.forEach((r, i) => {
    bytes.writeUInt32LE(Math.round((r[0] - t0) * 86400 * k), 28 * i);
    for (let j = 1; j < 7; j++) bytes.writeFloatLE(r[j], 28 * i + 4 * j);
  });
  return { c, t0, t1, n: kept.length, k, d: bytes.toString('base64') };
}

const out = {},
  parts = [];
for (const [craft, { target, legs = [], near = [] }] of Object.entries(PATHS)) {
  out[craft] = { legs: [], near: [] };
  for (const [kind, list] of [
    ['legs', legs],
    ['near', near],
  ])
    for (const [i, [c, from, to, step]] of list.entries()) {
      const a = days(from),
        b = days(to),
        rows = await vectors(folder, target, ID[c], a, b, Math.round((b - a) / step)),
        leg = pack(c, rows);
      out[craft][kind].push(leg);
      const checks = await vectors(folder, target, ID[c], a + (b - a) * 0.0137, b - (b - a) * 0.0091, 53);
      parts.push({
        craft,
        center: c,
        leg: kind === 'near' ? 'near' : i,
        rows: checks.map((r) => [r[0], ...r.slice(1, 4).map((x) => +x.toFixed(1))]),
      });
      const close = rows.reduce((p, r) => (far(r) < far(p) ? r : p));
      const when = new Date(Date.UTC(2000, 0, 1, 12) + close[0] * 86400000).toISOString().slice(0, 16);
      console.log(`${craft} ${c}: ${leg.n} points, closest ${Math.round(far(close))} km at ${when} TDB`);
    }
}
const text = JSON.stringify(out);
await writeFile('site/data/more-paths.json', text);
await writeFile(
  'tests/reference/more-paths.json',
  `{"about":"Paths from JPL Horizons, kept out of the fit, in the same form as spacecraft.json.","parts":[\n${parts.map((p) => JSON.stringify(p)).join(',\n')}\n]}\n`,
);
console.log(`${Math.round(text.length / 1024)} KB`);
