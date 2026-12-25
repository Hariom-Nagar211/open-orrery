import {
  AU_KM,
  CHARON_MASS_FRACTION,
  DEG,
  MOON_MASS_FRACTION,
  TAU,
  base64Bytes,
  clamp,
  eqToEcl,
  smooth,
} from '../core/constants.js';
import { ellipseAt, onEllipse } from './turns.js';
import { loadJSON } from '../core/files.js';
import { MOON_DEFS, PLANET_DEFS } from '../data/bodies.js';

const EPHEM = await loadJSON('ephemeris.json');
export const { tables } = EPHEM;
for (const k in EPHEM.tables) {
  const t = EPHEM.tables[k];
  t.v = new Int16Array(base64Bytes(t.data).buffer);
  t.data = null;
}

/* =====================================================================
   ORBITAL MECHANICS
   ===================================================================== */
// Solve Kepler's equation E − e·sin(E) = M by Newton–Raphson (radians).
function solveKepler(M, e) {
  M = ((((M + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  let E = e < 0.8 ? M : Math.PI;
  for (let i = 0; i < 30; i++) {
    const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= d;
    if (Math.abs(d) < 1e-13) break;
  }
  return E;
}

// Keplerian elements at time d (days from J2000.0).
function elementsAt(el, d) {
  const T = d / 36525;
  return {
    a: el.a[0] + el.a[1] * T,
    e: el.e[0] + el.e[1] * T,
    I: (el.I[0] + el.I[1] * T) * DEG,
    L: (el.L[0] + el.L[1] * T) * DEG,
    w: (el.w[0] + el.w[1] * T) * DEG, // longitude of perihelion ϖ
    O: (el.O[0] + el.O[1] * T) * DEG, // longitude of ascending node Ω
  };
}

// Orbital-plane coordinates → heliocentric ecliptic coordinates.
function orbitToEcl(k, xp, yp, out) {
  const w = k.w - k.O;
  const cw = Math.cos(w),
    sw = Math.sin(w),
    cO = Math.cos(k.O),
    sO = Math.sin(k.O),
    cI = Math.cos(k.I),
    sI = Math.sin(k.I);
  out[0] = (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp;
  out[1] = (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp;
  out[2] = sw * sI * xp + cw * sI * yp;
  return out;
}

// TDB − UTC in seconds. JPL's ephemerides run on TDB, the on-screen clock on UTC (UT before 1972).
const DELTA_T = [
  [1900, -2.8],
  [1910, 10.4],
  [1920, 21.2],
  [1930, 24.0],
  [1940, 24.3],
  [1950, 29.1],
  [1960, 33.1],
  [1970, 40.2],
  [1980, 51.2],
  [1990, 57.2],
  [2000, 64.2],
  [2010, 66.2],
  [2017, 69.184],
];
function deltaT(d) {
  const y = 2000 + d / 365.25,
    T = DELTA_T;
  if (y <= T[0][0]) return T[0][1];
  for (let i = 1; i < T.length; i++)
    if (y < T[i][0]) return T[i - 1][1] + ((T[i][1] - T[i - 1][1]) * (y - T[i - 1][0])) / (T[i][0] - T[i - 1][0]);
  return T[T.length - 1][1];
}
export const toTDB = (d) => d + deltaT(d) / 86400;

// Horizons residual (km) at time d: 6-point Lagrange interpolation, fading out over 10 years past the table ends.
const _corr = [0, 0, 0];
function correction(id, d) {
  const t = EPHEM.tables[id],
    end = t.d0 + (t.n - 1) * t.step,
    dc = clamp(d, t.d0, end);
  const x = (dc - t.d0) / t.step,
    i = clamp(Math.floor(x) - 2, 0, t.n - 6),
    k = t.q * (1 - smooth(0, 3652, Math.abs(d - dc)));
  _corr[0] = _corr[1] = _corr[2] = 0;
  if (k === 0) return _corr;
  for (let j = 0; j < 6; j++) {
    let w = k;
    for (let m = 0; m < 6; m++) if (m !== j) w *= (x - i - m) / (j - m);
    for (let c = 0; c < 3; c++) _corr[c] += w * t.v[3 * (i + j) + c];
  }
  return _corr;
}

// Heliocentric ecliptic position (AU) at TDB time d. "earth" and "pluto" are the barycenters with their moons.
const _ecl = [0, 0, 0];
export function heliocentric(id, el, d) {
  const k = elementsAt(el, d);
  const M = k.L - k.w;
  const E = solveKepler(M, k.e);
  const xp = k.a * (Math.cos(E) - k.e);
  const yp = k.a * Math.sqrt(1 - k.e * k.e) * Math.sin(E);
  orbitToEcl(k, xp, yp, _ecl);
  const c = correction(id, d);
  return { x: _ecl[0] + c[0] / AU_KM, y: _ecl[1] + c[1] / AU_KM, z: _ecl[2] + c[2] / AU_KM, a: k.a };
}

// Geocentric Moon (km): Paul Schlyter's series (main periodic perturbations) plus the daily Horizons
// residual table, which brings 1900–2100 to within about a kilometer.
function moonGeocentric(dJ2000) {
  const d = dJ2000 + 1.5; // Schlyter's day 0 is 1999 Dec 31.0 TT
  const N = (125.1228 - 0.0529538083 * d) * DEG;
  const i = 5.1454 * DEG;
  const w = (318.0634 + 0.1643573223 * d) * DEG;
  const a = 60.2666,
    e = 0.0549;
  const M = (115.3654 + 13.0649929509 * d) * DEG;
  const E = solveKepler(M, e);
  const xv = a * (Math.cos(E) - e),
    yv = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const v = Math.atan2(yv, xv);
  let r = Math.hypot(xv, yv);
  const xh = r * (Math.cos(N) * Math.cos(v + w) - Math.sin(N) * Math.sin(v + w) * Math.cos(i));
  const yh = r * (Math.sin(N) * Math.cos(v + w) + Math.cos(N) * Math.sin(v + w) * Math.cos(i));
  const zh = r * (Math.sin(v + w) * Math.sin(i));
  let lon = Math.atan2(yh, xh),
    lat = Math.atan2(zh, Math.hypot(xh, yh));

  const Ms = (356.047 + 0.9856002585 * d) * DEG;
  const ws = (282.9404 + 4.70935e-5 * d) * DEG;
  const Ls = Ms + ws,
    Lm = N + w + M,
    Mm = M;
  const D = Lm - Ls,
    F = Lm - N;
  const s = Math.sin,
    c = Math.cos;
  lon +=
    DEG *
    (-1.274 * s(Mm - 2 * D) +
      0.658 * s(2 * D) -
      0.186 * s(Ms) -
      0.059 * s(2 * Mm - 2 * D) -
      0.057 * s(Mm - 2 * D + Ms) +
      0.053 * s(Mm + 2 * D) +
      0.046 * s(2 * D - Ms) +
      0.041 * s(Mm - Ms) -
      0.035 * s(D) -
      0.031 * s(Mm + Ms) -
      0.015 * s(2 * F - 2 * D) +
      0.011 * s(Mm - 4 * D));
  lat +=
    DEG *
    (-0.173 * s(F - 2 * D) -
      0.055 * s(Mm - F - 2 * D) -
      0.046 * s(Mm + F - 2 * D) +
      0.033 * s(F + 2 * D) +
      0.017 * s(2 * Mm + F));
  r += -0.58 * c(Mm - 2 * D) - 0.46 * c(2 * D);
  lon -= 3.82394e-5 * d * DEG; // precess "ecliptic of date" back to J2000
  const rKm = r * 6378.14,
    c0 = correction('moon', dJ2000);
  return [
    rKm * Math.cos(lat) * Math.cos(lon) + c0[0],
    rKm * Math.cos(lat) * Math.sin(lon) + c0[1],
    rKm * Math.sin(lat) + c0[2],
  ];
}

// Other moons: precessing ellipses about each moon's mean orbital pole, plus a few periodic terms in
// longitude, fitted to JPL Horizons positions from 1950 to 2060.
for (const id in EPHEM.moons) {
  const f = EPHEM.moons[id],
    [zx, zy, zz] = f.pole,
    h = Math.hypot(zx, zy);
  f.X = [-zy / h, zx / h, 0];
  f.Y = [-zz * f.X[1], zz * f.X[0], zx * f.X[1] - zy * f.X[0]];
  f.P = TAU / f.L[1];
}
// Where a moon stands on its orbit at time d, and the frame its orbit is measured in.
function moonOrbit(id, d) {
  const f = EPHEM.moons[id],
    t = d - f.t0,
    w = f.peri[0] + f.peri[1] * t;
  let L = f.L[0] + f.L[1] * t + f.L[2] * t * t;
  for (const [A, n, ph] of f.terms) L += A * Math.sin(n * t + ph);
  return { f, L, w, O: f.node[0] + f.node[1] * t };
}
// From orbital plane (toward the node, 90° ahead, upward) to ecliptic J2000.
function orbitFrame({ f, O }, a, b, h) {
  const ci = Math.cos(f.i),
    si = Math.sin(f.i),
    cO = Math.cos(O),
    sO = Math.sin(O),
    x = a * cO - (b * ci - h * si) * sO,
    y = a * sO + (b * ci - h * si) * cO,
    z = b * si + h * ci;
  return [0, 1, 2].map((k) => x * f.X[k] + y * f.Y[k] + z * f.pole[k]);
}
export function moonVector(id, d) {
  if (id === 'moon') return moonGeocentric(d);
  const o = moonOrbit(id, d),
    { a, e } = o.f,
    E = solveKepler(o.L - o.w, e);
  const xv = a * (Math.cos(E) - e),
    yv = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const r = Math.hypot(xv, yv),
    u = Math.atan2(yv, xv) + o.w - o.O;
  return orbitFrame(o, r * Math.cos(u), r * Math.sin(u), 0);
}
export const moonPeriod = (id) => (id === 'moon' ? 27.321661 : EPHEM.moons[id].P);

// IAU orientation of the Moon including its physical librations: [RA, Dec, W] in degrees.
const LUNA_ROT = [
  // argument (deg), rate (deg/day), RA, Dec, W amplitudes
  [125.045, -0.0529921, -3.8787, 1.5419, 3.561],
  [250.089, -0.1059842, -0.1204, 0.0239, 0.1208],
  [260.008, 13.0120009, 0.07, -0.0278, -0.0642],
  [176.625, 13.3407154, -0.0172, 0.0068, 0.0158],
  [357.529, 0.9856003, 0, 0, 0.0252],
  [311.589, 26.4057084, 0.0072, -0.0029, -0.0066],
  [134.963, 13.064993, 0, 0.0009, -0.0047],
  [276.617, 0.3287146, 0, 0, -0.0046],
  [34.226, 1.7484877, 0, 0, 0.0028],
  [15.134, -0.1589763, -0.0052, 0.0008, 0.0052],
  [119.743, 0.0036096, 0, 0, 0.004],
  [239.961, 0.1643573, 0, 0, 0.0019],
  [25.053, 12.9590088, 0.0043, -0.0009, -0.0044],
];
export function lunarOrientation(d) {
  const T = d / 36525;
  let ra = 269.9949 + 0.0031 * T,
    dec = 66.5392 + 0.013 * T,
    W = 38.3213 + 13.17635815 * d - 1.4e-12 * d * d;
  for (const [a, r, x, y, z] of LUNA_ROT) {
    const g = (a + r * d) * DEG;
    ra += x * Math.sin(g);
    dec += y * Math.cos(g);
    W += z * Math.sin(g);
  }
  return [ra, dec, W];
}
// IAU pole (RA, Dec in degrees) of a planet at time d.
export function poleAt(p, d) {
  const T = d / 36525,
    N = p.nut ? (p.nut[0] + p.nut[1] * T) * DEG : 0;
  return [
    p.ra + (p.raT || 0) * T + (p.nut ? p.nut[2] * Math.sin(N) : 0),
    p.dec + (p.decT || 0) * T + (p.nut ? p.nut[3] * Math.cos(N) : 0),
  ];
}

// IAU rotation angle of the Sun or a planet at time d, in radians.
export function spinAngle(pole, d) {
  const N = pole.nut ? (pole.nut[0] + (pole.nut[1] * d) / 36525) * DEG : 0,
    W = pole.W0 + pole.Wd * d + (pole.nut ? pole.nut[4] * Math.sin(N) : 0);
  return (((W % 360) + 360) % 360) * DEG;
}
// The longitude on each moon, in degrees east, that its planet hangs over on average. Close to 0, but not quite:
// map makers tie the grid to a crater. From the IAU rotation models (Archinal et al. 2018), in the years when
// the photographs behind the maps were taken.
const FACES = {
  phobos: 0,
  deimos: 0,
  io: -0.5,
  europa: -1.5,
  ganymede: -2.4,
  callisto: 0.9,
  mimas: 3.2,
  enceladus: -4.1,
  tethys: -0.4,
  dione: -0.8,
  rhea: -2.8,
  titan: 2.1,
  iapetus: -3.4,
  miranda: 0.6,
  ariel: 0.6,
  umbriel: 0.6,
  titania: 0.6,
  oberon: 0.6,
  triton: 2.7,
  charon: 1.5,
};
// How a moon other than ours stands: its north pole, and the direction of longitude 0 on its equator (ecliptic J2000).
// They turn evenly, once per orbit, upright on their orbits. On an uneven orbit the planet then swings a little
// from side to side in the moon's sky, 3° each way on Titan.
export function moonAxes(id, d) {
  const o = moonOrbit(id, d),
    { pole } = PLANET_DEFS.find((p) => p.id === MOON_DEFS.find((m) => m.id === id).parent),
    [ra, dec] = poleAt(pole, d).map((x) => x * DEG),
    P = eqToEcl([Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)]);
  let N = orbitFrame(o, 0, 0, 1);
  // North is the end that points the way of the planet's own north, also for Triton, which goes around backwards.
  const s = N[0] * P[0] + N[1] * P[1] + N[2] * P[2] < 0 ? -1 : 1,
    u = o.L - o.O + Math.PI - s * FACES[id] * DEG;
  N = N.map((x) => s * x);
  return { N, X: orbitFrame(o, Math.cos(u), Math.sin(u), 0) };
}

// ---------- Spacecraft ----------
// Each mission is a chain of legs measured from the body that matters there (Sun, planet, or a moon during a
// close flyby). A leg stores JPL Horizons positions and velocities at chosen times, joined by cubic Hermite curves.
export const CRAFT = {};
function addPaths(paths) {
  for (const id in paths) {
    CRAFT[id] ||= { legs: [], near: [] };
    for (const kind of ['legs', 'near'])
      for (const leg of paths[id][kind]) {
        const buf = base64Bytes(leg.d).buffer,
          u = new Uint32Array(buf);
        leg.t = Float64Array.from({ length: leg.n }, (_, i) => leg.t0 + u[7 * i] / leg.k / 86400);
        leg.v = new Float32Array(buf);
        leg.d = null;
        CRAFT[id][kind].push(leg);
      }
  }
}
addPaths(await loadJSON('spacecraft.json'));
addPaths(await loadJSON('more-paths.json')); // comets, later missions, and more flybys of earlier ones
// The missions of data/flights.js have a file each, loaded when one is first chosen.
const loading = {};
export const loadFlight = (id) =>
  (loading[id] ||= loadJSON(`flight-${id}.json`).then(addPaths, (error) => {
    loading[id] = null; // so that another click tries again
    throw error;
  }));
export const craftSpan = (id) => {
  const L = CRAFT[id].legs;
  return [L[0].t0, L[L.length - 1].t1];
};
export function legAt(id, d) {
  const L = CRAFT[id],
    [a, b] = craftSpan(id);
  if (d < a || d > b) return null;
  for (const n of L.near) if (d >= n.t0 && d <= n.t1) return n;
  const leg = L.legs.find((l) => d <= l.t1);
  return leg && d >= leg.t0 - 0.001 ? leg : null; // a few paths have gaps
}
// Position (km) relative to the leg's center body.
export function legPosition(leg, d) {
  const T = leg.t,
    v = leg.v;
  let lo = 0,
    hi = leg.n - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (T[m] <= d) lo = m;
    else hi = m;
  }
  if (leg.mu) return onEllipse(ellipseAt(v, lo, hi, T[lo], T[hi], clamp(d, leg.t0, leg.t1), leg.mu));
  const h = (T[hi] - T[lo]) * 86400,
    s = clamp((d - T[lo]) / (T[hi] - T[lo]), 0, 1),
    s2 = s * s,
    s3 = s2 * s;
  const a = 7 * lo,
    b = 7 * hi,
    A = 2 * s3 - 3 * s2 + 1,
    B = (s3 - 2 * s2 + s) * h,
    C = 3 * s2 - 2 * s3,
    D = (s3 - s2) * h;
  return [1, 2, 3].map((k) => A * v[a + k] + B * v[a + k + 3] + C * v[b + k] + D * v[b + k + 3]);
}
// Sun-centered position (km) of the Sun, a planet or a moon.
export function planetKm(def, d) {
  const h = heliocentric(def.id, def.el, d),
    T = [h.x * AU_KM, h.y * AU_KM, h.z * AU_KM];
  const m = def.id === 'earth' ? 'moon' : def.id === 'pluto' ? 'charon' : null;
  if (m) {
    const v = moonVector(m, d),
      f = m === 'moon' ? MOON_MASS_FRACTION : CHARON_MASS_FRACTION;
    for (let i = 0; i < 3; i++) T[i] -= v[i] * f;
  }
  return { T, a: h.a };
}
export function bodyKm(id, d) {
  if (id === 'sun') return [0, 0, 0];
  const m = MOON_DEFS.find((x) => x.id === id);
  if (!m) {
    const planet = PLANET_DEFS.find((x) => x.id === id);
    return planet ? planetKm(planet, d).T : craftKm(id, d); // a comet or an asteroid being visited
  }
  const p = bodyKm(m.parent, d),
    v = moonVector(id, d);
  return [p[0] + v[0], p[1] + v[1], p[2] + v[2]];
}
export function craftKm(id, d) {
  const leg = legAt(id, d);
  if (!leg) return null;
  const c = bodyKm(leg.c, d),
    p = legPosition(leg, d);
  return [c[0] + p[0], c[1] + p[1], c[2] + p[2]];
}
