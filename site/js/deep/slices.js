// Long work in small pieces, so that the flight goes on smoothly meanwhile. job: a generator that yields now and then.
const SLICE = 6; // ms of work at a time
const pause = () => new Promise((r) => setTimeout(r));
export async function inSlices(job) {
  let step = job.next();
  for (let t0 = performance.now(); !step.done; step = job.next())
    if (performance.now() - t0 > SLICE) {
      await pause();
      t0 = performance.now();
    }
  return step.value;
}
