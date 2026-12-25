/* =====================================================================
   MUSIC AND SOUNDS
   Browsers allow sound only after a click, tap or key. The first one starts the music; the recordings of a world
   (data/sounds.js) fade in as the camera comes close, and the music makes room for them.
   ===================================================================== */
import * as THREE from 'three';
import { onSphere } from '../astro/places.js';
import { soundURL } from '../core/files.js';
import { $ } from '../core/format.js';
import { app } from '../core/state.js';
import { LANDINGS } from '../data/landings.js';
import { SOUNDS, heard, kindOf, soundsAt } from '../data/sounds.js';
import { camera } from '../render/renderer.js';

const KEY = 'open-orrery-sound',
  OVERLAP = 2.5, // seconds in which one clip fades into the next
  BEHIND = 0.35, // the music while a recording plays
  NEAR_SITE = 0.1; // height above a landing site, in radii, and distance from it, in radians

// ---------- What the visitor chose ----------
export const sound = { music: !navigator.connection?.saveData, sounds: true, volume: 0.6 };
try {
  const kept = JSON.parse(localStorage.getItem(KEY) || '{}');
  for (const k of ['music', 'sounds']) if (typeof kept[k] === 'boolean') sound[k] = kept[k];
  if (kept.volume >= 0 && kept.volume <= 1) sound.volume = kept.volume;
} catch {
  /* a private window or a file: the usual settings */
}
function keep() {
  try {
    localStorage.setItem(KEY, JSON.stringify(sound));
  } catch {
    /* only for this visit then */
  }
}

// ---------- The mixer: music and recordings, each with its own level ----------
let mix = null;
function openMixer() {
  const ctx = new AudioContext(),
    level = (to) => {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(to);
      return g;
    },
    master = level(ctx.destination);
  mix = { ctx, master, music: level(master), sounds: level(master) };
}
const glide = (gain, to, seconds) => gain.gain.setTargetAtTime(to, mix.ctx.currentTime, seconds / 3);

let tune = null, // the audio element that plays the music
  resting = 0;
function playMusic() {
  if (!tune) {
    tune = new Audio(soundURL('music'));
    tune.loop = true;
    mix.ctx.createMediaElementSource(tune).connect(mix.music);
  }
  clearTimeout(resting);
  tune.play().catch(() => {}); // not allowed yet: the next click tries again
}

let behind = false;
function apply() {
  if (!mix) return;
  glide(mix.master, sound.volume ** 2, 0.3); // squared, because ears hear levels that way
  glide(mix.music, sound.music ? (behind ? BEHIND : 1) : 0, sound.music ? 3 : 0.6);
  if (sound.music) playMusic();
  else if (tune) {
    clearTimeout(resting);
    resting = setTimeout(() => tune.pause(), 1200);
  }
}
function wake() {
  if (document.hidden || !(sound.music || sound.sounds)) return;
  if (!mix) {
    openMixer();
    apply();
  } else if (sound.music && tune?.paused) playMusic();
  if (mix.ctx.state !== 'running') mix.ctx.resume().catch(() => {});
}

// ---------- Recordings ----------
const clips = new Map(); // id -> decoded sound, or when it failed
async function load(id) {
  const known = clips.get(id);
  if (known && !(performance.now() > known.retry)) return;
  clips.set(id, {});
  try {
    const res = await fetch(soundURL(id));
    if (!res.ok) throw new Error(`${res.status}`);
    clips.set(id, { buffer: await mix.ctx.decodeAudioData(await res.arrayBuffer()) });
  } catch {
    clips.set(id, { retry: performance.now() + 60000 });
  }
}
let playing = null; // { key, at, voices }: the place, and which of its clips has its turn
function stop() {
  if (!playing) return;
  const now = mix.ctx.currentTime;
  for (const v of playing.voices) {
    v.gain.gain.cancelScheduledValues(now);
    v.gain.gain.setTargetAtTime(0, now, 0.4);
    v.source.stop(now + 2.5);
  }
  playing = null;
}
function nextClip(list) {
  const { ctx } = mix,
    s = list[playing.at % list.length],
    { buffer } = clips.get(s.id) || {};
  if (!buffer) {
    load(s.id);
    // One that cannot be loaded does not hold up the others.
    if (clips.get(s.id)?.retry && list.length > 1) playing.at++;
    return;
  }
  const now = ctx.currentTime,
    source = ctx.createBufferSource(),
    gain = ctx.createGain(),
    end = now + buffer.duration;
  source.buffer = buffer;
  source.connect(gain).connect(mix.sounds);
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(1, now + OVERLAP);
  gain.gain.setValueAtTime(1, end - OVERLAP);
  gain.gain.linearRampToValueAtTime(0, end);
  source.start();
  playing.voices = [...playing.voices.filter((v) => v.end > now), { source, gain, end }];
  if (playing.now !== s) say(s);
  playing.now = s;
  playing.at++;
}

