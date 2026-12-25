/* =====================================================================
   EARTH, DAY BY DAY: which satellites photographed it on a date, and where to get the pictures
   Global Imagery Browse Services (GIBS) of NASA: true-color pictures of the whole Earth, once a day, put together
   from the strips a satellite saw around 13:30 local time (Terra: 10:30). A picture is black where it was night all
   day or where the satellite did not look.
   ===================================================================== */
import { moonPhase, sunCovered } from '../astro/ground.js';
import { DAY_MS, J2000_MS } from '../core/constants.js';

export const BUILT_IN = 9399; // 25 September 2025, the day of maps/earth-clouds.jpg
// Best first: name in GIBS, name for people, first day, last day, and when it passes over, hour of local solar time.
const SATELLITES = [
  ['VIIRS_NOAA20', 'NOAA-20', '2018-01-05', null, 13.5],
  ['VIIRS_NOAA21', 'NOAA-21', '2023-02-10', null, 13.5],
  ['VIIRS_SNPP', 'Suomi NPP', '2015-11-24', '2026-11-02', 13.5],
  ['MODIS_Aqua', 'Aqua', '2002-07-03', null, 13.5],
  ['MODIS_Terra', 'Terra', '2000-02-24', '2026-12-02', 10.5],
];
const READY = 0.25; // days after midnight UTC until the last strips have arrived

// Days are counted so that day n is noon to noon around days = n: the calendar day in UTC.
export const dayNumber = (days) => Math.floor(days + 0.5);
export const isoDay = (n) => new Date(J2000_MS + n * DAY_MS).toISOString().slice(0, 10);
const numberOf = (iso) => Math.round((Date.parse(iso + 'T12:00Z') - J2000_MS) / DAY_MS);
const FIRST = Math.min(...SATELLITES.map((s) => numberOf(s[2])));

// The picture that shows Earth on this day, or null when there is none. The day that is still going on is not
// complete, so the last complete one shows it, and that is at most two days old.
export function pictureDay(days, now = (Date.now() - J2000_MS) / DAY_MS) {
  const day = dayNumber(days),
    complete = dayNumber(now - READY) - 1;
  if (day < FIRST || day > dayNumber(now)) return null;
  return Math.min(day, complete);
}
export function satellitesOn(day) {
  return SATELLITES.filter(([, , from, to]) => day >= numberOf(from) && (!to || day <= numberOf(to))).map(
    ([layer, name, , , hour]) => ({ layer, name, hour, gaps: layer.startsWith('MODIS') }),
  );
}
// Any part of the day's picture. box = [west, south, east, north] in degrees.
export function pictureURL(layer, day, w, h, [west, south, east, north] = [-180, -90, 180, 90]) {
  return (
    'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0' +
    `&LAYERS=${layer}_CorrectedReflectance_TrueColor&CRS=EPSG:4326&BBOX=${south},${west},${north},${east}` +
    `&WIDTH=${w}&HEIGHT=${h}&FORMAT=image/jpeg&TIME=${isoDay(day)}`
  );
}

// On the day of a solar eclipse the shadow of the Moon is in the pictures, where it was as the satellite passed. The page
// draws the shadow where it is at the moment, so it must know where the pictures have it: how much of the Sun was hidden,
// 0 to 255, on a grid of 10 degrees beginning at 180 degrees west and the south pole. null = no eclipse.
export const GRID = [36, 18];
export function moonShadow(day, hour) {
  const [w, h] = GRID,
    dark = new Uint8Array(w * h);
  if (Math.abs(((moonPhase(day).age + 180) % 360) - 180) > 14) return null; // not a new moon
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const site = { lat: y * 10 - 85, lon: x * 10 - 175 };
      // A strip is wide, so its edges were photographed up to an hour earlier or later by their own Sun.
      for (const late of [-1, -0.5, 0, 0.5, 1]) {
        const cover = sunCovered(site, day + (hour + late - 12 - site.lon / 15) / 24);
        dark[y * w + x] = Math.max(dark[y * w + x], Math.round(cover * 255));
      }
    }
  return dark.some((v) => v > 12) ? dark : null;
}
