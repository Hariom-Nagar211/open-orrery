// Makes site/data/sunspots.b64: every larger sunspot group recorded since May 1874, where it was and how large each day.
// Input: one folder with
//   g1874.txt … g<this year>.txt   daily group records of the Royal Greenwich Observatory (to 1976) and of the US Air
//                                  Force and NOAA (from 1977), in the common format prepared by David Hathaway,
//                                  http://solarcyclescience.com/activeregions.html
//   MissingDays.txt                from the same page
//   <yyyymmdd>SRS.txt              NOAA Solar Region Summaries for the days after the last record,
//                                  ftp://ftp.swpc.noaa.gov/pub/warehouse/<year>/SRS/
// Usage: node tools/data/pack-sunspots.js <folder>
// Areas are kept as recorded, in millionths of the visible half of the Sun. (NOAA measures them about a third smaller
// than Greenwich did.) The places of a group are replaced by a straight line through its days, because the records
// round them, many to whole degrees; the slope is how the Sun's own rotation carried that group along.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';

const folder = process.argv[2],
  SMALLEST = 20; // leave out groups that never grew larger than this
const files = readdirSync(folder),
  read = (f) => readFileSync(join(folder, f), 'latin1').split(/\r?\n/);
const dayOf = (y, m, d) => Date.UTC(y, m - 1, d) / 864e5 - 10957.5; // days from 2000 January 1, 12:00
const turn = (a) => ((((a + 180) % 360) + 360) % 360) - 180;

const groups = new Map();
let last = -Infinity;
const add = (id, row) => {
  if (!groups.has(id)) groups.set(id, []);
  groups.get(id).push(row);
};
for (const f of files.filter((f) => /^g\d{4}\.txt$/.test(f)).sort())
  for (const l of read(f)) {
    if (l.length < 60) continue;
    const y = +l.slice(0, 4),
      t = dayOf(y, +l.slice(4, 6), +l.slice(6, 8)) + Number(l.slice(8, 12)),
      area = +l.slice(40, 44),
      lon = +l.slice(57, 62),
      lat = +l.slice(63, 68);
    last = Math.max(last, t);
    if (!area && !lon && !lat) continue; // a day without observations
    // From 1982 on a letter tells the kind of group: A and H are single spots.
    const single = y >= 1982 && /[AH]/.test(l[25]);
    add(`${y < 1977 ? 'R' : 'N'}${l.slice(12, 20).trim()}${y >= 1982 ? l[20].trim() : ''}`, {
      t,
      area,
      lon,
      lat,
      single,
    });
  }
let newest = last;
for (const f of files.filter((f) => /^\d{8}SRS\.txt$/.test(f)).sort()) {
  const t = dayOf(+f.slice(0, 4), +f.slice(4, 6), +f.slice(6, 8)); // valid at midnight before it was issued
  if (t <= last) continue;
  let spots = false;
  for (const l of read(f)) {
    if (/^I\./.test(l)) spots = true;
    else if (/^IA\./.test(l)) spots = false;
    const m = spots && l.match(/^(\d{4}) ([NS])(\d\d)[EW]\d\d\s+(\d+)\s+(\d+) (\w{3})/);
    if (!m) continue;
    add(`N1${m[1]}`, {
      t,
      area: +m[5],
      lon: +m[4],
      lat: +m[3] * (m[2] === 'N' ? 1 : -1),
      single: /^[AH]/.test(m[6]),
    });
  }
  newest = t;
}
last = newest;

const missing = read('MissingDays.txt')
  .map((l) => l.match(/^(\d{4})([ \d]\d)([ \d]\d)\s*$/))
  .filter(Boolean)
  .map((m) => Math.floor(dayOf(+m[1], +m[2], +m[3]) + 0.5));

