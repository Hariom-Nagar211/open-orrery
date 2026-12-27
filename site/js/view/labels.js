/* =====================================================================
   LABELS, ORBIT VISIBILITY, PICKING
   ===================================================================== */
import * as THREE from 'three';
import { DEG, smooth } from '../core/constants.js';
import { touch } from '../core/layout.js';
import { app, bodies, byId, state } from '../core/state.js';
import { MOON_DEFS } from '../data/bodies.js';
import { inSky } from '../ground/state.js';
import { standing } from '../stand/state.js';
import { lookAtBody, pickSky, skyLabel } from '../ground/view.js';
import { lookFrom, standLabel } from '../stand/view.js';
import { diveLabel, diveTo } from '../dive/view.js';
import { camera, renderer } from '../render/renderer.js';
import { crafts, updateCraftLook } from '../scene/spacecraft.js';
import { sky } from '../scene/stars.js';
import { afterVisit, visit } from '../ui/places.js';
import { focusOn } from './camera.js';
import { dotNamed, hoverDot, tapDot, updateDotName } from './dots.js';
import { moonInView, thinMoonLabels } from './moon-labels.js';
import { placeUnder, updatePlaces } from './places.js';
import { _v, _v2 } from './update.js';

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
export function pixelRadius(b) {
  const d = camera.position.distanceTo(b.pos);
  return ((b.R / Math.max(d, 1e-9)) * (window.innerHeight / 2)) / Math.tan((camera.fov * DEG) / 2);
}
// Is b hidden behind the body the camera is watching?
function behindFocus(b) {
  for (const o of [app.focus, app.focus && app.focus.kind === 'craft' ? app.focus.near : null]) {
    if (!o || o === b || o.kind === 'craft') continue;
    const to = _v.copy(o.pos).sub(camera.position),
      d = to.length(),
      at = _v2.copy(b.pos).sub(camera.position),
      far = at.length();
    if (far > d && at.dot(to) / (far * d) > Math.sqrt(Math.max(0, 1 - (o.R / d) ** 2))) return true;
  }
  return false;
}
export function updateVisibility() {
  for (const b of bodies) {
    let show =
      state.show.labels &&
      (!app.scope ||
        (app.scope.sky
          ? skyLabel(b)
          : app.scope.stand
            ? standLabel(b)
            : app.scope.dive
              ? diveLabel(b)
              : app.scope.labels.includes(b.id)));
    if (b.kind === 'moon' && !app.scope) show = show && moonInView(b);
    if (show && b === app.focus && pixelRadius(b) > 28) show = false;
    if (show && !app.scope && behindFocus(b)) show = false;
    b.label.visible = show;
    if (show) {
      b.label.position.copy(b.pos);
      b.labelEl.classList.toggle('selected', b === app.selected);
    }
    if (b.orbitLine) {
      const isSel = b === app.selected || (app.selected && app.selected.parentBody === b);
      b.orbitLine.visible = state.show.orbits && !app.scope && (b.kind !== 'moon' || moonInView(b));
      b.orbitLine.material.uniforms.uOpacity.value =
        b === app.selected ? 0.95 : b.kind === 'moon' ? 0.4 : isSel ? 0.65 : 0.5;
      // The line is made of straight pieces, which miss a world this small by far more than its size.
      if (b.rock !== undefined) b.orbitLine.material.uniforms.uOpacity.value *= 1 - smooth(4, 30, pixelRadius(b));
    }
    if (b.axis) b.axis.visible = state.show.axes && !app.scope;
    if (b.veil) b.mat.uniforms.uMap.value = state.show.clouds ? b.veil.over : b.veil.under;
  }
  thinMoonLabels();
  for (const m of MOON_DEFS) {
    const b = byId[m.id];
    if (b.axis) b.axis.visible = false;
  }
  for (const c of crafts) {
    const seen =
      c.alive &&
      !app.scope &&
      (c === app.selected ||
        (c.comet && c.shown) ||
        (c.guestOf && c === app.focus?.near) ||
        (state.show.craft &&
          !c.hidden &&
          (!c.host || camera.position.distanceTo(c.host.pos) < Math.max(c.host.moonExtent * 9, c.host.R * 40))));
    c.label.visible = seen && state.show.labels && !(c === app.focus && pixelRadius(c) > 28) && !behindFocus(c);
    if (c.label.visible) {
      c.label.position.copy(c.pos);
      c.labelEl.classList.toggle('selected', c === app.selected);
    }
  }
  updateCraftLook(camera.position);
  if (app.belts) {
    app.belts.main.visible = app.belts.neo.visible = app.belts.trojans.visible = state.show.belt && !app.scope;
    app.belts.kuiper.visible = state.show.kuiper && !app.scope;
  }
  if (sky) sky.userData.mw.visible = state.show.sky;
  updateDotName();
  afterVisit();
  updatePlaces();
}

