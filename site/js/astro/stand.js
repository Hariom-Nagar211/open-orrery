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
    apart = 2 * Math.asin(Math.min(1, Math.hypot(...s.v.map((x, i) => x / s.r - b.v[i] / b.r)) / 2)),
    rs = Math.asin(R_SUN_KM / s.r),
    rb = Math.asin(WORLD_KM[by] / b.r);
  return {
    share: b.r < s.r ? hidden(rs, rb, apart) : 0,
    apart: apart / DEG,
    reach: (rs + rb) / DEG,
    sun: rs / DEG,
    alt: s.alt,
  };
}
// The next time a body passes in front of the Sun while it is up: first touch, middle and last touch, and the share hidden.
// Its shadow has to fall on this world first, which is quick to tell once a round. Only then is the stop itself looked at.
export function nextCover(stop, by, utc, days) {
  const period = ROUND[by],
    // The body seen from the middle of this world, off the line to the Sun (km).
    beside = (t) => {
      const d = toTDB(t),
        w = bodyKm(stop.world, d),
        m = bodyKm(by, d).map((x, i) => x - w[i]),
        r = Math.hypot(...w),
        along = -dot(m, w) / r;
      return { along, off: m.map((x, i) => x + (along * w[i]) / r) };
    },
    // When it is closest to that line near t, how far off then, and how fast it passes (km a day).
    pass = (t) => {
      let speed, off, along;
      for (let k = 0; k < 3; k++) {
        const a = beside(t),
          b = beside(t + 1e-4),
          v = b.off.map((x, i) => (x - a.off[i]) / 1e-4);
        speed = Math.hypot(...v);
        const late = dot(a.off, v) / speed ** 2;
        off = Math.hypot(...a.off.map((x, i) => x - v[i] * late));
        along = a.along;
        if (k < 2) t -= Math.max(-period / 8, Math.min(period / 8, late));
      }
      return { t, off, speed, along };
    };
  // Where in the first round it is closest to the Sun.
  let t = utc,
    best = Infinity;
  for (let k = -4; k < 48; k++) {
    const x = utc + (k / 48) * period,
      { along, off } = beside(x),
      far = along > 0 ? Math.hypot(...off) : Infinity;
    if (far < best) ((best = far), (t = x));
  }
  for (; t < utc + days + period / 10; t += period) {
    const p = pass(t);
    t = p.t;
    const shadow = WORLD_KM[stop.world] + WORLD_KM[by] + (p.along * R_SUN_KM) / 1.4e8;
    if (p.off > shadow) continue;
    const reach = shadow / p.speed,
      N = 8,
      step = (2 * reach) / N;
    let near = -1,
      least = Infinity;
    if (
      seenFrom(stop, 'sun', t - reach).alt < 0 &&
      seenFrom(stop, 'sun', t).alt < 0 &&
      seenFrom(stop, 'sun', t + reach).alt < 0
    )
      continue; // it is night all along
    for (let k = 0; k <= N; k++) {
      const c = cover(stop, by, t - reach + k * step).apart;
      if (c < least) ((least = c), (near = t - reach + k * step));
    }
    let a = near - step,
      b = near + step;
    while (b - a > 1e-6) {
      const c = b - 0.618034 * (b - a),
        d = a + 0.618034 * (b - a);
      if (cover(stop, by, c).apart < cover(stop, by, d).apart) b = d;
      else a = c;
    }
    const middle = (a + b) / 2,
      m = cover(stop, by, middle),
      touch = (x) => {
        const c = cover(stop, by, x);
        return c.reach - c.apart;
      };
    // Nobody would notice less than this. Deimos is so small that it has to pass well inside the Sun.
    if (middle < utc || middle > utc + days || m.alt < 0 || (m.share < 0.02 && m.apart > m.sun)) continue;
    return {
      from: crossing(touch, middle - 1.5 * reach, middle),
      best: middle,
      to: crossing(touch, middle, middle + 1.5 * reach),
      share: m.share,
    };
  }
  return null;
}
