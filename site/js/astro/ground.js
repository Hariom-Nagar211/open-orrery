/* =====================================================================
   THE SKY FROM A PLACE ON EARTH: directions, rise and set, eclipses
   "utc" is days from J2000 on the clock; a site is { lat, lon } in degrees.
   ===================================================================== */
import { bodyKm, moonVector, poleAt, toTDB } from './orbits.js';
import { AU_KM, C_KM_S, DEG, R_SUN_KM, clamp, eqToEcl, smooth, wrapDeg } from '../core/constants.js';
import { PLANET_DEFS } from '../data/bodies.js';

const EARTH_R = 6378.137,
  MOON_R = 1737.4;
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// The site's offset from the Earth's center (km) and its up / north / east directions, in ecliptic J2000.
export function siteFrame(site, utc) {
  const E = PLANET_DEFS.find((p) => p.id === 'earth'),
    [ra, dec] = poleAt(E.pole, toTDB(utc)).map((x) => x * DEG);
  const Z = [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)],
    Q = [-Math.sin(ra), Math.cos(ra), 0];
  const Y = [Z[1] * Q[2] - Z[2] * Q[1], Z[2] * Q[0] - Z[0] * Q[2], Z[0] * Q[1] - Z[1] * Q[0]];
  const W = ((E.pole.W0 + E.pole.Wd * utc + site.lon) % 360) * DEG,
    cw = Math.cos(W),
    sw = Math.sin(W);
  const out = [0, 1, 2].map((i) => Q[i] * cw + Y[i] * sw),
    east = [0, 1, 2].map((i) => Y[i] * cw - Q[i] * sw);
  const f = site.lat * DEG,
    sf = Math.sin(f),
    cf = Math.cos(f),
    k = (1 - E.flattening) ** 2,
    N = EARTH_R / Math.sqrt(cf * cf + k * sf * sf);
  return {
    p: eqToEcl(out.map((o, i) => N * cf * o + N * k * sf * Z[i])),
    up: eqToEcl(out.map((o, i) => cf * o + sf * Z[i])),
    north: eqToEcl(out.map((o, i) => cf * Z[i] - sf * o)),
    east: eqToEcl(east),
  };
}
// Direction of a body as light brings it to the site: altitude and azimuth (deg, no refraction), distance and vector (km).
export function skyAt(id, site, utc, frame = siteFrame(site, utc)) {
  const d = toTDB(utc),
    e = bodyKm('earth', d),
    o = e.map((x, i) => x + frame.p[i]);
  let v = bodyKm(id, d).map((x, i) => x - o[i]);
  if (id !== 'sun')
    for (let k = 0; k < 2; k++) v = bodyKm(id, d - Math.hypot(...v) / C_KM_S / 86400).map((x, i) => x - o[i]);
  const r = Math.hypot(...v),
    alt = Math.asin(dot3(v, frame.up) / r) / DEG;
  return { v, r, alt, az: (Math.atan2(dot3(v, frame.east), dot3(v, frame.north)) / DEG + 360) % 360 };
}
const sepDeg = (a, b) =>
  (2 * Math.asin(Math.min(1, Math.hypot(...a.v.map((x, i) => x / a.r - b.v[i] / b.r)) / 2))) / DEG;
// How much air near the horizon lifts things, in degrees (Saemundsson), fading out below it.
export function refraction(h) {
  const x = Math.max(h, -1.2);
  return (1.02 / 60 / Math.tan((x + 10.3 / (x + 5.11)) * DEG)) * smooth(-8, -1.2, h);
}
// Altitude of the center when the top edge touches the horizon (34′ of refraction, as in published tables).
const riseLimit = (id, r) => -34 / 60 - (id === 'sun' ? R_SUN_KM : id === 'moon' ? MOON_R : 0) / r / DEG;
function crossing(f, a, b) {
  // where f changes sign between a and b
  const s = f(a) > 0;
  for (let i = 0; i < 18; i++) {
    const m = (a + b) / 2;
    if (f(m) > 0 === s) a = m;
    else b = m;
  }
  return (a + b) / 2;
}

