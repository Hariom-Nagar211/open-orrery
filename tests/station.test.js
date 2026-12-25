// The space station: the orbit model against its published test case, and the whole chain against NASA's own path.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { legPosition, toTDB } from '../site/js/astro/orbits.js';
import { satellite } from '../site/js/astro/sgp4.js';
import { readElements, stationPath } from '../site/js/astro/station.js';

const days = (utc) => Date.parse(`${utc}Z`) / 86400000 - 10957.5;

test('SGP4 gives the positions printed in Spacetrack Report No. 3', () => {
  const at = satellite({
    MEAN_MOTION: 16.05824518,
    ECCENTRICITY: 0.0086731,
    INCLINATION: 72.8435,
    RA_OF_ASC_NODE: 115.9689,
    ARG_OF_PERICENTER: 52.6988,
    MEAN_ANOMALY: 110.5714,
    BSTAR: 0.66816e-4,
  });
  for (const [minutes, ...km] of [
    [0, 2328.97, -5995.22, 1719.97],
    [360, 2456.11, -6071.94, 1222.9],
    [1440, 2742.55, -6079.67, -326.39],
  ])
    at(minutes)
      .slice(0, 3)
      .forEach((x, i) => assert.ok(Math.abs(x - km[i]) < 0.02, `${x}, not ${km[i]} after ${minutes} min`));
});

test('the station is where NASA expects it', async () => {
  const { csv, rows } = JSON.parse(await readFile(new URL('./reference/station.json', import.meta.url), 'utf8'));
  const [leg] = stationPath(readElements(csv)).legs,
    tilt = (23.4392911 * Math.PI) / 180;
  assert.ok(rows.length > 8);
  for (const [utc, x, y, z] of rows) {
    const p = legPosition(leg, toTDB(days(utc))),
      want = [x, y * Math.cos(tilt) + z * Math.sin(tilt), z * Math.cos(tilt) - y * Math.sin(tilt)];
    // NASA's path was a week old by then, so the two differ by 3 or 4 seconds of flight.
    assert.ok(Math.hypot(...p.map((v, i) => v - want[i])) < 35, utc);
  }
});

test('elements of something else are refused', () => {
  assert.throws(() => readElements('NORAD_CAT_ID,MEAN_MOTION\n48274,15.6'));
  assert.throws(() => readElements('No GP data found'));
});
