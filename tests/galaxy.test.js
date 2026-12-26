// The model of the Milky Way, against the published measurements it is built from.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ARMS,
  BAR,
  DISK,
  SUN_R,
  armRadius,
  fromGalaxy,
  galacticPlace,
  galaxyMap,
  inGalaxy,
  warp,
} from '../site/js/astro/galaxy.js';
import { DEG, eqToEcl } from '../site/js/core/constants.js';
import { GALAXY_FS } from '../site/js/render/galaxy-shaders.js';

const near = (a, b, off, text) => assert.ok(Math.abs(a - b) <= off, `${text ?? ''} ${a} is not within ${off} of ${b}`);
const arm = (id) => ARMS.find((a) => a.id === id);
const spot = (R, beta) => [R * Math.sin(beta * DEG), R * Math.cos(beta * DEG)];
const direction = (ra, dec) =>
  eqToEcl([Math.cos(dec * DEG) * Math.cos(ra * DEG), Math.cos(dec * DEG) * Math.sin(ra * DEG), Math.sin(dec * DEG)]);
const map = (() => {
  const job = galaxyMap(512);
  for (;;) {
    const { done, value } = job.next();
    if (done) return value;
  }
})();
// Average of one channel over a small patch. 0 young stars, 1 dust, 2 glowing gas, 3 old stars.
const patch = (channel, [x, y], r = 0.25) => {
  let sum = 0,
    n = 0;
  for (let j = 0; j < map.size; j++)
    for (let i = 0; i < map.size; i++) {
      const X = ((i + 0.5) / map.size - 0.5) * 2 * map.reach,
        Y = ((j + 0.5) / map.size - 0.5) * 2 * map.reach;
      if (Math.hypot(X - x, Y - y) < r) ((sum += map.data[4 * (j * map.size + i) + channel]), n++);
    }
  return sum / n;
};

test('arms run through the radii of Reid et al. 2019, Table 2', () => {
  for (const [id, beta, R] of [
    ['norma-outer', 18, 4.46],
    ['scutum-centaurus', 23, 4.91],
    ['sagittarius-carina', 24, 6.04],
    ['local', 9, 8.26],
    ['perseus', 40, 8.87],
    ['norma-outer', 18 - 360, 12.24],
  ])
    near(armRadius(arm(id), beta), R, 1e-9, id);
  assert.equal(armRadius(arm('local'), 120), null); // a short piece, not a whole arm
});

test('seen from the Sun, the arms are tangent where the paper finds them', () => {
  // The largest angle from the center under which a stretch of the arm appears in the fourth quadrant.
  for (const [id, l] of [
    ['norma-outer', 327.5],
    ['scutum-centaurus', 306.1],
    ['sagittarius-carina', 285.6],
  ]) {
    let most = 0;
    for (let beta = -5; beta > -95; beta -= 0.25) {
      const R = armRadius(arm(id), beta);
      if (R >= SUN_R + 0.3) break;
      const [x, y] = spot(R, beta);
      most = Math.max(most, Math.atan2(-x, SUN_R - y) / DEG);
    }
    near(360 - most, l, 2, id);
  }
});

test('the far side goes where the paper draws it', () => {
  // G007.47+00.05 (Sanna et al. 2017), 20.4 kpc away beyond the center, is taken for the Scutum-Centaurus arm.
  const x = 20.4 * Math.sin(7.47 * DEG),
    y = SUN_R - 20.4 * Math.cos(7.47 * DEG);
  near(armRadius(arm('scutum-centaurus'), Math.atan2(x, y) / DEG - 360), Math.hypot(x, y), 2.8);
  for (const a of ARMS) for (const [beta, R] of a.path) assert.ok(R > 3 && R < 17, `${a.id} at ${beta}: ${R}`);
});

test('the disk bends up where the Sun is heading, by 0.74 kpc at 15 kpc', () => {
  near(warp(15, 118), 0.745, 0.005); // steepest a quarter turn after the line of nodes at 28 degrees
  assert.equal(warp(7, 90), 0);
  assert.ok(warp(15, 90) > 0.6 && warp(15, 270) < -0.6);
  near(warp(15, 28), 0, 1e-9);
});

test('places in the sky become places in the galaxy', () => {
  near(Math.hypot(...inGalaxy([0, 0, 0])), SUN_R, 0.001);
  // Sagittarius A*, 266.417 -29.008 (J2000), at the distance of the center
  const c = inGalaxy(direction(266.41684, -29.00781).map((x) => x * SUN_R * 1000));
  near(Math.hypot(...c), 0, 0.02);
  // Deneb lies ahead of the Sun on its way around the center, near the plane; the north galactic pole above it.
  const d = inGalaxy(direction(310.358, 45.2803).map((x) => x * 1000));
  assert.ok(d[0] > 0.98 && Math.abs(d[2]) < 0.06, `Deneb ${d}`);
  near(inGalaxy(direction(192.85948, 27.12825).map((x) => x * 1000))[2], 1, 0.01);
  // And back again.
  fromGalaxy(d).forEach((x, i) => near(x, direction(310.358, 45.2803)[i] * 1000, 1e-3));
  galacticPlace(359.944, -0.046, 1).forEach((x, i) => near(x, direction(266.41684, -29.00781)[i], 1e-3));
});

test('the map has bright arms with dust on their inner side, and a bar at the measured angle', () => {
  // Each arm, and the next one outside it.
  for (const [id, beta, next, laps] of [
    ['perseus', 80, 'norma-outer', 1],
    ['scutum-centaurus', -45, 'sagittarius-carina', 0],
    ['sagittarius-carina', -80, 'scutum-centaurus', -1],
  ]) {
    const R = armRadius(arm(id), beta),
      outside = armRadius(arm(next), beta - 360 * laps) ?? R + 2.4;
    assert.ok(patch(0, spot(R, beta), 0.5) > 1.8 * patch(0, spot((R + outside) / 2, beta), 0.3), `${id} stands out`);
    assert.ok(patch(1, spot(R - 0.3, beta), 0.4) > patch(1, spot(R + 0.5, beta), 0.4), `${id} has its dust inside`);
  }
  assert.ok(BAR.angle >= 27 && BAR.angle <= 33 && BAR.half === 5);
  assert.ok(patch(0, spot(1, 100)) < 20); // hardly any young stars around the middle
});

test('near the Sun the thick disk has 4% as many stars as the thin one', () => {
  const share = (density, length) => density * Math.exp(-SUN_R / length);
  near(share(DISK.thick, DISK.thickLength) / share(DISK.thin, DISK.length), 0.04, 0.004);
});

test('the picture is drawn with the numbers of the model', () => {
  // Along the bar in the shader, from the middle toward its end on our side.
  const [, x, y] = GALAXY_FS.match(/vec2 s = vec2\(p\.x \* ([\d.]+) \+ p\.y \* ([\d.]+)/).map(Number);
  near(Math.atan2(x, y) / DEG, BAR.angle, 0.01);
  assert.ok(GALAXY_FS.includes(`exp(-R / ${DISK.length})`) && !/undefined|NaN/.test(GALAXY_FS));
});

test('the map is the same every time and comes in small pieces', () => {
  const again = galaxyMap(64);
  let steps = 0,
    r;
  while (!(r = again.next()).done) steps++;
  assert.ok(steps >= 32); // or the flight stutters while it is made
  const other = galaxyMap(64);
  let q;
  while (!(q = other.next()).done);
  assert.deepEqual(r.value.data, q.value.data);
});
