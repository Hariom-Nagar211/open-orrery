// Makes the ground that Apollo 11 flew over (site/ground/apollo11.bin and landing.jpg) from what the Lunar Reconnaissance
// Orbiter measured: heights every 2 m and a photograph with half a meter to a pixel, NASA/GSFC/Arizona State University,
// public domain, https://data.lroc.im-ldi.com/lroc/view_rdr/NAC_DTM_APOLLO11
//
// The photograph shows far smaller craters than the heights do. In it the Sun stood in the west, 27 degrees high, so a
// slope that rises toward the east is brighter: from that the small heights are worked out and joined to the measured ones.
// In 1969 the Sun stood in the east, and with the heights known, the page can light the ground as it was on that day.
//
// Usage: npm install --no-save sharp && node tools/data/pack-apollo11.js path/to/folder
// The folder keeps what was fetched: 180 MB, of files of 620 MB. ldem_16.img has to be there already (see pack-relief.js).
import sharp from 'sharp';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LANDING, SHEETS, writeSheets } from '../../site/js/astro/sheets.js';
import { openTiff } from './tiff-rows.js';
import { band, fft2 } from './fourier.js';

const folder = process.argv[2],
  DEG = Math.PI / 180,
  RADIUS = 1737400,
  LROC = 'https://pds.lroc.im-ldi.com/data/LRO-L-LROC-5-RDR-V1.0/LROLRC_2001/';
const heights = await openTiff(`${LROC}DATA/SDP/NAC_DTM/APOLLO11/NAC_DTM_APOLLO11.TIF`, folder),
  sharpest = await openTiff(`${LROC}EXTRAS/BROWSE/NAC_DTM/APOLLO11/NAC_DTM_APOLLO11_M150361817_50CM.TIF`, folder),
  photo = await openTiff(`${LROC}EXTRAS/BROWSE/NAC_DTM/APOLLO11/NAC_DTM_APOLLO11_M150361817_2M.TIF`, folder);
// Pixel of the landing point. The maps are true to scale at 1 degree north, not at the equator: only then is the lander,
// which the photograph shows, where it should be.
const pixel = (map) => [
  (RADIUS * (LANDING.lon - 180) * DEG * Math.cos(DEG) - map.corner[3]) / map.scale[0] - 0.5,
  (map.corner[4] - RADIUS * LANDING.lat * DEG) / map.scale[1] - 0.5,
];

// A window of a map as numbers: `n` x `m` values, `step` meters apart, from `west` meters (east is positive) and `north`.
const mix = (a, b, t) => a + (b - a) * t;
async function part(map, west, north, n, m, step) {
  const [cx, cy] = pixel(map),
    scale = map.scale[0],
    top = Math.floor(cy - north / scale) - 2,
    rows = Math.ceil((m * step) / scale) + 6,
    // Of the sharpest photograph always the same 2 km are fetched.
    [first, last] = map === sharpest ? [Math.round(cy) - 2000, Math.round(cy) + 2000] : [top, top + rows],
    raw = await map.rows(first, last);
  const value = (x, y) => {
    const i = (y - first) * map.width + x;
    return map.bits === 32 ? raw.readFloatLE(4 * i) : raw[i];
  };
  const out = new Float32Array(n * m),
    k = Math.max(1, Math.round(step / scale)); // mean over so many pixels each way
  for (let j = 0; j < m; j++)
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let v = 0; v < k; v++)
        for (let u = 0; u < k; u++) {
          const x = cx + (west + (i + (u + 0.5) / k - 0.5) * step) / scale,
            y = cy - (north - (j + (v + 0.5) / k - 0.5) * step) / scale,
            x0 = Math.min(map.width - 2, Math.max(0, Math.floor(x))),
            y0 = Math.floor(y),
            t = Math.min(1, Math.max(0, x - x0));
          sum += mix(
            mix(value(x0, y0), value(x0 + 1, y0), t),
            mix(value(x0, y0 + 1), value(x0 + 1, y0 + 1), t),
            y - y0,
          );
        }
      out[j * n + i] = sum / (k * k);
    }
  return out;
}

