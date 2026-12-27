// Reads rows of very large plain TIFFs from a server, without fetching the rest. Every answer is kept in a folder.
// A file that is already there under its own name is read instead.
import { existsSync } from 'node:fs';
import { mkdir, open, readFile, rename, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function bytes(url, from, length) {
  if (!/^https?:/.test(url)) {
    const file = await open(url),
      { buffer } = await file.read(Buffer.alloc(length), 0, length, from);
    await file.close();
    return buffer;
  }
  for (let tries = 1; ; tries++) {
    try {
      const res = await fetch(url, { headers: { Range: `bytes=${from}-${from + length - 1}` } });
      if (res.status === 429) {
        const pause = Number(res.headers.get('retry-after')) || 15 * tries; // asked to slow down
        console.log(`the server asks to wait ${pause} s`);
        await wait(1000 * pause);
      }
      if (res.status !== 206) throw new Error(`${url}: ${res.status}`);
      const got = Buffer.from(await res.arrayBuffer());
      if (got.length !== length) throw new Error(`${url}: ${got.length} bytes instead of ${length}`);
      return got;
    } catch (err) {
      if (tries > 6) throw err;
      await wait(1000 * tries);
    }
  }
}

const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 12: 8, 16: 8 }; // bytes per value, by TIFF type
// Little-endian, not compressed, in strips of whole rows; also the 64-bit kind used for files over 4 GB.
async function readHead(address) {
  const { url } = /^https?:/.test(address) ? await fetch(address, { method: 'HEAD' }) : { url: address }; // where the file really is, to be sent there only once
  const top = await bytes(url, 0, 16),
    big = top.readUInt16LE(2) === 43,
    num = (b, at, size) =>
      size === 1
        ? b[at]
        : size === 2
          ? b.readUInt16LE(at)
          : size === 4
            ? b.readUInt32LE(at)
            : Number(b.readBigUInt64LE(at));
  const dir = big ? num(top, 8, 8) : num(top, 4, 4),
    list = await bytes(url, dir, 4096),
    entry = big ? 20 : 12,
    first = big ? 8 : 2,
    word = big ? 8 : 4;
  const tag = {};
  for (let i = 0, n = num(list, 0, first); i < n; i++) {
    const p = first + entry * i,
      type = list.readUInt16LE(p + 2),
      count = num(list, p + 4, word),
      size = SIZE[type],
      at = p + 4 + word;
    tag[list.readUInt16LE(p)] = { type, count, size, at, away: size * count > word ? num(list, at, word) : null };
  }
  const values = async (id) => {
    const t = tag[id];
    if (!t) return null;
    const b = t.away === null ? list.subarray(t.at) : await bytes(url, t.away, t.size * t.count);
    return Array.from({ length: t.count }, (_, k) =>
      t.type === 12 ? b.readDoubleLE(8 * k) : num(b, t.size * k, t.size),
    );
  };
  const one = async (id, usual) => (await values(id))?.[0] ?? usual;
  const width = await one(256),
    height = await one(257),
    bits = await one(258),
    perStrip = await one(278, height),
    strips = await values(273),
    size = (width * bits) / 8;
  if ((await one(259, 1)) !== 1 || tag[324] || (await one(277, 1)) !== 1)
    throw new Error(`${address}: not a plain TIFF`);
  return {
    url,
    width,
    height,
    bits,
    perStrip,
    strips,
    size,
    scale: await values(33550),
    corner: await values(33922),
    geo: await values(34736),
  };
}

export async function openTiff(address, folder) {
  await mkdir(folder, { recursive: true });
  const here = join(folder, basename(address));
  if (existsSync(here)) address = here;
  const about = join(folder, `${basename(address)}.head.json`),
    head = existsSync(about) ? JSON.parse(await readFile(about, 'utf8')) : await readHead(address);
  await writeFile(about, JSON.stringify(head));
  const { url, perStrip, strips, size } = head;
  const where = (y) => strips[Math.floor(y / perStrip)] + (y % perStrip) * size;
  // Rows from, from + step, ... below `to`, one after the other.
  async function rows(from, to, step = 1) {
    const kept = join(folder, `${basename(address)}-${from}-${to}-${step}.rows`);
    if (existsSync(kept)) return readFile(kept);
    const count = Math.ceil((to - from) / step),
      out = Buffer.allocUnsafe(count * size),
      jobs = [];
    for (let i = 0; i < count;) {
      let n = 1; // neighbors in the file are fetched together, up to 4 MB
      while (
        step === 1 &&
        i + n < count &&
        (n + 1) * size <= 4194304 &&
        where(from + i + n) === where(from + i) + n * size
      )
        n++;
      jobs.push([i, n]);
      i += n;
    }
    const all = jobs.length;
    const work = async () => {
      while (jobs.length) {
        const [i, n] = jobs.shift();
        (await bytes(url, where(from + i * step), n * size)).copy(out, i * size);
        if (jobs.length % 5 === 0) console.log(`${basename(address)}: ${all - jobs.length} of ${all}`);
      }
    };
    await work(); // one at a time: the archives limit how much one may ask
    await writeFile(`${kept}.part`, out);
    await rename(`${kept}.part`, kept);
    return out;
  }
  return { ...head, rows };
}
