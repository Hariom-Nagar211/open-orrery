/* =====================================================================
   FLARES as they happened: a flash at the recorded place and minute, loops lighting up, and for the strongest an eruption
   When time runs fast a flare would be over in less than one picture, so each stays in view for a moment. The clouds and ropes
   thrown out are drawn: the list of flares does not tell which of them had one. Most of class X did.
   ===================================================================== */
import * as THREE from 'three';
import { clamp } from '../core/constants.js';
import { app, state } from '../core/state.js';
import { after, freshFlares, lightOf, loadFlares } from '../astro/flares.js';
import { ROPE_FS, ROPE_VS } from '../render/sun-shaders.js';
import { FLARES, spotsOf, sunspotsNow } from '../render/sun.js';
import { BLASTS } from './corona.js';
import { flareLights } from './magnet.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const SHORT = 2.6, // seconds a flare is seen at least
  OUT = 7, // seconds for a cloud to cross the corona when time runs fast
  SPEED = 1.35; // solar radii in ten minutes: about 1,500 km/s, usual for a strong one
let record = null,
  fresh = [],
  freshAt = 0, // the day it was asked for
  asked = 0,
  askedNow = 0,
  flashed = 0,
  before = NaN,
  shown = []; // { flare, at (direction), run, since (seconds), size }
let ropes = null;

function want(now) {
  if (!record && (!asked || now - asked > 60)) {
    asked = now;
    loadFlares().then(
      (r) => (record = r),
      (err) => console.warn('The list of flares could not be loaded.', err),
    );
  }
  const today = Date.now() / 864e5 - 10957.5;
  if (!record || Math.abs(state.days - today) > 8 || !state.show.detail || (askedNow && now - askedNow < 600)) return;
  askedNow = now;
  freshFlares().then(
    (l) => {
      fresh = l.filter((f) => f.peak > record.list.at(-1).peak + 0.01);
      freshAt = Date.now() / 864e5 - 10957.5;
    },
    () => {},
  );
}
// The strongest flare of the last 24 hours, for the panel. undefined: not loaded, null: no record for this day, false: none.
export function flareOf(days) {
  if (!record) return undefined;
  const known = days >= record.from && days <= record.to + 1,
    lately = freshAt && days > freshAt - 6 && days < freshAt + 0.02;
  if (!known && !lately) return null;
  return around(days - 1, days).find((f) => f.start <= days && f.peak > days - 1) ?? false;
}
function around(from, to) {
  const out = [];
  for (const list of [record?.list ?? [], fresh])
    for (let i = after(list, from - 0.4); i < list.length && list[i].peak <= to + 0.2; i++) out.push(list[i]);
  return out.sort((a, b) => b.watts - a.watts);
}
// Where it was; without a recorded place, at the largest group of spots.
function placeOf(f) {
  const groups = sunspotsNow(f.peak) || [];
  let { lat, lon } = f;
  if (lat === null) {
    if (!groups.length) return null;
    ({ lat, lon } = groups[0]);
  }
  const s = spotsOf({ lat, lon, area: 100, single: true })[0];
  return { at: new THREE.Vector3(s[0], s[1], s[2]), run: new THREE.Vector3(s[4], s[5], s[6]) };
}
const sizeOf = (watts) => clamp((Math.log10(watts) + 6.2) / 2.6, 0.12, 1.15); // C3 0.26, M1 0.46, X1 0.85, X5 1.1