// What people left there is covered with ground from nearby: the lander's base with its shadow, and the experiments.
// [east, north, half width, half height, and where the patch comes from: so far east, so far north], in meters.
const LEFT = [
  [6, 0, 13, 6, -4, -34],
  [0, -25, 5, 9, -22, -14],
];
function cover(p, west, north, n, step) {
  const was = p.slice();
  for (const [x, y, a, b, dx, dy] of LEFT)
    for (let j = Math.floor((north - y - 1.5 * b) / step); j < (north - y + 1.5 * b) / step; j++)
      for (let i = Math.floor((x - 1.5 * a - west) / step); i < (x + 1.5 * a - west) / step; i++) {
        const r = Math.hypot((west + i * step - x) / a, (north - j * step - y) / b),
          k = Math.min(1, Math.max(0, (1.4 - r) / 0.4)),
          from = (j - Math.round(dy / step)) * n + i + Math.round(dx / step);
        p[j * n + i] = mix(p[j * n + i], was[from], k * k * (3 - 2 * k));
      }
}

// Heights that agree with the measured ones over long distances and with the photograph over short ones.
const ALIKE = 24; // meters: from here on the measured heights count more
let gain = 0; // how much brighter a slope of 1 is
function join2(measured, seen, n, m, step) {
  const mean = band(seen, n, m, step, 60, Infinity), // brightness of the soil itself changes slowly
    bright = seen.map((v, i) => Math.min(0.75, Math.max(-0.75, v / mean[i] - 1)));
  const slope = new Float32Array(n * m);
  const middle = band(measured, n, m, step, 16, 50),
    lit = band(bright, n, m, step, 16, 50);
  for (let i = 1; i < n * m - 1; i++) slope[i] = (middle[i + 1] - middle[i - 1]) / (2 * step);
  let a = 0,
    b = 0,
    c = 0;
  for (let j = 40; j < m - 40; j++)
    for (let i = 40; i < n - 40; i++) {
      const s = slope[j * n + i],
        l = lit[j * n + i];
      if (Math.abs(s) > 0.2) continue;
      a += s * l;
      b += s * s;
      c += l * l;
    }
  if (!gain) gain = a / b;
  console.log(
    `${step} m: brightness = ${(a / b).toFixed(2)} x slope, correlation ${(a / Math.sqrt(b * c)).toFixed(2)}`,
  );
  const H = fft2(measured, n, m),
    B = fft2(bright, n, m);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < n; i++) {
      const q = j * n + i,
        kx = (2 * Math.PI * (i < n / 2 ? i : i - n)) / (n * step),
        ky = (2 * Math.PI * (j < m / 2 ? j : j - m)) / (m * step),
        k = Math.hypot(kx, ky),
        w = (2 * Math.PI) / ALIKE,
        hold = k ? w * w * Math.min(1e6, (w / k) ** 4) + 0.02 * k * k : 1e9, // trust in the measured heights
        all = kx * kx + hold,
        keep = k ? 1 / (1 + (k / (2 * w)) ** 4) : 1; // they know nothing about small things
      // Height from slope: divided by i kx.
      const re = (hold * keep * H.re[q] + (kx * B.im[q]) / gain) / all,
        im = (hold * keep * H.im[q] - (kx * B.re[q]) / gain) / all;
      H.re[q] = re;
      H.im[q] = im;
    }
  return { height: fft2.back(H, n, m), soil: mean };
}

const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
// Fills what lies beyond the edge of a map with the last value of the row.
function fill(v, n, good, usual) {
  for (let i = 0; i < v.length; i++) if (!good(v[i])) v[i] = i % n ? v[i - 1] : usual;
  for (let i = v.length - 2; i >= 0; i--) if (v[i] === usual && (i + 1) % n) v[i] = v[i + 1];
  return v;
}
const both = async (from, { west, north, n, m, step }) => [
  fill(await part(heights, west, north, n, m, step), n, (h) => h > -4000 && h < 0, -1927.001),
  fill(await part(from, west, north, n, m, step), n, (v) => v > 4, 100.001),
];
const [zero] = await part(heights, 0, 0, 1, 1, 2);
console.log(`landing point: ${zero.toFixed(2)} m`);

// 1. The piece that repeats: 3 km of the same plain, 5 km farther north, made to fit to itself at the edges.
const { tile, mid, near, far } = SHEETS,
  LAP = 200,
  wide = await both(photo, { west: -2500, north: 7000, n: tile.n + LAP, m: tile.m + LAP, step: tile.step }),
  [tileHeights, tileSeen] = wide.map((v) => {
    const W = tile.n + LAP,
      at = (i, j) => v[j * W + i],
      along = (i, j) => (i < LAP ? mix(at(i + tile.n, j), at(i, j), ease(i / LAP)) : at(i, j));
    return Float32Array.from({ length: tile.n * tile.m }, (_, q) => {
      const i = q % tile.n,
        j = Math.floor(q / tile.n);
      return j < LAP ? mix(along(i, j + tile.m), along(i, j), ease(j / LAP)) : along(i, j);
    });
  });
