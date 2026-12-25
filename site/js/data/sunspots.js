/* =====================================================================
   MEASURED SUNSPOTS: where every larger group was, and how big, since May 1874
   Packed by tools/data/pack-sunspots.js from the daily records of the Royal Greenwich Observatory, the US Air Force
   and NOAA. The records cover only the side of the Sun that faces Earth, so a group is known from the day it comes
   around the edge, or is born, until it leaves over the other edge or dies.
   ===================================================================== */
import { base64Bytes } from '../core/constants.js';
import { loadText } from '../core/files.js';

const LONGEST = 40; // days, more than any group in the list
let record = null;

export async function loadSunspots() {
  if (record) return record;
  const packed = base64Bytes(await loadText('sunspots.b64')),
    stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw')),
    bytes = await new Response(stream).arrayBuffer(),
    v = new DataView(bytes),
    b = new Uint8Array(bytes);
  const from = v.getFloat64(0, true),
    n = v.getUint32(8, true),
    gaps = v.getUint32(12, true),
    to = v.getFloat64(16, true),
    missing = new Set(Array.from({ length: gaps }, (_, i) => v.getInt32(24 + 4 * i, true)));
  const at = 24 + 4 * gaps,
    column = (k) => at + k * n;
  const groups = [];
  let start = 0,
    p = column(7) + Math.ceil(n / 8);
  for (let i = 0; i < n; i++) {
    start += b[column(0) + i] | (b[column(1) + i] << 8);
    const areas = [];
    for (let k = 0, level = 0; k < b[column(2) + i]; k++) {
      level = (level + b[p++]) & 255;
      areas.push(2 ** (level / 5) - 1);
    }
    groups.push({
      start: from + start / 10,
      lat: (b[column(3) + i] - 128) / 2,
      lon: (b[column(4) + i] | (b[column(5) + i] << 8)) / 2,
      slope: (b[column(6) + i] - 128) * 0.05, // degrees a day, compared with the mean rotation of the Sun
      single: !!((b[column(7) + (i >> 3)] >> (i & 7)) & 1),
      areas,
    });
  }
  return (record = { from: Math.floor(from + 0.5) - 0.5, to, missing, groups });
}

// The groups on the disk at a moment (days from 2000 January 1, 12:00 UTC): latitude and Carrington longitude in
// degrees, area in millionths of the visible half of the Sun. null = nobody knows: outside the record, or a gap in it.
export function groupsOn(days, { from, to, missing, groups }) {
  if (days < from || days > to + 0.5 || missing.has(Math.floor(days + 0.5))) return null;
  let a = 0,
    b = groups.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (groups[m].start < days - LONGEST) a = m + 1;
    else b = m;
  }
  const list = [];
  for (; a < groups.length && groups[a].start <= days + 0.5; a++) {
    const g = groups[a],
      t = days - g.start,
      end = g.areas.length - 1;
    if (t > end + 0.5) continue;
    const at = Math.min(end, Math.max(0, t)),
      i = Math.min(end, Math.floor(at)),
      area = g.areas[i] + ((g.areas[i + 1] ?? g.areas[i]) - g.areas[i]) * (at - i);
    if (area > 0) list.push({ lat: g.lat, lon: (((g.lon + g.slope * t) % 360) + 360) % 360, area, single: g.single });
  }
  return list.sort((x, y) => y.area - x.area);
}

// The last month as NOAA publishes it (https://services.swpc.noaa.gov/json/solar_regions.json), in the same form.
export async function freshSunspots(today) {
  const res = await fetch('https://services.swpc.noaa.gov/json/solar_regions.json');
  if (!res.ok) throw new Error(`sunspots: ${res.status}`);
  return readRegions(await res.json(), today);
}
export function readRegions(rows, today) {
  const regions = new Map();
  let from = Infinity,
    to = -Infinity;
  for (const r of rows) {
    const t = (Date.parse(r.observed_date) - Date.UTC(2000, 0, 1, 12)) / 864e5 + 1; // a report describes the end of its day
    if (!Number.isFinite(t)) continue;
    from = Math.min(from, t);
    to = Math.max(to, t);
    if (!(r.area > 0) || !Number.isFinite(r.latitude) || !Number.isFinite(r.carrington_longitude)) continue;
    if (!regions.has(r.region)) regions.set(r.region, []);
    regions.get(r.region).push({ ...r, t });
  }
  const groups = [...regions.values()].map((days) => {
    days.sort((a, b) => a.t - b.t);
    const start = days[0].t,
      last = days.at(-1),
      areas = Array(Math.round(last.t - start) + 1).fill(0);
    for (const d of days) areas[Math.round(d.t - start)] = d.area;
    return {
      start,
      lat: last.latitude,
      lon: last.carrington_longitude,
      slope: 0,
      single: /^[AH]/.test(last.spot_class || ''),
      areas,
    };
  });
  groups.sort((a, b) => a.start - b.start);
  return { from: from - 0.5, to: Math.min(to, today), missing: new Set(), groups };
}
