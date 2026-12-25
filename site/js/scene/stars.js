import * as THREE from 'three';
import { TAU, base64Bytes, clamp, eclToThree, eqToEcl } from '../core/constants.js';
import { loadText } from '../core/files.js';
import { TEX } from '../render/maps.js';
import { renderer, scene } from '../render/renderer.js';
import { POINT_FS, STAR_VS } from '../render/shaders.js';

// Galactic → three.js rotation (J2000 IAU galactic frame).
function galacticQuaternion() {
  const rows = [
    [-0.0548755604, -0.8734370902, -0.4838350155],
    [0.4941094279, -0.44482963, 0.7469822445],
    [-0.867666149, -0.1980763734, 0.4559837762],
  ];
  const toThree = (v) => {
    const e = eqToEcl(v);
    return eclToThree(e[0], e[1], e[2], new THREE.Vector3()).normalize();
  };
  const gx = toThree(rows[0]),
    gy = toThree(rows[1]),
    gz = toThree(rows[2]);
  // Local sphere frame: +X → galactic center, +Y → north galactic pole, +Z = X × Y (= −gy).
  const m = new THREE.Matrix4().makeBasis(gx, gz, new THREE.Vector3().crossVectors(gx, gz));
  return new THREE.Quaternion().setFromRotationMatrix(m);
}
export let sky = null;
// B−V color index → temperature (Ballesteros 2012) → approximate blackbody RGB.
export function starColor(bv) {
  const T = 46 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62)),
    f = (x) => clamp(x / 255, 0, 1);
  return T <= 66
    ? [1, f(99.47 * Math.log(T) - 161.12), T <= 19 ? 0 : f(138.52 * Math.log(T - 10) - 305.04)]
    : [f(329.7 * Math.pow(T - 60, -0.1332)), f(288.12 * Math.pow(T - 60, -0.0755)), 1];
}
export async function buildSky() {
  sky = new THREE.Group();
  const mw = new THREE.Mesh(
    new THREE.SphereGeometry(6e6, 64, 32),
    new THREE.MeshBasicMaterial({
      map: TEX.milkyWay,
      side: THREE.BackSide,
      depthWrite: false,
      color: new THREE.Color(0.5, 0.5, 0.5),
    }),
  );
  mw.quaternion.copy(galacticQuaternion());
  mw.renderOrder = -10;
  sky.add(mw);
  // Stars: every naked-eye star of the Extended Hipparcos Compilation (via d3-celestial): 6 bytes each =
  // right ascension, declination, visual magnitude, B−V color.
  const cat = new DataView(base64Bytes(await loadText('stars.b64')).buffer),
    N = cat.byteLength / 6,
    R = 5e6;
  const pos = new Float32Array(N * 3),
    size = new Float32Array(N),
    col = new Float32Array(N * 3),
    mag = new Float32Array(N),
    tint = new Float32Array(N * 3),
    v = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    const ra = (cat.getUint16(6 * i, true) / 65535) * TAU,
      dec = ((cat.getInt16(6 * i + 2, true) / 32767) * Math.PI) / 2;
    const m = cat.getUint8(6 * i + 4) / 25 - 2,
      bv = cat.getInt8(6 * i + 5) / 50;
    const e = eqToEcl([Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)]);
    eclToThree(e[0], e[1], e[2], v)
      .multiplyScalar(R)
      .toArray(pos, 3 * i);
    size[i] = clamp(1.4 + (6.5 - m) * 0.45, 1.2, 5.2);
    const c = starColor(bv),
      br = clamp(0.22 + Math.pow(10, -0.4 * (m - 5.0)) * 0.5, 0.18, 0.95); // below the bloom threshold
    col.set([c[0] * br, c[1] * br, c[2] * br], 3 * i);
    mag[i] = m;
    tint.set(c, 3 * i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aMag', new THREE.BufferAttribute(mag, 1));
  g.setAttribute('aTint', new THREE.BufferAttribute(tint, 3));
  const stars = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      vertexShader: STAR_VS,
      fragmentShader: POINT_FS,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uPR: { value: renderer.getPixelRatio() }, uOpacity: { value: 1 } },
    }),
  );
  stars.renderOrder = -9;
  stars.frustumCulled = false;
  sky.add(stars);
  sky.userData.mw = mw;
  sky.userData.stars = stars;
  scene.add(sky);
}
