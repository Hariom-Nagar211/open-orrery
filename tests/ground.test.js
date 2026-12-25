// The ground around the stops: how it is stored, and that the measured places have their right shape.
import test from 'node:test';
import assert from 'node:assert/strict';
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