function build() {
  const N = 90,
    at = [],
    index = [];
  for (let i = 0; i <= N; i++) {
    at.push(i / N, -1, 0, i / N, 1, 0);
    if (i) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i, 2 * i - 1, 2 * i + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  ropes = Array.from({ length: BLASTS }, () => {
    const m = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        vertexShader: ROPE_VS,
        fragmentShader: ROPE_FS,
        uniforms: {
          uFrom: { value: new THREE.Vector3(0, 1, 0) },
          uRun: { value: new THREE.Vector3(1, 0, 0) },
          uHigh: { value: 0 },
          uBright: { value: 0 },
          uTime: { value: 0 },
          uPixel: { value: 0.001 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    m.frustumCulled = m.visible = false;
    m.raycast = () => {};
    m.renderOrder = 3;
    app.sun.mesh.add(m);
    return m;
  });
}

// Every frame.
export function updateFlares(now, dt, near, eyes, pixel) {
  const { days } = state;
  if (near) want(now);
  if (near && record && days !== before) {
    // What began or peaked since the last picture, unless the date has jumped.
    const step = days - before;
    const list = around(Math.min(before, days) || days, days);
    for (const f of list) {
      if (shown.some((s) => s.flare === f)) continue;
      const passed = Math.abs(step) < 4 && f.peak > Math.min(before, days) && f.peak <= Math.max(before, days);
      if (!passed && lightOf(f, days) < 0.02) continue;
      // Weeks in seconds: not one flash after another, but some, and every one of class X.
      const fast = passed && Math.abs(step) > 0.002;
      if (fast && now - flashed < (calm.matches ? 2.5 : 0.35) && (calm.matches || f.watts < 1e-4)) continue;
      const place = placeOf(f);
      if (place && fast) flashed = now;
      if (place)
        shown.push({
          flare: f,
          ...place,
          age: passed ? 0 : SHORT,
          size: sizeOf(f.watts),
          fast,
        });
      if (shown.length > 24) break;
    }
    before = days;
  }
  for (const s of shown) {
    s.age += dt;
    // The recorded light, or the quick flash for eyes that watch days go by.
    const rise = calm.matches ? 1.4 : 0.35,
      flash = s.age < rise ? s.age / rise : Math.exp(-(s.age - rise) * 1.5);
    s.light = Math.max(lightOf(s.flare, days), s.fast && s.age < 5 ? flash : 0) * s.size;
    const strong = s.flare.watts > 6e-5,
      real = (days - s.flare.start) * 144 * SPEED;
    s.front = !strong ? 0 : s.fast ? 1 + (s.age / OUT) * 5 : real > 0 ? 1 + real : 0;
  }
  shown = shown.filter((s) => s.light > 0.01 || (s.front > 0 && s.front < 6.5));
  shown.sort((a, b) => b.light - a.light);
  const show = near ? 1 - 0.9 * eyes : 0, // only the greatest can be seen by eye, faintly
    face = app.sun.mat.uniforms.uFlare.value;
  for (let i = 0; i < FLARES; i++) {
    const s = shown[i];
    // Flickers a little, as the field snaps in one place after another.
    const light = s ? s.light * show * (calm.matches ? 1 : 0.9 + 0.1 * Math.sin(now * 13 + i)) : 0;
    if (s) face[i].set(s.at.x, s.at.y, s.at.z, light);
    else face[i].w = 0;
    if (s) app.sun.mat.uniforms.uFlareRun.value[i].copy(s.run);
    flareLights[i].copy(face[i]);
  }
  if (!ropes) {
    if (!shown.length) return;
    build();
  }
  const out = shown.filter((s) => s.front > 1).sort((a, b) => b.flare.watts - a.flare.watts),
    u = app.sun.corona.material.uniforms;
  for (let i = 0; i < BLASTS; i++) {
    const s = out[i],
      m = ropes[i],
      high = s ? (s.front - 1) * 0.62 : 0;
    u.uForce.value[i] = s ? clamp((s.front - 1) * 3, 0, 1) * clamp(6 - s.front, 0, 1) * s.size * (1 - eyes) : 0;
    m.visible = !!s && near && high < 2.2 && eyes < 0.5;
    if (!s) continue;
    u.uBlast.value[i].set(s.at.x, s.at.y, s.at.z, s.front);
    const v = m.material.uniforms;
    v.uFrom.value.copy(s.at);
    v.uRun.value.copy(s.run);
    v.uHigh.value = high;
    v.uBright.value = 1.5 * s.size * Math.exp(-high * 1.5) * clamp(2.2 - high, 0, 1) * (1 - eyes);
    v.uTime.value = now;
    v.uPixel.value = pixel;
  }
}
