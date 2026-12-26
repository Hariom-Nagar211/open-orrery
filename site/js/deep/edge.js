/* =====================================================================
   THE OLDEST LIGHT: the edge of what can be seen from home, with the map WMAP made of it
   See tools/data/pack-oldest-light.js for the map and astro/cosmos.js for the distance.
   ===================================================================== */
import * as THREE from 'three';
import { OLDEST_LIGHT } from '../astro/cosmos.js';
import { camera, composer, renderer, scene } from '../render/renderer.js';
import { loadMap } from '../render/maps.js';
import { EDGE_FS, EDGE_VS } from '../render/universe-shaders.js';

export async function buildEdge() {
  const map = await loadMap('oldest-light', { srgb: false, whole: true }),
    u = {
      uMap: { value: map },
      uCam: { value: new THREE.Vector3() },
      uRight: { value: new THREE.Vector3() },
      uUp: { value: new THREE.Vector3() },
      uAhead: { value: new THREE.Vector3() },
      uOpacity: { value: 0 },
    },
    root = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        vertexShader: EDGE_VS,
        fragmentShader: EDGE_FS,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: u,
      }),
    );
  root.renderOrder = -9.8; // behind all the galaxies
  root.frustumCulled = false;
  // Before it is first drawn, for the buffer it will be drawn to, or the flight would stop for a moment.
  renderer.setRenderTarget(composer.readBuffer);
  const compiled = renderer.compileAsync(root, camera, scene);
  renderer.setRenderTarget(null);
  await compiled;
  return {
    root,
    // cam: Mpc from home, in the axes of the scene. opacity: 0 to 1.
    update(cam, opacity) {
      root.visible = opacity > 0;
      if (!root.visible) return;
      const P = camera.projectionMatrix.elements; // it also moves the picture aside where a panel covers part of it
      u.uCam.value.copy(cam).divideScalar(OLDEST_LIGHT);
      u.uRight.value.set(1, 0, 0).applyQuaternion(camera.quaternion).divideScalar(P[0]);
      u.uUp.value.set(0, 1, 0).applyQuaternion(camera.quaternion).divideScalar(P[5]);
      u.uAhead.value.set(0, 0, -1).applyQuaternion(camera.quaternion);
      u.uAhead.value.addScaledVector(u.uRight.value, P[8]).addScaledVector(u.uUp.value, P[9]);
      u.uOpacity.value = opacity;
    },
    dispose() {
      map.dispose();
      root.geometry.dispose();
      root.material.dispose();
    },
  };
}
