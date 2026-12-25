// Named places and landing sites: published coordinates, and that they fall on the right spot of the maps.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as P from '../site/js/astro/places.js';
import { bodyKm, lunarOrientation, moonAxes, poleAt, toTDB } from '../site/js/astro/orbits.js';
import { DEG, eclToThree } from '../site/js/core/constants.js';
import { loadJSON } from '../site/js/core/files.js';
import { MOON_DEFS, PLANET_DEFS } from '../site/js/data/bodies.js';
import { LANDINGS, LANDING_SOURCES } from '../site/js/data/landings.js';
import { LANDMARKS } from '../site/js/data/landmarks.js';
import { SHARPER_MAPS } from '../site/js/data/sharper-maps.js';
import { axesFrame, poleFrame } from '../site/js/render/frames.js';

const data = await loadJSON('surface-names.json');
const names = Object.fromEntries(Object.keys(data.places).map((id) => [id, P.readNames(data, id)]));
const find = (id, name) => names[id].find((x) => x.name === name);
const days = (iso) => (Date.parse(iso) - Date.UTC(2000, 0, 1, 12)) / 86400000;
const point = (lat, lon) => new THREE.Vector3(...P.onSphere(lat, lon));
const apart = (a, b) => point(a.lat, a.lon).angleTo(point(b.lat, b.lon)) / DEG;

test('features are where the literature puts them', () => {
  // World, name, latitude, longitude east, largest difference in degrees.
  for (const [id, name, lat, lon, limit] of [
    ['moon', 'Tycho', -43.3, 348.8, 0.1],
    ['moon', 'Copernicus', 9.62, 339.92, 0.1],
    ['mars', 'Gale', -5.4, 137.8, 0.1],
    ['mars', 'Olympus Mons', 18.65, 226.2, 0.1],
    ['mercury', 'Caloris Planitia', 31.7, 162, 1.5],
    ['pluto', 'Sputnik Planitia', 19.5, 178.7, 1],
    ['ceres', 'Occator', 19.82, 239.33, 0.2],
    // Often published counting west.
    ['io', 'Loki Patera', 13, 360 - 308.8, 0.5],
    ['europa', 'Pwyll', -25.2, 360 - 271.4, 0.5],
    ['phobos', 'Stickney', 1, 360 - 49, 1],
    ['callisto', 'Valhalla', 14.7, 360 - 56, 1],
    ['titan', 'Kraken Mare', 68, 360 - 310, 1],
    ['mimas', 'Herschel', -1.4, 360 - 111.8, 1],
    ['tethys', 'Odysseus', 32.8, 360 - 128.9, 1],
  ]) {
    const p = find(id, name);
    assert.ok(apart(p, { lat, lon }) < limit, `${name} at ${p.lat}, ${p.lon}`);
  }
});

test('landing sites lie inside the features they are known for', () => {
  const site = (id, name) => LANDINGS[id].find((x) => x.name === name);
  assert.ok(apart(site('moon', 'Apollo 11'), { lat: 0.674, lon: 23.473 }) < 0.001);
  for (const [id, name, feature] of [
    ['mars', 'Curiosity', 'Gale'],
    ['mars', 'Perseverance', 'Jezero'],
    ['mars', 'Spirit', 'Gusev'],
    ['mars', 'Zhurong', 'Utopia Planitia'],
    ['moon', 'Chang’e 4', 'Von Kármán'],
    ['moon', 'Chang’e 6', 'Apollo'],
    ['moon', 'Blue Ghost 1', 'Mare Crisium'],
    ['moon', 'Apollo 11', 'Mare Tranquillitatis'],
  ]) {
    const f = find(id, feature),
      { radius } = [...PLANET_DEFS, ...MOON_DEFS].find((b) => b.id === id);
    assert.ok(apart(site(id, name), f) * DEG * radius < f.km / 2, `${name} in ${feature}`);
  }
});

test('Viking 1 stands at 22.48° planetographic, which is 22.27° planetocentric', () => {
  assert.ok(Math.abs(P.planetocentric(22.48, 0.00589) - 22.269) < 0.03);
  assert.ok(Math.abs(P.planetocentric(45, 0) - 45) < 1e-9);
});

test('a place in 3D is on the same map pixel as its feature', () => {
  // Read the map position back from the sphere that carries the map, the way the graphics card does.
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 360, 180)),
    ray = new THREE.Raycaster();
  for (const [id, name] of [
    ['moon', 'Tycho'],
    ['mars', 'Gale'],
    ['mercury', 'Caloris Planitia'],
    ['pluto', 'Sputnik Planitia'],
    ['io', 'Pele'],
    ['venus', 'Maxwell Montes'],
  ]) {
    const { lat, lon } = find(id, name),
      out = point(lat, lon);
    ray.set(out.clone().multiplyScalar(2), out.clone().negate());
    const { uv } = ray.intersectObject(ball)[0],
      [u, v] = P.onMap(lat, lon);
    assert.ok(Math.abs(uv.x - u) < 1 / 4096 && Math.abs(1 - uv.y - v) < 1 / 2048, `${name}: ${uv.x}, ${1 - uv.y}`);
  }
  // Pele's red ring is 79% from the left and 60% from the top of our map of Io.
  const [u, v] = P.onMap(-18.71, 104.72);
  assert.ok(Math.abs(u - 0.7909) < 1e-3 && Math.abs(v - 0.6039) < 1e-3);
});

