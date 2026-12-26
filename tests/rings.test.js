// The rings against measurements that did not go into them, or that the code has to give back.
import assert from 'node:assert/strict';
import test from 'node:test';

import { loadText } from '../site/js/core/files.js';
import { base64Bytes } from '../site/js/core/constants.js';
import {
  ALBEDO_KM,
  COUNT,
  LEVELS,
  POWER,
  REGIONS,
  START,
  THIN,
  along,
  arcLongitude,
  brightness,
  depthOf,
  dustLaw,
  levelStart,
  pack,
  phaseLaw,
  pyramid,
  scattered,
  thinRadius,
} from '../site/js/astro/ringlight.js';

const DEG = Math.PI / 180;
const profile = base64Bytes(await loadText('saturn-rings.b64'));
const albedo = base64Bytes(await loadText('saturn-ring-albedo.b64'));
const depth = (km) => depthOf(profile[km - START]);
const mean = (from, to, f) => {
  let s = 0;
  for (let km = from; km < to; km++) s += f(depth(km), km);
  return s / (to - from);
};

test('the profile has one value for every kilometer', () => {
  assert.equal(profile.length, COUNT);
  assert.equal(albedo.length, COUNT / ALBEDO_KM);
  for (const t of [0, 0.05, 0.6, 2, 4]) assert.ok(Math.abs(depthOf(pack(t)) - t) < 0.01 + 0.06 * t, String(t));
});

test('gaps and edges of the rings of Saturn are where they were measured', () => {
  // Middle and width: NASA's Saturnian Rings Fact Sheet
  for (const [name, middle, width] of [
    ['Colombo', 77870, 150],
    ['Maxwell', 87491, 270],
    ['Encke', 133589, 325],
    ['Keeler', 136505, 35],
  ]) {
    // some of these gaps have a narrow ring inside, so count kilometers with next to nothing
    let empty = 0;
    for (let km = middle - width; km < middle + width; km++) if (depth(km) < 0.02) empty++;
    assert.ok(empty > 0.45 * width && empty < 1.25 * width, `${name}: ${empty} km empty`);
  }
  assert.ok(mean(74480, 74490, (t) => t) < 0.001 && mean(74500, 74600, (t) => t) > 0.01, 'inner edge of the C ring');
  assert.ok(depth(136700) > 0.2 && depth(136785) < 0.02, 'outer edge of the A ring');
  assert.ok(mean(99000, 101000, (t) => t) > 3, 'the B ring is opaque');
  assert.ok(mean(118300, 120000, (t) => t) < 0.2, 'the Cassini Division is thin');
});

test('scattering laws send out as much light as they receive', () => {
  for (const law of [phaseLaw, dustLaw]) {
    let sum = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI;
      sum += (law(a) * Math.sin(a) * Math.PI) / n / 2;
    }
    assert.ok(Math.abs(sum - 1) < 1e-3, `${law.name}: ${sum}`);
  }
  assert.ok(phaseLaw(0) > 8 * phaseLaw(Math.PI / 2) && dustLaw(Math.PI) > 50 * dustLaw(0) && POWER > 3);
});

test('the main rings are as bright and as yellow as Hubble saw them', () => {
  // Their brightness comes from a photo by Cassini, so Hubble is an independent check. The A ring looks up to a fifth
  // brighter or darker depending on the direction, because its particles gather in long clumps, which are not drawn.
  // French et al. 2007, table 5: b + 6 k in blue, green and red (434, 549, 672 nm), rings opened by 23 degrees
  const up = Math.sin(23 * DEG);
  for (const [name, from, to, blue, green, red] of [
    ['C ring', 78000, 83000, 0.0388, 0.0412, 0.0452],
    ['B ring', 100000, 107000, 0.3518, 0.466, 0.5334],
    ['A ring', 127000, 129000, 0.2282, 0.2902, 0.324],
  ]) {
    const r = REGIONS.find((r) => r.name === name),
      white = (km) => albedo[Math.floor((km - START) / ALBEDO_KM)] / 255,
      seen = mean(from, to, (t, km) => brightness(t, up, up, 6 * DEG, white(km)));
    assert.ok(Math.abs(seen / green - 1) < (name === 'B ring' ? 0.05 : 0.22), `${name}: ${seen} instead of ${green}`);
    // The screen's red and blue lie between those colors.
    const inBetween = [1 + (red / green - 1) * (61 / 123), 1, 1 - (1 - blue / green) * (84 / 115)];
    r.tint.forEach((t, i) => assert.ok(Math.abs(t - inBetween[i]) < 0.01, `${name}: ${r.tint} ${inBetween}`));
  }
});

test('from the dark side thin rings shine and thick ones are black', () => {
  const s = Math.sin(20 * DEG),
    e = Math.sin(35 * DEG);
  assert.ok(scattered(0.1, s, e, true) > 0.1 && scattered(5, s, e, true) < 1e-3);
  // The two ways to write it agree where sun and eye stand equally high.
  assert.ok(Math.abs(scattered(0.5, s, s + 0.0011, true) - scattered(0.5, s, s, true)) < 2e-3);
});

test('averages for far away keep the light, and every level has its own place', () => {
  const p = pyramid(profile, albedo);
  const share = (k) => {
    const n = COUNT >> k;
    let s = 0;
    for (let i = 0; i < n; i++) s += (p[4 * (levelStart(k) + i) + 3] / 255) ** 2;
    return s / n;
  };
  for (let k = 1; k < LEVELS; k++) {
    assert.equal(levelStart(k), levelStart(k - 1) + (COUNT >> (k - 1)));
    assert.ok(Math.abs(share(k) - share(0)) < 0.004, `level ${k}: ${share(k)} ${share(0)}`);
  }
  assert.ok(4 * (levelStart(LEVELS - 1) + (COUNT >> (LEVELS - 1))) <= p.length);
});

test('the F ring lies where Cassini saw a star pass behind it', () => {
  // Densest place, longitude and time in three UVIS passages of Beta Centauri
  for (const [year, day, longitude, km] of [
    [2008, 202, 172.92, 139912],
    [2008, 203, 24.06, 140513],
    [2009, 31, 189.6, 140535],
  ]) {
    const d = Date.UTC(year, 0, day) / 864e5 - 10957.5;
    const r = thinRadius('saturn', THIN.saturn[0], d, along('saturn', longitude));
    assert.ok(Math.abs(r - km) < 30, `${year}-${day}: ${r} instead of ${km}`);
  }
});

test('the arcs of Neptune come back to where Voyager 2 saw them', () => {
  // Middle of Fraternité on 1989 August 18, 12:00 (Porco et al. 1995). The speed was fitted over all the years since.
  assert.ok(Math.abs(arcLongitude(2447757 - 2451545) - 251.88) < 1, String(arcLongitude(2447757 - 2451545)));
});

test('the widest ring of Uranus is 20 to 96 km wide and lopsided by 800 km', () => {
  const e = THIN.uranus.find((r) => r.name === 'ε');
  assert.ok(Math.abs(e.width - e.flare - 20) < 1.5 && Math.abs(e.width + e.flare - 96) < 1.5);
  const all = [];
  for (let w = 0; w < 360; w++) all.push(thinRadius('uranus', e, 9800, along('uranus', w)));
  assert.ok(Math.abs(Math.max(...all) - Math.min(...all) - 812) < 2);
});
