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

// How much of the Sun each point of a sheet sees, 0 to 255. `alt`, `az`: where the Sun stands, `wide`: its radius, all in
// degrees. The Sun of the landing point rises almost exactly in the east and sets in the west, so a shadow runs along the
// rows: walking away from the Sun, one line of light sinks behind every hill, for its upper and for its lower edge.
export function sunlit(h, { n, m, step }, alt, az, wide, wraps = false) {
  const out = new Uint8Array(n * m).fill(255),
    rad = Math.PI / 180,
    side = Math.sin(az * rad),
    drift = Math.cos(az * rad) / side; // rows farther north for each column toward the Sun
  if (alt > 60 || Math.abs(drift) > 1) return out; // nothing here is that steep
  const run = step * Math.hypot(1, drift),
    drop = Math.tan((alt + wide) * rad) * run,
    drop2 = Math.tan((alt - wide) * rad) * run,
    way = side > 0 ? -1 : 1, // columns, away from the Sun
    slip = way * drift, // rows southward with each of them; row 0 is the northernmost
    all = wraps ? 2 * n : n,
    off = Math.round(Math.abs(slip) * all) + 1,
    aside = Int32Array.from({ length: all }, (_, c) => Math.round(slip * c));
  // One line after the other, along the rows as they lie in memory. Each point belongs to exactly one line.
  for (let line = wraps ? 0 : -off; line < (wraps ? m : m + off); line++) {
    let high = -1e9,
      low = -1e9;
    for (let c = 0; c < all; c++) {
      let j = line - aside[c];
      if (j < 0 || j >= m) {
        if (!wraps) continue;
        j = ((j % m) + m) % m;
      }
      const d = c < n ? c : c - n,
        i = way < 0 ? n - 1 - d : d,
        q = j * n + i,
        g = h[q];
      high -= drop;
      low -= drop2;
      out[q] = g >= low ? 255 : g <= high ? 0 : (255 * (g - high)) / (low - high);
      if (g > high) high = g;
      if (g > low) low = g;
    }
  }
  return out;
}
