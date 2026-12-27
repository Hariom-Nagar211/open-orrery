/* =====================================================================
   THE SUN'S MAGNETIC FIELD, worked out from maps of the whole surface
   NASA's Solar Dynamics Observatory has mapped the field at the surface since 2010, one map for each rotation (27.3 days).
   Above the surface nobody can measure it directly. The usual way to calculate it, used here too, is the potential field
   with a source surface (Schatten, Wilcox and Ness 1969): no currents in between, and at 2.5 solar radii the solar wind
   has pulled every line outward.
   A map is kept as spherical harmonics up to DEGREE, so details smaller than about 3° are smoothed. Packed by
   tools/data/pack-sunfield.js. Longitudes are Carrington's, in the Sun's own frame: x at 0°, y north, -z at 90°.
   ===================================================================== */
import { base64Bytes, smooth } from '../core/constants.js';
import { loadText } from '../core/files.js';

export const DEGREE = 60,
  SOURCE = 2.5, // solar radii
  TURN = 27.2752316, // days: the mean rotation as seen from Earth
  COUNT = (DEGREE + 1) ** 2;
const FIRST = 2398140.227 - 2451545; // Carrington rotation 0 began, days from 2000
const KNOWN_AFTER = 60; // days for which the newest map still counts as today's
const at = (l, m) => (l * (l + 1)) / 2 + m;

// When a longitude of a rotation faced Earth.
export const facedEarth = (rotation, lon) => FIRST + TURN * (rotation + 1 - lon / 360);

// Associated Legendre functions for one latitude, scaled so that the mean square of each harmonic over the sphere is 1.
// `slope`: their derivative with respect to the angle from the north pole.
export function legendre(theta, L = DEGREE) {
  const x = Math.cos(theta),
    s = Math.max(1e-9, Math.sin(theta)),
    p = new Float64Array(at(L, L) + 1),
    slope = new Float64Array(p.length);
  p[0] = 1;
  for (let m = 1; m <= L; m++)
    p[at(m, m)] = Math.sqrt((2 * m + 1) / (2 * m)) * (m === 1 ? Math.SQRT2 : 1) * s * p[at(m - 1, m - 1)];
  for (let m = 0; m <= L; m++)
    for (let l = m + 1; l <= L; l++) {
      const k = Math.sqrt((4 * l * l - 1) / (l * l - m * m));
      let v = k * x * p[at(l - 1, m)];
      if (l > m + 1) v -= k * Math.sqrt(((l - 1) ** 2 - m * m) / (4 * (l - 1) ** 2 - 1)) * p[at(l - 2, m)];
      p[at(l, m)] = v;
    }
  for (let l = 1; l <= L; l++)
    for (let m = 0; m <= l; m++) {
      const below = l > m ? Math.sqrt(((l * l - m * m) * (2 * l + 1)) / (2 * l - 1)) * p[at(l - 1, m)] : 0;
      slope[at(l, m)] = (l * x * p[at(l, m)] - below) / s;
    }
  return { p, slope };
}

// A grid of values, north to south in equal steps of angle (or of sine latitude), turned into harmonics.
// The place of a coefficient: cosine part at l² + l + m, sine part at l² + l - m.
export function analyse(grid, nLon, thetas, weights, L = DEGREE) {
  const c = new Float64Array((L + 1) ** 2),
    half = 2 * nLon;
  // The angle of column i for order m is (2i + 1)·m half steps; a table of whole turns saves the trigonometry.
  const C = Float64Array.from({ length: half }, (_, k) => Math.cos((k / half) * 2 * Math.PI)),
    S = Float64Array.from({ length: half }, (_, k) => Math.sin((k / half) * 2 * Math.PI));
  thetas.forEach((theta, j) => {
    const { p } = tableFor(theta, L),
      w = weights[j] / nLon;
    for (let m = 0; m <= L; m++) {
      let a = 0,
        b = 0;
      for (let i = 0, k = m % half; i < nLon; i++, k = (k + 2 * m) % half) {
        const v = grid[j * nLon + i];
        a += v * C[k];
        b += v * S[k];
      }
      a *= w;
      b *= w;
      for (let l = m; l <= L; l++) {
        const y = p[at(l, m)];
        c[l * l + l + m] += a * y;
        if (m) c[l * l + l - m] += b * y;
      }
    }
  });
  return c;
}
const tables = new Map();
function tableFor(theta, L) {
  const key = `${theta.toFixed(7)} ${L}`;
  if (!tables.has(key)) tables.set(key, legendre(theta, L));
  return tables.get(key);
}

