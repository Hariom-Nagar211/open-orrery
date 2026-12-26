/* =====================================================================
   THE PANEL OF THE JOURNEY: how far from home, in the time light needs, and the line of stations
   ===================================================================== */
import { lightTime } from '../astro/cosmos.js';
import { DAY_MS, J2000_MS } from '../core/constants.js';
import { $ } from '../core/format.js';
import { compact } from '../core/layout.js';
import { state } from '../core/state.js';
import { foldView } from '../ui/panels.js';
import { closeJourney, goHome, journey, openJourney, travelTo } from './journey.js';
import { lastPassed, stationsAt } from './stations.js';

const AT_HOME = 60000; // km: closer than this you are home

const count = (t) => `${t.value.toLocaleString('en-US')} ${t.unit}${t.value === 1 ? '' : 's'}`;
const lightDistance = (t) => `${t.value.toLocaleString('en-US')} light-${t.unit}${t.value === 1 ? '' : 's'}`;
function leftIn(t, km) {
  const then = new Date(J2000_MS + state.days * DAY_MS - (km / 299792.458) * 1000),
    year = then.getUTCFullYear();
  if (t.unit !== 'year' || isNaN(year)) return `The light you see from home left it ${count(t)} ago.`;
  return `The light you see from home left it ${count(t)} ago, ${year > 0 ? `in ${year}` : 'before our calendar began'}.`;
}

export function wireJourney() {
  $('btn-journey').addEventListener('click', openJourney);
  $('journey-close').addEventListener('click', closeJourney);
  $('journey-home').addEventListener('click', goHome);
  const about = $('journey-about');
  about.addEventListener('toggle', () => about.open && about.scrollIntoView({ block: 'nearest' }));
}

let wasFolded = false,
  shownAt = 0,
  drawn = '',
  told = null;
export function journeyCard(show, now) {
  const panel = $('journey');
  if (panel.hidden === show) {
    panel.hidden = !show;
    document.body.classList.toggle('on-journey', show);
    // On wide screens both would stand in the same corner. Afterwards the settings are as they were.
    if (show) wasFolded = $('view').classList.contains('collapsed');
    foldView(show || wasFolded);
    shownAt = 0;
  }
  if (!show || now - shownAt < 120) return;
  shownAt = now;
  const list = stationsAt(state.days),
    t = lightTime(journey.km),
    near = journey.km < AT_HOME;
  $('journey-far').textContent = near ? 'At home' : `${lightDistance(t)} from home`;
  $('journey-then').textContent = near ? '' : leftIn(t, journey.km);

  const ids = list.map((s) => s.id).join();
  if (ids !== drawn) {
    drawn = ids;
    $('journey-stations').replaceChildren(
      ...list.map((s) => {
        const li = document.createElement('li'),
          b = document.createElement('button');
        b.dataset.station = s.id;
        b.append(Object.assign(document.createElement('span'), { textContent: s.name }), document.createElement('i'));
        b.addEventListener('click', () => travelTo(s.id));
        li.append(b);
        return li;
      }),
    );
  }
  $('journey-about').hidden = journey.outside < 0.05;
  const passed = lastPassed(list, journey.km * 1.0001);
  for (const s of list) {
    const b = $('journey-stations').querySelector(`[data-station="${s.id}"]`);
    b.lastChild.textContent = count(lightTime(s.km));
    b.classList.toggle('passed', s.km <= journey.km);
    if (s.id === passed?.id) b.setAttribute('aria-current', 'step');
    else b.removeAttribute('aria-current');
  }
  if ((passed?.id ?? '') !== told) {
    if (compact())
      $('journey-stations').querySelector('[aria-current]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
    told = passed?.id ?? '';
    $('journey-name').textContent = passed
      ? (passed.reached ?? `Past ${passed.name.replace(/^(The|Our) /, (x) => x.toLowerCase())}`)
      : 'On the way out';
    $('journey-text').textContent = passed
      ? passed.text
      : 'Zoom out and keep going, or choose a station. A small ring always marks home.';
  }
}
