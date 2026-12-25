// Fetches paths from JPL Horizons and packs them into site/data/more-paths.json: comets, visitors from other stars,
// and the missions added after the first set. Also writes tests/reference/more-paths.json, at dates not used here.
//   node tools/data/pack-paths.js <cache folder>
import { writeFile } from 'node:fs/promises';
import { ellipseAt, onEllipse, toEllipse } from '../../site/js/astro/turns.js';
import { days, vectors } from './horizons.js';

const folder = process.argv[2];
if (!folder) throw new Error('Name a folder for the Horizons answers.');

const ID = {
  sun: 10,
  mercury: 199,
  venus: 299,
  earth: 399,
  moon: 301,
  mars: 499,
  vesta: 2000004,
  ceres: 2000001,
  jupiter: 599,
  io: 501,
  europa: 502,
  ganymede: 503,
  callisto: 504,
  saturn: 699,
  iapetus: 608,
  churyumov: 1000012, // the solution flown by Rosetta
  donaldjohanson: 20052246,
};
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

// Later missions, each in a file of its own that loads when it is chosen: site/data/flight-<id>.json.
// Legs that end with 'orbit' or 'turns' are drawn as a stretch around the date instead of whole. 'turns' are kept as
// slowly changing ellipses (site/js/astro/turns.js), which saves most of the room where one turn is much like the next.
const HOUR = 1 / 24;
const GM = { mercury: 22031.87, vesta: 17.288, ceres: 62.6284 }; // km³/s², from Horizons
const flyby = (c, day, half, step = 5 * MIN) => {
  const at = days(day);
  return [c, at - half, at + half, step];
};
// Fills the time between encounters with legs around the Sun.
function tour(from, to, step, ...stops) {
  const legs = [];
  let t = days(from);
  for (const s of stops) {
    const a = Math.max(days(s[1]), days(from));
    if (a - t > 0.01) legs.push(['sun', t, a, step]);
    if (s[0] !== 'gap') legs.push([s[0], a, ...s.slice(2)]);
    t = days(s[2]);
  }
  if (days(to) - t > 0.01) legs.push(['sun', t, to, step]);
  return legs;
}
const FLIGHTS = {
  pioneer10: {
    target: '-23',
    legs: tour(
      '1972-03-03T02:10',
      '2049-12-30',
      2,
      ['earth', '1972-03-03T02:10', '1972-03-09', 5 * MIN],
      flyby('jupiter', '1973-12-04T02:26', 30, 20 * MIN),
    ),
  },
  pioneer11: {
    target: '-24',
    legs: tour(
      '1973-04-06T02:40',
      '2049-12-30',
      2,
      ['earth', '1973-04-06T02:40', '1973-04-12', 5 * MIN],
      flyby('jupiter', '1974-12-03T05:22', 30, 10 * MIN),
      flyby('saturn', '1979-09-01T16:31', 25, 10 * MIN),
    ),
  },
  galileo: {
    target: '-77',
    legs: tour(
      '1989-10-19T01:30',
      '2003-09-21T18:45',
      0.5,
      ['earth', '1989-10-19T01:30', '1989-10-24', 5 * MIN],
      flyby('venus', '1990-02-10T06:00', 4),
      flyby('earth', '1990-12-08T20:35', 4),
      flyby('earth', '1992-12-08T15:09', 4),
      ['jupiter', '1995-11-15', '2003-09-21T18:45', 20 * MIN, 'orbit'],
    ),
    near: [
      flyby('io', '1995-12-07T17:46', 1.2 * HOUR, MIN),
      flyby('ganymede', '1996-06-27T06:29', 5 * HOUR, 2 * MIN),
      flyby('europa', '1997-12-16T12:03', 4 * HOUR, MIN),
      flyby('io', '1999-10-11T04:33', 3 * HOUR, MIN),
    ],
  },
  messenger: {
    target: '-236',
    loose: 2,
    legs: tour(
      '2004-08-03T07:20',
      '2015-04-30T18:00',
      0.5,
      ['earth', '2004-08-03T07:20', '2004-08-08', 5 * MIN],
      flyby('earth', '2005-08-02T19:13', 4),
      flyby('venus', '2006-10-24T08:34', 4),
      flyby('venus', '2007-06-05T23:08', 4),
      flyby('mercury', '2008-01-14T19:05', 2, 2 * MIN),
      flyby('mercury', '2008-10-06T08:40', 2, 2 * MIN),
      flyby('mercury', '2009-09-29T21:55', 2, 2 * MIN),
      ['mercury', '2011-03-16', '2011-03-18T03:00', 2 * MIN, 'orbit'],
      ['mercury', '2011-03-18T03:00', '2015-04-30T18:00', 10 * MIN, 'turns'],
    ),
  },
  dawn: {
    target: '-203',
    loose: 2,
    legs: tour(
      '2007-09-27T12:45',
      '2018-05-01',
      1,
      ['earth', '2007-09-27T12:45', '2007-10-03', 5 * MIN],
      flyby('mars', '2009-02-18T00:28', 4),
      // The lowest orbits, thousands of quick and uneven turns, are left out: they would fill more than a megabyte.
      ['vesta', '2011-07-01', '2011-07-18', 15 * MIN, 'orbit'],
      ['vesta', '2011-07-18', '2011-10-01', 15 * MIN, 'turns'],
      ['gap', '2011-10-01', '2012-08-01'],
      ['vesta', '2012-08-01', '2012-09-01', 15 * MIN, 'turns'],
      ['vesta', '2012-09-01', '2012-09-20', 15 * MIN, 'orbit'],
      ['ceres', '2015-02-10', '2015-03-08', 15 * MIN, 'orbit'],
      ['ceres', '2015-03-08', '2015-10-23', 15 * MIN, 'turns'],
      ['gap', '2015-10-23', '2016-10-15'],
      ['ceres', '2016-10-15', '2018-05-01', 15 * MIN, 'turns'],
    ),
  },
  rosetta: {
    target: '-226',
    loose: 2,
    legs: tour(
      '2004-03-02T09:30',
      '2016-09-30T10:38',
      1,
      ['earth', '2004-03-02T09:30', '2004-03-08', 5 * MIN],
      flyby('earth', '2005-03-04T22:10', 4),
      flyby('mars', '2007-02-25T01:58', 4),
      flyby('earth', '2007-11-13T20:57', 4),
      flyby('earth', '2009-11-13T07:46', 4),
      ['churyumov', '2014-04-15', '2016-09-30T10:38', 10 * MIN, 'orbit'],
    ),
  },
  parker: {
    target: '-96',
    loose: 3,
    legs: tour(
      '2018-08-12T08:20',
      '2027-12-30',
      1 / 12,
      ['earth', '2018-08-12T08:20', '2018-08-16', 5 * MIN],
      flyby('venus', '2018-10-03T08:44', 2),
      flyby('venus', '2019-12-26T18:14', 2),
      flyby('venus', '2020-07-11T03:22', 2),
      flyby('venus', '2021-02-20T20:05', 2),
      flyby('venus', '2021-10-16T09:30', 2),
      flyby('venus', '2023-08-21T12:03', 2),
      flyby('venus', '2024-11-06T18:17', 2),
    ),
  },
  bepicolombo: {
    target: '-121',
    legs: tour(
      '2018-10-20T02:30',
      '2026-12-14',
      0.5,
      ['earth', '2018-10-20T02:30', '2018-10-25', 5 * MIN],
      flyby('earth', '2020-04-10T04:25', 4),
      flyby('venus', '2020-10-15T03:58', 4),
      flyby('venus', '2021-08-10T13:51', 4),
      flyby('mercury', '2021-10-01T23:34', 2, 2 * MIN),
      flyby('mercury', '2022-06-23T09:44', 2, 2 * MIN),
      flyby('mercury', '2023-06-19T19:34', 2, 2 * MIN),
      flyby('mercury', '2024-09-04T21:48', 2, 2 * MIN),
      flyby('mercury', '2024-12-01T14:23', 2, 2 * MIN),
      flyby('mercury', '2025-01-08T05:59', 2, 2 * MIN),
      ['mercury', '2026-11-17', '2026-11-22', 2 * MIN, 'orbit'],
      ['mercury', '2026-11-22', '2026-12-14', 2 * MIN, 'turns'],
    ),
  },
  juice: {
    target: '-28',
    legs: tour(
      '2023-04-14T13:00',
      '2031-07-20',
      0.5,
      ['earth', '2023-04-14T13:00', '2023-04-19', 5 * MIN],
      flyby('earth', '2024-08-20T21:56', 4),
      flyby('venus', '2025-08-31T05:29', 4),
      flyby('earth', '2026-09-28T11:45', 4),
      flyby('earth', '2029-01-18', 5),
      ['jupiter', '2031-06-01', '2031-07-20', 20 * MIN],
    ),
    near: [flyby('moon', '2024-08-19T21:15', 3 * HOUR, MIN)],
  },
  clipper: {
    target: '-159',
    legs: tour(
      '2024-10-14T17:30',
      '2031-12-30',
      0.5,
      ['earth', '2024-10-14T17:30', '2024-10-19', 5 * MIN],
      flyby('mars', '2025-03-01T17:57', 4),
      flyby('earth', '2026-12-03', 5),
      ['jupiter', '2030-03-10', '2031-12-30', 20 * MIN, 'orbit'],
    ),
  },
  lucy: {
    target: '-49',
    legs: tour(
      '2021-10-16T10:45',
      '2033-03-10',
      0.5,
      ['earth', '2021-10-16T10:45', '2021-10-21', 5 * MIN],
      flyby('earth', '2022-10-16T11:04', 4),
      flyby('earth', '2024-12-13T04:16', 4),
      flyby('donaldjohanson', '2025-04-20T17:51', 0.5, MIN),
      flyby('earth', '2030-12-26', 5),
    ),
  },
  psyche: {
    target: '-255',
    legs: tour(
      '2023-10-13T15:40',
      '2029-02-26',
      0.5,
      ['earth', '2023-10-13T15:40', '2023-10-18', 5 * MIN],
      flyby('mars', '2026-05-15T19:28', 4),
    ),
  },
};
// Small worlds that only matter to one mission travel in its file.
const GUESTS = {
  lucy: { donaldjohanson: { target: 'DES=20052246;', legs: [['sun', '2025-04-10', '2025-05-01', 0.25]] } },
};

