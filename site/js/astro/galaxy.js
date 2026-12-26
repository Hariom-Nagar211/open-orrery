/* =====================================================================
   THE MILKY WAY, as a model from published measurements. Plain numbers, no graphics.
   Unit: kiloparsecs (3,262 light-years) from the galactic center. X points where the Sun is heading, Y from the center
   to the Sun, Z to the galactic north. beta: angle around the center, 0 toward the Sun, growing with the rotation.

   Reid et al. 2019 (ApJ 885, 131): arms, their widths, distance and height of the Sun
   Bland-Hawthorn & Gerhard 2016 (ARA&A 54, 529): disk of old stars, bulge
   Wegg, Gerhard & Portail 2015 (MNRAS 450, 4050): long bar
   Skowron et al. 2019 (Science 365, 478): how the disk bends
   Not measured, only made to look like other spiral galaxies: clumps and gaps within the arms, and the dust.
   ===================================================================== */
import { DEG, clamp, mulberry32, smooth } from '../core/constants.js';

export const SUN_R = 8.15;
const SUN_Z = 0.0055;
export const DISK = { length: 2.6, height: 0.3, thickLength: 2.0, thickHeight: 0.9, thickShare: 0.04 };
export const BULGE = [0.7, 0.44, 0.18]; // along the bar, across it, up
export const BAR = { angle: 28, half: 5, height: 0.18 };

// ---------- Where things are ----------
// Galactic axes in equatorial J2000 coordinates: toward the center, toward longitude 90 degrees, toward the north.
export const GALACTIC = [
  [-0.0548755604, -0.8734370902, -0.4838350155],
  [0.4941094279, -0.44482963, 0.7469822445],
  [-0.867666149, -0.1980763734, 0.4559837762],
];
const OBLIQUITY = 23.43928 * DEG;
// A place in parsecs from the Sun (ecliptic J2000), seen in the galaxy.
export function inGalaxy([x, y, z]) {
  const c = Math.cos(OBLIQUITY),
    s = Math.sin(OBLIQUITY),
    eq = [x, c * y - s * z, s * y + c * z],
    [toCenter, ahead, north] = GALACTIC.map((g) => (g[0] * eq[0] + g[1] * eq[1] + g[2] * eq[2]) / 1000);
  return [ahead, SUN_R - toCenter, SUN_Z + north];
}
// The other way: a place in the galaxy as seen from the Sun, in parsecs, ecliptic J2000.
export function fromGalaxy([X, Y, Z]) {
  const c = Math.cos(OBLIQUITY),
    s = Math.sin(OBLIQUITY),
    g = [SUN_R - Y, X, Z - SUN_Z],
    [x, y, z] = [0, 1, 2].map((k) => 1000 * (g[0] * GALACTIC[0][k] + g[1] * GALACTIC[1][k] + g[2] * GALACTIC[2][k]));
  return [x, c * y + s * z, -s * y + c * z];
}
// A place given by galactic longitude and latitude in degrees, at any distance.
export function galacticPlace(l, b, distance) {
  const flat = Math.cos(b * DEG) * distance,
    [x, y, z] = fromGalaxy([
      flat * Math.sin(l * DEG),
      SUN_R - flat * Math.cos(l * DEG),
      distance * Math.sin(b * DEG) + SUN_Z,
    ]);
  return [x / 1000, y / 1000, z / 1000];
}

// ---------- Arms ----------
/* Table 2 of Reid et al.: logarithmic spirals that may change their pitch at a "kink". Measured between `from` and `to`.
   below, above: pitch in degrees on either side of the kink. */
const fit = (from, to, kink, R, below, above) => {
  const at = (beta) => R * Math.exp(-(beta - kink) * DEG * Math.tan((beta > kink ? above : below) * DEG));
  return { from, to, kink, at };
};
const NORMA = fit(5, 54, 18, 4.46, -1.0, 19.5),
  SCUTUM = fit(0, 104, 23, 4.91, 14.1, 12.1),
  SAGITTARIUS = fit(2, 97, 24, 6.04, 17.1, 1.0),
  LOCAL = fit(-8, 34, 9, 8.26, 11.4, 11.4),
  PERSEUS = fit(-23, 115, 40, 8.87, 10.3, 8.7),
  OUTER = fit(-16, 71, 18, 12.24, 3.0, 9.4);