// ---------- A line that says what it is ----------
let quiet = 0;
function say(s) {
  const el = $('hearing'),
    kind = document.createElement('b');
  kind.textContent = kindOf(s);
  el.replaceChildren(kind, ` ${s.title} · ${s.who}`);
  el.classList.add('show');
  clearTimeout(quiet);
  quiet = setTimeout(hush, 8000);
}
const hush = () => $('hearing').classList.remove('show');

// For the info panels.
export function soundSources(id) {
  return soundsAt(id)
    .map(
      (s) =>
        `<div class="source"><span class="badge ${s.signal ? 'painted' : 'real'}">${kindOf(s)}</span>${s.text}${s.site ? ` Heard low above ${s.site}.` : ''} <a href="${s.link}" target="_blank" rel="noopener">${s.credit}</a></div>`,
    )
    .join('');
}

// ---------- Every frame ----------
const down = new THREE.Vector3(),
  _p = new THREE.Vector3(),
  sites = Object.fromEntries(
    SOUNDS.filter((s) => s.site).map((s) => {
      const { lat, lon } = LANDINGS[s.at].find((l) => l.name === s.site);
      return [s.site, { at: s.at, up: onSphere(lat, lon) }];
    }),
  );
function here() {
  const b = app.focus;
  if (app.scope?.stand) return heard({ id: app.scope.from }); // the wind on Mars; the Moon has no air
  if (!b || app.scope) return null; // in the telescope and the sky you stand on Earth
  if (!b.mesh) return heard({ id: b.id });
  const height = camera.position.distanceTo(b.pos) / b.R - 1;
  let site = null;
  if (height < NEAR_SITE)
    for (const [name, s] of Object.entries(sites))
      if (s.at === b.id) {
        b.mesh.worldToLocal(down.copy(camera.position)).normalize();
        if (down.angleTo(_p.set(...s.up)) < NEAR_SITE) site = name;
      }
  return heard({ id: b.id, height, site });
}
let last = 0;
export function updateSound(now) {
  if (!mix || now - last < 100) return;
  last = now;
  const found = sound.sounds && mix.ctx.state === 'running' ? here() : null,
    key = found?.clips[0].id;
  if (playing && playing.key !== key) {
    stop();
    hush();
  }
  if (found) {
    playing ||= { key, at: 0, voices: [], now: null };
    glide(mix.sounds, found.level, 0.6);
    const latest = playing.voices.at(-1);
    if (!latest || mix.ctx.currentTime > latest.end - OVERLAP) nextClip(found.clips);
  }
  const should = !!playing?.voices.length && found.level > 0.05;
  if (should !== behind) {
    behind = should;
    apply();
  }
}
// What is going on, for tests and the browser console.
export const soundNow = () => ({
  ...sound,
  running: mix?.ctx.state === 'running',
  tune: !!tune && !tune.paused,
  clip: playing?.now?.id ?? null,
  mixer: mix,
});

// ---------- Buttons ----------
function show() {
  for (const k of ['music', 'sounds']) {
    $(`btn-${k}`).classList.toggle('on', sound[k]);
    $(`btn-${k}`).setAttribute('aria-pressed', sound[k]);
    $(`tg-${k}`).checked = sound[k];
  }
  $('volume').value = sound.volume;
  $('volume-val').textContent = `${Math.round(sound.volume * 100)}%`;
}
export function toggleSound(k, on = !sound[k]) {
  sound[k] = on;
  keep();
  show();
  wake();
  apply();
}
export function wireSound() {
  for (const k of ['music', 'sounds']) {
    $(`btn-${k}`).addEventListener('click', () => toggleSound(k));
    $(`tg-${k}`).addEventListener('change', (e) => toggleSound(k, e.target.checked));
  }
  $('volume').addEventListener('input', (e) => {
    sound.volume = Number(e.target.value);
    keep();
    show();
    apply();
  });
  show();
  for (const type of ['pointerup', 'click', 'keydown'])
    window.addEventListener(type, wake, { capture: true, passive: true });
  // Silent while the page is out of sight.
  document.addEventListener('visibilitychange', () => {
    if (!mix) return;
    if (document.hidden) {
      tune?.pause();
      mix.ctx.suspend();
    } else {
      mix.ctx.resume().catch(() => {});
      if (sound.music) playMusic();
    }
  });
}
