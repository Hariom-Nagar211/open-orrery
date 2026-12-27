/* =====================================================================
   SHARPER GROUND UP CLOSE
   The map a world starts with covers all of it. Close up, three square windows follow the
   point below the camera, each half as wide and twice as sharp as the one before. A window
   is a grid of tiles; when it moves, only the tiles that come into view are loaded, each into
   the slot (column mod grid, row mod grid), so nothing already loaded is touched.
   The shader takes only the fine structure from the tiles: color and brightness still come
   from the world's own map, so there are no seams and tinted or filled-in maps stay as they are.
   ===================================================================== */
import * as THREE from 'three';
import { DEG, TAU, clamp } from '../core/constants.js';
import { loadImage } from '../core/files.js';
import { app, byId, state } from '../core/state.js';
import { RELIEF, SHARPER_MAPS } from '../data/sharper-maps.js';
import { MAX_ANISO, SAVE_MEMORY, loadMap } from './maps.js';
import { groundBelow } from '../view/ground-height.js';
import { camera, renderer } from './renderer.js';

const FIRST = 3; // the first zoom level finer than the maps the page comes with
const AT_ONCE = 8; // downloads at the same time
const PER_FRAME = 3; // tiles handed to the graphics card in one frame
const SETTLE_MS = 120; // a tile must stay wanted this long before it is requested
const RETRY_MS = 20000;
const COLUMNS = SAVE_MEMORY || renderer.domElement.clientWidth * renderer.getPixelRatio() < 1000 ? 6 : 8;
const gridOf = (px) => (px === 256 ? COLUMNS : 5);

// Neutral stand-ins: a shader needs something to read before any tile has arrived.
const blank = (r, g, b, a) => {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1);
  t.needsUpdate = true;
  return t;
};
const EMPTY = blank(0, 0, 0, 0),
  FLAT = blank(128, 128, 128, 255);

export const hasDetail = (id) => id in SHARPER_MAPS;
export const detailUniforms = () => ({
  uTiles0: { value: EMPTY },
  uTiles1: { value: EMPTY },
  uTiles2: { value: EMPTY },
  uReady0: { value: EMPTY },
  uReady1: { value: EMPTY },
  uReady2: { value: EMPTY },
  uWindow: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }, // columns, rows, center
  uBlur: { value: new THREE.Vector3() }, // mip level at which a window is as coarse as the world's own map
  uGrid: { value: 0 }, // 0 = no windows
});
export const reliefUniforms = () => ({ uRelief: { value: FLAT }, uReliefOn: { value: 0 } });

const gl = renderer.getContext();
class Window {
  constructor(px, grid) {
    this.px = px;
    this.grid = grid;
    this.size = px * grid;
    this.texture = new THREE.Texture(); // version stays 0, so three.js binds it but never uploads to it
    const id = gl.createTexture(),
      own = renderer.properties.get(this.texture);
    own.__webglTexture = id;
    own.__webglInit = true;
    renderer.state.bindTexture(gl.TEXTURE_2D, id);
    this.id = id;
    gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(this.size)) + 1, gl.SRGB8_ALPHA8, this.size, this.size);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    const aniso = renderer.extensions.get('EXT_texture_filter_anisotropic');
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, MAX_ANISO);
    this.nothing = new Uint8Array(px * px * 4);
    this.ready = new THREE.DataTexture(new Uint8Array(grid * grid * 4), grid, grid);
    this.ready.wrapS = this.ready.wrapT = THREE.RepeatWrapping;
    this.slots = Array.from({ length: grid * grid }, () => ({ key: null }));
    this.level = -1;
  }
  put(slot, image) {
    const { px, grid } = this,
      x = (slot % grid) * px,
      y = Math.floor(slot / grid) * px;
    renderer.state.bindTexture(gl.TEXTURE_2D, this.id);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    if (image) gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, image);
    else gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, px, px, gl.RGBA, gl.UNSIGNED_BYTE, this.nothing);
    this.stale = true;
  }
  finish() {
    if (!this.stale) return;
    renderer.state.bindTexture(gl.TEXTURE_2D, this.id);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.stale = false;
  }
}

// ---------- Which tiles are wanted ----------
const sets = {}; // tile size → its three windows
let current = null, // the world on show: { body, map, windows }
  level = 0,
  loading = 0,
  resting = 0, // after repeated failures, wait before trying again
  failures = 0;
const _p = new THREE.Vector3();
const mod = (a, n) => ((a % n) + n) % n;

