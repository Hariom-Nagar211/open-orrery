// The sky from the ground against JPL Horizons and the US Naval Observatory.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DAY_MS, DEG, J2000_MS } from '../site/js/core/constants.js';
import { lunarEclipse, nextAge, nightAt, planetMagnitude, skyAt, solarEclipse } from '../site/js/astro/ground.js';
import { bodyKm, toTDB } from '../site/js/astro/orbits.js';

const REF = JSON.parse(await readFile(new URL('./reference/sky.json', import.meta.url), 'utf8'));
const NASA = JSON.parse(await readFile(new URL('./reference/eclipses.json', import.meta.url), 'utf8'));
const day = (iso) => (Date.parse(iso) - J2000_MS) / DAY_MS;
const site = (name) => ({ lat: REF.places[name][0], lon: REF.places[name][1] });
const vector = (az, alt) => [
  Math.cos(alt * DEG) * Math.cos(az * DEG),
  Math.cos(alt * DEG) * Math.sin(az * DEG),
  Math.sin(alt * DEG),
];
const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / DEG;

test('Sun, Moon and planets are within 0.01° of where JPL sees them', () => {
  for (const [place, body, when, az, alt] of REF.directions) {
    const s = skyAt(body, site(place), day(when));
    const error = apart(vector(az, alt), vector(s.az, s.alt));
    assert.ok(error < 0.01, `${body} from ${place} at ${when}: ${error.toFixed(4)}°`);
  }
});

test('planet brightness is within 0.1 magnitude of JPL', () => {
  for (const [, body, when, , , mag] of REF.directions) {
    if (body === 'sun' || body === 'moon') continue;
    const error = Math.abs(planetMagnitude(body, day(when)) - mag);
    assert.ok(error < 0.1, `${body} at ${when}: ${error.toFixed(2)}`);
  }
});

test('rise and set times are within a minute of the Naval Observatory', () => {
  const nights = new Map();
  const night = (place, noon) => {
    const key = `${place} ${noon}`;
    if (!nights.has(key)) nights.set(key, nightAt(site(place), noon));
    return nights.get(key);
  };
  for (const [place, body, what, when] of REF.times) {
    const t = day(when);
    const midnight = Math.floor(t + 0.5) - 0.5;
    const key = body + what; // sunrise, sunset, moonrise, moonset
    const near = [night(place, midnight - 0.5)[key], night(place, midnight + 0.5)[key]]
      .filter((x) => x !== undefined)
      .map((x) => Math.abs(x - t) * 1440);
    const error = Math.min(...near);
    assert.ok(error < 1, `${key} in ${place} at ${when}: ${error.toFixed(1)} min`);
  }
});

test('solar eclipses match the Naval Observatory to within 10 seconds', () => {
  for (const ref of REF.eclipses) {
    const e = solarEclipse(site(ref.place), nextAge(day(`${ref.day}T00:00Z`) - 2, 0));
    assert.ok(e, `${ref.place} ${ref.day}: none found`);
    assert.equal(e.type, ref.type, `${ref.place} ${ref.day}`);
    for (const part of ['start', 'end']) {
      if (!ref[part]) continue;
      const error = Math.abs(e[part] - day(ref[part])) * 86400;
      assert.ok(error < 10, `${part} in ${ref.place} on ${ref.day}: ${error.toFixed(1)} s`);
    }
    if (ref.max && ref.start)
      assert.ok(Math.abs(e.cover * 100 - ref.covered) < 0.5, `${ref.place} ${ref.day}: ${e.cover}`);
  }
});

test('the total lunar eclipse of 31 December 2028 is seen from Delhi', () => {
  const e = lunarEclipse(site('delhi'), nextAge(day('2028-12-25T00:00Z'), 180));
  assert.equal(e.type, 'Total');
  assert.ok(e.all);
  assert.ok(Math.abs(e.peak - day('2028-12-31T16:52Z')) * 1440 < 1);
});

// Where a body stands as seen from the center of the Earth, with the time its light needs.
function seen(id, d) {
  const e = bodyKm('earth', d);
  let v = bodyKm(id, d).map((x, i) => x - e[i]);
  for (let k = 0; k < 2 && id !== 'sun'; k++)
    v = bodyKm(id, d - Math.hypot(...v) / 299792.458 / 86400).map((x, i) => x - e[i]);
  return v;
}
// How far the axis of the Moon's shadow passes from the center of the Earth, in Earth radii.
function gamma(d) {
  const m = seen('moon', d),
    s = seen('sun', d),
    axis = m.map((x, i) => x - s[i]),
    along = m.reduce((sum, x, i) => sum + x * axis[i], 0) / Math.hypot(...axis) ** 2;
  return Math.hypot(...m.map((x, i) => x - along * axis[i])) / 6378.137;
}

test('every solar eclipse of this century matches the NASA catalog within 2 seconds and 5 km', () => {
  for (const [when, want] of NASA.solar) {
    let a = day(when) - 0.02,
      b = a + 0.04;
    for (let i = 0; i < 40; i++) {
      const p = a + (b - a) / 3,
        q = b - (b - a) / 3;
      if (gamma(p) < gamma(q)) b = q;
      else a = p;
    }
    const late = (a - day(when)) * 86400;
    assert.ok(Math.abs(late) < 2, `${when}: ${late.toFixed(1)} s`);
    assert.ok(Math.abs(gamma(a) - Math.abs(want)) < 0.0008, `${when}: ${gamma(a).toFixed(4)}, not ${want}`);
  }
});

test('every lunar eclipse of this century is in the list, with the kind and length NASA gives', () => {
  const places = [0, 180].map((lon) => ({ lat: 0, lon })); // one of them always sees it
  for (const [when, type, , minutes] of NASA.lunar) {
    const tdb = day(when),
      utc = tdb - (toTDB(tdb) - tdb),
      full = nextAge(utc - 3, 180),
      e = lunarEclipse(places[0], full) || lunarEclipse(places[1], full);
    if (type === 'N') {
      assert.equal(e, null, when);
      continue;
    }
    assert.equal(e?.type, type === 'T' ? 'Total' : 'Partial', when);
    assert.ok(Math.abs(e.peak - utc) * 86400 < 5, `${when}: deepest`);
    assert.ok(Math.abs((e.end - e.start) * 1440 - minutes) < 0.2, `${when}: length`);
  }
});
