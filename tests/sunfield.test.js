// The Sun's field against an exact solution, against its known reversals, and against a second record: spots and flares.
import test from 'node:test';
import assert from 'node:assert/strict';
import { after, className, lightOf, loadFlares, readFlares } from '../site/js/astro/flares.js';
import {
  N_LAT,
  N_LON,
  SOURCE,
  fieldAbove,
  fieldAt,
  finish,
  leading,
  loadField,
  mapped,
  poles,
  surfaceFromSpots,
  surfaceOn,
} from '../site/js/astro/sunfield.js';
import { linesOf } from '../site/js/astro/sunlines.js';
import { DEG } from '../site/js/core/constants.js';
import { groupsOn, loadSunspots } from '../site/js/data/sunspots.js';
import { spotsOf } from '../site/js/render/sun.js';

const [maps, flares, record] = await Promise.all([loadField(), loadFlares(), loadSunspots()]);
const day = (utc) => (Date.parse(utc + 'Z') - Date.UTC(2000, 0, 1, 12)) / 864e5;
const turn = (a) => ((((a + 180) % 360) + 360) % 360) - 180;
const latOf = (j) => 90 - ((j + 0.5) / N_LAT) * 180;
const strongest = (grid, lat, lon, reach) => {
  let most = 0;
  for (let j = 0; j < N_LAT; j++)
    for (let i = 0; i < N_LON; i++) {
      const far = Math.hypot(latOf(j) - lat, turn(((i + 0.5) / N_LON) * 360 - lon) * Math.cos(lat * DEG));
      if (far < reach) most = Math.max(most, Math.abs(grid[j * N_LON + i]));
    }
  return most;
};

test('a bar magnet inside the source surface gives the exact field', () => {
  const grid = new Float32Array(N_LON * N_LAT);
  for (let j = 0; j < N_LAT; j++) grid.fill(Math.sin(latOf(j) * DEG), j * N_LON, (j + 1) * N_LON);
  const f = finish(fieldAbove(grid)),
    k = 2 + SOURCE ** -3;
  for (const r of [1.02, 1.3, 2, 2.4]) {
    const side = fieldAt(f, r, 0, 0, [0, 0, 0])[1],
      top = fieldAt(f, 0.02, r, 0, [0, 0, 0])[1];
    assert.ok(Math.abs(side + (r ** -3 - SOURCE ** -3) / k) < 0.006, `beside it at ${r}: ${side}`);
    assert.ok(Math.abs(top - (2 * r ** -3 + SOURCE ** -3) / k) < 0.012, `above the pole at ${r}: ${top}`);
  }
});
test('as much field leaves the Sun as goes back', () => {
  for (const t of ['2012-03-07T00:00', '2014-10-24T12:00', '2019-06-01T00:00', '2026-10-01T00:00']) {
    const grid = surfaceOn(day(t), maps);
    let sum = 0,
      all = 0;
    for (let j = 0; j < N_LAT; j++)
      for (let i = 0; i < N_LON; i++) {
        const a = Math.cos(latOf(j) * DEG);
        sum += a * grid[j * N_LON + i];
        all += a * Math.abs(grid[j * N_LON + i]);
      }
    assert.ok(Math.abs(sum) < 0.02 * all, `${t}: ${sum} of ${all}`);
  }
});
test('the poles trade places at the maxima of 2013 and 2024', () => {
  const north = (t) => {
    const g = surfaceOn(day(t), maps);
    let s = 0,
      n = 0;
    for (let j = 0; latOf(j) > 62; j++) for (let i = 0; i < N_LON; i++, n++) s += g[j * N_LON + i];
    return s / n;
  };
  assert.ok(north('2010-07-01T00:00') < -1, 'negative in 2010');
  assert.ok(north('2019-01-01T00:00') > 1, 'positive in 2019');
  assert.ok(north('2026-06-01T00:00') < -1, 'negative again in 2026');
  assert.deepEqual(
    [2010, 2019, 2026.4, 1996, 1986].map((y) => Math.sign(poles(y))),
    [-1, 1, -1, 1, -1],
  );
});
test('the giant group of October 2014 is where the spots were recorded', () => {
  const t = day('2014-10-24T12:00'),
    grid = surfaceOn(t, maps),
    [g] = groupsOn(t, record);
  assert.ok(strongest(grid, g.lat, g.lon, 8) > 600, 'strong at the group');
  assert.ok(strongest(grid, g.lat, -g.lon, 8) < 200, 'weak at its mirror image');
});
test('loops leave the surface and come back to field of the other sign', () => {
  const grid = surfaceOn(day('2014-10-24T12:00'), maps),
    f = finish(fieldAbove(grid)),
    lines = finish(linesOf(f)),
    closed = lines.filter((l) => !l.open);
  assert.ok(closed.length > 150 && lines.length > closed.length, `${closed.length} of ${lines.length}`);
  let good = 0;
  for (const { points: p } of closed) {
    const up = [0, p.length - 3].map((k) => {
      const b = fieldAt(f, p[k], p[k + 1], p[k + 2], [0, 0, 0]);
      return b[0] * p[k] + b[1] * p[k + 1] + b[2] * p[k + 2];
    });
    if (up[0] * up[1] < 0) good++;
  }
  assert.ok(good > 0.97 * closed.length, `${good} of ${closed.length}`);
});
test('days without a map use the recorded spots, with the signs of Hale’s law', () => {
  assert.equal(mapped(day('2003-10-28T00:00'), maps), false);
  assert.equal(mapped(day('2014-10-24T00:00'), maps), true);
  assert.equal(mapped(day('2026-12-25T00:00'), maps), 'late');
  assert.equal(mapped(day('2031-01-01T00:00'), maps), false);
  assert.equal(leading(15, 2003), -leading(-15, 2003), 'opposite in the two hemispheres');
  assert.equal(leading(15, 2003), -leading(15, 2014), 'swapped from cycle to cycle');
  const groups = groupsOn(day('2003-10-28T00:00'), record),
    grid = surfaceFromSpots(groups, spotsOf, 2003.8);
  assert.ok(strongest(grid, -16, 283, 8) > 300);
});

