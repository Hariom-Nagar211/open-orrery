// The light of the Martian sky: what the calculated table has to show, as seen by the rovers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const T = JSON.parse(await readFile(new URL('../site/data/mars-sky.json', import.meta.url), 'utf8'));
const DEG = Math.PI / 180;
// Red, green and blue light for a height of the Sun, seen at height e and side z of the table.
function light(sun, e, z) {
  const s = T.suns.indexOf(sun),
    el = ((e / (T.ups - 1)) ** 2 * 90 || 0.05) * DEG,
    az = (z / (T.sides - 1)) ** 2 * Math.PI,
    m = Math.cos(el) * Math.cos(az) * Math.cos(sun * DEG) + Math.sin(el) * Math.sin(sun * DEG),
    turn = Math.round((Math.acos(Math.min(1, m)) / Math.PI) * 360),
    at = (s * T.ups + e) * T.sides + z;
  return [0, 1, 2].map((c) => T.phase[c][turn] * T.once[c][at] + T.more[c][at]);
}
test('the table is complete', () => {
  const n = T.suns.length * T.ups * T.sides;
  for (const key of ['once', 'more'])
    for (const c of [0, 1, 2]) {
      assert.equal(T[key][c].length, n);
      assert.ok(T[key][c].every((v) => Number.isFinite(v) && v >= 0));
    }
});
test('by day the sky is yellowish brown, and redder toward the horizon', () => {
  const top = light(58, 16, 0),
    low = light(58, 2, 16);
  assert.ok(top[0] > 1.2 * top[1] && top[1] > 1.2 * top[2], String(top));
  assert.ok(low[0] / low[2] > 1.5 * (top[0] / top[2]), String(low));
});
test('next to the setting Sun it is blue, and away from it red', () => {
  const near = light(2, 2, 1),
    far = light(2, 4, 16);
  assert.ok(near[2] > near[1] && near[1] > near[0], String(near));
  assert.ok(far[0] > 2 * far[2], String(far));
});
test('it grows dark smoothly after sunset', () => {
  const up = T.suns.filter((s) => s <= 5).map((s) => light(s, 8, 6)[1]);
  for (let i = 1; i < up.length; i++) assert.ok(up[i] > up[i - 1], `${T.suns[i]}°: ${up[i]} after ${up[i - 1]}`);
});
