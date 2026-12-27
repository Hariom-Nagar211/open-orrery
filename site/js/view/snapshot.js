/* =====================================================================
   A VIEW AS AN OBJECT: what is on screen now, and how to get back to it
   The tour uses it to put everything back, links turn it into text (core/link-format.js).
   ===================================================================== */
import * as THREE from 'three';
import { legAt, toTDB } from '../astro/orbits.js';
import { AU_TRUE, DAY_MS, DEG, J2000_MS, geo } from '../core/constants.js';
import { $ } from '../core/format.js';
import { app, bodies, byId, state } from '../core/state.js';
import { EVENTS } from '../data/events.js';
import { STOPS } from '../data/stops.js';
import { skyWelcome } from '../ground/card.js';
import { borrowPlace, inSky, mySky, ownPlace } from '../ground/state.js';
import { enterSky, faceSomething } from '../ground/view.js';
import { DIVES } from '../data/dives.js';
import { dive, diving } from '../dive/state.js';
import { diveNow, enterDive } from '../dive/view.js';
import { stand, standing } from '../stand/state.js';
import { enterStand } from '../stand/view.js';
import { closest } from '../render/detail.js';
import { camera, controls } from '../render/renderer.js';
import { viewDistance } from '../scene/comet.js';
import { worldNamed } from '../scene/asteroid.js';
import { crafts, utcDays, whenLoaded } from '../scene/spacecraft.js';
import { cutTo, endEvent, playEvent, setScaleNow, throughBlack } from '../ui/events.js';
import { selectBody, setDateInput, setPlaying, setReverse, setSpeed, updateClock } from '../ui/panels.js';
import { cloudsLifted, liftClouds } from '../ui/places.js';
import {
  recordedSide,
  chosenSpeed,
  focusOn,
  holdGround,
  leaveGround,
  onGround,
  refLength,
  setScaleMode,
  slowedTo,
} from './camera.js';
import { notLoaded, rideDirection } from './ride.js';
import { displayRadius, updateSystem } from './update.js';

const USUAL = { ...state.show }; // read before anything has been switched
const SKY_SWITCHES = ['daylight', 'lines', 'names']; // usually all on
const LOW = 0.6; // below this height, in radii, a view belongs to a place on the ground

export const known = () => ({
  worlds: { has: (id) => !!worldNamed(id) },
  events: new Set(EVENTS.map((e) => e.id)),
  stops: new Set(STOPS.map((s) => s.id)),
  dives: new Set(DIVES.map((d) => d.id)),
});

// ---------- Now ----------
export function takeView() {
  const sky = inSky(),
    stop = standing(),
    ring = diving(),
    e = sky || stop || ring ? null : app.activeEvent,
    b = app.focus,
    show = {};
  for (const key in USUAL) if (state.show[key] !== USUAL[key]) show[key] = state.show[key];
  if (sky) for (const key of SKY_SWITCHES) if (!mySky[key]) show[key] = false;
  const v = {
    where: sky ? 'sky' : stop ? 'stand' : ring ? 'rings' : e ? null : (b?.id ?? 'system'),
    event: e?.id ?? null,
    stop: stop?.id ?? null,
    dive: ring?.id ?? null,
    at: null,
    days: state.days,
    playing: state.playing,
    speed: chosenSpeed(),
    slow: slowedTo(), // close to the ground, until you leave it
    lifted: cloudsLifted(), // the same for clouds
    dir: state.dir,
    scale: sky || stop || ring ? 0 : e && state.scaleTo === (e.scale ?? 1) ? null : state.scaleTo,
    look: null,
    over: null,
    to: null,
    sky: null,
    follow: null,
    fov: ring ? null : (app.scope?.fov ?? null),
    place: null,
    show,
  };
  if (sky) {
    v.sky = [mySky.az, mySky.alt];
    v.follow = mySky.track?.id ?? null;
  } else if (stop) {
    v.sky = stand.ride ? null : [stand.az, stand.alt]; // in the lander the view follows the flight by itself
    v.follow = stand.track?.id ?? null;
  } else if (ring) {
    v.sky = [dive.az, dive.alt];
    v.at = diveNow();
  } else if (!app.scope) {
    const unit = refLength(),
      off = camera.position.clone().sub(b ? b.pos : controls.target),
      far = off.length();
    if (b?.mesh && b.kind !== 'star' && (onGround() || far / unit - 1 < LOW)) {
      b.mesh.updateWorldMatrix(true, false);
      const p = b.mesh.worldToLocal(camera.position.clone()),
        r = p.length();
      v.over = [Math.asin(p.y / r) / DEG, Math.atan2(-p.z, p.x) / DEG, (r - 1) * b.radius];
    } else v.look = [Math.atan2(-off.z, off.x) / DEG, Math.asin(off.y / far) / DEG, far / unit];
    if (!b && controls.target.length() > 1e-3 * far) v.to = controls.target.toArray().map((x) => x / unit);
  }
  return v;
}

