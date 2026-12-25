/* =====================================================================
   THE SKY FROM A PLACE ON THE MOON OR MARS: directions, sunrise and sunset,
   and when something passes in front of the Sun. No graphics.
   "utc" is days from J2000 on the clock; a stop is an entry of data/stops.js.
   ===================================================================== */
import { bodyKm, lunarOrientation, poleAt, spinAngle, toTDB } from './orbits.js';
import { hidden } from './ground.js';
import { C_KM_S, DEG, R_SUN_KM, eqToEcl } from '../core/constants.js';
import { PLANET_DEFS } from '../data/bodies.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const MARS = PLANET_DEFS.find((p) => p.id === 'mars');
export const WORLD_KM = { moon: 1737.4, mars: 3396.19, earth: 6371.0084, phobos: 11.08, deimos: 6.2, sun: R_SUN_KM };

// The pole, and how far the world has turned: right ascension, declination and longitude 0, in radians.
function turned(world, utc) {
  const d = toTDB(utc);
  if (world === 'moon') return lunarOrientation(d).map((x) => (x % 360) * DEG);
  const [ra, dec] = poleAt(MARS.pole, d);
  return [ra * DEG, dec * DEG, spinAngle(MARS.pole, d)];
}
// The stop's offset from the middle of its world (km), and its up, north and east, in ecliptic J2000.
export function standFrame(stop, utc) {
  const [ra, dec, W] = turned(stop.world, utc),
    Z = [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)],
    Q = [-Math.sin(ra), Math.cos(ra), 0],
    Y = [Z[1] * Q[2] - Z[2] * Q[1], Z[2] * Q[0] - Z[0] * Q[2], Z[0] * Q[1] - Z[1] * Q[0]],
    w = W + stop.lon * DEG,
    out = Q.map((q, i) => q * Math.cos(w) + Y[i] * Math.sin(w)),
    east = Q.map((q, i) => Y[i] * Math.cos(w) - q * Math.sin(w)),
    lat = stop.lat * DEG,
    // Upright on Mars is not quite away from its middle, because Mars is flattened.
    f = stop.world === 'mars' ? MARS.flattening : 0,
    up = Math.atan(Math.tan(lat) / (1 - f) ** 2),
    mix = (a, b) => eqToEcl(out.map((o, i) => a * o + b * Z[i]));
  return {
    p: mix(stop.radius * Math.cos(lat), stop.radius * Math.sin(lat)),
    up: mix(Math.cos(up), Math.sin(up)),
    north: mix(-Math.sin(up), Math.cos(up)),
    east: eqToEcl(east),
  };
}
// Where a body is seen from the stop, as its light arrives: altitude and azimuth (degrees, no air), distance and vector (km).
export function seenFrom(stop, id, utc, F = standFrame(stop, utc)) {
  const d = toTDB(utc),
    eye = bodyKm(stop.world, d).map((x, i) => x + F.p[i]);
  let v = bodyKm(id, d).map((x, i) => x - eye[i]);
  if (id !== 'sun')
    for (let k = 0; k < 2; k++) v = bodyKm(id, d - Math.hypot(...v) / C_KM_S / 86400).map((x, i) => x - eye[i]);
  const r = Math.hypot(...v);
  return {
    v,
    r,
    alt: Math.asin(dot(v, F.up) / r) / DEG,
    az: (Math.atan2(dot(v, F.east), dot(v, F.north)) / DEG + 360) % 360,
  };
}

// From one noon to the next, and from one passage in front of the Sun to the next, in days.
const NOON = { moon: 29.530589, mars: 1.02749125 };
const ROUND = { earth: NOON.moon, phobos: 0.3190563, deimos: 1.2647645 };
function crossing(f, a, b) {
  const s = f(a) > 0;
  for (let i = 0; i < 24; i++) {
    const m = (a + b) / 2;
    if (f(m) > 0 === s) a = m;
    else b = m;
  }
  return (a + b) / 2;
}
// The next time the middle of the Sun crosses the level horizon, going up or down.
export function nextSun(stop, utc, up) {
  const f = (t) => seenFrom(stop, 'sun', t).alt,
    step = NOON[stop.world] / 40;
  for (let k = 0, a = f(utc); k < 90; k++) {
    const b = f(utc + (k + 1) * step);
    if (a > 0 !== b > 0 && b > 0 === up) return crossing(f, utc + k * step, utc + (k + 1) * step);
    a = b;
  }
  return null;
}
// How much of the Sun a body hides from the stop, and how far apart their middles are (degrees).
export function cover(stop, by, utc) {
  const F = standFrame(stop, utc),
    s = seenFrom(stop, 'sun', utc, F),
    b = seenFrom(stop, by, utc, F),
    apart =
      2 * Math.asin(Math.min(1, Math.hypot(...s.v.map((x, i) => x / s.r - b.v[i] / b.r)) / 2)),
    rs = Math.asin(R_SUN_KM / s.r),
    rb = Math.asin(WORLD_KM[by] / b.r);
  return { share: b.r < s.r ? hidden(rs, rb, apart) : 0, apart: apart / DEG, reach: (rs + rb) / DEG, alt: s.alt };
}
// The next time a body passes in front of the Sun while it is up: first touch, middle and last touch, and the share hidden.
export function nextCover(stop, by, utc, days) {
  const period = ROUND[by],
    apart = (t) => cover(stop, by, t).apart,
    closest = (t, reach) => {
      let a = t - reach,
        b = t + reach;
      for (let i = 0; i < 40 && b - a > 1e-6; i++) {
        const c = b - 0.618034 * (b - a),
          d = a + 0.618034 * (b - a);
        if (apart(c) < apart(d)) b = d;
        else a = c;
      }
      return (a + b) / 2;
    };
  // Where in the first round it is closest; from then on, once per round.
  let t = utc,
    best = Infinity;
  for (let k = 0; k <= 48; k++) {
    const a = apart(utc + (k / 48) * period);
    if (a < best) ((best = a), (t = utc + (k / 48) * period));
  }
  for (let reach = period / 24; t < utc + days; t += period, reach = period / 60) {
    const near = apart(t);
    if (near > 40 && reach < period / 30) {
      t = closest(t, period / 12); // drifted away: look wider
    } else if (near > 14) continue;
    t = closest(t, reach);
    const m = cover(stop, by, t);
    if (t < utc || !m.share || m.alt < 0) continue;
    const touch = (x) => {
        const c = cover(stop, by, x);
        return c.reach - c.apart;
      },
      long = period / 12;
    return { from: crossing(touch, t - long, t), best: t, to: crossing(touch, t, t + long), share: m.share };
  }
  return null;
}
