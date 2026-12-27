/* =====================================================================
   CAMERA: focus, flights, tracking, scale changes
   ===================================================================== */
import * as THREE from 'three';
import { AU_TRUE, easeInOut, geo } from '../core/constants.js';
import { app, byId, state } from '../core/state.js';
import { fingers } from './gestures.js';
import { updateSkyView } from '../ground/view.js';
import { updateStandView } from '../stand/view.js';
import { updateDive } from '../dive/view.js';
import { closest } from '../render/detail.js';
import { camera, controls } from '../render/renderer.js';
import { endEvent, toast } from '../ui/events.js';
import { selectBody, setSpeed } from '../ui/panels.js';
import { fitScreen } from '../ui/sheet.js';
import { wake } from '../scene/asteroid.js';
import { focusCraft, rideTurn } from './ride.js';
import { beginJourney } from '../deep/journey.js';
import { PLANETS_VIEW, SHRUNK, SWITCH, farthest, zoomPace } from '../deep/range.js';
import { updateScope } from './telescope.js';
import { reach } from './tracks.js';
import { _q, _v, _v2, displayRadius, planetDistScale } from './update.js';

export function refLength() {
  return app.focus ? displayRadius(app.focus) : planetDistScale(1);
}

export function focusOn(b, { fly = true } = {}) {
  if (b.kind === 'craft') {
    focusCraft(b);
    return;
  }
  endEvent();
  if (b.rock !== undefined) wake(b);
  app.focus = b;
  selectBody(b);
  controls.enablePan = false;
  if (!fly) return;
  const R = displayRadius(b);
  const fromDir = _v.copy(camera.position).sub(b.pos).normalize();
  let dir;
  if (b.kind === 'star') dir = recordedSide();
  else if (b.rock !== undefined) {
    // Light from the side brings out the shape: 60° from the Sun, on the side the camera comes from.
    const toSun = _v2.copy(app.sun.pos).sub(b.pos).normalize();
    dir = fromDir
      .clone()
      .addScaledVector(toSun, -fromDir.dot(toSun))
      .add(new THREE.Vector3(0, 0.25, 0));
    dir.normalize().multiplyScalar(0.87).addScaledVector(toSun, 0.5).normalize();
  } else {
    const toSun = _v2.copy(app.sun.pos).sub(b.pos).normalize();
    dir = fromDir
      .clone()
      .multiplyScalar(0.55)
      .addScaledVector(toSun, 0.7)
      .add(new THREE.Vector3(0, 0.3, 0))
      .normalize();
  }
  startFlight(b, dir, R * b.viewFactor * fitScreen(b.rings ? 0.95 : 0.75));
}
// The spots and flares of the Sun were recorded from Earth. Seen a little from the side, so that Earth and Moon are not in the way.
export const recordedSide = () =>
  byId.earth.pos
    .clone()
    .sub(app.sun.pos)
    .setY(0)
    .normalize()
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.4)
    .add(new THREE.Vector3(0, 0.16, 0))
    .normalize();
export function startFlight(body, dirEnd, distEnd) {
  app.lastWide = 0;
  const off = camera.position.clone().sub(controls.target);
  app.camAnim = {
    t0: performance.now(),
    dur: 1800,
    body,
    fromTarget: controls.target.clone(),
    fromDir: off.clone().normalize(),
    fromDist: Math.max(off.length(), 1e-6),
    dirEnd: dirEnd.clone().normalize(),
    distEnd,
    distFactor: body ? distEnd / displayRadius(body) : null,
  };
  controls.enabled = false;
}
const far = () => geo(220, AU_TRUE * 3.4, state.scaleT) * fitScreen(0.6);
export function overview() {
  endEvent();
  app.focus = null;
  controls.enablePan = true;
  startFlight(null, new THREE.Vector3(-0.15, 0.48, 0.86), far());
}
// Close to a turning world the camera turns with the ground, so you can look around a place in peace.
// Fast time would then flicker through days and nights, so it slows down until you leave again.
const _spin = new THREE.Quaternion(),
  _turn = new THREE.Quaternion(),
  UNHURRIED = 2; // 10 minutes per second
