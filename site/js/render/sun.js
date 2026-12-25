/* =====================================================================
   THE FACE OF THE SUN: boiling gas and dark spots
   Where spots appear today cannot be known here, so their places are invented. Their number follows the
   real 11-year cycle, and they move from the middle latitudes toward the equator during each cycle.
   ===================================================================== */
import * as THREE from 'three';
import { DEG, TAU, clamp, mulberry32 } from '../core/constants.js';

// A tile of cells about 1,500 km wide on the Sun, brightest in the middle, with dark lanes between them.
export function grainTexture(N = 256, cells = 20) {
  const rnd = mulberry32(11),
    seeds = Array.from({ length: cells * cells }, () => [rnd(), rnd(), 0.75 + 0.5 * rnd()]),
    d = new Uint8Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = (x / N) * cells,
        v = (y / N) * cells,
        cu = Math.floor(u),
        cv = Math.floor(v);
      let a = 9,
        b = 9,
        light = 1;
      for (let j = cv - 1; j <= cv + 1; j++)
        for (let i = cu - 1; i <= cu + 1; i++) {
          const s = seeds[((j + cells) % cells) * cells + ((i + cells) % cells)],
            r = Math.hypot(i + s[0] - u, j + s[1] - v);
          if (r < a) {
            b = a;
            a = r;
            light = s[2];
          } else if (r < b) b = r;
        }
      d[y * N + x] = clamp(255 * (0.12 + 0.62 * light * Math.min(1, (b - a) * 2.4)), 0, 255);
    }
  const t = new THREE.DataTexture(d, N, N, THREE.RedFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

// Groups of spots for a date. Each place on the list gets a new group every 40 days; a group grows for a few days,
// then slowly fades. Returns [x, y, z, radius] per spot, turning with the Sun.
const GROUPS = 9,
  EACH = 3,
  LIFE = 40; // days
export const SPOTS = GROUPS * EACH;
const MAXIMUM = 9040, // days from 2000 to the maximum of October 2024
  CYCLE = 11 * 365.25;
export function spotsAt(days) {
  const list = [];
  for (let g = 0; g < GROUPS; g++) {
    const at = days / LIFE + g / GROUPS,
      n = Math.floor(at),
      age = at - n,
      rnd = mulberry32(n * 131 + g * 7919 + 17);
    const born = (n - g / GROUPS) * LIFE,
      phase = (((((born - MAXIMUM) / CYCLE) % 1) + 1.4) % 1) - 0.4, // -0.4 … 0.6, 0 at the maximum
      busy = Math.exp(-((phase / 0.3) ** 2));
    const here = rnd() < 0.08 + 0.92 * busy,
      size = (0.012 + 0.028 * rnd() ** 2) * Math.min(1, age * 7, (1 - age) * 1.8),
      north = rnd() < 0.5 ? -1 : 1,
      lat = north * clamp(17 - 22 * phase + 9 * (rnd() - 0.5), 4, 38),
      lon = rnd() * 360;
    for (let k = 0; k < EACH; k++) {
      // the leading spot is the largest and sits closest to the equator
      const la = (lat + (k ? north * (1 + 2 * rnd()) : 0)) * DEG,
        lo = lon - k * (2.4 + 1.8 * rnd()),
        r = here ? size * [1, 0.62, 0.36][k] : 0;
      list.push([Math.cos(la) * Math.cos(lo * DEG), Math.sin(la), Math.cos(la) * Math.sin((lo * TAU) / -360), r]);
    }
  }
  return list;
}
