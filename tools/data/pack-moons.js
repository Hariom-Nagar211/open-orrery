// Makes the maps of Saturn's moons Mimas, Tethys, Dione and Iapetus and of the five large moons of Uranus.
//
// Saturn's moons: the fine detail comes from the USGS mosaics, the same ones the sharper tiles are cut from, so the
// two line up. Large-scale color and brightness come from the Cassini color maps made by Paul Schenk (NASA/JPL-Caltech/
// Space Science Institute/Lunar and Planetary Institute). Those reach into the ultraviolet and infrared, so the
// colors are toned down toward what the eye would see.
//
// Moons of Uranus: Voyager 2 mosaics by the USGS, from JPL's Solar System Simulator. Voyager only saw the south, lit
// by the summer Sun. The rest gets one plain tone, the moon's average, so that everyone can see where knowledge ends.
// Usage: npm install --no-save sharp && node tools/data/pack-moons.js <folder for downloads>
import sharp from 'sharp';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const folder = process.argv[2];
await mkdir(folder, { recursive: true });
async function download(name, url) {
  const file = join(folder, name);
  try {
    return await readFile(file);
  } catch {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    await writeFile(file, bytes);
    return bytes;
  }
}
const save = async (id, rgb, W, quality) => {
  const out = fileURLToPath(new URL(`../../site/maps/${id}.jpg`, import.meta.url));
  const { size } = await sharp(rgb, { raw: { width: W, height: W / 2, channels: 3 } })
    .jpeg({ quality, mozjpeg: true })
    .toFile(out);
  console.log(`${id}: ${Math.round(size / 1024)} KB`);
};
// Three box blurs, wrapping around in longitude: close to a Gaussian.
function blur(src, W, H, r) {
  let a = Float32Array.from(src);
  const b = new Float32Array(W * H),
    n = 2 * r + 1;
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < H; y++) {
      let s = 0;
      for (let x = -r; x <= r; x++) s += a[y * W + ((x + W) % W)];
      for (let x = 0; x < W; x++) {
        b[y * W + x] = s / n;
        s += a[y * W + ((x + r + 1) % W)] - a[y * W + ((x - r + W) % W)];
      }
    }
    const c = new Float32Array(W * H);
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += b[Math.min(H - 1, Math.max(0, y)) * W + x];
      for (let y = 0; y < H; y++) {
        c[y * W + x] = s / n;
        s += b[Math.min(H - 1, y + r + 1) * W + x] - b[Math.max(0, y - r) * W + x];
      }
    }
    a = c;
  }
  return a;
}
const gray = async (bytes, W) =>
  Float32Array.from(
    await sharp(bytes)
      .resize(W, W / 2, { fit: 'fill' })
      .toColourspace('b-w')
      .raw()
      .toBuffer(),
  );

// ---------- Saturn's moons ----------
// soft: how far (map pixels) the color map is smoothed; vivid: how much of its color to keep; gain: brightness;
// lift: how much to raise the darkest tones, which screens would swallow
// crisp: strength of the detail
const SATURN = {
  mimas: { layer: 'CASSINI_MIMAS_MOSAIC', pia: 18437, soft: 24, vivid: 0.12, gain: 1.15 },
  tethys: { layer: 'CASSINI', pia: 18439, soft: 24, vivid: 0.12, gain: 1.3 },
  dione: { layer: 'CASSINI_VOYAGER', pia: 18434, soft: 18, vivid: 0.12, gain: 1.2 },
  iapetus: { layer: 'CASSINI_VOYAGER', pia: 18436, soft: 9, vivid: 0.6, gain: 1.05, lift: 30 },
};
async function saturn(id) {
  const m = SATURN[id],
    W = 2048,
    H = W / 2;
  const mosaic = await download(
    `${id}.png`,
    `https://planetarymaps.usgs.gov/cgi-bin/mapserv?map=/maps/saturn/${id}_simp_cyl.map&SERVICE=WMS&VERSION=1.1.1` +
      `&REQUEST=GetMap&LAYERS=${m.layer}&STYLES=&SRS=EPSG:4326&BBOX=-180,-90,180,90&WIDTH=4096&HEIGHT=2048&FORMAT=image/png`,
  );
  const color = await download(
    `PIA${m.pia}.jpg`,
    `https://assets.science.nasa.gov/dynamicimage/assets/science/psd/photojournal/pia/pia18/pia${m.pia}/PIA${m.pia}.jpg?w=4000&h=2000&fit=clip`,
  );
  const fine = await gray(mosaic, W),
    low = blur(fine, W, H, m.soft);
  const rgb = await sharp(color).resize(W, H, { fit: 'fill' }).toColourspace('srgb').removeAlpha().raw().toBuffer();
  const tone = [0, 1, 2].map((c) => {
    const ch = new Float32Array(W * H); // these maps begin at longitude 0, ours at 180°
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) ch[y * W + x] = rgb[3 * (y * W + ((x + W / 2) % W)) + c];
    return blur(ch, W, H, m.soft);
  });
  const out = Buffer.alloc(3 * W * H),
    lift = m.lift || 0;
  for (let i = 0; i < W * H; i++) {
    const l = 0.3 * tone[0][i] + 0.59 * tone[1][i] + 0.11 * tone[2][i],
      k = (m.gain * (fine[i] + 6)) / (low[i] + 6);
    for (let c = 0; c < 3; c++) out[3 * i + c] = Math.min(255, (l + (tone[c][i] - l) * m.vivid + lift) * k);
  }
  await save(id, out, W, 74);
}

