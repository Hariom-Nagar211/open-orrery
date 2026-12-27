/* =====================================================================
   ASTEROIDS OF THE MAIN BELT, without graphics
   What JPL knows about each of them, unpacked, and where each one is at any date. There are two ways to find out:
     asteroidAt()  quick, for thousands of dots: within a fraction of a degree near 2026. A century away most are still
                   within a degree, but a few are off by 20
     Path          follows one asteroid through time under the pull of the planets, like JPL does
   The data come from tools/data/pack-asteroids.js.
   ===================================================================== */
import { TAU, base64Bytes, clamp } from '../core/constants.js';
import { loadText } from '../core/files.js';
import { DAYS, GAUSS, MU, coast, planetsAt, step } from './pull.js';

export const ROW = 38; // bytes per asteroid
export const EPOCH = 9655.5; // days from J2000.0: 9 June 2026, the date of JPL's orbits
export const SPAN = [-46181, 26870]; // days from the epoch for which the drift was fitted: 1900 to 2100
export const STEP = {
  tilt: 1 / 8e6, // e·sin ϖ, e·cos ϖ, tan(i/2)·sin Ω, tan(i/2)·cos Ω
  drift: 1 / 6000, // radians by which the planets move it along: coefficients of T, T², T³, T⁴ (T in centuries)
};
export const TYPES = ['', 'C', 'S', 'X', 'B', 'D', 'V', 'E', 'M', 'P', 'A', 'other']; // composition, see typeOf()

export let belt = null;
export async function loadBelt() {
  const [packed, names] = await Promise.all([loadText('asteroids.b64'), loadText('asteroid-names.txt')]);
  return (belt = unpackBelt(base64Bytes(packed), names));
}

export function unpackBelt(bytes, names) {
  const n = bytes.length / ROW,
    D = new DataView(bytes.buffer, bytes.byteOffset),
    known = names.split('\n'),
    B = {
      count: n,
      number: new Uint32Array(n),
      name: Array.from({ length: n }, (_, i) => known[i] || ''),
      a: new Float32Array(n), // AU
      L: new Float64Array(n), // mean longitude at the epoch
      tilt: new Float32Array(4 * n),
      drift: new Float32Array(4 * n),
      H: new Float32Array(n), // absolute magnitude
      km: new Float32Array(n), // measured diameter, 0 if unknown
      albedo: new Float32Array(n), // share of light reflected, 0 if unknown
      hours: new Float32Array(n), // rotation, 0 if unknown
      type: new Uint8Array(n),
    };
  for (let i = 0; i < n; i++) {
    const p = i * ROW;
    B.a[i] = D.getFloat32(p, true);
    B.L[i] = (D.getUint32(p + 4, true) / 2 ** 32) * TAU;
    for (let k = 0; k < 4; k++) {
      B.tilt[4 * i + k] = (D.getUint16(p + 8 + 3 * k, true) + 65536 * D.getInt8(p + 10 + 3 * k)) * STEP.tilt;
      B.drift[4 * i + k] = D.getInt16(p + 20 + 2 * k, true) * STEP.drift;
    }
    B.number[i] = D.getUint16(p + 28, true) + 65536 * D.getUint8(p + 30);
    B.type[i] = D.getUint8(p + 31);
    B.H[i] = D.getUint8(p + 32) / 16;
    B.albedo[i] = D.getUint8(p + 33) / 250;
    B.km[i] = fromLog(D.getUint16(p + 34, true));
    B.hours[i] = fromLog(D.getUint16(p + 36, true));
  }
  return B;
}
// Sizes and rotation periods keep four digits whatever their size: a logarithm from 0.1 to 10,000, and 0 for "unknown".
export const toLog = (x) => (x ? clamp(Math.round((Math.log(x / 0.1) / Math.log(1e5)) * 65534) + 1, 1, 65535) : 0);
const fromLog = (v) => (v ? 0.1 * Math.pow(1e5, (v - 1) / 65534) : 0);

