// Makes site/data/saturn-ring-albedo.b64: how bright the material of Saturn's main rings is, one value per 32 km.
// Input: a photo in green light by Cassini's wide-angle camera, 2007 April 25, calibrated by the PDS Ring-Moon Systems Node:
//   https://opus.pds-rings.seti.org/holdings/calibrated/COISS_2xxx/COISS_2031/data/1556199648_1556223767/W1556221531_1_CALIB.IMG
// Usage: node tools/data/pack-ring-albedo.js <photo>
// Each pixel tells how much sunlight one spot of the rings sends back. Divided by what a ring as dense as measured there
// (saturn-rings.b64) would send back if it were perfectly white, that is the albedo.
import { readFileSync, writeFileSync } from 'node:fs';
import { ALBEDO_KM, COUNT, START, brightness, depthOf, regionAt } from '../../site/js/astro/ringlight.js';

const DEG = Math.PI / 180,
  SIZE = 1024;
const file = readFileSync(process.argv[2]),
  photo = new Float32Array(file.buffer.slice(file.byteOffset + 4096, file.byteOffset + 4096 + 4 * SIZE * SIZE));
const profile = Buffer.from(
  readFileSync(new URL('../../site/data/saturn-rings.b64', import.meta.url), 'utf8'),
  'base64',
);

// Where the camera was, from the archive's page about this photo: distance from Saturn (km), heights above the ring plane.
const DISTANCE = 728480.252,
  SUN_UP = 12.746 * DEG;
// Where it pointed is not known well enough there. These numbers were found by trying until all rings became circles and lay
// where saturn-rings.b64 has them. They now agree within 40 km, one pixel, from the C ring to the A ring.
const AIM = [113.7004, -1175.3831], // place of Saturn's center in the photo, in pixels
  ROLL = 4.171926,
  FOCUS = (200.77 / 0.012) * 1.002694, // focal length in pixels
  EYE_UP = -20.886 * DEG + 0.000643,
  BEND = -0.00122; // distortion of the lens at the edge

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  unit = (a) => a.map((v) => v / Math.hypot(...a)),
  without = (a, b) => unit(a.map((v, i) => v - dot(a, b) * b[i]));
const camera = [DISTANCE * Math.cos(EYE_UP), 0, DISTANCE * Math.sin(EYE_UP)];
const middle = (SIZE - 1) / 2,
  toSaturn = unit([AIM[0] - middle, AIM[1] - middle, FOCUS]),
  up = without([Math.sin(ROLL), -Math.cos(ROLL), 0], toSaturn),
  side = cross(toSaturn, up);
const ahead = unit(camera.map((v) => -v)),
  north = without([0, 0, 1], ahead),
  east = cross(ahead, north);
// The archive gives 14 degrees for the middle of the rings in this photo, with 2 degrees more or less at its edges.
const ANGLE = 14.04 * DEG;

// One pixel off matters at the edge of a gap, so spots next to one do not count, and neither do empty ones.
const dense = (i) => 1 - Math.exp(-5 * depthOf(profile[i] || 0)),
  steady = new Float64Array(COUNT + 1);
for (let i = 0; i < COUNT; i++) steady[i + 1] = steady[i] + dense(i);
const average = (from, to) => (steady[Math.min(COUNT, to)] - steady[Math.max(0, from)]) / (to - from);
const edge = Uint8Array.from({ length: COUNT }, (_, i) => {
  const a = average(i - 80, i),
    b = average(i, i + 80);
  return Math.min(a, b) < 0.6 * Math.max(a, b) || average(i - 30, i + 30) < 0.1 ? 1 : 0;
});

const seen = new Float64Array(COUNT),
  white = new Float64Array(COUNT);
for (let y = 4; y < SIZE - 5; y++)
  for (let x = 4; x < SIZE - 5; x++) {
    if (y < 200 || (y < 230 && x < 400)) continue; // Saturn and its shadow
    const value = photo[y * SIZE + x];
    if (!(Math.abs(value) < 3)) continue; // damaged
    const X = x - middle,
      Y = y - middle,
      bend = 1 + BEND * ((X * X + Y * Y) / 262144),
      d = unit([X * bend, Y * bend, FOCUS]),
      along = [0, 1, 2].map((i) => dot(d, toSaturn) * ahead[i] + dot(d, up) * north[i] + dot(d, side) * east[i]);
    const t = -camera[2] / along[2],
      km = Math.hypot(camera[0] + along[0] * t, camera[1] + along[1] * t),
      i = Math.round(km) - START;
    if (i < 0 || i >= COUNT || edge[i]) continue;
    // Stray light: 0.0077 just inside the rings and 0.0049 just outside them.
    seen[i] += value - (0.0077 - (0.0028 * (km - 73000)) / 64000);
    // A pixel is about 60 km wide on the rings.
    let sum = 0;
    for (let k = -30; k <= 30; k += 3)
      sum += brightness(depthOf(profile[i + k] || 0), Math.sin(SUN_UP), Math.abs(along[2]), ANGLE, 1);
    white[i] += sum / 21;
  }

const n = COUNT / ALBEDO_KM,
  out = new Uint8Array(n);
for (let k = 0; k < n; k++) {
  const at = Math.min((k + 0.5) * ALBEDO_KM, 136750 - START); // the rings end there
  let s = 0,
    w = 0;
  // In gaps there is nothing to measure: look farther and farther to both sides.
  for (let reach = 40; reach < 3000 && w < 0.4; reach *= 1.5) {
    s = w = 0;
    for (let i = Math.max(0, Math.ceil(at - 3 * reach)); i < Math.min(COUNT, at + 3 * reach); i++) {
      const g = Math.exp(-0.5 * ((i - at) / reach) ** 2);
      s += g * seen[i];
      w += g * white[i];
    }
  }
  out[k] = Math.round(255 * Math.min(1, Math.max(0, s / w)));
}
writeFileSync(
  new URL('../../site/data/saturn-ring-albedo.b64', import.meta.url),
  Buffer.from(out).toString('base64') + '\n',
);
for (let k = 0; k < n; k += 64)
  console.log(START + k * ALBEDO_KM, regionAt(START + k * ALBEDO_KM).name, (out[k] / 255).toFixed(3));
