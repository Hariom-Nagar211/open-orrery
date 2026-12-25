// Sunspots: their number follows the 11-year cycle, and they stay in the belts where real ones appear.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SPOTS, spotsAt } from '../site/js/render/sun.js';

const day = (year) => (year - 2000) * 365.25;
const groups = (from, to) => {
  let sum = 0,
    n = 0;
  for (let d = day(from); d < day(to); d += 5, n++)
    sum += spotsAt(d).filter((s, i) => i % 3 === 0 && s[3] > 0.004).length;
  return sum / n;
};

test('many spots at the maximum of 2024, few at the minimum of 2019', () => {
  assert.ok(groups(2024, 2025.5) > 4);
  assert.ok(groups(2019, 2020.3) < 1.5);
});

test('spots keep to the belts between 3 and 43 degrees and look the same for the same date', () => {
  for (let d = day(1900); d < day(2100); d += 97) {
    const spots = spotsAt(d);
    assert.equal(spots.length, SPOTS);
    assert.deepEqual(spots, spotsAt(d));
    for (const [x, y, z, r] of spots) {
      assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-9);
      const lat = (Math.abs(Math.asin(y)) * 180) / Math.PI;
      assert.ok(lat > 3 && lat < 43 && r >= 0 && r < 0.045);
    }
  }
});
