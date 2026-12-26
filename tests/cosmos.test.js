// Stars in three dimensions, against published distances and directions.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { LY_PC, SUN_MAG, apparent, lightTime, unpackStars } from '../site/js/astro/cosmos.js';
import { DEG, eqToEcl } from '../site/js/core/constants.js';

const read = (name) => readFile(new URL(`../site/data/${name}`, import.meta.url), 'utf8');
const stars = unpackStars(Buffer.from(await read('deep-stars.b64'), 'base64'));
const names = JSON.parse(await read('deep-names.json'));
const direction = (raHours, dec) => {
  const a = raHours * 15 * DEG,
    d = dec * DEG;
  return eqToEcl([Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]);
};
const place = (i) => [0, 1, 2].map((k) => stars.pos[3 * i + k]);
const apart = (a, b) => {
  const dot = a.reduce((s, x, i) => s + x * b[i], 0) / Math.hypot(...a) / Math.hypot(...b);
  return Math.acos(Math.min(1, dot)) / DEG;
};
const named = (name) => names.find(([n]) => n === name)[1];

// Right ascension (h), declination (°), light-years, magnitude; SIMBAD positions, parallaxes of Hipparcos (van Leeuwen 2007).
const KNOWN = {
  'Proxima Centauri': [14.49526, -62.6795, 4.24, 11.1, 0.01],
  Sirius: [6.752481, -16.7161, 8.6, -1.46, 0.01],
  Procyon: [7.655033, 5.225, 11.46, 0.37, 0.01],
  Altair: [19.846388, 8.8683, 16.73, 0.77, 0.01],
  Vega: [18.61565, 38.7837, 25.04, 0.03, 0.01],
  Fomalhaut: [22.960845, -29.6222, 25.13, 1.16, 0.01],
  Pollux: [7.755264, 28.0262, 33.78, 1.14, 0.02],
  Arcturus: [14.26103, 19.1825, 36.7, -0.05, 0.02],
  Aldebaran: [4.598677, 16.5093, 66.6, 0.86, 0.03],
  Spica: [13.419883, -11.1613, 250, 0.97, 0.05],
  Betelgeuse: [5.919529, 7.4071, 498, 0.5, 0.05],
  Polaris: [2.530301, 89.2641, 433, 1.98, 0.03],
};
for (const [name, [ra, dec, ly, mag, share]] of Object.entries(KNOWN))
  test(`${name} is where it is known to be`, () => {
    const i = named(name),
      p = place(i),
      far = Math.hypot(...p);
    assert.ok(apart(p, direction(ra, dec)) < 0.05, `${apart(p, direction(ra, dec)).toFixed(3)}° off`);
    assert.ok(Math.abs(far / LY_PC / ly - 1) < share, `${(far / LY_PC).toFixed(2)} light-years`);
    assert.ok(
      Math.abs(apparent(stars.mag[i], far) - mag) < 0.12,
      `magnitude ${apparent(stars.mag[i], far).toFixed(2)}`,
    );
  });

test('from Alpha Centauri, the Sun is a bright star in Cassiopeia', () => {
  const p = place(named('Rigil Kentaurus')),
    back = p.map((x) => -x);
  assert.ok(Math.abs(apparent(SUN_MAG, Math.hypot(...p)) - 0.45) < 0.1);
  // Opposite of Alpha Centauri: 2 h 39.6 min, +60° 50′, next to Epsilon Cassiopeiae (1 h 54.4 min, +63° 40′).
  assert.ok(apart(back, direction(2.66, 60.83)) < 0.1);
  assert.ok(apart(back, direction(1.9066, 63.67)) < 7);
});

test('phones, which draw only the first half, miss no neighbor and no star the naked eye sees', () => {
  assert.ok(stars.count > 100000);
  const far = Array.from({ length: stars.count }, (_, i) => Math.hypot(...place(i))),
    seen = far.map((pc, i) => apparent(stars.mag[i], pc)),
    half = stars.count / 2;
  assert.ok(seen.filter((m) => m < 6.5).length > 8700);
  assert.ok(far.filter((pc) => pc < 10).length > 250);
  assert.ok(seen.every((m, i) => i < half || (m > 6.6 && far[i] > 10)));
});

test('light needs the time it needs', () => {
  assert.deepEqual(lightTime(384400), { value: 1.3, unit: 'second' });
  assert.deepEqual(lightTime(149597870.7), { value: 8.3, unit: 'minute' });
  assert.deepEqual(lightTime(30.07 * 149597870.7), { value: 4.2, unit: 'hour' });
  assert.deepEqual(lightTime(9.4607e12 * 4.2465), { value: 4.2, unit: 'year' });
  assert.deepEqual(lightTime(9.4607e12 * 106.15), { value: 106, unit: 'year' });
  assert.deepEqual(lightTime(9.4607e12 * 2.5e6), { value: 2500000, unit: 'year' });
});

test('seen from home, the stars in three dimensions equal the sky of today', async () => {
  const bytes = Buffer.from(await read('stars.b64'), 'base64'),
    near = new Map(), // stars of the new file by direction, in squares of one degree
    square = (v) => v.map((x) => Math.floor(x * 57.3));
  for (let i = 0; i < stars.count; i++) {
    const p = place(i),
      pc = Math.hypot(...p),
      m = apparent(stars.mag[i], pc);
    if (m > 7) continue;
    const u = p.map((x) => x / pc),
      key = square(u).join();
    near.set(key, [...(near.get(key) ?? []), { u, m }]);
  }
  let count = 0;
  const strange = [];
  for (let i = 0; i < bytes.length / 6; i++) {
    const m = bytes.readUInt8(6 * i + 4) / 25 - 2;
    if (m > 5) continue;
    count++;
    const u = direction((bytes.readUInt16LE(6 * i) / 65535) * 24, (bytes.readInt16LE(6 * i + 2) / 32767) * 90),
      [x, y, z] = square(u),
      around = [-1, 0, 1].flatMap((a) =>
        [-1, 0, 1].flatMap((b) => [-1, 0, 1].flatMap((c) => near.get([x + a, y + b, z + c].join()) ?? [])),
      );
    if (!around.some((s) => apart(s.u, u) < 0.05 && Math.abs(s.m - m) < 0.25)) strange.push([m, u]);
  }
  assert.ok(count > 1500);
  assert.ok(
    strange.length < 0.01 * count,
    `${strange.length} of ${count} differ, the brightest of magnitude ${Math.min(...strange.map((s) => s[0]))}`,
  );
});
