// Makes the map of Mercury from MESSENGER's low-incidence mosaic: photographs taken with the Sun as high as possible,
// which show how bright the ground is and little of its shadows. Brightness is in proportion to the measured one.
// Input: tiles of the mosaic from NASA Solar System Treks (https://trek.nasa.gov/mercury/), downloaded by this script.
// Usage: npm install --no-save sharp && node tools/data/pack-mercury.js path/to/folder
// The result goes to that folder: run pack-unshaded.js on it next.
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { blur } from './ground-blur.js';

const ZOOM = 3,
  W = 4096,
  H = 2048,
  OUT = 2048;
const MEAN = 0.164; // brightness of the finished map in light, not in color values: as bright as rock is drawn elsewhere
const TINT = [1.13, 0.99, 0.88]; // Mercury's faint reddish brown
const url = (x, y) =>
  `https://trek.nasa.gov/tiles/Mercury/EQ/Mercury_MESSENGER_MDIS_Basemap_LOI_Mosaic_Global_166m/1.0.0/default/default028mm/${ZOOM}/${y}/${x}.jpg`;

const light = new Float32Array(W * H);
for (let y = 0; y < H / 256; y++)
  await Promise.all(
    Array.from({ length: W / 256 }, async (_, x) => {
      const res = await fetch(url(x, y));
      if (!res.ok) throw new Error(`${res.url}: ${res.status}`);
      const tile = await sharp(Buffer.from(await res.arrayBuffer()))
        .extractChannel(0)
        .raw()
        .toBuffer();
      for (let i = 0; i < 65536; i++) light[(y * 256 + (i >> 8)) * W + x * 256 + (i & 255)] = tile[i];
    }),
  );
// A little ground at the poles lay in darkness: continue the ground around it.
const seen = Float32Array.from(light, (v) => (v > 6 ? 1 : 0)),
  around = blur(
    light.map((v, i) => v * seen[i]),
    W,
    H,
    8,
  ),
  share = blur(seen.slice(), W, H, 8);
let sum = 0,
  all = 0;
for (let y = 0, i = 0; y < H; y++)
  for (let x = 0, cos = Math.cos((0.5 - (y + 0.5) / H) * Math.PI); x < W; x++, i++) {
    if (!seen[i]) light[i] = around[i] / Math.max(share[i], 1e-6);
    sum += cos * light[i];
    all += cos;
  }
const gain = (MEAN * all) / sum,
  rgb = Buffer.alloc(3 * W * H);
for (let i = 0; i < W * H; i++)
  for (let c = 0; c < 3; c++) {
    const v = Math.min(1, light[i] * gain * TINT[c]);
    rgb[3 * i + c] = Math.round((v < 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055) * 255);
  }
await mkdir(process.argv[2], { recursive: true });
await sharp(rgb, { raw: { width: W, height: H, channels: 3 } })
  .resize(OUT)
  .jpeg({ quality: 95 })
  .toFile(join(process.argv[2], 'mercury.jpg'));