// `reach`: how far beside a small body a touch may land, in pixels. 0 for the mouse, which has its own limits.
function pick(clientX, clientY, reach = 0) {
  if (app.scope)
    return app.scope.sky || app.scope.stand || app.scope.dive ? pickSky(clientX, clientY, reach || undefined) : null;
  pointer.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const meshes = bodies.map((b) => b.mesh);
  const hit = raycaster.intersectObjects(meshes, false)[0];
  const over = crafts.find((c) => {
    if (!c.group.visible) return false;
    const h = raycaster.ray.distanceToPoint(c.pos);
    return h < c.R * 1.1;
  });
  if (over) return over;
  // A finger on the world already in view probably means the small moon beside it.
  const large = hit?.object.userData.body;
  if (large && !(reach && large === app.focus)) return large;
  // Small or distant bodies: choose the nearest projected body.
  let best = null,
    bestD = reach || 14;
  for (const b of [...bodies, ...crafts]) {
    if (b.kind === 'moon' && !moonInView(b)) continue;
    if (b.kind === 'craft' && !b.label.visible) continue;
    _v.copy(b.pos).project(camera);
    if (_v.z > 1 || (large && (b === large || behindFocus(b)))) continue;
    const sx = ((_v.x + 1) / 2) * window.innerWidth,
      sy = ((1 - _v.y) / 2) * window.innerHeight;
    const dd = Math.hypot(sx - clientX, sy - clientY);
    if (dd < bestD) {
      bestD = dd;
      best = b;
    }
  }
  return best || large;
}
// Fingers pass through labels so that a drag may begin on one; a tap on one still counts.
const labelAt = (x, y) =>
  [...document.querySelectorAll('.label')].find((el) => {
    if (el.style.display === 'none') return false;
    const r = el.getBoundingClientRect();
    return x > r.left - 6 && x < r.right + 6 && y > r.top - 8 && y < r.bottom + 8;
  });
export function tapAt(x, y, finger) {
  const label = (finger || touch()) && labelAt(x, y);
  if (label) return label.click();
  const place = placeUnder(x, y);
  if (place) return visit(place);
  const b = pick(x, y, finger ? 30 : 0);
  if (!b && tapDot(x, y, finger)) return;
  // Close to a world, a click on bare ground shows its card but does not carry you away from there.
  const near = b && b === app.focus && camera.position.distanceTo(b.pos) < b.R * 2.2;
  if (b)
    inSky()
      ? lookAtBody(b.id)
      : standing()
        ? lookFrom(b.id)
        : app.scope?.dive
          ? diveTo(b.id)
          : focusOn(b, { fly: !near });
}
let hoverTick = 0;
renderer.domElement.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  const under = () => placeUnder(e.clientX, e.clientY) || pick(e.clientX, e.clientY);
  hoverDot(e, () => !under());
  if (++hoverTick % 3) return;
  const over = under();
  if (over || !dotNamed()) renderer.domElement.style.cursor = over ? 'pointer' : 'grab';
});
