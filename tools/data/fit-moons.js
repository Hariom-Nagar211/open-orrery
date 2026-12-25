// Fits the orbits of moons to JPL Horizons and stores them in site/data/ephemeris.json, in the form that
// moonVector() in site/js/astro/orbits.js reads: a precessing ellipse about the moon's mean orbital pole, plus
// periodic terms in longitude (the pull of other moons and of the Sun).
// Three sets of positions, 1950 to 2060, at different dates: one to fit, one to choose how many terms are worth
// keeping, and one that goes to tests/reference/positions.json and is never looked at here except to report.
// Usage: node tools/data/fit-moons.js <folder for downloads> <moon> [<moon> …]
import { readFile, writeFile } from 'node:fs/promises';
import { eqToEcl } from '../../site/js/core/constants.js';
import { vectors } from './horizons.js';

const TAU = 2 * Math.PI,
  DEG = Math.PI / 180;
// Horizons numbers, and a first guess from the JPL table of mean elements (https://ssd.jpl.nasa.gov/sats/elem/):
// periods of the orbit (days), of the argument of pericenter and of the node (years), and the pole (RA, Dec).
const MOONS = {
  mimas: { id: 601, center: 699, P: 0.942422, peri: 0.493, node: -0.986, pole: [40.6, 83.5] },
  tethys: { id: 603, center: 699, P: 1.887802, peri: 0.005, node: -4.982, pole: [40.6, 83.5] },
  dione: { id: 604, center: 699, P: 2.736916, peri: 5.85, node: -11.698, pole: [40.6, 83.5] },
  iapetus: { id: 608, center: 699, P: 79.331002, peri: 1662.9, node: -3130.302, pole: [288.7, 78.9] },
  ariel: { id: 701, center: 799, P: 2.520379, peri: 28.901, node: -28.9, pole: [257.31, -15.18] },
  umbriel: { id: 702, center: 799, P: 4.144177, peri: 64.126, node: -129.945, pole: [257.31, -15.18] },
  // Tried and left out: Hyperion (1.7° off at worst) and Nereid (0.5°) do not follow this model closely enough,
  // and no global map of Proteus was found.
  hyperion: { id: 607, center: 699, P: 21.276658, peri: -20.843, node: -257.625, pole: [40.2, 83.6] },
  proteus: { id: 808, center: 899, P: 1.1229, peri: 6.5, node: -13.1, pole: [299.4, 43.4] },
  nereid: { id: 802, center: 899, e: 0.751, P: 360.133039, peri: 7990.433, node: -9426.334, pole: [270, 66.5607] },
};
const MOST_TERMS = 12;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => a.map((x) => x / Math.hypot(...a));
const near = (a) => a - TAU * Math.round(a / TAU);

// ---------- The model: the same steps as moonVector(), with the pole given as two small tilts ----------
// p = [a, e, i, tilt x, tilt y, node, its rate, pericenter, its rate, longitude, its rate, its acceleration · 1e10,
//      then amplitude · cos, amplitude · sin and rate of every term]
const FIXED = 12;
function frame(z0, tx = 0, ty = 0) {
  const x = unit([-z0[1], z0[0], 0]),
    y = cross(z0, x),
    Z = unit([0, 1, 2].map((k) => z0[k] + tx * x[k] + ty * y[k])),
    X = unit([-Z[1], Z[0], 0]);
  return [X, cross(Z, X), Z];
}
function kepler(M, e) {
  M = near(M);
  let E = e < 0.8 ? M : Math.PI * Math.sign(M);
  for (let k = 0; k < 30; k++) {
    const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= d;
    if (Math.abs(d) < 1e-13) break;
  }
  return E;
}
function position(p, z0, t) {
  const [X, Y, Z] = frame(z0, p[3], p[4]),
    O = p[5] + p[6] * t,
    w = p[7] + p[8] * t;
  let L = p[9] + p[10] * t + p[11] * 1e-10 * t * t;
  for (let k = FIXED; k < p.length; k += 3) L += p[k] * Math.cos(p[k + 2] * t) + p[k + 1] * Math.sin(p[k + 2] * t);
  const E = kepler(L - w, p[1]),
    xv = p[0] * (Math.cos(E) - p[1]),
    yv = p[0] * Math.sqrt(1 - p[1] * p[1]) * Math.sin(E),
    r = Math.hypot(xv, yv),
    u = Math.atan2(yv, xv) + w - O,
    c = r * Math.cos(u),
    s = r * Math.sin(u) * Math.cos(p[2]),
    z = r * Math.sin(u) * Math.sin(p[2]),
    x = c * Math.cos(O) - s * Math.sin(O),
    y = c * Math.sin(O) + s * Math.cos(O);
  return [0, 1, 2].map((k) => x * X[k] + y * Y[k] + z * Z[k]);
}

