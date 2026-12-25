/* =====================================================================
   TEXTURES: mission maps, plus painted surfaces baked on the GPU
   Real maps are JPEG files (see SURFACES). Worlds without a global
   map, and cloud layers, are painted by a fragment shader into an equirectangular render
   target using 3-D noise on the unit sphere, so there are no seams or polar pinching.
   Convention: v = 0 is the south pole, u = 0.5 is longitude 0 and longitude grows
   eastward (matching the IAU body frames). Alpha stores a height map for bump shading.
   ===================================================================== */
import * as THREE from 'three';
import { loadImage } from '../core/files.js';
import { touch } from '../core/layout.js';
import { renderer } from './renderer.js';

export let MAX_ANISO = 8,
  MAP_LIMIT = 4096; // both adjusted to the device once the renderer exists
export const SAVE_MEMORY = touch(); // phones and tablets

// ---------- Mission maps ----------
// createImageBitmap() decodes, flips and shrinks without holding up the page. Browsers that do not know an option skip
// it in silence, so try it once on a tiny picture, black above white. Those that fail go through a canvas instead.
const TEST = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAACCAAAAAC86un7AAAADElEQVR42mNgYPgPAAEDAQA2dBFAAAAAAElFTkSuQmCC';
let able = null;
async function canFlipAndShrink() {
  try {
    const png = new Blob([Uint8Array.from(atob(TEST), (c) => c.charCodeAt(0))], { type: 'image/png' });
    const image = await createImageBitmap(png, { imageOrientation: 'flipY', resizeWidth: 4, resizeHeight: 8 });
    const c = sheet(4, 8);
    c.drawImage(image, 0, 0);
    return image.height === 8 && c.getImageData(1, 0, 1, 1).data[0] > 200 && c.getImageData(1, 7, 1, 1).data[0] < 55;
  } catch {
    return false;
  }
}
function sheet(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas.getContext('2d');
}
async function decodeOnCanvas(blob, w, h) {
  const img = new Image();
  img.src = URL.createObjectURL(blob);
  await img.decode();
  URL.revokeObjectURL(img.src);
  const c = sheet(w, h);
  c.imageSmoothingQuality = 'high';
  c.setTransform(1, 0, 0, -1, 0, h);
  c.drawImage(img, 0, 0, w, h);
  return c.canvas;
}

async function decode({ blob, width }) {
  const w = Math.min(width, MAP_LIMIT),
    h = w / 2;
  if (!(await (able ??= canFlipAndShrink()))) return decodeOnCanvas(blob, w, h);
  const opts = { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  if (width > w) Object.assign(opts, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
  return createImageBitmap(blob, opts);
}
// Hands an image to the graphics card. Where memory is short, only its size is kept afterwards.
function upload(t, image, keep = !SAVE_MEMORY) {
  t.image = image;
  t.needsUpdate = true;
  renderer.initTexture(t);
  if (keep) return;
  t.image = { width: image.width, height: image.height };
  image.close?.();
}

// Starts with the small copy of a map unless the `whole` one is asked for.
const waiting = [];
export async function loadMap(id, { srgb = true, repeat = 1, whole = false, file = null } = {}) {
  const image = await decode(file || (await loadImage(whole ? id : `small/${id}`))),
    t = new THREE.Texture();
  t.flipY = false;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.x = repeat;
  t.anisotropy = MAX_ANISO;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  upload(t, image, !SAVE_MEMORY || !whole);
  if (!whole) waiting.push({ id, t, tries: 0, small: image });
  return t;
}

// Swaps every small map for the full one, a few at a time, beginning with the world in view.
export async function loadFullMaps(inView) {
  const next = async () => {
    while (waiting.length) {
      const at = waiting.findIndex((w) => w.id.split('-')[0] === inView()),
        job = waiting.splice(Math.max(0, at), 1)[0];
      try {
        const image = await decode(await loadImage(job.id));
        await new Promise(requestAnimationFrame); // at most one upload per frame and loader
        job.small.close?.();
        job.t.dispose(); // the graphics card needs new storage for the larger size
        upload(job.t, image);
      } catch (err) {
        if (++job.tries > 3) {
          console.warn(`The full map ${job.id} could not be loaded.`, err);
          continue;
        }
        await new Promise((r) => setTimeout(r, 5000 * job.tries));
        waiting.push(job);
      }
    }
  };
  await Promise.all([next(), next(), next()]);
}

// Phones cannot hold every full map at once. They get one when a world comes close, and give the ones
// left behind longest back for the small copy. Call now and then with the ids of the worlds that look big.
const AT_MOST = 6;
let fetching = false;
export async function loadMapsInView(ids) {
  const now = performance.now(),
    full = waiting.filter((job) => job.full);
  for (const job of waiting) if (job.id === 'milkyway' || ids.includes(job.id.split('-')[0])) job.seen = now;
  const old = full.filter((job) => job.seen !== now).sort((a, b) => a.seen - b.seen);
  for (const job of old.slice(0, Math.max(0, full.length - AT_MOST))) {
    job.t.dispose();
    upload(job.t, job.small, true);
    job.full = false;
  }
  const job = waiting.find((w) => w.seen === now && !w.full && !(now < w.retry));
  if (!job || fetching) return;
  fetching = true;
  try {
    job.file ||= await loadImage(job.id); // kept packed: in the one-file version it can be read only once
    const image = await decode(job.file);
    job.t.dispose();
    upload(job.t, image);
    job.full = true;
  } catch {
    job.retry = now + 15000; // no connection: the small map stays
  }
  fetching = false;
}

export const TEX = {}; // filled during loading
MAX_ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());
MAP_LIMIT = Math.min(SAVE_MEMORY ? 2048 : 4096, renderer.capabilities.maxTextureSize);