// ---------- And back ----------
function setSwitches(show, sky) {
  // "Sharper maps" stays as it is: it decides whether this browser talks to other servers.
  for (const key in USUAL) {
    if (key === 'detail') continue;
    state.show[key] = show[key] ?? (sky ? state.show[key] : USUAL[key]);
    const box = $('tg-' + key); // the view of the Sun has a button on its card instead
    if (box) box.checked = state.show[key];
  }
  if (sky) for (const key of SKY_SWITCHES) if (key in show) $('tg-' + key).checked = mySky[key] = show[key];
}
function setTime(v) {
  setReverse(v.dir < 0);
  setSpeed(v.speed);
  setPlaying(v.playing);
}
export function moveClock(days) {
  state.days = days;
  updateSystem(days);
  setDateInput();
  updateClock(true);
}
// The direction from a body to a point above its ground, and the distance.
export function above(b, [lat, lon, km]) {
  const c = Math.cos(lat * DEG),
    p = new THREE.Vector3(c * Math.cos(lon * DEG), Math.sin(lat * DEG), -c * Math.sin(lon * DEG));
  b.mesh.updateWorldMatrix(true, false);
  b.mesh.localToWorld(p.multiplyScalar(1 + km / b.radius)).sub(b.pos);
  const dist = p.length();
  return { dir: p.divideScalar(dist), dist };
}
const toward = ([az, alt]) =>
  new THREE.Vector3(
    Math.cos(alt * DEG) * Math.cos(az * DEG),
    Math.sin(alt * DEG),
    -Math.cos(alt * DEG) * Math.sin(az * DEG),
  );
export const OVERVIEW = new THREE.Vector3(-0.15, 0.48, 0.86).normalize();
export const overviewDistance = () => geo(220, AU_TRUE * 3.4, state.scaleT);

// A turn that is still dying down would carry on in the new view.
function holdStill() {
  controls.enableDamping = false;
  controls.update();
  controls.enableDamping = true;
}
function aim(b, v) {
  holdStill();
  const R = displayRadius(b);
  let dir, dist;
  if (v.over && b.mesh) ({ dir, dist } = above(b, v.over));
  else if (v.look) [dir, dist] = [toward(v.look), v.look[2] * R];
  else if (b.kind === 'craft') [dir, dist] = [rideDirection(b), viewDistance(b)];
  else {
    dir =
      b.kind === 'star'
        ? recordedSide()
        : app.sun.pos
            .clone()
            .sub(b.pos)
            .normalize()
            .add(new THREE.Vector3(0.3, 0.3, 0))
            .normalize();
    dist = R * b.viewFactor;
  }
  cutTo(b, dir, Math.max(dist, b.mesh ? R * (1 + closest(b, dir)) : R));
  if (!v.over || !b.mesh) return;
  holdGround(b, v.over[2] / b.radius, v.slow ?? undefined);
  // A link from the ground of a cloudy world: they come back once you leave, as for a visit.
  if (v.lifted ?? (b.veil && v.show.clouds === false)) liftClouds(b);
}
export function showSystem(look, to) {
  holdStill();
  app.focus = app.selected = null;
  for (const x of [...bodies, ...crafts]) x.navBtn?.classList.remove('active');
  $('info').classList.remove('open');
  controls.enabled = controls.enablePan = true;
  app.camAnim = null;
  controls.target.fromArray(to || [0, 0, 0]).multiplyScalar(refLength());
  camera.position
    .copy(controls.target)
    .addScaledVector(look ? toward(look) : OVERVIEW, look ? look[2] * refLength() : overviewDistance());
  app.lastRef = refLength();
}