// ---------- First guess, from the ellipse that fits each position and velocity ----------
function firstGuess(m, rows) {
  const [ra, dec] = m.pole.map((x) => x * DEG);
  let z0 = eqToEcl([Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)]);
  const spin = [0, 0, 0];
  for (const r of rows) cross(r.slice(1, 4), r.slice(4)).forEach((v, k) => (spin[k] += v));
  if (dot(spin, z0) < 0) z0 = z0.map((v) => -v);
  const [X, Y, Z] = frame(z0),
    a = rows.reduce((s, r) => s + Math.hypot(r[1], r[2], r[3]), 0) / rows.length / (1 + (m.e ** 2 || 0) / 2);
  const GM = (TAU / (m.P * 86400)) ** 2 * a ** 3;
  // Two slow vectors: toward the pericenter (length e) and toward the node (length sin i); and the mean longitude.
  const el = rows.map((r) => {
    const q = [X, Y, Z].map((k) => dot(k, r.slice(1, 4))),
      v = [X, Y, Z].map((k) => dot(k, r.slice(4))),
      h = cross(q, v),
      R = Math.hypot(...q),
      vh = cross(v, h),
      e = [0, 1, 2].map((k) => vh[k] / GM - q[k] / R),
      ee = Math.min(0.99, Math.hypot(...e)),
      n = unit(h);
    const f = Math.atan2(dot(cross(e, q), n), dot(e, q)),
      E = 2 * Math.atan(Math.sqrt((1 - ee) / (1 + ee)) * Math.tan(f / 2));
    const lon = Math.atan2(q[1], q[0]);
    return { t: r[0], e: [e[0], e[1]], node: [-n[1], n[0]], L: lon - f + E - ee * Math.sin(E) };
  });
  // The period from the table is good to seven digits: enough to count orbits from one sample to the next.
  const n0 = TAU / m.P;
  let last = el[0].L;
  const flat = el.map((s) => {
    return (last += near(s.L - last - n0 * (s.t - el[0].t)));
  });
  const N = el.length,
    mt = el.reduce((s, x) => s + x.t, 0) / N,
    mf = flat.reduce((s, x) => s + x, 0) / N;
  let up = 0,
    down = 0;
  el.forEach((s, k) => {
    up += (s.t - mt) * (flat[k] - mf);
    down += (s.t - mt) ** 2;
  });
  const slow = (key, rate) => {
    // the length, direction and rate of a turning vector, searched around the rate in the table
    const span = el[N - 1].t - el[0].t;
    let best = { size: -1 };
    for (let k = -60; k <= 60; k++) {
      const w = rate + (k * TAU) / span / 8;
      let c = 0,
        s = 0;
      for (const x of el) {
        const [u, v] = x[key],
          q = w * x.t;
        c += u * Math.cos(q) + v * Math.sin(q);
        s += v * Math.cos(q) - u * Math.sin(q);
      }
      const size = Math.hypot(c, s) / N;
      if (size > best.size) best = { size, angle: Math.atan2(s, c), rate: w };
    }
    return best;
  };
  const e = slow('e', TAU / 365.25 / m.peri + TAU / 365.25 / m.node),
    i = slow('node', TAU / 365.25 / m.node);
  const p = [a, e.size, Math.asin(i.size), 0, 0, i.angle, i.rate, e.angle, e.rate, 0, 0, 0];
  p[10] = n0 + up / down;
  p[9] = mf - (up / down) * mt - n0 * el[0].t;
  return { p, z0 };
}

