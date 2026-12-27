/* =====================================================================
   BESIDE THE WINDOW: height and speed, the words of this second, and the code that belongs to it
   ===================================================================== */
import { CONTACT, STEP_OUT, daysAt } from '../astro/descent.js';
import { $ } from '../core/format.js';
import { compact } from '../core/layout.js';
import { app, state } from '../core/state.js';
import { ALARMS, CODE, CODE_URL, PROGRAMS, WORDS, WORDS_END, nowIn } from '../data/apollo11.js';
import { ride } from '../stand/view.js';
import { stand, standing } from '../stand/state.js';
import { setDateInput, setPlaying, setReverse, setSpeed, updateClock } from '../ui/panels.js';
import { layoutSheet } from '../ui/sheet.js';
import { utcDays } from '../scene/spacecraft.js';

const FOOT = 0.3048;
let wired = false,
  shown = {},
  code = null; // whether the code is wanted; at first only where there is room
function wire() {
  wired = true;
  $('ld-again').addEventListener('click', landAgain);
  $('ld-ahead').addEventListener('click', ride);
  $('ld-show-code').addEventListener('click', () => {
    code = !code;
    shown = {};
  });
}
export function landAgain() {
  state.days = utcDays(standing().when);
  setReverse(false);
  setSpeed(0);
  setPlaying(true);
  setDateInput();
  updateClock(true);
  app.scope.fov = innerWidth > innerHeight ? 62 : 74;
  ride();
  if (compact()) $('info').classList.remove('open');
  return true;
}
// The columns of the program, label, order, address and note, closer together than its tabs set them.
export function columns(lines) {
  if (lines.every((x) => x[0] === '#'))
    return lines
      .map((x) => x.replace(/^#\t*/, '').replaceAll('\t', '        '))
      .join('\n')
      .replace(/^ {0,8}(?=\S)/, '');
  const rows = lines.map((x) => {
      const [, label, order, address, note] = /^(\S*)\s*(\S*)\s*([^#]*?)\s*(#.*)?$/.exec(x);
      return [label, order, address, (note ?? '').replace(/\s+/g, ' ')];
    }),
    wide = [0, 1, 2].map((c) => Math.max(...rows.map((r) => r[c].length)));
  return rows
    .map((r) =>
      r
        .map((x, c) => (c < 3 && wide[c] ? x.padEnd(wide[c] + 2) : x))
        .join('')
        .trimEnd(),
    )
    .join('\n');
}
const put = (id, text) => {
  if (shown[id] === text) return;
  shown[id] = text;
  $(id).textContent = text;
};
// Every frame at a stop. Everything follows from the clock, so it also works backward and after a jump.
export function updateLanding() {
  const p = stand.at,
    on = !!p && p.t > -600 && p.t < Math.max(STEP_OUT[1], WORDS_END);
  if (on !== document.body.classList.contains('landing')) {
    document.body.classList.toggle('landing', on);
    $('landing').hidden = $('landing-code').hidden = !on;
    shown = {};
    code ??= !compact();
    if (on && !wired) wire();
    if (on && p.t < CONTACT) $('info').classList.remove('open'); // the view first; "About" opens the card
    layoutSheet();
  }
  if (!on) return;
  const { t } = p,
    word = nowIn(WORDS, t),
    line = nowIn(CODE, t),
    alarm = nowIn(ALARMS, t),
    ringing = alarm && t - alarm.t < 6;
  put('ld-height', `${p.height < 9.95 ? p.height.toFixed(1) : Math.round(p.height)} m`);
  put('ld-feet', `${Math.round(p.height / FOOT)} ft`);
  put('ld-sink', Math.max(0, p.sink).toFixed(1));
  put('ld-forward', Math.max(0, p.forward).toFixed(1));
  put('ld-program', nowIn(PROGRAMS, t)?.name ?? '');
  put('ld-alarm', ringing ? `Alarm ${alarm.code}` : '');
  $('ld-alarm').classList.toggle('on', !!ringing);
  put('ld-who', word && t < WORDS_END ? word.who : '');
  put('ld-said', word && t < WORDS_END ? word.said : '');
  put('ld-means', (t < WORDS_END && word?.means) || '');
  put('ld-sure', p.t < CONTACT ? (p.estimated ? 'Between known heights' : 'Flight record') : '');
  $('ld-ahead').hidden = !!stand.ride;
  $('landing-code').hidden = !code || !line;
  $('ld-show-code').setAttribute('aria-pressed', String(!!code));
  $('ld-show-code').classList.toggle('on', !!code);
  if (line && shown.line !== line) {
    shown.line = line;
    $('ld-code').textContent = columns(line.lines);
    $('ld-says').textContent = line.says;
    $('ld-file').href = CODE_URL(line);
    $('ld-file').textContent = `${line.file}.agc, line ${line.line}`;
  }
}
export const quitLanding = () => {
  document.body.classList.remove('landing');
  $('landing').hidden = $('landing-code').hidden = true;
};
export const touchdown = () => daysAt(CONTACT);

// The part of the card that tells what is real.
export const landNotes = () => `
    <div class="section-title">What is real here</div>
    <div class="source"><span class="badge real">Measured</span>The ground: heights every 2 m, and a photograph with half a meter to a pixel, both from orbit. The small craters are worked out from the light and shade in the photograph. It is from 2011, so the lander’s base and what stood beside it are painted over.</div>
    <div class="source"><span class="badge real">Recorded</span>The flight below 124 m, from the plots NASA drew in 1970. Its heights agree with those Aldrin called out within 7 m. The way forward follows from the recorded tilt and the speeds he read, because the plot of the distance contradicts them.</div>
    <div class="source"><span class="badge real">Computed</span>Where the Sun and Earth stand, and every shadow on the ground.</div>
    <div class="source"><span class="badge painted">Estimated</span>The first minute: a smooth line between the heights Aldrin called out. How the lander moved sideways is not known to us, so it flies straight from the east.</div>
    <div class="source"><span class="badge painted">Drawn</span>Ground finer than half a meter, and the land more than 1.2 km east and 3 km west of the landing point, which repeats a measured piece nearby.</div>
    <div class="section-title">Words, code and flight</div>
    <div class="source"><span class="badge real">Words</span><a href="https://www.nasa.gov/wp-content/uploads/static/history/alsj/a11/a11transcript_tec.html" target="_blank" rel="noopener">NASA’s transcript of 1969</a>, and the times of the alarms from <a href="https://www.nasa.gov/wp-content/uploads/static/history/SP-4029/Apollo_11i_Timeline.htm" target="_blank" rel="noopener">NASA SP-4029</a>.</div>
    <div class="source"><span class="badge real">Code</span>Luminary 099, the program of the lander’s computer: <a href="https://github.com/chrislgarry/Apollo-11" target="_blank" rel="noopener">chrislgarry/Apollo-11</a>, public domain.</div>
    <div class="source"><span class="badge real">Flight</span><a href="https://ntrs.nasa.gov/citations/20220007267" target="_blank" rel="noopener">NASA/TM-20220007267</a>, figure 14.</div>`;
