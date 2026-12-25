import * as THREE from 'three';
import { CRAFT, legPosition, toTDB } from '../astro/orbits.js';
import { AU_KM, AU_TRUE, COMP_K, DEG, TAU, eclToThree, geo, mulberry32, smooth } from '../core/constants.js';
import { app, state } from '../core/state.js';
import { camera, renderer, scene } from '../render/renderer.js';
import { COMA_FS, COMA_VS, TAIL_FS, TAIL_VS } from '../render/shaders.js';
import { vlen } from './spacecraft.js';

// ---------- Tails ----------
// Dust: grains leave the nucleus and sunlight pushes them outward, so each feels a slightly weaker Sun and falls behind.
// Their positions come from integrating that motion for a grid of ages and grain sizes. Gas: blown straight back by the solar wind.
const GM_SUN = 132712440018; // km³/s²
const DUST_N = 2600,
  GAS_N = 1800,
  AGES = 16,
  SIZES = 7,
  MAX_AGE = 48; // days
const activityAt = (r) => 1 - smooth(1.2, 5, r); // ice only turns to gas in warm sunlight (r in AU)
const gasLength = (c, r) => Math.min(0.6, 0.25 * Math.pow(r, -1.6)) * activityAt(r) * c.lively; // AU, typical of bright comets
export function buildTail(c) {
  if (!c.lively) {
    c.tail = null;
    return;
  }
  const N = DUST_N + GAS_N,
    rnd = mulberry32(1682),
    g = new THREE.BufferGeometry(),
    look = new Float32Array(4 * N),
    seeds = [];
  for (let i = 0; i < N; i++) {
    const z = 2 * rnd() - 1,
      a = TAU * rnd(),
      q = Math.sqrt(1 - z * z),
      k = Math.cbrt(rnd());
    const dust = i < DUST_N;
    seeds.push({
      dust,
      age: Math.pow((i * 0.7548776662) % 1, 1.35),
      beta: Math.pow((i * 0.569840291) % 1, 1.5),
      spread: [q * Math.cos(a) * k, q * Math.sin(a) * k, z * k],
      ray: Math.floor(rnd() * 9),
    });
    look.set(dust ? [1, 0.86, 0.64] : [0.26, 0.5, 1], 4 * i);
  }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * N), 3));
  g.setAttribute('aLook', new THREE.BufferAttribute(look, 4));
  g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(N), 1));
  const points = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      vertexShader: TAIL_VS,
      fragmentShader: TAIL_FS,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uComet: { value: new THREE.Vector3() },
        uScale: { value: 0 },
        uCompK: { value: COMP_K },
        uAUTrue: { value: AU_TRUE },
        uView: { value: 1000 },
        uMaxPx: { value: 64 },
      },
    }),
  );
  const coma = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      vertexShader: COMA_VS,
      fragmentShader: COMA_FS,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uGain: { value: 1 } },
    }),
  );
  points.frustumCulled = coma.frustumCulled = false;
  points.renderOrder = coma.renderOrder = 3;
  points.visible = coma.visible = false;
  scene.add(points, coma);
  c.tail = { points, coma, seeds, at: null, r: 99, length: 0 };
}
function shapeTail(c, d) {
  const T = c.tail,
    leg = CRAFT[c.id].legs[0],
    now = legPosition(leg, d),
    grid = [],
    g = T.points.geometry,
    h = 0.01;
  // Close to the Sun the pull changes quickly, so take smaller steps there.
  let low = Infinity;
  for (let age = 0; age <= MAX_AGE; age += 4)
    low = Math.min(low, vlen(legPosition(leg, Math.max(leg.t0, d - age))) / AU_KM);
  const stride = 2 * Math.min(1, Math.pow(low / 0.55, 1.5));
  // state of the comet when each grain left it
  for (let j = 0; j < AGES; j++) {
    const age = MAX_AGE * Math.pow(j / (AGES - 1), 1.5),
      t0 = Math.max(leg.t0 + 2 * h, d - age),
      p0 = legPosition(leg, t0),
      a = legPosition(leg, t0 - h),
      b = legPosition(leg, t0 + h);
    const v0 = [0, 1, 2].map((i) => (b[i] - a[i]) / (2 * h * 86400)),
      row = [];
    for (let k = 0; k < SIZES; k++) {
      const mu = GM_SUN * (1 - 0.02 - (0.75 * k) / (SIZES - 1)),
        n = Math.max(1, Math.ceil((d - t0) / stride)),
        dt = ((d - t0) * 86400) / n;
      let [x, y, z] = p0,
        [u, v, w] = v0;
      const acc = () => {
        const r2 = x * x + y * y + z * z,
          q = -mu / (r2 * Math.sqrt(r2));
        return [q * x, q * y, q * z];
      };
      let A = acc();
      for (let s = 0; s < n; s++) {
        // velocity Verlet
        x += u * dt + 0.5 * A[0] * dt * dt;
        y += v * dt + 0.5 * A[1] * dt * dt;
        z += w * dt + 0.5 * A[2] * dt * dt;
        const B = acc();
        u += 0.5 * (A[0] + B[0]) * dt;
        v += 0.5 * (A[1] + B[1]) * dt;
        w += 0.5 * (A[2] + B[2]) * dt;
        A = B;
      }
      row.push([(x - now[0]) / AU_KM, (y - now[1]) / AU_KM, (z - now[2]) / AU_KM]);
    }
    grid.push({ row, age, act: activityAt(vlen(p0) / AU_KM) / Math.max(0.35, (vlen(p0) / AU_KM) ** 2) });
  }
  const r = vlen(now) / AU_KM,
    L = gasLength(c, r),
    p1 = legPosition(leg, Math.min(leg.t1, d + h)),
    p2 = legPosition(leg, Math.max(leg.t0, d - h));
  const back = [0, 1, 2].map((i) => (now[i] / (r * AU_KM)) * 400 - (p1[i] - p2[i]) / (2 * h * 86400)),
    bl = vlen(back),
    dir = back.map((x) => x / bl);
  const s1 = [-dir[1], dir[0], 0],
    sl = Math.hypot(s1[0], s1[1]) || 1,
    e1 = s1.map((x) => x / sl),
    e2 = [dir[1] * e1[2] - dir[2] * e1[1], dir[2] * e1[0] - dir[0] * e1[2], dir[0] * e1[1] - dir[1] * e1[0]];
  const P = g.attributes.position.array,
    C = g.attributes.aLook.array,
    S = g.attributes.aSize.array,
    act = activityAt(r) * c.lively;
  T.seeds.forEach((q, i) => {
    let x, y, z, bright, size;
    if (q.dust) {
      const fj = q.age * (AGES - 1.001),
        j = Math.floor(fj),
        t = fj - j,
        fk = q.beta * (SIZES - 1.001),
        k = Math.floor(fk),
        s = fk - k,
        G = grid[j],
        H = grid[j + 1];
      const at = (m) =>
        (G.row[k][m] * (1 - s) + G.row[k + 1][m] * s) * (1 - t) + (H.row[k][m] * (1 - s) + H.row[k + 1][m] * s) * t;
      const age = G.age * (1 - t) + H.age * t,
        puff = (0.45 * age * 86400) / AU_KM; // grains leave at up to 0.45 km/s
      x = at(0) + q.spread[0] * puff;
      y = at(1) + q.spread[1] * puff;
      z = at(2) + q.spread[2] * puff;
      const far = Math.hypot(x, y, z);
      size = 0.006 + 0.28 * far;
      bright =
        0.045 *
        c.lively *
        (G.act * (1 - t) + H.act * t) *
        Math.pow(1 - q.age, 1.6) *
        (0.12 + 0.88 * smooth(0, 0.09, far)); // grains pile up near the head
    } else {
      const s = q.age,
        a = (q.ray / 9) * TAU * 2,
        w = L * (0.012 + 0.045 * s),
        f = Math.cos(a) * w + q.spread[0] * w * 0.5,
        k = Math.sin(a) * w + q.spread[1] * w * 0.5;
      x = dir[0] * L * s + e1[0] * f + e2[0] * k;
      y = dir[1] * L * s + e1[1] * f + e2[1] * k;
      z = dir[2] * L * s + e1[2] * f + e2[2] * k;
      size = L * (0.035 + 0.1 * s);
      bright = (0.036 * act * Math.pow(1 - s, 2.2) * (0.25 + 0.75 * smooth(0, 0.25, s))) / Math.max(0.6, r);
    }
    P[3 * i] = x;
    P[3 * i + 1] = z;
    P[3 * i + 2] = -y;
    C[4 * i + 3] = bright;
    S[i] = size;
  });
  for (const k of ['position', 'aLook', 'aSize']) g.attributes[k].needsUpdate = true;
  T.at = d;
  T.r = r;
  T.length = L;
}
export function updateTail(c, cam) {
  if (!c.tail) return;
  const T = c.tail,
    d = toTDB(state.days);
  if (!c.alive || !c.shown || app.scope) {
    T.points.visible = T.coma.visible = false;
    return;
  }
  const r = vlen(c.km) / AU_KM,
    act = activityAt(r) * Math.sqrt(c.lively);
  if (act <= 0) {
    T.points.visible = T.coma.visible = false;
    T.length = 0;
    T.at = null;
    return;
  }
  if (T.at === null || Math.abs(d - T.at) > 0.01) shapeTail(c, d);
  const view = renderer.domElement.height / 2 / Math.tan((camera.fov * DEG) / 2),
    u = T.points.material.uniforms,
    dist = cam.distanceTo(c.pos);
  T.points.visible = T.coma.visible = true;
  T.points.position.copy(c.pos);
  T.coma.position.copy(c.pos);
  T.coma.quaternion.copy(camera.quaternion);
  eclToThree(c.km[0] / AU_KM, c.km[1] / AU_KM, c.km[2] / AU_KM, u.uComet.value);
  u.uScale.value = state.scaleT;
  u.uView.value = view;
  u.uMaxPx.value = 64 * renderer.getPixelRatio();
  // Coma: about 150,000 km across the bright part, with a minimum size on screen; it thins out once the camera is inside it.
  const real = 0.003 * act * geo(COMP_K / Math.sqrt(r), AU_TRUE, state.scaleT),
    size = Math.max(real, dist * 0.05 * Math.sqrt(act));
  T.coma.scale.setScalar(size);
  T.coma.material.uniforms.uGain.value = 1.1 * act * smooth(0.02, 0.8, dist / real);
}
const tailUnits = (c) => {
  // drawn length of the tail
  const r = vlen(c.km) / AU_KM,
    L = Math.max(gasLength(c, r), 0.03 * activityAt(r));
  return geo(COMP_K * (Math.sqrt(r + L) - Math.sqrt(r)), L * AU_TRUE, state.scaleT);
};
const showsTail = (c) => c.tail && activityAt(vlen(c.km) / AU_KM) > 0.15;
export const viewDistance = (c) => Math.max(c.R * c.viewFactor, showsTail(c) ? tailUnits(c) * 2.4 : 0);
// Look across the orbit so the tail is seen from the side; far from the Sun, look at the nucleus with the Sun behind it.
export function tailView(c) {
  const out = c.pos.clone().sub(app.sun.pos).normalize(),
    up = new THREE.Vector3(0, 1, 0),
    side = up.clone().cross(out).normalize();
  if (!showsTail(c)) return out.multiplyScalar(-0.75).addScaledVector(side, 0.6).addScaledVector(up, 0.25).normalize();
  return side.multiplyScalar(0.62).addScaledVector(up, 0.75).addScaledVector(out, 0.15).normalize();
}
