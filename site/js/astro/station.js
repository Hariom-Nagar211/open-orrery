/* =====================================================================
   THE SPACE STATION, AROUND TODAY
   Its orbit changes from day to day, so it cannot be stored with the page. CelesTrak publishes fresh elements and lets
   web pages read them; it asks to be asked no more often than needed. So: only when someone chooses the station,
   only with "Sharper maps" on, and an answer is kept for hours. Away from the elements' date nothing is shown.
   ===================================================================== */
import { DAY_MS, J2000_MS } from '../core/constants.js';
import { state } from '../core/state.js';
import { CRAFT, toTDB } from './orbits.js';
import { satellite, toEcliptic } from './sgp4.js';

const SOURCE = 'https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=CSV',
  KEEP = 8 * 3600000, // ms before asking again
  BEFORE = 1, // days around the elements' date for which they are good enough
  AFTER = 3,
  STEP = 2 / 1440; // days between the points of the path

const store = {
  read: () => {
    try {
      return JSON.parse(localStorage.getItem('station'));
    } catch {
      return null;
    }
  },
  write: (v) => {
    try {
      localStorage.setItem('station', JSON.stringify(v));
    } catch {
      /* private window */
    }
  },
};
export function readElements(csv) {
  const [names, values] = csv
    .trim()
    .split(/\r?\n/)
    .map((line) => line.split(','));
  const e = Object.fromEntries(names.map((k, i) => [k, values?.[i]]));
  if (e.NORAD_CAT_ID !== '25544' || !(e.MEAN_MOTION > 14)) throw new Error('Not the elements of the station.');
  return e;
}
export const elementsDate = (e) => (Date.parse(`${e.EPOCH}Z`) - J2000_MS) / DAY_MS;
// A path in the same form as the stored ones.
export function stationPath(e) {
  const at = satellite(e),
    epoch = elementsDate(e),
    n = Math.round((BEFORE + AFTER) / STEP) + 1,
    t = new Float64Array(n),
    v = new Float32Array(7 * n);
  for (let i = 0; i < n; i++) {
    const utc = epoch - BEFORE + i * STEP,
      s = at((utc - epoch) * 1440);
    t[i] = toTDB(utc);
    v.set([...toEcliptic(utc, s.slice(0, 3)), ...toEcliptic(utc, s.slice(3))], 7 * i + 1);
  }
  return { legs: [{ c: 'earth', orbit: true, t0: t[0], t1: t[n - 1], n, t, v }], near: [] };
}
let asking = null; // one answer per visit, whatever it is
export async function loadStation() {
  const kept = store.read(),
    now = (Date.now() - J2000_MS) / DAY_MS;
  let csv = kept?.csv;
  if (!(Date.now() - kept?.at < KEEP)) {
    if (!state.show.detail) throw new Error('Switch on “Sharper maps” to let the page ask where the station is');
    asking ||= fetch(SOURCE, { referrerPolicy: 'no-referrer', credentials: 'omit' })
      .catch((err) => {
        asking = null; // nobody was reached, so trying again is fine
        throw err;
      })
      .then((res) => {
        if (!res.ok) {
          store.write({ at: Date.now(), csv: kept?.csv }); // told to stop, so do not ask again for hours
          throw new Error(res.status);
        }
        return res.text();
      });
    try {
      const fresh = await asking;
      readElements(fresh);
      store.write({ at: Date.now(), csv: (csv = fresh) });
    } catch {
      /* an older answer may still do */
    }
  }
  const e = csv && readElements(csv),
    age = e && now - elementsDate(e);
  if (!e || age > AFTER || age < -BEFORE)
    throw new Error('The place of the space station could not be loaded. It needs a connection');
  CRAFT.iss = stationPath(e);
  return elementsDate(e);
}
