import * as THREE from 'three';
import { bodyKm } from '../astro/orbits.js';
import { C_KM_S, DEG, KM_TRUE, clamp, eclToThree } from '../core/constants.js';
import { $ } from '../core/format.js';
import { centerOffset, compact } from '../core/layout.js';
import { app, bodies, byId } from '../core/state.js';
import { inSky, mySky } from '../ground/state.js';
import { quitSky } from '../ground/view.js';
import { diveForward, quitDive } from '../dive/view.js';
import { dive } from '../dive/state.js';
import { stand } from '../stand/state.js';
import { quitStand } from '../stand/view.js';
import { camera, controls } from '../render/renderer.js';
import { vlen, vsub } from '../scene/spacecraft.js';
import { fitScreen, free } from '../ui/sheet.js';
import { _v, _v2, turnBody } from './update.js';

// ---------- Telescope view ----------
export function enterScope(s) {
  const fov = Math.min(60, s.fov * fitScreen(0.95)); // on a narrow screen, look a little wider
  app.scope = { hide: ['earth'], ...s, fov, wide: fov, aside: { x: 0, y: 0 } };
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
  if (app.scope.stand) quitStand();
  if (app.scope.dive) quitDive();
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
// Through a telescope, everything appears where it was, and turned as it was, when its light left. Jupiter turns 26° meanwhile.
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
    turnBody(b, t);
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
  camera.rotateY(app.scope.aside.x * DEG);
  camera.rotateX(app.scope.aside.y * DEG);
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
// On phones and tablets panels cover part of the screen, so shift the picture into the middle of the free part.
const _shift = [0, 0];
export function shiftForCard() {
  const w = window.innerWidth,
    h = window.innerHeight,
    want = compact() ? centerOffset(free, w, h) : [0, 0];
  if (!camera.view?.enabled && !want[0] && !want[1]) return;
  for (const i of [0, 1]) {
    const rest = want[i] - _shift[i];
    _shift[i] = Math.abs(rest) < 0.5 ? want[i] : _shift[i] + rest * 0.18;
  }
  if (_shift[0] || _shift[1]) camera.setViewOffset(w, h, _shift[0], _shift[1], w, h);
  else camera.clearViewOffset();
}
// Turns the view after a drag, given in pixels.
export function turnScope(x, y) {
  const s = app.scope,
    k = s.fov / window.innerHeight;
  if (s.sky || s.stand || s.dive) {
    if (s.dive && dive.fall) return;
    const me = s.sky ? mySky : s.dive ? dive : stand;
    me.track = null;
    me.az -= (x * k) / Math.max(0.2, Math.cos(me.alt * DEG));
    me.alt += y * k;
  } else {
    // A telescope keeps following its target; a drag looks a little beside it, to the edge of the first view at most.
    s.aside.x = clamp(s.aside.x + x * k, -s.wide / 2, s.wide / 2);
    s.aside.y = clamp(s.aside.y + y * k, -s.wide / 2, s.wide / 2);
  }
}
export function zoomScope(k) {
  if (app.scope?.dive) diveForward(k);
  else if (app.scope) app.scope.fov = clamp(app.scope.fov * k, 0.004, app.scope.sky || app.scope.stand ? 100 : 60);
}
