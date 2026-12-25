// Spacecraft and comet paths against JPL Horizons positions that were kept out of the fit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { CRAFT, legPosition } from '../site/js/astro/orbits.js';

const parts = [];
for (const file of ['spacecraft', 'more-paths'])
  parts.push(...JSON.parse(await readFile(new URL(`./reference/${file}.json`, import.meta.url), 'utf8')).parts);

for (const { craft, center, leg, rows } of parts) {
  test(`${craft} around ${center} (${leg}) stays within 0.2% of its distance`, () => {
    const legs = leg === 'near' ? CRAFT[craft].near.filter((l) => l.c === center) : [CRAFT[craft].legs[leg]];
    let checked = 0;
    for (const [d, x, y, z] of rows) {
      const l = legs.find((q) => d >= q.t0 && d <= q.t1);
      if (!l) continue;
      const p = legPosition(l, d);
      const error = Math.hypot(p[0] - x, p[1] - y, p[2] - z) / Math.hypot(x, y, z);
      assert.ok(error < 0.002, `${(error * 100).toFixed(3)}% at day ${d}`);
      checked++;
    }
    assert.ok(checked > 5, `only ${checked} positions checked`);
  });
}