// now: without going through black. place: borrowed for a sky view. then: called when the view is there.
export function openView(v, { now = false, place = null, then } = {}) {
  if (v.where === 'sky') {
    if (place) borrowPlace(place);
    const today = (Date.now() - J2000_MS) / DAY_MS;
    const sky = {
      days: v.days ?? today,
      look: () => {
        setSwitches(v.show, true);
        if (v.days !== null) setTime(v);
        if (v.sky) [mySky.az, mySky.alt] = v.sky;
        else faceSomething();
        if (v.follow && v.follow !== 'earth' && byId[v.follow].rock === undefined) mySky.track = byId[v.follow];
        if (v.fov) app.scope.fov = v.fov;
        then?.();
      },
    };
    if (mySky.place) enterSky(sky);
    else {
      skyWelcome();
      mySky.waiting = sky;
      if (app.saved) setScaleMode(app.saved.scale === 1); // left over from the tour
      app.saved = null;
    }
    return;
  }
  if (v.stop) {
    enterStand(v.stop, {
      days: v.days,
      look: v.sky,
      fov: v.fov,
      then: () => {
        ownPlace();
        setSwitches(v.show);
        if (v.days !== null) setTime(v);
        if (v.follow && v.follow !== standing().world && byId[v.follow].rock === undefined)
          stand.track = byId[v.follow];
        then?.();
      },
      failed: then,
    });
    return;
  }
  if (v.dive) {
    enterDive(v.dive, {
      days: v.days,
      eye: v.at && [...v.at.slice(0, 3), v.at[4]],
      lon: v.at?.[3],
      look: v.sky,
      then: () => {
        ownPlace();
        setSwitches(v.show);
        if (v.days !== null) setTime(v);
        then?.();
      },
      failed: then,
    });
    return;
  }
  if (v.event) {
    const e = EVENTS.find((x) => x.id === v.event);
    playEvent(e, () => {
      ownPlace();
      setSwitches(v.show);
      if (v.scale !== null && !app.scope) setScaleNow(v.scale);
      if (v.days !== null) {
        setTime(v);
        moveClock(v.days);
        app.eventStopped = v.days >= utcDays(e.stop); // it stopped there once already
      }
      if (app.scope) {
        if (v.fov) app.scope.fov = Math.min(v.fov, 60);
      } else if (v.look || v.over || v.scale !== null) aim(app.focus, v);
      then?.();
    });
    return;
  }
  const go = () => {
    leaveGround();
    endEvent();
    app.saved = null;
    ownPlace();
    setSwitches(v.show);
    setScaleNow(v.scale);
    setTime(v);
    moveClock(v.days ?? state.days);
    const b = worldNamed(v.where);
    if (!b) showSystem(v.look, v.to);
    else if (b.kind === 'craft' && !legAt(b.id, toTDB(state.days)))
      focusOn(b); // not flying then: goes to its best moment
    else {
      app.focus = b;
      selectBody(b);
      controls.enablePan = false;
      if (b.kind === 'craft' || b.rock !== undefined) updateSystem(state.days); // some are only placed once they are chosen
      aim(b, v);
    }
    then?.();
  };
  whenLoaded(
    [v.where],
    () => (now ? go() : throughBlack(go)),
    () => {
      notLoaded();
      then?.();
    },
  );
}
