// The measured ground: the maps of slopes show known mountains and craters exactly where they are.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as P from '../site/js/astro/places.js';
import { DEG } from '../site/js/core/constants.js';
import { loadJSON } from '../site/js/core/files.js';
import { MOON_DEFS, PLANET_DEFS, SURFACES } from '../site/js/data/bodies.js';
import { RELIEF } from '../site/js/data/sharper-maps.js';
import { readSlopes } from './read-slopes.js';

const names = await loadJSON('surface-names.json');
const maps = {};
const map = (id) => (maps[id] ??= readSlopes(id));

// Slope toward the east and north at a place, in meters per meter, averaged over about 1°.
function at({ width, height, east, north }, lat, lon) {
  const x = Math.floor((((lon + 540) % 360) / 360) * width),
    y = Math.min(height - 1, Math.max(0, Math.floor(((90 - lat) / 180) * height)));
  return [east[y * width + x], north[y * width + x]];
}
// How steeply the ground rises away from a center, averaged over a circle of `r` degrees around it.
function outward(id, lat, lon, r) {
  const { sin, cos, atan2 } = Math,
    [a, q] = [lat * DEG, r * DEG];
  let sum = 0;
  for (let k = 0; k < 72; k++) {
    const way = k * 5 * DEG,
      b = Math.asin(sin(a) * cos(q) + cos(a) * sin(q) * cos(way)),
      turn = atan2(sin(way) * sin(q) * cos(a), cos(q) - sin(a) * sin(b)),
      back = atan2(-sin(turn) * cos(a), cos(b) * sin(a) - sin(b) * cos(a) * cos(turn)),
      [e, n] = at(map(id), b / DEG, lon + turn / DEG);
    sum -= e * sin(back) + n * cos(back);
  }
  return sum / 72;
}
// Average slope toward the east and north, and steepness, between two latitudes and longitudes.
function area(id, south, north, west, east) {
  const sum = [0, 0, 0];
  let n = 0;
  for (let lat = south; lat <= north; lat += 0.5)
    for (let lon = west; lon <= east; lon += 0.5, n++) {
      const [e, u] = at(map(id), lat, lon);
      [e, u, Math.hypot(e, u)].forEach((v, i) => (sum[i] += v));
    }
  return { east: sum[0] / n, north: sum[1] / n, steep: sum[2] / n };
}
const above = (value, limit, what) => assert.ok(value > limit, `${what}: ${value.toFixed(4)}, expected above ${limit}`);
const below = (value, limit, what) => assert.ok(value < limit, `${what}: ${value.toFixed(4)}, expected below ${limit}`);

test('every world with measured ground has its map and says so', () => {
  for (const id of RELIEF) {
    assert.ok(existsSync(new URL(`../site/maps/${id}-relief.jpg`, import.meta.url)), id);
    assert.match(SURFACES[id][1], /relief/i, id);
  }
});

test('the walls of named craters rise outward exactly where the craters are, on all worlds', () => {
  const radius = Object.fromEntries([...PLANET_DEFS, ...MOON_DEFS].map((b) => [b.id, b.radius]));
  for (const id of ['mercury', 'moon', 'mars', 'vesta', 'ceres', 'pluto']) {
    const craters = P.readNames(names, id)
      .filter((p) => p.style === 'crater' && Math.abs(p.lat) < 65)
      .map((p) => ({ ...p, r: p.km / 2 / radius[id] / DEG }))
      .filter((p) => p.r > 1.3 && p.r < 9)
      .slice(0, 40);
    above(craters.length, 8, `${id}, craters`);
    // The same craters looked for a little beside their places have to fit worse.
    const fit = (north, east) =>
      craters.reduce((s, p) => s + outward(id, p.lat + north, p.lon + east / Math.cos(p.lat * DEG), p.r * 0.85), 0) /
      craters.length;
    const here = fit(0, 0);
    above(here, 0.01, `${id}, walls`);
    for (let north = -3; north <= 3; north++)
      for (let east = -3; east <= 3; east++)
        if (north || east) below(fit(north, east), here * 0.9, `${id}, moved by ${north}° north and ${east}° east`);
  }
});

