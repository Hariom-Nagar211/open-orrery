/* =====================================================================
   THE CORONA: the thin, hot gas around the Sun, shaped by its field
   sun/magnet.js works out the field; this file turns it into a small map of directions that the shader reads.
   ===================================================================== */
import * as THREE from 'three';
import { app } from '../core/state.js';
import { touch } from '../core/layout.js';
import { N_LAT, N_LON, SHELLS, shell } from '../astro/sunfield.js';
import { follow } from '../astro/sunlines.js';
import { CORONA_FS, CORONA_VS } from '../render/sun-shaders.js';
import { mulberry32 } from '../core/constants.js';

export const BLASTS = 2; // clouds on their way out at once
export const WIDE = 5; // solar radii from the middle to the edge of the square

const shape = new THREE.DataTexture(
  new Uint8Array(N_LON * N_LAT * 4),
  N_LON,
  N_LAT,
  THREE.RGBAFormat,
  THREE.UnsignedByteType,
);
shape.wrapS = THREE.RepeatWrapping;
shape.minFilter = shape.magFilter = THREE.LinearFilter;

// Rays: noise that repeats around the Sun, in two channels, finer along the longitude than in latitude.
function rayTexture(W = 512, H = 256) {
  const rnd = mulberry32(23),
    d = new Uint8Array(W * H * 2);
  const noise = (nx, ny) => {
    const v = Float32Array.from({ length: nx * (ny + 1) }, rnd);
    return (x, y) => {
      const X = x * nx,
        Y = Math.min(ny - 1e-6, y * ny),
        i = Math.floor(X),
        j = Math.floor(Y),
        s = (t) => t * t * (3 - 2 * t),
        fx = s(X - i),
        fy = s(Y - j),
        at = (a, b) => v[(b % (ny + 1)) * nx + (a % nx)];
      return (
        (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy
      );
    };
  };
  for (const channel of [0, 1]) {
    const layers = [
      [0.4, noise(24, 14)],
      [0.3, noise(56, 30)],
      [0.2, noise(120, 64)],
      [0.1, noise(250, 128)],
    ];
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const v = layers.reduce((a, [k, n]) => a + k * n(x / W, y / H), 0);
        d[2 * (y * W + x) + channel] = Math.max(0, Math.min(255, 255 * (0.5 + (v - 0.5) * 2.4)));
      }
  }
  const t = new THREE.DataTexture(d, W, H, THREE.RGFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export function buildCorona() {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      vertexShader: CORONA_VS,
      fragmentShader: CORONA_FS,
      defines: { STEPS: touch() ? 12 : 22, BLASTS },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uDisk: { value: 0.2 },
        uEyes: { value: 0 },
        uPearl: { value: 0 },
        uExposure: { value: 1 },
        uKnown: { value: 0 },
        uEye: { value: new THREE.Vector3(0, 0, 10) },
        uRight: { value: new THREE.Vector3() },
        uUp: { value: new THREE.Vector3() },
        uShape: { value: shape },
        uRays: { value: rayTexture() },
        uBlast: { value: Array.from({ length: BLASTS }, () => new THREE.Vector4(0, 1, 0, 1)) },
        uForce: { value: new Float32Array(BLASTS) },
      },
    }),
  );
  m.renderOrder = 1;
  return m;
}

// The map of directions, worked out from the field. Yields often.
export function* shapeOf(field) {
  const out = new Float32Array(N_LON * N_LAT * 4),
    size = N_LON * N_LAT;
  let mid = 0,
    low = 0;
  while (shell(mid) < 1.4) mid++;
  while (shell(low) < 1.06) low++;
  const typical = (k) => {
    let s = 0;
    for (let i = 0; i < size; i++) s += Math.abs(field.br[k * size + i]);
    return s / size || 1;
  };
  const tMid = typical(mid),
    tTop = typical(SHELLS - 1);
  for (let j = 0; j < N_LAT; j++)
    for (let i = 0; i < N_LON; i++) {
      const g = j * N_LON + i,
        q = low * size + g,
        o = 4 * ((N_LAT - 1 - j) * N_LON + i); // rows of a texture run from the south
      out[o] = Math.min(1, Math.hypot(field.br[q], field.bt[q], field.bp[q]) / 60) ** 0.6;
      out[o + 2] = 0.5 + 0.25 * Math.max(-2, Math.min(2, field.br[mid * size + g] / tMid));
      out[o + 3] = 0.5 + 0.25 * Math.max(-2, Math.min(2, field.br[(SHELLS - 1) * size + g] / tTop));
    }
  yield;
  // Where do lines leave the Sun for good? Asked at every third place, and spread smoothly between.
  const w = N_LON / 3,
    h = N_LAT / 3,
    open = new Float32Array(w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const t = ((j + 0.5) / h) * Math.PI,
        f = ((i + 0.5) / w) * 2 * Math.PI,
        at = [Math.sin(t) * Math.cos(f), Math.cos(t), -Math.sin(t) * Math.sin(f)].map((v) => v * 1.01),
        up = field.br[Math.min(size - 1, (j * 3 + 1) * N_LON + i * 3 + 1)] > 0 ? 1 : -1;
      open[j * w + i] = +follow(field, at, up).open;
    }
    yield;
  }
  const at = (j, i) => open[Math.max(0, Math.min(h - 1, j)) * w + ((i + w) % w)];
  for (let j = 0; j < N_LAT; j++)
    for (let i = 0; i < N_LON; i++) {
      const y = (j + 0.5) / 3 - 0.5,
        x = (i + 0.5) / 3 - 0.5,
        b = Math.floor(y),
        a = Math.floor(x),
        fy = y - b,
        fx = x - a;
      out[4 * ((N_LAT - 1 - j) * N_LON + i) + 1] =
        (at(b, a) * (1 - fx) + at(b, a + 1) * fx) * (1 - fy) + (at(b + 1, a) * (1 - fx) + at(b + 1, a + 1) * fx) * fy;
    }
  return out;
}

let now = null,
  goal = null;
export const setShape = (map) => (goal = map);

const _q = new THREE.Quaternion();
// Every frame, after the square has been placed and turned to the camera.
export function updateCorona(t, dt, { eyes, pearl, eye, half, exposure }) {
  const { corona, mesh } = app.sun,
    u = corona.material.uniforms;
  u.uTime.value = t;
  u.uEyes.value = eyes;
  u.uPearl.value = pearl;
  u.uExposure.value = exposure;
  u.uEye.value.copy(eye);
  mesh.getWorldQuaternion(_q).invert().multiply(corona.quaternion);
  u.uRight.value.set(half, 0, 0).applyQuaternion(_q);
  u.uUp.value.set(0, half, 0).applyQuaternion(_q);
  if (!goal) return;
  // From one day's corona to the next, smoothly.
  const first = !now;
  now ??= goal.slice();
  u.uKnown.value = Math.min(1, u.uKnown.value + dt / 1.5);
  if (now === goal) return;
  let far = 0;
  const step = first ? 1 : Math.min(1, dt * 1.6);
  for (let i = 0; i < now.length; i++) {
    const d = goal[i] - now[i];
    now[i] += d * step;
    if (Math.abs(d) > far) far = Math.abs(d);
    shape.image.data[i] = now[i] * 255;
  }
  shape.needsUpdate = true;
  if (far < 0.004) now = goal;
}
