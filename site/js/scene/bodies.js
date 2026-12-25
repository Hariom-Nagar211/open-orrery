/* =====================================================================
   SCENE CONSTRUCTION
   ===================================================================== */
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { heliocentric, moonPeriod, moonVector, poleAt, toTDB } from '../astro/orbits.js';
import { COMP_R_EARTH, COMP_SUN_R, KM_TRUE, R_SUN_KM, TAU, base64Bytes } from '../core/constants.js';
import { loadJSON } from '../core/files.js';
import { app, bodies, byId, state } from '../core/state.js';
import { SUN_INFO } from '../data/bodies.js';
import { RELIEF } from '../data/sharper-maps.js';
import { inSky } from '../ground/state.js';
import { standing } from '../stand/state.js';
import { lookAtBody } from '../ground/view.js';
import { lookFrom } from '../stand/view.js';
import { detailUniforms, hasDetail, reliefUniforms } from '../render/detail.js';
import { poleFrame } from '../render/frames.js';
import { LOOKS, topOf } from '../render/looks.js';
import { TEX } from '../render/maps.js';
import { RINGS } from '../render/painted.js';
import { scene } from '../render/renderer.js';
import {
  CORONA_FS,
  CORONA_VS,
  HALO_FS,
  HALO_VS,
  ORBIT_FS,
  ORBIT_VS,
  PLANET_FS,
  PLANET_VS,
  RING_FS,
  RING_VS,
  SUN_FS,
  SUN_VS,
} from '../render/shaders.js';
import { SPOTS, grainTexture } from '../render/sun.js';
import { focusOn } from '../view/camera.js';

const SPHERE_HI = new THREE.SphereGeometry(1, 160, 96);
const SPHERE_MID = new THREE.SphereGeometry(1, 96, 64);
const SPHERE_LO = new THREE.SphereGeometry(1, 64, 40);

// Vesta, Ceres and Phobos: a globe whose every point sits at the distance from the center that spacecraft measured.
const SHAPES = {}; // filled by loadShapes()
export async function loadShapes() {
  Object.assign(SHAPES, await loadJSON('shapes.json'));
}
function shapedSphere(def) {
  const nx = 256,
    ny = 128,
    g = new THREE.SphereGeometry(1, nx, ny),
    r = new Uint16Array(base64Bytes(SHAPES[def.id]).buffer),
    p = g.attributes.position;
  for (let j = 0, k = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++, k++) {
      const q = r[j * nx + (i % nx)] / 100 / def.radius; // stored in units of 10 m
      p.setXYZ(k, p.getX(k) * q, p.getY(k) * q, p.getZ(k) * q);
    }
  g.computeVertexNormals();
  const n = g.attributes.normal,
    sum = new THREE.Vector3(),
    one = new THREE.Vector3(),
    row = nx + 1;
  const join = (ids) => {
    sum.set(0, 0, 0);
    for (const k of ids) sum.add(one.fromBufferAttribute(n, k));
    sum.normalize();
    for (const k of ids) n.setXYZ(k, sum.x, sum.y, sum.z);
  };
  for (let j = 1; j < ny; j++) join([j * row, j * row + nx]); // both sides of the seam
  for (const j of [0, ny]) join(Array.from({ length: row }, (_, i) => j * row + i));
  g.computeBoundingSphere();
  return g;
}

export function compRadius(km) {
  return COMP_R_EARTH * Math.sqrt(km / 6378.1);
}

export function makeLabel(body) {
  const el = document.createElement('div');
  el.className = 'label' + (body.kind === 'moon' ? ' moon' : '');
  el.innerHTML = `<span class="ldot" style="background:${body.color}"></span>${body.name}`;
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    if (inSky()) lookAtBody(body.id);
    else if (standing()) lookFrom(body.id);
    else focusOn(body);
  });
  const obj = new CSS2DObject(el);
  obj.center.set(0.5, 1.45);
  scene.add(obj);
  body.labelEl = el;
  body.label = obj;
}

