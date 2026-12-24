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
import { renderer } from './renderer.js';

export let MAX_ANISO = 8,
  MAP_LIMIT = 4096; // both adjusted to the device once the renderer exists

// ---------- Mission maps ----------
async function decode(file) {
  const { blob, width } = await loadImage(file);
  const opts = { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  if (width > MAP_LIMIT)
    Object.assign(opts, { resizeWidth: MAP_LIMIT, resizeHeight: MAP_LIMIT / 2, resizeQuality: 'high' });
  return createImageBitmap(blob, opts);
}

// Starts with the small copy of a map unless the `whole` one is asked for.
const waiting = [];
export async function loadMap(id, { srgb = true, repeat = 1, whole = false } = {}) {
  const t = new THREE.Texture(await decode(whole ? id : `small/${id}`));
  t.flipY = false;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.x = repeat;
  t.anisotropy = MAX_ANISO;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  renderer.initTexture(t);
  if (!whole) waiting.push({ id, t, tries: 0 });
  return t;
}

// Swaps every small map for the full one, a few at a time, beginning with the world in view.
export async function loadFullMaps(inView) {
  const next = async () => {
    while (waiting.length) {
      const at = waiting.findIndex((w) => w.id.split('-')[0] === inView()),
        job = waiting.splice(Math.max(0, at), 1)[0];
      try {
        const image = await decode(job.id);
        await new Promise(requestAnimationFrame); // at most one upload per frame and loader
        job.t.image.close();
        job.t.dispose(); // the graphics card needs new storage for the larger size
        job.t.image = image;
        job.t.needsUpdate = true;
        renderer.initTexture(job.t);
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

export const TEX = {}; // filled during loading
MAX_ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());
MAP_LIMIT = Math.min(matchMedia('(pointer: coarse)').matches ? 2048 : 4096, renderer.capabilities.maxTextureSize);
