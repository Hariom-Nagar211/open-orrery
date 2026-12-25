// Asks JPL Horizons (https://ssd.jpl.nasa.gov/horizons/) for positions and keeps every answer in a folder,
// so that running a script again does not ask twice. Used by the other scripts in this folder.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const J2000 = 2451545;
export const days = (utc) =>
  typeof utc === 'number' ? utc : Date.parse(utc.length > 10 ? `${utc}Z` : `${utc}T00:00:00Z`) / 86400000 - 10957.5;

// Rows of [TDB days from J2000, x, y, z, vx, vy, vz] in km and km/s, ecliptic J2000.
// `from` and `to` are days from J2000; `steps` is how many equal parts the span is cut into.
export async function vectors(folder, target, center, from, to, steps) {
  const rows = [],
    parts = Math.ceil(steps / 40000);
  for (let p = 0; p < parts; p++) {
    // Cut at whole steps, so that the times stay evenly spaced across the parts.
    const cut = (i) => Math.round((steps * i) / parts),
      at = (i) => from + ((to - from) * cut(i)) / steps;
    rows.push(...(await ask(folder, target, center, at(p), at(p + 1), cut(p + 1) - cut(p))).slice(p ? 1 : 0));
  }
  return rows;
}

async function ask(folder, target, center, a, b, steps) {
  const query = {
    COMMAND: target,
    CENTER: `500@${center}`,
    START_TIME: `JD${(a + J2000).toFixed(8)}`,
    STOP_TIME: `JD${(b + J2000).toFixed(8)}`,
    STEP_SIZE: steps,
    EPHEM_TYPE: 'VECTORS',
    REF_PLANE: 'ECLIPTIC',
    VEC_TABLE: 2,
    OUT_UNITS: 'KM-S',
    CSV_FORMAT: 'YES',
    OBJ_DATA: 'NO',
  };
  const text = Object.entries(query)
    .map(([k, v]) => `${k}=${encodeURIComponent(`'${v}'`)}`)
    .join('&');
  const file = join(folder, `${createHash('sha1').update(text).digest('hex').slice(0, 16)}.json`);
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    /* not asked before */
  }
  await mkdir(folder, { recursive: true });
  for (let tries = 0; ; tries++) {
    const res = await fetch(`https://ssd.jpl.nasa.gov/api/horizons.api?format=text&${text}`),
      answer = await res.text(),
      at = answer.indexOf('$$SOE');
    if (at >= 0) {
      const rows = answer
        .slice(at + 5, answer.indexOf('$$EOE'))
        .trim()
        .split('\n')
        .map((line) => line.split(','))
        .map((c) => [+(c[0] - J2000).toFixed(9), ...c.slice(2, 8).map(Number)]);
      await writeFile(file, JSON.stringify(rows));
      return rows;
    }
    if (tries > 2) throw new Error(`${target}: ${answer.trim().slice(-400)}`);
    await new Promise((r) => setTimeout(r, 2000));
  }
}
