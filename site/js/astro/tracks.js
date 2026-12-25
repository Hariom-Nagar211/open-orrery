/* =====================================================================
   PATHS OF ROVERS, without graphics
   ===================================================================== */
import { DEG } from '../core/constants.js';

// One line of data/rover-tracks.json: { lat, lon, day } arrays, one entry per point. Days count from the landing.
export function readTrack({ d, when }, unit) {
  const n = d.length / 2,
    t = { lat: new Float64Array(n), lon: new Float64Array(n), day: new Float32Array(n) };
  let a = 0,
    o = 0;
  for (let i = 0; i < n; i++) {
    t.lat[i] = (a += d[2 * i]) * unit;
    t.lon[i] = (o += d[2 * i + 1]) * unit;
  }
  for (let i = 0, at = 0; i < when.length; i += 2) t.day.fill(when[i], at, (at += when[i + 1]));
  return t;
}
// How many points were reached by that day.
export function reached(track, day) {
  let lo = 0,
    hi = track.day.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track.day[mid] <= day) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
// The distance driven by that day, from pairs of day and km.
export function drivenBy(km, day) {
  let sum = 0;
  for (let i = 0; i < km.length && km[i] <= day; i += 2) sum = km[i + 1];
  return sum;
}
// Kilometers east and north of the first point: flat enough for the 25 km that rovers get.
export function onPlane(track, home, radius) {
  const k = DEG * radius,
    c = Math.cos(home.lat[0] * DEG);
  return Array.from(track.lat, (lat, i) => [(track.lon[i] - home.lon[0]) * k * c, (lat - home.lat[0]) * k]);
}
