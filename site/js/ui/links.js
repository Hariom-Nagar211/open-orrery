/* =====================================================================
   LINKS THAT SHARE A VIEW: copying one, and opening one
   ===================================================================== */
import { decodeLink, encodeLink } from '../core/link-format.js';
import { $ } from '../core/format.js';
import { rounded, townAt } from '../ground/guess.js';
import { placeAt } from '../ground/places.js';
import { inSky, mySky } from '../ground/state.js';
import { toast } from './events.js';
import { endTour } from './tour.js';
import { focusCard, hideCard, showCard } from './visit-card.js';
import { stopRide } from '../deep/play.js';
import { known, openView, takeView } from '../view/snapshot.js';

const onDisk = location.protocol === 'file:';
const address = (view) => location.href.split('#')[0] + encodeLink(view);

// ---------- Sharing ----------
function share() {
  const view = takeView();
  if (inSky()) askAboutPlace(view);
  else send(view);
}
// A city says where somebody lives, so it only goes into a link when the visitor picks the button that says so.
function askAboutPlace(view) {
  const { place } = mySky;
  const card = showCard({
    label: 'Share this sky',
    title: 'Share this sky',
    text: `Without your place, the link shows this moment from the reader\u2019s own city. With it, anyone who has the link can see that you picked ${place.name}.`,
    actions: [
      ['Leave my place out', () => done(view), true],
      [`Include ${place.name}`, async () => done({ ...view, place: await townAt(place).catch(() => rounded(place)) })],
      ['Cancel', hideCard],
    ],
    className: 'ask',
  });
  const done = (v) => {
    hideCard();
    send(v);
  };
  card.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    hideCard();
  });
  focusCard(card.querySelector('.main'));
}
async function send(view) {
  const url = address(view);
  if (navigator.share && !onDisk && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ title: 'Open Orrery', url });
      return;
    } catch (err) {
      if (err.name === 'AbortError') return; // closed the share sheet
    }
  }
  if (await copy(url))
    toast(onDisk ? 'Link copied. It opens this view from this file, on this computer.' : 'Link to this view copied');
  else showLink(url);
}
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // No permission or an old browser: copy the way it was done before.
    const box = document.createElement('textarea'),
      had = document.activeElement;
    box.value = text;
    box.style.cssText = 'position:fixed;opacity:0';
    document.body.append(box);
    box.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      /* then the link is shown instead */
    }
    box.remove();
    had?.focus?.({ preventScroll: true });
    return ok;
  }
}
function showLink(url) {
  const card = showCard({
    label: 'Link to this view',
    title: 'Copy this link',
    actions: [['Done', hideCard, true]],
    className: 'ask',
  });
  const box = document.createElement('input');
  box.readOnly = true;
  box.value = url;
  box.setAttribute('aria-label', 'Link to this view');
  card.querySelector('.visit-row').before(box);
  focusCard(box);
  box.select();
}

// ---------- Opening ----------
// Returns true if the address holds a view. now: while the page is still starting.
export async function openLink(now = false) {
  if (!/^#\d+\//.test(location.hash)) return false;
  const view = decodeLink(location.hash, known());
  if (!view) {
    toast(`This link could not be read${now ? ', so here is the whole solar system' : ''}`);
    return false;
  }
  endTour({ restore: false });
  stopRide();
  hideCard();
  // Name and time zone come from this page's own list of towns, never from the link.
  const place = view.place && (await placeAt(...view.place).catch(() => null));
  openView(view, { now, place });
  if (view.where === 'sky' && !place && !mySky.place) toast('Pick your city to see this sky from there');
  return true;
}
// The address of what is on screen, without the visitor's place.
export const viewLink = () => address(takeView());
export function wireLinks() {
  $('btn-share').addEventListener('click', share);
  window.addEventListener('hashchange', () => openLink());
}
