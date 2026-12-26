// The stations of the journey outward: how far they are, and where the camera stands to see them together with home.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LY_KM, lightTime } from '../site/js/astro/cosmos.js';
import { AU_KM, DEG, J2000_MS, DAY_MS } from '../site/js/core/constants.js';
import { decodeLink, encodeLink } from '../site/js/core/link-format.js';
import { lastPassed, stationsAt, viewpoint } from '../site/js/deep/stations.js';

const day = (text) => (Date.parse(text) - J2000_MS) / DAY_MS;
const now = stationsAt(day('2026-12-26T00:00Z'));
const get = (id, list = now) => list.find((s) => s.id === id);

test('stations stand in the right order, at published distances', () => {
  assert.deepEqual(
    now.map((s) => s.id),
    [
      'moon',
      'sun',
      'neptune',
      'voyager1',
      'proxima',
      'sirius',
      'radio',
      'milkyway',
      'andromeda',
      'virgo',
      'web',
      'edge',
    ],
  );
  assert.ok(now.every((s, i) => !i || s.km > now[i - 1].km));
  assert.ok(get('moon').km > 356000 && get('moon').km < 407000);
  assert.ok(Math.abs(get('sun').km / AU_KM - 1) < 0.018);
  assert.ok(Math.abs(get('neptune').km / AU_KM - 29.9) < 1.1);
  assert.ok(Math.abs(get('proxima').km / LY_KM - 4.2465) < 0.001);
  assert.ok(Math.abs(get('sirius').km / LY_KM - 8.6) < 0.01);
});

test('Voyager 1 reaches one light-day from Earth in November 2026, as NASA expects', () => {
  const days = (text) => get('voyager1', stationsAt(day(text))).km / 299792.458 / 86400;
  assert.ok(days('2026-11-01T00:00Z') < 1);
  assert.ok(days('2026-11-25T00:00Z') > 1);
});

test('only what existed by then is a station', () => {
  const ids = (text) => stationsAt(day(text)).map((s) => s.id);
  assert.deepEqual(ids('1900-01-01T00:00Z'), [
    'moon',
    'sun',
    'neptune',
    'proxima',
    'sirius',
    'milkyway',
    'andromeda',
    'virgo',
    'web',
    'edge',
  ]);
  assert.ok(ids('1950-01-01T00:00Z').includes('radio') && !ids('1950-01-01T00:00Z').includes('voyager1'));
  const radio = get('radio', stationsAt(day('2020-11-02T00:00Z')));
  assert.ok(Math.abs(radio.km / LY_KM - 100) < 0.05);
  assert.ok(ids('+009000-01-01T00:00Z').includes('radio')); // a large bubble by then, but still inside the galaxy
  // The list stays in order of distance: in 1922 the first broadcast had not yet passed Proxima.
  const early = stationsAt(day('1922-11-02T00:00Z')).map((s) => s.id);
  assert.ok(early.indexOf('radio') < early.indexOf('proxima'));
});

test('from its viewpoint a station and home are both in the picture', () => {
  for (const s of now.filter((x) => x.dir)) {
    const { dir, km } = viewpoint(s),
      eye = dir.map((x) => x * km),
      thing = s.dir.map((x, i) => x * s.km - eye[i]),
      far = Math.hypot(...thing),
      angle = Math.acos(thing.reduce((a, x, i) => a - x * dir[i], 0) / far) / DEG;
    assert.ok(Math.abs(Math.hypot(...dir) - 1) < 1e-9);
    assert.ok(km > s.km, s.id);
    assert.ok(angle > 8 && angle < 17, `${s.id} is ${angle.toFixed(1)}° beside home`);
  }
});

test('the last station passed is the one the card tells about', () => {
  assert.equal(lastPassed(now, 1000), null);
  assert.equal(lastPassed(now, 2 * AU_KM).id, 'sun');
  assert.equal(lastPassed(now, 5 * LY_KM).id, 'proxima');
  assert.equal(lastPassed(now, 900 * LY_KM).id, 'radio');
});

test('a link remembers a view from among the stars', () => {
  const known = { worlds: new Set(['earth']), events: new Set(), stops: new Set() };
  for (const look of [
    [12.5, 30, 1.48456e12], // 1,000 light-years, in radii of Earth
    [-90, -10, 6.32411e7],
    [12.5, 30, 5.7e20], // the farthest one can go, 380 billion light-years
    [12.5, 30, 3.3e23], // the same in radii of little Phobos
  ]) {
    const v = { ...decodeLink('#1/earth?scale=true', known), look };
    assert.deepEqual(decodeLink(encodeLink(v), known).look, look);
  }
  assert.ok(Number.isFinite(decodeLink('#1/earth?view=0,0,9999999999999999&scale=true', known).look[2]));
  assert.equal(lightTime(1.48456e12 * 6371.0084).unit, 'year');
});