function makeOrbitLine(color, points, fracs, opacity = 0.5) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute('aFrac', new THREE.Float32BufferAttribute(fracs, 1));
  const m = new THREE.ShaderMaterial({
    vertexShader: ORBIT_VS,
    fragmentShader: ORBIT_FS,
    transparent: true,
    depthWrite: false,
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity }, uCur: { value: 0 } },
  });
  const line = new THREE.Line(g, m);
  line.frustumCulled = false;
  line.renderOrder = -1;
  return line;
}
function makeAxis() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 1.7, 0, 0, 0, 0, 0, -1.7, 0], 3));
  g.setAttribute(
    'color',
    new THREE.Float32BufferAttribute([1, 0.45, 0.4, 1, 0.45, 0.4, 0.45, 0.7, 1, 0.45, 0.7, 1], 3),
  );
  const axis = new THREE.LineSegments(
    g,
    new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false }),
  );
  const eq = [];
  for (let i = 0; i <= 128; i++) {
    const t = (i / 128) * TAU;
    eq.push(Math.cos(t) * 1.25, 0, Math.sin(t) * 1.25);
  }
  const eg = new THREE.BufferGeometry();
  eg.setAttribute('position', new THREE.Float32BufferAttribute(eq, 3));
  const ring = new THREE.Line(
    eg,
    new THREE.LineBasicMaterial({ color: 0x9fb4d0, transparent: true, opacity: 0.35, depthWrite: false }),
  );
  const grp = new THREE.Group();
  grp.add(axis, ring);
  grp.visible = false;
  return grp;
}

function planetMaterial(opts) {
  const defines = {};
  if (opts.bump) {
    defines.HAS_BUMP = '';
    defines.BUMP_CH = opts.bumpCh || 'r';
  }
  if (opts.earth) defines.IS_EARTH = '';
  if (opts.ringShadow) defines.HAS_RINGSHADOW = '';
  const uniforms = {
    uMap: { value: opts.map },
    uSunRel: { value: new THREE.Vector3() },
    uCamRel: { value: new THREE.Vector3() },
    uAmbient: { value: 0.004 },
    uUmbraTint: { value: new THREE.Vector3(...(opts.umbra || [0, 0, 0])) },
    uDrift: { value: 0 },
    uGain: { value: opts.look.gain ?? 1 },
    uLunar: { value: opts.look.lunar ?? 0 },
    uShine: { value: new THREE.Vector4() },
    uOcc: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
    uOccN: { value: 0 },
    uSunAng: { value: 0.0047 },
  };
  if (opts.bump) {
    uniforms.uBump = { value: opts.bump };
    uniforms.uBumpScale = { value: opts.bumpScale ?? 2 };
  }
  if (opts.earth) {
    uniforms.uAux = { value: opts.water };
    uniforms.uNight = { value: opts.night };
    uniforms.uClouds = { value: opts.clouds };
    uniforms.uCloudy = { value: 1 };
    uniforms.uDay0 = { value: opts.clouds }; // stand-ins until a day is loaded, see render/earth-day.js
    uniforms.uDay1 = { value: opts.clouds };
    uniforms.uDay = { value: new THREE.Vector2() };
  }
  if (opts.ringShadow) {
    uniforms.uRingN = { value: new THREE.Vector3() };
    uniforms.uRingR = { value: new THREE.Vector2() };
    uniforms.uRingTex = { value: opts.ringTex };
  }
  if (opts.detail) {
    defines.HAS_DETAIL = '';
    Object.assign(uniforms, detailUniforms());
  }
  if (opts.relief) {
    defines.HAS_RELIEF = '';
    if (opts.shape) defines.HAS_SHAPE = '';
    Object.assign(uniforms, reliefUniforms());
  }
  if (opts.look.air) {
    defines.HAS_AIR = '';
    Object.assign(defines, airSteps(opts.look.air, 5));
    Object.assign(uniforms, airUniforms(opts.look.air));
  }
  return new THREE.ShaderMaterial({
    vertexShader: PLANET_VS,
    fragmentShader: PLANET_FS,
    defines,
    uniforms,
  });
}

// Haze as thick as Titan's needs more steps along the line of sight.
const airSteps = (air, n) => (air.haze[0] > 1 ? { THICK: '', AIR_STEPS: 2 * n + 2 } : { AIR_STEPS: n });
const airUniforms = ({ H, clear, haze, white, aim, layer }) => ({
  uClear: { value: new THREE.Vector3(...clear) },
  uHaze: { value: new THREE.Vector3(...haze) },
  uHazeWhite: { value: new THREE.Vector3(...white) },
  uHazeAim: { value: new THREE.Vector3(...aim) },
  uAir: { value: new THREE.Vector3(H, topOf({ H, layer }), 1) },
  uLayer: { value: new THREE.Vector2(...(layer || [0, 0])) },
  uPole: { value: new THREE.Vector3(0, 1, 0) },
  uSquash: { value: 1 },
});
// The air beyond the edge of the disk. It shares every value with the ground below except its depth, see updateUniforms().
function makeHalo(mat, look) {
  const shared = mat.uniforms;
  const mesh = new THREE.Mesh(
    SPHERE_MID,
    new THREE.ShaderMaterial({
      vertexShader: HALO_VS,
      fragmentShader: HALO_FS,
      defines: airSteps(look.air, 8),
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { ...shared, uR: { value: 1 }, uAir: { value: shared.uAir.value.clone() } },
    }),
  );
  mesh.userData.air = look.air;
  mesh.renderOrder = 2;
  return mesh;
}

