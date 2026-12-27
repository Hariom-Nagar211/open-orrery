// Links that share a view: what goes in has to come out, and nothing a stranger writes may do harm.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY_MS, J2000_MS } from '../site/js/core/constants.js';
import { SPEED_NAMES, decodeLink, encodeLink } from '../site/js/core/link-format.js';
import { SPEEDS } from '../site/js/core/state.js';
import { MOON_DEFS, PLANET_DEFS } from '../site/js/data/bodies.js';
import { DIVES } from '../site/js/data/dives.js';
import { EVENTS } from '../site/js/data/events.js';
import { STOPS } from '../site/js/data/stops.js';

const known = {
  worlds: new Set([
    'sun',
    'halley',
    'voyager1',
    'asteroid-216',
    ...PLANET_DEFS.map((b) => b.id),
    ...MOON_DEFS.map((b) => b.id),
  ]),
  events: new Set(EVENTS.map((e) => e.id)),
  stops: new Set(STOPS.map((s) => s.id)),
  dives: new Set(DIVES.map((d) => d.id)),
};
const day = (iso) => (Date.parse(iso) - J2000_MS) / DAY_MS;
const plain = {
  where: 'system',
  event: null,
  stop: null,
  dive: null,
  at: null,
  days: day('2027-02-19T12:00Z'),
  playing: true,
  speed: 5,
  dir: 1,
  scale: 0,
  look: null,
  over: null,
  to: null,
  sky: null,
  follow: null,
  fov: null,
  place: null,
  show: {},
};
const views = {
  'the system': plain,
  'a planet': { ...plain, where: 'mars', look: [-32.41, 18.2, 3.90123], speed: 3 },
  'true scale, backwards, paused': { ...plain, where: 'io', look: [180, -90, 5], scale: 1, dir: -1, playing: false },
  'the usual speed, backwards': { ...plain, dir: -1 },
  'a place on the ground': { ...plain, where: 'moon', over: [-43.31, -11.36, 68.4], speed: 0 },
  'the whole galaxy, from a small moon': { ...plain, where: 'phobos', look: [10, 5, 3.4e17], scale: 1 },
  'a camera let go somewhere': { ...plain, to: [1.23456789, -0.004, 0], look: [10, 5, 0.00012], scale: 1 },
  switches: { ...plain, where: 'venus', show: { orbits: false, clouds: false, axes: true } },
  'an event': { ...plain, where: null, event: 'v1-jupiter', scale: null, look: [12, 3, 9], speed: 3 },
  'an event at the other scale': { ...plain, where: null, event: 'v1-jupiter', scale: 0 },
  'a telescope': { ...plain, where: null, event: 'eclipse-2027', scale: null, fov: 0.0221, speed: 1 },
  'the sky': { ...plain, where: 'sky', sky: [212.5, 30], fov: 62, speed: 0, show: { daylight: false } },
  'the sky of a place': { ...plain, where: 'sky', sky: [0, -20], follow: 'moon', fov: 2.4, place: [26.92, -75.79] },
  'a stop on another world': { ...plain, where: 'stand', stop: 'shorty', sky: [212, 10], fov: 62, speed: 0 },
  'a stop, following a moon': { ...plain, where: 'stand', stop: 'delta', sky: [90, -35], follow: 'phobos', fov: 1.1 },
  'inside Saturn’s rings': {
    ...plain,
    where: 'rings',
    dive: 'a',
    at: [1.2, -30.5, 6, 211.25, -1],
    sky: [24, -11],
    speed: 0,
  },
  'long ago': { ...plain, days: day('-000043-03-15T10:00:00Z') },
  'far ahead': { ...plain, days: day('+012026-01-01T00:00:01Z') },
};

for (const [name, v] of Object.entries(views))
  test(`round trip: ${name}`, () => {
    const back = decodeLink(encodeLink(v), known);
    assert.ok(Math.abs(back.days - v.days) < 1 / DAY_MS);
    assert.deepEqual({ ...back, days: 0 }, { ...v, days: 0 });
  });

test('a link to a stop', () => {
  assert.equal(
    encodeLink(views['a stop on another world']),
    '#1/stand/shorty?t=2027-02-19T12:00:00Z&look=212,10&fov=62&speed=real',
  );
  for (const id of known.stops) assert.equal(decodeLink(`#1/stand/${id}`, known).stop, id);
  const bare = decodeLink('#1/stand/shorty', known);
  assert.deepEqual([bare.where, bare.days, bare.sky, bare.fov], ['stand', null, null, null]);
  assert.equal(decodeLink('#1/stand/evil', known), null);
  assert.equal(decodeLink('#1/stand', known), null);
  assert.equal(decodeLink('#1/stand/mars', known), null);
  assert.equal(decodeLink('#1/event/shorty', known), null);
  assert.deepEqual(decodeLink('#1/stand/shorty?look=-90,-99', known).sky, [270, -35]);
  assert.equal(decodeLink('#1/stand/shorty?look=up,1e999', known).sky, null);
  assert.equal(decodeLink('#1/stand/shorty?place=26.92,75.79', known).place, null);
});
test('links are short and readable', () => {
  assert.equal(encodeLink(plain), '#1/system?t=2027-02-19T12:00:00Z');
  assert.equal(encodeLink(views['a planet']), '#1/mars?t=2027-02-19T12:00:00Z&view=-32.41,18.2,3.90123&speed=1h');
  assert.equal(
    encodeLink(views['a place on the ground']),
    '#1/moon?t=2027-02-19T12:00:00Z&over=-43.31,-11.36,68.4&speed=real',
  );
});