// ---------- The packed maps ----------
export function unpackField(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    first = v.getUint16(0, true),
    n = v.getUint16(2, true),
    L = v.getUint16(4, true),
    size = (L + 1) ** 2;
  const maps = [];
  for (let k = 0; k < n; k++) {
    const scales = 6 + k * (L + 1),
      from = 6 + n * (L + 1) + k * size,
      c = new Float32Array(size);
    for (let l = 0; l <= L; l++) {
      const s = 2 ** (bytes[scales + l] / 16 - 8) / 127; // gauss
      for (let i = l * l; i < (l + 1) ** 2; i++) c[i] = v.getInt8(from + i) * s;
    }
    maps.push(c);
  }
  return { first, last: first + n - 1, maps };
}
let loading = null;
export function loadField() {
  loading ??= (async () => {
    const packed = base64Bytes(await loadText('sunfield.b64')),
      stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return unpackField(new Uint8Array(await new Response(stream).arrayBuffer()));
  })().catch((err) => {
    loading = null;
    throw err;
  });
  return loading;
}
// Is there a map for this day? 'late': the newest one, a few weeks old.
export function mapped(days, { first, last }) {
  if (days < facedEarth(first, 360) || days > facedEarth(last, 0) + KNOWN_AFTER) return false;
  return days > facedEarth(last, 0) + 7 ? 'late' : true;
}

// ---------- Before the maps ----------
// Around each minimum the Sun has a north and a south pole like a bar magnet. The poles trade places at each maximum.
const MAXIMA = [
  1870.6, 1883.9, 1894.1, 1906.1, 1917.6, 1928.3, 1937.3, 1947.4, 1958.2, 1968.9, 1979.9, 1989.9, 2001.0, 2013.9,
  2024.0,
];
export function poles(year) {
  let i = MAXIMA.findIndex((y) => y > year);
  if (i === 0) i = 1;
  const step = 11,
    from = i > 0 ? MAXIMA[i - 1] : MAXIMA.at(-1) + step * Math.floor((year - MAXIMA.at(-1)) / step),
    to = i > 0 ? MAXIMA[i] : from + step,
    number = i > 0 ? i - 1 : MAXIMA.length - 1 + Math.round((from - MAXIMA.at(-1)) / step);
  // After the maximum of 2013.9 (number 13) the north pole became positive.
  return (number % 2 ? 1 : -1) * Math.sin((Math.PI * (year - from)) / (to - from)) ** 0.7;
}
// The sign of the leading spot of a group (Hale's law): opposite in the two hemispheres, and swapped with every cycle.
export function leading(lat, year) {
  // Spots of a new cycle appear far from the equator while the last ones of the old cycle are still near it.
  const starts = [
    1867.2, 1878.9, 1890.2, 1902.0, 1913.6, 1923.6, 1933.7, 1944.1, 1954.3, 1964.8, 1976.2, 1986.7, 1996.6, 2008.9,
    2019.9,
  ];
  let c = starts.findLastIndex((y) => y <= year + (Math.abs(lat) > 20 ? 1.2 : -0.6));
  c = c === starts.length - 1 ? 25 + Math.floor((year - starts.at(-1)) / 11) : 11 + c;
  // In even cycles the leading spots of the north are negative.
  return (c % 2 ? 1 : -1) * (lat >= 0 ? 1 : -1);
}

