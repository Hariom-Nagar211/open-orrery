/* =====================================================================
   THE OTHER GALAXIES: those next door with a shape, and the web of all the measured ones
   Where they stand is measured, see tools/data/pack-galaxies.js and data/galaxies.js.
   ===================================================================== */
import * as THREE from 'three';
import { comoving, posture, unpacking } from '../astro/cosmos.js';
import { DEG, base64Bytes, eclToThree, eqToEcl, smooth } from '../core/constants.js';
import { loadText } from '../core/files.js';
import { CLUSTERS, NEAR_GALAXIES } from '../data/galaxies.js';
import { camera, composer, renderer, scene } from '../render/renderer.js';
import { NEAR_GALAXY_FS, NEAR_GALAXY_VS, WEB_FS, WEB_VS } from '../render/universe-shaders.js';
import { starColor } from '../scene/stars.js';
import { inSlices } from './slices.js';

// The parts of the file. color: warm for ordinary galaxies, red for the old giants DESI chose for being red, blue-white
// for quasars. reach: Mpc up to which a point keeps its full light. shown: distance from home (Mpc) at which the part
// begins to show, and at which all of it does: seen from here it would only be a haze. wide: Mpc across which most of it
// lies, to keep thousands of points from adding up to a glare when they draw together.
const PARTS = [
  { color: [1, 0.86, 0.7], reach: 30, light: 0.85, shown: [0.15, 3], wide: 130 },
  { color: [1, 0.8, 0.6], reach: 420, light: 0.8, shown: [60, 400], wide: 1100 },
  { color: [1, 0.55, 0.38], reach: 1500, light: 0.8, shown: [300, 1500], wide: 2600 },
  { color: [0.62, 0.78, 1], reach: 3000, light: 0.9, shown: [600, 3000], wide: 5000 },
];
const USUAL_COLOR = 0.6, // where none was measured
  USUAL_SIZE = 9; // kpc, the middle of the measured ones

const place = ({ ra, dec, mpc, z }, out) => {
  const far = mpc ?? comoving(z),
    a = ra * DEG,
    d = dec * DEG;
  return eclToThree(
    ...eqToEcl([Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]),
    out,
  ).multiplyScalar(far);
};
const attribute = (rows, size) => new THREE.InstancedBufferAttribute(new Float32Array(rows.flat()), size);

function buildNear(small) {
  const v = new THREE.Vector3(),
    g = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(2, 2)),
    poses = NEAR_GALAXIES.map(posture),
    axis = (p) => eclToThree(...p, v).toArray();
  g.instanceCount = NEAR_GALAXIES.length;
  g.setAttribute(
    'aPlace',
    attribute(
      NEAR_GALAXIES.map((x) => place(x, v).toArray()),
      3,
    ),
  );
  g.setAttribute(
    'aNormal',
    attribute(
      poses.map((p) => axis(p.normal)),
      3,
    ),
  );
  g.setAttribute(
    'aAlong',
    attribute(
      poses.map((p) => axis(p.along)),
      3,
    ),
  );
  g.setAttribute(
    'aTint',
    attribute(
      NEAR_GALAXIES.map((x) => starColor(x.color ?? USUAL_COLOR)),
      3,
    ),
  );
  g.setAttribute(
    'aKind',
    attribute(
      NEAR_GALAXIES.map((x, i) => {
        const radius = (x.mpc * x.size * DEG) / 120,
          light = 10 ** (-0.4 * (x.mag + 21.4)) / (radius / 0.0213) ** 2; // of its surface, compared with Andromeda
        return [radius, x.type, Math.min(1.7, Math.max(0.5, light ** 0.4)), (i * 2.399) % (2 * Math.PI)];
      }),
      4,
    ),
  );
  const mesh = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      defines: { STEPS: small ? 8 : 14 },
      vertexShader: NEAR_GALAXY_VS,
      fragmentShader: NEAR_GALAXY_FS,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uCam: { value: new THREE.Vector3() }, uPixels: { value: 1 }, uOpacity: { value: 1 } },
    }),
  );
  mesh.renderOrder = -9.6;
  mesh.frustumCulled = false;
  return mesh;
}
function buildPart(positions, { color }) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute(
    'aSize',
    new THREE.BufferAttribute(positions.sizes ?? new Float32Array(positions.length / 3).fill(USUAL_SIZE), 1),
  );
  const points = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      vertexShader: WEB_VS,
      fragmentShader: WEB_FS,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uCam: { value: new THREE.Vector3() },
        uColor: { value: new THREE.Color().setRGB(...color) },
        uPR: { value: 1 },
        uOpacity: { value: 0 },
        uPixels: { value: 1 },
        uReach: { value: 1 },
      },
    }),
  );
  points.renderOrder = -9.7;
  points.frustumCulled = false;
  return points;
}