function makeRings(def, tex) {
  const N = 512,
    pos = [],
    idx = [];
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * TAU,
      c = Math.cos(t),
      s = Math.sin(t);
    pos.push(c * def.inner, 0, s * def.inner, c * def.outer, 0, s * def.outer);
  }
  for (let i = 0; i < N; i++) {
    const a = 2 * i;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const m = new THREE.ShaderMaterial({
    vertexShader: RING_VS,
    fragmentShader: RING_FS,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uRingTex: { value: tex },
      uRange: { value: new THREE.Vector2(def.inner, def.outer) },
      uSunRel: { value: new THREE.Vector3() },
      uCamRel: { value: new THREE.Vector3() },
      uRingN: { value: new THREE.Vector3() },
      uPR: { value: 1 },
      uSunAng: { value: 0.001 },
      uGain: { value: def.gain },
      uDust: { value: def.dust },
    },
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.renderOrder = 3;
  return mesh;
}

export function buildSun() {
  const b = {
    id: 'sun',
    name: 'Sun',
    kind: 'star',
    key: '0',
    color: '#ffc35a',
    radius: R_SUN_KM,
    rC: COMP_SUN_R,
    rT: R_SUN_KM * KM_TRUE,
    info: SUN_INFO,
    type: SUN_INFO.type,
    pos: new THREE.Vector3(),
    trueAU: new THREE.Vector3(),
    viewFactor: 4.2,
  };
  b.frame = poleFrame(286.13, 63.87);
  b.pole = { W0: 84.176, Wd: 14.1844 };
  b.group = new THREE.Group();
  scene.add(b.group);
  b.tilt = new THREE.Group();
  b.tilt.quaternion.copy(b.frame.quat);
  b.group.add(b.tilt);
  b.mat = new THREE.ShaderMaterial({
    vertexShader: SUN_VS,
    fragmentShader: SUN_FS,
    defines: { SPOTS },
    uniforms: {
      uTime: { value: 0 },
      uGlow: { value: 1 },
      uCamRel: { value: new THREE.Vector3() },
      uGrain: { value: grainTexture() },
      uSpots: { value: Array.from({ length: SPOTS }, () => new THREE.Vector4()) },
      uSpotN: { value: 0 },
    },
  });
  b.mesh = new THREE.Mesh(SPHERE_MID, b.mat);
  b.mesh.userData.body = b;
  b.tilt.add(b.mesh);
  b.axis = makeAxis();
  b.tilt.add(b.axis);
  b.corona = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      vertexShader: CORONA_VS,
      fragmentShader: CORONA_FS,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uDisk: { value: 0.2 } },
    }),
  );
  b.corona.renderOrder = 1;
  scene.add(b.corona);
  makeLabel(b);
  bodies.push(b);
  byId.sun = b;
  app.sun = b;
}

export function buildPlanet(def) {
  const b = {
    ...def,
    kind: def.kind || (def.id === 'pluto' ? 'dwarf' : def.minor ? 'asteroid' : 'planet'),
    type: def.type,
    rC: compRadius(def.radius),
    rT: def.radius * KM_TRUE,
    pos: new THREE.Vector3(),
    trueAU: new THREE.Vector3(),
    moons: [],
    viewFactor: def.rings === 'saturn' ? 6.5 : def.rings === 'uranus' ? 5 : 4.2,
  };
  b.frame = poleFrame(...poleAt(def.pole, state.days));
  b.frameAt = state.days;
  b.group = new THREE.Group();
  scene.add(b.group);
  b.tilt = new THREE.Group();
  b.tilt.quaternion.copy(b.frame.quat);
  b.group.add(b.tilt);

  const t = TEX[def.id];
  const geom = def.shape ? shapedSphere(def) : ['earth', 'jupiter', 'saturn'].includes(def.id) ? SPHERE_HI : SPHERE_MID;
  b.mat = planetMaterial({
    map: t.map,
    bump: t.bump,
    bumpCh: t.bump === t.map ? 'a' : 'r',
    bumpScale: def.bump ?? 0,
    detail: hasDetail(def.id),
    relief: RELIEF.includes(def.id),
    shape: def.shape,
    earth: def.id === 'earth',
    water: t.water,
    night: t.night,
    ringShadow: def.rings === 'saturn',
    ringTex: def.rings ? TEX.rings[def.rings] : null,
    clouds: t.clouds,
    look: LOOKS[def.id] || {},
  });
  b.mesh = new THREE.Mesh(geom, b.mat);
  b.mesh.scale.set(1, 1 - def.flattening, 1);
  b.mesh.userData.body = b;
  b.tilt.add(b.mesh);

  if (t.under) b.veil = { over: t.map, under: t.under };
  if (LOOKS[def.id]?.air) {
    b.halo = makeHalo(b.mat, LOOKS[def.id]);
    b.tilt.add(b.halo);
  }
  if (def.rings) {
    const rd = RINGS[def.rings];
    b.rings = makeRings(rd, TEX.rings[def.rings]);
    b.ringDef = rd;
    b.tilt.add(b.rings);
  }
  b.axis = makeAxis();
  b.tilt.add(b.axis);
  b.orbitLine = makeOrbitLine(def.color, [0, 0, 0], [0], 0.55);
  scene.add(b.orbitLine);
  b.P = 360 / (b.el.L[1] / 36525);
  rebuildPlanetOrbit(b, toTDB(state.days));
  makeLabel(b);
  bodies.push(b);
  byId[b.id] = b;
}

