// Makes site/data/rover-tracks.json: where rovers drove on the Moon and Mars, from published measurements only.
// Input: a folder with
//   MSL_traverse.json, MSL_waypoints.json, M20_traverse.json, M20_waypoints.json, m20_heli_flight_path.json
//     from https://mars.nasa.gov/mmgis-maps/MSL/Layers/json/ and .../M20/Layers/json/ (NASA/JPL-Caltech)
//   MERA_TRAVERSE.dbf, MERB_TRAVERSE.dbf, from the two traverse .zip files listed at
//     https://an.rsl.wustl.edu/mera/AN/pages/mer/mer_traverse.htm (PDS Geosciences Node; positions by T. Parker, JPL)
// The Apollo rovers come from apollo-rover-log.js, Lunokhod 2 from the table below.
// Usage: node tools/data/pack-tracks.js path/to/folder
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROVER_LOG } from './apollo-rover-log.js';

const folder = process.argv[2];
const json = async (name) => JSON.parse(await readFile(join(folder, name), 'utf8')).features;
const DEG = Math.PI / 180,
  MARS_KM = 3396.19,
  MOON_KM = 1737.4,
  UNIT = 1e-5, // degrees: 0.6 m on Mars, 0.3 m on the Moon
  SOL = 1.02749125; // days
const days = (iso) => Date.parse(iso + 'Z') / 864e5;

// Points are [latitude, longitude, days since landing].
const apart = (a, b, km) => Math.hypot(b[0] - a[0], (b[1] - a[1]) * Math.cos(a[0] * DEG)) * DEG * km * 1000; // meters
// Leaves out points that lie within `tol` meters of a straight line between their neighbors.
function thin(line, km, tol) {
  if (line.length < 3) return line;
  const [a, z] = [line[0], line.at(-1)],
    k = Math.cos(a[0] * DEG),
    m = DEG * km * 1000;
  const flat = (p) => [(p[1] - a[1]) * k * m, (p[0] - a[0]) * m];
  const [ex, ey] = flat(z),
    l2 = ex * ex + ey * ey;
  let worst = 0,
    at = 0;
  for (let i = 1; i < line.length - 1; i++) {
    const [x, y] = flat(line[i]),
      t = l2 ? Math.max(0, Math.min(1, (x * ex + y * ey) / l2)) : 0,
      off = Math.hypot(x - t * ex, y - t * ey);
    if (off > worst) [worst, at] = [off, i];
  }
  if (worst <= tol) return [a, z];
  return [...thin(line.slice(0, at + 1), km, tol).slice(0, -1), ...thin(line.slice(at), km, tol)];
}
// Each day is thinned by itself, so that a path can grow day by day.
function thinDaily(line, km, tol) {
  const out = [];
  for (let i = 0; i < line.length;) {
    let j = i;
    while (j + 1 < line.length && line[j + 1][2] === line[i][2]) j++;
    const from = out.length ? [[...out.at(-1).slice(0, 2), line[i][2]]] : [];
    out.push(...thin([...from, ...line.slice(i, j + 1)], km, tol).slice(from.length));
    i = j + 1;
  }
  return out.filter((p, i) => !i || apart(out[i - 1], p, km) > 0.4);
}
// Numbers: start, then steps, in units of UNIT; days as pairs of day and number of points.
function pack(line) {
  const d = [],
    when = [];
  let lat = 0,
    lon = 0;
  for (const p of line) {
    const a = Math.round(p[0] / UNIT),
      o = Math.round(p[1] / UNIT);
    d.push(a - lat, o - lon);
    [lat, lon] = [a, o];
    if (when.length && when.at(-2) === p[2]) when[when.length - 1]++;
    else when.push(p[2], 1);
  }
  return { d, when };
}
const flat = (g) => (g.type === 'MultiLineString' ? g.coordinates.flat() : g.coordinates);
const round = (x, n) => +x.toFixed(n);

// ---------- Curiosity and Perseverance ----------
// The drives between stops, with stops filled in where a drive is missing from the file.
// Curiosity's drives carry no date: a point belongs to the day of the next stop that the path reaches.
function drives(features, stops) {
  const line = [];
  let next = 0,
    waiting = [];
  const reach = (day) => {
    for (const p of waiting) p[2] = day;
    waiting = [];
  };
  for (const f of features) {
    const part = flat(f.geometry).map((c) => [c[1], c[0], null]),
      last = line.at(-1);
    if (f.properties.sol != null) for (const p of part) p[2] = round(f.properties.sol * SOL, 1);
    if (last && apart(last, part[0], MARS_KM) > 5 && part[0][2] != null)
      line.push(
        ...stops.filter(
          (s) => s[2] >= last[2] && s[2] <= part[0][2] && apart(s, last, MARS_KM) > 5 && apart(s, part[0], MARS_KM) > 5,
        ),
      );
    for (const p of part) {
      line.push(p);
      if (p[2] != null) continue;
      waiting.push(p);
      for (let i = next; i < Math.min(stops.length, next + 12); i++)
        if (apart(stops[i], p, MARS_KM) < 1) {
          next = i;
          reach(stops[i][2]);
          break;
        }
    }
  }
  if (waiting.length > 20) throw new Error('Part of the path leads to no stop.');
  reach(stops.at(-1)[2]);
  return line;
}
// Total distance by day, one entry for each 100 m. Stops without a total, or with one larger than those after it, are skipped.
function odometer(stops) {
  const out = [];
  let least = Infinity;
  for (const [day, km] of stops.reverse()) {
    if (!km || km > least) continue;
    least = km;
    const x = round(km, 1);
    if (out[1] === x) out[0] = day;
    else out.unshift(day, x);
  }
  return [0, 0, ...out];
}
async function rover(name) {
  const way = (await json(`${name}_waypoints.json`)).map((f) => f.properties).sort((a, b) => a.sol - b.sol),
    stops = way.map((p) => [p.lat, p.lon, round(p.sol * SOL, 1)]);
  const line = drives(await json(`${name}_traverse.json`), stops);
  return {
    ...pack(thinDaily(line, MARS_KM, 3)),
    km: odometer(way.map((p) => [round(p.sol * SOL, 1), p.dist_km])),
    until: round(way.at(-1).sol * SOL, 1),
  };
}
async function flights() {
  const all = await json('m20_heli_flight_path.json');
  const line = all
    .sort((a, b) => a.properties.Flight - b.properties.Flight)
    .flatMap((f) => flat(f.geometry).map((c) => [c[1], c[0], round(f.properties.Sol * SOL, 1)]));
  return pack(thinDaily(line, MARS_KM, 5));
}

