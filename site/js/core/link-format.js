/* =====================================================================
   LINKS: a view as short, readable text in the address, and back
     #1/mars?t=2027-02-19T12:00:00Z&view=-32.4,18,3.9&speed=1h
     #1/mars?t=…&over=-13.9,-59.2,820     near the ground: latitude, longitude, height in km
     #1/system?t=…   #1/event/eclipse-2027?t=…   #1/sky?t=…&look=212,30&fov=62
     #1/stand/shorty?t=…&look=212,10&fov=62     at a stop on the Moon or Mars
     #1/rings/a?t=…&at=4.1,-20,9,212.5&look=48,-13     among the pieces of Saturn's rings
   The 1 is the version: old links must keep working, so a change of meaning needs a 2.
   A link can come from anyone. Whatever does not make sense is left out, nothing here throws,
   and the only words that get through are names from the lists the caller passes in.
   ===================================================================== */
import { DAY_MS, J2000_MS, clamp, wrapDeg } from './constants.js';

// In the order of SPEEDS in state.js.
export const SPEED_NAMES = ['real', '1min', '10min', '1h', '6h', '1d', '1w', '1mo', '3mo', '1y', '5y'];
const USUAL_SPEED = 5;
// Switches, by their name in a link. "Sharper maps" is missing on purpose: whether this browser may ask
// other servers for maps is for the person using it to decide, not for a link.
const SWITCHES = {
  orbits: 'orbits',
  labels: 'labels',
  tilt: 'axes',
  asteroids: 'belt',
  kuiper: 'kuiper',
  milkyway: 'sky',
  clouds: 'clouds',
  spacecraft: 'craft',
  daylight: 'daylight',
  lines: 'lines',
  names: 'names',
  places: 'places',
  eyes: 'eyes',
};
const LONGEST = 1000;

/* A view:
   { where: 'system' | 'sky' | 'stand' | 'rings' | id of a body or spacecraft, or null while an event runs; event: id or null,
     stop: id ('stand' only), dive: id ('rings' only),
     at: [away from Saturn, ahead, north] in meters, degrees along the ring, 1 if north is up or -1 ('rings' only)
     days, playing, speed, dir,
     scale: 0 | 1, or null for the one the event brings,
     look: [azimuth, altitude, distance] of the camera seen from the body: ecliptic degrees, then body radii (AU for 'system')
     over: [latitude, longitude, km above the ground], instead of look, close to a world
     to: [x, y, z] in AU, the point the camera circles, if that is not the Sun ('system' only)
     sky: [azimuth, altitude] and follow: id of a body ('sky' and 'stand' only; 'rings' has the first)
     fov: degrees, for the sky and telescope views
     place: [latitude, longitude] ('sky' only, and only when the visitor asked for it)
     show: { switch: true or false }, only those that differ from the usual } */
export function encodeLink(v) {
  const q = [];
  const put = (key, ...values) => q.push(`${key}=${values.join(',')}`);
  if (Number.isFinite(v.days)) {
    const t = new Date(Math.round((J2000_MS + v.days * DAY_MS) / 1000) * 1000);
    if (!isNaN(t)) put('t', t.toISOString().replace('.000', ''));
  }
  if (v.place) put('place', ...v.place.map((x) => round(x, 2)));
  if (v.over) put('over', round(v.over[0], 3), round(v.over[1], 3), short(v.over[2], 4));
  else if (v.look) put('view', round(v.look[0], 2), round(v.look[1], 2), short(v.look[2], 6));
  if (v.to) put('to', ...v.to.map((x) => short(x, 9)));
  if (v.at) put('at', ...v.at.map((x) => round(x, 3)));
  if (v.sky) put('look', round(v.sky[0], 2), round(v.sky[1], 2));
  if (v.follow) put('follow', v.follow);
  if (v.fov) put('fov', short(v.fov, 4));
  if (v.scale === 1) put('scale', 'true');
  else if (v.scale === 0 && v.event) put('scale', 'viewable');
  if (v.speed !== USUAL_SPEED || v.dir < 0) put('speed', (v.dir < 0 ? '-' : '') + SPEED_NAMES[v.speed]);
  if (!v.playing) q.push('paused');
  for (const [key, on] of [
    ['on', true],
    ['off', false],
  ]) {
    const names = Object.keys(SWITCHES).filter((n) => v.show?.[SWITCHES[n]] === on);
    if (names.length) put(key, ...names);
  }
  return `#1/${v.event ? `event/${v.event}` : v.stop ? `stand/${v.stop}` : v.dive ? `rings/${v.dive}` : v.where}${q.length ? '?' + q.join('&') : ''}`;
}

