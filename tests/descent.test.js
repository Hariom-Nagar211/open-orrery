// The landing of Apollo 11: the path agrees with what Aldrin called out, and with the old plot of the distance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { CODE, CODE_URL, WORDS, nowIn, secondsOf } from '../site/js/data/apollo11.js';
import { seenFrom } from '../site/js/astro/stand.js';
import { stopById } from '../site/js/data/stops.js';
import { loadJSON } from '../site/js/core/files.js';
import { CONTACT, START, daysAt, descent, secondsAt } from '../site/js/astro/descent.js';
import { SHEETS, readSheets, sunlit, writeSheets } from '../site/js/astro/sheets.js';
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
  assert.deepEqual([at(210).east, at(210).height, at(210).sink], [0, 0, 0]);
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

test('a post throws a shadow away from the Sun, as long as its height asks for', () => {
  const S = { n: 200, m: 41, step: 1 },
    h = new Float32Array(S.n * S.m);
  for (let j = 18; j < 23; j++) h[j * S.n + 100] = 10;
  const long = (alt, az, way) => {
    const lit = sunlit(h, S, alt, az, 0.27);
    let n = 0;
    while (lit[20 * S.n + 100 + way * (n + 1)] < 128) n++;
    assert.equal(lit[20 * S.n + 100 - way * 3], 255);
    return n;
  };
  assert.ok(Math.abs(long(10, 90, -1) - 10 / Math.tan((10 * Math.PI) / 180)) < 2);
  assert.ok(Math.abs(long(20, 271, 1) - 10 / Math.tan((20 * Math.PI) / 180)) < 2);
  // The Sun a little north of east: the shadow falls a little to the south.
  const lit = sunlit(h, S, 10, 84, 0.27);
  assert.ok(lit[25 * S.n + 60] < 128 && lit[17 * S.n + 60] === 255);
});

test('words and code come in order, and each at its second', () => {
  for (const list of [WORDS, CODE])
    for (let i = 1; i < list.length; i++) assert.ok(list[i].t > list[i - 1].t, list[i].said);
  assert.equal(secondsOf('43:20'), 0);
  assert.equal(nowIn(WORDS, -1000), null);
  assert.equal(nowIn(WORDS, CONTACT + 0.2).said, 'CONTACT LIGHT.');
  assert.match(nowIn(CODE, secondsOf('42:20')).lines.join(), /1201/);
  assert.match(CODE_URL(CODE[1]), /Luminary099\/EXECUTIVE\.agc#L146$/);
});
test('the Sun was low in the east behind them, Earth high in the west ahead', () => {
  const stop = stopById('apollo11'),
    [sun, earth] = ['sun', 'earth'].map((id) => seenFrom(stop, id, daysAt(CONTACT)));
  assert.ok(Math.abs(sun.alt - 10.7) < 0.1 && Math.abs(sun.az - 88.8) < 0.3, `${sun.alt} ${sun.az}`);
  assert.ok(Math.abs(earth.alt - 59.2) < 0.3 && Math.abs(earth.az - 272) < 1, `${earth.alt} ${earth.az}`);
});
test('the stop begins with the GO for landing', () => {
  const t = (Date.parse(`${stopById('apollo11').when}Z`) - Date.UTC(1969, 6, 20, 20, 15, 20)) / 1000;
  assert.equal(t, START);
});
