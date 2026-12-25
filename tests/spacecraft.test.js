// Spacecraft and comet paths against JPL Horizons positions that were kept out of the fit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { CRAFT, craftKm, craftSpan, legAt, legPosition, loadFlight } from '../site/js/astro/orbits.js';
import { FLIGHT_DEFS } from '../site/js/data/flights.js';

for (const f of FLIGHT_DEFS) if (!f.guestOf) await loadFlight(f.id);

const parts = [];
for (const file of ['spacecraft', 'more-paths', 'flights'])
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

const days = (utc) => Date.parse(`${utc}Z`) / 86400000 - 10957.5;
test('later missions: known dates and good moments lie on their paths', () => {
  for (const f of FLIGHT_DEFS) {
    const [a, b] = craftSpan(f.id);
    assert.ok(legAt(f.id, days(f.jump)), `${f.id}: ${f.jump}`);
    if (f.known) assert.ok(days(f.known) > a && days(f.known) < b, `${f.id}: ${f.known}`);
    const gaps = CRAFT[f.id].legs.filter((l, i, all) => i && l.t0 - all[i - 1].t1 > 0.001).length;
    assert.equal(gaps > 0, !!f.gap, `${f.id} has ${gaps} gaps`);
  }
});
test('later missions: no jump where one leg of a path hands over to the next', () => {
  for (const { id } of FLIGHT_DEFS) {
    const legs = CRAFT[id].legs;
    for (let i = 1; i < legs.length; i++) {
      const t = legs[i].t0;
      if (t - legs[i - 1].t1 > 0.001) continue;
      const p = craftKm(id, t - 1e-6),
        q = craftKm(id, t + 1e-6),
        jump = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]),
        inner = Math.min(
          ...[legs[i - 1], legs[i]].map((l) => (l.c === 'sun' ? Infinity : Math.hypot(...legPosition(l, t)))),
        );
      assert.ok(
        jump < Math.max(20, inner * 0.02),
        `${id} leg ${i}: ${Math.round(jump)} km, ${Math.round(inner)} km out`,
      );
    }
  }
});