const on = (f, ...betas) => betas.map((beta) => [beta, f.at(beta)]);
const lap = (knots) => knots.map(([beta, R]) => [beta - 360, R]);
const point = (x, y, laps = 0) => [((Math.atan2(x, y) / DEG + 360) % 360) - 360 * laps, Math.hypot(x, y)];

/* path: [beta, R] from the inner to the outer end, joined by logarithmic spirals. Beyond the measured stretch it follows
   the drawing in Fig. 1 of the paper, which rests on gas clouds and on the arms being as regular as elsewhere.
   young: share of young stars, old: how much old stars gather in it. label: angle at which its name stands. */
export const ARMS = [
  {
    id: 'norma-outer',
    name: 'Outer Arm',
    label: -335,
    path: [...on(NORMA, 54, 18, -62), ...lap(on(OUTER, 71, 18, -30))],
    young: 0.8,
    old: 0.12,
  },
  {
    id: 'scutum-centaurus',
    name: 'Scutum–Centaurus Arm',
    label: -290,
    path: [...on(SCUTUM, 104, 23, -52), point(5.7, 15.7, 1)],
    young: 1,
    old: 0.35,
  },
  {
    id: 'sagittarius-carina',
    name: 'Sagittarius Arm',
    label: -75,
    path: [point(-3, -3), ...on(SAGITTARIUS, 97, 24, -33), point(-2.2, -12.3, 1)],
    young: 1,
    old: 0.12,
  },
  {
    id: 'perseus',
    name: 'Perseus Arm',
    label: 75,
    path: [point(-3.5, -0.5), ...on(PERSEUS, 115, 40, -33)],
    young: 0.9,
    old: 0.35,
  },
  { id: 'local', name: 'Local Arm', label: 20, path: on(LOCAL, 34, 9, -30), young: 0.6, old: 0.05 },
];
// Radius of an arm at an angle (not reduced to one turn), or null beyond its ends.
export function armRadius({ path }, beta) {
  for (let i = 1; i < path.length; i++) {
    const [b0, R0] = path[i - 1],
      [b1, R1] = path[i];
    if (beta <= b0 && beta >= b1) return R0 * Math.pow(R1 / R0, (beta - b0) / (b1 - b0));
  }
  return null;
}
const armWidth = (R) => 0.336 + 0.036 * (R - 8.15); // 1 sigma

// Height of the bent disk. The paper counts the angle against the rotation.
export const warp = (R, beta) => (R > 8 ? 0.0152 * (R - 8) ** 2 * Math.sin((beta - 28) * DEG) : 0);

// ---------- Seen from above ----------
function makeNoise(seed) {
  const random = mulberry32(seed),
    grid = Float32Array.from({ length: 65536 }, random),
    at = (i, j) => grid[((j & 255) << 8) | (i & 255)];
  const smoothNoise = (x, y) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      u = x - i,
      v = y - j,
      s = u * u * (3 - 2 * u),
      t = v * v * (3 - 2 * v);
    return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t;
  };
  // Several sizes at once, 0 to 1, around one half.
  return (x, y, sizes) => {
    let sum = 0,
      all = 0;
    for (let k = 0, a = 1; k < sizes; k++, a *= 0.55) {
      sum += a * smoothNoise(x, y);
      all += a;
      [x, y] = [1.62 * x - 1.22 * y + 17.1, 1.22 * x + 1.62 * y + 5.3]; // finer, and turned, so that no grid shows
    }
    return sum / all;
  };
}
/* A map of size x size points over +-20 kpc, four bytes each: young stars, dust, glowing gas, old stars (128 = as in the
   smooth disk). It holds only what the arms change; the shader adds the smooth disk, bar and bulge. Runs in slices, so
   that nothing stands still meanwhile: call next() until done. */