let told = false;
let ground = null; // { body, spin, how high it still holds the camera, speed before slowing down, slowed to, during an event }
export const onGround = () => !!ground;
function followGround(b, off) {
  const height = off.length() / displayRadius(b) - 1;
  const low = b.mesh && b.kind !== 'star' && height < (ground?.body === b ? ground.reach : 0.6);
  if (!low) return leaveGround();
  b.mesh.updateWorldMatrix(true, false);
  b.mesh.getWorldQuaternion(_spin);
  if (ground?.body !== b) {
    leaveGround();
    ground = { body: b, spin: _spin.clone(), reach: 0.7, speed: null, event: !!app.activeEvent };
    slowDown(UNHURRIED);
  } else if (ground.event && !app.activeEvent) {
    ground.event = false; // the event is over, but you are still here
    slowDown(UNHURRIED);
  }
  off.applyQuaternion(_turn.copy(ground.spin).invert().premultiply(_spin));
  ground.spin.copy(_spin);
}
function slowDown(to) {
  if (state.speedIdx <= to || app.activeEvent) return;
  ground.speed ??= state.speedIdx;
  ground.slow = to;
  setSpeed(to);
  if (state.playing && !told) toast('Time slowed down while you look around');
  told ||= state.playing;
}
// The speed the visitor chose, which is not the one shown while time is slowed down.
const slowed = () => ground?.speed != null && state.speedIdx === ground.slow;
export const chosenSpeed = () => (slowed() ? ground.speed : state.speedIdx);
export const slowedTo = () => (slowed() ? ground.slow : null);
// Whoever saves or sets the speed on the way to another view calls this first.
export function leaveGround() {
  if (slowed()) setSpeed(ground.speed);
  ground = null;
}
// Visiting a place: turn with the ground at any height up to there, with time slow enough to keep the light.
export function holdGround(b, height, slow = 1) {
  if (ground?.body !== b) {
    leaveGround();
    ground = { body: b, spin: new THREE.Quaternion(), speed: null };
  }
  b.mesh.updateWorldMatrix(true, false);
  b.mesh.getWorldQuaternion(ground.spin);
  ground.reach = Math.max(0.7, height * 1.4);
  ground.event = !!app.activeEvent;
  slowDown(slow); // usually 1 minute per second
}
// Flies to a height above a place, whose direction `above` gives at any moment: the world keeps turning.
export function flyOver(b, above, height) {
  holdGround(b, height);
  startFlight(b, above(new THREE.Vector3()), displayRadius(b) * (1 + height));
  const a = app.camAnim;
  a.above = above;
  if (a.fromTarget.distanceTo(b.pos) < b.R * 0.01) {
    a.lift = 0.35 * a.fromDir.angleTo(a.dirEnd); // from place to place, rise on the way
    a.dur += 500 * a.lift;
  }
}

