/* =====================================================================
   THE PULL OF THE PLANETS on something small, step by step
   In every step the asteroid moves freely around the Sun for half the time, gets a push from all eight planets, and moves
   freely for the other half (Wisdom and Holman 1991). Positions in AU from the Sun, ecliptic; time in days from J2000.0.
   Used for the asteroid on screen, and by tools/data/pack-asteroids.js for all of them.
   ===================================================================== */
import { PLANET_DEFS } from '../data/bodies.js';
import { heliocentric } from './orbits.js';

export const GAUSS = 0.01720209895; // mean motion at 1 AU, radians per day
export const MU = GAUSS * GAUSS;
export const DAYS = 5; // length of a step
// Mass of the Sun divided by that of the planet with its moons.
const MASSES = {
  mercury: 6023682,
  venus: 408523.72,
  earth: 328900.56,
  mars: 3098703.6,
  jupiter: 1047.3486,
  saturn: 3497.898,
  uranus: 22902.98,
  neptune: 19412.24,
};
const PULL = Object.values(MASSES).map((m) => MU / m);
export const PLANETS = PULL.length;

// Positions of all planets at a date, as 24 numbers.
export function planetsAt(d, out = new Float64Array(3 * PLANETS)) {
  Object.keys(MASSES).forEach((id, j) => {
    const h = heliocentric(id, PLANET_DEFS.find((b) => b.id === id).el, d);
    out[3 * j] = h.x;
    out[3 * j + 1] = h.y;
    out[3 * j + 2] = h.z;
  });
  return out;
}

// One step of `dt` days for the state s = [x, y, z, vx, vy, vz]. The planets stand where they are in the middle of it.
export function step(s, dt, planets, offset = 0) {
  coast(s, dt / 2);
  push(s, dt, planets, offset);
  coast(s, dt / 2);
}

// Free motion around the Sun.
export function coast(s, dt) {
  const r = Math.hypot(s[0], s[1], s[2]),
    a = 1 / (2 / r - (s[3] * s[3] + s[4] * s[4] + s[5] * s[5]) / MU),
    n = Math.sqrt(MU / (a * a * a)),
    ec = 1 - r / a,
    es = (s[0] * s[3] + s[1] * s[4] + s[2] * s[5]) / (n * a * a),
    dM = n * dt;
  let x = dM / (1 - ec); // change of the eccentric anomaly
  for (let j = 0; j < 10; j++) {
    const sx = Math.sin(x),
      cx = Math.cos(x),
      dx = (x - ec * sx + es * (1 - cx) - dM) / (1 - ec * cx + es * sx);
    x -= dx;
    if (Math.abs(dx) < 1e-14) break;
  }
  const sx = Math.sin(x),
    cx = Math.cos(x),
    r1 = a * (1 - ec * cx + es * sx),
    f = 1 - (a / r) * (1 - cx),
    g = dt - (x - sx) / n,
    fd = (-n * a * a * sx) / (r * r1),
    gd = 1 - (a / r1) * (1 - cx);
  for (let k = 0; k < 3; k++) {
    const q = s[k],
      v = s[k + 3];
    s[k] = f * q + g * v;
    s[k + 3] = fd * q + gd * v;
  }
}

// The planets pull on the asteroid, and also on the Sun, from which its position is measured.
function push(s, dt, t, o) {
  for (let j = 0; j < PLANETS; j++, o += 3) {
    const X = t[o],
      Y = t[o + 1],
      Z = t[o + 2],
      x = X - s[0],
      y = Y - s[1],
      z = Z - s[2],
      d2 = x * x + y * y + z * z,
      D2 = X * X + Y * Y + Z * Z,
      near = (PULL[j] * dt) / (d2 * Math.sqrt(d2)),
      sun = (PULL[j] * dt) / (D2 * Math.sqrt(D2));
    s[3] += near * x - sun * X;
    s[4] += near * y - sun * Y;
    s[5] += near * z - sun * Z;
  }
}
