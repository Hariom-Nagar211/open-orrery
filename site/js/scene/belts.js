/* =====================================================================
   BELTS: every dot is a real object from JPL's Small-Body Database
   The main belt comes from astro/asteroids.js, where each asteroid has a name and more. Near-Earth asteroids, Trojans and the
   Kuiper belt are dots only: small-bodies.json holds their orbits of June 2026, with four small numbers for each that follow
   the slow pull of the planets, from a 200-year simulation (1900–2100).
   ===================================================================== */
import * as THREE from 'three';
import { EPOCH, TYPES, loadBelt } from '../astro/asteroids.js';
import { GAUSS } from '../astro/pull.js';
import { AU_TRUE, COMP_K, DEG, TAU, base64Bytes, smooth } from '../core/constants.js';
import { loadJSON } from '../core/files.js';
import { $ } from '../core/format.js';
import { app, state } from '../core/state.js';
import { camera, renderer, scene } from '../render/renderer.js';
import { BELT_VS, POINT_FS } from '../render/shaders.js';
import { pixelRadius } from '../view/labels.js';
import { planetDistScale } from '../view/update.js';
import { guest } from './asteroid.js';

// Typical distance from the Sun (AU) and absolute magnitude of a dot of middling brightness; colors for unknown, dark and
// bright surfaces. The colors of asteroids are real but stronger than life; near-Earth asteroids are orange to stand out.
const same = (c) => [c, c, c];
const LOOK = {
  main: { from: 2.7, H: 13.6, color: [[0.84, 0.78, 0.7], [0.66, 0.7, 0.76], [0.98, 0.79, 0.6]] }, // prettier-ignore
  neo: { from: 1.6, H: 16.2, color: same([1, 0.6, 0.34]) },
  trojans: { from: 5.2, H: 12.6, color: [[0.84, 0.7, 0.6], [0.8, 0.66, 0.58], [0.95, 0.78, 0.62]] }, // prettier-ignore
  kuiper: { from: 43, H: 7.2, color: same([0.6, 0.64, 0.76]) },
};
export const KINDS = Object.keys(LOOK);
const NAKED_EYE = 0; // with this exposure, dots of magnitude 6 to 7 are just about visible

function points(kind, n, epoch, fill) {
  const g = new THREE.BufferGeometry(),
    at = { aOrb: 4, aTilt: 4, aDrift: 4, aCol: 3 },
    lists = Object.fromEntries(Object.entries(at).map(([name, size]) => [name, new Float32Array(size * n)]));
  for (let i = 0; i < n; i++) {
    const { orb, tilt, drift, color } = fill(i);
    lists.aOrb.set(orb, 4 * i);
    lists.aTilt.set(tilt, 4 * i);
    lists.aDrift.set(drift, 4 * i);
    lists.aCol.set(LOOK[kind].color[color], 3 * i);
  }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * n), 3)); // Three.js counts the dots by this one
  for (const [name, size] of Object.entries(at)) g.setAttribute(name, new THREE.BufferAttribute(lists[name], size));
  const m = new THREE.ShaderMaterial({
    vertexShader: BELT_VS,
    fragmentShader: POINT_FS,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uDays: { value: 0 },
      uScaleT: { value: 0 },
      uCompK: { value: COMP_K },
      uAUTrue: { value: AU_TRUE },
      uPR: { value: renderer.getPixelRatio() },
      uOpacity: { value: 1 },
      uExposure: { value: 0 },
      uGuest: { value: -1 },
      uGuestAt: { value: new THREE.Vector4() },
    },
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  pts.userData = { epoch, count: n };
  scene.add(pts);
  return pts;
}

export async function buildBelts() {
  const [S, B] = await Promise.all([loadJSON('small-bodies.json'), loadBelt()]),
    D = new DataView(base64Bytes(S.data).buffer),
    nJ = (3034.74612775 / 36525) * DEG;
  // Dark: C, B, D and P. Bright: S, V, E and A. By their measured brightness where the type is not known.
  const dark = new Set(['C', 'B', 'D', 'P'].map((t) => TYPES.indexOf(t))),
    bright = new Set(['S', 'V', 'E', 'A'].map((t) => TYPES.indexOf(t)));
  const belts = {
    main: points('main', B.count, EPOCH, (i) => ({
      orb: [B.a[i], B.L[i], GAUSS / Math.pow(B.a[i], 1.5), B.H[i]],
      tilt: B.tilt.subarray(4 * i, 4 * i + 4),
      drift: B.drift.subarray(4 * i, 4 * i + 4),
      color: dark.has(B.type[i]) ? 1 : bright.has(B.type[i]) ? 2 : !B.albedo[i] ? 0 : B.albedo[i] < 0.1 ? 1 : 2,
    })),
  };
  let start = 0;
  for (const kind of KINDS.slice(1)) {
    const first = start;
    belts[kind] = points(kind, S.counts[kind], S.epoch, (i) => {
      const p = 24 * (first + i),
        a = D.getFloat32(p, true),
        u = (k) => D.getUint16(p + k, true) / 65536,
        e = (u(4) * 65536) / 65535,
        t = Math.tan(((u(6) * 65536) / 65535) * (Math.PI / 2)),
        node = u(8) * TAU,
        peri = u(10) * TAU;
      return {
        orb: [a, u(12) * TAU + peri, kind === 'trojans' ? nJ : GAUSS / Math.pow(a, 1.5), D.getUint8(p + 14) / 12 - 2],
        tilt: [e * Math.sin(peri), e * Math.cos(peri), t * Math.sin(node), t * Math.cos(node)],
        drift: [0, 1, 2, 3].map((k) => (D.getInt16(p + 16 + 2 * k, true) / 50) * DEG),
        color: D.getUint8(p + 15),
      };
    });
    start += S.counts[kind];
  }
  const c = (kind) => belts[kind].userData.count.toLocaleString('en-US');
  $('tg-belt').closest('label').title =
    `Real asteroids from JPL: ${c('main')} in the main belt, ${c('trojans')} Trojans sharing Jupiter\u2019s orbit, ${c('neo')} near-Earth asteroids (orange)`;
  $('tg-kuiper').closest('label').title =
    `${c('kuiper')} real objects from JPL. The gaps are parts of the sky that telescopes have searched less.`;
  return belts;
}

// The time, and an exposure that suits the distance from which the camera looks, as when taking a photograph.
export function updateBelts(belts) {
  for (const kind of KINDS) {
    const u = belts[kind].material.uniforms,
      { from, H } = LOOK[kind],
      far = Math.max(camera.position.length() / planetDistScale(from), from);
    // Close to a world the dots fade to what the naked eye would really see from there: at most a few, as faint stars.
    const near = app.focus ? smooth(20, 120, pixelRadius(app.focus)) : 0;
    u.uDays.value = state.days - belts[kind].userData.epoch;
    u.uScaleT.value = state.scaleT;
    u.uExposure.value = (H + 5 * Math.log10(from * far)) * (1 - near) + NAKED_EYE * near;
  }
  const u = belts.main.material.uniforms,
    b = guest();
  u.uGuest.value = b ? b.rock : -1;
  if (b) u.uGuestAt.value.set(b.trueAU.x, -b.trueAU.z, b.trueAU.y, 1 - smooth(1, 2.4, pixelRadius(b)));
}
