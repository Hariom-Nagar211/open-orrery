/* =====================================================================
   BEYOND THE SOLAR SYSTEM: distances, brightness and light travel time
   Lengths out here are parsecs (pc) or light-years (ly). Directions are ecliptic J2000, seen from the Sun.
   ===================================================================== */
import { AU_KM, C_KM_S, DEG, eqToEcl } from '../core/constants.js';

export const PC_KM = (AU_KM * 648000) / Math.PI;
export const LY_KM = C_KM_S * 86400 * 365.25;
export const LY_PC = LY_KM / PC_KM; // parsecs in a light-year
export const SUN_MAG = 4.83; // absolute visual magnitude of the Sun

// How bright something of this absolute magnitude looks from so many parsecs away. Dust in between is left out.
export const apparent = (absolute, pc) => absolute + 5 * Math.log10(pc / 10);

// ---------- The expanding universe ----------
// Far out, a distance alone is not enough: while light was on its way, space went on stretching. Distances here are those
// of today ("comoving", in Mpc), the light travel time is a different number. For a flat universe with the values of
// Planck 2018 (results VI, Table 2, last column); the share of radiation follows from the temperature of the oldest light.
const HUBBLE = 67.66, // km/s per Mpc
  MATTER = 0.3111,
  RADIATION = 4.18e-5 / (HUBBLE / 100) ** 2,
  DARK = 1 - MATTER - RADIATION;
const STEP = 0.002, // in ln(1 + redshift)
  STEPS = 10000;
const MPC_LY = 1e6 / LY_PC;
let table = null; // [distances in Mpc, light travel times in years] for each step
function history() {
  if (table) return table;
  const far = new Float64Array(STEPS + 1),
    ago = new Float64Array(STEPS + 1);
  for (let i = 0; i < STEPS; i++) {
    const a = Math.exp(-(i + 0.5) * STEP), // size of the universe then, compared with today
      dMpc = ((C_KM_S / HUBBLE) * STEP) / a / Math.sqrt(MATTER / a ** 3 + RADIATION / a ** 4 + DARK);
    far[i + 1] = far[i] + dMpc;
    ago[i + 1] = ago[i] + dMpc * a * MPC_LY;
  }
  return (table = [far, ago]);
}
// The step at which the distance is reached, with its fraction, or Infinity beyond the horizon.
function stepAt(mpc) {
  const [far] = history();
  if (mpc >= far[STEPS]) return Infinity;
  let lo = 0,
    hi = STEPS;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (far[mid] <= mpc) lo = mid;
    else hi = mid;
  }
  return lo + (mpc - far[lo]) / (far[hi] - far[lo]);
}
const between = (list, step) => {
  const i = Math.min(Math.floor(step), STEPS - 1);
  return list[i] + (list[i + 1] - list[i]) * (step - i);
};
// How far away something with this redshift is today, in Mpc.
export const comoving = (z) => between(history()[0], Math.min(Math.log1p(z) / STEP, STEPS));
export const redshiftAt = (mpc) => Math.expm1(stepAt(mpc) * STEP);
// How long its light was on the way, in years. Infinity: no light from there has had the time to arrive.
export function lookback(mpc) {
  const step = stepAt(mpc);
  return step === Infinity ? Infinity : between(history()[1], step);
}
// Where the oldest light comes from: redshift 1089.80, Planck 2018.
export const OLDEST_LIGHT = comoving(1089.8);
const STRETCHED = 10; // Mpc: below this, the stretching changes the time by about a thousandth

// How long light needs for a distance, in the unit people would use, rounded to two digits, or three from 100 years on.
export function lightTime(km) {
  const mpc = km / PC_KM / 1e6,
    s = mpc > STRETCHED ? lookback(mpc) * 365.25 * 86400 : km / C_KM_S,
    two = (x) => Number(x.toPrecision(2));
  for (const [unit, seconds, until] of [
    ['second', 1, 60],
    ['minute', 60, 3600],
    ['hour', 3600, 2 * 86400],
    ['day', 86400, 365.25 * 86400],
  ])
    if (s < until) return { value: two(s / seconds), unit };
  const years = s / (365.25 * 86400);
  return { value: years < 99.5 ? two(years) : Number(years.toPrecision(3)), unit: 'year' };
}

// A number as people say it: 75,000, 2.5 million, 13.8 billion.
export function amount(x) {
  for (const [size, word] of [
    [1e9, 'billion'],
    [1e6, 'million'],
  ])
    if (Number(x.toPrecision(3)) >= size) return `${Number((x / size).toPrecision(3))} ${word}`;
  return x.toLocaleString('en-US');
}

