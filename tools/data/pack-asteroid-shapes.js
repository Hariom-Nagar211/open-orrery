// Makes site/data/asteroid-shapes.json: the measured shapes, sizes and axes of 28 large asteroids of the main belt.
// Input: a folder with <number>-shape.txt and <number>-spin.txt from DAMIT, the Database of Asteroid Models from Inversion
// Techniques (https://damit.cuni.cz/projects/damit/, CC BY 4.0, Ďurech et al. 2010). On the page of each model below,
// https://damit.cuni.cz/projects/damit/asteroid_models/view/<model>, they are called shape.txt and IAUspin.
// Usage: node tools/data/pack-asteroid-shapes.js <folder>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// number: [model at DAMIT, who measured it]. All are scaled to kilometers there and may have hollows.
const MODELS = {
  2: [4395, 'Marsset et al. 2020'],
  3: [786, 'Viikinkoski et al. 2015'],
  6: [5925, 'Vernazza et al. 2021'],
  7: [1854, 'Viikinkoski et al. 2017'],
  8: [5928, 'Vernazza et al. 2021'],
  9: [5927, 'Vernazza et al. 2021'],
  10: [4392, 'Vernazza et al. 2020'],
  15: [5910, 'Vernazza et al. 2021'],
  16: [1806, 'Viikinkoski et al. 2018'],
  18: [5911, 'Vernazza et al. 2021'],
  19: [5912, 'Vernazza et al. 2021'],
  21: [282, 'Carry et al. 2010'],
  22: [16282, 'Brož et al. 2023'],
  24: [5916, 'Vernazza et al. 2021'],
  31: [4399, 'Yang et al. 2020'],
  41: [1793, 'Carry et al. 2019'],
  45: [1812, 'Hanuš et al. 2017'],
  52: [463, 'Hanuš et al. 2017'],
  87: [719, 'Hanuš et al. 2017'],
  88: [5926, 'Vernazza et al. 2021'],
  89: [1805, 'Vernazza et al. 2018'],
  121: [156, 'Viikinkoski et al. 2017'],
  130: [1856, 'Hanuš et al. 2017'],
  216: [1826, 'Hanuš et al. 2017'],
  354: [5919, 'Vernazza et al. 2021'],
  511: [5921, 'Vernazza et al. 2021'],
  532: [1814, 'Hanuš et al. 2017'],
  704: [4393, 'Hanuš et al. 2020'],
};

const folder = process.argv[2],
  numbers = (name) =>
    readFileSync(join(folder, name), 'utf8')
      .trim()
      .split(/\r?\n/)
      .map((line) => line.trim().split(/\s+/).map(Number));
const lines = Object.entries(MODELS).map(([number, [model, by]]) => {
  const [[count, faces], ...rest] = numbers(`${number}-shape.txt`),
    points = rest.slice(0, count),
    corners = rest.slice(count).map((f) => f.map((k) => k - 1));
  if (corners.length !== faces || corners.some((f) => f.length !== 3))
    throw new Error(`${number}: not a mesh of triangles`);
  let volume = 0;
  for (const f of corners) {
    const [a, b, c] = f.map((k) => points[k]);
    volume +=
      (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) /
      6;
  }
  if (!(volume > 0)) throw new Error(`${number}: inside out`);
  const size = [0, 1, 2].map((k) => Math.max(...points.map((p) => p[k])) - Math.min(...points.map((p) => p[k]))),
    step = Math.max(...points.flat().map(Math.abs)) / 32767,
    [[ra, dec, Wd], [jd, W]] = numbers(`${number}-spin.txt`),
    base64 = (list) => Buffer.from(list.buffer).toString('base64');
  return `"${number}":${JSON.stringify({
    model,
    by,
    km: +(2 * Math.cbrt((3 * volume) / (4 * Math.PI))).toFixed(1), // diameter of a ball with the same volume
    size: size.map(Math.round),
    pole: { ra, dec, W0: +((((W - Wd * (jd - 2451545)) % 360) + 360) % 360).toFixed(3), Wd },
    step: +step.toPrecision(8),
    points: base64(Int16Array.from(points.flat(), (x) => Math.round(x / step))), // x, y, z in steps, z along the axis
    corners: base64(Uint16Array.from(corners.flat())),
  })}`;
});
writeFileSync(new URL('../../site/data/asteroid-shapes.json', import.meta.url), `{\n${lines.join(',\n')}\n}\n`);
console.log(`${lines.length} shapes, ${(lines.join().length / 1024).toFixed(0)} KB`);
