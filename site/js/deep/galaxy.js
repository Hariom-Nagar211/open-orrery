/* =====================================================================
   THE MILKY WAY FROM OUTSIDE: a reconstruction, see astro/galaxy.js for what is measured
   ===================================================================== */
import * as THREE from 'three';
import { ARMS, armRadius, fromGalaxy, galaxyMap, inGalaxy, warp } from '../astro/galaxy.js';
import { DEG, eclToThree, geo, mulberry32, smooth } from '../core/constants.js';
import { camera, composer, renderer, scene } from '../render/renderer.js';
import { GALAXY_FS, GALAXY_POINT_VS, GALAXY_VS } from '../render/galaxy-shaders.js';
import { POINT_FS } from '../render/shaders.js';

// Exposure. Inside: as bright as the photographed band seen from home, without any lifting. Outside: a long exposure
// that shows the faint arms next to the bright middle.
const INSIDE = { gain: 9.5, lift: 0 },
  OUTSIDE = { gain: 2.6, lift: 0.45 };
const SLICE = 6; // ms of work at a time, so that the flight goes on smoothly meanwhile
const pause = () => new Promise((r) => setTimeout(r));
// A place in the galaxy (kpc) in the axes of the scene, in parsecs from the Sun.
export const toScene = (p, out) => eclToThree(...fromGalaxy(p), out);

// Points of light, as dense as the stars of the map: positions in kiloparsecs from the Sun.
function* sprinkle(map, count) {
  const random = mulberry32(11),
    at = new Float32Array(3 * count),
    tint = new Float32Array(3 * count),
    v = new THREE.Vector3();
  for (let i = 0; i < count;) {
    const R = -3.1 * Math.log(1 - random() * 0.997) * (0.5 + random()),
      beta = 360 * random();
    if (R > 18) continue;
    const x = R * Math.sin(beta * DEG),
      y = R * Math.cos(beta * DEG),
      cell = (c) => Math.min(map.size - 1, Math.floor((c / (2 * map.reach) + 0.5) * map.size)),
      young = map.data[4 * (cell(y) * map.size + cell(x))] / 255,
      isYoung = random() < 0.7;
    if (isYoung && random() > young * 1.4) continue;
    const z = -Math.log(1 - random()) * (isYoung ? 0.08 : 0.3) * (random() < 0.5 ? -1 : 1) + warp(R, beta);
    toScene([x, y, z], v)
      .divideScalar(1000)
      .toArray(at, 3 * i);
    tint.set(isYoung ? [0.62, 0.8, 1] : [1, 0.82, 0.6], 3 * i);
    if (++i % 500 === 0) yield;
  }
  return { at, tint };
}

async function inSlices(job) {
  let step = job.next();
  for (let t0 = performance.now(); !step.done; step = job.next())
    if (performance.now() - t0 > SLICE) {
      await pause();
      t0 = performance.now();
    }
  return step.value;
}

// small: fewer steps, points and pixels, for phones.
export async function buildGalaxy(small = false) {
  const map = await inSlices(galaxyMap(small ? 640 : 1024)),
    texture = new THREE.DataTexture(map.data, map.size, map.size, THREE.RGBAFormat);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      defines: { STEPS: small ? 28 : 48 },
      vertexShader: GALAXY_VS,
      fragmentShader: GALAXY_FS,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uMap: { value: texture },
        uCam: { value: new THREE.Vector3() },
        uRight: { value: new THREE.Vector3() },
        uUp: { value: new THREE.Vector3() },
        uAhead: { value: new THREE.Vector3() },
        uOpacity: { value: 0 },
        uGain: { value: 1 },
        uLift: { value: 0 },
      },
    }),
  );
  const { at, tint } = await inSlices(sprinkle(map, small ? 20000 : 50000)),
    north = toScene([0, 0, 1], new THREE.Vector3())
      .sub(toScene([0, 0, 0], new THREE.Vector3()))
      .normalize(),
    g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setAttribute('aCol', new THREE.BufferAttribute(tint, 3));
  const points = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      vertexShader: GALAXY_POINT_VS,
      fragmentShader: POINT_FS,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uFrom: { value: new THREE.Vector3() },
        uNorth: { value: north },
        uPR: { value: 1 },
        uOpacity: { value: 0 },
      },
    }),
  );
  glow.renderOrder = points.renderOrder = -9.5; // behind the stars, in front of the photographed band
  glow.frustumCulled = points.frustumCulled = false;
  const root = new THREE.Group();
  root.add(glow, points);
  // Before it is first drawn, for the buffer it will be drawn to, or the flight would stop for a moment.
  renderer.setRenderTarget(composer.readBuffer);
  const compiled = renderer.compileAsync(root, camera, scene);
  renderer.setRenderTarget(null);
  await compiled;

  // From the axes of the scene to those of the galaxy.
  const o = inGalaxy([0, 0, 0]),
    ecliptic = (v) => [v.x, -v.z, v.y],
    turn = (v, out) => out.fromArray(inGalaxy(ecliptic(v)).map((x, i) => (x - o[i]) * 1000)),
    v = new THREE.Vector3();
  return {
    root,
    // Where the names stand: the middle of the arms on our side, and the center.
    names: [
      { text: 'Galactic center', at: toScene([0, 0, 0], new THREE.Vector3()) },
      ...ARMS.map((a) => {
        const beta = a.label,
          R = armRadius(a, beta);
        return {
          text: a.name,
          at: toScene([R * Math.sin(beta * DEG), R * Math.cos(beta * DEG), warp(R, beta)], new THREE.Vector3()),
        };
      }),
    ],
    // cam: parsecs from the Sun, in the axes of the scene. opacity: 0 to 1.
    update(cam, opacity) {
      root.visible = opacity > 0;
      if (!root.visible) return;
      const u = glow.material.uniforms,
        P = camera.projectionMatrix.elements; // it also moves the picture aside where a panel covers part of it
      u.uCam.value.fromArray(inGalaxy(ecliptic(cam)));
      turn(v.set(1, 0, 0).applyQuaternion(camera.quaternion), u.uRight.value).divideScalar(P[0]);
      turn(v.set(0, 1, 0).applyQuaternion(camera.quaternion), u.uUp.value).divideScalar(P[5]);
      turn(v.set(0, 0, -1).applyQuaternion(camera.quaternion), u.uAhead.value);
      u.uAhead.value.addScaledVector(u.uRight.value, P[8]).addScaledVector(u.uUp.value, P[9]);
      u.uOpacity.value = opacity;
      const out = smooth(1, 25, cam.length() / 1000);
      u.uGain.value = geo(INSIDE.gain, OUTSIDE.gain, out);
      u.uLift.value = INSIDE.lift + (OUTSIDE.lift - INSIDE.lift) * out;
      const p = points.material.uniforms;
      p.uFrom.value.copy(cam).divideScalar(1000);
      p.uPR.value = renderer.getPixelRatio();
      p.uOpacity.value = opacity * (0.3 + 0.7 * smooth(300, 3000, cam.length()));
    },
    dispose() {
      texture.dispose();
      for (const x of [glow, points]) {
        x.geometry.dispose();
        x.material.dispose();
      }
    },
  };
}