// The star file: for N stars, first all longitudes (uint16, 0 to 360°), then all latitudes (int16, ±90°), distances
// (uint16, logarithmic: 1 to 10,000 pc), absolute magnitudes (int16, thousandths) and B−V colors (int8, fiftieths).
// First those within 15 pc, then the others, each sorted by brightness as seen from home. Little-endian. Written by tools/data/pack-stars.js.
const LOG_STEP = 65535 / 4;
export function packStars(list) {
  const N = list.length,
    out = new DataView(new ArrayBuffer(9 * N));
  list.forEach(({ dir, pc, mag, bv }, i) => {
    const lon = Math.atan2(dir[1], dir[0]) / (360 * DEG),
      lat = Math.asin(dir[2] / Math.hypot(...dir)) / (90 * DEG);
    out.setUint16(2 * i, Math.round((lon + 1) * 65536) % 65536, true);
    out.setInt16(2 * N + 2 * i, Math.round(lat * 32767), true);
    out.setUint16(4 * N + 2 * i, Math.round(Math.log10(pc) * LOG_STEP), true);
    out.setInt16(6 * N + 2 * i, Math.round(mag * 1000), true);
    out.setInt8(8 * N + i, Math.max(-128, Math.min(127, Math.round(bv * 50))));
  });
  return new Uint8Array(out.buffer);
}
export function unpackStars(bytes) {
  const count = bytes.length / 9,
    data = new DataView(bytes.buffer, bytes.byteOffset, bytes.length),
    pos = new Float32Array(3 * count), // parsecs
    mag = new Float32Array(count),
    bv = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const lon = (data.getUint16(2 * i, true) / 65536) * 360 * DEG,
      lat = (data.getInt16(2 * (count + i), true) / 32767) * 90 * DEG,
      pc = 10 ** (data.getUint16(2 * (2 * count + i), true) / LOG_STEP);
    pos.set([pc * Math.cos(lat) * Math.cos(lon), pc * Math.cos(lat) * Math.sin(lon), pc * Math.sin(lat)], 3 * i);
    mag[i] = data.getInt16(2 * (3 * count + i), true) / 1000;
    bv[i] = data.getInt8(8 * count + i) / 50;
  }
  return { count, pos, mag, bv };
}

// How a disk lies in space, from the turn of its long axis (degrees from north through east) and its tilt (0: seen from
// above). Unit vectors: normal to the disk, and along the long axis. One thing such measurements leave open is which
// side is nearer. Here it is always the one 90° before the long axis, which is right for Andromeda.
export function posture({ ra, dec, turn, tilt }) {
  const a = ra * DEG,
    d = dec * DEG,
    t = turn * DEG,
    i = tilt * DEG,
    out = [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)],
    north = [-Math.sin(d) * Math.cos(a), -Math.sin(d) * Math.sin(a), Math.cos(d)],
    east = [-Math.sin(a), Math.cos(a), 0],
    along = north.map((n, k) => n * Math.cos(t) + east[k] * Math.sin(t)),
    across = north.map((n, k) => east[k] * Math.cos(t) - n * Math.sin(t));
  return { normal: eqToEcl(across.map((x, k) => x * Math.sin(i) - out[k] * Math.cos(i))), along: eqToEcl(along) };
}

// The galaxy file: the number of galaxies in each of its parts, after how many parts there are (uint32 each). Then, for
// all of them, longitudes and latitudes like those of the stars and distances (uint16, logarithmic: 0.1 to 10,000 Mpc).
// Last, for the first part only, radii in
// quarters of a kiloparsec (uint8). The galaxies of a part are in random order, so its first half shows the same picture, thinner. Written by tools/data/pack-galaxies.js.
const FAR_STEP = 65535 / 5;
export function packGalaxies(parts) {
  const all = parts.flat(),
    N = all.length,
    head = 4 + 4 * parts.length,
    out = new DataView(new ArrayBuffer(head + 6 * N + parts[0].length));
  out.setUint32(0, parts.length, true);
  parts.forEach((p, i) => out.setUint32(4 + 4 * i, p.length, true));
  all.forEach(({ lon, lat, mpc }, i) => {
    out.setUint16(head + 2 * i, Math.round((lon / 360 + 1) * 65536) % 65536, true);
    out.setInt16(head + 2 * (N + i), Math.round((lat / 90) * 32767), true);
    out.setUint16(head + 2 * (2 * N + i), Math.round((Math.log10(mpc) + 1) * FAR_STEP), true);
  });
  parts[0].forEach(({ kpc = 0 }, i) => out.setUint8(head + 6 * N + i, Math.min(255, Math.max(1, Math.round(4 * kpc)))));
  return new Uint8Array(out.buffer);
}
// Positions in Mpc for each part, those of the first with their radii in kpc as `sizes`. half: only the first half of each. Pauses now and then, for work in slices.
export function* unpacking(bytes, half = false) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.length),
    parts = data.getUint32(0, true),
    head = 4 + 4 * parts,
    N = (bytes.length - head - data.getUint32(4, true)) / 6,
    out = [];
  let start = 0;
  for (let p = 0; p < parts; p++) {
    const count = data.getUint32(4 + 4 * p, true),
      pos = new Float32Array(3 * (half ? Math.ceil(count / 2) : count));
    for (let k = 0, i = start; k < pos.length; k += 3, i++) {
      if (k % 6000 === 0) yield;
      const lon = (data.getUint16(head + 2 * i, true) / 65536) * 360 * DEG,
        lat = (data.getInt16(head + 2 * (N + i), true) / 32767) * 90 * DEG,
        mpc = 10 ** (data.getUint16(head + 2 * (2 * N + i), true) / FAR_STEP - 1);
      pos[k] = mpc * Math.cos(lat) * Math.cos(lon);
      pos[k + 1] = mpc * Math.cos(lat) * Math.sin(lon);
      pos[k + 2] = mpc * Math.sin(lat);
    }
    out.push(pos);
    start += count;
  }
  out[0].sizes = Float32Array.from({ length: out[0].length / 3 }, (_, i) => data.getUint8(head + 6 * N + i) / 4);
  return out;
}
export function unpackGalaxies(bytes) {
  const work = unpacking(bytes);
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
  }
}