// Visual magnitude (Mallama & Hilton 2018, main terms).
export const MAG_NAKED = ['mercury', 'venus', 'mars', 'jupiter', 'saturn'];
export function planetMagnitude(id, utc, from = 'earth') {
  const d = toTDB(utc),
    p = bodyKm(id, d),
    e = bodyKm(from, d),
    g = p.map((x, i) => x - e[i]);
  const r = Math.hypot(...p) / AU_KM,
    D = Math.hypot(...g) / AU_KM,
    i = Math.acos(clamp(dot3(p, g) / (r * D * AU_KM * AU_KM), -1, 1)) / DEG;
  const poly = (...c) => c.reduceRight((s, k) => s * i + k, 0),
    far = 5 * Math.log10(r * D);
  if (id === 'mercury') return far + poly(-0.613, 6.328e-2, -1.6336e-3, 3.3644e-5, -3.4265e-7, 1.6893e-9, -3.0334e-12);
  if (id === 'venus')
    return (
      far + (i < 163.7 ? poly(-4.384, -1.044e-3, 3.687e-4, -2.814e-6, 8.938e-9) : poly(236.05828, -2.81914, 8.39034e-3))
    );
  if (id === 'earth') return far + poly(-3.99, -1.06e-3, 2.054e-4);
  if (id === 'mars') return far + poly(-1.601, 0.02267, -0.0001302);
  if (id === 'jupiter') return far + poly(-9.395, -3.7e-4, 6.16e-4);
  if (id === 'uranus') return far - 7.11;
  if (id === 'neptune') return far - 6.89 - 0.0054 * clamp(utc / 365.25 + 20, 0, 20.4); // it brightened from 1980 to 2000
  const a = 40.589 * DEG,
    b = 83.537 * DEG,
    P = eqToEcl([Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)]);
  const tilt = Math.abs(dot3(P, g)) / Math.hypot(...g); // how open Saturn's rings look
  return far - 8.914 - 1.825 * tilt + 0.026 * i - 0.378 * tilt * Math.exp(-2.25 * i);
}
// The Moon's lit fraction, and whether it is waxing.
export function moonPhase(utc) {
  const d = toTDB(utc),
    e = bodyKm('earth', d),
    m = moonVector('moon', d),
    lon = (v) => Math.atan2(v[1], v[0]) / DEG;
  const age = (((lon(m) - lon(e.map((x) => -x))) % 360) + 360) % 360,
    r = Math.hypot(...m);
  const s = e.map((x, i) => -(x + m[i])),
    lit = (1 - dot3(s, m) / (Math.hypot(...s) * r)) / 2;
  const name =
    age < 4 || age > 356
      ? 'New Moon'
      : age < 84
        ? 'Waxing crescent'
        : age < 96
          ? 'First quarter'
          : age < 174
            ? 'Waxing gibbous'
            : age <= 186
              ? 'Full Moon'
              : age < 264
                ? 'Waning gibbous'
                : age < 276
                  ? 'Last quarter'
                  : 'Waning crescent';
  return { age, lit, name };
}