function drop(slot) {
  slot.request?.abort();
  slot.image?.close();
  slot.request = slot.image = null;
}
function leave() {
  if (!current) return;
  for (const w of current.windows) {
    for (const s of w.slots) {
      drop(s);
      s.key = null;
    }
    w.level = -1;
  }
  current.body.mat.uniforms.uGrid.value = 0;
  current = null;
}

function aim(w, z, map, u, v, now) {
  const cols = (map.width * 2 ** z) / map.px,
    rows = cols / 2,
    n = w.grid;
  w.level = z;
  w.cols = cols;
  w.rows = rows;
  w.cx = u * cols;
  w.cy = (1 - v) * rows;
  const x0 = Math.round(w.cx - n / 2),
    y0 = Math.round(w.cy - n / 2);
  for (let y = y0; y < y0 + n; y++)
    for (let x = x0; x < x0 + n; x++) {
      const i = mod(y, n) * n + mod(x, n),
        slot = w.slots[i],
        key = `${current.body.id}/${z}/${x}/${y}`;
      slot.far = Math.max(Math.abs(x + 0.5 - w.cx), Math.abs(y + 0.5 - w.cy));
      if (slot.key === key) continue;
      drop(slot);
      if (slot.shown) w.put(i, null);
      Object.assign(slot, { key, x: mod(x, cols), y, since: now, shown: 0, failed: 0, inside: y >= 0 && y < rows });
    }
}

// Some maps are black where no spacecraft looked. Make those parts transparent, with a margin of two pixels
// for the smudges that JPEG compression leaves along their edges, so the world's own map shows there.
let bench = null;
function cutGaps(image, px) {
  bench ||= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  bench.canvas.width = bench.canvas.height = px;
  bench.drawImage(image, 0, 0);
  image.close();
  const pixels = bench.getImageData(0, 0, px, px),
    d = pixels.data,
    gap = new Uint8Array(px * px);
  let any = false;
  for (let i = 0, k = 0; i < gap.length; i++, k += 4)
    if (d[k] < 14 && d[k + 1] < 14 && d[k + 2] < 14) {
      any = true;
      const x = i % px,
        y = (i - x) / px;
      for (let b = Math.max(0, y - 2); b <= Math.min(px - 1, y + 2); b++)
        gap.fill(1, b * px + Math.max(0, x - 2), b * px + Math.min(px, x + 3));
    }
  if (any) for (let i = 0; i < gap.length; i++) if (gap[i]) d.fill(0, 4 * i, 4 * i + 4);
  return createImageBitmap(pixels, { colorSpaceConversion: 'none' });
}

async function load(slot, w, map) {
  const request = (slot.request = new AbortController());
  loading++;
  try {
    const res = await fetch(map.url(w.level, slot.x, slot.y), { signal: request.signal });
    if (!res.ok) throw new Error(`map server: ${res.status}`);
    let image = await createImageBitmap(await res.blob(), {
      colorSpaceConversion: 'none',
      resizeWidth: map.px,
      resizeHeight: map.px,
    });
    if (map.gaps) image = await cutGaps(image, map.px);
    if (slot.request !== request) image.close();
    else slot.image = image;
    failures = 0;
  } catch {
    // Offline or a missing tile: the world keeps the map it has.
    if (slot.request === request) {
      slot.failed = performance.now();
      if (++failures >= AT_ONCE) {
        resting = performance.now() + RETRY_MS;
        failures = 0;
      }
    }
  } finally {
    loading--;
    if (slot.request === request) slot.request = null;
  }
}