test('the Sun stands where the scene lights the ground', () => {
  const when = days('2026-12-25T00:00Z'),
    d = toTDB(when);
  const check = (id, group, spin) => {
    const mesh = new THREE.Object3D(),
      { lat, lon } = P.underSun(id, when);
    group.add(mesh);
    mesh.rotation.y = spin;
    group.updateMatrixWorld(true);
    const out = point(lat, lon).applyMatrix4(mesh.matrixWorld),
      sun = eclToThree(...bodyKm(id, d), new THREE.Vector3()).negate();
    assert.ok(out.angleTo(sun) / DEG < 0.05, `${id}: ${out.angleTo(sun) / DEG}°`);
  };
  // The same steps as in view/update.js.
  for (const id of ['mercury', 'venus', 'mars', 'pluto']) {
    const { pole } = PLANET_DEFS.find((p) => p.id === id),
      group = new THREE.Object3D();
    group.quaternion.copy(poleFrame(...poleAt(pole, d)).quat);
    check(id, group, ((pole.W0 + pole.Wd * d) % 360) * DEG);
  }
  const luna = new THREE.Object3D(),
    [ra, dec, W] = lunarOrientation(d);
  luna.quaternion.copy(poleFrame(ra, dec).quat);
  check('moon', luna, (W % 360) * DEG);
  for (const id of ['io', 'titan', 'triton', 'iapetus', 'phobos']) {
    const group = new THREE.Object3D(),
      { N, X } = moonAxes(id, d);
    axesFrame(X, N, group.quaternion);
    check(id, group, 0);
  }
});

test('daylight agrees with what the landers saw', () => {
  const hour = (id, lon, when) => ((lon - P.underSun(id, days(when)).lon) / 15 + 12 + 48) % 24;
  // Local mean solar time at landing; the real Sun runs up to 50 minutes ahead or behind on Mars.
  assert.ok(Math.abs(hour('mars', 77.45, '2021-02-18T20:55Z') - 15.88) < 0.9);
  assert.ok(Math.abs(hour('mars', 135.62, '2018-11-26T19:53Z') - 14.38) < 0.9);
  assert.ok(Math.abs(P.sunHeight('moon', 0.674, 23.473, days('1969-07-20T20:18Z')) - 10.8) < 0.5);
  for (const [id, length] of [
    ['moon', 29.53],
    ['mars', 1.0275],
    ['mercury', 175.94],
    ['venus', 116.75],
  ])
    assert.ok(Math.abs(P.solarDay(id) / length - 1) < 1e-3, `${id}: ${P.solarDay(id)}`);
});

test('waiting for daylight finds the next morning, and says so where none comes', () => {
  const night = days('1969-07-10T00:00Z'),
    spot = [0.674, 23.473];
  assert.ok(P.sunHeight('moon', ...spot, night) < 0);
  const light = P.nextLight('moon', ...spot, night);
  assert.ok(light > night && light < night + 29.6);
  assert.ok(P.sunHeight('moon', ...spot, light) > 20);
  assert.equal(P.nextLight('moon', ...spot, light), light);
  assert.equal(P.nextLight('triton', 85, 0, days('2026-12-25T00:00Z')), null); // decades of winter
});

test('the lists are complete and clean', () => {
  for (const id of Object.keys(SHARPER_MAPS)) assert.ok(names[id]?.length, id);
  for (const id in LANDMARKS) Object.keys(LANDMARKS[id]).forEach((name, i) => assert.equal(names[id][i].name, name)); // famous ones first
  for (const id in names)
    for (const p of names[id]) {
      assert.ok(Math.abs(p.lat) <= 90 && p.lon >= 0 && p.lon <= 360 && p.km >= 0, `${id}: ${p.name}`);
      assert.ok(p.what && ['crater', 'sea', 'region', 'relief'].includes(p.style), `${id}: ${p.name}`);
    }
  for (const s of Object.values(LANDINGS).flat()) {
    assert.ok(LANDING_SOURCES[s.from], `${s.name} has a source`);
    assert.ok(Number.isFinite(Date.parse(s.date)) && s.by && s.story, s.name);
  }
});

test('no name appears twice on a world', () => {
  for (const id in names) {
    assert.equal(new Set(names[id].map((p) => p.name)).size, names[id].length, id);
  }
});

test('coordinates read naturally', () => {
  assert.equal(P.formatSpot(0.67416, 23.47314), '0.67° N, 23.47° E');
  assert.equal(P.formatSpot(-43.3, 348.78), '43.30° S, 11.22° W');
});

test('a visit to a moon waits until the shadow of its planet has passed', () => {
  // Phobos is in the shadow of Mars for up to an hour of its 7.65-hour orbit, in its eclipse seasons.
  const start = days('2026-09-01T00:00Z'),
    minutes = Array.from({ length: 460 }, (_, k) => start + k / 1440),
    dark = minutes.filter((t) => P.inShadow('phobos', t));
  assert.ok(dark.length > 40 && dark.length < 65, String(dark.length));
  const light = P.nextLight('phobos', 0, 0, dark[5]);
  assert.ok(light > dark.at(-1) && !P.inShadow('phobos', light));
});
