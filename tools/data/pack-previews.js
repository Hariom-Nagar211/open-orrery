// Makes the small maps in site/maps/small/ that the page shows until the full ones have arrived.
// Usage: npm install --no-save sharp && node tools/data/pack-previews.js
import sharp from 'sharp';
import { mkdir, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const maps = fileURLToPath(new URL('../../site/maps/', import.meta.url));
await mkdir(`${maps}small`, { recursive: true });
let total = 0;
for (const name of (await readdir(maps)).filter((f) => f.endsWith('.jpg') && !/relief|height/.test(f))) {
  const { size } = await sharp(maps + name)
    .resize(512, 256)
    .jpeg({ quality: 80, mozjpeg: true })
    .toFile(`${maps}small/${name}`);
  total += size;
}
console.log(`${Math.round(total / 1024)} KB in total`);