// Position of asteroid i at a date (days from J2000.0), in AU: ecliptic, seen from the Sun.
// The graphics chip does the same for all of them at once, see BELT_VS in render/shaders.js.
export function asteroidAt(B, i, d, out = [0, 0, 0]) {
  const days = d - EPOCH,
    T = clamp(days, ...SPAN) / 36525,
    c = (k) => B.drift[4 * i + k],
    L = B.L[i] + motion(B.a[i]) * days + T * (c(0) + T * (c(1) + T * (c(2) + T * c(3))));
  return onOrbit(B.a[i], ...tiltOf(B, i), L, out);
}
// The same for many at once, without making any new lists: those from `first` up to `last`, three numbers each in `out`.
export function allAt(B, d, out, first = 0, last = B.count) {
  const days = d - EPOCH,
    T = clamp(days, ...SPAN) / 36525,
    { tilt, drift } = B;
  for (let i = first, j = 4 * first; i < last; i++, j += 4) {
    const a = B.a[i],
      h = tilt[j],
      k = tilt[j + 1],
      p = tilt[j + 2],
      q = tilt[j + 3],
      L =
        (B.L[i] +
          (GAUSS / (a * Math.sqrt(a))) * days +
          T * (drift[j] + T * (drift[j + 1] + T * (drift[j + 2] + T * drift[j + 3])))) %
        TAU;
    let s = Math.sin(L),
      c = Math.cos(L),
      F = L + k * s - h * c;
    for (let n = 0; n < 4; n++) {
      s = Math.sin(F);
      c = Math.cos(F);
      const dF = (F - k * s + h * c - L) / (1 - k * c - h * s);
      F -= dF;
      if (dF < 1e-6 && dF > -1e-6) break;
    }
    s = Math.sin(F);
    c = Math.cos(F);
    const b = 1 / (1 + Math.sqrt(1 - h * h - k * k)),
      w = 2 / (1 + p * p + q * q),
      X = a * ((1 - h * h * b) * c + h * k * b * s - k),
      Y = a * ((1 - k * k * b) * s + h * k * b * c - h);
    out[3 * i] = X * (1 - w * p * p) + Y * w * p * q;
    out[3 * i + 1] = X * w * p * q + Y * (1 - w * q * q);
    out[3 * i + 2] = w * (Y * q - X * p);
  }
  return out;
}
const motion = (a) => GAUSS / Math.pow(a, 1.5);
const tiltOf = (B, i) => B.tilt.subarray(4 * i, 4 * i + 4);

// Elements that also work for round and flat orbits: h = e·sin ϖ, k = e·cos ϖ, p = tan(i/2)·sin Ω, q = tan(i/2)·cos Ω.
// `out` takes the position and, if it has room for six numbers, the speed in AU per day.
export function onOrbit(a, h, k, p, q, L, out) {
  L %= TAU;
  let F = L; // eccentric longitude: F − k·sin F + h·cos F = L
  for (let j = 0; j < 12; j++) {
    const dF = (F - k * Math.sin(F) + h * Math.cos(F) - L) / (1 - k * Math.cos(F) - h * Math.sin(F));
    F -= dF;
    if (Math.abs(dF) < 1e-13) break;
  }
  const s = Math.sin(F),
    c = Math.cos(F),
    b = 1 / (1 + Math.sqrt(1 - h * h - k * k)),
    w = 2 / (1 + p * p + q * q);
  const turn = (X, Y, at) => {
    out[at] = X * (1 - w * p * p) + Y * w * p * q;
    out[at + 1] = X * w * p * q + Y * (1 - w * q * q);
    out[at + 2] = w * (Y * q - X * p);
  };
  turn(a * ((1 - h * h * b) * c + h * k * b * s - k), a * ((1 - k * k * b) * s + h * k * b * c - h), 0);
  if (out.length === 6) {
    const v = Math.sqrt(MU / a) / (1 - k * c - h * s);
    turn(v * (h * k * b * c - (1 - h * h * b) * s), v * ((1 - k * k * b) * c - h * k * b * s), 3);
  }
  return out;
}