// One night, from local noon to the next: Sun, Moon and naked-eye planets every 6 minutes.
export const VIS_SUN = { mercury: -6, venus: -2, mars: -7, jupiter: -4, saturn: -8 }; // how low the Sun must be to pick each out
export function nightAt(site, noon) {
  const N = 240,
    T = Array.from({ length: N + 1 }, (_, i) => noon + i / N),
    F = T.map((t) => siteFrame(site, t));
  const track = (id) => T.map((t, i) => skyAt(id, site, t, F[i]));
  const cross = (id, tr, lim, from = 0, to = N) => {
    // every crossing of an altitude: { t, up }
    const L = (r) => (lim === null ? riseLimit(id, r) : lim),
      g = (t) => {
        const s = skyAt(id, site, t);
        return s.alt - L(s.r);
      },
      res = [];
    for (let i = from; i < to; i++) {
      const a = tr[i].alt - L(tr[i].r) > 0,
        b = tr[i + 1].alt - L(tr[i + 1].r) > 0;
      if (a !== b) res.push({ t: crossing(g, T[i], T[i + 1]), up: b });
    }
    return res;
  };
  const sunT = track('sun'),
    moonT = track('moon'),
    ev = (id, tr, lim) => {
      const c = cross(id, tr, lim);
      return [c.find((x) => !x.up)?.t, c.find((x) => x.up)?.t];
    };
  const [sunset, sunrise] = ev('sun', sunT, null),
    [dusk, dawn] = ev('sun', sunT, -18),
    mc = cross('moon', moonT, null);
  const low = Math.min(...sunT.map((s) => s.alt)),
    planets = {};
  for (const id of MAG_NAKED) {
    const tr = track(id),
      c = cross(id, tr, null),
      mag = planetMagnitude(id, noon + 0.5);
    const seen = tr.map((s, i) => s.alt > 3 && sunT[i].alt < VIS_SUN[id] && mag < 3.2);
    let a = seen.indexOf(true),
      b = seen.lastIndexOf(true),
      best = -1;
    for (let i = a; a >= 0 && i <= b; i++) if (seen[i] && (best < 0 || tr[i].alt > tr[best].alt)) best = i;
    planets[id] = {
      mag,
      rise: c.find((x) => x.up)?.t,
      set: c.find((x) => !x.up)?.t,
      seen: a >= 0 && b - a >= 2,
      from: T[a],
      to: T[b],
      best: T[best],
      at: tr[best],
      early: a >= 0 && sunT[Math.max(0, a - 1)].alt >= VIS_SUN[id],
      late: b >= 0 && sunT[Math.min(N, b + 1)].alt >= VIS_SUN[id],
      setsIn: b >= 0 ? c.find((x) => !x.up && x.t > T[b])?.t : 0,
    };
  }
  return {
    noon,
    sunset,
    sunrise,
    dusk,
    dawn,
    low,
    high: Math.max(...sunT.map((s) => s.alt)),
    moonrise: mc.find((x) => x.up)?.t,
    moonset: mc.find((x) => !x.up)?.t,
    moonUp: moonT.some((s) => s.alt > 0),
    planets,
  };
}

