// The page's own orbit code against JPL Horizons positions that were kept out of the fit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { AU_KM } from '../site/js/core/constants.js';
import { PLANET_DEFS } from '../site/js/data/bodies.js';
import { heliocentric, moonVector } from '../site/js/astro/orbits.js';

const JPL = JSON.parse(await readFile(new URL('./reference/positions.json', import.meta.url), 'utf8'));
const worst = (rows, at) =>
  Math.max(...rows.map(([d, x, y, z]) => ((p) => Math.hypot(p[0] - x, p[1] - y, p[2] - z))(at(d))));

// Largest error allowed, in km.
const PLANETS = {
  mercury: 100,
  venus: 10,
  earth: 5,
  mars: 20,
  vesta: 60,
  ceres: 100,
  jupiter: 600,
  saturn: 700,
  uranus: 1600,
  neptune: 1600,
  pluto: 1600,
  eris: 1200,
};
for (const [id, limit] of Object.entries(PLANETS)) {
  test(`${id} stays within ${limit} km of JPL`, () => {
    const { el } = PLANET_DEFS.find((p) => p.id === id);
    const at = (d) => ((h) => [h.x * AU_KM, h.y * AU_KM, h.z * AU_KM])(heliocentric(id, el, d));
    const error = worst(JPL.planets[id], at);
    assert.ok(error < limit, `${error.toFixed(1)} km`);
  });
}

// Moons other than ours follow fitted orbits: allow a quarter of a degree as seen from their planet.
for (const [id, rows] of Object.entries(JPL.moons)) {
  const limit = id === 'moon' ? 1 : (Math.hypot(...rows[0].slice(1)) * Math.PI) / 180 / 4;
  test(`${id} stays within ${Math.round(limit).toLocaleString('en')} km of JPL`, () => {
    const error = worst(rows, (d) => moonVector(id, d));
    assert.ok(error < limit, `${error.toFixed(1)} km`);
  });
}
