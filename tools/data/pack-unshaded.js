// Takes the light and shade of the day of the photographs out of a mosaic, as far as the measured relief explains it.
// The page lights the relief anew, from where the Sun really stands; without this step craters would be shaded twice,
// often from opposite sides. In every neighborhood the brightness is compared with the slopes toward east and north; the
// part that follows them is shading and is divided out, the rest is the color of the ground and stays.
//
// Usage: npm install --no-save sharp && node tools/data/pack-unshaded.js path/to/folder [world ...]
// The folder holds the mosaics as photographed, named like the maps in site/maps/ (earlier versions of those files work).
// Run pack-relief.js first, and pack-previews.js afterwards.
import sharp from 'sharp';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { blur } from './ground-blur.js';

const [folder, ...only] = process.argv.slice(2);
const site = (name) => fileURLToPath(new URL(`../../site/maps/${name}`, import.meta.url));
const REACH = 4; // half the width of a neighborhood, in degrees
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => ((i / 255 + 0.055) / 1.055) ** 2.4 + 0.002);

for (const file of (await readdir(folder)).filter((f) => f.endsWith('.jpg'))) {
  const id = file.slice(0, -4);
  if (only.length && !only.includes(id)) continue;
  const photo = await sharp(join(folder, file)).raw().toBuffer({ resolveWithObject: true }),
    { width: W, height: H, channels } = photo.info,
    n = W * H,
    slopes = await sharp(site(`${id}-relief.jpg`))
      .resize(W, H, { fit: 'fill' })
      .raw()
      .toBuffer(),
    slope = (k) => {
      const c = slopes[k] / 127.5 - 1;
      return Math.abs(c) < 0.02 ? 0 : c * Math.abs(c);
    };
  const E = new Float32Array(n),
    N = new Float32Array(n),
    L = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    E[i] = slope(3 * i);
    N[i] = slope(3 * i + 1);
    const p = channels * i;
    L[i] = Math.log(0.3 * LINEAR[photo.data[p]] + 0.6 * LINEAR[photo.data[p + 1]] + 0.1 * LINEAR[photo.data[p + 2]]);
  }
  for (const a of [E, N, L]) {
    const mean = blur(a.slice(), W, H, REACH);
    for (let i = 0; i < n; i++) a[i] -= mean[i];
  }
  const mean = (a, b) =>
    blur(
      Float32Array.from(a, (v, i) => v * b[i]),
      W,
      H,
      REACH,
    );
  const ee = mean(E, E),
    nn = mean(N, N),
    en = mean(E, N),
    el = mean(E, L),
    nl = mean(N, L);
  const out = Buffer.alloc(3 * n);
  let before = 0,
    after = 0;
  for (let i = 0; i < n; i++) {
    const a = ee[i] + 2e-5,
      b = nn[i] + 2e-5,
      det = a * b - en[i] * en[i],
      east = (el[i] * b - nl[i] * en[i]) / det,
      north = (nl[i] * a - el[i] * en[i]) / det,
      shade = Math.max(-0.9, Math.min(0.7, east * E[i] + north * N[i])),
      cos = Math.cos((0.5 - (Math.floor(i / W) + 0.5) / H) * Math.PI);
    before += cos * L[i] ** 2;
    after += cos * (L[i] - shade) ** 2;
    const k = Math.exp(-shade);
    for (let c = 0; c < 3; c++) {
      const v = Math.max(0, LINEAR[photo.data[channels * i + Math.min(c, channels - 1)]] * k - 0.002);
      out[3 * i + c] = Math.min(255, Math.round((1.055 * v ** (1 / 2.4) - 0.055) * 255));
    }
  }
  const { size } = await sharp(out, { raw: { width: W, height: H, channels: 3 } })
    .jpeg({ quality: 80, mozjpeg: true })
    .toFile(site(file));
  console.log(
    `${id}: ${Math.round((100 * (before - after)) / before)}% of the fine contrast was shading, ${Math.round(size / 1024)} KB`,
  );
}
