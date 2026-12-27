// The main belt: where its asteroids are compared with JPL Horizons, their shapes and rotation, the gaps, and the search.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  EPOCH,
  Path,
  TYPES,
  allAt,
  asteroidAt,
  findAsteroids,
  findNeighbor,
  loadBelt,
} from '../site/js/astro/asteroids.js';
import { AU_KM } from '../site/js/core/constants.js';
import { STORIES, TYPE_TEXT } from '../site/js/data/asteroids.js';

const read = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url)));
const reference = read('./reference/asteroids.json');
const shapes = read('../site/data/asteroid-shapes.json');
const B = await loadBelt();
const indexOf = (number) => B.number.indexOf(+number);
const apart = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

test('the list is complete, in order, and every value is possible', () => {
  assert.ok(B.count > 63000, `${B.count} asteroids`);
  for (let i = 0; i < B.count; i++) {
    if (i) assert.ok(B.number[i] > B.number[i - 1], `number ${B.number[i]} is out of order`);
    if (!(B.a[i] > 1.7 && B.a[i] < 4.6 && B.H[i] < 15.01 && B.type[i] < TYPES.length))
      assert.fail(`asteroid ${B.number[i]} has impossible values`);
  }
  // Ceres and Vesta are worlds of their own in data/bodies.js.
  assert.equal(indexOf(1), -1);
  assert.equal(indexOf(4), -1);
  for (const [number, name] of [
    [2, 'Pallas'],
    [16, 'Psyche'],
    [216, 'Kleopatra'],
    [951, 'Gaspra'],
  ])
    assert.equal(B.name[indexOf(number)], name);
});

test('a visited asteroid is where JPL has it, from 1900 to 2100', () => {
  for (const [number, rows] of Object.entries(reference)) {
    const path = new Path(B, indexOf(number));
    for (const [d, ...km] of rows) {
      const off = apart(path.at(d), km.map((x) => x / AU_KM)) * AU_KM; // prettier-ignore
      const limit = Math.abs(d - EPOCH) < 400 ? 300 : 40000;
      assert.ok(off < limit, `asteroid ${number} on day ${d} is ${Math.round(off)} km off`);
    }
  }
});

test('the quick positions of the dots are close to JPL, and both ways to get them agree', () => {
  const at = new Float32Array(3 * B.count),
    far = [];
  for (const [number, rows] of Object.entries(reference)) {
    const i = indexOf(number);
    for (const [d, ...km] of rows) {
      const p = asteroidAt(B, i, d),
        r = Math.hypot(...km) / AU_KM,
        degrees = (apart(p, km.map((x) => x / AU_KM)) / r) * 57.3; // prettier-ignore
      // Four numbers cannot follow every pull of Jupiter for a century, so far from 2026 only most dots are close.
      if (Math.abs(d - EPOCH) > 400) far.push(degrees);
      assert.ok(
        degrees < (Math.abs(d - EPOCH) < 400 ? 0.5 : 20),
        `${number} on day ${d} is ${degrees.toFixed(2)}° off`,
      );
      allAt(B, d, at, i, i + 1);
      assert.ok(apart(p, at.subarray(3 * i, 3 * i + 3)) < 1e-5, `allAt() puts ${number} elsewhere on day ${d}`);
    }
  }
  const half = far.sort((x, y) => x - y)[far.length >> 1];
  assert.ok(half < 2, `half of the dots are more than ${half.toFixed(2)}° off`);
});

test("the gaps are where Jupiter's pull empties the belt", () => {
  const between = (from, to) => B.a.reduce((n, a) => n + (a > from && a < to), 0) / (to - from);
  for (const gap of [2.502, 2.825, 2.956, 3.279]) {
    const inside = between(gap - 0.004, gap + 0.004),
      beside = (between(gap - 0.06, gap - 0.03) + between(gap + 0.03, gap + 0.06)) / 2;
    assert.ok(inside < 0.3 * beside, `the gap at ${gap} AU holds ${Math.round((100 * inside) / beside)}%`);
  }
});