export function* galaxyMap(size = 1024) {
  const reach = 20,
    data = new Uint8Array(4 * size * size),
    noise = makeNoise(4);
  // Arms as lists of straight pieces in (beta, ln R).
  const pieces = ARMS.flatMap((a) =>
    a.path.slice(1).map(([b1, R1], i) => {
      const [b0, R0] = a.path[i],
        first = i === 0,
        last = i === a.path.length - 2;
      return { a, b0, b1, l0: Math.log(R0), slope: Math.log(R1 / R0) / (b1 - b0), first, last };
    }),
  );
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = ((i + 0.5) / size - 0.5) * 2 * reach,
        y = ((j + 0.5) / size - 0.5) * 2 * reach,
        R = Math.hypot(x, y);
      if (R > reach || R < 0.05) {
        data[4 * (j * size + i) + 3] = 128;
        continue;
      }
      const beta = Math.atan2(x, y) / DEG,
        lnR = Math.log(R),
        width = armWidth(R);
      // Winding the plane up like the arms turns round clumps into feathers and spurs.
      const turn = -lnR / Math.tan(24 * DEG),
        c = Math.cos(turn),
        s = Math.sin(turn),
        u = x * c - y * s,
        v = x * s + y * c;
      const feathers = noise(u * 0.75 + 40, v * 0.75 + 40, 6),
        clumps = noise(x * 1.5 + 90, y * 1.5 + 90, 6),
        threads = 1 - Math.abs(2 * noise(u * 0.9 + 140, v * 0.9 + 20, 6) - 1) * 2.4,
        wander = (noise(x * 0.4 + 30, y * 0.4 + 30, 4) - 0.5) * 3 * width; // arms are not drawn with a ruler
      let young = 0,
        dust = 0,
        old = 0;
      for (const p of pieces)
        for (let b = beta - 720; b <= 360; b += 360) {
          const over = Math.max(b - p.b0, p.b1 - b);
          if (over > 0 && !((p.first && b > p.b0) || (p.last && b < p.b1))) continue;
          if (over > 40) continue;
          const fade = over > 0 ? Math.exp(-((over / 16) ** 2)) : 1, // ends fade out
            off = R - Math.exp(p.l0 + p.slope * (b - p.b0)) + wander,
            near = (o, w) => Math.exp((-0.5 * o * o) / (w * w));
          // The youngest stars keep to the measured width; those a little older have wandered off to both sides.
          young = Math.max(young, p.a.young * fade * (0.6 * near(off, width) + 0.4 * near(off, 2.4 * width)));
          old = Math.max(old, p.a.old * fade * near(off, 2 * width));
          dust = Math.max(dust, p.a.young * fade * near(off + 0.8 * width, 0.7 * width));
        }
      const inner = smooth(2.4, 4.4, R), // the bar has swept the middle clean
        rough = smooth(0.3, 0.7, 0.5 * feathers + 0.5 * clumps),
        thread = clamp(threads, 0, 1) ** 2,
        light = young * (0.25 + 1.7 * rough * rough + 0.5 * thread * rough) + 0.13 * rough,
        lanes = dust * (0.35 + 1.1 * thread) + 0.55 * thread * (0.35 + young) * smooth(0.35, 0.6, feathers),
        gas = young * smooth(0.6, 0.78, clumps) * smooth(0.45, 0.62, feathers),
        k = 4 * (j * size + i);
      data[k] = 255 * clamp(0.6 * light * inner, 0, 1);
      data[k + 1] = 255 * clamp(0.6 * lanes * (0.3 + 0.7 * inner), 0, 1);
      data[k + 2] = 255 * clamp(gas * inner, 0, 1);
      data[k + 3] = clamp(128 * (1 + old * inner + 0.3 * (feathers - 0.5)), 0, 255);
    }
    if (j % 8 === 7) yield j / size;
  }
  return { size, reach, data };
}
