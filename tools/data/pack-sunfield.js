// Makes site/data/sunfield.b64: the magnetic field at the surface of the whole Sun, one map for each rotation since April 2010.
// Input: one folder with <rotation>.fits, the files hmi.Synoptic_Mr_small.<rotation>.fits (1 MB each) from
//   http://jsoc.stanford.edu/data/hmi/synoptic/
// Usage: node tools/data/pack-sunfield.js <folder>
// Courtesy of NASA/SDO and the AIA and HMI science teams; released as CC0.
// Each map becomes spherical harmonics up to degree 60, one byte each. What the poles hide is filled with the mean of the
// nearest latitudes that were seen, and the small total that is left (the Sun has no single pole) is taken off.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { COUNT, DEGREE, analyse } from '../../site/js/astro/sunfield.js';

const folder = process.argv[2],
  W = 720,
  H = 360;
const files = readdirSync(folder)
  .filter((f) => /^\d{4}\.fits$/.test(f))
  .sort();
export function readMap(path) {
  const file = readFileSync(path),
    head = file.toString('latin1', 0, 28800);
  let end = head.search(/END {77}/) + 80;
  end = Math.ceil(end / 2880) * 2880;
  const key = (k) => Number(head.match(new RegExp(`(?:^|.{80})*?${k.padEnd(8)}= +([-\\d.E+]+)`))?.[1]);
  if (key('NAXIS1') !== W || key('NAXIS2') !== H || key('BITPIX') !== -32)
    throw new Error(`${path}: not the expected map`);
  // Row 0 of the file is the south; ours is the north. Columns run with growing longitude from 0.
  const grid = new Float64Array(W * H);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) grid[(H - 1 - j) * W + i] = file.readFloatBE(end + 4 * (j * W + i));
  const holes = grid.reduce((n, v) => n + !Number.isFinite(v), 0);
  for (const north of [true, false]) {
    let seen = NaN;
    for (let k = H / 2 - 1; k >= 0; k--) {
      const j = north ? k : H - 1 - k,
        good = [];
      for (let i = 0; i < W; i++) if (Number.isFinite(grid[j * W + i])) good.push(grid[j * W + i]);
      if (good.length > W * 0.6) {
        const mean = good.reduce((a, b) => a + b) / good.length;
        seen = k < H / 5 && Number.isFinite(seen) ? seen * 0.7 + mean * 0.3 : mean;
      }
      for (let i = 0; i < W; i++) if (!Number.isFinite(grid[j * W + i])) grid[j * W + i] = seen;
    }
  }
  return { grid, holes };
}
const thetas = Array.from({ length: H }, (_, j) => Math.acos(1 - (2 * (j + 0.5)) / H)),
  weights = thetas.map(() => 1 / H);
const first = +files[0].slice(0, 4),
  last = +files.at(-1).slice(0, 4),
  n = last - first + 1,
  bytes = Buffer.alloc(6 + n * (DEGREE + 1 + COUNT));
bytes.writeUInt16LE(first, 0);
bytes.writeUInt16LE(n, 2);
bytes.writeUInt16LE(DEGREE, 4);
let before = null;
for (let k = 0; k < n; k++) {
  const name = `${first + k}.fits`;
  let c = before;
  if (files.includes(name)) {
    const { grid, holes } = readMap(join(folder, name));
    if (holes > 0.2 * W * H)
      console.log(`${name}: ${Math.round((100 * holes) / W / H)}% missing, the map before it is used`);
    else c = analyse(grid, W, thetas, weights);
  } else console.log(`${name} is missing, the map before it is used`);
  before = c;
  for (let l = 0; l <= DEGREE; l++) {
    let top = 0;
    for (let i = l * l; i < (l + 1) ** 2; i++) top = Math.max(top, l ? Math.abs(c[i]) : 0);
    const code = Math.max(0, Math.min(255, Math.ceil((Math.log2(top || 1e-9) + 8) * 16))),
      s = 2 ** (code / 16 - 8) / 127;
    bytes[6 + k * (DEGREE + 1) + l] = code;
    for (let i = l * l; i < (l + 1) ** 2; i++)
      bytes.writeInt8(l ? Math.round(c[i] / s) : 0, 6 + n * (DEGREE + 1) + k * COUNT + i);
  }
}
const packed = deflateRawSync(bytes, { level: 9 });
writeFileSync(new URL('../../site/data/sunfield.b64', import.meta.url), packed.toString('base64') + '\n');
console.log(`${n} maps, rotations ${first} to ${last}, ${Math.round((packed.length * 4) / 3 / 1024)} KB`);
