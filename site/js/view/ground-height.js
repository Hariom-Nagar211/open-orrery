/* =====================================================================
   HOW HIGH THE GROUND IS on the worlds that are not round
   ===================================================================== */
import * as THREE from 'three';
import { DEG, clamp } from '../core/constants.js';

// How far the ground is from the center there, in units of the mean radius.
export function groundAt(b, lat, lon) {
  const { parameters: g, attributes } = b.mesh.geometry,
    p = attributes.position,
    x = (((lon + 180) % 360) / 360) * g.widthSegments,
    y = ((90 - lat) / 180) * g.heightSegments,
    i = Math.min(g.widthSegments - 1, Math.floor(x)),
    j = Math.min(g.heightSegments - 1, Math.floor(y));
  const r = (a, c) => {
    const k = c * (g.widthSegments + 1) + a;
    return Math.hypot(p.getX(k), p.getY(k), p.getZ(k));
  };
  const top = r(i, j) + (r(i + 1, j) - r(i, j)) * (x - i),
    low = r(i, j + 1) + (r(i + 1, j + 1) - r(i, j + 1)) * (x - i);
  return top + (low - top) * (y - j);
}

// Height of the ground below a direction seen from the center, in mean radii above the mean radius; 0 on round worlds.
const _at = new THREE.Vector3(),
  _turn = new THREE.Quaternion();
export function groundBelow(b, dir) {
  if (!b.shape) return 0;
  b.mesh.updateWorldMatrix(true, false);
  _at.copy(dir).normalize().applyQuaternion(b.mesh.getWorldQuaternion(_turn).invert());
  return groundAt(b, Math.asin(clamp(_at.y, -1, 1)) / DEG, Math.atan2(-_at.z, _at.x) / DEG) - 1;
}
