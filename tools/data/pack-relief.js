// Makes the relief maps of the Moon and Mars from laser-altimeter elevations: how steeply the ground rises toward
// the east (red) and toward the north (green), measured in both directions and stored as a signed square root so
// that gentle slopes keep their precision.
// Input: a folder with ldem_16.img (LOLA, https://pds-geosciences.wustl.edu/missions/lro/lola.htm)
// and megt90n000eb.img (MOLA, https://pds-geosciences.wustl.edu/missions/mgs/megdr.html), both 16 pixels per degree.
// Usage: npm install --no-save sharp && node tools/data/pack-relief.js path/to/folder
import sharp from 'sharp';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const W = 5760,
  H = 2880,
  OUT = 4096;
const STEEPEST = 1; // slope stored as full red or green: 45°

async function pack(id, file, bigEndian, metersPerUnit, radiusKm) {
  const buf = await readFile(join(process.argv[2], file));
  if (buf.length !== W * H * 2) throw new Error(`${file}: unexpected size`);
  const height = (x, y) => {
    const i = 2 * (y * W + (((x % W) + W) % W));
    return (bigEndian ? buf.readInt16BE(i) : buf.readInt16LE(i)) * metersPerUnit;
  };
  const cell = (2 * Math.PI * radiusKm * 1000) / W,
    rgb = Buffer.alloc(W * H * 3);
  const code = (s) => Math.round(127.5 + 127.5 * Math.sign(s) * Math.sqrt(Math.min(1, Math.abs(s) / STEEPEST)));
  for (let y = 0; y < H; y++) {
    const cos = Math.max(0.05, Math.cos((0.5 - (y + 0.5) / H) * Math.PI));
    const up = Math.max(0, y - 1),
      down = Math.min(H - 1, y + 1);
    for (let x = 0; x < W; x++) {
      const from = x + W / 2; // the elevations start at longitude 0, our maps at 180°
      const i = 3 * (y * W + x);
      rgb[i] = code((height(from + 1, y) - height(from - 1, y)) / (2 * cell * cos));
      rgb[i + 1] = code((height(from, up) - height(from, down)) / ((down - up) * cell));
      rgb[i + 2] = 128;
    }
  }
  const out = fileURLToPath(new URL(`../../site/maps/${id}-relief.jpg`, import.meta.url));
  const { size } = await sharp(rgb, { raw: { width: W, height: H, channels: 3 } })
    .resize(OUT, OUT / 2)
    .jpeg({ quality: 68, chromaSubsampling: '4:4:4', mozjpeg: true })
    .toFile(out);
  console.log(`${id}: ${Math.round(size / 1024)} KB`);
}
await Promise.all([
  pack('moon', 'ldem_16.img', false, 0.5, 1737.4),
  pack('mars', 'megt90n000eb.img', true, 1, 3396.19),
]);