export function updateCamera(now) {
  if (app.scope) {
    leaveGround();
    if (app.scope.sky) updateSkyView();
    else if (app.scope.stand) updateStandView();
    else if (app.scope.dive) updateDive(now);
    else updateScope();
    return;
  }
  const ref = refLength();
  const k = app.lastRef ? ref / app.lastRef : 1;
  if (ground && ((app.camAnim && !app.camAnim.above) || app.focus !== ground.body)) leaveGround();
  if (app.camAnim) {
    const a = app.camAnim;
    const t = Math.min(1, (now - a.t0) / a.dur),
      e = (a.ease ?? easeInOut)(t);
    (a.above ?? a.toward)?.(a.dirEnd);
    const tgtEnd = a.body ? a.body.pos : _v2.set(0, 0, 0);
    const tgt = _v.copy(a.fromTarget).lerp(tgtEnd, e);
    const distEnd = a.body ? displayRadius(a.body) * a.distFactor : far();
    _q.setFromUnitVectors(a.fromDir, a.dirEnd);
    const qi = new THREE.Quaternion().slerp(_q, e);
    const dir = a.fromDir.clone().applyQuaternion(qi);
    const dist = geo(a.fromDist, distEnd, e) * (1 + (a.lift || 0) * Math.sin(Math.PI * e));
    controls.target.copy(tgt);
    camera.position.copy(tgt).addScaledVector(dir, dist);
    if (t >= 1) {
      app.camAnim = null;
      controls.enabled = true;
      if (ground) ground.body.mesh.getWorldQuaternion(ground.spin); // followed so far by the flight itself
    }
  } else if (app.focus) {
    const off = _v.copy(camera.position).sub(controls.target);
    const f = fromAfar() ?? k;
    if (f !== 1) off.multiplyScalar(f);
    const wide = planetDistScale(1);
    if (app.focus.comet && app.lastWide && wide !== app.lastWide && off.length() > 0.3)
      off.multiplyScalar(wide / app.lastWide); // keep the tail in frame while the scale changes
    app.lastWide = wide;
    if (app.focus.kind === 'craft') rideTurn(app.focus, off);
    else followGround(app.focus, off);
    controls.target.copy(app.focus.pos);
    camera.position.copy(app.focus.pos).add(off);
  } else if (k !== 1 || fromAfar() !== null) {
    const f = fromAfar() ?? k;
    camera.position.multiplyScalar(f);
    controls.target.multiplyScalar(f);
  }
  app.lastRef = refLength();
  if (app.focus && !app.camAnim) {
    // Near the ground, a drag or a scroll step has to move the camera less.
    const R = displayRadius(app.focus),
      height = Math.max(0.005, camera.position.distanceTo(controls.target) / R - 1);
    controls.minDistance = R * (1 + closest(app.focus) * reach());
    // Under a finger the ground should stay where it was touched, which takes a little less than half the speed.
    controls.rotateSpeed = Math.min(0.6, (fingers.used ? 0.14 : 0.3) * height);
    controls.zoomSpeed = (1.1 * height) / (1 + height);
  } else {
    controls.minDistance = 1e-4;
    controls.rotateSpeed = 0.6;
    controls.zoomSpeed = 1.1;
  }
  const shrinking = state.scaleTo === 0 && state.scaleAnimStart >= 0,
    dist = camera.position.distanceTo(controls.target);
  controls.maxDistance = geo(shrinking ? room : 4000, farthest(), state.scaleT);
  controls.zoomSpeed *= zoomPace(dist);
  // Zooming out past the planets leads on to the stars, which only have real distances.
  if (state.scaleAnimStart < 0) wholeSystem = false;
  // Someone who has just changed back from a view this wide stays until they zoom out further.
  if (shrinking) edge = Math.max(SWITCH, dist * 1.02);
  else if (dist < SWITCH) edge = SWITCH;
  if (state.scaleTo === 0 && !shrinking && !app.camAnim && dist >= edge) {
    beginJourney();
    setScaleMode(true);
    wholeSystem = true;
    toast('True scale from here on: every distance is real');
  }
  lastSpan = planetDistScale(30);
}
let edge = SWITCH,
  room = PLANETS_VIEW,
  wholeSystem = false,
  lastSpan = 0;
// During this change of scale the outer planets keep their place in the picture, whatever stands in its middle.
const fromAfar = () => (wholeSystem && lastSpan ? planetDistScale(30) / lastSpan : null);

export function setScaleMode(trueScale) {
  const to = trueScale ? 1 : 0;
  if (state.scaleTo === to) return;
  if (app.scope) {
    toast('The telescope view always uses true scale');
    return;
  }
  if (app.saved) app.saved.scale = null; // chosen by hand during an event, so keep it afterwards
  if (!trueScale) room = camera.position.distanceTo(controls.target) > 90 * AU_TRUE ? SHRUNK : PLANETS_VIEW;
  state.scaleFrom = state.scaleT;
  state.scaleTo = to;
  state.scaleAnimStart = performance.now();
  document.getElementById('scale-comp').classList.toggle('on', !trueScale);
  document.getElementById('scale-true').classList.toggle('on', trueScale);
  document.getElementById('st-scale').textContent = trueScale ? 'True' : 'Compressed';
}
export function updateScaleAnim(now) {
  if (state.scaleAnimStart < 0) return;
  const t = Math.min(1, (now - state.scaleAnimStart) / 2200);
  state.scaleT = state.scaleFrom + (state.scaleTo - state.scaleFrom) * easeInOut(t);
  if (t >= 1) state.scaleAnimStart = -1;
}
