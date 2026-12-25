// Makes site/maps/earth-clouds.jpg: how much cloud covered each place on 25 September 2025, black = clear, white = overcast.
// Input: whole-Earth snapshots from NASA Worldview (https://wvs.earthdata.nasa.gov/api/v1/snapshot), layers
// VIIRS_{SNPP,NOAA20,NOAA21}_CorrectedReflectance_TrueColor, EPSG:4326, saved in one folder as
//   2025-09-25-<satellite>-4096.jpg   the day itself, 4096 × 2048
//   2025-09-26-<satellite>-4096.jpg   the day after, for the west side of the date line
//   <date>-<satellite>-2048.jpg       some days before and after, 2048 × 1024, to learn how the cloudless Earth looks
// Usage: npm install --no-save sharp && node tools/data/pack-clouds.js <folder>
// Then renew the small copy with pack-previews.js.
import sharp from 'sharp';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const folder = process.argv[2],
  maps = fileURLToPath(new URL('../../site/maps/', import.meta.url)),
  W = 4096,
  H = 2048,
  N = W * H;
const grey = (data, width, height) => sharp(Buffer.from(data), { raw: { width, height, channels: 1 } });
const step = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// Clouds and ice are bright in every color; deserts, forests and water are dark in at least one.
async function whiteness(file) {
  const { data, info } = await sharp(join(folder, file)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = new Uint8Array(info.width * info.height);
  for (let i = 0; i < out.length; i++) out[i] = Math.min(data[3 * i], data[3 * i + 1], data[3 * i + 2]);
  return out;
}
const scaled = (data, w, h, blur) => {
  const s = grey(data, w, h).resize(W, H, { kernel: 'cubic' });
  return (blur ? s.blur(blur) : s).extractChannel(0).raw().toBuffer();
};

const files = await readdir(folder);
// The cloudless Earth: the second darkest of all days at each place, so that one bad pixel does not count.
const days = [];
for (const f of files.filter((f) => f.endsWith('-2048.jpg'))) days.push(await whiteness(f));
const low = new Uint8Array(N / 4);
for (let i = 0; i < low.length; i++) {
  let a = 256,
    b = 256;
  for (const d of days) {
    const v = d[i];
    if (v < 4) continue; // no picture: polar night, or a gap
    if (v < a) {
      b = a;
      a = v;
    } else if (v < b) b = v;
  }
  low[i] = b < 256 ? b : a < 256 ? a : 0;
}
const clear = await scaled(low, W / 2, H / 2, 1.2);

// The Sun mirrored in the sea leaves pale stripes. Each satellite has them elsewhere, so take the darkest of the three,
// judged over wide areas to keep every cloud whole.
async function darkest(day) {
  const seen = [],
    wide = [];
  for (const f of files.filter((f) => f.startsWith(day) && f.endsWith('-4096.jpg'))) {
    const v = await whiteness(f);
    seen.push(v);
    wide.push(await scaled(v, W, H, 22));
  }
  return Uint8Array.from({ length: N }, (_, i) => {
    let sum = 0,
      all = 0;
    for (let k = 0; k < seen.length; k++) {
      if (seen[k][i] < 4) continue; // no picture: polar night, or a gap
      const w = Math.exp(-0.45 * wide[k][i]);
      sum += w * seen[k][i];
      all += w;
    }
    return all ? sum / all : 0;
  });
}
const today = await darkest('2025-09-25'),
  tomorrow = await darkest('2025-09-26');

// Each picture starts at 180° east and ends 24 hours later at 180° west, which would leave a cut through the clouds.
// The next day continues where this one ends: pass over to it on the last 25° before the date line.
const water = await sharp(`${maps}earth-water.jpg`).resize(W, H).extractChannel(0).raw().toBuffer();
const cover = new Float32Array(N).fill(-1);
for (let i = 0; i < N; i++) {
  const late = tomorrow[i] ? step(335, 358, ((i % W) / W) * 360) : 0,
    seen = today[i] ? today[i] * (1 - late) + tomorrow[i] * late : late > 0.5 ? tomorrow[i] : 0;
  if (!seen) continue;
  const c = clear[i],
    lat = 90 - ((Math.floor(i / W) + 0.5) / H) * 180,
    ice = Math.max(step(120, 200, c), step(76, 79, lat), step(66, 69, -lat)),
    cloud = Math.max(0, (seen - c - 7) / (246 - c));
  // Over ice and snow, clouds cannot be told apart. Sea ice is missing from the color map, so it is kept here.
  cover[i] = Math.min(1, cloud * (1 - ice) + (ice * Math.min(1, (c + 20) / 250) * water[i]) / 255);
}
// Nothing was photographed around the poles: from the last known row on, pass over to pack ice on all water.
for (const [from, to, dir] of [
  [H / 2, 0, -1],
  [H / 2, H - 1, 1],
])
  for (let y = from; y !== to + dir; y += dir) {
    const last = (y - dir) * W;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (cover[i] >= 0) continue;
      let s = 0;
      for (let k = -4; k <= 4; k++) s += cover[last + ((x + k * 3 + W) % W)];
      cover[i] = (s / 9) * 0.96 + (0.04 * 0.88 * water[i]) / 255;
    }
  }

const out = Uint8Array.from(cover, (v) => 255 * Math.pow(v, 0.9));
const { size } = await grey(out, W, H).jpeg({ quality: 58, mozjpeg: true }).toFile(`${maps}earth-clouds.jpg`);
console.log(`earth-clouds.jpg ${Math.round(size / 1024)} KB`);