const far = (r) => Math.hypot(r[1], r[2], r[3]);
// How far a path may stray, in km.
const tolerance = {
  sun: (r) => Math.max(1500, 4e-5 * far(r)),
  planet: (r) => Math.max(4, 1.5e-4 * far(r)),
  orbit: (r) => 6.5e-4 * far(r),
  small: (r) => Math.max(1, 1e-4 * far(r)),
};
const SMALL = ['moon', 'io', 'europa', 'ganymede', 'iapetus', 'donaldjohanson'];
const limitFor = (c, orbit) => tolerance[c === 'sun' ? c : orbit ? 'orbit' : SMALL.includes(c) ? 'small' : 'planet'];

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
// Keep as few rows as possible, by number, while the curves between them stay within the tolerance.
function thin(rows, limit, between) {
  const fits = (i, j) => {
    const step = Math.max(1, Math.floor((j - i) / 48));
    for (let k = i + 1; k < j; k += step) {
      const p = between(i, j, rows[k][0]);
      if (Math.hypot(p[0] - rows[k][1], p[1] - rows[k][2], p[2] - rows[k][3]) > limit(rows[k])) return false;
    }
    return true;
  };
  const keep = [0];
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
    keep.push(i);
  }
  return keep;
}
// 28 bytes per row: time in ticks from the start (k ticks a second), then position and velocity as 32-bit floats.
// Then position and velocity, or for 'turns' the ellipse, all as 32-bit floats.
function pack(c, rows, kind, loose) {
  const limit = (r) => limitFor(c, kind)(r) * loose,
    t0 = rows[0][0],
    t1 = rows[rows.length - 1][0],
    k = (t1 - t0) * 86400 * 8 < 4e9 ? 8 : 0.5,
    mu = kind === 'turns' ? GM[c] : null,
    data = mu ? rows.map((r) => [r[0], ...toEllipse(r.slice(1, 4), r.slice(4, 7), mu)]) : rows,
    stored = mu && Float32Array.from(data.flat());
  const kept = thin(rows, limit, (a, b, t) =>
    mu ? onEllipse(ellipseAt(stored, a, b, rows[a][0], rows[b][0], t, mu)) : between(rows[a], rows[b], t),
  );
  const bytes = Buffer.alloc(28 * kept.length);
  kept.forEach((at, i) => {
    bytes.writeUInt32LE(Math.round((rows[at][0] - t0) * 86400 * k), 28 * i);
    for (let j = 1; j < 7; j++) bytes.writeFloatLE(data[at][j], 28 * i + 4 * j);
  });
  return { c, ...(kind && { orbit: true }), ...(mu && { mu }), t0, t1, n: kept.length, k, d: bytes.toString('base64') };
}