// ---------- Least squares (Levenberg-Marquardt) ----------
const scaleOf = (p, k) =>
  k === 0 ? p[0] : k < FIXED ? [0, 1, 1, 1, 1, 1, 1e-4, 1, 1e-4, 1, 1e-5, 1][k] : k % 3 === 2 ? 1e-4 : 1;
function solve(A, b) {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]];
    [b[i], b[p]] = [b[p], b[i]];
    for (let r = i + 1; r < n; r++) {
      const f = A[r][i] / A[i][i];
      if (!f) continue;
      for (let c = i; c < n; c++) A[r][c] -= f * A[i][c];
      b[r] -= f * b[i];
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let c = i + 1; c < n; c++) b[i] -= A[i][c] * b[c];
    b[i] /= A[i][i];
  }
  return b;
}
const errors = (p, z0, rows) =>
  rows.map((r) => {
    const q = position(p, z0, r[0]);
    return Math.hypot(q[0] - r[1], q[1] - r[2], q[2] - r[3]);
  });
const rms = (list) => Math.sqrt(list.reduce((s, x) => s + x * x, 0) / list.length);
function refine(p, z0, rows, rounds = 30) {
  const use = rows.filter((_, k) => k % 2 === 0),
    n = p.length;
  let now = rms(errors(p, z0, use)),
    damp = 1e-3;
  for (let round = 0; round < rounds && damp < 1e9; round++) {
    const A = Array.from({ length: n }, () => new Float64Array(n)),
      b = new Float64Array(n),
      J = Array.from({ length: n }, () => [0, 0, 0]);
    for (const r of use) {
      const q = position(p, z0, r[0]);
      for (let k = 0; k < n; k++) {
        const h = 1e-6 * scaleOf(p, k),
          was = p[k];
        p[k] = was + h;
        const g = position(p, z0, r[0]);
        p[k] = was;
        for (let j = 0; j < 3; j++) J[k][j] = (g[j] - q[j]) / 1e-6;
      }
      for (let k = 0; k < n; k++) {
        for (let j = 0; j < 3; j++) b[k] += J[k][j] * (r[j + 1] - q[j]);
        for (let c = 0; c <= k; c++) A[k][c] += J[k][0] * J[c][0] + J[k][1] * J[c][1] + J[k][2] * J[c][2];
      }
    }
    for (let k = 0; k < n; k++) for (let c = 0; c < k; c++) A[c][k] = A[k][c];
    let gain = 0;
    while (damp < 1e9) {
      const step = solve(
        A.map((row, i) => Array.from(row, (v, j) => (i === j ? v * (1 + damp) + 1e-6 : v))),
        Array.from(b),
      );
      const next = p.map((v, k) => v + step[k] * scaleOf(p, k)),
        then = next[1] >= 0 && next[1] < 0.95 ? rms(errors(next, z0, use)) : Infinity;
      if (then < now) {
        gain = 1 - then / now;
        p = next;
        now = then;
        damp /= 6;
        break;
      }
      damp *= 6;
    }
    if (gain < 1e-5) break;
  }
  return p;
}

// ---------- Terms: the strongest wave left in the longitude ----------
function nextTerm(p, z0, rows) {
  const left = rows.map((r) => {
    const q = position(p, z0, r[0]),
      ahead = p.slice();
    ahead[9] += 1e-5;
    const v = position(ahead, z0, r[0]).map((x, k) => (x - q[k]) / 1e-5);
    return [r[0], ((r[1] - q[0]) * v[0] + (r[2] - q[1]) * v[1] + (r[3] - q[2]) * v[2]) / dot(v, v)];
  });
  const N = left.length,
    span = left[N - 1][0] - left[0][0],
    dw = TAU / span / 5,
    top = TAU / 1.7; // the fastest wave looked for, in radians per day
  // Every sample turns by a fixed angle from one rate to the next, so no sines are needed inside the loop.
  const count = Math.floor(top / dw),
    C = new Float64Array(count + 1),
    S = new Float64Array(count + 1);
  for (const [t, x] of left) {
    const u = Math.cos(dw * t),
      v = Math.sin(dw * t);
    let c = x,
      s = 0;
    for (let k = 1; k <= count; k++) {
      const was = c;
      c = c * u - s * v;
      s = s * u + was * v;
      C[k] += c;
      S[k] += s;
    }
  }
  let best = 1;
  for (let k = 1; k <= count; k++) if (Math.hypot(C[k], S[k]) > Math.hypot(C[best], S[best])) best = k;
  return [(2 * C[best]) / N, (2 * S[best]) / N, best * dw];
}

