/* =====================================================================
   FLARES OF THE SUN: every stronger one since September 1975, as satellites of NOAA recorded it
   Packed by tools/data/pack-flares.js. Strength is the X-ray light at Earth: class C from 0.000001 W/m², M ten times and
   X a hundred times as much.
   ===================================================================== */
import { DEG, base64Bytes, eqToEcl } from '../core/constants.js';
import { loadText } from '../core/files.js';
import { PLANET_DEFS } from '../data/bodies.js';
import { heliocentric } from './orbits.js';

const EARTH = PLANET_DEFS.find((p) => p.id === 'earth').el;
// The Carrington longitude in the middle of the Sun's disk as seen from Earth, degrees.
export function facingEarth(days) {
  const e = heliocentric('earth', EARTH, days),
    a = 286.13 * DEG,
    b = 63.87 * DEG,
    P = eqToEcl([Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)]),
    Q = eqToEcl([-Math.sin(a), Math.cos(a), 0]),
    R = [P[1] * Q[2] - P[2] * Q[1], P[2] * Q[0] - P[0] * Q[2], P[0] * Q[1] - P[1] * Q[0]],
    dot = (v) => v[0] * e.x + v[1] * e.y + v[2] * e.z,
    lon = Math.atan2(dot(R), dot(Q)) / DEG - (84.176 + 14.1844 * days);
  return ((lon % 360) + 360) % 360;
}
export const className = (watts) => {
  const [letter, one] =
    watts >= 1e-4 ? ['X', 1e-4] : watts >= 1e-5 ? ['M', 1e-5] : watts >= 1e-6 ? ['C', 1e-6] : ['B', 1e-7];
  const v = watts / one;
  return letter + (v >= 9.95 ? Math.round(v) : v.toFixed(1));
};

export function unpackFlares(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    n = v.getUint32(0, true),
    from = v.getInt32(4, true),
    to = v.getInt32(8, true),
    c = (k, i) => bytes[12 + k * n + i],
    list = [];
  let t = from * 1440;
  for (let i = 0; i < n; i++) {
    t += c(0, i) + (c(1, i) << 8) + (c(2, i) << 16);
    const peak = t / 1440,
      placed = c(6, i) !== 255;
    list.push({
      start: peak - c(3, i) / 1440,
      peak,
      end: peak + c(4, i) / 1440,
      watts: 10 ** (c(5, i) / 64 - 6),
      lat: placed ? c(6, i) - 100 : null,
      lon: placed ? c(7, i) + (c(8, i) << 8) : null,
    });
  }
  return { from, to, list };
}
let loading = null;
export function loadFlares() {
  loading ??= (async () => {
    const stream = new Blob([base64Bytes(await loadText('flares.b64'))])
      .stream()
      .pipeThrough(new DecompressionStream('deflate-raw'));
    return unpackFlares(new Uint8Array(await new Response(stream).arrayBuffer()));
  })().catch((err) => {
    loading = null;
    throw err;
  });
  return loading;
}
// The last seven days as NOAA publishes them, without places.
export async function freshFlares() {
  const res = await fetch('https://services.swpc.noaa.gov/json/goes/primary/xray-flares-7-day.json');
  if (!res.ok) throw new Error(`flares: ${res.status}`);
  return readFlares(await res.json());
}
export function readFlares(rows) {
  const day = (s) => Date.parse(s) / 864e5 - 10957.5;
  return rows
    .filter((r) => r.max_time && r.max_xrlong >= 1e-6)
    .map((r) => ({
      start: day(r.begin_time),
      peak: day(r.max_time),
      end: day(r.end_time || r.max_time),
      watts: r.max_xrlong,
      lat: null,
      lon: null,
    }))
    .sort((a, b) => a.peak - b.peak);
}
// The place in the list of the first flare that peaked after this day.
export function after(list, days) {
  let a = 0,
    b = list.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (list[m].peak <= days) a = m + 1;
    else b = m;
  }
  return a;
}
// How bright a flare is at a moment, 0 to 1 of its peak: a quick rise and a slow decline.
export function lightOf(f, days) {
  if (days < f.start || days > f.end + 4 * (f.end - f.peak) + 0.01) return 0;
  if (days < f.peak) return ((days - f.start) / (f.peak - f.start || 1)) ** 2;
  return Math.exp((-(days - f.peak) / Math.max(f.end - f.peak, 0.002)) * 0.7); // the end is noted at half the peak
}
