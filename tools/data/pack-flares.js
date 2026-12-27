// Makes site/data/flares.b64: the stronger flares of the Sun since 1975, when each began, peaked and ended, how strong it was
// in X-rays, and where it was seen.
// Input: one folder with
//   flares-1995.csv   sci_xrsf-l2-flrpt_geo_s19950103_e<date>_v1-0-1.csv, the science-quality GOES flare report of NOAA, from
//                     https://data.ngdc.noaa.gov/platforms/solar-space-observing-satellites/goes/multi/l2/data/xrsf-l2-flrpt_science/csv/
//   xrs-<year>.txt    goes-xrs-report_<year>.txt for 1975 to 1994, from
//                     https://www.ngdc.noaa.gov/stp/space-weather/solar-data/solar-features/solar-flares/x-rays/goes/xrs/
// Usage: node tools/data/pack-flares.js <folder>
// Every flare of class M and X is kept, and those from C3 on whose place is known. NOAA made the old lists on a scale that
// shows 0.7 of the true strength; they are brought to the true one here, so an old "X20" becomes X28.6.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { facingEarth } from '../../site/js/astro/flares.js';

const folder = process.argv[2],
  day = (ms) => ms / 864e5 - 10957.5,
  list = [];
const add = (start, peak, end, watts, lat, west) => {
  const placed = Number.isFinite(lat) && Number.isFinite(west) && Math.abs(lat) < 60 && Math.abs(west) <= 100;
  if (!(watts >= (placed ? 3e-6 : 1e-5)) || !Number.isFinite(peak)) return;
  if (!(start <= peak)) start = peak - 4 / 1440;
  if (!(end >= peak)) end = peak + 8 / 1440;
  list.push({
    start,
    peak,
    end,
    watts,
    lat: placed ? lat : null,
    lon: placed ? (((facingEarth(peak) + west) % 360) + 360) % 360 : 0,
  });
};
for (const row of readFileSync(join(folder, 'flares-1995.csv'), 'utf8').split('\n').slice(1)) {
  const c = row.split(',');
  if (c.length < 20) continue;
  const at = (s) => day(Date.parse(s.replace(' ', 'T') + 'Z')),
    num = (s) => (s === '' ? NaN : +s),
    own = c[10] !== ''; // seen in a telescope; otherwise from the X-ray sensor itself
  add(at(c[1]), at(c[0]), at(c[2]), +c[4], num(own ? c[11] : c[14]), num(own ? c[10] : c[13]));
}
for (const f of readdirSync(folder).filter((f) => /^xrs-19\d\d\.txt$/.test(f)))
  for (const l of readFileSync(join(folder, f), 'latin1').split(/\r?\n/)) {
    // Fixed columns: 5 date (yymmdd), 13 start, 18 end, 23 peak, 28 place, 59 class.
    if (l.length < 62) continue;
    const y = 1900 + +l.slice(5, 7),
      midnight = Date.UTC(y, +l.slice(7, 9) - 1, +l.slice(9, 11)),
      time = (s) => (/^\d{4}$/.test(s) ? midnight + (+s.slice(0, 2) * 60 + +s.slice(2)) * 6e4 : NaN),
      start = time(l.slice(13, 17));
    let end = time(l.slice(18, 22)),
      peak = time(l.slice(23, 27));
    if (Number.isNaN(peak)) peak = start + 5 * 6e4;
    if (end < start) end += 864e5;
    if (peak < start - 36e5) peak += 864e5;
    const place = l.slice(28, 34).match(/^([NS])(\d\d)([EW])(\d\d)$/),
      size = l.slice(59, 63).match(/^([CMX]) *(\d+)/);
    if (!size) continue;
    const watts = ({ C: 1e-6, M: 1e-5, X: 1e-4 }[size[1]] * +size[2]) / 10 / 0.7;
    add(
      day(start),
      day(peak),
      day(end),
      watts,
      place ? (place[1] === 'N' ? 1 : -1) * +place[2] : NaN,
      place ? (place[3] === 'W' ? 1 : -1) * +place[4] : NaN,
    );
  }
list.sort((a, b) => a.peak - b.peak);
const n = list.length,
  minutes = (d) => Math.max(0, Math.min(255, Math.round(d * 1440))),
  from = Math.floor(list[0].peak),
  bytes = Buffer.alloc(12 + n * 9);
bytes.writeUInt32LE(n, 0);
bytes.writeInt32LE(from, 4);
bytes.writeInt32LE(Math.round(list.at(-1).peak), 8);
let before = from * 1440;
list.forEach((f, i) => {
  // Columns, because that packs better.
  const t = Math.round(f.peak * 1440),
    gap = Math.min(0xffffff, t - before),
    put = (k, v) => (bytes[12 + k * n + i] = v);
  before += gap;
  put(0, gap & 255);
  put(1, (gap >> 8) & 255);
  put(2, gap >> 16);
  put(3, minutes(f.peak - f.start));
  put(4, minutes(f.end - f.peak));
  put(5, Math.max(0, Math.min(255, Math.round((Math.log10(f.watts) + 6) * 64))));
  put(6, f.lat === null ? 255 : Math.round(f.lat) + 100);
  put(7, (Math.round(f.lon) % 360) & 255);
  put(8, (Math.round(f.lon) % 360) >> 8);
});
const packed = deflateRawSync(bytes, { level: 9 });
writeFileSync(new URL('../../site/data/flares.b64', import.meta.url), packed.toString('base64') + '\n');
const years = {};
for (const f of list) years[Math.floor(2000 + f.peak / 365.25)] = (years[Math.floor(2000 + f.peak / 365.25)] || 0) + 1;
console.log(
  `${n} flares, ${list.filter((f) => f.lat === null).length} without a place, ${Math.round((packed.length * 4) / 3 / 1024)} KB`,
);
console.log(JSON.stringify(years));