const middleSheet = await both(photo, mid);
// How bright a slope looks is measured around the landing point, then used everywhere.
const middle = join2(middleSheet[0], middleSheet[1], mid.n, mid.m, mid.step);
const repeat = band(join2(tileHeights, tileSeen, tile.n, tile.m, tile.step).height, tile.n, tile.m, tile.step, 0, 1500);

// 2. The far land, from the laser heights of the whole Moon.
const globe = await readFile(join(folder, 'ldem_16.img')),
  curve = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
const base = (x, y) => {
  const u = (LANDING.lon + x / (RADIUS * DEG)) * 16 - 0.5,
    v = (90 - LANDING.lat - y / (RADIUS * DEG)) * 16 - 0.5,
    i = Math.floor(u),
    j = Math.floor(v),
    row = (q) => curve(...[-1, 0, 1, 2].map((p) => globe.readInt16LE(2 * ((j + q) * 5760 + i + p)) / 2), u - i);
  return curve(...[-1, 0, 1, 2].map(row), v - j) - zero;
};
const each = (S, f) =>
  Float32Array.from({ length: S.n * S.m }, (_, q) =>
    f(S.west + (q % S.n) * S.step, S.north - Math.floor(q / S.n) * S.step, q),
  );
// Between the points of a sheet; `x`, `y` in its own steps.
const between = (v, n, x, y, turn = (i) => i) => {
  const i = Math.floor(x),
    j = Math.floor(y),
    at = (a, b) => v[turn(b) * n + turn(a)];
  return mix(mix(at(i, j), at(i + 1, j), x - i), mix(at(i, j + 1), at(i + 1, j + 1), x - i), y - j);
};
const around = (i) => ((i % 1024) + 1024) % 1024,
  outside = (x, y) => base(x, y) + between(repeat, tile.n, x / tile.step, -y / tile.step, around);

// 3. The sheets run into each other at their edges.
const rim = (S, x, y, wide) =>
  ease(Math.min(x - S.west, S.west + (S.n - 1) * S.step - x, S.north - y, y - S.north + (S.m - 1) * S.step) / wide);
const midHeights = each(mid, (x, y, q) => {
  const k = rim(mid, x, y, 250);
  return k === 1 ? middle.height[q] - zero : mix(outside(x, y), middle.height[q] - zero, k);
});
// The sharp part is worked out with ground around it, which is then cut off.
const big = { ...near, west: near.west - 512, north: near.north + 256, n: 4096, m: 2048 },
  [h, seen] = await both(sharpest, big);
cover(seen, big.west, big.north, big.n, big.step);
const sharpHeights = join2(h, seen, big.n, big.m, big.step).height;
const nearHeights = each(near, (x, y, q) => {
  const k = rim(near, x, y, 20),
    fine = sharpHeights[(Math.floor(q / near.n) + 512) * big.n + (q % near.n) + 1024] - zero;
  return k === 1 ? fine : mix(between(midHeights, mid.n, (x - mid.west) / 2, (mid.north - y) / 2), fine, k);
});
const packed = await writeSheets({ near: nearHeights, mid: midHeights, tile: repeat, far: each(far, base) });
await writeFile(new URL('../../site/ground/apollo11.bin', import.meta.url), packed);

// 4. How bright the soil itself is, with the light on its slopes taken out. Half gray: as usual.
const smoothed = band(midHeights, mid.n, mid.m, mid.step, 60, Infinity),
  usual = middle.soil.reduce((s, v) => s + v / middle.soil.length, 0),
  gray = Buffer.from(
    each(mid, (x, y, q) => {
      const slope = q % mid.n ? (smoothed[q] - smoothed[q - 1]) / mid.step : 0,
        // On steep slopes the photograph is black or white: nothing can be said about the soil there.
        sure = ease((0.12 - Math.abs(slope)) / 0.06),
        tone = mix(1, middle.soil[q] / usual / Math.max(0.4, 1 + gain * slope), sure);
      return 128 * mix(1, Math.min(1.5, Math.max(0.7, tone)), rim(mid, x, y, 250));
    }).map(Math.round),
  );
await sharp(gray, { raw: { width: mid.n, height: mid.m, channels: 1 } })
  .resize(512, 512)
  .jpeg({ quality: 85 })
  .toFile('site/ground/apollo11.jpg');
console.log(`apollo11.bin: ${(packed.length / 1e6).toFixed(1)} MB`);
