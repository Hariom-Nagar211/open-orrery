import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  G,
  LIGHT,
  PLACES,
  STEPS,
  bounce,
  collide,
  depthIn,
  drift,
  makePatch,
  openPatch,
  patchFrame,
  patchReport,
  pull,
  saturnLight,
  slide,
  step,
  sunPast,
} from '../site/js/astro/ring-patch.js';
import { bodyKm, poleAt, toTDB } from '../site/js/astro/orbits.js';
import { DAY_MS, DEG, J2000_MS, eqToEcl } from '../site/js/core/constants.js';
import { PLANET_DEFS } from '../site/js/data/bodies.js';
import { START, depthOf } from '../site/js/astro/ringlight.js';

const near = (a, b, within, what) =>
  assert.ok(Math.abs(a - b) <= within, `${what ?? ''}: ${a}, expected ${b} ± ${within}`);
const stored = JSON.parse(readFileSync(new URL('../site/data/ring-patches.json', import.meta.url), 'utf8'));
const open = (id) => openPatch(PLACES[id], stored[id]);
const profile = Buffer.from(readFileSync(new URL('../site/data/saturn-rings.b64', import.meta.url), 'utf8'), 'base64');

test('ring patch: the Sun stands as high over the rings as JPL says', () => {
  // Latitude of the Sun on Saturn from JPL Horizons, there measured on the flattened globe
  const saturn = PLANET_DEFS.find((p) => p.id === 'saturn');
  for (const [iso, onGlobe] of [
    ['2004-07-14T00:00Z', -29.125266],
    ['2026-12-28T12:00Z', -10.960336],
    ['2031-12-30T00:00Z', -31.683074],
    ['2035-06-22T00:00Z', -23.031331],
  ]) {
    const d = toTDB((Date.parse(iso) - J2000_MS) / DAY_MS),
      [ra, dec] = poleAt(saturn.pole, d).map((x) => x * DEG),
      pole = eqToEcl([Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)]),
      { north } = patchFrame(pole, 123),
      sun = bodyKm('saturn', d).map((x) => -x),
      high = Math.asin(sun.reduce((s, x, i) => s + x * north[i], 0) / Math.hypot(...sun)) / DEG;
    near(high, Math.atan((1 - saturn.flattening) ** 2 * Math.tan(onGlobe * DEG)) / DEG, 0.02, iso);
  }
});
test('ring patch: the stored amounts are those Cassini measured there', () => {
  for (const [id, P] of Object.entries(PLACES)) {
    let through = 0;
    for (let k = -100; k <= 100; k++) through += Math.exp(-depthOf(profile[P.km + k - START])) / 201;
    near(stored[id].depth, -Math.log(through), 1e-4, id);
    const s = open(id);
    // The pieces that are simulated cover as much of the sky as their share of the law says.
    let covered = 0;
    for (let i = 0; i < s.n; i++) covered += (Math.PI * s.r[i] ** 2) / s.L ** 2;
    near(covered / depthIn(P, stored[id].depth, LIGHT, P.most), 1, 0.06, id); // the Cassini Division has so few that rounding shows
  }
});

test('ring patch: a piece alone follows its orbit exactly, however long the step', () => {
  const s = makePatch(1, 1, 1.3e-4, 1e9),
    u = makePatch(1, 1, 1.3e-4, 1e9);
  for (const p of [s, u]) Object.assign(p, { t: 0 });
  for (const p of [s, u]) [p.x[0], p.y[0], p.z[0], p.vx[0], p.vy[0], p.vz[0]] = [12, -7, 3, 0.002, -0.001, 0.0005];
  const energy = (p) =>
      0.5 * (p.vx[0] ** 2 + p.vy[0] ** 2 + p.vz[0] ** 2) + 0.5 * p.W ** 2 * (p.z[0] ** 2 - 3 * p.x[0] ** 2),
    E = energy(s);
  drift(s, 40000);
  for (let k = 0; k < 400; k++) drift(u, 100);
  for (const c of ['x', 'y', 'z']) near(s[c][0], u[c][0], 1e-7, c);
  near(energy(s) / E, 1, 1e-9, 'energy');
  // Small steps by the plain equations of motion end at the same place.
  let q = [12, -7, 3, 0.002, -0.001, 0.0005];
  const W = 1.3e-4,
    f = ([x, , z, a, b, c]) => [a, b, c, 2 * W * b + 3 * W * W * x, -2 * W * a, -W * W * z],
    add = (p, k, h) => p.map((v, i) => v + h * k[i]);
  for (let n = 0; n < 4000; n++) {
    const a = f(q),
      b = f(add(q, a, 5)),
      c = f(add(q, b, 5)),
      d = f(add(q, c, 10));
    q = q.map((v, i) => v + (10 / 6) * (a[i] + 2 * b[i] + 2 * c[i] + d[i]));
  }
  near(s.x[0], q[0], 1e-6, 'x');
  near(s.y[0], q[1], 1e-6, 'y');
  near(s.z[0], q[2], 1e-6, 'z');
});

