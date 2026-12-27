/* =====================================================================
   THE ASTEROID YOU VISIT
   All others are dots. The chosen one becomes a body like Vesta: with its measured shape and rotation where these are known
   (28 of them, from DAMIT), else as a plain ball of its size. It joins the list of bodies when you come and leaves it after.
   ===================================================================== */
import * as THREE from 'three';
import { Path, TYPES, belt } from '../astro/asteroids.js';
import { toTDB } from '../astro/orbits.js';
import { KM_TRUE, base64Bytes, clamp, eclToThree } from '../core/constants.js';
import { loadJSON } from '../core/files.js';
import { app, bodies, byId, state } from '../core/state.js';
import { TINTS } from '../data/asteroids.js';
import { camera, scene } from '../render/renderer.js';
import { displayRadius, planetDistScale, turnBody } from '../view/update.js';
import { BALL, compRadius, dressBody, makeLabel, sampleOrbit } from './bodies.js';

const KEPT = 6; // asteroids kept ready for a return
const made = new Map();
let shapes = null, // on their way
  ready = null; // here

export const indexOf = (number) => {
  let a = 0,
    b = belt.count - 1; // the list is sorted by number
  while (a < b) {
    const m = (a + b) >> 1;
    if (belt.number[m] < number) a = m + 1;
    else b = m;
  }
  return belt.number[a] === number ? a : -1;
};
export const nameOf = (i) => belt.name[i] || `Asteroid ${belt.number[i]}`;
// Diameter in km. Without a measurement it follows from the brightness, for ground that reflects an average 14% of the light.
export const sizeOf = (i) =>
  ready?.[belt.number[i]]?.km ||
  belt.km[i] ||
  (1329 / Math.sqrt(belt.albedo[i] || 0.14)) * Math.pow(10, -belt.H[i] / 5);

// The world with this name in a link: 'mars', or 'asteroid-216'. Undefined if there is none.
export function worldNamed(id) {
  if (Object.hasOwn(byId, id)) return byId[id];
  const number = belt && /^asteroid-([1-9]\d{0,6})$/.exec(id)?.[1],
    i = number ? indexOf(+number) : -1;
  return i < 0 ? undefined : asteroid(i);
}

// Asteroid number i of the list, as a body to fly to.
export function asteroid(i) {
  const id = `asteroid-${belt.number[i]}`;
  if (made.has(id)) return made.get(id);
  const radius = sizeOf(i) / 2,
    b = {
      id,
      rock: i,
      name: nameOf(i),
      kind: 'asteroid',
      type: `Asteroid ${belt.number[i]} (main belt)`,
      color: '#b9b2a6',
      radius,
      flattening: 0,
      rC: compRadius(radius),
      rT: radius * KM_TRUE,
      pos: new THREE.Vector3(),
      trueAU: new THREE.Vector3(),
      moons: [],
      moonExtent: 0,
      viewFactor: 4.2,
      P: 365.25636 * Math.pow(belt.a[i], 1.5),
      semiMajor: belt.a[i],
      pole: { ra: 270, dec: 66.56, W0: 0, Wd: 0 }, // axis unknown: upright and still, which a plain ball does not show
      way: new Path(belt, i),
      line: new Path(belt, i), // one of its own for the orbit line, which looks years ahead and back
    };
  dressBody(b, (b.paint = paint(i)));
  makeLabel(b);
  sleep(b);
  byId[id] = b;
  made.set(id, b);
  for (const [other, o] of made) {
    if (made.size <= KEPT) break;
    if (o === b || o === app.focus || o === app.selected) continue;
    made.delete(other);
    delete byId[other];
    for (const x of [o.mat, o.paint, o.orbitLine.material]) x.dispose();
    if (o.mesh.geometry !== BALL) o.mesh.geometry.dispose();
    o.orbitLine.geometry.dispose();
  }
  shapeUp(b);
  return b;
}