let file = null; // read once, kept for the next journey

// small: half the points and fewer steps, for phones. Throws when the file cannot be loaded.
export async function buildGalaxies(small = false) {
  file ??= loadText('deep-galaxies.b64').catch((err) => {
    file = null; // so that the next try asks again
    throw err;
  });
  const text = await file,
    parts = await inSlices(
      (function* () {
        const found = yield* unpacking(base64Bytes(text), small);
        for (const p of found)
          for (let i = 0; i < p.length; i += 3) {
            // From ecliptic axes to those of the scene, see eclToThree.
            const y = p[i + 1];
            p[i + 1] = p[i + 2];
            p[i + 2] = -y;
            if (i % 30000 === 0) yield;
          }
        return found;
      })(),
    ),
    web = parts.map((p, i) => buildPart(p, PARTS[i])),
    near = buildNear(small),
    root = new THREE.Group();
  root.add(...web, near);
  // Before it is first drawn, for the buffer it will be drawn to, or the flight would stop for a moment.
  renderer.setRenderTarget(composer.readBuffer);
  const compiled = renderer.compileAsync(root, camera, scene);
  renderer.setRenderTarget(null);
  await compiled;

  return {
    root,
    // What can get a name: places in Mpc, in the axes of the scene.
    names: [
      ...NEAR_GALAXIES.map((g) => ({ text: g.name, at: place(g, new THREE.Vector3()), mag: g.mag })),
      ...CLUSTERS.map((c) => ({ text: c.name, at: place(c, new THREE.Vector3()), cluster: true })),
    ],
    // cam: Mpc from home, in the axes of the scene. opacity: 0 to 1.
    update(cam, opacity) {
      root.visible = opacity > 0;
      if (!root.visible) return;
      const far = cam.length(),
        pixels = (window.innerHeight / 2) * camera.projectionMatrix.elements[5];
      web.forEach((points, i) => {
        const u = points.material.uniforms,
          { reach, light, shown, wide } = PARTS[i],
          room = (Math.PI * ((wide / Math.max(far, 1e-6)) * pixels) ** 2) / (parts[i].length / 3), // for each point, in pixels
          crowded = Math.min(1, room / 2.2),
          out = smooth(Math.log(shown[0]), Math.log(shown[1]), Math.log(Math.max(far, 1e-6)));
        points.visible = out > 0;
        u.uCam.value.copy(cam);
        u.uPR.value = renderer.getPixelRatio();
        u.uPixels.value = pixels;
        u.uOpacity.value = opacity * out * light * crowded;
        u.uReach.value = Math.max(reach, far * 0.35); // the exposure grows with the distances in the picture
      });
      const n = near.material.uniforms;
      n.uCam.value.copy(cam);
      n.uPixels.value = pixels * renderer.getPixelRatio();
      n.uOpacity.value = opacity;
    },
    dispose() {
      for (const x of root.children) {
        x.geometry.dispose();
        x.material.dispose();
      }
    },
  };
}
