// The addresses of the sharper map tiles cover each world exactly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { MOON_DEFS, PLANET_DEFS, SURFACES } from '../site/js/data/bodies.js';
import { SHARPER_MAPS } from '../site/js/data/sharper-maps.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test('every sharper map belongs to a world with a real map or real ground under its clouds', () => {
  const known = [...PLANET_DEFS, ...MOON_DEFS].map((b) => b.id);
  for (const id of Object.keys(SHARPER_MAPS)) {
    assert.ok(known.includes(id), id);
    assert.ok(SURFACES[id][0] || /Underneath is the real/.test(SURFACES[id][1]), id);
  }
});

test('tiles fill the map at every level that is used', () => {
  for (const [id, map] of Object.entries(SHARPER_MAPS))
    for (let z = 3; z <= map.last; z++) {
      const columns = (map.width * 2 ** z) / map.px;
      assert.equal(columns % 1, 0, `${id}, level ${z}: ${columns} columns`);
      assert.equal((columns / 2) % 1, 0, `${id}, level ${z}: ${columns / 2} rows`);
    }
});

test('USGS pieces run from 180° west to 180° east and from pole to pole', () => {
  const box = (z, x, y) =>
    SHARPER_MAPS.io
      .url(z, x, y)
      .match(/BBOX=([^&]*)/)[1]
      .split(',')
      .map(Number);
  const [west, , , north] = box(4, 0, 0);
  const [, south, east] = box(4, 15, 7);
  (near(west, -180), near(north, 90), near(east, 180), near(south, -90));
});

test('every full map has a small copy to start with', () => {
  for (const id of [
    'earth',
    'moon',
    'mars',
    'jupiter',
    'saturn',
    'uranus',
    'neptune',
    'iapetus',
    'miranda',
    'milkyway',
  ])
    for (const folder of ['', 'small/'])
      assert.ok(existsSync(new URL(`../site/maps/${folder}${id}.jpg`, import.meta.url)), folder + id);
});
