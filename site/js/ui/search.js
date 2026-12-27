/* =====================================================================
   FINDING A WORLD by name or number, above the list of bodies
   ===================================================================== */
import { belt, findAsteroids } from '../astro/asteroids.js';
import { bodies } from '../core/state.js';
import { asteroid, indexOf, loadAsteroidShapes, nameOf } from '../scene/asteroid.js';
import { crafts } from '../scene/spacecraft.js';
import { focusOn } from '../view/camera.js';
import { fmtSize } from './asteroid-card.js';
import { choiceMade } from './sheet.js';

function button(name, note, color, go) {
  const b = document.createElement('button');
  b.className = 'body-btn';
  b.innerHTML = `<span class="dot"></span><span class="two"></span>`;
  b.firstChild.style.background = color;
  b.lastChild.textContent = name;
  b.lastChild.append(Object.assign(document.createElement('small'), { textContent: note }));
  b.addEventListener('click', () => {
    go();
    choiceMade();
  });
  return b;
}
const rockButton = (i) =>
  button(nameOf(i), `Asteroid ${belt.number[i]} \u00b7 ${fmtSize(i)}`, '#b9b2a6', () => focusOn(asteroid(i)));

export function buildSearch(nav) {
  nav.insertAdjacentHTML(
    'beforeend',
    `<div class="find world-find"><input type="search" id="world-q" placeholder="Find a world or asteroid" autocomplete="off" spellcheck="false" enterkeyhint="go" aria-label="Find a world by name, or an asteroid by name or number" aria-controls="world-found"></div>
    <div id="world-found" aria-live="polite"></div>`,
  );
  const q = nav.querySelector('#world-q'),
    found = nav.querySelector('#world-found');
  const look = () => {
    const text = q.value.trim().toLowerCase();
    found.replaceChildren();
    if (!text) return;
    const worlds = [...bodies, ...crafts]
      .filter((b) => b.rock === undefined && b.name.toLowerCase().includes(text))
      .sort((a, b) => a.name.toLowerCase().indexOf(text) - b.name.toLowerCase().indexOf(text))
      .slice(0, 4);
    found.append(
      ...worlds.map((b) => button(b.name, b.type || '', b.color, () => focusOn(b))),
      ...findAsteroids(belt, text, 8 - worlds.length).map(rockButton),
    );
    if (!found.children.length) {
      const none = Object.assign(document.createElement('div'), { className: 'source' });
      none.textContent = `Nothing found. The list has the ${belt.count.toLocaleString('en-US')} brightest asteroids of the main belt, most of them 4 km wide or larger.`;
      found.append(none);
    }
  };
  q.addEventListener('input', look);
  q.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') found.querySelector('button')?.click();
    else if (e.key === 'Escape') {
      q.value = '';
      look();
      q.blur();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  });
}

// Those whose shape is known, largest first.
export function listAsteroids(nav) {
  const box = document.createElement('details');
  box.innerHTML = '<summary class="nav-title">Asteroids with a measured shape</summary>';
  nav.append(box);
  box.addEventListener('toggle', async () => {
    if (!box.open || box.children.length > 1) return;
    try {
      const numbers = Object.entries(await loadAsteroidShapes()).sort((a, b) => b[1].km - a[1].km);
      if (box.children.length === 1) box.append(...numbers.map(([n]) => rockButton(indexOf(+n))));
    } catch (err) {
      console.error(err);
      box.open = false; // so that opening it again tries again
    }
  });
}
