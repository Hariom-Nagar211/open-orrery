/* =====================================================================
   THE GROUND OF APOLLO 11: heights on square sheets around the landing point, packed into one file.
   East and north are in meters from the landing point. No graphics. tools/data/pack-apollo11.js makes the file.
   ===================================================================== */
import { squeeze } from './rings.js';

export const LANDING = { lat: 0.67416, lon: 23.47314, radius: 1735.473 }; // LROC, Wagner et al. 2017; km from the middle of the Moon
// `west`, `north`: the corner; `n` values to a row, `m` rows, `step` meters apart; `fine`: a height is a whole number of these.
export const SHEETS = {
  near: { west: -324, north: 256, n: 2048, m: 1024, step: 0.5, fine: 0.01 },
  mid: { west: -2930, north: 2048, n: 2048, m: 2048, step: 2, fine: 0.025 },
  tile: { west: 0, north: 0, n: 1024, m: 1024, step: 3, fine: 0.05 }, // repeats, for everything outside
  far: { west: -128000, north: 128000, n: 512, m: 512, step: 500, fine: 0.5 },
};
const NAMES = Object.keys(SHEETS);

// Each height is stored as what is left after guessing it from its three neighbors: small numbers pack well.
const guess = (q, i, n) => (i % n ? q[i - 1] : 0) + (i >= n ? q[i - n] : 0) - (i % n && i >= n ? q[i - n - 1] : 0);
export async function writeSheets(heights) {
  const total = NAMES.reduce((s, k) => s + SHEETS[k].n * SHEETS[k].m, 0),
    out = new Uint8Array(2 * total);
  let at = 0;
  for (const name of NAMES) {
    const { n, m, fine } = SHEETS[name],
      q = Int32Array.from(heights[name], (h) => Math.round(h / fine));
    for (let i = 0; i < n * m; i++, at++) {
      const d = q[i] - guess(q, i, n),
        z = d < 0 ? -2 * d - 1 : 2 * d;
      if (z > 65535) throw new Error(`${name}: a step of ${d}`);
      out[at] = z & 255;
      out[total + at] = z >> 8;
    }
  }
  return squeeze(out, new CompressionStream('deflate'));
}
export async function readSheets(bytes) {
  const raw = await squeeze(bytes, new DecompressionStream('deflate')),
    total = NAMES.reduce((s, k) => s + SHEETS[k].n * SHEETS[k].m, 0),
    out = {};
  if (raw.length !== 2 * total) throw new Error('Not a ground file.');
  let at = 0;
  for (const name of NAMES) {
    const { n, m, fine } = SHEETS[name],
      q = new Int32Array(n * m),
      h = new Float32Array(n * m);
    for (let i = 0; i < n * m; i++, at++) {
      const z = raw[at] | (raw[total + at] << 8);
      q[i] = guess(q, i, n) + (z & 1 ? -(z + 1) / 2 : z / 2);
      h[i] = q[i] * fine;
    }
    out[name] = h;
  }
  return out;
}
