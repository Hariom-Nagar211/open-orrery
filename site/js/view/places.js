/* =====================================================================
   NAMES ON THE GROUND
   The world the camera is locked to shows the names of its craters, seas and mountains, and marks where
   spacecraft came down. Four times a second all places of that world are weighed against each other and the
   most telling ones get one of a few reused elements; in between, only those few are moved.
   The elements ignore the pointer so that dragging and zooming work everywhere: labels.js asks placeUnder().
   ===================================================================== */
import * as THREE from 'three';
import { onSphere, readNames } from '../astro/places.js';
import { DEG, clamp, smooth } from '../core/constants.js';
import { loadJSON } from '../core/files.js';
import { $ } from '../core/format.js';
import { app, bodies, state } from '../core/state.js';
import { LANDINGS } from '../data/landings.js';
import { LANDMARKS } from '../data/landmarks.js';
import { camera } from '../render/renderer.js';
import { crafts } from '../scene/spacecraft.js';
import { onGround } from './camera.js';
import { updateTracks } from './tracks.js';

const EVERY_MS = 250; // time between two choices of names
const TURNING = 0.7; // radians per second: names on ground that turns faster are a blur, so they hide

// ---------- The places of each world ----------
let file = null; // a promise of the names, asked for on the first visit to any world
const lists = {}; // body id → its places, once loaded
export const hasPlaces = (b) => b.id in LANDMARKS;
export async function placesOf(b) {
  if (lists[b.id]) return lists[b.id];
  file ||= loadJSON('surface-names.json');
  const data = await file.catch((err) => {
    file = null; // offline for a moment: try again next time
    throw err;
  });
  if (lists[b.id]) return lists[b.id]; // asked for twice at once
  const famous = Object.keys(LANDMARKS[b.id]);
  const sites = (LANDINGS[b.id] || []).map((s, i, all) => ({
    ...s,
    site: true,
    style: 'site',
    km: 0,
    fame: 1 - i / all.length,
  }));
  const named = readNames(data, b.id).map((p, i) => ({
    ...p,
    story: LANDMARKS[b.id][p.name],
    fame: i < famous.length ? 1 - i / famous.length : 0,
    famous: i < famous.length,
  }));
  for (const p of [...sites, ...named]) {
    p.body = b;
    p.at = new THREE.Vector3(...onSphere(p.lat, p.lon));
    if (b.shape) p.at.multiplyScalar(groundAt(b, p.lat, p.lon));
    // Width in radii. Where the gazetteer gives none, a guess that only decides from how far the name shows.
    p.size = p.km ? p.km / b.radius : p.style === 'region' ? 0.5 : 0.12;
    if (p.site) p.size = 0.07 + 0.15 * p.fame;
  }
  return (lists[b.id] = [...sites, ...named]);
}
// Vesta and Ceres are not round: how far the ground is from the center there, in units of the mean radius.
function groundAt(b, lat, lon) {
  const { parameters: g, attributes } = b.mesh.geometry,
    p = attributes.position,
    x = (((lon + 180) % 360) / 360) * g.widthSegments,
    y = ((90 - lat) / 180) * g.heightSegments,
    i = Math.min(g.widthSegments - 1, Math.floor(x)),
    j = Math.min(g.heightSegments - 1, Math.floor(y));
  const r = (a, c) => {
    const k = c * (g.widthSegments + 1) + a;
    return Math.hypot(p.getX(k), p.getY(k), p.getZ(k));
  };
  const top = r(i, j) + (r(i + 1, j) - r(i, j)) * (x - i),
    low = r(i, j + 1) + (r(i + 1, j + 1) - r(i, j + 1)) * (x - i);
  return top + (low - top) * (y - j);
}

// ---------- Elements ----------
const layer = document.createElement('div');
layer.id = 'places';
layer.setAttribute('aria-hidden', 'true'); // the same places are listed in the info panel
$('labels').before(layer);
const nodes = Array.from({ length: 32 }, () => {
  const el = document.createElement('div');
  layer.appendChild(el);
  return { el, place: null, alpha: 0, on: false };
});

// Width of a name at a given size, from one measurement each.
const pen = document.createElement('canvas').getContext('2d');
const FONT = {
  sea: { css: 'italic 100px Georgia, "Times New Roman", serif', space: 0.13 },
  region: { css: 'italic 100px Georgia, "Times New Roman", serif', space: 0.18 },
  relief: { css: '600 100px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', space: 0.05 },
  crater: { css: '500 100px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', space: 0.01 },
  site: { css: '600 100px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', space: 0.01 },
};
function widthOf(p, size) {
  if (!p.em) {
    pen.font = FONT[p.style].css;
    p.em = pen.measureText(p.name).width / 100 + FONT[p.style].space * p.name.length;
  }
  return p.em * size;
}
function sizeOf(p, px) {
  if (p.site) return 12;
  if (p.style === 'crater') return clamp(Math.round(9 + 1.1 * Math.log2(px / 12)), 10, 14);
  if (p.style === 'relief') return clamp(Math.round(9 + 1.1 * Math.log2(px / 20)), 10, 15);
  return clamp(Math.round(10 + 2.4 * Math.log2(px / 60)), 11, 22);
}
// From how many pixels across a feature earns its name. Famous ones do so earlier.
const NEEDED = { crater: [34, 15], relief: [64, 26], sea: [64, 44], region: [90, 60], site: [40, 40] };
const needed = (p) => NEEDED[p.style][p.famous ? 1 : 0];

