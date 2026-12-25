// The small card at the bottom that invites to the tour, carries its captions, and asks before a city goes into a link.
// There is one at a time. It never covers the whole scene and never takes the keyboard unless asked for.
import { $ } from '../core/format.js';
import { closeDrawers } from './sheet.js';

let card = null;
let from = null; // what had the focus before the card took it

// Text goes in as text. actions: [label, what to do, is it the main one]
export function showCard({ label, title, text, actions = [], className = '' }) {
  hideCard();
  closeDrawers();
  $('toast').classList.remove('show'); // it would lie on top
  card = document.createElement('section');
  card.id = 'visit';
  card.className = `panel ${className}`;
  card.tabIndex = -1;
  card.setAttribute('aria-label', label);
  if (title) add('h2', title);
  if (text) add('p', text);
  if (actions.length) {
    const row = add('div');
    row.className = 'visit-row';
    for (const [name, act, main] of actions) {
      const b = document.createElement('button');
      b.className = main ? 'text-btn main' : 'text-btn';
      b.textContent = name;
      b.addEventListener('click', act);
      row.append(b);
    }
  }
  document.body.append(card);
  place();
  return card;
}
function add(tag, text = '') {
  const el = document.createElement(tag);
  el.textContent = text;
  card.append(el);
  return el;
}
export function hideCard() {
  if (!card) return;
  const had = card.contains(document.activeElement);
  card.remove();
  card = null;
  if (had && from?.isConnected) from.focus({ preventScroll: true });
  from = null;
}
export function focusCard(el = card) {
  if (!card.contains(document.activeElement)) from = document.activeElement;
  el.focus({ preventScroll: true });
}
export const cardIs = (className) => !!card?.classList.contains(className);

// Just above the time controls, wherever those are.
function place() {
  if (!card) return;
  const bar = $('timebar').getBoundingClientRect(),
    low = bar.height && bar.top > window.innerHeight / 2 ? window.innerHeight - bar.top : 0;
  card.style.setProperty('--above', `${low + 12}px`);
}
window.addEventListener('resize', place);
