/* =====================================================================
   THE STARS AROUND THE SUN, in three dimensions
   Seen from home they equal the sky of scene/stars.js, so one can take the place of the other.
   ===================================================================== */
import * as THREE from 'three';
import { SUN_MAG, unpackStars } from '../astro/cosmos.js';
import { base64Bytes, eclToThree } from '../core/constants.js';
import { loadText } from '../core/files.js';
import { renderer } from '../render/renderer.js';
import { DEEP_STAR_VS, POINT_FS } from '../render/shaders.js';
import { starColor } from '../scene/stars.js';

let file = null; // read once, kept for the next journey

// half: draw only the first half of the file, for phones. Throws when the file cannot be loaded.
export async function buildStars(half = false) {
  file ??= loadText('deep-stars.b64').catch((err) => {
    file = null; // so that the next try asks again
    throw err;
  });
  const { count, pos, mag, bv } = unpackStars(base64Bytes(await file)),
    N = (half ? Math.ceil(count / 2) : count) + 1, // and the Sun, which comes first
    at = new Float32Array(3 * N),
    abs = new Float32Array(N),
    tint = new Float32Array(3 * N),
    v = new THREE.Vector3();
  abs[0] = SUN_MAG;
  tint.set(starColor(0.65), 0);
  for (let i = 1; i < N; i++) {
    const k = 3 * (i - 1);
    eclToThree(pos[k], pos[k + 1], pos[k + 2], v).toArray(at, 3 * i);
    abs[i] = mag[i - 1];
    tint.set(starColor(bv[i - 1]), 3 * i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setAttribute('aAbs', new THREE.BufferAttribute(abs, 1));
  g.setAttribute('aTint', new THREE.BufferAttribute(tint, 3));
  const m = new THREE.ShaderMaterial({
      vertexShader: DEEP_STAR_VS,
      fragmentShader: POINT_FS,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uCam: { value: new THREE.Vector3() }, uPR: { value: 1 }, uOpacity: { value: 1 } },
    }),
    points = new THREE.Points(g, m);
  points.renderOrder = -9;
  points.frustumCulled = false;
  return {
    root: points,
    // Where star number i of the file stands, in parsecs, in the axes of the scene.
    place: (i, out) => out.fromArray(at, 3 * (i + 1)),
    // Absolute magnitude of star number i.
    magnitude: (i) => abs[i + 1],
    // cam: parsecs from the Sun, in the axes of the scene. opacity: 0 to 1.
    update(cam, opacity) {
      points.visible = opacity > 0;
      m.uniforms.uCam.value.copy(cam);
      m.uniforms.uPR.value = renderer.getPixelRatio();
      m.uniforms.uOpacity.value = opacity;
    },
    dispose() {
      g.dispose();
      m.dispose();
    },
  };
}
