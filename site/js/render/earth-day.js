/* =====================================================================
   EARTH AS IT LOOKED THAT DAY
   When Earth is large on the screen and time runs slowly enough, the pictures weather satellites took on the day
   shown replace the built-in map and clouds: real clouds, snow, sea ice, dust and smoke. Two satellites are put
   together, so that one fills the gaps of the other and the glare of the Sun on the sea can be left out.
   Three or four requests a day, about 3 MB. Without a connection the built-in day stays.
   ===================================================================== */
import * as THREE from 'three';
import { underSun } from '../astro/places.js';
import { SPEEDS, app, byId, state } from '../core/state.js';
import { BUILT_IN, GRID, moonShadow, pictureDay, pictureURL, satellitesOn } from '../data/earth-days.js';
import { MAP_LIMIT, MAX_ANISO, SAVE_MEMORY } from './maps.js';
import { renderer } from './renderer.js';

const WIDE = SAVE_MEMORY ? 2048 : MAP_LIMIT, // pixels around the equator
  LARGE = 90, // radius of the Earth on the screen, pixels
  SETTLE_MS = 700, // a day must stay wanted this long before it is requested
  STAY_S = 60, // and last this long at the present speed of time
  FADE_MS = 1400,
  RETRY_MS = 60000,
  MOST = 60, // days fetched in one visit, about 150 MB, should the clock run on unattended
  BANDS = 16, // frames spent on putting a day together
  KEEP = 4; // days kept in memory, as compressed pictures
const EDGE = 337.5; // the last strip before the date line is mixed with the following day, see BAKE_FS

let wanted = null, // day number
  since = 0,
  request = null, // { day, abort }
  shown = null, // the day on screen
  next = null, // being put together, then fading in
  presence = 0,
  fetched = 0,
  lastNow = 0;
const kept = new Map(), // day → { files: the pictures, dark: where the Moon's shadow was in them }
  failed = new Map(), // day → when
  targets = [];

