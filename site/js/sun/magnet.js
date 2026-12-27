/* =====================================================================
   THE SUN'S FIELD MADE VISIBLE: glowing loops, and prominences hanging in it
   Where they stand comes from NASA's maps of the field (astro/sunfield.js). When the date changes, the field is worked out
   anew, a few milliseconds in every picture, and the new loops fade in over the old ones.
   ===================================================================== */
import * as THREE from 'three';
import { touch } from '../core/layout.js';
import { app, state } from '../core/state.js';
import { N_LAT, N_LON, fieldAbove, loadField, mapped, surfaceFromSpots, surfaceOn } from '../astro/sunfield.js';
import { POINTS, linesOf, neutralLines } from '../astro/sunlines.js';
import { LOOP_FS, LOOP_VS, PROMINENCE_FS, PROMINENCE_VS } from '../render/sun-shaders.js';
import { setShape, shapeOf } from './corona.js';
import { FLARES, spotsOf, sunspotsNow } from '../render/sun.js';

const BUDGET = 4, // ms in each picture
  FADE = 1.6, // seconds
  ROWS = 10;
export const magnet = {
  field: null, // see fieldAbove()
  grid: null, // the field at the surface
  days: NaN, // the day it was worked out for
  from: null, // true: a map, 'late': the newest map, a few weeks old, 'spots': only from the spots recorded that day
  seen: 0, // 0 to 1: how much of it is shown
};
let maps = null,
  asked = 0,
  job = null,
  sets = []; // the loops and prominences on show; the last is the newest
const shared = {
  uTime: { value: 0 },
  uPixel: { value: 0.001 },
  uFlare: { value: Array.from({ length: FLARES }, () => new THREE.Vector4()) },
  uEye: { value: new THREE.Vector3() },
};
export const flareLights = shared.uFlare.value;

const yearOf = (days) => 2000 + days / 365.25;

function* work(days) {
  const from = maps && mapped(days, maps),
    spots = sunspotsNow(days) || [];
  const grid = from ? surfaceOn(days, maps) : surfaceFromSpots(spots, spotsOf, yearOf(days));
  yield;
  const field = yield* fieldAbove(grid);
  const lines = yield* linesOf(field, touch() ? 260 : 520),
    clouds = neutralLines(field, 9);
  yield;
  const shape = yield* shapeOf(field);
  return { days, from: from || 'spots', grid, field, lines, clouds, shape };
}

function loopMesh(lines) {
  const n = lines.length * POINTS * 2,
    at = new Float32Array(n * 3),
    along = new Float32Array(n * 3),
    info = new Float32Array(n * 4),
    kind = new Float32Array(n * 2),
    index = new Uint32Array(lines.length * (POINTS - 1) * 6);
  let v = 0,
    q = 0;
  for (const l of lines) {
    const p = l.points,
      strong = Math.min(1, l.strong / 420);
    for (let k = 0; k < POINTS; k++) {
      const a = 3 * Math.max(0, k - 1),
        b = 3 * Math.min(POINTS - 1, k + 1);
      for (const side of [-1, 1]) {
        for (let c = 0; c < 3; c++) {
          at[3 * v + c] = p[3 * k + c];
          along[3 * v + c] = p[b + c] - p[a + c];
        }
        info.set([k / (POINTS - 1), side, strong, l.rank], 4 * v);
        kind.set([l.open ? 1 : 0, l.length], 2 * v);
        v++;
      }
      if (k) {
        index.set([v - 4, v - 3, v - 2, v - 2, v - 3, v - 1], q);
        q += 6;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setAttribute('aAlong', new THREE.BufferAttribute(along, 3));
  g.setAttribute('aLine', new THREE.BufferAttribute(info, 4));
  g.setAttribute('aKind', new THREE.BufferAttribute(kind, 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      vertexShader: LOOP_VS,
      fragmentShader: LOOP_FS,
      defines: { FLARES },
      uniforms: { ...shared, uFade: { value: 0 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }),
  );
}
function cloudMesh(clouds) {
  const at = [],
    sheet = [],
    index = [];
  for (const c of clouds) {
    const first = at.length / 3,
      own = ((c.id * 0.618034) % 1) + 0.01,
      high = (0.05 + 0.075 * own) * Math.min(1, 0.45 + c.length);
    for (let k = 0; k < POINTS; k++)
      for (let r = 0; r < ROWS; r++) {
        at.push(c.points[3 * k], c.points[3 * k + 1], c.points[3 * k + 2]);
        sheet.push(k / (POINTS - 1), r / (ROWS - 1), high, own);
        if (k && r) {
          const v = first + k * ROWS + r;
          index.push(v - ROWS - 1, v - ROWS, v - 1, v - 1, v - ROWS, v);
        }
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('aSheet', new THREE.Float32BufferAttribute(sheet, 4));
  g.setIndex(index);
  return new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      vertexShader: PROMINENCE_VS,
      fragmentShader: PROMINENCE_FS,
      uniforms: { ...shared, uFade: { value: 0 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      // Light added and light taken away in one step.
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
  );
}
function show(done) {
  setShape(done.shape);
  Object.assign(magnet, { field: done.field, grid: done.grid, days: done.days, from: done.from });
  const group = new THREE.Group();
  group.add(cloudMesh(done.clouds), loopMesh(done.lines));
  for (const m of group.children) {
    m.frustumCulled = false;
    m.raycast = () => {};
    m.renderOrder = 2;
  }
  app.sun.mesh.add(group);
  sets.push({ group, fade: 0 });
  const map = app.sun.mat.uniforms.uField.value;
  for (let i = 0; i < N_LAT * N_LON; i++) {
    // Rows of a texture run from the south.
    const from = (N_LAT - 1 - Math.floor(i / N_LON)) * N_LON + (i % N_LON);
    map.image.data[i] = Math.min(255, 255 * Math.sqrt(Math.abs(done.grid[from]) / 500));
  }
  map.needsUpdate = true;
}
const drop = (set) => {
  set.group.removeFromParent();
  for (const m of set.group.children) {
    m.geometry.dispose();
    m.material.dispose();
  }
};

let last = 0;
// Every frame. `near`: the Sun is large enough on the screen. `eyes`: 1 = only what eyes would see.
export function updateMagnet(now, near, eyes, eye, pixel) {
  const dt = Math.min(0.1, now - last);
  last = now;
  if (near && !maps && (!asked || now - asked > 60)) {
    asked = now;
    loadField().then(
      (m) => (maps = m),
      (err) => console.warn('The maps of the Sun’s field could not be loaded.', err),
    );
  }
  shared.uTime.value = now;
  shared.uEye.value.copy(eye);
  shared.uPixel.value = pixel;
  const spots = sunspotsNow(state.days);
  if (near && maps && spots !== undefined) {
    if (!job && !(Math.abs(state.days - magnet.days) < 0.4)) job = work(state.days);
    const end = performance.now() + BUDGET;
    while (job && performance.now() < end) {
      const step = job.next();
      if (!step.done) continue;
      job = null;
      show(step.value);
    }
  }
  magnet.seen += Math.max(-dt, Math.min(dt, (near ? 1 - eyes : 0) - magnet.seen));
  const newest = sets.at(-1);
  for (const s of sets) {
    s.fade = Math.max(0, Math.min(1, s.fade + (s === newest ? dt : -dt) / FADE));
    s.group.visible = s.fade * magnet.seen > 0;
    for (const m of s.group.children) m.material.uniforms.uFade.value = s.fade * magnet.seen;
  }
  sets = sets.filter((s) => s === newest || s.fade > 0 || drop(s));
}
