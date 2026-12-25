// The paths of rovers: complete, in the right place and as long as published.
import test from 'node:test';
import assert from 'node:assert/strict';
import { drivenBy, onPlane, reached, readTrack } from '../site/js/astro/tracks.js';
import { wrapDeg } from '../site/js/core/constants.js';
import { loadJSON } from '../site/js/core/files.js';
import { LANDINGS } from '../site/js/data/landings.js';
import { TRACKS, UNDRAWN } from '../site/js/data/tracks.js';

const data = await loadJSON('rover-tracks.json');
const RADIUS = { moon: 1737.4, mars: 3396.2 };
const rovers = Object.entries(data.tracks).map(([name, parts]) => {
  const id = ['moon', 'mars'].find((w) => LANDINGS[w].some((s) => s.name === name));
  return {
    name,
    id,
    site: LANDINGS[id]?.find((s) => s.name === name),
    parts: parts.map((p) => readTrack(p, data.unit)),
  };
});
const rover = (name) => rovers.find((r) => r.name === name);
const km = (a, b, id) => {
  const [, p] = onPlane(
    { lat: [a[0], b[0]], lon: [a[1], a[1] + wrapDeg(b[1] - a[1])] },
    { lat: [a[0]], lon: [a[1]] },
    RADIUS[id],
  );
  return Math.hypot(...p);
};
const point = (t, i) => [t.lat.at(i), t.lon.at(i)];
const lengthOf = (t, id) => {
  let sum = 0;
  for (let i = 1; i < t.lat.length; i++) sum += km(point(t, i - 1), point(t, i), id);
  return sum;
};

test('every path belongs to a landing site and has a source', () => {
  assert.deepEqual(Object.keys(data.tracks).sort(), Object.keys(TRACKS).sort());
  for (const { name, site } of rovers) {
    assert.ok(site, name);
    assert.match(TRACKS[name].source.url, /^https:/);
    assert.equal(TRACKS[name].landed.slice(0, 10), site.date, name);
  }
  for (const name of UNDRAWN) {
    assert.ok(
      [...LANDINGS.moon, ...LANDINGS.mars].some((s) => s.name === name),
      name,
    );
    assert.ok(!(name in TRACKS), name);
  }
});

test('paths start at the lander, run forward in time and have no gaps', () => {
  for (const { name, id, site, parts } of rovers)
    for (const t of parts) {
      // Lunokhod 2 is listed where it stands today, the others where they landed.
      const home = point(t, name === 'Lunokhod 2' ? -1 : 0);
      assert.ok(km(home, [site.lat, site.lon], id) < 0.4, `${name}: ${km(home, [site.lat, site.lon], id)} km`);
      assert.ok(
        t.day.every((d, i) => d >= (t.day[i - 1] ?? 0)),
        name,
      );
      const longest = Math.max(...t.day.slice(1).map((_, i) => km(point(t, i), point(t, i + 1), id)));
      assert.ok(longest < (TRACKS[name].joined ? 4.2 : 0.6), `${name}: ${longest} km in one step`);
    }
});

test('paths are about as long as the rovers drove', () => {
  for (const { name, id, parts } of rovers) {
    const total = TRACKS[name].km ?? data.tracks[name][0].km.at(-1),
      share = lengthOf(parts[0], id) / total;
    // Straight lines between stops cut the bends; wheels slip.
    assert.ok(share < 1.06 && share > (TRACKS[name].joined ? 0.7 : 0.84), `${name}: ${share}`);
  }
});

test('the Apollo 17 log leads to the stops measured from orbit', () => {
  // Haase et al. 2019, Earth and Space Science 6, 59 (https://doi.org/10.1029/2018EA000408): parking places of the rover at stations 1 to 9.
  const [t] = rover('Apollo 17').parts;
  for (const stop of [
    [20.1569, 30.78653],
    [20.09916, 30.53033],
    [20.17402, 30.56556],
    [20.21532, 30.62427],
    [20.18572, 30.72611],
    [20.28993, 30.79997],
    [20.29104, 30.81714],
    [20.27663, 30.87753],
    [20.23141, 30.83264],
  ]) {
    const off = Math.min(...t.day.map((_, i) => km(stop, point(t, i), 'moon')));
    assert.ok(off < 0.4, `${stop}: ${off} km`);
  }
});

test('the rovers were where the news said', () => {
  const at = (name, date) => {
    const [t] = rover(name).parts,
      day = (Date.parse(date) - Date.parse(TRACKS[name].landed + 'Z')) / 864e5;
    return { place: point(t, reached(t, day) - 1), day };
  };
  // Opportunity reached the rim of Endeavour crater (2.28° S, 354.77° E, 22 km wide) in August 2011.
  const rim = (date) => km(at('Opportunity', date).place, [-2.28, -5.23], 'mars');
  assert.ok(rim('2011-08-20') < 12.5 && rim('2010-08-20') > 15, `${rim('2011-08-20')} ${rim('2010-08-20')}`);
  // Curiosity had driven 10 km by April 2015.
  const { km: log } = data.tracks.Curiosity[0];
  assert.ok(Math.abs(drivenBy(log, at('Curiosity', '2015-04-16').day) - 10) < 0.3);
  assert.equal(drivenBy(log, -1), 0);
  // Perseverance passed Opportunity's 45.16 km on 11 October 2026 (NASA).
  const later = data.tracks.Perseverance[0].km;
  assert.ok(drivenBy(later, at('Perseverance', '2026-10-10').day) < 45.16);
  assert.ok(drivenBy(later, at('Perseverance', '2026-10-13').day) > 45.16);
});