// The planets' positions in the middle of each step, kept once worked out: neighbors need the same ones.
const middles = new Map();
function planetsInStep(j) {
  if (!middles.has(j)) middles.set(j, planetsAt(EPOCH + (j + 0.5) * DAYS));
  return middles.get(j);
}
// The way of one asteroid through time. at(d) gives its position at any date; going on from there is quick.
export class Path {
  constructor(B, i) {
    this.start = onOrbit(B.a[i], ...tiltOf(B, i), B.L[i], new Float64Array(6));
    this.state = this.start.slice();
    this.steps = 0; // done so far, negative before the epoch
  }
  at(d, out = [0, 0, 0]) {
    // Outside 1900 to 2100 the planets are less certain, so from there on it keeps the orbit it has.
    const days = d - EPOCH,
      goal = Math.round(clamp(days, ...SPAN) / DAYS);
    if (Math.abs(goal) < Math.abs(goal - this.steps)) {
      this.state = this.start.slice(); // nearer from the start
      this.steps = 0;
    }
    while (this.steps < goal) step(this.state, DAYS, planetsInStep(this.steps++));
    while (this.steps > goal) step(this.state, -DAYS, planetsInStep(--this.steps));
    const s = this.state.slice();
    coast(s, days - goal * DAYS);
    for (let k = 0; k < 3; k++) out[k] = s[k];
    return out;
  }
}

// The nearest neighbor of asteroid i at a date, in small portions so that the picture keeps moving: call next() until done.
// The quick positions pick those that may be close, their exact paths decide. Far from 2026 the quick ones are too rough
// for that, so there it finds nothing. Ends with { i, path, au } or null.
export const NEIGHBOR_DAYS = 20 * 365.25;
export function* findNeighbor(B, i, d, own) {
  if (Math.abs(d - EPOCH) > NEIGHBOR_DAYS) return null;
  const here = own.at(d).slice(),
    at = new Float32Array(3 * B.count),
    close = [];
  for (let first = 0; first < B.count; first += PORTION) {
    const last = Math.min(first + PORTION, B.count);
    allAt(B, d, at, first, last);
    for (let j = first; j < last; j++) {
      const au = Math.hypot(at[3 * j] - here[0], at[3 * j + 1] - here[1], at[3 * j + 2] - here[2]);
      if (j !== i && au < 0.25) close.push([au, j]);
    }
    yield;
  }
  close.sort((x, y) => x[0] - y[0]);
  let best = null;
  for (const [, j] of close.slice(0, 40)) {
    const path = new Path(B, j),
      p = path.at(d),
      au = Math.hypot(p[0] - here[0], p[1] - here[1], p[2] - here[2]);
    if (!best || au < best.au) best = { i: j, path, au };
    yield;
  }
  return best;
}
const PORTION = 8000;

// Names and numbers that fit what someone types, best first: the whole name, its beginning, a later word. Larger ones first.
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase().trim(); // prettier-ignore
export function findAsteroids(B, text, most = 8) {
  const q = plain(text).replace(/^asteroid\s+(?=\d)|^\((?=\d)/, '').replace(/^(\d+)\).*$/, '$1'); // prettier-ignore
  if (!q) return [];
  if (/^\d+$/.test(q)) {
    const i = B.number.indexOf(+q);
    return i < 0 ? [] : [i];
  }
  B.plain ||= B.name.map(plain);
  const out = [[], [], []];
  for (let i = 0; i < B.count; i++) {
    const n = B.plain[i];
    if (n) out[n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 3]?.push(i);
  }
  return out.flatMap((list) => list.sort((x, y) => B.H[x] - B.H[y])).slice(0, most);
}

// Main groups of composition, from the two systems of spectral types that JPL lists (Bus, then Tholen).
export function typeOf(bus, tholen) {
  const t = (tholen || '').replace(/[^A-Z]/g, '');
  if (/^[EMP]$/.test(t) && (!bus || /^X/.test(bus))) return TYPES.indexOf(t); // Tholen told these three apart by their albedo
  const s = bus || t;
  if (!s) return 0;
  if (/^C[BGHV]?h?$/i.test(s) || /^[FG]$/.test(s)) return TYPES.indexOf('C');
  if (/^S/.test(s) || s === 'K' || s === 'L') return TYPES.indexOf('S');
  if (/^X/.test(s)) return TYPES.indexOf('X');
  const k = TYPES.indexOf(s[0]);
  return k > 0 && s.length === 1 ? k : TYPES.length - 1;
}
