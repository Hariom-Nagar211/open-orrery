// Makes the map of the oldest light: site/maps/oldest-light.jpg, 1024 x 512, gray. Ecliptic longitude 0 to 360 degrees from
// left to right, latitude 90 at the top. Middle gray is the average, black and white are 0.0003 degrees colder and warmer.
//   WMAP nine-year internal linear combination map, Bennett et al. 2013, ApJS 208, 20, NASA LAMBDA:
//   https://lambda.gsfc.nasa.gov/data/map/dr5/dfp/ilc/wmap_ilc_9yr_v5.fits
//
// Usage: node tools/data/pack-oldest-light.js wmap_ilc_9yr_v5.fits   (needs ffmpeg)
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { galacticPlace } from '../../site/js/astro/galaxy.js';
import { DEG } from '../../site/js/core/constants.js';

const W = 1024,
  H = 512,
  SIDE = 512, // of each of the twelve faces the sphere is divided into (HEALPix, nested order)
  RANGE = 0.3, // mK
  FINE = 3; // samples per pixel, across and down

const bytes = await readFile(process.argv[2]);
let at = 0;
for (let headers = 0; headers < 2;) {
  const line = bytes.toString('latin1', at, (at += 80));
  if (line.startsWith('END ')) {
    headers++;
    at = Math.ceil(at / 2880) * 2880;
  }
}
if (bytes.length < at + 12 * SIDE * SIDE * 8) throw new Error('The map is not complete.');
const temperature = (pixel) => bytes.readFloatBE(at + 8 * pixel); // mK above or below the average

// The number of the pixel in this direction (Górski et al. 2005, ApJ 622, 759, section 4 and 5).
function pixelAt([x, y, z]) {
  const quarter = (((Math.atan2(y, x) / (Math.PI / 2)) % 4) + 4) % 4;
  let face, col, row;
  if (Math.abs(z) <= 2 / 3) {
    const up = SIDE * (0.5 + quarter),
      down = SIDE * z * 0.75,
      a = Math.floor(up - down),
      b = Math.floor(up + down),
      fa = Math.floor(a / SIDE),
      fb = Math.floor(b / SIDE);
    face = fa === fb ? (fa % 4) + 4 : fa < fb ? fa % 4 : (fb % 4) + 8;
    col = b % SIDE;
    row = SIDE - 1 - (a % SIDE);
  } else {
    const n = Math.min(3, Math.floor(quarter)),
      part = quarter - n,
      s = SIDE * Math.sqrt(3 * (1 - Math.abs(z))),
      a = Math.min(SIDE - 1, Math.floor(part * s)),
      b = Math.min(SIDE - 1, Math.floor((1 - part) * s));
    face = z > 0 ? n : n + 8;
    col = z > 0 ? SIDE - 1 - b : a;
    row = z > 0 ? SIDE - 1 - a : b;
  }
  let pixel = face * SIDE * SIDE;
  for (let bit = 0; bit < 9; bit++) pixel += (((col >> bit) & 1) << (2 * bit)) + (((row >> bit) & 1) << (2 * bit + 1));
  return pixel;
}
const axes = [galacticPlace(0, 0, 1), galacticPlace(90, 0, 1), galacticPlace(0, 90, 1)];
const seen = (lon, lat) => {
  const p = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  return temperature(pixelAt(axes.map((a) => a[0] * p[0] + a[1] * p[1] + a[2] * p[2])));
};

const gray = Buffer.alloc(W * H);
let sum = 0;
for (let j = 0; j < H; j++)
  for (let i = 0; i < W; i++) {
    let t = 0;
    for (let a = 0; a < FINE; a++)
      for (let b = 0; b < FINE; b++)
        t += seen(((i + (a + 0.5) / FINE) / W) * 360 * DEG, (90 - ((j + (b + 0.5) / FINE) / H) * 180) * DEG);
    t /= FINE * FINE;
    sum += t * t * Math.cos((90 - ((j + 0.5) / H) * 180) * DEG);
    gray[j * W + i] = Math.max(0, Math.min(255, Math.round(127.5 + (t / RANGE) * 127.5)));
  }
const out = fileURLToPath(new URL('../../site/maps/oldest-light.jpg', import.meta.url)),
  made = spawnSync(
    'ffmpeg',
    ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${W}x${H}`, '-i', '-', '-q:v', '4', out],
    { input: gray },
  );
if (made.status !== 0) throw new Error(`ffmpeg: ${made.error ?? made.stderr}`);
console.log(
  `usual difference from the average: ${(1000 * Math.sqrt((sum / W / H) * (Math.PI / 2))).toFixed(0)} millionths of a degree`,
);

// Known places: the Cold Spot (Cruz et al. 2005) at galactic longitude 209, latitude -57, about 5 degrees wide.
const mean = (l, b, wide) => {
  let t = 0,
    n = 0;
  for (let x = -wide; x <= wide; x += 0.5)
    for (let y = -wide; y <= wide; y += 0.5)
      if (x * x + y * y <= wide * wide) {
        const p = galacticPlace(l + x / Math.cos(b * DEG), b + y, 1),
          i = Math.floor((((Math.atan2(p[1], p[0]) / DEG + 360) % 360) / 360) * W) % W,
          j = Math.floor(((90 - Math.asin(p[2]) / DEG) / 180) * H);
        t += ((gray[j * W + i] - 127.5) / 127.5) * RANGE;
        n++;
      }
  return (1000 * t) / n;
};
console.log(
  `Cold Spot: ${mean(209, -57, 4).toFixed(0)}, around it: ${mean(209, -57, 15).toFixed(0)} millionths of a degree`,
);
