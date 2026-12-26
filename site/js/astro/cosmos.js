/* =====================================================================
   BEYOND THE SOLAR SYSTEM: distances, brightness and light travel time
   Lengths out here are parsecs (pc) or light-years (ly). Directions are ecliptic J2000, seen from the Sun.
   ===================================================================== */
import { AU_KM, C_KM_S, DEG } from '../core/constants.js';

export const PC_KM = (AU_KM * 648000) / Math.PI;
export const LY_KM = C_KM_S * 86400 * 365.25;
export const LY_PC = LY_KM / PC_KM; // parsecs in a light-year
export const SUN_MAG = 4.83; // absolute visual magnitude of the Sun

// How bright something of this absolute magnitude looks from so many parsecs away. Dust in between is left out.
export const apparent = (absolute, pc) => absolute + 5 * Math.log10(pc / 10);

// How long light needs for a distance, in the unit people would use, rounded to two digits, or three from 100 years on.
export function lightTime(km) {
  const s = km / C_KM_S,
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
