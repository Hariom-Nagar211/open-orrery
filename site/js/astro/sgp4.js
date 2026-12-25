/* =====================================================================
   SATELLITES CLOSE TO EARTH
   SGP4, the model that the published orbital elements of satellites are made for. Other formulas would give wrong
   positions with them. Only the part for orbits shorter than 225 minutes. After "Spacetrack Report No. 3" (1980)
   and its revision by Vallado and others (AIAA 2006-6753), with the constants both use (WGS-72).
   ===================================================================== */
import { DEG, TAU } from '../core/constants.js';

const RE = 6378.135, // km
  XKE = 60 / Math.sqrt(RE ** 3 / 398600.8),
  J2 = 1.082616e-3,
  J3 = -2.53881e-6,
  J4 = -1.65597e-6;

// e: elements as CelesTrak names them. Returns minutes since the epoch → [x, y, z, vx, vy, vz], km and km/s,
// along the true equator and mean equinox of that date.
export function satellite(e) {
  const inc = e.INCLINATION * DEG,
    node0 = e.RA_OF_ASC_NODE * DEG,
    ecc = +e.ECCENTRICITY,
    peri0 = e.ARG_OF_PERICENTER * DEG,
    M0 = e.MEAN_ANOMALY * DEG,
    bstar = +e.BSTAR,
    kozai = (e.MEAN_MOTION * TAU) / 1440;
  if (TAU / kozai > 225) throw new Error('Too far out for this model.');
  const c = Math.cos(inc),
    s = Math.sin(inc),
    c2 = c * c,
    x3 = 3 * c2 - 1,
    b2 = 1 - ecc * ecc,
    b = Math.sqrt(b2);
  // mean motion and size without the bulge of Earth
  const a1 = (XKE / kozai) ** (2 / 3),
    part = (0.75 * J2 * x3) / (b * b2),
    d1 = part / (a1 * a1),
    a0 = a1 * (1 - d1 * (1 / 3 + d1 * (1 + (134 / 81) * d1))),
    d0 = part / (a0 * a0),
    n0 = kozai / (1 + d0),
    a = (XKE / n0) ** (2 / 3);
  // drag, which depends on the lowest height
  const low = (a * (1 - ecc) - 1) * RE,
    S = low < 98 ? 20 / RE + 1 : low < 156 ? (low - 78) / RE + 1 : 78 / RE + 1,
    q4 = ((120 + RE) / RE - S) ** 4,
    p = a * b2,
    xi = 1 / (a - S),
    eta = a * ecc * xi,
    eta2 = eta * eta,
    ee = ecc * eta,
    psi = Math.abs(1 - eta2),
    k = q4 * xi ** 4,
    k1 = k / psi ** 3.5,
    C2 =
      k1 * n0 * (a * (1 + 1.5 * eta2 + ee * (4 + eta2)) + ((0.375 * J2 * xi) / psi) * x3 * (8 + 3 * eta2 * (8 + eta2))),
    C1 = bstar * C2,
    C3 = ecc > 1e-4 ? (-2 * k * xi * (J3 / J2) * n0 * s) / ecc : 0,
    x1 = 1 - c2,
    C4 =
      2 *
      n0 *
      k1 *
      a *
      b2 *
      (eta * (2 + 0.5 * eta2) +
        ecc * (0.5 + 2 * eta2) -
        ((J2 * xi) / (a * psi)) *
          (-3 * x3 * (1 - 2 * ee + eta2 * (1.5 - 0.5 * ee)) +
            0.75 * x1 * (2 * eta2 - ee * (1 + eta2)) * Math.cos(2 * peri0))),
    C5 = 2 * k1 * a * b2 * (1 + 2.75 * (eta2 + ee) + ee * eta2);
  // slow turning of the orbit, caused by the bulge
  const c4 = c2 * c2,
    p2 = 1 / (p * p),
    t1 = 1.5 * J2 * p2 * n0,
    t2 = 0.5 * t1 * J2 * p2,
    t3 = -0.46875 * J4 * p2 * p2 * n0,
    Mdot = n0 + 0.5 * t1 * b * x3 + 0.0625 * t2 * b * (13 - 78 * c2 + 137 * c4),
    periDot = -0.5 * t1 * (1 - 5 * c2) + 0.0625 * t2 * (7 - 114 * c2 + 395 * c4) + t3 * (3 - 36 * c2 + 49 * c4),
    nodeDot = -t1 * c + (0.5 * t2 * (4 - 19 * c2) + 2 * t3 * (3 - 7 * c2)) * c,
    nodeDrag = 3.5 * b2 * -t1 * c * C1,
    periDrag = bstar * C3 * Math.cos(peri0),
    MDrag = ecc > 1e-4 ? ((-2 / 3) * k * bstar) / ee : 0,
    start = (1 + eta * Math.cos(M0)) ** 3,
    simple = low < 220,
    C12 = C1 * C1,
    D2 = 4 * a * xi * C12,
    t = (D2 * xi * C1) / 3,
    D3 = (17 * a + S) * t,
    D4 = 0.5 * t * a * xi * (221 * a + 31 * S) * C1,
    T2 = 1.5 * C1,
    T3 = D2 + 2 * C12,
    T4 = 0.25 * (3 * D3 + C1 * (12 * D2 + 10 * C12)),
    T5 = 0.2 * (3 * D4 + 12 * C1 * D3 + 6 * D2 * D2 + 15 * C12 * (2 * D2 + C12)),
    long = (-0.25 * (J3 / J2) * s * (3 + 5 * c)) / Math.max(1e-12, 1 + c),
    ay = -0.5 * (J3 / J2) * s;

  return (m) => {
    let M = M0 + Mdot * m,
      peri = peri0 + periDot * m,
      shrink = 1 - C1 * m,
      drop = bstar * C4 * m,
      ahead = T2 * m * m;
    const node = node0 + nodeDot * m + nodeDrag * m * m;
    if (!simple) {
      const turn = periDrag * m + MDrag * ((1 + eta * Math.cos(M)) ** 3 - start);
      M += turn;
      peri -= turn;
      shrink -= D2 * m ** 2 + D3 * m ** 3 + D4 * m ** 4;
      drop += bstar * C5 * (Math.sin(M) - Math.sin(M0));
      ahead += T3 * m ** 3 + m ** 4 * (T4 + m * T5);
    }
    const A = a * shrink ** 2,
      n = XKE / A ** 1.5,
      E = Math.max(1e-6, ecc - drop),
      L = M + peri + node + n0 * ahead;
    // long waves
    const ax = E * Math.cos(peri),
      w = 1 / (A * (1 - E * E)),
      ayn = E * Math.sin(peri) + w * ay,
      u0 = (L + w * long * ax - node) % TAU;
    let F = u0;
    for (let i = 0; i < 12; i++) {
      const step = (u0 - ayn * Math.cos(F) + ax * Math.sin(F) - F) / (1 - Math.cos(F) * ax - Math.sin(F) * ayn);
      F += Math.max(-0.95, Math.min(0.95, step));
      if (Math.abs(step) < 1e-12) break;
    }
    // short waves
    const cF = Math.cos(F),
      sF = Math.sin(F),
      eCos = ax * cF + ayn * sF,
      eSin = ax * sF - ayn * cF,
      e2 = ax * ax + ayn * ayn,
      pl = A * (1 - e2),
      r = A * (1 - eCos),
      rDot = (Math.sqrt(A) * eSin) / r,
      rvDot = Math.sqrt(pl) / r,
      root = Math.sqrt(1 - e2),
      q = eSin / (1 + root),
      sinU = (A / r) * (sF - ayn - ax * q),
      cosU = (A / r) * (cF - ax + ayn * q),
      sin2 = 2 * cosU * sinU,
      cos2 = 1 - 2 * sinU * sinU,
      h = (0.5 * J2) / pl,
      g = h / pl,
      R = r * (1 - 1.5 * g * root * x3) + 0.5 * h * x1 * cos2,
      U = Math.atan2(sinU, cosU) - 0.25 * g * (7 * c2 - 1) * sin2,
      O = node + 1.5 * g * c * sin2,
      I = inc + 1.5 * g * c * s * cos2,
      v = rDot - (n * h * x1 * sin2) / XKE,
      vf = rvDot + (n * h * (x1 * cos2 + 1.5 * x3)) / XKE;
    const cu = Math.cos(U),
      su = Math.sin(U),
      co = Math.cos(O),
      so = Math.sin(O),
      ci = Math.cos(I),
      si = Math.sin(I),
      out = [-so * ci * su + co * cu, co * ci * su + so * cu, si * su],
      along = [-so * ci * cu - co * su, co * ci * cu - so * su, si * cu],
      speed = (RE * XKE) / 60;
    return [...out.map((x) => x * R * RE), ...out.map((x, i) => (v * x + vf * along[i]) * speed)];
  };
}