// An even color: no one has photographed the ground. Bright and dark asteroids differ, but less than in reality, where
// most are as dark as coal.
function paint(i) {
  const shade = clamp(0.42 * Math.pow((belt.albedo[i] || 0.14) / 0.1, 0.35), 0.28, 0.72),
    tint = TINTS[TYPES[belt.type[i]]] || [1.02, 1, 0.96],
    map = new THREE.DataTexture(new Uint8Array([...tint.map((c) => clamp(255 * shade * c, 0, 255)), 255]), 1, 1);
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;
  return map;
}

// Numbers of the asteroids whose shape is known. main.js loads the file soon after the start.
export const loadAsteroidShapes = () =>
  (shapes ||= loadJSON('asteroid-shapes.json').then(
    (S) => (ready = S),
    (err) => {
      shapes = null; // try again next time
      throw err;
    },
  ));
async function shapeUp(b) {
  try {
    if (!ready) await loadAsteroidShapes();
  } catch (err) {
    console.error(err);
    return;
  }
  const S = ready[belt.number[b.rock]];
  if (!S) return;
  const xyz = new Int16Array(base64Bytes(S.points).buffer),
    at = new Float32Array(xyz.length),
    k = (2 * S.step) / S.km;
  let most = 0;
  for (let j = 0; j < xyz.length; j += 3) {
    eclToThree(xyz[j] * k, xyz[j + 1] * k, xyz[j + 2] * k, _p).toArray(at, j); // the axis points up
    most = Math.max(most, _p.length());
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((2 * at.length) / 3), 2));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(base64Bytes(S.corners).buffer), 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  b.mesh.geometry = g;
  b.measured = S;
  b.tall = most - 1; // how far its ends stick out, in radii
  // It may arrive while the camera is on its way, or already there after a link. Then the camera needs more room, unless
  // the link or the visitor chose another distance.
  const more = 1 + 0.6 * b.tall,
    flight = app.camAnim,
    away = camera.position.clone().sub(b.pos);
  if (flight?.body === b) flight.distFactor *= more;
  else if (app.focus === b && Math.abs(away.length() / (b.R * b.viewFactor) - 1) < 0.01)
    camera.position.addScaledVector(away, more - 1);
  b.viewFactor *= more;
  b.pole = S.pole;
  b.setPole();
  b.radius = S.km / 2;
  b.rC = compRadius(b.radius);
  b.rT = b.radius * KM_TRUE;
  if (app.selected === b) b.onShape?.();
}
const _p = new THREE.Vector3();

const parts = (b) => [b.group, b.orbitLine, b.label];
function sleep(b) {
  const at = bodies.indexOf(b);
  if (at >= 0) bodies.splice(at, 1);
  scene.remove(...parts(b));
}
export function wake(b) {
  if (bodies.includes(b)) return;
  bodies.push(b);
  scene.add(...parts(b));
  place(b, toTDB(state.days));
}
function place(b, d) {
  const at = b.way.at(d, _at),
    s = planetDistScale(b.semiMajor);
  eclToThree(...at, b.trueAU);
  b.pos.copy(b.trueAU).multiplyScalar(s);
  b.group.position.copy(b.pos);
  b.distScale = s;
  b.R = displayRadius(b);
  b.tilt.scale.setScalar(b.R);
  turnBody(b, d);
  b.orbitLine.scale.setScalar(s);
  if (!(Math.abs(d - b.orbitBuiltAt) < b.P * 0.2)) sampleOrbit(b, d, 600, (t) => b.line.at(t, _on));
  b.orbitLine.material.uniforms.uCur.value = 0.5 + (d - b.orbitBuiltAt) / b.P;
}
const _at = [0, 0, 0],
  _on = [0, 0, 0];

// Every frame: whoever is watched or shown in the panel is awake and in its place.
export function updateAsteroids(d) {
  for (const b of made.values()) {
    if (app.scope || (b !== app.focus && b !== app.selected)) sleep(b);
    else {
      wake(b);
      place(b, d);
    }
  }
}
export const guest = () => [app.focus, app.selected].find((b) => b?.rock !== undefined && bodies.includes(b));