test('values are rounded to what the eye can tell apart', () => {
  const v = { ...plain, where: 'mars', over: [-13.90004999, 59.123456, 123.456789], days: plain.days + 0.3 / 86400 };
  assert.equal(encodeLink(v), '#1/mars?t=2027-02-19T12:00:00Z&over=-13.9,59.123,123.5');
});

test('every speed has a name, in the right order', () => {
  const unit = { min: 1 / 1440, h: 1 / 24, d: 1, w: 7, mo: 30.436875, y: 365.25 };
  assert.equal(SPEED_NAMES.length, SPEEDS.length);
  SPEED_NAMES.slice(1).forEach((name, i) => {
    const [, n, u] = name.match(/^(\d+)(\w+)$/);
    assert.ok(Math.abs(n * unit[u] - SPEEDS[i + 1].v) < 1e-9, name);
  });
});

test('every event and world can be linked to', () => {
  for (const id of known.events) assert.equal(decodeLink(`#1/event/${id}`, known).event, id);
  for (const id of known.worlds) assert.equal(decodeLink(`#1/${id}`, known).where, id);
});

test('a hand-written link leaves the rest open', () => {
  const v = decodeLink('#1/saturn', known);
  assert.deepEqual([v.where, v.days, v.look, v.scale, v.speed, v.playing], ['saturn', null, null, 0, 5, true]);
  assert.equal(decodeLink('#1/saturn?t=2028-06-01', known).days, day('2028-06-01T00:00Z'));
});

test('links survive being escaped, cut short or added to on the way', () => {
  const v = decodeLink('#1/mars?t=2027-02-19T12%3A00%3A00Z&view=-32.41%2C18.2%2C3.9&utm_source=x&speed=1h', known);
  assert.equal(v.days, plain.days);
  assert.deepEqual(v.look, [-32.41, 18.2, 3.9]);
  assert.equal(v.speed, 3);
  assert.equal(decodeLink('#1/mars?t=2027-02-1', known).days, null);
  assert.equal(decodeLink('#1/mars?', known).where, 'mars');
});

test('what is not a link gives null', () => {
  for (const x of [
    '',
    '#',
    '#1',
    '#1/',
    '#2/mars',
    '#1/nowhere',
    '#1/event/',
    '#1/rings/',
    '#1/rings/d',
    '#1/rings/__proto__',
    '#1/event/nothing',
    '#1/event/mars',
    '#1/eclipse-2027',
    '#1/constructor',
    '#1/__proto__',
    '#1/<img src=x onerror=alert(1)>',
    '#1/mars/../sun',
    'mars',
    '#bodies',
    '#1/mars?' + 'a'.repeat(5000),
    null,
    undefined,
    7,
    {},
  ])
    assert.equal(decodeLink(x, known), null, String(x));
});

test('nonsense values are left out', () => {
  const v = decodeLink(
    '#1/mars?t=2027-13-45T99:99Z&view=NaN,1,2&over=1,2&to=1,2,3&speed=99&scale=huge&fov=x&on=toString,__proto__&off=<b>',
    known,
  );
  assert.deepEqual(v, { ...plain, where: 'mars', days: null });
  for (const bad of ['Infinity,0,5', '1,2,0', '1,2,-4', '1,2', '1,2,3,4', ',,', '0x10,1,1', ' 1,2,3', '%E0%A4%A,1,1'])
    assert.equal(decodeLink(`#1/mars?view=${bad}`, known).look, null, bad);
  assert.equal(decodeLink('#1/mars?over=1,2,-3', known).over, null);
});

test('values out of range are brought back into it', () => {
  assert.deepEqual(decodeLink('#1/mars?view=725,400,9e99', known).look, [5, 90, 1e25]);
  assert.deepEqual(decodeLink('#1/mars?over=-100,190,99999999', known).over, [-90, -170, 1e6]);
  assert.deepEqual(decodeLink('#1/sky?look=-90,120&fov=400', known).sky, [270, 89.4]);
  assert.equal(decodeLink('#1/sky?fov=400', known).fov, 100);
  assert.equal(decodeLink('#1/sky?place=95,10', known).place, null);
});

test('a link never says which place it is about, or switches sharper maps, unless it is about them', () => {
  assert.equal(decodeLink('#1/mars?place=26.92,75.79', known).place, null);
  assert.equal(decodeLink('#1/sky?follow=evil', known).follow, null);
  assert.deepEqual(decodeLink('#1/mars?on=detail,sharper&off=detail', known).show, {});
  assert.ok(!encodeLink({ ...plain, show: { detail: false } }).includes('detail'));
});

test('random text never throws and never gets words through', () => {
  const bits =
    '#1/ mars sky event/ ? & = , % %zz - 9e99 1e-99 view t over on off follow place < " \0 \u{1f30d} 2027-01-01 paused'.split(
      ' ',
    );
  let seed = 7;
  const next = (n) => (seed = (seed * 16807) % 2147483647) % n;
  for (let i = 0; i < 20000; i++) {
    let s = next(3) ? '#1/mars?' : '';
    for (let k = next(12); k >= 0; k--) s += bits[next(bits.length)];
    const v = decodeLink(s, known);
    if (!v) continue;
    for (const x of [v.where, v.event, v.follow])
      assert.ok(x === null || x === 'sky' || known.worlds.has(x) || known.events.has(x), s);
    assert.doesNotMatch(JSON.stringify(v), /[<>\\]/, s);
    for (const list of [v.look, v.over, v.to, v.sky, v.place]) assert.ok(!list || list.every(Number.isFinite), s);
  }
});
