/* =====================================================================
   THE STOPS OF THE TOUR
   text: at most about 25 words. seconds: how long the stop lasts, flight included.
   plan: works out where to be: { days, b, dir, dist }, or only { days } for the whole system. The player in
   tour.js flies there. It may move the clock while it looks for a good moment.
   cut: brings the view itself instead, through black.
   All of it is the real thing: positions of these days, and Voyager's real path.
   ===================================================================== */
import * as THREE from 'three';
import { nightAt, skyAt } from '../astro/ground.js';
import { DAY_MS, DEG, J2000_MS, wrapDeg } from '../core/constants.js';
import { app, bodies, byId, state } from '../core/state.js';
import { EVENTS } from '../data/events.js';
import { currentNoon } from '../ground/card.js';
import { cityOfClock } from '../ground/guess.js';
import { placeAt } from '../ground/places.js';
import { ground } from '../ground/scenery.js';
import { borrowPlace, mySky, ownPlace } from '../ground/state.js';
import { enterSky, readySky } from '../ground/view.js';
import { camera } from '../render/renderer.js';
import { playEvent, setScaleNow, throughBlack } from './events.js';
import { setPlaying, setReverse, setSpeed } from './panels.js';
import { setScaleMode } from '../view/camera.js';
import { above, moveClock, showSystem } from '../view/snapshot.js';
import { updateSystem } from '../view/update.js';

const today = () => (Date.now() - J2000_MS) / DAY_MS;
const UP = new THREE.Vector3(0, 1, 0);
const sunward = (b) => app.sun.pos.clone().sub(b.pos).normalize();
// A narrow screen has to stand further back to fit the same thing in.
const fit = (width = 1) => Math.max(1, width / camera.aspect);

// Looks at b from the side, so that part of its night shows, with its moon next to it.
// phase: how far to the side of the Sun to stand. Returns the best direction, and how good it is.
function withMoon(b, moon, dist, phase) {
  const sun = sunward(b),
    high = Math.tan((camera.fov / 2) * DEG),
    size = b.R / Math.sqrt(dist * dist - b.R * b.R) / high, // half the height of the picture is 1
    beside = Math.min(1.7 * size, 0.75 * camera.aspect); // where the moon looks best
  // In the squeezed view other worlds can loom large behind. Better without them, or they pass for its moons.
  const others = bodies.filter((o) => o !== b && o !== moon && o.kind !== 'star');
  let best = { score: -Infinity };
  for (const lift of [0.22, 0.4, 0.65, -0.3])
    for (let turn = -phase - 25; turn <= phase + 25; turn += 5) {
      const dir = sun
          .clone()
          .applyAxisAngle(UP, turn * DEG)
          .addScaledVector(UP, lift)
          .normalize(),
        right = UP.clone().cross(dir).normalize(),
        up = dir.clone().cross(right);
      // Where another world is in the picture, and how large.
      const see = (o) => {
        const v = o.pos.clone().sub(b.pos),
          deep = (dist - v.dot(dir)) * high;
        return { x: v.dot(right) / deep, y: v.dot(up) / deep, r: o.R / deep, ahead: deep > 0 };
      };
      const m = see(moon),
        apart = Math.hypot(m.x, m.y),
        good = m.ahead && apart > size + m.r + 0.04 && Math.abs(m.x) + m.r < camera.aspect && m.y > -0.3 && m.y < 0.75;
      let score = -30 * Math.abs(apart - beside) - Math.abs(Math.abs(turn) - phase) / 3 - 12 * Math.abs(lift - 0.22);
      if (!good) score -= 100;
      if (score < best.score) continue;
      for (const o of others) {
        const p = see(o);
        if (p.ahead && p.r > 0.015 && Math.abs(p.x) < camera.aspect && Math.abs(p.y) < 1 && Math.hypot(p.x, p.y) > size)
          score -= 15;
      }
      if (score > best.score) best = { score, dir };
    }
  return best;
}
// How well a spot on b faces the camera in full daylight, from 0 to 1.
function shows(b, lat, lon, dir) {
  const spot = above(b, [lat, lon, 0]).dir;
  return Math.max(0, Math.min(1.6 * spot.dot(dir), 2 * spot.dot(sunward(b)), 1));
}
// The moment within the next so many days that scores best.
function pickMoment(days, step, score) {
  const from = today();
  let best = { score: -Infinity };
  for (let t = from; t < from + days; t += step) {
    updateSystem(t);
    const s = score();
    if (s.score > best.score) best = { ...s, days: t };
  }
  return best;
}
const canyon = () => [-9, -72, 1900 * Math.min(2, fit())]; // over the middle of Valles Marineris on Mars
const RED_SPOT = [-21, 38]; // on the map of Jupiter this page uses

// Tonight's sky needs the star names and a city, and both take a moment to load.
let ready = null,
  guest = null; // the city shown to a visitor who has not picked one
export function prepareSky() {
  ready ||= Promise.all([readySky(), cityOfClock(Intl.DateTimeFormat().resolvedOptions().timeZone)])
    .then(async ([, near]) => ({ ...(near || (await placeAt(-1.28, 36.82))), guessed: !!near }))
    .catch(() => (ready = null));
  return ready;
}

// The part of the sky with the brightest stars and planets not too high above the ground.
function finestSide() {
  const lights = ground.tags.filter((t) => t.mag !== undefined).map((t) => ({ ...where(t.dir), worth: 2.5 - t.mag }));
  for (const id of ['moon', 'venus', 'jupiter', 'saturn', 'mars'])
    lights.push({ ...skyAt(id, mySky.place, state.days), worth: 3 });
  let best = 0,
    most = -1;
  for (let az = 0; az < 360; az += 10) {
    let sum = 0;
    for (const s of lights)
      if (s.alt > 3 && s.alt < 42) sum += Math.max(0, s.worth) * Math.max(0, 1 - Math.abs(wrapDeg(s.az - az)) / 45);
    if (sum > most) [best, most] = [az, sum];
  }
  return best;
}
const where = (dir) => ({
  alt: Math.asin(dir.dot(mySky.up)) / DEG,
  az: Math.atan2(dir.dot(mySky.east), dir.dot(mySky.north)) / DEG,
});