// The surface on a day without a map: the poles, and around every recorded spot its share of the field. `spotsOf`: how a
// group is divided into spots, see render/sun.js.
export function surfaceFromSpots(groups, spotsOf, year) {
  const grid = new Float32Array(N_LON * N_LAT),
    pole = 7 * poles(year);
  for (let j = 0; j < N_LAT; j++) grid.fill(pole * Math.cos(THETAS[j]) ** 7, j * N_LON, (j + 1) * N_LON);
  const add = ([x, y, z], wide, flux) => {
    const peak = flux / (2 * Math.PI * wide * wide);
    for (let j = 0; j < N_LAT; j++) {
      if (Math.abs(Math.cos(THETAS[j]) - y) > 4.5 * wide) continue;
      const s = Math.sin(THETAS[j]);
      for (let i = 0; i < N_LON; i++) {
        const f = ((i + 0.5) / N_LON) * 2 * Math.PI,
          far = 2 - 2 * (s * Math.cos(f) * x + Math.cos(THETAS[j]) * y - s * Math.sin(f) * z);
        if (far < 20 * wide * wide) grid[j * N_LON + i] += peak * Math.exp(-far / (2 * wide * wide));
      }
    }
  };
  for (const g of groups) {
    const sign = leading(g.lat, year),
      spots = spotsOf(g),
      flux = 1500 * 3 * 2 * Math.PI * 1e-6 * g.area, // with the bright field around it, three times that of the spots
      ahead = (s) => s[0] * spots[0][4] + s[1] * spots[0][5] + s[2] * spots[0][6];
    if (spots.length === 1) {
      // A lone spot: the field spreads into the surroundings, mostly behind it.
      const s = spots[0];
      add(s, 0.05, sign * flux);
      add(
        [0, 1, 2].map((k) => s[k] - 0.13 * s[4 + k]),
        0.1,
        -sign * flux,
      );
      continue;
    }
    const middle = (ahead(spots[0]) + ahead(spots[1])) / 2,
      share = [0, 0];
    for (const s of spots) share[+(ahead(s) > middle)] += s[3] ** 2;
    for (const s of spots) {
      const front = +(ahead(s) > middle);
      add(s, Math.max(0.045, 1.5 * s[3]), ((front ? sign : -sign) * flux * s[3] ** 2) / share[front] / 2);
    }
  }
  return grid;
}

// ---------- The field on a day ----------
export const N_LON = 192,
  N_LAT = 96,
  SHELLS = 20;
export const shell = (k) => 1 + (SOURCE - 1) * (k / (SHELLS - 1)) ** 2.2;
const THETAS = Array.from({ length: N_LAT }, (_, j) => ((j + 0.5) / N_LAT) * Math.PI),
  // Fejér's rule: exact for every harmonic we use.
  WEIGHTS = THETAS.map((t) => {
    let sum = 1;
    for (let k = 1; k <= N_LAT / 2; k++) sum -= (2 * Math.cos(2 * k * t)) / (4 * k * k - 1);
    return sum / N_LAT;
  });

// The surface as it was on that day. Each longitude is taken from the map made when it faced Earth closest to that day.
export function surfaceOn(days, field) {
  const grid = new Float32Array(N_LON * N_LAT),
    used = new Map();
  const map = (n) => {
    n = Math.min(field.last, Math.max(field.first, n));
    if (!used.has(n)) used.set(n, synthesise(field.maps[n - field.first]));
    return used.get(n);
  };
  for (let i = 0; i < N_LON; i++) {
    const nu = (days - facedEarth(0, ((i + 0.5) / N_LON) * 360)) / TURN,
      n = Math.floor(nu),
      w = smooth(0.35, 0.65, nu - n),
      a = map(n),
      b = map(n + 1);
    for (let j = 0; j < N_LAT; j++) grid[j * N_LON + i] = a[j * N_LON + i] * (1 - w) + b[j * N_LON + i] * w;
  }
  return grid;
}
// The field at the surface from its harmonics.
function synthesise(c) {
  const out = new Float32Array(N_LON * N_LAT);
  for (let j = 0; j < N_LAT; j++) row(c, null, j, out, j * N_LON, 'p');
  return out;
}
const WAVE = Float32Array.from({ length: 2 * N_LON }, (_, k) => Math.cos((k / (2 * N_LON)) * 2 * Math.PI));
// One circle of latitude: sum of c·radial[l]·(p or slope), or with `turned` its derivative along the circle.
function row(c, radial, j, out, from, kind, turned = false, upTo = DEGREE) {
  const y = tableFor(THETAS[j], DEGREE)[kind],
    half = 2 * N_LON;
  out.fill(0, from, from + N_LON);
  for (let m = 0; m <= upTo; m++) {
    let a = 0,
      b = 0;
    for (let l = Math.max(m, 1); l <= upTo; l++) {
      const v = y[at(l, m)] * (radial ? radial[l] : 1);
      a += c[l * l + l + m] * v;
      if (m) b += c[l * l + l - m] * v;
    }
    if (turned) [a, b] = [b * m, -a * m];
    for (let i = 0, k = m; i < N_LON; i++, k = (k + 2 * m) % half)
      out[from + i] += a * WAVE[k] + b * WAVE[(k + half - N_LON / 2) % half];
  }
}

