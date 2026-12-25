import * as THREE from 'three';
import { DEG, eclToThree, eqToEcl } from '../core/constants.js';

// Body-fixed frame from the IAU pole: P = north pole, Q = node of the body's
// equator on the ICRF equator (W is measured from Q), R = P × Q. Three.js coords.
export function poleFrame(raDeg, decDeg) {
  const a = raDeg * DEG,
    d = decDeg * DEG;
  const P = eqToEcl([Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]);
  const Q = eqToEcl([-Math.sin(a), Math.cos(a), 0]);
  const P3 = eclToThree(P[0], P[1], P[2], new THREE.Vector3()).normalize();
  const Q3 = eclToThree(Q[0], Q[1], Q[2], new THREE.Vector3()).normalize();
  const R3 = new THREE.Vector3().crossVectors(P3, Q3);
  // Local axes: X = Q (meridian at W = 0), Y = P (pole), Z = X × Y.
  const Z = new THREE.Vector3().crossVectors(Q3, P3);
  const m = new THREE.Matrix4().makeBasis(Q3, P3, Z);
  return { P: P3, Q: Q3, R: R3, quat: new THREE.Quaternion().setFromRotationMatrix(m) };
}
// The same kind of frame from two directions (ecliptic): longitude 0 on the equator, and the north pole.
const _x = new THREE.Vector3(),
  _y = new THREE.Vector3(),
  _z = new THREE.Vector3(),
  _m = new THREE.Matrix4();
export function axesFrame(zero, north, quat) {
  eclToThree(...zero, _x);
  eclToThree(...north, _y);
  return quat.setFromRotationMatrix(_m.makeBasis(_x, _y, _z.crossVectors(_x, _y)));
}