// ---------- Moons of Uranus ----------
// color: average color of the finished map; plain: where the filling is cut from [west, east, south, north];
// crisp: strength of the detail
const URANUS = {
  ariel: { file: 'ura1vuu2', color: [186, 182, 176], crisp: 1.5 },
  umbriel: { file: 'ura2vuu2', color: [112, 110, 108], crisp: 1.5 },
  titania: { file: 'ura3vuu2', color: [160, 150, 141], crisp: 1.2 },
  oberon: { file: 'ura4vuu2', color: [146, 134, 125], crisp: 0.9 },
  miranda: { file: 'ura5vuu2', color: [184, 180, 172], crisp: 1.1 },
};
async function uranus(id) {
  const m = URANUS[id],
    W = 1440,
    H = W / 2,
    N = W * H;
  const raw = await gray(await download(`${m.file}.tif`, `https://space.jpl.nasa.gov/tmaps/pix/${m.file}.tif`), W);
  // Unseen: black, and connected to the dark north. Black spots inside the pictures are real shadows or dark floors.
  const dark = new Float32Array(N),
    todo = Array.from({ length: W }, (_, x) => x);
  while (todo.length) {
    const i = todo.pop(),
      x = i % W,
      row = i - x;
    if (dark[i] || raw[i] >= 12) continue;
    dark[i] = 1;
    todo.push(row + ((x + 1) % W), row + ((x + W - 1) % W));
    if (row) todo.push(i - W);
    if (row < N - W) todo.push(i + W);
  }
  // With a soft edge, and a margin of a few pixels where the pictures are ragged.
  const seen = blur(dark, W, H, 3).map((v) => 1 - Math.min(1, v * 5));
  // Local brightness, from ever wider surroundings where the near ones were not photographed.
  const low = new Float32Array(N),
    left = new Float32Array(N).fill(1),
    lit = raw.map((v, i) => v * seen[i]);
  for (const r of [10, 30, 90, 240]) {
    const v = blur(lit, W, H, r),
      w = blur(seen, W, H, r);
    for (let i = 0; i < N; i++) {
      const k = r === 240 ? left[i] : left[i] * Math.min(1, w[i] * 1.6);
      low[i] += k * (w[i] > 1e-6 ? v[i] / w[i] : 0);
      left[i] -= k;
    }
  }
  const detail = raw.map((v, i) => (seen[i] > 0.98 ? Math.log((v + 8) / (low[i] + 8)) : 0));
  let mean = 0,
    area = 0,
    all = 0;
  const light = new Float32Array(N);
  for (let y = 0; y < H; y++)
    for (let x = 0, c = Math.cos((0.5 - (y + 0.5) / H) * Math.PI); x < W; x++) {
      const i = y * W + x;
      light[i] = (low[i] + 8) * Math.exp(m.crisp * detail[i]);
      mean += light[i] * c * seen[i];
      area += c * seen[i];
      all += c;
    }
  mean /= area;
  const out = Buffer.alloc(3 * N);
  for (let i = 0; i < N; i++) {
    const tone = (light[i] / mean) * seen[i] + 1 - seen[i];
    for (let c = 0; c < 3; c++) out[3 * i + c] = Math.min(255, m.color[c] * tone);
  }
  console.log(`${id}: ${Math.round(100 * (1 - area / all))}% never photographed`);
  await save(id, out, W, 78);
}

for (const id in SATURN) await saturn(id);
for (const id in URANUS) await uranus(id);