const round = (x, digits) => +x.toPrecision(digits);
function store(p, z0) {
  const pole = frame(z0, p[3], p[4])[2];
  const terms = [];
  for (let k = FIXED; k < p.length; k += 3)
    terms.push([round(Math.hypot(p[k], p[k + 1]), 8), round(p[k + 2], 8), round(Math.atan2(p[k], p[k + 1]), 8)]);
  return {
    a: +p[0].toFixed(2),
    e: round(p[1], 8),
    i: round(p[2], 8),
    pole: pole.map((x) => +x.toFixed(11)),
    node: [round(near(p[5]), 9), round(p[6], 9)],
    peri: [round(near(p[7]), 9), round(p[8], 9)],
    L: [+near(p[9]).toFixed(11), +p[10].toFixed(15), round(p[11] * 1e-10, 8)],
    t0: 0,
    terms,
  };
}

const [folder, ...ids] = process.argv.slice(2);
const FILE = new URL('../../site/data/ephemeris.json', import.meta.url),
  REF = new URL('../../tests/reference/positions.json', import.meta.url);
const data = JSON.parse(await readFile(FILE, 'utf8')),
  reference = JSON.parse(await readFile(REF, 'utf8'));
for (const id of ids) {
  const m = MOONS[id];
  // Three uneven combs, so that fast waves do not pass for slow ones.
  const fit = [];
  for (const steps of [2111, 2333, 2503])
    fit.push(...(await vectors(folder, m.id, m.center, -18262.5 + steps / 1e4, 21915, steps)));
  fit.sort((x, y) => x[0] - y[0]);
  const choose = await vectors(folder, m.id, m.center, -18250.37, 21900.41, 811),
    keep = await vectors(folder, m.id, m.center, -18259.963, 21911.217, 63);
  let { p, z0 } = firstGuess(m, fit);
  if (rms(errors(p, z0, fit)) > 0.1 * p[0]) p.push(...nextTerm(p, z0, fit)); // a swing this large has to be known first
  p = refine(p, z0, fit);
  let score = rms(errors(p, z0, choose));
  const degrees = (list) => list.map((km) => (km / p[0] / DEG).toFixed(3));
  console.log(id, 'ellipse:', ...degrees([score, Math.max(...errors(p, z0, choose))]), 'deg (rms, worst)');
  for (let k = 0; k < MOST_TERMS; k++) {
    const add = nextTerm(p, z0, fit),
      next = refine([...p, ...add], z0, fit, 12),
      then = rms(errors(next, z0, choose));
    console.log(
      `   ${(TAU / add[2]).toFixed(1)} days, ${(Math.hypot(add[0], add[1]) / DEG).toFixed(4)} deg ->`,
      ...degrees([then]),
    );
    if (then > score * 0.96) break;
    p = next;
    score = then;
  }
  p = refine(p, z0, fit, 40);
  const e = errors(p, z0, keep);
  console.log(
    id,
    `${(p.length - FIXED) / 3} terms. Never fitted:`,
    ...degrees([rms(e), Math.max(...e)]),
    'deg,',
    Math.round(Math.max(...e)),
    'km',
  );
  console.log('  ', JSON.stringify(store(p, z0)));
  data.moons[id] = store(p, z0);
  reference.moons[id] = keep.map((r) => [r[0], ...r.slice(1, 4).map(Math.round)]);
}
if (process.env.DRY) process.exit();
await writeFile(FILE, JSON.stringify(data));
await writeFile(REF, JSON.stringify(reference).replace(/("[a-z]+":\[\[)/g, '\n$1'));