// Share of the Sun's disk hidden when two disks of radius s and m are d apart.
export function hidden(s, m, d) {
  if (d >= s + m) return 0;
  if (d <= Math.abs(s - m)) return m >= s ? 1 : (m / s) ** 2;
  const a = Math.acos((d * d + s * s - m * m) / (2 * d * s)),
    b = Math.acos((d * d + m * m - s * s) / (2 * d * m));
  return (s * s * (a - Math.sin(2 * a) / 2) + m * m * (b - Math.sin(2 * b) / 2)) / (Math.PI * s * s);
}
function sunMoon(site, utc) {
  const F = siteFrame(site, utc),
    s = skyAt('sun', site, utc, F),
    m = skyAt('moon', site, utc, F);
  const rs = Math.asin(R_SUN_KM / s.r) / DEG,
    rm = Math.asin(MOON_R / m.r) / DEG,
    sep = sepDeg(s, m);
  return { s, m, rs, rm, sep, cover: hidden(rs, rm, sep), touch: rs + rm - sep, up: s.alt - riseLimit('sun', s.r) > 0 };
}
// How much of the Sun the Moon hides from a site at a moment, 0 to 1.
export const sunCovered = (site, utc) => sunMoon(site, utc).cover;
// The Moon against the Earth's shadow, seen from the Earth's center (Danjon's enlarged shadow).
function moonShadow(utc) {
  const d = toTDB(utc),
    e = bodyKm('earth', d),
    r0 = Math.hypot(...moonVector('moon', d)),
    lag = r0 / C_KM_S / 86400;
  // The shadow falling on the Moon left the Earth 1.3 s earlier, and we see it 1.3 s later.
  const e1 = bodyKm('earth', d - lag),
    e2 = bodyKm('earth', d - 2 * lag),
    m = moonVector('moon', d - lag).map((x, i) => x + e1[i] - e2[i]),
    r = Math.hypot(...m),
    R = Math.hypot(...e);
  const u = 1.01 * Math.asin(EARTH_R / r) + Math.asin(EARTH_R / R) - Math.asin(R_SUN_KM / R),
    rm = Math.asin(MOON_R / r) / DEG;
  const sep = sepDeg({ v: m, r }, { v: e, r: R });
  return { sep, u: u / DEG, rm, part: u / DEG + rm - sep, total: u / DEG - rm - sep };
}
// Next moment after utc when the Moon's age (deg from the Sun) reaches the target: 0 = new, 180 = full.
export function nextAge(utc, target) {
  let t = utc + ((((target - moonPhase(utc).age) % 360) + 360) % 360) / 12.1907;
  for (let i = 0; i < 6; i++) t += wrapDeg(target - moonPhase(t).age) / 12.1907;
  return t <= utc ? nextAge(utc + 2, target) : t;
}
function lowest(f, a, b) {
  // golden-section minimum
  const g = 0.618034;
  let c = b - g * (b - a),
    d = a + g * (b - a),
    fc = f(c),
    fd = f(d);
  for (let i = 0; i < 26; i++) {
    if (fc < fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - g * (b - a);
      fc = f(c);
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + g * (b - a);
      fd = f(d);
    }
  }
  return (a + b) / 2;
}
export function solarEclipse(site, conj) {
  const e = bodyKm('earth', toTDB(conj)),
    m = moonVector('moon', toTDB(conj));
  if (Math.abs(Math.asin(m[2] / Math.hypot(...m)) + Math.asin(e[2] / Math.hypot(...e))) / DEG > 1.65) return null;
  const f = (t) => sunMoon(site, t).sep;
  let t0 = conj,
    best = 99;
  for (let k = -15; k <= 15; k++) {
    const s = f(conj + k / 96);
    if (s < best) {
      best = s;
      t0 = conj + k / 96;
    }
  }
  const max = lowest(f, t0 - 1 / 96, t0 + 1 / 96),
    at = sunMoon(site, max);
  if (at.touch <= 0) return null;
  const g = (t) => sunMoon(site, t).touch,
    start = crossing(g, max, max - 0.09),
    end = crossing(g, max, max + 0.09);
  // Only what happens while the Sun is up counts.
  let see = null;
  for (let i = -1; i < 60; i++) {
    const t = i < 0 ? max : start + ((end - start) * i) / 59,
      s = sunMoon(site, t);
    if (s.up && (!see || s.cover > see.cover + 1e-9)) see = { t, cover: s.cover, s };
  }
  if (!see || see.cover < 0.005) return null;
  const type = see.s.sep < see.s.rm - see.s.rs ? 'Total' : see.s.sep < see.s.rs - see.s.rm ? 'Annular' : 'Partial';
  let length = 0;
  if (type !== 'Partial') {
    const h = (t) => {
      const s = sunMoon(site, t);
      return Math.abs(s.rm - s.rs) - s.sep;
    };
    length = (crossing(h, max, max + 0.01) - crossing(h, max, max - 0.01)) * 86400;
  }
  return { kind: 'sun', type, max: see.t, start, end, cover: see.cover, length, alt: see.s.s.alt };
}
export function lunarEclipse(site, full) {
  const f = (t) => moonShadow(t).sep;
  if (f(full) > 1.8) return null;
  const max = lowest(f, full - 0.12, full + 0.12),
    at = moonShadow(max);
  if (at.part <= 0) return null;
  const g = (t) => moonShadow(t).part,
    start = crossing(g, max, max - 0.15),
    end = crossing(g, max, max + 0.15);
  const up = (t) => {
    const m = skyAt('moon', site, t);
    return m.alt - riseLimit('moon', m.r) > 0;
  };
  const pts = Array.from({ length: 41 }, (_, i) => start + ((end - start) * i) / 40),
    vis = pts.filter(up);
  if (!vis.length) return null;
  const see = up(max) ? max : vis.reduce((a, b) => (Math.abs(b - max) < Math.abs(a - max) ? b : a));
  return {
    kind: 'moon',
    type: at.total > 0 ? 'Total' : 'Partial',
    max: see,
    peak: max,
    start,
    end,
    all: vis.length === 41,
    cover: Math.min(1, at.part / (2 * at.rm)),
  };
}
