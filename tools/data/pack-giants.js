// Makes the maps of Jupiter, Saturn, Uranus and Neptune from Hubble's yearly OPAL maps.
// Input: a folder with the color "globalmap.tif" files named below, from https://archive.stsci.edu/hlsp/opal
// Usage: npm install --no-save sharp && node tools/data/pack-giants.js path/to/folder
//
// OPAL maps start at longitude 0 on the left and use planetographic latitude. Ours start at 180°, and their rows
// follow the angle on a sphere that is then squashed, so every row is looked up again.
// The filters are not quite red, green and blue: colors are toned toward how the planets look to the eye.
import sharp from 'sharp';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const folder = process.argv[2];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const step = (a, b, x) => ((t) => t * t * (3 - 2 * t))(clamp((x - a) / (b - a)));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

async function open(name) {
  const { data, info } = await sharp(join(folder, `${name}.tif`))
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const px = (x, y) => {
    const i = 3 * (clamp(y, 0, h - 1) * w + (((x % w) + w) % w));
    return [data[i], data[i + 1], data[i + 2]];
  };
  // Color at an east longitude and a planetographic latitude, in degrees.
  const at = (lon, lat) => {
    const x = (lon / 360) * w - 0.5,
      y = ((90 - lat) / 180) * h - 0.5;
    const x0 = Math.floor(x),
      y0 = Math.floor(y),
      fx = x - x0,
      fy = y - y0;
    return mix(mix(px(x0, y0), px(x0 + 1, y0), fx), mix(px(x0, y0 + 1), px(x0 + 1, y0 + 1), fx), fy);
  };
  const mean = (lat) => {
    const sum = [0, 0, 0];
    for (let k = 0; k < 360; k++) at(k + 0.5, lat).forEach((v, i) => (sum[i] += v / 360));
    return sum;
  };
  return { at, mean };
}

async function save(id, width, flattening, color) {
  const height = width / 2,
    out = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    const beta = Math.PI * (0.5 - (y + 0.5) / height);
    const lat = (Math.atan(Math.tan(beta) / (1 - flattening)) * 180) / Math.PI;
    for (let x = 0; x < width; x++)
      color(((x + 0.5) / width) * 360 + 180, lat).forEach(
        (v, i) => (out[3 * (y * width + x) + i] = Math.round(clamp(v, 0, 255))),
      );
  }
  const file = fileURLToPath(new URL(`../../site/maps/${id}.jpg`, import.meta.url));
  const { size } = await sharp(out, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 88, chromaSubsampling: '4:4:4' })
    .toFile(file);
  console.log(`${id}: ${width} × ${height}, ${Math.round(size / 1024)} KB`);
}
const grey = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
const saturate = (c, k) => c.map((v) => grey(c) + (v - grey(c)) * k);

// Jupiter, December 2025. The last degrees around both poles take the average color of the ring next to them.
{
  const map = await open('jup25a'),
    north = map.mean(76),
    south = map.mean(-74);
  await save('jupiter', 3600, 0.0649, (lon, lat) =>
    saturate(mix(mix(map.at(lon, lat), north, step(75, 80, lat)), south, step(-73, -78, lat)), 0.88),
  );
}
// Saturn: the rings always hide part of it. The north is from June 2019, the south from 2026, matched near the equator.
{
  const north = await open('sat19a'),
    south = await open('sat26a');
  const a = north.mean(-5),
    b = south.mean(-5),
    gain = a.map((v, i) => v / b[i]);
  const gold = [214, 196, 158];
  // The southern map is stitched from several views; even out the darker seams between them.
  const lats = Array.from({ length: 26 }, (_, i) => -10 - 2 * i);
  const column = Array.from({ length: 360 }, (_, k) =>
    lats.reduce((t, l) => t + grey(south.at(k + 0.5, l)) / lats.length, 0),
  );
  const level = column.reduce((t, v) => t + v / 360, 0);
  const even = (lon) => {
    const x = (((lon - 0.5) % 360) + 360) % 360,
      k = Math.floor(x);
    return level / (column[k] + (column[(k + 1) % 360] - column[k]) * (x - k));
  };
  await save('saturn', 1800, 0.098, (lon, lat) => {
    const n = lat > -7 ? north.at(lon, lat) : null,
      s = lat < -3 ? south.at(lon, lat).map((v, i) => v * gain[i] * even(lon)) : null;
    const c = n && s ? mix(s, n, step(-7, -3, lat)) : n || s;
    const l = grey(c);
    return c.map((v, i) => l * (0.3 * (v / l) + 0.7 * (gold[i] / grey(gold))) * 1.03);
  });
}
// Uranus, October 2026: the bright north polar cap. The south is turned away from Earth and is filled in plain.
{
  const map = await open('ura26a'),
    blue = [168, 214, 222],
    cap = [214, 234, 232],
    plain = map.mean(6)[0];
  await save('uranus', 1024, 0.0229, (lon, lat) => {
    const red = plain + ((lat > 0 ? map.at(lon, lat)[0] : plain) - plain) * step(0, 8, lat);
    return mix(blue, cap, clamp((red - 135) / 116));
  });
}
// Neptune, August 2026. The far north is turned away from Earth and is filled in plain.
{
  const map = await open('nep26a'),
    base = [150, 190, 219],
    edge = map.mean(30);
  await save('neptune', 1024, 0.0171, (lon, lat) => {
    const c = mix(map.at(lon, Math.min(lat, 62)), edge, step(26, 40, lat));
    const cloud = clamp((c[0] - 122) / 130) * 0.8; // high white clouds stand out in red light
    return mix(
      base.map((v) => v * (0.35 + 0.65 * (c[1] / 200))),
      [236, 242, 246],
      cloud * step(-75, -60, lat),
    );
  });
}