// known: { worlds, events, stops }, Sets of ids. Returns a view, or null if the text is not a link to one.
// A link without a date, a camera or a scale gives null there: whoever opens it picks something sensible.
export function decodeLink(text, known) {
  const m =
    typeof text === 'string' &&
    text.length <= LONGEST &&
    text.match(/^#1\/(?:(event|stand|rings)\/)?([\w-]+)(?:\?(.*))?$/);
  if (!m) return null;
  const [, kind, id, rest] = m,
    isEvent = kind === 'event',
    isStop = kind === 'stand',
    isDive = kind === 'rings';
  if (isEvent && !known.events.has(id)) return null;
  if (isStop && !known.stops.has(id)) return null;
  if (isDive && !known.dives?.has(id)) return null;
  if (!kind && id !== 'system' && id !== 'sky' && !known.worlds.has(id)) return null;

  const q = new Map();
  for (const part of (rest || '').split('&')) {
    const [key, value = ''] = part.split(/=(.*)/s);
    if (!q.has(key)) q.set(key, plain(value));
  }
  const numbers = (key, count) => {
    const list = (q.get(key) ?? '').split(',');
    return list.length === count && list.every((x) => /^-?\d{1,21}(\.\d{1,15})?(e-?\d{1,2})?$/.test(x))
      ? list.map(Number)
      : null;
  };

  const v = {
    where: isEvent ? null : isStop ? 'stand' : isDive ? 'rings' : id,
    event: isEvent ? id : null,
    stop: isStop ? id : null,
    dive: isDive ? id : null,
    at: null,
    days: when(q.get('t')),
    playing: !q.has('paused'),
    speed: USUAL_SPEED,
    dir: 1,
    scale: { true: 1, viewable: 0 }[q.get('scale')] ?? (isEvent ? null : 0),
    look: null,
    over: null,
    to: null,
    sky: null,
    follow: null,
    fov: null,
    place: null,
    show: {},
  };
  const speed = (q.get('speed') ?? '').match(/^(-?)(\w+)$/);
  if (speed && SPEED_NAMES.includes(speed[2])) {
    v.speed = SPEED_NAMES.indexOf(speed[2]);
    v.dir = speed[1] ? -1 : 1;
  }
  const fov = numbers('fov', 1);
  if (fov) v.fov = clamp(fov[0], 0.004, 100);
  for (const [key, on] of [
    ['on', true],
    ['off', false],
  ])
    for (const name of (q.get(key) ?? '').split(',')) if (Object.hasOwn(SWITCHES, name)) v.show[SWITCHES[name]] = on;

  if (isDive) {
    const look = numbers('look', 2),
      at = numbers('at', 5);
    if (look) v.sky = [turn(look[0]), clamp(look[1], -89.4, 89.4)];
    if (at)
      v.at = [
        ...at.slice(0, 2).map((x) => clamp(x, -100, 100)),
        clamp(at[2], -400, 400),
        turn(at[3]),
        at[4] < 0 ? -1 : 1,
      ];
    return v;
  }
  if (isStop || (id === 'sky' && !kind)) {
    const look = numbers('look', 2),
      place = numbers('place', 2);
    if (look) v.sky = [turn(look[0]), clamp(look[1], isStop ? -35 : -20, 89.4)];
    if (known.worlds.has(q.get('follow'))) v.follow = q.get('follow');
    if (!isStop && place && Math.abs(place[0]) <= 90 && Math.abs(place[1]) <= 180) v.place = place;
    return v;
  }
  const look = numbers('view', 3),
    over = numbers('over', 3),
    to = numbers('to', 3);
  if (over && over[2] >= 0) v.over = [clamp(over[0], -90, 90), half(over[1]), Math.min(over[2], 1e6)];
  else if (look && look[2] > 0) v.look = [half(look[0]), clamp(look[1], -90, 90), clamp(look[2], 1e-7, 1e25)];
  if (to && id === 'system') v.to = to.map((x) => clamp(x, -1e4, 1e4));
  return v;
}

const round = (x, digits) => String(+x.toFixed(digits) || 0); // || 0 turns -0 into 0
const short = (x, digits) => String(+x.toPrecision(digits) || 0).replace('e+', 'e'); // in a link + means a space
const half = (x) => (Math.abs(x) <= 180 ? x : wrapDeg(x)); // as written, without rounding errors
const turn = (x) => ((x % 360) + 360) % 360;
function plain(s) {
  try {
    return decodeURIComponent(s); // some apps escape commas and colons when they pass a link on
  } catch {
    return s;
  }
}
function when(s) {
  if (!/^(\d{4}|[+-]\d{6})-\d\d-\d\d(T\d\d:\d\d(:\d\d)?Z)?$/.test(s ?? '')) return null;
  const days = (Date.parse(s) - J2000_MS) / DAY_MS;
  return Number.isFinite(days) ? days : null;
}
