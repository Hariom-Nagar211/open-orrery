// Events have to play, and the times and distances in their texts have to match the model.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CRAFT, bodyKm, craftKm, legAt, legPosition, toTDB } from '../site/js/astro/orbits.js';
import { MOON_DEFS, PLANET_DEFS } from '../site/js/data/bodies.js';
import { EVENTS } from '../site/js/data/events.js';

const days = (utc) => Date.parse(`${utc}${utc.length < 17 ? ':00' : ''}Z`) / 86400000 - 10957.5;
const length = (v) => Math.hypot(...v);
const minus = (a, b) => a.map((x, i) => x - b[i]);
const worlds = ['sun', ...PLANET_DEFS.map((p) => p.id), ...MOON_DEFS.map((m) => m.id)];
const radius = (id) => [...PLANET_DEFS, ...MOON_DEFS].find((b) => b.id === id).radius;
const height = (craft, world, utc) => {
  const leg = legAt(craft, toTDB(days(utc)));
  assert.equal(leg.c, world);
  return length(legPosition(leg, toTDB(days(utc)))) - radius(world);
};
const apart = (a, b, utc) => {
  const at = (id) => (CRAFT[id] ? craftKm : bodyKm)(id, toTDB(days(utc)));
  return length(minus(at(a), at(b)));
};
// The moment, to the minute, when something is smallest.
const lowest = (from, to, f) => {
  let best = [Infinity];
  for (let t = Date.parse(`${from}Z`); t <= Date.parse(`${to}Z`); t += 60000) {
    const utc = new Date(t).toISOString().slice(0, 16),
      v = f(utc);
    if (v < best[0]) best = [v, utc];
  }
  return best;
};
const near = (value, wanted, slack) => assert.ok(Math.abs(value - wanted) <= slack, `${value}, not ${wanted}`);

test('every event has its own name and shows something that exists at that time', () => {
  assert.equal(new Set(EVENTS.map((e) => e.id)).size, EVENTS.length);
  for (const e of EVENTS) {
    assert.ok(days(e.start) < days(e.stop), e.id);
    for (const id of [e.ride, e.select, e.focus, e.scope?.from, e.scope?.to].flat().filter(Boolean)) {
      assert.ok(worlds.includes(id) || CRAFT[id], `${e.id}: ${id}`);
      if (CRAFT[id] && id !== e.select)
        for (const t of [e.start, e.stop]) assert.ok(legAt(id, toTDB(days(t))), `${e.id}: ${id} at ${t}`);
    }
  }
});

test('Cassini passes 1,600 km above Iapetus at 14:16', () => {
  const [km, at] = lowest('2007-09-10T12:00', '2007-09-10T17:00', (t) => height('cassini', 'iapetus', t));
  near(km, 1630, 20);
  near(days(at) * 1440, days('2007-09-10T14:16') * 1440, 1.1);
});

test('Artemis II rounds the Moon and reaches its greatest distance from Earth', () => {
  const [km, at] = lowest('2026-04-06T20:00', '2026-04-07T02:00', (t) => height('artemis2', 'moon', t));
  near(km, 6545, 10);
  near(days(at) * 1440, days('2026-04-06T23:01') * 1440, 2);
  const [far] = lowest('2026-04-06T20:00', '2026-04-07T02:00', (t) => -apart('artemis2', 'earth', t));
  near(-far, 413146, 20);
});

test('Perseverance reaches the ground of Jezero crater at 20:44', () => {
  assert.ok(height('perseverance', 'mars', '2021-02-18T20:36') > 100);
  assert.ok(height('perseverance', 'mars', '2021-02-18T20:43:40') < 5);
});

test('piece G of Shoemaker-Levy 9 is about to hit Jupiter at 06:49', () => {
  assert.ok(height('shoemaker', 'jupiter', '1994-07-18T06:49') < 10000);
});

test('Mars is closest on 27 August 2003, at 55.8 million km', () => {
  const [km, at] = lowest('2003-08-26T00:00', '2003-08-29T00:00', (t) => apart('mars', 'earth', t));
  near(km / 1e6, 55.76, 0.01);
  near(days(at) * 1440, days('2003-08-27T09:51') * 1440, 2);
});

test('comets and visitors pass Earth, Mars and the Sun when the texts say', () => {
  const day = (id, other, from, to) => {
    const [km, at] = lowest(from, to, (t) => apart(id, other, t));
    return `${(km / 1e6).toFixed(0)} ${at.slice(0, 10)}`;
  };
  assert.equal(day('oumuamua', 'earth', '2017-10-13T00:00', '2017-10-16T00:00'), '24 2017-10-14');
  assert.equal(day('neowise', 'sun', '2020-07-02T00:00', '2020-07-05T00:00'), '44 2020-07-03');
  assert.equal(day('atlas3i', 'mars', '2025-10-02T00:00', '2025-10-05T00:00'), '29 2025-10-03');
  assert.equal(day('atlas3i', 'sun', '2025-10-28T00:00', '2025-10-31T00:00'), '203 2025-10-29');
  assert.equal(day('halebopp', 'sun', '1997-03-30T00:00', '1997-04-03T00:00'), '137 1997-04-01');
  assert.equal(day('churyumov', 'sun', '2015-08-12T00:00', '2015-08-15T00:00'), '186 2015-08-13');
});

test('Venus covers part of Jupiter at 12:44 on 22 November 2065', () => {
  const seen = (id, t) => {
    // where it was when its light left
    const eye = bodyKm('earth', t);
    let v = minus(bodyKm(id, t), eye);
    for (let k = 0; k < 2; k++) v = minus(bodyKm(id, t - length(v) / 299792.458 / 86400), eye);
    return v;
  };
  const gap = (utc) => {
    const t = toTDB(days(utc)),
      v = seen('venus', t),
      j = seen('jupiter', t),
      cos = v.reduce((s, x, i) => s + x * j[i], 0) / length(v) / length(j);
    return (Math.acos(cos) - radius('venus') / length(v) - radius('jupiter') / length(j)) * 206265;
  };
  const [arcsec, at] = lowest('2065-11-22T12:00', '2065-11-22T13:30', gap);
  assert.ok(arcsec < -5, `${arcsec}`);
  near(days(at) * 1440, days('2065-11-22T12:44') * 1440, 1.1);
});
