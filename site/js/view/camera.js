/* =====================================================================
   CAMERA: focus, flights, tracking, scale changes
   ===================================================================== */
import * as THREE from 'three';
import { AU_TRUE, easeInOut, geo } from '../core/constants.js';
import { app, state } from '../core/state.js';
import { updateSkyView } from '../ground/view.js';
import { camera, controls } from '../render/renderer.js';
import { endEvent, toast } from '../ui/events.js';
import { selectBody } from '../ui/panels.js';
import { focusCraft, rideTurn } from './ride.js';
import { updateScope } from './telescope.js';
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
  app.focus = b;
  selectBody(b);
  controls.enablePan = false;
  if (!fly) return;
  const R = displayRadius(b);
  const fromDir = _v.copy(camera.position).sub(b.pos).normalize();
  let dir;
  if (b.kind === 'star') dir = fromDir.clone();
  else {
    const toSun = _v2.copy(app.sun.pos).sub(b.pos).normalize();
    dir = fromDir
      .clone()
      .multiplyScalar(0.55)
      .addScaledVector(toSun, 0.7)
      .add(new THREE.Vector3(0, 0.3, 0))
      .normalize();
  }
  startFlight(b, dir, R * b.viewFactor);
}
export function startFlight(body, dirEnd, distEnd) {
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
export function overview() {
  endEvent();
  app.focus = null;
  controls.enablePan = true;
  const far = geo(220, AU_TRUE * 3.4, state.scaleT);
  startFlight(null, new THREE.Vector3(-0.15, 0.48, 0.86), far);
}
export function updateCamera(now) {
  if (app.scope) {
    if (app.scope.sky) updateSkyView();
    else updateScope();
    return;
  }
  const ref = refLength();
  const k = app.lastRef ? ref / app.lastRef : 1;
  if (app.camAnim) {
    const a = app.camAnim;
    const t = Math.min(1, (now - a.t0) / a.dur),
      e = easeInOut(t);
    const tgtEnd = a.body ? a.body.pos : _v2.set(0, 0, 0);
    const tgt = _v.copy(a.fromTarget).lerp(tgtEnd, e);
    const distEnd = a.body ? displayRadius(a.body) * a.distFactor : geo(220, AU_TRUE * 3.4, state.scaleT);
    _q.setFromUnitVectors(a.fromDir, a.dirEnd);
    const qi = new THREE.Quaternion().slerp(_q, e);
    const dir = a.fromDir.clone().applyQuaternion(qi);
    const dist = geo(a.fromDist, distEnd, e);
    controls.target.copy(tgt);
    camera.position.copy(tgt).addScaledVector(dir, dist);
    if (t >= 1) {
      app.camAnim = null;
      controls.enabled = true;
    }
  } else if (app.focus) {
    const off = _v.copy(camera.position).sub(controls.target);
    if (k !== 1) off.multiplyScalar(k);
    const wide = planetDistScale(1);
    if (app.focus.comet && app.lastWide && wide !== app.lastWide && off.length() > 0.3)
      off.multiplyScalar(wide / app.lastWide); // keep the tail in frame while the scale changes
    app.lastWide = wide;
    if (app.focus.kind === 'craft') rideTurn(app.focus, off);
    controls.target.copy(app.focus.pos);
    camera.position.copy(app.focus.pos).add(off);
  } else if (k !== 1) {
    camera.position.multiplyScalar(k);
    controls.target.multiplyScalar(k);
  }
  app.lastRef = refLength();
  controls.minDistance = app.focus ? displayRadius(app.focus) * 1.15 : 1e-4;
  controls.maxDistance = geo(4000, 3e6, state.scaleT);
}

export function setScaleMode(trueScale) {
  const to = trueScale ? 1 : 0;
  if (state.scaleTo === to) return;
  if (app.scope) {
    toast('The telescope view always uses true scale');
    return;
  }
  if (app.saved) app.saved.scale = null; // chosen by hand during an event, so keep it afterwards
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