// ---------- Where everything is right now ----------
const toScreen = new THREE.Matrix4(),
  eye = new THREE.Vector3(), // the camera, as seen from the turning ground
  sunward = new THREE.Vector3(), // to the Sun, from there too
  side = new THREE.Vector3(), // where longitude 0 points, to notice how fast the ground turns
  sideWas = new THREE.Vector3(),
  _p = new THREE.Vector3();
let focal = 1; // pixels per radian in the middle of the picture
// The direction from the center of its world to a place, right now.
export function above(p, out = new THREE.Vector3()) {
  const { mesh, pos } = p.body;
  mesh.updateWorldMatrix(true, false);
  return mesh.localToWorld(out.copy(p.at)).sub(pos).normalize();
}
function aim(b) {
  camera.updateMatrixWorld();
  b.mesh.updateWorldMatrix(true, false);
  toScreen.copy(camera.matrixWorldInverse).premultiply(camera.projectionMatrix).multiply(b.mesh.matrixWorld);
  b.mesh.worldToLocal(eye.copy(camera.position));
  b.mesh.worldToLocal(sunward.copy(app.sun.pos)).normalize();
  focal = window.innerHeight / 2 / Math.tan((camera.fov * DEG) / 2);
}
// Fills in screen position, size in pixels and how squarely we look at the place; false when it is out of sight.
function see(p) {
  _p.copy(eye).sub(p.at);
  p.far = _p.length();
  p.facing = _p.dot(p.at) / (p.far * p.at.length()); // 1 from straight above, 0 at the horizon
  if (p.facing < 0.1) return false;
  _p.copy(p.at).applyMatrix4(toScreen);
  p.x = ((_p.x + 1) / 2) * window.innerWidth;
  p.y = ((1 - _p.y) / 2) * window.innerHeight;
  p.px = (p.size / p.far) * focal;
  p.lit = smooth(-0.1, 0.12, p.at.dot(sunward));
  return true;
}
function strength(p) {
  const rim = smooth(0.12, 0.42, p.facing);
  if (p === chosen) return rim;
  const need = needed(p),
    tall = window.innerHeight;
  return rim * (0.4 + 0.6 * p.lit) * smooth(need, need * 1.35, p.px) * (1 - smooth(1.5 * tall, 2.6 * tall, p.px));
}
// The box of the text. Names sit in the middle of what they name; where a crater is too small, below its rim.
function boxOf(p, n) {
  const w = widthOf(p, n.size),
    h = n.size * 1.25;
  if (p.site) return { x: p.x + 11 + w / 2, y: p.y, w, h };
  const small = p.style === 'crater' ? 1 - smooth(0.85, 1.35, p.px / w) : 0;
  return { x: p.x, y: p.y + small * (p.px / 2 + h * 0.62), w, h };
}

// ---------- Choosing ----------
let chosen = null; // the place shown in the info panel
export const choosePlace = (p) => {
  chosen = p;
  chosenAt = 0;
};
let chosenAt = 0, // when names were last chosen
  panels = [],
  panelsAt = 0;
