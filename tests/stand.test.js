// The sky from the stops on the Moon and Mars, against JPL Horizons and what was really seen there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DAY_MS, DEG, J2000_MS } from '../site/js/core/constants.js';
import { cover, nextCover, nextSun, seenFrom } from '../site/js/astro/stand.js';
import { STOPS, stopById } from '../site/js/data/stops.js';

const read = async (name) => JSON.parse(await readFile(new URL(`./reference/${name}`, import.meta.url), 'utf8'));
const { directions } = await read('stand.json');
const { lunar } = await read('eclipses.json');
const day = (iso) => (Date.parse(iso.length > 10 && !iso.endsWith('Z') ? `${iso}Z` : iso) - J2000_MS) / DAY_MS;
const iso = (d) => new Date(J2000_MS + d * DAY_MS).toISOString();
const vector = (az, alt) => [
  Math.cos(alt * DEG) * Math.cos(az * DEG),
  Math.cos(alt * DEG) * Math.sin(az * DEG),
  Math.sin(alt * DEG),
];

test('the sky over the stops agrees with JPL', () => {
  const most = { sun: 0.03, earth: 0.03, jupiter: 0.03, phobos: 0.5, deimos: 0.5 };
  const seen = {};
  for (const [stop, id, when, az, alt, km] of directions) {
    const s = seenFrom(stopById(stop), id, day(when)),
      a = vector(az, alt),
      b = vector(s.az, s.alt),
      error = Math.hypot(...a.map((x, i) => x - b[i])) / DEG;
    seen[id] = Math.max(seen[id] ?? 0, error);
    assert.ok(error < most[id], `${id} from ${stop} at ${when}: ${error.toFixed(3)}°`);
    assert.ok(Math.abs(s.r / km - 1) < 0.005, `distance of ${id} from ${stop} at ${when}`);
  }
  if (process.env.SHOW) console.log(seen);
});

test('Earth stays a little over halfway up at Apollo 17', () => {
  for (let k = 0; k < 200; k++) {
    const { alt } = seenFrom(stopById('apollo17'), 'earth', day('1970-01-01') + k * 197.3);
    assert.ok(alt > 44 && alt < 64, `${alt.toFixed(1)}°`);
  }
});

test('Apollo 17 landed in the morning', () => {
  const { alt } = seenFrom(stopById('apollo17'), 'sun', day('1972-12-11T19:55'));
  assert.ok(alt > 10 && alt < 18, `${alt.toFixed(1)}°`);
});

test('the Sun rises and sets at the level horizon, in the right order', () => {
  for (const stop of STOPS) {
    const from = day('2026-12-25'),
      up = nextSun(stop, from, true),
      down = nextSun(stop, up, false);
    assert.ok(Math.abs(seenFrom(stop, 'sun', up).alt) < 0.001);
    assert.ok(Math.abs(seenFrom(stop, 'sun', down).alt) < 0.001);
    assert.ok(seenFrom(stop, 'sun', (up + down) / 2).alt > 20, stop.id);
    const light = down - up,
      noon = stop.world === 'moon' ? 14.77 : 0.514;
    assert.ok(Math.abs(light / noon - 1) < 0.12, `${stop.id}: ${light}`);
  }
});

test('Phobos crosses the Sun over Jezero on 2 April 2022, as Perseverance filmed', () => {
  const c = nextCover(stopById('delta'), 'phobos', day('2022-04-02'), 1.1);
  assert.ok(c, 'no crossing found');
  assert.equal(iso(c.best).slice(0, 10), '2022-04-02');
  assert.ok(c.share > 0.05 && c.share < 0.4, `${c.share}`);
  const seconds = (c.to - c.from) * 86400;
  assert.ok(seconds > 15 && seconds < 45, `${seconds.toFixed(0)} s`); // NASA: a little over 40 seconds
});

// Found by looking at every few minutes of the whole time, which takes minutes.
const CROSSINGS = {
  'phobos 2021-02-19 760':
    '2022-04-02T10:54 2022-04-03T18:10 2022-04-06T14:32 2022-04-09T19:25 2022-11-18T20:27 2022-11-19T19:13 2022-11-20T18:01 2022-11-26T04:51 2022-11-26T19:20',
  'deimos 2021-02-19 1400': '2022-12-05T02:05 2022-12-06T09:26 2024-01-20T01:33 2024-10-26T23:05',
  'deimos 2026-12-25 1400': '2027-11-01T05:18 2028-07-31T11:09 2030-06-20T17:47 2030-06-22T01:02',
};
for (const [name, list] of Object.entries(CROSSINGS))
  test(`no crossing is missed: ${name}`, () => {
    const [by, from, days] = name.split(' '),
      found = [];
    for (let t = day(from), end = t + +days; ;) {
      const c = nextCover(stopById('delta'), by, t, end - t);
      if (!c) break;
      found.push(iso(c.best).slice(0, 16));
      t = c.to + 1e-4;
    }
    assert.deepEqual(found, list.split(' '));
  });

test('Earth covers the Sun at Apollo 17 during lunar eclipses, and only then', () => {
  const stop = stopById('apollo17');
  let t = day('2026-12-25');
  for (let k = 0; k < 4; k++) {
    const c = nextCover(stop, 'earth', t, 1500);
    assert.ok(c, 'none found');
    const near = lunar.find(([when]) => Math.abs(day(when) - c.best) < 2 / 24);
    assert.ok(near, `no lunar eclipse at ${iso(c.best)}`);
    assert.ok(cover(stop, 'earth', c.best).share === c.share);
    t = c.to + 1;
  }
});

test('every stop says what it is and where that comes from', () => {
  assert.equal(new Set(STOPS.map((s) => s.id)).size, 7);
  for (const s of STOPS)
    for (const key of ['site', 'name', 'text', 'moment', 'when']) assert.ok(s[key], `${s.id}: ${key}`);
  for (const s of STOPS) assert.match(s.source.url, /^https:/);
});
