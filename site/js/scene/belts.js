import * as THREE from 'three';
import { AU_TRUE, COMP_K, DEG, TAU, base64Bytes, clamp } from '../core/constants.js';
import { loadJSON } from '../core/files.js';
import { $ } from '../core/format.js';
import { renderer, scene } from '../render/renderer.js';
import { BELT_VS, POINT_FS } from '../render/shaders.js';

// Belts: every dot is a real object from JPL's Small-Body Database. Its orbit is that of June 2026, and four small
// numbers per asteroid follow the slow pull of the planets on it, from a 200-year simulation (1900–2100).
export async function buildBelts() {
  const S = await loadJSON('small-bodies.json'),
    bytes = base64Bytes(S.data).buffer,
    D = new DataView(bytes),
    nJ = (3034.74612775 / 36525) * DEG;
  const LOOK = {
    // [faintest H, dot size range, brightness], colors for unknown / dark / bright surfaces
    main: {
      H: 13.7,
      color: [
        [0.86, 0.79, 0.7],
        [0.66, 0.7, 0.76],
        [0.98, 0.79, 0.6],
      ],
      gain: 0.5,
    },
    neo: {
      H: 18,
      color: [
        [1, 0.6, 0.34],
        [1, 0.6, 0.34],
        [1, 0.6, 0.34],
      ],
      gain: 0.62,
    },
    trojans: {
      H: 13.8,
      color: [
        [0.84, 0.7, 0.6],
        [0.8, 0.66, 0.58],
        [0.95, 0.78, 0.62],
      ],
      gain: 0.5,
    },
    kuiper: {
      H: 9.5,
      color: [
        [0.6, 0.64, 0.76],
        [0.6, 0.64, 0.76],
        [0.6, 0.64, 0.76],
      ],
      gain: 0.75,
    },
  };
  let start = 0;
  const make = (kind) => {
    const n = S.counts[kind],
      L = LOOK[kind],
      A = new Float32Array(4 * n),
      B = new Float32Array(4 * n),
      F = new Float32Array(4 * n),
      Cc = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) {
      const p = 24 * (start + i),
        a = D.getFloat32(p, true),
        u = (k) => D.getUint16(p + k, true),
        peri = (u(10) / 65536) * TAU,
        H = D.getUint8(p + 14) / 12 - 2;
      A.set([a, u(4) / 65535, (u(6) / 65535) * Math.PI, (u(8) / 65536) * TAU], 4 * i);
      const big = clamp((L.H - H) / 9, 0, 1); // larger objects get larger, brighter dots
      B.set(
        [
          peri,
          (u(12) / 65536) * TAU + peri,
          kind === 'trojans' ? nJ : 0.01720209895 / Math.pow(a, 1.5),
          1.15 + 2.6 * big,
        ],
        4 * i,
      );
      for (let k = 0; k < 4; k++) F[4 * i + k] = (D.getInt16(p + 16 + 2 * k, true) / 50) * DEG;
      const g = L.gain * (0.75 + 0.9 * big);
      Cc.set(
        L.color[D.getUint8(p + 15)].map((c) => c * g),
        3 * i,
      );
    }
    start += n;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * n), 3));
    g.setAttribute('aOrbA', new THREE.BufferAttribute(A, 4));
    g.setAttribute('aOrbB', new THREE.BufferAttribute(B, 4));
    g.setAttribute('aFit', new THREE.BufferAttribute(F, 4));
    g.setAttribute('aCol', new THREE.BufferAttribute(Cc, 3));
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
      },
    });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    pts.userData.epoch = S.epoch;
    pts.userData.count = n;
    scene.add(pts);
    return pts;
  };
  const b = { main: make('main'), neo: make('neo'), trojans: make('trojans'), kuiper: make('kuiper') };
  const c = (k) => S.counts[k].toLocaleString('en-US');
  $('tg-belt').closest('label').title =
    `Real asteroids from JPL: ${c('main')} in the main belt, ${c('trojans')} Trojans sharing Jupiter\u2019s orbit, ${c('neo')} near-Earth asteroids (orange)`;
  $('tg-kuiper').closest('label').title =
    `${c('kuiper')} real objects from JPL. The gaps are parts of the sky that telescopes have searched less.`;
  return b;
}
