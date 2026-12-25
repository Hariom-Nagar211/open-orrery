/* =====================================================================
   PLACES ON OTHER WORLDS: coordinates and daylight, without graphics
   Latitude is planetocentric and longitude counts east from the prime meridian, as in the maps.
   A map row is the angle on the round sphere before a world is squashed, so a place is put at its
   map latitude on the unit sphere and the squashing moves ground and place together.
   ===================================================================== */
import { DEG, clamp, eqToEcl, wrapDeg } from '../core/constants.js';
import { MOON_DEFS, PLANET_DEFS } from '../data/bodies.js';
import { bodyKm, lunarOrientation, moonAxes, moonPeriod, moonVector, poleAt, toTDB } from './orbits.js';

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => {
  const r = Math.hypot(...a);
  return a.map((x) => x / r);
};
const poleVector = (ra, dec) =>
  eqToEcl([Math.cos(dec * DEG) * Math.cos(ra * DEG), Math.cos(dec * DEG) * Math.sin(ra * DEG), Math.sin(dec * DEG)]);

// Point on the unit sphere of a body's mesh: x at longitude 0, y at the north pole, longitude 90° east at −z.
export const onSphere = (lat, lon) => {
  const c = Math.cos(lat * DEG);
  return [c * Math.cos(lon * DEG), Math.sin(lat * DEG), -c * Math.sin(lon * DEG)];
};
// Where a place is on the map, as fractions from the left (180° west) and from the top (north pole).
export const onMap = (lat, lon) => [((((lon + 180) % 360) + 360) % 360) / 360, (90 - lat) / 180];
// On a squashed world, planetographic latitude follows the local vertical instead of the center.
export const planetocentric = (graphic, flattening) => Math.atan((1 - flattening) ** 2 * Math.tan(graphic * DEG)) / DEG;
export const formatSpot = (lat, lon) => {
  const east = wrapDeg(lon);
  return `${Math.abs(lat).toFixed(2)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(east).toFixed(2)}° ${east < 0 ? 'W' : 'E'}`;
};

// The place where the Sun is straight overhead.
export function underSun(id, days) {
  const d = toTDB(days),
    sun = unit(bodyKm(id, d).map((x) => -x)),
    moon = MOON_DEFS.find((m) => m.id === id);
  let toZero, toEast, north;
  if (moon && id !== 'moon') {
    const axes = moonAxes(id, d);
    [toZero, north] = [axes.X, axes.N];
    toEast = cross(north, toZero);
  } else {
    const pole = moon ? null : PLANET_DEFS.find((p) => p.id === id).pole;
    const [ra, dec, W] = moon ? lunarOrientation(d) : [...poleAt(pole, d), pole.W0 + pole.Wd * (pole.ut ? days : d)];
    north = poleVector(ra, dec);
    const node = eqToEcl([-Math.sin(ra * DEG), Math.cos(ra * DEG), 0]),
      side = cross(north, node),
      w = (W % 360) * DEG;
    toZero = node.map((x, i) => x * Math.cos(w) + side[i] * Math.sin(w));
    toEast = cross(north, toZero);
  }
  return {
    lat: Math.asin(clamp(dot(sun, north), -1, 1)) / DEG,
    lon: Math.atan2(dot(sun, toEast), dot(sun, toZero)) / DEG,
  };
}
// How high the Sun stands, in degrees above the horizon.
export function sunHeight(id, lat, lon, days) {
  const s = underSun(id, days);
  return Math.asin(clamp(dot(onSphere(lat, lon), onSphere(s.lat, s.lon)), -1, 1)) / DEG;
}
// Is the middle of a moon in the shadow of its planet?
export function inShadow(id, days) {
  const moon = MOON_DEFS.find((m) => m.id === id);
  if (!moon) return false;
  const d = toTDB(days),
    v = moonVector(id, d),
    sun = unit(bodyKm(id, d).map((x) => -x)),
    toward = dot(v, sun);
  return toward < 0 && Math.hypot(...cross(v, sun)) < PLANET_DEFS.find((p) => p.id === moon.parent).radius;
}
// From one noon to the next, in days.
export function solarDay(id) {
  const moon = MOON_DEFS.find((m) => m.id === id),
    def = PLANET_DEFS.find((p) => p.id === (moon ? moon.parent : id)),
    year = 36525 / (def.el.L[1] / 360),
    turn = moon ? moonPeriod(id) : 360 / def.pole.Wd; // negative where the world turns backward
  return Math.abs(1 / (1 / turn - 1 / year));
}
const LIT = 10, // degrees above the horizon: enough to see the ground well
  MORNING = 25;
// The next time a place is in good light: the given time itself if it already is, or null where the Sun does not
// rise within a day of that world.
export function nextLight(id, lat, lon, days) {
  const height = (t) => (inShadow(id, t) ? -90 : sunHeight(id, lat, lon, t));
  if (height(days) > LIT) return days;
  const step = solarDay(id) / 120,
    heights = Array.from({ length: 123 }, (_, k) => height(days + k * step)),
    best = Math.max(...heights);
  if (best < 3) return null;
  return days + heights.findIndex((h) => h > Math.min(MORNING, 0.7 * best)) * step;
}
// Height, in radii, from which a feature fills about half of a view that is `fov` radians tall.
export const goodHeight = (km, radius, fov) => km / radius / Math.tan(fov / 2);

// Unpacks one world from site/data/surface-names.json.
export function readNames({ kinds, places }, id) {
  return (places[id] || []).map((line) => {
    const [name, lat, lon, km, kind, origin] = line.split('|'),
      [what, style] = kinds[kind];
    return { name, lat: +lat, lon: +lon, km: +km, what, style, origin };
  });
}
