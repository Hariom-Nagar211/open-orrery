/* =====================================================================
   THE CARD OF A PLACE IN SATURN'S RINGS: what is measured there, what is computed, and what is drawn
   ===================================================================== */
import { PLACES } from '../astro/ring-patch.js';
import { DEG } from '../core/constants.js';
import { $, folded } from '../core/format.js';
import { byId } from '../core/state.js';
import { DIVES } from '../data/dives.js';
import { compact, touch } from '../core/layout.js';
import { expandSheet, sheetMode, toTop, tuckSheet } from '../ui/sheet.js';
import { dive, diving } from './state.js';
import { enterDive, toShadow, watchClumps } from './view.js';

export function wireDiveCard() {
  $('dive-about').addEventListener('click', () => {
    const open = $('info').classList.contains('open');
    if (open && (!compact() || sheetMode() === 'full')) $('info').classList.remove('open');
    else {
      if (!open) diveCard();
      setTimeout(expandSheet, 0); // once the sheet knows its new content
    }
  });
}
const size = (m) => (m < 0.1 ? `${+(m * 100).toPrecision(1)} cm` : `${+m.toPrecision(2)} m`);
export function diveCard() {
  const d = diving(),
    P = PLACES[d.id],
    { depth } = dive.pieces.P === P ? { depth: dive.pieces.light.uLayer.value.x } : {},
    wide = (2 * Math.asin(byId.saturn.radius / P.km)) / DEG,
    fromPanel = $('info').contains(document.activeElement);
  $('info').classList.add('open');
  $('info-content').innerHTML = `
    <div class="info-head"><div><div class="info-name" id="dive-name" tabindex="-1">${d.name}</div><div class="info-type">Saturn’s rings · ${P.km.toLocaleString('en-US')} km from the planet’s center</div></div></div>
    <div class="info-desc">${d.text}</div>
    <div class="live-row"><span>Sun</span><span id="dive-sun"></span></div>
    <div class="live-row"><span>Saturn</span><span>${Math.round(wide)}° wide</span></div>
    <div class="live-row"><span>Once around it</span><span>${((2 * Math.PI) / dive.pieces.motion.s.W / 3600).toFixed(1)} hours</span></div>
    <div class="section-title">Dive into</div>
    <div class="info-actions wrap">${DIVES.map(
      (o) =>
        `<button class="text-btn${o === d ? ' on' : ''}" data-dive="${o.id}"${o === d ? ' aria-current="true"' : ''}>${o.name}</button>`,
    ).join('')}</div>
    <div class="section-title">Moments</div>
    <div class="info-actions wrap">${d.clumps ? '<button class="text-btn" id="dive-clumps">Watch clumps form</button>' : ''}<button class="text-btn" id="dive-shadow">Into Saturn’s shadow</button></div>
    <p class="place-note stand-note">${
      touch()
        ? 'Drag to look around. Two fingers move you forward and back.'
        : 'Drag to look around. The wheel or W and S move you forward and back, A and D sideways, E and Q up and down.'
    }</p>
    <div class="section-title">What is real here</div>
    <div class="source"><span class="badge real">Measured</span>How much ring there is: it stops ${Math.round(100 * (1 - Math.exp(-depth)))}% of the light of a star right behind it. How many pieces there are of each size, from ${size(P.least)} to about ${size(P.most)} in radius. Their color and brightness.</div>
    <div class="source"><span class="badge real">Computed</span>Where each piece larger than 25 cm in radius is and how it moves: Saturn’s pull, their own gravity and soft bumps, for a square ${P.box} m wide that repeats on all sides. It runs at up to 10 minutes per second. ${d.clumps ? 'The clumps form by themselves, and lean like those Cassini found.' : 'No clumps form here, and Cassini found none.'}</div>
    <div class="source"><span class="badge painted">Drawn</span>The shape of the pieces. Nobody has ever seen one: the best pictures show nothing smaller than a few hundred meters. Pieces smaller than 25 cm in radius are scattered by chance and only circle along.</div>
    <div class="source"><span class="badge painted">Missing</span>Grains below ${size(0.05)} in radius, and how the pieces turn.</div>
    ${d.unsure ? `<div class="source"><span class="badge painted">Uncertain</span>${d.unsure}</div>` : ''}
    ${folded(
      'Data sources',
      `<div class="source"><span class="badge real">Amount</span>Cassini, watching the star Beta Centauri behind the rings: <a href="https://doi.org/10.1088/0004-6256/140/6/1569" target="_blank" rel="noopener">Colwell et al. 2010</a>, Astronomical Journal 140, 1569.</div>
    <div class="source"><span class="badge real">Sizes</span>${
      d.clumps
        ? '<a href="https://doi.org/10.1016/j.icarus.2016.04.039" target="_blank" rel="noopener">Jerousek et al. 2016</a>, Icarus 279, 36.'
        : '<a href="https://doi.org/10.1016/j.icarus.2019.113565" target="_blank" rel="noopener">Jerousek et al. 2020</a>, Icarus 344, 113565.'
    }</div>
    <div class="source"><span class="badge real">Bumps</span>Ice in the laboratory: <a href="https://doi.org/10.1038/309333a0" target="_blank" rel="noopener">Bridges et al. 1984</a>, Nature 309, 333.</div>`,
    )}`;
  for (const b of $('info-content').querySelectorAll('[data-dive]'))
    b.addEventListener('click', () => b.dataset.dive !== diving()?.id && enterDive(b.dataset.dive));
  $('dive-clumps')?.addEventListener('click', () => (watchClumps(), tuckSheet()));
  $('dive-shadow').addEventListener('click', () => (toShadow(), tuckSheet()));
  refreshDiveCard(true);
  toTop();
  if (fromPanel) $('dive-name').focus({ preventScroll: true });
}
let last = 0;
export function refreshDiveCard(force) {
  const now = performance.now(),
    row = $('dive-sun');
  if (!row || !diving() || (!force && now - last < 500)) return;
  last = now;
  row.textContent =
    dive.shine < 0.01
      ? 'Behind Saturn'
      : dive.shine < 0.99
        ? 'At Saturn’s edge'
        : `${Math.abs(dive.sunAlt).toFixed(1)}° ${dive.sunAlt > 0 ? 'north' : 'south'} of the ring`;
}
