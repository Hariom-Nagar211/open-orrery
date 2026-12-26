/* =====================================================================
   PHONES AND TABLETS: the info panel as a sheet, the drawers, and the free part of the screen
   The sheet opens as a small peek and grows by a tap or a drag on its top. Whoever fills #info-content and adds
   the class `open` gets this by itself; content with a search field opens in full.
   The page also learns how much room is left for the scene: `free` in pixels, and for style sheets the lengths
   --free-top and --free-bottom, measured from the edges of the screen. Anything new that floats over the scene can use them.
   ===================================================================== */
import { clamp } from '../core/constants.js';
import { $ } from '../core/format.js';
import { compact, phone, roomFactor, settle, sideSheet } from '../core/layout.js';

const info = $('info'),
  content = $('info-content'),
  root = document.documentElement;
export const free = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };

let mode = 'closed', // 'closed', 'peek' or 'full'
  peek = 0, // heights in px
  full = 0,
  drag = null;
export const sheetMode = () => mode;
// A new card starts at its beginning. On small screens the content scrolls, on large ones the panel.
export const toTop = () => (info.scrollTop = content.scrollTop = 0);

// ---------- Heights ----------
function measure() {
  const top = info.getBoundingClientRect().top - content.scrollTop,
    bottomOf = (el) => el.getBoundingClientRect().bottom - top,
    rows = [...content.querySelectorAll(':scope > .lead > .live-row')].filter((r) => r.offsetParent),
    text = content.querySelector(':scope > .info-desc');
  // A peek shows the name and kind, then two live facts, or the first two lines of the text.
  let end = bottomOf(content.firstElementChild);
  if (rows.length) end = bottomOf(rows[Math.min(1, rows.length - 1)]);
  else if (text) end = Math.min(bottomOf(text), text.getBoundingClientRect().top - top + 2 * lineHeight(text));
  peek = Math.round(end + 12);

  const { top: view, height } = visible(),
    keyboard = window.innerHeight - view - height,
    above = document.body.classList.contains('scoped') ? $('scope') : $('topbar');
  // Typing: the keyboard covers the lower part, so the sheet moves up and may use all that is left.
  const typing = keyboard > 120;
  info.classList.toggle('typing', typing);
  root.style.setProperty('--keyboard', `${typing ? keyboard : 0}px`);
  let limit;
  if (typing) limit = height - 16;
  else if (sideSheet())
    limit = window.innerHeight - 16 - (above === $('scope') ? above.getBoundingClientRect().bottom : 0);
  else {
    const room = $('timebar').getBoundingClientRect().top - above.getBoundingClientRect().bottom - 16;
    limit = Math.min(room, 0.58 * window.innerHeight);
  }
  full = Math.round(Math.min(limit, bottomOf(content.lastElementChild) + 18));
  peek = Math.min(peek, full);
}
const lineHeight = (el) => parseFloat(getComputedStyle(el).lineHeight) || 20;
const visible = () => {
  const v = window.visualViewport;
  return v ? { top: v.offsetTop, height: v.height } : { top: 0, height: window.innerHeight };
};

function show(height) {
  info.style.height = `${height}px`;
  measureFree(height);
}
function setMode(next) {
  mode = next;
  const isFull = next === 'full';
  info.classList.toggle('peek', next === 'peek');
  $('info-grab').setAttribute('aria-expanded', isFull);
  $('info-grab').setAttribute('aria-label', isFull ? 'Show less' : 'Show more');
  if (!isFull) content.scrollTop = 0;
  if (next !== 'closed') show(isFull ? full : peek);
}
export function expandSheet() {
  if (compact() && mode !== 'closed') setMode('full');
}
// Out of the way, to look at something in the scene.
export function tuckSheet() {
  if (phone()) info.classList.remove('open');
  else if (compact() && mode === 'full') setMode('peek');
}