const list = [];
let dropped = 0;
for (const [id, all] of groups) {
  // A number used twice, or a misprint: keep the days that follow each other.
  all.sort((a, b) => a.t - b.t);
  const runs = [[all[0]]];
  for (const r of all.slice(1)) {
    if (r.t - runs.at(-1).at(-1).t > 6) runs.push([]);
    runs.at(-1).push(r);
  }
  for (const rows of runs) {
    if (Math.max(...rows.map((r) => r.area)) < SMALLEST) {
      dropped++;
      continue;
    }
    const n = rows.length,
      t0 = rows[0].t,
      T = rows.map((r) => r.t - t0),
      sorted = rows.map((r) => turn(r.lon - rows[n >> 1].lon)).sort((a, b) => a - b),
      base = rows[n >> 1].lon + sorted[n >> 1],
      L = rows.map((r) => Math.max(-9, Math.min(9, turn(r.lon - base)))),
      lat = rows.map((r) => r.lat).sort((a, b) => a - b)[n >> 1],
      mt = T.reduce((a, b) => a + b, 0) / n,
      ml = L.reduce((a, b) => a + b, 0) / n;
    // The mean rotation of spots at this latitude (Snodgrass and Ulrich 1990) steadies the slope of short-lived groups.
    const s = Math.sin((lat * Math.PI) / 180) ** 2,
      usual = 14.38 - 1.95 * s - 2.17 * s * s - 14.1844,
      weight = 12,
      slope =
        (weight * usual + T.reduce((a, t, i) => a + (t - mt) * (L[i] - ml), 0)) /
        (weight + T.reduce((a, t) => a + (t - mt) ** 2, 0));
    const days = Math.round(T.at(-1)) + 1,
      areas = Array.from({ length: days }, (_, k) => {
        const i = Math.max(
            0,
            T.findIndex((t) => t >= k - 0.01),
          ),
          j = Math.max(0, i - 1),
          f = T[i] > T[j] ? (k - T[j]) / (T[i] - T[j]) : 0;
        return rows[j].area + (rows[i].area - rows[j].area) * Math.max(0, Math.min(1, f));
      });
    if (T.at(-1) < days - 1) areas[days - 1] = rows.at(-1).area;
    list.push({
      id,
      t0,
      lat,
      lon: (((base + ml - slope * mt) % 360) + 360) % 360,
      slope,
      areas,
      single: rows.filter((r) => r.single).length * 2 > n,
    });
  }
}
list.sort((a, b) => a.t0 - b.t0 || a.lon - b.lon);

// Column by column, since like values pack well: start (steps of 0.1 day since the one before), days, latitude and
// longitude (0.5°), slope (0.05° a day), single or not, then the logarithm of each area.
const bytes = [],
  two = (v) => bytes.push(v & 255, v >> 8);
const first = list[0].t0;
let at = 0;
const starts = list.map((g) => {
  const now = Math.round((g.t0 - first) * 10),
    step = now - at;
  at = now;
  return step;
});
starts.forEach((v) => bytes.push(v & 255));
starts.forEach((v) => bytes.push(v >> 8));
for (const g of list) bytes.push(g.areas.length);
for (const g of list) bytes.push(Math.round(g.lat * 2) + 128);
const lons = list.map((g) => Math.round(g.lon * 2) % 720);
lons.forEach((v) => bytes.push(v & 255));
lons.forEach((v) => bytes.push(v >> 8));
for (const g of list) bytes.push(Math.max(0, Math.min(255, Math.round(g.slope / 0.05) + 128)));
for (let i = 0; i < list.length; i += 8) bytes.push(list.slice(i, i + 8).reduce((a, g, k) => a | (g.single << k), 0));
for (const g of list) {
  let before = 0;
  for (const a of g.areas) {
    const v = Math.round(Math.log2(1 + a) * 5);
    bytes.push((v - before) & 255);
    before = v;
  }
}
const head = Buffer.alloc(16);
head.writeDoubleLE(first, 0);
head.writeUInt32LE(list.length, 8);
head.writeUInt32LE(missing.length, 12);
const tail = Buffer.alloc(8 + 4 * missing.length);
tail.writeDoubleLE(last, 0);
missing.forEach((d, i) => tail.writeInt32LE(d, 8 + 4 * i));
const packed = deflateRawSync(Buffer.concat([head, tail, Buffer.from(bytes)]), { level: 9 });
writeFileSync(new URL('../../site/data/sunspots.b64', import.meta.url), packed.toString('base64') + '\n');
console.log(
  `${list.length} groups, ${dropped} small ones left out, ${missing.length} days without a record, last day ${new Date((last + 10957.5) * 864e5).toISOString().slice(0, 10)}, ${Math.round((packed.length * 4) / 3 / 1024)} KB`,
);