test('shapes have the measured size, are closed, and turn as fast as JPL says', () => {
  assert.equal(Object.keys(shapes).length, 28);
  for (const [number, S] of Object.entries(shapes)) {
    const raw = Buffer.from(S.points, 'base64'),
      list = Buffer.from(S.corners, 'base64'),
      point = (n) => [0, 2, 4].map((o) => raw.readInt16LE(6 * n + o) * S.step),
      edges = new Map();
    let volume = 0;
    for (let t = 0; t < list.length; t += 6) {
      const c = [0, 2, 4].map((o) => list.readUInt16LE(t + o)),
        [p, q, r] = c.map(point);
      volume +=
        (p[0] * (q[1] * r[2] - q[2] * r[1]) + p[1] * (q[2] * r[0] - q[0] * r[2]) + p[2] * (q[0] * r[1] - q[1] * r[0])) /
        6;
      for (let k = 0; k < 3; k++) {
        const key = [c[k], c[(k + 1) % 3]];
        edges.set(`${key}`, (edges.get(`${key}`) || 0) + 1);
      }
    }
    for (const [edge, times] of edges)
      assert.ok(times === 1 && edges.has(edge.split(',').reverse().join()), `${number} has a hole at ${edge}`);
    const km = Math.cbrt((6 * volume) / Math.PI); // of a ball with the same volume
    assert.ok(Math.abs(km / S.km - 1) < 0.01, `the shape of ${number} is ${km} km wide instead of ${S.km}`);
    const i = indexOf(number),
      hours = (360 / Math.abs(S.pole.Wd)) * 24;
    assert.ok(Math.abs(hours / B.hours[i] - 1) < 0.002, `${number} turns in ${hours} h, JPL: ${B.hours[i]} h`);
    // JPL's sizes mostly follow from the heat an asteroid gives off, which is less certain than a shape.
    assert.ok(Math.abs(S.km / B.km[i] - 1) < 0.2, `${number} is ${S.km} km wide, JPL: ${B.km[i]} km`);
  }
});

test('the search finds names and numbers, best first', () => {
  const found = (text) => findAsteroids(B, text).map((i) => B.number[i]);
  assert.equal(found('Kleopatra')[0], 216);
  assert.deepEqual(found('216'), [216]);
  assert.deepEqual(found('(253) Mathilde'), [253]);
  assert.deepEqual(found('asteroid 951'), [951]);
  assert.equal(found('  šteins ')[0], 2867);
  assert.equal(found('europa')[0], 52);
  for (const nothing of ['', '  ', '0', '99999999', '<b>', '(', '\\']) assert.deepEqual(found(nothing), [], nothing);
  assert.ok(found('a').length === 8);
});

test('the nearest neighbor is found near 2026 only', () => {
  const ask = (number, d) => {
    const search = findNeighbor(B, indexOf(number), d, new Path(B, indexOf(number)));
    for (;;) {
      const { done, value } = search.next();
      if (done) return value;
    }
  };
  // JPL Horizons on 27 December 2026: 2.682 and 6.483 million km.
  for (const [number, near, km] of [
    [216, 82424, 2.682e6],
    [16, 8318, 6.483e6],
  ]) {
    const n = ask(number, 9856.909);
    assert.equal(B.number[n.i], near);
    assert.ok(Math.abs(n.au * AU_KM - km) < 1000, `${n.au * AU_KM} km`);
  }
  assert.equal(ask(216, -20000), null);
});

test('stories belong to asteroids in the list, and every known type has a text', () => {
  for (const number of Object.keys(STORIES)) assert.ok(indexOf(number) >= 0, `story ${number}`);
  for (const type of TYPES.slice(1, -1)) assert.ok(TYPE_TEXT[type], `type ${type}`);
});
