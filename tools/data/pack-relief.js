// Makes the relief maps: how steeply the ground rises toward the east (red) and toward the north (green), measured in
// both directions and stored as a signed square root so that gentle slopes keep their precision. Full color is 45°.
// Ground nobody has measured stays neutral.
//
// Usage: npm install --no-save sharp && node tools/data/pack-relief.js path/to/folder [world ...]
// The folder keeps the elevations. GeoTIFFs that are missing are downloaded, only the rows that are needed. The others
// have to be there already:
//   ldem_16.img        Moon, LOLA, https://pds-geosciences.wustl.edu/missions/lro/lola.htm
//   megt90n000eb.img   Mars, MOLA, https://pds-geosciences.wustl.edu/missions/mgs/megdr.html
//   etopo60.tif        Earth, https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/60s/60s_surface_elev_gtif/ETOPO_2022_v1_60s_N90W180_surface.tif
import sharp from 'sharp';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { blur } from './ground-blur.js';

const [folder, ...only] = process.argv.slice(2);
const USGS = 'https://planetarymaps.usgs.gov/mosaic/';
const STEEPEST = 1; // slope stored as full red or green: 45°
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// `west`: longitude of the left edge of the source. `width`: of the grid on which slopes are measured. `out`: of the map.
const WORLDS = {
  moon: { read: img('ldem_16.img', false), unit: 0.5, west: 0, radius: 1737.4, width: 5760, out: 4096, quality: 68 },
  mars: { read: img('megt90n000eb.img', true), west: 0, radius: 3396.19, width: 5760, out: 4096, quality: 68 },
  earth: { read: etopo, west: -180, radius: 6371, width: 5400, out: 4096, dry: true, quality: 72 },
  mercury: {
    tif: `${USGS}Mercury_Messenger_USGS_DEM_Global_665m_v2.tif`,
    unit: 0.5,
    west: 0,
    radius: 2439.4,
    width: 5760,
    out: 3072,
  },
  venus: {
    tif: `${USGS}Venus_Magellan_Topography_Global_4641m_v02.tif`,
    west: -180,
    radius: 6051,
    width: 4096,
    out: 2048,
  },
  vesta: {
    tif: `${USGS}Vesta_Dawn_HAMO_DTM_DLR_Global_48ppd.tif`,
    fromCenter: true,
    west: -180,
    radius: 255,
    width: 4320,
    out: 2048,
  },
  ceres: {
    tif: `${USGS}Ceres_Dawn_FC_HAMO_DTM_DLR_Global_60ppd_Oct2016.tif`,
    west: 0,
    radius: 470,
    width: 5400,
    out: 2048,
  },
  pluto: {
    tif: `${USGS}Pluto_NewHorizons_Global_DEM_300m_Jul2017_16bit.tif`,
    west: 0,
    radius: 1188.3,
    width: 6222,
    out: 2048,
    poor: [
      [
        [-97, 38],
        [-80, 55],
        [-60, 64],
        [-25, 71],
        [5, 70],
        [35, 60],
        [55, 48],
        [72, 28],
        [72, 0],
        [-97, 0],
      ],
      [
        [108, -32],
        [145, -34],
        [181, -46],
        [181, -60],
        [108, -60],
      ],
    ],
  },
  charon: {
    tif: `${USGS}Charon_NewHorizons_Global_DEM_300m_Jul2017_16bit.tif`,
    west: -180,
    radius: 606,
    width: 4230,
    out: 2048,
    poor: [
      [
        [-181, 91],
        [181, 91],
        [181, 62],
        [-30, 62],
        [-48, 40],
        [-52, 20],
        [-61, 8],
        [-61, -40],
        [-181, -40],
      ],
      [
        [181, 62],
        [40, 62],
        [62, 38],
        [52, 25],
        [62, 0],
        [181, 0],
      ],
    ],
  },
  phobos: { tif: `${USGS}Phobos_ME_HRSC_DEM_Global_2ppd.tif`, west: -180, radius: 11.1, width: 698, shape: true },
};

// ---------- Reading elevations: rows from north to south, as floats, NaN where nothing was measured ----------
function img(file, bigEndian) {
  return async ({ width, unit = 1 }) => {
    const buf = await readFile(join(folder, file));
    if (buf.length !== width * width) throw new Error(`${file}: unexpected size`);
    return Float32Array.from({ length: buf.length / 2 }, (_, i) => (bigEndian ? buf.readInt16BE(2 * i) : buf.readInt16LE(2 * i)) * unit); // prettier-ignore
  };
}

