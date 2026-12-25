// The packed sunspot record against days whose groups are known, line by line from the original files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { heliocentric } from '../site/js/astro/orbits.js';
import { DEG, eqToEcl } from '../site/js/core/constants.js';
import { PLANET_DEFS } from '../site/js/data/bodies.js';
import { groupsOn, loadSunspots, readRegions } from '../site/js/data/sunspots.js';
import { spotsOf } from '../site/js/render/sun.js';

const record = await loadSunspots();
const day = (utc) => (Date.parse(utc + 'Z') - Date.UTC(2000, 0, 1, 12)) / 864e5;
const turn = (a) => ((((a + 180) % 360) + 360) % 360) - 180;

// [when, latitude, Carrington longitude, distance from the central meridian (west positive), area]
const KNOWN = {
  'the great group of April 1947': ['1947-04-07T07:22', -24.1, 82.8, 1.3, 5931],
  'region 10486 in October 2003': ['2003-10-28T00:00', -16, 283, -18, 2180],
  'region 10484 in October 2003': ['2003-10-28T00:00', 3, 355, 54, 1440],
  'region 13664 in May 2024': ['2024-05-11T00:00', -17, 347, 48, 2400],
};
for (const [name, [utc, lat, lon, west, area]] of Object.entries(KNOWN))
  test(`${name} has its recorded place and size`, () => {
    const found = groupsOn(day(utc), record).filter(
      (g) => Math.abs(g.lat - lat) < 3 && Math.abs(turn(g.lon - lon)) < 4,
    );
    assert.equal(found.length, 1);
    assert.ok(Math.abs(found[0].area / area - 1) < 0.12, `${found[0].area}`);
    // Seen from Earth it must stand as far from the middle of the disk as the observers noted.
    const e = heliocentric('earth', PLANET_DEFS.find((p) => p.id === 'earth').el, day(utc));
    assert.ok(Math.abs(turn(found[0].lon - facingEarth(e, day(utc))) - west) < 4);
  });

// Carrington longitude in the middle of the disk, from the pole and prime meridian of the Sun used by the page.
function facingEarth(e, d) {
  const a = 286.13 * DEG,
    b = 63.87 * DEG,
    P = eqToEcl([Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)]),
    Q = eqToEcl([-Math.sin(a), Math.cos(a), 0]),
    R = [P[1] * Q[2] - P[2] * Q[1], P[2] * Q[0] - P[0] * Q[2], P[0] * Q[1] - P[1] * Q[0]],
    dot = (v) => v[0] * e.x + v[1] * e.y + v[2] * e.z;
  return Math.atan2(dot(R), dot(Q)) / DEG - (84.176 + 14.1844 * d);
}

test('days without spots, and days without a record, are told apart', () => {
  assert.deepEqual(groupsOn(day('2008-08-15T12:00'), record), []);
  assert.deepEqual(groupsOn(day('2019-12-01T12:00'), record), []);
  assert.equal(groupsOn(day('1874-12-01T12:00'), record), null); // listed as a missing day
  assert.equal(groupsOn(day('1850-01-01T12:00'), record), null);
  assert.equal(groupsOn(day('2080-01-01T12:00'), record), null);
});

test('the record shows the 11-year cycle and the belts where spots live', () => {
  const mean = (from, to) => {
    let sum = 0,
      n = 0;
    for (let d = day(from); d < day(to); d += 10, n++) sum += groupsOn(d, record)?.length ?? 0;
    return sum / n;
  };
  assert.ok(mean('1957-01-01', '1959-01-01') > 8);
  assert.ok(mean('2024-01-01', '2025-01-01') > 5);
  assert.ok(mean('2019-01-01', '2020-01-01') < 0.5);
  for (const g of record.groups) assert.ok(Math.abs(g.lat) < 62 && g.lon < 360 && Math.abs(g.slope) < 4);
});

test('the spots drawn for a group cover its area and stay around its place', () => {
  const group = { lat: -20, lon: 100, area: 1000, single: false },
    spots = spotsOf(group);
  const area = spots.reduce((a, s) => a + s[3] ** 2 / 2e-6, 0);
  assert.ok(Math.abs(area - 1000) < 1);
  for (const [x, y, z] of spots) {
    assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-9);
    assert.ok(Math.abs(Math.asin(y) / DEG + 20) < 5);
    assert.ok(Math.abs(turn(Math.atan2(-z, x) / DEG - 100)) < 8);
  }
  assert.ok(spots[0][1] > spots[1][1], 'the leading spot is nearer the equator');
});

test('the current list of NOAA is read the same way', () => {
  const row = (observed_date, area, carrington_longitude = 316) => ({
    observed_date,
    region: 4593,
    latitude: -15,
    carrington_longitude,
    area,
    spot_class: 'Hrx',
  });
  const r = readRegions(
    [row('2026-12-24', 20), row('2026-12-23', 40), { observed_date: '2026-12-20', area: null }],
    9999,
  );
  const [g] = groupsOn(day('2026-12-24T12:00'), r);
  assert.deepEqual([g.lat, g.lon, Math.round(g.area), g.single], [-15, 316, 30, true]);
  assert.deepEqual(groupsOn(day('2026-12-21T12:00'), r), []);
  assert.equal(groupsOn(day('2026-11-01T12:00'), r), null);
});