function taken() {
  const now = performance.now();
  if (now - panelsAt > 1000) {
    panelsAt = now;
    panels = [];
    if (!document.body.classList.contains('ui-hidden'))
      for (const el of document.querySelectorAll('.panel')) {
        const r = el.getBoundingClientRect();
        if (r.width && (el.id !== 'info' || el.classList.contains('open')))
          panels.push({ x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height });
      }
  }
  const out = [...panels];
  for (const o of [...bodies, ...crafts]) {
    if (!o.label.visible) continue;
    _p.copy(o.pos).project(camera);
    if (_p.z > 1) continue;
    out.push({
      x: ((_p.x + 1) / 2) * window.innerWidth,
      y: ((1 - _p.y) / 2) * window.innerHeight - 17,
      w: o.name.length * 7 + 24,
      h: 20,
    });
  }
  return out;
}
const clash = (a, b, gap) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + gap; // prettier-ignore
function choose(list) {
  const W = window.innerWidth,
    H = window.innerHeight,
    found = [];
  for (const p of list) {
    if (!see(p) || p.x < -20 || p.x > W + 20 || p.y < -20 || p.y > H + 20) continue;
    if (p !== chosen && (p.px < needed(p) || p.px > 2.6 * H)) continue;
    p.weight =
      Math.log2(p.px) +
      3 * p.fame +
      (p.famous ? 1 : 0) +
      (p.site ? 3.5 : 0) +
      (p.node ? 0.7 : 0) +
      3 * p.lit +
      (p === chosen ? 99 : 0);
    found.push(p);
  }
  found.sort((a, b) => b.weight - a.weight);
  const boxes = taken(),
    most = clamp(Math.round((W * H) / 48000), 7, 24),
    keep = new Set();
  for (const p of found) {
    if (keep.size >= most) break;
    const fresh = { size: sizeOf(p, p.px) },
      box = boxOf(p, fresh),
      gap = p === chosen ? -99 : 7;
    const spot = p.site ? { x: p.x, y: p.y, w: 16, h: 16 } : null;
    // Skip what the edge of the picture would cut off.
    const inside = Math.abs(box.x - W / 2) < (W - box.w) / 2 - 6 && Math.abs(box.y - H / 2) < (H - box.h) / 2 - 2;
    if (p !== chosen && !inside) continue;
    if (boxes.some((o) => clash(box, o, gap) || (spot && clash(spot, o, gap)))) continue;
    boxes.push(box);
    if (spot) boxes.push(spot);
    p.want = fresh.size;
    keep.add(p);
  }
  for (const n of nodes) if (n.place) n.on = keep.has(n.place);
  for (const p of keep) {
    if (!p.node) {
      const n = nodes.find((x) => !x.place);
      if (!n) continue; // all are still fading: next time
      p.node = n;
      Object.assign(n, { place: p, on: true, alpha: 0, size: 0 });
      n.el.className = `place ${p.style}${p.impact ? ' impact' : ''}`;
      n.el.textContent = p.name;
    }
    if (p.node.size !== p.want) {
      p.node.size = p.want;
      p.node.el.style.fontSize = `${p.want}px`;
    }
    p.node.el.classList.toggle('chosen', p === chosen);
  }
}
function release(n) {
  if (n.place) n.place.node = null;
  n.place = null;
  n.el.className = '';
  n.el.style.opacity = 0;
}

// ---------- Every frame ----------
let shown = null, // the world whose names are up
  turning = 0,
  before = 0;
export function updatePlaces() {
  updateTracks();
  const b = app.focus,
    now = performance.now(),
    dt = Math.min(0.1, (now - before) / 1000);
  before = now;
  const on = b && b.mesh && hasPlaces(b) && !app.scope;
  if (b !== shown) {
    nodes.forEach(release);
    shown = b;
    chosenAt = 0;
    turning = 0;
    sideWas.set(0, 0, 0);
    if (on) placesOf(b).catch(() => {});
  }
  const list = on && state.show.places && !(b.veil && state.show.clouds) && lists[b.id];
  if (!list) {
    for (const n of nodes) if (n.place) release(n);
    return;
  }
  aim(b);
  // Far away the ground turns under the camera; close to it the camera turns along.
  side.setFromMatrixColumn(b.mesh.matrixWorld, 0).normalize();
  const rate = onGround() || !dt || !sideWas.lengthSq() ? 0 : side.angleTo(sideWas) / dt;
  turning += (rate - turning) * Math.min(1, dt * 8);
  sideWas.copy(side);
  const still = turning < TURNING;
  if (still && now - chosenAt > EVERY_MS) {
    chosenAt = now;
    choose(list);
  }
  for (const n of nodes) {
    const p = n.place;
    if (!p) continue;
    const inSight = see(p),
      goal = inSight && still && n.on ? strength(p) : 0;
    n.alpha += (goal - n.alpha) * Math.min(1, dt * 9);
    if (goal === 0 && n.alpha < 0.02) {
      release(n);
      continue;
    }
    if (!inSight) continue;
    const box = (n.box = boxOf(p, n)),
      x = p.site ? p.x - 5 : box.x - box.w / 2,
      y = p.site ? p.y : box.y;
    if (Math.abs(x - n.x) > 0.05 || Math.abs(y - n.y) > 0.05 || n.for !== p) {
      n.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translateY(-50%)`;
      Object.assign(n, { x, y, for: p });
    }
    const see100 = Math.round(n.alpha * 100);
    if (n.shade !== see100) n.el.style.opacity = (n.shade = see100) / 100;
  }
}

// The place whose name or marker is at this point of the screen.
export function placeUnder(x, y) {
  const reach = matchMedia('(pointer: coarse)').matches ? 12 : 5;
  const hit = nodes.find(
    (n) =>
      n.place &&
      n.alpha > 0.3 &&
      n.box &&
      ((Math.abs(x - n.box.x) < n.box.w / 2 + reach && Math.abs(y - n.box.y) < n.box.h / 2 + reach) ||
        (n.place.site && Math.hypot(x - n.place.x, y - n.place.y) < 8 + reach)),
  );
  for (const n of nodes) if (n.place) n.el.classList.toggle('hover', n === hit);
  return hit?.place;
}