const BAKE_FS = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uFirst, uSecond, uBefore, uStrip, uOwn, uWater;
uniform sampler2D uDark;  // how far the Moon hid the Sun, in the first (red) and in the second picture (green)
uniform vec4 uHas;        // is there: a second picture, a strip of the following day, a picture of the day before, an eclipse
uniform float uSunLat;    // latitude of the noon Sun, degrees
uniform float uLod;       // mip level of uFirst that averages over about 3 degrees
float least(vec3 c) { return min(c.r, min(c.g, c.b)); }
float seen(sampler2D map, vec2 uv, float lod) { return smoothstep(0.03, 0.07, textureLod(map, uv, lod).b); }
// Black means no picture. Fade out over a few degrees where it ends toward a pole, and closely along gaps.
float known(sampler2D map, vec2 uv, float lod) {
  float v = 1.0;
  for (int i = 0; i < 6; i++) {
    float a = float(i) * 1.047;
    v = min(v, seen(map, uv + vec2(cos(a) * 0.5, sin(a)) * 0.0022, lod));
  }
  if (abs(uv.y - 0.5) > 0.2) {
    float sum = 0.0;
    for (int i = 1; i <= 6; i++) sum += seen(map, vec2(uv.x + (float(i) - 3.5) * 0.006, uv.y + sign(uv.y - 0.5) * float(i) * 0.005), lod + 1.0);
    // At the very pole there is nothing beyond to look at.
    v *= mix(smoothstep(0.0, 1.0, sum / 6.0), 1.0, smoothstep(0.46, 0.47, abs(uv.y - 0.5)));
  }
  return v;
}
void main() {
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);       // the pictures begin in the north
  vec3 a = textureLod(uFirst, uv, 0.0).rgb;
  float hasA = known(uFirst, uv, 0.0);
  // Each picture begins at 180 degrees east and ends a day later at 180 degrees west. That would leave a cut through
  // the clouds, so pass over to the following day just before the date line.
  if (uHas.y > 0.0 && uv.x > ${(EDGE / 360).toFixed(4)}) {
    vec2 at = vec2((uv.x * 360.0 - ${EDGE.toFixed(1)}) / ${(360 - EDGE).toFixed(1)}, uv.y);
    float late = smoothstep(0.1, 0.93, at.x) * smoothstep(0.03, 0.07, textureLod(uStrip, at, 0.0).b);
    a = mix(a, textureLod(uStrip, at, 0.0).rgb, late);
    hasA = max(hasA, late);
  }
  vec3 col = a;
  float has = hasA;
  if (uHas.x > 0.0) {
    float hasB = known(uSecond, uv, 0.0);
    // The Sun mirrored in the sea leaves pale stripes below the noon Sun, elsewhere in each picture: take the darker there.
    float more = least(textureLod(uFirst, uv, uLod).rgb) - least(textureLod(uSecond, uv, uLod - 1.0).rgb);
    float below = 1.0 - smoothstep(28.0, 38.0, abs((vUv.y - 0.5) * 180.0 - uSunLat));
    float other = smoothstep(0.03, 0.09, more) * below * smoothstep(0.2, 0.7, textureLod(uWater, vUv, 5.0).r);
    if (uHas.w > 0.0) {
      vec2 dark = texture2D(uDark, vUv).rg;  // and where the Moon hid less of the Sun
      other = mix(other, step(dark.g, dark.r), smoothstep(0.02, 0.12, abs(dark.r - dark.g)));
    }
    // Fill gaps, but never trade a picture for a gap.
    float w = clamp(max(other * hasB, 1.0 - hasA) * step(0.001, hasB), 0.0, 1.0);
    col = mix(a, textureLod(uSecond, uv, 0.0).rgb, w);
    has = mix(hasA, hasB, w);
  }
  // Older satellites left gaps between their strips. The day before, the strips lay elsewhere.
  if (uHas.z > 0.0 && has < 1.0) {
    float hasC = known(uBefore, uv, 0.0);
    col = mix(textureLod(uBefore, uv, 0.0).rgb, col, max(has, 1.0 - step(0.001, hasC)));
    has = max(has, hasC);
  }
  // Clouds and ice are white; ground and sea are darker in at least one color. The built-in map shows them cloudless.
  vec3 own = textureLod(uOwn, vUv, 1.0).rgb;
  vec3 ownS = mix(own * 12.92, 1.055 * pow(max(own, vec3(1e-4)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, own));
  float clear = mix(least(ownS) * 1.15 + 0.03, 0.12, textureLod(uWater, vUv, 1.0).r);
  // White on white cannot be told apart: treat ice caps like clouds, both are bright.
  clear = mix(clear, 0.3, smoothstep(0.5, 0.65, least(ownS)) * smoothstep(0.8, 0.88, least(ownS) / max(max(ownS.r, max(ownS.g, ownS.b)), 0.01)));
  float cloud = clamp((least(col) - clear) / (0.92 - min(clear, 0.7)), 0.0, 1.0);
  col = mix(col / 12.92, pow((col + 0.055) / 1.055, vec3(2.4)), step(0.04045, col));
  gl_FragColor = vec4(mix(textureLod(uOwn, vUv, 0.0).rgb, col, has), cloud * has);
}`;

// ---------- Loading ----------
async function picture(url, signal) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`satellite pictures: ${res.status}`);
  return res.blob();
}
const open = (blob) => createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
// A satellite that was off that day still gives a picture, all black.
let bench = null;
function covers(image) {
  bench ||= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  bench.canvas.width = 64;
  bench.canvas.height = 16;
  const h = image.height;
  bench.drawImage(image, 0, h * 0.25, image.width, h * 0.5, 0, 0, 64, 16); // between 45° south and north
  const d = bench.getImageData(0, 0, 64, 16).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 2] > 12) n++;
  return n / 1024 > 0.75;
}

async function load(day, signal) {
  let found = kept.get(day),
    whole = true;
  if (!found) {
    fetched++;
    const list = satellitesOn(day),
      shadow = Object.fromEntries([...new Set(list.map((s) => s.hour))].map((h) => [h, moonShadow(day, h)])),
      eclipse = Object.values(shadow).some(Boolean),
      get = (s, w, d = day) => picture(pictureURL(s.layer, d, w, w / 2), signal);
    // On the day of an eclipse the morning satellite comes second: the shadow was elsewhere then.
    if (eclipse) list.splice(1, 0, ...list.splice(list.findIndex((s) => s.hour < 12) >>> 0, 1));
    const good = async (blob) => {
      const image = await open(blob),
        ok = covers(image);
      image.close();
      return ok;
    };
    const use = [];
    const start = [get(list[0], WIDE), list[1] && get(list[1], 2048)]; // both at once, others only if one is empty
    start[1]?.catch(() => {}); // reported by the loop, if it gets that far
    for (const [i, s] of list.entries()) {
      const blob = await (start[i] || get(s, 2048));
      if (use.length < 2 && (await good(blob))) use.push({ s, blob });
      if (use.length === 2 && i > 0) break;
    }
    if (!use.length) throw new Error('no picture of this day');
    // A day without these is still worth showing, but not worth keeping.
    const maybe = (p) =>
      p.catch(() => {
        whole = false;
        return null;
      });
    const [{ s }] = use,
      before = s.gaps ? await maybe(get(s, 2048, day - 1)) : null;
    const box = [EDGE - 180, -90, 180, 90],
      strip = await maybe(picture(pictureURL(s.layer, day + 1, WIDE / 16, WIDE / 2, box), signal));
    signal.throwIfAborted();
    found = {
      files: [use[0].blob, use[1]?.blob, before, strip],
      dark: eclipse && use[1] ? use.map((u) => shadow[u.s.hour]) : null,
    };
  }
  kept.delete(day);
  if (whole) kept.set(day, found); // the newest last
  for (const old of kept.keys()) if (kept.size > KEEP) kept.delete(old);
  return { ...found, images: await Promise.all(found.files.map((f) => f && open(f))) };
}

// ---------- Putting a day together, on the graphics card ----------
let baker = null;
function prepare(day, { images, dark }) {
  if (!baker) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: BAKE_FS,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: Object.fromEntries(
        ['uFirst', 'uSecond', 'uBefore', 'uStrip', 'uOwn', 'uWater', 'uDark', 'uHas', 'uLod', 'uSunLat'].map((k) => [
          k,
          { value: null },
        ]),
      ),
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat),
      scene = new THREE.Scene();
    quad.frustumCulled = false;
    scene.add(quad);
    baker = { mat, scene, camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
  }
  const textures = images.map((image, i) => {
    if (!image) return null;
    const t = new THREE.Texture(image);
    t.flipY = false;
    if (i < 3) t.wrapS = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.needsUpdate = true;
    return t;
  });
  const target =
    targets.find((t) => t !== next?.target && t.texture !== byId.earth.mat.uniforms.uDay0.value) ||
    targets[
      targets.push(
        new THREE.WebGLRenderTarget(WIDE, WIDE / 2, {
          depthBuffer: false,
          generateMipmaps: true,
          minFilter: THREE.LinearMipmapLinearFilter,
          wrapS: THREE.RepeatWrapping,
          anisotropy: MAX_ANISO,
          colorSpace: THREE.SRGBColorSpace,
        }),
      ) - 1
    ];
  const u = baker.mat.uniforms,
    own = byId.earth.mat.uniforms,
    [first, second, before, strip] = textures;
  u.uFirst.value = first;
  u.uSecond.value = second || first;
  u.uBefore.value = before || first;
  u.uStrip.value = strip || first;
  u.uOwn.value = own.uMap.value;
  u.uWater.value = own.uAux.value;
  u.uHas.value = new THREE.Vector4(second ? 1 : 0, strip ? 1 : 0, before ? 1 : 0, dark ? 1 : 0);
  u.uSunLat.value = underSun('earth', day).lat;
  if (dark) {
    const rgba = new Uint8Array(GRID[0] * GRID[1] * 4);
    dark.forEach((from, k) => from?.forEach((v, i) => (rgba[i * 4 + k] = v)));
    const t = new THREE.DataTexture(rgba, ...GRID);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.wrapS = THREE.RepeatWrapping;
    t.needsUpdate = true;
    textures.push(t);
  }
  u.uDark.value = dark ? textures.at(-1) : own.uAux.value;
  u.uLod.value = Math.log2(images[0].width / 128);
  return { day, target, textures, images, band: 0, at: null };
}
// One band a frame, so that nothing stutters. True when the whole picture is done.
function bakeBand(job) {
  const { target } = job;
  if (job.band === BANDS) return true;
  target.texture.generateMipmaps = job.band === BANDS - 1;
  target.scissorTest = true;
  target.scissor.set(0, (job.band * target.height) / BANDS, target.width, target.height / BANDS);
  renderer.setRenderTarget(target);
  renderer.render(baker.scene, baker.camera);
  renderer.setRenderTarget(null);
  if (++job.band < BANDS) return false;
  job.textures.forEach((t) => t?.dispose());
  job.images.forEach((image) => image?.close());
  return true;
}

async function bring(day) {
  const abort = new AbortController(),
    mine = (request = { day, abort });
  try {
    const found = await load(day, abort.signal);
    if (request !== mine) return found.images.forEach((image) => image?.close());
    next = prepare(day, found);
  } catch {
    if (!abort.signal.aborted) failed.set(day, performance.now()); // offline, or no picture: the built-in day stays
  } finally {
    if (request === mine) request = null;
  }
}
function forget() {
  request?.abort.abort();
  request = null;
}

// ---------- Every frame ----------
export function updateEarthDay(now, size) {
  const u = byId.earth.mat.uniforms,
    dt = Math.min(100, now - lastNow);
  lastNow = now;
  const on = state.show.detail && state.show.clouds && !app.scope,
    day = on ? pictureDay(state.days) : null;
  if (day !== wanted) {
    wanted = day;
    since = now;
    if (request && request.day !== day) forget();
  }
  const slow = !state.playing || 1 / SPEEDS[state.speedIdx].v > STAY_S,
    settled = now - since > SETTLE_MS,
    busy = request || next;
  if (day !== null && size > LARGE && slow && settled && !busy && shown !== day)
    if (!(now - failed.get(day) < RETRY_MS) && (fetched < MOST || kept.has(day))) bring(day);

  // A day close to the one wanted may stay until the right one has arrived; anything else would be wrong.
  const ready = next && bakeBand(next);
  if (ready && (presence === 0 || shown === null)) {
    u.uDay0.value = next.target.texture;
    u.uDay.value.y = 0;
    shown = next.day;
    next = null;
  } else if (ready) {
    next.at ??= now;
    u.uDay1.value = next.target.texture;
    u.uDay.value.y = Math.min(1, (now - next.at) / FADE_MS);
    if (u.uDay.value.y === 1) {
      u.uDay0.value = next.target.texture;
      u.uDay.value.y = 0;
      shown = next.day;
      next = null;
    }
  }
  const fits = day !== null && shown !== null && Math.abs(day - shown) <= 2;
  presence = Math.max(0, Math.min(1, presence + ((fits ? 1 : -1) * dt) / FADE_MS));
  if (presence === 0 && !fits && !next) shown = null;
  u.uDay.value.x = presence;
}

// For the info panel: the day whose clouds are on show, whether it stands in for another, and one still loading.
export function cloudsNow() {
  const real = shown !== null && presence > 0.5;
  return { day: real ? shown : BUILT_IN, standsIn: !real, loading: request?.day ?? null };
}
