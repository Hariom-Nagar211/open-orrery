// Reads a relief map without a browser: the average color of every 8 × 8 pixels, which a progressive JPEG stores first.
import { readFileSync } from 'node:fs';

export function readSlopes(id) {
  const d = readFileSync(new URL(`../site/maps/${id}-relief.jpg`, import.meta.url));
  const tables = {},
    scale = {}, // by component: what one step of its average is worth
    quant = {},
    parts = [];
  let width, height;
  for (let at = 2; d[at + 1] !== 0xd9;) {
    const kind = d[at + 1],
      end = at + 2 + d.readUInt16BE(at + 2);
    let p = at + 4;
    if (kind === 0xdb)
      while (p < end) {
        const [wide, k] = [d[p] >> 4, d[p] & 15];
        quant[k] = wide ? d.readUInt16BE(p + 1) : d[p + 1];
        p += wide ? 129 : 65;
      }
    if (kind === 0xc4)
      while (p < end) {
        const table = (tables[d[p]] = {});
        let code = 0,
          v = p + 17;
        for (let bits = 1; bits <= 16; bits++, code <<= 1)
          for (let n = d[p + bits]; n > 0; n--) table[(1 << bits) | code++] = d[v++];
        p = v;
      }
    if (kind === 0xc0) throw new Error(`${id}: not a progressive JPEG`);
    if (kind === 0xc2) {
      [height, width] = [d.readUInt16BE(p + 1) / 8, d.readUInt16BE(p + 3) / 8];
      for (let i = 0; i < d[p + 5]; i++) {
        const [c, sampling, q] = d.subarray(p + 6 + 3 * i);
        if (sampling !== 0x11) throw new Error(`${id}: colors are stored at a lower resolution`);
        parts.push(c);
        scale[c] = quant[q] / 8;
      }
    }
    at = end;
    if (kind !== 0xda) continue;
    // A scan. The first ones hold the averages, each as the difference from the block before.
    const n = d[p],
      list = Array.from({ length: n }, (_, i) => ({
        c: d[p + 1 + 2 * i],
        table: tables[d[p + 2 + 2 * i] >> 4],
        last: 0,
      })),
      averages = d[p + 1 + 2 * n] === 0;
    if (averages) {
      if (d[p + 3 + 2 * n]) throw new Error(`${id}: averages in several steps`);
      let left = 0,
        byte = 0;
      const bit = () => {
        if (!left) {
          byte = d[at++];
          if (byte === 0xff) at++;
          left = 8;
        }
        return (byte >> --left) & 1;
      };
      for (const x of list) scale[x.c] = { step: scale[x.c], values: new Float32Array(width * height) };
      for (let i = 0; i < width * height; i++)
        for (const x of list) {
          let code = 1;
          do code = (code << 1) | bit();
          while (x.table[code] === undefined);
          const bits = x.table[code];
          let v = 0;
          for (let k = 0; k < bits; k++) v = (v << 1) | bit();
          x.last += bits && v < 1 << (bits - 1) ? v - (1 << bits) + 1 : v;
          scale[x.c].values[i] = x.last * scale[x.c].step;
        }
    }
    while (d[at] !== 0xff || d[at + 1] === 0) at++;
  }
  const [Y, Cb, Cr] = parts.map((c) => scale[c].values);
  // Back from the stored root to the slope, toward the east and the north.
  const slope = (v) => ((v / 127.5) * Math.abs(v)) / 127.5;
  return {
    width,
    height,
    east: Y.map((v, i) => slope(v + 1.402 * Cr[i])),
    north: Y.map((v, i) => slope(v - 0.344136 * Cb[i] - 0.714136 * Cr[i])),
  };
}
