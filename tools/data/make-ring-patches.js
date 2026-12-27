// Makes site/data/ring-patches.json: four patches of Saturn's rings after many orbits, when clumps have formed or not.
// Nothing is downloaded. The amounts are Cassini's (site/data/saturn-rings.b64), the sizes and laws are in
// site/js/astro/ring-patch.js. Usage: node tools/data/make-ring-patches.js [--dry]
import { readFileSync, writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { PLACES, STEPS, packPatch, patchReport, scatter, step } from '../../site/js/astro/ring-patch.js';
import { START, depthOf } from '../../site/js/astro/ringlight.js';

// The average light that comes through 100 km to both sides, as an optical depth.
function depthAt(km) {
  const profile = Buffer.from(
    readFileSync(new URL('../../site/data/saturn-rings.b64', import.meta.url), 'utf8'),
    'base64',
  );
  let through = 0;
  for (let k = -100; k <= 100; k++) through += Math.exp(-depthOf(profile[km + k - START])) / 201;
  return +(-Math.log(through)).toFixed(4); // as it is stored, because the number of pieces follows from it
}
if (isMainThread) {
  const out = {};
  await Promise.all(
    Object.keys(PLACES).map(
      (id) =>
        new Promise((done, fail) => {
          const w = new Worker(new URL(import.meta.url), { workerData: { id }, argv: process.argv.slice(2) });
          w.on('message', ({ patch, report }) => {
            out[id] = patch;
            console.log(id, JSON.stringify(report));
          });
          w.on('error', fail);
          w.on('exit', done);
        }),
    ),
  );
  const file = new URL('../../site/data/ring-patches.json', import.meta.url);
  if (!process.argv.includes('--dry'))
    writeFileSync(file, JSON.stringify(Object.fromEntries(Object.keys(PLACES).map((id) => [id, out[id]]))) + '\n');
} else {
  const P = PLACES[workerData.id],
    depth = depthAt(P.km);
  let seed = 20261227;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    s = scatter(P, depth, random),
    dt = (2 * Math.PI) / s.W / STEPS;
  for (let k = 0; k < P.orbits * STEPS; k++) step(s, dt);
  parentPort.postMessage({ patch: packPatch(s, depth), report: { depth, ...patchReport(s) } });
}
