/* =====================================================================
   THE GROUND AROUND A STOP, without graphics
   You never move, so the ground is kept as rings around your feet: fine nearby, coarser far away.
   AROUND directions, from north through east; OUT rings from 1 m to 50 km, each a fixed share wider than the last.
   ===================================================================== */
import { DEG } from '../core/constants.js';

export const AROUND = 2048,
  OUT = 640,
  NEAR = 1,
  FAR = 50000;
const GROWTH = Math.log(FAR / NEAR) / (OUT - 1);
export const ringRadius = (i) => NEAR * Math.exp(i * GROWTH);
export const ringAt = (meters) => Math.log(meters / NEAR) / GROWTH;
// Heights are whole numbers of steps, and a step is this share of the distance: fine enough for smooth slopes.
const FINE = 1 / 16000,
  GAP = -32768;

export async function squeeze(bytes, way) {
  const stream = new Blob([bytes]).stream().pipeThrough(way);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
// `heights`: meters above the ground at the stop, ring by ring, already lowered by the curve of the world. NaN: not measured.
export async function writeGround(heights) {
  const n = AROUND * OUT,
    low = new Uint8Array(2 * n);
  for (let r = 0; r < OUT; r++) {
    const step = ringRadius(r) * FINE;
    let was = 0;
    for (let a = 0; a < AROUND; a++) {
      const h = heights[r * AROUND + a],
        q = Number.isNaN(h) ? GAP : Math.max(-32767, Math.min(32767, Math.round(h / step))),
        d = (q - was) & 0xffff,
        i = r * AROUND + a;
      was = q;
      low[i] = d & 255; // the two halves apart: they pack better
      low[n + i] = d >> 8;
    }
  }
  return squeeze(low, new CompressionStream('deflate'));
}
export async function readGround(bytes) {
  const n = AROUND * OUT,
    low = await squeeze(bytes, new DecompressionStream('deflate'));
  if (low.length !== 2 * n) throw new Error('Not a ground file.');
  const heights = new Float32Array(n);
  for (let r = 0; r < OUT; r++) {
    const step = ringRadius(r) * FINE;
    let q = 0;
    for (let a = 0; a < AROUND; a++) {
      const i = r * AROUND + a;
      q = ((q + low[i] + (low[n + i] << 8)) << 16) >> 16;
      heights[i] = q === GAP ? NaN : q * step;
    }
  }
  return heights;
}
// How high the land stands in every direction, in degrees above the level, seen from `eye` meters above the ground.
export function skyline(heights, eye) {
  const top = new Float32Array(AROUND).fill(-90);
  for (let r = 0; r < OUT; r++) {
    const d = ringRadius(r);
    for (let a = 0; a < AROUND; a++) {
      const alt = Math.atan((heights[r * AROUND + a] - eye) / d) / DEG;
      if (alt > top[a]) top[a] = alt; // never true for a gap
    }
  }
  return top;
}
// The skyline toward an azimuth, in degrees.
export function skylineAt(line, az) {
  const x = ((((az % 360) + 360) % 360) / 360) * AROUND,
    i = Math.floor(x),
    t = x - i;
  return line[i % AROUND] * (1 - t) + line[(i + 1) % AROUND] * t;
}
// How far below the level the surface of a round world of this radius (km) has sunk at a distance.
export const sunk = (meters, radius) => (meters * meters) / (2000 * radius);
