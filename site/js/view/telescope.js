import * as THREE from 'three';
import { bodyKm } from '../astro/orbits.js';
import { C_KM_S, DEG, KM_TRUE, clamp, eclToThree } from '../core/constants.js';
import { $ } from '../core/format.js';
import { app, bodies, byId } from '../core/state.js';
import { inSky, mySky } from '../ground/state.js';
import { quitSky } from '../ground/view.js';
import { camera, controls, renderer } from '../render/renderer.js';
import { vlen, vsub } from '../scene/spacecraft.js';
import { _v, _v2 } from './update.js';

// ---------- Telescope view ----------
export function enterScope(s) {
  app.scope = { hide: ['earth'], ...s, fov: s.fov };
  app.focus = null;
  app.selected = null;
  controls.enabled = false;
  document.body.classList.add('scoped');
  $('scope-text').textContent =
    s.from === 'earth' ? `Telescope view from ${s.site ? s.site[2] : 'Earth'}` : `View from ${byId[s.from].name}`;
  updateScope();
}
export function leaveScope() {
  if (!app.scope) return;
  if (app.scope.sky) quitSky();
  app.scope = null;
  app.lastRef = null;
  app.rideDir = null;
  for (const id of ['earth', 'moon']) byId[id].group.visible = true;
  camera.fov = 45;
  camera.up.set(0, 1, 0);
  camera.updateProjectionMatrix();
  controls.enabled = true;
  document.body.classList.remove('scoped');
}
// Through a telescope, everything appears where it was when its light left.
export function lightDelay(d) {
  const eye = byId[app.scope.from],
    o = eye.kind === 'craft' ? eye.km : bodyKm(eye.id, d);
  for (const b of bodies) {
    if (b === eye || b.kind === 'star') continue;
    let t = d;
    for (let k = 0; k < 2; k++) t = d - vlen(vsub(bodyKm(b.id, t), o)) / C_KM_S / 86400;
    const p = bodyKm(b.id, t);
    eclToThree(p[0], p[1], p[2], b.pos).multiplyScalar(KM_TRUE);
    b.group.position.copy(b.pos);
  }
}
export function updateScope() {
  const from = byId[app.scope.from],
    eye = camera.position;
  if (app.scope.site) {
    // a place on the ground, turning with the Earth
    const [lat, lon] = app.scope.site,
      f = Math.atan((1 - from.flattening) * Math.tan(lat * DEG)),
      l = lon * DEG;
    from.mesh.updateWorldMatrix(true, false);
    from.mesh.localToWorld(eye.set(Math.cos(f) * Math.cos(l), Math.sin(f), -Math.cos(f) * Math.sin(l)));
  } else eye.copy(from.pos);
  if (from.kind !== 'craft') from.group.visible = false;
  camera.up.copy(from.frame ? from.frame.P : _v.set(0, 1, 0));
  const aim = _v2.set(0, 0, 0),
    to = [].concat(app.scope.to); // several targets: aim between them
  for (const id of to) aim.add(new THREE.Vector3().copy(byId[id].pos).sub(eye).normalize());
  aim.normalize().multiplyScalar(byId[to[0]].pos.distanceTo(eye)).add(eye);
  camera.lookAt(aim);
  controls.target.copy(aim);
  if (Math.abs(camera.fov - app.scope.fov) > 1e-9) {
    camera.fov = app.scope.fov;
    camera.updateProjectionMatrix();
  }
  $('scope-fov').textContent =
    app.scope.fov >= 1
      ? `${app.scope.fov.toFixed(1)}\u00b0 tall`
      : `${(app.scope.fov * 60).toFixed(app.scope.fov < 0.1 ? 1 : 0)}\u2032 tall`;
}
// On phones the info card covers the lower half, so shift the picture up while it is open.
let _shift = 0;
export function shiftForCard() {
  const want =
    window.innerWidth <= 760 && $('info').classList.contains('open') && !document.body.classList.contains('ui-hidden')
      ? 0.2
      : 0;
  if (Math.abs(want - _shift) < 1e-3) {
    if (_shift === want) return;
    _shift = want;
  } else _shift += (want - _shift) * 0.18;
  const w = window.innerWidth,
    h = window.innerHeight;
  if (_shift) camera.setViewOffset(w, h, 0, _shift * h, w, h);
  else camera.clearViewOffset();
}
// Pinch to zoom the telescope on touch screens.
const fingers = new Map();
const spread = () => {
  const [a, b] = [...fingers.values()];
  return Math.hypot(a.x - b.x, a.y - b.y);
};
renderer.domElement.addEventListener('pointerdown', (e) => fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }));
for (const t of ['pointerup', 'pointercancel', 'pointerleave'])
  renderer.domElement.addEventListener(t, (e) => fingers.delete(e.pointerId));
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!fingers.has(e.pointerId)) return;
  const before = app.scope && fingers.size === 2 ? spread() : 0,
    was = fingers.get(e.pointerId);
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (before > 10) zoomScope(before / Math.max(spread(), 10));
  else if (inSky() && fingers.size === 1) {
    // drag to look around
    const k = app.scope.fov / window.innerHeight;
    mySky.track = null;
    mySky.az -= ((e.clientX - was.x) * k) / Math.max(0.2, Math.cos(mySky.alt * DEG));
    mySky.alt += (e.clientY - was.y) * k;
  }
});
export function zoomScope(k) {
  if (app.scope) app.scope.fov = clamp(app.scope.fov * k, 0.004, app.scope.sky ? 100 : 60);
}