export const STOPS = [
  {
    text: () =>
      'This is the solar system today, with every planet where it really is. Sizes and distances are squeezed so that it all fits.',
    seconds: 13,
    opening: true,
    speed: 4,
    plan: () => ({ days: today() }),
  },
  {
    text: () =>
      'Home, right now. Along the edge between day and night, people are watching a sunrise or a sunset at this very moment.',
    seconds: 11,
    speed: 1,
    show: { orbits: false, labels: false, craft: false },
    plan() {
      const days = today(),
        b = byId.earth;
      updateSystem(days);
      const dist = b.R * 5.4 * fit();
      return { days, b, dist, dir: withMoon(b, byId.moon, dist, 80).dir };
    },
  },
  {
    text: () =>
      `Mars. The long scar is Valles Marineris, a canyon about 4,000 km long.${state.show.detail ? ' Come close to a world like this and sharper maps load.' : ''}`,
    seconds: 13,
    speed: 0,
    flight: 4200,
    show: { orbits: false, labels: false },
    plan() {
      const b = byId.mars;
      // A morning, when the Sun stands low enough to bring out the relief.
      const { days } = pickMoment(1.1, 0.02, () => {
        const { dir } = above(b, canyon()),
          sun = sunward(b),
          morning = dir.clone().cross(sun).dot(b.frame.P) > 0;
        return { score: -Math.abs(90 - dir.angleTo(sun) / DEG - 37) - (morning ? 0 : 100) };
      });
      updateSystem(days);
      return { days, b, ...above(b, canyon()) };
    },
  },
  {
    text: () =>
      'Jupiter, heavier than all the other planets combined. The moon beside it is Io, the most volcanic world known.',
    seconds: 11,
    speed: 2,
    show: { orbits: false, labels: false, craft: false },
    plan() {
      const b = byId.jupiter,
        dist = b.R * 4.8 * fit();
      const best = pickMoment(3, 0.05, () => {
        const { score, dir } = withMoon(b, byId.io, dist, 35);
        return { score: score + 12 * shows(b, ...RED_SPOT, dir), dir };
      });
      return { ...best, b, dist };
    },
  },
  {
    text: () =>
      'Saturn. Its rings are countless pieces of ice, about 280,000 km from edge to edge, yet typically only about 10 meters thick.',
    seconds: 11,
    speed: 2,
    show: { orbits: false, labels: false, craft: false },
    plan() {
      const days = today(),
        b = byId.saturn;
      updateSystem(days);
      const { P } = b.frame,
        sun = sunward(b),
        lit = Math.sign(sun.dot(P)); // the side of the rings the Sun shines on
      const dir = sun
        .addScaledVector(P, -sun.dot(P))
        .normalize()
        .applyAxisAngle(P, 32 * DEG)
        .addScaledVector(P, lit * 0.36);
      return { days, b, dir: dir.normalize(), dist: b.R * 6 * fit(1.25) };
    },
  },
  {
    text: () =>
      'Ride along with Voyager 1 as it passes Jupiter on 5 March 1979. This is the path it really flew, sped up to one hour a second.',
    seconds: 14,
    show: { orbits: false },
    cut: (then) =>
      playEvent(
        EVENTS.find((e) => e.id === 'v1-jupiter'),
        then,
      ),
  },
  {
    text: () =>
      'Now at true scale: the dots only mark the planets. If the Sun were a basketball, Earth would be a 2 mm bead 26 meters away.',
    seconds: 14,
    speed: 4,
    show: { belt: false, kuiper: false, craft: false },
    fresh: true, // starts from the squeezed view, so that everything shrinks before your eyes
    plan: () => ({ days: today() }),
    later: [
      1800,
      (calm) => {
        if (!calm) return setScaleMode(true);
        throughBlack(() => {
          setScaleNow(1);
          showSystem([-99.9, 28.8, 5.5]);
        });
      },
    ],
  },
  {
    text: () =>
      !mySky.place
        ? 'One last thing: pick your city, and this page shows the sky above it tonight.'
        : !ground
          ? `The last stop is the sky over ${mySky.place.name}. It needs a connection the first time, so look again later.`
          : !guest
            ? `And this is your own sky tonight, over ${mySky.place.name}. Step outside and compare.`
            : `Tonight\u2019s sky over ${guest.name}${guest.guessed ? ', a guess from your clock' : ''}, away from the city lights. Pick your own city, then step outside and compare.`,
    seconds: Infinity,
    async cut(then, still) {
      const found = await prepareSky();
      if (!still()) return;
      ownPlace();
      guest = mySky.place ? null : found;
      if (!mySky.place) {
        if (!found) return then(); // no star names or towns: the words alone have to do
        borrowPlace(found);
      }
      if (!ground) return then();
      enterSky({
        days: today(),
        look() {
          const n = nightAt(mySky.place, currentNoon()),
            nightfall = n.dusk ?? (n.sunset + n.sunrise) / 2;
          if (skyAt('sun', mySky.place, state.days).alt > -12 && nightfall) moveClock(nightfall);
          setSpeed(1);
          setPlaying(true);
          setReverse(false);
          mySky.az = finestSide();
          mySky.alt = 15; // low enough to keep the ground in the picture
          if (guest) mySky.lights = 0.12;
          then();
        },
      });
    },
  },
];
