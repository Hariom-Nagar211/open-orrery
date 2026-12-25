import * as THREE from 'three';
import { legAt, toTDB } from '../astro/orbits.js';
import { app, state } from '../core/state.js';
import { controls } from '../render/renderer.js';
import { tailView, viewDistance } from '../scene/comet.js';
import { updateCrafts, utcDays } from '../scene/spacecraft.js';
import { cutTo, endEvent, fmtDate, pathYears, throughBlack, toast } from '../ui/events.js';
import { selectBody, setDateInput, setSpeed } from '../ui/panels.js';
import { leaveGround, startFlight } from './camera.js';
import { updateSystem } from './update.js';

// ---------- Ride-along: the camera sits just beyond the spacecraft, with its planet (or the Sun) ahead ----------
let _rideFor = null;
const rideAnchor = (c) => (c.near ? c.near.pos : app.sun.pos);
export function rideDirection(c) {
  if (c.comet) return tailView(c);
  const u = c.pos.clone().sub(rideAnchor(c)).normalize(),
    side = new THREE.Vector3(0, 1, 0).cross(u).normalize();
  return u
    .multiplyScalar(0.96)
    .addScaledVector(side, window.innerWidth > 760 ? -0.19 : 0.02)
    .add(new THREE.Vector3(0, 0.13, 0))
    .normalize();
}
// Turn the camera with the spacecraft so the planet stays in view through a flyby.
export function rideTurn(c, off) {
  const a = c.near || app.sun,
    dir = c.pos.clone().sub(a.pos).normalize();
  const basis = (u) => {
    const s = new THREE.Vector3(0, 1, 0).cross(u).normalize();
    return [u, s, new THREE.Vector3().crossVectors(u, s)];
  };
  if (app.rideDir && _rideFor === a) {
    const o = basis(app.rideDir).map((e) => off.dot(e)),
      n = basis(dir);
    off.set(0, 0, 0);
    n.forEach((e, i) => off.addScaledVector(e, o[i]));
  }
  app.rideDir = dir;
  _rideFor = a;
}
function ride(c) {
  app.focus = c;
  selectBody(c);
  controls.enablePan = false;
  app.rideDir = null;
}
export function focusCraft(c) {
  endEvent();
  if (legAt(c.id, toTDB(state.days))) {
    updateCrafts(toTDB(state.days));
    ride(c);
    startFlight(c, rideDirection(c), viewDistance(c));
    return;
  }
  jumpToCraft(
    c,
    `${c.comet ? pathYears(c) : c.name + ' was not flying on that date'}, so time moved to ${fmtDate(utcDays(c.jump))}`,
  );
}
// Go to a good moment to watch it.
export function jumpToCraft(c, why) {
  endEvent();
  throughBlack(() => {
    leaveGround();
    state.days = utcDays(c.jump);
    setDateInput();
    updateSystem(state.days);
    ride(c);
    cutTo(c, rideDirection(c), viewDistance(c));
    if (state.speedIdx > 3) setSpeed(3);
    if (why) toast(why);
  });
}
