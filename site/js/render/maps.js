/* =====================================================================
   TEXTURES: mission maps, plus painted surfaces baked on the GPU
   Real maps are JPEGs embedded in this file (see SURFACES). Worlds without a global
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
export async function loadMap(id, { srgb = true, repeat = 1 } = {}) {
  const { blob, width: w } = await loadImage(id),
    lim = MAP_LIMIT;
  const opts = { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  if (w > lim) Object.assign(opts, { resizeWidth: lim, resizeHeight: lim / 2, resizeQuality: 'high' });
  const bmp = await createImageBitmap(blob, opts);
  const t = new THREE.Texture(bmp);
  t.flipY = false;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.x = repeat;
  t.anisotropy = MAX_ANISO;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  renderer.initTexture(t);
  return t;
}

export const TEX = {}; // filled during loading
MAX_ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());
MAP_LIMIT = Math.min(matchMedia('(pointer: coarse)').matches ? 2048 : 4096, renderer.capabilities.maxTextureSize);
