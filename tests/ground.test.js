// The ground around the stops: how it is stored, and that the measured places have their right shape.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { STOPS as ALL } from '../site/js/data/stops.js';
import {
  AROUND,
  FAR,
  NEAR,
  OUT,
  readGround,
  ringAt,
  ringRadius,
  skyline,
  skylineAt,
  sunk,
  writeGround,
} from '../site/js/astro/rings.js';

const DEG = Math.PI / 180;
// A round hill 300 m high, 3 km to the east, on a world as round as the Moon.
const hill = () => {
  const h = new Float32Array(AROUND * OUT);
  for (let r = 0; r < OUT; r++)
    for (let a = 0; a < AROUND; a++) {
      const d = ringRadius(r),
        az = (a / AROUND) * 360 * DEG,
        x = d * Math.sin(az) - 3000,
        y = d * Math.cos(az);
      h[r * AROUND + a] = 300 * Math.exp(-(x * x + y * y) / 500 ** 2) - sunk(d, 1737.4);
    }
  return h;
};

test('rings run from 1 m to 50 km, each a little wider than the last', () => {
  assert.ok(Math.abs(ringRadius(0) - NEAR) < 1e-9 && Math.abs(ringRadius(OUT - 1) - FAR) < 1e-6);
  assert.ok(ringRadius(1) / ringRadius(0) < 1.03);
  assert.ok(Math.abs(ringAt(ringRadius(200)) - 200) < 1e-9);
});

test('writing and reading keeps every height, and gaps stay gaps', async () => {
  const h = hill();
  h[5000] = h[700000] = NaN;
  const back = await readGround(await writeGround(h));
  for (let i = 0; i < h.length; i++) {
    if (Number.isNaN(h[i])) assert.ok(Number.isNaN(back[i]));
    else assert.ok(Math.abs(back[i] - h[i]) <= ringRadius(Math.floor(i / AROUND)) / 2000, `${i}: ${h[i]} ${back[i]}`);
  }
});

test('something else is not taken for ground', async () => {
  await assert.rejects(readGround(new TextEncoder().encode('<!doctype html>')));
});

test('a hill stands as high in the skyline as it should', () => {
  const line = skyline(hill(), 1.7);
  let most = -90; // worked out finely, along the line toward the hill
  for (let d = 1000; d < 4000; d += 0.5)
    most = Math.max(most, Math.atan((300 * Math.exp(-(((d - 3000) / 500) ** 2)) - sunk(d, 1737.4) - 1.7) / d) / DEG);
  assert.ok(Math.abs(skylineAt(line, 90) - most) < 0.02, `${skylineAt(line, 90)} ${most}`);
  assert.ok(skylineAt(line, 270) < 0 && skylineAt(line, 270) > -0.2); // the empty horizon lies just below the level
  assert.equal(skylineAt(line, 360), skylineAt(line, 0));
});

// ---------- The files of the stops ----------
const at = (id) => new URL(`../site/ground/${id}`, import.meta.url);
const STOPS = ALL.filter((s) => !s.flight), // Apollo 11 has other files: tests/descent.test.js
  ground = {};
for (const s of STOPS) ground[s.id] = await readGround(new Uint8Array(await readFile(at(s.id + '.bin'))));
// Height above the ground under your feet, `meters` away, with the curve of the world put back.
const heightAt = (stop, az, meters) =>
  ground[stop.id][Math.round(ringAt(meters)) * AROUND + (Math.round((az / 360) * AROUND) % AROUND)] +
  sunk(meters, stop.radius);

test('every stop has its ground, and a world is no more than 5 MB', async () => {
  const size = { moon: 0, mars: 0 };
  for (const s of STOPS) for (const end of ['.bin', '.jpg']) size[s.world] += (await stat(at(s.id + end))).size;
  for (const w in size) assert.ok(size[w] > 5e5 && size[w] < 5e6, `${w}: ${size[w]}`);
});
test('no gap close by, and you stand on the ground', () => {
  for (const s of STOPS) {
    const h = ground[s.id],
      near = Math.floor(ringAt(2000)) * AROUND;
    assert.ok(h.every(Number.isFinite), s.id);
    for (let i = 0; i < near; i++) assert.ok(Math.abs(h[i]) < 1500, `${s.id}: ${h[i]}`);
    assert.ok(Math.abs(h[0]) < 0.5, `${s.id} stands at ${h[0]} m`);
  }
});
test('no two stops share a file', () => {
  const kinds = new Set(STOPS.map((s) => ground[s.id].slice(300 * AROUND, 301 * AROUND).join()));
  assert.equal(kinds.size, STOPS.length);
});
test('Lookout Hill lies 785 m above the landing site, from both sides', () => {
  const [low, , high] = STOPS.filter((s) => s.world === 'mars'),
    way = (a, b) => {
      const n = (b.lat - a.lat) * DEG,
        e = (b.lon - a.lon) * DEG * Math.cos(((a.lat + b.lat) / 2) * DEG);
      return [(Math.atan2(e, n) / DEG + 360) % 360, Math.hypot(n, e) * a.radius * 1000];
    };
  assert.ok(Math.abs(heightAt(low, ...way(low, high)) - 785) < 25, String(heightAt(low, ...way(low, high))));
  assert.ok(Math.abs(heightAt(high, ...way(high, low)) + 785) < 25, String(heightAt(high, ...way(high, low))));
});
test('Shorty is a crater next to you, and the massifs stand over the valley', () => {
  const by = (id) => STOPS.find((s) => s.id === id);
  // Beside the rim, somewhere within its 112 m, the ground lies 10 to 20 m deeper.
  let deep = 0;
  for (let az = 0; az < 360; az += 2)
    for (let d = 20; d < 112; d += 4) deep = Math.min(deep, heightAt(by('shorty'), az, d));
  assert.ok(deep < -10 && deep > -22, String(deep));
  const line = skyline(ground.apollo17, 1.7);
  // The South Massif rises 2,300 m above the valley to the south-west, the North Massif 2,100 m to the north.
  assert.ok(skylineAt(line, 230) > 8, String(skylineAt(line, 230)));
  assert.ok(skylineAt(line, 350) > 10, String(skylineAt(line, 350)));
});
