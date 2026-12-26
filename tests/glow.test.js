import test from 'node:test';
import assert from 'node:assert/strict';
import { fullBell } from '../site/js/render/glow.js';

const cut = (reach) => Array.from({ length: reach }, (_, i) => Math.exp(-0.5 * (i / reach) ** 2)); // as in three.js
const spread = (w) => {
  let sum = 0,
    square = 0;
  w.forEach((x, i) => {
    sum += (i ? 2 : 1) * x;
    square += 2 * x * i * i;
  });
  return Math.sqrt(square / sum);
};

test('the glow fades out instead of ending in a square', () => {
  for (const reach of [3, 5, 7, 9, 11]) {
    const w = fullBell(reach);
    assert.ok(cut(reach).at(-1) > 0.6, 'the blur of three.js ends abruptly');
    assert.ok(w.at(-1) < 0.02 * w[0], `reach ${reach}: ends at ${w.at(-1)}`);
    // Across the diagonal it is as bright as at the same distance to the side: round.
    const side = w[5] / w[0],
      diagonal = (w[3] * w[4]) / w[0] ** 2; // 3, 4, 5: the same distance
    assert.ok(Math.abs(side - diagonal) < 1e-9, `reach ${reach}: ${side} to the side, ${diagonal} across`);
  }
});

test('the glow is as wide as before', () => {
  for (const reach of [3, 5, 7, 9, 11])
    assert.ok(Math.abs(spread(fullBell(reach)) / spread(cut(reach)) - 1) < 0.02, `reach ${reach}`);
});
