// Moons crowd together, so their orbits and names only appear when there is room for them.
import * as THREE from 'three';
import { app, bodies } from '../core/state.js';
import { camera } from '../render/renderer.js';

// Is this moon worth showing? Yes around the chosen planet, and elsewhere once its own orbit looks large enough.
export function moonInView(b) {
  const p = b.parentBody,
    d = camera.position.distanceTo(p.pos),
    chosen = app.focus === p || app.focus?.parentBody === p;
  return d < (chosen ? Math.max(p.moonExtent * 9, p.R * 40) : b.orbitPivot.scale.x * 9);
}

// Where two names of moons would overlap, the larger moon keeps its name. The chosen one always does.
const _p = new THREE.Vector3();
export function thinMoonLabels() {
  const shown = bodies.filter((b) => b.label.visible && (b.kind !== 'moon' || b.parentBody.moons.length > 1));
  const rank = (b) => (b === app.selected || b === app.focus ? 2e9 : b.kind === 'moon' ? b.radius : 1e9);
  const taken = [];
  for (const b of shown.sort((a, c) => rank(c) - rank(a))) {
    _p.copy(b.pos).project(camera);
    if (_p.z > 1) continue;
    const box = { x: (_p.x * window.innerWidth) / 2, y: (_p.y * window.innerHeight) / 2, w: 14 + b.name.length * 3.4 };
    if (b.kind === 'moon' && taken.some((o) => Math.abs(o.x - box.x) < o.w + box.w && Math.abs(o.y - box.y) < 17))
      b.label.visible = false;
    else taken.push(box);
  }
}