// ---------- Every frame ----------
export function updateDetail(now) {
  const b = app.focus,
    map = b && !app.scope && state.show.detail && SHARPER_MAPS[b.id];
  updateRelief(now);
  if (!map || !b.mat) return leave();
  b.mesh.updateWorldMatrix(true, false);
  b.mesh.worldToLocal(_p.copy(camera.position));
  const far = _p.length(),
    height = Math.max(1e-4, far - 1); // above the ground, in radii
  if (b.veil && state.show.clouds) return leave(); // under clouds or haze there is no ground to see

  const view = 2 * Math.tan((camera.fov * DEG) / 2),
    pixel = (height * view) / renderer.domElement.height,
    lat = Math.asin(clamp(_p.y / far, -1, 1)),
    u = mod(Math.atan2(_p.z, -_p.x) / TAU, 1),
    v = 0.5 + lat / Math.PI;
  // Sharp enough for one map pixel per screen pixel, but wide enough to fill most of the screen.
  const sharp = Math.log2(TAU / map.width / pixel),
    seen = Math.min((height * view * camera.aspect) / 2, Math.acos(1 / far)) / Math.max(0.05, Math.cos(lat)),
    grid = gridOf(map.px),
    wide = Math.log2(((grid / 2 - 0.75) * map.px * TAU) / map.width / (0.7 * seen));
  const want = Math.min(sharp, wide, map.last);
  if (want < FIRST - 0.75) return leave();
  if (current?.body !== b) {
    leave();
    current = { body: b, map, windows: (sets[map.px] ||= [0, 1, 2].map(() => new Window(map.px, grid))) };
    level = 0;
  }
  if (Math.abs(want - level) > 0.65) level = clamp(Math.round(want), FIRST, map.last);

  const un = b.mat.uniforms,
    own = un.uMap.value.image.width,
    queue = [];
  let uploads = 0;
  un.uGrid.value = grid;
  for (let k = 0; k < 3; k++) {
    const z = level - 2 + k, // coarse to fine
      w = current.windows[mod(z, 3)];
    const used = z >= FIRST;
    un.uWindow.value[k].set(0, 0, 0, 0);
    if (!used) continue;
    aim(w, z, map, u, v, now);
    const ready = w.ready.image.data;
    let changed = false;
    w.slots.forEach((s, i) => {
      if (s.image && uploads < PER_FRAME) {
        w.put(i, s.image);
        s.image.close();
        s.image = null;
        s.shown = now;
        uploads++;
      } else if (s.inside && !s.shown && !s.image && !s.request && now - s.since > SETTLE_MS && now > resting)
        if (!s.failed || now - s.failed > RETRY_MS) queue.push([s, w, k * 1.5 + s.far]);
      const fade = s.shown ? Math.round(clamp((now - s.shown) / 350, 0, 1) * 255) : 0;
      if (ready[4 * i] !== fade) {
        ready[4 * i] = fade;
        changed = true;
      }
    });
    w.finish();
    if (changed) w.ready.needsUpdate = true;
    un[`uTiles${k}`].value = w.texture;
    un[`uReady${k}`].value = w.ready;
    un.uWindow.value[k].set(w.cols, w.rows, w.cx, w.cy);
    un.uBlur.value.setComponent(k, Math.max(0, Math.log2((map.width * 2 ** z) / own)));
  }
  queue.sort((a, c) => a[2] - c[2]);
  for (const [s, w] of queue.slice(0, Math.max(0, AT_ONCE - loading))) load(s, w, map);
}

// ---------- Relief: measured slopes, loaded on the first close look ----------
const CLOSE = 6; // radii above the ground
const KEEP = SAVE_MEMORY ? 2 : 4; // worlds whose relief stays on the graphics card
const relief = {};
function updateRelief(now) {
  const b = app.focus;
  if (b && !app.scope && RELIEF.includes(b.id) && !(b.veil && state.show.clouds))
    if (camera.position.distanceTo(b.pos) < (1 + CLOSE) * b.R) wantRelief(b, now);
  for (const id in relief) {
    const r = relief[id],
      world = byId[id];
    const covered = world.veil && state.show.clouds; // clouds and haze do not follow the ground
    world.mat.uniforms.uReliefOn.value = r.at && !covered ? clamp((now - r.at) / 600, 0, 1) : 0;
  }
}
async function wantRelief(b, now) {
  const r = (relief[b.id] ||= {});
  r.seen = now;
  if (r.at || r.asked || now < (r.retry || 0)) return;
  r.asked = true;
  try {
    r.file ||= await loadImage(`${b.id}-relief`); // kept packed: in the one-file version it can be read only once
    r.map = await loadMap(`${b.id}-relief`, { srgb: false, whole: true, file: r.file });
    b.mat.uniforms.uRelief.value = r.map;
    r.at = performance.now();
    const old = Object.keys(relief).filter((id) => relief[id].at);
    old.sort((p, q) => relief[q].seen - relief[p].seen);
    old.slice(KEEP).forEach(dropRelief);
  } catch {
    r.retry = performance.now() + RETRY_MS;
  }
  r.asked = false;
}
function dropRelief(id) {
  const r = relief[id];
  byId[id].mat.uniforms.uRelief.value = FLAT;
  r.map.dispose();
  r.map.image.close?.();
  r.map = r.at = null;
}

// How close the camera may come, in radii: closer where the map holds more detail. On worlds that are not round it
// depends on the ground in the direction `dir` from the center, by default below the camera.
export const closest = (b, dir) => {
  const map = state.show.detail && !(b.veil && state.show.clouds) && SHARPER_MAPS[b.id],
    above = map ? clamp(3400 / (map.width * 2 ** map.last), 0.02, 0.22) : 0.15;
  if (b.tall) return above + b.tall; // an uneven asteroid: stay clear of its ends
  return b.shape ? above + groundBelow(b, dir || _p.copy(camera.position).sub(b.pos)) : above;
};