async function etopo({ width }) {
  const { data, info } = await sharp(join(folder, 'etopo60.tif'), { limitInputPixels: false })
    .resize(width, width / 2)
    .raw({ depth: 'float' })
    .toBuffer({ resolveWithObject: true });
  const values = new Float32Array(data.buffer, data.byteOffset, data.length / 4);
  return Float32Array.from({ length: (width * width) / 2 }, (_, i) => values[i * info.channels]);
}

async function bytes(url, from, length) {
  for (let tries = 1; ; tries++) {
    try {
      const res = await fetch(url, { headers: { Range: `bytes=${from}-${from + length - 1}` } });
      if (res.status !== 206) throw new Error(`${url}: ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      if (tries > 6) throw err;
      await wait(1000 * tries);
    }
  }
}
// The USGS files are plain: little-endian, in strips of whole rows, not compressed. Of the many rows, one per row of the grid
// is enough; along a row, all values are averaged.
async function readTif(id, { tif, width, unit = 1 }) {
  const kept = join(folder, `${id}-${width}.f32`);
  if (existsSync(kept)) return new Float32Array((await readFile(kept)).buffer);
  const { url } = await fetch(tif, { method: 'HEAD' }), // where the file really is, to be sent there only once
    head = await bytes(url, 0, 400000),
    tag = {};
  for (let at = head.readUInt32LE(4), n = head.readUInt16LE(at), i = 0; i < n; i++) {
    const p = at + 2 + 12 * i,
      size = head.readUInt16LE(p + 2) === 3 ? 2 : 4,
      count = head.readUInt32LE(p + 4),
      from = size * count > 4 ? head.readUInt32LE(p + 8) : p + 8;
    tag[head.readUInt16LE(p)] = (k) => (size === 2 ? head.readUInt16LE(from + 2 * k) : head.readUInt32LE(from + 4 * k));
  }
  const [w, h, bits, packed, perStrip] = [256, 257, 258, 259, 278].map((t) => tag[t](0));
  if (packed !== 1) throw new Error(`${tif}: not a plain TIFF`);
  const height = width / 2,
    out = new Float32Array(width * height).fill(NaN);
  let next = 0,
    done = 0;
  const work = async () => {
    while (next < height) {
      const y = next++,
        line = Math.floor(((y + 0.5) * h) / height),
        size = (w * bits) / 8,
        row = await bytes(url, tag[273](Math.floor(line / perStrip)) + (line % perStrip) * size, size);
      for (let x = 0; x < width; x++) {
        let sum = 0,
          n = 0;
        for (let k = Math.floor((x * w) / width); k < Math.floor(((x + 1) * w) / width); k++) {
          const v = bits === 16 ? row.readInt16LE(2 * k) : row.readFloatLE(4 * k);
          if (v > -32768) ((sum += v), n++); // the lowest value marks a gap
        }
        if (n) out[y * width + x] = (sum / n) * unit;
      }
      if (++done % 500 === 0) console.log(`${id}: ${done} of ${height} rows`);
    }
  };
  await Promise.all(Array.from({ length: 32 }, work));
  await writeFile(kept, Buffer.from(out.buffer));
  return out;
}

// `poor`: outlines, as [longitude, latitude], of ground seen only from afar, where the elevations are mostly noise.
const inside = (outline, lon, lat) =>
  outline.reduce((is, [x, y], i) => {
    const [u, v] = outline.at(i - 1);
    return y > lat !== v > lat && lon < ((u - x) * (lat - y)) / (v - y) + x ? !is : is;
  }, false);
function withoutPoor(heights, { width: W, west, poor }) {
  if (!poor) return heights;
  return heights.map((h, i) => {
    const lon = (((((i % W) + 0.5) / W) * 360 + west + 540) % 360) - 180,
      lat = 90 - ((Math.floor(i / W) + 0.5) / (W / 2)) * 180;
    return poor.some((outline) => inside(outline, lon, lat)) ? NaN : h;
  });
}

// ---------- Slopes ----------
const site = (name) => fileURLToPath(new URL(`../../site/maps/${name}`, import.meta.url));
const code = (s) => Math.round(127.5 + 127.5 * Math.sign(s) * Math.sqrt(Math.min(1, Math.abs(s) / STEEPEST)));
// How far a point of the grid is from the nearest gap, as a weight that grows from 0 to 1 over some pixels: relief fades
// out toward ground without elevations instead of ending in a line.
function edges(heights, W, H, reach) {
  if (!heights.some(Number.isNaN)) return null;
  const far = Uint8Array.from(heights, (h) => (Number.isNaN(h) ? 0 : reach));
  const near = (i, k) => k >= 0 && k < far.length && (far[i] = Math.min(far[i], far[k] + 1));
  for (let i = 0; i < W * H; i++) (near(i, i - 1), near(i, i - W));
  for (let i = W * H - 1; i >= 0; i--) (near(i, i + 1), near(i, i + W));
  return (i) => Math.max(0, (far[i] - 1) / (reach - 1));
}
async function pack(id, world) {
  const { width: W, out, west, radius, fromCenter, dry, quality = 60 } = world,
    H = W / 2,
    heights = withoutPoor(await (world.read ? world.read(world) : readTif(id, world)), world),
    // The sea is level whatever lies below it.
    water = dry && (await sharp(site('earth-water.jpg')).resize(W, H).extractChannel(0).raw().toBuffer()),
    sure = edges(heights, W, H, 24),
    step = (2 * Math.PI) / W,
    rgb = Buffer.alloc(W * H * 3, 128);
  let steepest = 0,
    known = 0;
  for (let y = 0; y < H; y++) {
    const cos = Math.max(0.05, Math.cos((0.5 - (y + 0.5) / H) * Math.PI)),
      up = Math.max(0, y - 1) * W,
      down = Math.min(H - 1, y + 1) * W;
    for (let x = 0; x < W; x++) {
      const from = (x + ((-180 - west + 360) / 360) * W) % W, // our maps start at 180° west
        i = 3 * (y * W + x),
        here = heights[y * W + from],
        weight = sure ? sure(y * W + from) : water ? 1 - water[y * W + x] / 255 : 1;
      if (!weight) continue;
      const cell = step * (fromCenter ? here : radius * 1000 + here),
        east = (heights[y * W + ((from + 1) % W)] - heights[y * W + ((from + W - 1) % W)]) / (2 * cell * cos),
        north = (heights[up + from] - heights[down + from]) / (((down - up) / W) * cell);
      known += cos;
      if (Math.max(Math.abs(east), Math.abs(north)) > STEEPEST) steepest += cos;
      rgb[i] = code(east * weight);
      rgb[i + 1] = code(north * weight);
    }
  }
  const { size } = await sharp(rgb, { raw: { width: W, height: H, channels: 3 } })
    .resize(out, out / 2)
    .jpeg({ quality, chromaSubsampling: '4:4:4', mozjpeg: true })
    .toFile(site(`${id}-relief.jpg`));
  console.log(
    `${id}: ${Math.round(size / 1024)} KB, measured on ${((100 * known) / (H * W * (2 / Math.PI))).toFixed(1)}% of the surface, ` +
      `steeper than 45° on ${((100 * steepest) / known).toFixed(2)}% of that`,
  );
}
// Phobos: only the shape, softened over 3°, since its photographs fit the elevations no better than that. Distances from
// the center in units of 10 m, in 129 rows of 256 from pole to pole, starting at 180° west.
async function packShape(id, world) {
  const { width: W, west, radius } = world,
    heights = blur(await readTif(id, world), W, W / 2, 3),
    file = new URL('../../site/data/shapes.json', import.meta.url),
    shapes = JSON.parse(await readFile(file, 'utf8')),
    r = new Uint16Array(129 * 256);
  for (let j = 0; j <= 128; j++)
    for (let i = 0; i < 256; i++) {
      const y = Math.min(W / 2 - 1, Math.max(0, (j / 128) * (W / 2) - 0.5)),
        x = (((i / 256) * 360 - 180 - west + 360) / 360) * W - 0.5 + W,
        at = (a, b) => heights[Math.min(W / 2 - 1, b) * W + (a % W)];
      const [a, b] = [Math.floor(x), Math.floor(y)],
        top = at(a, b) + (at(a + 1, b) - at(a, b)) * (x - a),
        low = at(a, b + 1) + (at(a + 1, b + 1) - at(a, b + 1)) * (x - a);
      r[j * 256 + i] = Math.round((radius * 1000 + top + (low - top) * (y - b)) / 10);
    }
  for (const j of [0, 128])
    r.fill(r.slice(j * 256, j * 256 + 256).reduce((a, b) => a + b) / 256, j * 256, j * 256 + 256);
  shapes[id] = Buffer.from(r.buffer).toString('base64');
  await writeFile(file, JSON.stringify(shapes));
  console.log(`${id}: shape`);
}

for (const [id, world] of Object.entries(WORLDS))
  if (!only.length || only.includes(id)) await (world.shape ? packShape : pack)(id, world);