// ---------- Spirit and Opportunity ----------
async function table(file) {
  const b = await readFile(join(folder, file)),
    fields = [];
  let at = 1;
  for (let p = 32; b[p] !== 13; p += 32) {
    fields.push([b.toString('latin1', p, p + 11).split('\0')[0], at, b[p + 16]]);
    at += b[p + 16];
  }
  return Array.from({ length: b.readUInt32LE(4) }, (_, i) => {
    const row = b.readUInt16LE(8) + i * b.readUInt16LE(10);
    return Object.fromEntries(fields.map(([k, s, l]) => [k, +b.toString('latin1', row + s, row + s + l)]));
  });
}
async function twin(file) {
  const rows = await table(file); // their first sol is number 1
  return pack(
    thinDaily(
      rows.map((r) => [r.LAT, r.LON, round((r.START_SOL - 1) * SOL, 1)]),
      MARS_KM,
      2,
    ),
  );
}

// ---------- The Moon ----------
function apollo(name, landed) {
  const { launch, points, drives: all } = ROVER_LOG[name],
    line = [];
  for (const { zero, rows } of all) {
    const o = points[zero];
    let day = 0;
    for (const row of rows.split('|')) {
      const w = row.trim().split(/\s+/);
      if (w[0] !== '-') {
        const [h, m] = w[1].split(':');
        day = round(days(launch) + +w[0] + h / 24 + m / 1440 - days(landed), 2);
        w.shift();
      }
      w.shift();
      if (w.length === 1) {
        line.push([...points[w[0]], day]);
        continue;
      }
      // The bearing leads from the rover to the zero point, so the rover is the other way.
      const [bearing, km] = w.map(Number),
        k = km / MOON_KM / DEG;
      line.push([o[0] - k * Math.cos(bearing * DEG), o[1] - (k * Math.sin(bearing * DEG)) / Math.cos(o[0] * DEG), day]);
    }
  }
  return pack(line);
}
// Karachevtseva et al. 2017, Icarus 283, 104 (https://doi.org/10.1016/j.icarus.2016.05.021), tables 6 and 7:
// places measured along the wheel tracks in LROC pictures. Longitude, latitude, date reached.
const LUNOKHOD_2 = [
  [30.40754, 25.9991, '1973-01-16'],
  [30.43749, 25.9735, '1973-01-24'],
  [30.45223, 25.90731, '1973-02-11'],
  [30.45234, 25.89795, '1973-02-12'],
  [30.45742, 25.87743, '1973-02-12'],
  [30.44376, 25.74316, '1973-02-19'],
  [30.45239, 25.73441, '1973-02-19'],
  [30.47531, 25.76436, '1973-02-22'],
  [30.45239, 25.73441, '1973-03-13'],
  [30.48155, 25.79006, '1973-03-14'],
  [30.54591, 25.80803, '1973-03-15'],
  [30.61975, 25.79995, '1973-03-16'],
  [30.72665, 25.80347, '1973-03-18'],
  [30.84048, 25.82145, '1973-03-21'],
  [30.89129, 25.79523, '1973-04-11'],
  [30.87385, 25.78983, '1973-04-15'],
  [30.89013, 25.78517, '1973-04-15'],
  [30.90668, 25.79656, '1973-04-16'],
  [30.92409, 25.7838, '1973-04-20'],
  [30.91493, 25.82212, '1973-04-22'],
  [30.92211, 25.83233, '1973-05-10'],
];

const out = {
  unit: UNIT,
  tracks: {
    Curiosity: [await rover('MSL')],
    Perseverance: [await rover('M20'), { flight: true, ...(await flights()) }],
    Opportunity: [await twin('MERB_TRAVERSE.dbf')],
    Spirit: [await twin('MERA_TRAVERSE.dbf')],
    'Apollo 15': [apollo('Apollo 15', '1971-07-30T00:00')],
    'Apollo 16': [apollo('Apollo 16', '1972-04-21T00:00')],
    'Apollo 17': [apollo('Apollo 17', '1972-12-11T00:00')],
    'Lunokhod 2': [
      pack(LUNOKHOD_2.map(([lon, lat, day]) => [lat, lon, days(day + 'T00:00') - days('1973-01-15T00:00')])),
    ],
  },
};
for (const [name, parts] of Object.entries(out.tracks))
  console.log(name, parts.map((p) => `${p.d.length / 2} points`).join(', '));
const text = JSON.stringify(out);
await writeFile(new URL('../../site/data/rover-tracks.json', import.meta.url), text + '\n');
console.log(`${Math.round(text.length / 1024)} KB`);