test('Mercury: Rachmaninoff, Raditladi and the rim of Caloris', () => {
  above(outward('mercury', 27.6, 57.4, 3), 0.025, 'wall of Rachmaninoff');
  above(outward('mercury', 27.1, 119.1, 2.8), 0.015, 'wall of Raditladi');
  // The largest basin of all is worn: only the step of its rim, 1,550 km across, stands out from the flat floor.
  const rim = outward('mercury', 31.5, 162, 19);
  above(rim, 0.002, 'rim of Caloris');
  for (const r of [10, 14, 17, 22]) below(outward('mercury', 31.5, 162, r), rim / 2, `Caloris at ${r}°`);
});

test('Venus: Maxwell Montes rise on all sides', () => {
  above(-outward('venus', 65.2, 3.3, 1), 0.01, 'at the top');
  above(-outward('venus', 65.2, 3.3, 4), 0.004, 'at the foot');
});

test('Earth: the Himalaya, Tibet and the Andes', () => {
  above(area('earth', 26.5, 28.5, 82, 88).north, 0.006, 'south side of the Himalaya');
  below(area('earth', 24, 26, 78, 86).steep, 0.002, 'plain of the Ganges');
  above(-area('earth', 35.5, 37.5, 80, 90).north, 0.005, 'north edge of Tibet');
  above(area('earth', -32, -16, -71.5, -69).east, 0.005, 'west side of the Andes');
  above(-area('earth', -25, -15, -66, -63).east, 0.003, 'east side of the Andes');
  // The sea is flat, whatever its floor looks like.
  below(area('earth', -32, -16, -90, -80).steep, 0.0005, 'the Pacific');
});

test('Vesta: the great southern basin and the mountain in its middle', () => {
  above(-outward('vesta', -71.95, 86.3, 12), 0.1, 'central peak of Rheasilvia');
  above(outward('vesta', -71.95, 86.3, 40), 0.2, 'wall of Rheasilvia');
});

test('Ceres: Occator and the lonely mountain Ahuna Mons', () => {
  above(outward('ceres', 19.82, 239.33, 5), 0.08, 'wall of Occator');
  above(-outward('ceres', 19.82, 239.33, 7), 0.01, 'outside of Occator');
  above(-outward('ceres', -10.48, 316.2, 1), 0.12, 'sides of Ahuna Mons');
});

test('Pluto: Sputnik Planitia is flat between rough shores', () => {
  below(area('pluto', 15, 30, 165, 187).steep, 0.0008, 'the ice');
  above(area('pluto', 15, 30, -167, -157).steep, 0.004, 'east shore');
  above(area('pluto', 15, 30, 150, 160).steep, 0.003, 'west shore');
  above(area('pluto', 15, 30, -167, -157).east, 0.003, 'the ground rises toward the east shore');
});

test('Charon: the ridges of Serenity Chasma stand above the smooth plain in the south', () => {
  above(area('charon', -5, 20, -10, 50).steep, 1.5 * area('charon', -25, -10, -20, 20).steep, 'steepness');
});

test('ground nobody has measured is left flat', () => {
  for (const id of ['pluto', 'charon']) assert.equal(area(id, -80, -60, -180, 180).steep, 0, id);
});

test('Phobos has its measured size and its great crater', async () => {
  const bytes = Uint8Array.from(Buffer.from((await loadJSON('shapes.json')).phobos, 'base64')),
    r = new Uint16Array(bytes.buffer),
    km = (lat, lon) =>
      r[Math.round(((90 - lat) / 180) * 128) * 256 + Math.round((((lon + 540) % 360) / 360) * 256)] / 100;
  // Published diameters: 26 × 23 × 18 km.
  [km(0, 0) + km(0, 180), km(0, 90) + km(0, -90), km(90, 0) + km(-90, 0)].forEach((size, i) =>
    assert.ok(Math.abs(size - [26, 23, 18][i]) < 1, `${size} km`),
  );
  const rim = [km(22, -49), km(-20, -49), km(1, -72), km(1, -26)];
  above(rim.reduce((a, b) => a + b) / 4 - km(1, -49), 0.5, 'depth of Stickney in km');
});