// ---------- The free part ----------
function measureFree(sheet) {
  const w = window.innerWidth,
    h = window.innerHeight;
  Object.assign(free, { left: 0, top: 0, right: w, bottom: h });
  if (!compact() || document.body.classList.contains('ui-hidden')) return;
  const box = (id) => $(id).getBoundingClientRect(),
    bar = box('timebar');
  root.style.setProperty('--below-topbar', `${box('topbar').bottom + 8}px`);
  root.style.setProperty('--beside-topbar', `${box('topbar').right + 8}px`);
  root.style.setProperty('--above-timebar', `${h - bar.top + 8}px`);
  free.top = Math.max(box('topbar').bottom, box('scope').bottom); // a hidden bar measures 0
  free.bottom = bar.top;
  if (document.body.classList.contains('on-journey')) {
    if (sideSheet()) free.right = box('journey').left;
    else free.bottom = box('journey').top;
  } else if (mode !== 'closed') {
    if (!sideSheet()) free.bottom -= sheet + 8;
    // In the corner a peek barely covers anything; as it grows, the picture moves over.
    else free.right -= (w - box('info').left) * clamp((sheet - peek) / Math.max(1, full - peek), 0, 1);
  }
  if (!phone() && $('bodies').classList.contains('show')) free.left = box('bodies').right;
  root.style.setProperty('--free-top', `${free.top}px`);
  root.style.setProperty('--free-bottom', `${h - free.bottom}px`);
}
// How much farther away to stop so that a world fits beside the panels.
export function fitScreen(fill) {
  if (!compact()) return 1;
  const bottom = $('timebar').getBoundingClientRect().top - (sideSheet() ? 0 : peek || 130);
  return roomFactor(window.innerWidth, bottom - free.top, window.innerHeight, fill);
}

// ---------- Keeping up with changes ----------
const EXTRAS = ['btn-reverse', 'btn-now', 'date-input', 'btn-hide-ui'];
let tucked = '';
// The less used controls live in the time bar on wide screens and in the View drawer on small ones.
function placeExtras() {
  const want = !compact() ? 'wide' : phone() && !sideSheet() ? 'narrow' : 'compact';
  if (want === tucked) return;
  tucked = want;
  const bar = $('timebar'),
    drawer = $('time-more');
  if (want === 'wide') {
    bar.prepend($('btn-reverse'));
    bar.querySelector('.divider').after($('btn-now'), $('date-input'));
    $('btn-overview').after($('btn-hide-ui'));
    document.body.insertBefore($('help'), $('lost'));
  } else {
    drawer.append(...EXTRAS.map($));
    if (want === 'compact') bar.prepend($('btn-reverse'));
    $('view').querySelector('.view-body').append($('help'));
  }
}
export function layoutSheet() {
  placeExtras();
  if (!compact()) {
    info.classList.remove('peek', 'typing');
    info.style.height = '';
    mode = info.classList.contains('open') ? 'peek' : 'closed';
    measureFree(0);
    return;
  }
  if (drag?.moved) return;
  measureFree(mode === 'full' ? full : peek); // first the bars, which the heights depend on
  if (mode === 'closed') return;
  measure();
  setMode(mode);
}
const isOpen = () => info.classList.contains('open');
function update() {
  if (!compact()) return;
  if (!isOpen()) {
    if (mode !== 'closed') setMode('closed');
    layoutSheet();
    return;
  }
  if (mode === 'closed') mode = 'peek';
  if (content.querySelector('.find')) mode = 'full';
  layoutSheet();
}

// ---------- Dragging ----------
const onHandle = (t) =>
  (mode === 'peek' || t.closest('#info-grab, .info-head')) && !t.closest('#info-content button, a, input, .close');
function begin(y, time) {
  drag = { y, time, height: info.offsetHeight, speed: 0, moved: false };
}
function move(y, time) {
  const up = drag.y - y;
  if (!drag.moved) {
    if (Math.abs(up) < 6) return;
    drag.moved = true;
    info.classList.add('dragging');
  }
  const height = clamp(drag.height + up, peek * 0.3, full),
    dt = time - drag.time;
  if (dt > 0) drag.speed = 0.6 * drag.speed + 0.4 * (((drag.lastY ?? drag.y) - y) / dt);
  drag.lastY = y;
  drag.time = time;
  show(height);
}
function end(time) {
  const { moved, speed } = drag,
    height = info.offsetHeight;
  if (time - drag.time > 120) drag.speed = 0; // held still before letting go
  drag = null;
  info.classList.remove('dragging');
  if (!moved) return setMode(mode === 'full' ? 'peek' : 'full');
  const to = settle({ height, speed, peek, full });
  if (to === 'closed') $('info-close').click();
  else setMode(to);
}
function drop() {
  if (!drag) return;
  drag = null;
  info.classList.remove('dragging');
  setMode(mode);
}