async function fetchPaths(list, few = 53) {
  const out = {},
    parts = [];
  for (const [craft, { target, loose = 1, legs = [], near = [] }] of Object.entries(list)) {
    out[craft] = { legs: [], near: [] };
    for (const [kind, spans] of [
      ['legs', legs],
      ['near', near],
    ])
      for (const [i, [c, from, to, step, orbit]] of spans.entries()) {
        const a = days(from),
          b = days(to),
          rows = await vectors(folder, target, ID[c], a, b, Math.round((b - a) / step)),
          leg = pack(c, rows, orbit, loose);
        out[craft][kind].push(leg);
        const checks = await vectors(
          folder,
          target,
          ID[c],
          a + (b - a) * 0.0137,
          b - (b - a) * 0.0091,
          orbit ? 53 : few,
        );
        parts.push({
          craft,
          center: c,
          leg: kind === 'near' ? 'near' : i,
          rows: checks.map((r) => [r[0], ...r.slice(1, 4).map((x) => +x.toFixed(c === 'churyumov' ? 3 : 1))]),
        });
        const close = rows.reduce((p, r) => (far(r) < far(p) ? r : p));
        const when = new Date(Date.UTC(2000, 0, 1, 12) + close[0] * 86400000).toISOString().slice(0, 16);
        console.log(`${craft} ${c}: ${leg.n} points, closest ${Math.round(far(close))} km at ${when} TDB`);
      }
  }
  return { out, parts };
}
async function save(file, text) {
  await writeFile(`site/data/${file}.json`, text);
  console.log(`${file}: ${Math.round(text.length / 1024)} KB`);
}
const saveChecks = (file, about, parts) =>
  writeFile(
    `tests/reference/${file}.json`,
    `{"about":"${about}","parts":[\n${parts.map((p) => JSON.stringify(p)).join(',\n')}\n]}\n`,
  );

const early = await fetchPaths(PATHS);
await save('more-paths', JSON.stringify(early.out));
await saveChecks(
  'more-paths',
  'Paths from JPL Horizons, kept out of the fit, in the same form as spacecraft.json.',
  early.parts,
);
const later = await fetchPaths(FLIGHTS, 17);
for (const id in FLIGHTS) {
  const guests = await fetchPaths(GUESTS[id] || {}, 17);
  later.parts.push(...guests.parts);
  await save(`flight-${id}`, JSON.stringify({ [id]: later.out[id], ...guests.out }));
}
await saveChecks(
  'flights',
  'Later missions from JPL Horizons, kept out of the fit, in the same form as spacecraft.json.',
  later.parts,
);