// The whole space between the surface and the source surface, a shell at a time, so that no picture has to wait for it.
// Yields after each shell and returns { br, bt, bp }: outward, southward, eastward, in gauss.
export function* fieldAbove(grid) {
  const c = analyse(grid, N_LON, THETAS, WEIGHTS),
    size = N_LON * N_LAT;
  yield;
  // Fade the finest waves, which would otherwise ring around strong spots.
  for (let l = 0; l <= DEGREE; l++) {
    const k = Math.exp(-(l * (l + 1)) / (2 * 42 * 42));
    for (let i = l * l; i < (l + 1) ** 2; i++) c[i] *= k;
  }
  const br = new Float32Array(size * SHELLS),
    bt = new Float32Array(size * SHELLS),
    bp = new Float32Array(size * SHELLS);
  for (let k = 0; k < SHELLS; k++) {
    const r = shell(k),
      out = new Float64Array(DEGREE + 1),
      side = new Float64Array(DEGREE + 1);
    let upTo = 1;
    for (let l = 1; l <= DEGREE; l++) {
      const edge = SOURCE ** -(2 * l + 1),
        whole = l + 1 + l * edge;
      out[l] = ((l + 1) * r ** -(l + 2) + l * r ** (l - 1) * edge) / whole;
      side[l] = (r ** -(l + 1) - r ** l * edge) / whole / r;
      if (out[l] > 2e-3) upTo = l;
    }
    for (let j = 0; j < N_LAT; j++) {
      const from = k * size + j * N_LON,
        s = Math.sin(THETAS[j]);
      row(c, out, j, br, from, 'p', false, upTo);
      row(c, side, j, bt, from, 'slope', false, upTo);
      row(c, side, j, bp, from, 'p', true, upTo);
      for (let i = 0; i < N_LON; i++) {
        bt[from + i] *= -1;
        bp[from + i] /= -s;
      }
      if (j % 32 === 31) yield;
    }
  }
  return { br, bt, bp };
}
export const finish = (steps) => {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
};

// The field at a point (solar radii, the Sun's own frame), in gauss; read from the shells.
export function fieldAt(f, x, y, z, out) {
  const r = Math.hypot(x, y, z),
    s = Math.hypot(x, z) || 1e-9,
    q = Math.min(SHELLS - 1.001, (Math.max(0, r - 1) / (SOURCE - 1)) ** (1 / 2.2) * (SHELLS - 1)),
    v = Math.min(N_LAT - 1.001, Math.max(0, (Math.acos(Math.max(-1, Math.min(1, y / r))) / Math.PI) * N_LAT - 0.5)),
    lon = Math.atan2(-z, x) / (2 * Math.PI),
    u = (lon - Math.floor(lon)) * N_LON - 0.5 + N_LON,
    k = Math.floor(q),
    j = Math.floor(v),
    i = Math.floor(u),
    fk = q - k,
    fj = v - j,
    fi = u - i,
    i0 = i % N_LON,
    i1 = (i + 1) % N_LON;
  let R = 0,
    T = 0,
    P = 0;
  for (let a = 0; a < 2; a++)
    for (let b = 0; b < 2; b++) {
      const w = (a ? fk : 1 - fk) * (b ? fj : 1 - fj),
        base = ((k + a) * N_LAT + j + b) * N_LON,
        w0 = w * (1 - fi),
        w1 = w * fi;
      R += f.br[base + i0] * w0 + f.br[base + i1] * w1;
      T += f.bt[base + i0] * w0 + f.bt[base + i1] * w1;
      P += f.bp[base + i0] * w0 + f.bp[base + i1] * w1;
    }
  // South and east at this point.
  const cl = x / s,
    sl = -z / s,
    ct = y / r,
    st = s / r;
  out[0] = R * st * cl + T * ct * cl - P * sl;
  out[1] = R * ct - T * st;
  out[2] = -(R * st * sl + T * ct * sl + P * cl);
  return out;
}