// From the equator and equinox of the date (d: days since J2000) to the ecliptic of J2000, which this page uses.
export function toEcliptic(d, [x, y, z]) {
  const T = d / 36525,
    sec = DEG / 3600,
    node = (125.04452 - 1934.136261 * T) * DEG,
    sun = (280.4665 + 36000.7698 * T) * 2 * DEG,
    moon = (218.3165 + 481267.8813 * T) * 2 * DEG,
    psi = (-17.2 * Math.sin(node) - 1.32 * Math.sin(sun) - 0.23 * Math.sin(moon) + 0.21 * Math.sin(2 * node)) * sec,
    eps = (9.2 * Math.cos(node) + 0.57 * Math.cos(sun) + 0.1 * Math.cos(moon) - 0.09 * Math.cos(2 * node)) * sec,
    tilt = (23.439291 - 0.0130042 * T) * DEG;
  const turnX = (v, a) => [v[0], v[1] * Math.cos(a) + v[2] * Math.sin(a), v[2] * Math.cos(a) - v[1] * Math.sin(a)],
    turnY = (v, a) => [v[0] * Math.cos(a) - v[2] * Math.sin(a), v[1], v[0] * Math.sin(a) + v[2] * Math.cos(a)],
    turnZ = (v, a) => [v[0] * Math.cos(a) + v[1] * Math.sin(a), v[1] * Math.cos(a) - v[0] * Math.sin(a), v[2]];
  let v = turnZ([x, y, z], -psi * Math.cos(tilt + eps)); // to the true equinox
  v = turnX(turnZ(turnX(v, tilt + eps), psi), -tilt); // nodding of the axis
  const zeta = (2306.2181 * T + 0.30188 * T * T) * sec,
    theta = (2004.3109 * T - 0.42665 * T * T) * sec,
    zed = (2306.2181 * T + 1.09468 * T * T) * sec;
  v = turnZ(turnY(turnZ(v, zed), -theta), zeta); // slow turning of the axis since 2000
  return turnX(v, 23.4392911 * DEG);
}