// ---------- Drawers: the list of worlds and the View panel ----------
const DRAWERS = { 'btn-bodies': 'bodies', 'btn-more': 'view' };
export function openDrawer(id) {
  for (const [button, panel] of Object.entries(DRAWERS)) {
    const on = panel === id;
    $(panel).classList.toggle('show', on);
    $(button).setAttribute('aria-expanded', on);
    $(button).classList.toggle('on', on);
  }
  layoutSheet();
}
const drawerOpen = () => Object.values(DRAWERS).find((id) => $(id).classList.contains('show'));
// After a choice, the list gives way to the scene. A tablet has room for both.
export const choiceMade = () => phone() && openDrawer(null);
// True if there was something to close.
export function closeDrawers() {
  const open = compact() && drawerOpen();
  if (!open || (open === 'bodies' && !phone())) return false;
  openDrawer(null);
  return true;
}

export function wireSheet() {
  for (const [button, panel] of Object.entries(DRAWERS))
    $(button).addEventListener('click', () => openDrawer($(panel).classList.contains('show') ? null : panel));
  if (compact() && !phone() && window.innerWidth >= 900) openDrawer('bodies');

  info.addEventListener('pointerdown', (e) => {
    if (compact() && e.isPrimary && e.button === 0 && onHandle(e.target)) {
      begin(e.clientY, e.timeStamp);
      info.setPointerCapture(e.pointerId);
    }
  });
  info.addEventListener('pointermove', (e) => drag && !drag.pull && e.isPrimary && move(e.clientY, e.timeStamp));
  info.addEventListener('pointerup', (e) => drag && !drag.pull && e.isPrimary && end(e.timeStamp));
  info.addEventListener('pointercancel', () => !drag?.pull && drop());
  // The pointer handles taps on the grip; a click without one comes from the keyboard or a screen reader.
  $('info-grab').addEventListener('click', (e) => {
    if (e.detail === 0) setMode(mode === 'full' ? 'peek' : 'full');
  });
  // Pulling down on text that is already at its top closes the sheet, as people expect from other apps.
  let from = null;
  content.addEventListener(
    'touchstart',
    (e) => {
      const free = compact() && mode === 'full' && content.scrollTop <= 0 && e.touches.length === 1;
      from = free && !onHandle(e.target) && !e.target.closest('input') ? e.touches[0].clientY : null;
    },
    { passive: true },
  );
  content.addEventListener(
    'touchmove',
    (e) => {
      const y = e.touches[0].clientY;
      if (from !== null && !drag) {
        if (y < from - 3 || !e.cancelable) from = null;
        else if (y > from + 3) {
          begin(from, e.timeStamp);
          drag.pull = true;
        }
      }
      if (!drag?.pull) return;
      e.preventDefault();
      move(y, e.timeStamp);
    },
    { passive: false },
  );
  content.addEventListener('touchend', (e) => drag?.pull && (drag.moved ? end(e.timeStamp) : drop()));
  content.addEventListener('touchcancel', () => drag?.pull && drop());

  new MutationObserver(() => isOpen() !== (mode !== 'closed') && update()).observe(info, {
    attributes: true,
    attributeFilter: ['class'],
  });
  const live = (change) => change.target.closest?.('.live-row'); // numbers that tick do not change the layout
  new MutationObserver((changes) => changes.every(live) || update()).observe(content, {
    childList: true,
    subtree: true,
  });
  new MutationObserver(layoutSheet).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  const sizes = new ResizeObserver(layoutSheet);
  for (const id of ['topbar', 'timebar', 'scope', 'journey']) sizes.observe($(id));
  window.visualViewport?.addEventListener('resize', () => compact() && layoutSheet());
}
