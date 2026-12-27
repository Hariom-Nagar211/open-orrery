/* =====================================================================
   RINGS: builds and updates what RING_FS in shaders.js draws
   The numbers and laws are in astro/ringlight.js.
   ===================================================================== */
import * as THREE from 'three';
import { THIN, ARCS, along, arcLongitude, pericenter, pyramid } from '../astro/ringlight.js';
import { TAU, base64Bytes } from '../core/constants.js';
import { loadText } from '../core/files.js';
import { RING_FS, RING_VS } from './shaders.js';

// planet: share of sunlight the planet sends back (geometric albedo, NASA fact sheets)
// tint: color × albedo of the narrow rings; gain, ease: how much brighter than in truth they are drawn
const LOOK = {
  saturn: { planet: 0.5, tint: [0.62, 0.59, 0.54], gain: 1, ease: 1 },
  uranus: { planet: 0.49, tint: [0.5, 0.52, 0.55], gain: 0.5, ease: 0.5 },
  neptune: { planet: 0.44, tint: [0.55, 0.53, 0.53], gain: 1.2, ease: 0.5 },
  jupiter: { planet: 0.54, tint: [0.62, 0.52, 0.44], gain: 3, ease: 1 },
};

// The main rings of Saturn as a texture. Read with texelFetch: neighbors in it are not always neighbors in space.
export async function loadRingProfile() {
  const [depth, albedo] = await Promise.all(['saturn-rings.b64', 'saturn-ring-albedo.b64'].map(loadText));
  const numbers = pyramid(base64Bytes(depth), base64Bytes(albedo)),
    across = 1024;
  const t = new THREE.DataTexture(numbers, across, numbers.length / 4 / across, THREE.RGBAFormat);
  t.needsUpdate = true;
  return t;
}

export function makeRings(id, radius, profile) {
  const list = THIN[id],
    look = LOOK[id],
    outer = Math.max(...list.map((r) => r.a + r.ae + r.width / 2 + (r.flare || 0))) / radius,
    inner = (profile ? 74480 : Math.min(...list.map((r) => r.a - r.ae - r.width / 2))) / radius;
  // A flat band with straight sides, a little too wide: the shader cuts it to exact circles.
  const N = 256,
    slack = 1 / Math.cos(Math.PI / N) + 0.0005,
    pos = [],
    idx = [];
  for (let i = 0; i <= N; i++) {
    const c = Math.cos((i / N) * TAU),
      s = Math.sin((i / N) * TAU);
    pos.push((c * inner) / slack, 0, (s * inner) / slack, c * outer * slack, 0, s * outer * slack);
  }
  for (let i = 0; i < N; i++) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);

  const defines = { THIN: list.length };
  if (profile) defines.HAS_PROFILE = '';
  if (list.some((r) => r.arcs)) defines.HAS_ARCS = ''; // the last in the list
  const uniforms = {
    uSunRel: { value: new THREE.Vector3() },
    uCamRel: { value: new THREE.Vector3() },
    uRingN: { value: new THREE.Vector3() },
    uOcc: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) },
    uOccN: { value: 0 },
    uSunAng: { value: 0.0005 },
    uPR: { value: 1 },
    uRadius: { value: radius },
    uSquash: { value: 1 },
    uPlanetGlow: { value: look.planet },
    uGain: { value: look.gain },
    uThin: { value: list.map((r) => new THREE.Vector4(r.a, r.width, r.shown ?? r.depth, r.dust)) },
    uLean: { value: list.map(() => new THREE.Vector3()) },
    uTint: { value: new THREE.Vector3(...look.tint) },
    uEase: { value: look.ease },
    uHole: { value: 0 },
    uAbove: { value: 0 },
    uArc: { value: new THREE.Vector2(1, 0) },
    uArcDepth: { value: ARCS.shown },
  };
  if (profile) uniforms.uProfile = { value: profile };
  const m = new THREE.ShaderMaterial({
    vertexShader: RING_VS,
    fragmentShader: RING_FS,
    defines,
    uniforms,
    side: THREE.DoubleSide,
    transparent: true,
    premultipliedAlpha: true, // thin rings can be bright and clear at once
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.renderOrder = 3;
  return mesh;
}

// Narrow rings turn slowly as a whole, and the arcs of Neptune race around it in ten and a half hours.
export function turnRings(b, d) {
  const u = b.rings.material.uniforms;
  THIN[b.id].forEach((r, i) => {
    if (!r.ae) return;
    const [x, z] = pericenter(b.id, r, d);
    u.uLean.value[i].set(x * r.ae, z * r.ae, (r.flare || 0) / r.ae);
  });
  if (b.id === 'neptune') u.uArc.value.set(...along(b.id, arcLongitude(d)));
}