// ---------- Flares ----------
// [peak, class on today's scale, latitude and longitude of the region where it was]
const KNOWN = {
  'the flare of 28 October 2003': ['2003-10-28T11:10', 'X25', -16, 285],
  'the flare of 6 September 2017': ['2017-09-06T12:02', 'X15', -9, 117],
  'the flare of 24 October 2014': ['2014-10-24T21:41', 'X4.5', -13, 247],
  'the flare of 16 August 1989': ['1989-08-16T01:17', 'X28', -18, 76],
};
for (const [name, [when, size, lat, lon]] of Object.entries(KNOWN))
  test(`${name} has its recorded minute, strength and place`, () => {
    const t = day(when),
      f = flares.list
        .slice(after(flares.list, t - 0.02), after(flares.list, t + 0.02))
        .sort((a, b) => b.watts - a.watts)[0];
    assert.equal(className(f.watts), size);
    assert.ok(Math.abs(f.peak - t) < 3 / 1440, 'minute');
    assert.ok(Math.abs(f.lat - lat) < 6 && Math.abs(turn(f.lon - lon)) < 8, `${f.lat}, ${f.lon}`);
  });
test('strong flares happen where large groups were recorded that day', () => {
  let near = 0,
    all = 0;
  for (const f of flares.list) {
    if (f.watts < 1e-4 || f.lat === null) continue;
    const groups = groupsOn(f.peak, record);
    if (!groups) continue;
    all++;
    if (groups.some((g) => Math.hypot(g.lat - f.lat, turn(g.lon - f.lon)) < 14)) near++;
  }
  assert.ok(all > 250 && near > 0.85 * all, `${near} of ${all}`);
});
test('flares follow the 11-year cycle, and rise faster than they fade', () => {
  const inYear = (y) => after(flares.list, day(`${y + 1}-01-01T00:00`)) - after(flares.list, day(`${y}-01-01T00:00`));
  assert.ok(inYear(2001) > 20 * inYear(2008) && inYear(2014) > 20 * inYear(2019));
  const f = { start: 0, peak: 0.01, end: 0.02, watts: 1e-4 };
  assert.equal(lightOf(f, 0.01), 1);
  assert.equal(lightOf(f, -0.001), 0);
  assert.ok(lightOf(f, 0.02) > 0.4 && lightOf(f, 0.02) < 0.6, 'half as bright at its recorded end');
});
test('the current list of NOAA is read the same way', () => {
  const [f, ...rest] = readFlares([
    {
      begin_time: '2026-12-26T03:10:00Z',
      max_time: '2026-12-26T03:20:00Z',
      end_time: '2026-12-26T03:31:00Z',
      max_class: 'M1.2',
      max_xrlong: 1.2e-5,
    },
    { begin_time: '2026-12-26T05:10:00Z', max_time: null, end_time: null, max_class: null, max_xrlong: null },
  ]);
  assert.equal(rest.length, 0);
  assert.equal(className(f.watts), 'M1.2');
  assert.ok(Math.abs(f.peak - day('2026-12-26T03:20')) < 1e-6);
});
