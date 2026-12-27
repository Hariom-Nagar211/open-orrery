// The landing of Apollo 11: the path agrees with what Aldrin called out, and with the old plot of the distance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadJSON } from '../site/js/core/files.js';
const FOOT = 0.3048,
  path = await loadJSON('apollo11-descent.json');

test('the heights agree with the calls in the transcript', () => {
  // seconds after 102:43:20 mission time, feet
  const said = [
    [6, 400],
    [12, 350],
    [26, 300],
    [56, 220],
    [64, 200],
    [71, 160],
    [80, 120],
    [85, 100],
    [94, 75],
    [117, 40],
    [121, 30],
  ];
  const off = said.map(([t, feet]) => Math.abs(path.height[t - 3] - feet * FOOT)); // it takes about 3 s to read and say it
  assert.ok(
    off.every((m) => m < 7.1),
    off.map((m) => m.toFixed(1)).join(' '),
  );
});
test('the way forward ends at the landing point and is as long as in the plot of 1970', () => {
  assert.equal(path.ahead.at(-1), 0);
  assert.ok(Math.abs(path.ahead[0] / (2513 * FOOT) - 1) < 0.06, `${path.ahead[0]} m`);
  for (let t = 1; t < 139; t++) assert.ok(path.ahead[t - 1] - path.ahead[t] > -0.7, `backward at ${t} s`);
});
test('it comes down gently and without jumps', () => {
  assert.ok(path.height.at(-1) < 0.6);
  for (let t = 1; t < 139; t++) assert.ok(Math.abs(path.height[t] - path.height[t - 1]) < 3.6, `${t} s`);
});
