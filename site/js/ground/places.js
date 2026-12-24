import { DEG, wrapDeg } from '../core/constants.js';
import { loadJSON } from '../core/files.js';

// ---------- Places (GeoNames) ----------
let PLACES = null;
const plain = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
export async function loadPlaces() {
  if (PLACES) return PLACES;
  const D = await loadJSON('places.json');
  PLACES = D.rows.split('\n').map((r) => {
    const p = r.split('|'),
      region = D.adm[p[1]],
      country = D.cc[p[2]];
    return {
      name: p[0],
      sub: region && region !== p[0] ? `${region}, ${country}` : country,
      lat: +p[3],
      lon: +p[4],
      tz: D.tz[p[5]],
      keys: [p[0], ...(p[6] ? p[6].split(',') : [])].map(plain),
      where: plain(`${region} ${country} ${p[2]}`),
    };
  });
  return PLACES;
}
const slim = (p) => ({ name: p.name, sub: p.sub, lat: p.lat, lon: p.lon, tz: p.tz });
export async function findPlaces(text) {
  const xy = text.trim().match(/^(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)$/);
  if (xy && Math.abs(xy[1]) <= 90 && Math.abs(xy[2]) <= 180) return [await placeAt(+xy[1], +xy[2])];
  const [q, ...rest] = plain(text)
      .split(',')
      .map((s) => s.trim()),
    more = rest.filter(Boolean),
    out = [[], [], [], [], []];
  if (!q) return [];
  for (const p of await loadPlaces()) {
    if (more.some((m) => !p.where.includes(m))) continue;
    const k =
      p.keys[0] === q
        ? 0
        : p.keys.includes(q)
          ? 1
          : p.keys[0].startsWith(q)
            ? 2
            : p.keys.some((x) => x.startsWith(q))
              ? 3
              : p.keys[0].includes(' ' + q)
                ? 4
                : -1;
    if (k >= 0 && out[k].length < 7) out[k].push(p);
  }
  return out.flat().slice(0, 7).map(slim); // the list is sorted by population, so big cities come first
}
// A bare coordinate borrows the time zone and name of the nearest town.
export async function placeAt(lat, lon) {
  let best = null,
    d = 1e9;
  for (const p of await loadPlaces()) {
    const x = wrapDeg(p.lon - lon) * Math.cos(lat * DEG),
      e = x * x + (p.lat - lat) ** 2;
    if (e < d) {
      d = e;
      best = p;
    }
  }
  const km = Math.sqrt(d) * 111,
    at = `${Math.abs(lat).toFixed(2)}\u00b0 ${lat < 0 ? 'S' : 'N'}, ${Math.abs(lon).toFixed(2)}\u00b0 ${lon < 0 ? 'W' : 'E'}`;
  const sea = km > 400; // open ocean or the poles: plain solar time zones
  return {
    name: km < 25 ? best.name : at,
    sub: km < 25 ? best.sub : sea ? 'Far from any town' : `Near ${best.name}, ${best.sub}`,
    lat,
    lon,
    tz: sea ? '' : best.tz,
  };
}