// The orbit line follows the body's actual path over one period centered on time d.
export function rebuildPlanetOrbit(b, d) {
  sampleOrbit(b, d, Math.round(512 + 1024 * b.el.e[0]), (t) => {
    const h = heliocentric(b.id, b.el, t);
    return [h.x, h.y, h.z];
  });
}
export function rebuildMoonOrbit(b, d) {
  sampleOrbit(b, d, 256, (t) => {
    const v = moonVector(b.id, t);
    return [v[0] / b.a, v[1] / b.a, v[2] / b.a];
  });
}
function sampleOrbit(b, d, N, at) {
  const g = b.orbitLine.geometry;
  if (g.attributes.position.count !== N + 1) {
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + 1) * 3), 3));
    g.setAttribute(
      'aFrac',
      new THREE.BufferAttribute(
        Float32Array.from({ length: N + 1 }, (_, i) => i / N),
        1,
      ),
    );
  }
  const pts = g.attributes.position.array;
  for (let i = 0; i <= N; i++) {
    const e = at(d + (i / N - 0.5) * b.P);
    pts[3 * i] = e[0];
    pts[3 * i + 1] = e[2];
    pts[3 * i + 2] = -e[1];
  }
  g.attributes.position.needsUpdate = true;
  b.orbitBuiltAt = d;
}

export function buildMoon(def) {
  const parent = byId[def.parent];
  const b = {
    ...def,
    kind: 'moon',
    type: def.info.type,
    parentBody: parent,
    rC: Math.max(0.06, compRadius(def.radius)),
    rT: def.radius * KM_TRUE,
    pos: new THREE.Vector3(),
    trueAU: new THREE.Vector3(),
    viewFactor: 5,
  };
  b.P = moonPeriod(b.id);
  b.group = new THREE.Group();
  scene.add(b.group);
  const t = TEX[def.id];
  b.mat = planetMaterial({
    map: t.map,
    bump: t.bump,
    bumpCh: t.bump === t.map ? 'a' : 'r',
    bumpScale: def.bump ?? 0,
    detail: hasDetail(def.id),
    relief: RELIEF.includes(def.id),
    shape: def.shape,
    umbra: def.id === 'moon' ? [0.3, 0.07, 0.02] : null,
    look: LOOKS[def.id] || {},
  });
  b.mesh = new THREE.Mesh(def.shape ? shapedSphere(def) : def.id === 'moon' ? SPHERE_MID : SPHERE_LO, b.mat);
  b.mesh.userData.body = b;
  b.group.add(b.mesh);
  if (t.under) b.veil = { over: t.map, under: t.under };
  if (LOOKS[def.id]?.air) {
    b.halo = makeHalo(b.mat, LOOKS[def.id]);
    b.group.add(b.halo);
  }
  b.orbitPivot = new THREE.Group(); // carries the orbit line, in units of the mean distance
  b.orbitLine = makeOrbitLine('#8fa0b8', [0, 0, 0], [0], 0.45);
  rebuildMoonOrbit(b, toTDB(state.days));
  b.orbitPivot.add(b.orbitLine);
  scene.add(b.orbitPivot);
  makeLabel(b);
  parent.moons.push(b);
  bodies.push(b);
  byId[b.id] = b;
}