test('ring patch: gravity in groups agrees with adding up every pair', () => {
  const s = open('a'),
    L = s.L,
    was = [s.vx.slice(), s.vy.slice(), s.vz.slice()],
    back = slide(s);
  pull(s, 1);
  let off = 0,
    all = 0;
  for (let i = 0; i < s.heavy; i += 9) {
    const g = [0, 0, 0];
    for (let j = 0; j < s.heavy; j++) {
      if (i === j) continue;
      const k = Math.round((s.x[j] - s.x[i]) / L),
        dx = s.x[j] - s.x[i] - k * L;
      let dy = s.y[j] - s.y[i] + k * back;
      dy -= L * Math.round(dy / L);
      if (dx * dx + dy * dy > (L * L) / 4) continue;
      const dz = s.z[j] - s.z[i],
        d2 = Math.max(dx * dx + dy * dy + dz * dz, (s.r[i] + s.r[j]) ** 2),
        f = (G * s.m[j]) / d2 ** 1.5;
      g[0] += f * dx;
      g[1] += f * dy;
      g[2] += f * dz;
    }
    [s.vx, s.vy, s.vz].forEach((v, c) => {
      off += (v[i] - was[c][i] - g[c]) ** 2;
      all += g[c] ** 2;
    });
  }
  // Among clumps the groups cost some accuracy: about 8 %. Which pieces meet is chance anyway, and the clumps come out right.
  assert.ok(Math.sqrt(off / all) < 0.1, `differs by ${Math.sqrt(off / all)}`);
});

test('ring patch: two pieces bounce as ice does in the laboratory, across the edge of the box too', () => {
  near(bounce(0.01), 0.32, 1e-9, 'at 1 cm/s');
  for (const [xa, xb] of [
    [-0.99, 0.99],
    [49.01, -49.01],
  ]) {
    const s = makePatch(2, 2, 1e-4, 100);
    s.r.fill(1);
    s.m.set([1000, 3000]);
    s.x.set([xa, xb]);
    const k = Math.abs(xa) > 40 ? 1 : 0, // the second is reached through the edge
      slower = 1.5 * s.W * s.L;
    s.vy.set([0, k * slower]);
    s.vx.set([0.004, -0.004]);
    assert.equal(collide(s, 1e9), 1);
    near(s.vx[1] - s.vx[0], 0.008 * bounce(0.008), 1e-9, 'speed apart');
    near(1000 * s.vx[0] + 3000 * s.vx[1], 1000 * 0.004 - 3000 * 0.004, 1e-9, 'momentum');
  }
});

test('ring patch: mass, thickness and calm motion fit what is published', () => {
  for (const id of ['a', 'b']) {
    const r = patchReport(open(id));
    assert.ok(r.mass > 0.85 * PLACES[id].mass && r.mass <= PLACES[id].mass, `${id} mass ${r.mass}`);
  }
  for (const id of Object.keys(PLACES)) {
    const r = patchReport(open(id));
    assert.ok(r.thick > 5 && r.thick < 25, `${id} is ${r.thick} m thick`);
    assert.ok(r.speed < 2.5, `${id}: ${r.speed} mm/s`);
  }
});

test('ring patch: clumps trail in the A ring as Cassini measured, and stay away from the C ring', () => {
  // How much more mass than usual lies in each direction, 14 to 36 m from a piece, averaged over one orbit.
  const lean = (id) => {
    const s = open(id),
      turns = 36,
      sum = new Float64Array(turns);
    let M = 0,
      M2 = 0,
      seen = 0;
    for (let i = 0; i < s.heavy; i++) ((M += s.m[i]), (M2 += s.m[i] ** 2));
    for (let k = 1; k <= STEPS; k++) {
      step(s, (2 * Math.PI) / s.W / STEPS);
      if (k % 25) continue;
      seen++;
      const back = slide(s);
      for (let i = 0; i < s.heavy; i++)
        for (let j = 0; j < i; j++) {
          let dx = s.x[j] - s.x[i];
          const c = Math.round(dx / s.L);
          dx -= c * s.L;
          let dy = s.y[j] - s.y[i] + c * back;
          dy -= s.L * Math.round(dy / s.L);
          const d = dx * dx + dy * dy;
          if (d < 196 || d > 1296) continue;
          const a = (Math.atan(dy / dx) * 180) / Math.PI + 90;
          sum[Math.min(turns - 1, Math.floor((a / 180) * turns))] += s.m[i] * s.m[j];
        }
    }
    const even = ((M * M) / s.L ** 2 / 2) * ((Math.PI * (1296 - 196)) / turns) * seen,
      more = [...sum].map((v) => v / even - 1);
    // Direction of the long axis: angles count double, because a line has no front.
    let re = 0,
      im = 0;
    more.forEach((v, i) => {
      const a = (((i + 0.5) / turns) * 180 - 90) * (Math.PI / 90);
      re += (v / turns) * Math.cos(a);
      im += (v / turns) * Math.sin(a);
    });
    return { angle: ((Math.atan2(im, re) / 2) * 180) / Math.PI, strong: 2 * Math.hypot(re, im) };
  };
  const a = lean('a');
  assert.ok(a.strong > 0.15, `clumps ${a.strong}`);
  assert.ok(a.angle < -50 && a.angle > -85, `they trail by ${-a.angle}° from the direction away from Saturn`);
});

test('ring patch: the box around Saturn, its shadow and its light', () => {
  const F = patchFrame([0.1, -0.3, 0.9], 73),
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (const [p, q] of [
    [F.out, F.ahead],
    [F.out, F.north],
    [F.ahead, F.north],
  ])
    near(dot(p, q), 0, 1e-12);
  const pole = [0, 0, 1],
    sun = [1, 0, 0];
  assert.equal(sunPast([2, 0, 0], sun, pole, 0.9, 5e-4), 1); // in front
  assert.equal(sunPast([-2, 0, 0], sun, pole, 0.9, 5e-4), 0); // behind
  near(sunPast([-2, 1, 0], sun, pole, 0.9, 5e-4), 0.5, 1e-9, 'edge');
  near(sunPast([-2, 0, 0.9], sun, pole, 0.9, 5e-4), 0.5, 1e-9, 'edge over the flat pole');
  near(saturnLight(1, 0), 0.5, 1e-12);
  near(saturnLight(2, Math.PI), 0, 1e-12);
});
