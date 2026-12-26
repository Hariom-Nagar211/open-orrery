// Distances and times across the universe, against published numbers.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  LY_KM,
  LY_PC,
  OLDEST_LIGHT,
  amount,
  comoving,
  lightTime,
  lookback,
  packGalaxies,
  redshiftAt,
  unpackGalaxies,
} from '../site/js/astro/cosmos.js';

const near = (a, b, share, what) => assert.ok(Math.abs(a / b - 1) < share, `${what}: ${a} instead of ${b}`);

// Redshift, distance in Mpc, light travel time in billions of years: Ned Wright's Cosmology Calculator (astro.ucla.edu/~wright/CosmoCalc.html)
// for a flat universe with the same Hubble constant and share of matter.
const WRIGHT = [
  [0.01, 44.205, 0.143463],
  [0.1, 432.564, 1.3452],
  [0.5, 1946.39, 5.19621],
  [1, 3395.54, 7.93541],
  [2, 5307.96, 10.5098],
  [3, 6503.66, 11.6427],
  [1089.8, 13880.5, 13.7857],
];
test('distances and light travel times agree with a published calculator', () => {
  for (const [z, mpc, gyr] of WRIGHT) {
    near(comoving(z), mpc, 0.001, `distance at redshift ${z}`);
    near(lookback(comoving(z)) / 1e9, gyr, 0.001, `light time at redshift ${z}`);
    near(redshiftAt(comoving(z)), z, 0.001, 'and back');
  }
});
test('the oldest light is as far and as old as Planck found', () => {
  // Planck 2018 results VI, Table 2, last column: the sound horizon of 144.57 Mpc fills an angle of 0.0104119.
  const mpc = 144.57 / 0.0104119;
  near(OLDEST_LIGHT, mpc, 0.002, 'distance');
  near(lookback(OLDEST_LIGHT) / 1e9, 13.787, 0.002, 'age of the universe');
  assert.equal((OLDEST_LIGHT / LY_PC / 1000).toFixed(1), '45.3', 'billions of light-years');
});
test('light cannot have come from beyond the horizon', () => {
  assert.equal(lookback(20000), Infinity);
  assert.equal(redshiftAt(20000), Infinity);
  assert.equal(comoving(0), 0);
  assert.equal(lookback(0), 0);
});
test('light time counts the stretching of space far out, without a jump', () => {
  const km = (mpc) => (mpc * 1e6 * LY_KM) / LY_PC;
  assert.deepEqual(lightTime(km(OLDEST_LIGHT)), { value: 1.38e10, unit: 'year' });
  assert.equal(lightTime(km(30000)).value, Infinity);
  assert.deepEqual(lightTime(2.5e6 * LY_KM), { value: 2.5e6, unit: 'year' });
  near(lookback(9.99) / (9.99e6 / LY_PC), 1, 0.002, 'where the simple rule ends');
});
test('large numbers come in words', () => {
  assert.equal(amount(4.2), '4.2');
  assert.equal(amount(75000), '75,000');
  assert.equal(amount(2.5e6), '2.5 million');
  assert.equal(amount(53800000), '53.8 million');
  assert.equal(amount(1.38e10), '13.8 billion');
  assert.equal(amount(9.996e8), '1 billion');
});
test('galaxies survive packing', () => {
  const sets = [
    [
      { lon: 10, lat: -89.9, mpc: 0.11, kpc: 0.25 },
      { lon: 359.999, lat: 45, mpc: 16.5, kpc: 20.5 },
    ],
    [],
    [{ lon: 180, lat: 0, mpc: 9500 }],
  ];
  const back = unpackGalaxies(packGalaxies(sets));
  assert.deepEqual(
    back.map((s) => s.length / 3),
    [2, 0, 1],
  );
  assert.deepEqual([...back[0].sizes], [0.25, 20.5]);
  sets.forEach((set, k) =>
    set.forEach((g, i) => {
      const p = [0, 1, 2].map((j) => back[k][3 * i + j]),
        far = Math.hypot(...p);
      near(far, g.mpc, 0.0002, 'distance');
      assert.ok(Math.abs((Math.asin(p[2] / far) * 180) / Math.PI - g.lat) < 0.005, 'latitude');
      const turn = (((Math.atan2(p[1], p[0]) * 180) / Math.PI - g.lon + 540) % 360) - 180;
      assert.ok(Math.abs(turn) < 0.006, `longitude off by ${turn}`);
    }),
  );
});
