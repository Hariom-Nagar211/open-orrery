// The landing of Apollo 11: the path agrees with what Aldrin called out, and with the old plot of the distance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadJSON } from '../site/js/core/files.js';
import { CONTACT, START, daysAt, descent, secondsAt } from '../site/js/astro/descent.js';
import { SHEETS, readSheets, writeSheets } from '../site/js/astro/sheets.js';
const FOOT = 0.3048,
  path = await loadJSON('apollo11-descent.json'),
  at = descent(path),
  land = await readSheets(new Uint8Array(await readFile(new URL('../site/ground/apollo11.bin', import.meta.url))));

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

test('the clock and the seconds of the landing fit together', () => {
  assert.ok(Math.abs(secondsAt(daysAt(-66)) + 66) < 1e-4);
  assert.equal(
    new Date(Date.UTC(2000, 0, 1, 12) + daysAt(CONTACT) * 864e5).toISOString().slice(0, 19),
    '1969-07-20T20:17:39',
  );
});
test('before the takeover the path keeps to the calls, and joins the record without a jump', () => {
  for (const [t, feet] of [
    [-66, 3000],
    [-52, 2000],
    [-22, 750],
    [-16, 700],
    [-12, 600],
    [-8, 540],
  ])
    assert.ok(Math.abs(at(t).height - feet * FOOT) < 0.04 * feet * FOOT + 9, `${feet} feet: ${at(t).height / FOOT}`);
  assert.ok(Math.abs(at(-30).east - 1585) < 60, `${at(-30).east} m to go at 1050 feet`);
  for (let t = START; t < 145; t += 0.1) {
    const [a, b] = [at(t), at(t + 0.1)];
    assert.ok(Math.abs(a.height - b.height) < 2.6 && Math.abs(a.east - b.east) < 5.8, `jump at ${t}`);
    assert.ok(Math.abs(a.sink - b.sink) < 0.8 && Math.abs(a.forward - b.forward) < 0.8, `jerk at ${t}`);
  }
});
test('it stands still on the ground after touchdown, and never flies through a hill', () => {
  assert.deepEqual([at(200).east, at(200).height, at(200).sink], [0, 0, 0]);
  const { mid } = SHEETS;
  for (let t = -40; t < 139; t++) {
    const p = at(t),
      i = Math.round((p.east - mid.west) / mid.step),
      j = Math.round(mid.north / mid.step);
    if (i < mid.n) assert.ok(p.eye - land.mid[j * mid.n + i] > 3.5, `${t} s: ${p.eye - land.mid[j * mid.n + i]} m`);
  }
});
test('the ground is level at the landing point and has the big crater where it should be', () => {
  const { near, mid } = SHEETS,
    h = (S, v, x, y) => v[Math.round((S.north - y) / S.step) * S.n + Math.round((x - S.west) / S.step)];
  assert.ok(Math.abs(h(near, land.near, 0, 0)) < 0.5);
  assert.ok(h(mid, land.mid, 530, -102) < h(mid, land.mid, 660, -102) - 20, 'West crater');
  for (const [x, y] of [
    [-200, 100],
    [100, -100],
    [400, 50],
  ])
    assert.ok(Math.abs(h(near, land.near, x, y) - h(mid, land.mid, x, y)) < 1, `${x} ${y}`);
});
test('packing the ground loses less than half a step', async () => {
  const back = await readSheets(await writeSheets(land));
  for (const k of Object.keys(SHEETS))
    for (let i = 0; i < 1e5; i += 97) assert.ok(Math.abs(back[k][i] - land[k][i]) < 1e-4);
});
